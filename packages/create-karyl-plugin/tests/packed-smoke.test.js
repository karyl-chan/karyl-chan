import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  access,
  mkdtemp,
  mkdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import {
  generateKeyPairSync,
  randomUUID,
  sign as cryptoSign,
} from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Script } from "node:vm";
import { spawn } from "node:child_process";

const packageDir = dirname(dirname(fileURLToPath(import.meta.url)));
const repoRoot = dirname(dirname(packageDir));
const sdkDir = join(repoRoot, "packages", "plugin-sdk");

function findNpmCli() {
  const nodeBin = dirname(process.execPath);
  const candidates = [
    join(nodeBin, "node_modules", "npm", "bin", "npm-cli.js"),
    join(nodeBin, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
  ];
  const found = candidates.find(existsSync);
  assert.ok(found, `npm-cli.js not found beside Node: ${candidates.join(", ")}`);
  return found;
}

const npmCli = findNpmCli();

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else {
        reject(
          new Error(
            `${command} ${args.join(" ")} exited ${code}\n${stdout}\n${stderr}`,
          ),
        );
      }
    });
  });
}

function runNpm(args, options) {
  return run(process.execPath, [npmCli, ...args], options);
}

async function pack(packagePath, outputDir, env) {
  const result = await runNpm(
    ["pack", packagePath, "--json", "--pack-destination", outputDir],
    { cwd: outputDir, env },
  );
  const packed = JSON.parse(result.stdout);
  assert.equal(packed.length, 1);
  return join(outputDir, packed[0].filename);
}

async function reservePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  return address.port;
}

async function waitForHttp(url, child, logs) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`generated plugin exited before health probe\n${logs()}`);
    }
    try {
      return await fetch(url, { signal: AbortSignal.timeout(500) });
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error(`timed out waiting for ${url}\n${logs()}`);
}

async function stop(child) {
  if (child && child.exitCode === null) {
    child.kill();
    await new Promise((resolve) => child.once("close", resolve));
  }
}

/**
 * The bot's default policy for script elements on /plugin/* (helmet in
 * web-core/server.ts), read from its source so the test follows it.
 */
async function botDefaultScriptPolicy() {
  const source = await readFile(
    join(repoRoot, "packages", "bot", "src", "modules", "web-core", "server.ts"),
    "utf8",
  );
  const directive = (name) => {
    const match = new RegExp(`"${name}": \\[([^\\]]*)\\]`).exec(source);
    assert.ok(match, `${name} not found in the bot's helmet config`);
    const values = [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    return `${name} ${values.join(" ")}`;
  };
  return [directive("default-src"), directive("script-src"), directive("script-src-attr")].join("; ");
}

function directives(policy) {
  return new Map(
    policy
      .split(";")
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const [name, ...values] = d.split(/\s+/);
        return [name.toLowerCase(), values];
      }),
  );
}

/** Would `policy` let the page at `pageUrl` run the script at `scriptUrl`? */
function allowsScriptElement(policy, pageUrl, scriptUrl) {
  const d = directives(policy);
  const sources = d.get("script-src-elem") ?? d.get("script-src") ?? d.get("default-src");
  if (!sources) return true;
  if (sources.includes("*")) return true;
  return sources.includes("'self'") && new URL(scriptUrl).origin === new URL(pageUrl).origin;
}

/**
 * Every script of a page, as a browser would see it through the bot's
 * proxy: no inline script or handler (no policy here allows one), each
 * <script src> allowed by every policy, under /plugin/<key>/, served as
 * JavaScript that compiles.
 */
async function assertScriptsRun({ path, html, policies, pluginKey, service }) {
  const prefix = `/plugin/${pluginKey}`;
  const pageUrl = `https://bot.example${prefix}${path}`;
  assert.doesNotMatch(html, /<[^>]+\son[a-z]+=/i, `${path}: inline handler`);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0, `${path} has no script`);
  for (const [tag, attrs, body] of scripts) {
    assert.equal(body.trim(), "", `${path}: inline script ${tag}`);
    const src = /\ssrc="([^"]+)"/.exec(attrs)?.[1];
    assert.ok(src, `${path}: ${tag} has no src`);
    const scriptUrl = new URL(src, pageUrl);
    for (const policy of policies) {
      assert.ok(
        allowsScriptElement(policy, pageUrl, scriptUrl.href),
        `${path}: ${src} is blocked by ${policy}`,
      );
    }
    assert.ok(scriptUrl.pathname.startsWith(`${prefix}/`), `${path}: ${src} leaves ${prefix}/`);
    const res = await fetch(`${service}${scriptUrl.pathname.slice(prefix.length)}`);
    assert.equal(res.status, 200, `${path}: ${src}`);
    assert.match(res.headers.get("content-type") ?? "", /^text\/javascript/);
    new Script(await res.text(), { filename: src });
  }
}

