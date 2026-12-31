/**
 * business-info.mjs — Datos reales del negocio del cliente y «para qué es» cada video que sube.
 *
 * Los datos (tipo de negocio, dirección, horarios, WhatsApp, zona, qué vende, medios de pago y oferta de la semana)
 * los carga el cliente en su Panel («Datos de tu negocio») y se guardan en client.nicheDossier.business.
 * Cada video subido puede traer su propósito (upload.contentPurpose): según el propósito el reel lleva o no
 * los datos del negocio. No todos los reels se arman igual: un consejo no lleva la dirección en pantalla,
 * un video del local sí.
 *
 * Lógica pura (sin base de datos ni red): la usan la nube y el puente local.
 */

const AR_TZ = 'America/Argentina/Buenos_Aires';
const OFFER_DEFAULT_DAYS = 7;

export const BUSINESS_KINDS = [
  { id: 'local', label: 'Local comercial con atención al público' },
  { id: 'marca_personal', label: 'Marca personal / Instagram personal' },
  { id: 'domicilio', label: 'Servicio a domicilio (voy a la casa del cliente)' },
  { id: 'online', label: 'Venta online / envíos' }
];

export const CONTENT_PURPOSES = [
  { id: 'auto', emoji: '✨', label: 'Que lo decida el equipo' },
  { id: 'info_negocio', emoji: '📍', label: 'Mostrar el negocio (dirección, horarios, cómo llegar)' },
  { id: 'oferta', emoji: '🏷️', label: 'Una oferta o promo' },
  { id: 'producto', emoji: '🛍️', label: 'Un producto o servicio' },
  { id: 'educativo', emoji: '💡', label: 'Un consejo o explicación' },
  { id: 'detras_escena', emoji: '🎬', label: 'Detrás de escena / el día a día' },
  { id: 'testimonio', emoji: '⭐', label: 'Un cliente contento o un resultado' },
  { id: 'entretenimiento', emoji: '😄', label: 'Algo divertido o una tendencia' }
];

const PURPOSE_IDS = new Set(CONTENT_PURPOSES.map(p => p.id));
const KIND_IDS = new Set(BUSINESS_KINDS.map(k => k.id));

/** Cómo se arma cada propósito: placa final y datos en la descripción. */
const PURPOSE_RULES = {
  info_negocio: {
    card: true,
    prompt: 'el reel es para que la gente conozca el negocio y sepa dónde y cuándo ir: mostrá lo que se ve del lugar y usá la dirección, los horarios y el contacto en las frases de pantalla y en la caption. El CTA invita a ir o a escribir.'
  },
  oferta: {
    card: true,
    prompt: 'el reel es para vender la oferta vigente: el gancho la nombra, las frases explican qué incluye y hasta cuándo vale, y el CTA manda a escribir por WhatsApp o DM. Si no hay oferta vigente en los datos ni en la nota del cliente, NO inventes una: tratalo como producto o servicio.'
  },
  producto: {
    card: true,
    prompt: 'el reel muestra un producto o servicio: qué es, para quién sirve y cómo se pide. El CTA manda a escribir por WhatsApp o DM. No pongas la dirección en pantalla.'
  },
  educativo: { card: false, prompt: 'el reel enseña algo útil. Sin datos de contacto en pantalla: solo, si corresponde, al final de la caption.' },
  detras_escena: { card: false, prompt: 'el reel muestra el día a día o cómo se trabaja. Sin datos de contacto en pantalla.' },
  testimonio: { card: false, prompt: 'el reel cuenta un resultado o un cliente contento, tal cual se ve. Sin datos de contacto en pantalla.' },
  entretenimiento: { card: false, prompt: 'el reel entretiene o sigue una tendencia. Sin datos de contacto en pantalla ni tono de venta.' }
};

const clip = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const isoDate = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');

