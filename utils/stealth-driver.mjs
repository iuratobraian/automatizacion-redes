/**
 * Stealth & Anti-Detection Driver for Playwright Node.js / Playwriter Daemons
 * ==========================================================================
 * Provides:
 * - Gaussian / normal-distributed randomized delays with micro-jitter.
 * - Human-like typing with cognitive bursts and punctuation pacing.
 * - Natural smooth scrolling with cubic bezier acceleration/deceleration.
 * - Playwright fingerprint evasion (webdriver masking, plugin/language/chrome mocks).
 * - Intelligent Circuit Breaker for rate limits, 429s, action blocks, and captcha checkpoints.
 */

import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PARENT_PROJECT_ROOT = path.resolve(PROJECT_ROOT, '..');

const CIRCUIT_BREAKER_PATHS = [
  path.join(PROJECT_ROOT, '.agent', 'circuit_breaker.json'),
  path.join(PARENT_PROJECT_ROOT, '.agent', 'circuit_breaker.json')
];

// ─────────────────────────────────────────────────────────────
// 1. DELAYS GAUSSIANOS Y JITTER NATURAL
// ─────────────────────────────────────────────────────────────

/**
 * Genera un número aleatorio con distribución normal (Gaussiana) usando Box-Muller.
 */
export function gaussianRandom(mean, stdDev) {
  let u = 0, v = 0;
  while (u === 0) u = Math.random(); // Converting [0,1) to (0,1)
  while (v === 0) v = Math.random();
  const num = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  return num * stdDev + mean;
}

/**
 * Genera un delay en milisegundos con distribución normal, jitter y límites de seguridad.
 */
export function gaussianDelay(meanMs, stdDevMs = null, minMs = null, maxMs = null) {
  const std = stdDevMs !== null ? stdDevMs : meanMs * 0.25;
  const min = minMs !== null ? minMs : Math.max(10, meanMs * 0.35);
  const max = maxMs !== null ? maxMs : meanMs * 2.2;

  let val = gaussianRandom(meanMs, std);
  // Micro-jitter aditivo (+/- 5%)
  const jitter = (Math.random() - 0.5) * 0.1 * meanMs;
  val += jitter;

  return Math.max(min, Math.min(val, max));
}

/**
 * Pausa la ejecución asíncrona por un tiempo gaussiano en milisegundos.
 */
export async function gaussianSleep(meanMs, stdDevMs = null, minMs = null, maxMs = null) {
  const ms = gaussianDelay(meanMs, stdDevMs, minMs, maxMs);
  await new Promise(r => setTimeout(r, ms));
  return ms;
}

export const HUMAN_PROFILES = {
  keystroke: { mean: 75, std: 22, min: 30, max: 150 },
  keystroke_punct: { mean: 320, std: 85, min: 140, max: 600 },
  keystroke_space: { mean: 110, std: 35, min: 50, max: 220 },
  hesitation: { mean: 550, std: 180, min: 250, max: 1100 },
  pre_click: { mean: 420, std: 130, min: 180, max: 850 },
  post_click: { mean: 1300, std: 350, min: 600, max: 2500 },
  scroll_step: { mean: 32, std: 9, min: 15, max: 65 },
  think: { mean: 2600, std: 700, min: 1200, max: 5000 },
  page_read: { mean: 3500, std: 900, min: 1800, max: 7000 },
  cycle_rest: { mean: 180000, std: 35000, min: 120000, max: 300000 }
};

export async function humanSleep(profile = 'think') {
  const p = HUMAN_PROFILES[profile] || HUMAN_PROFILES.think;
  return gaussianSleep(p.mean, p.std, p.min, p.max);
}

// ─────────────────────────────────────────────────────────────
// 2. TIPEO HUMANO Y SCROLL NATURAL CON ACELERACIÓN / DESACELERACIÓN
// ─────────────────────────────────────────────────────────────

/**
 * Simula tipeo humano con intervalos gaussianos, ráfagas cognitivas y pausas tras puntuación.
 */
