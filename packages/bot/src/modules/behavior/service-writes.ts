/**
 * Service writes (#126, #289): adding, changing and removing a service and
 * its Service Behavior, for whoever makes the write — the services page's
 * owner routes (service-routes.ts) and the provisioning API
 * (provisioning/provision-routes.ts) both call these, each naming its
 * `actor` (the request's admin, or `machine:<tokenId>`).
 *
 * A service and its behavior row are written in one transaction under the
 * behavior write lock, so there is never one without the other. A new
 * service's behavior is a bot DM Message Trigger on exactly
 * `!login-<audience>` (service-behavior-rules.ts), matched before the
 * login. Changing the audience moves a trigger that is still the old
 * default to the new default; one the owner changed stays. Removing a
 * service whose trigger is a command releases that command from Discord.
 *
 * The redirect URL must be https (the link carries a service token) unless
 * the caller allows http — the provisioning API does outside production,
 * for a local development bot. It may not carry credentials or a `token`
 * parameter of its own (the bot adds one).
 *
 * Each write is audited after it is committed, as `behavior.service.create`
 * / `.update` / `.delete` / `.machine_managed` on `service:<id>`.
 *
 * `check` (update, delete) runs on the stored row inside the write lock,
 * before anything is written: the provisioning API refuses there a service
 * that is not machine-managed, so the owner taking it back in between
 * cannot be overtaken.
 */

import { UniqueConstraintError, type Transaction } from "sequelize";
import { LOGIN_LINK_MAX_LENGTH, longestServiceLoginLink } from "../web-core/service-token.js";
import { BehaviorApiError } from "./behavior-api-error.js";
import { auditBehaviorWrite, type BehaviorWriteActor } from "./behavior-audit.js";
import { loadBehaviorCatalog, serviceBehaviorOf } from "./behavior-catalog.js";
import { changedFields, checkNotStale } from "./behavior-write-guards.js";
import { behaviorTransaction, withBehaviorWriteLock } from "./behavior-write-lock.js";
import {
  releaseDeletedCommand,
  type BehaviorCommandRegistrar,
  type RegistrationReport,
} from "./command-registration-sync.js";
import { BehaviorCommand } from "./models/behavior-command.model.js";
import { BehaviorDefinition } from "./models/behavior-definition.model.js";
import { Service, rowOfService, serviceBehaviorTitle, type ServiceRow } from "./models/service.model.js";
import {
  SERVICE_BEHAVIOR_DESCRIPTION,
  SERVICE_SORT_ORDER,
  checkServiceTriggerClear,
  defaultServicePattern,
} from "./service-behavior-rules.js";

export interface ServiceInput {
  name: string;
  audience: string;
  redirectUrl: string;
}

export type ServicePatch = Partial<ServiceInput> & { ifUpdatedAt?: string };

export interface ServiceWriteOptions {
  /** Accept an http redirect URL (the provisioning API outside production). */
  allowHttpRedirect?: boolean;
}

/** A check on the stored service, inside the write lock; it refuses by throwing. */
export type ServiceRowCheck = (current: ServiceRow) => void;

// ── rules ───────────────────────────────────────────────────────────────────

function refuse(field: string, message: string): never {
  throw new BehaviorApiError("validation_failed", message, field);
}

/** An https URL (http too, when allowed) without credentials or a `token` parameter. */
export function checkRedirectUrl(raw: string, options: { allowHttp?: boolean } = {}): void {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    refuse("redirectUrl", "redirectUrl is not a URL");
  }
  if (url.protocol !== "https:" && !(options.allowHttp && url.protocol === "http:")) {
    refuse("redirectUrl", "redirectUrl must be https: the link carries a service token");
  }
  if (url.username !== "" || url.password !== "") {
    refuse("redirectUrl", "redirectUrl must not carry credentials");
  }
  if (url.searchParams.has("token")) {
    refuse("redirectUrl", "redirectUrl must not have a token parameter: the bot adds it");
  }
}

/**
 * The login link is a Discord link button, whose URL is capped: a service
 * whose link could not be sent is refused here rather than at every login.
 */
