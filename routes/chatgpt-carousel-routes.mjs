// Carruseles con ChatGPT: lanzador del bot y rutas de generación
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import {
  readAgencyDB, DATA_DIR, saveAgencyDB, addAdminNotification, uploadBase64ToCloudinary,
  saveRawClientUploadFile, updateAgencyDB, CLIENT_UPLOADS_DIR
} from '../agency-manager.mjs';
import { localDay } from '../prospect-messages.mjs';
import { recordEvolutionEvent } from '../evolution-memory.mjs';
import { researchNicheProblems } from '../niche-problems.mjs';
import { generateAutoCarouselsForClient, isAiGeneratedCarouselFolder } from '../carousel-director.mjs';
import { buildChatgptCarouselPlan, parseChatgptBotStdout, parseChatgptLimitEvent } from '../chatgpt-carousel-bot.mjs';
import { pickMetaCarouselModel, buildMetaCarouselSheets } from '../meta-ai-carousel-bot.mjs';
import { extractClientCarouselHistory, isTooSimilarText, recordCarouselPromptMemory } from '../carousel-prompt-agent.mjs';
import { buildStockCarouselFolder, loadLocalGeneratedImage } from '../local-carousel-factory.mjs';
import { nextSlots as regimeNextSlots } from '../publishing-regimes.mjs';
import { markBusy, clearBusy } from '../bridge-busy.mjs';
import { takeCarouselPlan, releaseBankItem } from '../script-bank.mjs';
import { isPrincipalPc } from '../pc-roles.mjs';

export function mountChatgptCarouselRoutes(app, deps) {
  const {
    activeBrowsers, getAiProviderBlockInfo, activeProcesses, __dirname, appendLog, markAiProviderBlocked,
    registerAdminClientUpload, insertNewCarouselsAtomic, autoCarouselBusy
  } = deps;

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
    let activeProvider = reqProvider === 'chatgpt' ? 'chatgpt' : 'meta';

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

  // Leer las fotos (disco local o URL) y subir las láminas ya diseñadas (Cloudinary, si falla queda en disco)
  const carouselMediaHooks = (clientId) => ({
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
      const hooks = isAiGroup ? {} : carouselMediaHooks(clientId);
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
  // Botón «🏭 Crear con la Fábrica» de la Carpeta Feed: la Fábrica arma N carruseles nuevos (fotos Cloudflare o stock
  // del nicho + texto editorial del director), sin navegador ni cupo de ChatGPT/Meta. Mismo motor que el tick automático.
  async function buildOneFactoryCarousel(clientId, slides) {
    const client = (readAgencyDB().clients || []).find(c => c.id === clientId);
    if (!client) return { error: 'Cliente no encontrado' };
    const { items, groupId, error } = await buildStockCarouselFolder(client, { count: slides });
    if (items.length < 3) return { error: error || 'no se consiguieron suficientes imágenes' };
    const hooks = carouselMediaHooks(clientId);
    const created = await generateAutoCarouselsForClient({ ...client, uploads: [...(client.uploads || []), ...items] }, {
      groupId, maxPerRun: 1, approvalStatus: 'scheduled', renderOverlays: true, excludeAiFolders: true, ...hooks,
      // Primero el banco de guiones de ChatGPT del nicho; si está vacío, la IA gratuita (y se pide otra tanda)
      planFromBank: (cl, { slides: n }) => takeCarouselPlan(cl, { slides: n, pick: isPrincipalPc() ? 'first' : 'last' }),
      releasePlan: (pl) => releaseBankItem(pl.bankId),
      loadImageFn: async (up) => loadLocalGeneratedImage(up) || hooks.loadImageFn(up)
    });
    const stockIds = items.map(i => i.stockId);
    const added = insertNewCarouselsAtomic(clientId, created.map(p => ({ ...p, source: 'local_carousel_factory', stockIds }))) || [];
    for (const p of created) if (p.bankId && !added.some(x => x.id === p.id)) releaseBankItem(p.bankId);
    if (!added.length) return { error: 'el director no pudo diseñar las láminas' };
    const addedIds = new Set(added.map(p => p.id));
    updateAgencyDB((fresh) => {
      const target = (fresh.clients || []).find(x => x.id === clientId);
      if (!target) return;
      for (const p of target.posts || []) {
        if (addedIds.has(p.id) && !p.scheduledAt) p.scheduledAt = regimeNextSlots(target, 'feed', 1, { startTomorrow: true })[0] || null;
      }
      const prevCfg = target.autoContentConfig || {};
      target.autoContentConfig = {
        ...prevCfg,
        localCarouselStockIds: [...stockIds, ...(prevCfg.localCarouselStockIds || [])].slice(0, 400),
        updatedAt: new Date().toISOString()
      };
    });
    recordEvolutionEvent('carousel', { clientId, count: added.length, source: 'local_manual' });
    return { added: added.length };
  }

  app.post('/api/agency/admin/clients/:id/carousels/factory-generate', (req, res) => {
    const clientId = req.params.id;
    const client = (readAgencyDB().clients || []).find(c => c.id === clientId);
    if (!client) return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    if (autoCarouselBusy.has(clientId)) {
      return res.status(409).json({ success: false, error: 'La Fábrica ya está armando carruseles para este cliente. Esperá a que termine.' });
    }
    const count = Math.max(1, Math.min(10, Math.round(Number(req.body?.count) || 1)));
    const slides = Math.max(3, Math.min(8, Math.round(Number(req.body?.slides) || 4)));
    autoCarouselBusy.add(clientId);
    const busyId = `fabrica-carruseles:${clientId}`;
    markBusy(busyId, { tipo: 'carruseles de la Fábrica', detalle: `${count} carrusel(es) para ${client.businessName || clientId}` });
    // Cada carrusel tarda 1-2 min: se responde ya y la Fábrica los arma de a uno en segundo plano
    res.status(202).json({ success: true, queued: count, message: `La Fábrica empezó a armar ${count} carrusel(es).` });
    (async () => {
      let made = 0;
      const errors = [];
      for (let n = 0; n < count; n++) {
        try {
          const out = await buildOneFactoryCarousel(clientId, slides);
          if (out.added) made++; else errors.push(out.error);
        } catch (e) { errors.push(e.message); }
      }
      const name = client.businessName || client.igHandle || clientId;
      console.log(`🏭 [Fábrica carruseles] ${name}: ${made}/${count} carrusel(es) creados a pedido.${errors.length ? ` Fallas: ${[...new Set(errors)].join(' | ')}` : ''}`);
      updateAgencyDB((fresh) => addAdminNotification(fresh, {
        type: 'factory_carousels',
        clientId,
        message: made
          ? `🏭 La Fábrica creó ${made} de ${count} carrusel(es) para ${name}; ya están programados en el calendario.${errors.length ? ` (${errors.length} falló: ${errors[0]})` : ''}`
          : `⚠️ La Fábrica no pudo crear los carruseles para ${name}: ${errors[0] || 'error desconocido'}.`
      }));
    })().catch(e => console.warn('[FABRICA-CARRUSELES]', e.message)).finally(() => {
      autoCarouselBusy.delete(clientId);
      clearBusy(busyId);
    });
  });
  return { launchChatgptCarouselForClient };
}
