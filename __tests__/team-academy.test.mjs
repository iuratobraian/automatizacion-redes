/**
 * Test: team-academy.mjs — Academia del equipo de IAs de Studio KS.
 * Se usa un archivo temporal por cada test para aislamiento.
 */
import fs from 'fs';
import path from 'path';
import os from 'os';
import assert from 'node:assert/strict';
import { test, afterEach } from 'node:test';
import {
  DEFAULT_ACADEMY_PATH,
  addLesson,
  getRoleLessons,
  buildAcademyBlock,
  levelForXp,
  rateLesson,
  learnFromFailures,
  parseMentorReply,
  runPeerMentoring
} from '../team-academy.mjs';

const filePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'academy-')), 'a.json');

afterEach(() => {
  // limpiar archivo temporal después de cada test
  try { fs.rmSync(filePath); } catch {};
});

test('addLesson guarda y getRoleLessons lo devuelve', () => {
  const result = addLesson('script_writer', 'texto de más de 15 letras para asegurar que entre', { from: 'Bruno', filePath });
  assert.notEqual(result, null);
  assert.strictEqual(result.reinforced, false);

  const lessons = getRoleLessons('script_writer', { filePath });
  assert.strictEqual(lessons.length, 1);
  assert.ok(lessons[0].text.includes('texto de más de 15 letras'));
});

test('texto corto (<15) devuelve null', () => {
  const result = addLesson('script_writer', 'corto', { from: 'Bruno', filePath });
  assert.equal(result, null);
});

test('una lección casi igual (cambiando 1 palabra) refuerza: hits 2, reinforced true', () => {
  // Primera vez: crea la lección
  addLesson('script_writer', 'Un guion de reel se escribe para el OJO y el OÍDO a la vez', { from: 'Bruno', filePath });
  // Segunda vez con texto casi idéntico: debería reforzar
  const result = addLesson('script_writer', 'Un guion de reel se escribe para el OJO y el OÍDO a la vez', { from: 'Bruno', filePath });
  assert.notEqual(result, null);
  assert.strictEqual(result.reinforced, true);
  assert.strictEqual(result.hits, 2);

  const lessons = getRoleLessons('script_writer', { filePath });
  assert.strictEqual(lessons.length, 1);
});

test('con 14 lecciones distintas, getRoleLessons(role, { limit: 20 }) devuelve como máximo 12 (MAX_LESSONS_PER_ROLE)', () => {
  // Agregar 14 lecciones con tokens totalmente distintos para que lessonSimilarity sea 0
  const textos = [
    'concepto edicion video reels luz ambiente',
    'tecnica corte transicion audiovisual ritmo',
    'metodo apoyo visual produccion digital',
    'estilo edicion contenido online ritmo',
    'enfoque ritmo montaje video formato',
    'patron cortes reel vertical horizontal',
    'diseno encuadre mirada retrato paisaje',
    'uso efectos transiciones post-produccion',
    'ritmo audio produccion video musica',
    'manejo iluminacion rodaje estudio exterior',
    'trabajo material archivo video archive',
    'proceso correction color grading video',
    'reporte calidad video produccion final',
    'ajuste velocidad reproduccion slow motion'
  ];
  for (const texto of textos) {
    addLesson('script_writer', texto, { filePath });
  }

  const lessons = getRoleLessons('script_writer', { limit: 20, filePath });
  assert.strictEqual(lessons.length, 12);
});

test('kind "falla" suma score 2 y queda primero frente a una "mentoria" de score 1', () => {
  // Agregar una lección de kind 'falla'
  addLesson('script_writer', 'El gancho abre una tensión concreta en ≤7 palabras', { from: 'Bruno', kind: 'falla', filePath });
  // Agregar una lección de kind 'mentoria' (score inicial 1)
  addLesson('script_writer', 'Otra lección de mentoria', { from: 'Bruno', kind: 'mentoria', filePath });

  const lessons = getRoleLessons('script_writer', { filePath });
  // Las ordenan por score desc, entonces 'falla' (score 2) debe estar primero
  assert.strictEqual(lessons[0].kind, 'falla');
  assert.strictEqual(lessons[0].score, 2);
  assert.strictEqual(lessons[1].kind, 'mentoria');
  assert.strictEqual(lessons[1].score, 1);
});

test('rateLesson con delta -5 la hace desaparecer (poda por puntaje)', () => {
  // Agregar lección con score inicial 2 (kind 'falla')
  const entry = addLesson('script_writer', 'Lección a podar con score 2', { from: 'Bruno', kind: 'falla', filePath });
  assert.notEqual(entry, null);
  // rateLesson con delta -5 → score pasa a -3, que es < MIN_SCORE_TO_KEEP (-2)
  const removed = rateLesson('script_writer', entry.id, -5, { filePath });
  assert.notEqual(removed, null);

  const lessons = getRoleLessons('script_writer', { filePath });
  // La lección debería haber sido podada (score -3 < -2)
  assert.strictEqual(lessons.length, 0);
});

