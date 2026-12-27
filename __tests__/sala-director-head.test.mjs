import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import {
  TEAM_ROSTER,
  createSalaTrabajoService,
  buildQuotaMeters,
  collectAgencyDailyStats,
  readFreeLlmQuotaSummary
} from '../sala-trabajo.mjs';

const require = createRequire(import.meta.url);
const DirectorHead = require('../fabrica de reels/director-head.js');

test('DirectorHead devuelve estado claro y coordina aprendizaje desde un solo punto', async () => {
  const prev = {
    NarrativeDirector: globalThis.NarrativeDirector,
    DirectorBrain: globalThis.DirectorBrain,
    ReelBrain: globalThis.ReelBrain,
    DirectorMind: globalThis.DirectorMind,
    ReelDirector: globalThis.ReelDirector
  };
  let rewardCall = null;
  let evalCall = null;
  let critiqueCall = null;
  let prepareCall = null;
  try {
    globalThis.NarrativeDirector = {};
    globalThis.DirectorBrain = {
      reelKey: (row, i) => `k_${row.id || i}`,
      reward: (k, r, opts) => { rewardCall = { k, r, opts }; }
    };
    globalThis.ReelBrain = {
      learnFromEvaluation: (feat, s10) => { evalCall = { feat, s10 }; }
    };
    globalThis.DirectorMind = {
      ensureBase: () => {},
      critique: (row, k) => { critiqueCall = { rowId: row.id, k }; return { thoughts: ['ok'] }; },
      snapshot: () => ({ snap: true })
    };
    globalThis.ReelDirector = {
      isOn: () => true,
      prepare: async (i, opts) => { prepareCall = { i, opts }; return { ok: true }; }
    };

    const st = DirectorHead.status();
    assert.equal(st.head, 'DirectorHead');
    assert.ok(st.readyCount >= 4);

    const p = await DirectorHead.prepare(2, { viaDirector: true, directorOpts: { log: () => {} } });
    assert.equal(p.ok, true);
    assert.equal(prepareCall.i, 2);

    const row = { id: 'r1', hook: 'Gancho real', cfg: { director: true } };
    const learned = DirectorHead.learnOutcome(row, 2, { ok: true, qcScore: 88, viaDirector: true });
    assert.equal(learned.ok, true);
    assert.equal(learned.rewarded, true);
    assert.equal(learned.learnedFeatures, true);
    assert.equal(learned.critiqued, true);
    assert.equal(rewardCall.k, 'k_r1');
    assert.equal(rewardCall.r, 0.88);
    assert.equal(evalCall.s10, 8.8);
    assert.equal(critiqueCall.k, 'k_r1');
    assert.deepEqual(row.directorPlan, undefined);
    assert.deepEqual(row.__dirSnapshot, { snap: true });
  } finally {
    Object.assign(globalThis, prev);
  }
});

test('TEAM_ROSTER tiene 2 jefes + 13 especialistas con retratos existentes en public', () => {
  const bosses = TEAM_ROSTER.filter(m => m.tier === 'boss');
  const specialists = TEAM_ROSTER.filter(m => m.tier === 'specialist');
  assert.equal(bosses.length, 2);
  assert.equal(specialists.length, 13);
  for (const m of TEAM_ROSTER) {
    const file = path.join('karen-agency-vercel', 'public', m.photo.replace(/^\//, ''));
    assert.ok(fs.existsSync(file), `Falta foto para ${m.name}: ${file}`);
  }
});

test('Sala de Trabajo genera reportes reales, cupos, revisión diaria y gestiona ideas', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sala-test-'));
  const historyPath = path.join(dir, 'sala-history.json');
  try {
    const service = createSalaTrabajoService({
      historyPath,
      freeLlmDbPath: path.join(dir, 'no-db.sqlite'),
      callLlmFn: async () => null
    });

    const now = new Date('2026-12-27T14:00:00Z'); // 11:00 AR
    const db = {
      settings: { contentQueue: { enabled: true, autoPublish: false }, metaRound: { enabled: false } },
      clients: [
        {
          id: 'c1',
          businessName: 'Demo',
          posts: [
            { id: 'p1', type: 'reel', status: 'pending_approval', createdAt: '2026-12-27T12:00:00Z', quality: { score: 86 } }
          ],
          uploads: [
            { id: 'u1', createdAt: '2026-12-27T12:00:00Z' }
          ]
        }
      ]
    };
    const queueItems = [
      { id: 'q1', status: 'done', finishedAt: '2026-12-27T13:00:00Z' },
      { id: 'q2', status: 'failed' }
    ];

    assert.equal(service.shouldRunAutoDailyReview(now), true);
    const snap = await service.getSnapshot({ db, queueItems, now });
    assert.equal(snap.members.length, 13);
    assert.equal(snap.bosses.length, 2);
    assert.equal(snap.stats.activeClients, 1);
    assert.equal(snap.stats.queueDoneToday, 1);
    assert.equal(snap.stats.queueFailed, 1);
    assert.equal(snap.stats.avgQuality, 86);
    assert.ok(snap.programmerIdeas.some(i => i.id === 'idea-autopublish'));

    const rev = await service.runBossReview({ bossId: 'gemini-boss', db, queueItems, now, origin: 'auto_daily' });
    assert.equal(rev.bossId, 'gemini-boss');
    assert.ok(rev.score >= 40 && rev.score <= 100);
    assert.equal(service.shouldRunAutoDailyReview(now), false, 'No repite la revisión automática el mismo día');

    service.updateIdeaStatus('idea-autopublish', 'aplicada');
    const snap2 = await service.getSnapshot({ db, queueItems, now });
    const idea = snap2.programmerIdeas.find(i => i.id === 'idea-autopublish');
    assert.equal(idea.status, 'aplicada');
    assert.ok(snap2.todayReview);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('readFreeLlmQuotaSummary lee resumen real sin exponer claves ni secretos', async () => {
  const summary = await readFreeLlmQuotaSummary();
  const raw = JSON.stringify(summary);
  assert.doesNotMatch(raw, /encrypted_key|auth_tag|unified_api_key/i);
  assert.equal(typeof summary.available, 'boolean');
  if (summary.available) {
    assert.ok(summary.totalKeys > 0);
  }
});

test('DirectorHead.selfCorrect: varía transiciones repetidas y limpia «Mostrando cómo…» sin tocar lo demás', async () => {
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  const head = req('../fabrica de reels/director-head.js');
  const row = {
    clips: [{ transition: 'none', avatar: true }, { transition: 'whip-pan' }, { transition: 'whip-pan' }, { transition: 'slide-up' }],
    directorPlan: { beats: [{ kind: 'broll', text: 'Mostrando cómo se carga el turno' }, { kind: 'broll', text: 'Sin cambios' }] },
    cfg: { templateSegments: [{ id: 'between-0', hook: 'explicando como pedir reseñas' }] }
  };
  const fixes = head.selfCorrect(row, 0);
  assert.equal(fixes.length, 2);
  assert.notEqual(row.clips[2].transition, 'whip-pan');
  assert.notEqual(row.clips[2].transition, 'slide-up');
  assert.equal(row.directorPlan.beats[0].text, 'Se carga el turno');
  assert.equal(row.directorPlan.beats[1].text, 'Sin cambios');
  assert.equal(row.cfg.templateSegments[0].hook, 'Pedir reseñas');
});
