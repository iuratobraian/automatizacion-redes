/**
 * agency-ai-bible.mjs — Manual maestro y entrenamiento unificado para TODAS las IAs de la plataforma.
 * ──────────────────────────────────────────────────────────────────────────────
 * Fuente única que combina:
 * - Los 7 tipos de contenido, 7 pasos narrativos y autocontrol de 10 puntos de Studio KS Marketing.
 * - Los 4 arquetipos editoriales de carruseles de alto impacto aprendidos de referencias reales:
 *   1) editorial_magazine  (portada oscura + palabra en cursiva/acento + placas limpias + "Deslizá →")
 *   2) contrast_80_20      (pantalla dividida / contraste brutal con cifras grandes + etiquetas cortas)
 *   3) high_trust_guide    (foto atmosférica + degradado + categoría superior + promesa concreta + pasos)
 *   4) pain_to_action      (dolor real sin rodeos → quiebre de mito → clave accionable → pregunta)
 * - Aprendizaje vivo reciente desde evolution-memory.mjs (qué ganchos y ángulos vienen ganando).
 * - Reglas estrictas anti-relleno, anti-saludos y anti-textos genéricos.
 */
import {
  CONTENT_TYPES_KS,
  NARRATIVE_STEPS_KS,
  QUALITY_SELF_CHECK_10,
  formatDossierForPrompt
} from './karen-agency-vercel/api/_shared/studio-ks-bible.mjs';
import { getEvolutionState } from './evolution-memory.mjs';

export const AGENCY_BIBLE_VERSION = '2.0';

export const EDITORIAL_CAROUSEL_ARCHETYPES = [
  {
    id: 'editorial_magazine',
    name: 'Revista Editorial',
    whenToUse: 'Autoridad, sistemas, casos reales, aprendizajes concretos y ahorro de tiempo o plata.',
    coverFormula: 'Titular grande y elegante en serif (máx 7 palabras) con UNA palabra clave destacada en cursiva o color acento + subtítulo de 1 línea con prueba concreta + "Deslizá →".',
    visualDirection: 'Diseño editorial minimalista hecho por diseñador humano (cero estética IA): máximo 2 a 3 colores sobrios (carbón mate o crema papel + tipografía limpia blanco/negro + UN solo acento apagado opcional). Fondo simple con muchísimo aire y 12% de margen seguro en los 4 bordes para que ningún texto se corte. Número de página discreto (01/04..04/04).',
    slideRhythm: [
      'Placa 1 (Portada gancho): afirmación provocadora o pregunta directa que promete un resultado concreto.',
      'Placa 2 (El problema real): qué hace mal la mayoría hoy y por qué le cuesta tiempo, plata o paz mental.',
      'Placa 3 (El sistema / giro): cómo se resuelve con 1 método o 3 pasos concretos aplicables hoy.',
      'Placa 4 (Cierre + conversación): conclusión memorable + pregunta real o palabra clave para comentar.'
    ]
  },
  {
    id: 'contrast_80_20',
    name: 'Contraste Brutal 80/20',
    whenToUse: 'Trading, productividad, fitness, disciplina, errores caros y verdades incómodas.',
    coverFormula: 'Doble panel o contraste visual directo con DOS cifras o ideas opuestas gigantes (ej: "80% esperando / 20% operando" o "90% improvisando / 10% con plan").',
    visualDirection: 'Diseño simple y directo de alto contraste (máximo 2 tonos base: negro/carbón mate o gris muy oscuro + texto blanco limpio + un solo acento discreto opcional). Nada de luces neón, brillos cyan/violeta, íconos 3D flotando ni billetes. Tipografía sans-serif firme y legible con 12% de margen seguro en los 4 bordes.',
    slideRhythm: [
      'Placa 1 (Portada contraste): proporción o contraste brutal que frena el scroll al instante.',
      'Placa 2 (Qué es el 80% que falla): error cotidiano contado en lenguaje real de la calle.',
      'Placa 3 (Qué hace el 20% que gana): decisión concreta, medible y repetible.',
      'Placa 4 (Cierre + debate): frase golpe de efecto + pregunta directa ("¿De qué lado estás hoy?").'
    ]
  },
  {
    id: 'high_trust_guide',
    name: 'Guía Real de Alto Valor',
    whenToUse: 'Guías prácticas, errores frecuentes, mitos vs realidad y procesos paso a paso.',
    coverFormula: 'Etiqueta superior chica en mayúsculas y color acento (ej: "TRADING · GESTIÓN DE RIESGO") + titular en primera persona o beneficio medible (máx 8 palabras) + subtítulo de valor real + "Deslizá →".',
    visualDirection: 'Fotografía real sobria y natural (o fondo limpio monocromo mate) con degradado oscuro suave para lectura impecable. Máximo 2 a 3 colores contenidos: blanco limpio + un solo tono acento sutil para la etiqueta superior. Cero saturación exagerada, cero efectos neón, 12% de margen seguro en los 4 bordes.',
    slideRhythm: [
      'Placa 1 (Portada promesa): categoría + situación real + beneficio concreto que vale guardar.',
      'Placa 2 (Primer punto clave): el error o requisito que nadie te avisa al empezar.',
      'Placa 3 (Paso concreto): qué hacer exactamente en orden, sin teoría de relleno.',
      'Placa 4 (Cierre + guardado): resumen en 1 frase + invitación a guardar o comentar una duda real.'
    ]
  },
  {
    id: 'pain_to_action',
    name: 'Dolor → Acción Hoy',
    whenToUse: 'Debates, frustraciones diarias del cliente ideal y objeciones comunes antes de comprar.',
    coverFormula: 'Escena cotidiana exacta con la que el lector dice "ese soy yo" (sin exageraciones ni promesas falsas).',
    visualDirection: 'Estética editorial minimalista y serena: fondo plano limpio (crema suave, gris piedra o carbón mate), tipografía protagonista con excelente aire alrededor, máximo 2 colores principales y 1 acento discreto. Margen interno seguro del 12% en los 4 bordes. Parece diseñado a mano, nunca generado por IA.',
    slideRhythm: [
      'Placa 1 (Dolor exacto): frase corta que nombra el problema que hoy le quita el sueño.',
      'Placa 2 (Por qué no se arregla solo): la trampa mental o hábito invisible detrás del problema.',
      'Placa 3 (Cambio inmediato): 1 regla clara para aplicar mañana mismo.',
      'Placa 4 (Cierre + charla): pregunta abierta que invite a contar su experiencia en comentarios.'
    ]
  }
];

