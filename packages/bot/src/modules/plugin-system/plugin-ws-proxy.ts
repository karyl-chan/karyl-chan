/**
 * WebSocket half of the `/plugin/<pluginKey>/` reverse proxy (#271 / #272).
 *
 * Fastify never routes an HTTP Upgrade: Node emits it as the server's
 * `upgrade` event with the raw socket, so this module listens there and
 * does every check itself — none of the onRequest hooks run.
 *
 * Flow for one upgrade request:
 *   1. an upgrade outside `/plugin/` is destroyed without a reply, as
 *      Node did before this listener existed; under it the path must be
 *      `/plugin/<key>/…` with a valid key, else 404. Every refusal writes
 *      its reply and then destroys the socket (no half-open leftovers);
 *   2. per-IP attempt rate (60/min) → 429;
 *   3. Origin, when present, must be the WEB_BASE_URL origin or the
 *      request Host's own origin → else 403 (absent Origin is allowed: a
 *      non-browser client holds no victim's cookies);
 *   4. plugin row must be `status === 'active'` AND `enabled` → else 404.
 *      This differs from the HTTP proxy on purpose (#271): a disabled
 *      plugin's WebUI still loads, but it gets no WebSocket;
 *   5. concurrent caps per IP (32) and per plugin (512) → 429;
 *   6. service discovery picks the endpoint and host policy vets it; the
 *      upstream connection goes to the vetted addresses only (pinned
 *      lookup, no second DNS answer) → policy refusal 502;
 *   7. the upgrade is forwarded with the `/plugin/<key>` prefix removed and
 *      the same header and cookie rules as the HTTP proxy
 *      (plugin-cookie-session.ts). A 101 reply is relayed and the two
 *      sockets are piped raw — the bot
 *      never parses frames. Any other reply is relayed and the socket
 *      closed. No reply within the handshake timeout → 504.
 *
 * After the handshake there is no timeout (TCP keepalive on both sides).
 * A Plugin Change that unregisters, deactivates or disables a plugin
 * destroys its connections; because frames are not parsed the bot cannot
 * send a close frame, so the browser sees 1006 and reconnects.
 *
 * Caps are per bot process. Each open / close / refusal is logged on the
 * module logger; `getPluginWsConnectionCounts` feeds the metrics gauge.
 */

import type { FastifyInstance } from "fastify";
import type { IncomingMessage, OutgoingHttpHeaders } from "node:http";
import { STATUS_CODES, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type Socket } from "node:net";
import {
  effectivePort,
  pinnedLookup,
  stripIPv6Brackets,
} from "@karyl-chan/voice/net";
import { config } from "../../config.js";
import { moduleLogger } from "../../logger.js";
import { RateLimiter } from "../../utils/rate-limiter.js";
import {
  HostPolicyError,
  resolvePluginTarget,
} from "../../utils/host-policy.js";
import { getServiceDiscovery } from "../../adapters/registry.js";
import { findPluginByKey } from "./models/plugin.model.js";
import { getCachedPluginByKey } from "./plugin-lookup-cache.js";
import { onPluginChange, type PluginChange } from "./plugin-changes.js";
import {
  PLUGIN_KEY_RE,
  PROXY_STRIPPED_REQUEST_HEADERS,
  pickEndpoint,
} from "./plugin-proxy.js";
import {
  forwardPluginCookies,
  isCookieSessionActive,
  scopePluginSetCookies,
} from "./plugin-cookie-session.js";

const log = moduleLogger("plugin-ws-proxy");

export interface PluginWsLimits {
  /** Upgrade attempts per client IP per rolling minute. */
  attemptsPerIpPerMinute: number;
  /** Open (or handshaking) connections per client IP. */
  concurrentPerIp: number;
  /** Open (or handshaking) connections per plugin. */
  concurrentPerPlugin: number;
}

/** Connection caps, per bot process. */
const PLUGIN_WS_LIMITS: Readonly<PluginWsLimits> = {
  attemptsPerIpPerMinute: 60,
  concurrentPerIp: 32,
  concurrentPerPlugin: 512,
};

