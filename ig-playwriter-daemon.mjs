import { chromium } from '@xmorse/playwright-core';
import { getCdpUrl } from 'playwriter';
import { getPlaywriterCdpUrl } from './playwriter-helper.mjs';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import axios from 'axios';
import { ALL_KEYWORDS, printKeywordSummary } from './keywords-master.mjs';
import { 
  hasCommentedPost, 
  addCommentMade, 
  isWithinHumanHours 
} from './utils/social-db.mjs';
import {
  gaussianDelay,
  gaussianSleep,
  humanSleep,
  humanType,
  naturalScroll,
  injectStealth,
  CircuitBreaker
} from './utils/stealth-driver.mjs';

// ─────────────────────────────────────────────────────────────
// CONFIGURACIÓN Y ESTADO
// ─────────────────────────────────────────────────────────────
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const MONITORED_FILE = path.join(PROJECT_ROOT, '.agent', 'monitored_posts.json');
const CONFIG_PATH = path.join(PROJECT_ROOT, '.agent', 'ig-config.json');
const LOG_FILE = path.join(PROJECT_ROOT, '.agent', 'playwriter_log.txt');
const REPLIES_FILE = path.join(PROJECT_ROOT, '.agent', 'comment_replies.json');

let CONFIG = {
  selectedAccount: 'tradeshare.ok',
  // Cargadas desde keywords-master.mjs — NO editar aquí.
  // Editar en keywords-master.mjs para que el cambio se propague a todos los daemons.
  commentKeywords: [...ALL_KEYWORDS],
  commentPollInterval: 900_000, // 15 minutos por defecto para seguridad anti-bloqueo
  n8nWebhookUrl: 'http://127.0.0.1:5678/webhook/instagram-outreach',
  bridgeUrl: 'http://localhost:5680'
};

const OWN_ACCOUNTS = ['tradeshare.ok'];
const OUR_REPLY_FRAGMENTS = ['Te enviamos los detalles', 'Te enviamos la información', 'te escribimos por mensaje privado', 'mensaje privado con toda la info'];

let commentReplies = {};

// ─────────────────────────────────────────────────────────────
// UTILIDADES
// ─────────────────────────────────────────────────────────────

async function log(msg, level = 'INFO') {
  const line = `[${new Date().toISOString()}] [${level}] ${msg}`;
  console.log(line);
  try { await fs.appendFile(LOG_FILE, line + '\n'); } catch {}
}

async function loadMemory() {
  try {
    const rawR = await fs.readFile(REPLIES_FILE, 'utf-8');
    commentReplies = JSON.parse(rawR);
  } catch { commentReplies = {}; }
  
  try {
    const rawC = await fs.readFile(CONFIG_PATH, 'utf-8');
    const full = JSON.parse(rawC);

    // Copiar sólo los campos seguros del config (nunca sobreescribir commentKeywords con lista vieja)
    if (full.selectedAccount) CONFIG.selectedAccount = full.selectedAccount;
    if (full.n8nWebhookUrl)   CONFIG.n8nWebhookUrl   = full.n8nWebhookUrl;
    if (full.bridgeUrl)       CONFIG.bridgeUrl        = full.bridgeUrl;
    if (full.commentPollInterval) CONFIG.commentPollInterval = full.commentPollInterval;

    // Combinar keywords: master (base) + tiers del ig-config + lista plana
    const extraKeywords = [];
    const tiers = full?.comment_detection?.tiers;
    if (tiers) {
      for (const tier of Object.values(tiers)) {
        if (Array.isArray(tier.keywords)) extraKeywords.push(...tier.keywords);
      }
    }
    if (Array.isArray(full.commentKeywords)) extraKeywords.push(...full.commentKeywords);
    CONFIG.commentKeywords = [...new Set([...ALL_KEYWORDS, ...extraKeywords])];
  } catch {}

  // Mostrar resumen al iniciar
  printKeywordSummary();
  await log(`🔑 Keywords activas: ${CONFIG.commentKeywords.length} palabras monitoreadas`);
}

async function saveMemory() {
  await fs.writeFile(REPLIES_FILE, JSON.stringify(commentReplies, null, 2));
}

