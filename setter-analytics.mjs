/**
 * Analítica y coaching del Agente Setter de Ventas (prospectos + DMs recibidos).
 * Mide qué enfoque, rubro y país generan más respuestas y cierres, y provee
 * principios de venta consultiva probados para mejorar el asesoramiento por DM.
 */

export const CONSULTATIVE_ADVISORY_GUIDE = [
  'Velocidad de respuesta: contestar dentro de los primeros 5 minutos multiplica la tasa de respuesta y agenda.',
  'Diagnóstico antes de recetar: nunca tires precios ni links fríos sin entender primero qué necesita y cuál es su objetivo.',
  'Una pregunta por mensaje: burbujas cortas (1 a 2 oraciones, estilo chat real), nunca interrogatorios largos.',
  'Pilares consultivos: 1) Situación/meta actual → 2) Principal freno hoy → 3) Qué tan urgente es resolverlo.',
  'Puente con permiso: resumí su dolor en una línea y pedí permiso antes de mandar propuesta o link de reunión.',
  'Al ofrecer horario: proponé 2 opciones concretas en vez de "¿cuándo podés?" para bajar fricción.',
  'Objeción de precio: validá sin discutir, anclá al costo de no resolverlo/retorno esperado y preguntá qué solución imaginaban.',
  'Objeción "ya me fue mal con otra agencia": empatizá, destacá transparencia y métricas en tiempo real, y preguntá qué falló antes.',
  'Objeción "lo pienso / lo hablo con mi socio": aislá la duda real con amabilidad y acordá un día exacto para retomar.',
  'Seguimiento sin presión (48–72 h): prohibido "solo paso a revisar"; retomá el problema concreto con una idea útil.'
];

export function classifyProspectApproach(p = {}) {
  const msg = String(p.sentMessage || p.message || '').toLowerCase();
  if (!msg) return 'sin_definir';
  if (p.followUpSentAt && (p.status === 'replied' || p.status === 'client')) return 'seguimiento';
  if (/\?/.test(msg) && msg.length <= 210) return 'pregunta_directa';
  if (/\b(vi que|not[eé]|revis[eé]|mir[eé]|vi tu|vi su)\b/i.test(msg)) return 'observacion_brecha';
  if (/\b(idea|ideas|sugerencia|ayuda|propuesta|tiendacloud|tienda online|landing|reels)\b/i.test(msg)) return 'propuesta_valor';
  return 'conversacional';
}

const APPROACH_LABELS = {
  pregunta_directa: 'Pregunta directa corta',
  observacion_brecha: 'Observación real + brecha',
  propuesta_valor: 'Idea / valor concreto',
  seguimiento: 'Seguimiento (2.º toque)',
  conversacional: 'Conversacional cercano',
  sin_definir: 'Sin clasificar'
};

export function approachLabel(key) {
  return APPROACH_LABELS[key] || key;
}

function finalizeBucket(b) {
  const sent = b.sent || 0;
  const replied = b.replied || 0;
  const clients = b.clients || 0;
  const hot = b.hot || 0;
  return {
    ...b,
    replyRatePct: sent ? Math.round((replied / sent) * 1000) / 10 : 0,
    hotRatePct: sent ? Math.round((hot / sent) * 1000) / 10 : 0,
    closeRatePct: sent ? Math.round((clients / sent) * 1000) / 10 : 0
  };
}

/**
 * Calcula rendimiento real de prospección y DMs setter desde la DB.
 */
