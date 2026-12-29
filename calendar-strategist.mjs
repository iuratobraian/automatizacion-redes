/**
 * calendar-strategist.mjs — Organizador estratégico de calendario con IA
 *
 * Objetivo:
 *   - Nunca dejar carruseles ni piezas en pendientes sin fecha.
 *   - No eliminar ninguna publicación (solo organiza fechas y horas óptimas).
 *   - Separar al máximo publicaciones con títulos o temas parecidos (evitar repetir
 *     dos días seguidos el mismo ángulo, ej. "FOMO", "Stop loss", "Lo barato sale caro").
 *   - Asignar horarios de mayor rendimiento en horario Argentina (UTC-3):
 *       · Carruseles: 19:00 hs ART (22:00 UTC)
 *       · Reels: 13:30 hs ART (16:30 UTC) o mantiene su fecha futura ya asignada
 *       · Feed: 12:00 hs ART (15:00 UTC)
 *   - Devolver un informe claro y simple para la agencia (qué organizó y por qué).
 */

const STOP_WORDS = new Set([
  'para', 'como', 'cuando', 'donde', 'porque', 'pero', 'sobre', 'entre', 'hasta',
  'desde', 'todos', 'todas', 'este', 'esta', 'estos', 'estas', 'that', 'with',
  'todo', 'toda', 'solo', 'mas', 'menos', 'sin', 'con', 'por', 'que', 'del',
  'las', 'los', 'una', 'uno', 'unos', 'unas', 'sus', 'tus', 'mis', 'nos', 'vos',
  'que', 'qui', 'muy', 'bien', 'mal', 'hoy', 'ayer', 'dia', 'dias', 'mes', 'ano',
  'aqui', 'ahi', 'cual', 'quien', 'nada', 'algo', 'otro', 'otra', 'otros', 'otras',
  'antes', 'despues', 'hacer', 'hace', 'haces', 'hago', 'puedo', 'puede', 'puedes',
  'tengo', 'tiene', 'tienen', 'debo', 'debe', 'siempre', 'nunca', 'mejor', 'peor',
  'real', 'reales', 'guia', 'mito', 'error', 'errores', 'clave', 'paso', 'marca',
  'cuenta', 'cuentas', 'negocio', 'contenido', 'marketing', 'trading', 'meta',
  'saber', 'ver', 'deja', 'dejar', 'evita', 'evitar', 'pierdo', 'pierdes', 'ganar',
  'no', 'si', 'te', 'se', 'me', 'le', 'lo', 'la', 'el', 'en', 'de', 'al', 'es', 'son',
  'un', 'mi', 'tu', 'su', 'ya', 'ni', 'o', 'u', 'y', 'a'
]);

const THEME_PATTERNS = [
  ['software_auto', /\b(software|herramienta|automatiz|integrac|api|crm|stack|plataforma)\b/],
  ['portafolio_marca', /\b(portafolio|identidad|tono|generico|casos reales|creativo|estilo)\b/],
  ['influencer_colab', /\b(influencer|colaboracion|audiencia|comunidad|grupos|toxica)\b/],
  ['metricas_reportes', /\b(metrica|grafico|informe|reporte|datos|likes|vanidad|alcance|conversion|roi|estadistica|kpi)\b/],
  ['campanas_ads', /\b(campana|anuncio|clic|trafico|oferta|demanda|post.?campana|inversion|timing|publicitar)\b/],
  ['copy_senales', /\b(copy\s*trading|senal|senales|replicar|curso|estafa|macro|noticia)\b/],
  ['stop_loss_riesgo', /\b(stop\s*loss|riesgo|capital|arriesgar|spread|broker|comision|oculta)\b/],
  ['fomo_emocion', /\b(fomo|miedo|frenetic|emocion|ansiedad|quemar|quemarse|ritmo|estudio|cansancio)\b/],
  ['journal_registro', /\b(journal|diario|registro|historial|seguimiento|aprendizaje)\b/],
  ['contratos_alcance', /\b(contrato|entregable|letra chica|firmar|alcance|proveedor|agencia|freelance)\b/],
  ['barato_precio', /\b(barato|barata|precio|costo|presupuesto|ahorrar|pagar|pagas|paga|cobra|car[oa])\b/],
  ['diy_improvisacion', /\b(improvis|diy|casero|prueba y error|solo|intentos|esfuerzo|basico|rapido|impulso)\b/],
  ['indicadores_tecnica', /\b(indicador|estrategia|setup|tecnic|entrada|salida)\b/],
  ['inversion_vs_trading', /\b(largo plazo|separar|mezcles|mezclar|10 dias|invertir vs|inversion)\b/]
];

