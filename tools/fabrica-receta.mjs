#!/usr/bin/env node
/**
 * fabrica-receta.mjs — Crear reels de la Fábrica con una receta JSON, sin abrir el editor.
 * ─────────────────────────────────────────────────────────────────────────────
 * Pensado para agentes de IA (Claude Code, Antigravity, Gemini CLI, n8n…). Abre la Fábrica en
 * un Chrome oculto, aplica la receta con window.ReelRecipe y devuelve resultados en disco.
 *
 *   node tools/fabrica-receta.mjs catalogo  [--salida catalogo.json]
 *   node tools/fabrica-receta.mjs validar   receta.json
 *   node tools/fabrica-receta.mjs vista     receta.json [--salida carpeta]   (rápido, sin exportar)
 *   node tools/fabrica-receta.mjs exportar  receta.json [--salida carpeta] [--calidad 1080x1920@30]
 *
 * Opciones: --url http://127.0.0.1:4173 (si no responde, levanta "fabrica de reels/server.mjs")
 *           --ver (muestra la ventana)  ·  --cuadros 8 (cuadros por hoja de vista previa)
 *
 * Los medios de la receta pueden ser URLs (http…) o rutas locales (relativas a la receta).
 * La última línea de la salida es siempre:  RESULTADO:{...json...}
 * Código de salida: 0 = ok · 1 = error · 2 = receta inválida.
 */
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const FACTORY_DIR = path.join(ROOT, 'fabrica de reels');

const argv = process.argv.slice(2);
const cmd = argv[0];
const flag = (name, def = '') => {
  const i = argv.indexOf(`--${name}`);
  if (i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1];
  const eq = argv.find(a => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : def;
};
const has = name => argv.includes(`--${name}`);
const recipePath = argv[1] && !argv[1].startsWith('--') ? path.resolve(argv[1]) : '';
const baseUrl = flag('url', 'http://127.0.0.1:4173').replace(/\/$/, '');

function finish(code, payload) {
  console.log(`RESULTADO:${JSON.stringify(payload)}`);
  process.exitCode = code;
}

if (!['catalogo', 'validar', 'vista', 'exportar'].includes(cmd)) {
  console.log('Uso: node tools/fabrica-receta.mjs <catalogo|validar|vista|exportar> [receta.json] [--salida carpeta]');
  finish(1, { ok: false, error: 'Comando desconocido' });
  process.exit();
}
if (cmd !== 'catalogo' && (!recipePath || !fs.existsSync(recipePath))) {
  finish(1, { ok: false, error: `No encuentro la receta: ${recipePath || '(falta la ruta)'}` });
  process.exit();
}

async function reachable(url) {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(2500) }); return r.ok; } catch { return false; }
}

// Si la Fábrica no está levantada, la levanta este mismo proceso (y la apaga al terminar)
let serverChild = null;
async function ensureServer() {
  if (await reachable(`${baseUrl}/`)) return;
  const port = new URL(baseUrl).port || '4173';
  console.log(`🏭 Levantando la Fábrica en ${baseUrl}…`);
  serverChild = spawn(process.execPath, [path.join(FACTORY_DIR, 'server.mjs')], { cwd: ROOT, env: { ...process.env, REELS_PORT: port }, stdio: 'ignore' });
  for (let k = 0; k < 40; k++) {
    await new Promise(r => setTimeout(r, 250));
    if (await reachable(`${baseUrl}/`)) return;
  }
  throw new Error(`La Fábrica no respondió en ${baseUrl}`);
}

async function launch() {
  const opts = {
    headless: !has('ver'),
    args: ['--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows']
  };
  try { return await chromium.launch({ ...opts, channel: 'chrome' }); }
  catch { return chromium.launch(opts); }
}

// Medios locales: se sirven al navegador desde una ruta interna, sin copiarlos a ningún lado
async function localizeMedia(recipe, page) {
  const baseDir = path.dirname(recipePath);
  const files = [];
  for (const r of recipe.reels || []) {
    for (const m of r.medios || []) {
      if (!m?.url) continue;
      const isLocal = fs.existsSync(m.url) || !/^(https?:|data:|blob:|\/)/i.test(m.url);
      if (!isLocal) continue;
      const abs = path.isAbsolute(m.url) ? m.url : path.resolve(baseDir, m.url);
      if (!fs.existsSync(abs)) throw new Error(`No existe el archivo local: ${m.url}`);
      const idx = files.indexOf(abs) >= 0 ? files.indexOf(abs) : files.push(abs) - 1;
      m.url = `${baseUrl}/__receta_media/${idx}/${encodeURIComponent(path.basename(abs))}`;
    }
  }
  if (files.length) {
    await page.route('**/__receta_media/**', route => {
      const idx = Number(new URL(route.request().url()).pathname.split('/')[2]);
      const file = files[idx];
      if (!file) return route.fulfill({ status: 404 });
      return route.fulfill({ path: file });
    });
  }
  return files.length;
}

