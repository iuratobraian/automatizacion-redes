/**
 * Centro de control del sistema (interruptores persistidos en la base de datos)
 * y referencias de valores de mercado (AR/LATAM/USD) para el catálogo de servicios.
 */

export const SYSTEM_CONTROLS_SCHEMA = [
  // ── Interruptor general de la producción automática (botones Parar / Arrancar del panel) ──
  {
    key: 'content_production',
    group: 'content_ai',
    label: 'Producción automática de contenido (bucle continuo)',
    description: 'Reels, historias, carruseles y avatares en bucle sin parar. Apagado: no arranca nada nuevo (lo que está en curso termina).',
    usesBrowser: false,
    defaultEnabled: true,
    defaultReason: 'Encendida: la cola inteligente produce sin horarios fijos hasta que la pares.'
  },
  // ── API oficial de Meta (sin navegador) ──
  {
    key: 'meta_api_publish',
    group: 'api',
    label: 'Publicación por API oficial de Meta',
    description: 'Publica feed, carruseles, reels e historias básicas sin abrir el navegador.',
    usesBrowser: false,
    defaultEnabled: true,
    defaultReason: 'Vía principal recomendada: rápida y sin riesgo de bloqueo.'
  },
  {
    key: 'meta_api_dm_sync',
    group: 'api',
    label: 'Lectura y respuesta de DMs por API oficial',
    description: 'Sincroniza mensajes privados recibidos y permite responder dentro de la ventana de 24 h vía Meta API.',
    usesBrowser: false,
    defaultEnabled: true,
    defaultReason: 'Activo por API oficial sin abrir Instagram en Chrome.'
  },
  {
    key: 'meta_api_dm_agent',
    group: 'api',
    label: 'Agente Setter autónomo de DMs (API)',
    description: 'Sincroniza cada pocos minutos y responde automáticamente los DMs nuevos con entrenamiento consultivo de ventas (sin navegador).',
    usesBrowser: false,
    defaultEnabled: true,
    defaultReason: 'Activo: responde rápido (<5 min) dentro de la ventana oficial de 24 h y avisa ante compradores calientes.'
  },
  {
    key: 'meta_api_stats',
    group: 'api',
    label: 'Estadísticas y métricas por API oficial',
    description: 'Actualiza seguidores, alcance y rendimiento de publicaciones diariamente sin navegador.',
    usesBrowser: false,
    defaultEnabled: true,
    defaultReason: 'Activo por API oficial para las cuentas conectadas.'
  },

  // ── Crecimiento y prospección (navegador / mixto) ──
  {
    key: 'agency_prospect_hunter',
    group: 'growth',
    label: 'Buscador de prospectos (diario)',
    description: 'Recorre hashtags y perfiles para encontrar negocios nuevos; usa API primero y navegador cuando hace falta.',
    usesBrowser: true,
    defaultEnabled: false,
    defaultReason: 'Suspendido por defecto: abría Instagram en Chrome automáticamente. Podés reactivarlo cuando lo necesites o buscar prospectos por web/IA.'
  },
  {
    key: 'agency_prospect_dms',
    group: 'growth',
    label: 'Envío de DMs a prospectos aprobados',
    description: 'Manda el primer mensaje y seguimiento desde tu Chrome con pausas humanas y entrenamiento setter.',
    usesBrowser: true,
    defaultEnabled: true,
    defaultReason: 'Habilitado por pedido: la API no permite primeros mensajes en frío.'
  },
  {
    key: 'ig_follow_bot',
    group: 'growth',
    label: 'Bot de seguir / dejar de seguir (prueba)',
    description: 'Sigue cuentas del nicho y gestiona la lista de quienes no te siguen desde tu Chrome.',
    usesBrowser: true,
    defaultEnabled: true,
    defaultReason: 'Habilitado nuevamente a pedido (acceso desde cada cliente → Bots de esta Cuenta).'
  },

  // ── Generadores de contenido IA (sin Instagram) ──
  {
    key: 'carousel_chatgpt',
    group: 'content_ai',
    label: 'Carruseles automáticos con ChatGPT (suspendido)',
    description: 'Suspendido: ChatGPT solo se usa con el botón manual de Contenido feed. Lo automático lo hace Meta AI.',
    usesBrowser: true,
    defaultEnabled: true,
    defaultReason: 'Activo en modo sin Instagram.'
  },
  {
    key: 'carousel_meta',
    group: 'content_ai',
    label: 'Carruseles automáticos con Meta AI',
    description: 'Genera placas en Meta AI usando el perfil del cliente sin abrir Instagram.',
    usesBrowser: true,
    defaultEnabled: true,
    defaultReason: 'Activo en modo sin Instagram.'
  },

  // ── Conexión de cuentas ──
  {
    key: 'ig_meta_connect_bots',
    group: 'connect',
    label: 'Bots para conectar Meta API',
    description: 'Invita evaluadores en Meta Developers y completa la autorización de cuentas nuevas.',
    usesBrowser: true,
    defaultEnabled: true,
    defaultReason: 'Activo para dar de alta y vincular nuevas cuentas a la API oficial.'
  },

  // ── Respaldos legacy por navegador (suspendidos por defecto) ──
  {
    key: 'ig_browser_publish',
    group: 'ig_browser',
    label: 'Publicación de IG por navegador (respaldo)',
    description: 'Publica usando Chrome en lugar de la API (solo útil para historias con stickers o música).',
    usesBrowser: true,
    defaultEnabled: false,
    defaultReason: 'Suspendido: hoy se publica todo por la API oficial de Meta.'
  },
  {
    key: 'ig_browser_dms',
    group: 'ig_browser',
    label: 'Ronda de DMs de clientes por navegador',
    description: 'Abre la bandeja de entrada de Instagram en Chrome para leer y contestar mensajes.',
    usesBrowser: true,
    defaultEnabled: false,
    defaultReason: 'Suspendido: los DMs recibidos se leen por la API oficial.'
  },
  {
    key: 'ig_browser_comments',
    group: 'ig_browser',
    label: 'Ronda de comentarios por navegador',
    description: 'Abre las publicaciones en Chrome para leer y responder comentarios.',
    usesBrowser: true,
    defaultEnabled: false,
    defaultReason: 'Suspendido para no abrir Instagram innecesariamente en el navegador.'
  },
  {
    key: 'ig_browser_stats',
    group: 'ig_browser',
    label: 'Estadísticas y login automático por navegador',
    description: 'Abre Chrome para scrapear perfil o re-iniciar sesión si falla la API.',
    usesBrowser: true,
    defaultEnabled: false,
    defaultReason: 'Suspendido: se prioriza la API oficial y se avisa ante cualquier fallo.'
  }
];

