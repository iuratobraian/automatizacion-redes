import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditClientCalendar,
  optimizeClientCalendar,
  optimizeAllClientsCalendars,
  detectPostTheme,
  dailyGrowthPlanFor
} from '../calendar-strategist.mjs';
import { nextSlots, dayKey } from '../karen-agency-vercel/api/_shared/publishing-regimes.mjs';
import { pickStoryBlockSlots } from '../story-director.mjs';

const NOW = new Date('2026-12-29T18:00:00-03:00');
const TODAY = '2026-12-29';

test('startTomorrow evita programar piezas nuevas para el mismo día', () => {
  const client = {
    id: 'c_tmr',
    regime: 'agresivo',
    plan: { postsPerMonth: 30, reelsPerMonth: 30, storiesPerDay: 8 },
    posts: []
  };
  const feedSlots = nextSlots(client, 'feed', 3, { now: NOW.getTime(), startTomorrow: true });
  const reelSlots = nextSlots(client, 'reel', 3, { now: NOW.getTime(), startTomorrow: true });
  const storySlots = nextSlots(client, 'story', 3, { now: NOW.getTime(), startTomorrow: true });
  const dirStorySlots = pickStoryBlockSlots(client, 3, { now: NOW.getTime(), startTomorrow: true });

  for (const iso of [...feedSlots, ...reelSlots, ...storySlots, ...dirStorySlots]) {
    assert.ok(dayKey(iso) > TODAY, `Se programó para hoy (${iso})`);
  }
});

test('optimizeClientCalendar elimina superposiciones, respeta topes y no programa para hoy', () => {
  const client = {
    id: 'c_mix',
    igHandle: 'testmarca',
    regime: 'agresivo',
    plan: { postsPerMonth: 60, reelsPerMonth: 30, storiesPerDay: 8 },
    posts: [
      { id: 'pub_1', type: 'story', status: 'published', scheduledAt: '2026-12-29T15:30:00.000Z', publishedAt: '2026-12-29T15:30:00.000Z', title: 'Historia ya publicada' },
      { id: 'disc_1', type: 'story', status: 'discarded', scheduledAt: '2026-12-29T15:30:00.000Z', title: 'Descartada' },
      { id: 'car_1', type: 'carousel', status: 'scheduled', scheduledAt: '2026-12-30T22:00:00.000Z', title: 'Error de stop loss en trading' },
      { id: 'car_2', type: 'carousel', status: 'scheduled', scheduledAt: '2026-12-30T22:00:00.000Z', title: 'Cómo cuidar tu capital y riesgo' },
      { id: 'feed_1', type: 'feed', status: 'pending_approval', scheduledAt: '2026-12-30T22:00:00.000Z', title: 'Métricas y reportes reales' },
      { id: 'reel_1', type: 'reel', status: 'scheduled', scheduledAt: '2026-12-30T22:00:00.000Z', title: 'Evitá el FOMO al operar' },
      { id: 'reel_2', type: 'reel', status: 'scheduled', scheduledAt: '2026-12-30T22:00:00.000Z', title: 'Ansiedad y emociones en el mercado' },
      { id: 'st_1', type: 'story', status: 'scheduled', scheduledAt: '2026-12-30T22:00:00.000Z', title: 'Frase 1' },
      { id: 'st_2', type: 'story', status: 'pending_approval', scheduledAt: '2026-12-30T22:05:00.000Z', title: 'Frase 2' },
      { id: 'st_3', type: 'story', status: 'scheduled', scheduledAt: null, title: 'Frase sin fecha' }
    ]
  };

  const before = auditClientCalendar(client, { now: NOW });
  assert.ok(before.fixableOverlaps.length > 0, 'Debe detectar choques antes de optimizar');
  assert.equal(before.unscheduledActive.length, 1, 'Debe detectar historia sin fecha');
  // Descartada no debe contarse
  assert.equal(before.totalVisible, 9);

  const report = optimizeClientCalendar(client, { now: NOW, apply: true });
  assert.equal(report.overlapsAfter, 0, `Quedaron superposiciones: ${JSON.stringify(report.auditAfter.overlaps)}`);
  assert.equal(report.overloadedDaysAfter, 0, `Quedaron días sobrecargados: ${JSON.stringify(report.auditAfter.overloadedDays)}`);
  assert.equal(report.auditAfter.unscheduledActive.length, 0);

  // Publicada intacta
  const pub = client.posts.find(p => p.id === 'pub_1');
  assert.equal(pub.scheduledAt, '2026-12-29T15:30:00.000Z');
  assert.equal(pub.status, 'published');

  // Descartada intacta
  const disc = client.posts.find(p => p.id === 'disc_1');
  assert.equal(disc.status, 'discarded');

  // pending_approval no debe haberse auto-aprobado
  assert.equal(client.posts.find(p => p.id === 'feed_1').status, 'pending_approval');
  assert.equal(client.posts.find(p => p.id === 'st_2').status, 'pending_approval');

  // Ninguna movible debe quedar en hoy
  for (const s of report.schedule) {
    assert.ok(dayKey(s.scheduledAt) > TODAY, `Se reprogramó ${s.postId} para hoy: ${s.scheduledAt}`);
  }
});

