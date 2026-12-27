/**
 * #287 — Plugin Cookie Session through the /plugin/<key>/ proxy.
 *
 *   - the cookie rules themselves (plugin-cookie-session.ts);
 *   - the HTTP proxy and the WebSocket proxy over real TCP against an
 *     in-test plugin that echoes the cookie it received and answers with
 *     a fixed set of set-cookie headers;
 *   - the admin grant route (only an admin, only when declared).
 */
import { vi, describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from "vitest";
import { createServer, request as httpRequest, type IncomingHttpHeaders, type Server } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import type { AddressInfo, Socket } from "node:net";

vi.hoisted(() => {
  process.env.SQLITE_DB_PATH = ":memory:";
  process.env.NODE_ENV = "test";
});

vi.mock("../src/utils/host-policy.js", () => ({
  assertPluginTarget: vi.fn().mockResolvedValue(undefined),
  resolvePluginTarget: vi.fn(async () => [{ address: "127.0.0.1", family: 4 }]),
  HostPolicyError: class HostPolicyError extends Error {},
}));

vi.mock("../src/modules/plugin-system/plugin-event-bridge.service.js", () => ({
  rebuildEventIndex: vi.fn().mockResolvedValue(undefined),
  dispatchEventToPlugins: vi.fn(),
  getEventIndexSize: vi.fn().mockReturnValue(0),
  applyPluginChange: vi.fn(),
  removePluginFromIndex: vi.fn(),
  dropDispatchPoolForPlugin: vi.fn(),
  getDispatchPoolSnapshot: vi.fn().mockReturnValue([]),
  stopDispatchPool: vi.fn().mockResolvedValue(undefined),
}));

import { sequelize } from "../src/db.js";
import { Plugin, findPluginByKey, upsertPluginRegistration } from "../src/modules/plugin-system/models/plugin.model.js";
import { invalidateAllPluginCache } from "../src/modules/plugin-system/plugin-lookup-cache.js";
import {
  forwardPluginCookies,
  scopePluginSetCookie,
  scopePluginSetCookies,
  isCookieSessionActive,
} from "../src/modules/plugin-system/plugin-cookie-session.js";
import { AdminAuditLog } from "../src/modules/admin/models/admin-audit-log.model.js";

const KEY = "cookie-plugin";
const NOW = new Date("2026-12-17T00:00:00Z");

// ── unit: the rules ─────────────────────────────────────────────────────────

describe("forwardPluginCookies", () => {
  it("forwards only the plugin's namespace, unprefixed", () => {
    expect(
      forwardPluginCookies(
        "karyl_session=bot; kcp.cookie-plugin.sid=abc; kcp.other.sid=x; sid=plain; kcp.cookie-plugin.theme=dark",
        KEY,
      ),
    ).toBe("sid=abc; theme=dark");
  });

  it("forwards nothing when no cookie is in the namespace", () => {
    expect(forwardPluginCookies("karyl_session=bot; kcp.other.sid=x", KEY)).toBeUndefined();
    expect(forwardPluginCookies(undefined, KEY)).toBeUndefined();
  });

  it("does not let a key that is a prefix of another read the other's namespace", () => {
    expect(forwardPluginCookies("kcp.cookie-plugin-2.sid=x", KEY)).toBeUndefined();
  });

  it("skips names the plugin could not have set (reserved / browser prefixes)", () => {
    expect(
      forwardPluginCookies(
        "kcp.cookie-plugin.kcp.other.sid=x; kcp.cookie-plugin.__Host-a=1; kcp.cookie-plugin.=e",
        KEY,
      ),
    ).toBeUndefined();
  });
});

describe("scopePluginSetCookie", () => {
  const scope = (v: string, secure = false) => scopePluginSetCookie(v, KEY, { secure, now: NOW });

  it("prefixes the name and forces Path, HttpOnly, SameSite=Lax; drops Domain", () => {
    expect(scope("sid=abc; Path=/; Domain=evil.example; SameSite=None")).toBe(
      "kcp.cookie-plugin.sid=abc; Path=/plugin/cookie-plugin/; HttpOnly; SameSite=Lax",
    );
  });

  it("keeps SameSite=Strict and adds Secure on HTTPS", () => {
    expect(scope("sid=abc; SameSite=strict", true)).toBe(
      "kcp.cookie-plugin.sid=abc; Path=/plugin/cookie-plugin/; HttpOnly; Secure; SameSite=Strict",
    );
  });

  it("caps Max-Age and Expires at 30 days, keeps shorter ones", () => {
    expect(scope("a=1; Max-Age=99999999")).toContain("; Max-Age=2592000;");
    expect(scope("a=1; Max-Age=60")).toContain("; Max-Age=60;");
    expect(scope("a=1; Expires=Wed, 01 Jan 2031 00:00:00 GMT")).toContain(
      "; Expires=Sat, 16 Jan 2027 00:00:00 GMT;",
    );
    expect(scope("a=1")).not.toMatch(/Expires|Max-Age/);
  });

  it("drops bot / other-namespace / browser-prefixed names", () => {
    expect(scope("kcp.other.sid=x")).toBeNull();
    expect(scope("KCP.cookie-plugin.sid=x")).toBeNull();
    expect(scope("__Host-sid=x; Path=/; Secure")).toBeNull();
    expect(scope("__secure-sid=x")).toBeNull();
  });

  it("drops what it cannot parse or what is too large", () => {
    expect(scope("no-equals-sign")).toBeNull();
    expect(scope("=value")).toBeNull();
    expect(scope("bad name=x")).toBeNull();
    expect(scope("a=b c")).toBeNull();
    expect(scope("a=1; Expires=not-a-date")).toBeNull();
    expect(scope("a=1; Max-Age=soon")).toBeNull();
    expect(scope(`a=${"x".repeat(4096)}`)).toBeNull();
  });

  // The 4096-byte limit is on `name=value` as the browser stores it, i.e.
  // after the `kcp.<key>.` prefix is added.
  it("keeps a name=value of exactly 4096 bytes and drops 4097", () => {
    const prefix = `kcp.${KEY}.`;
    const valueOf = (bytes: number) => "x".repeat(bytes - prefix.length - "a=".length);
    const kept = scope(`a=${valueOf(4096)}`);
    expect(kept).not.toBeNull();
    expect(Buffer.byteLength(kept!.split(";")[0])).toBe(4096);
    expect(kept!.startsWith(`${prefix}a=x`)).toBe(true);
    expect(scope(`a=${valueOf(4097)}`)).toBeNull();
  });

  // A plugin deletes its own cookie the usual way; the deletion must reach
  // the browser under the same scoped name and Path as the cookie it set.
  it("forwards Max-Age=0 and a past Expires, scoped, so a plugin can delete its cookie", () => {
    expect(scope("sid=; Path=/; Max-Age=0")).toBe(
      "kcp.cookie-plugin.sid=; Path=/plugin/cookie-plugin/; Max-Age=0; HttpOnly; SameSite=Lax",
    );
    expect(scope("sid=; Max-Age=-1")).toBe(
      "kcp.cookie-plugin.sid=; Path=/plugin/cookie-plugin/; Max-Age=-1; HttpOnly; SameSite=Lax",
    );
    expect(scope("sid=gone; Path=/x; Expires=Thu, 01 Jan 1970 00:00:00 GMT")).toBe(
      "kcp.cookie-plugin.sid=gone; Path=/plugin/cookie-plugin/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax",
    );
    expect(
      scopePluginSetCookies(["sid=; Max-Age=0"], KEY, { active: true, secure: true, now: NOW }),
    ).toEqual([
      "kcp.cookie-plugin.sid=; Path=/plugin/cookie-plugin/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    ]);
  });

  it("keeps at most 20 per response and drops all without a Cookie Session", () => {
    const many = Array.from({ length: 25 }, (_, i) => `c${i}=1`);
    expect(scopePluginSetCookies(many, KEY, { active: true, secure: false })).toHaveLength(20);
    expect(scopePluginSetCookies(many, KEY, { active: false, secure: false })).toEqual([]);
  });

  it("is active only when declared AND granted", () => {
    const declared = JSON.stringify({ cookie_session: true });
    expect(isCookieSessionActive({ cookieSessionGranted: true, manifestJson: declared })).toBe(true);
    expect(isCookieSessionActive({ cookieSessionGranted: false, manifestJson: declared })).toBe(false);
    expect(isCookieSessionActive({ cookieSessionGranted: true, manifestJson: "{}" })).toBe(false);
  });
});

// ── proxies over real TCP ───────────────────────────────────────────────────

const PLUGIN_SET_COOKIES = [
  "sid=new; Path=/; Domain=evil.example",
  "karyl_session=hijack",
  "kcp.other.sid=steal",
  "__Host-x=1; Path=/; Secure",
];
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

let upstream: Server;
let upstreamPort = 0;
const seenCookies: Array<string | undefined> = [];

let bot: import("fastify").FastifyInstance;
let botPort = 0;

async function createPlugin(opts: { declared: boolean; granted: boolean }) {
  await Plugin.create({
    pluginKey: KEY,
    name: KEY,
    version: "1.0.0",
    url: `http://127.0.0.1:${upstreamPort}`,
    manifestJson: JSON.stringify(opts.declared ? { cookie_session: true } : {}),
    tokenHash: "x",
    status: "active",
    enabled: true,
    cookieSessionGranted: opts.granted,
  });
  invalidateAllPluginCache();
}

const BROWSER_COOKIE = "karyl_session=bot-secret; kcp.cookie-plugin.sid=mine; kcp.other.sid=theirs";

function httpGet(path: string): Promise<{ status: number; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: "127.0.0.1", port: botPort, path, headers: { Cookie: BROWSER_COOKIE } }, (res) => {
      res.resume();
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers }));
    });
    req.on("error", reject);
    req.end();
  });
}

