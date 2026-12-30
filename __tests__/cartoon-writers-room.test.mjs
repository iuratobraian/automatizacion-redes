import test from 'node:test';
import assert from 'node:assert/strict';
import {
  seasonBeatFor, pickEpisodePlan, normalizeBible, hasBible, bibleBlock, reviewEpisode, cartoonLearningBlock
} from '../cartoon-writers-room.mjs';
import { STORY_ENGINES, HOOK_OPENERS, ENDING_TYPES, inspectEpisode } from '../cartoon-writers-room.mjs';
import { episodePrompt, writeEpisode } from '../cartoon-series-writer.mjs';
import { SCRIPT_RULES, SERIES_RULES, momentRanges, momentsToAction, readVerdict, coldViewerPrompt, showrunnerPrompt } from '../cartoon-script-rules.mjs';
import { normalizeStory, scenePrompt } from '../cartoon-story-bot.mjs';
import { planFromStory } from '../cartoon-routes.mjs';
import fs from 'node:fs';

const personaje = { nombre: 'Ana', descripcion: 'panadera de delantal verde', personalidad: 'entusiasta' };

const serieConBiblia = {
  titulo: 'Ana y el horno',
  premisa: 'Una panadera que quiere vender todo antes del mediodía.',
  biblia: {
    deseo: 'vender todas las medialunas antes de las 9',
    miedo: 'quedarse sin clientes',
    defecto: 'se cree experta en todo',
    obstaculo: 'el horno siempre se apaga en el peor momento',
    muletilla: 'Esto no es normal',
    gag: 'el perro se roba un producto',
    aliado: 'Tomi',
    rival: 'Lu',
    temporada: { objetivo: 'abrir su propia panadería', final: 'la abre con ayuda de Tomi' },
    situaciones: ['A', 'B']
  }
};

// Guion que pasa el control de calidad (arranque en acción, caption con pregunta, conflicto completo).
const historiaBuena = () => ({
  titulo: 'La bandeja que se cae',
  logline: 'Ana quiere vender sus medialunas antes de las 9, pero se le caen, y al final las vende como "medialunas aplastadas".',
  escenas: [
    { lugar: 'panadería de azulejos verdes con horno rojo', enEscena: ['Ana'], causa: 'faltan cinco minutos para abrir', momentos: ['Ana entra corriendo a la cocina y se le cae la bandeja al piso', 'Ana junta las medialunas aplastadas con las dos manos', 'Ana mira la puerta con cara de pánico'], fin: 'Ana arrodillada con la bandeja en las manos', dialogo: 'Ana: ¡Abro en cinco minutos y se me cayó todo!', duracion: 10 },
    { lugar: 'panadería de azulejos verdes con horno rojo', enEscena: ['Ana'], causa: 'las medialunas quedaron aplastadas', momentos: ['Ana patina sobre una medialuna y choca contra el horno', 'Ana apoya la bandeja aplastada en el mostrador', 'Ana levanta los brazos festejando'], fin: 'Ana festeja detrás del mostrador', dialogo: 'Ana: ¡Medialunas aplastadas, receta de la abuela!', duracion: 10 }
  ],
  caption: '¿Alguna vez se les cayó la comida justo antes de servir?',
  conflicto: { deseo: 'vender todas las medialunas', obstaculo: 'la bandeja cae al piso', giro: 'el perro se las come y el cliente las compra igual' },
  personajes: [{ nombre: 'Ana', descripcion: 'panadera de delantal verde' }]
});

// ── Arco de temporada ───────────────────────────────────────

test('seasonBeatFor: capítulo 1 es temporada 1, capítulo 1; el 9 arranca la temporada 2', () => {
  const uno = seasonBeatFor(1);
  assert.equal(uno.temporada, 1);
  assert.equal(uno.capituloEnTemporada, 1);

  const nueve = seasonBeatFor(9);
  assert.equal(nueve.temporada, 2);
  assert.equal(nueve.capituloEnTemporada, 1);
});

test('seasonBeatFor: el capítulo 8 es el final de temporada', () => {
  assert.ok(seasonBeatFor(8).beat.startsWith('FINAL DE TEMPORADA'));
});

// ── Plan del capítulo ───────────────────────────────────────

