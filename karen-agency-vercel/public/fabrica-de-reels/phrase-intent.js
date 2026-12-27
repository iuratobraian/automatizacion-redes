/* Intención de una frase: el Director «entiende» lo que se dice antes de elegir transición, sticker o cierre.
 *
 * Antes las transiciones rotaban por índice, el sticker del gancho salía al azar (WOW!/BOOM! aunque la frase fuera
 * una pregunta) y la pantalla de cierre podía pedir «Comentá» mientras el avatar decía «Seguime». Acá cada frase se
 * clasifica (pregunta, número, error, giro, contraste, lista, acción de guardar/comentar/seguir) y eso decide:
 *  - transitionFor: corte seco por defecto (como un editor profesional); transición con motivo solo al entrar a un
 *    apoyo que lo pide, nunca sobre el avatar (se ve entero y quieto), sin repetir y espaciadas ≥ 3 s.
 *  - hookStickerFor: el emoji vivo del gancho acompaña lo que se dice; si la frase no pide nada, no va sticker.
 *  - ctaFromCloser: la pantalla de cierre pide lo mismo que dijo el avatar al cerrar.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PhraseIntent = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

  const RULES = [
    ['accion_comentar', /\b(comenta|comentame|escribi|escribime|dejame .*coment|te leo|mandame|contame)\b/],
    ['accion_guardar', /\b(guarda(lo|la|te)?|guardalo|guardate|agendalo|anotalo)\b/],
    ['accion_seguir', /\b(segui(me)?|seguime|suscribi|activa la campan)/],
    // «3 errores que…» es una lista (se cuenta), no un error suelto: va antes
    ['lista', /\b(\d+\s+(pasos|cosas|errores|claves|tips|reglas|formas)|primero|segundo|tercero|paso \d)\b/],
    ['error', /\b(error|errores|no hagas|deja de|nunca|cuidado|ojo|peligro|riesgo|perdes|perdi|pierde|pierden|quema|fall)/],
    ['contraste', /\b(vs|versus|en vez de|antes y despues|antes .* ahora|mientras (que )?|la diferencia|no es .* es)\b/],
    ['numero', /(\d+[\d.,]*\s*(%|por ciento|usd|dolares|pesos|k\b|mil|veces|dias|meses|anos))|\$\s?\d|\b\d{2,}\b/],
    ['giro', /^(pero|y |ahora|entonces|por eso|te explico|fijate|el tema es|pasa que|o sea|la clave|lo que nadie|aca viene|nadie te (dice|explica|cuenta))/],
    ['pregunta', /[?¿]|^(por que|como|que pasa|sabias|alguna vez|vos)\b/]
  ];

  /** Clasifica una frase. Devuelve el primer tipo que encaja o 'neutral'. */
  function intentOf(text) {
    const s = norm(text);
    if (!s) return 'neutral';
    for (const [kind, re] of RULES) if (re.test(s)) return kind;
    return 'neutral';
  }

  // Qué transición editorial limpia pide cada intención al ENTRAR a un apoyo.
  // Corte seco ('none') es el estándar; solo cambios narrativos claros usan fade/slide sobrio.
  const TX_BY_INTENT = {
    giro: ['slide-up', 'crossfade'],
    numero: ['crossfade', 'slide-up'],
    error: ['fade-black', 'crossfade'],
    contraste: ['slide-up', 'crossfade'],
    lista: ['slide-up', 'crossfade'],
    pregunta: ['crossfade', 'fade-black'],
    accion_comentar: ['slide-up', 'crossfade'],
    accion_guardar: ['crossfade', 'slide-up'],
    accion_seguir: ['crossfade', 'slide-up']
  };
  // Frases neutras: SIEMPRE corte seco ('none'). Cero rotación aleatoria de transiciones.
  const TX_NEUTRAL = [];
  const FLASHY_GAP_S = 4.5;

  /**
   * Transición para entrar al clip actual.
   * @param {object} o
   * @param {boolean} o.toAvatar   el clip que entra es el avatar → siempre corte seco (se ve entero y quieto)
   * @param {string}  o.text       lo que se dice/muestra en el clip que entra (o la frase del avatar que lo presenta)
   * @param {string}  o.prev       transición anterior (no se repite)
   * @param {number}  o.at         segundo en que entra el clip
   * @param {number}  o.lastFlashyAt segundo de la última transición con efecto (−∞ si no hubo)
   * @param {string[]} o.allowed   transiciones que existen en este estilo
   * @param {number}  o.index      número de corte
   */
  function transitionFor({ toAvatar = false, text = '', prev = '', at = 0, lastFlashyAt = -Infinity, allowed = [], index = 1 } = {}) {
    if (toAvatar) return 'none';
    if (Number(at) - Number(lastFlashyAt) < FLASHY_GAP_S) return 'none';
    const ok = new Set(allowed);
    const wish = TX_BY_INTENT[intentOf(text)] || TX_NEUTRAL;
    if (!wish.length) return 'none';
    const pick = wish.find(t => ok.has(t) && t !== prev);
    return pick || 'none';
  }

  /** Recorre los cortes de un reel y devuelve una transición por clip (la del primero es 'none'). */
  function planTransitions(cuts = [], allowed = []) {
    let prev = '', lastFlashyAt = -Infinity;
    return cuts.map((c, index) => {
      if (index === 0) return 'none';
      const tx = transitionFor({ ...c, prev, lastFlashyAt, allowed, index });
      if (tx !== 'none') { prev = tx; lastFlashyAt = Number(c.at) || 0; }
      return tx;
    });
  }

  const HOOK_STICKERS = {
    pregunta: ['think-tilt', '🤔'],
    error: ['alert-shake', '⚠️'],
    numero: ['mind-blown', '🤯'],
    contraste: ['eyes-look', '👀'],
    giro: ['eyes-look', '👀'],
    lista: ['eyes-look', '👀']
  };

  /** Sticker del gancho: apagado por defecto (estética editorial limpia, sin emojis automáticos). */
  function hookStickerFor(text, { allowEmoji = false } = {}) {
    if (!allowEmoji) return null;
    return HOOK_STICKERS[intentOf(text)] || null;
  }

  /**
   * Cierre coherente con lo que dijo el avatar al cerrar. Devuelve null si la frase no pide una acción clara
   * (entonces el Director usa su cierre de siempre).
   */
  function ctaFromCloser(text, keyword = '') {
    const kind = intentOf(text);
    const kw = String(keyword || '').trim();
    if (kind === 'accion_comentar') {
      return kw
        ? { kind: 'comentar', hook: `Comentá «${kw}»`, reveal: 'y te lo mando por mensaje' }
        : { kind: 'comentar', hook: 'Te leo en comentarios', reveal: 'Contame tu caso 👇' };
    }
    if (kind === 'accion_guardar') return { kind: 'guardar', hook: 'Guardá este video', reveal: 'para tenerlo a mano cuando lo necesites 📌' };
    if (kind === 'accion_seguir') return { kind: 'seguir', hook: 'Seguime para más', reveal: 'Contenido nuevo cada semana' };
    return null;
  }

  return { intentOf, transitionFor, planTransitions, hookStickerFor, ctaFromCloser, FLASHY_GAP_S };
});
