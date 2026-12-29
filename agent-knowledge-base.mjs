/**
 * agent-knowledge-base.mjs — Base de conocimiento concreta por rol del equipo IA.
 * ─────────────────────────────────────────────────────────────
 * Lo que un profesional de contenido para Instagram sabe y aplica (2026), escrito como reglas de trabajo:
 * cómo reparte Instagram, ganchos que frenan el scroll, estructuras que retienen por formato, errores que
 * hunden una pieza y la voz de cada cuenta de la agencia. Sin cifras inventadas: solo criterios de oficio
 * y señales que el propio Instagram explicó públicamente.
 * Se suma al prompt de cada rol desde buildTrainedSystemPrompt (agency-ai-bible.mjs).
 */

/** Cómo decide Instagram a quién mostrarle una pieza (criterios públicos de la plataforma). */
export const PLATFORM_SIGNALS = [
  'Instagram reparte según lo que la gente HACE con la pieza: cuánto tiempo la mira, si la manda por mensaje a alguien (compartidos), si la guarda y si comenta. Los "me gusta" pesan menos que un envío o un guardado.',
  'Los primeros segundos deciden todo: si la mayoría pasa de largo enseguida, el reel deja de mostrarse a gente nueva. El gancho no es un adorno, es la puerta.',
  'Instagram favorece lo ORIGINAL: reposts sin cambios o con marca de agua de otra app pierden distribución. Cada pieza tiene que verse hecha para esta cuenta.',
  'La búsqueda de Instagram lee el texto: palabras clave del rubro en la primera línea del texto de publicación y en el texto en pantalla ayudan a que te encuentren (sin llenar de hashtags).',
  'Mucha gente mira sin sonido: el mensaje tiene que entenderse con subtítulos o texto en pantalla, y el audio tiene que sumar cuando lo activan.',
  'Si alguien no desliza un carrusel, Instagram se lo puede volver a mostrar empezando por la segunda lámina: la lámina 2 también tiene que enganchar sola.',
  'Las historias las ven sobre todo quienes ya siguen: sirven para conversación y confianza (encuestas, preguntas, respuestas por mensaje), no para alcance frío.'
];

/** Ganchos que frenan el scroll: tipo, cómo se arma y ejemplo de estructura (sin cifras). */
export const HOOK_PATTERNS = [
  { id: 'error_caro', how: 'Nombrar un error concreto que el público comete sin saberlo y que le cuesta algo.', example: '«Este error te está frenando la cuenta y no lo ves»' },
  { id: 'contradiccion', how: 'Ir contra un consejo popular del rubro y prometer explicar por qué.', example: '«Dejá de publicar todos los días (te explico)»' },
  { id: 'situacion_pov', how: 'Escena cotidiana reconocible en primera persona, en plena acción.', example: '«Cuando el cliente te dice "después te aviso"…»' },
  { id: 'pregunta_especifica', how: 'Pregunta que solo se hace quien tiene ese problema exacto (no genérica).', example: '«¿Te pasa que te ven las historias pero nadie te escribe?»' },
  { id: 'lista_corta', how: 'Promesa de una lista corta y escaneable con criterio de selección claro.', example: '«3 señales de que tu cuenta necesita un cambio»' },
  { id: 'secreto_de_oficio', how: 'Mostrar algo que se aprende adentro del rubro y nadie cuenta.', example: '«Lo que hacemos antes de cada campaña y nadie te dice»' },
  { id: 'antes_despues', how: 'Contraste visual o de proceso entre cómo estaba y cómo quedó (solo con casos reales, sin resultados inventados).', example: '«Así estaba esta cuenta… y así la dejamos»' },
  { id: 'reaccion_opinion', how: 'Reaccionar con opinión fuerte y argumentada a algo que circula en el rubro.', example: '«Vi este consejo y no estoy de acuerdo»' },
  { id: 'loop_visual', how: 'Arrancar con la imagen más llamativa del final (o algo que se rompe, cae, explota) y volver al principio.', example: 'Primer cuadro: el resultado; después: cómo se llegó.' }
];

