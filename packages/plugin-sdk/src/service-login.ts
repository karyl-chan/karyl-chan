import {
  createPublicKey,
  verify as cryptoVerify,
  type JsonWebKey,
  type KeyObject,
} from "node:crypto";

/**
 * Service login (`createServiceLogin`): verification of the **Service
 * Token** the bot hands a self-hosted service when a user logs in to it
 * through karyl (`packages/bot/docs/features/service-login.md`).
 *
 * Every check that page requires is done here, so a service does not
 * write its own:
 *
 * 1. header `alg: EdDSA`, `typ: karyl-service+jwt`, a `kid`;
 * 2. the key whose `kid` matches, from `<issuer>/.well-known/jwks.json`
 *    (cached; fetched again once on an unknown `kid`, never "the only
 *    key in the set");
 * 3. the Ed25519 signature;
 * 4. `aud` equals the service's audience;
 * 5. `iss` equals the configured issuer (never a value from the token);
 * 6. `exp` in the future (a few seconds of clock skew allowed);
 * 7. `jti` used only once: kept until the token expires.
 *
 * `verify()` never throws: it resolves to a result whose `reason` says
 * why a token was refused.
 */

export const SERVICE_TOKEN_TYPE = "karyl-service+jwt";

/** Why a login was refused. */
export type ServiceLoginFailureReason =
  /** The token is malformed, forged, for someone else, expired or replayed (or the key set could not be read). */
  | "invalid"
  /** The token is good, but `allow` refused its user. */
  | "not_allowed"
  /** No issuer is configured (`KARYL_ISSUER` unset): no token can be checked. */
  | "issuer_not_configured";

export type ServiceLoginResult =
  | {
      ok: true;
      /** The Discord user id (`sub`) that logged in. */
      userId: string;
      /** The token's `jti`; already marked as used. */
      jti: string;
      /** The token's expiry, in epoch milliseconds. */
      expiresAt: number;
    }
  | {
      ok: false;
      reason: ServiceLoginFailureReason;
      /** A short, log-friendly description. Do not show it to the user verbatim. */
      detail: string;
    };

/**
 * Where used `jti`s are remembered. `claim` returns `true` the first time
 * it sees a `jti` and `false` after that, and keeps it at least until
 * `expiresAt` (epoch ms). The default is in-memory, which is enough for a
 * single process; a service with several processes uses a shared store
 * (Redis `SET jti 1 NX PXAT expiresAt`, a unique DB column).
 */
export interface ServiceLoginReplayStore {
  claim(jti: string, expiresAt: number): boolean | Promise<boolean>;
}

export interface ServiceLoginOptions {
  /** This service's audience (`aud`): its key. Usually `process.env.KARYL_AUDIENCE`. */
  audience: string;
  /**
   * The bot's public base URL (`iss`), usually `process.env.KARYL_ISSUER`.
   * Empty or missing: every `verify()` resolves to `issuer_not_configured`.
   * A trailing slash is ignored.
   */
  issuer: string | null | undefined;
  /** The key set. Default: `<issuer>/.well-known/jwks.json`. */
  jwksUrl?: string;
  /**
   * Who may log in, after the token itself is good: a list of Discord user
   * ids or a predicate. Default: everyone the bot gave a token to.
   */
  allow?: Iterable<string> | ((userId: string) => boolean | Promise<boolean>);
  /** Clock, in epoch milliseconds. Default `Date.now`. */
  now?: () => number;
  /** Clock skew allowed on `exp`, in seconds. Default 5. */
  clockToleranceSec?: number;
  /** Default: in-memory (one process). */
  replayStore?: ServiceLoginReplayStore;
  /** Default: the global `fetch`. */
  fetch?: typeof fetch;
  /** How long the key set is kept before it is fetched again. Default 10 minutes. */
  jwksMaxAgeMs?: number;
  /**
   * The least time between two fetches caused by an unknown `kid`, so a
   * flood of made-up `kid`s cannot make the service hammer the bot.
   * Default 10 seconds.
   */
  jwksRefetchCooldownMs?: number;
}

