import path from 'path';
import { readAgencyDB, saveAgencyDbChanges, computeClientEnabledPanels, DATA_DIR, BROWSER_PROFILES_DIR } from './agency-manager.mjs';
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
const CLI_ROUND_ID = getArgValue('round') || `crnd_${Date.now().toString(36)}`;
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

  const ep = computeClientEnabledPanels(client);
  if (!ep.comments) {
    log(`🔒 Servicio de Comentarios deshabilitado para ${client.businessName}. Abortando.`, 'WARN');
    process.exit(0);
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

  log(`💬 Iniciando Bot de Comentarios para @${handle} (ronda ${CLI_ROUND_ID})...`);

  let ctx;
  try {
    const launched = await launchClientBrowserContext(
      { profileDir, profileName, executablePath, sessionFile, igHandle: handle },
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
    // Copia al empezar: al guardar se aplican solo los cambios de esta ronda sobre la base actual (no se pisa lo
    // que el panel o el puente escribieron mientras el navegador trabajaba).
    let baseDb = structuredClone(freshDb);
    const saveProgress = () => { saveAgencyDbChanges(baseDb, freshDb); baseDb = structuredClone(freshDb); };
    const target = freshDb.clients.find(c => c.id === client.id);
    target.comments = Array.isArray(target.comments) ? target.comments : [];
    target.commentRounds = Array.isArray(target.commentRounds) ? target.commentRounds : [];
    target.metrics = target.metrics || {};

    let newComments = 0;
    let repliesFound = 0;
    let repliedCount = 0;

    for (const postUrl of postLinks) {
      try {
        await pg.goto(postUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
        await pg.waitForTimeout(2200);

        // Expandir respuestas ocultas ("Ver respuestas") si existen
        try {
          const viewRepliesBtns = pg.locator('button:has-text("Ver respuestas"), button:has-text("View replies"), span:has-text("Ver respuestas")');
          const cnt = Math.min(await viewRepliesBtns.count(), 4);
          for (let i = 0; i < cnt; i++) {
            await viewRepliesBtns.nth(i).click({ force: true }).catch(() => {});
            await pg.waitForTimeout(400);
          }
        } catch {}

        const extracted = await pg.evaluate((ownHandle) => {
          const items = [];
          const seen = new Set();
          const topListItems = [...document.querySelectorAll('ul > li, ul ul > li')];
          for (const node of topListItems) {
            // Saltar sub-items que ya se procesan dentro del padre
            if (node.parentElement?.closest('li')) continue;
            const userLink = node.querySelector('a[href^="/"]');
            const uname = (userLink?.getAttribute('href') || '').replace(/\//g, '').trim();
            if (!uname || uname.toLowerCase() === ownHandle.toLowerCase()) continue;

            const spans = [...node.querySelectorAll('span[dir="auto"], span')];
            const msg = spans.map(s => (s.innerText || '').trim()).find(t =>
              t && t !== uname && t.length > 1 &&
              !/^\d+\s*(sem|d|h|m|s|w)$/i.test(t) &&
              !/^(Responder|Reply|Me gusta|Like|Ver respuestas|View replies)/i.test(t)
            );
            if (!msg) continue;

            const key = `${uname}:${msg}`;
            if (seen.has(key)) continue;
            seen.add(key);

            const replies = [];
            const nestedLis = node.querySelectorAll('ul li');
            for (const rNode of nestedLis) {
              const rLink = rNode.querySelector('a[href^="/"]');
              const rUser = (rLink?.getAttribute('href') || '').replace(/\//g, '').trim();
              if (!rUser) continue;
              const rSpans = [...rNode.querySelectorAll('span[dir="auto"], span')];
              const rMsg = rSpans.map(s => (s.innerText || '').trim()).find(t =>
                t && t !== rUser && t.length > 1 &&
                !/^\d+\s*(sem|d|h|m|s|w)$/i.test(t) &&
                !/^(Responder|Reply|Me gusta|Like)$/i.test(t)
              );
              if (rMsg) {
                replies.push({
                  username: rUser,
                  text: rMsg.slice(0, 500),
                  isOwn: rUser.toLowerCase() === ownHandle.toLowerCase()
                });
              }
            }

            items.push({ username: uname, text: msg.slice(0, 500), replies });
          }
          return items.slice(0, 20);
        }, handle);

        const nowIso = new Date().toISOString();
        for (const cItem of extracted) {
          const existing = target.comments.find(
            x => x.username?.toLowerCase() === cItem.username.toLowerCase() && x.text === cItem.text && x.postUrl === postUrl
          );
          const ownReply = (cItem.replies || []).find(r => r.isOwn);

          if (!existing) {
            const hasOwnReply = Boolean(ownReply);
            if (cItem.replies?.length) repliesFound += cItem.replies.length;
            target.comments.unshift({
              id: `cmt_${Date.now().toString(36)}_${newComments}`,
              username: cItem.username,
              text: cItem.text,
              postUrl,
              replies: cItem.replies || [],
              reply: hasOwnReply ? ownReply.text : '',
              status: hasOwnReply ? 'replied' : 'pending',
              repliedAt: hasOwnReply ? nowIso : null,
              repliedBy: hasOwnReply ? 'ig_existing' : null,
              roundId: CLI_ROUND_ID,
              timestamp: nowIso,
              history: [
                { action: 'fetched', text: cItem.text, by: 'bot', at: nowIso },
                ...(hasOwnReply ? [{ action: 'replied', text: ownReply.text, by: 'ig_existing', at: nowIso }] : [])
              ]
            });
            newComments++;
            log(`💬 Nuevo comentario de @${cItem.username}: "${cItem.text.slice(0, 60)}" (${cItem.replies?.length || 0} respuestas)`);
          } else {
            // Actualizar respuestas si aparecieron nuevas en IG
            const prevLen = Array.isArray(existing.replies) ? existing.replies.length : 0;
            if ((cItem.replies || []).length > prevLen) {
              existing.replies = cItem.replies;
              repliesFound += cItem.replies.length - prevLen;
              if (ownReply && existing.status !== 'replied') {
                existing.reply = ownReply.text;
                existing.status = 'replied';
                existing.repliedAt = nowIso;
                existing.history = Array.isArray(existing.history) ? existing.history : [];
                existing.history.push({ action: 'replied', text: ownReply.text, by: 'ig_existing', at: nowIso });
              }
            }
          }
        }

        // Enviar respuestas en cola para este postUrl
        const queuedForPost = target.comments.filter(
          x => x.postUrl === postUrl && x.status === 'queued_reply' && (x.reply || x.aiSuggestedReply)
        );
        for (const qItem of queuedForPost) {
          const replyText = String(qItem.reply || qItem.aiSuggestedReply || '').trim();
          if (!replyText) continue;
          try {
            const commentBox = pg.locator('textarea[aria-label*="comentario" i], textarea[aria-label*="comment" i], textarea[placeholder*="comentario" i], textarea[placeholder*="comment" i]').first();
            if (await commentBox.count() > 0 && await commentBox.isVisible()) {
              await commentBox.click({ force: true });
              await commentBox.pressSequentially(`@${qItem.username} ${replyText}`, { delay: 45 + Math.floor(Math.random() * 50) }).catch(() => commentBox.fill(`@${qItem.username} ${replyText}`));
              await pg.waitForTimeout(1500 + Math.random() * 2000);
              const postBtn = pg.locator('button:has-text("Publicar"), button:has-text("Post"), div[role="button"]:has-text("Publicar"), div[role="button"]:has-text("Post")').first();
              if (await postBtn.count() > 0 && await postBtn.isVisible()) {
                await postBtn.click({ force: true });
                await pg.waitForTimeout(2500);
                // Se confirma que salió: la caja quedó vacía y el texto aparece en la publicación. Si no, no se marca
                // respondido ni vuelve a la cola (un reintento a ciegas podía dejar el comentario dos veces).
                const boxLeft = await commentBox.inputValue().catch(() => '');
                const snippet = replyText.slice(0, 40);
                const visible = await pg.evaluate(t => document.body.innerText.includes(t), snippet).catch(() => false);
                if (String(boxLeft).trim() || !visible) {
                  qItem.status = 'pending';
                  qItem.lastError = 'No se pudo confirmar que la respuesta se publicó: revisala en Instagram antes de reenviarla.';
                  log(`⚠️ No se pudo confirmar la respuesta a @${qItem.username} en ${postUrl}; queda para revisar.`, 'WARN');
                  saveProgress();
                  continue;
                }
                const sentAt = new Date().toISOString();
                qItem.status = 'replied';
                qItem.reply = replyText;
                qItem.repliedAt = sentAt;
                qItem.repliedBy = 'bot';
                qItem.history = Array.isArray(qItem.history) ? qItem.history : [];
                qItem.history.push({ action: 'replied', text: replyText, by: 'bot', at: sentAt });
                target.metrics.commentsReplied = (target.metrics.commentsReplied || 0) + 1;
                repliedCount++;
                log(`✅ Respuesta enviada a @${qItem.username} en ${postUrl}`);
                saveProgress(); // guardado enseguida: si el proceso se corta, la próxima ronda no la publica otra vez
              } else {
                log(`⚠️ No apareció el botón Publicar para responder a @${qItem.username}; queda en cola.`, 'WARN');
              }
            } else {
              log(`⚠️ No apareció la caja de comentarios en ${postUrl}; la respuesta a @${qItem.username} queda en cola.`, 'WARN');
            }
          } catch (repErr) {
            log(`⚠️ No se pudo enviar respuesta a @${qItem.username}: ${repErr.message}`, 'WARN');
          }
        }
      } catch (err) {
        log(`⚠️ Error revisando ${postUrl}: ${err.message}`, 'WARN');
      }
    }

    target.commentRounds.unshift({
      id: CLI_ROUND_ID,
      timestamp: new Date().toISOString(),
      postsScanned: postLinks.length,
      newComments,
      repliesFound,
      repliesSent: repliedCount,
      status: 'completed',
      summary: `${postLinks.length} posts · ${newComments} nuevos · ${repliesFound} respuestas · ${repliedCount} enviadas`
    });
    target.commentRounds = target.commentRounds.slice(0, 60);

    saveProgress();
    log(`✅ Bot de Comentarios finalizado: ${newComments} nuevos, ${repliesFound} respuestas traídas, ${repliedCount} enviadas.`);
  } finally {
    if (ctx) await ctx.close().catch(() => {});
  }
}

runCommentsRound().catch(err => {
  log(`💥 Error fatal: ${err.message}`, 'ERROR');
  process.exit(1);
});