/** Fecha de hoy en Argentina como AAAA-MM-DD (la oferta vence a la medianoche de Argentina, no de UTC). */
export function todayAr(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  return new Intl.DateTimeFormat('en-CA', { timeZone: AR_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** «2027-01-05» → «05/01». */
export function shortDateAr(iso) {
  const m = isoDate(iso).match(/^\d{4}-(\d{2})-(\d{2})$/);
  return m ? `${m[2]}/${m[1]}` : '';
}

export function normalizeContentPurpose(v) {
  const id = String(v || '').trim().toLowerCase();
  return PURPOSE_IDS.has(id) ? id : 'auto';
}

export function purposeLabel(id) {
  const p = CONTENT_PURPOSES.find(x => x.id === id);
  return p ? p.label : '';
}

/**
 * Datos del negocio limpios. `prev` conserva la fecha en que se cargó la oferta si el texto no cambió
 * (sin fecha de vencimiento, la oferta vale 7 días desde que se cargó). Devuelve null si no hay nada cargado.
 */
export function normalizeBusinessInfo(raw, prev = null, { now = new Date() } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const p = prev && typeof prev === 'object' ? prev : {};
  if (raw.offer === undefined && p.offer) raw = { ...raw, offer: p.offer };
  const kind = KIND_IDS.has(String(raw.kind || '')) ? String(raw.kind) : '';
  const attends = raw.attendsPublic === true || raw.attendsPublic === 'true' || raw.attendsPublic === 'si'
    ? true
    : (raw.attendsPublic === false || raw.attendsPublic === 'false' || raw.attendsPublic === 'no' ? false : null);
  const rawOffer = raw.offer && typeof raw.offer === 'object' ? raw.offer : {};
  const offerText = clip(rawOffer.text, 200);
  const prevOffer = p.offer && typeof p.offer === 'object' ? p.offer : {};
  const nowIso = (now instanceof Date ? now : new Date(now)).toISOString();
  const offer = offerText
    ? {
        text: offerText,
        until: isoDate(rawOffer.until),
        // Misma oferta todavía vigente: conserva desde cuándo vale. Vencida y vuelta a guardar: arranca de nuevo hoy
        savedAt: prevOffer.text === offerText && prevOffer.savedAt && activeOffer(p, now).text
          ? prevOffer.savedAt
          : (rawOffer.savedAt && rawOffer.text === offerText && !prevOffer.text ? String(rawOffer.savedAt) : nowIso)
      }
    : null;
  const info = {
    kind,
    attendsPublic: attends,
    address: clip(raw.address, 140),
    hours: clip(raw.hours, 140),
    whatsapp: clip(raw.whatsapp, 40),
    zone: clip(raw.zone, 120),
    products: clip(raw.products, 300),
    payments: clip(raw.payments, 140),
    offer
  };
  const hasData = info.kind || info.attendsPublic !== null || info.address || info.hours || info.whatsapp
    || info.zone || info.products || info.payments || info.offer;
  if (!hasData) return null;
  // Lo que llega del Panel no trae fecha (= se acaba de guardar); al volver a limpiar uno ya guardado se conserva la suya
  return { ...info, updatedAt: raw.updatedAt ? String(raw.updatedAt) : nowIso };
}

/** Texto de la oferta si sigue vigente hoy (fecha de Argentina); si no, ''. */
export function activeOffer(info, now = new Date()) {
  const o = info?.offer;
  if (!o?.text) return { text: '', until: '' };
  let until = isoDate(o.until);
  if (!until) {
    const saved = Date.parse(o.savedAt || '');
    if (!Number.isFinite(saved)) return { text: '', until: '' };
    until = todayAr(new Date(saved + OFFER_DEFAULT_DAYS * 86_400_000));
  }
  return todayAr(now) <= until ? { text: o.text, until } : { text: '', until: '' };
}

/** ¿Se puede mostrar la dirección? Solo un local que atiende al público (nunca la de una marca personal ni la de un domicilio). */
function showsAddress(info) {
  return Boolean(info?.address) && info.kind !== 'marca_personal' && info.kind !== 'domicilio' && info.kind !== 'online'
    && info.attendsPublic !== false;
}

/**
 * Propósito con el que se arma el reel: el que eligió el cliente al subirlo; si dejó «que lo decida el equipo»,
 * el que eligió Gemini mirando el video; si tampoco, 'auto' (sin placa ni datos en pantalla).
 * Una «oferta» sin oferta vigente se arma como producto (no se inventa una promo).
 */
export function resolvePurpose(uploadPurpose, ideaPurpose, info = null, now = new Date()) {
  let p = normalizeContentPurpose(uploadPurpose);
  if (p === 'auto') p = normalizeContentPurpose(ideaPurpose);
  if (p === 'oferta' && !activeOffer(info, now).text) return 'producto';
  return p;
}

/**
 * Placa final del reel (2,5 a 3 s) con los datos que correspondan al propósito, o null.
 * { badge, title, lines: ['📍 …', '🕐 …', '💬 …'] }
 */
export function businessEndCard(info, purpose, now = new Date()) {
  if (!info || !PURPOSE_RULES[purpose]?.card) return null;
  const lines = [];
  const offer = activeOffer(info, now);
  if (purpose === 'oferta' && offer.text && offer.until) lines.push(`⏳ Hasta el ${shortDateAr(offer.until)}`);
  if (purpose !== 'producto' || info.kind === 'local') {
    if (showsAddress(info)) lines.push(`📍 ${info.address}`);
    else if (info.zone && purpose === 'info_negocio') lines.push(`🚗 ${info.zone}`);
  }
  if (purpose === 'info_negocio' && info.hours) lines.push(`🕐 ${info.hours}`);
  if (info.whatsapp) lines.push(`💬 WhatsApp ${info.whatsapp}`);
  else if (purpose !== 'info_negocio') lines.push('💬 Escribinos por DM');
  if (purpose === 'producto' && info.payments) lines.push(`💳 ${info.payments}`);
  if (!lines.length) return null;
  const title = purpose === 'oferta' && offer.text
    ? clip(offer.text, 70)
    : purpose === 'info_negocio'
      ? (showsAddress(info) ? 'Te esperamos' : 'Pedí el tuyo')
      : 'Consultanos';
  const badge = purpose === 'oferta' ? 'OFERTA' : (purpose === 'info_negocio' && showsAddress(info) ? 'VISITANOS' : 'ESCRIBINOS');
  return { badge, title, lines: lines.slice(0, 4) };
}

/** Líneas que se suman al final de la caption según el propósito (los consejos y el entretenimiento llevan poco o nada). */
export function captionBusinessFooter(info, purpose, now = new Date()) {
  if (!info) return '';
  const out = [];
  const offer = activeOffer(info, now);
  const sells = purpose === 'info_negocio' || purpose === 'oferta' || purpose === 'producto';
  if (purpose === 'oferta' && offer.text) out.push(`🏷️ ${offer.text}${offer.until ? ` (hasta el ${shortDateAr(offer.until)})` : ''}`);
  if (showsAddress(info) && (sells || info.kind === 'local')) out.push(`📍 ${info.address}`);
  else if (info.zone && sells) out.push(`🚗 ${info.zone}`);
  if (sells && info.hours && purpose !== 'producto') out.push(`🕐 ${info.hours}`);
  if (sells && info.whatsapp) out.push(`💬 WhatsApp ${info.whatsapp}`);
  if (purpose === 'producto' && info.payments) out.push(`💳 ${info.payments}`);
  return out.join('\n');
}

/** Agrega el pie de datos a la caption sin repetirlo si ya está (reintentos, guion reutilizado). */
export function withBusinessFooter(caption, info, purpose, now = new Date()) {
  const base = String(caption || '').trim();
  const footer = captionBusinessFooter(info, purpose, now);
  if (!footer) return base;
  const missing = footer.split('\n').filter(l => !base.includes(l.replace(/^\S+\s/, '').slice(0, 40)));
  if (!missing.length) return base;
  return base ? `${base}\n\n${missing.join('\n')}` : missing.join('\n');
}

/** Bloque para el prompt de Gemini: datos reales del negocio y cómo usarlos según para qué es el video. */
export function businessBriefForPrompt(info, { purpose = 'auto', now = new Date() } = {}) {
  const lines = [];
  if (info) {
    const kind = BUSINESS_KINDS.find(k => k.id === info.kind);
    if (kind) lines.push(`- Tipo: ${kind.label}${info.kind === 'local' && info.attendsPublic === false ? ' (no atiende al público)' : ''}`);
    if (showsAddress(info)) lines.push(`- Dirección: ${info.address}`);
    if (info.hours) lines.push(`- Horarios: ${info.hours}`);
    if (info.whatsapp) lines.push(`- WhatsApp: ${info.whatsapp}`);
    if (info.zone) lines.push(`- Zona que cubre: ${info.zone}`);
    if (info.products) lines.push(`- Qué vende: ${info.products}`);
    if (info.payments) lines.push(`- Medios de pago: ${info.payments}`);
    const offer = activeOffer(info, now);
    lines.push(offer.text ? `- Oferta vigente${offer.until ? ` (hasta el ${shortDateAr(offer.until)})` : ''}: ${offer.text}` : '- Oferta vigente: ninguna (no menciones promos ni descuentos)');
  }
  const head = lines.length
    ? `Datos reales del negocio (usalos tal cual; no inventes direcciones, horarios, teléfonos, precios ni promos):\n${lines.join('\n')}`
    : 'No hay datos de contacto cargados: no inventes dirección, horarios, teléfono ni promos.';
  const p = normalizeContentPurpose(purpose);
  const rule = PURPOSE_RULES[p];
  const why = rule
    ? `Para qué es este video (lo eligió el cliente): ${purposeLabel(p)} → ${rule.prompt}`
    : `Para qué es este video: elegilo vos mirando el video y la nota (campo "purpose": ${CONTENT_PURPOSES.filter(x => x.id !== 'auto').map(x => x.id).join(' | ')}). Según lo que elijas:\n${Object.entries(PURPOSE_RULES).map(([id, r]) => `  · ${id}: ${r.prompt}`).join('\n')}`;
  return `${head}\n${why}`;
}

/**
 * Entre dos copias de los datos del negocio, la más nueva (por updatedAt). Evita que una pantalla abierta hace rato
 * (por ejemplo la ficha del admin, que manda todo) pise lo que el cliente acaba de cambiar.
 */
export function newerBusinessInfo(a, b) {
  const ok = x => x && typeof x === 'object';
  if (!ok(a)) return ok(b) ? b : null;
  if (!ok(b)) return a;
  return String(a.updatedAt || '') >= String(b.updatedAt || '') ? a : b;
}

/**
 * Cuántos reels salen de un video según su duración: 1 hasta 30 s, y uno más cada ~20 s, hasta 5.
 * (40 s → 2, 60 s → 3, 80 s → 4, 100 s o más → 5)
 */
export function reelsForDuration(durationSec) {
  const d = Number(durationSec) || 0;
  if (d < 35) return 1;
  return Math.max(1, Math.min(5, Math.round(d / 20)));
}