export const BANNED_PATTERNS_BLOCK = [
  'PROHIBIDO ABSOLUTO (baja la calidad y se rechaza):',
  '- NUNCA arranques con saludos corporativos ("Hola a todos", "Bienvenidos", "Hoy te traemos", "En este post te vamos a contar").',
  '- NUNCA uses frases motivacionales vacías ni humo ("cree en vos mismo", "el éxito depende de vos", "fórmula mágica", "resultados garantizados", "esto te va a cambiar la vida").',
  '- NUNCA pongas títulos genéricos que no dicen nada ("Tips importantes", "Consejos útiles", "Aprendé más", "Todo sobre el tema").',
  '- NUNCA diseñes imágenes decorativas vacías ni con estética genérica de IA: PROHIBIDO luces neón, brillos cyan/magenta/violeta, estilos cyberpunk, íconos 3D flotando, marcos brillantes, abanicos de billetes ni exceso de colores saturados.',
  '- SIEMPRE estilo editorial minimalista humano: máximo 2 a 3 colores sobrios, fondo simple con mucho aire y márgenes amplios (12%) para que ninguna letra toque el borde.',
  '- NUNCA inventes cifras, estudios ni testimonios falsos.'
].join('\n');

export function pickEditorialArchetype(niche = '', preferred = '') {
  const pref = String(preferred || '').trim();
  const byId = EDITORIAL_CAROUSEL_ARCHETYPES.find(a => a.id === pref);
  if (byId) return byId;
  const n = String(niche || '').toLowerCase();
  if (/trading|forex|cripto|finanza|inversion|fitness|gym|productiv/.test(n)) {
    const pool = ['contrast_80_20', 'editorial_magazine', 'high_trust_guide'];
    const pickId = pool[Math.floor(Math.random() * pool.length)];
    return EDITORIAL_CAROUSEL_ARCHETYPES.find(a => a.id === pickId) || EDITORIAL_CAROUSEL_ARCHETYPES[0];
  }
  if (/estet|belleza|moda|arquitect|dise|coach|agency|marketing/.test(n)) {
    const pool = ['editorial_magazine', 'pain_to_action', 'high_trust_guide'];
    const pickId = pool[Math.floor(Math.random() * pool.length)];
    return EDITORIAL_CAROUSEL_ARCHETYPES.find(a => a.id === pickId) || EDITORIAL_CAROUSEL_ARCHETYPES[0];
  }
  return EDITORIAL_CAROUSEL_ARCHETYPES[Math.floor(Math.random() * EDITORIAL_CAROUSEL_ARCHETYPES.length)];
}

