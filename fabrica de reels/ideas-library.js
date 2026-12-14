/* Biblioteca Editorial Agente Master — Studio KS Marketing (Offline + BD + Saludos por Hora).
 * Guiones enriquecidos con psicología del consumidor, 6 pilares editoriales, 14 fórmulas de gancho,
 * 10 tipos de interacción, micro-mensajes dinámicos para retención y mapeo directo a las
 * plantillas visuales de la Fábrica (render-presets, ks-templates, motion-stickers y sfx-engine).
 */
(() => {
  'use strict';

  const STYLE_PROFILES = {
    'impacto-viral': {
      templates: ['tiktok', 'kinetic-marquee', 'poster', 'ember', 'comic', 'hook-neon', 'hot-take', 'mistake-fix'],
      stickers: ['fire-pulse', 'alert-shake', 'arrow-down', 'click-cursor'],
      sfx: ['whoosh-fast', 'pop-triple', 'stamp-thud'],
      beatSkin: 'sticker'
    },
    'editorial-lujo': {
      templates: ['editorial', 'cita', 'minimal', 'monocromo', 'beauty-script', 'script-serif-clean', 'signature-minimal', 'luxury-lookbook', 'founder-story'],
      stickers: ['sparkle-burst', 'arrow-curved', 'highlight-circle'],
      sfx: ['chime', 'sparkle-rise', 'bell-soft'],
      beatSkin: 'glass'
    },
    'canva-dinamico': {
      templates: ['collage-moda', 'verano-pop', 'split-diagonal', 'story-poll', 'gradient-aurora', 'scrapbook-cut', 'arch-window', 'before-after', 'community-poll'],
      stickers: ['eyes-look', 'arrow-right', 'tap-finger', 'check-pop'],
      sfx: ['bubble-pop', 'camera-swipe', 'marimba-hit'],
      beatSkin: 'bubble'
    },
    'educativo-estructurado': {
      templates: ['cristal', 'split', 'cuaderno', 'tarjeta', 'phone-mockup', 'mini-tutorial', 'myth-buster', 'checklist-save', 'faq-fast'],
      stickers: ['check-pop', 'arrow-right', 'highlight-circle', 'tap-finger'],
      sfx: ['ui-click', 'card-flip', 'notification'],
      beatSkin: 'rounded'
    },
    'cine-storytelling': {
      templates: ['cine', 'film-strip', 'polaroid', 'retro', 'solar', 'bosque', 'day-in-life', 'behind-scenes'],
      stickers: ['sparkle-burst', 'heart-pop', 'arrow-curved'],
      sfx: ['whoosh', 'shutter', 'soft-impact'],
      beatSkin: 'glass'
    },
    'tech-futuro': {
      templates: ['neon', 'terminal', 'vhs', 'oceano', 'quick-win', 'vibrante'],
      stickers: ['lightning-zap', 'click-cursor', 'arrow-right'],
      sfx: ['laser-sweep', 'digital-pulse', 'glitch'],
      beatSkin: 'neon'
    },
    'ks-alto-impacto': {
      templates: ['editorial', 'tiktok', 'kinetic-marquee', 'gradient-aurora', 'split-diagonal'],
      ksPresets: [
        'libre_neon', 'libre_clasica', 'libre_oferta', 'libre_tips',
        'libre_foto_izq', 'libre_titulo_arriba', 'libre_nuevo', 'libre_circulo',
        'libre_foto_der', 'libre_pincelada', 'libre_tip', 'libre_frase', 'libre_retrato'
      ],
      stickers: ['tap-finger', 'click-cursor', 'sparkle-burst', 'arrow-down'],
      sfx: ['pop-triple', 'glamour-shine', 'mouse-click'],
      beatSkin: 'gradient'
    },
    'limpio-organico': {
      templates: ['kinetic-clean', 'aesthetic-play', 'filtro-cine', 'filtro-vivido', 'filtro-calido', 'filtro-luminoso', 'simple-limpio', 'simple-abajo'],
      stickers: ['eyes-look', 'heart-pop', 'check-pop'],
      sfx: ['pop', 'bell-soft', 'swoosh'],
      beatSkin: 'pill'
    }
  };
  const STYLE_KEYS = Object.keys(STYLE_PROFILES).filter(k => k !== 'ks-alto-impacto');

  function hashStr(s) {
    let h = 2166136261;
    const str = String(s || '');
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function normHookKey(s) {
    return String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
  }

  function pickStyleFor(item = {}, idx = 0) {
    if (item.visualStyle && STYLE_PROFILES[item.visualStyle]) return item.visualStyle;
    if (item.topicId === 'ks-disenos' || item.ksPreset) return 'ks-alto-impacto';
    const topic = String(item.topicId || '').toLowerCase();
    const pillar = String(item.pillar || '').toLowerCase();
    if (/ia\b|trading/.test(topic) && idx % 2 === 0) return 'tech-futuro';
    if (/estet|moda|inmob|psicol/.test(topic) && (pillar === 'emocional' || idx % 3 === 0)) return 'editorial-lujo';
    if (pillar === 'educativo') return idx % 2 === 0 ? 'educativo-estructurado' : 'canva-dinamico';
    if (pillar === 'autoridad') return idx % 2 === 0 ? 'editorial-lujo' : 'educativo-estructurado';
    if (pillar === 'entretenimiento') return idx % 2 === 0 ? 'canva-dinamico' : 'impacto-viral';
    if (pillar === 'emocional') return idx % 2 === 0 ? 'cine-storytelling' : 'limpio-organico';
    if (pillar === 'comercial' || pillar === 'conversion') return idx % 2 === 0 ? 'impacto-viral' : 'canva-dinamico';
    return STYLE_KEYS[(hashStr(item.hook || '') + idx) % STYLE_KEYS.length];
  }

  function deriveMessages(reveal, hook2) {
    const out = [];
    const parts = String(reveal || '')
      .split(/(?<=[.!?])\s+|\s*·\s*|\s[—–-]\s/)
      .map(s => s.replace(/^[¿¡"'\s]+|["'\s.]+$/g, '').trim())
      .filter(s => s.length >= 10 && s.length <= 64);
    for (const p of parts) {
      if (out.length >= 3) break;
      if (!out.some(x => x.toLowerCase() === p.toLowerCase())) out.push(p);
    }
    if (!out.length && hook2) out.push(hook2.slice(0, 56));
    return out;
  }

  /* Capa de migración editorial: convierte bancos legados y CSV en guiones
     problema → explicación → solución, sin cambiar sus IDs ni conceptos. */
  function upgradeStrategy(item) {
    const wasLegacy = item.strategyVersion !== 'ks-hook-puente-entrega-v2';
    const profiles = {
      marketing: ['negocios que publican sin convertir', 'un diagnóstico de mensaje y una secuencia de contenido', 'atraer consultas calificadas'],
      ventas: ['personas que preguntan pero no avanzan', 'ordenar la propuesta y el seguimiento', 'recuperar oportunidades reales'],
      trading: ['traders que entran por impulso y exponen de más', 'riesgo fijo, plan y bitácora antes de operar', 'proteger capital y decidir con criterio'],
      finanzas: ['personas que llegan a fin de mes sin saber adónde se fue el dinero', 'registrar gastos y priorizar decisiones medibles', 'ordenar sus finanzas sin promesas mágicas'],
      dinero: ['personas que ahorran solo cuando sobra', 'separar objetivos y automatizar una regla posible', 'ganar previsibilidad en su presupuesto'],
      ia: ['equipos que repiten tareas manuales y pierden tiempo', 'mapear el proceso antes de elegir una automatización', 'ahorrar trabajo sin perder revisión humana'],
      productividad: ['personas ocupadas que terminan el día sin avanzar', 'elegir una prioridad y proteger un bloque de foco', 'recuperar tiempo útil'],
      creadores: ['creadores con vistas pero sin una comunidad clara', 'un mensaje específico y una llamada a conversar', 'convertir atención en oportunidades'],
      emprendimiento: ['emprendedores que hacen de todo y no saben qué priorizar', 'ordenar el cuello de botella antes de sumar acciones', 'avanzar con una decisión concreta'],
      psicologia: ['personas que repiten un hábito que les hace mal', 'observar el disparador y elegir un paso acompañable', 'pedir ayuda adecuada cuando hace falta']
    };
    const key = String(item.topicId || '').toLowerCase();
    const p = Object.entries(profiles).find(([k]) => key.includes(k))?.[1] || [String(item.topic || 'este tema').toLowerCase(), 'observar la situación, entender la causa y probar un cambio concreto', 'resolverlo con más claridad'];
    const originalConcept = item.originalConcept || { hook: item.hook || '', reveal: item.reveal || '' };
    item.problem = String(item.problem || `El problema aparece cuando ${p[0]} y se intenta resolverlo sin revisar la causa.`).trim();
    item.development = String(item.development || `${item.reveal || 'La situación suele repetirse en decisiones cotidianas'}; si no se detecta a tiempo, cuesta tiempo, dinero o tranquilidad.`).trim();
    item.bridge = String(item.bridge || item.hook2 || `Y no siempre es por ${p[0].split(' ')[0]}: muchas veces la causa está en cómo se está encarando el proceso.`).trim();
    item.value = String(item.value || `Antes de buscar una herramienta o contratar, revisá qué parte del proceso falla y qué señal concreta mostraría una mejora.`).trim();
    item.solution = String(item.solution || `Probá este orden: identificá el punto crítico, aplicá ${p[1]} y revisá el resultado antes de cambiar todo.`).trim();
    item.delivery = String(item.delivery || `${item.value} ${item.solution}`).trim();
    item.application = String(item.application || `Aplicalo esta semana: revisá una situación real, elegí un cambio concreto y medí qué mejora.`).trim();
    item.question = String(item.question || `¿Qué parte de esta situación te pasa más seguido?`).trim();
    item.interactionQuestion = item.question;
    item.contactReason = String(item.contactReason || `Una consulta permite adaptar el método a tu caso y evitar recomendaciones genéricas.`).trim();
    item.cta = String(item.cta || `Escribinos “CASO” y te orientamos según tu situación.`).trim();
    item.reveal = wasLegacy ? `${item.value} ${item.solution}` : String(item.reveal || `${item.value} ${item.solution}`).trim();
    if (wasLegacy) {
      item.description = `${item.hook}\n\n${item.bridge}\n\n${item.problem}\n\n${item.delivery}\n\n${item.application}\n\n${item.cta}`;
      item.voiceover = [item.hook, item.bridge, item.problem, item.development, item.delivery, item.application, item.question, item.cta].filter(Boolean).join('. ');
    }
    if (!Number(item.estimatedDuration)) {
      const words = item.voiceover.split(/\s+/).filter(Boolean).length;
      const type = `${item.contentType || ''} ${item.contentFormat || ''} ${item.pillar || ''} ${item.framework || ''}`.toLowerCase();
      const min = /hist|caso|story|detr[aá]s/.test(type) ? 28 : /tutorial|educ|paso|gu[ií]a/.test(type) ? 22 : /compar|mito|debate|opini/.test(type) ? 16 : 11;
      const max = /hist|caso|story|detr[aá]s/.test(type) ? 52 : /tutorial|educ|paso|gu[ií]a/.test(type) ? 38 : /compar|mito|debate|opini/.test(type) ? 27 : 18;
      item.estimatedDuration = Math.max(min, Math.min(max, Math.round(words / 2.45 + 3)));
    }
    item.messages = Array.isArray(item.messages) && item.messages.length ? item.messages : [
      `Problema: ${p[0].slice(0, 48)}`,
      'La causa suele pasar desapercibida',
      'Qué revisar antes de decidir',
      'Un paso concreto para probar hoy',
      `Resultado buscado: ${p[2].slice(0, 40)}`
    ];
    item.originalConcept = originalConcept;
    item.hook2 = item.bridge;
    item.scriptSections = { hook: item.hook, bridge: item.bridge, problem: item.problem, development: item.development, delivery: item.delivery, application: item.application, interaction: item.question, cta: item.cta };
    item.strategyVersion = 'ks-hook-puente-entrega-v2';
    item.strategyChecklist = { hook: !!item.hook, bridge: !!item.bridge, problem: !!item.problem, development: !!item.development, solution: !!item.solution, value: !!item.value, delivery: !!item.delivery, application: !!item.application, contactReason: !!item.contactReason, interaction: !!item.question, cta: !!item.cta };
    return item;
  }

  function computeScore(item) {
    if (item.score && typeof item.score === 'object' && item.score.average) return item.score;
    const hook = String(item.hook || '').trim();
    const reveal = String(item.reveal || '').trim();
    const hook2 = String(item.hook2 || '').trim();
    const cta = String(item.cta || '').trim();
    const msgs = Array.isArray(item.messages) ? item.messages : [];
    const gancho = Math.min(10, 7 + (hook.length >= 16 && hook.length <= 72 ? 2 : 1) + (hook2 ? 1 : 0));
    const retencion = Math.min(10, 7 + (hook2 ? 1 : 0) + (msgs.length >= 2 ? 1.5 : 0.5) + (reveal.length >= 60 ? 0.5 : 0));
    const claridad = Math.min(10, 7 + (reveal.length >= 50 && reveal.length <= 320 ? 2 : 1) + (cta ? 1 : 0));
    const interaccion = Math.min(10, 7 + (cta ? 2 : 0.5) + (item.pinnedComment ? 1 : 0));
    const avg = Number(((gancho + retencion + claridad + interaccion + 8.6 * 5) / 9).toFixed(1));
    return { gancho, retencion, claridad, interaccion, average: avg, passed: avg >= 8 };
  }

  /** Completa metadata de Agente Master y plan visual para cualquier guion (CSV, IA o banco). */
  function enrichScript(raw = {}, idx = 0) {
    const item = { ...raw };
    const h = hashStr(`${item.hook || ''}|${item.topicId || ''}|${idx}`);
    if (!item.hook2) {
      const hook2Bank = [
        'Mirá este detalle antes de seguir igual',
        'La mayoría pasa esto por alto',
        'El punto clave aparece en segundos',
        'Hacé este ajuste simple hoy mismo',
        'Esto explica por qué no te estaba rindiendo'
      ];
      item.hook2 = hook2Bank[h % hook2Bank.length];
    }
    if (!Array.isArray(item.messages) || !item.messages.length) {
      item.messages = deriveMessages(item.reveal, item.hook2);
    }
    if (!item.cta) {
      const rev = String(item.reveal || '');
      const m = rev.match(/((?:Coment[aá]|Escrib[ií]|Guard[aá]|Etiquet[aá]|Respond[eé]|Prob[aá]|Cont[aá])[^.!?]*[.!?]?)/i);
      item.cta = m ? m[1].trim() : 'Guardalo y escribinos por mensaje si querés aplicarlo.';
    }
    if (!item.highlight) {
      const words = String(item.hook || '').replace(/[¿?¡!"]/g, '').trim().split(/\s+/).filter(Boolean);
      item.highlight = words.slice(-3).join(' ');
    }
    if (!item.pillar) {
      const pillars = ['educativo', 'autoridad', 'conversion', 'entretenimiento', 'comercial', 'emocional'];
      item.pillar = pillars[h % pillars.length];
    }
    const visualStyle = pickStyleFor(item, idx);
    const prof = STYLE_PROFILES[visualStyle] || STYLE_PROFILES['impacto-viral'];
    item.visualStyle = visualStyle;
    item.suggestedTemplate = item.suggestedTemplate || prof.templates[(h + idx) % prof.templates.length];
    if (visualStyle === 'ks-alto-impacto' && !item.ksPreset) {
      const ksList = prof.ksPresets || STYLE_PROFILES['ks-alto-impacto'].ksPresets;
      item.ksPreset = ksList[(h + idx) % ksList.length];
    }
    if (!Array.isArray(item.suggestedStickers) || !item.suggestedStickers.length) {
      item.suggestedStickers = [prof.stickers[h % prof.stickers.length], prof.stickers[(h + 1) % prof.stickers.length]];
    }
    if (!Array.isArray(item.suggestedSfx) || !item.suggestedSfx.length) {
      item.suggestedSfx = [prof.sfx[h % prof.sfx.length], prof.sfx[(h + 1) % prof.sfx.length]];
    }
    item.beatSkin = item.beatSkin || prof.beatSkin;
    if (!item.coverText) {
      item.coverText = String(item.hook || '').split(/\s+/).slice(0, 4).join(' ');
    }
    if (!item.pinnedComment) {
      item.pinnedComment = `¿Querés que lo adaptemos a tu caso? ${item.cta}`;
    }
    if (!item.voiceover) {
      item.voiceover = [item.hook, item.hook2, ...(item.messages || []), item.reveal].filter(Boolean).join('. ');
    }
    upgradeStrategy(item);
    item.score = computeScore(item);
    return item;
  }

  function getTimeGreetingSlot(date = new Date()) {
    const h = date.getHours();
    if (h >= 5 && h < 13) return { id: 'buenos-dias', label: 'Buenos días', badge: 'BUENOS DÍAS' };
    if (h >= 13 && h < 20) return { id: 'buenas-tardes', label: 'Buenas tardes', badge: 'BUENAS TARDES' };
    return { id: 'buenas-noches', label: 'Buenas noches', badge: 'BUENAS NOCHES' };
  }

  const greetingBanks = {
    'buenos-dias': {
      label: '☀️ Buenos días (Mañana 05–12h)',
      tags: '#buenosdias #productividad #emprendedores #reels',
      items: [
        { hook: '¡Buenos días! Elegí UNA prioridad antes de abrir mensajes', hook2: 'Arrancar reaccionando te roba la mañana', reveal: 'Definí tu tarea de mayor impacto en los primeros 15 minutos y recién después revisá notificaciones. Comentá cuál es tu prioridad hoy.', cta: 'Comentá tu prioridad de hoy', pillar: 'educativo', visualStyle: 'limpio-organico' },
        { hook: 'Buenos días: ¿arrancaste con plan o apagando incendios?', hook2: 'Un ajuste de 3 minutos ordena el día', reveal: 'Anotá 3 bloques concretos: 1 venta, 1 entrega y 1 mejora. Guardalo para mañana a la mañana.', cta: 'Guardalo para tu rutina de mañana', pillar: 'entretenimiento', visualStyle: 'canva-dinamico' },
        { hook: 'El error de las 9 AM que frena tus ventas', hook2: 'No es falta de tiempo, es falta de foco', reveal: 'Dejar el seguimiento de consultas para la tarde enfría al cliente. Respondé primero los mensajes de ayer. Comentá "FOCO" si te sirve.', cta: 'Comentá "FOCO" y te pasamos la guía', pillar: 'conversion', visualStyle: 'impacto-viral' },
        { hook: 'Buenos días a los que hoy destraban ese pendiente clave', hook2: 'Una acción concreta vale más que mil ideas', reveal: 'Dividí ese proyecto en un paso de 20 minutos y empezá ahora. Contanos abajo qué vas a sacar hoy.', cta: 'Contanos qué vas a resolver hoy', pillar: 'emocional', visualStyle: 'cine-storytelling' },
        { hook: '¡Buen día! ¿Qué te gustaría destrabar esta semana en tu marca?', hook2: 'A veces alcanza con ordenar el mensaje', reveal: 'Escribinos en comentarios qué parte te cuesta más (ideas, edición o ventas) y te damos una recomendación puntual.', cta: 'Dejá tu consulta en comentarios', pillar: 'conversion', visualStyle: 'educativo-estructurado' },
        { hook: 'Buen día: 1% mejor hoy en tu negocio', hook2: 'La constancia gana al impulso aislado', reveal: 'Revisá una publicación vieja que funcionó bien y mejorale el gancho para esta semana. ¿Cuál vas a reciclar?', cta: 'Guardá este recordatorio', pillar: 'autoridad', visualStyle: 'editorial-lujo' },
        { hook: 'Café en mano: regla simple antes de publicar hoy', hook2: 'Si no se entiende en 2 segundos, ajustalo', reveal: 'Leé tu título en voz alta: si suena largo o genérico, acortalo a la mitad antes de subirlo. Comentá "LISTO" si lo probás.', cta: 'Comentá "LISTO" si lo aplicás', pillar: 'educativo', visualStyle: 'canva-dinamico' },
        { hook: 'Buenos días: ¿qué resultado querés celebrar esta noche?', hook2: 'Lo que medís temprano se cumple mejor', reveal: 'Ponete un objetivo medible y realista para cerrar antes de las 19 h. Escribilo abajo para comprometerte.', cta: 'Escribí tu meta del día abajo', pillar: 'emocional', visualStyle: 'limpio-organico' }
      ]
    },
    'buenas-tardes': {
      label: '🌤 Buenas tardes (Tarde 13–19h)',
      tags: '#buenastardes #negocios #enfoque #reels',
      items: [
        { hook: '¡Buenas tardes! Chequeo rápido: ¿cómo viene tu jornada?', hook2: 'Todavía quedan horas útiles para cerrar bien', reveal: 'Si la mañana se desordenó, elegí UNA acción comercial ahora (llamar, responder o publicar). Respondé del 1 al 10 cómo vas hoy.', cta: 'Respondé del 1 al 10 cómo vas', pillar: 'entretenimiento', visualStyle: 'canva-dinamico' },
        { hook: '¿El bajón de las 3 PM ya te frenó el ritmo?', hook2: 'Cambiá de tarea 15 minutos y recuperá foco', reveal: 'Pasá a una tarea visual o de contacto corto con clientes para volver a tomar envión. Guardalo para la próxima tarde pesada.', cta: 'Guardalo para las tardes pesadas', pillar: 'educativo', visualStyle: 'limpio-organico' },
        { hook: 'Buenas tardes: ¿ya cerraste tu tarea más importante?', hook2: 'Lo urgente suele tapar lo que trae clientes', reveal: 'Bloqueá 25 minutos sin celular y terminá eso que venís pateando desde el lunes. Comentá "HECHO" cuando lo cierres.', cta: 'Comentá "HECHO" al terminarlo', pillar: 'educativo', visualStyle: 'impacto-viral' },
        { hook: 'Momento honesto de la tarde: ¿qué te está sacando tiempo?', hook2: 'Identificar el cuello de botella ahorra horas', reveal: 'Contanos en comentarios qué tarea manual te consume más energía hoy y te sugerimos cómo simplificarla.', cta: 'Contanos qué te consume más tiempo', pillar: 'conversion', visualStyle: 'educativo-estructurado' },
        { hook: 'Todavía estás a tiempo de salvar la semana comercial', hook2: 'Un solo seguimiento bien hecho puede cambiar el día', reveal: 'Escribile a 3 personas que te pidieron presupuesto hace unos días con una pregunta amable. Probá hoy y contanos.', cta: 'Probalo hoy y contanos cómo fue', pillar: 'comercial', visualStyle: 'impacto-viral' },
        { hook: 'Pregunta de media tarde: ¿rendís más de mañana o de tarde?', hook2: 'Adaptar tu agenda a tu energía multiplica resultados', reveal: 'Dejá lo creativo para tu pico de energía y lo operativo para el resto. Votá en comentarios: ¿mañana o tarde?', cta: 'Votá: ¿mañana o tarde?', pillar: 'entretenimiento', visualStyle: 'canva-dinamico' },
        { hook: 'Si hoy sentís que avanzaste poco, leé esto', hook2: 'El progreso real se nota en la suma de semanas', reveal: 'Sostener el ritmo en días pesados es lo que construye marca. Compartilo con alguien que hoy necesite este empujón.', cta: 'Mandáselo a quien lo necesite', pillar: 'emocional', visualStyle: 'cine-storytelling' },
        { hook: '¿Te ayudamos a destrabar eso que dejaste pendiente?', hook2: 'A veces una mirada externa ordena todo en minutos', reveal: 'Si querés revisar tu estrategia o tus piezas de esta semana, escribinos "QUIERO" por DM y lo vemos juntos.', cta: 'Escribinos "QUIERO" por DM', pillar: 'conversion', visualStyle: 'editorial-lujo' }
      ]
    },
    'buenas-noches': {
      label: '🌙 Buenas noches (Noche 20–04h)',
      tags: '#buenasnoches #reflexion #marca #reels',
      items: [
        { hook: '¡Buenas noches! Soltá lo que no salió perfecto hoy', hook2: 'Hiciste lo mejor con la energía que tenías', reveal: 'Anotá una cosa que aprendiste hoy y cerrá el día con calma. Guardá este recordatorio para noches exigentes.', cta: 'Guardá este recordatorio', pillar: 'emocional', visualStyle: 'cine-storytelling' },
        { hook: 'El hábito de 3 minutos antes de dormir que ordena mañana', hook2: 'No improvises al despertar', reveal: 'Dejá escritas tus 3 prioridades de mañana en un papel y desconectá pantallas. ¿Lo aplicás o improvisás a la mañana?', cta: '¿Planificás a la noche o a la mañana?', pillar: 'educativo', visualStyle: 'limpio-organico' },
        { hook: 'Buenas noches a los que siguen pensando en su proyecto', hook2: 'El trabajo constante siempre deja huella', reveal: 'Descansar también es estrategia: con cabeza fresca vendés y creás mejor. Contanos en una palabra cómo cerrás hoy.', cta: 'Resumí tu día en una palabra', pillar: 'emocional', visualStyle: 'editorial-lujo' },
        { hook: 'Pregunta honesta antes de apagar el teléfono', hook2: '¿Hoy trabajaste con rumbo o solo respondiste urgencias?', reveal: 'Si te faltó claridad para tu contenido o tus ventas, comentá "GUÍA" y mañana te escribimos con una hoja de ruta.', cta: 'Comentá "GUÍA" y te escribimos mañana', pillar: 'conversion', visualStyle: 'educativo-estructurado' },
        { hook: '¿Qué tema querés que resolvamos mañana en un reel?', hook2: 'Creamos contenido sobre tus dudas reales', reveal: 'Dejá abajo la duda concreta que hoy te frena con tus clientes o redes y la respondemos en el próximo video.', cta: 'Dejá tu duda abajo', pillar: 'entretenimiento', visualStyle: 'canva-dinamico' },
        { hook: '¿Cuál fue la pequeña victoria de tu día hoy?', hook2: 'Celebrar avances chicos sostiene la motivación', reveal: 'Un cliente nuevo, una pieza publicada o una idea ordenada: contanos la tuya en comentarios.', cta: 'Contanos tu logro de hoy', pillar: 'emocional', visualStyle: 'cine-storytelling' }
      ]
    }
  };

  const themes = [
    {
      id: 'marketing', label: 'Marketing y Ventas', tags: '#marketingdigital #ventas #negocios #reels',
      areas: ['ganchos en los primeros 2 segundos', 'mensajes que convierten en DM', 'ofertas claras sin rodeos', 'contenido que atrae clientes', 'prueba social auténtica', 'páginas de aterrizaje', 'posicionamiento de marca', 'seguimiento de consultas', 'campañas en Meta Ads', 'marketing para negocios locales'],
      angles: ['dejar de juntar solo likes y empezar a generar consultas', 'responder la objeción del precio mostrando el valor real', 'convertir dudas frecuentes de clientes en reels útiles', 'mostrar el antes y después real de tu servicio sin exagerar', 'pedir comentarios con palabra clave para abrir conversaciones', 'simplificar tu propuesta para que se entienda en 5 segundos', 'reactivar consultas viejas con un mensaje cercano', 'diferenciarte por método y atención sin competir por precio', 'armar una secuencia de 3 piezas que eduque y venda', 'detectar por qué miran tu video pero no te escriben'],
      openers: ['¿Por qué tus videos tienen vistas pero NO consultas en {area}?', 'El error silencioso en {area} que te hace perder clientes hoy', 'Si trabajás {area}, ajustá esto para {angle}', '¿Publicás sobre {area} y nadie responde? Mirá este cambio', 'Cómo usar {area} hoy para {angle}', 'Dejá de regalar atención en {area}: probá esto para {angle}', '3 señales de que tu {area} necesita orden urgente', 'Lo que casi nadie revisa en {area} antes de pautar', 'Así aplicamos {area} para {angle}', 'La pregunta clave en {area} que abre conversaciones reales']
    },
    {
      id: 'trading', label: 'Trading y Gestión de Riesgo', tags: '#trading #gestionderiesgo #psicotrading #disciplina',
      areas: ['gestión del riesgo', 'control del stop loss', 'bitácora de operaciones', 'plan operativo', 'sobreoperar por ansiedad', 'racha de pérdidas', 'tamaño de posición', 'esperar confirmación', 'sesiones de liquidez', 'psicología del trader'],
      angles: ['definir tu pérdida máxima diaria antes de abrir el gráfico', 'evitar entrar por impulso cuando el movimiento ya se dio', 'detectar el patrón de errores que repite tu bitácora', 'proteger tu capital en una semana difícil sin operar por revancha', 'saber cuándo NO operar y cerrar la plataforma a tiempo', 'separar una regla testeada de una corazonada del momento', 'mantener la calma cuando una entrada válida toca stop', 'construir consistencia paso a paso sin buscar atajos', 'revisar tus últimas 10 operaciones con criterio objetivo', 'preparar tu lectura de pre-mercado en 10 minutos'],
      openers: ['¿Por qué una sola mala tarde borra toda tu semana en {area}?', 'El error #1 en {area} que castiga cuentas nuevas', 'Antes de abrir tu próxima operación, revisá esto de {area}', '¿Te cuesta respetar tus reglas en {area}? Probá este ajuste', 'La regla práctica en {area} para {angle}', 'Lo que separa a un operador ordenado en {area}: {angle}', '¿Operás con plan o con impulso en {area}?', 'Dejá de sumar indicadores y ordená tu {area}', 'El hábito de 5 minutos en {area} para {angle}', '¿Cuál es tu mayor freno hoy con {area}?']
    },
    {
      id: 'dinero', label: 'Dinero Personal y Ahorro', tags: '#finanzaspersonales #ahorro #dinero #ordenfinanciero',
      areas: ['presupuesto realista', 'fugas de gastos hormiga', 'fondo de tranquilidad', 'metas de ahorro mensual', 'compras por impulso', 'suscripciones olvidadas', 'ordenar deudas', 'ingresos variables', 'control de tarjetas', 'hábitos financieros'],
      angles: ['frenar fugas diarias que a fin de mes pesan fuerte', 'armar tu primer colchón de respaldo sin ahogarte', 'aplicar la regla de las 24 horas antes de comprar', 'organizar ingresos irregulares sin estrés a fin de mes', 'priorizar qué deuda cancelar primero para ganar aire', 'detectar en 5 minutos en qué se te va el dinero', 'separar tu ahorro apenas cobrás y no con lo que sobra', 'armar un esquema mensual simple en menos de 10 minutos', 'hablar de números claros sin culpa ni excusas', 'recuperar el control de tu resumen este mismo mes'],
      openers: ['¿Sentís que trabajás todo el mes y el dinero se va en {area}?', 'El descuido cotidiano en {area} que frena tu ahorro', 'Hacé esta prueba hoy en {area} para {angle}', '¿Por qué no alcanza? Revisá tu {area}', 'El método simple en {area} para {angle}', '3 preguntas claras sobre tu {area} que te ordenan hoy', 'Antes de pasar la tarjeta, recordá esto de {area}', 'Cómo ordenar tu {area} sin planillas imposibles', 'El primer paso concreto en {area} para {angle}', '¿Qué ajustarías hoy mismo en tu {area}?']
    },
    {
      id: 'ia', label: 'IA y Automatización', tags: '#inteligenciaartificial #automatizacion #negocios #ia',
      areas: ['prompts con contexto', 'automatizar respuestas y leads', 'crear contenido por lotes', 'asistentes para negocios', 'resúmenes y análisis', 'ahorrar horas operativas', 'flujos sin código', 'atención al cliente ágil', 'criterio humano sobre IA', 'sistemas de productividad'],
      angles: ['ahorrar horas semanales automatizando tareas repetitivas', 'responder consultas rápido sin perder trato humano', 'armar un sistema de contenido ordenado en menos tiempo', 'escribir instrucciones claras para que la IA no suene robótica', 'conectar formularios y mensajes para no perder consultas', 'detectar qué tareas conviene delegar primero', 'evitar errores típicos de publicar IA sin revisión', 'crear plantillas reutilizables para todo tu equipo', 'ordenar la operación diaria con herramientas accesibles', 'empezar a automatizar procesos sin saber programar'],
      openers: ['¿Seguís haciendo esto a mano cuando la IA ordena tu {area}?', 'El error que hace que tus textos en {area} suenen genéricos', 'Cómo usar {area} hoy para {angle}', '¿Cuántas horas perdés por semana sin aplicar {area}?', 'El flujo práctico de {area} para {angle}', 'Si tenés negocio, ordená tu {area} este mes', 'Dejá de probar prompts sueltos: aplicá esto en {area}', 'Lo que nadie te explica al empezar con {area}', '¿Qué tarea te gustaría simplificar con {area}?', 'La ventaja concreta de {area} para {angle}']
    },
    {
      id: 'emprendimiento', label: 'Emprendimiento y Negocios', tags: '#emprender #negocios #clientes #crecimiento',
      areas: ['conseguir clientes constantes', 'cobrar lo que vale tu trabajo', 'validar antes de invertir', 'atención post-venta', 'delegar tareas clave', 'diferenciar tu propuesta', 'cerrar presupuestos', 'procesos ordenados', 'errores al escalar', 'fidelizar compradores'],
      angles: ['dejar de depender solo del boca en boca para vender', 'presentar tus precios con seguridad sin bajar tu valor', 'detectar qué frena a tus clientes antes de comprarte', 'convertir a un cliente satisfecho en nuevas recomendaciones', 'ordenar procesos para no ser esclavo de tu negocio', 'validar una oferta en pocos días con clientes reales', 'mejorar tu seguimiento para recuperar presupuestos fríos', 'poner límites claros y trabajar con mejores clientes', 'medir rentabilidad real y no solo facturación', 'construir un flujo constante de consultas semanales'],
      openers: ['¿Trabajás todo el día y tu negocio no despega en {area}?', 'La verdad incómoda sobre {area} que frena a muchos negocios', 'Si querés crecer este mes, ordená tu {area} para {angle}', '¿Por qué piden precio y desaparecen en {area}?', 'El ajuste simple en {area} para {angle}', '3 errores caros en {area} que podés evitar hoy', 'Cómo pasar de apagar incendios a dominar {area}', '¿Qué es lo que más te cuesta hoy en {area}?', 'La decisión que ordena tu {area}: {angle}', 'No necesitás más horas, necesitás mejor {area}']
    },
    {
      id: 'productividad', label: 'Productividad y Hábitos', tags: '#productividad #habitos #enfoque #organizacion',
      areas: ['planificación semanal', 'bloques de foco profundo', 'cortar distracciones', 'dejar de procrastinar', 'energía diaria', 'prioridades reales', 'cierre del día', 'rutina de mañana', 'reuniones útiles', 'constancia sostenible'],
      angles: ['terminar lo importante antes del mediodía sin saturarte', 'vencer la procrastinación empezando con 2 minutos', 'recuperar horas del día bajando interrupciones', 'elegir máximo 3 prioridades diarias y cumplirlas', 'diseñar un entorno que haga fácil enfocarte', 'evitar el agotamiento trabajando en bloques claros', 'convertir metas grandes en pasos diarios concretos', 'cerrar tu jornada sin llevarte pendientes a la cama', 'retomar el ritmo rápido después de un mal día', 'sostener la disciplina incluso sin motivación'],
      openers: ['¿Terminás el día agotado sintiendo que no avanzaste en {area}?', 'El ladrón silencioso de tu tiempo en {area}', 'Aplicá esta regla de {area} para {angle}', '¿Por qué postergás lo importante? Revisá tu {area}', 'El cambio de 5 minutos en {area} para {angle}', 'Dejá de armar listas infinitas: usá {area} para {angle}', 'La diferencia entre estar ocupado y avanzar en {area}', '¿Qué hábito de {area} te cuesta más sostener?', 'Cómo recuperar el foco hoy mismo con {area}', 'El método realista en {area} para {angle}']
    },
    {
      id: 'creadores', label: 'Creación de Contenido y Redes', tags: '#creadores #reels #instagram #contenido',
      areas: ['hooks que frenan el scroll', 'retención en reels', 'llamados a la acción', 'grabar con celular', 'edición dinámica', 'series de contenido', 'subtítulos legibles', 'constancia sin quemarte', 'crecer con cuentas chicas', 'monetizar tu audiencia'],
      angles: ['atrapar la atención en los primeros 2 segundos del video', 'hacer preguntas que disparen comentarios reales', 'grabar varios reels en una sola tarde por lotes', 'usar cambios de plano y sonidos para sostener la retención', 'convertir seguidores silenciosos en consultas reales', 'reciclar tus mejores temas con ángulos distintos', 'hablar directo a cámara con naturalidad y ritmo', 'diseñar portadas y textos que se lean al instante', 'detectar qué formato te trae seguidores del nicho', 'publicar con estrategia en lugar de improvisar'],
      openers: ['¿Subís reels con esfuerzo y no pasan de pocas vistas por {area}?', 'El ajuste en {area} que mejora tu retención desde hoy', 'Si creás contenido, dominá {area} para {angle}', '¿Nadie comenta tus videos? Revisá tu {area}', 'El recurso simple en {area} para {angle}', 'Dejá de copiar modas vacías y mejorá tu {area}', '3 fallos rápidos en {area} que cortan la retención', '¿Qué es lo que más te frena al grabar sobre {area}?', 'Cómo lograr que tu audiencia responda usando {area}', 'La estructura clara en {area} para {angle}']
    },
    {
      id: 'finanzas', label: 'Educación Financiera', tags: '#educacionfinanciera #finanzas #dinero #criterio',
      areas: ['interés compuesto', 'proteger tu poder de compra', 'diversificación con criterio', 'liquidez disponible', 'riesgo y plazo', 'costos y comisiones ocultas', 'horizonte a largo plazo', 'detectar promesas falsas', 'orden patrimonial', 'entender tus números'],
      angles: ['entender cómo el tiempo acompaña al ahorro constante', 'no dejar tu dinero quieto sin plan ni objetivo', 'identificar señales claras de ofertas financieras dudosas', 'evaluar riesgo antes de tomar cualquier decisión', 'comparar opciones con criterios simples y objetivos', 'revisar cuánto impacta una comisión acumulada', 'construir una base sólida antes de buscar complejidad', 'hacer las preguntas correctas antes de contratar un servicio', 'separar educación financiera real del ruido en redes', 'dar tu primer paso ordenado con información clara'],
      openers: ['Lo que nadie explica claro sobre {area}', '¿Estás descuidando tus decisiones por ignorar {area}?', 'Entendé {area} en 20 segundos para {angle}', 'La alerta en {area} que conviene mirar antes de decidir', 'Finanzas claras: cómo pensar {area} para {angle}', '¿Cuál es tu mayor duda hoy sobre {area}?', 'El mito más común sobre {area} explicado simple', 'Antes de mover tu dinero, revisá esto de {area}', 'Cómo empezar a entender {area} sin jerga rara', 'Un criterio clave de {area} para {angle}']
    },
    {
      id: 'psicologia', label: 'Psicología y Mentalidad', tags: '#psicologia #bienestar #habitos #mentalidad',
      areas: ['límites saludables', 'miedo al qué dirán', 'salir del estancamiento', 'autoconfianza real', 'manejar la ansiedad diaria', 'constancia emocional', 'diálogo interno', 'soltar el perfeccionismo', 'tomar decisiones difíciles', 'descanso mental'],
      angles: ['actuar incluso con dudas en vez de esperar sentirte listo', 'poner un límite claro sin cargar culpa después', 'cortar la autoexigencia que te paraliza', 'reemplazar la autocrítica dura por pasos concretos', 'bajar revoluciones cuando la mente se acelera', 'dejar de postergar por querer que todo salga perfecto', 'rodearte de hábitos que cuiden tu tranquilidad', 'soltar lo que no controlás y enfocarte en lo que sí', 'escuchar qué te está pidiendo tu cuerpo y tu mente', 'construir confianza cumpliendo acuerdos pequeños contigo'],
      openers: ['¿Te pasa que sabés qué hacer pero algo te frena en {area}?', 'El patrón invisible en {area} que drena tu energía', 'Guardá este recordatorio de {area} para {angle}', '¿Por qué nos cuesta tanto {area}? Mirá esto', 'Un cambio de mirada en {area} para {angle}', 'Si hoy te sentís saturado, empezá por {area}', 'La pregunta honesta sobre {area} que ordena tu semana', 'Cómo cuidar tu {area} en medio del ritmo diario', '¿Con cuál de estos retos de {area} te identificás?', 'No es falta de capacidad: es trabajar tu {area}']
    },
    {
      id: 'tendencias', label: 'Tendencias Virales y Formatos', tags: '#tendencias #formatos #reels #estrategia',
      areas: ['contenido crudo y humano', 'detrás de escena real', 'respuestas en video a comentarios', 'micro-historias de 12 segundos', 'retos participativos', 'comparativas antes y después', 'opiniones fundadas de nicho', 'tutoriales ultra directos', 'resumen semanal del negocio', 'debates sanos A o B'],
      angles: ['conectar mostrando el proceso real sin filtros forzados', 'convertir una pregunta de comentarios en tu próximo reel', 'hacer que la audiencia elija entre dos opciones reales', 'contar una enseñanza práctica en menos de 15 segundos', 'invitar a la comunidad a opinar con respeto y criterio', 'mostrar lo que pasa puertas adentro de tu marca', 'adaptar un formato actual directamente a tu rubro', 'generar cercanía real en vez de sonar como anuncio frío', 'crear una serie semanal que la audiencia reconozca', 'pedir palabra clave para enviar un recurso útil por DM'],
      openers: ['El formato de {area} que genera conversación real hoy', '¿Ya probaste {area} para {angle}?', 'Por qué {area} conecta más que un video rígido', 'Cómo adaptar {area} a tu marca para {angle}', 'La estructura de {area} que convierte vistas en mensajes', 'Dejá los anuncios fríos y probá {area}', '¿A o B? Usá {area} para activar tu comunidad', 'El toque humano en {area} para {angle}', 'Si querés más respuestas esta semana, probá {area}', '¿Ya usás {area} en tu cuenta? Contanos']
    },
    {
      id: 'estetica', label: 'Estética, Belleza y Cuidado', tags: '#estetica #belleza #skincare #turnos',
      areas: ['rutina de skincare real', 'resultados naturales', 'cuidados post-sesión', 'mitos de belleza', 'elección del tratamiento', 'errores comunes en casa', 'piel cuidada todo el año', 'cuidado facial y capilar', 'turnos y diagnóstico', 'bienestar personal'],
      angles: ['elegir el tratamiento justo para tu piel sin gastar de más', 'evitar el error casero que irrita o apaga tu rostro', 'acompañar el proceso desde las primeras sesiones', 'cuidar tu resultado en casa para sostenerlo más tiempo', 'resolver dudas reales antes de reservar tu primera cita', 'entender qué activos convienen según tu necesidad', 'regalarte un momento de cuidado real esta semana', 'desmentir un mito viral que puede dañar la piel', 'mostrar cómo es el paso a paso higiénico y relajante', 'pedir una evaluación personalizada por mensaje directo'],
      openers: ['¿Seguís cometiendo este error en {area} sin darte cuenta?', 'Lo que conviene saber antes de elegir {area}', '¿Querés mejorar tu {area}? Hacé esto para {angle}', 'El criterio profesional en {area} para {angle}', '¿Querés saber qué necesita tu piel en {area}?', 'Antes de comprar otro producto para {area}, mirá esto', 'Cuidado real en {area}: cómo lograr {angle}', '3 señales de que tu {area} necesita ajuste hoy', '¿Cuál es tu mayor duda sobre {area}? Te orientamos', 'La diferencia que se nota cuando cuidás bien tu {area}']
    },
    {
      id: 'gastronomia', label: 'Gastronomía y Locales', tags: '#gastronomia #cocina #comida #sabores',
      areas: ['platos estrella de la casa', 'detrás de cocina en vivo', 'combos y promos reales', 'ingredientes frescos del día', 'postres de la casa', 'experiencia en el salón', 'pedidos y delivery ágil', 'carta de temporada', 'secretos de preparación', 'salidas con amigos o pareja'],
      angles: ['tentarte con nuestra especialidad recién salida', 'mostrar el detalle artesanal detrás de cada preparación', 'etiquetar a la persona con la que vendrías a probarlo', 'aprovechar el menú del día antes de que se agote', 'conocer cómo seleccionamos ingredientes frescos cada mañana', 'decidir dónde comer hoy sin dar mil vueltas', 'pedir por mensaje y recibirlo caliente en casa', 'votar el próximo sabor que querés ver en carta', 'reservar tu mesa fácil para este fin de semana', 'compartir un buen momento alrededor de la mesa'],
      openers: ['¿Con quién compartirías esto hoy? Mirá nuestro {area}', 'Lo que pasa en nuestra cocina con {area}', '¿Antojo real hoy? Descubrí {area} para {angle}', 'El detalle artesanal de nuestro {area}', 'Votá abajo: ¿cuál elegís en {area}?', 'Si disfrutás comer bien, mirá este {area}', 'Así preparamos {area} cada día para {angle}', '¿Plan para hoy? Resolvé con nuestro {area}', 'Etiquetá a quien te debe una salida por {area}', '¿Ya probaste {area}? Contanos qué te pareció']
    },
    {
      id: 'fitness', label: 'Salud, Fitness y Entrenamiento', tags: '#fitness #entrenamiento #habitos #salud',
      areas: ['entrenar con poco tiempo', 'técnica correcta sin lesiones', 'alimentación sostenible', 'constancia semanal', 'ganar fuerza y energía', 'hábitos sin extremos', 'recuperación y descanso', 'empezar desde cero', 'motivación real', 'planes adaptados'],
      angles: ['aprovechar sesiones cortas y bien estructuradas', 'corregir un detalle de postura que frena tu avance', 'comer ordenado sin prohibiciones imposibles de sostener', 'mantener tu rutina incluso en semanas ocupadas', 'recuperar energía física y mental paso a paso', 'evitar extremos que terminan en abandono rápido', 'dar tu primer paso hoy sin miedo al gimnasio', 'medir tu progreso en fuerza, movilidad y descanso', 'combinar entrenamiento y pausa para rendir mejor', 'armar un plan adaptado a tu nivel y horarios'],
      openers: ['¿Entrenás fuerte pero sentís estancamiento en {area}? Mirá esto', 'El fallo en {area} que frena tu progreso cada semana', 'Cómo mejorar tu {area} hoy para {angle}', '¿Te cuesta sostener la constancia en {area}?', '3 ajustes simples en {area} para {angle}', 'No hace falta vivir en el gimnasio: aplicá esto en {area}', '¿Cuál es tu objetivo principal hoy en {area}?', 'Dejá los extremos imposibles y enfocá tu {area}', 'Si empezás hoy con {area}, ordenás tu semana', '¿Querés que te orientemos con tu {area}?']
    },
    {
      id: 'inmobiliaria', label: 'Inmobiliaria y Propiedades', tags: '#inmobiliaria #propiedades #hogar #inversion',
      areas: ['comprar tu primera propiedad', 'vender mejor tu inmueble', 'invertir con criterio', 'errores al alquilar', 'tasación real de mercado', 'oportunidades por zona', 'detalles en una visita', 'negociación segura', 'documentación al día', 'asesoramiento personalizado'],
      angles: ['evitar errores legales o de valuación antes de señar', 'identificar propiedades con buena ubicación y potencial', 'preparar tu inmueble para recibir visitas calificadas', 'comparar zonas, expensas y estado real sin apuros', 'dar el paso a tu próximo hogar con acompañamiento claro', 'saber exactamente qué revisar en una visita presencial', 'negociar condiciones claras con respaldo profesional', 'vender tu propiedad al valor real sin perder meses', 'despejar dudas sobre documentación y gastos', 'recibir opciones filtradas según lo que buscás por DM'],
      openers: ['Antes de señar o alquilar, revisá esto sobre {area}', 'El error más costoso en {area} que pocos ven a tiempo', '¿Buscás avanzar en {area}? Aplicá esto para {angle}', '3 puntos clave en {area} que definen una buena elección', 'Lo que miran los asesores en {area} antes de cerrar', '¿Estás evaluando {area} este año? Mirá este consejo', 'Cómo lograr {angle} en {area} sin dolores de cabeza', '¿Qué es lo que más valorás hoy en {area}?', 'No decidas a ciegas en {area}: usá este filtro', '¿Querés ver opciones reales en {area}? Escribinos']
    },
    {
      id: 'moda', label: 'Moda, Indumentaria y Estilo', tags: '#moda #indumentaria #outfit #estilo',
      areas: ['armar outfits versátiles', 'prendas básicas clave', 'calce y telas reales', 'combinar colores fácil', 'looks de día a noche', 'novedades de temporada', 'cuidado de las prendas', 'elegir tu talle online', 'accesorios que suman', 'asesoría en showroom'],
      angles: ['multiplicar tus combinaciones con pocas prendas clave', 'reconocer buena confección y caída antes de comprar', 'pasar de un look de oficina a uno de noche en 1 minuto', 'acertar con el talle midiendo una prenda tuya en casa', 'elegir tonos que iluminan y combinan con todo tu placard', 'mostrar cómo se ve puesta la prenda en movimiento real', 'cuidar tus telas para que duren impecables más temporadas', 'armar tu cápsula de temporada sin compras impulsivas', 'consultar stock y talles directo por mensaje', 'inspirarte con 3 formas distintas de usar una misma prenda'],
      openers: ['3 formas reales de usar {area} esta semana', 'Lo que tenés que mirar en {area} antes de elegir', '¿No sabés qué ponerte? Probá {area} para {angle}', 'El truco simple de {area} para {angle}', 'Mirá cómo cambia el calce en {area} en movimiento', 'Antes de comprar por impulso, revisá esto de {area}', '¿Cuál de estas opciones en {area} va más con vos?', 'Cómo lograr {angle} usando {area}', 'Detrás del showroom: así preparamos {area}', '¿Querés que te ayudemos a elegir en {area}?']
    },
    {
      id: 'salud', label: 'Salud y Atención Profesional', tags: '#salud #bienestar #prevencion #consultorio',
      areas: ['prevención a tiempo', 'mitos frecuentes de salud', 'cuándo consultar', 'hábitos de cuidado diario', 'prepararte para tu turno', 'señales que no conviene ignorar', 'acompañamiento profesional', 'dudas comunes de pacientes', 'bienestar integral', 'turnos sin vueltas'],
      angles: ['llegar a tiempo con controles simples y sin miedo', 'despejar una creencia errónea con explicación clara', 'traer tus dudas anotadas para aprovechar mejor la consulta', 'incorporar hábitos diarios sostenibles en tu rutina', 'entender qué esperar en tu primera visita paso a paso', 'diferenciar información confiable de consejos sin respaldo', 'cuidar tu bienestar físico con seguimiento cercano', 'agendar tu turno rápido por mensaje sin esperas', 'responder en simple una pregunta que todos hacen', 'sentirte acompañado con criterio y calidez humana'],
      openers: ['¿Cuándo conviene consultar por {area}? Te lo explico simple', 'Mito o realidad sobre {area} que vemos todos los días', '3 señales en {area} para prestar atención a tiempo', 'Antes de tu turno de {area}, tené en cuenta esto', 'Lo que nadie te explica claro sobre {area}', 'Cómo cuidar tu {area} con pasos simples cada día', '¿Tenés dudas sobre {area}? Respondemos las más frecuentes', 'El error común en {area} que conviene evitar', 'Así trabajamos {area} para {angle}', '¿Querés coordinar una consulta sobre {area}?']
    },
    {
      id: 'servicios', label: 'Servicios Profesionales y Oficios', tags: '#servicios #asesoramiento #profesionales #confianza',
      areas: ['presupuestos transparentes', 'errores comunes del cliente', 'cómo es nuestro proceso', 'mantenimiento preventivo', 'diagnóstico inicial', 'ahorro de problemas futuros', 'documentación y plazos', 'casos frecuentes', 'garantía de trabajo', 'atención rápida por zona'],
      angles: ['entender qué incluye un presupuesto antes de contratar', 'prevenir un problema mayor con una revisión a tiempo', 'ver paso a paso cómo trabajamos de forma prolija', 'evitar improvisaciones que después salen el doble', 'resolver tu necesidad con plazos claros y seguimiento', 'saber qué datos preparar para recibir cotización rápida', 'elegir respaldo profesional en vez de parches temporales', 'despejar las 3 dudas que más frenan antes de contratar', 'mostrar cómo dejamos cada trabajo terminado', 'pedir tu evaluación o visita técnica por mensaje'],
      openers: ['Antes de contratar {area}, preguntá siempre esto', 'El error común que encarece cualquier {area}', 'Así es nuestro paso a paso en {area} para {angle}', '3 detalles que miramos en {area} desde el minuto uno', '¿Por qué a veces lo barato en {area} sale caro?', 'Cómo ahorrar problemas futuros con buen {area}', 'Detrás de escena: así resolvemos {area} hoy', '¿Tenés pendiente resolver {area}? Mirá esto', 'Lo que incluye un servicio serio en {area}', '¿Querés cotizar {area}? Escribinos con tu caso']
    },
    {
      id: 'ecommerce', label: 'Tienda Online y E-commerce', tags: '#tiendaonline #ecommerce #envios #catalogo',
      areas: ['comprar fácil desde el celu', 'elegir el modelo ideal', 'empaque y envíos seguros', 'medios de pago claros', 'novedades en stock', 'preguntas de envíos', 'comparativa de productos', 'cuidado post-compra', 'combos convenientes', 'atención por WhatsApp'],
      angles: ['hacer tu pedido en menos de 2 minutos sin enredos', 'comparar dos modelos para elegir el que mejor te rinde', 'mostrar cómo protegemos cada paquete antes de despachar', 'aprovechar cuotas o transferencia según te convenga', 'enterarte primero cuando ingresa stock nuevo', 'despejar dudas sobre tiempos y seguimiento de envío', 'elegir el producto justo según tu uso diario', 'combinar productos complementarios en un solo envío', 'recibir asesoramiento humano antes de finalizar el carrito', 'acceder al catálogo actualizado directo desde nuestro perfil'],
      openers: ['¿Dudás cuál elegir en {area}? Comparalos en 15 segundos', 'Así preparamos cada pedido en {area} antes del envío', '3 pasos para aprovechar mejor nuestra {area}', 'Lo que más nos preguntan sobre {area}, respondido simple', 'Antes de cerrar tu compra en {area}, mirá este detalle', '¿Cómo comprar rápido en {area} desde tu celular?', 'Novedad en {area}: mirá por qué conviene para {angle}', '¿Preferís la opción A o B en {area}? Te ayudamos', 'Detrás del depósito: así sale tu pedido de {area}', 'Comentá "CATÁLOGO" y te pasamos el link de {area}']
    }
  ];

  const hookFrameworks = [
    ['error', 'El error en {area} que casi nadie nota', 'Y termina frenando tus resultados sin darte cuenta'],
    ['curiosidad', 'Por esto casi nadie logra {angle} a la primera', 'El motivo real es mucho más simple'],
    ['problema', '¿Sentís que tu {area} no rinde como debería?', 'No se resuelve haciendo lo mismo más rápido'],
    ['pregunta', '¿Te pasa esto con {area}? Mirá hasta el final', 'La respuesta cambia cómo lo encarás hoy'],
    ['mito', 'Mito o verdad: en {area} hacer más es mejor', 'Spoiler: la calidad y el orden pesan más'],
    ['lista', '3 señales de que tu {area} necesita un ajuste', 'La número 2 suele pasar desapercibida'],
    ['pov', 'POV: por fin entendés cómo {angle}', 'Y dejás de improvisar cada semana'],
    ['contraintuitivo', 'Dejá de hacer más en {area}. Hacé esto', 'Menos ruido y más foco en lo que funciona'],
    ['antes-despues', 'Antes y después de {angle}', 'El cambio arranca con un ajuste concreto'],
    ['secreto', 'Lo que nadie te dice sobre {area}', 'Este detalle define el resultado final'],
    ['historia', 'Nos preguntaron cómo {angle}. Esto respondimos', 'Sirve para casi cualquier caso real'],
    ['comparacion', '{area}: ¿rápido o bien hecho? Elegí', 'La diferencia se nota en la respuesta del cliente'],
    ['tutorial', 'Cómo {angle} en 3 pasos claros', 'Guardalo para aplicarlo hoy mismo'],
    ['detras', 'Detrás de escena: así trabajamos {area}', 'Cada paso tiene un porqué concreto']
  ];

  const valueLines = [
    'La clave: {angle}.',
    'Empezá por {angle}; es lo que más rápido se nota.',
    'Lo que cambia el resultado es {angle}, no improvisar más.',
    'Paso 1: mirá qué te frena. Paso 2: {angle}. Paso 3: medí y ajustá.',
    'No es suerte: es {angle} con método y constancia.',
    'Si hoy tuvieras que elegir una sola acción: {angle}.'
  ];

  const interactionCloses = [
    ['palabra-clave', 'Comentá "QUIERO" y te pasamos la guía por mensaje.'],
    ['encuesta', '¿Te pasa? Respondé 1 si sí o 2 si no 👇'],
    ['guardar', 'Guardalo para tenerlo a mano cuando lo necesites.'],
    ['etiquetar', 'Etiquetá a esa persona que tiene que ver esto.'],
    ['opinion', '¿Estás de acuerdo? Te leemos en los comentarios.'],
    ['completar', 'Completá la frase: "Lo que más me cuesta es…"'],
    ['experiencia', '¿Te pasó alguna vez? Contanos abajo.'],
    ['reto', 'Probalo esta semana y contanos cómo te fue.'],
    ['dm', 'Escribinos "INFO" por mensaje y te respondemos hoy.'],
    ['adivinar', '¿Cuál creés que pesa más? Lo charlamos en comentarios.']
  ];

  const pillarsCycle = ['educativo', 'autoridad', 'conversion', 'entretenimiento', 'comercial', 'emocional'];
  const contentFormatsCycle = ['tutorial', 'demostracion', 'antes-despues', 'detras-de-escena', 'historia-narrada', 'comparacion', 'UGC', 'educativo', 'venta-directa'];
  const revealForms = [
    'Empezá por {angle}. ¿Te pasa esto seguido? Comentá "QUIERO" y te orientamos por privado.',
    'La clave está en {angle}. Guardalo para aplicarlo esta semana y contanos cómo te fue.',
    'Aplicá hoy {angle} y notá la diferencia en {area}. ¿Cuál es tu mayor traba hoy? Te leemos abajo.',
    'Muchos se frenan en {area} por no {angle}. Comentá "AYUDA" y lo vemos juntos por mensaje.',
    'Paso práctico: {angle}. Respondé 1 si ya lo aplicás o 2 si querés empezar hoy.',
    'Cambiá el enfoque en {area}: {angle}. ¿Lo probarías esta semana? Te leemos en comentarios.'
  ];

  const fill = (s, area, angle) => s.replaceAll('{area}', area).replaceAll('{angle}', angle);
  const all = [];

  for (const theme of themes) {
    let n = 0;
    for (const area of theme.areas) {
      for (const angle of theme.angles) {
        const opening = theme.openers[n % theme.openers.length];
        const hook = fill(opening, area, angle);
        const reveal = fill(revealForms[(n + Math.floor(n / theme.areas.length)) % revealForms.length], area, angle);
        const pillar = pillarsCycle[n % pillarsCycle.length];
        all.push(enrichScript({
          id: `${theme.id}-${String(n + 1).padStart(3, '0')}`,
          topicId: theme.id,
          topic: theme.label,
          badge: theme.label.toUpperCase().slice(0, 22),
          hook,
          reveal,
          description: `${hook}\n\n${reveal}`,
          hashtags: theme.tags,
          pillar,
          contentFormat: contentFormatsCycle[n % contentFormatsCycle.length]
        }, n));
        n++;
      }
    }
  }

  for (const [slotId, bank] of Object.entries(greetingBanks)) {
    bank.items.forEach((item, idx) => {
      all.push(enrichScript({
        id: `${slotId}-${String(idx + 1).padStart(3, '0')}`,
        topicId: slotId,
        topic: bank.label,
        badge: slotId === 'buenos-dias' ? 'BUENOS DÍAS' : slotId === 'buenas-tardes' ? 'BUENAS TARDES' : 'BUENAS NOCHES',
        hook: item.hook,
        hook2: item.hook2,
        reveal: item.reveal,
        cta: item.cta,
        pillar: item.pillar || 'emocional',
        visualStyle: item.visualStyle || 'limpio-organico',
        description: `${item.hook}\n\n${item.reveal}`,
        hashtags: bank.tags,
        v2: true
      }, idx));
    });
  }

  /* ── Guiones v2: fórmulas psicológicas + gancho2 + beats + interacción + estilo visual ── */
  for (const theme of themes) {
    if (!Array.isArray(theme.areas) || !Array.isArray(theme.angles)) continue;
    let n = 0;
    theme.areas.forEach((area, ai) => {
      theme.angles.forEach((angle, gi) => {
        const idx = ai * 5 + gi * 7;
        const [fwId, fwText, fwHook2] = hookFrameworks[idx % hookFrameworks.length];
        const [ctaId, ctaText] = interactionCloses[(ai * 3 + gi * 5 + 1) % interactionCloses.length];
        const value = fill(valueLines[(ai + gi * 2) % valueLines.length], area, angle);
        let hook = fill(fwText, area, angle);
        let hook2 = fill(fwHook2, area, angle);
        let fwUsed = fwId;
        if (hook.length > 68) {
          const alt = hookFrameworks.filter(([, t]) => !t.includes('{angle}'));
          const [altId, altText, altH2] = alt[(ai + gi) % alt.length];
          hook = fill(altText, area, angle);
          hook2 = fill(altH2, area, angle);
          fwUsed = altId;
        }
        const reveal = `${value} ${ctaText}`;
        const pillar = pillarsCycle[(ai + gi) % pillarsCycle.length];
        all.push(enrichScript({
          id: `${theme.id}-v2-${String(++n).padStart(3, '0')}`,
          topicId: theme.id,
          topic: theme.label,
          badge: theme.label.toUpperCase().slice(0, 22),
          hook: hook.charAt(0).toUpperCase() + hook.slice(1),
          hook2,
          messages: [
            `Foco: ${area}`,
            `Ajuste: ${angle}`.slice(0, 58),
            ctaText.slice(0, 54)
          ],
          reveal,
          cta: ctaText,
          description: `${hook}\n\n${value}\n\n${ctaText}`,
          hashtags: theme.tags,
          pillar,
          framework: fwUsed,
          interaction: ctaId,
          contentFormat: contentFormatsCycle[(ai + gi) % contentFormatsCycle.length],
          v2: true
        }, n));
      });
    });
  }

  /* 50 guiones optimizados para Diseños KS+ con preset visual asignado */
  const KS_PRESETS_CYCLE = STYLE_PROFILES['ks-alto-impacto'].ksPresets;
  const ksDesignBank = {
    id: 'ks-disenos',
    label: '✦ Diseños KS+ (50 guiones)',
    tags: '#marketingdigital #emprendedores #contenido #diseñoks',
    items: [
      { badge: 'SERVICIOS', hook: 'Tu negocio merece crecer', highlight: 'merece crecer', reveal: 'Potenciamos tu presencia digital con estrategia, diseño y contenido que convierte.', cta: 'Hablemos por DM', ksPreset: 'libre_neon', pillar: 'comercial' },
      { badge: 'TIPS', hook: '3 claves para vender más', highlight: 'vender más', reveal: '1. Gancho claro en 2 segundos · 2. Oferta simple · 3. Llamado a la acción directo.', cta: 'Guardá este tip', ksPreset: 'libre_tips', pillar: 'educativo' },
      { badge: 'NUEVO', hook: 'Dejá de publicar sin rumbo', highlight: 'sin rumbo', reveal: 'Armamos tu sistema de contenido mensual para atraer consultas todos los días.', cta: 'Pedí tu calendario', ksPreset: 'libre_nuevo', pillar: 'comercial' },
      { badge: 'CLAVE', hook: 'No te falta alcance, te falta claridad', highlight: 'falta claridad', reveal: 'Si tu cliente no entiende qué vendés en 5 segundos, pasa de largo.', cta: 'Revisemos tu perfil', ksPreset: 'libre_titulo_arriba', pillar: 'autoridad' },
      { badge: 'PROMO', hook: 'Cupos abiertos este mes', highlight: 'Cupos abiertos', reveal: 'Reservá tu lugar hoy y llevate diagnóstico inicial de tu perfil sin cargo.', cta: 'Reservá tu lugar', ksPreset: 'libre_oferta', pillar: 'conversion' },
      { badge: 'ERROR', hook: 'El fallo que frena tus consultas', highlight: 'frena tus consultas', reveal: 'Subir solo fotos de producto sin mostrar el problema real que resolvés.', cta: 'Corregilo hoy', ksPreset: 'libre_foto_izq', pillar: 'educativo' },
      { badge: 'GUÍA', hook: 'Cómo destacar frente a tu competencia', highlight: 'tu competencia', reveal: 'Mostrá tu proceso, respondé dudas reales y usá prueba social auténtica.', cta: 'Guardá la guía', ksPreset: 'libre_clasica', pillar: 'autoridad' },
      { badge: 'CTA', hook: '¿Querés más clientes por Instagram?', highlight: 'más clientes', reveal: 'Escribinos "QUIERO" por mensaje directo y revisamos tu cuenta juntos.', cta: 'Comentá QUIERO', ksPreset: 'libre_circulo', pillar: 'conversion' },
      { badge: 'FRASE', hook: 'Creá, conectá y crecé', highlight: 'conectá y crecé', reveal: 'La constancia con buena estética construye la confianza antes de la primera venta.', cta: 'Compartilo', ksPreset: 'libre_frase', pillar: 'emocional' },
      { badge: 'AUTORIDAD', hook: 'Elegí calidad antes que improvisar', highlight: 'Elegí calidad', reveal: 'Tu imagen digital es la primera impresión de tu marca. Hacela inolvidable.', cta: 'Conocé nuestros packs', ksPreset: 'libre_retrato', pillar: 'autoridad' },
      { badge: 'ANTES/DESPUÉS', hook: 'De perfil invisible a marca que vende', highlight: 'marca que vende', reveal: 'Ordenamos tu biografía, tus destacados y tu estética visual en una semana.', cta: 'Escribinos hoy', ksPreset: 'libre_foto_der', pillar: 'comercial' },
      { badge: 'TIPS', hook: 'Checklist antes de publicar', highlight: 'antes de publicar', reveal: 'Título corto · Beneficio claro · Diseño limpio · CTA concreto al final.', cta: 'Guardá el checklist', ksPreset: 'libre_tips', pillar: 'educativo' },
      { badge: 'OFERTA', hook: 'Pack completo para tu marca', highlight: 'Pack completo', reveal: 'Reels, placas de feed e historias listas para publicar sin perder horas editando.', cta: 'Consultá por DM', ksPreset: 'libre_oferta', pillar: 'comercial' },
      { badge: 'SECRETO', hook: 'Lo que sí miran antes de comprarte', highlight: 'antes de comprarte', reveal: 'Tu coherencia visual, tus respuestas en comentarios y qué tan fácil es contactarte.', cta: 'Auditá tu cuenta', ksPreset: 'libre_pincelada', pillar: 'autoridad' },
      { badge: 'COMUNIDAD', hook: 'Guardá este diseño para hoy', highlight: 'para hoy', reveal: 'Usalo de referencia cuando quieras armar una placa limpia que frene el scroll.', cta: 'Guardalo ahora', ksPreset: 'libre_tip', pillar: 'entretenimiento' },
      { badge: 'SERVICIOS', hook: 'Diseño web que convierte visitas', highlight: 'convierte visitas', reveal: 'Landing pages rápidas, claras y pensadas para llevar clientes directo a tu WhatsApp.', cta: 'Pedí tu web', ksPreset: 'libre_neon', pillar: 'comercial' },
      { badge: 'SERVICIOS', hook: 'Tu tienda online abierta 24/7', highlight: 'abierta 24/7', reveal: 'Catálogo ordenado, pagos integrados y experiencia móvil impecable.', cta: 'Armá tu tienda', ksPreset: 'libre_clasica', pillar: 'comercial' },
      { badge: 'SERVICIOS', hook: 'Community Manager para tu negocio', highlight: 'para tu negocio', reveal: 'Vos atendés tu negocio, nosotros nos encargamos de que tu marca brille cada día.', cta: 'Consultanos', ksPreset: 'libre_foto_izq', pillar: 'comercial' },
      { badge: 'ERROR', hook: 'Bajar el precio no es la solución', highlight: 'no es la solución', reveal: 'Cuando comunicás mejor tu valor, dejás de competir por ser el más barato.', cta: 'Mejorá tu oferta', ksPreset: 'libre_titulo_arriba', pillar: 'autoridad' },
      { badge: 'TIPS', hook: 'Menos texto, más impacto', highlight: 'más impacto', reveal: 'Dejá respirar el diseño: una idea fuerte por lámina siempre rinde el doble.', cta: 'Probá esto hoy', ksPreset: 'libre_tip', pillar: 'educativo' },
      { badge: 'CLAVE', hook: 'El primer segundo define todo', highlight: 'define todo', reveal: 'Usá tipografía protagonista y contraste alto para detener el dedo al instante.', cta: 'Guardá este tip', ksPreset: 'libre_neon', pillar: 'educativo' },
      { badge: 'HISTORIA', hook: 'Cómo ordenamos las consultas reales', highlight: 'consultas reales', reveal: 'Cambiamos publicaciones genéricas por respuestas directas a dudas de clientes.', cta: 'Conocé el método', ksPreset: 'libre_foto_der', pillar: 'emocional' },
      { badge: 'RETO', hook: 'Probá esto en tu próximo carrusel', highlight: 'próximo carrusel', reveal: 'Portada con pregunta directa, 3 láminas de valor real y cierre con palabra clave.', cta: 'Contanos cómo fue', ksPreset: 'libre_tips', pillar: 'entretenimiento' },
      { badge: 'DM', hook: 'Hablemos de tu próximo proyecto', highlight: 'próximo proyecto', reveal: 'Mandanos un mensaje con tu rubro y te mostramos ideas concretas para tu marca.', cta: 'Mandanos DM', ksPreset: 'libre_circulo', pillar: 'conversion' },
      { badge: 'GRACIAS', hook: 'Gracias por ser parte', highlight: 'por ser parte', reveal: 'Cada mensaje, consulta y proyecto compartido nos impulsa a seguir creando juntos.', cta: 'Seguimos creando', ksPreset: 'libre_frase', pillar: 'emocional' },
      { badge: 'MITO', hook: 'No necesitás 100 mil seguidores', highlight: '100 mil seguidores', reveal: 'Necesitás personas correctas de tu nicho que confíen en lo que hacés y te escriban.', cta: 'Enfocate en tu nicho', ksPreset: 'libre_titulo_arriba', pillar: 'autoridad' },
      { badge: 'TIPS', hook: 'Cómo usar tus historias para vender', highlight: 'para vender', reveal: 'Mostrá el detrás de escena, sumá encuesta simple y cerrá con link o DM.', cta: 'Guardá la idea', ksPreset: 'libre_tip', pillar: 'educativo' },
      { badge: 'ESTRATEGIA', hook: 'Contenido que educa y vende', highlight: 'educa y vende', reveal: 'Resolvé una duda chica gratis y el cliente te va a elegir para resolver el problema grande.', cta: 'Aplicalo esta semana', ksPreset: 'libre_clasica', pillar: 'autoridad' },
      { badge: 'NUEVO', hook: 'Renová la estética de tu feed', highlight: 'estética de tu feed', reveal: 'Paleta coherente, tipografías legibles y piezas pensadas para cada formato.', cta: 'Pedí renovación', ksPreset: 'libre_nuevo', pillar: 'comercial' },
      { badge: 'CLAVE', hook: 'No vendas características, vendé alivio', highlight: 'vendé alivio', reveal: 'Contale a tu cliente cuánto tiempo, estrés o dinero se ahorra al elegirte.', cta: 'Revisá tus copys', ksPreset: 'libre_pincelada', pillar: 'conversion' },
      { badge: 'ERROR', hook: 'Publicar una vez al mes no alcanza', highlight: 'no alcanza', reveal: 'Sin presencia constante tu audiencia se olvida. Planificá por lotes y ganá tiempo.', cta: 'Armá tu lote', ksPreset: 'libre_foto_izq', pillar: 'educativo' },
      { badge: 'GUÍA', hook: '3 formatos que hoy funcionan mejor', highlight: 'funcionan mejor', reveal: 'Reels cortos con gancho · Carruseles guardables · Historias cercanas de día a día.', cta: 'Guardá esta guía', ksPreset: 'libre_tips', pillar: 'educativo' },
      { badge: 'CTA', hook: 'Comentá "DISEÑO" y te ayudamos', highlight: 'DISEÑO', reveal: 'Te enviamos por privado una propuesta adaptada a la identidad de tu negocio.', cta: 'Comentá DISEÑO', ksPreset: 'libre_oferta', pillar: 'conversion' },
      { badge: 'FRASE', hook: 'Lo simple bien hecho siempre gana', highlight: 'siempre gana', reveal: 'No compliques tu mensaje: decí exactamente qué hacés, para quién y cómo empezar.', cta: 'Guardá la frase', ksPreset: 'libre_frase', pillar: 'emocional' },
      { badge: 'BENEFICIOS', hook: '¿Por qué trabajar con agencia?', highlight: 'con agencia', reveal: 'Ahorrás horas · Mantenés calidad constante · Medís lo que realmente funciona.', cta: 'Hablemos hoy', ksPreset: 'libre_clasica', pillar: 'comercial' },
      { badge: 'TIPS', hook: 'Cuidá la lectura en celular', highlight: 'en celular', reveal: 'Si no se lee en un segundo sin hacer zoom, achicá el texto o subí el contraste.', cta: 'Aplicá esta regla', ksPreset: 'libre_tip', pillar: 'educativo' },
      { badge: 'AUTORIDAD', hook: 'Tu marca merece verse profesional', highlight: 'verse profesional', reveal: 'Un diseño cuidado transmite confianza inmediata incluso antes de hablar con vos.', cta: 'Elevá tu imagen', ksPreset: 'libre_retrato', pillar: 'autoridad' },
      { badge: 'OFERTA', hook: 'Lanzá tu campaña este mes', highlight: 'este mes', reveal: 'Piezas listas para pauta y orgánico con identidad visual consistente.', cta: 'Consultá cupos', ksPreset: 'libre_oferta', pillar: 'comercial' },
      { badge: 'SECRETO', hook: 'El detalle que suma guardados', highlight: 'suma guardados', reveal: 'Resumí tu consejo en 3 puntos numerados fáciles de releer después.', cta: 'Probalo hoy', ksPreset: 'libre_tips', pillar: 'educativo' },
      { badge: 'COMUNIDAD', hook: '¿Qué te frena hoy en redes?', highlight: 'en redes', reveal: 'Elegí: 1) Falta de tiempo · 2) Qué publicar · 3) Diseño. Respondé abajo 👇', cta: 'Respondé 1, 2 o 3', ksPreset: 'libre_circulo', pillar: 'entretenimiento' },
      { badge: 'ANTES/DESPUÉS', hook: 'De ideas sueltas a calendario claro', highlight: 'calendario claro', reveal: 'Organizamos tus pilares de contenido para que cada semana tenga un objetivo.', cta: 'Ordená tu mes', ksPreset: 'libre_foto_der', pillar: 'comercial' },
      { badge: 'SERVICIOS', hook: 'Automatizá respuestas sin perder calidez', highlight: 'sin perder calidez', reveal: 'Atendé consultas al instante y derivá cada lead listo para cerrar.', cta: 'Pedí demo por DM', ksPreset: 'libre_neon', pillar: 'comercial' },
      { badge: 'ERROR', hook: 'Copiar tendencias fuera de tu rubro', highlight: 'fuera de tu rubro', reveal: 'Las vistas vacías no pagan cuentas. Hablale directo a tu cliente ideal.', cta: 'Enfocate en ventas', ksPreset: 'libre_titulo_arriba', pillar: 'autoridad' },
      { badge: 'TIPS', hook: 'Usá un color acento estratégico', highlight: 'color acento', reveal: 'Destacá solo la palabra más importante para guiar la vista del lector.', cta: 'Guardá este consejo', ksPreset: 'libre_pincelada', pillar: 'educativo' },
      { badge: 'CTA', hook: '¿Listo para dar el salto digital?', highlight: 'salto digital', reveal: 'Tocá el enlace o escribinos por WhatsApp y coordinamos una charla rápida.', cta: 'Escribinos ahora', ksPreset: 'libre_oferta', pillar: 'conversion' },
      { badge: 'FRASE', hook: 'Cada pieza cuenta una historia', highlight: 'una historia', reveal: 'Hacé que cada publicación refleje la calidad real de tu trabajo.', cta: 'Compartilo', ksPreset: 'libre_frase', pillar: 'emocional' },
      { badge: 'GUÍA', hook: 'Fórmula rápida para placas claras', highlight: 'placas claras', reveal: 'Dolor real arriba · Solución en 3 puntos al centro · Botón claro abajo.', cta: 'Guardá la fórmula', ksPreset: 'libre_tips', pillar: 'educativo' },
      { badge: 'RETO', hook: 'Esta semana mostrá tu proceso real', highlight: 'proceso real', reveal: 'La gente confía en lo que ve hacerse paso a paso. Animate a mostrar el detrás.', cta: 'Etiquetanos al subirlo', ksPreset: 'libre_foto_izq', pillar: 'entretenimiento' },
      { badge: 'DM', hook: 'Pedí tu diagnóstico de perfil', highlight: 'diagnóstico', reveal: 'Comentá "PERFIL" y te marcamos 3 mejoras rápidas para aplicar hoy mismo.', cta: 'Comentá PERFIL', ksPreset: 'libre_circulo', pillar: 'conversion' },
      { badge: 'GRACIAS', hook: 'Seguimos creando juntos', highlight: 'creando juntos', reveal: 'Lo mejor de tu marca está por verse. Gracias por confiar en nuestro equipo.', cta: 'Hablemos de tu marca', ksPreset: 'libre_retrato', pillar: 'emocional' }
    ]
  };

  ksDesignBank.items.forEach((item, idx) => {
    all.push(enrichScript({
      id: `ks-disenos-${String(idx + 1).padStart(3, '0')}`,
      topicId: 'ks-disenos',
      topic: ksDesignBank.label,
      badge: item.badge,
      hook: item.hook,
      highlight: item.highlight,
      reveal: item.reveal,
      cta: item.cta,
      pillar: item.pillar || 'comercial',
      visualStyle: 'ks-alto-impacto',
      ksPreset: item.ksPreset || KS_PRESETS_CYCLE[idx % KS_PRESETS_CYCLE.length],
      description: `${item.hook}\n\n${item.reveal}`,
      hashtags: ksDesignBank.tags,
      v2: true
    }, idx));
  });

  function shuffled(items) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  /* Selección variada: prioriza guiones propios de la BD y v2, evitando repetir fórmula, pilar, estilo visual o plantilla seguidos. */
  function diversePick(pool, n) {
    const custom = shuffled(pool.filter(x => x.custom));
    const v2 = shuffled(pool.filter(x => !x.custom && x.v2));
    const rest = shuffled(pool.filter(x => !x.custom && !x.v2));
    const candidates = [...custom, ...v2, ...rest];
    const chosen = [];
    const usedFw = new Map(), usedCta = new Map(), usedPillar = new Map(), usedStyle = new Map(), usedTpl = new Map();
    while (chosen.length < n && candidates.length) {
      let bestIdx = 0, bestScore = Infinity;
      const windowSize = Math.min(candidates.length, 70);
      for (let i = 0; i < windowSize; i++) {
        const c = candidates[i];
        const score =
          (usedFw.get(c.framework || 'clasico') || 0) * 3 +
          (usedCta.get(c.interaction || 'clasico') || 0) * 2 +
          (usedPillar.get(c.pillar || 'educativo') || 0) * 2.5 +
          (usedStyle.get(c.visualStyle || 'impacto-viral') || 0) * 3 +
          (usedTpl.get(c.suggestedTemplate || 'editorial') || 0) * 4 +
          (c.custom ? -1.5 : c.v2 ? 0 : 1.5);
        if (score < bestScore) { bestScore = score; bestIdx = i; if (score <= -1.5) break; }
      }
      const [c] = candidates.splice(bestIdx, 1);
      chosen.push(c);
      usedFw.set(c.framework || 'clasico', (usedFw.get(c.framework || 'clasico') || 0) + 1);
      usedCta.set(c.interaction || 'clasico', (usedCta.get(c.interaction || 'clasico') || 0) + 1);
      usedPillar.set(c.pillar || 'educativo', (usedPillar.get(c.pillar || 'educativo') || 0) + 1);
      usedStyle.set(c.visualStyle || 'impacto-viral', (usedStyle.get(c.visualStyle || 'impacto-viral') || 0) + 1);
      usedTpl.set(c.suggestedTemplate || 'editorial', (usedTpl.get(c.suggestedTemplate || 'editorial') || 0) + 1);
    }
    return chosen;
  }

  function resolveTopicForClient(meta = {}) {
    const haystack = `${meta.topic || ''} ${meta.niche || ''} ${meta.industry || ''} ${meta.rubro || ''} ${meta.name || ''} ${meta.handle || ''} ${meta.description || ''}`
      .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!haystack.trim()) return 'marketing';
    const rules = [
      [/trad|forex|cripto|crypto|bolsa|broker|futuros|nasdaq|btc/, 'trading'],
      [/estet|bellez|skin|unas|nail|peluq|salon|spa|makeup|maquill|depil|lash|cejas|beauty|cosmet/, 'estetica'],
      [/gastro|restaur|cafe|pizza|burger|comida|food|bar\b|pastel|panader|sushi|cocina|helad/, 'gastronomia'],
      [/fit|gym|entren|nutri|pilates|yoga|crossfit|deport/, 'fitness'],
      [/salud|medic|odont|clinic|kinesi|farmac/, 'salud'],
      [/inmob|propied|real estate|alquil|casa|depto|arquitect|construct|deco/, 'inmobiliaria'],
      [/moda|ropa|indument|calzado|boutique|showroom|accesorio|joya/, 'moda'],
      [/ecommerce|tiendacloud|tienda online|carrito|envios|catalogo|mayorista/, 'ecommerce'],
      [/abogad|contad|consultor|estudio|tecnic|plomer|electric|servic|oficio/, 'servicios'],
      [/\bia\b|inteligencia|automat|bot|software|tech|saas|\bapp\b|digital/, 'ia'],
      [/finanz|invers|contab|impuest|econom/, 'finanzas'],
      [/dinero|presup|deuda|sueldo|ahorr/, 'dinero'],
      [/psicol|terap|mental|bienestar|mindset|coach/, 'psicologia'],
      [/creador|reel|tiktok|youtube|podcast|influenc/, 'creadores'],
      [/productiv|habit|tiemp|organiz/, 'productividad'],
      [/tendenc|viral|formato/, 'tendencias'],
      [/emprend|negoci|pyme|tienda|comercio|local|venta/, 'emprendimiento'],
      [/market|agencia|publicidad|redes|social/, 'marketing']
    ];
    for (const [re, id] of rules) {
      if (re.test(haystack)) return id;
    }
    return 'marketing';
  }

  const CUSTOM_DB_KEY = 'reels-factory-custom-csv-db-v1';
  const STRATEGY_MIGRATION_KEY = 'reels-factory-strategy-migration-v1';
  const EDITS_KEY = 'reels-factory-script-edits-v1';
  const HIDDEN_KEY = 'reels-factory-script-hidden-v1';
  const DELETED_LISTS_KEY = 'reels-factory-deleted-lists-v1';
  let customLists = [];
  let scriptEdits = {};
  let hiddenScripts = new Set();
  let deletedListIds = {};

  function normalizeCustomList(l) {
    if (!l || !l.id || !l.label || !Array.isArray(l.items)) return null;
    const id = String(l.id);
    const label = String(l.label);
    const seen = new Set();
    const items = [];
    l.items.forEach((item, idx) => {
      const enriched = enrichScript({
        ...item,
        id: String(item.id || `${id}-${String(idx + 1).padStart(3, '0')}`),
        topicId: id,
        topic: label,
        badge: String(item.badge || label.toUpperCase().slice(0, 22))
      }, idx);
      const k = normHookKey(enriched.hook);
      if (!k || seen.has(k)) return;
      seen.add(k);
      items.push(enriched);
    });
    if (!items.length) return null;
    return {
      id,
      label,
      source: String(l.source || 'csv'),
      createdAt: l.createdAt || new Date().toISOString(),
      updatedAt: l.updatedAt || l.createdAt || new Date().toISOString(),
      items
    };
  }

  function loadCustomLists() {
    try {
      const saved = JSON.parse(localStorage.getItem(CUSTOM_DB_KEY) || '[]');
      customLists = Array.isArray(saved) ? saved.map(normalizeCustomList).filter(Boolean) : [];
    } catch (_) {
      customLists = [];
    }
  }

  function persistCustomLists() {
    try {
      localStorage.setItem(CUSTOM_DB_KEY, JSON.stringify(customLists));
      localStorage.setItem(DELETED_LISTS_KEY, JSON.stringify(deletedListIds));
    } catch (_) {}
  }

  function migrateStoredScripts() {
    let updated = 0;
    const report = { version: 'ks-problema-solucion-v1', startedAt: new Date().toISOString(), lists: [], updated: 0 };
    for (const list of customLists) {
      let listUpdated = 0;
      list.items = list.items.map((item, idx) => {
        const before = item.strategyVersion;
        const next = enrichScript(item, idx);
        if (before !== next.strategyVersion || !item.problem || !item.solution || !item.question) { listUpdated++; updated++; }
        return next;
      });
      if (listUpdated) { list.updatedAt = new Date().toISOString(); report.lists.push({ id: list.id, label: list.label, updated: listUpdated }); }
    }
    report.updated = updated;
    report.finishedAt = new Date().toISOString();
    try { localStorage.setItem(STRATEGY_MIGRATION_KEY, JSON.stringify(report)); } catch (_) {}
    if (updated) persistCustomLists();
    return report;
  }

  try { scriptEdits = JSON.parse(localStorage.getItem(EDITS_KEY) || '{}') || {}; } catch (_) { scriptEdits = {}; }
  try { hiddenScripts = new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) || '[]')); } catch (_) { hiddenScripts = new Set(); }
  try { deletedListIds = JSON.parse(localStorage.getItem(DELETED_LISTS_KEY) || '{}') || {}; } catch (_) { deletedListIds = {}; }
  loadCustomLists();
  migrateStoredScripts();

  const slotNow = getTimeGreetingSlot();
  const baseThemeList = [
    { id: 'ks-disenos', label: ksDesignBank.label, count: ksDesignBank.items.length },
    { id: 'saludo-hora', label: `🕒 Saludo automático según la hora (Ahora: ${slotNow.label})`, count: 22 },
    { id: 'buenos-dias', label: greetingBanks['buenos-dias'].label, count: greetingBanks['buenos-dias'].items.length },
    { id: 'buenas-tardes', label: greetingBanks['buenas-tardes'].label, count: greetingBanks['buenas-tardes'].items.length },
    { id: 'buenas-noches', label: greetingBanks['buenas-noches'].label, count: greetingBanks['buenas-noches'].items.length },
    ...themes.map(t => ({ id: t.id, label: t.label, count: t.areas.length * t.angles.length * 2 }))
  ];

  const persistEdits = () => {
    try {
      localStorage.setItem(EDITS_KEY, JSON.stringify(scriptEdits));
      localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hiddenScripts]));
    } catch (_) {}
    notifyChanged();
  };
  function notifyChanged() {
    try { window.dispatchEvent(new CustomEvent('reels-scripts-library-changed')); } catch (_) {}
  }

  function getAllItems() {
    const customItems = customLists.flatMap(l => l.items.map(x => ({ ...x, custom: true })));
    const baseItems = all.filter(x => !hiddenScripts.has(x.id)).map(x => (scriptEdits[x.id] ? enrichScript({ ...x, ...scriptEdits[x.id], edited: true }) : x));
    return [...customItems, ...baseItems];
  }

  /** Edita un guion (gancho, gancho2, revelación, cta, descripción, hashtags o etiqueta). */
  function updateItem(id, patch = {}) {
    const clean = {};
    for (const k of ['hook', 'hook2', 'reveal', 'cta', 'highlight', 'description', 'hashtags', 'badge', 'pillar', 'visualStyle', 'suggestedTemplate', 'problem', 'development', 'value', 'solution', 'question', 'interactionQuestion', 'contactReason']) {
      if (patch[k] !== undefined) clean[k] = String(patch[k]).trim();
    }
    if (Array.isArray(patch.messages)) clean.messages = patch.messages.map(m => String(m || '').trim()).filter(Boolean);
    for (const l of customLists) {
      const item = l.items.find(x => x.id === id);
      if (item) {
        Object.assign(item, clean);
        item.score = computeScore(item);
        l.updatedAt = new Date().toISOString();
        persistCustomLists();
        notifyChanged();
        return true;
      }
    }
    if (all.some(x => x.id === id)) { scriptEdits[id] = { ...(scriptEdits[id] || {}), ...clean }; persistEdits(); return true; }
    return false;
  }

  /** Borra un guion: los tuyos se eliminan; los originales se ocultan. */
  function deleteItem(id) {
    for (const l of customLists) {
      const before = l.items.length;
      l.items = l.items.filter(x => x.id !== id);
      if (l.items.length !== before) {
        if (!l.items.length) deletedListIds[l.id] = new Date().toISOString();
        customLists = customLists.filter(x => x.items.length > 0);
        persistCustomLists();
        notifyChanged();
        return true;
      }
    }
    if (all.some(x => x.id === id)) { hiddenScripts.add(id); delete scriptEdits[id]; persistEdits(); return true; }
    return false;
  }

  /** Suma guiones a una lista (la crea si no existe) sin repetir ganchos ya guardados. Devuelve cuántos sumó. */
  function appendToList({ id, label, source = 'ai', items }) {
    const known = new Set(getAllItems().map(x => normHookKey(x.hook)));
    const fresh = (Array.isArray(items) ? items : []).filter(x => {
      const k = normHookKey(x.hook);
      if (!k || known.has(k)) return false;
      known.add(k);
      return true;
    });
    if (!fresh.length) return 0;
    const now = new Date().toISOString();
    if (deletedListIds[id]) delete deletedListIds[id];
    let list = customLists.find(l => l.id === id);
    if (!list) {
      list = { id, label: String(label || id), source, createdAt: now, updatedAt: now, items: [] };
      customLists.unshift(list);
    } else {
      list.updatedAt = now;
    }
    const start = list.items.length;
    fresh.forEach((item, idx) => list.items.push(enrichScript({
      ...item,
      id: item.id || `${id}-${Date.now().toString(36)}-${String(start + idx + 1).padStart(3, '0')}`,
      topicId: id,
      topic: list.label,
      badge: String(item.badge || list.label.toUpperCase().slice(0, 22)),
      source
    }, start + idx)));
    persistCustomLists();
    notifyChanged();
    return fresh.length;
  }

  /** Copia completa de tus guiones (para guardarla en el servidor). */
  function exportScripts() {
    return { customLists, edits: scriptEdits, hidden: [...hiddenScripts], deletedListIds };
  }

  /** Fusión no destructiva desde servidor: combina listas locales y remotas respetando deletedListIds. */
  function importScripts(data) {
    if (!data || typeof data !== 'object') return false;
    const before = JSON.stringify(exportScripts());
    if (data.deletedListIds && typeof data.deletedListIds === 'object') {
      for (const [k, v] of Object.entries(data.deletedListIds)) {
        if (!deletedListIds[k] || String(v) > String(deletedListIds[k])) deletedListIds[k] = String(v);
      }
    }
    if (Array.isArray(data.customLists)) {
      const byId = new Map();
      const ingest = (listArr) => {
        for (const raw of listArr) {
          const norm = normalizeCustomList(raw);
          if (!norm) continue;
          const delTs = deletedListIds[norm.id];
          if (delTs && String(norm.updatedAt || norm.createdAt) <= delTs) continue;
          if (!byId.has(norm.id)) { byId.set(norm.id, norm); continue; }
          const prev = byId.get(norm.id);
          const mergedMap = new Map();
          for (const it of [...prev.items, ...norm.items]) {
            const k = normHookKey(it.hook);
            if (k && !mergedMap.has(k)) mergedMap.set(k, it);
          }
          byId.set(norm.id, {
            ...prev,
            ...norm,
            updatedAt: String(norm.updatedAt || '') > String(prev.updatedAt || '') ? norm.updatedAt : prev.updatedAt,
            items: [...mergedMap.values()]
          });
        }
      };
      ingest(customLists);
      ingest(data.customLists);
      customLists = [...byId.values()];
      persistCustomLists();
    }
    if (data.edits && typeof data.edits === 'object') scriptEdits = { ...scriptEdits, ...data.edits };
    if (Array.isArray(data.hidden)) hiddenScripts = new Set([...hiddenScripts, ...data.hidden]);
    try {
      localStorage.setItem(EDITS_KEY, JSON.stringify(scriptEdits));
      localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hiddenScripts]));
    } catch (_) {}
    return before !== JSON.stringify(exportScripts());
  }

  function getThemesList() {
    const customThemes = customLists.map(l => ({
      id: l.id,
      label: `📂 ${l.label}`,
      count: l.items.length,
      custom: true,
      createdAt: l.createdAt
    }));
    return [...customThemes, ...baseThemeList];
  }

  function addCustomList({ id, label, source = 'csv', items }) {
    const cleanLabel = String(label || 'Listado CSV').trim() || 'Listado CSV';
    const slug = cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'csv';
    const listId = id || `csv-${slug}`;
    const now = new Date().toISOString();
    if (deletedListIds[listId]) delete deletedListIds[listId];
    const normalized = (Array.isArray(items) ? items : [])
      .map((item, idx) => enrichScript({
        ...item,
        id: item.id || `${listId}-${String(idx + 1).padStart(3, '0')}`,
        topicId: listId,
        topic: cleanLabel,
        badge: String(item.badge || cleanLabel.toUpperCase().slice(0, 22)),
        source
      }, idx))
      .filter(x => x.hook);

    if (!normalized.length) {
      throw new Error('El CSV no contiene guiones válidos con gancho.');
    }

    const existingIdx = customLists.findIndex(l => l.id === listId);
    if (existingIdx >= 0) {
      const prev = customLists[existingIdx];
      const hookMap = new Map(prev.items.map(it => [normHookKey(it.hook), it]));
      normalized.forEach(it => {
        const k = normHookKey(it.hook);
        if (k && !hookMap.has(k)) hookMap.set(k, it);
      });
      const mergedEntry = { id: listId, label: cleanLabel, source, createdAt: prev.createdAt || now, updatedAt: now, items: [...hookMap.values()] };
      customLists[existingIdx] = mergedEntry;
      persistCustomLists();
      notifyChanged();
      return mergedEntry;
    }

    const entry = { id: listId, label: cleanLabel, source, createdAt: now, updatedAt: now, items: normalized };
    customLists.unshift(entry);
    persistCustomLists();
    notifyChanged();
    return entry;
  }

  function removeCustomList(listId) {
    const before = customLists.length;
    customLists = customLists.filter(l => l.id !== listId);
    if (customLists.length !== before) {
      deletedListIds[listId] = new Date().toISOString();
      persistCustomLists();
      notifyChanged();
      return true;
    }
    return false;
  }

  function getCustomLists() {
    return customLists.map(l => ({
      id: l.id,
      label: l.label,
      count: l.items.length,
      source: l.source || 'csv',
      createdAt: l.createdAt,
      items: l.items
    }));
  }

  window.ReelsIdeaLibrary = {
    get themes() {
      return getThemesList();
    },
    get total() {
      return getAllItems().length;
    },
    enrichScript,
    updateItem,
    deleteItem,
    appendToList,
    exportScripts,
    importScripts,
    getTimeGreetingSlot,
    resolveTopicForClient,
    addCustomList,
    removeCustomList,
    getCustomLists,
    migrateStoredScripts,
    all: () => getAllItems().map(x => ({ ...x })),
    pick(id, count) {
      let targetId = id || 'all';
      if (targetId === 'saludo-hora') {
        targetId = getTimeGreetingSlot().id;
      }
      const combined = getAllItems();
      const pool = targetId === 'all'
        ? combined
        : combined.filter(x => x.topicId === targetId || x.id.startsWith(`${targetId}-`));
      const effectivePool = pool.length ? pool : combined;
      const n = Math.min(Math.max(1, Number(count) || 12), effectivePool.length);
      return diversePick(effectivePool, n).map(x => ({ ...x }));
    },
    csv(items) {
      const list = Array.isArray(items) ? items : getAllItems();
      const cell = v => '"' + String(v ?? '').replaceAll('"', '""') + '"';
      return '\uFEFFid,tema,gancho,gancho2,problema,desarrollo,valor,solucion,preguntaInteraccion,motivoContacto,revelacion,cta,mensajes,destacado,descripcion,hashtags,etiqueta,pilar,estilo,plantilla\r\n'
        + list.map(x => [
          x.id,
          x.topic || x.topicId || '',
          x.hook,
          x.hook2 || '',
          x.problem || '',
          x.development || '',
          x.value || '',
          x.solution || '',
          x.question || x.interactionQuestion || '',
          x.contactReason || '',
          x.reveal,
          x.cta || '',
          Array.isArray(x.messages) ? x.messages.join(' | ') : '',
          x.highlight || '',
          x.description,
          x.hashtags,
          x.badge || '',
          x.pillar || '',
          x.visualStyle || '',
          x.suggestedTemplate || ''
        ].map(cell).join(',')).join('\r\n');
    }
  };
})();
