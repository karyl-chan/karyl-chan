import { ApiError, authedFetch, jsonOrThrow } from "./client";

/**
 * Plugin admin API client. Mirrors the bot-side route shapes in
 * src/modules/plugin-system/plugin-routes.ts. The plugin manifest passes through as an
 * opaque object — the page renders fields it knows about and shows
 * the rest as a folded JSON blob.
 */

export type PluginStatus = "active" | "inactive";

/**
 * The plugin manifest as it arrives from the bot — the authoritative wire
 * shape, owned by `@karyl-chan/plugin-wire` and re-exported here so the
 * admin views keep importing it from `../api/plugins`. This replaced a
 * hand-maintained loose copy that had drifted (snake_case `storage`
 * fields that never matched the wire, a wrongly-required `schema_version`,
 * and a top-level `commands` field the wire never sends).
 */
export type { PluginManifest } from "@karyl-chan/plugin-wire";
import type { PluginManifest } from "@karyl-chan/plugin-wire";

/** 軌三 plugin_command DB 行（詳情頁專用） */
export interface PluginCommandRecord {
  id: number;
  name: string;
  featureKey: string | null;
  adminEnabled: boolean;
  manifestJson: string;
}

/** Workpack C: plugin health snapshot returned by the bot. */
export interface PluginHealthEntry {
  status: "healthy" | "degraded" | "unhealthy";
  message?: string;
  checks?: Array<{
    name: string;
    status: "healthy" | "degraded" | "unhealthy";
    message?: string;
  }>;
  checkedAt: number;
  receivedAt: number;
  fromError?: boolean;
}

/** Workpack C: plugin metrics snapshot returned by the bot. */
export interface PluginMetricsSnapshot {
  ts: number;
  receivedAt: number;
  counters: Array<{
    name: string;
    labels: Record<string, string>;
    value: number;
  }>;
  gauges: Array<{
    name: string;
    labels: Record<string, string>;
    value: number;
  }>;
  histograms: Array<{
    name: string;
    labels: Record<string, string>;
    count: number;
    sum: number;
    p50: number;
    p95: number;
    p99: number;
  }>;
}

/** Plugin 詳情頁回傳（含 pluginCommands） */
export interface PluginDetailRecord extends PluginRecord {
  pluginCommands: PluginCommandRecord[];
  health?: PluginHealthEntry;
  metrics?: PluginMetricsSnapshot;
}

export interface PluginRecord {
  id: number;
  pluginKey: string;
  name: string;
  version: string;
  url: string;
  status: PluginStatus;
  enabled: boolean;
  lastHeartbeatAt: string | null;
  manifest: PluginManifest | null;
  /** The provisioning API (#289) may change or remove it. */
  machineManaged?: boolean;
  /** RPC scopes the manifest declares (the *requested* set). */
  rpcMethods?: string[];
  /** Admin-approved subset the issued token actually carries (PM-3.1). */
  approvedRpcScopes?: string[];
  approvedGlobalEventSubs?: string[];
  /** requested − approved: scopes still awaiting admin approval. */
  pendingRpcScopes?: string[];
  pendingGlobalEventSubs?: string[];
  /** Cookie Session request / admin grant (#287). */
  cookieSession?: PluginCookieSessionState;
  /** Server-wide PLUGIN_AUTO_APPROVE (default on): scopes/global-subs are
   *  granted at register time with no operator review — the Security tab
   *  shows a notice so an empty "pending" list reads as auto-approved. */
  autoApproveScopes?: boolean;
  /**
   * Background slash-command sync state (PM-7.1/7.6). null when no
   * sync ran since the bot process started.
   */
  commandSync?: PluginCommandSyncState | null;
  /**
   * Dispatch-path health (PM-7.9.1) — distinct from liveness: a plugin
   * can heartbeat green while rejecting every dispatch (HMAC scheme
   * mismatch). null when nothing was dispatched since the bot started.
   */
  dispatch?: PluginDispatchHealth | null;
  /** SDK wire-format compat verdict computed by the bot (PM-7.9.3). */
  sdkCompat?: PluginSdkCompat;
  /**
   * Unknown event-subscription verdict computed by the bot (#29
   * decisions 4/6/7) — sits next to sdkCompat on the health card.
   */
  eventSubscriptions?: PluginEventSubscriptionCheck;
  /** Bot-selected event transport and per-replica consumer lifecycle. */
  eventTransport?: PluginEventTransportState;
}

