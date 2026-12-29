import { test } from "node:test";
import assert from "node:assert/strict";
import {
  access,
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv } from "ajv";

import {
  scaffold,
  toPluginKey,
  toDisplayName,
  SDK_VERSION,
  MAX_PLUGIN_KEY_LENGTH,
} from "../index.js";

async function freshTmp() {
  return mkdtemp(join(tmpdir(), "ckp-"));
}

const sdkPackagePath = fileURLToPath(
  new URL("../../plugin-sdk/package.json", import.meta.url),
);
const repoRootUrl = new URL("../../../", import.meta.url);

const schemaPath = fileURLToPath(
  new URL("../../plugin-sdk/schema/karyl-service.schema.json", import.meta.url),
);

async function validateService(value) {
  const schema = JSON.parse(await readFile(schemaPath, "utf8"));
  const validate = new Ajv({ allErrors: true, strict: true }).compile(schema);
  const ok = validate(value);
  return { ok, errors: validate.errors };
}

test("generated project declares itself in a karyl-service.json that passes the schema", async () => {
  const base = await freshTmp();
  const targetDir = join(base, "hello-service");
  await scaffold({ targetDir, name: "Hello" });

  const raw = await readFile(join(targetDir, "karyl-service.json"), "utf8");
  assert.ok(!raw.includes("__PLUGIN_"));
  const service = JSON.parse(raw);
  const { ok, errors } = await validateService(service);
  assert.equal(ok, true, JSON.stringify(errors));
  assert.equal(service.key, "hello-service");
  assert.deepEqual(service.login, {
    name: "Hello",
    redirectPath: "/auth/karyl",
    access: "owners",
  });
  assert.equal(
    service.$schema,
    "./node_modules/@karyl-chan/plugin-sdk/schema/karyl-service.schema.json",
  );

  // The declaration matches what the code and image actually do.
  const pkg = JSON.parse(await readFile(join(targetDir, "package.json"), "utf8"));
  assert.equal(service.version, pkg.version);
  const dockerfile = await readFile(join(targetDir, "Dockerfile"), "utf8");
  assert.equal(Number(/^EXPOSE (\d+)$/m.exec(dockerfile)?.[1]), service.port);
  assert.match(dockerfile, /COPY package\.json karyl-service\.json/);
  const web = await readFile(join(targetDir, "src/web.ts"), "utf8");
  assert.ok(web.includes(`"${service.login.redirectPath}"`));
  const config = await readFile(join(targetDir, "src/config.ts"), "utf8");
  for (const secret of service.secrets) assert.ok(config.includes(`process.env.${secret}`));
});

