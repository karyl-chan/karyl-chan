/**
 * The provisioning API's work (#289, ADR 0005): read, apply and remove
 * one app — a plugin and, optionally, its login Service — keyed by the
 * plugin key. The routes (provision-routes.ts) check the machine token;
 * this module decides what changes, and makes every write through the
 * owners of the data: Plugin Admin (`pluginAdmin`, ADR 0002) for the
 * plugin and the Service writes (behavior/service-writes.ts) for the
 * Service, naming the actor `machine:<tokenId>`.
 *
 * Only machine-managed data is touched. A plugin or Service that exists
 * and is not machine-managed is refused (409 `not_machine_managed`)
 * before anything is written; the Service writes check it again inside
 * their lock, so an owner taking it back in between is not overtaken.
 *
 * The Service's audience is the key, and its redirect URL is
 * `<publicBaseUrl>/plugin/<key><redirectPath>` — under this plugin's own
 * proxy path, never an address the caller chooses.
 */

import type { CommandReconciler } from "../command-system/reconcile.service.js";
import { recordAudit } from "../admin/admin-audit.service.js";
import { BehaviorApiError } from "../behavior/behavior-api-error.js";
import { SERVICE_AUDIENCE_PATTERN, type ServiceRow } from "../behavior/models/service.model.js";
import { defaultServicePattern } from "../behavior/service-behavior-rules.js";
import { serviceViews, type ServiceView } from "../behavior/service-routes.js";
import {
  createService,
  deleteService,
  findServiceByAudience,
  updateService,
} from "../behavior/service-writes.js";
import { findPluginByKey, type PluginRow } from "../plugin-system/models/plugin.model.js";
import { pluginAdmin } from "../plugin-system/plugin-admin.service.js";

// ── errors ──────────────────────────────────────────────────────────────────

export type ProvisionErrorCode =
  | "validation_failed"
  | "forbidden"
  | "not_found"
  | "not_machine_managed"
  | "plugin_active";

const STATUS: Record<ProvisionErrorCode, number> = {
  validation_failed: 400,
  forbidden: 403,
  not_found: 404,
  not_machine_managed: 409,
  plugin_active: 409,
};

/** A provisioning refusal: `{ error: { code, message, field? } }`, as the behavior API's. */
export class ProvisionApiError extends Error {
  constructor(
    readonly code: ProvisionErrorCode,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "ProvisionApiError";
  }

  get statusCode(): number {
    return STATUS[this.code];
  }

  toBody(): { error: { code: ProvisionErrorCode; message: string; field?: string } } {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.field !== undefined ? { field: this.field } : {}),
      },
    };
  }
}

function notMachineManaged(what: "plugin" | "service", key: string): ProvisionApiError {
  return new ProvisionApiError(
    "not_machine_managed",
    what === "plugin"
      ? `plugin "${key}" exists and is not machine-managed; the owner can hand it over on its admin page`
      : `a service with audience "${key}" exists and is not machine-managed; the owner can hand it over on the services page`,
    what,
  );
}

/** The message a DELETE of a plugin still online answers with. */
export function pluginActiveMessage(key: string): string {
  return (
    `plugin "${key}" is still active: stop its process, poll GET /api/provision/v1/apps/${key} ` +
    `until "status" is not "active" (the heartbeat reaper takes about 75 seconds), then delete again`
  );
}

// ── shapes ──────────────────────────────────────────────────────────────────

/** The plugin key, as a manifest's `plugin.id`. */
export const APP_KEY_PATTERN = "^[a-z0-9][a-z0-9-]*$";
export const APP_KEY_MAX_LENGTH = 64;

export interface ApplyAppBody {
  plugin: { setupSecretSha256: string; enabled: boolean };
  service?: { name: string; redirectPath: string };
}

export interface ProvisionContext {
  /** `machine:<tokenId>` — the actor of every write and audit entry. */
  actor: string;
  /** `<WEB_BASE_URL>` without a trailing slash: the redirect URL's base. */
  baseUrl: string;
  /** Accept an http base URL (outside production). */
  allowHttpRedirect: boolean;
  /**
   * Plugin Admin's setEnabled / teardown and a Service command's release
   * need it; injected like the Service routes' (route deps).
   */
  reconciler?: CommandReconciler;
}

function reconcilerOf(ctx: ProvisionContext): () => CommandReconciler {
  return () => {
    if (!ctx.reconciler) throw new Error("CommandReconciler not provided to provisioning routes");
    return ctx.reconciler;
  };
}

export interface AppPluginView {
  status: PluginRow["status"];
  enabled: boolean;
  lastHeartbeatAt: string | null;
  machineManaged: boolean;
}

export interface AppServiceView {
  id: number;
  name: string;
  audience: string;
  redirectUrl: string;
  machineManaged: boolean;
  trigger: ServiceView["trigger"];
}

