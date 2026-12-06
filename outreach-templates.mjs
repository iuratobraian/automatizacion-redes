/**
 * outreach-templates.mjs
 * ═══════════════════════════════════════════════════════════════════════════
 * Biblioteca Integral de Plantillas Conversacionales Ultra-Humanas
 * Diseñada para el embudo de prospección orgánica de TradeShare en 4 pasos:
 * 
 * Paso 1: Comentario contextual aportando valor real al post.
 * Paso 2: DM inicial empático preguntando por su par o estilo operativo.
 * Paso 3: Pregunta orgánica sobre TradeShare conectando con sus pain points.
 * Paso 4: Invitación suave a probar la plataforma sin presión de venta + link.
 * 
 * Variables dinámicas soportadas:
 *  - {name} / {username}: Nombre o handle del trader
 *  - {topic}: Tema detectado (oro, nasdaq, forex, smc, fondeo, psicotrading, etc.)
 *  - {pair}: Par o activo mencionado (XAUUSD, NQ, EURUSD, BTC, etc.)
 *  - {compliment}: Elogio natural al análisis o trade
 *  - {session}: Sesión operativa (Londres, New York, Asia)
 *  - {prop_firm}: Firma de fondeo o desafío (FTMO, Apex, FundedNext, etc.)
 *  - {pain_point}: Desafío común (drawdown, sobreoperativa, disciplina, etc.)
 * ═══════════════════════════════════════════════════════════════════════════
 */

// ─────────────────────────────────────────────────────────────────────────
// BANCO DE VARIACIONES DINÁMICAS (Para máxima humanización y rotación anti-spam)
// ─────────────────────────────────────────────────────────────────────────

export const DYNAMIC_DEFAULTS = {
  compliments: [
    "impecable la lectura",
    "muy fino el análisis",
    "gran enfoque de mercado",
    "excelente mapeo de estructura",
    "muy claro el setup",
    "da gusto ver análisis técnicos con criterio real",
    "muy prolija la gestión",
    "excelente perspectiva técnica"
  ],
  pairs: ["XAUUSD", "Nasdaq (NQ)", "EURUSD", "GBPUSD", "US30", "Bitcoin"],
  topics: ["acción del precio", "smart money", "gestión de riesgo", "cuentas de fondeo", "psicotrading"],
  sessions: ["Nueva York", "Londres", "el solapamiento Londres-NY"],
  prop_firms: ["FTMO", "Apex", "FundedNext", "Topstep", "MyForexFunds"]
};

// ─────────────────────────────────────────────────────────────────────────
// PASO 1: COMENTARIOS CONTEXTUALES QUE APORTAN VALOR REAL
// (Especializados por tópicos / hashtags estratégicos)
// ─────────────────────────────────────────────────────────────────────────

