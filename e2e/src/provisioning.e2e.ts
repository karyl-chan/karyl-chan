/**
 * #289 — the provisioning API end to end, on a REAL-auth bot
 * (BOT_OWNER_IDS set, as admin-dashboard.e2e.ts) with
 * PROVISION_API_ENABLED=true:
 *
 *   owner session → owner issues a machine token (POST /api/machine-tokens)
 *   → PUT /api/provision/v1/apps/:key with a setup secret's SHA-256
 *   → the plugin registers with that setup secret, and is enabled
 *   → the Service's login redirect lies under /plugin/<key>/
 *   → DELETE refuses the online plugin; after it deregisters, DELETE
 *     removes the plugin and the Service
 *   → the owner revokes the token; every route answers 401
 *
 * The owner session is minted as admin-dashboard.e2e.ts does: the
 * harness owns the same Postgres + ENCRYPTION_KEY, decrypts the bot's
 * signing key and signs the `purpose: login` JWT /api/auth/exchange
 * verifies.
 *
 * GATED behind TEST_E2E_DB_URL (Postgres; see e2e/README.md).
 */

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { spawn, type ChildProcess } from "node:child_process";
import {
  createDecipheriv,
  createHash,
  createPrivateKey,
  randomBytes,
  sign as cryptoSign,
} from "node:crypto";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { existsSync } from "node:fs";

const DB_URL = process.env.TEST_E2E_DB_URL;

function findRepoRoot(from: string): string {
  let dir = from;
  for (let i = 0; i < 10; i++) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`pnpm-workspace.yaml not found above ${from}`);
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = findRepoRoot(HERE);
const BOT_MAIN = path.join(REPO, "packages", "bot", "build", "main.js");

const OWNER_ID = "910000000000000001";
const ENCRYPTION_KEY =
  "0000000000000000000000000000000000000000000000000000000000000000";

// ─── Utilities (same shapes as plugin-lifecycle.e2e.ts) ──────────────────────

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (addr && typeof addr === "object") {
        const port = addr.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error("no address")));
      }
    });
  });
}

async function until<T>(
  what: string,
  fn: () => Promise<T | null>,
  timeoutMs = 90_000,
  stepMs = 250,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastErr: unknown = null;
  while (Date.now() < deadline) {
    try {
      const v = await fn();
      if (v !== null) return v;
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, stepMs));
  }
  throw new Error(
    `timed out waiting for ${what}` +
      (lastErr ? `; last error: ${String(lastErr)}` : ""),
  );
}

