/**
 * #289 — the provisioning API, /api/provision/v1, behind the real machine
 * token gate (provision-auth.ts) with real tokens:
 *
 *   - PUT apps/:key creates the plugin's placeholder row (machine-managed,
 *     only the setup secret's hash) and its login Service; re-running it
 *     changes nothing; a new hash rotates the secret; `enabled` switches
 *   - a plugin or Service that is not machine-managed is refused (409)
 *     until the owner hands it over
 *   - the Service's audience is the key and its redirect URL lies under
 *     the plugin's own proxy path: neither can be chosen
 *   - a key outside `allowedKeys`, or a missing scope, is 403; the API off
 *     is 404
 *   - DELETE refuses a plugin still online (409), and succeeds once it is
 *     inactive; it can be re-run
 *   - every write is audited as `machine:<tokenId>`, never with the hash
 */
import { vi, describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";

vi.hoisted(() => {
  process.env.SQLITE_DB_PATH = ":memory:";
  process.env.NODE_ENV = "test";
  process.env.ENCRYPTION_KEY = "a".repeat(64);
});

vi.mock("../src/modules/bot-events/bot-event-log.js", () => ({
  botEventLog: { record: vi.fn() },
}));

vi.mock("../src/modules/plugin-system/plugin-command-registry.service.js", () => ({
  pluginCommandRegistry: {
    assertNoCollisions: vi.fn().mockResolvedValue(undefined),
    sync: vi.fn().mockResolvedValue(undefined),
    unregisterAll: vi.fn().mockResolvedValue(undefined),
    syncFeatureCommandsForGuild: vi.fn().mockResolvedValue(undefined),
  },
  ManifestCommandError: class ManifestCommandError extends Error {},
}));

import { createHash } from "node:crypto";
import Fastify, { type FastifyInstance } from "fastify";
import { sequelize } from "../src/db.js";
import { registerProvisionRoutes } from "../src/modules/provisioning/provision-routes.js";
import { createProvisionGate, isProvisionPath } from "../src/modules/provisioning/provision-auth.js";
import {
  __resetMachineTokenUsageForTests,
  createMachineToken,
  revokeMachineToken,
  type MachineTokenScope,
} from "../src/modules/provisioning/machine-token.service.js";
import { MachineToken } from "../src/modules/provisioning/models/machine-token.model.js";
import {
  Plugin,
  deactivatePluginByKey,
  findPluginByKey,
  upsertPluginRegistration,
} from "../src/modules/plugin-system/models/plugin.model.js";
import { registerPluginRoutes } from "../src/modules/plugin-system/plugin-routes.js";
import { Service } from "../src/modules/behavior/models/service.model.js";
import { BehaviorDefinition } from "../src/modules/behavior/models/behavior-definition.model.js";
import { registerBehaviorRoutes } from "../src/modules/behavior/behavior-routes.js";
import { CommandNamespace } from "../src/modules/command-system/command-namespace.js";
import { AdminAuditLog } from "../src/modules/admin/models/admin-audit-log.model.js";
import { listAudit } from "../src/modules/admin/admin-audit.service.js";
import { clearBehaviors, seedSystemLogin } from "./behavior-fixtures.js";

const OWNER = "100000000000000001";
const BASE = "https://bot.example";
const KEY = "hello";
const SECRET_A = "a-setup-secret";
const SECRET_B = "another-setup-secret";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

const reconciler = {
  reconcileAll: vi.fn().mockResolvedValue(undefined),
  releaseRegistration: vi.fn().mockResolvedValue("released"),
};

/** The API mounted as the web server mounts it: the gate, then the routes. */
async function provisionServer(opts: { enabled?: boolean; allowHttpRedirect?: boolean; baseUrl?: string } = {}) {
  const server = Fastify({ logger: false });
  const gate = createProvisionGate({ enabled: opts.enabled ?? true, allowedCidrs: [] });
  server.addHook("onRequest", async (request, reply) => {
    if (isProvisionPath(request.url.split("?")[0])) {
      await gate(request, reply);
      return;
    }
    // the owner's session, for the admin routes in the same server
    request.authUserId = OWNER;
    request.authCapabilities = new Set(["admin"]) as never;
  });
  await registerProvisionRoutes(server, {
    reconciler: reconciler as never,
    enabled: opts.enabled ?? true,
    ownerIds: [OWNER],
    baseUrl: opts.baseUrl ?? BASE,
    allowHttpRedirect: opts.allowHttpRedirect ?? false,
  });
  await registerPluginRoutes(server, { reconciler: reconciler as never, ownerIds: [OWNER] });
  await registerBehaviorRoutes(server, {
    ownerIds: [OWNER],
    reconciler: reconciler as never,
    namespace: new CommandNamespace(),
  });
  await server.ready();
  return server;
}

async function token(
  scopes: MachineTokenScope[] = ["provision.read", "provision.write", "provision.delete"],
  allowedKeys: string[] = [KEY],
): Promise<{ id: number; bearer: string }> {
  const { token: view, plaintext } = await createMachineToken(
    { name: "ci-hello", scopes, allowedKeys, expiresInDays: 30 },
    OWNER,
  );
  return { id: view.id, bearer: plaintext };
}

const appBody = (over: { hash?: string; enabled?: boolean; service?: unknown } = {}) => ({
  plugin: { setupSecretSha256: over.hash ?? sha256(SECRET_A), enabled: over.enabled ?? true },
  ...(over.service === null
    ? {}
    : { service: over.service ?? { name: "Hello", redirectPath: "/auth/karyl" } }),
});

let server: FastifyInstance;
let bearer: string;
let tokenId: number;

function call(method: "GET" | "PUT" | "DELETE", path: string, payload?: unknown, as = bearer, on = server) {
  return on.inject({
    method,
    url: `/api/provision/v1${path}`,
    headers: { authorization: `Bearer ${as}` },
    ...(payload !== undefined ? { payload: payload as object } : {}),
  });
}

beforeAll(async () => {
  await sequelize.sync({ force: true });
  server = await provisionServer();
});

afterAll(() => server.close());

beforeEach(async () => {
  await MachineToken.destroy({ where: {} });
  await AdminAuditLog.destroy({ where: {} });
  await Plugin.destroy({ where: {} });
  await clearBehaviors();
  await Service.destroy({ where: {} });
  await seedSystemLogin();
  __resetMachineTokenUsageForTests();
  reconciler.reconcileAll.mockClear();
  ({ id: tokenId, bearer } = await token());
});

describe("GET /api/provision/v1/whoami", () => {
  it("names the token, its scopes, keys and expiry, the owners and the issuer", async () => {
    const res = await call("GET", "/whoami");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      name: "ci-hello",
      scopes: ["provision.read", "provision.write", "provision.delete"],
      allowedKeys: [KEY],
      expiresAt: expect.any(String),
      ownerIds: [OWNER],
      issuer: BASE,
      jwksUrl: `${BASE}/.well-known/jwks.json`,
    });
  });
});

