const DEFAULT_PUBLIC_APP_ORIGIN = 'https://thegymsaas.vercel.app';

/**
 * Returns true if the hostname is localhost/loopback or a Vercel preview deployment URL
 * (`*-projects.vercel.app` / git branch preview), which is gated behind Vercel Authentication.
 */
export function isPreviewOrLocalOrigin(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
    return true;
  }
  if (host.endsWith('.vercel.app') && host !== 'thegymsaas.vercel.app') {
    return true;
  }
  return false;
}

/**
 * Builds the public self-check-in URL encoded inside the Reception QR poster.
 * Automatically resolves localhost and Vercel preview deployments to the public production origin
 * so phones scanning the QR go straight to Member ID check-in without hitting Vercel login.
 */
export function buildReceptionQrCheckinUrl(
  currentHref: string,
  gymId: string,
  configuredPublicBaseUrl?: string,
): { url: string; redirectedFromPreviewOrLocal: boolean } {
  const configured = configuredPublicBaseUrl?.trim();
  let targetOrigin = DEFAULT_PUBLIC_APP_ORIGIN;
  let redirectedFromPreviewOrLocal = false;

  if (configured) {
    try {
      const normalized = /^https?:\/\//i.test(configured) ? configured : `https://${configured}`;
      targetOrigin = new URL(normalized).origin;
    } catch {
      targetOrigin = DEFAULT_PUBLIC_APP_ORIGIN;
      redirectedFromPreviewOrLocal = true;
    }
  } else {
    const parsed = new URL(currentHref);
    if (isPreviewOrLocalOrigin(parsed.hostname)) {
      targetOrigin = DEFAULT_PUBLIC_APP_ORIGIN;
      redirectedFromPreviewOrLocal = true;
    } else {
      targetOrigin = parsed.origin;
    }
  }

  const out = new URL(targetOrigin);
  out.search = '';
  out.hash = '';
  out.searchParams.set('checkin', gymId.trim());
  return {
    url: out.toString(),
    redirectedFromPreviewOrLocal,
  };
}
