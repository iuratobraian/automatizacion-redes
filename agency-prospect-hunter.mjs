/**
 * Buscador de prospectos de la agencia (negocios que necesitan marketing digital).
 *
 * Usa el perfil de navegador de la CUENTA DESIGNADA PARA LA AGENCIA (sesión de Instagram iniciada):
 *   1. Recorre hashtags de negocios/emprendimientos (#emprendedorasargentinas, #tiendaonline, ...).
 *   2. Junta los autores de las publicaciones.
 *   3. Lee el perfil de cada uno (bio, seguidores, publicaciones, rubro, link) con la API web de IG.
 *   4. Puntúa cuánto necesita ayuda de marketing (score 0-100) y explica por qué.
 *
 * Imprime una línea por prospecto:  PROSPECT:{json}
 * Nunca inventa datos: si un perfil no se puede leer, se omite.
 *
 * Uso: node agency-prospect-hunter.mjs --profile-dir=... --hashtags=tiendaonline,emprendedoras --max=25 --exclude=a,b
 */
import { fileURLToPath } from 'url';
import { launchClientBrowserContext } from './browser-profile-resolver.mjs';

const IG_APP_ID = '936619743392459';
const DEFAULT_HASHTAGS = [
  'emprendedorasargentinas', 'emprendimientoargentino', 'tiendaonline', 'pymesargentinas',
  'hechoamano', 'nailsargentina', 'esteticaintegral', 'cafeteriaargentina', 'peluqueria', 'indumentariafemenina'
];

const BUSINESS_WORDS = /(env[ií]os|tienda|local|turnos|pedidos|ventas|emprend|hecho a mano|showroom|catalogo|catálogo|precios|whats ?app|wsp|reservas|delivery|mayorista|minorista|est[eé]tica|u[ñn]as|peluquer|barber|cafeter|resto|pasteler|indumentaria|ropa|accesorios|joyer|deco|estudio|consultorio|clases)/i;
const AGENCY_WORDS = /(agencia|marketing digital|community manager|social media manager|smm|publicidad|ads manager|growth)/i;

function parseArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (const a of argv) {
    const m = a.match(/^--([^=]+)(?:=([\s\S]*))?$/);
    if (m) out[m[1]] = m[2] === undefined ? true : m[2];
  }
  return out;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const jitter = (a, b) => a + Math.floor(Math.random() * (b - a));

/** Puntaje de "necesita marketing": negocio real + cuenta chica o descuidada. */
export function scoreProspect(p) {
  const reasons = [];
  let score = 0;
  const bio = `${p.bio || ''} ${p.category || ''}`;
  if (AGENCY_WORDS.test(bio)) return { score: 0, reasons: ['Es una agencia o profesional de marketing (competencia)'] };
  if (p.isBusiness || BUSINESS_WORDS.test(bio)) { score += 30; reasons.push('Es un negocio o emprendimiento'); }
  if (p.followers >= 300 && p.followers <= 15000) { score += 20; reasons.push(`Cuenta chica con base (${p.followers} seguidores)`); }
  else if (p.followers < 300) { score += 8; reasons.push('Cuenta muy nueva'); }
  if (p.posts < 60) { score += 10; reasons.push(`Pocas publicaciones (${p.posts})`); }
  if (p.daysSinceLastPost !== null && p.daysSinceLastPost > 10) { score += 15; reasons.push(`No publica hace ${p.daysSinceLastPost} días`); }
  if (p.reelsShare !== null && p.reelsShare < 0.3) { score += 10; reasons.push('Casi no usa reels'); }
  if (!p.externalUrl) { score += 7; reasons.push('Sin link en la bio'); }
  if (p.followers > 80000) { score -= 30; reasons.push('Cuenta grande (probablemente ya tiene equipo)'); }
  if (p.isPrivate) { score -= 40; reasons.push('Cuenta privada'); }
  return { score: Math.max(0, Math.min(100, score)), reasons };
}