export const STEP_1_COMMENTS = {
  gold: [
    {
      id: "s1_gold_01",
      topic: "gold",
      text: "El Oro ({pair}) en la sesión de {session} cuando barre liquidez es quirúrgico. {compliment}. ¿Sueles buscar la entrada en el retroceso al FVG o entras por confirmación en temporalidad menor?"
    },
    {
      id: "s1_gold_02",
      topic: "gold",
      text: "{compliment} en {pair}. Las trampas de liquidez asiática en el oro suelen dejar los mejores ratios R:R si tienes paciencia. ¿Monitoreas el DXY para confluencia?"
    },
    {
      id: "s1_gold_03",
      topic: "gold",
      text: "Totalmente de acuerdo con esa zona en {pair}. El spread y la aceleración del oro no perdonan una mala gestión de riesgo. Gran aporte técnico."
    },
    {
      id: "s1_gold_04",
      topic: "gold",
      text: "Excelente perspectiva en metales. Cuando el oro respeta el Order Block en H1 y hace CHoCH en M5, la probabilidad aumenta muchísimo. ¿Tomas parciales rápidos o dejas correr al swing?"
    }
  ],
  nasdaq: [
    {
      id: "s1_nasdaq_01",
      topic: "nasdaq",
      text: "En índices como el {pair} los primeros minutos de la apertura son de manipulación pura. {compliment}. ¿Esperas a que pase la volatilidad inicial o eres de scalping agresivo en apertura?"
    },
    {
      id: "s1_nasdaq_02",
      topic: "nasdaq",
      text: "Muy buena lectura en futuros del {pair}. Cuando barren el rango asiático y recuperan el VWAP, el movimiento al target es brutal. Gran gráfico."
    },
    {
      id: "s1_nasdaq_03",
      topic: "nasdaq",
      text: "{compliment} en el índice. En el Nasdaq medir el riesgo por puntos fijos o ATR es clave para no quedar fuera por ruido. ¿Usas stop técnico o monetario?"
    },
    {
      id: "s1_nasdaq_04",
      topic: "nasdaq",
      text: "Gran mapeo del {pair}. La confluencia con los niveles de volumen institucional en sesión americana da mucha claridad. Buen trade."
    }
  ],
  forex: [
    {
      id: "s1_forex_01",
      topic: "forex",
      text: "Muy clara la estructura en {pair}. En divisas, esperar el barrido en Londres para operar la expansión en New York da los setups más limpios. {compliment}."
    },
    {
      id: "s1_forex_02",
      topic: "forex",
      text: "{compliment} en {pair}. La correlación con el índice dólar dejó una entrada muy clara en esa mitigación. ¿Manejas swing de varios días o solo intradía?"
    },
    {
      id: "s1_forex_03",
      topic: "forex",
      text: "Excelente visión en Forex. Mantenerse al margen durante noticias de alto impacto y operar solo estructura pura marca la diferencia. Buen post."
    }
  ],
  smc: [
    {
      id: "s1_smc_01",
      topic: "smc",
      text: "Impecable el mapeo de liquidez y FVG en {pair}. {compliment}. ¿Prefieres entrar con orden límite en el origen del imbalance o con confirmación de quiebre en M1?"
    },
    {
      id: "s1_smc_02",
      topic: "smc",
      text: "Gran lectura de Order Flow institucional. Identificar dónde están los stops del retail antes de la expansión es el 80% del juego. Excelente análisis."
    },
    {
      id: "s1_smc_03",
      topic: "smc",
      text: "Totalmente de acuerdo con ese POI en {pair}. Si el quiebre de estructura fue con cuerpo de vela en H1, la continuación tiene alta probabilidad. Buen trade."
    },
    {
      id: "s1_smc_04",
      topic: "smc",
      text: "{compliment}. Filtrar los falsos CHoCH esperando la toma de liquidez previa es lo que salva la cuenta. Da gusto ver análisis con conceptos institucionales reales."
    }
  ],
  propfirm: [
    {
      id: "s1_propfirm_01",
      topic: "propfirm",
      text: "Totalmente cierto. En cuentas de fondeo el verdadero desafío no es llegar al profit target, sino blindar el drawdown diario y no tiltarse. {compliment}."
    },
    {
      id: "s1_propfirm_02",
      topic: "propfirm",
      text: "Gran enfoque para pruebas de fondeo. Arriesgar 0.25% a 0.5% por operación te da la tranquilidad mental para pasar cualquier fase de {prop_firm}. Excelente mensaje."
    },
    {
      id: "s1_propfirm_03",
      topic: "propfirm",
      text: "Muchos traders pierden challenges por buscar pasar en 3 días lo que requiere consistencia. La gestión de riesgo estricta es lo único que garantiza pagos continuos. Gran aporte."
    },
    {
      id: "s1_propfirm_04",
      topic: "propfirm",
      text: "El capital psicológico vale más que cualquier cuenta. Registrar cada métrica y respetar el límite de pérdida diaria es lo que separa a los fondeados del resto. ¡Éxitos con esa cuenta!"
    }
  ],
  psicotrading: [
    {
      id: "s1_psicotrading_01",
      topic: "psicotrading",
      text: "Gran recordatorio. Aceptar las pérdidas como un costo operativo sin buscar revancha en la siguiente vela es la clave de la consistencia a largo plazo. {compliment}."
    },
    {
      id: "s1_psicotrading_02",
      topic: "psicotrading",
      text: "Totalmente. El mejor trade muchas veces es cerrar la plataforma cuando el mercado no da el setup del plan. La paciencia aburrida paga más que la adrenalina."
    },
    {
      id: "s1_psicotrading_03",
      topic: "psicotrading",
      text: "El 90% de los errores vienen de la sobreoperativa y el FOMO. Cuando tienes una bitácora detallada que te muestra tus estadísticas frías, la mente se calma. Gran reflexión."
    }
  ],
  crypto: [
    {
      id: "s1_crypto_01",
      topic: "crypto",
      text: "Muy buena estructura en {pair}. En cripto esperar a que el funding rate se normalice tras un barrido da mejores confirmaciones. {compliment}."
    },
    {
      id: "s1_crypto_02",
      topic: "crypto",
      text: "{compliment} en {pair}. El retroceso al pool de liquidez en 4H respetó muy bien el soporte macro. ¿Operas derivados o prefieres acumulación spot?"
    }
  ],
  general: [
    {
      id: "s1_gen_01",
      topic: "general",
      text: "{compliment}. Da gusto ver contenido técnico con fundamento real en el feed. ¿Cuál es tu activo favorito para operar en la semana?"
    },
    {
      id: "s1_gen_02",
      topic: "general",
      text: "Muy buen punto de vista sobre {topic}. Pregunta para debatir: ¿prefieres stop loss ajustado al último swing o tamaño de posición fijo según volatilidad?"
    },
    {
      id: "s1_gen_03",
      topic: "general",
      text: "Excelente aporte para la comunidad de traders. Mantener la disciplina y el plan paso a paso es lo que da longevidad en el mercado."
    }
  ]
};

