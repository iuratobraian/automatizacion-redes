import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { trackOpenedTabs, isJunkTab, closeJunkTargets } from '../playwriter-helper.mjs';

function fakePage(url, opener = null) {
  const p = new EventEmitter();
  p._url = url;
  p.closed = false;
  p.url = () => p._url;
  p.opener = async () => opener;
  p.close = async () => { p.closed = true; p.emit('close'); };
  return p;
}

function fakeContext(pages) {
  const ctx = new EventEmitter();
  ctx._pages = pages;
  ctx.pages = () => ctx._pages.filter(p => !p.closed);
  ctx.off = ctx.removeListener.bind(ctx);
  ctx.open = (p) => { ctx._pages.push(p); ctx.emit('page', p); return p; };
  return ctx;
}

const wait = ms => new Promise(r => setTimeout(r, ms));

test('isJunkTab reconoce pestañas de relleno y nunca una página real', () => {
  assert.equal(isJunkTab(fakePage('about:blank')), true);
  assert.equal(isJunkTab(fakePage('chrome://newtab/')), true);
  assert.equal(isJunkTab(fakePage('data:text/html,<title>ks-bot-start</title>')), true);
  assert.equal(isJunkTab(fakePage('https://chatgpt.com/')), false);
  assert.equal(isJunkTab(fakePage('https://www.instagram.com/')), false);
});

test('al abrir su pestaña, el bot cierra la de espera y las vacías, y no toca las del usuario', async () => {
  const espera = fakePage('data:text/html,ks-bot-start');
  const nueva = fakePage('chrome://newtab/');
  const delUsuario = fakePage('https://mail.example.com/');
  const ctx = fakeContext([espera, nueva, delUsuario]);
  const tracker = trackOpenedTabs(ctx);
  const trabajo = ctx.open(fakePage('about:blank'));
  trabajo._url = 'https://chatgpt.com/';
  await wait(1700);
  assert.equal(espera.closed, true);
  assert.equal(nueva.closed, true);
  assert.equal(delUsuario.closed, false);
  assert.equal(trabajo.closed, false);
  await tracker.closeAll();
  assert.equal(trabajo.closed, true);
  assert.equal(delUsuario.closed, false);
});

test('closeJunkTargets cierra las "Nueva pestaña" que no maneja ningún bot y deja al menos una', async () => {
  const sent = [];
  const targets = [
    { targetId: 'ntp', type: 'page', url: 'chrome://newtab/', attached: false },
    { targetId: 'otroBot', type: 'page', url: 'about:blank', attached: true },
    { targetId: 'real', type: 'page', url: 'https://chatgpt.com/', attached: true },
    { targetId: 'sw', type: 'service_worker', url: 'chrome-extension://x/sw.js', attached: false }
  ];
  const browser = { newBrowserCDPSession: async () => ({
    send: async (m, p) => { sent.push([m, p]); return m === 'Target.getTargets' ? { targetInfos: targets } : {}; },
    detach: async () => {}
  }) };
  const n = await closeJunkTargets(browser);
  assert.equal(n, 1);
  assert.deepEqual(sent.filter(([m]) => m === 'Target.closeTarget').map(([, p]) => p.targetId), ['ntp']);
});

test('closeJunkTargets no deja Chrome sin pestañas', async () => {
  const sent = [];
  const browser = { newBrowserCDPSession: async () => ({
    send: async (m, p) => { sent.push([m, p]); return m === 'Target.getTargets' ? { targetInfos: [{ targetId: 'ntp', type: 'page', url: 'chrome://newtab/', attached: false }] } : {}; },
    detach: async () => {}
  }) };
  assert.equal(await closeJunkTargets(browser), 0);
});

test('una pestaña extra que abre el sitio y queda vacía se cierra sola', async () => {
  const ctx = fakeContext([]);
  const tracker = trackOpenedTabs(ctx, { junkDelayMs: 50 });
  const trabajo = ctx.open(fakePage('https://meta.ai/'));
  const popup = ctx.open(fakePage('about:blank', trabajo));
  const util = ctx.open(fakePage('about:blank', trabajo));
  util._url = 'https://accounts.google.com/';
  await wait(120);
  assert.equal(popup.closed, true);
  assert.equal(util.closed, false);
  assert.equal(trabajo.closed, false);
  await tracker.closeAll();
});
