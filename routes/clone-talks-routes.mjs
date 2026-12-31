// Clon: charlas, plan de palabras, vestuario y charla diaria automática
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import { CLONE_DEFAULT_PHRASES, clonePhraseKey } from '../clone-video.mjs';
import {
  talkCoverage, missingTalkPhrases, normalizeTalkLook, buildTalkPhrases, parseTalkIdeas, parseTalkScript,
  normalizeTalk, CLONE_SPEECH_MAX_UNITS, talkClipOrder, pickTalkOpener
} from '../clone-talks.mjs';
import {
  CLONE_WORDS_PER_TAKE, recordedCloneUnits, cloneActiveWords, planCloneSpeech, speechTokens
} from '../clone-words.mjs';
import { fixedLookIdFor, resolveClientLookId, disabledLookIds } from '../avatar-looks.mjs';
import { markBusy, clearBusy } from '../bridge-busy.mjs';
import { angleForSeed } from '../avatar-scenes.mjs';
import {
  normalizeAutoTalks, reviewAutoTalk, localDayKey, pendingAutoTalk, pickAutoTalkTopic, bankAutoTalk,
  buildAutoTalkPrompt, parseAutoTalkResponse, buildAutoTalkReviewPrompt, isAutoTalkDue, cloneVocabularySize,
  AUTO_TALK_CONTEXT_GOAL, AUTO_TALK_HOUR
} from '../clone-auto-talks.mjs';
import { readAgencyDB, saveAgencyDB, saveAgencyDbChanges, addAdminNotification } from '../agency-manager.mjs';
import { callStudioAiJson } from '../karen-agency-vercel/api/_shared/studio-ks-bible.mjs';
import { avatarVoiceCode } from '../avatar-hooks.mjs';

export function mountCloneTalksRoutes(app, deps) {
  const {
    cloneTalkRuns, composeCloneUploads, startCloneGeneration, activeBrowsers
  } = deps;
  // Un texto de MI clon (kind 'palabras') se graba de a 6 palabras por toma; las charlas de frases, de a 3.
  const talkPerTake = (talk) => (talk?.kind === 'palabras' ? CLONE_WORDS_PER_TAKE : 3);
  const clientAvatarTalkLookId = (client) => resolveClientLookId(client);

  function talkView(client, talk) {
    const coverage = talkCoverage(talk.phrases, client.uploads || [], { look: talk.look, kind: talk.kind, lookId: clientAvatarTalkLookId(client), disabledLookIds: disabledLookIds(client) });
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
      const available = new Set(talkCoverage(CLONE_DEFAULT_PHRASES, client.uploads || [], { look, lookId: clientAvatarTalkLookId(client), disabledLookIds: disabledLookIds(client) }).filter(c => c.uploadId && !c.multi).map(c => c.key));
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
    // Lápida: la sincronización une las charlas por id; sin esto una copia vieja la volvía a traer.
    client.deletedTalkIds = [...new Set([...(client.deletedTalkIds || []), req.params.talkId])].slice(-300);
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
    // La prenda fija se toma al empezar: todas las tomas de la charla piden la misma ropa (si se cambia a mitad, sigue igual).
    const runOutfit = String(client.avatarConfig?.fixedOutfit || '');
    const voice = { voiceStyle: b.voiceStyle, language: b.language, keepBackground: b.keepBackground, angle: b.angle || angleForSeed(talk.id).id, forceWhiteShirt: runWhiteShirt, fixedOutfit: runOutfit };
    const resolveRunLookId = (cl) => (runWhiteShirt ? fixedLookIdFor(runOutfit) : resolveClientLookId(cl));
    const view = talkView(client, talk);
    cloneTalkRuns.set(clientId, talk.id);
    // reiniciar-servidor.sh espera la charla entera (entre toma y toma no hay proceso de Chrome que lo frene).
    markBusy(`charla:${clientId}`, { tipo: 'charla', detalle: `${client.businessName || clientId} · ${talk.title || talk.id}` });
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
          const coverage = talkCoverage(ft.phrases, fc.uploads || [], { look, kind: ft.kind, lookId: resolveRunLookId(fc), disabledLookIds: disabledLookIds(fc) });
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
            startCloneGeneration(clientId, { ...voice, phrases: batch }, {
              force: true, look, unit: words ? 'palabra' : 'frase', onDone: resolve,
              waitForProfile: true,
              onWaiting: (who) => saveTalkPatch(clientId, talk.id, { status: 'generating', progress: `Toma ${takes}: esperando que termine ${who} en el Chrome del cliente…` })
            })
              .then(r => { if (r.status !== 200) resolve({ savedClips: 0, error: r.body?.error || 'No se pudo iniciar la toma.' }); })
              .catch(err => resolve({ savedClips: 0, error: err.message }));
          });
          if (!result.savedClips) throw new Error(result.error || 'La toma no se guardó.');
          // Si la toma salió sin cortar, sus frases quedan cubiertas por la toma entera: igual avanza.
          const afterClient = (readAgencyDB().clients || []).find(c => c.id === clientId);
          const after = missingTalkPhrases(talkCoverage(ft.phrases, afterClient?.uploads || [], { look, kind: ft.kind, lookId: resolveRunLookId(afterClient), disabledLookIds: disabledLookIds(afterClient) })).length;
          if (after >= before) throw new Error(`La toma no cubrió ninguna ${words ? 'palabra' : 'frase'} nueva (revisá que el clon las diga tal cual).`);
        }
      } catch (err) {
        saveTalkPatch(clientId, talk.id, { status: 'error', error: err.message, progress: '' });
        onFinish?.(err);
      } finally {
        cloneTalkRuns.delete(clientId);
        clearBusy(`charla:${clientId}`);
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
      const knownCoverage = talkCoverage(CLONE_DEFAULT_PHRASES, client.uploads || [], { look: 'avatar', lookId: clientAvatarTalkLookId(client), disabledLookIds: disabledLookIds(client) }).filter(c => c.uploadId && !c.multi);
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
      const available = new Set(talkCoverage(CLONE_DEFAULT_PHRASES, c.uploads || [], { look: 'avatar', lookId: clientAvatarTalkLookId(c), disabledLookIds: disabledLookIds(c) }).filter(x => x.uploadId && !x.multi).map(x => x.key));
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
}
