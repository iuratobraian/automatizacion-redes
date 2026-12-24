#!/usr/bin/env node
/**
 * ig-post-metrics.mjs — Lee los números reales de las publicaciones de una cuenta.
 * ─────────────────────────────────────────────────────────────
 * Abre el perfil de navegador del cliente (con su sesión de Instagram), lee las últimas
 * publicaciones de la cuenta y, para los reels pedidos, sus reproducciones, likes y comentarios.
 * Instagram no muestra guardados ni compartidos fuera de las estadísticas del dueño, así que
 * no se inventan: solo se informan los números que Instagram devuelve.
 *
 * Uso: node ig-post-metrics.mjs --username=cuenta --profile-dir=... [--shortcodes=a,b]
 * Salida: METRICS:{"shortcode":"...","views":0,"likes":0,"comments":0,"takenAt":"..."} por publicación
 *         PROFILE:{"followers":0}
 * Código de salida: 0 OK · 1 error · 2 falta iniciar sesión.
 */
import { fileURLToPath } from 'url';

const IG_APP_ID = '936619743392459';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Código corto de Instagram (lo que va en /reel/XXXX/) → id numérico de la publicación. */
export function shortcodeToPk(code) {
  let id = 0n;
  for (const ch of String(code || '').slice(0, 11)) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return '';
    id = id * 64n + BigInt(v);
  }
  return id.toString();
}

export function shortcodeFromUrl(url) {
  return String(url || '').match(/instagram\.com\/(?:[^/]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/i)?.[1] || '';
}

function parseArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (const a of argv) {
    const m = a.match(/^--([^=]+)=(.*)$/s);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

async function run(opts) {
  const username = String(opts.username || '').replace(/^@/, '');
  if (!username) throw new Error('Falta --username');
  const wanted = String(opts.shortcodes || '').split(',').map(s => s.trim()).filter(Boolean);
  const { launchClientBrowserContext } = await import('./browser-profile-resolver.mjs');
  const { context, page } = await launchClientBrowserContext({
    profileDir: opts['profile-dir'], profileName: opts['profile-name'] || '',
    executablePath: opts['executable-path'] || '', sessionFile: opts['session-file'] || '', igHandle: username
  }, { headless: opts.headless !== '0' });
  try {
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await sleep(3500);
    if (/accounts\/(login|challenge|checkpoint)/i.test(page.url())) {
      console.log('🔐 La cuenta no tiene sesión iniciada en este perfil.');
      return 2;
    }

    const profile = await page.evaluate(async ({ username, appId }) => {
      try {
        // Con tiempo máximo: si Instagram deja la respuesta colgada, el script y su navegador quedaban abiertos.
        const r = await fetch(`/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`, { headers: { 'x-ig-app-id': appId }, signal: AbortSignal.timeout(20_000) });
        if (!r.ok) return null;
        return (await r.json())?.data?.user || null;
      } catch { return null; }
    }, { username, appId: IG_APP_ID });

    const seen = new Set();
    if (profile) {
      console.log(`PROFILE:${JSON.stringify({ followers: profile.edge_followed_by?.count ?? null, posts: profile.edge_owner_to_timeline_media?.count ?? null })}`);
      for (const e of profile.edge_owner_to_timeline_media?.edges || []) {
        const n = e.node || {};
        seen.add(n.shortcode);
        console.log(`METRICS:${JSON.stringify({
          shortcode: n.shortcode,
          isVideo: Boolean(n.is_video),
          views: n.is_video ? (n.video_view_count ?? null) : null,
          likes: n.edge_liked_by?.count ?? n.edge_media_preview_like?.count ?? null,
          comments: n.edge_media_to_comment?.count ?? null,
          takenAt: n.taken_at_timestamp ? new Date(n.taken_at_timestamp * 1000).toISOString() : null,
          source: 'perfil'
        })}`);
      }
    }

    // Detalle por reel: reproducciones de Reels (play_count), que el resumen del perfil no siempre trae
    for (const code of wanted) {
      const pk = shortcodeToPk(code);
      if (!pk) continue;
      const item = await page.evaluate(async ({ pk, appId }) => {
        try {
          const r = await fetch(`/api/v1/media/${pk}/info/`, { headers: { 'x-ig-app-id': appId }, signal: AbortSignal.timeout(20_000) });
          if (!r.ok) return null;
          return (await r.json())?.items?.[0] || null;
        } catch { return null; }
      }, { pk, appId: IG_APP_ID });
      if (item) {
        console.log(`METRICS:${JSON.stringify({
          shortcode: code,
          isVideo: item.media_type === 2,
          views: item.play_count ?? item.ig_play_count ?? item.view_count ?? null,
          likes: item.like_count ?? null,
          comments: item.comment_count ?? null,
          takenAt: item.taken_at ? new Date(item.taken_at * 1000).toISOString() : null,
          source: 'detalle'
        })}`);
      } else if (!seen.has(code)) {
        console.log(`⚠️ No se pudieron leer los números de ${code}.`);
      }
      await sleep(1200 + Math.random() * 1500);
    }
    console.log('✅ Métricas leídas.');
    return 0;
  } finally {
    await context.close().catch(() => {});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run(parseArgs())
    .then(code => process.exit(code))
    .catch(err => { console.error(`❌ ${err.message}`); process.exit(1); });
}
