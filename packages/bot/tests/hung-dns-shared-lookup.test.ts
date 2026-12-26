/**
 * ADP #7 (#260) — with DNS hanging on a host, concurrent webhook forwards
 * and plugin proxy requests to it wait on ONE lookup instead of each
 * taking another libuv worker with a lookup of its own.
 *
 * host-policy itself is real here; only `dns/promises` is mocked, with a
 * lookup that never answers until the test lets it go. (The sharing
 * itself is unit-tested in host-policy-shared-lookup.test.ts and in
 * @karyl-chan/voice's lookup-sharing.test.ts.)
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.SQLITE_DB_PATH = ":memory:";
  process.env.NODE_ENV = "test";
  process.env.ENCRYPTION_KEY =
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
});

vi.mock("dns/promises", () => ({ lookup: vi.fn() }));
vi.mock("../src/modules/bot-events/bot-event-log.js", () => ({
  botEventLog: { record: vi.fn() },
}));

const { lookup } = await import("dns/promises");
const { WebhookForwarder } = await import(
  "../src/modules/command-system/webhook-forwarder.service.js"
);
const { encryptSecret } = await import("../src/utils/crypto.js");
const { sequelize } = await import("../src/db.js");
const { Plugin } = await import("../src/modules/plugin-system/models/plugin.model.js");
const { invalidateAllPluginCache } = await import(
  "../src/modules/plugin-system/plugin-lookup-cache.js"
);

const mockedLookup = vi.mocked(lookup);

/** Hanging lookups, in call order; afterEach gives them all up. */
let pending: Array<(e: Error) => void> = [];

/** Let settled lookups' cleanup and queued I/O run. */
const tick = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  pending = [];
  mockedLookup.mockReset();
  mockedLookup.mockImplementation(
    (() =>
      new Promise((_resolve, reject) => {
        pending.push(reject);
      })) as unknown as typeof lookup,
  );
});

afterEach(async () => {
  // a running lookup is shared by host, so it must not outlive the test
  for (const reject of pending) reject(new Error("given up after the test"));
  await tick();
});

describe("webhook forwarder, DNS hanging on the receiver's host", () => {
  function action(behaviorId: number) {
    return {
      behaviorId,
      url: encryptSecret("https://hung-dns.example.com/hook"),
      secret: null,
      authMode: null,
      previousSecret: null,
      previousSecretExpiresAt: null,
    };
  }

  it("concurrent forwards share one lookup and each still times out", async () => {
    const forwarder = new WebhookForwarder([], 50);
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((id) => forwarder.forward(action(id), { content: "hi" })),
    );

    expect(mockedLookup).toHaveBeenCalledTimes(1);
    for (const result of results) {
      expect(result).toMatchObject({ ok: false, errorCode: "dns_failed" });
    }

    // the lookup still hangs: a later forward waits on it too, no new one
    const later = await forwarder.forward(action(6), {});
    expect(later).toMatchObject({ ok: false, errorCode: "dns_failed" });
    expect(mockedLookup).toHaveBeenCalledTimes(1);
  });
});

describe("plugin proxy, DNS hanging on the plugin's host", () => {
  let server: import("fastify").FastifyInstance;

  beforeAll(async () => {
    const fastify = (await import("fastify")).default;
    const { registerPluginProxy } = await import(
      "../src/modules/plugin-system/plugin-proxy.js"
    );
    server = fastify({ logger: false });
    await registerPluginProxy(server);
    await server.ready();
    await sequelize.sync({ force: true });
    await Plugin.create({
      pluginKey: "hung-dns",
      name: "hung-dns",
      version: "1.0.0",
      url: "http://hung-dns.plugin.internal:3000",
      manifestJson: "{}",
      tokenHash: "x",
      status: "active",
      enabled: true,
    });
    invalidateAllPluginCache();
  });

  afterAll(async () => {
    await server.close();
    await sequelize.close();
  });

  it("concurrent proxied requests share one lookup; all fail once it does", async () => {
    const requests = [1, 2, 3, 4].map((i) =>
      server.inject({ method: "GET", url: `/plugin/hung-dns/page-${i}` }),
    );

    // every request reaches the host check (after its plugin row lookup)
    // (the row lookup is async, so give them a moment before letting go)
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(mockedLookup).toHaveBeenCalledTimes(1);
    expect(mockedLookup.mock.calls[0][0]).toBe("hung-dns.plugin.internal");

    pending[0](new Error("ETIMEOUT"));
    const responses = await Promise.all(requests);
    for (const res of responses) {
      expect(res.statusCode).toBe(502);
      expect(res.json()).toEqual({ error: "plugin target not allowed" });
    }
    expect(mockedLookup).toHaveBeenCalledTimes(1);
  });
});
