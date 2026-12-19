import test from 'node:test';
import assert from 'node:assert/strict';
import {
  recomputePublishedCount,
  revertPostToQueueOnError,
  resetPostForRepublish,
  isMetaTokenInvalidError,
  publishMetaWithCloudFallback,
  callCloudMetaPublish,
  isRescheduledForLater
} from '../agency-routes.mjs';
import {
  isVideoMediaUrl,
  ensureMetaCompatibleVideoUrl
} from '../meta-instagram-api.mjs';

test('revertPostToQueueOnError devuelve un post mal marcado como published a la cola y recalcula métricas', () => {
  const client = {
    metrics: { postsPublished: 2 },
    posts: [
      { id: 'p1', status: 'published', publishedAt: '2026-12-17T10:00:00Z', scheduledAt: '2026-12-17T10:00:00Z' },
      { id: 'p2', status: 'published', publishedAt: '2026-12-16T10:00:00Z' }
    ]
  };
  revertPostToQueueOnError(client, client.posts[0]);
  assert.equal(client.posts[0].status, 'scheduled');
  assert.equal(client.posts[0].publishedAt, null);
  assert.equal(client.metrics.postsPublished, 1);

  const noSched = { id: 'p3', status: 'published', publishedAt: '2026-12-17T10:00:00Z' };
  client.posts.push(noSched);
  recomputePublishedCount(client);
  assert.equal(client.metrics.postsPublished, 2);
  revertPostToQueueOnError(client, noSched);
  assert.equal(noSched.status, 'pending_publish');
  assert.equal(noSched.publishedAt, null);
  assert.equal(client.metrics.postsPublished, 1);
});

test('resetPostForRepublish limpia metadatos de publicación previa y preserva previousIgPostUrl', () => {
  const post = {
    id: 'p1',
    status: 'published',
    publishedAt: '2026-12-10T15:00:00Z',
    publishState: 'published',
    lastPublishError: 'viejo error',
    nextPublishRetryAt: '2026-12-10T15:10:00Z',
    publishAttemptCount: 3,
    autoLaunchedAt: '2026-12-10T15:00:00Z',
    igPostUrl: 'https://www.instagram.com/p/ABC123/'
  };
  const client = { metrics: { postsPublished: 1 }, posts: [post] };

  resetPostForRepublish(client, post, { scheduledAt: '2026-12-20T18:30:00Z', autoPublish: true });
  assert.equal(post.status, 'scheduled');
  assert.equal(post.publishedAt, null);
  assert.equal(post.publishState, null);
  assert.equal(post.lastPublishError, '');
  assert.equal(post.nextPublishRetryAt, null);
  assert.equal(post.publishAttemptCount, 0);
  assert.equal(post.autoLaunchedAt, null);
  assert.equal(post.igPostUrl, '');
  assert.equal(post.previousIgPostUrl, 'https://www.instagram.com/p/ABC123/');
  assert.equal(post.autoPublish, true);
  assert.equal(client.metrics.postsPublished, 0);
});

test('isVideoMediaUrl y ensureMetaCompatibleVideoUrl detectan videos reales sin confundir miniaturas', () => {
  assert.equal(isVideoMediaUrl('https://res.cloudinary.com/dpm4bnral/video/upload/v1/clip.webm'), true);
  assert.equal(isVideoMediaUrl('https://res.cloudinary.com/dpm4bnral/video/upload/v1/clip.mov'), true);
  assert.equal(isVideoMediaUrl('https://cdn.example.com/reel.mp4?token=1'), true);
  assert.equal(isVideoMediaUrl('https://res.cloudinary.com/dpm4bnral/video/upload/so_auto,f_jpg,w_480,q_75/v1/clip.jpg'), false);
  assert.equal(isVideoMediaUrl('https://res.cloudinary.com/dpm4bnral/image/upload/v1/foto.jpg'), false);

  assert.equal(
    ensureMetaCompatibleVideoUrl('https://res.cloudinary.com/dpm4bnral/video/upload/v1/clip.webm'),
    'https://res.cloudinary.com/dpm4bnral/video/upload/f_mp4,vc_h264,ac_aac/v1/clip.mp4'
  );
  assert.equal(
    ensureMetaCompatibleVideoUrl('https://res.cloudinary.com/dpm4bnral/video/upload/v1/clip.mp4'),
    'https://res.cloudinary.com/dpm4bnral/video/upload/v1/clip.mp4'
  );
});

