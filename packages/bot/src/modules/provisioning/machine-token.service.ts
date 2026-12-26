/**
 * Machine tokens (ADR 0005): the identity an agent or CI uses on the
 * machine setup channel, `/api/provision/*`. Issued by the owner on the
 * admin page; the auth hook (web-core/server.ts) resolves a presented
 * `Bearer kcm_…` through `verifyMachineToken` and sets
 * `request.machinePrincipal` — never `authUserId` / `authCapabilities`, so
 * a machine token can't pass requireCapability or requireOwner.
 *
 * Only the sha256 of a token is stored; the plaintext is returned once, at
 * creation. Revoking keeps the row (the list and the audit still show it).
 */

import { randomBytes } from "crypto";
import { hashToken } from "../../utils/crypto.js";
import { MachineToken, type MachineTokenModel } from "./models/machine-token.model.js";

/** What a machine token may do on /api/provision/*. */
export const MACHINE_TOKEN_SCOPES = [
  "provision.read",
  "provision.write",
  "provision.delete",
] as const;
export type MachineTokenScope = (typeof MACHINE_TOKEN_SCOPES)[number];

/** Plaintext prefix, so secret scanners can recognise a leaked token. */
export const MACHINE_TOKEN_PREFIX = "kcm_";
/** How many plaintext characters the list shows (the `kcm_` included). */
export const DISPLAY_PREFIX_LENGTH = 8;

export const DEFAULT_EXPIRES_IN_DAYS = 90;
export const MAX_EXPIRES_IN_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;
/** lastUsedAt / lastUsedIp are written at most this often per token. */
export const LAST_USED_WRITE_INTERVAL_MS = 60_000;

/** `agent-local`, `ci-<key>`: a short label, letters, digits, `.`, `_`, `-`. */
export const MACHINE_TOKEN_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** An allowed key: a plugin / service key, or `*` for every key. */
export const ALLOWED_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_ALLOWED_KEYS = 50;

/** What the auth hook stamps on a request a valid machine token made. */
export interface MachinePrincipal {
  tokenId: number;
  name: string;
  scopes: MachineTokenScope[];
  allowedKeys: string[];
}

export type MachineTokenStatus = "active" | "expired" | "revoked";

/** A token as the admin page sees it: never the hash, never the plaintext. */
export interface MachineTokenView {
  id: number;
  name: string;
  displayPrefix: string;
  scopes: MachineTokenScope[];
  allowedKeys: string[];
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  revokedAt: string | null;
  status: MachineTokenStatus;
}

export interface MachineTokenInput {
  name: string;
  scopes: MachineTokenScope[];
  allowedKeys: string[];
  expiresInDays: number;
}

export class MachineTokenInputError extends Error {
  constructor(
    message: string,
    readonly field: keyof MachineTokenInput | null = null,
  ) {
    super(message);
  }
}

/** A fresh plaintext token: `kcm_` + 32 random bytes, base64url. */
export function generateMachineToken(): string {
  return MACHINE_TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

function parseJsonArray(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

function statusOf(
  revokedAt: Date | null,
  expiresAt: Date,
  now: number,
): MachineTokenStatus {
  if (revokedAt) return "revoked";
  return expiresAt.getTime() <= now ? "expired" : "active";
}

export function viewOfMachineToken(
  model: MachineTokenModel,
  now: number = Date.now(),
): MachineTokenView {
  const value = <T>(k: string): T => model.getDataValue(k) as T;
  const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
  const expiresAt = new Date(value<Date>("expiresAt"));
  const revokedAt = value<Date | null>("revokedAt");
  return {
    id: value<number>("id"),
    name: value<string>("name"),
    displayPrefix: value<string>("displayPrefix"),
    scopes: parseJsonArray(value("scopes")) as MachineTokenScope[],
    allowedKeys: parseJsonArray(value("allowedKeys")),
    createdBy: value<string>("createdBy"),
    createdAt: iso(value<Date>("createdAt"))!,
    expiresAt: expiresAt.toISOString(),
    lastUsedAt: iso(value<Date | null>("lastUsedAt")),
    lastUsedIp: value<string | null>("lastUsedIp"),
    revokedAt: iso(revokedAt),
    status: statusOf(revokedAt ? new Date(revokedAt) : null, expiresAt, now),
  };
}

/**
 * Check a create request's body and normalise it: scopes de-duplicated in
 * their canonical order, `*` standing alone when listed, the expiry
 * defaulted to 90 days. Throws MachineTokenInputError naming the field.
 */
export function parseMachineTokenInput(body: unknown): MachineTokenInput {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new MachineTokenInputError("body must be an object");
  }
  const b = body as Record<string, unknown>;

  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!MACHINE_TOKEN_NAME_PATTERN.test(name)) {
    throw new MachineTokenInputError(
      "name: 1–64 letters, digits, '.', '_' or '-', starting with a letter or digit",
      "name",
    );
  }

  if (!Array.isArray(b.scopes) || b.scopes.length === 0) {
    throw new MachineTokenInputError("scopes: a non-empty list", "scopes");
  }
  for (const s of b.scopes) {
    if (!(MACHINE_TOKEN_SCOPES as readonly unknown[]).includes(s)) {
      throw new MachineTokenInputError(
        `scopes: unknown scope ${JSON.stringify(s)} (one of ${MACHINE_TOKEN_SCOPES.join(", ")})`,
        "scopes",
      );
    }
  }
  const scopes = MACHINE_TOKEN_SCOPES.filter((s) =>
    (b.scopes as unknown[]).includes(s),
  );

  if (
    !Array.isArray(b.allowedKeys) ||
    b.allowedKeys.length === 0 ||
    b.allowedKeys.length > MAX_ALLOWED_KEYS
  ) {
    throw new MachineTokenInputError(
      `allowedKeys: 1–${MAX_ALLOWED_KEYS} keys, or ["*"]`,
      "allowedKeys",
    );
  }
  const keys: string[] = [];
  for (const raw of b.allowedKeys) {
    const k = typeof raw === "string" ? raw.trim() : "";
    if (k !== "*" && !ALLOWED_KEY_PATTERN.test(k)) {
      throw new MachineTokenInputError(
        `allowedKeys: ${JSON.stringify(raw)} is not a key (lower-case letters, digits, '-') or "*"`,
        "allowedKeys",
      );
    }
    if (!keys.includes(k)) keys.push(k);
  }
  const allowedKeys = keys.includes("*") ? ["*"] : keys;

  let expiresInDays = DEFAULT_EXPIRES_IN_DAYS;
  if (b.expiresInDays !== undefined && b.expiresInDays !== null) {
    const d = b.expiresInDays;
    if (
      typeof d !== "number" ||
      !Number.isInteger(d) ||
      d < 1 ||
      d > MAX_EXPIRES_IN_DAYS
    ) {
      throw new MachineTokenInputError(
        `expiresInDays: a whole number of days, 1–${MAX_EXPIRES_IN_DAYS}`,
        "expiresInDays",
      );
    }
    expiresInDays = d;
  }

  return { name, scopes, allowedKeys, expiresInDays };
}

