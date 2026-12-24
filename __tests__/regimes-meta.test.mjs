import test from 'node:test';
import assert from 'node:assert/strict';
import { REGIMES, regimeFor, dayStatus, nextSlots, canPublishToday, dayKey, slotKind } from '../publishing-regimes.mjs';
import { templateFor, clipPrompt, finalizeCampaigns, fallbackCampaigns, buildCampaignPrompt, buildMetaCampaigns, META_TEMPLATES } from '../meta-prompts.mjs';
import { clipMessage, LIMIT_RE } from '../meta-ai-video-bot.mjs';

const NOW = Date.parse('2026-12-10T13:00:00Z'); // 10:00 en Argentina
const today = dayKey(NOW);

test('regímenes: el agresivo sube el tope y los otros no pasan de 2 feed/reel', () => {
  assert.equal(REGIMES.leve.maxFeedReel, 2);
  assert.equal(REGIMES.mediano.maxFeedReel, 2);
  assert.equal(REGIMES.agresivo.maxFeedReel, 4);
  assert.equal(REGIMES.agresivo.reels + REGIMES.agresivo.feed, 4);
  for (const r of Object.values(REGIMES)) {
    assert.equal(r.hours.reel.length, r.reels);
    assert.equal(r.hours.feed.length, r.feed);
    assert.equal(r.hours.story.length, r.stories);
  }
});

test('regimeFor: el elegido a mano manda; si no, según el plan', () => {
  assert.equal(regimeFor({ regime: 'mediano' }).id, 'mediano');
  assert.equal(regimeFor({ plan: { name: 'Plan Premium' } }).id, 'agresivo');
  assert.equal(regimeFor({ plan: { name: 'Crecimiento' } }).id, 'mediano');
  assert.equal(regimeFor({}).id, 'leve');
});

test('dayStatus cuenta lo programado y lo publicado; lo pendiente de aprobación no cuenta', () => {
  const client = { regime: 'mediano', posts: [
    { type: 'reel', status: 'published', publishedAt: `${today}T22:30:00Z` },
    { type: 'story', status: 'scheduled', scheduledAt: `${today}T15:00:00Z` },
    { type: 'feed', status: 'pending_approval', scheduledAt: `${today}T15:30:00Z` }
  ] };
  const s = dayStatus(client, today);
  assert.deepEqual(s.missing, { reel: 0, feed: 1, story: 4 });
  assert.equal(s.counts.waitingApproval.feed, 1);
  assert.ok(s.progress > 0 && s.progress < 100);
});

test('nextSlots usa las horas del régimen, saltea las pasadas y las ocupadas', () => {
  const client = { regime: 'agresivo', posts: [{ type: 'reel', status: 'scheduled', scheduledAt: `${today}T15:30:00Z` }] };
  const slots = nextSlots(client, 'reel', 3, { now: NOW });
  // Hoy 12:30 AR ya está ocupado (15:30 UTC) → queda 19:30 hoy, después mañana 12:30 y 19:30
  assert.equal(slots[0], new Date(`${today}T19:30:00-03:00`).toISOString());
  assert.equal(dayKey(slots[1]), dayKey(NOW + 86_400_000));
  assert.equal(slots.length, 3);
  const learned = nextSlots({ regime: 'leve', posts: [] }, 'reel', 1, { now: NOW, hoursOverride: ['18:15'] });
  assert.equal(learned[0], new Date(`${today}T18:15:00-03:00`).toISOString());
});

test('canPublishToday frena feed/reel al llegar al tope (las historias siempre pasan)', () => {
  const pub = n => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, type: 'reel', status: 'published', publishedAt: new Date(NOW - i * 3600_000).toISOString() }));
  assert.equal(canPublishToday({ regime: 'mediano', posts: pub(2) }, { id: 'x', type: 'feed' }, { now: NOW }), false);
  assert.equal(canPublishToday({ regime: 'agresivo', posts: pub(2) }, { id: 'x', type: 'feed' }, { now: NOW }), true);
  assert.equal(canPublishToday({ regime: 'leve', posts: pub(5) }, { id: 'x', type: 'story' }, { now: NOW }), true);
  const inFlight = [{ id: 'a', type: 'reel', status: 'scheduled', autoLaunchedAt: new Date(NOW).toISOString() }, ...pub(1)];
  assert.equal(canPublishToday({ regime: 'leve', posts: inFlight }, { id: 'x', type: 'reel' }, { now: NOW }), false, 'cuenta las que se están publicando');
  assert.equal(slotKind({ type: 'carousel' }), 'feed');
});

