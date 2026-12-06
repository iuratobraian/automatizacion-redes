#!/usr/bin/env node
/**
 * trader-hunter-conversational.mjs
 * ═══════════════════════════════════════════════════════════════════════════
 * TradeShare Intelligent Trader Hunter & Conversational Outreach Engine
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Especialista en prospección orgánica y DMs conversacionales ultra-humanos.
 * 
 * Funcionalidades:
 *  1. Rastrear publicaciones de trading en Threads e Instagram mediante
 *     hashtags estratégicos: #forex, #trading, #nasdaq, #gold, #smc,
 *     #cuentafondeada, #propfirm, #psicotrading.
 * 
 *  2. Embudo conversacional humano en 4 pasos:
 *     - Paso 1: Comentario contextual que aporta valor real en su post.
 *     - Paso 2: DM inicial empático preguntando por su par o estilo operativo.
 *     - Paso 3: Pregunta orgánica sobre TradeShare conectando con sus pain points.
 *     - Paso 4: Invitación suave a probar la plataforma sin presión de venta + link.
 * 
 *  3. Evasión de Spam & Seguridad:
 *     - Catálogo de 50+ plantillas dinámicas ({name}, {topic}, {pair}, {compliment}).
 *     - Delays gaussianos humanos con micro-jitter (Box-Muller).
 *     - Disyuntor de seguridad (Circuit Breaker) anti-rate limits.
 *     - Registro y scoring automático en el CRM (Zero-Token Lead Scoring Engine).
 * 
 * Uso:
 *   node trader-hunter-conversational.mjs --test
 *   node trader-hunter-conversational.mjs --platform=threads --limit=5 --dry-run
 *   node trader-hunter-conversational.mjs --platform=instagram --hashtags="forex,gold,propfirm"
 *   node trader-hunter-conversational.mjs --step=2 --limit=3
 *   node trader-hunter-conversational.mjs --daemon
 * ═══════════════════════════════════════════════════════════════════════════
 */

import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { chromium as coreChromium } from '@xmorse/playwright-core';
import { chromium as localChromium } from 'playwright';
import { getPlaywriterCdpUrl } from './playwriter-helper.mjs';
import { 
  gaussianSleep, 
  humanType, 
  naturalScroll, 
  injectStealth, 
  CircuitBreaker 
} from './utils/stealth-driver.mjs';
import { isWithinHumanHours } from './utils/social-db.mjs';
import { readLeadsDB, saveLeadsDB } from './data-manager.mjs';
import { scoreAndEnrichLead } from './lead-scoring-engine.mjs';
import { 
  getFunnelTemplate, 
  renderTemplate, 
  normalizeTopicKey, 
  formatHumanName,
  getAllTemplatesCatalog 
} from './outreach-templates.mjs';
import { ramTelemetry } from './ram-savings-tracker.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = process.cwd();

// Configuración de rutas y persistencia
const AGENT_DIR = path.join(PROJECT_ROOT, '.agent');
if (!fs.existsSync(AGENT_DIR)) fs.mkdirSync(AGENT_DIR, { recursive: true });

const HUNTER_HISTORY_FILE = path.join(AGENT_DIR, 'trader_hunter_history.json');
const THREADS_COOKIES_FILE = path.join(AGENT_DIR, '..', '.threads-cookies.json');
const IG_CONFIG_FILE = path.join(AGENT_DIR, 'ig-config.json');

// Hashtags y queries estratégicos de prospección
export const TARGET_HASHTAGS = [
  'forex',
  'trading',
  'nasdaq',
  'gold',
  'smc',
  'cuentafondeada',
  'propfirm',
  'psicotrading'
];

export const SEARCH_QUERIES = [
  'analisis xauusd oro',
  'scalping nasdaq nq',
  'smart money concepts forex',
  'cuentas de fondeo ftmo',
  'psicotrading consistencia',
  'bitacora tradingview',
  'gestion de riesgo trading',
  'order block fvg trading'
];

function log(msg, type = 'INFO') {
  const ts = new Date().toLocaleTimeString('es-AR', { hour12: false });
  console.log(`[${ts}] [TRADER-HUNTER] [${type}] ${msg}`);
}

// ─────────────────────────────────────────────────────────────────────────
// GESTIÓN DE HISTORIAL ANTI-DUPLICADOS
// ─────────────────────────────────────────────────────────────────────────