describe("PUT /api/provision/v1/apps/:key", () => {
  it("creates a machine-managed placeholder plugin and its login Service", async () => {
    const res = await call("PUT", `/apps/${KEY}`, appBody());
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      key: KEY,
      plugin: { status: "inactive", enabled: true, lastHeartbeatAt: expect.any(String), machineManaged: true },
      service: {
        name: "Hello",
        audience: KEY,
        redirectUrl: `${BASE}/plugin/${KEY}/auth/karyl`,
        machineManaged: true,
        trigger: { kind: "message", patternValue: `^!login-${KEY}$` },
      },
      loginTrigger: `!login-${KEY}`,
      changes: { plugin: "created", service: "created" },
    });

    // the bot keeps only the hash; the row is a placeholder until the plugin registers
    const row = await findPluginByKey(KEY);
    expect(row).toMatchObject({ setupSecretHash: sha256(SECRET_A), machineManaged: true, enabled: true });

    const audit = await listAudit({ limit: 20 });
    const apply = audit.find((e) => e.action === "provision.apply");
    expect(apply).toMatchObject({ actorUserId: `machine:${tokenId}`, target: KEY });
    expect(JSON.stringify(audit)).not.toContain(sha256(SECRET_A));
    expect(audit.find((e) => e.action === "behavior.service.create")).toMatchObject({
      actorUserId: `machine:${tokenId}`,
    });
  });

  it("changes nothing when run again", async () => {
    await call("PUT", `/apps/${KEY}`, appBody());
    const before = (await listAudit({ limit: 50 })).length;
    const res = await call("PUT", `/apps/${KEY}`, appBody());
    expect(res.statusCode).toBe(200);
    expect(res.json().changes).toEqual({ plugin: "unchanged", service: "unchanged" });
    expect((await listAudit({ limit: 50 })).length).toBe(before);
    expect(await Service.count()).toBe(1);
  });

  it("rotates the setup secret when the hash differs", async () => {
    await call("PUT", `/apps/${KEY}`, appBody());
    const res = await call("PUT", `/apps/${KEY}`, appBody({ hash: sha256(SECRET_B).toUpperCase() }));
    expect(res.statusCode).toBe(200);
    expect(res.json().changes.plugin).toBe("updated");
    expect((await findPluginByKey(KEY))?.setupSecretHash).toBe(sha256(SECRET_B));
    const apply = (await listAudit({ limit: 20 })).find((e) => e.action === "provision.apply");
    expect(apply?.context).toMatchObject({ plugin: { change: "updated", setupSecretRotated: true } });
  });

  it("switches the plugin off and on", async () => {
    await call("PUT", `/apps/${KEY}`, appBody());
    const off = await call("PUT", `/apps/${KEY}`, appBody({ enabled: false }));
    expect(off.statusCode).toBe(200);
    expect(off.json().plugin.enabled).toBe(false);
    expect(reconciler.reconcileAll).toHaveBeenCalled();
    const on = await call("PUT", `/apps/${KEY}`, appBody({ enabled: true }));
    expect(on.json().plugin.enabled).toBe(true);
    expect((await findPluginByKey(KEY))?.enabled).toBe(true);
  });

  it("creates only the plugin when the body has no service", async () => {
    const res = await call("PUT", `/apps/${KEY}`, appBody({ service: null, enabled: false }));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      plugin: { enabled: false, machineManaged: true },
      service: null,
      loginTrigger: null,
      changes: { plugin: "created", service: null },
    });
  });

  it("moves the Service's name and redirect path with the body", async () => {
    await call("PUT", `/apps/${KEY}`, appBody());
    const res = await call("PUT", `/apps/${KEY}`, appBody({ service: { name: "Hi", redirectPath: "/login" } }));
    expect(res.json()).toMatchObject({
      service: { name: "Hi", redirectUrl: `${BASE}/plugin/${KEY}/login` },
      changes: { service: "updated" },
    });
  });

  it("refuses a plugin that is not machine-managed until the owner hands it over", async () => {
    const existing = await upsertPluginRegistration({
      pluginKey: KEY,
      name: "Hello",
      version: "1.0.0",
      url: "http://127.0.0.1:1",
      manifestJson: "{}",
      tokenHash: "h",
    });
    const res = await call("PUT", `/apps/${KEY}`, appBody());
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({
      error: { code: "not_machine_managed", message: expect.any(String), field: "plugin" },
    });
    expect((await findPluginByKey(KEY))?.setupSecretHash).toBeNull();
    expect(await Service.count()).toBe(0);

    // the owner hands it over (an audited owner route)
    const handOver = await server.inject({
      method: "PUT",
      url: `/api/plugins/${existing.id}/machine-managed`,
      payload: { machineManaged: true },
    });
    expect(handOver.statusCode).toBe(200);
    expect((await listAudit({ limit: 20 })).find((e) => e.action === "plugin.machine_managed")).toMatchObject({
      actorUserId: OWNER,
    });
    expect((await call("PUT", `/apps/${KEY}`, appBody())).statusCode).toBe(200);
  });

  it("refuses an audience a Service that is not machine-managed holds", async () => {
    const own = await server.inject({
      method: "POST",
      url: "/api/services",
      payload: { name: "Mine", audience: KEY, redirectUrl: "https://elsewhere.example/cb" },
    });
    expect(own.statusCode).toBe(201);
    const res = await call("PUT", `/apps/${KEY}`, appBody());
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatchObject({ code: "not_machine_managed", field: "service" });
    // nothing was written: the plugin was not created either
    expect(await findPluginByKey(KEY)).toBeNull();
    expect((await Service.findOne({ where: { audience: KEY } }))?.getDataValue("redirectUrl")).toBe(
      "https://elsewhere.example/cb",
    );

    // handed over, the machine takes it to its own proxy path
    const handOver = await server.inject({
      method: "PUT",
      url: `/api/services/${own.json().service.id}/machine-managed`,
      payload: { machineManaged: true },
    });
    expect(handOver.statusCode).toBe(200);
    expect(handOver.json().service.machineManaged).toBe(true);
    const res2 = await call("PUT", `/apps/${KEY}`, appBody());
    expect(res2.json().service.redirectUrl).toBe(`${BASE}/plugin/${KEY}/auth/karyl`);
  });

  it("does not let the caller choose the audience or the redirect URL", async () => {
    for (const service of [
      { name: "Hello", redirectPath: "/x", audience: "other" },
      { name: "Hello", redirectPath: "/x", redirectUrl: "https://evil.example/cb" },
    ]) {
      const res = await call("PUT", `/apps/${KEY}`, appBody({ service }));
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("validation_failed");
    }
    for (const redirectPath of ["/../../evil", "/..%2f..%2fevil/../../x", "https://evil.example"]) {
      const res = await call("PUT", `/apps/${KEY}`, appBody({ service: { name: "Hello", redirectPath } }));
      expect(res.statusCode, redirectPath).toBe(400);
    }
    // a path that looks like a host is still a path on the bot
    const doubled = await call("PUT", `/apps/${KEY}`, appBody({ service: { name: "Hello", redirectPath: "//evil.example/cb" } }));
    expect(doubled.json().service.redirectUrl).toBe(`${BASE}/plugin/${KEY}//evil.example/cb`);
    await call("DELETE", `/apps/${KEY}`);
    const tokenParam = await call(
      "PUT",
      `/apps/${KEY}`,
      appBody({ service: { name: "Hello", redirectPath: "/cb?token=x" } }),
    );
    expect(tokenParam.statusCode).toBe(400);
    expect(await Service.count()).toBe(0);
  });

  it("refuses an http base URL in production, and accepts it outside", async () => {
    const prod = await provisionServer({ baseUrl: "http://localhost:3000", allowHttpRedirect: false });
    const dev = await provisionServer({ baseUrl: "http://localhost:3000", allowHttpRedirect: true });
    try {
      const refused = await call("PUT", `/apps/${KEY}`, appBody(), bearer, prod);
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toMatchObject({ code: "validation_failed", field: "redirectUrl" });
      const accepted = await call("PUT", `/apps/${KEY}`, appBody(), bearer, dev);
      expect(accepted.statusCode).toBe(200);
      expect(accepted.json().service.redirectUrl).toBe(`http://localhost:3000/plugin/${KEY}/auth/karyl`);
    } finally {
      await prod.close();
      await dev.close();
    }
  });

  it("refuses a malformed key or body", async () => {
    const wide = await token(undefined, ["*"]);
    for (const key of ["Hello", "-x", "a_b"]) {
      expect((await call("PUT", `/apps/${key}`, appBody(), wide.bearer)).statusCode, key).toBe(400);
    }
    const badHash = await call("PUT", `/apps/${KEY}`, appBody({ hash: "abc" }));
    expect(badHash.statusCode).toBe(400);
    expect(badHash.json().error).toMatchObject({ code: "validation_failed", field: "plugin.setupSecretSha256" });
    const extra = await call("PUT", `/apps/${KEY}`, { ...appBody(), owner: true });
    expect(extra.statusCode).toBe(400);
  });
});

