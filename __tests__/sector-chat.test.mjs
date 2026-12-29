import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  SECTOR_MANAGERS,
  getSectorManager,
  handleSectorChatRequest
} from '../routes/team-chat-routes.mjs';

function makeTmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ks-sector-chat-'));
}

test('cada sector del panel tiene su encargado con nombre, rol y foto', () => {
  const required = [
    'inicio', 'clientes', 'todo', 'contenido', 'calendario', 'publicados',
    'avatar', 'miclon', 'dibujos', 'virales', 'mensajes', 'whatsapp',
    'estadisticas', 'prospectos', 'bots', 'sala', 'publicidad', 'agencia', 'ajustes', 'tienda'
  ];
  for (const s of required) {
    assert.ok(SECTOR_MANAGERS[s], `Falta encargado para sector ${s}`);
    const mgr = getSectorManager(s);
    assert.ok(mgr.name);
    assert.ok(mgr.role);
    assert.ok(mgr.agentId);
  }
  assert.equal(getSectorManager('calendario').name, 'Sofía Mendoza');
  assert.equal(getSectorManager('mensajes').name, 'Julieta Morales');
  assert.equal(getSectorManager('whatsapp').name, 'Julieta Morales');
  assert.equal(getSectorManager('virales').name, 'Martín Pereyra');
  assert.equal(getSectorManager('prospectos').name, 'Nicolás Vega');
  assert.equal(getSectorManager('publicidad').name, 'Mateo Álvarez');
});

test('el encargado de Calendario ordena el calendario real desde el chat', async () => {
  const dir = makeTmpDir();
  const chatPath = path.join(dir, 'chat.json');
  let saved = 0;
  const db = {
    clients: [{
      id: 'c1',
      igHandle: 'testcuenta',
      businessName: 'Test Cuenta',
      regime: 'agresivo',
      plan: { postsPerMonth: 30, reelsPerMonth: 30, storiesPerDay: 4 },
      posts: [
        { id: 'r1', type: 'reel', status: 'scheduled', scheduledAt: '2026-12-30T15:00:00.000Z', title: 'Reel 1' },
        { id: 'r2', type: 'reel', status: 'scheduled', scheduledAt: '2026-12-30T15:00:00.000Z', title: 'Reel 2' }
      ]
    }]
  };

  const out = await handleSectorChatRequest({
    sector: 'calendario',
    clientId: 'c1',
    text: 'Ordená el calendario por favor',
    db,
    saveDbFn: () => { saved++; },
    teamChatPath: chatPath
  });

  assert.equal(out.success, true);
  assert.equal(out.actionExecuted, 'optimize_calendar');
  assert.equal(out.refreshUi, true);
  assert.equal(saved, 1);
  assert.ok(out.reply.includes('testcuenta'));
  assert.notEqual(db.clients[0].posts[0].scheduledAt, db.clients[0].posts[1].scheduledAt);
});

test('el encargado de Contenido cambia el modo de producción y guarda reglas', async () => {
  const dir = makeTmpDir();
  const chatPath = path.join(dir, 'chat.json');
  const evoPath = path.join(dir, 'evo.json');
  let saved = 0;
  const db = {
    clients: [{
      id: 'c2',
      igHandle: 'marca2',
      autoContentConfig: { productionMode: 'client_as_is', autoDailyStories: false }
    }]
  };

  const modeRes = await handleSectorChatRequest({
    sector: 'contenido',
    clientId: 'c2',
    action: 'set_mode_factory_full',
    db,
    saveDbFn: () => { saved++; },
    teamChatPath: chatPath,
    evolutionPath: evoPath
  });
  assert.equal(modeRes.actionExecuted, 'set_mode_factory_full');
  assert.equal(modeRes.refreshUi, true);
  assert.equal(db.clients[0].autoContentConfig.productionMode, 'factory_full');
  assert.equal(saved, 1);

  const toggleRes = await handleSectorChatRequest({
    sector: 'calendario',
    clientId: 'c2',
    text: 'Activá las historias automáticas',
    db,
    saveDbFn: () => { saved++; },
    teamChatPath: chatPath,
    evolutionPath: evoPath
  });
  assert.equal(toggleRes.actionExecuted, 'toggle_stories');
  assert.equal(db.clients[0].autoContentConfig.autoDailyStories, true);

  const ruleRes = await handleSectorChatRequest({
    sector: 'mensajes',
    clientId: 'c2',
    text: 'Regla: siempre saludar con el nombre y tono cálido',
    db,
    saveDbFn: () => { saved++; },
    teamChatPath: chatPath,
    evolutionPath: evoPath
  });
  assert.equal(ruleRes.actionExecuted, 'save_rule');
  assert.ok(ruleRes.reply.includes('memoria'));
});
