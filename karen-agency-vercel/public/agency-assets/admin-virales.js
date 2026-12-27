// 🔥 Virales del nicho: lo que se está viralizando en el nicho de cada cliente.
// El bot del puente (viral-hunter.mjs) busca una vez por día sin IA; acá se ve la lista, se extrae el guion con el
// Extractor de guiones virales (/fabrica/viral/extract y /rewrite) y con un click se manda a crear el reel
// (cola de creación con un video sin usar del cliente) y se abre la Fábrica para verlo.
// Se dibuja en dos lugares: la pestaña «🔥 Virales» de la ficha del cliente (admin-design.js → KSVirales.mount) y el popup de la barra
// de arriba (#topViralesBtn), que deja elegir cualquier cliente.
// Rutas: /api/agency/admin/virales[/run|/config|/feedback|/create-reel]. Todo pasa por la PC (puente).
(function () {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const g = (fn) => { try { return fn(); } catch { return undefined; } };
  const toast = (m) => { const t = g(() => showToast); if (typeof t === 'function') t(m); else console.log(m); };
  const api = (p, opts = {}) => apiAdmin(p, opts, true);
  const post = (p, body, method = 'POST') => api(p, { method, body: JSON.stringify(body || {}) });
  const clients = () => g(() => overviewData.clients) || [];
  const activeId = () => g(() => currentClient()?.id) || '';
  const INBOX_KEY = 'reels-viral-inbox-v1';
  const fmt = (n) => { const v = Number(n) || 0; return v >= 1e6 ? `${(v / 1e6).toFixed(1).replace('.0', '')}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1).replace('.0', '')}k` : String(v); };
  const ago = (iso) => { const d = (Date.now() - Date.parse(iso || 0)) / 86_400_000; return !iso || !Number.isFinite(d) ? '' : d < 1 ? 'hoy' : d < 2 ? 'ayer' : `hace ${Math.floor(d)} días`; };
  const when = (iso) => iso ? new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'nunca';
  const KIND = { reel: '🎬 Reel', post: '🖼 Post', carrusel: '🗂 Carrusel' };
  const S = { dlg: null, inline: null, root: null, mode: 'inline', cid: '', niche: '', data: null, filter: 'all', sort: 'score', edit: false, busy: false, current: null, rewrite: null, poll: null };

  const css = `
  #ksVirales{max-width:1180px;width:96vw;max-height:94vh;padding:18px;background:var(--ks-card);color:var(--ks-text);border:1px solid rgba(255,138,0,.35);border-radius:16px}
  .ks-vr .vr-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}
  .ks-vr select,.ks-vr input[type=text],.ks-vr textarea{background:rgba(var(--ks-ink-rgb),.05);color:var(--ks-text);border:1px solid rgba(var(--ks-ink-rgb),.16);border-radius:9px;padding:7px 10px;font:inherit;font-size:13px}
  .ks-vr textarea{width:100%;min-height:60px;resize:vertical}
  .ks-vr .vr-btn{height:32px;padding:0 11px;border-radius:9px;border:1px solid rgba(var(--ks-ink-rgb),.16);background:var(--ks-card);color:var(--ks-text);font-weight:600;font-size:12.5px;cursor:pointer;white-space:nowrap}
  .ks-vr .vr-hot{border:0;background:linear-gradient(90deg,#ff2d75,#ff8a00);color:#fff}
  .ks-vr .vr-btn:disabled{opacity:.5;cursor:wait}
  .ks-vr .vr-note{font-size:12px;opacity:.72;line-height:1.5}
  .ks-vr .vr-warn{font-size:12.5px;line-height:1.5;border:1px solid rgba(245,185,66,.45);background:rgba(245,185,66,.1);border-radius:10px;padding:8px 10px;margin:6px 0}
  .ks-vr .vr-tabs button.on{background:rgba(255,138,0,.18);border-color:#ff8a00}
  .ks-vr .vr-box{border:1px solid rgba(var(--ks-ink-rgb),.12);border-radius:12px;padding:12px;margin-top:12px;background:rgba(var(--ks-ink-rgb),.03)}
  .ks-vr .vr-box > h4{margin:0 0 8px;font-size:14px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
  .ks-vr .vr-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;margin-top:8px}
  .ks-vr .vr-step{border:1px solid rgba(var(--ks-ink-rgb),.12);border-radius:10px;padding:9px 10px;font-size:12.5px;line-height:1.45}
  .ks-vr .vr-step > b{display:block;margin-bottom:3px}
  .ks-vr .vr-group{margin:6px 0 10px}
  .ks-vr .vr-group > span{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;opacity:.6;font-weight:700;margin-bottom:5px}
  .ks-vr .vr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;margin-top:8px}
  .ks-vr .vr-card{border:1px solid rgba(var(--ks-ink-rgb),.12);border-radius:12px;overflow:hidden;display:flex;flex-direction:column;background:rgba(var(--ks-ink-rgb),.03)}
  .ks-vr .vr-thumb{position:relative;aspect-ratio:4/5;background:linear-gradient(135deg,#2b1430,#40210c);display:flex;align-items:flex-end}
  .ks-vr .vr-thumb img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .ks-vr .vr-thumb .cap{position:relative;padding:10px;font-size:12px;line-height:1.35;color:#fff;max-height:100%;overflow:hidden}
  .ks-vr .vr-score{position:absolute;top:6px;left:6px;z-index:1;background:linear-gradient(90deg,#ff2d75,#ff8a00);color:#fff;font-weight:800;font-size:11px;border-radius:8px;padding:3px 7px}
  .ks-vr .vr-kind{position:absolute;top:6px;right:6px;z-index:1;background:rgba(0,0,0,.7);color:#fff;font-size:10.5px;border-radius:7px;padding:3px 6px}
  .ks-vr .vr-body{padding:8px 10px;display:flex;flex-direction:column;gap:6px;flex:1;font-size:12.5px}
  .ks-vr .vr-chips{display:flex;flex-wrap:wrap;gap:5px}
  .ks-vr .vr-chip{font-size:11px;border:1px solid rgba(var(--ks-ink-rgb),.14);border-radius:999px;padding:3px 8px;opacity:.88;color:inherit;text-decoration:none;display:inline-flex;gap:4px;align-items:center}
  .ks-vr a.vr-chip:hover{border-color:#ff8a00;opacity:1}
  .ks-vr .vr-chip.hot{color:#ff8a00;border-color:#ff8a0066;opacity:1}
  .ks-vr .vr-chip.dim{opacity:.5}
  .ks-vr .vr-acts{display:flex;gap:5px;flex-wrap:wrap;margin-top:auto}
  .ks-vr .vr-acts .vr-btn{flex:1;min-width:0;padding:0 6px;font-size:11.5px}
  .ks-vr .vr-script{max-height:240px;overflow:auto;white-space:pre-wrap;font-size:12.5px;line-height:1.55;background:rgba(var(--ks-ink-rgb),.05);border-radius:10px;padding:10px}
  .ks-vr .vr-scripts{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:10px;margin-top:8px}
  .ks-vr .vr-sc{border:1px solid rgba(var(--ks-ink-rgb),.16);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:6px;font-size:12.5px;line-height:1.45}
  .ks-vr .vr-sc .hook{font-size:15px;font-weight:800}
  .ks-vr .vr-sc b.k{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;opacity:.6}`;

  function addCss() {
    if (document.getElementById('ksViralesCss')) return;
    const st = document.createElement('style');
    st.id = 'ksViralesCss';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function bindRoot(el) {
    if (el.dataset.vrBound) return;
    el.dataset.vrBound = '1';
    el.classList.add('ks-vr');
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
  }

  function dialog() {
    if (S.dlg) return S.dlg;
    addCss();
    const d = document.createElement('dialog');
    d.id = 'ksVirales';
    bindRoot(d);
    d.addEventListener('close', () => { clearInterval(S.poll); S.poll = null; mountInline(); });
    document.body.appendChild(d);
    S.dlg = d;
    return d;
  }

  async function load() {
    const view = `${S.mode}|${S.cid}`;
    try {
      const q = new URLSearchParams(S.cid ? { clientId: S.cid, ...(S.niche ? { niche: S.niche } : {}) } : { niche: S.niche });
      const res = await api(`/api/agency/admin/virales?${q}`);
      if (!res?.success) throw new Error(res?.error || 'No se pudo leer Virales');
      S.data = res;
      S.niche = res.niche || S.niche;
    } catch (err) { S.data = { error: err.message || String(err) }; }
    if (view !== `${S.mode}|${S.cid}`) return; // se cambió de cliente o de vista mientras cargaba
    paint();
    // Mientras el bot busca, se refresca solo
    clearInterval(S.poll);
    if (S.data?.running) S.poll = setInterval(load, 8000);
  }

  function itemsShown() {
    let items = [...(S.data?.entry?.items || [])];
    if (S.filter === 'reel') items = items.filter(i => i.kind === 'reel');
    if (S.filter === 'feed') items = items.filter(i => i.kind !== 'reel');
    if (S.sort === 'new') items.sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    else items.sort((a, b) => (Number(b.viralScore) || 0) - (Number(a.viralScore) || 0));
    return items;
  }

  function card(it) {
    const chips = [
      it.views ? `<span class="vr-chip" title="Vistas">👁 ${fmt(it.views)}</span>` : '',
      it.likes ? `<span class="vr-chip" title="Me gusta">❤️ ${fmt(it.likes)}</span>` : '',
      it.comments ? `<span class="vr-chip" title="Comentarios">💬 ${fmt(it.comments)}</span>` : '',
      it.outlier ? `<span class="vr-chip ${it.outlier >= 3 ? 'hot' : ''}" title="Cuántas veces más que lo normal de esa cuenta">📈 x${esc(it.outlier >= 10 ? Math.round(it.outlier) : it.outlier)}</span>` : '',
      it.publishedAt ? `<span class="vr-chip">🕒 ${esc(ago(it.publishedAt))}</span>` : ''
    ].join('');
    const isIg = it.platform === 'instagram';
    const who = it.account ? (isIg ? `<a href="https://www.instagram.com/${encodeURIComponent(it.account)}/" target="_blank" rel="noopener" style="color:inherit;font-weight:700">@${esc(it.account)}</a>` : `<b>${esc(it.account)}</b>`) : '';
    const from = isIg ? (String(it.source || '').startsWith('#') ? esc(it.source) : 'Instagram') : 'YouTube Shorts';
    const done = it.feedback === 'create' ? '<span class="vr-chip hot">✅ reel creado</span>' : it.feedback === 'extract' ? '<span class="vr-chip">📜 extraído</span>' : '';
    return `<div class="vr-card">
      <div class="vr-thumb">${it.thumbnail ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(it.thumbnail)}" alt="" onerror="this.remove()">` : ''}
        <span class="vr-score" title="Qué tan viral es (0-100)">🔥 ${esc(it.viralScore)}</span><span class="vr-kind">${KIND[it.kind] || esc(it.kind)}</span>
        ${it.thumbnail ? '' : `<div class="cap">${esc(String(it.caption || '').slice(0, 220))}</div>`}</div>
      <div class="vr-body">
        <div>${who} <span class="vr-note">· ${from}</span> ${done}</div>
        ${it.thumbnail && it.caption ? `<div class="vr-note" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden" title="${esc(it.caption)}">${esc(it.caption)}</div>` : ''}
        <div class="vr-chips">${chips}</div>
        <div class="vr-acts">
          <button class="vr-btn vr-hot" style="flex:1 1 100%" data-va="quick" data-id="${esc(it.id)}" title="Extrae el guion, escribe uno con el contenido del cliente y lo manda a crear con un video suyo">⚡ Reel en 1 click</button>
          <button class="vr-btn" data-va="extract" data-id="${esc(it.id)}" title="Ver el guion y elegir entre 3 versiones">${it.kind === 'reel' ? '📜 Ver guion' : '📝 Usar texto'}</button>
          <a class="vr-btn" style="display:flex;align-items:center;justify-content:center;text-decoration:none;flex:0 0 34px" href="${esc(it.url)}" target="_blank" rel="noopener" title="Ver el original">↗</a>
          <button class="vr-btn" style="flex:0 0 34px" data-va="hide" data-id="${esc(it.id)}" title="No me sirve (el bot aprende)">🙈</button>
        </div>
      </div>
    </div>`;
  }

  function howTo(open) {
    return `<details class="vr-box" ${open ? 'open' : ''}><summary style="cursor:pointer;font-weight:700">❓ Cómo se usa</summary>
      <div class="vr-steps">
        <div class="vr-step"><b>1 · El bot busca solo</b>Todos los días a la mañana trae los reels y posts que más están funcionando en el nicho: de las cuentas de referencia de Instagram y de YouTube Shorts.</div>
        <div class="vr-step"><b>2 · Elegís uno</b>Tocá <b>⚡ Reel en 1 click</b>: saca el guion del viral, lo reescribe con el contenido del cliente (sin copiar) y lo manda a crear con un video suyo sin usar.</div>
        <div class="vr-step"><b>3 · Lo ves en la Fábrica</b>Te llevo a la Fábrica de Reels → Producidos. En unos minutos aparece el reel listo para revisar.</div>
        <div class="vr-step"><b>¿Querés elegir el guion?</b>Usá <b>📜 Ver guion</b>: te muestra lo que dice el viral y 3 versiones para el cliente. Elegís una y tocás <b>🎬 Crear reel</b>.</div>
      </div>
      <p class="vr-note" style="margin:8px 0 0">🙈 oculta lo que no sirve y el bot aprende. Cada semana la IA renueva solas las cuentas, hashtags y búsquedas que sigue el bot.</p>
    </details>`;
  }

  function refs(e) {
    const c = e?.config || { accounts: [], hashtags: [], keywords: [], youtube: true };
    const manual = e?.manual || {};
    const w = Object.fromEntries(e?.weights || []);
    const accounts = [...c.accounts].sort((a, b) => (w[b] ?? 1) - (w[a] ?? 1));
    const acc = a => {
      const wt = w[a] ?? 1;
      const mark = wt >= 1.5 ? ' 🔥' : wt <= 0.4 ? ' 💤' : '';
      const hand = (manual.accounts || []).includes(a) ? ' ✋' : '';
      return `<a class="vr-chip ${wt >= 1.5 ? 'hot' : wt <= 0.4 ? 'dim' : ''}" href="https://www.instagram.com/${encodeURIComponent(a)}/" target="_blank" rel="noopener" title="Peso ${Number(wt).toFixed(1)}${hand ? ' · cargada a mano' : ''}">@${esc(a)}${mark}${hand}</a>`;
    };
    const empty = '<span class="vr-note">— todavía ninguna —</span>';
    const editor = S.edit ? `<div class="vr-box" style="margin-top:6px">
      <label class="vr-note">Cuentas de Instagram (separadas por coma)</label>
      <textarea data-vc="accounts">${esc(c.accounts.join(', '))}</textarea>
      <label class="vr-note">Hashtags</label><textarea data-vc="hashtags" style="min-height:40px">${esc(c.hashtags.map(t => `#${t}`).join(' , '))}</textarea>
      <label class="vr-note">Búsquedas de YouTube Shorts</label><textarea data-vc="keywords" style="min-height:40px">${esc(c.keywords.join(', '))}</textarea>
      <div class="vr-row"><label class="vr-note"><input type="checkbox" data-vc="youtube" ${c.youtube !== false ? 'checked' : ''}> Buscar también en YouTube Shorts</label>
        <button class="vr-btn vr-hot" data-va="saveCfg">💾 Guardar y buscar</button><button class="vr-btn" data-va="edit">Cancelar</button></div>
      <p class="vr-note" style="margin:0">Lo que agregás a mano queda fijo (la IA no lo saca). Lo que borrás no vuelve.</p>
    </div>` : '';
    return `<div class="vr-box">
      <h4><span>📌 A quién sigue el bot</span><span style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="vr-btn" data-va="refreshRefs" title="La IA revisa la lista y suma cuentas nuevas parecidas a las mejores">🤖 Renovar con IA</button>
        <button class="vr-btn" data-va="edit">${S.edit ? '✕ Cerrar edición' : '✏️ Editar'}</button></span></h4>
      <div class="vr-group"><span>Cuentas de Instagram (${accounts.length})</span><div class="vr-chips">${accounts.length ? accounts.map(acc).join('') : empty}</div></div>
      <div class="vr-group"><span>Hashtags (${c.hashtags.length})</span><div class="vr-chips">${c.hashtags.length ? c.hashtags.map(t => `<span class="vr-chip">#${esc(t)}</span>`).join('') : empty}</div></div>
      <div class="vr-group"><span>Búsquedas en YouTube Shorts ${c.youtube === false ? '(apagado)' : `(${c.keywords.length})`}</span><div class="vr-chips">${c.keywords.length ? c.keywords.map(k => `<span class="vr-chip ${c.youtube === false ? 'dim' : ''}">🔎 ${esc(k)}</span>`).join('') : empty}</div></div>
      ${e?.candidates?.length ? `<div class="vr-group"><span>🌱 Candidatas que va a probar</span><div class="vr-chips">${e.candidates.slice(0, 15).map(a => `<span class="vr-chip dim">@${esc(a)}</span>`).join('')}</div></div>` : ''}
      <p class="vr-note" style="margin:0">🔥 trae virales · 💤 no rinde · ✋ la cargaste vos · 🤖 última renovación con IA: ${esc(when(e?.refsRefreshedAt))}${e?.refsLog ? ` (+${e.refsLog.added?.length || 0} nuevas, −${e.refsLog.removed?.length || 0} sacadas)` : ''} · se renueva sola cada semana</p>
      ${e?.sources?.hashtagsBlocked ? '<p class="vr-note" style="margin:4px 0 0">⚠️ La app de Meta no tiene permiso para leer hashtags: el bot usa las cuentas y YouTube.</p>' : ''}
      ${editor}
    </div>`;
  }

  function insightsBox(ai) {
    if (!ai) return '';
    const chips = (arr, icon) => (Array.isArray(arr) && arr.length)
      ? `<div class="vr-chips">${arr.map(x => `<span class="vr-chip">${icon} ${esc(x)}</span>`).join('')}</div>`
      : '';
    return `<div class="vr-box" style="border-color:rgba(139,92,246,.35);background:rgba(139,92,246,.06)">
      <h4><span>🧠 Inteligencia diaria del nicho</span><span class="vr-note">Actualizado: ${esc(when(ai.updatedAt))}</span></h4>
      ${ai.trendSummary ? `<p style="margin:0 0 8px;font-size:13px;line-height:1.45">${esc(ai.trendSummary)}</p>` : ''}
      ${(ai.winningHooks || []).length ? `<div class="vr-group"><span>Ganchos que más están funcionando hoy</span>${chips(ai.winningHooks, '🔥')}</div>` : ''}
      ${(ai.nicheProblems || []).length ? `<div class="vr-group"><span>Problemáticas reales del público</span>${chips(ai.nicheProblems, '🎯')}</div>` : ''}
      ${(ai.learnedPatterns || []).length ? `<div class="vr-group"><span>Aprendizajes guardados por la IA</span>${chips(ai.learnedPatterns, '✨')}</div>` : ''}
    </div>`;
  }

  function paint() {
    const root = S.root;
    if (!root) return;
    const res = S.data || {};
    const e = res.entry;
    const items = itemsShown();
    const all = e?.items || [];
    const top = S.mode === 'dialog'
      ? `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <h3 style="margin:0">🔥 Virales del nicho</h3><button class="vr-btn" data-va="close" aria-label="Cerrar">✕</button></div>
        <div class="vr-row"><select data-vc="client" style="min-width:220px"><option value="">— Elegí un cliente —</option>${clients().map(c => `<option value="${esc(c.id)}" ${c.id === S.cid ? 'selected' : ''}>${esc(c.businessName || c.id)}${c.niche ? ` · ${esc(c.niche)}` : ''}</option>`).join('')}</select></div>`
      : '';
    const status = !S.data
      ? '<p class="vr-note">Cargando…</p>'
      : `<p class="vr-note" style="margin:0">Última búsqueda: <b>${esc(when(e?.lastRunAt))}</b> · busca sola 1 vez por día${e?.lastError ? ` · <span title="${esc(e.lastError)}">⚠️ con avisos</span>` : ''}</p>`;
    root.innerHTML = `${top}
      <div class="vr-row">
        <label class="vr-note" style="font-weight:700">Nicho</label>
        <input type="text" data-vc="niche" placeholder="Ej.: estética, gastronomía, trading" value="${esc(S.niche)}" style="flex:1;min-width:180px">
        <button class="vr-btn vr-hot" data-va="run" ${res.running ? 'disabled' : ''}>${res.running ? '⏳ Buscando… (1-3 min)' : '🔄 Buscar ahora'}</button>
      </div>
      ${res.error ? `<p class="vr-warn">❌ ${esc(res.error)}</p>` : ''}
      ${status}
      ${res.success && !res.discoveryReady ? '<div class="vr-warn">⚠️ <b>Instagram todavía no está conectado</b>, así que por ahora solo trae videos de YouTube Shorts. Para leer las cuentas de Instagram, conectá Meta (Business Discovery) en 🧲 Prospectos.</div>' : ''}
      ${e || res.error ? howTo(!all.length) : ''}
      ${e ? refs(e) : ''}
      ${e?.aiInsights ? insightsBox(e.aiInsights) : ''}
      <div class="vr-box">
        <h4><span>🎬 Virales encontrados</span>
          <select data-vc="sort" style="height:32px;padding:0 8px;width:auto;max-width:100%"><option value="score" ${S.sort === 'score' ? 'selected' : ''}>🔥 Más virales primero</option><option value="new" ${S.sort === 'new' ? 'selected' : ''}>🕒 Más nuevos primero</option></select></h4>
        <div class="vr-row vr-tabs" style="margin-top:0">
          <button class="vr-btn ${S.filter === 'all' ? 'on' : ''}" data-vf="all">Todos (${all.length})</button>
          <button class="vr-btn ${S.filter === 'reel' ? 'on' : ''}" data-vf="reel">🎬 Reels (${all.filter(i => i.kind === 'reel').length})</button>
          <button class="vr-btn ${S.filter === 'feed' ? 'on' : ''}" data-vf="feed">🖼 Feed (${all.filter(i => i.kind !== 'reel').length})</button>
        </div>
        <div class="vr-grid">${items.length ? items.map(card).join('') : `<p class="vr-note" style="grid-column:1/-1">${e ? (res.running ? '⏳ El bot está buscando, en 1-3 minutos aparecen acá.' : 'Todavía no hay virales para este nicho. Tocá <b>🔄 Buscar ahora</b>: la primera vez la IA arma las cuentas y hashtags que va a seguir el bot.') : (S.cid || S.niche ? '' : 'Elegí un cliente o escribí un nicho.')}</p>`}</div>
      </div>
      <div data-vr-work></div>`;
    paintWork();
  }

  function paintWork() {
    const box = S.root?.querySelector('[data-vr-work]');
    if (!box) return;
    const cur = S.current;
    if (!cur) { box.innerHTML = ''; return; }
    const tr = cur.transcript || {};
    const text = (tr.segments || []).length ? tr.segments.map(s => s.text).join('\n') : (tr.text || '');
    const field = (k, v) => v ? `<div><b class="k">${k}</b>${esc(v).replace(/\n/g, '<br>')}</div>` : '';
    const rw = S.rewrite;
    box.innerHTML = `<div class="vr-box">
      <h4><span>📜 Guion de ${esc(cur.item.account ? '@' + cur.item.account : 'este viral')} ${cur.fromCaption ? '<span class="vr-chip">texto de la publicación</span>' : ''}</span><button class="vr-btn" data-va="closeWork">✕</button></h4>
      <div class="vr-script">${esc(text || '(sin voz: se usa el texto de la publicación)')}</div>
      <div class="vr-row"><button class="vr-btn vr-hot" data-va="rewrite" ${S.busy ? 'disabled' : ''}>✨ Escribir 3 guiones para el cliente</button>
        <span class="vr-note">Mismo esqueleto viral, contenido propio (sin copiar).</span></div>
      ${rw ? `${rw.analysis?.formula ? `<p class="vr-note"><b>🧩 Por qué funciona:</b> ${esc(rw.analysis.formula)}</p>` : ''}
        <div class="vr-scripts">${(rw.items || []).map((s, i) => `<div class="vr-sc">
          <div class="hook">${esc(s.hook)}</div>${field('Gancho 2', s.hook2)}${field('Desarrollo', s.development)}${field('Revelación', s.reveal)}${field('CTA', s.cta)}${field('Voz en off', s.voiceover)}
          <div class="vr-row"><button class="vr-btn vr-hot" data-va="create" data-i="${i}" ${S.busy ? 'disabled' : ''}>🎬 Crear reel con este</button></div></div>`).join('')}</div>` : ''}
    </div>`;
  }

  function setBusy(on, msg) {
    S.busy = on;
    if (msg) toast(msg);
    S.root?.querySelectorAll('[data-va="quick"],[data-va="extract"],[data-va="rewrite"],[data-va="create"]').forEach(b => { b.disabled = on; });
  }

  const findItem = (id) => (S.data?.entry?.items || []).find(i => i.id === id);
  const feedback = (itemId, action) => post('/api/agency/admin/virales/feedback', { clientId: S.cid, niche: S.niche, itemId, action }).catch(() => {});

  /** Saca el guion: reels con el extractor (subtítulos o audio con IA); posts del feed con su texto. */
  async function extract(it) {
    const fromCaption = () => ({ item: it, fromCaption: true, video: { title: String(it.caption || '').slice(0, 120), url: it.url, channel: it.account, platform: it.platform, description: it.caption, views: it.views || null }, transcript: { source: 'texto-publicacion', text: it.caption || '', segments: [] } });
    if (it.kind !== 'reel') return fromCaption();
    try {
      const r = await post('/api/agency/admin/fabrica/viral/extract', { url: it.url, preferLang: 'es' });
      if (!r?.success) throw new Error(r?.error || 'No se pudo extraer');
      return { item: it, video: r.video, transcript: r.transcript };
    } catch (err) {
      if (!it.caption) throw err;
      toast(`No pude bajar el audio (${err.message}). Uso el texto de la publicación.`);
      return fromCaption();
    }
  }

  async function rewrite(count) {
    const c = clients().find(x => x.id === S.cid);
    const r = await post('/api/agency/admin/fabrica/viral/rewrite', { video: S.current.video, transcript: S.current.transcript, niche: S.niche, brand: c?.businessName || '', tone: c?.tone || '', count });
    if (!r?.success) throw new Error(r?.error || 'La IA no devolvió guiones');
    S.rewrite = { analysis: r.analysis, items: r.items || [] };
  }

  /** Manda el guion a la cola de creación y abre la Fábrica para ver el resultado. */
  async function createReel(script) {
    if (!S.cid) throw new Error('Elegí el cliente para el que se crea el reel.');
    const r = await post('/api/agency/admin/virales/create-reel', { clientId: S.cid, niche: S.niche, itemId: S.current?.item?.id, idea: script });
    if (!r?.success) throw new Error(r?.error || 'No se pudo crear');
    if (r.queued) {
      toast(`🏭 Creando el reel con «${r.video?.name || 'un video del cliente'}». Aparece en Producidos en unos minutos.`);
    } else {
      // Sin video libre (o la cola ocupada): el guion queda cargado en la lista de reels de la Fábrica
      try {
        const prev = JSON.parse(localStorage.getItem(INBOX_KEY) || '[]');
        localStorage.setItem(INBOX_KEY, JSON.stringify([...(Array.isArray(prev) ? prev : []), script].slice(-10)));
      } catch {}
      g(() => window.ReelsViralExtractor?.drainInbox?.()); // por si la Fábrica corre en esta misma página
      toast(r.reason === 'sin-videos' ? '📥 El cliente no tiene videos sin usar: dejé el guion cargado en la Fábrica para grabarlo.' : '📥 La cola está ocupada con ese video: dejé el guion cargado en la Fábrica.');
    }
    if (S.mode === 'dialog') S.dlg?.close();
    const open = g(() => window.openFabricaReelsView);
    if (typeof open === 'function') {
      open(false, { clientId: S.cid });
      if (r.queued) setTimeout(() => document.getElementById('producedReelsDrawer')?.classList.remove('hidden'), 600);
    } else {
      document.getElementById('openFabricaReelsBtn')?.click();
    }
  }

  const runSearch = async (refreshRefs = false) => {
    const r = await post('/api/agency/admin/virales/run', { clientId: S.cid, niche: S.niche, refreshRefs });
    if (!r?.success) throw new Error(r?.error || 'No se pudo buscar');
    return r;
  };

  async function onClick(ev) {
    if (!S.root?.contains(ev.target)) return;
    const f = ev.target.closest('[data-vf]');
    if (f) { S.filter = f.dataset.vf; paint(); return; }
    const b = ev.target.closest('[data-va]');
    if (!b) return;
    const a = b.dataset.va;
    if (a === 'close') return S.dlg?.close();
    if (a === 'edit') { S.edit = !S.edit; return paint(); }
    if (a === 'closeWork') { S.current = null; S.rewrite = null; return paintWork(); }
    if (a === 'run' || a === 'refreshRefs') {
      readHeader();
      try {
        const r = await runSearch(a === 'refreshRefs');
        toast(!r.started ? '⏳ Ya está buscando' : a === 'refreshRefs' ? '🤖 La IA está renovando las referencias y después busca… (1-3 min)' : '🔎 Buscando virales del nicho… (1-3 min)');
      } catch (err) { toast(`❌ ${err.message}`); }
      return load();
    }
    if (a === 'saveCfg') {
      const val = k => S.root.querySelector(`[data-vc="${k}"]`);
      try {
        const r = await post('/api/agency/admin/virales/config', { clientId: S.cid, niche: S.niche, accounts: val('accounts').value, hashtags: val('hashtags').value, keywords: val('keywords').value, youtube: val('youtube').checked }, 'PUT');
        if (!r?.success) throw new Error(r?.error || 'No se pudo guardar');
        S.edit = false;
        await runSearch();
        toast('💾 Guardado. Buscando con las nuevas referencias…');
      } catch (err) { toast(`❌ ${err.message}`); }
      return load();
    }
    if (S.busy) return;
    const it = b.dataset.id ? findItem(b.dataset.id) : null;
    try {
      if (a === 'hide' && it) {
        await feedback(it.id, 'hide');
        S.data.entry.items = S.data.entry.items.filter(i => i.id !== it.id);
        return paint();
      }
      if (a === 'extract' && it) {
        setBusy(true, it.kind === 'reel' ? '📜 Extrayendo el guion (puede tardar 1 min)…' : '📝 Tomando el texto de la publicación…');
        S.current = await extract(it); S.rewrite = null;
        feedback(it.id, 'extract');
        setBusy(false); paintWork();
        S.root.querySelector('[data-vr-work]')?.scrollIntoView({ behavior: 'smooth' });
        return;
      }
      if (a === 'rewrite' && S.current) {
        setBusy(true, '✨ La IA está escribiendo los guiones…');
        await rewrite(3);
        setBusy(false); paintWork();
        return;
      }
      if (a === 'create' && S.rewrite) {
        const sc = S.rewrite.items[Number(b.dataset.i)];
        if (!sc) return;
        setBusy(true);
        await createReel(sc);
        setBusy(false);
        return;
      }
      if (a === 'quick' && it) {
        if (!S.cid) throw new Error('Elegí el cliente para el que se crea el reel.');
        setBusy(true, '⚡ 1/3 Extrayendo el guion…');
        S.current = await extract(it); S.rewrite = null;
        toast('⚡ 2/3 Escribiendo el guion con el contenido del cliente…');
        await rewrite(1);
        if (!S.rewrite.items[0]) throw new Error('La IA no devolvió un guion.');
        toast('⚡ 3/3 Mandando a crear el reel…');
        await createReel(S.rewrite.items[0]);
        setBusy(false);
      }
    } catch (err) {
      setBusy(false);
      paintWork();
      toast(`❌ ${err.message || err}`);
    }
  }

  function readHeader() {
    const sel = S.root?.querySelector('[data-vc="client"]');
    const nic = S.root?.querySelector('[data-vc="niche"]');
    const newCid = sel ? sel.value : S.cid;
    const typed = nic ? nic.value.trim() : S.niche;
    if (newCid !== S.cid) { S.cid = newCid; S.niche = typed && typed !== S.niche ? typed : (clients().find(c => c.id === newCid)?.niche || ''); }
    else S.niche = typed;
  }

  function onChange(ev) {
    if (!S.root?.contains(ev.target)) return;
    if (ev.target.matches('[data-vc="sort"]')) { S.sort = ev.target.value; return paint(); }
    if (!ev.target.matches('[data-vc="client"],[data-vc="niche"]')) return;
    readHeader();
    S.current = null; S.rewrite = null; S.edit = false;
    load();
  }

  function show(root, mode, clientId) {
    clearInterval(S.poll); S.poll = null;
    const cid = clientId || '';
    if (cid !== S.cid || mode !== S.mode) { S.current = null; S.rewrite = null; S.edit = false; S.data = null; }
    S.root = root; S.mode = mode; S.cid = cid;
    S.niche = clients().find(c => c.id === cid)?.niche || (cid ? '' : S.niche) || '';
    paint();
    load();
  }

  /** Popup de la barra de arriba: deja elegir cualquier cliente. */
  function open(clientId) {
    const d = dialog();
    show(d, 'dialog', clientId || activeId() || S.cid || '');
    if (!d.open) d.showModal();
  }

  /** Pestaña «🔥 Virales» de la ficha del cliente (admin-design.js la vuelve a dibujar seguido: se reusa lo cargado). */
  function mount(el, clientId) {
    if (!el) return;
    addCss();
    bindRoot(el);
    S.inline = el;
    if (S.dlg?.open) return;
    const cid = clientId || activeId();
    if (S.mode === 'inline' && S.cid === cid && S.data) {
      S.root = el;
      paint();
      if (S.data.running && !S.poll) S.poll = setInterval(load, 8000);
      return;
    }
    show(el, 'inline', cid);
  }
  /** Al cerrar el popup se vuelve a la pestaña si sigue en pantalla. */
  function mountInline() {
    if (S.inline?.isConnected) show(S.inline, 'inline', activeId());
  }

  function bind() {
    addCss();
    const btn = document.getElementById('topViralesBtn');
    if (btn && !btn.dataset.bound) { btn.dataset.bound = '1'; btn.addEventListener('click', () => open()); }
  }
  window.KSVirales = { open, mount };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
})();