describe("who may call it", () => {
  it("refuses a key outside allowedKeys with 403", async () => {
    const res = await call("PUT", "/apps/other", appBody());
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("forbidden");
    expect((await call("GET", "/apps/other")).statusCode).toBe(403);
    expect((await call("DELETE", "/apps/other")).statusCode).toBe(403);
    expect(await findPluginByKey("other")).toBeNull();
  });

  it("lets a * token use any key", async () => {
    const wide = await token(undefined, ["*"]);
    expect((await call("PUT", "/apps/other", appBody({ service: null }), wide.bearer)).statusCode).toBe(200);
  });

  it("refuses a route whose scope the token lacks with 403, before the body is looked at", async () => {
    const readOnly = await token(["provision.read"]);
    expect((await call("PUT", `/apps/${KEY}`, appBody(), readOnly.bearer)).statusCode).toBe(403);
    expect((await call("PUT", `/apps/${KEY}`, { nonsense: 1 }, readOnly.bearer)).statusCode).toBe(403);
    expect((await call("DELETE", `/apps/${KEY}`, undefined, readOnly.bearer)).statusCode).toBe(403);
    const writeOnly = await token(["provision.write"]);
    expect((await call("GET", "/whoami", undefined, writeOnly.bearer)).statusCode).toBe(403);
    expect((await call("GET", `/apps/${KEY}`, undefined, writeOnly.bearer)).statusCode).toBe(403);
  });

  it("refuses no token, another kind of token, and a revoked one with 401", async () => {
    const anonymous = await server.inject({ method: "GET", url: "/api/provision/v1/whoami" });
    expect(anonymous.statusCode).toBe(401);
    expect((await call("GET", "/whoami", undefined, "not-a-machine-token")).statusCode).toBe(401);
    await revokeMachineToken(tokenId);
    expect((await call("GET", "/whoami")).statusCode).toBe(401);
  });

  it("answers 404 while the API is off", async () => {
    const off = await provisionServer({ enabled: false });
    try {
      for (const [method, path] of [
        ["GET", "/whoami"],
        ["GET", `/apps/${KEY}`],
        ["PUT", `/apps/${KEY}`],
        ["DELETE", `/apps/${KEY}`],
      ] as const) {
        const res = await call(method, path, method === "PUT" ? appBody() : undefined, bearer, off);
        expect(res.statusCode, `${method} ${path}`).toBe(404);
      }
    } finally {
      await off.close();
    }
  });
});

