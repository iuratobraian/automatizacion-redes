import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { instagramIssues, ensureInstagramMp4, probeVideo } from '../video-compat.mjs';
import { parseReelScripts, upgradeScriptStrategy } from '../karen-agency-vercel/api/_shared/reel-scripts.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadDirector() {
  const ctx = { window: {}, document: { readyState: 'complete', getElementById: () => null, addEventListener() {} }, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'fabrica de reels', 'reel-director.js'), 'utf8'), ctx);
  return ctx.window.ReelDirector;
}

test('Director: guion de pantalla en orden gancho → pantallas → regalo → descripción, un texto por escena', () => {
  const D = loadDirector();
  const plan = D.planFor({
    hook: 'Si tenés una pizzería, tus pedidos llegan fríos por esto',
    screens: ['El cliente espera 50 minutos', 'La caja no conserva el calor', 'Casi todos culpan al cadete', 'Hay un paso que nadie hace'],
    gift: 'checklist de delivery caliente',
    commentKeyword: 'CALIENTE',
    contentTypeCode: 'F'
  });
  assert.deepEqual(JSON.parse(JSON.stringify(plan.beats.map(b => b.kind))), ['hook', 'screen', 'screen', 'screen', 'screen', 'gift', 'desc']);
  assert.match(plan.beats[5].sub, /CALIENTE/);
  assert.match(plan.beats[6].text, /descripción/);
  assert.ok(plan.beats.every(b => b.dur >= 2.4 && b.dur <= 3.8));
});

test('Director: el cierre cambia según el tipo A–G (no todos terminan con regalo) y funciona sin IA', () => {
  const D = loadDirector();
  const base = { hook: 'Tres errores al elegir un gimnasio', screens: ['Pagás un año entero', 'No probás el horario pico', 'Ignorás al profe'], gift: 'checklist' };
  const close = code => { const p = D.planFor({ ...base, contentTypeCode: code }); return [p.format, p.beats[p.beats.length - 1].kind]; };
  assert.deepEqual(JSON.parse(JSON.stringify(close('F'))), ['regalo', 'desc']);
  assert.deepEqual(JSON.parse(JSON.stringify(close('C'))), ['pregunta', 'close']);
  assert.deepEqual(JSON.parse(JSON.stringify(close('E'))), ['seguir', 'close']);
  assert.equal(close('B')[0], 'regalo', 'educación con regalo explícito');
  assert.equal(D.planFor({ ...base, gift: '', contentTypeCode: 'B' }).format, 'guardar');
  // Sin IA (guion del banco local, sin tipo): un lote de ganchos distintos no sale todo igual
  const formats = new Set(['Uno', 'Dos tres', 'Cuatro cinco seis', 'Siete', 'Ocho nueve', 'Diez once', 'Doce'].map(h => D.planFor({ hook: h, problem: 'Algo pasa acá todos los días' }).format));
  assert.ok(formats.size >= 3);
});

test('Director: descarta las frases plantilla del motor y completa con el dossier del cliente', () => {
  const D = loadDirector();
  const row = { hook: 'Tu delivery llega frío', messages: ['Por qué aparece y qué costo tiene', 'Qué conviene revisar primero', 'Un cambio concreto para probar hoy'], problem: 'Si te pasa que tu delivery llega frío, probablemente estás intentando resolver gastronomía sin un criterio claro.' };
  const plain = D.planFor(row).beats.filter(b => b.kind === 'screen').map(b => b.text);
  assert.ok(plain.every(s => !/qué costo tiene|revisar primero|criterio claro|casi nadie hace/i.test(s)));
  // Con estrategia cargada, las pantallas salen de los dolores/errores reales del cliente
  const ctx = { window: { KSStrategy: { get: () => ({ dossier: { painPoints: ['La pizza llega tibia', 'El pedido tarda más de una hora'], commonMistakes: ['Usar cajas sin ventilación'] } }) } }, document: { readyState: 'complete', getElementById: () => null, addEventListener() {} }, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'fabrica de reels', 'reel-director.js'), 'utf8'), ctx);
  const withDossier = ctx.window.ReelDirector.planFor(row).beats.filter(b => b.kind === 'screen').map(b => b.text);
  assert.ok(withDossier.length >= 3);
  assert.ok(withDossier.some(s => /tibia|una hora|ventilación/.test(s)));
});

test('Director: sin "pantallas" las arma desde problema/desarrollo y saca la palabra del CTA', () => {
  const D = loadDirector();
  const plan = D.planFor({ hook: '¿Tu tienda recibe consultas y no vende?', problem: 'Respondés tarde y el cliente se va. Pasa sobre todo de noche.', development: 'El que contesta primero se queda con la venta', cta: 'Comentá "DM" y te paso la guía' });
  const screens = plan.beats.filter(b => b.kind === 'screen').map(b => b.text);
  assert.ok(screens.length >= 2);
  assert.equal(screens[0], 'Respondés tarde y el cliente se va');
  assert.equal(plan.keyword, 'DM');
});