function stripAccents(str) {
  return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function tokenizeTitle(text) {
  return stripAccents(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 3 && !STOP_WORDS.has(w));
}

export function detectPostTheme(post) {
  const mainTitle = stripAccents(String(post?.title || ''));
  const slidesText = stripAccents((post?.carouselSlides || []).map(s => s?.headline || '').join(' '));
  const fullText = `${mainTitle} ${slidesText} ${stripAccents(post?.caption || '').slice(0, 240)}`;
  // 1) Priorizar el título principal del carrusel (más preciso que el cuerpo de las placas)
  for (const [theme, re] of THEME_PATTERNS) {
    if (mainTitle && re.test(mainTitle)) return theme;
  }
  // 2) Luego los titulares de las placas
  for (const [theme, re] of THEME_PATTERNS) {
    if (slidesText && re.test(slidesText)) return theme;
  }
  // 3) Finalmente el caption completo
  for (const [theme, re] of THEME_PATTERNS) {
    if (re.test(fullText)) return theme;
  }
  if (post?.carouselTheme) return String(post.carouselTheme);
  const tokens = tokenizeTitle(post?.title || post?.caption || '');
  if (tokens.length) return `kw_${tokens[0]}`;
  return 'general';
}

function titleSimilarity(a, b) {
  const ta = new Set(tokenizeTitle(`${a?.title || ''} ${(a?.carouselSlides?.[0]?.headline) || ''}`));
  const tb = new Set(tokenizeTitle(`${b?.title || ''} ${(b?.carouselSlides?.[0]?.headline) || ''}`));
  if (!ta.size || !tb.size) return 0;
  let common = 0;
  for (const w of ta) if (tb.has(w)) common++;
  return common / Math.min(ta.size, tb.size);
}

/**
 * Ordena una lista de carruseles maximizando la distancia entre temas y títulos similares.
 */
export function orderCarouselsStrategically(posts = []) {
  const items = posts.map(p => ({
    post: p,
    theme: detectPostTheme(p),
    createdMs: Date.parse(p.createdAt || '') || 0
  }));

  const themeCounts = new Map();
  for (const it of items) {
    themeCounts.set(it.theme, (themeCounts.get(it.theme) || 0) + 1);
  }

  const ordered = [];
  const remaining = [...items];

  while (remaining.length > 0) {
    // Elegir el candidato restante con menor conflicto contra los últimos colocados
    let bestIdx = 0;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const themeFreq = Math.min(themeCounts.get(cand.theme) || 1, 5);

      let minThemeDist = 999;
      let minSimDist = 999;
      let recentSimPenalty = 0;
      const lookback = Math.min(ordered.length, 8);
      for (let d = 1; d <= lookback; d++) {
        const prev = ordered[ordered.length - d];
        if (prev.theme === cand.theme && minThemeDist === 999) {
          minThemeDist = d;
        }
        const sim = titleSimilarity(prev.post, cand.post);
        if (sim >= 0.45) {
          if (minSimDist === 999) minSimDist = d;
          recentSimPenalty += (lookback + 1 - d) * sim * 18;
        }
      }

      // Priorizar distancia mínima entre temas y títulos parecidos; freq solo desempata con tope
      const score =
        Math.min(minThemeDist, 10) * 20 +
        Math.min(minSimDist, 10) * 14 +
        themeFreq * 4 -
        recentSimPenalty;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    const picked = remaining.splice(bestIdx, 1)[0];
    themeCounts.set(picked.theme, Math.max(0, (themeCounts.get(picked.theme) || 1) - 1));
    ordered.push(picked);
  }

  return ordered;
}

function measureMinThemeGap(ordered = []) {
  let minGap = Infinity;
  let consecutiveSameTheme = 0;
  for (let i = 0; i < ordered.length; i++) {
    if (i > 0 && ordered[i].theme === ordered[i - 1].theme) consecutiveSameTheme++;
    for (let j = i + 1; j < ordered.length; j++) {
      if (ordered[i].theme === ordered[j].theme) {
        const gap = j - i;
        if (gap < minGap) minGap = gap;
        break;
      }
    }
  }
  return {
    minGap: minGap === Infinity ? ordered.length : minGap,
    consecutiveSameTheme
  };
}

/**
 * Reorganiza estratégicamente los carruseles futuros y pendientes de un cliente.
 * - NUNCA elimina ni modifica publicaciones ya publicadas o archivadas.
 * - SIEMPRE asigna status = 'scheduled' y una fecha única a las 19:00 ART (22:00 UTC).
 */
export function optimizeClientCalendar(client, { now = new Date(), apply = true } = {}) {
  const posts = Array.isArray(client?.posts) ? client.posts : [];
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  // Tomar todos los carruseles que aún no fueron publicados ni archivados/descartados
  const movableCarousels = posts.filter(p => {
    if (!p || p.type !== 'carousel') return false;
    if (['published', 'archived', 'discarded', 'publishing'].includes(p.status)) return false;
    return true;
  });

  if (!movableCarousels.length) {
    return {
      ok: true,
      clientId: client?.id,
      handle: client?.igHandle || '',
      totalMoved: 0,
      newlyScheduled: 0,
      minThemeGapDays: 0,
      consecutiveSameTheme: 0,
      themes: {},
      summary: 'No hay carruseles pendientes o programados para organizar.',
      schedule: []
    };
  }

  // Contar cuántos estaban sin programar antes
  const newlyScheduled = movableCarousels.filter(p => !p.scheduledAt || p.status === 'pending_approval').length;

  // Ordenar estratégicamente maximizando separación de temas y títulos parecidos
  const ordered = orderCarouselsStrategically(movableCarousels);

  // Días donde ya hay otro carrusel publicado o en curso
  const lockedDays = new Set();
  for (const p of posts) {
    if (!p || p.type !== 'carousel') continue;
    if (!['published', 'publishing'].includes(p.status)) continue;
    for (const raw of [p.scheduledAt, p.publishedAt]) {
      if (!raw) continue;
      const d = new Date(raw);
      if (Number.isFinite(d.getTime())) lockedDays.add(d.toISOString().slice(0, 10));
    }
  }

  // Asignar fechas consecutivas desde mañana a las 19:00 hs ART (22:00 UTC)
  const cursor = new Date(todayUtc.getTime());
  cursor.setUTCDate(cursor.getUTCDate() + 1);
  cursor.setUTCHours(22, 0, 0, 0);

  const schedule = [];
  const themes = {};
  for (const item of ordered) {
    let dayKey = cursor.toISOString().slice(0, 10);
    while (lockedDays.has(dayKey)) {
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      dayKey = cursor.toISOString().slice(0, 10);
    }
    const iso = cursor.toISOString();
    themes[item.theme] = (themes[item.theme] || 0) + 1;
    schedule.push({
      postId: item.post.id,
      title: String(item.post.title || '').slice(0, 80),
      theme: item.theme,
      previousDate: item.post.scheduledAt || null,
      previousStatus: item.post.status,
      scheduledAt: iso
    });
    if (apply) {
      item.post.scheduledAt = iso;
      item.post.status = 'scheduled';
      if (item.post.autoPublish === undefined) item.post.autoPublish = true;
      if (!item.post.approvedAt) item.post.approvedAt = now.toISOString();
      item.post.carouselTheme = item.theme;
      item.post.calendarOrganizedBy = 'calendar-strategist';
      item.post.calendarOrganizedAt = now.toISOString();
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  const gap = measureMinThemeGap(ordered);
  const firstDay = schedule[0]?.scheduledAt?.slice(0, 10) || '';
  const lastDay = schedule[schedule.length - 1]?.scheduledAt?.slice(0, 10) || '';
  const themeCount = Object.keys(themes).length;

  return {
    ok: true,
    clientId: client?.id,
    handle: client?.igHandle || '',
    totalMoved: schedule.length,
    newlyScheduled,
    themeCount,
    themes,
    minThemeGapDays: gap.minGap,
    consecutiveSameTheme: gap.consecutiveSameTheme,
    dateRange: { from: firstDay, to: lastDay },
    summary: `Organizados ${schedule.length} carruseles (${newlyScheduled} recién programados) en ${themeCount} pilares temáticos del ${firstDay} al ${lastDay}, 1 por día a las 19:00 hs ART, ${gap.consecutiveSameTheme === 0 ? 'sin repetir tema dos días seguidos' : `minimizando repeticiones (${gap.consecutiveSameTheme})`}.`,
    schedule
  };
}
