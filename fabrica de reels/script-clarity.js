/* script-clarity.js — Textos de pantalla claros para la Fábrica de Reels.
 *
 * Regla única: en el video NUNCA se muestra una frase cortada con "…". Si un texto no entra,
 * se busca la idea completa más corta (oración o cláusula: antes de una coma, "porque", "pero"…);
 * si no hay corte natural, se muestra la oración entera (el renderer la parte en renglones).
 *
 * Universal: navegador (window.ScriptClarity) y Node (module.exports / globalThis.ScriptClarity).
 */
(root => {
  'use strict';

  const ELLIPSIS_END = /(\s*(…|\.{2,}))+[»"”')]*$/u;
  // Palabras que no pueden cerrar una frase: si queda colgando, la idea está incompleta.
  const DANGLING = new Set(('a al ante bajo con contra de del desde durante e el en entre hacia hasta la las le les lo los '
    + 'mediante mi mis muy ni o para pero por porque que se según si sin sino so sobre su sus tan te tras tu tus '
    + 'un una unas unos y cuando como cada cual donde mientras aunque nuestro nuestra nuestros nuestras este esta estos '
    + 'estas ese esa esos esas aquel es son está están hay ser me nos').split(' '));
  // Conectores donde una oración larga se puede partir sin perder sentido.
  const CLAUSE_SPLIT = /\s*[;:—–]\s+|,\s+(?!(?:no|sino|ni)\s)|\s+(?=(?:pero|porque|aunque|sino|mientras|cuando|así que|para que|ya que|y por eso|y encima|y además|y después|entonces)\s)/i;
  // Una oración que arranca así necesita su segunda parte: "Si X" solo no dice nada.
  const SUBORDINATE = /^[¿¡"'«]?\s*(si|cuando|aunque|mientras|porque|como|ya que|para que|cada vez que|apenas)\b/i;
  const FILLER = /\b(realmente|simplemente|básicamente|literalmente|absolutamente|totalmente|de verdad|en serio|hoy mismo|en este video|te cuento que|la verdad es que)\b\s*/gi;

  const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  const words = s => clean(s).split(' ').filter(Boolean);
  const bare = w => String(w || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const norm = s => clean(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

  /** ¿El texto termina en "…" / "..." o en una palabra que deja la idea colgando? */
  function isTruncated(text) {
    const s = clean(text);
    if (!s) return false;
    // Consignas para completar ("Completá la frase: Lo que más me cuesta es…") llevan "…" a propósito
    if (/complet[aá] (la|esta) frase|termin[aá] la frase|llen[aá] el espacio/i.test(s)
      && /\b(es|son|fue|ser[ií]a|era)\s*(…|\.{3})\s*["”»']?\s*$/i.test(s)) return false;
    if (ELLIPSIS_END.test(s)) return true;
    const last = words(s).pop();
    return !/[.!?»"”)]$/.test(s) && DANGLING.has(bare(last));
  }

  function stripEllipsis(text) {
    return clean(text).replace(ELLIPSIS_END, '').trim();
  }

  /** Saca palabras colgantes del final ("…para los" → "…para"→ ""), sin tocar signos de pregunta. */
  function trimDangling(list) {
    const out = list.slice();
    while (out.length > 2 && DANGLING.has(bare(out[out.length - 1]))) out.pop();
    return out;
  }

  function finish(s) {
    let t = clean(s).replace(/[\s,;:—–-]+$/u, '');
    // Cerrar signos de pregunta/exclamación abiertos
    if (/¿/.test(t) && !/\?/.test(t)) t += '?';
    if (/¡/.test(t) && !/!/.test(t)) t += '!';
    return t;
  }

  function sentences(text) {
    return clean(text).split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean);
  }

  /**
   * Frase completa para pantalla, idealmente de hasta `maxWords` palabras.
   * Orden: oración que entra → primera cláusula con sentido → sin muletillas → oración entera
   * (si no supera `hardMax`) → corte en límite de palabra sin palabras colgantes. Jamás agrega "…".
   */
  function phrase(text, maxWords = 11, opts = {}) {
    const hardMax = opts.hardMax ?? Math.max(maxWords + 6, Math.round(maxWords * 1.8));
    const minWords = opts.minWords ?? 5;
    const src = stripEllipsis(text);
    if (!src) return '';
    const first = sentences(src)[0] || src;
    const keepDot = s => (opts.keepPeriod ? s : s.replace(/\.+$/, ''));
    if (words(first).length <= maxWords) return keepDot(finish(first));

    // 1) La cláusula más larga desde el principio que entre (acumulando cláusulas enteras)
    const cuts = [...first.matchAll(new RegExp(CLAUSE_SPLIT.source, 'gi'))].map(m => m.index);
    const subordinate = SUBORDINATE.test(first);
    let best = '';
    cuts.forEach((at, n) => {
      const ws = words(first.slice(0, at));
      if (ws.length > maxWords) return;
      if (subordinate && n === 0) return; // "Si tu propuesta tiene letra chica" sin su consecuencia
      if (ws.length >= minWords && !DANGLING.has(bare(ws[ws.length - 1]))) best = ws.join(' ');
    });
    if (best) return keepDot(finish(best));

    // 2) Sin muletillas
    const lean = clean(first.replace(FILLER, ''));
    if (lean !== first && words(lean).length <= maxWords) return keepDot(finish(lean));

    // 3) La oración entera si todavía es legible
    if (words(first).length <= hardMax) return keepDot(finish(first));

    // 4) Oración muy larga: su primera idea completa (cláusula); recién si tampoco entra, corte en
    //    límite de palabra cerrando en una palabra con peso. Nunca "…".
    const idea = splitIdeas(first, hardMax)[0] || first;
    if (words(idea).length <= hardMax) return keepDot(finish(idea));
    return keepDot(finish(trimDangling(words(idea).slice(0, hardMax)).join(' ')));
  }

  /**
   * Parte un texto en ideas completas para mostrar una por vez. Nunca corta a mitad de cláusula:
   * primero por oración, después por comas/conectores; las partes muy cortas se unen a la vecina.
   */
  function splitIdeas(text, maxWords = 11, opts = {}) {
    const src = stripEllipsis(text);
    if (!src) return [];
    // Con maxParts se toman oraciones ENTERAS mientras entren: nunca queda media oración en pantalla.
    if (opts.maxParts > 0) {
      const out = [];
      for (const s of sentences(src)) {
        const ps = splitIdeas(s, maxWords);
        if (out.length && out.length + ps.length > opts.maxParts) break;
        out.push(...ps);
      }
      return out;
    }
    const parts = [];
    for (const s of sentences(src)) {
      if (words(s).length <= maxWords) { parts.push(s); continue; }
      const raw = s.split(CLAUSE_SPLIT).map(c => c.trim()).filter(Boolean);
      // Una cláusula de 1-2 palabras ("es") viaja con la siguiente: "es porque no entendió…"
      const clauses = [];
      for (let k = 0; k < raw.length; k++) {
        if (words(raw[k]).length < 3 && k < raw.length - 1) raw[k + 1] = `${raw[k]} ${raw[k + 1]}`;
        else clauses.push(raw[k]);
      }
      // "Si X, Y": la condición viaja siempre con su consecuencia
      if (SUBORDINATE.test(s) && clauses.length > 1) clauses.splice(0, 2, `${clauses[0]}, ${clauses[1]}`);
      let buf = '';
      for (const c of clauses) {
        const joined = buf ? `${buf}${/^(pero|porque|aunque|sino|mientras|cuando|así|para|ya|y|entonces)\b/i.test(c) ? ' ' : ', '}${c}` : c;
        if (buf && words(joined).length > maxWords) { parts.push(buf); buf = c; } else buf = joined;
      }
      if (buf) parts.push(buf);
    }
    // Fragmentos de 1-2 palabras ("es", "y así") se pegan a la idea siguiente (o a la anterior si es el último)
    const merged = [];
    let carry = '';
    for (const p of parts) {
      const cur = carry ? `${carry} ${p}` : p;
      carry = '';
      if (words(cur).length < 3 && !/[.!?]$/.test(cur)) { carry = cur; continue; }
      merged.push(cur);
    }
    if (carry) {
      if (merged.length) merged[merged.length - 1] = `${merged[merged.length - 1].replace(/[.]$/, '')}, ${carry}`;
      else merged.push(carry);
    }
    return merged.map(p => finish(p).replace(/\.+$/, '')).filter(Boolean);
  }

  /** Igual que phrase() pero medido en caracteres (para cajas de texto con ancho fijo). */
  function fitChars(text, maxChars = 60, opts = {}) {
    const src = stripEllipsis(text);
    if (src.length <= maxChars) return finish(src);
    const avgWord = 6.2;
    let maxWords = Math.max(3, Math.floor(maxChars / avgWord));
    let out = phrase(src, maxWords, { ...opts, hardMax: maxWords });
    while (out.length > maxChars && maxWords > 2) {
      maxWords -= 1;
      out = phrase(src, maxWords, { ...opts, hardMax: maxWords });
    }
    return out;
  }

  /**
   * Repara los textos de pantalla de un guion: cada mensaje cortado ("…") se reemplaza por la
   * versión completa del campo del que salió (problema, desarrollo, valor…), resumida sin cortes.
   */
  function repairMessages(item = {}, maxWords = 18) {
    const fields = ['problem', 'development', 'value', 'solution', 'question', 'delivery', 'application', 'bridge', 'hook2', 'reveal', 'interactionQuestion']
      .map(k => clean(item[k])).filter(Boolean);
    const fullSources = [...fields, ...sentences(item.voiceover || '')];
    const fix = m => {
      const s = clean(m);
      if (!s) return '';
      if (!isTruncated(s)) return s;
      const stem = norm(stripEllipsis(s));
      const src = stem && (fullSources.find(f => norm(f).startsWith(stem))
        || (stem.split(' ').length >= 3 ? fullSources.find(f => norm(f).includes(stem)) : null));
      const out = phrase(src || stripEllipsis(s), maxWords);
      // Consigna para completar ("Lo que más me cuesta es…"): el "…" es el espacio a llenar
      if (/\b(es|son)$/i.test(out) && /^(complet[aá] la frase:?\s*)?lo que m[aá]s\b/i.test(out)) {
        return `${/^complet/i.test(out) ? out : `Completá la frase: ${out}`}…`;
      }
      return out;
    };
    const seen = new Set();
    const dedupe = arr => arr.map(fix).filter(s => {
      const k = norm(s);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    if (Array.isArray(item.messages)) item.messages = dedupe(item.messages);
    seen.clear();
    if (Array.isArray(item.screens)) item.screens = dedupe(item.screens);
    // Portada y destacado: si quedaron cortados se rehacen desde el gancho completo
    if (item.coverText && isTruncated(item.coverText)) {
      const fromHook = phrase(item.hook || '', 6, { hardMax: 9 });
      item.coverText = fromHook && !isTruncated(fromHook) ? fromHook : stripEllipsis(item.coverText);
    }
    if (item.highlight && isTruncated(item.highlight)) {
      const ws = words(stripEllipsis(item.highlight));
      while (ws.length && DANGLING.has(bare(ws[ws.length - 1]))) ws.pop();
      item.highlight = ws.length >= 2 ? ws.join(' ') : phrase(item.hook || item.highlight, 4, { hardMax: 5 });
    }
    if (item.voiceover) item.voiceover = tidyVoiceover(item.voiceover);
    return item;
  }

  /** Voz en off: sin ".." dobles ni "?." y sin frases repetidas. */
  function tidyVoiceover(text) {
    return clean(text)
      .replace(/([?!])\s*\.+/g, '$1')
      .replace(/(?<!\.)\.\.(?!\.)/g, '.')
      .replace(/\s+([.,;:!?])/g, '$1');
  }

  /**
   * Chequeo de claridad para el control de calidad: devuelve los textos de pantalla con problemas.
   * @returns {{ ok: boolean, issues: Array<{ text: string, reason: string }> }}
   */
  function audit(texts = []) {
    const issues = [];
    for (const t of texts) {
      const s = clean(t);
      if (!s) continue;
      if (ELLIPSIS_END.test(s)) issues.push({ text: s, reason: 'termina en "…"' });
      else if (isTruncated(s)) issues.push({ text: s, reason: 'termina en una palabra colgada' });
      else if (words(s).length > 22) issues.push({ text: s, reason: 'demasiado largo para leerse en pantalla' });
    }
    return { ok: issues.length === 0, issues };
  }

  const api = Object.freeze({ isTruncated, stripEllipsis, phrase, splitIdeas, fitChars, repairMessages, tidyVoiceover, audit, words, norm });

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ScriptClarity = api;
})(typeof window !== 'undefined' ? window : globalThis);
