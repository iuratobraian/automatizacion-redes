/**
 * clone-auto-talks.mjs — Charlas automáticas de MI clon (una por día).
 * El bot elige un tema del nicho que todavía no se habló, le pide a la IA un guion corto y natural
 * (frases de ~3 s) y lo deja como charla para que el puente la grabe con Gemini y la una.
 * Cada charla suma clips al «vocabulario» del clon: cuantas más frases grabadas, más natural suena
 * y menos tomas nuevas hacen falta. Acá solo hay lógica pura (sin base de datos ni red) para probarla.
 */
import { clonePhraseKey } from './clone-video.mjs';
import { CLONE_TALK_BANK, findBankTalk, isAvatarTalkClip, clipPhraseText } from './clone-talks.mjs';
import { normalizeAvatarNiche } from './avatar-hooks.mjs';

/** Hora local desde la que corre la charla del día (antes no, para no pisar la madrugada). */
const envHour = Number(process.env.CLONE_AUTO_TALK_HOUR);
export const AUTO_TALK_HOUR = Number.isInteger(envHour) && envHour >= 0 && envHour <= 23 ? envHour : 10;
/** Frases grabadas a partir de las cuales consideramos que el clon ya tiene "contexto" suficiente. */
export const AUTO_TALK_CONTEXT_GOAL = 150;
export const AUTO_TALK_MIN_PHRASES = 6;
export const AUTO_TALK_MAX_PHRASES = 12;

/** Temas de reserva por nicho, por si el cliente todavía no tiene dossier del nicho. */
const NICHE_TOPICS = {
  trading: ['El error que más cuentas vacía', 'Gestión de riesgo explicada fácil', 'Por qué entrar tarde te hace perder', 'La psicología detrás de cada operación', 'Cómo armar un plan de trading simple'],
  estetica: ['La rutina de piel que sí funciona', 'Mitos de los tratamientos faciales', 'Qué hacer antes y después de un tratamiento', 'Errores comunes al cuidar tu rostro', 'Cómo elegir un buen centro de estética'],
  marketing: ['Por qué tus reels no venden', 'Cómo armar ganchos que frenen el scroll', 'Errores al publicar sin estrategia', 'Cómo convertir seguidores en clientes', 'Qué publicar cuando no tenés ideas'],
  gastronomia: ['El secreto del plato más pedido', 'Cómo elegimos nuestros ingredientes', 'Errores al pedir en un restaurante', 'La historia detrás de la cocina', 'Qué hace distinto a un buen café'],
  fitness: ['El error que frena tus resultados', 'Cómo entrenar con poco tiempo', 'Mitos sobre bajar grasa', 'Por qué el descanso también es entrenamiento', 'Cómo arrancar si nunca entrenaste'],
  inmobiliaria: ['Qué revisar antes de comprar una propiedad', 'Alquilar o comprar: qué conviene', 'Errores al invertir en ladrillos', 'Cómo elegir la mejor zona', 'Lo que nadie te dice antes de firmar'],
  ecommerce: ['Cómo elegimos cada producto', 'Por qué este producto se agota', 'Errores al comprar online', 'Cómo funciona el envío paso a paso', 'Lo que nuestros clientes más preguntan'],
  salud: ['Un hábito simple para sentirte mejor', 'Mitos de salud que seguís creyendo', 'Señales que tu cuerpo te da', 'Cuándo conviene consultar a un profesional', 'Cómo sostener una rutina saludable'],
  coaching: ['Qué te está frenando hoy', 'Cómo dejar de postergar', 'El primer paso para un cambio real', 'Cómo ganar claridad en tus metas', 'Hábitos que cambian tu mentalidad'],
  general: ['El error que casi todos cometen', 'Lo que más nos preguntan', 'Cómo trabajamos por dentro', 'Un consejo rápido que sirve hoy', 'Por qué nos eligen nuestros clientes']
};

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/** Fecha local AAAA-MM-DD (la charla es "una por día" en la hora de la PC del puente). */
export function localDayKey(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** Config normalizada de la charla automática (vive en client.cloneConfig.autoTalks). */
export function normalizeAutoTalks(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    // MI clon está en beta: arranca apagado y se prende cliente por cliente
    enabled: r.enabled === true,
    lastRunDay: /^\d{4}-\d{2}-\d{2}$/.test(String(r.lastRunDay || '')) ? String(r.lastRunDay) : '',
    usedTopics: (Array.isArray(r.usedTopics) ? r.usedTopics : []).map(clean).filter(Boolean).slice(-200),
    lastError: clean(r.lastError).slice(0, 300),
    lastTalkId: clean(r.lastTalkId).slice(0, 40)
  };
}

