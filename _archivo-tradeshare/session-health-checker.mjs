/**
 * session-health-checker.mjs
 * ═══════════════════════════════════════════════════════════════════════
 * Social Growth OS - Session Security & Health Audit Engine
 * ═══════════════════════════════════════════════════════════════════════
 * 
 * Audita exhaustivamente los archivos de sesión en `.agent/`, verifica
 * timestamps de expiración de cookies, comprueba tokens esenciales (sessionid,
 * c_user, xs, SID, etc.), sincroniza automáticamente las cookies de Threads
 * para el bot de Python (.threads-cookies.json) y genera el informe integral
 * en `.agent/sessions_health_report.json`.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const AGENT_DIR = path.join(PROJECT_ROOT, '.agent');
const REPORT_FILE = path.join(AGENT_DIR, 'sessions_health_report.json');
const THREADS_COOKIES_TARGET = path.join(__dirname, '.threads-cookies.json');

// ─── Configuración de Sesiones Objetivo ──────────────────────────────────────────
export const TARGET_SESSIONS = [
  {
    id: 'instagram_tradeshare',
    name: 'Instagram TradeShare (Oficial)',
    platform: 'Instagram',
    file: 'instagram_auth_tradeshare.ok.json',
    category: 'Social Media',
    primaryToken: 'sessionid',
    criticalKeys: ['sessionid', 'ds_user_id', 'csrftoken', 'mid', 'ig_did'],
    expectedDomains: ['.instagram.com', '.threads.com', '.threads.net']
  },
  {
    id: 'instagram_braiurato',
    name: 'Instagram Braiurato (Outreach)',
    platform: 'Instagram',
    file: 'instagram_auth_braiurato.json',
    category: 'Social Media',
    primaryToken: 'sessionid',
    criticalKeys: ['sessionid', 'ds_user_id', 'csrftoken', 'mid', 'ig_did'],
    expectedDomains: ['.instagram.com', '.threads.com', '.threads.net']
  },
  {
    id: 'instagram_default',
    name: 'Instagram Fallback (Default)',
    platform: 'Instagram',
    file: 'instagram_auth.json',
    category: 'Social Media',
    primaryToken: 'sessionid',
    criticalKeys: ['sessionid', 'ds_user_id', 'csrftoken', 'c_user', 'xs', 'datr'],
    expectedDomains: ['.instagram.com', '.facebook.com']
  },
  {
    id: 'threads_braiurato',
    name: 'Threads Braiurato (Outreach Bot)',
    platform: 'Threads',
    file: 'threads_auth_braiurato.json',
    category: 'Social Media',
    primaryToken: 'sessionid',
    criticalKeys: ['sessionid', 'ds_user_id', 'csrftoken', 'mid', 'ig_did'],
    expectedDomains: ['.threads.net', '.threads.com', '.instagram.com']
  },
  {
    id: 'facebook_default',
    name: 'Facebook Publisher & Groups Bot',
    platform: 'Facebook',
    file: 'facebook_auth.json',
    category: 'Social Media',
    primaryToken: 'datr',
    criticalKeys: ['datr', 'sb', 'ps_l', 'ps_n', 'c_user', 'xs'],
    expectedDomains: ['.facebook.com']
  },
  {
    id: 'meta_ai',
    name: 'Meta AI Generator',
    platform: 'Meta AI',
    file: 'meta_auth.json',
    category: 'AI Engine',
    primaryToken: 'c_user',
    criticalKeys: ['c_user', 'xs', 'datr', 'sb', 'dbln'],
    expectedDomains: ['.meta.ai', '.facebook.com', '.accounts.meta.com']
  },
  {
    id: 'gemini_ai',
    name: 'Google Gemini AI Engine',
    platform: 'Gemini',
    file: 'gemini_auth.json',
    category: 'AI Engine',
    primaryToken: 'SID',
    criticalKeys: ['SID', '__Secure-1PSID', 'HSID', 'SSID', 'APISID', 'SAPISID'],
    expectedDomains: ['.google.com', 'gemini.google.com', 'accounts.google.com']
  },
  {
    id: 'chatgpt_ai',
    name: 'OpenAI ChatGPT Generator',
    platform: 'ChatGPT',
    file: 'chatgpt_auth.json',
    category: 'AI Engine',
    primaryToken: '__Secure-next-auth.session-token',
    criticalKeys: ['__Secure-next-auth.session-token', 'oai-did', 'cf_clearance'],
    expectedDomains: ['.chatgpt.com', 'chatgpt.com', '.openai.com']
  },
  {
    id: 'arena_ai',
    name: 'LMSYS Chatbot Arena AI',
    platform: 'Arena AI',
    file: 'arena_auth.json',
    category: 'AI Engine',
    primaryToken: 'arena-auth-prod-v1.0',
    criticalKeys: ['arena-auth-prod-v1.0', 'cf_clearance', 'SID', '__Secure-1PSID'],
    expectedDomains: ['arena.ai', '.arena.ai', '.google.com']
  },
  {
    id: 'manus_ai',
    name: 'Manus AI Automation Engine',
    platform: 'Manus AI',
    file: 'manus_auth.json',
    category: 'AI Engine',
    primaryToken: 'session_id',
    criticalKeys: ['session_id', 'c_user', 'xs', 'datr', '_iidt'],
    expectedDomains: ['.manus.im', 'manus.im', '.facebook.com', '.accounts.meta.com']
  }
];

// ─── Función de Auditoría de Cookie Individual ──────────────────────────────────
function auditCookie(c, nowSec) {
  let expSec = null;
  let daysRemaining = null;
  let status = 'ACTIVE';

  if (c.expires === undefined || c.expires === null || c.expires === -1 || c.expires === 0) {
    status = 'SESSION_VALID';
  } else {
    expSec = c.expires < 1e11 ? c.expires : Math.floor(c.expires / 1000);
    daysRemaining = (expSec - nowSec) / 86400;
    if (daysRemaining <= 0) {
      status = 'EXPIRED';
    } else if (daysRemaining <= 7) {
      status = 'EXPIRING_SOON';
    } else {
      status = 'ACTIVE';
    }
  }

  return {
    name: c.name,
    valuePreview: c.value ? (c.value.length > 20 ? c.value.substring(0, 17) + '...' : c.value) : '',
    domain: c.domain || '',
    path: c.path || '/',
    httpOnly: Boolean(c.httpOnly),
    secure: Boolean(c.secure),
    sameSite: c.sameSite || 'None',
    expires: expSec ? new Date(expSec * 1000).toISOString() : 'SESSION',
    expiresTimestamp: expSec,
    daysRemaining: daysRemaining !== null ? Number(daysRemaining.toFixed(1)) : 'SESSION',
    status
  };
}

// ─── Auditoría de Archivo de Sesión Individual ───────────────────────────────────
export function auditSingleSession(targetConfig, nowSec = Math.floor(Date.now() / 1000)) {
  const filePath = path.join(AGENT_DIR, targetConfig.file);

  if (!fs.existsSync(filePath)) {
    return {
      id: targetConfig.id,
      name: targetConfig.name,
      platform: targetConfig.platform,
      file: targetConfig.file,
      filePath,
      category: targetConfig.category,
      status: 'MISSING',
      error: 'Archivo de sesión no encontrado en .agent/',
      daysRemaining: 0,
      accountInfo: { id: null, username: null },
      stats: { total: 0, active: 0, expiringSoon: 0, expired: 0, session: 0 },
      criticalTokens: [],
      cookies: [],
      origins: []
    };
  }

  let stat;
  let rawContent;
  let data;

  try {
    stat = fs.statSync(filePath);
    rawContent = fs.readFileSync(filePath, 'utf8');
    data = JSON.parse(rawContent);
  } catch (err) {
    return {
      id: targetConfig.id,
      name: targetConfig.name,
      platform: targetConfig.platform,
      file: targetConfig.file,
      filePath,
      category: targetConfig.category,
      status: 'EXPIRED',
      error: `Error al parsear JSON: ${err.message}`,
      daysRemaining: 0,
      accountInfo: { id: null, username: null },
      stats: { total: 0, active: 0, expiringSoon: 0, expired: 0, session: 0 },
      criticalTokens: [],
      cookies: [],
      origins: []
    };
  }

  const rawCookies = Array.isArray(data) ? data : (data.cookies || []);
  const origins = data.origins || [];

  // Extraer información de cuenta
  let accountId = null;
  let accountUsername = null;

  const dsUserCookie = rawCookies.find(c => c.name === 'ds_user_id');
  const cUserCookie = rawCookies.find(c => c.name === 'c_user');
  if (dsUserCookie) accountId = dsUserCookie.value;
  else if (cUserCookie) accountId = cUserCookie.value;

  // Analizar cookies
  let activeCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let sessionCount = 0;

  const cookieAudits = rawCookies.map(c => {
    const audit = auditCookie(c, nowSec);
    if (audit.status === 'ACTIVE') activeCount++;
    else if (audit.status === 'EXPIRING_SOON') expiringSoonCount++;
    else if (audit.status === 'EXPIRED') expiredCount++;
    else if (audit.status === 'SESSION_VALID') sessionCount++;
    return audit;
  });

  // Analizar tokens críticos
  const criticalTokens = [];
  let primaryTokenDaysRemaining = null;
  let hasPrimaryExpired = false;
  let hasPrimaryExpiringSoon = false;
  let primaryFound = false;

  for (const key of targetConfig.criticalKeys) {
    const matchingCookies = cookieAudits.filter(c => c.name === key);
    const isPrimary = (key === targetConfig.primaryToken);

    if (matchingCookies.length === 0) {
      // Verificar si reside en LocalStorage de los orígenes
      let inLocalStorage = false;
      let matchedOrigin = null;
      for (const orig of origins) {
        if ((orig.localStorage || []).some(item => item.name === key || (item.name && item.name.includes(key)))) {
          inLocalStorage = true;
          matchedOrigin = orig.origin;
          break;
        }
      }

      if (inLocalStorage) {
        criticalTokens.push({
          key,
          isPrimary,
          location: 'localStorage',
          origin: matchedOrigin,
          status: 'ACTIVE',
          daysRemaining: 'LOCAL_STORAGE',
          expires: 'LOCAL_STORAGE'
        });
        if (isPrimary) {
          primaryFound = true;
          primaryTokenDaysRemaining = 999;
        }
      } else {
        criticalTokens.push({
          key,
          isPrimary,
          location: 'missing',
          status: 'MISSING',
          daysRemaining: 0,
          expires: 'NONE'
        });
        if (isPrimary) {
          hasPrimaryExpired = true;
        }
      }
    } else {
      // Priorizar la cookie con estado activo o mayor tiempo restante
      const activeMatch = matchingCookies.find(c => c.status === 'ACTIVE' || c.status === 'SESSION_VALID');
      const bestMatch = activeMatch || matchingCookies.find(c => c.status === 'EXPIRING_SOON') || matchingCookies[0];

      criticalTokens.push({
        key,
        isPrimary,
        location: 'cookie',
        domain: bestMatch.domain,
        status: bestMatch.status,
        daysRemaining: bestMatch.daysRemaining,
        expires: bestMatch.expires
      });

      if (isPrimary) {
        primaryFound = true;
        if (bestMatch.status === 'EXPIRED') {
          hasPrimaryExpired = true;
          primaryTokenDaysRemaining = typeof bestMatch.daysRemaining === 'number' ? bestMatch.daysRemaining : 0;
        } else if (bestMatch.status === 'EXPIRING_SOON') {
          hasPrimaryExpiringSoon = true;
          primaryTokenDaysRemaining = typeof bestMatch.daysRemaining === 'number' ? bestMatch.daysRemaining : 7;
        } else {
          primaryTokenDaysRemaining = typeof bestMatch.daysRemaining === 'number' ? bestMatch.daysRemaining : 365;
        }
      }
    }
  }

  // Si no se encontró el primaryToken explícito, calcular a partir del token con mayor relevancia
  if (!primaryFound) {
    const firstActiveCritical = criticalTokens.find(ct => ct.status === 'ACTIVE');
    if (firstActiveCritical && typeof firstActiveCritical.daysRemaining === 'number') {
      primaryTokenDaysRemaining = firstActiveCritical.daysRemaining;
    } else if (firstActiveCritical) {
      primaryTokenDaysRemaining = 365;
    } else {
      primaryTokenDaysRemaining = 0;
      hasPrimaryExpired = true;
    }
  }

  // Determinar Estado General (ACTIVE, EXPIRING_SOON, EXPIRED, MISSING)
  let overallStatus = 'ACTIVE';
  if (hasPrimaryExpired) {
    overallStatus = 'EXPIRED';
  } else if (hasPrimaryExpiringSoon) {
    overallStatus = 'EXPIRING_SOON';
  } else if (rawCookies.length === 0 && origins.length === 0) {
    overallStatus = 'MISSING';
  }

  // Formatear orígenes y storage
  const originSummaries = origins.map(o => ({
    origin: o.origin,
    localStorageCount: (o.localStorage || []).length,
    keys: (o.localStorage || []).map(item => item.name)
  }));

  return {
    id: targetConfig.id,
    name: targetConfig.name,
    platform: targetConfig.platform,
    file: targetConfig.file,
    filePath,
    fileSize: stat.size,
    lastModified: stat.mtime.toISOString(),
    category: targetConfig.category,
    status: overallStatus,
    daysRemaining: primaryTokenDaysRemaining,
    accountInfo: {
      id: accountId,
      username: accountUsername
    },
    stats: {
      total: rawCookies.length,
      active: activeCount,
      session: sessionCount,
      expiringSoon: expiringSoonCount,
      expired: expiredCount,
      origins: origins.length
    },
    criticalTokens,
    cookies: cookieAudits,
    origins: originSummaries
  };
}

// ─── Sincronización Automática de Cookies de Threads para Python ─────────────────
export function syncThreadsCookies() {
  const threadsAuthFile = path.join(AGENT_DIR, 'threads_auth_braiurato.json');
  const igAuthBraiuratoFile = path.join(AGENT_DIR, 'instagram_auth_braiurato.json');
  const igAuthTradeshareFile = path.join(AGENT_DIR, 'instagram_auth_tradeshare.ok.json');

  let sourceFile = threadsAuthFile;
  if (!fs.existsSync(sourceFile)) {
    if (fs.existsSync(igAuthBraiuratoFile)) {
      sourceFile = igAuthBraiuratoFile;
    } else if (fs.existsSync(igAuthTradeshareFile)) {
      sourceFile = igAuthTradeshareFile;
    } else {
      return {
        success: false,
        synced: false,
        error: 'No se encontró archivo fuente de autenticación para Threads en .agent/'
      };
    }
  }

  try {
    const rawData = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
    const rawCookies = Array.isArray(rawData) ? rawData : (rawData.cookies || []);

    if (!rawCookies || rawCookies.length === 0) {
      return {
        success: false,
        synced: false,
        error: `El archivo fuente ${path.basename(sourceFile)} no contiene cookies válidas.`
      };
    }

    const cleanedCookies = [];
    const seenMap = new Set();

    for (const c of rawCookies) {
      if (!c.name || !c.value) continue;

      const baseCookie = {
        name: c.name,
        value: c.value,
        domain: c.domain || '.threads.net',
        path: c.path || '/',
        httpOnly: Boolean(c.httpOnly),
        secure: Boolean(c.secure)
      };

      if (c.sameSite && ['Strict', 'Lax', 'None'].includes(c.sameSite)) {
        baseCookie.sameSite = c.sameSite;
      }

      if (c.expires !== undefined && c.expires !== null && c.expires > 0) {
        baseCookie.expires = c.expires < 1e11 ? c.expires : Math.floor(c.expires / 1000);
      }

      const key = `${baseCookie.domain}:${baseCookie.name}`;
      if (!seenMap.has(key)) {
        seenMap.add(key);
        cleanedCookies.push(baseCookie);
      }

      // Si la cookie es de .threads.com o .instagram.com y es crítica, duplicar para .threads.net
      if ((baseCookie.domain === '.threads.com' || baseCookie.domain === '.instagram.com') && 
          ['sessionid', 'csrftoken', 'mid', 'ig_did', 'ds_user_id', 'datr'].includes(baseCookie.name)) {
        const netKey = `.threads.net:${baseCookie.name}`;
        if (!seenMap.has(netKey)) {
          seenMap.add(netKey);
          cleanedCookies.push({
            ...baseCookie,
            domain: '.threads.net'
          });
        }
      }
    }

    // Guardar archivo .threads-cookies.json formateado
    fs.writeFileSync(THREADS_COOKIES_TARGET, JSON.stringify(cleanedCookies, null, 2), 'utf8');

    return {
      success: true,
      synced: true,
      sourceFile: path.basename(sourceFile),
      targetFile: THREADS_COOKIES_TARGET,
      cookiesCount: cleanedCookies.length,
      syncedAt: new Date().toISOString()
    };
  } catch (err) {
    return {
      success: false,
      synced: false,
      error: `Error al sincronizar cookies de Threads: ${err.message}`
    };
  }
}

// ─── Auditoría Completa y Generación del Informe ────────────────────────────────
export function checkSessionsHealth({ forceSyncThreads = true, writeReport = true } = {}) {
  const now = new Date();
  const nowSec = Math.floor(now.getTime() / 1000);

  // 1. Sincronizar cookies de Threads si corresponde
  let threadsSyncResult = null;
  if (forceSyncThreads) {
    threadsSyncResult = syncThreadsCookies();
  }

  // 2. Auditar cada sesión objetivo
  const sessionAudits = TARGET_SESSIONS.map(target => auditSingleSession(target, nowSec));

  // 3. Métricas y KPIs globales
  const total = sessionAudits.length;
  const activeCount = sessionAudits.filter(s => s.status === 'ACTIVE').length;
  const expiringSoonCount = sessionAudits.filter(s => s.status === 'EXPIRING_SOON').length;
  const expiredCount = sessionAudits.filter(s => s.status === 'EXPIRED').length;
  const missingCount = sessionAudits.filter(s => s.status === 'MISSING').length;

  const healthScore = total > 0 ? Math.round((activeCount / total) * 100) : 0;

  // 4. Recomendaciones accionables
  const recommendations = [];

  for (const s of sessionAudits) {
    if (s.status === 'EXPIRED') {
      if (s.id === 'chatgpt_ai') {
        recommendations.push({
          target: s.name,
          urgency: 'HIGH',
          action: 'Re-autenticar sesión de ChatGPT ejecutando `node automatizacion-redes/chatgpt-auth.mjs`.'
        });
      } else if (s.id === 'manus_ai') {
        recommendations.push({
          target: s.name,
          urgency: 'HIGH',
          action: 'Re-autenticar sesión de Manus AI ejecutando `node automatizacion-redes/manus-auth.mjs`.'
        });
      } else {
        recommendations.push({
          target: s.name,
          urgency: 'HIGH',
          action: `Renovar sesión de ${s.platform} actualizando .agent/${s.file}.`
        });
      }
    } else if (s.status === 'EXPIRING_SOON') {
      recommendations.push({
        target: s.name,
        urgency: 'MEDIUM',
        action: `La sesión de ${s.name} expira en menos de 7 días (${s.daysRemaining}d). Programar renovación.`
      });
    } else if (s.status === 'MISSING') {
      recommendations.push({
        target: s.name,
        urgency: 'CRITICAL',
        action: `Archivo faltante .agent/${s.file}. Iniciar sesión para generar las cookies correspondientes.`
      });
    }
  }

  if (threadsSyncResult && threadsSyncResult.success) {
    recommendations.push({
      target: 'Threads Bot (Python)',
      urgency: 'INFO',
      action: `Cookies de Threads sincronizadas automáticamente en ${path.basename(THREADS_COOKIES_TARGET)} (${threadsSyncResult.cookiesCount} cookies listas).`
    });
  }

  const report = {
    generatedAt: now.toISOString(),
    systemTimestamp: nowSec,
    summary: {
      totalSessions: total,
      activeSessions: activeCount,
      expiringSoonSessions: expiringSoonCount,
      expiredSessions: expiredCount,
      missingSessions: missingCount,
      healthScorePercentage: healthScore,
      overallHealth: healthScore >= 80 ? 'HEALTHY' : healthScore >= 50 ? 'DEGRADED' : 'CRITICAL'
    },
    threadsSync: threadsSyncResult,
    sessions: sessionAudits,
    recommendations
  };

  // 5. Guardar informe en .agent/sessions_health_report.json
  if (writeReport) {
    try {
      fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), 'utf8');
    } catch (err) {
      console.error(`⚠️ Error al guardar informe de salud en ${REPORT_FILE}:`, err.message);
    }
  }

  return report;
}

// ─── Presentación en Consola (CLI Mode) ──────────────────────────────────────────
export function printHealthConsoleTable(report) {
  const reset = '\x1b[0m';
  const bold = '\x1b[1m';
  const green = '\x1b[32m';
  const yellow = '\x1b[33m';
  const red = '\x1b[31m';
  const cyan = '\x1b[36m';
  const magenta = '\x1b[35m';

  console.log('\n' + cyan + '╔═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════╗' + reset);
  console.log(cyan + '║' + reset + bold + '                                🛡️  SOCIAL GROWTH OS — SESSION HEALTH & SECURITY AUDIT                                ' + reset + cyan + '║' + reset);
  console.log(cyan + '╠═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════╣' + reset);
  console.log(cyan + '║' + reset + `  Fecha/Hora: ${report.generatedAt}   |   Salud Global: ${report.summary.healthScorePercentage >= 80 ? green : red}${report.summary.healthScorePercentage}% (${report.summary.overallHealth})${reset}  ` + cyan.padEnd(30) + '║' + reset);
  console.log(cyan + '║' + reset + `  Total: ${report.summary.totalSessions} | ` + green + `Activas: ${report.summary.activeSessions}` + reset + ` | ` + yellow + `Próx. a vencer: ${report.summary.expiringSoonSessions}` + reset + ` | ` + red + `Expiradas: ${report.summary.expiredSessions}` + reset + ` | ` + magenta + `Faltantes: ${report.summary.missingSessions}` + reset + ' '.repeat(34) + cyan + '║' + reset);
  console.log(cyan + '╚═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════╝' + reset + '\n');

  console.log(bold + '📋 TABLA DE DIAGNÓSTICO DE CUENTAS Y SESIONES:' + reset);
  console.log('─'.repeat(123));
  console.log(
    bold +
    '#'.padEnd(3) + ' | ' +
    'Plataforma'.padEnd(12) + ' | ' +
    'Nombre / Cuenta'.padEnd(32) + ' | ' +
    'Estado'.padEnd(15) + ' | ' +
    'Días Rest.'.padEnd(12) + ' | ' +
    'Cookies (Act/Tot)'.padEnd(18) + ' | ' +
    'Tokens Críticos' +
    reset
  );
  console.log('─'.repeat(123));

  report.sessions.forEach((s, idx) => {
    let statusColor = green;
    if (s.status === 'EXPIRED') statusColor = red;
    else if (s.status === 'EXPIRING_SOON') statusColor = yellow;
    else if (s.status === 'MISSING') statusColor = magenta;

    const daysStr = typeof s.daysRemaining === 'number' 
      ? `${s.daysRemaining.toFixed(0)}d` 
      : (s.daysRemaining || 'N/A');

    const cookiesRatio = `${s.stats.active}/${s.stats.total}`;
    const tokenSummary = s.criticalTokens
      .map(t => `${t.key}:${t.status === 'ACTIVE' ? '✓' : '✗'}`)
      .join(' ');

    console.log(
      `${(idx + 1).toString().padEnd(3)} | ` +
      `${s.platform.padEnd(12)} | ` +
      `${s.name.substring(0, 32).padEnd(32)} | ` +
      `${statusColor}${s.status.padEnd(15)}${reset} | ` +
      `${daysStr.padEnd(12)} | ` +
      `${cookiesRatio.padEnd(18)} | ` +
      `${tokenSummary.substring(0, 30)}`
    );
  });
  console.log('─'.repeat(123));

  if (report.threadsSync) {
    console.log('\n' + bold + '🔄 SINCRONIZACIÓN DE COOKIES DE THREADS (BOT PYTHON):' + reset);
    if (report.threadsSync.success) {
      console.log(`  ${green}✓${reset} Archivo sincronizado con éxito: ${report.threadsSync.targetFile}`);
      console.log(`  ${green}✓${reset} Total de cookies preparadas: ${report.threadsSync.cookiesCount} (fuente: ${report.threadsSync.sourceFile})`);
    } else {
      console.log(`  ${red}✗${reset} Falló la sincronización: ${report.threadsSync.error}`);
    }
  }

  if (report.recommendations.length > 0) {
    console.log('\n' + bold + '💡 RECOMENDACIONES Y ACCIONES INMEDIATAS:' + reset);
    report.recommendations.forEach(r => {
      const icon = r.urgency === 'HIGH' ? `${red}⚠️ [CRÍTICO]${reset}` : r.urgency === 'MEDIUM' ? `${yellow}⚡ [ADVERTENCIA]${reset}` : `${cyan}ℹ️ [INFO]${reset}`;
      console.log(`  ${icon} ${bold}${r.target}:${reset} ${r.action}`);
    });
  }

  console.log('\n' + bold + `📄 Informe completo guardado en: ${REPORT_FILE}` + reset + '\n');
}

// ─── Ejecución Directa por Terminal ──────────────────────────────────────────────
if (process.argv[1] === __filename) {
  const report = checkSessionsHealth({ forceSyncThreads: true, writeReport: true });
  printHealthConsoleTable(report);
}
