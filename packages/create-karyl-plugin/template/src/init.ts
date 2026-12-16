import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Start-up initialization, run on EVERY start and safe to run again:
// first migrate, then make sure the admins from KARYL_ADMIN_DISCORD_IDS
// exist. Deploying never needs `exec` or `compose run`.
//
// The state here is a small JSON file so the starter has no database. When
// you add one (needs.postgres in karyl-service.json), keep the same order:
// run your migrations, then upsert the admins.

export interface State {
  /** How many entries of MIGRATIONS have been applied. */
  schemaVersion: number;
  /** Discord ids of this service's admins. */
  admins: string[];
}

/** Applied in order, each exactly once. Only ever append. */
const MIGRATIONS: Array<(state: State) => void> = [
  // 1: the admin list.
  (state) => {
    state.admins ??= [];
  },
];

let current: State | null = null;

/** The state `initialize` produced. */
export function state(): State {
  if (!current) throw new Error("initialize() has not run");
  return current;
}

export async function initialize(options: {
  dataDir: string;
  adminIds: readonly string[];
}): Promise<State> {
  await mkdir(options.dataDir, { recursive: true });
  const file = join(options.dataDir, "state.json");

  let loaded: State;
  try {
    loaded = JSON.parse(await readFile(file, "utf8")) as State;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    loaded = { schemaVersion: 0, admins: [] };
  }

  // 1. Migrate.
  while (loaded.schemaVersion < MIGRATIONS.length) {
    MIGRATIONS[loaded.schemaVersion](loaded);
    loaded.schemaVersion += 1;
  }

  // 2. Admins from the environment (added, never removed here).
  for (const id of options.adminIds) {
    if (!loaded.admins.includes(id)) loaded.admins.push(id);
  }

  // Write atomically, so a crash mid-write never leaves half a file.
  const tmp = `${file}.tmp`;
  await writeFile(tmp, `${JSON.stringify(loaded, null, 2)}\n`, "utf8");
  await rename(tmp, file);

  current = loaded;
  return loaded;
}