export interface PluginEventTransportState {
  configured: "http" | "redis-streams";
  status: "ready" | "initializing" | "misconfigured" | "unknown";
  replicas: Array<{
    url: string;
    lifecycleState: "initializing" | "ready" | "failed";
    transport: "http" | "redis-streams" | null;
    consumerState:
      | "not_applicable"
      | "initializing"
      | "ready"
      | "misconfigured"
      | "unknown";
    error?: string;
  }>;
}

export interface PluginCommandSyncState {
  status: "pending" | "ok" | "failed" | "rate_limited";
  /** Epoch ms when the current/most recent sync run started. */
  startedAt: number;
  finishedAt?: number;
  error?: string;
}

export type PluginDispatchFailureClass =
  | "rejected_401"
  | "awaiting_register"
  | "http_error"
  | "timeout"
  | "network"
  | "unreachable";

export interface PluginDispatchAttempt {
  /** Epoch ms. */
  at: number;
  ok: boolean;
  source:
    | "command"
    | "autocomplete"
    | "component"
    | "modal"
    | "event"
    | "lifecycle"
    | "behavior_action"
    | "probe";
  status?: number;
  failureClass?: PluginDispatchFailureClass;
  message?: string;
}

export interface PluginDispatchHealth {
  total: number;
  okCount: number;
  consecutiveFailures: number;
  lastOkAt: number | null;
  /** Newest-first window of recent attempts. */
  recent: PluginDispatchAttempt[];
  /**
   * Most recent probe verdict — kept outside the traffic counters
   * (a probe verifies less than real traffic; its result must not
   * reset or build the failure streak). A failed probe with
   * failureClass rejected_401 is alarm-worthy on its own.
   */
  lastProbe?: PluginDispatchAttempt | null;
  /**
   * Most recent onEnable/onDisable lifecycle dispatch outcome, kept
   * outside the traffic counters: a failed one means the plugin never
   * ran the hook for a toggle the bot already committed, so its state is
   * out of sync until a later lifecycle dispatch succeeds. The card keys
   * on this for an "out of sync" badge independent of the dispatch streak.
   */
  lastLifecycle?: PluginDispatchAttempt | null;
}

export interface PluginSdkCompat {
  sdkVersion: string | null;
  minCompatible: string;
  /** `unknown` = no sdk_version stamp (pre-0.9 SDK or never registered). */
  status: "ok" | "below_minimum" | "unknown";
}

/** One manifest subscription the bot does not recognize. */
export interface PluginUnknownEventSubscription {
  event: string;
  /** `events_subscribed_global` or `guild_features[<key>].events_subscribed`. */
  source: string;
  /** `reject` = typo; `warn` = may be an event this bot build lacks. */
  verdict: "warn" | "reject";
  /** The bot's reason text, rendered as-is (like a dispatch detail). */
  message: string;
}

/**
 * The bot's verdict on a plugin's declared event subscriptions (#29
 * decisions 4/6/7). `enforced` is false for the whole warn-only rollout
 * phase — while it is false a non-ok status never blocked a register.
 */
export interface PluginEventSubscriptionCheck {
  enforced: boolean;
  status: "ok" | "warn" | "reject";
  /** Event Ceiling the verdict was measured against. */
  ceiling: string;
  sdkVersion: string | null;
  unknown: PluginUnknownEventSubscription[];
}

/** Verdict of the signed dispatch probe (PM-7.9.4). */
export type PluginDispatchProbeResult =
  | { outcome: "signature_ok"; status: number }
  | { outcome: "rejected_401" }
  | { outcome: "awaiting_register" }
  | { outcome: "inconclusive"; status?: number; message: string }
  | { outcome: "unreachable"; reason: string }
  | { outcome: "skipped"; reason: string };

/**
 * POST /api/plugins/:id/dispatch-probe — fire a signed no-op probe at
 * the plugin's dispatch endpoint and return the verdict plus the
 * refreshed dispatch-health window. Side-effect-free on the plugin.
 */
export async function probePluginDispatch(id: number): Promise<{
  probe: PluginDispatchProbeResult;
  dispatch: PluginDispatchHealth | null;
}> {
  const r = await authedFetch(`/api/plugins/${id}/dispatch-probe`, {
    method: "POST",
  });
  return jsonOrThrow(r);
}

/** RPC scope approval state returned by the approve/deny endpoint. */
export interface PluginScopeState {
  requested: string[];
  approved: string[];
  pending: string[];
}

/**
 * Mint a manage-WebUI link for the current admin and return a ready-to-open
 * absolute URL (token embedded). The bot gates this with the plugin's manage
 * capability (admin bypass) and builds the URL server-side — `authedFetch`
 * can't be handed an absolute URL. Open the result via `window.open`.
 */
