import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreLeadMessage, scoreAndEnrichLead } from '../lead-scoring-engine.mjs';

test('puntaje de leads: palabras comunes en español ya no dan "Trader Avanzado"', () => {
  assert.equal(scoreLeadMessage('Hola, es rentable esto?').category, 'Principiante');
  assert.equal(scoreLeadMessage('Me interesa, aunque todavía estoy viendo').category, 'General');
  assert.equal(scoreLeadMessage('Hola! Desde cuándo están con esta estrategia?').category, 'General');
});

test('puntaje de leads: "10k seguidores" no es un trader fondeado, "cuenta de 10k" sí', () => {
  assert.notEqual(scoreLeadMessage('Tengo 10k seguidores y quiero crecer').category, 'Trader Fondeado');
  assert.equal(scoreLeadMessage('Estoy pasando el challenge de FTMO de 100k').category, 'Trader Fondeado');
});

test('puntaje de leads: lo técnico de verdad sigue siendo Avanzado, y el empate lo gana Principiante', () => {
  assert.equal(scoreLeadMessage('Opero order flow y SMC en NQ futures con backtesting').category, 'Trader Avanzado');
  assert.equal(scoreLeadMessage('Quiero aprender scalping').category, 'Principiante');
});

test('puntaje de leads: volver a puntuar no sube la categoría por las notas y tags propios', () => {
  const lead = { username: 'ana', source: 'instagram_dm', notes: '' };
  scoreAndEnrichLead(lead, 'Hola, me pasás info?');
  assert.equal(lead.lead_category, 'General');
  scoreAndEnrichLead(lead, 'Gracias, lo veo');
  assert.equal(lead.lead_category, 'General', 'la etiqueta y los tags "Interesado" no cuentan como texto del lead');
  assert.equal((lead.notes.match(/Lead Scoring/g) || []).length, 1);
});
