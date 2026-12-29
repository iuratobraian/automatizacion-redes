import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { buildCloneVideoPrompt, AVATAR_WARDROBE_LINE, AVATAR_FAITHFUL_LOOK_LINE, AVATAR_NO_TEXT_LINE } from '../clone-video.mjs';
import { buildSilentPresencePrompt } from '../avatar-scenes.mjs';
import { buildAvatarVideoPrompt } from '../avatar-hooks.mjs';

const ROOT = process.cwd();

function loadAssistantDirector() {
  const code = fs.readFileSync(path.join(ROOT, 'fabrica de reels/assistant-director.js'), 'utf8');
  const ctx = {
    console, Math, Date, Map, Set, Array, Object, String, Number, Boolean, RegExp, JSON,
    Float32Array, ArrayBuffer, DataView
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.__AssistantDirectorForTests;
}

function loadAvatarAutopilot() {
  const code = fs.readFileSync(path.join(ROOT, 'fabrica de reels/avatar-autopilot.js'), 'utf8');
  const ctx = { module: { exports: {} }, console };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.module.exports;
}

test('buildCloneVideoPrompt con look clon y unit palabra incluye AVATAR_WARDROBE_LINE por defecto y permite modo legado', () => {
  const pClon = buildCloneVideoPrompt({
    phrases: ['Mirá esto.', 'Te cuento rápido.'],
    look: 'clon',
    language: 'es-AR'
  });
  assert.ok(pClon.includes(AVATAR_WARDROBE_LINE), 'debería incluir AVATAR_WARDROBE_LINE en look clon por defecto');
  assert.match(pClon, /remera blanca/i);
  assert.doesNotMatch(pClon, /misma ropa de la foto/i);

  const pPalabra = buildCloneVideoPrompt({
    phrases: ['Hola', 'hoy', 'mirá', 'esto'],
    look: 'clon',
    unit: 'palabra',
    language: 'es-AR'
  });
  assert.ok(pPalabra.includes(AVATAR_WARDROBE_LINE), 'debería incluir AVATAR_WARDROBE_LINE en unit palabra por defecto');
  assert.doesNotMatch(pPalabra, /misma ropa de la foto/i);

  const pLegacy = buildCloneVideoPrompt({
    phrases: ['Mirá esto.'],
    look: 'clon',
    keepBackground: true,
    matchAvatarWardrobe: false
  });
  assert.ok(!pLegacy.includes(AVATAR_WARDROBE_LINE), 'matchAvatarWardrobe: false no debe imponer AVATAR_WARDROBE_LINE');
  assert.match(pLegacy, /misma ropa/i);
});

test('buildSilentPresencePrompt genera prompt sin diálogo, boca cerrada, ~10 s y AVATAR_WARDROBE_LINE', () => {
  const prompt = buildSilentPresencePrompt({ angle: 'plano_medio', language: 'es-AR', look: 'avatar' });
  assert.ok(prompt.includes(AVATAR_WARDROBE_LINE), 'debería incluir AVATAR_WARDROBE_LINE');
  assert.match(prompt, /10 segundos/i);
  assert.match(prompt, /boca cerrada/i);
  assert.match(prompt, /sin di[aá]logo|sin hablar/i);
  const banned = /persona real|mismo rostro|tatuajes|torso|sin remera|fotorrealista|voz real|foto de perfil|idénticos a la foto|pijama/i;
  assert.doesNotMatch(prompt, banned);
  assert.doesNotMatch(buildSilentPresencePrompt({ angle: 'plano_medio', language: 'es-AR', look: 'avatar', keepPhoto: true }), banned);
  assert.ok(prompt.includes(AVATAR_FAITHFUL_LOOK_LINE), 'buildSilentPresencePrompt debe incluir fidelidad visual');
});

test('todos los prompts de Avatar y MI clon incluyen fidelidad visual sin agregar barba ni accesorios', () => {
  const banned = /persona real|mismo rostro|tatuajes|torso|sin remera|fotorrealista|voz real|foto de perfil|idénticos a la foto|pijama|peinado cuidado/i;
  const cases = [
    buildAvatarVideoPrompt({ hooks: ['a uno', 'b dos', 'c tres'], voiceSeed: 'c1' }),
    buildAvatarVideoPrompt({ hooks: ['a uno'], keepPhoto: true, voiceSeed: 'c1' }),
    buildCloneVideoPrompt({ phrases: ['Hola', 'vos', 'yo'], unit: 'palabra', look: 'clon', voiceSeed: 'c1' }),
    buildCloneVideoPrompt({ phrases: ['Mirá esto.'], unit: 'frase', look: 'clon', voiceSeed: 'c1' }),
    buildCloneVideoPrompt({ phrases: ['Mirá esto.'], unit: 'frase', look: 'avatar', voiceSeed: 'c1' }),
    buildCloneVideoPrompt({ phrases: ['Mirá esto.'], matchAvatarWardrobe: false, voiceSeed: 'c1' }),
    buildSilentPresencePrompt({ angle: 'plano_medio', language: 'es-AR', look: 'avatar' })
  ];
  for (const p of cases) {
    assert.ok(p.includes(AVATAR_FAITHFUL_LOOK_LINE), 'falta AVATAR_FAITHFUL_LOOK_LINE');
    assert.ok(p.includes(AVATAR_NO_TEXT_LINE), 'falta AVATAR_NO_TEXT_LINE');
    assert.match(p, /vello facial/i);
    assert.match(p, /no agregues, no oscurezcas ni engroses barba ni bigote/i);
    assert.match(p, /sin subtítulos, sin letras, sin texto en pantalla/i);
    assert.doesNotMatch(p, /reels con texto|texto que se explica|con texto o voz en off/i);
    assert.doesNotMatch(p, banned);
  }
});

test('AssistantDirector.pickCues y AvatarAutopilot.pickAvatarPhraseClips excluyen clips de silencio', () => {
  const AD = loadAssistantDirector();
  const AA = loadAvatarAutopilot();

  const items = [
    { id: 'sil1', url: 'https://x/sil1.mp4', category: 'avatar', isAvatarHook: true, avatarRole: 'silent', avatarPhrase: '', look: 'avatar' },
    { id: 'sil2', url: 'https://x/sil2.mp4', category: 'avatar', isAvatarHook: true, spokenRole: 'silencio', avatarPhrase: 'Silencio 10s', look: 'avatar' },
    { id: 'av1', url: 'https://x/av1.mp4', category: 'avatar', isAvatarHook: true, avatarSourceId: 'A', avatarPhraseIndex: 0, avatarPhrase: 'Mirá esto antes de seguir.', look: 'avatar' },
    { id: 'av2', url: 'https://x/av2.mp4', category: 'avatar', isAvatarHook: true, avatarSourceId: 'B', avatarPhraseIndex: 0, avatarPhrase: 'Te explico por qué pasa.', look: 'avatar' },
    { id: 'av3', url: 'https://x/av3.mp4', category: 'avatar', isAvatarHook: true, avatarSourceId: 'C', avatarPhraseIndex: 0, avatarPhrase: 'Seguime para más de esto.', look: 'avatar', avatarCloser: true }
  ];

  const cues = AD.pickCues(items, { length: 'corto', uses: {}, rnd: () => 0 });
  assert.ok(cues, 'pickCues debería devolver cues con los clips hablados');
  const cueUrls = [cues.opener, ...(cues.mids || []), cues.closer].filter(Boolean).map(c => c.url);
  assert.ok(!cueUrls.includes('https://x/sil1.mp4'), 'pickCues no debe elegir avatarRole silent');
  assert.ok(!cueUrls.includes('https://x/sil2.mp4'), 'pickCues no debe elegir spokenRole silencio');

  const onlySilentAD = AD.pickCues(items.slice(0, 2), { length: 'corto', uses: {}, rnd: () => 0 });
  assert.equal(onlySilentAD, null, 'pickCues con solo clips de silencio debe devolver null');

  const picked = AA.pickAvatarPhraseClips(items, { count: 3, rnd: () => 0.5 });
  assert.ok(Array.isArray(picked) && picked.length > 0, 'pickAvatarPhraseClips debería devolver clips hablados');
  assert.ok(picked.every(c => c.avatarRole !== 'silent' && c.spokenRole !== 'silencio'), 'pickAvatarPhraseClips debe excluir silencio');

  const onlySilentAA = AA.pickAvatarPhraseClips(items.slice(0, 2), { count: 3, rnd: () => 0.5 });
  assert.ok(!onlySilentAA || onlySilentAA.length === 0, 'pickAvatarPhraseClips con solo silencio no debe elegir ninguno');
});

test('AssistantDirector.planTimeline soporta fillers de type image y devuelve clips con type image', () => {
  const AD = loadAssistantDirector();
  const cues = {
    opener: { mediaIndex: 0, dur: 2.5 },
    closer: { mediaIndex: 1, dur: 2.2 }
  };
  const blocks = [{ title: 'Idea', dur: 4 }];
  const fillers = [{ type: 'image', mediaIndex: 0 }];
  const tl = AD.planTimeline({ cues, blocks, fillers, length: 'corto', transitions: ['zoom-in'] });
  assert.ok(tl && Array.isArray(tl.clips), 'planTimeline debería devolver clips');
  const imageClips = tl.clips.filter(c => c.type === 'image');
  assert.ok(imageClips.length >= 1, 'debería incluir al menos un clip con type: image');
  assert.equal(imageClips[0].mediaIndex, 0);
});

// agency-routes.mjs es el orquestador; las rutas viven en routes/*.mjs
function agencyRoutesSource() {
  const routesDir = path.join(ROOT, 'routes');
  const mods = fs.existsSync(routesDir) ? fs.readdirSync(routesDir).filter(f => f.endsWith('.mjs')).sort() : [];
  return [path.join(ROOT, 'agency-routes.mjs'), ...mods.map(f => path.join(routesDir, f))].map(f => fs.readFileSync(f, 'utf8')).join('\n');
}

test('agency-routes.mjs soporta kind silent, clone/words/reset-wardrobe, avatarSlotsPromptBlock y media/prejoin, y pasa node --check', () => {
  const src = agencyRoutesSource();
  assert.match(src, /b\.kind\s*===\s*'silent'|silentMode/);
  assert.match(src, /\/api\/agency\/admin\/clients\/:id\/clone\/words\/reset-wardrobe/);
  assert.match(src, /avatarSlotsPromptBlock/);
  assert.match(src, /\/api\/agency\/admin\/clients\/:id\/media\/prejoin/);
  execFileSync(process.execPath, ['--check', path.join(ROOT, 'agency-routes.mjs')]);
});