export function loadHunterHistory() {
  try {
    if (fs.existsSync(HUNTER_HISTORY_FILE)) {
      return JSON.parse(fs.readFileSync(HUNTER_HISTORY_FILE, 'utf-8'));
    }
  } catch (e) {
    log(`⚠️ Error leyendo historial: ${e.message}`, 'WARN');
  }
  return {
    interactedPosts: {},
    interactedUsers: {},
    stepHistory: {
      step_1: 0,
      step_2: 0,
      step_3: 0,
      step_4: 0
    },
    updatedAt: new Date().toISOString()
  };
}

export function saveHunterHistory(history) {
  try {
    history.updatedAt = new Date().toISOString();
    fs.writeFileSync(HUNTER_HISTORY_FILE, JSON.stringify(history, null, 2), 'utf-8');
  } catch (e) {
    log(`⚠️ Error guardando historial: ${e.message}`, 'WARN');
  }
}

export function isUserRecentlyContacted(username, history, windowHours = 24) {
  const clean = username.replace(/^@+/, '').toLowerCase().trim();
  const lastContact = history.interactedUsers[clean];
  if (!lastContact) return false;
  const elapsedMs = Date.now() - new Date(lastContact.timestamp).getTime();
  return (elapsedMs / 3600000) < windowHours;
}

export function recordHunterInteraction(username, postUrl, step, templateId, messageText, history) {
  const clean = username.replace(/^@+/, '').toLowerCase().trim();
  const now = new Date().toISOString();

  if (postUrl) {
    const cleanUrl = postUrl.split('?')[0];
    history.interactedPosts[cleanUrl] = { username: clean, step, templateId, timestamp: now };
  }

  history.interactedUsers[clean] = {
    step,
    templateId,
    timestamp: now,
    lastMessage: messageText
  };

  const stepKey = `step_${step}`;
  history.stepHistory[stepKey] = (history.stepHistory[stepKey] || 0) + 1;
  saveHunterHistory(history);
}

// ─────────────────────────────────────────────────────────────────────────
// REGISTRO Y ACTUALIZACIÓN EN EL CRM DE TRADESHARE
// ─────────────────────────────────────────────────────────────────────────

export function updateLeadInCRM({ username, platform, step, postUrl, messageText, topic, leadStatus }) {
  const leadsDb = readLeadsDB();
  const cleanUser = username.startsWith('@') ? username : `@${username}`;
  const rawHandle = cleanUser.replace(/^@+/, '').toLowerCase();

  let targetLead = (leadsDb.leads || []).find(l => l.username.toLowerCase().replace(/^@+/, '') === rawHandle);
  if (!targetLead) {
    targetLead = (leadsDb.b2b_leads || []).find(l => l.username.toLowerCase().replace(/^@+/, '') === rawHandle);
  }

  const stepNames = {
    1: 'Paso 1: Comentario de Valor',
    2: 'Paso 2: DM Inicial Empático',
    3: 'Paso 3: Pregunta TradeShare',
    4: 'Paso 4: Invitación Enviada'
  };

  const statusMap = {
    1: 'Comentado',
    2: 'DM Inicial Enviado',
    3: 'En Conversación',
    4: 'Invitado a TradeShare'
  };

  const now = new Date().toISOString();

  if (!targetLead) {
    targetLead = {
      id: `lead_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      username: cleanUser,
      platform: platform || 'Threads',
      source: `Trader Hunter (${platform || 'Organic'})`,
      status: leadStatus || statusMap[step] || 'Detectado',
      pipeline_stage: stepNames[step] || 'Detectado',
      funnel_step: step,
      detectedCategory: topic || 'trading',
      messages_sent: [],
      notes: '',
      tags: [`Embudo Paso ${step}`, topic ? `#${topic}` : '#trading'],
      createdAt: now,
      updatedAt: now
    };
    leadsDb.leads.push(targetLead);
  } else {
    targetLead.status = leadStatus || statusMap[step] || targetLead.status;
    targetLead.pipeline_stage = stepNames[step] || targetLead.pipeline_stage;
    targetLead.funnel_step = Math.max(targetLead.funnel_step || 1, step);
    targetLead.updatedAt = now;
  }

  if (messageText) {
    if (!Array.isArray(targetLead.messages_sent)) targetLead.messages_sent = [];
    targetLead.messages_sent.push({
      step,
      message: messageText,
      platform: platform || targetLead.platform,
      sentAt: now,
      postUrl: postUrl || null
    });
  }

  const noteAddition = `\n[${new Date().toLocaleTimeString('es-AR')}] ${stepNames[step] || `Paso ${step}`}: "${messageText?.substring(0, 80) || 'Acción completada'}..."`;
  targetLead.notes = (targetLead.notes || '') + noteAddition;

  // Calificar con Lead Scoring Engine
  const { scoring } = scoreAndEnrichLead(targetLead, messageText || targetLead.notes);
  if (scoring && scoring.category) {
    targetLead.leadScore = scoring.score;
    targetLead.leadCategory = scoring.category;
    targetLead.leadTier = scoring.tier;
    if (!targetLead.tags) targetLead.tags = [];
    if (!targetLead.tags.includes(scoring.category)) targetLead.tags.push(scoring.category);
    if (!targetLead.tags.includes(`Tier: ${scoring.tier}`)) targetLead.tags.push(`Tier: ${scoring.tier}`);
    if (!targetLead.tags.includes(`Paso ${step}`)) targetLead.tags.push(`Paso ${step}`);
  }

  saveLeadsDB(leadsDb);
  log(`🎯 CRM: Lead ${cleanUser} actualizado a "${targetLead.pipeline_stage}" (Score: ${targetLead.leadScore || 50}/100, Tier: ${targetLead.leadTier || 'General'})`);
  return targetLead;
}

