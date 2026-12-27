/**
 * Add `plugins.cookieSessionGranted` (#287): the admin's grant of a
 * Cookie Session to a plugin. Defaults to false, so every existing plugin
 * keeps the proxy's strip-every-cookie behaviour until an admin grants it.
 *
 * Idempotent (guarded by describeTable): on a fresh install sync() has
 * already created the column from the model.
 */

import type { MigrationFn } from "umzug";
import type { QueryInterface } from "sequelize";
import { DataTypes } from "sequelize";

const COLUMN = "cookieSessionGranted";

export const up: MigrationFn<QueryInterface> = async ({ context: qi }) => {
  const plugins = await qi.describeTable("plugins");
  if (!plugins[COLUMN]) {
    await qi.addColumn("plugins", COLUMN, {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
  }
};

export const down: MigrationFn<QueryInterface> = async ({ context: qi }) => {
  const plugins = await qi.describeTable("plugins");
  if (plugins[COLUMN]) {
    await qi.removeColumn("plugins", COLUMN);
  }
};
