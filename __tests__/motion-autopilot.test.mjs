import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { searchStock, isAllowedPixabayFile } from '../karen-agency-vercel/api/_shared/pixabay.mjs';

// Carga motion-autopilot.js con DynamicFX / MotionStickers / DirectorDesign falsos (solo registran lo pedido)
function loadAutopilot({ sceneFor = () => null } = {}) {
  const code = fs.readFileSync(new URL('../fabrica de reels/motion-autopilot.js', import.meta.url), 'utf8');
  const ids = ['ms-tip-bulb', 'ms-error-dialog', 'cinematic-headline', 'spotlight-reveal', 'particle-reveal', 'chrome-typography',
    'crystal-save', 'save-this', 'magnetic-cta', 'neon-heart', 'glass-follow-card', 'liquid-comment'];
  const stk = ['eyes-look', 'mind-blown', 'hand-wave', 'comic-burst', 'think-tilt', 'alert-shake', 'bulb-flicker', 'check-pop',
    'star-twinkle', 'target-hit', 'clap-hands', 'hundred-stamp', 'money-bounce', 'rocket-launch', 'typing-bubble', 'tap-finger', 'arrow-down', 'heart-pop'];
  const window = {
    DynamicFX: { byId: Object.fromEntries(ids.map(id => [id, { id }])), createEffect: (id, o) => ({ preset: id, modelId: id, ...o }) },
    MotionStickers: { byId: Object.fromEntries(stk.map(id => [id, { id, anim: 'pop' }])) },
    DirectorDesign: { sceneFor }
  };
  vm.runInNewContext(code, { window, console, Math, Set, Map, Array, Object, Number, String, Boolean, RegExp });
  return window.MotionAutopilot;
}

const segs = [
  { text: 'Esto le pasa a todos', start: 0, dur: 2.5, role: 'hook' },
  { text: 'El error más común es no medir', start: 2.5, dur: 3 },
  { text: 'Tip: anotá todo cada día', start: 5.5, dur: 3 },
  { text: 'Lo que nadie te cuenta del proceso', start: 8.5, dur: 3 },
  { text: 'Guardá este video para después', start: 11.5, dur: 3, role: 'cta' }
];

test('coloca piezas solo donde la frase lo justifica y un 3D de guardar en el cierre', () => {
  const MA = loadAutopilot({ sceneFor: t => (/tip/i.test(t) ? { id: 'ms-tip-bulb', full: true, props: { title: t } } : null) });
  const out = MA.place({ id: 'r1', hook: 'x', cfg: {} }, segs, { widgetY: 0.6 });
  assert.ok(out.fx.some(f => f.preset === 'ms-tip-bulb' && f.start >= 5.5 && f.start < 6), 'escena del tip en su momento');
  const cta = out.fx.find(f => f.start >= 11.5);
  assert.ok(cta && ['crystal-save', 'save-this'].includes(cta.preset), 'widget 3D de guardar en el cierre');
  // Por defecto NO agrega stickers/emojis automáticos (estética editorial limpia)
  assert.equal(out.stickers.length, 0, 'sin stickers automáticos por defecto');
  // Cada sonido acompaña la entrada de un widget, nunca suelto, y máximo 3
  const starts = out.fx.map(f => f.start);
  out.sfx.forEach(x => assert.ok(starts.some(t => Math.abs(t - x.time) < 0.3), `sonido suelto en ${x.time}`));
  assert.ok(out.sfx.length >= 1 && out.sfx.length <= 3);
  // Sin repetir modelo y todo marcado para poder rehacerlo
  assert.equal(new Set(out.fx.map(f => f.preset)).size, out.fx.length);
  [...out.fx, ...out.stickers, ...out.sfx].forEach(x => assert.equal(x.motionAuto, true));
  // Sonidos separados al menos 3,5 s
  const times = out.sfx.map(s => s.time).sort((a, b) => a - b);
  times.slice(1).forEach((t, k) => assert.ok(t - times[k] >= 3.5));
});

test('no pone widget central ni stickers automáticos donde ya hay una tarjeta (solo con allowEmojis)', () => {
  const MA = loadAutopilot();
  const cleanOut = MA.place({ id: 'r2', cfg: {} }, segs.slice(0, 4).map((s, k) => (k ? { ...s, role: 'value' } : s)), { busy: [[2.5, 11.5]] });
  assert.equal(cleanOut.fx.length, 0);
  assert.equal(cleanOut.stickers.length, 0);
  const emojiOut = MA.place({ id: 'r2', cfg: {} }, segs.slice(0, 4).map((s, k) => (k ? { ...s, role: 'value' } : s)), { busy: [[2.5, 11.5]], allowEmojis: true });
  const side = emojiOut.stickers.filter(s => s.start >= 2.5);
  assert.equal(side.length, 3);
  side.forEach(s => assert.ok(s.x <= 0.16 || s.x >= 0.84));
});

test('strip quita solo lo del piloto automático', () => {
  const MA = loadAutopilot();
  const cfg = { dynamicFx: [{ id: 'a' }, { id: 'b', motionAuto: true }], stickers: [{ motionAuto: true }], customSfx: [{ id: 'm' }] };
  MA.strip(cfg);
  assert.deepEqual(cfg.dynamicFx.map(f => f.id), ['a']);
  assert.equal(cfg.stickers.length, 0);
  assert.equal(cfg.customSfx.length, 1);
});

test('searchStock mezcla Pixabay y Pexels intercalados y el proxy acepta pexels.com', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    const u = String(url);
    if (u.includes('pixabay.com/api/videos')) {
      return new Response(JSON.stringify({ totalHits: 2, hits: [1, 2].map(id => ({ id, tags: 'pizza', duration: 8, videos: { medium: { url: `https://cdn.pixabay.com/v${id}.mp4`, width: 1080, height: 1920 } } })) }));
    }
    if (u.includes('api.pexels.com/videos/search')) {
      return new Response(JSON.stringify({ total_results: 1, videos: [{ id: 9, duration: 7, url: 'https://www.pexels.com/video/mujer-cocinando-pizza-9/', image: 'https://images.pexels.com/v9.jpg',
        video_files: [{ link: 'https://videos.pexels.com/video-files/9/hd.mp4', file_type: 'video/mp4', width: 1080, height: 1920 }, { link: 'https://evil.example/x.mp4', file_type: 'video/mp4', width: 720, height: 1280 }] }] }));
    }
    throw new Error(`fetch inesperado ${u}`);
  };
  try {
    const out = await searchStock({ q: 'pizza', kind: 'video', key: 'px', pexels: 'pe' });
    assert.equal(out.ok, true);
    assert.deepEqual(out.items.map(i => i.source), ['pixabay', 'pexels', 'pixabay']);
    const pe = out.items[1];
    assert.equal(pe.id, 'pexels-9');
    assert.match(pe.tags, /pizza/);
    assert.equal(pe.url, 'https://videos.pexels.com/video-files/9/hd.mp4');
    const only = await searchStock({ q: 'pizza', kind: 'video', key: '', pexels: '' });
    assert.equal(only.ok, false);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(isAllowedPixabayFile('https://videos.pexels.com/video-files/1/a.mp4'), true);
  assert.equal(isAllowedPixabayFile('https://evil.example/a.mp4'), false);
});
