/**
 * Service admin routes (#126) on /api/services — the services page:
 *
 *   GET    /api/services              — every service, with its behavior's id and trigger
 *   POST   /api/services              — add a service; its Service Behavior comes with it
 *   PUT    /api/services/:id          — rename it, change its audience or redirect URL
 *   DELETE /api/services/:id          — remove it and its Service Behavior
 *   PUT    /api/services/:id/trigger  — switch its Service Behavior's trigger
 *   PUT    /api/services/:id/machine-managed — hand it to the provisioning API or take it back (#289)
 *
 * Registered inside the behavior scope (strict schemas, uniform errors,
 * the admin / behavior.manage gate — see behavior-routes.ts), and owner
 * only on top of it, as the login's trigger is (requireOwner, before the
 * body is validated): whoever sets a redirect URL receives the tokens of
 * everyone who logs in to that service, and a service trigger decides
 * who gets one.
 *
 * The writes themselves are in service-writes.ts (shared with the
 * provisioning API, #289). A service and its behavior row are written in
 * one transaction, so there is never one without the other. A new service's behavior is a bot DM
 * Message Trigger on exactly `!login-<audience>` (service-behavior-rules.ts),
 * matched before the login. Its trigger then changes only through the
 * fixed-row switch the login shares (fixed-trigger-switch.ts): a bot DM
 * pattern with an audience, or a global command — the new trigger takes
 * effect before the old one goes. Changing the audience moves a trigger
 * that is still the old default to the new default; one the owner changed
 * stays.
 *
 * The redirect URL must be https: the link carries a service token. It
 * may not carry credentials or a `token` parameter of its own (the bot
 * adds one).
 *
 * Audited as `behavior.service.create` / `.update` / `.delete` /
 * `.machine_managed` on `service:<id>`; the trigger switch as `behavior.service.trigger` with
 * an `outcome`, like the login's (`behavior.system.trigger`).
 */

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireOwner } from "../web-core/route-guards.js";
import { BehaviorApiError, NON_BLANK_PATTERN } from "./behavior-api-error.js";
import { auditBehaviorWrite } from "./behavior-audit.js";
import {
  loadBehaviorCatalog,
  serviceBehaviorOf,
  serviceBehaviorsOf,
  type FixedRowEntry,
} from "./behavior-catalog.js";
import { serviceBehaviorView, type ServiceBehaviorView } from "./behavior-list-view.js";
import {
  commandFields,
  idParams,
  ifUpdatedAtSchema,
  messageTriggerFields,
  parseRowId,
} from "./behavior-schemas.js";
import { withBehaviorWriteLock } from "./behavior-write-lock.js";
import { StoredAfterRegistrationFailed } from "./command-register-first.js";
import type { RegistrationReport } from "./command-registration-sync.js";
import {
  failureOutcome,
  storedSummary,
  switchFixedTrigger,
  triggerSummary,
  type FixedTriggerDeps,
} from "./fixed-trigger-switch.js";
import type { BehaviorAudienceKind, BehaviorPatternKind } from "./models/behavior-definition.model.js";
import { findStatsBulk } from "./models/behavior-stats.model.js";
import { SERVICE_AUDIENCE_PATTERN, type ServiceRow } from "./models/service.model.js";
import { checkServiceTriggerClear, serviceTriggerOf, type ServiceTriggerBody } from "./service-behavior-rules.js";
import {
  createService,
  deleteService,
  setServiceMachineManaged,
  updateService,
  type ServiceInput,
  type ServicePatch,
} from "./service-writes.js";

export { checkLoginLinkFits, checkRedirectUrl } from "./service-writes.js";

export interface ServiceRouteDeps extends FixedTriggerDeps {
  /** Bot owners (tests); production reads BOT_OWNER_IDS. */
  ownerIds?: readonly string[];
}

// ── shapes ──────────────────────────────────────────────────────────────────

