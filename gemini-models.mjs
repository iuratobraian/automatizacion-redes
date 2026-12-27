/**
 * gemini-models.mjs — Lista de modelos Gemini y reglas de relevo, compartida por el extractor de guiones
 * virales y la transcripción de videos.
 *
 * Google retira modelos seguido (ej. gemini-2.5-flash-lite: "no longer available to new users", 404).
 * Por eso: la lista se puede cambiar sin tocar código (GEMINI_TEXT_MODELS="a,b,c" en el entorno), un modelo
 * retirado no corta la cadena (se pasa al siguiente) y se recuerda para no volver a pedirlo en esta ejecución.
 */

// Rápidos primero; los "-latest" siguen a la versión vigente aunque Google retire una; 2.5-flash queda de último.
export const DEFAULT_GEMINI_TEXT_MODELS = [
  'gemini-3.5-flash',
  'gemini-flash-latest',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-2.5-flash'
];

const retired = new Set();

export function geminiTextModels(env = process.env) {
  const fromEnv = String(env.GEMINI_TEXT_MODELS || '').split(',').map(s => s.trim().replace(/^models\//, '')).filter(Boolean);
  const list = fromEnv.length ? fromEnv : DEFAULT_GEMINI_TEXT_MODELS;
  const alive = list.filter(m => !retired.has(m));
  return alive.length ? alive : list;
}

const RETIRED_RE = /no longer available|not found|is not supported|deprecated|retired|does not exist/i;

/** ¿El modelo ya no existe para esta clave? (no tiene sentido volver a pedirlo) */
export function isRetiredModelError(status, message = '') {
  return status === 404 || ((status === 400 || status === 403) && RETIRED_RE.test(message));
}

/** ¿Conviene probar con el siguiente modelo? (saturado, sin cupo, caído o retirado) */
export function shouldTryNextModel(status, message = '') {
  return [408, 429, 500, 502, 503, 504].includes(status) || isRetiredModelError(status, message);
}

export function isModelRetired(model) { return retired.has(model); }
export function markModelRetired(model) { retired.add(model); }
export function resetRetiredModels() { retired.clear(); }
