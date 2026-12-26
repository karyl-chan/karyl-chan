import type { FastifyInstance } from "fastify";
import type { Client } from "discord.js";
import { config } from "../../config.js";
import { getVerificationKeys } from "../../utils/secrets.js";
import { requireAnyCapability } from "./route-guards.js";
import { avatarUrlFor } from "./message-mapper.js";
import type { DmInboxStore } from "../dm-inbox/dm-inbox.service.js";
import type { CommandReconciler } from "../command-system/reconcile.service.js";
import type { CommandNamespace } from "../command-system/command-namespace.js";
import type { WebhookForwarder } from "../command-system/webhook-forwarder.service.js";

import { registerDmRoutes } from "../dm-inbox/dm-routes.js";
import { registerDiscordRoutes } from "./discord-routes.js";
import { registerGuildsRoutes } from "../guild-management/guilds-routes.js";
import { registerGuildChannelRoutes } from "../guild-management/guild-channel-routes.js";
import { registerGuildManagementRoutes } from "../guild-management/guild-management-routes.js";
import { registerSystemRoutes } from "./system-routes.js";
import { registerAdminManagementRoutes } from "../admin/admin-management-routes.js";
import { registerAdminLoginStatusRoutes } from "../admin/admin-login-status-routes.js";
import { registerAdminSystemSettingsRoutes } from "../admin/admin-system-settings-routes.js";
import { registerBotEventRoutes } from "../bot-events/bot-event-routes.js";
import { registerBehaviorRoutes } from "../behavior/behavior-routes.js";
import { registerLoginTriggerHintRoute } from "../behavior/login-trigger-hint-route.js";
import { registerPluginRoutes } from "../plugin-system/plugin-routes.js";
import { pluginBehaviorActionCatalog } from "../plugin-system/plugin-behavior-actions.js";
import { registerBotFeatureRoutes } from "../feature-toggle/bot-feature-routes.js";
import { registerPluginRpcRoutes } from "../plugin-system/plugin-rpc-routes.js";
import { registerVoiceRpcRoutes } from "../voice/voice-rpc.js";
import { registerVoiceInternalRoutes } from "../voice/voice-internal-routes.js";
import { registerShardForwardRoutes } from "../plugin-system/shard-forward-routes.js";
import { registerMachineTokenRoutes } from "../provisioning/machine-token-routes.js";
import { registerProvisionRoutes } from "../provisioning/provision-routes.js";

/**
 * Dependencies the business modules need to mount their routes. The web
 * server (`createWebServer`) owns the Fastify instance, auth/throttle
 * hooks, auth routes, metrics, and static serving; it delegates all
 * business-module route registration to this single aggregator so it no
 * longer enumerates every module itself (PM-4 module-boundary convergence).
 */
export interface ModuleRouteDeps {
  bot?: Client;
  reconciler?: CommandReconciler;
  /** Shared Discord command namespace; behavior command writes need it. */
  commandNamespace?: CommandNamespace;
  /** The runtime's webhook forwarder; behavior test-fire needs it. */
  webhookForwarder?: WebhookForwarder;
  dmInbox?: DmInboxStore;
  /** Injected DM rate limiter for tests; production uses the singleton. */
  dmLimiter?: { isRateLimited(key: string): boolean };
  /** A plugin RPC's attachment download timeout; tests inject a short one. */
  pluginAttachmentTimeoutMs?: number;
  /** Override owner ids for tests; production uses config.bot.ownerIds. */
  ownerIds?: readonly string[];
  /** Override PROVISION_API_ENABLED for tests. */
  provisionEnabled?: boolean;
}

/**
 * Bot identity route. Feeds the chat composer ("is this me?") and the
 * dashboard, so any of the read capabilities is enough. Only mounted when
 * a Discord client is present.
 */