/**
 * El banco de charlas listas está escrito en la voz del dueño de la agencia hablando de su trabajo:
 * solo lo usa la cuenta de la agencia (nicho marketing), nunca la de un cliente de otro rubro.
 */
export function usesAgencyTalkBank(client = {}) {
  return normalizeAvatarNiche(client.avatarConfig?.niche || client.niche || '') === 'marketing';
}

/**
 * Temas candidatos: en la cuenta de la agencia, primero las charlas listas del banco (no dependen de la IA);
 * después los del dossier del nicho del cliente y al final los de reserva del nicho.
 */
export function autoTalkTopics(client = {}) {
  const d = client.nicheDossier || {};
  const fromList = (k) => (Array.isArray(d[k]) ? d[k] : []).map(x => clean(typeof x === 'string' ? x : (x?.title || x?.text || x?.question || '')));
  const series = (Array.isArray(d.recurringSeries) ? d.recurringSeries : []).map(s => clean(s?.nextEpisodeIdea || s?.premise || s?.title));
  const niche = normalizeAvatarNiche(client.avatarConfig?.niche || client.niche || '');
  const list = [
    ...(usesAgencyTalkBank(client) ? CLONE_TALK_BANK.map(t => t.title) : []),
    ...fromList('frequentQuestions'), ...fromList('painPoints'), ...fromList('commonMistakes'),
    ...fromList('industryMyths'), ...fromList('debateTopics'), ...fromList('currentTrends'),
    ...series, ...fromList('priorityOffers'),
    ...(NICHE_TOPICS[niche] || NICHE_TOPICS.general), ...NICHE_TOPICS.general
  ].filter(t => t && t.length >= 6).map(t => t.slice(0, 140));
  const agency = usesAgencyTalkBank(client);
  const seen = new Set();
  return list.filter(t => {
    const k = clonePhraseKey(t);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    // A otro rubro nunca le toca un tema que coincida con una charla del banco (sería el guion de la agencia).
    return agency || !findBankTalk(t);
  });
}

/**
 * Elige el próximo tema sin usar. Además de `usedTopics` salta los temas y títulos de las charlas que el cliente
 * ya tiene: una charla (y su gancho) no se repite aunque la lista de temas usados se haya perdido.
 * Si se usaron todos, vuelve al que se usó hace más tiempo (no siempre al mismo).
 */
export function pickAutoTalkTopic(client = {}, usedTopics = []) {
  const topics = autoTalkTopics(client);
  const history = (Array.isArray(usedTopics) ? usedTopics : []).filter(t => typeof t === 'string');
  const done = (Array.isArray(client.cloneTalks) ? client.cloneTalks : []).flatMap(t => [t?.topic, t?.title]);
  const used = new Set([...history, ...done].map(clonePhraseKey).filter(Boolean));
  const fresh = topics.find(t => !used.has(clonePhraseKey(t)));
  if (fresh) return fresh;
  const lastUse = new Map(history.map((t, i) => [clonePhraseKey(t), i]));
  const when = (t) => lastUse.get(clonePhraseKey(t)) ?? -1;
  return topics.reduce((best, t) => (when(t) < when(best) ? t : best), topics[0]) || 'Un consejo rápido que sirve hoy';
}

/** Charla lista del banco para este tema, con la misma forma que devuelve la IA ({ title, phrases }), o null. */
export function bankAutoTalk(topic = '') {
  const t = findBankTalk(topic);
  return t ? { title: t.title, phrases: [...t.phrases], bankId: t.id } : null;
}

/**
 * ¿Le toca la charla del día a este cliente? Solo si está activa, no corrió hoy, ya es la hora,
 * tiene foto de Avatar (el clon usa esa cara) y @usuario (abre su perfil de Chrome).
 */