test("generated project follows the service contract", async () => {
  const base = await freshTmp();
  const targetDir = join(base, "contract");
  await scaffold({ targetDir });

  // Multi-arch image: compile on the build platform, run on the target.
  const dockerfile = await readFile(join(targetDir, "Dockerfile"), "utf8");
  assert.match(dockerfile, /^FROM --platform=\$BUILDPLATFORM node:22-alpine AS builder$/m);
  assert.match(dockerfile, /linux\/arm64/);

  // Idempotent start-up init: migrate, then admins from the environment,
  // before the plugin starts.
  const index = await readFile(join(targetDir, "src/index.ts"), "utf8");
  assert.ok(index.indexOf("initialize(") < index.indexOf("plugin.start("));
  const config = await readFile(join(targetDir, "src/config.ts"), "utf8");
  assert.match(config, /process\.env\.KARYL_ADMIN_DISCORD_IDS/);
  assert.match(config, /process\.env\.KARYL_ISSUER/);
  assert.match(config, /process\.env\.KARYL_AUDIENCE/);

  // Login through createServiceLogin, limited by an allow-list; the
  // session travels in Authorization (no Cookie Session grant needed).
  const web = await readFile(join(targetDir, "src/web.ts"), "utf8");
  assert.match(web, /createServiceLogin\(\{[\s\S]*allow: \(userId\) => mayLogIn\(config\.allowedLogins, userId\)/);
  const browser = await readFile(join(targetDir, "src/browser.ts"), "utf8");
  assert.match(browser, /Authorization: "Bearer "/);
  assert.match(config, /process\.env\.KARYL_ALLOWED_DISCORD_IDS/);
  for (const file of [
    "src/web.ts",
    "src/browser.ts",
    "src/session.ts",
    "src/index.ts",
    "src/plugin.ts",
  ]) {
    const source = await readFile(join(targetDir, file), "utf8");
    assert.doesNotMatch(source, /set-cookie|setCookie|document\.cookie|headers\.cookie/i, file);
  }

  const gitignore = await readFile(join(targetDir, ".gitignore"), "utf8");
  assert.match(gitignore, /^data\/$/m);
});

test("every page sends its own CSP and loads only its own script files", async () => {
  const base = await freshTmp();
  const targetDir = join(base, "csp");
  await scaffold({ targetDir });
  const web = await readFile(join(targetDir, "src/web.ts"), "utf8");

  // One page() helper renders every HTML response, and it sets the CSP.
  const pageHelper = /function page\([\s\S]*?\n\}/.exec(web)?.[0] ?? "";
  assert.match(pageHelper, /"Content-Security-Policy", CONTENT_SECURITY_POLICY/);
  assert.equal(web.match(/text\/html/g)?.length, 1, "HTML only through page()");
  const policy = /CONTENT_SECURITY_POLICY = \[([\s\S]*?)\]/.exec(web)?.[1] ?? "";
  assert.match(policy, /"script-src 'self'"/);
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);

  // No inline script and no inline handlers: every <script> has a src.
  const scripts = [...web.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length >= 3);
  for (const [tag, attrs, body] of scripts) {
    assert.match(attrs, /^ src="(\.\.\/)?assets\/[a-z]+\.js"$/, tag);
    assert.equal(body, "", tag);
  }
  assert.doesNotMatch(web, /\son[a-z]+=/i);
});

test("a key too long for the template's command is refused up front", async () => {
  const base = await freshTmp();
  assert.equal(MAX_PLUGIN_KEY_LENGTH, 27);
  const longest = "a".repeat(27);
  const out = await scaffold({ targetDir: join(base, "ok"), key: longest });
  const pluginTs = await readFile(join(out.targetDir, "src/plugin.ts"), "utf8");
  const commandName = /name: "([^"]+)"/.exec(pluginTs)?.[1] ?? "";
  // definePluginCommand's rule for a command name.
  assert.match(commandName, /^[a-z0-9][a-z0-9-]{0,31}$/);

  await assert.rejects(
    () => scaffold({ targetDir: join(base, "explicit"), key: "a".repeat(28) }),
    /28 characters; the most is 27/,
  );
  await assert.rejects(
    () => scaffold({ targetDir: join(base, "a-directory-name-that-is-way-too-long") }),
    /the most is 27/,
  );
  await assert.rejects(
    () => scaffold({ targetDir: join(base, "bad"), key: "Not_A_Key" }),
    /invalid plugin key/,
  );
  // Nothing was written for a refused key.
  await assert.rejects(access(join(base, "explicit")));
});

test("template ships a .dockerignore that keeps secrets and build output out", async () => {
  const base = await freshTmp();
  const targetDir = join(base, "docker");
  await scaffold({ targetDir });
  const lines = (await readFile(join(targetDir, ".dockerignore"), "utf8"))
    .split(/\r?\n/)
    .map((line) => line.trim());
  for (const entry of [".env*", ".git", "node_modules", "dist", "data"]) {
    assert.ok(lines.includes(entry), `.dockerignore lacks ${entry}`);
  }
});

test("docs no longer say the proxy always strips cookies", async () => {
  const base = await freshTmp();
  const targetDir = join(base, "docs");
  await scaffold({ targetDir });
  const contract = fileURLToPath(
    new URL("../../plugin-sdk/docs/service-contract.md", import.meta.url),
  );
  for (const file of [
    join(targetDir, "README.md"),
    join(targetDir, "src/session.ts"),
    contract,
  ]) {
    const text = await readFile(file, "utf8");
    assert.doesNotMatch(text, /strips? (them|the `?cookie`? header|every cookie)|剝掉|issues\/287|不能靠 cookie/i, file);
    assert.match(text, /Cookie Session/, file);
  }
});

