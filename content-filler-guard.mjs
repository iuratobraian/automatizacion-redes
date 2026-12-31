/**
 * content-filler-guard.mjs — Detecta publicaciones con texto de RELLENO (nunca deben salir a Instagram).
 * ─────────────────────────────────────────────────────────────
 * Cuando la IA gratuita fallaba, el director de carruseles completaba con texto fijo: tapa «Carrusel local»,
 * láminas «Punto 1 / Punto 2», «Un paso simple que podés aplicar hoy» y un texto genérico («Compartimos estas
 * claves prácticas de…»). El 30-dic salió uno así publicado en TradeShare. Este control lo usan:
 *  - el publicador (routes/publisher-bots.mjs): no publica nada que tenga relleno;
 *  - el vigía del contenido (scripts/vigia-contenido.mjs): lo avisa;
 *  - la limpieza (scripts/limpiar-carruseles-relleno.mjs).
 */

const FILLER_TITLE = /^(carrusel( local)?|carrusel local.*|publicaci[oó]n)$/i;
const FILLER_SLIDE = /^(punto|placa|clave) \d+$/i;
const FILLER_SUBTEXT = /^un paso simple que pod[eé]s aplicar hoy\.?$/i;
const FILLER_CAPTION = [
  /compartimos estas claves pr[aá]cticas de .+ para que las tengas a mano/i,
  /importado desde [aá]lbum/i,
  /^publicaci[oó]n$/i
];

/** Motivo por el que la publicación tiene relleno, o '' si está bien. */
export function fillerReason(post = {}) {
  if (!post || typeof post !== 'object') return '';
  const title = String(post.title || '').trim();
  if (FILLER_TITLE.test(title)) return `título de relleno («${title}»)`;
  const slides = Array.isArray(post.carouselSlides) ? post.carouselSlides : [];
  const badSlide = slides.find(s => FILLER_SLIDE.test(String(s?.headline || '').trim()) || FILLER_SUBTEXT.test(String(s?.subtext || '').trim()));
  if (badSlide) return `lámina de relleno («${String(badSlide.headline || badSlide.subtext).trim()}»)`;
  const caption = String(post.caption || '').trim();
  const badCap = FILLER_CAPTION.find(re => re.test(caption));
  if (badCap) return 'texto de la publicación de relleno';
  // Carrusel cuyo texto no escribió la IA (motor «local» = plantilla fija)
  if (post.type === 'carousel' && post.aiEngine === 'local') return 'carrusel sin texto de IA (plantilla fija)';
  return '';
}

/** Si las imágenes tienen el texto dibujado por la Fábrica (no se arregla solo cambiando el texto de la publicación). */
export function hasRenderedFiller(post = {}) {
  const media = Array.isArray(post.mediaUrls) ? post.mediaUrls : [post.mediaUrl];
  return Boolean(post.carouselSlides?.length) && media.some(u => /(tpl|ed)-local/.test(String(u || '')))
    || post.editorialRendered === true;
}

const normTitle = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const titleWords = s => new Set(normTitle(s).split(' ').filter(w => w.length > 3));

/** Parecido entre dos títulos (0..1): palabras largas en común sobre el título más corto. */
export function titleSimilarity(a, b) {
  if (normTitle(a) && normTitle(a) === normTitle(b)) return 1;
  const A = titleWords(a);
  const B = titleWords(b);
  if (!A.size || !B.size) return 0;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return common / Math.min(A.size, B.size);
}

/**
 * Título de carrusel que la cuenta ya tiene en cola o publicó hace poco (30-dic: «Errores al elegir agencia de
 * marketing» ×5 en AgenciaKS). Devuelve el título parecido o ''.
 */
export function repeatedCarouselTitle(client = {}, title = '', { threshold = 0.75, recent = 60 } = {}) {
  const posts = (client.posts || []).filter(p => p?.type === 'carousel' && p.status !== 'discarded' && p.title).slice(-recent);
  const hit = posts.find(p => titleSimilarity(p.title, title) >= threshold);
  return hit ? hit.title : '';
}
