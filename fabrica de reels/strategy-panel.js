/* strategy-panel.js — 🎯 Estrategia del cliente dentro de la Fábrica de Reels.
 *
 * Con un cliente abierto (?clientId=… en la dirección, lo pone el admin) trae
 * GET /api/agency/admin/clients/:id/strategy (puente o Vercel) y:
 *  - muestra qué tipos A–G de la Biblia le faltan este mes, dolores, preguntas frecuentes,
 *    mitos, lo prohibido y cuántos datos comprobados hay;
 *  - manda esa estrategia y los tipos elegidos a /api/generate-ideas (requestExtras);
 *  - le da al semáforo de la Biblia el control de datos inventados (checkClaims).
 *
 * window.KSStrategy = { get, set, reload, selectedTypes, requestExtras, checkClaims }
 */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const state = { snap: null, selected: [], error: '', loading: false, open: false };

  /* ---- Control de afirmaciones: copia de karen-agency-vercel/api/shared/claims-check.mjs ---- */
  const ANECDOTE_RE = /\b(?:(?:ayer|anoche|hoy|el otro d[ií]a|la semana pasada|hace (?:poco|unos d[ií]as))\b[^.?!]{0,50}\b)?(?:un[ao]?|una|mi|nuestr[oa])\s+(?:client[ae]s?|clienta|paciente|alumn[oa]|seguidor[a]?|comprador[a]?)\s+(?:me|nos)\s+(?:dijo|cont[oó]|escribi[oó]|pregunt[oó]|coment[oó]|mand[oó])(?![a-záéíóúñ])/i;
  const FIGURE_RE = /(?:[+-]?\d[\d.,]*\s?%)|(?:\$\s?\d[\d.,]*)|(?:\b\d[\d.,]*\s?(?:x|veces)\b)|(?:\b\d[\d.,]*\s+(?:clientes|clientas|ventas|seguidores|pacientes|personas|negocios|marcas|consultas|reservas|pedidos|alumnos|compradores|likes|visitas|leads)\b)/gi;
  const TEXT_FIELDS = ['hook', 'hook2', 'bridge', 'reveal', 'problem', 'development', 'value', 'solution', 'cta', 'description', 'voiceover', 'question', 'highlight', 'coverText'];
  const digitsOf = s => String(s || '').replace(/[^\d]/g, '');

  function checkClaims(row = {}) {
    const parts = TEXT_FIELDS.map(k => row?.[k]).filter(Boolean);
    if (Array.isArray(row?.messages)) parts.push(...row.messages);
    const text = parts.map(String).join(' \n ');
    const facts = (state.snap?.dossier?.verifiedFacts || []).map(String);
    const factsText = facts.join(' ').toLowerCase();
    const factDigits = new Set(facts.flatMap(f => (f.match(/\d[\d.,]*/g) || []).map(digitsOf)).filter(Boolean));
    const issues = [];
    const a = text.match(ANECDOTE_RE);
    if (a && !factsText.includes(a[0].toLowerCase().slice(0, 30))) issues.push({ kind: 'anecdote', text: a[0].trim() });
    const seen = new Set();
    for (const m of text.matchAll(FIGURE_RE)) {
      const d = digitsOf(m[0]);
      if (!d || seen.has(d) || factDigits.has(d)) continue;
      seen.add(d);
      issues.push({ kind: 'figure', text: m[0].trim() });
    }
    return { ok: !issues.length, issues };
  }

  /* ---- Datos ---- */
  const clientId = () => String(window.__reelsClientId || new URLSearchParams(location.search).get('clientId') || '').trim();

  async function reload() {
    const id = clientId();
    if (!id || typeof window.__reelsLocalApiFetch !== 'function') { render(); return null; }
    state.loading = true; state.error = ''; render();
    try {
      const { res } = await window.__reelsLocalApiFetch(`/api/agency/admin/clients/${encodeURIComponent(id)}/strategy`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.strategy) {
        throw new Error(res.status === 401 ? 'Iniciá sesión en el admin para ver la estrategia.'
          : res.status === 404 && !/cliente/i.test(data?.error || '') ? 'Esta Fábrica no está conectada al puente ni a la nube: abrila desde el admin (cliente → 🎬 Fábrica) para usar la estrategia.'
          : (data?.error || `El servidor respondió ${res.status}.`));
      }
      set(data.strategy);
    } catch (err) {
      state.error = err.message || 'No se pudo cargar la estrategia.';
    } finally {
      state.loading = false; render();
    }
    return state.snap;
  }

  function set(snap) {
    state.snap = snap && typeof snap === 'object' ? snap : null;
    // Aperturas del avatar con 3+ reels medidos → el director elige más las que retienen
    const openers = state.snap?.performance?.hookRetention?.byAvatarOpener || [];
    window.__ksAvatarRetention = Object.fromEntries(openers.filter(g => g.verdict !== 'pocos_datos' && g.retentionIndex).map(g => [g.key, g.retentionIndex]));
    // Marcados de entrada: los 2 tipos que más faltan + el que mejor le rinde a la cuenta (números de Meta)
    const next = (state.snap?.balance?.recommendedNext || []).slice(0, 2);
    const best = (state.snap?.performance?.winners || []).find(c => !next.includes(c));
    state.selected = [...new Set([...next, ...(best ? [best] : []), ...(state.snap?.balance?.recommendedNext || [])])].slice(0, 3);
    state.error = '';
    render();
    window.dispatchEvent(new CustomEvent('ks:strategy', { detail: state.snap }));
  }

  /* ---- Plan automático: al entrar con un cliente la Fábrica ya sabe qué reels armar ---- */
  const cap = s => { const t = String(s || '').trim().replace(/[.?!]+$/, ''); return t ? t[0].toUpperCase() + t.slice(1) : ''; };

  /** Reels a partir del dossier, SIN IA: cada uno con un dato real distinto del cliente y su tipo A–G. */
  function planFromDossier(snap, n = 6) {
    const d = snap?.dossier || {};
    const take = (arr, k) => (Array.isArray(arr) && arr.length ? arr[k % arr.length] : '');
    const types = (snap?.balance?.recommendedNext?.length ? snap.balance.recommendedNext : ['A', 'B', 'C', 'D', 'F', 'G']);
    const rows = [];
    const seen = new Set();
    for (let k = 0; rows.length < n && k < n * 3; k++) {
      const T = types[k % types.length];
      const pain = take(d.painPoints, k), faq = take(d.frequentQuestions, k), mistake = take(d.commonMistakes, k);
      const myth = take(d.industryMyths, k), debate = take(d.debateTopics, k), offer = take(d.priorityOffers, k);
      let hook = '', screens = [];
      if (T === 'B' && faq) { hook = cap(faq).replace(/^¿?/, '¿') + (/\?$/.test(faq) ? '' : '?'); screens = [faq, mistake, pain]; }
      else if (T === 'C' && myth) { hook = `Mito: ${cap(myth)}`; screens = [`Lo escuchás todo el tiempo: ${myth}`, mistake, pain]; }
      else if (T === 'D' && debate) { hook = `${cap(debate)}: ¿vos qué hacés?`; screens = [debate, pain, faq]; }
      else if (T === 'F' && offer) { hook = `Así funciona: ${cap(offer)}`; screens = [pain, offer, faq]; }
      else if (pain) { hook = `${cap(pain)}: lo que casi nadie te explica`; screens = [pain, mistake, faq]; }
      if (!hook || seen.has(hook.toLowerCase())) continue;
      seen.add(hook.toLowerCase());
      screens = screens.filter(Boolean).map(cap).slice(0, 4);
      rows.push({
        id: `plan-${T}-${k}`, hook, screens, contentTypeCode: T, contentType: T, topicId: snap?.niche || '',
        badge: (snap?.niche || '').toUpperCase().slice(0, 16), question: '¿A vos también te pasa? Contame en comentarios',
        description: `${hook}\n\n${screens.join('\n')}\n\n¿A vos también te pasa? Contame en comentarios.`, reveal: screens[screens.length - 1] || ''
      });
    }
    return rows;
  }

  let planRunning = false;
  async function autoPlan({ force = false } = {}) {
    const F = window.ReelsFactory;
    if (planRunning || !state.snap || !F?.getProject) return;
    if (!force && (F.getProject().rows || []).length) return; // ya hay reels: no se pisa nada
    planRunning = true;
    const say = m => { const s = $('ideaStatus'); if (s) s.textContent = m; };
    try {
      const btn = $('generateAI'), count = $('ideaCount');
      if (btn && count) {
        count.value = '6';
        count.dispatchEvent(new Event('input', { bubbles: true }));
        say('🎯 Armando los reels del cliente con su estrategia…');
        btn.click();
        for (let k = 0; k < 60 && !(F.getProject().rows || []).length && !/no se pudo|error/i.test($('ideaStatus')?.textContent || ''); k++) {
          await new Promise(r => setTimeout(r, 2000));
        }
      }
      if (!(F.getProject().rows || []).length) {
        const rows = planFromDossier(state.snap, 6);
        if (rows.length) { F.loadRows(rows); say(`🎯 ${rows.length} reels armados con el dossier del cliente (sin IA).`); }
        else say('Cargá dolores, preguntas o mitos en «Estrategia & Biblia» del cliente para armar reels sin IA.');
      }
    } finally { planRunning = false; }
  }

  function requestExtras() {
    if (!state.snap) return {};
    const { promptBlock, contentTypes, ...lean } = state.snap;
    return { strategy: lean, preferredContentTypes: state.selected.slice() };
  }

  /* ---- Vista ---- */
  const chip = (txt, title = '') => `<span class="ks-st-chip" title="${esc(title)}">${esc(txt)}</span>`;
  const listBlock = (label, items, n = 4) => items?.length
    ? `<div class="ks-st-block"><strong>${label}</strong><ul>${items.slice(0, n).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';

  function render() {
    const box = $('ksStrategyPanel');
    if (!box) return;
    if (!clientId()) { box.hidden = true; return; }
    box.hidden = false;
    const s = state.snap;
    if (!s) {
      box.innerHTML = `<div class="ks-st-head"><strong>🎯 Estrategia del cliente</strong>
        <span class="ks-st-muted">${state.loading ? 'Cargando…' : esc(state.error || 'Sin datos todavía.')}</span>
        <button type="button" class="mini-btn" data-st="reload">↻ Reintentar</button></div>`;
      return;
    }
    const d = s.dossier || {};
    const types = s.contentTypes || [];
    const deficits = new Map((s.balance?.deficits || []).map(x => [x.code, x]));
    const facts = d.verifiedFacts?.length || 0;
    const perf = s.performance || {};
    const winners = new Set(perf.winners || []);
    const perfByCode = new Map((perf.byContentType || []).map(g => [g.code, g]));
    const perfBlock = perf.coverage
      ? `<div class="ks-st-block"><strong>📊 Qué funcionó (Meta, 90 días · ${esc(Number(perf.coverage.measured) || 0)} medidas)</strong><ul>${
        (perf.insights || []).map(x => `<li>${esc(x)}</li>`).join('')
        }${(perf.top || []).slice(0, 2).map(t => `<li>⭐ ${esc(t.hook || t.title || 'Publicación')} <small>(${esc(String(t.index).replace('.', ','))}×${t.contentType ? ` · ${esc(t.contentType)}` : ''})</small></li>`).join('')}</ul></div>`
      : '';
    const hr = perf.hookRetention;
    const fmtRet = t => (t.watchedPct !== null && t.watchedPct !== undefined ? `${String(t.watchedPct).replace('.', ',')} % visto` : `${String(t.avgWatchSec).replace('.', ',')} s`);
    const hookBlock = hr && hr.measured
      ? `<div class="ks-st-block"><strong>🎣 Ganchos que más retienen (${esc(hr.measured)} reels · normal: ${esc(String(hr.baseline).replace('.', ','))}${hr.metric === 'segundos' ? ' s' : ' %'})</strong><ul>${
        (hr.insights || []).map(x => `<li>${esc(x)}</li>`).join('')
        }${(hr.top || []).slice(0, 3).map(t => `<li>⭐ ${esc(t.hook || 'Reel')} <small>(${esc(fmtRet(t))}${t.avatarOpener ? ` · avatar: «${esc(t.avatarOpener)}»` : ''})</small></li>`).join('')
        }${(hr.byHookStyle || []).filter(g => g.verdict !== 'pocos_datos').slice(0, 3).map(g => `<li>Estilo «${esc(g.key)}»: ${esc(String(g.retentionIndex).replace('.', ','))}× lo normal <small>(${esc(g.n)} reels)</small></li>`).join('')}</ul></div>`
      : '';
    // Comprimido por defecto: solo la cabecera; se despliega con un clic (se recuerda en esta pestaña).
    box.innerHTML = `<details class="ks-st-details"${state.open ? ' open' : ''}>
      <summary class="ks-st-head">
        <strong>🎯 Estrategia de ${esc(s.businessName || 'este cliente')}</strong>
        ${chip(s.researched ? '✅ Nicho investigado' : '⚠️ Falta investigar el nicho', 'Admin → cliente → Estrategia & Biblia')}
        ${chip(facts ? `📌 ${facts} dato(s) comprobado(s)` : '📌 Sin datos comprobados: la IA no puede usar cifras', 'Las cifras del guion tienen que estar acá')}
        <span class="ks-st-toggle" aria-hidden="true"></span>
      </summary>
      <div class="ks-st-body">
      <div class="ks-st-row"><button type="button" class="mini-btn" data-st="reload" title="Volver a leer el dossier">↻ Releer</button><span class="ks-st-muted">Tipos A–G para los próximos guiones (Biblia · últimos ${s.balance?.windowDays || 30} días):</span></div>
      <div class="ks-st-types">${types.map(t => {
        const df = deficits.get(t.code) || {};
        const on = state.selected.includes(t.code);
        const pg = perfByCode.get(t.code);
        const perfTip = pg ? ` · Resultados: ${String(pg.index).replace('.', ',')}× lo normal en ${pg.n} publicación(es)` : '';
        return `<button type="button" class="mini-btn ks-st-type${on ? ' is-on' : ''}" data-st="type" data-code="${esc(t.code)}" title="${esc(t.guide + perfTip)}">${winners.has(t.code) ? '⭐ ' : ''}${esc(t.code)} · ${esc(df.shortLabel || t.label)} <small>${esc(df.done ?? 0)}/${esc(df.target ?? '?')}</small></button>`;
      }).join('')}</div>
      <div class="ks-st-grid">
        ${listBlock('😣 Dolores del público', d.painPoints)}
        ${listBlock('❓ Preguntas frecuentes', d.frequentQuestions)}
        ${listBlock('🔥 Mitos para desmentir', d.industryMyths, 3)}
        ${listBlock('🏷 Ofertas prioritarias', d.priorityOffers, 3)}
        ${d.neverSay?.length ? `<div class="ks-st-block"><strong>🚫 Nunca decir</strong><div>${d.neverSay.map(x => chip(x)).join(' ')}</div></div>` : ''}
        ${perfBlock}
        ${hookBlock}
        ${s.growthRules?.length ? listBlock('📈 Aprendido de sus métricas', s.growthRules, 3) : ''}
      </div>
      <div class="ks-st-row">
        <button type="button" class="mini-btn" data-st="plan" title="Arma 6 reels nuevos con la estrategia del cliente (IA o, si no hay, el dossier)">🎯 Armar reels del cliente</button>
        <button type="button" class="mini-btn" data-st="brief" title="Escribe los dolores y preguntas reales en «Enfoque opcional»">➕ Usar dolores y preguntas en el enfoque</button>
        <span class="ks-st-muted">La IA recibe el dossier completo y los tipos marcados.</span>
      </div>
      </div></details>`;
    box.querySelector('.ks-st-details')?.addEventListener('toggle', ev => { state.open = ev.currentTarget.open; });
  }

  document.addEventListener('click', e => {
    const b = e.target?.closest?.('[data-st]');
    if (!b || !$('ksStrategyPanel')?.contains(b)) return;
    const act = b.dataset.st;
    if (act === 'reload') reload();
    else if (act === 'plan') autoPlan({ force: true });
    else if (act === 'type') {
      const c = b.dataset.code;
      state.selected = state.selected.includes(c) ? state.selected.filter(x => x !== c) : [...state.selected, c];
      render();
    } else if (act === 'brief') {
      const d = state.snap?.dossier || {};
      const parts = [...(d.painPoints || []).slice(0, 2), ...(d.frequentQuestions || []).slice(0, 2)];
      const inp = $('ideaBrief');
      if (inp && parts.length) {
        inp.value = parts.join(' · ').slice(0, 250);
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        $('ideaDetailsBox')?.setAttribute('open', '');
      }
    }
  });

  window.KSStrategy = Object.freeze({
    get: () => state.snap,
    planFromDossier,
    autoPlan,
    set,
    reload,
    selectedTypes: () => state.selected.slice(),
    requestExtras,
    checkClaims
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', reload);
  else reload();
})();