async function api(
  method: string,
  url: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

// ─── Login-JWT mint (mirrors jwt.service.ts + utils/crypto.ts) ───────────────

/** decryptSecret() v2 format: `v2:<keyId>:<ivB64>:<tagB64>:<ctB64>`, AES-256-GCM. */
function decryptV2(value: string, keyHex: string): string {
  const parts = value.split(":");
  assert.equal(parts.length, 5, `expected v2 ciphertext, got: ${value.slice(0, 12)}…`);
  const [version, keyId, ivB64, tagB64, ctB64] = parts;
  assert.equal(version, "v2");
  const keyBytes = Buffer.from(keyHex, "hex");
  const expectId = createHash("sha256").update(keyBytes).digest("hex").slice(0, 8);
  assert.equal(
    keyId,
    expectId,
    "signing key was sealed with a different ENCRYPTION_KEY — wipe the e2e DB volume",
  );
  const decipher = createDecipheriv(
    "aes-256-gcm",
    keyBytes,
    Buffer.from(ivB64, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(ctB64, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

function base64url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf-8") : input;
  return buf
    .toString("base64")
    .replace(/=+$/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

/** Sign a `purpose: login` JWT exactly like JwtService.sign (EdDSA/Ed25519). */
function mintLoginJwt(privateKeyB64Der: string, userId: string): string {
  const privateKey = createPrivateKey({
    key: Buffer.from(privateKeyB64Der, "base64"),
    format: "der",
    type: "pkcs8",
  });
  const now = Date.now();
  const payload = {
    purpose: "login",
    userId,
    guildId: null,
    iat: Math.floor(now / 1000),
    exp: Math.floor((now + 5 * 60_000) / 1000),
  };
  const headerSeg = base64url(JSON.stringify({ alg: "EdDSA", typ: "JWT" }));
  const bodySeg = base64url(JSON.stringify(payload));
  const signingInput = `${headerSeg}.${bodySeg}`;
  const sig = base64url(
    cryptoSign(null, Buffer.from(signingInput, "utf-8"), privateKey),
  );
  return `${signingInput}.${sig}`;
}

/** Read the bot's active signing key from Postgres and decrypt it. */
async function loadSigningKey(dbUrl: string): Promise<string> {
  // Lazy import keeps the suite skippable without pg installed elsewhere.
  const { Client } = (await import("pg")) as typeof import("pg");
  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  try {
    const res = await client.query(
      'SELECT "privateKeyEnc" FROM jwt_signing_keys WHERE active = true',
    );
    assert.equal(res.rows.length, 1, "exactly one active jwt signing key");
    return decryptV2(res.rows[0].privateKeyEnc as string, ENCRYPTION_KEY);
  } finally {
    await client.end();
  }
}

// ─── Suite ───────────────────────────────────────────────────────────────────

const KEY = "e2e-provision-hello";

describe("provisioning API E2E (#289)", { skip: !DB_URL }, () => {
  let bot: ChildProcess | null = null;
  let botLog = "";
  let botUrl = "";

  before(async () => {
    const botPort = await freePort();
    botUrl = `http://127.0.0.1:${botPort}`;
    bot = spawn(process.execPath, [BOT_MAIN], {
      cwd: path.join(REPO, "packages", "bot"),
      env: {
        PATH: process.env.PATH ?? "",
        NODE_ENV: "development",
        BOT_SKIP_DISCORD: "true",
        BOT_TOKEN: "e2e.placeholder",
        BOT_OWNER_IDS: OWNER_ID,
        ENCRYPTION_KEY,
        JWT_SECRET:
          "0000000000000000000000000000000000000000000000000000000000000000",
        DB_URL,
        WEB_PORT: String(botPort),
        WEB_HOST: "127.0.0.1",
        // the machine setup channel, and the base its redirect URLs use
        // (http is accepted outside production)
        PROVISION_API_ENABLED: "true",
        WEB_BASE_URL: botUrl,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    bot.stdout?.on("data", (c: Buffer) => (botLog += c.toString()));
    bot.stderr?.on("data", (c: Buffer) => (botLog += c.toString()));

    await until("bot /api/health/ready", async () => {
      const r = await api("GET", `${botUrl}/api/health/ready`);
      return r.status === 200 ? r : null;
    });
  });

  after(async () => {
    if (bot && bot.exitCode === null) {
      const exited = new Promise<void>((resolve) => bot?.once("exit", () => resolve()));
      bot.kill("SIGTERM");
      let watchdog: NodeJS.Timeout;
      const timeout = new Promise<"timeout">((resolve) => {
        watchdog = setTimeout(() => resolve("timeout"), 15_000);
        watchdog.unref();
      });
      const result = await Promise.race([exited.then(() => "exited" as const), timeout]);
      clearTimeout(watchdog!);
      if (result === "timeout") {
        bot.kill("SIGKILL");
        throw new Error(
          `bot did not exit within 15s of SIGTERM\n--- bot log tail ---\n${botLog.slice(-4000)}`,
        );
      }
    }
  });

  it("token → PUT → register → login redirect → DELETE → revoked token 401", async (t) => {
    const provision = (method: string, p: string, token: string, body?: unknown) =>
      api(method, `${botUrl}/api/provision/v1${p}`, body, token);

    // 0. Owner session (real auth).
    const signingKey = await loadSigningKey(DB_URL!);
    const exchange = await api("POST", `${botUrl}/api/auth/exchange`, {
      token: mintLoginJwt(signingKey, OWNER_ID),
    });
    assert.equal(exchange.status, 200, `exchange: ${JSON.stringify(exchange.body)}`);
    const { accessToken } = exchange.body as { accessToken: string };

    // 1. The owner issues a machine token limited to this key.
    const issued = await api(
      "POST",
      `${botUrl}/api/machine-tokens`,
      {
        name: "ci-e2e",
        scopes: ["provision.read", "provision.write", "provision.delete"],
        allowedKeys: [KEY],
      },
      accessToken,
    );
    assert.equal(issued.status, 201, `issue: ${JSON.stringify(issued.body)}`);
    const { token: tokenView, plaintext: machine } = issued.body as {
      token: { id: number };
      plaintext: string;
    };
    assert.match(machine, /^kcm_/);
    // a machine token opens no admin route
    assert.equal((await api("GET", `${botUrl}/api/guilds`, undefined, machine)).status, 401);

    const whoami = await provision("GET", "/whoami", machine);
    assert.equal(whoami.status, 200);
    assert.deepEqual((whoami.body as { allowedKeys: string[] }).allowedKeys, [KEY]);
    assert.equal((whoami.body as { issuer: string }).issuer, botUrl);

    // 2. Apply the app: the bot gets only the setup secret's hash.
    const setupSecret = randomBytes(32).toString("hex");
    const body = {
      plugin: {
        setupSecretSha256: createHash("sha256").update(setupSecret).digest("hex"),
        enabled: true,
      },
      service: { name: "E2E Hello", redirectPath: "/auth/karyl" },
    };
    const applied = await provision("PUT", `/apps/${KEY}`, machine, body);
    assert.equal(applied.status, 200, `PUT: ${JSON.stringify(applied.body)}`);
    const again = await provision("PUT", `/apps/${KEY}`, machine, body);
    assert.deepEqual((again.body as { changes: unknown }).changes, {
      plugin: "unchanged",
      service: "unchanged",
    });
    // another key is refused
    assert.equal((await provision("PUT", "/apps/someone-else", machine, body)).status, 403);

    // 3. The plugin registers with that setup secret and is enabled.
    const pluginUrl = `http://127.0.0.1:${await freePort()}`;
    const register = await fetch(`${botUrl}/api/plugins/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Plugin-Setup-Secret": setupSecret },
      body: JSON.stringify({
        manifest: {
          schema_version: "1",
          plugin: { id: KEY, name: "E2E Hello", version: "1.0.0", url: pluginUrl },
          rpc_methods_used: [],
        },
      }),
    });
    const registered = (await register.json()) as { token?: string };
    assert.equal(register.status, 200, `register: ${JSON.stringify(registered)}`);
    assert.ok(registered.token, "register issues a plugin token");

    const state = await provision("GET", `/apps/${KEY}`, machine);
    assert.equal(state.status, 200);
    const app = state.body as {
      plugin: { status: string; enabled: boolean; machineManaged: boolean };
      service: { audience: string; redirectUrl: string };
      loginTrigger: string;
    };
    assert.equal(app.plugin.enabled, true);
    assert.equal(app.plugin.status, "active");
    assert.equal(app.plugin.machineManaged, true);

    // 4. The Service's login redirect lies under the plugin's proxy path.
    assert.equal(app.service.audience, KEY);
    assert.ok(
      new URL(app.service.redirectUrl).pathname.startsWith(`/plugin/${KEY}/`),
      `redirect: ${app.service.redirectUrl}`,
    );
    assert.equal(app.loginTrigger, `!login-${KEY}`);
    const services = await api("GET", `${botUrl}/api/services`, undefined, accessToken);
    const listed = (services.body as { services: { audience: string; redirectUrl: string }[] }).services.find(
      (s) => s.audience === KEY,
    );
    assert.equal(listed?.redirectUrl, `${botUrl}/plugin/${KEY}/auth/karyl`);

    // 5. DELETE refuses the online plugin; once it deregisters, it removes both.
    const refused = await provision("DELETE", `/apps/${KEY}`, machine);
    assert.equal(refused.status, 409);
    assert.equal((refused.body as { error: { code: string } }).error.code, "plugin_active");
    const deregister = await fetch(`${botUrl}/api/plugins/deregister`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${registered.token}` },
      body: JSON.stringify({ url: pluginUrl }),
    });
    assert.equal(deregister.status, 200);
    await until("plugin inactive", async () => {
      const r = await provision("GET", `/apps/${KEY}`, machine);
      return (r.body as { plugin?: { status: string } }).plugin?.status === "inactive" ? r : null;
    });
    const removed = await provision("DELETE", `/apps/${KEY}`, machine);
    assert.equal(removed.status, 200, `DELETE: ${JSON.stringify(removed.body)}`);
    assert.deepEqual((removed.body as { removed: unknown }).removed, { plugin: true, service: true });
    assert.equal((await provision("GET", `/apps/${KEY}`, machine)).status, 404);

    // 6. The owner revokes the token: everything answers 401.
    const revoke = await api(
      "DELETE",
      `${botUrl}/api/machine-tokens/${tokenView.id}`,
      undefined,
      accessToken,
    );
    assert.equal(revoke.status, 200);
    for (const [method, p] of [
      ["GET", "/whoami"],
      ["GET", `/apps/${KEY}`],
      ["PUT", `/apps/${KEY}`],
      ["DELETE", `/apps/${KEY}`],
    ] as const) {
      const r = await provision(method, p, machine, method === "PUT" ? body : undefined);
      assert.equal(r.status, 401, `${method} ${p} after revoke`);
    }

    t.diagnostic("provisioning verified: token → PUT → register → redirect → DELETE → revoke");
  });
});
