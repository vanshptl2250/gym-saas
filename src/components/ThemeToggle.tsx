import { useEffect, useState } from 'react';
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
  const [isDark, setIsDark] = useState(() => getRenderedTheme() === 'dark');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      const next = saved === 'dark' ? 'dark' : 'light';
      syncMetaTheme(next);
      setIsDark(next === 'dark');
    } catch {
      syncMetaTheme('light');
      setIsDark(false);
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY && e.key !== null) return;
      const dark = e.newValue === 'dark';
      syncMetaTheme(dark ? 'dark' : 'light');
      setIsDark(dark);
    };

    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    let observer: MutationObserver | null = null;
    if (meta && typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(() => {
        setIsDark(meta.content === 'dark');
      });
      observer.observe(meta, { attributes: true, attributeFilter: ['content'] });
    }

    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      observer?.disconnect();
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
    setIsDark(next === 'dark');
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className={compact ? 'theme-switch-btn theme-switch-compact' : 'theme-switch-btn'}
      data-theme={isDark ? 'dark' : 'light'}
      onClick={handleToggle}
      title={isDark ? 'Dark mode active — switch to Light' : 'Light mode active — switch to Dark'}
    >
      <span className="theme-track" aria-hidden="true">
        <span className="theme-thumb">
          <span className="theme-thumb-sun">
            <IconSun width="14" height="14" />
          </span>
          <span className="theme-thumb-moon">
            <IconMoon width="14" height="14" />
          </span>
        </span>
      </span>
      {!compact ? <span className="theme-mode-name">{isDark ? 'Dark' : 'Light'}</span> : null}
    </button>
  );
}
