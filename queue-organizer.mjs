/**
 * queue-organizer.mjs — Organizadora de la cola de contenido (agente IA del equipo).
 * ─────────────────────────────────────────────────────────────
 * Decide EN VIVO cuál es la próxima tanda que produce la Fábrica:
 *   1. Mira la cobertura de cada cuenta (cuántos días de los próximos 7 tienen cubiertos sus
 *      reels, feed e historias según el régimen) y el primer día que va a quedar vacío.
 *   2. Ordena los pendientes: primero la cuenta que antes se queda sin contenido, con reparto
 *      justo (no repite la misma cuenta si otra espera) y castigo a lo que viene fallando.
 *   3. Una IA gratuita (FreeLLMAPI) revisa los primeros candidatos y puede reordenarlos con un
 *      motivo corto. Corre en segundo plano: la cola nunca espera a la IA (si falla, queda el orden
 *      calculado).
 * Deja su decisión en .agent/queue-organizer.json (la lee el panel) y avisa en el chat del equipo
 * cuando cambia la cuenta que va primero.
 */
import fs from 'fs';
import path from 'path';
import { regimeFor, countsForDay, dayKey } from './publishing-regimes.mjs';
import { dailyTargets, contentGapsFor, gapsSummary, isActiveClient } from './karen-agency-vercel/api/_shared/content-gaps.mjs';

export const ORGANIZER_AGENT = { id: 'sofia-mendoza', name: 'Sofía Mendoza', role: 'Organizadora de la cola' };
const HORIZON_DAYS = 7;
const LLM_REFRESH_MS = 10 * 60_000;
const CHAT_THROTTLE_MS = 30 * 60_000;
const LLM_MARGIN = 15;

/** Ritmo diario contratado por tipo (ver content-gaps.mjs). */
export const dailyRateFor = dailyTargets;

/**
 * Cobertura de los próximos días por tipo: `covered` = días de material que alcanzan al ritmo contratado,
 * `firstGap` = primer día (0 = hoy) en que lo programado acumulado queda por debajo de lo que pide el ritmo,
 * `need` = piezas que pide la semana y `have` = piezas programadas en la semana.
 */
export function coverageFor(client, { now = Date.now(), horizon = HORIZON_DAYS } = {}) {
  const rate = dailyRateFor(client);
  const out = {};
  for (const kind of ['reel', 'feed', 'story']) {
    const perDay = Number(rate[kind]) || 0;
    if (!perDay) { out[kind] = { covered: horizon, firstGap: horizon, need: 0, have: 0 }; continue; }
    let cum = 0;
    let firstGap = horizon;
    for (let d = 0; d < horizon; d++) {
      cum += countsForDay(client, dayKey(new Date(now + d * 86400_000)))[kind] || 0;
      // Redondeo al más cercano: con 4 reels/mes, a partir del 4.º día ya se espera 1 en la semana
      if (firstGap === horizon && cum < Math.round(perDay * (d + 1))) firstGap = d;
    }
    out[kind] = { covered: Math.min(horizon, Math.floor(cum / perDay + 1e-9)), firstGap, need: Math.ceil(perDay * horizon - 1e-9), have: cum };
  }
  const gaps = contentGapsFor(client, { now });
  for (const kind of ['reel', 'feed', 'story']) out[kind].bank = gaps[kind];
  return { regime: regimeFor(client).id, ...out };
}

const kindOfItem = item => (item.kind === 'story' ? 'story' : 'reel');

/** Puntaje de un pendiente: más alto = va antes. */
export function scoreItem(item, cov, { now = Date.now(), lastClientId = '' } = {}) {
  const why = [];
  const k = kindOfItem(item);
  const c = cov?.[k] || { firstGap: HORIZON_DAYS, covered: HORIZON_DAYS };
  let score = 100 - c.firstGap * 12;
  if (c.firstGap === 0) why.push(`hoy le faltan ${k === 'story' ? 'historias' : 'reels'}`);
  else if (c.firstGap < HORIZON_DAYS) why.push(`se queda sin ${k === 'story' ? 'historias' : 'reels'} en ${c.firstGap} día(s)`);
  else why.push('semana cubierta');
  // Banco de 30 días: cuanto más le falta a la cuenta, antes va (así se completa en orden y no desproporcionado)
  const bank = c.bank;
  if (bank?.need) {
    score += Math.round(30 * bank.missing / bank.need);
    if (bank.missing) why.push(`le faltan ${bank.missing} para ${bank.need}`);
    else { score -= 20; why.push('banco lleno'); }
  }
  const waitedH = Math.max(0, (now - new Date(item.createdAt || now).getTime()) / 3600_000);
  score += Math.min(20, waitedH * 0.5);
  if (waitedH >= 12) why.push(`espera hace ${Math.round(waitedH)} h`);
  const attempts = Number(item.attempts) || 0;
  if (attempts) { score -= attempts * 10; why.push(`${attempts} intento(s) fallido(s)`); }
  if (item.clientId === lastClientId) { score -= 15; why.push('turno de otra cuenta'); }
  if (item.isFactoryAvatarReel || item.idea) score += 5; // guion listo: sale más rápido
  return { score: Math.round(score * 10) / 10, why: why.join(' · ') };
}