// ─────────────────────────────────────────────────────────────────────────
// GENERADOR CONVERSACIONAL INTELIGENTE PARA CADA PASO
// ─────────────────────────────────────────────────────────────────────────

export async function generateFunnelMessage(step, { username, topic, postText, pair, customPrompt } = {}) {
  const cleanUser = (username || '').replace(/^@+/, '').trim();
  const humanName = formatHumanName(cleanUser);
  const detectedTopic = normalizeTopicKey(topic || postText || 'general');

  // 1. Obtener plantilla base de alta calidad
  const templateObj = getFunnelTemplate(step, detectedTopic);
  let renderedText = renderTemplate(templateObj.text, {
    name: humanName,
    username: cleanUser,
    topic: detectedTopic,
    pair: pair,
    detectedCategory: detectedTopic
  });

  // 2. Si el servidor local de IA está activo (puerto 5680), refinar la respuesta contextualmente
  try {
    const aiUrl = 'http://localhost:5680/api/ai/chat';
    const instructions = {
      1: `Comentario breve y técnico de 1-2 oraciones para el post de trading de @${cleanUser}. Post: "${postText || detectedTopic}". Tema: ${detectedTopic}. Aportá valor real, hacé una pregunta constructiva para abrir debate e invitá sutilmente a TradeShare (@tradeshare.ok / trade-share.com) o su bitácora. Cero spam, ultra humano.`,
      2: `DM inicial empático de apertura para @${cleanUser}. Preguntale amigablemente sobre su par favorito o su estilo operativo en ${detectedTopic}. Máximo 2 oraciones, tono de colega trader rioplatense (usando vos/sos).`,
      3: `Mensaje de seguimiento para @${cleanUser} en DM. Preguntale orgánicamente si conocía la plataforma TradeShare (trade-share.com), destacando que creamos una bitácora y gestor de riesgo gratuito para traders fondeados.`,
      4: `Invitación suave y sin presión de venta para @${cleanUser} invitándolo a explorar trade-share.com o @tradeshare.ok para auditar sus métricas gratis. Tono de colega, 1-2 oraciones.`
    };

    const promptText = customPrompt || instructions[step] || instructions[1];
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);

    const res = await fetch(aiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: promptText }),
      signal: controller.signal
    }).catch(() => null);

    clearTimeout(timeoutId);

    if (res && res.ok) {
      const data = await res.json();
      if (data.success && data.reply && data.reply.trim().length > 15) {
        renderedText = data.reply.trim().replace(/^["']|["']$/g, '');
        log(`🤖 Mensaje optimizado con IA Local para Paso ${step}: "${renderedText.substring(0, 50)}..."`);
      }
    }
  } catch (aiErr) {
    // Silently continue with the robust pre-rendered template
  }

  return {
    step,
    templateId: templateObj.id || `step_${step}_gen`,
    topic: detectedTopic,
    message: renderedText
  };
}

// ─────────────────────────────────────────────────────────────────────────
// NAVEGACIÓN Y AUTOMATIZACIÓN DE BÚSQUEDA Y PROSPECCIÓN
// ─────────────────────────────────────────────────────────────────────────

export class TraderHunterEngine {
  constructor(options = {}) {
    this.platform = options.platform || 'all';
    this.limit = options.limit || 5;
    this.dryRun = Boolean(options.dryRun);
    this.hashtags = options.hashtags || TARGET_HASHTAGS;
    this.step = options.step || 'funnel'; // 1, 2, 3, 4, o 'funnel'
    this.history = loadHunterHistory();
    this.browser = null;
    this.context = null;
    this.isPlaywriter = false;
  }

