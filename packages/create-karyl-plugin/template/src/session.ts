import { createHmac, timingSafeEqual } from "node:crypto";

// This service's own session token: `<payload>.<HMAC-SHA256>`, signed with
// SESSION_SECRET. The browser keeps it and sends it back as
// `Authorization: Bearer <token>`.
//
// Why not a cookie: the login lands under /plugin/<key>/, and the bot's
// plugin proxy forwards cookies only for a plugin with a Cookie Session —
// one whose manifest declares `cookieSession: true` AND an admin has
// granted it on the plugin's Security tab. A Bearer token works without
// that grant, so it is the default here. To use cookies instead, see the
// SDK README's "Cookie Session" (you then handle CSRF yourself).

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface Session {
  /** Discord user id. */
  userId: string;
  /** Expiry, epoch ms. */
  exp: number;
}

function mac(secret: string, payload: string): Buffer {
  return createHmac("sha256", secret).update(payload).digest();
}

export function signSession(
  secret: string,
  userId: string,
  now = Date.now(),
): string {
  const payload = Buffer.from(
    JSON.stringify({ userId, exp: now + SESSION_TTL_MS } satisfies Session),
  ).toString("base64url");
  return `${payload}.${mac(secret, payload).toString("base64url")}`;
}

export function verifySession(
  secret: string,
  token: string,
  now = Date.now(),
): Session | null {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = mac(secret, payload);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  try {
    const session = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Session;
    if (typeof session.userId !== "string" || typeof session.exp !== "number") {
      return null;
    }
    return session.exp > now ? session : null;
  } catch {
    return null;
  }
}

/** The session from an `Authorization: Bearer …` header, or null. */
export function sessionFromHeader(
  secret: string | undefined,
  header: string | undefined,
): Session | null {
  if (!secret || !header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match ? verifySession(secret, match[1]) : null;
}