// ─────────────────────────────────────────────────────────────────────────
// PASO 2: MENSAJE DM INICIAL EMPÁTICO (Icebreaker natural sin venta)
// ─────────────────────────────────────────────────────────────────────────

export const STEP_2_INITIAL_DMS = [
  {
    id: "s2_dm_01",
    name: "DM Empático - Par y Operativa",
    text: "Hola {name} 👋 Vi tu post sobre {topic} y me pareció súper prolijo tu análisis. Te quería consultar por curiosidad de colega trader, ¿actualmente estás operando más {pair} o estás diversificando en otros activos?"
  },
  {
    id: "s2_dm_02",
    name: "DM Empático - Sesión y Rutina",
    text: "Buenas {name}! Qué tal? Pasaba por tu perfil y me gustó mucho cómo mapeas {topic}. ¿Qué sesión sueles operar con mayor frecuencia, {session} o haces más swing trading?"
  },
  {
    id: "s2_dm_03",
    name: "DM Empático - Fondeo / Estrategia",
    text: "Hola {name} 🙌 Vi tu contenido técnico recién. Se nota que le dedicas tiempo a la estructura de mercado y la gestión. ¿Estás operando capital propio o enfocado en cuentas de fondeo ({prop_firm})?"
  },
  {
    id: "s2_dm_04",
    name: "DM Empático - Gestión y Timeframes",
    text: "Hola {name}, cómo va? Me llamó la atención tu trade en {pair}. Muy limpio el setup. ¿Sueles definir tus zonas principales en H1/H4 o ejecutas directamente en temporalidades más bajas?"
  },
  {
    id: "s2_dm_05",
    name: "DM Empático - Bitácora y Backtesting",
    text: "Qué tal {name} 👋 Excelente tu post de {topic}. Es raro encontrar análisis tan claros y sin humo por acá. ¿Llevas registro diario de tus setups y backtesting o cómo llevas tu seguimiento?"
  },
  {
    id: "s2_dm_06",
    name: "DM Empático - Pregunta de Colega",
    text: "Hola {name}! Vi lo que compartiste sobre {pair}. Coincido 100% con esa zona de reacción. ¿Cómo viste la liquidez de esta semana en el mercado?"
  },
  {
    id: "s2_dm_07",
    name: "DM Empático - Felicitación y Conexión",
    text: "Buenas {name} 🙌 Solo pasaba a felicitarte por el análisis de {topic}. Muy buen criterio. Siempre es genial conectar con traders serios de la comunidad. ¿Hace cuánto tiempo operas esta estrategia?"
  },
  {
    id: "s2_dm_08",
    name: "DM Empático - Psicotrading y Rutina",
    text: "Hola {name}! Muy buena tu reflexión sobre {pain_point}. Es tal cual, la mente y el control del riesgo hacen toda la diferencia. ¿Tienes alguna rutina específica antes de abrir la sesión?"
  }
];

