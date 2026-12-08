import fs from 'fs';
import { launchClientBrowserContext } from './browser-profile-resolver.mjs';

const POST_URL = /\/(?:p|reel|reels|tv)\/[\w-]+/;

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
  const multiplier = suffix === 'mil' || suffix === 'k' || suffix === 'thousand' ? 1_000
    : suffix.startsWith('mill') || suffix === 'm' || suffix === 'million' ? 1_000_000 : 1;
  return Math.round(amount * multiplier);
}

export async function scrapeInstagramAccount({ handle, profileDir, profileName, executablePath, sessionFile, maxPosts = 18 }) {
  const username = String(handle || '').replace(/^@/, '').trim();
  if (!/^[\w.]{1,30}$/.test(username)) throw new Error('El usuario de Instagram no tiene un formato válido.');

  const { context, page } = await launchClientBrowserContext(
    { profileDir, profileName, executablePath, sessionFile },
    { headless: true, viewport: { width: 1365, height: 900 }, locale: 'es-AR' }
  );
  try {
    await page.goto(`https://www.instagram.com/${encodeURIComponent(username)}/`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForTimeout(2800);
    if (/accounts\/(login|challenge|checkpoint)/i.test(page.url())) {
      throw new Error('La sesión no está iniciada o Instagram solicita una verificación. Abrí "🌐 Perfil IG" e iniciá sesión manualmente.');
    }
    const pageText = await page.locator('body').innerText({ timeout: 10_000 }).catch(() => '');
    if (/sorry, this page|page isn't available|página no está disponible/i.test(pageText)) {
      throw new Error('Instagram no mostró ese perfil. Verificá el usuario y los permisos de la cuenta.');
    }

    const headerText = await page.locator('header').first().innerText({ timeout: 5_000 }).catch(() => '');
    const headerListItems = await page.locator('header ul li, header section ul li').allInnerTexts().catch(() => []);
    const metaDesc = await page.locator('meta[property="og:description"], meta[name="description"]').first().getAttribute('content').catch(() => '') || '';
    const profilePicUrl = await page.evaluate(() => {
      const headerImg = document.querySelector('header img');
      if (headerImg?.src && !headerImg.src.startsWith('data:')) return headerImg.src;
      const ogImg = document.querySelector('meta[property="og:image"]');
      return ogImg?.getAttribute('content') || null;
    }).catch(() => null);
    const links = await page.locator('a[href]').evaluateAll(els => els.map(a => {
      const img = a.querySelector('img');
      return {
        href: a.href,
        label: (a.getAttribute('aria-label') || a.innerText || '').trim(),
        title: (a.querySelector('span[title]')?.getAttribute('title') || a.getAttribute('title') || '').trim(),
        mediaUrl: img?.src || '',
        alt: (img?.alt || '').trim()
      };
    }));
    const visiblePosts = [...new Map(links.filter(x => {
      const url = new URL(x.href, 'https://www.instagram.com/');
      return url.hostname === 'www.instagram.com' && POST_URL.test(url.pathname);
    }).map(x => {
      const url = new URL(x.href, 'https://www.instagram.com/');
      const type = /\/reel/i.test(url.pathname) ? 'reel' : 'feed';
      return [url.pathname, { url: url.href, mediaUrl: x.mediaUrl || null, caption: x.alt || x.label || '', type, label: x.label || null }];
    })).values()].slice(0, maxPosts);

    const extractStat = (label) => {
      const labelRe = new RegExp(label, 'i');
      for (const item of links) {
        if (labelRe.test(item.label)) {
          const parsed = countFromLabel(item.title || item.label);
          if (parsed !== null) return parsed;
        }
      }
      for (const li of headerListItems) {
        if (labelRe.test(li)) {
          const m = li.match(new RegExp(`([\\d.,]+\\s*(?:mil|mill\\.?|m|k|thousand|million)?)\\s*${label}`, 'i'));
          if (m) {
            const parsed = countFromLabel(m[1]);
            if (parsed !== null) return parsed;
          }
          const anyNum = li.match(/[\d.,]+\s*(?:mil|mill\.?|m|k|thousand|million)?/i);
          if (anyNum) {
            const parsed = countFromLabel(anyNum[0]);
            if (parsed !== null) return parsed;
          }
        }
      }
      for (const sourceText of [headerText, metaDesc]) {
        const textMatch = String(sourceText || '').match(new RegExp(`([\\d.,]+\\s*(?:mil|mill\\.?|m|k|thousand|million)?)\\s+${label}`, 'i'));
        if (textMatch) {
          const parsed = countFromLabel(textMatch[1]);
          if (parsed !== null) return parsed;
        }
      }
      return null;
    };

    const isLoggedIn = (await page.locator('a[href*="/direct/"], svg[aria-label="Inicio"], svg[aria-label="Home"], svg[aria-label="Nueva publicación"], svg[aria-label="New post"]').count().catch(() => 0)) > 0;
    const title = await page.title().catch(() => '');
    const uiNoiseRe = /^(seguir|follow|siguiendo|following|mensaje|message|enviar mensaje|publicaciones|posts|seguidores|followers|seguidos|following|editar perfil|edit profile|ver archivo|view archive|compartir perfil|share profile|panel para profesionales|professional dashboard|herramientas publicitarias|ad tools|ver estadísticas|view insights|estadísticas|insights|más|more|ver traducción|see translation|opciones|options|contacto|contact|llamar|call|correo|email|cómo llegar|directions|tienda|shop|ver tienda|view shop)$/i;
    const statLineRe = /^\d[\d.,\s]*(mil|mill\.?|m|k|thousand|million)?\s*(publicaciones|posts|seguidores|followers|seguidos|following)?$/i;
    const headerLines = headerText.split('\n').map(x => x.trim()).filter(Boolean);
    const profileName = headerLines.find(x => x.toLowerCase() !== username.toLowerCase() && !uiNoiseRe.test(x) && !/^\d/.test(x)) || null;
    const bioLines = headerLines.filter(l => {
      if (l.toLowerCase() === username.toLowerCase()) return false;
      if (profileName && l === profileName) return false;
      if (uiNoiseRe.test(l) || statLineRe.test(l)) return false;
      if (/^(seguido por|followed by|y \d+ más|and \d+ more)/i.test(l)) return false;
      return true;
    });
    const bio = bioLines.slice(0, 8).join('\n') || null;
    return {
      handle: username,
      profileName,
      profilePicUrl,
      bio,
      followers: extractStat('followers|seguidores'),
      following: extractStat('following|seguidos'),
      postsTotal: extractStat('posts|publicaciones'),
      visiblePosts,
      postsVisibleCount: visiblePosts.length,
      isLoggedIn,
      title,
      source: 'Instagram web visible UI (Playwright)',
      limitations: ['Solo datos visibles para esta sesión.', 'Mensajes privados e Insights no se consultan mediante este recolector.'],
      scrapedAt: new Date().toISOString()
    };
  } finally {
    await context.close();
  }
}
