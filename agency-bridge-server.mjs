import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { mountAgencyRoutes } from './agency-routes.mjs';
import { readAgencyDB, saveAgencyDB, upsertClientMonthlyStats, BROWSER_PROFILES_DIR, DATA_DIR } from './agency-manager.mjs';
import { scrapeInstagramAccount } from './instagram-account-scraper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.AGENCY_PORT || 5680;

app.use(cors());
app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});
app.use(express.json({ limit: '150mb' }));
app.use(express.urlencoded({ extended: true, limit: '150mb' }));

// Servir también media local para vistas previas y videos HD en el panel
app.use('/media', express.static(path.join(__dirname, 'media')));

mountAgencyRoutes(app, null);

app.get('/', (req, res) => {
  res.redirect('/agency');
});

async function runDailyStatsBot() {
  try {
    const db = readAgencyDB();
    const today = new Date().toISOString().slice(0, 10);
    for (const client of db.clients || []) {
      if (!client.igHandle || !client.igConnected) continue;
      const alreadyToday = (client.statsHistory || []).some(s => s.date === today);
      if (alreadyToday) continue;
      const profileDir = path.join(BROWSER_PROFILES_DIR, client.id);
      const sessionFile = path.join(DATA_DIR, client.sessionFile || `instagram_auth_${client.igHandle}.json`);
      if (!fs.existsSync(profileDir) && !fs.existsSync(sessionFile)) continue;
      if (!fs.existsSync(profileDir)) fs.mkdirSync(profileDir, { recursive: true });
      try {
        const snapshot = await scrapeInstagramAccount({ handle: client.igHandle, profileDir, sessionFile });
        const freshDb = readAgencyDB();
        const target = freshDb.clients.find(c => c.id === client.id);
        if (target && snapshot) {
          target.instagramSnapshot = snapshot;
          target.metrics = target.metrics || {};
          if (Number.isFinite(snapshot.followers)) {
            if (!(target.metrics.followersStart > 0)) target.metrics.followersStart = snapshot.followers;
            target.metrics.followers = snapshot.followers;
          }
          if (Number.isFinite(snapshot.postsTotal)) target.metrics.postsPublished = snapshot.postsTotal;
          target.statsHistory = Array.isArray(target.statsHistory) ? target.statsHistory : [];
          target.statsHistory.unshift({
            date: today,
            followers: target.metrics.followers || 0,
            postsPublished: target.metrics.postsPublished || 0,
            engagementRate: target.metrics.engagementRate || 0,
            reachMonthly: target.metrics.reachMonthly || 0,
            source: 'Bot Diario 24h (IG Scraper)',
            collectedAt: new Date().toISOString()
          });
          target.statsHistory = target.statsHistory.slice(0, 30);
          upsertClientMonthlyStats(target, {
            followersEnd: target.metrics.followers || 0,
            postsPublished: target.metrics.postsPublished || 0
          });
          saveAgencyDB(freshDb);
          console.log(`📊 [Stats Bot 24h] Actualizado @${client.igHandle}: ${snapshot.followers ?? '?'} seguidores · ${snapshot.postsTotal ?? '?'} posts`);
        }
      } catch (err) {
        console.warn(`📊 [Stats Bot 24h] Saltando @${client.igHandle}: ${err.message}`);
      }
    }
  } catch (e) {
    console.warn('[Stats Bot 24h] Error:', e.message);
  }
}

let fabricaReelsProc = null;
function startFabricaDeReelsServer() {
  const reelsDir = path.join(__dirname, 'fabrica de reels');
  const reelsServer = path.join(reelsDir, 'server.mjs');
  if (!fs.existsSync(reelsServer)) return;

  const reelsPort = process.env.REELS_PORT || '4173';
  fabricaReelsProc = spawn(process.execPath, [reelsServer], {
    cwd: reelsDir,
    env: { ...process.env, REELS_PORT: reelsPort },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  fabricaReelsProc.stdout?.on('data', d => {
    const line = d.toString().trim();
    if (line) console.log(`🎬 [Fábrica de Reels] ${line}`);
  });
  fabricaReelsProc.stderr?.on('data', d => {
    const line = d.toString().trim();
    if (line && !line.includes('EADDRINUSE')) {
      console.warn(`🎬 [Fábrica de Reels] ${line}`);
    }
  });
  fabricaReelsProc.on('exit', () => { fabricaReelsProc = null; });
}

function stopFabricaDeReelsServer() {
  if (fabricaReelsProc && !fabricaReelsProc.killed) {
    try { fabricaReelsProc.kill('SIGTERM'); } catch (_) {}
  }
}
process.on('exit', stopFabricaDeReelsServer);
process.on('SIGINT', () => { stopFabricaDeReelsServer(); process.exit(0); });
process.on('SIGTERM', () => { stopFabricaDeReelsServer(); process.exit(0); });

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Karen Studio Puente Local activo en: http://localhost:${PORT}`);
  console.log(`   - Portal:  http://localhost:${PORT}/agency`);
  console.log(`   - Cliente: http://localhost:${PORT}/client`);
  console.log(`   - Admin:   http://localhost:${PORT}/admin`);
  console.log(`   - Reels:   http://localhost:${PORT}/fabrica-de-reels/ (y http://127.0.0.1:${process.env.REELS_PORT || 4173})`);
  startFabricaDeReelsServer();
  // Ejecutar bot de estadísticas diarias cada 24 horas (y primera pasada tras 30s)
  setTimeout(runDailyStatsBot, 30_000);
  setInterval(runDailyStatsBot, 24 * 60 * 60 * 1000);
});