/** Connect to the plugin and get its handshake reply within this, else 504. */
const PLUGIN_WS_HANDSHAKE_TIMEOUT_MS = 10_000;

export interface PluginWsProxyOptions {
  /** Trusted proxy CIDRs (as `resolveTrustProxy` returns); false = none. */
  trustProxy?: false | string[];
  /** Public base URL whose origin is allowed; defaults to WEB_BASE_URL. */
  baseUrl?: string | null;
  handshakeTimeoutMs?: number;
  limits?: Partial<PluginWsLimits>;
}

interface WsConnection {
  pluginKey: string;
  pluginId: number;
  ip: string;
  /** Destroys both sides; the first call's reason is the one logged. */
  close(reason: string): void;
}

// ── connection registry (module-level: one per process, like the caps) ─────

const connectionsByPlugin = new Map<string, Set<WsConnection>>();
const connectionsByIp = new Map<string, number>();

function track(conn: WsConnection): void {
  let set = connectionsByPlugin.get(conn.pluginKey);
  if (!set) {
    set = new Set();
    connectionsByPlugin.set(conn.pluginKey, set);
  }
  set.add(conn);
  connectionsByIp.set(conn.ip, (connectionsByIp.get(conn.ip) ?? 0) + 1);
}

function untrack(conn: WsConnection): void {
  const set = connectionsByPlugin.get(conn.pluginKey);
  if (set?.delete(conn)) {
    if (set.size === 0) connectionsByPlugin.delete(conn.pluginKey);
    const n = (connectionsByIp.get(conn.ip) ?? 1) - 1;
    if (n <= 0) connectionsByIp.delete(conn.ip);
    else connectionsByIp.set(conn.ip, n);
  }
}

/** Open (or handshaking) WebSocket connections per plugin key. */
export function getPluginWsConnectionCounts(): Array<{
  pluginKey: string;
  connections: number;
}> {
  return [...connectionsByPlugin].map(([pluginKey, set]) => ({
    pluginKey,
    connections: set.size,
  }));
}

function closePluginConnections(pluginId: number, reason: string): void {
  for (const set of connectionsByPlugin.values()) {
    // Deleting the current entry while iterating a Set is safe.
    for (const conn of set) {
      if (conn.pluginId === pluginId) conn.close(reason);
    }
  }
}

/** Plugin Change → drop the connections of a plugin that may no longer have them. */
function onChange(change: PluginChange): void {
  if (change.guildId !== undefined || change.row === undefined) return;
  if (change.row === null) {
    closePluginConnections(change.pluginId, "plugin_removed");
  } else if (change.row.status !== "active") {
    closePluginConnections(change.pluginId, "plugin_inactive");
  } else if (!change.row.enabled) {
    closePluginConnections(change.pluginId, "plugin_disabled");
  }
}

// ── request helpers ─────────────────────────────────────────────────────────

