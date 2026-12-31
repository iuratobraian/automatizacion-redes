import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import sharp from 'sharp';
import { renderTemplateSlide, buildTemplateTextSvg, EDITOR_ASSETS_DIR } from '../editor-template-renderer.mjs';
import { buildStockCarouselFolder, nextTemplateStyle } from '../local-carousel-factory.mjs';
import { generateAutoCarouselsForClient } from '../carousel-director.mjs';

const EP = createRequire(import.meta.url)('../fabrica de reels/editor-plantillas.js');

test('catálogo: 40 plantillas con archivo, miniatura, zona dentro del lienzo y 20 fuentes con archivo', () => {
  assert.equal(EP.TEMPLATES.length, 40);
  assert.equal(EP.FONTS.length, 20);
  for (const t of EP.TEMPLATES) {
    assert.ok(fs.existsSync(path.join(EDITOR_ASSETS_DIR, t.file)), t.file);
    assert.ok(fs.existsSync(path.join(EDITOR_ASSETS_DIR, t.thumb)), t.thumb);
    const z = t.zone;
    assert.ok(z.x >= 0 && z.y >= 0 && z.x + z.w <= 1 && z.y + z.h <= 1, t.id);
  }
  for (const f of EP.FONTS) assert.ok(fs.existsSync(path.join(EDITOR_ASSETS_DIR, f.file)), f.file);
});

test('elige la plantilla por rol: portada, lista y cierre', () => {
  const plan = EP.planCarouselTemplates([{}, { headline: '5 consejos para vender' }, {}, {}], { set: 'pastel', seed: 3 });
  assert.equal(plan[0].templateId, 'pastel-01');
  assert.equal(plan[1].templateId, 'pastel-05');
  assert.equal(plan[3].templateId, 'pastel-10');
  const dark = EP.planCarouselTemplates([{}, {}, {}], { set: 'dorado', presetId: 'oscuro-dorado' });
  assert.ok(dark.every(p => EP.TEMPLATE_BY_ID[p.templateId].dark));
});

test('preset oscuro: Archivo Expanded Black Italic en blanco y palabra en dorado', () => {
  const { svg } = buildTemplateTextSvg({ templateId: 'dorado-01', presetId: 'oscuro-dorado', headline: 'Tu marca merece verse premium', highlightWord: 'premium' });
  assert.match(svg, /font-family="'Archivo Expanded Black'" font-style="italic"/);
  assert.match(svg, /fill="#FFFFFF">Tu /);
  assert.match(svg, /fill="#D4AF37">premium/);
});

test('render servidor: carrusel 1080×1350 e historia 1080×1920', async () => {
  const a = await renderTemplateSlide({ templateId: 'editorial-05', headline: 'Tres claves', items: ['Uno', 'Dos'] });
  const b = await renderTemplateSlide({ templateId: 'impacto-10', width: 1080, height: 1920, headline: 'Cierre', cta: 'Seguime' });
  const ma = await sharp(a.buffer).metadata(), mb = await sharp(b.buffer).metadata();
  assert.deepEqual([ma.width, ma.height, mb.width, mb.height], [1080, 1350, 1080, 1920]);
  assert.ok(b.zone.y >= 220 && b.zone.y + b.zone.h <= 1920 - 290);
});

test('carrusel local sobre plantillas: rota estilos y el director sube una lámina por rol', async () => {
  const { items, source, groupId } = await buildStockCarouselFolder({ id: 'c1', niche: 'cafe' }, { count: 4, now: 5000 });
  assert.equal(source, 'plantillas');
  assert.equal(items.length, 4);
  assert.equal(nextTemplateStyle({ autoContentConfig: { localCarouselStockIds: [items[0].stockId] } }).set, 'editorial');
  const uploaded = [];
  const created = await generateAutoCarouselsForClient({ id: 'c1', niche: 'cafe', businessName: 'Café', uploads: items, posts: [] }, {
    groupId, renderOverlays: true, maxPerRun: 1, requireAiPlan: false, aiRetries: 0, fetchImpl: async () => { throw new Error('sin red'); },
    uploadImageFn: async (buf, name) => { uploaded.push(name); return `https://x/${name}`; }
  });
  assert.equal(created.length, 1);
  assert.equal(uploaded.length, 4);
  assert.equal(created[0].templateIds[0].endsWith('-01'), true);
  assert.ok(/-(09|10)$/.test(created[0].templateIds[3]));
  assert.ok(created[0].templateIds.every(id => EP.TEMPLATE_BY_ID[id].dark));
  assert.ok(created[0].mediaUrls.every(u => u.startsWith('https://x/')));
});

test('autopiloto: efectos nuevos según el guion (text-fx3.js)', async () => {
  const vm = await import('node:vm');
  const reg = {};
  const ctx = vm.createContext({
    window: {
      DynamicFX: { registerWidget: w => { reg[w.id] = w; }, helpers: { clamp: (v, a, b) => Math.max(a, Math.min(b, v)), easeOutCubic: t => t, easeOutBack: t => t, TEXT_FONT: 'sans-serif' } },
      FabricaTextKit: { layout: () => ({}), hexOk: () => false, noShadow: () => {} }
    }
  });
  vm.runInContext(fs.readFileSync(new URL('../fabrica de reels/text-fx3.js', import.meta.url), 'utf8'), ctx);
  const E = ctx.window.FabricaEntryFx;
  assert.equal(Object.keys(reg).length, 55);
  assert.equal(E.forContext('5 errores que hunden tu negocio')[0], 'fx-viral-contador');
  assert.ok(E.forContext('Mito vs realidad').includes('fx-viral-antes-despues'));
  assert.ok(E.forContext('¿Sabías por qué nadie te compra?').includes('fx-viral-censurado'));
  assert.equal(E.forContext('hola qué tal').length, 0);
  assert.equal(E.ctaFor('Seguime para más')[0], 'fx-viral-cta-circular');
  assert.equal(E.ctaFor('Guardalo').length, 0); // sin texto correcto para «guardar», no se usa
  for (const id of Object.keys(reg)) assert.ok(E.list.some(x => x.id === id));
});
