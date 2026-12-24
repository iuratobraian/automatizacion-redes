/**
 * Buscador de prospectos de la agencia (negocios que necesitan marketing digital).
 *
 * Usa el perfil de navegador de la CUENTA DESIGNADA PARA LA AGENCIA (sesión de Instagram iniciada):
 *   1. Recorre los hashtags pedidos o, si no hay, los del nicho del día en Argentina y Brasil (todaysSearch del plan).
 *   2. Junta los autores de las publicaciones.
 *   3. Lee el perfil de cada uno (bio, seguidores, publicaciones, rubro, link) con la API web de IG.
 *   4. Puntúa cuánto necesita ayuda de marketing (score 0-100) según el plan de prospect-search-plan.mjs:
 *      sin tienda online ni landing, Instagram desordenado y mal posicionado. Devuelve el diagnóstico.
 *
 * Imprime una línea por prospecto:  PROSPECT:{json}
 * Nunca inventa datos: si un perfil no se puede leer, se omite.
 *
 * Uso: node agency-prospect-hunter.mjs --profile-dir=... --hashtags=tiendaonline,emprendedoras --max=25 --exclude=a,b
 */
import { fileURLToPath } from 'url';
import { launchClientBrowserContext } from './browser-profile-resolver.mjs';
import { scoreProspect, classifyWebPresence, todaysSearch, detectCountry } from './prospect-search-plan.mjs';
import { captureProspectShots } from './prospect-screenshots.mjs';
import { discoverProfile, discoveryConfig } from './meta-business-discovery.mjs';

const IG_APP_ID = '936619743392459';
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

export { scoreProspect };

const RESERVED_IG_PATHS = new Set([
  'explore', 'p', 'reel', 'reels', 'direct', 'accounts', 'stories',
  'notifications', 'create', 'tv', 'audio', 'locations', 'tags', 'about',
  'legal', 'privacy', 'terms', 'web', 'home', 'search', 'lite', 'challenge',
  'developer', 'api', 'graphql', 'static'
]);
const IG_USER_RE = /^[a-z0-9._]{1,30}$/;

function validUsername(raw) {
  const u = String(raw || '').trim().replace(/^@/, '').toLowerCase();
  if (!IG_USER_RE.test(u) || RESERVED_IG_PATHS.has(u)) return '';
  return u;
}

export function extractUsernameFromHref(href) {
  const clean = String(href || '').trim()
    .replace(/^https?:\/\/(?:www\.)?instagram\.com/i, '')
    .split(/[?#]/)[0];
  if (!clean.startsWith('/')) return '';
  const parts = clean.split('/').filter(Boolean);
  if (parts.length === 1) return validUsername(parts[0]);
  if (parts.length >= 2 && (parts[1] === 'p' || parts[1] === 'reel')) return validUsername(parts[0]);
  return '';
}

export function extractAuthorsFromJson(obj, outSet, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 10) return outSet;
  if (Array.isArray(obj)) {
    for (const item of obj.slice(0, 80)) extractAuthorsFromJson(item, outSet, depth + 1);
    return outSet;
  }
  const isMedia = Boolean(
    obj.code || obj.shortcode || obj.pk || obj.media_type !== undefined ||
    obj.taken_at !== undefined || obj.taken_at_timestamp !== undefined ||
    obj.caption !== undefined || obj.edge_media_to_caption !== undefined ||
    (obj.node && typeof obj.node === 'object' && obj.node.owner?.username)
  );
  if (isMedia) {
    const candidate = obj.user?.username || obj.owner?.username || obj.node?.owner?.username || '';
    const u = validUsername(candidate);
    if (u) outSet.add(u);
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') extractAuthorsFromJson(val, outSet, depth + 1);
  }
  return outSet;
}

export function extractAuthorFromMeta({ canonical = '', ogTitle = '', description = '', title = '', hrefs = [] } = {}) {
  const fromCanonical = extractUsernameFromHref(canonical);
  if (fromCanonical) return fromCanonical;
  for (const text of [ogTitle, title, description]) {
    const s = String(text || '').trim();
    if (!s) continue;
    const atMatch = s.match(/\(@([a-z0-9._]{1,30})\)/i);
    if (atMatch) {
      const u = validUsername(atMatch[1]);
      if (u) return u;
    }
    const onIgMatch = s.match(/^([a-z0-9._]{1,30})\s+(?:on Instagram|en Instagram|no Instagram)\b/i);
    if (onIgMatch) {
      const u = validUsername(onIgMatch[1]);
      if (u) return u;
    }
  }
  for (const h of hrefs || []) {
    const u = extractUsernameFromHref(h);
    if (u) return u;
  }
  return '';
}

export async function collectAuthorsFromHashtag(page, tag, limit) {
  const authors = new Set();
  const onResponse = async (res) => {
    try {
      if (!/instagram\.com\/(api\/v1\/|graphql)/i.test(res.url())) return;
      if (!String(res.headers()['content-type'] || '').includes('json')) return;
      extractAuthorsFromJson(await res.json(), authors);
    } catch {}
  };
  page.on('response', onResponse);
  try {
    await page.goto(`https://www.instagram.com/explore/tags/${encodeURIComponent(tag)}/`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await sleep(jitter(3500, 5500));
    if (/accounts\/login/i.test(page.url())) throw new Error('La cuenta de la agencia no tiene sesión iniciada en Instagram.');
    for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 1600); await sleep(jitter(1200, 2200)); }
    const links = await page.$$eval('a[href*="/p/"], a[href*="/reel/"]', as => [...new Set(as.map(a => a.getAttribute('href')))].slice(0, 30)).catch(() => []);
    const unresolvedLinks = [];
    for (const href of links) {
      const u = extractUsernameFromHref(href);
      if (u) authors.add(u);
      else unresolvedLinks.push(href);
    }
    if (authors.size < limit && unresolvedLinks.length) {
      const toVisit = unresolvedLinks.slice(0, Math.min(limit - authors.size + 4, 12));
      for (const href of toVisit) {
        if (authors.size >= limit) break;
        await page.goto(new URL(href, 'https://www.instagram.com').href, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {});
        await sleep(jitter(2000, 3500));
        const meta = await page.evaluate(() => {
          const sel = ['article header a[href^="/"]', 'header a[href^="/"]', 'main a[href^="/"]'];
          const hrefs = sel.flatMap(s => [...document.querySelectorAll(s)].map(a => a.getAttribute('href'))).filter(Boolean).slice(0, 30);
          return {
            canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
            ogTitle: document.querySelector('meta[property="og:title"]')?.content || '',
            description: document.querySelector('meta[name="description"]')?.content || document.querySelector('meta[property="og:description"]')?.content || '',
            title: document.title || '',
            hrefs
          };
        }).catch(() => null);
        if (meta) {
          const u = extractAuthorFromMeta(meta);
          if (u) authors.add(u);
        }
      }
    }
    return [...authors].slice(0, limit);
  } finally {
    page.off('response', onResponse);
  }
}

