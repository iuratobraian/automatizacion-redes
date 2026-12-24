import './load-env.mjs';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { mountAgencyRoutes } from './agency-routes.mjs';
import { readAgencyDB, saveAgencyDB, upsertClientMonthlyStats, BROWSER_PROFILES_DIR, DATA_DIR } from './agency-manager.mjs';
import { scrapeInstagramAccount } from './instagram-account-scraper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// Express 4 no captura errores de rutas async: sin esto, un rechazo suelto termina el proceso del puente entero.
process.on('unhandledRejection', (reason) => {
  console.error('⚠️ Promesa rechazada sin manejar (el puente sigue):', reason?.stack || reason);
});
const PORT = process.env.AGENCY_PORT || 5680;
const REMOTE_QUEUE_CLOUD_URL = String(process.env.AGENCY_CLOUD_URL || 'https://karen-agency-vercel.vercel.app').replace(/\/+$/, '');
const REMOTE_QUEUE_SECRETS = [...new Set([
  process.env.AGENCY_REMOTE_QUEUE_SECRET,
  process.env.ADMIN_SESSION_SECRET,
  process.env.ADMIN_PASSWORD
].map(value => String(value || '').trim()).filter(Boolean))];
const REMOTE_QUEUE_SECRET = REMOTE_QUEUE_SECRETS[0] || '';
const REMOTE_QUEUE_AUTH_FILE = path.join(DATA_DIR, 'remote-queue-auth.json');
function readCloudQueueToken() {
  try { return String(JSON.parse(fs.readFileSync(REMOTE_QUEUE_AUTH_FILE, 'utf8')).cloudToken || '').trim(); } catch { return ''; }
}

const allowedOrigins = String(process.env.AGENCY_ALLOWED_ORIGINS || 'https://karen-agency-vercel.vercel.app,http://localhost:5680,http://127.0.0.1:5680')
  .split(',').map(origin => origin.trim()).filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed by agency CORS policy'));
  }
}));
app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});
app.use(express.json({ limit: '150mb' }));
app.use(express.urlencoded({ extended: true, limit: '150mb' }));

// Servir también media local para vistas previas y videos HD en el panel
app.use('/media', express.static(path.join(__dirname, 'media')));

mountAgencyRoutes(app, null);

app.use('/api', (req, res) => {
  res.status(404).json({ success: false, error: 'API route not found' });
});

app.use((err, req, res, next) => {
  console.error('[AGENCY-HTTP]', err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ success: false, error: 'Internal server error' });
});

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
      // Se lee en tu Chrome (cambia a la cuenta del cliente); ya no hace falta perfil robot ni sesión copiada.
      const profileDir = path.join(BROWSER_PROFILES_DIR, client.id);
      const sessionFile = path.join(DATA_DIR, client.sessionFile || `instagram_auth_${client.igHandle}.json`);
      try {
        const snapshot = await scrapeInstagramAccount({ handle: client.igHandle, profileDir, sessionFile });
        const freshDb = readAgencyDB();
        const target = freshDb.clients.find(c => c.id === client.id);
        if (target && snapshot) {
          target.instagramSnapshot = snapshot;
          if (snapshot.bio) {
            if (!target.originalBio) target.originalBio = snapshot.bio;
            target.currentBio = snapshot.bio;
          }
          if (snapshot.profilePicUrl && !target.profilePicUrl) target.profilePicUrl = snapshot.profilePicUrl;
          target.metrics = target.metrics || {};
          if (Number.isFinite(snapshot.followers)) {
            if (!(target.metrics.followersStart > 0)) target.metrics.followersStart = snapshot.followers;
            target.metrics.followers = snapshot.followers;
          }
          if (Number.isFinite(snapshot.postsTotal)) {
            target.metrics.postsPublished = snapshot.postsTotal;
            target.metrics.igPostsTotal = snapshot.postsTotal;
          }
          if (snapshot.insights?.account) {
            const acc = snapshot.insights.account;
            if (acc.reach28d > 0) target.metrics.reachMonthly = acc.reach28d;
            if (acc.engagementRate > 0) target.metrics.engagementRate = acc.engagementRate;
            target.igAnalytics = {
              ...snapshot.insights,
              dmSalesCount: target.metrics.dmSalesCount || 0,
              postsPublishedInternal: (target.posts || []).filter(p => p.status === 'published').length
            };
          }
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

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Karen Studio Servidor Único Local activo en: http://localhost:${PORT}`);
  console.log(`   - Portal:           http://localhost:${PORT}/agency`);
  console.log(`   - Cliente:          http://localhost:${PORT}/client`);
  console.log(`   - Admin:            http://localhost:${PORT}/admin`);
  console.log(`   - Fábrica de Reels: http://localhost:${PORT}/fabrica-de-reels/ (Gemini + HyperFrames MP4 integrados)`);
  // Ejecutar bot de estadísticas diarias cada 24 horas (y primera pasada tras 30s)
  // Las estadísticas diarias ahora corren en cola desde agency-routes.mjs (al encender y cada 24 h).
  startRemoteAutomationWorker();
});

