/* VoxStudio dentro de la Fábrica de Reels.
 * - Crea la voz en off con VoxStudio (a través del puente local, puerto 5680) y la carga directo
 *   como "Voz en off" del reel.
 * - Cada voz creada se sube al servidor de archivos (Cloudinary, admite audio) y queda guardada en la
 *   biblioteca del cliente abierto, para volver a usarla desde "📁 Material del cliente".
 * - "Para todo el lote" trabaja en segundo plano: una voz por vez, con pausa entre pedidos y
 *   reintentos si Gemini se satura. Cada voz se suma sola a SU reel (aunque se reordenen), mientras
 *   la persona sigue editando.
 * - Si Gemini se queda sin cuota (es gratis) o VoxStudio está cerrado, el puente usa solo las voces
 *   gratis de Microsoft (free-tts.mjs). También se pueden elegir siempre en "Motor de voz".
 * Usa: window.ReelStudio, window.StudioAudio.setVoice, window.__reelsLocalApiFetch,
 *      window.KSDirectUpload (subida directa) y window.ClientMedia.saveAudio (biblioteca del cliente).
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const studio = () => window.ReelStudio;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const VOICES = [
    ['Kore', 'Firme y clara', 'F'], ['Aoede', 'Ligera y cercana', 'F'], ['Leda', 'Joven y fresca', 'F'], ['Zephyr', 'Brillante', 'F'],
    ['Puck', 'Alegre y enérgica', 'M'], ['Charon', 'Locutor informativo', 'M'], ['Fenrir', 'Entusiasta', 'M'], ['Orus', 'Firme y segura', 'M']
  ];
  const STYLES = [
    ['', 'Natural'],
    ['Hablá en español rioplatense, cercano y con energía, como un creador de contenido.', 'Creador cercano'],
    ['Tono cálido y tranquilo, como contando un secreto.', 'Cálido y suave'],
    ['Tono de anuncio enérgico y entusiasta, ritmo ágil.', 'Enérgico / venta'],
    ['Tono profesional y seguro, como un experto que enseña.', 'Experto que enseña']
  ];
  const BATCH_PAUSE_MS = 20_000;   // pausa entre voces del lote (no saturar Gemini)
  const RETRY_WAIT_MS = 60_000;    // si Gemini responde "demasiados pedidos", se espera y se reintenta
  const MAX_TRIES = 3;

  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

  const MAX_VOX_CHARS = 3000;

  function cleanVoiceText(s) {
    return String(s || '')
      .replace(/\p{Extended_Pictographic}|\uFE0F/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/([?!])\s*\.+/g, '$1')
      .replace(/\.{2,}/g, m => (m.length === 2 ? '.' : m))
      .replace(/\s+([.,?!;:])/g, '$1');
  }

  function joinVoiceParts(parts) {
    const normKey = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    const seen = new Set();
    let accNorm = '';
    let out = '';
    for (const raw of parts) {
      const t = cleanVoiceText(raw);
      if (!t) continue;
      const key = normKey(t);
      if (!key || seen.has(key)) continue;
      if (key.length >= 12 && accNorm.includes(key)) continue;
      seen.add(key);
      accNorm = accNorm ? `${accNorm} ${key}` : key;
      out = out ? (/[.?!…:;]$/.test(out) ? `${out} ${t}` : `${out}. ${t}`) : t;
    }
    return cleanVoiceText(out);
  }

  function buildVoiceScript(r) {
    if (!r) return '';
    const vo = cleanVoiceText(r.voiceover);
    if (vo) return vo;
    const hasSections = Boolean(
      cleanVoiceText(r.bridge) || cleanVoiceText(r.problem)
      || cleanVoiceText(r.development) || cleanVoiceText(r.delivery) || cleanVoiceText(r.value)
      || cleanVoiceText(r.solution) || cleanVoiceText(r.application)
    );
    if (hasSections) {
      return joinVoiceParts([
        r.hook,
        r.bridge || r.hook2,
        r.problem,
        r.development,
        r.delivery,
        r.value,
        r.solution,
        r.application,
        r.reveal,
        r.question,
        r.cta
      ]);
    }
    return joinVoiceParts([r.hook, r.hook2, ...(Array.isArray(r.messages) ? r.messages : []), r.reveal, r.cta]);
  }

  function suggestedText(i) {
    return buildVoiceScript(studio()?.state.rows[i]);
  }

  function api(path, init) {
    if (typeof window.__reelsLocalApiFetch === 'function') return window.__reelsLocalApiFetch(path, init);
    return fetch(path, init).then(res => ({ res }));
  }

  let lastNote = '';
  let bridgeOutdated = false;
  const engineFree = () => $('voxEngine')?.value === 'free';
  // "Failed to fetch" no dice nada: se traduce a qué paso falló
  const netError = (err, step) => (/failed to fetch|networkerror|load failed/i.test(err?.message || '')
    ? new Error(step === 'puente'
      ? 'No se pudo conectar con el puente de tu PC (puerto 5680). ¿Está abierto? Si recién actualizaste, cerralo y volvé a abrirlo.'
      : 'No se pudo descargar el audio creado. Actualizá y reiniciá el puente de tu PC (git pull + abrir de nuevo el puente).')
    : err);
  // Si Gemini se cortó, el cartel lo dice (la voz igual se crea con la de respaldo)
  function markFallback(note) {
    const el = $('voxState');
    if (!el) return;
    el.textContent = '● voz gratis';
    el.title = note || 'Gemini sin cuota: usando voces gratis de Microsoft';
    el.classList.remove('is-off');
    el.classList.add('is-free');
  }

  /** Pide la voz a VoxStudio. Devuelve un archivo de audio. Los errores de saturación llevan .retry = true. */
  async function generateVoiceFile(text, voice, style, opts = {}) {
    const free = opts.provider === 'free' || (opts.provider !== 'gemini' && engineFree());
    if (free && bridgeOutdated) throw new Error('El puente de tu PC tiene la versión vieja y todavía no sabe usar la voz gratis. Hacé "git pull" y volvé a abrir el puente.');
    const effectiveStyle = (typeof style === 'string' && style.trim()) ? style.trim() : ($('voxStyle')?.value || STYLES[3][0]);
    const { res } = await api('/api/voiceover/generate', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, voice, style: effectiveStyle || undefined, provider: free ? 'free' : undefined })
    }).catch(err => { throw netError(err, 'puente'); });
    let responseOk = res.ok;
    let data = await res.json().catch(() => ({}));
    if (data.queued && data.jobId) {
      let last = data;
      for (let attempt = 0; attempt < 120; attempt++) {
        await sleep(1500);
        const polled = await api(`/api/voiceover/jobs/${encodeURIComponent(data.jobId)}`).catch(err => { throw netError(err, 'puente'); });
        last = await polled.res.json().catch(() => ({}));
        if (polled.res.status !== 202) { data = last; responseOk = polled.res.ok; break; }
      }
      if (data.queued) throw new Error(last.message || 'El puente local todavía está procesando la voz.');
    }
    lastNote = data.fallback ? (data.note || 'Se usó la voz gratis de respaldo (Microsoft).') : '';
    if (data.fallback) markFallback(data.note);
    if (!responseOk) {
      const err = new Error(data.error || 'VoxStudio no respondió. ¿Está abierto en esta PC?');
      err.retry = res.status === 429 || res.status >= 500 || /quota|rate|exhausted|overloaded|demasiad|saturad|unavailable/i.test(err.message);
      throw err;
    }
    let blob;
    // Ojo: un MP3 en base64 empieza con "//" (no es un link). Solo es link si empieza con http, data: o "/carpeta".
    const looksLikeUrl = v => /^(https?:|data:|\/[A-Za-z0-9_-]+\/)/.test(String(v || '')) && !/^\/\//.test(String(v || ''));
    const b64 = data.audioBase64 || (data.audio && !looksLikeUrl(data.audio) ? data.audio : '');
    if (b64) {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
      blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
    } else {
      const url = data.audioUrl || data.mp3Url || data.wavUrl || data.mp4Url || b64;
      if (!url) throw new Error('VoxStudio no devolvió el audio.');
      const r = await fetch(url).catch(err => { throw netError(err, 'audio'); });
      if (!r.ok) throw new Error('No se pudo descargar el audio generado.');
      blob = await r.blob();
    }
    const ext = /mpeg|mp3/.test(blob.type) ? 'mp3' : /mp4|aac/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'wav';
    const out = new File([blob], `voz-${voice.toLowerCase()}-${Date.now().toString(36)}.${ext}`, { type: blob.type || 'audio/wav' });
    // Tiempos de cada palabra (voz gratis): los subtítulos se sincronizan exacto con lo que se escucha
    out.wordTimings = Array.isArray(data.wordTimings) ? data.wordTimings : [];
    return out;
  }

  const audioDuration = file => new Promise(resolve => {
    const a = new Audio();
    a.preload = 'metadata';
    a.onloadedmetadata = () => { resolve(Number.isFinite(a.duration) ? Math.round(a.duration * 10) / 10 : null); URL.revokeObjectURL(a.src); };
    a.onerror = () => resolve(null);
    a.src = URL.createObjectURL(file);
  });

  /** Sube la voz al servidor y la guarda en la biblioteca del cliente (si hay cliente abierto). */
  async function saveToLibrary(file, { text, voice }) {
    if (!window.ClientMedia?.clientId) return { saved: false, reason: 'sin-cliente' };
    if (!window.KSDirectUpload) return { saved: false, reason: 'sin-subida' };
    const up = await window.KSDirectUpload.upload(file, { folder: `clientes/${window.ClientMedia.clientId}/voces` });
    const durationSec = up.duration || await audioDuration(file);
    await window.ClientMedia.saveAudio({ url: up.url, filename: file.name, role: 'voice', text, voice, durationSec, bytes: up.bytes });
    return { saved: true, url: up.url };
  }

  /** Genera con reintentos (si Gemini se satura, espera y vuelve a intentar). */
  async function generateWithRetry(text, voice, style, onWait) {
    let lastErr;
    for (let t = 1; t <= MAX_TRIES; t++) {
      try { return await generateVoiceFile(text, voice, style); }
      catch (err) {
        lastErr = err;
        if (!err.retry || t === MAX_TRIES) break;
        onWait?.(t);
        await sleep(RETRY_WAIT_MS * t);
      }
    }
    throw lastErr;
  }

  // ── Interfaz ──
  function build() {
    const anchor = $('voiceFile')?.closest('.field');
    if (!anchor || $('voxPanel')) return;
    const box = document.createElement('section');
    box.id = 'voxPanel';
    box.className = 'vox-card';
    box.innerHTML = `
      <header class="vox-head">
        <div class="vox-title"><span class="vox-logo">🎙</span><div><b>VoxStudio</b><small>Voz en off con IA, en español</small></div></div>
        <span id="voxState" class="vox-pill">…</span>
      </header>
      <div class="vox-grid">
        <div class="vox-col">
          <div class="vox-textwrap">
            <textarea id="voxText" rows="4" maxlength="${MAX_VOX_CHARS}" placeholder="Qué va a decir la voz. Si lo dejás vacío, usa el guion completo del reel (voz en off o secciones completas)."></textarea>
            <div class="vox-textbar"><button id="voxFill" type="button" class="vox-link">↺ Usar el texto del reel</button><span id="voxCount">0 / ${MAX_VOX_CHARS}</span></div>
          </div>
          <div class="vox-two">
            <label><span class="vox-label">Tono</span><select id="voxStyle">${STYLES.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select></label>
            <label><span class="vox-label">Motor de voz</span><select id="voxEngine" title="Automático: usa Gemini y, si se queda sin cuota, pasa solo a las voces gratis de Microsoft. Solo voz gratis: siempre Microsoft.">
              <option value="auto">Automático (Gemini)</option>
              <option value="free">Solo voz gratis</option>
            </select></label>
          </div>
        </div>
        <div class="vox-col">
          <div class="vox-label">Voz</div>
          <div id="voxVoices" class="vox-voices">${VOICES.map(([id, d, g]) => `<button type="button" class="vox-voice" data-v="${id}"><b>${id}</b><small>${esc(d)} · ${g === 'F' ? 'mujer' : 'hombre'}</small></button>`).join('')}</div>
        </div>
        <div class="vox-col vox-col-act">
          <button id="voxOne" type="button" class="primary-btn">🎙 Crear para este reel</button>
          <button id="voxAll" type="button" class="secondary-btn">🎙 Para todo el lote</button>
          <label class="vox-check"><input id="voxSkip" type="checkbox" checked> Saltear reels que ya tienen voz</label>
          <div id="voxProgress" class="vox-progress" hidden><div class="vox-bar"><i id="voxBar"></i></div><span id="voxProgText"></span><button id="voxCancel" type="button" class="vox-link">Detener</button></div>
          <audio id="voxPreview" controls hidden></audio>
          <div id="voxStatus" class="vox-status"></div>
        </div>
      </div>
      <div class="vox-foot" id="voxFoot"></div>`;
    // A lo ancho, debajo de la fila de campos (antes quedaba apretado en una sola columna)
    const row = anchor.parentElement;
    const rowIsGrid = row && row !== document.body && /grid|flex/.test(getComputedStyle(row).display);
    (rowIsGrid ? row : anchor).after(box);

    const pickVoice = v => {
      [...$('voxVoices').children].forEach(b => b.classList.toggle('is-on', b.dataset.v === v));
      store.set('reels-vox-voice', v);
    };
    pickVoice(store.get('reels-vox-voice', 'Kore'));
    $('voxVoices').onclick = e => { const b = e.target.closest('[data-v]'); if (b) pickVoice(b.dataset.v); };
    $('voxStyle').selectedIndex = Number(store.get('reels-vox-style', 3));
    $('voxStyle').onchange = () => store.set('reels-vox-style', String($('voxStyle').selectedIndex));
    $('voxEngine').value = store.get('reels-vox-engine', 'auto') === 'free' ? 'free' : 'auto';
    $('voxEngine').onchange = () => { store.set('reels-vox-engine', $('voxEngine').value); checkStatus(); };
    $('voxText').oninput = () => { $('voxCount').textContent = `${$('voxText').value.length} / ${MAX_VOX_CHARS}`; };
    $('voxFill').onclick = () => { $('voxText').value = suggestedText(studio().state.current); $('voxText').oninput(); };
    $('voxOne').onclick = createOne;
    $('voxAll').onclick = createBatch;
    $('voxCancel').onclick = () => { batch.cancel = true; status('Se detiene después de la voz en curso…'); };

    const cid = window.ClientMedia?.clientId;
    $('voxFoot').innerHTML = cid
      ? `💾 Cada voz se guarda en el material de <b>${esc(window.ClientMedia.clientName || 'este cliente')}</b>. ${esc(window.KSDirectUpload?.limitText('audio') || '')}.`
      : '⚠️ Sin cliente abierto: la voz se usa en el reel pero no se guarda. Abrí la Fábrica desde un cliente para guardarla en su material.';
    checkStatus();
  }

  const currentVoice = () => $('voxVoices')?.querySelector('.is-on')?.dataset.v || 'Kore';
  const status = txt => { if ($('voxStatus')) $('voxStatus').textContent = txt; };
  const setBusy = on => ['voxOne', 'voxAll'].forEach(id => { if ($(id)) $(id).disabled = on; });

  async function createOne() {
    const s = studio();
    if (!s?.state.rows.length) return s?.toast('Creá o elegí un reel primero');
    const i = s.state.current;
    const rowId = s.state.rows[i].id;
    const text = $('voxText').value.trim() || suggestedText(i);
    if (!text) return status('Escribí el texto de la voz.');
    setBusy(true);
    status(engineFree() ? 'Creando la voz gratis (Microsoft)…' : 'Creando la voz con Gemini (si no tiene cuota, pasa sola a la voz gratis)…');
    try {
      const voice = currentVoice();
      const file = await generateWithRetry(text, voice, $('voxStyle').value, t => status(`Gemini está saturado: reintento ${t} en ${RETRY_WAIT_MS * t / 1000} s…`));
      const prev = $('voxPreview');
      prev.src = URL.createObjectURL(file);
      prev.hidden = false;
      const idx = s.state.rows.findIndex(r => r.id === rowId);
      await window.StudioAudio.setVoice(file, idx >= 0 ? idx : i, { text, wordTimings: file.wordTimings });
      status('✅ Voz cargada en el reel. Guardándola en el material…');
      const saved = await saveToLibrary(file, { text, voice }).catch(err => ({ saved: false, reason: err.message }));
      status((saved.saved ? '✅ Voz cargada en el reel y guardada en el material del cliente.' : `✅ Voz cargada en el reel${saved.reason && saved.reason !== 'sin-cliente' ? ` (no se pudo guardar: ${saved.reason})` : ''}.`) + (lastNote ? ` ${lastNote}` : ''));
    } catch (err) {
      status(`❌ ${err.message}`);
    } finally { setBusy(false); }
  }

  // ── Lote en segundo plano ──
  const batch = { running: false, cancel: false };

  function banner(text, done = false) {
    let el = $('voxBanner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'voxBanner';
      el.className = 'vox-banner';
      document.body.appendChild(el);
    }
    el.innerHTML = `<span class="vox-banner-ico">${done ? '✅' : '🎙'}</span><span>${esc(text)}</span>`;
    el.classList.toggle('is-done', done);
    el.hidden = false;
    if (done) setTimeout(() => { el.hidden = true; }, 9000);
  }

  function progress(doneN, total, label) {
    $('voxProgress').hidden = false;
    $('voxBar').style.width = `${total ? Math.round((doneN / total) * 100) : 0}%`;
    $('voxProgText').textContent = label;
  }

  async function createBatch() {
    const s = studio();
    const rows = s?.state.rows || [];
    if (!rows.length) return s?.toast('No hay reels en el lote');
    if (batch.running) return;
    const skip = $('voxSkip').checked;
    const jobs = rows.map((r, i) => ({ id: r.id, text: suggestedText(i), hasVoice: Boolean(r.voice) })).filter(j => j.text && !(skip && j.hasVoice));
    if (!jobs.length) return status('Todos los reels ya tienen voz (o no tienen texto).');
    const pauseMs = engineFree() ? 3_000 : BATCH_PAUSE_MS; // la voz gratis no se satura como Gemini
    const mins = Math.ceil((jobs.length * (pauseMs + (engineFree() ? 6_000 : 15_000))) / 60_000);
    batch.running = true;
    batch.cancel = false;
    setBusy(true);
    const voice = currentVoice();
    const style = $('voxStyle').value;
    banner(`Creando ${jobs.length} voces en segundo plano (≈ ${mins} min). Se van a sumar solas a cada reel: podés seguir editando.`);
    let ok = 0, failed = 0;
    for (let k = 0; k < jobs.length; k++) {
      if (batch.cancel) break;
      const job = jobs[k];
      progress(k, jobs.length, `Voz ${k + 1} de ${jobs.length}…`);
      try {
        const file = await generateWithRetry(job.text, voice, style, t => progress(k, jobs.length, `Gemini saturado: espero y reintento (${t}/${MAX_TRIES - 1})…`));
        const idx = studio().state.rows.findIndex(r => r.id === job.id);
        if (idx >= 0) await window.StudioAudio.setVoice(file, idx, { text: job.text, wordTimings: file.wordTimings }); // el reel puede haberse movido de lugar
        await saveToLibrary(file, { text: job.text, voice }).catch(() => null);
        ok++;
        banner(`Voces listas: ${ok} de ${jobs.length}. Podés seguir editando: se van sumando solas.`);
      } catch (err) {
        failed++;
        status(`❌ Reel ${k + 1}: ${err.message}`);
        if (/no respondió|no está corriendo|conexión|puente/i.test(err.message)) break;
      }
      if (k < jobs.length - 1 && !batch.cancel) {
        if (pauseMs > 5_000) progress(k + 1, jobs.length, `Pausa de ${pauseMs / 1000} s para no saturar a Gemini…`);
        await sleep(pauseMs);
      }
    }
    progress(ok + failed, jobs.length, `${ok} voces listas${failed ? ` · ${failed} con error` : ''}${batch.cancel ? ' · detenido' : ''}`);
    banner(`${ok} ${ok === 1 ? 'voz incorporada' : 'voces incorporadas'} a los reels${failed ? ` · ${failed} no se pudieron crear` : ''}.`, true);
    status(ok ? `✅ ${ok} reel(s) con voz en off${window.ClientMedia?.clientId ? ' y guardadas en el material' : ''}.` : '❌ No se pudo crear ninguna voz.');
    batch.running = false;
    setBusy(false);
  }

  async function checkStatus() {
    const el = $('voxState');
    if (!el) return;
    try {
      const { res } = await api('/api/voiceover/status');
      const d = await res.json().catch(() => ({}));
      // El puente nuevo informa "freeFallback"/"fallbackOnly"; si no viene, está corriendo la versión vieja
      bridgeOutdated = d.online && !d.freeFallback && !d.fallbackOnly;
      if (bridgeOutdated) {
        el.textContent = '⚠ actualizar puente';
        el.title = 'El puente de tu PC tiene la versión vieja: hacé "git pull" y volvé a abrirlo para tener la voz gratis.';
        el.classList.add('is-off'); el.classList.remove('is-free');
        if (engineFree()) status('⚠️ Para la voz gratis, actualizá y reiniciá el puente de tu PC (git pull + abrir de nuevo el puente).');
        return;
      }
      const free = $('voxEngine')?.value === 'free' || d.provider === 'free' || d.fallbackOnly;
      if (d.online && free) {
        el.textContent = '● voz gratis';
        el.title = d.fallbackOnly ? 'VoxStudio no está abierto: se usan las voces gratis de Microsoft.'
          : d.geminiCoolingUntil ? `Gemini sin cuota hasta las ${new Date(d.geminiCoolingUntil).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}: se usan las voces gratis.`
          : 'Voces gratis de Microsoft (elegido en "Motor de voz").';
        el.classList.remove('is-off'); el.classList.add('is-free');
        return;
      }
      el.classList.remove('is-free');
      el.textContent = d.online ? (d.hasApiKey === false ? 'falta clave' : '● Gemini') : '○ apagado';
      el.title = d.online ? `VoxStudio en el puerto ${d.port}. Si se queda sin cuota, pasa solo a voces gratis.` : (d.message || 'Abrí VoxStudio en esta PC');
      el.classList.toggle('is-off', !d.online || d.hasApiKey === false);
    } catch {
      el.textContent = '○ sin puente';
      el.title = 'La voz se crea en tu PC: encendé el puente local (puerto 5680).';
      el.classList.add('is-off');
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
    else build();
  }
  if (typeof window !== 'undefined') {
    window.VoxPanel = Object.freeze({ suggestedText, buildVoiceScript, cleanVoiceText, generateVoiceFile, checkStatus });
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { buildVoiceScript, cleanVoiceText };
  }
})();