function countFromLabel(value) {
  const text = String(value || '').toLowerCase();
  const match = text.match(/([\d.,]+)\s*(mil|mill\.?|m|k|thousand|million)?/i);
  if (!match) return null;
  const raw = match[1];
  const suffix = (match[2] || '').toLowerCase();
  let normalized = raw;
  if (raw.includes('.') && raw.includes(',')) {
    const decimal = raw.lastIndexOf('.') > raw.lastIndexOf(',') ? '.' : ',';
    normalized = raw.split(decimal).join('DECIMAL').replace(/[.,]/g, '').replace('DECIMAL', '.');
  } else if (raw.includes(',') || raw.includes('.')) {
    const separator = raw.includes(',') ? ',' : '.';
    const tail = raw.split(separator).at(-1);
    normalized = suffix && tail.length <= 2 ? raw.replace(separator, '.') : raw.split(separator).join('');
  }
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) return null;
  const mult = suffix === 'mil' || suffix === 'k' || suffix === 'thousand' ? 1_000 : suffix.startsWith('mill') || suffix === 'm' || suffix === 'million' ? 1_000_000 : 1;
  return Math.round(amount * mult);
}

/**
 * Lee un perfil abriéndolo como una persona (instagram.com/usuario/).
 * Instagram ya no responde los endpoints web directos, así que se toman los datos de las respuestas
 * que carga la propia página (usuario + publicaciones) y, si faltan, del HTML (meta y encabezado).
 */