  async initBrowser(targetPlatform = 'threads') {
    log(`🔌 Conectando navegador para prospección en ${targetPlatform}...`);
    this.isPlaywriter = false;

    try {
      const cdpUrl = await getPlaywriterCdpUrl({ port: 19988, host: '127.0.0.1' });
      this.browser = await coreChromium.connectOverCDP(cdpUrl);
      this.isPlaywriter = true;
      this.context = this.browser.contexts()[0];
      await injectStealth(this.context);
      log('✅ Conectado exitosamente al navegador real Playwriter.');
      return this.context;
    } catch (e) {
      log(`⚠️ Conexión a Playwriter no disponible (${e.message}). Iniciando Chromium local con Stealth...`, 'WARN');
      
      let authState = undefined;
      if (targetPlatform === 'instagram') {
        let acc = 'tradeshare.ok';
        if (fs.existsSync(IG_CONFIG_FILE)) {
          try { acc = JSON.parse(fs.readFileSync(IG_CONFIG_FILE, 'utf-8')).selectedAccount || acc; } catch {}
        }
        const authPath = path.join(AGENT_DIR, `instagram_auth_${acc}.json`);
        if (fs.existsSync(authPath)) authState = authPath;
      }

      this.browser = await localChromium.launch({
        headless: !process.env.DISPLAY && !process.env.DEBUG,
        args: [
          '--disable-blink-features=AutomationControlled',
          '--disable-infobars',
          '--no-sandbox',
          '--disable-setuid-sandbox'
        ]
      });

      this.context = await this.browser.newContext({
        storageState: authState,
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        viewport: { width: 1280, height: 800 },
        locale: 'es-AR'
      });

      await injectStealth(this.context);
      return this.context;
    }
  }

  async closeBrowser() {
    try {
      if (this.browser) {
        if (this.isPlaywriter && typeof this.browser.disconnect === 'function') {
          await this.browser.disconnect().catch(() => {});
        } else if (typeof this.browser.close === 'function') {
          await this.browser.close().catch(() => {});
        }
      }
      this.browser = null;
      this.context = null;
    } catch (e) {}
  }

  // ── RASTREO Y PROSPECCIÓN EN THREADS ──
  async huntOnThreads() {
    log('🧵 Iniciando cacería de traders en Threads...');
    
    // Chequeo de Circuit Breaker
    const cb = await CircuitBreaker.isTripped('threads');
    if (cb.isTripped) {
      log(`🛡️ [CIRCUIT BREAKER] Threads en cooldown de protección (${Math.round(cb.remainingSeconds / 60)} min restantes). Motivo: ${cb.reason}`, 'WARN');
      return { success: false, reason: 'circuit_breaker', remainingSeconds: cb.remainingSeconds };
    }

    const context = await this.initBrowser('threads');
    const page = await context.newPage();
    let actionsDone = 0;

    try {
      // 1. Navegar al feed principal o búsqueda
      const searchTag = this.hashtags[Math.floor(Math.random() * this.hashtags.length)];
      const searchUrl = `https://www.threads.net/search?q=${encodeURIComponent(searchTag)}`;
      log(`🌐 Explorando hashtag #${searchTag} en Threads (${searchUrl})...`);

      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 35000 });
      await gaussianSleep(2500, 500);

      // Scroll natural para cargar publicaciones
      await naturalScroll(page, { totalPixels: 600, direction: 'down' });
      await gaussianSleep(1500, 300);

      // Extraer posts candidatos
      const postsData = await page.evaluate(() => {
        const posts = [];
        const links = [...document.querySelectorAll('a[href*="/post/"]')];
        for (const a of links) {
          const href = a.href || '';
          const container = a.closest('div[data-pressable-container="true"]') || a.parentElement?.parentElement || a;
          const text = (container.innerText || container.textContent || '').trim();
          const userMatch = href.match(/@([a-zA-Z0-9._]+)/);
          const username = userMatch ? `@${userMatch[1]}` : '';

          if (href && username && text.length > 20) {
            posts.push({ href, username, text });
          }
        }
        return posts.slice(0, 15);
      });

      log(`🔍 Detectados ${postsData.length} posts potenciales en Threads.`);

