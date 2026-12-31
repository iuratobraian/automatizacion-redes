// El bot del Avatar tiene que reconocer cuando Gemini avisa que se terminó el cupo de videos del día.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GEMINI_LIMIT_RE } from '../gemini-avatar-bot.mjs';

test('GEMINI_LIMIT_RE: reconoce los avisos de límite de videos', () => {
  for (const t of [
    'Puedo crear más vídeos en cuanto se restablezca tu límite. Consulta tu uso en Ajustes.',
    'Has alcanzado tu límite de generación de videos por hoy.',
    "You've reached your daily limit for video generation",
    'Alcanzaste el límite de videos de hoy. Podrás crear más videos mañana',
    'Podrás generar más videos a partir del 31 de diciembre',
    "I can't create more videos for you today, come back tomorrow"
  ]) assert.ok(GEMINI_LIMIT_RE.test(t), t);
});

test('GEMINI_LIMIT_RE: no confunde respuestas normales con el límite', () => {
  for (const t of ['Aquí tenés tu video', 'Estoy generando tu video, puede tardar unos minutos', 'Te muestro el límite de la foto']) {
    assert.ok(!GEMINI_LIMIT_RE.test(t), t);
  }
});