/** Estructuras que retienen por formato. */
export const FORMAT_STRUCTURES = {
  reel: [
    'Gancho (0–2 s): tensión abierta con imagen en movimiento y texto en pantalla de pocas palabras. Nunca saludo, nunca logo, nunca "hola, hoy les voy a hablar".',
    'Desarrollo: cada 2–3 s algo cambia (plano, apoyo visual, texto, gesto) para renovar la atención; cada frase hablada tiene algo que mostrar.',
    'Valor concreto: un paso, un ejemplo o una distinción que la persona pueda usar hoy. Mejor una idea bien explicada que cinco tiradas.',
    'Remate antes del pedido: la conclusión se dice ANTES del CTA, así el que se va igual se lleva el valor.',
    'Un solo pedido al final, coherente con la pieza: guardar si es útil, mandárselo a alguien si es identificable, comentar una palabra si querés conversación.',
    'Duración: lo que la idea necesita y ni un segundo más; si algo no suma retención, se corta.'
  ],
  carrusel: [
    'Portada = promesa clara + motivo para deslizar (titular corto, una palabra destacada). La lámina 2 engancha sola (Instagram puede mostrarla primero).',
    'Una idea por lámina, en progresión: cada lámina responde la pregunta que dejó la anterior; nada se repite.',
    'Formato que se guarda: pasos, checklist, comparación "esto sí / esto no", errores y su arreglo, mini guía.',
    'Última lámina: resumen de una línea + pedido (guardar para después, mandárselo a alguien, comentar).',
    'Texto legible en el celular: poco texto por lámina, contraste alto, márgenes seguros y el mismo sistema visual en todas.'
  ],
  historia: [
    'Cada historia se entiende sola y en 2 segundos: una frase fuerte, nada de bloques largos.',
    'Pensadas para conversar: preguntá algo fácil de responder, pedí opinión con una encuesta o invitá a escribir por mensaje.',
    'Mostrá lo que no entra en el feed: proceso, detrás de escena, opinión del día, pruebas reales.',
    'Respetá las zonas seguras (arriba el perfil, abajo la barra de respuesta) y no uses lenguaje de carrusel ("deslizá").'
  ],
  avatar: [
    'Clip de avatar de 10 s = 3 frases cortas que se cortan por separado: gancho, conector y cierre, con pausa en silencio entre una y otra.',
    'Las frases del avatar abren, conectan y cierran el reel; los apoyos visuales cuentan el resto. Nada tapa la cara.',
    'Gestos de manos naturales que acompañan la idea; encuadre fijo y misma ropa para que los cortes empalmen.'
  ],
  dibujo: [
    'Gancho visual en los primeros 2 s en plena acción (algo pasa, algo se rompe, alguien entra corriendo); nunca un personaje quieto saludando.',
    'Protagonista con un DESEO claro y un OBSTÁCULO concreto; el conflicto escala y hay un giro que cambia lo que creíamos.',
    'Final que invita a comentar: dilema ("¿vos qué hacías?"), bando ("¿team X o team Y?") o cliffhanger al próximo capítulo.'
  ]
};

/** Errores que hunden una pieza. */
export const COMMON_MISTAKES = [
  'Arrancar con contexto, saludo o presentación en vez de la tensión.',
  'Prometer en el gancho algo que la pieza no cumple (la gente se va y Instagram lo nota).',
  'Lenguaje de folleto o motivacional vacío ("potenciá tu marca", "llevá tu negocio al siguiente nivel"): no dice nada concreto.',
  'Cifras, resultados, porcentajes o testimonios inventados. Solo datos reales del cliente o ninguno.',
  'Tres pedidos al final (seguime, comentá, compartí, link en bio): uno solo.',
  'Repetir el mismo gancho, plantilla o apoyo visual en piezas seguidas: la audiencia lo registra y deja de mirar.',
  'Texto en pantalla largo, chico o sobre fondo claro sin contraste; subtítulos que tapan la cara.',
  'Hablarle a "todos": cuanto más específico el público y el problema, más se comparte.'
];

/** Qué sabe cada rol (bloques de este archivo que se le suman al prompt). */
const ROLE_KNOWLEDGE = {
  script_writer: { signals: true, hooks: true, formats: ['reel', 'avatar'], mistakes: true },
  video_editor: { signals: true, formats: ['reel', 'avatar'], mistakes: true },
  voice_director: { formats: ['reel'] },
  director_mentor: { signals: true, hooks: true, formats: ['reel', 'avatar'], mistakes: true },
  quality_judge: { signals: true, hooks: true, formats: ['reel', 'carrusel', 'historia'], mistakes: true },
  carousel_director: { signals: true, hooks: true, formats: ['carrusel'], mistakes: true },
  carousel_grid: { formats: ['carrusel'], mistakes: true },
  prompt_architect: { signals: true, hooks: true, formats: ['carrusel'], mistakes: true },
  story_director: { signals: true, formats: ['historia'], mistakes: true },
  calendar_strategist: { signals: true, formats: ['reel', 'carrusel', 'historia'] },
  viral_researcher: { signals: true, hooks: true, mistakes: true },
  niche_problems: { hooks: true },
  marketing_consultant: { signals: true, formats: ['reel', 'carrusel', 'historia'] },
  ads_specialist: { hooks: true },
  cartoon_showrunner: { signals: true, formats: ['dibujo'], mistakes: true },
  stock_curator: {},
  dm_assistant: {},
  prospect_outreach: {},
  system_auditor: {}
};

