/**
 * Machine-managed data (#289, ADR 0005; migration 019): `plugins` and `services` gain
 *
 *   machineManaged  BOOLEAN NOT NULL DEFAULT false — true when the
 *                   provisioning API (/api/provision/v1) may change or
 *                   remove the row; set by that API on what it creates,
 *                   or by the owner handing an existing row over
 *
 * Both tables already exist on a long-lived DB; `services` is new in
 * #126 and comes from sync(), which on a fresh DB already includes the
 * column — hence the existence checks (they also make a re-run a no-op).
 */

import type { MigrationFn } from "umzug";
import { DataTypes, type QueryInterface } from "sequelize";

const TABLES = ["plugins", "services"] as const;
const COLUMN = "machineManaged";

async function columnsOf(
  qi: QueryInterface,
  table: string,
): Promise<Record<string, unknown> | null> {
  try {
    return await qi.describeTable(table);
  } catch {
    return null;
  }
}

export const up: MigrationFn<QueryInterface> = async ({ context: qi }) => {
  for (const table of TABLES) {
    const columns = await columnsOf(qi, table);
    if (columns && !(COLUMN in columns)) {
      await qi.addColumn(table, COLUMN, {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
  }
};

export const down: MigrationFn<QueryInterface> = async ({ context: qi }) => {
  for (const table of [...TABLES].reverse()) {
    const columns = await columnsOf(qi, table);
    if (columns && COLUMN in columns) await qi.removeColumn(table, COLUMN);
  }
};
