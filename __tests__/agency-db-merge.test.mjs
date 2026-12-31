import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeAgencyDbChanges, mergeListById } from '../agency-manager.mjs';

const clone = value => structuredClone(value);

test('guardado sin pisar: un prospecto marcado "contactado" durante la ronda de DMs no vuelve atrás', () => {
  const base = {
    agencyProspects: [{ id: 'p1', status: 'approved' }],
    notifications: [{ id: 'n0', title: 'vieja' }],
    clients: [{ id: 'c1', dms: [{ id: 'd1', status: 'unread' }], metrics: { dmsReceived: 5 }, igConnected: false }]
  };
  const working = clone(base);
  // La ronda (proceso aparte) agrega un DM, cambia el estado de otro, suma al contador y avisa al admin.
  working.clients[0].dms.unshift({ id: 'd2', status: 'queued_reply' });
  working.clients[0].dms[1].status = 'ai_drafted';
  working.clients[0].metrics.dmsReceived = 6;
  working.clients[0].igConnected = true;
  working.notifications.unshift({ id: 'n1', title: 'Nuevo DM' });
  // Mientras tanto el puente marcó el prospecto, el panel cambió el plan y llegó otro DM por otra vía.
  const fresh = clone(base);
  fresh.agencyProspects[0].status = 'contacted';
  fresh.clients[0].plan = 'pro';
  fresh.clients[0].dms.unshift({ id: 'd9', status: 'unread' });
  fresh.clients[0].metrics.dmsReceived = 7;

  const out = mergeAgencyDbChanges(base, working, fresh);
  assert.equal(out.agencyProspects[0].status, 'contacted');
  assert.equal(out.clients[0].plan, 'pro');
  assert.deepEqual(out.clients[0].dms.map(d => d.id), ['d2', 'd9', 'd1']);
  assert.equal(out.clients[0].dms.find(d => d.id === 'd1').status, 'ai_drafted');
  assert.equal(out.clients[0].metrics.dmsReceived, 8, 'se suma lo que contó la ronda sobre lo actual');
  assert.equal(out.clients[0].igConnected, true);
  assert.deepEqual(out.notifications.map(n => n.id), ['n1', 'n0']);
});

test('guardado sin pisar: un cliente que la ronda no tocó queda exactamente como está ahora', () => {
  const base = { clients: [{ id: 'a', posts: [{ id: 'p', status: 'scheduled' }] }, { id: 'b', comments: [] }] };
  const working = clone(base);
  working.clients[1].comments.unshift({ id: 'k1', status: 'pending' });
  const fresh = clone(base);
  fresh.clients[0].posts[0].status = 'published';
  const out = mergeAgencyDbChanges(base, working, fresh);
  assert.equal(out.clients[0].posts[0].status, 'published', 'una publicación ya hecha no vuelve a programada');
  assert.equal(out.clients[1].comments.length, 1);
});

test('mergeListById: lo agregado va al final en listas que crecen con push', () => {
  const base = [{ id: 1 }];
  const working = [{ id: 1 }, { id: 2 }];
  const fresh = [{ id: 1 }, { id: 3 }];
  assert.deepEqual(mergeListById(base, working, fresh).map(i => i.id), [1, 3, 2]);
});

test('guardado sin pisar: una métrica nueva se suma a la que otro proceso ya creó', () => {
  const base = { clients: [{ id: 'c1', metrics: {} }] };
  const working = clone(base);
  working.clients[0].metrics.commentsReplied = 2;
  const fresh = clone(base);
  fresh.clients[0].metrics.commentsReplied = 3;
  const out = mergeAgencyDbChanges(base, working, fresh);
  assert.equal(out.clients[0].metrics.commentsReplied, 5);
  // Si nadie más la tocó, queda lo de este proceso
  assert.equal(mergeAgencyDbChanges(base, working, clone(base)).clients[0].metrics.commentsReplied, 2);
});

test('guardado sin pisar: dos procesos que agregan looks a avatarConfig no se borran entre sí', () => {
  const base = { clients: [{ id: 'c1', avatarConfig: { looks: [{ id: 'l0' }], usedHooks: ['a'], currentLookId: 'l0' } }] };
  const working = clone(base);
  working.clients[0].avatarConfig.looks.push({ id: 'l1' });
  working.clients[0].avatarConfig.currentLookId = 'l1';
  const fresh = clone(base);
  fresh.clients[0].avatarConfig.looks.push({ id: 'l2' });
  fresh.clients[0].avatarConfig.usedHooks.push('b');
  const out = mergeAgencyDbChanges(base, working, fresh);
  assert.deepEqual(out.clients[0].avatarConfig.looks.map(l => l.id).sort(), ['l0', 'l1', 'l2']);
  assert.deepEqual(out.clients[0].avatarConfig.usedHooks, ['a', 'b']);
  assert.equal(out.clients[0].avatarConfig.currentLookId, 'l1');
});