test('isMetaTokenInvalidError detecta errores de sesión/token de Meta y descarta otros errores', () => {
  assert.equal(
    isMetaTokenInvalidError('Error validating access token: The session has been invalidated because the user changed their password or Facebook has changed the session for security reasons.'),
    true
  );
  assert.equal(isMetaTokenInvalidError('OAuthException (#190) Invalid OAuth access token.'), true);
  assert.equal(isMetaTokenInvalidError('Token expirado o inválido'), true);
  assert.equal(isMetaTokenInvalidError('El aspecto de la imagen no es compatible con Instagram'), false);
  assert.equal(isMetaTokenInvalidError(''), false);
});

test('publishMetaWithCloudFallback usa el token local cuando funciona sin llamar a la nube', async () => {
  let cloudCalled = 0;
  let cleared = 0;
  const res = await publishMetaWithCloudFallback({
    localAccessToken: 'tok-local',
    hasCloudSecret: true,
    publishLocal: async () => ({ permalink: 'https://www.instagram.com/p/LOCAL1/' }),
    publishCloud: async () => { cloudCalled++; return { permalink: 'https://www.instagram.com/p/CLOUD1/' }; },
    onClearLocalToken: () => { cleared++; }
  });
  assert.equal(res.permalink, 'https://www.instagram.com/p/LOCAL1/');
  assert.equal(cloudCalled, 0);
  assert.equal(cleared, 0);
});

test('publishMetaWithCloudFallback cae a la nube y limpia el token local cuando Meta anuló el local', async () => {
  let clearedToken = null;
  let fallbackCalled = 0;
  const res = await publishMetaWithCloudFallback({
    localAccessToken: 'tok-stale',
    hasCloudSecret: true,
    publishLocal: async () => {
      throw new Error('Error validating access token: The session has been invalidated because the user changed their password or Facebook has changed the session for security reasons.');
    },
    publishCloud: async () => ({ success: true, permalink: 'https://www.instagram.com/p/CLOUD2/' }),
    onFallback: () => { fallbackCalled++; },
    onClearLocalToken: (tok) => { clearedToken = tok; }
  });
  assert.equal(res.permalink, 'https://www.instagram.com/p/CLOUD2/');
  assert.equal(fallbackCalled, 1);
  assert.equal(clearedToken, 'tok-stale');
});

test('publishMetaWithCloudFallback no falla si ya publicó en la nube y falla limpiar el token local', async () => {
  const res = await publishMetaWithCloudFallback({
    localAccessToken: 'tok-stale',
    hasCloudSecret: true,
    publishLocal: async () => { throw new Error('OAuthException (#190) Invalid OAuth access token.'); },
    publishCloud: async () => ({ success: true, permalink: 'https://www.instagram.com/p/CLOUD_OK/' }),
    onClearLocalToken: async () => { throw new Error('disk full'); }
  });
  assert.equal(res.permalink, 'https://www.instagram.com/p/CLOUD_OK/');
});

test('publishMetaWithCloudFallback no cae a la nube ante errores que no son de token o si falta secreto', async () => {
  let cloudCalled = 0;
  let cleared = 0;
  await assert.rejects(
    publishMetaWithCloudFallback({
      localAccessToken: 'tok-local',
      hasCloudSecret: true,
      publishLocal: async () => { throw new Error('The image aspect ratio is not supported.'); },
      publishCloud: async () => { cloudCalled++; return {}; },
      onClearLocalToken: () => { cleared++; }
    }),
    /aspect ratio/
  );
  await assert.rejects(
    publishMetaWithCloudFallback({
      localAccessToken: 'tok-stale',
      hasCloudSecret: false,
      publishLocal: async () => { throw new Error('Error validating access token: The session has been invalidated'); },
      publishCloud: async () => { cloudCalled++; return {}; },
      onClearLocalToken: () => { cleared++; }
    }),
    /session has been invalidated/
  );
  assert.equal(cloudCalled, 0);
  assert.equal(cleared, 0);
});

test('publishMetaWithCloudFallback publica directo por la nube si no hay token local', async () => {
  let localCalled = 0;
  let cleared = 0;
  const res = await publishMetaWithCloudFallback({
    localAccessToken: '',
    hasCloudSecret: true,
    publishLocal: async () => { localCalled++; return {}; },
    publishCloud: async () => ({ success: true, permalink: 'https://www.instagram.com/p/CLOUD3/' }),
    onClearLocalToken: () => { cleared++; }
  });
  assert.equal(res.permalink, 'https://www.instagram.com/p/CLOUD3/');
  assert.equal(localCalled, 0);
  assert.equal(cleared, 0);
});

