/**
 * schema/karyl-service.schema.json: the service declaration the deploy
 * tooling reads (#290). Checked with a real JSON Schema validator, the
 * way editors and the tooling will read it.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { Ajv } from "ajv";

const schemaUrl = new URL(
  "../../schema/karyl-service.schema.json",
  import.meta.url,
);
const schema = JSON.parse(readFileSync(schemaUrl, "utf8"));
const validate = new Ajv({ allErrors: true, strict: true }).compile(schema);

// The example in the issue, as written there.
const example = {
  key: "hello",
  version: "0.1.0",
  port: 8031,
  health: "/healthz",
  login: { name: "Hello", redirectPath: "/auth/karyl" },
  needs: { postgres: true, redis: true, volumes: ["data"] },
  secrets: ["SESSION_SECRET"],
  env: { NODE_ENV: "production" },
  verify: ["/healthz", "/"],
};

function accepts(value: unknown) {
  assert.equal(validate(value), true, JSON.stringify(validate.errors));
}

function refuses(value: unknown) {
  assert.equal(validate(value), false, `accepted ${JSON.stringify(value)}`);
}

describe("karyl-service.schema.json", () => {
  it("is published with the package", async () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    );
    assert.ok(pkg.files.includes("schema"));
    assert.equal(
      pkg.exports["./schema/karyl-service.schema.json"],
      "./schema/karyl-service.schema.json",
    );
  });

  it("accepts the issue's example", () => {
    accepts(example);
  });

  it("accepts the example without login, and with a $schema pointer", () => {
    const { login: _login, ...noLogin } = example;
    accepts(noLogin);
    accepts({
      $schema:
        "./node_modules/@karyl-chan/plugin-sdk/schema/karyl-service.schema.json",
      ...example,
    });
  });

  it("refuses a missing key", () => {
    const { key: _key, ...noKey } = example;
    refuses(noKey);
  });

  it("refuses a key outside the manifest rule", () => {
    for (const key of ["Hello", "-hello", "hello_world", "hé", "", "a".repeat(65)]) {
      refuses({ ...example, key });
    }
    accepts({ ...example, key: "0-hello-2" });
  });

  it("refuses unknown fields, at the top and inside", () => {
    refuses({ ...example, extra: true });
    refuses({ ...example, login: { ...example.login, extra: 1 } });
    refuses({ ...example, needs: { ...example.needs, mysql: true } });
  });

  it("accepts an optional login.access of owners or all, and nothing else", () => {
    accepts({ ...example, login: { ...example.login, access: "owners" } });
    accepts({ ...example, login: { ...example.login, access: "all" } });
    for (const access of ["admins", "Owners", "", "*", true, ["owners"], null]) {
      refuses({ ...example, login: { ...example.login, access } });
    }
  });

  it("refuses wrong shapes", () => {
    refuses({ ...example, port: 0 });
    refuses({ ...example, port: "8031" });
    refuses({ ...example, health: "healthz" });
    refuses({ ...example, version: "1.0" });
    refuses({ ...example, secrets: ["session-secret"] });
    refuses({ ...example, env: { NODE_ENV: 1 } });
    refuses({ ...example, login: { name: "Hello" } });
  });
});