test('pickEpisodePlan: no repite el motor de los últimos 3 capítulos', () => {
  const anteriores = [
    { plan: { motor: 'plan_que_sale_mal' } },
    { plan: { motor: 'mentira_que_crece' } },
    { plan: { motor: 'contrarreloj' } }
  ];
  const usados = new Set(['plan_que_sale_mal', 'mentira_que_crece', 'contrarreloj']);
  for (const rng of [() => 0, () => 0.3, () => 0.6, () => 0.99]) {
    const plan = pickEpisodePlan({ capitulo: 4, anteriores, rng });
    assert.equal(usados.has(plan.motor), false, `motor repetido: ${plan.motor}`);
  }
});

test('pickEpisodePlan: en el capítulo 7 y 8 el final es cliffhanger o giro_final', () => {
  const rngs = [() => 0, () => 0.25, () => 0.5, () => 0.75, () => 0.99];
  for (const capitulo of [7, 8]) {
    for (const rng of rngs) {
      const plan = pickEpisodePlan({ capitulo, rng });
      assert.ok(['cliffhanger', 'giro_final'].includes(plan.final), `capítulo ${capitulo}: final ${plan.final}`);
    }
  }
});

test('pickEpisodePlan: no elige una situación que ya se usó en un capítulo anterior', () => {
  const anteriores = [{ plan: { situacion: 'A' } }];
  for (const rng of [() => 0, () => 0.5, () => 0.99]) {
    const plan = pickEpisodePlan({ capitulo: 2, anteriores, serie: serieConBiblia, rng });
    assert.equal(plan.situacion, 'B');
  }
});

// ── Biblia de serie ─────────────────────────────────────────

test('normalizeBible: recorta los campos y limita las situaciones a 12', () => {
  const b = normalizeBible({
    deseo: '   Ser la mejor panadera del barrio   ',
    aliado: 'a'.repeat(60),
    temporada: { objetivo: 'x'.repeat(300) },
    situaciones: Array.from({ length: 15 }, (_, i) => `situacion ${i + 1}`)
  });
  assert.equal(b.deseo, 'Ser la mejor panadera del barrio');
  assert.equal(b.aliado.length, 40);
  assert.equal(b.temporada.objetivo.length, 200);
  assert.ok(Array.isArray(b.situaciones));
  assert.equal(b.situaciones.length, 12);
  assert.equal(b.situaciones[0], 'situacion 1');

  const vacia = normalizeBible(undefined);
  assert.deepEqual(vacia.situaciones, []);
  assert.equal(vacia.deseo, '');
});

test('hasBible: true si hay deseo, obstáculo o defecto; false si no hay biblia', () => {
  assert.equal(hasBible({ biblia: { deseo: 'x' } }), true);
  assert.equal(hasBible({}), false);
  assert.equal(hasBible(null), false);
});

test('bibleBlock: incluye el encabezado y la muletilla entre comillas; vacío sin biblia', () => {
  const texto = bibleBlock(serieConBiblia);
  assert.ok(texto.includes('BIBLIA DE LA SERIE'));
  assert.ok(texto.includes('"Esto no es normal"'));
  assert.equal(bibleBlock({}), '');
});

// ── Control de calidad ──────────────────────────────────────

test('reviewEpisode: una escena 1 quieta mirando a cámara da una corrección que menciona "quieto"', () => {
  const issues = reviewEpisode({
    escenas: [
      { accion: 'Ana mira a cámara y dice hola a todos sus seguidores en la cocina' },
      { accion: 'Ana sigue hablando tranquila frente a la mesa con la masa en las manos' }
    ],
    caption: '¿Qué les parece?',
    conflicto: { deseo: 'a', obstaculo: 'b', giro: 'c' }
  }, { duracion: 10 });
  assert.ok(issues.some(i => i.includes('quieto')), `correcciones: ${issues.join(' | ')}`);
});

const conAccion = h => ({ ...h, escenas: h.escenas.map(e => ({ ...e, accion: momentsToAction(e.momentos, 10) })) });

test('reviewEpisode: una historia buena no tiene correcciones', () => {
  assert.deepEqual(reviewEpisode(conAccion(historiaBuena()), { duracion: 10, escenas: 2 }), []);
});

test('reviewEpisode: un caption sin pregunta da corrección', () => {
  const historia = { ...historiaBuena(), caption: 'Hoy les muestro cómo quedó la receta' };
  const issues = reviewEpisode(historia, { duracion: 10 });
  assert.ok(issues.some(i => i.includes('caption')), `correcciones: ${issues.join(' | ')}`);
});

