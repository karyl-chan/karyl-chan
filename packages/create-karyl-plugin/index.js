#!/usr/bin/env node
// create-karyl-plugin — scaffold a minimal karyl-chan plugin.
//
// Usage:
//   pnpm create karyl-plugin <target-dir> [--key <key>] [--name "<name>"]
//   node packages/create-karyl-plugin/index.js my-plugin
//
// Copies template/ into <target-dir>, substituting the plugin key / name /
// SDK version. Zero runtime dependencies (Node built-ins only) so it runs
// straight from a checkout or as a published `npm create` initializer.

import { mkdir, readdir, readFile, writeFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";

// This range is intentionally guarded against packages/plugin-sdk/package.json
// by the scaffold unit suite. Every SDK release must update and release the
// initializer in the same change, so newly generated projects cannot drift.
export const SDK_VERSION = "^1.3.0"; // x-release-please-version

const HERE = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_DIR = join(HERE, "template");

const KEY_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

// The template's slash command is `<key>-ping`, and a plugin command name
// is at most 32 characters (definePluginCommand), so a longer key would
// scaffold fine and then crash the service on its first start.
const PING_SUFFIX = "-ping";
const COMMAND_NAME_MAX = 32;
export const MAX_PLUGIN_KEY_LENGTH = COMMAND_NAME_MAX - PING_SUFFIX.length;

/** Throw unless `key` is one the generated project can start with. */
export function assertPluginKey(key) {
  if (!KEY_PATTERN.test(key)) {
    throw new Error(
      `invalid plugin key "${key}" — use lowercase letters, digits and hyphens ([a-z0-9][a-z0-9-]*)`,
    );
  }
  if (key.length > MAX_PLUGIN_KEY_LENGTH) {
    throw new Error(
      `plugin key "${key}" is ${key.length} characters; the most is ${MAX_PLUGIN_KEY_LENGTH} ` +
        `(the command /${key}${PING_SUFFIX} must fit Discord's ${COMMAND_NAME_MAX}-character limit) — pass a shorter --key`,
    );
  }
  return key;
}

/** Lowercase, hyphenate, strip to the manifest key charset [a-z0-9-]. */
export function toPluginKey(raw) {
  const key = String(raw)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!KEY_PATTERN.test(key)) {
    throw new Error(
      `cannot derive a valid plugin key from "${raw}" — pass --key <key> ([a-z0-9][a-z0-9-]*)`,
    );
  }
  return key;
}

/** "my-cool-plugin" -> "My Cool Plugin". */
export function toDisplayName(key) {
  return key
    .split("-")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

// npm strips `.gitignore` (renamed to .npmignore) from published tarballs,
// so the template stores it underscore-prefixed and we restore the dot.
const RENAME_ON_COPY = {
  _gitignore: ".gitignore",
};

function applyPlaceholders(text, vars) {
  return text
    .replaceAll("__PLUGIN_KEY__", vars.key)
    .replaceAll("__PLUGIN_NAME__", vars.name)
    .replaceAll("__SDK_VERSION__", vars.sdkVersion);
}

/**
 * Recursively copy `src` → `dest`, substituting placeholders in every
 * file's contents. Directories are created as needed.
 */
async function copyTemplate(src, dest, vars) {
  await mkdir(dest, { recursive: true });
  for (const entry of await readdir(src, { withFileTypes: true })) {
    const from = join(src, entry.name);
    const to = join(dest, RENAME_ON_COPY[entry.name] ?? entry.name);
    if (entry.isDirectory()) {
      await copyTemplate(from, to, vars);
    } else {
      const contents = await readFile(from, "utf8");
      await writeFile(to, applyPlaceholders(contents, vars), "utf8");
    }
  }
}

/**
 * Scaffold a plugin into `targetDir`. Exported (separate from the CLI
 * wrapper) so tests can drive it against a temp dir.
 */
export async function scaffold({ targetDir, key, name, sdkVersion = SDK_VERSION }) {
  const resolvedKey = assertPluginKey(key ?? toPluginKey(basename(targetDir)));
  const resolvedName = name ?? toDisplayName(resolvedKey);
  // Refuse to scribble over an existing non-empty directory.
  if (existsSync(targetDir)) {
    const s = await stat(targetDir);
    if (s.isDirectory() && (await readdir(targetDir)).length > 0) {
      throw new Error(`target directory is not empty: ${targetDir}`);
    }
  }
  await copyTemplate(TEMPLATE_DIR, targetDir, {
    key: resolvedKey,
    name: resolvedName,
    sdkVersion,
  });
  return { targetDir, key: resolvedKey, name: resolvedName, sdkVersion };
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--key") args.key = argv[++i];
    else if (a === "--name") args.name = argv[++i];
    else if (a.startsWith("--")) throw new Error(`unknown flag: ${a}`);
    else args._.push(a);
  }
  return args;
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`create-karyl-plugin: ${err.message}`);
    process.exit(2);
  }
  const target = args._[0];
  if (!target) {
    console.error(
      "Usage: create-karyl-plugin <target-dir> [--key <key>] [--name \"<name>\"]",
    );
    process.exit(2);
  }
  const targetDir = resolve(process.cwd(), target);
  try {
    const out = await scaffold({
      targetDir,
      key: args.key,
      name: args.name,
    });
    const rel = basename(out.targetDir);
    console.log(`\n✓ Scaffolded "${out.name}" (${out.key}) in ${rel}/\n`);
    console.log("Next steps:");
    console.log(`  cd ${rel}`);
    console.log("  npm install");
    console.log(
      "  In bot admin: Plugins → Add plugin → generate a setup secret",
    );
    console.log("  cp .env.example .env   # paste the setup secret");
    console.log("  npm run dev");
    console.log(
      "  In bot admin: approve requested scopes if required, then enable",
    );
    console.log(`  Invoke /${out.key}-ping in Discord\n`);
    console.log(
      "Without a setup secret the HTTP server stays live in dark mode; see the generated README.\n",
    );
  } catch (err) {
    console.error(`create-karyl-plugin: ${err.message}`);
    process.exit(1);
  }
}

// Only run the CLI when invoked directly, not when imported by tests.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
