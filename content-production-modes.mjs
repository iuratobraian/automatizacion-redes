/**
 * content-production-modes.mjs — 3 modos de producción de contenido por cliente.
 * Compartido entre el puente local y la API serverless de Vercel.
 */

export const CONTENT_PRODUCTION_MODES = {
  client_as_is: {
    id: 'client_as_is',
    label: 'Usar mi material tal cual lo envío',
    shortLabel: 'Usar tal cual',
    description: 'Publicamos tus fotos y videos tal como los subís, sin re-editarlos ni generar contenido automático.'
  },
  client_to_factory: {
    id: 'client_to_factory',
    label: 'Usar mi material para generar contenido',
    shortLabel: 'Material → Fábrica',
    description: 'Tomamos tus fotos y videos y los procesamos en nuestra Fábrica para armar Reels y Carruseles.'
  },
  factory_full: {
    id: 'factory_full',
    label: 'Generar todo el material con nuestra fábrica',
    shortLabel: '100% Fábrica orgánica',
    description: 'Producimos todo 100% orgánico y automático (avatares, guiones, reels, carruseles, historias, imágenes y dibujos animados con Flow) sin tocar lo que subís, salvo pedido explícito.'
  }
};

export const VALID_PRODUCTION_MODES = Object.keys(CONTENT_PRODUCTION_MODES);

const AUTONOMOUS_KEYS = [
  'autoAvatarDaily',
  'autoFactoryReels',
  'autoChatgptCarousels',
  'autoDailyStories',
  'autoCloudflareImages',
  'autoCartoonFlow'
];

/**
 * Devuelve un modo válido ('client_as_is' | 'client_to_factory' | 'factory_full').
 * Si raw no viene o es inválido, infiere un valor razonable desde autoContentConfig.
 */
export function normalizeProductionMode(raw = null, cfg = null) {
  const candidate = typeof raw === 'string' ? raw.trim() : '';
  if (candidate && VALID_PRODUCTION_MODES.includes(candidate)) {
    return candidate;
  }
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  if (typeof c.productionMode === 'string' && VALID_PRODUCTION_MODES.includes(c.productionMode)) {
    return c.productionMode;
  }
  const hasAnyAutonomous = AUTONOMOUS_KEYS.some(k => c[k] === true);
  if (hasAnyAutonomous && c.useClientReelsFolder === false) {
    return 'factory_full';
  }
  if (c.useClientReelsFolder !== false) {
    return 'client_to_factory';
  }
  return 'client_as_is';
}

/**
 * Modo de procesamiento por defecto al subir archivos del cliente.
 */
export function defaultProcessingModeFor(cfg = null) {
  return normalizeProductionMode(null, cfg) === 'client_as_is' ? 'as_is' : 'edit';
}

/**
 * Aplica uno de los 3 modos sobre autoContentConfig preservando contadores,
 * memorias de guiones/carruseles/historias, fechas de última corrida y bloqueos.
 */
export function applyProductionMode(prevCfg = {}, mode = 'client_to_factory') {
  const prev = prevCfg && typeof prevCfg === 'object' ? prevCfg : {};
  const validMode = VALID_PRODUCTION_MODES.includes(mode) ? mode : normalizeProductionMode(mode, prev);
  const nowIso = new Date().toISOString();

  if (validMode === 'client_as_is') {
    return {
      ...prev,
      productionMode: 'client_as_is',
      useClientReelsFolder: false,
      autoCarouselsFromFeed: false,
      autoDailyStories: false,
      autoAvatarDaily: false,
      autoChatgptCarousels: false,
      autoFactoryReels: false,
      autoCloudflareImages: false,
      autoCartoonFlow: false,
      updatedAt: nowIso
    };
  }

  if (validMode === 'factory_full') {
    return {
      ...prev,
      productionMode: 'factory_full',
      useClientReelsFolder: false,
      autoCarouselsFromFeed: false,
      autoAvatarDaily: true,
      autoFactoryReels: true,
      autoChatgptCarousels: true,
      autoDailyStories: true,
      autoCloudflareImages: true,
      autoCartoonFlow: true,
      updatedAt: nowIso
    };
  }

  return {
    ...prev,
    productionMode: 'client_to_factory',
    useClientReelsFolder: true,
    autoCarouselsFromFeed: true,
    autoDailyStories: false,
    autoAvatarDaily: false,
    autoChatgptCarousels: false,
    autoFactoryReels: false,
    autoCloudflareImages: false,
    autoCartoonFlow: false,
    updatedAt: nowIso
  };
}
