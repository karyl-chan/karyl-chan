/**
 * 集中式環境變數讀取與 validation。
 *
 * 所有 env 在此處讀取一次，型別安全地暴露為凍結物件。
 * 其他模組透過 `import { config } from "../config.js"` 取用，
 * 不再直接讀 process.env。
 *
 * PR-5.1: the security-relevant secrets (BOT_TOKEN, ENCRYPTION_KEY) are
 * sourced through the SecretProvider so an external backend (k8s Secret /
 * Vault Agent files, `SECRET_PROVIDER=file`) can supply them. The default
 * (`SECRET_PROVIDER` unset) is the in-process env provider, i.e. exactly
 * the same `process.env` read as before. config.ts builds the provider
 * directly via `selectSecretProvider` rather than the adapter registry to
 * avoid a load-time cycle (registry statically imports the Redis adapters,
 * which import this config module).
 */

import { selectSecretProvider } from "./adapters/secret-provider.js";
import { FileSecretProvider } from "./adapters/file-secret-provider.js";
import {
  parseAllowlistEntries,
  type AllowlistEntry,
} from "./utils/webhook-allowlist.js";

// Provider used at config load to source the boot-time secrets. Selected
// from SECRET_PROVIDER; defaults to the in-process env provider.
const bootSecrets = selectSecretProvider(() => new FileSecretProvider());

export interface AppConfig {
  env: "production" | "development" | "test";
  bot: {
    token: string;
    /** Primary owner id for backward compatibility (ownerIds[0] ?? null). */
    ownerId: string | null;
    /** All owner-equivalent user ids. Sourced from BOT_OWNER_IDS (comma-separated),
     * or falls back to BOT_OWNER_ID (single). Empty array means no owner configured. */
    ownerIds: string[];
    /** When true, GuildMessageTyping and DirectMessageTyping intents are registered. */
    enableTyping: boolean;
    /** discord.js sharding. `shardId` is THIS process's shard
     *  (0-indexed); `totalShards` is the full deployment shard count.
     *  Default 0/1 = single-shard. */
    shardId: number;
    totalShards: number;
  };
  shard: {
    /**
     * Cross-shard forward targets (PR-3.3). Map of shardId → base URL of
     * that shard's bot HTTP server. Parsed from `SHARD_URLS` as a
     * comma-separated list of `shardId=baseUrl` pairs (e.g.
     * `0=http://bot-0:3000,1=http://bot-1:3000`). Empty (the
     * single-shard default) → no forwarding; a mis-shard op falls through
     * to the existing "guild not found" path, unchanged.
     */
    urls: Record<number, string>;
    /**
     * Shared HMAC secret for the inter-shard internal channel. Reuses the
     * same signing scheme as the bot↔voice channel. Null → forwarding is
     * disabled even if SHARD_URLS is set (misconfig guard).
     */
    hmacSecret: string | null;
  };
  web: {
    port: number;
    host: string;
    baseUrl: string | null;
    sslCertPath: string | null;
    sslKeyPath: string | null;
    sslCaPath: string | null;
    trustedProxy: boolean;
    trustedProxyCidrs: string[];
    trustCloudflare: boolean;
    /** Global Fastify bodyLimit (bytes). Applies to all non-multipart routes. */
    bodyLimitBytes: number;
    /** Per-field size cap for multipart uploads (bytes). */
    multipartFieldSizeBytes: number;
    /** Maximum number of non-file fields allowed in a multipart request. */
    multipartFieldsLimit: number;
  };
  db: {
    sqlitePath: string | null;
    /** Separate SQLite file for bot_events. Null = default path next
     *  to the main DB. */
    botEventsSqlitePath: string | null;
  };
  crypto: {
    encryptionKey: string | null;
  };
  jwt: {
    loginLinkTtlMs: number;
    accessTtlMs: number;
    refreshTtlMs: number;
    sseTicketTtlMs: number;
    cleanupIntervalMs: number;
  };
  plugin: {
    tokenTtlMs: number;
    heartbeatTimeoutMs: number;
    reaperIntervalMs: number;
    dispatchTimeoutMs: number;
    commandDispatchTimeoutMs: number;
    autocompleteTimeoutMs: number;
    kvValueMaxBytes: number;
    dmRatePerSec: number;
    dmWindowMs: number;
    /** When true, a plugin's declared rpc_methods_used are granted on
     *  registration with no admin approval step (self-host / dev
     *  default). When false, newly-requested scopes stay pending until
     *  an admin approves them; the token carries only approved scopes. */
    autoApproveScopes: boolean;
  };
  behavior: {
    profileCacheTtlMs: number;
    /**
     * WEBHOOK_PRIVATE_ALLOWLIST — LAN targets (hostname, IP or CIDR)
     * behavior webhooks may call. Private addresses outside it are
     * refused; loopback / metadata can never be listed. See
     * utils/host-policy.ts `resolveWebhookTarget`.
     */
    webhookPrivateAllowlist: string[];
    /**
     * Direct messages to other users (#157): how many one behavior may
     * send a minute (every attempt counts, allowed or not), and how many
     * one recipient may get from one behavior per `dmPerRecipientWindowMs`.
     */
    dmPerMinute: number;
    dmPerRecipient: number;
    dmPerRecipientWindowMs: number;
  };
  admin: {
    profileCacheTtlMs: number;
    sessionCacheTtlMs: number;
  };
  rcon: {
    maxRetryAttempts: number;
    maxQueueSize: number;
    connectionTimeoutMs: number;
    cleanupIntervalMs: number;
    maxConnections: number;
  };
  botEvents: {
    dedupWindowMs: number;
    dedupMaxKeys: number;
  };
  dm: {
    maxFetchCount: number;
    maxAttachmentBytes: number;
    sseMaxListeners: number;
    sseReplayBufferSize: number;
  };
  logging: {
    /** Pino log level. Defaults to "info" in production, "debug" otherwise. */
    level: string;
  };
  provision: {
    /**
     * PROVISION_API_ENABLED — the machine setup channel (ADR 0005): when
     * false (the default) /api/provision/* and /api/machine-tokens answer
     * 404 and the admin page is hidden.
     */
    apiEnabled: boolean;
    /**
     * PROVISION_API_ALLOWED_CIDRS — IPs / CIDRs a machine token may call
     * /api/provision/* from, matched against `request.ip`. Empty = any.
     */
    allowedCidrs: string[];
  };
  voice: {
    /** Override the resolved ffmpeg path. Empty/unset → resolve from PATH. */
    ffmpegPath: string | null;
    /**
     * Base URL of the standalone voice service (PR-2.3 full split). Empty/unset
     * (the single-machine default) → voice runs in-process, unchanged.
     */
    serviceUrl: string | null;
    /** Shared HMAC secret for the bot↔voice-service internal channel. */
    hmacSecret: string | null;
  };
}

function parseIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = parseInt(raw.trim(), 10);
  if (isNaN(parsed)) {
    throw new Error(`Config error: ${name} must be an integer (got "${raw}")`);
  }
  return parsed;
}

function strEnv(name: string): string | null {
  const v = process.env[name]?.trim();
  return v && v.length > 0 ? v : null;
}

function parseBoolEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  return raw.trim() === "true";
}

function parseCidrListEnv(name: string): string[] {
  const raw = process.env[name];
  if (!raw || raw.trim() === "") return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Parse `SHARD_URLS` (PR-3.3) — a comma-separated list of
 * `shardId=baseUrl` pairs into a `{ [shardId]: baseUrl }` map. Trailing
 * slashes on the url are stripped. Malformed entries (missing `=`,
 * non-integer id, non-http(s) url) throw at boot so a typo in a
 * multi-shard deployment fails fast rather than silently dropping a
 * forward target. Empty/unset → `{}` (single-shard default).
 *
 * Exported for unit testing the parse contract in isolation.
 */
export function parseShardUrls(raw: string | undefined): Record<number, string> {
  if (!raw || raw.trim() === "") return {};
  const out: Record<number, string> = {};
  for (const part of raw.split(",")) {
    const entry = part.trim();
    if (entry.length === 0) continue;
    const eq = entry.indexOf("=");
    if (eq === -1) {
      throw new Error(
        `Config error: SHARD_URLS entry "${entry}" must be "shardId=baseUrl"`,
      );
    }
    const idStr = entry.slice(0, eq).trim();
    const url = entry.slice(eq + 1).trim().replace(/\/+$/, "");
    const id = parseInt(idStr, 10);
    if (isNaN(id) || id < 0 || String(id) !== idStr) {
      throw new Error(
        `Config error: SHARD_URLS shardId "${idStr}" must be a non-negative integer`,
      );
    }
    if (!/^https?:\/\//.test(url)) {
      throw new Error(
        `Config error: SHARD_URLS url for shard ${id} must be http(s) (got "${url}")`,
      );
    }
    out[id] = url;
  }
  return out;
}

// Rough structural check: "host/prefixlen". Full IP validity is left
// to proxy-addr at runtime; this catches obvious typos at boot time.
// Exported so tests can assert the boot-time fail-fast contract without
// needing to re-import the whole config module.
export function isValidCidrSyntax(cidr: string): boolean {
  const slash = cidr.lastIndexOf("/");
  if (slash === -1) return false;
  const prefix = parseInt(cidr.slice(slash + 1), 10);
  return !isNaN(prefix) && prefix >= 0 && prefix <= 128;
}

function loadConfig(): AppConfig {
  const rawEnv = (process.env.NODE_ENV ?? "development").trim();
  const env =
    rawEnv === "production"
      ? "production"
      : rawEnv === "test"
        ? "test"
        : "development";

  const botToken = bootSecrets.getSecret("BOT_TOKEN");
  // In test environments BOT_TOKEN is intentionally not set (tests mock
  // the bot client or only test HTTP / DB layers). Only enforce in
  // non-test environments so the config module can be imported by tests.
  if (!botToken && env !== "test") {
    throw new Error("Config error: BOT_TOKEN is required");
  }

  // BOT_OWNER_IDS takes precedence over BOT_OWNER_ID when both are set.
  const ownerIdsRaw = strEnv("BOT_OWNER_IDS");
  const ownerIds: string[] = ownerIdsRaw
    ? ownerIdsRaw
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
    : strEnv("BOT_OWNER_ID")
      ? [strEnv("BOT_OWNER_ID") as string]
      : [];

  const cfg: AppConfig = {
    env,
    bot: {
      token: botToken ?? "",
      ownerIds,
      ownerId: ownerIds[0] ?? null,
      enableTyping: parseBoolEnv("BOT_ENABLE_TYPING", false),
      shardId: Math.max(0, parseIntEnv("SHARD_ID", 0)),
      totalShards: Math.max(1, parseIntEnv("TOTAL_SHARDS", 1)),
    },
    shard: {
      urls: parseShardUrls(process.env.SHARD_URLS),
      hmacSecret: strEnv("SHARD_HMAC_SECRET"),
    },
    web: {
      port: parseIntEnv("WEB_PORT", 3000),
      host: strEnv("WEB_HOST") ?? "0.0.0.0",
      baseUrl: strEnv("WEB_BASE_URL"),
      sslCertPath: strEnv("SSL_CERT_PATH"),
      sslKeyPath: strEnv("SSL_KEY_PATH"),
      sslCaPath: strEnv("SSL_CA_PATH"),
      trustedProxy: parseBoolEnv("TRUSTED_PROXY", false),
      trustedProxyCidrs: parseCidrListEnv("TRUSTED_PROXY_CIDRS"),
      trustCloudflare: parseBoolEnv("TRUST_CLOUDFLARE", false),
      bodyLimitBytes: parseIntEnv("WEB_BODY_LIMIT_BYTES", 30 * 1024 * 1024),
      multipartFieldSizeBytes: parseIntEnv(
        "WEB_MULTIPART_FIELD_SIZE_BYTES",
        1 * 1024 * 1024,
      ),
      multipartFieldsLimit: parseIntEnv("WEB_MULTIPART_FIELDS_LIMIT", 50),
    },
    db: {
      sqlitePath: strEnv("SQLITE_DB_PATH"),
      botEventsSqlitePath: strEnv("BOT_EVENTS_SQLITE_DB_PATH"),
    },
    crypto: {
      encryptionKey: bootSecrets.getSecret("ENCRYPTION_KEY"),
    },
    jwt: {
      loginLinkTtlMs: parseIntEnv("JWT_LOGIN_LINK_TTL_MS", 5 * 60 * 1000),
      accessTtlMs: parseIntEnv("JWT_ACCESS_TTL_MS", 15 * 60 * 1000),
      refreshTtlMs: parseIntEnv("JWT_REFRESH_TTL_MS", 7 * 24 * 60 * 60 * 1000),
      sseTicketTtlMs: parseIntEnv("JWT_SSE_TICKET_TTL_MS", 60 * 1000),
      cleanupIntervalMs: parseIntEnv("JWT_CLEANUP_INTERVAL_MS", 60 * 1000),
    },
    plugin: {
      tokenTtlMs: parseIntEnv("PLUGIN_TOKEN_TTL_MS", 60 * 60 * 1000),
      heartbeatTimeoutMs: parseIntEnv("PLUGIN_HEARTBEAT_TIMEOUT_MS", 75_000),
      reaperIntervalMs: parseIntEnv("PLUGIN_REAPER_INTERVAL_MS", 30_000),
      dispatchTimeoutMs: parseIntEnv("PLUGIN_DISPATCH_TIMEOUT_MS", 5_000),
      commandDispatchTimeoutMs: parseIntEnv(
        "PLUGIN_COMMAND_DISPATCH_TIMEOUT_MS",
        5_000,
      ),
      autocompleteTimeoutMs: parseIntEnv(
        "PLUGIN_AUTOCOMPLETE_TIMEOUT_MS",
        1_500,
      ),
      kvValueMaxBytes: parseIntEnv("PLUGIN_KV_VALUE_MAX_BYTES", 64 * 1024),
      dmRatePerSec: parseIntEnv("PLUGIN_DM_PER_SEC", 30),
      dmWindowMs: parseIntEnv("PLUGIN_DM_WINDOW_MS", 1000),
      autoApproveScopes: parseBoolEnv("PLUGIN_AUTO_APPROVE", true),
    },
    behavior: {
      profileCacheTtlMs: parseIntEnv(
        "BEHAVIOR_PROFILE_CACHE_TTL_MS",
        5 * 60 * 1000,
      ),
      webhookPrivateAllowlist: parseCidrListEnv("WEBHOOK_PRIVATE_ALLOWLIST"),
      dmPerMinute: parseIntEnv("BEHAVIOR_DM_PER_MINUTE", 10),
      dmPerRecipient: parseIntEnv("BEHAVIOR_DM_PER_RECIPIENT", 3),
      dmPerRecipientWindowMs: parseIntEnv("BEHAVIOR_DM_PER_RECIPIENT_WINDOW_MS", 10 * 60 * 1000),
    },
    admin: {
      profileCacheTtlMs: parseIntEnv(
        "ADMIN_PROFILE_CACHE_TTL_MS",
        5 * 60 * 1000,
      ),
      sessionCacheTtlMs: parseIntEnv("ADMIN_SESSION_CACHE_TTL_MS", 30_000),
    },
    rcon: {
      maxRetryAttempts: parseIntEnv("RCON_MAX_RETRY_ATTEMPTS", 3),
      maxQueueSize: parseIntEnv("RCON_MAX_QUEUE_SIZE", 100),
      connectionTimeoutMs: parseIntEnv(
        "RCON_CONNECTION_TIMEOUT_MS",
        30 * 60 * 1000,
      ),
      cleanupIntervalMs: parseIntEnv("RCON_CLEANUP_INTERVAL_MS", 5 * 60 * 1000),
      maxConnections: parseIntEnv("RCON_MAX_CONNECTIONS", 50),
    },
    botEvents: {
      dedupWindowMs: parseIntEnv("BOT_EVENTS_DEDUP_WINDOW_MS", 60_000),
      dedupMaxKeys: parseIntEnv("BOT_EVENTS_DEDUP_MAX_KEYS", 1_000),
    },
    dm: {
      maxFetchCount: parseIntEnv("DM_MAX_FETCH_COUNT", 500),
      maxAttachmentBytes: parseIntEnv("DM_MAX_ATTACHMENT_BYTES", 1_000_000),
      sseMaxListeners: parseIntEnv("SSE_MAX_LISTENERS", 200),
      // How many recent durable DM events to retain for SSE reconnect replay.
      // A client that reconnects within this many events of its last-seen id
      // recovers the gap exactly; a larger gap (or a server restart) triggers a
      // full client resync instead.
      sseReplayBufferSize: parseIntEnv("DM_SSE_REPLAY_BUFFER_SIZE", 512),
    },
    logging: {
      level: strEnv("LOG_LEVEL") ?? (env === "production" ? "info" : "debug"),
    },
    provision: {
      apiEnabled: parseBoolEnv("PROVISION_API_ENABLED", false),
      allowedCidrs: parseCidrListEnv("PROVISION_API_ALLOWED_CIDRS"),
    },
    voice: {
      ffmpegPath: strEnv("FFMPEG_PATH"),
      serviceUrl: strEnv("VOICE_SERVICE_URL"),
      hmacSecret: bootSecrets.getSecret("VOICE_HMAC_SECRET"),
    },
  };

  // Fail-fast: SHARD_ID must be inside the [0, TOTAL_SHARDS) range that
  // Discord's gateway expects. Misconfigurations like SHARD_ID=5
  // TOTAL_SHARDS=2 connect fine but receive zero guild events
  // ((guild_id >> 22) % totalShards is always < totalShards), so the
  // shard sits silently in a black hole.
  if (cfg.bot.shardId >= cfg.bot.totalShards) {
    throw new Error(
      `Config error: SHARD_ID (${cfg.bot.shardId}) must be < TOTAL_SHARDS (${cfg.bot.totalShards}); ` +
        `Discord routes guilds via (guild_id >> 22) % TOTAL_SHARDS, so a higher SHARD_ID receives no events.`,
    );
  }

  // Fail-fast: PLUGIN_DM_PER_SEC=0 makes every request 429; PLUGIN_DM_WINDOW_MS=0
  // makes the bucket always-empty and silently disables the limiter. Reject both
  // at boot so a misconfigured deployment can't quietly lose the SSRF / DM-spam
  // protection.
  for (const [env, value] of [
    ["BEHAVIOR_DM_PER_MINUTE", cfg.behavior.dmPerMinute],
    ["BEHAVIOR_DM_PER_RECIPIENT", cfg.behavior.dmPerRecipient],
    ["BEHAVIOR_DM_PER_RECIPIENT_WINDOW_MS", cfg.behavior.dmPerRecipientWindowMs],
  ] as const) {
    if (value < 1) throw new Error(`Config error: ${env} must be >= 1 (got ${value})`);
  }
  if (cfg.plugin.dmRatePerSec < 1) {
    throw new Error(
      `Config error: PLUGIN_DM_PER_SEC must be >= 1 (got ${cfg.plugin.dmRatePerSec})`,
    );
  }
  if (cfg.plugin.dmWindowMs < 1) {
    throw new Error(
      `Config error: PLUGIN_DM_WINDOW_MS must be >= 1 (got ${cfg.plugin.dmWindowMs})`,
    );
  }

  // Fail-fast: validate CIDR syntax when TRUSTED_PROXY is enabled.
  if (cfg.web.trustedProxy) {
    for (const cidr of cfg.web.trustedProxyCidrs) {
      if (!isValidCidrSyntax(cidr)) {
        throw new Error(
          `Config error: TRUSTED_PROXY_CIDRS contains invalid CIDR "${cidr}"`,
        );
      }
    }
  }

  // production 額外強制檢查（對齊既有 main.ts / server.ts 的安全要求）
  if (env === "production") {
    if (cfg.bot.ownerIds.length === 0) {
      throw new Error(
        "Config error: BOT_OWNER_IDS (or BOT_OWNER_ID) must be set in production — refusing to start an unauthenticated admin API",
      );
    }
    if (!cfg.crypto.encryptionKey) {
      throw new Error("Config error: ENCRYPTION_KEY must be set in production");
    }
  }

  return Object.freeze(cfg) as AppConfig;
}

export const config: AppConfig = loadConfig();

/**
 * WEBHOOK_PRIVATE_ALLOWLIST parsed once at boot — callers of the webhook
 * policy pass this (`config.behavior.webhookPrivateAllowlist` keeps the
 * raw entries for the system-settings page). Fail-fast: a malformed
 * entry throws "Config error: WEBHOOK_PRIVATE_ALLOWLIST …" at import
 * instead of silently allowing nothing.
 */
export const webhookAllowlist: readonly AllowlistEntry[] = Object.freeze(
  parseAllowlistEntries(config.behavior.webhookPrivateAllowlist, {
    name: "WEBHOOK_PRIVATE_ALLOWLIST",
  }),
);

/**
 * PROVISION_API_ALLOWED_CIDRS parsed once at boot (IPs and CIDRs only —
 * it is matched against the client's address, nothing is resolved).
 * Fail-fast like webhookAllowlist. Empty = no address restriction.
 */
export const provisionAllowedCidrs: readonly AllowlistEntry[] = Object.freeze(
  parseAllowlistEntries(config.provision.allowedCidrs, {
    name: "PROVISION_API_ALLOWED_CIDRS",
    allowHostnames: false,
  }),
);

/**
 * Compute the Fastify trustProxy value from the web config section and the
 * provided Cloudflare CIDR lists.
 *
 * Exported as a pure function so it can be unit-tested independently of
 * the config singleton and the Fastify server.
 *
 * Returns:
 *   false         — when trustedProxy is disabled (default)
 *   string[]      — the combined CIDR list when trustedProxy is enabled
 *
 * Throws if trustedProxy=true but the resulting CIDR list is empty.
 */
export function resolveTrustProxy(
  webCfg: AppConfig["web"],
  cloudflareCidrsV4: string[],
  cloudflareCidrsV6: string[],
): false | string[] {
  if (!webCfg.trustedProxy) return false;
  const cidrs = [
    ...webCfg.trustedProxyCidrs,
    ...(webCfg.trustCloudflare
      ? [...cloudflareCidrsV4, ...cloudflareCidrsV6]
      : []),
  ];
  if (cidrs.length === 0) {
    throw new Error(
      "Config error: TRUSTED_PROXY=true but TRUSTED_PROXY_CIDRS and TRUST_CLOUDFLARE are both empty — no trusted proxy defined",
    );
  }
  return cidrs;
}