export function isAutoTalkDue(client = {}, now = new Date()) {
  const cfg = normalizeAutoTalks(client.cloneConfig?.autoTalks);
  if (!cfg.enabled) return false;
  if (cfg.lastRunDay === localDayKey(now)) return false;
  if (now.getHours() < AUTO_TALK_HOUR) return false;
  if (!(client.avatarConfig?.photoUrl || client.profilePicUrl)) return false;
  if (!String(client.igHandle || '').replace(/^@/, '').trim()) return false;
  return client.status !== 'inactive' && client.status !== 'archived';
}

/** Charla automática que quedó a medias (se frenó por límite de Gemini o reinicio): se retoma antes de crear otra. */
export function pendingAutoTalk(client = {}) {
  // Tras 3 intentos fallidos se abandona (si no, una frase imposible trabaría el bot para siempre).
  // Una charla esperando revisión no se graba sola: solo arranca cuando el usuario la confirma.
  return (client.cloneTalks || []).find(t => t.auto && t.status !== 'done' && t.status !== 'review' && (Number(t.autoAttempts) || 0) < 3) || null;
}

/** Charla automática escrita por la IA que todavía espera que el usuario la revise y confirme. */
export function reviewAutoTalk(client = {}) {
  return (client.cloneTalks || []).find(t => t.auto && t.status === 'review') || null;
}

/**
 * Cuántas frases distintas ya tiene grabadas el Avatar para sus charlas (su "vocabulario").
 * Por defecto cuenta las del Avatar (las charlas nuevas solo usan esas); `look: 'clon'` cuenta las viejas de MI clon.
 */
export function cloneVocabularySize(uploads = [], { look = 'avatar' } = {}) {
  const keys = new Set();
  for (const u of Array.isArray(uploads) ? uploads : []) {
    if (!u || u.status === 'trashed' || u.cloneType === 'complete') continue;
    const ok = look === 'avatar'
      ? isAvatarTalkClip(u)
      : (u.category === 'mi_clon' || u.groupId === 'folder_mi_clon' || u.isCloneVideo) && !u.avatarTalkClip;
    if (!ok) continue;
    clipPhraseText(u).split(' | ').map(clonePhraseKey).filter(Boolean).forEach(k => keys.add(k));
  }
  return keys.size;
}

/**
 * Prompt para que la IA escriba la charla. Le pasamos frases que el clon YA grabó para que las reuse
 * cuando encajen (así cada charla nueva cuesta menos tomas y el clon suena más fluido).
 */
export function buildAutoTalkPrompt({ client = {}, topic = '', knownPhrases = [], opener = '', min = AUTO_TALK_MIN_PHRASES, max = AUTO_TALK_MAX_PHRASES } = {}) {
  // Charla del banco: ya está escrita, la IA solo la devuelve (y si falla, parseAutoTalkResponse usa el banco igual).
  const ready = bankAutoTalk(topic);
  if (ready) return `Esta charla a cámara ya está escrita y revisada: no la cambies. Devolvé SOLO este JSON, tal cual: ${JSON.stringify({ title: ready.title, phrases: ready.phrases })}`;
  const d = client.nicheDossier || {};
  const tone = clean(d.voiceAndLimits?.tone);
  const never = (d.voiceAndLimits?.neverSay || []).map(clean).filter(Boolean).slice(0, 10);
  const niche = normalizeAvatarNiche(client.avatarConfig?.niche || client.niche || '');
  // Solo frases con contenido: los conectores sueltos («Encima...», «Obvio.») la IA los metía a la fuerza.
  const known = knownPhrases.map(clean).filter(p => p.split(' ').length >= 4).slice(0, 30);
  return [
    `Sos guionista de videos cortos. Escribí una charla a cámara para ${clean(client.businessName) || 'un negocio'} (nicho: ${niche}) sobre: "${clean(topic)}".`,
    'La dice la misma persona, mirando a cámara, en español rioplatense natural (voseo, como habla un argentino de verdad), sin sonar a publicidad.',
    `Devolvé SOLO un JSON: {"title": "título corto", "phrases": ["frase 1", "frase 2", ...]} con entre ${min} y ${max} frases.`,
    'Es UN solo monólogo partido en pedacitos: leídas una detrás de otra, las frases tienen que sonar como alguien hablando de corrido.',
    'Cada frase sigue a la anterior: usá conectores donde hagan falta (porque, entonces, pero, y, o sea, por eso, ¿viste?, el tema es que, por ejemplo). Una oración larga se puede partir en dos frases seguidas.',
    'Cada frase se dice en unos 3 segundos (entre 4 y 12 palabras, máximo 80 caracteres), sin emojis ni hashtags ni comillas.',
    'Gramática perfecta: no te comas palabras («No necesitás ser millonario», no «No necesitás millonario»), verbos bien conjugados en voseo, y usá las palabras que se usan de verdad en el rubro (nada de expresiones raras o mezcladas, como «lavarte la plata» por «duplicar la plata»).',
    'Nada de frases sueltas de relleno que no se conecten con lo anterior.',
    opener ? `La charla ya arranca con la frase «${opener}»: tu primera frase sigue desde ahí (no repitas otro arranque ni otro saludo).` : '',
    'Estructura: gancho → 2 o 3 ideas concretas con un ejemplo real → cierre con una invitación simple (seguir, comentar o escribir). La última frase cierra de verdad, no queda colgada.',
    tone ? `Tono de la marca: ${tone}.` : '',
    never.length ? `Nunca digas: ${never.join('; ')}.` : '',
    'No prometas resultados garantizados ni curas.',
    known.length ? `El clon ya tiene grabadas estas frases. Usá una solo si encaja PALABRA POR PALABRA en ese lugar del monólogo; si hay que forzarla, no la uses: ${known.map(p => `"${p}"`).join(', ')}.` : '',
    'Antes de responder, leé todo de corrido como si lo dijeras en voz alta y corregí lo que suene raro, cortado o sin sentido.'
  ].filter(Boolean).join('\n');
}

