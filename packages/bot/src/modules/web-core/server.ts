import Fastify, { FastifyInstance } from "fastify";
import type { DestinationStream } from "pino";
import {
  config,
  provisionAllowedCidrs,
  resolveTrustProxy,
} from "../../config.js";
import {
  addressInCidrs,
  type AllowlistEntry,
} from "../../utils/webhook-allowlist.js";
import {
  MACHINE_TOKEN_PREFIX,
  verifyMachineToken,
  type MachinePrincipal,
} from "../provisioning/machine-token.service.js";
import {
  CLOUDFLARE_CIDRS_V4,
  CLOUDFLARE_CIDRS_V6,
} from "../../utils/cloudflare-ip-ranges.js";
import fastifyStatic from "@fastify/static";
import fastifyHelmet from "@fastify/helmet";
import { Client } from "discord.js";
import { existsSync, readFileSync } from "fs";
import type { ServerOptions as HttpsServerOptions } from "https";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { getSessionStore } from "../../adapters/index.js";
import { JwtService, jwtService as defaultJwtService } from "./jwt.service.js";
import {
  resolveLoginRole,
  resolveUserCapabilities,
  type AdminCapability,
} from "../admin/authorized-user.service.js";
import { RateLimiter } from "../../utils/rate-limiter.js";
import fastifyMultipart from "@fastify/multipart";
import {
  AUTH_EXCHANGE_PATH,
  AUTH_REFRESH_PATH,
  clientKey,
  refuseIfThrottled,
} from "./client-throttle.js";

// Per-IP throttles for the unauthenticated auth endpoints. One-time
// tokens are 256-bit so brute force is infeasible, but the limiter
// protects against a misbehaving client saturating sequelize or a
// targeted flood. Windows are intentionally wider than a single
// legitimate login attempt ever needs.
const loginRateLimiter = new RateLimiter({ windowMs: 60_000, max: 10 });
const refreshRateLimiter = new RateLimiter({ windowMs: 60_000, max: 60 });
// Catch-all throttle for authenticated mutations. The /api/auth/* paths
// have their own (tighter) limiters; this one shields every other write
// route from a buggy client or a compromised admin token. 30/min/user
// is well above legitimate UI usage and well below what would saturate
// Discord's REST queue or the SQLite writer.
const writeRateLimiter = new RateLimiter({ windowMs: 60_000, max: 30 });
// Plugins are server-side trusted code (bearer-token authed) and the
// /api/plugin/* RPC convention uses POST for *everything* — including
// reads like voice.status / config.get / storage.kv_get that a plugin
// may legitimately poll (the radio plugin's 5 s advance loop alone is
// ~12 voice.status/min, doubled when its WebUI is open). 30/min would
// throttle that into a death spiral, so plugin tokens get their own,
// far higher ceiling (still enough to stop a runaway).
const pluginWriteRateLimiter = new RateLimiter({ windowMs: 60_000, max: 600 });
// A behavior callback token (#113) is held by an external receiver, not
// trusted plugin code: its calls get a far lower ceiling, per run (per
// token) — how many runs a behavior gets is takeBehaviorRun's business.
const behaviorCallbackRateLimiter = new RateLimiter({ windowMs: 60_000, max: 60 });
// Machine tokens (ADR 0005) are held by an agent or CI: a setup run makes
// a handful of writes, so 60/min per token is roomy and still stops a loop.
const machineWriteRateLimiter = new RateLimiter({ windowMs: 60_000, max: 60 });

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
// Interaction replies/followups must never be throttled — they're the
// response to a user action (at most 1 + 5 followups per interaction),
// and throttling them leaves the slash command stuck on "thinking…".
const THROTTLE_EXEMPT_PATHS = new Set([
  "/api/plugin/interactions.respond",
  "/api/plugin/interactions.followup",
  "/api/plugin/interactions.delete_followup",
]);

/**
 * Paths that accept a single-use ticket via the `?ticket=` query
 * parameter (issued by POST /api/auth/sse-ticket). The whitelist keeps
 * any future non-SSE route from accidentally honoring URL-borne auth.
 */
const SSE_PATHS = new Set<string>(["/api/dm/events", "/api/guilds/events"]);

/**
 * Strip any query string from a request URL. fastify's `request.url`
 * is the raw URL including `?…` — every path matcher in the auth hook
 * must compare against this stripped form, otherwise a query string
 * would slip past `===` checks (e.g. `/api/health?cb=1` would be
 * treated as a different path than `/api/health`).
 */