export interface AppView {
  key: string;
  plugin: AppPluginView | null;
  service: AppServiceView | null;
  /** What a user sends the bot to log in to the service (null without one). */
  loginTrigger: string | null;
}

export type ChangeKind = "created" | "updated" | "unchanged";

// ── per-key lock ────────────────────────────────────────────────────────────

const keyLocks = new Map<string, Promise<unknown>>();

/** Run `fn` after every earlier call for the same key has settled. */
async function withKeyLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = keyLocks.get(key) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  const settled = run.catch(() => undefined);
  keyLocks.set(key, settled);
  try {
    return await run;
  } finally {
    if (keyLocks.get(key) === settled) keyLocks.delete(key);
  }
}

// ── reads ───────────────────────────────────────────────────────────────────

function pluginViewOf(row: PluginRow): AppPluginView {
  return {
    status: row.status,
    enabled: row.enabled,
    lastHeartbeatAt: row.lastHeartbeatAt ? new Date(row.lastHeartbeatAt).toISOString() : null,
    machineManaged: row.machineManaged,
  };
}

function loginTriggerOf(key: string, trigger: ServiceView["trigger"]): string | null {
  if (!trigger) return null;
  if (trigger.kind === "command") return `/${trigger.name}`;
  const fallback = defaultServicePattern(key);
  return trigger.patternKind === fallback.patternKind && trigger.patternValue === fallback.patternValue
    ? `!login-${key}`
    : null;
}

/** The app as it is now. */
export async function appView(key: string): Promise<AppView> {
  const [plugin, services] = await Promise.all([findPluginByKey(key), serviceViews()]);
  const service = services.find((s) => s.audience === key) ?? null;
  return {
    key,
    plugin: plugin ? pluginViewOf(plugin) : null,
    service: service
      ? {
          id: service.id,
          name: service.name,
          audience: service.audience,
          redirectUrl: service.redirectUrl,
          machineManaged: service.machineManaged,
          trigger: service.trigger,
        }
      : null,
    loginTrigger: service ? loginTriggerOf(key, service.trigger) : null,
  };
}

// ── apply ───────────────────────────────────────────────────────────────────

/**
 * The Service's redirect URL: `<baseUrl>/plugin/<key><redirectPath>`,
 * normalised, and refused unless it still lies under `/plugin/<key>/` of
 * the same origin (`..` segments and the like cannot step out).
 */
export function composeRedirectUrl(baseUrl: string, key: string, redirectPath: string): string {
  const field = "service.redirectPath";
  if (!redirectPath.startsWith("/")) {
    throw new ProvisionApiError("validation_failed", "redirectPath must start with /", field);
  }
  let base: URL;
  let url: URL;
  try {
    base = new URL(baseUrl);
    url = new URL(`${baseUrl}/plugin/${key}${redirectPath}`);
  } catch {
    throw new ProvisionApiError("validation_failed", "redirectPath does not make a URL", field);
  }
  const prefix = `${base.pathname.replace(/\/+$/, "")}/plugin/${key}/`;
  if (url.origin !== base.origin || !url.pathname.startsWith(prefix)) {
    throw new ProvisionApiError(
      "validation_failed",
      `redirectPath must stay under /plugin/${key}/`,
      field,
    );
  }
  return url.href;
}

/**
 * Bring the app to `body`: create or update the plugin's placeholder row
 * (setup secret hash, enabled) and, when `service` is given, its login
 * Service. Running it twice changes nothing the second time.
 */