export function computeSetterAnalytics(db = {}) {
  const prospects = Array.isArray(db?.agencyProspects) ? db.agencyProspects : [];
  const byApproach = new Map();
  const byNiche = new Map();
  const byCountry = new Map();
  const byVariant = new Map();

  const bump = (map, key, label, isReplied, isClient, isHot) => {
    if (!map.has(key)) map.set(key, { key, label, sent: 0, replied: 0, hot: 0, clients: 0 });
    const row = map.get(key);
    row.sent++;
    if (isReplied) row.replied++;
    if (isHot) row.hot++;
    if (isClient) row.clients++;
  };

  let totalSent = 0;
  let totalReplied = 0;
  let totalClients = 0;
  let followUpFirst = 0;
  let followUpSecond = 0;
  let repliedAfterSecond = 0;

  for (const p of prospects) {
    const contacted = Boolean(p.contactedAt || p.manualContactAt || ['contacted', 'replied', 'client'].includes(p.status));
    if (!contacted) continue;
    const isClient = p.status === 'client';
    const isReplied = isClient || p.status === 'replied' || Boolean(p.repliedAt);
    const isHot = isClient || (isReplied && Number(p.score || 0) >= 65);
    totalSent++;
    if (isReplied) totalReplied++;
    if (isClient) totalClients++;

    const app = classifyProspectApproach(p);
    bump(byApproach, app, approachLabel(app), isReplied, isClient, isHot);

    const nicheKey = String(p.niche || p.nicheId || 'Sin rubro').trim().slice(0, 48) || 'Sin rubro';
    bump(byNiche, nicheKey.toLowerCase(), nicheKey, isReplied, isClient, isHot);

    const countryKey = String(p.country || 'AR').toUpperCase().slice(0, 4);
    bump(byCountry, countryKey, countryKey === 'BR' ? 'Brasil (BR)' : countryKey === 'AR' ? 'Argentina (AR)' : countryKey, isReplied, isClient, isHot);

    // Si la IA reescribió el mensaje, se cuenta aparte: la versión B reescrita puede no ser corta
    const baseVariant = String(p.messageVariant || 'sin dato');
    const variantKey = p.messageVariant && p.messageRewritten ? `${baseVariant}+IA` : baseVariant;
    const variantLabel = (baseVariant === 'A' ? 'Versión A' : baseVariant === 'B' ? 'Versión B' : baseVariant === 'GIFT' ? 'Con regalo (GIFT)' : baseVariant === 'sin dato' ? 'Sin dato' : `Versión ${baseVariant}`)
      + (variantKey.endsWith('+IA') ? ' (reescrita por IA)' : '');
    bump(byVariant, variantKey, variantLabel, isReplied, isClient, isHot);

    const fuCount = Number(p.followUpCount) || 0;
    if (fuCount >= 1) followUpFirst++;
    if (fuCount >= 2) followUpSecond++;
    if (fuCount >= 2 && isReplied) repliedAfterSecond++;
  }

  // Estadísticas de respuestas automáticas API de DMs en clientes
  let apiIncoming = 0;
  let apiAutoReplied = 0;
  let apiHotLeads = 0;
  for (const c of db?.clients || []) {
    for (const d of c.dms || []) {
      if (d.direction === 'received' && d.via === 'meta_api') {
        apiIncoming++;
        if (d.status === 'auto_replied') apiAutoReplied++;
        if (d.hotLead) apiHotLeads++;
      }
    }
  }

  const sortBuckets = (map) => [...map.values()]
    .map(finalizeBucket)
    .sort((a, b) => (b.closeRatePct - a.closeRatePct) || (b.replyRatePct - a.replyRatePct) || (b.sent - a.sent));

  const approaches = sortBuckets(byApproach);
  const niches = sortBuckets(byNiche).slice(0, 8);
  const countries = sortBuckets(byCountry);
  const winner = approaches.find(a => a.sent >= 3 && a.replyRatePct > 0) || approaches[0] || null;

  return {
    summary: {
      totalSent,
      totalReplied,
      totalClients,
      replyRatePct: totalSent ? Math.round((totalReplied / totalSent) * 1000) / 10 : 0,
      closeRatePct: totalSent ? Math.round((totalClients / totalSent) * 1000) / 10 : 0,
      apiIncoming,
      apiAutoReplied,
      apiHotLeads
    },
    winner,
    byApproach: approaches,
    byNiche: niches,
    byCountry: countries,
    byVariant: sortBuckets(byVariant),
    followUps: { first: followUpFirst, second: followUpSecond, repliedAfterSecond },
    advisoryGuide: CONSULTATIVE_ADVISORY_GUIDE
  };
}

/**
 * Construye una línea corta de coaching para inyectar en el prompt del setter.
 */
export function buildSetterCoachingHint(db = null, { niche = '', country = '' } = {}) {
  const analytics = computeSetterAnalytics(db || {});
  const parts = [];
  if (analytics.winner && analytics.winner.sent >= 3) {
    parts.push(`Enfoque con mejor respuesta hoy: "${analytics.winner.label}" (${analytics.winner.replyRatePct}% respuestas en ${analytics.winner.sent} envíos). Priorizá ese estilo.`);
  }
  const nKey = String(niche || '').trim().toLowerCase();
  if (nKey) {
    const hit = analytics.byNiche.find(n => n.key === nKey && n.sent >= 2);
    if (hit) parts.push(`En el rubro "${hit.label}" venimos con ${hit.replyRatePct}% de respuesta.`);
  }
  const cKey = String(country || '').toUpperCase();
  if (cKey) {
    const hit = analytics.byCountry.find(c => c.key === cKey && c.sent >= 3);
    if (hit) parts.push(`En ${hit.label} la tasa de respuesta actual es ${hit.replyRatePct}%.`);
  }
  parts.push(
    'Principios consultivos clave: 1 pregunta corta por mensaje; diagnosticar situación/freno/urgencia antes de cotizar; si pregunta precio dar rango claro + pregunta de contexto; ante "lo pienso" aislar duda amablemente; ante mala experiencia previa resaltar métricas en tiempo real y sin ataduras.'
  );
  return parts.join(' ');
}
