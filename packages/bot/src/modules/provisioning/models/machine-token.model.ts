import { DataTypes } from "sequelize";
import { sequelize } from "../../../db.js";

/**
 * machine_tokens：機器 token（ADR 0005）—— owner 在後台發給 agent 或 CI
 * 的身分，只能進 `/api/provision/*`。
 *
 *   - tokenHash：明文的 sha256（`hashToken`），明文只在建立時回傳一次
 *   - displayPrefix：明文前 8 碼，給列表辨認用
 *   - scopes / allowedKeys：JSON 文字陣列（同 plugins.approvedRpcScopes，
 *     存原始 JSON 文字，跨引擎比對穩定）
 *   - revokedAt：撤銷不刪列，稽核與列表都還看得到
 *
 * 新表由 sync() 建立，不需要 migration。
 */
export const MachineToken = sequelize.define(
  "MachineToken",
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    name: { type: DataTypes.STRING, allowNull: false },
    tokenHash: { type: DataTypes.STRING, allowNull: false, unique: true },
    displayPrefix: { type: DataTypes.STRING, allowNull: false },
    scopes: { type: DataTypes.TEXT, allowNull: false },
    allowedKeys: { type: DataTypes.TEXT, allowNull: false },
    createdBy: { type: DataTypes.STRING, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    lastUsedAt: { type: DataTypes.DATE, allowNull: true },
    lastUsedIp: { type: DataTypes.STRING, allowNull: true },
    revokedAt: { type: DataTypes.DATE, allowNull: true },
  },
  {
    tableName: "machine_tokens",
    timestamps: false,
  },
);

export type MachineTokenModel = InstanceType<typeof MachineToken>;
