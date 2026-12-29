import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLATFORM_SIGNALS, FORMAT_STRUCTURES, COMMON_MISTAKES,
  accountVoiceFor, buildKnowledgeBlock
} from '../agent-knowledge-base.mjs';

test('buildKnowledgeBlock(script_writer) incluye ganchos y estructura de reel', () => {
  const block = buildKnowledgeBlock('script_writer');
  assert.ok(block.includes('GANCHOS'));
  assert.ok(block.includes('ESTRUCTURA QUE RETIENE (REEL)'));
});

test('buildKnowledgeBlock(story_director) incluye HISTORIA y no ganchos', () => {
  const block = buildKnowledgeBlock('story_director');
  assert.ok(block.includes('HISTORIA'));
  assert.ok(!block.includes('GANCHOS QUE FRENAN'));
});

test('accountVoiceFor devuelve la voz de TradeShare y vacío para cuentas desconocidas', () => {
  assert.ok(accountVoiceFor({ igHandle: '@braianiurato' }).includes('TradeShare'));
  assert.equal(accountVoiceFor({ igHandle: '@noexiste123' }), '');
});

test('con cliente de la agencia el bloque empieza con VOZ DE ESTA CUENTA', () => {
  const block = buildKnowledgeBlock('script_writer', { client: { igHandle: 'agenciaKSmarketing' } });
  assert.ok(block.startsWith('VOZ DE ESTA CUENTA'));
});

test('buildKnowledgeBlock respeta maxChars salvo el primer bloque', () => {
  const maxChars = 1500;
  const block = buildKnowledgeBlock('script_writer', { maxChars });
  const parts = block.split('\n\n');
  assert.ok(
    block.length <= maxChars || parts.length === 1,
    `si hay más de un bloque debe respetar maxChars: mide ${block.length} con ${parts.length} bloques`
  );
});

test('ningún texto de señales, estructuras ni errores contiene porcentajes', () => {
  const texts = [
    ...PLATFORM_SIGNALS,
    ...Object.values(FORMAT_STRUCTURES).flat(),
    ...COMMON_MISTAKES
  ];
  for (const t of texts) {
    assert.ok(!/\d+\s?%/.test(t), `texto con porcentaje: ${t}`);
  }
});