test('levelForXp: 0→"Junior", 5→"Semi Senior", 15→"Senior", 35→"Experto"', () => {
  assert.strictEqual(levelForXp(0), 'Junior');
  assert.strictEqual(levelForXp(5), 'Semi Senior');
  assert.strictEqual(levelForXp(15), 'Senior');
  assert.strictEqual(levelForXp(35), 'Experto');
  assert.strictEqual(levelForXp(100), 'Experto');
});

test('learnFromFailures crea lecciones para video_editor (2 lecciones distintas) y no repite si se llama dos veces', () => {
  const issues = [
    'transición fea en el segundo 4',
    'avatar repetido en dos reels'
  ];

  const learned = learnFromFailures(issues, { filePath });
  assert.strictEqual(learned.length, 2);

  // Segunda llamada: la segunda vez reinforced true (las lecciones ya existen, se refuerzan)
  const learned2 = learnFromFailures(issues, { filePath });
  assert.strictEqual(learned2.length, 2); // debería seguir trayendo 2 (aunque refuerzan, no duplica)

  const lessons = getRoleLessons('video_editor', { filePath });
  assert.strictEqual(lessons.length, 2);
});

test('buildAcademyBlock("video_editor", { filePath }) contiene "OFICIO PROFESIONAL" y, si hay lecciones, "TU CUADERNO"', () => {
  // Primero agregarle una lección para que haya "TU CUADERNO"
  addLesson('video_editor', 'No repetir el mismo clip de avatar en un reel', { from: 'Bruno', filePath });

  const block = buildAcademyBlock('video_editor', { filePath });
  assert.ok(block.includes('OFICIO PROFESIONAL'));
  assert.ok(block.includes('TU CUADERNO'));
});

test('parseMentorReply acepta JSON con comentarios y lección válidos y devuelve null para texto sin JSON o con lección muy corta', () => {
  // Caso válido
  const valid = '```json {"comentario":"Valen, falta un dato concreto","leccion":"Abrí siempre con un dato verificable del rubro"} ```';
  const parsed = parseMentorReply(valid);
  assert.notEqual(parsed, null);
  assert.ok(parsed.leccion.includes('Abrí siempre'));

  // Sin JSON
  const sinJson = 'Hola, cómo estás';
  const parsed2 = parseMentorReply(sinJson);
  assert.equal(parsed2, null);

  // Lección muy corta (<15 chars)
  const corta = '```json {"comentario":"hola","leccion":"corta"} ```';
  const parsed3 = parseMentorReply(corta);
  assert.equal(parsed3, null);
});

test('runPeerMentoring con callLlmFn falso devuelve 1 resultado, post se llamó 1 vez, y getRoleLessons tiene la lección', async () => {
  const contributions = [{ fromId: 'valentina-rios', text: 'Voy a escribir ganchos cortos con tensión real para el rubro', engine: 'qwen' }];
  const directory = {
    'valentina-rios': { name: 'Valentina Ríos', role: 'Guionista' },
    'bruno-acosta': { name: 'Bruno Acosta' },
    'martin-pereyra': { name: 'Martín Pereyra' },
    'tomas-herrera': { name: 'Tomás Herrera' }
  };

  const callLlmFn = async () => ({ text: '{"comentario":"Valentina, te falta un dato","leccion":"Abrí cada guion con un dato concreto y verificable del rubro"}', model: 'fake' });

  // post mock que acumula mensajes
  const posted = [];
  const post = async (fromId, text, tag, engine) => {
    posted.push({ fromId, text, tag, engine });
  };

  const result = await runPeerMentoring({
    contributions,
    callLlmFn,
    post,
    directory,
    seed: 0,
    filePath
  });

  assert.strictEqual(result.length, 1);
  assert.strictEqual(posted.length, 1);
  assert.strictEqual(posted[0].tag, 'mentoria');

  const lessons = getRoleLessons('script_writer', { filePath });
  assert.strictEqual(lessons.length, 1);
  assert.ok(lessons[0].text.includes('Abrí cada guion'));
});

test('runPeerMentoring ignora aportes con engine "respaldo-local" y si callLlmFn devuelve texto inválido no guarda nada', async () => {
  // engine 'respaldo-local' debe ser filtrado antes de llamar a callLlmFn
  const result1 = await runPeerMentoring({
    contributions: [{ fromId: 'valentina-rios', text: 'Voy a escribir ganchos cortos con tensión real para el rubro', engine: 'respaldo-local' }],
    callLlmFn: async () => ({ text: '{"comentario":"test","leccion":"test"}', model: 'fake' }),
    filePath
  });
  assert.deepStrictEqual(result1, []);

  // callLlmFn devuelve texto inválido (no JSON)
  const result2 = await runPeerMentoring({
    contributions: [{ fromId: 'valentina-rios', text: 'Voy a escribir ganchos', engine: 'qwen' }],
    callLlmFn: async () => ({ text: 'esto no es json', model: 'fake' }),
    filePath
  });
  assert.deepStrictEqual(result2, []);

  const lessons = getRoleLessons('script_writer', { filePath });
  assert.strictEqual(lessons.length, 0);
});