function pathOnly(url: string): string {
  return url.split("?", 1)[0];
}

function isEventStreamPath(url: string): boolean {
  return SSE_PATHS.has(pathOnly(url));
}
import type { DmInboxStore } from "../dm-inbox/dm-inbox.service.js";
import {
  metricsRegistry,
  httpRequestsTotal,
  httpRequestDuration,
} from "./metrics.js";
// Plugin reverse proxy stays here (it's web infrastructure, registered
// in its own encapsulated scope below). All business-module route
// registration is delegated to registerModuleRoutes (module-routes.ts)
// so this file no longer enumerates every module (PM-4).
import { registerPluginProxy } from "../plugin-system/plugin-proxy.js";
import { attachPluginWsProxy } from "../plugin-system/plugin-ws-proxy.js";
import { STRICT_RPC_AJV_OPTIONS } from "../plugin-system/plugin-rpc-schema.js";
import { registerModuleRoutes } from "./module-routes.js";
import { registerJwksRoute } from "./jwks-route.js";
import {
  pluginAuthStore,
  type PluginAuthRecord,
} from "../plugin-system/plugin-auth.service.js";
import { botEventLog } from "../bot-events/bot-event-log.js";
import { shouldRecord } from "../bot-events/bot-event-dedup.js";
import { recordAuthThrottled } from "../bot-events/auth-throttle-log.js";
import {
  behaviorCallbackTokens,
  type BehaviorCallbackPrincipal,
} from "../command-system/behavior-callback-token.js";
import { BEHAVIOR_CALLBACK_METHODS } from "../command-system/behavior-callback.js";

declare module "fastify" {
  interface FastifyRequest {
    authUserId?: string;
    authCapabilities?: Set<AdminCapability>;
    /**
     * Set on /api/plugin/* requests after the plugin's bearer token
     * is verified. Carries pluginId, scopes (the manifest-declared
     * RPC method allowlist), and the bot-side plugin row id used by
     * route handlers to scope writes.
     */
    pluginAuth?: PluginAuthRecord;
    /**
     * Set instead of pluginAuth when the bearer is a behavior callback
     * token (#113): one run of one behavior, allowed only
     * BEHAVIOR_CALLBACK_PATHS. Never both.
     */
    behaviorCallback?: BehaviorCallbackPrincipal;
    /**
     * Set on /api/provision/* requests after a machine token (ADR 0005)
     * is verified. Never alongside authUserId / authCapabilities: a
     * machine token passes no admin or owner gate.
     */
    machinePrincipal?: MachinePrincipal;
  }
}

/** The /api/plugin/* paths a behavior callback principal may call; anything else is 403. */
const BEHAVIOR_CALLBACK_PATHS = new Set<string>(
  BEHAVIOR_CALLBACK_METHODS.map((m) => `/api/plugin/${m}`),
);

export interface WebServerOptions {
  port: number;
  host?: string;
  bot?: Client;
  dmInbox?: DmInboxStore;
  reconciler?: import("../command-system/reconcile.service.js").CommandReconciler;
  /** Shared Discord command namespace (behavior command name checks). */
  commandNamespace?: import("../command-system/command-namespace.js").CommandNamespace;
  /** The runtime's webhook forwarder (behavior test-fire). */
  webhookForwarder?: import("../command-system/webhook-forwarder.service.js").WebhookForwarder;
}

export interface CreateWebServerOptions {
  staticRoot?: string;
  bot?: Client;
  /** Override JWT issuer/verifier for tests; defaults to the singleton. */
  jwtService?: JwtService;
  dmInbox?: DmInboxStore;
  /** Injected DM rate limiter for tests; production uses the module-level singleton. */
  dmLimiter?: { isRateLimited(key: string): boolean };
  /** How long a plugin RPC's attachment downloads may take; tests inject a short one. */
  pluginAttachmentTimeoutMs?: number;
  /** Override owner ids for tests; production uses config.bot.ownerIds. */
  ownerIds?: string[];
  reconciler?: import("../command-system/reconcile.service.js").CommandReconciler;
  /** Shared Discord command namespace (behavior command name checks). */
  commandNamespace?: import("../command-system/command-namespace.js").CommandNamespace;
  /** The runtime's webhook forwarder (behavior test-fire). */
  webhookForwarder?: import("../command-system/webhook-forwarder.service.js").WebhookForwarder;
  /**
   * Override the machine setup channel's settings for tests; production
   * uses PROVISION_API_ENABLED / PROVISION_API_ALLOWED_CIDRS.
   */
  provision?: {
    enabled?: boolean;
    allowedCidrs?: readonly AllowlistEntry[];
  };
  /** Tests only: where the request logger writes (default stdout). */
  logStream?: DestinationStream;
}