test('optimizeAllClientsCalendars ignora clientes archivados y optimiza solo los que lo necesitan', () => {
  const db = {
    clients: [
      { id: 'arch', archived: true, posts: [{ id: 'x', type: 'reel', status: 'scheduled', scheduledAt: null }] },
      {
        id: 'ok', regime: 'leve',
        posts: [{ id: 'p1', type: 'story', status: 'scheduled', scheduledAt: '2026-12-30T13:30:00.000Z' }]
      },
      {
        id: 'fix', regime: 'mediano',
        posts: [
          { id: 'r1', type: 'reel', status: 'scheduled', scheduledAt: '2026-12-30T22:30:00.000Z', title: 'Stop loss' },
          { id: 'r2', type: 'reel', status: 'scheduled', scheduledAt: '2026-12-30T22:30:00.000Z', title: 'Métricas' }
        ]
      }
    ]
  };
  const res = optimizeAllClientsCalendars(db, { now: NOW, apply: true, onlyIfNeeded: true });
  assert.equal(res.clientsChecked, 2);
  assert.equal(res.clientsChanged, 1);
  assert.equal(auditClientCalendar(db.clients[2], { now: NOW }).fixableOverlaps.length, 0);
});

test('detectPostTheme clasifica temas de marketing y trading', () => {
  assert.equal(detectPostTheme({ title: 'Cómo evitar el FOMO' }), 'fomo_emocion');
  assert.equal(detectPostTheme({ title: 'Lo barato sale caro al elegir' }), 'barato_precio');
});

test('tope diario saludable: incluso en plan agresivo 60/60/8 nunca supera 2 feed/reel, 4 historias ni 6 totales por día', () => {
  const posts = [];
  for (let i = 0; i < 10; i++) posts.push({ id: `f_${i}`, type: 'carousel', status: 'scheduled', scheduledAt: '2026-12-30T15:00:00.000Z', title: `Tema feed ${i}` });
  for (let i = 0; i < 10; i++) posts.push({ id: `r_${i}`, type: 'reel', status: 'scheduled', scheduledAt: '2026-12-30T15:00:00.000Z', title: `Tema reel ${i}` });
  for (let i = 0; i < 16; i++) posts.push({ id: `s_${i}`, type: 'story', status: 'scheduled', scheduledAt: '2026-12-30T15:00:00.000Z', title: `Historia ${i}` });
  const client = {
    id: 'c_heavy',
    igHandle: 'heavybrand',
    regime: 'agresivo',
    plan: { postsPerMonth: 60, reelsPerMonth: 60, storiesPerDay: 8 },
    posts
  };
  const report = optimizeClientCalendar(client, { now: NOW, apply: true });
  assert.equal(report.overlapsAfter, 0);
  assert.equal(report.overloadedDaysAfter, 0);
  for (const [d, info] of Object.entries(report.auditAfter.byDay)) {
    assert.ok(info.feed + info.reel <= 2, `${d} tiene ${info.feed + info.reel} feed/reel`);
    assert.ok(info.story <= 4, `${d} tiene ${info.story} historias`);
    assert.ok(info.total <= 6, `${d} tiene ${info.total} publicaciones totales`);
  }

  // Verificar también generadores directos con startTomorrow: true
  const moreStories = nextSlots(client, 'story', 8, { now: NOW.getTime(), startTomorrow: true });
  const dirStories = pickStoryBlockSlots(client, 8, { now: NOW.getTime(), startTomorrow: true });
  for (const arr of [moreStories, dirStories]) {
    const addedByDay = new Map();
    for (const iso of arr) {
      const d = dayKey(iso);
      addedByDay.set(d, (addedByDay.get(d) || 0) + 1);
    }
    for (const [d, added] of addedByDay) {
      const prev = report.auditAfter.byDay[d] || { feed: 0, reel: 0, story: 0, total: 0 };
      assert.ok(prev.story + added <= 4, `${d} superó 4 historias (${prev.story + added})`);
      assert.ok(prev.total + added <= 6, `${d} superó 6 totales (${prev.total + added})`);
    }
  }
});

