/* dynamic-fx.js — Librería de Efectos Dinámicos Pro (Motion Graphics Widgets)
 * para la Fábrica de Reels. Todo se dibuja en Canvas 2D de forma determinista
 * (vista previa y exportación MP4/WebM coinciden cuadro a cuadro).
 *
 * API:
 *   DynamicFX.CATALOG
 *   DynamicFX.byId
 *   DynamicFX.createEffect(presetId, overrides)
 *   DynamicFX.draw(ctx, fx, t, W, H, accent)
 *   DynamicFX.autoGenerateForReel(row, totalDur, opts)
 */
(() => {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeOutCubic = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeInCubic = t => Math.pow(clamp(t, 0, 1), 3);
  const easeOutBack = t => {
    const p = clamp(t, 0, 1) - 1;
    const s = 1.70158;
    return 1 + p * p * ((s + 1) * p + s);
  };

  function hashStr(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    const rad = Array.isArray(r) ? r[0] : (Number(r) || 0);
    const rr = Math.min(rad, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  const TEXT_FONT = '"Plus Jakarta Sans","Montserrat","Segoe UI",system-ui,sans-serif';
  const MONO_FONT = '"JetBrains Mono","Fira Code","SF Mono",monospace';
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

  const CATALOG = [
    {
      id: 'calendar-flip',
      icon: '📅',
      label: 'Calendario 3D (Días)',
      desc: 'Tarjeta con solapa animada contando días o hitos.',
      category: 'Tiempo y Retos',
      defaultX: 0.72,
      defaultY: 0.30,
      defaultDur: 3.2,
      defaultScale: 1,
      defaults: { title: 'RETO', subtitle: 'días', value: '30', badge: 'DÍA', theme: 'cream' }
    },
    {
      id: 'goal-card',
      icon: '🎯',
      label: 'Tarjeta Meta + Sello',
      desc: 'Contador gigante con barra de progreso y sello CUMPLIDA.',
      category: 'Métricas y Pruebas',
      defaultX: 0.5,
      defaultY: 0.36,
      defaultDur: 4.0,
      defaultScale: 1,
      defaults: { title: 'LA REGLA', subtitle: 'comentarios nuevos', value: '40.000', badge: 'CUMPLIDA', theme: 'cream' }
    },
    {
      id: 'terminal-window',
      icon: '💻',
      label: 'Terminal IA / Agente',
      desc: 'Ventana macOS oscura escribiendo pasos en vivo con cursor.',
      category: 'Tech e IA',
      defaultX: 0.5,
      defaultY: 0.38,
      defaultDur: 4.0,
      defaultScale: 1,
      defaults: { title: 'Agente IA', subtitle: 'conectado y ejecutando', value: 'meta: 40.000 resultados', badge: 'modo agente: ON', theme: 'dark' }
    },
    {
      id: 'notif-burst',
      icon: '🔔',
      label: 'Cascada Notificaciones',
      desc: 'Notificaciones entrando en cascada con contadores flotantes.',
      category: 'Social Proof',
      defaultX: 0.5,
      defaultY: 0.42,
      defaultDur: 3.8,
      defaultScale: 1,
      defaults: { title: 'Nuevo comentario', subtitle: 'Mensaje nuevo · quiero info', value: '+267', badge: 'AHORA', theme: 'cream' }
    },
    {
      id: 'stats-chart',
      icon: '📈',
      label: 'Estadísticas + Curva',
      desc: 'Métrica subiendo con curva de crecimiento y pill META.',
      category: 'Métricas y Pruebas',
      defaultX: 0.5,
      defaultY: 0.36,
      defaultDur: 4.0,
      defaultScale: 1,
      defaults: { title: 'Estadísticas · últimos 30 días', subtitle: 'vistas totales', value: '4.000.000', badge: 'META ✓', theme: 'cream' }
    },
    {
      id: 'comment-dm',
      icon: '💬',
      label: 'Motion Studio · Comentario → DM',
      desc: 'Flujo de comentario con palabra clave a chat automático.',
      category: 'Motion Studio',
      defaultX: 0.5,
      defaultY: 0.42,
      defaultDur: 4.2,
      defaultScale: 1,
      defaults: { title: '@cliente', subtitle: '¡Hola! Te paso la guía 👇', value: 'QUIERO', badge: 'potencial cliente', theme: 'cream' }
    },
    {
      id: 'approval-modal',
      icon: '✅',
      label: 'Modal Aprobación + Click',
      desc: 'Tarjeta con cursor haciendo click en Aprobar y confeti.',
      category: 'Interacción UI',
      defaultX: 0.5,
      defaultY: 0.36,
      defaultDur: 3.8,
      defaultScale: 1,
      defaults: { title: '¿Publico este reel?', subtitle: 'reel-listo.mp4 · 0:30', value: 'Aprobar', badge: 'Publicado ✓', theme: 'cream' }
    },
    {
      id: 'timeline-card',
      icon: '🎞️',
      label: 'Mini Timeline Multi-Pista',
      desc: 'Editor con onda de voz, pistas de escenas, subs y playhead.',
      category: 'Tech e IA',
      defaultX: 0.5,
      defaultY: 0.40,
      defaultDur: 3.6,
      defaultScale: 1,
      defaults: { title: 'reel-pro.mp4', subtitle: 'voz · escenas · subs · sfx', value: 'Listo', badge: '0 créditos', theme: 'cream' }
    },
    {
      id: 'magnifier-scan',
      icon: '🔍',
      label: 'Lupa Escáner / Zoom',
      desc: 'Lupa vectorial recorriendo el cuadro con badge de hallazgo.',
      category: 'Interacción UI',
      defaultX: 0.56,
      defaultY: 0.46,
      defaultDur: 3.2,
      defaultScale: 1,
      defaults: { title: 'ENCONTRADO', subtitle: 'en tu nicho', value: '+54', badge: 'VIRAL', theme: 'cream' }
    },
    {
      id: 'cta-typewriter',
      icon: '🟠',
      label: 'Botón CTA Escritura Viva',
      desc: 'Botón 3D donde la palabra clave se escribe letra a letra.',
      category: 'Conversión',
      defaultX: 0.5,
      defaultY: 0.72,
      defaultDur: 3.5,
      defaultScale: 1,
      defaults: { title: 'Comentá', subtitle: 'y te lo mando por DM ✨', value: 'AUTOMATIZAR', badge: 'DM', theme: 'cream' }
    },
    {
      id: 'script-rewrite',
      icon: '✍️',
      label: 'Guion Tachado → Pro',
      desc: 'Tacha líneas genéricas en rojo y resalta el gancho ganador.',
      category: 'Educativo',
      defaultX: 0.5,
      defaultY: 0.38,
      defaultDur: 4.0,
      defaultScale: 1,
      defaults: { title: 'guion.md', subtitle: 'reescribiendo', value: 'Esto casi nadie te lo cuenta:', badge: 'GANCHO PRO', theme: 'cream' }
    },
    {
      id: 'emoji-3d-reaction',
      icon: '🤩',
      label: 'Emoji 3D · Reacción',
      desc: 'Emoji con volumen, brillo y rebote para remarcar una idea.',
      category: 'Iconos y Emojis 3D',
      defaultX: 0.78, defaultY: 0.30, defaultDur: 2.8, defaultScale: 1,
      defaults: { title: '¡MIRÁ ESTO!', subtitle: 'Una señal que no conviene ignorar', value: '🤩', badge: 'WOW', theme: 'dark' }
    },
    {
      id: 'emoji-3d-orbit',
      icon: '🚀',
      label: 'Emoji 3D · Órbita',
      desc: 'Emoji volumétrico con satélites, anillos y partículas.',
      category: 'Iconos y Emojis 3D',
      defaultX: 0.50, defaultY: 0.34, defaultDur: 3.4, defaultScale: 1,
      defaults: { title: 'NUEVA OPORTUNIDAD', subtitle: 'Probala con tu próximo contenido', value: '🚀', badge: 'EN MARCHA', theme: 'dark' }
    },
    {
      id: 'glass-metric',
      icon: '🪩',
      label: 'Glass Metric · Dato clave',
      desc: 'Panel glassmorphism con métrica, tendencia y señal visual.',
      category: 'Datos y Pruebas',
      defaultX: 0.50, defaultY: 0.38, defaultDur: 3.8, defaultScale: 1,
      defaults: { title: 'EL DATO CLAVE', subtitle: 'personas abandonan cuando no entienden el beneficio', value: '+68%', badge: 'ATENCIÓN', theme: 'dark' }
    },
    {
      id: 'chat-stack-pro',
      icon: '💬',
      label: 'Chat Stack · Conversación',
      desc: 'Mensajes escalonados que construyen una conversación real.',
      category: 'Conversión',
      defaultX: 0.50, defaultY: 0.42, defaultDur: 4.2, defaultScale: 1,
      defaults: { title: '¿Cómo funciona?', subtitle: 'Te explico en un mensaje', value: 'QUIERO INFO', badge: 'NUEVO DM', theme: 'dark' }
    },
    {
      id: 'social-proof-card', icon: '❤️', label: 'Social Proof · Comentario',
      desc: 'Comentario destacado con reacción, avatar y respuesta.', category: 'Conversación',
      defaultX: 0.5, defaultY: 0.36, defaultDur: 3.8, defaultScale: 1,
      defaults: { title: 'sofi.m · comentó tu reel', subtitle: 'AUTOMATIZAR 🙌', value: '❤️', badge: 'potencial cliente', theme: 'dark' }
    },
    {
      id: 'dm-conversation', icon: '📩', label: 'DM · Conversación real',
      desc: 'Secuencia de mensajes para mostrar cómo nace una consulta.', category: 'Conversión',
      defaultX: 0.5, defaultY: 0.45, defaultDur: 4.4, defaultScale: 1,
      defaults: { title: 'Nuevo mensaje directo', subtitle: '¿Hacés asesorías?', value: 'Te paso la guía 👇', badge: 'NUEVO DM', theme: 'dark' }
    },
    {
      id: 'magnifier-alert', icon: '🔎', label: 'Magnifier · Señal de alerta',
      desc: 'Lupa con foco, zoom y hallazgo visual.', category: 'Interacción UI',
      defaultX: 0.55, defaultY: 0.40, defaultDur: 3.2, defaultScale: 1,
      defaults: { title: 'ENCONTRADO', subtitle: 'el punto que te frena', value: '+1', badge: 'REVISÁ ESTO', theme: 'dark' }
    },
    {
      id: 'reaction-burst', icon: '🔥', label: 'Reacción · Explosión 3D',
      desc: 'Emoji volumétrico y reacciones que aparecen en cascada.', category: 'Iconos y Emojis 3D',
      defaultX: 0.72, defaultY: 0.30, defaultDur: 3.1, defaultScale: 1,
      defaults: { title: 'ESTO GENERA INTERÉS', subtitle: 'cuando el mensaje es claro', value: '🔥', badge: 'ATENCIÓN', theme: 'dark' }
    },
    {
      id: 'growth-curve', icon: '📈', label: 'Curva de crecimiento', desc: 'Gráfico ascendente para mostrar progreso y resultados.', category: 'Métricas',
      defaultX: 0.5, defaultY: 0.38, defaultDur: 4, defaultScale: 1,
      defaults: { title: 'CRECIMIENTO REAL', subtitle: 'cuando medís lo que importa', value: '+124%', badge: 'TENDENCIA', theme: 'dark' }
    },
    {
      id: 'loss-alert', icon: '📉', label: 'Pérdida · Señal de alerta', desc: 'Caída visual con advertencia y consecuencia.', category: 'Alertas',
      defaultX: 0.5, defaultY: 0.38, defaultDur: 3.5, defaultScale: 1,
      defaults: { title: 'ESTÁS PERDIENDO OPORTUNIDADES', subtitle: 'por no detectar este error', value: '-32%', badge: 'ALERTA', theme: 'dark' }
    },
    {
      id: 'gain-counter', icon: '💰', label: 'Ganancia · Contador', desc: 'Contador de beneficio con sello de resultado.', category: 'Ventas',
      defaultX: 0.5, defaultY: 0.36, defaultDur: 3.8, defaultScale: 1,
      defaults: { title: 'RESULTADO CONSEGUIDO', subtitle: 'consultas calificadas', value: '+48', badge: 'GANANCIA', theme: 'cream' }
    },
    {
      id: 'promo-offer', icon: '🏷️', label: 'Promoción · Oferta clara', desc: 'Oferta con precio, beneficio y llamado a la acción.', category: 'Conversión',
      defaultX: 0.5, defaultY: 0.62, defaultDur: 3.8, defaultScale: 1,
      defaults: { title: 'OFERTA ESPECIAL', subtitle: 'Asesoría inicial para ordenar tu estrategia', value: '20% OFF', badge: 'HASTA EL VIERNES', theme: 'cream' }
    },
    {
      id: 'chat-simulated', icon: '🗨️', label: 'Chat simulado · Consulta', desc: 'Conversación completa entre cliente y marca.', category: 'Conversación',
      defaultX: 0.5, defaultY: 0.44, defaultDur: 4.6, defaultScale: 1,
      defaults: { title: '¿Me pueden ayudar?', subtitle: 'Sí, contanos qué necesitás', value: 'Te paso una propuesta 👇', badge: 'CHAT', theme: 'dark' }
    },
    {
      id: 'warning-banner', icon: '⚠️', label: 'Alerta · Banner urgente', desc: 'Aviso visual para detener el scroll y abrir una duda.', category: 'Alertas',
      defaultX: 0.5, defaultY: 0.28, defaultDur: 2.8, defaultScale: 1,
      defaults: { title: 'NO CAMBIES TODO TODAVÍA', subtitle: 'Primero revisá este punto', value: '⚠️', badge: 'ATENCIÓN', theme: 'dark' }
    },
    {
      id: 'ambient-particles',
      icon: '✨',
      label: 'Partículas Ambientales',
      desc: 'Destellos y puntos suaves flotando en todo el cuadro.',
      category: 'Ambiente',
      defaultX: 0.5,
      defaultY: 0.5,
      defaultDur: 8.0,
      defaultScale: 1,
      defaults: { title: 'Ambiente', subtitle: '', value: '16', badge: 'SOFT', theme: 'auto' }
    }
  ];

  // Colecciones CTA entregadas para Motion Studio. Se registran en el mismo
  // catálogo que los widgets existentes para que funcionen con el inspector,
  // la línea de tiempo, la vista previa y la exportación sin dependencias.
  const SOCIAL_CTA_SPECS = [
    ['instagram-follow','◎','Instagram Follow','Logo Instagram y botón de seguimiento animado.','Conversión','SEGUIME EN INSTAGRAM','Contenido nuevo todas las semanas','@tuusuario','INSTAGRAM'],
    ['follow-us','＋','Follow Us','Llamada directa para seguir una cuenta.','Conversión','SEGUINOS','No te pierdas nuestro contenido','FOLLOW','COMUNIDAD',3],
    ['explosive-like','♥','Explosive Like','Corazón expansivo con partículas.','Interacción','REGALAME UN LIKE','Si te gustó este contenido','♥','LIKE',3.5],
    ['double-tap','♥','Double Tap','Doble pulsación con corazones.','Interacción','DOBLE TOQUE','Si esto te gustó','♥ ♥','TAP TAP',3],
    ['like-counter','♥','Like Counter','Corazón con contador animado.','Interacción','APOYÁ EL CONTENIDO','Tu apoyo nos ayuda a crecer','1.250','LIKES'],
    ['save-this','▣','Save This','Marcador con efecto de guardado.','Interacción','GUARDÁ ESTE VIDEO','Para volver a verlo cuando quieras','GUARDAR','SAVE',3.5],
    ['send-someone','➤','Send To Someone','Avión de papel con trayectoria.','Compartir','ENVIÁSELO A ALGUIEN','Que también necesita verlo','SEND','COMPARTIR'],
    ['share-friends','↗','Share With Friends','Flecha expansiva de compartir.','Compartir','COMPARTILO','Ayudanos a llegar a más personas','SHARE','COMPARTIR',3.5],
    ['repost-loop','⟳','Repost Loop','Flechas circulares animadas.','Compartir','REPOSTEALO','Compartí este contenido en tus historias','REPOST','DIFUNDIR'],
    ['comment-below','●','Comment Below','Burbuja con puntos de escritura.','Interacción','TE LEO EN COMENTARIOS','¿Qué opinás sobre esto?','COMENTÁ','CONVERSACIÓN'],
    ['subscribe','▶','Subscribe','Botón de suscripción con transición.','Conversión','SUSCRIBITE','No te pierdas los próximos videos','SUBSCRIBE','YOUTUBE'],
    ['notification-bell','♧','Notification Bell','Campana con vibración y destellos.','Conversión','ACTIVÁ LA CAMPANITA','Enterate cuando publiquemos','🔔','NOTIFICACIONES',3.5],
    ['link-in-bio','↗','Link In Bio','Enlace con efecto de conexión.','Conversión','MÁS INFORMACIÓN','Encontrá el enlace en mi perfil','LINK EN BIO','VISITANOS'],
    ['swipe-up','↑','Swipe Up','Flecha ascendente con movimiento.','Conversión','DESCUBRÍ MÁS','Deslizá para continuar','↑','CONTINUAR',3.5],
    ['new-content','✦','New Content','Insignia NEW con destellos.','Promoción','NUEVO CONTENIDO','Ya está disponible','NEW','RECIÉN PUBLICADO',3],
    ['glass-follow','◎','Glass Follow','Botón de Instagram de cristal con reflejos.','3D / Glass','SEGUIME EN INSTAGRAM','No te pierdas lo que viene','@tuusuario','INSTAGRAM'],
    ['neon-heart','♥','Neon Heart','Corazón 3D con resplandor y pulsaciones.','3D / Neon','REGALAME UN LIKE','Si te gustó este contenido','♥','LIKE'],
    ['crystal-save','▣','Crystal Save','Marcador de cristal con efecto de guardado.','3D / Glass','GUARDÁ ESTE VIDEO','Lo vas a querer ver nuevamente','SAVE','BOOKMARK'],
    ['hologram-repost','⟳','Hologram Repost','Flechas holográficas con rotación.','3D / Holographic','REPOSTEALO','Compartilo con tu comunidad','REPOST','DIFUNDIR'],
    ['liquid-comment','●','Liquid Comment','Burbuja líquida con ondas y escritura.','3D / Liquid','DEJÁ TU COMENTARIO','Quiero conocer tu opinión','COMENTAR','CONVERSACIÓN'],
    ['3d-subscribe','▶','3D Subscribe','Botón extruido con clic tridimensional.','3D / Button','SUSCRIBITE','Activá las notificaciones','SUBSCRIBE','YOUTUBE'],
    ['neon-bell','♧','Neon Bell','Campana 3D con vibración luminosa.','3D / Neon','ACTIVÁ LA CAMPANITA','No te pierdas ninguna novedad','NOTIFICAR','ALERTAS'],
    ['floating-link','↗','Floating Link','Enlace flotante con partículas y profundidad.','3D / Floating','VISITÁ MI PERFIL','Encontrá todos los enlaces','LINK EN BIO','DESCUBRIR'],
    ['cosmic-swipe','↑','Cosmic Swipe','Flecha ascendente con estela energética.','3D / FX','DESCUBRÍ MÁS','Deslizá para continuar','SWIPE UP','CONTINUAR'],
    ['glass-follow-card','◎','Glass Follow Card','Tarjeta de perfil social premium translúcida.','3D / Glass','SEGUIME PARA MÁS','Ideas, consejos y contenido nuevo','@tuusuario','CREADOR',5],
    ['magnetic-cta','✦','Magnetic CTA','Botón flotante con atracción magnética simulada.','3D / Premium','NO TE LO PIERDAS','Sumate a nuestra comunidad','UNIRME','DESTACADO']
  ];
  SOCIAL_CTA_SPECS.forEach(([id, icon, label, desc, category, title, subtitle, value, badge, defaultDur = 4]) => {
    CATALOG.push({ id, icon, label, desc, category, defaultX: .5, defaultY: .78, defaultDur, defaultScale: 1,
      socialCta: true, social3d: category.startsWith('3D /'), defaults: { title, subtitle, value, badge, theme: 'dark' } });
  });
  const CINEMATIC_SPECS = [
    ['particle-reveal','✦','Particle Reveal','El texto se construye mediante partículas luminosas.','Cinematic','EL FUTURO COMIENZA','Todo empieza con una idea','INNOVACIÓN','DISCOVER',5],
    ['energy-impact','⚡','Energy Impact','Impacto energético con ondas y explosión luminosa.','Energy','IMPACTÁ','Hacé que suceda','AHORA','POWER',3.5],
    ['holographic-hud','⌗','Holographic HUD','Interfaz futurista con escaneo y líneas digitales.','Technology','SISTEMA ACTIVADO','Análisis en progreso','ONLINE','SYSTEM',5],
    ['chrome-typography','◈','Chrome Typography','Tipografía metálica con reflejos animados.','Typography','NUNCA TE DETENGAS','El progreso no espera','EVOLUCIONÁ','PREMIUM'],
    ['electric-streak','ϟ','Electric Streak','Descarga eléctrica que recorre la composición.','Energy','ENERGÍA EN MOVIMIENTO','Una nueva forma de avanzar','POTENCIA','ELECTRIC'],
    ['portal-reveal','◉','Portal Reveal','Portal de luz que se abre y revela el contenido.','Cinematic','DESCUBRÍ LO NUEVO','Entrá en otra dimensión','EXPLORE','PORTAL',5],
    ['glitch-transmission','▧','Glitch Transmission','Interferencia digital y recuperación de imagen.','Digital','MENSAJE RECIBIDO','Conexión establecida','TRANSMISIÓN','SIGNAL',3.5],
    ['spotlight-reveal','◐','Spotlight Reveal','Haz cinematográfico que descubre el mensaje.','Cinematic','EL MOMENTO ES AHORA','Todo comienza acá','DESTACADO','FOCUS',5],
    ['shockwave','◎','Shockwave','Ondas expansivas y explosión de partículas.','Energy','ROMPÉ LOS LÍMITES','No hay vuelta atrás','BOOM','IMPACT',3.5],
    ['data-stream','▤','Data Stream','Flujo de datos y números en movimiento.','Technology','EL PODER DE LOS DATOS','Información en tiempo real','ANALIZANDO','DATA',5],
    ['golden-logo-reveal','✧','Golden Logo Reveal','Revelación dorada con partículas y destellos.','Premium','TU MARCA','Una identidad que deja huella','EXCLUSIVO','GOLD EDITION',5],
    ['cinematic-headline','▰','Cinematic Headline','Titular dramático con zoom y profundidad.','Typography','CAMBIÁ LAS REGLAS','El próximo nivel está en tus manos','NEXT LEVEL','CINEMATIC']
  ];
  CINEMATIC_SPECS.forEach(([id, icon, label, desc, category, title, subtitle, value, badge, defaultDur = 4]) => {
    CATALOG.push({ id, icon, label, desc, category, defaultX: .5, defaultY: .5, defaultDur, defaultScale: 1,
      cinematicFx: true, defaults: { title, subtitle, value, badge, theme: 'dark' } });
  });

  const byId = Object.fromEntries(CATALOG.map(c => [c.id, c]));
  // 'chrome-share' se quitó por feo: proyectos viejos que lo usaban se dibujan con 'send-someone'
  byId['chrome-share'] = byId['send-someone'];

  function createEffect(presetId, overrides = {}) {
    const p = byId[overrides.modelId || presetId] || CATALOG[0];
    const d = p.defaults || {};
    return {
      id: overrides.id || `fx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      preset: p.id,
      modelId: p.id,
      start: Number.isFinite(Number(overrides.start)) ? Number(overrides.start) : 0.4,
      duration: Number.isFinite(Number(overrides.duration)) ? Number(overrides.duration) : p.defaultDur,
      x: Number.isFinite(Number(overrides.x)) ? Number(overrides.x) : p.defaultX,
      y: Number.isFinite(Number(overrides.y)) ? Number(overrides.y) : p.defaultY,
      dx: Number(overrides.dx) || 0,
      dy: Number(overrides.dy) || 0,
      scale: Number.isFinite(Number(overrides.scale)) ? Number(overrides.scale) : (p.defaultScale || 1),
      theme: overrides.theme || d.theme || 'dark',
      title: overrides.title !== undefined ? overrides.title : (d.title || ''),
      subtitle: overrides.subtitle !== undefined ? overrides.subtitle : (d.subtitle || ''),
      value: withClientHandle(overrides.value !== undefined ? overrides.value : (d.value || '')),
      badge: overrides.badge !== undefined ? overrides.badge : (d.badge || ''),
      font: String(overrides.font || ''),
      auto: Boolean(overrides.auto)
    };
  }

  /** «@tuusuario» de los modelos → @ real del cliente abierto en la Fábrica. */
  function clientHandle() {
    const h = String(document.getElementById('handle')?.value || window.KSStrategy?.get?.()?.igHandle || '').trim();
    return h ? (h.startsWith('@') ? h : `@${h}`) : '';
  }
  function withClientHandle(v) {
    const h = clientHandle();
    return h && /@tuusuario/i.test(String(v)) ? String(v).replace(/@tuusuario/gi, h) : v;
  }

  /** Primera cifra de los «Datos comprobados» del cliente (o '' si no hay): los modelos de métricas solo muestran eso. */
  function verifiedFigure() {
    const facts = window.KSStrategy?.get?.()?.dossier?.verifiedFacts || [];
    for (const f of facts) {
      const m = String(f).match(/[+-]?\d[\d.,]*\s?%?/);
      if (m) return m[0].trim();
    }
    return '';
  }

  function paletteFor(theme, accent) {
    const isDark = theme === 'dark';
    return isDark
      ? {
          cardBg: 'rgba(15, 19, 30, 0.92)',
          cardSoft: 'rgba(255, 255, 255, 0.08)',
          border: 'rgba(255, 255, 255, 0.16)',
          ink: '#f8fafc',
          muted: '#94a3b8',
          shadow: 'rgba(0, 0, 0, 0.52)',
          good: '#22c55e',
          bad: '#ef4444',
          accent: accent || '#e8743b'
        }
      : {
          cardBg: '#fffdf8',
          cardSoft: '#f4eee4',
          border: 'rgba(31, 26, 22, 0.10)',
          ink: '#1f1a16',
          muted: '#6f6459',
          shadow: 'rgba(24, 18, 12, 0.22)',
          good: '#16a34a',
          bad: '#e5484d',
          accent: accent || '#e8743b'
        };
  }

  function drawCardBase(ctx, x, y, w, h, r, pal) {
    ctx.save();
    ctx.shadowColor = pal.shadow;
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = pal.cardBg;
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.restore();

    ctx.lineWidth = 1.5;
    ctx.strokeStyle = pal.border;
    roundRectPath(ctx, x, y, w, h, r);
    ctx.stroke();
  }

  function parseNumeric(valStr, fallback = 40000) {
    const clean = String(valStr || '').replace(/[^\d]/g, '');
    const n = Number(clean);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }

  function formatEs(n) {
    return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  /** Achica el texto a una idea completa que entre en el ancho (sin "…" ni palabras a medias). */
  function fitText(ctx, text, maxW) {
    const s = String(text || '');
    if (ctx.measureText(s).width <= maxW) return s;
    const C = window.ScriptClarity;
    const total = s.split(/\s+/).filter(Boolean).length;
    if (C) {
      for (let n = total - 1; n >= 2; n--) {
        const t = C.phrase(s, n, { hardMax: n, minWords: 2 });
        if (t && ctx.measureText(t).width <= maxW) return t;
      }
    }
    const ws = s.split(/\s+/).filter(Boolean);
    while (ws.length > 1 && ctx.measureText(ws.join(' ')).width > maxW) ws.pop();
    // Sin palabras colgadas al final ("…para", "…de")
    while (ws.length > 1 && /^(a|al|con|de|del|el|en|la|las|lo|los|para|por|que|se|su|sus|tu|tus|un|una|y|o|e|ni|sin|es)$/i.test(ws[ws.length - 1].replace(/[^\p{L}]/gu, ''))) ws.pop();
    return ws.join(' ').replace(/[\s,;:.-]+$/, '');
  }

  /* ---------- Renderizadores de cada preset (coordenadas centradas en 0,0; base 540px) ---------- */

  function renderCalendarFlip(ctx, fx, lp, dur, pal) {
    const w = 152, h = 176;
    const x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 22, pal);

    // Franja superior roja/acento
    ctx.fillStyle = pal.bad;
    roundRectPath(ctx, x, y, w, 46, [22, 22, 0, 0]);
    ctx.fill();

    // Anillas del calendario
    ctx.fillStyle = pal.cardBg;
    [-36, 36].forEach(rx => {
      roundRectPath(ctx, rx - 5, y - 8, 10, 20, 5);
      ctx.fill();
      ctx.strokeStyle = pal.border;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 16px ${TEXT_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(fx.badge || 'DÍA').toUpperCase().slice(0, 12), 0, y + 24);

    // Número animándose de 1 hasta target
    const target = clamp(parseNumeric(fx.value, 30), 2, 999);
    const p = easeOutCubic(clamp((lp - 0.15) / Math.max(0.8, dur * 0.55), 0, 1));
    const cur = Math.max(1, Math.round(1 + (target - 1) * p));

    // Efecto de hoja plegándose
    const flipPhase = ((lp * 3.2) % 1);
    const foldScale = p < 0.98 ? (0.88 + 0.12 * Math.abs(Math.cos(flipPhase * Math.PI))) : 1;

    ctx.save();
    ctx.translate(0, y + 102);
    ctx.scale(1, foldScale);
    ctx.fillStyle = pal.ink;
    ctx.font = `800 66px ${TEXT_FONT}`;
    ctx.fillText(String(cur), 0, 0);
    ctx.restore();

    ctx.fillStyle = pal.muted;
    ctx.font = `700 16px ${TEXT_FONT}`;
    ctx.fillText(fitText(ctx, String(fx.subtitle || 'días'), w - 24), 0, y + 150);

    return { w, h };
  }

  function renderGoalCard(ctx, fx, lp, dur, pal) {
    const w = 390, h = 216;
    const x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 24, pal);

    // Eyebrow
    ctx.fillStyle = pal.accent;
    ctx.font = `800 13px ${TEXT_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`📌 ${String(fx.title || 'LA REGLA').toUpperCase().slice(0, 26)}`, x + 24, y + 30);

    // Badge esquina inclinada
    ctx.save();
    ctx.translate(x + w - 70, y + 32);
    ctx.rotate(0.06);
    ctx.fillStyle = pal.cardSoft;
    roundRectPath(ctx, -56, -15, 112, 30, 10);
    ctx.fill();
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = pal.accent;
    ctx.font = `800 12px ${TEXT_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, fx.subtitle ? '1 sola meta' : '1 sola regla', 98), 0, 1);
    ctx.restore();

    // Número grande animado
    const target = parseNumeric(fx.value, 40000);
    const countP = easeOutCubic(clamp((lp - 0.15) / Math.max(0.9, dur * 0.45), 0, 1));
    const curVal = target * countP;

    ctx.fillStyle = pal.ink;
    ctx.font = `900 54px ${TEXT_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(formatEs(curVal), x + 24, y + 92);

    ctx.fillStyle = pal.muted;
    ctx.font = `700 17px ${TEXT_FONT}`;
    ctx.fillText(fitText(ctx, fx.subtitle || 'comentarios nuevos', w - 48), x + 24, y + 132);

    // Barra de progreso
    const barX = x + 24, barY = y + 166, barW = w - 82, barH = 14;
    ctx.fillStyle = pal.cardSoft;
    roundRectPath(ctx, barX, barY, barW, barH, 7);
    ctx.fill();

    const barP = easeOutCubic(clamp((lp - 0.2) / Math.max(0.9, dur * 0.52), 0, 1));
    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0, pal.accent);
    grad.addColorStop(1, pal.good);
    ctx.fillStyle = grad;
    roundRectPath(ctx, barX, barY, Math.max(14, barW * barP), barH, 7);
    ctx.fill();

    // Bandera meta
    ctx.font = `20px ${EMOJI_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('🚩', barX + barW + 20, barY + 7);

    // Sello CUMPLIDA cayendo en el último tramo
    const stampStart = Math.min(dur * 0.56, 1.85);
    if (lp >= stampStart) {
      const sp = clamp((lp - stampStart) / 0.25, 0, 1);
      const sc = 2.1 - 1.1 * easeOutBack(sp);
      ctx.save();
      ctx.translate(x + w - 92, y + 92);
      ctx.rotate(-0.14);
      ctx.scale(sc, sc);
      ctx.globalAlpha *= clamp(sp * 3, 0, 1);
      ctx.fillStyle = 'rgba(22, 163, 74, 0.14)';
      roundRectPath(ctx, -64, -22, 128, 44, 10);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = pal.good;
      ctx.stroke();
      ctx.fillStyle = pal.good;
      ctx.font = `900 18px ${TEXT_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(fx.badge || 'CUMPLIDA').toUpperCase().slice(0, 12), 0, 1);
      ctx.restore();
    }

    return { w, h };
  }

  function renderTerminalWindow(ctx, fx, lp, dur, pal) {
    const w = 404, h = 210;
    const x = -w / 2, y = -h / 2;

    // Siempre estilo terminal oscuro elegante
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#14161e';
    roundRectPath(ctx, x, y, w, h, 20);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(ctx, x, y, w, h, 20);
    ctx.stroke();

    // Header macOS
    ctx.fillStyle = '#1d202b';
    roundRectPath(ctx, x, y, w, 38, [20, 20, 0, 0]);
    ctx.fill();

    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, idx) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x + 22 + idx * 18, y + 19, 5.5, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `700 13px ${MONO_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, fx.title || 'Agente IA', 170), x + 76, y + 19);

    // Badge modo agente ON
    if (fx.badge) {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
      roundRectPath(ctx, x + w - 134, y + 8, 120, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.font = `700 10.5px ${MONO_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, `● ${fx.badge}`, 110), x + w - 74, y + 19);
    }

    // Líneas escritas progresivamente
    const lines = [
      { prefix: '✓ ', color: '#4ade80', text: fx.subtitle || 'conectado y analizando…' },
      { prefix: '✓ ', color: '#4ade80', text: fx.value || 'meta: resultados reales' },
      { prefix: '▸ ', color: pal.accent, text: 'ejecutando automatización…' }
    ];
    const lineStep = Math.max(0.45, (dur * 0.6) / lines.length);
    ctx.textAlign = 'left';
    lines.forEach((ln, i) => {
      const p = clamp((lp - 0.25 - i * lineStep) / 0.55, 0, 1);
      if (p <= 0) return;
      const full = `${ln.prefix}${ln.text}`;
      const chars = Math.max(1, Math.floor(full.length * p));
      const shown = full.slice(0, chars);
      const ly = y + 72 + i * 40;

      ctx.font = `600 15px ${MONO_FONT}`;
      ctx.fillStyle = ln.color;
      ctx.fillText(shown.slice(0, 2), x + 22, ly);
      ctx.fillStyle = i === 2 ? '#ffffff' : '#cbd5e1';
      ctx.fillText(fitText(ctx, shown.slice(2), w - 64), x + 42, ly);

      // Cursor parpadeante al final de la línea activa
      if (p < 1 || i === lines.length - 1) {
        const blink = Math.floor(lp * 4) % 2 === 0;
        if (blink && (i === lines.length - 1 || p < 1)) {
          const tw = ctx.measureText(fitText(ctx, shown.slice(2), w - 64)).width;
          ctx.fillStyle = pal.accent;
          ctx.fillRect(x + 44 + tw, ly - 9, 9, 18);
        }
      }
    });

    return { w, h };
  }

  function renderNotifBurst(ctx, fx, lp, dur, pal) {
    const w = 386, h = 232;
    const x = -w / 2, y = -h / 2;

    const items = [
      { icon: '💬', title: fx.title || 'Nuevo comentario', sub: fx.subtitle || 'quiero info', badge: '+39', color: pal.accent },
      { icon: '📩', title: 'Mensaje directo', sub: '¿Cómo funciona? 🙌', badge: '+189', color: '#3b82f6' },
      { icon: '👤', title: 'Nuevo seguidor', sub: '+38 personas más', badge: fx.value || '+267', color: pal.good }
    ];

    items.forEach((it, idx) => {
      const enter = clamp((lp - idx * 0.32) / 0.38, 0, 1);
      if (enter <= 0) return;
      const e = easeOutBack(enter);
      const rowW = w - 40, rowH = 62;
      const rx = -rowW / 2;
      const ry = y + 12 + idx * 74 + (1 - e) * 26;

      ctx.save();
      ctx.globalAlpha *= clamp(enter * 2, 0, 1);
      drawCardBase(ctx, rx, ry, rowW, rowH, 16, pal);

      // Icono circular
      ctx.fillStyle = it.color;
      ctx.beginPath();
      ctx.arc(rx + 30, ry + rowH / 2, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `17px ${EMOJI_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(it.icon, rx + 30, ry + rowH / 2 + 1);

      ctx.textAlign = 'left';
      ctx.fillStyle = pal.ink;
      ctx.font = `800 15px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, it.title, rowW - 140), rx + 58, ry + 22);

      ctx.fillStyle = pal.muted;
      ctx.font = `600 13px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, it.sub, rowW - 140), rx + 58, ry + 42);

      // Pill contador lateral
      const pillPop = easeOutBack(clamp((lp - 0.25 - idx * 0.35) / 0.35, 0, 1));
      ctx.save();
      ctx.translate(rx + rowW - 36, ry + rowH / 2);
      ctx.scale(pillPop, pillPop);
      ctx.fillStyle = it.color;
      roundRectPath(ctx, -28, -14, 56, 28, 14);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 13px ${TEXT_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(it.badge).slice(0, 7), 0, 1);
      ctx.restore();

      ctx.restore();
    });

    return { w, h };
  }

  function renderStatsChart(ctx, fx, lp, dur, pal) {
    const w = 396, h = 236;
    const x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 24, pal);

    // Header
    ctx.fillStyle = pal.muted;
    ctx.font = `700 13px ${TEXT_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`📊 ${fitText(ctx, fx.title || 'Estadísticas · 30 días', w - 120)}`, x + 22, y + 26);

    // Badge META
    if (fx.badge) {
      const bp = easeOutBack(clamp((lp - Math.min(dur * 0.45, 1.4)) / 0.32, 0, 1));
      if (bp > 0.01) {
        ctx.save();
        ctx.translate(x + w - 58, y + 26);
        ctx.scale(bp, bp);
        ctx.fillStyle = pal.good;
        roundRectPath(ctx, -38, -12, 76, 24, 12);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 11.5px ${TEXT_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(fitText(ctx, fx.badge, 68), 0, 1);
        ctx.restore();
      }
    }

    // Número principal animado
    const target = parseNumeric(fx.value, 4000000);
    const numP = easeOutCubic(clamp((lp - 0.1) / Math.max(0.9, dur * 0.5), 0, 1));
    ctx.fillStyle = pal.ink;
    ctx.font = `900 44px ${TEXT_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(formatEs(target * numP), x + 22, y + 72);

    ctx.fillStyle = pal.muted;
    ctx.font = `700 14px ${TEXT_FONT}`;
    ctx.fillText(fitText(ctx, fx.subtitle || 'vistas totales', w - 44), x + 22, y + 104);

    // Curva de crecimiento
    const gx = x + 22, gy = y + 206, gw = w - 44, gh = 78;
    const pts = [
      [0, 0.92], [0.18, 0.85], [0.35, 0.72], [0.52, 0.56],
      [0.70, 0.34], [0.86, 0.16], [1.0, 0.04]
    ];
    const chartP = easeOutCubic(clamp((lp - 0.2) / Math.max(0.8, dur * 0.55), 0, 1));
    const maxIdx = Math.max(1, Math.floor(chartP * (pts.length - 1)));
    const frac = chartP * (pts.length - 1) - maxIdx;

    const drawn = pts.slice(0, maxIdx + 1).map(([px, py]) => [gx + px * gw, gy - (1 - py) * gh]);
    if (maxIdx < pts.length - 1) {
      const [x1, y1] = pts[maxIdx];
      const [x2, y2] = pts[maxIdx + 1];
      drawn.push([gx + (x1 + (x2 - x1) * frac) * gw, gy - (1 - (y1 + (y2 - y1) * frac)) * gh]);
    }

    if (drawn.length >= 2) {
      // Relleno suave
      const areaGrad = ctx.createLinearGradient(0, gy - gh, 0, gy);
      areaGrad.addColorStop(0, `${pal.accent}44`);
      areaGrad.addColorStop(1, `${pal.accent}00`);
      ctx.beginPath();
      ctx.moveTo(drawn[0][0], gy);
      drawn.forEach(([px, py]) => ctx.lineTo(px, py));
      ctx.lineTo(drawn[drawn.length - 1][0], gy);
      ctx.closePath();
      ctx.fillStyle = areaGrad;
      ctx.fill();

      // Línea
      ctx.beginPath();
      drawn.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Punto final brillante
      const last = drawn[drawn.length - 1];
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(last[0], last[1], 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(last[0], last[1], 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    return { w, h };
  }

  function renderCommentDm(ctx, fx, lp, dur, pal) {
    const w = 392, h = 248;
    const x = -w / 2, y = -h / 2;

    // 1. Card comentario superior
    drawCardBase(ctx, x, y, w, 78, 18, pal);
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(x + 34, y + 39, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 16px ${TEXT_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(fx.title || 'C').replace(/^@/, '')[0]?.toUpperCase() || 'C', x + 34, y + 40);

    ctx.textAlign = 'left';
    ctx.fillStyle = pal.muted;
    ctx.font = `700 12px ${TEXT_FONT}`;
    ctx.fillText(`${fitText(ctx, fx.title || '@cliente', 180)} comentó:`, x + 64, y + 24);

    ctx.fillStyle = pal.ink;
    ctx.font = `900 22px ${TEXT_FONT}`;
    ctx.fillText(fitText(ctx, String(fx.value || 'QUIERO').toUpperCase(), w - 130), x + 64, y + 52);

    // Conector "="
    const eqP = easeOutBack(clamp((lp - 0.35) / 0.3, 0, 1));
    ctx.save();
    ctx.translate(0, y + 96);
    ctx.scale(eqP, eqP);
    ctx.fillStyle = pal.accent;
    roundRectPath(ctx, -18, -14, 36, 28, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 18px ${TEXT_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('=', 0, 1);
    ctx.restore();

    // 2. Card DM inferior
    const dmP = clamp((lp - 0.55) / 0.38, 0, 1);
    if (dmP > 0) {
      ctx.save();
      ctx.globalAlpha *= clamp(dmP * 2, 0, 1);
      const dmY = y + 116 + (1 - easeOutCubic(dmP)) * 18;
      drawCardBase(ctx, x, dmY, w, 126, 20, pal);

      // Pill potencial cliente
      if (fx.badge) {
        ctx.fillStyle = pal.good;
        roundRectPath(ctx, x + w - 134, dmY + 12, 118, 22, 11);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 11px ${TEXT_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(fitText(ctx, `✨ ${fx.badge}`, 108), x + w - 75, dmY + 23);
      }

      ctx.fillStyle = pal.muted;
      ctx.font = `700 12px ${TEXT_FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('Mensaje directo · automático', x + 18, dmY + 23);

      // Burbuja 1 (saliente)
      const b1 = easeOutBack(clamp((lp - 0.75) / 0.3, 0, 1));
      if (b1 > 0.01) {
        ctx.save();
        ctx.globalAlpha *= b1;
        ctx.fillStyle = pal.accent;
        roundRectPath(ctx, x + 76, dmY + 46, w - 94, 32, 14);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 13.5px ${TEXT_FONT}`;
        ctx.fillText(fitText(ctx, fx.subtitle || '¡Hola! Te paso la guía 👇', w - 116), x + 90, dmY + 62);
        ctx.restore();
      }

      // Burbuja 2 (entrante)
      const b2 = easeOutBack(clamp((lp - 1.25) / 0.3, 0, 1));
      if (b2 > 0.01) {
        ctx.save();
        ctx.globalAlpha *= b2;
        ctx.fillStyle = pal.cardSoft;
        roundRectPath(ctx, x + 18, dmY + 86, w - 124, 30, 14);
        ctx.fill();
        ctx.fillStyle = pal.ink;
        ctx.font = `700 13px ${TEXT_FONT}`;
        ctx.fillText('¡Gracias! ¿Cómo empiezo?', x + 32, dmY + 101);
        ctx.restore();
      }
      ctx.restore();
    }

    return { w, h };
  }

  function renderApprovalModal(ctx, fx, lp, dur, pal) {
    const w = 380, h = 172;
    const x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 22, pal);

    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(x + 28, y + 30, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = pal.muted;
    ctx.font = `700 13px ${TEXT_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Asistente · ahora', x + 44, y + 30);

    ctx.fillStyle = pal.ink;
    ctx.font = `900 24px ${TEXT_FONT}`;
    ctx.fillText(fitText(ctx, fx.title || '¿Publico este reel?', w - 44), x + 22, y + 66);

    ctx.fillStyle = pal.muted;
    ctx.font = `600 13.5px ${TEXT_FONT}`;
    ctx.fillText(fitText(ctx, fx.subtitle || 'reel-listo.mp4 · 0:30', w - 44), x + 22, y + 96);

    // Botones
    const clickTime = Math.min(dur * 0.45, 1.3);
    const clicked = lp >= clickTime;

    // Botón Cambiar
    ctx.fillStyle = pal.cardSoft;
    roundRectPath(ctx, x + 148, y + 120, 96, 36, 12);
    ctx.fill();
    ctx.fillStyle = pal.muted;
    ctx.font = `700 14px ${TEXT_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('Cambiar', x + 196, y + 138);

    // Botón Aprobar / Publicado
    const btnScale = clicked && lp < clickTime + 0.18 ? 0.92 : 1;
    ctx.save();
    ctx.translate(x + 308, y + 138);
    ctx.scale(btnScale, btnScale);
    ctx.fillStyle = clicked ? pal.good : pal.accent;
    roundRectPath(ctx, -56, -18, 112, 36, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 14px ${TEXT_FONT}`;
    ctx.fillText(fitText(ctx, clicked ? (fx.badge || 'Publicado ✓') : (fx.value || 'Aprobar'), 100), 0, 1);
    ctx.restore();

    // Cursor animándose hacia el botón
    const cP = easeOutCubic(clamp(lp / Math.max(0.5, clickTime - 0.1), 0, 1));
    const cx = x + 60 + (248 * cP);
    const cy = y + 165 - (25 * cP);
    if (lp < clickTime + 0.7) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(clicked && lp < clickTime + 0.18 ? 0.85 : 1, clicked && lp < clickTime + 0.18 ? 0.85 : 1);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 22);
      ctx.lineTo(6, 16);
      ctx.lineTo(11, 24);
      ctx.lineTo(15, 22);
      ctx.lineTo(10, 14);
      ctx.lineTo(18, 14);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
      ctx.restore();
    }

    // Mini confeti tras el click
    if (clicked) {
      const cp = clamp((lp - clickTime) / 0.9, 0, 1);
      if (cp < 1) {
        const cols = [pal.good, pal.accent, '#facc15', '#38bdf8'];
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2;
          const dist = 16 + cp * 58;
          ctx.save();
          ctx.globalAlpha *= (1 - cp);
          ctx.fillStyle = cols[i % cols.length];
          ctx.translate(x + 308 + Math.cos(ang) * dist, y + 138 + Math.sin(ang) * dist * 0.7);
          ctx.rotate(cp * 4 + i);
          ctx.fillRect(-3.5, -2.5, 7, 5);
          ctx.restore();
        }
      }
    }

    return { w, h };
  }

  function renderTimelineCard(ctx, fx, lp, dur, pal) {
    const w = 408, h = 196;
    const x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 22, pal);

    // Header macOS
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, idx) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x + 22 + idx * 15, y + 22, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = pal.ink;
    ctx.font = `800 13.5px ${MONO_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, fx.title || 'reel-pro.mp4', 180), x + 74, y + 22);

    ctx.fillStyle = pal.good;
    ctx.font = `800 12px ${TEXT_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(`✓ ${fitText(ctx, fx.value || 'Listo', 80)}`, x + w - 20, y + 22);

    const tracks = [
      { lbl: 'voz', kind: 'wave', color: pal.accent },
      { lbl: 'escenas', kind: 'blocks', color: '#3b82f6' },
      { lbl: 'subs', kind: 'pills', color: '#a855f7' },
      { lbl: 'sfx', kind: 'dots', color: pal.good }
    ];
    const tx0 = x + 84, tw = w - 106;
    tracks.forEach((tr, idx) => {
      const ty = y + 54 + idx * 32;
      ctx.fillStyle = pal.muted;
      ctx.font = `700 11.5px ${MONO_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(tr.lbl, x + 72, ty + 10);

      ctx.fillStyle = pal.cardSoft;
      roundRectPath(ctx, tx0, ty, tw, 20, 6);
      ctx.fill();

      if (tr.kind === 'wave') {
        ctx.fillStyle = tr.color;
        for (let b = 0; b < 28; b++) {
          const bh = 4 + Math.abs(Math.sin(b * 0.9 + lp * 4)) * 12;
          ctx.fillRect(tx0 + 8 + b * ((tw - 16) / 28), ty + 10 - bh / 2, 4, bh);
        }
      } else if (tr.kind === 'blocks') {
        const cols = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#0ea5e9'];
        for (let b = 0; b < 5; b++) {
          ctx.fillStyle = cols[b % cols.length];
          roundRectPath(ctx, tx0 + 6 + b * ((tw - 12) / 5), ty + 3, (tw - 22) / 5, 14, 4);
          ctx.fill();
        }
      } else if (tr.kind === 'pills') {
        ctx.fillStyle = tr.color;
        for (let b = 0; b < 4; b++) {
          roundRectPath(ctx, tx0 + 10 + b * ((tw - 20) / 4), ty + 5, (tw - 40) / 4, 10, 4);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = tr.color;
        [0.12, 0.42, 0.78].forEach(p => {
          ctx.beginPath();
          ctx.arc(tx0 + tw * p, ty + 10, 4.5, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    });

    // Playhead barriendo la línea de tiempo
    const phP = (lp / Math.max(1.2, dur)) % 1;
    const phX = tx0 + tw * phP;
    ctx.strokeStyle = pal.bad;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(phX, y + 46);
    ctx.lineTo(phX, y + h - 14);
    ctx.stroke();

    return { w, h };
  }

  function renderMagnifierScan(ctx, fx, lp, dur, pal) {
    const w = 180, h = 180;
    const scanX = Math.sin(lp * 2.4) * 34;
    const scanY = Math.cos(lp * 1.9) * 18;

    ctx.save();
    ctx.translate(scanX, scanY);

    // Anillo pulsante de foco
    const pulse = 1 + Math.sin(lp * 6) * 0.08;
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 3;
    ctx.globalAlpha *= 0.45;
    ctx.beginPath();
    ctx.arc(0, 0, 56 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Mango de la lupa
    ctx.save();
    ctx.rotate(Math.PI * 0.25);
    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, 38, -8, 48, 16, 8);
    ctx.fill();
    ctx.restore();

    // Lente
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // Brillo cristal
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 32, -Math.PI * 0.8, -Math.PI * 0.45);
    ctx.stroke();

    // Dato dentro de la lupa
    ctx.fillStyle = pal.good;
    ctx.font = `900 22px ${TEXT_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, fx.value || '+54', 70), 0, 2);

    // Etiqueta superior
    if (fx.badge) {
      ctx.fillStyle = pal.accent;
      roundRectPath(ctx, -38, -66, 76, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 11px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, fx.badge, 66), 0, -55);
    }

    ctx.restore();
    return { w, h };
  }

  function renderCtaTypewriter(ctx, fx, lp, dur, pal) {
    const w = 382, h = 154;
    const x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 26, pal);

    ctx.fillStyle = pal.ink;
    ctx.font = `800 22px ${TEXT_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, fx.title || 'Comentá', w - 40), 0, y + 32);

    // Botón 3D con escritura letra a letra
    const kw = String(fx.value || 'AUTOMATIZAR').toUpperCase();
    const chars = clamp(Math.floor((lp - 0.2) / 0.085), 1, kw.length);
    const cursor = chars < kw.length || (Math.floor(lp * 4) % 2 === 0) ? '|' : '';
    const btnW = Math.min(w - 40, Math.max(190, kw.length * 20 + 60));
    const btnH = 54;

    ctx.fillStyle = '#b45309';
    roundRectPath(ctx, -btnW / 2, y + 58, btnW, btnH + 5, 27);
    ctx.fill();

    ctx.fillStyle = pal.accent;
    roundRectPath(ctx, -btnW / 2, y + 54, btnW, btnH, 27);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 24px ${TEXT_FONT}`;
    ctx.fillText(`"${kw.slice(0, chars)}${cursor}"`, 0, y + 81);

    if (fx.subtitle) {
      ctx.fillStyle = pal.muted;
      ctx.font = `700 14px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, fx.subtitle, w - 36), 0, y + 132);
    }

    return { w, h };
  }

  function renderScriptRewrite(ctx, fx, lp, dur, pal) {
    const w = 394, h = 214;
    const x = -w / 2, y = -h / 2;
    drawCardBase(ctx, x, y, w, h, 22, pal);

    // Header
    ctx.fillStyle = pal.muted;
    ctx.font = `700 13px ${MONO_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`📄 ${fitText(ctx, fx.title || 'guion.md', 180)}`, x + 20, y + 24);

    if (fx.badge) {
      ctx.fillStyle = pal.accent;
      ctx.font = `800 11.5px ${TEXT_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(`✦ ${fitText(ctx, fx.badge, 130)}`, x + w - 20, y + 24);
    }

    // Líneas viejas tachadas en rojo
    const oldLines = ['1. El secreto para crecer hoy…', '2. Tips básicos que todos dicen'];
    const strikeP = easeOutCubic(clamp((lp - 0.25) / 0.5, 0, 1));
    ctx.textAlign = 'left';
    oldLines.forEach((ln, i) => {
      const ly = y + 60 + i * 28;
      ctx.fillStyle = strikeP > 0.2 ? pal.muted : pal.ink;
      ctx.font = `600 14px ${TEXT_FONT}`;
      ctx.fillText(ln, x + 22, ly);

      if (strikeP > 0) {
        const lw = ctx.measureText(ln).width * strikeP;
        ctx.strokeStyle = pal.bad;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x + 20, ly);
        ctx.lineTo(x + 22 + lw, ly);
        ctx.stroke();
      }
    });

    // Caja ganadora abajo
    const boxP = easeOutBack(clamp((lp - 0.65) / 0.4, 0, 1));
    if (boxP > 0.01) {
      ctx.save();
      ctx.globalAlpha *= clamp(boxP * 2, 0, 1);
      ctx.fillStyle = pal.cardSoft;
      roundRectPath(ctx, x + 18, y + 114, w - 36, 80, 14);
      ctx.fill();
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2;
      ctx.stroke();

      const text = String(fx.value || 'Esto casi nadie te lo cuenta:');
      const chars = clamp(Math.floor((lp - 0.8) / 0.045), 1, text.length);
      ctx.fillStyle = pal.ink;
      ctx.font = `800 18px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, text.slice(0, chars), w - 64), x + 32, y + 148);
      ctx.fillStyle = pal.accent;
      ctx.font = `700 12px ${TEXT_FONT}`;
      ctx.fillText('⚡ Gancho directo al problema', x + 32, y + 176);
      ctx.restore();
    }

    return { w, h };
  }

  function renderAmbientParticles(ctx, fx, lp, dur, pal, W, H) {
    const count = clamp(parseNumeric(fx.value, 16), 6, 28);
    const rnd = mulberry32(hashStr(fx.id || 'particles'));
    const colors = [pal.accent, '#f59e0b', '#38bdf8', '#ec4899', '#22c55e'];
    for (let i = 0; i < count; i++) {
      const bx = rnd() * W;
      const by = rnd() * H;
      const r = 3 + rnd() * 5;
      const sp = 0.6 + rnd() * 1.1;
      const px = (bx + Math.sin(lp * sp + i * 1.7) * 26 + W) % W;
      const py = (by - lp * (18 + rnd() * 22) + H * 3) % H;
      ctx.save();
      ctx.globalAlpha *= 0.25 + 0.25 * Math.sin(lp * 2.5 + i);
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    return { w: 120, h: 120, fullFrame: true };
  }

  function renderEmoji3d(ctx, fx, lp, dur, pal, orbit = false) {
    const w = orbit ? 300 : 210, h = orbit ? 260 : 220;
    const emoji = String(fx.value || (orbit ? '🚀' : '🤩')).slice(0, 2);
    const p = easeOutBack(clamp(lp / 0.55, 0, 1));
    const bob = Math.sin(lp * 4.2) * 7;
    if (orbit) {
      ctx.save();
      ctx.strokeStyle = `${pal.accent}88`;
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 9]);
      ctx.beginPath(); ctx.ellipse(0, bob, 128, 52, -0.15, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 3; i++) {
        const a = lp * (1.8 + i * 0.3) + i * 2.1;
        ctx.fillStyle = [pal.accent, '#38bdf8', '#f472b6'][i];
        ctx.beginPath(); ctx.arc(Math.cos(a) * 128, bob + Math.sin(a) * 52, 7 + i * 2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    ctx.save();
    ctx.translate(0, bob);
    ctx.scale(p, p);
    ctx.shadowColor = `${pal.accent}99`; ctx.shadowBlur = 28; ctx.shadowOffsetY = 14;
    const g = ctx.createRadialGradient(-28, -34, 8, 5, 5, 84);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, '#fff4b8'); g.addColorStop(0.55, pal.accent); g.addColorStop(1, '#6d28d9');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 78, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.font = `${orbit ? 94 : 88}px ${EMOJI_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(emoji, 0, 4);
    ctx.restore();
    return { w, h };
  }

  function renderGlassMetric(ctx, fx, lp, dur, pal) {
    const w = 420, h = 210, x = -w / 2, y = -h / 2;
    ctx.save();
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, 'rgba(255,255,255,.24)'); g.addColorStop(1, 'rgba(125,90,255,.18)');
    ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 12;
    ctx.fillStyle = g; roundRectPath(ctx, x, y, w, h, 28); ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `800 15px ${TEXT_FONT}`; ctx.textAlign = 'left'; ctx.fillText(String(fx.title || 'EL DATO CLAVE').slice(0, 26), x + 24, y + 32);
    ctx.fillStyle = pal.accent; ctx.font = `900 58px ${TEXT_FONT}`; ctx.fillText(String(fx.value || '+68%').slice(0, 12), x + 22, y + 104);
    ctx.fillStyle = 'rgba(255,255,255,.78)'; ctx.font = `600 14px ${TEXT_FONT}`; ctx.fillText(fitText(ctx, fx.subtitle || 'Una señal importante', w - 48), x + 24, y + 142);
    const prog = easeOutCubic(clamp(lp / Math.max(.8, dur * .55), 0, 1));
    ctx.fillStyle = 'rgba(255,255,255,.18)'; roundRectPath(ctx, x + 24, y + 171, w - 48, 9, 5); ctx.fill();
    ctx.fillStyle = pal.accent; roundRectPath(ctx, x + 24, y + 171, (w - 48) * prog, 9, 5); ctx.fill();
    ctx.restore();
    return { w, h };
  }

  function renderChatStack(ctx, fx, lp, dur, pal) {
    const w = 420, h = 230, x = -w / 2, y = -h / 2;
    const rows = [
      ['👤', fx.title || '¿Cómo funciona?', pal.accent],
      ['💬', fx.subtitle || 'Te lo explico rápido', '#38bdf8'],
      ['✅', fx.value || 'QUIERO INFO', '#22c55e']
    ];
    rows.forEach((r, i) => {
      const e = easeOutBack(clamp((lp - i * .28) / .4, 0, 1));
      ctx.save(); ctx.globalAlpha *= clamp((lp - i * .2) / .3, 0, 1); ctx.translate((1 - e) * 90, y + 22 + i * 68);
      ctx.fillStyle = 'rgba(15,23,42,.92)'; ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 8; roundRectPath(ctx, x + 28, 0, w - 56, 52, 18); ctx.fill(); ctx.shadowColor = 'transparent';
      ctx.fillStyle = r[2]; ctx.beginPath(); ctx.arc(x + 58, 26, 17, 0, Math.PI * 2); ctx.fill(); ctx.font = `17px ${EMOJI_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(r[0], x + 58, 27);
      ctx.fillStyle = '#fff'; ctx.font = `700 15px ${TEXT_FONT}`; ctx.textAlign = 'left'; ctx.fillText(fitText(ctx, String(r[1]), w - 125), x + 86, 30); ctx.restore();
    });
    return { w, h };
  }

  /* ---------- Motor 3D Canvas 2D para Motion Studio (39 modelos) ---------- */

  function parseColor(col, fallback = [232, 116, 59]) {
    if (typeof col !== 'string') return fallback;
    const s = col.trim();
    if (s.startsWith('#')) {
      const h = s.slice(1);
      if (h.length === 3) {
        return [parseInt(h[0] + h[0], 16) || 0, parseInt(h[1] + h[1], 16) || 0, parseInt(h[2] + h[2], 16) || 0];
      }
      if (h.length >= 6) {
        return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
      }
    }
    const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (m) return [clamp(Math.round(+m[1]), 0, 255), clamp(Math.round(+m[2]), 0, 255), clamp(Math.round(+m[3]), 0, 255)];
    return fallback;
  }

  function rgba(col, alpha = 1) {
    const [r, g, b] = parseColor(col);
    return `rgba(${r},${g},${b},${clamp(Number(alpha) || 0, 0, 1).toFixed(3)})`;
  }

  function shadeColor(col, factor = 1) {
    const [r, g, b] = parseColor(col);
    const f = Math.max(0, Number(factor) || 0);
    return `rgb(${clamp(Math.round(r * f), 0, 255)},${clamp(Math.round(g * f), 0, 255)},${clamp(Math.round(b * f), 0, 255)})`;
  }

  function metallicGrad(ctx, x0, y0, x1, y1, stops, shift = 0) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    const n = stops.length;
    for (let i = 0; i < n; i++) {
      const pos = clamp(stops[i][0] + shift, 0, 1);
      g.addColorStop(pos, stops[i][1]);
    }
    return g;
  }

  function draw3DCard(ctx, x, y, w, h, r, opts = {}) {
    const depth = opts.depth ?? 9;
    const style = opts.style || 'obsidian';
    const accent = opts.accent || '#e8743b';
    const sweepP = opts.sweepP ?? -1;
    const tiltY = opts.tiltY ?? 1;

    ctx.save();
    // Sombra ambiental 3D elevada
    ctx.shadowColor = opts.shadowColor || 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = opts.shadowBlur ?? 28;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = depth + 10;
    ctx.fillStyle = style === 'glass' ? 'rgba(18, 24, 42, 0.55)' : 'rgba(6, 9, 18, 0.92)';
    roundRectPath(ctx, x, y + depth * tiltY, w, h, r);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // Extrusión 3D Z-layers (pared lateral)
    const layers = Math.max(2, Math.min(10, Math.round(depth)));
    for (let i = layers; i >= 1; i--) {
      const ratio = i / layers;
      const dy = i * (depth / layers) * tiltY;
      if (style === 'glass') {
        ctx.fillStyle = `rgba(148, 197, 255, ${(0.08 + (1 - ratio) * 0.12).toFixed(3)})`;
      } else if (style === 'chrome') {
        ctx.fillStyle = shadeColor('#64748b', 0.35 + (1 - ratio) * 0.45);
      } else if (style === 'gold') {
        ctx.fillStyle = shadeColor('#b45309', 0.45 + (1 - ratio) * 0.45);
      } else if (style === 'cream') {
        ctx.fillStyle = shadeColor('#d6cbbd', 0.65 + (1 - ratio) * 0.28);
      } else {
        ctx.fillStyle = shadeColor(opts.wallColor || accent, 0.22 + (1 - ratio) * 0.22);
      }
      roundRectPath(ctx, x, y + dy, w, h, r);
      ctx.fill();
    }

    // Cara frontal principal
    let fill;
    if (style === 'glass') {
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, 'rgba(255,255,255,0.22)');
      g.addColorStop(0.45, 'rgba(148,163,184,0.10)');
      g.addColorStop(1, rgba(accent, 0.20));
      fill = g;
    } else if (style === 'chrome') {
      fill = metallicGrad(ctx, x, y, x + w, y + h, [
        [0, '#f8fafc'], [0.22, '#94a3b8'], [0.48, '#e2e8f0'], [0.74, '#475569'], [1, '#cbd5e1']
      ]);
    } else if (style === 'gold') {
      fill = metallicGrad(ctx, x, y, x + w, y + h, [
        [0, '#fef08a'], [0.3, '#f59e0b'], [0.6, '#fde047'], [1, '#92400e']
      ]);
    } else if (style === 'cream') {
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, '#fffdf9');
      g.addColorStop(1, '#f3ece0');
      fill = g;
    } else if (style === 'neon') {
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, 'rgba(12, 16, 30, 0.96)');
      g.addColorStop(1, 'rgba(24, 18, 46, 0.96)');
      fill = g;
    } else {
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, '#1e2538');
      g.addColorStop(0.55, '#121726');
      g.addColorStop(1, '#0b0f1a');
      fill = g;
    }
    ctx.fillStyle = fill;
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fill();

    // Specular sweep diagonal recortado dentro de la tarjeta
    if (sweepP >= 0 && sweepP <= 1.2) {
      ctx.save();
      roundRectPath(ctx, x, y, w, h, r);
      ctx.clip();
      const sx = x - w * 0.35 + sweepP * (w * 1.7);
      const sg = ctx.createLinearGradient(sx - 50, y, sx + 50, y + h);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, style === 'glass' ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.16)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    }

    // Bisel superior brillante + borde
    ctx.lineWidth = opts.borderWidth ?? 1.6;
    ctx.strokeStyle = opts.borderColor || (style === 'glass' ? 'rgba(255,255,255,0.45)' : rgba(accent, 0.65));
    roundRectPath(ctx, x, y, w, h, r);
    ctx.stroke();

    ctx.save();
    roundRectPath(ctx, x + 1, y + 1, w - 2, h - 2, Math.max(2, r - 1));
    ctx.clip();
    const topHi = ctx.createLinearGradient(x, y, x, y + 26);
    topHi.addColorStop(0, 'rgba(255,255,255,0.28)');
    topHi.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = topHi;
    ctx.fillRect(x, y, w, 26);
    ctx.restore();

    ctx.restore();
  }

  function draw3DButton(ctx, x, y, w, h, r, opts = {}) {
    const depth = opts.depth ?? 7;
    const pressed = clamp(Number(opts.pressed) || 0, 0, 1);
    const color = opts.color || '#e8743b';
    const color2 = opts.color2 || shadeColor(color, 0.78);
    const sinkY = pressed * depth * 0.72;
    const remDepth = Math.max(1.5, depth * (1 - pressed * 0.72));

    ctx.save();
    // Glow inferior opcional
    if (opts.glow) {
      ctx.shadowColor = rgba(color, 0.55);
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = remDepth + 2;
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = remDepth + 4;
    }
    ctx.fillStyle = shadeColor(color, 0.42);
    roundRectPath(ctx, x, y + sinkY + remDepth, w, h, r);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // Pared extruida del botón
    for (let i = Math.ceil(remDepth); i >= 1; i--) {
      ctx.fillStyle = shadeColor(color, 0.45 + (1 - i / Math.max(1, remDepth)) * 0.25);
      roundRectPath(ctx, x, y + sinkY + i, w, h, r);
      ctx.fill();
    }

    // Cara superior con degradado 3D
    const bg = ctx.createLinearGradient(x, y + sinkY, x, y + sinkY + h);
    bg.addColorStop(0, shadeColor(color, 1.18));
    bg.addColorStop(0.55, color);
    bg.addColorStop(1, color2);
    ctx.fillStyle = bg;
    roundRectPath(ctx, x, y + sinkY, w, h, r);
    ctx.fill();

    // Brillo especular superior
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 1.3;
    roundRectPath(ctx, x + 0.8, y + sinkY + 0.8, w - 1.6, h - 1.6, Math.max(2, r - 1));
    ctx.stroke();

    if (opts.label) {
      ctx.fillStyle = opts.textColor || '#ffffff';
      ctx.font = opts.font || `800 14px ${TEXT_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, opts.label, w - 20), x + w / 2, y + sinkY + h / 2 + 0.5);
    }
    ctx.restore();
  }

  function draw3DText(ctx, text, x, y, opts = {}) {
    const str = String(text || '');
    const depth = Math.max(1, Math.min(12, opts.depth ?? 6));
    const dx = opts.dx ?? 0.7;
    const dy = opts.dy ?? 1.1;
    const font = opts.font || `900 34px ${TEXT_FONT}`;
    const style = opts.style || 'solid';
    const accent = opts.accent || '#e8743b';
    const maxW = opts.maxW || 460;

    // La frase se muestra COMPLETA: primero se achica la letra y, si no alcanza, pasa a dos renglones.
    // Recién como último recurso se recortan palabras (antes quedaban títulos cortados tipo "TENER UN").
    const px = Number((font.match(/(\d+(?:\.\d+)?)px/) || [])[1]) || 34;
    const withPx = n => font.replace(/(\d+(?:\.\d+)?)px/, `${Math.round(n * 10) / 10}px`);
    ctx.save();
    ctx.font = font;
    const fullW = ctx.measureText(str).width;
    ctx.restore();
    if (!opts._line && fullW > maxW) {
      const scale = maxW / fullW;
      const ws = str.split(/\s+/).filter(Boolean);
      if (scale >= 0.66 || ws.length < 3) {
        return draw3DText(ctx, str, x, y, { ...opts, _line: true, font: withPx(Math.max(px * 0.5, px * scale * 0.98)) });
      }
      // Dos renglones lo más parejos posible
      let best = 1, bestDiff = Infinity;
      for (let k = 1; k < ws.length; k++) {
        const d = Math.abs(ws.slice(0, k).join(' ').length - ws.slice(k).join(' ').length);
        if (d < bestDiff) { bestDiff = d; best = k; }
      }
      const lines = [ws.slice(0, best).join(' '), ws.slice(best).join(' ')];
      const lpx = px * 0.78;
      ctx.save(); ctx.font = withPx(lpx);
      const widest = Math.max(...lines.map(l => ctx.measureText(l).width));
      ctx.restore();
      const lineFont = withPx(widest > maxW ? Math.max(px * 0.42, lpx * maxW / widest * 0.98) : lpx);
      const lineH = Number((lineFont.match(/(\d+(?:\.\d+)?)px/) || [])[1]) * 1.08;
      lines.forEach((l, i) => draw3DText(ctx, l, x, y + (i - 0.5) * lineH, { ...opts, _line: true, font: lineFont, depth: Math.max(1, Math.round(depth * 0.75)) }));
      return;
    }
    ctx.save();
    ctx.font = font;
    ctx.textAlign = opts.align || 'center';
    ctx.textBaseline = opts.baseline || 'middle';
    const shown = fitText(ctx, str, maxW);

    // Sombra proyectada profunda
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(shown, x + depth * dx + 2, y + depth * dy + 5);

    // Capas de extrusión Z
    const sideBase = style === 'gold' ? '#78350f' : style === 'chrome' ? '#334155' : (opts.sideColor || shadeColor(accent, 0.35));
    for (let i = depth; i >= 1; i--) {
      const f = 0.55 + (1 - i / depth) * 0.45;
      ctx.fillStyle = shadeColor(sideBase, f);
      ctx.fillText(shown, x + i * dx, y + i * dy);
    }

    // Resplandor opcional
    if (opts.glowColor) {
      ctx.shadowColor = opts.glowColor;
      ctx.shadowBlur = opts.glowBlur ?? 20;
    }

    // Cara frontal
    if (style === 'chrome') {
      ctx.fillStyle = metallicGrad(ctx, x, y - 24, x, y + 24, [
        [0, '#ffffff'], [0.28, '#cbd5e1'], [0.5, '#f8fafc'], [0.54, '#64748b'], [0.82, '#e2e8f0'], [1, '#94a3b8']
      ], opts.shift || 0);
    } else if (style === 'gold') {
      ctx.fillStyle = metallicGrad(ctx, x, y - 24, x, y + 24, [
        [0, '#fef9c3'], [0.3, '#facc15'], [0.55, '#ca8a04'], [0.8, '#fde047'], [1, '#a16207']
      ], opts.shift || 0);
    } else if (style === 'neon') {
      ctx.fillStyle = '#ffffff';
    } else {
      ctx.fillStyle = opts.color || '#ffffff';
    }
    ctx.fillText(shown, x, y);

    // Bisel fino en el borde frontal
    if (opts.rimColor !== false) {
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = opts.rimWidth ?? 0.9;
      ctx.strokeStyle = opts.rimColor || (style === 'gold' ? 'rgba(254,249,195,0.65)' : 'rgba(255,255,255,0.45)');
      ctx.strokeText(shown, x, y);
    }
    ctx.restore();
  }

  function draw3DSphere(ctx, cx, cy, r, baseCol = '#38bdf8', hiCol = '#ffffff', rimCol = '#0f172a') {
    const rad = Math.max(1, r);
    ctx.save();
    const g = ctx.createRadialGradient(cx - rad * 0.34, cy - rad * 0.34, rad * 0.08, cx, cy, rad);
    g.addColorStop(0, hiCol);
    g.addColorStop(0.28, baseCol);
    g.addColorStop(0.85, shadeColor(baseCol, 0.52));
    g.addColorStop(1, rimCol);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();

    // Brillo especular nítido
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.beginPath();
    ctx.ellipse(cx - rad * 0.32, cy - rad * 0.34, rad * 0.22, rad * 0.12, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw3DEllipseRing(ctx, cx, cy, rx, ry, rot, stroke, lw = 2.5, glowCol = null) {
    const a = Math.max(1, rx), b = Math.max(1, ry);
    ctx.save();
    if (glowCol) {
      ctx.shadowColor = glowCol;
      ctx.shadowBlur = 14;
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.ellipse(cx, cy, a, b, rot, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawSparkle4(ctx, x, y, r, color = '#ffffff', alpha = 1, rot = 0) {
    const rad = Math.max(1, r);
    ctx.save();
    ctx.globalAlpha *= clamp(alpha, 0, 1);
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -rad);
    ctx.quadraticCurveTo(rad * 0.14, -rad * 0.14, rad, 0);
    ctx.quadraticCurveTo(rad * 0.14, rad * 0.14, 0, rad);
    ctx.quadraticCurveTo(-rad * 0.14, rad * 0.14, -rad, 0);
    ctx.quadraticCurveTo(-rad * 0.14, -rad * 0.14, 0, -rad);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function draw3DCursor(ctx, x, y, scale = 1, clickP = 0) {
    ctx.save();
    ctx.translate(x, y);
    const sc = scale * (clickP > 0 && clickP < 0.35 ? 0.84 : 1);
    ctx.scale(sc, sc);
    if (clickP > 0 && clickP < 1) {
      ctx.strokeStyle = rgba('#ffffff', (1 - clickP) * 0.85);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 8 + clickP * 28, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 24);
    ctx.lineTo(6.5, 18);
    ctx.lineTo(12, 27);
    ctx.lineTo(16, 25);
    ctx.lineTo(10.5, 16);
    ctx.lineTo(19, 15.5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    ctx.restore();
  }

  function traceHeartPath(ctx, cx, cy, s) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + s * 0.34);
    ctx.bezierCurveTo(cx - s * 0.56, cy - s * 0.04, cx - s * 0.58, cy - s * 0.54, cx, cy - s * 0.20);
    ctx.bezierCurveTo(cx + s * 0.58, cy - s * 0.54, cx + s * 0.56, cy - s * 0.04, cx, cy + s * 0.34);
    ctx.closePath();
  }

  function draw3DHeart(ctx, cx, cy, size, opts = {}) {
    const s = Math.max(12, size);
    const neon = Boolean(opts.neon);
    const base = opts.color || '#f43f5e';
    const depth = opts.depth ?? 7;

    ctx.save();
    if (neon) {
      // Placa oscura trasera + múltiples tubos de neón 3D
      ctx.shadowColor = rgba(base, 0.85);
      ctx.shadowBlur = 26;
      traceHeartPath(ctx, cx, cy + 4, s * 1.04);
      ctx.fillStyle = 'rgba(18, 8, 28, 0.88)';
      ctx.fill();
      ctx.lineWidth = 9;
      ctx.strokeStyle = rgba(base, 0.35);
      ctx.stroke();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = base;
      ctx.stroke();
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffe4e6';
      traceHeartPath(ctx, cx, cy + 4, s * 1.04);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Sombra 3D + extrusión trasera
    ctx.shadowColor = rgba(base, 0.48);
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 12;
    traceHeartPath(ctx, cx, cy + depth, s);
    ctx.fillStyle = shadeColor(base, 0.32);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    for (let i = depth; i >= 1; i--) {
      traceHeartPath(ctx, cx, cy + i, s);
      ctx.fillStyle = shadeColor(base, 0.36 + (1 - i / depth) * 0.28);
      ctx.fill();
    }

    // Volumen subsurface
    const g = ctx.createRadialGradient(cx - s * 0.22, cy - s * 0.24, s * 0.05, cx, cy, s * 0.65);
    g.addColorStop(0, '#ffd1dc');
    g.addColorStop(0.28, '#fb7185');
    g.addColorStop(0.68, base);
    g.addColorStop(1, shadeColor(base, 0.45));
    traceHeartPath(ctx, cx, cy, s);
    ctx.fillStyle = g;
    ctx.fill();

    // Brillo cristalino superior izquierdo
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.beginPath();
    ctx.ellipse(cx - s * 0.22, cy - s * 0.20, s * 0.14, s * 0.075, -0.55, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    traceHeartPath(ctx, cx, cy, s);
    ctx.stroke();
    ctx.restore();
  }

  function draw3DBell(ctx, cx, cy, size, swing = 0, opts = {}) {
    const s = Math.max(16, size);
    const neon = Boolean(opts.neon);
    const col = opts.color || '#f59e0b';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(swing);

    // Badajo inferior 3D
    const clapperX = Math.sin(swing * 1.4) * s * 0.12;
    draw3DSphere(ctx, clapperX, s * 0.38, s * 0.13, neon ? '#22d3ee' : '#fbbf24', '#ffffff', '#78350f');

    // Argolla superior
    ctx.strokeStyle = neon ? '#f472b6' : '#fde047';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, -s * 0.42, s * 0.09, 0, Math.PI * 2);
    ctx.stroke();

    // Cuerpo acampanado 3D
    ctx.beginPath();
    ctx.moveTo(-s * 0.22, -s * 0.34);
    ctx.bezierCurveTo(-s * 0.36, -s * 0.08, -s * 0.36, s * 0.18, -s * 0.44, s * 0.30);
    ctx.lineTo(s * 0.44, s * 0.30);
    ctx.bezierCurveTo(s * 0.36, s * 0.18, s * 0.36, -s * 0.08, s * 0.22, -s * 0.34);
    ctx.arc(0, -s * 0.34, s * 0.22, 0, Math.PI, true);
    ctx.closePath();

    if (neon) {
      ctx.shadowColor = col;
      ctx.shadowBlur = 22;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = col;
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      const bg = ctx.createLinearGradient(-s * 0.4, -s * 0.3, s * 0.4, s * 0.3);
      bg.addColorStop(0, '#fef08a');
      bg.addColorStop(0.32, '#f59e0b');
      bg.addColorStop(0.65, '#fde047');
      bg.addColorStop(1, '#92400e');
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.stroke();
    }

    // Borde inferior biselado
    roundRectPath(ctx, -s * 0.47, s * 0.25, s * 0.94, s * 0.10, s * 0.05);
    ctx.fillStyle = neon ? '#22d3ee' : '#fef08a';
    ctx.fill();
    ctx.restore();
  }

  function draw3DBookmark(ctx, cx, cy, w, h, opts = {}) {
    const crystal = Boolean(opts.crystal);
    const col = opts.color || '#38bdf8';
    const x = cx - w / 2, y = cy - h / 2;
    const trace = (oy = 0) => {
      ctx.beginPath();
      ctx.moveTo(x + 12, y + oy);
      ctx.lineTo(x + w - 12, y + oy);
      ctx.quadraticCurveTo(x + w, y + oy, x + w, y + 12 + oy);
      ctx.lineTo(x + w, y + h + oy);
      ctx.lineTo(cx, y + h * 0.72 + oy);
      ctx.lineTo(x, y + h + oy);
      ctx.lineTo(x, y + 12 + oy);
      ctx.quadraticCurveTo(x, y + oy, x + 12, y + oy);
      ctx.closePath();
    };

    ctx.save();
    ctx.shadowColor = crystal ? rgba('#38bdf8', 0.45) : 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 10;
    trace(7);
    ctx.fillStyle = crystal ? 'rgba(56, 189, 248, 0.22)' : shadeColor(col, 0.35);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    for (let i = 6; i >= 1; i--) {
      trace(i);
      ctx.fillStyle = crystal ? `rgba(125, 211, 252, ${(0.12 + (1 - i / 6) * 0.14).toFixed(2)})` : shadeColor(col, 0.45 + (1 - i / 6) * 0.25);
      ctx.fill();
    }

    trace(0);
    if (crystal) {
      const cg = ctx.createLinearGradient(x, y, x + w, y + h);
      cg.addColorStop(0, 'rgba(224, 242, 254, 0.72)');
      cg.addColorStop(0.5, 'rgba(56, 189, 248, 0.35)');
      cg.addColorStop(1, 'rgba(168, 85, 247, 0.48)');
      ctx.fillStyle = cg;
      ctx.fill();
      // Facetas prismáticas internas
      ctx.save();
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(cx, y + h * 0.42); ctx.lineTo(x, y + h * 0.68); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(192,132,252,0.22)';
      ctx.beginPath(); ctx.moveTo(x + w, y); ctx.lineTo(cx, y + h * 0.42); ctx.lineTo(x + w, y + h * 0.85); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = 2;
      trace(0);
      ctx.stroke();
    } else {
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, shadeColor(col, 1.25));
      g.addColorStop(0.6, col);
      g.addColorStop(1, shadeColor(col, 0.65));
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw3DPaperPlane(ctx, cx, cy, size, angle = -0.35, opts = {}) {
    const s = Math.max(16, size);
    const chrome = Boolean(opts.chrome);
    const col = opts.color || '#38bdf8';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.shadowColor = chrome ? 'rgba(148,163,184,0.45)' : rgba(col, 0.45);
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;

    // Ala superior iluminada
    ctx.beginPath();
    ctx.moveTo(s * 0.65, 0);
    ctx.lineTo(-s * 0.55, -s * 0.42);
    ctx.lineTo(-s * 0.25, 0);
    ctx.closePath();
    ctx.fillStyle = chrome ? '#f8fafc' : '#ffffff';
    ctx.fill();

    // Pliegue interior sombreado (profundidad 3D)
    ctx.shadowColor = 'transparent';
    ctx.beginPath();
    ctx.moveTo(s * 0.65, 0);
    ctx.lineTo(-s * 0.25, 0);
    ctx.lineTo(-s * 0.36, s * 0.26);
    ctx.closePath();
    ctx.fillStyle = chrome ? '#475569' : shadeColor(col, 0.55);
    ctx.fill();

    // Ala inferior
    ctx.beginPath();
    ctx.moveTo(s * 0.65, 0);
    ctx.lineTo(-s * 0.25, 0);
    ctx.lineTo(-s * 0.55, s * 0.42);
    ctx.closePath();
    ctx.fillStyle = chrome
      ? metallicGrad(ctx, -s * 0.5, 0, s * 0.6, s * 0.4, [[0, '#94a3b8'], [0.5, '#e2e8f0'], [1, '#64748b']])
      : col;
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  function draw3DInstagramIcon(ctx, cx, cy, size, opts = {}) {
    const s = Math.max(24, size);
    const r = s * 0.26;
    const x = cx - s / 2, y = cy - s / 2;
    const glass = Boolean(opts.glass);

    ctx.save();
    ctx.shadowColor = glass ? 'rgba(56,189,248,0.4)' : 'rgba(214,41,118,0.45)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    roundRectPath(ctx, x, y + 5, s, s, r);
    ctx.fillStyle = glass ? 'rgba(148,163,184,0.22)' : '#6b1d45';
    ctx.fill();
    ctx.shadowColor = 'transparent';

    roundRectPath(ctx, x, y, s, s, r);
    if (glass) {
      const gg = ctx.createLinearGradient(x, y, x + s, y + s);
      gg.addColorStop(0, 'rgba(255,255,255,0.34)');
      gg.addColorStop(0.5, 'rgba(56,189,248,0.22)');
      gg.addColorStop(1, 'rgba(236,72,153,0.28)');
      ctx.fillStyle = gg;
    } else {
      const ig = ctx.createLinearGradient(x, y + s, x + s, y);
      ig.addColorStop(0, '#feda75');
      ig.addColorStop(0.25, '#fa7e1e');
      ig.addColorStop(0.5, '#d62976');
      ig.addColorStop(0.75, '#962fbf');
      ig.addColorStop(1, '#4f5bd5');
      ctx.fillStyle = ig;
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.52)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Marco interno + lente 3D
    const pad = s * 0.18;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, s * 0.065);
    roundRectPath(ctx, x + pad, y + pad, s - pad * 2, s - pad * 2, r * 0.65);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.19, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx + s * 0.21, cy - s * 0.21, Math.max(2, s * 0.045), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw3DPlayButton(ctx, cx, cy, w, h, pressed = 0, opts = {}) {
    const col = opts.color || '#e11d48';
    const x = cx - w / 2, y = cy - h / 2;
    draw3DButton(ctx, x, y, w, h, Math.min(22, h * 0.3), {
      color: col,
      depth: opts.depth ?? 10,
      pressed,
      glow: true
    });
    const sinkY = clamp(pressed, 0, 1) * (opts.depth ?? 10) * 0.72;
    const ts = Math.min(w, h) * 0.26;
    ctx.save();
    ctx.translate(cx + ts * 0.12, cy + sinkY);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.moveTo(-ts * 0.6, -ts * 0.75 + 2);
    ctx.lineTo(ts * 0.8, 2);
    ctx.lineTo(-ts * 0.6, ts * 0.75 + 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-ts * 0.6, -ts * 0.75);
    ctx.lineTo(ts * 0.8, 0);
    ctx.lineTo(-ts * 0.6, ts * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function draw3DChainLink(ctx, cx, cy, size, gap = 0, opts = {}) {
    const s = Math.max(16, size);
    const col = opts.color || '#38bdf8';
    const drawHalf = (ox, oy, ang) => {
      ctx.save();
      ctx.translate(cx + ox, cy + oy);
      ctx.rotate(ang);
      ctx.shadowColor = rgba(col, 0.4);
      ctx.shadowBlur = 12;
      ctx.lineWidth = s * 0.24;
      ctx.strokeStyle = shadeColor(col, 0.45);
      roundRectPath(ctx, -s * 0.55, -s * 0.28 + 3, s * 1.1, s * 0.56, s * 0.28);
      ctx.stroke();

      ctx.shadowColor = 'transparent';
      ctx.lineWidth = s * 0.22;
      ctx.strokeStyle = metallicGrad(ctx, -s * 0.5, -s * 0.3, s * 0.5, s * 0.3, [
        [0, '#ffffff'], [0.35, col], [0.75, shadeColor(col, 0.7)], [1, '#e2e8f0']
      ]);
      roundRectPath(ctx, -s * 0.55, -s * 0.28, s * 1.1, s * 0.56, s * 0.28);
      ctx.stroke();
      ctx.restore();
    };
    drawHalf(-s * 0.34 - gap, s * 0.10, -0.55);
    drawHalf(s * 0.34 + gap, -s * 0.10, -0.55);
  }

  function draw3DRepostLoop(ctx, cx, cy, r, angle = 0, opts = {}) {
    const rad = Math.max(16, r);
    const holo = Boolean(opts.holo);
    const col = opts.color || '#22d3ee';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 0.72); // Perspectiva 3D inclinada
    ctx.rotate(angle);

    for (let k = 0; k < 2; k++) {
      ctx.save();
      ctx.rotate(k * Math.PI);
      if (holo) {
        ctx.shadowColor = col;
        ctx.shadowBlur = 16;
      }
      ctx.strokeStyle = holo ? col : metallicGrad(ctx, -rad, -rad, rad, rad, [[0, '#ffffff'], [0.4, col], [1, shadeColor(col, 0.5)]]);
      ctx.lineWidth = Math.max(5, rad * 0.18);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0.25, Math.PI - 0.35);
      ctx.stroke();

      // Punta de flecha 3D
      const ax = Math.cos(Math.PI - 0.32) * rad;
      const ay = Math.sin(Math.PI - 0.32) * rad;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(Math.PI - 0.32 + Math.PI * 0.52);
      ctx.fillStyle = holo ? '#e0f2fe' : '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -rad * 0.24);
      ctx.lineTo(rad * 0.24, rad * 0.16);
      ctx.lineTo(-rad * 0.20, rad * 0.16);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }
    ctx.restore();
  }

  function draw3DSpeechBubble(ctx, cx, cy, w, h, lp, opts = {}) {
    const liquid = Boolean(opts.liquid);
    const col = opts.color || '#38bdf8';
    const x = cx - w / 2, y = cy - h / 2;

    ctx.save();
    ctx.shadowColor = rgba(col, 0.42);
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 10;

    if (liquid) {
      // Burbuja líquida iridiscente orgánica
      const pts = 24;
      ctx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const a = (i / pts) * Math.PI * 2;
        const wob = 1 + 0.055 * Math.sin(a * 3 + lp * 4.5) + 0.03 * Math.cos(a * 5 - lp * 3.2);
        const px = cx + Math.cos(a) * (w * 0.5) * wob;
        const py = cy + Math.sin(a) * (h * 0.5) * wob;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      const lg = ctx.createLinearGradient(x, y, x + w, y + h);
      lg.addColorStop(0, '#38bdf8');
      lg.addColorStop(0.5, '#818cf8');
      lg.addColorStop(1, '#ec4899');
      ctx.fillStyle = lg;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Reflejo húmedo superior
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(cx - w * 0.15, y + h * 0.24, w * 0.24, h * 0.11, -0.18, 0, Math.PI * 2);
      ctx.fill();
    } else {
      draw3DCard(ctx, x, y, w, h, Math.min(26, h * 0.36), {
        style: 'obsidian',
        accent: col,
        depth: 8,
        sweepP: (lp * 0.45) % 1.4
      });
    }

    // Tres esferas 3D de escritura saltando
    for (let i = 0; i < 3; i++) {
      const bounce = Math.sin(lp * 7.5 - i * 0.9) * 5.5;
      draw3DSphere(ctx, cx + (i - 1) * 26, cy + bounce, 7.5, '#ffffff', '#ffffff', col);
    }
    ctx.restore();
  }

  function draw3DChevron(ctx, cx, cy, w, h, color = '#38bdf8', depth = 6, glow = true) {
    const hw = w / 2, hh = h / 2;
    const trace = (oy = 0) => {
      ctx.beginPath();
      ctx.moveTo(cx - hw, cy + hh + oy);
      ctx.lineTo(cx, cy - hh + oy);
      ctx.lineTo(cx + hw, cy + hh + oy);
      ctx.lineTo(cx + hw * 0.68, cy + hh + oy);
      ctx.lineTo(cx, cy - hh + h * 0.38 + oy);
      ctx.lineTo(cx - hw * 0.68, cy + hh + oy);
      ctx.closePath();
    };
    ctx.save();
    if (glow) {
      ctx.shadowColor = rgba(color, 0.65);
      ctx.shadowBlur = 16;
    }
    for (let i = depth; i >= 1; i--) {
      trace(i);
      ctx.fillStyle = shadeColor(color, 0.38 + (1 - i / depth) * 0.25);
      ctx.fill();
    }
    trace(0);
    ctx.fillStyle = metallicGrad(ctx, cx - hw, cy - hh, cx + hw, cy + hh, [
      [0, '#ffffff'], [0.45, color], [1, shadeColor(color, 0.7)]
    ]);
    ctx.fill();
    ctx.restore();
  }

  function draw3DPlusEmblem(ctx, cx, cy, size, rot = 0, color = '#e8743b') {
    const s = Math.max(14, size);
    const arm = s * 0.34;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    for (let i = 5; i >= 0; i--) {
      ctx.fillStyle = i === 0 ? shadeColor(color, 1.15) : shadeColor(color, 0.42 + (1 - i / 5) * 0.3);
      roundRectPath(ctx, -s / 2, -arm / 2 + i, s, arm, arm / 2);
      ctx.fill();
      roundRectPath(ctx, -arm / 2, -s / 2 + i, arm, s, arm / 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw3DDiamondCrest(ctx, cx, cy, size, rot = 0, palColor = '#facc15') {
    const s = Math.max(18, size);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.shadowColor = rgba(palColor, 0.55);
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.72, 0);
    ctx.lineTo(0, s);
    ctx.lineTo(-s * 0.72, 0);
    ctx.closePath();
    ctx.fillStyle = metallicGrad(ctx, -s, -s, s, s, [
      [0, '#fef9c3'], [0.35, palColor], [0.7, '#ca8a04'], [1, '#fef08a']
    ]);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // Facetas 3D
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.72, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.moveTo(0, s); ctx.lineTo(-s * 0.72, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -s); ctx.lineTo(s * 0.72, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.72, 0); ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  /* ---------- 8 Primitivas Arquitectónicas 3D (Siluetas, Transparencias y Bordes Diversos) ---------- */

  function chamferPath(ctx, x, y, w, h, cut) {
    const c = Math.max(0, Math.min(cut, w * 0.42, h * 0.42));
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  function drawChamferedPanel(ctx, x, y, w, h, cut = 18, opts = {}) {
    const alpha = clamp(opts.alpha ?? 0.32, 0.05, 0.95);
    const accent = opts.accent || '#22d3ee';
    const depth = opts.depth ?? 6;
    const chrome = Boolean(opts.chrome);
    ctx.save();
    ctx.shadowColor = rgba(accent, 0.35);
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = depth + 6;
    chamferPath(ctx, x, y + depth, w, h, cut);
    ctx.fillStyle = chrome ? '#334155' : rgba(accent, alpha * 0.35);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    chamferPath(ctx, x, y, w, h, cut);
    if (chrome) {
      ctx.fillStyle = metallicGrad(ctx, x, y, x + w, y + h, [
        [0, '#f8fafc'], [0.28, '#94a3b8'], [0.55, '#e2e8f0'], [0.8, '#475569'], [1, '#cbd5e1']
      ]);
    } else {
      const g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, `rgba(12, 18, 34, ${alpha.toFixed(2)})`);
      g.addColorStop(1, rgba(accent, alpha * 0.45));
      ctx.fillStyle = g;
    }
    ctx.fill();

    // Borde doble o técnico
    ctx.lineWidth = opts.borderWidth ?? 1.8;
    ctx.strokeStyle = opts.borderColor || (chrome ? 'rgba(255,255,255,0.85)' : rgba(accent, 0.85));
    chamferPath(ctx, x, y, w, h, cut);
    ctx.stroke();

    if (opts.doubleBorder) {
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = rgba(accent, 0.4);
      chamferPath(ctx, x + 5, y + 5, w - 10, h - 10, Math.max(4, cut - 4));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSlantedRibbon(ctx, x, y, w, h, skew = 16, opts = {}) {
    const accent = opts.accent || '#38bdf8';
    const alpha = clamp(opts.alpha ?? 0.72, 0.1, 0.98);
    const depth = opts.depth ?? 6;
    const trace = (oy = 0) => {
      ctx.beginPath();
      ctx.moveTo(x + skew, y + oy);
      ctx.lineTo(x + w + skew, y + oy);
      ctx.lineTo(x + w - skew, y + h + oy);
      ctx.lineTo(x - skew, y + h + oy);
      ctx.closePath();
    };
    ctx.save();
    ctx.shadowColor = rgba(accent, 0.38);
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = depth + 4;
    trace(depth);
    ctx.fillStyle = shadeColor(accent, 0.35);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    trace(0);
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, `rgba(15, 23, 42, ${alpha.toFixed(2)})`);
    g.addColorStop(1, rgba(accent, Math.min(0.95, alpha * 0.62)));
    ctx.fillStyle = g;
    ctx.fill();

    ctx.lineWidth = 1.6;
    ctx.strokeStyle = opts.borderColor || rgba(accent, 0.88);
    ctx.stroke();

    // Franja lateral brillante
    ctx.fillStyle = opts.trimColor || '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x + skew, y);
    ctx.lineTo(x + skew + 6, y);
    ctx.lineTo(x - skew + 6, y + h);
    ctx.lineTo(x - skew, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawFrostedGlass(ctx, x, y, w, h, r, opts = {}) {
    const alpha = clamp(opts.alpha ?? 0.18, 0.06, 0.72);
    const c1 = opts.c1 || '#38bdf8';
    const c2 = opts.c2 || '#ec4899';
    const sweepP = opts.sweepP ?? -1;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;

    const bg = ctx.createLinearGradient(x, y, x + w, y + h);
    bg.addColorStop(0, `rgba(255,255,255,${(alpha + 0.08).toFixed(2)})`);
    bg.addColorStop(0.5, `rgba(226,232,240,${(alpha * 0.55).toFixed(2)})`);
    bg.addColorStop(1, rgba(c1, alpha * 0.9));
    ctx.fillStyle = bg;
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // Reflejos de refracción diagonal
    ctx.save();
    roundRectPath(ctx, x, y, w, h, r);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.08, y); ctx.lineTo(x + w * 0.24, y);
    ctx.lineTo(x + w * 0.05, y + h); ctx.lineTo(x - w * 0.08, y + h);
    ctx.closePath(); ctx.fill();

    if (sweepP >= 0 && sweepP <= 1.3) {
      const sx = x - w * 0.3 + sweepP * (w * 1.6);
      const sg = ctx.createLinearGradient(sx - 40, y, sx + 40, y + h);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, 'rgba(255,255,255,0.36)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();

    // Borde prismático iridiscente
    const borderG = ctx.createLinearGradient(x, y, x + w, y + h);
    borderG.addColorStop(0, 'rgba(255,255,255,0.82)');
    borderG.addColorStop(0.5, rgba(c1, 0.85));
    borderG.addColorStop(1, rgba(c2, 0.85));
    ctx.strokeStyle = opts.borderColor || borderG;
    ctx.lineWidth = opts.borderWidth ?? 1.8;
    roundRectPath(ctx, x, y, w, h, r);
    ctx.stroke();
    ctx.restore();
  }

  function drawNeonTubeFrame(ctx, x, y, w, h, r, opts = {}) {
    const col = opts.color || '#f43f5e';
    const alpha = clamp(opts.alpha ?? 0.20, 0.05, 0.65);
    ctx.save();
    ctx.fillStyle = `rgba(10, 12, 24, ${alpha.toFixed(2)})`;
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fill();

    ctx.shadowColor = col;
    ctx.shadowBlur = 24;
    ctx.strokeStyle = rgba(col, 0.42);
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.shadowBlur = 12;
    ctx.strokeStyle = col;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  function drawFloatingFloorGlow(ctx, cx, cy, rx = 150, ry = 18, color = '#38bdf8', alpha = 0.45) {
    ctx.save();
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(8, rx));
    g.addColorStop(0, rgba(color, alpha));
    g.addColorStop(0.6, rgba(color, alpha * 0.25));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(4, rx), Math.max(2, ry), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawCornerBrackets(ctx, x, y, w, h, len = 22, color = '#22d3ee', lw = 2.6) {
    const l = Math.min(len, w * 0.35, h * 0.35);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.lineWidth = lw;
    ctx.lineCap = 'square';
    const corners = [
      [x, y + l, x, y, x + l, y],
      [x + w - l, y, x + w, y, x + w, y + l],
      [x + w, y + h - l, x + w, y + h, x + w - l, y + h],
      [x + l, y + h, x, y + h, x, y + h - l]
    ];
    corners.forEach(([x1, y1, x2, y2, x3, y3]) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3);
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawCircularMedallion(ctx, cx, cy, r, opts = {}) {
    const col = opts.color || '#22d3ee';
    const alpha = clamp(opts.alpha ?? 0.26, 0.05, 0.85);
    const rot = opts.rot || 0;
    ctx.save();
    ctx.fillStyle = `rgba(12, 18, 32, ${alpha.toFixed(2)})`;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

    ctx.shadowColor = col; ctx.shadowBlur = 18;
    ctx.strokeStyle = col; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.strokeStyle = opts.color2 || rgba(col, 0.55);
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 10]);
    ctx.beginPath(); ctx.arc(0, 0, r + 10, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  function drawOrganicBlobPanel(ctx, cx, cy, rx, ry, lp, opts = {}) {
    const c1 = opts.c1 || '#38bdf8';
    const c2 = opts.c2 || '#ec4899';
    const alpha = clamp(opts.alpha ?? 0.34, 0.1, 0.88);
    ctx.save();
    ctx.shadowColor = rgba(c1, 0.45);
    ctx.shadowBlur = 24;
    ctx.beginPath();
    const pts = 28;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const wob = 1 + 0.07 * Math.sin(a * 3 + lp * 3.8) + 0.04 * Math.cos(a * 5 - lp * 2.6);
      const px = cx + Math.cos(a) * rx * wob;
      const py = cy + Math.sin(a) * ry * wob;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const bg = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
    bg.addColorStop(0, rgba(c1, alpha));
    bg.addColorStop(1, rgba(c2, alpha));
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  /* ---------- Renderizadores 3D: 27 Modelos Social CTA (Diseños Únicos) ---------- */

  function renderSocialCTA(ctx, fx, lp, dur, pal) {
    const m = byId[fx.preset] || {};
    const d = m.defaults || {};
    const id = m.id || 'instagram-follow';
    const t = clamp(lp / Math.max(0.01, dur), 0, 1);
    const intro = easeOutBack(Math.min(1, t / 0.24));
    const out = t > 0.85 ? 1 - easeOutCubic((t - 0.85) / 0.15) : 1;
    const title = String(fx.title ?? d.title ?? '');
    const sub = String(fx.subtitle ?? d.subtitle ?? '');
    const value = String(fx.value ?? d.value ?? '');
    const badge = String(fx.badge ?? d.badge ?? '');
    const accent = pal.accent || '#e8743b';
    const bob = Math.sin(lp * 3.2) * 3.5;

    ctx.save();
    ctx.globalAlpha *= out;
    ctx.translate(0, (1 - intro) * 26);
    ctx.scale(0.80 + 0.20 * intro, 0.80 + 0.20 * intro);

    // 1. INSTAGRAM FOLLOW — Cápsula full-pill translúcida sunset con borde gradiente IG
    if (id === 'instagram-follow') {
      const w = 448, h = 98, x = -w / 2, y = -h / 2 + bob;
      const igBorder = ctx.createLinearGradient(x, y, x + w, y + h);
      igBorder.addColorStop(0, '#feda75'); igBorder.addColorStop(0.5, '#d62976'); igBorder.addColorStop(1, '#4f5bd5');
      drawFrostedGlass(ctx, x, y, w, h, 49, { alpha: 0.42, c1: '#d62976', c2: '#4f5bd5', borderColor: igBorder, borderWidth: 2.2, sweepP: (lp * 0.5) % 1.5 });
      draw3DInstagramIcon(ctx, x + 48, y + h / 2, 74, { glass: false });

      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fbcfe8'; ctx.font = `800 10.5px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, badge.toUpperCase() || 'INSTAGRAM', 180), x + 100, y + 24);
      draw3DText(ctx, title, x + 100, y + 50, { font: `900 19px ${TEXT_FONT}`, align: 'left', maxW: 204, depth: 3, accent: '#d62976' });
      ctx.fillStyle = '#e2e8f0'; ctx.font = `600 12px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, value || '@tuusuario', 204), x + 100, y + 76);

      const clickT = 0.54, clicked = t >= clickT, clickP = clicked ? clamp((t - clickT) / 0.22, 0, 1) : 0;
      draw3DButton(ctx, x + w - 126, y + h / 2 - 21, 108, 42, 21, {
        color: clicked ? '#16a34a' : '#e11d48', depth: 5, pressed: clicked && t < clickT + 0.14 ? 1 : 0, glow: true,
        label: clicked ? '✓ SIGUIENDO' : 'SEGUIR', font: `800 12px ${TEXT_FONT}`
      });
      if (t > 0.2 && t < clickT + 0.35) {
        const curP = easeOutCubic(clamp((t - 0.2) / (clickT - 0.2), 0, 1));
        draw3DCursor(ctx, x + w - 165 + curP * 95, y + h + 16 - curP * (h / 2 + 14), 0.92, clickP);
      }
      ctx.restore();
      return { w: 462, h: 130 };
    }

    // 2. FOLLOW US — Tarjeta clara estilo Marfil/Crema asimétrica con medallón "+" sobresaliente
    if (id === 'follow-us') {
      const w = 364, h = 114, x = -w / 2, y = -h / 2 + bob;
      draw3DCard(ctx, x, y, w, h, 24, { style: 'cream', accent, depth: 9, borderColor: rgba(accent, 0.55) });
      drawCircularMedallion(ctx, x + 12, y + 18, 28, { color: accent, alpha: 0.92, rot: lp * 1.2 });
      draw3DPlusEmblem(ctx, x + 12, y + 18, 28, lp * 0.8, '#ffffff');
      const avCols = ['#38bdf8', '#f472b6', '#22c55e'];
      for (let i = 0; i < 3; i++) draw3DSphere(ctx, x + 64 + i * 18, y + 26, 10, avCols[i], '#ffffff', '#1e293b');
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1e293b'; ctx.font = `900 20px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, title, 185), x + 52, y + 58);
      ctx.fillStyle = '#64748b'; ctx.font = `600 12px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, sub, 185), x + 52, y + 86);
      draw3DButton(ctx, x + w - 114, y + h / 2 - 20, 98, 40, 20, { color: accent, depth: 5, glow: true, label: value || 'FOLLOW', font: `800 12.5px ${TEXT_FONT}` });
      ctx.restore();
      return { w: 395, h: 150 };
    }

    // 3. EXPLOSIVE LIKE — ZERO BOX! Corazón 3D gigante + ondas + tipografía flotante sin caja
    if (id === 'explosive-like') {
      const beat = 1 + Math.max(0, Math.sin(lp * 7.5)) * 0.14;
      const burstP = clamp((t - 0.12) / 0.65, 0, 1);
      drawFloatingFloorGlow(ctx, 0, 96, 175, 22, '#f43f5e', 0.42);
      for (let i = 0; i < 3; i++) {
        const rp = clamp(burstP * 1.3 - i * 0.18, 0, 1);
        if (rp > 0 && rp < 1) draw3DEllipseRing(ctx, 0, -24, 36 + rp * 165, 18 + rp * 78, -0.1, rgba('#fb7185', (1 - rp) * 0.8), 3.5, '#f43f5e');
      }
      for (let i = 0; i < 22; i++) {
        const ang = (i / 22) * Math.PI * 2 + (i % 3) * 0.2, dist = 35 + burstP * (110 + (i % 4) * 30);
        const px = Math.cos(ang) * dist, py = -24 + Math.sin(ang) * dist * 0.6 + burstP * burstP * 28;
        ctx.save(); ctx.globalAlpha *= 1 - burstP * 0.85;
        if (i % 3 === 0) draw3DHeart(ctx, px, py, 16, { color: '#fb7185', depth: 2 });
        else draw3DSphere(ctx, px, py, 4 + (i % 3) * 1.5, i % 2 ? '#fda4af' : '#fde047', '#ffffff', '#881337');
        ctx.restore();
      }
      ctx.save(); ctx.translate(0, -24 + bob); ctx.scale(beat, beat);
      draw3DHeart(ctx, 0, 0, 134, { color: '#e11d48', depth: 10 });
      ctx.restore();
      draw3DText(ctx, title, 0, 82, { font: `900 28px ${TEXT_FONT}`, maxW: 390, depth: 5, accent: '#e11d48', glowColor: 'rgba(244,63,94,0.65)' });
      ctx.fillStyle = '#ffe4e6'; ctx.font = `700 13.5px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, sub, 360), 0, 114);
      ctx.restore();
      return { w: 410, h: 270 };
    }

    // 4. DOUBLE TAP — Marco cuadrado translúcido estilo Reel con esquinas abiertas
    if (id === 'double-tap') {
      const w = 286, h = 248, x = -w / 2, y = -h / 2;
      drawFrostedGlass(ctx, x, y, w, h, 26, { alpha: 0.14, c1: '#fb7185', c2: '#f43f5e', borderWidth: 1.2 });
      drawCornerBrackets(ctx, x - 6, y - 6, w + 12, h + 12, 20, '#fb7185', 2.4);
      const t1 = clamp((t - 0.12) / 0.55, 0, 1), t2 = clamp((t - 0.34) / 0.55, 0, 1);
      if (t1 > 0) draw3DEllipseRing(ctx, -40, -28, 22 + t1 * 82, 12 + t1 * 42, 0, rgba('#fb7185', 1 - t1), 3, '#f43f5e');
      if (t2 > 0) draw3DEllipseRing(ctx, 40, -40, 22 + t2 * 90, 12 + t2 * 46, 0, rgba('#fda4af', 1 - t2), 3, '#e11d48');
      const s1 = easeOutBack(clamp(t / 0.25, 0, 1)), s2 = easeOutBack(clamp((t - 0.26) / 0.25, 0, 1));
      ctx.save(); ctx.translate(-40, -28 + bob); ctx.rotate(-0.14); ctx.scale(s1, s1); draw3DHeart(ctx, 0, 0, 88, { color: '#e11d48', depth: 7 }); ctx.restore();
      if (s2 > 0.02) { ctx.save(); ctx.translate(40, -40 - bob * 0.5); ctx.rotate(0.16); ctx.scale(s2, s2); draw3DHeart(ctx, 0, 0, 96, { color: '#f43f5e', depth: 8 }); ctx.restore(); }
      draw3DText(ctx, title, 0, 68, { font: `900 22px ${TEXT_FONT}`, maxW: 256, depth: 3, accent: '#e11d48' });
      ctx.fillStyle = '#ffe4e6'; ctx.font = `700 12.5px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, `${sub} · ${value}`, 256), 0, 98);
      ctx.restore();
      return { w: 310, h: 270 };
    }

    // 5. LIKE COUNTER — Cápsula compacta metálica tipo odómetro
    if (id === 'like-counter') {
      const w = 336, h = 88, x = -w / 2, y = -h / 2 + bob;
      draw3DCard(ctx, x, y, w, h, 44, { style: 'obsidian', accent: '#94a3b8', depth: 8, borderColor: 'rgba(226,232,240,0.45)', sweepP: (lp * 0.5) % 1.5 });
      const pulse = 1 + Math.sin(lp * 8) * 0.08;
      ctx.save(); ctx.translate(x + 48, y + h / 2); ctx.scale(pulse, pulse);
      draw3DHeart(ctx, 0, 0, 52, { color: '#e11d48', depth: 5 });
      ctx.restore();
      const target = parseNumeric(value, 1250), curNum = formatEs(Math.max(1, target * easeOutCubic(clamp(t / 0.72, 0, 1))));
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      draw3DText(ctx, curNum, x + 88, y + 36, { font: `900 34px ${TEXT_FONT}`, align: 'left', maxW: 155, depth: 3, accent: '#e11d48' });
      ctx.fillStyle = '#cbd5e1'; ctx.font = `600 11.5px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, title, 160), x + 88, y + 66);
      draw3DButton(ctx, x + w - 82, y + h / 2 - 15, 68, 30, 15, { color: '#e11d48', depth: 4, label: badge || 'LIKES', font: `800 10.5px ${TEXT_FONT}` });
      ctx.restore();
      return { w: 356, h: 118 };
    }

    // 6. SAVE THIS — Tarjeta tótem vertical esmeralda translúcida con doble borde dorado
    if (id === 'save-this') {
      const w = 238, h = 262, x = -w / 2, y = -h / 2 + bob;
      const saved = t >= 0.56;
      const dropP = easeOutBack(clamp(t / 0.38, 0, 1));
      const snapY = saved ? 10 - easeOutBack(clamp((t - 0.56) / 0.2, 0, 1)) * 10 : (1 - dropP) * -36;
      drawFrostedGlass(ctx, x, y, w, h, 28, { alpha: 0.40, c1: saved ? '#10b981' : '#0ea5e9', c2: '#facc15', borderColor: saved ? '#4ade80' : '#fbbf24', borderWidth: 2 });
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.32)'; ctx.lineWidth = 1; roundRectPath(ctx, x + 7, y + 7, w - 14, h - 14, 22); ctx.stroke();
      draw3DBookmark(ctx, 0, y + 72 + snapY, 62, 92, { color: saved ? '#22c55e' : '#f59e0b' });
      draw3DText(ctx, title, 0, y + 152, { font: `900 17px ${TEXT_FONT}`, maxW: 206, depth: 3, accent: '#f59e0b' });
      ctx.fillStyle = '#e2e8f0'; ctx.font = `600 11.5px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, sub, 206), 0, y + 180);
      draw3DButton(ctx, -78, y + 206, 156, 36, 18, { color: saved ? '#16a34a' : '#f59e0b', depth: 5, label: saved ? '✓ GUARDADO' : (value || 'GUARDAR'), font: `800 12px ${TEXT_FONT}` });
      ctx.restore();
      return { w: 260, h: 285 };
    }

    // 7. SEND TO SOMEONE — Avión con trayectoria curva + cinta inclinada translúcida
    if (id === 'send-someone') {
      const flightP = clamp(t / 0.85, 0, 1);
      const px = -145 + flightP * 290, py = -54 + Math.sin(flightP * Math.PI * 1.4) * -32;
      ctx.save(); ctx.strokeStyle = rgba('#38bdf8', 0.65); ctx.lineWidth = 3.5; ctx.setLineDash([9, 7]);
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) { const q = (i / 24) * flightP; const tx = -145 + q * 290, ty = -54 + Math.sin(q * Math.PI * 1.4) * -32; if (i === 0) ctx.moveTo(tx, ty); else ctx.lineTo(tx, ty); }
      ctx.stroke(); ctx.restore();
      draw3DPaperPlane(ctx, px, py, 60, -0.25 + Math.cos(flightP * Math.PI * 1.4) * -0.2, { color: '#38bdf8' });
      drawSlantedRibbon(ctx, -190, 18 + bob, 380, 74, 16, { accent: '#0284c7', alpha: 0.72, depth: 6 });
      draw3DText(ctx, title, 0, 44 + bob, { font: `900 20px ${TEXT_FONT}`, maxW: 330, depth: 3, accent: '#0284c7' });
      ctx.fillStyle = '#e0f2fe'; ctx.font = `600 12.5px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, sub, 325), 0, 72 + bob);
      ctx.restore();
      return { w: 420, h: 215 };
    }

    // 8. SHARE WITH FRIENDS — Constelación 3D flotante + píldora compacta índigo
    if (id === 'share-friends') {
      const nodes = [[-98, -52], [0, -82], [98, -52]], cols = ['#38bdf8', '#f472b6', '#22c55e'];
      nodes.forEach(([nx, ny], i) => {
        const np = easeOutBack(clamp((t - 0.15 - i * 0.14) / 0.25, 0, 1));
        ctx.save(); ctx.strokeStyle = rgba(cols[i], 0.8 * np); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, -14); ctx.quadraticCurveTo(nx * 0.5, ny - 18, nx, ny); ctx.stroke(); ctx.restore();
        if (np > 0.02) {
          draw3DSphere(ctx, nx, ny, 18 * np, cols[i], '#ffffff', '#0f172a');
          draw3DEllipseRing(ctx, nx, ny, 24 * np, 11 * np, 0, rgba(cols[i], 0.4), 1.5);
        }
      });
      draw3DSphere(ctx, 0, -14, 24, '#818cf8', '#ffffff', '#1e1b4b');
      ctx.fillStyle = '#ffffff'; ctx.font = `900 15px ${TEXT_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('↗', 0, -14);
      drawFrostedGlass(ctx, -174, 30 + bob, 348, 70, 35, { alpha: 0.44, c1: '#6366f1', c2: '#38bdf8', sweepP: (lp * 0.45) % 1.5 });
      draw3DText(ctx, title, 0, 54 + bob, { font: `900 20px ${TEXT_FONT}`, maxW: 312, depth: 3, accent: '#6366f1' });
      ctx.fillStyle = '#e0e7ff'; ctx.font = `600 12px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, sub, 312), 0, 82 + bob);
      ctx.restore();
      return { w: 380, h: 245 };
    }

    // 9. REPOST LOOP — Medallón circular esmeralda + cinta translúcida
    if (id === 'repost-loop') {
      drawCircularMedallion(ctx, 0, -34 + bob, 78, { color: '#10b981', alpha: 0.32, rot: lp * 0.9 });
      draw3DRepostLoop(ctx, 0, -34 + bob, 50, lp * 2.1, { color: '#34d399' });
      drawFrostedGlass(ctx, -172, 52 + bob, 344, 62, 31, { alpha: 0.45, c1: '#10b981', c2: '#34d399' });
      draw3DText(ctx, title, 0, 74 + bob, { font: `900 19px ${TEXT_FONT}`, maxW: 312, depth: 3, accent: '#10b981' });
      ctx.fillStyle = '#d1fae5'; ctx.font = `600 12px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, sub, 312), 0, 98 + bob);
      ctx.restore();
      return { w: 375, h: 250 };
    }

    // 10. COMMENT BELOW — Stack de chat flotante sin caja contenedora
    if (id === 'comment-below') {
      draw3DSpeechBubble(ctx, 0, -48 + bob, 146, 82, lp, { color: accent });
      draw3DButton(ctx, -175, 16 + bob, 350, 42, 21, { color: accent, depth: 5, label: title, font: `800 15px ${TEXT_FONT}` });
      drawFrostedGlass(ctx, -155, 70 + bob, 310, 38, 19, { alpha: 0.55, c1: '#ffffff', c2: accent });
      ctx.fillStyle = '#ffffff'; ctx.font = `700 12.5px ${TEXT_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, `${sub} · ${value}`, 285), 0, 89 + bob);
      ctx.restore();
      return { w: 380, h: 230 };
    }

    // 11. SUBSCRIBE — Barra blanca de alto contraste con extrusión roja + cursor
    if (id === 'subscribe') {
      const clickT = 0.56, clicked = t >= clickT, clickP = clicked ? clamp((t - clickT) / 0.25, 0, 1) : 0;
      const press = clicked && t < clickT + 0.14 ? 1 : 0, col = clicked ? '#16a34a' : '#e11d48';
      draw3DCard(ctx, -206, -54 + bob, 412, 108, 20, { style: 'cream', wallColor: col, depth: 10, borderColor: col });
      draw3DPlayButton(ctx, -124, bob, 104, 62, press, { color: col, depth: 7 });
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0f172a'; ctx.font = `900 22px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, clicked ? '✓ SUSCRIPTO' : title, 224), -54, -14 + bob);
      ctx.fillStyle = '#475569'; ctx.font = `600 12.5px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, sub, 224), -54, 18 + bob);
      if (t > 0.2 && t < clickT + 0.35) {
        const cp = easeOutCubic(clamp((t - 0.2) / (clickT - 0.2), 0, 1));
        draw3DCursor(ctx, -180 + cp * 62, 66 - cp * 64, 0.95, clickP);
      }
      ctx.restore();
      return { w: 430, h: 155 };
    }

    // 12. NOTIFICATION BELL — Campana dorada flotante + toast ámbar translúcido
    if (id === 'notification-bell') {
      const swing = Math.sin(lp * 16) * 0.24 * Math.max(0.15, 1 - t * 0.7);
      draw3DBell(ctx, 0, -44 + bob, 94, swing, { color: '#f59e0b' });
      draw3DSphere(ctx, 32, -76 + bob, 13, '#ef4444', '#fca5a5', '#7f1d1d');
      ctx.fillStyle = '#fff'; ctx.font = `900 12px ${TEXT_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('1', 32, -75 + bob);
      drawFrostedGlass(ctx, -174, 24 + bob, 348, 72, 36, { alpha: 0.38, c1: '#fbbf24', c2: '#f59e0b', borderColor: '#fde047' });
      draw3DText(ctx, title, 0, 50 + bob, { font: `900 19px ${TEXT_FONT}`, maxW: 316, depth: 3, accent: '#f59e0b' });
      ctx.fillStyle = '#fef3c7'; ctx.font = `600 12px ${TEXT_FONT}`; ctx.fillText(fitText(ctx, sub, 316), 0, 76 + bob);
      ctx.restore();
      return { w: 375, h: 225 };
    }

    // 13. LINK IN BIO — Barra navegador ultra-translúcida azul hielo
    if (id === 'link-in-bio') {
      const gap = Math.max(0, (1 - easeOutBack(clamp(t / 0.45, 0, 1))) * 26);
      const w = 432, h = 82, x = -w / 2, y = -h / 2 + bob;
      drawFrostedGlass(ctx, x, y, w, h, 41, { alpha: 0.24, c1: '#38bdf8', c2: '#818cf8', sweepP: (lp * 0.45) % 1.5 });
      draw3DChainLink(ctx, x + 52, y + h / 2, 34, gap, { color: '#38bdf8' });
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      draw3DText(ctx, title, x + 104, y + 28, { font: `900 18px ${TEXT_FONT}`, align: 'left', maxW: 230, depth: 2, accent: '#38bdf8' });
      ctx.fillStyle = '#bae6fd'; ctx.font = `600 12px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, sub, 230), x + 104, y + 56);
      draw3DButton(ctx, x + w - 78, y + h / 2 - 20, 62, 40, 20, { color: '#0284c7', depth: 4, label: '↗', font: `900 18px ${TEXT_FONT}` });
      ctx.restore();
      return { w: 450, h: 115 };
    }

    // 14. SWIPE UP — ZERO BOX! Columna energética vertical con chevrones
    if (id === 'swipe-up') {
      drawFloatingFloorGlow(ctx, 0, 96, 120, 14, accent, 0.4);
      for (let i = 0; i < 3; i++) {
        const wave = ((lp * 1.8 + i * 0.33) % 1);
        ctx.save(); ctx.globalAlpha *= Math.sin(wave * Math.PI);
        draw3DChevron(ctx, 0, 20 - wave * 112, 78 - i * 8, 34, accent, 5, true);
        ctx.restore();
      }
      draw3DText(ctx, title, 0, 56 + bob, { font: `900 26px ${TEXT_FONT}`, maxW: 350, depth: 4, accent, glowColor: rgba(accent, 0.6) });
      ctx.fillStyle = '#e2e8f0'; ctx.font = `700 13px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, sub, 330), 0, 88 + bob);
      ctx.restore();
      return { w: 360, h: 230 };
    }

    // 15. NEW CONTENT — Badge cristal champagne-obsidiana + diamante 3D limpio
    if (id === 'new-content') {
      const w = 396, h = 94, x = -w / 2, y = -h / 2 + bob;
      drawFrostedGlass(ctx, x, y, w, h, 24, { alpha: 0.56, c1: '#f59e0b', c2: '#fef08a', borderColor: '#facc15', borderWidth: 1.8, sweepP: (lp * 0.45) % 1.5 });
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.30)'; ctx.lineWidth = 1; roundRectPath(ctx, x + 6, y + 6, w - 12, h - 12, 18); ctx.stroke();
      draw3DDiamondCrest(ctx, x + 52, y + h / 2, 30, lp * 0.7, '#facc15');
      for (let i = 0; i < 4; i++) {
        const a = lp * 1.4 + i * 1.57;
        drawSparkle4(ctx, x + 52 + Math.cos(a) * 34, y + h / 2 + Math.sin(a) * 24, 6, '#fef08a', 0.85, lp * 2);
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde047'; ctx.font = `800 10.5px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, `${value || 'NEW'} · ${badge}`.toUpperCase(), 270), x + 104, y + 24);
      draw3DText(ctx, title, x + 104, y + 50, { font: `900 20px ${TEXT_FONT}`, align: 'left', maxW: 274, depth: 3, style: 'gold' });
      ctx.fillStyle = '#fef3c7'; ctx.font = `600 12px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, sub, 274), x + 104, y + 75);
      ctx.restore();
      return { w: 418, h: 135 };
    }

    // 16. GLASS FOLLOW — Píldora cristalina ultra-transparente (alpha 0.14)
    if (id === 'glass-follow') {
      const w = 442, h = 102, x = -w / 2, y = -h / 2 + bob;
      drawFrostedGlass(ctx, x, y, w, h, 51, { alpha: 0.14, c1: '#22d3ee', c2: '#ec4899', borderWidth: 2, sweepP: (lp * 0.42) % 1.4 });
      draw3DInstagramIcon(ctx, x + 52, y + h / 2, 62, { glass: true });
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      draw3DText(ctx, title, x + 98, y + 36, { font: `900 19px ${TEXT_FONT}`, align: 'left', maxW: 214, depth: 2, accent: '#38bdf8' });
      ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.font = `600 12px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, sub, 214), x + 98, y + 68);
      draw3DButton(ctx, x + w - 118, y + h / 2 - 19, 100, 38, 19, { color: '#0ea5e9', depth: 4, glow: true, label: value || '@tuusuario', font: `800 11px ${TEXT_FONT}` });
      ctx.restore();
      return { w: 458, h: 135 };
    }

    // 17. NEON HEART — Marco doble tubo de neón transparente
    if (id === 'neon-heart') {
      const flick = 0.88 + 0.12 * Math.sin(lp * 28);
      drawNeonTubeFrame(ctx, -164, -118 + bob, 328, 236, 28, { color: '#f43f5e', alpha: 0.18 });
      ctx.save(); ctx.globalAlpha *= flick;
      draw3DHeart(ctx, 0, -40 + bob, 114, { neon: true, color: '#f43f5e' });
      ctx.restore();
      draw3DText(ctx, title, 0, 56 + bob, { font: `900 20px ${TEXT_FONT}`, style: 'neon', glowColor: '#f43f5e', maxW: 294, depth: 3 });
      ctx.fillStyle = '#fda4af'; ctx.font = `600 12.5px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, sub, 294), 0, 86 + bob);
      ctx.restore();
      return { w: 356, h: 262 };
    }

    // 19. CRYSTAL SAVE — Prisma vertical octogonal cristalino
    if (id === 'crystal-save') {
      drawChamferedPanel(ctx, -123, -128 + bob, 246, 256, 30, { alpha: 0.20, accent: '#38bdf8', doubleBorder: true, depth: 7 });
      draw3DBookmark(ctx, 0, -40 + bob, 70, 102, { crystal: true, color: '#38bdf8' });
      drawSparkle4(ctx, -64, -76 + bob, 9, '#e0f2fe', 0.85, lp * 2);
      drawSparkle4(ctx, 68, -20 + bob, 8, '#c084fc', 0.85, -lp * 2);
      draw3DText(ctx, title, 0, 56 + bob, { font: `900 17px ${TEXT_FONT}`, maxW: 210, depth: 3, accent: '#38bdf8' });
      ctx.fillStyle = '#e0f2fe'; ctx.font = `600 11.5px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, sub, 210), 0, 86 + bob);
      ctx.restore();
      return { w: 270, h: 280 };
    }

    // 20. HOLOGRAM REPOST — ZERO BOX! Proyector + cono de luz + esquinas abiertas
    if (id === 'hologram-repost') {
      draw3DEllipseRing(ctx, 0, 16, 82, 18, 0, '#22d3ee', 3, '#22d3ee');
      const cone = ctx.createLinearGradient(0, 16, 0, -108);
      cone.addColorStop(0, 'rgba(34,211,238,0.34)'); cone.addColorStop(1, 'rgba(168,85,247,0.02)');
      ctx.fillStyle = cone;
      ctx.beginPath(); ctx.moveTo(-78, 16); ctx.lineTo(78, 16); ctx.lineTo(124, -108); ctx.lineTo(-124, -108); ctx.closePath(); ctx.fill();
      draw3DRepostLoop(ctx, 0, -48 + bob, 54, lp * 2.2, { holo: true, color: '#22d3ee' });
      drawCornerBrackets(ctx, -178, 34, 356, 76, 18, '#22d3ee', 2.4);
      draw3DText(ctx, title, 0, 58, { font: `900 22px ${TEXT_FONT}`, glowColor: '#22d3ee', maxW: 320, depth: 3, accent: '#22d3ee' });
      ctx.fillStyle = '#a5f3fc'; ctx.font = `600 12.5px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, sub, 320), 0, 90);
      ctx.restore();
      return { w: 380, h: 245 };
    }

    // 21. LIQUID COMMENT — Tarjeta de chat 3D estilo Apple/iOS Liquid-Glass limpia y nítida
    if (id === 'liquid-comment') {
      const w = 388, h = 96, x = -w / 2, y = -h / 2 + bob;
      drawFrostedGlass(ctx, x, y, w, h, 28, { alpha: 0.34, c1: '#38bdf8', c2: '#a855f7', borderWidth: 1.8, sweepP: (lp * 0.45) % 1.5 });
      // Cola curva sutil de burbuja de chat en esquina inferior izquierda
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.beginPath();
      ctx.moveTo(x + 26, y + h - 2);
      ctx.quadraticCurveTo(x + 18, y + h + 16, x + 8, y + h + 14);
      ctx.quadraticCurveTo(x + 28, y + h + 6, x + 44, y + h - 1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Cápsula interna de escritura con 3 esferas 3D
      draw3DCard(ctx, x + 16, y + h / 2 - 20, 74, 40, 20, { style: 'obsidian', accent: '#38bdf8', depth: 4, borderColor: 'rgba(255,255,255,0.28)' });
      const dotCols = ['#38bdf8', '#c084fc', '#ffffff'];
      for (let i = 0; i < 3; i++) {
        draw3DSphere(ctx, x + 33 + i * 20, y + h / 2 + Math.sin(lp * 7.2 - i * 0.9) * 4.5, 5.5, dotCols[i], '#ffffff', '#1e1b4b');
      }

      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      draw3DText(ctx, title, x + 104, y + 34, { font: `900 18.5px ${TEXT_FONT}`, align: 'left', maxW: 190, depth: 2, accent: '#38bdf8' });
      ctx.fillStyle = '#dbeafe'; ctx.font = `600 12px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, sub, 190), x + 104, y + 63);

      draw3DButton(ctx, x + w - 92, y + h / 2 - 16, 76, 32, 16, { color: '#6366f1', depth: 4, glow: true, label: value || 'COMENTAR', font: `800 10.5px ${TEXT_FONT}` });
      ctx.restore();
      return { w: 405, h: 132 };
    }

    // 22. 3D SUBSCRIBE — Botón mecánico 3D independiente con extrusión de 16px (sin tarjeta)
    if (id === '3d-subscribe') {
      const clickT = 0.56, clicked = t >= clickT, press = clicked && t < clickT + 0.16 ? 1 : 0;
      const col = clicked ? '#16a34a' : '#e11d48';
      drawFloatingFloorGlow(ctx, 0, 62, 165, 18, col, 0.45);
      draw3DPlayButton(ctx, 0, -24 + bob, 316, 98, press, { color: col, depth: 16 });
      draw3DText(ctx, clicked ? '✓ SUSCRIPTO' : title, 0, 56 + bob, { font: `900 24px ${TEXT_FONT}`, maxW: 350, depth: 4, accent: col });
      ctx.fillStyle = '#e2e8f0'; ctx.font = `600 13px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, sub, 340), 0, 88 + bob);
      ctx.restore();
      return { w: 375, h: 215 };
    }

    // 23. NEON BELL — Medallón circular cyber-neón cian/magenta
    if (id === 'neon-bell') {
      const swing = Math.sin(lp * 18) * 0.22 * Math.max(0.2, 1 - t * 0.65);
      drawCircularMedallion(ctx, 0, -34 + bob, 82, { color: '#22d3ee', color2: '#f472b6', alpha: 0.20, rot: -lp * 1.1 });
      draw3DBell(ctx, 0, -34 + bob, 90, swing, { neon: true, color: '#f472b6' });
      draw3DText(ctx, title, 0, 74 + bob, { font: `900 21px ${TEXT_FONT}`, glowColor: '#22d3ee', maxW: 340, depth: 3 });
      ctx.fillStyle = '#a5f3fc'; ctx.font = `600 12.5px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, sub, 340), 0, 102 + bob);
      ctx.restore();
      return { w: 365, h: 250 };
    }

    // 24. FLOATING LINK — Cápsula levitante transparente con sombra reactiva en el suelo
    if (id === 'floating-link') {
      const floatY = Math.sin(lp * 3.4) * 11, shScale = 1 - floatY * 0.016;
      ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath(); ctx.ellipse(0, 68, 122 * shScale, 12 * shScale, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      drawFrostedGlass(ctx, -183, -46 + floatY, 366, 78, 39, { alpha: 0.22, c1: '#38bdf8', c2: '#a855f7', sweepP: (lp * 0.45) % 1.5 });
      draw3DChainLink(ctx, -126, -7 + floatY, 34, 0, { color: '#38bdf8' });
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      draw3DText(ctx, title, -76, -16 + floatY, { font: `900 18px ${TEXT_FONT}`, align: 'left', maxW: 235, depth: 2, accent: '#38bdf8' });
      ctx.fillStyle = '#bae6fd'; ctx.font = `600 12px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, `${sub} · ${value}`, 235), -76, 12 + floatY);
      ctx.restore();
      return { w: 390, h: 175 };
    }

    // 25. COSMIC SWIPE — ZERO BOX! Nebulosa + chevrones plasma + línea luminosa
    if (id === 'cosmic-swipe') {
      drawFloatingFloorGlow(ctx, 0, 74, 150, 22, '#818cf8', 0.5);
      for (let i = 0; i < 3; i++) {
        const wv = ((lp * 2.1 + i * 0.33) % 1);
        ctx.save(); ctx.globalAlpha *= Math.sin(wv * Math.PI);
        draw3DChevron(ctx, 0, 20 - wv * 118, 86 - i * 10, 36, i % 2 ? '#38bdf8' : '#f472b6', 6, true);
        ctx.restore();
      }
      draw3DText(ctx, title, 0, 56 + bob, { font: `900 25px ${TEXT_FONT}`, glowColor: '#818cf8', maxW: 350, depth: 4 });
      ctx.fillStyle = '#c7d2fe'; ctx.font = `700 13px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, sub, 340), 0, 88 + bob);
      ctx.restore();
      return { w: 375, h: 235 };
    }

    // 26. GLASS FOLLOW CARD — Tarjeta vertical alta cristalina centrada
    if (id === 'glass-follow-card') {
      const w = 286, h = 266, x = -w / 2, y = -h / 2 + bob;
      drawFrostedGlass(ctx, x, y, w, h, 32, { alpha: 0.22, c1: '#d62976', c2: '#38bdf8', sweepP: (lp * 0.4) % 1.5 });
      ctx.save(); ctx.translate(0, y + 62); ctx.rotate(lp * 1.4);
      ctx.strokeStyle = metallicGrad(ctx, -38, -38, 38, 38, [[0, '#feda75'], [0.5, '#d62976'], [1, '#4f5bd5']]);
      ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      draw3DSphere(ctx, 0, y + 62, 30, '#38bdf8', '#ffffff', '#1e1b4b');
      draw3DText(ctx, value || '@tuusuario', 0, y + 118, { font: `900 19px ${TEXT_FONT}`, maxW: 246, depth: 3, accent: '#d62976' });
      ctx.fillStyle = '#ffffff'; ctx.font = `800 14px ${TEXT_FONT}`; ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, title, 246), 0, y + 146);
      ctx.fillStyle = '#cbd5e1'; ctx.font = `600 11.5px ${TEXT_FONT}`;
      ctx.fillText(fitText(ctx, sub, 246), 0, y + 170);
      draw3DButton(ctx, -108, y + 196, 216, 40, 20, { color: '#d62976', depth: 5, glow: true, label: `SEGUIR · ${badge}`, font: `800 12.5px ${TEXT_FONT}` });
      ctx.restore();
      return { w: 310, h: 290 };
    }

    // 27. MAGNETIC CTA — Cápsula delgada obsidiana/oro con partículas magnéticas (sin curva exterior amarilla)
    const w = 416, h = 86, x = -w / 2, y = -h / 2 + bob;
    for (let i = 0; i < 8; i++) {
      const mp = ((lp * 0.9 + i * 0.125) % 1), ang = (i / 8) * Math.PI * 2, dist = 215 * (1 - mp * mp);
      draw3DSphere(ctx, Math.cos(ang) * dist, Math.sin(ang) * dist * 0.42, 4, '#facc15', '#ffffff', '#78350f');
    }
    drawFrostedGlass(ctx, x, y, w, h, 43, { alpha: 0.54, c1: '#f59e0b', c2: '#fde047', borderColor: '#facc15', borderWidth: 1.8, sweepP: (lp * 0.48) % 1.5 });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    draw3DText(ctx, title, x + 28, y + 32, { font: `900 19px ${TEXT_FONT}`, align: 'left', maxW: 232, depth: 2, style: 'gold' });
    ctx.fillStyle = '#fef3c7'; ctx.font = `600 12px ${TEXT_FONT}`;
    ctx.fillText(fitText(ctx, sub, 232), x + 28, y + 58);
    draw3DButton(ctx, x + w - 126, y + h / 2 - 19, 108, 38, 19, { color: '#f59e0b', depth: 5, glow: true, label: value || 'UNIRME', font: `800 12.5px ${TEXT_FONT}` });
    ctx.restore();
    return { w: 455, h: 135 };
  }

  /* ---------- Renderizadores 3D: 12 Modelos Cinematic FX ---------- */

  function renderCinematicFX(ctx, fx, lp, dur, pal) {
    const m = byId[fx.preset] || {};
    const d = m.defaults || {};
    const id = m.id || 'cinematic-headline';
    const t = clamp(lp / Math.max(0.01, dur), 0, 1);
    const intro = easeOutBack(Math.min(1, t / 0.22));
    const out = t > 0.85 ? 1 - easeOutCubic((t - 0.85) / 0.15) : 1;
    const reveal = easeOutCubic(clamp((t - 0.08) / 0.38, 0, 1));
    const title = String(fx.title ?? d.title ?? '');
    const sub = String(fx.subtitle ?? d.subtitle ?? '');
    const value = String(fx.value ?? d.value ?? '');
    const badge = String(fx.badge ?? d.badge ?? '');
    const accent = id === 'golden-logo-reveal' ? '#facc15' : (pal.accent || '#e8743b');
    const W = 480, H = 290;

    ctx.save();
    ctx.globalAlpha *= out;
    ctx.translate(0, (1 - intro) * 28);
    ctx.scale(0.76 + 0.24 * intro, 0.76 + 0.24 * intro);

    const drawPureSubAndKey = (subCol, keyCol, fontSub, fontKey, ySub = 26, yKey = 64) => {
      if (badge) {
        ctx.fillStyle = keyCol;
        ctx.font = `800 11px ${MONO_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(fitText(ctx, `✦ ${badge.toUpperCase()}`, 320), 0, -68);
      }
      if (sub) {
        ctx.fillStyle = subCol;
        ctx.font = fontSub || `600 15px ${TEXT_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(fitText(ctx, sub, 430), 0, ySub);
      }
      if (value) {
        draw3DText(ctx, value.toUpperCase(), 0, yKey, {
          font: fontKey || `900 20px ${TEXT_FONT}`,
          depth: 3,
          maxW: 390,
          accent: keyCol,
          color: keyCol,
          glowColor: rgba(keyCol, 0.55)
        });
      }
    };

    // 28. PARTICLE REVEAL — Unbounded 3D + partículas espirales sin caja
    if (id === 'particle-reveal') {
      const coalesce = easeOutCubic(clamp(t / 0.44, 0, 1));
      drawFloatingFloorGlow(ctx, 0, 62, 190, 20, accent, 0.35);
      for (let i = 0; i < 90; i++) {
        const a = i * 2.399 + lp * 0.9, r = (1 - coalesce * 0.74) * (50 + ((i * 41) % 195));
        draw3DSphere(ctx, Math.cos(a) * r, -16 + Math.sin(a) * r * 0.44, 2 + (i % 3) * 1.1, i % 2 ? accent : '#38bdf8', '#ffffff', '#0f172a');
      }
      draw3DText(ctx, title, 0, -22, { font: `900 40px "Unbounded","Syne",sans-serif`, depth: 7, maxW: 450, accent, glowColor: rgba(accent, 0.7) });
      ctx.strokeStyle = rgba(accent, 0.7); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-140 * reveal, 4); ctx.lineTo(140 * reveal, 4); ctx.stroke();
      drawPureSubAndKey('#e2e8f0', '#7dd3fc', `600 14.5px ${TEXT_FONT}`, `900 18px "Unbounded",sans-serif`, 28, 62);
    }
    // 29. ENERGY IMPACT — Anton 52px impacto 3D condensado + ondas de choque sin caja
    else if (id === 'energy-impact') {
      const jolt = t > 0.14 && t < 0.34 ? Math.sin(lp * 48) * (1 - (t - 0.14) / 0.2) * 8 : 0;
      ctx.translate(jolt, jolt * 0.5);
      for (let i = 0; i < 4; i++) {
        const rp = clamp(reveal * 1.2 - i * 0.16, 0, 1);
        draw3DEllipseRing(ctx, 0, -14, 34 + rp * 205, 16 + rp * 82, -0.08, rgba(accent, 1 - rp * 0.75), 3.5 - i * 0.5, accent);
      }
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2, d1 = 28 + reveal * 185;
        drawSparkle4(ctx, Math.cos(a) * d1, -14 + Math.sin(a) * d1 * 0.48, 7 * (1 - reveal * 0.4), '#fde047', 1 - reveal * 0.5, lp * 2);
      }
      draw3DText(ctx, title, 0, -20, { font: `400 52px "Anton","Archivo Black",sans-serif`, depth: 8, maxW: 455, accent, glowColor: rgba(accent, 0.85) });
      drawPureSubAndKey('#fef3c7', '#facc15', `700 15px ${TEXT_FONT}`, `400 24px "Anton",sans-serif`, 28, 66);
    }
    // 30. HOLOGRAPHIC HUD — Space Grotesk holográfico con esquinas abiertas + láser (sin caja)
    else if (id === 'holographic-hud') {
      drawCornerBrackets(ctx, -225, -86, 450, 176, 22, '#22d3ee', 2.4);
      ctx.save(); ctx.strokeStyle = 'rgba(34,211,238,0.28)'; ctx.lineWidth = 1.8; ctx.setLineDash([10, 8]); ctx.rotate(lp * 0.7);
      ctx.beginPath(); ctx.arc(0, -10, 84, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      const sy = -76 + ((lp * 0.9) % 1) * 156;
      ctx.strokeStyle = 'rgba(34,211,238,0.75)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-215, sy); ctx.lineTo(215, sy); ctx.stroke();
      draw3DText(ctx, title, 0, -20, { font: `700 38px "Space Grotesk","JetBrains Mono",monospace`, style: 'neon', depth: 5, maxW: 430, glowColor: '#22d3ee' });
      drawPureSubAndKey('#a5f3fc', '#22d3ee', `600 14px ${MONO_FONT}`, `700 17px "Space Grotesk",monospace`, 24, 58);
    }
    // 31. CHROME TYPOGRAPHY — Syne 44px cromo líquido puro sin caja
    else if (id === 'chrome-typography') {
      const shift = Math.sin(lp * 2.2) * 0.25;
      drawFloatingFloorGlow(ctx, 0, 72, 200, 18, '#94a3b8', 0.35);
      draw3DText(ctx, title, 0, -22, { font: `800 44px "Syne","Unbounded",sans-serif`, style: 'chrome', depth: 8, maxW: 450, glowColor: 'rgba(226,232,240,0.45)', shift });
      drawSparkle4(ctx, -165 + reveal * 330, -44, 12, '#ffffff', 0.9, lp * 2.5);
      drawSparkle4(ctx, 155 - reveal * 310, 0, 9, '#bae6fd', 0.8, -lp * 2);
      drawPureSubAndKey('#e2e8f0', '#f8fafc', `600 14.5px ${TEXT_FONT}`, `800 20px "Syne",sans-serif`, 28, 64);
    }
    // 32. ELECTRIC STREAK — Righteous 44px con rayos de plasma cruzando las letras
    else if (id === 'electric-streak') {
      for (let b = 0; b < 2; b++) {
        ctx.save(); ctx.strokeStyle = b === 0 ? accent : '#38bdf8'; ctx.shadowColor = b === 0 ? accent : '#38bdf8'; ctx.shadowBlur = 18; ctx.lineWidth = b === 0 ? 4.2 : 2.4;
        ctx.beginPath();
        for (let i = 0; i <= 26; i++) {
          const q = i / 26; if (q > reveal) break;
          const lx = -228 + q * 456, ly = (b ? 14 : -48) + Math.sin(i * 2.9 + lp * 16 + b * 2) * 16;
          if (i === 0) ctx.moveTo(lx, ly); else ctx.lineTo(lx, ly);
        }
        ctx.stroke(); ctx.restore();
      }
      draw3DText(ctx, title, 0, -20, { font: `400 44px "Righteous","Archivo Black",sans-serif`, style: 'neon', depth: 6, maxW: 445, glowColor: '#38bdf8' });
      drawPureSubAndKey('#bae6fd', '#38bdf8', `600 14.5px ${TEXT_FONT}`, `400 22px "Righteous",sans-serif`, 28, 64);
    }
    // 33. PORTAL REVEAL — Outfit 44px saliendo de vórtice 3D sin caja
    else if (id === 'portal-reveal') {
      for (let i = 0; i < 5; i++) {
        draw3DEllipseRing(ctx, 0, -10, (185 - i * 26) * reveal, (78 - i * 11) * reveal, lp * (i % 2 ? 0.5 : -0.4), i % 2 ? accent : '#38bdf8', 3.4 - i * 0.4, accent);
      }
      for (let i = 0; i < 18; i++) {
        const a = lp * 2.4 + i * 0.349;
        drawSparkle4(ctx, Math.cos(a) * 168 * reveal, -10 + Math.sin(a) * 72 * reveal, 6, '#fde047', 0.85, lp * 3);
      }
      draw3DText(ctx, title, 0, -20, { font: `900 42px "Outfit","Montserrat",sans-serif`, depth: 7, maxW: 445, accent, glowColor: rgba(accent, 0.75) });
      drawPureSubAndKey('#e2e8f0', '#fde047', `600 14.5px ${TEXT_FONT}`, `900 20px "Outfit",sans-serif`, 26, 62);
    }
    // 34. GLITCH TRANSMISSION — JetBrains Mono RGB split puro sin caja
    else if (id === 'glitch-transmission') {
      const spike = Math.pow(Math.abs(Math.sin(lp * 7.5)), 12), off = spike * 10;
      const fnt = `800 38px "JetBrains Mono","Space Grotesk",monospace`;
      if (off > 0.5) {
        draw3DText(ctx, title, -off, -22, { font: fnt, color: '#22d3ee', depth: 2, maxW: 445, rimColor: false });
        draw3DText(ctx, title, off, -20, { font: fnt, color: '#f43f5e', depth: 2, maxW: 445, rimColor: false });
      }
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = rgba(i % 2 ? '#22d3ee' : '#f43f5e', 0.28 + spike * 0.45);
        ctx.fillRect(-200 + Math.sin(i * 4 + lp * 18) * 35, -54 + i * 22, 115 + (i % 3) * 45, 2.5);
      }
      draw3DText(ctx, title, 0, -21, { font: fnt, style: 'neon', depth: 4, maxW: 445, glowColor: '#22d3ee' });
      drawPureSubAndKey('#a5f3fc', '#f43f5e', `600 13.5px ${MONO_FONT}`, `800 18px "JetBrains Mono",monospace`, 24, 58);
    }
    // 35. SPOTLIGHT REVEAL — Cinzel 42px teatral bajo focos volumétricos sin caja
    else if (id === 'spotlight-reveal') {
      const sx1 = -160 + reveal * 320, g1 = ctx.createRadialGradient(sx1, -12, 4, sx1, -12, 195);
      g1.addColorStop(0, 'rgba(255,255,255,0.36)'); g1.addColorStop(0.5, rgba(accent, 0.14)); g1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g1; ctx.fillRect(-240, -145, 480, 290);
      for (let i = 0; i < 16; i++) draw3DSphere(ctx, Math.sin(i * 1.9 + lp) * 180, Math.cos(i * 2.3 + lp * 0.7) * 90, 2.5, '#fef08a', '#ffffff', '#0f172a');
      draw3DText(ctx, title, 0, -20, { font: `800 42px "Cinzel","Playfair Display",serif`, depth: 7, maxW: 445, accent, glowColor: 'rgba(255,255,255,0.45)' });
      drawPureSubAndKey('#fef3c7', '#fde047', `600 14.5px ${TEXT_FONT}`, `800 19px "Cinzel",serif`, 26, 62);
    }
    // 36. SHOCKWAVE — Archivo Black 46px explosivo + ondas elípticas sin caja
    else if (id === 'shockwave') {
      for (let i = 0; i < 5; i++) {
        const rp = clamp(reveal * 1.25 - i * 0.14, 0, 1);
        draw3DEllipseRing(ctx, 0, -12, 30 + rp * 215, 16 + rp * 94, i * 0.08, rgba(i % 2 ? accent : '#38bdf8', 1 - rp * 0.8), 3.4, accent);
      }
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2, r = 36 + reveal * 190;
        draw3DSphere(ctx, Math.cos(a) * r, -12 + Math.sin(a) * r * 0.48, 3 + (i % 3), accent, '#ffffff', '#0f172a');
      }
      draw3DText(ctx, title, 0, -20, { font: `400 46px "Archivo Black","Anton",sans-serif`, depth: 8, maxW: 450, accent, glowColor: rgba(accent, 0.85) });
      drawPureSubAndKey('#e2e8f0', '#38bdf8', `700 14.5px ${TEXT_FONT}`, `400 22px "Archivo Black",sans-serif`, 28, 64);
    }
    // 37. DATA STREAM — JetBrains Mono con lluvia Matrix translúcida sin caja
    else if (id === 'data-stream') {
      ctx.save(); ctx.font = `700 11px ${MONO_FONT}`; ctx.textAlign = 'center';
      for (let col = 0; col < 13; col++) {
        for (let row = 0; row < 5; row++) {
          const yy = -86 + ((row * 38 + lp * 95 + col * 19) % 175);
          ctx.fillStyle = row === 0 ? 'rgba(187,247,208,0.65)' : 'rgba(34,197,94,0.28)';
          ctx.fillText(String((col * 7 + row * 3 + Math.floor(lp * 6)) % 10), -204 + col * 34, yy);
        }
      }
      ctx.restore();
      draw3DText(ctx, title, 0, -20, { font: `700 38px "JetBrains Mono",monospace`, style: 'neon', depth: 5, maxW: 440, glowColor: '#22c55e' });
      drawPureSubAndKey('#bbf7d0', '#4ade80', `600 13.5px ${MONO_FONT}`, `700 18px "JetBrains Mono",monospace`, 24, 58);
    }
    // 38. GOLDEN LOGO REVEAL — Bodoni Moda 46px oro metálico + corona diamante sin caja
    else if (id === 'golden-logo-reveal') {
      draw3DEllipseRing(ctx, 0, -8, 152, 60, 0.12, rgba('#facc15', 0.6), 2.5, '#facc15');
      draw3DEllipseRing(ctx, 0, -8, 126, 48, -0.14, rgba('#fef08a', 0.4), 1.8, '#f59e0b');
      draw3DDiamondCrest(ctx, 0, -98, 20, lp * 0.8, '#facc15');
      for (let i = 0; i < 28; i++) {
        const a = i * 2.399 + lp * 0.6, r = 45 + ((i * 31) % 165);
        drawSparkle4(ctx, Math.cos(a) * r, -8 + Math.sin(a) * r * 0.52, 5 + (i % 3) * 2, '#fef08a', 0.75, lp * 2);
      }
      draw3DText(ctx, title, 0, -18, { font: `900 44px "Bodoni Moda","Cinzel",serif`, style: 'gold', depth: 7, maxW: 445, glowColor: 'rgba(250,204,21,0.55)', shift: Math.sin(lp * 2) * 0.22 });
      drawPureSubAndKey('#fef3c7', '#fde047', `600 14.5px ${TEXT_FONT}`, `900 20px "Bodoni Moda",serif`, 28, 64);
    }
    // 39. CINEMATIC HEADLINE — Bebas Neue 56px IMAX anamórfico sin caja
    else {
      const zPush = 1 + t * 0.08;
      ctx.scale(zPush, zPush);
      const fl = ctx.createLinearGradient(-240, -18, 240, -18);
      fl.addColorStop(0, 'rgba(56,189,248,0)'); fl.addColorStop(0.5, rgba(accent, 0.55)); fl.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = fl; ctx.fillRect(-240, -21, 480, 5);
      ctx.strokeStyle = rgba(accent, 0.85); ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-185 * reveal, -54); ctx.lineTo(185 * reveal, -54); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-185 * reveal, 46); ctx.lineTo(185 * reveal, 46); ctx.stroke();
      draw3DText(ctx, title, 0, -16, { font: `400 54px "Bebas Neue","Oswald",sans-serif`, style: 'chrome', depth: 7, maxW: 455, glowColor: rgba(accent, 0.5), shift: Math.sin(lp * 1.8) * 0.18 });
      drawPureSubAndKey('#e2e8f0', accent, `600 14px ${TEXT_FONT}`, `400 24px "Bebas Neue",sans-serif`, 24, 72);
    }

    ctx.restore();
    return { w: W, h: H };
  }

  function renderExternalWidget(ctx, fx, lp, dur, pal) {
    const w = 430, h = 250, x = -w / 2, y = -h / 2;
    const enter = easeOutBack(clamp(lp / 0.42, 0, 1));
    ctx.save();
    ctx.translate(0, (1 - enter) * 32);
    draw3DCard(ctx, x, y, w, h, 26, { style: 'cream', accent: pal.accent, depth: 9 });
    ctx.fillStyle = pal.accent;
    roundRectPath(ctx, x, y, w, 52, [26, 26, 0, 0]);
    ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `800 14px ${TEXT_FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(String(fx.badge || 'MENSAJE NUEVO').slice(0, 22), x + 22, y + 26);
    ctx.fillStyle = '#111827'; ctx.font = `800 20px ${TEXT_FONT}`;
    ctx.fillText(fitText(ctx, String(fx.title || '¿Cómo funciona?'), w - 44), x + 22, y + 88);
    const bubbles = [fx.subtitle || 'Te explico en un mensaje', fx.value || 'Quiero recibir información'];
    bubbles.forEach((txt, i) => {
      const yy = y + 118 + i * 48;
      ctx.fillStyle = i ? pal.accent : '#e5e7eb';
      roundRectPath(ctx, i ? x + 116 : x + 20, yy, i ? w - 140 : w - 80, 34, 17);
      ctx.fill();
      ctx.fillStyle = i ? '#fff' : '#374151';
      ctx.font = `700 13px ${TEXT_FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(fitText(ctx, String(txt), i ? w - 172 : w - 112), i ? x + 136 : x + 38, yy + 17);
    });
    ctx.restore();
    return { w, h };
  }

  // Widgets externos (textos animados, elásticos…) que el autopiloto puede usar como titular.
  const AUTO_HEADLINE = [];
  function registerWidget(spec = {}) {
    const id = String(spec.id || `external-${Date.now().toString(36)}`).replace(/[^a-z0-9_-]/gi, '-');
    const item = {
      id, icon: spec.icon || '🧩', label: spec.label || 'Widget importado', desc: spec.desc || 'Widget externo convertido a Motion Studio', category: spec.category || 'Importados',
      defaultX: Number(spec.defaultX) || .5, defaultY: Number(spec.defaultY) || .42, defaultDur: Number(spec.defaultDur) || 3.2, defaultScale: Number(spec.defaultScale) || .92,
      externalWidget: spec.render ? undefined : (spec.externalWidget || {}), render: typeof spec.render === 'function' ? spec.render : undefined,
      motionScene: Boolean(spec.motionScene), autoHeadline: Boolean(spec.autoHeadline), defaults: { title: '¿Cómo funciona?', subtitle: 'Te explico en un mensaje', value: 'QUIERO INFO', badge: 'MENSAJE NUEVO', theme: 'dark', ...(spec.defaults || {}) }
    };
    byId[id] = item;
    if (item.autoHeadline && !AUTO_HEADLINE.includes(id)) AUTO_HEADLINE.push(id);
    const ix = CATALOG.findIndex(x => x.id === id);
    if (ix >= 0) CATALOG[ix] = item; else CATALOG.push(item);
    return item;
  }

  /* ---------- API principal de dibujo ---------- */

  function draw(ctx, fx, t, W = 540, H = 960, accent = '#e8743b') {
    if (!fx || !fx.preset) return null;
    const start = Number(fx.start) || 0;
    const dur = Math.max(0.4, Number(fx.duration) || 3);
    const end = start + dur;
    if (t < start || t >= end) return null;

    const lp = t - start;
    const inP = clamp(lp / 0.36, 0, 1);
    const outP = clamp((end - t) / 0.26, 0, 1);
    const alpha = Math.min(clamp(inP * 2.2, 0, 1), outP);
    const enterScale = inP < 1 ? (0.82 + 0.18 * easeOutBack(inP)) : (outP < 1 ? (0.94 + 0.06 * outP) : 1);

    const pal = paletteFor(fx.theme || 'cream', accent);

    if (fx.preset === 'ambient-particles') {
      ctx.save();
      ctx.globalAlpha = alpha;
      renderAmbientParticles(ctx, fx, lp, dur, pal, W, H);
      ctx.restore();
      return null;
    }

    const p = byId[fx.preset];
    const S = (W / 540) * clamp(Number(fx.scale) || 1, 0.4, 2.5);
    const px = W * (Number.isFinite(Number(fx.x)) ? Number(fx.x) : (p?.defaultX ?? 0.5)) + (Number(fx.dx) || 0);
    const py = H * (Number.isFinite(Number(fx.y)) ? Number(fx.y) : (p?.defaultY ?? 0.4)) + (Number(fx.dy) || 0);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(px, py);
    ctx.scale(S * enterScale, S * enterScale);

    let dim = { w: 360, h: 180 };
    switch (fx.preset) {
      case 'calendar-flip': dim = renderCalendarFlip(ctx, fx, lp, dur, pal); break;
      case 'goal-card': dim = renderGoalCard(ctx, fx, lp, dur, pal); break;
      case 'terminal-window': dim = renderTerminalWindow(ctx, fx, lp, dur, pal); break;
      case 'notif-burst': dim = renderNotifBurst(ctx, fx, lp, dur, pal); break;
      case 'stats-chart': dim = renderStatsChart(ctx, fx, lp, dur, pal); break;
      case 'comment-dm': dim = renderCommentDm(ctx, fx, lp, dur, pal); break;
      case 'approval-modal': dim = renderApprovalModal(ctx, fx, lp, dur, pal); break;
      case 'timeline-card': dim = renderTimelineCard(ctx, fx, lp, dur, pal); break;
      case 'magnifier-scan': dim = renderMagnifierScan(ctx, fx, lp, dur, pal); break;
      case 'cta-typewriter': dim = renderCtaTypewriter(ctx, fx, lp, dur, pal); break;
      case 'script-rewrite': dim = renderScriptRewrite(ctx, fx, lp, dur, pal); break;
      case 'emoji-3d-reaction': dim = renderEmoji3d(ctx, fx, lp, dur, pal, false); break;
      case 'emoji-3d-orbit': dim = renderEmoji3d(ctx, fx, lp, dur, pal, true); break;
      case 'glass-metric': dim = renderGlassMetric(ctx, fx, lp, dur, pal); break;
      case 'chat-stack-pro': dim = renderChatStack(ctx, fx, lp, dur, pal); break;
      case 'social-proof-card': dim = renderChatStack(ctx, fx, lp, dur, pal); break;
      case 'dm-conversation': dim = renderChatStack(ctx, fx, lp, dur, pal); break;
      case 'magnifier-alert': dim = renderMagnifierScan(ctx, fx, lp, dur, pal); break;
      case 'reaction-burst': dim = renderEmoji3d(ctx, fx, lp, dur, pal, false); break;
      case 'growth-curve': dim = renderStatsChart(ctx, fx, lp, dur, pal); break;
      case 'loss-alert': dim = renderStatsChart(ctx, { ...fx, badge: fx.badge || 'ALERTA' }, lp, dur, { ...pal, bad: '#ef4444', accent: '#ef4444' }); break;
      case 'gain-counter': dim = renderGoalCard(ctx, fx, lp, dur, pal); break;
      case 'promo-offer': dim = renderGoalCard(ctx, fx, lp, dur, pal); break;
      case 'chat-simulated': dim = renderChatStack(ctx, fx, lp, dur, pal); break;
      case 'warning-banner': dim = renderChatStack(ctx, fx, lp, dur, { ...pal, accent: '#f59e0b' }); break;
      default:
        if (typeof p?.render === 'function') dim = p.render(ctx, fx, lp, dur, pal) || dim;
        else if (p?.socialCta) dim = renderSocialCTA(ctx, fx, lp, dur, pal);
        else if (p?.cinematicFx) dim = renderCinematicFX(ctx, fx, lp, dur, pal);
        else if (p?.externalWidget) dim = renderExternalWidget(ctx, fx, lp, dur, pal);
        break;
    }
    ctx.restore();

    const bw = dim.w * S;
    const bh = dim.h * S;
    return { x: px - bw / 2, y: py - bh / 2, w: bw, h: bh };
  }

  /* ---------- Generación automática inteligente por guion ---------- */

  function extractKeyword(cta, fallback = 'QUIERO') {
    const m = String(cta || '').match(/["“']([A-ZÁÉÍÓÚÑ0-9]{3,16})["”']/i)
      || String(cta || '').match(/coment[áa]\s+([A-ZÁÉÍÓÚÑ0-9]{3,16})/i);
    return (m && m[1] ? m[1] : fallback).toUpperCase();
  }

  function pickShortKeyword(row, fallback = 'CLAVE PRO') {
    const raw = String(row.badge || row.pillar || row.hook || row.solution || fallback)
      .replace(/[^\w\sáéíóúñÁÉÍÓÚÑ¡!¿?-]/g, ' ')
      .trim();
    const words = raw.split(/\s+/).filter(Boolean).slice(0, 3);
    const joined = words.join(' ').toUpperCase();
    return (joined || fallback).slice(0, 26);
  }

  /* ---------- Favoritos y variedad entre reels del lote ---------- */
  const FAV_KEY = 'reels-motion-favorites-v1';
  const favs = new Set((() => {
    try { const v = JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; }
  })());
  function toggleFavorite(id) {
    if (!byId[id]) return false;
    if (favs.has(id)) favs.delete(id); else favs.add(id);
    try { localStorage.setItem(FAV_KEY, JSON.stringify([...favs])); } catch (_) {}
    try { window.dispatchEvent(new CustomEvent('reels-motion-favorites-changed')); } catch (_) {}
    return favs.has(id);
  }
  const isFavorite = id => favs.has(id);

  // Modelos sobrios: se leen rápido y quedan bien en cualquier rubro.
  const SIMPLE_HEADLINE = ['warning-banner', 'emoji-3d-reaction', 'magnifier-alert', 'reaction-burst', 'script-rewrite', 'emoji-3d-orbit'];
  const CTA_CATEGORIES = /Conversi|Interacci|Compartir|Promoci/;
  function slotOf(id) {
    const c = byId[id];
    if (!c) return '';
    if (c.socialCta || CTA_CATEGORIES.test(c.category || '') || id === 'comment-dm' || id === 'ms-keyword-cta') return 'cta';
    if (c.category === 'Ambiente') return '';
    return 'headline';
  }
  // Últimos modelos usados: el siguiente reel del lote elige otro para que no salgan todos iguales.
  const recentPicks = [];
  function choose(pool, slot, rnd, useFavs = true) {
    const base = pool.filter(id => byId[id]);
    const recent = new Set(recentPicks.slice(-6));
    const notRecent = list => list.filter(id => !recent.has(id));
    let list = [];
    if (useFavs) {
      const favPool = notRecent([...favs].filter(id => slotOf(id) === slot));
      const matching = favPool.filter(id => base.includes(id));
      // Favorito que encaja con el guion: casi siempre. Favorito de otro contexto: a veces, sin forzarlo.
      if (matching.length && rnd() < 0.85) list = matching;
      else if (favPool.length && rnd() < (slot === 'cta' ? 0.45 : 0.6)) list = favPool;
    }
    if (!list.length) list = notRecent(base);
    if (!list.length) list = base;
    const pick = list[Math.floor(rnd() * list.length) % list.length];
    recentPicks.push(pick);
    if (recentPicks.length > 24) recentPicks.splice(0, recentPicks.length - 24);
    return pick;
  }

  function pickContextualCTA(text, rnd) {
    const t = String(text || '').toLowerCase();
    let pool;
    if (/guard|save|despu[ée]s|volv[eé]/.test(t)) {
      pool = ['crystal-save', 'save-this'];
    } else if (/coment|palabra|escrib|\bdm\b|env[ií]o|te paso|quiero|respond|contanos|contame/.test(t)) {
      // "Comentá PALABRA" solo si el guion pide comentar una palabra concreta (si no, mostraría una inventada)
      const hasKw = /[Cc]oment[áa]\s+(?:la\s+palabra\s+)?["“«']?[A-ZÁÉÍÓÚÑ0-9]{3,}(?![a-záéíóúñ])/.test(String(text || '').replace(/^.*?(?=[Cc]oment)/, ''));
      pool = hasKw ? ['ms-keyword-cta', 'liquid-comment', 'comment-dm', 'cta-typewriter', 'ms-keyword-cta'] : ['liquid-comment', 'comment-below', 'cta-typewriter'];
    } else if (/compart|etiquet|envi[aá]selo|mand[aá]|amig|alguien|historia|repost/.test(t)) {
      pool = ['send-someone', 'share-friends', 'hologram-repost', 'repost-loop'];
    } else if (/segu|instagram|perfil|comunidad|cuenta/.test(t)) {
      pool = ['glass-follow', 'instagram-follow', 'glass-follow-card', 'follow-us'];
    } else if (/\blike\b|me gusta|coraz[oó]n|doble toque|apoy/.test(t)) {
      pool = ['explosive-like', 'neon-heart', 'double-tap', 'like-counter'];
    } else if (/suscrib|youtube|canal|campan|notific/.test(t)) {
      pool = ['3d-subscribe', 'subscribe', 'neon-bell', 'notification-bell'];
    } else if (/\blink\b|\bbio\b|enlace|\bweb\b|visit[aá]|desliz|swipe/.test(t)) {
      pool = ['floating-link', 'link-in-bio', 'cosmic-swipe', 'swipe-up'];
    } else if (/nuevo|estreno|lanzamiento|novedad/.test(t)) {
      pool = ['new-content', 'magnetic-cta'];
    } else {
      pool = ['magnetic-cta', 'glass-follow', 'crystal-save', 'save-this', 'comment-below', 'send-someone', 'liquid-comment', 'follow-us'];
    }
    const extra = (window.FabricaEntryFx?.ctaFor?.(t) || []).filter(id => byId[id]);
    return choose([...pool, ...extra], 'cta', rnd);
  }

  function pickContextualFontFx(text, style, rnd) {
    const t = `${text || ''} ${style || ''}`.toLowerCase();
    let pool;
    // Con límites de palabra: antes "ia" coincidía dentro de "diferencia" o "historia".
    if (/\b(tech|ia|ai|datos?|sistemas?|m[eé]tricas?|algoritmos?|c[oó]digo|automatiz\w*|cyber|software|app)\b/.test(t)) {
      pool = ['data-stream', 'holographic-hud', 'glitch-transmission', 'script-rewrite', 'magnifier-alert'];
    } else if (/\b(impacto|error(es)?|basta|romp\w*|stop|urgente|peligro|alerta|cuidado|ojo)\b/.test(t)) {
      pool = ['warning-banner', 'energy-impact', 'shockwave', 'magnifier-alert'];
    } else if (/\b(lujo|marca|premium|ventas?|dinero|[eé]xito|negocio|clientes?|precios?)\b/.test(t)) {
      pool = ['golden-logo-reveal', 'chrome-typography', 'spotlight-reveal', 'emoji-3d-orbit'];
    } else if (/\b(emoci\w*|sent\w*|ansiedad|bienestar|mente|calma|miedo|vos|te pasa|pov)\b/.test(t)) {
      pool = ['emoji-3d-reaction', 'reaction-burst', 'spotlight-reveal', 'cinematic-headline'];
    } else {
      pool = ['cinematic-headline', 'spotlight-reveal', 'portal-reveal', 'particle-reveal', ...SIMPLE_HEADLINE];
    }
    // Efectos de entrada/virales (text-fx3.js) que encajan con este guion: van primero y con más peso
    const fit = (window.FabricaEntryFx?.forContext?.(t) || []).filter(id => byId[id]).slice(0, 4);
    if (fit.length && rnd() < 0.6) return choose([...fit, ...fit, ...pool.slice(0, 2)], 'headline', rnd);
    return choose([...pool, ...fit, ...AUTO_HEADLINE.filter(id => byId[id])], 'headline', rnd);
  }

  function pickMidProofFx(text, rnd) {
    const t = String(text || '').toLowerCase();
    // Gráficos y contadores muestran un número: solo si hay una cifra comprobada del cliente (Biblia: no inventar)
    if (verifiedFigure() && /\d+%|\d{2,}|m[eé]trica|crec|resultado|meta|d[ií]a/.test(t)) {
      return choose(['stats-chart', 'glass-metric', 'goal-card'], 'headline', rnd, false);
    }
    // Antes metía "Activá la campanita" o "Doble toque" a mitad del reel: eran llamados a la acción
    // fuera de lugar que cortaban la explicación. El medio queda para reforzar la idea.
    return null;
  }

  // Contenido del guion convertido en escenas de Motion Studio (sin inventar datos)
  function motionScenesFromScript(row) {
    const out = {};
    const cap = t => { const x = String(t || '').trim().replace(/[.;]+$/, ''); return x.charAt(0).toUpperCase() + x.slice(1); };
    const sol = `${row.solution || ''} ${row.reveal || ''}`;
    const m = sol.match(/(\d)\s+pasos?[^:]*:\s*([^.]+)/i);
    let steps = m ? m[2].split(/,\s*|\s+y\s+/).map(cap).filter(x => x.length > 2).slice(0, 4) : [];
    if (steps.length < 2 && Array.isArray(row.messages)) {
      steps = row.messages.filter(x => /^paso\s*\d/i.test(x)).map(x => cap(x.replace(/^paso\s*\d+\s*:\s*/i, ''))).slice(0, 4);
    }
    if (steps.length >= 2) {
      out['ms-checklist'] = { title: `En ${steps.length} pasos`, subtitle: steps.join(' | ') };
      out['ms-steps'] = { title: 'Así se hace', subtitle: steps.join(' | ') };
      if (row.question) out['ms-poll'] = { title: cutWords(row.question, 70), subtitle: steps.slice(0, 3).join(' | ') };
    }
    const pains = (Array.isArray(row.messages) ? row.messages : [])
      .filter(x => /^(problema|causa|error|s[ií]ntoma)\s*:/i.test(x))
      .map(x => cap(x.replace(/^[^:]+:\s*/, ''))).slice(0, 3);
    if (pains.length >= 2) out['ms-list'] = { title: 'Lo que pasa hoy', subtitle: pains.join(' | ') };
    const key = String(row.value || '').trim();
    if (key && key.length <= 110) out['ms-quote'] = { title: key, badge: 'LA CLAVE' };
    if (pains.length && steps.length) out['ms-versus'] = { title: 'Antes', badge: 'Después', subtitle: pains.slice(0, 2).join(' | '), value: steps.slice(0, 2).join(' | ') };
    return out;
  }

  // Títulos cortos que dicen algo al que mira (no la etiqueta interna del guion).
  const cutWords = (text, max) => {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (s.length <= max) return s;
    // Resumen a una idea completa, nunca "…" (ver script-clarity.js)
    return window.ScriptClarity ? window.ScriptClarity.fitChars(s, max) : s;
  };
  function headlineTitle(row, rnd) {
    const hook = String(row.hook || '');
    const num = hook.match(/\b(\d+)\s+(señales|pasos|errores|claves|tips|consejos|formas|razones|cosas|ideas|h[aá]bitos|mitos|preguntas|trucos)\b/i);
    if (num) return `${num[1]} ${num[2]}`.toUpperCase();
    if (/^\s*pov\b/i.test(hook)) return pickFrom(['POV', 'TE PASA', 'ESTO ES REAL'], rnd);
    const mode = String(row.narrativeMode || '').toLowerCase();
    const byMode = {
      problema: ['OJO CON ESTO', '¿TE PASA?', 'NO ES TU CULPA'],
      tutorial: ['TOMÁ NOTA', 'PASO A PASO', 'GUARDALO'],
      contraste: ['MITO VS REALIDAD', 'NO ES ASÍ', 'LA VERDAD'],
      historia: ['TE CUENTO', 'PASÓ ESTO', 'HISTORIA REAL']
    };
    if (/\?/.test(hook)) return pickFrom(['¿TE PASA?', 'PRESTÁ ATENCIÓN', 'OJO CON ESTO'], rnd);
    return pickFrom(byMode[mode] || ['PRESTÁ ATENCIÓN', 'LA CLAVE', 'OJO CON ESTO'], rnd);
  }
  function midTitle(row, rnd) {
    const sol = `${row.solution || ''} ${row.reveal || ''}`;
    const steps = sol.match(/\b(\d+)\s+pasos\b/i);
    if (steps) return `EN ${steps[1]} PASOS`;
    return pickFrom(['LA CLAVE', 'PROBÁ ESTO', 'ASÍ SE HACE', 'EL CAMBIO'], rnd);
  }
  const pickFrom = (list, rnd) => list[Math.floor(rnd() * list.length) % list.length];

  /* Textos de un modelo a partir del guion del reel (para agregarlo a mano ya listo, sin "@tuusuario"
   * ni frases de ejemplo). Devuelve solo los campos que tiene sentido cambiar en ese modelo. */
  function textsFor(presetId, row = {}) {
    const p = byId[presetId];
    if (!p || !row) return {};
    const rnd = mulberry32(hashStr(`${presetId}|${row.id || ''}|${row.hook || ''}`));
    // Palabra clave solo si el CTA la trae en MAYÚSCULAS (evita tomar "cuál" de "comentá cuál…")
    const kw0 = extractKeyword(row.cta, '');
    const kw = (kw0 && String(row.cta || '').includes(kw0) ? kw0 : '') || String(row.commentKeyword || '').toUpperCase();
    const handle = clientHandle();
    const scenes = motionScenesFromScript(row);
    if (p.motionScene) {
      if (scenes[presetId]) return { ...scenes[presetId] };
      // Sin pasos ni problemas marcados en el guion: se arma con sus frases (problema, desarrollo, aplicación…)
      const lines = [row.problem, row.development, row.bridge, row.application, row.solution]
        .map(x => cutWords(String(x || '').split(/(?<=[.!?])\s+/)[0], 42)).filter(Boolean).slice(0, 3);
      if (lines.length >= 2 && ['ms-list', 'ms-checklist', 'ms-steps'].includes(presetId)) {
        return { title: presetId === 'ms-list' ? 'Lo que pasa hoy' : presetId === 'ms-steps' ? 'Así se hace' : 'Checklist', subtitle: lines.join(' | ') };
      }
      if (presetId === 'ms-keyword-cta') return { title: 'Comentá', value: kw || 'INFO', subtitle: cutWords(row.cta || '', 58) };
      if (presetId === 'ms-stamp') return { title: midTitle(row, rnd).replace(/^EN\s+/, ''), subtitle: cutWords(row.value || row.solution || '', 50) };
      if (presetId === 'ms-quote') return row.value ? { title: cutWords(row.value, 110), badge: 'LA CLAVE' } : {};
      return {};
    }
    if (slotOf(presetId) === 'cta') {
      const out = { subtitle: cutWords(row.cta || p.defaults?.subtitle || '', 58) };
      if (['comment-below', 'liquid-comment', 'comment-dm', 'cta-typewriter'].includes(presetId) && kw) out.value = kw;
      if (presetId === 'comment-dm') out.title = handle || 'Mensaje directo';
      if (/@tuusuario/i.test(String(p.defaults?.value || '')) && handle) out.value = handle;
      return out;
    }
    if (p.category === 'Ambiente') return {};
    return {
      title: headlineTitle(row, rnd),
      subtitle: cutWords(row.bridge || row.problem || row.value || '', 56),
      ...(['stats-chart', 'glass-metric', 'goal-card', 'gain-counter', 'growth-curve'].includes(presetId) ? { value: verifiedFigure() || p.defaults?.value || '' } : {})
    };
  }

  function autoGenerateForReel(row, totalDur = 8, opts = {}) {
    if (!row) return { effects: [], sfx: [] };
    const dur = Math.max(3, Number(totalDur) || 8);
    // opts.salt: al "re-elegir" cambia la semilla para que salga otra combinación
    const seed = hashStr(`${row.id || ''}|${row.hook || ''}|${row.topicId || ''}|${row.visualStyle || ''}|${opts.salt || 0}`);
    const rnd = mulberry32(seed);
    const kw = extractKeyword(row.cta, 'QUIERO');
    // Palabra destacada solo si el CTA trae una de verdad (antes salía "QUIERO" o el ejemplo del modelo, tipo "EVOLUCIONÁ")
    const realKw = extractKeyword(row.cta, '');
    const style = String(row.visualStyle || '').toLowerCase();
    const theme = /tech|noche|cyber|cine|alto/.test(style) ? 'dark' : 'cream';
    const fullText = [row.tema, row.hook, row.bridge, row.problem, row.development, row.value, row.solution, row.reveal, row.cta, row.badge, row.pillar].filter(Boolean).join(' ');
    const hookEnd = Number.isFinite(Number(opts.hookEnd)) ? Number(opts.hookEnd) : Math.min(3.4, dur * 0.32);

    // Las listas generadas por IA se llaman "ia-<tema>": ese prefijo no significa que el reel hable de IA.
    const topicWords = String(row.topicId || '').replace(/^ia-/, '').replace(/-/g, ' ');
    const fontFx1 = pickContextualFontFx(`${row.hook || ''} ${row.problem || ''} ${topicWords}`, style, rnd);
    const ctaPick = pickContextualCTA(`${row.cta || ''} ${row.question || ''}`, rnd);
    const ctaDef = byId[ctaPick]?.defaults || {};
    const fontDef1 = byId[fontFx1]?.defaults || {};
    const effects = [];

    // Acto 1: Fuente 3D con palabra clave contextual (si hay reveal-stages abajo, entra tras el hook arriba para no chocar)
    const act1Dur = clamp(Math.min(3.0, dur * 0.24), 2.0, 3.2);
    const act1Start = opts.hasRevealStages
      ? Number(clamp(hookEnd + 0.25, 1.2, Math.max(1.2, dur - act1Dur - 3.8)).toFixed(1))
      : dur >= 10
        ? Number(clamp(Math.min(1.2, dur * 0.14), 0.3, Math.max(0.3, dur - act1Dur - 2.6)).toFixed(1))
        : Number(clamp(Math.min(hookEnd * 0.45, dur * 0.18), 0.3, Math.max(0.3, dur - act1Dur - 2.2)).toFixed(1));
    const act1Y = opts.hasRevealStages ? 0.22 : (act1Start < hookEnd ? 0.67 : 0.21);

    effects.push(createEffect(fontFx1, {
      auto: true,
      theme: 'dark',
      start: act1Start,
      duration: Number(act1Dur.toFixed(1)),
      x: 0.5,
      y: act1Y,
      scale: 0.76,
      title: headlineTitle(row, rnd),
      subtitle: cutWords(row.bridge || row.problem || row.value || '', 56),
      value: realKw,
      badge: String(row.pillar || fontDef1.badge || 'PRO').toUpperCase().slice(0, 16)
    }));

    let lastEnd = act1Start + act1Dur;

    // Acto 2 (solo reels >= 15s): Prueba social / métrica o segunda Fuente 3D en zona superior segura (sin tapar texto central)
    if (dur >= 15) {
      const midStart = Number(Math.max(lastEnd + 0.5, dur * 0.48).toFixed(1));
      const midDur = Number(clamp(Math.min(3.4, dur * 0.20), 2.4, 3.5).toFixed(1));
      const ctaMinStart = Math.max(midStart + midDur + 0.5, dur - 3.6);
      if (ctaMinStart + 1.8 <= dur) {
        const proofId = pickMidProofFx(fullText, rnd);
        // Escenas de Motion Studio con el contenido REAL del guion (pasos, problemas, pregunta, frase clave)
        const scenes = motionScenesFromScript(row);
        const sceneIds = Object.keys(scenes).filter(id => byId[id]);
        // Motion Studio primero: es lo más vistoso; la segunda Fuente 3D queda solo de reserva
        if (!proofId && sceneIds.length) {
          const sid = choose(sceneIds, 'headline', rnd);
          const sDur = Number(clamp(Math.max(midDur, 3.6), 2.4, Math.max(2.4, dur - 3.6 - midStart - 0.4)).toFixed(1));
          effects.push(createEffect(sid, { auto: true, theme: 'dark', start: midStart, duration: sDur, x: 0.5, y: 0.34, scale: 0.84, ...scenes[sid] }));
          lastEnd = midStart + sDur;
        } else {
        const midId = proofId || pickContextualFontFx(`${row.solution || ''} ${row.reveal || ''}`, style, rnd);
        const midDef = byId[midId]?.defaults || {};
        effects.push(createEffect(midId, {
          auto: true,
          theme,
          start: midStart,
          duration: midDur,
          x: 0.5,
          y: 0.22,
          scale: 0.74,
          title: proofId ? (midDef.title || 'RESULTADO') : midTitle(row, rnd),
          subtitle: cutWords(row.value || row.solution || (proofId ? midDef.subtitle : '') || '', 64),
          value: (['stats-chart', 'glass-metric', 'goal-card'].includes(midId) ? verifiedFigure() : '') || (proofId ? midDef.value : '') || realKw,
          badge: String(row.badge || midDef.badge || 'CLAVE').toUpperCase().slice(0, 16)
        }));
        lastEnd = midStart + midDur;
        }
      }
    }

    // Acto 3: CTA 3D contextual al cierre (sin superponerse con beats CTA, marca de agua ni barra inferior IG)
    if (!opts.hasBeatsCta) {
      const ctaStart = Number(clamp(Math.max(lastEnd + 0.45, dur - 3.5), 0.8, Math.max(0.8, dur - 1.6)).toFixed(1));
      const ctaDur = Number(clamp(dur - ctaStart, 1.5, 3.5).toFixed(1));
      const needsKeyword = ['comment-below', 'liquid-comment', 'comment-dm', 'cta-typewriter', 'ms-keyword-cta'].includes(ctaPick);
      effects.push(createEffect(ctaPick, {
        auto: true,
        theme,
        start: ctaStart,
        duration: ctaDur,
        x: 0.5,
        y: 0.67,
        scale: 0.74,
        ...(ctaPick === 'ms-keyword-cta' ? { theme: 'dark' } : {}),
        title: ctaPick === 'ms-keyword-cta' ? 'Comentá' : ctaPick === 'comment-dm'
          ? (window.__reelsDirectorBridge?.handle?.() || 'Mensaje directo')
          : (ctaDef.title || 'SEGUIME'),
        subtitle: cutWords(row.cta || ctaDef.subtitle || 'Te paso más info', 58),
        value: needsKeyword ? kw : (ctaDef.value || kw),
        badge: ctaDef.badge || 'CTA'
      }));
    }

    const sfx = effects.map((fx, i) => {
      const m = byId[fx.preset];
      const preset = i === effects.length - 1 ? 'pop-triple' : (m?.cinematicFx ? 'whoosh' : 'ui-click');
      return {
        id: `sfx_fx_${Date.now().toString(36)}_${i}`,
        auto: true,
        autoFx: true,
        preset,
        time: fx.start
      };
    });

    row.cfg ??= {};
    if (opts.replaceAuto) {
      const manualFx = (row.cfg.dynamicFx || []).filter(x => !x.auto);
      const manualSfx = (row.cfg.customSfx || []).filter(x => !x.autoFx);
      row.cfg.dynamicFx = [...manualFx, ...effects];
      row.cfg.customSfx = [...manualSfx, ...sfx];
    } else {
      row.cfg.dynamicFx = effects;
      row.cfg.customSfx = [...(row.cfg.customSfx || []), ...sfx];
    }
    return { effects, sfx };
  }

  window.DynamicFX = Object.freeze({
    CATALOG,
    byId,
    createEffect,
    registerWidget,
    // Utilidades de dibujo para módulos que registran widgets propios (motion-scenes-fx.js)
    helpers: { drawCardBase, fitText, roundRectPath, easeOutCubic, easeOutBack, clamp, parseNumeric, formatEs, TEXT_FONT },
    draw,
    autoGenerateForReel,
    textsFor,
    toggleFavorite,
    isFavorite,
    favorites: () => [...favs]
  });
})();
