/**
 * client-strategy.mjs — Resumen de la estrategia de un cliente (dossier del nicho + balance de
 * los 7 tipos A–G de la Biblia) para la Fábrica de Reels.
 * Lo sirven el puente y Vercel en GET /api/agency/admin/clients/:id/strategy.
 */
import {
  CONTENT_TYPES_KS,
  normalizeNicheDossier,
  computeContentTypeBalance,
  formatDossierForPrompt
} from './studio-ks-bible.mjs';
import { buildContentPerformance } from './content-performance.mjs';

const list = (arr, n) => (Array.isArray(arr) ? arr.slice(0, n) : []);

/**
 * @param {object} client cliente de la base (agency-db)
 * @returns {object|null} snapshot serializable, sin datos de contacto ni credenciales
 */
export function buildClientStrategySnapshot(client) {
  if (!client || typeof client !== 'object') return null;
  const niche = String(client.niche || client.industry || '');
  const raw = client.nicheDossier && typeof client.nicheDossier === 'object' ? client.nicheDossier : {};
  const d = normalizeNicheDossier(raw, { niche });
  const balance = computeContentTypeBalance(client.posts || [], d.contentMixTargets, { niche });
  const perf = buildContentPerformance(client, { days: 90, limit: 3 });
  return {
    clientId: String(client.id || ''),
    businessName: String(client.businessName || client.name || ''),
    igHandle: String(client.igHandle || '').replace(/^@/, ''),
    niche,
    brandTone: String(client.brandTone || d.voiceAndLimits.tone || ''),
    targetAudience: String(client.targetAudience || ''),
    researched: Boolean(raw.researchedAt),
    clientCompleted: Boolean(raw.clientCompletedAt),
    dossier: {
      verifiedFacts: list(d.verifiedFacts, 16),
      creativeHypotheses: list(d.creativeHypotheses, 8),
      painPoints: list(d.painPoints, 8),
      frequentQuestions: list(d.frequentQuestions, 8),
      commonMistakes: list(d.commonMistakes, 6),
      industryMyths: list(d.industryMyths, 6),
      debateTopics: list(d.debateTopics, 5),
      priorityOffers: list(d.priorityOffers, 5),
      neverSay: list(d.voiceAndLimits.neverSay, 12),
      vocabulary: d.voiceAndLimits.vocabulary,
      recurringSeries: list(d.recurringSeries, 5).map(s => ({ title: s.title, premise: s.premise || s.nextEpisodeIdea || '' })),
      // Únicas anécdotas permitidas en los guiones (se cuentan tal cual)
      realStories: list(d.realStories, 12),
      contentMixTargets: d.contentMixTargets
    },
    balance: {
      windowDays: balance.windowDays,
      total: balance.total,
      counts: balance.counts,
      recommendedNext: balance.recommendedNext,
      deficits: balance.deficits.map(x => ({ code: x.code, shortLabel: x.shortLabel, done: x.done, target: x.target, missing: x.missing }))
    },
    contentTypes: CONTENT_TYPES_KS.map(t => ({ code: t.code, label: t.label, guide: t.guide })),
    growthRules: list(client.growthInsights?.rules, 4),
    // Resultados reales (Meta, últimos 90 días): qué tipos A–G le rinden a esta cuenta
    performance: {
      coverage: perf.coverage,
      baseline: perf.baseline,
      winners: perf.winners,
      byContentType: perf.byContentType.map(g => ({ code: g.code, n: g.n, index: g.index, verdict: g.verdict })),
      top: perf.top.map(t => ({ title: t.title, hook: t.hook, contentType: t.contentType, type: t.type, index: t.index, url: t.url })),
      insights: list(perf.insights, 4),
      // Qué ganchos y qué aperturas del avatar retienen más (la Fábrica prefiere esas aperturas)
      hookRetention: perf.hookRetention ? {
        metric: perf.hookRetention.metric,
        baseline: perf.hookRetention.baseline,
        measured: perf.hookRetention.measured,
        top: perf.hookRetention.top.slice(0, 5).map(t => ({ hook: t.hook, hookStyle: t.hookStyle, avatarOpener: t.avatarOpener, watchedPct: t.watchedPct, avgWatchSec: t.avgWatchSec, retentionIndex: t.retentionIndex, url: t.url })),
        byHookStyle: perf.hookRetention.byHookStyle.map(g => ({ key: g.key, n: g.n, retentionIndex: g.retentionIndex, verdict: g.verdict })),
        byAvatarOpener: perf.hookRetention.byAvatarOpener.slice(0, 12).map(g => ({ key: g.key, n: g.n, retentionIndex: g.retentionIndex, verdict: g.verdict })),
        insights: perf.hookRetention.insights
      } : null
    },
    promptBlock: formatDossierForPrompt({ nicheDossier: d })
  };
}

/**
 * Cliente "mínimo" a partir de un snapshot que mandó la Fábrica: sirve para que un servidor
 * sin base de clientes (`fabrica de reels/server.mjs`) arme el mismo prompt con dossier.
 */
export function clientFromStrategySnapshot(snap) {
  if (!snap || typeof snap !== 'object' || !snap.dossier) return null;
  const s = (v, n = 200) => String(v ?? '').slice(0, n);
  const arr = (v, n = 16) => (Array.isArray(v) ? v.slice(0, n).map(x => s(x, 220)) : []);
  const d = snap.dossier;
  return {
    id: s(snap.clientId, 80),
    businessName: s(snap.businessName, 120),
    niche: s(snap.niche, 120),
    brandTone: s(snap.brandTone, 180),
    targetAudience: s(snap.targetAudience, 200),
    nicheDossier: normalizeNicheDossier({
      verifiedFacts: arr(d.verifiedFacts),
      creativeHypotheses: arr(d.creativeHypotheses),
      painPoints: arr(d.painPoints),
      frequentQuestions: arr(d.frequentQuestions),
      commonMistakes: arr(d.commonMistakes),
      industryMyths: arr(d.industryMyths),
      debateTopics: arr(d.debateTopics),
      priorityOffers: arr(d.priorityOffers),
      voiceAndLimits: { vocabulary: s(d.vocabulary, 220), neverSay: arr(d.neverSay, 12) },
      recurringSeries: Array.isArray(d.recurringSeries) ? d.recurringSeries.slice(0, 5) : [],
      realStories: Array.isArray(d.realStories) ? d.realStories.slice(0, 12).map(x => s(x, 400)) : []
    }, { niche: s(snap.niche, 120) })
  };
}