export async function humanType(page, text, { burstMode = true } = {}) {
  if (!text) return;

  let burstRemaining = burstMode ? Math.floor(Math.random() * 4) + 2 : 999;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    await page.keyboard.type(char);

    if (['.', '!', '?', ';'].includes(char)) {
      await gaussianSleep(350, 90, 180, 650);
      burstRemaining = Math.floor(Math.random() * 4) + 2;
    } else if ([',', ':', '-'].includes(char)) {
      await gaussianSleep(220, 60, 120, 450);
      burstRemaining = Math.floor(Math.random() * 3) + 2;
    } else if (char === ' ') {
      await gaussianSleep(120, 35, 60, 240);
      burstRemaining--;
    } else {
      await gaussianSleep(65, 20, 25, 140);
      burstRemaining--;
    }

    // Pausa de ráfaga
    if (burstMode && burstRemaining <= 0) {
      if (Math.random() < 0.85) {
        await gaussianSleep(180, 50, 90, 380);
      }
      burstRemaining = Math.floor(Math.random() * 4) + 3;
    }

    // Micro-hesitación cognitiva aleatoria
    if (Math.random() < 0.025 && i < text.length - 1) {
      await gaussianSleep(480, 150, 220, 950);
    }
  }
}

/**
 * Scroll suave con aceleración y desaceleración (Cubic Ease-In-Out) y micro-pasos naturales.
 */
export async function naturalScroll(page, { totalPixels = null, steps = null, direction = 'down' } = {}) {
  const sign = direction === 'down' ? 1 : -1;
  const pixels = (totalPixels !== null ? Math.abs(totalPixels) : Math.floor(Math.random() * 300) + 350) * sign;
  const numSteps = steps !== null ? steps : Math.max(10, Math.min(28, Math.floor(Math.abs(pixels) / 25)));

  const cubicEaseInOut = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  let previousY = 0;
  for (let s = 1; s <= numSteps; s++) {
    const t = s / numSteps;
    const easedT = cubicEaseInOut(t);
    const currentY = pixels * easedT;
    const delta = currentY - previousY;
    previousY = currentY;

    // Micro-jitter en el desplazamiento
    const jitteredDelta = Math.round(delta * (1.0 + (Math.random() - 0.5) * 0.12));

    try {
      await page.mouse.wheel(0, jitteredDelta);
    } catch {
      try {
        await page.evaluate((d) => window.scrollBy(0, d), jitteredDelta);
      } catch {}
    }

    await gaussianSleep(30, 8, 15, 60);
  }

  // 8% probabilidad de micro-reajuste visual hacia atrás
  if (Math.random() < 0.08) {
    const rebound = Math.round((Math.floor(Math.random() * 35) + 25) * -sign);
    try {
      await page.mouse.wheel(0, rebound);
      await gaussianSleep(120, 30, 60, 250);
    } catch {}
  }
}

// ─────────────────────────────────────────────────────────────
// 3. EVASIÓN DE DETECCIÓN DE PLAYWRIGHT (STEALTH SCRIPT)
// ─────────────────────────────────────────────────────────────