function registerBotStatusRoute(server: FastifyInstance, bot: Client): void {
  server.get("/api/bot/status", async (request, reply) => {
    if (
      !requireAnyCapability(request, reply, [
        "dm.message",
        "guild.message",
        "guild.manage",
        "system.read",
      ])
    )
      return;
    const ready = bot.isReady();
    const user = ready ? bot.user : null;
    return {
      ready,
      userTag: user?.tag ?? null,
      userId: user?.id ?? null,
      username: user?.username ?? null,
      globalName: user?.globalName ?? null,
      avatarUrl: user ? avatarUrlFor(user.id, user.avatar) : null,
      guildCount: bot.guilds.cache.size,
      uptimeMs: bot.uptime ?? 0,
    };
  });
}

/**
 * Mount every business module's HTTP routes onto the server. Registration
 * order is preserved from the original inline block in server.ts; route
 * matching is path/method based so the order is not load-bearing, but
 * keeping it stable makes the move a pure relocation.
 */
export async function registerModuleRoutes(
  server: FastifyInstance,
  deps: ModuleRouteDeps,
): Promise<void> {
  const { bot, reconciler, commandNamespace, webhookForwarder, dmInbox, dmLimiter, pluginAttachmentTimeoutMs } = deps;

  await registerAdminManagementRoutes(server, {
    bot,
    provisionEnabled: deps.provisionEnabled,
  });
  await registerAdminLoginStatusRoutes(server);
  await registerAdminSystemSettingsRoutes(server);
  await registerBotEventRoutes(server);
  await registerBehaviorRoutes(server, {
    reconciler,
    namespace: commandNamespace,
    forwarder: webhookForwarder,
    plugins: pluginBehaviorActionCatalog,
  });
  // public (under /api/auth/, before sign-in): the login page's hint (#146)
  registerLoginTriggerHintRoute(server);
  await registerPluginRoutes(server, { bot, reconciler, ownerIds: deps.ownerIds });
  await registerPluginRpcRoutes(server, { bot, dmLimiter, attachmentTimeoutMs: pluginAttachmentTimeoutMs });
  await registerVoiceRpcRoutes(server, { bot });
  // Reverse channel from the standalone voice service (PR-2.3 full split).
  // Only meaningful when VOICE_SERVICE_URL is set; the routes self-guard
  // (503 when no shared secret), so they're harmless to mount unconditionally.
  await registerVoiceInternalRoutes(server, {
    bot,
    // Rotation-aware + read per request (not snapshotted at boot) so the
    // SecretProvider's live re-read lets VOICE_HMAC_SECRET be rolled without
    // a synchronized bot+voice restart.
    secrets: () => getVerificationKeys("VOICE_HMAC_SECRET"),
  });
  // Cross-shard forward relay (PR-3.3). Self-guards (503 without a
  // shared secret); harmless to mount in the single-shard default where
  // nothing ever forwards to it.
  await registerShardForwardRoutes(server, {
    secrets: () => {
      const s = config.shard.hmacSecret;
      return s ? [s] : [];
    },
  });
  await registerBotFeatureRoutes(server, { bot });
  // Owner-only machine token management (ADR 0005); 404 while
  // PROVISION_API_ENABLED is off.
  await registerMachineTokenRoutes(server, {
    ownerIds: deps.ownerIds,
    enabled: deps.provisionEnabled,
  });
  // The machine setup channel itself (#289); the auth hook lets only a
  // machine token reach it, and it answers 404 while the API is off.
  await registerProvisionRoutes(server, {
    reconciler,
    ownerIds: deps.ownerIds,
    enabled: deps.provisionEnabled,
  });

  if (bot) {
    registerBotStatusRoute(server, bot);
    await registerDmRoutes(server, { bot, inbox: dmInbox });
    await registerDiscordRoutes(server, { bot });
    await registerGuildsRoutes(server, { bot });
    await registerGuildChannelRoutes(server, { bot });
    await registerGuildManagementRoutes(server, { bot });
    await registerSystemRoutes(server, { bot, dmInbox });
  } else {
    await registerSystemRoutes(server, { dmInbox });
  }
}
