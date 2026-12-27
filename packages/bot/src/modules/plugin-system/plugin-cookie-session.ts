/**
 * Plugin Cookie Session (#287) — the cookie rules of the `/plugin/<key>/`
 * reverse proxy, shared by the HTTP proxy (plugin-proxy.ts) and the
 * WebSocket proxy (plugin-ws-proxy.ts).
 *
 * Default: no cookie crosses the proxy. The request's `cookie` header is
 * removed and every `set-cookie` the plugin answers with is dropped.
 *
 * A plugin gets a Cookie Session only when BOTH hold:
 *   - its manifest declares `cookie_session: true` (SDK: `cookieSession`);
 *   - an admin granted it (`plugins.cookieSessionGranted`). The manifest
 *     alone never grants anything, and registration never writes the grant.
 *
 * With a Cookie Session the bot owns the namespace `kcp.<pluginKey>.`:
 *   - request: only cookies named `kcp.<key>.<name>` are forwarded, as
 *     `<name>`; every other cookie (the bot's own, other plugins') is
 *     dropped;
 *   - response: `set-cookie: <name>=…` reaches the browser as
 *     `kcp.<key>.<name>=…`, with Path forced to `/plugin/<key>/`, no
 *     Domain, HttpOnly, Secure on HTTPS, SameSite Strict or Lax, a 30-day
 *     lifetime cap and size/count limits. Anything that cannot be parsed
 *     or breaks a rule is dropped, not repaired.
 *
 * The bot's own cookies must never use the `kcp.` prefix: that is what
 * keeps them out of every plugin's namespace. Pinned by
 * tests/bot-cookie-reserved-prefix.test.ts, which scans the bot's source
 * (backend and frontend) for cookies set with a literal `kcp.` name.
 */

/** Prefix reserved for plugin namespaces; the bot never names a cookie with it. */
export const PLUGIN_COOKIE_RESERVED_PREFIX = "kcp.";

/** Longest lifetime a plugin cookie may ask for (30 days), in seconds. */
export const PLUGIN_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** Largest `name=value` (after the namespace prefix is added), in bytes. */
export const PLUGIN_COOKIE_MAX_BYTES = 4096;

/** Most `set-cookie` headers one plugin response may set. */
export const PLUGIN_COOKIE_MAX_PER_RESPONSE = 20;

/** The namespace prefix of one plugin: `kcp.<pluginKey>.`. */
export function pluginCookiePrefix(pluginKey: string): string {
  return `${PLUGIN_COOKIE_RESERVED_PREFIX}${pluginKey}.`;
}

/** True when the stored manifest declares `cookie_session: true`. */
export function manifestDeclaresCookieSession(manifestJson: string): boolean {
  try {
    const m = JSON.parse(manifestJson) as { cookie_session?: unknown } | null;
    return m !== null && typeof m === "object" && m.cookie_session === true;
  } catch {
    return false;
  }
}

/**
 * Whether the proxy forwards cookies for this plugin: declared in the
 * current manifest AND granted by an admin. A manifest that stops
 * declaring it turns forwarding off at once; the grant itself is kept.
 */
export function isCookieSessionActive(plugin: {
  cookieSessionGranted: boolean;
  manifestJson: string;
}): boolean {
  return (
    plugin.cookieSessionGranted === true &&
    manifestDeclaresCookieSession(plugin.manifestJson)
  );
}

/** RFC 6265 cookie-name (an RFC 7230 token). */
const COOKIE_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
/** RFC 6265 cookie-value: cookie-octets, optionally in double quotes. */
const COOKIE_VALUE_RE =
  /^(?:"[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*"|[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*)$/;

/**
 * The request `cookie` header to forward to the plugin, or undefined to
 * forward none. Keeps only the plugin's own namespace, with the prefix
 * removed, so the plugin reads its cookies under the names it set.
 */
export function forwardPluginCookies(
  header: string | string[] | undefined,
  pluginKey: string,
): string | undefined {
  if (header === undefined) return undefined;
  const prefix = pluginCookiePrefix(pluginKey);
  const raw = Array.isArray(header) ? header.join("; ") : header;
  const kept: string[] = [];
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    if (!name.startsWith(prefix)) continue;
    const inner = name.slice(prefix.length);
    // A name the plugin could not have set through the proxy (empty,
    // reserved, or a cookie prefix the browser treats specially) is not
    // the plugin's: it can only come from script on the shared origin.
    if (!COOKIE_NAME_RE.test(inner) || isReservedPluginCookieName(inner)) {
      continue;
    }
    kept.push(`${inner}=${part.slice(eq + 1).trim()}`);
  }
  return kept.length > 0 ? kept.join("; ") : undefined;
}

