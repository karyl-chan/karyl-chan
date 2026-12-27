/**
 * Machine token admin routes (ADR 0005), owner only:
 *
 *   GET    /api/machine-tokens      — every token (revoked and expired ones too)
 *   POST   /api/machine-tokens      — issue one; the plaintext is in this answer only
 *   DELETE /api/machine-tokens/:id  — revoke it (the row stays)
 *
 * Besides requireOwner, these refuse a bot with no owner configured: there
 * the auth hook hands every request the synthetic `"dev"` user and
 * isOwnerRequest stands aside, so anyone could issue tokens.
 *
 * With PROVISION_API_ENABLED off they answer 404, as /api/provision/* does.
 *
 * Audited as `machine_token.create` / `machine_token.revoke` on the
 * token's id, with its name, scopes and keys — never its plaintext or hash.
 */

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { config } from "../../config.js";
import { recordAudit } from "../admin/admin-audit.service.js";
import { requireOwner } from "../web-core/route-guards.js";
import {
  MachineTokenInputError,
  createMachineToken,
  listMachineTokens,
  parseMachineTokenInput,
  revokeMachineToken,
} from "./machine-token.service.js";

export interface MachineTokenRoutesOptions {
  /** Override owner ids for tests; production uses config.bot.ownerIds. */
  ownerIds?: readonly string[];
  /** Override PROVISION_API_ENABLED for tests. */
  enabled?: boolean;
}

export async function registerMachineTokenRoutes(
  server: FastifyInstance,
  options: MachineTokenRoutesOptions = {},
): Promise<void> {
  const ownerIds = options.ownerIds ?? config.bot.ownerIds;
  const enabled = options.enabled ?? config.provision.apiEnabled;

  /** The route's gate; false when it already answered. */
  const gate = (request: FastifyRequest, reply: FastifyReply): boolean => {
    if (!enabled) {
      reply.code(404).send({ error: "Not Found" });
      return false;
    }
    if (ownerIds.length === 0 || request.authUserId === "dev") {
      reply.code(403).send({
        error: "machine tokens need a bot owner (set BOT_OWNER_IDS)",
      });
      return false;
    }
    return requireOwner(request, reply, ownerIds, "manage machine tokens");
  };

  server.get("/api/machine-tokens", async (request, reply) => {
    if (!gate(request, reply)) return;
    return { tokens: await listMachineTokens() };
  });

  server.post("/api/machine-tokens", async (request, reply) => {
    if (!gate(request, reply)) return;
    let input;
    try {
      input = parseMachineTokenInput(request.body);
    } catch (err) {
      if (err instanceof MachineTokenInputError) {
        reply.code(400).send({ error: err.message, field: err.field });
        return;
      }
      throw err;
    }
    const ownerId = request.authUserId!;
    const { token, plaintext } = await createMachineToken(input, ownerId);
    await recordAudit(ownerId, "machine_token.create", String(token.id), {
      name: token.name,
      scopes: token.scopes,
      allowedKeys: token.allowedKeys,
    });
    reply.code(201);
    return { token, plaintext };
  });

  server.delete<{ Params: { id: string } }>(
    "/api/machine-tokens/:id",
    async (request, reply) => {
      if (!gate(request, reply)) return;
      const id = Number(request.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        reply.code(400).send({ error: "id must be a positive integer" });
        return;
      }
      const result = await revokeMachineToken(id);
      if (!result) {
        reply.code(404).send({ error: "machine token not found" });
        return;
      }
      if (result.changed) {
        await recordAudit(
          request.authUserId!,
          "machine_token.revoke",
          String(id),
          {
            name: result.token.name,
            scopes: result.token.scopes,
            allowedKeys: result.token.allowedKeys,
          },
        );
      }
      return { token: result.token };
    },
  );
}
