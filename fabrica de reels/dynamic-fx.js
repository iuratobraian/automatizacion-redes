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
      label: 'Comentario → DM',
      desc: 'Flujo de comentario con palabra clave a chat automático.',
      category: 'Conversión',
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

  const byId = Object.fromEntries(CATALOG.map(c => [c.id, c]));

  function createEffect(presetId, overrides = {}) {
    const p = byId[presetId] || CATALOG[0];
    const d = p.defaults || {};
    return {
      id: overrides.id || `fx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      preset: p.id,
      start: Number.isFinite(Number(overrides.start)) ? Number(overrides.start) : 0.4,
      duration: Number.isFinite(Number(overrides.duration)) ? Number(overrides.duration) : p.defaultDur,
      x: Number.isFinite(Number(overrides.x)) ? Number(overrides.x) : p.defaultX,
      y: Number.isFinite(Number(overrides.y)) ? Number(overrides.y) : p.defaultY,
      dx: Number(overrides.dx) || 0,
      dy: Number(overrides.dy) || 0,
      scale: Number.isFinite(Number(overrides.scale)) ? Number(overrides.scale) : (p.defaultScale || 1),
      theme: overrides.theme || d.theme || 'cream',
      title: overrides.title !== undefined ? overrides.title : (d.title || ''),
      subtitle: overrides.subtitle !== undefined ? overrides.subtitle : (d.subtitle || ''),
      value: overrides.value !== undefined ? overrides.value : (d.value || ''),
      badge: overrides.badge !== undefined ? overrides.badge : (d.badge || ''),
      auto: Boolean(overrides.auto)
    };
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

  function fitText(ctx, text, maxW) {
    const s = String(text || '');
    if (ctx.measureText(s).width <= maxW) return s;
    let t = s;
    while (t.length > 2 && ctx.measureText(`${t}…`).width > maxW) {
      t = t.slice(0, -1);
    }
    return `${t}…`;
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
    ctx.fillText(String(fx.subtitle || 'días').slice(0, 18), 0, y + 150);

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

  function renderExternalWidget(ctx, fx, lp, dur, pal) {
    const w = 430, h = 250, x = -w / 2, y = -h / 2;
    const enter = easeOutBack(clamp(lp / .42, 0, 1));
    ctx.save();
    ctx.translate(0, (1 - enter) * 32);
    ctx.fillStyle = 'rgba(248,250,252,.97)'; ctx.shadowColor = 'rgba(0,0,0,.34)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 12;
    roundRectPath(ctx, x, y, w, h, 26); ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.fillStyle = pal.accent; roundRectPath(ctx, x, y, w, 52, [26, 26, 0, 0]); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `800 14px ${TEXT_FONT}`; ctx.textAlign = 'left'; ctx.fillText(String(fx.badge || 'MENSAJE NUEVO').slice(0, 22), x + 22, y + 31);
    ctx.fillStyle = '#111827'; ctx.font = `850 20px ${TEXT_FONT}`; ctx.fillText(String(fx.title || '¿Cómo funciona?').slice(0, 28), x + 22, y + 88);
    const bubbles = [fx.subtitle || 'Te explico en un mensaje', fx.value || 'Quiero recibir información'];
    bubbles.forEach((txt, i) => {
      const yy = y + 112 + i * 48;
      ctx.fillStyle = i ? pal.accent : '#e5e7eb'; roundRectPath(ctx, i ? x + 116 : x + 20, yy, i ? w - 140 : w - 80, 34, 17); ctx.fill();
      ctx.fillStyle = i ? '#fff' : '#374151'; ctx.font = `700 13px ${TEXT_FONT}`; ctx.textAlign = 'left'; ctx.fillText(fitText(ctx, String(txt), i ? w - 172 : w - 112), (i ? x + 136 : x + 38), yy + 22);
    });
    ctx.restore();
    return { w, h };
  }

  function registerWidget(spec = {}) {
    const id = String(spec.id || `external-${Date.now().toString(36)}`).replace(/[^a-z0-9_-]/gi, '-');
    const item = {
      id, icon: spec.icon || '🧩', label: spec.label || 'Widget importado', desc: spec.desc || 'Widget externo convertido a Motion Studio', category: spec.category || 'Importados',
      defaultX: Number(spec.defaultX) || .5, defaultY: Number(spec.defaultY) || .42, defaultDur: Number(spec.defaultDur) || 3.2, defaultScale: Number(spec.defaultScale) || .92,
      externalWidget: spec.externalWidget || {}, defaults: { title: '¿Cómo funciona?', subtitle: 'Te explico en un mensaje', value: 'QUIERO INFO', badge: 'MENSAJE NUEVO', theme: 'dark', ...(spec.defaults || {}) }
    };
    byId[id] = item;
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
      default: if (p?.externalWidget) dim = renderExternalWidget(ctx, fx, lp, dur, pal); break;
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

  function autoGenerateForReel(row, totalDur = 8, opts = {}) {
    if (!row) return { effects: [], sfx: [] };
    const dur = Math.max(3, Number(totalDur) || 8);
    const seed = hashStr(`${row.id || ''}|${row.hook || ''}|${row.topicId || ''}|${row.visualStyle || ''}`);
    const rnd = mulberry32(seed);
    const kw = extractKeyword(row.cta, 'QUIERO');
    const style = String(row.visualStyle || '').toLowerCase();
    const theme = /tech|noche|cyber|cine|alto/.test(style) ? 'dark' : 'cream';
    const hookShort = String(row.hook || 'Esto cambia tus resultados').slice(0, 42);
    const revealShort = String(row.solution || row.reveal || 'Aplicá este método hoy').slice(0, 42);

    // Los reels largos necesitan respiración: pocos FX, cada uno con tiempo
    // suficiente para entenderlo. La rotación usa todo el catálogo en el lote,
    // no cinco widgets repetidos.
    const midPool = CATALOG.map(x => x.id).filter(id => !['ambient-particles', 'cta-typewriter', 'comment-dm'].includes(id));
    const offset = Math.floor(rnd() * midPool.length);
    const fxCount = dur > 38 ? 3 : dur > 22 ? 2 : 1;
    const selectedMid = Array.from({ length: fxCount }, (_, i) => midPool[(offset + i * 3) % midPool.length]);
    const ctaPick = rnd() < 0.5 ? 'cta-typewriter' : 'comment-dm';
    const shared = {
      title: row.badge || 'IDEA CLAVE',
      subtitle: String(row.value || row.solution || row.reveal || '').slice(0, 86),
      value: String(row.question || row.cta || 'QUIERO').slice(0, 28),
      badge: String(row.pillar || 'VALOR').toUpperCase().slice(0, 18)
    };

    const effects = [];
    if (dur > 12) {
      selectedMid.forEach((presetId, i) => effects.push(createEffect(presetId, {
        ...shared,
        auto: true,
        theme,
        start: Math.round((dur * (0.12 + i * (0.62 / Math.max(1, selectedMid.length)))) * 10) / 10,
        duration: Math.min(5.2, Math.max(3.2, dur * (selectedMid.length > 1 ? 0.17 : 0.24))),
        x: i % 2 ? 0.62 : 0.5,
        y: 0.35 + (i % 2) * 0.12,
        scale: 0.86
      })));
      effects.push(createEffect(ctaPick, {
        auto: true,
        theme,
        ...shared,
        start: Math.round(Math.max(dur - 4.6, dur * 0.82) * 10) / 10,
        duration: Math.min(4.6, Math.max(3.2, dur * 0.14)),
        x: 0.5,
        y: ctaPick === 'cta-typewriter' ? 0.72 : 0.44,
        scale: 0.92,
        value: kw,
        subtitle: String(row.cta || 'Escribinos y te orientamos').slice(0, 70)
      }));
    } else {
      effects.push(createEffect(selectedMid[0], {
        auto: true,
        theme,
        start: Math.round(dur * 0.26 * 10) / 10,
        duration: Math.min(3.0, dur * 0.36),
        x: 0.5,
        y: 0.36,
        scale: 0.88,
        ...shared,
        title: shared.title,
        subtitle: shared.subtitle
      }));
      effects.push(createEffect(ctaPick, {
        auto: true,
        theme,
        ...shared,
        start: Math.round(Math.max(1.2, dur - 3.2) * 10) / 10,
        duration: Math.min(3.2, dur * 0.28),
        x: 0.5,
        y: ctaPick === 'cta-typewriter' ? 0.72 : 0.46,
        scale: 0.9,
        value: kw,
        subtitle: String(row.cta || 'Escribinos y te orientamos').slice(0, 70)
      }));
    }

    const sfx = effects.map((fx, i) => ({
      id: `sfx_fx_${Date.now().toString(36)}_${i}`,
      auto: true,
      autoFx: true,
      preset: i === effects.length - 1 ? 'pop-triple' : 'ui-click',
      time: fx.start
    }));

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
    draw,
    autoGenerateForReel
  });
})();
