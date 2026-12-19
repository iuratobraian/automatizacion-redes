import test from 'node:test';
import assert from 'node:assert/strict';
import { botStartPageUrl, BOT_START_MARK } from '../chrome-profiles.mjs';

test('la pestaña de arranque del bot no abre instagram y se cierra sola al quedar tapada', () => {
  const url = botStartPageUrl();
  assert.match(url, /^data:text\/html/);
  assert.ok(url.includes(BOT_START_MARK), 'la marca queda visible en los argumentos de Chrome');
  assert.ok(!url.includes('instagram.com'));
  const html = decodeURIComponent(url.slice(url.indexOf(',') + 1));
  assert.match(html, /visibilitychange/);
  assert.match(html, /window\.close\(\)/);
  assert.ok(!/\s/.test(url), 'sin espacios: va como un solo argumento de Chrome');
});
