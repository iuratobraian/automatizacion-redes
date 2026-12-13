/**
 * avatar-hooks.mjs — Ganchos fuertes predeterminados por nicho y constructor de prompts
 * para generar videos cortos (~3 segundos) de Avatar Real con Gemini.
 */

export const AVATAR_HOOKS_BY_NICHE = {
  trading: [
    '¿Sabías que el 90% pierde por esto?',
    'Dejá de operar así hoy mismo',
    'El error silencioso que vacía tu cuenta',
    'Nadie te explica esto sobre el mercado',
    'Mirá esto antes de abrir otra operación',
    '3 segundos para cambiar tu forma de operar',
    'La regla que me salvó miles de dólares',
    '¿Por qué todos entran tarde al movimiento?'
  ],
  estetica: [
    '¿Sabías esto sobre tu piel?',
    'El secreto que no te cuentan en estética',
    'Dejá de cometer este error con tu rostro',
    'Mirá el cambio real en solo minutos',
    'Esto arruina tu rutina sin que lo notes',
    'El tratamiento que todas están pidiendo',
    'Antes de hacerte esto, mirá el video',
    '¿Querés resultados naturales sin filtros?'
  ],
  marketing: [
    '¿Sabías por qué tus reels no venden?',
    'El error número 1 en tu Instagram hoy',
    'Dejá de publicar sin estrategia',
    'Así captás clientes todos los días',
    'Nadie mira tus historias por esta razón',
    'El gancho de 3 segundos que multiplica vistas',
    'Mirá esto antes de pagar publicidad',
    'Tu competencia ya está usando esto'
  ],
  gastronomia: [
    '¿Sabías este secreto de nuestra cocina?',
    'No vas a creer cómo queda esto',
    'El plato más pedido de la semana',
    'Si probás esto, no volvés atrás',
    'Mirá lo que acaba de salir del horno',
    'El detalle que cambia todo el sabor',
    'Tenés que probar esto hoy mismo',
    '¿Antojo de algo increíble?'
  ],
  fitness: [
    '¿Sabías que estás entrenando mal esto?',
    'Dejá de perder tiempo en el gimnasio',
    'El cambio empieza con estos 3 segundos',
    'El error que frena tus resultados',
    'Probá esto en tu próxima rutina',
    'Nadie te dice la verdad sobre bajar grasa',
    'Mirá esta técnica antes de entrenar',
    '¿Sin tiempo? Hacé esto hoy'
  ],
  inmobiliaria: [
    '¿Sabías esto antes de comprar tu propiedad?',
    'El error que te cuesta miles al invertir',
    'Mirá esta oportunidad antes que se venda',
    'Lo que nadie revisa antes de firmar',
    'Así elegís la mejor zona para invertir',
    '¿Alquilás o buscás tu casa propia?',
    '3 claves para no perder plata en ladrillos',
    'Esta propiedad no dura una semana'
  ],
  ecommerce: [
    '¿Sabías que podés recibirlo hoy mismo?',
    'Mirá por qué todos lo están comprando',
    'Llegó lo más pedido del mes',
    'Últimas unidades disponibles hoy',
    'No compres sin ver esto primero',
    'El producto que te soluciona el día',
    'Aprovechá esta promo antes que termine',
    '¿Todavía no conocés esto?'
  ],
  salud: [
    '¿Sabías qué pasa en tu cuerpo cuando hacés esto?',
    'Prestá atención a esta señal hoy',
    'El hábito simple que cambia tu bienestar',
    'Dejá de creer este mito sobre tu salud',
    'Consultá esto antes de automedicarte',
    '3 segundos para cuidar tu salud hoy',
    'Lo que tu cuerpo intenta decirte',
    '¿Sentís cansancio todo el día?'
  ],
  coaching: [
    '¿Sabías qué te está frenando hoy?',
    'Escuchá esto si sentís que no avanzás',
    'El hábito que cambió mi mentalidad',
    'Dejá de postergar tu propio proyecto',
    'Una pregunta que te cambia el día',
    'Nadie va a venir a hacerlo por vos',
    'Mirá esto si necesitás claridad hoy',
    'El primer paso dura solo 3 segundos'
  ],
  general: [
    '¿Sabías que...?',
    'Prestá mucha atención a esto',
    'Nadie te está contando esto',
    'Mirá esto antes de seguir bajando',
    'El error que casi todos cometen',
    '3 segundos que te van a servir hoy',
    'Te cuento un secreto rápido',
    '¿Te pasa esto todos los días?'
  ]
};

export function normalizeAvatarNiche(raw = '') {
  const s = String(raw || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  if (!s) return 'general';
  if (/trad|cripto|crypto|bolsa|forex|finanz|inversion/.test(s)) return 'trading';
  if (/estet|bellez|beauty|piel|facial|peluq|nail|spa|makeup/.test(s)) return 'estetica';
  if (/market|agencia|redes|social|diseñ|content|creador/.test(s)) return 'marketing';
  if (/gastro|restaur|comida|cafe|pastel|bar|cocina|food/.test(s)) return 'gastronomia';
  if (/fit|gym|entren|deport|pilates|yoga|crossfit/.test(s)) return 'fitness';
  if (/inmob|propied|casa|depto|real\s*estate|bienes/.test(s)) return 'inmobiliaria';
  if (/tienda|ecom|ropa|indum|shop|venta|catalog|retail/.test(s)) return 'ecommerce';
  if (/salud|medic|odonto|nutri|kine|psico|clinica/.test(s)) return 'salud';
  if (/coach|mentor|curso|educ|desarroll|lider/.test(s)) return 'coaching';
  return AVATAR_HOOKS_BY_NICHE[s] ? s : 'general';
}

export function getHooksForNiche(niche = '') {
  const key = normalizeAvatarNiche(niche);
  return [...(AVATAR_HOOKS_BY_NICHE[key] || AVATAR_HOOKS_BY_NICHE.general)];
}

export function buildAvatarVideoPrompt({ hook = '¿Sabías que...?', businessName = '', niche = '', style = '' } = {}) {
  const cleanHook = String(hook || '¿Sabías que...?').trim();
  const nicheLabel = normalizeAvatarNiche(niche);
  const extraStyle = style ? ` Estilo visual adicional: ${String(style).trim()}.` : '';
  return [
    'Usá la foto de perfil adjunta como referencia exacta de la persona real (mismo rostro, rasgos y expresión natural).',
    'Creá un video vertical 9:16 de aproximadamente 3 segundos, estilo "cuadro con vida": dale poco movimiento, muy leve y realista (parpadeo suave, respiración natural y un gesto sutil de cabeza o mirada a cámara para darle vida sin exagerar ni deformar el rostro).',
    'Cambiá el fondo por un estudio profesional moderno, muy difuminado (bokeh suave, iluminación cinematográfica cálida y limpia) para que el fondo no distraiga.',
    `Este clip corto de 3 segundos va a funcionar como gancho de entrada para armar reels largos con texto después. La intención del momento es el gancho: "${cleanHook}"${businessName ? ` para la marca ${businessName}` : ''}${nicheLabel !== 'general' ? ` (nicho ${nicheLabel})` : ''}.`,
    `Sin marcas de agua, sin texto superpuesto invasivo, calidad fotorrealista.${extraStyle}`
  ].join(' ');
}
