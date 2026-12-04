import { chromium } from 'playwright';

const POST_URL = /\/(?:p|reel|reels|tv)\/[\w-]+/;

function countFromLabel(value) {
  const text = String(value || '').toLowerCase();
  const match = text.match(/([\d.,]+)\s*(mil|m|k|thousand|million)?/i);
  if (!match) return null;
  const raw = match[1];
  const suffix = match[2];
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
  const multiplier = suffix === 'mil' || suffix === 'k' || suffix === 'thousand' ? 1_000
    : suffix === 'm' || suffix === 'million' ? 1_000_000 : 1;
  return Math.round(amount * multiplier);
}

export async function scrapeInstagramAccount({ handle, profileDir, maxPosts = 18 }) {
  const username = String(handle || '').replace(/^@/, '').trim();
  if (!/^[\w.]{1,30}$/.test(username)) throw new Error('El usuario de Instagram no tiene un formato válido.');

  const context = await chromium.launchPersistentContext(profileDir, {
    headless: true,
    viewport: { width: 1365, height: 900 },
    locale: 'es-AR',
    timeout: 45_000
  });
  try {
    const page = context.pages()[0] || await context.newPage();
    await page.goto(`https://www.instagram.com/${encodeURIComponent(username)}/`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForTimeout(2500);
    if (/accounts\/(login|challenge|checkpoint)/i.test(page.url())) {
      throw new Error('La sesión no está iniciada o Instagram solicita una verificación. Abrí el perfil de navegador e iniciá sesión manualmente.');
    }
    const pageText = await page.locator('body').innerText({ timeout: 10_000 }).catch(() => '');
    if (/sorry, this page|page isn't available|página no está disponible/i.test(pageText)) {
      throw new Error('Instagram no mostró ese perfil. Verificá el usuario y los permisos de la cuenta.');
    }
    const headerText = await page.locator('header').first().innerText({ timeout: 5_000 }).catch(() => '');
    const links = await page.locator('a[href]').evaluateAll(els => els.map(a => ({
      href: a.href,
      label: (a.getAttribute('aria-label') || a.innerText || '').trim()
    })));
    const visiblePosts = [...new Map(links.filter(x => {
      const url = new URL(x.href, 'https://www.instagram.com/');
      return url.hostname === 'www.instagram.com' && POST_URL.test(url.pathname);
    }).map(x => {
      const url = new URL(x.href, 'https://www.instagram.com/');
      return [url.pathname, { url: url.href, label: x.label || null }];
    })).values()].slice(0, maxPosts);

    const extractStat = (label) => {
      const match = links.find(x => new RegExp(label, 'i').test(x.label));
      if (match) return countFromLabel(match.label);
      const textMatch = headerText.match(new RegExp(`([\\d.,]+\\s*(?:mil|m|k|thousand|million)?)\\s+${label}`, 'i'));
      return textMatch ? countFromLabel(textMatch[1]) : null;
    };
    const title = await page.title().catch(() => '');
    const headerLines = headerText.split('\n').map(x => x.trim()).filter(Boolean);
    const profileName = headerLines.find(x => x.toLowerCase() !== username.toLowerCase() && !/^(seguir|follow|mensaje|message|publicaciones|posts|seguidores|followers|seguidos|following)$/i.test(x)) || null;
    const bio = headerLines
      .filter(l => l !== username && l !== profileName && !/^\d[\d.,\s]*(mil|m|k)?\s*(publicaciones|posts|seguidores|followers|seguidos|following)$/i.test(l) && !/^(seguir|follow|siguiendo|following|mensaje|message|editar perfil|edit profile)$/i.test(l))
      .slice(0, 6)
      .join(' · ') || null;
    return {
      handle: username,
      profileName,
      bio,
      followers: extractStat('followers|seguidores'),
      following: extractStat('following|seguidos'),
      postsTotal: extractStat('posts|publicaciones'),
      visiblePosts,
      postsVisibleCount: visiblePosts.length,
      title,
      source: 'Instagram web visible UI (Playwright)',
      limitations: ['Solo datos visibles para esta sesión.', 'Mensajes privados e Insights no se consultan mediante este recolector.'],
      scrapedAt: new Date().toISOString()
    };
  } finally {
    await context.close();
  }
}