export const STEALTH_EVASION_JS = `
(() => {
    // 1. Ocultar navigator.webdriver
    try {
        Object.defineProperty(navigator, 'webdriver', {
            get: () => undefined,
            configurable: true
        });
        delete Object.getPrototypeOf(navigator).webdriver;
    } catch (e) {}

    // 2. Mock de plugins y mimeTypes realistas
    try {
        if (!navigator.plugins || navigator.plugins.length === 0) {
            const fakePlugins = [
                { name: 'PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
                { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
                { name: 'Chromium PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
                { name: 'Microsoft Edge PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
                { name: 'WebKit built-in PDF', filename: 'internal-pdf-viewer', description: 'Portable Document Format' }
            ];
            
            const pluginArray = Object.create(PluginArray.prototype);
            fakePlugins.forEach((p, idx) => {
                const plugin = Object.create(Plugin.prototype);
                Object.defineProperties(plugin, {
                    name: { value: p.name, enumerable: true },
                    filename: { value: p.filename, enumerable: true },
                    description: { value: p.description, enumerable: true },
                    length: { value: 0, enumerable: true }
                });
                pluginArray[idx] = plugin;
            });
            Object.defineProperty(pluginArray, 'length', { value: fakePlugins.length });
            pluginArray.item = (i) => pluginArray[i] || null;
            pluginArray.namedItem = (name) => {
                for (let i = 0; i < pluginArray.length; i++) {
                    if (pluginArray[i].name === name) return pluginArray[i];
                }
                return null;
            };

            Object.defineProperty(navigator, 'plugins', {
                get: () => pluginArray,
                enumerable: true,
                configurable: true
            });
        }
    } catch (e) {}

    // 3. Mock de idiomas consistentes
    try {
        const languages = ['es-AR', 'es', 'es-419', 'en-US', 'en'];
        Object.defineProperty(navigator, 'languages', {
            get: () => languages,
            enumerable: true,
            configurable: true
        });
        Object.defineProperty(navigator, 'language', {
            get: () => 'es-AR',
            enumerable: true,
            configurable: true
        });
    } catch (e) {}

    // 4. Mock de window.chrome
    try {
        if (!window.chrome) {
            window.chrome = {};
        }
        if (!window.chrome.runtime) {
            window.chrome.runtime = {
                connect: () => {},
                sendMessage: () => {},
                onMessage: { addListener: () => {} }
            };
        }
        if (!window.chrome.loadTimes) {
            window.chrome.loadTimes = () => ({
                requestTime: Date.now() / 1000 - 0.5,
                startLoadTime: Date.now() / 1000 - 0.4,
                commitLoadTime: Date.now() / 1000 - 0.3,
                finishDocumentLoadTime: Date.now() / 1000 - 0.1,
                firstPaintTime: Date.now() / 1000 - 0.05,
                finishLoadTime: Date.now() / 1000,
                wasFetchedViaSpdy: true,
                wasNpnNegotiated: true,
                npnNegotiatedProtocol: 'h2',
                wasAlternateProtocolAvailable: false,
                connectionInfo: 'h2'
            });
        }
        if (!window.chrome.csi) {
            window.chrome.csi = () => ({
                startE: Date.now() - 500,
                onloadT: Date.now(),
                pageT: 500,
                tran: 15
            });
        }
    } catch (e) {}

    // 5. Normalizar permissions.query
    try {
        const originalQuery = window.navigator.permissions?.query;
        if (originalQuery) {
            window.navigator.permissions.query = (parameters) => (
                parameters && parameters.name === 'notifications' ?
                    Promise.resolve({ state: Notification.permission === 'denied' ? 'denied' : 'prompt', onchange: null }) :
                    originalQuery(parameters)
            );
        }
    } catch (e) {}

    // 6. Normalizar hardwareConcurrency y deviceMemory
    try {
        if (!navigator.hardwareConcurrency || navigator.hardwareConcurrency < 4) {
            Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8, configurable: true });
        }
        if (!navigator.deviceMemory || navigator.deviceMemory < 4) {
            Object.defineProperty(navigator, 'deviceMemory', { get: () => 8, configurable: true });
        }
    } catch (e) {}

    // 7. Sanitizar popups y diálogos
    try {
        window.addEventListener('beforeunload', (e) => {
            e.stopImmediatePropagation();
        }, { capture: true });
        window.alert = () => {};
        window.confirm = () => true;
        window.prompt = () => null;
    } catch (e) {}
})();
`;

/**
 * Inyecta el script de evasión en una página o contexto de Playwright.
 */
export async function injectStealth(pageOrContext) {
  try {
    if (typeof pageOrContext.addInitScript === 'function') {
      await pageOrContext.addInitScript(STEALTH_EVASION_JS);
      return true;
    }
  } catch (e) {
    console.error('⚠️ [Stealth] Error inyectando stealth script:', e.message);
  }
  return false;
}

// ─────────────────────────────────────────────────────────────
// 4. CIRCUIT BREAKER (DISYUNTOR DE SEGURIDAD ANTI-BLOQUEO)
// ─────────────────────────────────────────────────────────────