async function dismissModals(page) {
  const selectors = ['button:has-text("Ahora no")', 'button:has-text("Not Now")', 'svg[aria-label="Cerrar"]'];
  for (const sel of selectors) {
    try {
      const el = page.locator(sel);
      if (await el.count() > 0) await el.first().click({ timeout: 1000 }).catch(() => {});
    } catch {}
  }
}

// ── Sincronización con Dashboard ──
async function reportProspect(username, postUrl, text) {
    await log(`📡 Reportando prospecto @${username}...`);
    const payload = { username, postUrl, commentText: text, timestamp: new Date().toISOString(), source: 'playwriter-daemon' };
    try { await axios.post(`${CONFIG.bridgeUrl}/prospects/add`, { username }); } catch {}
    try { await axios.post(CONFIG.n8nWebhookUrl, payload); } catch {}
}

// ── Monitoreo de Seguidores ──
async function trackGrowth(page, account) {
    await log(`📈 Monitoreando crecimiento para @${account}...`);
    try {
        await page.goto(`https://www.instagram.com/${account}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await gaussianSleep(3500, 700, 2000, 5000);
        const stats = await page.evaluate(() => {
            const spans = Array.from(document.querySelectorAll('span'));
            const getVal = (regex) => {
                const span = spans.find(s => regex.test(s.innerText) && s.innerText.length < 25);
                if (!span) return 0;
                const num = span.innerText.replace(/[^0-9KkM]/g, '').replace(/[Kk]/, '000').replace(/[Mm]/, '000000');
                return parseInt(num) || 0;
            };
            return { followers: getVal(/seguidores|followers/i), following: getVal(/seguidos|following/i) };
        });
        await axios.post(`${CONFIG.bridgeUrl}/instagram-stats/update`, { account, ...stats });
        await log(`✅ Crecimiento @${account}: ${stats.followers} seguidores.`);
    } catch (e) {
        await log(`⚠️ Falló monitoreo de crecimiento @${account}: ${e.message}`, 'WARN');
    }
}

// ─────────────────────────────────────────────────────────────
// ACCIONES
// ─────────────────────────────────────────────────────────────

async function replyToComment(page, postUrl, username, replyText) {
  // ── Chequeo Previo de Circuit Breaker ──
  const { isTripped, remainingSeconds, reason } = await CircuitBreaker.isTripped('instagram');
  if (isTripped) {
    await log(`🛡️ [Circuit Breaker] En cooldown para Instagram (${Math.round(remainingSeconds / 60)}m restantes por: ${reason}). Cancelando respuesta a @${username}.`, 'WARN');
    return false;
  }

  await log(`💬 Interactuando con @${username} (Stealth Mode)...`);
  try {
    const interaction = await page.evaluate((targetUsername) => {
        const allA = Array.from(document.querySelectorAll('a[href]'));
        const userLink = allA.find(a => a.innerText.toLowerCase() === targetUsername.toLowerCase() || a.innerText.toLowerCase() === `@${targetUsername.toLowerCase()}`);
        if (!userLink) return { ok: false, error: 'User link not found' };

        let container = userLink;
        for (let i = 0; i < 12; i++) {
            container = container.parentElement;
            if (!container) break;
            const likeBtn = container.querySelector('svg[aria-label="Me gusta"], svg[aria-label="Like"]');
            if (likeBtn) (likeBtn.closest('div[role="button"]') || likeBtn.parentElement).click();
            const buttons = Array.from(container.querySelectorAll('span, div[role="button"]'));
            const replyBtn = buttons.find(b => b.innerText === 'Responder' || b.innerText === 'Reply');
            if (replyBtn) { replyBtn.click(); return { ok: true }; }
        }
        return { ok: false, error: 'Reply button not found' };
    }, username);

    if (!interaction.ok) return false;

    await log(`✅ Like y Reply clickeado para @${username}`);
    await gaussianSleep(1800, 350, 1000, 2800);
    
    // Tipeo humano realista con Gaussian delays y ráfagas cognitivas
    await humanType(page, replyText, { burstMode: true });
    await gaussianSleep(500, 120, 250, 900);
    await page.keyboard.press('Enter');
    await gaussianSleep(2500, 500, 1500, 4000);

    // Inspección de seguridad post-envío para detectar restricciones o Action Block
    const blockCheck = await CircuitBreaker.checkPageForBlocks(page, 'instagram');
    if (blockCheck.isBlocked) {
      await log(`🚨 [Circuit Breaker] Restricción detectada tras responder a @${username}: ${blockCheck.reason}`, 'ERROR');
      return false;
    }

    await CircuitBreaker.recordSuccess('instagram');
    return true;
  } catch (err) { 
    return false; 
  }
}

async function scanComments(page, currentCycle = 0) {
  // ── Chequeo Previo de Circuit Breaker ──
  const { isTripped, remainingSeconds, reason } = await CircuitBreaker.isTripped('instagram');
  if (isTripped) {
    await log(`🛡️ [Circuit Breaker] Escaneo suspendido por cooldown de seguridad en Instagram (${Math.round(remainingSeconds / 60)}m restantes). Motivo: ${reason}`, 'WARN');
    return;
  }

  await log('🕵️‍♂️ Escaneando comentarios (Hybrid Sync & Stealth)...');
  await loadMemory();
  const state = JSON.parse(await fs.readFile(MONITORED_FILE, 'utf-8').catch(() => '{"posts":[], "profiles": ["tradeshare.ok"]}'));
  
  // Descubrir posts desde perfiles para monitorear TODO, incluso si hay más de 15 posts
  const discoveredPosts = [];
  const profiles = state.profiles && state.profiles.length > 0 ? state.profiles : ['tradeshare.ok', 'braiurato'];
  
  for (const profile of profiles) {
    try {
      await log(`🔎 Descubriendo posts en el perfil de @${profile}...`);
      const navResp = await page.goto(`https://www.instagram.com/${profile}/`, { waitUntil: 'domcontentloaded', timeout: 35000 });
      if (navResp) {
        await CircuitBreaker.checkResponseStatus(navResp.status(), 'instagram');
      }
      
      const blockCheck = await CircuitBreaker.checkPageForBlocks(page, 'instagram');
      if (blockCheck.isBlocked) {
        await log(`🚨 [Circuit Breaker] Detección en perfil @${profile}: ${blockCheck.reason}. Abortando escaneo.`, 'ERROR');
        return;
      }

      await dismissModals(page);
      await gaussianSleep(2500, 500, 1500, 3800);

      // Scroll natural sólo si es barrido completo o primera vez
      if (currentCycle === 0 || currentCycle % 10 === 0) {
        await log("📜 Realizando scroll natural en el perfil para descubrir publicaciones...");
        for (let s = 0; s < 2; s++) {
          await naturalScroll(page, { totalPixels: 800, direction: 'down' });
          await gaussianSleep(600, 150, 350, 1000);
        }
      }
      await gaussianSleep(400, 100, 200, 700);

      // Esperar que la grilla de posts o reels cargue
      await page.waitForSelector('a[href*="/p/"], a[href*="/reel/"]', { timeout: 10000 }).catch(() => {});

      const allLinks = await page.$$('a[href*="/p/"], a[href*="/reel/"]');
      for (const link of allLinks) {
        const href = await link.getAttribute('href');
        if (href && (href.includes('/p/') || href.includes('/reel/'))) {
          const match = href.match(/\/(p|reel)\/([A-Za-z0-9_-]{9,15})/);
          if (match) {
            const type = match[1];
            const shortcode = match[2];
            const cleanUrl = `https://www.instagram.com/${type}/${shortcode}/`;
            if (!discoveredPosts.includes(cleanUrl)) {
              discoveredPosts.push(cleanUrl);
            }
          }
        }
      }
      await log(`🔎 Perfil @${profile}: ${discoveredPosts.length} posts y reels descubiertos en total (ordenados de más nuevo a más viejo)`);
    } catch (e) {
      await log(`⚠️ Error descubriendo posts del perfil @${profile}: ${e.message}`, 'WARN');
    }
  }

  // Combinar posts: los descubiertos en el perfil (ordenados de más nuevo a más viejo) van primero
  const combinedPosts = [...discoveredPosts];
  const filePosts = state.posts || [];
  
  // Agregar en orden inverso los del archivo local (los más nuevos se agregan al final)
  for (let i = filePosts.length - 1; i >= 0; i--) {
    const postUrl = filePosts[i];
    const match = postUrl.match(/\/(p|reel)\/([A-Za-z0-9_-]{9,15})/);
    if (match) {
      const type = match[1];
      const shortcode = match[2];
      const cleanUrl = `https://www.instagram.com/${type}/${shortcode}/`;
      if (!combinedPosts.includes(cleanUrl)) {
        combinedPosts.push(cleanUrl);
      }
    }
  }

  // Monitoreo Inteligente para evitar Rate Limits de Instagram
  // Hacemos barrido completo cada 10 ciclos. En ciclos normales sólo escaneamos los 4 posts más recientes.
  const isFullSweep = (currentCycle === 0 || currentCycle % 10 === 0);
  let postsToScan = combinedPosts;
  
  if (!isFullSweep && combinedPosts.length > 4) {
    postsToScan = combinedPosts.slice(0, 4);
    await log(`🛡️ [Rate Limit Shield] Escaneo parcial: analizando solo las 4 publicaciones más recientes (Ciclo ${currentCycle}). Próximo barrido completo en ${10 - (currentCycle % 10)} ciclos.`);
  } else {
    await log(`📊 [Rate Limit Shield] Barrido completo: analizando las ${combinedPosts.length} publicaciones del perfil (Ciclo ${currentCycle}).`);
  }
  
  for (const postUrl of postsToScan) {
    if (page.isClosed()) {
      await log('🔌 [Tab Manager] La pestaña de trabajo se cerró inesperadamente. Abortando escaneo.', 'WARN');
      break;
    }

    // Verificar si el disyuntor se disparó durante el escaneo
    const tripStatus = await CircuitBreaker.isTripped('instagram');
    if (tripStatus.isTripped) {
      await log(`🚨 [Circuit Breaker] Disyuntor activo en Instagram: ${tripStatus.reason}. Deteniendo escaneo.`, 'WARN');
      return;
    }

    await log(`🔎 Revisando post: ${postUrl}`);
    try {
        const response = await page.goto(postUrl.replace(/\/+$/, '') + '/', { waitUntil: 'domcontentloaded', timeout: 35000 }).catch(() => null);
        const status = response ? response.status() : null;
        
        if (status) {
          const respCheck = await CircuitBreaker.checkResponseStatus(status, 'instagram');
          if (respCheck.isBlocked) {
            await log(`🚨 [Circuit Breaker] Rate limit detectado (HTTP ${status}) en ${postUrl}.`, 'ERROR');
            return;
          }
        }

        const isNotFound = status === 404 || status === 410;
        let pageErrorText = false;
        
        if (!isNotFound) {
          pageErrorText = await page.evaluate(() => {
            const txt = document.body ? document.body.innerText : '';
            return txt.includes('Esta página no está disponible') || 
                   txt.includes('The link you followed may be broken') || 
                   txt.includes('Página no encontrada') ||
                   txt.includes('Page Not Found') ||
                   txt.includes('Page not found') ||
                   txt.includes('no está disponible') ||
                   (txt.includes('broken') && txt.includes('link'));
          }).catch(() => false);
        }

        if (isNotFound || pageErrorText) {
          await log(`🚨 Post fallido o eliminado detectado (Status: ${status}): ${postUrl}. Removiendo de monitoreo...`, 'WARN');
          const freshState = JSON.parse(await fs.readFile(MONITORED_FILE, 'utf-8').catch(() => '{"posts":[], "profiles": ["tradeshare.ok"]}'));
          freshState.posts = (freshState.posts || []).filter(p => !p.includes(postUrl) && p !== postUrl);
          await fs.writeFile(MONITORED_FILE, JSON.stringify(freshState, null, 2));
          continue;
        }

        const blockCheck = await CircuitBreaker.checkPageForBlocks(page, 'instagram');
        if (blockCheck.isBlocked) {
          await log(`🚨 [Circuit Breaker] Restricción/Checkpoint detectado en ${postUrl}: ${blockCheck.reason}. Abortando escaneo.`, 'ERROR');
          return;
        }

        await gaussianSleep(850, 200, 400, 1500);
        await dismissModals(page);
        await naturalScroll(page, { totalPixels: 320, direction: 'down' });
        await gaussianSleep(350, 80, 200, 600);

        const scanResult = await page.evaluate(({ keywords, author, ownAccounts, replyFragments }) => {
            const results = [];
            const debugAll = [];
            const seen = new Set();
            const EXCLUDE = ['explore', 'reels', 'p', 'direct', 'stories', 'accounts', 'legal', 'privacy', 'help', 'terms', 'about', 'popular', 'api', ...ownAccounts];
            const nav = document.querySelector('nav, div[role="navigation"]');
            
            Array.from(document.querySelectorAll('span[dir="auto"]')).forEach(span => {
                if (nav && nav.contains(span)) return;
                const text = (span.innerText || '').trim();
                if (text.length < 2 || replyFragments.some(f => text.toLowerCase().includes(f.toLowerCase()))) return;

                if (keywords.some(k => text.toLowerCase().includes(k.toLowerCase()))) {
                    let container = span.parentElement;
                    let user = null;
                    for (let i = 0; i < 12; i++) {
                        if (!container) break;
                        const links = container.querySelectorAll('a[href]');
                        for (const link of links) {
                            const href = link.getAttribute('href') || '';
                            const parts = href.split('/').filter(p => p.length > 0);
                            if (parts.length === 1 && !EXCLUDE.includes(parts[0].toLowerCase())) {
                                const u = parts[0];
                                // Validar formato de usuario real de Instagram
                                if (/^[a-zA-Z0-9._]+$/.test(u) && u.length > 2) {
                                    user = u; 
                                    break; 
                                }
                            }
                        }
                        if (user) break;
                        container = container.parentElement;
                    }
                    if (user && !seen.has(user) && user.toLowerCase() !== author.toLowerCase()) { seen.add(user); results.push({ user, text }); }
                } else if (text.length > 5) {
                    if (debugAll.length < 10) debugAll.push(text.slice(0, 30));
                }
            });
            return { results, debugAll };
        }, { keywords: CONFIG.commentKeywords, author: CONFIG.selectedAccount, ownAccounts: OWN_ACCOUNTS, replyFragments: OUR_REPLY_FRAGMENTS });

        for (const { user, text } of scanResult.results) {
            const key = `${postUrl}__${user}`;
            if (commentReplies[key]) continue;
            
            // Deduplicación en la base de datos de control
            if (await hasCommentedPost('instagram', postUrl, text)) {
                log(`⏭️ Post de Instagram ya comentado en el pasado (según social_db). Saltando.`);
                continue;
            }

            // Cargar configuración de ig-config.json
            let replyText = "¡Excelente! Te escribimos por privado con todos los detalles. 🚀";
            let automationMode = 'semi-automatic';
            try {
              const rawConfig = await fs.readFile(CONFIG_PATH, 'utf-8');
              const parsedConfig = JSON.parse(rawConfig);
              automationMode = parsedConfig.automationMode || 'semi-automatic';
              if (parsedConfig.commentTemplate) {
                replyText = parsedConfig.commentTemplate;
              }
            } catch (err) {}

            if (automationMode === 'automatic') {
              try {
                await log(`🤖 Modo autónomo activo. Generando respuesta de IA local para @${user}...`);
                const aiRes = await axios.post(`${CONFIG.bridgeUrl}/api/ai/generate-comment-reply`, {
                  username: user,
                  commentText: text
                }, { timeout: 12000 });
                
                if (aiRes.data && aiRes.data.success && aiRes.data.reply) {
                  replyText = aiRes.data.reply;
                  await log(`🤖 Respuesta de IA generada: "${replyText}"`);
                }
              } catch (aiErr) {
                await log(`⚠️ Error llamando al orquestador de IA local (${aiErr.message}). Usando respuesta por defecto.`, 'WARN');
              }
            } else {
              await log(`👤 Modo copiloto/semiautónomo activo para @${user}. Se usará la plantilla por defecto.`);
            }

            await reportProspect(user, postUrl, text);
            const success = await replyToComment(page, postUrl, user, replyText);
            if (success) {
                commentReplies[key] = { user, postUrl, commentText: text, repliedAt: new Date().toISOString() };
                await saveMemory();
                await addCommentMade('instagram', postUrl, text, replyText);
            }
        }
    } catch (e) {
        if (e.message.includes('closed') || e.message.includes('Target')) {
          await log(`🔌 Pestaña o conexión cerrada durante el procesamiento de ${postUrl}. Abortando ciclo de escaneo.`, 'WARN');
          break;
        }
        await log(`⚠️ Error en post ${postUrl.slice(-10)}: ${e.message}`, 'WARN');
    }
  }
}