/** What the services page shows of a service's trigger. */
export type ServiceTriggerView =
  | {
      kind: "message";
      patternKind: BehaviorPatternKind | null;
      patternValue: string | null;
      audienceKind: BehaviorAudienceKind;
    }
  | { kind: "command"; name: string };

/** What the services page shows of a service. */
export interface ServiceView extends ServiceInput {
  id: number;
  /** its Service Behavior — where its trigger is switched */
  behaviorId: number | null;
  trigger: ServiceTriggerView | null;
  /** the provisioning API may change or remove it (#289) */
  machineManaged: boolean;
  createdAt: string;
  /** send back as `ifUpdatedAt` to refuse a stale edit */
  updatedAt: string;
}

const serviceFields = {
  name: { type: "string", minLength: 1, maxLength: 100, pattern: NON_BLANK_PATTERN },
  audience: { type: "string", minLength: 1, maxLength: 64, pattern: SERVICE_AUDIENCE_PATTERN },
  redirectUrl: { type: "string", minLength: 1, maxLength: 2000 },
} as const;

export const createServiceSchema = {
  type: "object",
  properties: serviceFields,
  required: ["name", "audience", "redirectUrl"],
  additionalProperties: false,
} as const;

const updateServiceSchema = {
  type: "object",
  properties: { ...serviceFields, ifUpdatedAt: ifUpdatedAtSchema },
  minProperties: 1,
  additionalProperties: false,
} as const;

const machineManagedSchema = {
  type: "object",
  properties: { machineManaged: { type: "boolean" } },
  required: ["machineManaged"],
  additionalProperties: false,
} as const;

/** The trigger switch's body — also served by GET /api/behaviors/schema. */
export const serviceTriggerSchema = {
  type: "object",
  properties: {
    kind: { enum: ["message", "command"] },
    patternKind: messageTriggerFields.patternKind,
    patternValue: messageTriggerFields.patternValue,
    audienceKind: messageTriggerFields.audienceKind,
    audienceUserId: messageTriggerFields.audienceUserId,
    audienceGroupName: messageTriggerFields.audienceGroupName,
    name: commandFields.name,
    description: commandFields.description,
    integrationTypes: commandFields.integrationTypes,
    contexts: commandFields.contexts,
    ifUpdatedAt: ifUpdatedAtSchema,
  },
  required: ["kind"],
  additionalProperties: false,
} as const;

// ── views ───────────────────────────────────────────────────────────────────

function triggerViewOf({ row, command }: FixedRowEntry): ServiceTriggerView {
  return command
    ? { kind: "command", name: command.name }
    : {
        kind: "message",
        patternKind: row.patternKind,
        patternValue: row.patternValue,
        audienceKind: row.audienceKind,
      };
}

function serviceViewOfEntry(service: ServiceRow, entry: FixedRowEntry | null): ServiceView {
  return {
    id: service.id,
    name: service.name,
    audience: service.audience,
    redirectUrl: service.redirectUrl,
    behaviorId: entry?.row.id ?? null,
    trigger: entry ? triggerViewOf(entry) : null,
    machineManaged: service.machineManaged,
    createdAt: service.createdAt.toISOString(),
    updatedAt: service.updatedAt.toISOString(),
  };
}

/** Every service, from its behavior row (a service never goes without one). */
export async function serviceViews(): Promise<ServiceView[]> {
  return serviceBehaviorsOf(await loadBehaviorCatalog()).flatMap((entry) =>
    entry.row.service ? [serviceViewOfEntry(entry.row.service, entry)] : [],
  );
}

export async function serviceViewOf(id: number): Promise<ServiceView> {
  const view = (await serviceViews()).find((s) => s.id === id);
  if (!view) throw new BehaviorApiError("not_found", `service ${id} does not exist`);
  return view;
}

async function serviceBehaviorViewOf(serviceId: number): Promise<ServiceBehaviorView> {
  const entry = serviceBehaviorOf(await loadBehaviorCatalog(), serviceId);
  const view = entry ? serviceBehaviorView(entry, await findStatsBulk([entry.row.id])) : null;
  if (!view) throw new BehaviorApiError("not_found", `service ${serviceId} does not exist`);
  return view;
}

