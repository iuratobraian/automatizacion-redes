/* clone-talk-panel.js — «🎙️ Charla clon» en la Fábrica de Reels.
 *
 * Videos largos con el clon del cliente hablando:
 *  - «Charlas listas»: las charlas creadas en la carpeta Avatar (panel de admin) que ya se unieron en un video largo.
 *  - «Armar con clips»: elegís clips de MI clon en orden (frases y conectores), el puente los une en un
 *    solo video y entra a la Fábrica como video del reel (para sumarle subtítulos, música y apoyo).
 * Se une en el puente (ffmpeg) y no en el navegador porque la Fábrica graba como mucho 4 videos a la vez.
 * Si el admin tocó «Abrir en Fábrica» en una charla, este panel la carga solo (llega por localStorage).
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const CLIENT_ID = new URLSearchParams(location.search).get('clientId') || '';
  const HANDOFF_KEY = 'ks-fabrica-clone-talk';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const onBridge = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const token = () => {
    try { return (onBridge ? localStorage.getItem('karen_admin_bridge_token') : '') || localStorage.getItem('karen_admin_token') || ''; } catch { return ''; }
  };
  const studio = () => window.ReelStudio;
  const toast = m => (studio()?.toast ? studio().toast(m) : window.__reelsToast?.(m));
  const state = { tab: 'talks', talks: [], clips: [], order: [], busy: false };

  async function api(path, init = {}) {
    const res = await fetch(path, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token()}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('Tu sesión de admin venció: volvé a entrar al panel de admin.');
    if (res.status === 404 && !data.error) throw new Error('Esto funciona con la Fábrica abierta en la PC (puente local).');
    if (!res.ok || data.success === false) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }
  const base = () => `/api/agency/admin/clients/${encodeURIComponent(CLIENT_ID)}`;

  /** Mete un video (por URL) en la Fábrica como video nuevo del lote. */
  async function loadIntoFactory(url, title) {
    const rf = window.ReelsFactory;
    if (!rf?.loadVideosFromUrls) throw new Error('La Fábrica todavía está cargando: probá de nuevo en unos segundos.');
    const safe = String(title || 'charla').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'charla';
    // Los videos del clon quedan en Cloudinary o en /uploads del puente: se bajan directo
    await rf.loadVideosFromUrls([{ url, name: `clon-charla-${safe}.mp4` }]);
  }

  function buildDialog() {
    if ($('ctDialog')) return;
    const d = document.createElement('dialog');
    d.id = 'ctDialog';
    d.className = 'cm-dialog';
    d.innerHTML = `<div style="display:flex;flex-direction:column;gap:12px;padding:18px;max-height:86vh">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <strong style="font-size:16px">🎙️ Charlas del Avatar</strong>
        <div id="ctTabs" class="cm-tabs" style="display:flex;gap:6px">
          <button type="button" class="mini-btn" data-tab="talks">Charlas listas</button>
          <button type="button" class="mini-btn" data-tab="clips">Armar con clips</button>
        </div>
        <button type="button" class="mini-btn" id="ctClose" style="margin-left:auto">✕</button>
      </div>
      <div id="ctBody" style="overflow:auto;min-height:200px"></div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span id="ctStatus" style="font-size:12px;opacity:.8"></span>
        <div id="ctFoot" style="margin-left:auto;display:flex;gap:6px"></div>
      </div>
    </div>`;
    document.body.appendChild(d);
    $('ctClose').onclick = () => d.close();
    $('ctTabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { state.tab = b.dataset.tab; render(); } };
    $('ctBody').onclick = onBodyClick;
    $('ctFoot').onclick = onFootClick;
  }

  const fmt = s => (Number(s) > 0 ? `${Math.round(Number(s))} s` : '');

  function render() {
    [...$('ctTabs').children].forEach(b => {
      const on = b.dataset.tab === state.tab;
      b.classList.toggle('is-on', on);
      b.style.background = on ? '#f5b942' : '';
      b.style.color = on ? '#1a1205' : '';
    });
    if (state.tab === 'talks') {
      const list = state.talks;
      $('ctBody').innerHTML = list.length ? list.map(t => `<div style="display:flex;align-items:center;gap:10px;padding:10px;border-radius:12px;border:1px solid rgba(139,92,246,.35);margin-bottom:8px">
          <div style="flex:1;min-width:0"><div style="font-weight:700">🎙️ ${esc(t.title)}</div>
          <div style="font-size:12px;opacity:.75">${(t.phrases || []).length} frases · ${t.video ? `✅ lista ${fmt(t.video.durationSec)}` : t.running ? `⏳ ${esc(t.progress || 'generando…')}` : t.missingCount ? `faltan ${t.missingCount} frases: creala desde la carpeta Avatar` : 'sin unir todavía'}</div></div>
          ${t.video ? `<button type="button" class="mini-btn" data-load-talk="${esc(t.id)}">➕ Usar en el reel</button>` : ''}
        </div>`).join('')
        : '<div style="padding:24px;text-align:center;opacity:.75">Todavía no hay charlas. Creálas en el panel de admin → Material → 🧑 Avatar → «Charlas largas», o armá una acá con «Armar con clips».</div>';
      $('ctFoot').innerHTML = '<button type="button" class="mini-btn" data-act="reload">↻ Actualizar</button>';
      return;
    }
    const clips = state.clips;
    const pos = id => state.order.reduce((a, x, i) => (x === id ? [...a, i + 1] : a), []);
    $('ctBody').innerHTML = clips.length ? `<div style="font-size:12px;opacity:.8;margin-bottom:8px">Tocá los clips en el orden en que querés que hable (podés repetir un conector). Clic derecho saca la última vez que lo elegiste.</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px">${clips.map(u => {
        const p = pos(u.id);
        return `<div class="cm-card${p.length ? ' is-sel' : ''}" data-clip="${esc(u.id)}" title="${esc(u.clonePhrase)}">
          <video src="${esc(u.url)}#t=0.3" muted preload="metadata" playsinline></video>
          ${p.length ? `<span class="cm-badge" style="left:6px;right:auto">#${p.join(', #')}</span>` : ''}
          <div class="cm-meta"><span>“${esc(String(u.clonePhrase || '').slice(0, 70))}”</span><small>${fmt(u.durationSec)}</small></div>
        </div>`;
      }).join('')}</div>`
      : '<div style="padding:24px;text-align:center;opacity:.75">No hay clips de charlas. Generalos en el panel de admin → Material → 🧑 Avatar → «Charlas largas».</div>';
    const total = state.order.reduce((a, id) => a + (Number(clips.find(c => c.id === id)?.durationSec) || 0), 0);
    $('ctStatus').textContent = state.order.length ? `${state.order.length} clips · ~${Math.round(total)} s` : '';
    $('ctFoot').innerHTML = `<button type="button" class="mini-btn" data-act="clear" ${state.order.length ? '' : 'disabled'}>Vaciar</button>
      <button type="button" class="mini-btn" data-act="compose" ${new Set(state.order).size >= 2 && !state.busy ? '' : 'disabled'}>🎞️ Unir y usar en el reel</button>`;
  }

  async function load() {
    $('ctStatus').textContent = '⏳ Cargando…';
    try {
      const [talks, media] = await Promise.all([
        api(`${base()}/clone/talks`).catch(err => ({ talks: [], error: err.message })),
        api(`${base()}/media`)
      ]);
      state.talks = talks.talks || [];
      state.clips = (media.items || []).filter(it => it.kind === 'video' && it.status !== 'trashed'
        && (it.category === 'mi_clon' || it.groupId === 'folder_mi_clon' || it.isCloneVideo || it.avatarTalkClip) && it.cloneType !== 'complete');
      $('ctStatus').textContent = talks.error ? `⚠️ ${talks.error}` : '';
    } catch (err) {
      $('ctStatus').textContent = `❌ ${err.message}`;
    }
    render();
  }

  async function onBodyClick(e) {
    const loadBtn = e.target.closest('[data-load-talk]');
    if (loadBtn) {
      const t = state.talks.find(x => x.id === loadBtn.dataset.loadTalk);
      if (!t?.video) return;
      loadBtn.disabled = true;
      $('ctStatus').textContent = '⬇️ Bajando la charla…';
      try { await loadIntoFactory(t.video.url, t.title); $('ctDialog').close(); toast(`🎙️ Charla «${t.title}» cargada: sumale subtítulos, música o apoyo.`); }
      catch (err) { $('ctStatus').textContent = `❌ ${err.message}`; loadBtn.disabled = false; }
      return;
    }
    const card = e.target.closest('[data-clip]');
    if (card) { state.order.push(card.dataset.clip); render(); }
  }

  async function onFootClick(e) {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'reload') return load();
    if (act === 'clear') { state.order = []; return render(); }
    if (act !== 'compose' || state.busy) return;
    state.busy = true; render();
    $('ctStatus').textContent = `🎞️ Uniendo ${state.order.length} clips en el puente… (puede tardar un par de minutos)`;
    try {
      const r = await api(`${base()}/clone/compose`, { method: 'POST', body: JSON.stringify({ uploadIds: state.order }) });
      await loadIntoFactory(r.upload.url, 'clips');
      state.order = [];
      $('ctDialog').close();
      toast(`🎙️ Video del clon unido (${r.clipCount} clips · ${r.durationSec} s) y cargado en la Fábrica. También quedó guardado en el material del cliente.`);
    } catch (err) {
      $('ctStatus').textContent = `❌ ${err.message}`;
    } finally {
      state.busy = false;
      if ($('ctDialog')?.open) render();
    }
  }

  function open() {
    if (!CLIENT_ID) return toast('Abrí la Fábrica desde un cliente para usar su clon.');
    buildDialog();
    $('ctDialog').showModal();
    render();
    load();
  }

  /** Charla mandada desde el admin con «Abrir en Fábrica». */
  async function takeHandoff() {
    let job = null;
    try { job = JSON.parse(localStorage.getItem(HANDOFF_KEY) || 'null'); } catch {}
    if (!job?.url || job.clientId !== CLIENT_ID || Date.now() - (job.at || 0) > 10 * 60_000) return;
    try { localStorage.removeItem(HANDOFF_KEY); } catch {}
    try {
      toast(`⬇️ Cargando la charla «${job.title || ''}»…`);
      await loadIntoFactory(job.url, job.title);
      toast(`🎙️ Charla «${job.title || ''}» cargada: sumale subtítulos, música o apoyo.`);
    } catch (err) { toast(`❌ ${err.message}`); }
  }

  function init() {
    const anchor = $('autoAvatarBtn');
    if (anchor && !$('cloneTalkBtn')) {
      const b = document.createElement('button');
      b.id = 'cloneTalkBtn';
      b.type = 'button';
      b.className = 'mini-btn';
      b.title = 'Charlas del Avatar: carga una charla larga ya unida o une clips de charlas en orden';
      b.textContent = '🎙️ Charlas';
      b.onclick = open;
      anchor.insertAdjacentElement('afterend', b);
    }
    // Espera a que la Fábrica termine de iniciar antes de cargar una charla pendiente
    setTimeout(takeHandoff, 1500);
    window.addEventListener('storage', e => { if (e.key === HANDOFF_KEY && e.newValue) takeHandoff(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.CloneTalkPanel = Object.freeze({ open });
})();