test('dailyGrowthPlanFor rota horarios y cantidades entre días y prioriza bestHours confiables', () => {
  const baseClient = { id: 'c_rot', igHandle: 'rotativa', regime: 'agresivo', plan: { postsPerMonth: 60, reelsPerMonth: 60, storiesPerDay: 8 } };
  const d1 = dailyGrowthPlanFor('2026-12-30', baseClient);
  const d2 = dailyGrowthPlanFor('2026-12-31', baseClient);
  const d3 = dailyGrowthPlanFor('2027-01-01', baseClient);
  const d4 = dailyGrowthPlanFor('2027-01-02', baseClient);

  // Volumen alto = constancia (pedido del dueño): mismos horarios todos los días
  assert.equal(d1.storyHours.slice(0, 4).join(','), d2.storyHours.slice(0, 4).join(','));
  assert.equal(d2.reelHours[0], d3.reelHours[0]);
  // Horarios distribuidos también hacia la tarde/noche (no todo amontonado a la mañana)
  assert.ok(d1.storyHours.slice(0, 4).some(h => Number(h.slice(0, 2)) >= 19));

  // Con datos reales de confianza alta, prioriza esos horarios; con confianza baja los ignora
  const learned = { ...baseClient, growthInsights: { confidence: 'alta', bestHours: ['20:15', '13:30'] } };
  const pLearned = dailyGrowthPlanFor('2026-12-30', learned);
  assert.equal(pLearned.usedLearnedHours, true);
  assert.equal(pLearned.reelHours[0], '20:15');
  assert.equal(pLearned.feedHours[0], '20:15');

  const lowConf = { ...baseClient, growthInsights: { confidence: 'baja', bestHours: ['03:10'] } };
  const pLow = dailyGrowthPlanFor('2026-12-30', lowConf);
  assert.equal(pLow.usedLearnedHours, false);
  assert.notEqual(pLow.reelHours[0], '03:10');

  // Constancia: todos los días de la semana (también el fin de semana) 1 reel, 1 feed y las historias del plan
  const week = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05'].map(d => dailyGrowthPlanFor(d, baseClient));
  assert.equal(new Set(week.map(p => p.storyTarget)).size, 1, 'La cantidad diaria de historias es fija');
  assert.ok(week.every(p => p.reelTarget === 1 && p.feedTarget === 1));
  assert.equal(d4.storyTarget, d1.storyTarget);
});

test('fillTodayGaps repone los huecos de hoy con piezas listas del final del banco (nunca de mañana)', async () => {
  const { fillTodayGaps } = await import('../calendar-strategist.mjs');
  const now = new Date('2026-12-29T07:00:00-03:00');
  const mk = (id, type, iso, extra = {}) => ({ id, type, status: 'scheduled', scheduledAt: iso, mediaUrl: 'x.png', title: id, ...extra });
  const client = {
    id: 'c_fill', igHandle: 'relleno', regime: 'agresivo',
    plan: { postsPerMonth: 30, reelsPerMonth: 30, storiesPerDay: 4 },
    posts: [
      mk('manana_reel', 'reel', '2026-12-30T22:30:00.000Z'),
      mk('lejos_reel', 'reel', '2027-02-10T22:30:00.000Z'),
      mk('lejos_feed', 'carousel', '2027-02-11T15:00:00.000Z'),
      mk('sin_ok', 'carousel', '2027-02-12T15:00:00.000Z', { autoPublish: false }),
      mk('pendiente', 'story', '2027-02-12T15:00:00.000Z', { status: 'pending_approval' }),
      ...Array.from({ length: 6 }, (_, i) => mk(`st_${i}`, 'story', `2027-02-${String(10 + i).padStart(2, '0')}T13:00:00.000Z`))
    ]
  };
  const r = fillTodayGaps(client, { now });
  const ids = r.moved.map(m => m.id);
  assert.ok(ids.includes('lejos_reel'));
  assert.ok(ids.includes('lejos_feed'));
  assert.ok(!ids.includes('manana_reel'), 'no vacía mañana');
  assert.ok(!ids.includes('sin_ok') && !ids.includes('pendiente'), 'no mueve piezas sin OK');
  assert.ok(r.moved.length <= 6);
  for (const m of r.moved) {
    assert.equal(dayKey(m.to), '2026-12-29');
    assert.ok(Date.parse(m.to) >= now.getTime() + 45 * 60_000, 'deja margen antes de publicar');
  }
  // segunda pasada: ya no hay huecos
  assert.equal(fillTodayGaps(client, { now }).moved.length, 0);
});