export async function applyApp(
  key: string,
  body: ApplyAppBody,
  ctx: ProvisionContext,
): Promise<AppView & { changes: { plugin: ChangeKind; service: ChangeKind | null } }> {
  return withKeyLock(key, async () => {
    const hash = body.plugin.setupSecretSha256.toLowerCase();
    let redirectUrl: string | null = null;
    if (body.service) {
      if (!new RegExp(SERVICE_AUDIENCE_PATTERN).test(key)) {
        throw new ProvisionApiError(
          "validation_failed",
          `key "${key}" cannot be a service audience (at most 64 characters, not ending in "-")`,
          "key",
        );
      }
      redirectUrl = composeRedirectUrl(ctx.baseUrl, key, body.service.redirectPath);
    }

    // refuse before anything is written
    const plugin = await findPluginByKey(key);
    if (plugin && !plugin.machineManaged) throw notMachineManaged("plugin", key);
    const service = body.service ? await findServiceByAudience(key) : null;
    if (service && !service.machineManaged) throw notMachineManaged("service", key);

    // ── plugin ──
    let pluginChange: ChangeKind = "unchanged";
    const pluginAudit: Record<string, unknown> = {};
    if (!plugin) {
      await pluginAdmin.provisionSetupSecret(key, { sha256: hash }, ctx.actor, {
        defaultEnabled: body.plugin.enabled,
        machineManaged: true,
      });
      pluginChange = "created";
      Object.assign(pluginAudit, { created: true, enabled: body.plugin.enabled });
    } else {
      if (plugin.setupSecretHash?.toLowerCase() !== hash) {
        await pluginAdmin.provisionSetupSecret(key, { sha256: hash }, ctx.actor);
        pluginChange = "updated";
        pluginAudit.setupSecretRotated = true;
      }
      if (plugin.enabled !== body.plugin.enabled) {
        const outcome = await pluginAdmin.setEnabled(
          plugin.id,
          body.plugin.enabled,
          ctx.actor,
          reconcilerOf(ctx),
        );
        if (!outcome.ok) {
          throw new ProvisionApiError("not_found", `plugin "${key}" no longer exists`, "plugin");
        }
        pluginChange = "updated";
        pluginAudit.enabled = body.plugin.enabled;
      }
    }

    // ── service ──
    let serviceChange: ChangeKind | null = null;
    const serviceAudit: Record<string, unknown> = {};
    if (body.service && redirectUrl) {
      const name = body.service.name.trim();
      const stillMachineManaged = (current: ServiceRow) => {
        if (!current.machineManaged) throw notMachineManaged("service", key);
      };
      if (!service) {
        await createService(
          { name, audience: key, redirectUrl, machineManaged: true },
          ctx.actor,
          { allowHttpRedirect: ctx.allowHttpRedirect },
        );
        serviceChange = "created";
        Object.assign(serviceAudit, { created: true, name, redirectUrl });
      } else {
        const patch = {
          ...(service.name !== name ? { name } : {}),
          ...(service.redirectUrl !== redirectUrl ? { redirectUrl } : {}),
        };
        if (Object.keys(patch).length > 0) {
          await updateService(service.id, patch, ctx.actor, {
            allowHttpRedirect: ctx.allowHttpRedirect,
            check: stillMachineManaged,
          });
          serviceChange = "updated";
          Object.assign(serviceAudit, patch);
        } else {
          serviceChange = "unchanged";
        }
      }
    }

    if (pluginChange !== "unchanged" || (serviceChange !== null && serviceChange !== "unchanged")) {
      // never the setup secret's hash
      await recordAudit(ctx.actor, "provision.apply", key, {
        plugin: { change: pluginChange, ...pluginAudit },
        ...(serviceChange !== null ? { service: { change: serviceChange, ...serviceAudit } } : {}),
      });
    }

    return { ...(await appView(key)), changes: { plugin: pluginChange, service: serviceChange } };
  });
}

// ── remove ──────────────────────────────────────────────────────────────────

/**
 * Remove the app: its Service, then its plugin (Plugin Admin's teardown).
 * Either already gone is fine — the rest is removed and it succeeds, so a
 * removal can be re-run. A plugin still online is refused (409
 * `plugin_active`) before anything is removed.
 */
export async function removeApp(
  key: string,
  ctx: ProvisionContext,
): Promise<{ key: string; removed: { plugin: boolean; service: boolean } }> {
  return withKeyLock(key, async () => {
    const plugin = await findPluginByKey(key);
    const service = await findServiceByAudience(key);
    if (plugin && !plugin.machineManaged) throw notMachineManaged("plugin", key);
    if (service && !service.machineManaged) throw notMachineManaged("service", key);
    if (plugin?.status === "active") {
      throw new ProvisionApiError("plugin_active", pluginActiveMessage(key), "plugin");
    }

    let serviceRemoved = false;
    if (service) {
      try {
        await deleteService(
          service.id,
          ctx.actor,
          { reconciler: ctx.reconciler },
          {
            check: (current) => {
              if (!current.machineManaged) throw notMachineManaged("service", key);
            },
          },
        );
        serviceRemoved = true;
      } catch (err) {
        // removed in between: nothing left to do
        if (!(err instanceof BehaviorApiError && err.code === "not_found")) throw err;
      }
    }

    let pluginRemoved = false;
    if (plugin) {
      const outcome = await pluginAdmin.teardown(plugin.id, ctx.actor, reconcilerOf(ctx));
      if (outcome.ok) {
        pluginRemoved = true;
      } else if (outcome.refusal.kind === "conflict") {
        // it came back online in between
        throw new ProvisionApiError("plugin_active", pluginActiveMessage(key), "plugin");
      } else if (outcome.refusal.kind !== "not_found") {
        throw new Error(`plugin teardown refused: ${outcome.refusal.kind}`);
      }
    }

    if (pluginRemoved || serviceRemoved) {
      await recordAudit(ctx.actor, "provision.delete", key, {
        plugin: pluginRemoved,
        service: serviceRemoved,
      });
    }
    return { key, removed: { plugin: pluginRemoved, service: serviceRemoved } };
  });
}
