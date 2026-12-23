import type { Db } from '../db';

export async function getPublicBranding(database: Db): Promise<{ koperasiName: string }> {
  const row = await database
    .query("SELECT value FROM settings WHERE key = 'koperasiName'")
    .get<{ value: string }>();
  return {
    koperasiName: row?.value?.trim() || 'Koperasi',
  };
}

export const SENSITIVE_SETTINGS_KEYS = new Set(['waWebhookToken']);
export const REDACTED_SETTING_VALUE = '[REDACTED]';

export function redactSensitiveSettings(map: Record<string, string>): Record<string, string> {
  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(map)) {
    if (SENSITIVE_SETTINGS_KEYS.has(key)) {
      sanitized[key] = value ? REDACTED_SETTING_VALUE : '';
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export async function getAllSettings(
  database: Db,
  options: { canManageSecrets?: boolean } = {}
): Promise<Record<string, string>> {
  const settingsArray = (await database.query("SELECT * FROM settings").all()) as {
    key: string;
    value: string;
  }[];

  const settingsObj: Record<string, string> = {};
  let hasWaWebhookToken = false;
  for (const s of settingsArray) {
    if (SENSITIVE_SETTINGS_KEYS.has(s.key)) {
      if (s.key === 'waWebhookToken' && s.value.trim().length > 0) {
        hasWaWebhookToken = true;
      }
      // Never expose raw secret tokens in GET /settings responses
      continue;
    }
    settingsObj[s.key] = s.value;
  }

  // Fallback to environment variables if not yet saved in database
  if (settingsObj.waNotificationEnabled === undefined && process.env.WA_NOTIFICATION_ENABLED !== undefined) {
    settingsObj.waNotificationEnabled = process.env.WA_NOTIFICATION_ENABLED;
  }
  if (!settingsObj.waWebhookUrl && process.env.WA_WEBHOOK_URL) {
    settingsObj.waWebhookUrl = process.env.WA_WEBHOOK_URL;
  }
  if (!hasWaWebhookToken && process.env.WA_WEBHOOK_TOKEN?.trim()) {
    hasWaWebhookToken = true;
  }
  if (!settingsObj.waNotificationTarget && process.env.WA_NOTIFICATION_TARGET) {
    settingsObj.waNotificationTarget = process.env.WA_NOTIFICATION_TARGET;
  }

  if (options.canManageSecrets) {
    settingsObj.waWebhookTokenConfigured = hasWaWebhookToken ? 'true' : 'false';
  }

  return settingsObj;
}

export async function updateAllSettings(
  database: Db,
  data: Record<string, unknown>
): Promise<{ beforeMap: Record<string, string>; afterMap: Record<string, string> }> {
  const currentSettings = (await database.query("SELECT * FROM settings").all()) as {
    key: string;
    value: string;
  }[];

  const beforeMap: Record<string, string> = {};
  for (const s of currentSettings) {
    beforeMap[s.key] = s.value;
  }

  const upsert = database.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value"
  );

  const afterMap: Record<string, string> = {};
  await database.transaction(async () => {
    for (const [key, value] of Object.entries(data)) {
      const valStr = String(value);
      // Preserve existing secret token when UI submits empty or redacted placeholder
      if (
        SENSITIVE_SETTINGS_KEYS.has(key) &&
        (valStr.trim() === '' || valStr === REDACTED_SETTING_VALUE) &&
        beforeMap[key]
      ) {
        continue;
      }
      afterMap[key] = valStr;
      await upsert.run(key, valStr);
    }
  })();

  return {
    beforeMap: redactSensitiveSettings(beforeMap),
    afterMap: redactSensitiveSettings(afterMap),
  };
}