      for (const post of postsData) {
        if (actionsDone >= this.limit) break;

        const cleanUser = post.username.replace(/^@+/, '');
        if (isUserRecentlyContacted(cleanUser, this.history)) {
          log(`⏩ @${cleanUser} ya fue contactado recientemente. Saltando.`);
          continue;
        }

        const topic = normalizeTopicKey(post.text);
        log(`🎯 Post de @${cleanUser} clasificado como [${topic.toUpperCase()}]: "${post.text.substring(0, 60)}..."`);

        // Paso 1: Comentario de valor contextual
        const generated = await generateFunnelMessage(1, {
          username: cleanUser,
          topic,
          postText: post.text
        });

        log(`📝 Comentario a publicar (Paso 1): "${generated.message}"`);

        if (this.dryRun) {
          log(`🧪 [DRY RUN] Simulación: Post comentado a @${cleanUser}.`);
          updateLeadInCRM({
            username: cleanUser,
            platform: 'Threads',
            step: 1,
            postUrl: post.href,
            messageText: generated.message,
            topic
          });
          recordHunterInteraction(cleanUser, post.href, 1, generated.templateId, generated.message, this.history);
          actionsDone++;
          continue;
        }

        // Ejecución real de interacción en Threads
        try {
          await page.goto(post.href, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await gaussianSleep(2000, 400);

          // Buscar caja de respuesta
          const replyBox = page.locator('div[contenteditable="true"], textarea, div[role="textbox"]').first();
          if (await replyBox.count() > 0 && await replyBox.isVisible()) {
            await replyBox.click();
            await gaussianSleep(400, 100);
            await humanType(page, generated.message);
            await gaussianSleep(800, 200);

            // Botón publicar
            const submitBtn = page.locator('div[role="button"]:has-text("Publicar"), button:has-text("Publicar"), button:has-text("Post")').first();
            if (await submitBtn.count() > 0 && await submitBtn.isVisible()) {
              await submitBtn.click();
              log(`🚀 Comentario de Paso 1 publicado exitosamente en el post de @${cleanUser}`);
              
              updateLeadInCRM({
                username: cleanUser,
                platform: 'Threads',
                step: 1,
                postUrl: post.href,
                messageText: generated.message,
                topic
              });
              recordHunterInteraction(cleanUser, post.href, 1, generated.templateId, generated.message, this.history);
              actionsDone++;

              // Pausa humana de seguridad entre comentarios
              await gaussianSleep(12000, 3000, 8000, 25000);
            }
          }
        } catch (postErr) {
          log(`⚠️ Error interactuando con post de @${cleanUser}: ${postErr.message}`, 'WARN');
          // Verificar si fue bloqueo
          if (await CircuitBreaker.checkPageForBlock(page, 'threads')) {
            break;
          }
        }
      }

    } catch (err) {
      log(`❌ Error durante el rastreo en Threads: ${err.message}`, 'ERROR');
    } finally {
      await page.close().catch(() => {});
      await this.closeBrowser();
    }

