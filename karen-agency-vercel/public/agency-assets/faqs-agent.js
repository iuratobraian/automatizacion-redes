/**
 * faqs-agent.js — Sector FAQS dinámico + Chatbot Guía IA (Karen Guía).
 * 100% cliente, instantáneo, sin depender de API keys externas.
 * Incluye normalización en español, sinónimos coloquiales, tolerancia a errores
 * de tipeo (Levenshtein), memoria de contexto, desambiguación y respuestas multi-tema.
 */
(function () {
  'use strict';

  const DATA = window.KS_FAQS_DATA;
  if (!DATA || !Array.isArray(DATA.items)) return;

  const CATEGORIES = DATA.categories || [];
  const ITEMS = DATA.items || [];
  const SYNONYMS = DATA.synonyms || {};
  const ITEM_MAP = new Map(ITEMS.map((item) => [item.id, item]));
  const CAT_MAP = new Map(CATEGORIES.map((c) => [c.id, c]));

  const STORAGE_FB_KEY = 'ks_faq_feedback_v1';

  const STOPWORDS = new Set([
    'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'a', 'en',
    'y', 'o', 'u', 'que', 'es', 'son', 'soy', 'sos', 'ser', 'esta', 'estan', 'estoy',
    'con', 'sin', 'por', 'para', 'mi', 'mis', 'tu', 'tus', 'su', 'sus', 'me', 'te', 'se',
    'nos', 'les', 'lo', 'le', 'como', 'cuando', 'donde', 'cual', 'cuales', 'quien',
    'hay', 'tengo', 'tiene', 'tienen', 'quiero', 'queres', 'puedo', 'puede', 'pueden',
    'hago', 'hacen', 'hacer', 'si', 'no', 'mas', 'muy', 'ya', 'todo', 'toda', 'todos',
    'algo', 'algun', 'alguna', 'este', 'esta', 'eso', 'esa', 'ese', 'aqui', 'aca', 'ahi',
    'sobre', 'entre', 'desde', 'hasta', 'pero', 'porque', 'solo', 'tambien', 'bueno',
    'hola', 'buenas', 'consulta', 'pregunta', 'duda', 'saber', 'necesito', 'favor', 'porfa'
  ]);

  const STARTER_PROMPTS = [
    '¿Cómo armo mi plan?',
    '¿Qué métodos de pago aceptan?',
    '¿Responden DMs y comentarios?',
    '¿Cómo entro al Panel Clientes?',
    '¿Tienen app para Android?',
    '¿Cómo funcionan las campañas Ads?'
  ];

  // Mapa inverso: palabra -> grupo(s) canónicos
  const WORD_TO_CANON = new Map();
  Object.entries(SYNONYMS).forEach(([canon, list]) => {
    const cNorm = normalize(canon);
    if (!WORD_TO_CANON.has(cNorm)) WORD_TO_CANON.set(cNorm, new Set());
    WORD_TO_CANON.get(cNorm).add(cNorm);
    (list || []).forEach((w) => {
      const wn = normalize(w);
      if (!WORD_TO_CANON.has(wn)) WORD_TO_CANON.set(wn, new Set());
      WORD_TO_CANON.get(wn).add(cNorm);
    });
  });

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (m) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[m]));
  }

  function normalize(text) {
    return String(text ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[¿?¡!.,;:()[\]{}"'`´“”‘’]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function tokenize(text, { keepStop = false } = {}) {
    const norm = normalize(text);
    if (!norm) return [];
    const raw = norm.split(' ').filter((w) => w.length >= 2);
    return keepStop ? raw : raw.filter((w) => !STOPWORDS.has(w));
  }

  // Distancia de Levenshtein acotada para tolerancia a errores de tipeo
  function isCloseTypo(a, b) {
    if (a === b) return true;
    const lenA = a.length;
    const lenB = b.length;
    if (lenA < 4 || lenB < 4) return false;
    const maxDist = Math.max(lenA, lenB) >= 7 ? 2 : 1;
    if (Math.abs(lenA - lenB) > maxDist) return false;

    let prev = new Array(lenB + 1);
    let curr = new Array(lenB + 1);
    for (let j = 0; j <= lenB; j++) prev[j] = j;
    for (let i = 1; i <= lenA; i++) {
      curr[0] = i;
      let rowMin = curr[0];
      for (let j = 1; j <= lenB; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
        if (curr[j] < rowMin) rowMin = curr[j];
      }
      if (rowMin > maxDist) return false;
      const tmp = prev;
      prev = curr;
      curr = tmp;
    }
    return prev[lenB] <= maxDist;
  }

  function expandConcepts(tokens) {
    const concepts = new Set();
    tokens.forEach((t) => {
      if (WORD_TO_CANON.has(t)) {
        WORD_TO_CANON.get(t).forEach((c) => concepts.add(c));
      } else if (t.length >= 4) {
        // Detectar sinónimo aunque tenga un error de tipeo leve
        for (const [synWord, canonSet] of WORD_TO_CANON.entries()) {
          if (synWord.length >= 4 && isCloseTypo(t, synWord)) {
            canonSet.forEach((c) => concepts.add(c));
            break;
          }
        }
      }
    });
    return concepts;
  }

  // Preprocesar índice de FAQs una sola vez
  const INDEX = ITEMS.map((item) => {
    const qNorm = normalize(item.q);
    const shortNorm = normalize(item.short);
    const aNorm = normalize(item.a);
    const tagNorms = (item.tags || []).map(normalize);

    const qTokens = new Set(tokenize(item.q));
    const tagTokens = new Set();
    tagNorms.forEach((t) => tokenize(t).forEach((w) => tagTokens.add(w)));
    const bodyTokens = new Set([...tokenize(item.short), ...tokenize(item.a)]);
    const allTokens = new Set([...qTokens, ...tagTokens, ...bodyTokens]);

    const conceptSet = expandConcepts([...qTokens, ...tagTokens]);
    const vocabList = [...allTokens].filter((w) => w.length >= 4);

    return {
      item,
      qNorm,
      shortNorm,
      aNorm,
      tagNorms,
      qTokens,
      tagTokens,
      bodyTokens,
      allTokens,
      conceptSet,
      vocabList
    };
  });

  function formatRichText(text) {
    const lines = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
    const out = [];
    let listBuf = [];

    const inlineBold = (raw) => escapeHtml(raw).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    const flushList = () => {
      if (!listBuf.length) return;
      out.push(`<ul>${listBuf.map((li) => `<li>${inlineBold(li)}</li>`).join('')}</ul>`);
      listBuf = [];
    };

    lines.forEach((line) => {
      if (line.startsWith('• ') || line.startsWith('- ')) {
        listBuf.push(line.slice(2));
      } else {
        flushList();
        out.push(`<p>${inlineBold(line)}</p>`);
      }
    });
    flushList();
    return out.join('');
  }

  function loadFeedback() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_FB_KEY) || '{}') || {};
    } catch {
      return {};
    }
  }

  function saveFeedback(map) {
    try {
      localStorage.setItem(STORAGE_FB_KEY, JSON.stringify(map));
    } catch { /* sin storage */ }
  }

  // ── MOTOR NLU: RANKING Y DETECCIÓN DE INTENCIONES ──────────────────────────
  function scoreFaqs(query, context = {}) {
    const qNorm = normalize(query);
    if (!qNorm) return [];

    const tokens = tokenize(query);
    const concepts = expandConcepts(tokens);
    const results = [];

    INDEX.forEach((doc) => {
      let score = 0;
      const matchedTokens = new Set();

      // 1. Coincidencia exacta de frase en tags (altísima señal)
      doc.tagNorms.forEach((tag) => {
        if (tag.includes(' ') && qNorm.includes(tag)) {
          score += 18;
          tokenize(tag).forEach((t) => matchedTokens.add(t));
        }
      });

      // 2. Coincidencia de frase literal en la pregunta
      if (qNorm.length >= 5 && doc.qNorm.includes(qNorm)) {
        score += 20;
      }

      // 3. Coincidencia por conceptos/sinónimos
      concepts.forEach((c) => {
        if (doc.conceptSet.has(c)) {
          score += 10;
          matchedTokens.add(c);
        }
      });

      // 4. Tokens individuales (exacto, prefijo, typo fuzzy)
      tokens.forEach((tok) => {
        if (doc.qTokens.has(tok)) {
          score += 9;
          matchedTokens.add(tok);
        } else if (doc.tagTokens.has(tok)) {
          score += 7.5;
          matchedTokens.add(tok);
        } else if (doc.bodyTokens.has(tok)) {
          score += 3;
          matchedTokens.add(tok);
        } else if (tok.length >= 4) {
          // Prefijo (ej. "publica" -> "publicaciones")
          const prefixHit = doc.vocabList.some((v) => v.startsWith(tok) || (v.length >= 5 && tok.startsWith(v)));
          if (prefixHit) {
            score += 4.5;
            matchedTokens.add(tok);
          } else {
            const fuzzyHit = doc.vocabList.some((v) => isCloseTypo(tok, v));
            if (fuzzyHit) {
              score += 5;
              matchedTokens.add(tok);
            }
          }
        }
      });

      // 5. Bonus suave por continuidad de tema en el chat
      if (score > 0 && context.lastCategory && doc.item.category === context.lastCategory) {
        score += 2.2;
      }
      if (score > 0 && context.lastTopicId && doc.item.related?.includes(context.lastTopicId)) {
        score += 2.6;
      }

      if (score > 0) {
        results.push({ item: doc.item, score, matchedCount: matchedTokens.size });
      }
    });

    results.sort((a, b) => b.score - a.score);
    return results;
  }

  function detectMetaIntent(qNorm) {
    if (!qNorm) return 'empty';

    const greetingRe = /^(hola|holis|buenas|buen dia|buenas tardes|buenas noches|hey|que tal|como andas|como va)(\s+.*)?$/;
    const shortWords = qNorm.split(' ');
    if (greetingRe.test(qNorm) && shortWords.length <= 4) return 'greeting';

    if (/^(gracias|muchas gracias|mil gracias|genial|buenisimo|joya|perfecto|excelente|me re sirvio|crack|groso)(\s+.*)?$/.test(qNorm) && shortWords.length <= 5) {
      return 'thanks';
    }

    if (/^(chau|adios|nos vemos|hasta luego|listo gracias|nada mas|eso es todo)(\s+.*)?$/.test(qNorm) && shortWords.length <= 4) {
      return 'bye';
    }

    if (/(quien sos|que sos|como funcionas|sos un bot|sos una ia|sos humano|que podes hacer|en que me ayudas)/.test(qNorm)) {
      return 'about';
    }

    if (/^(contame mas|mas info|ampliar|explicame mejor|y eso|detalles|mas detalle|como es eso)$/.test(qNorm)) {
      return 'more';
    }

    if (/^(si|dale|ok|okay|claro|bueno|por favor)$/.test(qNorm)) {
      return 'affirm';
    }

    if (/(no me sirve|no entendi|otra cosa|hablar con alguien|hablar con humano|persona real|asesor|agente humano)/.test(qNorm)) {
      return 'escalate';
    }

    return null;
  }

  function analyzeMessage(query, context) {
    const qNorm = normalize(query);
    const meta = detectMetaIntent(qNorm);

    if (meta === 'greeting') {
      return {
        type: 'text',
        text: '¡Hola! Soy **Karen Guía**, tu asistente inteligente de FAQS. Contame qué duda tenés sobre planes, pagos, gestión de redes, fotos, tiendas online, campañas o el Panel de Clientes y te llevo directo a la respuesta.',
        chips: STARTER_PROMPTS.slice(0, 4)
      };
    }

    if (meta === 'thanks') {
      const follow = context.lastTopicId && ITEM_MAP.get(context.lastTopicId)
        ? (ITEM_MAP.get(context.lastTopicId).related || []).map((id) => ITEM_MAP.get(id)?.q).filter(Boolean).slice(0, 2)
        : STARTER_PROMPTS.slice(0, 2);
      return {
        type: 'text',
        text: '¡Me alegro de que te sirva! Si te queda otra consulta sobre Karen Studio, preguntame sin problema.',
        chips: follow
      };
    }

    if (meta === 'bye') {
      return {
        type: 'text',
        text: '¡Hasta luego! Cuando quieras revisar algo más, acá estoy disponible las 24 hs. ¡Éxitos con tu marca!',
        chips: ['¿Cómo armo mi plan?', 'Ir al Centro de Soporte']
      };
    }

    if (meta === 'about') {
      return {
        type: 'text',
        text: 'Soy **Karen Guía**, un asistente entrenado con toda la información real de Karen Studio. Puedo entender preguntas naturales (aunque tengan errores de tipeo), combinar consultas con varios temas y abrirte la FAQ exacta en pantalla.',
        chips: ['¿Qué incluye la gestión de redes?', '¿Qué métodos de pago aceptan?', '¿Tienen app para Android?']
      };
    }

    if (meta === 'more' && context.lastTopicId && ITEM_MAP.has(context.lastTopicId)) {
      const last = ITEM_MAP.get(context.lastTopicId);
      const relatedQs = (last.related || []).map((id) => ITEM_MAP.get(id)?.q).filter(Boolean);
      return {
        type: 'answer',
        items: [last],
        intro: `Te amplío la info sobre **"${last.q}"**:`,
        chips: relatedQs
      };
    }

    if (meta === 'escalate') {
      return {
        type: 'escalate',
        text: 'Entiendo, si preferís que lo vea una persona del equipo, podés abrir un ticket en el **Centro de Soporte** y Dirección te contacta en el día por WhatsApp o email.',
        chips: ['¿Quién ve mis tickets?', '¿En qué países trabajan?']
      };
    }

    if (meta === 'affirm' && context.lastTopicId && ITEM_MAP.has(context.lastTopicId)) {
      const last = ITEM_MAP.get(context.lastTopicId);
      const next = (last.related || []).map((id) => ITEM_MAP.get(id)).filter(Boolean)[0];
      if (next) {
        return {
          type: 'answer',
          items: [next],
          intro: 'Genial, te cuento también sobre esto que está muy relacionado:',
          chips: (next.related || []).map((id) => ITEM_MAP.get(id)?.q).filter(Boolean).slice(0, 3)
        };
      }
    }

    // Buscar coincidencia directa por título (cuando el usuario toca un chip de pregunta)
    const exactItem = INDEX.find((d) => d.qNorm === qNorm);
    if (exactItem) {
      const item = exactItem.item;
      return {
        type: 'answer',
        items: [item],
        intro: '',
        chips: (item.related || []).map((id) => ITEM_MAP.get(id)?.q).filter(Boolean).slice(0, 3)
      };
    }

    // Puntuación inteligente
    const ranked = scoreFaqs(query, context);
    if (!ranked.length || ranked[0].score < 6) {
      const closest = ranked.slice(0, 3).map((r) => r.item.q);
      return {
        type: 'fallback',
        text: 'No encontré una respuesta exacta para esa consulta, pero no quiero inventar nada. ¿Tu pregunta va por alguno de estos temas? Si es algo muy específico, podés abrir un ticket y el equipo te responde en el día.',
        chips: closest.length ? closest : STARTER_PROMPTS.slice(0, 3)
      };
    }

    const top = ranked[0];
    const second = ranked[1];
    const hasMultiConnector = /\b(y|o|ademas|tambien|tampoco)\b/.test(qNorm) && tokenize(query).length >= 4;

    // Multi-tema: el usuario preguntó dos cosas distintas en un mismo mensaje
    if (hasMultiConnector && second && second.item.id !== top.item.id && second.score >= 14 && second.score >= top.score * 0.58) {
      const combinedRelated = [...new Set([...(top.item.related || []), ...(second.item.related || [])])]
        .filter((id) => id !== top.item.id && id !== second.item.id)
        .map((id) => ITEM_MAP.get(id)?.q)
        .filter(Boolean)
        .slice(0, 3);
      return {
        type: 'answer',
        items: [top.item, second.item],
        intro: 'Detecté dos consultas en tu mensaje, te respondo ambas:',
        chips: combinedRelated
      };
    }

    // Desambiguación cuando dos preguntas compiten de cerca en una consulta corta/ambigua
    if (second && top.score < 16 && second.score >= top.score * 0.82 && tokenize(query).length <= 3) {
      const candidates = ranked.slice(0, 3).map((r) => r.item.q);
      return {
        type: 'disambiguate',
        text: `Puede que te refieras a alguna de estas dudas. Tocá la que mejor describe lo que necesitás y te abro la guía exacta:`,
        chips: candidates
      };
    }

    // Respuesta directa de alta confianza
    const relatedQs = (top.item.related || []).map((id) => ITEM_MAP.get(id)?.q).filter(Boolean).slice(0, 3);
    return {
      type: 'answer',
      items: [top.item],
      intro: top.score >= 14 ? '' : 'Esto es lo más cercano que encontré para tu consulta:',
      chips: relatedQs
    };
  }

  // ── MONTAJE DEL COMPONENTE ─────────────────────────────────────────────────
  function mount(targetEl, options = {}) {
    if (!targetEl) return null;

    const uid = 'ksfaq_' + Math.random().toString(36).slice(2, 8);
    const showHeader = options.showHeader !== false;
    const compact = Boolean(options.compact);
    const pageSize = Math.max(1, Number(options.pageSize) || 5);

    const state = {
      activeCat: 'todos',
      search: '',
      visibleCount: pageSize,
      feedback: loadFeedback(),
      lastTopicId: null,
      lastCategory: null,
      chatOpenCount: 0
    };

    const sectionTitle = options.title || 'Preguntas Frecuentes (FAQS)';
    const sectionSubtitle = options.subtitle || 'Buscá por tema o preguntale directo a Karen Guía IA para encontrar la respuesta exacta en segundos.';

    targetEl.innerHTML = `
      ${showHeader ? `
        <div class="ks-faqs-header">
          <div class="ks-faqs-header-copy">
            <span class="chapter-label">FAQS &amp; ASISTENTE INTELIGENTE</span>
            <h2 id="${uid}_heading" class="font-serif">${escapeHtml(sectionTitle)}</h2>
            <p>${escapeHtml(sectionSubtitle)}</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm ks-faqs-jump-btn" data-jump-chat>💬 Preguntarle al Asistente ↓</button>
        </div>
      ` : ''}

      <div class="ks-faqs-layout">
        <div class="ks-faqs-main">
          <div class="ks-faqs-controls">
            <div class="ks-faqs-search-row">
              <div class="ks-faqs-search-wrap">
                <label for="${uid}_search" class="ks-visually-hidden">Buscar en preguntas frecuentes</label>
                <span class="ks-faqs-search-icon" aria-hidden="true">🔎</span>
                <input
                  id="${uid}_search"
                  type="search"
                  class="ks-faqs-search"
                  placeholder="Buscá tu duda (ej. pagos, fotos, DMs, app, Ads…)"
                  autocomplete="off"
                />
                <button type="button" class="ks-faqs-search-clear" data-clear-search aria-label="Limpiar búsqueda" hidden>✕</button>
              </div>
            </div>
            <div class="ks-faqs-cats" role="group" aria-label="Filtrar FAQS por categoría"></div>
          </div>

          <div class="ks-faqs-meta">
            <span data-count-label></span>
            <button type="button" class="ks-faqs-toggle-all" data-toggle-all aria-expanded="false">
              <span class="ks-lbl-expand">Expandir todas</span>
              <span class="ks-lbl-collapse">Contraer todas</span>
            </button>
          </div>

          <div class="ks-faqs-list" data-faq-list></div>
          <div class="ks-faqs-more-wrap" data-more-wrap hidden></div>
        </div>

        <aside class="ks-chatbot-card" id="${uid}_chat" aria-label="Asistente chatbot Karen Guía">
          <div class="ks-chat-head">
            <div class="ks-chat-identity">
              <div class="ks-chat-avatar" aria-hidden="true">✦</div>
              <div class="ks-chat-title-wrap">
                <strong>Karen Guía · Asistente IA</strong>
                <span class="ks-chat-status"><span class="ks-chat-dot" aria-hidden="true"></span>En línea · Respuesta instantánea</span>
              </div>
            </div>
            <button type="button" class="ks-chat-reset-btn" data-chat-reset title="Reiniciar conversación">↺ Nuevo</button>
          </div>

          <div class="ks-chat-messages" data-chat-log role="log" aria-live="polite" aria-relevant="additions"></div>

          <form class="ks-chat-form" data-chat-form>
            <label for="${uid}_chat_input" class="ks-visually-hidden">Escribí tu pregunta para Karen Guía</label>
            <textarea
              id="${uid}_chat_input"
              class="ks-chat-input"
              rows="1"
              placeholder="Escribí tu pregunta acá…"
            ></textarea>
            <button type="submit" class="ks-chat-send-btn">Enviar</button>
          </form>
        </aside>
      </div>
    `;

    if (showHeader) {
      targetEl.setAttribute('aria-labelledby', `${uid}_heading`);
    } else if (!targetEl.getAttribute('aria-label')) {
      targetEl.setAttribute('aria-label', 'Preguntas frecuentes y asistente inteligente');
    }

    const searchInput = targetEl.querySelector(`#${uid}_search`);
    const clearSearchBtn = targetEl.querySelector('[data-clear-search]');
    const catsWrap = targetEl.querySelector('.ks-faqs-cats');
    const countLabel = targetEl.querySelector('[data-count-label]');
    const toggleAllBtn = targetEl.querySelector('[data-toggle-all]');
    const listWrap = targetEl.querySelector('[data-faq-list]');
    const moreWrap = targetEl.querySelector('[data-more-wrap]');
    const chatCard = targetEl.querySelector(`#${uid}_chat`);
    const chatLog = targetEl.querySelector('[data-chat-log]');
    const chatForm = targetEl.querySelector('[data-chat-form]');
    const chatInput = targetEl.querySelector(`#${uid}_chat_input`);
    const resetBtn = targetEl.querySelector('[data-chat-reset]');
    const jumpBtn = targetEl.querySelector('[data-jump-chat]');

    function triggerSupportAction(e, href) {
      if (typeof window.openSupportModal === 'function' && !compact) {
        e.preventDefault();
        window.openSupportModal();
        return;
      }
      if (href && href.startsWith('#')) return;
    }

    function getFilteredItems() {
      const q = state.search.trim();
      let base = state.activeCat === 'todos'
        ? ITEMS
        : ITEMS.filter((it) => it.category === state.activeCat);

      if (!q) return base;

      const ranked = scoreFaqs(q, {});
      const scoreMap = new Map(ranked.map((r) => [r.item.id, r.score]));
      return base
        .filter((it) => scoreMap.has(it.id))
        .sort((a, b) => (scoreMap.get(b.id) || 0) - (scoreMap.get(a.id) || 0));
    }

    function renderCategories() {
      const counts = { todos: ITEMS.length };
      ITEMS.forEach((it) => { counts[it.category] = (counts[it.category] || 0) + 1; });

      catsWrap.innerHTML = CATEGORIES.map((cat) => {
        const active = state.activeCat === cat.id;
        return `
          <button
            type="button"
            class="ks-faq-cat-btn${active ? ' is-active' : ''}"
            data-cat="${escapeHtml(cat.id)}"
            aria-pressed="${active ? 'true' : 'false'}"
          >
            <span aria-hidden="true">${escapeHtml(cat.icon)}</span>
            <span>${escapeHtml(cat.label)}</span>
            <span class="ks-faq-cat-count">${counts[cat.id] || 0}</span>
          </button>
        `;
      }).join('');
    }

    function syncToggleAllState() {
      const details = listWrap.querySelectorAll('details.ks-faq-item');
      if (!details.length) {
        toggleAllBtn.setAttribute('aria-expanded', 'false');
        toggleAllBtn.disabled = true;
        return;
      }
      toggleAllBtn.disabled = false;
      const allOpen = Array.prototype.every.call(details, (d) => d.open);
      toggleAllBtn.setAttribute('aria-expanded', allOpen ? 'true' : 'false');
    }

    function renderCta(cta, cls = 'btn btn-outline btn-sm') {
      if (!cta || !cta.label) return '';
      const dl = cta.download ? ` download="${escapeHtml(cta.download)}"` : '';
      const act = cta.action === 'support' ? ' data-open-support="true"' : '';
      return `<a href="${escapeHtml(cta.href || '#')}" class="${cls}"${dl}${act}>${escapeHtml(cta.label)}</a>`;
    }

    function renderList({ openFirst = false } = {}) {
      const allItems = getFilteredItems();
      const total = allItems.length;
      const isSearching = state.search.trim().length > 0;
      const items = isSearching ? allItems : allItems.slice(0, state.visibleCount);
      const remaining = Math.max(0, total - items.length);

      countLabel.textContent = isSearching
        ? `${total} resultado${total === 1 ? '' : 's'} para "${state.search.trim()}"`
        : (total > items.length
          ? `Mostrando ${items.length} de ${total} preguntas`
          : `Mostrando ${total} pregunta${total === 1 ? '' : 's'}`);

      if (!total) {
        const qSafe = escapeHtml(state.search.trim());
        listWrap.innerHTML = `
          <div class="ks-faqs-empty">
            <div style="font-size:26px;" aria-hidden="true">🤔</div>
            <strong style="color:var(--ks-text);">No encontramos "${qSafe}" en la lista</strong>
            <span>Probá con otra palabra o dejá que Karen Guía IA te ayude a encontrar la respuesta.</span>
            <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:center; margin-top:4px;">
              <button type="button" class="btn btn-primary btn-sm" data-ask-from-empty>💬 Preguntarle al Asistente</button>
              <button type="button" class="btn btn-outline btn-sm" data-reset-filters>Ver todas las FAQS</button>
            </div>
          </div>
        `;
        if (moreWrap) { moreWrap.hidden = true; moreWrap.innerHTML = ''; }
        syncToggleAllState();
        return;
      }

      listWrap.innerHTML = items.map((item, idx) => {
        const cat = CAT_MAP.get(item.category);
        const fb = state.feedback[item.id];
        const isOpen = openFirst && idx === 0;
        return `
          <details class="ks-faq-item" data-faq-id="${escapeHtml(item.id)}"${isOpen ? ' open' : ''}>
            <summary class="ks-faq-summary">
              <span class="ks-faq-chevron" aria-hidden="true">▾</span>
              <span class="ks-faq-qwrap">
                <span class="ks-faq-qtext">${escapeHtml(item.q)}</span>
                <span class="ks-faq-qshort">${escapeHtml(item.short)}</span>
              </span>
              ${cat ? `<span class="ks-faq-badge">${escapeHtml(cat.icon)} ${escapeHtml(cat.label)}</span>` : ''}
            </summary>
            <div class="ks-faq-body">
              ${formatRichText(item.a)}
              <div class="ks-faq-actions">
                ${renderCta(item.cta, 'btn btn-gold btn-sm')}
                <button type="button" class="ks-faq-ask-btn" data-ask-faq="${escapeHtml(item.id)}">💬 Profundizar con IA</button>
                <span class="ks-faq-feedback">
                  <span>¿Sirvió?</span>
                  <button type="button" class="ks-faq-fb-btn${fb === 'yes' ? ' is-picked' : ''}" data-fb="${escapeHtml(item.id)}" data-fb-val="yes" aria-label="Sí, me sirvió">👍</button>
                  <button type="button" class="ks-faq-fb-btn${fb === 'no' ? ' is-picked' : ''}" data-fb="${escapeHtml(item.id)}" data-fb-val="no" aria-label="No me sirvió">👎</button>
                </span>
              </div>
            </div>
          </details>
        `;
      }).join('');

      if (moreWrap) {
        if (!isSearching && total > pageSize) {
          moreWrap.hidden = false;
          if (remaining > 0) {
            moreWrap.innerHTML = `<button type="button" class="ks-faqs-more-btn" data-show-more>Ver más preguntas (${remaining} más) ↓</button>`;
          } else {
            moreWrap.innerHTML = `<button type="button" class="ks-faqs-more-btn is-less" data-show-less>Ver menos (mostrar ${pageSize}) ↑</button>`;
          }
        } else {
          moreWrap.hidden = true;
          moreWrap.innerHTML = '';
        }
      }

      syncToggleAllState();
    }

    function openAndHighlightFaq(faqId) {
      const item = ITEM_MAP.get(faqId);
      if (!item) return;

      // Resetear filtros si ocultarían la FAQ pedida
      const needsReset = (state.activeCat !== 'todos' && state.activeCat !== item.category) || state.search.trim().length > 0;
      if (needsReset) {
        state.activeCat = 'todos';
        state.search = '';
        searchInput.value = '';
        clearSearchBtn.hidden = true;
        renderCategories();
      }

      // Si la FAQ está más allá del límite inicial (5), expandir para mostrarla
      let el = listWrap.querySelector(`details[data-faq-id="${CSS.escape(faqId)}"]`);
      if (!el || needsReset) {
        const filtered = getFilteredItems();
        const idx = filtered.findIndex((x) => x.id === faqId);
        if (idx >= state.visibleCount) {
          state.visibleCount = Math.max(filtered.length, idx + 1);
        }
        renderList();
        el = listWrap.querySelector(`details[data-faq-id="${CSS.escape(faqId)}"]`);
      }

      if (!el) return;
      el.open = true;
      el.classList.remove('is-highlighted');
      void el.offsetWidth;
      el.classList.add('is-highlighted');
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      syncToggleAllState();
      setTimeout(() => el.classList.remove('is-highlighted'), 1700);
    }

    // ── CHATBOT UI ───────────────────────────────────────────────────────────
    function scrollChatBottom() {
      chatLog.scrollTop = chatLog.scrollHeight;
    }

    function appendUserMsg(text) {
      const msg = document.createElement('div');
      msg.className = 'ks-chat-msg is-user';
      msg.innerHTML = `<div class="ks-chat-bubble">${escapeHtml(text)}</div>`;
      chatLog.appendChild(msg);
      scrollChatBottom();
    }

    function appendBotMsg(res) {
      const msg = document.createElement('div');
      msg.className = 'ks-chat-msg is-bot';

      let html = '';
      if (res.type === 'answer' && Array.isArray(res.items)) {
        if (res.intro) {
          html += `<div class="ks-chat-bubble"><p>${escapeHtml(res.intro)}</p></div>`;
        }
        res.items.forEach((it) => {
          state.lastTopicId = it.id;
          state.lastCategory = it.category;
          html += `
            <div class="ks-chat-bubble">
              <p><strong>${escapeHtml(it.q)}</strong></p>
              ${formatRichText(it.a)}
            </div>
            <div class="ks-chat-card-links">
              <button type="button" class="ks-chat-action-btn" data-reveal-faq="${escapeHtml(it.id)}">Ver en FAQS ↓</button>
              ${renderCta(it.cta, 'ks-chat-action-btn is-secondary')}
            </div>
          `;
        });
      } else {
        html += `<div class="ks-chat-bubble">${formatRichText(res.text || '')}</div>`;
        if (res.type === 'fallback' || res.type === 'escalate') {
          html += `
            <div class="ks-chat-card-links">
              <a href="/soporte" class="ks-chat-action-btn" data-open-support="true">🛟 Abrir ticket de Soporte →</a>
            </div>
          `;
        }
      }

      if (res.chips && res.chips.length) {
        html += `<div class="ks-chat-chips">${res.chips.map((c) => `<button type="button" class="ks-chat-chip" data-chip="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>`;
      }

      msg.innerHTML = html;
      chatLog.appendChild(msg);
      scrollChatBottom();
    }

    function showWelcome() {
      state.lastTopicId = null;
      state.lastCategory = null;
      chatLog.innerHTML = '';
      appendBotMsg({
        type: 'text',
        text: '¡Hola! Soy **Karen Guía**. Haceme cualquier pregunta sobre planes, pagos, redes, fotos, tiendas online, Ads o el Panel de Clientes y te llevo directo a la respuesta que necesitás.',
        chips: STARTER_PROMPTS
      });
    }

    function sendUserQuestion(rawText) {
      const text = String(rawText ?? '').trim();
      if (!text) return;

      state.chatOpenCount += 1;
      appendUserMsg(text);
      chatInput.value = '';
      chatInput.style.height = 'auto';

      const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const response = analyzeMessage(text, {
        lastTopicId: state.lastTopicId,
        lastCategory: state.lastCategory
      });

      if (reduced) {
        appendBotMsg(response);
        return;
      }

      const typing = document.createElement('div');
      typing.className = 'ks-chat-typing';
      typing.setAttribute('aria-label', 'Karen Guía está escribiendo');
      typing.innerHTML = '<span></span><span></span><span></span>';
      chatLog.appendChild(typing);
      scrollChatBottom();

      const delay = Math.min(520, 260 + text.length * 4);
      setTimeout(() => {
        typing.remove();
        appendBotMsg(response);
      }, delay);
    }

    // ── EVENTOS ──────────────────────────────────────────────────────────────
    searchInput.addEventListener('input', () => {
      state.search = searchInput.value;
      clearSearchBtn.hidden = !state.search;
      renderList({ openFirst: state.search.trim().length >= 3 });
    });

    clearSearchBtn.addEventListener('click', () => {
      state.search = '';
      searchInput.value = '';
      clearSearchBtn.hidden = true;
      renderList();
      searchInput.focus();
    });

    catsWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cat]');
      if (!btn) return;
      state.activeCat = btn.dataset.cat;
      state.visibleCount = pageSize;
      renderCategories();
      renderList();
    });

    if (moreWrap) {
      moreWrap.addEventListener('click', (e) => {
        if (e.target.closest('[data-show-more]')) {
          state.visibleCount = getFilteredItems().length;
          renderList();
        } else if (e.target.closest('[data-show-less]')) {
          state.visibleCount = pageSize;
          renderList();
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }

    toggleAllBtn.addEventListener('click', () => {
      const expand = toggleAllBtn.getAttribute('aria-expanded') !== 'true';
      listWrap.querySelectorAll('details.ks-faq-item').forEach((d) => { d.open = expand; });
      syncToggleAllState();
    });

    listWrap.addEventListener('toggle', (e) => {
      if (e.target && e.target.matches('details.ks-faq-item')) syncToggleAllState();
    }, { capture: true });

    listWrap.addEventListener('click', (e) => {
      const supportLink = e.target.closest('[data-open-support]');
      if (supportLink) {
        triggerSupportAction(e, supportLink.getAttribute('href'));
        return;
      }

      const askBtn = e.target.closest('[data-ask-faq]');
      if (askBtn) {
        const it = ITEM_MAP.get(askBtn.dataset.askFaq);
        if (!it) return;
        chatCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        sendUserQuestion(it.q);
        return;
      }

      const fbBtn = e.target.closest('[data-fb]');
      if (fbBtn) {
        const id = fbBtn.dataset.fb;
        const val = fbBtn.dataset.fbVal;
        state.feedback[id] = val;
        saveFeedback(state.feedback);
        const group = fbBtn.parentElement;
        if (group) {
          group.querySelectorAll('[data-fb]').forEach((b) => {
            b.classList.toggle('is-picked', b.dataset.fbVal === val);
          });
        }
        if (val === 'no') {
          chatCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          chatInput.placeholder = 'Contame qué duda no quedó clara…';
          chatInput.focus();
        }
        return;
      }

      if (e.target.closest('[data-ask-from-empty]')) {
        const q = state.search.trim();
        chatCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        if (q) sendUserQuestion(q);
        else chatInput.focus();
        return;
      }

      if (e.target.closest('[data-reset-filters]')) {
        state.activeCat = 'todos';
        state.search = '';
        state.visibleCount = pageSize;
        searchInput.value = '';
        clearSearchBtn.hidden = true;
        renderCategories();
        renderList();
      }
    });

    chatLog.addEventListener('click', (e) => {
      const supportLink = e.target.closest('[data-open-support]');
      if (supportLink) {
        triggerSupportAction(e, supportLink.getAttribute('href'));
        return;
      }

      const revealBtn = e.target.closest('[data-reveal-faq]');
      if (revealBtn) {
        openAndHighlightFaq(revealBtn.dataset.revealFaq);
        return;
      }

      const chip = e.target.closest('[data-chip]');
      if (chip) {
        const val = chip.dataset.chip;
        if (val === 'Ir al Centro de Soporte') {
          if (typeof window.openSupportModal === 'function' && !compact) window.openSupportModal();
          else window.location.href = '/soporte';
          return;
        }
        sendUserQuestion(val);
      }
    });

    chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sendUserQuestion(chatInput.value);
    });

    // IME-safe Enter-to-submit (Shift+Enter agrega salto de línea)
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (e.isComposing || e.keyCode === 229) return;
        chatForm.requestSubmit();
      }
    });

    // Auto-altura cómoda del textarea
    chatInput.addEventListener('input', () => {
      chatInput.style.height = 'auto';
      chatInput.style.height = Math.min(98, chatInput.scrollHeight) + 'px';
    });

    resetBtn.addEventListener('click', showWelcome);

    if (jumpBtn) {
      jumpBtn.addEventListener('click', () => {
        chatCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        chatInput.focus();
      });
    }

    renderCategories();
    renderList();
    showWelcome();

    return {
      ask: sendUserQuestion,
      openFaq: openAndHighlightFaq,
      reset: showWelcome
    };
  }

  window.KSFaqsAgent = { mount, analyzeMessage, scoreFaqs };
})();
