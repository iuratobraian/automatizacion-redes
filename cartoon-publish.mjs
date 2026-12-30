/**
 * Publicación de los dibujos animados: de cada capítulo terminado salen 3 piezas que se refuerzan entre sí.
 *  - Reel: el video completo (también TikTok y YouTube Shorts).
 *  - Historia: el clip 1 (el gancho) con "Mirá cómo termina en el reel de mi perfil".
 *  - Feed: carrusel con un cuadro de cada escena; el último dice que el final está en Reels.
 * Las piezas se cargan como posts del cliente (client.posts) y las publica el publicador de siempre a su hora.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const ffmpeg = () => process.env.FFMPEG_PATH || 'ffmpeg';
const FONT = ['/usr/share/fonts/google-noto/NotoSans-Black.ttf', '/usr/share/fonts/google-noto/NotoSans-Bold.ttf', '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf'].find(f => fs.existsSync(f)) || '';

export const STORY_TEXT = '👉 Mirá cómo termina en el reel de mi perfil';
export const PIEZAS = ['reel', 'historia', 'feed'];
export const REDES = ['instagram', 'tiktok', 'youtube'];

/** Escapa texto para drawtext de ffmpeg. */
const drawEsc = t => String(t).replace(/\\/g, '\\\\').replace(/'/g, '\u2019').replace(/:/g, '\\:').replace(/%/g, '\\%');

/** Un cuadro del medio de cada clip, recortado a 4:5 (1080x1350) para el carrusel. El último lleva el cartel hacia Reels. */
export async function buildFeedFrames(dir, clips, { titulo = '' } = {}) {
  const out = [];
  for (const [i, clip] of clips.entries()) {
    const file = path.join(dir, `feed-${i + 1}.jpg`);
    const last = i === clips.length - 1;
    let vf = 'scale=1080:-2,crop=1080:1350';
    if (FONT && (last || (i === 0 && titulo))) {
      const text = last ? 'El final está en Reels ▶' : titulo.slice(0, 40);
      vf += `,drawbox=x=0:y=ih-260:w=iw:h=260:color=black@0.55:t=fill,drawtext=fontfile=${FONT}:text='${drawEsc(text)}':fontcolor=white:fontsize=64:x=(w-text_w)/2:y=h-170`;
    }
    await execFileAsync(ffmpeg(), ['-y', '-ss', '4', '-i', clip, '-frames:v', '1', '-vf', vf, '-q:v', '3', file], { timeout: 60_000 })
      .catch(() => execFileAsync(ffmpeg(), ['-y', '-i', clip, '-frames:v', '1', '-vf', vf, '-q:v', '3', file], { timeout: 60_000 }));
    if (fs.existsSync(file)) out.push(file);
  }
  return out;
}

/** Próximo horario libre: a partir de mañana, a la hora elegida, sin repetir día con otro capítulo del mismo cliente. */
export function nextSlot(ocupados = [], { hora = 19, desde = new Date() } = {}) {
  const dias = new Set(ocupados.filter(Boolean).map(d => new Date(d).toDateString()));
  const t = new Date(desde);
  t.setDate(t.getDate() + 1);
  t.setHours(hora, 0, 0, 0);
  for (let i = 0; i < 60 && dias.has(t.toDateString()); i++) t.setDate(t.getDate() + 1);
  return t;
}

const caption = story => [story.caption, (story.hashtags || []).map(h => (h.startsWith('#') ? h : `#${h}`)).join(' ')].filter(Boolean).join('\n\n');

/** Las 3 piezas de un capítulo como posts listos para cargar en el cliente. */
export function planPublications(base, historia, { cuando, redes = { tiktok: true } } = {}) {
  const t0 = new Date(cuando);
  const at = min => new Date(t0.getTime() + min * 60_000).toISOString();
  const s = historia.story;
  const titulo = historia.capitulo ? `${s.titulo} · Cap. ${historia.capitulo}` : s.titulo;
  const posts = {
    reel: { type: 'reel', title: `🎬 ${titulo}`, caption: caption(s), mediaUrl: `${base}/reel.mp4`, scheduledAt: at(0), autoPublish: true, alsoTikTok: redes.tiktok !== false },
    historia: { type: 'story', title: `📲 ${titulo} (historia)`, mediaUrl: `${base}/clip-01.mp4`, storyText: STORY_TEXT, scheduledAt: at(20), autoPublish: true },
    feed: (historia.archivos?.feed || []).length >= 2
      ? { type: 'feed', title: `🖼️ ${titulo} (carrusel)`, caption: `${s.titulo}: ¿cómo termina? 👉 El capítulo completo está en Reels.\n\n${caption(s)}`.trim(), mediaUrls: historia.archivos.feed.map(f => `${base}/${f}`), scheduledAt: at(180), autoPublish: true }
      : null
  };
  for (const k of Object.keys(posts)) if (!posts[k]) delete posts[k];
  return posts;
}

/** Estado de una pieza a partir del post del cliente (lo actualiza el publicador). */
export function pieceState(post) {
  if (!post) return { estado: 'sin-post' };
  const publicado = post.status === 'published' || post.publishState === 'published';
  const error = post.publishState === 'error' || post.status === 'failed';
  return {
    estado: publicado ? 'publicado' : error ? 'error' : /publishing|running/.test(post.publishState || '') ? 'publicando' : 'programado',
    programado: post.scheduledAt || null,
    publicadoEn: post.publishedAt || null,
    url: post.igPostUrl || '',
    error: error ? String(post.lastPublishError || '').slice(0, 200) : '',
    tiktok: post.tiktok ? { estado: post.tiktok.state || 'pending', url: post.tiktok.url || post.tiktok.postUrl || '' } : null,
    metricas: metricsOf(post)
  };
}

/** Vistas/likes/comentarios que haya juntado el sistema para ese post. */
export function metricsOf(post) {
  if (!post) return null;
  const n = v => (Number.isFinite(Number(v)) ? Number(v) : null);
  // El sistema las junta solo: post.metrics (cada 48 h, de 1 a 21 días de publicado) y los campos planos de Meta.
  const views = n(post.metrics?.views ?? post.views ?? post.plays);
  const likes = n(post.metrics?.likes ?? post.likes);
  const comments = n(post.metrics?.comments ?? post.comments);
  if (views == null && !likes && !comments) return null;
  return { views, likes, comments, reach: n(post.reach), shares: n(post.shares), ...(n(post.avgWatchSec) ? { avgWatchSec: n(post.avgWatchSec) } : {}), at: post.metrics?.collectedAt || post.metricsUpdatedAt || null };
}

/** Resumen de resultados para decidir cada cuánto publicar: promedio por capítulo y mejor día/hora. */
export function resultsSummary(historias) {
  const pub = historias.filter(h => h.publicacion?.reel?.estado === 'publicado');
  const withViews = pub.map(h => ({ h, m: h.publicacion.reel.metricas })).filter(x => x.m?.views != null);
  const avg = withViews.length ? Math.round(withViews.reduce((a, x) => a + x.m.views, 0) / withViews.length) : null;
  const best = withViews.sort((a, b) => b.m.views - a.m.views)[0] || null;
  const porDia = {};
  for (const x of withViews) {
    const d = new Date(x.h.publicacion.reel.publicadoEn || x.h.publicacion.reel.programado).toLocaleDateString('es-AR', { weekday: 'long' });
    (porDia[d] ||= []).push(x.m.views);
  }
  const mejorDia = Object.entries(porDia).map(([d, v]) => [d, v.reduce((a, b) => a + b, 0) / v.length]).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  return { publicados: pub.length, conVistas: withViews.length, promedioVistas: avg, mejor: best ? { id: best.h.id, titulo: best.h.story.titulo, views: best.m.views } : null, mejorDia };
}