test('reviewEpisode: un diálogo de 40 palabras con duración 10 da corrección de "demasiado diálogo"', () => {
  const historia = historiaBuena();
  historia.escenas[1].dialogo = Array(40).fill('hola').join(' ');
  const issues = reviewEpisode(historia, { duracion: 10 });
  assert.ok(issues.some(i => i.includes('demasiado diálogo')), `correcciones: ${issues.join(' | ')}`);
});

// ── Aprendizaje de la serie ─────────────────────────────────

test('cartoonLearningBlock: con menos de 2 historias medidas devuelve vacío', () => {
  assert.equal(cartoonLearningBlock([]), '');
  const unaMedida = [
    { story: { titulo: 'A' }, plan: { motor: 'contrarreloj' }, publicacion: { reel: { metricas: { views: 100 } } } },
    { story: { titulo: 'B' }, plan: { motor: 'secreto' } }
  ];
  assert.equal(cartoonLearningBlock(unaMedida), '');
});

test('cartoonLearningBlock: nombra como la que más vistas tuvo a la de 500 vistas', () => {
  const historias = [
    { story: { titulo: 'Cien vistas' }, publicacion: { reel: { metricas: { views: 100 } } } },
    { story: { titulo: 'Quinientas vistas' }, plan: { motor: 'contrarreloj' }, publicacion: { reel: { metricas: { views: 500 } } } },
    { story: { titulo: 'Cincuenta vistas' }, publicacion: { reel: { metricas: { views: 50 } } } }
  ];
  const texto = cartoonLearningBlock(historias);
  assert.ok(texto.includes('«Quinientas vistas»'));
  assert.ok(/más vistas[^\n]*«Quinientas vistas»/.test(texto), texto);
});

// ── Prompt del capítulo ─────────────────────────────────────

test('episodePrompt: incluye el plan, la biblia y el formato de conflicto', () => {
  const plan = pickEpisodePlan({ capitulo: 2, rng: () => 0 });
  const prompt = episodePrompt({ personaje, serie: serieConBiblia, capitulo: 2, plan });
  assert.ok(prompt.includes('PLAN DEL CAPÍTULO'));
  assert.ok(prompt.includes('BIBLIA DE LA SERIE'));
  assert.ok(prompt.includes('"conflicto"'));
  assert.equal(prompt.includes('CORRECCIONES OBLIGATORIAS'), false);
});

test('episodePrompt: con correcciones las incluye como obligatorias', () => {
  const plan = pickEpisodePlan({ capitulo: 2, rng: () => 0 });
  const prompt = episodePrompt({ personaje, serie: serieConBiblia, capitulo: 2, plan, correcciones: ['X falla'] });
  assert.ok(prompt.includes('CORRECCIONES OBLIGATORIAS'));
  assert.ok(prompt.includes('X falla'));
});

// ── writeEpisode con Gemini falso ───────────────────────────

const veredicto = (n, problemas = []) => ({ entendi: 'A una panadera se le cae todo y lo vende igual', notas: { claridad: n, causa: n, tension: n, remate: n, filmable: n }, problemas });
function geminiFalso(respuestas) {
  const llamadas = [];
  const fetchImpl = async (url, opts) => {
    llamadas.push({ url, headers: opts.headers, body: JSON.parse(opts.body) });
    const payload = respuestas.shift();
    return {
      ok: true, status: 200, statusText: 'OK',
      text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: payload === undefined ? 'nada' : JSON.stringify(payload) }] } }] })
    };
  };
  return { llamadas, fetchImpl };
}