// ─────────────────────────────────────────────────────────────
// TAB MANAGER GLOBAL (Limitador de pestañas y optimización de RAM/CPU)
// ─────────────────────────────────────────────────────────────
class TabManager {
  static MAX_TABS = 4;

  static async cleanOrphanTabs(context) {
    try {
      const pages = context.pages();
      await log(`📊 [Tab Manager] Pestañas abiertas en el contexto: ${pages.length}/${this.MAX_TABS}`);
      
      if (pages.length > this.MAX_TABS) {
        await log(`⚠️ [Tab Manager] Detectadas más pestañas del límite permitido (${pages.length} > ${this.MAX_TABS}). Limpiando pestañas huérfanas o inactivas...`);
        let closedCount = 0;
        for (let i = pages.length - 1; i >= 0; i--) {
          const p = pages[i];
          if (p.isClosed()) continue;
          
          const url = p.url();
          const isPriority = url.includes('instagram.com') || url.includes('threads.net');
          const activePages = context.pages().filter(x => !x.isClosed());
          
          // Mantener al menos 2 pestañas vivas
          if (activePages.length <= 2) break;

          if (!isPriority || url === 'about:blank' || url === '' || (activePages.length > this.MAX_TABS)) {
            await log(`🛡️ [Tab Manager] Cerrando pestaña huérfana/inactiva: ${url.slice(0, 50)}`);
            await p.close().catch(() => {});
            closedCount++;
          }
        }
        await log(`✅ [Tab Manager] Limpieza finalizada. Pestañas cerradas: ${closedCount}. Activas: ${context.pages().length}`);
      }
    } catch (e) {
      await log(`⚠️ [Tab Manager] Error en la limpieza de pestañas: ${e.message}`, 'WARN');
    }
  }

