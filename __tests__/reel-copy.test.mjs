import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HOOK_FORMULAS, classifyHookFormula, scoreHookEs, pickBestHook, cleanAiTextEs, looksPortuguese,
  captionPreview, withCaptionFirstLine, closesTheLoop, CAPTION_PREVIEW_CHARS
} from '../karen-agency-vercel/api/_shared/reel-copy.mjs';

test('hay al menos 15 fórmulas con id único y ejemplos sin porcentajes', () => {
  assert.ok(HOOK_FORMULAS.length >= 15);
  assert.equal(new Set(HOOK_FORMULAS.map(f => f.id)).size, HOOK_FORMULAS.length);
  for (const f of HOOK_FORMULAS) {
    assert.ok(f.how && f.example && f.onScreen && f.trap, f.id);
    assert.ok(!/\d+\s?%/.test(f.example), f.id);
    assert.ok(f.onScreen.split(/\s+/).length <= 6, `${f.id}: en pantalla máx. 6 palabras`);
  }
});

test('reconoce la fórmula de ganchos ya escritos', () => {
  assert.equal(classifyHookFormula('Nadie te dice que el primer paso tiene que ser ridículo de chico'), 'nadie_te_dice');
  assert.equal(classifyHookFormula('Dejá de esperar a tenerlo todo resuelto para arrancar'), 'comando_negativo');
  assert.equal(classifyHookFormula('Este error me costó tres clientes en un mes'), 'costo_real');
  assert.equal(classifyHookFormula('Tres señales de que tu local necesita otra vidriera'), 'lista_corta');
  assert.equal(classifyHookFormula('Cuando el cliente te dice "después te aviso"'), 'situacion_pov');
  assert.equal(classifyHookFormula('Si vendés por Instagram y nadie te escribe, mirá esto'), 'si_sos');
  assert.equal(classifyHookFormula('¿Te ven las historias pero nadie te escribe?'), 'pregunta_especifica');
  assert.equal(classifyHookFormula('Hoy me desperté con la cabeza llena de proyectos.'), '');
});

test('el puntaje premia ganchos concretos y castiga relleno, saludos e IA (casos reales del cliente 4)', () => {
  const flojo = scoreHookEs('Hoy me desperté con la cabeza llena de proyectos.');
  const generico = scoreHookEs('El mapa digital que tu marca necesita hoy');
  const bueno = scoreHookEs('Nadie te dice que el primer paso tiene que ser ridículo de chico');
  assert.ok(bueno.score >= 75, `bueno: ${bueno.score}`);
  assert.ok(flojo.score < 50, `flojo: ${flojo.score}`);
  assert.ok(bueno.score > generico.score + 15, `${bueno.score} vs ${generico.score}`);
  assert.ok(generico.penalties.includes('suena a IA'));
  assert.ok(scoreHookEs('Hola chicos, hoy les cuento algo').penalties.includes('saludo'));
  assert.ok(scoreHookEs('Mirá esto 🔥').penalties.includes('emoji'));
  assert.equal(scoreHookEs('').score, 0);
});

test('el puntaje entiende tildes y ñ (no parte las palabras)', () => {
  assert.equal(scoreHookEs('Cuánto perdés por no cobrar la seña').words, 7);
});

test('pickBestHook ordena y conserva fórmula y versión corta', () => {
  const { best, ranked } = pickBestHook([
    { formula: 'comando_negativo', text: 'Dejá de esperar a tenerlo todo resuelto para arrancar', short: 'DEJÁ DE ESPERAR' },
    { formula: 'nadie_te_dice', text: 'Nadie te dice que el primer paso tiene que ser ridículo de chico', short: 'EL PRIMER PASO RIDÍCULO' },
    { text: 'Hoy me desperté con la cabeza llena de proyectos.' },
    null, '', { text: '   ' }
  ]);
  assert.equal(ranked.length, 3);
  assert.equal(ranked.at(-1).text, 'Hoy me desperté con la cabeza llena de proyectos.');
  assert.ok(best.short);
  assert.ok(['comando_negativo', 'nadie_te_dice'].includes(best.formula));
  assert.equal(pickBestHook([]).best, null);
});

test('limpieza: "no es X, es Y", tú → vos y emoji de en medio se conserva (caption real)', () => {
  const r = cleanAiTextEs('Si no lo puedes medir, no es una meta, es solo un deseo pasajero. Comenta METAS y te mando mi plantilla.');
  assert.equal(r.text, 'Si no lo podés medir, es solo un deseo pasajero. Comentá METAS y te mando mi plantilla.');
  assert.ok(r.changes.includes('"no es X, es Y"'));
  assert.ok(r.changes.includes('tú → vos'));
  const r2 = cleanAiTextEs('El estancamiento no es falta de capacidad, es exceso de pretensión.');
  assert.equal(r2.text, 'El estancamiento es exceso de pretensión.');
});

test('limpieza: marca "no es X sino Y" sin reescribirlo', () => {
  const r = cleanAiTextEs('Expandir tu marca no es cuestión de suerte, sino de estrategia.');
  assert.equal(r.text, 'Expandir tu marca no es cuestión de suerte, sino de estrategia.');
  assert.ok(r.flags.some(f => f.includes('sino')));
});

