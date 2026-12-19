import test from 'node:test';
import assert from 'node:assert/strict';
import { nextSlots, dayStatus, dayKey, monthlyQuota } from '../publishing-regimes.mjs';
import { applyPostTombstones, recordPostTombstone, mergeDeletedPostIds } from '../karen-agency-vercel/api/_shared/post-tombstones.mjs';

const JAN1 = Date.parse('2027-01-01T08:00:00-03:00');

function fill(client, kind, n, now = JAN1) {
  for (let i = 0; i < n; i++) {
    const [s] = nextSlots(client, kind, 1, { now });
    if (!s) break;
    client.posts.push({ id: `${kind}${i}`, type: kind, status: 'scheduled', scheduledAt: s });
  }
}
const perMonth = (client, kind, month) => client.posts.filter(p => p.type === kind && dayKey(p.scheduledAt).startsWith(month)).length;

test('monthlyQuota: lee el plan contratado; sin dato o 0 → null (usa el régimen)', () => {
  assert.deepEqual(monthlyQuota({ plan: { postsPerMonth: 20, reelsPerMonth: '8', storiesPerDay: 2 } }), { feed: 20, reel: 8, storyPerDay: 2 });
  assert.deepEqual(monthlyQuota({}), { feed: null, reel: null, storyPerDay: null });
  assert.equal(monthlyQuota({ plan: { postsPerMonth: 0 } }).feed, null);
});

test('cupo: 20 feed y 8 reels por mes nunca se pasan; lo que sobra va al mes siguiente', () => {
  const c = { plan: { postsPerMonth: 20, reelsPerMonth: 8 }, posts: [] };
  fill(c, 'reel', 12);
  fill(c, 'feed', 25);
  assert.equal(perMonth(c, 'feed', '2027-01'), 20);
  assert.equal(perMonth(c, 'reel', '2027-01'), 8);
  assert.equal(perMonth(c, 'feed', '2027-02'), 5);
  assert.equal(perMonth(c, 'reel', '2027-02'), 4);
});

test('cupo: nunca más de 1 feed por día con 20/mes y feed+reel del día respetan el tope', () => {
  const c = { plan: { postsPerMonth: 20, reelsPerMonth: 8 }, posts: [] };
  fill(c, 'reel', 8);
  fill(c, 'feed', 20);
  const byDay = {};
  for (const p of c.posts) (byDay[dayKey(p.scheduledAt)] ||= []).push(p);
  for (const list of Object.values(byDay)) {
    assert.ok(list.filter(p => p.type === 'feed').length <= 1);
    assert.ok(list.length <= 2);
    // misma jornada: separados al menos 1 h 30
    const t = list.map(p => Date.parse(p.scheduledAt)).sort();
    for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] >= 90 * 60_000);
  }
  // repartido: no hay 4 días seguidos sin feed
  const feedDays = Object.keys(byDay).filter(d => byDay[d].some(p => p.type === 'feed')).sort();
  for (let i = 1; i < feedDays.length; i++) {
    const gap = (Date.parse(feedDays[i]) - Date.parse(feedDays[i - 1])) / 86_400_000;
    assert.ok(gap <= 3, `hueco de ${gap} días entre ${feedDays[i - 1]} y ${feedDays[i]}`);
  }
});

test('cupo: si el cliente arranca a mitad de mes, solo se programa la parte proporcional', () => {
  const c = { plan: { postsPerMonth: 20 }, posts: [] };
  const mid = Date.parse('2027-01-19T08:00:00-03:00');
  const slots = nextSlots(c, 'feed', 40, { now: mid, maxDays: 13 });
  assert.equal(slots.length, Math.ceil(20 * 13 / 31));
});

test('cupo: los publicados del mes cuentan; si ya se cumplió, pasa al mes siguiente', () => {
  const c = { plan: { postsPerMonth: 4 }, posts: [] };
  for (let i = 0; i < 4; i++) c.posts.push({ id: `p${i}`, type: 'feed', status: 'published', publishedAt: `2027-01-0${i + 2}T15:00:00Z` });
  const now = Date.parse('2027-01-10T08:00:00-03:00');
  const [s] = nextSlots(c, 'feed', 1, { now });
  assert.ok(dayKey(s) >= '2027-02-01');
});

test('cupo: prefiere días de semana a sábados', () => {
  const c = { plan: { postsPerMonth: 8 }, posts: [] };
  fill(c, 'feed', 8);
  const saturdays = c.posts.filter(p => new Date(`${dayKey(p.scheduledAt)}T12:00:00Z`).getUTCDay() === 6).length;
  assert.ok(saturdays <= 1);
});

test('historias: tantas por día como dice el plan', () => {
  const c = { plan: { storiesPerDay: 2 }, posts: [] };
  const slots = nextSlots(c, 'story', 6, { now: JAN1 });
  const days = new Set(slots.map(s => dayKey(s)));
  assert.equal(slots.length, 6);
  assert.equal(days.size, 3);
});

test('dayStatus: con cupo, la meta del día es lo que le toca en el reparto', () => {
  const c = { plan: { postsPerMonth: 20, reelsPerMonth: 8, storiesPerDay: 2 }, posts: [] };
  fill(c, 'feed', 20);
  const st = dayStatus(c, dayKey(c.posts[0].scheduledAt), { now: JAN1 });
  assert.equal(st.target.feed, 1);
  assert.equal(st.missing.feed, 0);
  assert.equal(st.target.story, 2);
});

test('tumbas: un post borrado no vuelve aunque la copia que llega lo traiga', () => {
  const saved = { id: 'c1', posts: [], deletedPostIds: ['post_a'] };
  const incoming = { id: 'c1', posts: [{ id: 'post_a' }, { id: 'post_b' }], deletedPostIds: [] };
  applyPostTombstones(incoming, saved);
  assert.deepEqual(incoming.posts.map(p => p.id), ['post_b']);
  assert.ok(incoming.deletedPostIds.includes('post_a'));
});

test('tumbas: se anotan id, id de Instagram y link sin barra final', () => {
  const c = { posts: [] };
  recordPostTombstone(c, { id: 'p1', igMediaId: '999', igPostUrl: 'https://instagram.com/p/X/' });
  assert.deepEqual(c.deletedPostIds, ['p1', '999', 'https://instagram.com/p/X']);
  recordPostTombstone(c, 'p2');
  assert.ok(c.deletedPostIds.includes('p2'));
  const imported = { posts: [{ id: 'ig_1', igPostUrl: 'https://instagram.com/p/X/' }] };
  applyPostTombstones(imported, c);
  assert.equal(imported.posts.length, 0);
});

test('tumbas: sin repetidos y con tope', () => {
  const many = Array.from({ length: 700 }, (_, i) => `p${i}`);
  const out = mergeDeletedPostIds(many, ['p1', 'p699']);
  assert.equal(out.length, 500);
  assert.equal(new Set(out).size, out.length);
  assert.equal(out.at(-1), 'p699');
});

test('cupo: con dos meses llenos igual devuelve un horario (no cae al respaldo de 15 minutos)', () => {
  const c = { plan: { reelsPerMonth: 2 }, posts: [] };
  fill(c, 'reel', 4);
  const [s] = nextSlots(c, 'reel', 1, { now: JAN1 });
  assert.ok(s && dayKey(s) >= '2027-03-01');
});
