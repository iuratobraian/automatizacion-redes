import path from 'path';
import { readAgencyDB, saveAgencyDB, DATA_DIR, BROWSER_PROFILES_DIR } from './agency-manager.mjs';
import { launchClientBrowserContext } from './browser-profile-resolver.mjs';

function getArgValue(name) {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(2).find(a => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : '';
}

const CLI_CLIENT_ID = getArgValue('client-id');
const CLI_ACCOUNT = getArgValue('account') || '';
const CLI_PROFILE_DIR = getArgValue('profile-dir');
const CLI_PROFILE_NAME = getArgValue('profile-name');
const CLI_EXECUTABLE_PATH = getArgValue('executable-path');
const CLI_SESSION_FILE = getArgValue('session-file');
const RUN_HEADLESS = process.argv.includes('--headless');

function log(msg, level = 'INFO') {
  const ts = new Date().toLocaleTimeString('es-AR', { hour12: false });
  console.log(`[${ts}] [IG-COMMENTS] [${level}] ${msg}`);
}

async function runCommentsRound() {
  const db = readAgencyDB();
  const client = db.clients.find(
    c => c.id === CLI_CLIENT_ID || (CLI_ACCOUNT && c.igHandle?.toLowerCase() === CLI_ACCOUNT.toLowerCase())
  );
  if (!client) {
    log(`❌ Cliente no encontrado (${CLI_CLIENT_ID || CLI_ACCOUNT}).`, 'ERROR');
    process.exit(1);
  }

  const handle = String(client.igHandle || CLI_ACCOUNT || '').replace(/^@/, '').trim();
  if (!handle) {
    log('❌ El cliente no tiene @igHandle configurado.', 'ERROR');
    process.exit(1);
  }

  const profileDir = CLI_PROFILE_DIR || client.browserProfileDir || path.join(BROWSER_PROFILES_DIR, client.id);
  const profileName = CLI_PROFILE_NAME || client.browserProfileName || '';
  const executablePath = CLI_EXECUTABLE_PATH || client.browserExecutable || '';
  const sessionFile = CLI_SESSION_FILE || path.join(DATA_DIR, client.sessionFile || `instagram_auth_${handle}.json`);

  log(`💬 Iniciando Bot de Comentarios para @${handle}...`);

  let ctx;
  try {
    const launched = await launchClientBrowserContext(
      { profileDir, profileName, executablePath, sessionFile },
      { headless: RUN_HEADLESS, viewport: { width: 1280, height: 840 }, locale: 'es-AR' }
    );
    ctx = launched.context;
    const pg = launched.page;

    await pg.goto(`https://www.instagram.com/${encodeURIComponent(handle)}/`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await pg.waitForTimeout(3000);

    if (/accounts\/(login|challenge|checkpoint)/i.test(pg.url())) {
      log(`❌ Sesión no iniciada para @${handle}. Usá "🤖 Conectar IG (Bot)" primero.`, 'ERROR');
      process.exitCode = 1;
      return;
    }

    for (const sel of ['[role="dialog"] button:has-text("Ahora no")', 'button:has-text("Ahora no")', 'button:has-text("Not Now")']) {
      try {
        const b = pg.locator(sel).first();
        if (await b.count() > 0 && await b.isVisible()) await b.click({ force: true }).catch(() => {});
      } catch {}
    }

    const postLinks = await pg.evaluate(() => {
      const urls = [];
      const seen = new Set();
      for (const a of document.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]')) {
        const href = a.getAttribute('href') || '';
        if (href && !seen.has(href)) {
          seen.add(href);
          urls.push(`https://www.instagram.com${href}`);
        }
      }
      return urls.slice(0, 6);
    });

    log(`🔎 ${postLinks.length} publicaciones detectadas en @${handle} para revisar comentarios.`);

    const freshDb = readAgencyDB();
    const target = freshDb.clients.find(c => c.id === client.id);
    target.comments = Array.isArray(target.comments) ? target.comments : [];
    target.metrics = target.metrics || {};

    let newComments = 0;
    let repliedCount = 0;

    for (const postUrl of postLinks) {
      try {
        await pg.goto(postUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
        await pg.waitForTimeout(2000);

        const extracted = await pg.evaluate((ownHandle) => {
          const items = [];
          const list = [...document.querySelectorAll('ul ul, div[role="button"] ~ div')];
          const seen = new Set();
          for (const node of document.querySelectorAll('ul li')) {
            const userLink = node.querySelector('a[href^="/"]');
            const uname = (userLink?.getAttribute('href') || '').replace(/\//g, '').trim();
            if (!uname || uname.toLowerCase() === ownHandle.toLowerCase()) continue;
            const spans = [...node.querySelectorAll('span[dir="auto"], span')];
            const msg = spans.map(s => (s.innerText || '').trim()).find(t => t && t !== uname && t.length > 1 && !/^\d+\s*(sem|d|h|m|s|w)$/i.test(t) && !/^(Responder|Reply|Me gusta|Like)$/i.test(t));
            if (msg) {
              const key = `${uname}:${msg}`;
              if (!seen.has(key)) {
                seen.add(key);
                items.push({ username: uname, text: msg.slice(0, 500) });
              }
            }
          }
          return items.slice(0, 15);
        }, handle);

        for (const cItem of extracted) {
          const exists = target.comments.some(
            x => x.username?.toLowerCase() === cItem.username.toLowerCase() && x.text === cItem.text && x.postUrl === postUrl
          );
          if (!exists) {
            target.comments.unshift({
              id: `cmt_${Date.now().toString(36)}_${newComments}`,
              username: cItem.username,
              text: cItem.text,
              postUrl,
              status: 'pending',
              timestamp: new Date().toISOString()
            });
            newComments++;
            log(`💬 Nuevo comentario de @${cItem.username}: "${cItem.text.slice(0, 60)}"`);
          }
        }
      } catch (err) {
        log(`⚠️ Error revisando ${postUrl}: ${err.message}`, 'WARN');
      }
    }

    saveAgencyDB(freshDb);
    log(`✅ Bot de Comentarios finalizado: ${newComments} comentarios nuevos registrados, ${repliedCount} respondidos.`);
  } finally {
    if (ctx) await ctx.close().catch(() => {});
  }
}

runCommentsRound().catch(err => {
  log(`💥 Error fatal: ${err.message}`, 'ERROR');
  process.exit(1);
});
