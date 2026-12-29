/**
 * Body parsing for routes a plugin adds in `onReady` (ADP #23).
 *
 * The SDK keeps `application/json` as the raw string only inside the
 * encapsulated scope that holds its HMAC-verified dispatch routes. A
 * route the plugin registers on the server handed to `onReady` gets
 * Fastify's default JSON parser: `request.body` is the parsed object
 * and a body schema validates it.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { FastifyInstance } from "fastify";
import { definePlugin, type StartedPlugin } from "../src/plugin.js";
import {
  sign,
  generateNonce,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  NONCE_HEADER,
} from "../src/hmac.js";
import { createPluginServer } from "../src/server.js";

describe("onReady routes get parsed JSON bodies", () => {
  let started: StartedPlugin;
  let server: FastifyInstance;

  before(async () => {
    const plugin = definePlugin({
      key: "onready-json",
      name: "onReady JSON",
      version: "0.0.0",
      rpcMethodsUsed: [],
      onReady: async (s) => {
        s.post("/api/echo", async (request) => ({
          type: typeof request.body,
          body: request.body,
        }));
        s.post(
          "/api/typed",
          {
            schema: {
              body: {
                type: "object",
                required: ["name"],
                properties: { name: { type: "string" } },
              },
            },
          },
          async (request) => ({ name: (request.body as { name: string }).name }),
        );
      },
    });
    // No setup secret: serving dark, no register with a bot.
    started = await plugin.start({ port: 0, host: "127.0.0.1", setupSecret: "" });
    server = started.server;
  });

  after(async () => {
    await started.stop();
  });

  it("request.body is the parsed object", async () => {
    const res = await server.inject({
      method: "POST",
      url: "/api/echo",
      headers: { "content-type": "application/json" },
      payload: JSON.stringify({ a: 1, nested: { b: [true] } }),
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), {
      type: "object",
      body: { a: 1, nested: { b: [true] } },
    });
  });

  it("a body schema validates the parsed object", async () => {
    const ok = await server.inject({
      method: "POST",
      url: "/api/typed",
      headers: { "content-type": "application/json" },
      payload: JSON.stringify({ name: "karyl" }),
    });
    assert.equal(ok.statusCode, 200);
    assert.deepEqual(ok.json(), { name: "karyl" });

    const bad = await server.inject({
      method: "POST",
      url: "/api/typed",
      headers: { "content-type": "application/json" },
      payload: JSON.stringify({ other: 1 }),
    });
    assert.equal(bad.statusCode, 400);
  });

  it("malformed JSON is refused with 400", async () => {
    const res = await server.inject({
      method: "POST",
      url: "/api/echo",
      headers: { "content-type": "application/json" },
      payload: "{not json",
    });
    assert.equal(res.statusCode, 400);
  });
});

describe("dispatch routes still verify the HMAC over the raw bytes", () => {
  const KEY = "k".repeat(64);

  function signedHeaders(path: string, body: string) {
    const ts = Math.floor(Date.now() / 1000).toString();
    const nonce = generateNonce();
    return {
      "content-type": "application/json",
      [SIGNATURE_HEADER]: sign(KEY, "POST", path, ts, nonce, body),
      [TIMESTAMP_HEADER]: ts,
      [NONCE_HEADER]: nonce,
    };
  }

  it("a body whose bytes differ from its re-serialisation passes the signature gate", async () => {
    const server = createPluginServer({
      pluginKey: "raw-bytes",
      botUrl: "http://bot.invalid",
      getToken: () => null,
      getDispatchHmacKey: () => KEY,
      pluginCommands: [],
    });
    // Odd whitespace and key order: JSON.stringify(JSON.parse(body))
    // would not reproduce these bytes, so a parsed-then-reserialised
    // body would fail the HMAC with 401.
    const path = "/commands/kc-dispatch-probe";
    const body = '{ "probe" : true,\n  "command_name":"kc-dispatch-probe" }';
    // A route the plugin adds on the root server must not change that.
    server.post("/api/extra", async (request) => ({ type: typeof request.body }));
    try {
      const res = await server.inject({
        method: "POST",
        url: path,
        headers: signedHeaders(path, body),
        payload: body,
      });
      assert.equal(res.statusCode, 400);
      assert.match(res.body, /missing user\.id/);

      const extra = await server.inject({
        method: "POST",
        url: "/api/extra",
        headers: { "content-type": "application/json" },
        payload: body,
      });
      assert.deepEqual(extra.json(), { type: "object" });
    } finally {
      await server.close();
    }
  });
});
