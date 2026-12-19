import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDesktopShortcutHtml,
  sanitizeShortcutFilename,
} from '../src/lib/desktopShortcut.ts';

test('sanitizeShortcutFilename produces safe launcher filenames', () => {
  assert.equal(sanitizeShortcutFilename('GYM OS'), 'GYM-OS-Desktop-App.html');
  assert.equal(sanitizeShortcutFilename('IronPulse <Club>/24x7'), 'IronPulse-Club-24x7-Desktop-App.html');
  assert.equal(sanitizeShortcutFilename('   '), 'GYM-OS-Desktop-App.html');
});

test('buildDesktopShortcutHtml escapes metadata and targets exact launch URL', () => {
  const html = buildDesktopShortcutHtml({
    appName: 'Fit & <Sync>',
    launchUrl: 'https://thegymsaas.vercel.app/login',
    iconUrl: 'https://thegymsaas.vercel.app/icons/icon-192.png',
  });

  assert.match(html, /Fit &amp; &lt;Sync&gt;/);
  assert.doesNotMatch(html, /<Sync>/);
  assert.match(
    html,
    /<meta http-equiv="refresh" content="0;url=https:\/\/thegymsaas\.vercel\.app\/login" \/>/,
  );
  assert.match(
    html,
    /window\.location\.replace\("https:\/\/thegymsaas\.vercel\.app\/login"\);/,
  );
  assert.match(
    html,
    /<link rel="icon" type="image\/png" href="https:\/\/thegymsaas\.vercel\.app\/icons\/icon-192\.png" \/>/,
  );
});
