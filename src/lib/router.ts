export type PublicMarketingSection =
  | 'home'
  | 'features'
  | 'screenshots'
  | 'pricing'
  | 'about'
  | 'contact';

export type ParsedLocation =
  | { area: 'public'; section: PublicMarketingSection }
  | { area: 'login' }
  | { area: 'register' }
  | { area: 'forgot-password' }
  | { area: 'setup' }
  | { area: 'desk' }
  | { area: 'not-found' };

export function normalizePathname(pathname: string): string {
  const clean = pathname.trim().replace(/\/+$/, '');
  return clean === '' ? '/' : clean.toLowerCase();
}

export function parseAppLocation(pathname: string): ParsedLocation {
  const path = normalizePathname(pathname);

  if (path === '/') return { area: 'public', section: 'home' };
  if (path === '/features') return { area: 'public', section: 'features' };
  if (path === '/screenshots' || path === '/preview') return { area: 'public', section: 'screenshots' };
  if (path === '/pricing') return { area: 'public', section: 'pricing' };
  if (path === '/about') return { area: 'public', section: 'about' };
  if (path === '/contact') return { area: 'public', section: 'contact' };

  if (path === '/login') return { area: 'login' };
  if (path === '/register') return { area: 'register' };
  if (path === '/forgot-password' || path === '/reset-password') {
    return { area: 'forgot-password' };
  }
  if (path === '/setup') return { area: 'setup' };
  if (path === '/desk' || path === '/app') return { area: 'desk' };

  return { area: 'not-found' };
}

export function navigateToPath(nextPath: string, replace = false): void {
  if (typeof window === 'undefined') return;
  const target = new URL(nextPath, window.location.origin);
  const current = `${window.location.pathname}${window.location.search}`;
  const destination = `${target.pathname}${target.search}`;
  if (current === destination) return;
  if (replace) {
    window.history.replaceState({}, '', destination);
  } else {
    window.history.pushState({}, '', destination);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}
