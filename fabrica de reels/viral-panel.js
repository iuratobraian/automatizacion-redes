/* 🔥 Extractor de guiones virales — Fábrica de Reels
 * 1) Busca videos virales por tema (YouTube/Shorts) o los más vistos de un perfil (YouTube, TikTok, IG).
 * 2) Saca el guion COMPLETO de cualquier enlace (subtítulos o audio transcrito con IA).
 * 3) Analiza por qué funciona y reescribe "guiones virales" con contenido propio.
 * 4) Los guarda en la lista "🔥 Guiones virales" de la biblioteca y/o los manda a la lista de reels.
 * 5) Recibe guiones del sector 🔥 Virales del panel (localStorage reels-viral-inbox-v1).
 * Se autoinstala en el menú Herramientas. API: /api/agency/admin/fabrica/viral/{search,extract,rewrite}.
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const toast = m => (window.__reelsToast ? window.__reelsToast(m) : console.log(m));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LIST_ID = 'virales';
  const LIST_LABEL = '🔥 Guiones virales';
  const HISTORY_KEY = 'reels-viral-history-v1';
  const PREFS_KEY = 'reels-viral-prefs-v1';
  const INBOX_KEY = 'reels-viral-inbox-v1';
  let inboxPending = false;
  const st = { videos: [], current: null, rewrite: null, busy: false };

  const fmtNum = n => {
    const v = Number(n) || 0;
    if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace('.0', '') + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(v >= 1e4 ? 0 : 1).replace('.0', '') + 'k';
    return String(v);
  };
  const fmtTime = s => { const n = Math.max(0, Math.round(Number(s) || 0)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
  const SOURCE_LABEL = {
    subtitulos: '📝 Subtítulos del creador (exacto)',
    'subtitulos-auto': '🤖 Subtítulos automáticos',
    'subtitulos-auto-traducidos': '🌐 Subtítulos automáticos traducidos',
    'audio-ia': '🎧 Audio transcrito con IA'
  };

  async function api(action, body) {
    const fetcher = window.__reelsLocalApiFetch;
    // Tope de 10 min (bajar audio + transcribir con IA puede tardar): si el servidor se cuelga, el panel no queda bloqueado.
    const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(10 * 60_000) };
    const res = fetcher ? (await fetcher(`/api/agency/admin/fabrica/viral/${action}`, init)).res
      : await fetch(`/api/agency/admin/fabrica/viral/${action}`, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }

  const readJSON = (k, fb) => { try { return JSON.parse(localStorage.getItem(k) || '') ?? fb; } catch { return fb; } };
  const writeJSON = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
  };

  function saveHistory(entry) {
    const list = readJSON(HISTORY_KEY, []).filter(h => h?.video?.url !== entry.video.url);
    list.unshift({ ...entry, savedAt: new Date().toISOString() });
    let next = list.slice(0, 25);
    while (next.length > 1 && !writeJSON(HISTORY_KEY, next)) next = next.slice(0, next.length - 1);
    // Si ni una sola entrada entra (guion muy largo), la guardamos sin los segmentos con tiempos.
    if (next.length === 1 && !writeJSON(HISTORY_KEY, next)) {
      const slim = { ...next[0], transcript: { ...next[0].transcript, segments: [] } };
      if (!writeJSON(HISTORY_KEY, [slim])) toast('No hay espacio para guardar el historial en este navegador.');
    }
  }

  const css = `
  #viralDlg{width:min(1180px,calc(100% - 24px));max-height:calc(100vh - 24px);overflow:auto;padding:16px}
  #viralDlg .vx-tabs{display:flex;gap:4px;flex-wrap:wrap;margin:6px 0 10px}
  #viralDlg .vx-tabs button{padding:7px 12px;border-radius:9px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
  #viralDlg .vx-tabs button.on{background:var(--pink-soft);border-color:var(--pink)}
  #viralDlg .vx-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0}
  #viralDlg input[type=search],#viralDlg input[type=url],#viralDlg input[type=text]{flex:1;min-width:180px;background:var(--surface-2);color:var(--ink);border:1px solid var(--line-strong);border-radius:9px;padding:8px 10px;font:inherit;font-size:13px}
  #viralDlg select,#viralDlg input[type=number]{background:var(--surface-2);color:var(--ink);border:1px solid var(--line-strong);border-radius:9px;padding:7px;font:inherit;font-size:12px}
  #viralDlg .vx-note{font-size:11.5px;color:var(--muted);line-height:1.5}
  #viralDlg .vx-status{font-size:12.5px;margin:6px 0;min-height:18px}
  #viralDlg .vx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}
  #viralDlg .vx-card{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--surface-2);display:flex;flex-direction:column}
  #viralDlg .vx-thumb{position:relative;aspect-ratio:16/10;background:#000}
  #viralDlg .vx-thumb img{width:100%;height:100%;object-fit:cover;display:block}
  #viralDlg .vx-score{position:absolute;top:6px;left:6px;background:linear-gradient(90deg,#ff2d75,#ff8a00);color:#fff;font-weight:800;font-size:11px;border-radius:8px;padding:3px 7px}
  #viralDlg .vx-dur{position:absolute;bottom:6px;right:6px;background:rgba(0,0,0,.75);color:#fff;font-size:10.5px;border-radius:6px;padding:2px 5px}
  #viralDlg .vx-body{padding:8px 10px;display:flex;flex-direction:column;gap:6px;flex:1}
  #viralDlg .vx-title{font-size:12.5px;font-weight:700;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  #viralDlg .vx-stats{display:flex;flex-wrap:wrap;gap:4px}
  #viralDlg .vx-chip{font-size:10.5px;border:1px solid var(--line);border-radius:999px;padding:2px 7px;color:var(--muted)}
  #viralDlg .vx-chip.hot{color:#ff8a00;border-color:#ff8a0066}
  #viralDlg .vx-actions{display:flex;gap:5px;margin-top:auto}
  #viralDlg .vx-actions button,#viralDlg .vx-actions a{flex:1;font-size:11.5px;padding:6px 8px;text-align:center;text-decoration:none}
  #viralDlg .vx-panel{border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--surface-2);margin-top:10px}
  #viralDlg .vx-panel h4{margin:0 0 8px;font-size:14px}
  #viralDlg .vx-script{max-height:340px;overflow:auto;font-size:13px;line-height:1.6;white-space:pre-wrap;background:var(--surface,#11131a);border-radius:10px;padding:10px;border:1px solid var(--line)}
  #viralDlg .vx-script .t{color:var(--pink);font-family:ui-monospace,monospace;font-size:11px;margin-right:6px}
  #viralDlg .vx-two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  @media (max-width:820px){#viralDlg .vx-two{grid-template-columns:1fr}}
  #viralDlg .vx-list{margin:4px 0 0 18px;padding:0;font-size:12.5px;line-height:1.55}
  #viralDlg .vx-vs{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px;margin-top:8px}
  #viralDlg .vx-vcard{border:1px solid var(--line-strong);border-radius:12px;padding:10px;background:var(--surface,#11131a);display:flex;flex-direction:column;gap:6px;font-size:12.5px;line-height:1.45}
  #viralDlg .vx-vcard b.k{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin-top:2px}
  #viralDlg .vx-vcard .hook{font-size:15px;font-weight:800}
  #viralDlg .vx-foot{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;margin-top:10px}
  #viralDlg .vx-hist{display:flex;flex-direction:column;gap:6px}
  #viralDlg .vx-hrow{display:flex;gap:8px;align-items:center;border:1px solid var(--line);border-radius:10px;padding:6px 8px;font-size:12.5px}
  #viralDlg .vx-hrow span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  `;

  function build() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const prefs = readJSON(PREFS_KEY, {});
    const dlg = document.createElement('dialog');
    dlg.id = 'viralDlg';
    dlg.className = 'modal';
    dlg.innerHTML = `
      <div class="modal-head"><h3>🔥 Extractor de guiones virales</h3><button id="vxClose" type="button" class="icon-btn" aria-label="Cerrar">×</button></div>
      <div class="vx-note">Encontrá videos que ya explotaron, sacá su guion completo y rehacelo con tu contenido: mismo tema y misma estructura, otras palabras.</div>
      <div class="vx-tabs" id="vxTabs">
        <button type="button" data-t="search" class="on">🔎 Buscar virales</button>
        <button type="button" data-t="link">🔗 Pegar enlace</button>
        <button type="button" data-t="history">🗂 Extraídos</button>
      </div>
      <section data-pane="search">
        <div class="vx-bar">
          <input id="vxQuery" type="search" placeholder="Tema (ej.: productividad, trading, recetas fáciles) o enlace de un perfil (@canal, TikTok, IG)" />
          <select id="vxPeriod" title="Publicados">
            <option value="semana">Esta semana</option><option value="mes" selected>Este mes</option><option value="anio">Este año</option><option value="hoy">Hoy</option><option value="todo">Siempre</option>
          </select>
          <label class="vx-note" style="display:flex;gap:4px;align-items:center"><input id="vxShorts" type="checkbox" checked /> Solo cortos</label>
          <button id="vxSearch" type="button" class="primary-btn">🔎 Buscar</button>
        </div>
        <div class="vx-note">Orden por <b>puntaje viral</b>: vistas, vistas por día, engagement y <b>outlier</b> (cuántas veces supera la media del grupo o del perfil). Con un perfil, los outliers son sus temas que explotaron.</div>
      </section>
      <section data-pane="link" hidden>
        <div class="vx-bar">
          <input id="vxUrl" type="url" placeholder="Pegá el enlace (YouTube, Shorts, TikTok, Instagram Reels, X, Facebook…)" />
          <button id="vxExtractUrl" type="button" class="primary-btn">📜 Extraer guion completo</button>
        </div>
        <div class="vx-note">Primero prueba con los subtítulos del video (exactos y gratis). Si no tiene, baja solo el audio y lo transcribe con IA (Gemini).</div>
      </section>
      <section data-pane="history" hidden><div id="vxHistory" class="vx-hist"></div></section>
      <div id="vxStatus" class="vx-status"></div>
      <div id="vxGrid" class="vx-grid"></div>
      <div id="vxScriptBox" hidden></div>
      <div id="vxRewriteBox" class="vx-panel" hidden>
        <h4>✨ Crear guiones virales con tu contenido</h4>
        <div class="vx-bar">
          <input id="vxNiche" type="text" placeholder="Tu nicho/tema (ej.: trading para principiantes)" value="${esc(prefs.niche || window.__reelsClientTopic || '')}" />
          <input id="vxBrand" type="text" placeholder="Tu marca o cuenta (opcional)" value="${esc(prefs.brand || '')}" />
        </div>
        <div class="vx-bar">
          <input id="vxTone" type="text" placeholder="Tono (ej.: cercano, directo, humor)" value="${esc(prefs.tone || '')}" />
          <label class="vx-note">Cantidad <input id="vxCount" type="number" min="1" max="6" value="${Number(prefs.count) || 3}" style="width:56px" /></label>
          <button id="vxRewrite" type="button" class="primary-btn">✨ Analizar y crear guiones virales</button>
        </div>
        <div id="vxAnalysis"></div>
        <div id="vxScripts" class="vx-vs"></div>
        <div id="vxScriptsFoot" class="vx-foot" hidden>
          <button id="vxSaveAll" type="button" class="secondary-btn">💾 Guardar todos en ${esc(LIST_LABEL)}</button>
          <button id="vxSendAll" type="button" class="primary-btn">🎬 Mandar todos a la lista de reels</button>
        </div>
      </div>`;
    document.body.appendChild(dlg);

    $('vxClose').onclick = () => dlg.close();
    $('vxTabs').addEventListener('click', e => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      dlg.querySelectorAll('#vxTabs button').forEach(x => x.classList.toggle('on', x === b));
      dlg.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== b.dataset.t; });
      if (b.dataset.t === 'history') renderHistory();
    });
    $('vxSearch').onclick = doSearch;
    $('vxQuery').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
    $('vxExtractUrl').onclick = () => doExtract($('vxUrl').value);
    $('vxUrl').addEventListener('keydown', e => { if (e.key === 'Enter') doExtract($('vxUrl').value); });
    $('vxGrid').addEventListener('click', e => {
      const b = e.target.closest('[data-extract]');
      if (b) doExtract(b.dataset.extract);
    });
    $('vxRewrite').onclick = doRewrite;
    $('vxSaveAll').onclick = () => saveScripts(st.rewrite?.items || []);
    $('vxSendAll').onclick = () => sendToReels(st.rewrite?.items || []);
    $('vxScripts').addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const item = st.rewrite?.items?.[Number(b.dataset.i)];
      if (!item) return;
      if (b.dataset.act === 'save') saveScripts([item]);
      if (b.dataset.act === 'send') sendToReels([item]);
      if (b.dataset.act === 'copy') copyText(scriptToText(item));
    });
    $('vxHistory').addEventListener('click', e => {
      const b = e.target.closest('[data-h]');
      if (!b) return;
      const h = readJSON(HISTORY_KEY, [])[Number(b.dataset.h)];
      if (!h) return;
      if (b.dataset.act !== 'del' && (!h.video || !h.transcript)) return toast('Esa entrada del historial está dañada; borrala.');
      if (b.dataset.act === 'del') {
        const list = readJSON(HISTORY_KEY, []); list.splice(Number(b.dataset.h), 1); writeJSON(HISTORY_KEY, list); renderHistory(); return;
      }
      st.current = { video: h.video, transcript: h.transcript };
      st.rewrite = h.rewrite || null;
      renderScript();
      if (st.rewrite) renderRewrite();
    });
    return dlg;
  }

  function setStatus(msg, busy = false) {
    st.busy = busy;
    $('vxStatus').innerHTML = msg ? `${busy ? '⏳ ' : ''}${msg}` : '';
    ['vxSearch', 'vxExtractUrl', 'vxRewrite'].forEach(id => { const el = $(id); if (el) el.disabled = busy; });
  }

  async function doSearch() {
    if (st.busy) return;
    const q = $('vxQuery').value.trim();
    if (!q) return toast('Escribí un tema o pegá el enlace de un perfil.');
    const isProfile = /^https?:\/\//i.test(q);
    setStatus(isProfile ? 'Leyendo los videos del perfil y buscando los que explotaron…' : 'Buscando videos virales (unos 20-40 s)…', true);
    $('vxGrid').innerHTML = '';
    try {
      const data = await api('search', { query: isProfile ? '' : q, profileUrl: isProfile ? q : '', period: $('vxPeriod').value, shortsOnly: $('vxShorts').checked, limit: 15 });
      st.videos = data.videos || [];
      renderGrid();
      setStatus(st.videos.length ? `✅ ${st.videos.length} videos ordenados por puntaje viral. Tocá <b>📜 Extraer guion</b> en el que te guste.` : 'No encontré videos. Probá otro tema o período.');
    } catch (err) {
      setStatus(`❌ ${esc(err.message)}`);
    }
  }

  function renderGrid() {
    $('vxGrid').innerHTML = st.videos.map(v => `
      <div class="vx-card">
        <div class="vx-thumb">${v.thumbnail ? `<img loading="lazy" src="${esc(v.thumbnail)}" alt="">` : ''}
          <span class="vx-score">🔥 ${v.viralScore ?? '–'}</span>${v.duration ? `<span class="vx-dur">${fmtTime(v.duration)}</span>` : ''}</div>
        <div class="vx-body">
          <div class="vx-title" title="${esc(v.title)}">${esc(v.title)}</div>
          <div class="vx-note">${esc(v.channel)}${v.uploadDate ? ` · ${esc(v.uploadDate)}` : ''}</div>
          <div class="vx-stats">
            <span class="vx-chip">👁 ${fmtNum(v.views)}</span>
            ${v.viewsPerDay != null ? `<span class="vx-chip ${v.viewsPerDay > 10000 ? 'hot' : ''}">⚡ ${fmtNum(v.viewsPerDay)}/día</span>` : ''}
            ${v.engagement != null ? `<span class="vx-chip ${v.engagement > 5 ? 'hot' : ''}">❤️ ${v.engagement}%</span>` : ''}
            ${v.outlier ? `<span class="vx-chip ${v.outlier >= 3 ? 'hot' : ''}" title="Vistas comparadas con la media del grupo">📈 x${v.outlier}</span>` : ''}
          </div>
          <div class="vx-actions">
            <button type="button" class="primary-btn" data-extract="${esc(v.url)}">📜 Extraer guion</button>
            <a class="secondary-btn" href="${esc(v.url)}" target="_blank" rel="noopener">↗ Ver</a>
          </div>
        </div>
      </div>`).join('');
  }

  async function doExtract(url) {
    if (st.busy) return;
    url = String(url || '').trim();
    if (!/^https?:\/\//i.test(url)) return toast('Pegá un enlace válido.');
    setStatus('Extrayendo el guion completo (subtítulos o audio con IA; puede tardar 1-2 min en videos largos)…', true);
    try {
      const data = await api('extract', { url, preferLang: 'es' });
      st.current = { video: data.video, transcript: data.transcript };
      st.rewrite = null;
      saveHistory(st.current);
      renderScript();
      setStatus(`✅ Guion extraído: ${data.transcript.words || 0} palabras.`);
    } catch (err) {
      setStatus(`❌ ${esc(err.message)}`);
    }
  }

  function transcriptToText(tr, withTimes = true) {
    return (tr?.segments || []).map(s => (withTimes ? `[${fmtTime(s.start)}] ` : '') + s.text).join('\n') || tr?.text || '';
  }

  function renderScript() {
    const { video: v, transcript: tr } = st.current || {};
    if (!v) return;
    const box = $('vxScriptBox');
    box.hidden = false;
    box.innerHTML = `
      <div class="vx-panel">
        <h4>📜 Guion de: ${esc(v.title)}</h4>
        <div class="vx-stats" style="margin-bottom:8px">
          <span class="vx-chip">${esc(SOURCE_LABEL[tr.source] || tr.source)}</span>
          <span class="vx-chip">👁 ${fmtNum(v.views)}</span>
          ${v.viewsPerDay != null ? `<span class="vx-chip">⚡ ${fmtNum(v.viewsPerDay)}/día</span>` : ''}
          ${v.engagement != null ? `<span class="vx-chip">❤️ ${v.engagement}%</span>` : ''}
          ${v.duration ? `<span class="vx-chip">⏱ ${fmtTime(v.duration)}</span>` : ''}
          <span class="vx-chip">🗣 ${tr.words || 0} palabras${tr.wordsPerSecond ? ` · ${tr.wordsPerSecond}/s` : ''}</span>
          <a class="vx-chip" href="${esc(v.url)}" target="_blank" rel="noopener">↗ ${esc(v.channel || 'ver video')}</a>
        </div>
        <div class="vx-script">${(tr.segments || []).length
          ? tr.segments.map(s => `<div><span class="t">${fmtTime(s.start)}</span>${esc(s.text)}</div>`).join('')
          : esc(tr.text || '(El video no tiene voz: se usará el título y la descripción para el análisis.)')}</div>
        <div class="vx-foot">
          <button type="button" class="secondary-btn" id="vxCopyScript">📋 Copiar guion</button>
          <button type="button" class="secondary-btn" id="vxCopyPlain">📋 Copiar sin tiempos</button>
          <button type="button" class="secondary-btn" id="vxDownloadScript">⬇️ Descargar .txt</button>
        </div>
      </div>`;
    $('vxCopyScript').onclick = () => copyText(transcriptToText(tr, true));
    $('vxCopyPlain').onclick = () => copyText(transcriptToText(tr, false));
    $('vxDownloadScript').onclick = () => downloadTxt(`guion-${(v.title || 'video').slice(0, 40).replace(/[^\w\-áéíóúñ ]+/gi, '').trim().replace(/\s+/g, '-')}.txt`,
      `${v.title}\n${v.url}\n${fmtNum(v.views)} vistas · ${v.channel || ''}\nFuente: ${SOURCE_LABEL[tr.source] || tr.source}\n\n${transcriptToText(tr, true)}\n`);
    $('vxRewriteBox').hidden = false;
    $('vxAnalysis').innerHTML = '';
    $('vxScripts').innerHTML = '';
    $('vxScriptsFoot').hidden = true;
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function doRewrite() {
    if (st.busy || !st.current) return;
    const snapshot = st.current;
    const prefs = { niche: $('vxNiche').value.trim(), brand: $('vxBrand').value.trim(), tone: $('vxTone').value.trim(), count: Math.min(6, Math.max(1, Number($('vxCount').value) || 3)) };
    writeJSON(PREFS_KEY, prefs);
    setStatus('La IA está analizando por qué es viral y escribiendo tus guiones…', true);
    try {
      const data = await api('rewrite', { video: snapshot.video, transcript: snapshot.transcript, ...prefs });
      const rewrite = { analysis: data.analysis, viralScripts: data.viralScripts, items: data.items };
      saveHistory({ ...snapshot, rewrite });
      if (st.current === snapshot) {
        st.rewrite = rewrite;
        renderRewrite();
        setStatus(`✅ ${data.items.length} guiones virales listos. Guardalos en ${esc(LIST_LABEL)} o mandalos a la lista de reels.`);
      } else {
        setStatus('✅ Guiones listos y guardados en Extraídos.');
      }
    } catch (err) {
      setStatus(`❌ ${esc(err.message)}`);
    }
  }

  const li = arr => (Array.isArray(arr) && arr.length ? `<ul class="vx-list">${arr.map(x => `<li>${esc(typeof x === 'string' ? x : JSON.stringify(x))}</li>`).join('')}</ul>` : '');

  function renderRewrite() {
    const a = st.rewrite?.analysis || {};
    $('vxRewriteBox').hidden = false;
    $('vxAnalysis').innerHTML = `
      <div class="vx-two">
        <div class="vx-panel" style="margin-top:0">
          <h4>🧠 Por qué es viral</h4>
          ${a.summary ? `<div><b>De qué trata:</b> ${esc(a.summary)}</div>` : ''}
          ${a.hook ? `<div style="margin-top:4px"><b>Gancho:</b> “${esc(a.hook)}” <span class="vx-chip">${esc(a.hookType || '')}</span></div>` : ''}
          ${a.emotion ? `<div style="margin-top:4px"><b>Emoción:</b> ${esc(a.emotion)}</div>` : ''}
          ${a.cta ? `<div style="margin-top:4px"><b>CTA:</b> ${esc(a.cta)}</div>` : ''}
          ${a.pacing ? `<div style="margin-top:4px"><b>Ritmo:</b> ${esc(a.pacing)}</div>` : ''}
          ${li(a.whyViral)}
        </div>
        <div class="vx-panel" style="margin-top:0">
          <h4>🧩 Estructura y fórmula</h4>
          ${a.formula ? `<div class="vx-script" style="max-height:none;margin-bottom:6px">${esc(a.formula)}</div>` : ''}
          ${Array.isArray(a.structure) ? `<ul class="vx-list">${a.structure.filter(p => p && typeof p === 'object').map(p => `<li><b>${esc(p.part)}</b> <span class="vx-note">${esc(p.from || '')}${p.to ? '–' + esc(p.to) : ''}</span>: ${esc(p.summary || '')}${p.purpose ? ` <i class="vx-note">(${esc(p.purpose)})</i>` : ''}</li>`).join('')}</ul>` : ''}
          ${a.retentionTricks?.length ? `<div style="margin-top:6px"><b>Trucos de retención:</b></div>${li(a.retentionTricks)}` : ''}
        </div>
      </div>`;
    const field = (k, v) => v ? `<div><b class="k">${k}</b>${esc(v).replace(/\n/g, '<br>')}</div>` : '';
    $('vxScripts').innerHTML = (st.rewrite?.viralScripts || []).map((s, i) => `
      <div class="vx-vcard">
        <div class="vx-note">🔥 Guion viral ${i + 1}${s.title ? ` · ${esc(s.title)}` : ''}${s.duration ? ` · ~${esc(s.duration)} s` : ''}</div>
        <div class="hook">${esc(s.hook)}</div>
        ${field('Gancho 2', s.hook2)}${field('Problema', s.problem)}${field('Desarrollo', s.development)}${field('Revelación', s.reveal)}${field('CTA', s.cta)}
        ${field('Voz en off completa', s.voiceover)}${field('Portada', s.coverText)}${field('Descripción', s.description)}${field('Hashtags', s.hashtags)}
        <div class="vx-actions">
          <button type="button" class="secondary-btn" data-act="copy" data-i="${i}">📋</button>
          <button type="button" class="secondary-btn" data-act="save" data-i="${i}">💾 Guardar</button>
          <button type="button" class="primary-btn" data-act="send" data-i="${i}">🎬 A reels</button>
        </div>
      </div>`).join('');
    $('vxScriptsFoot').hidden = !(st.rewrite?.items || []).length;
  }

  function scriptToText(s) {
    return [`GANCHO: ${s.hook}`, s.hook2 && `GANCHO 2: ${s.hook2}`, s.problem && `PROBLEMA: ${s.problem}`, s.development && `DESARROLLO: ${s.development}`,
      s.reveal && `REVELACIÓN: ${s.reveal}`, s.cta && `CTA: ${s.cta}`, s.voiceover && `\nVOZ EN OFF:\n${s.voiceover}`, s.description && `\nDESCRIPCIÓN:\n${s.description}`, s.hashtags]
      .filter(Boolean).join('\n');
  }

  function saveScripts(items) {
    if (!items.length) return;
    let added = items.length;
    if (window.ReelsIdeaLibrary?.appendToList) added = window.ReelsIdeaLibrary.appendToList({ id: LIST_ID, label: LIST_LABEL, source: 'viral', items });
    window.__reelsSyncDb?.pushScriptsToDb?.({ listId: LIST_ID, label: LIST_LABEL, source: 'viral', items }).catch(() => {});
    toast(added ? `💾 ${added} guion(es) guardados en ${LIST_LABEL}` : 'Esos guiones ya estaban guardados.');
  }

  function sendToReels(items) {
    if (!items.length) return;
    saveScripts(items);
    const loadRows = window.ReelsFactory?.loadRows;
    if (typeof loadRows !== 'function') return toast('No encontré la lista de reels. Usá la lista 🔥 Guiones virales desde Guiones.');
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const current = Array.isArray(window.ReelStudio?.state?.rows) ? window.ReelStudio.state.rows : [];
    const seen = new Set(current.map(r => norm(r?.hook)));
    const fresh = items.filter(it => {
      const k = norm(it?.hook);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    if (!fresh.length) return toast('Esos guiones ya están en la lista de reels.');
    loadRows([...current, ...fresh]);
    toast(`🎬 ${fresh.length} guion(es) sumados a la lista de reels`);
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); toast('📋 Copiado'); }
    catch { toast('No se pudo copiar (permiso del navegador).'); }
  }

  function downloadTxt(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function renderHistory() {
    const list = readJSON(HISTORY_KEY, []);
    $('vxHistory').innerHTML = list.length ? list.map((h, i) => `
      <div class="vx-hrow">
        <span title="${esc(h.video?.title)}">${h.rewrite ? '🔥' : '📜'} ${esc(h.video?.title || h.video?.url)} <i class="vx-note">· ${fmtNum(h.video?.views)} vistas · ${esc((h.savedAt || '').slice(0, 10))}</i></span>
        <button type="button" class="secondary-btn" data-h="${i}" data-act="open">Abrir</button>
        <button type="button" class="icon-btn" data-h="${i}" data-act="del" aria-label="Borrar">×</button>
      </div>`).join('') : '<div class="vx-note">Todavía no extrajiste guiones.</div>';
  }

  function drainInbox() {
    if (inboxPending) return;
    const raw = readJSON(INBOX_KEY, []);
    if (!Array.isArray(raw) || !raw.length) return;
    inboxPending = true;
    let tries = 0;
    const attempt = () => {
      if (typeof window.ReelsFactory?.loadRows !== 'function') {
        if (++tries < 40) return setTimeout(attempt, 500);
        inboxPending = false;
        return;
      }
      const stored = readJSON(INBOX_KEY, []);
      const items = (Array.isArray(stored) ? stored : []).filter(it => typeof it?.hook === 'string' && it.hook.trim());
      localStorage.removeItem(INBOX_KEY);
      inboxPending = false;
      if (!items.length) return;
      sendToReels(items);
      toast('🔥 Guion viral cargado desde el panel');
    };
    attempt();
  }

  function install() {
    if ($('openViralBtn')) return;
    const toolsPanel = document.getElementById('toolsMenuPanel');
    const anchor = document.querySelector('.quick-video-actions .upload-cta-btn');
    if (!toolsPanel && !anchor) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'openViralBtn';
    btn.className = toolsPanel ? 'dropdown-item' : 'secondary-btn';
    if (toolsPanel) btn.setAttribute('role', 'menuitem');
    btn.title = 'Buscar videos virales, extraer su guion completo y rehacerlo con tu contenido';
    btn.textContent = '🔥 Extractor de guiones virales';
    let dlg = null;
    btn.onclick = () => {
      document.getElementById('toolsMenuDropdown')?.removeAttribute('open');
      dlg = dlg || build();
      dlg.showModal();
      setTimeout(() => $('vxQuery')?.focus(), 50);
    };
    if (toolsPanel) toolsPanel.prepend(btn);
    else anchor.insertAdjacentElement('afterend', btn);
  }
  window.ReelsViralExtractor = { open: () => { install(); $('openViralBtn')?.click(); }, drainInbox };
  window.addEventListener('storage', e => { if (e.key === INBOX_KEY && e.newValue) drainInbox(); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { install(); drainInbox(); });
  else { install(); drainInbox(); }
})();