const __dirname = dirname(fileURLToPath(import.meta.url));

function defaultStaticRoot(): string | null {
  const candidates = [
    resolve(__dirname, "../public"),
    resolve(__dirname, "../../public"),
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

function resolveHttpsOptions(): HttpsServerOptions | null {
  const certPath = config.web.sslCertPath;
  const keyPath = config.web.sslKeyPath;
  if (!certPath || !keyPath) return null;
  // Fail loud if only one is set or files are missing — partial config
  // silently falling back to HTTP would be a nasty production footgun.
  if (!existsSync(certPath))
    throw new Error(`SSL_CERT_PATH does not exist: ${certPath}`);
  if (!existsSync(keyPath))
    throw new Error(`SSL_KEY_PATH does not exist: ${keyPath}`);
  const caPath = config.web.sslCaPath;
  return {
    cert: readFileSync(certPath),
    key: readFileSync(keyPath),
    ...(caPath ? { ca: readFileSync(caPath) } : {}),
  };
}

export async function createWebServer(
  options: CreateWebServerOptions = {},
): Promise<FastifyInstance> {
  const https = resolveHttpsOptions();
  const trustProxy = resolveTrustProxy(
    config.web,
    CLOUDFLARE_CIDRS_V4,
    CLOUDFLARE_CIDRS_V6,
  );
  const server = Fastify({
    // Only the level: Fastify's default request serializer logs method,
    // url, host and remote address — no headers, so a bearer (session,
    // plugin or machine token) never reaches the log.
    logger: {
      level: config.logging.level,
      ...(options.logStream ? { stream: options.logStream } : {}),
    },
    bodyLimit: config.web.bodyLimitBytes,
    // Ajv takes its options at the factory only. The plugin RPC family
    // declares its request parsing as body schemas, and those schemas
    // must refuse exactly what the hand-rolled `typeof` checks refused
    // — which they do not under ajv's Fastify default of
    // `coerceTypes: 'array'`. See plugin-rpc-schema.ts.
    ajv: { customOptions: { ...STRICT_RPC_AJV_OPTIONS } },
    ...(https ? { https } : {}),
    ...(trustProxy !== false ? { trustProxy } : {}),
  });

  const ownerIds = options.ownerIds ?? config.bot.ownerIds;
  // Single source of truth: the admin-service revocation paths
  // (authorized-user.service) resolve the same getSessionStore()
  // singleton, so a revoke there invalidates the exact tokens this
  // server validates. Tests pin the instance via __setSessionStoreForTests.
  const auth = getSessionStore();
  const jwt = options.jwtService ?? defaultJwtService;
  const authEnabled = ownerIds.length > 0;
  const provisionEnabled =
    options.provision?.enabled ?? config.provision.apiEnabled;
  const provisionCidrs =
    options.provision?.allowedCidrs ?? provisionAllowedCidrs;
  // Failed /api/provision/* authentications, per client IP: a scanner
  // throwing tokens at the channel gets 429 before any further lookup.
  const provisionAuthFailureLimiter = new RateLimiter({ windowMs: 60_000, max: 10 });

  if (!authEnabled) {
    // Refuse to boot in production rather than silently serve admin APIs
    // to anyone. Dev and tests still get the permissive path with a
    // prominent warning so local work isn't blocked.
    if (config.env === "production") {
      throw new Error(
        "BOT_OWNER_IDS (or BOT_OWNER_ID) must be set in production — refusing to start an unauthenticated admin API",
      );
    }
    server.log.warn(
      "BOT_OWNER_IDS is not set — /api endpoints are UNAUTHENTICATED (dev only)",
    );
  }

  server.addHook("onRequest", async (request, reply) => {
    if (!request.url.startsWith("/api")) return;
    if (request.url.startsWith("/api/auth/")) return;
    {
      const path = pathOnly(request.url);
      if (
        path === "/api/health" ||
        path === "/api/health/live" ||
        path === "/api/health/ready" ||
        path === "/api/metrics"
      )
        return;
    }
    // Plugin-facing endpoints have their own auth model (setup secret
    // for register, plugin bearer token for heartbeat). Admin
    // endpoints under /api/plugins still go through this hook below.
    {
      const path = pathOnly(request.url);
      if (path === "/api/plugins/register") return;
      if (path === "/api/plugins/heartbeat") return;
      if (path === "/api/plugins/ready") return;
      if (path === "/api/plugins/deregister") return;
      // Plugin RPC: any route under /api/plugin/* (singular).
      // Auth is the plugin's bearer token, not admin auth. We verify
      // here and stash the plugin auth record on the request so route
      // handlers can scope writes. We do NOT fall through to admin
      // auth — plugin tokens never satisfy admin capabilities.
      //
      // A bearer that is no plugin token may be a behavior callback
      // token (#113): that principal may only answer its own run, so
      // every path but the four interaction replies is refused here,
      // before any handler (or a route added later) can see it.
      if (path.startsWith("/api/plugin/")) {
        const header = request.headers.authorization;
        const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
        const rec = token ? pluginAuthStore.verify(token) : null;
        if (rec) {
          request.pluginAuth = rec;
          return;
        }
        const callback = token ? behaviorCallbackTokens.resolve(token) : null;
        if (!callback) {
          reply.code(401).send({ error: "plugin token invalid or expired" });
          return;
        }
        if (!BEHAVIOR_CALLBACK_PATHS.has(path)) {
          reply.code(403).send({
            error: `a behavior callback token may only call ${BEHAVIOR_CALLBACK_METHODS.join(", ")}`,
          });
          return;
        }
        request.behaviorCallback = callback;
        return;
      }
      // Machine setup channel (ADR 0005). Before the dev bypass below, so
      // a bot with no owner still never hands these paths the synthetic
      // admin. Only a machine token gets in — it sets machinePrincipal
      // and nothing else, so it passes no requireCapability /
      // requireOwner; sent to any other /api path it reaches
      // verifyAccessToken below and is refused there.
      if (path === "/api/provision" || path.startsWith("/api/provision/")) {
        if (!provisionEnabled) {
          reply.code(404).send({ error: "Not Found" });
          return;
        }
        const failKey = `provision-auth:${clientKey(request)}`;
        if (provisionAuthFailureLimiter.isAtLimit(failKey)) {
          reply.code(429).send({ error: "Too many failed attempts, slow down" });
          return;
        }
        const refuse = (code: 401 | 403, error: string) => {
          provisionAuthFailureLimiter.isRateLimited(failKey);
          reply.code(code).send({ error });
        };
        if (
          provisionCidrs.length > 0 &&
          !addressInCidrs(provisionCidrs, request.ip)
        ) {
          refuse(403, "this address may not use the provisioning API");
          return;
        }
        const header = request.headers.authorization;
        const token = header?.startsWith(`Bearer ${MACHINE_TOKEN_PREFIX}`)
          ? header.slice(7)
          : null;
        const principal = token
          ? await verifyMachineToken(token, request.ip)
          : null;
        if (!principal) {
          refuse(401, "machine token invalid, revoked or expired");
          return;
        }
        request.machinePrincipal = principal;
        return;
      }
    }
    if (!authEnabled) {
      // Dev-only branch (production fails to boot without
      // BOT_OWNER_IDS / BOT_OWNER_ID; see the guard above). Hand
      // requests a synthetic admin context so per-route capability
      // checks resolve cleanly — without this, every guarded route
      // would 403 in tests / `npm run dev` since the hook has no
      // user to attach.
      request.authUserId = "dev";
      request.authCapabilities = new Set(["admin"]);
      return;
    }
    const header = request.headers.authorization;
    const presentedAccess: string | null = header?.startsWith("Bearer ")
      ? header.slice(7)
      : null;
    let userId: string | null = presentedAccess
      ? await auth.verifyAccessToken(presentedAccess)
      : null;
    if (!userId && isEventStreamPath(request.url)) {
      // EventSource can't set Authorization headers, so SSE endpoints
      // accept a single-use ticket from POST /api/auth/sse-ticket
      // instead. The ticket is consumed on first verification — even
      // if it leaks via access logs / browser history, it's already
      // dead by the time anyone reads it.
      const query = request.query as { ticket?: string } | undefined;
      const ticket =
        typeof query?.ticket === "string" && query.ticket.length > 0
          ? query.ticket
          : null;
      if (ticket) userId = await auth.consumeSseTicket(ticket);
    }
    if (!userId) {
      reply.code(401).send({ error: "Unauthorized" });
      return;
    }
    // Capability resolution runs per-request so de-authorizing a user (or
    // stripping capabilities from their role) takes effect on their next
    // call — even if they still hold an un-expired access token. Owner
    // always resolves to every capability; other users resolve via the
    // authorized_users → admin_role_capabilities join.
    const capabilities = await resolveUserCapabilities(userId, ownerIds);
    if (capabilities.size === 0) {
      botEventLog.record(
        "warn",
        "auth",
        `Authenticated user lacks all capabilities: ${userId}`,
        { userId, path: request.url },
      );
      reply.code(403).send({ error: "Forbidden" });
      return;
    }
    request.authUserId = userId;
    request.authCapabilities = capabilities;
  });

  // Universal write throttle, runs AFTER the auth hook so we can key
  // off the authenticated user when available (per-IP would let a
  // shared NAT poison everyone behind it). Skips read methods entirely
  // and skips /api/auth/* since those have their own dedicated limits.
  server.addHook("onRequest", async (request, reply) => {
    if (!request.url.startsWith("/api")) return;
    if (request.url.startsWith("/api/auth/")) return;
    if (!WRITE_METHODS.has(request.method)) return;
    const path = request.url.split("?")[0];
    // A behavior callback is throttled per run, interaction replies
    // included: the exemption below is for trusted plugin code, and a
    // receiver holds its token for 15 minutes.
    if (request.behaviorCallback) {
      if (
        behaviorCallbackRateLimiter.isRateLimited(
          `behavior:${request.behaviorCallback.behaviorId}:run:${request.behaviorCallback.runKey}`,
        )
      ) {
        reply.code(429).send({ error: "Too many behavior callback requests, slow down" });
      }
      return;
    }
    if (THROTTLE_EXEMPT_PATHS.has(path)) return;
    if (request.machinePrincipal) {
      if (
        machineWriteRateLimiter.isRateLimited(
          `machine:${request.machinePrincipal.tokenId}`,
        )
      ) {
        reply.code(429).send({ error: "Too many machine token requests, slow down" });
      }
      return;
    }
    if (request.pluginAuth) {
      if (
        pluginWriteRateLimiter.isRateLimited(
          `plugin:${request.pluginAuth.pluginId}`,
        )
      ) {
        reply.code(429).send({ error: "Too many plugin requests, slow down" });
      }
      return;
    }
    const key = request.authUserId ?? clientKey(request);
    if (writeRateLimiter.isRateLimited(`write:${key}`)) {
      reply.code(429).send({ error: "Too many write requests, slow down" });
    }
  });

  // Plugin reverse proxy — encapsulated in its own scope so that the
  // catch-all content-type parser registered inside registerPluginProxy
  // overrides @fastify/multipart only for /plugin/* routes, leaving
  // multipart parsing intact for /api/* routes in the root scope.
  // @fastify/reply-from is wrapped with fastify-plugin so its reply.from
  // decorator remains available on the encapsulated instance.
  await server.register(async (proxyInstance) => {
    await registerPluginProxy(proxyInstance);
  });

  // WebSocket half of the plugin proxy (#272). Upgrades never reach Fastify
  // routes or hooks; this listens on the Node server's `upgrade` event and
  // runs its own checks (Origin, caps, enabled plugin, host policy).
  attachPluginWsProxy(server, { trustProxy });

  // Security headers. Vue 3 production build extracts all scoped styles
  // into separate .css files (verified via `vite build` dist output — no
  // inline <style> tags in index.html), so 'unsafe-inline' is not needed
  // and has been removed from style-src. script-src is strict-self only —
  // lottie stickers use the `_light` build (see MessageSticker.vue) which
  // doesn't need `new Function`, so we can drop `unsafe-eval`.
  // Discord CDN hosts every avatar + custom emoji + sticker we render,
  // so it's whitelisted under img-src / media-src. connect-src adds
  // the Iconify API hosts since @iconify/vue fetches icon SVGs at
  // runtime.
  await server.register(fastifyHelmet, {
    contentSecurityPolicy: {
      directives: {
        "default-src": ["'self'"],
        "base-uri": ["'self'"],
        "img-src": [
          "'self'",
          "data:",
          "https://cdn.discordapp.com",
          "https://media.discordapp.net",
          // @twemoji/parser produces
          // https://cdn.jsdelivr.net/gh/jdecked/twemoji@latest/...
          // for every unicode emoji we render in messages and
          // reactions. Without this entry the <img> loads are
          // CSP-blocked and iOS Safari shows the broken-image
          // frame with the alt char crammed into the corner.
          "https://cdn.jsdelivr.net",
        ],
        "media-src": [
          "'self'",
          "https://cdn.discordapp.com",
          "https://media.discordapp.net",
        ],
        "font-src": ["'self'", "data:"],
        "style-src": ["'self'"],
        "script-src": ["'self'"],
        "script-src-attr": ["'none'"],
        "connect-src": [
          "'self'",
          "https://api.iconify.design",
          "https://api.simplesvg.com",
          "https://api.unisvg.com",
        ],
        "form-action": ["'self'"],
        "frame-ancestors": ["'none'"],
        "object-src": ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "same-origin" },
  });

  await server.register(fastifyMultipart, {
    limits: {
      fileSize: 25 * 1024 * 1024,
      files: 10,
      fields: config.web.multipartFieldsLimit,
      fieldSize: config.web.multipartFieldSizeBytes,
      fieldNameSize: 256,
      headerPairs: 100,
    },
  });

  server.post<{ Body: { token?: unknown } }>(
    AUTH_EXCHANGE_PATH,
    async (request, reply) => {
      if (!authEnabled) {
        reply.code(503).send({ error: "Auth not configured" });
        return;
      }
      if (
        refuseIfThrottled(loginRateLimiter, request, reply, {
          path: AUTH_EXCHANGE_PATH,
          message: "Too many attempts, slow down",
          onThrottled: recordAuthThrottled,
        })
      ) {
        return;
      }
      const loginToken =
        typeof request.body?.token === "string" ? request.body.token : null;
      if (!loginToken) {
        reply.code(400).send({ error: "token required" });
        return;
      }
      // Stage 1 — JWT must be intact, unexpired, and minted for the
      // login flow. `purpose: 'login'` blocks tokens issued for some
      // other future flow (e.g., account-link DMs) from being walked
      // up to a full session here. Tampered / stale / wrong-purpose
      // all collapse into a generic 401 so we don't hand probers a
      // useful distinction.
      const claims = jwt.verify(loginToken, { purpose: "login" });
      if (!claims) {
        const ip = clientKey(request);
        if (shouldRecord(`jwtReject:${ip}`)) {
          botEventLog.record(
            "warn",
            "auth",
            "Login token rejected (invalid/expired)",
            { ip },
          );
        }
        reply.code(401).send({ error: "Invalid or expired token" });
        return;
      }
      // Stage 2 — JWT info (the user) must still be permitted to log
      // in. Authorization can change between issuance and exchange
      // (role demotion, account removal); resolveLoginRole reflects
      // the current state.
      const role = await resolveLoginRole(claims.userId, ownerIds);
      if (!role) {
        request.log.warn(
          {
            userId: claims.userId,
            guildId: claims.guildId,
            channelId: claims.channelId,
            messageId: claims.messageId,
          },
          "auth.exchange: token user no longer authorized",
        );
        botEventLog.record(
          "warn",
          "auth",
          `Login attempt by deauthorized user: ${claims.userId}`,
          {
            userId: claims.userId,
            guildId: claims.guildId,
            channelId: claims.channelId,
            messageId: claims.messageId,
          },
        );
        reply.code(401).send({ error: "User no longer authorized" });
        return;
      }
      try {
        const { ownerId: _drop, ...tokens } = await auth.issueTokens(
          claims.userId,
        );
        botEventLog.record(
          "info",
          "auth",
          `Admin login: ${claims.userId} role=${role}`,
          {
            userId: claims.userId,
            role,
            guildId: claims.guildId,
            channelId: claims.channelId,
          },
        );
        return tokens;
      } catch (err) {
        // Most plausible cause is the SQLite refresh-token persistence
        // throwing. The full error (which can include SQL error text,
        // file paths, or stack traces) is logged server-side only; the
        // admin UI gets a generic message so we don't leak internal
        // state through botEventLog.
        request.log.error({ err }, "auth.exchange: issueTokens failed");
        botEventLog.record("error", "auth", "Token issuance failed", {
          userId: claims.userId,
        });
        reply.code(500).send({ error: "Token issuance failed" });
      }
    },
  );

  server.post<{ Body: { refreshToken?: unknown } }>(
    AUTH_REFRESH_PATH,
    async (request, reply) => {
      if (!authEnabled) {
        reply.code(503).send({ error: "Auth not configured" });
        return;
      }
      if (
        refuseIfThrottled(refreshRateLimiter, request, reply, {
          path: AUTH_REFRESH_PATH,
          message: "Too many refresh attempts, slow down",
          onThrottled: recordAuthThrottled,
        })
      ) {
        return;
      }
      const refreshToken =
        typeof request.body?.refreshToken === "string"
          ? request.body.refreshToken
          : null;
      if (!refreshToken) {
        reply.code(400).send({ error: "refreshToken required" });
        return;
      }
      const issued = await auth.rotateRefresh(refreshToken);
      if (!issued) {
        reply.code(401).send({ error: "Invalid or expired refresh token" });
        return;
      }
      // Re-check capabilities after rotation: the user may have been
      // removed or had their role stripped since the refresh token was
      // issued. If they now have zero capabilities the new tokens are
      // immediately revoked and the request is rejected — a removed user
      // must not be able to silently extend their session via refresh.
      const caps = await resolveUserCapabilities(issued.ownerId, ownerIds);
      if (caps.size === 0) {
        await auth.revokeOwner(issued.ownerId);
        reply.code(401).send({ error: "User no longer authorized" });
        return;
      }
      const { ownerId: _drop, ...rotated } = issued;
      return rotated;
    },
  );

  server.post("/api/auth/sse-ticket", async (request, reply) => {
    // /api/auth/* is exempt from the global onRequest hook so the
    // ticket endpoint authenticates inline with the same Bearer-token
    // contract every other admin route uses. We deliberately skip the
    // capability join here — the SSE endpoints themselves still go
    // through the hook (with the ticket) and re-resolve capabilities
    // at that point, so capability changes still take effect.
    if (!authEnabled) {
      reply.code(503).send({ error: "Auth not configured" });
      return;
    }
    const header = request.headers.authorization;
    const presented = header?.startsWith("Bearer ") ? header.slice(7) : null;
    const userId = presented ? await auth.verifyAccessToken(presented) : null;
    if (!userId) {
      reply.code(401).send({ error: "Unauthorized" });
      return;
    }
    return await auth.issueSseTicket(userId);
  });

  server.post<{ Body: { refreshToken?: unknown } }>(
    "/api/auth/logout",
    async (request, reply) => {
      if (!authEnabled) {
        reply.code(204).send();
        return;
      }
      const refreshToken =
        typeof request.body?.refreshToken === "string"
          ? request.body.refreshToken
          : null;
      const refreshRevoked = !!refreshToken;
      if (refreshToken) await auth.revokeRefresh(refreshToken);
      // Revoke the presented access token too. Access tokens live in
      // memory (not JWTs), so we can actually invalidate them rather
      // than waiting for TTL. The Authorization header arrives even
      // though /api/auth/* is excluded from the hook.
      const header = request.headers.authorization;
      const accessToken = header?.startsWith("Bearer ")
        ? header.slice(7)
        : null;
      const userId = accessToken
        ? await auth.verifyAccessToken(accessToken)
        : null;
      if (accessToken) await auth.revokeAccess(accessToken);
      if (userId) {
        botEventLog.record("info", "auth", `Admin logout: ${userId}`, {
          userId,
          refreshRevoked,
        });
      }
      reply.code(204).send();
    },
  );

  // Any authenticated user can revoke all of their own tokens across
  // every device in one shot. Useful when a device is lost or a session
  // is suspected compromised. Unlike /api/auth/logout (single-device),
  // this sweeps every access token, refresh token, and SSE ticket for
  // the caller — they will need to log in again on every device.
  server.post("/api/auth/logout-all", async (request, reply) => {
    if (!authEnabled) {
      reply.code(204).send();
      return;
    }
    const header = request.headers.authorization;
    const accessToken = header?.startsWith("Bearer ") ? header.slice(7) : null;
    const userId = accessToken
      ? await auth.verifyAccessToken(accessToken)
      : null;
    if (!userId) {
      reply.code(401).send({ error: "Unauthorized" });
      return;
    }
    await auth.revokeOwner(userId);
    botEventLog.record("info", "auth", `logout-all triggered`, { userId });
    reply.code(204).send();
  });

  // NOTE: the former POST /api/auth/plugin-session was removed with the
  // per-plugin session-key change. It minted an un-plugin-bound token with
  // ALL `plugin:*` caps signed by the shared master key — exactly the
  // cross-plugin reuse the per-plugin keys close. It had no in-repo caller,
  // and post-change its master-signed token would no longer verify against
  // any plugin's (now per-plugin) `sessionVerifyPublicKey` anyway. Plugins
  // mint user WebUI tokens via the plugin-scoped `auth.session` RPC
  // (plugin-rpc-routes.ts), which binds to the calling plugin's key.

  // /api/health, /api/health/live, /api/health/ready are registered
  // by registerSystemRoutes() (web-core/system-routes.ts). They're
  // kept there because readiness checks need the DB + readiness state
  // that are owned by the bootstrap path, not by the web layer itself.

  // Prometheus metrics — auth-bypassed (already whitelisted in the
  // onRequest hook), exposed in OpenMetrics text format. Scrape from
  // an internal network only; the LB / firewall is responsible for
  // not exposing this publicly.
  server.get("/api/metrics", async (_request, reply) => {
    reply.header("Content-Type", metricsRegistry.contentType);
    return metricsRegistry.metrics();
  });

  // HTTP request metrics — record duration + outcome on every
  // response. routerPath is the matched route template (e.g.
  // '/api/guilds/:guildId/feature/role-emoji-groups') which keeps
  // cardinality bounded; falls back to 'unmatched' for 404s so we
  // can spot scanner traffic without polluting the route label set.
  server.addHook("onResponse", async (request, reply) => {
    const route =
      (request as unknown as { routeOptions?: { url?: string } }).routeOptions
        ?.url ??
      (request as unknown as { routerPath?: string }).routerPath ??
      "unmatched";
    const labels = {
      method: request.method,
      status_code: String(reply.statusCode),
      route,
    };
    httpRequestsTotal.inc(labels);
    // reply.elapsedTime is exposed by Fastify since v4.
    const elapsedMs =
      (reply as unknown as { elapsedTime?: number }).elapsedTime ?? 0;
    httpRequestDuration.observe(labels, elapsedMs / 1000);
  });

  // Public key set for service tokens (#126). Outside /api, so it must be
  // a registered route — the SPA not-found handler below would serve
  // index.html for it.
  registerJwksRoute(server);

  // Business-module routes — delegated to a single aggregator so this
  // file stays focused on web infrastructure (Fastify, auth/throttle
  // hooks, auth routes, metrics, static). See module-routes.ts (PM-4).
  const bot = options.bot;
  await registerModuleRoutes(server, {
    bot,
    reconciler: options.reconciler,
    commandNamespace: options.commandNamespace,
    webhookForwarder: options.webhookForwarder,
    ownerIds,
    provisionEnabled,
    dmInbox: options.dmInbox,
    dmLimiter: options.dmLimiter,
    pluginAttachmentTimeoutMs: options.pluginAttachmentTimeoutMs,
  });

  const staticRoot = options.staticRoot ?? defaultStaticRoot();
  if (staticRoot) {
    await server.register(fastifyStatic, {
      root: staticRoot,
      prefix: "/",
      wildcard: false,
    });

    server.setNotFoundHandler((request, reply) => {
      // /api fall-through is checked first so non-GET methods get the
      // same 401-vs-404 treatment. Otherwise POST /api/auth/nonexistent
      // would short-circuit to 404 here (the auth hook whitelists
      // /api/auth/*) and leak which auth subpaths really exist.
      // dev-mode (both BOT_OWNER_IDS and BOT_OWNER_ID unset) makes
      // the auth hook stamp authUserId="dev" on every request, so
      // this path returns 404 there too — endpoint enumeration only
      // matters once auth is on.
      if (request.url.startsWith("/api")) {
        if (
          request.authUserId ||
          request.pluginAuth ||
          request.behaviorCallback ||
          request.machinePrincipal
        ) {
          reply.code(404).send({ error: "Not Found" });
        } else {
          reply.code(401).send({ error: "Unauthorized" });
        }
        return;
      }
      if (request.method !== "GET") {
        reply.code(404).send({ error: "Not Found" });
        return;
      }
      reply.sendFile("index.html");
    });
  }

  return server;
}

export async function startWebServer(
  options: WebServerOptions,
): Promise<FastifyInstance> {
  const server = await createWebServer({
    bot: options.bot,
    dmInbox: options.dmInbox,
    reconciler: options.reconciler,
    commandNamespace: options.commandNamespace,
    webhookForwarder: options.webhookForwarder,
  });
  await server.listen({
    port: options.port,
    host: options.host ?? "0.0.0.0",
  });
  return server;
}
