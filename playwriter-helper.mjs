import { getCdpUrl } from 'playwriter';
import axios from 'axios';

/**
 * Resuelve dinámicamente la URL CDP correcta consultando las extensiones activas en el daemon.
 * Esto evita el error de "Multiple extensions connected. Specify extensionId" cuando hay múltiples perfiles de Chrome abiertos.
 */
async function daemonStatus(host, port) {
  try {
    const res = await axios.get(`http://${host}:${port}/extensions/status`, { timeout: 2500 });
    return { up: true, extensions: res.data?.extensions || [] };
  } catch { return { up: false, extensions: [] }; }
}

/**
 * Deja Playwriter listo: si el programa de fondo no está prendido lo arranca solo
 * y espera a que la extensión de Chrome se conecte. Devuelve un mensaje claro si falta algo.
 */
export async function ensurePlaywriterReady({ host = '127.0.0.1', port = 19988, waitMs = 25000, log = console.log } = {}) {
  let st = await daemonStatus(host, port);
  if (!st.up) {
    log('🔌 Playwriter apagado: lo prendo solo…');
    const { spawn } = await import('node:child_process');
    const child = spawn('npx', ['-y', 'playwriter@latest', 'session', 'new'], { detached: true, stdio: 'ignore', shell: process.platform === 'win32' });
    child.on('error', () => {});
    child.unref();
  }
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    st = await daemonStatus(host, port);
    if (st.up && st.extensions.length) return st;
    await new Promise(r => setTimeout(r, 1500));
  }
  if (!st.up) throw new Error('No pude prender Playwriter. En una terminal corré: npx -y playwriter@latest session new');
  throw new Error('Playwriter está prendido pero tu Chrome no está conectado: abrí Chrome, entrá a instagram.com y tocá el ícono de Playwriter en esa pestaña (tiene que quedar verde). Después probá de nuevo.');
}

/** Qué @cuenta de Instagram está abierta en la pestaña (null si no se puede saber). */
export async function detectChromeInstagramAccount(page) {
  return page.evaluate(async () => {
    try {
      const r = await fetch('/api/v1/accounts/current_user/?edit=true', { headers: { 'x-ig-app-id': '936619743392459' }, credentials: 'include' });
      const j = await r.json();
      if (j?.user?.username) return j.user.username;
    } catch {}
    const links = [...document.querySelectorAll('a[href]')];
    const profile = links.find(a => /perfil|profile/i.test(a.textContent || '') && /^\/[A-Za-z0-9._]{1,30}\/?$/.test(a.getAttribute('href') || ''));
    return profile ? profile.getAttribute('href').replace(/\//g, '') : null;
  }).catch(() => null);
}

export async function getPlaywriterCdpUrl(options = {}) {
  const port = options.port || 19988;
  const host = options.host || '127.0.0.1';
  try {
    const res = await axios.get(`http://${host}:${port}/extensions/status`, { timeout: 3000 });
    const extensions = res.data.extensions;
    if (extensions && extensions.length > 0) {
      // Priorizar la extensión que tiene páginas/pestañas activas abiertas, o elegir la primera disponible.
      const active = extensions.find(e => e.activeTargets > 0) || extensions[0];
      console.log(`🔌 [Playwriter Helper] Conexión CDP resuelta con extensionId: "${active.extensionId}" (${active.browser || 'Browser desconocido'})`);
      return getCdpUrl({ port, host, extensionId: active.extensionId });
    }
  } catch (err) {
    console.warn(`⚠️ [Playwriter Helper] Falló la consulta de extensiones (${err.message}). Usando fallback sin extensionId.`);
  }
  return getCdpUrl({ port, host });
}
