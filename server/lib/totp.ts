import { verifySync, generateSync, generateURI, generateSecret as otplibGenerateSecret } from "otplib";
import crypto from "node:crypto";

/** Default TOTP issuer name displayed in authenticator apps. */
const ISSUER = "KoperasiApp";

/** Number of recovery codes to generate by default. */
const DEFAULT_RECOVERY_CODE_COUNT = 8;

/** Length of each recovery code (4 bytes → 8 hex characters). */
const RECOVERY_CODE_BYTES = 4;

/** TOTP configuration: 6 digits, 30-second window, SHA1. */
const OPTIONS = {
  window: 1, // Allow tokens from adjacent time windows
};

/**
 * Generate a random base32 secret for TOTP enrollment (20 bytes).
 * otplib uses base32 encoding by default.
 */
export function generateSecret(): string {
  return otplibGenerateSecret();
}

/**
 * Verify a TOTP token against the stored secret.
 * Returns true if the token matches within the configured window.
 */
export function verifyToken(secret: string, token: string): boolean {
  try {
    const result = verifySync({ token, secret, ...OPTIONS });
    return result.valid === true;
  } catch {
    return false;
  }
}

/**
 * Generate recovery codes as an array of uppercase hex strings.
 * Recovery codes are single-use and can be used to disable 2FA if the user loses access to their authenticator app.
 */
export function generateRecoveryCodes(count: number = DEFAULT_RECOVERY_CODE_COUNT): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(RECOVERY_CODE_BYTES);
    codes.push(bytes.toString("hex").toUpperCase());
  }
  return codes;
}

/**
 * Generate an otpauth:// URL for QR code display.
 * This URL can be encoded as a QR code and scanned by authenticator apps (Google Authenticator, Authy, etc.).
 */
export function totpUrl(secret: string, email: string): string {
  // otplib v13 expects an object parameter with issuer, label, secret
  return generateURI({
    issuer: ISSUER,
    label: email,
    secret,
  });
}

/**
 * Generate a valid TOTP token for testing purposes.
 * This is useful in tests where you need to simulate an authenticator app.
 */
export function generateValidToken(secret: string): string {
  return generateSync({ secret });
}

const RECOVERY_HASH_PREFIX = "sha256:";

/**
 * Hash a recovery code with SHA-256 before storing in the database.
 */
export function hashRecoveryCode(code: string): string {
  const normalized = code.trim().toUpperCase();
  const digest = crypto.createHash("sha256").update(normalized).digest("hex");
  return `${RECOVERY_HASH_PREFIX}${digest}`;
}

/**
 * Hash an array of plaintext recovery codes for safe DB storage.
 */
export function hashRecoveryCodes(codes: string[]): string[] {
  return codes.map((code) => hashRecoveryCode(code));
}

function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verify a candidate recovery code against stored hashed (or legacy plaintext) codes
 * and remove the matched code so recovery codes are strictly single-use.
 */
export function consumeRecoveryCode(
  storedCodesJson: string | null | undefined,
  candidateCode: string
): { valid: boolean; remainingCodes: string[] } {
  if (!storedCodesJson || !candidateCode || !candidateCode.trim()) {
    return { valid: false, remainingCodes: [] };
  }

  let stored: string[];
  try {
    const parsed = JSON.parse(storedCodesJson);
    if (!Array.isArray(parsed)) {
      return { valid: false, remainingCodes: [] };
    }
    stored = parsed.filter((c): c is string => typeof c === "string");
  } catch {
    return { valid: false, remainingCodes: [] };
  }

  const normalizedCandidate = candidateCode.trim().toUpperCase();
  const candidateHash = hashRecoveryCode(normalizedCandidate);

  let matchedIndex = -1;
  for (let i = 0; i < stored.length; i++) {
    const entry = stored[i];
    const isMatch = entry.startsWith(RECOVERY_HASH_PREFIX)
      ? safeStringEqual(entry, candidateHash)
      : safeStringEqual(entry.toUpperCase(), normalizedCandidate);
    if (isMatch && matchedIndex === -1) {
      matchedIndex = i;
    }
  }

  if (matchedIndex === -1) {
    return { valid: false, remainingCodes: stored };
  }

  const remainingCodes = stored.filter((_, idx) => idx !== matchedIndex);
  return { valid: true, remainingCodes };
}
