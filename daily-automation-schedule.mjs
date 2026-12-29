/**
 * daily-automation-schedule.mjs — Cronograma diario ordenado de la agencia.
 * ───────────────────────────────────────────────────────────────────────────
 * Separa los procesos que usan navegador en ventanas horarias exclusivas
 * (hora local America/Argentina/Buenos_Aires) para que nunca se pisen entre sí.
 */

export const AGENCY_TIMEZONE = 'America/Argentina/Buenos_Aires';

const toMin = (hh, mm) => hh * 60 + mm;
const fmtMin = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const DAILY_AUTOMATION_SCHEDULE = [
  {
    id: 'daily_stats',
    label: 'Estadísticas diarias por API',
    windows: [{ start: toMin(6, 30), end: toMin(7, 30) }],
    usesBrowser: false,
    description: 'Actualiza seguidores, alcance y rendimiento de cuentas conectadas sin abrir navegador.'
  },
  {
    id: 'cloudflare_images',
    label: 'Banco diario de imágenes gratuitas',
    windows: [
      { start: toMin(6, 45), end: toMin(7, 45) },
      { start: toMin(15, 0), end: toMin(16, 0) }
    ],
    usesBrowser: false,
    description: 'Genera y reparte el cupo gratuito diario de imágenes para clientes en modo fábrica.'
  },
  {
    id: 'daily_summary',
    label: 'Resumen ejecutivo diario',
    windows: [{ start: toMin(7, 0), end: toMin(8, 0) }],
    usesBrowser: false,
    description: 'Prepara el resumen diario de actividad, métricas y virales del nicho.'
  },
  {
    id: 'daily_stories',
    label: 'Historias diarias editoriales',
    windows: [
      { start: toMin(7, 30), end: toMin(8, 30) },
      { start: toMin(13, 30), end: toMin(14, 30) }
    ],
    usesBrowser: false,
    description: 'Crea y programa historias editoriales por API oficial (frases + imágenes).'
  },
  {
    id: 'daily_avatars',
    label: 'Generación diaria de Avatares',
    windows: [
      { start: toMin(8, 0), end: toMin(9, 30) },
      { start: toMin(21, 0), end: toMin(22, 0) } // tanda nocturna con la PC libre
    ],
    usesBrowser: true,
    description: 'Ventana exclusiva de navegador para generar los clips diarios de Avatar por cliente.'
  },
  {
    id: 'factory_reels',
    label: 'Fábrica de Reels orgánicos (Avatar + Guion)',
    windows: [
      { start: toMin(9, 30), end: toMin(12, 30) },
      { start: toMin(22, 0), end: toMin(24, 0) }, // noche: la PC está libre y renderiza sin saltos
      { start: toMin(0, 0), end: toMin(6, 15) }
    ],
    usesBrowser: true,
    description: 'Ventana exclusiva de render para armar, revisar con Gemini y programar reels orgánicos.'
  },
  {
    id: 'ai_carousels',
    label: 'Carruseles automáticos IA (ChatGPT + Meta AI)',
    windows: [{ start: toMin(13, 0), end: toMin(18, 0) }],
    usesBrowser: true,
    description: 'Ventana exclusiva de navegador para generar y cortar carruseles IA diarios.'
  },
  {
    id: 'feed_carousels',
    label: 'Carruseles editoriales desde fotos propias',
    windows: [{ start: toMin(14, 0), end: toMin(15, 0) }],
    usesBrowser: false,
    description: 'Solo aplica a clientes en modo Material → Fábrica (no toca clientes en 100% Fábrica).'
  },
  {
    id: 'prospect_hunter',
    label: 'Buscador diario de prospectos',
    windows: [{ start: toMin(18, 30), end: toMin(21, 0) }],
    usesBrowser: true,
    description: 'Ventana exclusiva de navegador para buscar negocios nuevos para la agencia.'
  },
  {
    id: 'continuous_api',
    label: 'Operación continua 24 h (sin navegador)',
    windows: [],
    continuous: true,
    usesBrowser: false,
    description: 'DMs por API (cada 4 min), Publicador oficial (cada 1 min), Drive (cada 10 min), Crecimiento (cada 20 min) y Régimen (cada 30 min).'
  }
];

/**
 * Minutos transcurridos del día actual en hora local de la agencia (0..1439).
 */
export function localMinutesOfDay(date = new Date(), timeZone = AGENCY_TIMEZONE) {
  const d = date instanceof Date ? date : new Date(date);
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour12: false,
      hour: '2-digit',
      minute: '2-digit'
    }).formatToParts(d);
    const hh = Number(parts.find(p => p.type === 'hour')?.value ?? d.getHours()) % 24;
    const mm = Number(parts.find(p => p.type === 'minute')?.value ?? d.getMinutes());
    return hh * 60 + mm;
  } catch {
    return d.getHours() * 60 + d.getMinutes();
  }
}

/**
 * Fecha YYYY-MM-DD en la zona horaria de la agencia.
 */
export function localDateKeyInTz(date = new Date(), timeZone = AGENCY_TIMEZONE) {
  const d = date instanceof Date ? date : new Date(date);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(d);
    const y = parts.find(p => p.type === 'year')?.value;
    const m = parts.find(p => p.type === 'month')?.value;
    const day = parts.find(p => p.type === 'day')?.value;
    if (y && m && day) return `${y}-${m}-${day}`;
  } catch {}
  return d.toISOString().slice(0, 10);
}

/**
 * Devuelve si la hora indicada cae dentro de alguna ventana activa del bloque.
 */
export function isInScheduleWindow(slotId, now = new Date(), timeZone = AGENCY_TIMEZONE) {
  const slot = DAILY_AUTOMATION_SCHEDULE.find(s => s.id === slotId);
  if (!slot) return false;
  if (slot.continuous || !Array.isArray(slot.windows) || slot.windows.length === 0) return true;
  const mins = localMinutesOfDay(now, timeZone);
  return slot.windows.some(w => mins >= w.start && mins < w.end);
}

/**
 * Vista legible del cronograma diario para el panel admin y API.
 */
export function getAutomationScheduleView(now = new Date(), timeZone = AGENCY_TIMEZONE) {
  return DAILY_AUTOMATION_SCHEDULE.map(slot => ({
    id: slot.id,
    label: slot.label,
    windowsLabel: slot.continuous
      ? '24 h (continuo)'
      : slot.windows.map(w => `${fmtMin(w.start)} – ${fmtMin(w.end)}`).join(' · '),
    usesBrowser: Boolean(slot.usesBrowser),
    activeNow: isInScheduleWindow(slot.id, now, timeZone),
    description: slot.description
  }));
}
