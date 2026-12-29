/* assistant-director.js — 🎬 Estilo «Avatar + asistente» del Director.
 *
 * El avatar / MI clon del cliente es el «pie»: abre con un gancho, da paso en la mitad (videos largos)
 * y cierra con un gesto (mano a la cámara, saludo, señalar abajo…). Entre medio, una ASISTENTE con la voz
 * gratis explica el contenido punto por punto sobre video de apoyo, con «Paso N de M» en pantalla.
 *
 *  corto ≈ 20–30 s: gancho del avatar → 3 explicaciones → cierre del avatar
 *  largo ≈ 45–70 s: gancho → 3 explicaciones → pie del avatar/clon → 3 más → cierre
 *
 * Lo usa reel-director.js (prepare con estilo «asistente», o «auto» cuando hay avatar o clon).
 * window.AssistantDirector = { LENGTHS, narrationBlocks, classifyCue, isAvatarConnector, pickCues, planTimeline, shiftWordTimings, encodeWav, prepare }
 */
(() => {
  'use strict';

  // cues: cuántas veces como máximo aparece el avatar/clon (apertura + pies entre explicaciones + cierre).
  // Antes el corto lo mostraba una sola vez (y sin frase de cierre, ni siquiera cerraba).
  const LENGTHS = {
    corto: { blocks: 3, mid: false, cues: 2, label: 'Corto (22–34 s)' },
    largo: { blocks: 4, mid: true, cues: 3, label: 'Largo (38–52 s)' }
  };
  const BLOCK_MIN_WORDS = 11;   // explicación completa, natural y concisa para reels ágiles
  const BLOCK_MAX_WORDS = 18;   // con conectores naturales sin estirar el reel de más
  const lengthOf = row => (row?.cfg?.reelLength === 'largo' ? 'largo' : 'corto');
  const ASSISTANT_VOICE = 'Kore'; // voz gratis femenina (es-AR Elena) — pedido del usuario 27/12
  const CUT_EVERY = 2.0;          // cortes ágiles cada ~2 s para sostener retención
  const VOICE_LEAD = 0.03;        // la voz arranca apenas termina el avatar o el corte anterior
  const BLOCK_PAD = 0.08;         // transición fluida sin pausas muertas
  const MAX_PLAYERS = 8;          // hasta 8 videos de apoyo únicos secuenciales (app.js reproduce solo uno a la vez y pausa los inactivos)

  const clean = s => String(s || '').replace(/\s+/g, ' ').replace(/[📩👇✅❌💾📤🚀🎁]/gu, '').trim();
  const sentences = s => clean(s).split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(x => x.split(' ').length >= 4);
  // Palabras con las que un título no puede terminar (quedaba «…solo acelera la»)
  const DANGLING = new Set(['a', 'al', 'el', 'la', 'los', 'las', 'lo', 'un', 'una', 'unos', 'unas', 'de', 'del', 'en', 'con', 'por', 'para', 'y', 'o', 'u', 'e', 'que', 'se', 'su', 'sus', 'tu', 'tus', 'mi', 'mis', 'como', 'más', 'mas', 'muy', 'sin', 'sobre', 'entre', 'hasta', 'desde', 'cuando', 'si', 'no', 'es', 'son', 'ya', 'te', 'me', 'le', 'les', 'nos', 'pero', 'porque', 'cada', 'tan', 'solo', 'sólo']);
  const STAGE_DIR_PREFIX_RE = /^(?:mostrando\s+c[oó]mo|explicando\s+c[oó]mo|mostrar|explicar|se\s+ve|aparece|en\s+pantalla\s*:?)\s+/i;
  const titleOf = (text, max = 9) => {
    const full = clean(text).replace(STAGE_DIR_PREFIX_RE, '').replace(/[.!?¿¡]+$/g, '').trim();
    // Primero la frase hasta la primera coma/punto si ya es un título completo
    const first = full.split(/[.;:!?]\s|,\s/)[0];
    let w = (first.split(' ').length >= 3 && first.split(' ').length <= max ? first : full).split(' ');
    if (w.length > max) {
      w = w.slice(0, max);
      while (w.length > 3 && DANGLING.has(w[w.length - 1].toLowerCase().replace(/[^\p{L}]/gu, ''))) w.pop();
    }
    const t = w.join(' ').replace(/[,;:]$/, '');
    if (typeof window !== 'undefined' && window.ScriptClarity) {
      const p = window.ScriptClarity.phrase(t, max);
      const pw = String(p || '').split(' ');
      // Si ScriptClarity lo vuelve a dejar colgando, se queda la versión limpia
      if (p && !DANGLING.has(pw[pw.length - 1].toLowerCase().replace(/[^\p{L}]/gu, ''))) return p;
    }
    return t;
  };
  const keyOf = s => clean(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  /**
   * Explicaciones de la asistente: [{ title (pantalla), voice (lo que dice) }].
   * Primero los bloques que escribió la IA para este formato; si no, se arman con el guion completo
   * (problema → por qué pasa → qué hacer → cómo aplicarlo → resultado), sin repetir ideas.
   */
  function narrationBlocks(row = {}, count = 3) {
    const out = [];
    const seen = new Set();
    const push = (title, voice) => {
      const v = clean(voice);
      const k = keyOf(v).slice(0, 60);
      if (!v || v.split(' ').length < 5 || seen.has(k) || out.length >= count) return;
      seen.add(k);
      // El título en pantalla sale de lo MISMO que dice la asistente (antes se tomaba la pantalla N del guion,
      // que no tenía nada que ver con la frase y el texto no coincidía con la voz)
      out.push({ title: titleOf(title || v), voice: v });
    };
    (Array.isArray(row.assistantBlocks) ? row.assistantBlocks : []).forEach(b => push(b?.title, b?.voice));
    if (out.length >= count) return out;
    // Lo que falta sale del guion completo, repartido en explicaciones de 1–3 oraciones para que cada una
    // desarrolle la idea (antes era una oración suelta por bloque y el reel terminaba sin explicar nada)
    const used = new Set(out.map(b => keyOf(b.voice).slice(0, 60)));
    // Arranca por la situación (gancho del guion) y la idea clave (hook2/bridge): el avatar abre con una frase
    // suelta ya grabada, así que si la voz no dice esto el reel nunca plantea de qué se trata
    let pool = [row.hook, row.hook2 || row.bridge, row.problem, row.development, row.value, row.delivery || row.solution, row.application, row.reveal]
      .flatMap(s => sentences(s));
    if (pool.length < 3) pool = pool.concat(sentences(row.voiceover));
    pool = pool.filter((s, k, a) => !used.has(keyOf(s).slice(0, 60)) && a.findIndex(x => keyOf(x) === keyOf(s)) === k);
    // Reparto parejo: cada explicación toma oraciones hasta su parte del guion, sin quedarse corta de bloques
    const wc = s => s.split(' ').filter(Boolean).length;
    let blocksLeft = count - out.length;
    let wordsLeft = pool.reduce((a, s) => a + wc(s), 0);
    let cur = [];
    const flush = () => { if (cur.length) { push('', cur.join(' ')); blocksLeft--; } cur = []; };
    pool.forEach((s, k) => {
      const have = wc(cur.join(' '));
      const share = Math.max(BLOCK_MIN_WORDS, (have + wordsLeft) / Math.max(1, blocksLeft));
      const mustFlush = pool.length - k <= blocksLeft - 1; // las oraciones que quedan alcanzan justo para los otros bloques
      if (cur.length && (mustFlush || have >= share || have + wc(s) > BLOCK_MAX_WORDS || cur.length >= 3)) flush();
      cur.push(s);
      wordsLeft -= wc(s);
      if (k === pool.length - 1) flush();
    });
    // Garantizar que el último bloque cierre la idea con la solución/conclusión real del guion
    const closerIdea = sentences(row.solution || row.delivery || row.application || row.reveal)[0] || '';
    if (closerIdea && out.length) {
      const ck = keyOf(closerIdea).slice(0, 40);
      const alreadyHasCloser = out.some(b => keyOf(b.voice).includes(ck));
      if (!alreadyHasCloser) {
        const lastIdx = out.length - 1;
        const lastWords = wc(out[lastIdx].voice);
        if (lastWords + wc(closerIdea) <= BLOCK_MAX_WORDS + 8) {
          out[lastIdx].voice = clean(`${out[lastIdx].voice.replace(/[.!?]+$/, '')}. ${closerIdea}`);
        } else if (out.length < count) {
          push('', closerIdea);
        } else {
          out[lastIdx] = { title: titleOf(closerIdea), voice: clean(closerIdea) };
        }
      }
    }
    // Conectores naturales entre explicaciones para que suene a una persona real contando una historia
    const HAS_CONNECTOR_RE = /^(y |pero |porque |por eso|entonces|ahora|adem[aá]s|en cambio|mientras|as[ií] que|fijate|mir[aá]|ojo|ac[aá]|lo clave|lo importante|por ejemplo|el problema|la clave|primero|segundo|tercero|al final|cuando |si )/i;
    const midConnectors = ['Por eso, ', 'En cambio, ', 'Y lo clave es esto: '];
    for (let idx = 1; idx < out.length; idx++) {
      const txt = String(out[idx].voice || '').trim();
      if (!txt || HAS_CONNECTOR_RE.test(txt) || /^[¿¡]/.test(txt)) continue;
      const prefix = idx === out.length - 1 ? 'Por eso, ' : midConnectors[(idx - 1) % midConnectors.length];
      out[idx].voice = clean(`${prefix}${txt.charAt(0).toLowerCase()}${txt.slice(1)}`);
    }
    return out;
  }

  /** Rol de un clip del avatar / clon para el montaje: gancho, arranque, pie (transición) o cierre. */
  const CLOSE_RE = /(segu[ií]me|guardalo|escrib[ií]me|coment|link|bio|nos vemos|hasta la pr[oó]xima|chau|contame|compart|me cont[aá]s|activ[aá]|ya sab[eé]s|empez[aá] hoy|esto fue todo)/i;
  const OPEN_RE = /^(mir[aá]|escuch[aá]|bueno|la verdad|¿sab[eé]s|¿viste|te cuento|prest[aá]|dejame|ojo|vamos|a ver|hoy|che|te lo digo|fijate|te voy|una cosa|esto es lo que|arranco|par[aá]|te hago|antes de|hablemos|una pregunta)/i;
  const MID_RE = /(y aparte|encima|el tema es|pasa que|o sea|por eso|entonces|y ac[aá]|ahora|por otro lado|lo segundo|lo tercero|pero|y fijate|te explico|lo mejor|adem[aá]s|volviendo|la clave|primero|despu[eé]s|no te olvides|mir[aá] lo que pasa|esto es clave|anotalo)/i;
  // Conectores del avatar (avatar-hooks-bank/_conectores.json): frases que le pasan la palabra a la asistente
  // («Te explico por qué pasa esto», «Pero ojo, hay algo más»). Solo cuentan si la frase ARRANCA así.
  const AVATAR_CONNECTOR_RE = /^(¿?y |pero |te explico|te cuento (por qu[eé]|c[oó]mo|lo que)|fijate (lo que|qu[eé]|c[oó]mo)|ahora |entonces|por eso|lo que sigue|vamos (al|a lo)|ac[aá] (viene|est[aá])|lo (importante|m[aá]s importante|que nadie)|la clave|esto es clave|adem[aá]s|el tema es|pasa que|o sea|por otro lado|lo (primero|segundo|tercero)|segu[ií] mirando|quedate|¿(por qu[eé]|c[oó]mo|qu[eé]) (pasa|se|hacer|hago))/i;
  const isAvatarConnector = text => AVATAR_CONNECTOR_RE.test(String(text || '').trim());
  /** Rol de una frase del kit por su función (avatar-phrase-kit.mjs): abre_* → gancho, giro_* → pie, cierra_* → cierre. */
  const kitRole = fn => {
    const m = /^(abre|giro|cierra)_/.exec(String(fn || ''));
    return m ? { abre: 'gancho', giro: 'pie', cierra: 'cierre' }[m[1]] : '';
  };
  function classifyCue(item = {}) {
    if (item.avatarRole === 'closer' || item.avatarCloser) return 'cierre';
    if (item.avatarRole === 'muted_broll') return 'muted_broll';
    if (item.avatarRole === 'connector') return 'pie';
    if (item.avatarRole === 'hook') return 'gancho';
    if (item.avatarRole === 'body') return 'pie';
    // Frase del kit del nicho (el servidor manda su función en avatarFn): manda la función, no cómo empieza la frase
    const fnRole = kitRole(item.avatarFn);
    if (fnRole) return fnRole;
    const text = String(item.avatarPhrase || item.clonePhrase || '').trim();
    if (!text || text.includes(' | ')) return 'otro';
    // Fragmentos incompletos («Pasa que...», «Encima...») van mejor como video hablado sin sonido bajo voz en off
    if (/\.\.\.\s*$/.test(text)) return 'muted_broll';
    // El avatar aparece también ENTRE explicaciones diciendo un conector (antes toda frase del avatar era gancho)
    if (item.avatarPhrase && AVATAR_CONNECTOR_RE.test(text)) return 'pie';
    if (item.avatarPhrase || item.isAvatarHook) return 'gancho';
    if (CLOSE_RE.test(text)) return 'cierre';
    if (OPEN_RE.test(text)) return 'arranque';
    if (MID_RE.test(text)) return 'pie';
    return 'otro';
  }

  /**
   * Elige los clips del avatar / clon: apertura (gancho del avatar o arranque del clon), pie del medio
   * (solo largo) y cierre (gesto del avatar o cierre del clon). Prioriza los menos usados.
   */
  function lookOf(x = {}) {
    if (x.avatarLookId) return `look:${x.avatarLookId}`;
    if (x.lookId) return `look:${x.lookId}`;
    if (x.avatarSceneId) return `scene:${x.avatarSceneId}`;
    if (!x.cloneLegacy && x.sharedWardrobe === true) return 'avatar';
    if (x.look === 'avatar' || x.look === 'clon') return x.look;
    if ((x.category === 'mi_clon' || x.groupId === 'folder_mi_clon' || x.isCloneVideo) && !x.avatarTalkClip) return 'clon';
    if (x.category === 'avatar' || x.groupId === 'folder_avatar' || x.isAvatarHook || x.avatarTalkClip || x.avatarPhrase) return 'avatar';
    return '';
  }

  // Reserva en memoria para que dos reels armados en el mismo lote no repitan el mismo gancho del avatar
  const recentOpeners = new Map();

  function pickCues(items = [], { length = 'corto', uses = {}, rnd = Math.random, blocks = LENGTHS[length]?.blocks || 3, fit = null, avoidOpeners = null } = {}) {
    const spec = LENGTHS[length] || LENGTHS.corto;
    // fit(frase) → {fits, score}: con guion, una frase que nombra otro tema no entra (los cierres sirven para todo)
    const fitOf = x => (fit && classifyCue(x) !== 'cierre' && String(x.avatarPhrase || x.clonePhrase || '').trim()
      ? fit(String(x.avatarPhrase || x.clonePhrase), x) : null);
    const usable = items.filter(x => x && x.url && !x.lookDisabled && x.status !== 'trashed' && x.cloneType !== 'complete' && x.avatarRole !== 'silent' && x.spokenRole !== 'silencio' && fitOf(x)?.fits !== false);
    // Pequeño bonus si el clip pertenece al kit del nicho (favorece recorridos coherentes abre → giro → cierra)
    const kitBonus = x => (x.avatarFn && /^(abre|giro|cierra)_/.test(String(x.avatarFn)) ? 0.35 : 0);
    // Balance entre encaje con el guion y usos previos para no repetir siempre la misma frase
    // Encajar mejor vale como mucho 2 usos (fit ≤ 2 × 12): la frase favorita no vuelve en cada reel
    const score = x => (Number(uses[x.url]) || 0) * 12 + rnd() * 2.5 - Math.min(2, fitOf(x)?.score || 0) * 12 - kitBonus(x);
    // Tampoco se repite la misma frase dicha en dos clips distintos
    const phraseKey = x => keyOf(x.avatarPhrase || x.clonePhrase || x.url);
    // Solo clips con UNA frase (o el gesto de cierre marcado): un video de avatar entero sin frase dura demasiado
    // Una toma sin cortar («a | b | c») dura de más y deja «|» en los subtítulos: solo si es el gesto de cierre.
    // Los fragmentos terminados en "..." (muted_broll) se reservan para superpuestos sin sonido bajo voz en off.
    const spoken = x => {
      if (x.avatarRole === 'silent' || x.spokenRole === 'silencio' || x.avatarRole === 'muted_broll') return false;
      const t = String(x.avatarPhrase || x.clonePhrase || '').trim();
      if (/\.\.\.\s*$/.test(t) && !x.avatarCloser && x.avatarRole !== 'closer') return false;
      return (Boolean(t) && !t.includes(' | ')) || x.avatarRole === 'closer' || x.avatarCloser;
    };
    const best = (roles, taken, targetLook = '', extraAvoid = null) => {
      let pool = usable.filter(x => spoken(x) && roles.includes(classifyCue(x)) && !taken.has(x.url) && !taken.has(phraseKey(x)));
      if (extraAvoid && extraAvoid.size) {
        const fresh = pool.filter(x => !extraAvoid.has(x.url) && !extraAvoid.has(phraseKey(x)));
        if (fresh.length) pool = fresh;
      }
      if (targetLook) {
        const sameLook = pool.filter(x => lookOf(x) === targetLook);
        return sameLook.sort((a, b) => score(a) - score(b))[0] || null;
      }
      return pool.sort((a, b) => score(a) - score(b))[0] || null;
    };
    const taken = new Set();
    const take = x => { if (x) { taken.add(x.url); taken.add(phraseKey(x)); } return x; };
    const opener = take(best(['gancho'], taken, '', avoidOpeners) || best(['arranque'], taken, '', avoidOpeners));
    if (!opener) return null;
    const targetLook = lookOf(opener);
    // Continuidad estricta: si el gancho tiene un look/escenario definido, no se mezclan clips de otra ropa o locación
    const strictLook = targetLook.startsWith('look:') || targetLook.startsWith('scene:');
    const pickWithLook = (roleSets) => {
      if (targetLook) {
        for (const roles of roleSets) {
          const hit = best(roles, taken, targetLook);
          if (hit) return hit;
        }
        if (strictLook) return null;
      }
      for (const roles of roleSets) {
        const hit = best(roles, taken);
        if (hit) return hit;
      }
      return null;
    };
    // Cierre: mismo look; si el look es estricto no mezcla otra ropa/locación
    const closer = take(pickWithLook([['cierre'], ['pie', 'otro'], ['gancho', 'arranque']]));
    // Pies entre explicaciones: igual, mismo look estricto
    const mids = [];
    const room = Math.max(0, Math.min(spec.cues - 1 - (closer ? 1 : 0), blocks - 1));
    while (spec.mid && mids.length < room) {
      const x = take(pickWithLook([['pie'], ['otro'], ['gancho', 'arranque']]));
      if (!x) break;
      mids.push(x);
    }
    return { opener, mids, mid: mids[0] || null, closer };
  }

  /**
   * Calcula duraciones de planos B-roll cortando en pausas reales entre palabras (rango objetivo min–max s).
   * Devuelve null si no hay al menos 4 palabras válidas con tiempos start/end para caer al corte fijo.
   */
  function pauseCutsFromWords(wordTimings = [], totalDur = 0, { min = 1.4, max = 3.8 } = {}) {
    const r2 = v => Math.round(v * 100) / 100;
    const words = (Array.isArray(wordTimings) ? wordTimings : [])
      .filter(w => w && String(w.text || '').trim() && Number.isFinite(Number(w.start)) && Number.isFinite(Number(w.end)) && Number(w.end) > Number(w.start))
      .map(w => ({ text: String(w.text).trim(), start: Number(w.start), end: Number(w.end) }))
      .sort((a, b) => a.start - b.start);
    const total = Number(totalDur) || 0;
    if (words.length < 4 || !(total > 0)) return null;
    if (total <= max) return [r2(total)];
    const cuts = [];
    for (let i = 0; i < words.length - 1; i++) {
      const gap = words[i + 1].start - words[i].end;
      const punct = /[,.;:!?]$/.test(words[i].text);
      const tCut = (words[i].end + words[i + 1].start) / 2;
      if (tCut > 0 && tCut < total) {
        cuts.push({ t: tCut, gap: Math.max(0, gap), weight: Math.max(0, gap) + (punct ? 0.25 : 0) + (gap >= 0.12 ? 0.2 : 0) });
      }
    }
    const target = (min + max) / 2;
    const segs = [];
    let cursor = 0;
    while (total - cursor > max) {
      const options = cuts.filter(c => c.t - cursor >= min && c.t - cursor <= max && total - c.t >= min);
      if (!options.length) break;
      options.sort((a, b) => (Math.abs(a.t - cursor - target) * 0.25 - a.weight) - (Math.abs(b.t - cursor - target) * 0.25 - b.weight));
      const cut = r2(options[0].t);
      segs.push(r2(cut - cursor));
      cursor = cut;
    }
    if (total - cursor > 0.05) segs.push(r2(total - cursor));
    return segs.length ? segs : null;
  }

  /**
   * Elige hasta `count` clips NATURALES del avatar/clon para usarlos SIN SONIDO bajo la voz en off:
   *  - Prioriza clips hablados reales del MISMO look (que NO se estén usando con su audio en este reel).
   *  - Prioriza fragmentos cortos (`muted_broll` / terminados en "...") y clips menos usados para rotar miles de combinaciones.
   *  - Evita los clips silenciosos viejos de gestos con las manos (`silent` / `avatarSilentDiscouraged`): solo los usa si no hay ningún otro.
   */
  function pickMutedAvatarClips(items = [], { targetLook = '', excludeUrls = new Set(), excludePhraseKeys = new Set(), uses = {}, count = 2, rnd = Math.random } = {}) {
    const blocked = new Set(excludeUrls);
    const blockedPhrases = new Set(excludePhraseKeys);
    const base = (Array.isArray(items) ? items : []).filter(x =>
      x && x.url && !x.lookDisabled && x.status !== 'trashed' && x.cloneType !== 'complete'
      && x.cloneUnit !== 'palabra' && !blocked.has(x.url)
    );
    const sameLook = targetLook ? base.filter(x => lookOf(x) === targetLook) : base;
    const pool = sameLook.length ? sameLook : (targetLook && (targetLook.startsWith('look:') || targetLook.startsWith('scene:')) ? [] : base);
    if (!pool.length) return [];

    const isOldSilent = x => x.avatarRole === 'silent' || x.spokenRole === 'silencio' || Boolean(x.avatarSilentDiscouraged);
    const natural = pool.filter(x => !isOldSilent(x) && x.avatarMutedBroll !== false);
    const candidates = natural.length ? natural : pool;

    const score = x => {
      const u = Number(uses[x.url]) || 0;
      const isFrag = x.avatarRole === 'muted_broll' || /\.\.\.\s*$/.test(String(x.avatarPhrase || x.clonePhrase || ''));
      const isBody = x.avatarRole === 'body' || x.avatarRole === 'connector';
      // Menor puntaje = mejor: menos usados primero, fragmentos cortos/body antes, gestos viejos al final
      return u * 4 + rnd() * 2.4 - (isFrag ? 3.2 : 0) - (isBody ? 1.0 : 0) + (isOldSilent(x) ? 40 : 0);
    };
    const sorted = [...candidates].sort((a, b) => score(a) - score(b));
    const picked = [];
    const seenPhrase = new Set(blockedPhrases);
    for (const x of sorted) {
      if (picked.length >= count) break;
      const pk = keyOf(x.avatarPhrase || x.clonePhrase || '');
      if (pk && seenPhrase.has(pk)) continue;
      if (pk) seenPhrase.add(pk);
      picked.push(x);
    }
    return picked;
  }

  /**
   * Decide de forma editorial qué encuadre le conviene a un bloque según lo que dice:
   * - Comparación / mito / antes-y-después → `split-side`
   * - Pregunta / tip directo / énfasis personal → `pip-editorial`
   * - Error / historia / realidad / emoción → `split-video-focus`
   * - Dato numérico / lista / paso técnico / neutro → `full-video` (sin avatar interrumpiendo)
   */
  function layoutForBlockText(text = '') {
    const s = String(text || '').toLowerCase();
    if (/\b(vs\.?|versus|antes\s+y\s+despu[eé]s|compar|mito|diferencia|en vez de|en lugar de)\b/.test(s)) return 'split-side';
    if (/[?¿]|\b(mir[aá]|ojo|fijate|tip|consejo|clave|secreto|te digo|acordate)\b/.test(s)) return 'pip-editorial';
    if (/\b(error|miedo|perder|pierd|historia|realidad|verdad|problema|cuesta|duele|frustr)\b/.test(s)) return 'split-video-focus';
    if (/\d+\s*%|\b(paso|pasos|lista|regla|reglas|checklist|n[uú]mero|porcentaje)\b/.test(s)) return 'full-video';
    return 'full-video';
  }

  /**
   * Plan de aparición del avatar sin sonido por bloque de explicación (moderado y natural):
   *  - Corto (≤4 bloques): como máximo 1 aparición (nunca en el bloque 0 si ya abrió el avatar hablando).
   *  - Largo (5+ bloques): como máximo 2 apariciones, nunca dos bloques seguidos.
   *  - Siempre deja la mayoría de los bloques como `full-video` (video de apoyo / placa editorial limpia).
   */
  function planMutedAvatarBlocks(blocks = [], { maxMuted = null, hasOpener = true, preferSide = false, seed = 0 } = {}) {
    const n = Array.isArray(blocks) ? blocks.length : 0;
    if (!n) return [];
    const cap = maxMuted == null ? (n >= 5 ? 2 : 1) : Math.max(0, Number(maxMuted) || 0);
    const out = new Array(n).fill('full-video');
    if (cap === 0) return out;

    const scored = blocks.map((b, idx) => {
      const txt = `${b?.title || ''} ${b?.voice || ''}`;
      let layout = layoutForBlockText(txt);
      if (preferSide && layout === 'full-video' && idx > 0) layout = 'split-side';
      let rank = 0;
      if (layout === 'split-side') rank = 3.2;
      else if (layout === 'pip-editorial') rank = 2.8;
      else if (layout === 'split-video-focus') rank = 2.5;
      else rank = 0.8;
      // Evitar saturar el bloque 0 justo después de que el avatar abrió hablando
      if (hasOpener && idx === 0 && n >= 2) rank -= 2.2;
      // Evitar el último bloque si es CTA / cierre directo
      if (idx === n - 1 && n >= 3) rank -= 0.6;
      // Pequeña variación por semilla para que cada reel explore distintas combinaciones
      rank += ((Math.abs(seed * 31 + idx * 17) % 100) / 100) * 0.7;
      return { idx, layout: layout === 'full-video' ? ['pip-editorial', 'split-video-focus', 'split-side'][(Math.abs(seed + idx) % 3)] : layout, rank };
    }).sort((a, b) => b.rank - a.rank);

    const chosen = [];
    for (const c of scored) {
      if (chosen.length >= cap) break;
      if (chosen.some(p => Math.abs(p - c.idx) <= 1)) continue; // nunca dos bloques seguidos
      // Evitar repetir el mismo encuadre si ya hay otro elegido
      const prevLayouts = new Set(chosen.map(p => out[p]));
      let lay = c.layout;
      if (prevLayouts.has(lay)) {
        lay = ['pip-editorial', 'split-side', 'split-video-focus'].find(x => !prevLayouts.has(x)) || lay;
      }
      out[c.idx] = lay;
      chosen.push(c.idx);
    }
    return out;
  }

  /** 5 encuadres editoriales sobrios para el avatar en silencio (alternan sin repetir dos seguidos). */
  const SILENT_AVATAR_LAYOUTS = Object.freeze(['split-50', 'split-video-focus', 'split-side', 'full-video', 'pip-editorial']);

  function pickSilentAvatarLayouts(count = 0, { preferSide = false, seed = 0 } = {}) {
    const n = Math.max(0, Number(count) || 0);
    if (!n) return [];
    const order = preferSide
      ? ['split-side', 'full-video', 'split-video-focus', 'pip-editorial', 'split-50']
      : ['split-50', 'split-video-focus', 'full-video', 'pip-editorial', 'split-side'];
    const offset = Math.abs(Math.floor(Number(seed) || 0)) % order.length;
    const rotated = order.slice(offset).concat(order.slice(0, offset));
    const out = [];
    for (let k = 0; k < n; k++) {
      let pick = rotated[k % rotated.length];
      if (out.length && pick === out[out.length - 1]) {
        pick = rotated[(k + 1) % rotated.length];
      }
      out.push(pick);
    }
    // Garantizar al menos un tramo de respiro a pantalla completa (sin avatar) en reels con >= 3 apoyos
    if (n >= 3 && !out.includes('full-video')) {
      const idx = Math.floor(n / 2);
      out[idx] = 'full-video';
    }
    return out;
  }

  function overlayForSilentLayout(layout, silentMediaIndex, { mutedTalking = false } = {}) {
    if (!(silentMediaIndex >= 0) || layout === 'full-video') return {};
    const extra = mutedTalking ? { mutedTalking: true, muted: true } : {};
    if (layout === 'split-video-focus') {
      return { overlayMedia: { type: 'video', mediaIndex: silentMediaIndex, mode: 'split', splitRatio: 0.65, position: 'bottom', role: 'silent-avatar', layout: 'split-video-focus', ...extra } };
    }
    if (layout === 'split-side') {
      return { overlayMedia: { type: 'video', mediaIndex: silentMediaIndex, mode: 'split-side', position: 'right', role: 'silent-avatar', layout: 'split-side', ...extra } };
    }
    if (layout === 'pip-editorial') {
      return { overlayMedia: { type: 'video', mediaIndex: silentMediaIndex, mode: 'pip-editorial', position: 'bottom-right', role: 'silent-avatar', layout: 'pip-editorial', ...extra } };
    }
    return { overlayMedia: { type: 'video', mediaIndex: silentMediaIndex, mode: 'split', splitRatio: 0.5, position: 'bottom', role: 'silent-avatar', layout: 'split-50', ...extra } };
  }

  /**
   * Arma la línea de tiempo. Entrada en segundos:
   *  cues: { opener:{mediaIndex,dur,text}, mid?, closer? } · blocks: [{title, dur, wordTimings?}] · fillers: [{mediaIndex, duration}]
   *  mutedAvatarPool: [{ mediaIndex, isSilent? }] (cada bloque elegido usa un clip DISTINTO, sin repetir el mismo video).
   * Devuelve { clips, beats, voiceAt: [inicio de la voz de cada bloque], total }.
   */
  const AVATAR_IN = ['none', 'crossfade', 'slide-up'];
  function planTimeline({ cues, blocks = [], fillers: fillerList = [], length = 'corto', transitions = [], onExhausted = null, silentMediaIndex = -1, mutedAvatarPool = [], preferSide = false, layoutSeed = 0, blockLayouts = null } = {}) {
    const fillers = [...fillerList];
    const clips = [];
    const beats = [];
    const voiceAt = [];
    const used = new Map();
    let t = 0;
    let fi = 0;
    const pool = Array.isArray(mutedAvatarPool) && mutedAvatarPool.length
      ? mutedAvatarPool.filter(x => x && Number.isInteger(Number(x.mediaIndex)) && Number(x.mediaIndex) >= 0)
      : (silentMediaIndex >= 0 ? [{ mediaIndex: silentMediaIndex, isSilent: true }] : []);
    const plannedBlockLayouts = Array.isArray(blockLayouts) && blockLayouts.length === blocks.length
      ? blockLayouts
      : (pool.length ? planMutedAvatarBlocks(blocks, {
          maxMuted: Math.min(pool.length, blocks.length >= 5 ? 2 : 1),
          hasOpener: Boolean(cues?.opener),
          preferSide,
          seed: layoutSeed
        }) : new Array(blocks.length).fill('full-video'));
    const mutedForBlock = new Map();
    let poolCursor = 0;
    plannedBlockLayouts.forEach((lay, bi) => {
      if (lay && lay !== 'full-video' && poolCursor < pool.length) {
        mutedForBlock.set(bi, { layout: lay, item: pool[poolCursor++] });
      }
    });
    const r2 = v => Math.round(v * 100) / 100;
    const addCue = (cue, role) => {
      if (!cue) return;
      const startIn = r2(Math.max(0, Number(cue.trimStart) || 0));
      const dur = Math.max(0.5, Number(cue.dur) || 2.5);
      // Entrada sobria del avatar: corte seco o transición suave, recortada al tramo con voz real
      const tr = clips.length && transitions.length ? AVATAR_IN[clips.length % AVATAR_IN.length] : 'none';
      clips.push({ type: 'video', mediaIndex: cue.mediaIndex, trimStart: startIn, trimEnd: r2(startIn + dur), avatar: true, avatarPhrase: 1, transition: tr, sfx: 'none', allowAvatarTransition: tr !== 'none' });
      beats.push({ kind: 'avatar', role, start: r2(t), dur: r2(dur), src: startIn, mediaIndex: cue.mediaIndex, text: '', sub: '' });
      t += dur;
    };
    const isImg = f => f?.type === 'image';
    const left = f => (isImg(f) ? Infinity : Math.max(0, (Number(f.duration) || 6) - 0.4 - (used.get(f.mediaIndex) || 0)));
    let lastFillerMediaIndex = -1;
    const fillerUses = new Map();
    const usedOnce = new Set();
    const pickKey = f => `${f.type || 'video'}:${f.mediaIndex}`;
    const hasUnusedFiller = need => {
      const minNeed = Math.min(need, 1.2);
      return fillers.some(f => !usedOnce.has(pickKey(f)) && left(f) >= minNeed);
    };
    const markFiller = f => {
      const k = pickKey(f);
      usedOnce.add(k);
      fillerUses.set(k, (fillerUses.get(k) || 0) + 1);
      lastFillerMediaIndex = f.mediaIndex;
      return f;
    };
    const nextFiller = need => {
      if (!fillers.length) return null;
      const minNeed = Math.min(need, 1.2);
      const avail = fillers.filter(f => left(f) >= minNeed);
      if (avail.length) {
        // Priorizar estrictamente apoyos que todavía NO aparecieron en el reel
        const unused = avail.filter(f => !usedOnce.has(pickKey(f)));
        if (unused.length) return markFiller(unused[0]);
        // Fallback cuando ya se usaron todos: no repetir el mismo clip dos veces seguidas
        const nonRepeat = fillers.length > 1 && lastFillerMediaIndex >= 0 ? avail.filter(f => f.mediaIndex !== lastFillerMediaIndex) : avail;
        const pool = nonRepeat.length ? nonRepeat : avail;
        pool.sort((a, b) => (fillerUses.get(pickKey(a)) || 0) - (fillerUses.get(pickKey(b)) || 0));
        return markFiller(pool[0]);
      }
      // Sin material nuevo: otra copia del video solo si está permitido (onExhausted)
      const fresh = onExhausted?.(fillers[fi % fillers.length]);
      if (fresh) { fillers.push(fresh); fi = 0; return markFiller(fresh); }
      const candidates = [...fillers].sort((a, b) => (fillerUses.get(pickKey(a)) || 0) - (fillerUses.get(pickKey(b)) || 0) || (Number(b.duration) || 0) - (Number(a.duration) || 0));
      const f = candidates.find(x => x.mediaIndex !== lastFillerMediaIndex) || candidates[0];
      if (!isImg(f)) used.set(f.mediaIndex, 0);
      return markFiller(f);
    };
    let tx = 0;
    const addBlock = (b, k, n, afterCue) => {
      let span = Math.max(1.2, Number(b.dur) || 2.5) + VOICE_LEAD + BLOCK_PAD;
      voiceAt.push(r2(t + VOICE_LEAD));
      // Cortes de B-roll sincronizados a pausas reales de la voz (1.4–3.8 s) cuando hay wordTimings válidos
      let targets = null;
      const shiftedWords = (Array.isArray(b.wordTimings) ? b.wordTimings : [])
        .filter(w => w && String(w.text || '').trim() && Number.isFinite(Number(w.start)) && Number.isFinite(Number(w.end)) && Number(w.end) > Number(w.start))
        .map(w => ({ text: String(w.text).trim(), start: Number(w.start) + VOICE_LEAD, end: Number(w.end) + VOICE_LEAD }));
      if (shiftedWords.length >= 4) {
        if (typeof window !== 'undefined' && window.NarrativeDirector?.shotsFromWords) {
          const ndShots = window.NarrativeDirector.shotsFromWords(
            [{ stage: 'BROLL', start: 0, end: span, dur: span }],
            shiftedWords,
            { profile: { shot: [1.1, 2.4] }, seed: k }
          );
          if (Array.isArray(ndShots) && ndShots.length) targets = ndShots.map(s => r2(s.dur)).filter(d => d > 0.05);
        }
        if (!targets || !targets.length) targets = pauseCutsFromWords(shiftedWords, span, { min: 1.1, max: 2.4 });
      }
      let first = true;
      let blockFiller = null;
      while (span > 0.05) {
        const want = targets && targets.length ? Math.min(span, targets[0]) : (span <= CUT_EVERY * 1.3 ? span : CUT_EVERY);
        // Si no quedan apoyos sin usar, extender el video actual del mismo bloque antes de repetir un clip viejo
        if (!first && !hasUnusedFiller(want) && blockFiller && !isImg(blockFiller) && left(blockFiller) >= 0.4) {
          const prevClip = clips[clips.length - 1];
          const prevBeat = beats[beats.length - 1];
          if (prevClip && prevBeat && prevClip.type === 'video' && prevClip.mediaIndex === blockFiller.mediaIndex) {
            const d = Math.max(0.4, Math.min(want, left(blockFiller)));
            const from = used.get(blockFiller.mediaIndex) || 0;
            used.set(blockFiller.mediaIndex, from + d);
            prevClip.trimEnd = r2(prevClip.trimEnd + d);
            prevBeat.dur = r2(prevBeat.dur + d);
            t += d;
            span -= d;
            if (targets && targets.length) { targets[0] -= d; if (targets[0] <= 0.05) targets.shift(); }
            continue;
          }
        }
        const f = nextFiller(want);
        if (!f) break;
        if (first) blockFiller = f;
        const blockMuted = mutedForBlock.get(k) || null;
        const transition = first && afterCue && blockMuted
          ? 'none'
          : (first && transitions.length ? transitions[tx++ % transitions.length] : 'none');
        let silentOv = {};
        if (first && blockMuted && f.mediaIndex !== blockMuted.item.mediaIndex) {
          silentOv = overlayForSilentLayout(blockMuted.layout, blockMuted.item.mediaIndex, { mutedTalking: !blockMuted.item.isSilent });
        }
        if (isImg(f)) {
          const minD = span < 0.5 ? Math.max(0.12, span) : 0.5;
          const d = Math.max(minD, Math.min(want, Number(f.duration) || want));
          clips.push({ type: 'image', mediaIndex: f.mediaIndex, duration: r2(d), transition, sfx: transition === 'none' ? 'none' : 'auto', allowAvatarTransition: first && afterCue, ...silentOv });
          beats.push({ kind: 'broll', block: k, start: r2(t), dur: r2(d), src: 0, mediaIndex: f.mediaIndex, text: b.title, sub: b.sub || '', voice: b.voice || '' });
          t += d;
          span -= d;
          if (targets && targets.length) { targets[0] -= d; if (targets[0] <= 0.05) targets.shift(); }
          first = false;
        } else {
          const from = used.get(f.mediaIndex) || 0;
          const minD = span < 0.5 ? Math.max(0.12, span) : 0.5;
          const d = Math.max(minD, Math.min(want, left(f) || want));
          used.set(f.mediaIndex, from + d);
          clips.push({ type: 'video', mediaIndex: f.mediaIndex, trimStart: r2(from), trimEnd: r2(from + d), muted: true, transition, sfx: transition === 'none' ? 'none' : 'auto', allowAvatarTransition: first && afterCue, ...silentOv });
          beats.push({ kind: 'broll', block: k, start: r2(t), dur: r2(d), src: r2(from), mediaIndex: f.mediaIndex, text: b.title, sub: b.sub || '', voice: b.voice || '' });
          t += d;
          span -= d;
          if (targets && targets.length) { targets[0] -= d; if (targets[0] <= 0.05) targets.shift(); }
          first = false;
        }
      }
    };
    addCue(cues?.opener, 'opener');
    const n = blocks.length;
    // Pies del avatar repartidos parejo entre las explicaciones: avatar → explica → avatar → explica …
    const mids = (Array.isArray(cues?.mids) ? cues.mids : [cues?.mid]).filter(Boolean).slice(0, Math.max(0, n - 1));
    const midAt = new Map();
    mids.forEach((c, j) => {
      let at = Math.round(((j + 1) * n) / (mids.length + 1));
      while (midAt.has(at) && at < n - 1) at++;
      if (at >= 1 && at <= n - 1 && !midAt.has(at)) midAt.set(at, c);
    });
    blocks.forEach((b, k) => {
      if (midAt.has(k)) addCue(midAt.get(k), 'mid');
      addBlock(b, k, n, k === 0 || midAt.has(k));
    });
    // Puente musical corto (2.6 s) con el popup animado de Instagram "Seguinos" justo antes del cierre hablado del avatar
    let followBridge = null;
    if (cues?.closer && fillers.length) {
      const bf = nextFiller(2.6);
      if (bf) {
        const bd = 2.6;
        const bStart = r2(t);
        if (isImg(bf)) {
          clips.push({ type: 'image', mediaIndex: bf.mediaIndex, duration: bd, transition: 'crossfade', sfx: 'none', role: 'follow-bridge' });
          beats.push({ kind: 'broll', role: 'follow-bridge', start: bStart, dur: bd, src: 0, mediaIndex: bf.mediaIndex, text: '', sub: '' });
          t += bd;
          followBridge = { start: bStart, end: r2(t), dur: bd };
        } else {
          const from = used.get(bf.mediaIndex) || 0;
          const durTotal = Number(bf.duration) || 6;
          const usableFrom = Math.max(0, durTotal - 0.3 - from);
          const actualFrom = usableFrom >= 2.0 ? from : 0;
          const clipBd = r2(Math.min(bd, Math.max(1.2, durTotal - 0.25 - actualFrom)));
          used.set(bf.mediaIndex, actualFrom + clipBd);
          clips.push({ type: 'video', mediaIndex: bf.mediaIndex, trimStart: r2(actualFrom), trimEnd: r2(actualFrom + clipBd), muted: true, transition: 'crossfade', sfx: 'none', role: 'follow-bridge' });
          beats.push({ kind: 'broll', role: 'follow-bridge', start: bStart, dur: clipBd, src: r2(actualFrom), mediaIndex: bf.mediaIndex, text: '', sub: '' });
          t += clipBd;
          followBridge = { start: bStart, end: r2(t), dur: clipBd };
        }
      }
    }
    addCue(cues?.closer, 'closer');
    return { clips, beats, voiceAt, followBridge, total: r2(t) };
  }

  /** Corre los tiempos por palabra de cada bloque a su lugar en el reel. */
  function shiftWordTimings(parts = []) {
    return parts.flatMap(({ wordTimings = [], at = 0 }) => (wordTimings || [])
      .filter(w => w && String(w.text || '').trim() && Number.isFinite(Number(w.start)))
      .map(w => ({ text: String(w.text).trim(), start: Math.round((Number(w.start) + at) * 1000) / 1000, end: Math.round((Number(w.end ?? w.start) + at) * 1000) / 1000 })));
  }

  /** WAV mono 16 bits a partir de muestras Float32 (-1..1). */
  function encodeWav(samples, sampleRate) {
    const n = samples.length;
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const str = (o, s) => { for (let k = 0; k < s.length; k++) v.setUint8(o + k, s.charCodeAt(k)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    for (let k = 0; k < n; k++) {
      const s = Math.max(-1, Math.min(1, samples[k] || 0));
      v.setInt16(44 + k * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return buf;
  }

  /* ---------- Navegador: voz, clips y armado ---------- */

  async function decode(file) {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    try { return await ac.decodeAudioData(await file.arrayBuffer()); } finally { ac.close?.().catch?.(() => {}); }
  }

  /** Una pista de voz que arranca en 0 y deja cada explicación en su segundo exacto del reel. */
  function mixVoice(parts, total) {
    const rate = parts[0].buffer.sampleRate;
    const out = new Float32Array(Math.ceil(total * rate)); // mismo largo que el reel
    for (const { buffer, at } of parts) {
      const src = buffer.getChannelData(0);
      const off = Math.round(at * rate);
      for (let k = 0; k < src.length && off + k < out.length; k++) out[off + k] += src[k];
    }
    return new File([encodeWav(out, rate)], `asistente-${Date.now().toString(36)}.wav`, { type: 'audio/wav' });
  }

  const subsFromText = (text, d) => {
    const w = clean(text).split(' ').filter(Boolean);
    if (!w.length) return [];
    const groups = [];
    for (let k = 0; k < w.length; k += 3) groups.push(w.slice(k, k + 3));
    // Evitar subtítulos huérfanos de 1 palabra (ej. «esto.», «que...»)
    if (groups.length > 1 && groups[groups.length - 1].length === 1) {
      groups[groups.length - 2].push(...groups.pop());
    }
    return groups.map((g, k) => ({ start: +(k * d / groups.length).toFixed(2), end: +((k + 1) * d / groups.length).toFixed(2), text: g.join(' ') }));
  };

  /** Detecta inicio y fin real de la voz en un clip de avatar para eliminar silencios muertos. */
  async function detectSpeechBounds(blob, fallbackDur = 2.5) {
    const rawDur = Math.max(0.5, Number(fallbackDur) || 2.5);
    const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!blob || !AC) return { trimStart: 0, trimEnd: Math.max(0.5, rawDur - 0.04) };
    let ac = null;
    try {
      ac = new AC();
      const ab = await blob.arrayBuffer();
      const buf = await ac.decodeAudioData(ab);
      const data = buf.getChannelData(0);
      const sr = buf.sampleRate || 44100;
      const dur = Number(buf.duration) || rawDur;
      const win = Math.max(1, Math.floor(sr * 0.025)); // ventanas de 25 ms
      const rmsList = [];
      let peakRms = 0;
      for (let off = 0; off < data.length; off += win) {
        let sum = 0;
        const end = Math.min(data.length, off + win);
        for (let k = off; k < end; k++) sum += data[k] * data[k];
        const rms = Math.sqrt(sum / Math.max(1, end - off));
        rmsList.push(rms);
        if (rms > peakRms) peakRms = rms;
      }
      if (peakRms < 0.012) return { trimStart: 0, trimEnd: Math.max(0.5, dur - 0.04) };
      const thr = Math.max(0.024, peakRms * 0.16);
      // Exigir 2 ventanas seguidas (50 ms) con voz real para que un clic o respiración no deje 2 s de silencio muerto
      let firstIdx = -1;
      for (let k = 0; k < rmsList.length - 1; k++) {
        if (rmsList[k] >= thr && rmsList[k + 1] >= thr * 0.85) { firstIdx = k; break; }
      }
      let lastIdx = -1;
      for (let k = rmsList.length - 1; k >= 1; k--) {
        if (rmsList[k] >= thr && rmsList[k - 1] >= thr * 0.85) { lastIdx = k; break; }
      }
      if (firstIdx < 0 || lastIdx < firstIdx) return { trimStart: 0, trimEnd: Math.max(0.5, dur - 0.04) };
      const speechStart = (firstIdx * win) / sr;
      const speechEnd = ((lastIdx + 1) * win) / sr;
      if (speechEnd - speechStart < 0.45) return { trimStart: 0, trimEnd: Math.max(0.5, dur - 0.04) };
      const trimStart = Math.max(0, Number((speechStart - 0.03).toFixed(2)));
      const trimEnd = Math.min(Number(dur.toFixed(2)), Number((speechEnd + 0.04).toFixed(2)));
      if (trimEnd - trimStart < 0.45) return { trimStart: 0, trimEnd: Math.max(0.5, dur - 0.04) };
      return { trimStart, trimEnd };
    } catch {
      return { trimStart: 0, trimEnd: Math.max(0.5, rawDur - 0.04) };
    } finally {
      try { ac?.close?.().catch?.(() => {}); } catch {}
    }
  }

  /** Recorta el silencio inicial y final del audio generado por TTS usando energía RMS (inmune a clics) para que la voz arranque al instante. */
  function trimAudioSilence(buffer, wordTimings = []) {
    if (!buffer || typeof buffer.getChannelData !== 'function') return { buffer, wordTimings, dur: Number(buffer?.duration) || 0, leadTrim: 0 };
    const sr = buffer.sampleRate || 24000;
    const src = buffer.getChannelData(0);
    if (!src || src.length < sr * 0.2) return { buffer, wordTimings, dur: Number(buffer.duration) || 0, leadTrim: 0 };
    const win = Math.max(1, Math.floor(sr * 0.02));
    const rmsList = [];
    let peakRms = 0;
    for (let off = 0; off < src.length; off += win) {
      const end = Math.min(src.length, off + win);
      let sum = 0;
      for (let k = off; k < end; k++) sum += src[k] * src[k];
      const rms = Math.sqrt(sum / Math.max(1, end - off));
      rmsList.push(rms);
      if (rms > peakRms) peakRms = rms;
    }
    if (peakRms < 0.008) return { buffer, wordTimings, dur: Number(buffer.duration) || 0, leadTrim: 0 };
    const thr = Math.max(0.012, peakRms * 0.08);
    let firstWin = -1;
    for (let k = 0; k < rmsList.length - 1; k++) {
      if (rmsList[k] >= thr && rmsList[k + 1] >= thr * 0.75) { firstWin = k; break; }
    }
    let lastWin = -1;
    for (let k = rmsList.length - 1; k >= 1; k--) {
      if (rmsList[k] >= thr && rmsList[k - 1] >= thr * 0.75) { lastWin = k; break; }
    }
    if (firstWin < 0 || lastWin < firstWin) return { buffer, wordTimings, dur: Number(buffer.duration) || 0, leadTrim: 0 };
    const leadPad = Math.floor(sr * 0.02);
    const tailPad = Math.floor(sr * 0.04);
    const startIdx = Math.max(0, firstWin * win - leadPad);
    const endIdx = Math.min(src.length, (lastWin + 1) * win + tailPad);
    if (endIdx - startIdx < Math.floor(sr * 0.15)) return { buffer, wordTimings, dur: Number(buffer.duration) || 0, leadTrim: 0 };
    const sliced = src.slice(startIdx, endIdx);
    const leadTrim = startIdx / sr;
    const dur = sliced.length / sr;
    const shifted = Array.isArray(wordTimings)
      ? wordTimings.map(w => ({ ...w, start: Math.max(0, Number(((Number(w.start) || 0) - leadTrim).toFixed(3))), end: Math.max(0.02, Number(((Number(w.end) || 0) - leadTrim).toFixed(3))) }))
      : [];
    const wrapped = { sampleRate: sr, duration: dur, numberOfChannels: 1, getChannelData: () => sliced };
    return { buffer: wrapped, wordTimings: shifted, dur, leadTrim };
  }

  /**
   * ctx (lo pasa reel-director.js): { bridge, listMedia(clientId), blobFrom(url, proxy), gatherVideos(i, need, log, opts), ownVideoIndexes(row) }
   */
  async function prepare(i, row, plan, log, ctx) {
    const b = ctx.bridge;
    const length = lengthOf(row);
    const spec = LENGTHS[length];
    if (!window.VoxPanel?.generateVoiceFile) return { ok: false, reason: 'Falta el módulo de voz (VoxStudio)' };
    const blocks = narrationBlocks(row, spec.blocks);
    if (blocks.length < 2) return { ok: false, reason: 'El guion no tiene suficiente información para la asistente' };
    const clientId = b.clientId?.();
    if (!clientId) return { ok: false, reason: 'Sin cliente: no hay avatar ni clon' };

    const items = await ctx.listMedia(clientId).catch(() => []);
    const usesKey = `ks-avatar-uses:${clientId}`;
    let uses = {};
    try { uses = JSON.parse(localStorage.getItem(usesKey) || '{}') || {}; } catch { uses = {}; }
    // Manda el conteo del servidor (igual en todas las PCs); el local solo cubre lo usado antes de refrescar el material
    for (const x of items) {
      const n = Number(x?.usageCount) || 0;
      if (x?.url && n > (Number(uses[x.url]) || 0)) uses[x.url] = n;
    }
    // Coherencia: el avatar/clon solo dice frases que encajan con este guion (o que no nombran ningún tema)
    const AA = window.AvatarAutopilot;
    const guion = AA?.guionContext ? AA.guionContext(row, blocks.flatMap(x => [x.title, x.voice])) : null;
    const fit = guion && AA.avatarPhraseFit
      ? ((phrase, item) => AA.avatarPhraseFit(phrase, guion, { universal: Boolean(item?.avatarUniversal) })) : null;
    if (!recentOpeners.has(clientId)) recentOpeners.set(clientId, new Set());
    const avoidOpeners = recentOpeners.get(clientId);
    let picked = pickCues(items, { length, uses, blocks: blocks.length, fit, avoidOpeners });
    if (!picked && fit) {
      // Respaldo: primero frases universales/neutras, después cualquier clip válido del avatar/clon menos usado
      const universals = items.filter(x => x && (x.avatarUniversal || x.avatarRole === 'closer' || x.avatarRole === 'connector'));
      picked = (universals.length ? pickCues(universals, { length, uses, blocks: blocks.length, avoidOpeners }) : null)
        || pickCues(items, { length, uses, blocks: blocks.length, avoidOpeners });
      if (picked) log?.('🧑 Ninguna frase específica encajó; uso frase universal/genérica del avatar para no dejar el reel sin avatar');
    }
    if (!picked) {
      return { ok: false, reason: 'No hay clips sueltos del avatar ni de MI clon para abrir el video' };
    }
    if (picked.opener) {
      avoidOpeners.add(picked.opener.url);
      const ok = keyOf(picked.opener.avatarPhrase || picked.opener.clonePhrase || '');
      if (ok) avoidOpeners.add(ok);
    }
    const cueItems = [picked.opener, ...picked.mids, picked.closer].filter(Boolean);
    log?.(`🧑 Pie del avatar/clon: ${cueItems.map(x => `"${x.avatarPhrase || x.clonePhrase || 'gesto de cierre'}"`).join(' → ')}`);

    // Evitar que la asistente repita lo que acaba de decir el avatar y asegurar que el gancho esté cubierto
    const normTokens = s => new Set(keyOf(s).split(' ').filter(w => w.length > 2));
    const phraseOverlap = (a, b) => {
      const A = normTokens(a), B = normTokens(b);
      if (!A.size || !B.size) return 0;
      let shared = 0;
      for (const w of A) if (B.has(w)) shared++;
      return shared / Math.min(A.size, B.size);
    };
    const cuePhrases = cueItems.map(x => String(x.avatarPhrase || x.clonePhrase || '').trim()).filter(Boolean);
    for (let k = blocks.length - 1; k >= 0; k--) {
      if (blocks.length <= 2) break;
      if (cuePhrases.some(cp => phraseOverlap(blocks[k].voice, cp) >= 0.6)) {
        blocks.splice(k, 1);
      }
    }
    const hookText = clean(row.hook || '');
    if (hookText && hookText.split(' ').length >= 3) {
      const openerCoversHook = cuePhrases[0] ? phraseOverlap(hookText, cuePhrases[0]) >= 0.55 : false;
      const firstCoversHook = blocks[0] ? phraseOverlap(hookText, blocks[0].voice) >= 0.55 : false;
      if (!openerCoversHook && !firstCoversHook) {
        blocks[0] = {
          ...blocks[0],
          title: titleOf(hookText, 9),
          voice: clean(`${hookText.replace(/[.!?]+$/, '')}. ${blocks[0].voice}`)
        };
      }
    }

    // Voz de la asistente: una por explicación (voz gratis), para saber cuánto dura cada una
    const voice = row.cfg?.assistantVoice || ASSISTANT_VOICE;
    const voiced = [];
    for (let k = 0; k < blocks.length; k++) {
      log?.(`🎙️ Asistente grabando la explicación ${k + 1}/${blocks.length}…`);
      // La voz gratis a veces corta la conexión a mitad de frase: se reintenta antes de dar el reel por perdido
      let file = null, lastErr = null;
      const voiceStyle = row.cfg?.assistantVoiceStyle || 'Tono natural, conversacional, cercano y humano, como una persona real hablando a cámara con claridad.';
      for (let a = 0; a < 3 && !file; a++) {
        try { file = await window.VoxPanel.generateVoiceFile(blocks[k].voice, voice, voiceStyle, { provider: row.cfg?.assistantVoiceProvider === 'gemini' ? 'gemini' : 'free' }); }
        catch (err) {
          lastErr = err;
          log?.(`🎙️ La voz se cortó (intento ${a + 1}/3), reintento la explicación ${k + 1}…`);
          await new Promise(r => setTimeout(r, 1200 * (a + 1)));
        }
      }
      if (!file) throw lastErr || new Error('La voz gratis no respondió');
      const rawBuf = await decode(file);
      let trimmed = trimAudioSilence(rawBuf, file.wordTimings || []);
      // Garantía extra: si el primer sello de palabra arranca después de 0.22 s, recortar ese silencio inicial directo
      const firstWordStart = Number(trimmed.wordTimings?.[0]?.start);
      if (Number.isFinite(firstWordStart) && firstWordStart > 0.22 && firstWordStart < (trimmed.dur - 0.3)) {
        const sr = trimmed.buffer.sampleRate || 24000;
        const cutSec = Math.max(0, firstWordStart - 0.03);
        const cutIdx = Math.floor(cutSec * sr);
        const oldData = trimmed.buffer.getChannelData(0);
        if (cutIdx > 0 && oldData.length - cutIdx > Math.floor(sr * 0.25)) {
          const sliced = oldData.slice(cutIdx);
          const newDur = sliced.length / sr;
          trimmed = {
            buffer: { sampleRate: sr, duration: newDur, numberOfChannels: 1, getChannelData: () => sliced },
            dur: newDur,
            leadTrim: (trimmed.leadTrim || 0) + cutSec,
            wordTimings: trimmed.wordTimings.map(w => ({
              ...w,
              start: Math.max(0, Number(((Number(w.start) || 0) - cutSec).toFixed(3))),
              end: Math.max(0.02, Number(((Number(w.end) || 0) - cutSec).toFixed(3)))
            }))
          };
        }
      }
      voiced.push({ buffer: trimmed.buffer, wordTimings: trimmed.wordTimings, dur: trimmed.dur });
    }

    // Apoyo: imágenes del reel/biblioteca como primera clase (no consumen MAX_PLAYERS), luego videos propios,
    // clip `silent` del cliente (silenciado dentro del cupo) y recién después stock.
    const libImages = b.images?.() || [];
    const seenImg = new Set();
    const imageFillers = [];
    const pushImgFiller = idx => {
      const n = Number(idx);
      if (!Number.isInteger(n) || n < 0 || seenImg.has(n) || !libImages[n]) return;
      seenImg.add(n);
      imageFillers.push({ type: 'image', mediaIndex: n, duration: 2.8 });
    };
    // Solo imágenes que el usuario haya puesto explícitamente en ESTE reel (no arrastrar fotos sueltas de otros reels)
    (Array.isArray(row.clips) ? row.clips : []).forEach(c => { if (c?.type === 'image') pushImgFiller(c.mediaIndex); });

    // Sin pantalla dividida muda por defecto (antes mezclaba mitad Pixabay + mitad avatar en silencio).
    // Solo se activa si el usuario lo pide explícitamente en la configuración del reel.
    const maxMutedWanted = row.cfg?.allowMutedAvatarSplit === true ? (spec.blocks >= 5 ? 2 : 1) : 0;
    const allClientMedia = typeof ctx.listAllMedia === 'function' ? await ctx.listAllMedia(clientId).catch(() => items) : items;
    const targetLook = picked?.opener ? lookOf(picked.opener) : '';
    const usedCueUrls = new Set(cueItems.map(c => c.url).filter(Boolean));
    const usedCuePhrases = new Set(cueItems.map(c => keyOf(c.avatarPhrase || c.clonePhrase || '')).filter(Boolean));
    const mutedAvatarItems = pickMutedAvatarClips(allClientMedia, {
      targetLook,
      excludeUrls: usedCueUrls,
      excludePhraseKeys: usedCuePhrases,
      uses,
      count: maxMutedWanted
    });
    const mutedAvatarPool = [];
    for (const mItem of mutedAvatarItems) {
      try {
        const blob = await ctx.blobFrom(mItem.url, '/api/agency/admin/media-proxy');
        const fname = `avatar-muted-${String(mItem.filename || 'clip.mp4').replace(/^avatar-/i, '')}`;
        const [mIx] = await b.addVideos([new File([blob], fname, { type: 'video/mp4' })]);
        if (Number.isInteger(mIx) && b.videos()[mIx]) {
          const mv = b.videos()[mIx];
          const isOldSilent = mItem.avatarRole === 'silent' || mItem.spokenRole === 'silencio';
          mv.isAvatar = true;
          mv.mutedTalking = !isOldSilent;
          if (isOldSilent) { mv.avatarRole = 'silent'; mv.spokenRole = 'silencio'; }
          mutedAvatarPool.push({ mediaIndex: mIx, url: mItem.url, item: mItem, isSilent: isOldSilent });
          log?.(`🧑 Video de apoyo del avatar (sin sonido, distinto): "${mItem.avatarPhrase || mItem.filename || 'clip'}"`);
        }
      } catch (_) {}
    }
    const maxVideoFill = Math.max(blocks.length, Math.min(blocks.length + 2, MAX_PLAYERS));
    const targetFillers = Math.max(4, Math.min(blocks.length, 6));
    let fillIdx = ctx.ownVideoIndexes(row).filter(ix => !window.AvatarAutopilot?.isAvatarVideo(b.videos()[ix]));
    const phrases = blocks.map(x => x.title || x.voice);
    const missingVideos = Math.max(0, maxVideoFill - fillIdx.length);
    if (missingVideos > 0) {
      const extra = await ctx.gatherVideos(i, missingVideos, log, { ignoreOwn: true, phrases }).catch(() => []);
      extra.forEach(ix => { if (!fillIdx.includes(ix)) fillIdx.push(ix); });
    }
    const videoFillers = fillIdx.slice(0, maxVideoFill).map(ix => ({
      type: 'video',
      mediaIndex: ix,
      duration: Number(b.videos()[ix]?.duration) || 6
    }));
    const fillers = [...imageFillers, ...videoFillers];
    if (!fillers.length) return { ok: false, reason: 'Sin video de apoyo para las explicaciones' };

    // Clips del avatar / clon al reel (con recorte automático de silencio inicial y final)
    const files = [];
    const cueBlobs = [];
    for (const x of cueItems) {
      const blob = await ctx.blobFrom(x.url, '/api/agency/admin/media-proxy');
      cueBlobs.push(blob);
      files.push(new File([blob], `avatar-${String(x.filename || 'cliente.mp4').replace(/^avatar-/i, '')}`, { type: 'video/mp4' }));
    }
    const ixs = await b.addVideos(files);
    const cueBounds = [];
    for (let k = 0; k < cueItems.length; k++) {
      const x = cueItems[k];
      const v = b.videos()[ixs[k]];
      if (v) { v.isAvatar = true; v.singlePhrase = true; v.avatarPhrase = x.avatarPhrase || x.clonePhrase || ''; }
      const rawDur = Number(v?.duration) || 2.5;
      const bounds = await detectSpeechBounds(cueBlobs[k], rawDur);
      cueBounds.push(bounds);
      if (rawDur - (bounds.trimEnd - bounds.trimStart) >= 0.45) {
        log?.(`✂️ Avatar recortado sin silencio: ${bounds.trimStart.toFixed(2)}–${bounds.trimEnd.toFixed(2)} s (de ${rawDur.toFixed(2)} s)`);
      }
    }
    const cueOf = x => {
      if (!x) return null;
      const ci = cueItems.indexOf(x);
      const ix = ixs[ci];
      const bd = cueBounds[ci] || { trimStart: 0, trimEnd: Math.max(0.5, (Number(b.videos()[ix]?.duration) || 2.5) - 0.04) };
      const dur = Math.max(0.5, Number((bd.trimEnd - bd.trimStart).toFixed(2)));
      return { mediaIndex: ix, trimStart: bd.trimStart, trimEnd: bd.trimEnd, dur, text: x.avatarPhrase || x.clonePhrase || '' };
    };
    const cues = { opener: cueOf(picked.opener), mids: picked.mids.map(cueOf).filter(Boolean), closer: cueOf(picked.closer) };
    log?.(`🧑 El avatar aparece ${cueItems.length} ${cueItems.length === 1 ? 'vez' : 'veces'} entre ${blocks.length} explicaciones`);

    // Corte seco por defecto; transición editorial suave ocasional
    const transitions = ['none', 'crossfade', 'slide-up'];
    let copies = 0;
    const onExhausted = fillers.length < 2
      ? (f => {
          if (!f || copies >= 2 || typeof b.cloneVideo !== 'function') return null;
          const ix = b.cloneVideo(f.mediaIndex);
          if (!Number.isInteger(ix)) return null;
          copies++;
          return { mediaIndex: ix, duration: Number(b.videos()[ix]?.duration) || f.duration };
        })
      : null;
    const preferSide = /\b(vs\.?|versus|antes\s+y\s+despu[eé]s|compar)/i.test(`${row.hook || ''} ${row.problem || ''} ${row.development || ''}`);
    const tl = planTimeline({
      cues,
      blocks: blocks.map((bl, k) => ({ title: bl.title, voice: bl.voice, dur: voiced[k].dur, wordTimings: voiced[k].wordTimings })),
      fillers,
      length,
      transitions,
      onExhausted,
      mutedAvatarPool,
      preferSide,
      layoutSeed: i + (Number(row.__buildNonce) || 0)
    });
    const parts = voiced.map((v, k) => ({ buffer: v.buffer, at: tl.voiceAt[k], wordTimings: v.wordTimings }));
    const voiceFile = mixVoice(parts, tl.total);
    const wordTimings = shiftWordTimings(parts);

    const subs = {};
    [cues.opener, ...cues.mids, cues.closer].filter(Boolean).forEach(c => { if (c.text) subs[c.mediaIndex] = subsFromText(c.text, c.dur); });
    // Si algo falla al cargar la voz, la fila vuelve a como estaba
    const before = { clips: row.clips, directorPlan: row.directorPlan, cfg: row.cfg, avatarMode: row.avatarMode };
    row.clips = tl.clips;
    row.avatarMode = true;
    const hookBannerText = titleOf(row.hook || '', 9);
    row.directorPlan = { style: 'asistente', length, editable: true, hookSource: row.hook || '', hookBannerText, keyword: plan.keyword, beats: tl.beats, subs, total: tl.total, blocks,
      followBridge: tl.followBridge || null,
      _syncDebug: { openerDur: cues.opener?.dur || 0, voiceAt: tl.voiceAt, voicedDurs: voiced.map(v => Number(v.dur.toFixed(2))), blockCount: blocks.length, total: tl.total },
      voiceSpans: tl.voiceAt.map((at, k) => ({ at, dur: Math.round(voiced[k].dur * 100) / 100 })), renderReady: true };
    // Motion 3D, textos y formas SOLO en tramos de apoyo (broll), nunca sobre la cara del avatar
    const brollArt = window.DirectorDesign?.buildBroll?.(row, tl.beats, i, { keyword: plan.keyword }) || { fx: [], stickers: [], sfx: [] };
    const avatarRanges = tl.beats.filter(b => b?.kind === 'avatar').map(b => [Number(b.start) || 0, (Number(b.start) || 0) + (Number(b.dur) || 0)]);
    const overAvatar = (start, dur) => {
      const s0 = Number(start) || 0;
      const e0 = s0 + Math.max(0.1, Number(dur) || 0.1);
      return avatarRanges.some(([as, ae]) => s0 < ae - 0.02 && e0 > as + 0.02);
    };
    const safeFx = (brollArt.fx || []).filter(f => f && !overAvatar(f.start, f.duration ?? f.dur ?? 2.5)).slice(0, 2);
    // Popup animado de Instagram "Seguinos" en el puente musical previo al cierre del avatar
    const followFx = [];
    if (tl.followBridge && window.DynamicFX?.createEffect) {
      const ctxInfo = window.ReelStudio?.state?.clientContext || {};
      const brandLabel = String(ctxInfo.businessName || ctxInfo.name || row.brand || 'Seguinos para más').trim().slice(0, 28);
      const rawHandle = String(ctxInfo.instagramHandle || ctxInfo.handle || row.handle || '').trim();
      const handleLabel = rawHandle ? (rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`) : '@seguinos';
      const fEff = window.DynamicFX.createEffect('instagram-follow', {
        start: tl.followBridge.start,
        duration: tl.followBridge.dur,
        x: 0.5,
        y: 0.5,
        scale: 1.0,
        theme: 'dark',
        badge: 'INSTAGRAM',
        title: 'SEGUIME PARA MÁS',
        value: handleLabel,
        subtitle: brandLabel
      });
      if (fEff) {
        Object.assign(fEff, { auto: true, autoDirector: true, autoFollowPopup: true, keepInEditorial: true, editorialMotion: true });
        followFx.push(fEff);
      }
    }
    const safeStickers = [];
    const spacedSfx = [];
    for (const sf of [...(brollArt.sfx || [])].sort((a, b2) => (Number(a?.time) || 0) - (Number(b2?.time) || 0))) {
      if (!sf || spacedSfx.length >= 3) continue;
      if (!spacedSfx.length || (Number(sf.time) || 0) - (Number(spacedSfx[spacedSfx.length - 1].time) || 0) >= 3.5) spacedSfx.push(sf);
    }
    // Diseño limpio: sin badges «CLAVE N» ni líneas brillantes encimadas sobre el título y los subtítulos
    // Apertura limpia: sin cartel sobre la cara del avatar (el hook ya se comunica con la voz y los subtítulos)
    const hookExtras = [];
    const autoKs = [];
    row.cfg = {
      // beatsOn: false y templateSegments: [] → sin carteles viejos ni pantallas blancas/rosas vacías encima de la voz y subtítulos
      ...(row.cfg || {}), director: true, interleaveTemplate: false, templateSegments: [], speed: 1, beatsOn: false, beats: [],
      dynamicFx: [...(row.cfg?.dynamicFx || []).filter(f => f && !f.auto && !f.autoDirector), ...safeFx, ...followFx],
      ksElements: [...(row.cfg?.ksElements || []).filter(e => e && !e.auto && !e.autoDirector), ...autoKs],
      stickers: [...(row.cfg?.stickers || []).filter(st => !st.auto && !st.autoDirector), ...safeStickers],
      extraTexts: [...(row.cfg?.extraTexts || []).filter(x => !x.autoRevealStage && !x.autoHookBanner), ...hookExtras],
      customSfx: [...(row.cfg?.customSfx || []).filter(x => !x.auto && !x.autoFx && !x.autoDirector), ...spacedSfx],
      lastDirectorStyle: 'asistente'
    };
    delete row.cfg.durationMode;
    delete row.cfg.layoutSig;
    // Voz de la asistente + subtítulos palabra por palabra en el mismo reloj del reel
    let voiceOk = false;
    try { voiceOk = await window.StudioAudio?.setGeneratedVoiceAndSubtitles?.(i, { file: voiceFile, scriptText: blocks.map(x => x.voice).join(' '), wordTimings }); } catch (_) { voiceOk = false; }
    if (!voiceOk) {
      Object.assign(row, before);
      return { ok: false, reason: 'No pude cargar la voz de la asistente en el reel' };
    }
    row.voiceWordTimings = wordTimings;
    const usedAllAvatarItems = [...cueItems, ...mutedAvatarPool.map(m => m.item).filter(Boolean)];
    usedAllAvatarItems.forEach(x => { uses[x.url] = (Number(uses[x.url]) || 0) + 1; });
    try { localStorage.setItem(usesKey, JSON.stringify(uses)); } catch {}
    // Registrar uso en servidor (una sola verdad entre PCs y la Fábrica) sin bloquear el render
    try {
      const onBridge = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
      const tok = (onBridge ? localStorage.getItem('karen_admin_bridge_token') : '') || localStorage.getItem('karen_admin_token') || '';
      fetch(`/api/agency/admin/clients/${encodeURIComponent(clientId)}/media/usage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
        body: JSON.stringify({ uploadIds: usedAllAvatarItems.map(x => x.id).filter(Boolean), urls: usedAllAvatarItems.map(x => x.url).filter(Boolean) })
      }).catch(() => {});
    } catch {}
    await b.autoMusic?.(row.topicId || row.topic || '');
    // Botón de acción limpio al cierre en zona inferior segura (arriba de la descripción, sin tapar la cara)
    const closerBeat = tl.beats.filter(x => x.kind === 'avatar' && x.role === 'closer').pop();
    const btnStart = closerBeat ? closerBeat.start : Math.max(1, Number((tl.total - 3.8).toFixed(2)));
    try { window.KSLayer?.autoAccents?.(row, tl.total, { badge: false, buttonY: 0.72, buttonStart: btnStart }); } catch (_) {}
    b.refresh(i);
    return { ok: true, total: tl.total, style: 'asistente', wordTimings };
  }

  const api = { LENGTHS, SILENT_AVATAR_LAYOUTS, lengthOf, narrationBlocks, classifyCue, isAvatarConnector, pickCues, pickMutedAvatarClips, layoutForBlockText, planMutedAvatarBlocks, pickSilentAvatarLayouts, overlayForSilentLayout, pauseCutsFromWords, planTimeline, shiftWordTimings, encodeWav, trimAudioSilence, prepare };
  if (typeof window !== 'undefined') window.AssistantDirector = Object.freeze(api);
  if (typeof globalThis !== 'undefined') globalThis.__AssistantDirectorForTests = api;
})();
