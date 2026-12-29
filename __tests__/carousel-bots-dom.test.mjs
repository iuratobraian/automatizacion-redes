import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  isLikelyChatgptGeneratedImageUrl,
  extractChatgptLimitInfo
} from '../chatgpt-carousel-bot.mjs';

test('isLikelyChatgptGeneratedImageUrl acepta imágenes generadas por ChatGPT y rechaza anuncios externos', () => {
  assert.equal(isLikelyChatgptGeneratedImageUrl('blob:https://chatgpt.com/6ab6dd5d-6b24-4b79-b63f-90efab101d0f'), true);
  assert.equal(isLikelyChatgptGeneratedImageUrl('https://files.oaiusercontent.com/file-abc123.png'), true);
  assert.equal(isLikelyChatgptGeneratedImageUrl('https://chatgpt.com/backend-api/estuary/content?id=file_1'), true);
  assert.equal(isLikelyChatgptGeneratedImageUrl('data:image/png;base64,iVBORw0KGgo='), true);

  // Anuncio DaVinci AI visto en la UI nueva de ChatGPT
  assert.equal(isLikelyChatgptGeneratedImageUrl('https://images.openai.com/static-rsc-5/wVgzsOUGN5mnMX5UNdBJ1PPLiN7hErOjihN9e7Ou'), false);
  assert.equal(isLikelyChatgptGeneratedImageUrl('https://example.com/ad.png'), false);
  assert.equal(isLikelyChatgptGeneratedImageUrl('data:image/svg+xml;utf8,<svg></svg>'), false);
});

test('extractChatgptLimitInfo detecta límites en español e inglés', () => {
  const es = extractChatgptLimitInfo('Alcanzaste tu límite de creación de imágenes. Espera a que se restablezcan mañana a las 12:11 p.m.');
  assert.ok(es);
  assert.match(es.message, /límite/i);

  const en = extractChatgptLimitInfo("You've reached your image creation limit. Try again in 3 hours.");
  assert.ok(en);
  assert.match(en.message, /limit/i);

  assert.equal(extractChatgptLimitInfo('Generar una imagen en cuadrícula exacta de 2x2'), null);
});

test('chatgpt-carousel-bot soporta selectores de la nueva UI de ChatGPT y cuenta cupo después de enviar', () => {
  const src = fs.readFileSync(new URL('../chatgpt-carousel-bot.mjs', import.meta.url), 'utf8');
  assert.match(src, /generated-image-preview/);
  assert.match(src, /generated-image-gallery/);
  assert.match(src, /data-response-body/);
  assert.match(src, /data-user-message-bubble="true"/);
  assert.match(src, /data-composer-markdown/);

  const sendIdx = src.indexOf('await sendPromptToChatgpt(page, sheet.gridPrompt);');
  const incIdx = src.indexOf('const savedUsage = incrementChatgptDailyUsage(account, 1);');
  assert.ok(sendIdx > 0 && incIdx > sendIdx, 'el cupo de ChatGPT debe contarse recién después de enviar el prompt');
});

test('meta-ai-carousel-bot prioriza el cuadro de texto principal, tiene respaldos de escritura y cuenta cupo después de enviar', () => {
  const src = fs.readFileSync(new URL('../meta-ai-carousel-bot.mjs', import.meta.url), 'utf8');
  assert.match(src, /COMPOSER_GROUPS/);
  assert.match(src, /ClipboardEvent\('paste'/);
  assert.match(src, /execCommand\('insertText'/);

  const sendIdx = src.indexOf('await sendMessage(page, prompt);');
  const incIdx = src.indexOf('const savedUsage = incrementMetaDailyUsage(account, 1);');
  assert.ok(sendIdx > 0 && incIdx > sendIdx, 'el cupo de Meta AI debe contarse recién después de enviar el prompt');
});

test('playwriter-helper no registra Target.attachToTarget como alerta engañosa de error', () => {
  const src = fs.readFileSync(new URL('../playwriter-helper.mjs', import.meta.url), 'utf8');
  const m = src.match(/if \(\/Target\\\.attachToTarget[\s\S]*?\n\s*}/);
  assert.ok(m, 'debe existir el manejo específico para Target.attachToTarget');
  assert.ok(!/⚠️/.test(m[0]) && !/\berror\b/i.test(m[0]), 'no debe emitir advertencia ni palabra error en el log');
});
