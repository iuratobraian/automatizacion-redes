import test from 'node:test';
import assert from 'node:assert/strict';
import {
  seasonBeatFor, pickEpisodePlan, normalizeBible, hasBible, bibleBlock, reviewEpisode, cartoonLearningBlock
} from '../cartoon-writers-room.mjs';
import { episodePrompt, writeEpisode } from '../cartoon-series-writer.mjs';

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
  escenas: [
    { accion: 'Ana entra corriendo a la cocina y se le cae la bandeja de medialunas al piso', dialogo: 'Ana: nadie me vio, ¿no?', duracion: 10 },
    { accion: 'Ana patina sobre una medialuna y choca contra la puerta del horno mientras el perro cruza la escena', dialogo: '', duracion: 10 }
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

test('reviewEpisode: una historia buena no tiene correcciones', () => {
  assert.deepEqual(reviewEpisode(historiaBuena(), { duracion: 10 }), []);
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
  const respuestas = [guionMalo, historiaBuena()];
  const llamadas = [];
  const fetchImpl = async (url, opts) => {
    llamadas.push({ url, headers: opts.headers, body: JSON.parse(opts.body) });
    const payload = respuestas.shift();
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] })
    };
  };

  const plan = pickEpisodePlan({ capitulo: 2, rng: () => 0 });
  const r = await writeEpisode({ personaje, serie: serieConBiblia, capitulo: 2, escenas: 2, duracion: 10, plan }, { apiKey: 'test', fetchImpl });

  assert.equal(llamadas.length, 2);
  assert.equal(llamadas[0].headers['x-goog-api-key'], 'test');
  assert.equal(llamadas[0].body.contents[0].parts[0].text.includes('CORRECCIONES OBLIGATORIAS'), false);
  assert.ok(llamadas[1].body.contents[0].parts[0].text.includes('CORRECCIONES OBLIGATORIAS'));
  assert.deepEqual(r.revision, []);
  assert.equal(r.story.titulo, 'La bandeja que se cae');
  assert.equal(r.story.personajes[0].nombre, 'Ana');
  assert.equal(r.story.escenas.length, 2);
});
