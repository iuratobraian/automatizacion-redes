import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import {
  AVATAR_PHRASE_FUNCTIONS, AVATAR_PHRASE_FUNCTION_IDS, AVATAR_KIT_PATTERNS, avatarKitForNiche, avatarKitPhrases,
  avatarPhraseFunction, avatarKitCoverage, planAvatarSlots, avatarSlotsPromptBlock, phraseKitKey
} from '../avatar-phrase-kit.mjs';
import { AVATAR_HOOKS_BY_NICHE, getHooksForNiche, isUniversalAvatarHook, avatarHookKey } from '../avatar-hooks.mjs';
import { AVATAR_SCENE_CLOSERS } from '../avatar-scenes.mjs';
import { buildReelScriptPrompt } from '../karen-agency-vercel/api/_shared/reel-scripts.mjs';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
require('../fabrica de reels/assistant-director.js');
const AD = globalThis.__AssistantDirectorForTests;
const AA = require('../fabrica de reels/avatar-autopilot.js');

const NICHES = Object.keys(AVATAR_HOOKS_BY_NICHE);

test('kit: cada nicho tiene su archivo con todas las funciones, frases cortas (~3 s) y sin repetir', () => {
  const closerKeys = new Set(AVATAR_SCENE_CLOSERS.map(c => avatarHookKey(c.phrase)));
  for (const n of NICHES) {
    assert.ok(fs.existsSync(new URL(`../avatar-hooks-bank/kit/${n}.json`, import.meta.url)), `falta kit de ${n}`);
    const kit = avatarKitForNiche(n);
    for (const fn of AVATAR_PHRASE_FUNCTION_IDS) assert.ok(kit.some(k => k.fn === fn), `${n}: sin ${fn}`);
    assert.equal(new Set(kit.map(k => phraseKitKey(k.phrase))).size, kit.length, `${n}: frases repetidas`);
    for (const { phrase } of kit) {
      assert.ok(phrase.split(/\s+/).length <= 12 && phrase.length <= 62, `${n}: larga «${phrase}»`);
      assert.ok(!closerKeys.has(avatarHookKey(phrase)), `${n}: «${phrase}» es igual a un cierre con gesto`);
    }
  }
});

test('kit: las primeras 4 frases arman un video completo (apertura → causa → solución → debate)', () => {
  const first = avatarKitForNiche('fitness').slice(0, 4).map(k => k.fn);
  assert.deepEqual(first, AVATAR_KIT_PATTERNS[0]);
});

test('kit: el avatar graba primero el kit de su nicho y después lo de siempre', () => {
  const kit = avatarKitPhrases('inmobiliaria');
  const hooks = getHooksForNiche('inmobiliaria');
  assert.deepEqual(hooks.slice(0, kit.length), kit);
  assert.ok(hooks.length > kit.length + 100);
  assert.ok(isUniversalAvatarHook(kit[0]));
});

test('kit: función de una frase grabada, con y sin nicho', () => {
  const [{ fn, phrase }] = avatarKitForNiche('trading');
  assert.equal(avatarPhraseFunction(phrase, 'trading'), fn);
  assert.equal(avatarPhraseFunction(`  ${phrase.toUpperCase()} `), fn);
  assert.equal(avatarPhraseFunction('Una frase que no está en ningún kit'), '');
});

test('kit: cobertura y recorrido solo con frases ya grabadas', () => {
  assert.equal(planAvatarSlots('fitness', []), null);
  assert.deepEqual(avatarKitCoverage('fitness', []).missingForFirstVideo, AVATAR_KIT_PATTERNS[0]);
  const rec = avatarKitPhrases('fitness').slice(0, 4);
  const slots = planAvatarSlots('fitness', rec, 7);
  assert.deepEqual(slots.map(s => s.fn), AVATAR_KIT_PATTERNS[0]);
  assert.ok(slots.every(s => rec.includes(s.phrase) && s.next));
  const block = avatarSlotsPromptBlock(slots);
  assert.ok(rec.every(p => block.includes(p)));
  assert.match(block, /ASISTENTE/);
});

test('Fábrica: el rol de cada frase del kit sale de su función, no de cómo empieza', () => {
  const want = { apertura: 'gancho', giro: 'pie', cierre: 'cierre' };
  for (const n of NICHES) {
    for (const { fn, phrase } of avatarKitForNiche(n)) {
      assert.equal(AD.classifyCue({ avatarPhrase: phrase, avatarFn: fn }), want[AVATAR_PHRASE_FUNCTIONS[fn].moment], `${n} ${fn}: «${phrase}»`);
    }
  }
  // Sin función (frases viejas) sigue como antes
  assert.equal(AD.classifyCue({ avatarPhrase: 'Te explico por qué pasa esto' }), 'pie');
});

test('piloto: con el kit, la apertura va primero y el cierre al final', () => {
  const kit = avatarKitForNiche('salud');
  const by = fn => kit.find(k => k.fn === fn);
  const clip = (k, i) => ({ url: `u${i}`, avatarPhrase: k.phrase, avatarFn: k.fn, avatarUniversal: true, avatarSourceId: `s${i}` });
  const items = [clip(by('cierra_debate'), 1), clip(by('giro_causa'), 2), clip(by('abre_error'), 3)];
  const picked = AA.pickAvatarPhraseClips(items, { count: 3, rnd: () => 0, uses: { u3: 9, u2: 5 } });
  assert.equal(picked[0].avatarFn, 'abre_error');
  assert.equal(picked.at(-1).avatarFn, 'cierra_debate');
});

test('buildReelScriptPrompt incluye avatarSlotsBlock cuando se pasa y lo omite cuando está vacío', () => {
  const rec = avatarKitPhrases('fitness').slice(0, 4);
  const slots = planAvatarSlots('fitness', rec, 0);
  const slotsBlock = avatarSlotsPromptBlock(slots);
  const withSlots = buildReelScriptPrompt({ count: 2, topicLabel: 'Fitness', avatarSlotsBlock: slotsBlock, seed: 42 });
  assert.ok(withSlots.includes('FRASES YA GRABADAS DEL AVATAR'));
  for (const p of rec) assert.ok(withSlots.includes(p), `falta frase «${p}»`);
  const withoutSlots = buildReelScriptPrompt({ count: 2, topicLabel: 'Fitness', avatarSlotsBlock: '', seed: 42 });
  assert.ok(!withoutSlots.includes('FRASES YA GRABADAS DEL AVATAR'));
  const omittedSlots = buildReelScriptPrompt({ count: 2, topicLabel: 'Fitness', seed: 42 });
  assert.ok(!omittedSlots.includes('FRASES YA GRABADAS DEL AVATAR'));
});