// ─────────────────────────────────────────────────────────────────────────
// PASO 3: PREGUNTA ORGÁNICA SOBRE TRADESHARE (Conexión con necesidades)
// ─────────────────────────────────────────────────────────────────────────

export const STEP_3_TRADESHARE_INQUIRIES = [
  {
    id: "s3_inquiry_01",
    name: "Pregunta Orgánica - Bitácora y Fondeo",
    text: "Totalmente {name}, coincido con lo que decís sobre {pair}. Por cierto, ¿conocías la plataforma TradeShare? Desarrollamos una bitácora y gestor de riesgo analítico para traders fondeados que calcula drawdown y métricas en automático. Justo traders con tu enfoque técnico le están sacando mucho provecho."
  },
  {
    id: "s3_inquiry_02",
    name: "Pregunta Orgánica - Comunidad y Track Record",
    text: "Qué bueno lo que me cuentas de tu operativa {name}! Te hago una consulta: ¿escuchaste hablar de TradeShare? Creamos un ecosistema gratuito para traders hispanos donde puedes auditar tu track record, compartir gráficos con TradingView nativo y conectar con analistas serios sin el ruido de Telegram o Discord."
  },
  {
    id: "s3_inquiry_03",
    name: "Pregunta Orgánica - Gestión de Riesgo Institucional",
    text: "Es clave lo que mencionas sobre cuidar el riesgo en {topic}. En TradeShare justamente armamos una herramienta de Bitácora Pro pensada para evitar el sobreapalancamiento y blindar las reglas de las prop firms. ¿Usas alguna app para llevar tus estadísticas o todavía manejas Excel/Notion?"
  },
  {
    id: "s3_inquiry_04",
    name: "Pregunta Orgánica - Filtro de Ruido",
    text: "Tal cual {name}. Falta mucha profesionalización en la comunidad de trading hispana con tanto humo dando vueltas. Por eso creamos TradeShare, una plataforma 100% dedicada con salas técnicas por activos ({pair}) y bitácora verificada. ¿La tenías en el radar?"
  },
  {
    id: "s3_inquiry_05",
    name: "Pregunta Orgánica - Calculadora y Drawdown",
    text: "Excelente enfoque {name}! Te consulto, para medir el drawdown diario y el R:R de tus operaciones en {pair}, ¿conoces TradeShare? Diseñamos calculadoras automáticas y journal institucional para que el trader solo se enfoque en ejecutar bien."
  },
  {
    id: "s3_inquiry_06",
    name: "Pregunta Orgánica - Espacio para Creadores/Analistas",
    text: "Veo que tienes una visión muy clara y seguidores que valoran tu contenido de {topic} {name}. ¿Sabías que en TradeShare puedes tener tu propia sala verificada con tus miembros y herramientas de análisis integradas? Estamos sumando a los mejores analistas del mercado."
  },
  {
    id: "s3_inquiry_07",
    name: "Pregunta Orgánica - Backtesting y Auditoría",
    text: "Buenísimo {name}! Justo estábamos hablando de eso con otros traders en la plataforma. ¿Conocías TradeShare (trade-share.com)? Es un espacio libre de spam con bitácora pro para auditar setups y verificar la consistencia."
  },
  {
    id: "s3_inquiry_08",
    name: "Pregunta Orgánica - Cero Presión y Curiosidad",
    text: "Qué buena perspectiva {name}. Me alegra ver colegas con esa mentalidad. ¿Llegaste a ver la plataforma de TradeShare? Armamos un gestor gratuito para traders que están preparando pruebas o gestionando cuentas reales."
  }
];

// ─────────────────────────────────────────────────────────────────────────
// PASO 4: INVITACIÓN SUAVE SIN PRESIÓN DE VENTA + LINK DE ACCESO
// ─────────────────────────────────────────────────────────────────────────