test("toPluginKey normalises to the manifest charset", () => {
  assert.equal(toPluginKey("My Cool Plugin"), "my-cool-plugin");
  assert.equal(toPluginKey("  Foo__Bar  "), "foo-bar");
  assert.throws(() => toPluginKey("!!!"), /valid plugin key/);
});

test("toDisplayName title-cases the key", () => {
  assert.equal(toDisplayName("my-cool-plugin"), "My Cool Plugin");
});

test("scaffold derives key/name from the target dir and fills placeholders", async () => {
  const base = await freshTmp();
  const targetDir = join(base, "my-plugin");
  const out = await scaffold({ targetDir });

  assert.equal(out.key, "my-plugin");
  assert.equal(out.name, "My Plugin");
  assert.equal(out.sdkVersion, SDK_VERSION);

  // package.json: valid JSON, name == key, SDK version pinned, no leftovers.
  const pkgRaw = await readFile(join(targetDir, "package.json"), "utf8");
  const pkg = JSON.parse(pkgRaw);
  assert.equal(pkg.name, "my-plugin");
  assert.equal(pkg.dependencies["@karyl-chan/plugin-sdk"], SDK_VERSION);
  assert.ok(!pkgRaw.includes("__PLUGIN_"));

  // npm can install every generated dependency from the public registry;
  // no project-level registry override or token configuration is emitted.
  const names = await readdir(targetDir);
  assert.ok(names.includes(".gitignore"));
  assert.ok(!names.includes(".npmrc"));
  assert.ok(!names.includes("_gitignore"));

  // Source carries the substituted command name; no placeholders survive.
  const pluginTs = await readFile(join(targetDir, "src/plugin.ts"), "utf8");
  assert.ok(pluginTs.includes('name: "my-plugin-ping"'));
  assert.ok(!pluginTs.includes("__PLUGIN_KEY__"));
});

test("generated SDK range stays in lockstep with the workspace SDK release", async () => {
  const sdkPackage = JSON.parse(await readFile(sdkPackagePath, "utf8"));
  const initializerPackage = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.equal(initializerPackage.version, sdkPackage.version);
  assert.equal(
    SDK_VERSION,
    `^${sdkPackage.version}`,
    "bump SDK_VERSION and release create-karyl-plugin with every SDK release",
  );
});

test("published package metadata exposes the public initializer", async () => {
  const packagePath = fileURLToPath(new URL("../package.json", import.meta.url));
  const pkg = JSON.parse(await readFile(packagePath, "utf8"));
  assert.equal(pkg.name, "create-karyl-plugin");
  assert.equal(pkg.bin["create-karyl-plugin"], "index.js");
  assert.equal(pkg.publishConfig.access, "public");
  assert.equal(pkg.repository.directory, "packages/create-karyl-plugin");
  assert.ok(pkg.files.includes("CHANGELOG.md"));
});

test("template teaches the supported RPC and readiness interfaces", async () => {
  const base = await freshTmp();
  const targetDir = join(base, "supported-interface");
  await scaffold({ targetDir });

  const pluginSource = await readFile(join(targetDir, "src/plugin.ts"), "utf8");
  assert.match(pluginSource, /ctx\.discord\./);

  const readme = await readFile(join(targetDir, "README.md"), "utf8");
  assert.match(readme, /ctx\.discord\./);
  assert.match(readme, /ctx\.botRpc/);
  assert.doesNotMatch(readme, /GitHub Packages|read:packages/);

  const compose = await readFile(join(targetDir, "docker-compose.yml"), "utf8");
  assert.match(compose, /127\.0\.0\.1:3000\/health\/ready/);
});

