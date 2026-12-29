import express from 'express';
import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { Readable } from 'stream';
import { spawn, execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { generateVoiceWithFallback, geminiCoolingDown } from './free-tts.mjs';
import { getCredentialPublicKey, decryptCredential } from './ig-credentials.mjs';
import { openClientChromeProfile, chromeProfileNameFor, loginClientInChrome, startIdleChromeReaper } from './chrome-profiles.mjs';
import { buildHyperframesHtml, HYPERFRAMES_THEMES, resolveTheme } from './fabrica de reels/hyperframes-builder.mjs';
import { buildSceneReelHtml } from './fabrica de reels/hyperframes-scenes.mjs';
import { splitAvatarVideo } from './avatar-split.mjs';
import { optimizeClientCalendar } from './calendar-strategist.mjs';
import {
  CLONE_PHRASE_GROUPS,
  CLONE_DEFAULT_PHRASES,
  cloneActivePhrases,
  pickUnusedClonePhrases,
  markClonePhrasesUsed,
  buildCloneVideoPrompt,
  splitCloneVideoToClips,
  joinCloneClipFiles,
  normalizeCloneJoinMode,
  clonePhraseKey
} from './clone-video.mjs';
import { normalizeTalk, talkCoverage, missingTalkPhrases, talkClipOrder, buildTalkPhrases, parseTalkScript, parseTalkIdeas, pickTalkOpener, normalizeTalkLook, isAvatarTalkClip, clipPhraseText, CLONE_SPEECH_MAX_UNITS, migrateLegacyCloneUploads } from './clone-talks.mjs';
import { CLONE_WORDS_PER_TAKE, CLONE_WORD_GROUPS, cloneActiveWords, planCloneSpeech, recordedCloneUnits, isCloneWordUnit, speechTokens } from './clone-words.mjs';
import { normalizeLooks, findLook, ensureWhiteLook, ensureLookForPhoto, WHITE_LOOK_ID, classifyClientLooks, isAvatarFolderVideo, disabledLookIds, takeKeyOf } from './avatar-looks.mjs';
import { AVATAR_SCENE_CLOSERS, pickAvatarAngle, findAvatarAngle, angleForSeed, findCloserByPhrase, pickAvatarScene, avatarScenariosFor, AVATAR_AUTO_LOCATIONS, buildSilentPresencePrompt } from './avatar-scenes.mjs';
import { normalizeAutoTalks, pickAutoTalkTopic, isAutoTalkDue, pendingAutoTalk, cloneVocabularySize, reviewAutoTalk, buildAutoTalkPrompt, buildAutoTalkReviewPrompt, bankAutoTalk, parseAutoTalkResponse, localDayKey, AUTO_TALK_CONTEXT_GOAL, AUTO_TALK_HOUR, usesAgencyTalkBank } from './clone-auto-talks.mjs';
import {
  PRICING_CONFIG,
  EXTRAS_CATALOG,
  ONE_TIME_SERVICES_CATALOG,
  PAYMENT_GATEWAY_CONFIG,
  CLIENT_UPLOADS_DIR,
  BROWSER_PROFILES_DIR,
  PROFILE_MEDIA_ROOT,
  DATA_DIR,
  calculateQuotePrice,
  readAgencyDB,
  saveAgencyDB,
  saveAgencyDbChanges,
  updateAgencyDB,
  sanitizeClientForPublic,
  createClientFromQuote,
  authenticateClient,
  getClientByToken,
  addAdminNotification,
  saveClientUploadFile,
  saveRawClientUploadFile,
  generateAiDmReply,
  generateUniqueAiDmReply,
  analyzeAndReplyDm,
  generateAccountGrowthAudit,
  computeWalletSummary,
  analyzeImageAndDraftCopy,
  runTrainedMarketingAgent,
  DEFAULT_PORTAL_MUSIC,
  extractYoutubeVideoId,
  uploadBase64ToCloudinary,
  generateCopyAndCtaWithAI,
  isPersonalAccount,
  getClientProfileMediaDirs,
  getClientProfileSlug,
  upsertClientMonthlyStats,
  loadAuroraEnvKey,
  getEffectivePricingConfig,
  getEffectiveServicesCatalog,
  computeClientEnabledPanels,
  computeClientBotConfig,
  unlockPanelsForService
} from './agency-manager.mjs';
import { scoreHook, lintCaption, humanizeText, generateBeatSheet } from './instagram-agent-bridge.mjs';
import { mountFollowRoutes } from './ig-follow-routes.mjs';
import { PersistentJobQueue } from './persistent-job-queue.mjs';
import { watchChild } from './child-watchdog.mjs';
// Tiempo máximo de los bots de Instagram lanzados como proceso aparte (al vencer se cortan y guardan lo hecho).
const DM_ROUND_TIMEOUT_MS = 20 * 60_000;
const BOT_PROCESS_TIMEOUT_MS = 45 * 60_000;
import { searchPixabay, searchStock, pixabayKey, pexelsKey, isAllowedPixabayFile } from './karen-agency-vercel/api/_shared/pixabay.mjs';
import { watchActiveProcesses, getBotActivity, summarizeBotActivity, setClientNameResolver } from './bot-activity-log.mjs';
import { getBotMemorySummary, clearAccountCooldown } from './chrome-bot-memory.mjs';
import { mountAgencyFinanceRoutes } from './agency-finance-routes.mjs';
import { markMonthlyPaid, mergeBilling, mergeQuotes, prepayQuote, firstPaymentTerms, approveMonthlyPayment } from './karen-agency-vercel/api/_shared/agency-finance.mjs';
import { mergeAds } from './karen-agency-vercel/api/_shared/agency-ads.mjs';
import { mountViralHunterRoutes } from './viral-hunter-routes.mjs';
import { mountCartoonRoutes, createCartoonStore, clientEntry as cartoonClientEntry } from './cartoon-routes.mjs';
import { CONTENT_PRODUCTION_MODES, normalizeProductionMode, applyProductionMode } from './content-production-modes.mjs';
import { AGENCY_TIMEZONE, isInScheduleWindow, getAutomationScheduleView } from './daily-automation-schedule.mjs';
// Cola inteligente: lo que produce contenido no tiene horario fijo (KS_SMART_QUEUE=0 vuelve a las ventanas);
// el turno entre render y navegadores lo decide la organizadora (queueOrganizer.whoseTurn).
const SMART_QUEUE_SLOTS = new Set(['daily_avatars', 'factory_reels', 'ai_carousels', 'daily_stories', 'feed_carousels', 'cloudflare_images']);
// Interruptor general (botones Parar / Arrancar producción del panel). Se lee de la base con caché corta.
let productionCache = { at: 0, on: true };
const productionOn = () => {
  if (Date.now() - productionCache.at < 10_000) return productionCache.on;
  let on = true;
  try { on = isControlEnabled(readAgencyDB(), 'content_production'); } catch {}
  productionCache = { at: Date.now(), on };
  return on;
};
const slotAllowed = (slotId, now = new Date()) => (SMART_QUEUE_SLOTS.has(slotId) ? productionOn() : true) && (process.env.KS_QUEUE_CONTINUOUS === '1'
  || (process.env.KS_SMART_QUEUE !== '0' && SMART_QUEUE_SLOTS.has(slotId))
  || isInScheduleWindow(slotId, now));
import { geminiJson } from './viral-script-extractor.mjs';
import { mergeNotificationLists } from './karen-agency-vercel/api/_shared/agency-alerts.mjs';
import { applyPostTombstones, recordPostTombstone } from './karen-agency-vercel/api/_shared/post-tombstones.mjs';
import { applyUploadTombstones, recordUploadTombstones, isUploadSourceKeyDeleted } from './karen-agency-vercel/api/_shared/upload-tombstones.mjs';
import { buildTodayInbox, recordLeadContact, applyClientFeedback, buildMonthlyReport } from './karen-agency-vercel/api/_shared/agency-insights.mjs';
import { parseAvatarPhrasesHeader } from './karen-agency-vercel/api/_shared/content-performance.mjs';
import { resolveReelTopic, REEL_TOPICS, buildReelScriptPrompt, parseReelScripts, fallbackReelScripts, callChatGPTForIdeas, polishReelScripts } from './reel-scripts.mjs';
import { mergeFactoryLibraries, appendScriptsToLibrary, deleteListFromLibrary, extractExistingHooks, libraryStats } from './karen-agency-vercel/api/_shared/factory-library-store.mjs';
import {
  BIBLE_VERSION,
  CONTENT_TYPES_KS,
  NARRATIVE_STEPS_KS,
  NICHE_ADAPTATION_QUESTIONS,
  PREPRODUCTION_SHEET_FIELDS,
  QUALITY_SELF_CHECK_10,
  normalizeNicheDossier,
  mergeClientSelfProfileIntoDossier,
  computeContentTypeBalance,
  callStudioAiJson,
  buildDossierResearchPrompt,
  fallbackResearchDossier
} from './karen-agency-vercel/api/_shared/studio-ks-bible.mjs';
import { buildClientStrategySnapshot } from './karen-agency-vercel/api/_shared/client-strategy.mjs';
import { ensureInstagramMp4 } from './video-compat.mjs';
import { parseGooglePhotosAlbum, parseGooglePhotosAlbumTitle, googlePhotosAlbumFolderId, googlePhotosMediaUrl, repairGooglePhotosItems, isGooglePhotosUrl, isGooglePhotosVideoUrl, publishableGooglePhotosUrl, readGooglePhotosAlbum, mediaDedupeKey, collectUsedMediaRefs, findSafeDuplicateUploadIds } from './karen-agency-vercel/api/_shared/google-photos-media.mjs';
import {
  buildSignedUploadParams,
  deleteUnreferencedCloudinaryAssets,
  getCloudinaryAccounts,
  getOrderedCloudinaryAccounts,
  getPublicCloudinaryConfig,
  uploadToCloudinaryWithFailover
} from './karen-agency-vercel/api/_shared/cloudinary.mjs';
import { transcribeVideo } from './video-transcribe.mjs';
import { searchViralVideos, extractVideoScript, analyzeAndRewrite } from './viral-script-extractor.mjs';
import { downloadYoutubeAudio } from './youtube-audio-downloader.mjs';
import { createContentQueue, DEFAULT_QUEUE_SETTINGS } from './content-queue.mjs';
import { createQueueOrganizer } from './queue-organizer.mjs';
import * as avatarDaily from './avatar-daily-runner.mjs';
import * as avatarPhrases from './avatar-phrase-memory.mjs';
import { buildStockCarouselFolder, wantsLocalCarousel, localCarouselsToday, loadLocalGeneratedImage } from './local-carousel-factory.mjs';
import { fetchStockReelClip, STOCK_REEL_GROUP } from './stock-reel-source.mjs';
import { analyzeClientVideo, reviewRenderedReel, qualityDecision, buildGrowthInsights } from './gemini-growth.mjs';
import { shortcodeFromUrl } from './ig-post-metrics.mjs';
import { buildMetaCampaigns, templateFor as metaTemplateFor, TEMPLATE_IDS as META_TEMPLATE_IDS, META_TEMPLATES } from './meta-prompts.mjs';
import { AVATAR_HOOKS_BY_NICHE, getHooksForNiche, getPureHooksForNiche, getConnectorsBank, isConnectorAvatarPhrase, isUniversalAvatarHook, normalizeAvatarNiche,buildAvatarVideoPrompt, groupAvatarHooks, pickUnusedAvatarHooks, markAvatarHooksUsed, normalizeAvatarVoice, normalizeAvatarLanguage, AVATAR_VOICE_STYLES, AVATAR_LANGUAGES, avatarVoiceCode, AVATAR_FOCUS, getHooksForFocus } from './avatar-hooks.mjs';
import { avatarPhraseFunction, avatarKitCoverage, planAvatarSlots, avatarSlotsPromptBlock, AVATAR_PHRASE_FUNCTIONS } from './avatar-phrase-kit.mjs';
import { computeAvatarInventory, pickBalancedBatch, classifyAvatarPhraseRole, roleEsToAvatarRole, formatTakeSummary } from './avatar-balance.mjs';
import { REGIMES, REGIME_IDS, regimeFor, dayStatus, nextSlots as regimeNextSlots, canPublishToday, slotKind as regimeSlotKind, dayKey as regimeDayKey, rescheduleMissedPost } from './publishing-regimes.mjs';
import { pickReelStyles, buildStyledOverlayFilters, resolveOverlayFonts, hookWrapWidth, revealWrapWidth, overlayRevealText, overlayHookText } from './reel-style-presets.mjs';
import { AURORA_ROOT } from './aurora-social-bridge.mjs';
import { scrapeInstagramAccount } from './instagram-account-scraper.mjs';
import { SHOTS_DIR as PROSPECT_SHOTS_DIR, SHOT_FILE_RE } from './prospect-screenshots.mjs';
import { planForPanel, todaysSearch, normalizeCustomNiche, nicheList, buildOutreachMessage, recommendServices, detectCountry, capProspects, MESSAGE_VERSION } from './prospect-search-plan.mjs';
import { buildFollowUpMessage, isFollowUpDue, localDay, isSameLocalDay } from './prospect-messages.mjs';
import { personalizeProspectMessageWithAI } from './prospect-messages.mjs';
import { callFreeLlmApi } from './llm-router.mjs';
import { evaluateContentQuality } from './gemini-decisions.mjs';
import { recordEvolutionEvent, getEvolutionState, buildDailyExecutiveSummary } from './evolution-memory.mjs';
import { curateStockMedia } from './stock-curator.mjs';
import {
  getCloudflareImageStatus,
  listCloudflareGallery,
  generateCloudflareImage,
  planDailyCloudflareBatch,
  generateClientImagePack
} from './cloudflare-image-studio.mjs';
import { ensureClientAvatarPhoto, loadImageBufferFromRef } from './default-avatar.mjs';
import { researchNicheProblems, formatNicheProblemsBlock } from './niche-problems.mjs';
import { findPendingCarouselFolders, generateAutoCarouselsForClient, isAiGeneratedCarouselFolder } from './carousel-director.mjs';
import { generateDailyStoriesForClient, storiesNeededForToday } from './story-director.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import {
  buildChatgptCarouselPlan,
  parseChatgptBotStdout,
  parseChatgptLimitLine,
  parseChatgptLimitEvent,
  getChatgptCooldown,
  recordChatgptCooldown,
  formatChatgptResetLabel,
  nextLocalMidnight
} from './chatgpt-carousel-bot.mjs';
import { createSalaTrabajoService } from './sala-trabajo.mjs';
import { callOpenCodeCli } from './llm-router.mjs';
import { postTeamMessage, readTeamChat, runGrowthRoundtable, runPostProductionDebrief, runBrainSupervision, replyToOwnerMessage, shouldRunDailyRoundtable, shouldRunContinuousRoundtable } from './team-chat-bus.mjs';
import {
  listIdeas as listVideoIdeas,
  addIdea as addVideoIdea,
  updateIdea as updateVideoIdea,
  deleteIdea as deleteVideoIdea,
  buildDirectorBlueprint,
  generateIdeasForProfile,
  reviewIdeasWithAI,
  auditAndUpgradeBlueprintWithAgents,
  stripBrokenGlyphs
} from './video-idea-bank.mjs';
import {
  analyzeClientGrowth,
  getClientGrowthSnapshot
} from './growth-metrics-advisor.mjs';
import {
  normalizeWhatsappConfig,
  publicWhatsappConfig,
  generateWhatsappReply,
  sendWhatsappCloudText,
  connectWhatsappFromSignup,
  listWabaPhoneNumbers,
  whatsappMissingSteps,
  defaultVerifyToken
} from './whatsapp-service.mjs';
import { buildMetaCarouselSheets, pickMetaCarouselModel } from './meta-ai-carousel-bot.mjs';
import {
  extractClientCarouselHistory,
  recordCarouselPromptMemory,
  isTooSimilarText
} from './carousel-prompt-agent.mjs';
import { discoverProfile, discoveryConfig, exchangeLongLivedUserToken, exchangeOAuthCode, facebookOAuthUrl, listInstagramBusinessAccounts } from './meta-business-discovery.mjs';
import {
  listAvailableBrowserProfiles,
  resolveClientBrowserConfig,
  resolveBotBrowserConfig,
  verifyInstagramSessionInProfile,
  connectInstagramWithObserverBot,
  loginInstagramInBotBrowser
} from './browser-profile-resolver.mjs';
import {
  resolveComposioApiKey,
  getClientInstagramConnection,
  createInstagramAuthLink,
  fetchComposioInstagramAnalytics,
  publishInstagramViaApi
} from './composio-instagram.mjs';
import {
  resolveMetaConfig,
  createInstagramOAuthUrl,
  connectWithAuthCode,
  refreshLongLivedToken,
  publishToInstagram,
  isVideoMediaUrl,
  ensureMetaCompatibleVideoUrl,
  getInstagramAnalytics,
  getInstagramPublishingLimit,
  getInstagramConversations,
  sendInstagramReply,
  applyMetaAnalyticsToClient
} from './meta-instagram-api.mjs';
import { isControlEnabled, mergeSystemControlsPatch } from './system-controls.mjs';
import { buildSetterCoachingHint } from './setter-analytics.mjs';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Registro en memoria de procesos locales (bots y perfiles de navegador por cliente)
const activeProcesses = new Map(); // key: `${clientId}:${botType}` -> { pid, status, startedAt, logs: [] }
const activeBrowsers = new Map();  // key: clientId -> { status, startedAt }
const activeScrapes = new Set();
// Cola de creación automática (videos nuevos → Fábrica de Reels en esta PC)
const contentQueue = createContentQueue(path.join(DATA_DIR, 'content-queue.json'));
// Organizadora de la cola (agente IA): decide en vivo qué tanda va primero según la cobertura de cada cuenta
const queueOrganizer = createQueueOrganizer({ dataDir: DATA_DIR, callLlm: callFreeLlmApi, postTeamMessage, log: m => console.warn(m) });
let contentJobRunning = null; // { ids, clientId, startedAt } mientras la Fábrica oculta trabaja
// Sesiones del puente: se guardan en disco para que reiniciar el puente no cierre la sesión del admin
const ADMIN_SESSIONS_FILE = path.join(DATA_DIR, 'admin-sessions.json');
const adminSessions = new Map((() => {
  try {
    const now = Date.now();
    return Object.entries(JSON.parse(fs.readFileSync(ADMIN_SESSIONS_FILE, 'utf8'))).filter(([, exp]) => Number(exp) > now);
  } catch { return []; }
})()); // token -> expiresAt
function persistAdminSessions() {
  try {
    const now = Date.now();
    const obj = Object.fromEntries([...adminSessions].filter(([, exp]) => exp > now));
    fs.writeFileSync(ADMIN_SESSIONS_FILE, JSON.stringify(obj), { mode: 0o600 });
  } catch {}
}
const adminLoginAttempts = new Map(); // client IP -> { count, resetAt }
const ADMIN_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días: no cerrar la sesión de la PC a cada rato
const ADMIN_SECRET = () => String(process.env.ADMIN_SESSION_SECRET || '');

function appendLog(key, line) {
  const proc = activeProcesses.get(key);
  if (!proc) return;
  const entry = `[${new Date().toLocaleTimeString()}] ${line}`;
  proc.logs.push(entry);
  if (proc.logs.length > 80) proc.logs.shift();
}

function getClientTokenFromReq(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return req.headers['x-client-token'] || '';
}

function isValidAdminToken(token) {
  if (!token) return false;
  const expiresAt = adminSessions.get(token);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return false;
  }
  return true;
}

function isAdminToken(token) {
  if (isValidAdminToken(token)) return true;
  const secret = ADMIN_SECRET();
  const [payload, signature, extra] = String(token || '').split('.');
  if (!secret || !payload || !signature || extra) return false;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest();
  let actual;
  try { actual = Buffer.from(signature, 'base64url'); } catch { return false; }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}

function issueAdminToken() {
  const secret = ADMIN_SECRET();
  if (secret) {
    const payload = Buffer.from(JSON.stringify({
      role: 'admin',
      exp: Date.now() + ADMIN_SESSION_TTL_MS
    })).toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }
  const token = `adm_${crypto.randomBytes(32).toString('hex')}`;
  adminSessions.set(token, Date.now() + ADMIN_SESSION_TTL_MS);
  persistAdminSessions();
  return token;
}

// Si la PC no conoce la sesión, le pregunta a la nube (Vercel) si es válida.
// Si la nube dice que sí, la PC la recuerda 30 días (en disco): no hay que volver a iniciar sesión en la PC.
const CLOUD_TRUST_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const cloudRejected = new Map(); // token -> hasta cuándo no volver a preguntar
function cloudCandidates(req) {
  // La nube viva es autredes.vercel.app (karen-agency-vercel.vercel.app quedó apagada por Vercel)
  const allowed = String(process.env.AGENCY_ALLOWED_ORIGINS || 'https://autredes.vercel.app,https://karen-agency-vercel.vercel.app').split(',').map(s => s.trim()).filter(s => /^https:\/\//.test(s));
  const origin = String(req.headers.origin || '');
  return [...new Set([process.env.KS_CLOUD_URL, allowed.includes(origin) ? origin : '', ...allowed].filter(Boolean))].slice(0, 3);
}
async function verifyTokenWithCloud(token, req) {
  if (!token || token.length < 20 || token.length > 2000) return false;
  if ((cloudRejected.get(token) || 0) > Date.now()) return false;
  for (const base of cloudCandidates(req)) {
    try {
      const r = await fetch(`${base.replace(/\/$/, '')}/api/agency/admin/ig-cred/public-key`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000)
      });
      if (r.ok) {
        adminSessions.set(token, Date.now() + CLOUD_TRUST_TTL_MS);
        persistAdminSessions();
        return true;
      }
    } catch {}
  }
  // Cada token falso queda 1 min en memoria: se barren los vencidos para que el mapa no crezca con el puente corriendo días.
  if (cloudRejected.size > 500) {
    const now = Date.now();
    for (const [key, until] of cloudRejected) if (until <= now) cloudRejected.delete(key);
    if (cloudRejected.size > 2000) cloudRejected.clear();
  }
  cloudRejected.set(token, Date.now() + 60_000);
  return false;
}

async function requireAdmin(req, res, next) {
  // Login must remain reachable without a session.
  if (req.path === '/login') return next();
  const token = getClientTokenFromReq(req);
  if (!isAdminToken(token) && !(await verifyTokenWithCloud(token, req))) {
    return res.status(401).json({ success: false, error: 'Admin authentication required' });
  }
  next();
}

function resolveClientProfileDir(client) {
  const fallback = path.join(BROWSER_PROFILES_DIR, client.id);
  const raw = client?.browserProfileDir;
  if (!raw) return fallback;
  if (path.isAbsolute(raw)) return raw;
  const inSharedProfiles = path.join(BROWSER_PROFILES_DIR, path.basename(raw));
  if (fs.existsSync(inSharedProfiles)) return inSharedProfiles;
  const fromProject = path.resolve(path.dirname(DATA_DIR), raw);
  if (fs.existsSync(fromProject)) return fromProject;
  const fromLocal = path.resolve(__dirname, raw);
  if (fs.existsSync(fromLocal)) return fromLocal;
  return inSharedProfiles;
}

function resolveClientSessionFile(client) {
  const filename = client?.sessionFile || `instagram_auth_${client?.igHandle}.json`;
  const primary = path.join(DATA_DIR, filename);
  if (fs.existsSync(primary)) return primary;
  const alt = path.join(__dirname, '.agent', filename);
  if (fs.existsSync(alt)) return alt;
  return primary;
}

// El worker remoto vive en otro callback de rutas y no puede depender del
// helper local declarado dentro del bloque de VoxStudio.
async function findAvailableVoxstudioPort() {
  const candidates = [Number(process.env.VOXSTUDIO_PORT) || 0, 3000, 3001, 3002, 3003, 3004, 3005, 3006].filter(Boolean);
  for (const port of candidates) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return port;
    } catch {}
  }
  return null;
}

export function recomputePublishedCount(client) {
  if (!client) return;
  client.metrics = client.metrics || {};
  client.metrics.postsPublished = (client.posts || []).filter(p => p.status === 'published').length;
}

export function revertPostToQueueOnError(client, post) {
  if (!post) return;
  if (post.status === 'published') {
    post.status = post.scheduledAt ? 'scheduled' : 'pending_publish';
    post.publishedAt = null;
    recomputePublishedCount(client);
  }
}

export function resetPostForRepublish(client, post, { scheduledAt, autoPublish } = {}) {
  if (!post) return;
  if (post.igPostUrl) {
    post.previousIgPostUrl = post.igPostUrl;
    post.igPostUrl = '';
  }
  if (scheduledAt !== undefined) {
    post.scheduledAt = scheduledAt || new Date().toISOString();
  }
  if (autoPublish !== undefined) {
    post.autoPublish = Boolean(autoPublish);
  }
  post.status = post.scheduledAt ? 'scheduled' : 'pending_publish';
  post.publishedAt = null;
  post.publishState = null;
  post.lastPublishError = '';
  post.nextPublishRetryAt = null;
  post.publishAttemptCount = 0;
  post.autoLaunchedAt = null;
  recomputePublishedCount(client);
}

// Se reprogramó sola (no salió a tiempo) y todavía no llegó su nuevo horario: no se reintenta antes.
export function isRescheduledForLater(post, now = Date.now()) {
  if (!post || post.autoLaunchedAt || !post.rescheduledAt) return false;
  const due = Date.parse(post.scheduledAt);
  return Number.isFinite(due) && due > now;
}

export function isMetaTokenInvalidError(message) {
  return /access token|session has been invalidated|session is invalid|OAuthException|\b190\b|token.*(expir|inválid|invalid)/i.test(String(message || ''));
}

export async function publishMetaWithCloudFallback({
  localAccessToken,
  publishLocal,
  publishCloud,
  hasCloudSecret,
  onFallback,
  onClearLocalToken
}) {
  if (!localAccessToken) return await publishCloud();
  try {
    return await publishLocal();
  } catch (localErr) {
    if (!isMetaTokenInvalidError(localErr?.message) || !hasCloudSecret) throw localErr;
    onFallback?.(localErr);
    const res = await publishCloud();
    try { await onClearLocalToken?.(localAccessToken); } catch {}
    return res;
  }
}

export async function callCloudMetaPublish({
  cloudUrl,
  secrets = [],
  cloudToken = '',
  clientId,
  payload,
  fetchImpl = fetch
}) {
  const list = [...new Set((secrets || []).map(v => String(v || '').trim()).filter(Boolean))];
  const token = String(cloudToken || '').trim();
  if (!list.length && !token) {
    throw new Error('Falta AGENCY_REMOTE_QUEUE_SECRET para publicar vía token de la nube.');
  }
  let lastAuthError = null;
  for (const s of list) {
    const r = await fetchImpl(`${cloudUrl}/api/agency/remote/meta-publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-agency-queue-secret': s },
      body: JSON.stringify({ clientId, ...payload })
    });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) {
      lastAuthError = new Error(d?.error || 'Unauthorized remote worker');
      continue;
    }
    if (!r.ok || !d?.success) throw new Error(d?.error || `HTTP ${r.status} en remote/meta-publish`);
    return d;
  }
  if (token) {
    const r = await fetchImpl(`${cloudUrl}/api/agency/admin/clients/${encodeURIComponent(clientId)}/meta/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload)
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d?.success) throw new Error(d?.error || `HTTP ${r.status} en meta/publish`);
    return d;
  }
  throw lastAuthError || new Error('Unauthorized remote worker');
}

export function mountAgencyRoutes(app, orchestrator) {
  const approvalStatus = (client, fallback = 'scheduled') => client?.requireApproval === true ? 'pending_approval' : fallback;
  // Fuente única del portal: la misma carpeta que publica Vercel (karen-agency-vercel/public).
  // Si no existe, se usa la copia antigua public/agency como respaldo.
  const vercelPublicDir = path.join(__dirname, 'karen-agency-vercel', 'public');
  const useVercelPublic = fs.existsSync(path.join(vercelPublicDir, 'admin.html'));
  const agencyPublicDir = useVercelPublic ? vercelPublicDir : path.join(__dirname, 'public', 'agency');
  const agencyAssetsDir = useVercelPublic ? path.join(vercelPublicDir, 'agency-assets') : agencyPublicDir;
  const fabricaReelsDir = path.join(__dirname, 'fabrica de reels');
  let publisherQueue;
  if (!fs.existsSync(agencyPublicDir)) fs.mkdirSync(agencyPublicDir, { recursive: true });

  // Permitir que la web en Vercel (HTTPS) se conecte directo al puente local (http://localhost:5680)
  app.use((req, res, next) => {
    const requestOrigin = String(req.headers.origin || '');
    const allowedOrigins = String(process.env.AGENCY_ALLOWED_ORIGINS || 'https://autredes.vercel.app,https://karen-agency-vercel.vercel.app,http://localhost:5680,http://127.0.0.1:5680')
      .split(',').map(origin => origin.trim()).filter(Boolean);
    if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Client-Token, X-Filename, X-Processing-Mode, X-Target-Format, X-Notes, X-Media-Type, X-Group-Id, X-Group-Name, X-Urgent, X-Requested-Date, X-Auto-Create-Reel, X-Hook, X-Reveal, X-Caption, X-Hashtags, X-Source-Upload-Id, X-Auto-Publish, X-Schedule-At, X-Publish-Now, X-Format, X-Avatar-Phrases, X-Duration-Sec');
    if (req.headers['access-control-request-private-network']) {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  app.use('/api/agency/admin', requireAdmin);
  // Panel de control de la agencia: cobros, altas, comprobantes y avisos
  mountAgencyFinanceRoutes(app);

  // Historial de actividad de bots por cliente (se guarda en .agent/bot-activity.json)
  watchActiveProcesses(activeProcesses);
  setClientNameResolver(id => (readAgencyDB().clients || []).find(c => c.id === id)?.businessName || id);
  // Datos públicos para que el navegador suba archivos grandes directo a Cloudinary (igual que Vercel)
  app.get('/api/agency/cloudinary-config', (req, res) => {
    const excludeRaw = String(req.query.exclude || '').trim();
    const excludeClouds = excludeRaw ? excludeRaw.split(',').map(s => s.trim()).filter(Boolean) : [];
    res.json(getPublicCloudinaryConfig(process.env, { excludeClouds }));
  });
  app.post('/api/agency/cloudinary-sign', async (req, res) => {
    const token = getClientTokenFromReq(req);
    const isAdmin = isAdminToken(token) || Boolean(token && await verifyTokenWithCloud(token, req));
    const isClient = !isAdmin && Boolean(token && getClientByToken(token));
    if (!isAdmin && !isClient) {
      return res.status(401).json({ success: false, error: 'Se requiere iniciar sesión para subir archivos.' });
    }
    const wantCloud = String(req.body?.cloudName || '').trim();
    const wantId = String(req.body?.accountId || '').trim();
    const folder = String(req.body?.folder || '').trim();
    const all = getCloudinaryAccounts(process.env);
    const ordered = getOrderedCloudinaryAccounts(process.env);
    const account = (wantCloud ? all.find(a => a.cloudName === wantCloud) : null)
      || (wantId ? all.find(a => a.id === wantId) : null)
      || ordered.find(a => a.apiKey && a.apiSecret);
    if (!account) {
      return res.status(404).json({ success: false, error: 'No hay cuenta de Cloudinary disponible para firma.' });
    }
    const signed = buildSignedUploadParams(account, { folder });
    if (!signed) {
      return res.status(400).json({ success: false, error: 'Esa cuenta no tiene clave configurada para subida firmada.' });
    }
    res.json({ success: true, ...signed });
  });
  // Bandeja "Hoy", seguimiento de interesados, aprobación del cliente y reporte mensual (lógica compartida con Vercel)
  app.get('/api/agency/admin/today', (req, res) => {
    const db = readAgencyDB();
    res.json({ success: true, ...buildTodayInbox(db, { botSummary: summarizeBotActivity({ days: 1 }) }) });
  });
  app.post('/api/agency/admin/leads/:id/contacted', (req, res) => {
    const db = readAgencyDB();
    const lead = recordLeadContact(db, req.params.id, { note: req.body?.note, close: Boolean(req.body?.close), converted: Boolean(req.body?.converted) });
    if (!lead) return res.status(404).json({ success: false, error: 'Interesado no encontrado.' });
    saveAgencyDB(db);
    res.json({ success: true, lead });
  });
  app.get('/api/agency/admin/clients/:id/report', (req, res) => {
    const client = (readAgencyDB().clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, report: buildMonthlyReport(client, { month: String(req.query.month || '') }) });
  });
  app.get('/api/agency/client/report', (req, res) => {
    const client = getClientByToken(getClientTokenFromReq(req));
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    res.json({ success: true, report: buildMonthlyReport(client, { month: String(req.query.month || '') }) });
  });
  app.post('/api/agency/client/posts/:postId/feedback', (req, res) => {
    const db = readAgencyDB();
    const token = getClientTokenFromReq(req);
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    try {
      const post = applyClientFeedback(client, req.params.postId, { action: req.body?.action, comment: req.body?.comment });
      if (req.body?.action === 'changes') addAdminNotification(db, { clientId: client.id, clientName: client.businessName || client.igHandle, type: 'client_changes', message: `Pidió cambios: ${String(post.clientComment || '').slice(0, 200)}` });
      saveAgencyDB(db);
      res.json({ success: true, post });
    } catch (err) {
      res.status(err.status || 500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/bot-activity', (req, res) => {
    const clientId = String(req.query.clientId || '');
    const days = Number(req.query.days) || 7;
    const limit = Number(req.query.limit) || 200;
    res.json({
      success: true,
      runs: getBotActivity({ clientId, days, limit }),
      today: summarizeBotActivity({ days: 1 }),
      period: summarizeBotActivity({ days })
    });
  });

  app.get('/api/agency/admin/chrome-bot-memory', (req, res) => {
    const limit = Number(req.query.limit) || 60;
    res.json({ success: true, ...getBotMemorySummary({ limitEvents: limit }) });
  });

  app.post('/api/agency/admin/chrome-bot-memory/reset', (req, res) => {
    const account = String(req.body?.account || '');
    clearAccountCooldown(account);
    res.json({ success: true, ...getBotMemorySummary({ limitEvents: 60 }) });
  });
  app.use('/api/agency/sync', async (req, res, next) => {
    const t = getClientTokenFromReq(req);
    if (!isAdminToken(t) && !(await verifyTokenWithCloud(t, req))) {
      return res.status(401).json({ success: false, error: 'Admin authentication required' });
    }
    next();
  });

  app.get('/robots.txt', (req, res) => {
    const p = path.join(agencyPublicDir, 'robots.txt');
    if (fs.existsSync(p)) return res.type('text/plain').sendFile(p);
    res.type('text/plain').send('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /client\nDisallow: /api/\n');
  });

  // App instalable (PWA): manifiestos, service worker e íconos KS
  app.get(['/manifest-admin.webmanifest', '/manifest-client.webmanifest'], (req, res) => {
    const p = path.join(agencyPublicDir, path.basename(req.path));
    if (fs.existsSync(p)) return res.type('application/manifest+json').sendFile(p);
    res.status(404).end();
  });
  app.get('/sw.js', (req, res) => {
    const p = path.join(agencyPublicDir, 'sw.js');
    if (!fs.existsSync(p)) return res.status(404).end();
    res.set('Cache-Control', 'no-cache').set('Service-Worker-Allowed', '/').type('application/javascript').sendFile(p);
  });
  app.use('/icons', express.static(path.join(agencyPublicDir, 'icons')));

  app.get('/sitemap.xml', (req, res) => {
    const p = path.join(agencyPublicDir, 'sitemap.xml');
    if (fs.existsSync(p)) return res.type('application/xml').sendFile(p);
    res.status(404).end();
  });

  app.get('/api/agency/bridge/status', (req, res) => {
    res.json({
      success: true,
      connected: true,
      mode: 'local-pc',
      port: 5680,
      botsAvailable: true,
      activeBrowsers: activeBrowsers.size,
      activeBots: Array.from(activeProcesses.entries()).filter(([, v]) => v.status === 'running').length,
      remoteQueueWorkerAuth: process.env.AGENCY_REMOTE_QUEUE_SECRET ? 'AGENCY_REMOTE_QUEUE_SECRET' : (process.env.ADMIN_SESSION_SECRET ? 'ADMIN_SESSION_SECRET (fallback)' : (process.env.ADMIN_PASSWORD ? 'ADMIN_PASSWORD (fallback)' : 'missing')),
      publisherJobs: publisherQueue?.snapshot?.() || [],
      automationJobs: publisherQueue?.snapshot?.() || []
    });
  });

  app.post('/api/agency/bridge/configure-remote-queue', (req, res) => {
    if (!isAdminToken(getClientTokenFromReq(req))) return res.status(401).json({ success: false, error: 'Sesión local no autorizada.' });
    const cloudToken = String(req.body?.cloudToken || '').trim();
    if (!cloudToken || cloudToken.length > 600) return res.status(400).json({ success: false, error: 'Falta el token cloud.' });
    try {
      fs.writeFileSync(path.join(DATA_DIR, 'remote-queue-auth.json'), JSON.stringify({ cloudToken, updatedAt: new Date().toISOString() }, null, 2), { mode: 0o600 });
      res.json({ success: true, message: 'Puente emparejado con la cola cloud.' });
    } catch (error) {
      res.status(500).json({ success: false, error: `No se pudo guardar el emparejamiento: ${error.message}` });
    }
  });

  // Ejecutor reservado al worker del puente local. La nube sólo conserva la
  // cola; las sesiones de Instagram y Playwright permanecen en esta PC.
  app.post('/api/agency/bridge/automation/execute', async (req, res) => {
    const secret = String(process.env.AGENCY_REMOTE_QUEUE_SECRET || process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD || '').trim();
    // Comparación en tiempo constante (con !== se podía adivinar el secreto midiendo cuánto tarda cada respuesta).
    const sha = value => crypto.createHash('sha256').update(String(value)).digest();
    const provided = String(req.headers['x-agency-queue-secret'] || '');
    if (!secret || !provided || !crypto.timingSafeEqual(sha(provided), sha(secret))) {
      return res.status(401).json({ success: false, error: 'Worker no autorizado.' });
    }
    const job = req.body?.job;
    if (!job?.id || !job.clientId) return res.status(400).json({ success: false, error: 'Trabajo inválido.' });
    try {
      if (job.kind === 'voiceover_generate') {
        const port = await findAvailableVoxstudioPort();
        const out = await generateVoiceWithFallback(job.body || {}, port, { forceFree: job.body?.provider === 'free' });
        if (out.status >= 400) return res.status(out.status).json({ success: false, error: out.data?.error || 'No se pudo generar la voz.', result: out.data });
        return res.json({ success: true, result: out.data });
      }
      const db = readAgencyDB();
      const client = (db.clients || []).find(item => item.id === job.clientId);
      if (!client) throw new Error('Cliente no encontrado');
      let result = { clientId: client.id };
      if (job.kind === 'stats_collect' || job.kind === 'instagram_scrape') {
        result = await collectRobustClientInstagramStats(client.id, { preferComposio: false });
      } else if (job.kind === 'publish_post') {
        const post = (client.posts || []).find(item => item.id === job.body?.postId);
        if (!post) throw new Error('Publicación no encontrada');
        if (post.status === 'published') {
          resetPostForRepublish(client, post);
        }
        const spawned = spawnPublisherBotForPost(client, post);
        if (!spawned) {
          saveAgencyDB(db);
          throw new Error(post.lastPublishError || 'El publicador ya está ocupado o no está disponible.');
        }
        saveAgencyDB(db);
        result = { botType: spawned.botType, pid: spawned.pid || null, via: spawned.via || 'browser', client: sanitizeClientForPublic(client) };
      } else if (job.kind === 'dm_round') {
        if (isIgBrowserBotsSuspended()) {
          result = { skipped: true, reason: 'ig_browser_suspended', client: sanitizeClientForPublic(client) };
        } else if (isApiOnlyClient(client)) {
          result = { skipped: true, reason: 'api_only', client: sanitizeClientForPublic(client) };
        } else if (activeProcesses.get(`${client.id}:dm_monitor`)?.status === 'running') {
          result = { skipped: true, reason: 'already_running', client: sanitizeClientForPublic(client) };
        } else {
          const spawned = launchDmMonitorForClient(client, 'solicitud remota en cola');
          if (!spawned) throw new Error('No se pudo iniciar la ronda DM (falta dm-monitor.mjs).');
          result = { ...spawned, client: sanitizeClientForPublic(readAgencyDB().clients.find(item => item.id === client.id)) };
        }
      } else if (job.kind === 'send_dm') {
        if (isIgBrowserBotsSuspended()) {
          throw new Error('Bots de Instagram en el navegador suspendidos: envío de DMs por navegador desactivado.');
        }
        if (isApiOnlyClient(client)) {
          throw new Error('Modo Solo API (Meta) activo: envío de DMs por navegador desactivado para evitar alertas de bot.');
        }
        const username = String(job.body?.username || '').replace(/^@/, '').trim();
        const message = String(job.body?.message || '').trim();
        if (!username || !message) throw new Error('Faltan destinatario o mensaje.');
        const cfg = resolveClientBrowserConfig(client);
        if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
        const key = `${client.id}:ig_dm`;
        const child = spawn('node', [path.join(__dirname, 'ig-dm.mjs'), `--user=${username}`, `--message=${message}`, `--account=${client.igHandle}`, `--client-id=${client.id}`, `--profile-dir=${cfg.profileDir}`, `--session-file=${cfg.sessionFile}`, ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []), ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : [])], { cwd: __dirname, env: { ...process.env, IG_ACCOUNT: client.igHandle } });
        activeProcesses.set(key, { pid: child.pid, status: 'running', startedAt: new Date().toISOString(), logs: [`📨 DM remoto en cola para @${username} desde @${client.igHandle}...`] });
        child.stdout.on('data', d => appendLog(key, d.toString().trim()));
        child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
        child.on('close', code => { const proc = activeProcesses.get(key); if (proc) proc.status = code === 0 ? 'completed' : 'error'; });
        result = { pid: child.pid, client: sanitizeClientForPublic(readAgencyDB().clients.find(item => item.id === client.id)) };
      } else if (job.kind === 'avatar_generate') {
        let status = 200;
        let data = null;
        const fakeRes = { status(code) { status = code; return this; }, json(payload) { data = payload; return this; } };
        await avatarGenerateHandler({ params: { id: client.id }, body: job.body || {} }, fakeRes);
        if (status >= 400 || !data?.success) throw new Error(data?.error || 'No se pudo iniciar el bot de Gemini Avatar.');
        result = { ...data, clientId: client.id };
      } else if (job.kind === 'clone_generate') {
        let status = 200;
        let data = null;
        const fakeRes = { status(code) { status = code; return this; }, json(payload) { data = payload; return this; } };
        await cloneGenerateHandler({ params: { id: client.id }, body: job.body || {} }, fakeRes);
        if (status >= 400 || !data?.success) throw new Error(data?.error || 'No se pudo iniciar el bot de MI clon.');
        result = { ...data, clientId: client.id };
      } else if (job.kind === 'tiktok_publish') {
        const post = (client.posts || []).find(item => item.id === job.body?.postId) || (client.posts || []).find(item => item.type === 'reel' && item.mediaUrl);
        if (!post) throw new Error('Reel no encontrado');
        const spawned = spawnTikTokPublisherForPost(client, post);
        if (!spawned) throw new Error('TikTok ya está ocupado o no está disponible.');
        result = { ...spawned, client: sanitizeClientForPublic(client) };
      } else {
        throw new Error(`Tipo de automatización no soportado: ${job.kind}`);
      }
      res.json({ success: true, result });
    } catch (error) {
      res.status(500).json({ success: false, error: error.message });
    }
  });

  app.get('/api/agency/sync/export', (req, res) => {
    const db = readAgencyDB();
    const { agencyProspects, agencyProspectRuns, factoryLibrary, ...syncDb } = db || {};
    res.json({ success: true, db: syncDb });
  });

  app.post('/api/agency/sync/import', (req, res) => {
    if (!req.body?.db || !Array.isArray(req.body.db.clients)) {
      return res.status(400).json({ success: false, error: 'Invalid sync payload' });
    }
    const existing = readAgencyDB();
    const incoming = req.body.db;
    const localMap = new Map((existing.clients || []).map(c => [c.id, c]));
    // El estado de TikTok lo escribe el bot en esta PC: una copia vieja de la nube no debe
    // devolver un reel ya publicado a "pendiente" (se publicaría dos veces).
    const TT_RANK = { pending: 0, retry: 1, running: 2, needs_login: 2, error: 3, published: 4 };
    const mergeTikTokState = (localC, c) => {
      const localPosts = new Map((localC?.posts || []).map(p => [p.id, p]));
      for (const p of c.posts || []) {
        const lt = localPosts.get(p.id)?.tiktok;
        if (!lt) continue;
        const keepLocal = !p.tiktok
          || (Number(lt.attempts) || 0) > (Number(p.tiktok.attempts) || 0)
          || (TT_RANK[lt.state] ?? 0) > (TT_RANK[p.tiktok.state] ?? 0);
        if (keepLocal) p.tiktok = { ...lt, enabled: p.tiktok ? p.tiktok.enabled !== false : lt.enabled };
      }
      const lAcc = localC?.socialAccounts?.tiktok;
      const cAcc = c.socialAccounts?.tiktok;
      if (lAcc?.checkedAt && (!cAcc?.checkedAt || lAcc.checkedAt > cAcc.checkedAt)) {
        c.socialAccounts = { ...(c.socialAccounts || {}), tiktok: { ...(cAcc || {}), connected: lAcc.connected, checkedAt: lAcc.checkedAt } };
      }
    };
    // Clientes eliminados: nunca vuelven por sincronización
    const deletedIds = new Set([...(existing.deletedClientIds || []), ...(incoming.deletedClientIds || [])]);
    incoming.deletedClientIds = [...deletedIds];
    incoming.clients = incoming.clients.filter(c => !deletedIds.has(c.id)).map(c => {
      const localC = localMap.get(c.id);
      if (localC) mergeTikTokState(localC, c);
      const localTs = localC?.nicheDossier?.updatedAt || '';
      const incTs = c.nicheDossier?.updatedAt || '';
      const keptDossier = (!incTs && localC?.nicheDossier) || (localTs > incTs) ? localC.nicheDossier : (c.nicheDossier || localC?.nicheDossier || null);
      const metaTs = (m) => {
        const raw = m?.connectedAt || m?.refreshedAt || m?.updatedAt;
        return raw ? (Date.parse(raw) || 0) : 0;
      };
      const discAt = [localC?.metaInstagramDisconnectedAt, c.metaInstagramDisconnectedAt].filter(Boolean).sort().pop() || '';
      const discTs = discAt ? (Date.parse(discAt) || 0) : 0;
      const metaCandidates = [localC?.metaInstagram, c.metaInstagram].filter(m => m?.accessToken && (discTs === 0 || metaTs(m) >= discTs));
      const keptMeta = metaCandidates.sort((a, b) => metaTs(b) - metaTs(a))[0] || (c.metaInstagram || localC?.metaInstagram || null);
      const metaExplicitlyDisconnected = discTs > 0 && metaCandidates.length === 0;
      const socTs = (x) => Date.parse(x?.socialAccountsUpdatedAt || 0) || 0;
      const keepLocalSoc = Boolean(localC) && socTs(localC) > socTs(c);
      const socWinner = keepLocalSoc ? localC : c;
      const socUpdatedAt = [localC?.socialAccountsUpdatedAt, c.socialAccountsUpdatedAt].filter(Boolean).sort().pop();
      const merged = {
        ...localC,
        ...c,
        ...(keptDossier ? { nicheDossier: keptDossier } : {}),
        ...(discAt ? { metaInstagramDisconnectedAt: discAt } : {}),
        ...(socUpdatedAt ? {
          igHandle: socWinner.igHandle,
          ...(socWinner.socialAccounts ? { socialAccounts: { ...socWinner.socialAccounts } } : {}),
          ...(socWinner.storyAutoOverlays !== undefined ? { storyAutoOverlays: socWinner.storyAutoOverlays } : {}),
          ...(socWinner.igHandle ? { sessionFile: `instagram_auth_${socWinner.igHandle}.json` } : {}),
          socialAccountsUpdatedAt: socUpdatedAt
        } : {}),
        ...((localC?.autoContentConfig || c.autoContentConfig) ? {
          autoContentConfig: (Date.parse(localC?.autoContentConfig?.updatedAt || 0) || 0) >= (Date.parse(c.autoContentConfig?.updatedAt || 0) || 0)
            ? { ...(c.autoContentConfig || {}), ...(localC?.autoContentConfig || {}) }
            : { ...(localC?.autoContentConfig || {}), ...(c.autoContentConfig || {}) }
        } : {}),
        billing: mergeBilling(localC?.billing, c.billing),
        ...(localC?.ads || c.ads ? { ads: mergeAds(localC?.ads, c.ads) } : {}),
        token: c.token || localC?.token,
        passwordHash: c.passwordHash || localC?.passwordHash,
        browserProfileDir: localC?.browserProfileDir || c.browserProfileDir || `.agent/browser-profiles/${c.id}`,
        sessionFile: (socUpdatedAt && socWinner.igHandle)
          ? `instagram_auth_${socWinner.igHandle}.json`
          : (localC?.sessionFile || c.sessionFile || `instagram_auth_${c.igHandle}.json`)
      };
      if (localC && socUpdatedAt && merged.socialAccounts) {
        const lTt = localC.socialAccounts?.tiktok;
        const cTt = c.socialAccounts?.tiktok;
        const bestTt = String(lTt?.checkedAt || '') >= String(cTt?.checkedAt || '') ? lTt : cTt;
        if (bestTt?.checkedAt) {
          merged.socialAccounts.tiktok = { ...(merged.socialAccounts.tiktok || {}), connected: bestTt.connected, checkedAt: bestTt.checkedAt };
        }
      }
      if (metaExplicitlyDisconnected) {
        delete merged.metaInstagram;
        merged.metaInstagramConnected = false;
      } else {
        if (keptMeta) merged.metaInstagram = keptMeta;
        if (keptMeta?.accessToken || localC?.metaInstagramConnected || c.metaInstagramConnected) {
          merged.metaInstagramConnected = true;
        }
      }
      // Publicaciones y material borrados en cualquiera de las dos copias: no vuelven con una copia vieja
      applyPostTombstones(merged, localC);
      applyUploadTombstones(merged, localC);
      return merged;
    });
    // Clientes que solo están en la PC no se pierden: borrar es solo con deletedClientIds
    const incomingIds = new Set(incoming.clients.map(c => c.id));
    for (const c of existing.clients || []) if (c?.id && !incomingIds.has(c.id) && !deletedIds.has(c.id)) incoming.clients.push(c);
    incoming.notifications = mergeNotificationLists(existing.notifications, incoming.notifications, 100);
    incoming.quotes = mergeQuotes(existing.quotes, incoming.quotes);
    // Se conservan las claves que el sync no trae (ajustes, prospectos de la agencia, biblioteca, etc.)
    // y solo se fusiona factoryLibrary si viene en el payload.
    if (incoming.agencyProspects === undefined || (Array.isArray(incoming.agencyProspects) && incoming.agencyProspects.length === 0)) {
      delete incoming.agencyProspects;
    }
    if (incoming.agencyProspectRuns === undefined || (Array.isArray(incoming.agencyProspectRuns) && incoming.agencyProspectRuns.length === 0)) {
      delete incoming.agencyProspectRuns;
    }
    const mergedFactoryLib = incoming.factoryLibrary
      ? mergeFactoryLibraries(existing.factoryLibrary, incoming.factoryLibrary)
      : existing.factoryLibrary;
    const { factoryLibrary: _ignoredLib, ...incomingRest } = incoming;
    saveAgencyDB({ ...existing, ...incomingRest, factoryLibrary: mergedFactoryLib });
    res.json({ success: true, clientsCount: incoming.clients.length });
  });

  // Servir archivos estáticos del portal, subidas de clientes, producciones por perfil y Fábrica de Reels
  app.use('/agency-assets', express.static(agencyAssetsDir));
  app.use('/agency-uploads', (req, res, next) => {
    const token = getClientTokenFromReq(req);
    const clientId = path.basename(String(req.path || '').split('/')[1] || '');
    const client = readAgencyDB().clients.find(item => item.id === clientId);
    if (!client || (client.token !== token && !isAdminToken(token))) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    next();
  }, express.static(CLIENT_UPLOADS_DIR));
  app.use('/media/profiles', (req, res, next) => {
    const token = getClientTokenFromReq(req);
    const slug = path.basename(String(req.path || '').split('/')[1] || '');
    const client = readAgencyDB().clients.find(item => getClientProfileSlug(item) === slug);
    if (!client || (client.token !== token && !isAdminToken(token))) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    next();
  }, express.static(PROFILE_MEDIA_ROOT));
  if (fs.existsSync(fabricaReelsDir)) {
    app.use('/fabrica-de-reels', express.static(fabricaReelsDir));
    const hfDir = path.join(fabricaReelsDir, 'hyperframes-projects');
    const hfPreviewDir = path.join(hfDir, 'preview');
    const hfRendersDir = path.join(hfDir, 'renders');
    const activeRenderJobs = new Set();
    const MAX_CONCURRENT_RENDERS = Math.max(1, Math.min(5, Number(process.env.MAX_CONCURRENT_RENDERS) || 2));
    let renderQueue;
    app.use('/hyperframes-projects', express.static(hfDir));

    // MP4 y carpetas de trabajo de más de 7 días, y vistas previas HTML de más de 1 día (se crean una por clic y
    // pueden traer imágenes en base64): sin esto el disco se llena con el puente corriendo semanas.
    const cleanupOldRenders = () => {
      const now = Date.now();
      const sweep = (dir, maxAgeMs, accept) => {
        if (!fs.existsSync(dir)) return;
        for (const name of fs.readdirSync(dir)) {
          const file = path.join(dir, name);
          try {
            const st = fs.statSync(file);
            if (!accept(name, st) || now - st.mtimeMs < maxAgeMs) continue;
            if (st.isDirectory()) fs.rmSync(file, { recursive: true, force: true });
            else fs.unlinkSync(file);
          } catch {}
        }
      };
      sweep(hfRendersDir, 7 * 24 * 60 * 60 * 1000, (name, st) => name.endsWith('.mp4') || st.isDirectory());
      sweep(hfPreviewDir, 24 * 60 * 60 * 1000, name => name.startsWith('preview-') && name.endsWith('.html'));
    };

    const getHfBin = () => {
      const p = path.join(fabricaReelsDir, 'node_modules', '.bin', 'hyperframes');
      return fs.existsSync(p) ? p : '';
    };
    const getHfFfmpeg = () => {
      if (process.env.HYPERFRAMES_FFMPEG_PATH && fs.existsSync(process.env.HYPERFRAMES_FFMPEG_PATH)) {
        return process.env.HYPERFRAMES_FFMPEG_PATH;
      }
      const p = path.join(fabricaReelsDir, 'node_modules', 'ffmpeg-static', 'ffmpeg');
      return fs.existsSync(p) ? p : '';
    };
    const parseHfQuality = spec => {
      const m = String(spec || '1080x1920@30').match(/^(\d+)x(\d+)@(\d+)$/);
      return { width: m ? Number(m[1]) : 1080, height: m ? Number(m[2]) : 1920, fps: m ? Number(m[3]) : 30 };
    };

    const runHyperframesJob = async ({ input, safeBase, uniqueName }) => {
      const startedAt = Date.now();
      const { width, height, fps } = parseHfQuality(input.quality);
      cleanupOldRenders();
      // Carpeta propia por trabajo: con el nombre base compartido, dos renders de "reel-001" a la vez se pisaban el HTML.
      const jobDir = path.join(hfRendersDir, `.job-${uniqueName.replace(/\.mp4$/i, '')}`);
      const htmlPath = path.join(jobDir, 'index.html');
      const mp4Path = path.join(hfRendersDir, uniqueName);
      fs.mkdirSync(jobDir, { recursive: true });
      const renderHtml = input.engine === 'scenes'
        ? buildSceneReelHtml({ ...input, width, height, isPreview: false })
        : buildHyperframesHtml({ ...input, width, height, isPreview: false });
      fs.writeFileSync(htmlPath, renderHtml, 'utf8');
      activeRenderJobs.add(uniqueName);
      try {
        const bin = getHfBin();
        if (!bin) throw new Error('HyperFrames no está instalado. Ejecuta `npm install` dentro de "fabrica de reels".');
        const env = { ...process.env, HYPERFRAMES_TELEMETRY: '0' };
        const ffmpegBin = getHfFfmpeg();
        if (ffmpegBin) env.HYPERFRAMES_FFMPEG_PATH = ffmpegBin;
        const args = ['render', '-c', htmlPath, '-o', mp4Path, '--fps', String(fps), '--quality', width >= 1080 ? 'high' : 'standard'];
        const renderTimeoutMs = Math.max(60_000, Number(process.env.HYPERFRAMES_RENDER_TIMEOUT_MS) || 20 * 60_000);
        await new Promise((resolve, reject) => {
          const child = spawn(bin, args, { cwd: fabricaReelsDir, env, stdio: ['ignore', 'pipe', 'pipe'] });
          // Solo se guarda la cola de la salida (para el mensaje de error): un render largo no acumula megas en memoria.
          let out = '';
          let err = '';
          let timedOut = false;
          const keepTail = (buf, d) => (buf + d.toString()).slice(-8_000);
          child.stdout.on('data', d => { out = keepTail(out, d); });
          child.stderr.on('data', d => { err = keepTail(err, d); });
          // Un render colgado (Chrome headless trabado) ocupaba su lugar en la cola para siempre.
          const killTimer = setTimeout(() => {
            timedOut = true;
            child.kill('SIGTERM');
            setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 10_000).unref?.();
          }, renderTimeoutMs);
          child.on('error', error => { clearTimeout(killTimer); reject(error); });
          child.on('close', code => {
            clearTimeout(killTimer);
            if (timedOut) return reject(new Error(`HyperFrames superó ${Math.round(renderTimeoutMs / 60_000)} min y se cortó.`));
            return code === 0 ? resolve() : reject(new Error((err || out || `HyperFrames salió con código ${code}`).trim().split('\n').slice(-6).join(' | ')));
          });
        });
        if (!fs.existsSync(mp4Path)) throw new Error('HyperFrames terminó sin crear el MP4.');
        return {
          success: true,
          filename: `${safeBase}.mp4`,
          storedFilename: uniqueName,
          downloadUrl: `/api/hyperframes/download/${encodeURIComponent(uniqueName)}?name=${encodeURIComponent(`${safeBase}.mp4`)}`,
          size: fs.statSync(mp4Path).size,
          durationMs: Date.now() - startedAt,
          theme: resolveTheme(input.theme, input.style)
        };
      } finally {
        activeRenderJobs.delete(uniqueName);
        try { fs.rmSync(jobDir, { recursive: true, force: true }); } catch {}
      }
    };

    const readEnvKeyFromFile = (file, key) => {
      if (!fs.existsSync(file)) return '';
      try {
        const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).find(row => row.trim().startsWith(`${key}=`));
        if (!line) return '';
        return line.slice(line.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
      } catch { return ''; }
    };

    const getReelsGeminiKey = () => {
      for (const key of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY']) {
        if (process.env[key]) return process.env[key].trim();
      }
      const candidates = [
        '/home/biurato/Documentos/tradeshare/trade-share/aurora-os/.env.aurora',
        '/home/biurato/Documentos/tradeshare/trade-share/.env.local',
        '/home/biurato/Documentos/tradeshare/trade-share/.env',
        path.resolve(__dirname, '..', 'aurora-os', '.env.aurora'),
        path.resolve(__dirname, '..', '.env.local'),
        path.resolve(__dirname, '..', '.env'),
        path.join(__dirname, '.env.local'),
        path.join(__dirname, '.env')
      ];
      for (const file of candidates) {
        for (const key of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY']) {
          const val = readEnvKeyFromFile(file, key);
          if (val) return val;
        }
      }
      return '';
    };

    const REELS_THEMES_MAP = {
      marketing: 'Marketing digital y ventas',
      trading: 'Trading y gestión de riesgo',
      dinero: 'Dinero personal y finanzas diarias',
      ia: 'IA y automatización de negocios',
      emprendimiento: 'Emprendimiento y clientes',
      productividad: 'Productividad y hábitos de alto impacto',
      creadores: 'Creación de contenido y crecimiento en redes',
      finanzas: 'Educación financiera práctica',
      psicologia: 'Psicología, mentalidad y hábitos',
      tendencias: 'Tendencias virales 2026',
      estetica: 'Estética, belleza y cuidado personal',
      gastronomia: 'Gastronomía, restaurantes y locales',
      fitness: 'Salud, entrenamiento y fitness',
      inmobiliaria: 'Inmobiliaria y bienes raíces',
      'saludo-hora': 'Saludo interactivo según la hora del día',
      'buenos-dias': 'Buenos días motivador e interactivo',
      'buenas-tardes': 'Buenas tardes cercano e interactivo',
      'buenas-noches': 'Buenas noches reflexivo e interactivo'
    };

    /* ───────────── VoxStudio (voz en off) ───────────── */
    let cachedVoxPort = null;
    const findVoxstudioPort = async () => {
      if (cachedVoxPort) return cachedVoxPort;
      const candidates = [Number(process.env.VOXSTUDIO_PORT) || 0, 3000, 3001, 3002, 3003, 3004, 3005, 3006].filter(Boolean);
      for (const port of candidates) {
        try {
          const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) });
          if (r.ok) { cachedVoxPort = port; return port; }
        } catch { /* probar el siguiente puerto */ }
      }
      return null;
    };

    app.get('/api/hyperframes/status', async (req, res) => {
      res.json({
        success: true,
        geminiReady: Boolean(getReelsGeminiKey()),
        hyperframesReady: Boolean(getHfBin()),
        ffmpegStaticReady: Boolean(getHfFfmpeg()),
        voiceoverReady: Boolean(await findVoxstudioPort()),
        activeRenderJobs: activeRenderJobs.size,
        renderJobs: renderQueue?.snapshot?.() || [],
        hyperframesThemes: HYPERFRAMES_THEMES
      });
    });

    app.get('/api/voiceover/status', async (req, res) => {
      // Aunque VoxStudio esté cerrado o Gemini sin cuota, hay voz gratis de respaldo (Microsoft): el panel queda usable
      const port = await findVoxstudioPort();
      const cooling = geminiCoolingDown();
      if (!port) return res.json({ success: true, online: true, port: null, provider: 'free', fallbackOnly: true, message: 'VoxStudio no está abierto: se usan voces gratis de Microsoft.' });
      try {
        const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2000) });
        const data = await r.json().catch(() => ({}));
        res.json({ success: true, online: true, port, hasApiKey: Boolean(data.hasApiKey), model: data.model || 'gemini-3.8-flash-tts', provider: cooling ? 'free' : 'gemini', geminiCoolingUntil: cooling?.until || null, freeFallback: true });
      } catch (err) {
        cachedVoxPort = null;
        res.json({ success: true, online: true, port: null, provider: 'free', fallbackOnly: true, message: err.message });
      }
    });

    // Gemini primero; si no hay cuota, está saturado o VoxStudio no está abierto → voz gratis de Microsoft (free-tts.mjs)
    app.post('/api/voiceover/generate', async (req, res) => {
      const input = req.body || {};
      const port = await findVoxstudioPort();
      const out = await generateVoiceWithFallback(input, port, { forceFree: input.provider === 'free' });
      if (out.status >= 500 && port) cachedVoxPort = null;
      res.status(out.status).json(out.data);
    });

    app.post('/api/hyperframes/add-audio', async (req, res) => {
      const safe = path.basename(String(req.body?.storedFilename || ''));
      if (!safe || !safe.endsWith('.mp4')) return res.status(400).json({ error: 'Falta storedFilename del render ya generado.' });
      const videoPath = path.resolve(hfRendersDir, safe);
      if (!videoPath.startsWith(hfRendersDir + path.sep) || !fs.existsSync(videoPath)) {
        return res.status(404).json({ error: 'No encuentro ese render. Volvé a renderizar el MP4 primero.' });
      }
      const audioDataUrl = String(req.body?.audioUrl || req.body?.audioBase64 || '');
      const cleanBase64 = audioDataUrl.replace(/^data:[^;]+;base64,/, '');
      if (!cleanBase64) return res.status(400).json({ error: 'Falta el audio (audioUrl en base64) de la voz en off.' });
      const tmpId = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      const audioPath = path.join(hfRendersDir, `.vo-${tmpId}.wav`);
      const outName = safe.replace(/\.mp4$/i, '') + '-voz.mp4';
      const outPath = path.join(hfRendersDir, outName);
      try {
        fs.writeFileSync(audioPath, Buffer.from(cleanBase64, 'base64'));
        await new Promise((resolve, reject) => {
          const ffmpegBin = getHfFfmpeg() || 'ffmpeg';
          const args = ['-y', '-i', videoPath, '-i', audioPath, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', outPath];
          const child = spawn(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
          let err = '';
          child.stderr.on('data', d => { err += d.toString(); });
          child.on('error', reject);
          child.on('close', code => (code === 0 && fs.existsSync(outPath)) ? resolve() : reject(new Error((err || `ffmpeg salió con código ${code}`).trim().split('\n').slice(-6).join(' | '))));
        });
        res.json({
          success: true,
          storedFilename: outName,
          filename: outName,
          downloadUrl: `/api/hyperframes/download/${encodeURIComponent(outName)}?name=${encodeURIComponent(outName)}`,
          size: fs.statSync(outPath).size
        });
      } catch (err) {
        res.status(500).json({ error: `No se pudo mezclar la voz en off con ffmpeg: ${err.message}` });
      } finally {
        try { if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath); } catch {}
      }
    });

    app.post('/api/video/normalize', express.raw({ type: () => true, limit: '500mb' }), async (req, res) => {
      const buffer = Buffer.isBuffer(req.body) ? req.body : (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.alloc(0));
      if (!buffer.length) return res.status(400).json({ error: 'Video vacío.' });
      const rawName = decodeURIComponent(String(req.headers['x-filename'] || 'reel.webm')).replace(/[^a-zA-Z0-9._-]/g, '_');
      const rawExt = path.extname(rawName) || '.webm';
      const tmpId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      fs.mkdirSync(HF_RENDERS_DIR, { recursive: true });
      const inPath = path.join(HF_RENDERS_DIR, `.norm-in-${tmpId}${rawExt}`);
      const outPath = path.join(HF_RENDERS_DIR, `.norm-out-${tmpId}.mp4`);
      try {
        fs.writeFileSync(inPath, buffer);
        const result = await ensureInstagramMp4(inPath, { outPath, normalize: true, preset: 'fast', crf: 20 });
        const finalPath = result.path && fs.existsSync(result.path) ? result.path : inPath;
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Length', String(fs.statSync(finalPath).size));
        res.setHeader('X-Normalized', result.converted ? '1' : '0');
        const stream = fs.createReadStream(finalPath);
        stream.on('error', () => { try { res.end(); } catch {} });
        stream.on('close', () => {
          try { fs.unlinkSync(inPath); } catch {}
          try { fs.unlinkSync(outPath); } catch {}
        });
        stream.pipe(res);
      } catch (err) {
        try { fs.unlinkSync(inPath); } catch {}
        try { fs.unlinkSync(outPath); } catch {}
        res.status(500).json({ error: `No se pudo normalizar el video: ${err.message}` });
      }
    });

    // La ruta /api/generate-ideas se maneja abajo de forma unificada en handleFactoryIdeas.

    app.post('/api/hyperframes/preview', (req, res) => {
      try {
        const input = req.body || {};
        const { width, height } = parseHfQuality(input.quality);
        const html = input.engine === 'scenes'
          ? buildSceneReelHtml({ ...input, width, height, isPreview: true })
          : buildHyperframesHtml({ ...input, width, height, isPreview: true });
        fs.mkdirSync(hfPreviewDir, { recursive: true });
        const previewName = `preview-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.html`;
        fs.writeFileSync(path.join(hfPreviewDir, previewName), html, 'utf8');
        res.json({
          success: true,
          theme: resolveTheme(input.theme, input.style),
          previewUrl: `/hyperframes-projects/preview/${previewName}`
        });
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });

    app.post('/api/hyperframes/render', async (req, res) => {
      const bin = getHfBin();
      if (!bin) {
        return res.status(503).json({ error: 'HyperFrames no está instalado. Ejecuta `npm install` dentro de "fabrica de reels".' });
      }
      const input = req.body || {};
      cleanupOldRenders();
      const safeBase = String(input.filename || `reel-${String((Number(input.reelIndex) || 0) + 1).padStart(3, '0')}`)
        .replace(/\.mp4$/i, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 64) || 'reel-001';
      const uniqueName = `${safeBase}-${Date.now().toString(36)}.mp4`;
      const job = renderQueue.enqueue('render_hyperframes', { input, safeBase, uniqueName }, {
        idempotencyKey: `render:${uniqueName}`,
        maxAttempts: 1
      });
      try {
        const result = await renderQueue.waitFor(job.id);
        return res.json(result);
      } catch (error) {
        const current = renderQueue.get(job.id);
        if (current && ['queued', 'running', 'retrying'].includes(current.status)) {
          return res.status(202).json({ success: false, queued: true, jobId: job.id, statusUrl: `/api/hyperframes/jobs/${encodeURIComponent(job.id)}`, error: error.message });
        }
        return res.status(500).json({ error: `Error al renderizar con HyperFrames: ${error.message}` });
      }
    });

    app.get('/api/hyperframes/jobs/:id', (req, res) => {
      const job = renderQueue?.get(req.params.id);
      if (!job) return res.status(404).json({ success: false, error: 'Trabajo no encontrado.' });
      res.json({ success: true, job });
    });

    app.get('/api/hyperframes/download/:file', (req, res) => {
      const safe = path.basename(req.params.file || '');
      if (!safe || !safe.endsWith('.mp4')) return res.status(400).send('Invalid filename');
      const target = path.resolve(hfRendersDir, safe);
      if (!target.startsWith(hfRendersDir + path.sep) || !fs.existsSync(target)) {
        return res.status(404).send('Render not found');
      }
      const outName = path.basename(String(req.query.name || safe)).replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${outName}"`);
      res.setHeader('Cache-Control', 'no-store');
      fs.createReadStream(target).pipe(res);
    });

    renderQueue = new PersistentJobQueue({
      filePath: path.join(DATA_DIR, 'render-jobs.json'),
      concurrency: MAX_CONCURRENT_RENDERS,
      handler: async job => {
        if (job.type !== 'render_hyperframes') return null;
        return runHyperframesJob(job.payload);
      }
    });
    renderQueue.start();
  }

  // Rutas HTML limpias
  app.get('/agency', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'index.html'));
  });
  app.get('/portal', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'index.html'));
  });
  app.get('/client', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'client.html'));
  });
  app.get('/client/*', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'client.html'));
  });
  app.get('/admin', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'admin.html'));
  });
  app.get('/admin/*', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'admin.html'));
  });
  app.get('/soporte', (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'soporte.html'));
  });
  // Landing de cada sector (/servicios/tienda-online, /servicios/community-manager, ...)
  app.get(['/servicios', '/servicios/*'], (req, res) => {
    res.sendFile(path.join(agencyPublicDir, 'servicios.html'));
  });

  // Endpoint público para fuente / tema global del sitio
  app.get('/api/agency/theme', (req, res) => {
    const db = readAgencyDB();
    res.json({
      success: true,
      fontPreset: db.settings?.fontPreset || 'classic',
      botStaggerMinutes: db.settings?.botStaggerMinutes ?? 5
    });
  });

  // ── 1. PUBLIC PORTAL & QUOTES ──────────────────────────────────────────
  app.get('/api/agency/pricing-config', (req, res) => {
    const db = readAgencyDB();
    res.json({
      success: true,
      config: getEffectivePricingConfig(db),
      services: getEffectiveServicesCatalog(db).filter(s => s.visible)
    });
  });

  app.post('/api/agency/quotes/calculate', (req, res) => {
    const db = readAgencyDB();
    const pricing = calculateQuotePrice(req.body || {}, getEffectivePricingConfig(db));
    res.json({ success: true, pricing });
  });

  app.post('/api/agency/quotes', (req, res) => {
    try {
      const payload = req.body || {};
      if (!payload.email || !payload.businessName || String(payload.password || '').length < 12) {
        return res.status(400).json({ success: false, error: 'Email, businessName y una contraseña de al menos 12 caracteres son requeridos.' });
      }
      if (payload.acceptImmediately === false) {
        const db = readAgencyDB();
        const pricing = calculateQuotePrice(payload.plan || {}, getEffectivePricingConfig(db));
        const quote = {
          id: `quo_${Date.now().toString(36)}`,
          businessName: payload.businessName,
          email: payload.email,
          igHandle: payload.igHandle || '',
          pricing,
          status: 'pending',
          createdAt: new Date().toISOString()
        };
        db.quotes.unshift(quote);
        addAdminNotification(db, {
          clientId: null,
          clientName: payload.businessName,
          type: 'new_quote',
          message: `Nueva solicitud de presupuesto de ${payload.businessName} (US$ ${pricing.totalUSD}/mes).`
        });
        saveAgencyDB(db);
        return res.json({ success: true, quote, pricing });
      }

      // Aceptación inmediata: crea usuario, perfil aislado y objetivos
      const result = createClientFromQuote(payload);
      return res.json({ success: true, ...result });
    } catch (err) {
      console.error('[AGENCY] Error en /api/agency/quotes:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ── 2. CLIENT AUTH & PANEL ─────────────────────────────────────────────
  app.post('/api/agency/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    const auth = authenticateClient(email, password);
    if (!auth) {
      return res.status(401).json({ success: false, error: 'Credenciales inválidas / Credenciais inválidas' });
    }
    res.json({ success: true, ...auth });
  });

  app.get('/api/agency/client/instagram/credential-key', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    try {
      const key = getCredentialPublicKey();
      res.json({ success: true, available: Boolean(key.spki), ...key, saved: Boolean(client.igCredential?.data), savedAt: client.igCredential?.savedAt || null, crossPost: client.crossPost || null, publishMode: client.igPublishMode || 'auto' });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
  });

  const igHandleVerifyCache = new Map();
  const IG_HANDLE_CACHE_TTL_MS = 10 * 60_000;

  function normalizeCleanIgHandle(raw) {
    return String(raw || '').trim().replace(/^@+/, '').trim();
  }

  function isValidIgHandleFormat(raw) {
    const s = String(raw || '').trim();
    if (!s || /@/.test(s)) return false;
    if (/^\d+$/.test(s)) return false;
    if (!/^[a-zA-Z0-9._]{1,30}$/.test(s)) return false;
    if (s.startsWith('.') || s.endsWith('.') || s.includes('..')) return false;
    return true;
  }

  function canClientPublishOrAutomate(client, { forPublishing = false } = {}) {
    const hasApi = Boolean(client?.metaInstagram?.accessToken || client?.metaInstagramConnected || client?.composioConnected);
    const hasCred = Boolean(client?.igCredential?.data);
    if (!client || !normalizeCleanIgHandle(client.igHandle) || (!hasApi && !hasCred)) {
      return { ready: false, reason: 'Sin API oficial conectada ni clave de Instagram cargada' };
    }
    if (forPublishing && (isIgBrowserBotsSuspended() || (client.igPublishMode || 'auto') === 'api') && !hasApi) {
      return { ready: false, reason: 'API oficial de Meta pendiente de conexión' };
    }
    return { ready: true, reason: '' };
  }

  function isValidInstagramOAuthUrl(rawUrl) {
    const s = String(rawUrl || '').trim();
    if (!s || s.length > 2500) return false;
    try {
      const parsed = new URL(s);
      return Boolean(
        parsed.protocol === 'https:' &&
        parsed.hostname === 'www.instagram.com' &&
        parsed.pathname === '/oauth/authorize' &&
        parsed.searchParams.get('client_id') &&
        parsed.searchParams.get('redirect_uri') &&
        parsed.searchParams.get('response_type') === 'code'
      );
    } catch {
      return false;
    }
  }

  function decodeHtmlEntitiesBasic(str) {
    return String(str || '')
      .replace(/&#0*64;|&#x0*40;/gi, '@')
      .replace(/&#x2022;|&#8226;/gi, '•')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#0*39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
  }

  function parseIgProfileFromHtml(html, clean) {
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const handleRe = new RegExp(`\\(@${escaped}\\)`, 'i');
    const titleMatch = /<title[^>]*>([^<]+)<\/title>/i.exec(html);
    const ogTitleMatch = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(html)
      || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i.exec(html);
    const candidates = [titleMatch?.[1], ogTitleMatch?.[1]].filter(Boolean).map(decodeHtmlEntitiesBasic);
    for (const text of candidates) {
      if (handleRe.test(text)) {
        const fullName = text.split(/\s*\(@/i)[0].trim();
        return { validFormat: true, exists: true, username: clean, fullName, verifiedVia: 'ig_html' };
      }
    }
    const ogUrlMatch = /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i.exec(html)
      || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:url["']/i.exec(html);
    if (ogUrlMatch?.[1] && new RegExp(`^https?://(?:www\\.)?instagram\\.com/${escaped}/?(?:[?#]|$)`, 'i').test(decodeHtmlEntitiesBasic(ogUrlMatch[1]).trim())) {
      return { validFormat: true, exists: true, username: clean, fullName: '', verifiedVia: 'ig_html' };
    }
    return null;
  }

  async function verifyInstagramHandle(rawHandle, { db = null } = {}) {
    const clean = normalizeCleanIgHandle(rawHandle);
    if (!isValidIgHandleFormat(clean)) {
      return {
        validFormat: false,
        exists: false,
        username: clean,
        error: 'El usuario de Instagram solo puede tener letras, números, puntos y guiones bajos (sin espacios, emails ni teléfono).'
      };
    }
    const cacheKey = clean.toLowerCase();
    const cached = igHandleVerifyCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.result, cached: true };
    }
    let result = null;
    try {
      const localDb = db || readAgencyDB();
      const dCfg = discoveryConfig(localDb);
      if (dCfg) {
        const dRes = await discoverProfile({ igBusinessId: dCfg.igBusinessId, token: dCfg.token, username: clean });
        if (dRes?.profile?.username) {
          result = {
            validFormat: true,
            exists: true,
            username: dRes.profile.username,
            fullName: dRes.profile.fullName || '',
            profilePicUrl: dRes.profile.profilePic || '',
            isPrivate: Boolean(dRes.profile.isPrivate),
            verifiedVia: 'meta_discovery'
          };
        }
      }
    } catch {}

    if (!result) {
      try {
        const resp = await fetch(`https://www.instagram.com/${encodeURIComponent(clean)}/`, {
          headers: { Accept: 'text/html' },
          signal: AbortSignal.timeout(5000)
        });
        if (resp.ok) {
          const html = await resp.text().catch(() => '');
          result = parseIgProfileFromHtml(html, clean);
        }
      } catch {}
    }

    if (!result) {
      try {
        const resp = await fetch(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(clean)}`, {
          headers: {
            'x-ig-app-id': '936619743392459',
            Accept: 'application/json'
          },
          signal: AbortSignal.timeout(6000)
        });
        const ct = String(resp.headers.get('content-type') || '');
        if (ct.includes('json')) {
          const data = await resp.json().catch(() => null);
          const u = data?.data?.user;
          if (u && u.username) {
            result = {
              validFormat: true,
              exists: true,
              username: u.username,
              fullName: u.full_name || '',
              profilePicUrl: u.profile_pic_url || '',
              isPrivate: Boolean(u.is_private),
              verifiedVia: 'ig_web'
            };
          } else if (data?.data && data.data.user === null) {
            result = { validFormat: true, exists: false, username: clean, verifiedVia: 'ig_web' };
          }
        }
      } catch {}
    }

    if (!result) {
      result = {
        validFormat: true,
        exists: null,
        username: clean,
        warning: 'No pudimos verificarlo automáticamente en este momento; revisá letra por letra que sea exacto.'
      };
    }
    igHandleVerifyCache.set(cacheKey, { expiresAt: Date.now() + IG_HANDLE_CACHE_TTL_MS, result });
    return result;
  }

  app.get('/api/agency/instagram/verify-handle', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const isAdmin = isAdminToken(token) || Boolean(token && await verifyTokenWithCloud(token, req));
      const isClient = !isAdmin && Boolean(token && getClientByToken(token));
      if (!isAdmin && !isClient) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
      }
      const result = await verifyInstagramHandle(req.query?.handle || '');
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/client/instagram/credential', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const data = String(req.body?.enc?.data || '');
    const keyId = String(req.body?.enc?.keyId || '');
    const key = getCredentialPublicKey();
    if (!/^[A-Za-z0-9+/=]{200,1200}$/.test(data) || keyId !== key.keyId) return res.status(400).json({ success: false, error: 'Dato cifrado inválido o llave desactualizada.' });
    const rawUser = normalizeCleanIgHandle(req.body?.username || '');
    if (rawUser && isValidIgHandleFormat(rawUser)) {
      const prevHandle = normalizeCleanIgHandle(client.igHandle || '');
      if (prevHandle.toLowerCase() !== rawUser.toLowerCase()) {
        client.igHandle = rawUser;
        client.sessionFile = `instagram_auth_${rawUser}.json`;
        client.socialAccounts = {
          ...(client.socialAccounts || {}),
          instagram: { ...(client.socialAccounts?.instagram || {}), handle: rawUser }
        };
        const testerHandle = normalizeCleanIgHandle(client.metaTester?.handle || '').toLowerCase();
        if (client.metaTester && (!testerHandle || testerHandle !== rawUser.toLowerCase())) {
          delete client.metaTester;
        }
        const metaUser = normalizeCleanIgHandle(client.metaInstagram?.username || client.metaInstagramUsername || '').toLowerCase();
        if ((client.metaInstagram || client.metaInstagramConnected) && metaUser && metaUser !== rawUser.toLowerCase()) {
          delete client.metaInstagram;
          delete client.metaInstagramUsername;
          delete client.metaInstagramId;
          delete client.metaInstagramExpiresAt;
          client.metaInstagramConnected = false;
          client.metaInstagramDisconnectedAt = new Date().toISOString();
        }
        client.socialAccountsUpdatedAt = new Date().toISOString();
      }
      if (req.body?.verified === true) {
        client.igHandleVerified = true;
        client.igHandleVerifiedAt = new Date().toISOString();
      }
    }
    client.igCredential = { data, keyId, savedAt: new Date().toISOString() };
    saveAgencyDB(db);
    const providedOauthUrl = isValidInstagramOAuthUrl(req.body?.oauthUrl) ? String(req.body.oauthUrl).trim() : '';
    setImmediate(() => {
      if (typeof runAutoMetaOnboarding === 'function') {
        runAutoMetaOnboarding(client.id, { oauthUrl: providedOauthUrl }).catch(e => console.warn('[META-ONBOARD]', e.message));
      }
    });
    res.json({ success: true, savedAt: client.igCredential.savedAt, igHandle: client.igHandle || '' });
  });

  app.post('/api/agency/client/instagram/preferences', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    client.crossPost = { facebook: req.body?.facebook === true, threads: req.body?.threads === true, answeredAt: new Date().toISOString() };
    saveAgencyDB(db);
    res.json({ success: true, crossPost: client.crossPost });
  });

  app.get('/api/agency/client/me', (req, res) => {
    const token = getClientTokenFromReq(req);
    const client = getClientByToken(token);
    if (!client) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/client/account', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { igHandle, niche, category, accountType, brandTone, targetAudience, aiContentBrief, accessNotes, storyAutoOverlays } = req.body || {};
    let igHandleChanged = false;
    if (igHandle) {
      const prevHandle = String(client.igHandle || '').replace(/^@+/, '').trim();
      const cleanHandle = String(igHandle).replace(/^@/, '').replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase();
      if (cleanHandle) {
        client.igHandle = cleanHandle;
        client.sessionFile = `instagram_auth_${cleanHandle}.json`;
        if (client.socialAccounts?.instagram) {
          client.socialAccounts.instagram = { ...client.socialAccounts.instagram, handle: cleanHandle };
        }
        if (prevHandle.toLowerCase() !== cleanHandle.toLowerCase()) {
          igHandleChanged = true;
          const testerHandle = String(client.metaTester?.handle || '').replace(/^@+/, '').trim().toLowerCase();
          if (client.metaTester && (!testerHandle || testerHandle !== cleanHandle.toLowerCase())) {
            delete client.metaTester;
          }
          const metaUser = String(client.metaInstagram?.username || client.metaInstagramUsername || '').replace(/^@+/, '').trim().toLowerCase();
          if ((client.metaInstagram || client.metaInstagramConnected) && metaUser && metaUser !== cleanHandle.toLowerCase()) {
            delete client.metaInstagram;
            delete client.metaInstagramUsername;
            delete client.metaInstagramId;
            delete client.metaInstagramExpiresAt;
            client.metaInstagramConnected = false;
            client.metaInstagramDisconnectedAt = new Date().toISOString();
          }
        }
        client.socialAccountsUpdatedAt = new Date().toISOString();
      }
    }
    if (accountType === 'personal' || accountType === 'business') client.accountType = accountType;
    if (category !== undefined) client.category = String(category).trim().slice(0, 80);
    if (niche !== undefined) client.niche = String(niche).trim().slice(0, 120);
    if (brandTone !== undefined) client.brandTone = String(brandTone).trim().slice(0, 240);
    if (targetAudience !== undefined) client.targetAudience = String(targetAudience).trim().slice(0, 240);
    if (aiContentBrief !== undefined) client.aiContentBrief = String(aiContentBrief).trim().slice(0, 1000);
    if (accessNotes !== undefined) client.accessNotes = String(accessNotes);
    if (typeof storyAutoOverlays === 'boolean') {
      client.storyAutoOverlays = storyAutoOverlays;
      client.socialAccountsUpdatedAt = new Date().toISOString();
    }

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'credentials_updated',
      message: `${client.businessName} (@${client.igHandle}) actualizó los datos de su cuenta para conexión.`
    });

    saveAgencyDB(db);
    if (igHandleChanged && client.igHandle) {
      setImmediate(() => {
        if (typeof runAutoMetaOnboarding === 'function') {
          runAutoMetaOnboarding(client.id).catch(e => console.warn('[META-ONBOARD]', e.message));
        }
      });
    }
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.get('/api/agency/extras', (req, res) => {
    res.json({ success: true, extras: EXTRAS_CATALOG });
  });

  app.post('/api/agency/client/extras', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { extraId } = req.body || {};
    const item = EXTRAS_CATALOG.find(e => e.id === extraId);
    if (!item) return res.status(404).json({ success: false, error: 'Extra no encontrado' });

    if (!Array.isArray(client.extras)) client.extras = [];
    const added = {
      id: `ext_${Date.now().toString(36)}`,
      extraId: item.id,
      title: item.title,
      priceUSD: item.priceUSD,
      addedAt: new Date().toISOString()
    };
    client.extras.unshift(added);
    client.plan.monthlyPriceUSD = (Number(client.plan.monthlyPriceUSD) || 0) + item.priceUSD;

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'extra_purchased',
      message: `💎 ${client.businessName} (@${client.igHandle}) sumó el extra "${item.title}" (+US$ ${item.priceUSD}/mes).`
    });

    saveAgencyDB(db);
    res.json({ success: true, extra: added, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/client/profile-photo', async (req, res) => {
    const token = getClientTokenFromReq(req);
    const db0 = readAgencyDB();
    const initialClient = (db0.clients || []).find(c => c.token === token);
    if (!initialClient) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const b = req.body || {};
    if (b.resetToOriginal) {
      const orig = initialClient.profilePicOriginalUrl || initialClient.instagramSnapshot?.profilePicUrl || '';
      if (!orig) return res.status(400).json({ success: false, error: 'No hay foto original guardada.' });
      initialClient.profilePicUrl = orig;
      initialClient.profileRingStyle = '';
      saveAgencyDB(db0);
      return res.json({ success: true, profilePicUrl: initialClient.profilePicUrl, profilePicOriginalUrl: orig, client: sanitizeClientForPublic(initialClient) });
    }
    let finalUrl = '';
    if (b.photoDataUrl !== undefined) {
      const dataUrl = String(b.photoDataUrl || '');
      const m = dataUrl.match(/^data:image\/(png|jpe?g|webp);base64,/i);
      if (!m) return res.status(400).json({ success: false, error: 'Formato de imagen no válido (usá PNG, JPG o WebP).' });
      if (dataUrl.length > 12 * 1024 * 1024) return res.status(413).json({ success: false, error: 'La imagen supera el máximo permitido.' });
      const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
      const up = await uploadBase64ToCloudinary(dataUrl, `profile-${initialClient.id}-${Date.now()}.${ext}`, 'image');
      if (!up?.url) return res.status(502).json({ success: false, error: up?.error || 'No se pudo subir la imagen.' });
      finalUrl = up.url;
    } else if (b.photoUrl) {
      let parsed;
      try { parsed = new URL(String(b.photoUrl).trim()); } catch { parsed = null; }
      if (!parsed || parsed.protocol !== 'https:' || !MEDIA_PROXY_HOSTS.test(parsed.hostname)) {
        return res.status(400).json({ success: false, error: 'URL de imagen inválida o dominio no permitido.' });
      }
      finalUrl = parsed.toString();
    } else {
      return res.status(400).json({ success: false, error: 'Falta la imagen de perfil.' });
    }
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    if (!client.profilePicOriginalUrl && client.profilePicUrl && client.profilePicUrl !== finalUrl) {
      client.profilePicOriginalUrl = client.profilePicUrl;
    }
    client.profilePicUrl = finalUrl;
    if (b.ringStyle !== undefined) {
      const rs = String(b.ringStyle || '').trim();
      client.profileRingStyle = /^[a-z0-9_-]{1,32}$/i.test(rs) ? rs : '';
    }
    saveAgencyDB(db);
    return res.json({
      success: true,
      profilePicUrl: client.profilePicUrl,
      profilePicOriginalUrl: client.profilePicOriginalUrl || '',
      profileRingStyle: client.profileRingStyle || '',
      client: sanitizeClientForPublic(client)
    });
  });

  app.get('/api/agency/client/media-proxy', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const isClient = (db.clients || []).some(c => c.token === token);
      if (!isClient && !isAdminToken(token)) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const MAX_BYTES = 10 * 1024 * 1024;
      let targetUrl = String(req.query.url || '').trim();
      let upstream = null;
      for (let hop = 0; hop <= 3; hop++) {
        let parsed;
        try { parsed = new URL(targetUrl); } catch { return res.status(400).json({ success: false, error: 'URL inválida' }); }
        if (parsed.protocol !== 'https:' || !MEDIA_PROXY_HOSTS.test(parsed.hostname)) {
          return res.status(403).json({ success: false, error: 'Dominio no permitido' });
        }
        upstream = await fetch(parsed.toString(), {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KarenStudioProxy/1.0)' },
          redirect: 'manual',
          signal: AbortSignal.timeout(15000)
        });
        if (upstream.status >= 300 && upstream.status < 400) {
          const loc = upstream.headers.get('location');
          if (!loc || hop === 3) return res.status(502).json({ success: false, error: 'Demasiadas redirecciones' });
          targetUrl = new URL(loc, parsed).toString();
          continue;
        }
        break;
      }
      if (!upstream || !upstream.ok) return res.status(upstream?.status || 502).json({ success: false, error: `Error trayendo imagen (${upstream?.status || 0})` });
      const contentType = String(upstream.headers.get('content-type') || '');
      if (!/^image\/(png|jpe?g|webp|gif|avif|bmp)/i.test(contentType)) {
        return res.status(415).json({ success: false, error: 'Tipo de contenido no permitido' });
      }
      const contentLen = Number(upstream.headers.get('content-length') || 0);
      if (contentLen > MAX_BYTES) return res.status(413).json({ success: false, error: 'La imagen supera el máximo de 10 MB' });
      const chunks = [];
      let total = 0;
      const reader = upstream.body?.getReader?.();
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > MAX_BYTES) {
            try { await reader.cancel(); } catch {}
            return res.status(413).json({ success: false, error: 'La imagen supera el máximo de 10 MB' });
          }
          chunks.push(Buffer.from(value));
        }
      } else {
        const b = Buffer.from(await upstream.arrayBuffer());
        if (b.length > MAX_BYTES) return res.status(413).json({ success: false, error: 'La imagen supera el máximo de 10 MB' });
        chunks.push(b);
      }
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      return res.send(Buffer.concat(chunks));
    } catch (err) {
      return res.status(502).json({ success: false, error: err?.message || 'Error en proxy de imagen' });
    }
  });

  app.post('/api/agency/client/content-requests', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { topic, format, description, styleReference, imageUrl } = req.body || {};
    if (!topic) {
      return res.status(400).json({ success: false, error: 'Indicá el tema o cambio que buscás.' });
    }
    const rawImg = String(imageUrl || '').trim();
    let safeImageUrl = '';
    if (rawImg) {
      try {
        const u = new URL(rawImg);
        if (u.protocol === 'https:' && MEDIA_PROXY_HOSTS.test(u.hostname)) safeImageUrl = u.toString().slice(0, 600);
      } catch {}
    }

    if (!Array.isArray(client.contentRequests)) client.contentRequests = [];
    const safeFormat = String(format || 'reel').trim().slice(0, 32) || 'reel';
    const reqItem = {
      id: `creq_${Date.now().toString(36)}`,
      topic: String(topic).slice(0, 140),
      format: safeFormat,
      description: String(description || topic).slice(0, 800),
      styleReference: String(styleReference || '').slice(0, 200),
      ...(safeImageUrl ? { imageUrl: safeImageUrl } : {}),
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    client.contentRequests.unshift(reqItem);

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'content_request',
      message: `✨ ${client.businessName} (@${client.igHandle}) solicitó creación de ${reqItem.format.toUpperCase()}: "${reqItem.topic}".`
    });

    saveAgencyDB(db);
    res.json({ success: true, request: reqItem });
  });

  // Preferencia del cliente para mejorar sus fotos antes de subirlas (auto / preguntar / no tocar + filtro)
  app.put('/api/agency/client/photo-settings', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const b = req.body || {};
    client.photoSettings = {
      mode: ['auto', 'ask', 'off'].includes(b.mode) ? b.mode : 'ask',
      enhance: b.enhance !== false,
      filter: String(b.filter || 'none').slice(0, 20),
      updatedAt: new Date().toISOString()
    };
    saveAgencyDB(db);
    res.json({ success: true, photoSettings: client.photoSettings });
  });

  // Biblia operativa de Studio KS Marketing (consulta pública para el equipo/portal)
  app.get('/api/agency/bible', (req, res) => {
    let markdown = '';
    try {
      const mdPath = path.join(__dirname, 'GUIAS', 'BIBLIA-STUDIO-KS.md');
      if (fs.existsSync(mdPath)) markdown = fs.readFileSync(mdPath, 'utf8');
    } catch {}
    res.json({
      success: true,
      version: BIBLE_VERSION,
      contentTypes: CONTENT_TYPES_KS,
      narrativeSteps: NARRATIVE_STEPS_KS,
      adaptationQuestions: NICHE_ADAPTATION_QUESTIONS,
      preproductionFields: PREPRODUCTION_SHEET_FIELDS,
      checklist10: QUALITY_SELF_CHECK_10,
      markdown
    });
  });

  // Dossier de nicho desde el portal del cliente (datos reales de su negocio)
  app.get('/api/agency/client/dossier', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const dossier = normalizeNicheDossier(client.nicheDossier || {}, { niche: client.niche || '' });
    const balance = computeContentTypeBalance(client.posts || [], dossier.contentMixTargets, { niche: client.niche || '' });
    res.json({ success: true, dossier, balance });
  });

  app.put('/api/agency/client/dossier', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    client.nicheDossier = mergeClientSelfProfileIntoDossier(client.nicheDossier || {}, req.body || {}, client.niche || '');
    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'dossier_updated',
      message: `🧠 ${client.businessName} (@${client.igHandle}) cargó datos reales de su negocio para mejorar el contenido.`
    });
    saveAgencyDB(db);
    const balance = computeContentTypeBalance(client.posts || [], client.nicheDossier.contentMixTargets, { niche: client.niche || '' });
    res.json({ success: true, dossier: client.nicheDossier, balance });
  });

  // Gestión de Dossier & Biblia por cliente desde Admin
  app.get('/api/agency/admin/clients/:id/dossier', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const dossier = normalizeNicheDossier(client.nicheDossier || {}, { niche: client.niche || '' });
    const balance = computeContentTypeBalance(client.posts || [], dossier.contentMixTargets, { niche: client.niche || '' });
    const needsResearch = !client.nicheDossier?.researchedAt && !client.nicheDossier?.clientCompletedAt;
    res.json({ success: true, dossier, balance, needsResearch });
  });

  app.put('/api/agency/admin/clients/:id/dossier', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    client.nicheDossier = normalizeNicheDossier(req.body || {}, { niche: client.niche || '', preserveExisting: client.nicheDossier });
    saveAgencyDB(db);
    const balance = computeContentTypeBalance(client.posts || [], client.nicheDossier.contentMixTargets, { niche: client.niche || '' });
    res.json({ success: true, dossier: client.nicheDossier, balance });
  });

  app.post('/api/agency/admin/clients/:id/dossier/research', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const recentDms = (client.inbox || client.dmLogs || []).slice(-8).map(m => m.text || m.message || '').filter(Boolean);
    const recentComments = (client.commentsLog || []).slice(-8).map(m => m.text || m.comment || '').filter(Boolean);
    const prompt = buildDossierResearchPrompt(client, { recentComments, recentDms });

    let dossier;
    let provider = 'Plantilla local Studio KS';
    let model = 'offline';
    let fallbackUsed = true;

    try {
      const aiRes = await callStudioAiJson({
        prompt,
        expectArray: false,
        temperature: 0.5,
        maxOutputTokens: 3500,
        geminiKey: geminiKey()
      });
      provider = aiRes.provider;
      model = aiRes.model;
      fallbackUsed = aiRes.fallbackUsed;
      const existingClientFacts = (client.nicheDossier?.verifiedFacts || []).filter(f => f.startsWith('[Cliente ·'));
      const aiFacts = Array.isArray(aiRes.data?.verifiedFacts) ? aiRes.data.verifiedFacts : [];
      dossier = normalizeNicheDossier({
        ...aiRes.data,
        verifiedFacts: [...existingClientFacts, ...aiFacts],
        recurringSeries: Array.isArray(client.nicheDossier?.recurringSeries) && client.nicheDossier.recurringSeries.length
          ? client.nicheDossier.recurringSeries
          : (aiRes.data?.recurringSeries || []),
        researchedAt: new Date().toISOString(),
        researchProvider: `${provider} (${model})`
      }, { niche: client.niche || '', preserveExisting: client.nicheDossier });
    } catch {
      dossier = fallbackResearchDossier(client);
    }

    client.nicheDossier = dossier;
    saveAgencyDB(db);
    const balance = computeContentTypeBalance(client.posts || [], dossier.contentMixTargets, { niche: client.niche || '' });
    res.json({ success: true, dossier, balance, provider, model, fallbackUsed });
  });

  app.post('/api/agency/client/upload', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

      const { filename, base64Data, url, type, notes, processingMode, targetFormat, groupId, groupName, isUrgent, requestedPublishDate } = req.body || {};
      // Interruptor general "Crear reels solos con videos nuevos" (Cola de creación automática)
      const autoCreateReel = req.body?.autoCreateReel !== false && contentQueueSettings(db).enabled;
      let finalUrl = url || '';
      let finalName = filename || 'material_cliente.jpg';
      let provider = 'external';

      if (base64Data) {
        // Prioridad: subir a Cloudinary CDN (https://res.cloudinary.com/)
        const cloud = await uploadBase64ToCloudinary(base64Data, finalName);
        if (cloud?.url) {
          finalUrl = cloud.url;
          provider = 'cloudinary';
        } else {
          const saved = saveClientUploadFile(client.id, finalName, base64Data);
          finalUrl = saved.url;
          finalName = saved.filename;
          provider = 'local';
        }
      }

      if (!finalUrl) {
        return res.status(400).json({ success: false, error: 'Se requiere archivo o URL.' });
      }

      const mode = processingMode === 'as_is' ? 'as_is' : 'edit';
      const validFormat = ['feed', 'story', 'reel', 'logo_business'].includes(targetFormat) ? targetFormat : 'feed';
      const cleanReqDate = requestedPublishDate ? String(requestedPublishDate).slice(0, 40) : null;

      // Calcular próxima fecha respetando frecuencia diaria (1/día) y cupo mensual del cliente
      const computeSmartSlot = () => {
        if (isUrgent && cleanReqDate) return cleanReqDate;
        // Reparto según lo contratado (posts/reels por mes, historias por día) en los mejores días y horarios
        const kindForSlot = validFormat === 'story' ? 'story' : (validFormat === 'reel' ? 'reel' : 'feed');
        const planned = regimeNextSlots(client, kindForSlot, 1, kindForSlot === 'reel' ? { hoursOverride: learnedHoursFor(client) } : {})[0];
        if (planned) return planned;
        const postsPerDay = Math.max(1, Number(client.plan?.postsPerDay || 1));
        const objPosts = (client.objectives || []).find(o => o.unit === 'posts')?.target;
        const postsPerMonth = Math.max(1, Number(client.plan?.postsPerMonth || objPosts || 12));
        const spacingDays = Math.max(1, Math.floor(30 / postsPerMonth));
        const existingDates = new Map();
        const nowMs = Date.now();
        let monthlyCount = 0;
        for (const p of client.posts || []) {
          const dt = p.scheduledAt || p.publishedAt;
          if (!dt) continue;
          const t = new Date(dt).getTime();
          if (Number.isFinite(t) && Math.abs(t - nowMs) <= 31 * 86400_000) monthlyCount++;
          const dayKey = new Date(dt).toISOString().slice(0, 10);
          existingDates.set(dayKey, (existingDates.get(dayKey) || 0) + 1);
        }
        const startOffset = monthlyCount >= postsPerMonth ? 31 : 1;
        for (let d = startOffset; d <= startOffset + 60; d += (d === startOffset ? 1 : spacingDays)) {
          const cand = new Date(nowMs + d * 86400_000);
          const dayKey = cand.toISOString().slice(0, 10);
          if ((existingDates.get(dayKey) || 0) < postsPerDay) {
            cand.setHours(18, 30, 0, 0);
            return cand.toISOString();
          }
        }
        return new Date(nowMs + 86400_000).toISOString();
      };

      const uploadItem = {
        id: `up_${Date.now().toString(36)}`,
        filename: finalName,
        url: finalUrl,
        provider,
        type: type || (finalName.match(/\.(mp4|mov|webm)$/i) ? 'video' : 'image'),
        targetFormat: validFormat,
        processingMode: mode,
        groupId: groupId ? String(groupId).slice(0, 64) : null,
        groupName: groupName ? String(groupName).slice(0, 80) : null,
        isUrgent: Boolean(isUrgent),
        requestedPublishDate: cleanReqDate,
        notes: String(notes || '').slice(0, 500),
        autoCreateReel: type === 'video' ? autoCreateReel : undefined,
        status: 'pending',
        uploadedAt: new Date().toISOString()
      };

      client.uploads.unshift(uploadItem);

      // Cada imagen/video subido (excepto logo_business) crea automáticamente 1 publicación en Lista de Espera de Aprobación
      let autoDraftPost = null;
      if (validFormat !== 'logo_business' && !isSeparateWorkMaterial(uploadItem) && (uploadItem.type !== 'video' || autoCreateReel)) {
        const aiCopy = await generateCopyAndCtaWithAI({
          client,
          topic: notes || finalName.replace(/\.[^.]+$/, ''),
          format: validFormat,
          brief: notes || '',
          imageUrl: finalUrl
        }).catch(() => null);

        if (groupId) {
          const existingGroupPost = (client.posts || []).find(p => p.groupId === groupId && p.status === 'pending_approval');
          if (existingGroupPost) {
            existingGroupPost.mediaUrls = Array.isArray(existingGroupPost.mediaUrls) ? existingGroupPost.mediaUrls : [existingGroupPost.mediaUrl].filter(Boolean);
            existingGroupPost.mediaUrls.push(finalUrl);
            autoDraftPost = existingGroupPost;
          }
        }
        if (!autoDraftPost) {
          autoDraftPost = {
            id: `post_${Date.now().toString(36)}`,
            type: validFormat,
            title: '',
            caption: aiCopy?.caption || `${notes || ''}`,
            cta: aiCopy?.cta || '',
            mediaUrl: finalUrl,
            mediaUrls: [finalUrl],
            sourceUploadId: uploadItem.id,
            groupId: uploadItem.groupId,
            groupName: uploadItem.groupName,
            isUrgent: Boolean(isUrgent),
            requestedPublishDate: cleanReqDate,
            scheduledAt: computeSmartSlot(),
            autoPublish: true,
            status: approvalStatus(client),
            createdByAgent: 'Aurora OS + Karen AI',
            likes: 0,
            comments: 0
          };
          client.posts = Array.isArray(client.posts) ? client.posts : [];
          client.posts.unshift(autoDraftPost);
        }
      }

      const modeLabel = mode === 'edit' ? 'Para Editar' : 'Listo p/ Aprobar';
      const urgentTag = isUrgent ? ' ⚡ URGENTE' : '';
      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'new_upload',
        message: `${client.businessName} (@${client.igHandle}) subió "${finalName}" (${modeLabel}${urgentTag}).`
      });

      saveAgencyDB(db);
      const autoReelTriggered = uploadItem.type === 'video' && validFormat !== 'logo_business' && autoCreateReel;
      if (autoReelTriggered && autoDraftPost) {
        setImmediate(() => {
          enqueueOrAutoReel({
            clientId: client.id,
            uploadId: uploadItem.id,
            postId: autoDraftPost.id
          }).catch(() => {});
        });
      }
      res.json({ success: true, upload: uploadItem, autoDraftPost, autoReelTriggered });
    } catch (err) {
      console.error('[AGENCY] Error en upload cliente:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/client/uploads/group', async (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { uploadIds, groupName, isUrgent, requestedPublishDate, notes } = req.body || {};
    const ids = Array.isArray(uploadIds) ? uploadIds.filter(Boolean) : [];
    if (ids.length > 20) return res.status(400).json({ success: false, error: 'Instagram permite como máximo 20 fotos por carrusel.' });
    if (ids.length < 2) return res.status(400).json({ success: false, error: 'Seleccioná al menos 2 imágenes para agrupar.' });

    const matched = (client.uploads || []).filter(u => ids.includes(u.id));
    if (matched.length < 2) return res.status(404).json({ success: false, error: 'Archivos no encontrados.' });

    const gid = `grp_${Date.now().toString(36)}`;
    const cleanName = String(groupName || `Carrusel ${matched.length} fotos`).slice(0, 80);
    const cleanDate = requestedPublishDate ? String(requestedPublishDate).slice(0, 40) : null;
    for (const u of matched) {
      u.groupId = gid;
      u.groupName = cleanName;
      if (isUrgent !== undefined) u.isUrgent = Boolean(isUrgent);
      if (cleanDate) u.requestedPublishDate = cleanDate;
    }

    const aiCopy = await generateCopyAndCtaWithAI({
      client,
      topic: notes || cleanName,
      format: 'feed',
      brief: notes || '',
      imageUrl: matched[0].url
    }).catch(() => null);

    const post = {
      id: `post_${Date.now().toString(36)}`,
      type: 'feed',
      title: (aiCopy?.title || cleanName).slice(0, 80),
      caption: aiCopy?.caption || notes || cleanName,
      cta: aiCopy?.cta || '',
      mediaUrl: matched[0].url,
      mediaUrls: matched.map(u => u.url),
      groupId: gid,
      groupName: cleanName,
      isUrgent: Boolean(isUrgent),
      requestedPublishDate: cleanDate,
      scheduledAt: cleanDate || new Date(Date.now() + 2 * 3600_000).toISOString(),
      autoPublish: true,
      status: approvalStatus(client),
      createdByAgent: 'Aurora OS + Karen AI',
      likes: 0,
      comments: 0
    };
    client.posts = Array.isArray(client.posts) ? client.posts : [];
    client.posts.unshift(post);

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'new_upload',
      message: `${client.businessName} agrupó ${matched.length} imágenes en "${cleanName}"${isUrgent ? ' ⚡ URGENTE' : ''}.`
    });
    saveAgencyDB(db);
    res.json({ success: true, groupId: gid, post, client: sanitizeClientForPublic(client) });
  });

  // ── 2B. SERVIDOR DE VIDEOS / MEDIA SIN PÉRDIDA DE CALIDAD ──────────────
  app.post('/api/agency/media/upload-raw', express.raw({ type: () => true, limit: '500mb' }), async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

      const rawName = decodeURIComponent(String(req.headers['x-filename'] || req.query.filename || `video_${Date.now()}.mp4`));
      const mode = req.headers['x-processing-mode'] === 'as_is' ? 'as_is' : 'edit';
      const notes = decodeURIComponent(String(req.headers['x-notes'] || '')).slice(0, 500);
      const targetFormatRaw = String(req.headers['x-target-format'] || 'feed');
      const validFormat = ['feed', 'story', 'reel', 'logo_business'].includes(targetFormatRaw) ? targetFormatRaw : 'feed';
      const groupId = req.headers['x-group-id'] ? String(req.headers['x-group-id']).slice(0, 64) : null;
      const groupName = req.headers['x-group-name'] ? decodeURIComponent(String(req.headers['x-group-name'])).slice(0, 80) : null;
      const isUrgent = req.headers['x-urgent'] === '1' || req.headers['x-urgent'] === 'true';
      const requestedPublishDate = req.headers['x-requested-date'] ? decodeURIComponent(String(req.headers['x-requested-date'])).slice(0, 40) : null;
      const autoCreateReel = req.headers['x-auto-create-reel'] !== '0' && contentQueueSettings(readAgencyDB()).enabled;
      const buffer = Buffer.isBuffer(req.body) ? req.body : (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.alloc(0));

      if (!buffer.length) {
        return res.status(400).json({ success: false, error: 'Archivo vacío.' });
      }

      const saved = saveRawClientUploadFile(client.id, rawName, buffer);
      const isVideo = /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(rawName) || String(req.headers['x-media-type'] || '').includes('video');
      const uploadItem = {
        id: `up_${Date.now().toString(36)}`,
        filename: saved.filename,
        url: saved.url,
        provider: 'local-lossless',
        type: isVideo ? 'video' : 'image',
        targetFormat: validFormat,
        processingMode: mode,
        groupId,
        groupName,
        isUrgent,
        requestedPublishDate,
        notes,
        autoCreateReel,
        sizeBytes: saved.sizeBytes,
        status: 'pending',
        usageCount: 0,
        reusable: true,
        usedInPostIds: [],
        uploadedAt: new Date().toISOString()
      };

      client.uploads.unshift(uploadItem);

      let autoDraftPost = null;
      if (mode === 'as_is' && validFormat !== 'logo_business' && !isSeparateWorkMaterial(uploadItem) && (uploadItem.type !== 'video' || autoCreateReel)) {
        const aiCopy = await generateCopyAndCtaWithAI({
          client,
          topic: notes || rawName.replace(/\.[^.]+$/, ''),
          format: validFormat,
          brief: notes || '',
          imageUrl: saved.url
        }).catch(() => null);

        if (groupId) {
          const existingGroupPost = (client.posts || []).find(p => p.groupId === groupId && p.status === 'pending_approval');
          if (existingGroupPost) {
            existingGroupPost.mediaUrls = Array.isArray(existingGroupPost.mediaUrls) ? existingGroupPost.mediaUrls : [existingGroupPost.mediaUrl].filter(Boolean);
            existingGroupPost.mediaUrls.push(saved.url);
            autoDraftPost = existingGroupPost;
          }
        }
        if (!autoDraftPost) {
          autoDraftPost = {
            id: `post_${Date.now().toString(36)}`,
            type: validFormat,
            title: (aiCopy?.title || notes || rawName.replace(/\.[^.]+$/, '')).slice(0, 80),
            caption: aiCopy?.caption || notes || `Nuevo contenido de ${client.businessName}`,
            cta: aiCopy?.cta || '',
            mediaUrl: saved.url,
            mediaUrls: [saved.url],
            sourceUploadId: uploadItem.id,
            groupId,
            groupName,
            isUrgent,
            requestedPublishDate,
            scheduledAt: requestedPublishDate || new Date(Date.now() + 2 * 3600_000).toISOString(),
            autoPublish: true,
            status: approvalStatus(client),
            createdByAgent: 'Aurora OS + Karen AI',
            likes: 0,
            comments: 0
          };
          client.posts = Array.isArray(client.posts) ? client.posts : [];
          client.posts.unshift(autoDraftPost);
        }
      }

      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'new_upload',
        message: `${client.businessName} subió ${isVideo ? 'video HD' : 'imagen'} sin pérdida: "${saved.filename}" (${(saved.sizeBytes / (1024 * 1024)).toFixed(1)} MB)${isUrgent ? ' ⚡ URGENTE' : ''}.`
      });
      saveAgencyDB(db);
      res.json({ success: true, upload: uploadItem, autoDraftPost });
    } catch (err) {
      console.error('[AGENCY] Error en upload-raw:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ── 2C. IMPORTACIÓN AUTOMÁTICA DESDE GOOGLE DRIVE ───────────────────────
  async function downloadGoogleDriveFile(fileId, clientId, fallbackName = '') {
    let downloadUrl = `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
    // Tiempo máximo: corre dentro de la cola de publicación (concurrencia 1) y una descarga colgada la trababa entera.
    let resp = await fetch(downloadUrl, { redirect: 'follow', signal: AbortSignal.timeout(5 * 60_000) });
    let contentType = resp.headers.get('content-type') || '';

    // Si Drive devuelve página de confirmación de virus para archivos grandes
    if (contentType.includes('text/html')) {
      const html = await resp.text();
      const confirmMatch = html.match(/confirm=([0-9A-Za-z_-]+)/) || html.match(/name="confirm"\s+value="([^"]+)"/);
      const uuidMatch = html.match(/name="uuid"\s+value="([^"]+)"/);
      if (confirmMatch) {
        const confirmUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=${encodeURIComponent(confirmMatch[1])}${uuidMatch ? `&uuid=${encodeURIComponent(uuidMatch[1])}` : ''}`;
        resp = await fetch(confirmUrl, { redirect: 'follow', signal: AbortSignal.timeout(5 * 60_000) });
        contentType = resp.headers.get('content-type') || '';
      }
    }

    if (!resp.ok || contentType.includes('text/html')) {
      throw new Error('El archivo de Google Drive no es público o requiere permisos ("Cualquier persona con el enlace").');
    }

    const disposition = resp.headers.get('content-disposition') || '';
    const nameMatch = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i);
    const extFromMime = contentType.includes('video/mp4') ? '.mp4'
      : contentType.includes('video/quicktime') ? '.mov'
      : contentType.includes('video/') ? '.mp4'
      : contentType.includes('image/png') ? '.png'
      : contentType.includes('image/webp') ? '.webp' : '.jpg';
    const filename = nameMatch ? decodeURIComponent(nameMatch[1]) : (fallbackName || `drive_${fileId}${extFromMime}`);
    const arrayBuf = await resp.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const saved = saveRawClientUploadFile(clientId, filename, buffer);
    const isVideo = contentType.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(filename);
    return { saved, isVideo, filename };
  }

  async function handleDriveImportForClient(db, client, driveUrl, notes = '', processingMode = 'edit', options = {}) {
    const cleanUrl = String(driveUrl || '').trim();
    if (!cleanUrl) throw new Error('Pegá un link válido de Google Drive.');
    // Copia al empezar: las descargas tardan minutos y al guardar se aplican solo los cambios de esta importación
    // (antes se guardaba la copia vieja entera y una publicación que salió mientras tanto volvía a "programada").
    const baseDb = structuredClone(db);
    const saveChanges = () => saveAgencyDbChanges(baseDb, db);

    const folderMatch = cleanUrl.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    const fileMatch = cleanUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || cleanUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);

    const fileIds = [];
    if (folderMatch) {
      const folderPage = await fetch(`https://drive.google.com/drive/folders/${folderMatch[1]}`, { signal: AbortSignal.timeout(30_000) }).then(r => r.text());
      const idMatches = [...folderPage.matchAll(/\["([a-zA-Z0-9_-]{25,45})"/g)].map(m => m[1]);
      for (const id of new Set(idMatches)) {
        if (id !== folderMatch[1] && fileIds.length < 25) fileIds.push(id);
      }
      if (!fileIds.length && !options.silentIfEmpty) {
        throw new Error('No se encontraron archivos públicos en esa carpeta de Drive. Verificá que la carpeta esté compartida como "Cualquier persona con el enlace".');
      }
    } else if (fileMatch) {
      fileIds.push(fileMatch[1]);
    } else {
      throw new Error('Formato de link de Google Drive no reconocido.');
    }

    const mode = processingMode === 'as_is' ? 'as_is' : 'edit';
    client.uploads = Array.isArray(client.uploads) ? client.uploads : [];
    const existingDriveIds = new Set(client.uploads.map(u => u.driveFileId).filter(Boolean));
    const newFileIds = fileIds.filter(fid => !existingDriveIds.has(fid) && !isUploadSourceKeyDeleted(client, `drive:${fid}`)).slice(0, 15);

    if (folderMatch) {
      client.driveSyncFolders = Array.isArray(client.driveSyncFolders) ? client.driveSyncFolders : [];
      const existingFolder = client.driveSyncFolders.find(f => f.folderId === folderMatch[1]);
      const nowIso = new Date().toISOString();
      if (existingFolder) {
        existingFolder.url = cleanUrl;
        existingFolder.processingMode = mode;
        if (notes) existingFolder.notes = notes;
        existingFolder.lastSyncedAt = nowIso;
      } else {
        client.driveSyncFolders.unshift({
          folderId: folderMatch[1],
          url: cleanUrl,
          processingMode: mode,
          notes: String(notes || '').slice(0, 200),
          addedAt: nowIso,
          lastSyncedAt: nowIso
        });
        client.driveSyncFolders = client.driveSyncFolders.slice(0, 10);
      }
    }

    const imported = [];
    for (const fid of newFileIds) {
      try {
        const { saved, isVideo, filename } = await downloadGoogleDriveFile(fid, client.id);
        const item = {
          id: `up_${Date.now().toString(36)}_${fid.slice(0, 4)}`,
          driveFileId: fid,
          driveFolderId: folderMatch ? folderMatch[1] : null,
          filename: saved.filename,
          url: saved.url,
          provider: 'google-drive',
          source: 'google_drive',
          type: isVideo ? 'video' : 'image',
          ...(!isVideo ? { targetFormat: 'photo_bank' } : {}),
          processingMode: mode,
          notes: notes || `Sincronizado desde Google Drive (${filename})`,
          sizeBytes: saved.sizeBytes,
          status: 'pending',
          usageCount: 0,
          reusable: true,
          usedInPostIds: [],
          uploadedAt: new Date().toISOString()
        };
        client.uploads.unshift(item);
        imported.push(item);
      } catch (e) {
        console.warn('[DRIVE-IMPORT] Saltando archivo', fid, e.message);
      }
    }

    if (!imported.length && !options.silentIfEmpty) {
      if (existingDriveIds.size > 0 && fileIds.length > 0) {
        saveChanges();
        return [];
      }
      throw new Error('No se pudo descargar ningún archivo nuevo. Asegurate que el enlace de Google Drive sea público.');
    }

    if (imported.length > 0) {
      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'new_upload',
        message: `${client.businessName} sincronizó ${imported.length} archivo(s) nuevos desde Google Drive a la galería.`
      });
    }
    saveChanges();
    return imported;
  }

  async function runDriveSyncForClient(db, client) {
    const folders = Array.isArray(client?.driveSyncFolders) ? client.driveSyncFolders : [];
    let totalImported = 0;
    for (const f of folders) {
      if (!f?.url) continue;
      try {
        const added = await handleDriveImportForClient(db, client, f.url, f.notes || '', f.processingMode || 'edit', { silentIfEmpty: true });
        totalImported += added.length;
      } catch (err) {
        console.warn('[DRIVE-SYNC-AGENT] Error en carpeta', f.folderId, err.message);
      }
    }
    return totalImported;
  }

  app.post('/api/agency/client/import-drive', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const { driveUrl, notes, processingMode, targetFormat, albumName } = req.body || {};
      const rawUrl = String(driveUrl || '').trim();
      if (/(photos\.app\.goo\.gl|photos\.google\.com)/i.test(rawUrl)) {
        const { imported, totalFound, albumName: resolvedName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames } = await importGooglePhotosAlbum(db, client, rawUrl, {
          targetFormat,
          notes,
          processingMode,
          albumName
        });
        return res.json({ success: true, count: imported.length, totalFound, albumName: resolvedName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames, provider: 'google-photos', driveSyncFolders: client.driveSyncFolders || [] });
      }
      const imported = await handleDriveImportForClient(db, client, rawUrl, notes, processingMode);
      res.json({ success: true, imported, count: imported.length, driveSyncFolders: client.driveSyncFolders || [] });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/client/drive-sync/run', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const importedCount = await runDriveSyncForClient(db, client);
      res.json({ success: true, importedCount, driveSyncFolders: client.driveSyncFolders || [], client: sanitizeClientForPublic(client) });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/agency/client/drive-sync/:folderId', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    client.driveSyncFolders = (client.driveSyncFolders || []).filter(f => f.folderId !== req.params.folderId);
    saveAgencyDB(db);
    res.json({ success: true, driveSyncFolders: client.driveSyncFolders, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/import-drive', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const { driveUrl, notes, processingMode, targetFormat, albumName } = req.body || {};
      const rawUrl = String(driveUrl || '').trim();
      if (/(photos\.app\.goo\.gl|photos\.google\.com)/i.test(rawUrl)) {
        const { imported, totalFound, albumName: resolvedName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames } = await importGooglePhotosAlbum(db, client, rawUrl, {
          targetFormat,
          notes,
          processingMode,
          albumName
        });
        return res.json({ success: true, count: imported.length, totalFound, albumName: resolvedName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames, provider: 'google-photos', driveSyncFolders: client.driveSyncFolders || [] });
      }
      const imported = await handleDriveImportForClient(db, client, rawUrl, notes, processingMode);
      res.json({ success: true, imported, count: imported.length, driveSyncFolders: client.driveSyncFolders || [] });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/drive-sync', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const importedCount = await runDriveSyncForClient(db, client);
      res.json({ success: true, importedCount, driveSyncFolders: client.driveSyncFolders || [], client: sanitizeClientForPublic(client) });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // ── 2C-bis. AUTO-SYNC DE ÁLBUMES DE GOOGLE PHOTOS ──────────────────────
  async function importGooglePhotosAlbum(db, client, photosUrl, { targetFormat = 'photo_bank', notes = '', processingMode = 'edit', albumName = '' } = {}) {
    const cleanUrl = String(photosUrl || '').trim();
    if (!cleanUrl || !/(photos\.app\.goo\.gl|photos\.google\.com)/i.test(cleanUrl)) {
      throw new Error('Link inválido. Pegá un enlace compartido de Google Photos (photos.app.goo.gl/... o photos.google.com/share/...).');
    }
    const resp = await fetch(cleanUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
      }
    });
    if (!resp.ok) throw new Error(`No se pudo abrir el álbum de Google Photos (HTTP ${resp.status}). Verificá que sea público.`);
    const html = await resp.text();
    // Cada elemento con su tipo (foto o video); si Google cambia el formato, fallback estricto solo /pw/ (evita íconos de perfil).
    const albumItems = parseGooglePhotosAlbum(html);
    const typeByBase = new Map(albumItems.map(it => [it.base, it.type]));
    let baseUrls = [...new Set(albumItems.map(it => it.base))];
    if (baseUrls.length === 0) {
      const googlePhotoMatches = html
        .replaceAll('\\/', '/')
        .match(/https:\/\/lh[3-6]\.googleusercontent\.com\/pw\/[A-Za-z0-9_-]+/g) || [];
      baseUrls = [...new Set(googlePhotoMatches.map(url => url.replace(/=.*$/, '')))];
    }
    if (baseUrls.length === 0) throw new Error('No se encontraron fotos en ese enlace. Asegurate de que el álbum compartido sea público y tenga fotos.');

    const nowIso = new Date().toISOString();
    const validFormat = ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(targetFormat) ? targetFormat : 'photo_bank';
    const mode = processingMode === 'as_is' ? 'as_is' : 'edit';
    client.uploads = Array.isArray(client.uploads)
      ? client.uploads.filter(u => !(
        u && u.provider === 'google-photos' &&
        (!Array.isArray(u.usedInPostIds) || u.usedInPostIds.length === 0) &&
        /^https:\/\/lh[3-6]\.googleusercontent\.com\//i.test(String(u.url || '')) &&
        !/\/pw\//i.test(String(u.url || ''))
      ))
      : [];
    client.googlePhotosSyncAlbums = Array.isArray(client.googlePhotosSyncAlbums) ? client.googlePhotosSyncAlbums : [];

    const existingAlbum = client.googlePhotosSyncAlbums.find(a => a.url === cleanUrl);
    const existingForAlbum = client.uploads.find(u => u.googlePhotosAlbumUrl === cleanUrl && u.bankFolderId);
    const parsedTitle = parseGooglePhotosAlbumTitle(html);
    const explicitAlbumName = String(albumName || '').trim().slice(0, 80);
    const rawNotes = String(notes || '').trim();
    const cleanNotes = /^importado desde\s+(álbum de\s+|album de\s+)?google photos\b/i.test(rawNotes) ? '' : rawNotes;
    const resolvedFolderId = existingAlbum?.folderId || existingForAlbum?.bankFolderId || googlePhotosAlbumFolderId(cleanUrl);
    const resolvedAlbumName = (
      explicitAlbumName ||
      parsedTitle ||
      existingAlbum?.albumName ||
      existingForAlbum?.bankFolderName ||
      cleanNotes ||
      'Álbum Google Photos'
    ).slice(0, 80);

    const existingByKey = new Map();
    for (const u of client.uploads) {
      if (!u || u.status === 'trashed') continue;
      const k = mediaDedupeKey(u);
      if (!k) continue;
      if (!existingByKey.has(k)) existingByKey.set(k, []);
      existingByKey.get(k).push(u);
    }
    const { usedIds, usedKeys } = collectUsedMediaRefs(client);
    if (validFormat === 'photo_bank') {
      const hasRealName = Boolean(resolvedAlbumName && resolvedAlbumName !== 'Álbum Google Photos');
      for (const u of client.uploads) {
        if (u.googlePhotosAlbumUrl !== cleanUrl || (u.targetFormat || 'feed') !== 'photo_bank') continue;
        if (!u.bankFolderId) u.bankFolderId = resolvedFolderId;
        if (!u.bankFolderName || explicitAlbumName || (hasRealName && u.bankFolderName === 'Álbum Google Photos')) {
          u.bankFolderName = resolvedAlbumName;
        }
      }
    }

    const imported = [];
    let duplicatesCount = 0;
    let alreadyUsedCount = 0;
    const duplicateAlbumNamesSet = new Set();
    const seenInThisRun = new Set();
    for (const baseUrl of baseUrls) {
      const dedupeKey = mediaDedupeKey(baseUrl);
      if (!dedupeKey || seenInThisRun.has(dedupeKey)) {
        if (dedupeKey) duplicatesCount++;
        continue;
      }
      seenInThisRun.add(dedupeKey);
      const existingMatches = existingByKey.get(dedupeKey) || [];
      if (existingMatches.length > 0) {
        const otherAlbumMatch = existingMatches.find(u => u.googlePhotosAlbumUrl !== cleanUrl);
        if (otherAlbumMatch || existingMatches.length > 1) {
          duplicatesCount++;
          for (const m of existingMatches) {
            if (m.googlePhotosAlbumUrl !== cleanUrl) {
              duplicateAlbumNamesSet.add(m.bankFolderName || (m.googlePhotosAlbumUrl ? 'Otro álbum' : 'Galería'));
            }
          }
        }
        if (usedKeys.has(dedupeKey) || existingMatches.some(m => usedIds.has(String(m.id || '')))) {
          alreadyUsedCount++;
        }
        continue;
      }
      if (usedKeys.has(dedupeKey)) alreadyUsedCount++;
      const photoId = baseUrl.split('/').pop() || `gp_${Date.now().toString(36)}`;
      if (isUploadSourceKeyDeleted(client, `gp:${photoId}`)) continue;
      const mediaType = typeByBase.get(baseUrl) === 'video' ? 'video' : 'image';
      const item = {
        id: `up_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        googlePhotosId: photoId,
        googlePhotosAlbumUrl: cleanUrl,
        ...(validFormat === 'photo_bank' ? { bankFolderId: resolvedFolderId, bankFolderName: resolvedAlbumName } : {}),
        filename: `gphotos_${photoId.slice(0, 10)}.${mediaType === 'video' ? 'mp4' : 'jpg'}`,
        url: googlePhotosMediaUrl(baseUrl, mediaType),
        provider: 'google-photos',
        source: 'google_photos',
        type: mediaType,
        targetFormat: validFormat,
        processingMode: mode,
        notes: String(notes || 'Importado desde álbum de Google Photos').slice(0, 500),
        status: 'pending',
        usageCount: 0,
        reusable: validFormat !== 'photo_bank',
        usedInPostIds: [],
        uploadedAt: nowIso
      };
      client.uploads.unshift(item);
      existingByKey.set(dedupeKey, [item]);
      imported.push(item);
    }
    const duplicateAlbumNames = [...duplicateAlbumNamesSet].slice(0, 8);
    // Lo ya importado como foto chica (o como captura de un video) pasa a su versión buena
    if (albumItems.length) repairGooglePhotosItems(client, albumItems);

    if (Array.isArray(client.googlePhotosSyncDisabledUrls)) {
      client.googlePhotosSyncDisabledUrls = client.googlePhotosSyncDisabledUrls.filter(u => u !== cleanUrl);
    }
    if (existingAlbum) {
      existingAlbum.lastSyncedAt = nowIso;
      existingAlbum.lastCount = imported.length;
      existingAlbum.totalFound = baseUrls.length;
      existingAlbum.folderId = resolvedFolderId;
      existingAlbum.albumName = resolvedAlbumName;
      delete existingAlbum.lastError;
      if (targetFormat && ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(targetFormat)) existingAlbum.targetFormat = validFormat;
      if (notes) existingAlbum.notes = String(notes).slice(0, 500);
      existingAlbum.processingMode = mode;
    } else {
      client.googlePhotosSyncAlbums.unshift({
        url: cleanUrl,
        folderId: resolvedFolderId,
        albumName: resolvedAlbumName,
        targetFormat: validFormat,
        notes: String(notes || '').slice(0, 500),
        processingMode: mode,
        addedAt: nowIso,
        lastSyncedAt: nowIso,
        lastCount: imported.length,
        totalFound: baseUrls.length
      });
      if (client.googlePhotosSyncAlbums.length > 10) client.googlePhotosSyncAlbums = client.googlePhotosSyncAlbums.slice(0, 10);
    }

    if (imported.length > 0) {
      db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
      db.notifications.unshift({
        id: `notif_${Date.now().toString(36)}`,
        clientId: client.id,
        clientName: client.businessName,
        type: 'new_upload',
        message: `${client.businessName} importó ${imported.length} foto(s) nueva(s) desde "${resolvedAlbumName}" (Google Photos).`,
        read: false,
        createdAt: nowIso
      });
    }
    saveAgencyDB(db);
    return { imported, totalFound: baseUrls.length, albumName: resolvedAlbumName, folderId: resolvedFolderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames };
  }

  async function runGooglePhotosSyncForClient(db, client) {
    client.googlePhotosSyncAlbums = Array.isArray(client.googlePhotosSyncAlbums) ? client.googlePhotosSyncAlbums : [];
    const disabled = new Set(Array.isArray(client.googlePhotosSyncDisabledUrls) ? client.googlePhotosSyncDisabledUrls : []);
    const known = new Set(client.googlePhotosSyncAlbums.map(a => a.url));
    for (const u of client.uploads || []) {
      if (u.googlePhotosAlbumUrl && !known.has(u.googlePhotosAlbumUrl) && !disabled.has(u.googlePhotosAlbumUrl)) {
        known.add(u.googlePhotosAlbumUrl);
        client.googlePhotosSyncAlbums.push({
          url: u.googlePhotosAlbumUrl,
          folderId: u.bankFolderId || googlePhotosAlbumFolderId(u.googlePhotosAlbumUrl),
          albumName: u.bankFolderName || '',
          targetFormat: u.targetFormat || 'photo_bank',
          notes: u.notes || '',
          processingMode: u.processingMode || 'edit',
          addedAt: u.uploadedAt || new Date().toISOString(),
          lastSyncedAt: null
        });
      }
    }
    let importedCount = 0;
    for (const album of client.googlePhotosSyncAlbums.slice(0, 10)) {
      try {
        const { imported } = await importGooglePhotosAlbum(db, client, album.url, {
          targetFormat: album.targetFormat || 'photo_bank',
          notes: album.notes || '',
          processingMode: album.processingMode || 'edit',
          albumName: album.albumName && album.albumName !== 'Álbum Google Photos' ? album.albumName : ''
        });
        importedCount += imported.length;
      } catch (err) {
        album.lastError = err.message;
        album.lastSyncedAt = new Date().toISOString();
      }
    }
    saveAgencyDB(db);
    return { importedCount, albums: client.googlePhotosSyncAlbums };
  }

  app.post('/api/agency/client/google-photos-sync/run', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const { importedCount, albums } = await runGooglePhotosSyncForClient(db, client);
      res.json({ success: true, importedCount, googlePhotosSyncAlbums: albums, client: sanitizeClientForPublic(client) });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/agency/client/google-photos-sync', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const targetUrl = String(req.body?.url || req.query?.url || '').trim();
    client.googlePhotosSyncAlbums = (client.googlePhotosSyncAlbums || []).filter(a => a.url !== targetUrl);
    if (targetUrl) {
      client.googlePhotosSyncDisabledUrls = [...new Set([...(client.googlePhotosSyncDisabledUrls || []), targetUrl])];
    }
    saveAgencyDB(db);
    res.json({ success: true, googlePhotosSyncAlbums: client.googlePhotosSyncAlbums, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/google-photos-sync', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const { importedCount, albums } = await runGooglePhotosSyncForClient(db, client);
      res.json({ success: true, importedCount, googlePhotosSyncAlbums: albums, client: sanitizeClientForPublic(client) });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/agency/admin/clients/:id/google-photos-sync', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const targetUrl = String(req.body?.url || req.query?.url || '').trim();
    client.googlePhotosSyncAlbums = (client.googlePhotosSyncAlbums || []).filter(a => a.url !== targetUrl);
    if (targetUrl) {
      client.googlePhotosSyncDisabledUrls = [...new Set([...(client.googlePhotosSyncDisabledUrls || []), targetUrl])];
    }
    saveAgencyDB(db);
    res.json({ success: true, googlePhotosSyncAlbums: client.googlePhotosSyncAlbums, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/client/import-google-photos', async (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const { imported, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames } = await importGooglePhotosAlbum(db, client, req.body?.photosUrl || req.body?.url, {
        targetFormat: req.body?.targetFormat,
        notes: req.body?.notes,
        processingMode: req.body?.processingMode,
        albumName: req.body?.albumName
      });
      res.json({ success: true, count: imported.length, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/import-google-photos', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const { imported, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames } = await importGooglePhotosAlbum(db, client, req.body?.photosUrl || req.body?.url, {
        targetFormat: req.body?.targetFormat,
        notes: req.body?.notes,
        processingMode: req.body?.processingMode,
        albumName: req.body?.albumName
      });
      res.json({ success: true, count: imported.length, totalFound, albumName, folderId, duplicatesCount, alreadyUsedCount, duplicateAlbumNames });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/uploads/remove-duplicates', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const idsToDelete = findSafeDuplicateUploadIds(client, {
        albumUrl: String(req.body?.albumUrl || '').trim(),
        folderId: String(req.body?.folderId || '').trim()
      });
      if (!idsToDelete.length) {
        return res.json({ success: true, removedCount: 0, message: 'No hay copias duplicadas sin usar para eliminar en este álbum.' });
      }
      const delSet = new Set(idsToDelete);
      const removed = (client.uploads || []).filter(u => delSet.has(String(u?.id || '')));
      client.uploads = (client.uploads || []).filter(u => !delSet.has(String(u?.id || '')));
      recordUploadTombstones(client, removed, { recordSourceKeys: false });
      saveAgencyDB(db);
      res.json({ success: true, removedCount: idsToDelete.length });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/client/uploads/remove-duplicates', (req, res) => {
    try {
      const token = getClientTokenFromReq(req);
      const db = readAgencyDB();
      const client = db.clients.find(c => c.token === token);
      if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
      const idsToDelete = findSafeDuplicateUploadIds(client, {
        albumUrl: String(req.body?.albumUrl || '').trim(),
        folderId: String(req.body?.folderId || '').trim()
      });
      if (!idsToDelete.length) {
        return res.json({ success: true, removedCount: 0, message: 'No hay copias duplicadas sin usar para eliminar en este álbum.' });
      }
      const delSet = new Set(idsToDelete);
      const removed = (client.uploads || []).filter(u => delSet.has(String(u?.id || '')));
      client.uploads = (client.uploads || []).filter(u => !delSet.has(String(u?.id || '')));
      recordUploadTombstones(client, removed, { recordSourceKeys: false });
      saveAgencyDB(db);
      res.json({ success: true, removedCount: idsToDelete.length });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // ── 2D. PASARELA DE PAGOS (TRANSFERENCIA + USDT TRADESHARE) ────────────
  app.get('/api/agency/payment-gateway', (req, res) => {
    res.json({ success: true, gateway: PAYMENT_GATEWAY_CONFIG });
  });

  app.post('/api/agency/client/payment-proof', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { method, amountUSD, reference, receiptImage, receiptFilename, network, notes } = req.body || {};
    const cleanRef = String(reference || '').trim();
    const cleanImg = typeof receiptImage === 'string' && receiptImage.startsWith('data:') ? receiptImage.slice(0, 2_500_000) : '';
    if (!method || (!cleanRef && !cleanImg)) {
      return res.status(400).json({ success: false, error: 'Subí o pegá la captura del comprobante, o ingresá el N° de referencia/TxHash.' });
    }

    // Primer pago de un plan contratado desde la web: monto y meses los pone el servidor
    const first = firstPaymentTerms(client);
    // El monto lo escribe el cliente: solo se acepta positivo y razonable; si no, se usa el que corresponde al plan
    const declaredUSD = Number(amountUSD);
    const validDeclaredUSD = Number.isFinite(declaredUSD) && declaredUSD > 0 && declaredUSD <= 100_000 ? declaredUSD : 0;
    const cleanMethod = String(method).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30) || 'transfer';
    const payment = {
      id: `pay_${Date.now().toString(36)}`,
      type: 'monthly',
      serviceTitle: first && first.months > 1 ? `Plan de redes · ${first.months} meses por adelantado` : 'Mensualidad / Plan Activo',
      method: cleanMethod,
      network: String(network || (cleanMethod === 'usdt' ? 'ERC20' : 'ARS/CBU')).slice(0, 40),
      amountUSD: first ? first.amountUSD : (validDeclaredUSD || client.billing?.amountDueUSD || client.plan?.monthlyPriceUSD || 0),
      ...(first && first.advanceMonths ? { advanceMonths: first.advanceMonths } : {}),
      reference: cleanRef || 'Comprobante adjunto',
      receiptImage: cleanImg,
      receiptFilename: String(receiptFilename || '').slice(0, 120),
      notes: String(notes || '').slice(0, 300),
      status: 'pending_verification',
      createdAt: new Date().toISOString()
    };

    client.billing = client.billing || {};
    client.billing.payments = client.billing.payments || [];
    client.billing.payments.unshift(payment);
    client.billing.paymentMethod = payment.method;
    client.billing.paymentStatus = 'pending_verification';

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'payment_proof',
      message: `${client.businessName} envió comprobante (${payment.method.toUpperCase()}) por US$ ${payment.amountUSD} — Esperando autorización.`
    });
    saveAgencyDB(db);
    res.json({ success: true, payment });
  });

  // ── 2E. SERVICIOS WEB & PAUTA (TIENDACLOUD, LANDING PAGE, META/GOOGLE ADS) ─
  app.get('/api/agency/one-time-services', (req, res) => {
    const db = readAgencyDB();
    // Portal de clientes ya dados de alta: ve todo; ocultar en la web solo afecta la landing pública
    res.json({ success: true, services: getEffectiveServicesCatalog(db) });
  });

  app.post('/api/agency/one-time-orders', (req, res) => {
    const db = readAgencyDB();
    const catalog = getEffectiveServicesCatalog(db);
    const { serviceId, name, businessName, email, igHandle, paymentMethod, notes, automationScope, reference, receiptImage, receiptFilename, billingMonths } = req.body || {};
    const srv = catalog.find(s => s.id === serviceId && s.visible);
    if (!srv) return res.status(400).json({ success: false, error: 'Servicio no encontrado.' });
    if (!email || !businessName) return res.status(400).json({ success: false, error: 'Marca y email requeridos.' });
    // Servicios mensuales: se pueden pagar 1, 3, 6 o 12 meses juntos con descuento
    const prepay = srv.billingType === 'monthly' ? prepayQuote(srv.priceUSD, billingMonths) : null;

    const allowedMethods = new Set(['mercadopago', 'transfer', 'card', 'usdt']);
    const method = allowedMethods.has(String(paymentMethod || '').toLowerCase())
      ? String(paymentMethod).toLowerCase()
      : 'mercadopago';
    const cleanRef = String(reference || '').trim();
    const cleanImg = typeof receiptImage === 'string' && receiptImage.startsWith('data:') ? receiptImage.slice(0, 2_500_000) : '';

    const order = {
      id: `ord_${Date.now().toString(36)}`,
      serviceId: srv.id,
      serviceTitle: srv.title,
      priceUSD: srv.priceUSD,
      billingType: srv.billingType || 'one_time',
      ...(prepay ? { billingMonths: prepay.months, prepayDiscountPct: prepay.discountPct, amountDueUSD: prepay.totalUSD } : {}),
      name: String(name || businessName).trim(),
      businessName: String(businessName).trim(),
      email: String(email).trim().toLowerCase(),
      igHandle: String(igHandle || '').replace(/^@/, '').trim(),
      paymentMethod: method,
      reference: cleanRef,
      receiptImage: cleanImg,
      receiptFilename: String(receiptFilename || '').slice(0, 120),
      automationScope: String(automationScope || '').slice(0, 300),
      notes: String(notes || '').slice(0, 800),
      status: (cleanRef || cleanImg) ? 'pending_verification' : 'pending_payment',
      createdAt: new Date().toISOString()
    };
    db.quotes = db.quotes || [];
    db.quotes.unshift(order);
    addAdminNotification(db, {
      clientId: null,
      clientName: order.businessName,
      type: 'one_time_order',
      message: `🛒 Nuevo pedido (${method.toUpperCase()}): ${srv.title} (US$ ${srv.priceUSD}${order.billingType === 'monthly' ? '/mes' : ''}${prepay && prepay.months > 1 ? ` · ${prepay.months} meses por adelantado: US$ ${prepay.totalUSD}` : ''}) — ${order.businessName} (${order.email})${cleanImg || cleanRef ? ' · Comprobante adjunto' : ''}`
    });
    saveAgencyDB(db);
    res.json({ success: true, order, service: srv });
  });

  app.post('/api/agency/client/one-time-service', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { serviceId, notes } = req.body || {};
    const srv = getEffectiveServicesCatalog(db).find(s => s.id === serviceId); // con los precios del panel
    if (!srv) return res.status(400).json({ success: false, error: 'Servicio no encontrado.' });

    client.extras = client.extras || [];
    const item = {
      id: `srvreq_${Date.now().toString(36)}`,
      serviceId: srv.id,
      title: srv.title,
      priceUSD: srv.priceUSD,
      billingType: 'one_time',
      notes: String(notes || '').slice(0, 300),
      status: 'requested',
      requestedAt: new Date().toISOString()
    };
    client.extras.unshift(item);

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'client_upsell',
      message: `🚀 ${client.businessName} (@${client.igHandle}) solicitó: ${srv.title} (US$ ${srv.priceUSD} pago único).`
    });
    saveAgencyDB(db);
    res.json({ success: true, item });
  });

  // ── 2F. ASESOR DE CRECIMIENTO & ESCANEO DE CUENTA ──────────────────────
  app.post('/api/agency/admin/clients/:id/account-audit', async (req, res) => {
   try {
    let db = readAgencyDB();
    let client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    // Si el admin pide escanear en vivo y no hay navegador abierto, intentar scrape rápido
    if (req.body?.liveScrape && !isIgBrowserBotsSuspended() && client.igHandle && !activeBrowsers.has(client.id)) {
      try {
        const cfg = resolveClientBrowserConfig(client);
        // Se lee en tu Chrome (cambia a la cuenta del cliente): ya no hace falta perfil robot ni sesión copiada.
        if (client.igConnected || client.igCredential?.data || client.chromeProfile?.loggedInAt) {
          const snapshot = await scrapeInstagramAccount({
            handle: client.igHandle,
            ...cfg,
            useMyChrome: client.igPublishMode === 'chrome' || Boolean(client.chromeProfile?.loggedInAt && !client.botBrowserProfile?.loggedInAt)
          });
          // El escaneo tarda minutos: se relee la base para no pisar pagos, DMs o altas que entraron mientras tanto
          db = readAgencyDB();
          client = db.clients.find(c => c.id === req.params.id);
          if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
          if (snapshot) {
            client.instagramSnapshot = snapshot;
            client.metrics = client.metrics || {};
            if (Number.isFinite(snapshot.followers)) {
              if (!(client.metrics.followersStart > 0)) client.metrics.followersStart = snapshot.followers;
              client.metrics.followers = snapshot.followers;
            }
            if (Number.isFinite(snapshot.postsTotal)) client.metrics.igPostsTotal = snapshot.postsTotal;
          }
        }
      } catch (e) {
        console.warn('[ACCOUNT-AUDIT] Live scrape fallback:', e.message);
      }
    }

    const audit = generateAccountGrowthAudit(client);
    client.growthAudit = audit;
    if (audit?.recommendedBio) client.recommendedBio = audit.recommendedBio;
    saveAgencyDB(db);
    res.json({ success: true, audit, client: sanitizeClientForPublic(client) });
   } catch (err) {
    console.error('[ACCOUNT-AUDIT]', err);
    if (!res.headersSent) res.status(500).json({ success: false, error: err.message || 'No se pudo generar la auditoría.' });
   }
  });

  // ── 2G. CLIENT OBJECTIVES & IMMEDIATE EXTRA CHECKOUT ──────────────────
  app.post('/api/agency/client/objectives', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const { title, target, unit } = req.body || {};
    if (!title) return res.status(400).json({ success: false, error: 'Describí tu objetivo.' });

    client.objectives = client.objectives || [];
    const obj = {
      id: `obj_${Date.now().toString(36)}`,
      title: String(title).trim().slice(0, 120),
      target: Math.max(1, Number(target) || 100),
      current: 0,
      unit: String(unit || '%').slice(0, 20),
      status: 'on_track',
      createdBy: 'client',
      createdAt: new Date().toISOString()
    };
    client.objectives.push(obj);
    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'new_objective',
      message: `🎯 ${client.businessName} planteó un nuevo objetivo: "${obj.title}" (Meta: ${obj.target} ${obj.unit}).`
    });
    saveAgencyDB(db);
    res.json({ success: true, objective: obj });
  });

  app.post('/api/agency/client/extra-checkout', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const catalog = getEffectiveServicesCatalog(db);
    const { serviceId, paymentMethod, reference, receiptImage, receiptFilename, network, notes } = req.body || {};
    const srv = catalog.find(s => s.id === serviceId);
    if (!srv) return res.status(400).json({ success: false, error: 'Servicio no encontrado.' });

    const cleanRef = String(reference || '').trim();
    const cleanImg = typeof receiptImage === 'string' && receiptImage.startsWith('data:') ? receiptImage.slice(0, 2_500_000) : '';
    if (!cleanRef && !cleanImg) {
      return res.status(400).json({ success: false, error: 'Subí o pegá la captura del comprobante, o ingresá el N° de referencia/TxHash.' });
    }

    const now = new Date().toISOString();
    const item = {
      id: `srvreq_${Date.now().toString(36)}`,
      serviceId: srv.id,
      title: srv.title,
      priceUSD: srv.priceUSD,
      billingType: srv.billingType || 'one_time',
      paymentMethod: String(paymentMethod || 'transfer').toLowerCase(),
      network: network || (paymentMethod === 'usdt' ? 'ERC20' : 'CBU/Alias'),
      reference: cleanRef || 'Comprobante adjunto',
      // La imagen queda solo en billing.payments (es lo que lee el panel): guardarla dos veces duplicaba hasta 2,5 MB.
      hasReceipt: Boolean(cleanImg),
      receiptFilename: String(receiptFilename || '').slice(0, 120),
      notes: String(notes || '').slice(0, 300),
      status: 'pending_verification',
      requestedAt: now
    };
    client.extras = client.extras || [];
    client.extras.unshift(item);

    client.billing = client.billing || {};
    client.billing.payments = client.billing.payments || [];
    client.billing.payments.unshift({
      id: `pay_${Date.now().toString(36)}`,
      type: 'service',
      extraId: item.id,
      serviceId: srv.id,
      serviceTitle: srv.title,
      method: item.paymentMethod,
      network: item.network,
      amountUSD: srv.priceUSD,
      reference: item.reference,
      receiptImage: cleanImg,
      receiptFilename: item.receiptFilename,
      notes: item.notes || `Servicio: ${srv.title}`,
      status: 'pending_verification',
      createdAt: now
    });

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'extra_paid',
      message: `💳 ¡PAGO POR CONFIRMAR! ${client.businessName} envió comprobante por ${srv.title} (US$ ${srv.priceUSD} vía ${item.paymentMethod.toUpperCase()}). Autorizalo en Panel General para habilitar su acceso.`
    });
    saveAgencyDB(db);
    res.json({
      success: true,
      item,
      confirmationMessage: `⏳ ¡Comprobante recibido para "${srv.title}"! Tu pago está en revisión y apenas el administrador lo confirme se habilitará el panel correspondiente.`
    });
  });

  app.put('/api/agency/client/posts/:postId', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada.' });
    if (post.status === 'published') {
      return res.status(400).json({ success: false, error: 'Las publicaciones ya publicadas no pueden cambiar de día.' });
    }

    const { scheduledAt } = req.body || {};
    if (!scheduledAt) return res.status(400).json({ success: false, error: 'Fecha requerida.' });
    const parsed = new Date(scheduledAt);
    if (Number.isNaN(parsed.getTime())) {
      return res.status(400).json({ success: false, error: 'Formato de fecha inválido.' });
    }

    const nowIso = new Date().toISOString();
    const prevIso = post.scheduledAt || post.publishedAt || nowIso;
    const prevDate = post.scheduledAt ? new Date(post.scheduledAt).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'sin fecha';
    const nextDateLabel = parsed.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

    if (!post.originalScheduledAt && post.scheduledAt) {
      post.originalScheduledAt = post.scheduledAt;
    }
    post.rescheduleHistory = Array.isArray(post.rescheduleHistory) ? post.rescheduleHistory : [];
    post.rescheduleHistory.unshift({
      from: prevIso,
      to: parsed.toISOString(),
      changedAt: nowIso,
      changedBy: 'client'
    });
    post.rescheduleHistory = post.rescheduleHistory.slice(0, 20);
    post.scheduledAt = parsed.toISOString();
    post.rescheduledByClient = true;
    post.rescheduledByClientAt = nowIso;
    post.rescheduledCount = (Number(post.rescheduledCount) || 0) + 1;

    client.calendarAuditLog = Array.isArray(client.calendarAuditLog) ? client.calendarAuditLog : [];
    client.calendarAuditLog.unshift({
      id: `calaud_${Date.now().toString(36)}`,
      postId: post.id,
      postTitle: (post.title || post.caption || post.type || 'Publicación').slice(0, 60),
      postType: post.type || 'feed',
      fromDate: prevIso,
      toDate: parsed.toISOString(),
      originalDate: post.originalScheduledAt || prevIso,
      changedAt: nowIso,
      seenByAdmin: false
    });
    client.calendarAuditLog = client.calendarAuditLog.slice(0, 100);

    addAdminNotification(db, {
      clientId: client.id,
      clientName: client.businessName,
      type: 'post_rescheduled',
      message: `⚠️ ${client.businessName} cambió la fecha de "${(post.title || post.caption || post.type || 'Publicación').slice(0, 42)}" del ${prevDate} al ${nextDateLabel}.`
    });
    saveAgencyDB(db);
    res.json({ success: true, post, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/calendar-audit/resolve', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { postId, auditId, action = 'ack' } = req.body || {};
    const post = postId ? (client.posts || []).find(p => p.id === postId) : null;
    if (action === 'restore' && post && post.originalScheduledAt) {
      post.scheduledAt = post.originalScheduledAt;
      post.rescheduledByClient = false;
      post.restoredByAdminAt = new Date().toISOString();
    } else if (action === 'ack' && post) {
      post.rescheduledByClient = false;
      post.rescheduleApprovedAt = new Date().toISOString();
    }
    client.calendarAuditLog = (client.calendarAuditLog || []).map(a => {
      if ((auditId && a.id === auditId) || (postId && a.postId === postId)) {
        return { ...a, seenByAdmin: true, resolution: action, resolvedAt: new Date().toISOString() };
      }
      return a;
    });
    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  function syncBillingDueNotifications(db) {
    if (!db || !Array.isArray(db.clients)) return false;
    db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let changed = false;

    for (const c of db.clients) {
      const dueStr = c.billing?.dueDate;
      if (!dueStr || c.billing?.paymentStatus === 'paid') continue;
      const due = new Date(`${dueStr}T00:00:00`);
      if (Number.isNaN(due.getTime())) continue;
      const diffDays = Math.round((due.getTime() - today.getTime()) / 86400000);
      const amt = Number(c.billing?.amountDueUSD ?? c.plan?.monthlyPriceUSD ?? 0);

      if (diffDays <= 5 && diffDays >= 0) {
        const dedupeKey = `billing_soon_${c.id}_${dueStr}`;
        if (!db.notifications.some(n => n.dedupeKey === dedupeKey)) {
          addAdminNotification(db, {
            clientId: c.id,
            clientName: c.businessName,
            type: 'billing_due_soon',
            dedupeKey,
            dueDate: dueStr,
            amountUSD: amt,
            message: diffDays === 0
              ? `⏰ Vence HOY la mensualidad de ${c.businessName} (US$ ${amt}). Avisar para abonar.`
              : `💳 Faltan ${diffDays} día(s) para el vencimiento de ${c.businessName} (${dueStr} · US$ ${amt}).`
          });
          changed = true;
        }
      } else if (diffDays < 0) {
        const dedupeKey = `billing_overdue_${c.id}_${dueStr}`;
        if (!db.notifications.some(n => n.dedupeKey === dedupeKey)) {
          addAdminNotification(db, {
            clientId: c.id,
            clientName: c.businessName,
            type: 'billing_overdue',
            dedupeKey,
            dueDate: dueStr,
            amountUSD: amt,
            message: `🔴 Cuenta VENCIDA hace ${Math.abs(diffDays)} día(s): ${c.businessName} (${dueStr} · US$ ${amt}).`
          });
          changed = true;
        }
      }
    }
    if (changed) saveAgencyDB(db);
    return changed;
  }

  // ── 3. ADMIN PANEL: MULTI-CLIENT, WALLET, NOTES & AI AGENTS ────────────
  app.get('/api/agency/admin/overview', (req, res) => {
    const db = readAgencyDB();
    syncBillingDueNotifications(db);
    const clients = db.clients.map(c => {
      const sessionPath = path.join(DATA_DIR, c.sessionFile || `instagram_auth_${c.igHandle}.json`);
      const hasSessionFile = fs.existsSync(sessionPath);
      const hasProfileDir = c.browserProfileDir && fs.existsSync(c.browserProfileDir);
      return {
        ...sanitizeClientForPublic(c),
        hasSessionFile,
        hasProfileDir,
        browserActive: activeBrowsers.has(c.id)
      };
    });

    const bots = {};
    for (const [k, v] of activeProcesses.entries()) {
      bots[k] = { pid: v.pid, status: v.status, startedAt: v.startedAt, logs: v.logs.slice(-25) };
    }

    res.json({
      success: true,
      clients,
      notifications: db.notifications,
      unreadCount: db.notifications.filter(n => !n.read).length,
      walletSummary: computeWalletSummary(db),
      adminNotes: db.adminNotes || '',
      portalMusic: db.portalMusic || DEFAULT_PORTAL_MUSIC,
      supportTickets: db.supportTickets || [],
      demoLeads: db.demoLeads || [],
      bots,
      settings: db.settings || { botStaggerMinutes: 5, fontPreset: 'classic' },
      pricingConfig: getEffectivePricingConfig(db),
      servicesCatalog: getEffectiveServicesCatalog(db),
      auroraAvailable: fs.existsSync(AURORA_ROOT)
    });
  });

  app.get('/api/agency/admin/settings', (req, res) => {
    const db = readAgencyDB();
    res.json({
      success: true,
      settings: db.settings || { botStaggerMinutes: 5, fontPreset: 'classic' },
      pricingConfig: getEffectivePricingConfig(db),
      servicesCatalog: getEffectiveServicesCatalog(db)
    });
  });

  app.put('/api/agency/admin/settings', (req, res) => {
    const db = readAgencyDB();
    const cur = db.settings || { botStaggerMinutes: 5, fontPreset: 'classic' };
    const stagger = Number(req.body?.botStaggerMinutes);

    let nextPricingConfig = cur.pricingConfig;
    if (req.body?.pricingConfig && typeof req.body.pricingConfig === 'object') {
      const p = req.body.pricingConfig;
      nextPricingConfig = {
        ...(cur.pricingConfig || {}),
        ...(Number.isFinite(Number(p.baseManagementUSD)) ? { baseManagementUSD: Number(p.baseManagementUSD) } : {}),
        ...(Number.isFinite(Number(p.perFeedPostUSD)) ? { perFeedPostUSD: Number(p.perFeedPostUSD) } : {}),
        ...(Number.isFinite(Number(p.perReelUSD)) ? { perReelUSD: Number(p.perReelUSD) } : {}),
        ...(Number.isFinite(Number(p.perDailyStorySlotUSD)) ? { perDailyStorySlotUSD: Number(p.perDailyStorySlotUSD) } : {}),
        ...(Number.isFinite(Number(p.extraPlatformUSD)) ? { extraPlatformUSD: Number(p.extraPlatformUSD) } : {}),
        contentCreationMultiplier: {
          ...(cur.pricingConfig?.contentCreationMultiplier || PRICING_CONFIG.contentCreationMultiplier),
          ...(p.contentCreationMultiplier || {})
        },
        addons: {
          ...(cur.pricingConfig?.addons || PRICING_CONFIG.addons),
          ...(p.addons || {})
        },
        currencies: {
          USD: { symbol: 'US$', rate: 1 },
          ARS: { symbol: 'ARS $', rate: Number(p.currencies?.ARS?.rate) || cur.pricingConfig?.currencies?.ARS?.rate || PRICING_CONFIG.currencies.ARS.rate },
          BRL: { symbol: 'R$', rate: Number(p.currencies?.BRL?.rate) || cur.pricingConfig?.currencies?.BRL?.rate || PRICING_CONFIG.currencies.BRL.rate }
        }
      };
    }

    let nextServicePrices = cur.servicePrices || {};
    if (req.body?.servicePrices && typeof req.body.servicePrices === 'object') {
      nextServicePrices = { ...nextServicePrices };
      for (const [k, v] of Object.entries(req.body.servicePrices)) {
        const num = Number(v);
        if (Number.isFinite(num) && num >= 0) nextServicePrices[k] = num;
      }
    }

    db.settings = {
      ...cur,
      botStaggerMinutes: Number.isFinite(stagger) ? Math.max(0, Math.min(60, Math.round(stagger))) : (cur.botStaggerMinutes ?? 5),
      fontPreset: ['classic', 'editorial', 'modern', 'minimal', 'warm', 'luxury', 'tech'].includes(req.body?.fontPreset)
        ? req.body.fontPreset
        : (cur.fontPreset || 'classic'),
      pricingConfig: nextPricingConfig,
      servicePrices: nextServicePrices
    };
    saveAgencyDB(db);
    res.json({
      success: true,
      settings: db.settings,
      pricingConfig: getEffectivePricingConfig(db),
      servicesCatalog: getEffectiveServicesCatalog(db)
    });
  });

  app.post('/api/agency/admin/payments/authorize', (req, res) => {
    const db = readAgencyDB();
    const { sourceType, clientId, paymentId, orderId, action, rejectionReason } = req.body || {};
    const act = action === 'reject' ? 'reject' : 'approve';
    const now = new Date().toISOString();

    if (sourceType === 'quote_order' || orderId) {
      const order = (db.quotes || []).find(q => q.id === orderId);
      if (!order) return res.status(404).json({ success: false, error: 'Pedido no encontrado.' });
      // Ya resuelto (doble clic o dos pestañas): no duplicar el servicio ni cambiar fechas
      if ((act === 'approve' && ['paid', 'approved'].includes(order.status)) || (act === 'reject' && order.status === 'rejected')) return res.json({ success: true, order, alreadyDone: true, walletSummary: computeWalletSummary(db) });
      if (act === 'approve') {
        order.status = 'paid';
        order.approvedAt = now;
        const linkedClient = (db.clients || []).find(c =>
          (order.clientId && c.id === order.clientId) ||
          (order.email && c.email?.toLowerCase() === order.email.toLowerCase())
        );
        if (linkedClient) {
          linkedClient.extras = linkedClient.extras || [];
          linkedClient.extras.unshift({
            id: `srvreq_${Date.now().toString(36)}`,
            serviceId: order.serviceId,
            title: order.serviceTitle,
            priceUSD: order.priceUSD,
            billingType: order.billingType || 'one_time',
            // Servicio mensual pagado por varios meses desde la web
            ...(order.billingMonths > 1 ? { billingMonths: order.billingMonths, prepayDiscountPct: order.prepayDiscountPct, amountPaidUSD: order.amountDueUSD } : {}),
            paymentMethod: order.paymentMethod || 'transfer',
            reference: order.reference || 'Aprobado por Admin',
            status: 'approved',
            requestedAt: order.createdAt,
            approvedAt: now
          });
          unlockPanelsForService(linkedClient, order.serviceId);
        }
      } else {
        order.status = 'rejected';
        order.rejectedAt = now;
        order.rejectionReason = String(rejectionReason || 'Comprobante no verificado').slice(0, 200);
      }
      saveAgencyDB(db);
      return res.json({ success: true, order, walletSummary: computeWalletSummary(db) });
    }

    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    const payment = (client.billing?.payments || []).find(p => p.id === paymentId);
    if (!payment) return res.status(404).json({ success: false, error: 'Pago no encontrado.' });
    if ((act === 'approve' && ['paid', 'approved'].includes(payment.status)) || (act === 'reject' && payment.status === 'rejected')) return res.json({ success: true, payment, alreadyDone: true, walletSummary: computeWalletSummary(db) });

    if (act === 'approve') {
      payment.status = 'approved';
      payment.approvedAt = now;
      if (payment.type === 'service' || payment.extraId || payment.serviceId) {
        const extra = (client.extras || []).find(e => e.id === payment.extraId || (payment.serviceId && e.serviceId === payment.serviceId && e.status === 'pending_verification'));
        if (extra) {
          extra.status = 'approved';
          extra.approvedAt = now;
        }
        unlockPanelsForService(client, payment.serviceId || extra?.serviceId);
      } else {
        approveMonthlyPayment(client, payment, { at: now });
        unlockPanelsForService(client, 'monthly_plan');
      }
      client.status = 'active';
    } else {
      payment.status = 'rejected';
      payment.rejectedAt = now;
      payment.rejectionReason = String(rejectionReason || 'Comprobante no verificado').slice(0, 200);
      if (payment.type === 'service' || payment.extraId) {
        const extra = (client.extras || []).find(e => e.id === payment.extraId);
        if (extra) {
          extra.status = 'rejected';
          extra.rejectionReason = payment.rejectionReason;
        }
      } else if (client.billing.paymentStatus === 'pending_verification') {
        client.billing.paymentStatus = 'rejected';
      }
    }

    saveAgencyDB(db);
    res.json({
      success: true,
      payment,
      client: sanitizeClientForPublic(client),
      walletSummary: computeWalletSummary(db)
    });
  });

  app.put('/api/agency/admin/clients/:id/panels', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });

    const { enabledPanels, serviceConfigs, botConfig } = req.body || {};
    if (enabledPanels && typeof enabledPanels === 'object') {
      client.enabledPanels = {
        ...(client.enabledPanels || {}),
        ...(enabledPanels.redes !== undefined ? { redes: Boolean(enabledPanels.redes) } : {}),
        ...(enabledPanels.dms !== undefined ? { dms: Boolean(enabledPanels.dms) } : {}),
        ...(enabledPanels.comments !== undefined ? { comments: Boolean(enabledPanels.comments) } : {}),
        ...(enabledPanels.tienda !== undefined ? { tienda: Boolean(enabledPanels.tienda) } : {}),
        ...(enabledPanels.landing !== undefined ? { landing: Boolean(enabledPanels.landing) } : {}),
        ...(enabledPanels.ads !== undefined ? { ads: Boolean(enabledPanels.ads) } : {}),
        ...(enabledPanels.automation !== undefined ? { automation: Boolean(enabledPanels.automation) } : {}),
        ...(enabledPanels.follow !== undefined ? { follow: Boolean(enabledPanels.follow) } : {})
      };
    }
    if (botConfig && typeof botConfig === 'object') {
      const cur = computeClientBotConfig(client);
      client.botConfig = {
        autoPublisher: botConfig.autoPublisher !== undefined ? Boolean(botConfig.autoPublisher) : cur.autoPublisher,
        dmRound: botConfig.dmRound !== undefined ? Boolean(botConfig.dmRound) : cur.dmRound,
        commentsRound: botConfig.commentsRound !== undefined ? Boolean(botConfig.commentsRound) : cur.commentsRound,
        tiktokPublisher: botConfig.tiktokPublisher !== undefined ? Boolean(botConfig.tiktokPublisher) : cur.tiktokPublisher
      };
      client.botConfigUpdatedAt = new Date().toISOString();
      client.dmAutoSchedule = client.botConfig.dmRound;
    }
    if (serviceConfigs && typeof serviceConfigs === 'object') {
      client.serviceConfigs = { ...(client.serviceConfigs || {}), ...serviceConfigs };
    }
    saveAgencyDB(db);
    res.json({
      success: true,
      client: sanitizeClientForPublic(client),
      enabledPanels: computeClientEnabledPanels(client),
      botConfig: computeClientBotConfig(client)
    });
  });

  app.put('/api/agency/admin/clients/:id/bots', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });

    const src = req.body?.botConfig && typeof req.body.botConfig === 'object' ? req.body.botConfig : (req.body || {});
    const cur = computeClientBotConfig(client);
    const next = {
      autoPublisher: src.autoPublisher !== undefined ? Boolean(src.autoPublisher) : cur.autoPublisher,
      dmRound: src.dmRound !== undefined ? Boolean(src.dmRound) : cur.dmRound,
      commentsRound: src.commentsRound !== undefined ? Boolean(src.commentsRound) : cur.commentsRound,
      tiktokPublisher: src.tiktokPublisher !== undefined ? Boolean(src.tiktokPublisher) : cur.tiktokPublisher
    };
    client.botConfig = next;
    client.botConfigUpdatedAt = new Date().toISOString();
    client.dmAutoSchedule = next.dmRound;
    if (src.commentsRound !== undefined) {
      client.enabledPanels = { ...(client.enabledPanels || {}), comments: next.commentsRound };
    }
    saveAgencyDB(db);
    res.json({
      success: true,
      client: sanitizeClientForPublic(client),
      botConfig: computeClientBotConfig(client),
      enabledPanels: computeClientEnabledPanels(client)
    });
  });

  app.post('/api/agency/demo-access', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const whatsapp = String(req.body?.whatsapp || '').trim();
    if (!email || !email.includes('@') || !whatsapp || whatsapp.length < 6) {
      return res.status(400).json({ success: false, error: 'Ingresá un email válido y tu número de WhatsApp.' });
    }
    const db = readAgencyDB();
    db.demoLeads = db.demoLeads || [];
    db.demoLeads.unshift({
      id: `lead_${Date.now().toString(36)}`,
      email,
      whatsapp,
      createdAt: new Date().toISOString()
    });
    // Ruta pública: se guardan los últimos 500 para que nadie pueda inflar la base mandando formularios.
    if (db.demoLeads.length > 500) db.demoLeads.length = 500;
    addAdminNotification(db, 'demo_lead', 'Nuevo acceso al Panel Demo', `${email} · WhatsApp: ${whatsapp}`);
    // Solo el cliente demo. Antes, si no existía, devolvía el token del primer cliente real (acceso a su cuenta).
    const demoClient = db.clients.find(c => c.id === 'cli_palermo_ba' || c.token === 'tok_palermo_demo');
    saveAgencyDB(db);
    if (!demoClient) return res.status(404).json({ success: false, error: 'Demo no disponible.' });
    res.json({ success: true, token: demoClient.token, client: sanitizeClientForPublic(demoClient) });
  });

  const LOCAL_GOOGLE_CLIENT_ID = (db = null) => {
    const settingsId = db?.settings?.googleClientId;
    const configured = String(settingsId || process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
    const legacyClientIds = new Set([
      '482874510943-sdkeab49ci0g8frs65npb6l4g1bfeih4.apps.googleusercontent.com'
    ]);
    if (!configured || legacyClientIds.has(configured)) {
      return '952566161541-qeuesvhhrgn13us4av1fi7dbov8gjita.apps.googleusercontent.com';
    }
    return configured;
  };
  const LOCAL_ADMIN_GOOGLE_EMAILS = () => {
    const envList = String(process.env.ADMIN_GOOGLE_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    return new Set(['iuratobraian@gmail.com', 'karen84074070@gmail.com', 'karen8407407080@gmail.com', 'braiurato@gmail.com', 'karen@karenstudio.com', 'admin@karenstudio.com', ...envList]);
  };

  async function verifyLocalGoogleIdToken(idToken, db = null) {
    if (!idToken || typeof idToken !== 'string') throw new Error('Token de Google inválido.');
    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, { signal: AbortSignal.timeout(10_000) });
    const payload = await r.json().catch(() => ({}));
    if (!r.ok) {
      const reason = payload?.error_description || payload?.error || `HTTP ${r.status}`;
      throw new Error(`No se pudo verificar el token de Google (${reason}).`);
    }
    const expectedAud = LOCAL_GOOGLE_CLIENT_ID(db);
    if (expectedAud && payload.aud !== expectedAud) {
      throw new Error(`Google Client ID no coincide (esperado ${expectedAud.slice(0, 16)}…, recibido ${String(payload.aud || '').slice(0, 16)}…).`);
    }
    if (!['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss)) throw new Error('Emisor de Google inválido.');
    if (!payload.email) throw new Error('Cuenta de Google sin email.');
    // Igual que en la nube: un email sin verificar no alcanza para entrar como ese cliente o como admin.
    if (payload.email_verified !== true && payload.email_verified !== 'true') throw new Error('El email de Google no está verificado.');
    return {
      sub: String(payload.sub || ''),
      email: String(payload.email || '').trim().toLowerCase(),
      name: String(payload.name || payload.given_name || payload.email.split('@')[0]).trim(),
      picture: String(payload.picture || '').trim()
    };
  }

  app.get('/api/agency/auth/google-config', (req, res) => {
    const db = readAgencyDB();
    res.json({ success: true, clientId: LOCAL_GOOGLE_CLIENT_ID(db) });
  });

  app.post('/api/agency/auth/google', async (req, res) => {
    try {
      const { credential, mode = 'client' } = req.body || {};
      const db = readAgencyDB();
      const profile = await verifyLocalGoogleIdToken(credential, db);

      if (mode === 'admin') {
        const allowed = LOCAL_ADMIN_GOOGLE_EMAILS();
        (db.settings?.adminEmails || []).forEach(e => { if (e) allowed.add(String(e).trim().toLowerCase()); });
        if (!allowed.has(profile.email)) {
          return res.status(403).json({
            success: false,
            error: `La cuenta ${profile.email} no tiene permisos de Dirección.`
          });
        }
        return res.json({
          success: true,
          token: issueAdminToken(),
          expiresIn: 12 * 60 * 60,
          user: { email: profile.email, name: profile.name, picture: profile.picture, role: 'admin' }
        });
      }

      db.clients = db.clients || [];
      let client = db.clients.find(c =>
        (c.googleSub && c.googleSub === profile.sub) ||
        (c.email && String(c.email).trim().toLowerCase() === profile.email)
      );
      let isNewUser = false;
      if (!client) {
        isNewUser = true;
        const baseHandle = profile.email.split('@')[0].replace(/[^a-z0-9._]/gi, '').toLowerCase() || 'marca';
        client = {
          id: `cli_g_${Date.now().toString(36)}`,
          token: `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`,
          googleSub: profile.sub,
          businessName: profile.name,
          contactName: profile.name,
          email: profile.email,
          whatsapp: '',
          igHandle: baseHandle,
          niche: 'Marca Digital',
          profilePicUrl: profile.picture || '',
          createdAt: new Date().toISOString(),
          authProvider: 'google',
          billing: { paymentStatus: 'pending', monthlyUSD: 0, currency: 'USD' },
          enabledPanels: { redes: true },
          metrics: { followers: 0, reach: 0, interactions: 0 },
          objectives: [],
          uploads: [],
          posts: [],
          recommendations: []
        };
        db.clients.unshift(client);
        addAdminNotification(db, 'new_client_google', `Nuevo registro con Google: ${profile.name}`, `${profile.email} ingresó al Panel de Clientes.`);
        saveAgencyDB(db);
      } else {
        let dirty = false;
        if (!client.googleSub && profile.sub) { client.googleSub = profile.sub; dirty = true; }
        if (!client.profilePicUrl && profile.picture) { client.profilePicUrl = profile.picture; dirty = true; }
        if (!client.token) { client.token = `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`; dirty = true; }
        if (dirty) saveAgencyDB(db);
      }

      res.json({
        success: true,
        token: client.token,
        client: sanitizeClientForPublic(client),
        isNewUser,
        user: { email: profile.email, name: profile.name, picture: profile.picture }
      });
    } catch (err) {
      res.status(401).json({ success: false, error: err?.message || 'Error autenticando con Google.' });
    }
  });

  app.post('/api/agency/client/recommendations/:recId/ack', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Token requerido' });
    const rec = (client.recommendations || []).find(r => r.id === req.params.recId);
    if (!rec) return res.status(404).json({ success: false, error: 'Recomendación no encontrada' });
    rec.readAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, recommendation: rec });
  });

  app.post('/api/agency/support/tickets', (req, res) => {
    const { name, email, whatsapp, category, subject, message, priority } = req.body || {};
    if (!message || String(message).trim().length < 5) {
      return res.status(400).json({ success: false, error: 'Contanos brevemente tu consulta o inconveniente.' });
    }
    const db = readAgencyDB();
    const token = getClientTokenFromReq(req);
    const client = token ? db.clients.find(c => c.token === token) : null;
    db.supportTickets = db.supportTickets || [];
    const nowIso = new Date().toISOString();
    const cleanMsg = String(message).trim();
    const cleanSubject = String(subject || cleanMsg.slice(0, 70)).trim();
    const ticket = {
      id: `tkt_${Date.now().toString(36)}`,
      clientId: client ? client.id : null,
      name: String(name || client?.contactName || client?.businessName || 'Visitante').trim(),
      email: String(email || client?.email || '').trim().toLowerCase(),
      whatsapp: String(whatsapp || client?.whatsapp || '').trim(),
      category: String(category || 'other').trim(),
      subject: cleanSubject,
      priority: priority === 'vip' || client?.billing?.paymentStatus === 'paid' ? 'vip' : 'normal',
      status: 'open',
      createdAt: nowIso,
      updatedAt: nowIso,
      messages: [
        {
          id: `msg_${Date.now().toString(36)}_u`,
          sender: 'user',
          senderName: String(name || client?.contactName || client?.businessName || 'Cliente').trim(),
          text: cleanMsg,
          isAutomated: false,
          createdAt: nowIso
        },
        {
          id: `msg_${Date.now().toString(36)}_sys`,
          sender: 'system',
          senderName: '🤖 Asistente Karen Studio',
          text: '¡Recibimos tu reclamo/consulta! Nuestro equipo de soporte ya fue notificado y te responderá por este mismo chat a la brevedad.',
          isAutomated: true,
          createdAt: new Date(Date.now() + 1000).toISOString()
        }
      ]
    };
    db.supportTickets.unshift(ticket);
    addAdminNotification(db, 'support_ticket', `🛟 Nuevo reclamo de soporte (${ticket.category})`, `${ticket.name}: ${cleanSubject.slice(0, 80)}`);
    saveAgencyDB(db);
    res.json({ success: true, ticket });
  });

  app.get('/api/agency/client/support', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Token requerido' });
    const tickets = (db.supportTickets || [])
      .filter(t => t.clientId === client.id || (client.email && String(t.email || '').toLowerCase() === String(client.email).toLowerCase()))
      .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
    res.json({ success: true, tickets });
  });

  app.get('/api/agency/support/tickets/:id', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const isAdmin = isAdminToken(token);
    const client = !isAdmin && token ? db.clients.find(c => c.token === token) : null;
    const ticket = (db.supportTickets || []).find(t => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ success: false, error: 'Ticket no encontrado' });
    if (!isAdmin && (!client || (ticket.clientId !== client.id && String(ticket.email || '').toLowerCase() !== String(client.email || '').toLowerCase()))) {
      return res.status(403).json({ success: false, error: 'Sin acceso a este ticket' });
    }
    res.json({ success: true, ticket });
  });

  app.post('/api/agency/support/tickets/:id/messages', (req, res) => {
    const token = getClientTokenFromReq(req);
    const text = String(req.body?.text || req.body?.message || '').trim();
    if (!text) return res.status(400).json({ success: false, error: 'Escribí un mensaje.' });
    const db = readAgencyDB();
    const isAdmin = isAdminToken(token);
    const client = !isAdmin && token ? db.clients.find(c => c.token === token) : null;
    if (!isAdmin && !client) return res.status(401).json({ success: false, error: 'Sesión requerida' });
    const ticket = (db.supportTickets || []).find(t => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ success: false, error: 'Ticket no encontrado' });
    const nowIso = new Date().toISOString();
    ticket.messages = Array.isArray(ticket.messages) ? ticket.messages : [];
    ticket.messages.push({
      id: `msg_${Date.now().toString(36)}`,
      sender: isAdmin ? 'admin' : 'user',
      senderName: isAdmin ? '🛡️ Soporte Karen Studio' : (client?.contactName || client?.businessName || ticket.name || 'Cliente'),
      text,
      isAutomated: false,
      createdAt: nowIso
    });
    ticket.updatedAt = nowIso;
    if (ticket.status !== 'closed') {
      ticket.status = isAdmin ? 'pending_user' : 'pending_admin';
    }
    if (!isAdmin) {
      addAdminNotification(db, 'support_reply', `💬 Respuesta en reclamo: ${ticket.subject || ticket.id}`, `${ticket.name}: ${text.slice(0, 80)}`);
    }
    saveAgencyDB(db);
    res.json({ success: true, ticket });
  });

  app.get('/api/agency/admin/support', (req, res) => {
    const db = readAgencyDB();
    res.json({ success: true, tickets: db.supportTickets || [] });
  });

  app.get('/api/agency/admin/clients/:id/portal-session', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (!client.token) {
      client.token = `tok_${crypto.randomBytes(18).toString('hex')}`;
      saveAgencyDB(db);
    }
    res.json({ success: true, token: client.token, client: sanitizeClientForPublic(client), preview: true });
  });

  app.get('/api/agency/admin/support/unread-count', (req, res) => {
    const db = readAgencyDB();
    const openCount = (db.supportTickets || []).filter(t => t.status === 'open' || t.status === 'pending_admin').length;
    res.json({ success: true, count: openCount });
  });

  app.put('/api/agency/admin/support/:id', (req, res) => {
    const db = readAgencyDB();
    const t = (db.supportTickets || []).find(x => x.id === req.params.id);
    if (!t) return res.status(404).json({ success: false, error: 'Ticket no encontrado' });
    if (req.body?.status) t.status = String(req.body.status);
    if (req.body?.reply && String(req.body.reply).trim()) {
      t.messages = t.messages || [];
      t.messages.push({ id: `msg_${Date.now().toString(36)}`, sender: 'admin', senderName: '🛡️ Soporte Karen Studio', text: String(req.body.reply).trim(), createdAt: new Date().toISOString() });
    }
    t.updatedAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, ticket: t });
  });

  // ── TIENDACLOUD OPERATIONAL BRIDGE (LOCAL PROXY) ────────────────────────
  const TC_CONVEX_SITE = (process.env.TIENDACLOUD_CONVEX_SITE_URL || 'https://rare-pika-277.convex.site').replace(/\/+$/, '');
  const TC_BRIDGE_KEY = process.env.TIENDACLOUD_AGENCY_BRIDGE_SECRET || ''; // definido en .env.local

  async function callLocalTiendaCloudBridge(endpoint, { method = 'GET', body = null } = {}) {
    const r = await fetch(`${TC_CONVEX_SITE}${endpoint}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-agency-bridge-key': TC_BRIDGE_KEY },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || data.success === false) {
      throw new Error(data.error || `TiendaCloud bridge HTTP ${r.status}`);
    }
    return data;
  }

  app.get('/api/agency/admin/tiendacloud/stores', async (req, res) => {
    try { res.json(await callLocalTiendaCloudBridge('/api/agency/tiendacloud/stores')); }
    catch (err) { res.status(502).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/tiendacloud/stores', async (req, res) => {
    try {
      const payload = req.body || {};
      const data = await callLocalTiendaCloudBridge('/api/agency/tiendacloud/stores', { method: 'POST', body: payload });
      if (payload.agencyClientId && data.store?.slug) {
        const db = readAgencyDB();
        const client = (db.clients || []).find(c => c.id === payload.agencyClientId);
        if (client) {
          client.tiendacloudSlug = data.store.slug;
          client.enabledPanels = { ...(client.enabledPanels || {}), tienda: true };
          client.socialLinks = {
            ...(client.socialLinks || {}),
            storeUrl: data.store.customDomain
              ? (data.store.customDomain.startsWith('http') ? data.store.customDomain : `https://${data.store.customDomain}`)
              : data.store.vercelUrl
          };
          saveAgencyDB(db);
        }
      }
      res.json(data);
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });

  app.get('/api/agency/admin/tiendacloud/store/:slug', async (req, res) => {
    try {
      const data = await callLocalTiendaCloudBridge(`/api/agency/tiendacloud/store?slug=${encodeURIComponent(req.params.slug)}`);
      res.json(data);
    } catch (err) { res.status(404).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/tiendacloud/store/:slug/products', async (req, res) => {
    try {
      const data = await callLocalTiendaCloudBridge('/api/agency/tiendacloud/products/upsert', {
        method: 'POST',
        body: { storeSlug: req.params.slug, product: req.body }
      });
      res.json(data);
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/tiendacloud/store/:slug/stock', async (req, res) => {
    try {
      const data = await callLocalTiendaCloudBridge('/api/agency/tiendacloud/products/stock', {
        method: 'POST',
        body: { storeSlug: req.params.slug, ...(req.body || {}) }
      });
      res.json(data);
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });

  app.delete('/api/agency/admin/tiendacloud/store/:slug/products/:productId', async (req, res) => {
    try {
      const data = await callLocalTiendaCloudBridge('/api/agency/tiendacloud/products/delete', {
        method: 'POST',
        body: { storeSlug: req.params.slug, productId: req.params.productId }
      });
      res.json(data);
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/tiendacloud/store/:slug/orders/:orderId/status', async (req, res) => {
    try {
      const data = await callLocalTiendaCloudBridge('/api/agency/tiendacloud/orders/status', {
        method: 'POST',
        body: { storeSlug: req.params.slug, orderId: req.params.orderId, status: req.body?.status }
      });
      res.json(data);
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/tiendacloud/clients/:clientId/link', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.clientId);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const slug = String(req.body?.slug || req.body?.storeSlug || '').trim().toLowerCase();
      client.tiendacloudSlug = slug;
      if (slug) {
        client.enabledPanels = { ...(client.enabledPanels || {}), tienda: true };
        client.socialLinks = {
          ...(client.socialLinks || {}),
          storeUrl: req.body?.storeUrl || `https://tiendacloud-portal.vercel.app/tienda/${slug}`
        };
        try {
          await callLocalTiendaCloudBridge('/api/agency/tiendacloud/stores', {
            method: 'POST',
            body: { slug, name: client.businessName || client.name, agencyManaged: true, agencyClientId: client.id }
          });
        } catch {}
      }
      saveAgencyDB(db);
      res.json({ success: true, client: sanitizeClientForPublic(client) });
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });

  app.get('/api/agency/client/tiendacloud', async (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Token requerido' });
    const slug = (client.tiendacloudSlug || '').trim();
    if (!slug) return res.json({ success: true, linked: false, store: null });
    try {
      const data = await callLocalTiendaCloudBridge(`/api/agency/tiendacloud/store?slug=${encodeURIComponent(slug)}`);
      res.json({ success: true, linked: true, ...data });
    } catch (err) {
      res.json({ success: true, linked: true, slug, error: err.message, summary: null });
    }
  });

  app.post('/api/agency/admin/login', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const attempt = adminLoginAttempts.get(ip);
    if (attempt && attempt.resetAt > now && attempt.count >= 8) {
      return res.status(429).json({ success: false, error: 'Demasiados intentos. Esperá unos minutos.' });
    }
    const expected = String(process.env.ADMIN_PASSWORD || '');
    if (!expected) {
      return res.status(503).json({ success: false, error: 'ADMIN_PASSWORD no está configurada.' });
    }
    const supplied = Buffer.from(String(req.body?.password || ''));
    const expectedBuffer = Buffer.from(expected);
    const valid = supplied.length === expectedBuffer.length && crypto.timingSafeEqual(supplied, expectedBuffer);
    if (!valid) {
      const next = attempt && attempt.resetAt > now ? attempt : { count: 0, resetAt: now + 10 * 60 * 1000 };
      next.count += 1;
      adminLoginAttempts.set(ip, next);
      return res.status(401).json({ success: false, error: 'Contraseña incorrecta.' });
    }
    adminLoginAttempts.delete(ip);
    res.json({ success: true, token: issueAdminToken(), expiresIn: ADMIN_SESSION_TTL_MS / 1000 });
  });

  app.get('/api/agency/music', (req, res) => {
    const db = readAgencyDB();
    res.json({ success: true, music: db.portalMusic || DEFAULT_PORTAL_MUSIC });
  });

  app.put('/api/agency/admin/music', (req, res) => {
    const db = readAgencyDB();
    const { youtubeUrl, title, enabled, volume } = req.body || {};
    const current = db.portalMusic || { ...DEFAULT_PORTAL_MUSIC };
    const vid = youtubeUrl !== undefined ? extractYoutubeVideoId(youtubeUrl) : current.videoId;
    if (youtubeUrl && !vid) {
      return res.status(400).json({ success: false, error: 'Pegá un link válido de YouTube (ej: https://www.youtube.com/watch?v=...).' });
    }
    db.portalMusic = {
      youtubeUrl: youtubeUrl !== undefined ? String(youtubeUrl).trim() : current.youtubeUrl,
      videoId: vid || current.videoId,
      title: title !== undefined ? String(title).trim().slice(0, 80) : current.title,
      enabled: enabled !== undefined ? Boolean(enabled) : current.enabled,
      volume: volume !== undefined ? Math.max(5, Math.min(100, Number(volume) || 35)) : current.volume
    };
    saveAgencyDB(db);
    res.json({ success: true, music: db.portalMusic });
  });

  app.put('/api/agency/admin/notes', (req, res) => {
    const db = readAgencyDB();
    db.adminNotes = String(req.body?.notes || '').slice(0, 5000);
    saveAgencyDB(db);
    res.json({ success: true, adminNotes: db.adminNotes });
  });

  app.post('/api/agency/admin/clients/:id/analyze-image', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const { uploadId, imageUrl, format = 'feed', notes = '' } = req.body || {};
      const upload = uploadId ? (client.uploads || []).find(u => u.id === uploadId) : null;
      const targetUrl = upload?.url || imageUrl;
      if (!targetUrl) return res.status(400).json({ success: false, error: 'Falta imagen para analizar.' });

      const analysis = await analyzeImageAndDraftCopy({
        imageUrl: targetUrl,
        client,
        format,
        notes: notes || upload?.notes || ''
      });
      res.json({ success: true, analysis });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/marketing-agent', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const { prompt, format = 'feed' } = req.body || {};
      if (!prompt) return res.status(400).json({ success: false, error: 'Escribí una consulta para el agente de marketing.' });

      const result = await runTrainedMarketingAgent({ client, prompt, format });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/instagram-scrape', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (!client.igHandle) return res.status(400).json({ success: false, error: 'Falta el usuario de Instagram del cliente.' });
    if (activeBrowsers.has(client.id) || activeScrapes.has(client.id)) {
      return res.status(409).json({ success: false, error: 'Cerrá el perfil de Instagram de este cliente antes de iniciar la recolección.' });
    }

    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    const scrapeKey = `${client.id}:ig_scrape`;
    const procInfo = {
      pid: process.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🔍 Recolectando perfil @${client.igHandle} desde Instagram (${cfg.profileName || path.basename(cfg.profileDir)})...`]
    };
    activeProcesses.set(scrapeKey, procInfo);
    activeScrapes.add(client.id);
    try {
      // 1) Intentar primero por API oficial de Meta si el cliente está conectado
      if (client.metaInstagram?.accessToken && req.body?.forceBot !== true) {
        try {
          const dbMeta = readAgencyDB();
          const metaCfg = resolveMetaConfig(dbMeta.settings);
          const analytics = await getInstagramAnalytics({
            accessToken: client.metaInstagram.accessToken,
            igUserId: client.metaInstagram.igUserId || 'me',
            mediaLimit: 25,
            apiVersion: metaCfg.apiVersion
          });
          const freshDb = readAgencyDB();
          const target = freshDb.clients.find(c => c.id === client.id);
          if (target) {
            applyMetaAnalyticsToClient(target, analytics);
            const today = new Date().toISOString().slice(0, 10);
            target.statsHistory = Array.isArray(target.statsHistory) ? target.statsHistory : [];
            const dayEntry = {
              date: today,
              followers: target.metrics?.followers || 0,
              postsPublished: (target.posts || []).filter(p => p.status === 'published').length,
              reachMonthly: target.metrics?.reachMonthly || 0,
              engagementRate: target.metrics?.engagementRate || 0,
              source: 'Meta Instagram API',
              collectedAt: new Date().toISOString()
            };
            const idx = target.statsHistory.findIndex(s => s.date === today);
            if (idx >= 0) target.statsHistory[idx] = dayEntry;
            else target.statsHistory.unshift(dayEntry);
            target.statsHistory = target.statsHistory.slice(0, 90);
            upsertClientMonthlyStats(target, {
              followersEnd: target.metrics?.followers || 0,
              postsPublished: dayEntry.postsPublished,
              reachMonthly: target.metrics?.reachMonthly || 0,
              engagementRate: target.metrics?.engagementRate || 0
            });
            saveAgencyDB(freshDb);
            procInfo.status = 'completed';
            appendLog(scrapeKey, `✅ API Meta OK @${target.igHandle}: ${target.metrics?.followers ?? '?'} seguidores · ${target.metrics?.igPostsTotal ?? '?'} publicaciones`);
            return res.json({ success: true, source: 'meta_api', snapshot: target.instagramSnapshot, igAnalytics: target.igAnalytics, client: sanitizeClientForPublic(target) });
          }
        } catch (apiErr) {
          appendLog(scrapeKey, `⚠️ API Meta falló (${apiErr.message}), usando bot como respaldo...`);
        }
      }

      // 2) Respaldo con el bot (Playwright)
      if (isIgBrowserBotsSuspended()) {
        procInfo.status = 'error';
        appendLog(scrapeKey, '⏸ Bots de Instagram en el navegador suspendidos: no se abrió Chrome.');
        return res.status(503).json({ success: false, error: 'Bots de Instagram en el navegador suspendidos: verificá la conexión de la API oficial de Meta.' });
      }
      const snapshot = await scrapeInstagramAccount({
        handle: client.igHandle,
        ...cfg,
        useMyChrome: client.igPublishMode === 'chrome' || Boolean(client.chromeProfile?.loggedInAt && !client.botBrowserProfile?.loggedInAt)
      });
      const freshDb = readAgencyDB();
      const target = freshDb.clients.find(c => c.id === client.id);
      if (!target) return res.status(404).json({ success: false, error: 'El cliente ya no existe.' });
      target.instagramSnapshot = snapshot;
      if (snapshot.bio) {
        if (!target.originalBio) target.originalBio = snapshot.bio;
        target.currentBio = snapshot.bio;
      }
      if (snapshot.profilePicUrl) target.profilePicUrl = snapshot.profilePicUrl;
      target.metrics = target.metrics || {};
      if (Number.isFinite(snapshot.followers)) {
        if (!(target.metrics.followersStart > 0)) target.metrics.followersStart = snapshot.followers;
        target.metrics.followers = snapshot.followers;
      }
      if (Number.isFinite(snapshot.postsTotal)) target.metrics.igPostsTotal = snapshot.postsTotal;
      if (snapshot.isLoggedIn || snapshot.followers !== null || snapshot.postsTotal !== null) {
        target.igConnected = true;
        if (target.status === 'pending_setup') target.status = 'active';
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
      if (Array.isArray(snapshot.visiblePosts) && snapshot.visiblePosts.length) {
        target.posts = Array.isArray(target.posts) ? target.posts : [];
        const deletedSet = new Set((target.deletedPostIds || []).map(x => String(x || '').replace(/\/+$/, '')));
        for (const vp of snapshot.visiblePosts) {
          if (!vp?.url || !vp?.mediaUrl) continue;
          const cleanUrl = vp.url.replace(/\/+$/, '') + '/';
          if (deletedSet.has(cleanUrl.replace(/\/+$/, '')) || deletedSet.has(cleanUrl)) continue;
          const existing = target.posts.find(p => (p.igPostUrl || '').replace(/\/+$/, '') + '/' === cleanUrl);
          if (existing) {
            if (!existing.mediaUrl) existing.mediaUrl = vp.mediaUrl;
            existing.status = 'published';
          } else {
            target.posts.push({
              id: `ig_${Buffer.from(cleanUrl).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(-10)}`,
              type: vp.type || 'feed',
              title: (vp.caption || 'Publicación IG').slice(0, 60),
              caption: vp.caption || '',
              mediaUrl: vp.mediaUrl,
              igPostUrl: cleanUrl,
              status: 'published',
              publishedAt: snapshot.scrapedAt || new Date().toISOString(),
              importedFromIg: true
            });
          }
        }
      }
      const today = new Date().toISOString().slice(0, 10);
      target.statsHistory = Array.isArray(target.statsHistory) ? target.statsHistory : [];
      const dayEntry = {
        date: today,
        followers: target.metrics.followers || 0,
        postsPublished: (target.posts || []).filter(p => p.status === 'published').length,
        source: 'IG Live Scraper',
        collectedAt: new Date().toISOString()
      };
      const idx = target.statsHistory.findIndex(s => s.date === today);
      if (idx >= 0) target.statsHistory[idx] = dayEntry;
      else target.statsHistory.unshift(dayEntry);
      target.statsHistory = target.statsHistory.slice(0, 90);
      upsertClientMonthlyStats(target, {
        followersEnd: target.metrics.followers || 0,
        postsPublished: dayEntry.postsPublished
      });
      saveAgencyDB(freshDb);
      procInfo.status = 'completed';
      appendLog(scrapeKey, `✅ Recolección OK @${client.igHandle}: ${snapshot.followers ?? '?'} seguidores · ${snapshot.postsTotal ?? '?'} publicaciones`);
      return res.json({ success: true, snapshot, client: sanitizeClientForPublic(target) });
    } catch (err) {
      const message = /timeout|net::|navigation/i.test(err.message)
        ? 'No se pudo cargar Instagram. Revisá la conexión y volvé a intentar.'
        : err.message;
      procInfo.status = 'error';
      appendLog(scrapeKey, `❌ Error recolectando @${client.igHandle}: ${message}`);
      return res.status(502).json({ success: false, error: message });
    } finally {
      activeScrapes.delete(client.id);
    }
  });

  app.get('/api/agency/admin/notifications', (req, res) => {
    const db = readAgencyDB();
    const list = Array.isArray(db.notifications) ? db.notifications : [];
    res.json({ success: true, notifications: list.slice(0, 40), unreadCount: list.filter(n => !n.read).length });
  });

  app.post('/api/agency/admin/notifications/read', (req, res) => {
    const db = readAgencyDB();
    const { id } = req.body || {};
    (db.notifications || []).forEach(n => {
      if (!id || n.id === id) n.read = true;
    });
    saveAgencyDB(db);
    res.json({ success: true });
  });

  app.put('/api/agency/admin/clients/:id/objectives', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { objectives, metrics, status } = req.body || {};
    if (Array.isArray(objectives)) client.objectives = objectives;
    if (metrics && typeof metrics === 'object') {
      client.metrics = { ...client.metrics, ...metrics };
      upsertClientMonthlyStats(client);
    }
    if (status) client.status = status;

    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/monthly-stats', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { month, followersStart, followersEnd, followersGoal, postsPublished, reelsPublished, storiesPublished, reachMonthly, engagementRate, dmSalesCount, notes } = req.body || {};
    const entry = upsertClientMonthlyStats(client, {
      month: month || new Date().toISOString().slice(0, 7),
      ...(followersStart !== undefined ? { followersStart: Number(followersStart) } : {}),
      ...(followersEnd !== undefined ? { followersEnd: Number(followersEnd) } : {}),
      ...(followersGoal !== undefined ? { followersGoal: Number(followersGoal) } : {}),
      ...(postsPublished !== undefined ? { postsPublished: Number(postsPublished) } : {}),
      ...(reelsPublished !== undefined ? { reelsPublished: Number(reelsPublished) } : {}),
      ...(storiesPublished !== undefined ? { storiesPublished: Number(storiesPublished) } : {}),
      ...(reachMonthly !== undefined ? { reachMonthly: Number(reachMonthly) } : {}),
      ...(engagementRate !== undefined ? { engagementRate: Number(engagementRate) } : {}),
      ...(dmSalesCount !== undefined ? { dmSalesCount: Number(dmSalesCount) } : {}),
      ...(notes !== undefined ? { notes: String(notes) } : {})
    });
    if (!month || month === new Date().toISOString().slice(0, 7)) {
      client.metrics = client.metrics || {};
      if (followersEnd !== undefined) client.metrics.followers = Number(followersEnd);
      if (followersGoal !== undefined) client.metrics.monthlyFollowersGoal = Number(followersGoal);
      if (reachMonthly !== undefined) client.metrics.reachMonthly = Number(reachMonthly);
      if (engagementRate !== undefined) client.metrics.engagementRate = Number(engagementRate);
    }
    saveAgencyDB(db);
    res.json({ success: true, entry, monthlyStats: client.monthlyStats, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/uploads/group', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const ids = Array.isArray(req.body?.uploadIds) ? req.body.uploadIds.filter(Boolean) : [];
    if (ids.length < 2) return res.status(400).json({ success: false, error: 'Seleccioná al menos 2 fotos para crear un carrusel.' });
    if (ids.length > 20) return res.status(400).json({ success: false, error: 'Instagram permite como máximo 20 fotos por carrusel.' });

    const matched = (client.uploads || []).filter(u => ids.includes(u.id));
    if (matched.length < 2) return res.status(404).json({ success: false, error: 'Archivos no encontrados.' });

    const gid = `grp_${Date.now().toString(36)}`;
    const cleanName = String(req.body?.groupName || `Carrusel ${matched.length} fotos`).trim().slice(0, 80) || `Carrusel ${matched.length} fotos`;
    for (const u of matched) {
      u.groupId = gid;
      u.groupName = cleanName;
      if (req.body?.targetFormat && ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(req.body.targetFormat)) {
        u.targetFormat = req.body.targetFormat;
      }
    }
    saveAgencyDB(db);
    res.json({ success: true, groupId: gid, groupName: cleanName, count: matched.length, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/uploads/group/:groupId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const gid = req.params.groupId;
    const uploads = client.uploads || [];
    const existing = uploads.filter(u => u.groupId === gid);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Carrusel no encontrado.' });

    const rawName = req.body?.groupName;
    const nextName = rawName != null && String(rawName).trim()
      ? String(rawName).trim().slice(0, 80)
      : (existing[0].groupName || `Carrusel ${existing.length} fotos`);

    for (const u of existing) {
      u.groupName = nextName;
    }

    const addIds = Array.isArray(req.body?.addUploadIds) ? req.body.addUploadIds.filter(Boolean) : [];
    if (existing.length + addIds.filter(id => !existing.some(u => u.id === id)).length > 20) return res.status(400).json({ success: false, error: 'Instagram permite como máximo 20 fotos por carrusel.' });
    if (addIds.length) {
      const targetFmt = existing[0].targetFormat || 'feed';
      for (const u of uploads) {
        if (addIds.includes(u.id)) {
          u.groupId = gid;
          u.groupName = nextName;
          if (!u.targetFormat || u.targetFormat === 'photo_bank') u.targetFormat = targetFmt;
        }
      }
    }

    const removeIds = Array.isArray(req.body?.removeUploadIds) ? req.body.removeUploadIds.filter(Boolean) : [];
    if (removeIds.length) {
      for (const u of uploads) {
        if (u.groupId === gid && removeIds.includes(u.id)) {
          u.groupId = null;
          u.groupName = null;
        }
      }
    }

    saveAgencyDB(db);
    const count = uploads.filter(u => u.groupId === gid).length;
    res.json({ success: true, groupId: gid, groupName: nextName, count, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/uploads/bulk', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(x => String(x || '')).filter(Boolean) : [];
    if (!ids.length) return res.status(400).json({ success: false, error: 'No se indicaron archivos para mover.' });
    const idSet = new Set(ids);

    if (String(req.body?.action || '').trim() === 'delete') {
      const removed = (client.uploads || []).filter(u => idSet.has(String(u?.id || '')));
      client.uploads = (client.uploads || []).filter(u => !idSet.has(String(u?.id || '')));
      const count = removed.length;
      if (!count) return res.status(404).json({ success: false, error: 'Material no encontrado' });
      recordUploadTombstones(client, removed, { recordSourceKeys: true });
      saveAgencyDB(db);
      const urls = removed.flatMap(u => [u?.url, u?.thumbnailUrl]).filter(Boolean);
      const cld = await deleteUnreferencedCloudinaryAssets(db, urls).catch(() => ({ deletedCount: 0, configured: false }));
      return res.json({ success: true, count, cloudinaryDeletedCount: cld.deletedCount, cloudinaryDestroyConfigured: cld.configured, client: sanitizeClientForPublic(client) });
    }

    const hasStatus = req.body?.status !== undefined && req.body?.status !== null && String(req.body.status).trim() !== '';
    const nextStatus = hasStatus ? String(req.body.status).trim() : '';
    const allowedStatuses = ['pending', 'used', 'published', 'trashed', 'archived', 'processing', 'scheduled'];
    if (hasStatus && !allowedStatuses.includes(nextStatus)) {
      return res.status(400).json({ success: false, error: 'Estado inválido para mover material.' });
    }
    const allowedFormats = ['feed', 'story', 'reel', 'logo_business', 'photo_bank'];
    const hasFormat = req.body?.targetFormat !== undefined && req.body?.targetFormat !== null && String(req.body.targetFormat).trim() !== '';
    const rawFormat = hasFormat ? String(req.body.targetFormat || '').trim() : '';
    if (hasFormat && !allowedFormats.includes(rawFormat)) {
      return res.status(400).json({ success: false, error: 'Carpeta destino inválida.' });
    }
    const validFormat = hasFormat ? rawFormat : '';
    const hasGroupId = Object.prototype.hasOwnProperty.call(req.body || {}, 'groupId');
    const nextGroupId = hasGroupId ? (req.body.groupId ? String(req.body.groupId).trim() : null) : undefined;
    const nextGroupName = hasGroupId && nextGroupId && req.body.groupName !== undefined ? String(req.body.groupName || '').trim() : null;

    let count = 0;
    for (const up of client.uploads || []) {
      if (!idSet.has(String(up.id))) continue;
      count++;
      if (hasStatus) {
        if (nextStatus === 'trashed') {
          if (up.status !== 'trashed') up.previousStatus = up.status || 'pending';
          up.status = 'trashed';
          up.trashedAt = new Date().toISOString();
          delete up.restoredAt;
        } else {
          const wasTrashed = up.status === 'trashed';
          up.status = nextStatus;
          if (wasTrashed) {
            delete up.trashedAt;
            delete up.previousStatus;
            up.restoredAt = new Date().toISOString();
          }
          if (!wasTrashed && (nextStatus === 'used' || nextStatus === 'published')) {
            up.usedAt = new Date().toISOString();
            up.usageCount = (Number(up.usageCount) || 0) + 1;
          }
        }
      }
      if (validFormat) {
        up.targetFormat = validFormat;
        if (up.status === 'trashed' && nextStatus !== 'trashed') {
          up.status = up.previousStatus || 'pending';
          delete up.trashedAt;
          delete up.previousStatus;
          up.restoredAt = new Date().toISOString();
        }
      }
      if (hasGroupId) {
        if (nextGroupId) {
          up.groupId = nextGroupId;
          if (nextGroupName !== null) up.groupName = nextGroupName || up.groupName || null;
        } else {
          up.groupId = null;
          up.groupName = null;
        }
      }
    }

    if (count > 0) saveAgencyDB(db);
    res.json({ success: true, count, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/uploads/:uploadId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const up = client.uploads.find(u => u.id === req.params.uploadId);
    if (!up) return res.status(404).json({ success: false, error: 'Upload no encontrado' });

    if (req.body.status) {
      const nextStatus = String(req.body.status);
      if (nextStatus === 'trashed') {
        if (up.status !== 'trashed') up.previousStatus = up.status || 'pending';
        up.status = 'trashed';
        up.trashedAt = new Date().toISOString();
        delete up.restoredAt;
      } else {
        const wasTrashed = up.status === 'trashed';
        up.status = nextStatus;
        if (wasTrashed) {
          delete up.trashedAt;
          delete up.previousStatus;
          up.restoredAt = new Date().toISOString();
        }
        if (!wasTrashed && (nextStatus === 'used' || nextStatus === 'published')) {
          up.usedAt = new Date().toISOString();
          up.usageCount = (Number(up.usageCount) || 0) + 1;
        }
      }
    }
    if (req.body.reusable !== undefined) up.reusable = Boolean(req.body.reusable);
    // «Listos para publicar»: el panel los programa solos en el próximo hueco del plan
    if (req.body.readyToPublish !== undefined) {
      up.readyToPublish = Boolean(req.body.readyToPublish);
      if (up.readyToPublish) up.readyAt = new Date().toISOString();
      else delete up.readyAt;
    }
    if (req.body.targetFormat && ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(String(req.body.targetFormat))) {
      up.targetFormat = String(req.body.targetFormat);
      if (up.status === 'trashed' && req.body.status !== 'trashed') {
        up.status = up.previousStatus || 'pending';
        delete up.trashedAt;
        delete up.previousStatus;
        up.restoredAt = new Date().toISOString();
      }
    }
    if (req.body.adminNotes !== undefined) up.adminNotes = req.body.adminNotes;
    if (req.body.photoEnhancement && up.type !== 'video') up.photoEnhancement = {
      enhanced: Boolean(req.body.photoEnhancement.enhanced),
      filter: String(req.body.photoEnhancement.filter || 'none').slice(0, 20),
      processedAt: String(req.body.photoEnhancement.processedAt || new Date().toISOString())
    };
    if (req.body.url) up.url = String(req.body.url).slice(0, 2000);
    if (req.body.filename) up.filename = String(req.body.filename).slice(0, 240);
    saveAgencyDB(db);
    res.json({ success: true, upload: up });
  });

  app.delete('/api/agency/admin/clients/:id/uploads/:uploadId', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const removed = (client.uploads || []).filter(u => u.id === req.params.uploadId);
    if (!removed.length) return res.status(404).json({ success: false, error: 'Material no encontrado' });
    client.uploads = (client.uploads || []).filter(u => u.id !== req.params.uploadId);
    recordUploadTombstones(client, removed, { recordSourceKeys: true });
    saveAgencyDB(db);
    const urls = removed.flatMap(u => [u?.url, u?.thumbnailUrl]).filter(Boolean);
    const cld = await deleteUnreferencedCloudinaryAssets(db, urls).catch(() => ({ deletedCount: 0, configured: false }));
    res.json({ success: true, cloudinaryDeletedCount: cld.deletedCount, cloudinaryDestroyConfigured: cld.configured });
  });

  app.put('/api/agency/admin/clients/:id/content-requests/:reqId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const creq = (client.contentRequests || []).find(r => r.id === req.params.reqId);
    if (!creq) return res.status(404).json({ success: false, error: 'Solicitud no encontrada' });

    if (req.body.status) creq.status = req.body.status;
    saveAgencyDB(db);
    res.json({ success: true, request: creq });
  });

  // ── AURORA OS STUDIO GENERATOR FOR CLIENT ──────────────────────────────
  app.post('/api/agency/admin/clients/:id/aurora-generate', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const { topic, format = 'reel', brief = '', imageUrl = '' } = req.body || {};
      const aiResult = await generateCopyAndCtaWithAI({ client, topic, format, brief, imageUrl });
      if (aiResult) {
        return res.json({ success: true, ...aiResult });
      }

      const isPersonal = isPersonalAccount(client);
      const targetTopic = String(topic || client.niche || client.businessName).replace(/^(REEL|FEED|STORY):\s*/i, '');
      const L = client.language === 'pt' ? 'pt' : client.language === 'en' ? 'en' : 'es';
      const HOOKS = isPersonal
        ? {
            es: [`Un momento que vale la pena compartir ✨`, `${targetTopic}: así lo vivo hoy`, `Pequeños detalles de ${targetTopic}`],
            pt: [`Um momento que vale a pena compartilhar ✨`, `${targetTopic}: como vivo isso hoje`, `Pequenos detalhes de ${targetTopic}`],
            en: [`A moment worth sharing ✨`, `${targetTopic}: how I live it today`, `Little details of ${targetTopic}`]
          }
        : {
            es: [`3 errores que se cometen con ${targetTopic} (y cómo evitarlos)`, `Lo que nadie te cuenta sobre ${targetTopic}`, `Si te interesa ${targetTopic}, mirá esto antes de decidir`, `Guardá esto: tu guía simple de ${targetTopic}`],
            pt: [`3 erros que se comete com ${targetTopic} (e como evitar)`, `O que ninguém te conta sobre ${targetTopic}`, `Se você se interessa por ${targetTopic}, veja isto antes de decidir`, `Salve isto: seu guia simples de ${targetTopic}`],
            en: [`3 mistakes people make with ${targetTopic} (and how to avoid them)`, `What nobody tells you about ${targetTopic}`, `If you care about ${targetTopic}, watch this before deciding`, `Save this: your simple guide to ${targetTopic}`]
          };
      const BODY = isPersonal
        ? {
            es: `${brief ? brief + '\n\n' : ''}Compartiendo un poco de mi día a día desde @${client.igHandle || client.businessName}.`,
            pt: `${brief ? brief + '\n\n' : ''}Compartilhando um pouco do meu dia a dia em @${client.igHandle || client.businessName}.`,
            en: `${brief ? brief + '\n\n' : ''}Sharing a bit of my day to day from @${client.igHandle || client.businessName}.`
          }
        : {
            es: `${brief ? brief + '\n\n' : ''}En ${client.businessName} (${client.niche || 'marca profesional'}) cuidamos cada detalle con un enfoque ${client.brandTone || 'estratégico y cercano'} ✨`,
            pt: `${brief ? brief + '\n\n' : ''}Na ${client.businessName} cuidamos de cada detalhe para você ✨`,
            en: `${brief ? brief + '\n\n' : ''}At ${client.businessName} we care about every detail for you ✨`
          };
      const CTA_DM = isPersonal
        ? { es: '', pt: '', en: '' }
        : {
            es: `💬 Escribinos "${targetTopic.split(' ')[0].toUpperCase()}" por DM y te asesoramos personalmente al instante.`,
            pt: `💬 Chame no DM com "${targetTopic.split(' ')[0].toUpperCase()}" e te atendemos pessoalmente.`,
            en: `💬 DM us "${targetTopic.split(' ')[0].toUpperCase()}" and we will guide you personally.`
          };
      const hooks = HOOKS[L];
      const bestHook = hooks[Math.floor(Math.random() * hooks.length)];
      const rawCaption = [bestHook, BODY[L], CTA_DM[L]].filter(Boolean).join('\n\n');

      let finalCaption = rawCaption;
      let hookScore = null;
      let captionLint = null;
      let beatSheet = null;

      try {
        const hum = await humanizeText(rawCaption);
        if (hum?.humanized) finalCaption = hum.humanized;
      } catch (error) {
        console.warn('[AGENCY-AI] Humanización no disponible:', error.message);
      }
      try {
        hookScore = await scoreHook(bestHook);
      } catch (error) {
        console.warn('[AGENCY-AI] Score de hook no disponible:', error.message);
      }
      try {
        captionLint = await lintCaption(finalCaption);
      } catch {}
      try {
        if (format === 'reel') beatSheet = await generateBeatSheet(targetTopic, 30);
      } catch {}

      const cleanTitle = targetTopic.toLowerCase() === (client.businessName || '').toLowerCase()
        ? `Claves de ${client.niche || targetTopic} que marcan la diferencia`.slice(0, 80)
        : targetTopic.slice(0, 80);

      res.json({
        success: true,
        auroraEngine: fs.existsSync(AURORA_ROOT) ? 'Aurora OS + IG Agent Skill' : 'Karen CMO Engine',
        title: cleanTitle,
        hook: bestHook,
        ctaDm: CTA_DM[L],
        caption: finalCaption,
        hookScore,
        captionLint,
        beatSheet,
        hooksSuite: hooks
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  function registerAdminClientUpload({
    db,
    client,
    finalUrl,
    filename,
    isVideo,
    notes = '',
    processingMode = 'edit',
    targetFormat = '',
    groupId = null,
    groupName = null,
    sizeBytes = null,
    provider = null,
    driveFileId = null,
    photoEnhancement = null,
    autoCreateReel = true
  }) {
    const validFormat = ['feed', 'story', 'reel', 'logo_business'].includes(targetFormat) ? targetFormat : (isVideo ? 'reel' : 'feed');
    const uploadItem = {
      id: `up_${Date.now().toString(36)}`,
      filename: filename || (isVideo ? 'video_estudio.mp4' : 'material_estudio.jpg'),
      url: finalUrl,
      ...(provider ? { provider } : {}),
      ...(driveFileId ? { driveFileId: String(driveFileId) } : {}),
      ...(Number.isFinite(sizeBytes) ? { sizeBytes } : {}),
      type: isVideo ? 'video' : 'image',
      targetFormat: validFormat,
      groupId: groupId || null,
      groupName: groupName || null,
      processingMode: processingMode === 'as_is' ? 'as_is' : 'edit',
      ...(photoEnhancement && !isVideo ? { photoEnhancement } : {}),
      ...(isVideo ? { autoCreateReel: Boolean(autoCreateReel) } : {}),
      notes: String(notes || '').slice(0, 500),
      status: 'pending',
      uploadedAt: new Date().toISOString()
    };
    client.uploads = client.uploads || [];
    client.uploads.unshift(uploadItem);

    let autoDraftPost = null;
    // Los videos de avatar y de MI clon no arman borrador ni reel automático
    const autoReelTriggered = uploadItem.type === 'video' && validFormat !== 'logo_business' && autoCreateReel
      && groupId !== 'folder_avatar' && groupId !== 'folder_mi_clon'
      && !/^avatar$/i.test(String(groupName || '').trim()) && !/^mi\s*clon$/i.test(String(groupName || '').trim())
      && !isSeparateWorkMaterial(uploadItem)
      && contentQueueSettings(readAgencyDB()).enabled; // interruptor general de creación automática
    if (autoReelTriggered) {
      const nextReelSlot = regimeNextSlots(client, 'reel', 1)[0] || null;
      autoDraftPost = {
        id: `post_${Date.now().toString(36)}`,
        type: 'reel',
        title: (notes || filename || 'Reel Automático').slice(0, 80),
        caption: String(notes || '').trim(),
        cta: '',
        mediaUrl: finalUrl,
        mediaUrls: [finalUrl],
        sourceUploadId: uploadItem.id,
        scheduledAt: nextReelSlot,
        autoPublish: Boolean(nextReelSlot),
        status: nextReelSlot ? approvalStatus(client) : 'pending_approval',
        createdByAgent: 'Bot Fábrica de Reels + Aurora AI',
        likes: 0,
        comments: 0
      };
      client.posts = Array.isArray(client.posts) ? client.posts : [];
      client.posts.unshift(autoDraftPost);
    }

    saveAgencyDB(db);
    if (autoReelTriggered && autoDraftPost) {
      setImmediate(() => {
        enqueueOrAutoReel({
          clientId: client.id,
          uploadId: uploadItem.id,
          postId: autoDraftPost.id
        }).catch(() => {});
      });
    }
    return { upload: uploadItem, autoDraftPost, autoReelTriggered };
  }

  app.post('/api/agency/admin/clients/:id/upload-raw', express.raw({ type: () => true, limit: '500mb' }), async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const buffer = Buffer.isBuffer(req.body) ? req.body : (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.alloc(0));
      if (!buffer.length) {
        return res.status(400).json({ success: false, error: 'Archivo vacío.' });
      }

      const rawName = decodeURIComponent(String(req.headers['x-filename'] || req.query.filename || `video_${Date.now()}.mp4`));
      const notes = decodeURIComponent(String(req.headers['x-notes'] || '')).slice(0, 500);
      const targetFormat = String(req.headers['x-target-format'] || '');
      const processingMode = req.headers['x-processing-mode'] === 'as_is' ? 'as_is' : 'edit';
      const groupId = req.headers['x-group-id'] ? String(req.headers['x-group-id']).slice(0, 64) : null;
      const groupName = req.headers['x-group-name'] ? decodeURIComponent(String(req.headers['x-group-name'])).slice(0, 80) : null;
      const autoCreateReel = req.headers['x-auto-create-reel'] !== '0';
      const isVideo = /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(rawName) || String(req.headers['x-media-type'] || '').includes('video');

      const saved = saveRawClientUploadFile(client.id, rawName, buffer);
      const result = registerAdminClientUpload({
        db,
        client,
        finalUrl: saved.url,
        filename: saved.filename,
        isVideo,
        notes,
        processingMode,
        targetFormat,
        groupId,
        groupName,
        autoCreateReel,
        sizeBytes: saved.sizeBytes,
        provider: 'local-lossless'
      });
      res.json({ success: true, ...result });
    } catch (err) {
      console.error('[AGENCY] Error en admin upload-raw:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ── Material del cliente para la Fábrica (fotos, videos y biblioteca de audio) ──
  function clientMediaPayload(client) {
    const clientNiche = normalizeAvatarNiche(client.avatarConfig?.niche || client.niche || '');
    const disabledLooks = disabledLookIds(client);
    const uploads = (client.uploads || []).filter(u => u && u.url && u.targetFormat !== 'logo_business').map(u => {
      const phraseText = String(u.avatarPhrase || u.clonePhrase || '').trim();
      const avatarFn = phraseText ? avatarPhraseFunction(phraseText, clientNiche) : '';
      const isCloneOnly = (u.category === 'mi_clon' || u.groupId === 'folder_mi_clon' || (u.isCloneVideo && !u.avatarTalkClip));
      const isAvatarSide = (u.category === 'avatar' || u.groupId === 'folder_avatar' || u.isAvatarHook || u.avatarTalkClip);
      const look = isCloneOnly ? 'clon' : (isAvatarSide ? 'avatar' : '');
      const isSilent = u.avatarRole === 'silent';
      const isUnsplit = !isSilent && (u.avatarRole === 'unsplit' || Boolean(u.avatarUnsplit));
      const singlePhrase = (isSilent || isUnsplit) ? false : Boolean(phraseText && !phraseText.includes(' | ') && u.cloneType !== 'complete');
      const isCloser = !isSilent && !isUnsplit && Boolean(u.avatarCloser || u.avatarRole === 'closer' || (!isCloneOnly && phraseText && findCloserByPhrase(phraseText)) || /^cierra_/.test(avatarFn));
      const isConnector = !isSilent && !isUnsplit && !isCloser && Boolean(u.avatarRole === 'connector' || (!isCloneOnly && phraseText && isConnectorAvatarPhrase(phraseText)) || /^giro_/.test(avatarFn));
      const avatarCloser = isCloser;
      const avatarRole = u.avatarRole || (isCloser ? 'closer' : isConnector ? 'connector' : (u.isAvatarHook && !isCloneOnly && !isUnsplit ? 'hook' : ''));
      const spokenRole = isSilent ? 'silencio'
        : isUnsplit ? ''
        : u.cloneType === 'complete' ? 'charla'
        : u.cloneUnit === 'palabra' ? 'palabra'
        : isCloser ? 'cierre'
        : isConnector ? 'giro'
        : (/^abre_/.test(avatarFn) || u.isAvatarHook) ? 'apertura'
        : '';
      return {
        id: u.id, kind: (u.type === 'video' || isGooglePhotosVideoUrl(u.url) || /\/video\/upload\/|\.(mp4|mov|webm|m4v|mkv|avi)(\?|$)/i.test(u.url || '')) ? 'video' : 'image', url: u.url, filename: u.filename || '', uploadedAt: u.uploadedAt || '',
        status: u.status || '', notes: u.notes || '', provider: u.provider || '', aiGenerated: Boolean(u.aiGenerated), photoEnhancement: u.photoEnhancement || null,
        category: u.category || '', groupId: u.groupId || '', groupName: u.groupName || '',
        isAvatarHook: Boolean(u.isAvatarHook), avatarHook: u.avatarHook || '',
        avatarPhrase: u.avatarPhrase || '', avatarPhraseIndex: Number.isInteger(u.avatarPhraseIndex) ? u.avatarPhraseIndex : null,
        avatarPhraseCount: u.avatarPhraseCount || null, avatarSourceId: u.avatarSourceId || '',
        avatarUniversal: Boolean(u.avatarUniversal) || (u.avatarPhrase ? isUniversalAvatarHook(u.avatarPhrase) : false),
        // Función de la frase en el relato (kit del nicho): la Fábrica arma el guion alrededor de las frases grabadas
        avatarFn,
        avatarRole, avatarCloser, avatarUnsplit: isUnsplit,
        isCloneVideo: Boolean(u.isCloneVideo), cloneType: u.cloneType || '', clonePhrase: u.clonePhrase || '',
        clonePhraseIndex: Number.isInteger(u.clonePhraseIndex) ? u.clonePhraseIndex : null, cloneTalkId: u.cloneTalkId || '',
        cloneTalkTitle: u.cloneTalkTitle || '', durationSec: Number(u.durationSec) || null,
        avatarTalkClip: Boolean(u.avatarTalkClip), avatarTalkVideo: Boolean(u.avatarTalkVideo), cloneUnit: u.cloneUnit || '', cloneLegacy: Boolean(u.cloneLegacy),
        avatarLookId: u.avatarLookId || '',
        avatarLocation: u.avatarLocation || '',
        avatarMood: u.avatarMood || '',
        lookDisabled: Boolean(u.avatarLookId && disabledLooks.has(u.avatarLookId)),
        // Contrato unificado de clip hablado para Fábrica (Avatar + MI clon)
        phraseText, look, singlePhrase, spokenRole,
        // Para que el director de la Fábrica no repita material ya usado
        usageCount: Number(u.usageCount) || 0, reusable: Boolean(u.reusable || isSilent), maxUses: Number(u.maxUses) || null,
        sharedWardrobe: Boolean(u.sharedWardrobe || isSilent)
      };
    });
    const audio = (client.audioLibrary || []).map(a => ({ ...a, kind: 'audio' }));
    return [...audio, ...uploads].sort((a, b) => String(b.uploadedAt || b.createdAt || '').localeCompare(String(a.uploadedAt || a.createdAt || '')));
  }

  const MEDIA_PROXY_HOSTS = /(^|\.)(googleusercontent\.com|drive\.google\.com|cloudinary\.com|cdninstagram\.com|fbcdn\.net|unsplash\.com|pixabay\.com)$/i;

  // Álbum de Google Fotos para la Fábrica: solo lista las fotos (no las guarda en el material del cliente)
  app.get('/api/agency/admin/google-photos/album', async (req, res) => {
    try {
      const out = await readGooglePhotosAlbum(req.query.url);
      res.json({ success: true, ...out });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/media-proxy', async (req, res) => {
    try {
      const rawUrl = String(req.query.url || '').trim();
      if (rawUrl.startsWith('/uploads/') || rawUrl.startsWith('/media/')) {
        const base = rawUrl.startsWith('/uploads/')
          ? path.resolve(CLIENT_UPLOADS_DIR, rawUrl.slice('/uploads/'.length))
          : path.resolve(__dirname, 'media', rawUrl.slice('/media/'.length));
        const root = rawUrl.startsWith('/uploads/') ? path.resolve(CLIENT_UPLOADS_DIR) : path.resolve(__dirname, 'media');
        if (!base.startsWith(root + path.sep) || !fs.existsSync(base)) {
          return res.status(404).json({ success: false, error: 'Archivo local no encontrado' });
        }
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'private, max-age=300');
        return res.sendFile(base);
      }
      let parsed;
      try { parsed = new URL(rawUrl); } catch { return res.status(400).json({ success: false, error: 'URL inválida' }); }
      if (parsed.protocol !== 'https:' || !MEDIA_PROXY_HOSTS.test(parsed.hostname)) {
        return res.status(403).json({ success: false, error: 'Dominio no permitido en el proxy de medios' });
      }
      const ac = new AbortController();
      const timeoutMs = 120_000;
      const timer = setTimeout(() => ac.abort(new Error('Tiempo de espera agotado descargando el archivo')), timeoutMs);
      req.on('close', () => { if (!res.writableEnded) ac.abort(); });
      let upstream;
      try {
        upstream = await fetch(parsed.toString(), {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KarenStudioProxy/1.0)' },
          signal: ac.signal
        });
      } catch (fetchErr) {
        clearTimeout(timer);
        throw fetchErr;
      }
      if (!upstream.ok) {
        clearTimeout(timer);
        return res.status(upstream.status).json({ success: false, error: `Error trayendo archivo (${upstream.status})` });
      }
      const contentType = String(upstream.headers.get('content-type') || 'application/octet-stream');
      if (!/^(image|video)\//i.test(contentType)) {
        clearTimeout(timer);
        return res.status(415).json({ success: false, error: 'Tipo de contenido no permitido' });
      }
      // En local permitimos videos grandes (hasta 500 MB) e imágenes hasta 25 MB usando streaming
      // para no cargar todo el archivo en RAM.
      const isVideo = /^video\//i.test(contentType);
      const maxBytes = isVideo ? 500 * 1024 * 1024 : 25 * 1024 * 1024;
      const maxMb = isVideo ? 500 : 25;
      const declaredLen = Number(upstream.headers.get('content-length') || 0);
      if (declaredLen > maxBytes) {
        clearTimeout(timer);
        ac.abort();
        return res.status(413).json({ success: false, error: `El archivo supera el máximo local de ${maxMb} MB` });
      }
      const wantsCompat = req.query.compat === '1' || /quicktime/i.test(contentType);
      if (isVideo && wantsCompat) {
        const cacheDir = path.join(__dirname, '.agent', 'tmp-media', 'gp-proxy-cache');
        fs.mkdirSync(cacheDir, { recursive: true });
        const key = crypto.createHash('sha1').update(parsed.toString()).digest('hex');
        const cachedMp4 = path.join(cacheDir, `${key}.mp4`);
        if (fs.existsSync(cachedMp4) && fs.statSync(cachedMp4).size > 0) {
          clearTimeout(timer);
          ac.abort();
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Content-Type', 'video/mp4');
          res.setHeader('Cache-Control', 'private, max-age=3600');
          return res.sendFile(cachedMp4);
        }
        if (!upstream.body) {
          clearTimeout(timer);
          return res.status(502).json({ success: false, error: 'Respuesta vacía del servidor de medios' });
        }
        const rawPath = path.join(cacheDir, `${key}.raw.${Date.now()}.tmp`);
        const outPath = path.join(cacheDir, `${key}.out.${Date.now()}.mp4`);
        const ws = fs.createWriteStream(rawPath);
        const nodeStream = Readable.fromWeb(upstream.body);
        let received = 0;
        try {
          await new Promise((resolve, reject) => {
            nodeStream.on('data', chunk => {
              received += chunk.length;
              if (received > maxBytes) {
                ac.abort();
                const e = new Error(`El archivo supera el máximo local de ${maxMb} MB`);
                nodeStream.destroy(e);
                ws.destroy(e);
              }
            });
            nodeStream.on('error', reject);
            ws.on('error', reject);
            ws.on('finish', resolve);
            nodeStream.pipe(ws);
          });
          clearTimeout(timer);
          // Revisar códec real: iPhone/Google Fotos suelen devolver MOV/HEVC 10-bit que Chrome Linux
          // muestra en negro. Si no es H.264 yuv420p en MP4, lo convertimos con ffmpeg.
          let isBrowserSafe = false;
          try {
            const { stdout } = await execFileAsync('ffprobe', [
              '-v', 'error', '-select_streams', 'v:0',
              '-show_entries', 'stream=codec_name,pix_fmt',
              '-of', 'json', rawPath
            ], { timeout: 15_000 });
            const st = JSON.parse(stdout || '{}').streams?.[0];
            isBrowserSafe = st?.codec_name === 'h264' && st?.pix_fmt === 'yuv420p' && !/quicktime/i.test(contentType);
          } catch {}
          if (isBrowserSafe) {
            fs.renameSync(rawPath, cachedMp4);
          } else {
            const staticFfmpeg = path.join(__dirname, 'fabrica de reels', 'node_modules', 'ffmpeg-static', 'ffmpeg');
            const ffmpegBin = fs.existsSync(staticFfmpeg) ? staticFfmpeg : 'ffmpeg';
            await execFileAsync(ffmpegBin, [
              '-y', '-i', rawPath,
              '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22',
              '-pix_fmt', 'yuv420p',
              '-vf', "scale='min(1080,iw)':-2",
              '-c:a', 'aac', '-b:a', '128k',
              '-movflags', '+faststart',
              outPath
            ], { timeout: 180_000 });
            fs.renameSync(outPath, cachedMp4);
            try { fs.unlinkSync(rawPath); } catch {}
          }
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Content-Type', 'video/mp4');
          res.setHeader('Cache-Control', 'private, max-age=3600');
          return res.sendFile(cachedMp4);
        } catch (err) {
          clearTimeout(timer);
          try { if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath); } catch {}
          try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch {}
          const isTooBig = /máximo local/i.test(String(err?.message || ''));
          return res.status(isTooBig ? 413 : 502).json({ success: false, error: err?.message || 'Error procesando video' });
        }
      }
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', contentType);
      if (declaredLen > 0) res.setHeader('Content-Length', String(declaredLen));
      res.setHeader('Cache-Control', 'private, max-age=300');
      if (!upstream.body) {
        clearTimeout(timer);
        return res.status(502).json({ success: false, error: 'Respuesta vacía del servidor de medios' });
      }
      const nodeStream = Readable.fromWeb(upstream.body);
      let received = 0;
      nodeStream.on('data', chunk => {
        received += chunk.length;
        if (received > maxBytes) {
          clearTimeout(timer);
          ac.abort();
          nodeStream.destroy(new Error(`El archivo supera el máximo local de ${maxMb} MB`));
        }
      });
      nodeStream.on('error', err => {
        clearTimeout(timer);
        if (!res.headersSent) {
          const isTooBig = /máximo local/i.test(String(err?.message || ''));
          res.status(isTooBig ? 413 : 502).json({ success: false, error: err?.message || 'Error en proxy de medios' });
        } else {
          res.destroy(err);
        }
      });
      nodeStream.on('end', () => clearTimeout(timer));
      res.on('close', () => clearTimeout(timer));
      return nodeStream.pipe(res);
    } catch (err) {
      return res.status(502).json({ success: false, error: err?.message || 'Error en proxy de medios' });
    }
  });

  app.get('/api/agency/admin/clients/:id/media', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, client: { id: client.id, businessName: client.businessName, igHandle: client.igHandle || '', niche: client.niche || '' }, items: clientMediaPayload(client) });
  });

  // Estado integral de Personaje (Avatar + MI clon + Kit + Charlas) para la Fábrica
  app.get('/api/agency/admin/clients/:id/character/status', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const niche = normalizeAvatarNiche(client.avatarConfig?.niche || client.niche || '');
    const items = clientMediaPayload(client).filter(it => it.kind === 'video' && it.status !== 'trashed');
    const avatarClips = items.filter(it => it.look === 'avatar' && it.cloneType !== 'complete').length;
    const clonePhraseClips = items.filter(it => it.look === 'clon' && it.cloneType !== 'complete' && it.cloneUnit !== 'palabra').length;
    const cloneWordClips = items.filter(it => it.look === 'clon' && it.cloneUnit === 'palabra').length;
    const talks = Array.isArray(client.cloneTalks) ? client.cloneTalks : [];
    const talksReady = talks.filter(t => {
      if (!t) return false;
      const validUpload = t.uploadId && (client.uploads || []).some(u => u && u.id === t.uploadId && u.status !== 'trashed');
      return Boolean(validUpload || t.videoUrl || (t.video && t.video.url));
    }).length;
    const recordedAvatarPhrases = items
      .filter(it => it.singlePhrase && it.look === 'avatar' && it.phraseText)
      .map(it => it.phraseText);
    const kit = avatarKitCoverage(niche, recordedAvatarPhrases);
    const plan = planAvatarSlots(niche, recordedAvatarPhrases);
    const silentClip = items.find(it => it.avatarRole === 'silent' || it.spokenRole === 'silencio') || null;
    res.json({
      success: true,
      ready: {
        hasPhoto: Boolean(client.avatarConfig?.photoUrl || client.profilePicUrl),
        hasIgHandle: Boolean(String(client.igHandle || '').replace(/^@/, '').trim()),
        browserBusy: activeBrowsers.has(client.id),
        niche,
        hasSilentClip: Boolean(silentClip)
      },
      silentClip: silentClip ? { id: silentClip.id, url: silentClip.url, durationSec: silentClip.durationSec || 10 } : null,
      kit,
      plan,
      inventory: computeAvatarInventory(client),
      counts: {
        avatarClips,
        clonePhraseClips,
        cloneWordClips,
        talksReady,
        talksTotal: talks.length
      }
    });
  });

  // Controlador de inventario y balanceo (ganchos, conectores y cierres) global y por look
  app.get('/api/agency/admin/clients/:id/avatar/inventory', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const lookId = String(req.query?.lookId || '').trim();
    res.json({ success: true, ...computeAvatarInventory(client, { lookId }) });
  });

  // Incrementar uso real de uploads en el servidor (una sola verdad entre PCs y la Fábrica)
  app.post('/api/agency/admin/clients/:id/media/usage', (req, res) => {
    const db = readAgencyDB();
    const baseDb = structuredClone(db);
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const ids = new Set((Array.isArray(req.body?.uploadIds) ? req.body.uploadIds : []).map(x => String(x || '').trim()).filter(Boolean));
    const urls = new Set((Array.isArray(req.body?.urls) ? req.body.urls : []).map(x => String(x || '').trim()).filter(Boolean));
    if (!ids.size && !urls.size) return res.json({ success: true, updated: 0 });
    const now = new Date().toISOString();
    let updated = 0;
    for (const u of (client.uploads || [])) {
      if (!u) continue;
      if ((u.id && ids.has(String(u.id))) || (u.url && urls.has(String(u.url)))) {
        u.usageCount = (Number(u.usageCount) || 0) + 1;
        u.lastUsedAt = now;
        updated++;
      }
    }
    if (updated > 0) saveAgencyDbChanges(baseDb, db);
    res.json({ success: true, updated });
  });

  // Recortar en servidor una toma entera sin separar (reusa splitCloneVideoToClips: silencedetect + fallback RMS)
  app.post('/api/agency/admin/clients/:id/media/:uploadId/resplit', async (req, res) => {
    const db0 = readAgencyDB();
    const client0 = (db0.clients || []).find(c => c.id === req.params.id);
    if (!client0) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const orig = (client0.uploads || []).find(u => u && u.id === req.params.uploadId);
    if (!orig) return res.status(404).json({ success: false, error: 'Archivo no encontrado' });
    if (orig.status === 'trashed') return res.status(400).json({ success: false, error: 'El archivo está en la papelera.' });
    if (orig.cloneType === 'complete') return res.status(400).json({ success: false, error: 'Una charla completa no se puede volver a recortar en clips.' });
    const origUrl = String(orig.url || '').trim();
    const isVideoOrig = orig.type === 'video' || /\/video\/upload\/|\.(mp4|mov|webm|m4v|mkv|avi)(\?|$)/i.test(origUrl);
    if (!isVideoOrig) return res.status(400).json({ success: false, error: 'Solo se pueden recortar videos.' });
    const existingPieces = (client0.uploads || []).filter(u => u && u.status !== 'trashed' && u.avatarSourceId === orig.id);
    if (existingPieces.length >= 2) {
      return res.status(409).json({ success: false, error: 'Esta toma ya fue recortada en clips individuales.' });
    }
    const rawPhrases = Array.isArray(req.body?.phrases) && req.body.phrases.length
      ? req.body.phrases
      : String(orig.avatarPhrase || orig.clonePhrase || orig.avatarHook || '').split(/\s*\|\s*/);
    const phrases = rawPhrases.map(p => String(p || '').trim()).filter(Boolean);
    if (phrases.length < 2) {
      return res.status(400).json({ success: false, error: 'Este video no tiene al menos 2 frases separadas por " | " para recortar.' });
    }
    const tmpDir = path.join(DATA_DIR, 'resplit-tmp', `${client0.id}-${crypto.randomUUID()}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      let localFile = '';
      if (origUrl.startsWith('/uploads/')) {
        const root = path.resolve(CLIENT_UPLOADS_DIR);
        const resolved = path.resolve(CLIENT_UPLOADS_DIR, origUrl.slice('/uploads/'.length));
        if (resolved.startsWith(root + path.sep) && fs.existsSync(resolved)) localFile = resolved;
      }
      if (!localFile) {
        if (!/^https?:\/\//i.test(origUrl)) {
          return res.status(400).json({ success: false, error: 'No se encontró el archivo local ni una URL descargable para recortar.' });
        }
        let parsedUrl;
        try { parsedUrl = new URL(origUrl); } catch { return res.status(400).json({ success: false, error: 'URL de video inválida.' }); }
        if (!MEDIA_PROXY_HOSTS.test(parsedUrl.hostname)) {
          return res.status(400).json({ success: false, error: `Host no permitido para descarga (${parsedUrl.hostname}).` });
        }
        const dl = await fetch(parsedUrl.toString(), { signal: AbortSignal.timeout(45_000) });
        if (!dl.ok) return res.status(400).json({ success: false, error: `No se pudo descargar el video (${dl.status}).` });
        const ctype = String(dl.headers.get('content-type') || '').toLowerCase();
        if (ctype && !ctype.startsWith('video/') && !ctype.startsWith('application/octet-stream')) {
          return res.status(400).json({ success: false, error: `El archivo remoto no es un video válido (${ctype}).` });
        }
        const MAX_RESPLIT_BYTES = 80 * 1024 * 1024;
        const cl = Number(dl.headers.get('content-length') || 0);
        if (cl > MAX_RESPLIT_BYTES) {
          return res.status(400).json({ success: false, error: 'El video excede el límite máximo de 80 MB.' });
        }
        const buf = Buffer.from(await dl.arrayBuffer());
        if (buf.length > MAX_RESPLIT_BYTES) {
          return res.status(400).json({ success: false, error: 'El video excede el límite máximo de 80 MB.' });
        }
        localFile = path.join(tmpDir, 'source.mp4');
        fs.writeFileSync(localFile, buf);
      }
      const minSeg = orig.cloneUnit === 'palabra' ? 0.3 : 0.8;
      const parts = await splitCloneVideoToClips({ file: localFile, phrases, outDir: tmpDir, minSeg });
      if (parts.length < 2) {
        return res.status(400).json({ success: false, error: 'No se detectaron pausas suficientes para separar las frases.' });
      }
      // 1) Preparar todos los archivos (Cloudinary + copia local) antes de tocar la DB
      const staged = [];
      for (const piece of parts) {
        const buffer = fs.readFileSync(piece.file);
        const baseName = path.basename(piece.file);
        let cloudUrl = '';
        let provider = orig.provider || 'resplit';
        try {
          const cld = await uploadBase64ToCloudinary(buffer.toString('base64'), baseName, 'video');
          if (cld?.url) { cloudUrl = cld.url; provider = 'cloudinary'; }
        } catch {}
        const savedFile = saveRawClientUploadFile(client0.id, baseName, buffer);
        const phraseLabel = String(piece.phrase || phrases[piece.index] || '').trim().slice(0, 200);
        staged.push({
          piece,
          phraseLabel,
          finalUrl: cloudUrl || savedFile.url,
          filename: savedFile.filename,
          sizeBytes: savedFile.sizeBytes,
          provider
        });
      }
      // 2) Commit atómico único en DB
      const fresh = readAgencyDB();
      const baseFresh = structuredClone(fresh);
      const fc = (fresh.clients || []).find(c => c.id === client0.id);
      if (!fc) return res.status(404).json({ success: false, error: 'Cliente no encontrado al guardar los recortes.' });
      const origIsClone = orig.category === 'mi_clon' || orig.groupId === 'folder_mi_clon' || (orig.isCloneVideo && !orig.avatarTalkClip);
      const targetCategory = origIsClone ? 'mi_clon' : 'avatar';
      const targetGroupId = origIsClone ? 'folder_mi_clon' : 'folder_avatar';
      const targetGroupName = origIsClone ? 'MI clon' : 'Avatar';
      const created = [];
      for (const s of staged) {
        const reg = registerAdminClientUpload({
          db: fresh,
          client: fc,
          finalUrl: s.finalUrl,
          filename: s.filename,
          isVideo: true,
          notes: `Recorte ${s.piece.index + 1}/${parts.length}: ${s.phraseLabel}`.slice(0, 480),
          processingMode: 'edit',
          targetFormat: 'reel',
          groupId: targetGroupId,
          groupName: targetGroupName,
          sizeBytes: s.sizeBytes,
          provider: s.provider,
          autoCreateReel: false
        });
        const up = (fc.uploads || []).find(u => u.id === reg.upload.id);
        if (up) {
          up.category = targetCategory;
          up.isAvatarHook = Boolean(orig.isAvatarHook);
          up.isCloneVideo = Boolean(orig.isCloneVideo);
          up.avatarTalkClip = Boolean(orig.avatarTalkClip);
          up.avatarUniversal = Boolean(orig.avatarUniversal);
          if (orig.avatarRole) up.avatarRole = orig.avatarRole;
          if (orig.avatarCloser) up.avatarCloser = true;
          up.avatarSourceId = orig.id;
          up.cloneSourceId = orig.id;
          up.cloneType = 'clip';
          up.cloneUnit = orig.cloneUnit || '';
          if (orig.cloneLegacy) up.cloneLegacy = true;
          up.durationSec = s.piece.durationSec;
          up.aiGenerated = Boolean(orig.aiGenerated);
          if (orig.isAvatarHook || targetCategory === 'avatar') {
            up.avatarPhrase = s.phraseLabel;
            up.avatarPhraseIndex = s.piece.index;
            up.avatarPhraseCount = parts.length;
          }
          if (orig.isCloneVideo || orig.clonePhrase || targetCategory === 'mi_clon') {
            up.clonePhrase = s.phraseLabel;
            up.clonePhraseIndex = s.piece.index;
            up.clonePhraseCount = parts.length;
          }
          created.push({ id: up.id, url: up.url, phrase: s.phraseLabel, durationSec: s.piece.durationSec, index: s.piece.index });
        }
      }
      saveAgencyDbChanges(baseFresh, fresh);
      res.json({ success: true, clips: created });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  });

  // Unir en servidor 2 o más videos del cliente en un MP4 previo (ej. tomas para editar o usar en la Fábrica)
  app.post('/api/agency/admin/clients/:id/media/prejoin', async (req, res) => {
    const db0 = readAgencyDB();
    const client0 = (db0.clients || []).find(c => c.id === req.params.id);
    if (!client0) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const uploadIds = (Array.isArray(req.body?.uploadIds) ? req.body.uploadIds : [])
      .map(id => String(id || '').trim())
      .filter(Boolean)
      .slice(0, 50);
    if (new Set(uploadIds).size < 2) {
      return res.status(400).json({ success: false, error: 'Elegí al menos 2 videos distintos para unir.' });
    }
    const isVideoUpload = (u) => {
      const url = String(u?.url || '').trim();
      return u?.type === 'video' || /\/video\/upload\/|\.(mp4|mov|webm|m4v|mkv|avi)(\?|$)/i.test(url);
    };
    const selected = uploadIds
      .map(id => (client0.uploads || []).find(u => u && u.id === id && u.status !== 'trashed' && isVideoUpload(u)))
      .filter(Boolean);
    if (new Set(selected.map(u => u.id)).size < 2) {
      return res.status(400).json({ success: false, error: 'No se encontraron al menos 2 videos válidos del cliente para unir.' });
    }
    const joinMode = normalizeCloneJoinMode(req.body?.joinMode || 'directo');
    const title = String(req.body?.title || '').trim().slice(0, 120);

    const tmpDir = path.join(DATA_DIR, 'prejoin-tmp', `${client0.id}-${crypto.randomUUID()}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      const MAX_PREJOIN_BYTES = 80 * 1024 * 1024;
      const uploadsRoot = path.resolve(CLIENT_UPLOADS_DIR);
      const clientDir = path.resolve(CLIENT_UPLOADS_DIR, client0.id);
      const clipFiles = [];
      for (let i = 0; i < selected.length; i++) {
        const u = selected[i];
        const origUrl = String(u.url || '').trim();
        let localFile = '';
        if (origUrl.startsWith('/uploads/')) {
          const resolved = path.resolve(CLIENT_UPLOADS_DIR, origUrl.slice('/uploads/'.length));
          if (resolved.startsWith(uploadsRoot + path.sep) && fs.existsSync(resolved)) localFile = resolved;
        }
        if (!localFile && u.filename) {
          const candidate = path.resolve(clientDir, path.basename(String(u.filename)));
          if (candidate.startsWith(clientDir + path.sep) && fs.existsSync(candidate)) localFile = candidate;
        }
        if (!localFile) {
          if (!/^https?:\/\//i.test(origUrl)) {
            return res.status(400).json({ success: false, error: `No se encontró el archivo local ni una URL descargable (${u.id}).` });
          }
          let parsedUrl;
          try { parsedUrl = new URL(origUrl); } catch { return res.status(400).json({ success: false, error: 'URL de video inválida.' }); }
          if (!MEDIA_PROXY_HOSTS.test(parsedUrl.hostname)) {
            return res.status(400).json({ success: false, error: `Host no permitido para descarga (${parsedUrl.hostname}).` });
          }
          const dl = await fetch(parsedUrl.toString(), { signal: AbortSignal.timeout(45_000) });
          if (!dl.ok) return res.status(400).json({ success: false, error: `No se pudo descargar el video (${dl.status}).` });
          const ctype = String(dl.headers.get('content-type') || '').toLowerCase();
          if (ctype && !ctype.startsWith('video/') && !ctype.startsWith('application/octet-stream')) {
            return res.status(400).json({ success: false, error: `El archivo remoto no es un video válido (${ctype}).` });
          }
          const cl = Number(dl.headers.get('content-length') || 0);
          if (cl > MAX_PREJOIN_BYTES) {
            return res.status(400).json({ success: false, error: 'Uno de los videos excede el límite máximo de 80 MB.' });
          }
          const buf = Buffer.from(await dl.arrayBuffer());
          if (buf.length > MAX_PREJOIN_BYTES) {
            return res.status(400).json({ success: false, error: 'Uno de los videos excede el límite máximo de 80 MB.' });
          }
          localFile = path.join(tmpDir, `source-${i}.mp4`);
          fs.writeFileSync(localFile, buf);
        }
        clipFiles.push(localFile);
      }

      const outFile = path.join(tmpDir, `prejoin-${Date.now().toString(36)}.mp4`);
      const joined = await joinCloneClipFiles({
        clipFiles,
        outFile,
        joinMode,
        workDir: path.join(tmpDir, 'work'),
        apiKey: geminiKey(),
        takeKeys: selected.map(u => takeKeyOf(u)),
        cachedFramings: selected.map(u => u.framing || null)
      });

      const buffer = fs.readFileSync(joined.outFile);
      const baseName = path.basename(joined.outFile);
      let cloudUrl = '';
      let provider = 'prejoin';
      try {
        const cld = await uploadBase64ToCloudinary(buffer.toString('base64'), baseName, 'video');
        if (cld?.url) { cloudUrl = cld.url; provider = 'cloudinary'; }
      } catch {}

      const fresh = readAgencyDB();
      const baseFresh = structuredClone(fresh);
      const fc = (fresh.clients || []).find(c => c.id === client0.id);
      if (!fc) return res.status(404).json({ success: false, error: 'Cliente no encontrado al guardar el video unido.' });
      const savedFile = saveRawClientUploadFile(fc.id, baseName, buffer);
      const finalUrl = cloudUrl || savedFile.url;
      const reg = registerAdminClientUpload({
        db: fresh,
        client: fc,
        finalUrl,
        filename: savedFile.filename,
        isVideo: true,
        notes: `Pre-unión${title ? ` «${title}»` : ''} (${joined.clipCount} clips · ${joinMode})`.slice(0, 480),
        processingMode: 'edit',
        targetFormat: 'reel',
        groupId: 'folder_edit',
        groupName: 'Editados',
        sizeBytes: savedFile.sizeBytes,
        provider,
        autoCreateReel: false
      });
      const up = (fc.uploads || []).find(u => u.id === reg.upload.id);
      if (up) {
        up.durationSec = joined.durationSec;
        up.prejoinCount = joined.clipCount;
        up.prejoinSourceIds = selected.map(u => u.id);
      }
      // Guarda el encuadre medido una sola vez por toma para todos sus clips hermanos.
      const freshPrejoinFraming = joined.framing?.measurementsByTake || {};
      if (Object.keys(freshPrejoinFraming).length) {
        for (const u of fc.uploads || []) {
          const tk = takeKeyOf(u);
          if (tk && freshPrejoinFraming[tk] && !u.framing) u.framing = freshPrejoinFraming[tk];
        }
      }
      saveAgencyDbChanges(baseFresh, fresh);
      res.json({
        success: true,
        upload: { id: reg.upload.id, url: finalUrl, durationSec: joined.durationSec },
        clipCount: joined.clipCount
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  });

  /** Próximos horarios libres según el plan del cliente (lo usa «Listos para publicar» para programar solo). */
  app.get('/api/agency/admin/clients/:id/next-slots', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const kind = ['feed', 'reel', 'story'].includes(String(req.query.kind)) ? String(req.query.kind) : 'feed';
    const count = Math.min(Math.max(parseInt(req.query.count, 10) || 1, 1), 60);
    const opts = kind === 'reel' ? { hoursOverride: learnedHoursFor(client) } : {};
    res.json({ success: true, kind, slots: regimeNextSlots(client, kind, count, opts) });
  });

  /** Estrategia del cliente (dossier + balance A–G) para el panel de la Fábrica de Reels. */
  app.get('/api/agency/admin/clients/:id/strategy', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, strategy: buildClientStrategySnapshot(client) });
  });

  /** Guarda un audio (voz de VoxStudio o música) ya subido a Cloudinary en la biblioteca del cliente. */
  app.post('/api/agency/admin/clients/:id/audio', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const b = req.body || {};
    const url = String(b.url || '').trim();
    if (!/^https:\/\//.test(url)) return res.status(400).json({ success: false, error: 'Falta la dirección del audio.' });
    const item = {
      id: `aud_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      url,
      filename: String(b.filename || 'audio.wav').slice(0, 120),
      role: b.role === 'music' ? 'music' : 'voice',
      text: String(b.text || '').slice(0, 1200),
      voice: String(b.voice || '').slice(0, 40),
      durationSec: Number(b.durationSec) || null,
      bytes: Number(b.bytes) || null,
      createdAt: new Date().toISOString(),
      uploadedAt: new Date().toISOString()
    };
    client.audioLibrary = [item, ...(client.audioLibrary || [])].slice(0, 300);
    saveAgencyDB(db);
    res.json({ success: true, audio: item });
  });

  app.delete('/api/agency/admin/clients/:id/audio/:audioId', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    client.audioLibrary = (client.audioLibrary || []).filter(a => a.id !== req.params.audioId);
    client.deletedAudioIds = [...new Set([...(client.deletedAudioIds || []), req.params.audioId])].slice(-500);
    saveAgencyDB(db);
    res.json({ success: true });
  });

  app.post('/api/agency/admin/clients/:id/upload', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const { filename, base64Data, url, mediaUrl, type, notes, processingMode, targetFormat, groupId, groupName, photoEnhancement, autoCreateReel, provider, driveFileId } = req.body || {};
      let finalUrl = String(mediaUrl || url || '').trim();
      const isVideo = type === 'video' || /\.(mp4|mov|webm|mkv|m4v|avi)(\?.*)?$/i.test(filename || finalUrl || '');
      if (!finalUrl && base64Data) {
        const cloud = await uploadBase64ToCloudinary(base64Data, filename || (isVideo ? 'video.mp4' : 'asset.jpg')).catch(() => null);
        if (cloud?.url) {
          finalUrl = cloud.url;
        } else {
          const saved = saveClientUploadFile(client.id, filename || (isVideo ? 'video.mp4' : 'asset.jpg'), base64Data);
          finalUrl = saved.url;
        }
      }
      if (!finalUrl) return res.status(400).json({ success: false, error: 'Archivo requerido.' });

      const isDriveUrl = /drive\.google\.com/i.test(finalUrl);
      const extractedDriveId = driveFileId || (isDriveUrl ? (finalUrl.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] || finalUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/)?.[1] || '') : '');
      const resolvedProvider = provider || (isDriveUrl ? 'google-drive' : null);

      const result = registerAdminClientUpload({
        db,
        client,
        finalUrl,
        filename,
        isVideo,
        notes,
        processingMode,
        targetFormat,
        groupId,
        groupName,
        provider: resolvedProvider,
        driveFileId: extractedDriveId || null,
        photoEnhancement,
        autoCreateReel: autoCreateReel !== false
      });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/recommendations', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const { title, message, severity = 'warning', category = 'mejora' } = req.body || {};
    const cleanMsg = String(message || '').trim();
    if (cleanMsg.length < 4) return res.status(400).json({ success: false, error: 'Escribí el mensaje de recomendación para el cliente.' });
    client.recommendations = Array.isArray(client.recommendations) ? client.recommendations : [];
    const rec = {
      id: `rec_${Date.now().toString(36)}`,
      title: String(title || 'Recomendación del equipo').trim().slice(0, 120),
      message: cleanMsg.slice(0, 1200),
      severity: ['critical', 'warning', 'info'].includes(severity) ? severity : 'warning',
      category: String(category || 'mejora').trim().slice(0, 40),
      authorName: 'Dirección · Karen Studio',
      createdAt: new Date().toISOString(),
      readAt: null
    };
    client.recommendations.unshift(rec);
    saveAgencyDB(db);
    res.json({ success: true, recommendation: rec, recommendations: client.recommendations });
  });

  app.delete('/api/agency/admin/clients/:id/recommendations/:recId', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    client.recommendations = (client.recommendations || []).filter(r => r.id !== req.params.recId);
    saveAgencyDB(db);
    res.json({ success: true, recommendations: client.recommendations });
  });

  function pickStoryMusicByNiche(client) {
    const text = `${client?.niche || ''} ${client?.businessName || ''}`.toLowerCase();
    if (/est[eé]tica|spa|belleza|piel|cosmet|masaje|salon/i.test(text)) return 'lofi chill aesthetic';
    if (/fit|gym|entrena|deporte|salud|nutri/i.test(text)) return 'workout motivation';
    if (/caf[eé]|rest|gastro|comida|panad|pastel/i.test(text)) return 'acoustic coffee jazz';
    if (/moda|ropa|indument|tienda|shop|calzado/i.test(text)) return 'fashion house';
    if (/inmob|arq|diseñ|deco|hogar/i.test(text)) return 'ambient minimal chill';
    if (/trading|finanz|crypto|tech|marketing|agencia/i.test(text)) return 'deep focus electronic';
    return 'upbeat chill';
  }

  // ── TIKTOK: sesión por cliente (mismo perfil de navegador que IG) + publicador ──
  function tiktokSessionFileFor(client) {
    const handle = String(client?.socialAccounts?.tiktok?.handle || client?.igHandle || client?.id || 'default')
      .replace(/^@/, '').replace(/[^a-z0-9._-]/gi, '_');
    return path.join(DATA_DIR, `tiktok_auth_${handle}.json`);
  }
  function tiktokSessionFileHasLogin(file) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      return (parsed.cookies || []).some(c => /tiktok\.com$/i.test(String(c.domain || '').replace(/^\./, ''))
        && (c.name === 'sessionid' || c.name === 'sessionid_ss') && c.value);
    } catch { return false; }
  }
  function markTikTokConnection(clientId, connected) {
    const db = readAgencyDB();
    const c = db.clients.find(x => x.id === clientId);
    if (!c) return;
    c.socialAccounts = c.socialAccounts || {};
    c.socialAccounts.tiktok = { ...(c.socialAccounts.tiktok || { handle: '' }), connected: Boolean(connected), checkedAt: new Date().toISOString() };
    saveAgencyDB(db);
  }
  /**
   * Lanza tiktok-publisher.mjs. mode 'check' verifica la sesión; 'publish' sube el video del post.
   * onDone(code, capturedUrl) se llama al terminar (0 OK · 2 falta login · otro = error).
   */
  function spawnTikTokBot(client, { mode = 'publish', media = '', caption = '', onDone } = {}) {
    const absScript = path.join(__dirname, 'tiktok-publisher.mjs');
    if (!fs.existsSync(absScript)) return null;
    const key = `${client.id}:tiktok_${mode}`;
    if (activeProcesses.get(key)?.status === 'running') return null;
    if (activeBrowsers.has(client.id)) return null; // el perfil está abierto en otra ventana
    const cfg = resolveClientBrowserConfig(client);
    const localMedia = resolveLocalMediaFile(media) || media;
    const args = [
      absScript,
      `--mode=${mode}`,
      `--account=${client.igHandle}`,
      `--client-id=${client.id}`,
      `--profile-dir=${cfg.profileDir}`,
      `--tiktok-session-file=${tiktokSessionFileFor(client)}`,
      ...(client.socialAccounts?.tiktok?.handle ? [`--tiktok-handle=${client.socialAccounts.tiktok.handle}`] : []),
      ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
      ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
      ...(mode === 'publish' ? [`--media=${localMedia}`, `--caption=${caption}`] : [])
    ];
    activeBrowsers.set(client.id, { status: `tiktok_${mode}`, startedAt: new Date().toISOString() });
    const child = spawn('node', args, { cwd: __dirname, env: process.env });
    const procInfo = { pid: child.pid, status: 'running', startedAt: new Date().toISOString(), logs: [`🎵 TikTok (${mode === 'check' ? 'verificar sesión' : 'publicar'}) para @${client.igHandle}...`] };
    activeProcesses.set(key, procInfo);
    let capturedUrl = '';
    let lastErrorLine = '';
    child.stdout.on('data', d => {
      const txt = d.toString().trim();
      appendLog(key, txt);
      const m = txt.match(/Enlace del post:\s*(https:\/\/[^\s]+)/i);
      if (m) capturedUrl = m[1];
    });
    child.stderr.on('data', d => {
      const txt = d.toString().trim();
      if (txt) {
        const clean = txt.split(/\r?\n/).map(s => s.trim()).filter(Boolean).pop() || '';
        if (clean) lastErrorLine = clean.replace(/^❌\s*/, '').slice(0, 220);
      }
      appendLog(key, `ERR: ${txt}`);
    });
    child.on('close', code => {
      activeBrowsers.delete(client.id);
      procInfo.status = code === 0 ? 'completed' : 'error';
      appendLog(key, code === 2 ? '🔐 Falta iniciar sesión en TikTok.' : `Finalizado con código ${code}`);
      if (code === 0 || code === 2) markTikTokConnection(client.id, code === 0);
      try { onDone?.(code, capturedUrl, lastErrorLine); } catch (e) { console.warn('[TIKTOK]', e.message); }
    });
    return { pid: child.pid, key };
  }
  function spawnTikTokPublisherForPost(client, post) {
    post.tiktok = { ...(post.tiktok || {}), enabled: true, state: 'running', attempts: (Number(post.tiktok?.attempts) || 0) + 1, lastAttemptAt: new Date().toISOString() };
    const caption = [post.caption, post.cta].filter(Boolean).join('\n\n');
    return spawnTikTokBot(client, {
      mode: 'publish',
      media: post.mediaUrl,
      caption,
      onDone: (code, url, lastError) => {
        const db = readAgencyDB();
        const c = db.clients.find(x => x.id === client.id);
        const p = c?.posts?.find(x => x.id === post.id);
        if (!p) return;
        p.tiktok = { ...(p.tiktok || {}), enabled: true };
        if (code === 0) {
          Object.assign(p.tiktok, { state: 'published', publishedAt: new Date().toISOString(), error: '', url: url || p.tiktok.url || '' });
        } else {
          const attempts = Number(p.tiktok.attempts) || 1;
          Object.assign(p.tiktok, {
            state: code === 2 ? 'needs_login' : (attempts >= 3 ? 'error' : 'retry'),
            error: code === 2 ? 'Falta iniciar sesión en TikTok' : (lastError || `El bot terminó con código ${code}`),
            nextRetryAt: code === 2 || attempts >= 3 ? null : new Date(Date.now() + 10 * 60_000).toISOString()
          });
        }
        saveAgencyDB(db);
      }
    });
  }

  /* ── Publicar por la API oficial (Meta directa o Composio) en vez del navegador robot ──
   * client.igPublishMode: 'auto' (por defecto: API si la cuenta está conectada), 'api' o 'browser'.
   * client.igApiProvider: 'auto' (Meta Propia primero, fallback Composio), 'meta' o 'composio'. */
  /** Control por interruptor del Panel de Control del Sistema (persistido en DB). */
  function controlOn(key) {
    return isControlEnabled(readAgencyDB(), key);
  }
  /** Mantiene compatibilidad interna: devuelve true cuando el respaldo por navegador de IG pedido está deshabilitado. */
  function isIgBrowserBotsSuspended(controlKey = 'ig_browser_publish') {
    return !controlOn(controlKey);
  }

  function isApiOnlyClient(client) {
    const mode = client?.igPublishMode || 'auto';
    if (mode === 'browser' || mode === 'chrome') return false;
    if (mode === 'api') return true;
    const hasMeta = Boolean(client?.metaInstagram?.accessToken || client?.metaInstagramConnected);
    return Boolean(hasMeta && (client?.igApiProvider || 'auto') !== 'composio');
  }

  function shouldPublishViaApi(client, postType = '') {
    const mode = client.igPublishMode || 'auto';
    if (mode === 'browser' || mode === 'chrome') return false;
    const provider = client.igApiProvider || 'auto';
    const hasCloudRemote = Boolean(process.env.AGENCY_REMOTE_QUEUE_SECRET || process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD);
    const hasMeta = Boolean(client.metaInstagram?.accessToken || client.metaInstagramConnected || ((mode === 'api' || provider === 'meta') && provider !== 'composio' && hasCloudRemote));
    const apiKey = resolveComposioApiKey(readAgencyDB().settings);
    const hasComposio = Boolean(apiKey && (mode === 'api' || client.composioConnected));
    if (provider === 'meta') return hasMeta;
    if (provider === 'composio') return hasComposio;
    return Boolean(hasMeta || hasComposio);
  }

  // La API necesita un link público: lo que está solo en la PC se sube antes a Cloudinary
  async function ensurePublicMediaUrl(url) {
    const raw = String(url || '').trim();
    // Google Fotos: el video se copia a Cloudinary (si no, Instagram recibe una captura) y la foto va grande
    if (isGooglePhotosUrl(raw)) {
      return publishableGooglePhotosUrl(raw, {
        cloudName: process.env.CLOUDINARY_CLOUD_NAME || 'dpm4bnral',
        uploadPreset: process.env.CLOUDINARY_UPLOAD_PRESET || 'tradeshare_uploads',
        uploadFn: (opts) => uploadToCloudinaryWithFailover(opts)
      });
    }
    if (/^https:\/\//i.test(raw) && !/localhost|127\.0\.0\.1/.test(raw)) return raw;
    const local = resolveLocalMediaFile(raw);
    if (!local || !fs.existsSync(local)) throw new Error(`No encuentro el archivo para subir: ${raw.slice(0, 80)}`);
    const name = path.basename(local);
    const isVideo = /\.(mp4|mov|m4v|webm)$/i.test(name);
    const size = fs.statSync(local).size;
    if (size > (isVideo ? 100 : 10) * 1024 * 1024) throw new Error(`"${name}" pesa ${Math.round(size / 1048576)} MB: el límite gratis de Cloudinary es ${isVideo ? 100 : 10} MB.`);
    const up = await uploadToCloudinaryWithFailover({
      file: new Blob([fs.readFileSync(local)]),
      filename: name,
      resourceType: isVideo ? 'video' : 'image',
      folder: 'karen-studio/publicar'
    });
    if (!up?.url) throw new Error(`Cloudinary no aceptó "${name}": ${up?.error || up?.status || 'sin respuesta'}`);
    return up.url;
  }

  function publishPostViaApi(client, post, postType) {
    const key = `${client.id}:ig_publish_${postType}`;
    const useMetaDirect = (Boolean(client.metaInstagram?.accessToken || client.metaInstagramConnected) || (client.igPublishMode || 'auto') === 'api' || (client.igApiProvider || 'auto') === 'meta') && (client.igApiProvider || 'auto') !== 'composio';
    const viaLabel = useMetaDirect ? 'meta_api' : 'api';
    const viaDesc = useMetaDirect ? 'Meta API Propia (sin navegador)' : 'la API oficial / Composio (sin navegador)';
    post.publishState = 'running';
    post.publishVia = viaLabel;
    post.publishAttemptCount = (Number(post.publishAttemptCount) || 0) + 1;
    post.lastPublishAttemptAt = new Date().toISOString();
    const procInfo = { pid: null, status: 'running', startedAt: post.lastPublishAttemptAt, logs: [`🔗 Publicando ${postType.toUpperCase()} "${post.title || ''}" para @${client.igHandle} por ${viaDesc}...`] };
    activeProcesses.set(key, procInfo);
    const log = txt => appendLog(key, txt);
    (async () => {
      const dbSnap = readAgencyDB();
      const sources = Array.isArray(post.mediaUrls) && post.mediaUrls.length > 1 ? post.mediaUrls : [post.mediaUrl];
      const mediaUrls = [];
      for (const u of sources) mediaUrls.push(await ensurePublicMediaUrl(u));
      const caption = [post.caption, post.cta].filter(Boolean).join('\n\n');

      if (useMetaDirect) {
        const meta = resolveMetaConfig(dbSnap.settings);
        let kind = 'feed', imageUrl = '', videoUrl = '', items = [];
        if (mediaUrls.length > 1) {
          kind = 'carousel';
          items = mediaUrls.map((u) => (isVideoMediaUrl(u) ? { videoUrl: ensureMetaCompatibleVideoUrl(u) } : { imageUrl: u }));
        } else if (postType === 'story') {
          kind = 'story';
          if (isVideoMediaUrl(mediaUrls[0])) videoUrl = ensureMetaCompatibleVideoUrl(mediaUrls[0]);
          else imageUrl = mediaUrls[0];
        } else if (postType === 'reel' || postType === 'video' || isVideoMediaUrl(mediaUrls[0])) {
          kind = 'reel';
          videoUrl = ensureMetaCompatibleVideoUrl(mediaUrls[0]);
        } else {
          kind = 'feed';
          imageUrl = mediaUrls[0];
        }
        const cloudUrl = String(process.env.AGENCY_CLOUD_URL || 'https://autredes.vercel.app').replace(/\/+$/, '');
        const remoteSecrets = [...new Set([
          process.env.AGENCY_REMOTE_QUEUE_SECRET,
          process.env.ADMIN_SESSION_SECRET,
          process.env.ADMIN_PASSWORD
        ].map(v => String(v || '').trim()).filter(Boolean))];
        let cloudToken = '';
        try {
          cloudToken = String(JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'remote-queue-auth.json'), 'utf8')).cloudToken || '').trim();
        } catch {}
        const publishViaCloud = async () => {
          log(`☁️ Enviando ${kind.toUpperCase()} vía Meta API Propia en la nube...`);
          return callCloudMetaPublish({
            cloudUrl,
            secrets: remoteSecrets,
            cloudToken,
            clientId: client.id,
            payload: { kind, caption, imageUrl, videoUrl, items, shareToFeed: true }
          });
        };
        return publishMetaWithCloudFallback({
          localAccessToken: client.metaInstagram?.accessToken,
          hasCloudSecret: remoteSecrets.length > 0 || Boolean(cloudToken),
          publishLocal: () => {
            log(`📡 Enviando ${kind.toUpperCase()} a graph.instagram.com...`);
            return publishToInstagram({
              accessToken: client.metaInstagram.accessToken,
              igUserId: client.metaInstagram.igUserId || 'me',
              kind,
              caption,
              imageUrl,
              videoUrl,
              items,
              shareToFeed: true,
              apiVersion: meta.apiVersion
            });
          },
          publishCloud: publishViaCloud,
          onFallback: () => log(`⚠️ El token guardado en esta PC fue anulado por Meta; pruebo con el token de la nube.`),
          onClearLocalToken: (staleToken) => {
            const fixDb = readAgencyDB();
            const fixClient = fixDb.clients.find(c => c.id === client.id);
            if (fixClient?.metaInstagram?.accessToken === staleToken) {
              delete fixClient.metaInstagram.accessToken;
              saveAgencyDB(fixDb);
              log('🧹 Borré el token local vencido: desde ahora se publica con el de la nube.');
            }
          }
        });
      }

      const apiKey = resolveComposioApiKey(dbSnap.settings);
      return publishInstagramViaApi({ apiKey, userId: client.composioUserId || client.id, type: postType, mediaUrls, caption, onLog: log });
    })().then(({ permalink, mediaId }) => {
      procInfo.status = 'completed';
      const freshDb = readAgencyDB();
      const freshClient = freshDb.clients.find(c => c.id === client.id);
      const p = freshClient?.posts?.find(x => x.id === post.id);
      if (freshClient && useMetaDirect) {
        freshClient.metaInstagramConnected = true;
        delete freshClient.metaInstagramTokenError;
      }
      if (p) {
        const wasPublished = p.status === 'published';
        Object.assign(p, { status: 'published', publishState: 'published', publishVia: viaLabel, lastPublishError: '', nextPublishRetryAt: null, publishedAt: new Date().toISOString() });
        if (permalink) p.igPostUrl = permalink;
        if (mediaId) p.igMediaId = String(mediaId);
        if (!wasPublished && freshClient) {
          recomputePublishedCount(freshClient);
          const postObj = (freshClient.objectives || []).find(o => o.unit === 'posts');
          if (postObj) postObj.current = (postObj.current || 0) + 1;
        }
        saveAgencyDB(freshDb);
      } else if (freshClient && useMetaDirect) {
        saveAgencyDB(freshDb);
      }
      log(`✅ Proceso terminado: publicado por ${viaDesc}`);
    }).catch(err => {
      procInfo.status = 'error';
      log(`❌ ${err.message}`);
      const freshDb = readAgencyDB();
      const freshClient = freshDb.clients.find(c => c.id === client.id);
      const p = freshClient?.posts?.find(x => x.id === post.id);
      if (!p) return;
      const attempts = Number(p.publishAttemptCount) || 1;
      // Token de Meta vencido/invalidado (cambio de clave, seguridad, OAuthException 190): hay que reconectar la cuenta.
      const tokenInvalid = useMetaDirect && isMetaTokenInvalidError(err.message);
      if (tokenInvalid && freshClient) {
        if (freshClient.metaInstagramConnected !== false) {
          addAdminNotification(freshDb, {
            clientId: freshClient.id,
            clientName: freshClient.businessName || freshClient.igHandle,
            type: 'meta_token_invalid',
            message: `Meta cortó la conexión de @${String(freshClient.igHandle || '').replace(/^@/, '')} (cambio de clave o revisión de seguridad). No se puede publicar hasta reconectar: ⚡ API propia de Meta → Conectar.`
          });
        }
        freshClient.metaInstagramConnected = false;
        freshClient.metaInstagramTokenError = { at: new Date().toISOString(), message: String(err.message).slice(0, 300) };
      }
      // Errores de permiso/cuenta no se arreglan reintentando
      const permanent = tokenInvalid || /no está conectada|profesional|permission|permiso|not supported|link público|pesa|no encuentro/i.test(err.message);
      revertPostToQueueOnError(freshClient, p);
      Object.assign(p, {
        publishState: 'error', publishVia: 'api',
        lastPublishError: tokenInvalid
          ? `Meta cortó la conexión de la cuenta (cambio de clave o seguridad). Reconectá en ⚡ API propia de Meta → Conectar y volvé a publicar. Detalle: ${err.message}`
          : `API oficial: ${err.message}`,
        nextPublishRetryAt: permanent || attempts >= 3 ? null : new Date(Date.now() + 10 * 60_000).toISOString()
      });
      saveAgencyDB(freshDb);
      if (!permanent && attempts < 3 && !isRescheduledForLater(p)) {
        publisherQueue?.enqueue('publish_post', { clientId: client.id, postId: post.id, launchedAt: p.autoLaunchedAt || null }, {
          idempotencyKey: `publish:${client.id}:${post.id}:${p.autoLaunchedAt || ''}:${attempts}`, maxAttempts: 1, runAfter: p.nextPublishRetryAt
        });
      }
    });
    return { pid: null, botType: `ig_publish_${postType}`, via: viaLabel };
  }

  function spawnPublisherBotForPost(client, post) {
    const absScript = path.join(__dirname, 'ig-publisher.mjs');
    if (!fs.existsSync(absScript)) return null;
    const postType = ['feed', 'story', 'reel'].includes(post.type) ? post.type : 'feed';
    const readyCheck = canClientPublishOrAutomate(client, { forPublishing: true });
    if (!readyCheck.ready) {
      revertPostToQueueOnError(client, post);
      post.publishState = 'error';
      post.publishVia = 'meta_api';
      post.nextPublishRetryAt = null;
      post.lastPublishError = `Primero conectá la API oficial de Instagram o cargá la clave del cliente (${readyCheck.reason}).`;
      try {
        const freshDb = readAgencyDB();
        const fc = freshDb.clients.find(c => c.id === client.id);
        const fp = fc?.posts?.find(x => x.id === post.id);
        if (fp) {
          revertPostToQueueOnError(fc, fp);
          Object.assign(fp, { publishState: 'error', publishVia: 'meta_api', nextPublishRetryAt: null, lastPublishError: post.lastPublishError });
          saveAgencyDB(freshDb);
        }
      } catch {}
      return null;
    }
    const key = `${client.id}:ig_publish_${postType}`;
    const existing = activeProcesses.get(key);
    if (existing?.status === 'running') return null;
    // Cuenta conectada por la API oficial: se publica por ahí (sin navegador robot, sin riesgo de bloqueo)
    if (shouldPublishViaApi(client, postType)) return publishPostViaApi(client, post, postType);
    // Modo Solo API activo o bots de IG en navegador suspendidos: nunca caer al navegador robot
    if ((client.igPublishMode || 'auto') === 'api' || isIgBrowserBotsSuspended()) {
      revertPostToQueueOnError(client, post);
      post.publishState = 'error';
      post.publishVia = 'meta_api';
      post.nextPublishRetryAt = null;
      post.lastPublishError = isIgBrowserBotsSuspended()
        ? 'Bots de Instagram en el navegador suspendidos: solo se publica por la API oficial de Meta.'
        : 'Modo Solo API (Meta) activo: conectá Instagram por API primero (navegador desactivado).';
      try {
        const freshDb = readAgencyDB();
        const fc = freshDb.clients.find(c => c.id === client.id);
        const fp = fc?.posts?.find(x => x.id === post.id);
        if (fp) {
          revertPostToQueueOnError(fc, fp);
          Object.assign(fp, { publishState: 'error', publishVia: 'meta_api', nextPublishRetryAt: null, lastPublishError: post.lastPublishError });
          saveAgencyDB(freshDb);
        }
      } catch {}
      return null;
    }
    // Si el bot de TikTok está usando el perfil, la cola reintenta más tarde
    if (String(activeBrowsers.get(client.id)?.status || '').startsWith('tiktok_')) return null;
    post.publishState = 'running';
    post.publishAttemptCount = (Number(post.publishAttemptCount) || 0) + 1;
    post.lastPublishAttemptAt = new Date().toISOString();
    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    const now = new Date().toISOString();
    const allowAutoStoryExtras = client.storyAutoOverlays === true;
    const storyMusic = post.storyMusic || (allowAutoStoryExtras ? pickStoryMusicByNiche(client) : '');

    const args = [
      absScript,
      `--type=${postType}`,
      `--account=${client.igHandle}`,
      `--client-id=${client.id}`,
      `--profile-dir=${cfg.profileDir}`,
      `--session-file=${cfg.sessionFile}`,
      ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
      ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
      // "Mi Chrome": publica en tu Chrome real (extensión Playwriter) en vez del navegador robot
      ...(process.env.KS_USE_PLAYWRITER_PUBLISH === '1' && client.igPublishMode === 'chrome' ? ['--use-chrome=1'] : []),
      // Lo que eligió el cliente: compartir también en Facebook / Threads
      ...(client.crossPost ? [`--share-facebook=${client.crossPost.facebook ? 1 : 0}`, `--share-threads=${client.crossPost.threads ? 1 : 0}`] : []),
      `--caption=${post.caption || ''}`,
      `--media=${post.mediaUrl || ''}`,
      ...(post.aiGenerated ? ['--ai-label=1'] : []),
      ...(Array.isArray(post.mediaUrls) && post.mediaUrls.length > 1 ? [`--media-urls=${post.mediaUrls.join('|')}`] : []),
      ...(postType === 'story' ? [`--story-auto-extras=${allowAutoStoryExtras ? '1' : '0'}`] : []),
      ...(postType === 'story' && post.storyText ? [`--story-text=${post.storyText}`] : []),
      ...(postType === 'story' && post.storyQuestion ? [`--story-question=${post.storyQuestion}`] : []),
      ...(postType === 'story' && storyMusic ? [`--story-music=${storyMusic}`] : [])
    ];

    const child = spawn(process.execPath, args, { cwd: __dirname, env: { ...process.env, IG_ACCOUNT: client.igHandle } });
    const procInfo = { pid: child.pid, status: 'running', startedAt: now, logs: [`🚀 Publicando ${postType.toUpperCase()} "${post.title}" para @${client.igHandle}...`] };
    activeProcesses.set(key, procInfo);
    // Sin tiempo máximo a propósito: cortar una publicación a medias y reintentarla puede dejarla duplicada.
    // Solo se atrapa el error al lanzar, que antes tiraba el puente entero.
    watchChild(child, { onError: error => { procInfo.status = 'error'; appendLog(key, `No se pudo lanzar el publicador: ${error.message}`); } });

    let capturedUrl = '';
    child.stdout.on('data', d => {
      const txt = d.toString().trim();
      appendLog(key, txt);
      const urlMatch = txt.match(/Enlace del post:\s*(https:\/\/[^\s]+)/i);
      if (urlMatch) capturedUrl = urlMatch[1];
    });
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', code => {
      procInfo.status = code === 0 ? 'completed' : 'error';
      appendLog(key, `Proceso finalizado con código ${code}`);
      if (code === 0) {
        try {
          const freshDb = readAgencyDB();
          const targetClient = freshDb.clients.find(c => c.id === client.id);
          const targetPost = targetClient?.posts?.find(p => p.id === post.id);
          if (targetPost) {
            const wasPublished = targetPost.status === 'published';
            targetPost.status = 'published';
            targetPost.publishState = 'published';
            targetPost.lastPublishError = '';
            targetPost.nextPublishRetryAt = null;
            targetPost.publishedAt = new Date().toISOString();
            if (capturedUrl) targetPost.igPostUrl = capturedUrl;
            if (!wasPublished && targetClient) {
              recomputePublishedCount(targetClient);
              const postObj = (targetClient.objectives || []).find(o => o.unit === 'posts');
              if (postObj) postObj.current = (postObj.current || 0) + 1;
            }
            saveAgencyDB(freshDb);
          }
        } catch (error) {
          // Antes se tragaba en silencio: el post ya salió pero quedaba "programado" y se volvía a publicar.
          // Se avisa y se reintenta guardar una vez.
          console.error(`[AGENCY-PUBLISHER] Se publicó ${post.id} pero no se pudo guardar como publicado:`, error?.message || error);
          appendLog(key, `⚠️ Publicado, pero no se pudo guardar el estado: ${error?.message || error}. Se reintenta.`);
          const retry = setTimeout(() => {
            try {
              const db2 = readAgencyDB();
              const post2 = db2.clients.find(c => c.id === client.id)?.posts?.find(p => p.id === post.id);
              if (post2 && post2.status !== 'published') {
                Object.assign(post2, { status: 'published', publishState: 'published', lastPublishError: '', nextPublishRetryAt: null, publishedAt: new Date().toISOString() });
                if (capturedUrl) post2.igPostUrl = capturedUrl;
                saveAgencyDB(db2);
              }
            } catch (error2) {
              console.error(`[AGENCY-PUBLISHER] Tampoco se pudo guardar ${post.id} en el reintento:`, error2?.message || error2);
            }
          }, 3000);
          retry.unref?.();
        }
      } else {
        try {
          const freshDb = readAgencyDB();
          const targetClient = freshDb.clients.find(c => c.id === client.id);
          const targetPost = targetClient?.posts?.find(p => p.id === post.id);
          if (targetPost) {
            revertPostToQueueOnError(targetClient, targetPost);
            targetPost.publishState = 'error';
            targetPost.lastPublishError = `El bot terminó con código ${code}`;
            targetPost.nextPublishRetryAt = new Date(Date.now() + 5 * 60_000).toISOString();
            saveAgencyDB(freshDb);
            if ((Number(targetPost.publishAttemptCount) || 0) < 3 && !isRescheduledForLater(targetPost)) {
              publisherQueue?.enqueue('publish_post', {
                clientId: client.id,
                postId: post.id,
                launchedAt: targetPost.autoLaunchedAt || null
              }, {
                idempotencyKey: `publish:${client.id}:${post.id}:${targetPost.autoLaunchedAt || ''}:${targetPost.publishAttemptCount}`,
                maxAttempts: 1,
                runAfter: targetPost.nextPublishRetryAt
              });
            }
          }
        } catch (error) {
          console.warn('[AGENCY-PUBLISHER] No se pudo guardar el error:', error.message);
        }
      }
    });
    return { pid: child.pid, botType: `ig_publish_${postType}` };
  }

  function launchDmMonitorForClient(client, message = '') {
    if (isIgBrowserBotsSuspended('ig_browser_dms') || isApiOnlyClient(client)) return null;
    const dmScript = path.join(__dirname, 'dm-monitor.mjs');
    if (!fs.existsSync(dmScript)) return null;
    const key = `${client.id}:dm_monitor`;
    if (activeProcesses.get(key)?.status === 'running') return null;
    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    const roundId = `auto_${Date.now().toString(36)}`;
    const child = spawn(process.execPath, [
      dmScript,
      `--account=${client.igHandle}`,
      `--client-id=${client.id}`,
      `--profile-dir=${cfg.profileDir}`,
      `--session-file=${cfg.sessionFile}`,
      ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
      ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
      `--round=${roundId}`,
      '--once'
    ], { cwd: __dirname, env: { ...process.env, IG_ACCOUNT: client.igHandle } });
    const procInfo = {
      pid: child.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🔄 Ronda DM ${roundId} para @${client.igHandle}${message ? ` · ${message}` : ''}`]
    };
    activeProcesses.set(key, procInfo);
    child.stdout.on('data', d => appendLog(key, d.toString().trim()));
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    watchChild(child, {
      timeoutMs: DM_ROUND_TIMEOUT_MS,
      onTimeout: () => appendLog(key, `⏱️ La ronda DM superó ${Math.round(DM_ROUND_TIMEOUT_MS / 60_000)} min y se cortó.`),
      onError: error => { procInfo.status = 'error'; appendLog(key, `No se pudo lanzar la ronda DM: ${error.message}`); }
    });
    child.on('close', code => {
      procInfo.status = code === 0 ? 'completed' : 'error';
      appendLog(key, `Ronda DM finalizada con código ${code}`);
    });
    return { pid: child.pid, roundId };
  }

  app.post('/api/agency/admin/clients/:id/posts', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { sourceUploadIds, sourceRequestId, publishNow } = req.body || {};
    const now = new Date().toISOString();
    const post = buildClientPost(req.body || {}, now);

    client.posts.unshift(post);

    const usedIds = new Set([...(Array.isArray(sourceUploadIds) ? sourceUploadIds : []), ...(post.sourceUploadId ? [post.sourceUploadId] : [])]);
    const usedUrls = new Set(post.mediaUrls);
    for (const up of (client.uploads || [])) {
      if (usedIds.has(up.id) || (up.url && usedUrls.has(up.url))) {
        up.status = 'used';
        up.usedAt = now;
        up.usedInPostId = post.id;
        up.usageCount = (Number(up.usageCount) || 0) + 1;
        up.usedInPostIds = Array.isArray(up.usedInPostIds) ? [...up.usedInPostIds, post.id] : [post.id];
      }
    }
    if (sourceRequestId) {
      const creq = (client.contentRequests || []).find(r => r.id === sourceRequestId);
      if (creq) creq.status = 'completed';
    }

    saveAgencyDB(db);

    let spawned = null;
    let publishError = '';
    if (publishNow && req.body.triggerLocalBot) {
      spawned = spawnPublisherBotForPost(client, post);
      if (!spawned) {
        post.publishState = 'error';
        post.lastPublishError = post.lastPublishError || 'No se pudo iniciar la publicación (publicador ocupado o no disponible); el post quedó en cola.';
        publishError = post.lastPublishError;
      }
      saveAgencyDB(db);
    }

    res.json({ success: true, post, botTriggered: Boolean(spawned), via: spawned?.via || null, publishError });
  });

  /** Arma un post del cliente (lo usan la ruta de arriba y los sectores que programan contenido desde el servidor). */
  function buildClientPost(body, now = new Date().toISOString()) {
    const { type, title, caption, cta, mediaUrl, mediaUrls, scheduledAt, autoPublish, publishNow, status: reqStatus, sourceUploadId, groupId, groupName, storyText, storyQuestion, storyMusic, alsoTikTok } = body || {};
    const postStatus = publishNow ? 'pending_publish' : (reqStatus && reqStatus !== 'published' ? reqStatus : 'pending_publish');
    const urlsArr = Array.isArray(mediaUrls) && mediaUrls.length > 0 ? mediaUrls.filter(Boolean) : (mediaUrl ? [mediaUrl] : []);
    const primaryMedia = urlsArr[0] || mediaUrl || 'https://res.cloudinary.com/dpm4bnral/image/upload/v1796347541/mjnrwzeix6rkn7u5ljp1.jpg';
    return {
      // Sufijo al azar: varios posts creados en el mismo milisegundo (reel + historia + carrusel) no chocan.
      id: `post_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      type: ['feed', 'story', 'reel'].includes(type) ? type : 'feed',
      title: title || 'Publicación',
      caption: caption || '',
      cta: cta ? String(cta).slice(0, 200) : '',
      mediaUrl: primaryMedia,
      mediaUrls: urlsArr.length > 0 ? urlsArr : [primaryMedia],
      sourceUploadId: sourceUploadId || null,
      groupId: groupId || null,
      groupName: groupName || null,
      scheduledAt: scheduledAt || now,
      autoPublish: Boolean(autoPublish),
      storyText: storyText ? String(storyText).slice(0, 140) : '',
      storyQuestion: storyQuestion ? String(storyQuestion).slice(0, 90) : '',
      storyMusic: storyMusic ? String(storyMusic).slice(0, 80) : '',
      // TikTok sólo admite video: se habilita para reels
      tiktok: alsoTikTok && type === 'reel' ? { enabled: true, state: 'pending', attempts: 0 } : undefined,
      publishedAt: null,
      status: postStatus,
      likes: 0,
      comments: 0
    };
  }

  async function runIgPostAction(client, action, postUrl, caption = '') {
    if (isIgBrowserBotsSuspended()) {
      throw new Error('Los bots de Instagram desde el navegador están suspendidos.');
    }
    const absScript = path.join(__dirname, 'ig-publisher.mjs');
    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    const args = [
      absScript,
      `--action=${action}`,
      `--account=${client.igHandle}`,
      `--client-id=${client.id}`,
      `--profile-dir=${cfg.profileDir}`,
      `--session-file=${cfg.sessionFile}`,
      ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
      ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
      ...(process.env.KS_USE_PLAYWRITER_PUBLISH === '1' && client.igPublishMode === 'chrome' ? ['--use-chrome=1'] : []),
      `--post-url=${postUrl}`,
      ...(action === 'edit' ? [`--caption=${caption || ''}`] : [])
    ];
    await execFileAsync('node', args, { cwd: __dirname, env: { ...process.env, IG_ACCOUNT: client.igHandle }, timeout: 90_000 });
  }

  app.put('/api/agency/admin/clients/:id/posts/:postId', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

    const { scheduledAt, autoPublish, title, caption, cta, status, mediaUrls, storyText, storyQuestion, storyMusic, alsoTikTok, syncToIg } = req.body || {};
    if (scheduledAt !== undefined) post.scheduledAt = scheduledAt;
    if (alsoTikTok !== undefined && post.type === 'reel') {
      post.tiktok = alsoTikTok
        ? { ...(post.tiktok || {}), enabled: true, state: post.tiktok?.state === 'published' ? 'published' : 'pending' }
        : { ...(post.tiktok || {}), enabled: false };
    }
    if (autoPublish !== undefined) post.autoPublish = Boolean(autoPublish);
    if (title !== undefined) post.title = String(title).slice(0, 120);
    if (caption !== undefined) post.caption = String(caption);
    if (cta !== undefined) post.cta = String(cta).slice(0, 200);
    if (status && ['pending_approval', 'pending_publish', 'scheduled', 'published', 'archived'].includes(status)) post.status = status;
    if (Array.isArray(mediaUrls) && mediaUrls.length > 0) {
      post.mediaUrls = mediaUrls.filter(Boolean);
      if (post.mediaUrls[0]) post.mediaUrl = post.mediaUrls[0];
    }
    if (storyText !== undefined) post.storyText = String(storyText).slice(0, 140);
    if (storyQuestion !== undefined) post.storyQuestion = String(storyQuestion).slice(0, 90);
    if (storyMusic !== undefined) post.storyMusic = String(storyMusic).slice(0, 80);

    let syncedToIg = false;
    let igError = null;
    if (syncToIg === true && post.status === 'published' && post.igPostUrl) {
      try {
        await runIgPostAction(client, 'edit', post.igPostUrl, post.caption || '');
        syncedToIg = true;
      } catch (err) {
        igError = err.message;
      }
    }

    saveAgencyDB(db);
    res.json({ success: true, syncedToIg, igError, post, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/posts/:postId/archive', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

    let archivedOnIg = false;
    let igError = null;
    if (req.body?.archiveOnIg === true && post.igPostUrl) {
      try {
        await runIgPostAction(client, 'archive', post.igPostUrl);
        archivedOnIg = true;
      } catch (err) {
        igError = err.message;
      }
    }

    post.status = 'archived';
    post.archivedAt = new Date().toISOString();
    client.metrics = client.metrics || {};
    client.metrics.postsPublished = (client.posts || []).filter(p => p.status === 'published').length;
    saveAgencyDB(db);
    res.json({ success: true, archivedOnIg, igError, post, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/posts/:postId/approve', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

    post.status = 'scheduled';
    post.autoPublish = true;
    post.approvedAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, post, client: sanitizeClientForPublic(client) });
  });

  app.delete('/api/agency/admin/clients/:id/posts/:postId', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const removed = (client.posts || []).find(p => p.id === req.params.postId);
    if (!removed) {
      // Puede existir solo en la otra base (nube/PC): igual se anota como borrada para que no vuelva
      recordPostTombstone(client, req.params.postId);
      saveAgencyDB(db);
      return res.json({ success: true, deletedFromIg: false, alreadyGone: true, client: sanitizeClientForPublic(client) });
    }

    const wantDeleteFromIg = req.query?.deleteFromIg === '1' || req.body?.deleteFromIg === true;
    const isStory = removed.type === 'story' || /\/stories\//i.test(String(removed.igPostUrl || ''));
    if (wantDeleteFromIg && removed.status === 'published' && (removed.igPostUrl || removed.igMediaId)) {
      const error = isStory
        ? 'No se usó el bot: Meta no permite eliminar historias por API en ningún modo. Vencen a las 24 h o podés eliminarla manualmente desde la app de Instagram.'
        : 'No se usó el bot: la API actual de Instagram (Instagram Login / graph.instagram.com) no permite eliminar publicaciones publicadas. Eliminala manualmente desde la app de Instagram.';
      return res.status(501).json({
        success: false,
        code: isStory ? 'IG_API_DELETE_STORY_UNSUPPORTED' : 'IG_API_DELETE_UNSUPPORTED',
        igManualRequired: true,
        igPostUrl: removed.igPostUrl || null,
        error
      });
    }

    recordPostTombstone(client, removed);
    client.posts = (client.posts || []).filter(p => p.id !== req.params.postId);
    client.metrics = client.metrics || {};
    client.metrics.postsPublished = client.posts.filter(p => p.status === 'published').length;
    saveAgencyDB(db);
    const postUrls = [removed.mediaUrl, removed.thumbnailUrl, ...(Array.isArray(removed.mediaUrls) ? removed.mediaUrls : [])].filter(Boolean);
    const cld = await deleteUnreferencedCloudinaryAssets(db, postUrls).catch(() => ({ deletedCount: 0, configured: false }));
    res.json({ success: true, deletedFromIg: false, igError: null, cloudinaryDeletedCount: cld.deletedCount, cloudinaryDestroyConfigured: cld.configured, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/notes', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    client.adminNotes = String(req.body?.notes || '').slice(0, 3000);
    client.adminNotesUpdatedAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, adminNotes: client.adminNotes, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/social-links', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const s = req.body?.socialLinks || req.body || {};
    client.socialLinks = {
      instagram: String(s.instagram || '').trim().slice(0, 200),
      facebook: String(s.facebook || '').trim().slice(0, 200),
      tiktok: String(s.tiktok || '').trim().slice(0, 200),
      youtube: String(s.youtube || '').trim().slice(0, 200),
      storeUrl: String(s.storeUrl || '').trim().slice(0, 250)
    };
    saveAgencyDB(db);
    res.json({ success: true, socialLinks: client.socialLinks, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/client/social-links', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const s = req.body?.socialLinks || req.body || {};
    client.socialLinks = {
      instagram: String(s.instagram || '').trim().slice(0, 200),
      facebook: String(s.facebook || '').trim().slice(0, 200),
      tiktok: String(s.tiktok || '').trim().slice(0, 200),
      youtube: String(s.youtube || '').trim().slice(0, 200),
      storeUrl: String(s.storeUrl || '').trim().slice(0, 250)
    };
    saveAgencyDB(db);
    res.json({ success: true, socialLinks: client.socialLinks, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/client/uploads/group/:groupId', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const gid = req.params.groupId;
    const uploads = client.uploads || [];
    const existing = uploads.filter(u => u.groupId === gid);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Carrusel no encontrado.' });

    const rawName = req.body?.groupName;
    const nextName = rawName != null && String(rawName).trim()
      ? String(rawName).trim().slice(0, 80)
      : (existing[0].groupName || `Carrusel ${existing.length} fotos`);

    for (const u of existing) u.groupName = nextName;

    const addIds = Array.isArray(req.body?.addUploadIds) ? req.body.addUploadIds.filter(Boolean) : [];
    const newCount = addIds.filter(id => !existing.some(u => u.id === id)).length;
    if (existing.length + newCount > 20) return res.status(400).json({ success: false, error: 'Instagram permite como máximo 20 fotos por carrusel.' });
    if (addIds.length) {
      const targetFmt = existing[0].targetFormat || 'feed';
      for (const u of uploads) {
        if (addIds.includes(u.id)) {
          u.groupId = gid;
          u.groupName = nextName;
          if (!u.targetFormat || u.targetFormat === 'photo_bank') u.targetFormat = targetFmt;
          if (u.status === 'trashed') { u.status = u.previousStatus || 'pending'; delete u.trashedAt; delete u.previousStatus; u.restoredAt = new Date().toISOString(); }
        }
      }
    }

    const removeIds = Array.isArray(req.body?.removeUploadIds) ? req.body.removeUploadIds.filter(Boolean) : [];
    if (removeIds.length) {
      for (const u of uploads) {
        if (u.groupId === gid && removeIds.includes(u.id)) {
          u.groupId = null;
          u.groupName = null;
        }
      }
    }

    saveAgencyDB(db);
    const count = uploads.filter(u => u.groupId === gid).length;
    res.json({ success: true, groupId: gid, groupName: nextName, count, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/client/uploads/:uploadId', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const upload = (client.uploads || client.clientUploads || []).find(u => u.id === req.params.uploadId);
    if (!upload) return res.status(404).json({ success: false, error: 'Archivo no encontrado' });

    if (typeof req.body?.reusable === 'boolean') {
      upload.reusable = req.body.reusable;
    }
    if (req.body?.targetFormat && ['feed', 'story', 'reel', 'logo_business', 'photo_bank'].includes(String(req.body.targetFormat))) {
      upload.targetFormat = String(req.body.targetFormat);
      if (upload.status === 'trashed' && req.body?.status !== 'trashed') {
        upload.status = upload.previousStatus || 'pending';
        delete upload.trashedAt;
        delete upload.previousStatus;
        upload.restoredAt = new Date().toISOString();
      }
    }
    if (req.body?.maxUses !== undefined) {
      const parsed = Number(req.body.maxUses);
      upload.maxUses = Number.isFinite(parsed) && parsed > 0 ? Math.min(999, Math.round(parsed)) : null;
    }
    if (typeof req.body?.status === 'string') {
      const allowed = ['pending', 'used', 'trashed'];
      const nextStatus = req.body.status.trim();
      if (allowed.includes(nextStatus)) {
        if (nextStatus === 'trashed') {
          if (upload.status !== 'trashed') upload.previousStatus = upload.status || 'pending';
          upload.status = 'trashed';
          upload.trashedAt = new Date().toISOString();
          delete upload.restoredAt;
        } else {
          upload.status = nextStatus === 'pending' && upload.previousStatus ? upload.previousStatus : nextStatus;
          delete upload.trashedAt;
          delete upload.previousStatus;
          upload.restoredAt = new Date().toISOString();
        }
      }
    }
    saveAgencyDB(db);
    res.json({ success: true, upload, client: sanitizeClientForPublic(client) });
  });

  app.delete('/api/agency/client/uploads/:uploadId', async (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const removed = (client.uploads || []).filter(u => u.id === req.params.uploadId);
    if (!removed.length) return res.status(404).json({ success: false, error: 'Archivo no encontrado' });
    client.uploads = (client.uploads || []).filter(u => u.id !== req.params.uploadId);
    recordUploadTombstones(client, removed, { recordSourceKeys: true });
    saveAgencyDB(db);
    const urls = removed.flatMap(u => [u?.url, u?.thumbnailUrl]).filter(Boolean);
    const cld = await deleteUnreferencedCloudinaryAssets(db, urls).catch(() => ({ deletedCount: 0, configured: false }));
    res.json({ success: true, cloudinaryDeletedCount: cld.deletedCount, cloudinaryDestroyConfigured: cld.configured, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/client/dm-filters', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const rawList = Array.isArray(req.body?.excludedUsers)
      ? req.body.excludedUsers
      : String(req.body?.excludedUsers || '').split(/[\n,;]+/);

    client.dmExcludedUsers = [...new Set(
      rawList.map(u => String(u || '').trim().replace(/^@+/, '').toLowerCase()).filter(Boolean)
    )].slice(0, 200);
    saveAgencyDB(db);
    res.json({ success: true, dmExcludedUsers: client.dmExcludedUsers, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/client/dms/:dmId/queue-reply', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const dm = (client.dms || []).find(d => d.id === req.params.dmId);
    if (!dm) return res.status(404).json({ success: false, error: 'Mensaje no encontrado' });

    const replyText = String(req.body?.reply || '').trim().slice(0, 1000);
    if (!replyText) return res.status(400).json({ success: false, error: 'Escribí una respuesta antes de encolar.' });

    const now = new Date().toISOString();
    const uKey = String(dm.username || '').toLowerCase().replace(/^@+/, '');
    if (uKey) {
      for (const other of client.dms || []) {
        if (other.id !== dm.id && other.direction === 'received' && other.status === 'queued_reply') {
          const otherUser = String(other.username || '').toLowerCase().replace(/^@+/, '');
          if (otherUser === uKey) other.status = 'ai_drafted';
        }
      }
    }
    dm.aiSuggestedReply = replyText;
    dm.status = 'queued_reply';
    dm.priorityFollowUp = true;
    dm.queuedByClientAt = now;
    saveAgencyDB(db);
    res.json({ success: true, dm, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/client/dms/:dmId/pause', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const dm = (client.dms || []).find(d => d.id === req.params.dmId);
    if (!dm) return res.status(404).json({ success: false, error: 'Mensaje no encontrado' });

    dm.status = 'paused';
    dm.priorityFollowUp = false;
    dm.pausedByClientAt = new Date().toISOString();
    const handle = String(dm.username || '').trim().replace(/^@+/, '').toLowerCase();
    if (handle) {
      client.dmExcludedUsers = Array.isArray(client.dmExcludedUsers) ? client.dmExcludedUsers : [];
      if (!client.dmExcludedUsers.includes(handle)) {
        client.dmExcludedUsers.push(handle);
      }
    }
    saveAgencyDB(db);
    res.json({ success: true, dm, client: sanitizeClientForPublic(client) });
  });

  app.delete('/api/agency/client/dms/:dmId', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const before = (client.dms || []).length;
    client.dms = (client.dms || []).filter(d => d.id !== req.params.dmId);
    if (client.dms.length === before) return res.status(404).json({ success: false, error: 'Mensaje no encontrado' });
    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.delete('/api/agency/admin/clients/:id/dms/:dmId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const before = (client.dms || []).length;
    client.dms = (client.dms || []).filter(d => d.id !== req.params.dmId);
    if (client.dms.length === before) return res.status(404).json({ success: false, error: 'Mensaje no encontrado' });
    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/posts/:postId/publish-bot', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

    if (post.status === 'published') {
      resetPostForRepublish(client, post);
    }

    const spawned = spawnPublisherBotForPost(client, post);
    if (!spawned) {
      post.publishState = 'error';
      post.lastPublishError = post.lastPublishError || 'Ya hay un bot publicando este tipo de contenido o el publicador no está disponible.';
      saveAgencyDB(db);
      return res.status(409).json({
        success: false,
        error: post.lastPublishError,
        post
      });
    }
    saveAgencyDB(db);

    res.json({ success: true, post, pid: spawned?.pid || null, botType: spawned?.botType || `ig_publish_${post.type || 'feed'}`, via: spawned?.via || 'browser' });
  });

  app.post('/api/agency/admin/clients/:id/posts/:postId/republish', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

    const { mode = 'queue', scheduledAt, autoPublish } = req.body || {};
    resetPostForRepublish(client, post, { scheduledAt, autoPublish });

    if (mode === 'now') {
      saveAgencyDB(db);
      const spawned = spawnPublisherBotForPost(client, post);
      if (!spawned) {
        post.publishState = 'error';
        post.lastPublishError = post.lastPublishError || 'No se pudo iniciar la publicación; el post quedó en cola.';
        saveAgencyDB(db);
        return res.status(409).json({
          success: false,
          error: post.lastPublishError,
          post,
          client: sanitizeClientForPublic(client)
        });
      }
      saveAgencyDB(db);
      return res.json({
        success: true,
        post,
        pid: spawned?.pid || null,
        botType: spawned?.botType || `ig_publish_${post.type || 'feed'}`,
        via: spawned?.via || 'browser',
        client: sanitizeClientForPublic(client)
      });
    }

    saveAgencyDB(db);
    res.json({ success: true, post, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/dms/send', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { username, message, triggerLocalBot } = req.body || {};
    if (!username || !message) {
      return res.status(400).json({ success: false, error: 'username y message son requeridos.' });
    }
    const cleanUser = String(username).replace(/^@/, '').trim();
    const prevIncoming = (client.dms || []).find(d => d.direction === 'received' && String(d.username || '').replace(/^@/, '').toLowerCase() === cleanUser.toLowerCase() && d.igSenderId);
    const canReplyViaApi = Boolean(client.metaInstagram?.accessToken && prevIncoming?.igSenderId && controlOn('meta_api_dm_sync'));

    if (triggerLocalBot && !canReplyViaApi && !isApiOnlyClient(client) && isIgBrowserBotsSuspended('ig_browser_dms')) {
      return res.status(403).json({ success: false, error: 'Los envíos de DMs desde el navegador están deshabilitados en Control del Sistema.' });
    }

    let sentVia = 'manual';
    if (canReplyViaApi) {
      try {
        const metaCfg = resolveMetaConfig(db.settings);
        await sendInstagramReply({
          accessToken: client.metaInstagram.accessToken,
          igUserId: client.metaInstagram.igUserId || 'me',
          recipientId: prevIncoming.igSenderId,
          message: String(message),
          apiVersion: metaCfg.apiVersion
        });
        sentVia = 'meta_api';
      } catch (apiErr) {
        return res.status(502).json({ success: false, error: `Meta API no pudo enviar el DM: ${apiErr.message}` });
      }
    }

    const dm = {
      id: `dm_${Date.now().toString(36)}`,
      direction: 'sent',
      username: cleanUser,
      message: String(message),
      timestamp: new Date().toISOString(),
      status: 'sent',
      via: sentVia
    };
    client.dms = Array.isArray(client.dms) ? client.dms : [];
    client.dms.unshift(dm);
    client.metrics = client.metrics || {};
    client.metrics.dmsSent = (client.metrics.dmsSent || 0) + 1;
    saveAgencyDB(db);

    if (!canReplyViaApi && triggerLocalBot && !isApiOnlyClient(client) && !isIgBrowserBotsSuspended('ig_browser_dms')) {
      const cfg = resolveClientBrowserConfig(client);
      if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
      const key = `${client.id}:ig_dm`;
      const child = spawn('node', [
        path.join(__dirname, 'ig-dm.mjs'),
        `--user=${dm.username}`,
        `--message=${dm.message}`,
        `--account=${client.igHandle}`,
        `--client-id=${client.id}`,
        `--profile-dir=${cfg.profileDir}`,
        `--session-file=${cfg.sessionFile}`,
        ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
        ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : [])
      ], { cwd: __dirname, env: { ...process.env, IG_ACCOUNT: client.igHandle } });
      const procInfo = { pid: child.pid, status: 'running', startedAt: new Date().toISOString(), logs: [`📨 Enviando DM a @${dm.username} desde @${client.igHandle}...`] };
      activeProcesses.set(key, procInfo);
      child.stdout.on('data', d => appendLog(key, d.toString().trim()));
      child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
      child.on('close', code => {
        procInfo.status = code === 0 ? 'completed' : 'error';
        appendLog(key, `DM finalizado con código ${code}`);
      });
    }

    res.json({ success: true, dm });
  });

  // ── RONDAS DE BOT DM + BANDEJA DE ENTRADA + RESPUESTA IA ───────────────
  // Clientes con una ronda en preparación (la IA escribe los borradores antes de lanzar el bot).
  const dmRoundsPreparing = new Set();
  app.post('/api/agency/admin/clients/:id/dms/round', async (req, res) => {
    const db = readAgencyDB();
    const baseDb = structuredClone(db); // al guardar se aplican solo los cambios de esta ronda (la IA tarda)
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const bots = computeClientBotConfig(client);
    if (!bots.dmRound) {
      return res.status(403).json({ success: false, error: 'La Ronda de DM está deshabilitada para esta cuenta.' });
    }
    if (isIgBrowserBotsSuspended('ig_browser_dms') && !isApiOnlyClient(client)) {
      return res.status(403).json({ success: false, error: 'La Ronda de DM por navegador está suspendida en Control del Sistema.' });
    }
    // Una ronda por cuenta: dos clics (o un clic durante la ronda automática) lanzaban dos bots sobre la misma
    // respuesta en cola y el DM salía dos veces.
    if (dmRoundsPreparing.has(client.id) || activeProcesses.get(`${client.id}:dm_monitor`)?.status === 'running') {
      return res.status(409).json({ success: false, error: 'Ya hay una ronda de DM corriendo para esta cuenta. Esperá a que termine.' });
    }
    dmRoundsPreparing.add(client.id);
    try {

    const now = new Date().toISOString();
    const roundId = `rnd_${Date.now().toString(36)}`;
    let queuedCount = 0;
    let draftedCount = 0;

    const excludedSet = new Set(
      (Array.isArray(client.dmExcludedUsers) ? client.dmExcludedUsers : [])
        .map(u => String(u || '').toLowerCase().replace(/^@+/, '').trim())
        .filter(Boolean)
    );

    // 1. Marcar respuestas en cola (queued_reply) consolidando 1 por usuario para que dm-monitor.mjs no envíe múltiples mensajes al mismo usuario
    const queuedUsers = new Map();
    for (const dm of client.dms || []) {
      const uKey = String(dm.username || '').toLowerCase().replace(/^@+/, '');
      if (excludedSet.has(uKey)) continue;
      if (dm.direction === 'received' && dm.status === 'queued_reply' && dm.aiSuggestedReply) {
        const prev = queuedUsers.get(uKey);
        if (!prev) {
          queuedUsers.set(uKey, dm);
          dm.roundId = roundId;
          queuedCount++;
        } else {
          const prevTs = Date.parse(prev.timestamp || prev.receivedAt || 0) || 0;
          const curTs = Date.parse(dm.timestamp || dm.receivedAt || 0) || 0;
          if (curTs >= prevTs) {
            prev.status = 'ai_drafted';
            dm.roundId = roundId;
            queuedUsers.set(uKey, dm);
          } else {
            dm.status = 'ai_drafted';
          }
        }
      }
    }

    // 2. Generar respuesta IA automática variada (anti-spam) agrupada por usuario para DMs entrantes sin borrador
    const recentReplies = (client.dms || [])
      .filter(d => d.direction === 'sent' || d.status === 'auto_replied' || d.status === 'replied' || d.aiSuggestedReply)
      .map(d => d.aiSuggestedReply || d.message)
      .filter(Boolean)
      .slice(-15);

    const pendingByUser = new Map();
    for (const dm of client.dms || []) {
      const uKey = String(dm.username || '').toLowerCase().replace(/^@+/, '');
      if (!uKey || excludedSet.has(uKey) || queuedUsers.has(uKey)) continue;
      if (dm.direction === 'received' && (dm.status === 'unread' || !dm.aiSuggestedReply) && dm.status !== 'replied' && dm.status !== 'auto_replied' && dm.status !== 'queued_reply' && dm.status !== 'filtered_manual') {
        if (!pendingByUser.has(uKey)) pendingByUser.set(uKey, []);
        pendingByUser.get(uKey).push(dm);
      }
    }

    for (const [uKey, userDms] of pendingByUser.entries()) {
      userDms.sort((a, b) => (Date.parse(a.timestamp || a.receivedAt || 0) || 0) - (Date.parse(b.timestamp || b.receivedAt || 0) || 0));
      const latestDm = userDms[userDms.length - 1];
      const combinedText = userDms.map(d => d.message).filter(Boolean).join(' | ').slice(0, 900);
      const reply = await generateUniqueAiDmReply({
        client,
        incomingText: combinedText || latestDm.message,
        senderUsername: latestDm.username,
        recentReplies
      });
      if (reply) recentReplies.push(reply);
      for (const d of userDms) {
        d.aiSuggestedReply = reply;
        d.status = d === latestDm ? (reply ? 'queued_reply' : 'ai_drafted') : 'ai_drafted';
      }
      if (reply) queuedUsers.set(uKey, latestDm);
      draftedCount++;
    }

    // Se guarda ANTES de lanzar el bot (que lee la base al arrancar), y solo con los cambios de esta ronda.
    saveAgencyDbChanges(baseDb, db);

    // 3. Lanzar script local dm-monitor.mjs para revisar bandeja real en IG y enviar respuestas en cola
    const key = `${client.id}:dm_monitor`;
    const dmScript = path.join(__dirname, 'dm-monitor.mjs');
    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    let botPid = null;
    if (fs.existsSync(dmScript) && !isApiOnlyClient(client) && !isIgBrowserBotsSuspended('ig_browser_dms')) {
      const child = spawn(process.execPath, [
        dmScript,
        `--account=${client.igHandle}`,
        `--client-id=${client.id}`,
        `--profile-dir=${cfg.profileDir}`,
        `--session-file=${cfg.sessionFile}`,
        ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
        ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
        `--round=${roundId}`,
        '--once'
      ], {
        cwd: __dirname,
        env: { ...process.env, IG_ACCOUNT: client.igHandle }
      });
      botPid = child.pid;
      const procInfo = {
        pid: botPid,
        status: 'running',
        startedAt: now,
        logs: [`🔄 Ronda DM ${roundId} iniciada para @${client.igHandle} (${queuedCount} en cola por enviar, ${draftedCount} borradores IA)...`]
      };
      activeProcesses.set(key, procInfo);
      child.stdout.on('data', d => appendLog(key, d.toString().trim()));
      child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
      watchChild(child, {
        timeoutMs: DM_ROUND_TIMEOUT_MS,
        onTimeout: () => appendLog(key, `⏱️ La ronda DM superó ${Math.round(DM_ROUND_TIMEOUT_MS / 60_000)} min y se cortó.`),
        onError: error => { procInfo.status = 'error'; appendLog(key, `No se pudo lanzar la ronda DM: ${error.message}`); }
      });
      child.on('close', code => {
        procInfo.status = code === 0 ? 'completed' : 'error';
        appendLog(key, `Ronda DM finalizada con código ${code}`);
      });
    }

    res.json({ success: true, roundId, sentCount: queuedCount, draftedCount, botPid, dms: client.dms });
    } catch (error) {
      console.error('[DM-ROUND] Error preparando la ronda:', error?.message || error);
      if (!res.headersSent) res.status(500).json({ success: false, error: `No se pudo preparar la ronda de DM: ${error?.message || error}` });
    } finally {
      dmRoundsPreparing.delete(client.id);
    }
  });

  app.put('/api/agency/admin/clients/:id/dm-filters', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const list = Array.isArray(req.body?.excludedUsers)
      ? req.body.excludedUsers
      : String(req.body?.excludedUsers || '').split(/[\s,;]+/);
    client.dmExcludedUsers = [...new Set(
      list.map(u => String(u || '').toLowerCase().replace(/^@+/, '').trim()).filter(Boolean)
    )];
    saveAgencyDB(db);
    res.json({ success: true, dmExcludedUsers: client.dmExcludedUsers, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/dms/:dmId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const dm = (client.dms || []).find(d => d.id === req.params.dmId);
    if (!dm) return res.status(404).json({ success: false, error: 'DM no encontrado' });

    client.metrics = client.metrics || {};
    if (req.body.aiSuggestedReply !== undefined) dm.aiSuggestedReply = String(req.body.aiSuggestedReply);
    if (req.body.replyText !== undefined) {
      dm.replyText = String(req.body.replyText).slice(0, 1000);
      dm.repliedAt = new Date().toISOString();
    }
    if (req.body.status) dm.status = req.body.status;

    const unameLower = String(dm.username || '').toLowerCase().replace(/^@+/, '');
    if (req.body.status === 'queued_reply' && unameLower) {
      for (const other of client.dms || []) {
        if (other.id !== dm.id && other.direction === 'received' && other.status === 'queued_reply') {
          if (String(other.username || '').toLowerCase().replace(/^@+/, '') === unameLower) {
            other.status = 'ai_drafted';
          }
        }
      }
    }

    if (req.body.status === 'replied' || req.body.status === 'auto_replied') {
      if (unameLower) {
        for (const other of client.dms || []) {
          if (other.id !== dm.id && other.direction === 'received' && (other.status === 'queued_reply' || other.status === 'unread' || other.status === 'ai_drafted')) {
            if (String(other.username || '').toLowerCase().replace(/^@+/, '') === unameLower) {
              other.status = req.body.status;
              if (dm.replyText) other.replyText = other.replyText || dm.replyText;
              other.repliedAt = other.repliedAt || dm.repliedAt || new Date().toISOString();
            }
          }
        }
      }
      if (dm.replyText) {
        const alreadySent = (client.dms || []).some(d => d.direction === 'sent' && String(d.username || '').toLowerCase().replace(/^@+/, '') === unameLower && d.message === dm.replyText);
        if (!alreadySent) {
          client.dms.unshift({
            id: `dm_${Date.now().toString(36)}_sent`,
            direction: 'sent',
            username: dm.username,
            message: dm.replyText,
            timestamp: new Date().toISOString(),
            status: 'sent'
          });
          client.metrics.dmsSent = (client.metrics.dmsSent || 0) + 1;
        }
      }
    }

    if (req.body.saleGenerated !== undefined) {
      dm.saleGenerated = Boolean(req.body.saleGenerated);
      if (req.body.saleAmountUSD !== undefined) dm.saleAmountUSD = Math.max(0, Number(req.body.saleAmountUSD) || 0);
      dm.saleMarkedAt = dm.saleGenerated ? new Date().toISOString() : null;
      client.metrics.dmSalesCount = (client.dms || []).filter(d => d.saleGenerated).length;
      client.metrics.dmSalesRevenueUSD = (client.dms || []).reduce((acc, d) => acc + (d.saleGenerated ? (Number(d.saleAmountUSD) || 0) : 0), 0);
    }

    saveAgencyDB(db);
    res.json({ success: true, dm, client: sanitizeClientForPublic(client) });
  });

  // ── ESTADÍSTICAS PROPIAS: BOT SCRAPER PLAYWRIGHT (IG + INSIGHTS) + CRM ──
  async function collectRobustClientInstagramStats(clientId, { preferComposio = false } = {}) {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === clientId);
    if (!client) throw new Error('Cliente no encontrado');

    const apiKey = resolveComposioApiKey(db.settings);
    const composioUserId = client.composioUserId || client.id;
    const today = new Date().toISOString().slice(0, 10);

    let metaAnalytics = null;
    let metaError = null;
    if (client.metaInstagram?.accessToken) {
      try {
        const metaCfg = resolveMetaConfig(db.settings);
        metaAnalytics = await getInstagramAnalytics({
          accessToken: client.metaInstagram.accessToken,
          igUserId: client.metaInstagram.igUserId || 'me',
          mediaLimit: 25,
          apiVersion: metaCfg.apiVersion
        });
      } catch (e) {
        metaError = e.message;
        console.warn('[STATS-META-API] Error, usando bot como respaldo:', e.message);
      }
    }

    let snapshot = null;
    let scrapeError = null;
    if (!metaAnalytics && client.igHandle) {
      if (isIgBrowserBotsSuspended('ig_browser_stats')) {
        scrapeError = metaError
          ? `Falló la API oficial de Meta (${metaError}). No se abrió el navegador porque los bots de IG en navegador están suspendidos.`
          : 'Bots de Instagram en el navegador suspendidos (sin API oficial de Meta conectada).';
      } else {
        // Respaldo con bot Playwright si Meta API no está conectada o falló.
        const cfg = resolveBotBrowserConfig(client);
        if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
        try {
          if (activeBrowsers.has(client.id)) {
            scrapeError = 'Cerrá la ventana de 🌐 Perfil IG antes de recolectar estadísticas.';
          } else {
            snapshot = await scrapeInstagramAccount({
              handle: client.igHandle,
              ...cfg,
              useMyChrome: false
            });
          }
        } catch (e) {
          scrapeError = e.message;
          console.warn('[STATS-BOT] Scrape error:', e.message);
        }
      }
    }

    let composioData = null;
    let composioError = null;
    if (!metaAnalytics && !snapshot && preferComposio && apiKey && client.composioConnected) {
      try {
        const conn = await getClientInstagramConnection({ apiKey, userId: composioUserId });
        if (conn.connected) {
          composioData = await fetchComposioInstagramAnalytics({ apiKey, userId: composioUserId, mediaLimit: 12 });
        }
      } catch (e) {
        composioError = e.message;
      }
    }

    const freshDb = readAgencyDB();
    const target = freshDb.clients.find(c => c.id === clientId);
    target.metrics = target.metrics || {};

    if (metaAnalytics) {
      applyMetaAnalyticsToClient(target, metaAnalytics);
    } else if (snapshot) {
      target.instagramSnapshot = snapshot;
      if (snapshot.bio) {
        if (!target.originalBio) target.originalBio = snapshot.bio;
        target.currentBio = snapshot.bio;
      }
      if (snapshot.profilePicUrl) target.profilePicUrl = snapshot.profilePicUrl;
      if (Number.isFinite(snapshot.followers)) {
        if (!(target.metrics.followersStart > 0)) target.metrics.followersStart = snapshot.followers;
        target.metrics.followers = snapshot.followers;
      }
      if (Number.isFinite(snapshot.postsTotal)) target.metrics.igPostsTotal = snapshot.postsTotal;
      if (snapshot.isLoggedIn || snapshot.followers !== null || snapshot.postsTotal !== null) {
        target.igConnected = true;
        if (target.status === 'pending_setup') target.status = 'active';
      }
      if (snapshot.insights?.account) {
        const acc = snapshot.insights.account;
        if (acc.reach28d > 0) target.metrics.reachMonthly = acc.reach28d;
        let eng = Number(acc.engagementRate || 0);
        if (!eng && Number(acc.followers || snapshot.followers || 0) > 0) {
          const f = Number(acc.followers || snapshot.followers);
          const inter = Number(acc.totalInteractions28d || acc.accountsEngaged28d || 0);
          if (inter > 0) eng = Number(((inter / f) * 100).toFixed(2));
        }
        if (eng > 0) target.metrics.engagementRate = eng;
        target.igAnalytics = {
          ...snapshot.insights,
          account: { ...acc, engagementRate: eng || acc.engagementRate || 0 },
          dmSalesCount: target.metrics.dmSalesCount || 0,
          postsPublishedInternal: (target.posts || []).filter(p => p.status === 'published').length
        };
      }
    } else if (target.instagramSnapshot?.insights?.account) {
      const acc = target.instagramSnapshot.insights.account;
      if (acc.reach28d > 0) target.metrics.reachMonthly = acc.reach28d;
      let eng = Number(acc.engagementRate || 0);
      if (!eng && Number(acc.followers || target.metrics.followers || 0) > 0) {
        const f = Number(acc.followers || target.metrics.followers);
        const inter = Number(acc.totalInteractions28d || acc.accountsEngaged28d || 0);
        if (inter > 0) eng = Number(((inter / f) * 100).toFixed(2));
      }
      if (eng > 0) target.metrics.engagementRate = eng;
      target.igAnalytics = {
        ...target.instagramSnapshot.insights,
        account: { ...acc, engagementRate: eng || acc.engagementRate || 0 },
        dmSalesCount: target.metrics.dmSalesCount || 0,
        postsPublishedInternal: (target.posts || []).filter(p => p.status === 'published').length
      };
    }

    const sourceLabel = metaAnalytics
      ? 'Meta Instagram API'
      : ((snapshot || target.instagramSnapshot) ? 'Bot Scraper IG (Playwright Local)' : 'Gestor Interno');

    const entry = {
      date: today,
      followers: target.metrics.followers || 0,
      postsPublished: (target.posts || []).filter(p => p.status === 'published').length,
      dmSalesCount: target.metrics.dmSalesCount || 0,
      reachMonthly: target.metrics.reachMonthly || 0,
      engagementRate: target.metrics.engagementRate || 0,
      source: sourceLabel,
      collectedAt: new Date().toISOString()
    };

    target.statsHistory = Array.isArray(target.statsHistory) ? target.statsHistory : [];
    const idx = target.statsHistory.findIndex(s => s.date === today);
    if (idx >= 0) target.statsHistory[idx] = entry;
    else target.statsHistory.unshift(entry);
    target.statsHistory = target.statsHistory.slice(0, 30);
    upsertClientMonthlyStats(target, {
      followersEnd: target.metrics.followers || 0,
      postsPublished: entry.postsPublished,
      dmSalesCount: entry.dmSalesCount,
      reachMonthly: target.metrics.reachMonthly || 0,
      engagementRate: target.metrics.engagementRate || 0
    });

    saveAgencyDB(freshDb);
    return {
      entry,
      statsHistory: target.statsHistory,
      monthlyStats: target.monthlyStats,
      snapshot: target.instagramSnapshot,
      igAnalytics: target.igAnalytics || null,
      scrapeError,
      client: sanitizeClientForPublic(target)
    };
  }

  // ── COMPOSIO CONFIGURACIÓN & CONEXIÓN INSTAGRAM ────────────────────────
  app.get('/api/agency/admin/composio/status', (req, res) => {
    const db = readAgencyDB();
    const apiKey = resolveComposioApiKey(db.settings);
    const masked = apiKey ? `${apiKey.slice(0, 6)}…${apiKey.slice(-4)}` : '';
    res.json({
      success: true,
      configured: Boolean(apiKey),
      apiKeyMasked: masked,
      authConfigId: db.settings?.composioAuthConfigId || '',
      googleClientId: LOCAL_GOOGLE_CLIENT_ID(db)
    });
  });

  app.put('/api/agency/admin/composio/config', (req, res) => {
    const db = readAgencyDB();
    db.settings = db.settings || {};
    if (req.body?.composioApiKey !== undefined) {
      const k = String(req.body.composioApiKey || '').trim();
      if (k && !k.includes('…')) db.settings.composioApiKey = k;
      else if (k === '') delete db.settings.composioApiKey;
    }
    if (req.body?.composioAuthConfigId !== undefined) {
      db.settings.composioAuthConfigId = String(req.body.composioAuthConfigId || '').trim();
    }
    if (req.body?.googleClientId !== undefined) {
      const g = String(req.body.googleClientId || '').trim();
      if (g) db.settings.googleClientId = g;
      else delete db.settings.googleClientId;
    }
    saveAgencyDB(db);
    const activeKey = resolveComposioApiKey(db.settings);
    res.json({
      success: true,
      configured: Boolean(activeKey),
      apiKeyMasked: activeKey ? `${activeKey.slice(0, 6)}…${activeKey.slice(-4)}` : '',
      authConfigId: db.settings?.composioAuthConfigId || '',
      googleClientId: LOCAL_GOOGLE_CLIENT_ID(db)
    });
  });

  function metaOAuthRedirectUri(req) {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    return String(process.env.META_REDIRECT_URI || `${forwardedProto}://${req.get('host')}/api/agency/meta/callback`).trim();
  }

  function signMetaOAuthState(payload) {
    const secret = String(process.env.ADMIN_SESSION_SECRET || 'karen-meta-local-state');
    const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
    return `${data}.${sig}`;
  }

  function verifyMetaOAuthState(stateStr) {
    const secret = String(process.env.ADMIN_SESSION_SECRET || 'karen-meta-local-state');
    const [data, sig] = String(stateStr || '').split('.');
    if (!data || !sig) return null;
    const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url');
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    try {
      const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
      if (!parsed?.clientId || (parsed.exp && Date.now() > Number(parsed.exp))) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  app.get('/api/agency/meta/callback', async (req, res) => {
    try {
      const { code, state, error, error_description } = req.query;
      if (error) return res.status(400).send(`Error de autorización en Meta: ${String(error_description || error)}`);
      const parsedState = verifyMetaOAuthState(state);
      if (!parsedState || !code) return res.status(400).send('Falta el código OAuth o el estado es inválido/expirado.');
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === parsedState.clientId);
      if (!client) return res.status(404).send('Cliente no encontrado.');
      const meta = resolveMetaConfig(db.settings);
      const conn = await connectWithAuthCode({
        appId: meta.appId,
        appSecret: meta.appSecret,
        redirectUri: metaOAuthRedirectUri(req),
        code: String(code),
        apiVersion: meta.apiVersion
      });
      const nowIso = new Date().toISOString();
      client.metaInstagram = { ...conn, connectedAt: nowIso };
      client.metaInstagramConnected = true;
      delete client.metaInstagramDisconnectedAt;
      client.igPublishMode = 'api';
      client.igPublishModeUpdatedAt = nowIso;
      client.igApiProvider = 'meta';
      client.igApiProviderUpdatedAt = nowIso;
      if (!client.igHandle && conn.username) client.igHandle = `@${conn.username}`;
      saveAgencyDB(db);
      const target = /^https?:\/\/|^\//i.test(parsedState.returnUrl || '') ? parsedState.returnUrl : '/';
      const sep = target.includes('?') ? '&' : '?';
      return res.redirect(`${target}${sep}meta_ig=connected`);
    } catch (err) {
      return res.status(500).send(`No se pudo completar la conexión con Instagram: ${err.message}`);
    }
  });

  app.get('/api/agency/admin/clients/:id/meta/status', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const meta = resolveMetaConfig(db.settings);
      const hasAccessToken = Boolean(client.metaInstagram?.accessToken);
      res.json({
        success: true,
        configured: Boolean(meta.appId && meta.appSecret),
        appId: meta.appId || null,
        connected: Boolean(hasAccessToken || client.metaInstagramConnected),
        hasAccessToken,
        username: client.metaInstagram?.username || client.metaInstagramUsername || null,
        igUserId: client.metaInstagram?.igUserId || client.metaInstagramId || null,
        accountType: client.metaInstagram?.accountType || null,
        expiresAt: client.metaInstagram?.expiresAt || client.metaInstagramExpiresAt || null,
        connectedAt: client.metaInstagram?.connectedAt || null,
        apiProvider: client.igApiProvider || 'auto',
        disconnectedAt: client.metaInstagramDisconnectedAt || null,
        metaTester: client.metaTester || null
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/agency/admin/clients/:id/meta/tester-status', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const status = String(req.body?.status || 'invited').trim();
      const handle = String(req.body?.handle || client.igHandle || '').replace(/^@+/, '').trim();
      client.metaTester = {
        status,
        handle,
        invitedAt: req.body?.invitedAt || new Date().toISOString()
      };
      saveAgencyDB(db);
      res.json({ success: true, metaTester: client.metaTester });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  async function inviteMetaTesterForClient(clientId, { handle = '', force = false } = {}) {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === clientId);
    if (!client) return { ok: false, notFound: true, error: 'Cliente no encontrado' };
    const cleanHandle = normalizeCleanIgHandle(handle || client.igHandle || '');
    if (!cleanHandle) {
      return { ok: false, status: 400, error: 'Falta el usuario de Instagram (@handle) del cliente.' };
    }
    const ob = client.metaOnboarding || {};
    const lastTs = ob.lastInviteAttemptAt ? Date.parse(ob.lastInviteAttemptAt) : 0;
    if (!force && ob.lastInviteHandle && ob.lastInviteHandle.toLowerCase() === cleanHandle.toLowerCase() && ob.lastInviteError && lastTs && Date.now() - lastTs < 30 * 60_000) {
      return { ok: false, skipped: true, reason: 'cooldown', error: ob.lastInviteError };
    }
    const metaAppDashboardId = String(process.env.META_DASHBOARD_APP_ID || '774728925442791').trim();
    const metaBusinessId = String(process.env.META_BUSINESS_ID || '153289686011783').trim();
    try {
      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [
          path.join(__dirname, 'meta-tester-bot.mjs'),
          `--handle=${cleanHandle}`,
          `--app-id=${metaAppDashboardId}`,
          `--business-id=${metaBusinessId}`
        ],
        { cwd: __dirname, timeout: 120_000 }
      );
      const line = String(stdout || '').split(/\r?\n/).find((l) => l.startsWith('META_TESTER_RESULT:'));
      let result = null;
      if (line) {
        try { result = JSON.parse(line.slice('META_TESTER_RESULT:'.length)); } catch {}
      }
      if (!line || !result?.ok || !result?.verified) {
        const errMsg = 'El bot no pudo confirmar en Meta que la invitación haya quedado registrada en Evaluadores de Instagram.';
        const fdb = readAgencyDB();
        const fc = fdb.clients.find(c => c.id === clientId);
        if (fc) {
          fc.metaOnboarding = { ...(fc.metaOnboarding || {}), lastInviteAttemptAt: new Date().toISOString(), lastInviteHandle: cleanHandle, lastInviteError: errMsg };
          saveAgencyDB(fdb);
        }
        return { ok: false, status: 500, error: errMsg, logs: [stdout, stderr].filter(Boolean).join('\n') };
      }
      const freshDb = readAgencyDB();
      const freshClient = freshDb.clients.find(c => c.id === clientId);
      if (freshClient) {
        freshClient.metaTester = {
          status: result.status || 'invited',
          handle: cleanHandle,
          invitedAt: new Date().toISOString(),
          verified: true,
          pending: Boolean(result.pending),
          evidence: result.evidence || ''
        };
        freshClient.metaOnboarding = {
          ...(freshClient.metaOnboarding || {}),
          lastInviteAttemptAt: new Date().toISOString(),
          lastInviteHandle: cleanHandle,
          lastInviteError: ''
        };
        saveAgencyDB(freshDb);
      }
      return { ok: true, result, metaTester: freshClient?.metaTester || null, logs: [stdout, stderr].filter(Boolean).join('\n') };
    } catch (err) {
      const errMsg = String(err?.stderr || err?.message || 'Falló el bot de invitación en Meta.').slice(0, 500);
      const fdb = readAgencyDB();
      const fc = fdb.clients.find(c => c.id === clientId);
      if (fc) {
        fc.metaOnboarding = { ...(fc.metaOnboarding || {}), lastInviteAttemptAt: new Date().toISOString(), lastInviteHandle: cleanHandle, lastInviteError: errMsg };
        saveAgencyDB(fdb);
      }
      return { ok: false, status: 500, error: errMsg };
    }
  }

  app.post('/api/agency/admin/clients/:id/meta/invite-tester', async (req, res) => {
    const out = await inviteMetaTesterForClient(req.params.id, { handle: req.body?.handle || '', force: true });
    if (out.notFound) return res.status(404).json({ success: false, error: out.error });
    if (!out.ok) return res.status(out.status || 500).json({ success: false, error: out.error });
    res.json({ success: true, result: out.result, metaTester: out.metaTester, logs: out.logs });
  });

  app.delete('/api/agency/admin/clients/:id/meta/disconnect', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      delete client.metaInstagram;
      delete client.metaInstagramUsername;
      delete client.metaInstagramId;
      delete client.metaInstagramExpiresAt;
      client.metaInstagramConnected = false;
      client.metaInstagramDisconnectedAt = new Date().toISOString();
      saveAgencyDB(db);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/agency/admin/clients/:id/ig-api-provider', (req, res) => {
    try {
      const provider = String(req.body?.provider || 'auto').toLowerCase();
      if (!['auto', 'meta', 'composio'].includes(provider)) {
        return res.status(400).json({ success: false, error: 'Proveedor inválido (auto | meta | composio).' });
      }
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      client.igApiProvider = provider;
      client.igApiProviderUpdatedAt = new Date().toISOString();
      saveAgencyDB(db);
      res.json({ success: true, provider });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/meta/switch-all-to-api', (req, res) => {
    try {
      const db = readAgencyDB();
      const nowIso = new Date().toISOString();
      let updated = 0;
      for (const c of db.clients || []) {
        c.igPublishMode = 'api';
        c.igPublishModeUpdatedAt = nowIso;
        c.igApiProvider = 'meta';
        c.igApiProviderUpdatedAt = nowIso;
        updated++;
      }
      saveAgencyDB(db);
      res.json({ success: true, updated });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/meta/connect', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const meta = resolveMetaConfig(db.settings);
      if (!meta.appId || !meta.appSecret) {
        return res.status(503).json({ success: false, error: 'Faltan META_APP_ID y META_APP_SECRET en .env o settings.' });
      }
      const returnUrl = String(req.body?.returnUrl || '/').slice(0, 500);
      const state = signMetaOAuthState({ clientId: client.id, returnUrl, exp: Date.now() + 15 * 60_000 });
      const redirectUrl = createInstagramOAuthUrl({ appId: meta.appId, redirectUri: metaOAuthRedirectUri(req), state });
      res.json({ success: true, redirectUrl });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ── Cambio de cuenta en tu Chrome (Más → Cambiar de cuenta) y conexión de la API de Meta con el bot ──
  const switchAccountJobs = new Map(); // clientId -> { running, startedAt, finishedAt, ok, error, log[], result, promise }
  function startSwitchAccountJob(client, { oauthUrl = '', acceptInvitesOnly = false } = {}) {
    const prev = switchAccountJobs.get(client.id);
    if (prev?.running) {
      if (prev.withMeta !== Boolean(oauthUrl) && !acceptInvitesOnly) throw Object.assign(new Error(`Ya hay un bot ${prev.withMeta ? 'conectando Meta' : 'cambiando de cuenta'} para este cliente. Esperá a que termine.`), { status: 409 });
      return prev;
    }
    const handle = String(client.igHandle || '').replace(/^@+/, '').trim();
    const job = { running: true, startedAt: new Date().toISOString(), handle, withMeta: Boolean(oauthUrl), acceptInvitesOnly: Boolean(acceptInvitesOnly), log: [], ok: null, error: '', result: null, promise: null };
    switchAccountJobs.set(client.id, job);
    const args = [path.join(__dirname, 'ig-switch-account-bot.mjs'), `--handle=${handle}`];
    if (!oauthUrl && acceptInvitesOnly) args.push('--accept-invites-only');
    const child = spawn(process.execPath, args, {
      cwd: __dirname,
      env: { ...process.env, KS_OAUTH_URL: oauthUrl },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const pending = { out: '', err: '' };
    const lineReader = (key) => (buf) => {
      const parts = (pending[key] + String(buf)).split(/\r?\n/);
      pending[key] = parts.pop() || '';
      for (const line of parts.filter(Boolean)) {
        if (line.startsWith('SWITCH_RESULT:')) { try { job.result = JSON.parse(line.slice(14)); } catch {} continue; }
        job.log.push(line.slice(0, 400));
        if (job.log.length > 60) job.log.shift();
      }
    };
    const onOut = lineReader('out');
    const onErr = lineReader('err');
    child.stdout.on('data', onOut);
    child.stderr.on('data', onErr);
    const timer = setTimeout(() => child.kill('SIGTERM'), 12 * 60_000);
    job.promise = new Promise((resolve) => {
      child.on('close', (code) => {
        clearTimeout(timer);
        if (pending.out) onOut('\n');
        if (pending.err) onErr('\n');
        job.running = false;
        job.finishedAt = new Date().toISOString();
        job.ok = code === 0 && job.result?.ok !== false;
        job.error = job.ok ? '' : (job.result?.error || job.log.filter(l => l.startsWith('❌')).pop() || `El bot terminó con código ${code}`);
        resolve(job);
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        job.running = false;
        job.finishedAt = new Date().toISOString();
        job.ok = false;
        job.error = err.message;
        resolve(job);
      });
    });
    return job;
  }

  // Orquestador automático: Invitación en Meta → Login en Chrome → Aceptación en manage_access → Autorización OAuth.
  // Serializado para que nunca choquen dos bots sobre Chrome/Playwriter al mismo tiempo.
  const metaOnboardingChain = { p: Promise.resolve() };
  const metaOnboardingNotified = new Set();
  function runAutoMetaOnboarding(clientId, { oauthUrl = '', force = false } = {}) {
    const task = metaOnboardingChain.p.catch(() => {}).then(async () => {
      let db = readAgencyDB();
      let client = (db.clients || []).find(c => c.id === clientId);
      if (!client) return { skipped: true, reason: 'no_client' };
      const st = String(client.status || '').toLowerCase();
      if (client.archived || ['paused', 'inactive', 'cancelled', 'archived'].includes(st)) return { skipped: true, reason: 'inactive' };
      if (client.id === db.settings?.agencyAccountClientId) return { skipped: true, reason: 'agency_account' };
      const handle = normalizeCleanIgHandle(client.igHandle || '');
      if (!isValidIgHandleFormat(handle)) return { skipped: true, reason: 'invalid_handle' };
      if (client.metaInstagram?.accessToken) return { skipped: true, reason: 'already_connected' };

      // Paso A: invitación automática en Meta si el handle actual todavía no fue invitado
      const testerHandle = normalizeCleanIgHandle(client.metaTester?.handle || '').toLowerCase();
      if (testerHandle !== handle.toLowerCase()) {
        const inv = await inviteMetaTesterForClient(clientId, { handle, force });
        if (!inv.ok) {
          if (!inv.skipped) {
            const notifyKey = `invite:${clientId}:${handle.toLowerCase()}`;
            if (!metaOnboardingNotified.has(notifyKey)) {
              metaOnboardingNotified.add(notifyKey);
              const fdb = readAgencyDB();
              addAdminNotification(fdb, {
                clientId,
                clientName: client.businessName || handle,
                type: 'meta_onboarding_error',
                message: `No se pudo invitar automáticamente a @${handle} en Meta: ${inv.error}`
              });
              saveAgencyDB(fdb);
            }
          }
          return { step: 'invite', ok: false, error: inv.error };
        }
        console.log(`✅ [META-ONBOARD] @${handle} invitado automáticamente en Meta.`);
      }

      // Paso B: si ya cargó la clave cifrada y todavía no conectó la API, aceptar invitación en Instagram y autorizar OAuth
      db = readAgencyDB();
      client = (db.clients || []).find(c => c.id === clientId);
      if (!client || !client.igCredential?.data || client.metaInstagram?.accessToken) {
        return { step: 'invite_done', ok: true, waitingForCredential: !client?.igCredential?.data };
      }
      if (isIgBrowserBotsSuspended()) {
        return { step: 'connect', skipped: true, reason: 'ig_browser_suspended' };
      }
      const ob = client.metaOnboarding || {};
      const sameCred = ob.lastConnectCredSavedAt && ob.lastConnectCredSavedAt === client.igCredential.savedAt;
      const lastConnectTs = ob.lastConnectAttemptAt ? Date.parse(ob.lastConnectAttemptAt) : 0;
      if (!force && sameCred && ob.lastConnectError && lastConnectTs && Date.now() - lastConnectTs < 2 * 3600_000) {
        return { step: 'connect', skipped: true, reason: 'cooldown' };
      }

      // Si ya aceptó la invitación pero no tenemos oauthUrl ni config local para OAuth, no re-correr en loop
      const meta = resolveMetaConfig(db.settings);
      let effectiveOauthUrl = isValidInstagramOAuthUrl(oauthUrl) ? String(oauthUrl).trim() : '';
      if (!effectiveOauthUrl && meta.appId && meta.appSecret) {
        const redirectUri = String(process.env.META_REDIRECT_URI || `http://127.0.0.1:${process.env.PORT || 3030}/api/agency/meta/callback`).trim();
        const state = signMetaOAuthState({ clientId: client.id, returnUrl: '/admin', exp: Date.now() + 15 * 60_000 });
        effectiveOauthUrl = createInstagramOAuthUrl({ appId: meta.appId, redirectUri, state });
      }
      if (!effectiveOauthUrl && ob.lastInviteAcceptedCredSavedAt === client.igCredential.savedAt && !force) {
        return { step: 'connect', skipped: true, reason: 'invite_already_accepted_no_oauth_url' };
      }

      // Asegurar login en Chrome primero
      const pre = startProvision(clientId);
      if (pre.started && pre.job?.promise) await pre.job.promise;
      else if (pre.reason === 'en curso' && chromeLoginJobs.get(clientId)?.promise) await chromeLoginJobs.get(clientId).promise;

      db = readAgencyDB();
      client = (db.clients || []).find(c => c.id === clientId);
      if (!client || client.metaInstagram?.accessToken) return { step: 'connect', ok: true, alreadyConnected: true };

      const job = startSwitchAccountJob(client, {
        oauthUrl: effectiveOauthUrl,
        acceptInvitesOnly: !effectiveOauthUrl
      });
      await job.promise;

      const fdb = readAgencyDB();
      const fc = (fdb.clients || []).find(c => c.id === clientId);
      if (fc) {
        const nowIso = new Date().toISOString();
        fc.metaOnboarding = {
          ...(fc.metaOnboarding || {}),
          lastConnectAttemptAt: nowIso,
          lastConnectCredSavedAt: fc.igCredential?.savedAt || '',
          lastConnectError: job.ok ? '' : (job.error || 'No se pudo completar la conexión automática.'),
          ...((job.ok && (job.result?.acceptedInvites > 0 || !effectiveOauthUrl)) ? { lastInviteAcceptedCredSavedAt: fc.igCredential?.savedAt || '' } : {})
        };
        if (job.ok && job.result?.authorized) {
          addAdminNotification(fdb, {
            clientId,
            clientName: fc.businessName || handle,
            type: 'meta_connected',
            message: `✅ @${handle} aceptó la invitación y quedó conectado automáticamente a la API oficial de Meta.`
          });
        } else if (!job.ok) {
          const errText = String(job.error || '');
          const needs2fa = /código|codigo|aprobar|verificaci|contrase|clave|password/i.test(errText);
          addAdminNotification(fdb, {
            clientId,
            clientName: fc.businessName || handle,
            type: 'meta_onboarding_error',
            message: needs2fa
              ? `⚠️ @${handle} necesita aprobación en su celular o revisar su contraseña para completar la conexión a Meta: ${errText.slice(0, 220)}`
              : `⚠️ No se pudo completar la conexión automática de @${handle} con Meta: ${errText.slice(0, 220)}`
          });
        }
        saveAgencyDB(fdb);
      }
      return { step: 'connect', ok: Boolean(job.ok), error: job.error || '', authorized: Boolean(job.result?.authorized), acceptedInvites: Number(job.result?.acceptedInvites || 0) };
    });
    metaOnboardingChain.p = task;
    return task;
  }

  app.post('/api/agency/admin/clients/:id/chrome/switch-account', (req, res) => {
    const client = readAgencyDB().clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (!client.igHandle) return res.status(400).json({ success: false, error: 'El cliente no tiene @usuario de Instagram.' });
    try { res.json({ success: true, job: startSwitchAccountJob(client) }); }
    catch (err) { res.status(err.status || 500).json({ success: false, error: err.message }); }
  });

  app.post('/api/agency/admin/clients/:id/meta/connect-bot', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      if (!client.igHandle) return res.status(400).json({ success: false, error: 'El cliente no tiene @usuario de Instagram.' });
      const providedOauthUrl = String(req.body?.oauthUrl || '').trim();
      let oauthUrl = '';
      if (providedOauthUrl) {
        let parsedUrl = null;
        try { parsedUrl = new URL(providedOauthUrl); } catch {}
        const validOauthUrl = Boolean(
          parsedUrl &&
          parsedUrl.protocol === 'https:' &&
          parsedUrl.hostname === 'www.instagram.com' &&
          parsedUrl.pathname === '/oauth/authorize' &&
          parsedUrl.searchParams.get('client_id') &&
          parsedUrl.searchParams.get('redirect_uri') &&
          parsedUrl.searchParams.get('response_type') === 'code' &&
          providedOauthUrl.length <= 2500
        );
        if (!validOauthUrl) {
          return res.status(400).json({ success: false, error: 'oauthUrl inválido.' });
        }
        oauthUrl = providedOauthUrl;
      } else {
        const meta = resolveMetaConfig(db.settings);
        if (!meta.appId || !meta.appSecret) {
          return res.status(503).json({ success: false, error: 'Faltan META_APP_ID y META_APP_SECRET en .env o settings.' });
        }
        const returnUrl = String(req.body?.returnUrl || '/admin').slice(0, 500);
        const state = signMetaOAuthState({ clientId: client.id, returnUrl, exp: Date.now() + 15 * 60_000 });
        oauthUrl = createInstagramOAuthUrl({ appId: meta.appId, redirectUri: metaOAuthRedirectUri(req), state });
      }
      res.json({ success: true, job: startSwitchAccountJob(client, { oauthUrl }) });
    } catch (err) {
      res.status(err.status || 500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/clients/:id/chrome/switch-account', (req, res) => {
    res.json({ success: true, job: switchAccountJobs.get(req.params.id) || null });
  });

  app.post('/api/agency/admin/clients/:id/meta/refresh', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client?.metaInstagram?.accessToken) {
        return res.status(400).json({ success: false, error: 'El cliente no tiene Instagram conectado por API directa de Meta.' });
      }
      const renewed = await refreshLongLivedToken({ accessToken: client.metaInstagram.accessToken });
      client.metaInstagram.accessToken = renewed.accessToken;
      client.metaInstagram.expiresAt = renewed.expiresAt;
      client.metaInstagram.refreshedAt = new Date().toISOString();
      saveAgencyDB(db);
      res.json({ success: true, expiresAt: renewed.expiresAt });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/clients/:id/meta/analytics', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client?.metaInstagram?.accessToken) {
        return res.status(400).json({ success: false, error: 'El cliente no tiene Instagram conectado por API directa de Meta.' });
      }
      const meta = resolveMetaConfig(db.settings);
      const [analytics, limit] = await Promise.all([
        getInstagramAnalytics({ accessToken: client.metaInstagram.accessToken, igUserId: client.metaInstagram.igUserId || 'me', mediaLimit: 25, apiVersion: meta.apiVersion }),
        getInstagramPublishingLimit({ accessToken: client.metaInstagram.accessToken, igUserId: client.metaInstagram.igUserId || 'me', apiVersion: meta.apiVersion }).catch(() => null)
      ]);
      applyMetaAnalyticsToClient(client, analytics);
      saveAgencyDB(db);
      res.json({ success: true, analytics, limit, client: sanitizeClientForPublic(client) });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/meta/publish', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client?.metaInstagram?.accessToken) {
        return res.status(400).json({ success: false, error: 'El cliente no tiene Instagram conectado por API directa de Meta.' });
      }
      const meta = resolveMetaConfig(db.settings);
      const { kind = 'feed', caption = '', imageUrl = '', videoUrl = '', items = [], shareToFeed = true, coverUrl = '', thumbOffset } = req.body || {};
      const result = await publishToInstagram({
        accessToken: client.metaInstagram.accessToken,
        igUserId: client.metaInstagram.igUserId || 'me',
        kind,
        caption,
        imageUrl,
        videoUrl,
        items,
        shareToFeed,
        coverUrl,
        thumbOffset,
        apiVersion: meta.apiVersion
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/clients/:id/composio/status', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const apiKey = resolveComposioApiKey(db.settings);
      if (!apiKey) return res.json({ success: true, configured: false, connected: false, status: 'NO_API_KEY' });
      const status = await getClientInstagramConnection({ apiKey, userId: client.composioUserId || client.id });
      if (client.composioConnected !== status.connected) {
        client.composioConnected = status.connected;
        if (status.connectionId) client.composioConnectionId = status.connectionId;
        saveAgencyDB(db);
      }
      res.json({ success: true, configured: true, ...status });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/composio/connect', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const apiKey = resolveComposioApiKey(db.settings);
      if (!apiKey) {
        return res.status(400).json({ success: false, error: 'Configurá primero tu COMPOSIO_API_KEY en Ajustes de Conexiones.' });
      }
      const userId = client.composioUserId || client.id;
      const origin = `${req.protocol}://${req.get('host')}`;
      const callbackUrl = String(req.body?.callbackUrl || `${origin}/admin`);
      const auth = await createInstagramAuthLink({
        apiKey,
        userId,
        callbackUrl,
        authConfigId: db.settings?.composioAuthConfigId || undefined
      });
      client.composioUserId = userId;
      saveAgencyDB(db);
      res.json({ success: true, ...auth });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/composio/sync', async (req, res) => {
    try {
      const result = await collectRobustClientInstagramStats(req.params.id, { preferComposio: true });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(err.message === 'Cliente no encontrado' ? 404 : 500).json({ success: false, error: err.message });
    }
  });

  // Cómo publica en Instagram: 'auto' (API si está conectada), 'api' (siempre API) o 'browser' (bot de navegador)
  app.put('/api/agency/admin/clients/:id/ig-publish-mode', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    // 'browser' (navegador robot) ya no existe: se guarda como 'chrome' (tu Chrome con Playwriter).
    const asked = req.body?.mode === 'browser' ? 'chrome' : req.body?.mode;
    const mode = ['auto', 'api', 'chrome'].includes(asked) ? asked : 'auto';
    client.igPublishMode = mode;
    client.igPublishModeUpdatedAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, mode, viaApi: shouldPublishViaApi(client, 'reel') });
  });

  // ── CLAVE CIFRADA + PERFIL DE CHROME POR CLIENTE ────────────────────────
  app.get('/api/agency/admin/ig-cred/public-key', (req, res) => {
    try { res.json({ success: true, ...getCredentialPublicKey() }); }
    catch (err) { res.status(500).json({ success: false, error: err.message }); }
  });

  app.put('/api/agency/admin/clients/:id/cross-post', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    client.crossPost = { facebook: req.body?.facebook === true, threads: req.body?.threads === true, answeredAt: new Date().toISOString() };
    saveAgencyDB(db);
    res.json({ success: true, crossPost: client.crossPost });
  });

  const chromeLoginJobs = new Map(); // clientId -> { state, log[], error }
  app.post('/api/agency/admin/clients/:id/chrome-profile/open', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const r = openClientChromeProfile(client, { force: true, manual: true });
      client.chromeProfile = { ...(client.chromeProfile || {}), name: r.profile, createdAt: client.chromeProfile?.createdAt || new Date().toISOString() };
      saveAgencyDB(db);
      res.json({ success: true, profile: r.profile });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
  });

  // Abre el perfil de Chrome del cliente (KS-usuario, se crea solo) e inicia sesión con su clave cifrada, usando tu Chrome real con Playwriter.
  // Un solo perfil a la vez; si falla no insiste más de 1 vez cada 6 h (salvo que el cliente cargue una clave nueva).
  const provisionChain = { p: Promise.resolve() };
  function startProvision(clientId, { force = false, onLog = null } = {}) {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === clientId);
    if (!client?.igCredential?.data) return { started: false, reason: 'sin clave' };
    // La cuenta de la agencia se conecta solo en TU Chrome (PROSPECTOS → 🔑 Conectar cuenta), nunca en el navegador bot.
    if (client.id === db.settings?.agencyAccountClientId) return { started: false, reason: 'cuenta de la agencia: se conecta en tu Chrome' };
    const running = chromeLoginJobs.get(clientId);
    if (running?.state === 'running') return { started: false, reason: 'en curso', job: running };
    const cp = client.botBrowserProfile || client.chromeProfile || {};
    const sameCred = cp.credSavedAt && cp.credSavedAt === client.igCredential.savedAt;
    if (!force) {
      if (cp.loggedInAt && sameCred) return { started: false, reason: 'ya conectado' };
      if (cp.lastError && sameCred && Date.now() - Date.parse(cp.lastAttemptAt || 0) < 6 * 3600_000) return { started: false, reason: 'falló hace poco' };
    }
    let cred;
    try { cred = decryptCredential(client.igCredential); } catch (err) { return { started: false, reason: err.message }; }
    const job = { state: 'running', log: [], error: '' };
    chromeLoginJobs.set(clientId, job);
    const writeLog = m => {
      job.log.push(m);
      if (job.log.length > 30) job.log.shift();
      if (typeof onLog === 'function') onLog(m);
      console.log(`[PERFIL ${client.igHandle}] ${m}`);
    };
    const savedAt = client.igCredential.savedAt;
    job.promise = provisionChain.p = provisionChain.p.catch(() => {}).then(() => loginInstagramInBotBrowser(client, cred, writeLog))
      .then((result) => {
        job.state = 'done';
        const d = readAgencyDB();
        const c = d.clients.find(x => x.id === clientId);
        if (c) {
          // Conectada en TU Chrome (Más → Cambiar de cuenta). Ya no se crea ni se usa un perfil de navegador bot.
          const nowIso = new Date().toISOString();
          c.chromeProfile = { ...(c.chromeProfile || {}), personal: true, loggedInAt: nowIso, credSavedAt: savedAt };
          c.botBrowserProfile = { ...(c.botBrowserProfile || {}), loggedInAt: nowIso, credSavedAt: savedAt, lastError: '', lastAttemptAt: nowIso, viaPersonalChrome: true };
          c.igConnected = true;
          if (result?.loggedInAs) c.loggedInAs = result.loggedInAs;
          if (!c.igPublishMode || c.igPublishMode === 'browser') { c.igPublishMode = 'chrome'; c.igPublishModeUpdatedAt = new Date().toISOString(); }
          if (c.status === 'pending_setup') c.status = 'active';
          saveAgencyDB(d);
        }
      }).catch(err => {
        job.state = 'error'; job.error = err.message; writeLog('❌ ' + err.message);
        const d = readAgencyDB();
        const c = d.clients.find(x => x.id === clientId);
        if (c) { c.botBrowserProfile = { ...(c.botBrowserProfile || {}), lastError: err.message, lastAttemptAt: new Date().toISOString(), credSavedAt: savedAt }; saveAgencyDB(d); }
      });
    return { started: true, job };
  }

  // El panel de admin pasa acá la clave cifrada que cargó el cliente en la nube → se crea el perfil solo.
  app.post('/api/agency/admin/clients/:id/ig-credential-sync', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const enc = req.body?.enc;
    if (!enc?.data) return res.json({ success: true, state: 'sin clave' });
    const credChanged = client.igCredential?.savedAt !== enc.savedAt || client.igCredential?.data !== enc.data;
    if (credChanged) {
      client.igCredential = enc;
      saveAgencyDB(db);
    }
    const providedOauthUrl = isValidInstagramOAuthUrl(req.body?.oauthUrl) ? String(req.body.oauthUrl).trim() : '';
    if (!client.metaInstagram?.accessToken && normalizeCleanIgHandle(client.igHandle || '')) {
      runAutoMetaOnboarding(client.id, { oauthUrl: providedOauthUrl, force: credChanged }).catch(e => console.warn('[META-ONBOARD]', e.message));
      return res.json({ success: true, state: 'onboarding_running' });
    }
    if (isIgBrowserBotsSuspended()) {
      return res.json({ success: true, state: 'suspendido' });
    }
    const r = startProvision(client.id);
    res.json({ success: true, state: r.started ? 'running' : r.reason });
  });

  app.post('/api/agency/admin/clients/:id/chrome-profile/login', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (req.body?.enc?.data) { client.igCredential = req.body.enc; saveAgencyDB(db); }
    if (!client.igCredential?.data) return res.status(400).json({ success: false, error: 'El cliente todavía no cargó su clave de Instagram.' });
    const r = startProvision(client.id, { force: true });
    res.json({ success: true, state: r.started || r.reason === 'en curso' ? 'running' : r.reason });
  });

  app.get('/api/agency/admin/clients/:id/chrome-profile/login', (req, res) => {
    const job = chromeLoginJobs.get(req.params.id);
    res.json({ success: true, ...(job || { state: 'idle', log: [] }) });
  });

  // ── ESTADÍSTICAS DIARIAS (BOT SCRAPER + CRM) ────────────────────────────
  app.post('/api/agency/admin/clients/:id/stats/collect', async (req, res) => {
    try {
      const result = await collectRobustClientInstagramStats(req.params.id, { preferComposio: false });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(err.message === 'Cliente no encontrado' ? 404 : 500).json({ success: false, error: err.message });
    }
  });

  // Permite que el cliente actualice sus métricas desde su propio panel vía Bot Scraper + CRM
  app.post('/api/agency/client/stats/refresh', authenticateClient, async (req, res) => {
    try {
      const result = await collectRobustClientInstagramStats(req.client.id, { preferComposio: false });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ── GESTIÓN DE REDES, FACTURACIÓN Y ALTA DE CLIENTES ───────────────────
  // Eliminar un cliente/cuenta. Queda anotado en deletedClientIds para que la sincronización
  // con la nube no lo vuelva a traer. Los archivos (perfil de navegador, subidas) no se borran.
  app.delete('/api/agency/admin/clients/:id', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    for (const [key, proc] of activeProcesses) {
      if (key.startsWith(`${client.id}:`) && proc?.pid && proc.status === 'running') {
        try { process.kill(proc.pid, 'SIGTERM'); } catch {}
      }
    }
    activeBrowsers.delete(client.id);
    db.clients = db.clients.filter(c => c.id !== client.id);
    db.deletedClientIds = [...new Set([...(db.deletedClientIds || []), client.id])];
    if (db.settings?.agencyAccountClientId === client.id) db.settings.agencyAccountClientId = '';
    saveAgencyDB(db);
    res.json({ success: true, deletedId: client.id, message: `Cuenta @${client.igHandle || client.businessName} eliminada.` });
  });

  app.post('/api/agency/admin/clients', (req, res) => {
    try {
      const payload = req.body || {};
      if (!payload.businessName || !payload.email || String(payload.password || '').length < 12) {
        return res.status(400).json({ success: false, error: 'businessName, email y una contraseña de al menos 12 caracteres son requeridos.' });
      }
      const created = createClientFromQuote({ ...payload, acceptImmediately: true });
      if (created?.client?.id && normalizeCleanIgHandle(created.client.igHandle || '')) {
        setImmediate(() => {
          runAutoMetaOnboarding(created.client.id).catch(e => console.warn('[META-ONBOARD]', e.message));
        });
      }
      res.json({ success: true, ...created });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/agency/admin/clients/:id/social-accounts', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { socialAccounts, igHandle, storyAutoOverlays } = req.body || {};
    const prevHandle = String(client.igHandle || '').replace(/^@+/, '').trim();
    if (igHandle !== undefined) client.igHandle = String(igHandle).replace(/^@+/, '').trim();
    if (typeof storyAutoOverlays === 'boolean') client.storyAutoOverlays = storyAutoOverlays;
    if (socialAccounts && typeof socialAccounts === 'object') {
      client.socialAccounts = { ...(client.socialAccounts || {}), ...socialAccounts };
      if (igHandle === undefined && socialAccounts.instagram?.handle !== undefined) {
        client.igHandle = String(socialAccounts.instagram.handle).replace(/^@+/, '').trim();
      }
      if (client.socialAccounts.instagram && typeof client.socialAccounts.instagram === 'object') {
        client.socialAccounts.instagram = { ...client.socialAccounts.instagram, handle: client.igHandle || '' };
      }
    }
    const nextHandle = String(client.igHandle || '').replace(/^@+/, '').trim();
    const handleChanged = Boolean(nextHandle && nextHandle.toLowerCase() !== prevHandle.toLowerCase());
    if (handleChanged) {
      client.sessionFile = `instagram_auth_${nextHandle}.json`;
      const testerHandle = String(client.metaTester?.handle || '').replace(/^@+/, '').trim().toLowerCase();
      if (client.metaTester && (!testerHandle || testerHandle !== nextHandle.toLowerCase())) {
        delete client.metaTester;
      }
      const metaUser = String(client.metaInstagram?.username || client.metaInstagramUsername || '').replace(/^@+/, '').trim().toLowerCase();
      if ((client.metaInstagram || client.metaInstagramConnected) && metaUser && metaUser !== nextHandle.toLowerCase()) {
        delete client.metaInstagram;
        delete client.metaInstagramUsername;
        delete client.metaInstagramId;
        delete client.metaInstagramExpiresAt;
        client.metaInstagramConnected = false;
        client.metaInstagramDisconnectedAt = new Date().toISOString();
      }
    }
    client.socialAccountsUpdatedAt = new Date().toISOString();
    saveAgencyDB(db);
    if (handleChanged) {
      setImmediate(() => {
        runAutoMetaOnboarding(client.id).catch(e => console.warn('[META-ONBOARD]', e.message));
      });
    }
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/profile', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const { accountType, category, niche, brandTone, targetAudience, aiContentBrief, requireApproval } = req.body || {};
    if (accountType === 'personal' || accountType === 'business') client.accountType = accountType;
    if (category !== undefined) client.category = String(category).trim().slice(0, 80);
    if (niche !== undefined) client.niche = String(niche).trim().slice(0, 120);
    if (brandTone !== undefined) client.brandTone = String(brandTone).trim().slice(0, 240);
    if (targetAudience !== undefined) client.targetAudience = String(targetAudience).trim().slice(0, 240);
    if (aiContentBrief !== undefined) client.aiContentBrief = String(aiContentBrief).trim().slice(0, 1000);
    if (requireApproval !== undefined) client.requireApproval = Boolean(requireApproval);
    client.profileUpdatedAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/billing', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { startDate, dueDate, amountDueUSD, paymentStatus, paymentMethod, contractedSummary } = req.body || {};
    client.billing = client.billing || {};
    if (startDate !== undefined) client.billing.startDate = startDate;
    if (dueDate !== undefined) {
      client.billing.dueDate = dueDate;
      client.billing.nextBillingDate = dueDate;
    }
    if (amountDueUSD !== undefined) client.billing.amountDueUSD = Number(amountDueUSD);
    if (paymentStatus !== undefined) {
      client.billing.paymentStatus = paymentStatus;
      if (paymentStatus === 'paid') client.billing.lastPaymentAt = new Date().toISOString();
    }
    if (paymentMethod !== undefined) client.billing.paymentMethod = paymentMethod;
    if (contractedSummary !== undefined) client.billing.contractedSummary = contractedSummary;

    saveAgencyDB(db);
    res.json({ success: true, billing: client.billing });
  });

  app.get('/api/agency/admin/clients/:id/brand-kit', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, brandKit: client.brandKit && typeof client.brandKit === 'object' ? client.brandKit : {} });
  });

  app.put('/api/agency/admin/clients/:id/brand-kit', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const raw = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const clean = {};
    for (const [k, v] of Object.entries(raw)) {
      if (k === '_logo' || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (typeof v === 'string') clean[k] = v.slice(0, 2000);
      else if (typeof v === 'number' || typeof v === 'boolean' || v === null) clean[k] = v;
    }
    clean.updatedAt = new Date().toISOString();
    client.brandKit = { ...(client.brandKit && typeof client.brandKit === 'object' ? client.brandKit : {}), ...clean };
    saveAgencyDB(db);
    res.json({ success: true, brandKit: client.brandKit });
  });

  const commentRoundsPreparing = new Set();
  app.post('/api/agency/admin/clients/:id/comments/round', async (req, res) => {
    const db = readAgencyDB();
    const baseDb = structuredClone(db); // al guardar se aplican solo los cambios de esta ronda (la IA tarda)
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const ep = computeClientEnabledPanels(client);
    const bots = computeClientBotConfig(client);
    if (!ep.comments && !bots.commentsRound) {
      return res.status(403).json({ success: false, error: 'La Ronda de Comentarios no está habilitada para este cliente.' });
    }
    if (!bots.commentsRound) {
      return res.status(403).json({ success: false, error: 'La Ronda de Comentarios está deshabilitada para esta cuenta.' });
    }
    if (isIgBrowserBotsSuspended('ig_browser_comments') && !isApiOnlyClient(client)) {
      return res.status(403).json({ success: false, error: 'La Ronda de Comentarios por navegador está suspendida en Control del Sistema.' });
    }
    // Una ronda por cuenta: dos a la vez publicaban dos veces la misma respuesta en cola.
    if (commentRoundsPreparing.has(client.id) || activeProcesses.get(`${client.id}:ig_comments`)?.status === 'running') {
      return res.status(409).json({ success: false, error: 'Ya hay una ronda de comentarios corriendo para esta cuenta. Esperá a que termine.' });
    }
    commentRoundsPreparing.add(client.id);
    try {

    const now = new Date().toISOString();
    const roundId = `crnd_${Date.now().toString(36)}`;
    client.comments = Array.isArray(client.comments) ? client.comments : [];

    // Generar borrador IA para comentarios pendientes sin sugerencia
    let draftedCount = 0;
    const recentReplies = client.comments
      .filter(c => c.reply || c.aiSuggestedReply)
      .map(c => c.reply || c.aiSuggestedReply)
      .slice(-10);

    for (const com of client.comments) {
      if ((com.status === 'pending' || !com.status) && !com.aiSuggestedReply && !com.reply) {
        try {
          const reply = await generateUniqueAiDmReply({
            client,
            incomingText: com.text,
            senderUsername: com.username,
            recentReplies
          });
          if (reply) {
            com.aiSuggestedReply = reply;
            recentReplies.push(reply);
            draftedCount++;
          }
        } catch {}
      }
    }

    // Se guarda ANTES de lanzar el bot (que lee la base al arrancar), y solo con los cambios de esta ronda.
    saveAgencyDbChanges(baseDb, db);

    const key = `${client.id}:ig_comments`;
    const commentsScript = path.join(__dirname, 'ig-comments-bot.mjs');
    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    let botPid = null;
    if (fs.existsSync(commentsScript) && client.igHandle && !isApiOnlyClient(client) && !isIgBrowserBotsSuspended('ig_browser_comments')) {
      const child = spawn(process.execPath, [
        commentsScript,
        `--account=${client.igHandle}`,
        `--client-id=${client.id}`,
        `--profile-dir=${cfg.profileDir}`,
        `--session-file=${cfg.sessionFile}`,
        ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
        ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
        `--round=${roundId}`,
        '--headless'
      ], {
        cwd: __dirname,
        env: { ...process.env, IG_ACCOUNT: client.igHandle }
      });
      botPid = child.pid;
      const procInfo = {
        pid: botPid,
        status: 'running',
        startedAt: now,
        logs: [`💭 Ronda Comentarios ${roundId} iniciada para @${client.igHandle} (${draftedCount} borradores IA)...`]
      };
      activeProcesses.set(key, procInfo);
      child.stdout.on('data', d => appendLog(key, d.toString().trim()));
      child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
      watchChild(child, {
        timeoutMs: DM_ROUND_TIMEOUT_MS,
        onTimeout: () => appendLog(key, `⏱️ La ronda de comentarios superó ${Math.round(DM_ROUND_TIMEOUT_MS / 60_000)} min y se cortó.`),
        onError: error => { procInfo.status = 'error'; appendLog(key, `No se pudo lanzar la ronda de comentarios: ${error.message}`); }
      });
      child.on('close', code => {
        procInfo.status = code === 0 ? 'completed' : 'error';
        appendLog(key, `Ronda Comentarios finalizada con código ${code}`);
      });
    }

    res.json({
      success: true,
      roundId,
      draftedCount,
      botPid,
      comments: client.comments,
      commentRounds: client.commentRounds || []
    });
    } catch (error) {
      console.error('[COMMENTS-ROUND] Error preparando la ronda:', error?.message || error);
      if (!res.headersSent) res.status(500).json({ success: false, error: `No se pudo preparar la ronda de comentarios: ${error?.message || error}` });
    } finally {
      commentRoundsPreparing.delete(client.id);
    }
  });

  app.post('/api/agency/admin/clients/:id/comments/reply', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const ep = computeClientEnabledPanels(client);
    if (!ep.comments) {
      return res.status(403).json({ success: false, error: 'El servicio de Comentarios no está habilitado para este cliente.' });
    }

    const { commentId, reply, status } = req.body || {};
    const com = (client.comments || []).find(c => c.id === commentId);
    if (!com) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });

    const nowIso = new Date().toISOString();
    com.reply = String(reply ?? com.reply ?? '').slice(0, 1000);
    com.status = status || 'replied';
    com.repliedAt = nowIso;
    com.repliedBy = 'admin';
    com.history = Array.isArray(com.history) ? com.history : [];
    com.history.push({ action: com.status, text: com.reply, by: 'admin', at: nowIso });
    if (com.status === 'replied') {
      client.metrics = client.metrics || {};
      client.metrics.commentsReplied = (client.metrics.commentsReplied || 0) + 1;
    }
    saveAgencyDB(db);
    res.json({ success: true, comment: com, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/comments/:commentId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const com = (client.comments || []).find(c => c.id === req.params.commentId);
    if (!com) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });

    const nowIso = new Date().toISOString();
    if (req.body.aiSuggestedReply !== undefined) com.aiSuggestedReply = String(req.body.aiSuggestedReply).slice(0, 1000);
    if (req.body.reply !== undefined) {
      com.reply = String(req.body.reply).slice(0, 1000);
      com.repliedAt = nowIso;
    }
    if (req.body.status) com.status = String(req.body.status);
    com.history = Array.isArray(com.history) ? com.history : [];
    com.history.push({ action: com.status || 'updated', text: com.reply || com.aiSuggestedReply || '', by: 'admin', at: nowIso });
    saveAgencyDB(db);
    res.json({ success: true, comment: com, client: sanitizeClientForPublic(client) });
  });

  app.delete('/api/agency/admin/clients/:id/comments/:commentId', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const before = (client.comments || []).length;
    client.comments = (client.comments || []).filter(c => c.id !== req.params.commentId);
    if (client.comments.length === before) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });
    saveAgencyDB(db);
    res.json({ success: true, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/client/comments/:commentId/queue-reply', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const ep = computeClientEnabledPanels(client);
    if (!ep.comments) return res.status(403).json({ success: false, error: 'Servicio de Comentarios no habilitado.' });

    const com = (client.comments || []).find(c => c.id === req.params.commentId);
    if (!com) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });

    const text = String(req.body?.replyText || com.aiSuggestedReply || com.reply || '').trim().slice(0, 1000);
    if (!text) return res.status(400).json({ success: false, error: 'Escribí una respuesta antes de enviar.' });
    const nowIso = new Date().toISOString();
    com.aiSuggestedReply = text;
    com.reply = text;
    com.status = 'queued_reply';
    com.queuedByClientAt = nowIso;
    com.history = Array.isArray(com.history) ? com.history : [];
    com.history.push({ action: 'queued_reply', text, by: 'client', at: nowIso });
    saveAgencyDB(db);
    res.json({ success: true, comment: com, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/client/comments/:commentId/ignore', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = db.clients.find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });

    const ep = computeClientEnabledPanels(client);
    if (!ep.comments) return res.status(403).json({ success: false, error: 'Servicio de Comentarios no habilitado.' });

    const com = (client.comments || []).find(c => c.id === req.params.commentId);
    if (!com) return res.status(404).json({ success: false, error: 'Comentario no encontrado' });

    const nowIso = new Date().toISOString();
    com.status = 'ignored';
    com.history = Array.isArray(com.history) ? com.history : [];
    com.history.push({ action: 'ignored', text: '', by: 'client', at: nowIso });
    saveAgencyDB(db);
    res.json({ success: true, comment: com, client: sanitizeClientForPublic(client) });
  });

  // ── 4. ISOLATED & SYSTEM BROWSER PROFILE LAUNCHER & LOCAL BOTS ─────────
  app.get('/api/agency/admin/browser-profiles', (req, res) => {
    const db = readAgencyDB();
    const discovered = listAvailableBrowserProfiles();
    const assignedMap = {};
    for (const c of db.clients || []) {
      const cfg = resolveClientBrowserConfig(c);
      assignedMap[c.id] = {
        clientId: c.id,
        businessName: c.businessName,
        igHandle: c.igHandle,
        igConnected: Boolean(c.igConnected),
        loggedInAs: c.loggedInAs || null,
        profileDir: cfg.profileDir,
        profileName: cfg.profileName || 'Default',
        executablePath: cfg.executablePath || ''
      };
    }
    res.json({ success: true, profiles: discovered, clientAssignments: assignedMap });
  });

  app.put('/api/agency/admin/clients/:id/browser-profile', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { browserProfileDir, browserProfileName, browserExecutable, resetToIsolated } = req.body || {};
    if (resetToIsolated) {
      client.browserProfileDir = `.agent/browser-profiles/${client.id}`;
      client.browserProfileName = '';
      client.browserExecutable = '';
    } else {
      if (browserProfileDir !== undefined) client.browserProfileDir = String(browserProfileDir).trim();
      if (browserProfileName !== undefined) client.browserProfileName = String(browserProfileName).trim();
      if (browserExecutable !== undefined) client.browserExecutable = String(browserExecutable).trim();
    }
    saveAgencyDB(db);
    const resolved = resolveClientBrowserConfig(client);
    res.json({ success: true, client: sanitizeClientForPublic(client), resolved });
  });

  app.post('/api/agency/admin/clients/:id/browser-profile/verify', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (activeBrowsers.has(client.id)) {
      return res.status(409).json({ success: false, error: 'Cerrá primero la ventana abierta de 🌐 Perfil IG para verificar la sesión.' });
    }
    try {
      const result = await verifyInstagramSessionInProfile(client);
      const freshDb = readAgencyDB();
      const target = freshDb.clients.find(c => c.id === client.id);
      if (target) {
        target.igConnected = Boolean(result.loggedIn);
        if (result.loggedInAs) target.loggedInAs = result.loggedInAs;
        if (result.loggedIn && target.status === 'pending_setup') target.status = 'active';
        saveAgencyDB(freshDb);
      }
      res.json({ success: true, ...result, client: sanitizeClientForPublic(target) });
    } catch (err) {
      res.status(err.status === 400 ? 400 : 502).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/browser-profile/connect-bot', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (activeBrowsers.has(client.id)) {
      return res.status(409).json({ success: false, error: 'Ya hay una ventana de navegador abierta para este cliente.' });
    }

    const key = `${client.id}:connect_ig`;

    // El botón de conexión debe aprovechar la credencial cifrada ya cargada por
    // el cliente. El Bot Observador queda como fallback únicamente cuando no hay
    // credencial disponible (por ejemplo, primera configuración manual).
    if (client.igCredential?.data) {
      const procInfo = {
        pid: process.pid,
        status: 'running',
        startedAt: new Date().toISOString(),
        logs: [`🤖 Iniciando sesión automática de @${client.igHandle || client.businessName} con la clave cifrada guardada...`]
      };
      activeProcesses.set(key, procInfo);
      const appendProvisionLog = msg => appendLog(key, msg);
      const started = startProvision(client.id, { force: true, onLog: appendProvisionLog });
      if (!started.started) {
        procInfo.status = started.reason === 'en curso' ? 'running' : 'error';
        appendLog(key, `⚠️ No se pudo iniciar la conexión automática: ${started.reason}`);
        return res.json({ success: started.reason === 'en curso', started: started.reason === 'en curso', key, message: started.reason });
      }
      res.json({ success: true, started: true, key, message: 'El bot está iniciando sesión con la clave guardada.' });
      started.job.promise.then(async () => {
        if (started.job.state !== 'done') {
          procInfo.status = 'error';
          procInfo.endedAt = new Date().toISOString();
          appendLog(key, `❌ La conexión automática no terminó correctamente: ${started.job.error || 'error desconocido'}`);
          return;
        }
        procInfo.status = 'done';
        procInfo.endedAt = new Date().toISOString();
        appendLog(key, '✅ Sesión de Instagram conectada automáticamente.');
        try {
          const result = await collectRobustClientInstagramStats(client.id, { preferComposio: false });
          appendLog(key, `✅ Estadísticas guardadas: ${result.entry?.followers ?? '?'} seguidores.`);
        } catch (err) {
          appendLog(key, `⚠️ Sesión conectada, pero no se pudieron recolectar estadísticas: ${err.message}`);
        }
      }).catch(() => {});
      return;
    }

    activeBrowsers.set(client.id, { status: 'connecting', startedAt: new Date().toISOString() });
    activeProcesses.set(key, {
      pid: process.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🧑‍💻 Conectando @${client.igHandle || client.businessName} en tu Chrome (sin clave guardada: iniciá sesión a mano en la pestaña de Instagram)...`]
    });

    res.json({ success: true, started: true, key, message: 'Abrí Instagram en tu Chrome: iniciá sesión con la cuenta del cliente (Más → Cambiar de cuenta → Iniciar sesión en una cuenta).' });

    (async () => {
      let shouldAutoScrape = false;
      try {
        const result = await connectInstagramWithObserverBot(client, {
          onLog: (msg) => appendLog(key, msg)
        });
        const freshDb = readAgencyDB();
        const target = freshDb.clients.find(c => c.id === client.id);
        if (target) {
          target.igConnected = Boolean(result.loggedIn);
          if (result.loggedInAs) target.loggedInAs = result.loggedInAs;
          target.igSessionMatches = Boolean(result.matchesExpected);
          if (result.profileDir) target.browserProfileDir = result.profileDir;
          if (result.profileName) target.browserProfileName = result.profileName;
          target.igSessionVerifiedAt = new Date().toISOString();
          if (result.loggedIn && target.status === 'pending_setup') target.status = 'active';
          saveAgencyDB(freshDb);
          shouldAutoScrape = Boolean(result.loggedIn && target.igHandle);
        }
        activeBrowsers.delete(client.id);

        if (shouldAutoScrape && !isIgBrowserBotsSuspended()) {
          try {
            appendLog(key, `🔍 Recolectando automáticamente perfil, bio original y stats de @${client.igHandle}...`);
            const cfg = resolveClientBrowserConfig(target);
            const snapshot = await scrapeInstagramAccount({
              handle: target.igHandle,
              ...cfg,
              useMyChrome: target.igPublishMode === 'chrome' || Boolean(target.chromeProfile?.loggedInAt && !target.botBrowserProfile?.loggedInAt)
            });
            const db2 = readAgencyDB();
            const t2 = db2.clients.find(c => c.id === client.id);
            if (t2 && snapshot) {
              t2.instagramSnapshot = snapshot;
              if (snapshot.bio) {
                if (!t2.originalBio) t2.originalBio = snapshot.bio;
                t2.currentBio = snapshot.bio;
              }
              if (snapshot.profilePicUrl) t2.profilePicUrl = snapshot.profilePicUrl;
              t2.metrics = t2.metrics || {};
              if (Number.isFinite(snapshot.followers)) {
                if (!(t2.metrics.followersStart > 0)) t2.metrics.followersStart = snapshot.followers;
                t2.metrics.followers = snapshot.followers;
              }
              if (Number.isFinite(snapshot.postsTotal)) t2.metrics.igPostsTotal = snapshot.postsTotal;
              if (Array.isArray(snapshot.visiblePosts) && snapshot.visiblePosts.length) {
                t2.posts = Array.isArray(t2.posts) ? t2.posts : [];
                const deletedSet = new Set((t2.deletedPostIds || []).map(x => String(x || '').replace(/\/+$/, '')));
                for (const vp of snapshot.visiblePosts) {
                  if (!vp?.url || !vp?.mediaUrl) continue;
                  const cleanUrl = vp.url.replace(/\/+$/, '') + '/';
                  if (deletedSet.has(cleanUrl.replace(/\/+$/, '')) || deletedSet.has(cleanUrl)) continue;
                  const existing = t2.posts.find(p => (p.igPostUrl || '').replace(/\/+$/, '') + '/' === cleanUrl);
                  if (!existing) {
                    t2.posts.push({
                      id: `ig_${Buffer.from(cleanUrl).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(-10)}`,
                      type: vp.type || 'feed',
                      title: (vp.caption || 'Publicación IG').slice(0, 60),
                      caption: vp.caption || '',
                      mediaUrl: vp.mediaUrl,
                      igPostUrl: cleanUrl,
                      status: 'published',
                      publishedAt: snapshot.scrapedAt || new Date().toISOString(),
                      importedFromIg: true
                    });
                  }
                }
              }
              saveAgencyDB(db2);
              appendLog(key, `✅ Recolección automática lista: ${snapshot.followers ?? '?'} seg. · ${snapshot.postsTotal ?? '?'} posts${snapshot.bio ? ' · Bio original guardada' : ''}.`);
            }
          } catch (scrapeErr) {
            appendLog(key, `⚠️ Conexión OK, pero la recolección automática falló: ${scrapeErr.message}`);
          }
        }

        const proc = activeProcesses.get(key);
        if (proc) {
          proc.status = result.ok ? 'done' : 'error';
          proc.endedAt = new Date().toISOString();
          if (!result.ok && result.error) appendLog(key, `❌ ${result.error}`);
        }
      } catch (err) {
        appendLog(key, `❌ Error en Bot Observador: ${err.message}`);
        const proc = activeProcesses.get(key);
        if (proc) {
          proc.status = 'error';
          proc.endedAt = new Date().toISOString();
        }
      } finally {
        activeBrowsers.delete(client.id);
      }
    })();
  });

  app.put('/api/agency/admin/clients/:id/posts/:postId/ad-status', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const post = (client.posts || []).find(p => p.id === req.params.postId);
    if (!post) return res.status(404).json({ success: false, error: 'Publicación no encontrada' });

    post.isAdActive = Boolean(req.body?.isAdActive);
    if (req.body?.adNote !== undefined) post.adNote = String(req.body.adNote || '').slice(0, 200);
    post.adUpdatedAt = new Date().toISOString();
    saveAgencyDB(db);
    res.json({ success: true, post, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/browser-profile/launch', async (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    // platform: 'instagram' (por defecto) | 'tiktok' — misma ventana/perfil, distinta red y archivo de sesión
    const platform = req.body?.platform === 'tiktok' ? 'tiktok' : 'instagram';
    const isTikTok = platform === 'tiktok';
    const cfg = resolveClientBrowserConfig(client);
    const profileDir = cfg.profileDir;
    if (!fs.existsSync(profileDir)) fs.mkdirSync(profileDir, { recursive: true });
    const sessionOut = isTikTok ? tiktokSessionFileFor(client) : cfg.sessionFile;
    const startUrl = isTikTok ? 'https://www.tiktok.com/login' : 'https://www.instagram.com/';

    // Instagram abre el perfil real de Google Chrome dedicado al cliente (KS-<usuario>, sin navegador bot).
    if (!isTikTok) {
      if (!client.igHandle) return res.status(400).json({ success: false, error: 'El cliente no tiene @usuario de Instagram.' });
      try {
        const r = openClientChromeProfile(client, { force: true, manual: true });
        client.chromeProfile = { ...(client.chromeProfile || {}), name: r.profile, createdAt: client.chromeProfile?.createdAt || new Date().toISOString() };
        saveAgencyDB(db);
        return res.json({ success: true, profile: r.profile, message: `Abrí el perfil real de Google Chrome "${r.profile}" para @${String(client.igHandle).replace(/^@/, '')} (sin navegador bot).` });
      } catch (err) {
        return res.status(err.status || 500).json({ success: false, error: err.message });
      }
    }

    if (activeBrowsers.has(client.id)) {
      return res.json({ success: true, message: `El perfil de @${client.igHandle} ya está abierto en tu PC. Cerralo y volvé a intentar para abrir ${isTikTok ? 'TikTok' : 'Instagram'}.` });
    }

    activeBrowsers.set(client.id, { status: 'open', startedAt: new Date().toISOString() });

    const launchArgs = ['--disable-blink-features=AutomationControlled'];
    if (cfg.profileName) launchArgs.push(`--profile-directory=${cfg.profileName}`);
    const launchOpts = {
      headless: false,
      viewport: { width: 1280, height: 820 },
      args: launchArgs
    };
    if (cfg.executablePath && fs.existsSync(cfg.executablePath)) {
      launchOpts.executablePath = cfg.executablePath;
    }

    // Lanzar Playwright con perfil persistente (aislado o perfil asignado) en segundo plano
    const runnerScript = `
      import { chromium } from 'playwright';
      const context = await chromium.launchPersistentContext(${JSON.stringify(profileDir)}, ${JSON.stringify(launchOpts)});
      const page = context.pages()[0] || await context.newPage();
      await page.goto(${JSON.stringify(startUrl)}, { waitUntil: 'domcontentloaded' }).catch(() => {});
      context.on('close', async () => {
        try { await context.storageState({ path: ${JSON.stringify(sessionOut)} }); } catch {}
        process.exit(0);
      });
      setInterval(async () => {
        try { await context.storageState({ path: ${JSON.stringify(sessionOut)} }); } catch {}
      }, 10000);
    `;

    const child = spawn('node', ['--input-type=module', '-e', runnerScript], { cwd: __dirname });
    const key = `${client.id}:browser_profile`;
    activeProcesses.set(key, {
      pid: child.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🌐 Perfil abierto para @${client.igHandle}: ${profileDir}${cfg.profileName ? ` (${cfg.profileName})` : ''}`]
    });

    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', () => {
      activeBrowsers.delete(client.id);
      const proc = activeProcesses.get(key);
      if (proc) {
        proc.status = 'completed';
        appendLog(key, 'Perfil cerrado y sesión guardada.');
      }
      if (isTikTok) {
        markTikTokConnection(client.id, tiktokSessionFileHasLogin(sessionOut));
        return;
      }
      if (fs.existsSync(sessionOut)) {
        const freshDb = readAgencyDB();
        const c = freshDb.clients.find(x => x.id === client.id);
        if (c) {
          c.igConnected = true;
          c.status = 'active';
          saveAgencyDB(freshDb);
        }
      }
    });

    res.json({
      success: true,
      platform,
      message: `Perfil abierto para @${client.igHandle} (${cfg.profileName || path.basename(profileDir)}). Iniciá sesión en ${isTikTok ? 'TikTok' : 'Instagram'} y al cerrar la ventana se guardará automáticamente.`,
      profileDir,
      profileName: cfg.profileName || 'Default'
    });
  });

  // TikTok: estado de la sesión guardada (rápido, sin abrir navegador)
  app.get('/api/agency/admin/clients/:id/tiktok/status', (req, res) => {
    const client = readAgencyDB().clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const file = tiktokSessionFileFor(client);
    res.json({
      success: true,
      hasSavedSession: tiktokSessionFileHasLogin(file),
      connected: Boolean(client.socialAccounts?.tiktok?.connected),
      checkedAt: client.socialAccounts?.tiktok?.checkedAt || null,
      running: ['check', 'publish'].filter(m => activeProcesses.get(`${client.id}:tiktok_${m}`)?.status === 'running')
    });
  });

  // TikTok: verificar en vivo si el perfil tiene sesión iniciada (abre el navegador oculto)
  app.post('/api/agency/admin/clients/:id/tiktok/verify', (req, res) => {
    const client = readAgencyDB().clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (activeBrowsers.has(client.id)) {
      return res.status(409).json({ success: false, error: 'Cerrá primero la ventana abierta del perfil para verificar TikTok.' });
    }
    let answered = false;
    const started = spawnTikTokBot(client, {
      mode: 'check',
      onDone: code => {
        if (answered) return;
        answered = true;
        res.json({
          success: true,
          loggedIn: code === 0,
          message: code === 0 ? 'Sesión de TikTok activa y guardada.' : (code === 2 ? 'No hay sesión de TikTok. Usá "Iniciar sesión TikTok".' : 'No se pudo verificar TikTok (revisá los logs del bot).')
        });
      }
    });
    if (!started) {
      answered = true;
      res.status(409).json({ success: false, error: 'Ya hay un bot de TikTok corriendo para esta cuenta.' });
    }
  });

  // TikTok: publicar ya un reel (postId opcional; si no viene, el último reel con video)
  app.post('/api/agency/admin/clients/:id/tiktok/publish', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const reels = (client.posts || []).filter(p => p.type === 'reel' && p.mediaUrl && /\.(mp4|mov|webm|m4v)(\?|$)|\/video\/upload\//i.test(p.mediaUrl));
    const post = req.body?.postId ? reels.find(p => p.id === req.body.postId) : reels[0];
    if (!post) return res.status(404).json({ success: false, error: 'No hay ningún reel con video para publicar en TikTok.' });
    if (!computeClientBotConfig(client).tiktokPublisher && !req.body?.force) {
      return res.status(409).json({ success: false, error: 'La publicación en TikTok está deshabilitada para esta cuenta. Habilitala en "Bots de esta Cuenta".' });
    }
    if (!tiktokSessionFileHasLogin(tiktokSessionFileFor(client)) && !client.socialAccounts?.tiktok?.connected) {
      return res.status(409).json({ success: false, error: 'Primero iniciá sesión en TikTok para esta cuenta (Acciones → TikTok → Iniciar sesión).' });
    }
    const started = spawnTikTokPublisherForPost(client, post);
    if (!started) return res.status(409).json({ success: false, error: 'Ya hay un bot usando el perfil de esta cuenta. Esperá a que termine.' });
    saveAgencyDB(db);
    res.json({ success: true, message: `Publicando "${post.title}" en TikTok… seguí el progreso en el monitor de bots.`, postId: post.id, key: started.key });
  });

  // ── PROSPECCIÓN DE LA AGENCIA: buscar negocios que necesitan marketing y escribirles por DM ──
  // Se usa UNA cuenta de cliente designada como "cuenta de la agencia" (su perfil de navegador y sesión IG).
  const AGENCY_DM_TEMPLATES = [
    'Hola {nombre}! 👋 Estuve viendo {usuario} y me gustó mucho lo que hacen{rubro}. Soy de {agencia}: ayudamos a negocios a crecer en Instagram con reels y contenido constante. ¿Te puedo pasar 2 ideas gratis para tu perfil?',
    'Hola {nombre}! Te escribo de {agencia} ✨ Vi tu cuenta{rubro} y creo que con reels pensados para tu público podrían llegar a mucha más gente. ¿Querés que te mande una idea concreta sin compromiso?',
    '¡Hola {nombre}! 🙌 Encontré {usuario} buscando emprendimientos{rubro}. En {agencia} armamos el contenido y la estrategia para que vos te ocupes del negocio. ¿Te interesa que te cuente cómo trabajamos?',
    'Hola {nombre}, ¿cómo estás? Soy de {agencia}. Me encantó tu propuesta{rubro} 💛 ¿Te gustaría recibir un mini diagnóstico gratis de tu Instagram con 3 mejoras rápidas?'
  ];
  function buildAgencyDm(prospect, agencyName) {
    const first = String(prospect.fullName || '').trim().split(/\s+/)[0];
    const nombre = first && first.length <= 18 && !/\d/.test(first) ? first : '';
    const tpl = AGENCY_DM_TEMPLATES[Math.floor(Math.random() * AGENCY_DM_TEMPLATES.length)];
    return tpl
      .replace('{nombre}', nombre).replace('Hola !', 'Hola!').replace('¡Hola !', '¡Hola!').replace('Hola ,', 'Hola,')
      .replace('{usuario}', `@${prospect.username}`)
      .replace('{rubro}', prospect.category ? ` (${String(prospect.category).toLowerCase()})` : '')
      .replace(/\{agencia\}/g, agencyName);
  }
  function agencyAccountClient(db) {
    const id = db.settings?.agencyAccountClientId;
    return id ? (db.clients || []).find(c => c.id === id) : null;
  }
  const agencyDmState = { running: false, stopRequested: false };
  // DMs enviados hoy (día LOCAL, no UTC): primer mensaje + seguimientos cuentan para el tope diario
  const countSentToday = (prospects = []) => prospects.reduce((n, p) => n + (isSameLocalDay(p.contactedAt) ? 1 : 0) + (isSameLocalDay(p.followUpSentAt) ? 1 : 0), 0);
  const AP_HOT_SCORE = 70;

  app.get('/api/agency/admin/agency-prospects', (req, res) => {
    const db = readAgencyDB();
    // Carpetas viejas (antes de Brasil, del catálogo de servicios y de los mensajes variados): se completan y se guardan
    const agencyName = db.settings?.agencyName || 'Karen Studio';
    let migrated = false;
    for (const p of db.agencyProspects || []) {
      if (!p.country) { p.country = detectCountry(p); migrated = true; }
      if (!p.services) { p.services = recommendServices(p, p.flags || {}); migrated = true; }
      if (p.messageVersion !== MESSAGE_VERSION && !p.messageEdited && ['new', 'approved'].includes(p.status)) {
        p.services = recommendServices(p, p.flags || {});
        p.message = buildOutreachMessage(p, agencyName, { variant: p.messageVariant || 0 });
        p.messageVersion = MESSAGE_VERSION;
        migrated = true;
      }
    }
    if (migrated) saveAgencyDB(db);
    const prospects = db.agencyProspects || [];
    const auto = agencyProspectAutoSettings(db);
    res.json({
      success: true,
      agencyAccountClientId: db.settings?.agencyAccountClientId || '',
      dailyLimit: Number(db.settings?.agencyDmDailyLimit || 15),
      sentToday: countSentToday(prospects),
      followUpsDue: prospects.filter(p => isFollowUpDue(p)).length,
      hotNew: prospects.filter(p => p.status === 'new' && (p.score || 0) >= AP_HOT_SCORE).length,
      hotScore: AP_HOT_SCORE,
      hunting: activeProcesses.get('agency:prospect_hunt')?.status === 'running',
      dmRunning: agencyDmState.running,
      dmLog: (activeProcesses.get('agency:dm_round')?.logs || []).slice(-6),
      auto,
      plan: planForPanel(new Date(), auto.countries, db.settings?.agencyProspectNiches || []),
      runs: (db.agencyProspectRuns || []).slice(0, 14),
      prospects
    });
  });

  // ── Conectar la cuenta de la agencia en TU Chrome (Playwriter) con su clave cifrada ──
  // POST { enc? }: si viene una clave nueva (cifrada en el navegador con la llave pública de esta PC) se guarda y se usa.
  const agencyConnectJob = { state: 'idle', log: [], error: '' };
  app.post('/api/agency/admin/agency-account/connect', (req, res) => {
    const db = readAgencyDB();
    const acc = agencyAccountClient(db);
    if (!acc) return res.status(400).json({ success: false, error: 'Primero elegí la cuenta de la agencia.' });
    if (agencyConnectJob.state === 'running') return res.json({ success: true, state: 'running' });
    const enc = req.body?.enc;
    if (enc?.data) {
      acc.igCredential = { data: String(enc.data), keyId: String(enc.keyId || ''), savedAt: new Date().toISOString(), username: String(req.body?.username || acc.igHandle || '').replace(/^@/, '').slice(0, 60) };
      saveAgencyDB(db);
    }
    if (!acc.igCredential?.data) return res.status(400).json({ success: false, error: 'Cargá usuario y contraseña de la cuenta de la agencia.' });
    let cred;
    try { cred = decryptCredential(acc.igCredential); } catch (err) { return res.status(400).json({ success: false, error: err.message }); }
    Object.assign(agencyConnectJob, { state: 'running', log: [], error: '', startedAt: new Date().toISOString() });
    const log = m => { agencyConnectJob.log.push(m); if (agencyConnectJob.log.length > 30) agencyConnectJob.log.shift(); console.log(`[AGENCIA @${acc.igHandle}] ${m}`); };
    log(`🔑 Conectando @${acc.igHandle} en tu Chrome…`);
    loginClientInChrome(acc, cred, log)
      .then(() => {
        agencyConnectJob.state = 'done';
        const d = readAgencyDB();
        const c = (d.clients || []).find(x => x.id === acc.id);
        if (c) { c.chromeProfile = { ...(c.chromeProfile || {}), loggedInAt: new Date().toISOString(), lastError: '' }; saveAgencyDB(d); }
      })
      .catch(err => { agencyConnectJob.state = 'error'; agencyConnectJob.error = err.message; log('❌ ' + err.message); });
    res.json({ success: true, state: 'running' });
  });
  app.get('/api/agency/admin/agency-account/connect', (req, res) => {
    const acc = agencyAccountClient(readAgencyDB());
    res.json({ success: true, ...agencyConnectJob, handle: acc?.igHandle || '', hasCredential: Boolean(acc?.igCredential?.data), loggedInAt: acc?.chromeProfile?.loggedInAt || '' });
  });

  // ── API oficial de Meta (Facebook Login · Business Discovery): leer prospectos sin abrir el navegador ──
  function metaDiscoveryRedirectUri(req) {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
    return String(process.env.META_DISCOVERY_REDIRECT_URI || `${proto}://${req.get('host')}/api/agency/meta-discovery/callback`).trim();
  }
  function metaDiscoveryPublic(db, req) {
    const c = db.settings?.metaDiscovery || {};
    return {
      connected: Boolean(discoveryConfig(db)), igUsername: c.igUsername || '', igBusinessId: c.igBusinessId || '', pageName: c.pageName || '',
      expiresAt: c.expiresAt || '', expired: Boolean(c.token && c.expiresAt && Date.parse(c.expiresAt) < Date.now()),
      appId: c.appId || '', hasAppSecret: Boolean(c.appSecret), accounts: c.accounts || [], note: c.note || '',
      redirectUri: req ? metaDiscoveryRedirectUri(req) : ''
    };
  }
  /** Guarda el token (lo alarga a 60 días si hay App Secret) y elige la cuenta de Instagram profesional. */
  async function saveMetaDiscoveryToken(token, { igBusinessId = '' } = {}) {
    const db = readAgencyDB();
    const cur = db.settings?.metaDiscovery || {};
    let finalToken = String(token).trim();
    let expiresAt = '';
    let note = '';
    if (cur.appId && cur.appSecret) {
      try { const ll = await exchangeLongLivedUserToken({ appId: cur.appId, appSecret: cur.appSecret, token: finalToken }); finalToken = ll.token; expiresAt = ll.expiresAt; }
      catch (err) { note = `No se pudo alargar el token (${err.message}): dura 1-2 horas.`; expiresAt = new Date(Date.now() + 3600_000).toISOString(); }
    } else {
      note = 'Sin App Secret el token dura 1-2 horas. Cargá App ID y App Secret para que dure 60 días.';
      expiresAt = new Date(Date.now() + 3600_000).toISOString();
    }
    const accounts = await listInstagramBusinessAccounts(finalToken);
    if (!accounts.length) throw new Error('Ese usuario de Facebook no tiene páginas con una cuenta de Instagram profesional vinculada (o faltan los permisos pages_show_list e instagram_basic).');
    const agencyHandle = String(agencyAccountClient(db)?.igHandle || '').replace(/^@/, '').toLowerCase();
    const pick = accounts.find(a => a.igBusinessId === igBusinessId) || accounts.find(a => a.igUsername.toLowerCase() === agencyHandle) || accounts[0];
    const fresh = readAgencyDB();
    fresh.settings = { ...(fresh.settings || {}), metaDiscovery: { ...(fresh.settings?.metaDiscovery || {}), token: finalToken, expiresAt, igBusinessId: pick.igBusinessId, igUsername: pick.igUsername, pageName: pick.pageName, accounts, note, connectedAt: new Date().toISOString() } };
    saveAgencyDB(fresh);
    return fresh;
  }
  app.get('/api/agency/admin/meta-discovery', (req, res) => res.json({ success: true, ...metaDiscoveryPublic(readAgencyDB(), req) }));
  app.put('/api/agency/admin/meta-discovery', async (req, res) => {
    try {
      const b = req.body || {};
      const db = readAgencyDB();
      const cur = db.settings?.metaDiscovery || {};
      const next = { ...cur };
      if (b.appId !== undefined) next.appId = String(b.appId).replace(/\D/g, '').slice(0, 30);
      if (b.appSecret) next.appSecret = String(b.appSecret).trim().slice(0, 80);
      if (b.igBusinessId && (cur.accounts || []).some(a => a.igBusinessId === b.igBusinessId)) {
        const a = cur.accounts.find(x => x.igBusinessId === b.igBusinessId);
        Object.assign(next, { igBusinessId: a.igBusinessId, igUsername: a.igUsername, pageName: a.pageName });
      }
      db.settings = { ...(db.settings || {}), metaDiscovery: next };
      saveAgencyDB(db);
      const saved = b.token ? await saveMetaDiscoveryToken(b.token, { igBusinessId: b.igBusinessId }) : db;
      res.json({ success: true, ...metaDiscoveryPublic(saved, req) });
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });
  app.delete('/api/agency/admin/meta-discovery', (req, res) => {
    const db = readAgencyDB();
    const { appId, appSecret } = db.settings?.metaDiscovery || {};
    db.settings = { ...(db.settings || {}), metaDiscovery: { appId, appSecret } };
    saveAgencyDB(db);
    res.json({ success: true, ...metaDiscoveryPublic(db, req) });
  });
  app.post('/api/agency/admin/meta-discovery/test', async (req, res) => {
    const cfg = discoveryConfig(readAgencyDB());
    if (!cfg) return res.status(400).json({ success: false, error: 'La API de Meta no está conectada (o el token venció).' });
    const username = String(req.body?.username || '').replace(/^@/, '').trim().toLowerCase();
    if (!/^[a-z0-9._]{1,30}$/.test(username)) return res.status(400).json({ success: false, error: 'Usuario inválido.' });
    try {
      const r = await discoverProfile({ igBusinessId: cfg.igBusinessId, token: cfg.token, username });
      res.json({ success: true, ...r });
    } catch (err) { res.status(400).json({ success: false, error: err.message }); }
  });
  app.get('/api/agency/admin/meta-discovery/oauth-url', (req, res) => {
    const c = readAgencyDB().settings?.metaDiscovery || {};
    if (!c.appId || !c.appSecret) return res.status(400).json({ success: false, error: 'Primero cargá App ID y App Secret de tu app de Meta.' });
    const state = signMetaOAuthState({ clientId: 'meta-discovery', exp: Date.now() + 15 * 60_000, returnUrl: String(req.query.returnUrl || '') });
    res.json({ success: true, url: facebookOAuthUrl({ appId: c.appId, redirectUri: metaDiscoveryRedirectUri(req), state }), redirectUri: metaDiscoveryRedirectUri(req) });
  });
  app.get('/api/agency/meta-discovery/callback', async (req, res) => {
    const page = (msg, ok) => res.status(ok ? 200 : 400).send(`<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;background:#0b1228;color:#eef0f8;display:grid;place-items:center;min-height:100vh;text-align:center"><div><h2>${ok ? '✅' : '⚠️'} ${msg}</h2><p>Podés cerrar esta pestaña y volver al panel.</p></div></body>`);
    try {
      const { code, state, error, error_description } = req.query;
      if (error) return page(`Meta no autorizó: ${String(error_description || error).replace(/[<>]/g, '')}`, false);
      const st = verifyMetaOAuthState(state);
      if (!st || st.clientId !== 'meta-discovery' || !code) return page('El enlace venció o es inválido. Volvé a tocar "Conectar con Facebook".', false);
      const c = readAgencyDB().settings?.metaDiscovery || {};
      const tok = await exchangeOAuthCode({ appId: c.appId, appSecret: c.appSecret, redirectUri: metaDiscoveryRedirectUri(req), code: String(code) });
      const saved = await saveMetaDiscoveryToken(tok.token);
      const info = metaDiscoveryPublic(saved);
      return page(`API de Meta conectada con @${info.igUsername}. Los prospectos ya se leen sin abrir el navegador.`, true);
    } catch (err) { return page(`No se pudo conectar: ${String(err.message).replace(/[<>]/g, '')}`, false); }
  });

  // Búsqueda automática diaria: { enabled, hour (0-23), max }
  app.put('/api/agency/admin/agency-prospects-auto', (req, res) => {
    const db = readAgencyDB();
    const cur = agencyProspectAutoSettings(db);
    const b = req.body || {};
    db.settings = { ...(db.settings || {}), agencyProspectAuto: {
      ...cur,
      ...(b.enabled !== undefined ? { enabled: Boolean(b.enabled) } : {}),
      ...(b.hour !== undefined ? { hour: Math.max(0, Math.min(23, Number(b.hour) || 0)) } : {}),
      ...(b.max !== undefined ? { max: Math.max(5, Math.min(60, Number(b.max) || 25)) } : {}),
      ...(Array.isArray(b.countries) ? { countries: b.countries.filter(c => ['AR', 'BR'].includes(c)).length ? b.countries.filter(c => ['AR', 'BR'].includes(c)) : ['AR', 'BR'] } : {})
    } };
    saveAgencyDB(db);
    res.json({ success: true, auto: agencyProspectAutoSettings(db) });
  });

  // Rubros agregados a mano: { label, keywords, hashtagsAR, hashtagsBR } → entran en la rotación diaria
  app.post('/api/agency/admin/agency-prospects-niches', (req, res) => {
    const db = readAgencyDB();
    const cur = Array.isArray(db.settings?.agencyProspectNiches) ? db.settings.agencyProspectNiches : [];
    let niche;
    try { niche = normalizeCustomNiche({ ...(req.body || {}), id: '' }); } catch (e) { return res.status(400).json({ success: false, error: e.message }); }
    if (nicheList(cur).some(n => n.id === niche.id || n.label.toLowerCase() === niche.label.toLowerCase())) return res.status(409).json({ success: false, error: 'Ese rubro ya está en la lista.' });
    if (cur.length >= 30) return res.status(400).json({ success: false, error: 'Máximo 30 rubros agregados a mano.' });
    db.settings = { ...(db.settings || {}), agencyProspectNiches: [...cur, niche] };
    saveAgencyDB(db);
    res.json({ success: true, niche });
  });

  app.delete('/api/agency/admin/agency-prospects-niches/:id', (req, res) => {
    const db = readAgencyDB();
    const cur = Array.isArray(db.settings?.agencyProspectNiches) ? db.settings.agencyProspectNiches : [];
    const next = cur.filter(n => n.id !== req.params.id);
    if (next.length === cur.length) return res.status(404).json({ success: false, error: 'Rubro no encontrado (los rubros fijos no se borran).' });
    db.settings = { ...(db.settings || {}), agencyProspectNiches: next };
    saveAgencyDB(db);
    res.json({ success: true });
  });

  // Captura de un prospecto (Instagram o web) como data URL, para verla en su carpeta del panel
  app.get('/api/agency/admin/agency-prospects-shot/:file', (req, res) => {
    const file = String(req.params.file || '');
    if (!SHOT_FILE_RE.test(file)) return res.status(400).json({ success: false, error: 'Captura inválida' });
    const full = path.join(PROSPECT_SHOTS_DIR, file);
    if (!fs.existsSync(full)) return res.status(404).json({ success: false, error: 'La captura ya no está en esta PC' });
    res.json({ success: true, dataUrl: `data:image/jpeg;base64,${fs.readFileSync(full).toString('base64')}` });
  });

  app.put('/api/agency/admin/agency-account', (req, res) => {
    const db = readAgencyDB();
    const clientId = String(req.body?.clientId || '');
    if (clientId && !(db.clients || []).some(c => c.id === clientId)) return res.status(404).json({ success: false, error: 'Cuenta no encontrada' });
    db.settings = { ...(db.settings || {}), agencyAccountClientId: clientId };
    if (req.body?.dailyLimit !== undefined) db.settings.agencyDmDailyLimit = Math.max(1, Math.min(40, Number(req.body.dailyLimit) || 15));
    if (req.body?.agencyName !== undefined) db.settings.agencyName = String(req.body.agencyName || '').slice(0, 60);
    saveAgencyDB(db);
    res.json({ success: true, agencyAccountClientId: clientId });
  });

  function agencyProspectAutoSettings(db) {
    const a = db.settings?.agencyProspectAuto || {};
    const countries = Array.isArray(a.countries) && a.countries.length ? a.countries : ['AR', 'BR'];
    return { enabled: a.enabled !== false, hour: Number.isFinite(Number(a.hour)) ? Number(a.hour) : 10, max: Number(a.max) || 25, countries, lastRunDate: a.lastRunDate || '', lastSkip: a.lastSkip || '' };
  }

  /** Lanza el buscador con la cuenta de la agencia. Sin hashtags usa el nicho del día del plan de búsqueda. */
  function startAgencyProspectHunt({ hashtags = '', max = 25, minScore = 45, origin = 'manual', nicheId = '' } = {}) {
    const db = readAgencyDB();
    const acc = agencyAccountClient(db);
    if (!acc) return { ok: false, code: 400, error: 'Primero elegí la cuenta de la agencia.' };
    const key = 'agency:prospect_hunt';
    if (activeProcesses.get(key)?.status === 'running') return { ok: false, code: 409, error: 'Ya hay una búsqueda en curso.' };
    if (activeBrowsers.has(acc.id)) return { ok: false, code: 409, error: 'El perfil de la cuenta de la agencia está abierto. Cerralo primero.' };
    const cfg = resolveClientBrowserConfig(acc);
    const known = [...(db.agencyProspects || []).map(p => p.username), ...(db.clients || []).map(c => c.igHandle)].filter(Boolean);
    const plan = todaysSearch(new Date(), agencyProspectAutoSettings(db).countries, db.settings?.agencyProspectNiches || [], String(nicheId || '').slice(0, 80));
    if (!plan.hashtags.length && !String(hashtags || '').trim()) return { ok: false, code: 400, error: 'Ese rubro no tiene hashtags para los países elegidos.' };
    const customTags = String(hashtags || '').slice(0, 300).trim();
    const tags = customTags || plan.hashtags.join(',');
    const agencyName = db.settings?.agencyName || 'Karen Studio';
    const run = { id: `run_${Date.now()}`, date: new Date().toISOString(), origin, niche: customTags ? 'Hashtags elegidos a mano' : plan.nicheLabel, hashtags: tags, found: 0, status: 'running' };
    db.agencyProspectRuns = [run, ...(db.agencyProspectRuns || [])].slice(0, 60);
    saveAgencyDB(db);
    const args = [
      path.join(__dirname, 'agency-prospect-hunter.mjs'),
      `--profile-dir=${cfg.profileDir}`, `--session-file=${cfg.sessionFile}`,
      ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
      ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : []),
      `--hashtags=${tags}`, `--max=${Number(max) || 25}`, `--min-score=${Number(minScore ?? 45)}`,
      `--exclude=${known.join(',')}`
    ];
    activeBrowsers.set(acc.id, { status: 'prospect_hunt', startedAt: new Date().toISOString() });
    const child = spawn(process.execPath, args, { cwd: __dirname, env: process.env });
    const procInfo = { pid: child.pid, status: 'running', startedAt: new Date().toISOString(), logs: [`🎯 Buscando prospectos (${origin === 'auto' ? 'automático diario' : 'manual'}): #${tags.split(',').join(' #')}`] };
    activeProcesses.set(key, procInfo);
    let buffer = '';
    let found = 0;
    const saveRun = (patch) => {
      const fresh = readAgencyDB();
      const r = (fresh.agencyProspectRuns || []).find(x => x.id === run.id);
      if (r) { Object.assign(r, patch); saveAgencyDB(fresh); }
    };
    // Si la búsqueda se cuelga, la cuenta quedaba ocupada (activeBrowsers) hasta reiniciar el puente.
    watchChild(child, {
      timeoutMs: BOT_PROCESS_TIMEOUT_MS,
      onTimeout: () => appendLog(key, `⏱️ La búsqueda pasó ${BOT_PROCESS_TIMEOUT_MS / 60_000} min: la corto.`),
      onError: (err) => {
        appendLog(key, `ERR: no pude lanzar la búsqueda: ${err.message}`);
        activeBrowsers.delete(acc.id);
        procInfo.status = 'error';
        saveRun({ status: 'error', found, error: String(err.message).slice(0, 200) });
      }
    });
    child.stdout.on('data', d => {
      buffer += d.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('PROSPECT:')) { if (line.trim()) appendLog(key, line.trim()); continue; }
        try {
          const p = JSON.parse(line.slice(9));
          const fresh = readAgencyDB();
          fresh.agencyProspects = fresh.agencyProspects || [];
          if (!fresh.agencyProspects.some(x => x.username === p.username)) {
            found++;
            fresh.agencyProspects.unshift({ ...p, status: 'new', message: buildOutreachMessage({ ...p, niche: run.niche }, agencyName), messageVersion: MESSAGE_VERSION, foundAt: new Date().toISOString(), runId: run.id, niche: run.niche, ...(customTags ? {} : { nicheId: plan.niche }), addedBy: 'bot' });
            fresh.agencyProspects = capProspects(fresh.agencyProspects);
            const r = (fresh.agencyProspectRuns || []).find(x => x.id === run.id);
            if (r) r.found = found;
            saveAgencyDB(fresh);
            appendLog(key, `➕ @${p.username} (puntaje ${p.score})`);
          }
        } catch {}
      }
    });
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', code => {
      activeBrowsers.delete(acc.id);
      procInfo.status = code === 0 ? 'completed' : 'error';
      saveRun({ status: code === 0 ? 'completed' : 'error', found, ...(code !== 0 ? { error: String((procInfo.logs || []).slice(-1)[0] || `código ${code}`).slice(0, 200) } : {}) });
    });
    return { ok: true, message: `Buscando prospectos con @${acc.igHandle} en #${tags.split(',').join(' #')}... aparecen como carpetas a medida que se encuentran.` };
  }

  /** Lee DMs recibidos por la API oficial de Meta (sin navegador) y los guarda en la bandeja del cliente. */
  async function syncClientDmsViaApi(clientId) {
    if (!controlOn('meta_api_dm_sync')) return { ok: false, skipped: true, error: 'Lectura de DMs por API deshabilitada en Control del Sistema.' };
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return { ok: false, error: 'Cliente no encontrado' };
    if (!client.metaInstagram?.accessToken) return { ok: false, error: 'Esta cuenta no tiene la API oficial de Meta conectada.' };
    const metaCfg = resolveMetaConfig(db.settings);
    const selfId = String(client.metaInstagram.igUserId || '');
    const selfHandle = String(client.igHandle || '').replace(/^@/, '').toLowerCase();
    const threads = await getInstagramConversations({
      accessToken: client.metaInstagram.accessToken,
      igUserId: client.metaInstagram.igUserId || 'me',
      limit: 25,
      messagesPerThread: 15,
      apiVersion: metaCfg.apiVersion
    });
    const fresh = readAgencyDB();
    const fc = (fresh.clients || []).find(c => c.id === clientId);
    if (!fc) return { ok: false, error: 'Cliente no encontrado' };
    fc.dms = Array.isArray(fc.dms) ? fc.dms : [];
    const seen = new Set(fc.dms.map(d => d.igMessageId).filter(Boolean));
    let added = 0;
    for (const thread of threads) {
      const participants = Array.isArray(thread?.participants?.data) ? thread.participants.data : [];
      const other = participants.find(p => String(p.id || '') !== selfId && String(p.username || '').toLowerCase() !== selfHandle) || participants[0] || {};
      const msgs = Array.isArray(thread?.messages?.data) ? thread.messages.data : [];
      for (const m of msgs) {
        if (!m?.id || seen.has(m.id) || !m.message) continue;
        const fromId = String(m.from?.id || '');
        const fromUser = String(m.from?.username || other.username || 'usuario').replace(/^@/, '');
        const isOutgoing = (selfId && fromId === selfId) || (selfHandle && fromUser.toLowerCase() === selfHandle);
        fc.dms.unshift({
          id: `dm_api_${m.id.slice(-14)}`,
          igMessageId: m.id,
          igThreadId: thread.id || '',
          igSenderId: isOutgoing ? String(other.id || '') : fromId,
          direction: isOutgoing ? 'sent' : 'received',
          username: isOutgoing ? String(other.username || fromUser).replace(/^@/, '') : fromUser,
          message: String(m.message).slice(0, 1200),
          timestamp: m.created_time || thread.updated_time || new Date().toISOString(),
          status: isOutgoing ? 'sent' : 'unread',
          via: 'meta_api'
        });
        seen.add(m.id);
        added++;
      }
    }
    fc.dms.sort((a, b) => (Date.parse(b.timestamp || 0) || 0) - (Date.parse(a.timestamp || 0) || 0));
    fc.dms = fc.dms.slice(0, 400);
    fc.lastDmApiSyncAt = new Date().toISOString();
    saveAgencyDB(fresh);
    return { ok: true, threads: threads.length, added, total: fc.dms.length };
  }

  /** Responde automáticamente DMs entrantes sin leer (API oficial, ventana <24 h) usando el Agente Setter consultivo. */
  async function autoReplyUnreadDmsViaApi(clientId, { maxReplies = 5 } = {}) {
    if (!controlOn('meta_api_dm_agent')) return { ok: false, skipped: true, replied: 0 };
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client?.metaInstagram?.accessToken) return { ok: false, replied: 0 };
    const excluded = new Set((Array.isArray(client.dmExcludedUsers) ? client.dmExcludedUsers : []).map(u => String(u || '').replace(/^@/, '').toLowerCase()).filter(Boolean));
    const cutoff = Date.now() - 23 * 3600_000;
    const allDms = Array.isArray(client.dms) ? client.dms : [];
    const latestSentByUser = new Map();
    for (const d of allDms) {
      if (d.direction !== 'sent') continue;
      const u = String(d.username || '').replace(/^@/, '').toLowerCase();
      const ts = Date.parse(d.timestamp || 0) || 0;
      if (u && ts > (latestSentByUser.get(u) || 0)) latestSentByUser.set(u, ts);
    }
    const pendingByUser = new Map();
    for (const d of allDms) {
      // Estricto: SOLO responder a mensajes recibidos iniciados por el usuario, dentro de la ventana de 23 h (límite Meta: 24 h). Nunca mensajes en frío.
      if (d.direction !== 'received' || d.via !== 'meta_api' || d.status !== 'unread' || !d.igSenderId) continue;
      const u = String(d.username || '').replace(/^@/, '').toLowerCase();
      if (!u || excluded.has(u)) continue;
      const ts = Date.parse(d.timestamp || 0) || 0;
      if (!ts || ts < cutoff) continue;
      if ((latestSentByUser.get(u) || 0) >= ts) continue;
      if (!pendingByUser.has(u)) pendingByUser.set(u, d);
    }
    const targets = [...pendingByUser.values()].slice(0, maxReplies);
    if (!targets.length) return { ok: true, replied: 0, flagged: 0 };
    const metaCfg = resolveMetaConfig(db.settings);
    const coachingHint = buildSetterCoachingHint(db, { niche: client.niche || '', country: client.country || '' });
    const recentReplies = allDms.filter(d => d.direction === 'sent').map(d => d.message).filter(Boolean).slice(0, 12);
    let replied = 0;
    let flagged = 0;
    for (const dm of targets) {
      const uKey = String(dm.username || '').replace(/^@/, '').toLowerCase();
      const threadHistory = allDms
        .filter(x => String(x.username || '').replace(/^@/, '').toLowerCase() === uKey)
        .slice(0, 8)
        .reverse()
        .map(x => ({ direction: x.direction, text: x.message }));
      let out;
      try {
        out = await analyzeAndReplyDm({
          client,
          incomingText: dm.message,
          senderUsername: dm.username,
          threadHistory,
          recentReplies,
          coachingHint
        });
      } catch {
        continue;
      }
      if (!out?.reply) continue;
      if (out.blockedInjection || out.needsHuman) {
        const fresh = readAgencyDB();
        const fc = (fresh.clients || []).find(c => c.id === clientId);
        const fd = fc?.dms?.find(x => x.id === dm.id);
        if (fd) {
          fd.status = 'filtered_manual';
          fd.aiSuggestedReply = out.reply;
          addAdminNotification(fresh, {
            clientId: fc.id,
            clientName: fc.businessName || fc.igHandle,
            type: 'dm_review',
            message: `💬 DM de @${dm.username} requiere revisión manual (${out.summary || 'marcado por el filtro de seguridad'}).`
          });
          saveAgencyDB(fresh);
          flagged++;
        }
        continue;
      }
      try {
        await sendInstagramReply({
          accessToken: client.metaInstagram.accessToken,
          igUserId: client.metaInstagram.igUserId || 'me',
          recipientId: dm.igSenderId,
          message: out.reply,
          apiVersion: metaCfg.apiVersion
        });
        const fresh = readAgencyDB();
        const fc = (fresh.clients || []).find(c => c.id === clientId);
        if (fc) {
          fc.dms = Array.isArray(fc.dms) ? fc.dms : [];
          const fd = fc.dms.find(x => x.id === dm.id);
          if (fd) {
            fd.status = 'auto_replied';
            fd.hotLead = Boolean(out.hotLead);
            fd.aiIntent = out.intent || '';
          }
          fc.dms.unshift({
            id: `dm_setter_${Date.now().toString(36)}_${replied}`,
            igSenderId: dm.igSenderId,
            igThreadId: dm.igThreadId || '',
            direction: 'sent',
            username: dm.username,
            message: out.reply,
            timestamp: new Date().toISOString(),
            status: 'sent',
            via: 'meta_api_setter'
          });
          fc.metrics = fc.metrics || {};
          fc.metrics.dmsSent = (fc.metrics.dmsSent || 0) + 1;
          if (out.hotLead) {
            addAdminNotification(fresh, {
              clientId: fc.id,
              clientName: fc.businessName || fc.igHandle,
              type: 'hot_lead_dm',
              message: `🔥 Lead caliente en @${fc.igHandle} (@${dm.username}): "${String(dm.message || '').slice(0, 100)}" — El setter ya respondió.`
            });
          }
          saveAgencyDB(fresh);
          recentReplies.unshift(out.reply);
          replied++;
        }
      } catch (sendErr) {
        console.warn(`💬 [SETTER API] @${client.igHandle} → @${dm.username}: ${sendErr.message}`);
      }
    }
    return { ok: true, replied, flagged };
  }

  app.post('/api/agency/admin/clients/:id/dms/sync-api', async (req, res) => {
    try {
      const r = await syncClientDmsViaApi(req.params.id);
      if (!r.ok) return res.status(r.skipped ? 403 : 400).json({ success: false, error: r.error });
      const autoAgent = req.body?.autoReply !== false ? await autoReplyUnreadDmsViaApi(req.params.id) : { replied: 0, flagged: 0 };
      res.json({ success: true, ...r, autoReplied: autoAgent.replied || 0, flaggedForReview: autoAgent.flagged || 0 });
    } catch (err) {
      res.status(502).json({ success: false, error: `Meta API no devolvió DMs: ${err.message}` });
    }
  });

  /** Una vez por día (desde la hora elegida) busca prospectos nuevos sola. La llama el planificador. */
  function runAgencyProspectAutoTick() {
    const db = readAgencyDB();
    if (!isControlEnabled(db, 'agency_prospect_hunter')) return;
    const auto = agencyProspectAutoSettings(db);
    const now = new Date();
    const today = localDay(now); // día local: con UTC, después de las 21 h (AR) ya disparaba la búsqueda de mañana
    if (!auto.enabled || auto.lastRunDate === today || !slotAllowed('prospect_hunter', now)) return;
    const r = startAgencyProspectHunt({ max: auto.max, origin: 'auto' });
    const fresh = readAgencyDB();
    fresh.settings = { ...(fresh.settings || {}), agencyProspectAuto: { ...(fresh.settings?.agencyProspectAuto || {}), ...(r.ok ? { lastRunDate: today, lastSkip: '' } : { lastSkip: `${now.toISOString()} · ${r.error}` }) } };
    saveAgencyDB(fresh);
    console.log(r.ok ? '🎯 [Prospectos] Búsqueda diaria iniciada.' : `🎯 [Prospectos] Búsqueda diaria pospuesta: ${r.error}`);
  }

  app.post('/api/agency/admin/agency-prospects/hunt', (req, res) => {
    const r = startAgencyProspectHunt({ hashtags: req.body?.hashtags, max: req.body?.max, minScore: req.body?.minScore ?? 45, origin: 'manual', nicheId: req.body?.nicheId });
    if (!r.ok) return res.status(r.code).json({ success: false, error: r.error });
    res.json({ success: true, message: r.message });
  });

  // Ejecutar ya la búsqueda del día (mismo camino que la automática)
  app.post('/api/agency/admin/agency-prospects/hunt-today', (req, res) => {
    const r = startAgencyProspectHunt({ max: agencyProspectAutoSettings(readAgencyDB()).max, origin: 'plan' });
    if (!r.ok) return res.status(r.code).json({ success: false, error: r.error });
    res.json({ success: true, message: r.message });
  });

  app.put('/api/agency/admin/agency-prospects/:username', (req, res) => {
    const db = readAgencyDB();
    const p = (db.agencyProspects || []).find(x => x.username === req.params.username);
    if (!p) return res.status(404).json({ success: false, error: 'Prospecto no encontrado' });
    const { status, message, note } = req.body || {};
    if (status && ['new', 'approved', 'contacted', 'replied', 'client', 'discarded'].includes(status)) {
      // Contacto a mano (copiar y pegar): queda registrado sin descontar del tope diario de la ronda de DMs
      if (status === 'contacted' && p.status !== 'contacted' && !p.contactedAt) p.manualContactAt = new Date().toISOString();
      p.status = status;
    }
    if (message !== undefined && String(message).slice(0, 900) !== p.message) {
      p.message = String(message).slice(0, 900);
      p.messageEdited = true; // editado a mano: no se reescribe solo
    }
    if (note !== undefined) p.note = String(note).slice(0, 300);
    saveAgencyDB(db);
    res.json({ success: true, prospect: p });
  });

  // 🔄 Otro mensaje: arma una versión distinta para ese prospecto
  app.post('/api/agency/admin/agency-prospects/:username/regenerate', (req, res) => {
    const db = readAgencyDB();
    const p = (db.agencyProspects || []).find(x => x.username === req.params.username);
    if (!p) return res.status(404).json({ success: false, error: 'Prospecto no encontrado' });
    p.messageVariant = (Number(p.messageVariant) || 0) + 1;
    p.message = buildOutreachMessage(p, db.settings?.agencyName || 'Karen Studio', { variant: p.messageVariant });
    p.messageVersion = MESSAGE_VERSION;
    p.messageEdited = false;
    saveAgencyDB(db);
    res.json({ success: true, message: p.message });
  });

  app.delete('/api/agency/admin/agency-prospects/:username', (req, res) => {
    const db = readAgencyDB();
    db.agencyProspects = (db.agencyProspects || []).filter(x => x.username !== req.params.username);
    saveAgencyDB(db);
    res.json({ success: true });
  });

  // ✅ Aprobar lote: pasa a 'approved' las carpetas nuevas más calientes (score >= minScore), hasta `count`.
  app.post('/api/agency/admin/agency-prospects/approve-batch', (req, res) => {
    const db = readAgencyDB();
    const rawMin = Number(req.body?.minScore);
    const minScore = Number.isFinite(rawMin) && req.body?.minScore !== '' && req.body?.minScore != null ? Math.max(0, Math.min(100, rawMin)) : AP_HOT_SCORE;
    const rawCount = Number(req.body?.count);
    if (req.body?.count != null && (!Number.isFinite(rawCount) || rawCount < 1)) return res.status(400).json({ success: false, error: 'No hay carpetas para aprobar en este lote.' });
    const count = Math.min(60, req.body?.count != null ? Math.floor(rawCount) : Number(db.settings?.agencyDmDailyLimit || 15));
    const picked = (db.agencyProspects || [])
      .filter(p => p.status === 'new' && (p.score || 0) >= minScore)
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .slice(0, count);
    const now = new Date().toISOString();
    for (const p of picked) Object.assign(p, { status: 'approved', approvedAt: now });
    if (picked.length) saveAgencyDB(db);
    res.json({ success: true, approved: picked.length, message: picked.length ? `✅ ${picked.length} carpetas aprobadas (score ≥ ${minScore}).` : `No hay carpetas nuevas con score ≥ ${minScore}.` });
  });

  // Ronda de DMs: primero los SEGUIMIENTOS vencidos (3 días sin respuesta), después los APROBADOS por mayor score.
  // De a uno, con pausas largas y tope diario (primer mensaje + seguimientos suman al mismo tope).
  app.post('/api/agency/admin/agency-prospects/dm-round', (req, res) => {
    if (req.body?.stop) { agencyDmState.stopRequested = true; return res.json({ success: true, message: 'Se detendrá después del mensaje actual.' }); }
    if (!controlOn('agency_prospect_dms')) return res.status(403).json({ success: false, error: 'El envío de DMs a prospectos está deshabilitado en Control del Sistema.' });
    const db = readAgencyDB();
    const acc = agencyAccountClient(db);
    if (!acc) return res.status(400).json({ success: false, error: 'Primero elegí la cuenta de la agencia.' });
    if (agencyDmState.running) return res.status(409).json({ success: false, error: 'Ya hay una ronda de DMs en curso.' });
    if (activeBrowsers.has(acc.id)) return res.status(409).json({ success: false, error: 'El perfil de la cuenta de la agencia está en uso. Esperá a que termine.' });
    const limit = Number(db.settings?.agencyDmDailyLimit || 15);
    const sentToday = countSentToday(db.agencyProspects || []);
    const rawCount = Number(req.body?.count);
    if (req.body?.count != null && (!Number.isInteger(rawCount) || rawCount < 1)) return res.status(400).json({ success: false, error: 'La cantidad de DMs tiene que ser un número entero mayor a 0.' });
    const budget = Math.max(0, Math.min(req.body?.count != null ? rawCount : limit, limit - sentToday));
    const byScore = (a, b) => (b.score || 0) - (a.score || 0);
    const followUps = (db.agencyProspects || []).filter(p => isFollowUpDue(p)).sort(byScore).map(p => ({ ...p, isFollowUp: true }));
    const firsts = (db.agencyProspects || []).filter(p => p.status === 'approved').sort(byScore);
    // Candidatos completos (no recortados): si alguno se saltea por cambiar de estado, su cupo lo usa el siguiente
    const queue = [...followUps, ...firsts];
    if (!budget) return res.status(429).json({ success: false, error: `Ya se enviaron ${sentToday}/${limit} DMs hoy. Mañana sigue.` });
    if (!queue.length) return res.status(400).json({ success: false, error: 'No hay prospectos aprobados ni seguimientos pendientes. Aprobá algunos de la lista primero.' });
    const agencyName = db.settings?.agencyName || 'Karen Studio';
    const planned = queue.slice(0, budget);
    const nFollow = planned.filter(t => t.isFollowUp).length;
    const cfg = resolveClientBrowserConfig(acc);
    const key = 'agency:dm_round';
    const procInfo = { status: 'running', startedAt: new Date().toISOString(), logs: [`💬 Ronda de DMs de la agencia: ${planned.length} mensajes con @${acc.igHandle}`] };
    activeProcesses.set(key, procInfo);
    agencyDmState.running = true;
    agencyDmState.stopRequested = false;
    activeBrowsers.set(acc.id, { status: 'agency_dm', startedAt: new Date().toISOString() });
    (async () => {
      let sent = 0;
      let attempts = 0; // envíos intentados (ok o fallidos): no superan el cupo del día
      const recentSentInRound = [];
      try {
        for (const queued of queue) {
          if (attempts >= budget) break;
          if (agencyDmState.stopRequested) { appendLog(key, '🛑 Ronda detenida.'); break; }
          // La ronda dura 30-75 min: se relee la base antes de cada envío. Si lo marcaste como respondido,
          // cliente, descartado, contactado a mano o lo borraste mientras tanto, se saltea; y se usa el mensaje actualizado.
          const cur = (readAgencyDB().agencyProspects || []).find(x => x.username === queued.username);
          const stillValid = cur && (queued.isFollowUp ? isFollowUpDue(cur) : cur.status === 'approved');
          if (!stillValid) { appendLog(key, `↷ @${queued.username} salteado (cambió de estado).`); continue; }
          const target = { ...cur, isFollowUp: queued.isFollowUp };
          const rawText = target.isFollowUp
            ? buildFollowUpMessage(target, agencyName)
            : (target.message?.trim() || buildAgencyDm(target, agencyName));
          const text = await personalizeProspectMessageWithAI({
            prospect: { ...target, __db: readAgencyDB() },
            agencyName,
            baseMessage: rawText,
            isFollowUp: target.isFollowUp,
            recentMessages: recentSentInRound
          }).catch(() => rawText);
          if (text) recentSentInRound.push(text);
          if (recentSentInRound.length > 6) recentSentInRound.shift();
          appendLog(key, `→ @${target.username}${target.isFollowUp ? ' (seguimiento)' : ''}`);
          let lastLine = '';
          attempts++;
          // Se envía desde TU Chrome personal con Playwriter (el navegador bot está siendo detectado).
          // ig-dm verifica que en tu Chrome esté abierta la cuenta de la agencia antes de escribir.
          const code = await new Promise(resolve => {
            const child = spawn(process.execPath, [
              path.join(__dirname, 'ig-dm.mjs'), `--user=${target.username}`, `--text=${text}`,
              `--account=${acc.igHandle}`, '--my-chrome=1', `--session-file=${cfg.sessionFile}`
            ], { cwd: __dirname, env: { ...process.env, IG_ACCOUNT: acc.igHandle, KS_ROBOT_BROWSER: '0' } });
            procInfo.pid = child.pid;
            // Un DM colgado dejaba la ronda "en curso" para siempre (no se podía lanzar otra hasta reiniciar el puente),
            // y un error al lanzar el proceso no resolvía nunca esta espera.
            watchChild(child, {
              timeoutMs: 8 * 60_000,
              onTimeout: () => { lastLine = 'Se cortó por tiempo (8 min): revisá en Instagram si el DM salió antes de volver a mandarlo.'; },
              onError: error => { lastLine = `No se pudo lanzar el envío: ${error.message}`; resolve(-1); }
            });
            const onOut = (d, isErr) => {
              const t = d.toString().trim();
              if (!t) return;
              appendLog(key, isErr ? `ERR: ${t}` : t);
              const errLines = t.split('\n').filter(l => isErr || /\[ERROR\]/.test(l));
              if (errLines.length) lastLine = errLines.pop().replace(/^(\[[^\]]*\]\s*)+/, '');
            };
            child.stdout.on('data', d => onOut(d, false));
            child.stderr.on('data', d => onOut(d, true));
            child.on('close', resolve);
          });
          const fresh = readAgencyDB();
          const p = (fresh.agencyProspects || []).find(x => x.username === target.username);
          if (p) {
            // Si durante el envío lo marcaste como respondido/cliente/descartado, no se pisa ese estado
            const sentAt = new Date().toISOString();
            if (code === 0 && target.isFollowUp) Object.assign(p, { followUpSentAt: sentAt, followUpMessage: text, followUpCount: (Number(p.followUpCount) || 0) + 1, lastError: '' });
            else if (code === 0) Object.assign(p, { ...(p.status === 'approved' ? { status: 'contacted' } : {}), contactedAt: sentAt, sentMessage: text, lastError: '', sentWith: 'chrome-personal' });
            else p.lastError = `El envío falló: ${lastLine.slice(0, 220) || `código ${code}`}`;
            saveAgencyDB(fresh);
          }
          if (code === 0) sent++;
          // Si tu Chrome no está listo (Playwriter apagado o abierta otra cuenta) no sigue intentando con los demás
          if (code !== 0 && /Playwriter|Salteado|Chrome|sesión/i.test(lastLine)) {
            appendLog(key, `⏸ Ronda pausada: ${lastLine}`);
            break;
          }
          // Pausa humana entre mensajes (2 a 5 minutos) para no disparar los límites de Instagram
          if (attempts < budget && queued !== queue[queue.length - 1] && !agencyDmState.stopRequested) await new Promise(r => setTimeout(r, 120_000 + Math.random() * 180_000));
        }
      } finally {
        agencyDmState.running = false;
        activeBrowsers.delete(acc.id);
        procInfo.status = 'completed';
        appendLog(key, `✅ Ronda terminada: ${sent}/${planned.length} enviados.`);
      }
    })();
    res.json({ success: true, message: `Ronda iniciada desde tu Chrome personal (Playwriter) con @${acc.igHandle}: ${planned.length} DMs (${nFollow} seguimientos) con pausas de 2-5 min (tope diario ${limit}).` });
  });

  // Bot de seguir (EN PRUEBA): estado, lista "No te siguen" y ajustes. El arranque usa /bot/run con botType ig_follow.
  mountFollowRoutes(app, { activeProcesses });

  app.post('/api/agency/admin/clients/:id/bot/run', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const { botType } = req.body || {};
    const BOT_CONTROL_MAP = {
      ig_publish_feed: 'ig_browser_publish',
      ig_publish_reel: 'ig_browser_publish',
      ig_publish_story: 'ig_browser_publish',
      ig_comments: 'ig_browser_comments',
      dm_monitor: 'ig_browser_dms',
      ig_follow: 'ig_follow_bot'
    };
    const reqControl = BOT_CONTROL_MAP[botType];
    if (reqControl && !controlOn(reqControl)) {
      return res.status(403).json({ success: false, error: 'Este bot está deshabilitado en el Panel de Control del Sistema.' });
    }
    const key = `${client.id}:${botType}`;
    const cfg = resolveClientBrowserConfig(client);
    if (!fs.existsSync(cfg.profileDir)) fs.mkdirSync(cfg.profileDir, { recursive: true });
    const commonArgs = [
      `--account=${client.igHandle}`,
      `--client-id=${client.id}`,
      `--profile-dir=${cfg.profileDir}`,
      `--session-file=${cfg.sessionFile}`,
      ...(cfg.profileName ? [`--profile-name=${cfg.profileName}`] : []),
      ...(cfg.executablePath ? [`--executable-path=${cfg.executablePath}`] : [])
    ];

    let scriptFile = '';
    let args = [];

    switch (botType) {
      case 'ig_publish_feed':
        scriptFile = 'ig-publisher.mjs';
        args = ['--type=feed', ...commonArgs];
        break;
      case 'ig_publish_reel':
        scriptFile = 'ig-publisher.mjs';
        args = ['--type=reel', ...commonArgs];
        break;
      case 'ig_publish_story':
        scriptFile = 'ig-publisher.mjs';
        args = ['--type=story', ...commonArgs];
        break;
      case 'ig_comments':
        scriptFile = 'ig-comments-bot.mjs';
        args = commonArgs;
        break;
      case 'dm_monitor':
        scriptFile = 'dm-monitor.mjs';
        args = [...commonArgs, '--once'];
        break;
      case 'threads_quotes':
        scriptFile = 'threads-quotes-bot.mjs';
        args = commonArgs;
        break;
      case 'ig_follow': {
        // Bot de seguir (EN PRUEBA): solo con el módulo habilitado en el perfil, en tu Chrome (Playwriter)
        if (!computeClientEnabledPanels(client).follow) return res.status(403).json({ success: false, error: 'El Bot de seguir no está habilitado en este perfil.' });
        if (activeProcesses.get(key)?.status === 'running') return res.status(409).json({ success: false, error: 'El Bot de seguir ya está trabajando en este perfil.' });
        const mode = ['auto', 'follow', 'unfollow', 'scan'].includes(req.body?.mode) ? req.body.mode : 'auto';
        scriptFile = 'ig-follow-bot.mjs';
        args = [`--client-id=${client.id}`, `--mode=${mode}`, ...(req.body?.once ? ['--once'] : [])];
        break;
      }
      default:
        return res.status(400).json({ success: false, error: `Bot desconocido: ${botType}` });
    }

    const absScript = path.join(__dirname, scriptFile);
    if (!fs.existsSync(absScript)) {
      return res.status(404).json({ success: false, error: `Script no encontrado: ${scriptFile}` });
    }
    // Un bot de cada tipo por cuenta: antes dos clics lanzaban dos procesos sobre las mismas respuestas en cola
    // (DM o comentario enviado dos veces).
    const preparing = (botType === 'dm_monitor' && dmRoundsPreparing.has(client.id))
      || (botType === 'ig_comments' && commentRoundsPreparing.has(client.id));
    if (preparing || activeProcesses.get(key)?.status === 'running') {
      return res.status(409).json({ success: false, error: 'Ese bot ya está corriendo en esta cuenta. Esperá a que termine o detenelo.' });
    }

    const child = spawn(process.execPath, [absScript, ...args], {
      cwd: __dirname,
      env: { ...process.env, IG_ACCOUNT: client.igHandle }
    });

    const procInfo = {
      pid: child.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🤖 Iniciando ${botType} para @${client.igHandle} (PID ${child.pid})...`]
    };
    activeProcesses.set(key, procInfo);

    child.stdout.on('data', d => appendLog(key, d.toString().trim()));
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    // Tiempo máximo para las rondas (DMs, comentarios, frases). El de seguir y los publicadores no se cortan:
    // el de seguir trabaja horas a propósito y cortar una publicación a medias puede duplicarla.
    const botTimeoutMs = ['dm_monitor', 'ig_comments'].includes(botType) ? DM_ROUND_TIMEOUT_MS
      : (botType === 'ig_follow' || String(botType).startsWith('ig_publish_')) ? 0 : BOT_PROCESS_TIMEOUT_MS;
    watchChild(child, {
      timeoutMs: botTimeoutMs,
      onTimeout: () => appendLog(key, `⏱️ ${botType} superó ${Math.round(botTimeoutMs / 60_000)} min y se cortó.`),
      onError: error => { procInfo.status = 'error'; appendLog(key, `No se pudo lanzar ${botType}: ${error.message}`); }
    });
    child.on('close', code => {
      procInfo.status = code === 0 ? 'completed' : 'error';
      appendLog(key, `Finalizado con código ${code}`);
    });

    res.json({
      success: true,
      message: `Bot ${botType} lanzado en tu PC para @${client.igHandle}.`,
      pid: child.pid
    });
  });

  app.post('/api/agency/admin/clients/:id/bot/stop', (req, res) => {
    const { botType } = req.body || {};
    const key = `${req.params.id}:${botType}`;
    const proc = activeProcesses.get(key);
    if (proc && proc.pid) {
      try {
        process.kill(proc.pid, 'SIGTERM');
        proc.status = 'stopped';
        appendLog(key, '🛑 Bot detenido manualmente por Admin.');
      } catch (e) {}
    }
    res.json({ success: true });
  });

  // ── 5. FÁBRICA DE REELS INTEGRADA + CARPETAS POR PERFIL + BOT AUTOMÁTICO ──
  const REEL_FACTORY_THEMES = {
    marketing: 'Marketing', trading: 'Trading', dinero: 'Dinero personal', ia: 'IA y automatización',
    emprendimiento: 'Emprendimiento', productividad: 'Productividad', creadores: 'Creación de contenido',
    finanzas: 'Educación financiera', psicologia: 'Psicología y hábitos', tendencias: 'Tendencias virales 2026'
  };

  function resolveLocalMediaFile(urlOrPath) {
    const raw = String(urlOrPath || '').trim();
    if (!raw) return null;
    if (raw.startsWith('/agency-uploads/')) {
      const p = path.join(CLIENT_UPLOADS_DIR, raw.replace(/^\/agency-uploads\//, ''));
      if (fs.existsSync(p)) return p;
    }
    if (raw.startsWith('/media/profiles/')) {
      const p = path.join(PROFILE_MEDIA_ROOT, decodeURIComponent(raw.replace(/^\/media\/profiles\//, '')));
      if (fs.existsSync(p)) return p;
    }
    if (raw.startsWith('/media/')) {
      const p = path.join(__dirname, 'media', raw.replace(/^\/media\//, ''));
      if (fs.existsSync(p)) return p;
    }
    if (fs.existsSync(raw)) return raw;
    return null;
  }

  function wrapOverlayText(text, maxChars = 24) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (next.length > maxChars && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, 4).join('\n');
  }

  // El salto de línea va tal cual: drawtext no entiende "\n" escrito (mostraba una "n" y pegaba las palabras).
  // Probado con ffmpeg: el "%" necesita dos barras y el apóstrofo recto se perdía (se usa el tipográfico).
  function escapeFfmpegDrawtext(str) {
    return String(str || '')
      .replace(/\\/g, '\\\\')
      .replace(/:/g, '\\:')
      .replace(/'/g, '’')
      .replace(/%/g, '\\\\%');
  }

  /** Mismo estilo, pero con el bloque de texto en el tercio inferior (no tapa la cara). */
  function lowerThirdStyle(style) {
    if (!style || style.position === 'lower' || style.position === 'bottom') return style;
    return { ...style, position: 'lower' };
  }

  let cachedVideoEncoderArgs = null;
  async function detectPortraitVideoEncoderArgs() {
    if (cachedVideoEncoderArgs) return cachedVideoEncoderArgs;
    try {
      const { stdout } = await execFileAsync('ffmpeg', ['-hide_banner', '-encoders'], { timeout: 10_000 });
      if (/\blibx264\b/.test(stdout)) {
        cachedVideoEncoderArgs = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-profile:v', 'high', '-level', '4.2'];
      } else if (/\blibopenh264\b/.test(stdout)) {
        cachedVideoEncoderArgs = ['-c:v', 'libopenh264', '-profile:v', 'high', '-coder', 'cabac', '-rc_mode', 'quality', '-b:v', '22000k', '-maxrate', '30000k', '-qmin', '1', '-qmax', '12', '-allow_skip_frames', '0'];
      } else {
        cachedVideoEncoderArgs = ['-c:v', 'mpeg4', '-q:v', '1'];
      }
    } catch {
      cachedVideoEncoderArgs = ['-c:v', 'libopenh264', '-profile:v', 'high', '-coder', 'cabac', '-rc_mode', 'quality', '-b:v', '22000k', '-maxrate', '30000k', '-qmin', '1', '-qmax', '12', '-allow_skip_frames', '0'];
    }
    return cachedVideoEncoderArgs;
  }

  async function probeFactoryVideoStreams(filePath) {
    try {
      const { stdout } = await execFileAsync('ffprobe', [
        '-v', 'error',
        '-show_entries', 'stream=codec_type,codec_name,pix_fmt,width,height',
        '-of', 'json',
        filePath
      ], { timeout: 15_000 });
      const parsed = JSON.parse(stdout || '{}');
      const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
      return {
        video: streams.find(s => s.codec_type === 'video') || null,
        audio: streams.find(s => s.codec_type === 'audio') || null
      };
    } catch {
      return { video: null, audio: null };
    }
  }

  async function transcodeToPortraitMp4(inputPath, outputMp4Path, overlayOpts = null) {
    // Si overlayOpts es null (producción ya renderizada desde Fábrica de Reels):
    // preservar 100% de calidad original, sin filtros de color ni recorte de FPS.
    if (!overlayOpts) {
      const probe = await probeFactoryVideoStreams(inputPath);
      const v = probe.video;
      const a = probe.audio;
      const isEvenDims = v && Number(v.width) > 0 && Number(v.height) > 0 && (Number(v.width) % 2 === 0) && (Number(v.height) % 2 === 0);
      const audioArgs = a
        ? (a.codec_name === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '256k', '-ar', '48000'])
        : ['-an'];

      if (v && v.codec_name === 'h264' && (!v.pix_fmt || v.pix_fmt === 'yuv420p') && isEvenDims) {
        try {
          await execFileAsync('ffmpeg', [
            '-y',
            '-i', inputPath,
            '-c:v', 'copy',
            ...audioArgs,
            '-movflags', '+faststart',
            outputMp4Path
          ], { timeout: 120_000 });
          if (fs.existsSync(outputMp4Path) && fs.statSync(outputMp4Path).size > 0) {
            return;
          }
        } catch (remuxErr) {
          console.warn('[REELS-FACTORY] Remux H.264 sin pérdida falló, recodificando en máxima calidad:', remuxErr.message);
        }
      }

      const vCodecArgs = await detectPortraitVideoEncoderArgs();
      const vfArgs = isEvenDims ? [] : ['-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos'];
      await execFileAsync('ffmpeg', [
        '-y',
        '-i', inputPath,
        ...vfArgs,
        ...vCodecArgs,
        '-pix_fmt', 'yuv420p',
        ...audioArgs,
        '-movflags', '+faststart',
        outputMp4Path
      ], { timeout: 180_000 });
      return;
    }

    const vfParts = [
      'scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos',
      'crop=1080:1920',
      'setsar=1'
    ];

    if (overlayOpts) {
      // Estilo elegido para este reel (cada reel de un lote usa uno distinto)
      const style = overlayOpts.style || pickReelStyles(1, Date.now())[0];
      const hookWrapped = wrapOverlayText(overlayHookText(overlayOpts.hook || '', style), hookWrapWidth(style));
      const revealWrapped = wrapOverlayText(overlayRevealText(overlayOpts.reveal || ''), revealWrapWidth(style));
      const dur = Math.max(5, Math.min(20, Number(overlayOpts.duration || 8)));
      vfParts.push(...buildStyledOverlayFilters(style, {
        hookText: escapeFfmpegDrawtext(hookWrapped),
        revealText: escapeFfmpegDrawtext(revealWrapped),
        handleText: escapeFfmpegDrawtext(overlayOpts.handle || ''),
        dur,
        fonts: resolveOverlayFonts(),
        hookLines: hookWrapped ? hookWrapped.split('\n').length : 0,
        revealLines: revealWrapped ? revealWrapped.split('\n').length : 0
      }));
    }

    const vCodecArgs = await detectPortraitVideoEncoderArgs();
    const args = [
      '-y',
      '-i', inputPath,
      '-vf', vfParts.join(','),
      ...vCodecArgs,
      '-pix_fmt', 'yuv420p',
      '-r', '30',
      '-c:a', 'aac',
      '-b:a', '256k',
      '-ar', '48000',
      '-movflags', '+faststart',
      ...(overlayOpts?.duration ? ['-t', String(Math.max(5, Math.min(20, Number(overlayOpts.duration))))] : []),
      outputMp4Path
    ];
    await execFileAsync('ffmpeg', args, { timeout: 180_000 });
  }

  /**
   * Próximos horarios de publicación para reels: uno por día como máximo,
   * alternando mediodía y noche (hora Argentina), salteando días que ya tienen un reel programado.
   */
  /** Horarios aprendidos por Gemini para la cuenta (solo con confianza media o alta). */
  function learnedHoursFor(client) {
    return (client.growthInsights?.confidence && client.growthInsights.confidence !== 'baja' ? client.growthInsights.bestHours || [] : [])
      .filter(h => /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(h))).map(h => String(h).padStart(5, '0'));
  }

  /** Próximos horarios de reel según el régimen del cliente (leve/mediano/agresivo) y los horarios aprendidos. */
  function nextReelPublishSlots(client, count) {
    return regimeNextSlots(client, 'reel', count, { hoursOverride: learnedHoursFor(client) });
  }

  function nextStoryPublishSlots(client, count) {
    return regimeNextSlots(client, 'story', count);
  }

  async function generateReelIdeasForFactory({ topicId = 'marketing', customTopic = '', count = 10, brief = '', client = null, provider = 'auto', ksMode = false, platform = 'instagram', existingHooks = null, targetDuration = 'medio', preferredContentTypes = [], useAvatar = true, learnedHints = '' }) {
    const safeCount = Math.max(1, Math.min(25, Math.trunc(Number(count) || 10)));
    const resolvedTopicId = client && (!topicId || topicId === 'marketing') ? resolveReelTopic(client) : topicId;
    const isKs = Boolean(ksMode) || resolvedTopicId === 'ks-disenos';
    const hour = new Date().getHours();
    const greetingSlot = hour >= 5 && hour < 13 ? 'Buenos días (mañana)' : hour >= 13 && hour < 20 ? 'Buenas tardes (tarde)' : 'Buenas noches (noche)';
    const customLabel = String(customTopic || '').trim().slice(0, 120);
    const topic = customLabel
      || (resolvedTopicId === 'all'
        ? 'Marketing, negocios, productividad, creadores, estética, gastronomía, fitness, salud, servicios y tendencias actuales'
        : resolvedTopicId === 'saludo-hora'
          ? `Guiones de ${greetingSlot} cercanos, energéticos e interactivos para iniciar conversación con la audiencia`
          : (REEL_TOPICS[resolvedTopicId] || REEL_FACTORY_THEMES[resolvedTopicId] || String(resolvedTopicId)));
    const apiKey = loadAuroraEnvKey('GEMINI_API_KEY') || loadAuroraEnvKey('GOOGLE_API_KEY') || loadAuroraEnvKey('GOOGLE_AI_API_KEY');
    const openAiKey = loadAuroraEnvKey('OPENAI_API_KEY') || process.env.OPENAI_API_KEY || '';
    const groqKey = loadAuroraEnvKey('GROQ_API_KEY') || process.env.GROQ_API_KEY || '';
    const dedupHooks = Array.isArray(existingHooks) ? existingHooks : extractExistingHooks(readAgencyDB().factoryLibrary, resolvedTopicId, 25);
    const finalBrief = String(brief || '').trim().slice(0, 260);
    let avatarSlots = null;
    let avatarSlotsBlock = '';
    if (client && useAvatar) {
      const clientNiche = normalizeAvatarNiche(client.avatarConfig?.niche || client.niche || '');
      const recordedAvatarPhrases = clientMediaPayload(client)
        .filter(it => it.kind === 'video' && it.status !== 'trashed' && it.singlePhrase
          && (it.look === 'avatar' || it.look === 'clon' || Boolean(it.avatarPhrase || it.clonePhrase))
          && it.phraseText)
        .map(it => it.phraseText);
      const avatarPlan = planAvatarSlots(clientNiche, recordedAvatarPhrases, Date.now());
      if (avatarPlan?.length) {
        avatarSlots = avatarPlan;
        avatarSlotsBlock = avatarSlotsPromptBlock(avatarPlan);
      }
    }
    const nicheProblems = await researchNicheProblems({
      niche: client?.niche || topic,
      client,
      count: Math.max(6, safeCount)
    }).catch(() => []);
    if (nicheProblems.length) {
      recordEvolutionEvent('niche_problems', { niche: String(client?.niche || topic).slice(0, 60), count: nicheProblems.length });
    }
    const prompt = buildReelScriptPrompt({
      count: safeCount,
      topicLabel: topic,
      brief: finalBrief,
      client,
      ksMode: isKs,
      greeting: (resolvedTopicId === 'saludo-hora' || String(resolvedTopicId).startsWith('buen')) ? greetingSlot : '',
      existingHooks: dedupHooks,
      platform,
      targetDuration: String(targetDuration || 'medio'),
      preferredContentTypes,
      learnedHints,
      avatarSlotsBlock,
      nicheProblemsBlock: formatNicheProblemsBlock(nicheProblems, { limit: safeCount })
    });
    // Segunda pasada: los guiones que el juez rechaza se reescriben con un modelo mejor (si mejora, se reemplaza)
    const polish = async ideas => polishReelScripts(ideas, {
      client, topic, geminiKey: apiKey, openAiKey, verifiedFacts: client?.nicheDossier?.verifiedFacts || []
    });
    const tryChatGPT = async () => {
      const out = await callChatGPTForIdeas({ prompt, openAiKey, geminiKey: apiKey });
      const ideas = parseReelScripts(out.text, safeCount, topic, { ksMode: isKs, verifiedFacts: client?.nicheDossier?.verifiedFacts || [] });
      if (!ideas.length) throw new Error('ChatGPT no devolvió guiones completos.');
      const pol = await polish(ideas);
      return { ok: true, model: out.model, provider: out.provider, ideas: pol.scripts, polished: pol.polished, ...(avatarSlots ? { avatarSlots } : {}) };
    };
    try {
      if (provider === 'chatgpt') return await tryChatGPT();
      const aiRes = await callStudioAiJson({
        prompt,
        expectArray: true,
        temperature: 0.9,
        maxOutputTokens: 16384,
        geminiKey: provider === 'gemini' ? apiKey : apiKey,
        openAiKey: provider === 'gemini' ? '' : openAiKey,
        groqKey: provider === 'gemini' ? '' : groqKey
      });
      const ideas = parseReelScripts(aiRes.text, safeCount, topic, { ksMode: isKs, verifiedFacts: client?.nicheDossier?.verifiedFacts || [] });
      if (!ideas.length) throw new Error(`${aiRes.provider} no devolvió guiones completos.`);
      const pol = await polish(ideas);
      return { ok: true, model: aiRes.model, provider: aiRes.provider, fallbackUsed: aiRes.fallbackUsed, ideas: pol.scripts, polished: pol.polished, ...(avatarSlots ? { avatarSlots } : {}) };
    } catch (err) {
      const fb = fallbackReelScripts(client || { niche: topic }, safeCount);
      if (fb.length) return { ok: true, model: 'offline', provider: 'Banco Studio KS (respaldo)', fallbackUsed: true, ideas: fb, ...(avatarSlots ? { avatarSlots } : {}) };
      return { ok: false, status: 502, error: err.message || 'Error generando ideas con IA.' };
    }
  }

  const handleFactoryStatus = (req, res) => {
    const key = loadAuroraEnvKey('GEMINI_API_KEY') || loadAuroraEnvKey('GOOGLE_API_KEY') || loadAuroraEnvKey('GOOGLE_AI_API_KEY');
    res.json({ success: true, geminiReady: Boolean(key), chatgptReady: true, model: 'gemini-2.5-flash' });
  };
  const handleFactoryIdeas = async (req, res) => {
    const db = readAgencyDB();
    const clientId = String(req.body?.clientId || '').trim();
    const client = clientId ? (db.clients || []).find(c => c.id === clientId) || null : null;
    const topicId = String(req.body?.topic || 'marketing');
    const ksMode = Boolean(req.body?.ksMode) || topicId === 'ks-disenos';
    const out = await generateReelIdeasForFactory({
      topicId,
      customTopic: req.body?.customTopic || '',
      count: req.body?.count || 12,
      brief: req.body?.brief || '',
      client,
      provider: req.body?.provider || 'auto',
      ksMode,
      platform: req.body?.platform || 'instagram',
      targetDuration: req.body?.targetDuration || 'medio',
      preferredContentTypes: Array.isArray(req.body?.preferredContentTypes) ? req.body.preferredContentTypes : [],
      existingHooks: extractExistingHooks(db.factoryLibrary, topicId, 25),
      useAvatar: req.body?.useAvatar !== false,
      learnedHints: req.body?.learnedHints || ''
    });
    if (!out.ok) return res.status(out.status || 500).json({ error: out.error });

    let dbSaved = { saved: false };
    if (req.body?.saveToDb !== false && Array.isArray(out.ideas) && out.ideas.length) {
      try {
        const cleanSlug = String(topicId).replace(/[^a-z0-9-]/gi, '').slice(0, 26) || 'variados';
        const listId = String(req.body?.listId || `ia-${ksMode ? 'ks-' : ''}${cleanSlug}`);
        const themeTitle = REEL_TOPICS[topicId] || REEL_FACTORY_THEMES[topicId] || topicId;
        const label = String(req.body?.listLabel || `🤖 IA${ksMode ? ' KS+' : ''} · ${String(themeTitle).split('(')[0].trim().slice(0, 48)}`);
        const latestDb = readAgencyDB();
        const saved = appendScriptsToLibrary(latestDb.factoryLibrary, { listId, label, source: 'ai', items: out.ideas });
        latestDb.factoryLibrary = saved.library;
        saveAgencyDB(latestDb);
        dbSaved = {
          saved: true,
          listId: saved.listId,
          label: saved.label,
          addedCount: saved.addedCount,
          updatedCount: saved.updatedCount,
          duplicateCount: saved.duplicateCount,
          totalCustomScripts: saved.customScriptsCount
        };
      } catch (e) {
        dbSaved = { saved: false, error: e.message };
      }
    }

    res.json({ success: true, model: out.model, provider: out.provider || 'Aurora / IA', ideas: out.ideas, dbSaved, ...(out.avatarSlots ? { avatarSlots: out.avatarSlots } : {}) });
  };

  // Caché persistente en disco + memoria para bancos de fotos (evita frenos 429 de Pixabay entre rondas)
  const STOCK_CACHE_DIR = path.join(DATA_DIR, 'cache', 'stock');
  const SEARCH_CACHE_TTL_MS = 6 * 60 * 60_000;
  const FILE_CACHE_TTL_MS = 7 * 24 * 60 * 60_000;
  const FILE_CACHE_MAX_FILES = 80;
  const stockSearchMem = new Map();
  const ensureStockCacheDir = () => { try { fs.mkdirSync(STOCK_CACHE_DIR, { recursive: true }); } catch {} };
  const cacheHash = (s) => crypto.createHash('sha1').update(String(s || '')).digest('hex');
  const pruneStockFileCache = () => {
    try {
      const files = fs.readdirSync(STOCK_CACHE_DIR)
        .filter(f => f.endsWith('.bin'))
        .map(f => {
          const p = path.join(STOCK_CACHE_DIR, f);
          const st = fs.statSync(p);
          return { p, meta: p.replace(/\.bin$/, '.json'), mtime: st.mtimeMs };
        })
        .sort((a, b) => b.mtime - a.mtime);
      for (const old of files.slice(FILE_CACHE_MAX_FILES)) {
        try { fs.unlinkSync(old.p); } catch {}
        try { fs.unlinkSync(old.meta); } catch {}
      }
    } catch {}
  };

  // Pixabay + Pexels + Openverse (respaldo comercial sin clave): buscar fotos, ilustraciones, vectores y videos libres
  app.get('/api/agency/admin/pixabay/search', async (req, res) => {
    try {
      const searchOpts = {
        provider: String(req.query.provider || 'all'),
        q: String(req.query.q || ''),
        kind: String(req.query.kind || 'photo'),
        page: String(req.query.page || '1'),
        orientation: String(req.query.orientation || 'vertical'),
        lang: String(req.query.lang || 'en')
      };
      const cacheKey = cacheHash(JSON.stringify(searchOpts));
      const memHit = stockSearchMem.get(cacheKey);
      if (memHit && memHit.expiresAt > Date.now()) {
        res.setHeader('x-cache', 'hit-mem');
        return res.json({ success: true, ...memHit.data });
      }
      const diskFile = path.join(STOCK_CACHE_DIR, `s_${cacheKey}.json`);
      try {
        if (fs.existsSync(diskFile)) {
          const st = fs.statSync(diskFile);
          if (Date.now() - st.mtimeMs < SEARCH_CACHE_TTL_MS) {
            const diskData = JSON.parse(fs.readFileSync(diskFile, 'utf8'));
            if (diskData?.ok && Array.isArray(diskData.items) && diskData.items.length) {
              stockSearchMem.set(cacheKey, { data: diskData, expiresAt: Date.now() + SEARCH_CACHE_TTL_MS });
              res.setHeader('x-cache', 'hit-disk');
              return res.json({ success: true, ...diskData });
            }
          }
        }
      } catch {}
      const out = await searchStock({
        ...searchOpts,
        key: pixabayKey(),
        pexels: pexelsKey()
      });
      if (!out.ok) return res.status(out.status || 500).json({ success: false, error: out.error });
      if (Array.isArray(out.items) && out.items.length) {
        stockSearchMem.set(cacheKey, { data: out, expiresAt: Date.now() + SEARCH_CACHE_TTL_MS });
        if (stockSearchMem.size > 200) {
          const oldest = stockSearchMem.keys().next().value;
          if (oldest) stockSearchMem.delete(oldest);
        }
        try { ensureStockCacheDir(); fs.writeFileSync(diskFile, JSON.stringify(out), 'utf8'); } catch {}
      }
      res.json({ success: true, ...out });
    } catch (err) {
      res.status(err.status === 400 ? 400 : 502).json({ success: false, error: err.message });
    }
  });
  // 🔥 Extractor de guiones virales: buscar virales, sacar el guion completo y reescribirlo
  const viralGeminiKey = () => loadAuroraEnvKey('GEMINI_API_KEY') || loadAuroraEnvKey('GOOGLE_API_KEY') || loadAuroraEnvKey('GOOGLE_AI_API_KEY') || process.env.GEMINI_API_KEY || '';
  app.post('/api/agency/admin/fabrica/viral/:action', async (req, res) => {
    const input = req.body && typeof req.body === 'object' ? req.body : {};
    try {
      const action = req.params.action;
      if (action === 'search') return res.json({ success: true, ...(await searchViralVideos(input)) });
      if (action === 'extract') return res.json({ success: true, ...(await extractVideoScript(input.url, { apiKey: viralGeminiKey(), preferLang: input.preferLang || 'es' })) });
      if (action === 'rewrite') return res.json({ success: true, ...(await analyzeAndRewrite({ ...input, apiKey: viralGeminiKey() })) });
      res.status(404).json({ success: false, error: 'Acción desconocida.' });
    } catch (err) {
      res.status(err.status === 400 ? 400 : 502).json({ success: false, error: err.message });
    }
  });
  // 🎵 Música/audio desde un enlace de YouTube (yt-dlp + ffmpeg)
  app.post('/api/agency/admin/fabrica/youtube-audio', async (req, res) => {
    try {
      const out = await downloadYoutubeAudio(req.body?.url);
      res.setHeader('Content-Type', out.mimeType);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Audio-Title', encodeURIComponent(out.title));
      res.setHeader('X-Audio-Channel', encodeURIComponent(out.channel));
      res.setHeader('X-Audio-Duration', String(out.duration || 0));
      res.setHeader('Access-Control-Expose-Headers', 'X-Audio-Title, X-Audio-Channel, X-Audio-Duration');
      res.send(out.buffer);
    } catch (err) {
      res.status([400, 413].includes(err.status) ? err.status : 502).json({ success: false, error: err.message });
    }
  });
  // 🔥 Sector Virales: bot diario que trae reels/posts virales del nicho de cada cliente (viral-hunter-routes.mjs)
  const viralHunter = mountViralHunterRoutes(app, {
    readAgencyDB, DATA_DIR, contentQueue, searchViralVideos, geminiJson, geminiKey: viralGeminiKey,
    nicheOf: c => String(c?.niche || '').trim() || resolveReelTopic(c),
    isMaterial: up => isAvatarMaterial(up) || isCloneMaterial(up)
  });
  // 🎨 Dibujos animados: historias de 2-3 clips en Google Flow con la cuenta premium (cartoon-routes.mjs).
  // Cada cliente arranca deshabilitado; se habilita a mano desde su ficha.
  mountCartoonRoutes(app, {
    readAgencyDB, DATA_DIR,
    nicheOf: c => String(c?.niche || '').trim() || resolveReelTopic(c),
    // Las piezas (reel, historia, carrusel) se cargan como posts del cliente y las publica el publicador de siempre.
    addClientPost: (clientId, fields) => {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === clientId);
      if (!client) throw new Error('Cliente no encontrado.');
      const post = { ...buildClientPost(fields), source: 'dibujos-animados' };
      client.posts = Array.isArray(client.posts) ? client.posts : [];
      client.posts.unshift(post);
      saveAgencyDB(db);
      return post;
    },
    removeClientPost: (clientId, postId) => {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === clientId);
      const post = client?.posts?.find(p => p.id === postId);
      if (!post || post.status === 'published' || post.publishState === 'published') return false;
      client.posts = client.posts.filter(p => p.id !== postId);
      saveAgencyDB(db);
      return true;
    }
  });
  // Estilo Charla del Director: transcribe el video (persona hablando) en trozos de 2-4 palabras
  app.post('/api/agency/admin/fabrica/transcribe', express.raw({ type: () => true, limit: '300mb' }), async (req, res) => {
    try {
      const buffer = Buffer.isBuffer(req.body) ? req.body : (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.alloc(0));
      if (!buffer.length) return res.status(400).json({ success: false, error: 'Video vacío.' });
      const apiKey = loadAuroraEnvKey('GEMINI_API_KEY') || loadAuroraEnvKey('GOOGLE_API_KEY') || process.env.GEMINI_API_KEY || '';
      const out = await transcribeVideo(buffer, { apiKey, duration: Number(req.query.duration) || Infinity });
      res.json({ success: true, ...out });
    } catch (err) {
      res.status(err.status === 400 ? 400 : 502).json({ success: false, error: err.message });
    }
  });
  const pixabayFileCache = new Map();
  const PIXABAY_CACHE_MAX = 40;
  const PIXABAY_CACHE_TTL_MS = 15 * 60_000;
  app.get('/api/agency/admin/pixabay/file', async (req, res) => {
    const rawUrl = String(req.query.url || '');
    if (!isAllowedPixabayFile(rawUrl)) return res.status(400).json({ success: false, error: 'Solo se pueden descargar archivos de bancos de imágenes permitidos.' });
    const cached = pixabayFileCache.get(rawUrl);
    if (cached && cached.expiresAt > Date.now()) {
      res.setHeader('content-type', cached.contentType);
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('x-cache', 'hit');
      return res.send(cached.buf);
    }
    const fHash = cacheHash(rawUrl);
    const binPath = path.join(STOCK_CACHE_DIR, `f_${fHash}.bin`);
    const metaPath = path.join(STOCK_CACHE_DIR, `f_${fHash}.json`);
    try {
      if (fs.existsSync(binPath) && fs.existsSync(metaPath)) {
        const st = fs.statSync(binPath);
        if (Date.now() - st.mtimeMs < FILE_CACHE_TTL_MS && st.size > 0) {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
          const buf = fs.readFileSync(binPath);
          const contentType = String(meta?.contentType || 'application/octet-stream');
          if (buf.length <= 5 * 1024 * 1024) {
            pixabayFileCache.set(rawUrl, { buf, contentType, expiresAt: Date.now() + PIXABAY_CACHE_TTL_MS });
          }
          res.setHeader('content-type', contentType);
          res.setHeader('access-control-allow-origin', '*');
          res.setHeader('x-cache', 'hit-disk');
          return res.send(buf);
        }
      }
    } catch {}
    try {
      let r = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        r = await fetch(rawUrl, { headers: { 'user-agent': 'Mozilla/5.0 KarenStudio' }, signal: AbortSignal.timeout(120_000) });
        if (r.ok) break;
        if ((r.status === 429 || r.status >= 500) && attempt === 0) {
          await new Promise(resolve => setTimeout(resolve, 1200));
          continue;
        }
        break;
      }
      if (!r || !r.ok) {
        const st = r?.status === 429 ? 429 : 502;
        return res.status(st).json({ success: false, error: `El banco de imágenes respondió ${r?.status || 'sin respuesta'}` });
      }
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 200 * 1024 * 1024) return res.status(413).json({ success: false, error: 'Archivo demasiado grande.' });
      const contentType = r.headers.get('content-type') || 'application/octet-stream';
      const isMediaType = /^(image|video)\//i.test(contentType);
      if (!isMediaType) {
        return res.status(502).json({ success: false, error: 'El banco devolvió una respuesta no válida en lugar de una imagen o video.' });
      }
      if (buf.length <= 5 * 1024 * 1024) {
        if (pixabayFileCache.size >= PIXABAY_CACHE_MAX) {
          const oldest = pixabayFileCache.keys().next().value;
          if (oldest) pixabayFileCache.delete(oldest);
        }
        pixabayFileCache.set(rawUrl, { buf, contentType, expiresAt: Date.now() + PIXABAY_CACHE_TTL_MS });
        try {
          ensureStockCacheDir();
          fs.writeFileSync(binPath, buf);
          fs.writeFileSync(metaPath, JSON.stringify({ contentType, url: rawUrl, at: Date.now() }), 'utf8');
          pruneStockFileCache();
        } catch {}
      }
      res.setHeader('content-type', contentType);
      res.setHeader('access-control-allow-origin', '*');
      res.send(buf);
    } catch (err) {
      res.status(err.status === 400 ? 400 : 502).json({ success: false, error: err.message });
    }
  });

  // Biblioteca de la Fábrica (plantillas editadas/creadas/bloqueadas + guiones propios) guardada en el servidor
  app.get('/api/agency/admin/factory-library', (req, res) => {
    const db = readAgencyDB();
    res.json({ success: true, library: db.factoryLibrary || null, stats: libraryStats(db.factoryLibrary) });
  });
  app.put('/api/agency/admin/factory-library', (req, res) => {
    const lib = req.body?.library;
    if (!lib || typeof lib !== 'object') return res.status(400).json({ success: false, error: 'Biblioteca inválida' });
    const db = readAgencyDB();
    db.factoryLibrary = mergeFactoryLibraries(db.factoryLibrary, lib);
    saveAgencyDB(db);
    res.json({ success: true, updatedAt: db.factoryLibrary.updatedAt, stats: libraryStats(db.factoryLibrary), library: db.factoryLibrary });
  });
  app.post('/api/agency/admin/factory-library/scripts', (req, res) => {
    const { listId, label, source, items } = req.body || {};
    if (!Array.isArray(items) || !items.length) {
      return res.status(400).json({ success: false, error: 'Faltan guiones válidos para guardar en la base de datos.' });
    }
    const db = readAgencyDB();
    const out = appendScriptsToLibrary(db.factoryLibrary, { listId, label, source: source || 'csv', items });
    db.factoryLibrary = out.library;
    saveAgencyDB(db);
    res.json({
      success: true,
      listId: out.listId,
      label: out.label,
      addedCount: out.addedCount,
      updatedCount: out.updatedCount,
      duplicateCount: out.duplicateCount,
      totalCustomScripts: out.customScriptsCount,
      totalLists: out.customListsCount,
      updatedAt: out.updatedAt,
      library: out.library
    });
  });
  app.delete('/api/agency/admin/factory-library/lists/:listId', (req, res) => {
    const db = readAgencyDB();
    const out = deleteListFromLibrary(db.factoryLibrary, req.params.listId);
    db.factoryLibrary = out.library;
    saveAgencyDB(db);
    res.json({ success: true, removed: out.removed, totalCustomScripts: out.customScriptsCount, totalLists: out.customListsCount, updatedAt: out.updatedAt });
  });

  app.get('/api/status', handleFactoryStatus);
  app.post('/api/generate-ideas', handleFactoryIdeas);
  app.get('/api/fabrica-reels/status', handleFactoryStatus);
  app.post('/api/fabrica-reels/generate-ideas', handleFactoryIdeas);

  app.get('/api/agency/admin/clients/:id/reels-factory/videos', (req, res) => {
    const db = readAgencyDB();
    const client = db.clients.find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const dirs = getClientProfileMediaDirs(client);
    const videos = (client.uploads || []).filter(u =>
      u.type === 'video' || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(u.filename || u.url || '')
    );

    let diskReels = [];
    try {
      diskReels = fs.readdirSync(dirs.reelsDir)
        .filter(f => /\.(mp4|webm|mov)$/i.test(f))
        .map(f => {
          const st = fs.statSync(path.join(dirs.reelsDir, f));
          return {
            filename: f,
            url: `${dirs.reelsPublicPrefix}/${encodeURIComponent(f)}`,
            sizeBytes: st.size,
            createdAt: st.mtime.toISOString()
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch {}

    res.json({
      success: true,
      profileFolder: dirs.reelsDir,
      profileSlug: dirs.slug,
      videos,
      producedReels: client.producedReels || [],
      diskReels
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // 🏭 Cola de creación automática
  // Video nuevo → cola → Fábrica de Reels (Chrome oculto en esta PC) → reel/historia guardado y programado.
  // Si la Fábrica falla dos veces, se usa el método rápido con ffmpeg (triggerAutoReelFromUploadedVideo).
  // ═══════════════════════════════════════════════════════════════
  function contentQueueSettings(db) {
    return { ...DEFAULT_QUEUE_SETTINGS, ...(db.settings?.contentQueue || {}) };
  }

  function queueKindFor(upload, cfg, client = null) {
    if (upload.targetFormat === 'story') return 'story';
    if (cfg.kind === 'both') return 'both';
    if (cfg.kind === 'reel') return 'reel';
    // 'auto': si el régimen del cliente pide historias, cada video da su reel y su historia
    return client && regimeFor(client).stories > 0 ? 'both' : 'reel';
  }

  /**
   * Videos de avatar (Gemini o carpeta Avatar) y de MI clon: son material para trabajar aparte,
   * no un reel por sí solos. El bot automático y la cola nunca los procesan ni los programan.
   */
  function isAvatarMaterial(up) {
    if (!up) return false;
    const fn = String(up.filename || up.url || '');
    return Boolean(
      up.isAvatarHook || up.category === 'avatar' || up.groupId === 'folder_avatar' ||
      up.groupName === 'Avatar' || up.avatarTalkClip || up.avatarTalkVideo ||
      up.avatarPhrase || up.avatarSourceId || /(?:^|[^a-z])avatar(?:-|_|[^a-z]|$)/i.test(fn)
    );
  }

  function isCloneMaterial(up) {
    if (!up) return false;
    const fn = String(up.filename || up.url || '');
    return Boolean(
      up.isCloneVideo || up.category === 'mi_clon' || up.groupId === 'folder_mi_clon' ||
      up.groupName === 'MI clon' || up.cloneLegacy || up.cloneTalkId ||
      up.cloneTalkTitle || up.clonePhrase || up.cloneType || up.cloneUnit ||
      /(?:^|[^a-z])(?:mi[-_]?clon|clon)(?:-|_|[^a-z]|$)/i.test(fn)
    );
  }

  function isSeparateWorkMaterial(up) {
    return isAvatarMaterial(up) || isCloneMaterial(up);
  }

  /** Punto de entrada al subir un video: a la cola, o al método rápido si la cola está apagada. */
  async function enqueueOrAutoReel({ clientId, uploadId, postId }) {
    const db = readAgencyDB();
    const cfg = contentQueueSettings(db);
    const client = (db.clients || []).find(c => c.id === clientId);
    const up = (client?.uploads || []).find(u => u.id === uploadId);
    if (isSeparateWorkMaterial(up)) return;
    // Según el modo de producción del cliente: en 'client_as_is' y 'factory_full' no se procesa lo que sube el cliente automáticamente
    const prodMode = normalizeProductionMode(null, client?.autoContentConfig);
    if (prodMode === 'client_as_is' || prodMode === 'factory_full') return;
    // Interruptor por cliente: si apagó "usar carpeta Reels automáticamente", no se encola solo
    if (client?.autoContentConfig?.useClientReelsFolder === false && (up?.targetFormat === 'reel' || !up?.targetFormat)) return;
    // Interruptor general: apagado = el video queda en Material sin usar, no se crea nada solo
    if (!cfg.enabled) return;
    const runnerOk = fs.existsSync(path.join(__dirname, 'fabrica-auto-render.mjs'));
    if (!runnerOk || !client || !up) {
      return triggerAutoReelFromUploadedVideo({ clientId, uploadId, postId });
    }
    const item = contentQueue.enqueue({ clientId, uploadId, postId, kind: queueKindFor(up, cfg, client) });
    if (item) console.log(`[COLA] ${client.businessName}: "${up.filename}" quedó en la cola de creación.`);
  }

  /** Videos que llegaron por otro camino (por ejemplo subidos en la nube y sincronizados) también entran a la cola. */
  function scanUploadsForQueue() {
    const db = readAgencyDB();
    const cfg = contentQueueSettings(db);
    if (!cfg.enabled) return 0;
    if (!db.settings?.contentQueue?.enabledSince) {
      // Solo se procesan videos nuevos desde que se activó la cola (no el historial viejo)
      db.settings = db.settings || {};
      db.settings.contentQueue = { ...(db.settings.contentQueue || {}), enabledSince: new Date().toISOString() };
      saveAgencyDB(db);
    }
    const since = new Date(db.settings.contentQueue.enabledSince).getTime();
    let added = 0;
    for (const client of db.clients || []) {
      if (!canClientPublishOrAutomate(client).ready) continue;
      const prodMode = normalizeProductionMode(null, client?.autoContentConfig);
      if (prodMode === 'client_as_is' || prodMode === 'factory_full') continue;
      if (client?.autoContentConfig?.useClientReelsFolder === false) continue;
      // No encolar en masa un banco de fotos (ej. álbumes de Google Fotos) ni más de lo que permite el ritmo.
      const pendingForClient = contentQueue.list().filter(i => i.clientId === client.id && (i.status === 'pending' || i.status === 'running')).length;
      const maxAutoQueue = Math.max(1, Math.min(4, Number(client.plan?.reelsPerMonth) || 2));
      if (pendingForClient >= maxAutoQueue) continue;
      let queuedForClient = pendingForClient;
      for (const up of client.uploads || []) {
        if (queuedForClient >= maxAutoQueue) break;
        if (up.type !== 'video' || up.status !== 'pending') continue;
        if (up.targetFormat === 'logo_business' || up.targetFormat === 'photo_bank') continue;
        if (isSeparateWorkMaterial(up)) continue;
        if (isGooglePhotosUrl(up.url) && !isGooglePhotosVideoUrl(up.url)) continue;
        const t = new Date(up.uploadedAt || 0).getTime();
        if (!Number.isFinite(t) || t < since || contentQueue.has(up.id)) continue;
        if (contentQueue.enqueue({ clientId: client.id, uploadId: up.id, kind: queueKindFor(up, cfg, client) })) {
          added++;
          queuedForClient++;
        }
      }
    }
    return added;
  }

  async function runContentQueueTick({ force = false } = {}) {
    if (contentJobRunning) return;
    const cfg = contentQueueSettings(readAgencyDB());
    if (!cfg.enabled && !force) return;
    if (cfg.enabled) scanUploadsForQueue();
    if (activeBrowsers.size > 0) return; // no competir con una publicación ni con un perfil abierto
    if (!productionOn()) return; // producción pausada desde el panel
    let pending = contentQueue.pending();
    if (!pending.length) return;
    // La organizadora decide qué va primero (cobertura de cada cuenta, reparto justo, fallos); nunca frena la cola
    try { pending = queueOrganizer.order(pending, readAgencyDB()); } catch (e) { console.warn('[ORGANIZADORA]', e.message); }
    // Marca de "ocupado" antes de cualquier espera, para que el próximo ciclo no arranque otra tanda
    contentJobRunning = { ids: [], clientId: pending[0].clientId, startedAt: Date.now(), phase: 'preparando' };
    try {
      await startContentJob(pending, cfg);
    } catch (e) {
      console.warn('[COLA] No se pudo arrancar la tanda:', e.message);
      contentJobRunning = null;
    }
  }

  function geminiKey() {
    return loadAuroraEnvKey('GEMINI_API_KEY') || loadAuroraEnvKey('GOOGLE_API_KEY') || loadAuroraEnvKey('GOOGLE_AI_API_KEY') || '';
  }

  /** Copia local de un video (si está en la nube se descarga a un archivo temporal). */
  async function localCopyOfMedia(url, dir) {
    const local = resolveLocalMediaFile(url);
    if (local && fs.existsSync(local)) return { file: local, temp: false };
    if (!/^https?:\/\//i.test(url || '')) return null;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const tmp = path.join(dir, `tmp_gem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}.mp4`);
    fs.writeFileSync(tmp, Buffer.from(await resp.arrayBuffer()));
    return { file: tmp, temp: true };
  }

  async function probeDuration(file) {
    try {
      const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { timeout: 20_000 });
      return Number(String(stdout).trim()) || 0;
    } catch { return 0; }
  }

  async function startContentJob(pending, cfg) {
    const runner = path.join(__dirname, 'fabrica-auto-render.mjs');
    const db = readAgencyDB();
    const first = pending[0];
    const client = (db.clients || []).find(c => c.id === first.clientId);
    if (!client) {
      contentQueue.finish([first.id], { status: 'failed', error: 'El cliente ya no existe.' });
      contentJobRunning = null;
      return;
    }
    const maxPer = Math.max(1, Math.min(8, Number(cfg.maxPerJob) || 4));
    const sameClient = pending.filter(i => i.clientId === first.clientId && i.kind === first.kind);
    const group = sameClient.slice(0, maxPer);
    // Los clips de una misma campaña (Meta AI) entran juntos en la tanda para unirse en un solo reel
    const groupIdOf = it => (client.uploads || []).find(u => u.id === it.uploadId)?.groupId || '';
    const campaignIds = new Set(group.map(groupIdOf).filter(Boolean));
    for (const it of sameClient) if (!group.includes(it) && campaignIds.has(groupIdOf(it))) group.push(it);
    const videos = [];
    const items = [];
    for (const it of group) {
      const up = (client.uploads || []).find(u => u.id === it.uploadId);
      const allowReuseAvatar = Boolean(it.isFactoryAvatarReel && isAvatarMaterial(up));
      if (!up || up.status === 'trashed' || (up.status === 'used' && !allowReuseAvatar)) {
        contentQueue.finish([it.id], { status: 'failed', error: !up ? 'El video ya no existe.' : (up.status === 'trashed' ? 'El video está en la papelera.' : 'Ese video ya se usó.') });
        continue;
      }
      if (isSeparateWorkMaterial(up) && !allowReuseAvatar) {
        contentQueue.finish([it.id], { status: 'cancelled', error: 'Material de Avatar/MI clon: se trabaja aparte, no entra en creación automática.' });
        continue;
      }
      // En un reintento se reutiliza lo que Gemini ya vio (no se paga dos veces el mismo análisis)
      // it.idea: guion que ya viene escrito (🔥 Virales o fábrica orgánica); si no, lo que Gemini vio antes del video
      videos.push({ id: up.id, url: up.url, name: up.filename || `${up.id}.mp4`, notes: up.notes || '', idea: it.idea || (allowReuseAvatar ? null : up.geminiIdea) || null, groupId: allowReuseAvatar ? '' : (up.groupId || ''), clipIndex: allowReuseAvatar ? 0 : (Number(up.clipIndex) || 0) });
      items.push(it);
    }
    if (!videos.length) { contentJobRunning = null; return; }

    // 1) Gemini mira cada video y escribe un guion sobre lo que realmente se ve
    const apiKey = cfg.geminiVideo === false ? '' : geminiKey();
    if (apiKey) {
      const dirs = getClientProfileMediaDirs(client);
      contentJobRunning.phase = 'Gemini mirando los videos';
      for (const v of videos) {
        if (v.idea) continue;
        let copy = null;
        try {
          copy = await localCopyOfMedia(v.url, dirs.uploadsDir);
          if (!copy) continue;
          const duration = await probeDuration(copy.file);
          v.idea = await analyzeClientVideo({
            apiKey, filePath: copy.file, client, notes: v.notes, insights: client.growthInsights || null,
            format: first.kind === 'story' ? 'story' : 'reel', duration
          });
          console.log(`[COLA] Gemini vio "${v.name}": ${v.idea.description.slice(0, 90)}`);
        } catch (e) {
          console.warn(`[COLA] Gemini no pudo analizar "${v.name}" (se usa el guion de la Fábrica):`, e.message);
        } finally {
          if (copy?.temp) { try { fs.unlinkSync(copy.file); } catch {} }
        }
      }
      // Se deja registro en el video subido (sirve para el panel y para no repetir el análisis)
      const fresh = readAgencyDB();
      const fc = (fresh.clients || []).find(c => c.id === client.id);
      if (fc) {
        for (const v of videos) {
          const up = (fc.uploads || []).find(u => u.id === v.id);
          if (up && v.idea && !v.idea.viral) up.geminiIdea = v.idea;
        }
        saveAgencyDB(fresh);
      }
      // Un video que Gemini marcó como inutilizable (negro, borroso...) no se publica: queda avisado
      const unusable = videos.filter(v => v.idea && v.idea.usable === false);
      for (const v of unusable) {
        const it = items.find(i => i.uploadId === v.id);
        if (it) contentQueue.finish([it.id], { status: 'failed', error: `Gemini: el video no sirve para publicar (${v.idea.description.slice(0, 120)})` });
      }
      if (unusable.length) {
        const keep = new Set(videos.filter(v => !(v.idea && v.idea.usable === false)).map(v => v.id));
        videos.splice(0, videos.length, ...videos.filter(v => keep.has(v.id)));
        items.splice(0, items.length, ...items.filter(i => keep.has(i.uploadId)));
      }
      if (!videos.length) { contentJobRunning = null; return; }
    }

    const baseUrl = `http://127.0.0.1:${process.env.AGENCY_PORT || 5680}`;
    const jobFile = path.join(DATA_DIR, `content-job-${Date.now().toString(36)}.json`);
    fs.writeFileSync(jobFile, JSON.stringify({
      clientId: client.id,
      businessName: client.businessName,
      handle: client.igHandle ? `@${client.igHandle}` : client.businessName,
      topic: resolveReelTopic(client),
      kind: first.kind,
      videos,
      slots: nextReelPublishSlots(client, videos.length),
      // Las historias van en sus propios horarios del régimen (no 4 h después del reel)
      storySlots: first.kind === 'reel' ? [] : nextStoryPublishSlots(client, videos.length),
      autoPublish: Boolean(cfg.autoPublish),
      isFactoryAvatarReel: items.some(i => Boolean(i.isFactoryAvatarReel)),
      // Aprendizaje: plantillas que mejor y peor rindieron en esta cuenta
      preferTemplates: client.growthInsights?.topTemplates || [],
      avoidTemplates: client.growthInsights?.avoidTemplates || [],
      baseUrl,
      saveUrl: `${baseUrl}/api/agency/admin/clients/${client.id}/reels-factory/save-production`
    }));

    const ids = items.map(i => i.id);
    contentQueue.claim(ids);
    contentJobRunning = { ids, clientId: client.id, startedAt: Date.now(), phase: 'Fábrica renderizando' };
    try { queueOrganizer.started(client.id); } catch {}
    const key = `${client.id}:content_factory`;
    const browserCfg = resolveClientBrowserConfig(client);
    const args = [
      runner,
      `--job=${jobFile}`,
      `--profile-dir=${path.join(DATA_DIR, 'factory-browser-profile')}`,
      ...(browserCfg.executablePath ? [`--executable-path=${browserCfg.executablePath}`] : [])
    ];
    const child = spawn('node', args, { cwd: __dirname, env: { ...process.env, FACTORY_TOKEN: issueAdminToken() } });
    const procInfo = { pid: child.pid, status: 'running', startedAt: new Date().toISOString(), logs: [`🏭 Cola de creación: ${videos.length} video(s) de ${client.businessName}...`] };
    activeProcesses.set(key, procInfo);

    const saved = [];
    let lastError = '';
    let buffer = '';
    const onText = (chunk, isErr) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const m = line.match(/^SAVED:(\{.*\})$/);
        if (m) {
          try {
            const parsed = JSON.parse(m[1]);
            saved.push(parsed);
            if (!parsed?.ok) appendLog(key, `❌ ${parsed?.filename || 'pieza'}: ${parsed?.error || 'no se guardó'}`);
          } catch {}
          continue;
        }
        if (/^❌|error/i.test(line)) lastError = line.slice(0, 240);
        appendLog(key, isErr ? `ERR: ${line}` : line);
      }
    };
    child.stdout.on('data', d => onText(d, false));
    child.stderr.on('data', d => onText(d, true));

    let finished = false;
    const finish = code => {
      if (finished) return;
      finished = true;
      if (contentJobRunning) contentJobRunning.phase = 'Gemini revisando la calidad';
      try { fs.unlinkSync(jobFile); } catch {}
      procInfo.status = code === 0 ? 'completed' : 'error';
      // La cola sigue "ocupada" mientras Gemini revisa lo que se creó
      finishContentJob({ code, items, clientId: client.id, saved, lastError: lastError || `La Fábrica terminó con código ${code}.`, cfg, logKey: key })
        .catch(e => console.warn('[COLA]', e.message))
        .finally(() => { contentJobRunning = null; });
    };
    child.on('error', e => { lastError = e.message; finish(1); });
    child.on('close', code => finish(code));
    // Tope de seguridad por si la Fábrica se cuelga
    setTimeout(() => { if (!finished) { lastError = 'La Fábrica tardó demasiado y se cortó.'; try { child.kill(); } catch {} } }, 35 * 60_000).unref();
  }

  async function finishContentJob({ code, items, clientId, saved, lastError, cfg, logKey }) {
    const okSaved = saved.filter(s => s.ok);
    // Un reel de campaña usa varios videos: todos quedan hechos
    const doneUploads = new Set(okSaved.flatMap(s => (Array.isArray(s.uploadIds) && s.uploadIds.length ? s.uploadIds : [s.uploadId])));
    const mainUploadOf = new Map(okSaved.flatMap(s => (s.uploadIds || [s.uploadId]).map(u => [u, s.uploadId])));
    const doneItems = items.filter(i => doneUploads.has(i.uploadId));
    const failedItems = items.filter(i => !doneUploads.has(i.uploadId));

    if (okSaved.length) {
      // 1) Todo queda primero "esperando aprobación" (si algo falla después, nada sale sin revisar)
      let db = readAgencyDB();
      let client = (db.clients || []).find(c => c.id === clientId);
      if (client) {
        client.posts = Array.isArray(client.posts) ? client.posts : [];
        for (const s of okSaved) {
          const post = client.posts.find(p => p.id === s.postId);
          if (!post) continue;
          post.createdByAgent = 'Cola de contenido · Fábrica de Reels';
          post.status = post.scheduledAt ? approvalStatus(client) : 'pending_approval';
          post.autoPublish = true;
          if (s.templateId && !post.templateId) post.templateId = s.templateId;
        }
        // El borrador "crudo" que se crea al subir el video ya no hace falta
        client.posts = client.posts.filter(p => !(doneUploads.has(p.sourceUploadId) && !p.producedReelId && p.status === 'pending_approval'));
        saveAgencyDB(db);
      }

      // 2) Gemini revisa cada pieza terminada y le pone puntaje
      const apiKey = cfg.qualityGate === false ? '' : geminiKey();
      const reviews = new Map(); // postId -> review
      if (apiKey && client) {
        for (const s of okSaved) {
          const post = client.posts.find(p => p.id === s.postId);
          if (!post?.localFilePath || !fs.existsSync(post.localFilePath)) continue;
          try {
            const rv = await reviewRenderedReel({
              apiKey, filePath: post.localFilePath, client,
              hook: post.title, reveal: '', caption: post.caption, format: post.type
            });
            reviews.set(post.id, rv);
            if (logKey) appendLog(logKey, `🧐 Gemini: ${rv.score}/100 — ${rv.summary}`);
          } catch (e) {
            console.warn(`[COLA] Gemini no pudo revisar ${post.id}:`, e.message);
          }
        }
      }

      // 3) Decisión por video (si una pieza de ese video está mal, se rehace el video entero)
      db = readAgencyDB();
      client = (db.clients || []).find(c => c.id === clientId);
      if (client) {
        const toScore = (v, fallback, min) => {
          const s = v === null || v === undefined || typeof v === 'boolean' ? '' : String(v).trim();
          const n = s === '' ? NaN : Number(s);
          return Number.isFinite(n) ? Math.max(min, Math.min(100, Math.trunc(n))) : fallback;
        };
        const gate = {
          minScore: toScore(cfg.minScore, DEFAULT_QUEUE_SETTINGS.minScore, 0),
          autoApprove: Boolean(cfg.autoPublish),
          autoApproveScore: toScore(cfg.autoApproveScore, DEFAULT_QUEUE_SETTINGS.autoApproveScore, 50)
        };
        const counts = { approved: 0, held: 0, redone: 0 };
        for (const uploadId of new Set(okSaved.map(s => s.uploadId))) {
          const pieces = okSaved.filter(s => s.uploadId === uploadId).map(s => client.posts.find(p => p.id === s.postId)).filter(Boolean);
          // Videos que forman parte de este reel (más de uno si es una campaña unida)
          const memberIds = [...mainUploadOf.entries()].filter(([, main]) => main === uploadId).map(([u]) => u);
          const extraMembers = memberIds.filter(u => u !== uploadId);
          if (!pieces.length) continue;
          // Video generado con IA (Meta AI): se publica con la etiqueta "Información de IA"
          if (memberIds.some(u => (client.uploads || []).find(x => x.id === u)?.aiGenerated)) pieces.forEach(p => { p.aiGenerated = true; });
          const decisions = pieces.map(p => {
            const rv = reviews.get(p.id);
            if (rv) p.quality = rv;
            // Sin revisión de Gemini se respeta la opción elegida en la cola
            return rv ? qualityDecision(rv, gate) : (cfg.autoPublish ? 'approve' : 'hold');
          });
          const queueItem = items.find(i => i.uploadId === uploadId);
          const regen = contentQueue.list().find(x => x.id === queueItem?.id)?.regen || 0;
          let decision = decisions.includes('redo') ? 'redo' : decisions.every(d => d === 'approve') ? 'approve' : 'hold';
          if (decision === 'redo' && regen >= 1) decision = 'hold'; // ya se rehízo una vez: lo decide una persona

          if (decision === 'redo') {
            for (const p of pieces) { p.status = 'discarded'; p.discardReason = 'Gemini: calidad baja, se rehace'; p.autoPublish = false; }
            for (const uid of [uploadId, ...extraMembers]) {
              const up = (client.uploads || []).find(u => u.id === uid);
              if (up) {
                if (!queueItem?.isFactoryAvatarReel) up.status = 'pending';
                delete up.geminiIdea; // otro guion y otra plantilla
              }
            }
            counts.redone++;
          } else if (decision === 'approve') {
            for (const p of pieces) { p.status = 'scheduled'; p.autoPublish = true; p.approvedBy = 'gemini'; }
            counts.approved++;
          } else {
            for (const p of pieces) {
              p.status = 'pending_approval';
              if (p.quality && p.quality.score < gate.minScore) p.needsAttention = true;
            }
            counts.held++;
          }
          // Los otros clips de la campaña: quedan usados (o se rehacen) junto con el principal.
          // Los clips de Avatar reutilizados por la fábrica orgánica NO se marcan como usados definitivos.
          const memberItems = extraMembers.map(u => items.find(i => i.uploadId === u)).filter(Boolean);
          if (decision !== 'redo') {
            for (const uid of extraMembers) {
              const up = (client.uploads || []).find(u => u.id === uid);
              if (!up) continue;
              if (isAvatarMaterial(up)) {
                up.factoryReelUseCount = (Number(up.factoryReelUseCount) || 0) + 1;
                up.lastFactoryReelAt = new Date().toISOString();
                up.usedInPostIds = [...(up.usedInPostIds || []), ...pieces.map(p => p.id)];
              } else {
                up.status = 'used'; up.usedAt = new Date().toISOString(); up.usedInPostIds = [...(up.usedInPostIds || []), ...pieces.map(p => p.id)];
              }
            }
          }
          for (const qi of [queueItem, ...memberItems].filter(Boolean)) {
            if (decision === 'redo') {
              contentQueue.finish([qi.id], { status: 'redo', error: 'Calidad baja según Gemini: se vuelve a crear con otro guion y plantilla.' });
              // Un reel de 🔥 Virales o de fábrica orgánica mantiene su referencia al rehacerse
              contentQueue.enqueue({ clientId, uploadId: qi.uploadId, postId: qi.postId, kind: qi.kind, force: true, regen: regen + 1, idea: qi.idea || null, isFactoryAvatarReel: Boolean(qi.isFactoryAvatarReel) });
            } else {
              contentQueue.finish([qi.id], { status: 'done', results: pieces.map(p => ({ postId: p.id, format: p.type, score: p.quality?.score ?? null, decision })) });
            }
          }
        }
        const parts = [
          counts.approved ? `${counts.approved} aprobada(s) por Gemini y programada(s)` : '',
          counts.held ? `${counts.held} esperan tu aprobación` : '',
          counts.redone ? `${counts.redone} se rehacen por calidad baja` : ''
        ].filter(Boolean).join(' · ');
        addAdminNotification(db, {
          clientId: client.id,
          clientName: client.businessName,
          type: 'reel_auto_produced',
          message: `🏭 Cola de contenido para ${client.businessName}: ${parts || 'piezas creadas'}.`
        });
        saveAgencyDB(db);
      } else {
        contentQueue.finish(doneItems.map(i => i.id), { status: 'done' });
      }
    }

    // Grabación a saltos (la PC estaba cargada y el navegador oculto dibujó pocos cuadros): no es culpa del video ni de
    // la plantilla. Se reintenta más tarde, cuando la PC esté más libre, en vez de rendirse al método rápido a los 2 intentos
    // (que además no sirve para clips de avatar). Hasta 6 intentos, con esperas crecientes.
    const slowRender = saved.some(s => !s.ok && /cuadros\/s|a saltos/i.test(String(s.error || '')));
    for (const it of failedItems) {
      const attempts = contentQueue.list().find(x => x.id === it.id)?.attempts || 1;
      if (slowRender && attempts < 6) {
        contentQueue.retryLater([it.id], { error: 'PC ocupada: la grabación salió a saltos; se reintenta con menos carga.', delayMs: Math.min(90, 15 * attempts) * 60_000 });
        continue;
      }
      if (attempts >= 2) {
        if (!contentQueueSettings(readAgencyDB()).enabled) {
          contentQueue.finish([it.id], { status: 'failed', error: `${lastError || 'Falló'} (creación automática apagada: no se usa el método rápido)` });
          continue;
        }
        contentQueue.finish([it.id], { status: 'fallback', error: lastError });
        console.warn(`[COLA] La Fábrica falló dos veces con ${it.uploadId}; se usa el método rápido (ffmpeg).`);
        triggerAutoReelFromUploadedVideo({ clientId, uploadId: it.uploadId, postId: it.postId }).catch(() => {});
      } else {
        contentQueue.retryLater([it.id], { error: lastError, delayMs: 5 * 60_000 });
      }
    }
  }

  app.get('/api/agency/admin/content-queue', (req, res) => {
    const db = readAgencyDB();
    const names = new Map((db.clients || []).map(c => [c.id, c.businessName]));
    const items = contentQueue.list().slice(-60).reverse().map(i => ({ ...i, clientName: names.get(i.clientId) || i.clientId }));
    const logs = contentJobRunning ? (activeProcesses.get(`${contentJobRunning.clientId}:content_factory`)?.logs || []).slice(-12) : [];
    res.json({
      success: true,
      settings: contentQueueSettings(db),
      running: contentJobRunning ? { ...contentJobRunning, clientName: names.get(contentJobRunning.clientId) || '' } : null,
      items,
      logs,
      organizer: queueOrganizer.snapshot()
    });
  });

  // Estado EN VIVO para el box "Producción en vivo" del Admin Central (lenguaje claro, sin tecnicismos)
  let _prodLiveCache = { at: 0, payload: null };
  let _prodFeedCache = { mtimeMs: 0, items: [] };
  app.get('/api/agency/admin/production-live', (req, res) => {
    const nowMs = Date.now();
    if (_prodLiveCache.payload && nowMs - _prodLiveCache.at < 3000) {
      return res.json(_prodLiveCache.payload);
    }
    const db = readAgencyDB();
    const clients = db.clients || [];
    const names = new Map(clients.map(c => [c.id, c.businessName || c.igHandle || c.id]));
    const cfg = contentQueueSettings(db);
    const allItems = contentQueue.list();
    const todayIso = new Date().toISOString().slice(0, 10);
    const pendingCount = allItems.filter(i => i && (i.status === 'pending' || i.status === 'queued' || i.status === 'retry')).length;
    const doneTodayCount = allItems.filter(i => i && (i.status === 'done' || i.status === 'completed') && String(i.finishedAt || '').startsWith(todayIso)).length;
    const lastDoneRaw = allItems
      .filter(i => i && (i.status === 'done' || i.status === 'completed' || i.status === 'fallback') && i.finishedAt)
      .sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt))[0] || null;

    const kindLabel = k => (k === 'reel' ? 'Reel' : k === 'carousel' || k === 'carrusel' ? 'Carrusel' : k === 'story' ? 'Historia' : 'Reel + Carrusel');
    const botLabel = b => ({
      content_factory: 'Produciendo videos y carruseles',
      auto_publish: 'Publicando en redes',
      ig_publish: 'Publicando en Instagram',
      story_director: 'Armando historias',
      dm_bot: 'Respondiendo mensajes',
      follow_bot: 'Interacción diaria',
      chatgpt_carousel: 'Armando carrusel'
    }[b] || 'Proceso automático activo');

    const activeBots = [];
    for (const [key, proc] of activeProcesses.entries()) {
      if (!proc || proc.status === 'stopped' || proc.status === 'error') continue;
      const [cid, botType] = String(key).split(':');
      const lastLog = Array.isArray(proc.logs) && proc.logs.length ? String(proc.logs[proc.logs.length - 1]?.text || proc.logs[proc.logs.length - 1] || '').slice(0, 160) : '';
      activeBots.push({
        clientId: cid,
        clientName: names.get(cid) || 'Agencia',
        type: botType,
        label: botLabel(botType),
        startedAt: proc.startedAt || null,
        elapsedSec: proc.startedAt ? Math.max(0, Math.round((Date.now() - Date.parse(proc.startedAt)) / 1000)) : 0,
        lastStep: lastLog
      });
    }

    let running = null;
    if (contentJobRunning) {
      const fLogs = (activeProcesses.get(`${contentJobRunning.clientId}:content_factory`)?.logs || []);
      const lastLine = fLogs.length ? String(fLogs[fLogs.length - 1]?.text || fLogs[fLogs.length - 1] || '').slice(0, 160) : 'Preparando guion y materiales…';
      running = {
        clientId: contentJobRunning.clientId,
        clientName: names.get(contentJobRunning.clientId) || 'Cuenta',
        kind: kindLabel(contentJobRunning.kind),
        startedAt: contentJobRunning.startedAt,
        elapsedSec: contentJobRunning.startedAt ? Math.max(0, Math.round((Date.now() - Date.parse(contentJobRunning.startedAt)) / 1000)) : 0,
        currentStep: lastLine,
        logs: fLogs.slice(-4).map(l => String(l?.text || l || '').slice(0, 160))
      };
    } else if (activeBots.length) {
      const b0 = activeBots[0];
      running = {
        clientId: b0.clientId,
        clientName: b0.clientName,
        kind: b0.label,
        startedAt: b0.startedAt,
        elapsedSec: b0.elapsedSec,
        currentStep: b0.lastStep || 'Trabajando en segundo plano…',
        logs: activeBots.slice(0, 3).map(b => `${b.clientName}: ${b.label}`)
      };
    }

    // Últimas acciones del equipo en la sala Fábrica (con caché por fecha de modificación)
    let recentTeamFeed = _prodFeedCache.items;
    try {
      const histFile = path.join(DATA_DIR, 'team-chat-history.json');
      if (fs.existsSync(histFile)) {
        const mtimeMs = fs.statSync(histFile).mtimeMs;
        if (mtimeMs !== _prodFeedCache.mtimeMs) {
          const hist = JSON.parse(fs.readFileSync(histFile, 'utf8'));
          const list = Array.isArray(hist) ? hist : (hist.messages || hist.rooms?.fabrica || []);
          recentTeamFeed = list
            .filter(m => m && (!m.room || m.room === 'fabrica'))
            .slice(-4)
            .reverse()
            .map(m => ({
              at: m.at || m.createdAt || null,
              text: String(m.text || m.msg || '').slice(0, 180)
            }));
          _prodFeedCache = { mtimeMs, items: recentTeamFeed };
        }
      } else {
        recentTeamFeed = [];
        _prodFeedCache = { mtimeMs: 0, items: [] };
      }
    } catch {}

    const activeAccounts = clients
      .filter(c => c && (c.id === 'cli_mxqq4ux8_185675' || c.id === 'cli_mxdxuhzx_f37b8d' || c.botConfig?.autoPublisher))
      .map(c => c.businessName || c.igHandle || c.id);

    const payload = {
      success: true,
      autoEnabled: Boolean(cfg.enabled),
      autoPublish: Boolean(cfg.autoPublish),
      minScore: Number(cfg.minScore) || 80,
      autoApproveScore: Number(cfg.autoApproveScore) || 85,
      activeAccounts,
      running,
      activeBots,
      pendingCount,
      doneTodayCount,
      lastCompleted: lastDoneRaw ? {
        clientName: names.get(lastDoneRaw.clientId) || 'Cuenta',
        kind: kindLabel(lastDoneRaw.kind),
        finishedAt: lastDoneRaw.finishedAt,
        status: lastDoneRaw.status === 'fallback' ? 'Con observación' : 'Terminada'
      } : null,
      recentTeamFeed,
      checkedAt: new Date().toISOString()
    };
    _prodLiveCache = { at: nowMs, payload };
    res.json(payload);
  });

  app.put('/api/agency/admin/content-queue/settings', (req, res) => {
    const body = req.body || {};
    const db = readAgencyDB();
    const current = contentQueueSettings(db);
    const next = {
      ...(db.settings?.contentQueue || {}),
      enabled: body.enabled === undefined ? current.enabled : Boolean(body.enabled),
      kind: ['auto', 'both', 'reel'].includes(body.kind) ? body.kind : current.kind,
      autoPublish: body.autoPublish === undefined ? current.autoPublish : Boolean(body.autoPublish),
      maxPerJob: Math.max(1, Math.min(8, Math.trunc(Number(body.maxPerJob ?? current.maxPerJob) || 4))),
      geminiVideo: body.geminiVideo === undefined ? current.geminiVideo : Boolean(body.geminiVideo),
      qualityGate: body.qualityGate === undefined ? current.qualityGate : Boolean(body.qualityGate),
      minScore: Math.max(0, Math.min(100, Math.trunc(Number.isFinite(Number(body.minScore ?? current.minScore)) && (body.minScore ?? current.minScore) !== '' ? Number(body.minScore ?? current.minScore) : DEFAULT_QUEUE_SETTINGS.minScore))),
      autoApproveScore: Math.max(50, Math.min(100, Math.trunc(Number.isFinite(Number(body.autoApproveScore ?? current.autoApproveScore)) && (body.autoApproveScore ?? current.autoApproveScore) !== '' ? Number(body.autoApproveScore ?? current.autoApproveScore) : DEFAULT_QUEUE_SETTINGS.autoApproveScore)))
    };
    db.settings = db.settings || {};
    // Al activar la cola solo cuentan los videos subidos desde ese momento
    if (next.enabled && !current.enabled) next.enabledSince = new Date().toISOString();
    db.settings.contentQueue = next;
    saveAgencyDB(db);
    res.json({ success: true, settings: contentQueueSettings(db) });
  });

  /** "Procesar ahora": mete en la cola los videos sin usar de un cliente (aunque sean anteriores) y arranca. */
  app.post('/api/agency/admin/content-queue/run', (req, res) => {
    const db = readAgencyDB();
    const cfg = contentQueueSettings(db);
    const clientId = String(req.body?.clientId || '');
    let added = 0;
    if (clientId) {
      const client = (db.clients || []).find(c => c.id === clientId);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      for (const up of client.uploads || []) {
        if (up.type !== 'video' || up.status === 'used' || up.status === 'trashed' || up.targetFormat === 'logo_business' || isSeparateWorkMaterial(up)) continue;
        if (contentQueue.enqueue({ clientId, uploadId: up.id, kind: queueKindFor(up, cfg, client) })) added++;
      }
    }
    setImmediate(() => runContentQueueTick({ force: true }).catch(e => console.warn('[COLA]', e.message)));
    res.json({ success: true, added, busy: Boolean(contentJobRunning) });
  });

  app.delete('/api/agency/admin/content-queue/:id', (req, res) => {
    res.json({ success: contentQueue.cancel(req.params.id) });
  });

  // ═══════════════════════════════════════════════════════════════
  // 📈 Medición de cada publicación + aprendizaje semanal con Gemini
  // ═══════════════════════════════════════════════════════════════
  const METRICS_MIN_AGE_MS = 24 * 3600_000;   // antes de 24 h los números no dicen mucho
  const METRICS_MAX_AGE_MS = 21 * 86_400_000; // después de 3 semanas ya no cambian
  const METRICS_REFRESH_MS = 48 * 3600_000;   // cada reel se vuelve a medir cada 2 días mientras tanto
  const METRICS_ATTEMPT_COOLDOWN_MS = 12 * 3600_000; // si no hubo coincidencia o falló, no reintentar cada 20 min
  let metricsJobRunning = null;

  function postsNeedingMetrics(client, now = Date.now(), { ignoreCooldown = false } = {}) {
    return (client.posts || []).filter(p => {
      if (!p.publishedAt || !['reel', 'feed', 'carousel', 'post', 'image'].includes(p.type || 'reel')) return false;
      const age = now - new Date(p.publishedAt).getTime();
      if (!(age >= METRICS_MIN_AGE_MS && age <= METRICS_MAX_AGE_MS)) return false;
      const collectedMs = p.metrics?.collectedAt ? Date.parse(p.metrics.collectedAt) : 0;
      const updatedMs = p.metricsUpdatedAt ? Date.parse(p.metricsUpdatedAt) : 0;
      const last = Math.max(
        Number.isFinite(collectedMs) ? collectedMs : 0,
        Number.isFinite(updatedMs) ? updatedMs : 0
      );
      if (now - last < METRICS_REFRESH_MS) return false;
      if (!ignoreCooldown && p.metricsAttemptAt) {
        const lastTry = new Date(p.metricsAttemptAt).getTime();
        if (Number.isFinite(lastTry) && now - lastTry < METRICS_ATTEMPT_COOLDOWN_MS) return false;
      }
      return true;
    });
  }

  function markMetricsAttempted(client, postIds, nowIso) {
    if (!postIds.size) return;
    for (const post of client.posts || []) {
      if (postIds.has(post.id)) post.metricsAttemptAt = nowIso;
    }
  }

  /** Une los números leídos con las publicaciones: por enlace y, si no hay enlace, por hora de publicación. */
  function applyMetricsToClient(client, rows, now = Date.now(), { ignoreCooldown = false } = {}) {
    const byCode = new Map();
    for (const r of rows) if (r.shortcode) byCode.set(r.shortcode, { ...(byCode.get(r.shortcode) || {}), ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== undefined)) });
    const all = [...byCode.values()];
    const usedCodes = new Set();
    let updated = 0;
    for (const post of postsNeedingMetrics(client, now, { ignoreCooldown })) {
      let row = byCode.get(shortcodeFromUrl(post.igPostUrl));
      if (!row) {
        const t = new Date(post.publishedAt).getTime();
        const near = all.filter(r => r.takenAt && !usedCodes.has(r.shortcode) && Math.abs(new Date(r.takenAt).getTime() - t) <= 3 * 3600_000);
        if (near.length === 1) row = near[0];
      }
      if (!row) continue;
      usedCodes.add(row.shortcode);
      if (!post.igPostUrl) post.igPostUrl = `https://www.instagram.com/reel/${row.shortcode}/`;
      post.metrics = { views: row.views ?? null, likes: row.likes ?? null, comments: row.comments ?? null, collectedAt: new Date(now).toISOString() };
      post.metricsHistory = [...(post.metricsHistory || []), { ...post.metrics }].slice(-6);
      delete post.metricsAttemptAt;
      updated++;
    }
    return updated;
  }

  function runPostMetricsViaApi(clientId, { onDone, ignoreCooldown = false } = {}) {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return false;
    const provider = client.igApiProvider || 'auto';
    const hasMeta = Boolean(client.metaInstagram?.accessToken);
    const composioApiKey = resolveComposioApiKey(db.settings);
    const hasComposio = Boolean(composioApiKey && client.composioConnected);
    if (!hasMeta && !hasComposio) return false;

    const need = postsNeedingMetrics(client, Date.now(), { ignoreCooldown });
    const attemptedIds = new Set(need.map(p => p.id).filter(Boolean));
    const key = `${client.id}:post_metrics`;
    const metaCfg = resolveMetaConfig(db.settings);
    const metaToken = client.metaInstagram?.accessToken || '';
    const metaIgUserId = client.metaInstagram?.igUserId || 'me';
    const composioUserId = client.composioUserId || client.id;
    const igHandle = client.igHandle || client.businessName || client.id;

    metricsJobRunning = { clientId: client.id, startedAt: Date.now(), via: 'api' };
    activeProcesses.set(key, { pid: null, status: 'running', startedAt: new Date().toISOString(), logs: [`📡 Leyendo números de @${igHandle} por API oficial (sin navegador)...`] });

    (async () => {
      let sourceLabel = '';
      let rows = [];
      let metaAnalytics = null;
      let errMsg = '';

      if (hasMeta && (provider !== 'composio' || !hasComposio)) {
        try {
          metaAnalytics = await getInstagramAnalytics({
            accessToken: metaToken,
            igUserId: metaIgUserId,
            mediaLimit: 25,
            apiVersion: metaCfg.apiVersion
          });
          sourceLabel = 'API propia de Meta';
          rows = (metaAnalytics.recentMedia || []).map(m => ({
            shortcode: shortcodeFromUrl(m.permalink),
            views: m.insights?.views ?? null,
            likes: Number.isFinite(Number(m.like_count)) ? Number(m.like_count) : null,
            comments: Number.isFinite(Number(m.comments_count)) ? Number(m.comments_count) : null,
            takenAt: m.timestamp || null
          })).filter(r => r.shortcode);
        } catch (e) {
          errMsg = `Meta API: ${e.message}`;
          appendLog(key, `⚠️ ${errMsg}`);
        }
      }

      if (!sourceLabel && hasComposio) {
        try {
          const data = await fetchComposioInstagramAnalytics({ apiKey: composioApiKey, userId: composioUserId, mediaLimit: 25 });
          sourceLabel = 'Composio';
          rows = (data.topPosts || []).map(m => ({
            shortcode: shortcodeFromUrl(m.permalink),
            views: m.views ?? null,
            likes: Number.isFinite(Number(m.likes)) ? Number(m.likes) : null,
            comments: Number.isFinite(Number(m.comments)) ? Number(m.comments) : null,
            takenAt: m.timestamp || null
          })).filter(r => r.shortcode);
        } catch (e) {
          errMsg = [errMsg, `Composio: ${e.message}`].filter(Boolean).join(' · ');
          appendLog(key, `⚠️ Composio: ${e.message}`);
        }
      }

      let updated = 0;
      let code = sourceLabel ? 0 : 1;
      try {
        const fresh = readAgencyDB();
        const fc = (fresh.clients || []).find(c => c.id === client.id);
        if (fc) {
          const now = Date.now();
          const nowIso = new Date(now).toISOString();
          if (metaAnalytics) {
            applyMetaAnalyticsToClient(fc, metaAnalytics);
            // Sincronizar metrics/metricsHistory para las publicaciones actualizadas por Meta API en esta corrida
            for (const post of fc.posts || []) {
              if (!attemptedIds.has(post.id)) continue;
              const updMs = post.metricsUpdatedAt ? Date.parse(post.metricsUpdatedAt) : 0;
              if (post.metricsSource === 'meta_api' && updMs >= now) {
                post.metrics = { views: post.views ?? null, likes: post.likes ?? null, comments: post.comments ?? null, collectedAt: nowIso };
                post.metricsHistory = [...(post.metricsHistory || []), { ...post.metrics }].slice(-6);
                delete post.metricsAttemptAt;
                updated++;
              }
            }
          }
          if (sourceLabel && rows.length) {
            updated += applyMetricsToClient(fc, rows, now, { ignoreCooldown });
          }
          // Marcar las que no coincidieron (o si falló la API) para no reintentar cada 20 min en bucle
          markMetricsAttempted(fc, new Set([...attemptedIds].filter(id => {
            const p = (fc.posts || []).find(x => x.id === id);
            return p && !(p.metrics?.collectedAt === nowIso);
          })), nowIso);
          fc.lastPostMetricsAt = nowIso;
          saveAgencyDB(fresh);
        }
        const proc = activeProcesses.get(key);
        if (proc) proc.status = code === 0 ? 'completed' : 'error';
        if (sourceLabel) appendLog(key, `✅ ${updated} publicación(es) actualizadas vía ${sourceLabel} (sin abrir navegador).`);
        else appendLog(key, `❌ No se pudieron leer métricas por API (${errMsg || 'sin detalle'}). Reintento en 12 h.`);
      } catch (e) {
        code = 1;
        console.warn('[METRICAS-API]', e.message);
        appendLog(key, `❌ Error guardando métricas: ${e.message}`);
      } finally {
        metricsJobRunning = null;
        try { onDone?.(code, updated); } catch {}
      }
    })();
    return true;
  }

  function runPostMetricsForClient(clientId, { onDone, ignoreCooldown = false } = {}) {
    if (metricsJobRunning) return false;
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return false;
    // Si tiene API de Meta o Composio conectada, leer por API y nunca abrir el navegador
    const hasMeta = Boolean(client.metaInstagram?.accessToken);
    const hasComposio = Boolean(client.composioConnected && resolveComposioApiKey(db.settings));
    if (hasMeta || hasComposio) {
      return runPostMetricsViaApi(clientId, { onDone, ignoreCooldown });
    }
    if (isIgBrowserBotsSuspended()) return false;
    if (!client.igHandle) return false;
    if (activeBrowsers.has(clientId)) return false;
    const need = postsNeedingMetrics(client, Date.now(), { ignoreCooldown });
    const attemptedIds = new Set(need.map(p => p.id).filter(Boolean));
    const codes = need.map(p => shortcodeFromUrl(p.igPostUrl)).filter(Boolean);
    const cfgB = resolveClientBrowserConfig(client);
    const args = [
      path.join(__dirname, 'ig-post-metrics.mjs'),
      `--username=${client.igHandle}`,
      `--profile-dir=${cfgB.profileDir}`,
      `--session-file=${resolveClientSessionFile(client)}`,
      ...(cfgB.profileName ? [`--profile-name=${cfgB.profileName}`] : []),
      ...(cfgB.executablePath ? [`--executable-path=${cfgB.executablePath}`] : []),
      ...(codes.length ? [`--shortcodes=${codes.join(',')}`] : [])
    ];
    const key = `${client.id}:post_metrics`;
    activeBrowsers.set(client.id, { status: 'post_metrics', startedAt: new Date().toISOString() });
    metricsJobRunning = { clientId: client.id, startedAt: Date.now() };
    const child = spawn('node', args, { cwd: __dirname, env: process.env });
    activeProcesses.set(key, { pid: child.pid, status: 'running', startedAt: new Date().toISOString(), logs: [`📈 Leyendo números de @${client.igHandle}...`] });
    const rows = [];
    let followers = null;
    let buf = '';
    child.stdout.on('data', d => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines.map(l => l.trim()).filter(Boolean)) {
        const m = line.match(/^METRICS:(\{.*\})$/);
        if (m) { try { rows.push(JSON.parse(m[1])); } catch {} continue; }
        const pf = line.match(/^PROFILE:(\{.*\})$/);
        if (pf) { try { followers = JSON.parse(pf[1]).followers; } catch {} continue; }
        appendLog(key, line);
      }
    });
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', code => {
      activeBrowsers.delete(client.id);
      metricsJobRunning = null;
      const proc = activeProcesses.get(key);
      if (proc) proc.status = code === 0 ? 'completed' : 'error';
      let updated = 0;
      try {
        const fresh = readAgencyDB();
        const fc = (fresh.clients || []).find(c => c.id === client.id);
        if (fc) {
          const now = Date.now();
          const nowIso = new Date(now).toISOString();
          updated = applyMetricsToClient(fc, rows, now, { ignoreCooldown });
          markMetricsAttempted(fc, new Set([...attemptedIds].filter(id => {
            const p = (fc.posts || []).find(x => x.id === id);
            return p && !(p.metrics?.collectedAt === nowIso);
          })), nowIso);
          if (Number.isFinite(followers)) fc.metrics = { ...(fc.metrics || {}), followers };
          fc.lastPostMetricsAt = nowIso;
          saveAgencyDB(fresh);
        }
        appendLog(key, `✅ ${updated} publicación(es) con números actualizados.`);
      } catch (e) { console.warn('[METRICAS]', e.message); }
      try { onDone?.(code, updated); } catch {}
    });
    return true;
  }

  async function refreshGrowthInsights(clientId) {
    const apiKey = geminiKey();
    if (!apiKey) throw new Error('Falta GEMINI_API_KEY en .env.local');
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) throw new Error('Cliente no encontrado');
    const insights = await buildGrowthInsights({ apiKey, client });
    if (!insights) return null;
    const fresh = readAgencyDB();
    const fc = (fresh.clients || []).find(c => c.id === clientId);
    if (!fc) return null;
    fc.growthInsights = insights;
    addAdminNotification(fresh, {
      clientId: fc.id,
      clientName: fc.businessName,
      type: 'growth_insights',
      message: `📈 Aprendizaje semanal de ${fc.businessName} (confianza ${insights.confidence}): ${insights.summary.slice(0, 220)}`
    });
    saveAgencyDB(fresh);
    return insights;
  }

  /** Ciclo automático: mide un cliente por vez y, una vez por semana, Gemini saca conclusiones. */
  async function runGrowthTick() {
    if (metricsJobRunning || contentJobRunning || activeBrowsers.size > 0) return;
    const db = readAgencyDB();
    const now = Date.now();
    const clients = (db.clients || []).filter(c => c.igHandle && c.igConnected);
    const suspendedIgBrowser = isIgBrowserBotsSuspended();
    const composioReady = Boolean(resolveComposioApiKey(db.settings));
    // a) Métricas: el cliente con publicaciones sin medir que hace más tiempo no se revisa
    const toMeasure = clients
      .filter(c => (!suspendedIgBrowser || c.metaInstagram?.accessToken || (c.composioConnected && composioReady)) && postsNeedingMetrics(c, now).length)
      .sort((a, b) => String(a.lastPostMetricsAt || '').localeCompare(String(b.lastPostMetricsAt || '')))[0];
    if (toMeasure) { runPostMetricsForClient(toMeasure.id); return; }
    // b) Aprendizaje semanal
    if (!geminiKey()) return;
    const due = clients.find(c => {
      const last = c.growthInsights?.updatedAt ? new Date(c.growthInsights.updatedAt).getTime() : 0;
      const lastTry = c.growthInsightsTriedAt ? new Date(c.growthInsightsTriedAt).getTime() : 0;
      return now - last >= 7 * 86_400_000 && now - lastTry >= 86_400_000 && (c.posts || []).filter(p => p.metrics).length >= 3;
    });
    if (!due) return;
    const d2 = readAgencyDB();
    const c2 = (d2.clients || []).find(c => c.id === due.id);
    if (c2) { c2.growthInsightsTriedAt = new Date().toISOString(); saveAgencyDB(d2); }
    await refreshGrowthInsights(due.id).catch(e => console.warn('[APRENDIZAJE]', e.message));
  }

  app.get('/api/agency/admin/clients/:id/growth', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const posts = (client.posts || [])
      .filter(p => p.metrics || p.quality)
      .sort((a, b) => String(b.publishedAt || b.scheduledAt || '').localeCompare(String(a.publishedAt || a.scheduledAt || '')))
      .slice(0, 20)
      .map(p => ({ id: p.id, title: p.title, type: p.type, status: p.status, publishedAt: p.publishedAt, igPostUrl: p.igPostUrl || '', templateId: p.templateId || '', pillar: p.pillar || '', metrics: p.metrics || null, quality: p.quality || null }));
    const logs = activeProcesses.get(`${client.id}:post_metrics`)?.logs?.slice(-6) || [];
    res.json({ success: true, insights: client.growthInsights || null, posts, measuring: metricsJobRunning?.clientId === client.id, pendingMeasure: postsNeedingMetrics(client).length, logs, geminiReady: Boolean(geminiKey()) });
  });

  app.post('/api/agency/admin/clients/:id/growth/metrics', (req, res) => {
    const started = runPostMetricsForClient(req.params.id, { ignoreCooldown: true });
    res.json({ success: started, message: started ? '📈 Leyendo los números de las publicaciones…' : 'Ahora no se puede: hay otro bot usando el navegador de la cuenta o ya se está midiendo.' });
  });

  app.post('/api/agency/admin/clients/:id/growth/insights', async (req, res) => {
    try {
      const insights = await refreshGrowthInsights(req.params.id);
      res.json({ success: true, insights, message: insights ? '🧠 Aprendizaje actualizado' : 'Todavía no hay al menos 3 publicaciones con números para sacar conclusiones.' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════
  // 🎥 Ronda diaria de videos con Meta AI (cliente por cliente)
  // Cada cliente genera sus videos del día (por defecto 5) con SU sesión de Meta si la tiene,
  // o con la cuenta de la agencia. Los clips de una campaña se guardan agrupados y la cola de
  // creación los une en un reel. La ronda recorre los clientes activos, uno por vez, y al día
  // siguiente vuelve a empezar.
  // ═══════════════════════════════════════════════════════════════
  const META_ROUND_FILE = path.join(DATA_DIR, 'meta-ai-round.json');
  let metaJobRunning = null; // { clientId, startedAt, account, phase }

  function metaAiSettings(db) {
    return { enabled: false, videosPerAccount: 5, startHour: 1, pauseMinSec: 25, pauseMaxSec: 45, ...(db.settings?.metaAi || {}) };
  }
  function readMetaRound() {
    try { const s = JSON.parse(fs.readFileSync(META_ROUND_FILE, 'utf8')); return { order: [], priority: [], lastRun: {}, usage: {}, cursor: 0, ...s }; }
    catch { return { order: [], priority: [], lastRun: {}, usage: {}, cursor: 0 }; }
  }
  function saveMetaRound(state) {
    // Solo se guarda el uso de los últimos 3 días
    const keep = new Set([0, 1, 2].map(d => regimeDayKey(Date.now() - d * 86_400_000)));
    for (const acc of Object.keys(state.usage || {})) for (const d of Object.keys(state.usage[acc])) if (!keep.has(d)) delete state.usage[acc][d];
    fs.writeFileSync(META_ROUND_FILE, JSON.stringify(state, null, 2));
  }
  const metaEligible = c => c && c.metaAi?.enabled === true && canClientPublishOrAutomate(c).ready && !['paused', 'inactive', 'cancelled', 'archived'].includes(String(c.status || '').toLowerCase());

  /** Con qué perfil de navegador (cuenta de Meta) trabaja el cliente. */
  function metaAccountFor(db, client) {
    const mode = client.metaAi?.account || 'auto';
    const agency = (db.clients || []).find(c => c.id === db.settings?.agencyAccountClientId) || null;
    const useAgency = mode === 'agency' || (mode === 'auto' && client.metaAi?.session === 'missing' && agency);
    const owner = useAgency ? agency : client;
    if (!owner) return null;
    const cfgB = resolveClientBrowserConfig(owner);
    return { owner, ownerId: owner.id, key: cfgB.profileDir, cfgB, shared: useAgency, label: useAgency ? `agencia (@${owner.igHandle || owner.businessName})` : `propia (@${owner.igHandle || owner.businessName})` };
  }
  function metaRemaining(state, settings, accountKey, day = regimeDayKey()) {
    return Math.max(0, settings.videosPerAccount - (state.usage?.[accountKey]?.[day] || 0));
  }

  async function startMetaJob(clientId, { manual = false } = {}) {
    const db = readAgencyDB();
    const settings = metaAiSettings(db);
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return { ok: false, error: 'Cliente no encontrado' };
    const account = metaAccountFor(db, client);
    if (!account) return { ok: false, error: 'No hay cuenta de Meta: el cliente no tiene perfil y no hay cuenta de agencia designada.' };
    if (activeBrowsers.has(account.ownerId)) return { ok: false, error: 'Ese navegador está ocupado con otro bot. Probá en unos minutos.' };
    const state = readMetaRound();
    const day = regimeDayKey();
    const remaining = metaRemaining(state, settings, account.key, day);
    const want = Math.min(remaining, Math.max(1, Number(client.metaAi?.videosPerDay) || settings.videosPerAccount));
    if (want <= 0) return { ok: false, error: `La cuenta ${account.label} ya usó sus ${settings.videosPerAccount} videos de hoy.` };

    metaJobRunning = { clientId, startedAt: Date.now(), account: account.label, phase: 'Gemini escribiendo las campañas' };
    activeBrowsers.set(account.ownerId, { status: 'meta_ai_videos', startedAt: new Date().toISOString() });
    const key = `${client.id}:meta_ai`;
    activeProcesses.set(key, { status: 'running', startedAt: new Date().toISOString(), logs: [`🎥 Meta AI para ${client.businessName} con la cuenta ${account.label}${manual ? ' (manual)' : ''}...`] });
    try {
      const plan = await buildMetaCampaigns({ apiKey: geminiKey(), client, maxClips: want, insights: client.growthInsights || null });
      appendLog(key, `📝 ${plan.campaigns.length} campaña(s) (${plan.source}, plantilla ${plan.template}).`);
      const outDir = path.join(DATA_DIR, 'meta-ai-tmp', client.id);
      const jobFile = path.join(DATA_DIR, `meta-job-${Date.now().toString(36)}.json`);
      fs.writeFileSync(jobFile, JSON.stringify({ outDir, maxVideos: want, pauseMinSec: settings.pauseMinSec, pauseMaxSec: settings.pauseMaxSec, campaigns: plan.campaigns }));
      const byId = new Map(plan.campaigns.map(c => [c.id, c]));
      const args = [
        path.join(__dirname, 'meta-ai-video-bot.mjs'),
        `--job=${jobFile}`,
        `--profile-dir=${account.cfgB.profileDir}`,
        ...(account.cfgB.profileName ? [`--profile-name=${account.cfgB.profileName}`] : []),
        ...(account.cfgB.executablePath ? [`--executable-path=${account.cfgB.executablePath}`] : [])
      ];
      metaJobRunning.phase = 'Meta AI generando videos';
      const child = spawn('node', args, { cwd: __dirname, env: process.env });
      const proc = activeProcesses.get(key);
      if (proc) proc.pid = child.pid;
      let got = 0;
      let limitHit = false;
      const services = new Set();
      const usedMetaTitles = new Set();
      const usedMetaLines = [];
      let buf = '';
      const onLine = line => {
        const v = line.match(/^VIDEO:(\{.*\})$/);
        if (v) {
          try {
            const info = JSON.parse(v[1]);
            const camp = byId.get(info.campaignId) || {};
            const clip = camp.clips?.[info.clipIndex] || {};
            const buffer = fs.readFileSync(info.file);
            const fresh = readAgencyDB();
            const fc = (fresh.clients || []).find(c => c.id === client.id);
            if (fc) {
              const savedFile = saveRawClientUploadFile(fc.id, path.basename(info.file), buffer);
              const result = registerAdminClientUpload({
                db: fresh, client: fc, finalUrl: savedFile.url, filename: savedFile.filename, isVideo: true,
                notes: [camp.title, clip.line].filter(Boolean).join(' — ').slice(0, 480),
                processingMode: 'edit', targetFormat: 'reel', groupId: info.campaignId, groupName: camp.title || 'Campaña Meta AI',
                sizeBytes: savedFile.sizeBytes, provider: 'meta-ai'
              });
              // Datos extra del clip (orden dentro de la campaña y origen IA)
              const db2 = readAgencyDB();
              const c2 = (db2.clients || []).find(c => c.id === client.id);
              const up = (c2?.uploads || []).find(u => u.id === result.upload.id);
              if (up) { up.clipIndex = info.clipIndex; up.aiGenerated = true; up.metaPrompt = String(info.prompt || '').slice(0, 600); saveAgencyDB(db2); }
            }
            fs.unlinkSync(info.file);
            got++;
            if (camp.service) services.add(camp.service);
            if (camp.title) usedMetaTitles.add(String(camp.title).slice(0, 80));
            if (clip.line) usedMetaLines.push(String(clip.line).slice(0, 120));
            appendLog(key, `⬇️ Video ${got}/${want} guardado en el material del cliente (${camp.title || 'campaña'}, clip ${info.clipIndex + 1}).`);
          } catch (e) { appendLog(key, `⚠️ No se pudo guardar un video: ${e.message}`); }
          return;
        }
        if (/^LIMIT:/.test(line)) { limitHit = true; return; }
        appendLog(key, line);
      };
      child.stdout.on('data', d => { buf += d.toString(); const lines = buf.split('\n'); buf = lines.pop() || ''; lines.map(l => l.trim()).filter(Boolean).forEach(onLine); });
      child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
      child.on('close', code => {
        activeBrowsers.delete(account.ownerId);
        metaJobRunning = null;
        try { fs.unlinkSync(jobFile); } catch {}
        const p = activeProcesses.get(key);
        if (p) p.status = code === 0 || code === 3 ? 'completed' : 'error';
        const st = readMetaRound();
        st.usage[account.key] = st.usage[account.key] || {};
        st.usage[account.key][day] = limitHit ? settings.videosPerAccount : (st.usage[account.key][day] || 0) + got;
        const needsLogin = code === 2;
        // Sin sesión propia: se marca y se reintenta hoy con la cuenta de la agencia
        if (!needsLogin || account.shared) st.lastRun[client.id] = { day, videos: got, account: account.label, code, at: new Date().toISOString() };
        st.priority = (st.priority || []).filter(id => id !== client.id || (needsLogin && !account.shared));
        saveMetaRound(st);
        const d3 = readAgencyDB();
        const c3 = (d3.clients || []).find(c => c.id === client.id);
        if (c3) {
          c3.metaAi = { ...(c3.metaAi || {}) };
          if (!account.shared) c3.metaAi.session = needsLogin ? 'missing' : 'ok';
          c3.metaAi.history = [
            ...(c3.metaAi.history || []),
            ...[...services].map(service => ({ day, service })),
            ...(usedMetaTitles.size || usedMetaLines.length ? [{ day, title: [...usedMetaTitles][0] || '', lines: usedMetaLines.slice(-6) }] : []),
            { day, videos: got }
          ].slice(-40);
          addAdminNotification(d3, {
            clientId: c3.id, clientName: c3.businessName, type: 'meta_ai_round',
            message: needsLogin
              ? `🔐 ${c3.businessName}: la cuenta ${account.label} no tiene sesión en Meta AI${account.shared ? '' : '; se intenta con la de la agencia'}.`
              : `🎥 Meta AI generó ${got} video(s) para ${c3.businessName}${limitHit ? ' (se alcanzó el límite del día)' : ''}. Pasan a la cola de creación.`
          });
          saveAgencyDB(d3);
        }
        appendLog(key, needsLogin ? '🔐 Falta iniciar sesión en Meta AI en ese perfil.' : `✅ ${got} video(s) generados.`);
      });
      return { ok: true, want, account: account.label };
    } catch (e) {
      activeBrowsers.delete(account.ownerId);
      metaJobRunning = null;
      appendLog(key, `❌ ${e.message}`);
      return { ok: false, error: e.message };
    }
  }

  /** Elige el próximo cliente de la ronda: primero los pedidos manuales/urgentes, después en orden. */
  async function runMetaRoundTick({ force = false } = {}) {
    if (metaJobRunning || contentJobRunning || metricsJobRunning || activeBrowsers.size > 0) return;
    const db = readAgencyDB();
    const settings = metaAiSettings(db);
    const state = readMetaRound();
    if (!settings.enabled && !force && !(state.priority || []).length) return;
    const hourAR = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Argentina/Buenos_Aires', hour: 'numeric', hour12: false })) % 24;
    if (!force && !(state.priority || []).length && hourAR < settings.startHour) return;
    const day = regimeDayKey();
    const eligible = (db.clients || []).filter(metaEligible);
    const ids = eligible.map(c => c.id);
    state.order = [...(state.order || []).filter(id => ids.includes(id)), ...ids.filter(id => !(state.order || []).includes(id))];
    const doneToday = id => state.lastRun?.[id]?.day === day;
    const hasQuota = c => { const acc = metaAccountFor(db, c); return acc && metaRemaining(state, settings, acc.key, day) > 0; };
    let nextId = (state.priority || []).find(id => ids.includes(id) && hasQuota(eligible.find(c => c.id === id)));
    if (!nextId && settings.enabled) {
      for (let k = 0; k < state.order.length; k++) {
        const id = state.order[(state.cursor + k) % state.order.length];
        const c = eligible.find(x => x.id === id);
        if (!doneToday(id) && hasQuota(c)) { nextId = id; state.cursor = (state.cursor + k + 1) % state.order.length; break; }
      }
    }
    saveMetaRound(state);
    if (nextId) await startMetaJob(nextId, { manual: (state.priority || []).includes(nextId) });
  }

  // ═══════════════════════════════════════════════════════════════
  // 📅 Régimen de publicación: completar el día con lo disponible y avisar si falta
  // ═══════════════════════════════════════════════════════════════
  async function runRegimeTick() {
    const db = readAgencyDB();
    const cfgQ = contentQueueSettings(db);
    const tomorrow = regimeDayKey(Date.now() + 86_400_000);
    const today = regimeDayKey();
    const state = readMetaRound();
    let changedRound = false;
    for (const client of (db.clients || []).filter(metaEligible)) {
      const clientProdMode = normalizeProductionMode(null, client.autoContentConfig);
      for (const day of [today, tomorrow]) {
        const st = dayStatus(client, day);
        // a) Feed e historias faltantes: se completan con fotos del cliente sin usar (no en modo 100% fábrica orgánica)
        if (clientProdMode !== 'factory_full') {
          for (const kind of ['feed', 'story']) {
            let missing = st.missing[kind];
            if (missing <= 0) continue;
            const fresh = readAgencyDB();
            const fc = (fresh.clients || []).find(c => c.id === client.id);
            const activeSourceIds = new Set((fc?.posts || []).filter(p => p && (p.status === 'pending_approval' || p.status === 'scheduled') && p.sourceUploadId).map(p => p.sourceUploadId));
            const images = (fc?.uploads || []).filter(u => u.type === 'image' && u.status === 'pending' && u.targetFormat === kind && !activeSourceIds.has(u.id));
            // Se calcula desde ahora (el reparto del mes depende de hoy) y se toman solo los horarios de ese día
            const slots = regimeNextSlots(fc, kind, 12, { maxDays: day === today ? 1 : 2 })
              .filter(s => regimeDayKey(s) === day)
              .slice(0, Math.min(missing, images.length, 3));
            for (let i = 0; i < slots.length; i++) {
              const up = images[i];
              const copy = await generateCopyAndCtaWithAI({ client: fc, topic: up.notes || fc.niche || '', format: kind === 'story' ? 'story' : 'feed', brief: up.notes || '' }).catch(() => null);
              const nowIso = new Date().toISOString();
              const post = {
                id: `post_${Date.now().toString(36)}_${i}`,
                type: kind === 'story' ? 'story' : 'feed',
                title: (copy?.title || copy?.hook || up.notes || `${kind === 'story' ? 'Historia' : 'Publicación'} ${fc.businessName}`).slice(0, 80),
                caption: copy?.caption || up.notes || '',
                mediaUrl: up.url, mediaUrls: [up.url], sourceUploadId: up.id,
                scheduledAt: slots[i], autoPublish: true,
                status: cfgQ.autoPublish ? 'scheduled' : 'pending_approval',
                createdByAgent: `Régimen ${regimeFor(fc).label} · completar el día`,
                likes: 0, comments: 0
              };
              fc.posts = [post, ...(fc.posts || [])];
              up.status = 'used'; up.usedAt = nowIso; up.usedInPostIds = [...(up.usedInPostIds || []), post.id];
              missing--;
            }
            if (slots.length) saveAgencyDB(fresh);
          }
        }
        // b) Faltan reels mañana y no hay videos sin usar: el cliente pasa adelante en la ronda de Meta AI
        if (day === tomorrow && st.missing.reel > 0) {
          const pendingVideos = (client.uploads || []).filter(u => u.type === 'video' && u.status === 'pending').length;
          if (!pendingVideos && !(state.priority || []).includes(client.id) && state.lastRun?.[client.id]?.day !== today) {
            state.priority = [...(state.priority || []), client.id];
            changedRound = true;
          }
        }
      }
    }
    if (changedRound) saveMetaRound(state);

    // c) A las 21 h: aviso de los clientes que no completaron el día
    const hourAR = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Argentina/Buenos_Aires', hour: 'numeric', hour12: false })) % 24;
    const fresh = readAgencyDB();
    if (hourAR >= 21 && fresh.settings?.regimeReportDay !== today) {
      const late = (fresh.clients || []).filter(metaEligible).map(c => ({ c, s: dayStatus(c, today) })).filter(x => x.s.progress < 100);
      fresh.settings = { ...(fresh.settings || {}), regimeReportDay: today };
      if (late.length) {
        addAdminNotification(fresh, {
          clientId: '', clientName: 'Agencia', type: 'regime_report',
          message: `📅 Régimen del día: ${late.length} cliente(s) sin completar — ${late.slice(0, 6).map(x => `${x.c.businessName} ${x.s.progress}% (faltan ${x.s.missing.reel} reel, ${x.s.missing.feed} feed, ${x.s.missing.story} historias)`).join('; ')}.`
        });
      }
      saveAgencyDB(fresh);
    }
  }

  app.get('/api/agency/admin/meta-ai', (req, res) => {
    const db = readAgencyDB();
    const settings = metaAiSettings(db);
    const state = readMetaRound();
    const day = regimeDayKey();
    const eligible = (db.clients || []).filter(metaEligible);
    const order = [...(state.priority || []).filter(id => eligible.some(c => c.id === id)), ...(state.order || []).filter(id => !(state.priority || []).includes(id))];
    let nextMarked = false;
    const rows = order.map(id => eligible.find(c => c.id === id)).filter(Boolean).map(c => {
      const acc = metaAccountFor(db, c);
      const last = state.lastRun?.[c.id];
      const remaining = acc ? metaRemaining(state, settings, acc.key, day) : 0;
      let status = last?.day === day ? 'hecho hoy' : (!acc ? 'sin cuenta' : remaining <= 0 ? 'sin cupo hoy' : 'en espera');
      if (metaJobRunning?.clientId === c.id) status = 'en curso';
      else if (status === 'en espera' && !nextMarked) { status = (state.priority || []).includes(c.id) ? 'siguiente (prioridad)' : 'siguiente'; nextMarked = true; }
      return { clientId: c.id, name: c.businessName, handle: c.igHandle || '', status, account: acc?.label || '—', remaining, lastRun: last || null, template: metaTemplateFor(c).id, session: c.metaAi?.session || '', regime: regimeFor(c).id, today: dayStatus(c, day) };
    });
    const logs = metaJobRunning ? (activeProcesses.get(`${metaJobRunning.clientId}:meta_ai`)?.logs || []).slice(-10) : [];
    res.json({ success: true, settings, running: metaJobRunning, rows, logs, templates: META_TEMPLATE_IDS.map(id => ({ id, label: META_TEMPLATES[id].label })), regimes: REGIME_IDS.map(id => REGIMES[id]) });
  });

  app.put('/api/agency/admin/meta-ai/settings', (req, res) => {
    const b = req.body || {};
    const db = readAgencyDB();
    const cur = metaAiSettings(db);
    db.settings = db.settings || {};
    db.settings.metaAi = {
      enabled: b.enabled === undefined ? cur.enabled : Boolean(b.enabled),
      videosPerAccount: Math.max(1, Math.min(20, Math.trunc(Number(b.videosPerAccount ?? cur.videosPerAccount) || 5))),
      startHour: Math.max(0, Math.min(23, Math.trunc(Number(b.startHour ?? cur.startHour) || 0))),
      pauseMinSec: Math.max(5, Math.trunc(Number(b.pauseMinSec ?? cur.pauseMinSec) || 25)),
      pauseMaxSec: Math.max(5, Math.trunc(Number(b.pauseMaxSec ?? cur.pauseMaxSec) || 45))
    };
    saveAgencyDB(db);
    res.json({ success: true, settings: metaAiSettings(db) });
  });

  /** Configuración de Meta AI y régimen de un cliente. */
  app.put('/api/agency/admin/clients/:id/meta-ai', (req, res) => {
    const b = req.body || {};
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const m = { ...(client.metaAi || {}) };
    if (b.enabled !== undefined) m.enabled = Boolean(b.enabled);
    if (b.template !== undefined) m.template = META_TEMPLATE_IDS.includes(b.template) ? b.template : '';
    if (b.brief !== undefined) m.brief = String(b.brief || '').slice(0, 4000);
    if (b.account !== undefined) m.account = ['auto', 'client', 'agency'].includes(b.account) ? b.account : 'auto';
    if (b.videosPerDay !== undefined) m.videosPerDay = Math.max(1, Math.min(20, Math.trunc(Number(b.videosPerDay) || 5)));
    if (b.account === 'client') delete m.session; // volver a probar la sesión propia
    client.metaAi = m;
    if (b.regime !== undefined) client.regime = REGIME_IDS.includes(b.regime) ? b.regime : '';
    saveAgencyDB(db);
    res.json({ success: true, metaAi: client.metaAi, regime: regimeFor(client).id, today: dayStatus(client) });
  });

  // ── AVATAR REAL (videos gancho de 3s con Gemini) ──────────────────────────
  app.get('/api/agency/avatar-hooks', (req, res) => {
    const niche = String(req.query.niche || 'general');
    const normalized = normalizeAvatarNiche(niche);
    // Escenarios del rubro y de estilo de vida para el selector de lugar (con el prompt ya armado para verlo)
    const sc = avatarScenariosFor(normalized);
    const slim = s => ({ id: s.id, label: s.label, prompt: s.prompt, walk: !!s.walk });
    res.json({
      success: true,
      niche: normalized,
      hooks: getHooksForNiche(normalized),
      scenarios: { rubro: sc.own.map(slim), vida: sc.life.map(slim), libertad: sc.libertad, autos: AVATAR_AUTO_LOCATIONS },
      focus: Object.fromEntries(Object.entries(AVATAR_FOCUS).map(([k, v]) => [k, v.label])),
      niches: Object.keys(AVATAR_HOOKS_BY_NICHE),
      voiceStyles: Object.fromEntries(Object.entries(AVATAR_VOICE_STYLES).map(([k, v]) => [k, v.label])),
      languages: Object.fromEntries(Object.entries(AVATAR_LANGUAGES).map(([k, v]) => [k, v.label]))
    });
  });

  function applyAvatarConfigPatch(client, body = {}) {
    const cur = client.avatarConfig || {};
    const nextNiche = body.niche !== undefined ? normalizeAvatarNiche(body.niche) : (cur.niche || normalizeAvatarNiche(client.niche || ''));
    const nextHooks = Array.isArray(body.customHooks)
      // Ganchos propios del cliente (se suman a los 160+ del nicho, no los reemplazan)
      ? body.customHooks.map(h => String(h || '').trim().slice(0, 120)).filter(Boolean).slice(0, 100)
      : (Array.isArray(cur.customHooks) ? cur.customHooks : []);
    const nextPhotoUrl = body.photoUrl !== undefined ? String(body.photoUrl || '').trim() : (cur.photoUrl || '');
    const replacedWithCustomPhoto = Boolean(body.photoUrl !== undefined && nextPhotoUrl && nextPhotoUrl !== (cur.photoUrl || '') && body.isDefaultAvatar !== true);
    client.avatarConfig = {
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : (cur.enabled !== false),
      photoUrl: nextPhotoUrl,
      isDefaultAvatar: body.isDefaultAvatar !== undefined ? Boolean(body.isDefaultAvatar) : (replacedWithCustomPhoto ? false : Boolean(cur.isDefaultAvatar)),
      defaultAvatarGeneratedAt: replacedWithCustomPhoto ? '' : (cur.defaultAvatarGeneratedAt || ''),
      defaultAvatarModel: replacedWithCustomPhoto ? '' : (cur.defaultAvatarModel || ''),
      photoCheck: replacedWithCustomPhoto ? null : (cur.photoCheck || null),
      profilePicCheck: cur.profilePicCheck || null,
      niche: nextNiche,
      customHooks: nextHooks,
      style: body.style !== undefined ? String(body.style || '').trim().slice(0, 240) : (cur.style || ''),
      voiceStyle: normalizeAvatarVoice(body.voiceStyle !== undefined ? body.voiceStyle : cur.voiceStyle),
      language: normalizeAvatarLanguage(body.language !== undefined ? body.language : cur.language),
      requested: body.requested !== undefined ? Boolean(body.requested) : Boolean(cur.requested),
      // Fijar remera blanca solo si se activa para este cliente (apagado por defecto: mantiene la ropa de su foto).
      forceWhiteShirt: body.forceWhiteShirt !== undefined ? Boolean(body.forceWhiteShirt) : Boolean(cur.forceWhiteShirt),
      // Ganchos que ya salieron en un video de Gemini: no se vuelven a pedir
      usedHooks: Array.isArray(body.usedHooks)
        ? markAvatarHooksUsed([], body.usedHooks)
        : (Array.isArray(cur.usedHooks) ? cur.usedHooks : []),
      // Looks (vestuarios): se conservan siempre al cambiar la config.
      looks: normalizeLooks(cur.looks),
      currentLookId: String(cur.currentLookId || ''),
      updatedAt: new Date().toISOString()
    };
    return client.avatarConfig;
  }

  app.put('/api/agency/client/avatar-config', async (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const body = { ...(req.body || {}) };
    const prevPhoto = String(client.avatarConfig?.photoUrl || '').trim();
    if (body.photoDataUrl && String(body.photoDataUrl).startsWith('data:image/')) {
      const up = await uploadBase64ToCloudinary(body.photoDataUrl, `avatar-${client.id}.jpg`, 'image');
      if (up?.url) body.photoUrl = up.url;
    }
    const nextPhoto = body.photoUrl !== undefined ? String(body.photoUrl || '').trim() : prevPhoto;
    const photoChanged = Boolean(nextPhoto && nextPhoto !== prevPhoto);
    if (photoChanged) {
      if (body.enabled === undefined) body.enabled = true;
      if (body.requested === undefined) body.requested = true;
    }
    const avatarConfig = applyAvatarConfigPatch(client, body);
    if (photoChanged) {
      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'avatar_updated',
        message: prevPhoto
          ? `🧑 ${client.businessName} (@${client.igHandle}) cambió su foto de Avatar Real. Ya quedó configurada automáticamente.`
          : `🧑 ${client.businessName} (@${client.igHandle}) cargó su foto de Avatar Real. Ya quedó configurada automáticamente.`
      });
    } else if (body.notifyRequest === true && avatarConfig.photoUrl) {
      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'avatar_updated',
        message: `🧑 ${client.businessName} (@${client.igHandle}) avisó que quiere videos de Avatar Real (su foto ya está configurada automáticamente).`
      });
    }
    saveAgencyDB(db);
    res.json({ success: true, avatarConfig, photoChanged, client: sanitizeClientForPublic(client) });
  });

  app.put('/api/agency/admin/clients/:id/avatar-config', async (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const body = { ...(req.body || {}) };
    if (body.photoDataUrl && String(body.photoDataUrl).startsWith('data:image/')) {
      const up = await uploadBase64ToCloudinary(body.photoDataUrl, `avatar-${client.id}.jpg`, 'image');
      if (up?.url) body.photoUrl = up.url;
    }
    const avatarConfig = applyAvatarConfigPatch(client, body);
    saveAgencyDB(db);
    res.json({ success: true, avatarConfig, client: sanitizeClientForPublic(client) });
  });

  // Lo usa la ruta directa del puente y también la cola remota (`avatar_generate`):
  // desde Vercel sin puente visible el botón daba «Failed to fetch».
  app.post('/api/agency/admin/clients/:id/avatar/generate', avatarGenerateHandler);
  async function avatarGenerateHandler(req, res) {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const b = req.body || {};
    // «Agregar videos a este look»: usa la foto del look (la de siempre si no se pide uno).
    const askedLook = b.lookId ? findLook(client, String(b.lookId)) : null;
    if (b.lookId && !askedLook) return res.status(404).json({ success: false, error: 'Ese look ya no existe.' });
    // Un look viejo (otra ropa) usa su propia foto y mantiene esa ropa.
    // Remera blanca solo si el cliente la tiene fijada (forceWhiteShirt); si no, mantiene la ropa de la foto.
    const forceWhiteShirt = b.forceWhiteShirt !== undefined ? Boolean(b.forceWhiteShirt) : Boolean(client.avatarConfig?.forceWhiteShirt);
    const keepPhoto = Boolean(b.keepPhoto);
    const askedKeepOutfit = Boolean(askedLook && askedLook.id !== WHITE_LOOK_ID);
    const keepOutfit = askedKeepOutfit || keepPhoto || !forceWhiteShirt;
    if (askedKeepOutfit && !askedLook.photoUrl) return res.status(400).json({ success: false, error: 'Ese look no tiene foto para generar. Tocá «Ordenar looks» para que tome una portada.' });
    const ensured = await ensureClientAvatarPhoto({
      client,
      explicitPhotoUrl: askedKeepOutfit ? askedLook.photoUrl : (b.photoUrl || ''),
      clientUploadsDir: CLIENT_UPLOADS_DIR,
      mediaDir: path.join(__dirname, 'media'),
      uploadFn: uploadBase64ToCloudinary
    });
    if (!ensured.ok || !ensured.photoUrl) {
      return res.status(400).json({ success: false, error: ensured.error || 'No se pudo obtener ni crear una foto de avatar para este cliente.' });
    }
    const photoUrl = ensured.photoUrl;
    if (ensured.generated) {
      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'avatar_updated',
        message: `🧑 Se creó automáticamente un avatar predeterminado para ${client.businessName} (@${client.igHandle}) porque no tenía una foto personal real (evita rechazos por logo en Gemini).`
      });
    }
    const lookId = askedKeepOutfit ? askedLook.id : (forceWhiteShirt ? ensureWhiteLook(client) : ensureLookForPhoto(client, photoUrl));
    saveAgencyDB(db);
    // Gemini corre siempre en el perfil real de Chrome del propio cliente (KS-<usuario>), nunca en el navegador bot:
    // así su sesión de Google y su historial en Gemini quedan guardados y lo va conociendo.
    const igAccount = String(client.igHandle || '').replace(/^@/, '').trim();
    if (!igAccount) {
      return res.status(409).json({ success: false, error: 'El cliente no tiene @usuario de Instagram: lo necesito para abrir su perfil de Chrome (KS-usuario).' });
    }
    const { chromeProfileNameFor } = await import('./chrome-profiles.mjs');
    const chromeProfile = client.chromeProfile?.name || chromeProfileNameFor(client);
    const account = { ownerId: client.id, label: `Chrome ${chromeProfile}` };
    if (activeBrowsers.has(account.ownerId)) {
      return res.status(409).json({ success: false, error: 'El perfil de Chrome de este cliente está ocupado con otro bot. Probá en unos minutos.' });
    }

    const niche = normalizeAvatarNiche(b.niche || client.avatarConfig?.niche || client.niche || '');
    // kind: 'silent' | 'balanced' | 'connectors' | 'closers' | 'hooks'
    const silentMode = b.kind === 'silent';
    const rawKind = String(b.kind || '').trim().toLowerCase();
    const hasCustomHooksArg = Array.isArray(b.hooks) && b.hooks.length > 0;
    const effectiveKind = ['balanced', 'connectors', 'closers', 'hooks'].includes(rawKind)
      ? rawKind
      : (hasCustomHooksArg ? 'hooks' : 'balanced');
    // Un video por pedido salvo que se pida más: cada video (~10 s) trae 3 frases con pausas para cortarlas.
    const maxVideos = silentMode ? 1 : Math.max(1, Math.min(5, Number(b.maxVideos) || 1));
    // Frases ya grabadas: unión de la base, la memoria propia y la carpeta Avatar (la lista de la base se pisaba)
    avatarPhrases.applyDurableUsedHooks(client);
    const usedHooks = Array.isArray(client.avatarConfig?.usedHooks) ? client.avatarConfig.usedHooks : [];
    const batch = silentMode
      ? null
      : pickBalancedBatch(client, {
          lookId,
          niche,
          focus: String(b.focus || ''),
          customHooks: hasCustomHooksArg ? b.hooks.map(h => String(h || '').trim()).filter(Boolean) : null,
          maxVideos,
          kind: effectiveKind
        });
    const freshHooks = silentMode ? [] : (batch?.pickedPhrases || []);
    const recycled = Boolean(batch?.recycled);
    if (!silentMode && !freshHooks.length) {
      return res.status(409).json({ success: false, error: 'No quedan frases para el avatar: agregá ganchos nuevos en la carpeta Avatar.' });
    }
    // Cada video con otro encuadre, lugar y estilo (lo elegido en el panel o, en automático, rota según
    // cuántos videos ya se hicieron) para que el material no salga siempre igual.
    const videosDone = Math.floor(usedHooks.length / 3);
    const hooks = silentMode
      ? [{
        hook: 'Presencia silenciosa 10 s',
        phrases: [],
        roles: [],
        angle: b.angle || '',
        location: keepPhoto ? 'foto' : (b.location || ''),
        mood: b.mood || '',
        position: b.position === 'top' ? 'top' : b.position === 'center' ? 'center' : 'bottom',
        prompt: buildSilentPresencePrompt({
          angle: b.angle || '',
          language: b.language || client.avatarConfig?.language || 'es-AR',
          look: 'avatar',
          keepPhoto,
          keepOutfit,
          position: b.position === 'top' ? 'top' : b.position === 'center' ? 'center' : 'bottom'
        })
      }]
      : (batch?.groups || []).slice(0, maxVideos).map((g, gi) => {
        const scene = pickAvatarScene(videosDone + gi, { angle: b.angle, location: b.location, mood: b.mood, niche });
        return {
          hook: g.phrases.join(' | '),
          phrases: g.phrases,
          roles: g.roles,
          angle: scene.angle.id,
          location: keepPhoto ? 'foto' : scene.location.id,
          mood: scene.mood.id,
          prompt: buildAvatarVideoPrompt({
            angle: scene.angle,
            location: keepPhoto ? '' : scene.location,
            mood: scene.mood,
            closers: g.closers,
            roles: g.roles,
            hooks: g.phrases,
            businessName: client.businessName || client.name || '',
            niche,
            style: b.style || client.avatarConfig?.style || '',
            voiceStyle: b.voiceStyle || client.avatarConfig?.voiceStyle,
            language: b.language || client.avatarConfig?.language,
            voiceSeed: client.id,
            keepOutfit,
            keepPhoto
          })
        };
      });

    const outDir = path.join(DATA_DIR, 'avatar-tmp', client.id);
    fs.mkdirSync(outDir, { recursive: true });
    const photoPath = path.join(outDir, `ref-${Date.now().toString(36)}.jpg`);
    // Reservar el perfil antes de bajar la foto (hasta 15 s): si no, ganchos + cierres lanzaban dos bots al mismo Chrome.
    if (activeBrowsers.has(account.ownerId)) {
      return res.status(409).json({ success: false, error: 'El perfil de Chrome de este cliente está ocupado con otro bot. Probá en unos minutos.' });
    }
    activeBrowsers.set(account.ownerId, { status: 'gemini_avatar', startedAt: new Date().toISOString() });
    try {
      const loaded = await loadImageBufferFromRef(photoUrl, {
        clientUploadsDir: CLIENT_UPLOADS_DIR,
        mediaDir: path.join(__dirname, 'media')
      });
      if (!loaded.ok) throw new Error(loaded.error || 'No se pudo leer la foto');
      fs.writeFileSync(photoPath, loaded.buffer);
    } catch (err) {
      activeBrowsers.delete(account.ownerId);
      return res.status(400).json({ success: false, error: `No se pudo descargar la foto del avatar: ${err.message}` });
    }

    const jobFile = path.join(DATA_DIR, `avatar-job-${Date.now().toString(36)}.json`);
    try {
      fs.writeFileSync(jobFile, JSON.stringify({
        outDir,
        photoPath,
        clientName: client.businessName || client.igHandle || '',
        niche,
        pauseMinSec: 15,
        pauseMaxSec: 30,
        hooks
      }));
    } catch (err) {
      activeBrowsers.delete(account.ownerId);
      return res.status(500).json({ success: false, error: `No se pudo preparar el trabajo del avatar: ${err.message}` });
    }

    activeBrowsers.set(account.ownerId, { status: 'gemini_avatar', startedAt: new Date().toISOString() });
    const key = `${client.id}:gemini_avatar`;
    activeProcesses.set(key, {
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: silentMode
        ? [`🧑 Bot Gemini Avatar (presencia silenciosa 10 s) para ${client.businessName} (perfil ${account.label})...`]
        : [
          `🧑 Bot Gemini Avatar para ${client.businessName} (${hooks.length} video/s · ${formatTakeSummary(batch.plannedCounts)}, perfil ${account.label})...`,
          `📝 Frases: ${hooks.map(h => h.hook).join(' / ')}`,
          ...(recycled ? ['⚠️ No alcanzaban frases sin usar en algún rol: se reusa alguna vieja.'] : [])
        ]
    });

    const args = [
      path.join(__dirname, 'gemini-avatar-bot.mjs'),
      `--job=${jobFile}`,
      `--account=${igAccount}`
    ];
    const child = spawn('node', args, { cwd: __dirname, env: process.env });
    const proc = activeProcesses.get(key);
    if (proc) proc.pid = child.pid;
    let got = 0;
    let buf = '';
    const onLine = async (line) => {
      const v = line.match(/^VIDEO:(\{.*\})$/);
      if (v) {
        try {
          const info = JSON.parse(v[1]);
          // Un clip por frase (cortado en las pausas); en silentMode o si no hizo pausas, va el video entero
          const phrases = silentMode ? [] : String(info.hook || '').split(' | ').map(s => s.trim()).filter(Boolean);
          const parts = silentMode ? [] : await splitAvatarVideo(info.file, phrases).catch(() => []);
          const sourceId = `avsrc_${Date.now().toString(36)}`;
          const pieces = parts.length
            ? parts.map(p => ({ file: p.file, phrase: p.phrase, index: p.index }))
            : [{ file: info.file, phrase: '', index: -1 }];
          for (const piece of pieces) {
            await new Promise(r => setTimeout(r, 5)); // ids up_<ms> distintos para cada clip
            const buffer = fs.readFileSync(piece.file);
            let finalUrl = '';
            let provider = 'gemini-avatar';
            try {
              const cld = await uploadBase64ToCloudinary(buffer.toString('base64'), path.basename(piece.file), 'video');
              if (cld?.url) { finalUrl = cld.url; provider = 'cloudinary'; }
            } catch {}
            const fresh = readAgencyDB();
            const fc = (fresh.clients || []).find(c => c.id === client.id);
            if (!fc) break;
            const savedFile = saveRawClientUploadFile(fc.id, path.basename(piece.file), buffer);
            if (!finalUrl) finalUrl = savedFile.url;
            const result = registerAdminClientUpload({
              db: fresh,
              client: fc,
              finalUrl,
              filename: savedFile.filename,
              isVideo: true,
              notes: silentMode
                ? 'Presencia silenciosa 10 s (reutilizable)'
                : (piece.index >= 0 && piece.phrase
                    ? `Avatar frase ${piece.index + 1}/${pieces.length}: ${piece.phrase}`
                    : `Avatar sin cortar: ${info.hook}`).slice(0, 480),
              processingMode: 'edit',
              targetFormat: 'reel',
              groupId: 'folder_avatar',
              groupName: 'Avatar',
              sizeBytes: savedFile.sizeBytes,
              provider,
              autoCreateReel: false
            });
            const db2 = readAgencyDB();
            const c2 = (db2.clients || []).find(c => c.id === client.id);
            const up = (c2?.uploads || []).find(u => u.id === result.upload.id);
            if (up) {
              up.category = 'avatar';
              up.avatarLookId = lookId;
              up.aiGenerated = true;
              up.avatarPrompt = String(info.prompt || '').slice(0, 600);
              const jobHook = hooks.find(h => h.hook === info.hook);
              if (jobHook?.angle) up.avatarAngle = jobHook.angle;
              if (silentMode) {
                up.avatarRole = 'silent';
                up.reusable = true;
                up.isAvatarHook = false;
                up.sharedWardrobe = Boolean(forceWhiteShirt && !keepPhoto && !askedKeepOutfit);
                up.durationSec = 10;
                if (jobHook?.location) up.avatarLocation = jobHook.location;
                if (jobHook?.mood) up.avatarMood = jobHook.mood;
                if (jobHook?.position) up.avatarSilentPosition = jobHook.position;
              } else {
                up.isAvatarHook = true;
                up.avatarHook = String(piece.phrase || info.hook || '').slice(0, 200);
                if (jobHook?.location) up.avatarLocation = jobHook.location;
                if (jobHook?.mood) up.avatarMood = jobHook.mood;
                if (jobHook?.position) up.avatarSilentPosition = jobHook.position;
                if (piece.index < 0) {
                  up.avatarRole = 'unsplit';
                  up.avatarUnsplit = true;
                  up.avatarSourceId = sourceId;
                  up.avatarPhraseCount = phrases.length || null;
                } else {
                  const pieceRole = jobHook?.roles?.[piece.index]
                    || roleEsToAvatarRole(classifyAvatarPhraseRole(piece.phrase, niche));
                  up.avatarRole = pieceRole;
                  if (pieceRole === 'closer') {
                    const closer = findCloserByPhrase(piece.phrase);
                    up.avatarCloser = closer?.id || avatarPhraseFunction(piece.phrase, niche) || 'closer';
                    if (closer?.gesture) up.avatarCloserGesture = closer.gesture;
                  }
                  if (piece.phrase) {
                    // Clip de una sola frase: la Fábrica no lo vuelve a cortar y sabe qué dice
                    up.avatarPhrase = piece.phrase.slice(0, 200);
                    up.avatarPhraseIndex = piece.index;
                    up.avatarPhraseCount = pieces.length;
                    up.avatarSourceId = sourceId;
                    up.avatarUniversal = isUniversalAvatarHook(piece.phrase);
                  }
                }
              }
              saveAgencyDB(db2);
            }
            if (piece.file !== info.file) { try { fs.unlinkSync(piece.file); } catch {} }
          }
          try { fs.unlinkSync(info.file); } catch {}
          // Ganchos de este video → usados solo cuando se cortó en clips reales; en modo silencioso o sin cortar no se marcan
          if (!silentMode && parts.length > 0) {
            try {
              const db3 = readAgencyDB();
              const c3 = (db3.clients || []).find(c => c.id === client.id);
              if (c3) {
                c3.avatarConfig = c3.avatarConfig || {};
                c3.avatarConfig.usedHooks = markAvatarHooksUsed(c3.avatarConfig.usedHooks || [], phrases.length ? phrases : [info.hook]);
                avatarPhrases.recordUsedAvatarPhrases(client.id, phrases.length ? phrases : [info.hook]);
                saveAgencyDB(db3);
              }
            } catch {}
          }
          got++;
          appendLog(key, silentMode
            ? `⬇️ Avatar presencia silenciosa guardado en carpeta Avatar (reutilizable).`
            : parts.length
            ? `⬇️ Avatar ${got}/${hooks.length} cortado en ${parts.length} clips (uno por frase) en carpeta Avatar.`
            : `⬇️ Avatar ${got}/${hooks.length} guardado entero en carpeta Avatar (no encontré las pausas para cortarlo).`);
        } catch (e) {
          appendLog(key, `⚠️ No se pudo guardar un video Avatar: ${e.message}`);
        }
        return;
      }
      appendLog(key, line);
    };
    child.stdout.on('data', d => { buf += d.toString(); const lines = buf.split('\n'); buf = lines.pop() || ''; lines.map(l => l.trim()).filter(Boolean).forEach(onLine); });
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', code => {
      activeBrowsers.delete(account.ownerId);
      try { fs.unlinkSync(jobFile); } catch {}
      try { fs.unlinkSync(photoPath); } catch {}
      const p = activeProcesses.get(key);
      if (p) p.status = code === 0 || code === 3 ? 'completed' : 'error';
      // Avatar diario: la tanda cuenta solo si entregó videos (si no, se reintenta con espera)
      const dailyStartDay = avatarDaily.dailyRuns.get(client.id);
      if (dailyStartDay) {
        avatarDaily.dailyRuns.delete(client.id);
        avatarDaily.recordAvatarEnd(client.id, { got, code, today: dailyStartDay, error: String(p?.logs?.at?.(-1) || '').slice(0, 200) });
      }
      const d3 = readAgencyDB();
      const c3 = (d3.clients || []).find(c => c.id === client.id);
      if (c3) {
        addAdminNotification(d3, {
          clientId: c3.id,
          clientName: c3.businessName,
          type: 'gemini_avatar',
          message: code === 2
            ? `🔐 ${c3.businessName}: iniciá sesión en gemini.google.com con la cuenta de Google del cliente en su perfil de Chrome "${chromeProfile}" (dejé la pestaña abierta) y volvé a generar los Avatares.`
            : `🧑 ${c3.businessName}: ${got} video(s) Avatar de ~10 s (3 frases para cortar) generados y guardados en la carpeta Avatar.`
        });
        saveAgencyDB(d3);
      }
    });

    const startMessage = silentMode
      ? `🤫 Bot de Gemini iniciado: grabando presencia silenciosa de 10 s para ${client.businessName}.`
      : effectiveKind === 'balanced'
      ? `⚖️ Tanda equilibrada en marcha: ${formatTakeSummary(batch.plannedCounts)} (look actual: ${batch.currentCounts.gancho} ganchos · ${batch.currentCounts.conector} conectores · ${batch.currentCounts.cierre} cierres)`
      : effectiveKind === 'connectors'
      ? `🔗 Bot de Gemini iniciado: generando ${formatTakeSummary(batch.plannedCounts)} para ${client.businessName}.`
      : effectiveKind === 'closers'
      ? `👋 Bot de Gemini iniciado: generando ${formatTakeSummary(batch.plannedCounts)} para ${client.businessName}.`
      : `🪝 Bot de Gemini iniciado: generando ${formatTakeSummary(batch.plannedCounts)} para ${client.businessName}.`;
    res.json({
      success: true,
      started: true,
      kind: silentMode ? 'silent' : effectiveKind,
      hooksCount: hooks.length,
      ...(batch ? { plannedCounts: batch.plannedCounts, currentCounts: batch.currentCounts } : {}),
      account: account.label,
      message: startMessage
    });
  }

  // ── Sector «MI clon»: frases rioplatenses sin repetir (usa la foto del Avatar del cliente) ──
  app.get('/api/agency/clone-phrases', (req, res) => {
    // MI clon graba palabras: el listado es el banco de palabras (el campo sigue llamándose `phrases`).
    res.json({
      success: true,
      groups: CLONE_WORD_GROUPS.map(g => ({ key: g.key, label: g.label, phrases: g.words })),
      phrases: CLONE_WORD_GROUPS.flatMap(g => g.words)
    });
  });

  function applyCloneConfigPatch(client, body = {}) {
    const cur = client.cloneConfig || {};
    const customPhrases = Array.isArray(body.customPhrases)
      ? body.customPhrases.map(p => String(p || '').replace(/×/g, '').trim().slice(0, 140)).filter(Boolean).slice(0, 200)
      : (Array.isArray(cur.customPhrases) ? cur.customPhrases : []);
    // Frases del banco que el cliente sacó (no vuelven aunque el banco crezca)
    const removedPhrases = Array.isArray(body.removedPhrases)
      ? body.removedPhrases.map(p => String(p || '').trim().slice(0, 140)).filter(Boolean).slice(0, 300)
      : (Array.isArray(cur.removedPhrases) ? cur.removedPhrases : []);
    const usedPhrases = Array.isArray(body.usedPhrases)
      ? markClonePhrasesUsed([], body.usedPhrases)
      : (Array.isArray(cur.usedPhrases) ? cur.usedPhrases : []);
    client.cloneConfig = {
      voiceStyle: normalizeAvatarVoice(body.voiceStyle !== undefined ? body.voiceStyle : cur.voiceStyle),
      language: normalizeAvatarLanguage(body.language !== undefined ? body.language : cur.language),
      joinMode: normalizeCloneJoinMode(body.joinMode !== undefined ? body.joinMode : cur.joinMode),
      keepBackground: body.keepBackground !== undefined ? Boolean(body.keepBackground) : (cur.keepBackground !== false),
      toneNotes: body.toneNotes !== undefined ? String(body.toneNotes || '').trim().slice(0, 240) : (cur.toneNotes || ''),
      customPhrases,
      removedPhrases,
      usedPhrases,
      updatedAt: new Date().toISOString()
    };
    return client.cloneConfig;
  }

  app.put('/api/agency/admin/clients/:id/clone-config', async (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const cloneConfig = applyCloneConfigPatch(client, req.body || {});
    saveAgencyDB(db);
    res.json({ success: true, cloneConfig, client: sanitizeClientForPublic(client) });
  });

  app.post('/api/agency/admin/clients/:id/clone/generate', cloneGenerateHandler);
  async function cloneGenerateHandler(req, res) {
    const r = await startCloneGeneration(req.params.id, req.body || {});
    res.status(r.status).json(r.body);
  }

  /**
   * Arranca una toma de MI clon (hasta 3 frases) en Gemini con el perfil de Chrome del cliente.
   * Devuelve { status, body } para la respuesta HTTP; `opts.onDone({ savedClips, error })` avisa al terminar.
   * `opts.force` deja volver a crear frases ya marcadas como creadas (una charla cuyo clip se borró).
   */
  async function startCloneGeneration(clientId, body = {}, opts = {}) {
    const onDone = typeof opts.onDone === 'function' ? opts.onDone : () => {};
    // 'avatar': toma de una charla del Avatar → remera blanca y clips guardados en la carpeta Avatar.
    const look = normalizeTalkLook(opts.look);
    // 'palabra': tanda de 6 palabras sueltas de MI clon (el botón «Grabar próximas palabras» y los textos libres).
    // 'frase': tomas de 3 frases (charlas del Avatar y charlas viejas de MI clon, que mandan su propia lista).
    const ownList = Array.isArray(body?.phrases) && body.phrases.length > 0;
    // El botón de MI clon manda su listado de palabras con `unit: 'palabra'`.
    const askedUnit = opts.unit || body?.unit;
    const unit = askedUnit === 'palabra' || (askedUnit !== 'frase' && look === 'clon' && !ownList) ? 'palabra' : 'frase';
    const db0 = readAgencyDB();
    const client0 = (db0.clients || []).find(c => c.id === clientId);
    if (!client0) return { status: 404, body: { success: false, error: 'Cliente no encontrado' } };

    const igAccount = String(client0.igHandle || '').replace(/^@/, '').trim();
    if (!igAccount) {
      return { status: 409, body: { success: false, error: 'El cliente no tiene @usuario de Instagram: lo necesito para abrir su perfil de Chrome (KS-usuario).' } };
    }
    // Reservar el perfil de forma atómica ANTES de cualquier await/import/fetch/spawn para evitar carreras.
    if (activeBrowsers.has(clientId)) {
      return { status: 409, body: { success: false, error: 'El perfil de Chrome de este cliente está ocupado con otro bot. Probá en unos minutos.' } };
    }
    activeBrowsers.set(clientId, { status: 'mi_clon', startedAt: new Date().toISOString() });

    const outDir = path.join(DATA_DIR, 'mi-clon-tmp', `${clientId}-${Date.now().toString(36)}`);
    const releaseEarly = () => {
      activeBrowsers.delete(clientId);
      try { fs.rmSync(outDir, { recursive: true, force: true }); } catch {}
    };

    let db, client, b, photoUrl, freshPhrases, chromeProfile, account, cloneConfig, forceWhiteShirt;
    try {
      const { chromeProfileNameFor } = await import('./chrome-profiles.mjs');
      db = readAgencyDB();
      client = (db.clients || []).find(c => c.id === clientId);
      if (!client) {
        releaseEarly();
        return { status: 404, body: { success: false, error: 'Cliente no encontrado' } };
      }
      b = body || {};
      forceWhiteShirt = b.forceWhiteShirt !== undefined ? Boolean(b.forceWhiteShirt) : Boolean(client.avatarConfig?.forceWhiteShirt);
      // Usa siempre la foto real del Avatar; si no tiene o es un logo, crea un avatar predeterminado automático.
      const ensured = await ensureClientAvatarPhoto({
        client,
        clientUploadsDir: CLIENT_UPLOADS_DIR,
        mediaDir: path.join(__dirname, 'media'),
        uploadFn: uploadBase64ToCloudinary
      });
      if (!ensured.ok || !ensured.photoUrl) {
        releaseEarly();
        return { status: 400, body: { success: false, error: ensured.error || 'No se pudo obtener ni crear una foto de Avatar para usar en MI clon.' } };
      }
      photoUrl = ensured.photoUrl;
      if (ensured.generated) {
        addAdminNotification(db, {
          clientId: client.id,
          clientName: client.businessName,
          type: 'mi_clon',
          message: `🧑 Se creó automáticamente un avatar predeterminado para ${client.businessName} (@${client.igHandle}) porque no tenía una foto personal real.`
        });
      }
      // Sin lista propia, MI clon graba las próximas palabras del banco que todavía no grabó.
      const candidates = Array.isArray(b.phrases) && b.phrases.length
        ? b.phrases.map(p => String(p || '').replace(/×/g, '').trim()).filter(Boolean)
        : cloneActiveWords(client.cloneConfig);
      const usedPhrases = opts.force ? [] : (Array.isArray(client.cloneConfig?.usedPhrases) ? client.cloneConfig.usedPhrases : []);
      freshPhrases = pickUnusedClonePhrases(unit === 'palabra' ? candidates.filter(isCloneWordUnit) : candidates, usedPhrases, unit === 'palabra' ? CLONE_WORDS_PER_TAKE : 3);
      if (!freshPhrases.length) {
        releaseEarly();
        return { status: 409, body: { success: false, error: unit === 'palabra'
          ? 'Ya se grabaron todas las palabras del listado de MI clon. Agregá palabras nuevas o escribí un texto para que grabe solas las que falten.'
          : 'Ya se crearon todas las frases del listado de MI clon. Agregá frases nuevas para seguir generando.' } };
      }
      chromeProfile = client.chromeProfile?.name || chromeProfileNameFor(client);
      account = { ownerId: client.id, label: `Chrome ${chromeProfile}` };
      cloneConfig = applyCloneConfigPatch(client, {
        voiceStyle: b.voiceStyle,
        language: b.language,
        joinMode: b.joinMode,
        keepBackground: b.keepBackground,
        toneNotes: b.toneNotes
      });
      saveAgencyDB(db);
    } catch (err) {
      releaseEarly();
      return { status: 500, body: { success: false, error: `No se pudo preparar MI clon: ${err.message}` } };
    }

    const hooks = [{
      index: 0,
      hook: freshPhrases.join(' | '),
      phrases: freshPhrases,
      prompt: buildCloneVideoPrompt({
        phrases: freshPhrases,
        voiceStyle: cloneConfig.voiceStyle,
        language: cloneConfig.language,
        keepBackground: cloneConfig.keepBackground,
        toneNotes: cloneConfig.toneNotes,
        voiceSeed: clientId,
        // Las charlas mandan un ángulo fijo (todas sus tomas iguales); si no, cada toma rota de encuadre.
        // Las palabras van siempre en el mismo plano medio: un texto une palabras de tomas distintas.
        angle: unit === 'palabra' ? null : (findAvatarAngle(b.angle) || pickAvatarAngle(Math.floor((client.cloneConfig?.usedPhrases?.length || 0) / 3))),
        look,
        unit,
        matchAvatarWardrobe: forceWhiteShirt
      })
    }];

    const photoPath = path.join(outDir, `ref-${Date.now().toString(36)}.jpg`);
    try {
      fs.mkdirSync(outDir, { recursive: true });
      const loaded = await loadImageBufferFromRef(photoUrl, {
        clientUploadsDir: CLIENT_UPLOADS_DIR,
        mediaDir: path.join(__dirname, 'media')
      });
      if (!loaded.ok) throw new Error(loaded.error || 'No se pudo leer la foto');
      fs.writeFileSync(photoPath, loaded.buffer);
    } catch (err) {
      releaseEarly();
      return { status: 400, body: { success: false, error: `No se pudo descargar la foto del Avatar: ${err.message}` } };
    }

    const jobFile = path.join(outDir, `clone-job-${Date.now().toString(36)}.json`);
    try {
      fs.writeFileSync(jobFile, JSON.stringify({
        outDir,
        photoPath,
        clientName: client.businessName || client.igHandle || '',
        niche: 'general',
        pauseMinSec: 15,
        pauseMaxSec: 25,
        hooks
      }));
    } catch (err) {
      releaseEarly();
      return { status: 500, body: { success: false, error: `No se pudo preparar el job de MI clon: ${err.message}` } };
    }

    const key = `${client.id}:mi_clon`;
    activeProcesses.set(key, {
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [
        `🧬 MI clon iniciado para ${client.businessName} (${freshPhrases.length} frase(s) sin crear, perfil ${account.label})...`,
        `🗣️ Frases: ${freshPhrases.join(' | ')}`
      ]
    });

    const args = [
      path.join(__dirname, 'gemini-avatar-bot.mjs'),
      `--job=${jobFile}`,
      `--account=${igAccount}`
    ];
    let child;
    try {
      child = spawn('node', args, { cwd: __dirname, env: process.env });
    } catch (err) {
      appendLog(key, `❌ Error al lanzar MI clon: ${err.message}`);
      const p = activeProcesses.get(key);
      if (p) p.status = 'error';
      releaseEarly();
      return { status: 500, body: { success: false, error: `No se pudo iniciar el proceso de MI clon: ${err.message}` } };
    }
    const proc = activeProcesses.get(key);
    if (proc) proc.pid = child.pid;
    let settled = false;
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      appendLog(key, `❌ Error de proceso en MI clon: ${err.message}`);
      const p = activeProcesses.get(key);
      if (p) p.status = 'error';
      releaseEarly();
      onDone({ savedClips: 0, error: err.message });
    });
    const collected = [];
    let buf = '';
    const onLine = (line) => {
      const v = line.match(/^VIDEO:(\{.*\})$/);
      if (v) {
        try {
          const info = JSON.parse(v[1]);
          collected.push({ file: info.file, phrases: freshPhrases });
          appendLog(key, `⬇️ Toma de MI clon descargada (${freshPhrases.length} frase/s).`);
        } catch (e) {
          appendLog(key, `⚠️ No se pudo leer toma descargada: ${e.message}`);
        }
        return;
      }
      appendLog(key, line);
    };
    child.stdout.on('data', d => { buf += d.toString(); const lines = buf.split('\n'); buf = lines.pop() || ''; lines.map(l => l.trim()).filter(Boolean).forEach(onLine); });
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', async (code) => {
      if (settled) return;
      settled = true;
      if (buf.trim()) onLine(buf.trim());
      let savedClips = 0;
      let doneError = '';
      try {
        const createdPhrases = [];
        if (collected.length) {
          if (code !== 0) {
            appendLog(key, `⚠️ El bot terminó con código ${code}, pero se descargó la toma; corto y guardo los clips.`);
          }
          const item = collected[0];
          const parts = await splitCloneVideoToClips({
            file: item.file,
            phrases: item.phrases,
            outDir: path.join(outDir, 'clips'),
            // Una palabra sola («vos») dura menos que los 0,8 s mínimos de una frase.
            ...(unit === 'palabra' ? { minSeg: 0.3 } : {})
          });
          const sourceId = `clonsrc_${Date.now().toString(36)}`;
          for (const piece of parts) {
            await new Promise(r => setTimeout(r, 5));
            const buffer = fs.readFileSync(piece.file);
            let finalUrl = '';
            let provider = 'mi-clon';
            try {
              const cld = await uploadBase64ToCloudinary(buffer.toString('base64'), path.basename(piece.file), 'video');
              if (cld?.url) { finalUrl = cld.url; provider = 'cloudinary'; }
            } catch {}
            const fresh = readAgencyDB();
            const fc = (fresh.clients || []).find(c => c.id === client.id);
            if (!fc) break;
            const savedFile = saveRawClientUploadFile(fc.id, path.basename(piece.file), buffer);
            if (!finalUrl) finalUrl = savedFile.url;
            const phraseLabel = piece.phrase || item.phrases.join(' | ');
            const result = registerAdminClientUpload({
              db: fresh,
              client: fc,
              finalUrl,
              filename: savedFile.filename,
              isVideo: true,
              notes: `${look === 'avatar' ? 'Charla del Avatar' : 'MI clon'} frase ${piece.index + 1}/${parts.length}: ${phraseLabel}`.slice(0, 480),
              processingMode: 'edit',
              targetFormat: 'reel',
              // Solo las palabras sueltas quedan en MI clon; las frases (charlas viejas del clon) van con lo viejo a Avatar.
              groupId: look === 'avatar' || unit === 'frase' ? 'folder_avatar' : 'folder_mi_clon',
              groupName: look === 'avatar' || unit === 'frase' ? 'Avatar' : 'MI clon',
              sizeBytes: savedFile.sizeBytes,
              provider,
              autoCreateReel: false
            });
            const db2 = readAgencyDB();
            const c2 = (db2.clients || []).find(c => c.id === client.id);
            const up = (c2?.uploads || []).find(u => u.id === result.upload.id);
            if (up) {
              if (look === 'avatar') {
                // Frase suelta del Avatar: la usan las charlas, el resto del Avatar y los directores de la Fábrica.
                up.category = 'avatar';
                up.isAvatarHook = true;
                up.avatarTalkClip = true;
                const single = !phraseLabel.includes(' | ');
                if (single) up.avatarPhrase = phraseLabel.slice(0, 200);
                up.avatarPhraseIndex = piece.index;
                up.avatarPhraseCount = parts.length;
                up.avatarSourceId = sourceId;
                up.avatarLookId = forceWhiteShirt ? (ensureWhiteLook(c2), WHITE_LOOK_ID) : ensureLookForPhoto(c2, photoUrl);
                up.sharedWardrobe = Boolean(forceWhiteShirt);
              } else if (unit === 'frase') {
                up.category = 'avatar';
                up.isCloneVideo = true;
                up.sharedWardrobe = Boolean(forceWhiteShirt);
                up.avatarLookId = forceWhiteShirt ? (ensureWhiteLook(c2), WHITE_LOOK_ID) : ensureLookForPhoto(c2, photoUrl);
              } else {
                up.category = 'mi_clon';
                up.isCloneVideo = true;
                up.sharedWardrobe = Boolean(forceWhiteShirt);
              }
              up.cloneType = 'clip';
              up.cloneUnit = unit;
              up.clonePhrase = phraseLabel.slice(0, 200);
              up.clonePhraseIndex = piece.index;
              up.clonePhraseCount = parts.length;
              up.cloneSourceId = sourceId;
              up.durationSec = piece.durationSec;
              up.aiGenerated = true;
              saveAgencyDB(db2);
            }
            savedClips++;
            if (piece.phrase && !piece.phrase.includes(' | ')) createdPhrases.push(piece.phrase);
          }
          // Marcar frases como creadas solo si efectivamente se guardó al menos 1 clip
          if (savedClips > 0) {
            const unsplitFull = parts.length === 1 && freshPhrases.length > 1;
            const toMark = createdPhrases.length ? createdPhrases : freshPhrases;
            const db3 = readAgencyDB();
            const c3 = (db3.clients || []).find(c => c.id === client.id);
            if (c3) {
              if (look === 'avatar') {
                // Frases de una charla del Avatar: cuentan como ganchos ya grabados (no las vuelve a ofrecer
                // la generación del Avatar) y no tocan la lista de MI clon.
                if (createdPhrases.length) {
                  c3.avatarConfig = c3.avatarConfig || {};
                  c3.avatarConfig.usedHooks = markAvatarHooksUsed(c3.avatarConfig.usedHooks || [], createdPhrases);
                  avatarPhrases.recordUsedAvatarPhrases(c3.id, createdPhrases);
                }
              } else if (!(unit === 'palabra' && unsplitFull)) {
                // Una toma de palabras sin cortar no sirve para unir: esas palabras quedan para regrabar.
                c3.cloneConfig = c3.cloneConfig || {};
                c3.cloneConfig.usedPhrases = markClonePhrasesUsed(c3.cloneConfig.usedPhrases || [], toMark);
                c3.cloneConfig.updatedAt = new Date().toISOString();
              }
              addAdminNotification(db3, {
                clientId: c3.id,
                clientName: c3.businessName,
                type: 'mi_clon',
                message: unsplitFull
                  ? `🧬 ${c3.businessName}: toma de MI clon guardada entera (no se detectaron pausas para cortar); las ${toMark.length} frases se marcaron como creadas.`
                  : `🧬 ${c3.businessName}: ${savedClips} clip(s) de MI clon listos y frases marcadas como creadas.`
              });
              saveAgencyDB(db3);
            }
            appendLog(key, unsplitFull
              ? `✅ Toma de MI clon guardada entera (sin pausas detectadas) y ${toMark.length} frases marcadas como creadas.`
              : `✅ ${savedClips} clip(s) de MI clon guardados y frases marcadas como creadas.`);
          } else {
            appendLog(key, '⚠️ No se pudo guardar ningún clip de MI clon; no se marcaron frases como creadas.');
          }
        } else if (code === 2) {
          const d3 = readAgencyDB();
          const c3 = (d3.clients || []).find(c => c.id === client.id);
          if (c3) {
            addAdminNotification(d3, {
              clientId: c3.id,
              clientName: c3.businessName,
              type: 'mi_clon',
              message: `🔐 ${c3.businessName}: iniciá sesión en gemini.google.com en su perfil "${chromeProfile}" (pestaña abierta) y volvé a generar en MI clon.`
            });
            saveAgencyDB(d3);
          }
        }
        const p = activeProcesses.get(key);
        if (p) p.status = savedClips > 0 ? 'completed' : 'error';
        if (!savedClips) doneError = code === 2 ? 'Gemini pide iniciar sesión en el perfil de Chrome del cliente.' : `La toma no llegó a guardarse (código ${code}).`;
      } catch (err) {
        appendLog(key, `⚠️ Error procesando clips de MI clon: ${err.message}`);
        const p = activeProcesses.get(key);
        if (p) p.status = 'error';
        doneError = err.message;
      } finally {
        releaseEarly();
        onDone({ savedClips, error: doneError });
      }
    });

    return { status: 200, body: {
      success: true,
      started: true,
      phrases: freshPhrases,
      phrasesCount: freshPhrases.length,
      account: account.label,
      message: `🧬 MI clon iniciado: generando ${freshPhrases.length} frase(s) nueva(s) con la foto del Avatar desde ${account.label}.`
    } };
  }

  app.post('/api/agency/admin/clients/:id/clone/compose', async (req, res) => {
    const r = await composeCloneUploads(req.params.id, req.body || {});
    res.status(r.status).json(r.body);
  });

  /**
   * Une clips de MI clon (en el orden de `uploadIds`; pueden repetirse, ej. el mismo conector dos veces)
   * en un video completo. `b.talkId`/`b.title` lo dejan asociado a una charla larga. Devuelve { status, body }.
   */
  async function composeCloneUploads(clientId, b = {}) {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return { status: 404, body: { success: false, error: 'Cliente no encontrado' } };

    // 130: un texto de MI clon llega a 120 palabras.
    const uploadIds = (Array.isArray(b.uploadIds) ? b.uploadIds : []).map(id => String(id || '').trim()).filter(Boolean).slice(0, 130);
    if (new Set(uploadIds).size < 2) {
      return { status: 400, body: { success: false, error: 'Elegí al menos 2 clips distintos de MI clon para unir en un video completo.' } };
    }
    const joinMode = normalizeCloneJoinMode(b.joinMode || client.cloneConfig?.joinMode || 'dinamico');
    const isAvatarClip = (u) => Boolean(isAvatarTalkClip(u) || ((u.isAvatarHook || u.category === 'avatar' || u.groupId === 'folder_avatar') && !u.cloneLegacy && u.cloneType !== 'complete'));
    const selected = uploadIds
      .map(id => (client.uploads || []).find(u => u.id === id && u.status !== 'trashed' && u.cloneType !== 'complete' && (u.groupId === 'folder_mi_clon' || u.category === 'mi_clon' || u.isCloneVideo || isAvatarClip(u))))
      .filter(Boolean);
    // El video unido va a la carpeta Avatar si es de una charla del Avatar o si todos sus clips son del Avatar.
    // Cada video sale de un solo grupo: Avatar/compartidos (remera blanca), clips viejos del clon o palabras sueltas sin remera unificada.
    const isSharedClip = (u) => Boolean(isAvatarClip(u) || (u.sharedWardrobe === true && !u.cloneLegacy));
    const groupOf = (u) => (isSharedClip(u) ? 'shared' : u.cloneLegacy ? 'legacy' : 'palabra');
    if (new Set(selected.map(groupOf)).size > 1) {
      return { status: 400, body: { success: false, error: 'No mezcles clips del Avatar/remera blanca, clips viejos del clon y palabras sueltas viejas en un mismo video: elegí de un solo grupo.' } };
    }
    // Y de un solo look (misma ropa). «Sin look» cuenta como grupo aparte: no se une con clips de un look.
    // (Los clips de charla del Avatar sin look y los clips nuevos con sharedWardrobe salieron con remera blanca.)
    const lookKeyOf = (u) => u.avatarLookId || ((isAvatarTalkClip(u) || (u.sharedWardrobe === true && !u.cloneLegacy)) ? WHITE_LOOK_ID : '');
    if (new Set(selected.map(lookKeyOf)).size > 1) {
      return { status: 400, body: { success: false, error: 'No mezcles looks: elegí clips con la misma ropa.' } };
    }
    const avatarLook = selected.every(isAvatarClip);
    const sharedLook = !avatarLook && selected.every(isSharedClip);
    // Clips viejos de MI clon (frases, ya en la carpeta Avatar): el video unido también va a Avatar, marcado viejo.
    const legacy = !avatarLook && !sharedLook && selected.every(u => u.cloneLegacy);
    const toAvatar = avatarLook || legacy;
    if (new Set(selected.map(u => u.id)).size < 2) {
      return { status: 400, body: { success: false, error: 'No encontré suficientes clips individuales válidos de MI clon para unir.' } };
    }

    const tmpDir = path.join(DATA_DIR, 'mi-clon-compose', `${client.id}-${Date.now().toString(36)}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      const clientDir = path.resolve(CLIENT_UPLOADS_DIR, client.id);
      const clipFiles = [];
      for (let i = 0; i < selected.length; i++) {
        const u = selected[i];
        let file = '';
        if (u.filename) {
          const candidate = path.resolve(clientDir, path.basename(String(u.filename)));
          if (candidate.startsWith(clientDir + path.sep) && fs.existsSync(candidate)) {
            file = candidate;
          }
        }
        if (!file && /^https?:\/\//i.test(u.url || '')) {
          let parsedUrl;
          try { parsedUrl = new URL(u.url); } catch { throw new Error('URL de clip inválida.'); }
          if (!MEDIA_PROXY_HOSTS.test(parsedUrl.hostname)) {
            throw new Error(`Host no permitido para descargar clip (${parsedUrl.hostname}).`);
          }
          const r = await fetch(parsedUrl.toString(), { signal: AbortSignal.timeout(60_000) });
          if (!r.ok) throw new Error(`No pude descargar uno de los clips (HTTP ${r.status}).`);
          const ctype = String(r.headers.get('content-type') || '').toLowerCase();
          if (ctype && !ctype.startsWith('video/') && !ctype.startsWith('application/octet-stream')) {
            throw new Error(`Tipo de archivo inválido para clip (${ctype}).`);
          }
          const MAX_COMPOSE_BYTES = 80 * 1024 * 1024;
          const cl = Number(r.headers.get('content-length') || 0);
          if (cl > MAX_COMPOSE_BYTES) throw new Error('Uno de los clips excede 80 MB.');
          const clipBuf = Buffer.from(await r.arrayBuffer());
          if (clipBuf.length > MAX_COMPOSE_BYTES) throw new Error('Uno de los clips excede 80 MB.');
          const dl = path.join(tmpDir, `in-${i}.mp4`);
          fs.writeFileSync(dl, clipBuf);
          file = dl;
        }
        if (!file) throw new Error(`No encontré el archivo de uno de los clips (${u.clonePhrase || u.id}).`);
        clipFiles.push(file);
      }

      const outFile = path.join(tmpDir, `mi-clon-completo-${Date.now().toString(36)}.mp4`);
      const joined = await joinCloneClipFiles({
        clipFiles,
        outFile,
        joinMode,
        workDir: path.join(tmpDir, 'work'),
        apiKey: geminiKey(),
        takeKeys: selected.map(u => takeKeyOf(u)),
        cachedFramings: selected.map(u => u.framing || null)
      });

      const buffer = fs.readFileSync(joined.outFile);
      let finalUrl = '';
      let provider = 'mi-clon';
      try {
        const cld = await uploadBase64ToCloudinary(buffer.toString('base64'), path.basename(joined.outFile), 'video');
        if (cld?.url) { finalUrl = cld.url; provider = 'cloudinary'; }
      } catch {}

      const fresh = readAgencyDB();
      const fc = (fresh.clients || []).find(c => c.id === client.id);
      if (!fc) return { status: 404, body: { success: false, error: 'Cliente no encontrado al guardar el video.' } };
      const savedFile = saveRawClientUploadFile(fc.id, path.basename(joined.outFile), buffer);
      if (!finalUrl) finalUrl = savedFile.url;
      const scriptJoined = selected.map(u => clipPhraseText(u).split(' | ').join(' ')).filter(Boolean).join(' ');
      const talkTitle = String(b.title || '').trim().slice(0, 120);
      const result = registerAdminClientUpload({
        db: fresh,
        client: fc,
        finalUrl,
        filename: savedFile.filename,
        isVideo: true,
        notes: `${avatarLook ? 'Charla del Avatar' : 'MI clon'}${talkTitle ? ` «${talkTitle}»` : ''} (${joined.clipCount} clips · ${joinMode}): ${scriptJoined}`.slice(0, 480),
        processingMode: 'edit',
        targetFormat: 'reel',
        groupId: toAvatar ? 'folder_avatar' : 'folder_mi_clon',
        groupName: toAvatar ? 'Avatar' : 'MI clon',
        sizeBytes: savedFile.sizeBytes,
        provider,
        autoCreateReel: false
      });
      const db2 = readAgencyDB();
      const c2 = (db2.clients || []).find(c => c.id === client.id);
      const up = (c2?.uploads || []).find(u => u.id === result.upload.id);
      // Guarda el encuadre medido una sola vez por toma para todos sus clips hermanos.
      const freshComposeFraming = joined.framing?.measurementsByTake || {};
      if (c2 && Object.keys(freshComposeFraming).length) {
        for (const u of c2.uploads || []) {
          const tk = takeKeyOf(u);
          if (tk && freshComposeFraming[tk] && !u.framing) u.framing = freshComposeFraming[tk];
        }
      }
      if (up) {
        if (toAvatar) {
          // Video largo terminado: está en la carpeta Avatar pero no es una frase suelta (sin avatarPhrase ni isAvatarHook).
          up.category = 'avatar';
          up.avatarTalkVideo = true;
          if (legacy) { up.cloneLegacy = true; up.isCloneVideo = true; }
          else if (avatarLook && selected.every(x => x.sharedWardrobe === true || x.avatarLookId === WHITE_LOOK_ID)) up.sharedWardrobe = true;
        } else {
          up.category = 'mi_clon';
          up.isCloneVideo = true;
          // Video unido de palabras sueltas (o compartido Avatar + MI clon): es de MI clon (la migración de lo viejo no lo toca).
          up.cloneUnit = 'palabra';
          if (sharedLook && selected.every(x => x.sharedWardrobe === true || x.avatarLookId === WHITE_LOOK_ID)) up.sharedWardrobe = true;
        }
        up.cloneType = 'complete';
        up.cloneScript = scriptJoined.slice(0, 1500);
        up.cloneJoinMode = joinMode;
        up.cloneClipCount = joined.clipCount;
        up.durationSec = joined.durationSec;
        up.aiGenerated = true;
        if (b.talkId) up.cloneTalkId = String(b.talkId).slice(0, 60);
        if (talkTitle) up.cloneTalkTitle = talkTitle;
        saveAgencyDB(db2);
      }
      return { status: 200, body: { success: true, upload: up || result.upload, clipCount: joined.clipCount, durationSec: joined.durationSec } };
    } catch (err) {
      return { status: 500, body: { success: false, error: `No se pudo unir el video de MI clon: ${err.message}` } };
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  }

  // ── Charlas largas de MI clon ──────────────────────────────────────────────
  // Un guion de muchas frases: se generan solas las que no tienen clip (de a 3 por toma) y después
  // se unen en orden en un único video largo, que la Fábrica de Reels abre para sumarle subtítulos y apoyo.
  const cloneTalkRuns = new Map(); // clientId -> talkId en curso
  // Una vez al arrancar: lo que MI clon grabó cuando eran frases pasa a la carpeta Avatar (MI clon queda para palabras).
  try {
    const db = readAgencyDB();
    let moved = 0;
    for (const c of db.clients || []) moved += migrateLegacyCloneUploads(c);
    if (moved) { saveAgencyDB(db); console.log(`[CLON] ${moved} video(s) viejos de MI clon pasados a la carpeta Avatar.`); }
  } catch (err) {
    console.warn(`[CLON] No se pudieron pasar los videos viejos de MI clon a Avatar: ${err.message}`);
  }

  // ── Looks (vestuarios) del Avatar: cada clip tiene un look y nada que una clips mezcla looks ──
  const looksRuns = new Set(); // clientId clasificando
  const uploadFileOf = (clientId) => {
    const dir = path.resolve(CLIENT_UPLOADS_DIR, clientId);
    return (u) => {
      const name = path.basename(String(u?.filename || ''));
      if (!name) return '';
      const f = path.resolve(dir, name);
      return f.startsWith(dir + path.sep) && fs.existsSync(f) ? f : '';
    };
  };
  const looksView = (client) => {
    const looks = normalizeLooks(client.avatarConfig?.looks);
    const vids = (client.uploads || []).filter(isAvatarFolderVideo);
    return {
      looks: looks.map(l => ({ ...l, count: vids.filter(u => u.avatarLookId === l.id).length })),
      unassigned: vids.filter(u => !u.avatarLookId).length,
      classifying: looksRuns.has(client.id)
    };
  };

  /**
   * Portada de un look en Cloudinary (como los videos): una url local /agency-uploads/ pide login al puente y el
   * panel la mostraba rota. Si Cloudinary falla queda la local (igual sirve para generar videos en la PC).
   */
  async function publicLookCover(clientId, buffer, name) {
    const up = await uploadBase64ToCloudinary(buffer.toString('base64'), name).catch(() => null);
    return up?.url || saveRawClientUploadFile(clientId, name, buffer)?.url || '';
  }
  /** Pasa a Cloudinary las portadas de looks que quedaron como archivo local. */
  async function publishLocalLookCovers() {
    const db = readAgencyDB();
    const fixes = [];
    for (const c of db.clients || []) {
      for (const l of normalizeLooks(c.avatarConfig?.looks)) {
        if (!l.photoUrl.startsWith('/agency-uploads/')) continue;
        const f = path.resolve(CLIENT_UPLOADS_DIR, decodeURIComponent(l.photoUrl.slice('/agency-uploads/'.length)));
        if (!f.startsWith(path.resolve(CLIENT_UPLOADS_DIR) + path.sep) || !fs.existsSync(f)) continue;
        const up = await uploadBase64ToCloudinary(fs.readFileSync(f).toString('base64'), path.basename(f)).catch(() => null);
        if (up?.url) fixes.push({ clientId: c.id, lookId: l.id, url: up.url });
      }
    }
    if (!fixes.length) return 0;
    const db2 = readAgencyDB();
    for (const fx of fixes) {
      const c = (db2.clients || []).find(x => x.id === fx.clientId);
      const looks = normalizeLooks(c?.avatarConfig?.looks);
      const l = looks.find(x => x.id === fx.lookId);
      if (l) { l.photoUrl = fx.url; c.avatarConfig = { ...(c.avatarConfig || {}), looks }; }
    }
    saveAgencyDB(db2);
    console.log(`[AVATAR] Looks: ${fixes.length} portada(s) subidas a Cloudinary.`);
    return fixes.length;
  }

  /** Clasifica con Gemini los clips sin look (por tandas de 24 tomas). Guarda releyendo la base. */
  async function runLooksClassification(clientId) {
    if (looksRuns.has(clientId)) return { started: false };
    const apiKey = geminiKey();
    if (!apiKey) throw new Error('Falta la clave de Gemini para ordenar los looks.');
    looksRuns.add(clientId);
    let total = 0;
    try {
      for (let round = 0; round < 10; round++) {
        const db = readAgencyDB();
        const client = (db.clients || []).find(c => c.id === clientId);
        if (!client) break;
        const work = JSON.parse(JSON.stringify({ avatarConfig: client.avatarConfig || {}, uploads: client.uploads || [] }));
        const { marked } = await classifyClientLooks(work, {
          apiKey,
          fileOf: uploadFileOf(clientId),
          saveCover: (buffer, name) => publicLookCover(clientId, buffer, name),
          tmpDir: path.join(DATA_DIR, 'avatar-tmp', clientId, 'looks')
        });
        if (!marked) break;
        total += marked;
        // Guardar sobre la base fresca: solo looks y avatarLookId (lo demás pudo cambiar mientras Gemini pensaba).
        const db2 = readAgencyDB();
        const c2 = (db2.clients || []).find(c => c.id === clientId);
        if (!c2) break;
        // Mezclar: se suman los looks nuevos sin pisar los de la base (un renombre hecho mientras tanto se respeta).
        const freshLooks = normalizeLooks(c2.avatarConfig?.looks);
        for (const l of work.avatarConfig.looks || []) if (!freshLooks.some(x => x.id === l.id)) freshLooks.push(l);
        c2.avatarConfig = { ...(c2.avatarConfig || {}), looks: normalizeLooks(freshLooks) };
        const lookOf = new Map(work.uploads.filter(u => u.avatarLookId).map(u => [u.id, u.avatarLookId]));
        for (const u of c2.uploads || []) if (!u.avatarLookId && lookOf.has(u.id)) u.avatarLookId = lookOf.get(u.id);
        saveAgencyDB(db2);
      }
    } finally {
      looksRuns.delete(clientId);
    }
    if (total) console.log(`[AVATAR] Looks: ${total} clip(s) ordenados para ${clientId}.`);
    return { started: true, marked: total };
  }

  app.get('/api/agency/admin/clients/:id/avatar/looks', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, ...looksView(client) });
  });

  app.post('/api/agency/admin/clients/:id/avatar/looks/classify', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (looksRuns.has(client.id)) return res.json({ success: true, running: true, ...looksView(client) });
    if (!geminiKey()) return res.status(400).json({ success: false, error: 'Falta la clave de Gemini para ordenar los looks.' });
    runLooksClassification(client.id).catch(err => console.warn(`[AVATAR] Looks: ${err.message}`));
    res.json({ success: true, running: true, ...looksView(client), classifying: true });
  });

  app.put('/api/agency/admin/clients/:id/avatar/looks/:lookId', (req, res) => {
    const hasName = req.body && Object.prototype.hasOwnProperty.call(req.body, 'name');
    const hasDisabled = req.body && Object.prototype.hasOwnProperty.call(req.body, 'disabled');
    const name = hasName ? String(req.body.name || '').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    if (hasName && !name) return res.status(400).json({ success: false, error: 'Poné un nombre para el look.' });
    if (!hasName && !hasDisabled) return res.status(400).json({ success: false, error: 'Nada para actualizar en el look.' });
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const looks = normalizeLooks(client.avatarConfig?.looks);
    const look = looks.find(l => l.id === req.params.lookId);
    if (!look) return res.status(404).json({ success: false, error: 'Ese look no existe.' });
    if (hasName) look.name = name;
    if (hasDisabled) look.disabled = Boolean(req.body.disabled);
    client.avatarConfig = { ...(client.avatarConfig || {}), looks };
    saveAgencyDB(db);
    res.json({ success: true, ...looksView(client) });
  });

  app.post('/api/agency/admin/clients/:id/avatar/looks/move', (req, res) => {
    const ids = new Set((Array.isArray(req.body?.uploadIds) ? req.body.uploadIds : []).map(String).slice(0, 200));
    if (!ids.size) return res.status(400).json({ success: false, error: 'Elegí al menos un clip.' });
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const lookId = String(req.body?.lookId || '');
    if (lookId === WHITE_LOOK_ID) ensureWhiteLook(client);
    if (!findLook(client, lookId)) return res.status(404).json({ success: false, error: 'Ese look no existe.' });
    // Se mueve la toma entera: todos los clips de una toma tienen la misma ropa.
    const vids = (client.uploads || []).filter(isAvatarFolderVideo);
    const takeOf = (u) => String(u.avatarSourceId || u.cloneSourceId || u.id);
    const takes = new Set(vids.filter(u => ids.has(u.id)).map(takeOf));
    let moved = 0;
    for (const u of vids) if (takes.has(takeOf(u))) { u.avatarLookId = lookId; moved++; }
    saveAgencyDB(db);
    res.json({ success: true, moved, ...looksView(client) });
  });

  // Al arrancar: ordenar en segundo plano los clips que todavía no tienen look.
  setTimeout(() => {
    publishLocalLookCovers().catch(err => console.warn(`[AVATAR] Portadas de looks: ${err.message}`));
    if (!geminiKey()) return;
    try {
      const db = readAgencyDB();
      for (const c of db.clients || []) {
        if ((c.uploads || []).some(u => isAvatarFolderVideo(u) && !u.avatarLookId)) {
          runLooksClassification(c.id).catch(err => console.warn(`[AVATAR] Looks (${c.id}): ${err.message}`));
        }
      }
    } catch (err) { console.warn(`[AVATAR] Looks al arrancar: ${err.message}`); }
  }, 20_000);
  // Un texto de MI clon (kind 'palabras') se graba de a 6 palabras por toma; las charlas de frases, de a 3.
  const talkPerTake = (talk) => (talk?.kind === 'palabras' ? CLONE_WORDS_PER_TAKE : 3);
  const clientAvatarTalkLookId = (client) => {
    if (client?.avatarConfig?.forceWhiteShirt) return WHITE_LOOK_ID;
    const photoUrl = String(client?.avatarConfig?.photoUrl || client?.profilePicUrl || '').trim();
    const match = photoUrl && normalizeLooks(client?.avatarConfig?.looks).find(l => l.photoUrl === photoUrl);
    return match?.id || client?.avatarConfig?.currentLookId || WHITE_LOOK_ID;
  };

  function talkView(client, talk) {
    const coverage = talkCoverage(talk.phrases, client.uploads || [], { look: talk.look, kind: talk.kind, lookId: clientAvatarTalkLookId(client) });
    const missing = missingTalkPhrases(coverage);
    const done = talk.uploadId ? (client.uploads || []).find(u => u.id === talk.uploadId && u.status !== 'trashed') : null;
    const running = cloneTalkRuns.get(client.id) === talk.id;
    // Quedó «generando» pero no hay nada corriendo: se reinició el puente a mitad de camino.
    const stale = !running && (talk.status === 'generating' || talk.status === 'composing');
    return {
      ...talk,
      ...(stale ? { status: 'error', error: 'Se cortó (se reinició el puente). Tocá «Crear charla» para seguir: lo ya generado se reutiliza.', progress: '' } : {}),
      // `repeat`: la frase ya se dijo antes en la charla; usa el mismo clip, no se graba dos veces.
      coverage: (() => { const seen = new Set(); return coverage.map(c => { const repeat = seen.has(c.key); seen.add(c.key); return { phrase: c.phrase, uploadId: c.uploadId, multi: c.multi, repeat }; }); })(),
      missingCount: missing.length,
      takesNeeded: Math.ceil(missing.length / talkPerTake(talk)),
      running,
      video: done ? { id: done.id, url: done.url, durationSec: done.durationSec || null } : null
    };
  }

  function saveTalkPatch(clientId, talkId, patch) {
    const db = readAgencyDB();
    const c = (db.clients || []).find(x => x.id === clientId);
    const t = (c?.cloneTalks || []).find(x => x.id === talkId);
    if (!t) return null;
    Object.assign(t, patch, { updatedAt: new Date().toISOString() });
    saveAgencyDB(db);
    return t;
  }

  app.get('/api/agency/admin/clients/:id/clone/talks', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    res.json({ success: true, talks: (client.cloneTalks || []).map(t => talkView(client, t)), runningTalkId: cloneTalkRuns.get(client.id) || '' });
  });

  /** Crea o actualiza una charla. `ideas` + `withConnectors` intercala conectores rioplatenses; si no, usa `script` tal cual. */
  app.post('/api/agency/admin/clients/:id/clone/talks', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const b = req.body || {};
    const talks = Array.isArray(client.cloneTalks) ? client.cloneTalks : [];
    const prev = b.id ? talks.find(t => t.id === String(b.id)) : null;
    if (prev && cloneTalkRuns.get(client.id) === prev.id) {
      return res.status(409).json({ success: false, error: 'Esa charla se está generando: esperá a que termine para editarla.' });
    }
    let phrases;
    // Las charlas nuevas son del Avatar; una vieja de MI clon que se edita sigue con sus clips.
    const look = prev ? normalizeTalkLook(prev.look) : 'avatar';
    if (b.withConnectors) {
      const available = new Set(talkCoverage(CLONE_DEFAULT_PHRASES, client.uploads || [], { look, lookId: clientAvatarTalkLookId(client) }).filter(c => c.uploadId && !c.multi).map(c => c.key));
      phrases = buildTalkPhrases({ ideas: parseTalkIdeas(b.script || ''), availableKeys: available, withConnectors: true });
    } else {
      phrases = parseTalkScript(b.script || '');
    }
    if (phrases.length < 2) return res.status(400).json({ success: false, error: 'Escribí al menos 2 frases (una por renglón o separadas por punto).' });
    const talk = normalizeTalk({
      ...(prev || {}),
      id: prev?.id,
      title: b.title,
      phrases,
      look,
      joinMode: b.joinMode || prev?.joinMode || client.cloneConfig?.joinMode,
      // Si cambió el guion, el video viejo ya no corresponde. Una charla automática editada sigue «para revisar».
      status: prev?.auto && prev.status === 'review' ? 'review' : 'draft', progress: '', error: '', uploadId: ''
    });
    // normalizeTalk no guarda los datos de la charla automática: sin `auto` el bot diario la daría por terminada.
    if (prev?.auto) Object.assign(talk, { auto: true, topic: prev.topic, autoAttempts: prev.autoAttempts });
    client.cloneTalks = prev ? talks.map(t => (t.id === prev.id ? talk : t)) : [talk, ...talks].slice(0, 60);
    saveAgencyDB(db);
    res.json({ success: true, talk: talkView(client, talk) });
  });

  app.delete('/api/agency/admin/clients/:id/clone/talks/:talkId', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (cloneTalkRuns.get(client.id) === req.params.talkId) {
      return res.status(409).json({ success: false, error: 'Esa charla se está generando: esperá a que termine para borrarla.' });
    }
    client.cloneTalks = (client.cloneTalks || []).filter(t => t.id !== req.params.talkId);
    saveAgencyDB(db);
    res.json({ success: true });
  });

  // ── MI clon palabra por palabra: «Que tu clon diga…» ─────────────────────────
  /** Parte el texto en las palabras/expresiones que dice el clon: primero las ya grabadas, después las del banco. */
  function planCloneText(client, text) {
    const units = [...recordedCloneUnits(client.uploads || []), ...cloneActiveWords(client.cloneConfig)];
    const phrases = planCloneSpeech(String(text || '').slice(0, 1200), units);
    const coverage = talkCoverage(phrases, client.uploads || [], { look: 'clon', kind: 'palabras' });
    const missing = missingTalkPhrases(coverage);
    return {
      phrases,
      units: coverage.map(c => ({ text: c.phrase, recorded: Boolean(c.uploadId) })),
      missingCount: missing.length,
      takesNeeded: Math.ceil(missing.length / CLONE_WORDS_PER_TAKE)
    };
  }

  app.post('/api/agency/admin/clients/:id/clone/words/plan', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ success: false, error: 'Escribí qué querés que diga tu clon.' });
    const { units, missingCount, takesNeeded } = planCloneText(client, text);
    res.json({ success: true, units, missingCount, takesNeeded });
  });

  /** Crea un video de MI clon que dice el texto: graba solas las palabras que falten y une los clips. */
  app.post('/api/agency/admin/clients/:id/clone/words/say', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (cloneTalkRuns.has(client.id)) return res.status(409).json({ success: false, error: 'Ya hay una charla o texto de este cliente generándose. Esperá a que termine.' });
    const text = String(req.body?.text || '').trim();
    if (speechTokens(text).length > CLONE_SPEECH_MAX_UNITS) {
      return res.status(400).json({ success: false, error: `El texto es muy largo: hasta ${CLONE_SPEECH_MAX_UNITS} palabras por video. Partilo en dos.` });
    }
    const { phrases } = planCloneText(client, text);
    if (phrases.length < 2) return res.status(400).json({ success: false, error: 'Escribí al menos 2 palabras para que tu clon las diga.' });
    const title = String(req.body?.title || '').trim() || text.replace(/\s+/g, ' ').slice(0, 60);
    // Palabras sueltas: se unen sin zoom alternado (con zoom cada palabra saltaría).
    const talk = normalizeTalk({ title, phrases, look: 'clon', kind: 'palabras', joinMode: 'directo', status: 'draft' });
    client.cloneTalks = [talk, ...(Array.isArray(client.cloneTalks) ? client.cloneTalks : [])].slice(0, 60);
    saveAgencyDB(db);
    const r = runCloneTalk(client.id, talk.id, req.body || {});
    res.status(r.status).json({ ...r.body, talkId: talk.id });
  });

  /** Envía a papelera palabras viejas de MI clon sin sharedWardrobe y las libera en usedPhrases para regrabarlas con remera blanca. */
  app.post('/api/agency/admin/clients/:id/clone/words/reset-wardrobe', (req, res) => {
    const db = readAgencyDB();
    const baseDb = structuredClone(db);
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

    const now = new Date().toISOString();
    const freedKeys = new Set();
    const freedWords = [];
    let trashedCount = 0;

    for (const u of (client.uploads || [])) {
      if (u && u.status !== 'trashed' && u.cloneUnit === 'palabra' && !u.sharedWardrobe) {
        u.status = 'trashed';
        u.trashedAt = now;
        delete u.restoredAt;
        trashedCount++;
        const rawWords = String(u.clonePhrase || u.avatarPhrase || '')
          .split(/\s*\|\s*/)
          .map(w => w.trim())
          .filter(Boolean);
        for (const w of rawWords) {
          const k = clonePhraseKey(w);
          if (k && !freedKeys.has(k)) {
            freedKeys.add(k);
            freedWords.push(w);
          }
        }
      }
    }

    if (freedKeys.size && Array.isArray(client.cloneConfig?.usedPhrases)) {
      client.cloneConfig.usedPhrases = client.cloneConfig.usedPhrases.filter(p => !freedKeys.has(clonePhraseKey(p)));
      client.cloneConfig.updatedAt = now;
    }

    if (trashedCount > 0) saveAgencyDbChanges(baseDb, db);
    res.json({ success: true, trashedCount, freedWords });
  });

  /**
   * «Crear charla»: genera en segundo plano las frases sin clip (una toma de Gemini por cada 3)
   * y, cuando están todas, une los clips en orden en un video largo. Responde enseguida.
   */
  app.post('/api/agency/admin/clients/:id/clone/talks/:talkId/run', (req, res) => {
    const r = runCloneTalk(req.params.id, req.params.talkId, req.body || {});
    res.status(r.status).json(r.body);
  });

  /** Corre una charla (la usa el botón «Crear charla» y el bot diario). `onFinish(error|null)` al terminar. */
  function runCloneTalk(clientId, talkId, b = {}, { onFinish = null } = {}) {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return { status: 404, body: { success: false, error: 'Cliente no encontrado' } };
    const talk = (client.cloneTalks || []).find(t => t.id === talkId);
    if (!talk) return { status: 404, body: { success: false, error: 'Charla no encontrada' } };
    if (cloneTalkRuns.has(clientId)) return { status: 409, body: { success: false, error: 'Ya hay una charla de este cliente generándose.' } };
    const runWhiteShirt = Boolean(client.avatarConfig?.forceWhiteShirt);
    const voice = { voiceStyle: b.voiceStyle, language: b.language, keepBackground: b.keepBackground, angle: b.angle || angleForSeed(talk.id).id, forceWhiteShirt: runWhiteShirt };
    const resolveRunLookId = (cl) => {
      if (runWhiteShirt) return WHITE_LOOK_ID;
      const pUrl = String(cl?.avatarConfig?.photoUrl || cl?.profilePicUrl || '').trim();
      const match = pUrl && normalizeLooks(cl?.avatarConfig?.looks).find(l => l.photoUrl === pUrl);
      return match?.id || cl?.avatarConfig?.currentLookId || WHITE_LOOK_ID;
    };
    const view = talkView(client, talk);
    cloneTalkRuns.set(clientId, talk.id);
    const words = talk.kind === 'palabras';
    const noun = words ? 'palabras' : 'frases';
    const perTake = talkPerTake(talk);
    saveTalkPatch(clientId, talk.id, { status: view.missingCount ? 'generating' : 'composing', error: '', progress: view.missingCount ? `Faltan ${view.missingCount} ${noun} (${view.takesNeeded} tomas)` : 'Uniendo clips…' });

    const MAX_TAKES = words ? 25 : 15; // tope de seguridad: 150 palabras o 45 frases
    (async () => {
      let takes = 0;
      try {
        for (;;) {
          const fresh = readAgencyDB();
          const fc = (fresh.clients || []).find(c => c.id === clientId);
          const ft = (fc?.cloneTalks || []).find(t => t.id === talk.id);
          if (!fc || !ft) throw new Error('La charla ya no existe.');
          const look = normalizeTalkLook(ft.look);
          const coverage = talkCoverage(ft.phrases, fc.uploads || [], { look, kind: ft.kind, lookId: resolveRunLookId(fc) });
          const missing = missingTalkPhrases(coverage);
          if (!missing.length) {
            saveTalkPatch(clientId, talk.id, { status: 'composing', progress: `Uniendo ${coverage.length} ${noun} en un video…` });
            const r = await composeCloneUploads(clientId, { uploadIds: talkClipOrder(coverage), joinMode: ft.joinMode, talkId: ft.id, title: ft.title, look });
            if (r.status !== 200) throw new Error(r.body?.error || 'No se pudo unir la charla.');
            saveTalkPatch(clientId, talk.id, { status: 'done', progress: `Listo: ${r.body.durationSec || '?'} s`, uploadId: r.body.upload?.id || '' });
            const d = readAgencyDB();
            const c = (d.clients || []).find(x => x.id === clientId);
            if (c) { addAdminNotification(d, { clientId, clientName: c.businessName, type: 'mi_clon', message: `🎙️ ${c.businessName}: la charla «${ft.title}» ${look === 'avatar' ? 'del Avatar' : 'de MI clon'} está lista (${r.body.durationSec || '?'} s).` }); saveAgencyDB(d); }
            onFinish?.(null);
            return;
          }
          if (++takes > MAX_TAKES) throw new Error('Se llegó al tope de tomas por charla. Revisá las frases que faltan.');
          const batch = missing.slice(0, perTake);
          saveTalkPatch(clientId, talk.id, { status: 'generating', progress: `Toma ${takes}: ${batch.join(' | ')} · faltan ${missing.length} ${noun}` });
          const before = missing.length;
          const result = await new Promise((resolve) => {
            startCloneGeneration(clientId, { ...voice, phrases: batch }, { force: true, look, unit: words ? 'palabra' : 'frase', onDone: resolve })
              .then(r => { if (r.status !== 200) resolve({ savedClips: 0, error: r.body?.error || 'No se pudo iniciar la toma.' }); })
              .catch(err => resolve({ savedClips: 0, error: err.message }));
          });
          if (!result.savedClips) throw new Error(result.error || 'La toma no se guardó.');
          // Si la toma salió sin cortar, sus frases quedan cubiertas por la toma entera: igual avanza.
          const afterClient = (readAgencyDB().clients || []).find(c => c.id === clientId);
          const after = missingTalkPhrases(talkCoverage(ft.phrases, afterClient?.uploads || [], { look, kind: ft.kind, lookId: resolveRunLookId(afterClient) })).length;
          if (after >= before) throw new Error(`La toma no cubrió ninguna ${words ? 'palabra' : 'frase'} nueva (revisá que el clon las diga tal cual).`);
        }
      } catch (err) {
        saveTalkPatch(clientId, talk.id, { status: 'error', error: err.message, progress: '' });
        onFinish?.(err);
      } finally {
        cloneTalkRuns.delete(clientId);
      }
    })();

    return { status: 200, body: { success: true, started: true, missingCount: view.missingCount, takesNeeded: view.takesNeeded,
      message: view.missingCount
        ? `🎙️ ${words ? 'Video' : 'Charla'} en marcha: ${view.takesNeeded} toma(s) para ${view.missingCount} ${noun} nuevas y después se une solo.`
        : `🎙️ Todas las ${noun} ya tenían clip: uniendo el video…` } };
  }

  // ── Charla automática diaria de MI clon ─────────────────────────────────────
  // Una vez por día por cliente: retoma la charla automática que quedó a medias (límite de Gemini) o
  // escribe una nueva sobre un tema del nicho y la graba. Así el clon va sumando frases grabadas
  // («vocabulario») hasta tener contexto para hablar natural. Un cliente por vez: comparten Chrome y cupo.
  let autoTalkBusy = false;
  const autoTalkStarting = new Set(); // clientId mientras la IA escribe el guion (antes de que arranque la charla)
  async function startDailyCloneTalk(clientId, opts = {}) {
    // Reserva sincrónica: un doble clic o el botón + el programador no escriben dos guiones a la vez.
    if (autoTalkStarting.has(clientId) || cloneTalkRuns.has(clientId)) {
      return { status: 409, body: { success: false, error: 'Ya hay una charla de este cliente generándose.' } };
    }
    autoTalkStarting.add(clientId);
    try { return await startDailyCloneTalkInner(clientId, opts); } finally { autoTalkStarting.delete(clientId); }
  }
  async function startDailyCloneTalkInner(clientId, { manual = false, topic: requestedTopic = '' } = {}) {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) return { status: 404, body: { success: false, error: 'Cliente no encontrado' } };
    const cfg = normalizeAutoTalks(client.cloneConfig?.autoTalks);
    const customTopic = String(requestedTopic || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    const saveCfg = (patch) => {
      const d = readAgencyDB();
      const c = (d.clients || []).find(x => x.id === clientId);
      if (!c) return;
      c.cloneConfig = { ...(c.cloneConfig || {}), autoTalks: normalizeAutoTalks({ ...normalizeAutoTalks(c.cloneConfig?.autoTalks), ...patch }) };
      saveAgencyDB(d);
    };
    // Hay una charla escrita esperando que la revisen: no se escribe otra ni se graba nada hasta que la confirmen.
    const waiting = reviewAutoTalk(client);
    if (waiting) {
      if (!manual) saveCfg({ lastRunDay: localDayKey() });
      return { status: 409, body: { success: false, talkId: waiting.id, error: `La charla «${waiting.title}» está esperando tu revisión: confirmala (o editala/borrala) antes de hacer otra.` } };
    }
    let talk = customTopic ? null : pendingAutoTalk(client);
    if (talk) saveTalkPatch(clientId, talk.id, { autoAttempts: (Number(talk.autoAttempts) || 0) + 1 });
    if (!talk) {
      const topic = customTopic || pickAutoTalkTopic(client, cfg.usedTopics);
      const knownCoverage = talkCoverage(CLONE_DEFAULT_PHRASES, client.uploads || [], { look: 'avatar', lookId: clientAvatarTalkLookId(client) }).filter(c => c.uploadId && !c.multi);
      const knownPhrases = knownCoverage.map(c => c.phrase);
      // El arranque se elige antes y va en el prompt: la IA escribe su primera frase siguiendo desde ahí.
      const opener = bankAutoTalk(topic) ? '' : pickTalkOpener(new Set(knownCoverage.map(c => c.key)));
      let parsed = null;
      try {
        const ai = await callStudioAiJson({ prompt: buildAutoTalkPrompt({ client, topic, knownPhrases, opener }), temperature: 0.8, maxOutputTokens: 1200 });
        parsed = parseAutoTalkResponse(ai?.data, topic);
        // Segunda pasada de corrección (gramática, palabras que no encajan, conectores). Si falla, queda el original.
        if (parsed && !parsed.bankId) {
          try {
            const rev = await callStudioAiJson({ prompt: buildAutoTalkReviewPrompt({ topic, opener, phrases: parsed.phrases }), temperature: 0.3, maxOutputTokens: 1200 });
            const fixed = parseAutoTalkResponse(rev?.data, topic);
            // Solo si no recortó de más (una frase menos como mucho: si come el cierre, la charla queda colgada).
            if (fixed && fixed.phrases.length >= parsed.phrases.length - 1) parsed = { ...fixed, title: parsed.title };
          } catch { /* sin revisión: sigue el guion original */ }
        }
      } catch (err) {
        saveCfg({ lastError: `No se pudo escribir la charla: ${err.message}`, ...(manual ? {} : { lastRunDay: localDayKey() }) });
        return { status: 502, body: { success: false, error: `No se pudo escribir la charla con IA: ${err.message}` } };
      }
      if (!parsed) {
        saveCfg({ lastError: 'La IA devolvió un guion vacío.', ...(manual ? {} : { lastRunDay: localDayKey() }) });
        return { status: 502, body: { success: false, error: 'La IA devolvió un guion vacío. Probá de nuevo.' } };
      }
      const d = readAgencyDB();
      const c = (d.clients || []).find(x => x.id === clientId);
      if (!c) return { status: 404, body: { success: false, error: 'Cliente no encontrado' } };
      const available = new Set(talkCoverage(CLONE_DEFAULT_PHRASES, c.uploads || [], { look: 'avatar', lookId: clientAvatarTalkLookId(c) }).filter(x => x.uploadId && !x.multi).map(x => x.key));
      // Solo el arranque que la IA ya conoce; el cierre lo escribió ella (pegarle otro lo dejaba colgado).
      // Una frase que la IA escribió larga se parte (por oración o coma) para que entre en ~3 s.
      const phrases = buildTalkPhrases({ ideas: [parsed.phrases.flatMap(p => parseTalkScript(p))], availableKeys: available, withConnectors: true, opener, closer: false });
      // Queda «para revisar»: el usuario la lee en el panel y recién al confirmar se graba.
      talk = { ...normalizeTalk({ title: parsed.title, phrases, look: 'avatar', joinMode: c.cloneConfig?.joinMode, status: 'review' }), auto: true, topic };
      c.cloneTalks = [talk, ...(Array.isArray(c.cloneTalks) ? c.cloneTalks : [])].slice(0, 60);
      // Sobre la config fresca (si mientras tanto la pausaron desde el panel, no se pisa)
      const freshCfg = normalizeAutoTalks(c.cloneConfig?.autoTalks);
      c.cloneConfig = { ...(c.cloneConfig || {}), autoTalks: normalizeAutoTalks({ ...freshCfg, usedTopics: [...freshCfg.usedTopics, topic], lastRunDay: localDayKey(), lastTalkId: talk.id, lastError: '' }) };
      if (!manual) addAdminNotification(d, { clientId, clientName: c.businessName, type: 'mi_clon', message: `🎙️ ${c.businessName}: la IA escribió la charla «${talk.title}». Revisala en la carpeta Avatar y confirmala para grabarla.` });
      saveAgencyDB(d);
      return { status: 200, body: { success: true, review: true, talkId: talk.id, title: talk.title,
        message: 'Guion listo: leelo abajo y, si está bien, tocá «✅ Confirmar y grabar».' } };
    }
    const r = runCloneTalk(clientId, talk.id, {}, {
      onFinish: (err) => saveCfg({ lastError: err ? err.message : '' })
    });
    if (r.status === 200) saveCfg({ lastRunDay: localDayKey(), lastTalkId: talk.id, lastError: '' });
    return { status: r.status, body: { ...r.body, talkId: talk.id, title: talk.title } };
  }

  async function dailyCloneTalkTick() {
    if (autoTalkBusy || cloneTalkRuns.size || autoTalkStarting.size) return;
    autoTalkBusy = true;
    let client = null;
    try {
      const now = new Date();
      client = (readAgencyDB().clients || []).find(c => isAutoTalkDue(c, now) && !activeBrowsers.has(c.id));
      if (!client) return;
      const r = await startDailyCloneTalk(client.id);
      console.log(`[CLON] Charla diaria ${client.businessName || client.id}: ${r.body?.message || r.body?.error || r.status}`);
    } catch (err) {
      console.warn(`[CLON] Charla diaria falló: ${err.message}`);
    } finally {
      autoTalkBusy = false;
    }
  }

  app.post('/api/agency/admin/clients/:id/clone/auto-talks', async (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const b = req.body || {};
    if (typeof b.enabled === 'boolean') {
      client.cloneConfig = { ...(client.cloneConfig || {}), autoTalks: normalizeAutoTalks({ ...normalizeAutoTalks(client.cloneConfig?.autoTalks), enabled: b.enabled }) };
      saveAgencyDB(db);
    }
    if (b.runNow === true) {
      const topic = String(b.topic || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      const r = await startDailyCloneTalk(client.id, { manual: true, topic });
      return res.status(r.status).json(r.body);
    }
    res.json({ success: true, autoTalks: normalizeAutoTalks(client.cloneConfig?.autoTalks) });
  });

  app.get('/api/agency/admin/clients/:id/clone/auto-talks', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const cfg = normalizeAutoTalks(client.cloneConfig?.autoTalks);
    res.json({ success: true, autoTalks: cfg, vocabulary: cloneVocabularySize(client.uploads || []), contextGoal: AUTO_TALK_CONTEXT_GOAL,
      hour: AUTO_TALK_HOUR, nextTopic: pickAutoTalkTopic(client, cfg.usedTopics), voiceCode: avatarVoiceCode(client.id) });
  });

  app.get('/api/agency/admin/clients/:id/meta-ai', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const tpl = metaTemplateFor(client);
    res.json({ success: true, metaAi: client.metaAi || {}, template: tpl.id, regime: regimeFor(client).id, regimeSet: client.regime || '', today: dayStatus(client), tomorrow: dayStatus(client, regimeDayKey(Date.now() + 86_400_000)), account: metaAccountFor(db, client)?.label || '' });
  });

  /** "Generar videos ahora": lo pone primero en la ronda y arranca si la PC está libre. */
  app.post('/api/agency/admin/clients/:id/meta-ai/run', async (req, res) => {
    const st = readMetaRound();
    st.priority = [req.params.id, ...(st.priority || []).filter(id => id !== req.params.id)];
    saveMetaRound(st);
    const busy = Boolean(metaJobRunning || contentJobRunning || metricsJobRunning || activeBrowsers.size > 0);
    if (!busy) {
      const r = await startMetaJob(req.params.id, { manual: true });
      if (!r.ok) return res.status(409).json({ success: false, error: r.error });
      return res.json({ success: true, message: `🎥 Generando ${r.want} video(s) con la cuenta ${r.account}.` });
    }
    res.json({ success: true, message: '⏳ La PC está ocupada: queda primero en la ronda y arranca apenas se libere.' });
  });

  /** Ver las campañas/prompts que se le pedirían a Meta AI (sin generar videos). */
  app.post('/api/agency/admin/clients/:id/meta-ai/preview', async (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    const plan = await buildMetaCampaigns({ apiKey: geminiKey(), client, maxClips: Math.max(1, Math.min(10, Number(req.body?.count) || 5)), insights: client.growthInsights || null });
    res.json({ success: true, ...plan });
  });

  app.get('/api/agency/admin/regimes/today', (req, res) => {
    const db = readAgencyDB();
    const day = regimeDayKey();
    res.json({ success: true, day, regimes: REGIME_IDS.map(id => REGIMES[id]), clients: (db.clients || []).filter(metaEligible).map(c => ({ clientId: c.id, name: c.businessName, regime: regimeFor(c).id, status: dayStatus(c, day) })) });
  });

  async function triggerAutoReelFromUploadedVideo({ clientId, uploadId, postId }) {
    try {
      const db0 = readAgencyDB();
      const c0 = db0.clients.find(c => c.id === clientId);
      if (!c0) return;
      const vid = (c0.uploads || []).find(u => u.id === uploadId);
      if (!vid) return;
      if (vid.status === 'trashed') {
        console.log(`[REELS-FACTORY] ${uploadId} está en la papelera: se omite auto-reel.`);
        return;
      }
      if (isSeparateWorkMaterial(vid)) {
        console.log(`[REELS-FACTORY] ${uploadId} es material de Avatar/MI clon: se trabaja aparte, sin reel automático ni programación.`);
        return;
      }
      if (vid.type !== 'video' || (isGooglePhotosUrl(vid.url) && !isGooglePhotosVideoUrl(vid.url))) {
        console.warn(`[REELS-FACTORY] Omitiendo auto-reel para ${uploadId}: no es un video real (${vid.type}, ${String(vid.url || '').slice(0, 60)}).`);
        return;
      }

      const dirs = getClientProfileMediaDirs(c0);
      let localInput = resolveLocalMediaFile(vid.url);
      let tempDownload = null;
      if (!localInput && /^https?:\/\//i.test(vid.url || '')) {
        try {
          const resp = await fetch(vid.url);
          if (resp.ok) {
            const ctype = String(resp.headers.get('content-type') || '').toLowerCase();
            if (ctype.startsWith('image/')) {
              console.warn(`[REELS-FACTORY] Omitiendo auto-reel para ${uploadId}: la URL devolvió una imagen (${ctype}), no un video.`);
              return;
            }
            const buf = Buffer.from(await resp.arrayBuffer());
            tempDownload = path.join(dirs.uploadsDir, `tmp_auto_${Date.now()}.mp4`);
            fs.writeFileSync(tempDownload, buf);
            localInput = tempDownload;
          }
        } catch {}
      }
      if (!localInput || !fs.existsSync(localInput)) return;
      const inputDuration = await probeDuration(localInput).catch(() => 0);
      if (!Number.isFinite(inputDuration) || inputDuration < 1) {
        if (tempDownload && fs.existsSync(tempDownload)) { try { fs.unlinkSync(tempDownload); } catch {} }
        console.warn(`[REELS-FACTORY] Omitiendo auto-reel para ${uploadId}: duración inválida (${inputDuration}s), parece una foto o archivo dañado.`);
        return;
      }

      const nicheBrief = `${c0.businessName} (${isPersonalAccount(c0) ? 'cuenta personal / no comercial' : (c0.niche || 'marca comercial')}${isPersonalAccount(c0) && c0.niche ? `, temas: ${c0.niche}` : ''}, tono ${c0.brandTone || 'natural y cercano'})${c0.aiContentBrief ? `. Instrucciones: ${c0.aiContentBrief}` : ''}. ${vid.notes || ''}`.trim();
      const aiIdeas = await generateReelIdeasForFactory({ count: 1, brief: nicheBrief, client: c0 }).catch(() => ({ ok: false }));
      const script = (aiIdeas?.ok && aiIdeas.ideas?.[0]) ? aiIdeas.ideas[0] : fallbackReelScripts(c0, 1)[0];

      const aiCopy = await generateCopyAndCtaWithAI({
        client: c0,
        topic: vid.notes || script.hook,
        format: 'reel',
        brief: `${script.hook}. ${script.reveal}. ${vid.notes || ''}`.trim()
      }).catch(() => null);

      const handleTag = c0.igHandle ? `@${c0.igHandle}` : c0.businessName;
      // El gancho del guion manda (respeta la fórmula elegida); la IA de copy aporta el caption.
      const finalHook = (script.hook || aiCopy?.hook || '').slice(0, 120);
      const finalReveal = (script.reveal || vid.notes || 'Guardalo para tenerlo a mano.').slice(0, 230);
      const stamp = `${Date.now().toString(36)}_auto`;
      const outFilename = `reel_auto_${dirs.slug}_${stamp}.mp4`;
      const outAbs = path.join(dirs.reelsDir, outFilename);

      await transcodeToPortraitMp4(localInput, outAbs, {
        hook: finalHook,
        reveal: finalReveal,
        handle: handleTag,
        // Todo el video (hasta 20 s): cortarlo a 8 s dejaba frases a la mitad
        duration: Math.min(20, inputDuration),
        // Textos de la mitad para abajo: arriba suele estar la cara de quien habla
        style: lowerThirdStyle(pickReelStyles(1, Date.now())[0])
      });

      if (tempDownload && fs.existsSync(tempDownload)) {
        try { fs.unlinkSync(tempDownload); } catch {}
      }

      const outUrl = `${dirs.reelsPublicPrefix}/${encodeURIComponent(outFilename)}`;
      const fullCaption = [
        aiCopy?.caption || `${finalHook}\n\n${finalReveal}\n\n${script.description || ''}`,
        script.hashtags || ''
      ].filter(Boolean).join('\n\n').trim();

      const freshDb = readAgencyDB();
      const client = freshDb.clients.find(c => c.id === clientId);
      if (!client) return;
      const nowIso = new Date().toISOString();

      const prodItem = {
        id: `prod_${stamp}`,
        filename: outFilename,
        localPath: outAbs,
        profileFolder: dirs.reelsDir,
        url: outUrl,
        hook: finalHook,
        reveal: finalReveal,
        caption: fullCaption,
        sourceUploadId: uploadId,
        createdByBot: true,
        createdAt: nowIso
      };

      client.producedReels = Array.isArray(client.producedReels) ? client.producedReels : [];
      client.producedReels.unshift(prodItem);

      client.posts = Array.isArray(client.posts) ? client.posts : [];
      let post = postId ? client.posts.find(p => p.id === postId) : null;
      if (!post) {
        const nextReelSlot = nextReelPublishSlots(client, 1)[0] || null;
        post = {
          id: `post_${stamp}`,
          type: 'reel',
          scheduledAt: nextReelSlot,
          autoPublish: Boolean(nextReelSlot),
          status: nextReelSlot ? approvalStatus(client) : 'pending_approval',
          likes: 0,
          comments: 0
        };
        client.posts.unshift(post);
      }
      post.type = 'reel';
      post.title = (aiCopy?.title || finalHook || 'Reel Automático').slice(0, 80);
      post.caption = fullCaption;
      post.cta = aiCopy?.ctaDm || post.cta || '';
      post.mediaUrl = outUrl;
      post.mediaUrls = [outUrl];
      post.localFilePath = outAbs;
      post.producedReelId = prodItem.id;
      post.sourceUploadId = uploadId;
      post.status = post.scheduledAt ? approvalStatus(client) : 'pending_approval';
      post.createdByAgent = 'Bot Fábrica de Reels + Aurora AI';
      prodItem.postId = post.id;

      const freshVid = (client.uploads || []).find(u => u.id === uploadId);
      if (freshVid) {
        freshVid.status = 'used';
        freshVid.usedAt = nowIso;
        freshVid.usageCount = (Number(freshVid.usageCount) || 0) + 1;
        freshVid.usedInPostIds = Array.isArray(freshVid.usedInPostIds) ? [...freshVid.usedInPostIds, post.id] : [post.id];
      }

      addAdminNotification(freshDb, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'reel_auto_produced',
        message: `🎬 Bot detectó un video nuevo de ${client.businessName}, creó el Reel "${post.title}" y lo dejó programado en Pendiente.`
      });

      saveAgencyDB(freshDb);
      console.log(`[REELS-FACTORY] Auto-reel creado para ${client.businessName}: ${outFilename}`);
    } catch (err) {
      console.error('[REELS-FACTORY] Error en triggerAutoReelFromUploadedVideo:', err.message);
    }
  }

  app.post('/api/agency/admin/clients/:id/reels-factory/save-production', express.raw({ type: () => true, limit: '500mb' }), async (req, res) => {
    try {
      let db = readAgencyDB();
      let client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const buffer = Buffer.isBuffer(req.body) ? req.body : (typeof req.body === 'string' ? Buffer.from(req.body) : Buffer.alloc(0));
      if (!buffer.length) return res.status(400).json({ success: false, error: 'Video vacío.' });

      const dirs = getClientProfileMediaDirs(client);
      const rawName = decodeURIComponent(String(req.headers['x-filename'] || `reel_${Date.now()}.webm`)).replace(/[^a-zA-Z0-9._-]/g, '_');
      const hook = decodeURIComponent(String(req.headers['x-hook'] || '')).trim().slice(0, 140);
      const reveal = decodeURIComponent(String(req.headers['x-reveal'] || '')).trim().slice(0, 260);
      const captionHeader = decodeURIComponent(String(req.headers['x-caption'] || '')).trim();
      const hashtags = decodeURIComponent(String(req.headers['x-hashtags'] || '')).trim();
      const sourceUploadId = req.headers['x-source-upload-id'] ? String(req.headers['x-source-upload-id']) : null;
      const sourceUpload = sourceUploadId ? (client.uploads || []).find(u => u.id === sourceUploadId) : null;
      const isSeparateSource = isSeparateWorkMaterial(sourceUpload);
      const isFactoryAvatarReel = req.headers['x-factory-avatar-reel'] === '1' || normalizeProductionMode(null, client.autoContentConfig) === 'factory_full';
      const autoPublish = (isSeparateSource && !isFactoryAvatarReel) ? false : (req.headers['x-auto-publish'] !== '0');
      const publishNow = (isSeparateSource && !isFactoryAvatarReel) ? false : (req.headers['x-publish-now'] === '1');
      const scheduleAt = req.headers['x-schedule-at'] ? decodeURIComponent(String(req.headers['x-schedule-at'])) : null;
      // La Fábrica puede producir reels o historias (misma medida 9:16, la historia dura máx. 15 s)
      const outFormat = req.headers['x-format'] === 'story' ? 'story' : 'reel';
      const templateId = decodeURIComponent(String(req.headers['x-template-id'] || '')).slice(0, 80);
      const pillar = decodeURIComponent(String(req.headers['x-pillar'] || '')).slice(0, 40);
      const ksContentType = decodeURIComponent(String(req.headers['x-content-type'] || '')).trim().slice(0, 40);
      const ksSeriesId = decodeURIComponent(String(req.headers['x-series-id'] || '')).trim().slice(0, 60);
      const ksEpisodeNumber = req.headers['x-episode-number'] ? Number(req.headers['x-episode-number']) || null : null;
      const avatarPhrases = parseAvatarPhrasesHeader(req.headers['x-avatar-phrases']);
      const durationSec = Math.min(600, Math.max(0, Number(req.headers['x-duration-sec']) || 0)) || null;

      const stamp = Date.now().toString(36);
      const baseStem = `${stamp}_${rawName.replace(/\.[^.]+$/, '')}`;
      const rawExt = path.extname(rawName) || '.webm';
      const rawAbs = path.join(dirs.reelsDir, `${baseStem}${rawExt}`);
      fs.writeFileSync(rawAbs, buffer);

      let finalFilename = `${baseStem}${rawExt}`;
      let finalAbs = rawAbs;
      // Se decide por el códec real: el navegador puede grabar VP9/Opus dentro de un «.mp4»
      // (antes, con extensión .mp4 no se convertía y llegaba a Instagram así).
      try {
        const out = await ensureInstagramMp4(rawAbs, { outPath: path.join(dirs.reelsDir, `${baseStem}.mp4`), normalize: true });
        if (out.converted) {
          finalAbs = out.path;
          finalFilename = path.basename(out.path);
          if (finalAbs !== rawAbs) { try { fs.unlinkSync(rawAbs); } catch {} }
        }
      } catch (err) {
        console.warn('[REELS-FACTORY] No se pudo pasar a H.264, se intenta el método anterior:', err.message);
        if (rawExt.toLowerCase() !== '.mp4') {
          try {
            const mp4Abs = path.join(dirs.reelsDir, `${baseStem}.mp4`);
            await transcodeToPortraitMp4(rawAbs, mp4Abs, null);
            finalFilename = path.basename(mp4Abs);
            finalAbs = mp4Abs;
          } catch (err2) {
            console.warn('[REELS-FACTORY] ffmpeg transcode fallback to raw webm:', err2.message);
          }
        }
      }

      const finalUrl = `${dirs.reelsPublicPrefix}/${encodeURIComponent(finalFilename)}`;
      let thumbnailUrl = '';
      try {
        const thumbName = `${baseStem}_thumb.jpg`;
        const thumbAbs = path.join(dirs.reelsDir, thumbName);
        await execFileAsync('ffmpeg', ['-y', '-ss', '0.5', '-i', finalAbs, '-vframes', '1', '-vf', 'scale=360:-1', thumbAbs], { timeout: 15_000 });
        if (fs.existsSync(thumbAbs)) {
          thumbnailUrl = `${dirs.reelsPublicPrefix}/${encodeURIComponent(thumbName)}`;
        }
      } catch (thumbErr) {
        console.warn('[REELS-FACTORY] No se pudo extraer miniatura con ffmpeg:', thumbErr.message);
      }

      // La conversión puede tardar minutos: se relee la base antes de modificarla. Antes se guardaba la copia leída al
      // empezar y una publicación que salió mientras tanto volvía a "programada" (y se publicaba otra vez).
      db = readAgencyDB();
      client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const fullCaption = [captionHeader || (hook && reveal ? `${hook}\n\n${reveal}` : hook || `Nuevo Reel de ${client.businessName}`), hashtags]
        .filter(Boolean)
        .join('\n\n')
        .trim();

      const nowIso = new Date().toISOString();
      const prodItem = {
        id: `prod_${stamp}`,
        filename: finalFilename,
        localPath: finalAbs,
        profileFolder: dirs.reelsDir,
        url: finalUrl,
        thumbnailUrl,
        hook,
        reveal,
        caption: fullCaption,
        sourceUploadId,
        ...(avatarPhrases.length ? { avatarPhrases } : {}),
        createdAt: nowIso
      };

      client.producedReels = Array.isArray(client.producedReels) ? client.producedReels : [];
      client.producedReels.unshift(prodItem);
      client.producedReels = client.producedReels.slice(0, 120);

      const archetype = req.headers['x-archetype'] ? decodeURIComponent(String(req.headers['x-archetype'])).trim().slice(0, 30) : '';
      let premiumEvaluation = null;
      if (req.headers['x-premium-evaluation']) {
        try { premiumEvaluation = JSON.parse(decodeURIComponent(String(req.headers['x-premium-evaluation']))); } catch {}
      }
      const post = {
        id: `post_${stamp}`,
        type: outFormat,
        title: (hook || `${outFormat === 'story' ? 'Historia' : 'Reel'} Automático ${client.businessName}`).slice(0, 80),
        caption: fullCaption,
        mediaUrl: finalUrl,
        mediaUrls: [finalUrl],
        thumbnailUrl,
        sourceUploadId,
        producedReelId: prodItem.id,
        localFilePath: finalAbs,
        // Material de Avatar/MI clon suelto: se trabaja aparte, nunca se programa solo ni se auto-publica.
        // Excepción: el reel que arma la Fábrica orgánica con ese material sí toma horario (antes quedaba
        // "programado" sin fecha y nunca salía).
        scheduledAt: (isSeparateSource && !isFactoryAvatarReel)
          ? null
          : (scheduleAt
            || (!publishNow && (outFormat === 'story' ? nextStoryPublishSlots(client, 1)[0] : nextReelPublishSlots(client, 1)[0]))
            || new Date(Date.now() + 15 * 60_000).toISOString()),
        autoPublish,
        publishedAt: null,
        status: (isSeparateSource && !isFactoryAvatarReel) ? 'pending_approval' : (autoPublish ? 'scheduled' : 'pending_publish'),
        createdByAgent: 'Fábrica de Reels Studio',
        ...(templateId ? { templateId } : {}),
        ...(pillar ? { pillar } : {}),
        ...(ksContentType ? { contentType: ksContentType } : {}),
        ...(ksSeriesId ? { seriesId: ksSeriesId } : {}),
        ...(ksEpisodeNumber ? { episodeNumber: ksEpisodeNumber } : {}),
        ...(archetype ? { archetype } : {}),
        ...(premiumEvaluation ? { premiumEvaluation } : {}),
        // Gancho y frases del avatar en la publicación misma (producedReels se recorta a 120): así el ranking de
        // retención por gancho sigue sabiendo qué dijo cada reel aunque sea viejo
        ...(hook ? { hook } : {}),
        ...(avatarPhrases.length ? { avatarPhrases } : {}),
        ...(durationSec ? { durationSec } : {}),
        likes: 0,
        comments: 0
      };
      client.posts = Array.isArray(client.posts) ? client.posts : [];
      client.posts.unshift(post);
      prodItem.postId = post.id;

      if (sourceUploadId) {
        const up = (client.uploads || []).find(u => u.id === sourceUploadId);
        if (up) {
          if (isAvatarMaterial(up)) {
            up.factoryReelUseCount = (Number(up.factoryReelUseCount) || 0) + 1;
            up.lastFactoryReelAt = nowIso;
          } else {
            up.status = 'used';
            up.usedAt = nowIso;
          }
          up.usageCount = (Number(up.usageCount) || 0) + 1;
          up.usedInPostIds = Array.isArray(up.usedInPostIds) ? [...up.usedInPostIds, post.id] : [post.id];
        }
      }

      saveAgencyDB(db);
      let botTriggered = false;
      if (publishNow) {
        botTriggered = Boolean(spawnPublisherBotForPost(client, post));
      }

      res.json({
        success: true,
        production: prodItem,
        post,
        botTriggered,
        profileFolder: dirs.reelsDir,
        client: sanitizeClientForPublic(client)
      });
    } catch (err) {
      console.error('[REELS-FACTORY] Error en save-production:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/reels-factory/auto-produce', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = db.clients.find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });

      const { uploadIds = [], brief = '', duration = 8, autoPublish = true, publishNow = false, maxCount = 5 } = req.body || {};
      const dirs = getClientProfileMediaDirs(client);
      const allVideos = (client.uploads || []).filter(u =>
        (u.type === 'video' || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(u.filename || u.url || ''))
        && u.status !== 'trashed'
        && !isSeparateWorkMaterial(u)
      );
      let selected = Array.isArray(uploadIds) && uploadIds.length
        ? allVideos.filter(v => uploadIds.includes(v.id))
        : allVideos.filter(v => v.status !== 'used');
      if (!selected.length) selected = allVideos;
      selected = selected.slice(0, Math.max(1, Math.min(10, Number(maxCount) || 5)));

      if (!selected.length) {
        return res.status(400).json({ success: false, error: 'Este cliente aún no subió videos para producir Reels.' });
      }

      // Generate niche-tailored Reel scripts via Gemini (with clean local fallback)
      const nicheBrief = `${client.businessName} (${isPersonalAccount(client) ? 'cuenta personal / no comercial' : (client.niche || 'marca comercial')}${isPersonalAccount(client) && client.niche ? `, temas: ${client.niche}` : ''}, tono ${client.brandTone || 'natural y cercano'})${client.aiContentBrief ? `. Instrucciones: ${client.aiContentBrief}` : ''}. ${brief}`.trim();
      const aiIdeas = await generateReelIdeasForFactory({
        count: selected.length,
        brief: nicheBrief,
        client
      });
      const fallbackIdeas = fallbackReelScripts(client, selected.length);
      const batchStyles = pickReelStyles(selected.length, Date.now());
      const batchSlots = nextReelPublishSlots(client, selected.length);
      const scripts = aiIdeas.ok && aiIdeas.ideas?.length ? aiIdeas.ideas : fallbackIdeas;

      const produced = [];
      const createdPosts = [];
      const handleTag = client.igHandle ? `@${client.igHandle}` : client.businessName;

      for (let i = 0; i < selected.length; i++) {
        const vid = selected[i];
        const script = scripts[i % scripts.length];
        let localInput = resolveLocalMediaFile(vid.url);
        let tempDownload = null;

        if (!localInput && /^https?:\/\//i.test(vid.url || '')) {
          try {
            const resp = await fetch(vid.url);
            if (resp.ok) {
              const buf = Buffer.from(await resp.arrayBuffer());
              tempDownload = path.join(dirs.uploadsDir, `tmp_${Date.now()}_${i}.mp4`);
              fs.writeFileSync(tempDownload, buf);
              localInput = tempDownload;
            }
          } catch {}
        }
        if (!localInput || !fs.existsSync(localInput)) continue;

        const stamp = `${Date.now().toString(36)}_${i}`;
        const outFilename = `reel_auto_${dirs.slug}_${stamp}.mp4`;
        const outAbs = path.join(dirs.reelsDir, outFilename);

        const aiCopy = await generateCopyAndCtaWithAI({
          client,
          topic: vid.notes || script.hook,
          format: 'reel',
          brief: `${script.hook}. ${script.reveal}. ${brief}`.trim()
        }).catch(() => null);

        const finalHook = (script.hook || aiCopy?.hook || '').slice(0, 120);
        const finalReveal = (script.reveal || vid.notes || 'Guardalo para tenerlo a mano.').slice(0, 230);

        await transcodeToPortraitMp4(localInput, outAbs, {
          hook: finalHook,
          reveal: finalReveal,
          handle: handleTag,
          duration: Number(duration) || 8,
          style: batchStyles[i]
        });

        if (tempDownload && fs.existsSync(tempDownload)) {
          try { fs.unlinkSync(tempDownload); } catch {}
        }

        const outUrl = `${dirs.reelsPublicPrefix}/${encodeURIComponent(outFilename)}`;
        const fullCaption = [
          aiCopy?.caption || `${finalHook}\n\n${finalReveal}\n\n${script.description || ''}`,
          script.hashtags || ''
        ].filter(Boolean).join('\n\n').trim();

        const nowIso = new Date().toISOString();
        // "Publicar ahora" se encola de verdad (antes se marcaba publicado sin publicar);
        // el resto se reparte en días distintos y horarios de buena actividad.
        const schedIso = (publishNow && i === 0) ? new Date().toISOString() : (batchSlots[i] || new Date(Date.now() + (i + 1) * 86_400_000).toISOString());

        const prodItem = {
          id: `prod_${stamp}`,
          filename: outFilename,
          localPath: outAbs,
          profileFolder: dirs.reelsDir,
          url: outUrl,
          hook: finalHook,
          reveal: finalReveal,
          caption: fullCaption,
          sourceUploadId: vid.id,
          createdByBot: true,
          createdAt: nowIso
        };

        const post = {
          id: `post_${stamp}`,
          type: 'reel',
          title: (aiCopy?.title || finalHook || `Reel ${i + 1}`).slice(0, 80),
          caption: fullCaption,
          cta: aiCopy?.ctaDm || '',
          mediaUrl: outUrl,
          mediaUrls: [outUrl],
          sourceUploadId: vid.id,
          producedReelId: prodItem.id,
          localFilePath: outAbs,
          scheduledAt: schedIso,
          autoPublish: Boolean(autoPublish) || (publishNow && i === 0),
          publishedAt: null,
          scriptFormat: script.format || '',
          scriptInteraction: script.interaction || '',
          reelStyle: batchStyles[i]?.id || '',
          status: (autoPublish || (publishNow && i === 0)) ? 'scheduled' : 'pending_publish',
          createdByAgent: 'Bot Fábrica de Reels + Aurora AI',
          likes: 0,
          comments: 0
        };
        prodItem.postId = post.id;

        client.producedReels = Array.isArray(client.producedReels) ? client.producedReels : [];
        client.producedReels.unshift(prodItem);
        client.posts = Array.isArray(client.posts) ? client.posts : [];
        client.posts.unshift(post);

        vid.status = 'used';
        vid.usedAt = nowIso;
        vid.usageCount = (Number(vid.usageCount) || 0) + 1;
        vid.usedInPostIds = Array.isArray(vid.usedInPostIds) ? [...vid.usedInPostIds, post.id] : [post.id];

        produced.push(prodItem);
        createdPosts.push(post);
      }

      if (!produced.length) {
        return res.status(400).json({ success: false, error: 'No se pudieron procesar los archivos de video locales seleccionados.' });
      }

      addAdminNotification(db, {
        clientId: client.id,
        clientName: client.businessName,
        type: 'reels_produced',
        message: `🎬 Bot Fábrica de Reels produjo ${produced.length} Reel(s) listos para publicar para ${client.businessName} en ${dirs.reelsDir}.`
      });
      saveAgencyDB(db);

      let botTriggered = false;
      if (publishNow && createdPosts[0]) {
        botTriggered = Boolean(spawnPublisherBotForPost(client, createdPosts[0]));
      }

      res.json({
        success: true,
        count: produced.length,
        produced,
        posts: createdPosts,
        botTriggered,
        profileFolder: dirs.reelsDir,
        client: sanitizeClientForPublic(client)
      });
    } catch (err) {
      console.error('[REELS-FACTORY] Error en auto-produce:', err);
      res.status(500).json({ success: false, error: err.message });
    }
  });

  publisherQueue = new PersistentJobQueue({
    filePath: path.join(DATA_DIR, 'automation-jobs.json'),
    concurrency: 1,
    handler: async job => {
      if (!['publish_post', 'dm_round', 'drive_sync', 'google_photos_sync'].includes(job.type)) return;
      if (job.type === 'dm_round') {
        if (isIgBrowserBotsSuspended()) return;
        const db = readAgencyDB();
        const client = (db.clients || []).find(item => item.id === job.payload?.clientId);
        // Cliente borrado, en modo Solo API (DMs por navegador desactivados) o ronda ya en curso: no es un fallo, se saltea.
        if (!client || isApiOnlyClient(client)) return;
        if (activeProcesses.get(`${client.id}:dm_monitor`)?.status === 'running') return;
        if (!launchDmMonitorForClient(client, 'cola persistente')) throw new Error('No se pudo iniciar la ronda DM (falta dm-monitor.mjs).');
        return;
      }
      if (job.type === 'drive_sync') {
        const db = readAgencyDB();
        const client = (db.clients || []).find(item => item.id === job.payload?.clientId);
        if (!client) return;
        await runDriveSyncForClient(db, client);
        return;
      }
      if (job.type === 'google_photos_sync') {
        const db = readAgencyDB();
        const client = (db.clients || []).find(item => item.id === job.payload?.clientId);
        if (!client) return;
        await runGooglePhotosSyncForClient(db, client);
        return;
      }
      const db = readAgencyDB();
      const client = (db.clients || []).find(item => item.id === job.payload?.clientId);
      const post = client?.posts?.find(item => item.id === job.payload?.postId);
      if (!client || !post || post.publishState === 'published') return;
      // Job de un lanzamiento anterior (el post se reprogramó o se relanzó después): no publicar fuera de horario.
      if (job.payload?.launchedAt && post.autoLaunchedAt !== job.payload.launchedAt) return;
      if (!spawnPublisherBotForPost(client, post)) throw new Error('Ya existe un publicador activo o el script no está disponible.');
      saveAgencyDB(db);
    }
  });
  publisherQueue.start();

  if (process.env.NODE_ENV !== 'test' && !globalThis.__agencySchedulersStarted) {
    globalThis.__agencySchedulersStarted = true;

    // 0. Chrome solo mientras hay una tarea: si quedó abierto sin bots trabajando, se cierra solo.
    startIdleChromeReaper({ log: m => console.log(`[CHROME] ${m}`) });

    // 0b. Charla diaria automática de MI clon DESACTIVADA: Avatar y MI clon se trabajan aparte, sin creación automática.
    // setInterval(() => { dailyCloneTalkTick().catch(err => console.warn(`[CLON] ${err.message}`)); }, 15 * 60_000).unref?.();

    // 1. Auto-publicador cada 60s para posts programados con autoPublish: true (escalonado por cliente)
    setInterval(() => {
      try {
        const db = readAgencyDB();
        const nowMs = Date.now();
        const staggerMin = Math.max(0, Number(db.settings?.botStaggerMinutes ?? 5));
        let changed = false;
        let launchSlot = 0;
        const pendingJobs = [];
        const graceMin = Number(db.settings?.missedPostGraceMinutes);
        const missedOpts = Number.isFinite(graceMin) && graceMin >= 0 ? { graceMs: graceMin * 60_000 } : {};
        for (const client of db.clients || []) {
          const clientHasApi = Boolean(client.metaInstagram?.accessToken || client.metaInstagramConnected || client.composioConnected);
          if (!canClientPublishOrAutomate(client, { forPublishing: true }).ready || (!client.igConnected && !clientHasApi) || activeBrowsers.has(client.id) || !computeClientBotConfig(client).autoPublisher) continue;
          for (const post of client.posts || []) {
            // No salió a tiempo (PC apagada, bot cortado, reintentos agotados): pasa al próximo horario libre
            const moved = rescheduleMissedPost(client, post, { now: nowMs, ...missedOpts });
            if (moved) {
              changed = true;
              const label = (post.title || post.id).slice(0, 40);
              const why = { missed: 'no salió a horario (sistema apagado)', interrupted: 'la publicación se cortó', failed: 'fallaron los reintentos' }[moved.reason];
              console.log(`[REPROGRAMADO] ${client.businessName}: "${label}" ${why}, pasa a ${moved.to}`);
              addAdminNotification(db, {
                clientId: client.id,
                clientName: client.businessName || client.igHandle,
                type: 'post_rescheduled',
                message: `"${label}" ${why}. Se reprogramó solo para ${new Date(moved.to).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' })}.`
              });
              continue;
            }
            const retryDue = post.publishState === 'error' && post.nextPublishRetryAt && new Date(post.nextPublishRetryAt).getTime() <= nowMs && (Number(post.publishAttemptCount) || 0) < 3;
            if ((post.status === 'pending_publish' || post.status === 'scheduled') && post.autoPublish && post.scheduledAt && (!post.autoLaunchedAt || retryDue)) {
              const dueMs = new Date(post.scheduledAt).getTime();
              if (Number.isFinite(dueMs) && dueMs <= nowMs) {
                if (isIgBrowserBotsSuspended() && !shouldPublishViaApi(client, ['feed', 'story', 'reel'].includes(post.type) ? post.type : 'feed')) continue;
                // Tope del régimen: si hoy ya salió lo permitido de feed/reel, pasa al próximo horario libre
                if (!canPublishToday(client, post, { now: nowMs })) {
                  const tomorrow = new Date(`${regimeDayKey(nowMs + 86_400_000)}T00:00:00-03:00`).getTime();
                  const next = regimeNextSlots(client, regimeSlotKind(post), 1, { now: tomorrow, minLeadMs: 0 })[0];
                  if (next) {
                    post.scheduledAt = next;
                    post.capDeferredAt = new Date(nowMs).toISOString();
                    changed = true;
                    console.log(`[REGIMEN] ${client.businessName}: tope diario alcanzado, "${(post.title || post.id).slice(0, 40)}" pasa a ${next}`);
                  }
                  continue;
                }
                post.autoLaunchedAt = new Date().toISOString();
                changed = true;
                const delayMs = launchSlot * staggerMin * 60_000;
                launchSlot++;
                // Se encola en la cola persistente (no setTimeout): sobrevive a reinicios del puente y,
                // si ya hay otro publicador activo para la cuenta, la cola reintenta en vez de perder el post.
                // launchedAt ata el job a este lanzamiento: si después se reprograma, el job viejo no publica.
                pendingJobs.push([{ clientId: client.id, postId: post.id, launchedAt: post.autoLaunchedAt }, {
                  idempotencyKey: `publish:${client.id}:${post.id}:${post.autoLaunchedAt}:${Number(post.publishAttemptCount) || 0}`,
                  maxAttempts: 5,
                  runAfter: new Date(nowMs + delayMs).toISOString()
                }]);
              }
            }
          }
        }
        // TikTok: reels con "También en TikTok" ya vencidos → 1 por ciclo (el perfil se usa de a uno)
        for (const client of db.clients || []) {
          if (activeBrowsers.has(client.id) || !client.socialAccounts?.tiktok?.connected || !computeClientBotConfig(client).tiktokPublisher) continue;
          const igBusy = ['feed', 'story', 'reel'].some(t => activeProcesses.get(`${client.id}:ig_publish_${t}`)?.status === 'running');
          if (igBusy || pendingJobs.some(([p]) => p.clientId === client.id)) continue; // Instagram primero
          const due = (client.posts || []).find(p => {
            const t = p.tiktok;
            if (!t?.enabled || !['pending', 'retry'].includes(t.state)) return false;
            if (t.state === 'retry' && t.nextRetryAt && new Date(t.nextRetryAt).getTime() > nowMs) return false;
            if (p.status === 'pending_approval') return false;
            return p.scheduledAt && new Date(p.scheduledAt).getTime() <= nowMs;
          });
          if (due && spawnTikTokPublisherForPost(client, due)) { changed = true; break; }
        }
        if (changed) saveAgencyDB(db);
        // Encolar después de guardar, para que el publicador lea la base ya actualizada.
        for (const [payload, options] of pendingJobs) publisherQueue?.enqueue('publish_post', payload, options);
      } catch (error) {
        console.warn('[AGENCY-SCHEDULER] Error en auto-publicador:', error.message);
      }
    }, 60_000).unref();

    // 2. Agente autónomo de DMs por API oficial (cada 4 min → velocidad setter <5 min, sin navegador)
    //    - Sincroniza DMs entrantes (meta_api_dm_sync) y responde solo con entrenamiento setter (meta_api_dm_agent)
    let dmApiTickBusy = false;
    const runMetaApiDmSyncTick = async () => {
      if (dmApiTickBusy || !controlOn('meta_api_dm_sync')) return;
      dmApiTickBusy = true;
      try {
        const db = readAgencyDB();
        for (const client of db.clients || []) {
          if (!client?.metaInstagram?.accessToken || client.archived) continue;
          try {
            const r = await syncClientDmsViaApi(client.id);
            if (r.added > 0) console.log(`💬 [DM API] @${client.igHandle}: +${r.added} mensaje(s) nuevo(s).`);
            if (controlOn('meta_api_dm_agent')) {
              const a = await autoReplyUnreadDmsViaApi(client.id);
              if (a.replied > 0) console.log(`🤖 [SETTER API] @${client.igHandle}: ${a.replied} respuesta(s) enviada(s)${a.flagged ? ` (${a.flagged} a revisión)` : ''}.`);
            }
          } catch (err) {
            console.warn(`💬 [DM API] @${client.igHandle}: ${err.message}`);
          }
        }
      } finally {
        dmApiTickBusy = false;
      }
    };
    setTimeout(() => runMetaApiDmSyncTick().catch(() => {}), 55_000).unref();
    setInterval(() => { runMetaApiDmSyncTick().catch(() => {}); }, 4 * 60_000).unref();
    setInterval(() => {
      if (isIgBrowserBotsSuspended('ig_browser_dms')) return;
      try {
        const db = readAgencyDB();
        const staggerMin = Math.max(0, Number(db.settings?.botStaggerMinutes ?? 5));
        let slot = 0;
        for (const client of db.clients || []) {
          if (!canClientPublishOrAutomate(client).ready || !client.igConnected || isApiOnlyClient(client) || !computeClientBotConfig(client).dmRound || activeBrowsers.has(client.id)) continue;
          const key = `${client.id}:dm_monitor`;
          const cur = activeProcesses.get(key);
          if (cur?.status === 'running') continue;
          const delayMs = slot * staggerMin * 60_000;
          slot++;
          publisherQueue?.enqueue('dm_round', { clientId: client.id }, {
            idempotencyKey: `dm-round:${client.id}:${new Date().toISOString().slice(0, 13)}`,
            maxAttempts: 3,
            runAfter: new Date(Date.now() + delayMs).toISOString()
          });
        }
      } catch (error) {
        console.warn('[AGENCY-SCHEDULER] Error en ronda DM:', error.message);
      }
    }, 15 * 60_000).unref();

    // 3. Agente de sincronización continua de Google Drive (cada 10 minutos revisa carpetas vinculadas)
    const runAllDriveSyncPass = async () => {
      try {
        const db = readAgencyDB();
        for (const client of db.clients || []) {
          if (Array.isArray(client.driveSyncFolders) && client.driveSyncFolders.length > 0) {
            publisherQueue?.enqueue('drive_sync', { clientId: client.id }, {
              idempotencyKey: `drive-sync:${client.id}:${new Date().toISOString().slice(0, 10)}:${Math.floor(Date.now() / 600_000)}`,
              maxAttempts: 3
            });
          }
        }
      } catch (error) {
        console.warn('[AGENCY-SCHEDULER] Error en sincronización Drive:', error.message);
      }
    };
    setTimeout(runAllDriveSyncPass, 45_000).unref();
    setInterval(runAllDriveSyncPass, 10 * 60_000).unref();

    // 3b. Sincronización de álbumes de Google Fotos: 1 vez por día (evita pedidos innecesarios cada 10 min)
    const runDailyGooglePhotosSyncPass = async () => {
      try {
        const db = readAgencyDB();
        const todayKey = regimeDayKey();
        for (const client of db.clients || []) {
          const gpDisabled = new Set(Array.isArray(client.googlePhotosSyncDisabledUrls) ? client.googlePhotosSyncDisabledUrls : []);
          const hasGPhotos = (Array.isArray(client.googlePhotosSyncAlbums) && client.googlePhotosSyncAlbums.length > 0)
            || (client.uploads || []).some(u => u.googlePhotosAlbumUrl && !gpDisabled.has(u.googlePhotosAlbumUrl));
          if (hasGPhotos && client.googlePhotosSyncLastDay !== todayKey) {
            client.googlePhotosSyncLastDay = todayKey;
            publisherQueue?.enqueue('google_photos_sync', { clientId: client.id }, {
              idempotencyKey: `gphotos-sync:${client.id}:${todayKey}`,
              maxAttempts: 2
            });
          }
        }
        saveAgencyDB(db);
      } catch (error) {
        console.warn('[AGENCY-SCHEDULER] Error en sincronización diaria de Google Fotos:', error.message);
      }
    };
    setTimeout(runDailyGooglePhotosSyncPass, 60_000).unref();
    setInterval(runDailyGooglePhotosSyncPass, 24 * 60 * 60_000).unref();

    // 6. Cola de creación automática: cada 30 s revisa videos nuevos y, si no hay otro bot trabajando, corre la Fábrica oculta
    const recovered = contentQueue.recoverRunning();
    if (recovered) console.log(`[COLA] ${recovered} tanda(s) quedaron a medias al reiniciar; vuelven a la cola.`);
    setTimeout(() => runContentQueueTick().catch(e => console.warn('[COLA]', e.message)), 20_000).unref();
    setInterval(() => runContentQueueTick().catch(e => console.warn('[COLA]', e.message)), 30_000).unref();

    // 9. Estadísticas diarias (ventana 06:30–07:30, sin navegador): una vez por día por cliente conectado
    let statsQueueRunning = false;
    const runDailyStatsQueue = async () => {
      if (statsQueueRunning || !slotAllowed('daily_stats')) return;
      statsQueueRunning = true;
      try {
        const today = new Date().toISOString().slice(0, 10);
        const suspended = isIgBrowserBotsSuspended('ig_browser_stats');
        const ids = (readAgencyDB().clients || [])
          .filter(c => {
            if (!canClientPublishOrAutomate(c).ready) return false;
            if (suspended) return Boolean(c.metaInstagram?.accessToken || c.composioConnected);
            return Boolean(c.botBrowserProfile?.loggedInAt || c.chromeProfile?.loggedInAt || c.igCredential?.data || c.metaInstagram?.accessToken || c.composioConnected);
          })
          .filter(c => {
            if (suspended) return !(c.statsHistory || []).some(s => s.date === today);
            return !(c.statsHistory || []).some(s => s.date === today && /Scraper/i.test(s.source || '') && c.instagramSnapshot?.scrapedAt?.slice(0, 10) === today);
          })
          .map(c => c.id);
        if (!ids.length) return;
        console.log(`📊 [Stats diarias] En cola: ${ids.length} cliente(s)${suspended ? ' (solo API)' : ''}.`);
        for (const id of ids) {
          try {
            if (!suspended) {
              const pre = startProvision(id);
              if (pre.started) await pre.job.promise;
              else if (pre.reason === 'en curso') await chromeLoginJobs.get(id)?.promise;
            }
            let r = await collectRobustClientInstagramStats(id, { preferComposio: suspended });
            if (!suspended && r.scrapeError && /sesión no está iniciada|verificación|login/i.test(r.scrapeError)) {
              const again = startProvision(id, { force: true });
              if (again.started) { await again.job.promise; r = await collectRobustClientInstagramStats(id, { preferComposio: false }); }
            }
            console.log(`📊 [Stats diarias] OK ${id}: ${r.entry?.followers ?? '?'} seguidores${r.scrapeError ? ' (⚠️ ' + r.scrapeError + ')' : ''}`);
          } catch (e) { console.warn(`📊 [Stats diarias] Falló ${id}: ${e.message}`); }
        }
      } finally { statsQueueRunning = false; }
    };
    setTimeout(() => runDailyStatsQueue().catch(() => {}), 60_000).unref();
    setInterval(() => runDailyStatsQueue().catch(() => {}), 15 * 60_000).unref();

    // 8. Ronda de Meta AI (cada 10 min elige al próximo cliente) y régimen de publicación (cada 30 min)
    setTimeout(() => runMetaRoundTick().catch(e => console.warn('[META-AI]', e.message)), 90_000).unref();
    setInterval(() => runMetaRoundTick().catch(e => console.warn('[META-AI]', e.message)), 10 * 60_000).unref();
    setTimeout(() => runRegimeTick().catch(e => console.warn('[REGIMEN]', e.message)), 5 * 60_000).unref();
    setInterval(() => runRegimeTick().catch(e => console.warn('[REGIMEN]', e.message)), 30 * 60_000).unref();

    // 9. Prospectos de la agencia: una búsqueda automática por día (nicho rotativo del plan de búsqueda)
    setTimeout(() => { try { runAgencyProspectAutoTick(); } catch (e) { console.warn('[PROSPECTOS]', e.message); } }, 4 * 60_000).unref();
    setInterval(() => { try { runAgencyProspectAutoTick(); } catch (e) { console.warn('[PROSPECTOS]', e.message); } }, 20 * 60_000).unref();

    // 10. 🔥 Virales: una vez por día (desde las 7) busca lo viral del nicho de cada cliente, sin IA
    viralHunter.startScheduler();

    // 7. Crecimiento: cada 20 min mide las publicaciones de un cliente o, una vez por semana, Gemini saca conclusiones
    setTimeout(() => runGrowthTick().catch(e => console.warn('[CRECIMIENTO]', e.message)), 3 * 60_000).unref();
    setInterval(() => runGrowthTick().catch(e => console.warn('[CRECIMIENTO]', e.message)), 20 * 60_000).unref();

    // Resumen diario automático (ventana 07:00–08:00, sin navegador, 1 vez por día)
    let lastSummaryDate = '';
    const runDailySummaryTick = async () => {
      const todayKey = localDay(new Date());
      if (lastSummaryDate === todayKey || !slotAllowed('daily_summary')) return;
      await buildDailyExecutiveSummary({ db: readAgencyDB() });
      lastSummaryDate = todayKey;
    };
    setTimeout(() => runDailySummaryTick().catch(() => {}), 2 * 60_000).unref();
    setInterval(() => runDailySummaryTick().catch(() => {}), 15 * 60_000).unref();

    // Onboarding automático de Meta (invitación → aceptación → OAuth) cada 2 minutos para clientes pendientes
    const runMetaOnboardingTick = async () => {
      try {
        const db = readAgencyDB();
        for (const c of db.clients || []) {
          const st = String(c?.status || '').toLowerCase();
          if (!c || c.archived || ['paused', 'inactive', 'cancelled', 'archived'].includes(st)) continue;
          if (c.id === db.settings?.agencyAccountClientId) continue;
          if (c.metaInstagram?.accessToken) continue;
          const handle = normalizeCleanIgHandle(c.igHandle || '');
          if (!isValidIgHandleFormat(handle)) continue;
          await runAutoMetaOnboarding(c.id).catch(e => console.warn('[META-ONBOARD]', handle, e.message));
        }
      } catch (e) {
        console.warn('[META-ONBOARD-TICK]', e.message);
      }
    };
    setTimeout(() => runMetaOnboardingTick().catch(() => {}), 45_000).unref();
    setInterval(() => runMetaOnboardingTick().catch(() => {}), 2 * 60_000).unref();

    const makeCarouselMediaHooks = (clientId) => ({
      loadImageFn: async (up) => {
        const u = String(up?.url || '');
        if (u.startsWith('/agency-uploads/') || u.startsWith('/uploads/')) {
          const rel = decodeURIComponent(u.replace(/^\/(agency-)?uploads\//, '').split('?')[0]);
          const localSrc = path.resolve(CLIENT_UPLOADS_DIR, rel);
          if (localSrc.startsWith(path.resolve(CLIENT_UPLOADS_DIR) + path.sep) && fs.existsSync(localSrc)) {
            return fs.readFileSync(localSrc);
          }
        }
        if (/^https?:\/\//i.test(u)) {
          const resp = await fetch(u, { signal: AbortSignal.timeout(20_000) });
          if (resp.ok) return Buffer.from(await resp.arrayBuffer());
        }
        return null;
      },
      uploadImageFn: async (buffer, filename) => {
        const dataUri = `data:image/png;base64,${buffer.toString('base64')}`;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const cld = await uploadBase64ToCloudinary(dataUri, filename);
            if (cld?.url) return cld.url;
          } catch {}
        }
        const saved = saveRawClientUploadFile(clientId, filename, buffer);
        return saved?.url || '';
      }
    });

    // Auto-Carruseles desde carpetas de fotos propias del cliente (ventana 14:00–15:00, solo modo Material → Fábrica)
    const runDailyAutoCarouselsTick = async () => {
      if (!slotAllowed('feed_carousels')) return;
      try {
        const db = readAgencyDB();
        const active = (db.clients || []).filter(c => c.autoContentConfig?.autoCarouselsFromFeed === true && canClientPublishOrAutomate(c).ready);
        for (const c of active) {
          if (autoCarouselBusy.has(c.id)) continue;
          const pending = findPendingCarouselFolders(c, { excludeAiFolders: true });
          if (!pending.length) continue;
          autoCarouselBusy.add(c.id);
          try {
            const created = await generateAutoCarouselsForClient(c, {
              maxPerRun: 2,
              approvalStatus: 'scheduled',
              renderOverlays: true,
              excludeAiFolders: true,
              ...makeCarouselMediaHooks(c.id)
            });
            const added = insertNewCarouselsAtomic(c.id, created);
            if (added.length) {
              recordEvolutionEvent('carousel', { clientId: c.id, count: added.length });
              console.log(`🧩 [Auto-Carruseles Editorial] ${c.businessName}: ${added.length} carrusel(es) diseñado(s) con texto sobre fotos propias.`);
            }
          } finally {
            autoCarouselBusy.delete(c.id);
          }
        }
      } catch (e) {
        console.warn('[AUTO-CARRUSELES]', e.message);
      }
    };
    setTimeout(() => runDailyAutoCarouselsTick().catch(() => {}), 4 * 60_000).unref();
    setInterval(() => runDailyAutoCarouselsTick().catch(() => {}), 20 * 60_000).unref();

    // Auto-Historias diarias editoriales (frases limpias ↔ fotos Pexels/Pixabay 9:16, directo por API oficial)
    const autoStoryBusy = new Set();
    const makeStoryUploadHook = (clientId) => async (buffer, filename) => {
      const dataUri = `data:image/png;base64,${buffer.toString('base64')}`;
      let finalUrl = '';
      for (let attempt = 0; attempt < 2 && !finalUrl; attempt++) {
        try {
          const cld = await uploadBase64ToCloudinary(dataUri, filename);
          if (cld?.url) finalUrl = cld.url;
        } catch {}
      }
      const saved = saveRawClientUploadFile(clientId, filename, buffer);
      if (!finalUrl) finalUrl = saved?.url || '';
      if (finalUrl) {
        const freshUp = readAgencyDB();
        const fcUp = (freshUp.clients || []).find(x => x.id === clientId);
        if (fcUp) {
          registerAdminClientUpload({
            db: freshUp,
            client: fcUp,
            finalUrl,
            filename: saved?.filename || filename,
            isVideo: false,
            notes: 'Historia editorial automática',
            processingMode: 'ready',
            targetFormat: 'story',
            groupId: 'folder_story',
            groupName: 'Historias',
            sizeBytes: saved?.sizeBytes || buffer.length,
            provider: 'story-director',
            autoCreateReel: false
          });
          saveAgencyDB(freshUp);
        }
      }
      return finalUrl;
    };

    const runAutoStoriesForClient = async (clientId, { count = null, forceApproval = null } = {}) => {
      if (!clientId || autoStoryBusy.has(clientId)) return { busy: true, createdCount: 0, created: [] };
      const dbSnap = readAgencyDB();
      const c = (dbSnap.clients || []).find(x => x.id === clientId);
      if (!c) return { notFound: true, createdCount: 0, created: [] };
      const needed = count != null ? count : storiesNeededForToday(c);
      if (needed <= 0) return { createdCount: 0, created: [], message: 'Ya tenés cubiertos los próximos 3 meses de Historias según el plan del cliente.' };
      autoStoryBusy.add(clientId);
      try {
        const statusToUse = forceApproval || approvalStatus(c, 'scheduled');
        const { createdPosts, nextMemory } = await generateDailyStoriesForClient(c, {
          count: needed,
          approvalStatus: statusToUse,
          uploadImageFn: makeStoryUploadHook(c.id)
        });
        if (createdPosts.length) {
          updateAgencyDB((fresh) => {
            const target = (fresh.clients || []).find(x => x.id === clientId);
            if (!target) return;
            target.posts = Array.isArray(target.posts) ? target.posts : [];
            const existingIds = new Set(target.posts.map(p => p.id));
            target.posts.unshift(...createdPosts.filter(p => p && !existingIds.has(p.id)));
            target.autoContentConfig = {
              ...(target.autoContentConfig || {}),
              storyMemory: nextMemory,
              lastAutoStoriesDate: localDay(new Date()),
              updatedAt: new Date().toISOString()
            };
          });
          recordEvolutionEvent('story_daily', { clientId: c.id, count: createdPosts.length });
          console.log(`◎ [Auto-Historias] ${c.businessName || c.igHandle}: ${createdPosts.length} historia(s) editorial(es) programada(s) por API.`);
        }
        return { createdCount: createdPosts.length, created: createdPosts };
      } finally {
        autoStoryBusy.delete(clientId);
      }
    };

    const runDailyAutoStoriesTick = async () => {
      if (!slotAllowed('daily_stories')) return;
      try {
        const db = readAgencyDB();
        const active = (db.clients || []).filter(c =>
          c && !c.archived && c.status !== 'cancelled' && c.status !== 'inactive'
          && c.autoContentConfig?.autoDailyStories === true
          && canClientPublishOrAutomate(c).ready
        );
        for (const c of active) {
          if (storiesNeededForToday(c) <= 0) continue;
          await runAutoStoriesForClient(c.id).catch(err => console.warn('[AUTO-HISTORIAS cliente]', c.businessName, err.message));
        }
      } catch (e) {
        console.warn('[AUTO-HISTORIAS]', e.message);
      }
    };
    setTimeout(() => runDailyAutoStoriesTick().catch(() => {}), 6 * 60_000).unref();
    setInterval(() => runDailyAutoStoriesTick().catch(() => {}), 20 * 60_000).unref();

    app.post('/api/agency/admin/clients/:id/stories/auto-generate', async (req, res) => {
      try {
        const rawCount = req.body?.count;
        // Pedido manual: siempre genera un bloque completo de 4 historias en horarios pico distintos
        const count = rawCount != null ? Math.max(1, Math.min(8, Number(rawCount) || 4)) : 4;
        const out = await runAutoStoriesForClient(req.params.id, { count });
        if (out.notFound) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
        if (out.busy) return res.json({ success: true, createdCount: 0, message: 'Ya se están generando Historias para este cliente.' });
        return res.json({ success: true, createdCount: out.createdCount, message: out.message || '', posts: out.created });
      } catch (e) {
        return res.status(500).json({ success: false, error: e.message || 'No se pudieron generar las Historias.' });
      }
    });

    // Topes diarios de producción (se pueden ajustar sin tocar código con variables de entorno)
    const AVATAR_TANDAS_PER_DAY = Math.max(1, Math.min(6, Number(process.env.KS_AVATAR_TANDAS_PER_DAY) || 3));
    // Producción en bucle: tope alto por cuenta (lo que no entra en el día va al calendario de los días siguientes)
    const FACTORY_REELS_PER_DAY = Math.max(1, Math.min(48, Number(process.env.KS_FACTORY_REELS_PER_DAY) || 24));
    const FACTORY_QUEUE_DEPTH = Math.max(1, Math.min(6, Number(process.env.KS_FACTORY_QUEUE_DEPTH) || 2));

    // Auto-Avatar diario (hasta AVATAR_TANDAS_PER_DAY tandas con videos por día por cliente).
    // Registro propio y reglas en avatar-daily-runner.mjs: cuenta solo tandas que entregaron videos,
    // reintenta con espera, sobrevive a reinicios y comparte el tope de ventanas con los carruseles.
    avatarDaily.recoverInterruptedAvatarRuns({ dataDir: DATA_DIR, today: localDay(new Date()), log: m => console.log(m) });
    const runDailyAvatarAutoTick = async () => {
      if (!slotAllowed('daily_avatars')) return;
      const maxSlots = Math.max(1, Math.min(5, Number(process.env.KS_MAX_CHROME_WINDOWS) || 5));
      let renderTurn = false;
      try {
        renderTurn = queueOrganizer.whoseTurn(readAgencyDB(), { pendingRender: contentQueue.pending().length }).turn === 'render';
      } catch {}
      if (!avatarDaily.canStartAvatarNow({ activeBrowsers: activeBrowsers.size, maxSlots, contentJobRunning: Boolean(contentJobRunning), renderTurn })) return;
      try {
        const todayLocal = localDay(new Date());
        const db = readAgencyDB();
        const picked = avatarDaily.pickAvatarDailyCandidate(db.clients || [], {
          today: todayLocal,
          tandasPerDay: AVATAR_TANDAS_PER_DAY,
          busyIds: new Set(activeBrowsers.keys())
        });
        const c = picked.client;
        if (!c) return;
        // Si a la cuenta le quedan pocas frases propias, el equipo IA (guionista con su voz) escribe aperturas nuevas
        try {
          const { callFreeLlmApi } = await import('./llm-router.mjs');
          await avatarPhrases.ensureFreshAvatarPhrases(c, {
            callLlm: ({ systemPrompt, userPrompt, models }) => callFreeLlmApi({ systemPrompt, userPrompt, models, json: true, temperature: 0.85, maxTokens: 900, timeoutMs: 40_000 }),
            updateDb: updateAgencyDB,
            log: m => console.log(m)
          });
        } catch (err) { console.warn('[AUTO-AVATAR frases]', err.message); }
        avatarDaily.recordAvatarStart(c.id, { today: todayLocal });
        avatarDaily.dailyRuns.set(c.id, todayLocal);
        let fakeStatus = 200;
        let fakePayload = null;
        const fakeReq = { params: { id: c.id }, body: { kind: 'balanced', maxVideos: 1 } };
        const fakeRes = {
          status(code) { fakeStatus = code; return this; },
          json(obj) { fakePayload = obj; return obj; }
        };
        try {
          await avatarGenerateHandler(fakeReq, fakeRes);
        } catch (err) {
          fakeStatus = 500;
          fakePayload = { success: false, error: err.message };
        }
        if (fakeStatus < 400 && fakePayload?.success) {
          updateAgencyDB((fresh) => {
            const target = (fresh.clients || []).find(x => x.id === c.id);
            if (target) {
              const prevCfg = target.autoContentConfig || {};
              target.autoContentConfig = { ...prevCfg, lastAvatarDailyDate: todayLocal, updatedAt: new Date().toISOString() };
            }
          });
          recordEvolutionEvent('avatar_daily', { clientId: c.id, clientName: c.businessName || c.igHandle });
          console.log(`🧑 [Auto-Avatar Diario] ${c.businessName || c.igHandle}: tanda iniciada (${picked.state.done}/${AVATAR_TANDAS_PER_DAY} con videos hoy).`);
        } else {
          // No llegó a abrir Gemini (foto, frases, perfil ocupado…): cuenta como falla y reintenta con espera
          avatarDaily.dailyRuns.delete(c.id);
          avatarDaily.recordAvatarEnd(c.id, { got: 0, code: 1, today: todayLocal, error: fakePayload?.error || `HTTP ${fakeStatus}` });
          console.warn(`🧑 [Auto-Avatar Diario] ${c.businessName || c.igHandle}: no arrancó (${fakePayload?.error || fakeStatus}).`);
        }
      } catch (e) {
        console.warn('[AUTO-AVATAR]', e.message);
      }
    };
    setTimeout(() => runDailyAvatarAutoTick().catch(() => {}), 5 * 60_000).unref();
    setInterval(() => runDailyAvatarAutoTick().catch(() => {}), 10 * 60_000).unref();

    // Auto-Carruseles IA diarios: 5 por ChatGPT + 5 por Meta AI por cada cliente con el interruptor ON.
    // Apenas arranca el servidor, abre AMBOS proveedores juntos en paralelo (en distintos perfiles Chrome)
    // y encadena el siguiente turno sin esperar 15 min si un cliente terminó su tanda.
    // Meta AI corta solo a las 5 imágenes diarias (queda bloqueado hasta el otro día); ChatGPT avisa su límite igual.
    const DAILY_AI_TARGET_PER_PROVIDER = Math.max(1, Math.min(20, Number(process.env.KS_AI_CAROUSELS_PER_PROVIDER) || 10));
    const getDailyAiCounts = (cfg = {}, today) => {
      const prev = cfg.dailyAiCarouselCounts && cfg.dailyAiCarouselCounts.date === today ? cfg.dailyAiCarouselCounts : null;
      return {
        date: today,
        chatgpt: Number(prev?.chatgpt) || 0,
        meta: Number(prev?.meta) || 0,
        chatgptBlockedDate: prev?.chatgptBlockedDate || '',
        metaBlockedDate: prev?.metaBlockedDate || ''
      };
    };
    const runDailyChatgptCarouselTick = async () => {
      if (!slotAllowed('ai_carousels')) return;
      try {
        const maxSlots = Math.max(1, Math.min(5, Number(process.env.KS_MAX_CHROME_WINDOWS) || 5));
        if (activeBrowsers.size >= maxSlots) return;
        // Cola inteligente: nunca abrir navegadores mientras la Fábrica graba (sale a saltos), y ceder el turno
        // cuando la organizadora dice que faltan antes reels que feed.
        if (contentJobRunning) return;
        const now = new Date();
        const todayLocal = localDay(now);
        const db = readAgencyDB();
        if (activeBrowsers.size === 0 && queueOrganizer.whoseTurn(db, { pendingRender: contentQueue.pending().length }).turn === 'render') return;
        const chatgptCandidates = [];
        const metaCandidates = [];
        const allowChatgptCarousel = isControlEnabled(db, 'carousel_chatgpt');
        const allowMetaCarousel = isControlEnabled(db, 'carousel_meta');
        if (!allowChatgptCarousel && !allowMetaCarousel) return;
        for (const c of db.clients || []) {
          if (!c || c.archived || c.status === 'cancelled' || c.status === 'inactive') continue;
          if (c.autoContentConfig?.autoChatgptCarousels !== true) continue;
          const igAcc = String(c.igHandle || '').replace(/^@/, '').trim();
          if (!igAcc) continue;
          if (activeBrowsers.has(c.id)) continue;
          const cnt = getDailyAiCounts(c.autoContentConfig, todayLocal);
          const chatgptBlock = getAiProviderBlockInfo(c.autoContentConfig, 'chatgpt', igAcc, todayLocal, now);
          const metaBlock = getAiProviderBlockInfo(c.autoContentConfig, 'meta', igAcc, todayLocal, now);
          const needChatgpt = allowChatgptCarousel && cnt.chatgpt < DAILY_AI_TARGET_PER_PROVIDER && !chatgptBlock.blocked;
          const needMeta = allowMetaCarousel && cnt.meta < DAILY_AI_TARGET_PER_PROVIDER && !metaBlock.blocked;
          if (needChatgpt) chatgptCandidates.push({ c, count: cnt.chatgpt, provider: 'chatgpt' });
          if (needMeta) metaCandidates.push({ c, count: cnt.meta, provider: 'meta' });
        }
        chatgptCandidates.sort((a, b) => a.count - b.count);
        metaCandidates.sort((a, b) => a.count - b.count);

        const toLaunch = [];
        const usedClients = new Set();
        // Una ventana guardada para el avatar diario mientras alguna cuenta tenga avatares pendientes hoy
        let avatarReserve = 0;
        try {
          if (maxSlots > 1 && avatarDaily.dailyRuns.size === 0 && avatarDaily.avatarSlotWanted(db.clients || [], { today: todayLocal, tandasPerDay: AVATAR_TANDAS_PER_DAY })) avatarReserve = 1;
        } catch {}
        const availableSlots = Math.max(0, maxSlots - activeBrowsers.size - avatarReserve);
        // Llena hasta maxSlots (máx. 5) navegadores en paralelo alternando ChatGPT y Meta AI sin repetir cliente
        let ci = 0;
        let mi = 0;
        while (toLaunch.length < availableSlots && (ci < chatgptCandidates.length || mi < metaCandidates.length)) {
          while (ci < chatgptCandidates.length && usedClients.has(chatgptCandidates[ci].c.id)) ci++;
          if (ci < chatgptCandidates.length && toLaunch.length < availableSlots) {
            toLaunch.push(chatgptCandidates[ci]);
            usedClients.add(chatgptCandidates[ci].c.id);
            ci++;
          }
          while (mi < metaCandidates.length && usedClients.has(metaCandidates[mi].c.id)) mi++;
          if (mi < metaCandidates.length && toLaunch.length < availableSlots) {
            toLaunch.push(metaCandidates[mi]);
            usedClients.add(metaCandidates[mi].c.id);
            mi++;
          }
        }
        if (!toLaunch.length) return;

        await Promise.allSettled(toLaunch.map(async (picked) => {
          const result = await launchChatgptCarouselForClient(picked.c.id, { sheets: 1, provider: picked.provider });
          if (result?.ok) {
            recordEvolutionEvent('chatgpt_carousel_daily', { clientId: picked.c.id, provider: picked.provider, topic: result.topic });
            console.log(`🎨 [Auto-Carrusel IA 5+5] ${picked.c.businessName || picked.c.igHandle}: "${result.topic}" iniciado (${picked.provider}).`);
          }
        }));
      } catch (e) {
        console.warn('[AUTO-CHATGPT]', e.message);
      }
    };
    setTimeout(() => runDailyChatgptCarouselTick().catch(() => {}), 15_000).unref();
    setInterval(() => runDailyChatgptCarouselTick().catch(() => {}), 5 * 60_000).unref();

    // Carruseles 100% locales (fotos de stock + texto editorial, sin navegador): cuando ChatGPT y Meta AI ya
    // llegaron a su límite del día, la Fábrica sigue produciendo feed sola.
    const LOCAL_CAROUSELS_PER_DAY = Math.max(1, Math.min(12, Number(process.env.KS_LOCAL_CAROUSELS_PER_DAY) || 4));
    let localCarouselBusy = false;
    const runLocalCarouselsTick = async () => {
      if (!slotAllowed('feed_carousels') || localCarouselBusy || contentJobRunning) return;
      localCarouselBusy = true;
      try {
        const today = localDay(new Date());
        const db = readAgencyDB();
        const candidates = (db.clients || [])
          .filter(c => canClientPublishOrAutomate(c).ready && wantsLocalCarousel(c, { today, perDay: LOCAL_CAROUSELS_PER_DAY, aiTarget: DAILY_AI_TARGET_PER_PROVIDER }))
          .sort((a, b) => localCarouselsToday(a, today) - localCarouselsToday(b, today));
        const c = candidates[0];
        if (!c) return;
        const { items, groupId, error, source } = await buildStockCarouselFolder(c, { count: 4 });
        if (items.length < 3) { if (error) console.warn('[CARRUSEL-LOCAL]', c.businessName, error); return; }
        const hooks = makeCarouselMediaHooks(c.id);
        const created = await generateAutoCarouselsForClient({ ...c, uploads: [...(c.uploads || []), ...items] }, {
          groupId, maxPerRun: 1, approvalStatus: 'scheduled', renderOverlays: true, excludeAiFolders: true, ...hooks,
          loadImageFn: async (up) => loadLocalGeneratedImage(up) || hooks.loadImageFn(up)
        });
        const added = insertNewCarouselsAtomic(c.id, created.map(p => ({ ...p, source: 'local_carousel_factory', stockIds: items.map(i => i.stockId) })));
        const addedIds = new Set((added || []).map(p => p.id));
        updateAgencyDB((fresh) => {
          const target = (fresh.clients || []).find(x => x.id === c.id);
          if (!target) return;
          for (const p of target.posts || []) {
            if (addedIds.has(p.id) && !p.scheduledAt) p.scheduledAt = regimeNextSlots(target, 'feed', 1)[0] || null;
          }
          const prevCfg = target.autoContentConfig || {};
          target.autoContentConfig = {
            ...prevCfg,
            localCarouselDate: today,
            localCarouselCount: localCarouselsToday(target, today) + (addedIds.size ? 1 : 0),
            localCarouselStockIds: [...items.map(i => i.stockId), ...(prevCfg.localCarouselStockIds || [])].slice(0, 400),
            updatedAt: new Date().toISOString()
          };
        });
        if (addedIds.size) {
          recordEvolutionEvent('carousel', { clientId: c.id, count: addedIds.size, source: 'local' });
          console.log(`🧩 [Carrusel Local] ${c.businessName}: carrusel de ${items.length} láminas (${source}) armado sin navegador (IA de navegador agotada hoy).`);
        }
      } catch (e) {
        console.warn('[CARRUSEL-LOCAL]', e.message);
      } finally {
        localCarouselBusy = false;
      }
    };
    setTimeout(() => runLocalCarouselsTick().catch(() => {}), 2 * 60_000).unref();
    setInterval(() => runLocalCarouselsTick().catch(() => {}), 10 * 60_000).unref();

    // Reparto automático en cadena del cupo diario gratuito de Cloudflare (ventanas 06:45–07:45 y 15:00–16:00)
    let cfFillerRunning = false;
    const runDailyCloudflareFillerTick = async () => {
      if (cfFillerRunning || !slotAllowed('cloudflare_images')) return;
      if (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_API_TOKEN) return;
      cfFillerRunning = true;
      try {
        const db = readAgencyDB();
        const eligibleClients = (db.clients || []).filter(c => {
          if (!c || c.archived || ['inactive', 'cancelled', 'paused', 'archived'].includes(String(c.status || '').toLowerCase())) return false;
          const mode = normalizeProductionMode(null, c.autoContentConfig);
          if (mode === 'client_as_is') return false;
          return c.autoContentConfig?.autoCloudflareImages === true || mode === 'factory_full';
        });
        if (!eligibleClients.length) return;
        const plan = planDailyCloudflareBatch(eligibleClients, { maxPerClientPerRun: 4, reserveImages: 25, bankTargetPerClient: 12 });
        if (!plan.allocations.length) return;
        for (const alloc of plan.allocations) {
          const client = (db.clients || []).find(c => String(c.id) === String(alloc.clientId));
          if (!client) continue;
          const pack = await generateClientImagePack({
            client,
            count: alloc.imagesToGenerate,
            format: 'carousel',
            purpose: alloc.purpose
          });
          if (pack.created.length) {
            console.log(`🖼️ [Cloudflare Banco Diario] ${alloc.name}: +${pack.created.length} imagen(es) gratis (${alloc.purpose}). Restan ~${pack.quota.estimatedFastImagesLeft} hoy.`);
          }
        }
      } catch (e) {
        console.warn('[CLOUDFLARE-FILLER]', e.message);
      } finally {
        cfFillerRunning = false;
      }
    };
    setTimeout(() => runDailyCloudflareFillerTick().catch(() => {}), 2 * 60_000).unref();
    setInterval(() => runDailyCloudflareFillerTick().catch(() => {}), 30 * 60_000).unref();

    // Reels orgánicos diarios con Avatar + Guion de nuestra fábrica (ventana exclusiva 09:30–12:30, sin tocar uploads del cliente)
    const runDailyFactoryReelsTick = async () => {
      if (!slotAllowed('factory_reels')) return;
      try {
        // Solo encola (guion con IA, sin CPU): puede correr con navegadores abiertos. Así la organizadora ve
        // reels pendientes y le da el turno al render cuando los navegadores terminan.
        if (contentJobRunning) return;
        const db = readAgencyDB();
        const cfg = contentQueueSettings(db);
        if (!cfg.enabled) return;
        const todayLocal = localDay(new Date());
        const candidates = (db.clients || []).filter(c => {
          if (!c || c.archived || ['inactive', 'cancelled', 'paused', 'archived'].includes(String(c.status || '').toLowerCase())) return false;
          if (!canClientPublishOrAutomate(c).ready) return false;
          const mode = normalizeProductionMode(null, c.autoContentConfig);
          const wantsFactoryReels = c.autoContentConfig?.autoFactoryReels === true || mode === 'factory_full';
          if (!wantsFactoryReels) return false;
          return c.autoContentConfig?.lastFactoryReelDate !== todayLocal || (Number(c.autoContentConfig?.factoryReelCount) || 1) < FACTORY_REELS_PER_DAY;
        });
        // Primero la cuenta con menos reels de fábrica hoy
        const reelsToday = x => (x.autoContentConfig?.lastFactoryReelDate === todayLocal ? (Number(x.autoContentConfig?.factoryReelCount) || 1) : 0);
        candidates.sort((a, b) => reelsToday(a) - reelsToday(b));
        const busyUploads = new Set(contentQueue.pending().map(it => it.uploadId));
        for (const c of candidates) {
          const avatarClips = (c.uploads || [])
            .filter(u => u && u.type === 'video' && u.status !== 'trashed' && isAvatarMaterial(u) && !busyUploads.has(u.id) && !/silencio|silent/i.test(String(u.filename || u.notes || '')))
            .sort((a, b) => {
              const countDiff = (Number(a.factoryReelUseCount) || 0) - (Number(b.factoryReelUseCount) || 0);
              if (countDiff !== 0) return countDiff;
              return String(a.lastFactoryReelAt || '').localeCompare(String(b.lastFactoryReelAt || ''));
            });
          let clip = avatarClips[0];
          const topic = resolveReelTopic(c);
          if (!clip) {
            // Cuenta de marca (o sin clips de avatar): video vertical de stock RELACIONADO con el tema del reel
            const got = await fetchStockReelClip(c, { topic });
            if (!got?.buffer) { if (got?.error) console.warn('[FABRICA-ORGANICA]', c.businessName, got.error); continue; }
            const saved = saveRawClientUploadFile(c.id, got.filename, got.buffer);
            const upload = {
              id: `up_stk_${Date.now().toString(36)}`, filename: saved.filename, url: saved.url, type: 'video', status: 'pending',
              groupId: STOCK_REEL_GROUP.id, groupName: STOCK_REEL_GROUP.name, targetFormat: 'reel', processingMode: 'edit',
              autoCreateReel: false, stockId: got.stockId, provider: `stock-${got.source}`, sizeBytes: saved.sizeBytes,
              durationSec: got.durationSec, notes: `Stock relacionado con: ${topic}`, createdAt: new Date().toISOString()
            };
            updateAgencyDB((fresh) => {
              const t = (fresh.clients || []).find(x => x.id === c.id);
              if (!t) return;
              t.uploads = [...(t.uploads || []), upload];
              t.autoContentConfig = { ...(t.autoContentConfig || {}), stockReelIds: [got.stockId, ...(t.autoContentConfig?.stockReelIds || [])].slice(0, 500) };
            });
            clip = upload;
          }
          let idea = null;
          try {
            const copy = await generateCopyAndCtaWithAI({
              client: c,
              topic,
              format: 'reel',
              brief: clip.avatarPhrase || clip.notes || `Reel orgánico con avatar para ${c.businessName || c.igHandle}`
            });
            if (copy && (copy.hook || copy.title || copy.caption)) {
              idea = {
                hook: copy.hook || copy.title || '',
                reveal: copy.cta || '',
                caption: copy.caption || '',
                hashtags: Array.isArray(copy.hashtags) ? copy.hashtags.join(' ') : String(copy.hashtags || ''),
                cta: copy.cta || '',
                description: copy.hook || copy.title || `Reel orgánico ${c.businessName || ''}`
              };
            }
          } catch {}
          const queued = contentQueue.enqueue({
            clientId: c.id,
            uploadId: clip.id,
            kind: queueKindFor({ targetFormat: 'reel' }, cfg, c),
            force: true,
            idea,
            isFactoryAvatarReel: true
          });
          if (queued) {
            updateAgencyDB((fresh) => {
              const target = (fresh.clients || []).find(x => x.id === c.id);
              if (target) {
                const prevCfg = target.autoContentConfig || {};
                const factoryReelCount = prevCfg.lastFactoryReelDate === todayLocal ? (Number(prevCfg.factoryReelCount) || 1) + 1 : 1;
                target.autoContentConfig = { ...prevCfg, lastFactoryReelDate: todayLocal, factoryReelCount, updatedAt: new Date().toISOString() };
              }
            });
            const fromStock = clip.groupId === STOCK_REEL_GROUP.id;
            console.log(`🎬 [Fábrica Orgánica] ${c.businessName || c.igHandle}: reel ${fromStock ? 'con video de stock' : 'con avatar'} "${clip.filename || clip.id}" encolado.`);
            setImmediate(() => runContentQueueTick().catch(e => console.warn('[COLA]', e.message)));
            // Bucle continuo: mantiene la cola con FACTORY_QUEUE_DEPTH reels esperando (el render va de a uno)
            if (contentQueue.pending().length >= FACTORY_QUEUE_DEPTH) break;
          }
        }
      } catch (e) {
        console.warn('[FABRICA-ORGANICA]', e.message);
      }
    };
    setTimeout(() => runDailyFactoryReelsTick().catch(() => {}), 60_000).unref();
    setInterval(() => runDailyFactoryReelsTick().catch(() => {}), 3 * 60_000).unref();
  }

  // Botones "Parar producción" / "Arrancar producción" del panel (interruptor general content_production)
  app.get('/api/agency/admin/production/switch', (req, res) => {
    res.json({ success: true, on: productionOn(), running: Boolean(contentJobRunning), browsers: activeBrowsers.size, pending: contentQueue.pending().length });
  });
  app.post('/api/agency/admin/production/switch', (req, res) => {
    const on = req.body?.on === true || req.body?.action === 'start';
    updateAgencyDB((fresh) => {
      fresh.settings = fresh.settings || {};
      fresh.settings.systemControls = mergeSystemControlsPatch(fresh.settings.systemControls || {}, {
        content_production: { enabled: on, reason: on ? 'Arrancada desde el panel.' : 'Pausada desde el panel.' }
      });
    });
    productionCache = { at: Date.now(), on };
    console.log(on ? '▶️ [PRODUCCIÓN] Arrancada desde el panel: la cola vuelve a producir en bucle.' : '⏸️ [PRODUCCIÓN] Pausada desde el panel: no arranca nada nuevo (lo que está en curso termina).');
    try { postTeamMessage({ from: 'claude-boss', room: 'general', tag: 'control', engine: 'panel', text: on ? '▶️ Producción automática arrancada: la cola vuelve a trabajar en bucle.' : '⏸️ Producción automática pausada por el dueño.' }); } catch {}
    if (on) setImmediate(() => runContentQueueTick().catch(e => console.warn('[COLA]', e.message)));
    res.json({ success: true, on, running: Boolean(contentJobRunning), pending: contentQueue.pending().length });
  });

  // Consulta del cronograma diario ordenado de automatizaciones (sin choques de navegador)
  app.get('/api/agency/admin/automation-schedule', (req, res) => {
    res.json({
      success: true,
      timezone: AGENCY_TIMEZONE,
      schedule: getAutomationScheduleView(new Date(), AGENCY_TIMEZONE)
    });
  });

  // 11. Asistente IA local + Mentor del Director + Memoria Evolutiva (usa pool FreeLLMAPI)
  // Fuera del guard de schedulers para que las rutas se registren siempre al montar la app.
  const isLocalReq = (req) => {
    const addr = String(req.socket?.remoteAddress || req.ip || '');
    return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
  };

  app.post('/api/ai/chat', async (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const message = String(req.body?.message || '').trim();
    if (!message) return res.status(400).json({ success: false, error: 'Falta message' });
    const systemPrompt = String(req.body?.systemPrompt || '').trim();
    const profile = req.body?.profile === 'quality' ? 'quality' : 'fast';
    const pooled = await callFreeLlmApi({
      systemPrompt,
      userPrompt: message,
      profile,
      temperature: 0.8,
      maxTokens: 220,
      timeoutMs: 12_000
    });
    if (!pooled?.text) return res.json({ success: false, error: 'Pool IA no disponible' });
    return res.json({ success: true, reply: pooled.text, model: pooled.model });
  });

  app.post('/api/director/ai-critique', async (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const { hook = '', niche = 'general', videoType = '', beats = [], decisions = [], localScore = null, localThoughts = [] } = req.body || {};
    const sysPrompt = buildTrainedSystemPrompt('director_mentor', {
      niche,
      extraRules: `Evaluá el plan y ayudalo a mejorar. Respondé SIEMPRE en español rioplatense claro, corto y sin tecnicismos.\nDevolvé SOLO JSON válido:\n{"score":0-100,"verdict":"frase corta de evaluación","strengths":["..."],"improvements":["..."],"hookSuggestion":"apertura mejorada si hace falta o cadena vacía","decisionFeedback":[{"type":"scene|template|transition","option":"nombre exacto","good":true,"reason":"motivo corto"}]}`
    });
    const userPrompt = [
      `Rubro: ${String(niche).slice(0, 60)} | Formato: ${String(videoType || 'auto').slice(0, 40)}`,
      `Apertura (hook): "${String(hook).slice(0, 220)}"`,
      localScore != null ? `Nota local del Director: ${Number(localScore)}/100` : '',
      Array.isArray(localThoughts) && localThoughts.length ? `Lo que pensó el Director: ${localThoughts.slice(0, 4).join(' · ')}` : '',
      Array.isArray(beats) && beats.length ? `Bloques del reel:\n${beats.slice(0, 8).map((b, i) => `${i + 1}. [${b.role || ''}] ${b.text || ''}`).join('\n')}` : '',
      Array.isArray(decisions) && decisions.length ? `Decisiones a evaluar:\n${decisions.slice(0, 8).map(d => `- ${d.type} "${d.option}" (texto: "${d.text || ''}")`).join('\n')}` : ''
    ].filter(Boolean).join('\n');

    const decisionContent = Array.isArray(beats) && beats.length
      ? beats.slice(0, 10).map((b, i) => `${i + 1}. [${b.role || ''}] ${b.text || ''}`).join('\n')
      : String(hook || '').slice(0, 400);

    const [pooled, decisionQuality] = await Promise.all([
      callFreeLlmApi({
        systemPrompt: sysPrompt,
        userPrompt,
        profile: 'quality',
        json: true,
        temperature: 0.4,
        maxTokens: 900,
        timeoutMs: 35_000
      }),
      evaluateContentQuality(decisionContent, {
        contentType: String(videoType || 'reel').slice(0, 40),
        niche: String(niche).slice(0, 60),
        hook: String(hook).slice(0, 220)
      }).catch(() => null)
    ]);

    if (!pooled?.json && !decisionQuality) {
      return res.json({ success: false, error: 'El Mentor IA no respondió en este momento.' });
    }
    const c = pooled?.json || {};
    const critique = pooled?.json ? {
      score: Number.isFinite(Number(c.score))
        ? Math.max(0, Math.min(100, Math.round(decisionQuality ? (Number(c.score) * 0.6 + decisionQuality.score * 0.4) : Number(c.score))))
        : (decisionQuality?.score ?? null),
      verdict: String(c.verdict || '').slice(0, 220),
      strengths: Array.isArray(c.strengths) ? c.strengths.map(s => String(s).slice(0, 140)).slice(0, 3) : [],
      improvements: Array.isArray(c.improvements) && c.improvements.length
        ? c.improvements.map(s => String(s).slice(0, 160)).slice(0, 3)
        : (decisionQuality?.weakestAreas || []),
      hookSuggestion: String(c.hookSuggestion || '').slice(0, 180),
      decisionFeedback: Array.isArray(c.decisionFeedback) ? c.decisionFeedback.slice(0, 6) : [],
      ...(decisionQuality ? { decisionQuality } : {})
    } : {
      score: decisionQuality.score,
      verdict: decisionQuality.verdict === 'viral_ready'
        ? 'Listo con nivel viral según el control de calidad automático.'
        : decisionQuality.verdict === 'approved'
          ? 'Aprueba la vara mínima de publicación.'
          : 'Todavía no llega a la vara mínima: conviene reforzar los puntos débiles.',
      strengths: [],
      improvements: decisionQuality.weakestAreas,
      hookSuggestion: '',
      decisionFeedback: [],
      decisionQuality
    };
    recordEvolutionEvent('director', {
      niche: String(niche).slice(0, 60),
      score: critique.score,
      verdict: critique.verdict,
      improvement: critique.improvements[0] || ''
    });
    return res.json({
      success: true,
      critique,
      model: pooled?.model || decisionQuality?.engine
    });
  });

  app.get('/api/evolution/summary', (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    return res.json({ success: true, ...getEvolutionState() });
  });

  app.post('/api/evolution/summary/refresh', async (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const summary = await buildDailyExecutiveSummary({ db: readAgencyDB() });
    return res.json({ success: true, summary });
  });

  app.post('/api/agency/admin/stock/curate', async (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    try {
      const input = req.body && typeof req.body === 'object' ? req.body : {};
      const out = await curateStockMedia({
        query: input.query,
        phrase: input.phrase,
        niche: input.niche,
        clientId: input.clientId,
        kind: input.kind || 'video',
        need: input.need || 3,
        excludeIds: input.excludeIds || [],
        provider: input.provider || 'all',
        planQuery: Boolean(input.planQuery),
        searchFn: (opts) => searchStock({ ...opts, key: pixabayKey(), pexels: pexelsKey() })
      });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(502).json({ success: false, error: err.message });
    }
  });

  // Estudio gratuito de generación de imágenes diarias (Cloudflare Workers AI · FLUX / Phoenix)
  app.get('/api/agency/admin/image-studio/status', (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    return res.json({ success: true, ...getCloudflareImageStatus() });
  });

  app.get('/api/agency/admin/image-studio/gallery', (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const items = listCloudflareGallery({
      limit: Number(req.query?.limit) || 40,
      clientId: String(req.query?.clientId || '').trim(),
      niche: String(req.query?.niche || '').trim()
    });
    return res.json({ success: true, items, total: items.length });
  });

  app.post('/api/agency/admin/image-studio/generate', async (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const out = await generateCloudflareImage({
      prompt: body.prompt,
      niche: body.niche || 'general',
      format: body.format || 'carousel',
      model: body.model || 'auto',
      style: body.style || '',
      clientId: body.clientId || '',
      purpose: body.purpose || 'contenido'
    });
    if (!out.ok) {
      return res.status(out.status || 502).json({ success: false, error: out.error, ...(out.quota ? { quota: out.quota } : {}) });
    }
    return res.json({ success: true, item: out.item, quota: out.quota });
  });

  app.get('/api/agency/admin/image-studio/plan-daily', (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const db = readAgencyDB();
    const plan = planDailyCloudflareBatch(db.clients || []);
    return res.json({ success: true, ...plan });
  });

  app.post('/api/agency/admin/image-studio/fill-daily', async (req, res) => {
    if (!isLocalReq(req)) return res.status(403).json({ success: false, error: 'Solo disponible en local' });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const db = readAgencyDB();
    if (body.clientId) {
      const client = (db.clients || []).find(c => String(c.id) === String(body.clientId));
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const pack = await generateClientImagePack({
        client,
        count: Math.max(1, Math.min(12, Number(body.count) || 4)),
        format: body.format || 'carousel',
        purpose: body.purpose || 'banco-marca'
      });
      return res.json({ success: pack.ok, ...pack });
    }
    const plan = planDailyCloudflareBatch(db.clients || [], {
      maxPerClientPerRun: Math.max(1, Math.min(8, Number(body.maxPerClient) || 4)),
      reserveImages: Math.max(0, Number(body.reserveImages ?? 25))
    });
    const results = [];
    for (const alloc of plan.allocations) {
      const client = (db.clients || []).find(c => String(c.id) === String(alloc.clientId));
      if (!client) continue;
      const pack = await generateClientImagePack({
        client,
        count: alloc.imagesToGenerate,
        format: 'carousel',
        purpose: alloc.purpose
      });
      results.push({ clientId: alloc.clientId, name: alloc.name, created: pack.created.length, errors: pack.errors });
    }
    return res.json({ success: true, results, quota: getCloudflareImageStatus() });
  });

  // Puente Wi-Fi de red local privada para compartir FreeLLMAPI (127.0.0.1:31415) con la otra PC de casa.
  // Solo acepta IPs de loopback o red privada (RFC1918) y exige la misma Authorization que FreeLLMAPI.
  const isPrivateLanReq = (req) => {
    const raw = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
    if (raw === '127.0.0.1' || raw === '::1') return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(raw)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(raw)) return true;
    const m172 = raw.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
    if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
    return false;
  };
  const FREELLMAPI_LOCAL_ROOT = String(process.env.FREELLMAPI_LOCAL_ROOT || 'http://127.0.0.1:31415').replace(/\/+$/, '');
  const forwardToFreeLlmPool = async (req, res, targetPath, { method = 'GET', timeoutMs = 60_000 } = {}) => {
    if (!isPrivateLanReq(req)) return res.status(403).json({ error: { message: 'Solo disponible en red local privada' } });
    const headers = {};
    if (req.headers.authorization) headers.Authorization = String(req.headers.authorization);
    let body;
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(req.body && typeof req.body === 'object' ? req.body : {});
    }
    try {
      const upstream = await fetch(`${FREELLMAPI_LOCAL_ROOT}${targetPath}`, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs)
      });
      const text = await upstream.text();
      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
      return res.send(text);
    } catch {
      return res.status(503).json({ error: { message: 'Pool local no disponible' } });
    }
  };
  app.get('/api/llm-pool/v1/models', (req, res) => forwardToFreeLlmPool(req, res, '/v1/models', { method: 'GET', timeoutMs: 10_000 }));
  app.post('/api/llm-pool/v1/chat/completions', (req, res) => forwardToFreeLlmPool(req, res, '/v1/chat/completions', { method: 'POST', timeoutMs: 60_000 }));

  const autoCarouselBusy = new Set();
  const pickNextFreeCarouselDateIso = (existingPosts = [], usedDayKeys = new Set(), now = new Date()) => {
    const busyDays = new Set(usedDayKeys);
    for (const p of existingPosts) {
      if (!p || p.status === 'archived' || p.status === 'discarded') continue;
      if (p.type !== 'carousel') continue;
      if (!p.scheduledAt) continue;
      const d = new Date(p.scheduledAt);
      if (Number.isFinite(d.getTime())) busyDays.add(d.toISOString().slice(0, 10));
    }
    const cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 22, 0, 0, 0));
    for (let i = 0; i < 365; i++) {
      const dayKey = cursor.toISOString().slice(0, 10);
      if (!busyDays.has(dayKey)) {
        usedDayKeys.add(dayKey);
        return cursor.toISOString();
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return cursor.toISOString();
  };

  const insertNewCarouselsAtomic = (clientId, created) => {
    if (!Array.isArray(created) || !created.length) return [];
    const fresh = readAgencyDB();
    const target = (fresh.clients || []).find(x => x.id === clientId);
    if (!target) return [];
    target.posts = Array.isArray(target.posts) ? target.posts : [];
    const existingGids = new Set(target.posts.filter(p => p && p.status !== 'archived' && p.groupId).map(p => String(p.groupId)));
    const batchGids = new Set();
    const toAdd = [];
    for (const p of created) {
      if (!p) continue;
      const gid = p.groupId ? String(p.groupId) : '';
      if (gid && (existingGids.has(gid) || batchGids.has(gid))) continue;
      if (gid) batchGids.add(gid);
      toAdd.push(p);
    }
    if (!toAdd.length) return [];
    const usedDayKeys = new Set();
    for (const p of toAdd) {
      if (!p.scheduledAt) {
        p.scheduledAt = pickNextFreeCarouselDateIso(target.posts, usedDayKeys);
      } else {
        const d = new Date(p.scheduledAt);
        if (Number.isFinite(d.getTime())) usedDayKeys.add(d.toISOString().slice(0, 10));
      }
      if (!p.status || p.status === 'pending_approval') {
        p.status = 'scheduled';
      }
      if (p.status === 'scheduled') {
        if (p.autoPublish === undefined) p.autoPublish = true;
        if (!p.approvedAt) p.approvedAt = new Date().toISOString();
      }
    }
    target.posts.unshift(...toAdd);
    saveAgencyDB(fresh);
    return toAdd;
  };

  // ── IA Organizadora Estratégica de Calendario ────────────────────────────
  app.post('/api/agency/admin/clients/:id/calendar/optimize', (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const dryRun = req.query.dryRun === '1' || req.body?.dryRun === true;
      const report = optimizeClientCalendar(client, { apply: !dryRun });
      if (!dryRun && report.totalMoved > 0) saveAgencyDB(db);
      return res.json({ success: true, dryRun, ...report });
    } catch (err) {
      return res.status(500).json({ success: false, error: err?.message || 'No se pudo optimizar el calendario.' });
    }
  });

  // Sincroniza el modo automático de dibujos animados en Google Flow (.agent/cartoon.json) sin pisar datos previos
  const cartoonStoreSync = createCartoonStore(path.join(DATA_DIR, 'cartoon.json'));
  function syncCartoonConfigForClient(clientId, autoCartoonFlow) {
    try {
      cartoonStoreSync.update(d => {
        const entry = cartoonClientEntry(d, clientId);
        if (autoCartoonFlow) {
          entry.enabled = true;
          entry.modo = 'auto';
        } else {
          entry.modo = 'manual';
        }
      });
    } catch (e) {
      console.warn('[CARTOON-SYNC]', clientId, e.message);
    }
  }

  // Selector de los 3 modos de producción por el propio cliente
  app.put('/api/agency/client/content-production-mode', (req, res) => {
    const token = getClientTokenFromReq(req);
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.token === token);
    if (!client) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const mode = String(req.body?.mode || '').trim();
    if (!CONTENT_PRODUCTION_MODES[mode]) {
      return res.status(400).json({ success: false, error: 'Modo inválido. Elegí client_as_is, client_to_factory o factory_full.' });
    }
    client.autoContentConfig = applyProductionMode(client.autoContentConfig, mode);
    saveAgencyDB(db);
    syncCartoonConfigForClient(client.id, client.autoContentConfig.autoCartoonFlow === true);
    return res.json({
      success: true,
      productionMode: client.autoContentConfig.productionMode,
      autoContentConfig: client.autoContentConfig
    });
  });

  // Interruptores por cliente: 3 modos de producción + Reels/Carruseles/Historias/Avatar/IA/Cloudflare/Flow
  app.put('/api/agency/admin/clients/:id/auto-content-config', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const out = updateAgencyDB((db) => {
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return null;
      const prev = client.autoContentConfig && typeof client.autoContentConfig === 'object' ? client.autoContentConfig : {};
      const base = body.productionMode && CONTENT_PRODUCTION_MODES[String(body.productionMode).trim()]
        ? applyProductionMode(prev, String(body.productionMode).trim())
        : { ...prev };
      const next = {
        ...base,
        useClientReelsFolder: body.useClientReelsFolder !== undefined ? Boolean(body.useClientReelsFolder) : (base.useClientReelsFolder !== false),
        autoCarouselsFromFeed: body.autoCarouselsFromFeed !== undefined ? Boolean(body.autoCarouselsFromFeed) : Boolean(base.autoCarouselsFromFeed),
        autoDailyStories: body.autoDailyStories !== undefined ? Boolean(body.autoDailyStories) : Boolean(base.autoDailyStories),
        autoAvatarDaily: body.autoAvatarDaily !== undefined ? Boolean(body.autoAvatarDaily) : Boolean(base.autoAvatarDaily),
        autoChatgptCarousels: body.autoChatgptCarousels !== undefined ? Boolean(body.autoChatgptCarousels) : Boolean(base.autoChatgptCarousels),
        autoFactoryReels: body.autoFactoryReels !== undefined ? Boolean(body.autoFactoryReels) : Boolean(base.autoFactoryReels),
        autoCloudflareImages: body.autoCloudflareImages !== undefined ? Boolean(body.autoCloudflareImages) : Boolean(base.autoCloudflareImages),
        autoCartoonFlow: body.autoCartoonFlow !== undefined ? Boolean(body.autoCartoonFlow) : Boolean(base.autoCartoonFlow),
        updatedAt: new Date().toISOString()
      };
      next.productionMode = normalizeProductionMode(body.productionMode, next);
      client.autoContentConfig = next;
      return { clientId: client.id, next };
    });
    if (!out) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (body.productionMode !== undefined || body.autoCartoonFlow !== undefined) {
      syncCartoonConfigForClient(out.clientId, Boolean(out.next.autoCartoonFlow));
    }
    return res.json({ success: true, productionMode: out.next.productionMode, autoContentConfig: out.next });
  });

  function getAiProviderBlockInfo(cfg = {}, provider = 'chatgpt', igAccount = '', today = localDay(new Date()), now = new Date()) {
    const nowMs = now.getTime();
    const safeCfg = cfg && typeof cfg === 'object' ? cfg : {};
    const untilField = `${provider}BlockedUntil`;
    const resetTextField = `${provider}BlockedResetText`;
    const reasonField = `${provider}BlockedReason`;
    const msgField = `${provider}BlockedMessage`;

    let bestUntilMs = 0;
    let bestResetText = '';
    let bestReason = '';
    let bestMessage = '';

    const rawUntil = String(safeCfg[untilField] || '').trim();
    const dbUntilMs = rawUntil ? Date.parse(rawUntil) : NaN;
    if (Number.isFinite(dbUntilMs) && dbUntilMs > nowMs) {
      bestUntilMs = dbUntilMs;
      bestResetText = String(safeCfg[resetTextField] || '').trim() || formatChatgptResetLabel(new Date(dbUntilMs), now);
      bestReason = String(safeCfg[reasonField] || 'limit');
      bestMessage = String(safeCfg[msgField] || '');
    }

    if (provider === 'chatgpt' && igAccount) {
      const fileCd = getChatgptCooldown(igAccount, now);
      if (fileCd) {
        const fMs = Date.parse(fileCd.resetAt);
        if (Number.isFinite(fMs) && fMs > nowMs && fMs >= bestUntilMs) {
          bestUntilMs = fMs;
          bestResetText = fileCd.resetText || formatChatgptResetLabel(new Date(fMs), now);
          bestReason = 'limit';
          bestMessage = fileCd.message || bestMessage;
        }
      }
    }

    if (bestUntilMs > nowMs) {
      return {
        blocked: true,
        until: new Date(bestUntilMs).toISOString(),
        resetText: bestResetText || formatChatgptResetLabel(new Date(bestUntilMs), now),
        reason: bestReason || 'limit',
        message: bestMessage
      };
    }

    // Compatibilidad con bloqueo legacy por fecha local (solo si no hubo una hora explícita ya vencida)
    const hasExpiredUntil = Boolean(rawUntil && Number.isFinite(dbUntilMs) && dbUntilMs <= nowMs);
    const blockedDate = safeCfg.dailyAiCarouselCounts?.date === today
      ? safeCfg.dailyAiCarouselCounts?.[`${provider}BlockedDate`]
      : '';
    if (!hasExpiredUntil && blockedDate === today) {
      const fallbackUntil = nextLocalMidnight(now);
      return {
        blocked: true,
        until: fallbackUntil.toISOString(),
        resetText: formatChatgptResetLabel(fallbackUntil, now),
        reason: String(safeCfg[reasonField] || 'daily_block'),
        message: String(safeCfg[msgField] || '')
      };
    }

    return { blocked: false, until: '', resetText: '', reason: '', message: '' };
  }

  function markAiProviderBlocked(clientId, provider, { igAccount = '', code = 3, limitEvent = null, now = new Date() } = {}) {
    const today = localDay(now);
    let savedUntil = '';
    let savedResetText = '';
    let savedMessage = '';
    if (code === 3) {
      const parsedMs = Date.parse(limitEvent?.resetAt || '');
      const untilDate = Number.isFinite(parsedMs) && parsedMs > now.getTime() ? new Date(parsedMs) : nextLocalMidnight(now);
      savedUntil = untilDate.toISOString();
      savedResetText = formatChatgptResetLabel(untilDate, now);
      savedMessage = String(limitEvent?.message || '').trim() || `Límite diario de imágenes alcanzado en ${provider === 'meta' ? 'Meta AI' : 'ChatGPT'}.`;
      if (provider === 'chatgpt' && igAccount) {
        recordChatgptCooldown(igAccount, { message: savedMessage, resetAt: savedUntil, resetText: savedResetText }, now);
      }
    }
    try {
      const dBlk = readAgencyDB();
      const cBlk = (dBlk.clients || []).find(x => x.id === clientId);
      if (cBlk) {
        const prev = cBlk.autoContentConfig?.dailyAiCarouselCounts?.date === today
          ? cBlk.autoContentConfig.dailyAiCarouselCounts
          : { date: today, chatgpt: 0, meta: 0, chatgptBlockedDate: '', metaBlockedDate: '' };
        const patch = {
          ...(cBlk.autoContentConfig || {}),
          dailyAiCarouselCounts: { ...prev, [`${provider}BlockedDate`]: today }
        };
        if (code === 3) {
          patch[`${provider}BlockedUntil`] = savedUntil;
          patch[`${provider}BlockedResetText`] = savedResetText;
          patch[`${provider}BlockedReason`] = 'limit';
          patch[`${provider}BlockedMessage`] = savedMessage;
        } else if (code === 2) {
          const curUntilMs = Date.parse(patch[`${provider}BlockedUntil`] || '');
          if (!Number.isFinite(curUntilMs) || curUntilMs <= now.getTime()) {
            patch[`${provider}BlockedReason`] = 'needs_login';
          }
        }
        cBlk.autoContentConfig = patch;
        saveAgencyDB(dBlk);
      }
    } catch {}
    return { until: savedUntil, resetText: savedResetText, message: savedMessage };
  }

  async function launchChatgptCarouselForClient(clientId, {
    sheets = 1,
    slideCount,
    provider = 'auto',
    archetype = '',
    modelId = '',
    _plan = null,
    _fallbackTried = false,
    _holdLock = false
  } = {}) {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === clientId);
    if (!client) { if (_holdLock) activeBrowsers.delete(clientId); return { ok: false, status: 404, error: 'Cliente no encontrado' }; }
    const igAccount = String(client.igHandle || '').replace(/^@/, '').trim();
    if (!igAccount) {
      if (_holdLock) activeBrowsers.delete(client.id);
      return { ok: false, status: 409, error: 'El cliente necesita un @usuario de Instagram para abrir su perfil de Chrome propio.' };
    }
    if (!_holdLock && activeBrowsers.has(client.id)) {
      return { ok: false, status: 409, error: 'El perfil de Chrome de este cliente está ocupado con otro bot. Probá en unos minutos.' };
    }

    const normProvider = String(provider || '').trim().toLowerCase();
    const reqProvider = ['chatgpt', 'meta', 'auto'].includes(normProvider) ? normProvider : 'auto';
    let activeProvider = reqProvider === 'meta' ? 'meta' : 'chatgpt';

    const nowCheck = new Date();
    const todayCheck = localDay(nowCheck);
    const chatgptBlock = getAiProviderBlockInfo(client.autoContentConfig, 'chatgpt', igAccount, todayCheck, nowCheck);
    const metaBlock = getAiProviderBlockInfo(client.autoContentConfig, 'meta', igAccount, todayCheck, nowCheck);
    if (reqProvider === 'auto' && activeProvider === 'chatgpt' && chatgptBlock.blocked) {
      if (!metaBlock.blocked) {
        activeProvider = 'meta';
      } else {
        if (_holdLock) activeBrowsers.delete(client.id);
        return {
          ok: false,
          status: 429,
          blockedUntil: chatgptBlock.until,
          resetText: chatgptBlock.resetText,
          error: `ChatGPT en pausa por límite hasta ${chatgptBlock.resetText} y Meta AI tampoco está disponible ahora.`
        };
      }
    } else if (activeProvider === 'chatgpt' && chatgptBlock.blocked && chatgptBlock.reason === 'limit') {
      if (_holdLock) activeBrowsers.delete(client.id);
      return {
        ok: false,
        status: 429,
        blockedUntil: chatgptBlock.until,
        resetText: chatgptBlock.resetText,
        error: `ChatGPT alcanzó su límite de imágenes. En pausa hasta ${chatgptBlock.resetText}: no se enviarán más solicitudes hasta esa hora.`
      };
    } else if (activeProvider === 'meta' && metaBlock.blocked && metaBlock.reason === 'limit') {
      if (_holdLock) activeBrowsers.delete(client.id);
      return {
        ok: false,
        status: 429,
        blockedUntil: metaBlock.until,
        resetText: metaBlock.resetText,
        error: `Meta AI alcanzó su límite de imágenes. En pausa hasta ${metaBlock.resetText}: no se enviarán más solicitudes hasta esa hora.`
      };
    }

    const providerLabel = activeProvider === 'meta' ? 'Meta AI' : 'ChatGPT';
    const providerSite = activeProvider === 'meta' ? 'meta.ai' : 'chatgpt.com';
    const botScript = activeProvider === 'meta' ? 'meta-ai-carousel-bot.mjs' : 'chatgpt-carousel-bot.mjs';
    const sheetCount = Math.max(1, Math.min(2, Number(sheets) || (Number(slideCount) >= 7 ? 2 : 1)));

    // Reservar perfil Chrome antes de consultar al Agente IA de prompts
    activeBrowsers.set(client.id, { status: `${activeProvider}_carousel`, startedAt: new Date().toISOString() });
    const history = extractClientCarouselHistory(client);
    const recentAiArchetypes = history.recentArchetypes;
    const recentMetaModels = history.recentMetaModels;
    const selectedMetaModel = activeProvider === 'meta'
      ? pickMetaCarouselModel({
          niche: client.niche || 'general',
          archetype: String(archetype || '').trim(),
          preferred: String(modelId || '').trim(),
          exclude: recentMetaModels
        })
      : null;

    let plan = _plan;
    if (!plan) {
      try {
        let problems = await researchNicheProblems({ niche: client.niche || 'general', client }).catch(() => []);
        const allUsed = Array.isArray(problems) && problems.length > 0 &&
          problems.every(p => isTooSimilarText(p?.problem || p, history.avoidTopics, { threshold: 0.55 }));
        if (allUsed) {
          problems = await researchNicheProblems({ niche: client.niche || 'general', client, forceRefresh: true }).catch(() => problems);
        }
        plan = await buildChatgptCarouselPlan({
          client,
          provider: activeProvider,
          problems,
          sheets: sheetCount,
          archetype: String(archetype || '').trim(),
          modelId: selectedMetaModel?.id || '',
          modelName: selectedMetaModel?.name || '',
          modelVisual: selectedMetaModel ? {
            id: selectedMetaModel.id,
            name: selectedMetaModel.name,
            opening: selectedMetaModel.opening,
            palette: selectedMetaModel.palette,
            typography: selectedMetaModel.typography,
            layout: selectedMetaModel.composition
          } : null,
          excludeModels: recentMetaModels,
          avoidTopics: history.avoidTopics,
          avoidPhrases: history.avoidPhrases,
          avoidStyles: history.avoidStyles,
          avoidAngles: history.avoidAngles,
          avoidOpenings: history.avoidOpenings,
          avoidArchetypes: recentAiArchetypes
        });
      } catch (err) {
        activeBrowsers.delete(client.id);
        return { ok: false, status: 500, error: `No se pudo diseñar el carrusel: ${err.message}` };
      }
    }

    let jobSheets = plan.sheets;
    let activeModelId = '';
    let activeModelName = '';
    if (activeProvider === 'meta') {
      const metaBuilt = buildMetaCarouselSheets({
        sheets: plan.sheets,
        slides: plan.slides,
        businessName: client.businessName || igAccount,
        handle: `@${igAccount}`,
        niche: client.niche || 'general',
        archetype: plan.archetype || archetype,
        model: selectedMetaModel || undefined,
        modelId: String(modelId || selectedMetaModel?.id || '').trim(),
        excludeModels: recentMetaModels
      });
      jobSheets = metaBuilt.sheets;
      activeModelId = metaBuilt.model.id;
      activeModelName = plan.visualStyle?.name || metaBuilt.model.name;
    } else {
      activeModelId = plan.visualStyle?.id || '';
      activeModelName = plan.visualStyle?.name || '';
    }

    const outDir = path.join(DATA_DIR, 'chatgpt-carousel-tmp', client.id, `${activeProvider}-${Date.now().toString(36)}`);
    fs.mkdirSync(outDir, { recursive: true });
    const jobFile = path.join(outDir, 'job.json');
    try {
      fs.writeFileSync(jobFile, JSON.stringify({
        outDir,
        clientName: client.businessName || igAccount,
        handle: `@${igAccount}`,
        niche: client.niche || 'general',
        topic: plan.topic,
        problem: plan.problem,
        archetype: plan.archetype,
        modelId: activeModelId,
        modelName: activeModelName,
        excludeModels: recentMetaModels,
        sheets: jobSheets,
        slides: plan.slides
      }));
    } catch (err) {
      activeBrowsers.delete(client.id);
      return { ok: false, status: 500, error: `No se pudo preparar el trabajo de ${providerLabel}: ${err.message}` };
    }

    const runId = `${activeProvider}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const setStatus = (patch) => {
      try {
        const d = readAgencyDB();
        const target = (d.clients || []).find(x => x.id === clientId);
        if (!target) return;
        const curRun = target.chatgptCarouselStatus?.runId;
        if (curRun && curRun !== runId && patch.state !== 'running') return;
        target.chatgptCarouselStatus = { ...(target.chatgptCarouselStatus || {}), runId, provider: activeProvider, ...patch, updatedAt: new Date().toISOString() };
        saveAgencyDB(d);
      } catch {}
    };

    const key = `${client.id}:chatgpt_carousel`;
    const totalSlides = plan.slides?.length || (sheetCount * 4);
    const modelSuffix = activeModelName ? ` · modelo "${activeModelName}"` : '';
    activeProcesses.set(key, {
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`🎨 Bot ${providerLabel} Carrusel 2×2 para ${client.businessName || igAccount} (perfil KS-${igAccount}): "${plan.topic}"${modelSuffix} (${jobSheets?.length || sheetCount} hoja/s → ${totalSlides} placas)...`]
    });
    setStatus({ state: 'running', topic: plan.topic, modelId: activeModelId || undefined, modelName: activeModelName || undefined, message: `Generando ${totalSlides} placas editoriales en ${providerSite}${modelSuffix} (${plan.topic})…` });

    // Contar el intento ANTES de lanzar el bot: si ChatGPT genera la imagen pero falla la descarga,
    // no debe volver a reintentar en bucle infinito ni superar las 5 imágenes diarias.
    try {
      const dAttempt = readAgencyDB();
      const cAttempt = (dAttempt.clients || []).find(x => x.id === clientId);
      if (cAttempt) {
        const todayAttempt = localDay(new Date());
        const prevAttempt = cAttempt.autoContentConfig?.dailyAiCarouselCounts?.date === todayAttempt
          ? cAttempt.autoContentConfig.dailyAiCarouselCounts
          : { date: todayAttempt, chatgpt: 0, meta: 0, chatgptBlockedDate: '', metaBlockedDate: '' };
        cAttempt.autoContentConfig = {
          ...(cAttempt.autoContentConfig || {}),
          dailyAiCarouselCounts: {
            ...prevAttempt,
            [activeProvider]: (Number(prevAttempt[activeProvider]) || 0) + 1
          }
        };
        saveAgencyDB(dAttempt);
      }
    } catch {}

    const args = [path.join(__dirname, botScript), `--job=${jobFile}`, `--account=${igAccount}`];
    const child = spawn('node', args, { cwd: __dirname, env: process.env });
    const proc = activeProcesses.get(key);
    if (proc) proc.pid = child.pid;

    let closedOnce = false;
    const savedImages = [];
    let limitMsg = '';
    let limitEvent = null;
    let buf = '';
    const onLine = (line) => {
      const img = parseChatgptBotStdout(line);
      if (img) {
        savedImages.push(img);
        appendLog(key, `⬇️ Placa ${img.slide} recortada (${Math.round((img.sizeBytes || 0) / 1024)} KB)`);
        return;
      }
      const limEvt = parseChatgptLimitEvent(line);
      if (limEvt) {
        limitEvent = limEvt;
        limitMsg = limEvt.message;
        appendLog(key, `🛑 ${limEvt.message}${limEvt.resetText ? ` (en pausa hasta ${limEvt.resetText})` : ''}`);
        return;
      }
      appendLog(key, line);
    };
    child.on('error', err => {
      if (closedOnce) return;
      closedOnce = true;
      activeBrowsers.delete(client.id);
      const p = activeProcesses.get(key);
      if (p) p.status = 'error';
      appendLog(key, `ERR spawn: ${err.message}`);
      setStatus({ state: 'error', topic: plan.topic, message: `No se pudo iniciar el bot de ${providerLabel}: ${err.message}` });
      try { fs.rmSync(outDir, { recursive: true, force: true }); } catch {}
    });
    child.stdout.on('data', d => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      lines.map(l => l.trim()).filter(Boolean).forEach(onLine);
    });
    child.stderr.on('data', d => appendLog(key, `ERR: ${d.toString().trim()}`));
    child.on('close', async (code) => {
      if (closedOnce) return;
      closedOnce = true;
      if (buf.trim()) { onLine(buf.trim()); buf = ''; }
      const p = activeProcesses.get(key);
      if (p) p.status = code === 0 ? 'completed' : 'error';
      const hitLimit = code === 3 || Boolean(limitEvent);
      const dbFreshChk = readAgencyDB();
      const cFreshChk = (dbFreshChk.clients || []).find(x => x.id === clientId);
      const metaNowBlocked = getAiProviderBlockInfo(cFreshChk?.autoContentConfig, 'meta', igAccount, localDay(new Date()), new Date()).blocked;
      const willFallbackToMeta = reqProvider !== 'meta' && activeProvider === 'chatgpt' && !_fallbackTried && savedImages.length < 2 && (code === 2 || hitLimit) && !metaNowBlocked;
      if (!willFallbackToMeta) {
        activeBrowsers.delete(client.id);
      }
      try {
        // Fallback automático reteniendo el lock: nadie puede tomar el perfil Chrome en el medio
        if (willFallbackToMeta) {
          const blk = markAiProviderBlocked(clientId, activeProvider, {
            igAccount,
            code: hitLimit ? 3 : 2,
            limitEvent
          });
          const reasonLabel = code === 2
            ? 'falta sesión'
            : `límite diario${blk.resetText ? ` hasta ${blk.resetText}` : ''}`;
          if (hitLimit && cFreshChk) {
            addAdminNotification(dbFreshChk, {
              clientId: cFreshChk.id,
              clientName: cFreshChk.businessName || igAccount,
              type: 'chatgpt_carousel',
              message: `🛑 ${cFreshChk.businessName || igAccount}: ${providerLabel} alcanzó el límite de imágenes. Queda en pausa hasta ${blk.resetText || 'mañana'} (pasando automáticamente a Meta AI).`
            });
            saveAgencyDB(dbFreshChk);
          }
          setStatus({ state: 'running', topic: plan.topic, message: `ChatGPT no disponible (${reasonLabel}). Generando prompt fresco con Meta AI…` });
          const fbRes = await launchChatgptCarouselForClient(clientId, {
            sheets: sheetCount,
            provider: 'meta',
            archetype: '',
            modelId: String(modelId || '').trim(),
            _plan: null,
            _fallbackTried: true,
            _holdLock: true
          }).catch(err => ({ ok: false, error: err.message }));
          if (!fbRes?.ok) {
            activeBrowsers.delete(client.id);
            setStatus({ state: 'error', topic: plan.topic, message: `ChatGPT no disponible (${reasonLabel}) y falló el paso a Meta AI: ${fbRes?.error || 'error desconocido'}` });
          }
          return;
        }
        if (code === 2) {
          markAiProviderBlocked(clientId, activeProvider, { igAccount, code: 2 });
          setStatus({ state: 'needs_login', topic: plan.topic, message: `Iniciá sesión en ${providerSite} en el perfil Chrome "KS-${igAccount}" y volvé a intentar.` });
          const d = readAgencyDB();
          const c3 = (d.clients || []).find(x => x.id === clientId);
          if (c3) {
            addAdminNotification(d, {
              clientId: c3.id,
              clientName: c3.businessName || igAccount,
              type: 'chatgpt_carousel',
              message: `🔐 ${c3.businessName || igAccount}: iniciá sesión en ${providerSite} en su perfil Chrome "KS-${igAccount}" para generar carruseles.`
            });
            saveAgencyDB(d);
          }
          return;
        }
        if (savedImages.length >= 2) {
          const prefix = activeProvider === 'meta' ? 'meta' : 'cgpt';
          const groupId = `${prefix}_${Date.now().toString(36)}`;
          const rawTopic = String(plan.topic || 'Carrusel').replace(/\s+/g, ' ').trim();
          const safeTopic = rawTopic.length <= 72 ? rawTopic : rawTopic.slice(0, 72).replace(/\s+\S*$/, '').trim();
          const groupName = `${providerLabel} · ${safeTopic || rawTopic.slice(0, 72)}`;
          const ordered = [...savedImages].sort((a, b) => a.slide - b.slide);
          for (const img of ordered) {
            try {
              const buffer = fs.readFileSync(img.file);
              const fresh = readAgencyDB();
              const fc = (fresh.clients || []).find(x => x.id === clientId);
              if (!fc) break;
              const pad = String(img.slide).padStart(2, '0');
              const fname = `${prefix}-${groupId}-${pad}.png`;
              let finalUrl = '';
              const dataUri = `data:image/png;base64,${buffer.toString('base64')}`;
              for (let attempt = 0; attempt < 2 && !finalUrl; attempt++) {
                try {
                  const cld = await uploadBase64ToCloudinary(dataUri, fname);
                  if (cld?.url) finalUrl = cld.url;
                } catch {}
              }
              const savedFile = saveRawClientUploadFile(fc.id, fname, buffer);
              if (!finalUrl) finalUrl = savedFile.url;
              const reg = registerAdminClientUpload({
                db: fresh,
                client: fc,
                finalUrl,
                filename: savedFile.filename,
                isVideo: false,
                notes: `[${pad}/${String(ordered.length).padStart(2, '0')}] ${img.headline || plan.topic}`.slice(0, 260),
                processingMode: 'ready',
                targetFormat: 'feed',
                groupId,
                groupName,
                sizeBytes: savedFile.sizeBytes,
                provider: `${activeProvider}-grid-2x2`,
                photoEnhancement: { enhanced: true, filter: 'hd_clarity', processedAt: new Date().toISOString() },
                autoCreateReel: false
              });
              const createdUp = reg?.upload;
              if (createdUp) createdUp.slideOrder = img.slide;
              saveAgencyDB(fresh);
            } catch (copyErr) {
              appendLog(key, `⚠️ No se pudo guardar placa ${img.slide}: ${copyErr.message}`);
            }
          }
          updateAgencyDB((dDone) => {
            const cDone = (dDone.clients || []).find(x => x.id === clientId);
            if (!cDone) return;
            const today = localDay(new Date());
            const prev = cDone.autoContentConfig?.dailyAiCarouselCounts?.date === today
              ? cDone.autoContentConfig.dailyAiCarouselCounts
              : { date: today, chatgpt: 0, meta: 0, chatgptBlockedDate: '', metaBlockedDate: '' };
            // Ya se sumó 1 intento al iniciar el proceso; solo aseguramos que el contador sea al menos 1.
            const nextCounts = {
              ...prev,
              [activeProvider]: Math.max(1, Number(prev[activeProvider]) || 0)
            };
            const prevArch = Array.isArray(cDone.autoContentConfig?.recentAiArchetypes) ? cDone.autoContentConfig.recentAiArchetypes : [];
            const nextArch = plan.archetype
              ? [plan.archetype, ...prevArch.filter(x => x !== plan.archetype)].slice(0, 3)
              : prevArch;
            const prevModels = Array.isArray(cDone.autoContentConfig?.recentMetaCarouselModels) ? cDone.autoContentConfig.recentMetaCarouselModels : [];
            const nextModels = activeProvider === 'meta' && activeModelId
              ? [activeModelId, ...prevModels.filter(x => x !== activeModelId)].slice(0, 6)
              : prevModels;
            const nextPromptMemory = recordCarouselPromptMemory(cDone.autoContentConfig, {
              topic: plan.topic,
              slides: plan.slides,
              styleName: activeModelName || plan.visualStyle?.name || '',
              modelId: activeModelId,
              angle: plan.angle || '',
              visualOpening: plan.visualOpening || '',
              provider: activeProvider,
              engine: plan.promptEngine || ''
            });
            cDone.autoContentConfig = {
              ...(cDone.autoContentConfig || {}),
              lastChatgptCarouselDate: today,
              dailyAiCarouselCounts: nextCounts,
              recentAiArchetypes: nextArch,
              recentMetaCarouselModels: nextModels,
              carouselPromptMemory: nextPromptMemory,
              updatedAt: new Date().toISOString()
            };
          });
          if (hitLimit) {
            const blk = markAiProviderBlocked(clientId, activeProvider, { igAccount, code: 3, limitEvent });
            setStatus({ state: 'limit', topic: plan.topic, message: `Se guardaron ${ordered.length} placas con ${providerLabel} antes del límite. En pausa hasta ${blk.resetText || 'mañana'}.` });
          }
          try {
            const fresh2 = readAgencyDB();
            const fc2 = (fresh2.clients || []).find(x => x.id === clientId);
            if (fc2) {
              const created = await generateAutoCarouselsForClient(fc2, {
                groupId,
                maxPerRun: 1,
                approvalStatus: 'scheduled'
              });
              // Preservar caption, hashtags, frases limpias y orden exacto de las placas diseñadas por el Agente IA
              for (const post of created) {
                if (plan.caption) post.caption = `${plan.caption}\n\n${plan.hashtags || ''}`.trim();
                if (plan.topic) post.title = plan.topic;
                if (Array.isArray(plan.slides) && plan.slides.length) {
                  post.carouselSlides = plan.slides.map((s, idx) => ({
                    index: idx + 1,
                    kicker: s.kicker || '',
                    headline: s.headline || '',
                    subtext: s.subline || s.subtext || ''
                  }));
                }
                if (plan.angle) post.carouselAngle = plan.angle;
                if (plan.promptEngine) post.promptEngine = plan.promptEngine;
                post.carouselSource = `${activeProvider}-grid-2x2`;
                if (plan.archetype) post.carouselArchetype = plan.archetype;
                if (activeModelId) {
                  post.carouselModel = activeModelId;
                  post.carouselModelName = activeModelName;
                }
              }
              const added = insertNewCarouselsAtomic(clientId, created);
              if (added.length) recordEvolutionEvent('chatgpt_carousel', { clientId, provider: activeProvider, topic: plan.topic, archetype: plan.archetype || '', model: activeModelId || '', slides: ordered.length });
              if (!hitLimit) {
                const schedLabel = added[0]?.scheduledAt ? ` · programado para ${String(added[0].scheduledAt).slice(0, 10)}` : '';
                setStatus({
                  state: 'done',
                  topic: plan.topic,
                  message: `Carrusel "${plan.topic}" listo con ${providerLabel} (${ordered.length} placas ordenadas 1080×1350)${schedLabel}.`
                });
              }
              updateAgencyDB((d) => {
                const c3 = (d.clients || []).find(x => x.id === clientId);
                if (!c3) return;
                addAdminNotification(d, {
                  clientId: c3.id,
                  clientName: c3.businessName || igAccount,
                  type: 'chatgpt_carousel',
                  message: `🎨 ${c3.businessName || igAccount}: carrusel "${plan.topic}" generado con ${providerLabel} (${ordered.length} placas 2×2 recortadas).`
                });
              });
            }
          } catch (carErr) {
            setStatus({ state: 'error', topic: plan.topic, message: `Placas guardadas, pero falló el armado: ${carErr.message}` });
          }
        } else if (hitLimit) {
          const blk = markAiProviderBlocked(clientId, activeProvider, { igAccount, code: 3, limitEvent });
          const pauseNote = blk.resetText ? ` En pausa hasta ${blk.resetText}: no se enviarán más solicitudes hasta esa hora.` : '';
          setStatus({ state: 'limit', topic: plan.topic, message: `${limitMsg || `Esta cuenta de ${providerLabel} alcanzó el límite diario.`}${pauseNote}` });
          updateAgencyDB((dNotif) => {
            const cNotif = (dNotif.clients || []).find(x => x.id === clientId);
            if (!cNotif) return;
            addAdminNotification(dNotif, {
              clientId: cNotif.id,
              clientName: cNotif.businessName || igAccount,
              type: 'chatgpt_carousel',
              message: `🛑 ${cNotif.businessName || igAccount}: ${providerLabel} alcanzó el límite de imágenes. No se enviarán más pedidos hasta ${blk.resetText || 'mañana'}.`
            });
          });
        } else {
          setStatus({ state: 'error', topic: plan.topic, message: `Solo se obtuvieron ${savedImages.length} placa(s) de ${providerLabel}.` });
        }
      } finally {
        try { fs.rmSync(outDir, { recursive: true, force: true }); } catch {}
      }
    });

    return {
      ok: true,
      provider: activeProvider,
      topic: plan.topic,
      problem: plan.problem,
      archetype: plan.archetype || '',
      modelId: activeModelId,
      modelName: activeModelName,
      slidesPlanned: totalSlides,
      profile: `KS-${igAccount}`
    };
  }

  app.post('/api/agency/admin/clients/:id/carousels/chatgpt-generate', async (req, res) => {
    const sheets = Number(req.body?.sheets) === 2 ? 2 : 1;
    const rawProv = String(req.body?.provider || '').trim().toLowerCase();
    const provider = ['chatgpt', 'meta', 'auto'].includes(rawProv) ? rawProv : 'auto';
    const archetype = String(req.body?.archetype || '').trim();
    const modelId = String(req.body?.modelId || '').trim();
    const out = await launchChatgptCarouselForClient(req.params.id, { sheets, provider, archetype, modelId });
    if (!out.ok) return res.status(out.status || 400).json({ success: false, error: out.error });
    const label = out.provider === 'meta' ? 'Meta AI' : 'ChatGPT';
    const modelInfo = out.modelName ? ` · modelo "${out.modelName}"` : '';
    return res.json({
      success: true,
      started: true,
      provider: out.provider,
      topic: out.topic,
      problem: out.problem,
      archetype: out.archetype,
      modelId: out.modelId,
      modelName: out.modelName,
      slidesPlanned: out.slidesPlanned,
      profile: out.profile,
      message: `Bot ${label} iniciado en "${out.profile}": creando ${sheets} hoja/s 2×2 (${out.slidesPlanned} placas) de "${out.topic}"${modelInfo}.`
    });
  });

  app.post('/api/agency/admin/clients/:id/carousels/auto-generate', async (req, res) => {
    const clientId = req.params.id;
    if (autoCarouselBusy.has(clientId)) {
      return res.status(409).json({ success: false, error: 'Ya se están armando carruseles para este cliente. Esperá unos segundos.' });
    }
    autoCarouselBusy.add(clientId);
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === clientId);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
      const groupId = String(req.body?.groupId || '').trim();
      const maxPerRun = Number(req.body?.maxPerRun) || 3;
      const isAiGroup = groupId && isAiGeneratedCarouselFolder([], groupId);
      const hooks = isAiGroup ? {} : {
        loadImageFn: async (up) => {
          const u = String(up?.url || '');
          if (u.startsWith('/agency-uploads/') || u.startsWith('/uploads/')) {
            const rel = decodeURIComponent(u.replace(/^\/(agency-)?uploads\//, '').split('?')[0]);
            const localSrc = path.resolve(CLIENT_UPLOADS_DIR, rel);
            if (localSrc.startsWith(path.resolve(CLIENT_UPLOADS_DIR) + path.sep) && fs.existsSync(localSrc)) {
              return fs.readFileSync(localSrc);
            }
          }
          if (/^https?:\/\//i.test(u)) {
            const resp = await fetch(u, { signal: AbortSignal.timeout(20_000) });
            if (resp.ok) return Buffer.from(await resp.arrayBuffer());
          }
          return null;
        },
        uploadImageFn: async (buffer, filename) => {
          const dataUri = `data:image/png;base64,${buffer.toString('base64')}`;
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const cld = await uploadBase64ToCloudinary(dataUri, filename);
              if (cld?.url) return cld.url;
            } catch {}
          }
          const saved = saveRawClientUploadFile(clientId, filename, buffer);
          return saved?.url || '';
        }
      };
      const created = await generateAutoCarouselsForClient(client, {
        groupId,
        maxPerRun,
        approvalStatus: 'scheduled',
        renderOverlays: !isAiGroup,
        excludeAiFolders: !groupId,
        ...hooks
      });
      if (!created.length) {
        return res.json({ success: true, createdCount: 0, posts: [], message: 'No hay subcarpetas pendientes en Feed con al menos 2 fotos.' });
      }
      const added = insertNewCarouselsAtomic(clientId, created);
      if (added.length) recordEvolutionEvent('carousel', { clientId: client.id, count: added.length });
      return res.json({ success: true, createdCount: added.length, posts: added });
    } catch (err) {
      return res.status(502).json({ success: false, error: err.message });
    } finally {
      autoCarouselBusy.delete(clientId);
    }
  });

  // ═══════════════════════════════════════════════════════════════
  // 🏢 Sala de Trabajo — Equipo visible, reportes diarios, cupos y revisión de jefes
  // ═══════════════════════════════════════════════════════════════
  const salaTrabajo = createSalaTrabajoService({
    historyPath: path.join(DATA_DIR, 'sala-trabajo-history.json')
  });

  app.get('/api/agency/admin/sala-trabajo', async (req, res) => {
    try {
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const snapshot = await salaTrabajo.getSnapshot({ db, queueItems });
      return res.json({ success: true, ...snapshot });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/sala-trabajo/review', async (req, res) => {
    try {
      const bossId = String(req.body?.bossId || '').trim();
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const review = await salaTrabajo.runBossReview({ bossId, db, queueItems, origin: 'manual' });
      return res.json({ success: true, review });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/sala-trabajo/idea-status', (req, res) => {
    const ideaId = String(req.body?.ideaId || '').trim();
    const status = String(req.body?.status || '').trim();
    if (!ideaId || !['aplicada', 'descartada', 'pendiente'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Idea o estado inválido' });
    }
    const result = salaTrabajo.updateIdeaStatus(ideaId, status);
    return res.json({ success: result.ok, ...result });
  });

  app.put('/api/agency/admin/sala-trabajo/settings', (req, res) => {
    try {
      const body = req.body || {};
      const db = readAgencyDB();
      db.settings = db.settings || {};
      db.settings.contentQueue = { ...DEFAULT_QUEUE_SETTINGS, ...(db.settings.contentQueue || {}) };
      db.settings.metaRound = { ...(db.settings.metaRound || {}) };
      db.settings.salaTrabajo = { ...(db.settings.salaTrabajo || {}) };
      if (body.autoPublish !== undefined) db.settings.contentQueue.autoPublish = Boolean(body.autoPublish);
      if (body.autoApproveScore !== undefined) {
        const n = Number(body.autoApproveScore);
        if (Number.isFinite(n)) db.settings.contentQueue.autoApproveScore = Math.max(50, Math.min(100, Math.round(n)));
      }
      if (body.minScore !== undefined) {
        const n = Number(body.minScore);
        if (Number.isFinite(n)) db.settings.contentQueue.minScore = Math.max(0, Math.min(100, Math.round(n)));
      }
      if (body.metaRoundEnabled !== undefined) db.settings.metaRound.enabled = Boolean(body.metaRoundEnabled);
      if (['09:00', '18:00', 'manual'].includes(String(body.reviewSchedule || ''))) {
        db.settings.salaTrabajo.reviewSchedule = String(body.reviewSchedule);
      }
      if (body.sectors && typeof body.sectors === 'object') {
        const allowedSectors = new Set(['Contenido', 'Video', 'Diseño', 'Crecimiento', 'Estrategia', 'Relación', 'Técnica']);
        const nextSectors = { ...(db.settings.salaTrabajo.sectors || {}) };
        for (const [k, v] of Object.entries(body.sectors)) {
          if (!allowedSectors.has(k) || !v || typeof v !== 'object') continue;
          nextSectors[k] = {
            active: v.active !== undefined ? Boolean(v.active) : true,
            engine: String(v.engine || '').slice(0, 80)
          };
        }
        db.settings.salaTrabajo.sectors = nextSectors;
      }
      saveAgencyDB(db);
      return res.json({
        success: true,
        settings: {
          autoPublish: Boolean(db.settings.contentQueue.autoPublish),
          autoApproveScore: Number(db.settings.contentQueue.autoApproveScore) || 85,
          minScore: Number(db.settings.contentQueue.minScore) || 80,
          metaRoundEnabled: Boolean(db.settings.metaRound.enabled),
          reviewSchedule: String(db.settings.salaTrabajo.reviewSchedule || '09:00'),
          sectors: db.settings.salaTrabajo.sectors || {}
        }
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/sala-trabajo/test-opencode', async (req, res) => {
    try {
      const out = await callOpenCodeCli({
        systemPrompt: 'Sos Lucas Cabrera, auditor de Studio KS Marketing. Respondé en una frase corta y simple en español sin tecnicismos.',
        userPrompt: 'Confirmá que estás activo y listo para auditar la agencia.',
        timeoutMs: 25_000
      });
      if (!out?.text) return res.status(503).json({ success: false, error: 'OpenCode no respondió en este momento.' });
      return res.json({ success: true, model: out.model, reply: out.text.slice(0, 260) });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════
  // 💬 Sala General del Equipo IA (Círculo de Crecimiento · chat flotante)
  // ═══════════════════════════════════════════════════════════════
  const teamChatPath = path.join(DATA_DIR, 'team-chat-history.json');
  let roundtableBusy = false;

  app.get('/api/agency/admin/team-chat', (req, res) => {
    try {
      const limit = Number(req.query?.limit) || 60;
      const room = String(req.query?.room || 'all').trim().toLowerCase();
      return res.json({ success: true, ...readTeamChat({ room, limit, filePath: teamChatPath }) });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/team-chat/brain', (req, res) => {
    try {
      const snap = readTeamChat({ room: 'cerebro', limit: 40, filePath: teamChatPath });
      return res.json({ success: true, brainRules: snap.brainRules || [], messages: snap.messages || [], lastSupervisionAt: snap.lastSupervisionAt });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/team-chat/message', (req, res) => {
    try {
      const { from, text, tag, room, engine } = req.body || {};
      const entry = postTeamMessage({ from, text, tag, room, engine, filePath: teamChatPath });
      if (!entry) return res.status(400).json({ success: false, error: 'Mensaje vacío.' });
      return res.json({ success: true, message: entry });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/team-chat/post-production', async (req, res) => {
    if (roundtableBusy) return res.json({ success: true, queued: false, busy: true });
    roundtableBusy = true;
    try {
      const body = req.body || {};
      const out = await runPostProductionDebrief({
        niche: String(body.niche || '').trim().slice(0, 80) || 'general',
        okCount: Math.max(0, Math.trunc(Number(body.okCount) || 0)),
        failCount: Math.max(0, Math.trunc(Number(body.failCount) || 0)),
        avgScore: body.avgScore != null && Number.isFinite(Number(body.avgScore)) ? Number(body.avgScore) : null,
        issues: Array.isArray(body.issues) ? body.issues.slice(0, 5) : [],
        filePath: teamChatPath
      });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    } finally {
      roundtableBusy = false;
    }
  });

  app.post('/api/agency/admin/team-chat/roundtable', async (req, res) => {
    if (roundtableBusy) return res.status(429).json({ success: false, error: 'Ya hay una ronda de aprendizaje en curso.' });
    roundtableBusy = true;
    try {
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const niche = String(req.body?.niche || '').trim().slice(0, 80);
      const topic = String(req.body?.topic || '').trim().slice(0, 160);
      const out = await runGrowthRoundtable({ niche, topic, db, queueItems, filePath: teamChatPath });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    } finally {
      roundtableBusy = false;
    }
  });

  app.post('/api/agency/admin/team-chat/send', async (req, res) => {
    try {
      const text = String(req.body?.text || '').trim();
      if (!text) return res.status(400).json({ success: false, error: 'Escribí un mensaje para el equipo.' });
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const out = await replyToOwnerMessage({ text, db, queueItems, filePath: teamChatPath });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════
  // 🎬 Banco Vivo de Ideas y Guiones por Perfil (listos para el Director)
  // ═══════════════════════════════════════════════════════════════
  const ideaBankPath = path.join(DATA_DIR, 'video-idea-bank.json');
  let ideaBankBusy = false;

  app.get('/api/agency/admin/idea-bank', (req, res) => {
    try {
      const clientId = String(req.query?.clientId || '').trim();
      const niche = String(req.query?.niche || '').trim();
      const status = String(req.query?.status || '').trim();
      const limit = Number(req.query?.limit) || 100;
      return res.json({ success: true, ...listVideoIdeas({ clientId, niche, status, limit, filePath: ideaBankPath }) });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/idea-bank', (req, res) => {
    try {
      const body = req.body || {};
      const entry = addVideoIdea(body, { filePath: ideaBankPath });
      if (!entry) return res.status(400).json({ success: false, error: 'Falta título o gancho (o ya existe un guion con ese gancho en el perfil).' });
      return res.json({ success: true, idea: entry });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.patch('/api/agency/admin/idea-bank/:id', (req, res) => {
    try {
      const updated = updateVideoIdea(req.params.id, req.body || {}, { filePath: ideaBankPath });
      if (!updated) return res.status(404).json({ success: false, error: 'Idea o guion no encontrado.' });
      return res.json({ success: true, idea: updated });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/agency/admin/idea-bank/:id', (req, res) => {
    try {
      const ok = deleteVideoIdea(req.params.id, { filePath: ideaBankPath });
      if (!ok) return res.status(404).json({ success: false, error: 'Idea o guion no encontrado.' });
      return res.json({ success: true, removed: true });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/idea-bank/generate', async (req, res) => {
    if (ideaBankBusy) return res.status(429).json({ success: false, error: 'El equipo ya está generando ideas en este momento.' });
    ideaBankBusy = true;
    try {
      const db = readAgencyDB();
      const clients = Array.isArray(db?.clients) ? db.clients : [];
      const targetId = String(req.body?.clientId || '').trim();
      const count = Math.max(1, Math.min(5, Number(req.body?.count) || 3));
      const targets = targetId ? clients.filter(c => c.id === targetId) : clients;
      if (!targets.length) return res.status(404).json({ success: false, error: 'No se encontró el perfil.' });
      const results = [];
      for (const client of targets) {
        try {
          const out = await generateIdeasForProfile({ client, count, filePath: ideaBankPath });
          results.push({ clientId: client.id, clientName: client.name || client.businessName, added: out.added.length, model: out.model });
        } catch (clientErr) {
          results.push({ clientId: client.id, clientName: client.name || client.businessName, added: 0, error: clientErr.message });
        }
      }
      return res.json({ success: true, results });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    } finally {
      ideaBankBusy = false;
    }
  });

  app.post('/api/agency/admin/idea-bank/review', async (req, res) => {
    if (ideaBankBusy) return res.status(429).json({ success: false, error: 'El equipo ya está revisando guiones en este momento.' });
    ideaBankBusy = true;
    try {
      const clientId = String(req.body?.clientId || '').trim();
      const limit = Math.max(1, Math.min(15, Number(req.body?.limit) || 10));
      const out = await reviewIdeasWithAI({ clientId, limit, filePath: ideaBankPath });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    } finally {
      ideaBankBusy = false;
    }
  });

  app.post('/api/agency/admin/idea-bank/:id/send-to-director', (req, res) => {
    try {
      const list = listVideoIdeas({ limit: 250, filePath: ideaBankPath });
      const idea = list.ideas.find(i => i.id === req.params.id);
      if (!idea) return res.status(404).json({ success: false, error: 'Idea no encontrada.' });
      if (idea.status === 'descartada') return res.status(400).json({ success: false, error: 'Esta idea está descartada. Cambiale el estado antes de enviarla.' });
      if (!idea.hook && !(idea.beats || []).length) return res.status(400).json({ success: false, error: 'La idea no tiene gancho ni bloques de guion cargados.' });
      const targetFormat = String(req.body?.format || idea.format || 'reel').trim();
      const blueprint = buildDirectorBlueprint(idea, targetFormat);
      updateVideoIdea(idea.id, { status: 'aprobada', format: blueprint.format }, { filePath: ideaBankPath });
      return res.json({ success: true, blueprint });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/idea-bank/:id/produce', (req, res) => {
    try {
      const list = listVideoIdeas({ limit: 250, filePath: ideaBankPath });
      const idea = list.ideas.find(i => i.id === req.params.id);
      if (!idea) return res.status(404).json({ success: false, error: 'Idea no encontrada.' });
      if (idea.status === 'descartada') return res.status(400).json({ success: false, error: 'Esta idea está descartada.' });
      if (!idea.hook && !(idea.beats || []).length) return res.status(400).json({ success: false, error: 'La idea no tiene gancho ni guion.' });
      const target = String(req.body?.target || idea.format || 'reel').toLowerCase() === 'carrusel' ? 'carrusel' : 'reel';
      const blueprint = buildDirectorBlueprint(idea, target);
      updateVideoIdea(idea.id, { status: 'aprobada', format: target }, { filePath: ideaBankPath });
      return res.json({ success: true, target, sector: blueprint.targetSector, blueprint });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/idea-bank/from-prompt', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt || '').trim();
      if (!prompt || prompt.length < 5) return res.status(400).json({ success: false, error: 'Contame de qué querés el reel o carrusel.' });
      const format = String(req.body?.format || 'reel').toLowerCase() === 'carrusel' ? 'carrusel' : 'reel';
      const db = readAgencyDB();
      const client = (db?.clients || []).find(c => c.id === String(req.body?.clientId || '').trim()) || { id: '', name: 'Estudio', niche: String(req.body?.niche || 'general') };

      if (format === 'carrusel') {
        const nicheLabel = String(client.niche || req.body?.niche || 'general').trim();
        const sysPrompt = [
          `Sos el estratega editorial de carruseles para Instagram de una agencia profesional.`,
          `Tu objetivo es crear carruseles ESTÁTICOS de feed (5 a 6 láminas) que generen RETENCIÓN REAL: que la gente deslice hasta el final, aprenda algo concreto, lo guarde y lo comparta.`,
          `Estructura obligatoria:`,
          `- Lámina 1 (Portada): título claro y potente que plantee un problema real, un mito común o una promesa concreta que invite a deslizar.`,
          `- Láminas 2 a 4 (Desarrollo): explicá los puntos importantes del tema. Contá la problemática real, por qué pasa y cómo solucionarlo paso a paso con consejos accionables.`,
          `- Última lámina (Resumen): síntesis breve + invitación natural a guardar el carrusel o contar su experiencia en comentarios.`,
          `Reglas estrictas:`,
          `- PROHIBIDO usar palabras internas de guion como "Gancho", "Hook", "Giro", "Prueba", "Costo", "Agitación", "CTA", "Cierre" como título o etiqueta visible.`,
          `- PROHIBIDO decir "reel" o "video": esto es un carrusel estático de imágenes para feed.`,
          `- PROHIBIDO inventar cifras, ganancias o porcentajes falsos (ej: "+150%", "perdiste $2.000").`,
          `- Español rioplatense claro, directo, humano y fácil de leer en celular.`,
          `- PROHIBIDO usar emojis, símbolos raros o números en cajita (como 1⃣, 2⃣, 3⃣). Para enumerar usá solo "1.", "2.", "3." o texto limpio.`,
          `- Cada lámina lleva una frase principal corta (máx. 10-12 palabras), una bajada clara (1 línea opcional que explique el punto) y una búsqueda breve en inglés (imageQuery) para una foto limpia SIN TEXTO en Pixabay/Pexels (o "" si queda mejor sin foto).`,
          `Respondé SOLO JSON válido con esta forma exacta:`,
          `{"title":"...","hook":"...","cta":"...","caption":"...","slides":[{"slide":1,"role":"Portada","headline":"...","sub":"...","imageQuery":"..."}]}`
        ].join('\n');
        const userPrompt = `Rubro: ${nicheLabel}\nCliente: ${client.name || 'Marca'}\nPedido: ${prompt}\nArmá un carrusel de 5 láminas de alto valor y retención.`;
        const tryGenCarousel = async (profileName, timeoutMs) => {
          const llmRes = await callFreeLlmApi({
            systemPrompt: sysPrompt,
            userPrompt,
            profile: profileName,
            maxTokens: 1300,
            temperature: 0.65,
            timeoutMs
          }).catch(() => null);
          const rawText = String(llmRes?.text || llmRes?.content || '').trim();
          let parsed = null;
          try {
            const m = rawText.match(/\{[\s\S]*\}/);
            if (m) parsed = JSON.parse(m[0]);
          } catch {}
          return { parsed, llmRes };
        };
        let { parsed, llmRes } = await tryGenCarousel('fast', 25_000);
        if (!parsed || !Array.isArray(parsed.slides) || parsed.slides.length < 4) {
          ({ parsed, llmRes } = await tryGenCarousel('quality', 32_000));
        }
        if (parsed && Array.isArray(parsed.slides) && parsed.slides.length >= 4) {
          const forbiddenRole = /\b(gancho|hook|giro|prueba|costo|agitaci[oó]n|desarrollo|cta|cierre)\b/i;
          const cleanSlides = parsed.slides.slice(0, 6).map((s, idx) => {
            const rawRole = String(s.role || '').trim();
            const safeRole = rawRole && !forbiddenRole.test(rawRole)
              ? rawRole
              : (idx === 0 ? 'Portada' : idx === parsed.slides.length - 1 ? 'Resumen' : `Punto ${idx}`);
            return {
              slide: idx + 1,
              role: stripBrokenGlyphs(safeRole),
              headline: stripBrokenGlyphs(String(s.headline || s.title || '').replace(/\b(gancho|hook)\b[:\s-]*/gi, '').replace(/\breel\b/gi, 'carrusel')),
              sub: stripBrokenGlyphs(String(s.sub || s.body || '').replace(/\b(gancho|hook)\b[:\s-]*/gi, '').replace(/\breel\b/gi, 'carrusel')),
              imageQuery: String(s.imageQuery || '').trim()
            };
          }).filter(s => s.headline);
          if (cleanSlides.length >= 2) {
            const hookTitle = String(parsed.hook || parsed.title || cleanSlides[0].headline).trim();
            const draftBlueprint = {
              format: 'carrusel',
              targetSector: 'carruseles',
              title: String(parsed.title || hookTitle).slice(0, 90),
              hook: hookTitle,
              script: cleanSlides.map(s => `${s.headline}${s.sub ? ` — ${s.sub}` : ''}`).join('\n'),
              slides: cleanSlides,
              beats: cleanSlides.map((s, idx) => ({
                role: s.role,
                text: s.headline,
                sub: s.sub,
                visual: s.imageQuery
              })),
              cta: String(parsed.cta || 'Guardá este carrusel para tenerlo a mano cuando lo necesites.').replace(/\breel\b/gi, 'carrusel'),
              caption: String(parsed.caption || '').replace(/\breel\b/gi, 'carrusel'),
              niche: nicheLabel
            };
            const audited = await auditAndUpgradeBlueprintWithAgents({ blueprint: draftBlueprint, format: 'carrusel', client, prompt });
            const blueprint = audited.blueprint;
            try {
              postTeamMessage({ room: 'fabrica', from: 'valentina-rios', tag: 'guiones', text: `Carrusel armado para ${client.name || 'la cuenta'}: «${blueprint.title}» (${(blueprint.slides || []).length} láminas).`, engine: llmRes?.model || '' });
              postTeamMessage({ room: 'fabrica', from: 'bruno-acosta', tag: 'calidad', text: `Revisión editorial carrusel (${audited.audit.score}/100): ${audited.audit.notes}`, engine: audited.audit.model || '' });
            } catch {}
            return res.json({ success: true, idea: { title: blueprint.title, format: 'carrusel' }, blueprint, audit: audited.audit, model: llmRes?.model || 'equipo IA' });
          }
        }
      }

      let out = await generateIdeasForProfile({
        client: { ...client, niche: `${client.niche || 'general'} — Pedido puntual: ${prompt}` },
        count: 1,
        filePath: ideaBankPath
      });
      if (!out?.added?.[0]) {
        await new Promise(r => setTimeout(r, 800));
        out = await generateIdeasForProfile({
          client: { ...client, niche: `${client.niche || 'general'} — Pedido puntual: ${prompt}` },
          count: 1,
          filePath: ideaBankPath
        });
      }
      const idea = out?.added?.[0];
      if (!idea) return res.status(500).json({ success: false, error: 'El equipo no pudo armar el guion en este momento. Probá de nuevo.' });
      const draftBlueprint = buildDirectorBlueprint({ ...idea, format }, format);
      const audited = await auditAndUpgradeBlueprintWithAgents({ blueprint: draftBlueprint, format, client, prompt });
      const blueprint = audited.blueprint;
      updateVideoIdea(idea.id, {
        format,
        title: blueprint.title.slice(0, 90),
        hook: blueprint.hook,
        cta: blueprint.cta,
        beats: blueprint.beats,
        score: audited.audit.score,
        reviewNotes: audited.audit.notes,
        status: audited.audit.score >= 75 ? 'aprobada' : 'en_revision',
        source: 'pedido_fabrica'
      }, { filePath: ideaBankPath });
      try {
        postTeamMessage({ room: 'fabrica', from: 'valentina-rios', tag: 'guiones', text: `Guion ${format} listo para ${client.name || 'la cuenta'}: «${blueprint.hook}».`, engine: out.model || '' });
        postTeamMessage({ room: 'fabrica', from: 'bruno-acosta', tag: 'calidad', text: `Revisión guion (${audited.audit.score}/100): ${audited.audit.notes}`, engine: audited.audit.model || '' });
      } catch {}
      return res.json({ success: true, idea: { ...idea, format, title: blueprint.title, hook: blueprint.hook }, blueprint, audit: audited.audit, model: out.model });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // ═══════════════════════════════════════════════════════════════
  // 💬 WhatsApp Business Cloud API (Meta) + Agente Julieta Morales
  // ═══════════════════════════════════════════════════════════════
  const whatsappSetupInfo = (req, db) => {
    const meta = resolveMetaConfig(db?.settings);
    const proto = String(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
    return {
      appId: meta.appId || process.env.WHATSAPP_APP_ID || '774728925442791',
      configId: String(process.env.WHATSAPP_EMBEDDED_CONFIG_ID || '1019039360858666'),
      canUseQr: Boolean(meta.appId && meta.appSecret),
      // Meta exige una URL pública: en local hay que publicar el puente (túnel) o usar el dominio de producción
      webhookUrl: String(process.env.WHATSAPP_WEBHOOK_URL || `${proto}://${req.get('host')}/api/agency/whatsapp/webhook`),
      verifyToken: defaultVerifyToken()
    };
  };

  app.get('/api/agency/admin/clients/:id/whatsapp', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    return res.json({
      success: true,
      whatsapp: publicWhatsappConfig(client.whatsappConfig),
      recentLog: Array.isArray(client.whatsappLog) ? client.whatsappLog.slice(0, 20) : [],
      setup: whatsappSetupInfo(req, db)
    });
  });

  // Alta por QR (Embedded Signup de Meta): canje del código, registro del número y suscripción del webhook
  app.post('/api/agency/admin/clients/:id/whatsapp/connect-code', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const meta = resolveMetaConfig(db?.settings);
      if (!meta.appId || !meta.appSecret) {
        return res.status(400).json({ success: false, error: 'Falta configurar META_APP_ID y META_APP_SECRET para conectar por QR.' });
      }
      const code = String(req.body?.code || '').trim();
      if (!code) return res.status(400).json({ success: false, error: 'Meta no devolvió el código de autorización.' });
      const out = await connectWhatsappFromSignup({
        code,
        wabaId: req.body?.wabaId || '',
        phoneNumberId: req.body?.phoneNumberId || '',
        appId: meta.appId,
        appSecret: meta.appSecret,
        pin: req.body?.pin || ''
      });
      client.whatsappConfig = normalizeWhatsappConfig(out.patch, client.whatsappConfig);
      saveAgencyDB(db);
      const failed = out.steps.filter(s => !s.ok);
      return res.json({
        success: true,
        whatsapp: publicWhatsappConfig(client.whatsappConfig),
        steps: out.steps,
        warning: failed.length
          ? `Quedó guardado, pero revisá: ${failed.map(s => `${s.step}${s.detail ? ` (${s.detail})` : ''}`).join(', ')}.`
          : ''
      });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/agency/admin/clients/:id/whatsapp/numbers', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const cfg = normalizeWhatsappConfig(client.whatsappConfig);
      if (!cfg.wabaId || !cfg.accessToken) {
        return res.status(400).json({ success: false, error: 'Primero conectá la cuenta (falta WABA ID o token).' });
      }
      const numbers = await listWabaPhoneNumbers({ wabaId: cfg.wabaId, accessToken: cfg.accessToken });
      return res.json({ success: true, numbers });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/clients/:id/whatsapp/disconnect', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    client.whatsappConfig = {
      ...normalizeWhatsappConfig({}, client.whatsappConfig),
      enabled: false,
      accessToken: '',
      phoneNumberId: '',
      wabaId: '',
      displayPhone: '',
      verifiedName: '',
      connectedAt: ''
    };
    saveAgencyDB(db);
    return res.json({ success: true, whatsapp: publicWhatsappConfig(client.whatsappConfig) });
  });

  app.put('/api/agency/admin/clients/:id/whatsapp', (req, res) => {
    const db = readAgencyDB();
    const client = (db.clients || []).find(c => c.id === req.params.id);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
    client.whatsappConfig = normalizeWhatsappConfig(req.body || {}, client.whatsappConfig);
    saveAgencyDB(db);
    return res.json({ success: true, whatsapp: publicWhatsappConfig(client.whatsappConfig) });
  });

  app.post('/api/agency/admin/clients/:id/whatsapp/test-reply', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const message = String(req.body?.message || '').trim();
      if (!message) return res.status(400).json({ success: false, error: 'Escribí un mensaje de prueba.' });
      const out = await generateWhatsappReply({ client, incomingText: message, history: req.body?.history || [] });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Guía interactiva paso a paso con Lucas Cabrera para conectar WhatsApp real
  app.post('/api/agency/admin/clients/:id/whatsapp/guide', async (req, res) => {
    try {
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.id === req.params.id);
      if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado.' });
      const question = String(req.body?.question || 'Guiame paso a paso para conectar WhatsApp real.').trim();
      const pub = publicWhatsappConfig(client.whatsappConfig);
      const setup = whatsappSetupInfo(req, db);
      const missing = whatsappMissingSteps(pub);
      const systemPrompt = buildTrainedSystemPrompt('system_auditor', {
        extraRules: 'Sos Lucas Cabrera acompañando al dueño paso a paso para conectar un número REAL de WhatsApp Business (API Oficial de Meta) en este panel. Hablá en español rioplatense claro, cálido, práctico, SIN jerga complicada. Respondé en 3 a 5 líneas cortas concretas indicando exactamente el próximo clic o dato que falta.'
      });
      const userPrompt = [
        `Cliente: ${client.businessName || client.name}.`,
        `Estado actual: ${pub.connected ? 'CONECTADO' : 'Faltan datos'}.`,
        missing.length ? `Pendiente: ${missing.join(', ')}.` : 'Todo cargado, falta solo verificar el webhook en Meta Developers y mandar un mensaje de prueba.',
        `El botón "Conectar WhatsApp con QR" hace todo solo (token, registro del número y webhook).${setup.canUseQr ? '' : ' OJO: falta META_APP_ID/META_APP_SECRET, así que el QR no va a poder completar la conexión.'}`,
        `Si lo hace a mano: Webhook URL ${setup.webhookUrl}. Verify token: ${pub.verifyToken}.`,
        `Pregunta del dueño: "${question}"`
      ].join('\n');
      const ai = await callFreeLlmApi({ systemPrompt, userPrompt, profile: 'fast', temperature: 0.45, maxTokens: 320, timeoutMs: 20_000 });
      const reply = String(ai?.text || '').trim()
        || (missing.length
          ? `Vamos paso a paso 😊 Ahora mismo te falta cargar: ${missing.join(', ')}. Entrá a developers.facebook.com → tu App → WhatsApp → Configuración de la API, copiá esos datos, pegalos a la izquierda y tocá "Guardar configuración".`
          : '¡Ya tenés todo cargado! Solo falta pegar la URL del webhook y el token de verificación en developers.facebook.com y mandarte un mensaje de prueba.');
      return res.json({ success: true, reply, missing, connected: pub.connected });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Verificación de webhook oficial de Meta WhatsApp
  app.get('/api/agency/whatsapp/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const db = readAgencyDB();
    const matches = (db.clients || []).some(c => c.whatsappConfig?.verifyToken && c.whatsappConfig.verifyToken === token)
      || token === (process.env.WHATSAPP_VERIFY_TOKEN || 'ks_whatsapp_verify');
    if (mode === 'subscribe' && matches) return res.status(200).send(String(challenge || ''));
    return res.sendStatus(403);
  });

  // Recepción de mensajes reales de WhatsApp → respuesta automática con Julieta si el cliente lo tiene habilitado
  app.post('/api/agency/whatsapp/webhook', async (req, res) => {
    res.sendStatus(200);
    try {
      const entry = req.body?.entry?.[0]?.changes?.[0]?.value;
      const phoneNumberId = String(entry?.metadata?.phone_number_id || '');
      const msg = entry?.messages?.[0];
      if (!phoneNumberId || !msg || msg.type !== 'text') return;
      const from = String(msg.from || '');
      const incomingText = String(msg.text?.body || '').trim();
      if (!from || !incomingText) return;
      const db = readAgencyDB();
      const client = (db.clients || []).find(c => c.whatsappConfig?.enabled && c.whatsappConfig?.phoneNumberId === phoneNumberId);
      if (!client || !client.whatsappConfig?.autoReply) return;
      const out = await generateWhatsappReply({ client, incomingText });
      if (out.reply && client.whatsappConfig.accessToken) {
        await sendWhatsappCloudText({
          phoneNumberId,
          accessToken: client.whatsappConfig.accessToken,
          to: from,
          text: out.reply
        });
      }
      client.whatsappLog = [
        { at: new Date().toISOString(), from, incoming: incomingText, reply: out.reply, handoff: out.handoff },
        ...(Array.isArray(client.whatsappLog) ? client.whatsappLog : [])
      ].slice(0, 60);
      saveAgencyDB(db);
    } catch {}
  });

  // ═══════════════════════════════════════════════════════════════
  // 📊 Asesor Diario de Métricas Reales y Plan de Publicación
  // ═══════════════════════════════════════════════════════════════
  const growthHistoryPath = path.join(DATA_DIR, 'growth-metrics-history.json');

  app.get('/api/agency/admin/growth-advisor', (req, res) => {
    try {
      const db = readAgencyDB();
      const clients = Array.isArray(db?.clients) ? db.clients : [];
      const clientId = String(req.query?.clientId || '').trim();
      if (clientId) {
        const client = clients.find(c => c.id === clientId);
        if (!client) return res.status(404).json({ success: false, error: 'Perfil no encontrado.' });
        return res.json({ success: true, ...getClientGrowthSnapshot(clientId, { client, filePath: growthHistoryPath }) });
      }
      const all = clients.map(c => ({
        clientId: c.id,
        clientName: c.name || c.businessName,
        ...getClientGrowthSnapshot(c.id, { client: c, filePath: growthHistoryPath })
      }));
      return res.json({ success: true, clients: all });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/growth-advisor/analyze', async (req, res) => {
    try {
      const db = readAgencyDB();
      const clients = Array.isArray(db?.clients) ? db.clients : [];
      const targetId = String(req.body?.clientId || '').trim();
      const targets = targetId ? clients.filter(c => c.id === targetId) : clients;
      if (!targets.length) return res.status(404).json({ success: false, error: 'Perfil no encontrado.' });
      const results = [];
      for (const client of targets) {
        const entry = await analyzeClientGrowth({ client, filePath: growthHistoryPath, useAI: req.body?.useAI !== false });
        results.push({ clientId: client.id, clientName: client.name || client.businessName, entry });
      }
      return res.json({ success: true, results });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  const checkContinuousRoundtable = () => {
    if (roundtableBusy) return;
    try {
      // Charla y mejora automática constante (cada 2 hs entre las 8:00 y 23:00 AR) sin que nadie apriete botones
      if (!shouldRunContinuousRoundtable(new Date(), teamChatPath, 120)) return;
      roundtableBusy = true;
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      const clients = Array.isArray(db?.clients) ? db.clients : [];
      const hourSlot = new Date().getHours();
      const pickClient = clients.length ? clients[hourSlot % clients.length] : null;
      const niche = String(pickClient?.niche || 'trading').trim();
      runGrowthRoundtable({ niche, db, queueItems, filePath: teamChatPath })
        .then(async () => {
          if (pickClient && !ideaBankBusy) {
            ideaBankBusy = true;
            try {
              const snap = listVideoIdeas({ clientId: pickClient.id, filePath: ideaBankPath });
              const readyCount = (snap.counts?.lista || 0) + (snap.counts?.aprobada || 0);
              if (readyCount < 3) {
                await generateIdeasForProfile({ client: pickClient, count: 2, filePath: ideaBankPath });
              }
              // Auto-revisión y auto-aprobación (80+ aprobada y rutada a su sector; <65 en revisión)
              await reviewIdeasWithAI({ clientId: pickClient.id, limit: 8, filePath: ideaBankPath });
              // Estudio diario de métricas reales guardado en el historial de aprendizaje
              await analyzeClientGrowth({ client: pickClient, filePath: growthHistoryPath, useAI: true });
            } finally {
              ideaBankBusy = false;
            }
          }
        })
        .catch(() => {})
        .finally(() => { roundtableBusy = false; });
    } catch {
      roundtableBusy = false;
    }
  };
  setTimeout(checkContinuousRoundtable, 90_000).unref();
  setInterval(checkContinuousRoundtable, 20 * 60_000).unref();

  // Revisión automática 1 vez por día (después de las 9:00 AR, alternando Gemini y Claude)
  let salaReviewBusy = false;
  const checkDailySalaReview = () => {
    if (salaReviewBusy) return;
    try {
      if (!salaTrabajo.shouldRunAutoDailyReview()) return;
      salaReviewBusy = true;
      const db = readAgencyDB();
      const queueItems = contentQueue.list();
      salaTrabajo.runBossReview({ db, queueItems, origin: 'auto_daily' })
        .catch(() => {})
        .finally(() => { salaReviewBusy = false; });
    } catch {
      salaReviewBusy = false;
    }
  };
  setTimeout(checkDailySalaReview, 90_000).unref();
  setInterval(checkDailySalaReview, 30 * 60_000).unref();
}