export const STEP_4_SOFT_INVITATIONS = [
  {
    id: "s4_invite_01",
    name: "Invitación Suave - Probar Bitácora Pro",
    text: "Si te interesa probarla para tus trades en {pair}, podés explorarla libremente en trade-share.com o seguirnos en @tradeshare.ok. Es 100% gratuita para la comunidad. No tenés compromiso de nada, probala a tu ritmo y cualquier sugerencia para sumarle a la bitácora me viene genial 🙌"
  },
  {
    id: "s4_invite_02",
    name: "Invitación Suave - Sumarse a la Comunidad",
    text: "De una {name}! Te dejo el link por si querés chusmearla: trade-share.com 🚀 Hay una sección de setups diarios y métricas donde podés auditar tu operativa gratis. Si te sumás me avisás y te configuro tu perfil verificado."
  },
  {
    id: "s4_invite_03",
    name: "Invitación Suave - Registro Sin Fricción",
    text: "Genial {name}! Podés entrar directo en trade-share.com cuando tengas un rato libre. Te creás la cuenta en 1 minuto, cargás un par de operaciones y ves cómo te calcula el winrate y drawdown real. Cero presión, probala cuando gustes!"
  },
  {
    id: "s4_invite_04",
    name: "Invitación Suave - Feedback de Colega",
    text: "Totalmente {name}. Como somos traders los que la construimos, nos sirve muchísimo el feedback de personas con tu nivel técnico. Entrá en trade-share.com, fijate qué te parece el journal y me contás si le agregarías alguna métrica para {topic} 📊"
  },
  {
    id: "s4_invite_05",
    name: "Invitación Suave - Espacio para su Comunidad",
    text: "Excelente {name}! Si querés darles a tus miembros un espacio ordenado con gráficos y bitácora, date una vuelta por trade-share.com. Cualquier duda que tengas sobre la configuración de tu sala me escribís por acá y te doy una mano personalmente."
  },
  {
    id: "s4_invite_06",
    name: "Invitación Suave - Herramientas Gratuitas",
    text: "Dale una mirada cuando puedas a trade-share.com {name} 🙌 Vas a ver que tener las métricas ordenadas te saca un peso de encima con las reglas de {prop_firm}. ¡Muchos éxitos en la sesión de hoy!"
  },
  {
    id: "s4_invite_07",
    name: "Invitación Suave - Canal @tradeshare.ok",
    text: "De una! También podés chusmear lo que publicamos en @tradeshare.ok en Instagram/Threads y acceder desde la bio a la plataforma (trade-share.com). Un gusto conectar y seguimos en contacto por acá!"
  },
  {
    id: "s4_invite_08",
    name: "Invitación Suave - Cierre Amigable",
    text: "Genial {name}, te mando un abrazo grande y te deseo una semana llena de trades limpios. Te dejo el acceso: trade-share.com por si querés auditar tu cuenta. Quedo a disposición para lo que necesites 📈"
  }
];

// ─────────────────────────────────────────────────────────────────────────
// PLANTILLAS B2B INSTITUCIONALES (Preservadas y compatibles)
// ─────────────────────────────────────────────────────────────────────────

