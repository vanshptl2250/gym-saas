import { useEffect } from 'react';
import { IconMoon, IconSun } from './Icons';

const STORAGE_KEY = 'color-scheme';

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getRenderedTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const content = meta?.content;
  if (content === 'light' || content === 'dark') {
    return content;
  }
  return getSystemTheme();
}

function syncMetaTheme(value: 'light' | 'dark' | 'light dark'): void {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'color-scheme';
    document.head.appendChild(meta);
  }
  meta.content = value;
}

interface ThemeToggleProps {
  compact?: boolean;
}

export function ThemeToggle({ compact = false }: ThemeToggleProps) {
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        syncMetaTheme(saved);
      } else {
        syncMetaTheme('light dark');
      }
    } catch {
      // Ignore storage access restrictions.
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY && e.key !== null) return;
      const val = e.newValue;
      syncMetaTheme(val === 'light' || val === 'dark' ? val : 'light dark');
    };

    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onMediaChange = () => {
      // Never delete an explicit stored override when system theme rotates;
      // simply leave 'light dark' meta untouched when no override is stored.
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored !== 'light' && stored !== 'dark') {
          syncMetaTheme('light dark');
        }
      } catch {
        // Ignore storage read failure.
      }
    };

    window.addEventListener('storage', onStorage);
    media?.addEventListener('change', onMediaChange);
    return () => {
      window.removeEventListener('storage', onStorage);
      media?.removeEventListener('change', onMediaChange);
    };
  }, []);

  function handleToggle() {
    const next = getRenderedTheme() === 'dark' ? 'light' : 'dark';
    const sys = getSystemTheme();
    try {
      if (next === sys) {
        localStorage.removeItem(STORAGE_KEY);
        syncMetaTheme('light dark');
      } else {
        localStorage.setItem(STORAGE_KEY, next);
        syncMetaTheme(next);
      }
    } catch {
      // Still switch active theme even if localStorage is blocked.
      syncMetaTheme(next);
    }
  }

  return (
    <button
      type="button"
      className={compact ? 'theme-switch-btn theme-switch-compact' : 'theme-switch-btn'}
      onClick={handleToggle}
      title="Switch between Light and Dark mode"
    >
      <span className="theme-switch-track" aria-hidden="true">
        <span className="theme-seg theme-seg-light">
          <IconSun width="14" height="14" />
        </span>
        <span className="theme-seg theme-seg-dark">
          <IconMoon width="14" height="14" />
        </span>
      </span>
      <span className="theme-when-light">
        {!compact ? <span className="theme-mode-name">Light</span> : null}
        <span className="visually-hidden">Switch to dark theme</span>
      </span>
      <span className="theme-when-dark">
        {!compact ? <span className="theme-mode-name">Dark</span> : null}
        <span className="visually-hidden">Switch to light theme</span>
      </span>
    </button>
  );
}
