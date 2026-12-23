import type { Migration } from "./types";

/**
 * Migration 0055: Relax refresh_token_blacklist.admin_id foreign key constraint
 *
 * refresh_token_blacklist is shared by both admin and member/employee refresh token
 * rotation and logout revocation. Dropping the FK constraint to admins(id) allows
 * member/employee refresh token JTIs to be recorded without violating FK constraints.
 */
export function createRelaxRefreshBlacklistFkMigration(db: {
  run: (q: string, args?: unknown[]) => Promise<void>;
}): Migration {
  return {
    name: "0055_relax_refresh_blacklist_fk",
    async up() {
      await db.run(
        `ALTER TABLE refresh_token_blacklist DROP CONSTRAINT IF EXISTS refresh_token_blacklist_admin_id_fkey`
      );
    },
  };
}
