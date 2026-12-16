import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverProfile, listInstagramBusinessAccounts, facebookOAuthUrl, discoveryConfig, mapDiscovery, exchangeLongLivedUserToken } from '../meta-business-discovery.mjs';
import { scoreProspect } from '../prospect-search-plan.mjs';

const mockFetch = (status, body, seen = []) => async (url) => {
  seen.push(String(url));
  return { ok: status < 400, status, json: async () => body };
};

const now = Math.floor(Date.now() / 1000);
const iso = (daysAgo) => new Date((now - daysAgo * 86400) * 1000).toISOString();

test('discoverProfile mapea Business Discovery al formato de readProfile', async () => {
  const seen = [];
  const body = { business_discovery: {
    username: 'cafe_lupe', name: 'Lupe Café', biography: 'Tortas y envíos', website: 'https://linktr.ee/lupe',
    followers_count: 2000, follows_count: 300, media_count: 40,
    media: { data: [
      { timestamp: iso(15), like_count: 10, comments_count: 2, media_product_type: 'FEED', media_type: 'IMAGE' },
      { timestamp: iso(25), like_count: 6, comments_count: 0, media_product_type: 'REELS', media_type: 'VIDEO' }
    ] }
  } };
  const { profile } = await discoverProfile({ igBusinessId: '178', token: 'tok', username: 'Cafe_Lupe' }, { fetchImpl: mockFetch(200, body, seen) });
  assert.match(decodeURIComponent(seen[0]), /business_discovery\.username\(cafe_lupe\)/);
  assert.equal(profile.followers, 2000);
  assert.equal(profile.daysSinceLastPost, 15);
  assert.equal(profile.avgDaysBetweenPosts, 10);
  assert.equal(profile.reelsShare, 0.5);
  assert.equal(profile.engagementRate, 0.5);
  assert.equal(profile.webPresence, 'linkhub');
  assert.equal(profile.dataSource, 'api-meta');
  assert.ok(scoreProspect(profile).score >= 45);
});

test('una cuenta personal (no profesional) devuelve profile null, no error', async () => {
  const r = await discoverProfile({ igBusinessId: '178', token: 'tok', username: 'persona' },
    { fetchImpl: mockFetch(400, { error: { message: 'Invalid user id', code: 110, error_subcode: 2207013 } }) });
  assert.equal(r.profile, null);
  assert.equal(r.reason, 'no-profesional');
});

test('un token inválido sí lanza error', async () => {
  await assert.rejects(discoverProfile({ igBusinessId: '178', token: 'x', username: 'a' },
    { fetchImpl: mockFetch(400, { error: { message: 'Invalid OAuth access token', code: 190 } }) }), /Invalid OAuth/);
});

test('listInstagramBusinessAccounts filtra páginas sin Instagram', async () => {
  const accs = await listInstagramBusinessAccounts('tok', { fetchImpl: mockFetch(200, { data: [
    { id: 'p1', name: 'Página sin IG' },
    { id: 'p2', name: 'Karen Studio', instagram_business_account: { id: '178', username: 'karen.i.silva' } }
  ] }) });
  assert.deepEqual(accs, [{ pageId: 'p2', pageName: 'Karen Studio', igBusinessId: '178', igUsername: 'karen.i.silva' }]);
});

test('exchangeLongLivedUserToken calcula el vencimiento', async () => {
  const r = await exchangeLongLivedUserToken({ appId: '1', appSecret: 's', token: 't' }, { fetchImpl: mockFetch(200, { access_token: 'LL', expires_in: 5184000 }) });
  assert.equal(r.token, 'LL');
  assert.ok(Date.parse(r.expiresAt) > Date.now() + 50 * 86400_000);
});

test('facebookOAuthUrl pide los permisos de Business Discovery', () => {
  const u = new URL(facebookOAuthUrl({ appId: '123', redirectUri: 'http://127.0.0.1:5680/api/agency/meta-discovery/callback', state: 's' }));
  assert.equal(u.searchParams.get('client_id'), '123');
  assert.match(u.searchParams.get('scope'), /instagram_basic/);
  assert.match(u.searchParams.get('scope'), /pages_read_engagement/);
});

test('discoveryConfig: null si falta token o venció', () => {
  assert.equal(discoveryConfig({ settings: {} }), null);
  assert.equal(discoveryConfig({ settings: { metaDiscovery: { token: 't', igBusinessId: '1', expiresAt: '2000-01-01T00:00:00Z' } } }), null);
  assert.ok(discoveryConfig({ settings: { metaDiscovery: { token: 't', igBusinessId: '1' } } }));
  assert.equal(mapDiscovery({ username: 'a', followers_count: 0 }).engagementRate, null);
});