test('callCloudMetaPublish prueba secretos candidatos si el primero da 401 y publica con el válido', async () => {
  const calls = [];
  const res = await callCloudMetaPublish({
    cloudUrl: 'https://cloud.test',
    secrets: ['bad-secret', 'good-secret'],
    clientId: 'c1',
    payload: { kind: 'feed', caption: 'hola' },
    fetchImpl: async (url, init) => {
      calls.push({ url, secret: init.headers['x-agency-queue-secret'] });
      if (init.headers['x-agency-queue-secret'] === 'bad-secret') {
        return new Response(JSON.stringify({ success: false, error: 'Unauthorized remote worker' }), { status: 401 });
      }
      return new Response(JSON.stringify({ success: true, permalink: 'https://www.instagram.com/p/OK2/' }), { status: 200 });
    }
  });
  assert.equal(res.permalink, 'https://www.instagram.com/p/OK2/');
  assert.deepEqual(calls.map(c => c.secret), ['bad-secret', 'good-secret']);
});

test('callCloudMetaPublish no reintenta otros secretos ante errores distintos de 401', async () => {
  let count = 0;
  await assert.rejects(
    callCloudMetaPublish({
      cloudUrl: 'https://cloud.test',
      secrets: ['secret-1', 'secret-2'],
      clientId: 'c1',
      payload: { kind: 'feed', caption: 'hola' },
      fetchImpl: async () => {
        count++;
        return new Response(JSON.stringify({ success: false, error: 'Meta API error 500' }), { status: 500 });
      }
    }),
    /Meta API error 500/
  );
  assert.equal(count, 1);
});

test('callCloudMetaPublish usa cloudToken en /meta/publish si los secretos dan 401', async () => {
  const calls = [];
  const res = await callCloudMetaPublish({
    cloudUrl: 'https://cloud.test',
    secrets: ['bad-secret'],
    cloudToken: 'jwt-cloud',
    clientId: 'c1',
    payload: { kind: 'feed', caption: 'hola' },
    fetchImpl: async (url, init) => {
      calls.push({ url, auth: init.headers.Authorization || null });
      if (url.endsWith('/remote/meta-publish')) {
        return new Response(JSON.stringify({ success: false, error: 'Unauthorized remote worker' }), { status: 401 });
      }
      return new Response(JSON.stringify({ success: true, permalink: 'https://www.instagram.com/p/BEARER/' }), { status: 200 });
    }
  });
  assert.equal(res.permalink, 'https://www.instagram.com/p/BEARER/');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, 'https://cloud.test/api/agency/admin/clients/c1/meta/publish');
  assert.equal(calls[1].auth, 'Bearer jwt-cloud');
});

test('callCloudMetaPublish falla claro si no hay secretos ni cloudToken', async () => {
  await assert.rejects(
    callCloudMetaPublish({
      cloudUrl: 'https://cloud.test',
      secrets: [],
      cloudToken: '',
      clientId: 'c1',
      payload: { kind: 'feed' }
    }),
    /Falta AGENCY_REMOTE_QUEUE_SECRET/
  );
});

test('isRescheduledForLater frena reintentos de un post que se reprogramó solo para más tarde', () => {
  const now = Date.parse('2026-12-10T23:30:00Z');
  const later = '2026-12-11T22:30:00.000Z';
  assert.equal(isRescheduledForLater({ rescheduledAt: '2026-12-10T23:00:00Z', autoLaunchedAt: null, scheduledAt: later }, now), true);
  assert.equal(isRescheduledForLater({ rescheduledAt: '2026-12-10T23:00:00Z', autoLaunchedAt: '2026-12-10T23:10:00Z', scheduledAt: later }, now), false, 'ya relanzado');
  assert.equal(isRescheduledForLater({ rescheduledAt: '2026-12-10T23:00:00Z', autoLaunchedAt: null, scheduledAt: '2026-12-10T22:00:00Z' }, now), false, 'su horario ya llegó');
  assert.equal(isRescheduledForLater({ autoLaunchedAt: null, scheduledAt: later }, now), false, 'nunca se reprogramó');
});
