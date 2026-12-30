export const DEFAULT_FAVICON_URL = '/favicon.png?v=2';
export const DEFAULT_APPLE_ICON_URL = '/icons/icon-192.png?v=2';

let activeRequestId = 0;

function ensureIconLink(rel: string, extraAttrs?: Record<string, string>): HTMLLinkElement {
  let link = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!link) {
    link = document.createElement('link');
    link.rel = rel;
    if (extraAttrs) {
      for (const [key, val] of Object.entries(extraAttrs)) {
        link.setAttribute(key, val);
      }
    }
    document.head.appendChild(link);
  }
  return link;
}

function applyIconUrls(iconHref: string, appleHref: string, isCustom: boolean) {
  const iconLink = ensureIconLink('icon', { type: 'image/png', sizes: '64x64' });
  const shortcutLink = ensureIconLink('shortcut icon');
  const appleLink = ensureIconLink('apple-touch-icon');

  if (isCustom) {
    iconLink.removeAttribute('type');
    iconLink.removeAttribute('sizes');
  } else {
    iconLink.setAttribute('type', 'image/png');
    iconLink.setAttribute('sizes', '64x64');
  }

  iconLink.href = iconHref;
  shortcutLink.href = iconHref;
  appleLink.href = appleHref;
}

/**
 * Updates the browser tab favicon & apple-touch-icon to a gym's custom logo when set,
 * falling back cleanly to the default monochrome FitSync tab logo if unset or unreachable.
 */
export function syncDocumentFavicon(customLogoUrl?: string | null): void {
  if (typeof document === 'undefined') return;
  const reqId = ++activeRequestId;
  const trimmed = customLogoUrl?.trim() ?? '';

  if (!trimmed) {
    applyIconUrls(DEFAULT_FAVICON_URL, DEFAULT_APPLE_ICON_URL, false);
    return;
  }

  // Probe the custom URL first so a broken logo never leaves an empty browser tab icon.
  const probe = new Image();
  probe.onload = () => {
    if (reqId !== activeRequestId) return;
    applyIconUrls(trimmed, trimmed, true);
  };
  probe.onerror = () => {
    if (reqId !== activeRequestId) return;
    applyIconUrls(DEFAULT_FAVICON_URL, DEFAULT_APPLE_ICON_URL, false);
  };
  probe.src = trimmed;
}