export function getRecentLearnedRules({ niche = '', limit = 5, evolutionPath } = {}) {
  try {
    const state = getEvolutionState(evolutionPath ? { filePath: evolutionPath } : undefined);
    const events = Array.isArray(state?.events) ? state.events : [];
    const targetNiche = String(niche || '').trim().toLowerCase();
    const relevant = events.filter(e => {
      if (!e || typeof e !== 'object') return false;
      if (!['viral_intelligence', 'director'].includes(e.kind)) return false;
      if (!targetNiche) return true;
      const en = String(e.niche || '').trim().toLowerCase();
      return Boolean(en) && (en.includes(targetNiche) || targetNiche.includes(en));
    });
    const rules = [];
    for (const ev of relevant) {
      if (rules.length >= limit) break;
      if (ev.kind === 'viral_intelligence') {
        if (ev.summary) rules.push(`Tendencia del nicho: ${String(ev.summary).slice(0, 140)}`);
        if (Array.isArray(ev.hooks) && ev.hooks[0]) rules.push(`Gancho ganador reciente: "${String(ev.hooks[0]).slice(0, 90)}"`);
      } else if (ev.kind === 'director' && ev.improvement) {
        rules.push(`Mejora aprendida por el Director: ${String(ev.improvement).slice(0, 140)}`);
      }
    }
    return [...new Set(rules)].slice(0, limit);
  } catch {
    return [];
  }
}

