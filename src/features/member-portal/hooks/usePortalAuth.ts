import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { portalApi, setPortalUnauthorizedHandler } from '../services/portalApi';
import { getMemberToken, setMemberToken as setStoredMemberToken, clearMemberToken } from '../../../lib/tokenStore';

export const PREVIEW_TOKEN_KEY = 'memberPreviewToken';
export const PREVIEW_NAME_KEY = 'memberPreviewName';
export const PREVIEW_RETURN_KEY = 'memberPreviewReturn';
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

export function readPortalToken(): string | null {
  return (
    (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(PREVIEW_TOKEN_KEY) : null) ||
    getMemberToken()
  );
}

export function usePortalAuth() {
  const navigate = useNavigate();
  const [isPreview] = useState(() => !!sessionStorage.getItem(PREVIEW_TOKEN_KEY));
  const [previewName] = useState(() => sessionStorage.getItem(PREVIEW_NAME_KEY) || '');
  const [memberToken, setMemberToken] = useState<string | null>(() => readPortalToken());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const googleBtnRef = useRef<HTMLDivElement>(null);

  const clearPreviewSession = useCallback(() => {
    sessionStorage.removeItem(PREVIEW_TOKEN_KEY);
    sessionStorage.removeItem(PREVIEW_NAME_KEY);
    sessionStorage.removeItem(PREVIEW_RETURN_KEY);
  }, []);

  const exitPreview = useCallback(() => {
    const returnTo = sessionStorage.getItem(PREVIEW_RETURN_KEY) || '/members';
    clearPreviewSession();
    setMemberToken(null);
    navigate(returnTo);
  }, [clearPreviewSession, navigate]);

  const completeMemberLogin = useCallback(
    (token: string) => {
      clearPreviewSession();
      setStoredMemberToken(token);
      setMemberToken(token);
      setError('');
    },
    [clearPreviewSession]
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      clearPreviewSession();
      const res = await portalApi.post<{ token: string }>(
        '/api/v1/member-auth/login',
        { email, password },
        { skipAuth: true }
      );

      if (res.success && res.data?.token) {
        completeMemberLogin(res.data.token);
      } else {
        setError(res.message || 'Login gagal');
      }
    } catch {
      setError('Terjadi kesalahan jaringan');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleCredential = useCallback(
    async (response: { credential: string }) => {
      setLoading(true);
      setError('');
      try {
        clearPreviewSession();
        const res = await portalApi.post<{ token: string }>(
          '/api/v1/member-auth/google',
          { credential: response.credential },
          { skipAuth: true, credentials: 'include' }
        );

        if (res.success && res.data?.token) {
          completeMemberLogin(res.data.token);
        } else {
          setError(
            res.message ||
              'Email Google tidak terdaftar sebagai akses portal. Hubungi pengurus.'
          );
        }
      } catch {
        setError('Terjadi kesalahan jaringan');
      } finally {
        setLoading(false);
      }
    },
    [clearPreviewSession, completeMemberLogin]
  );

  useEffect(() => {
    setPortalUnauthorizedHandler(() => {
      clearPreviewSession();
      clearMemberToken();
      setMemberToken(null);
    });
    return () => setPortalUnauthorizedHandler(null);
  }, [clearPreviewSession]);

  // Silently restore in-memory member token from HttpOnly memberRefreshToken cookie on reload
  useEffect(() => {
    if (readPortalToken()) return;
    let cancelled = false;
    void portalApi
      .post<{ token: string }>('/api/v1/member-auth/refresh', undefined, {
        skipAuth: true,
        credentials: 'include',
      })
      .then((res) => {
        if (!cancelled && res.success && res.data?.token) {
          setStoredMemberToken(res.data.token);
          setMemberToken(res.data.token);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (memberToken || !GOOGLE_CLIENT_ID) return;

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 40;

    const tryRender = () => {
      if (cancelled) return;
      if (!window.google?.accounts?.id || !googleBtnRef.current) {
        attempts += 1;
        if (attempts < maxAttempts) {
          window.setTimeout(tryRender, 100);
        }
        return;
      }

      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleGoogleCredential,
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: '100%',
        text: 'signin_with',
        shape: 'rectangular',
        locale: 'id',
      });
    };

    tryRender();
    return () => {
      cancelled = true;
    };
  }, [memberToken, handleGoogleCredential]);

  const handleLogout = useCallback(() => {
    if (isPreview || sessionStorage.getItem(PREVIEW_TOKEN_KEY)) {
      exitPreview();
      return;
    }
    void portalApi.post('/api/v1/member-auth/logout', undefined, { skipAuth: true }).catch(() => {});
    clearMemberToken();
    setMemberToken(null);
  }, [exitPreview, isPreview]);

  return {
    isPreview,
    previewName,
    memberToken,
    setMemberToken,
    email,
    setEmail,
    password,
    setPassword,
    loading,
    error,
    setError,
    googleBtnRef,
    hasGoogleClientId: Boolean(GOOGLE_CLIENT_ID),
    handleLogin,
    handleLogout,
    exitPreview,
    clearPreviewSession,
  };
}
