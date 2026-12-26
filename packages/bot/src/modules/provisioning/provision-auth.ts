/**
 * The auth gate of the machine setup channel, /api/provision/* (ADR 0005).
 * The web server's onRequest hook calls it for those paths before its dev
 * bypass, so a bot with no owner still never hands them the synthetic
 * admin.
 *
 * Only a machine token gets in: it sets `request.machinePrincipal` and
 * nothing else (no authUserId, no capabilities), so it passes no
 * requireCapability / requireOwner. In order:
 *
 *   - channel off (PROVISION_API_ENABLED)      → 404
 *   - too many failures from this client       → 429
 *   - client outside PROVISION_API_ALLOWED_CIDRS → 403 (counts as a failure)
 *   - no valid, unrevoked, unexpired kcm_ token → 401 (counts as a failure)
 */

import type { FastifyReply, FastifyRequest } from "fastify";
import { RateLimiter } from "../../utils/rate-limiter.js";
import {
  addressInCidrs,
  type AllowlistEntry,
} from "../../utils/webhook-allowlist.js";
import { clientKey } from "../web-core/client-throttle.js";
import {
  MACHINE_TOKEN_PREFIX,
  verifyMachineToken,
  type MachinePrincipal,
} from "./machine-token.service.js";

declare module "fastify" {
  interface FastifyRequest {
    /**
     * Set on /api/provision/* requests after a machine token (ADR 0005)
     * is verified. Never alongside authUserId / authCapabilities: a
     * machine token passes no admin or owner gate.
     */
    machinePrincipal?: MachinePrincipal;
  }
}

export function isProvisionPath(path: string): boolean {
  return path === "/api/provision" || path.startsWith("/api/provision/");
}

export interface ProvisionGateOptions {
  enabled: boolean;
  /** Empty: any client address. */
  allowedCidrs: readonly AllowlistEntry[];
}

/** Failed authentications allowed per client IP per minute. */
export const PROVISION_AUTH_FAILURES_PER_MINUTE = 10;

export type ProvisionGate = (
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<void>;

/**
 * A gate with its own failure limiter. It either answers (404 / 429 / 403
 * / 401) or sets `request.machinePrincipal` and leaves the reply alone.
 */
export function createProvisionGate(options: ProvisionGateOptions): ProvisionGate {
  const failures = new RateLimiter({
    windowMs: 60_000,
    max: PROVISION_AUTH_FAILURES_PER_MINUTE,
  });
  return async (request, reply) => {
    if (!options.enabled) {
      reply.code(404).send({ error: "Not Found" });
      return;
    }
    const failKey = `provision-auth:${clientKey(request)}`;
    if (failures.isAtLimit(failKey)) {
      reply.code(429).send({ error: "Too many failed attempts, slow down" });
      return;
    }
    const refuse = (code: 401 | 403, error: string) => {
      failures.isRateLimited(failKey);
      reply.code(code).send({ error });
    };
    if (
      options.allowedCidrs.length > 0 &&
      !addressInCidrs(options.allowedCidrs, request.ip)
    ) {
      refuse(403, "this address may not use the provisioning API");
      return;
    }
    const header = request.headers.authorization;
    const token = header?.startsWith(`Bearer ${MACHINE_TOKEN_PREFIX}`)
      ? header.slice(7)
      : null;
    const principal = token ? await verifyMachineToken(token, request.ip) : null;
    if (!principal) {
      refuse(401, "machine token invalid, revoked or expired");
      return;
    }
    request.machinePrincipal = principal;
  };
}
