import assert from 'node:assert/strict';
import test from 'node:test';
import { buildOsShortcutSpec } from '../src/lib/desktopShortcut.ts';

test('buildOsShortcutSpec generates valid Windows .url shortcut with CRLF', () => {
  const spec = buildOsShortcutSpec({
    appName: 'GYM OS\r\nBad',
    launchUrl: 'https://thegymsaas.vercel.app/login',
    platform: 'windows',
  });

  assert.equal(spec.filename, 'GYM OS Bad.url');
  assert.equal(
    spec.content,
    '[InternetShortcut]\r\nURL=https://thegymsaas.vercel.app/login\r\nIconIndex=0\r\n',
  );
});

test('buildOsShortcutSpec generates valid macOS .webloc and Linux .desktop files', () => {
  const macSpec = buildOsShortcutSpec({
    appName: 'FitSync & GYM',
    launchUrl: 'https://thegymsaas.vercel.app/login?from=mac&a=1',
    platform: 'macos',
  });
  assert.equal(macSpec.filename, 'FitSync & GYM.webloc');
  assert.match(macSpec.content, /<key>URL<\/key>/);
  assert.match(
    macSpec.content,
    /<string>https:\/\/thegymsaas\.vercel\.app\/login\?from=mac&amp;a=1<\/string>/,
  );

  const linuxSpec = buildOsShortcutSpec({
    appName: 'GYM OS',
    launchUrl: 'https://thegymsaas.vercel.app/login',
    platform: 'linux',
  });
  assert.equal(linuxSpec.filename, 'gym-os.desktop');
  assert.match(linuxSpec.content, /\[Desktop Entry\]/);
  assert.match(linuxSpec.content, /Exec=xdg-open "https:\/\/thegymsaas\.vercel\.app\/login"/);
});

test('buildOsShortcutSpec rejects non-http protocols', () => {
  assert.throws(() =>
    buildOsShortcutSpec({
      appName: 'GYM OS',
      launchUrl: 'javascript:alert(1)',
      platform: 'windows',
    }),
  );
});