function firstHeader(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function unmapIPv4(addr: string): string {
  return addr.startsWith("::ffff:") && isIP(addr.slice(7)) === 4
    ? addr.slice(7)
    : addr;
}

/** proxy-addr semantics (what Fastify's `trustProxy: string[]` uses). */
function compileTrust(cidrs: false | string[]): (addr: string) => boolean {
  if (!cidrs || cidrs.length === 0) return () => false;
  const list = new BlockList();
  for (const entry of cidrs) {
    const [net, prefix] = entry.trim().split("/");
    const ip = unmapIPv4(net);
    const family = isIP(ip);
    if (!family) continue;
    const type = family === 6 ? "ipv6" : "ipv4";
    if (prefix === undefined) list.addAddress(ip, type);
    else list.addSubnet(ip, Number(prefix), type);
  }
  return (addr) => {
    const ip = unmapIPv4(addr);
    const family = isIP(ip);
    return family !== 0 && list.check(ip, family === 6 ? "ipv6" : "ipv4");
  };
}

interface ClientView {
  ip: string;
  /** Protocol and host the client addressed, as Fastify's request.protocol/host. */
  protocol: "http" | "https";
  host: string;
}

function clientView(
  req: IncomingMessage,
  trusted: (a: string) => boolean,
): ClientView {
  const peer = req.socket.remoteAddress ?? "unknown";
  const encrypted = (req.socket as { encrypted?: boolean }).encrypted === true;
  const view: ClientView = {
    ip: peer,
    protocol: encrypted ? "https" : "http",
    host: firstHeader(req.headers.host) ?? "",
  };
  if (trusted(peer)) {
    // Walk X-Forwarded-For right to left while the hop is trusted.
    const chain = [
      peer,
      ...String(firstHeader(req.headers["x-forwarded-for"]) ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .reverse(),
    ];
    view.ip = chain.find((hop) => !trusted(hop)) ?? chain[chain.length - 1];
    const fwdProto = lastEntry(req.headers["x-forwarded-proto"])?.toLowerCase();
    if (fwdProto === "http" || fwdProto === "https") view.protocol = fwdProto;
    const fwdHost = lastEntry(req.headers["x-forwarded-host"]);
    if (fwdHost) view.host = fwdHost;
  }
  view.ip = unmapIPv4(view.ip);
  return view;
}

/** Last entry of a comma-separated header, as Fastify reads x-forwarded-host/proto. */
function lastEntry(v: string | string[] | undefined): string | undefined {
  return firstHeader(v)?.split(",").pop()?.trim();
}

function originOf(url: string): string | null {
  try {
    const o = new URL(url).origin;
    return o === "null" ? null : o;
  } catch {
    return null;
  }
}

/** How long a refused socket may take to flush its reply before it is destroyed. */
const REFUSAL_FLUSH_MS = 2_000;

/**
 * Write a plain HTTP response on the raw socket, then destroy it. Ending is
 * not enough: HTTP server sockets allow half-open, so a client that never
 * sends FIN would keep the descriptor forever.
 */
function refuse(socket: Socket, status: number, error: string): void {
  if (socket.destroyed) return;
  const body = JSON.stringify({ error });
  const deadline = setTimeout(() => socket.destroy(), REFUSAL_FLUSH_MS).unref();
  socket.end(
    `HTTP/1.1 ${status} ${STATUS_CODES[status] ?? "Error"}\r\n` +
      "Content-Type: application/json; charset=utf-8\r\n" +
      `Content-Length: ${Buffer.byteLength(body)}\r\n` +
      "Connection: close\r\n\r\n" +
      body,
    () => {
      clearTimeout(deadline);
      socket.destroy();
    },
  );
}

/**
 * Serialize upstream raw headers, dropping `drop`. The plugin's set-cookie
 * values are replaced by `setCookies` (already scoped, possibly none).
 */
function headerLines(
  rawHeaders: string[],
  setCookies: string[],
  drop?: ReadonlySet<string>,
): string {
  let out = "";
  for (let i = 0; i + 1 < rawHeaders.length; i += 2) {
    const name = rawHeaders[i];
    const lower = name.toLowerCase();
    if (lower === "set-cookie" || drop?.has(lower)) continue;
    out += `${name}: ${rawHeaders[i + 1]}\r\n`;
  }
  for (const c of setCookies) out += `Set-Cookie: ${c}\r\n`;
  return out;
}

/** The plugin's set-cookie values from raw headers, in order. */
function rawSetCookies(rawHeaders: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < rawHeaders.length; i += 2) {
    if (rawHeaders[i].toLowerCase() === "set-cookie") out.push(rawHeaders[i + 1]);
  }
  return out;
}

const NON_101_DROPPED = new Set([
  "connection",
  "keep-alive",
  "transfer-encoding",
  "content-length",
  "upgrade",
]);

// ── the upgrade handler ─────────────────────────────────────────────────────

/**
 * Attach the WebSocket proxy to `server`'s underlying Node server. Call
 * before `listen`; closing the Fastify instance destroys its connections.
 */
export function attachPluginWsProxy(
  server: FastifyInstance,
  options: PluginWsProxyOptions = {},
): void {
  const limits = { ...PLUGIN_WS_LIMITS, ...options.limits };
  const handshakeTimeoutMs =
    options.handshakeTimeoutMs ?? PLUGIN_WS_HANDSHAKE_TIMEOUT_MS;
  const trusted = compileTrust(options.trustProxy ?? false);
  const baseUrl =
    options.baseUrl === undefined ? config.web.baseUrl : options.baseUrl;
  const baseOrigin = baseUrl ? originOf(baseUrl) : null;
  const attempts = new RateLimiter({
    windowMs: 60_000,
    max: limits.attemptsPerIpPerMinute,
    // Sweep every window: the keys are unauthenticated client IPs.
    cleanupIntervalMs: 60_000,
  });
  const mine = new Set<WsConnection>();
  // Every upgrade socket under /plugin/ that is not closed yet (refusals
  // still flushing and handshakes included), so closing the server never
  // waits on one.
  const upgradeSockets = new Set<Socket>();

  const unsubscribe = onPluginChange(onChange);
  // preClose: before Fastify closes the Node server, which would otherwise
  // wait on the upgraded sockets it still counts.
  server.addHook("preClose", async () => {
    unsubscribe();
    for (const conn of mine) conn.close("server_closing");
    for (const s of upgradeSockets) s.destroy();
  });

  server.server.on(
    "upgrade",
    (req: IncomingMessage, socket: Socket, head: Buffer) => {
      socket.on("error", () => {});
      // Anything outside /plugin/ is dropped as Node did before this
      // listener existed (no upgrade listener: socket destroyed).
      if (!(req.url ?? "").startsWith("/plugin/")) {
        socket.destroy();
        return;
      }
      upgradeSockets.add(socket);
      socket.once("close", () => upgradeSockets.delete(socket));
      handleUpgrade(req, socket, head).catch((err) => {
        log.error({ err }, "plugin ws upgrade failed");
        refuse(socket, 502, "plugin unreachable");
      });
    },
  );

  async function handleUpgrade(
    req: IncomingMessage,
    socket: Socket,
    head: Buffer,
  ): Promise<void> {
    const rawUrl = req.url ?? "/";
    const m = /^\/plugin\/([^/?#]*)(\/[^]*)$/.exec(rawUrl);
    const view = clientView(req, trusted);
    const logRefused = (reason: string, status?: number, pluginKey?: string) =>
      log.warn(
        { pluginKey, ip: view.ip, reason, status },
        "plugin ws upgrade refused",
      );
    const reject = (
      status: number,
      error: string,
      reason: string,
      pluginKey?: string,
    ) => {
      logRefused(reason, status, pluginKey);
      refuse(socket, status, error);
    };

    if (!m || !PLUGIN_KEY_RE.test(m[1])) {
      reject(404, "unknown plugin", "not_plugin_path");
      return;
    }
    const pluginKey = m[1];
    const rest = m[2];

    if (attempts.isRateLimited(view.ip)) {
      reject(429, "too many websocket attempts", "rate_limited", pluginKey);
      return;
    }

    const origin = firstHeader(req.headers.origin);
    if (origin !== undefined) {
      const hostOrigin = view.host
        ? originOf(`${view.protocol}://${view.host}`)
        : null;
      const ok = origin === baseOrigin || origin === hostOrigin;
      if (!ok) {
        reject(403, "origin not allowed", "origin_mismatch", pluginKey);
        return;
      }
    }

    const plugin = await getCachedPluginByKey(pluginKey, findPluginByKey);
    // A reset or FIN during the await must not go on to reserve a slot or
    // open an upstream connection.
    if (socket.destroyed || socket.readableEnded) {
      socket.destroy();
      return;
    }
    if (!plugin || plugin.status !== "active" || !plugin.enabled) {
      reject(
        404,
        "unknown plugin",
        plugin ? "plugin_not_enabled" : "unknown_plugin",
        pluginKey,
      );
      return;
    }

    if ((connectionsByIp.get(view.ip) ?? 0) >= limits.concurrentPerIp) {
      reject(429, "too many websocket connections", "ip_cap", pluginKey);
      return;
    }
    if (
      (connectionsByPlugin.get(pluginKey)?.size ?? 0) >=
      limits.concurrentPerPlugin
    ) {
      reject(429, "too many websocket connections", "plugin_cap", pluginKey);
      return;
    }

    // Reserve the slot now so concurrent handshakes count against the caps.
    const openedAt = Date.now();
    let closed = false;
    let upstreamReq: ReturnType<typeof httpRequest> | null = null;
    /** The plugin's non-101 reply, while it is relayed to the client. */
    let upstreamRes: IncomingMessage | null = null;
    /** The plugin's socket once the handshake succeeded. */
    let upstream: Socket | null = null;
    let timer: NodeJS.Timeout | undefined;
    /** Release the slot; false if it already was. Leaves the client socket alone. */
    const release = (): boolean => {
      if (closed) return false;
      closed = true;
      clearTimeout(timer);
      untrack(conn);
      mine.delete(conn);
      upstreamReq?.destroy();
      return true;
    };
    const conn: WsConnection = {
      pluginKey,
      pluginId: plugin.id,
      ip: view.ip,
      close(reason) {
        if (!release()) return;
        upstreamRes?.destroy();
        upstream?.destroy();
        socket.destroy();
        log.info(
          {
            pluginKey,
            ip: view.ip,
            reason,
            durationMs: Date.now() - openedAt,
            ...(upstream
              ? { bytesIn: socket.bytesRead, bytesOut: socket.bytesWritten }
              : upstreamRes
                ? { upstreamStatus: upstreamRes.statusCode }
                : {}),
          },
          upstream
            ? "plugin ws closed"
            : upstreamRes
              ? "plugin ws refusal relayed"
              : "plugin ws handshake ended",
        );
      },
    };
    track(conn);
    mine.add(conn);
    // Release without destroying so the refusal can flush; `refuse`
    // destroys the socket once it has.
    const fail = (status: number, error: string, reason: string) => {
      if (release()) reject(status, error, reason, pluginKey);
    };
    // Attached in the same tick as the reservation (no await in between),
    // so the slot is always released.
    socket.once("close", () => conn.close("client_closed"));
    // HTTP server sockets are half-open capable: a client FIN alone never
    // fires "close", so treat it as the end of the connection.
    socket.once("end", () => {
      if (!upstream) conn.close("client_closed");
    });

    let base: URL;
    try {
      const endpoints = await getServiceDiscovery().resolve(
        pluginKey,
        plugin.url,
      );
      base = new URL(pickEndpoint(pluginKey, endpoints));
    } catch (err) {
      log.warn({ err, pluginKey }, "plugin ws service discovery failed");
      fail(502, "plugin unreachable", "discovery_failed");
      return;
    }
    if (closed) return;
    if (base.protocol !== "http:" && base.protocol !== "https:") {
      fail(502, "plugin target not allowed", "bad_scheme");
      return;
    }

    const hostname = stripIPv6Brackets(base.hostname);
    const port = effectivePort(base);
    let addresses;
    try {
      addresses = await resolvePluginTarget(base.hostname, port);
    } catch (err) {
      if (closed) return;
      if (err instanceof HostPolicyError) {
        fail(502, "plugin target not allowed", "host_policy");
      } else {
        log.error({ err, pluginKey }, "plugin ws target check failed");
        fail(502, "plugin unreachable", "target_check_failed");
      }
      return;
    }
    if (closed) return;

    // Cookie Session (#287): same rule as the HTTP proxy.
    const cookieSession = isCookieSessionActive(plugin);
    const scopeSetCookies = (raw: string[]) =>
      scopePluginSetCookies(rawSetCookies(raw), pluginKey, {
        active: cookieSession,
        secure: view.protocol === "https",
      });

    const headers: OutgoingHttpHeaders = { ...req.headers };
    for (const name of PROXY_STRIPPED_REQUEST_HEADERS) delete headers[name];
    const pluginCookies = cookieSession
      ? forwardPluginCookies(req.headers.cookie, pluginKey)
      : undefined;
    if (pluginCookies !== undefined) headers.cookie = pluginCookies;
    headers["x-forwarded-for"] = view.ip;
    headers["x-forwarded-proto"] = view.protocol;
    headers["x-forwarded-host"] = firstHeader(req.headers.host) ?? "";
    headers.host = base.host;

    const isHttps = base.protocol === "https:";
    const ureq = (isHttps ? httpsRequest : httpRequest)({
      host: hostname,
      port,
      path: base.pathname.replace(/\/+$/, "") + rest,
      method: "GET",
      headers,
      lookup: pinnedLookup(addresses),
      agent: false,
      ...(isHttps && isIP(hostname) === 0 ? { servername: hostname } : {}),
    });
    upstreamReq = ureq;

    // Bounds the whole handshake, including relaying a non-101 reply: a
    // plugin cannot hold a slot with a body that never ends.
    timer = setTimeout(() => {
      if (upstreamRes) conn.close("handshake_timeout");
      else fail(504, "plugin handshake timed out", "handshake_timeout");
    }, handshakeTimeoutMs).unref();

    ureq.on("error", (err) => {
      if (closed || upstream) return;
      log.warn({ err, pluginKey }, "plugin ws upstream error");
      fail(502, "plugin unreachable", "upstream_error");
    });

    ureq.on("response", (res: IncomingMessage) => {
      if (closed) {
        res.destroy();
        return;
      }
      // Not a 101: relay the plugin's refusal as-is, then close. The slot
      // stays reserved until the relay ends; a client that goes away
      // destroys the upstream request and response with it (conn.close).
      upstreamRes = res;
      logRefused("upstream_refused", res.statusCode, pluginKey);
      socket.write(
        `HTTP/1.1 ${res.statusCode} ${res.statusMessage ?? ""}\r\n` +
          headerLines(
            res.rawHeaders,
            scopeSetCookies(res.rawHeaders),
            NON_101_DROPPED,
          ) +
          "Connection: close\r\n\r\n",
      );
      res.pipe(socket);
      res.on("error", () => conn.close("plugin_closed"));
      socket.once("finish", () => conn.close("upstream_refused"));
    });

    ureq.on(
      "upgrade",
      (res: IncomingMessage, upSocket: Socket, upHead: Buffer) => {
        clearTimeout(timer);
        if (closed || socket.destroyed) {
          upSocket.destroy();
          conn.close("client_closed");
          return;
        }
        upstream = upSocket;
        upSocket.on("error", () => {});
        for (const s of [socket, upSocket]) {
          s.setTimeout(0);
          s.setNoDelay(true);
          s.setKeepAlive(true, 30_000);
        }
        socket.write(
          `HTTP/1.1 101 ${res.statusMessage || "Switching Protocols"}\r\n` +
            headerLines(res.rawHeaders, scopeSetCookies(res.rawHeaders)) +
            "\r\n",
        );
        if (upHead.length > 0) socket.write(upHead);
        if (head.length > 0) upSocket.write(head);
        upSocket.pipe(socket);
        socket.pipe(upSocket);
        // A FIN from either side ends the pair: the pipe forwards it, and once
        // the other side has flushed (or failed to), both are destroyed —
        // WebSocket has no use for a half-open TCP connection.
        const endPair = (from: Socket, to: Socket, reason: string) => {
          from.once("end", () => {
            if (to.writableFinished || to.destroyed) conn.close(reason);
            else {
              to.once("finish", () => conn.close(reason));
              to.once("close", () => conn.close(reason));
            }
          });
        };
        endPair(socket, upSocket, "client_closed");
        endPair(upSocket, socket, "plugin_closed");
        // A graceful FIN is endPair's (it waits for the client side to
        // flush); a reset or error closes at once.
        upSocket.once("close", () => {
          if (!upSocket.readableEnded) conn.close("plugin_closed");
        });
        log.info({ pluginKey, ip: view.ip }, "plugin ws opened");
      },
    );

    ureq.end();
  }
}