let browser;
const files = []; // fuera del try: si algo corta a mitad, el RESULTADO igual lista lo que ya se escribió
try {
  await ensureServer();
  browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('pageerror', e => console.log(`[página] ${String(e.message).slice(0, 200)}`));
  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForFunction(() => window.ReelRecipe && window.ReelsFactory && window.ReelStudio, null, { timeout: 60_000 });
  await page.waitForTimeout(1500);

  if (cmd === 'catalogo') {
    const cat = await page.evaluate(() => window.ReelRecipe.catalog());
    const out = flag('salida');
    if (out) fs.writeFileSync(out, JSON.stringify(cat, null, 2));
    else console.log(JSON.stringify(cat, null, 2));
    finish(0, { ok: true, salida: out || null, plantillas: cat.plantillas.length, fuentes: cat.fuentes.length, transiciones: cat.transiciones.length, widgets: cat.widgets.length });
  } else {
    const recipe = JSON.parse(fs.readFileSync(recipePath, 'utf8'));
    const v = await page.evaluate(r => window.ReelRecipe.validate(r), recipe);
    v.warnings.forEach(w => console.log(`⚠️ ${w}`));
    v.errors.forEach(e => console.log(`❌ ${e}`));
    if (!v.ok) {
      finish(2, { ok: false, errors: v.errors, warnings: v.warnings });
    } else if (cmd === 'validar') {
      finish(0, { ok: true, reels: recipe.reels.length, warnings: v.warnings });
    } else {
      const localCount = await localizeMedia(v.recipe, page);
      if (localCount) console.log(`📁 ${localCount} archivo(s) local(es) servidos a la Fábrica`);
      console.log(`🎬 Armando ${v.recipe.reels.length} reel(s)…`);
      const applied = await page.evaluate(r => window.ReelRecipe.apply(r), v.recipe);
      const outDir = path.resolve(flag('salida', path.join(path.dirname(recipePath), `${path.basename(recipePath, '.json')}-salida`)));
      fs.mkdirSync(outDir, { recursive: true });
      let extra = {};
      if (cmd === 'vista') {
        const frames = Math.max(3, Math.min(16, Number(flag('cuadros', '8')) || 8));
        for (let i = 0; i < applied.reels; i++) {
          const prev = await page.evaluate(([idx, n]) => window.ReelRecipe.preview(idx, { frames: n, width: 180 }), [i, frames]);
          const file = path.join(outDir, `vista-${String(i + 1).padStart(2, '0')}.jpg`);
          fs.writeFileSync(file, Buffer.from(prev.dataUrl.split(',')[1], 'base64'));
          files.push({ archivo: file, duracion: prev.duration });
          console.log(`🖼  ${file} (${prev.duration}s)`);
        }
      } else {
        const quality = flag('calidad');
        if (quality) {
          const okQ = await page.evaluate(q => { const sel = document.getElementById('exportQuality'); if (sel && [...sel.options].some(o => o.value === q)) { sel.value = q; return true; } return false; }, quality);
          if (!okQ) console.log(`⚠️ --calidad "${quality}" no coincide con ninguna opción de #exportQuality; se usa la calidad por defecto de la Fábrica.`);
        }
        const total = applied.durations.reduce((a, b) => a + b, 0);
        console.log(`⏺  Grabando en tiempo real (~${Math.ceil(total + applied.reels * 2)} s)…`);
        // Cada video viaja solo (sin juntar todo en un string gigante por CDP)
        await page.exposeFunction('__recetaGuardar', async f => {
          const file = path.join(outDir, path.basename(String(f.filename || `reel-${Date.now()}.webm`)));
          fs.writeFileSync(file, Buffer.from(f.base64, 'base64'));
          files.push({ archivo: file, tipo: f.mime, formato: f.format, paraRevisar: !!f.heldForReview });
          console.log(`✅ ${file}${f.heldForReview ? ' (para revisar)' : ''}`);
          return true;
        });
        const limiteS = Math.ceil(total * 3 + 120);
        let timer;
        const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`La exportación superó el tiempo máximo (${limiteS} s).`)), limiteS * 1000); });
        try {
          await Promise.race([page.evaluate(() => window.ReelRecipe.exportAll({ onFile: f => window.__recetaGuardar(f) })), timeout]);
        } finally { clearTimeout(timer); }
        const paraRevisar = files.filter(f => f.paraRevisar).length;
        const buenas = files.length - paraRevisar;
        const faltantes = Math.max(0, applied.reels - files.length);
        if (faltantes) console.log(`⚠️ Se pidieron ${applied.reels} reel(s) pero solo se exportaron ${files.length}: faltan ${faltantes}.`);
        if (paraRevisar) console.log(`⚠️ ${paraRevisar} pieza(s) quedaron retenidas para revisar (heldForReview).`);
        if (!buenas) { extra = { fallo: true }; finish(1, { ok: false, error: 'No salió ninguna pieza buena.', comando: cmd, reels: applied.reels, faltantes, paraRevisar, warnings: applied.warnings, archivos: files }); }
        else extra = { faltantes, paraRevisar };
      }
      if (!extra.fallo) finish(0, { ok: true, comando: cmd, reels: applied.reels, duraciones: applied.durations, warnings: applied.warnings, archivos: files, ...extra });
    }
  }
} catch (err) {
  console.log(`❌ ${err.message}`);
  finish(1, { ok: false, error: err.message, ...(files.length ? { archivos: files } : {}) });
} finally {
  await browser?.close().catch(() => {});
  if (serverChild) serverChild.kill();
}