export function checkLoginLinkFits(redirectUrl: string, audience: string): void {
  const length = longestServiceLoginLink(redirectUrl, audience);
  if (length > LOGIN_LINK_MAX_LENGTH) {
    refuse(
      "redirectUrl",
      `redirectUrl is too long: the login link would be ${length} characters and Discord allows ${LOGIN_LINK_MAX_LENGTH}; shorten the redirect URL or the audience`,
    );
  }
}

function audienceTaken(audience: string): BehaviorApiError {
  return new BehaviorApiError(
    "name_conflict",
    `audience "${audience}" is already used by another service`,
    "audience",
  );
}

/** A save that lost the race to the unique index → the same refusal as the check before it. */
function asAudienceConflict(err: unknown, audience: string): never {
  throw err instanceof UniqueConstraintError ? audienceTaken(audience) : err;
}

async function refuseTakenAudience(
  audience: string,
  ownId: number | null,
  transaction?: Transaction,
): Promise<void> {
  const other = await Service.findOne({ where: { audience }, transaction });
  if (other && other.getDataValue("id") !== ownId) throw audienceTaken(audience);
}

export async function loadService(id: number, transaction?: Transaction): Promise<ServiceRow> {
  const model = await Service.findByPk(id, { transaction });
  if (!model) throw new BehaviorApiError("not_found", `service ${id} does not exist`);
  return rowOfService(model);
}

/** The service with this audience, or null. */
export async function findServiceByAudience(audience: string): Promise<ServiceRow | null> {
  const model = await Service.findOne({ where: { audience } });
  return model ? rowOfService(model) : null;
}

function trimmedName<T extends { name?: string }>(body: T): T {
  return body.name !== undefined ? { ...body, name: body.name.trim() } : body;
}

// ── writes ──────────────────────────────────────────────────────────────────

/** Add a service and its Service Behavior. */
export async function createService(
  input: ServiceInput & { machineManaged?: boolean },
  actor: BehaviorWriteActor,
  options: ServiceWriteOptions = {},
): Promise<{ serviceId: number; behaviorId: number }> {
  const { machineManaged, ...fields } = input;
  const body = trimmedName(fields);
  checkRedirectUrl(body.redirectUrl, { allowHttp: options.allowHttpRedirect });
  checkLoginLinkFits(body.redirectUrl, body.audience);
  const pattern = defaultServicePattern(body.audience);

  const ids = await withBehaviorWriteLock(async () => {
    await refuseTakenAudience(body.audience, null);
    checkServiceTriggerClear(await loadBehaviorCatalog(), null, body.audience, pattern);
    return behaviorTransaction(async (transaction) => {
      const service = await Service.create(
        {
          name: body.name,
          audience: body.audience,
          redirectUrl: body.redirectUrl,
          machineManaged: machineManaged ?? false,
        },
        { transaction },
      ).catch((err: unknown) => asAudienceConflict(err, body.audience));
      const serviceId = service.getDataValue("id") as number;
      const row = await BehaviorDefinition.create(
        {
          title: serviceBehaviorTitle(body.name),
          description: SERVICE_BEHAVIOR_DESCRIPTION,
          enabled: true,
          sortOrder: SERVICE_SORT_ORDER,
          systemKey: null,
          triggerKind: "message",
          actionSource: "service",
          serviceId,
          commandId: null,
          subcommandGroup: null,
          subcommand: null,
          surface: "bot_dm",
          guildId: null,
          channelId: null,
          ...pattern,
          stopOnMatch: true,
          ignoreBots: true,
          audienceKind: "all",
          audienceUserId: null,
          audienceGroupName: null,
          replyVisibility: null,
        },
        { transaction },
      );
      return { serviceId, behaviorId: row.getDataValue("id") as number };
    });
  });

  await auditBehaviorWrite(actor, "behavior.service.create", `service:${ids.serviceId}`, {
    ...body,
    ...(machineManaged ? { machineManaged: true } : {}),
    behaviorId: ids.behaviorId,
    trigger: pattern,
  });
  return ids;
}