export async function readProfile(page, username) {
  const want = String(username).toLowerCase();
  let user = null;
  const media = new Map();
  const scan = (obj, depth = 0) => {
    if (!obj || typeof obj !== 'object' || depth > 8) return;
    if (Array.isArray(obj)) { for (const x of obj.slice(0, 60)) scan(x, depth + 1); return; }
    if (String(obj.username || '').toLowerCase() === want && (obj.biography !== undefined || obj.follower_count !== undefined || obj.edge_followed_by)) user = { ...(user || {}), ...obj };
    const ts = obj.taken_at || obj.taken_at_timestamp;
    const code = obj.code || obj.shortcode;
    if (code && ts && (!obj.user || String(obj.user.username || obj.owner?.username || '').toLowerCase() === want || !obj.user.username)) {
      media.set(code, {
        ts: Number(ts), video: Boolean(obj.is_video || obj.media_type === 2 || obj.product_type === 'clips'),
        likes: Number(obj.like_count ?? obj.edge_liked_by?.count ?? obj.edge_media_preview_like?.count ?? 0),
        comments: Number(obj.comment_count ?? obj.edge_media_to_comment?.count ?? 0)
      });
    }
    for (const v of Object.values(obj)) if (v && typeof v === 'object') scan(v, depth + 1);
  };
  const onResponse = async (res) => {
    try {
      if (!/instagram\.com\/(api\/v1\/|graphql)/i.test(res.url())) return;
      if (!String(res.headers()['content-type'] || '').includes('json')) return;
      scan(await res.json());
    } catch {}
  };
  page.on('response', onResponse);
  try {
    const resp = await page.goto(`https://www.instagram.com/${encodeURIComponent(username)}/`, { waitUntil: 'domcontentloaded', timeout: 45_000 }).catch(() => null);
    if (resp && resp.status() === 404) return null;
    await page.waitForTimeout(3500);
    if (/accounts\/(login|challenge|checkpoint)/i.test(page.url())) throw new Error('La sesión de Instagram de la agencia está cerrada o pide verificación.');
    await page.mouse.wheel(0, 900).catch(() => {});
    await page.waitForTimeout(1800);
    const dom = await page.evaluate(() => {
      const meta = document.querySelector('meta[property="og:description"]')?.content || document.querySelector('meta[name="description"]')?.content || '';
      const header = document.querySelector('header');
      const headerText = header?.innerText || '';
      const links = [...(header?.querySelectorAll('a[href]') || [])].map(a => a.href);
      const ext = links.find(h => /l\.instagram\.com\/\?u=/.test(h)) || links.find(h => !/instagram\.com/.test(h)) || '';
      const anchors = [...document.querySelectorAll('main a[href*="/p/"], main a[href*="/reel/"]')];
      const posts = anchors.map(a => a.getAttribute('href'));
      const firstUnpinned = anchors.find(a => !a.querySelector('svg[aria-label*="ijad" i], svg[aria-label*="pinned" i]'))?.getAttribute('href') || '';
      const ogTitle = document.querySelector('meta[property="og:title"]')?.content || '';
      const highlights = document.querySelectorAll('main [role="menu"] li, main ul[role="list"] li, header ~ div ul li').length;
      const body = document.body?.innerText || '';
      return { meta, headerText, ext, posts: [...new Set(posts)].slice(0, 12), firstUnpinned, ogTitle, highlights, notFound: /esta página no está disponible|page isn't available|sorry, this page/i.test(body), privateAcc: /esta cuenta es privada|this account is private/i.test(body), title: document.title, pic: header?.querySelector('img')?.src || '' };
    }).catch(() => null);
    if (!dom || dom.notFound) return null;
    const statIn = (re) => {
      for (const src of [dom.meta, dom.headerText]) {
        const m = String(src || '').match(new RegExp(`([\\d.,]+\\s*(?:mil|mill\\.?|m|k)?)\\s*(?:${re})`, 'i'));
        if (m) { const n = countFromLabel(m[1]); if (n !== null) return n; }
      }
      return null;
    };
    const u = user || {};
    const followers = Number(u.follower_count ?? u.edge_followed_by?.count ?? statIn('seguidores|followers') ?? 0);
    const following = Number(u.following_count ?? u.edge_follow?.count ?? statIn('seguidos|following') ?? 0);
    const posts = Number(u.media_count ?? u.edge_owner_to_timeline_media?.count ?? statIn('publicaciones|posts') ?? 0);
    const metaName = (String(dom.ogTitle || dom.title || '').match(/^(.*?)\s*\(@/) || [])[1]?.trim() || '';
    let bio = typeof u.biography === 'string' ? u.biography : '';
    if (!bio) {
      const noise = /^(seguir|follow|siguiendo|following|mensaje|message|enviar mensaje|opciones|options|contacto|contact|más|more|ver traducción|see translation|editar perfil|edit profile|ver archivo|view archive|nueva|new|nota\.*|note\.*|compartir perfil|share profile|\d[\d.,\s]*(mil|k|m)?\s*(publicaciones|posts|seguidores|followers|seguidos|following)?)$/i;
      const lines = dom.headerText.split('\n').map(x => x.trim()).filter(l => l && l.toLowerCase() !== want && l !== metaName && !noise.test(l) && !/^(seguido por|followed by)|siguen este perfil|follow this profile|y \d+ más/i.test(l));
      bio = [...new Set(lines)].slice(0, 6).join('\n');
    }
    bio = bio.slice(0, 300);
    let externalUrl = u.external_url || (u.bio_links || [])[0]?.url || '';
    if (!externalUrl && dom.ext) { try { const x = new URL(dom.ext); externalUrl = x.searchParams.get('u') || dom.ext; } catch { externalUrl = dom.ext; } }
    const items = [...media.values()].sort((a, b) => b.ts - a.ts).slice(0, 12);
    let lastTs = items[0]?.ts || null;
    // Sin datos de publicaciones: abrir la más reciente (no fijada) y leer su fecha
    if (!lastTs && dom.firstUnpinned) {
      try {
        await page.goto(new URL(dom.firstUnpinned, 'https://www.instagram.com').href, { waitUntil: 'domcontentloaded', timeout: 30_000 });
        await page.waitForTimeout(2500);
        const iso = await page.evaluate(() => document.querySelector('time[datetime]')?.getAttribute('datetime') || '');
        if (iso) lastTs = Math.floor(Date.parse(iso) / 1000) || null;
      } catch {}
    }
    const gaps = items.slice(0, 9).map(m => m.ts).map((t, i, arr) => (i ? (arr[i - 1] - t) / 86400 : null)).filter(v => v !== null);
    const inter = items.map(m => m.likes + m.comments).filter(n => n > 0);
    const avgInteractions = inter.length ? inter.reduce((a, b) => a + b, 0) / inter.length : null;
    const reelsShare = items.length ? items.filter(m => m.video).length / items.length
      : dom.posts.length ? dom.posts.filter(h => /\/reel\//.test(h)).length / dom.posts.length : null;
    const highlightCount = Number.isFinite(Number(u.highlight_reel_count)) ? Number(u.highlight_reel_count) : null;
    return {
      username: u.username || username,
      fullName: u.full_name || metaName || '',
      bio,
      category: u.category_name || u.business_category_name || u.category || '',
      followers, following, posts,
      isBusiness: Boolean(u.is_business_account || u.is_professional_account || u.is_business),
      isPrivate: Boolean(u.is_private ?? dom.privateAcc),
      externalUrl,
      webPresence: classifyWebPresence(externalUrl, bio),
      highlightCount,
      hasContact: Boolean(u.business_email || u.public_email || u.business_phone_number || u.public_phone_number || u.contact_phone_number || u.whatsapp_number),
      city: u.city_name || (u.business_address_json ? (() => { try { return JSON.parse(u.business_address_json)?.city_name || ''; } catch { return ''; } })() : ''),
      profilePic: u.profile_pic_url || dom.pic || '',
      daysSinceLastPost: lastTs ? Math.floor((Date.now() / 1000 - lastTs) / 86400) : null,
      avgDaysBetweenPosts: gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null,
      reelsShare,
      avgInteractions: avgInteractions === null ? null : Math.round(avgInteractions),
      engagementRate: avgInteractions !== null && followers > 0 ? Math.round((avgInteractions / followers) * 1000) / 10 : null,
      dataSource: user ? 'instagram' : 'pagina'
    };
  } finally {
    page.off('response', onResponse);
  }
}

export async function huntProspects(opts) {
  const hashtags = String(opts.hashtags || '').split(',').map(s => s.trim().replace(/^#/, '')).filter(Boolean);
  const tags = hashtags.length ? hashtags : todaysSearch().hashtags;
  const max = Math.max(5, Math.min(60, Number(opts.max) || 25));
  const minScore = Number(opts['min-score'] ?? 45);
  const exclude = new Set(String(opts.exclude || '').toLowerCase().split(',').filter(Boolean));
  const { context, page } = await launchClientBrowserContext({
    profileDir: opts['profile-dir'], profileName: opts['profile-name'] || '',
    executablePath: opts['executable-path'] || '', sessionFile: opts['session-file'] || ''
  }, { headless: opts.headless !== '0', minimized: true });
  let found = 0;
  let discovery = null;
  try { const { readAgencyDB } = await import('./agency-manager.mjs'); discovery = discoveryConfig(readAgencyDB()); } catch {}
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
        // API oficial de Meta primero (sin navegador); si no es cuenta profesional, se lee la página
        let prof = null;
        if (discovery) {
          try { prof = (await discoverProfile({ igBusinessId: discovery.igBusinessId, token: discovery.token, username: u })).profile; }
          catch (err) { console.log(`⚠️ API de Meta: ${err.message}. Sigo leyendo en el navegador.`); discovery = null; }
        }
        if (!prof) prof = await readProfile(page, u);
        await sleep(jitter(1500, 3000));
        if (!prof) continue;
        const country = detectCountry(prof, tag);
        const { score, reasons, diagnosis, flags, webPresence, services } = scoreProspect({ ...prof, country });
        if (score < minScore) continue;
        found++;
        // Capturas del perfil y de la web (si tiene) para trabajar la carpeta con más claridad
        const shots = opts.shots === '0' ? {} : await captureProspectShots(page, { username: prof.username || u, externalUrl: prof.externalUrl, webPresence });
        console.log(`PROSPECT:${JSON.stringify({ ...prof, country, webPresence, score, reasons, diagnosis, flags, services, source: `#${tag}`, ...(shots.at ? { shots } : {}) })}`);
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
