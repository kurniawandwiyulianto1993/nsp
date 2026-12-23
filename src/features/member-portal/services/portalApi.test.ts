import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { portalApi, setPortalUnauthorizedHandler } from './portalApi';
import {
  clearMemberToken,
  getMemberToken,
  setMemberToken,
} from '../../../lib/tokenStore';

describe('portalApi client (#381)', () => {
  let fetchSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearMemberToken();
    setPortalUnauthorizedHandler(null);
  });

  afterEach(() => {
    fetchSpy?.mockRestore?.();
    clearMemberToken();
    setPortalUnauthorizedHandler(null);
  });

  it('attaches Authorization Bearer header from in-memory memberToken store', async () => {
    setMemberToken('tok-member-123');
    fetchSpy = spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { id: 'm1' } }), { status: 200 })
    );

    const res = await portalApi.get<{ id: string }>('/api/v1/portal/profile');

    expect(res.success).toBe(true);
    expect(res.data?.id).toBe('m1');
    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer tok-member-123');
    expect(init.credentials).toBe('include');
  });

  it('skips Authorization header when skipAuth is true', async () => {
    setMemberToken('tok-member-123');
    fetchSpy = spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { token: 'new-tok' } }), { status: 200 })
    );

    await portalApi.post('/api/v1/member-auth/login', { email: 'a@b.com', password: '123' }, { skipAuth: true });

    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBeNull();
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('uploads FormData without forcing JSON Content-Type', async () => {
    fetchSpy = spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { url: '/uploads/loans/a.pdf' } }), { status: 200 })
    );

    const formData = new FormData();
    formData.append('file', new Blob(['pdf']), 'doc.pdf');
    const res = await portalApi.upload<{ url: string }>('/api/v1/upload/loan-attachment', formData, {
      token: 'tok-upload',
    });

    expect(res.success).toBe(true);
    expect(res.data?.url).toBe('/uploads/loans/a.pdf');
    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer tok-upload');
    expect(headers.get('Content-Type')).toBeNull();
  });

  it('clears tokens and triggers unauthorized handler on 401 response', async () => {
    setMemberToken('expired-tok');
    sessionStorage.setItem('memberPreviewToken', 'expired-preview');
    let handlerCalled = false;
    setPortalUnauthorizedHandler(() => {
      handlerCalled = true;
    });

    fetchSpy = spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: false, message: 'Token expired' }), { status: 401 })
    );

    const res = await portalApi.get('/api/v1/portal/profile');

    expect(res.success).toBe(false);
    expect(res.message).toBe('Token expired');
    expect(getMemberToken()).toBeNull();
    expect(localStorage.getItem('memberToken')).toBeNull();
    expect(sessionStorage.getItem('memberPreviewToken')).toBeNull();
    expect(handlerCalled).toBe(true);
  });
});