export const SYSTEM_CONTROL_GROUPS = {
  api: { title: 'API oficial de Meta', subtitle: 'Operación principal sin abrir el navegador.' },
  growth: { title: 'Crecimiento y prospección', subtitle: 'Atracción de clientes nuevos y seguimiento comercial.' },
  content_ai: { title: 'Fábrica de carruseles IA', subtitle: 'Generación visual sin tocar Instagram.' },
  connect: { title: 'Conexión de cuentas', subtitle: 'Alta y vinculación con Meta Developers.' },
  ig_browser: { title: 'Instagram por navegador (respaldo)', subtitle: 'Suspendidos por defecto para evitar aperturas innecesarias.' }
};

export function getControlDef(key) {
  return SYSTEM_CONTROLS_SCHEMA.find(c => c.key === key) || null;
}

/**
 * Devuelve si un control/bot está habilitado.
 * Prioridad: KS_ALLOW_IG_BROWSER_BOTS=1 (solo fuerza los de navegador si el admin no los tocó)
 *            → db.settings.systemControls[key].enabled → defaultEnabled del esquema.
 */
export function isControlEnabled(db, key) {
  const def = getControlDef(key);
  if (!def) return false;
  const saved = db?.settings?.systemControls?.[key];
  if (saved && typeof saved.enabled === 'boolean') return saved.enabled;
  if (def.group === 'ig_browser' && process.env.KS_ALLOW_IG_BROWSER_BOTS === '1') return true;
  return def.defaultEnabled;
}

export function getSystemControlsView(db = null) {
  const savedMap = db?.settings?.systemControls || {};
  return SYSTEM_CONTROLS_SCHEMA.map(def => {
    const saved = savedMap[def.key] || null;
    const enabled = isControlEnabled(db, def.key);
    return {
      ...def,
      enabled,
      reason: typeof saved?.reason === 'string' && saved.reason.trim()
        ? saved.reason.trim()
        : def.defaultReason,
      updatedAt: saved?.updatedAt || null,
      customized: Boolean(saved && typeof saved.enabled === 'boolean')
    };
  });
}

