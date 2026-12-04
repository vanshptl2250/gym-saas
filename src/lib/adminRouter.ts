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
  | 'settings'
  | 'forgot-password';

export type AdminBasePath = '' | '/platform-admin';

export interface ParsedAdminLocation {
  basePath: AdminBasePath;
  section: SuperAdminSection;
  gymId?: string;
}

export function detectAdminBasePath(pathname: string): AdminBasePath {
  const clean = pathname.trim().replace(/\/+$/, '').toLowerCase();
  if (clean === '/platform-admin' || clean.startsWith('/platform-admin/')) {
    return '/platform-admin';
  }
  return '';
}

function stripBasePath(pathname: string, basePath: AdminBasePath): string {
  const trimmed = pathname.trim().replace(/\/+$/, '');
  if (!basePath) {
    return trimmed === '' ? '/' : trimmed;
  }
  const withoutBase = trimmed.slice(basePath.length);
  return withoutBase === '' ? '/' : withoutBase;
}

export function parsePlatformAdminLocation(pathname: string): ParsedAdminLocation {
  const basePath = detectAdminBasePath(pathname);
  const rawRelative = stripBasePath(pathname, basePath);
  const rel = rawRelative.toLowerCase();

  if (rel === '/' || rel === '/overview') {
    return { basePath, section: 'overview' };
  }
  if (rel === '/forgot-password' || rel === '/reset-password') {
    return { basePath, section: 'forgot-password' };
  }
  if (rel === '/gyms') {
    return { basePath, section: 'gyms' };
  }
  if (rel.startsWith('/gyms/')) {
    const rawId = rawRelative.slice('/gyms/'.length);
    const gymId = decodeURIComponent(rawId).trim();
    if (gymId) {
      return { basePath, section: 'gym-detail', gymId };
    }
    return { basePath, section: 'gyms' };
  }
  if (rel === '/plans') return { basePath, section: 'plans' };
  if (rel === '/billing') return { basePath, section: 'billing' };
  if (rel === '/users') return { basePath, section: 'users' };
  if (rel === '/analytics') return { basePath, section: 'analytics' };
  if (rel === '/support') return { basePath, section: 'support' };
  if (rel === '/notifications') return { basePath, section: 'notifications' };
  if (rel === '/audit-logs') return { basePath, section: 'audit-logs' };
  if (rel === '/settings') return { basePath, section: 'settings' };

  return { basePath, section: 'overview' };
}

export function buildPlatformAdminPath(
  section: SuperAdminSection,
  gymId?: string,
  basePath: AdminBasePath = '',
): string {
  const suffix = (() => {
    switch (section) {
      case 'overview':
        return '/';
      case 'forgot-password':
        return '/forgot-password';
      case 'gyms':
        return '/gyms';
      case 'gym-detail':
        return gymId ? `/gyms/${encodeURIComponent(gymId)}` : '/gyms';
      case 'plans':
        return '/plans';
      case 'billing':
        return '/billing';
      case 'users':
        return '/users';
      case 'analytics':
        return '/analytics';
      case 'support':
        return '/support';
      case 'notifications':
        return '/notifications';
      case 'audit-logs':
        return '/audit-logs';
      case 'settings':
        return '/settings';
    }
  })();

  if (!basePath) {
    return suffix;
  }
  return suffix === '/' ? basePath : `${basePath}${suffix}`;
}

export function navigateAdminPath(nextPath: string, replace = false): void {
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
