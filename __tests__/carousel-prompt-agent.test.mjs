import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractClientCarouselHistory,
  recordCarouselPromptMemory,
  isBannedLegacyPhrase,
  isTooSimilarText,
  validateAndAnchorImagePrompt,
  generateCarouselPackageWithAgent
} from '../carousel-prompt-agent.mjs';
import { buildMetaCarouselSheets } from '../meta-ai-carousel-bot.mjs';

test('detecta frases viejas prohibidas y similitud semántica de temas/titulares', () => {
  assert.equal(isBannedLegacyPhrase('80% improvisa. 20% ejecuta con plan.'), true);
  assert.equal(isBannedLegacyPhrase('Paso 2: cambiá esto hoy'), true);
  assert.equal(isBannedLegacyPhrase('Guardalo antes de repetir el error'), true);
  assert.equal(isBannedLegacyPhrase('Cómo auditar tu stop loss antes de abrir'), false);

  assert.equal(isTooSimilarText('Riesgos reales del copy trading', ['Los riesgos del copy trading hoy']), true);
  assert.equal(isTooSimilarText('Estudiar trading diario sin quemarte', ['Ritmo de estudio sin quemarse']), true);
  assert.equal(isTooSimilarText('Cómo leer volumen antes de una noticia', ['Riesgos reales del copy trading']), false);
});

test('extractClientCarouselHistory ordena más nuevos primero, limpia prefijos y omite frases legacy', () => {
  const client = {
    posts: [
      { type: 'carousel', createdAt: '2026-12-20T10:00:00Z', title: 'ChatGPT · Tema viejo', carouselSlides: [{ headline: '80% improvisa. 20% ejecuta con plan.' }, { headline: 'Frase vieja válida' }] },
      { type: 'carousel', createdAt: '2026-12-28T10:00:00Z', title: 'Meta AI · Tema más nuevo', carouselSlides: [{ headline: 'Frase nueva real' }] }
    ],
    uploads: [
      { groupId: 'cgpt_abc', notes: '[01/04] Titular de subida reciente' },
      { groupId: 'cgpt_abc', notes: '[02/04] Guardalo antes de repetir el error' }
    ],
    autoContentConfig: {
      recentAiArchetypes: ['pain_to_action'],
      recentMetaCarouselModels: ['swiss_mono']
    }
  };
  const h = extractClientCarouselHistory(client);
  assert.equal(h.avoidTopics[0], 'Tema más nuevo');
  assert.equal(h.avoidTopics[1], 'Tema viejo');
  assert.ok(h.avoidPhrases.includes('Frase nueva real'));
  assert.ok(h.avoidPhrases.includes('Titular de subida reciente'));
  assert.ok(!h.avoidPhrases.some(p => /80% improvisa|guardalo antes/i.test(p)));
  assert.deepEqual(h.recentArchetypes, ['pain_to_action']);
  assert.deepEqual(h.recentMetaModels, ['swiss_mono']);

  const nextMem = recordCarouselPromptMemory(client.autoContentConfig, {
    topic: 'Auditoría semanal de entradas',
    slides: [{ headline: 'Revisá tres datos cada viernes' }],
    styleName: 'Lino Cálido',
    angle: 'Auto-diagnóstico',
    visualOpening: 'Armá una lámina minimalista...',
    provider: 'chatgpt',
    engine: 'freellmapi/qwen3.8-27b'
  });
  assert.equal(nextMem.topics[0], 'Auditoría semanal de entradas');
  assert.equal(nextMem.phrases[0], 'Revisá tres datos cada viernes');
  assert.equal(nextMem.styles[0], 'Lino Cálido');
});