/**
 * Segunda pasada: un editor corrige gramática, palabras que no encajan y conectores faltantes
 * sin cambiar el tema ni la cantidad de frases. Si su respuesta no sirve, queda el guion original.
 */
export function buildAutoTalkReviewPrompt({ topic = '', opener = '', phrases = [] } = {}) {
  return [
    'Sos editor de guiones en español rioplatense. Este monólogo a cámara se graba frase por frase y después se une; tiene que sonar natural dicho de corrido.',
    `Tema: "${clean(topic)}".${opener ? ` Antes de la primera frase ya se dice «${opener}».` : ''}`,
    `Frases en orden: ${JSON.stringify(phrases)}`,
    'Corregí SOLO lo que haga falta: palabras que faltan o sobran, palabras que no concuerdan o no se usan así, voseo mal conjugado, saltos de idea sin conector (sumá «porque», «entonces», «pero», «o sea» al principio de la frase si hace falta) y frases que no tienen sentido con la anterior.',
    'Si una frase ya está bien, dejala EXACTAMENTE igual (está grabada y cambiarla cuesta). Mismo orden, misma cantidad de frases o una menos si alguna sobra, cada una de 4 a 12 palabras y máximo 80 caracteres.',
    'Devolvé SOLO un JSON: {"title": "título corto", "phrases": ["...", "..."]}'
  ].join('\n');
}

/**
 * Lee la respuesta de la IA y deja frases limpias y cortas. Devuelve null si no sirve.
 * Si el tema es una charla del banco, devuelve la del banco tal cual (revisada), venga lo que venga de la IA.
 */
export function parseAutoTalkResponse(data, topic = '') {
  const ready = bankAutoTalk(topic);
  if (ready) return ready;
  const obj = Array.isArray(data) ? { phrases: data } : (data && typeof data === 'object' ? data : null);
  if (!obj) return null;
  const seen = new Set();
  const phrases = (Array.isArray(obj.phrases) ? obj.phrases : [])
    .map(p => clean(typeof p === 'string' ? p : p?.text).replace(/^["'«“]+|["'»”]+$/g, '').replace(/[#\u{1F300}-\u{1FAFF}]/gu, '').trim())
    .filter(p => p.length >= 3 && p.length <= 110)
    .filter(p => { const k = clonePhraseKey(p); if (!k || seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, AUTO_TALK_MAX_PHRASES);
  if (phrases.length < 3) return null;
  return { title: (clean(obj.title) || clean(topic) || phrases[0]).slice(0, 120), phrases };
}