test('plantilla por rubro y prompt de clip sin textos ni logos', () => {
  assert.equal(templateFor({ niche: 'Pizzería' }).id, 'gastronomia');
  assert.equal(templateFor({ niche: 'Agencia de marketing' }).id, 'agencia');
  assert.equal(templateFor({ niche: 'peluquería y uñas' }).id, 'estetica');
  assert.equal(templateFor({ metaAi: { template: 'producto' }, niche: 'pizza' }).id, 'producto');
  const p = clipPrompt({ character: 'Mujer de 30', scene: 'Mira el celular', line: '¿Te pasa?', voice: 'rioplatense', brand: 'Studio KS Marketing' });
  assert.match(p, /9:16/);
  assert.match(p, /Sin textos, letras, logos/);
  assert.match(p, /"¿Te pasa\?"/);
});

test('finalizeCampaigns respeta la cantidad de videos del día y repite la ficha del personaje', () => {
  const tpl = { ...META_TEMPLATES.agencia };
  const raw = { campaigns: [
    { title: 'A', service: 'reels', clips: [{ scene: 's1', line: 'l1' }, { scene: 's2', line: 'l2' }, { scene: 's3', line: 'l3' }] },
    { title: 'B', service: 'web', clips: [{ scene: 's1', line: 'l1' }, { scene: 's2', line: 'l2' }] }
  ] };
  const out = finalizeCampaigns(raw, { client: {}, tpl, maxClips: 4 });
  assert.equal(out.reduce((a, c) => a + c.clips.length, 0), 4);
  assert.ok(out.every(c => c.clips.every(k => k.prompt.includes(tpl.character))));
});

test('fallbackCampaigns arma campañas de 3 clips con la marca y sin cifras', () => {
  const tpl = { ...META_TEMPLATES.agencia };
  const out = fallbackCampaigns({ client: {}, tpl, maxClips: 5 });
  assert.equal(out.reduce((a, c) => a + c.clips.length, 0), 5);
  assert.ok(out[0].clips.some(k => /Studio KS Marketing/.test(k.line)));
  assert.ok(!out.flatMap(c => c.clips).some(k => /\d+\s*%|\$\s?\d/.test(k.line)));
  const prompt = buildCampaignPrompt({ client: {}, tpl, count: 2 });
  assert.match(prompt, /sin inventar resultados/);
  assert.match(prompt, /sin URL/);
});

test('buildMetaCampaigns usa Gemini y si falla vuelve a la plantilla', async () => {
  const ok = await buildMetaCampaigns({ apiKey: 'k', client: { niche: 'pizzería', businessName: 'Pizza Demo' }, maxClips: 3, fetchImpl: async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ campaigns: [{ title: 'Masa madre', clips: [{ scene: 'amasa', line: 'Así nace tu pizza' }, { scene: 'horno', line: 'En Pizza Demo la hacemos al momento' }] }] }) }] } }] }) }) });
  assert.equal(ok.source, 'gemini');
  assert.equal(ok.template, 'gastronomia');
  const fb = await buildMetaCampaigns({ apiKey: 'k', client: { niche: 'pizzería' }, maxClips: 3, fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'cuota' } }) }) });
  assert.equal(fb.source, 'plantilla');
});

test('bot: pide continuidad en los clips siguientes y reconoce el aviso de límite', () => {
  const camp = { clips: [{ prompt: 'P1' }, { prompt: 'P2' }] };
  assert.equal(clipMessage(camp, 0), 'P1');
  assert.match(clipMessage(camp, 1), /clip 2 de la misma historia.*Misma protagonista.*P2/);
  for (const t of ['Alcanzaste el límite diario', 'You reached your limit', 'Volvé a intentarlo mañana']) assert.ok(LIMIT_RE.test(t), t);
  assert.ok(!LIMIT_RE.test('Aquí está tu video'));
});

test('nextSlots (sin cupo mensual): no propone una hora que ya está ocupada ese día', () => {
  const client = { regime: 'agresivo', posts: [
    { type: 'reel', status: 'scheduled', scheduledAt: new Date(`${today}T19:30:00-03:00`).toISOString() }
  ] };
  const slots = nextSlots(client, 'reel', 2, { now: NOW });
  const busy = new Date(`${today}T19:30:00-03:00`).toISOString();
  assert.ok(!slots.includes(busy), `no debería repetir ${busy}: ${slots.join(', ')}`);
  assert.equal(slots[0], new Date(`${today}T12:30:00-03:00`).toISOString());
  assert.equal(slots.length, 2);
  assert.equal(new Set(slots).size, 2);
});