test('validateAndAnchorImagePrompt preserva el prompt de la IA y asegura anclas 2x2 y textos exactos', () => {
  const slides = [
    { slide: 1, kicker: 'CRITERIO', headline: 'Tu broker te cobra sin avisarte', subline: 'Mirá dos costos ocultos.' },
    { slide: 2, kicker: 'SPREAD', headline: 'Compará horario normal y apertura', subline: 'Ahí se va la diferencia.' },
    { slide: 3, kicker: 'REGISTRO', headline: 'Anotá comisión real por operación', subline: 'Te sorprende en un mes.' },
    { slide: 4, kicker: '¿Y VOS?', headline: '¿Revisás el costo por trade?', subline: 'Contame abajo.' }
  ];
  const anchored = validateAndAnchorImagePrompt(
    'Creá una composición editorial cálida de revista con papel marfil #F5F1E8 y tinta #1D1B18, limpia y minimalista.',
    { sheetIndex: 1, totalSheets: 1, totalSlides: 4, slides, businessName: 'TradeShare', handle: '@tradeshare', niche: 'trading' }
  );
  assert.match(anchored, /papel marfil #F5F1E8/);
  assert.match(anchored, /CUADRÍCULA EXACTA DE 2×2/i);
  assert.match(anchored, /ARRIBA-IZQUIERDA/);
  assert.match(anchored, /ABAJO-DERECHA/);
  assert.match(anchored, /01\/04/);
  assert.match(anchored, /04\/04/);
  assert.match(anchored, /Tu broker te cobra sin avisarte/);
  assert.match(anchored, /12% de margen/);
  assert.match(anchored, /Deslizá →/);
});

test('generateCarouselPackageWithAgent rechaza repeticiones, reintenta y preserva prompt armado por IA para Meta y ChatGPT', async () => {
  let calls = 0;
  const plan = await generateCarouselPackageWithAgent({
    client: { businessName: 'TradeShare', igHandle: 'tradeshare', niche: 'trading' },
    provider: 'meta',
    sheets: 1,
    avoidTopics: ['Riesgos reales del copy trading'],
    avoidPhrases: ['80% improvisa. 20% ejecuta con plan.'],
    llmFn: async () => {
      calls++;
      if (calls === 1) {
        // Intento 1 repite tema y frase prohibida → el agente debe rechazarlo y reintentar
        return {
          json: {
            topic: 'Los riesgos del copy trading',
            problem: 'Copiar a ciegas',
            caption: 'Repetido',
            hashtags: '#trading',
            slides: [
              { slide: 1, kicker: 'COPY', headline: '80% improvisa. 20% ejecuta con plan.', subline: 'x' },
              { slide: 2, kicker: 'A', headline: 'Uno', subline: 'x' },
              { slide: 3, kicker: 'B', headline: 'Dos', subline: 'x' },
              { slide: 4, kicker: 'C', headline: 'Tres', subline: 'x' }
            ],
            sheetPrompts: ['Prompt repetido']
          }
        };
      }
      return {
        json: {
          topic: 'El horario que dispara tus pérdidas',
          problem: 'Operar en aperturas erráticas sin filtro de volatilidad',
          angle: 'Fuga silenciosa',
          caption: 'No es tu estrategia, es la hora en que apretás el botón. ¿A qué hora operás hoy?',
          hashtags: '#trading #disciplina #horarios',
          visualStyle: { name: 'Pizarra y Arena', palette: '#141820 y #D8C39E', typography: 'Serif limpia', layout: 'Margen amplio' },
          slides: [
            { slide: 1, kicker: 'HORARIO', headline: 'El reloj también te hace perder', subline: 'No todas las velas valen igual.' },
            { slide: 2, kicker: 'TRAMPA', headline: 'Los primeros minutos engañan siempre', subline: 'Volatilidad alta sin dirección clara.' },
            { slide: 3, kicker: 'FILTRO', headline: 'Esperá el cierre de la primera hora', subline: 'Menos ruido, decisiones más frías.' },
            { slide: 4, kicker: 'DEBATE', headline: '¿En qué franja te va mejor?', subline: 'Dejalo abajo para comparar.' }
          ],
          sheetPrompts: [
            'Ilustrá una sola lámina editorial serena con estilo Pizarra y Arena (#141820 y #D8C39E) en CUADRÍCULA EXACTA DE 2×2 (4 placas 4:5 separadas por línea fina +), 12% de margen seguro, cero neón ni 3D, texto "Deslizá →" en portada. PANEL 1 (ARRIBA-IZQUIERDA · página 01/04): "El reloj también te hace perder". PANEL 2 (ARRIBA-DERECHA · página 02/04): "Los primeros minutos engañan siempre". PANEL 3 (ABAJO-IZQUIERDA · página 03/04): "Esperá el cierre de la primera hora". PANEL 4 (ABAJO-DERECHA · página 04/04): "¿En qué franja te va mejor?".'
          ]
        }
      };
    }
  });

  assert.equal(calls, 2, 'debe reintentar cuando el intento 1 repite tema o frase');
  assert.equal(plan.topic, 'El horario que dispara tus pérdidas');
  assert.equal(plan.sheets[0].promptByAgent, true);
  assert.match(plan.sheets[0].gridPrompt, /Pizarra y Arena/);

  // buildMetaCarouselSheets NO debe pisar el prompt armado por el agente IA para Meta
  const metaBuilt = buildMetaCarouselSheets({
    sheets: plan.sheets,
    slides: plan.slides,
    businessName: 'TradeShare',
    handle: '@tradeshare',
    niche: 'trading'
  });
  assert.match(metaBuilt.sheets[0].gridPrompt, /Pizarra y Arena/);
  assert.match(metaBuilt.sheets[0].gridPrompt, /El reloj también te hace perder/);
});

test('fallback de emergencia no repite ninguna de las 3 frases viejas históricas', async () => {
  const plan = await generateCarouselPackageWithAgent({
    client: { businessName: 'Demo', niche: 'estética' },
    provider: 'chatgpt',
    sheets: 1,
    llmFn: async () => { throw new Error('offline'); }
  });
  assert.equal(plan.promptEngine, 'emergency_rotated');
  assert.equal(plan.slides.length, 4);
  for (const s of plan.slides) {
    assert.equal(isBannedLegacyPhrase(s.headline), false, `no debe emitir frase vieja: ${s.headline}`);
  }
});

test('extractClientCarouselHistory: con la memoria llena igual evita el carrusel reciente y las carpetas sin armar', async () => {
  const { extractClientCarouselHistory } = await import('../carousel-prompt-agent.mjs');
  const client = {
    autoContentConfig: { carouselPromptMemory: { topics: Array.from({ length: 30 }, (_, i) => `Tema viejo número ${i + 1} de trading`) } },
    posts: [{ type: 'carousel', title: 'ChatGPT · No usar stop loss o colocarlo demasiado amplio', createdAt: '2026-12-28T14:44:58Z' }],
    uploads: [{ groupId: 'meta_abc', groupName: 'Meta AI · Operar por FOMO sin estudio previo' }]
  };
  const { avoidTopics } = extractClientCarouselHistory(client);
  assert.ok(avoidTopics.includes('No usar stop loss o colocarlo demasiado amplio'));
  assert.ok(avoidTopics.includes('Operar por FOMO sin estudio previo'));
  assert.ok(avoidTopics.includes('Tema viejo número 30 de trading'));
});