export interface ServiceLogin {
  /** Verify a Service Token (the `token` query parameter of the login redirect). */
  verify(token: string): Promise<ServiceLoginResult>;
}

/** The in-memory replay store: `jti` → expiry, pruned as it goes. */
export function createMemoryReplayStore(
  options: { now?: () => number } = {},
): ServiceLoginReplayStore {
  const now = options.now ?? Date.now;
  const seen = new Map<string, number>();
  return {
    claim(jti, expiresAt) {
      const t = now();
      for (const [id, exp] of seen) if (exp <= t) seen.delete(id);
      if (seen.has(jti)) return false;
      seen.set(jti, expiresAt);
      return true;
    },
  };
}

function base64urlDecode(input: string): Buffer {
  if (!/^[A-Za-z0-9_-]*$/.test(input)) throw new Error("invalid base64url");
  if (input.length % 4 === 1) throw new Error("invalid base64url length");
  return Buffer.from(input, "base64url");
}

function parseSegment(segment: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(base64urlDecode(segment).toString("utf-8"));
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function keysFromJwks(body: unknown): Map<string, KeyObject> {
  const keys = new Map<string, KeyObject>();
  const list = (body as { keys?: unknown } | null)?.keys;
  if (!Array.isArray(list)) throw new Error("key set has no keys array");
  for (const jwk of list) {
    if (!jwk || typeof jwk !== "object") continue;
    const k = jwk as Record<string, unknown>;
    if (typeof k.kid !== "string" || !k.kid) continue;
    if (k.kty !== "OKP" || k.crv !== "Ed25519") continue;
    if (k.alg !== undefined && k.alg !== "EdDSA") continue;
    if (k.use !== undefined && k.use !== "sig") continue;
    try {
      keys.set(
        k.kid,
        createPublicKey({
          key: { kty: "OKP", crv: "Ed25519", x: k.x } as JsonWebKey,
          format: "jwk",
        }),
      );
    } catch {
      // A key we cannot read is a key we do not use.
    }
  }
  return keys;
}

/**
 * Build a verifier for this service's Service Tokens. See
 * {@link ServiceLoginOptions}; the result's `verify()` never throws.
 */
export function createServiceLogin(options: ServiceLoginOptions): ServiceLogin {
  const audience = options.audience;
  if (typeof audience !== "string" || !audience) {
    throw new Error("createServiceLogin: audience is required (the service's key)");
  }
  const issuer =
    typeof options.issuer === "string" ? options.issuer.trim().replace(/\/+$/, "") : "";
  const jwksUrl = options.jwksUrl ?? (issuer ? `${issuer}/.well-known/jwks.json` : "");
  const now = options.now ?? Date.now;
  const toleranceMs = (options.clockToleranceSec ?? 5) * 1000;
  const replayStore = options.replayStore ?? createMemoryReplayStore({ now });
  const doFetch = options.fetch ?? globalThis.fetch;
  const maxAgeMs = options.jwksMaxAgeMs ?? 10 * 60_000;
  const cooldownMs = options.jwksRefetchCooldownMs ?? 10_000;
  const allow = options.allow;
  const allowSet =
    allow && typeof allow !== "function" ? new Set(Array.from(allow, String)) : null;

  let cached: { keys: Map<string, KeyObject>; fetchedAt: number } | null = null;
  let inFlight: Promise<Map<string, KeyObject>> | null = null;
  let lastFetchAt = Number.NEGATIVE_INFINITY;

  function fetchKeys(): Promise<Map<string, KeyObject>> {
    if (inFlight) return inFlight;
    lastFetchAt = now();
    inFlight = (async () => {
      try {
        const res = await doFetch(jwksUrl, { headers: { accept: "application/json" } });
        if (!res.ok) throw new Error(`key set answered ${res.status}`);
        const keys = keysFromJwks(await res.json());
        cached = { keys, fetchedAt: now() };
        return keys;
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  }

  async function keyFor(kid: string): Promise<KeyObject | null> {
    const fresh = cached && now() - cached.fetchedAt < maxAgeMs;
    if (fresh) {
      const key = cached!.keys.get(kid);
      if (key) return key;
      // Unknown kid: the bot may have rotated. Fetch again, but not more
      // often than the cooldown allows.
      if (now() - lastFetchAt < cooldownMs) return null;
    }
    try {
      return (await fetchKeys()).get(kid) ?? null;
    } catch (err) {
      // The bot is unreachable: a key we still hold keeps working.
      const known = cached?.keys.get(kid);
      if (known) return known;
      throw err;
    }
  }

  const invalid = (detail: string): ServiceLoginResult => ({
    ok: false,
    reason: "invalid",
    detail,
  });

  async function verify(token: string): Promise<ServiceLoginResult> {
    if (!issuer) {
      return {
        ok: false,
        reason: "issuer_not_configured",
        detail: "no issuer configured (KARYL_ISSUER)",
      };
    }
    if (typeof token !== "string" || !token) return invalid("no token");
    const parts = token.split(".");
    if (parts.length !== 3) return invalid("not a compact JWS");
    const [headerSeg, payloadSeg, signatureSeg] = parts;

    const header = parseSegment(headerSeg);
    if (!header) return invalid("malformed header");
    if (header.alg !== "EdDSA") return invalid("alg is not EdDSA");
    if (header.typ !== SERVICE_TOKEN_TYPE) return invalid(`typ is not ${SERVICE_TOKEN_TYPE}`);
    if (typeof header.kid !== "string" || !header.kid) return invalid("no kid");

    let key: KeyObject | null;
    try {
      key = await keyFor(header.kid);
    } catch (err) {
      return invalid(`key set unavailable: ${(err as Error).message}`);
    }
    if (!key) return invalid("unknown kid");

    let signature: Buffer;
    try {
      signature = base64urlDecode(signatureSeg);
    } catch {
      return invalid("malformed signature");
    }
    let signed: boolean;
    try {
      signed = cryptoVerify(
        null,
        Buffer.from(`${headerSeg}.${payloadSeg}`, "utf-8"),
        key,
        signature,
      );
    } catch {
      signed = false;
    }
    if (!signed) return invalid("bad signature");

    const claims = parseSegment(payloadSeg);
    if (!claims) return invalid("malformed payload");
    const aud = claims.aud;
    const audOk = Array.isArray(aud) ? aud.includes(audience) : aud === audience;
    if (!audOk) return invalid("aud does not match");
    if (claims.iss !== issuer) return invalid("iss does not match");
    if (typeof claims.exp !== "number" || !Number.isFinite(claims.exp)) {
      return invalid("no exp");
    }
    const expiresAt = claims.exp * 1000;
    if (expiresAt + toleranceMs <= now()) return invalid("expired");
    if (typeof claims.sub !== "string" || !claims.sub) return invalid("no sub");
    if (typeof claims.jti !== "string" || !claims.jti) return invalid("no jti");
    const userId = claims.sub;
    const jti = claims.jti;

    if (allow) {
      let allowed: boolean;
      try {
        allowed = allowSet
          ? allowSet.has(userId)
          : await (allow as (id: string) => boolean | Promise<boolean>)(userId);
      } catch {
        allowed = false;
      }
      if (!allowed) {
        return { ok: false, reason: "not_allowed", detail: "user is not allowed" };
      }
    }

    let first: boolean;
    try {
      first = await replayStore.claim(jti, expiresAt + toleranceMs);
    } catch (err) {
      return invalid(`replay store failed: ${(err as Error).message}`);
    }
    if (!first) return invalid("jti already used");

    return { ok: true, userId, jti, expiresAt };
  }

  return { verify };
}
