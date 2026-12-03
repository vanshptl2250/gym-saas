import { useEffect } from 'react';
import { IconMoon, IconSun } from './Icons';

const STORAGE_KEY = 'color-scheme';

function getRenderedTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const content = meta?.content;
  if (content === 'dark') {
    return 'dark';
  }
  return 'light';
}

function syncMetaTheme(value: 'light' | 'dark'): void {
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
      syncMetaTheme(saved === 'dark' ? 'dark' : 'light');
    } catch {
      syncMetaTheme('light');
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY && e.key !== null) return;
      syncMetaTheme(e.newValue === 'dark' ? 'dark' : 'light');
    };

    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  function handleToggle() {
    const next = getRenderedTheme() === 'dark' ? 'light' : 'dark';
    try {
      if (next === 'light') {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        localStorage.setItem(STORAGE_KEY, 'dark');
      }
    } catch {
      // Ignore storage failures.
    }
    syncMetaTheme(next);
  }

  return (
    <button
      type="button"
      className={compact ? 'theme-switch-btn theme-switch-compact' : 'theme-switch-btn'}
      onClick={handleToggle}
      title="Toggle light or dark theme"
    >
      <span className="theme-when-light">
        <IconSun width="18" height="18" />
        {!compact ? <span className="theme-mode-name">Light</span> : null}
        <span className="visually-hidden">Switch to dark theme</span>
      </span>
      <span className="theme-when-dark">
        <IconMoon width="18" height="18" />
        {!compact ? <span className="theme-mode-name">Dark</span> : null}
        <span className="visually-hidden">Switch to light theme</span>
      </span>
    </button>
  );
}