export async function listMachineTokens(
  now: number = Date.now(),
): Promise<MachineTokenView[]> {
  const rows = await MachineToken.findAll({ order: [["id", "DESC"]] });
  return rows.map((r) => viewOfMachineToken(r, now));
}

/** Issue a token. The plaintext is in the result and nowhere else. */
export async function createMachineToken(
  input: MachineTokenInput,
  createdBy: string,
  now: number = Date.now(),
): Promise<{ token: MachineTokenView; plaintext: string }> {
  const plaintext = generateMachineToken();
  const row = await MachineToken.create({
    name: input.name,
    tokenHash: hashToken(plaintext),
    displayPrefix: plaintext.slice(0, DISPLAY_PREFIX_LENGTH),
    scopes: JSON.stringify(input.scopes),
    allowedKeys: JSON.stringify(input.allowedKeys),
    createdBy,
    createdAt: new Date(now),
    expiresAt: new Date(now + input.expiresInDays * DAY_MS),
    lastUsedAt: null,
    lastUsedIp: null,
    revokedAt: null,
  });
  return { token: viewOfMachineToken(row, now), plaintext };
}

/**
 * Revoke a token (the row stays). Returns null when there is no such
 * token; revoking one already revoked keeps its first revocation time.
 */
export async function revokeMachineToken(
  id: number,
  now: number = Date.now(),
): Promise<{ token: MachineTokenView; changed: boolean } | null> {
  const row = await MachineToken.findByPk(id);
  if (!row) return null;
  if (row.getDataValue("revokedAt")) {
    return { token: viewOfMachineToken(row, now), changed: false };
  }
  await row.update({ revokedAt: new Date(now) });
  return { token: viewOfMachineToken(row, now), changed: true };
}

// lastUsed writes this process already made — a burst of concurrent
// requests all read the same stale lastUsedAt, so the row alone can't
// hold the once-a-minute line.
const lastUsedWrites = new Map<number, number>();

/**
 * Resolve a presented bearer. Null unless it is a `kcm_` token that
 * exists, is not revoked and has not expired. On success the token's
 * lastUsedAt / lastUsedIp are written, at most once a minute.
 */
export async function verifyMachineToken(
  presented: string,
  ip: string | null,
  now: number = Date.now(),
): Promise<MachinePrincipal | null> {
  if (!presented.startsWith(MACHINE_TOKEN_PREFIX)) return null;
  const row = await MachineToken.findOne({
    where: { tokenHash: hashToken(presented) },
  });
  if (!row) return null;
  const view = viewOfMachineToken(row, now);
  if (view.status !== "active") return null;

  const lastRow = row.getDataValue("lastUsedAt") as Date | null;
  const lastWrite = Math.max(
    lastRow ? new Date(lastRow).getTime() : 0,
    lastUsedWrites.get(view.id) ?? 0,
  );
  if (now - lastWrite >= LAST_USED_WRITE_INTERVAL_MS) {
    lastUsedWrites.set(view.id, now);
    // Bookkeeping only: a failed write must not fail the request.
    await row
      .update({ lastUsedAt: new Date(now), lastUsedIp: ip })
      .catch(() => undefined);
  }

  return {
    tokenId: view.id,
    name: view.name,
    scopes: view.scopes,
    allowedKeys: view.allowedKeys,
  };
}

/** Tests only: forget the in-process lastUsed write times. */
export function __resetMachineTokenUsageForTests(): void {
  lastUsedWrites.clear();
}