test('limpieza: invisibles, rayas largas y frases de relleno', () => {
  const r = cleanAiTextEs('Hola​ mundo — sin lugar a dudas, es crucial. Cabe destacar que funciona. De 2—3 días.');
  assert.equal(r.text, 'Hola mundo, claramente, es clave. Funciona. De 2-3 días.');
  assert.ok(r.changes.includes('caracteres invisibles'));
  assert.ok(r.changes.includes('rayas largas'));
});

test('limpieza: "Descubrí cómo" y "al siguiente nivel"', () => {
  assert.equal(cleanAiTextEs('Descubrí cómo ordenar tu agenda.').text, 'Mirá cómo ordenar tu agenda.');
  assert.equal(cleanAiTextEs('Llevá tu negocio al siguiente nivel.').text, 'Mejorá tu negocio.');
  assert.equal(cleanAiTextEs('Te ayudamos en el vertiginoso mundo del trading.').text, 'Te ayudamos en el trading.');
});

test('limpieza: no toca el portugués ni los emojis compuestos', () => {
  const pt = 'Comenta aqui se você também quer crescer o seu negócio.';
  assert.ok(looksPortuguese(pt));
  assert.equal(cleanAiTextEs(pt).text, pt);
  const fam = 'Familia 👨‍👩‍👧 feliz';
  assert.equal(cleanAiTextEs(fam).text, fam);
});

test('limpieza: no vosea verbos ambiguos ni el medio de la oración', () => {
  assert.equal(cleanAiTextEs('Sigue siendo el mejor momento. Ella comenta que funciona.').text, 'Sigue siendo el mejor momento. Ella comenta que funciona.');
  assert.equal(cleanAiTextEs('Comenta abajo', { voseo: false }).text, 'Comenta abajo');
});

test('caption: los primeros 125 caracteres y la palabra clave', () => {
  const c = captionPreview('Cómo dejar de postergar un proyecto personal: el método de los 10 minutos.\n\nPaso 1…', { keywords: ['postergar'] });
  assert.ok(c.fits && c.hasKeyword);
  assert.equal(c.firstLine, 'Cómo dejar de postergar un proyecto personal: el método de los 10 minutos.');
  const largo = captionPreview('x'.repeat(200));
  assert.equal(largo.fits, false);
  assert.equal(largo.preview.length, CAPTION_PREVIEW_CHARS);
  assert.equal(captionPreview('A veces esperamos el momento perfecto', { keywords: ['marca personal'] }).hasKeyword, false);
});

test('withCaptionFirstLine pone la primera línea adelante una sola vez y la recorta por palabra', () => {
  assert.equal(withCaptionFirstLine('Primera línea.', 'Cuerpo.'), 'Primera línea.\n\nCuerpo.');
  assert.equal(withCaptionFirstLine('Primera línea.', 'Primera línea. Cuerpo.'), 'Primera línea. Cuerpo.');
  const out = withCaptionFirstLine('palabra '.repeat(30), 'Cuerpo.');
  const first = out.split('\n')[0];
  assert.ok(first.length <= CAPTION_PREVIEW_CHARS, String(first.length));
  assert.ok(first.endsWith('…'));
  assert.equal(withCaptionFirstLine('', 'Solo cuerpo'), 'Solo cuerpo');
});

test('closesTheLoop: el cierre repite una palabra del gancho', () => {
  assert.ok(closesTheLoop('Dejá de postergar eso que tenés en mente', 'y así dejás de postergar'));
  assert.ok(closesTheLoop('Nadie te dice que tus metas de enero fallan', 'Comentá METAS y te paso la plantilla'));
  assert.equal(closesTheLoop('El mapa digital de tu marca', 'Comentá GLOBAL'), false);
});

test('"no es X, es Y": no invierte frases con "si", "hoy" ni "es que" (casos del revisor)', () => {
  for (const t of ['Si no es lunes, es martes.', 'Hoy no es el día, es mañana.', 'No es caro, es que nadie te explicó cómo cobrar.']) {
    assert.equal(cleanAiTextEs(t).text, t, t);
  }
  assert.ok(cleanAiTextEs('Si no es lunes, es martes.').flags.some(f => f.includes('revisar')));
  assert.equal(cleanAiTextEs('No es solo un corte, es una experiencia.').text, 'Es una experiencia.');
});

test('voseo: también tras coma y "…", sin tocar nombres de negocios', () => {
  assert.equal(cleanAiTextEs('Mira, ten cuidado… Pon el precio.').text, 'Mirá, tené cuidado… Poné el precio.');
  assert.equal(cleanAiTextEs('Eres lo que publicas.').text, 'Sos lo que publicás.');
  assert.equal(cleanAiTextEs('Mira Salón de Belleza').text, 'Mira Salón de Belleza');
  assert.equal(cleanAiTextEs('Tú Cabello te espera').text, 'Tú Cabello te espera');
});

test('portugués corto con un solo marcador fuerte no se vosea; la raya no une líneas', () => {
  assert.equal(cleanAiTextEs('Você pode guardar. Guarda isso').text, 'Você pode guardar. Guarda isso');
  assert.equal(cleanAiTextEs('Línea 1\n— Línea 2').text, 'Línea 1\nLínea 2');
});