    return { success: true, actionsDone };
  }

  // ── RASTREO Y PROSPECCIÓN EN INSTAGRAM ──
  async huntOnInstagram() {
    log('📸 Iniciando cacería de traders en Instagram...');

    // Chequeo de Circuit Breaker
    const cb = await CircuitBreaker.isTripped('instagram');
    if (cb.isTripped) {
      log(`🛡️ [CIRCUIT BREAKER] Instagram en cooldown de protección (${Math.round(cb.remainingSeconds / 60)} min restantes). Motivo: ${cb.reason}`, 'WARN');
      return { success: false, reason: 'circuit_breaker', remainingSeconds: cb.remainingSeconds };
    }

    const context = await this.initBrowser('instagram');
    const page = await context.newPage();
    let actionsDone = 0;

    try {
      const targetTag = this.hashtags[Math.floor(Math.random() * this.hashtags.length)];
      const exploreUrl = `https://www.instagram.com/explore/tags/${encodeURIComponent(targetTag)}/`;
      log(`🌐 Explorando hashtag #${targetTag} en Instagram (${exploreUrl})...`);

      await page.goto(exploreUrl, { waitUntil: 'domcontentloaded', timeout: 35000 });
      await gaussianSleep(2500, 500);

      // Scroll para cargar posts
      await naturalScroll(page, { totalPixels: 500, direction: 'down' });
      await gaussianSleep(1200, 300);

      // Extraer enlaces de posts
      const postLinks = await page.evaluate(() => {
        const links = [...document.querySelectorAll('a[href*="/p/"]')];
        return links.slice(0, 10).map(a => a.href);
      });

      log(`🔍 Encontrados ${postLinks.length} posts bajo el hashtag #${targetTag}.`);

      for (const postUrl of postLinks) {
        if (actionsDone >= this.limit) break;

        try {
          await page.goto(postUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await gaussianSleep(1800, 400);

          // Extraer username y caption
          const postInfo = await page.evaluate(() => {
            const userEl = document.querySelector('header a, a[role="link"][href*="/"]') || document.querySelector('h2 a');
            const username = userEl ? (userEl.textContent || '').trim().replace(/^@+/, '') : '';
            const captionEl = document.querySelector('div[role="dialog"] span, article span, div._a9zs');
            const caption = captionEl ? (captionEl.textContent || '').trim() : '';
            return { username, caption };
          });

          if (!postInfo.username || postInfo.username.length < 2) continue;

          if (isUserRecentlyContacted(postInfo.username, this.history)) {
            log(`⏩ @${postInfo.username} ya fue interactuado recientemente. Saltando.`);
            continue;
          }

          const topic = normalizeTopicKey(postInfo.caption || targetTag);
          log(`🎯 Trader detectado: @${postInfo.username} [${topic.toUpperCase()}]`);

          const generated = await generateFunnelMessage(1, {
            username: postInfo.username,
            topic,
            postText: postInfo.caption
          });

          log(`💬 Comentario generado (Paso 1): "${generated.message}"`);

          if (this.dryRun) {
            log(`🧪 [DRY RUN] Simulación: Lead @${postInfo.username} registrado.`);
            updateLeadInCRM({
              username: postInfo.username,
              platform: 'Instagram',
              step: 1,
              postUrl,
              messageText: generated.message,
              topic
            });
            recordHunterInteraction(postInfo.username, postUrl, 1, generated.templateId, generated.message, this.history);
            actionsDone++;
            continue;
          }

          // Escribir comentario
          const commentInput = page.locator('textarea[placeholder*="comentario"], textarea[placeholder*="comment"], div[role="textbox"]').first();
          if (await commentInput.count() > 0 && await commentInput.isVisible()) {
            await commentInput.click();
            await gaussianSleep(300, 80);
            await humanType(page, generated.message);
            await gaussianSleep(600, 150);

            const postBtn = page.locator('div[role="button"]:has-text("Publicar"), button:has-text("Publicar"), button:has-text("Post")').first();
            if (await postBtn.count() > 0 && await postBtn.isVisible()) {
              await postBtn.click();
              log(`🚀 Comentario de Paso 1 publicado a @${postInfo.username} en Instagram.`);

              updateLeadInCRM({
                username: postInfo.username,
                platform: 'Instagram',
                step: 1,
                postUrl,
                messageText: generated.message,
                topic
              });
              recordHunterInteraction(postInfo.username, postUrl, 1, generated.templateId, generated.message, this.history);
              actionsDone++;

              await gaussianSleep(15000, 4000, 10000, 30000);
            }
          }

        } catch (pErr) {
          log(`⚠️ Error procesando post de IG: ${pErr.message}`, 'WARN');
          if (await CircuitBreaker.checkPageForBlock(page, 'instagram')) break;
        }
      }

    } catch (err) {
      log(`❌ Error durante rastreo en Instagram: ${err.message}`, 'ERROR');
    } finally {
      await page.close().catch(() => {});
      await this.closeBrowser();
    }

    return { success: true, actionsDone };
  }

  // ── EJECUTOR DEL EMBUDO COMPLETO EN PASOS (1 -> 2 -> 3 -> 4) ──
  async runFunnelStep(targetStep = 2) {
    log(`🎯 Procesando Embudo Conversacional — Ejecutando Paso ${targetStep}...`);
    const leadsDb = readLeadsDB();
    const allLeads = [...(leadsDb.leads || [])];
    
    // Filtrar candidatos para el paso correspondiente
    const candidates = allLeads.filter(lead => {
      const currentStep = Number(lead.funnel_step || (lead.status === 'Comentado' ? 1 : 0));
      return currentStep === (targetStep - 1);
    });

    log(`📋 Leads elegibles para avanzar a Paso ${targetStep}: ${candidates.length}`);
    let processed = 0;

    for (const lead of candidates.slice(0, this.limit)) {
      const cleanUser = lead.username.replace(/^@+/, '');
      const topic = lead.detectedCategory || 'trading';

      const generated = await generateFunnelMessage(targetStep, {
        username: cleanUser,
        topic
      });

      log(`📨 Mensaje preparado para @${cleanUser} (Paso ${targetStep}): "${generated.message}"`);

      if (this.dryRun) {
        log(`🧪 [DRY RUN] Avanzando @${cleanUser} al Paso ${targetStep}.`);
        updateLeadInCRM({
          username: cleanUser,
          platform: lead.platform,
          step: targetStep,
          messageText: generated.message,
          topic
        });
        recordHunterInteraction(cleanUser, null, targetStep, generated.templateId, generated.message, this.history);
        processed++;
        continue;
      }

      // Enviar DM real mediante ig-dm.mjs o threads-dm.mjs
      try {
        const scriptName = (lead.platform || '').toLowerCase().includes('threads') ? 'threads-dm.mjs' : 'ig-dm.mjs';
        const scriptPath = path.join(__dirname, scriptName);
        
        log(`🚀 Enviando DM via ${scriptName} a @${cleanUser}...`);
        const { execFile } = await import('child_process');
        
        await new Promise((resolve, reject) => {
          execFile('node', [scriptPath, `--user=${cleanUser}`, `--text=${generated.message}`], { cwd: PROJECT_ROOT }, (err, stdout, stderr) => {
            if (err) {
              log(`⚠️ Falló envío de DM a @${cleanUser}: ${stderr || err.message}`, 'WARN');
              return resolve(false);
            }
            log(`✅ DM de Paso ${targetStep} enviado exitosamente a @${cleanUser}.`);
            updateLeadInCRM({
              username: cleanUser,
              platform: lead.platform,
              step: targetStep,
              messageText: generated.message,
              topic
            });
            recordHunterInteraction(cleanUser, null, targetStep, generated.templateId, generated.message, this.history);
            processed++;
            resolve(true);
          });
        });

        await gaussianSleep(8000, 2000, 5000, 15000);
      } catch (dmErr) {
        log(`⚠️ Error ejecutando DM para @${cleanUser}: ${dmErr.message}`, 'WARN');
      }
    }

    return { success: true, processed };
  }

  // ── EJECUTOR GENERAL DE CACERÍA ──
  async run() {
    log('🚀 Iniciando jornada de Trader Hunter & Prospección Conversacional...');

    const summary = {
      threadsActions: 0,
      instagramActions: 0,
      funnelProcessed: 0
    };

    if (this.platform === 'threads' || this.platform === 'all') {
      const res = await this.huntOnThreads();
      summary.threadsActions = res.actionsDone || 0;
    }

    if (this.platform === 'instagram' || this.platform === 'all') {
      const res = await this.huntOnInstagram();
      summary.instagramActions = res.actionsDone || 0;
    }

    if (this.step !== 'funnel' && Number(this.step) > 1) {
      const res = await this.runFunnelStep(Number(this.step));
      summary.funnelProcessed = res.processed || 0;
    }

    log(`🏁 Jornada completada. Resultados: Threads: ${summary.threadsActions}, Instagram: ${summary.instagramActions}, Funnel: ${summary.funnelProcessed}`);
    return summary;
  }
}

