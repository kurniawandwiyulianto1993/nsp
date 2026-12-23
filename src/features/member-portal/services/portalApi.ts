export interface PortalApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
}

export interface PortalRequestOptions extends RequestInit {
  /** Override token portal secara eksplisit; jika tidak diisi, diambil dari storage. */
  token?: string | null;
  /** Lewati penyisipan header Authorization dan penanganan 401 (mis. endpoint login). */
  skipAuth?: boolean;
}

import { getMemberToken, clearMemberToken } from '../../../lib/tokenStore';

const PREVIEW_TOKEN_KEY = 'memberPreviewToken';

let unauthorizedHandler: (() => void) | null = null;

/**
 * Mendaftarkan callback global saat token portal menerima respons 401 Unauthorized.
 */
export function setPortalUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

/**
 * Membaca token portal aktif (memberToken atau memberPreviewToken).
 */
export function getPortalToken(explicitToken?: string | null): string | null {
  if (explicitToken !== undefined) return explicitToken;
  if (typeof window === 'undefined') return null;
  return (
    getMemberToken() ||
    sessionStorage.getItem(PREVIEW_TOKEN_KEY) ||
    null
  );
}

function clearPortalSessionTokens(): void {
  clearMemberToken();
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(PREVIEW_TOKEN_KEY);
}

async function request<T = unknown>(
  path: string,
  options: PortalRequestOptions = {}
): Promise<PortalApiResponse<T>> {
  const { token: explicitToken, skipAuth = false, headers: customHeaders, ...init } = options;
  const headers = new Headers(customHeaders);

  if (!skipAuth) {
    const token = getPortalToken(explicitToken);
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(path, {
    credentials: 'include',
    ...init,
    headers,
  });

  if (res.status === 401 && !skipAuth) {
    clearPortalSessionTokens();
    unauthorizedHandler?.();
  }

  let parsed: PortalApiResponse<T> | null = null;
  try {
    parsed = (await res.json()) as PortalApiResponse<T>;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    return {
      success: false,
      message:
        parsed?.message ||
        res.statusText ||
        (res.status === 401 ? 'Sesi telah berakhir. Silakan masuk kembali.' : 'Permintaan gagal'),
      data: parsed?.data,
    };
  }

  if (parsed && typeof parsed === 'object') {
    return parsed;
  }

  return { success: true };
}

function requestWithJsonBody<T = unknown>(
  method: 'POST' | 'PATCH',
  path: string,
  body?: unknown,
  options?: PortalRequestOptions
) {
  const headers = new Headers(options?.headers);
  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return request<T>(path, {
    ...options,
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

export const portalApi = {
  request,

  get: <T = unknown>(path: string, options?: PortalRequestOptions) =>
    request<T>(path, { ...options, method: 'GET' }),

  post: <T = unknown>(path: string, body?: unknown, options?: PortalRequestOptions) =>
    requestWithJsonBody<T>('POST', path, body, options),

  patch: <T = unknown>(path: string, body?: unknown, options?: PortalRequestOptions) =>
    requestWithJsonBody<T>('PATCH', path, body, options),

  delete: <T = unknown>(path: string, options?: PortalRequestOptions) =>
    request<T>(path, { ...options, method: 'DELETE' }),

  upload: <T = unknown>(path: string, formData: FormData, options?: PortalRequestOptions) =>
    request<T>(path, {
      ...options,
      method: 'POST',
      body: formData,
    }),
};