/**
 * Voz de cada cuenta de la agencia (por @usuario, en minúsculas). Lo que no está acá sale del rubro y
 * del dossier del cliente. Las anécdotas personales SOLO pueden salir de las historias reales del dossier.
 */
export const ACCOUNT_VOICES = {
  braianiurato: 'Cuenta personal de Braian, fundador de TradeShare. Habla en primera persona como trader que comparte lo que aprende: directo, honesto, técnico pero entendible, mostrando proceso, disciplina y errores propios. Educativo siempre: nunca promete ganancias ni da señales de compra/venta, y aclara que no es asesoría financiera cuando hace falta.',
  'tradeshare.tucomunidad': 'Cuenta de la comunidad TradeShare (trading, finanzas, mentalidad y hábitos económicos). Voz de comunidad ("nosotros", "acá"), educativa y cercana: conceptos claros, errores comunes del trader, gestión del riesgo y psicología. Nunca promete ganancias ni muestra resultados inventados.',
  agenciaksmarketing: 'Cuenta de la agencia de Karen (Studio KS Marketing). Le habla a dueños de negocios y emprendedores que manejan su Instagram: voz de experta cercana que detecta errores, explica por qué pasan y da el arreglo concreto. Ejemplos de cuentas sin nombres ni números inventados. El pedido natural es escribir por mensaje o guardar.',
  karenisilva: 'Cuenta personal de Karen. Primera persona, cálida y genuina: su mirada de emprendedora, el detrás de escena de su trabajo y su día a día. Opinión propia y vulnerabilidad real; nada de tono de folleto. Las anécdotas solo pueden ser las reales del dossier.',
  modovida5: 'Cuenta Modo Vida: comunidad de inspiración, entretenimiento y experiencias cotidianas. Voz liviana, positiva y de identificación ("a todos nos pasó"): situaciones del día a día, pequeños hábitos y momentos que dan ganas de mandárselo a alguien. Sin sermones ni frases de autoayuda vacías.'
};

export function accountVoiceFor(client = {}) {
  const handle = String(client?.igHandle || '').replace(/^@/, '').trim().toLowerCase();
  return ACCOUNT_VOICES[handle] || '';
}

/** Bloque de conocimiento para el prompt del rol (y la voz de la cuenta si hay cliente). */
export function buildKnowledgeBlock(role = '', { client = null, maxChars = 3800 } = {}) {
  const spec = ROLE_KNOWLEDGE[role];
  const parts = [];
  // La voz de la cuenta va primero: si el bloque se recorta, lo que se pierde es oficio general, no la identidad.
  const voice = client ? accountVoiceFor(client) : '';
  if (voice) parts.push(`VOZ DE ESTA CUENTA: ${voice}`);
  if (spec) {
    if (spec.signals) parts.push(`CÓMO REPARTE INSTAGRAM (2026):\n- ${PLATFORM_SIGNALS.join('\n- ')}`);
    if (spec.hooks) parts.push(`GANCHOS QUE FRENAN EL SCROLL (elegí el que sirva a la idea y rotá; no copies el ejemplo):\n- ${HOOK_PATTERNS.map(h => `${h.how} Ej.: ${h.example}`).join('\n- ')}`);
    for (const f of spec.formats || []) {
      const s = FORMAT_STRUCTURES[f];
      if (s?.length) parts.push(`ESTRUCTURA QUE RETIENE (${f.toUpperCase()}):\n- ${s.join('\n- ')}`);
    }
    if (spec.mistakes) parts.push(`ERRORES QUE HUNDEN UNA PIEZA (prohibidos):\n- ${COMMON_MISTAKES.join('\n- ')}`);
  }
  let out = '';
  for (const p of parts) {
    if (out && out.length + p.length + 2 > maxChars) continue;
    out += (out ? '\n\n' : '') + p;
  }
  return out;
}