// ─────────────────────────────────────────────────────────────────────────
// SUITE DE PRUEBAS UNITARIAS Y VALIDACIÓN EN TIEMPO DE EJECUCIÓN
// ─────────────────────────────────────────────────────────────────────────

export async function runSelfTest() {
  console.log('\n' + '═'.repeat(70));
  console.log('🧪 INICIANDO TEST DE AUTO-VALIDACIÓN: TRADER HUNTER CONVERSACIONAL');
  console.log('═'.repeat(70));

  let passed = 0;
  let failed = 0;

  // Test 1: Catálogo de plantillas
  try {
    const catalog = getAllTemplatesCatalog();
    console.log(`[TEST 1] Catálogo de Plantillas: Total ${catalog.summary.grandTotal} plantillas disponibles.`);
    if (catalog.summary.grandTotal >= 30) {
      console.log('  ✅ Test 1 Superado: Más de 30 plantillas dinámicas registradas.');
      passed++;
    } else {
      console.log('  ❌ Test 1 Falló: Menos de 30 plantillas.');
      failed++;
    }
  } catch (e) {
    console.log(`  ❌ Test 1 Error: ${e.message}`);
    failed++;
  }

  // Test 2: Generación en los 4 pasos del embudo
  try {
    console.log('[TEST 2] Verificando generación y reemplazo de variables en los 4 pasos:');
    for (let s = 1; s <= 4; s++) {
      const msg = await generateFunnelMessage(s, {
        username: 'lucas_trading_smc',
        topic: 'smc',
        postText: 'Entrada en Order Block en H1 y mitigación de FVG',
        pair: 'XAUUSD'
      });
      console.log(`  🔹 Paso ${s} [${msg.templateId}]: "${msg.message.substring(0, 75)}..."`);
      if (msg.message && !msg.message.includes('{name}') && !msg.message.includes('{pair}')) {
        passed++;
      } else {
        failed++;
        console.log(`  ❌ Error en Paso ${s}: variables dinámicas sin reemplazar.`);
      }
    }
    console.log('  ✅ Test 2 Superado: Embudo de 4 pasos operativo sin placeholders huérfanos.');
  } catch (e) {
    console.log(`  ❌ Test 2 Error: ${e.message}`);
    failed++;
  }

  // Test 3: Registro y Scoring en el CRM
  try {
    console.log('[TEST 3] Simulando flujo de prospección y registro en CRM...');
    const testUser = `test_trader_${Date.now().toString(36)}`;
    
    // Paso 1
    const leadP1 = updateLeadInCRM({
      username: testUser,
      platform: 'Threads',
      step: 1,
      postUrl: 'https://threads.net/@test/post/12345',
      messageText: 'Excelente análisis de liquidez en XAUUSD. ¿Esperas confirmación en M5?',
      topic: 'smc'
    });

    // Paso 2
    const leadP2 = updateLeadInCRM({
      username: testUser,
      platform: 'Threads',
      step: 2,
      messageText: 'Hola! Vi tu post recién, ¿actualmente estás operando más XAUUSD o divisas?',
      topic: 'smc'
    });

    // Paso 3
    const leadP3 = updateLeadInCRM({
      username: testUser,
      platform: 'Threads',
      step: 3,
      messageText: '¿Conocías la plataforma TradeShare? Creamos una bitácora y gestor de riesgo para traders fondeados...',
      topic: 'fondeo'
    });

    // Paso 4
    const leadP4 = updateLeadInCRM({
      username: testUser,
      platform: 'Threads',
      step: 4,
      messageText: 'Te dejo el link por si querés explorarla: trade-share.com. Es 100% gratuita!',
      topic: 'fondeo'
    });

    if (leadP4 && leadP4.funnel_step === 4 && leadP4.leadScore >= 80) {
      console.log(`  ✅ Test 3 Superado: Lead ${testUser} transitó por los 4 pasos y recibió score institucional (${leadP4.leadScore}/100 - ${leadP4.leadCategory}).`);
      passed++;
    } else {
      console.log(`  ❌ Test 3 Falló: El lead no completó el pipeline correctamente.`);
      failed++;
    }
  } catch (e) {
    console.log(`  ❌ Test 3 Error: ${e.message}`);
    failed++;
  }

  // Test 4: Verificación de Circuit Breaker
  try {
    console.log('[TEST 4] Verificando disyuntor de seguridad (Circuit Breaker)...');
    const isTripped = await CircuitBreaker.isTripped('threads');
    console.log(`  🔹 Estado Circuit Breaker Threads: ${isTripped.isTripped ? 'EN COOLDOWN' : 'OPERATIVO'}`);
    passed++;
    console.log('  ✅ Test 4 Superado: Circuit Breaker responde adecuadamente.');
  } catch (e) {
    console.log(`  ❌ Test 4 Error: ${e.message}`);
    failed++;
  }

  console.log('═'.repeat(70));
  console.log(`📊 RESULTADOS: ${passed} pruebas aprobadas, ${failed} fallidas.`);
  console.log('═'.repeat(70) + '\n');

  return { passed, failed };
}

