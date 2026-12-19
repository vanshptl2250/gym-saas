export interface DesktopShortcutOptions {
  appName: string;
  launchUrl: string;
  iconUrl?: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function assertHttpUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Launch URL must use http or https protocol.');
  }
  return parsed.toString();
}

export function sanitizeShortcutFilename(appName: string): string {
  const slug = appName
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'GYM-OS'}-Desktop-App.html`;
}

/**
 * Generates a self-contained desktop launcher shortcut (.html) that immediately
 * opens the web app URL without triggering Chromium `.url` Safe Browsing blocks.
 */
export function buildDesktopShortcutHtml({
  appName,
  launchUrl,
  iconUrl,
}: DesktopShortcutOptions): string {
  const safeName = escapeHtml(appName.trim() || 'GYM OS');
  const safeLaunchUrl = assertHttpUrl(launchUrl);
  const safeIconUrl = iconUrl ? assertHttpUrl(iconUrl) : null;
  const attrUrl = escapeHtml(safeLaunchUrl);
  const jsonUrl = JSON.stringify(safeLaunchUrl).replace(/</g, '\\u003c');

  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `  <title>${safeName} — Launching App</title>`,
    safeIconUrl
      ? `  <link rel="icon" type="image/png" href="${escapeHtml(safeIconUrl)}" />`
      : '',
    `  <meta http-equiv="refresh" content="0;url=${attrUrl}" />`,
    '  <style>',
    '    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #090c11; color: #f2f4f8; font-family: system-ui, -apple-system, sans-serif; }',
    '    .card { max-width: 420px; padding: 2rem; border-radius: 16px; border: 1px solid #222a3a; background: #11161f; text-align: center; box-shadow: 0 20px 40px -12px rgba(0, 0, 0, 0.55); }',
    '    h1 { margin: 0 0 0.5rem; font-size: 1.25rem; }',
    '    p { margin: 0 0 1.25rem; color: #94a3b8; font-size: 0.92rem; line-height: 1.5; word-break: break-word; }',
    '    a { display: inline-block; padding: 0.72rem 1.25rem; border-radius: 8px; background: #1366f1; color: #ffffff; text-decoration: none; font-weight: 700; }',
    '  </style>',
    '  <script>',
    `    window.location.replace(${jsonUrl});`,
    '  </script>',
    '</head>',
    '<body>',
    '  <main class="card">',
    `    <h1>Opening ${safeName}…</h1>`,
    `    <p>Redirecting to ${attrUrl}. Click below if the app does not open automatically.</p>`,
    `    <a href="${attrUrl}">Launch ${safeName}</a>`,
    '  </main>',
    '</body>',
    '</html>',
    '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function triggerDesktopShortcutDownload(options: DesktopShortcutOptions): string {
  const filename = sanitizeShortcutFilename(options.appName);
  const html = buildDesktopShortcutHtml(options);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);

  return filename;
}
