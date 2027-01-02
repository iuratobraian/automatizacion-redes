// Fábrica de Reels: temas, textos sobre video, transcodificación a vertical, horarios e ideas
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { CLIENT_UPLOADS_DIR, PROFILE_MEDIA_ROOT, loadAuroraEnvKey, readAgencyDB, saveAgencyDB } from '../agency-manager.mjs';
import {
  resolveReelTopic, REEL_TOPICS, buildReelScriptPrompt, polishReelScripts, callChatGPTForIdeas,
  parseReelScripts, fallbackReelScripts
} from '../reel-scripts.mjs';
import { extractExistingHooks, appendScriptsToLibrary } from '../karen-agency-vercel/api/_shared/factory-library-store.mjs';
import { callStudioAiJson } from '../karen-agency-vercel/api/_shared/studio-ks-bible.mjs';
import { normalizeAvatarNiche } from '../avatar-hooks.mjs';
import { planAvatarSlots, avatarSlotsPromptBlock } from '../avatar-phrase-kit.mjs';
import { nextSlots as regimeNextSlots } from '../publishing-regimes.mjs';
import {
  pickReelStyles, overlayHookText, hookWrapWidth, overlayRevealText, revealWrapWidth,
  buildStyledOverlayFilters, resolveOverlayFonts
} from '../reel-style-presets.mjs';
import { recordEvolutionEvent } from '../evolution-memory.mjs';
import { researchNicheProblems, formatNicheProblemsBlock } from '../niche-problems.mjs';

export function mountFactoryHelpers(app, deps) {
  const {
    __dirname, execFileAsync, clientMediaPayload
  } = deps;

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
      const rest = raw.replace(/^\/agency-uploads\//, '');
      let decoded = rest;
      try { decoded = decodeURIComponent(rest); } catch {}
      for (const p of new Set([path.join(CLIENT_UPLOADS_DIR, rest), path.join(CLIENT_UPLOADS_DIR, decoded)])) {
        if (path.resolve(p).startsWith(path.resolve(CLIENT_UPLOADS_DIR) + path.sep) && fs.existsSync(p)) return p;
      }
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

  /** Próximos horarios de reel según el régimen del cliente (siempre desde mañana para no sobrecargar hoy). */
  function nextReelPublishSlots(client, count, opts = {}) {
    return regimeNextSlots(client, 'reel', count, { startTomorrow: true, hoursOverride: learnedHoursFor(client), ...opts });
  }

  function nextStoryPublishSlots(client, count, opts = {}) {
    return regimeNextSlots(client, 'story', count, { startTomorrow: true, ...opts });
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
  return { learnedHoursFor, resolveLocalMediaFile, handleFactoryStatus, handleFactoryIdeas, nextReelPublishSlots, nextStoryPublishSlots, generateReelIdeasForFactory, transcodeToPortraitMp4, lowerThirdStyle };
}