test("release and CI automation continuously cover the initializer", async () => {
  const initializerPackage = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  const releaseConfig = JSON.parse(
    await readFile(new URL("release-please-config.json", repoRootUrl), "utf8"),
  );
  assert.deepEqual(
    releaseConfig.plugins.find((plugin) => plugin.type === "linked-versions"),
    {
      type: "linked-versions",
      groupName: "plugin-platform",
      components: ["plugin-sdk", "create-karyl-plugin"],
    },
  );
  assert.equal(
    releaseConfig["group-pull-request-title-pattern"],
    "chore${scope}: release ${component} libraries",
  );
  assert.deepEqual(
    releaseConfig.packages["packages/create-karyl-plugin"],
    {
      component: "create-karyl-plugin",
      "package-name": "create-karyl-plugin",
      "extra-files": [{ type: "generic", path: "index.js" }],
    },
  );

  const releaseManifest = JSON.parse(
    await readFile(new URL(".release-please-manifest.json", repoRootUrl), "utf8"),
  );
  assert.equal(
    releaseManifest["packages/create-karyl-plugin"],
    initializerPackage.version,
  );

  const ci = await readFile(
    new URL(".github/workflows/ci.yml", repoRootUrl),
    "utf8",
  );
  assert.match(ci, /name: create-karyl-plugin-golden-path/);
  assert.match(ci, /test:packed/);

  const releaseWorkflow = await readFile(
    new URL(".github/workflows/release-please.yml", repoRootUrl),
    "utf8",
  );
  assert.match(releaseWorkflow, /packages\/create-karyl-plugin--release_created/);
  assert.match(releaseWorkflow, /publish-create-karyl-plugin\.yml/);

  const publishWorkflow = await readFile(
    new URL(
      ".github/workflows/publish-create-karyl-plugin.yml",
      repoRootUrl,
    ),
    "utf8",
  );
  assert.match(publishWorkflow, /create-karyl-plugin-v\*/);
  assert.match(publishWorkflow, /id-token: write/);
  assert.match(publishWorkflow, /npm install --global npm@11\.6\.1/);
  assert.match(publishWorkflow, /working-directory: packages\/create-karyl-plugin/);
  assert.match(publishWorkflow, /npm publish --access public --provenance/);
  assert.match(publishWorkflow, /--provenance/);
  assert.match(publishWorkflow, /npm view "@karyl-chan\/plugin-sdk@\$\{sdk_version\}"/);
  assert.match(publishWorkflow, /bootstrap:\s*[\s\S]*default: false/);
  // The SDK wait must allow at least 15 minutes and fit inside the job timeout.
  const waitAttempts = Number(publishWorkflow.match(/WAIT_ATTEMPTS: (\d+)/)?.[1]);
  const waitInterval = Number(
    publishWorkflow.match(/WAIT_INTERVAL_SECONDS: (\d+)/)?.[1],
  );
  const jobTimeout = Number(
    publishWorkflow.match(/^    timeout-minutes: (\d+)/m)?.[1],
  );
  assert.ok(waitAttempts * waitInterval >= 15 * 60);
  assert.ok(jobTimeout * 60 > waitAttempts * waitInterval);
  assert.match(publishWorkflow, /re-run this workflow/i);
  assert.match(publishWorkflow, /if: \$\{\{ !inputs\.bootstrap \}\}/);
  assert.match(publishWorkflow, /if: \$\{\{ inputs\.bootstrap \}\}/);
  assert.match(publishWorkflow, /secrets\.NPM_BOOTSTRAP_TOKEN/);
  assert.match(publishWorkflow, /NPM_BOOTSTRAP_TOKEN is required/);

  await access(new URL("../CHANGELOG.md", import.meta.url));
});

test("explicit --key / --name override the derivation", async () => {
  const base = await freshTmp();
  const targetDir = join(base, "whatever");
  const out = await scaffold({ targetDir, key: "radio", name: "Karyl Radio" });
  assert.equal(out.key, "radio");
  assert.equal(out.name, "Karyl Radio");
  const pkg = JSON.parse(await readFile(join(targetDir, "package.json"), "utf8"));
  assert.equal(pkg.name, "radio");
});

test("refuses to scaffold into a non-empty directory", async () => {
  const base = await freshTmp();
  const targetDir = join(base, "occupied");
  await mkdir(targetDir, { recursive: true });
  await writeFile(join(targetDir, "keep.txt"), "x");
  await assert.rejects(() => scaffold({ targetDir }), /not empty/);
});
