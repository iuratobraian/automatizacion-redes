import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInstagramOAuthUrl,
  connectWithAuthCode,
  refreshLongLivedToken,
  checkInstagramAppSecret,
  publishToInstagram,
  getInstagramPublishingLimit,
  getInstagramAnalytics,
  applyMetaAnalyticsToClient,
  _setPollDelayMultiplierForTests
} from '../meta-instagram-api.mjs';

_setPollDelayMultiplierForTests(0);

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

test('createInstagramOAuthUrl genera URL oficial de Instagram Login', () => {
  const urlStr = createInstagramOAuthUrl({
    appId: '123456789',
    redirectUri: 'https://mi-agencia.vercel.app/api/meta/callback',
    state: 'cli_abc'
  });
  const url = new URL(urlStr);
  assert.equal(url.origin + url.pathname, 'https://www.instagram.com/oauth/authorize');
  assert.equal(url.searchParams.get('client_id'), '123456789');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://mi-agencia.vercel.app/api/meta/callback');
  assert.equal(url.searchParams.get('state'), 'cli_abc');
  assert.equal(url.searchParams.get('enable_fb_login'), '0');
  assert.ok(url.searchParams.get('scope').includes('instagram_business_content_publish'));
});

test('connectWithAuthCode intercambia code -> token largo -> perfil', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), method: opts?.method || 'GET' });
    if (String(url).startsWith('https://api.instagram.com/oauth/access_token')) {
      return jsonResponse({ data: [{ access_token: 'short_tok', user_id: '9988', permissions: ['instagram_business_basic'] }] });
    }
    if (String(url).includes('/access_token?')) {
      return jsonResponse({ access_token: 'long_tok_60d', token_type: 'bearer', expires_in: 5184000 });
    }
    if (String(url).includes('/me?')) {
      return jsonResponse({ id: '9988', user_id: '9988', username: 'agencia_test', account_type: 'BUSINESS', followers_count: 4200 });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  try {
    const res = await connectWithAuthCode({
      appId: 'app_1',
      appSecret: 'sec_1',
      redirectUri: 'https://mi-agencia.vercel.app/cb',
      code: 'auth_code_123#_'
    });
    assert.equal(res.igUserId, '9988');
    assert.equal(res.username, 'agencia_test');
    assert.equal(res.accessToken, 'long_tok_60d');
    assert.equal(res.followersCount, 4200);
    assert.equal(calls.length, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('refreshLongLivedToken renueva token por 60 días', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.ok(String(url).includes('grant_type=ig_refresh_token'));
    return jsonResponse({ access_token: 'refreshed_tok', expires_in: 5184000 });
  };

  try {
    const res = await refreshLongLivedToken({ accessToken: 'old_tok' });
    assert.equal(res.accessToken, 'refreshed_tok');
    assert.equal(res.expiresIn, 5184000);
    assert.ok(Date.parse(res.expiresAt) > Date.now());
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publishToInstagram publica un Reel haciendo polling hasta FINISHED', async () => {
  const originalFetch = globalThis.fetch;
  let statusChecks = 0;

  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/me/media?') && opts?.method === 'POST') {
      const body = JSON.parse(opts.body);
      assert.equal(body.media_type, 'REELS');
      assert.equal(body.video_url, 'https://cdn.ejemplo.com/reel.mp4');
      return jsonResponse({ id: 'cont_reel_1' });
    }
    if (u.includes('/cont_reel_1?')) {
      statusChecks++;
      return jsonResponse({ status_code: statusChecks === 1 ? 'IN_PROGRESS' : 'FINISHED' });
    }
    if (u.includes('/me/media_publish?') && opts?.method === 'POST') {
      assert.deepEqual(JSON.parse(opts.body), { creation_id: 'cont_reel_1' });
      return jsonResponse({ id: 'media_pub_1' });
    }
    if (u.includes('/media_pub_1?')) {
      return jsonResponse({ id: 'media_pub_1', permalink: 'https://www.instagram.com/reel/ABC/' });
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };

  try {
    const out = await publishToInstagram({
      accessToken: 'tok',
      kind: 'reel',
      videoUrl: 'https://cdn.ejemplo.com/reel.mp4',
      caption: 'Mi primer reel oficial'
    });
    assert.equal(out.success, true);
    assert.equal(out.mediaId, 'media_pub_1');
    assert.equal(out.permalink, 'https://www.instagram.com/reel/ABC/');
    assert.equal(statusChecks, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publishToInstagram publica carrusel y valida URLs HTTPS', async () => {
  await assert.rejects(
    () => publishToInstagram({ accessToken: 'tok', kind: 'feed', imageUrl: 'http://inseguro.com/a.jpg' }),
    /HTTPS/
  );

  const originalFetch = globalThis.fetch;
  let seq = 0;
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/me/media?') && opts?.method === 'POST') {
      seq++;
      return jsonResponse({ id: `cont_${seq}` });
    }
    if (u.includes('/cont_') && !u.includes('media_publish')) {
      return jsonResponse({ status_code: 'FINISHED' });
    }
    if (u.includes('/me/media_publish?')) {
      return jsonResponse({ id: 'carousel_pub_1' });
    }
    if (u.includes('/carousel_pub_1?')) {
      return jsonResponse({ id: 'carousel_pub_1', permalink: 'https://www.instagram.com/p/XYZ/' });
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };

  try {
    const out = await publishToInstagram({
      accessToken: 'tok',
      kind: 'carousel',
      caption: 'Carrusel',
      items: [
        { imageUrl: 'https://cdn.ejemplo.com/1.jpg' },
        { imageUrl: 'https://cdn.ejemplo.com/2.jpg' }
      ]
    });
    assert.equal(out.mediaId, 'carousel_pub_1');
    assert.equal(seq, 3); // 2 hijos + 1 contenedor padre
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('getInstagramPublishingLimit y getInstagramAnalytics devuelven datos normalizados', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('/content_publishing_limit')) {
      return jsonResponse({ data: [{ quota_usage: 3, config: { quota_total: 50, quota_duration: 86400 } }] });
    }
    if (u.includes('/me?')) {
      return jsonResponse({ id: '99', user_id: '99', username: 'karen', followers_count: 1500 });
    }
    if (u.includes('/99/insights')) {
      return jsonResponse({
        data: [
          { name: 'reach', total_value: { value: 12000 } },
          { name: 'views', total_value: { value: 18500 } }
        ]
      });
    }
    if (u.includes('/99/media')) {
      return jsonResponse({
        data: [{
          id: 'm1',
          caption: 'Post real',
          media_type: 'IMAGE',
          permalink: 'https://www.instagram.com/p/ABC123/',
          media_url: 'https://cdn.example.com/p1.jpg',
          like_count: 100,
          comments_count: 12
        }]
      });
    }
    if (u.includes('/m1/insights')) {
      return jsonResponse({
        data: [
          { name: 'reach', total_value: { value: 900 } },
          { name: 'views', total_value: { value: 1250 } },
          { name: 'saved', total_value: { value: 18 } },
          { name: 'shares', total_value: { value: 9 } },
          { name: 'total_interactions', total_value: { value: 139 } }
        ]
      });
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };

  try {
    const limit = await getInstagramPublishingLimit({ accessToken: 'tok' });
    assert.equal(limit.quotaUsage, 3);
    assert.equal(limit.quotaTotal, 50);

    const analytics = await getInstagramAnalytics({ accessToken: 'tok' });
    assert.equal(analytics.profile.username, 'karen');
    assert.equal(analytics.accountInsights.reach28d, 12000);
    assert.equal(analytics.accountInsights.views28d, 18500);
    assert.equal(analytics.recentMedia.length, 1);
    assert.equal(analytics.recentMedia[0].insights.reach, 900);
    assert.equal(analytics.recentMedia[0].insights.views, 1250);
    assert.equal(analytics.recentMedia[0].insights.saved, 18);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('applyMetaAnalyticsToClient sincroniza foto, bio, métricas y posts reales respetando eliminados', () => {
  const client = {
    id: 'cli_1',
    businessName: 'Estudio',
    deletedPostIds: ['https://www.instagram.com/p/DELETED1'],
    posts: []
  };
  applyMetaAnalyticsToClient(client, {
    profile: {
      username: 'estudio_ok',
      biography: 'Bio real de IG',
      profile_picture_url: 'https://cdn.example.com/avatar.jpg',
      followers_count: 2500,
      follows_count: 300,
      media_count: 42
    },
    accountInsights: {
      reach28d: 15000,
      views28d: 22000,
      profileViews28d: 450,
      accountsEngaged28d: 800,
      totalInteractions28d: 250
    },
    recentMedia: [
      {
        id: 'med_1',
        caption: 'Reel real',
        media_type: 'VIDEO',
        media_product_type: 'REELS',
        permalink: 'https://www.instagram.com/reel/XYZ999/',
        thumbnail_url: 'https://cdn.example.com/thumb.jpg',
        timestamp: '2026-12-01T10:00:00Z',
        like_count: 80,
        comments_count: 10,
        insights: { reach: 1400, views: 2100, saved: 15, shares: 5, totalInteractions: 110 }
      },
      {
        id: 'med_del',
        caption: 'Borrado',
        media_type: 'IMAGE',
        permalink: 'https://www.instagram.com/p/DELETED1/',
        media_url: 'https://cdn.example.com/del.jpg'
      }
    ]
  });

  assert.equal(client.igHandle, 'estudio_ok');
  assert.equal(client.profilePicUrl, 'https://cdn.example.com/avatar.jpg');
  assert.equal(client.currentBio, 'Bio real de IG');
  assert.equal(client.metrics.followers, 2500);
  assert.equal(client.metrics.igPostsTotal, 42);
  assert.equal(client.metrics.reachMonthly, 15000);
  assert.equal(client.metrics.engagementRate, 10);
  assert.equal(client.posts.length, 1);
  assert.equal(client.posts[0].type, 'reel');
  assert.equal(client.posts[0].views, 2100);
  assert.equal(client.posts[0].reach, 1400);
  assert.equal(client.posts[0].saved, 15);
  assert.equal(client.instagramSnapshot.source, 'meta_api');
});

// Tests agregados: shortcode, ligadura propio/importado, eliminados y extras de reels.

const LINK_CAPTION = 'Este es un reel sobre mitos de skincare para piel grasa';
const LINK_MEDIA_TS = '2026-12-10T12:00:00.000Z';
const hoursBeforeLinkMedia = (hours) => new Date(Date.parse(LINK_MEDIA_TS) - hours * 3_600_000).toISOString();

function linkReelMedia(overrides = {}) {
  return {
    id: 'm1',
    caption: LINK_CAPTION,
    media_type: 'VIDEO',
    media_product_type: 'REELS',
    permalink: 'https://www.instagram.com/reel/ABC123/',
    thumbnail_url: 'https://cdn.example.com/thumb.jpg',
    timestamp: LINK_MEDIA_TS,
    like_count: 80,
    comments_count: 10,
    insights: { reach: 5000, views: 7000, saved: 200, shares: 50, totalInteractions: 540 },
    ...overrides
  };
}

function ownUnlinkedPost(publishedAt, caption = LINK_CAPTION) {
  return {
    id: 'own_link',
    status: 'published',
    type: 'reel',
    caption,
    publishedAt
  };
}

test('igShortcode extrae el código de /p/, /reel/, /reels/ y usuario/p/; vacío en historias', async () => {
  const { igShortcode } = await import('../meta-instagram-api.mjs');
  assert.equal(igShortcode('https://www.instagram.com/p/ABC/'), 'ABC');
  assert.equal(igShortcode('https://www.instagram.com/reel/ABC/'), 'ABC');
  assert.equal(igShortcode('https://www.instagram.com/usuario.x/p/ABC/'), 'ABC');
  assert.equal(igShortcode('https://www.instagram.com/reels/ABC'), 'ABC');
  assert.equal(igShortcode('https://www.instagram.com/stories/u/123'), '');
});

test('applyMetaAnalyticsToClient: shortcode liga el propio, archiva la copia importada y no crea post nuevo', () => {
  const own = {
    id: 'own1',
    status: 'published',
    type: 'reel',
    contentType: 'C',
    caption: LINK_CAPTION,
    igPostUrl: 'https://www.instagram.com/usuario/p/ABC123/',
    publishedAt: '2026-12-09T12:00:00.000Z'
  };
  const importedCopy = {
    id: 'ig_m1',
    status: 'published',
    type: 'reel',
    importedFromIg: true,
    igMediaId: 'm1',
    igPostUrl: 'https://www.instagram.com/reel/ABC123/',
    caption: LINK_CAPTION,
    publishedAt: LINK_MEDIA_TS
  };
  const client = { id: 'cli_link', deletedPostIds: [], posts: [own, importedCopy] };

  applyMetaAnalyticsToClient(client, {
    profile: {},
    accountInsights: {},
    recentMedia: [linkReelMedia({ id: 'm1' })]
  });

  assert.equal(client.posts.length, 2);
  assert.equal(own.igMediaId, 'm1');
  assert.equal(own.reach, 5000);
  assert.equal(own.saved, 200);
  assert.equal(own.metricsSource, 'meta_api');
  assert.equal(importedCopy.status, 'archived');
  assert.equal(importedCopy.duplicateOf, 'own1');
});

test('applyMetaAnalyticsToClient liga un propio sin enlace a 2 h del medio (mismo tipo y caption)', () => {
  const own = ownUnlinkedPost(hoursBeforeLinkMedia(2));
  const client = { id: 'cli_2h', deletedPostIds: [], posts: [own] };

  applyMetaAnalyticsToClient(client, {
    profile: {},
    accountInsights: {},
    recentMedia: [linkReelMedia({ id: 'm_link_2h' })]
  });

  assert.equal(client.posts.length, 1);
  assert.equal(own.igMediaId, 'm_link_2h');
  assert.equal(own.reach, 5000);
  assert.equal(own.metricsSource, 'meta_api');
});

test('applyMetaAnalyticsToClient no liga un propio a 8 h del medio: crea un importado nuevo', () => {
  const own = ownUnlinkedPost(hoursBeforeLinkMedia(8));
  const client = { id: 'cli_8h', deletedPostIds: [], posts: [own] };

  applyMetaAnalyticsToClient(client, {
    profile: {},
    accountInsights: {},
    recentMedia: [linkReelMedia({ id: 'm_link_8h' })]
  });

  assert.equal(client.posts.length, 2);
  assert.equal(own.igMediaId, undefined);
  const imported = client.posts.find(p => p.igMediaId === 'm_link_8h');
  assert.ok(imported);
  assert.equal(imported.importedFromIg, true);
});

test('applyMetaAnalyticsToClient no liga si la caption es distinta, aunque la hora cierre', () => {
  const own = ownUnlinkedPost(hoursBeforeLinkMedia(2), 'Un tutorial distinto sobre manicura y uñas acrílicas en casa');
  const client = { id: 'cli_caption', deletedPostIds: [], posts: [own] };

  applyMetaAnalyticsToClient(client, {
    profile: {},
    accountInsights: {},
    recentMedia: [linkReelMedia({ id: 'm_caption_distinta' })]
  });

  assert.equal(client.posts.length, 2);
  assert.equal(own.igMediaId, undefined);
  assert.ok(client.posts.some(p => p.igMediaId === 'm_caption_distinta' && p.importedFromIg));
});

test('applyMetaAnalyticsToClient respeta deletedPostIds por shortcode (/p/ bloquea /reel/)', () => {
  const client = {
    id: 'cli_deleted',
    deletedPostIds: ['https://www.instagram.com/p/DEL1'],
    posts: []
  };

  applyMetaAnalyticsToClient(client, {
    profile: {},
    accountInsights: {},
    recentMedia: [linkReelMedia({
      id: 'm_del',
      permalink: 'https://www.instagram.com/reel/DEL1/'
    })]
  });

  assert.equal(client.posts.length, 0);
});

test('getInstagramAnalytics suma avgWatchSec de reels desde ig_reels_avg_watch_time (ms a s)', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    const metric = new URL(u).searchParams.get('metric') || '';
    if (u.includes('/me?')) {
      return jsonResponse({ id: '99', user_id: '99', username: 'karen', followers_count: 1500 });
    }
    if (u.includes('/99/insights')) {
      return jsonResponse({
        data: [
          { name: 'reach', total_value: { value: 12000 } },
          { name: 'views', total_value: { value: 18500 } }
        ]
      });
    }
    if (u.includes('/99/media')) {
      return jsonResponse({
        data: [{
          id: 'mr1',
          caption: LINK_CAPTION,
          media_type: 'VIDEO',
          media_product_type: 'REELS',
          permalink: 'https://www.instagram.com/reel/REEL1/',
          thumbnail_url: 'https://cdn.example.com/thumb.jpg',
          timestamp: LINK_MEDIA_TS,
          like_count: 100,
          comments_count: 12
        }]
      });
    }
    if (u.includes('/mr1/insights') && metric.includes('ig_reels_avg_watch_time')) {
      return jsonResponse({
        data: [
          { name: 'ig_reels_avg_watch_time', total_value: { value: 7450 } },
          { name: 'ig_reels_video_view_total_time', total_value: { value: 372500 } }
        ]
      });
    }
    if (u.includes('/mr1/insights')) {
      return jsonResponse({
        data: [
          { name: 'reach', total_value: { value: 900 } },
          { name: 'views', total_value: { value: 1250 } },
          { name: 'saved', total_value: { value: 18 } },
          { name: 'shares', total_value: { value: 9 } },
          { name: 'total_interactions', total_value: { value: 139 } }
        ]
      });
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };

  try {
    const analytics = await getInstagramAnalytics({ accessToken: 'tok' });
    assert.equal(analytics.recentMedia.length, 1);
    assert.equal(analytics.recentMedia[0].insights.avgWatchSec, 7.5);
    assert.equal(analytics.recentMedia[0].insights.reach, 900);
    assert.equal(analytics.recentMedia[0].insights.saved, 18);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('getInstagramAnalytics conserva las métricas básicas de un reel si la llamada extra falla (400)', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    const metric = new URL(u).searchParams.get('metric') || '';
    if (u.includes('/me?')) {
      return jsonResponse({ id: '99', user_id: '99', username: 'karen', followers_count: 1500 });
    }
    if (u.includes('/99/insights')) {
      return jsonResponse({
        data: [
          { name: 'reach', total_value: { value: 12000 } },
          { name: 'views', total_value: { value: 18500 } }
        ]
      });
    }
    if (u.includes('/99/media')) {
      return jsonResponse({
        data: [{
          id: 'mr1',
          caption: LINK_CAPTION,
          media_type: 'VIDEO',
          media_product_type: 'REELS',
          permalink: 'https://www.instagram.com/reel/REEL1/',
          thumbnail_url: 'https://cdn.example.com/thumb.jpg',
          timestamp: LINK_MEDIA_TS,
          like_count: 100,
          comments_count: 12
        }]
      });
    }
    if (u.includes('/mr1/insights') && metric.includes('ig_reels_avg_watch_time')) {
      return jsonResponse({ error: { message: 'La métrica extra no está disponible para este medio' } }, 400);
    }
    if (u.includes('/mr1/insights')) {
      return jsonResponse({
        data: [
          { name: 'reach', total_value: { value: 900 } },
          { name: 'views', total_value: { value: 1250 } },
          { name: 'saved', total_value: { value: 18 } },
          { name: 'shares', total_value: { value: 9 } },
          { name: 'total_interactions', total_value: { value: 139 } }
        ]
      });
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };

  try {
    const analytics = await getInstagramAnalytics({ accessToken: 'tok' });
    assert.equal(analytics.recentMedia.length, 1);
    assert.equal(analytics.recentMedia[0].insights.reach, 900);
    assert.equal(analytics.recentMedia[0].insights.views, 1250);
    assert.equal(analytics.recentMedia[0].insights.saved, 18);
    assert.equal(analytics.recentMedia[0].insights.avgWatchSec, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('applyMetaAnalyticsToClient respeta un post propio archivado: no revive y las métricas van al publicado', () => {
  const own = { id: 'own', status: 'archived', type: 'reel', igPostUrl: 'https://www.instagram.com/reel/ARC123/', caption: 'x' };
  const imp = { id: 'ig_m9', status: 'published', type: 'reel', importedFromIg: true, igMediaId: 'm9', igPostUrl: 'https://www.instagram.com/reel/ARC123/' };
  const client = { posts: [own, imp] };
  applyMetaAnalyticsToClient(client, { profile: {}, accountInsights: {}, recentMedia: [{
    id: 'm9', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://www.instagram.com/reel/ARC123/', thumbnail_url: 't',
    timestamp: '2026-12-10T12:00:00Z', like_count: 1, comments_count: 0, insights: { reach: 100, saved: 5, shares: 1, totalInteractions: 9 }
  }] });
  assert.equal(own.status, 'archived');
  assert.equal(own.reach, undefined);
  assert.equal(imp.status, 'published');
  assert.equal(imp.reach, 100);
});

test('applyMetaAnalyticsToClient no liga por descripción si hay dos posts propios parecidos en la ventana', () => {
  const caption = 'Tres errores que te hacen perder clientes en Instagram y cómo evitarlos hoy';
  const a = { id: 'a', status: 'published', type: 'reel', caption, publishedAt: '2026-12-10T10:00:00Z' };
  const b = { id: 'b', status: 'published', type: 'reel', caption, publishedAt: '2026-12-10T13:00:00Z' };
  const client = { posts: [a, b] };
  applyMetaAnalyticsToClient(client, { profile: {}, accountInsights: {}, recentMedia: [{
    id: 'm7', caption, media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://www.instagram.com/reel/TWO777/', thumbnail_url: 't',
    timestamp: '2026-12-10T12:00:00Z', like_count: 3, comments_count: 1, insights: { reach: 50, saved: 1, shares: 0, totalInteractions: 5 }
  }] });
  assert.equal(a.igMediaId, undefined);
  assert.equal(b.igMediaId, undefined);
  assert.equal(client.posts.length, 3);
  assert.equal(client.posts[2].importedFromIg, true);
});

test('checkInstagramAppSecret distingue secreto ajeno, correcto y sin comprobar', async () => {
  const originalFetch = globalThis.fetch;
  let reply;
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    assert.equal(u.origin + u.pathname, 'https://graph.instagram.com/access_token');
    assert.equal(u.searchParams.get('grant_type'), 'ig_exchange_token');
    return reply();
  };
  try {
    reply = () => jsonResponse({ error: { message: 'Error validating client secret.', code: 100 } }, 400);
    assert.deepEqual(await checkInstagramAppSecret({ appSecret: 'x', accessToken: 't' }), { ok: false, reason: 'wrong_secret' });
    reply = () => jsonResponse({ access_token: 'nuevo', expires_in: 5184000 });
    assert.deepEqual(await checkInstagramAppSecret({ appSecret: 'x', accessToken: 't' }), { ok: true });
    reply = () => jsonResponse({ error: { message: 'Session has expired', code: 190 } }, 400);
    assert.equal((await checkInstagramAppSecret({ appSecret: 'x', accessToken: 't' })).ok, null);
    assert.equal((await checkInstagramAppSecret({ appSecret: 'x', accessToken: '' })).ok, null);
    assert.equal((await checkInstagramAppSecret({ appSecret: '', accessToken: 't' })).ok, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