export function createQueueOrganizer({ dataDir, callLlm = null, postTeamMessage = null, log = () => {} } = {}) {
  const file = path.join(dataDir, 'queue-organizer.json');
  let state = (() => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } })();
  let llmBusy = false;

  const save = () => {
    try {
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
      fs.renameSync(tmp, file);
    } catch (e) { log(`[ORGANIZADORA] no se pudo guardar: ${e.message}`); }
  };

  const signatureOf = list => list.map(i => i.id).sort().join(',');

  /** Pide a la IA que revise el orden (en segundo plano). */
  async function refreshWithLlm(ranked, sig, names) {
    if (!callLlm || llmBusy) return;
    llmBusy = true;
    try {
      const top = ranked.slice(0, 6).map(r => ({
        id: r.item.id,
        cuenta: names[r.item.clientId] || r.item.clientId,
        tipo: r.item.kind,
        puntaje: r.score,
        motivo: r.why
      }));
      const coverage = Object.entries(state.coverage || {}).map(([n, c]) => `${n}: reels ${c.reel?.covered}/7, feed ${c.feed?.covered}/7, historias ${c.story?.covered}/7`).join('\n');
      const res = await callLlm({
        systemPrompt: 'Sos Sofía, organizadora de la cola de producción de una agencia de redes. Elegís el orden de las próximas tandas para que NINGUNA cuenta se quede sin contenido programado y el reparto sea justo. Respondé solo JSON.',
        userPrompt: `Cobertura de los próximos 7 días (días cubiertos según su régimen):\n${coverage}\n\nCandidatos (orden calculado):\n${JSON.stringify(top)}\n\nDevolvé {"order":["id",...],"reason":"una frase en español rioplatense de por qué va primero el primero"}. Usá solo ids de la lista.`,
        json: true,
        temperature: 0.2,
        maxTokens: 400,
        profile: 'fast'
      });
      const parsed = typeof res === 'string' ? JSON.parse(res) : (res?.json || res);
      const ids = new Set(top.map(t => t.id));
      const order = Array.isArray(parsed?.order) ? parsed.order.filter(id => ids.has(id)) : [];
      if (order.length) {
        state.llm = { sig, order: [...new Set(order)], reason: String(parsed.reason || '').slice(0, 240), engine: res?.model || 'FreeLLMAPI', at: new Date().toISOString() };
        save();
      }
    } catch (e) {
      state.llm = { ...(state.llm || {}), error: String(e.message || e).slice(0, 160), errorAt: new Date().toISOString() };
    } finally {
      llmBusy = false;
    }
  }

  return {
    /** Ordena los pendientes. Nunca espera a la IA. */
    order(pending, db, { now = Date.now() } = {}) {
      if (!Array.isArray(pending) || pending.length < 2) {
        if (pending?.length === 1) this.note(pending, db, [{ item: pending[0], score: 0, why: 'único pendiente' }], now);
        return pending || [];
      }
      const clients = new Map((db.clients || []).map(c => [c.id, c]));
      const covCache = new Map();
      const covOf = id => {
        if (!covCache.has(id)) covCache.set(id, clients.has(id) ? coverageFor(clients.get(id), { now }) : null);
        return covCache.get(id);
      };
      const ranked = pending.map(item => ({ item, ...scoreItem(item, covOf(item.clientId), { now, lastClientId: state.lastClientId || '' }) }))
        .sort((a, b) => b.score - a.score || String(a.item.createdAt).localeCompare(String(b.item.createdAt)));
      const sig = signatureOf(pending);
      // Si la IA ya revisó exactamente estos pendientes hace poco, se respeta su orden para los primeros
      const llm = state.llm;
      // La IA solo desempata entre candidatos parecidos (hasta LLM_MARGIN puntos del mejor): nunca saltea a una
      // cuenta con un hueco real por otra que ya tiene la semana cubierta.
      if (llm?.sig === sig && Array.isArray(llm.order) && now - new Date(llm.at).getTime() < LLM_REFRESH_MS * 3) {
        const best = ranked[0].score;
        const pos = new Map(llm.order.map((id, i) => [id, i]));
        const close = ranked.filter(r => best - r.score <= LLM_MARGIN);
        const rest = ranked.filter(r => best - r.score > LLM_MARGIN);
        close.sort((a, b) => (pos.has(a.item.id) ? pos.get(a.item.id) : 99) - (pos.has(b.item.id) ? pos.get(b.item.id) : 99) || b.score - a.score);
        ranked.splice(0, ranked.length, ...close, ...rest);
        state.llmApplied = close.length > 1 && close[0].item.id === llm.order[0];
      } else state.llmApplied = false;
      const names = Object.fromEntries([...clients].map(([id, c]) => [id, c.businessName || c.igHandle || id]));
      this.note(pending, db, ranked, now, covOf, names);
      const stale = !llm || llm.sig !== sig || now - new Date(llm.at || 0).getTime() > LLM_REFRESH_MS;
      if (stale && ranked.length >= 2) refreshWithLlm(ranked, sig, names).catch(() => {});
      return ranked.map(r => r.item);
    },

    /** Guarda lo decidido (para el panel) y avisa al equipo si cambió la cuenta que va primero. */
    note(pending, db, ranked, now = Date.now(), covOf = null, names = null) {
      const clients = db.clients || [];
      names = names || Object.fromEntries(clients.map(c => [c.id, c.businessName || c.igHandle || c.id]));
      state.coverage = Object.fromEntries(clients.map(c => [names[c.id], covOf ? covOf(c.id) : coverageFor(c, { now })]).filter(([, v]) => v));
      state.next = ranked.slice(0, 8).map(r => ({ id: r.item.id, clientId: r.item.clientId, cuenta: names[r.item.clientId] || r.item.clientId, kind: r.item.kind, score: r.score, why: r.why }));
      state.alerts = Object.entries(state.coverage)
        .filter(([, c]) => c.reel?.firstGap === 0 || c.story?.firstGap === 0 || c.feed?.firstGap === 0)
        .map(([n, c]) => `${n}: hoy falta ${['reel', 'feed', 'story'].filter(k => c[k]?.firstGap === 0).map(k => ({ reel: 'reel', feed: 'feed', story: 'historias' })[k]).join(', ')}`);
      try { state.gaps = gapsSummary(clients, { now }); } catch {}
      state.decidedAt = new Date(now).toISOString();
      state.agent = ORGANIZER_AGENT;
      state.pendingCount = pending.length;
      const first = state.next[0];
      if (first && postTeamMessage && (first.clientId !== state.announcedClientId || now - new Date(state.announcedAt || 0).getTime() > CHAT_THROTTLE_MS * 4)
        && now - new Date(state.announcedAt || 0).getTime() > CHAT_THROTTLE_MS) {
        const reason = state.llmApplied && state.llm?.reason ? state.llm.reason : first.why;
        try {
          postTeamMessage({ from: ORGANIZER_AGENT.id, room: 'fabrica', tag: 'cola', engine: state.llm?.engine || 'reglas', text: `Próxima tanda: ${first.cuenta} (${first.kind}). ${reason}. Quedan ${pending.length} en cola.` });
        } catch {}
        state.announcedClientId = first.clientId;
        state.announcedAt = new Date(now).toISOString();
      }
      save();
    },

    /**
     * Cola inteligente sin horarios: decide a quién le toca la PC ahora.
     *  - 'render': la Fábrica renderiza reels (necesita la CPU sola para no grabar a saltos).
     *  - 'browser': navegadores que generan material (carruseles IA, clips de avatar).
     * Va primero lo que antes deja a alguna cuenta sin contenido; si no hay reels listos para renderizar,
     * el turno es de los navegadores (que además fabrican la materia prima de los reels).
     */
    whoseTurn(db, { pendingRender = 0, now = Date.now() } = {}) {
      // Días de banco (de 30) de la cuenta más corta en reels y en feed
      const minGap = { reel: Infinity, feed: Infinity };
      for (const c of db?.clients || []) {
        if (!isActiveClient(c)) continue;
        const g = contentGapsFor(c, { now });
        if (g.reel.perDay) minGap.reel = Math.min(minGap.reel, g.reel.days);
        if (g.feed.perDay) minGap.feed = Math.min(minGap.feed, g.feed.days);
      }
      for (const k of ['reel', 'feed']) if (!Number.isFinite(minGap[k])) minGap[k] = 999;
      let turn = 'browser';
      let reason = 'no hay reels listos para renderizar';
      if (pendingRender > 0) {
        turn = minGap.reel <= minGap.feed ? 'render' : 'browser';
        reason = turn === 'render'
          ? `faltan reels antes que feed (reels en ${minGap.reel} día(s), feed en ${minGap.feed})`
          : `falta feed antes que reels (feed en ${minGap.feed} día(s), reels en ${minGap.reel})`;
      }
      if (state.turn?.turn !== turn) {
        state.turn = { turn, reason, minGap, pendingRender, at: new Date(now).toISOString() };
        save();
      }
      return { turn, reason, minGap };
    },

    /** La cola avisa qué cuenta arrancó, para repartir turnos. */
    started(clientId) {
      state.lastClientId = clientId;
      state.lastStartedAt = new Date().toISOString();
      save();
    },

    snapshot() {
      return { ...state, llm: state.llm ? { reason: state.llm.reason, engine: state.llm.engine, at: state.llm.at, error: state.llm.error } : null };
    }
  };
}