test('writeEpisode: si el primer guion falla el control, reescribe una vez y devuelve el bueno', async () => {
  const guionMalo = {
    titulo: 'Ana y la masa',
    escenas: [
      { accion: 'Ana mira a cámara y saluda a todos sus seguidores en la cocina', dialogo: 'Ana: hola', duracion: 10 },
      { accion: 'Ana se da vuelta y sigue hablando tranquila frente a la mesa con la masa', dialogo: '', duracion: 10 }
    ],
    caption: 'Hoy hago pan para todos',
    personajes: [{ nombre: 'Ana', descripcion: 'panadera de delantal verde' }]
  };
  const { llamadas, fetchImpl } = geminiFalso([guionMalo, historiaBuena(), veredicto(9)]);

  const plan = pickEpisodePlan({ capitulo: 2, rng: () => 0 });
  const r = await writeEpisode({ personaje, serie: serieConBiblia, capitulo: 2, escenas: 2, duracion: 10, plan }, { apiKey: 'test', fetchImpl });

  assert.equal(llamadas.length, 3); // guion, corrección y espectador (al malo ni se le pregunta)
  assert.equal(llamadas[0].headers['x-goog-api-key'], 'test');
  assert.equal(llamadas[0].body.contents[0].parts[0].text.includes('CORRECCIONES OBLIGATORIAS'), false);
  assert.ok(llamadas[1].body.contents[0].parts[0].text.includes('CORRECCIONES OBLIGATORIAS'));
  assert.ok(llamadas[1].body.contents[0].parts[0].text.includes('Ana y la masa'), 'la corrección parte del borrador');
  assert.match(llamadas[2].body.contents[0].parts[0].text, /No conocés la serie/);
  assert.deepEqual(r.revision, []);
  assert.equal(r.calidad.aprobado, true);
  assert.equal(r.story.titulo, 'La bandeja que se cae');
  assert.equal(r.story.personajes[0].nombre, 'Ana');
  assert.equal(r.story.escenas.length, 2);
});

test('writeEpisode: si el espectador no lo entiende, corrige con sus problemas; si sigue mal, queda desaprobado', async () => {
  const mal = veredicto(4, [{ escena: 1, que: 'no se sabe qué quiere', arreglo: 'que lo diga' }]);
  const { llamadas, fetchImpl } = geminiFalso([historiaBuena(), mal, historiaBuena(), mal, historiaBuena(), mal]);
  const r = await writeEpisode({ personaje, serie: serieConBiblia, capitulo: 2, escenas: 2 }, { apiKey: 't', fetchImpl });
  assert.equal(llamadas.length, 6);
  assert.match(llamadas[2].body.contents[0].parts[0].text, /Escena 1: no se sabe qué quiere → que lo diga/);
  assert.equal(r.calidad.aprobado, false);
  assert.ok(r.revision.length);
});

test('writeEpisode: si el espectador no responde no se frena el guion', async () => {
  const { fetchImpl } = geminiFalso([historiaBuena()]);
  const r = await writeEpisode({ personaje, serie: serieConBiblia, capitulo: 2, escenas: 2 }, { apiKey: 't', fetchImpl });
  assert.deepEqual(r.calidad, { aprobado: true, nota: null, entendi: '' });
});

test('writeEpisode: se queda con la mejor versión aunque la última salga peor', async () => {
  const { fetchImpl } = geminiFalso([historiaBuena(), veredicto(6), { titulo: 'Rota', escenas: [{ accion: 'nada' }] }, { titulo: 'Rota 2', escenas: [{ accion: 'nada' }] }]);
  const r = await writeEpisode({ personaje, serie: serieConBiblia, capitulo: 2, escenas: 2 }, { apiKey: 't', fetchImpl });
  assert.equal(r.story.titulo, 'La bandeja que se cae');
  assert.equal(r.calidad.nota, 6);
});

// ── Reglas del guion ────────────────────────────────────────

test('la guía para leer tiene todas las reglas que usa el guionista', () => {
  const guia = fs.readFileSync(new URL('../GUIAS/guion-dibujos-animados.md', import.meta.url), 'utf8');
  for (const r of [...SCRIPT_RULES, ...SERIES_RULES]) assert.ok(guia.includes(r.titulo), `falta en la guía: ${r.titulo}`);
});

test('la instrucción del guionista lleva las reglas y no las de carruseles', () => {
  const t = showrunnerPrompt({ client: { nicheDossier: { painPoints: ['no llega a fin de mes'] } }, lecciones: ['usá más utilería'] });
  for (const r of SCRIPT_RULES) assert.ok(t.includes(r.texto));
  assert.match(t, /no llega a fin de mes/);
  assert.match(t, /usá más utilería/);
  assert.doesNotMatch(t, /editorial minimalista|carrusel/i);
});

test('cada motor trae pregunta, y solo ganchos y finales que existen', () => {
  for (const m of STORY_ENGINES) {
    assert.ok(m.pregunta);
    assert.ok(m.ganchos.length >= 3 && m.ganchos.every(g => HOOK_OPENERS.some(h => h.id === g)), m.id);
    assert.ok(m.finales.length >= 3 && m.finales.every(f => ENDING_TYPES.some(e => e.id === f)), m.id);
  }
});

