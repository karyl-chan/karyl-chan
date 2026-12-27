/**
 * The provisioning API (#289, ADR 0005), for machine tokens only:
 *
 *   GET    /api/provision/v1/whoami     read    — the token, the owners, the issuer and JWKS URL
 *   GET    /api/provision/v1/apps/:key  read    — the plugin's and its Service's state
 *   PUT    /api/provision/v1/apps/:key  write   — apply the wanted state (idempotent)
 *   DELETE /api/provision/v1/apps/:key  delete  — remove the machine-managed plugin and Service
 *
 * The auth hook (provision-auth.ts) has already resolved the token into
 * `request.machinePrincipal` for every /api/provision/* path. Mounted in
 * a scope of its own, outside the behavior scope (whose behavior.manage
 * gate a machine token cannot pass). Each route checks, before its body
 * is validated, that the request carries a machine principal, that the
 * token has the route's scope, and that the key is in its `allowedKeys`
 * (`*`: any key); a refusal is 403 and says nothing about the request
 * shape. Bodies are checked by JSON schema with the behavior API's strict
 * validator, and every refusal is `{ error: { code, message, field? } }`.
 *
 * With PROVISION_API_ENABLED off they answer 404, as the hook does.
 *
 * The work itself is in provision-apply.ts; it writes through Plugin
 * Admin and the Service writes as `machine:<tokenId>` and audits
 * `provision.apply` / `provision.delete` on the key.
 */

import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { config } from "../../config.js";
import type { CommandReconciler } from "../command-system/reconcile.service.js";
import {
  NON_BLANK_PATTERN,
  installBehaviorRouteValidator,
  renderBehaviorRouteError,
} from "../behavior/behavior-api-error.js";
import { JWKS_PATH } from "../web-core/jwks-route.js";
import { publicBaseUrl } from "../web-core/public-base-url.js";
import { MachineToken } from "./models/machine-token.model.js";
import { viewOfMachineToken, type MachineTokenScope } from "./machine-token.service.js";
import {
  APP_KEY_MAX_LENGTH,
  APP_KEY_PATTERN,
  ProvisionApiError,
  appView,
  applyApp,
  removeApp,
  type ApplyAppBody,
  type ProvisionContext,
} from "./provision-apply.js";

export const PROVISION_API_PREFIX = "/api/provision/v1";

export interface ProvisionRouteDeps {
  /** Plugin Admin's setEnabled / teardown need it; injected as the Service routes' is. */
  reconciler?: CommandReconciler;
  /** Override PROVISION_API_ENABLED for tests. */
  enabled?: boolean;
  /** Override owner ids for tests; production uses config.bot.ownerIds. */
  ownerIds?: readonly string[];
  /** Override the public base URL (WEB_BASE_URL) for tests. */
  baseUrl?: string;
  /** Override "http redirect URLs allowed" (NODE_ENV !== production) for tests. */
  allowHttpRedirect?: boolean;
}

const keyParams = {
  type: "object",
  properties: {
    key: { type: "string", minLength: 1, maxLength: APP_KEY_MAX_LENGTH, pattern: APP_KEY_PATTERN },
  },
  required: ["key"],
  additionalProperties: false,
} as const;

export const applyAppSchema = {
  type: "object",
  properties: {
    plugin: {
      type: "object",
      properties: {
        setupSecretSha256: { type: "string", pattern: "^[0-9a-fA-F]{64}$" },
        enabled: { type: "boolean" },
      },
      required: ["setupSecretSha256", "enabled"],
      additionalProperties: false,
    },
    service: {
      type: "object",
      properties: {
        name: { type: "string", minLength: 1, maxLength: 100, pattern: NON_BLANK_PATTERN },
        redirectPath: { type: "string", minLength: 1, maxLength: 500, pattern: "^/" },
      },
      required: ["name", "redirectPath"],
      additionalProperties: false,
    },
  },
  required: ["plugin"],
  additionalProperties: false,
} as const;

