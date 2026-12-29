import test from 'node:test';
import assert from 'node:assert/strict';
import { isPlaceholderText, isUsableIdea, normalizeVideoIdea } from '../gemini-growth.mjs';

test('relleno de la IA se reconoce como vacío', () => {
  for (const t of ['...', '…', '...\n\n#motivacion #frases', 'primera frase gancho', 'Primera frase natural.', 'descripción completa lista para publicar', 'Publicación', 'Importado desde álbum de Google Photos · 3 fotos', '']) {
    assert.equal(isPlaceholderText(t), true, t);
  }
  for (const t of ['La disciplina te lleva a donde la motivación no llega.', 'Gancho de 3 segundos que frena el scroll']) {
    assert.equal(isPlaceholderText(t), false, t);
  }
});

test('un guion guardado con "..." no se reutiliza; uno real sí', () => {
  assert.equal(isUsableIdea({ hook: '...', caption: '...' }), false);
  assert.equal(isUsableIdea({ hook: 'primera frase gancho' }), false);
  assert.equal(isUsableIdea({ hook: 'No necesitás capital millonario', caption: '' }), true);
  assert.equal(isUsableIdea(null), false);
});

test('normalizeVideoIdea deja vacíos los campos de relleno', () => {
  const idea = normalizeVideoIdea({ hook: '...', caption: '...', reveal: 'Una idea útil', messages: ['...', 'paso 1'] });
  assert.equal(idea.hook, '');
  assert.equal(idea.caption, '');
  assert.equal(idea.reveal, 'Una idea útil');
  assert.deepEqual(idea.messages, ['paso 1']);
});

test('lecciones de calidad: se acumulan por cuenta y las repetidas suben', async () => {
  const fs = await import('fs'); const os = await import('os'); const path = await import('path');
  const { recordQualityLessons, qualityLessonsFor } = await import('../gemini-growth.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ql-'));
  const filePath = path.join(dir, 'quality-lessons.json');
  recordQualityLessons({ clientId: 'c1', problems: ['El video arranca con pantalla negra y sin contexto'], filePath });
  recordQualityLessons({ clientId: 'c1', problems: ['Texto de plantilla en pantalla: primera frase gancho sin editar'], filePath });
  recordQualityLessons({ clientId: 'c1', problems: ['Texto de plantilla en pantalla: primera frase gancho sin editar nunca'], filePath });
  recordQualityLessons({ clientId: 'c2', problems: ['Otra cuenta, otro error distinto de verdad'], filePath });
  const l = qualityLessonsFor('c1', { filePath });
  assert.equal(l.length, 2);
  assert.match(l[0], /primera frase gancho/);
  assert.equal(qualityLessonsFor('c2', { filePath }).length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});