export function mergeSystemControlsPatch(current = {}, patch = {}) {
  const out = { ...(current && typeof current === 'object' ? current : {}) };
  const now = new Date().toISOString();
  for (const [key, val] of Object.entries(patch || {})) {
    const def = getControlDef(key);
    if (!def) continue;
    const prev = out[key] || {};
    if (typeof val === 'boolean') {
      out[key] = { enabled: val, reason: prev.reason || def.defaultReason, updatedAt: now };
    } else if (val && typeof val === 'object') {
      out[key] = {
        enabled: typeof val.enabled === 'boolean' ? val.enabled : (typeof prev.enabled === 'boolean' ? prev.enabled : def.defaultEnabled),
        reason: typeof val.reason === 'string' ? val.reason.trim().slice(0, 260) : (prev.reason || def.defaultReason),
        updatedAt: now
      };
    }
  }
  return out;
}

/**
 * Valores de mercado investigados (AR/LATAM/USD, fuentes 2025-2026:
 * Tarifario.info, DPEstudio, DilemaCreative, Studio Zentra, GlyphLabs,
 * AgencyDigitalLatam, CoscorpAgency, Socialync/Metricool/Hootsuite/Sprout, JulianBagilet, MDW Digital).
 */
export const MARKET_BENCHMARKS = {
  typical_managed_plan: {
    minUSD: 350,
    maxUSD: 800,
    recommendedUSD: 420,
    note: 'Agencia PyME (1 red, 12 posts + reels + historias): US$ 350–800/mes; estándar 2 redes US$ 600–1.400/mes.'
  },
  srv_tiendacloud: {
    minUSD: 500,
    maxUSD: 1500,
    recommendedUSD: 590,
    note: 'Tienda online PyME (catálogo, pagos locales, diseño): US$ 500–1.500 pago único.'
  },
  srv_landingpage: {
    minUSD: 180,
    maxUSD: 500,
    recommendedUSD: 250,
    note: 'Landing page de conversión: US$ 180–500 (hasta US$ 1.000+ con copy y animaciones a medida).'
  },
  srv_meta_google_ads: {
    minUSD: 200,
    maxUSD: 500,
    recommendedUSD: 260,
    note: 'Setup y lanzamiento Meta + Google Ads (sin pauta): US$ 150–500 por plataforma o combo.'
  },
  srv_store_management: {
    minUSD: 200,
    maxUSD: 500,
    recommendedUSD: 240,
    note: 'Mantenimiento mensual e-commerce/web (productos, banners, SEO técnico): US$ 200–600/mes.'
  },
  srv_google_maps: {
    minUSD: 150,
    maxUSD: 350,
    recommendedUSD: 160,
    note: 'Google Business Profile mensual: US$ 150–300 freelance / US$ 250–500 agencia.'
  },
  srv_custom_automation: {
    minUSD: 300,
    maxUSD: 1500,
    recommendedUSD: 450,
    note: 'Automatización simple US$ 150–500; bot + CRM/sistema a medida US$ 600–1.500+.'
  },
  saas_solo: {
    minUSD: 20,
    maxUSD: 79,
    recommendedUSD: 49,
    note: 'Metricool US$ 20–25 · Hootsuite US$ 69 · Sprout US$ 79/mes (si incluye equipo/IA, US$ 49 es muy competitivo).'
  },
  saas_creator: {
    minUSD: 45,
    maxUSD: 149,
    recommendedUSD: 89,
    note: 'Herramientas puras 3 cuentas: US$ 20–79/mes. Con IA y soporte humano: US$ 79–129/mes.'
  },
  saas_studio: {
    minUSD: 69,
    maxUSD: 199,
    recommendedUSD: 139,
    note: 'Metricool US$ 25 · Hootsuite US$ 69–99 · Sprout US$ 79–199/mes (conviene bajar por cuenta para escalar).'
  },
  saas_agency: {
    minUSD: 99,
    maxUSD: 299,
    recommendedUSD: 249,
    note: 'Metricool US$ 45 · Hootsuite US$ 99 · Sprout US$ 299/mes. A US$ 429 cuesta competir si es solo panel.'
  }
};

export function evaluatePricePosition(priceUSD, benchmark) {
  if (!benchmark) return { status: 'unknown', label: 'Sin referencia' };
  const p = Number(priceUSD) || 0;
  if (p < benchmark.minUSD * 0.75) return { status: 'very_low', label: 'Muy por debajo' };
  if (p < benchmark.minUSD) return { status: 'low', label: 'Algo bajo' };
  if (p > benchmark.maxUSD) return { status: 'high', label: 'Por encima' };
  if (p <= benchmark.recommendedUSD * 1.1) return { status: 'competitive', label: 'Competitivo' };
  return { status: 'in_range', label: 'En rango' };
}
