import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useToast } from '@astryxdesign/core/Toast';
import { ThemeProvider } from './contexts/ThemeContext';
import { AppThemeProvider } from './RootApp';

function ToastTrigger({ type = 'info', body }: { type?: 'info' | 'error'; body: string }) {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast({ type, body })}>
      Trigger Toast
    </button>
  );
}

function mockOsColorScheme(prefersDark: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('prefers-color-scheme: dark') ? prefersDark : !prefersDark,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

describe('AppThemeProvider Toast & LayerProvider integration (#408)', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: originalMatchMedia,
    });
  });

  test('mengikuti mode Light aplikasi (data-astryx-media="dark") meskipun OS menggunakan Dark Mode', async () => {
    mockOsColorScheme(true);
    localStorage.setItem('theme-mode', 'light');

    render(
      <ThemeProvider>
        <AppThemeProvider>
          <ToastTrigger type="info" body="Nomor rekening disalin" />
        </AppThemeProvider>
      </ThemeProvider>
    );

    await act(async () => {
      fireEvent.click(screen.getByText('Trigger Toast'));
    });

    const toastText = screen.getByText('Nomor rekening disalin');
    const mediaContainer = toastText.closest('[data-astryx-media]');
    expect(mediaContainer?.getAttribute('data-astryx-media')).toBe('dark');
    expect(document.querySelector('[data-astryx-toast-fallback]')).toBeNull();
  });

  test('mengikuti mode Dark aplikasi (data-astryx-media="light") meskipun OS menggunakan Light Mode', async () => {
    mockOsColorScheme(false);
    localStorage.setItem('theme-mode', 'dark');

    render(
      <ThemeProvider>
        <AppThemeProvider>
          <ToastTrigger type="info" body="Data berhasil disimpan" />
        </AppThemeProvider>
      </ThemeProvider>
    );

    await act(async () => {
      fireEvent.click(screen.getByText('Trigger Toast'));
    });

    const toastText = screen.getByText('Data berhasil disimpan');
    const mediaContainer = toastText.closest('[data-astryx-media]');
    expect(mediaContainer?.getAttribute('data-astryx-media')).toBe('light');
    expect(document.querySelector('[data-astryx-toast-fallback]')).toBeNull();
  });

  test('toast error tetap menggunakan data-astryx-media="dark" di Dark Mode', async () => {
    mockOsColorScheme(false);
    localStorage.setItem('theme-mode', 'dark');

    render(
      <ThemeProvider>
        <AppThemeProvider>
          <ToastTrigger type="error" body="Gagal memproses permintaan" />
        </AppThemeProvider>
      </ThemeProvider>
    );

    await act(async () => {
      fireEvent.click(screen.getByText('Trigger Toast'));
    });

    const toastText = screen.getByText('Gagal memproses permintaan');
    const mediaContainer = toastText.closest('[data-astryx-media]');
    expect(mediaContainer?.getAttribute('data-astryx-media')).toBe('dark');
  });
});
