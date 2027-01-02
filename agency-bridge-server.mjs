import './load-env.mjs';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { mountAgencyRoutes } from './agency-routes.mjs';
import { DATA_DIR } from './agency-manager.mjs';
import { pcAllows } from './pc-roles.mjs';
import { peerMediaFallback } from './peer-media.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// Express 4 no captura errores de rutas async: sin esto, un rechazo suelto termina el proceso del puente entero.
process.on('unhandledRejection', (reason) => {
  console.error('⚠️ Promesa rechazada sin manejar (el puente sigue):', reason?.stack || reason);
});
const PORT = process.env.AGENCY_PORT || 5680;
const REMOTE_QUEUE_CLOUD_URL = String(process.env.AGENCY_CLOUD_URL || 'https://autredes.vercel.app').replace(/\/+$/, '');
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

const allowedOrigins = String(process.env.AGENCY_ALLOWED_ORIGINS || 'https://autredes.vercel.app,https://karen-agency-vercel.vercel.app,http://localhost:5680,http://127.0.0.1:5680')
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

// Servir también media local para vistas previas y videos HD en el panel.
// media/profiles (producciones de cada cliente) queda afuera: lo sirven las rutas con control de token.
// Antes este estático iba primero y entregaba esos archivos a cualquiera en la red sin pedir sesión.
const mediaStatic = express.static(path.join(__dirname, 'media'));
const mediaFromPeer = peerMediaFallback('media');
app.use('/media', (req, res, next) => {
  let rel;
  try { rel = path.posix.normalize(decodeURIComponent(req.path)); } catch { return res.status(400).end(); }
  if (/^\/*profiles(\/|$)/i.test(rel)) return next();
  // Lo que no está en este disco puede estar en la otra PC (peer-media.mjs)
  return mediaStatic(req, res, err => (err ? next(err) : mediaFromPeer(req, res, next)));
});

// Primero se toma el puerto y recién después se montan las rutas y las colas. Antes, un segundo puente abierto por error
// (doble clic en el acceso directo) montaba las colas, devolvía a "en cola" los trabajos que el primero estaba
// corriendo y los ejecutaba otra vez (publicaciones duplicadas) antes de morir por el puerto ocupado.
function mountRoutes() {
  mountAgencyRoutes(app, null);

  // Proxy local -> nube para el Google Drive central de la agencia (5 TB Pro)
  const ALLOWED_DRIVE_PATHS = new Set(['status', 'connect', 'config', 'organize', 'cleanup', 'upload-session', 'disconnect']);
  app.use('/api/agency/admin/drive', async (req, res) => {
    const sub = String(req.path || '').replace(/^\/+|\/+$/g, '');
    if (!ALLOWED_DRIVE_PATHS.has(sub)) return res.status(404).json({ success: false, error: 'Ruta de Drive no encontrada' });
    const cloudToken = String(req.headers['x-cloud-token'] || '').trim() || readCloudQueueToken() || String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    const headers = { 'Content-Type': 'application/json' };
    if (cloudToken) headers.Authorization = `Bearer ${cloudToken}`;
    const bodyObj = (req.body && typeof req.body === 'object') ? { ...req.body } : {};
    if (sub === 'connect' && !bodyObj.openerOrigin && req.headers.origin) bodyObj.openerOrigin = req.headers.origin;
    try {
      const upstream = await fetch(`${REMOTE_QUEUE_CLOUD_URL}/api/agency/admin/drive/${sub}`, {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : JSON.stringify(bodyObj),
        signal: AbortSignal.timeout(30_000)
      });
      const text = await upstream.text();
      if (upstream.status === 401) {
        return res.status(401).json({
          success: false,
          error: `Para conectar o gestionar Google Drive necesitás iniciar sesión en la nube (${REMOTE_QUEUE_CLOUD_URL}/admin) y volver a intentar desde ahí.`
        });
      }
      res.status(upstream.status).type(upstream.headers.get('content-type') || 'application/json').send(text);
    } catch (err) {
      res.status(502).json({ success: false, error: err?.message || 'No se pudo conectar con la nube de la agencia para Google Drive.' });
    }
  });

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
}

const server = app.listen(PORT, '0.0.0.0', () => {
  mountRoutes();
  console.log(`🚀 Karen Studio Servidor Único Local activo en: http://localhost:${PORT}`);
  console.log(`   - Portal:           http://localhost:${PORT}/agency`);
  console.log(`   - Cliente:          http://localhost:${PORT}/client`);
  console.log(`   - Admin:            http://localhost:${PORT}/admin`);
  console.log(`   - Fábrica de Reels: http://localhost:${PORT}/fabrica-de-reels/ (Gemini + HyperFrames MP4 integrados)`);
  // Las estadísticas diarias corren en cola desde las rutas de la agencia (al encender y cada 24 h).
  // Los trabajos que manda la nube (publicar, bots) los toma solo la PC principal
  if (pcAllows('principal')) startRemoteAutomationWorker();
});
server.on('error', error => {
  if (error?.code === 'EADDRINUSE') {
    console.error(`❌ El puerto ${PORT} ya está en uso: el puente ya está corriendo. Para reiniciarlo: bash reiniciar-servidor.sh`);
    process.exit(1);
  }
  throw error;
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
      const reason = error?.name === 'TimeoutError'
        ? (claimedJob ? `el trabajo ${claimedJob.id} superó el tiempo máximo (15 min) o la nube no confirmó el cierre` : 'la nube tardó más de 12 s en responder')
        : error.message;
      if (remoteWorkerFailures <= 3 || remoteWorkerFailures % 10 === 0) {
        console.warn(`📬 Cola remota (${REMOTE_QUEUE_CLOUD_URL}): ${reason}${cause ? ` [${cause}]` : ''}. Reintento en ${Math.round(waitMs / 1000)}s (fallo #${remoteWorkerFailures}).`);
      }
    } finally {
      remoteWorkerBusy = false;
    }
  };
  await tick();
  // Cada 3 min (antes 60 s = ~43k llamadas/mes a readDB() en Vercel). Configurable por env.
  const pollMs = Math.max(30_000, Number(process.env.AGENCY_REMOTE_QUEUE_POLL_MS) || 3 * 60_000);
  const timer = setInterval(tick, pollMs);
  timer.unref?.();
}
