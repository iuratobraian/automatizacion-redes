import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.KS_FOLLOW_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-follow-'));
const E = await import('../ig-follow-engine.mjs');

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
// Un día a las 12:00 hora local (dentro del horario activo 9-23)
const noon = (() => { const d = new Date(2026, 11, 20, 12, 0, 0); return d.getTime(); })();
const fresh = (now = noon - 30 * DAY) => E.defaultState('mi_cuenta', now); // cuenta "vieja": sin calentamiento

test('nunca más de 5 del mismo tipo cada 15 minutos', () => {
  const s = fresh();
  for (let i = 0; i < 5; i++) E.recordAction(s, { type: 'unfollow', username: `u${i}`, now: noon - (10 - i) * MIN });
  const r = E.canAct(s, 'unfollow', noon);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'tope_ventana');
  assert.equal(r.until, noon - 10 * MIN + 15 * MIN);
  assert.equal(E.canAct(s, 'unfollow', noon + 6 * MIN).ok, true);
  // El otro tipo no se frena por esa ventana
  assert.equal(E.canAct(s, 'follow', noon).ok, true);
});

test('la config no puede pasar los topes duros ni acelerar la ventana', () => {
  const s = fresh();
  E.updateConfig(s, { followPerDay: 500, unfollowPerDay: 999, burstMax: 50, burstWindowMin: 1, graceDays: 0 });
  assert.equal(s.config.followPerDay, E.HARD_LIMITS.followPerDay);
  assert.equal(s.config.unfollowPerDay, E.HARD_LIMITS.unfollowPerDay);
  assert.equal(s.config.burstMax, 5);
  assert.equal(s.config.burstWindowMin, 15);
  assert.equal(s.config.graceDays, 3);
});

test('calentamiento: una cuenta nueva arranca con 10 por día', () => {
  const s = E.defaultState('nueva', noon);
  assert.equal(E.effectiveLimits(s, noon).followPerDay, 10);
  assert.equal(E.effectiveLimits(s, noon + 2 * DAY).followPerDay, 20);
  assert.equal(E.effectiveLimits(s, noon + 30 * DAY).followPerDay, 25);
});

test('tope diario y horario activo', () => {
  const s = fresh();
  for (let i = 0; i < 25; i++) E.recordAction(s, { type: 'follow', username: `f${i}`, now: noon - 20 * HOUR + i * 30 * MIN });
  assert.equal(E.canAct(s, 'follow', noon).reason, 'tope_dia');
  const night = new Date(2026, 11, 20, 3, 0, 0).getTime();
  assert.equal(E.canAct(fresh(), 'follow', night).reason, 'fuera_de_horario');
});

test('aviso de Instagram: pausa de 48 h, y 7 días si se repite', () => {
  const s = fresh();
  assert.equal(E.applyBlock(s, 'Inténtalo de nuevo más tarde', noon), noon + 48 * HOUR);
  assert.equal(E.canAct(s, 'follow', noon + HOUR).reason, 'cooldown');
  assert.equal(E.applyBlock(s, 'Action Blocked', noon + 3 * DAY), noon + 3 * DAY + 7 * DAY);
  assert.ok(E.isBlockText('Restringimos ciertas actividades para proteger nuestra comunidad'));
  assert.ok(E.isBlockText('Try Again Later'));
  assert.ok(!E.isBlockText('Seguir'));
});

test('pausas y tandas dentro de rango', () => {
  for (let i = 0; i < 500; i++) {
    const p = E.pickPauseMs();
    assert.ok(p >= 45_000 && p <= 480_000, `pausa ${p}`);
    const n = E.pickSessionSize();
    assert.ok(n >= 5 && n <= 10);
  }
});

test('lectura completa: arma "No te siguen", respeta protegidos, verificados y el plazo de gracia', () => {
  const s = fresh();
  E.recordAction(s, { type: 'follow', username: 'reciente', now: noon - 2 * DAY });
  E.recordAction(s, { type: 'follow', username: 'viejo', now: noon - 10 * DAY });
  E.recordAction(s, { type: 'follow', username: 'devolvio', now: noon - 10 * DAY });
  E.protectUser(s, 'amiga');
  const r = E.applyScan(s, {
    followers: [{ username: 'devolvio' }, { username: 'mutuo' }],
    following: ['reciente', 'viejo', 'devolvio', 'mutuo', 'amiga', 'random', { username: 'marca', verified: true }].map(u => typeof u === 'string' ? { username: u } : u),
    complete: true,
    now: noon
  });
  assert.equal(r.complete, true);
  assert.equal(r.newBacks, 1);
  assert.ok(s.followed.devolvio.followedBack);
  assert.deepEqual(s.nonFollowers.map(n => n.username).sort(), ['amiga', 'marca', 'random', 'reciente', 'viejo']);
  assert.deepEqual(s.unfollowQueue.map(q => q.username).sort(), ['random', 'viejo']);
  // Nada se ejecuta antes de 24 h en la lista
  assert.equal(E.readyUnfollows(s, noon + HOUR).length, 0);
  assert.equal(E.readyUnfollows(s, noon + DAY).length, 2);
});

