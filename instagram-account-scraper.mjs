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

// viewerHandle: cuenta cuyo Chrome se usa para mirar (ej. la de la agencia mirando a un prospecto). Sin él, cada cuenta se mira desde su propio perfil.
export async function scrapeInstagramAccount({ handle, profileDir, profileName, executablePath, sessionFile, maxPosts = 18, useMyChrome = false, viewerHandle = '' }) {
  const username = String(handle || '').replace(/^@/, '').trim();
  if (!/^[\w.]{1,30}$/.test(username)) throw new Error('El usuario de Instagram no tiene un formato válido.');

  const { context, page } = await launchClientBrowserContext(
    { profileDir, profileName, executablePath, sessionFile, igHandle: String(viewerHandle || '').replace(/^@/, '') || username },
    { headless: true, viewport: { width: 1365, height: 900 }, locale: 'es-AR' }
  );

  let apiUser = null;
  const apiPosts = new Map();
  const collectMediaNode = (node) => {
    if (!node || typeof node !== 'object') return;
    const code = node.code || node.shortcode;
    if (code) {
      const likes = Number(node.like_count ?? node.edge_media_preview_like?.count ?? node.edge_liked_by?.count ?? 0);
      const comments = Number(node.comment_count ?? node.edge_media_to_comment?.count ?? 0);
      const views = Number(node.play_count ?? node.video_view_count ?? node.view_count ?? 0);
      const isCarousel = node.media_type === 8 || node.__typename === 'GraphSidecar' || Array.isArray(node.carousel_media);
      const isReel = node.product_type === 'clips' || node.is_video || node.media_type === 2 || node.__typename === 'GraphVideo';
      const format = isReel ? 'reel' : isCarousel ? 'carousel' : 'feed';
      const caption = node.caption?.text || node.edge_media_to_caption?.edges?.[0]?.node?.text || '';
      const thumb = node.image_versions2?.candidates?.[0]?.url || node.display_url || node.thumbnail_src || null;
      const ts = node.taken_at ? new Date(node.taken_at * 1000).toISOString()
        : node.taken_at_timestamp ? new Date(node.taken_at_timestamp * 1000).toISOString() : null;
      apiPosts.set(code, {
        id: String(node.id || node.pk || code),
        shortcode: code,
        url: `https://www.instagram.com/${isReel ? 'reel' : 'p'}/${code}/`,
        format,
        likes: Number.isFinite(likes) ? likes : 0,
        comments: Number.isFinite(comments) ? comments : 0,
        views: Number.isFinite(views) && views > 0 ? views : null,
        caption: String(caption || '').slice(0, 220),
        thumbnailUrl: thumb,
        timestamp: ts
      });
    }
  };
  const scanJson = (obj, depth = 0) => {
    if (!obj || typeof obj !== 'object' || depth > 7) return;
    if (obj.username && String(obj.username).toLowerCase() === username.toLowerCase() && (obj.biography !== undefined || obj.edge_followed_by || obj.follower_count !== undefined)) {
      apiUser = { ...(apiUser || {}), ...obj };
    }
    if (obj.code || obj.shortcode) collectMediaNode(obj);
    if (Array.isArray(obj)) {
      for (const item of obj.slice(0, 40)) scanJson(item, depth + 1);
    } else {
      for (const v of Object.values(obj)) {
        if (v && typeof v === 'object') scanJson(v, depth + 1);
      }
    }
  };
  page.on('response', async (res) => {
    try {
      const u = res.url();
      if (!/instagram\.com\/(?:api\/v1\/|graphql)/i.test(u)) return;
      const ct = res.headers()['content-type'] || '';
      if (!ct.includes('json')) return;
      const data = await res.json().catch(() => null);
      if (data) scanJson(data);
    } catch {}
  });

  try {
    await page.goto(`https://www.instagram.com/${encodeURIComponent(username)}/`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForTimeout(3200);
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
    const domBio = bioLines.slice(0, 8).join('\n') || null;
    const bio = (typeof apiUser?.biography === 'string' && apiUser.biography.trim()) ? apiUser.biography.trim() : domBio;
    const followers = Number.isFinite(Number(apiUser?.follower_count ?? apiUser?.edge_followed_by?.count))
      ? Number(apiUser.follower_count ?? apiUser.edge_followed_by?.count)
      : extractStat('followers|seguidores');
    const following = Number.isFinite(Number(apiUser?.following_count ?? apiUser?.edge_follow?.count))
      ? Number(apiUser.following_count ?? apiUser.edge_follow?.count)
      : extractStat('following|seguidos');
    const postsTotal = Number.isFinite(Number(apiUser?.media_count ?? apiUser?.edge_owner_to_timeline_media?.count))
      ? Number(apiUser.media_count ?? apiUser.edge_owner_to_timeline_media?.count)
      : extractStat('posts|publicaciones');
    const finalProfileName = (apiUser?.full_name && String(apiUser.full_name).trim()) || profileName;
    const finalProfilePicUrl = apiUser?.profile_pic_url_hd || apiUser?.profile_pic_url || profilePicUrl;

    // Scrape /accounts/insights/ when logged in to get Reach, Views, Interactions, Profile Visits
    let reach28d = null;
    let views28d = null;
    let accountsEngaged28d = null;
    let totalInteractions28d = null;
    let profileViews28d = null;
    if (isLoggedIn) {
      try {
        await page.goto('https://www.instagram.com/accounts/insights/', { waitUntil: 'domcontentloaded', timeout: 18_000 });
        await page.waitForTimeout(2600);
        const insightsText = await page.locator('body').innerText({ timeout: 5_000 }).catch(() => '');
        const extractInsightNum = (patterns) => {
          for (const pat of patterns) {
            const m = insightsText.match(pat);
            if (m && m[1]) {
              const parsed = countFromLabel(m[1]);
              if (parsed !== null) return parsed;
            }
          }
          return null;
        };
        reach28d = extractInsightNum([
          /(?:cuentas alcanzadas|accounts reached)[^\d\n]{0,30}([\d.,]+\s*(?:mil|mill\.?|m|k)?)/i,
          /([\d.,]+\s*(?:mil|mill\.?|m|k)?)\s*(?:cuentas alcanzadas|accounts reached)/i
        ]);
        views28d = extractInsightNum([
          /(?:visualizaciones|reproducciones|views)[^\d\n]{0,30}([\d.,]+\s*(?:mil|mill\.?|m|k)?)/i,
          /([\d.,]+\s*(?:mil|mill\.?|m|k)?)\s*(?:visualizaciones|reproducciones|views)/i
        ]);
        accountsEngaged28d = extractInsightNum([
          /(?:cuentas que interactuaron|accounts engaged)[^\d\n]{0,30}([\d.,]+\s*(?:mil|mill\.?|m|k)?)/i,
          /([\d.,]+\s*(?:mil|mill\.?|m|k)?)\s*(?:cuentas que interactuaron|accounts engaged)/i
        ]);
        totalInteractions28d = extractInsightNum([
          /(?:interacciones con el contenido|content interactions|interacciones totales|total interactions)[^\d\n]{0,30}([\d.,]+\s*(?:mil|mill\.?|m|k)?)/i,
          /([\d.,]+\s*(?:mil|mill\.?|m|k)?)\s*(?:interacciones con el contenido|content interactions)/i
        ]);
        profileViews28d = extractInsightNum([
          /(?:visitas al perfil|actividad del perfil|profile visits|profile activity)[^\d\n]{0,30}([\d.,]+\s*(?:mil|mill\.?|m|k)?)/i,
          /([\d.,]+\s*(?:mil|mill\.?|m|k)?)\s*(?:visitas al perfil|profile visits)/i
        ]);
      } catch {
        // Non-fatal: personal accounts or restricted views may not expose /accounts/insights/
      }
    }

    // Build per-post metrics & breakdown from intercepted API posts + visible DOM posts
    const apiPostsArr = [...apiPosts.values()];
    const mergedPosts = visiblePosts.map(vp => {
      const m = vp.url.match(/\/(?:p|reel|reels|tv)\/([\w-]+)/);
      const code = m?.[1];
      const ap = code ? apiPosts.get(code) : null;
      return {
        id: ap?.id || code || vp.url,
        permalink: vp.url,
        mediaType: ap?.format === 'reel' ? 'VIDEO' : 'IMAGE',
        format: ap?.format || vp.type || 'feed',
        caption: ap?.caption || vp.caption || '',
        timestamp: ap?.timestamp || null,
        thumbnailUrl: vp.mediaUrl || ap?.thumbnailUrl || null,
        likes: ap?.likes ?? 0,
        comments: ap?.comments ?? 0,
        reach: null,
        views: ap?.views ?? null,
        saved: null,
        shares: null,
        engagement: (ap?.likes ?? 0) + (ap?.comments ?? 0)
      };
    });
    const postMetricsSource = mergedPosts.length ? mergedPosts : apiPostsArr.map(ap => ({
      id: ap.id,
      permalink: ap.url,
      mediaType: ap.format === 'reel' ? 'VIDEO' : 'IMAGE',
      format: ap.format,
      caption: ap.caption,
      timestamp: ap.timestamp,
      thumbnailUrl: ap.thumbnailUrl,
      likes: ap.likes,
      comments: ap.comments,
      reach: null,
      views: ap.views,
      saved: null,
      shares: null,
      engagement: ap.likes + ap.comments
    }));

    const postCount = Math.max(1, postMetricsSource.length);
    const totalLikes = postMetricsSource.reduce((s, p) => s + (p.likes || 0), 0);
    const totalComments = postMetricsSource.reduce((s, p) => s + (p.comments || 0), 0);
    const totalPostViews = postMetricsSource.reduce((s, p) => s + (p.views || 0), 0);
    const totalEngagement = postMetricsSource.reduce((s, p) => s + (p.engagement || 0), 0);
    const avgEngagementPerPost = postMetricsSource.length ? totalEngagement / postCount : 0;
    let engagementRate = followers > 0
      ? Number(((avgEngagementPerPost / followers) * 100).toFixed(2))
      : 0;
    if (engagementRate === 0 && followers > 0) {
      const fallbackInteractions = totalInteractions28d || accountsEngaged28d || 0;
      if (fallbackInteractions > 0) {
        engagementRate = Number(((fallbackInteractions / followers) * 100).toFixed(2));
      }
    }

    const summarizeFormat = (fmt) => {
      const items = postMetricsSource.filter(p => p.format === fmt);
      const n = items.length;
      if (!n) return { count: 0, avgReach: 0, avgLikes: 0, avgEngagement: 0 };
      return {
        count: n,
        avgReach: 0,
        avgLikes: Math.round(items.reduce((s, p) => s + (p.likes || 0), 0) / n),
        avgEngagement: Math.round(items.reduce((s, p) => s + (p.engagement || 0), 0) / n)
      };
    };

    const topPosts = [...postMetricsSource]
      .sort((a, b) => (b.engagement + (b.views || 0) * 0.05) - (a.engagement + (a.views || 0) * 0.05))
      .slice(0, 8);

    const insights = {
      source: 'Bot Scraper IG (Playwright Local)',
      updatedAt: new Date().toISOString(),
      warnings: [],
      account: {
        username,
        name: finalProfileName,
        biography: bio,
        profilePictureUrl: finalProfilePicUrl,
        followers: followers || 0,
        following: following || 0,
        mediaCount: postsTotal || 0,
        reach28d: reach28d ?? 0,
        views28d: views28d ?? totalPostViews,
        profileViews28d: profileViews28d ?? 0,
        accountsEngaged28d: accountsEngaged28d ?? 0,
        totalInteractions28d: totalInteractions28d ?? totalEngagement,
        engagementRate,
        avgLikes: Math.round(totalLikes / postCount),
        avgComments: Math.round(totalComments / postCount),
        avgSaves: 0,
        avgShares: 0,
        avgReach: 0,
        totalSaves: 0,
        totalShares: 0
      },
      breakdown: {
        reel: summarizeFormat('reel'),
        feed: summarizeFormat('feed'),
        carousel: summarizeFormat('carousel')
      },
      topPosts
    };

    return {
      handle: username,
      profileName: finalProfileName,
      profilePicUrl: finalProfilePicUrl,
      bio,
      followers,
      following,
      postsTotal,
      visiblePosts,
      postsVisibleCount: visiblePosts.length,
      isLoggedIn,
      title,
      insights,
      source: 'Bot Scraper IG (Playwright Local)',
      limitations: [],
      scrapedAt: new Date().toISOString()
    };
  } finally {
    await context.close();
  }
}
