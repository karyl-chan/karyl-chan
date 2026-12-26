import { config } from "./config.js";
import { initialize } from "./init.js";
import { plugin } from "./plugin.js";

// start() spins up the plugin's HTTP server, and — when
// KARYL_PLUGIN_SETUP_SECRET is set — registers with the bot and begins
// the heartbeat loop. Reads PORT / HOST / BOT_URL / PLUGIN_URL /
// KARYL_PLUGIN_SETUP_SECRET from the environment (see .env.example).
async function main(): Promise<void> {
  // Idempotent initialization on every start: migrate, then the admins
  // from KARYL_ADMIN_DISCORD_IDS. Nothing to run by hand when deploying.
  const state = await initialize({
    dataDir: config.dataDir,
    adminIds: config.adminIds,
  });
  console.log(
    `__PLUGIN_KEY__ initialized: schema v${state.schemaVersion}, ${state.admins.length} admin(s)`,
  );

  const started = await plugin.start();
  if (started.lifecycleState() === "serving_dark") {
    console.log(
      "__PLUGIN_KEY__ is serving dark: /health is live; /health/ready remains not-ready until a setup secret is configured",
    );
    return;
  }
  // start() means the HTTP listener is available. whenReady() is the
  // stronger platform guarantee: registration, transport startup, onStart,
  // and the bot-side ready transition have all completed.
  await started.whenReady();
  console.log("__PLUGIN_KEY__ is ready for dispatch");
}

main().catch((err) => {
  console.error("__PLUGIN_KEY__ failed to start:", err);
  process.exit(1);
});
