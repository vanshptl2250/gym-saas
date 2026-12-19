export type DesktopPlatform = 'windows' | 'macos' | 'linux';

export interface DesktopShortcutInput {
  appName: string;
  launchUrl: string;
  platform?: DesktopPlatform;
}

export interface GeneratedShortcutFile {
  filename: string;
  mimeType: string;
  content: string;
  platform: DesktopPlatform;
}

function assertHttpUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Launch URL must use http or https protocol.');
  }
  const normalized = parsed.toString();
  if (/[\r\n]/.test(normalized)) {
    throw new Error('Launch URL contains invalid control characters.');
  }
  return normalized;
}

function sanitizeDisplayName(appName: string): string {
  const clean = appName
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>:"/\\|?*]+/g, '')
    .trim();
  return clean || 'GYM OS';
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function detectDesktopPlatform(): DesktopPlatform {
  if (typeof navigator === 'undefined') return 'windows';
  const navWithUad = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  const hint = `${navWithUad.userAgentData?.platform ?? ''} ${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`.toLowerCase();
  if (hint.includes('mac') || hint.includes('darwin')) return 'macos';
  if (hint.includes('linux') && !hint.includes('android')) return 'linux';
  return 'windows';
}

export function buildOsShortcutSpec({
  appName,
  launchUrl,
  platform = detectDesktopPlatform(),
}: DesktopShortcutInput): GeneratedShortcutFile {
  const safeName = sanitizeDisplayName(appName);
  const safeUrl = assertHttpUrl(launchUrl);

  if (platform === 'macos') {
    const content = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0">',
      '<dict>',
      '  <key>URL</key>',
      `  <string>${escapeXml(safeUrl)}</string>`,
      '</dict>',
      '</plist>',
      '',
    ].join('\n');
    return {
      filename: `${safeName}.webloc`,
      mimeType: 'application/xml;charset=utf-8',
      content,
      platform,
    };
  }

  if (platform === 'linux') {
    const slug = safeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'gym-os';
    const desktopSafeUrl = safeUrl.replaceAll('"', '%22').replaceAll('$', '\\$').replaceAll('`', '\\`');
    const content = [
      '[Desktop Entry]',
      'Version=1.0',
      'Type=Application',
      `Name=${safeName}`,
      `Comment=Open ${safeName} Desktop Workspace`,
      `Exec=xdg-open "${desktopSafeUrl}"`,
      'Terminal=false',
      'Categories=Office;',
      '',
    ].join('\n');
    return {
      filename: `${slug}.desktop`,
      mimeType: 'text/plain;charset=utf-8',
      content,
      platform,
    };
  }

  return {
    filename: `${safeName}.url`,
    mimeType: 'text/plain;charset=utf-8',
    content: `[InternetShortcut]\r\nURL=${safeUrl}\r\nIconIndex=0\r\n`,
    platform: 'windows',
  };
}

export function triggerOsShortcutDownload(input: DesktopShortcutInput): GeneratedShortcutFile {
  const spec = buildOsShortcutSpec(input);
  const blob = new Blob([spec.content], { type: spec.mimeType });
  const objectUrl = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = spec.filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);

  return spec;
}
