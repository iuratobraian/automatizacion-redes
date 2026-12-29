import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  unionPhrases, recordUsedAvatarPhrases, durableUsedHooks, recordedAvatarPhrases,
  applyDurableUsedHooks, validateNewOpeners, unusedOwnOpenersCount, openersPrompt,
  avatarWriterSystemPrompt, ensureFreshAvatarPhrases, AVATAR_WRITER_MODELS
} from '../avatar-phrase-memory.mjs';

const dirs = [];

/** Archivo temporal de memoria: nunca toca .agent/avatar-used-hooks.json del proyecto. */
function registro() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apm-'));
  dirs.push(dir);
  return path.join(dir, 'used-hooks.json');
}

after(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

const cliente = (over = {}) => ({
  id: 'c1', igHandle: 'cuenta1', niche: 'marketing', avatarConfig: { niche: 'marketing' }, uploads: [],
  ...over
});

const SEIS = [
  '¿Qué pasa cuando el algoritmo deja de mostrar tus reels?',
  'Fijate si tu última historia quedó sin respuestas.',
  'Olvidate de publicar a las apuradas antes de dormir.',
  'Nadie te va a salvar de un perfil sin propuesta clara.',
  '¿Cuántas veces miraste tu bio esta semana sin cambiarla?',
  'Tu competencia ya tiene el gancho que vos todavía no escribiste.'
];

test('unionPhrases no duplica (compara con avatarHookKey) y conserva el orden', () => {
  assert.deepEqual(
    unionPhrases(['A uno.', 'B dos.'], ['a uno.', 'C tres.']),
    ['A uno.', 'B dos.', 'C tres.']
  );
});

test('recordUsedAvatarPhrases guarda y durableUsedHooks devuelve; dos llamadas suman sin duplicar', () => {
  const filePath = registro();
  assert.deepEqual(durableUsedHooks('c1', { filePath }), []);
  recordUsedAvatarPhrases('c1', ['Uno frase.', 'Dos frase.'], { filePath });
  recordUsedAvatarPhrases('c1', ['dos frase.', 'Tres frase.'], { filePath });
  assert.deepEqual(durableUsedHooks('c1', { filePath }), ['Uno frase.', 'Dos frase.', 'Tres frase.']);
});

test('recordedAvatarPhrases toma solo uploads de avatar: ignora silent y avatarUnsplit sin avatarPhrase', () => {
  const c = cliente({
    uploads: [
      { category: 'avatar', avatarPhrase: 'Válida dos.', createdAt: '2026-12-10' },
      { category: 'avatar', avatarPhrase: 'Válida uno.', createdAt: '2026-12-01' },
      { category: 'avatar', avatarRole: 'silent', avatarPhrase: 'Silenciosa.', createdAt: '2026-12-02' },
      { category: 'avatar', avatarUnsplit: true, avatarHook: 'Partida sin frase.', createdAt: '2026-12-03' },
      { category: 'video', avatarPhrase: 'Otra categoría.', createdAt: '2026-12-04' }
    ]
  });
  assert.deepEqual(recordedAvatarPhrases(c), ['Válida uno.', 'Válida dos.']);
});

test('applyDurableUsedHooks une grabadas, memoria propia y usedHooks vacío de la base', () => {
  const filePath = registro();
  recordUsedAvatarPhrases('c1', ['Frase en archivo.'], { filePath });
  const c = cliente({
    avatarConfig: { niche: 'marketing', usedHooks: [] },
    uploads: [{ category: 'avatar', avatarPhrase: 'Frase en subida.', createdAt: '2026-12-29' }]
  });
  const merged = applyDurableUsedHooks(c, { filePath });
  assert.deepEqual([...c.avatarConfig.usedHooks].sort(), ['Frase en archivo.', 'Frase en subida.'].sort());
  assert.deepEqual([...merged].sort(), ['Frase en archivo.', 'Frase en subida.'].sort());
});

test('validateNewOpeners descarta frases con cifras, emojis, cifras en palabras, largo inválido, sin puntuación o parecidas', () => {
  const existing = ['Cuando abrís Instagram no sabés qué subir.', 'Olvidate de subir todos los días.'];
  const rechazadas = [
    'Tenés 3 errores que te cuestan clientes.', // dígitos
    'Un ochenta% de la gente se rinde hoy.', // porcentaje
    'Esto te pasa todos los días 😅 fijate bien.', // emoji
    'Llevo tres años sin mirar esto bien.', // cifra en palabras con unidad
    'Mirá esto ya.', // menos de 5 palabras
    'Esta frase es muy larga y sigue y sigue sin terminar nunca jamás en ningún momento real.', // más de 14 palabras
    'Fijate bien en lo que publicás todos los días', // sin puntuación final
    'olvidate de subir todos los días.', // igual a una existente
    'Cuando abrís Instagram no sabés qué subir hoy.' // muy parecida a una existente
  ];
  for (const frase of rechazadas) {
    assert.deepEqual(validateNewOpeners([frase], existing), [], `debería rechazar: ${frase}`);
  }
  assert.deepEqual(
    validateNewOpeners(['¿Te pasa que abrís Instagram y no sabés qué subir?'], []),
    ['¿Te pasa que abrís Instagram y no sabés qué subir?']
  );
});

test('unusedOwnOpenersCount cuenta solo customHooks no usados', () => {
  const filePath = registro();
  const c = cliente({
    avatarConfig: {
      niche: 'marketing',
      customHooks: ['Uno propio hoy.', 'Dos propio hoy.', 'Tres propio hoy.', 'Cuatro propio hoy.'],
      usedHooks: ['Uno propio hoy.']
    },
    uploads: [{ category: 'avatar', avatarPhrase: 'Dos propio hoy.', createdAt: '2026-12-29' }]
  });
  assert.equal(unusedOwnOpenersCount(c, { filePath }), 2);
});

test('ensureFreshAvatarPhrases: con 10 customHooks sin usar no llama a la IA (alcanza)', async () => {
  const filePath = registro();
  const propias = Array.from({ length: 10 }, (_, i) => `Frase propia ${String.fromCharCode(97 + i)} de la cuenta.`);
  const c = cliente({ avatarConfig: { niche: 'marketing', customHooks: propias } });
  let llamadas = 0;
  let escribio = false;
  const res = await ensureFreshAvatarPhrases(c, {
    callLlm: async () => { llamadas++; return { json: { frases: [] } }; },
    updateDb: () => { escribio = true; },
    filePath
  });
  assert.equal(res.skipped, 'alcanza');
  assert.deepEqual(res.added, []);
  assert.equal(llamadas, 0);
  assert.equal(escribio, false);
});

test('ensureFreshAvatarPhrases: sin customHooks reintenta con el modelo 2 y guarda las frases válidas', async () => {
  const filePath = registro();
  const client = cliente();
  const db = { clients: [structuredClone(client)] };
  const calls = [];
  const callLlm = async args => {
    calls.push(args);
    // Primer intento: frases inválidas (cifra y muy corta), como devuelven a veces los modelos gratis
    if (calls.length === 1) return { json: { frases: ['Tenés 3 errores.', 'Mirá.'] } };
    return { json: { frases: SEIS } };
  };
  const res = await ensureFreshAvatarPhrases(client, { callLlm, updateDb: fn => fn(db), filePath });

  assert.deepEqual(res.added, SEIS);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].attempt, 1);
  assert.deepEqual(calls[1].models, AVATAR_WRITER_MODELS[1]);
  assert.deepEqual(db.clients[0].avatarConfig.customHooks, SEIS);
  assert.deepEqual(client.avatarConfig.customHooks, SEIS);
});

test('ensureFreshAvatarPhrases: si la IA falla las dos veces devuelve ia-error', async () => {
  const filePath = registro();
  const client = cliente();
  let llamadas = 0;
  let escribio = false;
  const res = await ensureFreshAvatarPhrases(client, {
    callLlm: async () => { llamadas++; throw new Error('sin cupo'); },
    updateDb: () => { escribio = true; },
    filePath
  });
  assert.equal(res.skipped, 'ia-error');
  assert.deepEqual(res.added, []);
  assert.equal(llamadas, 2);
  assert.equal(escribio, false);
});

test('openersPrompt incluye el @usuario y pide voseo; avatarWriterSystemPrompt incluye la voz de la cuenta', () => {
  const prompt = openersPrompt({ client: cliente() });
  assert.ok(prompt.includes('@cuenta1'));
  assert.match(prompt, /voseo/);

  const sistema = avatarWriterSystemPrompt({ igHandle: 'braianiurato' });
  assert.ok(sistema.includes('VOZ DE ESTA CUENTA'));
});
