import { chromium as coreChromium } from '@xmorse/playwright-core';
import { getPlaywriterCdpUrl } from './playwriter-helper.mjs';
import { chromium as localChromium } from 'playwright';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { isWithinHumanHours } from './utils/social-db.mjs';
import { readLeadsDB, saveLeadsDB } from './data-manager.mjs';
import { scoreAndEnrichLead, scoreLeadMessage } from './lead-scoring-engine.mjs';
import { ramTelemetry } from './ram-savings-tracker.mjs';
import { DATA_DIR, BROWSER_PROFILES_DIR, readAgencyDB, saveAgencyDB, saveAgencyDbChanges, generateAiDmReply, generateUniqueAiDmReply, analyzeAndReplyDm, addAdminNotification } from './agency-manager.mjs';
import { launchClientBrowserContext } from './browser-profile-resolver.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.dirname(DATA_DIR);
const CONFIG_PATH = path.join(DATA_DIR, 'ig-config.json');

function getArgValue(name) {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(2).find(a => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : '';
}

const CLI_CLIENT_ID = getArgValue('client-id');
const CLI_ACCOUNT = getArgValue('account') || process.env.IG_ACCOUNT || '';
const CLI_PROFILE_DIR = getArgValue('profile-dir');
const CLI_PROFILE_NAME = getArgValue('profile-name');
const CLI_EXECUTABLE_PATH = getArgValue('executable-path');
const CLI_SESSION_FILE = getArgValue('session-file');
const CLI_ROUND_ID = getArgValue('round') || `rnd_${Date.now().toString(36)}`;
const IS_ONCE = process.argv.includes('--once') || process.argv.includes('--test');

function log(msg, type = 'INFO') {
  const ts = new Date().toLocaleTimeString('es-AR', { hour12: false });
  console.log(`[${ts}] [DM-MONITOR] [${type}] ${msg}`);
}

let browser;
let page;
let context;
let isPlaywriter = false;
// Ronda en curso (navegador y base de trabajo): la usa el corte por señal para cerrar y guardar lo ya hecho.
let activeRound = null;

// Manejo de señales de parada para cerrar ventanas de inmediato
const cleanUpAndExit = async (signal) => {
  log(`⚠️ Señal ${signal} recibida. Forzando cierre de pestañas y navegador...`, "WARN");
  // La ronda trabaja con su propio navegador (no con page/browser de arriba): antes, al detenerla, quedaba el Chrome
  // abierto y no se guardaban las respuestas ya enviadas, que salían otra vez en la ronda siguiente.
  if (activeRound) {
    const round = activeRound;
    activeRound = null;
    if (round.base && round.db) {
      try { saveAgencyDbChanges(round.base, round.db); log('💾 Ronda cortada: quedó guardado lo hecho hasta ahora.'); }
      catch (e) { log(`⚠️ No se pudo guardar al cortar la ronda: ${e.message}`, 'WARN'); }
    }
    await round.ctx?.close().catch(() => {});
  }
  try {
    if (page && typeof page.close === 'function') {
      await page.close().catch(() => {});
      ramTelemetry.recordClosedTab(1);
    }
  } catch (e) {}
  try {
    if (browser) {
      if (isPlaywriter && typeof browser.disconnect === 'function') {
        await browser.disconnect().catch(() => {});
      } else if (typeof browser.close === 'function') {
        await browser.close().catch(() => {});
      }
      ramTelemetry.recordRecycledContext(1);
    }
  } catch (e) {}
  log("🏁 Recursos liberados. Saliendo del proceso.");
  process.exit(signal ? 0 : 1);
};

process.on('SIGINT', () => cleanUpAndExit('SIGINT'));
process.on('SIGTERM', () => cleanUpAndExit('SIGTERM'));

async function run() {
  log("🕵️‍♂️ Iniciando escaneo de respuestas en bandeja de entrada...");

  // Leer leads de la base de datos (con caché debounced)
  const leadsDb = readLeadsDB();

  // Cargar lista de DMs ya procesados para no responder dos veces
  const PROCESSED_PATH = path.join(PROJECT_ROOT, '.agent', 'processed_interactions.json');
  let processedDMs = {};
  try {
    if (fs.existsSync(PROCESSED_PATH)) {
      processedDMs = JSON.parse(fs.readFileSync(PROCESSED_PATH, 'utf-8'));
    }
  } catch {}

  // Coleccionar los usernames vigilados (DM enviado) para priorizar respuestas
  const watchedUsers = new Set();
  const allLeads = [...(leadsDb.leads || []), ...(leadsDb.b2b_leads || [])];
  allLeads.forEach(l => {
    if (l.status === 'DM Enviado' || l.pipeline_stage === 'DM Enviado' || l.pipeline_stage === 'Contactado') {
      watchedUsers.add(l.username.replace('@', '').toLowerCase().trim());
    }
  });

  log(`👀 Monitoreando inbox completo. Cuentas prioritarias (DM enviado): ${watchedUsers.size}`);

  // Configurar auth session file
  let selectedAccount = "tradeshare.ok";
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
      if (config.selectedAccount) selectedAccount = config.selectedAccount;
    } catch {}
  }
  const AUTH_FILE = path.join(PROJECT_ROOT, '.agent', `instagram_auth_${selectedAccount}.json`);

  // 1. Siempre tu Chrome personal (Playwriter): pone la cuenta con Más → Cambiar de cuenta. Sin navegador bot.
  try {
    const launched = await launchClientBrowserContext(
      { profileDir: 'my-chrome', sessionFile: AUTH_FILE, igHandle: selectedAccount },
      { myChrome: true }
    );
    context = launched.context;
    browser = context;
    page = launched.page;
  } catch (e) {
    log(`❌ ${e.message}`, "ERROR");
    return;
  }

  // 2. Optimización de Memoria RAM: Bloqueo de rutas pesadas en DMs (Imágenes, Fonts, Trackers)
  try {
    await page.route('**/*', (route) => {
      const type = route.request().resourceType();
      const url = route.request().url().toLowerCase();
      if (['image', 'media', 'font'].includes(type) || 
          url.includes('google-analytics') || 
          url.includes('doubleclick') || 
          url.includes('facebook.net/en_us/fbevents.js')) {
        ramTelemetry.recordBlockedRoute(1);
        return route.abort();
      }
      return route.continue();
    });
  } catch (routeErr) {
    log(`⚠️ No se pudo inicializar route blocking: ${routeErr.message}`, "WARN");
  }

  try {
    log("🌐 Navegando a la bandeja de entrada direct de Instagram...");
    await page.goto('https://www.instagram.com/direct/inbox/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(1000);

    // Cerrar diálogos / popups si aparecen
    try {
      const dismissBtn = page.locator('button:has-text("Ahora no"), button:has-text("Not Now"), button:has-text("Cancelar")').first();
      if (await dismissBtn.count() > 0 && await dismissBtn.isVisible()) {
        await dismissBtn.click({ timeout: 2000 });
      }
    } catch {}

    // Escanear la lista de chats cargados en el inbox
    log("🔍 Escaneando la lista de conversaciones...");
    await page.waitForTimeout(600);
    
    // Extraer chats del inbox con múltiples selectores resilientes
    const chatData = await page.evaluate(() => {
      const results = [];
      let links = [...document.querySelectorAll('a[href*="/direct/t/"]')];
      
      if (links.length === 0) {
        links = [...document.querySelectorAll('[href*="/direct/"]')].filter(el => el.href?.match(/\/direct\/t\/\d+/));
      }
      
      if (links.length === 0) {
        const listitems = [...document.querySelectorAll('[role="listitem"]')];
        for (const item of listitems) {
          const a = item.querySelector('a');
          if (a) links.push(a);
        }
      }
      
      if (links.length === 0) {
        const allDivs = [...document.querySelectorAll('div[style], li, section > div > div > div')];
        for (const d of allDivs) {
          const text = (d.innerText || '').trim();
          if (text.includes('min') || text.includes('hora') || text.includes('día') || text.includes('año')) {
            const a = d.closest('a') || d.querySelector('a');
            if (a && a.href?.includes('/direct/')) links.push(a);
          }
        }
      }
      
      const seenHrefs = new Set();
      for (const el of links.slice(0, 25)) {
        try {
          const href = el.href || el.getAttribute('href') || '';
          if (!href || seenHrefs.has(href)) continue;
          seenHrefs.add(href);
          
          const threadId = (href.match(/\/direct\/t\/(\d+)/) || [])[1] || '';
          const container = el.closest('[role="listitem"]') || el.parentElement?.parentElement || el.parentElement || el;
          
          let username = '';
          const spans = [...(container.querySelectorAll('span') || [])];
          for (const span of spans) {
            const t = (span.textContent || '').trim();
            if (t && t.length > 1 && t.length < 50 && !t.includes('·') && !t.match(/\d+\s*(min|hora|día|año|seg|h\b)/i) && !t.match(/^(Tú|you|enviaste|sent|te|le):/i)) {
              username = t;
              break;
            }
          }
          
          if (!username) {
            const allText = (container.innerText || container.textContent || '').trim();
            const lines = allText.split('\n').map(s => s.trim()).filter(s => s.length > 1 && !s.match(/^\d+\s*(min|hora|día|año|seg)/i));
            username = lines[0] || '';
          }
          
          const hasUnreadStyle = container.querySelector('[style*="font-weight: 600"], [style*="font-weight:600"]') !== null;
          
          if (username && (threadId || href.includes('/direct/'))) {
            results.push({ 
              username: username.replace('@','').toLowerCase().trim(), 
              threadId, 
              href, 
              hasUnread: hasUnreadStyle,
              preview: ''
            });
          }
        } catch {}
      }

      return results;
    });

    log(`🗣️ Encontradas ${chatData.length} conversaciones activas en pantalla.`);
    if (chatData.length === 0) {
      try { await page.screenshot({ path: path.join(PROJECT_ROOT, '.agent', 'dm-inbox-debug.png') }); } catch {}
      log('⚠️ No se encontraron conversaciones. Screenshot guardado en .agent/dm-inbox-debug.png', 'WARN');
    }

    let repliesDetected = 0;

    for (const chatInfo of chatData) {
      try {
        const chatUser = chatInfo.username;
        if (!chatUser) continue;
        
        const processedKey = `dm_reply_${chatUser}`;
        const lastProcessed = processedDMs[processedKey];
        const hoursSinceProcessed = lastProcessed ? (Date.now() - new Date(lastProcessed).getTime()) / 3600000 : 999;
        
        if (hoursSinceProcessed < 4) {
          log(`⏩ @${chatUser} ya fue respondido hace ${hoursSinceProcessed.toFixed(1)}h. Saltando.`);
          continue;
        }
        
        const isWatched = watchedUsers.has(chatUser);
        const isUnread = chatInfo.hasUnread;
        
        if (!isWatched && !isUnread) continue;
        
        log(`${isWatched ? '🎯' : '📩'} ${isWatched ? 'Match vigilado' : 'Nuevo DM no leído'}: @${chatUser}`);
        log(`💬 Abriendo chat de @${chatUser}...`);
        
        if (chatInfo.threadId) {
          await page.goto(`https://www.instagram.com/direct/t/${chatInfo.threadId}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
        } else if (chatInfo.href) {
          const fullUrl = chatInfo.href.startsWith('http') ? chatInfo.href : `https://www.instagram.com${chatInfo.href}`;
          await page.goto(fullUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        } else {
          log(`⚠️ No se pudo determinar URL del chat de @${chatUser}`, 'WARN');
          continue;
        }
        await page.waitForTimeout(800);

        // Extraer info de último mensaje
        const lastMsgData = await page.evaluate(() => {
          const msgs = [...document.querySelectorAll('div[role="row"], div[style*="justify-content"]')];
          if (msgs.length === 0) return { isThem: false, text: "" };
          
          const lastMsg = msgs[msgs.length - 1];
          const style = window.getComputedStyle(lastMsg);
          const justify = style.justifyContent || style.alignItems || "";
          
          const isThem = !justify.includes('flex-end') && !justify.includes('end') && !justify.includes('right');
          
          let text = "";
          const textContainers = lastMsg.querySelectorAll('span, div[dir="auto"]');
          for (const container of textContainers) {
            const txt = (container.textContent || '').trim();
            if (txt && txt.length > text.length) {
              text = txt;
            }
          }
          if (!text) text = (lastMsg.innerText || '').trim();
          
          return { isThem, text };
        });

        // Responder si el último mensaje es de ellos (nos escribieron)
        if (lastMsgData.isThem && lastMsgData.text) {
          log(`🎉 ¡Confirmado! @${chatUser} escribió: "${lastMsgData.text}"`);
          repliesDetected++;

          // 🎯 EJECUCIÓN DEL MOTOR DE LEAD SCORING INTELIGENTE (Zero-Token Heuristic)
          let targetLead = (leadsDb.b2b_leads || []).find(l => l.username.toLowerCase().replace('@', '') === chatUser);
          if (!targetLead) {
            targetLead = (leadsDb.leads || []).find(l => l.username.toLowerCase().replace('@', '') === chatUser);
          }
          if (!targetLead) {
            targetLead = {
              id: `lead_${Date.now()}`,
              username: `@${chatUser}`,
              platform: "Instagram",
              source: "DM Inbox Inbound",
              status: "Respondió",
              messages_sent: [],
              createdAt: new Date().toISOString()
            };
            leadsDb.leads.push(targetLead);
          }

          const { scoring } = scoreAndEnrichLead(targetLead, lastMsgData.text);

          // 🎯 PROCESAMIENTO DEL EMBUDO CONVERSACIONAL EN 4 PASOS
          const currentFunnelStep = Number(targetLead.funnel_step || 1);
          let nextFunnelStep = 2;
          if (currentFunnelStep === 1) nextFunnelStep = 2;
          else if (currentFunnelStep === 2) nextFunnelStep = 3;
          else nextFunnelStep = 4;

          log(`🔄 [Funnel Flow] Lead @${chatUser} en Paso ${currentFunnelStep} -> Avanzando a Paso ${nextFunnelStep}`);

          // Importación y renderizado dinámico desde outreach-templates.mjs
          const { getFunnelTemplate, renderTemplate, normalizeTopicKey } = await import('./outreach-templates.mjs');
          const topicKey = normalizeTopicKey(targetLead.detectedCategory || lastMsgData.text || 'general');
          const templateObj = getFunnelTemplate(nextFunnelStep, topicKey);
          
          let replyText = renderTemplate(templateObj.text, {
            name: targetLead.username.replace('@', ''),
            username: targetLead.username.replace('@', ''),
            topic: topicKey,
            category: scoring.category
          });

          // Si el servidor local de IA responde rápido, refinar contextualmente
          try {
            const prompt = `Actuá como trader experimentado de TradeShare. El prospecto @${chatUser} (Perfil: ${scoring.category}, Paso del embudo: ${nextFunnelStep}/4) nos escribió en Instagram DM: "${lastMsgData.text}". Ángulo: ${scoring.suggestedResponseAngle}. Mensaje base: "${replyText}". Generá una respuesta ultra corta (máximo 1-2 oraciones), empática, en español rioplatense (usando vos/sos). Mantén el objetivo del paso ${nextFunnelStep} (Paso 2=preguntar par/operativa, Paso 3=mencionar TradeShare y bitácora, Paso 4=invitación suave a trade-share.com sin presión).`;
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 5000);
            const aiRes = await fetch('http://localhost:5680/api/ai/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ message: prompt }),
              signal: controller.signal
            }).catch(() => null);
            clearTimeout(timeoutId);

            if (aiRes && aiRes.ok) {
              const aiData = await aiRes.json();
              if (aiData.success && aiData.reply && aiData.reply.trim().length > 15) {
                replyText = aiData.reply.trim().replace(/^["']|["']$/g, '');
              }
            }
          } catch (aiErr) {
            log(`⚠️ IA no disponible (${aiErr.message}). Usando plantilla dinámica optimizada.`, 'INFO');
          }

          // Escribir y enviar respuesta
          log(`✍️ Escribiendo respuesta: "${replyText}"`);
          const messageInputSelector = 'div[contenteditable="true"], textarea[placeholder*="Mensaje"], textarea[placeholder*="Message"], textarea';
          const messageInput = page.locator(messageInputSelector).first();
          if (await messageInput.count() > 0 && await messageInput.isVisible()) {
            await messageInput.click({ force: true });
            await page.waitForTimeout(100);
            await messageInput.pressSequentially(replyText, { delay: 45 + Math.floor(Math.random() * 50) }).catch(() => messageInput.fill(replyText));
            await page.waitForTimeout(1500 + Math.random() * 2000);
            
            let sent = false;
            const sendBtnSelectors = [
              'button:has-text("Enviar")',
              'button:has-text("Send")',
              'button[aria-label="Enviar"]',
              'button[aria-label="Send"]'
            ];
            for (const sel of sendBtnSelectors) {
              const btn = page.locator(sel).first();
              if (await btn.count() > 0 && await btn.isVisible()) {
                await btn.click({ force: true });
                sent = true;
                break;
              }
            }
            if (!sent) {
              await page.keyboard.press('Enter');
              sent = true;
            }

            if (sent) {
              log(`🚀 Respuesta enviada exitosamente a @${chatUser}.`);
              
              // Guardar en processedDMs
              processedDMs[`dm_reply_${chatUser}`] = new Date().toISOString();
              try { fs.writeFileSync(PROCESSED_PATH, JSON.stringify(processedDMs, null, 2)); } catch {}
              
              // Actualizar estado del lead con el avance del embudo
              targetLead.status = nextFunnelStep === 4 ? "Invitado" : "En Conversación";
              targetLead.funnel_step = nextFunnelStep;
              targetLead.pipeline_stage = nextFunnelStep === 4 ? "Paso 4: Invitación Enviada" : (nextFunnelStep === 3 ? "Paso 3: Pregunta TradeShare" : "Paso 2: DM Inicial Enviado");
              if (!Array.isArray(targetLead.messages_sent)) targetLead.messages_sent = [];
              targetLead.messages_sent.push({ 
                step: nextFunnelStep, 
                message: replyText, 
                sentAt: new Date().toISOString(), 
                isAi: true 
              });
              targetLead.notes = (targetLead.notes || "") + `\n🟢 Mensaje recibido: "${lastMsgData.text}"\n🤖 [Paso ${nextFunnelStep}] Respuesta enviada: "${replyText.substring(0, 50)}..."`;
              targetLead.updatedAt = new Date().toISOString();

              // Guardado debounced en CRM
              saveLeadsDB(leadsDb);
            }
          } else {
            log(`⚠️ No se encontró la caja de mensaje en el chat de @${chatUser}.`);
          }
        } else {
          log(`⏭️ Último mensaje con @${chatUser} fue enviado por nosotros. Esperando respuesta...`);
        }

        // Volver al inbox
        await page.goto('https://www.instagram.com/direct/inbox/', { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(500);
      } catch (chatErr) {
        log(`⚠️ Error procesando chat individual: ${chatErr.message}`, "WARN");
      }
    }

    if (repliesDetected > 0) {
      saveLeadsDB(leadsDb);
      log(`💾 Base de datos de leads guardada (debounced). ${repliesDetected} respuestas procesadas.`);
    } else {
      log("✅ Escaneo completado. No se detectaron nuevas respuestas.");
    }

  } catch (err) {
    log(`❌ Error crítico en ejecución del monitor: ${err.message}`, "ERROR");
  } finally {
    // 🧹 PREVENCIÓN ESTRICTA DE MEMORY LEAKS
    if (page) {
      log("🧹 Cerrando pestaña de trabajo de Instagram y liberando memoria...");
      await page.close().catch(() => {});
      page = null;
      ramTelemetry.recordClosedTab(1);
    }
    if (browser) {
      log("🔌 Desconectando / Cerrando sesión de navegador...");
      if (isPlaywriter && typeof browser.disconnect === 'function') {
        await browser.disconnect().catch(() => {});
      } else if (typeof browser.close === 'function') {
        await browser.close().catch(() => {});
      }
      browser = null;
      ramTelemetry.recordRecycledContext(1);
    }
    context = null;

    // Ejecutar Garbage Collector de V8 si está disponible
    if (global.gc) {
      try {
        const beforeMB = process.memoryUsage().heapUsed / 1024 / 1024;
        global.gc();
        const afterMB = process.memoryUsage().heapUsed / 1024 / 1024;
        const freed = Math.max(0, beforeMB - afterMB);
        ramTelemetry.recordGCCycle(freed);
        log(`♻️ Garbage Collection ejecutado: ${freed.toFixed(1)}MB liberados.`);
      } catch (gcErr) {}
    }

    log("🏁 Proceso de vigilancia terminado.");
  }
}

async function runAgencyDmRound() {
  const db = readAgencyDB();
  const client = db.clients.find(c => c.id === CLI_CLIENT_ID || (CLI_ACCOUNT && c.igHandle?.toLowerCase() === CLI_ACCOUNT.toLowerCase()));
  if (!client) {
    log(`❌ Cliente no encontrado en DB local (${CLI_CLIENT_ID || CLI_ACCOUNT}).`, 'ERROR');
    process.exit(1);
  }

  const profileDir = CLI_PROFILE_DIR || client.browserProfileDir || path.join(BROWSER_PROFILES_DIR, client.id);
  const profileName = CLI_PROFILE_NAME || client.browserProfileName || '';
  const executablePath = CLI_EXECUTABLE_PATH || client.browserExecutable || '';
  const sessionFile = CLI_SESSION_FILE || path.join(DATA_DIR, client.sessionFile || `instagram_auth_${client.igHandle}.json`);

  log(`🔄 Ronda DM Agencia para @${client.igHandle} (Perfil: ${profileDir}${profileName ? ` / ${profileName}` : ''})...`);

  let ctx;
  try {
    const launched = await launchClientBrowserContext(
      { profileDir, profileName, executablePath, sessionFile, igHandle: client.igHandle },
      { headless: process.argv.includes('--headless'), viewport: { width: 1280, height: 820 }, locale: 'es-AR' }
    );
    ctx = launched.context;
    activeRound = { ctx, base: null, db: null };
    const pg = launched.page;
    await pg.goto('https://www.instagram.com/direct/inbox/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await pg.waitForTimeout(2200);

    if (/accounts\/(login|challenge|checkpoint)/i.test(pg.url())) {
      log(`❌ Sesión no iniciada para @${client.igHandle}. Abrí "🌐 Perfil IG" e iniciá sesión primero.`, 'ERROR');
      process.exitCode = 1;
      return;
    }

    const dismissSelectors = [
      '[role="dialog"] button:has-text("Ahora no")',
      '[role="dialog"] button:has-text("Not Now")',
      'button:has-text("Ahora no")',
      'button:has-text("Not Now")',
      'button:has-text("Cancelar")'
    ];
    for (let pass = 0; pass < 2; pass++) {
      for (const sel of dismissSelectors) {
        try {
          const b = pg.locator(sel).first();
          if (await b.count() > 0 && await b.isVisible()) {
            await b.click({ force: true, timeout: 1500 }).catch(() => {});
            log('🔇 Popup de notificaciones/diálogo cerrado.');
            await pg.waitForTimeout(600);
          }
        } catch {}
      }
      await pg.waitForTimeout(800);
    }

    await pg.waitForSelector('a[href*="/direct/t/"], [role="listitem"], [role="button"] img', { timeout: 9000 }).catch(() => {});
    await pg.waitForTimeout(1000);

    const MAX_CHATS_TO_REVIEW = 50;
    const BATCH_SIZE = 6;

    const getVisibleInboxRows = async (forceUnread = false) => {
      return await pg.evaluate((markUnread) => {
        const forbiddenRe = /llamar|call|video|audio|info|detalles|details|opciones|options|tu nota|your note|novedades|buscar|search|solicitud|request/i;
        const rows = [];
        const seen = new Set();

        const isInsideLeftPane = (r) => r.width >= 150 && r.height >= 44 && r.height <= 125 && r.left >= 70 && r.right <= 475 && r.top >= 115 && r.bottom <= window.innerHeight + 20;

        const extractName = (container) => {
          const spans = [...container.querySelectorAll('span')];
          for (const sp of spans) {
            const t = (sp.textContent || '').trim();
            if (!t || t.length < 2 || t.length > 50 || t === '·' || t.includes('·')) continue;
            if (/^\d+\s*(min|hora|día|año|seg|sem|h\b|d\b|m\b)/i.test(t)) continue;
            if (/^(Tú|You|Enviaste|Sent|Activo|Active|Visto|Seen|No leído|Unread):?$/i.test(t)) continue;
            return t.replace(/^@/, '').trim();
          }
          const lines = (container.innerText || '').split('\n').map(s => s.trim()).filter(Boolean);
          return lines.find(s =>
            s.length >= 2 && s.length < 50 && s !== '·' &&
            !/^\d+\s*(min|hora|día|año|seg|sem|h\b|d\b)/i.test(s) &&
            !/^(Tú|You|Enviaste|Sent|Activo|Active|Visto|Seen|No leído|Unread):?/i.test(s)
          )?.replace(/^@/, '').trim() || '';
        };

        const anchors = [...document.querySelectorAll('a[href*="/direct/t/"]')];
        for (const el of anchors) {
          const box = (el.closest('[role="listitem"]') || el).getBoundingClientRect();
          if (!isInsideLeftPane(box)) continue;
          const href = el.getAttribute('href') || '';
          const threadId = (href.match(/\/direct\/t\/(\d+)/) || [])[1] || '';
          const container = el.closest('[role="listitem"]') || el.parentElement?.parentElement || el;
          const username = extractName(container);
          if (!username || forbiddenRe.test(username)) continue;
          const key = (threadId || username).toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          rows.push({
            key,
            username,
            threadId,
            href,
            topY: Math.round(box.top),
            centerX: Math.round(box.left + box.width * 0.45),
            centerY: Math.round(box.top + box.height / 2),
            isUnread: markUnread || /No leído|Unread|mensajes nuevos/i.test(container.innerText || '')
          });
        }

        if (rows.length === 0) {
          const btns = [...document.querySelectorAll('[role="button"]')];
          for (const row of btns) {
            const box = row.getBoundingClientRect();
            if (!isInsideLeftPane(box) || !row.querySelector('img')) continue;
            const aria = row.getAttribute('aria-label') || '';
            const fullTxt = (row.innerText || '').trim();
            if (!fullTxt || forbiddenRe.test(aria) || forbiddenRe.test(fullTxt.split('\n')[0] || '')) continue;
            const username = extractName(row);
            if (!username) continue;
            const key = username.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            rows.push({
              key,
              username,
              threadId: '',
              href: '',
              topY: Math.round(box.top),
              centerX: Math.round(box.left + box.width * 0.45),
              centerY: Math.round(box.top + box.height / 2),
              isUnread: markUnread || /No leído|Unread|mensajes nuevos/i.test(fullTxt)
            });
          }
        }

        return rows.sort((a, b) => a.topY - b.topY);
      }, forceUnread);
    };

    const clickInboxChatRow = async (chat) => {
      const targetPos = await pg.evaluate(({ threadId, username }) => {
        const forbiddenRe = /llamar|call|video|audio|info|detalles|details|opciones|options/i;
        const isSafeLeft = (r) => r.width >= 150 && r.height >= 44 && r.height <= 125 && r.left >= 70 && r.right <= 475 && r.top >= 115 && r.bottom <= window.innerHeight - 5;

        if (threadId) {
          const a = document.querySelector(`a[href*="/direct/t/${threadId}"]`);
          if (a) {
            const box = (a.closest('[role="listitem"]') || a).getBoundingClientRect();
            if (isSafeLeft(box)) return { x: Math.round(box.left + box.width * 0.45), y: Math.round(box.top + box.height / 2) };
          }
        }
        const rows = [...document.querySelectorAll('a[href*="/direct/t/"], [role="button"]')];
        for (const el of rows) {
          const box = el.getBoundingClientRect();
          if (!isSafeLeft(box)) continue;
          const aria = el.getAttribute('aria-label') || '';
          if (forbiddenRe.test(aria)) continue;
          const txt = (el.innerText || '').toLowerCase();
          if (username && txt.includes(username.toLowerCase())) {
            return { x: Math.round(box.left + box.width * 0.45), y: Math.round(box.top + box.height / 2) };
          }
        }
        return null;
      }, { threadId: chat.threadId || '', username: chat.username || '' });

      if (!targetPos) return false;
      // Seguridad estricta: jamás hacer click fuera de la columna izquierda de chats
      if (targetPos.x < 70 || targetPos.x > 465 || targetPos.y < 115) return false;
      await pg.mouse.click(targetPos.x, targetPos.y);
      return true;
    };

    const scrollInboxBatchAndReanchor = async (lastChat) => {
      const moved = await pg.evaluate(() => {
        const candidates = [...document.querySelectorAll('div')].filter(el => {
          const r = el.getBoundingClientRect();
          return r.left >= 60 && r.right <= 490 && r.height >= 250 && el.scrollHeight > el.clientHeight + 40;
        });
        candidates.sort((a, b) => b.clientHeight - a.clientHeight);
        for (const el of candidates) {
          const prev = el.scrollTop;
          el.scrollTop = prev + 360;
          if (el.scrollTop > prev) return true;
        }
        return false;
      });
      if (!moved) {
        await pg.mouse.move(250, 420).catch(() => {});
        await pg.mouse.wheel(0, 360).catch(() => {});
      }
      await pg.waitForTimeout(700);
      if (lastChat) {
        await clickInboxChatRow(lastChat).catch(() => false);
        await pg.waitForTimeout(650);
      }
      return moved;
    };

    const freshDb = readAgencyDB();
    const baseDb = structuredClone(freshDb); // copia al empezar: al guardar se aplican solo los cambios de esta ronda
    activeRound = { ctx, base: baseDb, db: freshDb };
    const target = freshDb.clients.find(c => c.id === client.id);
    target.dms = Array.isArray(target.dms) ? target.dms : [];
    target.metrics = target.metrics || {};
    target.igConnected = true;
    if (target.status === 'pending_setup') target.status = 'active';

    const excludedSet = new Set(
      (Array.isArray(target.dmExcludedUsers) ? target.dmExcludedUsers : [])
        .map(u => String(u || '').toLowerCase().replace(/^@+/, '').trim())
        .filter(Boolean)
    );
    if (excludedSet.size > 0) {
      log(`🚫 Usuarios excluidos de respuesta automática: ${[...excludedSet].map(u => '@' + u).join(', ')}`);
    }

    let newInbound = 0;
    let sentReplies = 0;
    // Lectura del chat abierto: el @ del encabezado y los últimos 25 mensajes (isThem = los escribió el otro).
    const readThreadHeader = () => pg.evaluate(() => {
          const links = [...document.querySelectorAll('a[href^="/"]')];
          const reserved = new Set(['explore', 'reels', 'direct', 'accounts', 'stories', 'p', 'reel', 'tv']);
          for (const a of links) {
            const r = a.getBoundingClientRect();
            const href = a.getAttribute('href') || '';
            const m = href.match(/^\/([a-zA-Z0-9._]{1,30})\/?$/);
            if (m && !reserved.has(m[1].toLowerCase()) && r.x > 475 && r.y < 105 && r.height > 0) {
              return { handle: m[1], displayName: (a.innerText || '').trim() };
            }
          }
          const headerSpan = [...document.querySelectorAll('span, h1, h2')].find(el => {
            const r = el.getBoundingClientRect();
            return r.x > 500 && r.y >= 10 && r.y <= 85 && (el.innerText || '').trim().length > 1;
          });
          return { handle: '', displayName: headerSpan ? headerSpan.innerText.trim() : '' };
        });

    const readThreadMessages = () => pg.evaluate(() => {
          const nodes = [...document.body.querySelectorAll('div[dir="auto"], span[dir="auto"]')];
          const winW = window.innerWidth;
          const paneLeft = 475;
          const paneCenter = paneLeft + (winW - paneLeft) / 2;
          const seen = new Set();
          const out = [];
          for (const el of nodes) {
            const r = el.getBoundingClientRect();
            const txt = (el.innerText || '').trim();
            if (!txt || r.width === 0 || r.height === 0) continue;
            if (r.x < paneLeft || r.y < 85 || r.y > window.innerHeight - 55) continue;
            if (r.width > (winW - paneLeft) * 0.72) continue;
            if (r.width <= 105 && r.y >= 220 && r.y <= 340 && el.closest('[role="button"]')) continue;
            if (/^(\d{1,2}:\d{2}|Visto|Seen|Activo hace|Active \d+|Hoy|Ayer|Today|Yesterday|Enviando)/i.test(txt)) continue;
            const key = `${Math.round(r.y / 6)}:${txt}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const msgCenter = r.x + r.width / 2;
            const isThem = msgCenter < paneCenter + 60;
            out.push({ isThem, text: txt.slice(0, 800) });
          }
          return out.slice(-25);
        });

    const MAX_SENDS_PER_ROUND = 3;
    const reviewedKeys = new Set();
    let totalReviewed = 0;
    let stagnantPasses = 0;
    let lastThreadUrl = pg.url();
    let lastOpenedChat = null;

    log(`🗣️ Escaneando bandeja de @${client.igHandle} por bloques de ${BATCH_SIZE} chats (máx. ${MAX_CHATS_TO_REVIEW})...`);

    while (totalReviewed < MAX_CHATS_TO_REVIEW) {
      const visible = await getVisibleInboxRows(false);
      const pendingBatch = visible.filter(c => !reviewedKeys.has(c.key)).slice(0, BATCH_SIZE);

      if (pendingBatch.length === 0) {
        stagnantPasses++;
        if (stagnantPasses >= 2) break;
        const moved = await scrollInboxBatchAndReanchor(lastOpenedChat);
        if (!moved) break;
        continue;
      }
      stagnantPasses = 0;

      for (const chat of pendingBatch) {
        if (totalReviewed >= MAX_CHATS_TO_REVIEW) break;
        reviewedKeys.add(chat.key);
        try {
          const prevUrl = pg.url();
          const clicked = await clickInboxChatRow(chat);
          if (!clicked) {
            log(`⏭️ Chat @${chat.username} fuera de área segura; omitiendo para evitar clicks laterales.`, 'WARN');
            continue;
          }
          await pg.waitForFunction((p) => window.location.href !== p, prevUrl, { timeout: 3500 }).catch(() => {});
          await pg.waitForTimeout(1050);

          const currentUrl = pg.url();
          const threadMatch = currentUrl.match(/\/direct\/t\/(\d+)/);
          if (!threadMatch || (totalReviewed > 0 && currentUrl === lastThreadUrl && chat.threadId && chat.threadId !== threadMatch[1])) {
            log(`⚠️ No se pudo abrir el hilo exacto de @${chat.username}; omitiendo.`, 'WARN');
            continue;
          }
          lastThreadUrl = currentUrl;
          lastOpenedChat = chat;
          totalReviewed++;
          const currentThreadId = threadMatch[1];

        const headerInfo = await readThreadHeader();

        const resolvedUser = headerInfo.handle || chat.username;
        const threadMsgs = await readThreadMessages();

        // Guardar historial persistente del hilo completo (ida y vuelta) en target.threads
        target.threads = Array.isArray(target.threads) ? target.threads : [];
        const threadKey = currentThreadId || resolvedUser.toLowerCase();
        let threadRec = target.threads.find(t => (t.threadId && t.threadId === currentThreadId) || t.username?.toLowerCase() === resolvedUser.toLowerCase());
        const mappedMsgs = threadMsgs.map(m => ({
          direction: m.isThem ? 'received' : 'sent',
          text: m.text,
          timestamp: new Date().toISOString()
        }));
        if (!threadRec) {
          threadRec = { id: `thr_${threadKey}`, threadId: currentThreadId, username: resolvedUser, messages: mappedMsgs, hasUnread: Boolean(chat.isUnread), updatedAt: new Date().toISOString() };
          target.threads.unshift(threadRec);
        } else {
          threadRec.threadId = currentThreadId || threadRec.threadId;
          threadRec.username = resolvedUser;
          if (mappedMsgs.length) threadRec.messages = mappedMsgs;
          threadRec.hasUnread = Boolean(chat.isUnread);
          threadRec.updatedAt = new Date().toISOString();
        }

        const unameLower = resolvedUser.toLowerCase().replace(/^@/, '');
        const isExcluded = excludedSet.has(unameLower);
        const nowIso = new Date().toISOString();
        const hadPriorSent = target.dms.some(d => d.direction === 'sent' && (d.threadId === currentThreadId || d.username?.toLowerCase().replace(/^@/, '') === unameLower));
        const recentReplies = target.dms.filter(d => d.direction === 'sent' || d.replyText).slice(0, 8).map(d => d.replyText || d.message);
        const newInboundEntries = [];

        for (let idx = 0; idx < threadMsgs.length; idx++) {
          const m = threadMsgs[idx];
          const dir = m.isThem ? 'received' : 'sent';
          const already = target.dms.some(d =>
            d.direction === dir &&
            (d.threadId === currentThreadId || d.username?.toLowerCase().replace(/^@/, '') === unameLower) &&
            d.message === m.text
          );
          if (!already) {
            if (dir === 'received') {
              const isPriority = !isExcluded && (hadPriorSent || chat.isUnread);
              const dmObj = {
                id: `dm_${Date.now().toString(36)}_${newInbound}_${idx}`,
                direction: 'received',
                username: resolvedUser,
                displayName: headerInfo.displayName || chat.username,
                threadId: currentThreadId,
                message: m.text,
                aiSuggestedReply: '',
                timestamp: nowIso,
                status: isExcluded ? 'filtered_manual' : 'unread',
                priorityFollowUp: isPriority,
                excluded: isExcluded,
                roundId: CLI_ROUND_ID
              };
              target.dms.unshift(dmObj);
              target.metrics.dmsReceived = (target.metrics.dmsReceived || 0) + 1;
              newInbound++;
              newInboundEntries.push(dmObj);
              if (!isExcluded) {
                addAdminNotification(freshDb, {
                  clientId: target.id,
                  clientName: target.businessName,
                  type: isPriority ? 'dm_priority' : 'dm_new',
                  message: `${isPriority ? '🔥 Seguimiento prioritario' : '📩 Nuevo DM'} de @${resolvedUser} en @${target.igHandle}: "${m.text.slice(0, 60)}"`
                });
              }
              log(`${isExcluded ? '🚫 [Filtrado]' : isPriority ? '🔥 [Prioritario]' : '📩 [Nuevo DM]'} de @${resolvedUser}: "${m.text.slice(0, 60)}"`);
            } else {
              target.dms.unshift({
                id: `dm_${Date.now().toString(36)}_hist_${idx}`,
                direction: 'sent',
                username: resolvedUser,
                displayName: headerInfo.displayName || chat.username,
                threadId: currentThreadId,
                message: m.text,
                timestamp: nowIso,
                status: 'sent',
                roundId: CLI_ROUND_ID
              });
            }
          }
        }

        const lastMsgInThread = threadMsgs[threadMsgs.length - 1];
        if (newInboundEntries.length > 0 && !isExcluded && lastMsgInThread?.isThem) {
          const combinedIncoming = newInboundEntries.map(e => e.message).join(' | ').slice(0, 900);
          const analysis = await analyzeAndReplyDm({
            client: target,
            incomingText: combinedIncoming,
            senderUsername: resolvedUser,
            displayName: headerInfo.displayName || chat.username,
            threadHistory: mappedMsgs.slice(-6),
            recentReplies
          });
          const draft = analysis?.reply || '';
          if (draft) recentReplies.unshift(draft);
          for (const existingDm of target.dms) {
            const dUser = String(existingDm.username || '').toLowerCase().replace(/^@+/, '');
            if (existingDm.direction === 'received' && existingDm.status === 'queued_reply' && (dUser === unameLower || (currentThreadId && existingDm.threadId === currentThreadId))) {
              existingDm.status = 'ai_drafted';
            }
          }
          const latestInbound = newInboundEntries[newInboundEntries.length - 1];
          for (const entry of newInboundEntries) {
            entry.aiSuggestedReply = draft;
            entry.hotLead = Boolean(analysis?.hotLead);
            entry.intent = analysis?.intent || '';
            entry.status = entry === latestInbound ? (draft ? 'queued_reply' : 'ai_drafted') : 'ai_drafted';
          }
          if (analysis?.hotLead) {
            addAdminNotification(freshDb, {
              clientId: target.id,
              clientName: target.businessName,
              type: 'dm_hot_lead',
              message: `🔥 Lead listo para cerrar: @${resolvedUser} en @${target.igHandle} (${analysis.intent || 'interés alto'}) — "${combinedIncoming.slice(0, 80)}"`
            });
            log(`🔥 [Lead caliente] @${resolvedUser}: ${analysis.summary || analysis.intent || 'interés detectado'}`);
          }
        }

        const lastInThread = threadMsgs[threadMsgs.length - 1];
        if (lastInThread && !lastInThread.isThem) {
          for (const d of target.dms) {
            if (d.direction === 'received' && (d.threadId === currentThreadId || d.username?.toLowerCase().replace(/^@/, '') === unameLower) && (d.status === 'unread' || d.status === 'ai_drafted' || d.status === 'queued_reply')) {
              d.status = 'replied';
              d.replyText = d.replyText || lastInThread.text;
              d.repliedAt = d.repliedAt || nowIso;
            }
          }
        }
        } catch (err) {
          log(`⚠️ Error leyendo chat @${chat.username}: ${err.message}`, 'WARN');
        }
      }

      if (totalReviewed >= MAX_CHATS_TO_REVIEW) break;
      const moved = await scrollInboxBatchAndReanchor(lastOpenedChat);
      if (!moved) break;
    }

    log(`📊 Revisados ${totalReviewed} chats únicos en bandeja de @${client.igHandle}.`);

    // La cola se arma DESPUÉS de escanear: el escaneo marca como respondido lo que el dueño ya contestó a mano
    // y cambia el borrador si el lead escribió algo nuevo. Antes se armaba antes y salía la respuesta vieja.
    const queuedByUser = new Map();
    for (const dm of target.dms) {
      const uKey = String(dm.username || '').toLowerCase().replace(/^@+/, '');
      if (dm.direction === 'received' && dm.status === 'queued_reply' && dm.aiSuggestedReply && !excludedSet.has(uKey)) {
        const prev = queuedByUser.get(uKey);
        if (!prev) {
          queuedByUser.set(uKey, dm);
        } else {
          const prevTs = Date.parse(prev.timestamp || prev.receivedAt || 0) || 0;
          const curTs = Date.parse(dm.timestamp || dm.receivedAt || 0) || 0;
          if (curTs >= prevTs) queuedByUser.set(uKey, dm);
        }
      }
    }

    // Enviar respuestas en cola de forma segura (máximo 3 por ronda, buscando por threadId o buscador de chat)
    for (const [uKey, queued] of queuedByUser.entries()) {
      if (sentReplies >= MAX_SENDS_PER_ROUND) {
        log(`⏸️ Límite seguro alcanzado (${MAX_SENDS_PER_ROUND} envíos por ronda). Los restantes quedan en cola para la próxima ronda.`);
        break;
      }
      if (excludedSet.has(uKey)) continue;
      try {
        let opened = false;
        if (queued.threadId) {
          await pg.goto(`https://www.instagram.com/direct/t/${queued.threadId}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await pg.waitForTimeout(1600);
          opened = /\/direct\/t\/\d+/.test(pg.url());
        }
        if (!opened) {
          await pg.goto('https://www.instagram.com/direct/inbox/', { waitUntil: 'domcontentloaded', timeout: 30000 });
          await pg.waitForTimeout(1800);
          const searchInput = pg.locator('input[placeholder*="Busca"], input[placeholder*="Search"]').first();
          if (await searchInput.count() > 0 && await searchInput.isVisible()) {
            await searchInput.click({ force: true });
            await searchInput.fill(queued.username);
            await pg.waitForTimeout(1500);
            const clickedSafe = await clickInboxChatRow({ username: queued.username, threadId: queued.threadId || '' });
            if (clickedSafe) {
              await pg.waitForTimeout(1500);
              opened = /\/direct\/t\/\d+/.test(pg.url());
            }
          }
        }
        if (!opened) {
          log(`⚠️ No se pudo abrir el chat exacto de @${queued.username} para enviar respuesta en cola.`, 'WARN');
          continue;
        }
        // El chat tiene que ser el de esa persona: el hilo exacto por URL o el mismo @ en el encabezado.
        // Antes, si el buscador abría a un usuario parecido, la respuesta le llegaba a otro.
        const safeThreadId = String(queued.threadId || '').replace(/\D/g, '');
        const onExpectedThread = Boolean(safeThreadId) && new RegExp(`/direct/t/${safeThreadId}(?:[/?#]|$)`).test(pg.url());
        const header = await readThreadHeader().catch(() => ({ handle: '' }));
        const headerUser = String(header?.handle || '').toLowerCase().replace(/^@+/, '');
        if (!onExpectedThread && headerUser !== uKey) {
          log(`⚠️ El chat abierto no es el de @${queued.username} (${headerUser ? '@' + headerUser : 'sin @ en el encabezado'}); no se envía.`, 'WARN');
          continue;
        }
        const before = await readThreadMessages().catch(() => []);
        const lastBefore = before[before.length - 1];
        if (!lastBefore) {
          log(`⚠️ No se pudieron leer los mensajes de @${queued.username}; la respuesta queda en cola.`, 'WARN');
          continue;
        }
        if (!lastBefore.isThem) {
          // Ya hay una respuesta nuestra (a mano o de una ronda anterior que no se confirmó): no se repite.
          for (const d of target.dms) {
            const dUser = String(d.username || '').toLowerCase().replace(/^@+/, '');
            if (d.direction === 'received' && d.status === 'queued_reply' && (dUser === uKey || (safeThreadId && d.threadId === safeThreadId))) {
              d.status = 'replied';
              d.replyText = d.replyText || lastBefore.text;
              d.repliedAt = d.repliedAt || new Date().toISOString();
            }
          }
          log(`⏭️ @${queued.username} ya tiene respuesta en el chat; no se manda la de la IA.`);
          continue;
        }
        if (lastBefore.text !== queued.message) {
          queued.status = 'ai_drafted';
          log(`⏭️ @${queued.username} escribió algo nuevo después del borrador; la respuesta queda para revisar.`);
          continue;
        }
        const input = pg.locator('div[contenteditable="true"], textarea[placeholder*="Mensaje"], textarea[placeholder*="Message"], textarea').first();
        if (await input.count() > 0 && await input.isVisible()) {
          await input.click({ force: true });
          await input.pressSequentially(queued.aiSuggestedReply, { delay: 45 + Math.floor(Math.random() * 50) }).catch(() => input.fill(queued.aiSuggestedReply).catch(() => {}));
          const currentVal = await input.evaluate(el => (el.value !== undefined ? el.value : el.textContent) || '').catch(() => '');
          if (!String(currentVal).trim()) {
            await pg.keyboard.type(queued.aiSuggestedReply, { delay: 60 });
          }
          await pg.waitForTimeout(1500 + Math.random() * 2000);
          const sendBtn = pg.locator('button:has-text("Enviar"), button:has-text("Send"), div[role="button"]:has-text("Enviar"), div[role="button"]:has-text("Send")').first();
          if (await sendBtn.count() > 0 && await sendBtn.isVisible()) await sendBtn.click({ force: true });
          else await pg.keyboard.press('Enter');
          await pg.waitForTimeout(2000);
          // Solo cuenta como enviada si aparece como burbuja nuestra al final del chat. Si no, queda en cola:
          // la próxima ronda mira el chat antes de reintentar (si salió, la marca respondida sin repetirla).
          const after = await readThreadMessages().catch(() => []);
          const replyStart = queued.aiSuggestedReply.slice(0, 40).trim();
          const delivered = after.slice(-4).some(m => !m.isThem && replyStart && (m.text.startsWith(replyStart) || queued.aiSuggestedReply.startsWith(m.text.slice(0, 40))));
          if (!delivered) {
            log(`⚠️ No se pudo confirmar el envío a @${queued.username}; queda en cola y la próxima ronda revisa el chat antes de reintentar.`, 'WARN');
            continue;
          }
          const sentAtIso = new Date().toISOString();
          for (const d of target.dms) {
            const dUser = String(d.username || '').toLowerCase().replace(/^@+/, '');
            const sameUser = (uKey && dUser === uKey) || (queued.threadId && d.threadId === queued.threadId);
            if (d.direction === 'received' && sameUser && (d.status === 'queued_reply' || d.status === 'unread' || d.status === 'ai_drafted')) {
              d.status = 'replied';
              d.replyText = d.replyText || queued.aiSuggestedReply;
              d.repliedAt = d.repliedAt || sentAtIso;
              d.roundId = CLI_ROUND_ID;
            }
          }
          target.dms.unshift({
            id: `dm_${Date.now().toString(36)}_s_${sentReplies}`,
            direction: 'sent',
            username: queued.username,
            threadId: queued.threadId || (pg.url().match(/\/direct\/t\/(\d+)/) || [])[1] || '',
            message: queued.aiSuggestedReply,
            timestamp: new Date().toISOString(),
            status: 'sent',
            roundId: CLI_ROUND_ID
          });
          target.metrics.dmsSent = (target.metrics.dmsSent || 0) + 1;
          sentReplies++;
          log(`🚀 Respuesta (${sentReplies}/${MAX_SENDS_PER_ROUND}) enviada a @${queued.username}.`);
        }
      } catch (err) {
        log(`⚠️ Error enviando respuesta a @${queued.username}: ${err.message}`, 'WARN');
      }
    }

    saveAgencyDbChanges(baseDb, freshDb);
    activeRound = null;
    log(`✅ Ronda DM ${CLI_ROUND_ID} completada: ${newInbound} nuevos DMs entrantes, ${sentReplies} respuestas enviadas.`);
  } finally {
    activeRound = null;
    if (ctx) await ctx.close().catch(() => {});
  }
}

// Escuchas y ejecutor
const isTestMode = process.argv.includes('--test');

async function main() {
  if (CLI_CLIENT_ID || CLI_PROFILE_DIR) {
    await runAgencyDmRound();
    process.exit(process.exitCode || 0);
  }

  if (isTestMode || IS_ONCE) {
    log("🧪 MODO TEST/ONCE: Ejecutando un escaneo inmediatamente...");
    await run();
    process.exit(0);
  }

  log("🛡️ MODO DAEMON: Iniciando ciclo continuo — escaneo cada 15 minutos...");
  const BASE_INTERVAL = 15 * 60 * 1000; // 15 minutos

  while (true) {
    if (isWithinHumanHours()) {
      try {
        await run();
      } catch (e) {
        log(`Error en ciclo de DM Monitor: ${e.message}`, "ERROR");
      }
    } else {
      log("😴 Fuera del horario operativo (08:00 - 23:00). Modo sueño activo.");
    }

    const jitter = (Math.random() - 0.5) * 2 * 60 * 1000; // ±1 min
    const nextInterval = BASE_INTERVAL + jitter;
    const nextIntervalMin = (nextInterval / 60000).toFixed(1);
    
    log(`⏱️ Próximo escaneo en ${nextIntervalMin} min...`);
    await new Promise(resolve => setTimeout(resolve, nextInterval));
  }
}

main().catch(e => {
  console.error("💥 Error crítico fatal en main():", e);
  process.exit(1);
});
