import { authedFetch, jsonOrThrow } from "./client";

// Mirrors packages/bot/src/modules/provisioning/machine-token-routes.ts
// (ADR 0005): the owner's machine tokens, the identity an agent or CI uses
// on /api/provision/*. The plaintext comes back once, from create.

export const MACHINE_TOKEN_SCOPES = ["provision.read", "provision.write", "provision.delete"] as const;
export type MachineTokenScope = (typeof MACHINE_TOKEN_SCOPES)[number];

export type MachineTokenStatus = "active" | "expired" | "revoked";

export interface MachineTokenView {
  id: number;
  name: string;
  /** The plaintext's first 8 characters (`kcm_` included), to tell tokens apart. */
  displayPrefix: string;
  scopes: MachineTokenScope[];
  /** Keys it may manage: exact names, or `*` for every key. */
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
  /** 1–365; the server defaults to 90. */
  expiresInDays: number;
}

/** As the server checks them (machine-token.service.ts). */
export const MACHINE_TOKEN_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const ALLOWED_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const DEFAULT_EXPIRES_IN_DAYS = 90;
export const MAX_EXPIRES_IN_DAYS = 365;

export async function listMachineTokens(): Promise<MachineTokenView[]> {
  const { tokens } = await jsonOrThrow<{ tokens: MachineTokenView[] }>(await authedFetch("/api/machine-tokens"));
  return tokens;
}

export async function createMachineToken(
  input: MachineTokenInput,
): Promise<{ token: MachineTokenView; plaintext: string }> {
  return jsonOrThrow(
    await authedFetch("/api/machine-tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}

export async function revokeMachineToken(id: number): Promise<MachineTokenView> {
  const { token } = await jsonOrThrow<{ token: MachineTokenView }>(
    await authedFetch(`/api/machine-tokens/${id}`, { method: "DELETE" }),
  );
  return token;
}