test('Guiones: la IA trae pantallas/regalo/palabra/búsqueda y la descripción con la solución no se pisa', () => {
  const raw = JSON.stringify([{
    gancho: 'Si tenés una pizzería, tus pedidos llegan fríos por esto',
    pantallas: ['El cliente espera 50 minutos', 'La caja no conserva el calor', 'Casi todos culpan al cadete'],
    regalo: 'checklist de delivery caliente', palabraClave: 'caliente!', busquedaVideo: 'pizza delivery night',
    problema: 'Los pedidos llegan tibios y el cliente no vuelve a pedir.', revelacion: 'El calor se pierde en la espera dentro del local, no en la moto.',
    descripcion: '✅ La solución:\n1. Armá la caja al final\n2. Usá bolsa térmica\n\n🎁 Comentá CALIENTE y te mando el checklist.\n\n¿A vos te llegó fría alguna vez?'
  }]);
  const [s] = parseReelScripts(raw, 1, 'gastronomía');
  assert.equal(s.screens.length, 3);
  assert.equal(s.commentKeyword, 'CALIENTE');
  assert.equal(s.mediaQuery, 'pizza delivery night');
  assert.match(s.description, /^✅ La solución:/);
});

test('Guiones viejos sin "✅" pasan al formato solución en la descripción + regalo', () => {
  const s = upgradeScriptStrategy({ hook: '¿Tu tienda no vende?', solution: 'Respondé en menos de 5 minutos', cta: 'Comentá "DM"' });
  assert.match(s.description, /^✅ La solución:\n1\. Respondé en menos de 5 minutos/);
  assert.doesNotMatch(s.description, /🎁/, 'sin regalo en el guion no se inventa uno');
  const g = upgradeScriptStrategy({ hook: '¿Tu tienda no vende?', solution: 'Respondé rápido', cta: 'Comentá "DM"', gift: 'la plantilla de respuestas' });
  assert.match(g.description, /🎁 Comentá DM y te mando la plantilla de respuestas/);
  const own = upgradeScriptStrategy({ hook: 'x', description: 'Una descripción propia del guion, con el problema, la solución y el llamado a la acción.' });
  assert.match(own.description, /^Una descripción propia/);
});

test('instagramIssues detecta VP9/Opus en .mp4, fps bajos y rango completo', () => {
  assert.deepEqual(instagramIssues({ format: 'mov,mp4,m4a', fps: 30, video: { codec_name: 'h264', pix_fmt: 'yuv420p', width: 1080, height: 1920 }, audio: { codec_name: 'aac' } }), []);
  const bad = instagramIssues({ format: 'mov,mp4,m4a', fps: 3.8, video: { codec_name: 'vp9', pix_fmt: 'yuvj420p', width: 1080, height: 1920 }, audio: { codec_name: 'opus' } });
  assert.ok(bad.includes('video vp9') && bad.includes('audio opus') && bad.some(x => x.includes('fps')) && bad.some(x => x.includes('yuvj420p')));
});

test('Charla: los trozos largos de la transcripción se parten en grupos de 3 palabras sin solaparse', async () => {
  const { normalizeChunks } = await import('../video-transcribe.mjs');
  const out = normalizeChunks([
    { start: 0, end: 0.8, text: 'Tu primer millón' },
    { start: 0.6, end: 4, text: 'Luego lo vas a meter en edits y le vas a poner una música' },
    { start: 60, end: 61, text: 'fuera del video' }
  ], 10);
  assert.equal(out[0].text, 'Tu primer millón');
  assert.equal(out[0].end, 0.6, 'el trozo anterior se corta donde empieza el siguiente');
  assert.ok(out.slice(1).every(c => c.text.split(' ').length <= 3));
  assert.ok(out.every((c, k) => k === 0 || c.start >= out[k - 1].end - 0.01));
  assert.ok(out.every(c => c.end <= 10));
});

const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();

test('ensureInstagramMp4 convierte un «.mp4» VP9 a H.264/AAC 30 fps y deja quieto uno que ya sirve', { skip: !hasFfmpeg && 'sin ffmpeg' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ks-vc-'));
  const src = path.join(dir, 'reel.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=270x480:rate=10:duration=1', '-f', 'lavfi', '-i', 'sine=duration=1',
    '-c:v', 'libvpx-vp9', '-c:a', 'libopus', '-shortest', src]);
  const out = await ensureInstagramMp4(src);
  assert.equal(out.converted, true);
  const p = await probeVideo(out.path);
  assert.equal(p.video.codec_name, 'h264');
  assert.equal(p.audio.codec_name, 'aac');
  assert.equal(Math.round(p.fps), 30);
  const again = await ensureInstagramMp4(out.path);
  assert.equal(again.converted, false);
  fs.rmSync(dir, { recursive: true, force: true });
});