/** Rename a service, change its audience or redirect URL. */
export async function updateService(
  id: number,
  patch: ServicePatch,
  actor: BehaviorWriteActor,
  options: ServiceWriteOptions & { check?: ServiceRowCheck } = {},
): Promise<{ changed: Record<string, { from: unknown; to: unknown }> }> {
  const body = trimmedName(patch);
  if (body.redirectUrl !== undefined) {
    checkRedirectUrl(body.redirectUrl, { allowHttp: options.allowHttpRedirect });
  }

  const audit = await withBehaviorWriteLock(async () => {
    const current = await loadService(id);
    options.check?.(current);
    checkNotStale(current, body.ifUpdatedAt, `service ${id}`);
    const before: ServiceInput = {
      name: current.name,
      audience: current.audience,
      redirectUrl: current.redirectUrl,
    };
    const after: ServiceInput = {
      name: body.name ?? before.name,
      audience: body.audience ?? before.audience,
      redirectUrl: body.redirectUrl ?? before.redirectUrl,
    };

    checkLoginLinkFits(after.redirectUrl, after.audience);
    if (after.audience !== before.audience) await refuseTakenAudience(after.audience, id);

    // a message trigger still on the old default follows the audience
    const catalog = await loadBehaviorCatalog();
    const behavior = serviceBehaviorOf(catalog, id);
    const oldDefault = defaultServicePattern(before.audience);
    const followsAudience =
      behavior !== null &&
      behavior.command === null &&
      after.audience !== before.audience &&
      behavior.row.patternKind === oldDefault.patternKind &&
      behavior.row.patternValue === oldDefault.patternValue;
    const trigger = followsAudience ? defaultServicePattern(after.audience) : null;
    if (trigger) checkServiceTriggerClear(catalog, id, after.audience, trigger);

    await behaviorTransaction(async (transaction) => {
      const model = await Service.findByPk(id, { transaction });
      model!.set(after);
      await model!.save({ transaction }).catch((err: unknown) => asAudienceConflict(err, after.audience));
      if (behavior && (trigger || after.name !== before.name)) {
        const row = await BehaviorDefinition.findByPk(behavior.row.id, { transaction });
        row!.set({ title: serviceBehaviorTitle(after.name), ...(trigger ?? {}) });
        await row!.save({ transaction });
      }
    });
    return {
      changed: changedFields({ ...before }, { ...after }),
      ...(trigger ? { trigger } : {}),
    };
  });

  await auditBehaviorWrite(actor, "behavior.service.update", `service:${id}`, audit);
  return { changed: audit.changed };
}

/** Remove a service and its Service Behavior (and its command, if its trigger is one). */
export async function deleteService(
  id: number,
  actor: BehaviorWriteActor,
  deps: { reconciler?: Pick<BehaviorCommandRegistrar, "releaseRegistration"> },
  options: { check?: ServiceRowCheck } = {},
): Promise<{ service: ServiceRow; registration: RegistrationReport | null }> {
  const removed = await withBehaviorWriteLock(async () => {
    const service = await loadService(id);
    options.check?.(service);
    const command = serviceBehaviorOf(await loadBehaviorCatalog(), id)?.command ?? null;
    await behaviorTransaction(async (transaction) => {
      await BehaviorDefinition.destroy({ where: { serviceId: id }, transaction });
      if (command) await BehaviorCommand.destroy({ where: { id: command.id }, transaction });
      await Service.destroy({ where: { id }, transaction });
    });
    // a command trigger leaves Discord too (deferred: the next full reconcile removes it)
    const registration = command
      ? await releaseDeletedCommand(deps.reconciler, { name: command.name, target: "global" })
      : null;
    return { service, registration };
  });
  await auditBehaviorWrite(actor, "behavior.service.delete", `service:${id}`, {
    name: removed.service.name,
    audience: removed.service.audience,
    ...(removed.registration ? { registration: removed.registration.status } : {}),
  });
  return removed;
}

/**
 * Hand a service to the provisioning API or take it back (#289): an owner
 * write. Audited only when the flag changes.
 */
export async function setServiceMachineManaged(
  id: number,
  machineManaged: boolean,
  actor: BehaviorWriteActor,
): Promise<{ changed: boolean }> {
  const changed = await withBehaviorWriteLock(async () => {
    const model = await Service.findByPk(id);
    if (!model) throw new BehaviorApiError("not_found", `service ${id} does not exist`);
    if (!!model.getDataValue("machineManaged") === machineManaged) return false;
    model.set({ machineManaged });
    await model.save();
    return true;
  });
  if (changed) {
    await auditBehaviorWrite(actor, "behavior.service.machine_managed", `service:${id}`, {
      machineManaged,
    });
  }
  return { changed };
}