/** Names a plugin may not use: another namespace, or a browser cookie prefix. */
function isReservedPluginCookieName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.startsWith(PLUGIN_COOKIE_RESERVED_PREFIX) ||
    lower.startsWith("__host-") ||
    lower.startsWith("__secure-")
  );
}

export interface ScopeSetCookieOptions {
  /** The client reached the bot over HTTPS: the cookie gets `Secure`. */
  secure: boolean;
  /** Clock for the Expires cap (tests). */
  now?: Date;
}

/**
 * Rewrite one plugin `set-cookie` value into the plugin's namespace, or
 * return null to drop it. See the module comment for the policy.
 */
export function scopePluginSetCookie(
  value: string,
  pluginKey: string,
  opts: ScopeSetCookieOptions,
): string | null {
  const now = opts.now ?? new Date();
  const [pair, ...attrs] = value.split(";");
  const eq = pair.indexOf("=");
  if (eq < 0) return null;
  const name = pair.slice(0, eq).trim();
  const cookieValue = pair.slice(eq + 1).trim();
  if (!COOKIE_NAME_RE.test(name) || isReservedPluginCookieName(name)) {
    return null;
  }
  if (!COOKIE_VALUE_RE.test(cookieValue)) return null;
  const scopedPair = `${pluginCookiePrefix(pluginKey)}${name}=${cookieValue}`;
  if (Buffer.byteLength(scopedPair) > PLUGIN_COOKIE_MAX_BYTES) return null;

  let expires: string | undefined;
  let maxAge: string | undefined;
  let sameSite = "Lax";
  for (const attr of attrs) {
    const aeq = attr.indexOf("=");
    const key = (aeq < 0 ? attr : attr.slice(0, aeq)).trim().toLowerCase();
    const val = aeq < 0 ? "" : attr.slice(aeq + 1).trim();
    switch (key) {
      case "":
        break;
      case "expires": {
        const t = Date.parse(val);
        if (!Number.isFinite(t)) return null;
        const cap = now.getTime() + PLUGIN_COOKIE_MAX_AGE_SECONDS * 1000;
        expires = new Date(Math.min(t, cap)).toUTCString();
        break;
      }
      case "max-age": {
        if (!/^-?\d+$/.test(val)) return null;
        maxAge = String(
          Math.min(Number(val), PLUGIN_COOKIE_MAX_AGE_SECONDS),
        );
        break;
      }
      case "samesite":
        sameSite = val.toLowerCase() === "strict" ? "Strict" : "Lax";
        break;
      // Path, Domain, Secure and HttpOnly are the bot's to set; anything
      // else (Partitioned, Priority, unknown) is left out.
      default:
        break;
    }
  }

  let out = `${scopedPair}; Path=/plugin/${pluginKey}/`;
  if (expires !== undefined) out += `; Expires=${expires}`;
  if (maxAge !== undefined) out += `; Max-Age=${maxAge}`;
  out += "; HttpOnly";
  if (opts.secure) out += "; Secure";
  out += `; SameSite=${sameSite}`;
  return out;
}

/**
 * The `set-cookie` values to send to the browser for one plugin response:
 * the accepted ones, rewritten, at most {@link PLUGIN_COOKIE_MAX_PER_RESPONSE}.
 * Pass `active: false` (no Cookie Session) to drop them all.
 */
export function scopePluginSetCookies(
  values: string | string[] | undefined,
  pluginKey: string,
  opts: ScopeSetCookieOptions & { active: boolean },
): string[] {
  if (!opts.active || values === undefined) return [];
  const out: string[] = [];
  for (const v of Array.isArray(values) ? values : [values]) {
    if (out.length >= PLUGIN_COOKIE_MAX_PER_RESPONSE) break;
    const scoped = scopePluginSetCookie(v, pluginKey, opts);
    if (scoped !== null) out.push(scoped);
  }
  return out;
}
