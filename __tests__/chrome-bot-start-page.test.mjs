import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { botStartPageUrl, BOT_START_MARK } from '../chrome-profiles.mjs';
import { trackOpenedTabs } from '../playwriter-helper.mjs';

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

test('trackOpenedTabs cierra pestañas viejas ks-bot-start y respeta las del usuario', async () => {
  const ctx = new EventEmitter();
  const makePage = (url) => {
    const p = new EventEmitter();
    p.url = () => url;
    p.closed = false;
    p.close = async () => { p.closed = true; p.emit('close'); };
    return p;
  };
  const botPlaceholder = makePage(botStartPageUrl());
  const userTab = makePage('https://www.instagram.com/');
  const openedByBot = makePage('https://www.instagram.com/direct/inbox/');
  ctx.pages = () => [botPlaceholder, userTab, openedByBot];

  const tracker = trackOpenedTabs(ctx);
  ctx.emit('page', openedByBot);
  await tracker.closeAll();

  assert.equal(openedByBot.closed, true);
  assert.equal(botPlaceholder.closed, true);
  assert.equal(userTab.closed, false);
});
