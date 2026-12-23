export type UploadCategory = 'loans' | 'savings' | 'documents' | 'feedbacks';

const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9._-]+$/;

/**
 * Matches the sanitization applied in server/routes/upload.ts when generating upload filenames.
 */
export function sanitizeOwnerId(ownerId: string): string {
  return String(ownerId || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parses and validates that a URL is a strict relative upload path under an allowed category:
 * `/uploads/<category>/<safeFilename>`
 *
 * Rejects external URLs (http:, https:, javascript:, data:, etc.), protocol-relative URLs (//),
 * path traversal (..), backslashes, query strings, fragments, whitespace, and nested paths.
 */
export function parseSafeUploadUrl(
  rawUrl: string,
  allowedCategories: readonly UploadCategory[]
): { category: UploadCategory; filename: string } | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return null;
  if (!trimmed.startsWith('/uploads/')) return null;
  if (/[?#\\\s]/.test(trimmed)) return null;

  const segments = trimmed.split('/');
  // Expected: ['', 'uploads', '<category>', '<filename>']
  if (segments.length !== 4) return null;

  const [, prefix, category, filename] = segments;
  if (prefix !== 'uploads') return null;
  if (!allowedCategories.includes(category as UploadCategory)) return null;
  if (!filename || filename === '.' || filename === '..' || filename.includes('..')) return null;
  if (!SAFE_FILENAME_REGEX.test(filename)) return null;

  return { category: category as UploadCategory, filename };
}

/**
 * Verifies whether an uploaded filename was generated for `ownerId` by `server/routes/upload.ts`:
 * `<timestamp>_<safeOwnerId>_<8-hex-uuid>_<safeOriginalName>`
 */
export function isUploadFilenameOwnedBy(filename: string, ownerId: string): boolean {
  const safeOwnerId = sanitizeOwnerId(ownerId);
  if (!safeOwnerId || !filename) return false;
  const pattern = new RegExp(`^\\d+_${escapeRegExp(safeOwnerId)}_[a-f0-9]{8}_[a-zA-Z0-9._-]+$`);
  return pattern.test(filename);
}

/**
 * Validates an upload URL against allowed categories and (optionally) binds it to `ownerId`.
 */
export function validateUploadUrl(
  rawUrl: string,
  allowedCategories: readonly UploadCategory[],
  ownerId?: string
): { valid: true; normalizedUrl: string; filename: string } | { valid: false; message: string } {
  const parsed = parseSafeUploadUrl(rawUrl, allowedCategories);
  if (!parsed) {
    return {
      valid: false,
      message: 'URL lampiran tidak valid. Gunakan file yang diunggah melalui sistem.',
    };
  }

  if (ownerId !== undefined && !isUploadFilenameOwnedBy(parsed.filename, ownerId)) {
    return {
      valid: false,
      message: 'Lampiran bukan milik Anda atau tidak sesuai dengan pengunggah.',
    };
  }

  return {
    valid: true,
    normalizedUrl: `/uploads/${parsed.category}/${parsed.filename}`,
    filename: parsed.filename,
  };
}
