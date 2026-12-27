import { resolve } from "node:path";

// Everything this service reads from the environment, in one place. The
// SDK itself reads PORT / HOST / BOT_URL / PLUGIN_URL /
// KARYL_PLUGIN_SETUP_SECRET (see the SDK's docs/service-contract.md).

/** Discord ids from a comma-separated list; anything else is dropped. */
export function parseDiscordIds(raw: string | undefined): string[] {
  return [
    ...new Set(
      (raw ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter((id) => /^\d{1,20}$/.test(id)),
    ),
  ];
}

export const config = {
  /** The key in karyl-service.json: also the login audience and /plugin/<key>/. */
  key: "__PLUGIN_KEY__",
  /** Where the service keeps its state (a volume in Docker). */
  dataDir: resolve(process.env.DATA_DIR ?? "data"),
  /** The first admins: decided by the environment, never by "who logged in first". */
  adminIds: parseDiscordIds(process.env.KARYL_ADMIN_DISCORD_IDS),
  /** The bot's public base URL (its WEB_BASE_URL). Unset: login answers 503. */
  issuer: process.env.KARYL_ISSUER,
  /** The login audience: equals the key. */
  audience: process.env.KARYL_AUDIENCE || "__PLUGIN_KEY__",
  /** Optional: where to fetch the bot's keys when the issuer URL is not reachable from here. */
  jwksUrl: process.env.KARYL_JWKS_URL || undefined,
  /** Signs this service's own session tokens. Unset: login answers 503. */
  sessionSecret: process.env.SESSION_SECRET || undefined,
};