export const RATE_LIMIT_PATTERNS = [
  /try again later/i,
  /int[eé]ntalo de nuevo m[aá]s tarde/i,
  /intenta de nuevo m[aá]s tarde/i,
  /action blocked/i,
  /acci[oó]n bloqueada/i,
  /we restrict certain activity/i,
  /restringimos ciertas actividades/i,
  /help us confirm that you own this account/i,
  /ay[uú]danos a confirmar que esta cuenta te pertenece/i,
  /ay[uú]danos a confirmar que tienes esta cuenta/i,
  /suspicious activity detected/i,
  /se detect[oó] actividad sospechosa/i,
  /we noticed unusual activity/i,
  /notamos actividad inusual/i,
  /challenge_required/i,
  /checkpoint_required/i,
  /\/challenge\//i,
  /rate limit/i,
  /l[ií]mite de velocidad alcanzado/i,
  /feedback_required/i,
  /your account has been temporarily blocked/i,
  /tu cuenta ha sido bloqueada temporalmente/i
];

export class CircuitBreaker {
  static BASE_COOLDOWNS = {
    1: 1800,   // 30 minutos
    2: 7200,   // 2 horas
    3: 21600,  // 6 horas
    4: 86400   // 24 horas
  };

  static async _getActiveFile() {
    for (const p of CIRCUIT_BREAKER_PATHS) {
      try {
        await fs.access(p);
        return p;
      } catch {}
    }
    const defaultP = CIRCUIT_BREAKER_PATHS[0];
    await fs.mkdir(path.dirname(defaultP), { recursive: true }).catch(() => {});
    return defaultP;
  }

  static async loadState() {
    const defaultState = {
      threads: {
        tripped: false,
        reason: null,
        tripped_at: null,
        cooldown_until: null,
        cooldown_seconds: 0,
        consecutive_blocks: 0
      },
      instagram: {
        tripped: false,
        reason: null,
        tripped_at: null,
        cooldown_until: null,
        cooldown_seconds: 0,
        consecutive_blocks: 0
      },
      global_metrics: {
        total_trips: 0,
        last_trip_timestamp: null
      }
    };

    try {
      const activeFile = await this._getActiveFile();
      const raw = await fs.readFile(activeFile, 'utf-8');
      const data = JSON.parse(raw);
      return {
        ...defaultState,
        ...data,
        threads: { ...defaultState.threads, ...(data.threads || {}) },
        instagram: { ...defaultState.instagram, ...(data.instagram || {}) }
      };
    } catch {
      return defaultState;
    }
  }

  static async saveState(state) {
    for (const p of CIRCUIT_BREAKER_PATHS) {
      try {
        await fs.mkdir(path.dirname(p), { recursive: true });
        await fs.writeFile(p, JSON.stringify(state, null, 2), 'utf-8');
      } catch {}
    }
  }

  /**
   * Retorna { isTripped: boolean, remainingSeconds: number, reason: string }
   */
  static async isTripped(platform = 'instagram') {
    const plat = platform.toLowerCase();
    const state = await this.loadState();
    const platData = state[plat] || {};

    if (!platData.tripped || !platData.cooldown_until) {
      return { isTripped: false, remainingSeconds: 0, reason: '' };
    }

    try {
      const until = new Date(platData.cooldown_until).getTime();
      const now = Date.now();
      const remaining = Math.floor((until - now) / 1000);

      if (remaining > 0) {
        return { isTripped: true, remainingSeconds: remaining, reason: platData.reason || 'Action blocked' };
      } else {
        // Cooldown completado
        console.log(`🛡️ [CircuitBreaker] Cooldown de '${platform}' finalizado exitosamente. Restableciendo estado a operativo.`);
        platData.tripped = false;
        platData.reason = null;
        platData.cooldown_until = null;
        await this.saveState(state);
        return { isTripped: false, remainingSeconds: 0, reason: '' };
      }
    } catch {
      return { isTripped: false, remainingSeconds: 0, reason: '' };
    }
  }

