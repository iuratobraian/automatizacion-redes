import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { publishToIG } from './ig-publisher.mjs';
import { publishToTikTok } from './tiktok-publisher.mjs';
import { publishToYouTube } from './youtube-publisher.mjs';
import { readPostsDB, savePostsDB, readStatsDB, saveStatsDB } from './data-manager.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export async function runVideoPublisherRobot(targetPlatform = 'all') {
  console.log(`🎬 [Robot Publicador de Video Multi-Red] Iniciando ciclo para plataforma: ${targetPlatform}...`);
  const db = readPostsDB();
  const videoExts = ['.mp4', '.mov', '.webm', '.mkv'];

  const videoPosts = db.posts.filter(p => {
    const fn = p.filepath || p.filename || '';
    const ext = path.extname(fn).toLowerCase();
    return p.mediaType === 'video' || videoExts.includes(ext) || fn.includes('/videos/');
  });

  console.log(`📹 Encontrados ${videoPosts.length} post(s) de video en la base de datos.`);

  let processedCount = 0;

  for (const post of videoPosts) {
    let absPath = post.filepath || post.filename || '';
    if (absPath.startsWith('/videos') || absPath.startsWith('/media')) {
      absPath = path.join(ROOT, 'public', absPath);
    }
    if (!path.isAbsolute(absPath)) {
      absPath = path.resolve(ROOT, absPath);
    }

    if (!fs.existsSync(absPath)) {
      console.warn(`⚠️ Video no encontrado en disco: ${absPath}`);
      continue;
    }

    const caption = post.captions?.[0]?.text || `🎬 ${post.title}\n\nLlevá tu trading al siguiente nivel con disciplina y auditoría en TradeShare 🚀\n\n#trading #forex #reels #tiktok #shorts`;
    const title = post.title || 'TradeShare Trading Reel';

    const results = {};

    if (targetPlatform === 'all' || targetPlatform === 'reels' || targetPlatform === 'ig_reel') {
      try {
        console.log(`🚀 [Robot Multi-Red] Publicando Reel en Instagram: ${post.title}`);
        await publishToIG(absPath, caption, 'reel', 'tradeshare.ok', post.id);
        results.ig_reel = { success: true };
      } catch (e) {
        console.error(`❌ Error en Instagram Reel:`, e.message);
        results.ig_reel = { success: false, error: e.message };
      }
    }

    if (targetPlatform === 'all' || targetPlatform === 'tiktok') {
      try {
        console.log(`🚀 [Robot Multi-Red] Publicando TikTok: ${post.title}`);
        await publishToTikTok(absPath, caption, 'tradeshare');
        results.tiktok = { success: true };
      } catch (e) {
        console.error(`❌ Error en TikTok:`, e.message);
        results.tiktok = { success: false, error: e.message };
      }
    }

    if (targetPlatform === 'all' || targetPlatform === 'youtube' || targetPlatform === 'youtube_shorts') {
      try {
        console.log(`🚀 [Robot Multi-Red] Publicando YouTube Short: ${post.title}`);
        await publishToYouTube(absPath, title, caption, 'tradeshare');
        results.youtube_shorts = { success: true };
      } catch (e) {
        console.error(`❌ Error en YouTube Short:`, e.message);
        results.youtube_shorts = { success: false, error: e.message };
      }
    }

    const successKeys = Object.keys(results).filter(k => results[k].success);
    if (successKeys.length > 0) {
      post.status = "Posted";
      post.published = post.published || [];
      post.published.push({
        publishedAt: new Date().toISOString(),
        destinations: successKeys,
        captionId: post.captions?.[0]?.id || "c1"
      });
      processedCount++;
    }
  }

  savePostsDB(db);

  try {
    const stats = readStatsDB();
    stats.networkStats = stats.networkStats || {};
    stats.networkStats.tiktok = (stats.networkStats.tiktok || 0) + processedCount;
    stats.networkStats.youtube = (stats.networkStats.youtube || 0) + processedCount;
    stats.networkStats.reels = (stats.networkStats.reels || 0) + processedCount;
    saveStatsDB(stats);
  } catch (e) {}

  console.log(`🏁 [Robot Multi-Red] Proceso completado. ${processedCount} video(s) procesados exitosamente.`);
  return { success: true, processedCount };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2] ? process.argv[2].replace('--type=', '') : 'all';
  runVideoPublisherRobot(arg).then(() => process.exit(0)).catch(() => process.exit(1));
}