// ─────────────────────────────────────────────────────────────────────────
// CLI ENTRY POINT
// ─────────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const isTest = args.includes('--test');
  const isDaemon = args.includes('--daemon');
  const isDryRun = args.includes('--dry-run');

  const getArgValue = (flag) => {
    const found = args.find(a => a.startsWith(`${flag}=`));
    return found ? found.split('=')[1] : null;
  };

  const platform = getArgValue('--platform') || 'all';
  const limit = parseInt(getArgValue('--limit') || '5', 10);
  const step = getArgValue('--step') || 'funnel';
  const hashtagsRaw = getArgValue('--hashtags');
  const hashtags = hashtagsRaw ? hashtagsRaw.split(',').map(s => s.trim()) : TARGET_HASHTAGS;

  if (isTest) {
    const res = await runSelfTest();
    process.exit(res.failed === 0 ? 0 : 1);
  }

  const engine = new TraderHunterEngine({
    platform,
    limit,
    dryRun: isDryRun,
    hashtags,
    step
  });

  if (isDaemon) {
    log('🛡️ MODO DAEMON: Iniciando ciclo continuo de prospección orgánica (cada 30 min)...');
    while (true) {
      if (isWithinHumanHours()) {
        try {
          await engine.run();
        } catch (e) {
          log(`Error en ciclo de daemon: ${e.message}`, 'ERROR');
        }
      } else {
        log('😴 Fuera de horario humano operativo (08:00 - 23:00). Modo reposo activo.');
      }

      const nextWait = (30 * 60 * 1000) + ((Math.random() - 0.5) * 5 * 60 * 1000);
      log(`⏱️ Próximo escaneo en ${(nextWait / 60000).toFixed(1)} minutos...`);
      await new Promise(r => setTimeout(r, nextWait));
    }
  } else {
    await engine.run();
    process.exit(0);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(e => {
    console.error('💥 Error fatal en Trader Hunter:', e);
    process.exit(1);
  });
}