export async function mintPluginManageLink(
  id: number,
): Promise<{ url: string; expiresAt: number }> {
  const r = await authedFetch(`/api/plugins/${id}/manage-link`, {
    method: "POST",
  });
  return jsonOrThrow<{ url: string; expiresAt: number }>(r);
}

export async function listPlugins(): Promise<PluginRecord[]> {
  const r = await authedFetch("/api/plugins");
  const body = await jsonOrThrow<{ plugins: PluginRecord[] }>(r);
  return body.plugins;
}

export async function getPlugin(id: number): Promise<PluginRecord> {
  const r = await authedFetch(`/api/plugins/${id}`);
  const body = await jsonOrThrow<{ plugin: PluginRecord }>(r);
  return body.plugin;
}

export async function setPluginEnabled(
  id: number,
  enabled: boolean,
): Promise<{ id: number; pluginKey: string; enabled: boolean }> {
  const r = await authedFetch(`/api/plugins/${id}/enabled`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled }),
  });
  const body = await jsonOrThrow<{
    plugin: { id: number; pluginKey: string; enabled: boolean };
  }>(r);
  return body.plugin;
}

/** PUT /api/plugins/:id/machine-managed — hand to / take back from the provisioning API (owner only). */
export async function setPluginMachineManaged(
  id: number,
  machineManaged: boolean,
): Promise<{ id: number; pluginKey: string; machineManaged: boolean }> {
  const r = await authedFetch(`/api/plugins/${id}/machine-managed`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ machineManaged }),
  });
  const body = await jsonOrThrow<{
    plugin: { id: number; pluginKey: string; machineManaged: boolean };
  }>(r);
  return body.plugin;
}

/**
 * PUT /api/plugins/:id/scopes — approve / deny a plugin's RPC scopes.
 * `approved` is the full set to grant (not a delta); the bot clamps it to
 * what the manifest requests and applies it to the live token at once.
 */
export async function setPluginApprovedScopes(
  id: number,
  approved: string[],
): Promise<PluginScopeState> {
  const r = await authedFetch(`/api/plugins/${id}/scopes`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ approved }),
  });
  const body = await jsonOrThrow<{ scopes: PluginScopeState }>(r);
  return body.scopes;
}

// ─── Plugin-level config (admin-editable) ──────────────────────────

export interface PluginConfigField {
  key: string;
  type:
    | "text"
    | "textarea"
    | "number"
    | "boolean"
    | "select"
    | "channel"
    | "role"
    | "user"
    | "url"
    | "secret"
    | "regex";
  label: string;
  description?: string;
  required?: boolean;
  default?: unknown;
  options?: Array<{ value: string; label: string }>;
  // Workpack D constraint fields
  min?: number;
  max?: number;
  step?: number;
  pattern?: string;
}

/** Workpack D: per-field validation error returned from a 422 config save. */
export interface FieldValidationError {
  key: string;
  message: string;
  code:
    | "required"
    | "type_mismatch"
    | "pattern"
    | "range"
    | "length"
    | "unknown_key"
    | "invalid_default"
    | "invalid_pattern"
    | "invalid_range";
}

/** Thrown by setPluginConfig on 422 — has parsed fieldErrors array. */
export class ConfigValidationError extends Error {
  fieldErrors: FieldValidationError[];
  constructor(message: string, fieldErrors: FieldValidationError[]) {
    super(message);
    this.name = "ConfigValidationError";
    this.fieldErrors = fieldErrors;
  }
}

export interface PluginConfigValue {
  key: string;
  set: boolean;
  /** For secret fields the API returns "********" instead of plaintext. */
  value: string | null;
}

export interface PluginConfigPayload {
  schema: PluginConfigField[];
  values: PluginConfigValue[];
  /** PD-4.3: the manifest's current config_schema_version (null if the
   *  plugin declares none). */
  configSchemaVersion?: number | null;
  /** PD-4.3: the version the stored admin config was last saved under
   *  (null if nothing saved / pre-versioning). stored < current ⇒ stale. */
  storedConfigSchemaVersion?: number | null;
}

export async function getPluginConfig(
  id: number,
): Promise<PluginConfigPayload> {
  const r = await authedFetch(`/api/plugins/${id}/config`);
  return jsonOrThrow<PluginConfigPayload>(r);
}

export async function setPluginConfig(
  id: number,
  values: Record<string, string | null>,
): Promise<{ accepted: string[]; skipped: string[] }> {
  const r = await authedFetch(`/api/plugins/${id}/config`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ values }),
  });
  // Workpack D: 422 carries `{ error, fieldErrors: FieldValidationError[] }`
  // — surface it as a typed exception so the UI can render per-field
  // markers instead of a single banner.
  if (r.status === 422) {
    const body = (await r.json().catch(() => null)) as {
      error?: string;
      fieldErrors?: FieldValidationError[];
    } | null;
    throw new ConfigValidationError(
      body?.error ?? "Config validation failed",
      body?.fieldErrors ?? [],
    );
  }
  return jsonOrThrow<{ accepted: string[]; skipped: string[] }>(r);
}

