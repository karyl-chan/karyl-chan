/**
 * The bot's own cookies must never be named `kcp.…` (#18).
 *
 * `kcp.<pluginKey>.` is the namespace the plugin Cookie Session hands to
 * plugins (plugin-cookie-session.ts): the proxy forwards every
 * `kcp.<key>.*` cookie to plugin `<key>`. A bot cookie named that way
 * would leak to a plugin, and nothing in the proxy can tell it apart.
 * The bot sets no cookies today, so a behaviour test cannot catch the
 * first one that breaks the rule; this scans the source instead.
 *
 * Scanned: packages/bot/src and packages/bot/frontend/src. Allowed to use
 * the prefix: the Cookie Session module and the two proxies that apply it.
 * Flagged, wherever the cookie name is a literal string starting with
 * `kcp.` (any case):
 *   - `setCookie(…)`, `.cookie(…)`, `serialize(…)`;
 *   - `document.cookie = …` / `+= …`;
 *   - a `Set-Cookie` header: `setHeader("set-cookie", …)`,
 *     `headers["set-cookie"] = …`, `{ "set-cookie": … }`, an array of
 *     values, or a raw `Set-Cookie: kcp.…` line.
 *
 * Only literal strings are recognised: a name built from a variable or a
 * constant (e.g. `PLUGIN_COOKIE_RESERVED_PREFIX + "x"`) is not caught.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const BOT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCAN_DIRS = ["src", "frontend/src"];
const ALLOWLIST = new Set([
  "src/modules/plugin-system/plugin-cookie-session.ts",
  "src/modules/plugin-system/plugin-proxy.ts",
  "src/modules/plugin-system/plugin-ws-proxy.ts",
]);
const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".vue"]);

const Q = "['\"`]";
const RESERVED_COOKIE_PATTERNS: RegExp[] = [
  // setCookie("kcp.…"), reply.cookie('kcp.…'), serialize(`kcp.…`)
  new RegExp(`\\b(?:setCookie|cookie|serialize)\\s*\\(\\s*${Q}kcp\\.`, "gi"),
  // document.cookie = "kcp.…" / += "kcp.…"
  new RegExp(`\\bdocument\\s*\\.\\s*cookie\\s*\\+?=\\s*${Q}kcp\\.`, "gi"),
  // "set-cookie", "kcp.…" | ["set-cookie"] = "kcp.…" | "set-cookie": ["kcp.…"]
  new RegExp(`set-cookie${Q}\\s*\\]?\\s*[,:=]\\s*\\[?\\s*${Q}kcp\\.`, "gi"),
  // a raw header line inside a string: `Set-Cookie: kcp.…`
  /set-cookie:\s*kcp\./gi,
];

/** Each place in `source` that sets a cookie whose literal name starts with `kcp.`. */
function findReservedCookieNames(source: string): string[] {
  const hits: string[] = [];
  for (const re of RESERVED_COOKIE_PATTERNS) {
    for (const m of source.matchAll(re)) hits.push(m[0]);
  }
  return hits;
}

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else if (EXTENSIONS.has(path.extname(entry))) out.push(full);
  }
  return out;
}

describe("findReservedCookieNames (the detector itself)", () => {
  it.each([
    `reply.setCookie("kcp.session", token)`,
    `res.cookie('KCP.sid', v, { httpOnly: true })`,
    "serialize(`kcp.${key}.x`, v)",
    `document.cookie = "kcp.theme=dark"`,
    `document.cookie += 'kcp.a=1'`,
    `reply.header("set-cookie", "kcp.sid=1; Path=/")`,
    `res.setHeader('Set-Cookie', ['ok=1', 'x=2'])\nres.setHeader("Set-Cookie", [\n  "kcp.sid=1",\n])`,
    `headers["set-cookie"] = "kcp.sid=1"`,
    `const h = { "Set-Cookie": \`kcp.sid=\${v}\` }`,
    "socket.write(`HTTP/1.1 101\\r\\nSet-Cookie: kcp.sid=1\\r\\n`)",
  ])("flags %s", (sample) => {
    expect(findReservedCookieNames(sample)).not.toEqual([]);
  });

  it.each([
    `reply.setCookie("karyl_session", token)`,
    `document.cookie = "theme=dark"`,
    `reply.header("set-cookie", "sid=1")`,
    "/** the plugin's cookies live under `kcp.<key>.` */",
    `const prefix = "kcp.";`,
  ])("does not flag %s", (sample) => {
    expect(findReservedCookieNames(sample)).toEqual([]);
  });
});

describe("the bot's own cookies", () => {
  it("never use the kcp. prefix outside the plugin Cookie Session", () => {
    const files = SCAN_DIRS.flatMap((d) => listFiles(path.join(BOT_ROOT, d)));
    expect(files.length).toBeGreaterThan(100);
    const violations: string[] = [];
    for (const file of files) {
      const rel = path.relative(BOT_ROOT, file).split(path.sep).join("/");
      if (ALLOWLIST.has(rel)) continue;
      for (const hit of findReservedCookieNames(readFileSync(file, "utf8"))) {
        violations.push(`${rel}: ${hit}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("allowlists only files that exist", () => {
    for (const rel of ALLOWLIST) {
      expect(statSync(path.join(BOT_ROOT, rel)).isFile()).toBe(true);
    }
  });
});