test('lectura incompleta: no toca "No te siguen" pero sí marca follow-backs', () => {
  const s = fresh();
  E.recordAction(s, { type: 'follow', username: 'x', now: noon - DAY });
  s.nonFollowers = [{ username: 'z' }];
  const r = E.applyScan(s, { followers: [{ username: 'x' }], following: [], complete: false, now: noon });
  assert.equal(r.complete, false);
  assert.deepEqual(s.nonFollowers, [{ username: 'z' }]);
  assert.ok(s.followed.x.followedBack);
});

test('los que siguió el bot y no devolvieron en N días van a la lista; los que devolvieron no', () => {
  const s = fresh();
  E.recordAction(s, { type: 'follow', username: 'a', now: noon - 8 * DAY });
  E.recordAction(s, { type: 'follow', username: 'b', now: noon - 8 * DAY });
  s.followed.b.followedBack = true;
  assert.equal(E.queueExpiredBotFollows(s, noon), 1);
  assert.equal(s.unfollowQueue[0].username, 'a');
});

test('proteger saca de la lista y no se puede volver a encolar', () => {
  const s = fresh();
  E.queueUnfollow(s, '@Alguien', true, noon);
  assert.equal(s.unfollowQueue.length, 1);
  E.protectUser(s, 'alguien');
  assert.equal(s.unfollowQueue.length, 0);
  assert.equal(E.queueUnfollow(s, 'alguien', true, noon), false);
});

test('candidatos: sin repetir, sin vos y sin los que ya seguís', () => {
  const s = fresh();
  s.snapshot.following = ['ya'];
  assert.equal(E.addCandidates(s, ['nuevo', 'NUEVO', 'mi_cuenta', 'ya', 'bad name!'], '@semilla', noon), 1);
  assert.equal(s.candidates[0].username, 'nuevo');
});

test('evaluar candidato: personas reales que suelen seguir', () => {
  const base = { edge_followed_by: { count: 400 }, edge_follow: { count: 380 }, edge_owner_to_timeline_media: { count: 20 }, profile_pic_url: 'https://x/real.jpg' };
  assert.equal(E.evaluateCandidate(base).ok, true);
  assert.equal(E.evaluateCandidate({ ...base, is_verified: true }).reason, 'verificada');
  assert.equal(E.evaluateCandidate({ ...base, edge_follow: { count: 20 } }).reason, 'sigue_a_pocos');
  assert.equal(E.evaluateCandidate({ ...base, edge_followed_by: { count: 90000 } }).reason, 'cuenta_grande');
  assert.equal(E.evaluateCandidate({ ...base, follows_viewer: true }).reason, 'ya_te_sigue');
});

test('guarda y lee el estado; rechaza nombres de cuenta raros', () => {
  const s = fresh();
  E.updateConfig(s, { seeds: '@uno, dos tres ../x' });
  E.saveState(s);
  const back = E.loadState('mi_cuenta');
  assert.deepEqual(back.config.seeds, ['uno', 'dos', 'tres']);
  assert.throws(() => E.loadState('../../etc'));
});

test('estado dañado: se frena en vez de arrancar de cero (no pierde protegidos)', () => {
  fs.writeFileSync(path.join(process.env.KS_FOLLOW_DIR, 'rota.json'), '{"protected":["amiga"');
  assert.throws(() => E.loadState('rota'), /dañado/);
});

test('withState: un cambio del panel no se pierde con lo que guarda el bot después', () => {
  E.saveState(E.defaultState('compartida'));
  E.withState('compartida', s => E.protectUser(s, 'amiga'));          // panel
  E.withState('compartida', s => E.recordAction(s, { type: 'follow', username: 'x' })); // bot
  const s = E.loadState('compartida');
  assert.deepEqual(s.protected, ['amiga']);
  assert.ok(s.followed.x);
});
