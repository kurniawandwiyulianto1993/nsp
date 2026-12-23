/**
 * In-memory access token store.
 *
 * Access tokens are intentionally kept in JS memory only (never persisted to localStorage)
 * to mitigate token exfiltration via XSS or browser storage inspection.
 * Session persistence across page reloads relies on HttpOnly SameSite=Strict refresh cookies.
 */

let adminAccessToken: string | null = null;
let memberAccessToken: string | null = null;

function scrubLegacyLocalStorageTokens(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem('token');
    localStorage.removeItem('memberToken');
    localStorage.removeItem('portal_token');
  } catch {
    // ignore storage access errors
  }
}

export function getAdminToken(): string | null {
  return adminAccessToken;
}

export function setAdminToken(token: string | null): void {
  adminAccessToken = token && token.trim() ? token : null;
  scrubLegacyLocalStorageTokens();
}

export function clearAdminToken(): void {
  adminAccessToken = null;
  scrubLegacyLocalStorageTokens();
}

export function getMemberToken(): string | null {
  return memberAccessToken;
}

export function setMemberToken(token: string | null): void {
  memberAccessToken = token && token.trim() ? token : null;
  scrubLegacyLocalStorageTokens();
}

export function clearMemberToken(): void {
  memberAccessToken = null;
  scrubLegacyLocalStorageTokens();
}
