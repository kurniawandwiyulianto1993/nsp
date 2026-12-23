import type { Migration } from "./types";

/**
 * Migration 0054: Harden SSO auto-register defaults.
 * - Ensures ssoAllowedDomains setting exists (empty by default).
 * - Disables ssoAutoRegister when no allowed domain whitelist is configured.
 */
export function createHardenSsoAutoRegisterMigration(db: {
  run: (q: string, args?: unknown[]) => Promise<void>;
}): Migration {
  return {
    name: "0054_harden_sso_auto_register",
    async up() {
      await db.run(
        `INSERT INTO settings (key, value) VALUES ('ssoAllowedDomains', '') ON CONFLICT (key) DO NOTHING`
      );
      await db.run(
        `UPDATE settings
         SET value = 'false'
         WHERE key = 'ssoAutoRegister'
           AND value = 'true'
           AND NOT EXISTS (
             SELECT 1 FROM settings
             WHERE key = 'ssoAllowedDomains' AND TRIM(value) <> ''
           )`
      );
    },
  };
}
