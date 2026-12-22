import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { IconMoon, IconSun } from './Icons';

const STORAGE_KEY = 'color-scheme';

interface ViewTransitionLike {
  ready: Promise<void>;
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => ViewTransitionLike;
};

function getRenderedTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta?.content === 'dark') {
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
  const [isPulsing, setIsPulsing] = useState(false);
  const pulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      const prefersDark =
        saved !== 'light' &&
        saved !== 'dark' &&
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      const next = saved === 'dark' || prefersDark ? 'dark' : 'light';
      syncMetaTheme(next);
      setIsDark(next === 'dark');
    } catch {
      const prefersDark =
        typeof window !== 'undefined' &&
        Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
      const next = prefersDark ? 'dark' : 'light';
      syncMetaTheme(next);
      setIsDark(prefersDark);
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY && e.key !== null) return;
      const dark =
        e.newValue === 'dark' ||
        (e.newValue !== 'light' &&
          typeof window !== 'undefined' &&
          Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches));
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
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  function commitTheme(next: 'light' | 'dark') {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures.
    }
    syncMetaTheme(next);
    setIsDark(next === 'dark');
  }

  function handleToggle(event: MouseEvent<HTMLButtonElement>) {
    const next: 'light' | 'dark' = getRenderedTheme() === 'dark' ? 'light' : 'dark';

    setIsPulsing(true);
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = window.setTimeout(() => {
      setIsPulsing(false);
    }, 460);

    const doc = document as DocumentWithViewTransition;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (typeof doc.startViewTransition !== 'function' || prefersReducedMotion) {
      commitTheme(next);
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX > 0 ? event.clientX : rect.left + rect.width / 2;
    const y = event.clientY > 0 ? event.clientY : rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    try {
      const transition = doc.startViewTransition(() => {
        flushSync(() => {
          commitTheme(next);
        });
      });

      void transition.ready.then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 460,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      }).catch(() => {
        // Ignore cancelled transitions on rapid consecutive clicks.
      });
    } catch {
      commitTheme(next);
    }
  }

  return (
    <button
      type="button"
      aria-pressed={isDark}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className={`${compact ? 'theme-switch-btn theme-switch-compact' : 'theme-switch-btn'}${isPulsing ? ' is-pulsing' : ''}`}
      data-theme={isDark ? 'dark' : 'light'}
      onClick={handleToggle}
      title={isDark ? 'Night mode active — click for Daylight' : 'Daylight mode active — click for Night'}
    >
      <span className="theme-orb" aria-hidden="true">
        <span className="theme-sky-stars">
          <i />
          <i />
          <i />
        </span>
        <span className="theme-thumb-sun">
          <IconSun width="19" height="19" />
        </span>
        <span className="theme-thumb-moon">
          <IconMoon width="18" height="18" />
        </span>
      </span>
      {!compact ? <span className="theme-mode-name">{isDark ? 'Night' : 'Day'}</span> : null}
    </button>
  );
}
