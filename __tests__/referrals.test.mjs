import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  referralCodeFor, normalizeReferralCode, findReferrer, referredByFor, referralNotification, referralSummary, mountReferralRoutes
} from '../karen-agency-vercel/api/_shared/referrals.mjs';

const clients = [
  { id: 'cli_a', businessName: 'Peluquería Sol', email: 'sol@example.com', token: 'tok_a' },
  { id: 'cli_b', businessName: 'Café Luna', email: 'luna@example.com', token: 'tok_b', referredBy: { clientId: 'cli_a', code: '', at: '2026-12-01T00:00:00Z' }, billing: { lastPaymentAt: '2026-12-02' } },
  { id: 'cli_c', businessName: 'Taller Río', token: 'tok_c', referredBy: { clientId: 'cli_a', at: '2026-12-10T00:00:00Z' } }
];

test('el código es fijo, empieza con KS y tiene 8 caracteres', () => {
  const c = referralCodeFor('cli_a');
  assert.match(c, /^KS[0-9A-Z]{6}$/);
  assert.equal(referralCodeFor('cli_a'), c);
  assert.notEqual(referralCodeFor('cli_b'), c);
  assert.equal(referralCodeFor(''), '');
});

test('normaliza lo que llega de la URL', () => {
  assert.equal(normalizeReferralCode(' ks-ab12 <script> '), 'KSAB12SCRIPT');
  assert.equal(normalizeReferralCode(null), '');
});

test('encuentra al dueño del código y no deja referirse a uno mismo', () => {
  const code = referralCodeFor('cli_a').toLowerCase();
  assert.equal(findReferrer(clients, code)?.id, 'cli_a');
  assert.equal(findReferrer(clients, code, { exceptEmail: 'SOL@example.com' }), null);
  assert.equal(findReferrer(clients, 'KSNOEXIS'), null);
  assert.equal(findReferrer(clients, 'otro'), null);
});

test('referredByFor arma el dato del cliente nuevo y el aviso al admin', () => {
  const now = new Date('2026-12-30T10:00:00Z');
  const r = referredByFor(clients, referralCodeFor('cli_a'), { now });
  assert.deepEqual(r, { code: referralCodeFor('cli_a'), clientId: 'cli_a', businessName: 'Peluquería Sol', at: now.toISOString() });
  assert.equal(referredByFor(clients, ''), null);
  const n = referralNotification({ id: 'cli_new', businessName: 'Nuevo', referredBy: r });
  assert.equal(n.type, 'referral');
  assert.match(n.message, /Nuevo llegó referido por Peluquería Sol/);
  assert.equal(referralNotification({ id: 'x' }), null);
});

test('referralSummary muestra a quiénes trajo y si ya pagan, sin emails', () => {
  const s = referralSummary(clients, clients[0]);
  assert.equal(s.code, referralCodeFor('cli_a'));
  assert.deepEqual(s.referred, [
    { businessName: 'Café Luna', since: '2026-12-01', paying: true },
    { businessName: 'Taller Río', since: '2026-12-10', paying: false }
  ]);
  assert.ok(!JSON.stringify(s).includes('@'));
});

test('la ruta GET /api/agency/client/referral pide token y responde el resumen', async () => {
  const routes = {};
  mountReferralRoutes({ get: (p, h) => { routes[p] = h; } }, { readDB: async () => ({ clients }), tokenFromReq: req => req.token });
  const call = async token => {
    const out = {};
    const res = { status(c) { out.status = c; return res; }, json(b) { out.body = b; return res; } };
    await routes['/api/agency/client/referral']({ token }, res);
    return out;
  };
  assert.equal((await call('')).status, 401);
  const ok = await call('tok_a');
  assert.equal(ok.body.success, true);
  assert.equal(ok.body.referred.length, 2);
});

test('mismo dominio de email propio: se marca y el admin recibe el aviso', () => {
  const list = [{ id: 'cli_x', businessName: 'Estudio X', email: 'ana@estudiox.com' }, { id: 'cli_g', businessName: 'G', email: 'g@gmail.com' }];
  const r = referredByFor(list, referralCodeFor('cli_x'), { exceptEmail: 'otra@estudiox.com' });
  assert.equal(r.sameDomain, true);
  assert.match(referralNotification({ id: 'n', businessName: 'N', referredBy: r }).message, /mismo dominio/);
  assert.equal(referredByFor(list, referralCodeFor('cli_g'), { exceptEmail: 'otro@gmail.com' }).sameDomain, undefined);
});