  /**
   * Dispara el disyuntor por detección de bloqueo o rate limit.
   */
  static async trip(platform = 'instagram', reason = 'Action blocked', customCooldownSeconds = null) {
    const plat = platform.toLowerCase();
    const state = await this.loadState();
    const platData = state[plat] || { consecutive_blocks: 0 };

    const strikes = (platData.consecutive_blocks || 0) + 1;
    platData.consecutive_blocks = strikes;

    const cooldown = customCooldownSeconds !== null
      ? customCooldownSeconds
      : (this.BASE_COOLDOWNS[strikes] || this.BASE_COOLDOWNS[4]);

    const now = new Date();
    const cooldownUntil = new Date(now.getTime() + cooldown * 1000);

    platData.tripped = true;
    platData.reason = reason;
    platData.tripped_at = now.toISOString();
    platData.cooldown_until = cooldownUntil.toISOString();
    platData.cooldown_seconds = cooldown;

    state[plat] = platData;
    state.global_metrics = state.global_metrics || { total_trips: 0 };
    state.global_metrics.total_trips = (state.global_metrics.total_trips || 0) + 1;
    state.global_metrics.last_trip_timestamp = now.toISOString();

    await this.saveState(state);

    const minutes = (cooldown / 60).toFixed(1);
    console.log('\n' + '🚨'.repeat(30));
    console.log(`🚨 [CIRCUIT BREAKER DISPARADO] Plataforma: ${plat.toUpperCase()}`);
    console.log(`🚨 Motivo de corte: ${reason}`);
    console.log(`🚨 Strikes consecutivos: ${strikes}`);
    console.log(`🚨 Cooldown activado: ${minutes} minutos (hasta ${cooldownUntil.toISOString()})`);
    console.log(`🚨 Suspendiendo acciones invasivas para proteger la cuenta.`);
    console.log('🚨'.repeat(30) + '\n');

    return platData;
  }

  static async recordSuccess(platform = 'instagram') {
    const plat = platform.toLowerCase();
    const state = await this.loadState();
    if (state[plat] && (state[plat].consecutive_blocks > 0 || state[plat].tripped)) {
      state[plat].consecutive_blocks = 0;
      state[plat].tripped = false;
      state[plat].reason = null;
      state[plat].cooldown_until = null;
      await this.saveState(state);
    }
  }

  static checkTextForBlocks(text) {
    if (!text) return { isBlocked: false, pattern: '' };
    for (const pattern of RATE_LIMIT_PATTERNS) {
      if (pattern.test(text)) {
        return { isBlocked: true, pattern: pattern.toString() };
      }
    }
    return { isBlocked: false, pattern: '' };
  }

  static async checkPageForBlocks(page, platform = 'instagram') {
    try {
      const url = page.url().toLowerCase();
      if (['/challenge/', 'checkpoint', 'two_factor'].some(k => url.includes(k))) {
        const reason = `URL de desafío de seguridad detectada: ${url}`;
        await this.trip(platform, reason);
        return { isBlocked: true, reason };
      }

      const pageContent = await page.evaluate(() => {
        const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"], .modal, [data-testid="toast"]');
        let modalText = '';
        dialogs.forEach(d => { modalText += ' ' + (d.innerText || ''); });
        const bodyText = document.body ? document.body.innerText : '';
        return {
          modal: modalText.slice(0, 1500),
          bodySnippet: bodyText.slice(0, 3000)
        };
      });

      const modalCheck = this.checkTextForBlocks(pageContent.modal);
      if (modalCheck.isBlocked) {
        const reason = `Modal de restricción detectado ('${modalCheck.pattern}')`;
        await this.trip(platform, reason);
        return { isBlocked: true, reason };
      }

      const bodyCheck = this.checkTextForBlocks(pageContent.bodySnippet);
      if (bodyCheck.isBlocked) {
        const reason = `Texto de restricción en página ('${bodyCheck.pattern}')`;
        await this.trip(platform, reason);
        return { isBlocked: true, reason };
      }
    } catch {}

    return { isBlocked: false, reason: '' };
  }

  static async checkResponseStatus(status, platform = 'instagram') {
    if (status === 429) {
      const reason = 'HTTP 429 Too Many Requests (Rate limit alcanzado)';
      await this.trip(platform, reason);
      return { isBlocked: true, reason };
    }
    return { isBlocked: false, reason: '' };
  }
}