function wsUpgrade(path: string): Promise<{ status: number; headers: IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({
      host: "127.0.0.1",
      port: botPort,
      path,
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": randomBytes(16).toString("base64"),
        Cookie: BROWSER_COOKIE,
      },
    });
    req.on("upgrade", (res, socket) => {
      socket.destroy();
      resolve({ status: 101, headers: res.headers });
    });
    req.on("response", (res) => {
      res.resume();
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers }));
    });
    req.on("error", reject);
    req.end();
  });
}

beforeAll(async () => {
  await sequelize.sync({ force: true });
  upstream = createServer((req, res) => {
    seenCookies.push(req.headers.cookie);
    res.setHeader("Set-Cookie", PLUGIN_SET_COOKIES);
    res.end("ok");
  });
  upstream.on("upgrade", (req, socket: Socket) => {
    seenCookies.push(req.headers.cookie);
    socket.on("error", () => {});
    const accept = createHash("sha1").update(String(req.headers["sec-websocket-key"]) + WS_GUID).digest("base64");
    socket.end(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n` +
        PLUGIN_SET_COOKIES.map((c) => `Set-Cookie: ${c}\r\n`).join("") +
        "\r\n",
    );
  });
  await new Promise<void>((r) => upstream.listen(0, "127.0.0.1", () => r()));
  upstreamPort = (upstream.address() as AddressInfo).port;

  const fastify = (await import("fastify")).default;
  const { registerPluginProxy } = await import("../src/modules/plugin-system/plugin-proxy.js");
  const { attachPluginWsProxy } = await import("../src/modules/plugin-system/plugin-ws-proxy.js");
  bot = fastify({ logger: false });
  await bot.register(async (instance) => {
    await registerPluginProxy(instance);
  });
  attachPluginWsProxy(bot, { baseUrl: null });
  await bot.listen({ port: 0, host: "127.0.0.1" });
  botPort = (bot.server.address() as AddressInfo).port;
}, 60_000);

beforeEach(async () => {
  seenCookies.length = 0;
  await Plugin.destroy({ where: {} });
  invalidateAllPluginCache();
});

afterAll(async () => {
  await bot.close();
  await new Promise<void>((r) => upstream.close(() => r()));
  await sequelize.close();
});

const PATHS = [
  ["HTTP", (p: string) => httpGet(p), 200],
  ["WebSocket", (p: string) => wsUpgrade(p), 101],
] as const;

for (const [kind, send, okStatus] of PATHS) {
  describe(`${kind} proxy`, () => {
    for (const opts of [
      { declared: false, granted: false },
      { declared: false, granted: true },
      { declared: true, granted: false },
    ]) {
      it(`strips every cookie both ways (declared=${opts.declared}, granted=${opts.granted})`, async () => {
        await createPlugin(opts);
        const r = await send(`/plugin/${KEY}/page`);
        expect(r.status).toBe(okStatus);
        expect(seenCookies).toEqual([undefined]);
        expect(r.headers["set-cookie"]).toBeUndefined();
      });
    }

    it("declared and granted: its namespace round-trips, nothing else does", async () => {
      await createPlugin({ declared: true, granted: true });
      const r = await send(`/plugin/${KEY}/page`);
      expect(r.status).toBe(okStatus);
      // The bot's session and the other plugin's cookie never reach it.
      expect(seenCookies).toEqual(["sid=mine"]);
      // Only the plugin's own cookie comes back, in its namespace; the
      // attempts at the bot's name, another namespace and __Host- fail
      // (karyl_session lands as kcp.<key>.karyl_session, under /plugin/<key>/).
      expect(r.headers["set-cookie"]).toEqual([
        `kcp.${KEY}.sid=new; Path=/plugin/${KEY}/; HttpOnly; SameSite=Lax`,
        `kcp.${KEY}.karyl_session=hijack; Path=/plugin/${KEY}/; HttpOnly; SameSite=Lax`,
      ]);
    });
  });
}

// ── admin grant ─────────────────────────────────────────────────────────────

describe("PUT /api/plugins/:id/cookie-session", () => {
  let admin: import("fastify").FastifyInstance;
  let caps = new Set(["admin"]);

  beforeAll(async () => {
    const fastify = (await import("fastify")).default;
    const { registerPluginRoutes } = await import("../src/modules/plugin-system/plugin-routes.js");
    admin = fastify({ logger: false });
    admin.addHook("onRequest", (req, _reply, done) => {
      (req as unknown as { authUserId: string }).authUserId = "admin-user";
      (req as unknown as { authCapabilities: Set<string> }).authCapabilities = caps;
      done();
    });
    await registerPluginRoutes(admin, { reconciler: { reconcileAll: vi.fn() } as never });
    await admin.ready();
  });
  afterEach(() => {
    caps = new Set(["admin"]);
  });
  afterAll(async () => {
    await admin.close();
  });

  async function seed(declared: boolean): Promise<number> {
    const row = await upsertPluginRegistration({
      pluginKey: KEY,
      name: KEY,
      version: "1.0.0",
      url: "http://localhost:9999",
      manifestJson: JSON.stringify(declared ? { cookie_session: true } : {}),
      tokenHash: "h",
    });
    return row.id;
  }
  const put = (id: number, payload: unknown) =>
    admin.inject({ method: "PUT", url: `/api/plugins/${id}/cookie-session`, payload: payload as object });

  it("grants a declared plugin, audits it, and survives re-registration", async () => {
    const id = await seed(true);
    const res = await put(id, { granted: true });
    expect(res.statusCode).toBe(200);
    expect(res.json().cookieSession).toEqual({ declared: true, granted: true, active: true });
    const audit = await AdminAuditLog.findOne({ where: { action: "plugin.cookie_session.grant" } });
    expect(audit).not.toBeNull();

    await seed(true); // re-register
    expect((await findPluginByKey(KEY))?.cookieSessionGranted).toBe(true);
    // Manifest stops declaring it: grant kept, no longer active.
    await seed(false);
    const row = await findPluginByKey(KEY);
    expect(row?.cookieSessionGranted).toBe(true);
    expect(isCookieSessionActive(row!)).toBe(false);

    expect((await put(id, { granted: false })).json().cookieSession.granted).toBe(false);
  });

  it("refuses to grant a plugin whose manifest does not declare it", async () => {
    const id = await seed(false);
    const res = await put(id, { granted: true });
    expect(res.statusCode).toBe(409);
    expect((await findPluginByKey(KEY))?.cookieSessionGranted).toBe(false);
  });

  it("is admin-only and validates the body", async () => {
    const id = await seed(true);
    expect((await put(id, { granted: "yes" })).statusCode).toBe(400);
    caps = new Set();
    expect((await put(id, { granted: true })).statusCode).toBe(403);
    expect((await findPluginByKey(KEY))?.cookieSessionGranted).toBe(false);
  });

  it("registration never writes the grant, even when the manifest declares it", async () => {
    await seed(true);
    expect((await findPluginByKey(KEY))?.cookieSessionGranted).toBe(false);
  });
});
