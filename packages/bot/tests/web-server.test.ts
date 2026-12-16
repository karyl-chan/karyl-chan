import {
  vi,
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";
import type { FastifyInstance } from "fastify";
import type { Client } from "discord.js";
import { mkdtempSync, writeFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { generateKeyPairSync } from "crypto";

// Pin the shared sequelize singleton to in-memory SQLite *before* any
// import below pulls db.ts into the module graph. Without this, the
// auth-enabled exchange test below queries authorized_users on whatever
// database the env points at — locally it works because data/database.sqlite
// happens to exist with the right schema, but CI starts clean and the
// missing table surfaces as a 500 instead of the expected 401.
vi.hoisted(() => {
  process.env.SQLITE_DB_PATH = ":memory:";
});

import { sequelize } from "../src/db.js";
import { AuthorizedUser } from "../src/modules/admin/models/authorized-user.model.js";
import { createWebServer } from "../src/modules/web-core/server.js";
import { AuthStore } from "../src/modules/web-core/auth-store.service.js";
import {
  __setSessionStoreForTests,
  __resetAdaptersForTests,
} from "../src/adapters/registry.js";
import {
  JwtService,
  type JwtClaims,
} from "../src/modules/web-core/jwt.service.js";
import { botEventLog } from "../src/modules/bot-events/bot-event-log.js";
import { MachineToken } from "../src/modules/provisioning/models/machine-token.model.js";
import {
  __resetMachineTokenUsageForTests,
  createMachineToken,
} from "../src/modules/provisioning/machine-token.service.js";
import { parseAllowlistEntries } from "../src/utils/webhook-allowlist.js";

interface FakeBotOptions {
  ready?: boolean;
  userTag?: string | null;
  userId?: string | null;
  guildCount?: number;
  uptime?: number | null;
}

function makeFakeBot(options: FakeBotOptions = {}): Client {
  const ready = options.ready ?? false;
  const user =
    options.userTag || options.userId
      ? { tag: options.userTag ?? null, id: options.userId ?? null }
      : null;
  return {
    isReady: () => ready,
    user,
    guilds: { cache: { size: options.guildCount ?? 0 } },
    uptime: options.uptime ?? null,
  } as unknown as Client;
}

describe("web server", () => {

  describe("without static root", () => {
    let server: FastifyInstance;

    beforeAll(async () => {
      server = await createWebServer({ staticRoot: undefined });
      await server.ready();
    });

    afterAll(async () => {
      await server.close();
    });

    describe("GET /api/health", () => {
      it("responds 200 with status ok", async () => {
        const response = await server.inject({
          method: "GET",
          url: "/api/health",
        });
        expect(response.statusCode).toBe(200);
        const body = response.json();
        expect(body.status).toBe("ok");
      });

      it("includes uptime as a non-negative number", async () => {
        const response = await server.inject({
          method: "GET",
          url: "/api/health",
        });
        const body = response.json();
        expect(typeof body.uptime).toBe("number");
        expect(body.uptime).toBeGreaterThanOrEqual(0);
      });

      it("includes an ISO timestamp", async () => {
        const response = await server.inject({
          method: "GET",
          url: "/api/health",
        });
        const body = response.json();
        expect(body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
      });
    });
  });

  describe("with static root (SPA fallback)", () => {
    let server: FastifyInstance;
    let staticRoot: string;

    beforeAll(async () => {
      staticRoot = mkdtempSync(join(tmpdir(), "karyl-web-test-"));
      writeFileSync(
        join(staticRoot, "index.html"),
        "<!doctype html><title>spa</title>",
      );
      writeFileSync(join(staticRoot, "real-asset.txt"), "hello");
      server = await createWebServer({ staticRoot });
      await server.ready();
    });

    afterAll(async () => {
      await server.close();
      rmSync(staticRoot, { recursive: true, force: true });
    });

    it("serves existing static files directly", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/real-asset.txt",
      });
      expect(response.statusCode).toBe(200);
      expect(response.body).toBe("hello");
    });

    it("falls back to index.html for unknown client-side routes", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/some/client/route",
      });
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain("<title>spa</title>");
    });

    it("falls back to index.html for /auth so the SPA can read query params", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/auth?token=abc",
      });
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain("<title>spa</title>");
    });

    it("returns 404 for unknown /api routes (no SPA fallback)", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/does-not-exist",
      });
      expect(response.statusCode).toBe(404);
      expect(response.json().error).toBe("Not Found");
    });

    it("returns 404 for non-GET requests that fall through", async () => {
      const response = await server.inject({
        method: "POST",
        url: "/some/client/route",
      });
      expect(response.statusCode).toBe(404);
    });
  });

  describe("GET /api/bot/status", () => {
    it("is not registered when no bot is provided", async () => {
      const server = await createWebServer({ staticRoot: undefined });
      await server.ready();
      try {
        const response = await server.inject({
          method: "GET",
          url: "/api/bot/status",
        });
        expect(response.statusCode).toBe(404);
      } finally {
        await server.close();
      }
    });

    it("reports not-ready state when the bot is still connecting", async () => {
      const bot = makeFakeBot({ ready: false });
      const server = await createWebServer({ staticRoot: undefined, bot });
      await server.ready();
      try {
        const response = await server.inject({
          method: "GET",
          url: "/api/bot/status",
        });
        expect(response.statusCode).toBe(200);
        const body = response.json();
        expect(body.ready).toBe(false);
        expect(body.userTag).toBeNull();
        expect(body.userId).toBeNull();
      } finally {
        await server.close();
      }
    });

    it("reports ready state with user info and guild count", async () => {
      const bot = makeFakeBot({
        ready: true,
        userTag: "karyl#0001",
        userId: "123",
        guildCount: 3,
        uptime: 5000,
      });
      const server = await createWebServer({ staticRoot: undefined, bot });
      await server.ready();
      try {
        const response = await server.inject({
          method: "GET",
          url: "/api/bot/status",
        });
        expect(response.statusCode).toBe(200);
        const body = response.json();
        expect(body.ready).toBe(true);
        expect(body.userTag).toBe("karyl#0001");
        expect(body.userId).toBe("123");
        expect(body.guildCount).toBe(3);
        expect(body.uptimeMs).toBe(5000);
      } finally {
        await server.close();
      }
    });

    it("defaults uptimeMs to 0 when bot.uptime is null", async () => {
      const bot = makeFakeBot({ ready: true, uptime: null });
      const server = await createWebServer({ staticRoot: undefined, bot });
      await server.ready();
      try {
        const response = await server.inject({
          method: "GET",
          url: "/api/bot/status",
        });
        const body = response.json();
        expect(body.uptimeMs).toBe(0);
      } finally {
        await server.close();
      }
    });
  });

  describe("machine tokens on the auth hook (ADR 0005)", () => {
    const OWNER_ID = "1234567890";
    const cidrs = (...entries: string[]) =>
      parseAllowlistEntries(entries, { name: "PROVISION_API_ALLOWED_CIDRS", allowHostnames: false });
    const servers: FastifyInstance[] = [];
    let store: AuthStore;

    async function serverWith(opts: {
      ownerIds?: string[];
      enabled?: boolean;
      allowedCidrs?: string[];
      logStream?: { write(line: string): void };
    }): Promise<FastifyInstance> {
      const server = await createWebServer({
        staticRoot: undefined,
        jwtService: new JwtService(generateKeyPairSync("ed25519").privateKey),
        ownerIds: opts.ownerIds ?? [OWNER_ID],
        provision: {
          enabled: opts.enabled ?? true,
          allowedCidrs: cidrs(...(opts.allowedCidrs ?? [])),
        },
        logStream: opts.logStream,
      });
      await server.ready();
      servers.push(server);
      return server;
    }

    // Every test with an owner and the channel on shares one server (each
    // server registers every module's routes — #235's full-suite load).
    // It allows 127.0.0.0/8 (inject's default address) and 10.0.0.0/8;
    // tests pick a remoteAddress of their own to stay apart in the
    // per-IP failure limiter. Its request log is kept in `logLines`.
    const logLines: string[] = [];
    let shared: Promise<FastifyInstance> | null = null;
    const defaultServer = () =>
      (shared ??= serverWith({
        allowedCidrs: ["127.0.0.0/8", "10.0.0.0/8"],
        logStream: { write: (line) => void logLines.push(line) },
      }));

    async function machineToken(): Promise<string> {
      const { plaintext } = await createMachineToken(
        { name: "ci-test", scopes: ["provision.read"], allowedKeys: ["*"], expiresInDays: 90 },
        OWNER_ID,
      );
      return plaintext;
    }

    beforeAll(async () => {
      await AuthorizedUser.sync({ force: true });
      await MachineToken.sync({ force: true });
      store = new AuthStore();
      __setSessionStoreForTests(store);
    });

    afterEach(() => __resetMachineTokenUsageForTests());

    afterAll(async () => {
      await Promise.all(servers.map((s) => s.close()));
      store.stop();
    });

    it("refuses a machine token on an admin route with 401", async () => {
      const server = await defaultServer();
      const token = await machineToken();
      for (const url of ["/api/admin/me", "/api/dm/channels", "/api/machine-tokens"]) {
        const res = await server.inject({
          method: "GET",
          url,
          headers: { authorization: `Bearer ${token}` },
        });
        expect(res.statusCode, url).toBe(401);
      }
    });

    it("lets a machine token through to /api/provision/* (no route yet: 404, not 401)", async () => {
      const server = await defaultServer();
      const res = await server.inject({
        method: "GET",
        url: "/api/provision/plugins",
        headers: { authorization: `Bearer ${await machineToken()}` },
      });
      expect(res.statusCode).toBe(404);
    });

    it("refuses a session access token on /api/provision/*", async () => {
      const server = await defaultServer();
      const { accessToken } = await store.issueTokens(OWNER_ID);
      const res = await server.inject({
        method: "GET",
        url: "/api/provision/plugins",
        headers: { authorization: `Bearer ${accessToken}` },
      });
      expect(res.statusCode).toBe(401);
    });

    it("does not hand /api/provision/* or machine-token issuing the dev bypass when no owner is set", async () => {
      // With the dev bypass every other /api path gets the synthetic
      // admin (authenticated → 404 for an unknown route); the provision
      // branch runs before it, so no machine token means 401.
      const server = await serverWith({ ownerIds: [] });
      const other = await server.inject({ method: "GET", url: "/api/does-not-exist" });
      expect(other.statusCode).toBe(404);
      const res = await server.inject({ method: "GET", url: "/api/provision/plugins" });
      expect(res.statusCode).toBe(401);
      const withToken = await server.inject({
        method: "GET",
        url: "/api/provision/plugins",
        headers: { authorization: `Bearer ${await machineToken()}` },
      });
      expect(withToken.statusCode).toBe(404);
      // and the synthetic admin may not issue machine tokens either
      const issue = await server.inject({
        method: "POST",
        url: "/api/machine-tokens",
        payload: { name: "agent-local", scopes: ["provision.read"], allowedKeys: ["*"] },
      });
      expect(issue.statusCode).toBe(403);
    });

    it("answers 404 on /api/provision/* while the API is off", async () => {
      const server = await serverWith({ enabled: false });
      const token = await machineToken();
      for (const headers of [{}, { authorization: `Bearer ${token}` }]) {
        const res = await server.inject({ method: "GET", url: "/api/provision/plugins", headers });
        expect(res.statusCode).toBe(404);
      }
    });

    it("refuses a client outside PROVISION_API_ALLOWED_CIDRS", async () => {
      const server = await defaultServer();
      const token = await machineToken();
      const from = (remoteAddress: string) =>
        server.inject({
          method: "GET",
          url: "/api/provision/plugins",
          remoteAddress,
          headers: { authorization: `Bearer ${token}` },
        });
      expect((await from("192.168.1.5")).statusCode).toBe(403);
      expect((await from("10.1.2.3")).statusCode).toBe(404);
    });

    it("throttles failed authentications per IP", async () => {
      const server = await defaultServer();
      const codes: number[] = [];
      for (let i = 0; i < 12; i++) {
        const res = await server.inject({
          method: "GET",
          url: "/api/provision/plugins",
          remoteAddress: "10.0.0.99",
          headers: { authorization: `Bearer kcm_wrong-${i}` },
        });
        codes.push(res.statusCode);
      }
      expect(codes.slice(0, 10)).toEqual(Array(10).fill(401));
      expect(codes.slice(10)).toEqual([429, 429]);
      // another client is not held back by it
      const other = await server.inject({
        method: "GET",
        url: "/api/provision/plugins",
        remoteAddress: "10.0.0.98",
        headers: { authorization: `Bearer ${await machineToken()}` },
      });
      expect(other.statusCode).toBe(404);
    });

    it("keeps the Authorization header out of the request log", async () => {
      const server = await defaultServer();
      const lines = logLines;
      const token = await machineToken();
      await server.inject({
        method: "GET",
        url: "/api/provision/plugins",
        headers: { authorization: `Bearer ${token}` },
      });
      const incoming = lines.map((l) => JSON.parse(l)).filter((l) => l.msg === "incoming request");
      expect(incoming.length).toBeGreaterThan(0);
      for (const entry of incoming) expect(entry.req).not.toHaveProperty("headers");
      const all = lines.join("\n");
      expect(all).not.toContain(token);
      expect(all.toLowerCase()).not.toContain("authorization");
    });
  });

  describe("with BOT_OWNER_ID set (auth enabled)", () => {
    const OWNER_ID = "1234567890";
    const baseClaims: JwtClaims = {
      purpose: "login",
      userId: OWNER_ID,
      guildId: null,
      channelId: "dm-channel",
      messageId: "msg-1",
    };
    let server: FastifyInstance;
    let store: AuthStore;
    let jwt: JwtService;

    beforeAll(async () => {
      // resolveLoginRole hits authorized_users for any non-owner
      // userId; the table needs to exist even though the test only
      // expects to find it empty. Only that table: a full
      // sequelize.sync() is ~185 serial SQLite round trips for the 32
      // models createWebServer registers, each waiting on the scheduler
      // under full-suite load (#181, #235).
      await AuthorizedUser.sync({ force: true });
      store = new AuthStore();
      __setSessionStoreForTests(store);
      jwt = new JwtService(generateKeyPairSync("ed25519").privateKey);
      server = await createWebServer({
        staticRoot: undefined,
        jwtService: jwt,
        ownerIds: [OWNER_ID],
      });
      await server.ready();
    });

    afterAll(async () => {
      await server.close();
      store.stop();
      await sequelize.close();
    });

    it("rejects /api requests without an Authorization header", async () => {
      // /api/health is intentionally whitelisted (docker healthcheck);
      // hit a real protected route to exercise the auth gate.
      const response = await server.inject({
        method: "GET",
        url: "/api/dm/channels",
      });
      expect(response.statusCode).toBe(401);
    });

    it("rejects /api requests with an invalid bearer token", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/dm/channels",
        headers: { authorization: "Bearer not-a-real-token" },
      });
      expect(response.statusCode).toBe(401);
    });

    it("accepts /api requests with a valid access token", async () => {
      const { accessToken } = await store.issueTokens(OWNER_ID);
      const response = await server.inject({
        method: "GET",
        url: "/api/health",
        headers: { authorization: `Bearer ${accessToken}` },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().status).toBe("ok");
    });

    it("does not gate /api/auth/* (unauthenticated callers reach the handler)", async () => {
      const response = await server.inject({
        method: "POST",
        url: "/api/auth/exchange",
        payload: {},
      });
      expect(response.statusCode).toBe(400);
      expect(response.json().error).toBe("token required");
    });

    it("exchanges a valid login JWT for access + refresh tokens", async () => {
      const { token } = jwt.sign(baseClaims);
      const response = await server.inject({
        method: "POST",
        url: "/api/auth/exchange",
        payload: { token },
      });
      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(typeof body.accessToken).toBe("string");
      expect(typeof body.refreshToken).toBe("string");
      expect(body.accessExpiresAt).toBeGreaterThan(Date.now());
      expect(body.refreshExpiresAt).toBeGreaterThan(body.accessExpiresAt);
    });

    it("rejects an expired login JWT", async () => {
      const past = Date.now() - 10 * 60 * 1000;
      const { token } = jwt.sign(baseClaims, { now: past });
      const response = await server.inject({
        method: "POST",
        url: "/api/auth/exchange",
        payload: { token },
      });
      expect(response.statusCode).toBe(401);
    });

    it("rejects a JWT for a user who is not (or no longer) authorized", async () => {
      // Stage-2 check: the token is structurally valid + unexpired,
      // but resolveLoginRole returns null because this user isn't
      // the owner and isn't in authorized_users.
      const { token } = jwt.sign({ ...baseClaims, userId: "someone-else" });
      const response = await server.inject({
        method: "POST",
        url: "/api/auth/exchange",
        payload: { token },
      });
      expect(response.statusCode).toBe(401);
    });

    it("rejects a JWT signed by a different key", async () => {
      const otherJwt = new JwtService(generateKeyPairSync("ed25519").privateKey);
      const { token } = otherJwt.sign(baseClaims);
      const response = await server.inject({
        method: "POST",
        url: "/api/auth/exchange",
        payload: { token },
      });
      expect(response.statusCode).toBe(401);
    });

    it("rejects a JWT minted for a different purpose", async () => {
      // Token is structurally valid + signed by the same JWT
      // service, but `purpose: 'link-account'` doesn't match the
      // login endpoint's required purpose.
      const { token } = jwt.sign({ ...baseClaims, purpose: "link-account" });
      const response = await server.inject({
        method: "POST",
        url: "/api/auth/exchange",
        payload: { token },
      });
      expect(response.statusCode).toBe(401);
    });

    it("rotates the refresh token and revokes the old one", async () => {
      const initial = await store.issueTokens(OWNER_ID);
      const refreshed = await server.inject({
        method: "POST",
        url: "/api/auth/refresh",
        payload: { refreshToken: initial.refreshToken },
      });
      expect(refreshed.statusCode).toBe(200);
      const next = refreshed.json();
      expect(next.refreshToken).not.toBe(initial.refreshToken);

      const reuse = await server.inject({
        method: "POST",
        url: "/api/auth/refresh",
        payload: { refreshToken: initial.refreshToken },
      });
      expect(reuse.statusCode).toBe(401);
    });

    it("logout revokes the refresh token", async () => {
      const issued = await store.issueTokens(OWNER_ID);
      const logoutResp = await server.inject({
        method: "POST",
        url: "/api/auth/logout",
        payload: { refreshToken: issued.refreshToken },
      });
      expect(logoutResp.statusCode).toBe(204);
      const reuse = await server.inject({
        method: "POST",
        url: "/api/auth/refresh",
        payload: { refreshToken: issued.refreshToken },
      });
      expect(reuse.statusCode).toBe(401);
    });

    // Issue 4.2 fix: setNotFoundHandler must return 401 (not 404) for
    // unauthenticated /api/* paths, so attackers cannot enumerate endpoints
    // by comparing "protected" (401) vs "missing" (404) responses.
    describe("setNotFoundHandler: 401 vs 404 for /api/* (issue 4.2)", () => {
      let spaServer: FastifyInstance;
      let spaStore: AuthStore;
      let spaStaticRoot: string;

      beforeAll(async () => {
        spaStaticRoot = mkdtempSync(join(tmpdir(), "karyl-web-notfound-"));
        writeFileSync(
          join(spaStaticRoot, "index.html"),
          "<!doctype html><title>spa</title>",
        );
        spaStore = new AuthStore();
        __setSessionStoreForTests(spaStore);
        spaServer = await createWebServer({
          staticRoot: spaStaticRoot,
          jwtService: new JwtService(generateKeyPairSync("ed25519").privateKey),
          ownerIds: [OWNER_ID],
        });
        await spaServer.ready();
      });

      afterAll(async () => {
        await spaServer.close();
        spaStore.stop();
        rmSync(spaStaticRoot, { recursive: true, force: true });
      });

      it("returns 401 for unauthenticated GET /api/* that does not exist", async () => {
        const response = await spaServer.inject({
          method: "GET",
          url: "/api/does-not-exist",
        });
        expect(response.statusCode).toBe(401);
        expect(response.json().error).toBe("Unauthorized");
      });

      it("returns 404 for authenticated GET /api/* that does not exist", async () => {
        const { accessToken } = await spaStore.issueTokens(OWNER_ID);
        const response = await spaServer.inject({
          method: "GET",
          url: "/api/does-not-exist",
          headers: { authorization: `Bearer ${accessToken}` },
        });
        expect(response.statusCode).toBe(404);
        expect(response.json().error).toBe("Not Found");
      });

      it("returns 401 for unauthenticated GET /api/auth/* that does not exist", async () => {
        // /api/auth/* skips the auth hook so authUserId is never set;
        // the setNotFoundHandler must still return 401 for unknown sub-paths.
        const response = await spaServer.inject({
          method: "GET",
          url: "/api/auth/nonexistent-endpoint",
        });
        expect(response.statusCode).toBe(401);
        expect(response.json().error).toBe("Unauthorized");
      });

      it("returns 200 for GET /api/health without a token (whitelisted)", async () => {
        const response = await spaServer.inject({
          method: "GET",
          url: "/api/health",
        });
        expect(response.statusCode).toBe(200);
      });

      it("falls back to index.html for non-api GET routes (SPA fallback unchanged)", async () => {
        const response = await spaServer.inject({
          method: "GET",
          url: "/some/spa/route",
        });
        expect(response.statusCode).toBe(200);
        expect(response.body).toContain("<title>spa</title>");
      });

      it("returns 401 for unauthenticated POST /api/auth/* that does not exist", async () => {
        // Same enumeration vector as the GET case but via POST. The
        // /api/* prefix branch must run before the method check so
        // attackers can't probe auth subpaths with non-GET requests.
        const response = await spaServer.inject({
          method: "POST",
          url: "/api/auth/nonexistent-endpoint",
        });
        expect(response.statusCode).toBe(401);
        expect(response.json().error).toBe("Unauthorized");
      });

      it("returns 401 for unauthenticated DELETE /api/* that does not exist", async () => {
        const response = await spaServer.inject({
          method: "DELETE",
          url: "/api/admin/does-not-exist",
        });
        expect(response.statusCode).toBe(401);
        expect(response.json().error).toBe("Unauthorized");
      });
    });
  });

  // Issue 8.1 fix: botEventLog must never expose internal error details
  // (SQL text, file paths, stack traces). Server-side pino log keeps the
  // full error; the admin-UI-visible botEventLog gets a generic message.
  describe("auth.exchange: issueTokens failure does not leak error detail to botEventLog (issue 8.1)", () => {
    const OWNER_ID = "owner-8-1";
    const baseClaims: JwtClaims = {
      purpose: "login",
      userId: OWNER_ID,
      guildId: null,
      channelId: "dm-channel",
      messageId: "msg-8-1",
    };
    let server: FastifyInstance;
    let store: AuthStore;
    let jwt: JwtService;

    beforeAll(async () => {
      // No sequelize.sync() needed: OWNER_ID resolveLoginRole takes the
      // owner bypass path (no DB query), and issueTokens is mocked, so
      // the test never touches the DB. The previous describe already ran
      // sequelize.close(), so we must not call sequelize here.
      store = new AuthStore();
      __setSessionStoreForTests(store);
      jwt = new JwtService(generateKeyPairSync("ed25519").privateKey);
      server = await createWebServer({
        staticRoot: undefined,
        jwtService: jwt,
        ownerIds: [OWNER_ID],
      });
      await server.ready();
    });

    afterAll(async () => {
      await server.close();
      store.stop();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("writes generic 'Token issuance failed' to botEventLog and does not include SQL-like error detail", async () => {
      const SQL_FRAGMENT =
        "SQLITE_CONSTRAINT: UNIQUE constraint failed: refresh_tokens.token_hash";
      vi.spyOn(store, "issueTokens").mockRejectedValueOnce(
        new Error(SQL_FRAGMENT),
      );
      const recordSpy = vi.spyOn(botEventLog, "record");

      const { token } = jwt.sign(baseClaims);
      const response = await server.inject({
        method: "POST",
        url: "/api/auth/exchange",
        payload: { token },
      });

      expect(response.statusCode).toBe(500);

      const authErrorCalls = recordSpy.mock.calls.filter(
        (call) => call[1] === "auth" && call[0] === "error",
      );
      expect(authErrorCalls.length).toBeGreaterThanOrEqual(1);
      for (const call of authErrorCalls) {
        const message = call[2] as string;
        expect(message).not.toContain(SQL_FRAGMENT);
        expect(message).not.toContain("SQLITE_CONSTRAINT");
        expect(message).toBe("Token issuance failed");
        // Metadata must not regress into a leak channel either —
        // serialize the whole context arg and grep the same fragment.
        const contextSerialized = JSON.stringify(call[3] ?? {});
        expect(contextSerialized).not.toContain(SQL_FRAGMENT);
        expect(contextSerialized).not.toContain("SQLITE_CONSTRAINT");
      }
    });
  });
});