function forbidden(message: string): ProvisionApiError {
  return new ProvisionApiError("forbidden", message);
}

/** The route's gate, before validation: a machine token with `scope`, allowed this key. */
function machineGate(scope: MachineTokenScope, enabled: boolean) {
  return {
    preValidation: async (request: FastifyRequest, reply: FastifyReply) => {
      if (!enabled) return reply.code(404).send({ error: "Not Found" });
      const principal = request.machinePrincipal;
      if (!principal) return reply.code(401).send({ error: "machine token required" });
      if (!principal.scopes.includes(scope)) {
        throw forbidden(`this machine token does not have the ${scope} scope`);
      }
      const key = (request.params as { key?: unknown } | undefined)?.key;
      if (
        typeof key === "string" &&
        !principal.allowedKeys.includes("*") &&
        !principal.allowedKeys.includes(key)
      ) {
        throw forbidden(`this machine token may not provision "${key}"`);
      }
    },
  };
}

export async function registerProvisionRoutes(
  server: FastifyInstance,
  deps: ProvisionRouteDeps = {},
): Promise<void> {
  const enabled = deps.enabled ?? config.provision.apiEnabled;
  const ownerIds = deps.ownerIds ?? config.bot.ownerIds;
  const allowHttpRedirect = deps.allowHttpRedirect ?? config.env !== "production";
  const baseUrl = () => (deps.baseUrl ?? publicBaseUrl()).replace(/\/+$/, "");

  const contextOf = (request: FastifyRequest): ProvisionContext => ({
    actor: `machine:${request.machinePrincipal!.tokenId}`,
    baseUrl: baseUrl(),
    allowHttpRedirect,
    reconciler: deps.reconciler,
  });

  await server.register(async (scope) => {
    installBehaviorRouteValidator(scope);
    scope.setErrorHandler<FastifyError>((error, _request, reply) => {
      if (error instanceof ProvisionApiError) {
        return reply.code(error.statusCode).send(error.toBody());
      }
      return renderBehaviorRouteError(error, reply);
    });

    scope.get(`${PROVISION_API_PREFIX}/whoami`, machineGate("provision.read", enabled), async (request, reply) => {
      const row = await MachineToken.findByPk(request.machinePrincipal!.tokenId);
      if (!row) return reply.code(401).send({ error: "machine token invalid, revoked or expired" });
      const token = viewOfMachineToken(row);
      const issuer = baseUrl();
      return reply.send({
        name: token.name,
        scopes: token.scopes,
        allowedKeys: token.allowedKeys,
        expiresAt: token.expiresAt,
        // a service's first admin: the bot's owners are the people who can log in to it first
        ownerIds: [...ownerIds],
        issuer,
        jwksUrl: `${issuer}${JWKS_PATH}`,
      });
    });

    scope.get(
      `${PROVISION_API_PREFIX}/apps/:key`,
      { ...machineGate("provision.read", enabled), schema: { params: keyParams } },
      async (request, reply) => {
        const { key } = request.params as { key: string };
        const view = await appView(key);
        if (!view.plugin && !view.service) {
          throw new ProvisionApiError("not_found", `nothing is provisioned for "${key}"`);
        }
        return reply.send(view);
      },
    );

    scope.put(
      `${PROVISION_API_PREFIX}/apps/:key`,
      { ...machineGate("provision.write", enabled), schema: { params: keyParams, body: applyAppSchema } },
      async (request, reply) => {
        const { key } = request.params as { key: string };
        const result = await applyApp(key, request.body as ApplyAppBody, contextOf(request));
        return reply.send(result);
      },
    );

    scope.delete(
      `${PROVISION_API_PREFIX}/apps/:key`,
      { ...machineGate("provision.delete", enabled), schema: { params: keyParams } },
      async (request, reply) => {
        const { key } = request.params as { key: string };
        return reply.send(await removeApp(key, contextOf(request)));
      },
    );
  });
}
