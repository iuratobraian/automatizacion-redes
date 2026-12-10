// Publicación por la API oficial (Composio) con un Composio simulado: reel con video en proceso y carrusel
import test from 'node:test';
import assert from 'node:assert/strict';
import { publishInstagramViaApi } from '../composio-instagram.mjs';

function fakeComposio() {
  const calls = [];
  let statusCalls = 0, publishCalls = 0;
  const props = {
    INSTAGRAM_POST_IG_USER_MEDIA: ['ig_user_id', 'image_url', 'video_url', 'media_type', 'caption', 'share_to_feed', 'is_carousel_item'],
    INSTAGRAM_CREATE_CAROUSEL_CONTAINER: ['ig_user_id', 'children', 'caption'],
    INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH: ['ig_user_id', 'creation_id'],
    INSTAGRAM_GET_POST_STATUS: ['container_id'],
    INSTAGRAM_GET_IG_MEDIA: ['ig_media_id', 'fields']
  };
  return {
    calls,
    connectedAccounts: { list: async () => ({ items: [{ status: 'ACTIVE' }] }) },
    tools: {
      getRawComposioToolBySlug: async slug => ({ inputParameters: { properties: Object.fromEntries((props[slug] || []).map(k => [k, {}])) } }),
      execute: async (slug, { arguments: a }) => {
        calls.push([slug, a]);
        if (slug === 'INSTAGRAM_GET_USER_INFO') return { successful: true, data: { id: '1789', username: 'demo' } };
        if (slug === 'INSTAGRAM_POST_IG_USER_MEDIA') return { successful: true, data: { id: `cont_${calls.length}` } };
        if (slug === 'INSTAGRAM_CREATE_CAROUSEL_CONTAINER') return { successful: true, data: { id: 'car_1' } };
        if (slug === 'INSTAGRAM_GET_POST_STATUS') return { successful: true, data: { status_code: ++statusCalls < 2 ? 'IN_PROGRESS' : 'FINISHED' } };
        if (slug === 'INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH') { if (++publishCalls === 1) throw new Error('Media ID is not available (9007)'); return { successful: true, data: { id: 'media_1' } }; }
        if (slug === 'INSTAGRAM_GET_IG_MEDIA') return { successful: true, data: { permalink: 'https://www.instagram.com/reel/X/' } };
        throw new Error('tool not found');
      }
    }
  };
}

test('reel por API: espera el proceso del video, reintenta y devuelve el link', async () => {
  const f = fakeComposio();
  const r = await publishInstagramViaApi({ apiKey: 'k', userId: 'c1', type: 'reel', mediaUrls: ['https://res.cloudinary.com/d/video/upload/a.mp4'], caption: 'Hola', _composio: f, _pollMs: 0 });
  assert.equal(r.permalink, 'https://www.instagram.com/reel/X/');
  const cont = f.calls.find(c => c[0] === 'INSTAGRAM_POST_IG_USER_MEDIA')[1];
  assert.equal(cont.media_type, 'REELS');
  assert.equal(cont.ig_user_id, '1789');
  assert.ok(f.calls.find(c => c[0] === 'INSTAGRAM_GET_POST_STATUS')[1].container_id, 'usa el alias container_id');
});

test('carrusel por API: un contenedor por pieza y uno general', async () => {
  const f = fakeComposio();
  await publishInstagramViaApi({ apiKey: 'k', userId: 'c1', type: 'feed', mediaUrls: ['https://x.com/a.jpg', 'https://x.com/b.jpg'], caption: 'C', _composio: f, _pollMs: 0 });
  const car = f.calls.find(c => c[0] === 'INSTAGRAM_CREATE_CAROUSEL_CONTAINER')[1];
  assert.equal(car.children.length, 2);
});

test('rechaza archivos sin link público', async () => {
  await assert.rejects(() => publishInstagramViaApi({ apiKey: 'k', userId: 'c1', type: 'reel', mediaUrls: ['/media/x.mp4'], _composio: fakeComposio(), _pollMs: 0 }), /link público/);
});