  static async getOrCreateTab(context, targetDomain = 'instagram.com') {
    await this.cleanOrphanTabs(context);
    const pages = context.pages();
    
    // Buscar pestaña existente inactiva con el dominio deseado
    for (const p of pages) {
      if (p.isClosed()) continue;
      const url = p.url();
      if (url.includes(targetDomain)) {
        // Verificar si está libre (no es modal de subida o creación)
        const isUpload = await p.evaluate(() => {
          return !!document.querySelector('[role="dialog"]') || 
                 window.location.href.includes('create') ||
                 [...document.querySelectorAll('span, button')].some(el => {
                     const t = el.textContent || '';
                     return t.includes('Compartir') || t.includes('Siguiente') || t.includes('Recortar');
                 });
        }).catch(() => false);
        
        if (!isUpload) {
          await log(`♻️ [Tab Manager] Reutilizando pestaña activa: ${url.slice(0, 50)}`);
          await injectStealth(p);
          return p;
        }
      }
    }

    // Si no hay pestañas disponibles, crear una nueva si no excedemos el límite
    const activePages = pages.filter(x => !x.isClosed());
    if (activePages.length >= this.MAX_TABS) {
      await log(`⚠️ [Tab Manager] Límite de pestañas alcanzado (${activePages.length}). Forzando cierre de pestaña no prioritaria...`);
      for (const p of pages) {
        if (!p.isClosed() && !p.url().includes(targetDomain)) {
          await p.close().catch(() => {});
          break;
        }
      }
    }

    await log(`🆕 [Tab Manager] Creando nueva pestaña dedicada para ${targetDomain}...`);
    const newPage = await context.newPage();
    await injectStealth(newPage);
    await newPage.goto(`https://www.${targetDomain}/`, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await gaussianSleep(3000, 600, 1800, 4500);
    return newPage;
  }
}

async function main() {
  await log('🚀 Iniciando IG Playwriter Daemon (V6 Stealth & Circuit Breaker Hardened)...');
  await loadMemory();
  let browser, context;
  const connect = async () => {
    try {
      const cdpUrl = await getPlaywriterCdpUrl({ port: 19988 });
      browser = await chromium.connectOverCDP(cdpUrl);
      context = browser.contexts()[0];
      if (context) {
        await injectStealth(context);
      }
      await log('✅ Conectado al relay de Playwriter con evasión anti-detección.');
    } catch (e) { await log(`❌ Error conectando: ${e.message}`, 'ERROR'); }
  };
  await connect().catch(() => {});

  const isOnce = process.argv.includes('--once') || process.argv.includes('--test');
  if (isOnce) {
    await log('⚡ [IG PIPELINE] Ejecutando escaneo único de comentarios y crecimiento...');
    
    // Chequeo previo de Circuit Breaker
    const { isTripped, remainingSeconds, reason } = await CircuitBreaker.isTripped('instagram');
    if (isTripped) {
      await log(`🛡️ [Circuit Breaker] Instagram en cooldown (${Math.round(remainingSeconds / 60)} min restantes por: ${reason}). Saltando ejecución.`, 'WARN');
      process.exit(0);
    }

    if (!browser || !browser.isConnected()) await connect();
    if (!browser) {
      await log('❌ No se pudo conectar a Playwriter para escaneo de Instagram', 'ERROR');
      process.exit(1);
    }
    const page = await TabManager.getOrCreateTab(context, 'instagram.com');
    try {
      await trackGrowth(page, CONFIG.selectedAccount);
      await trackGrowth(page, 'tradeshare.ok');
      await scanComments(page, 0);
    } catch (e) {
      await log(`❌ Error en escaneo único de Instagram: ${e.message}`, 'ERROR');
    } finally {
      try { await page.close().catch(() => {}); } catch {}
      try { await TabManager.cleanOrphanTabs(context); } catch {}
    }
    await log('✅ [IG PIPELINE] Escaneo completado. Pestañas liberadas.');
    process.exit(0);
  }

  let cycleCount = 0;
  while (true) {
    try {
      // 1. Chequeo de Horario Operativo
      if (!isWithinHumanHours()) {
        await log("😴 Fuera de horario operativo (08:00 - 23:00). Modo sueño activo. Durmiendo 15 minutos...");
        if (context) {
          await TabManager.cleanOrphanTabs(context);
        }
        await new Promise(r => setTimeout(r, 900_000));
        continue;
      }

      // 2. Chequeo de Circuit Breaker
      const { isTripped, remainingSeconds, reason } = await CircuitBreaker.isTripped('instagram');
      if (isTripped) {
        const waitMs = Math.min(300_000, Math.max(30_000, remainingSeconds * 1000));
        await log(`🛡️ [Circuit Breaker] Instagram en cooldown (${Math.round(remainingSeconds / 60)} min restantes por: ${reason}). Pausando daemon ${Math.round(waitMs / 60000)} minutos...`, 'WARN');
        await new Promise(r => setTimeout(r, waitMs));
        continue;
      }

      if (!browser || !browser.isConnected()) await connect();
      await log('🔄 Iniciando ciclo...');
      
      // Utilizar el Tab Manager Global en lugar de abrir infinitas pestañas
      const page = await TabManager.getOrCreateTab(context, 'instagram.com');
      
      // Cada 5 ciclos, trackear crecimiento
      if (cycleCount % 5 === 0) {
          await trackGrowth(page, CONFIG.selectedAccount);
          await trackGrowth(page, 'tradeshare.ok');
      }

      await scanComments(page, cycleCount);
      cycleCount++;

      // Cerrar la pestaña inmediatamente después de la ronda para no dejar ventanas abiertas
      try {
        await page.close().catch(() => {});
        await log("🧹 Pestaña de escaneo de Instagram cerrada.");
      } catch {}

      // Intervalo dinámico ultra realista (Gaussian delay con jitter)
      const basePoll = Math.min(CONFIG.commentPollInterval || 300000, 360000);
      const nextInterval = gaussianDelay(basePoll, 45000, 180000, 600000);

      await log(`😴 Próximo chequeo en ${(nextInterval / 1000 / 60).toFixed(1)} minutos (distribución gaussiana)...`);
      await new Promise(r => setTimeout(r, nextInterval));
    } catch (err) {
      await log(`❌ Error en loop: ${err.message}`, 'ERROR');
      if (err.message.includes('closed') || err.message.includes('connected')) browser = null;
      await new Promise(r => setTimeout(r, 20000));
    }
  }
}

main().catch(err => console.error('💥 Error fatal:', err));