// ─── Settings (PD-2.2): config editor + cross-surface overview ─────

export interface PluginSettings {
  /** Admin config editor payload — same shape as GET /config. */
  config: PluginConfigPayload;
  kv: {
    quotaBytes: number;
    /** Per-guild usage. Count + bytes only — never values (PD-2.1). */
    guilds: { guildId: string; keyCount: number; usedBytes: number }[];
  };
  /** Per-(guild,feature) override rows for this plugin. */
  featureOverrides: { guildId: string; featureKey: string; enabled: boolean }[];
  /** guildId → guild name (null = bot not in guild / cache miss). Covers
   *  every guild appearing in kv.guilds or featureOverrides. */
  guildNames: Record<string, string | null>;
}

/** One-shot fetch for the "設定" tab — config editor + KV/feature overview
 *  in a single round-trip (replaces separate /config + /settings-summary). */
export async function getPluginSettings(id: number): Promise<PluginSettings> {
  const r = await authedFetch(`/api/plugins/${id}/settings`);
  return jsonOrThrow<PluginSettings>(r);
}

// ─── Plugin delete ─────────────────────────────────────────────────

export async function deletePlugin(id: number): Promise<void> {
  const r = await authedFetch(`/api/plugins/${id}`, { method: "DELETE" });
  if (!r.ok) {
    const body = (await r.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(r.status, body.error ?? `${r.status} ${r.statusText}`);
  }
}

// ─── Plugin setup secret ───────────────────────────────────────────

export interface GenerateSetupSecretResult {
  pluginKey: string;
  setupSecret: string;
  /** true = a brand-new placeholder row was created; false = the key already existed */
  created: boolean;
}

export async function generatePluginSetupSecret(
  pluginKey: string,
  secret?: string,
): Promise<GenerateSetupSecretResult> {
  const r = await authedFetch("/api/plugins/setup-secret", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      secret !== undefined ? { pluginKey, secret } : { pluginKey },
    ),
  });
  return jsonOrThrow<GenerateSetupSecretResult>(r);
}

// ─── Plugin detail (by pluginKey) ─────────────────────────────────

/** GET /api/plugins/by-key/:pluginKey — 詳情頁（含 pluginCommands） */
export async function getPluginByKey(
  pluginKey: string,
): Promise<PluginDetailRecord> {
  const r = await authedFetch(
    `/api/plugins/by-key/${encodeURIComponent(pluginKey)}`,
  );
  const body = await jsonOrThrow<{ plugin: PluginDetailRecord }>(r);
  return body.plugin;
}

// ─── Plugin command admin-enabled toggle ───────────────────────────

export interface SetPluginCommandEnabledResult {
  command: { id: number; adminEnabled: boolean };
}

/** PATCH /api/plugin-commands/:id/admin-enabled */
export async function setPluginCommandEnabled(
  id: number,
  enabled: boolean,
): Promise<SetPluginCommandEnabledResult> {
  const r = await authedFetch(`/api/plugin-commands/${id}/admin-enabled`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled }),
  });
  return jsonOrThrow<SetPluginCommandEnabledResult>(r);
}


/** PM-8 — approve/deny the plugin's GLOBAL event subscriptions. */
export interface GlobalEventSubState {
  requested: string[];
  approved: string[];
  pending: string[];
}

/** A plugin's Cookie Session through the /plugin/<key>/ proxy (#287). */
export interface PluginCookieSessionState {
  /** The manifest declares `cookie_session: true`. */
  declared: boolean;
  /** An admin granted it. */
  granted: boolean;
  /** Both: the proxy forwards the plugin's cookie namespace. */
  active: boolean;
}

export async function setPluginCookieSessionGranted(
  id: number,
  granted: boolean,
): Promise<PluginCookieSessionState> {
  const r = await authedFetch(`/api/plugins/${id}/cookie-session`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ granted }),
  });
  const body = await jsonOrThrow<{ cookieSession: PluginCookieSessionState }>(r);
  return body.cookieSession;
}

export async function setPluginApprovedGlobalEventSubs(
  id: number,
  approved: string[],
): Promise<GlobalEventSubState> {
  const r = await authedFetch(`/api/plugins/${id}/global-event-subs`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ approved }),
  });
  const body = await jsonOrThrow<{ globalEventSubs: GlobalEventSubState }>(r);
  return body.globalEventSubs;
}
