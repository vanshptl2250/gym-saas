export type PublicMarketingSection = 'home' | 'features' | 'pricing' | 'about' | 'contact';

export type SuperAdminSection =
  | 'overview'
  | 'gyms'
  | 'gym-detail'
  | 'plans'
  | 'billing'
  | 'users'
  | 'analytics'
  | 'support'
  | 'notifications'
  | 'audit-logs'
  | 'settings';

export type ParsedLocation =
  | { area: 'public'; section: PublicMarketingSection }
  | { area: 'login' }
  | { area: 'register' }
  | { area: 'forgot-password' }
  | { area: 'setup' }
  | { area: 'desk' }
  | { area: 'super-admin'; section: SuperAdminSection; gymId?: string };

export function normalizePathname(pathname: string): string {
  const clean = pathname.trim().replace(/\/+$/, '');
  return clean === '' ? '/' : clean.toLowerCase();
}

export function parseAppLocation(pathname: string): ParsedLocation {
  const path = normalizePathname(pathname);

  if (path === '/') return { area: 'public', section: 'home' };
  if (path === '/features') return { area: 'public', section: 'features' };
  if (path === '/pricing') return { area: 'public', section: 'pricing' };
  if (path === '/about') return { area: 'public', section: 'about' };
  if (path === '/contact') return { area: 'public', section: 'contact' };

  if (path === '/login') return { area: 'login' };
  if (path === '/register') return { area: 'register' };
  if (path === '/forgot-password') return { area: 'forgot-password' };
  if (path === '/setup') return { area: 'setup' };
  if (path === '/desk' || path === '/app') return { area: 'desk' };

  if (path === '/super-admin') {
    return { area: 'super-admin', section: 'overview' };
  }
  if (path === '/super-admin/gyms') {
    return { area: 'super-admin', section: 'gyms' };
  }
  if (path.startsWith('/super-admin/gyms/')) {
    const rawId = pathname.trim().replace(/\/+$/, '').slice('/super-admin/gyms/'.length);
    const gymId = decodeURIComponent(rawId).trim();
    if (gymId) {
      return { area: 'super-admin', section: 'gym-detail', gymId };
    }
    return { area: 'super-admin', section: 'gyms' };
  }
  if (path === '/super-admin/plans') return { area: 'super-admin', section: 'plans' };
  if (path === '/super-admin/billing') return { area: 'super-admin', section: 'billing' };
  if (path === '/super-admin/users') return { area: 'super-admin', section: 'users' };
  if (path === '/super-admin/analytics') return { area: 'super-admin', section: 'analytics' };
  if (path === '/super-admin/support') return { area: 'super-admin', section: 'support' };
  if (path === '/super-admin/notifications') return { area: 'super-admin', section: 'notifications' };
  if (path === '/super-admin/audit-logs') return { area: 'super-admin', section: 'audit-logs' };
  if (path === '/super-admin/settings') return { area: 'super-admin', section: 'settings' };
  if (path.startsWith('/super-admin/')) return { area: 'super-admin', section: 'overview' };

  return { area: 'public', section: 'home' };
}

export function buildSuperAdminPath(section: SuperAdminSection, gymId?: string): string {
  switch (section) {
    case 'overview':
      return '/super-admin';
    case 'gyms':
      return '/super-admin/gyms';
    case 'gym-detail':
      return gymId ? `/super-admin/gyms/${encodeURIComponent(gymId)}` : '/super-admin/gyms';
    case 'plans':
      return '/super-admin/plans';
    case 'billing':
      return '/super-admin/billing';
    case 'users':
      return '/super-admin/users';
    case 'analytics':
      return '/super-admin/analytics';
    case 'support':
      return '/super-admin/support';
    case 'notifications':
      return '/super-admin/notifications';
    case 'audit-logs':
      return '/super-admin/audit-logs';
    case 'settings':
      return '/super-admin/settings';
  }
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
