/**
 * Returns a safe relative URL for protected uploads without appending auth tokens to query strings.
 * Authentication for `/uploads/*` relies on HttpOnly SameSite=Strict cookies (or Authorization header
 * when fetched via JS), preventing tokens from leaking into browser history, Referer headers, or server logs.
 */
export function getAuthenticatedFileUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  // Block dangerous URI schemes and external URLs for uploaded attachments
  if (!trimmed.startsWith('/uploads/')) {
    return '';
  }

  // Strip any accidental query/fragment parameters
  const cleanPath = trimmed.split(/[?#]/)[0];
  return cleanPath;
}
