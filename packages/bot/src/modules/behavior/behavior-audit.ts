/**
 * Behavior writes → admin_audit_log (#98). Every write route records one
 * entry after its change is committed; the hash chain makes the trail
 * tamper-evident.
 *
 * Actions are `behavior.<thing>.<verb>`; targets name the row
 * (`behavior:<id>`, `command:<id>`, `group:<name>`, `location:<key>` —
 * a Message Trigger Location, `service:<id>`, `target:<key>` — a Behavior
 * Target).
 * Contexts carry what changed — never a webhook secret, never a webhook
 * URL in plaintext (a URL often embeds a token): see webhookAuditView.
 */

import type { FastifyRequest } from "fastify";
import { recordAudit } from "../admin/admin-audit.service.js";
import { botEventLog } from "../bot-events/bot-event-log.js";

export type BehaviorAuditAction =
  | "behavior.create"
  | "behavior.update"
  | "behavior.delete"
  | "behavior.reorder"
  | "behavior.webhook_secret.rotate"
  | "behavior.group_members.replace"
  | "behavior.dm_allowlist.replace"
  | "behavior.target.create"
  | "behavior.target.delete"
  | "behavior.command.create"
  | "behavior.command.update"
  | "behavior.command.delete"
  | "behavior.command.resync"
  | "behavior.command.convert"
  | "behavior.system.trigger"
  | "behavior.trigger.convert"
  | "behavior.service.create"
  | "behavior.service.update"
  | "behavior.service.delete"
  | "behavior.service.trigger"
  | "behavior.service.machine_managed";

/**
 * Who made a write: the request (its signed-in admin, `authUserId`), or an
 * explicit actor id — `machine:<tokenId>` for the provisioning API (#289).
 */
export type BehaviorWriteActor = FastifyRequest | string;

function actorIdOf(actor: BehaviorWriteActor): string {
  return typeof actor === "string" ? actor : (actor.authUserId ?? "unknown");
}

/**
 * Record one behavior write. Never throws: it runs after the write is
 * committed (and, for commands, registered with Discord), so failing the
 * request here would report as failed a change that took effect. The
 * audit observes, it does not veto — recordAudit already logs its own DB
 * failures; anything else is logged here as an error.
 */
export async function auditBehaviorWrite(
  actor: BehaviorWriteActor,
  action: BehaviorAuditAction,
  target: string,
  context: Record<string, unknown>,
): Promise<void> {
  try {
    await recordAudit(actorIdOf(actor), action, target, context);
  } catch (err) {
    botEventLog.record(
      "error",
      "error",
      `behavior audit write failed: ${action} ${target} (${err instanceof Error ? err.message : String(err)})`,
      { action, target },
    );
  }
}