test('pickEpisodePlan: combina gancho y final con el motor, sigue el orden de la temporada y respeta la idea', () => {
  for (let i = 0; i < 100; i++) {
    const p = pickEpisodePlan({ capitulo: 2, serie: serieConBiblia });
    const m = STORY_ENGINES.find(x => x.id === p.motor);
    assert.ok(m.ganchos.includes(p.gancho) && m.finales.includes(p.final));
    assert.equal(p.situacion, 'A');
  }
  assert.equal(pickEpisodePlan({ capitulo: 2, serie: serieConBiblia, idea: 'se corta la luz' }).situacion, '');
});

test('momentos: reparte los segundos y arma la acción; sin 3 momentos no inventa', () => {
  assert.deepEqual(momentRanges(10), ['0-3', '3-7', '7-10']);
  for (let d = 3; d <= 15; d++) for (const r of momentRanges(d)) { const [a, b] = r.split('-').map(Number); assert.ok(b > a, `${d}: ${r}`); }
  assert.equal(momentsToAction(['0-3 s: corre.', 'cae', 'ríe'], 10), '0-3 s: corre. 3-7 s: cae. 7-10 s: ríe.');
  assert.equal(momentsToAction(['corre'], 10), '');
});

test('inspectEpisode: marca como grave lo que Flow no puede hacer', () => {
  const graves = fn => { const h = conAccion(historiaBuena()); fn(h); return inspectEpisode(h, { duracion: 10, escenas: 2 }).filter(x => x.grave).map(x => x.texto).join(' | '); };
  assert.equal(graves(() => {}), '');
  assert.match(graves(h => { h.escenas[1].accion += ' Dos horas después abre el local.'; }), /salta de tiempo/);
  assert.match(graves(h => { h.escenas[1].accion += ' En la pantalla dice "cerrado".'; }), /texto que hay que leer/);
  assert.match(graves(h => { h.escenas[1].enEscena = ['Ana', 'Tomi']; }), /Tomi aparece recién en la escena 2/);
  assert.match(graves(h => { h.escenas[0].dialogo = ''; }), /nadie dice qué quiere/);
  assert.match(graves(h => { h.escenas.pop(); }), /exactamente 2 escenas/);
});

test('readVerdict: aprueba desde 7 sin ninguna nota floja; respuesta rota = null', () => {
  assert.equal(readVerdict(veredicto(8)).aprobado, true);
  const floja = veredicto(9); floja.notas.claridad = 4;
  const v = readVerdict(floja);
  assert.equal(v.aprobado, false);
  assert.match(v.problemas[0], /claridad/);
  assert.equal(readVerdict({ notas: { claridad: 8 } }), null);
  assert.equal(readVerdict(null), null);
  // El espectador no recibe pistas que el video no muestra.
  assert.doesNotMatch(coldViewerPrompt(conAccion(historiaBuena())), /receta de la abuela"\.|vender sus medialunas antes/);
});

test('scenePrompt: lugar, quiénes están y de qué cuadro viene; las fotos se nombran solo en el clip 1', () => {
  const story = normalizeStory({
    titulo: 'T', personajes: [{ nombre: 'Ana', descripcion: 'delantal verde' }, { nombre: 'Tomi', descripcion: 'gorra azul' }],
    escenas: [
      { accion: 'corren', lugar: 'cocina roja', enEscena: ['Ana', 'Tomi'], fin: 'Ana en el piso', duracion: 10 },
      { accion: 'se levanta', lugar: 'cocina roja', enEscena: ['Ana'], causa: 'se cayó', fin: 'Ana de pie', duracion: 10 }
    ]
  });
  const { clips } = planFromStory(story, { refNames: ['Ana', 'Tomi'], continuidad: true });
  assert.match(clips[0].prompt, /imágenes de referencia muestran a: Ana, Tomi/);
  assert.match(clips[0].prompt, /cocina roja/);
  assert.doesNotMatch(clips[1].prompt, /imágenes de referencia|gorra azul/);
  assert.match(clips[1].prompt, /Cómo venía: Ana en el piso/);
  assert.match(clips[1].prompt, /Nadie más en cuadro/);
});
