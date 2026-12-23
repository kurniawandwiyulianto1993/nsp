import type { Migration } from "./types";

/**
 * Migration 0053: Add token_version column to admins table.
 * Incremented when revoking all sessions for an admin (e.g. refresh token reuse detection)
 * so all previously issued refresh tokens are immediately invalidated without deleting
 * refresh_token_blacklist history.
 */
export function createAddAdminTokenVersionMigration(db: {
  run: (q: string, args?: unknown[]) => Promise<void>;
}): Migration {
  return {
    name: "0053_add_admin_token_version",
    async up() {
      await db.run(
        `ALTER TABLE admins ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0`
      );
    },
  };
}