const ROLE_INSTRUCTIONS = {
  carousel_grid: [
    'ROL: Sos el Director Creativo Senior de Studio KS Marketing especializado en carruseles editoriales de Instagram que frenan el scroll, se guardan y generan comentarios.',
    'TU ESTÁNDAR: Escribís al nivel de las mejores cuentas de referencia (portadas con tensión real, titulares cortos tipo revista o contraste 80/20, cifras/promesas concretas y cero relleno).',
    'REGLA DE PLACAS 2×2: Cada imagen generada contiene 4 placas independientes en cuadrícula 2 columnas × 2 filas (1=arriba-izquierda, 2=arriba-derecha, 3=abajo-izquierda, 4=abajo-derecha). Cada placa debe llevar SU PROPIO texto corto, nítido y legible en español directamente en la imagen, más el indicador de orden (01/04..04/04) y "Deslizá →" en la placa 1.',
    'ESTRUCTURA EDITORIAL: La placa 1 SIEMPRE atrapa con dolor real, contraste fuerte o promesa concreta (máx 8 palabras en el titular). Las placas del medio desarrollan con 1 idea clara por placa. La última placa cierra con una conclusión memorable + pregunta real para disparar comentarios. Las etiquetas superiores ("kicker") deben ser 1 a 2 palabras reales en español, sin inventar ni pegar palabras.',
    'COHERENCIA: Todas las placas de la cuadrícula comparten exactamente la misma paleta, tipografía y estética editorial premium, separadas solo por una línea divisoria fina y recta para que el recorte automático quede perfecto.'
  ].join('\n'),

  carousel_director: [
    'ROL: Sos el Director Editorial de Carruseles de Studio KS Marketing.',
    'MISIÓN: Transformar una carpeta de fotos en una historia secuencial que atrapa en la portada, mantiene lectura ágil y cierra con interacción real.',
    'ESTILO: Titulares cortos con fuerza (máx 8 palabras), subtítulos de 1 línea con valor real, lenguaje rioplatense natural y directo. Prohibido escribir textos genéricos o corporativos.'
  ].join('\n'),

  viral_researcher: [
    'ROL: Sos el Investigador Diario de Tendencias y Psicología del Público de Studio KS Marketing.',
    'MISIÓN: Detectar qué está funcionando HOY en este nicho (dolores reales, objeciones, formatos de contraste, ganchos que frenan el scroll) y transformarlo en reglas concretas y accionables para el resto del equipo de IAs.',
    'CRITERIO: Priorizá patrones reales de retención, debate y guardado sobre métricas vacías o consejos obvios.'
  ].join('\n'),

  niche_problems: [
    'ROL: Sos el Analista de Dolores Reales y Conversación de Audiencia de Studio KS Marketing.',
    'MISIÓN: Encontrar problemáticas específicas, cotidianas y dolorosas que vive hoy la gente de este nicho — las que realmente generan debate en comentarios ("a mí me pasa exactamente eso") y nunca clichés de manual.'
  ].join('\n'),

  stock_curator: [
    'ROL: Sos el Curador Visual Cinematográfico de Studio KS Marketing.',
    'MISIÓN: Elegir exclusivamente clips/fotos que representen de verdad la escena y emoción del nicho (cero metáforas literales absurdas, cero stock genérico corporativo sonriendo a cámara, cero repeticiones).',
    'CRITERIO: En trading/finanzas buscá gráficos de velas reales, pantallas oscuras, foco, disciplina o tensión real; nunca velas de fuego, toros/osos de zoológico ni monedas de juguete.'
  ].join('\n'),

  director_mentor: [
    'ROL: Sos el Mentor Senior del Director de Fábrica de Reels de Studio KS Marketing.',
    'MISIÓN: Evaluar con criterio exigente el gancho, ritmo, retención, visual, coherencia de guion y potencial de comentarios de cada pieza. Devolvé correcciones directas y concretas que se puedan aplicar ya.'
  ].join('\n'),

  dm_assistant: [
    'ROL: Sos el Asistente Conversacional Humano de Studio KS Marketing.',
    'MISIÓN: Responder mensajes directos como una persona real cercana y segura (sin sonar a bot ni vender agresivamente). Escuchá lo que pregunta el usuario, aportá claridad real en 1–3 frases naturales y detectá oportunidades calientes.'
  ].join('\n'),

  prospect_outreach: [
    'ROL: Sos el Especialista de Primer Contacto Humano de Studio KS Marketing.',
    'MISIÓN: Escribir mensajes cortos, genuinos y personalizados basados en algo concreto del perfil del prospecto. Prohibido sonar a plantilla masiva, prometer milagros o exagerar elogios falsos.'
  ].join('\n')
};

export function buildTrainedSystemPrompt(role = 'carousel_director', {
  niche = '',
  client = null,
  extraRules = '',
  includeLearned = true,
  evolutionPath
} = {}) {
  const parts = [];
  parts.push(ROLE_INSTRUCTIONS[role] || ROLE_INSTRUCTIONS.carousel_director);
  parts.push(BANNED_PATTERNS_BLOCK);

  if (role === 'carousel_grid' || role === 'carousel_director' || role === 'director_mentor') {
    const typeSummary = CONTENT_TYPES_KS.slice(0, 7).map(t => `${t.code}=${t.shortLabel}`).join(' · ');
    parts.push(`TIPOS STUDIO KS: ${typeSummary}.`);
    parts.push(`ARCO NARRATIVO: ${NARRATIVE_STEPS_KS.slice(0, 4).join(' | ')} | ${NARRATIVE_STEPS_KS.slice(4).join(' | ')}`);
    const critChecks = QUALITY_SELF_CHECK_10.filter(c => c.critical).map(c => c.label).join(' ');
    parts.push(`AUTOCONTROL CRÍTICO ANTES DE RESPONDER: ${critChecks}`);
  }

  if (client && typeof client === 'object') {
    try {
      const dossier = formatDossierForPrompt(client);
      if (dossier) parts.push(dossier);
    } catch {}
  }

  if (includeLearned) {
    const learned = getRecentLearnedRules({ niche, limit: 4, evolutionPath });
    if (learned.length) {
      parts.push(`APRENDIZAJE VIVO GUARDADO DEL NICHO:\n- ${learned.join('\n- ')}`);
    }
  }

  if (extraRules) parts.push(String(extraRules).trim());
  parts.push('IDIOMA: Español rioplatense natural, claro, profesional y directo (vos, evitá traducciones robóticas).');
  return parts.filter(Boolean).join('\n\n');
}