export const B2B_TEMPLATES = {
  initial_contact: {
    id: 'b2b_01',
    name: 'Primer contacto - Trae tu comunidad a TradeShare',
    subject: 'Tu comunidad merece la infraestructura de TradeShare',
    text: `Hola @{username} 👋

Vi tu contenido sobre {tema_detectado} y me pareció de un nivel técnico impecable.

Te escribo porque estamos desplegando TradeShare para toda la comunidad hispanohablante. Es la plataforma integral creada específicamente para analistas y traders que buscan profesionalizar su comunidad y operativa.

¿Tenés seguidores y querés darles un entorno pro? Con TradeShare disponés de:

✅ Creación de tu comunidad privada con canales dedicados
✅ Bitácora Pro institucional auditada con IA y sincronización de trades
✅ Feed técnico para publicar análisis con TradingView integrado
✅ Infraestructura robusta y escalable sin fricciones ni barreras

Queremos reunir a los mejores traders del mercado. ¿Te gustaría que te envíe más detalles o preferís explorarlo en trade-share.com?

- Braiurato | TradeShare`
  },
  follow_up: {
    id: 'b2b_02',
    name: 'Follow up - Ecosistema Profesional',
    text: `@{username} retomo mi mensaje anterior 🙌

Solo quería recordarte que podés configurar tu sala oficial en TradeShare, conectar a tus miembros y activar la Bitácora Pro para auditar el rendimiento de tu estrategia.

Diseñamos la herramienta que siempre nos faltó a los traders profesionales.

¿Te interesa que te ayude a setear tu comunidad hoy mismo? Es el momento de liderar el mercado en trade-share.com 📊`
  },
  proposal_with_plans: {
    id: 'b2b_03',
    name: 'Propuesta - Infraestructura Institucional',
    text: `@{username} te detallo cómo estamos transformando el sector con TradeShare 👇

**INFRAESTRUCTURA DE ALTO RENDIMIENTO:**
• Creación de comunidades oficiales verificadas
• Servidores dedicados y experiencia web fluida
• Miembros ilimitados y salas de debate técnico
• Bitácora Pro con analítica avanzada de drawdown y win-rate

**NUESTRA VISIÓN:**
Crear el estándar definitivo para la industria del trading, compitiendo de frente con plataformas genéricas y ofreciendo a cada analista herramientas verdaderamente profesionales.

Entrá en trade-share.com y conocé el ecosistema. ¿Cuántos traders gestionás en tu canal? Te ayudo personalmente con la configuración de tu espacio.`
  },
  differentiators: {
    id: 'b2b_04',
    name: 'Por qué TradeShare vs alternativas genéricas',
    text: `¿Por qué TradeShare es la evolución para traders? 🎯

**Telegram / Discord / Skool:**
❌ Sin herramientas analíticas de trading integradas
❌ Sin bitácora auditada de operaciones
❌ Desorden y spam constante fuera de foco

**TradeShare (Ecosistema Dedicado):**
✅ Diseñado al 100% por traders para traders y analistas
✅ Bitácora Pro conectada para seguimiento de cuenta
✅ Comunidades organizadas por activos, estilos y timeframes
✅ Gráficos de TradingView nativos y ranking de consistencia
✅ Tu propia marca personal respaldada por track record real

Es el paso natural para consolidar una presencia profesional seria. Vamos a competir juntos.

¿Hablamos? trade-share.com`
  }
};

// ─────────────────────────────────────────────────────────────────────────
// HELPER FUNCTIONS Y MOTOR DE RENDERIZADO DINÁMICO
// ─────────────────────────────────────────────────────────────────────────

/**
 * Selecciona un elemento aleatorio de una lista
 */
export function pickRandom(array) {
  if (!Array.isArray(array) || array.length === 0) return '';
  return array[Math.floor(Math.random() * array.length)];
}

/**
 * Normaliza y formatea el nombre del usuario para que suene ultra humano
 */
export function formatHumanName(rawName = '') {
  let clean = String(rawName || '').replace(/^@+/, '').trim();
  if (!clean) return 'amigo';
  // Si tiene formato 'juan_trading' o 'juan.fx', extraer 'Juan'
  const basePart = clean.split(/[._\d]/)[0];
  if (basePart && basePart.length >= 3) {
    return basePart.charAt(0).toUpperCase() + basePart.slice(1).toLowerCase();
  }
  return clean;
}

/**
 * Mapea un hashtag o texto a una clave de tópico estandarizada
 */
export function normalizeTopicKey(input = '') {
  const text = String(input || '').toLowerCase();
  if (text.includes('gold') || text.includes('oro') || text.includes('xau')) return 'gold';
  if (text.includes('nasdaq') || text.includes('nq') || text.includes('us30') || text.includes('indice')) return 'nasdaq';
  if (text.includes('forex') || text.includes('eurusd') || text.includes('gbpusd') || text.includes('divisa')) return 'forex';
  if (text.includes('smc') || text.includes('smart') || text.includes('liquidez') || text.includes('fvg') || text.includes('order')) return 'smc';
  if (text.includes('fondeo') || text.includes('prop') || text.includes('ftmo') || text.includes('challenge') || text.includes('cuentafondeada')) return 'propfirm';
  if (text.includes('psico') || text.includes('emocion') || text.includes('disciplina') || text.includes('fomo') || text.includes('mente')) return 'psicotrading';
  if (text.includes('crypto') || text.includes('cripto') || text.includes('btc') || text.includes('bitcoin')) return 'crypto';
  return 'general';
}

/**
 * Renderiza una plantilla reemplazando todas las variables dinámicas
 * y aplicando fallbacks naturales si falta algún valor.
 */