describe("GET /api/provision/v1/apps/:key", () => {
  it("is 404 when nothing is provisioned, the state once something is", async () => {
    expect((await call("GET", `/apps/${KEY}`)).statusCode).toBe(404);
    await call("PUT", `/apps/${KEY}`, appBody());
    const res = await call("GET", `/apps/${KEY}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      plugin: { status: "inactive", enabled: true, machineManaged: true },
      service: { audience: KEY, machineManaged: true },
      loginTrigger: `!login-${KEY}`,
    });
  });
});

describe("DELETE /api/provision/v1/apps/:key", () => {
  it("refuses a plugin still online with 409, and removes both once it is inactive", async () => {
    await call("PUT", `/apps/${KEY}`, appBody());
    // the plugin registers with the setup secret: online
    await upsertPluginRegistration({
      pluginKey: KEY,
      name: "Hello",
      version: "1.0.0",
      url: "http://127.0.0.1:1",
      manifestJson: JSON.stringify({ plugin: { id: KEY } }),
      tokenHash: "h",
    });
    expect((await findPluginByKey(KEY))?.machineManaged).toBe(true);

    const refused = await call("DELETE", `/apps/${KEY}`);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toMatchObject({ code: "plugin_active", field: "plugin" });
    expect(refused.json().error.message).toContain(`GET /api/provision/v1/apps/${KEY}`);
    expect(await Service.count()).toBe(1);

    await deactivatePluginByKey(KEY);
    const res = await call("DELETE", `/apps/${KEY}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ key: KEY, removed: { plugin: true, service: true } });
    expect(await findPluginByKey(KEY)).toBeNull();
    expect(await Service.count()).toBe(0);
    expect(await BehaviorDefinition.count({ where: { actionSource: "service" } })).toBe(0);
    expect((await listAudit({ limit: 50 })).find((e) => e.action === "provision.delete")).toMatchObject({
      actorUserId: `machine:${tokenId}`,
      target: KEY,
    });
  });

  it("removes what is left when one half is already gone, and can be re-run", async () => {
    await call("PUT", `/apps/${KEY}`, appBody());
    await Plugin.destroy({ where: { pluginKey: KEY } });
    const res = await call("DELETE", `/apps/${KEY}`);
    expect(res.json()).toEqual({ key: KEY, removed: { plugin: false, service: true } });
    const again = await call("DELETE", `/apps/${KEY}`);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual({ key: KEY, removed: { plugin: false, service: false } });
  });

  it("refuses data that is not machine-managed", async () => {
    await upsertPluginRegistration({
      pluginKey: KEY,
      name: "Hello",
      version: "1.0.0",
      url: "http://127.0.0.1:1",
      manifestJson: "{}",
      tokenHash: "h",
    });
    await deactivatePluginByKey(KEY);
    const res = await call("DELETE", `/apps/${KEY}`);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("not_machine_managed");
    expect(await findPluginByKey(KEY)).not.toBeNull();
  });
});