async function collectAuthorsFromHashtag(page, tag, limit) {
  const authors = new Set();
  await page.goto(`https://www.instagram.com/explore/tags/${encodeURIComponent(tag)}/`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await sleep(jitter(3500, 5500));
  if (/accounts\/login/i.test(page.url())) throw new Error('La cuenta de la agencia no tiene sesión iniciada en Instagram.');
  for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 1600); await sleep(jitter(1200, 2200)); }
  const links = await page.$$eval('a[href*="/p/"], a[href*="/reel/"]', as => [...new Set(as.map(a => a.getAttribute('href')))].slice(0, 24)).catch(() => []);
  for (const href of links) {
    if (authors.size >= limit) break;
    const code = href.split('/').filter(Boolean).pop();
    const owner = await page.evaluate(async ({ code, appId }) => {
      try {
        const r = await fetch(`/api/v1/media/${code}/info/`, { headers: { 'x-ig-app-id': appId } });
        if (r.ok) { const j = await r.json(); return j?.items?.[0]?.user?.username || ''; }
      } catch {}
      try {
        const r = await fetch(`/p/${code}/?__a=1&__d=dis`, { headers: { 'x-ig-app-id': appId } });
        if (r.ok) { const j = await r.json(); return j?.items?.[0]?.user?.username || j?.graphql?.shortcode_media?.owner?.username || ''; }
      } catch {}
      return '';
    }, { code, appId: IG_APP_ID }).catch(() => '');
    if (owner) authors.add(owner);
    await sleep(jitter(700, 1500));
  }
  // Si la API de media no respondió, abrir cada post y leer el autor del encabezado
  if (!authors.size) {
    for (const href of links.slice(0, Math.min(limit, 10))) {
      await page.goto(`https://www.instagram.com${href}`, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {});
      await sleep(jitter(2000, 3500));
      const u = await page.$eval('header a[href^="/"][role="link"]', a => a.getAttribute('href').replace(/\//g, '')).catch(() => '');
      if (u) authors.add(u);
    }
  }
  return [...authors];
}

async function readProfile(page, username) {
  const data = await page.evaluate(async ({ username, appId }) => {
    const r = await fetch(`/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`, { headers: { 'x-ig-app-id': appId } });
    if (!r.ok) return null;
    return (await r.json())?.data?.user || null;
  }, { username, appId: IG_APP_ID }).catch(() => null);
  if (!data) return null;
  const edges = data.edge_owner_to_timeline_media?.edges || [];
  const lastTs = edges[0]?.node?.taken_at_timestamp || null;
  const videos = edges.filter(e => e.node?.is_video).length;
  return {
    username: data.username,
    fullName: data.full_name || '',
    bio: String(data.biography || '').slice(0, 300),
    category: data.category_name || data.business_category_name || '',
    followers: Number(data.edge_followed_by?.count || 0),
    following: Number(data.edge_follow?.count || 0),
    posts: Number(data.edge_owner_to_timeline_media?.count || 0),
    isBusiness: Boolean(data.is_business_account || data.is_professional_account),
    isPrivate: Boolean(data.is_private),
    externalUrl: data.external_url || '',
    daysSinceLastPost: lastTs ? Math.floor((Date.now() / 1000 - lastTs) / 86400) : null,
    reelsShare: edges.length ? videos / edges.length : null
  };
}

export async function huntProspects(opts) {
  const hashtags = String(opts.hashtags || '').split(',').map(s => s.trim().replace(/^#/, '')).filter(Boolean);
  const tags = hashtags.length ? hashtags : DEFAULT_HASHTAGS.sort(() => Math.random() - 0.5).slice(0, 3);
  const max = Math.max(5, Math.min(60, Number(opts.max) || 25));
  const minScore = Number(opts['min-score'] ?? 40);
  const exclude = new Set(String(opts.exclude || '').toLowerCase().split(',').filter(Boolean));
  const { context, page } = await launchClientBrowserContext({
    profileDir: opts['profile-dir'], profileName: opts['profile-name'] || '',
    executablePath: opts['executable-path'] || '', sessionFile: opts['session-file'] || ''
  }, { headless: opts.headless !== '0' });
  let found = 0;
  try {
    const perTag = Math.ceil((max * 2) / tags.length);
    for (const tag of tags) {
      console.log(`🔎 Revisando #${tag}...`);
      const authors = await collectAuthorsFromHashtag(page, tag, perTag);
      console.log(`   ${authors.length} cuentas encontradas en #${tag}`);
      for (const u of authors) {
        if (found >= max) break;
        if (exclude.has(u.toLowerCase())) continue;
        exclude.add(u.toLowerCase());
        const prof = await readProfile(page, u);
        await sleep(jitter(1500, 3000));
        if (!prof) continue;
        const { score, reasons } = scoreProspect(prof);
        if (score < minScore) continue;
        found++;
        console.log(`PROSPECT:${JSON.stringify({ ...prof, score, reasons, source: `#${tag}` })}`);
      }
      if (found >= max) break;
    }
    console.log(`✅ Búsqueda terminada: ${found} prospectos nuevos.`);
  } finally {
    await context.close().catch(() => {});
  }
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  huntProspects(parseArgs())
    .then(() => process.exit(0))
    .catch(err => { console.error(`❌ ${err.message}`); process.exit(1); });
}
