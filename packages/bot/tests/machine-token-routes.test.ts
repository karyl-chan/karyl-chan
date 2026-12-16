/**
 * ADR 0005 — machine tokens and their owner-only admin API.
 *
 *   - only the owner manages them; with no owner configured (the dev
 *     bypass's synthetic "dev" admin) every route refuses
 *   - the plaintext comes back once, at creation, and is stored only as
 *     its hash; the audit carries neither
 *   - a revoked or expired token gets 401 on /api/provision/*
 */
import { vi, describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { generateKeyPairSync } from "crypto";

vi.hoisted(() => {
  process.env.SQLITE_DB_PATH = ":memory:";
});

vi.mock("../src/modules/bot-events/bot-event-log.js", () => ({
  botEventLog: { record: vi.fn() },
}));

import Fastify, { type FastifyInstance } from "fastify";
import { registerMachineTokenRoutes } from "../src/modules/provisioning/machine-token-routes.js";
import { MachineToken } from "../src/modules/provisioning/models/machine-token.model.js";
import {
  __resetMachineTokenUsageForTests,
  verifyMachineToken,
} from "../src/modules/provisioning/machine-token.service.js";
import { AdminAuditLog } from "../src/modules/admin/models/admin-audit-log.model.js";
import { AuthorizedUser } from "../src/modules/admin/models/authorized-user.model.js";
import { listAudit } from "../src/modules/admin/admin-audit.service.js";
import { hashToken } from "../src/utils/crypto.js";
import { createWebServer } from "../src/modules/web-core/server.js";
import { AuthStore } from "../src/modules/web-core/auth-store.service.js";
import { __setSessionStoreForTests } from "../src/adapters/registry.js";
import { JwtService } from "../src/modules/web-core/jwt.service.js";

const OWNER = "100000000000000001";
const ADMIN = "100000000000000002";

const BODY = {
  name: "agent-local",
  scopes: ["provision.read", "provision.write"],
  allowedKeys: ["karyl-radio"],
};

beforeAll(async () => {
  await MachineToken.sync({ force: true });
  await AdminAuditLog.sync({ force: true });
  await AuthorizedUser.sync({ force: true });
});

beforeEach(async () => {
  await MachineToken.destroy({ where: {} });
  await AdminAuditLog.destroy({ where: {} });
  __resetMachineTokenUsageForTests();
});

/** The routes behind a hook that stamps whatever caller the test sets. */
async function routeServer(
  ownerIds: string[],
  caller: () => { userId: string; capabilities: string[] },
  enabled = true,
): Promise<FastifyInstance> {
  const server = Fastify({ logger: false });
  server.addHook("onRequest", async (request) => {
    const c = caller();
    request.authUserId = c.userId;
    request.authCapabilities = new Set(c.capabilities) as never;
  });
  await registerMachineTokenRoutes(server, { ownerIds, enabled });
  await server.ready();
  return server;
}

describe("machine token routes: who may use them", () => {
  let caller = { userId: OWNER, capabilities: ["admin"] };
  let server: FastifyInstance;
  beforeAll(async () => {
    server = await routeServer([OWNER], () => caller);
  });
  afterAll(() => server.close());
  beforeEach(() => {
    caller = { userId: OWNER, capabilities: ["admin"] };
  });

  it("lets the owner list, create and revoke", async () => {
    const created = await server.inject({ method: "POST", url: "/api/machine-tokens", payload: BODY });
    expect(created.statusCode).toBe(201);
    const id = created.json().token.id;
    const list = await server.inject({ method: "GET", url: "/api/machine-tokens" });
    expect(list.statusCode).toBe(200);
    expect(list.json().tokens.map((t: { id: number }) => t.id)).toEqual([id]);
    const revoked = await server.inject({ method: "DELETE", url: `/api/machine-tokens/${id}` });
    expect(revoked.statusCode).toBe(200);
    expect(revoked.json().token.status).toBe("revoked");
  });

  it("refuses an admin who is not the owner", async () => {
    caller = { userId: ADMIN, capabilities: ["admin"] };
    for (const [method, url] of [
      ["GET", "/api/machine-tokens"],
      ["POST", "/api/machine-tokens"],
      ["DELETE", "/api/machine-tokens/1"],
    ] as const) {
      const res = await server.inject({ method, url, payload: method === "POST" ? BODY : undefined });
      expect(res.statusCode, `${method} ${url}`).toBe(403);
    }
    expect(await MachineToken.count()).toBe(0);
  });

  it("validates the body", async () => {
    for (const payload of [
      { ...BODY, name: "" },
      { ...BODY, scopes: [] },
      { ...BODY, scopes: ["admin"] },
      { ...BODY, allowedKeys: [] },
      { ...BODY, allowedKeys: ["Not A Key"] },
      { ...BODY, expiresInDays: 366 },
      { ...BODY, expiresInDays: 0 },
    ]) {
      const res = await server.inject({ method: "POST", url: "/api/machine-tokens", payload });
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
    }
    expect(await MachineToken.count()).toBe(0);
  });

  it("defaults to 90 days and takes at most 365", async () => {
    const now = Date.now();
    const def = (await server.inject({ method: "POST", url: "/api/machine-tokens", payload: BODY })).json();
    const days = (iso: string) => Math.round((Date.parse(iso) - now) / 86_400_000);
    expect(days(def.token.expiresAt)).toBe(90);
    const max = (
      await server.inject({ method: "POST", url: "/api/machine-tokens", payload: { ...BODY, expiresInDays: 365 } })
    ).json();
    expect(days(max.token.expiresAt)).toBe(365);
  });

  it("answers 404 while the provisioning API is off", async () => {
    const off = await routeServer([OWNER], () => caller, false);
    try {
      const res = await off.inject({ method: "GET", url: "/api/machine-tokens" });
      expect(res.statusCode).toBe(404);
    } finally {
      await off.close();
    }
  });
});

describe("machine token routes: the dev bypass", () => {
  it("refuses the synthetic dev admin when no owner is configured", async () => {
    // isOwnerRequest stands aside with no owner; these routes must not.
    const server = await routeServer([], () => ({ userId: "dev", capabilities: ["admin"] }));
    try {
      const create = await server.inject({ method: "POST", url: "/api/machine-tokens", payload: BODY });
      expect(create.statusCode).toBe(403);
      const list = await server.inject({ method: "GET", url: "/api/machine-tokens" });
      expect(list.statusCode).toBe(403);
      expect(await MachineToken.count()).toBe(0);
    } finally {
      await server.close();
    }
  });

  it("refuses them through the real auth hook too (dev mode)", async () => {
    const server = await createWebServer({
      staticRoot: undefined,
      ownerIds: [],
      provision: { enabled: true, allowedCidrs: [] },
    });
    await server.ready();
    try {
      const res = await server.inject({ method: "POST", url: "/api/machine-tokens", payload: BODY });
      expect(res.statusCode).toBe(403);
      expect(await MachineToken.count()).toBe(0);
    } finally {
      await server.close();
    }
  });
});

describe("machine token routes: the plaintext", () => {
  let server: FastifyInstance;
  beforeAll(async () => {
    server = await routeServer([OWNER], () => ({ userId: OWNER, capabilities: ["admin"] }));
  });
  afterAll(() => server.close());

  it("is returned once, as kcm_ + 32 bytes base64url, and stored only as its hash", async () => {
    const res = await server.inject({ method: "POST", url: "/api/machine-tokens", payload: BODY });
    const { token, plaintext } = res.json();
    expect(plaintext).toMatch(/^kcm_[A-Za-z0-9_-]{43}$/);
    expect(token.displayPrefix).toBe(plaintext.slice(0, 8));
    expect(token).not.toHaveProperty("tokenHash");
    expect(JSON.stringify(token)).not.toContain(plaintext);

    const row = await MachineToken.findByPk(token.id);
    expect(row?.getDataValue("tokenHash")).toBe(hashToken(plaintext));

    const list = await server.inject({ method: "GET", url: "/api/machine-tokens" });
    const listed = JSON.stringify(list.json());
    expect(listed).not.toContain(plaintext);
    expect(listed).not.toContain(hashToken(plaintext));
    expect(list.json().tokens[0]).not.toHaveProperty("plaintext");

    const revoke = await server.inject({ method: "DELETE", url: `/api/machine-tokens/${token.id}` });
    expect(JSON.stringify(revoke.json())).not.toContain(plaintext);
  });

  it("is audited on create and revoke without the plaintext or hash", async () => {
    const { token, plaintext } = (
      await server.inject({ method: "POST", url: "/api/machine-tokens", payload: BODY })
    ).json();
    await server.inject({ method: "DELETE", url: `/api/machine-tokens/${token.id}` });
    // revoking again changes nothing and writes no second revoke
    await server.inject({ method: "DELETE", url: `/api/machine-tokens/${token.id}` });

    const rows = await listAudit({ limit: 10 });
    const actions = rows.map((r) => [r.action, r.actorUserId, r.target]);
    expect(actions).toEqual(
      expect.arrayContaining([
        ["machine_token.create", OWNER, String(token.id)],
        ["machine_token.revoke", OWNER, String(token.id)],
      ]),
    );
    expect(actions.filter(([a]) => a === "machine_token.revoke")).toHaveLength(1);
    const dumped = JSON.stringify(rows);
    expect(dumped).toContain('"agent-local"');
    expect(dumped).not.toContain(plaintext);
    expect(dumped).not.toContain(hashToken(plaintext));
  });
});

describe("a revoked or expired token on /api/provision/*", () => {
  let server: FastifyInstance;
  let store: AuthStore;

  beforeAll(async () => {
    store = new AuthStore();
    __setSessionStoreForTests(store);
    server = await createWebServer({
      staticRoot: undefined,
      jwtService: new JwtService(generateKeyPairSync("ed25519").privateKey),
      ownerIds: [OWNER],
      provision: { enabled: true, allowedCidrs: [] },
    });
    await server.ready();
  });

  afterAll(async () => {
    await server.close();
    store.stop();
  });

  async function issue(): Promise<{ id: number; plaintext: string }> {
    const { accessToken } = await store.issueTokens(OWNER);
    const res = await server.inject({
      method: "POST",
      url: "/api/machine-tokens",
      headers: { authorization: `Bearer ${accessToken}` },
      payload: BODY,
    });
    expect(res.statusCode).toBe(201);
    return { id: res.json().token.id, plaintext: res.json().plaintext };
  }

  const provision = (plaintext: string) =>
    server.inject({
      method: "GET",
      url: "/api/provision/anything",
      headers: { authorization: `Bearer ${plaintext}` },
    });

  it("gets past the hook while active (the route itself is #289's: 404)", async () => {
    const { plaintext } = await issue();
    const res = await provision(plaintext);
    expect(res.statusCode).toBe(404);
  });

  it("gets 401 once revoked", async () => {
    const { id, plaintext } = await issue();
    const { accessToken } = await store.issueTokens(OWNER);
    const revoke = await server.inject({
      method: "DELETE",
      url: `/api/machine-tokens/${id}`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(revoke.statusCode).toBe(200);
    const res = await provision(plaintext);
    expect(res.statusCode).toBe(401);
  });

  it("gets 401 once expired", async () => {
    const { id, plaintext } = await issue();
    await MachineToken.update({ expiresAt: new Date(Date.now() - 1000) }, { where: { id } });
    const res = await provision(plaintext);
    expect(res.statusCode).toBe(401);
  });

  it("records lastUsedAt / lastUsedIp at most once a minute", async () => {
    const { id, plaintext } = await issue();
    const t0 = Date.now();
    expect(await verifyMachineToken(plaintext, "10.0.0.1", t0)).not.toBeNull();
    const first = await MachineToken.findByPk(id);
    expect(first?.getDataValue("lastUsedIp")).toBe("10.0.0.1");
    expect(new Date(first?.getDataValue("lastUsedAt")).getTime()).toBe(t0);

    await verifyMachineToken(plaintext, "10.0.0.2", t0 + 30_000);
    const second = await MachineToken.findByPk(id);
    expect(second?.getDataValue("lastUsedIp")).toBe("10.0.0.1");

    await verifyMachineToken(plaintext, "10.0.0.3", t0 + 61_000);
    const third = await MachineToken.findByPk(id);
    expect(third?.getDataValue("lastUsedIp")).toBe("10.0.0.3");
  });
});
