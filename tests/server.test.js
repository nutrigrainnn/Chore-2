import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolvePublicPath } from '../server.js';

test('serves the app entry and public folders', () => {
  assert.match(resolvePublicPath('/'), /index\.html$/);
  assert.match(resolvePublicPath('/src/app.js'), /src[/\\]app\.js$/);
  assert.match(resolvePublicPath('/assets/fonts/bungee-latin.woff2?v=1'), /bungee-latin\.woff2$/);
});

test('never serves files outside the public folders', () => {
  for (const bad of ['/../etc/passwd', '/src/../server.js', '/%2e%2e/server.js', '/CLAUDE.md',
    '/package.json', '/docs/plan.md', '/tests/server.test.js', '/.git/config', '/src%00.js', '/%E0%A4%A']) {
    assert.equal(resolvePublicPath(bad), null, bad);
  }
});