export function renderTemplate(templateStr, vars = {}) {
  if (!templateStr || typeof templateStr !== 'string') return '';

  const cleanUser = String(vars.username || vars.user || '').replace(/^@+/, '').trim();
  const name = vars.name || formatHumanName(cleanUser) || 'colega';
  const topicKey = normalizeTopicKey(vars.topic || vars.category || vars.detectedCategory || '');
  
  // Asignar par por defecto según el tópico si no fue provisto
  let pair = vars.pair;
  if (!pair) {
    if (topicKey === 'gold') pair = 'XAUUSD (Oro)';
    else if (topicKey === 'nasdaq') pair = 'Nasdaq (NQ)';
    else if (topicKey === 'forex') pair = 'EURUSD / GBPUSD';
    else if (topicKey === 'crypto') pair = 'Bitcoin (BTC)';
    else pair = pickRandom(DYNAMIC_DEFAULTS.pairs);
  }

  const compliment = vars.compliment || pickRandom(DYNAMIC_DEFAULTS.compliments);
  const session = vars.session || pickRandom(DYNAMIC_DEFAULTS.sessions);
  const prop_firm = vars.prop_firm || pickRandom(DYNAMIC_DEFAULTS.prop_firms);
  const pain_point = vars.pain_point || pickRandom(['la sobreoperativa', 'el control del drawdown', 'la disciplina en el plan', 'el manejo de las emociones']);
  const topicName = vars.topic || topicKey;

  let rendered = templateStr
    .replaceAll('{name}', name)
    .replaceAll('{username}', cleanUser || name)
    .replaceAll('{user}', cleanUser || name)
    .replaceAll('{topic}', topicName)
    .replaceAll('{tema_detectado}', topicName)
    .replaceAll('{pair}', pair)
    .replaceAll('{compliment}', compliment)
    .replaceAll('{session}', session)
    .replaceAll('{prop_firm}', prop_firm)
    .replaceAll('{pain_point}', pain_point);

  return rendered;
}

/**
 * Obtiene una plantilla aleatoria para cualquiera de los 4 pasos del embudo
 * @param {number|string} step 1 | 2 | 3 | 4
 * @param {string} topic Tópico opcional para afinar el contexto
 */
export function getFunnelTemplate(step, topic = 'general') {
  const stepNum = Number(step);
  const topicKey = normalizeTopicKey(topic);

  switch (stepNum) {
    case 1: {
      const topicList = STEP_1_COMMENTS[topicKey] || STEP_1_COMMENTS.general;
      return pickRandom(topicList);
    }
    case 2:
      return pickRandom(STEP_2_INITIAL_DMS);
    case 3:
      return pickRandom(STEP_3_TRADESHARE_INQUIRIES);
    case 4:
      return pickRandom(STEP_4_SOFT_INVITATIONS);
    default:
      return pickRandom(STEP_2_INITIAL_DMS);
  }
}

/**
 * Retorna el catálogo completo con todas las plantillas para inspección / CRM
 */
export function getAllTemplatesCatalog() {
  let step1Count = 0;
  Object.values(STEP_1_COMMENTS).forEach(arr => { step1Count += arr.length; });

  return {
    summary: {
      totalStep1Comments: step1Count,
      totalStep2DMs: STEP_2_INITIAL_DMS.length,
      totalStep3Inquiries: STEP_3_TRADESHARE_INQUIRIES.length,
      totalStep4Invitations: STEP_4_SOFT_INVITATIONS.length,
      totalB2BTemplates: Object.keys(B2B_TEMPLATES).length,
      grandTotal: step1Count + STEP_2_INITIAL_DMS.length + STEP_3_TRADESHARE_INQUIRIES.length + STEP_4_SOFT_INVITATIONS.length + Object.keys(B2B_TEMPLATES).length
    },
    step_1_comments: STEP_1_COMMENTS,
    step_2_initial_dms: STEP_2_INITIAL_DMS,
    step_3_tradeshare_inquiries: STEP_3_TRADESHARE_INQUIRIES,
    step_4_soft_invitations: STEP_4_SOFT_INVITATIONS,
    b2b_templates: B2B_TEMPLATES
  };
}