test(
  "packed initializer produces an installable, buildable service whose pages and login work behind the bot proxy",
  { timeout: 180_000 },
  async () => {
    const scratch = await mkdtemp(join(tmpdir(), "create-karyl-plugin-pack-"));
    let child;
    let issuerServer;
    try {
      await access(join(sdkDir, "dist", "index.js"));
      const artifacts = join(scratch, "artifacts");
      await mkdir(artifacts);
      const userConfig = join(scratch, "empty-user-npmrc");
      const globalConfig = join(scratch, "empty-global-npmrc");
      await writeFile(userConfig, "registry=https://registry.npmjs.org/\n");
      await writeFile(globalConfig, "registry=https://registry.npmjs.org/\n");
      const cleanNpmEnv = {
        ...process.env,
        NPM_CONFIG_USERCONFIG: userConfig,
        NPM_CONFIG_GLOBALCONFIG: globalConfig,
        NPM_CONFIG_CACHE: join(scratch, "npm-cache"),
        NPM_CONFIG_AUDIT: "false",
        NPM_CONFIG_FUND: "false",
      };
      for (const key of Object.keys(cleanNpmEnv)) {
        if (
          key === "NODE_AUTH_TOKEN" ||
          key === "NPM_TOKEN" ||
          (/^npm_config_/i.test(key) && /(auth|token)/i.test(key))
        ) {
          delete cleanNpmEnv[key];
        }
      }

      const initializerTarball = await pack(
        packageDir,
        artifacts,
        cleanNpmEnv,
      );
      const runnerDir = join(scratch, "initializer-runner");
      await mkdir(runnerDir);
      await writeFile(
        join(runnerDir, "package.json"),
        '{"private":true,"type":"module"}\n',
      );
      await runNpm(
        ["install", "--ignore-scripts", initializerTarball],
        { cwd: runnerDir, env: cleanNpmEnv },
      );
      const generatedDir = join(scratch, "generated-plugin");
      const packedCli = join(
        runnerDir,
        "node_modules",
        "create-karyl-plugin",
        "index.js",
      );
      await access(packedCli);
      await run(
        process.execPath,
        [packedCli, generatedDir],
        { cwd: scratch, env: cleanNpmEnv },
      );

      await access(join(generatedDir, "package.json"));
      await assert.rejects(access(join(generatedDir, ".npmrc")));
      const sdkTarball = await pack(sdkDir, generatedDir, cleanNpmEnv);
      const candidateName = basename(sdkTarball);
      const generatedPackagePath = join(generatedDir, "package.json");
      const generatedPackage = JSON.parse(
        await readFile(generatedPackagePath, "utf8"),
      );
      generatedPackage.dependencies["@karyl-chan/plugin-sdk"] =
        `file:./${candidateName}`;
      await writeFile(
        generatedPackagePath,
        `${JSON.stringify(generatedPackage, null, 2)}\n`,
      );

      await runNpm(["install", "--ignore-scripts"], {
        cwd: generatedDir,
        env: cleanNpmEnv,
      });
      const candidateSdkPackage = JSON.parse(
        await readFile(join(sdkDir, "package.json"), "utf8"),
      );
      const installedSdkPackage = JSON.parse(
        await readFile(
          join(
            generatedDir,
            "node_modules",
            "@karyl-chan",
            "plugin-sdk",
            "package.json",
          ),
          "utf8",
        ),
      );
      assert.equal(installedSdkPackage.version, candidateSdkPackage.version);
      await runNpm(["run", "typecheck"], {
        cwd: generatedDir,
        env: cleanNpmEnv,
      });
      await runNpm(["run", "build"], {
        cwd: generatedDir,
        env: cleanNpmEnv,
      });

      const port = await reservePort();
      const runtimeEnv = {
        ...cleanNpmEnv,
        HOST: "127.0.0.1",
        PORT: String(port),
        BOT_URL: "http://127.0.0.1:1",
        PLUGIN_URL: `http://127.0.0.1:${port}`,
        KARYL_ADMIN_DISCORD_IDS: "123456789012345678, not-an-id",
        SESSION_SECRET: "smoke-test-session-secret",
      };
      delete runtimeEnv.KARYL_PLUGIN_SETUP_SECRET;
      delete runtimeEnv.KARYL_ISSUER;
      delete runtimeEnv.DATA_DIR;
      let stdout = "";
      let stderr = "";
      child = spawn(process.execPath, [join(generatedDir, "dist", "index.js")], {
        cwd: generatedDir,
        env: runtimeEnv,
        stdio: ["ignore", "pipe", "pipe"],
      });
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk;
      });
      const logs = () => `${stdout}\n${stderr}`;

      const live = await waitForHttp(
        `http://127.0.0.1:${port}/health`,
        child,
        logs,
      );
      assert.equal(live.status, 200);
      assert.deepEqual(await live.json(), { status: "ok" });

      const ready = await fetch(`http://127.0.0.1:${port}/health/ready`);
      assert.equal(ready.status, 503);
      assert.deepEqual(await ready.json(), {
        status: "not_ready",
        state: "serving_dark",
      });

      // Start-up initialization ran before the server came up: migrated,
      // admins from KARYL_ADMIN_DISCORD_IDS.
      assert.deepEqual(
        JSON.parse(await readFile(join(generatedDir, "data", "state.json"), "utf8")),
        { schemaVersion: 1, admins: ["123456789012345678"] },
      );

      // The service's own pages are mounted on the SDK server.
      const home = await fetch(`http://127.0.0.1:${port}/`);
      assert.equal(home.status, 200);
      assert.match(home.headers.get("content-type") ?? "", /text\/html/);
      const me = await fetch(`http://127.0.0.1:${port}/api/me`);
      assert.equal(me.status, 401);
      // No KARYL_ISSUER: login says so instead of pretending to refuse.
      const login = await fetch(`http://127.0.0.1:${port}/auth/karyl?token=x.y.z`);
      assert.equal(login.status, 503);
      assert.equal((await login.json()).error, "login_not_configured");
      assert.equal(child.exitCode, null, logs());
      await stop(child);

      // The published tarball carries the template's .dockerignore.
      const dockerignore = (
        await readFile(join(generatedDir, ".dockerignore"), "utf8")
      ).split(/\r?\n/);
      for (const entry of [".env*", ".git", "node_modules", "dist", "data"]) {
        assert.ok(dockerignore.includes(entry), `.dockerignore lacks ${entry}`);
      }

      // Who may log in, as the built config decides it.
      const builtConfig = await import(
        pathToFileURL(join(generatedDir, "dist", "config.js")).href
      );
      const { allowedLogins, mayLogIn } = builtConfig;
      const owner = "123456789012345678";
      const stranger = "876543210987654321";
      assert.deepEqual(allowedLogins(undefined, [owner]), [owner]);
      assert.deepEqual(allowedLogins("", [owner]), [owner]);
      assert.deepEqual(allowedLogins(`${stranger}, junk`, [owner]), [stranger]);
      assert.equal(allowedLogins("*", []), "*");
      assert.equal(mayLogIn(allowedLogins("*", []), stranger), true);
      assert.equal(mayLogIn(allowedLogins(undefined, []), owner), false);
      assert.equal(mayLogIn(allowedLogins(undefined, [owner]), stranger), false);
      assert.equal(mayLogIn(allowedLogins(undefined, [owner]), owner), true);

      // A real login, against a stand-in for the bot's key set.
      const issuerPort = await reservePort();
      const issuer = `http://127.0.0.1:${issuerPort}`;
      const signer = generateKeyPairSync("ed25519");
      const jwk = { ...signer.publicKey.export({ format: "jwk" }), kid: "smoke-1" };
      issuerServer = createHttpServer((req, res) => {
        if (req.url === "/.well-known/jwks.json") {
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ keys: [jwk] }));
        } else {
          res.statusCode = 404;
          res.end();
        }
      });
      await new Promise((resolve) => issuerServer.listen(issuerPort, "127.0.0.1", resolve));
      const pluginKey = basename(generatedDir);
      const serviceToken = (sub) => {
        const segment = (value) =>
          Buffer.from(JSON.stringify(value)).toString("base64url");
        const signingInput = `${segment({
          alg: "EdDSA",
          typ: "karyl-service+jwt",
          kid: "smoke-1",
        })}.${segment({
          iss: issuer,
          aud: pluginKey,
          sub,
          jti: randomUUID(),
          exp: Math.floor(Date.now() / 1000) + 60,
        })}`;
        const signature = cryptoSign(null, Buffer.from(signingInput), signer.privateKey);
        return `${signingInput}.${signature.toString("base64url")}`;
      };

      const loginPort = await reservePort();
      const loginEnv = {
        ...runtimeEnv,
        PORT: String(loginPort),
        PLUGIN_URL: `http://127.0.0.1:${loginPort}`,
        KARYL_ISSUER: issuer,
        KARYL_ADMIN_DISCORD_IDS: owner,
      };
      delete loginEnv.KARYL_ALLOWED_DISCORD_IDS;
      const service = `http://127.0.0.1:${loginPort}`;
      child = spawn(process.execPath, [join(generatedDir, "dist", "index.js")], {
        cwd: generatedDir,
        env: loginEnv,
        stdio: ["ignore", "pipe", "pipe"],
      });
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk;
      });
      await waitForHttp(`${service}/health`, child, logs);

      // Through the bot, the pages live under /plugin/<key>/ and get the
      // bot's default security headers unless they send their own CSP.
      const botPolicy = await botDefaultScriptPolicy();
      const checkPage = async (path, res) => {
        const html = await res.text();
        const own = res.headers.get("content-security-policy");
        assert.ok(own, `${path} sends no Content-Security-Policy`);
        assert.doesNotMatch(own, /unsafe-inline/);
        await assertScriptsRun({
          path,
          html,
          policies: [own, botPolicy],
          pluginKey,
          service,
        });
        return html;
      };

      // Only the owner (KARYL_ADMIN_DISCORD_IDS) gets in by default.
      const ownerLoginPath = `/auth/karyl?token=${serviceToken(owner)}`;
      const ownerLogin = await fetch(`${service}${ownerLoginPath}`);
      assert.equal(ownerLogin.status, 200, logs());
      const ownerHtml = await checkPage(ownerLoginPath, ownerLogin);
      const session = /data-session="([^"]+)"/.exec(ownerHtml)?.[1];
      assert.ok(session, ownerHtml);
      const ownerMe = await fetch(`${service}/api/me`, {
        headers: { authorization: `Bearer ${session}` },
      });
      assert.equal(ownerMe.status, 200);
      assert.deepEqual(await ownerMe.json(), { userId: owner, admin: true });

      const strangerLoginPath = `/auth/karyl?token=${serviceToken(stranger)}`;
      const strangerLogin = await fetch(`${service}${strangerLoginPath}`);
      assert.equal(strangerLogin.status, 403);
      const strangerHtml = await checkPage(strangerLoginPath, strangerLogin);
      assert.doesNotMatch(strangerHtml, /data-session/);

      const forged = await fetch(`${service}/auth/karyl?token=x.y.z`);
      assert.equal(forged.status, 401);
      await checkPage("/auth/karyl?token=x.y.z", forged);

      await checkPage("/", await fetch(`${service}/`));

      // A session issued before the list changed is checked again.
      const builtSession = await import(
        pathToFileURL(join(generatedDir, "dist", "session.js")).href
      );
      const oldSession = builtSession.signSession(loginEnv.SESSION_SECRET, stranger);
      const strangerMe = await fetch(`${service}/api/me`, {
        headers: { authorization: `Bearer ${oldSession}` },
      });
      assert.equal(strangerMe.status, 403);
      assert.equal(child.exitCode, null, logs());
    } finally {
      await stop(child);
      if (issuerServer) await new Promise((resolve) => issuerServer.close(resolve));
      await rm(scratch, { recursive: true, force: true });
    }
  },
);
