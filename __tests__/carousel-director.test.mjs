import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findPendingCarouselFolders,
  buildCarouselPlanWithAI,
  generateAutoCarouselsForClient
} from '../carousel-director.mjs';

test('findPendingCarouselFolders detecta subcarpetas de feed con >=2 fotos y excluye las ya creadas', () => {
  const client = {
    uploads: [
      { id: 'u1', type: 'image', url: 'https://x/1.jpg', targetFormat: 'feed', groupId: 'car_1', groupName: 'Tips riesgo' },
      { id: 'u2', type: 'image', url: 'https://x/2.jpg', targetFormat: 'feed', groupId: 'car_1', groupName: 'Tips riesgo' },
      { id: 'u3', type: 'image', url: 'https://x/3.jpg', targetFormat: 'feed', groupId: 'car_done', groupName: 'Ya hecho' },
      { id: 'u4', type: 'image', url: 'https://x/4.jpg', targetFormat: 'feed', groupId: 'car_done', groupName: 'Ya hecho' },
      { id: 'u5', type: 'image', url: 'https://x/5.jpg', targetFormat: 'story', groupId: 'car_story', groupName: 'Historia' },
      { id: 'u6', type: 'image', url: 'https://x/6.jpg', targetFormat: 'story', groupId: 'car_story', groupName: 'Historia' },
      { id: 'u7', type: 'image', url: 'https://x/7.jpg', targetFormat: 'feed', groupId: 'car_one', groupName: 'Solo 1' }
    ],
    posts: [
      { id: 'p1', groupId: 'car_done', status: 'pending_approval' }
    ]
  };
  const pending = findPendingCarouselFolders(client);
  assert.deepEqual(pending.map(f => f.groupId), ['car_1']);
  assert.equal(pending[0].items.length, 2);
});

test('buildCarouselPlanWithAI usa IA y cae a plan determinístico si el pool no responde', async () => {
  const folder = {
    groupId: 'car_1',
    groupName: '3 errores al operar',
    items: [
      { id: 'u1', url: 'https://x/1.jpg', notes: 'portada' },
      { id: 'u2', url: 'https://x/2.jpg', notes: 'stop loss' },
      { id: 'u3', url: 'https://x/3.jpg', notes: 'cierre' }
    ]
  };
  const ai = await buildCarouselPlanWithAI({
    client: { businessName: 'TradeShare', niche: 'trading' },
    folder,
    apiKey: 'k',
    fetchImpl: async () => new Response(JSON.stringify({
      model: 'qwen',
      choices: [{
        message: {
          content: JSON.stringify({
            title: '3 errores caros',
            slides: [
              { index: 1, headline: '3 errores que te frenan', subtext: 'Mirá el segundo.' },
              { index: 2, headline: 'Mover el stop loss', subtext: 'Multiplica la pérdida.' },
              { index: 3, headline: '¿Cuál te pasó?', subtext: 'Contanos en comentarios.' }
            ],
            caption: 'Estos errores cuestan caro.\n¿Cuál cometiste al arrancar?',
            cta: 'Guardalo para repasar.',
            hashtags: ['#trading', '#riesgo']
          })
        }
      }]
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  });
  assert.equal(ai.title, '3 errores caros');
  assert.equal(ai.slides.length, 3);
  assert.equal(ai.engine, 'freellmapi/qwen');

  const fb = await buildCarouselPlanWithAI({
    client: { businessName: 'TradeShare', niche: 'trading' },
    folder,
    apiKey: 'k',
    fetchImpl: async () => {
      const err = new TypeError('fetch failed');
      err.cause = { code: 'ECONNREFUSED' };
      throw err;
    }
  });
  assert.equal(fb.engine, 'local');
  assert.equal(fb.slides.length, 3);
});

test('generateAutoCarouselsForClient genera posts de carrusel completos', async () => {
  const client = {
    businessName: 'TradeShare',
    niche: 'trading',
    uploads: [
      { id: 'u1', type: 'image', url: 'https://x/1.jpg', targetFormat: 'feed', groupId: 'car_9', groupName: 'Hábitos' },
      { id: 'u2', type: 'image', url: 'https://x/2.jpg', targetFormat: 'feed', groupId: 'car_9', groupName: 'Hábitos' }
    ],
    posts: []
  };
  const failing = async () => {
    const err = new TypeError('fetch failed');
    err.cause = { code: 'ECONNREFUSED' };
    throw err;
  };
  // Sin IA no se arma nada: antes salía «Punto 1 / Punto 2» de relleno y llegó a publicarse (30-dic)
  assert.deepEqual(await generateAutoCarouselsForClient(client, { apiKey: 'k', fetchImpl: failing }), []);
  // El armado en sí (solo para probar la mecánica) con el texto fijo pedido a propósito
  const created = await generateAutoCarouselsForClient(client, { apiKey: 'k', fetchImpl: failing, requireAiPlan: false, aiRetries: 0 });
  assert.equal(created.length, 1);
  assert.equal(created[0].type, 'carousel');
  assert.equal(created[0].groupId, 'car_9');
  assert.equal(created[0].mediaUrls.length, 2);
  assert.equal(created[0].carouselSlides.length, 2);
  assert.equal(created[0].status, 'pending_approval');
});