async function loadServiceBehavior(serviceId: number): Promise<FixedRowEntry> {
  const entry = serviceBehaviorOf(await loadBehaviorCatalog(), serviceId);
  if (!entry?.row.service) throw new BehaviorApiError("not_found", `service ${serviceId} does not exist`);
  return entry;
}

// ── routes ──────────────────────────────────────────────────────────────────

export function registerServiceRoutes(server: FastifyInstance, deps: ServiceRouteDeps): void {
  // only an owner manages services; a caller who is not one learns nothing about the shapes
  const ownerOnly = {
    preValidation: async (request: FastifyRequest, reply: FastifyReply) => {
      if (!requireOwner(request, reply, deps.ownerIds, "manage services")) return reply;
    },
  };

  server.get("/api/services", ownerOnly, async (_request, reply) => {
    return reply.send({ services: await serviceViews() });
  });

  server.post(
    "/api/services",
    { ...ownerOnly, schema: { body: createServiceSchema } },
    async (request, reply) => {
      const ids = await createService(request.body as ServiceInput, request);
      return reply.code(201).send({ service: await serviceViewOf(ids.serviceId) });
    },
  );

  server.put(
    "/api/services/:id",
    { ...ownerOnly, schema: { params: idParams, body: updateServiceSchema } },
    async (request, reply) => {
      const id = parseRowId(request.params);
      await updateService(id, request.body as ServicePatch, request);
      return reply.send({ service: await serviceViewOf(id) });
    },
  );

  server.delete(
    "/api/services/:id",
    { ...ownerOnly, schema: { params: idParams } },
    async (request, reply) => {
      const id = parseRowId(request.params);
      const removed = await deleteService(id, request, deps);
      return removed.registration
        ? reply.send({ registration: removed.registration })
        : reply.code(204).send();
    },
  );

  // hand the service to the provisioning API (#289) or take it back
  server.put(
    "/api/services/:id/machine-managed",
    { ...ownerOnly, schema: { params: idParams, body: machineManagedSchema } },
    async (request, reply) => {
      const id = parseRowId(request.params);
      const { machineManaged } = request.body as { machineManaged: boolean };
      await setServiceMachineManaged(id, machineManaged, request);
      return reply.send({ service: await serviceViewOf(id) });
    },
  );

  server.put(
    "/api/services/:id/trigger",
    { ...ownerOnly, schema: { params: idParams, body: serviceTriggerSchema } },
    async (request, reply) => {
      const id = parseRowId(request.params);
      const body = request.body as ServiceTriggerBody;
      const next = serviceTriggerOf(body);

      const seen: { entry: FixedRowEntry | null } = { entry: null };
      const audit = (from: FixedRowEntry, result: Record<string, unknown>) =>
        auditBehaviorWrite(request, "behavior.service.trigger", `service:${id}`, {
          behaviorId: from.row.id,
          from: storedSummary(from),
          to: triggerSummary(next),
          ...result,
        });

      let registration: RegistrationReport | null;
      try {
        registration = await withBehaviorWriteLock(() =>
          switchFixedTrigger(deps, {
            load: () => loadServiceBehavior(id),
            next,
            ifUpdatedAt: body.ifUpdatedAt,
            what: `the login of service ${id}`,
            ownsReservedNames: false,
            check: (catalog, current) => {
              if (next.kind === "message") {
                checkServiceTriggerClear(catalog, id, current.row.service!.audience, next);
              }
            },
            loaded: (entry) => (seen.entry = entry),
          }),
        );
      } catch (err) {
        const failure = failureOutcome(err);
        if (seen.entry && failure) await audit(seen.entry, failure);
        throw err instanceof StoredAfterRegistrationFailed ? err.cause : err;
      }

      await audit(seen.entry!, { outcome: "switched", registration: registration?.status ?? null });
      return reply.send({ behavior: await serviceBehaviorViewOf(id), registration });
    },
  );
}