let remoteWorkerBusy = false;
let remoteWorkerRetryAt = 0;
let remoteWorkerFailures = 0;
async function startRemoteAutomationWorker() {
  if (!REMOTE_QUEUE_SECRET) {
    console.warn('⚠️ Cola remota desactivada: falta AGENCY_REMOTE_QUEUE_SECRET, ADMIN_SESSION_SECRET y ADMIN_PASSWORD.');
    return;
  }
  const tick = async () => {
    if (Date.now() < remoteWorkerRetryAt) return;
    if (remoteWorkerBusy) return;
    remoteWorkerBusy = true;
    let claimedJob = null;
    let jobReported = false;
    let cloudAuth = null;
    try {
      const cloudToken = readCloudQueueToken();
      const authCandidates = cloudToken
        ? [{ Authorization: `Bearer ${cloudToken}` }, ...REMOTE_QUEUE_SECRETS.map(secret => ({ 'x-agency-queue-secret': secret }))]
        : REMOTE_QUEUE_SECRETS.map(secret => ({ 'x-agency-queue-secret': secret }));
      cloudAuth = authCandidates[0];
      let claimResponse;
      let claim = {};
      let lastClaimError = 'sin credenciales';
      for (const candidate of authCandidates) {
        const response = await fetch(`${REMOTE_QUEUE_CLOUD_URL}/api/agency/bridge/automation/claim`, {
          method: 'POST', headers: candidate, signal: AbortSignal.timeout(12_000)
        });
        const body = await response.json().catch(() => ({}));
        if (response.ok) {
          cloudAuth = candidate;
          claimResponse = response;
          claim = body;
          break;
        }
        lastClaimError = `claim HTTP ${response.status}: ${body.error || 'respuesta inválida'}`;
      }
      if (!claimResponse) throw new Error(lastClaimError);
      if (remoteWorkerFailures > 0) {
        console.log(`📬 Cola remota: conexión recuperada tras ${remoteWorkerFailures} intento(s) fallido(s).`);
        remoteWorkerFailures = 0;
      }
      if (claim?.error && !claim?.job) console.warn(`📬 Cola remota no autorizada: ${claim.error}`);
      if (!claim?.job) return;
      claimedJob = claim.job;
      const resultResponse = await fetch(`http://127.0.0.1:${PORT}/api/agency/bridge/automation/execute`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-agency-queue-secret': REMOTE_QUEUE_SECRET },
        body: JSON.stringify({ job: claim.job }), signal: AbortSignal.timeout(15 * 60_000)
      });
      const result = await resultResponse.json().catch(() => ({}));
      if (!resultResponse.ok) throw new Error(`execute HTTP ${resultResponse.status}: ${result.error || 'respuesta inválida'}`);
      const completeResponse = await fetch(`${REMOTE_QUEUE_CLOUD_URL}/api/agency/bridge/automation/complete`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...cloudAuth },
        body: JSON.stringify({ jobId: claim.job.id, ok: result?.success !== false, result: result?.result, error: result?.error }), signal: AbortSignal.timeout(12_000)
      });
      jobReported = true;
      if (!completeResponse.ok) throw new Error(`complete HTTP ${completeResponse.status}`);
      console.log(`📬 Cola remota ${claim.job.id}: ${result?.success === false ? 'error' : 'completada'}`);
    } catch (error) {
      // Si el trabajo ya se tomó y falló al ejecutarlo, se cierra como error en la nube para que no quede tomado sin terminar.
      if (claimedJob && !jobReported && cloudAuth) {
        await fetch(`${REMOTE_QUEUE_CLOUD_URL}/api/agency/bridge/automation/complete`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', ...cloudAuth },
          body: JSON.stringify({ jobId: claimedJob.id, ok: false, error: String(error?.message || error).slice(0, 500) }),
          signal: AbortSignal.timeout(12_000)
        }).catch(() => {});
      }
      // Espera progresiva (30 s → 1 → 2 → 4 → máx. 5 min) para no inundar el log cuando la PC pierde internet.
      remoteWorkerFailures++;
      const waitMs = Math.min(5 * 60_000, 30_000 * 2 ** Math.min(remoteWorkerFailures - 1, 4));
      remoteWorkerRetryAt = Date.now() + waitMs;
      const cause = error?.cause?.code || error?.cause?.message || '';
      const reason = error?.name === 'TimeoutError' ? 'la nube tardó más de 12 s en responder' : error.message;
      if (remoteWorkerFailures <= 3 || remoteWorkerFailures % 10 === 0) {
        console.warn(`📬 Cola remota (${REMOTE_QUEUE_CLOUD_URL}): ${reason}${cause ? ` [${cause}]` : ''}. Reintento en ${Math.round(waitMs / 1000)}s (fallo #${remoteWorkerFailures}).`);
      }
    } finally {
      remoteWorkerBusy = false;
    }
  };
  await tick();
  const timer = setInterval(tick, 5000);
  timer.unref?.();
}
