/* clone-talk-panel.js — Panel «🧑 Personaje» en la Fábrica de Reels.
 *
 * Enfocado 100% en USAR y MONTAR el material ya creado en el Panel de Admin (Avatar y MI Clon):
 *  - Banner informativo: estado del cliente, conteos, silencio 10 s y cobertura del kit.
 *  - «Para este reel»: qué frases encajan con el guion actual + 1 clic («Armar con Avatar + Asistente», «Armar solo Avatar»).
 *  - «🧱 Armador»: bloques editables (Avatar/Clon, Silencio 10 s, tu video/foto, solo texto) con Split/PiP/B-roll y Pre-unir en puente.
 *  - «Charlas listas»: charlas ya unidas listas para usar en el reel.
 *  - «Armar con clips»: unir clips en orden (Ropa unificada / Solo Avatar / Solo MI Clon).
 *
 * La creación, grabación, recorte y reseteo de ropa viven en Panel admin → Material → 🧑 Avatar / 🧬 MI clon.
 * Mantiene id="cloneTalkBtn" y window.CloneTalkPanel = { open } para compatibilidad.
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
  const state = {
    tab: 'preflight',
    talks: [],
    media: [],
    status: null,
    lookFilter: 'avatar',
    order: [],
    blocks: [],
    blocksTouched: false,
    busy: false,
    loading: false,
    loadSeq: 0,
    pollTimer: null
  };

  async function api(path, init = {}) {
    const res = await fetch(path, {
      ...init,
      headers: {
        ...(init.headers || {}),
        Authorization: `Bearer ${token()}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {})
      }
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('Tu sesión de admin venció: volvé a entrar al panel de admin.');
    if (res.status === 404 && !data.error) throw new Error('Esto funciona con la Fábrica abierta en la PC (puente local).');
    if (!res.ok || data.success === false) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }
  const base = () => `/api/agency/admin/clients/${encodeURIComponent(CLIENT_ID)}`;

  const itemLook = it => {
    if (!it) return '';
    if (it.look === 'avatar' || it.look === 'clon') return it.look;
    if ((it.category === 'mi_clon' || it.groupId === 'folder_mi_clon' || it.isCloneVideo) && !it.avatarTalkClip) return 'clon';
    if (it.category === 'avatar' || it.groupId === 'folder_avatar' || it.isAvatarHook || it.avatarTalkClip) return 'avatar';
    return '';
  };
  const itemPhrase = it => String(it?.phraseText || it?.avatarPhrase || it?.clonePhrase || '').trim();
  const isSinglePhrase = it => {
    if (!it || it.cloneType === 'complete') return false;
    if (typeof it.singlePhrase === 'boolean') return it.singlePhrase;
    const p = itemPhrase(it);
    return Boolean(p && !p.includes(' | '));
  };
  const fmt = s => (Number(s) > 0 ? `${Math.round(Number(s))} s` : '');

  function currentRow() {
    const st = studio()?.state;
    if (!st?.rows?.length) return null;
    return st.rows[st.current] || st.rows[0] || null;
  }

  function rowScriptText(row) {
    if (!row) return '';
    const parts = [row.hook, row.hook2, row.problem, row.development, row.value, row.solution, row.delivery, row.application, row.reveal, row.voiceover]
      .map(x => String(x || '').trim())
      .filter(Boolean);
    return parts.join('\n');
  }

  /** Mete un video (por URL) en la Fábrica conservando metadata de avatar/charla y subtítulos. */
  async function loadIntoFactory(url, title, opts = {}) {
    const rf = window.ReelsFactory;
    if (!rf?.loadVideosFromUrls) throw new Error('La Fábrica todavía está cargando: probá de nuevo en unos segundos.');
    const safe = String(title || 'charla').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'charla';
    const look = opts.look || 'avatar';
    const text = String(opts.subtitlesText || '').trim();
    const item = {
      url,
      name: `${look === 'clon' ? 'clon' : 'avatar'}-charla-${safe}.mp4`,
      meta: {
        isAvatar: look === 'avatar',
        isClone: look === 'clon',
        look,
        phraseText: text,
        avatarPhrase: look === 'avatar' ? text : '',
        clonePhrase: look === 'clon' ? text : '',
        spokenRole: 'charla',
        uploadId: opts.uploadId || '',
        sourceUrl: url
      },
      activateAvatarMode: opts.activateAvatarMode !== false,
      subtitlesText: text
    };
    await rf.loadVideosFromUrls([item], { autoAddToCurrent: Boolean(currentRow()) });
  }

  const isSilentClip = it => Boolean(it && (it.avatarRole === 'silent' || it.spokenRole === 'silencio'));
  const isUnifiedClip = it => {
    if (!it || it.kind !== 'video' || it.status === 'trashed' || it.cloneType === 'complete' || it.cloneUnit === 'palabra' || it.cloneLegacy || isSilentClip(it)) return false;
    const l = itemLook(it);
    const spoken = Boolean(it.avatarPhrase || it.clonePhrase || it.isAvatarHook || it.isCloneVideo || it.avatarTalkClip);
    if (!spoken) return false;
    return l === 'avatar' || (l === 'clon' && it.sharedWardrobe === true);
  };
  const silentClips = () => state.media.filter(it => it.kind === 'video' && it.status !== 'trashed' && isSilentClip(it));
  const builderAvatarClips = () => state.media.filter(isUnifiedClip);
  const factoryVideos = () => (Array.isArray(studio()?.state?.videos) ? studio().state.videos : []);
  const factoryImages = () => (Array.isArray(studio()?.state?.images) ? studio().state.images : []);
  const parseMediaRef = ref => {
    const m = /^(video|image):(\d+)$/.exec(String(ref || ''));
    return m ? { mediaType: m[1], mediaIndex: Number(m[2]) } : null;
  };
  let blockSeq = 0;
  const newBlockId = () => `blk-${++blockSeq}-${Date.now().toString(36)}`;

  function clipsForLook(look) {
    if (look === 'unified') return state.media.filter(isUnifiedClip);
    return state.media.filter(it => {
      if (it.kind !== 'video' || it.status === 'trashed' || it.cloneType === 'complete' || it.cloneUnit === 'palabra' || isSilentClip(it)) return false;
      const l = itemLook(it);
      return l === look && (it.avatarPhrase || it.clonePhrase || it.isAvatarHook || it.isCloneVideo || it.avatarTalkClip);
    });
  }

  function allSpokenClips() {
    return state.media.filter(it => it.kind === 'video' && it.status !== 'trashed' && it.cloneType !== 'complete' && it.cloneUnit !== 'palabra' && !isSilentClip(it) && itemLook(it));
  }

  function makeDefaultBlocks() {
    const row = currentRow();
    const spoken = builderAvatarClips();
    const silents = silentClips();
    const vids = factoryVideos();
    const imgs = factoryImages();
    const closer = spoken.find(c => c.avatarCloser || c.avatarRole === 'closer' || c.spokenRole === 'cierre');
    const firstMediaRef = vids.length ? 'video:0' : imgs.length ? 'image:0' : '';
    return [
      {
        id: newBlockId(),
        label: 'Apertura',
        type: 'avatar',
        clipId: spoken[0]?.id || '',
        mediaRef: '',
        mode: 'normal',
        overlayRef: '',
        text: String(row?.hook || '').trim(),
        sub: '',
        duration: 4,
        keepAudio: false
      },
      {
        id: newBlockId(),
        label: 'Explicación 1',
        type: 'media',
        clipId: '',
        mediaRef: firstMediaRef,
        mode: 'normal',
        overlayRef: '',
        text: String(row?.problem || row?.development || '').trim(),
        sub: '',
        duration: 4,
        keepAudio: false
      },
      {
        id: newBlockId(),
        label: 'Giro / Presencia',
        type: silents.length ? 'silent' : 'avatar',
        clipId: silents.length ? silents[0].id : (spoken[1]?.id || spoken[0]?.id || ''),
        mediaRef: '',
        mode: 'normal',
        overlayRef: '',
        text: String(row?.value || row?.solution || '').trim(),
        sub: '',
        duration: silents.length ? 10 : 4,
        keepAudio: false
      },
      {
        id: newBlockId(),
        label: 'Cierre',
        type: 'avatar',
        clipId: closer?.id || spoken[spoken.length - 1]?.id || spoken[0]?.id || '',
        mediaRef: '',
        mode: 'normal',
        overlayRef: '',
        text: String(row?.reveal || '').trim(),
        sub: '',
        duration: 4,
        keepAudio: false
      }
    ];
  }

  function ensureDefaultBlocks(refreshUntouched = false) {
    if (!state.blocks.length && !state.blocksTouched) {
      state.blocks = makeDefaultBlocks();
      return;
    }
    if (refreshUntouched && !state.blocksTouched) {
      const prevTexts = state.blocks.map(b => b.text);
      const next = makeDefaultBlocks();
      next.forEach((b, i) => { if (prevTexts[i]) b.text = prevTexts[i]; });
      state.blocks = next;
    }
  }

  function buildDialog() {
    if ($('ctDialog')) return;
    const d = document.createElement('dialog');
    d.id = 'ctDialog';
    d.className = 'cm-dialog';
    d.style.maxWidth = '860px';
    d.style.width = 'min(96vw, 860px)';
    d.innerHTML = `<div style="display:flex;flex-direction:column;gap:12px;padding:18px;max-height:88vh">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <strong style="font-size:16px">🧑 Personaje (Avatar &amp; MI Clon)</strong>
        <div id="ctTabs" class="cm-tabs" style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="mini-btn" data-tab="preflight">Para este reel</button>
          <button type="button" class="mini-btn" data-tab="builder">🧱 Armador</button>
          <button type="button" class="mini-btn" data-tab="talks">Charlas listas</button>
          <button type="button" class="mini-btn" data-tab="clips">Armar con clips</button>
        </div>
        <button type="button" class="mini-btn" id="ctClose" style="margin-left:auto">✕</button>
      </div>
      <div id="ctBanner" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 12px;border-radius:10px;background:rgba(139,92,246,.12);border:1px solid rgba(139,92,246,.28);font-size:12px"></div>
      <div id="ctBody" style="overflow:auto;min-height:220px;flex:1"></div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span id="ctStatus" style="font-size:12px;opacity:.85"></span>
        <div id="ctFoot" style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap"></div>
      </div>
    </div>`;
    document.body.appendChild(d);
    $('ctClose').onclick = () => { stopPolling(); d.close(); };
    d.addEventListener('close', stopPolling);
    $('ctTabs').onclick = e => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      state.tab = b.dataset.tab;
      render();
    };
    $('ctBody').onclick = onBodyClick;
    $('ctBody').addEventListener('input', onBodyInput);
    $('ctBody').addEventListener('change', onBodyInput);
    $('ctBody').addEventListener('contextmenu', onBodyContextMenu);
    $('ctFoot').onclick = onFootClick;
  }

  function onBodyInput(e) {
    const t = e.target;
    if (!t) return;
    if (t.dataset?.blockField !== undefined && t.dataset?.blockIdx !== undefined) {
      const idx = Number(t.dataset.blockIdx);
      const field = t.dataset.blockField;
      const b = state.blocks[idx];
      if (!b) return;
      state.blocksTouched = true;
      if (t.type === 'checkbox') b[field] = Boolean(t.checked);
      else if (field === 'duration') b[field] = Math.max(1, Number(t.value) || 4);
      else b[field] = t.value;
      if (e.type === 'change' && (field === 'type' || field === 'mode' || field === 'mediaRef' || field === 'clipId')) {
        if (field === 'type') {
          if (b.type === 'silent') {
            const firstSilent = silentClips()[0];
            b.clipId = firstSilent?.id || '';
            b.duration = Number(firstSilent?.durationSec) > 0 ? Number(firstSilent.durationSec) : 10;
            b.keepAudio = false;
          } else if (b.type === 'avatar') {
            const firstSpoken = builderAvatarClips()[0];
            if (!builderAvatarClips().some(c => c.id === b.clipId)) b.clipId = firstSpoken?.id || '';
            b.duration = Number(firstSpoken?.durationSec) > 0 ? Number(firstSpoken.durationSec) : 4;
          } else if (b.type === 'media') {
            const vids = factoryVideos();
            const imgs = factoryImages();
            if (!b.mediaRef) b.mediaRef = vids.length ? 'video:0' : imgs.length ? 'image:0' : '';
            b.mode = 'normal';
            b.overlayRef = '';
          } else {
            b.mode = 'normal';
            b.overlayRef = '';
          }
        }
        renderBuilder();
      }
      return;
    }
  }

  function stopPolling() {
    if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
  }

  function syncPolling() {
    const anyRunning = state.talks.some(t => t.running) || Boolean(state.status?.ready?.browserBusy);
    if (anyRunning && $('ctDialog')?.open && !state.pollTimer) {
      state.pollTimer = setInterval(() => {
        if ($('ctDialog')?.open) {
          if (!state.loading) load(true);
        } else stopPolling();
      }, 6000);
    } else if (!anyRunning) {
      stopPolling();
    }
  }

  function renderBanner() {
    const el = $('ctBanner');
    if (!el) return;
    const st = state.status;
    if (!st) {
      el.innerHTML = '<span style="opacity:.75">Cargando estado del personaje…</span>';
      return;
    }
    const r = st.ready || {};
    const c = st.counts || {};
    const kitFns = st.kit?.functions || [];
    const covered = kitFns.filter(f => f.recorded?.length > 0).length;
    const totalFns = kitFns.length || 14;
    const missingForFirst = st.kit?.missingForFirstVideo?.length || 0;
    const needAdmin = !r.hasSilentClip || missingForFirst > 0 || !r.hasPhoto || !r.hasIgHandle;
    const badges = [
      r.hasPhoto ? '✅ Foto' : '⚠️ Sin foto',
      r.hasIgHandle ? '✅ Perfil' : '⚠️ Sin @usuario',
      `🤫 Silencio 10 s: ${r.hasSilentClip ? '✅ listo' : '⚠️ falta'}`,
      r.browserBusy ? '⏳ Chrome ocupado' : '🟢 Libre'
    ].join(' · ');
    el.innerHTML = `
      <div style="flex:1;min-width:220px;line-height:1.45">
        <div><strong>${badges}</strong> · ${c.avatarClips || 0} Avatar · ${c.clonePhraseClips || 0} MI Clon · ${c.cloneWordClips || 0} Palabras · ${c.talksReady || 0}/${c.talksTotal || 0} Charlas</div>
        <div style="opacity:.8">Kit del nicho (${esc(r.niche || 'general')}): <strong>${covered}/${totalFns}</strong> funciones${st.plan ? ' · ✅ Recorrido completo listo' : (missingForFirst ? ` · faltan ${missingForFirst} para primer video completo` : '')}</div>
        ${needAdmin ? '<div style="opacity:.72;margin-top:2px">Para grabar o gestionar material nuevo, usá <strong>Panel admin → Material → 🧑 Avatar / 🧬 MI clon</strong>.</div>' : ''}
      </div>
    `;
  }

  function renderPreflight() {
    const row = currentRow();
    const AA = window.AvatarAutopilot;
    const clips = allSpokenClips().filter(isSinglePhrase);
    if (!row) {
      $('ctBody').innerHTML = `<div style="padding:24px;text-align:center;opacity:.8">Abrí o creá un reel en la Fábrica para ver qué frases de tu personaje encajan con su guion.</div>`;
      $('ctFoot').innerHTML = '<button type="button" class="mini-btn" data-act="reload">↻ Actualizar</button>';
      return;
    }
    const guion = AA?.guionContext ? AA.guionContext(row) : { hook: row.hook || '', promise: row.hook || '', text: rowScriptText(row) };
    const thematic = [];
    const universal = [];
    const excluded = [];
    for (const c of clips) {
      const p = itemPhrase(c);
      if (!p) continue;
      if (AA?.avatarPhraseFit) {
        const fit = AA.avatarPhraseFit(p, guion, { universal: Boolean(c.avatarUniversal) });
        if (!fit.fits) excluded.push(c);
        else if (fit.kind === 'universal') universal.push(c);
        else thematic.push({ c, score: fit.score });
      } else {
        universal.push(c);
      }
    }
    thematic.sort((a, b) => b.score - a.score);
    const hookText = String(row.hook || '').trim();
    const chip = (c, tone) => {
      const look = itemLook(c) === 'clon' ? 'MI clon' : 'Avatar';
      const role = c.spokenRole ? ` · ${c.spokenRole}` : '';
      return `<div style="padding:7px 10px;border-radius:10px;border:1px solid ${tone};font-size:12px;margin-bottom:6px;display:flex;gap:8px;align-items:center">
        <span style="flex:1">“${esc(itemPhrase(c))}”</span>
        <small style="opacity:.75;white-space:nowrap">${esc(look + role)}</small>
      </div>`;
    };
    $('ctBody').innerHTML = `
      <div style="padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.12);margin-bottom:10px">
        <div style="font-size:11px;opacity:.7;text-transform:uppercase">Guion del reel actual</div>
        <div style="font-weight:700;margin-top:2px">${esc(hookText || row.topic || '(sin gancho)')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
          <button type="button" class="mini-btn" data-pre="director-assistant">🎬 Armar con Avatar + Asistente</button>
          <button type="button" class="mini-btn" data-pre="auto-avatar">🧑 Armar solo Avatar</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px">
        <div>
          <div style="font-weight:700;font-size:12px;margin-bottom:6px">🎯 Encajan por tema (${thematic.length})</div>
          ${thematic.length ? thematic.slice(0, 8).map(x => chip(x.c, 'rgba(34,197,94,.45)')).join('') : '<div style="font-size:12px;opacity:.65">Ninguna frase temática coincide con este guion.</div>'}
        </div>
        <div>
          <div style="font-weight:700;font-size:12px;margin-bottom:6px">🌐 Universales (${universal.length})</div>
          ${universal.length ? universal.slice(0, 8).map(c => chip(c, 'rgba(59,130,246,.4)')).join('') : '<div style="font-size:12px;opacity:.65">No hay frases universales grabadas.</div>'}
        </div>
      </div>
      ${excluded.length ? `<div style="margin-top:8px;font-size:12px;opacity:.7">Fuera por tema distinto: ${excluded.length} clip(s) (no se mezclan para mantener coherencia).</div>` : ''}
    `;
    $('ctFoot').innerHTML = '<button type="button" class="mini-btn" data-act="reload">↻ Actualizar</button>';
  }

  function renderTalks() {
    const list = state.talks;
    const rowsHtml = list.length ? list.map(t => {
      const lookBadge = t.look === 'clon' ? '🎙️ MI clon' : '🧑 Avatar';
      const detail = t.video ? `✅ lista ${fmt(t.video.durationSec)}` : t.running ? `⏳ ${esc(t.progress || 'generando…')}` : t.missingCount ? `faltan ${t.missingCount} frases (generala desde Panel admin → Avatar → Charlas largas)` : (t.error ? `⚠️ ${esc(t.error)}` : 'sin unir todavía');
      return `<div style="display:flex;align-items:center;gap:10px;padding:10px;border-radius:12px;border:1px solid rgba(139,92,246,.35);margin-bottom:8px;flex-wrap:wrap">
        <div style="flex:1;min-width:180px">
          <div style="font-weight:700">${esc(t.title)} <span style="font-size:11px;font-weight:400;opacity:.8;margin-left:4px;padding:2px 6px;border-radius:99px;background:rgba(255,255,255,.08)">${lookBadge}${t.kind === 'palabras' ? ' · palabras' : ''}</span></div>
          <div style="font-size:12px;opacity:.75">${(t.phrases || []).length} piezas · ${detail}</div>
        </div>
        ${t.video ? `<button type="button" class="mini-btn" data-load-talk="${esc(t.id)}">➕ Usar en el reel</button>` : ''}
      </div>`;
    }).join('')
      : '<div style="padding:24px;text-align:center;opacity:.75">Todavía no hay charlas listas. Creálas en <strong>Panel admin → Material → 🧑 Avatar → «Charlas largas»</strong> (o en <strong>🧬 MI clon</strong>), o armá una acá con «Armar con clips».</div>';
    $('ctBody').innerHTML = rowsHtml;
    $('ctFoot').innerHTML = '<button type="button" class="mini-btn" data-act="reload">↻ Actualizar</button>';
  }

  function renderClips() {
    const avCount = clipsForLook('avatar').length;
    const clCount = clipsForLook('clon').length;
    const uniCount = clipsForLook('unified').length;
    const clips = clipsForLook(state.lookFilter);
    const pos = id => state.order.reduce((a, x, i) => (x === id ? [...a, i + 1] : a), []);
    const lookBar = `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px">
      <button type="button" class="mini-btn" data-look="avatar" style="${state.lookFilter === 'avatar' ? 'background:#f5b942;color:#1a1205' : ''}">🧑 Solo Avatar (${avCount})</button>
      <button type="button" class="mini-btn" data-look="clon" style="${state.lookFilter === 'clon' ? 'background:#f5b942;color:#1a1205' : ''}">🎙️ Solo MI Clon (${clCount})</button>
      <button type="button" class="mini-btn" data-look="unified" style="${state.lookFilter === 'unified' ? 'background:#f5b942;color:#1a1205' : ''}">👕 Ropa unificada (${uniCount})</button>
      <span style="font-size:11px;opacity:.7;margin-left:auto">${state.lookFilter === 'unified' ? 'Avatar + MI Clon con remera blanca (sin clips legados).' : 'Nunca se mezclan looks en el mismo video.'}</span>
    </div>`;
    const emptyLabel = state.lookFilter === 'clon' ? 'MI Clon' : state.lookFilter === 'unified' ? 'ropa unificada (Avatar + MI Clon con remera blanca)' : 'Avatar';
    $('ctBody').innerHTML = lookBar + (clips.length ? `<div style="font-size:12px;opacity:.8;margin-bottom:8px">Tocá los clips en orden (podés repetir conectores). Clic derecho o botón <b>−</b> quita la última vez que lo elegiste.</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px">${clips.map(u => {
        const p = pos(u.id);
        const phrase = itemPhrase(u);
        const lookMini = state.lookFilter === 'unified' ? (itemLook(u) === 'clon' ? ' · 👕 MI clon' : ' · Avatar') : (u.sharedWardrobe ? ' · 👕' : '');
        return `<div class="cm-card${p.length ? ' is-sel' : ''}" data-clip="${esc(u.id)}" title="${esc(phrase)}">
          <video src="${esc(u.url)}#t=0.3" muted preload="metadata" playsinline></video>
          ${p.length ? `<span class="cm-badge" style="left:6px;right:auto">#${p.join(', #')}</span><button type="button" class="mini-btn" data-unpick="${esc(u.id)}" title="Quitar última aparición" style="position:absolute;top:6px;right:6px;padding:1px 6px;font-size:12px;z-index:2">−</button>` : ''}
          <div class="cm-meta"><span>“${esc(phrase.slice(0, 70))}”</span><small>${fmt(u.durationSec)}${esc(lookMini)}${u.spokenRole ? ` · ${esc(u.spokenRole)}` : ''}${Number(u.usageCount) > 0 ? ` · ${u.usageCount} uso(s)` : ''}</small></div>
        </div>`;
      }).join('')}</div>`
      : `<div style="padding:24px;text-align:center;opacity:.75">No hay clips de ${emptyLabel}.</div>`);
    const total = state.order.reduce((a, id) => a + (Number(clips.find(c => c.id === id)?.durationSec) || 0), 0);
    $('ctStatus').textContent = state.order.length ? `${state.order.length} clips · ~${Math.round(total)} s` : '';
    $('ctFoot').innerHTML = `<button type="button" class="mini-btn" data-act="clear" ${state.order.length ? '' : 'disabled'}>Vaciar</button>
      <button type="button" class="mini-btn" data-act="compose" ${new Set(state.order).size >= 2 && !state.busy ? '' : 'disabled'}>🎞️ Unir y usar en el reel</button>`;
  }

  function mediaRefOptions(selectedRef, labelNone = '— Elegir video o foto —') {
    const vids = factoryVideos();
    const imgs = factoryImages();
    const opt = (val, label) => `<option value="${esc(val)}"${selectedRef === val ? ' selected' : ''}>${esc(label)}</option>`;
    let html = opt('', labelNone);
    if (vids.length) {
      html += `<optgroup label="🎬 Videos en la Fábrica">${vids.map((v, i) => opt(`video:${i}`, `${i + 1}. ${v?.name || `Video ${i + 1}`}${Number(v?.duration) > 0 ? ` (${Math.round(v.duration)} s)` : ''}`)).join('')}</optgroup>`;
    }
    if (imgs.length) {
      html += `<optgroup label="🖼 Fotos en la Fábrica">${imgs.map((im, i) => opt(`image:${i}`, `${i + 1}. ${im?.name || im?.file?.name || `Foto ${i + 1}`}`)).join('')}</optgroup>`;
    }
    return html;
  }

  function distinctBuilderUploadIds() {
    const seen = new Set();
    const out = [];
    const vids = factoryVideos();
    for (const b of state.blocks) {
      let uid = '';
      if (b.type === 'avatar' || b.type === 'silent') {
        const clip = state.media.find(m => m.id === b.clipId && m.kind === 'video');
        if (clip?.id) uid = String(clip.id);
      } else if (b.type === 'media') {
        const ref = parseMediaRef(b.mediaRef);
        if (ref?.mediaType === 'video') {
          const v = vids[ref.mediaIndex];
          uid = String(v?.uploadId || v?.__ksMeta?.uploadId || '');
        }
      }
      if (uid && !seen.has(uid)) {
        seen.add(uid);
        out.push(uid);
      }
    }
    return out;
  }

  function buildApplyBlocksPayload() {
    const vids = factoryVideos();
    const imgs = factoryImages();
    return state.blocks.map(b => {
      const text = String(b.text || '').trim();
      const sub = String(b.sub || '').trim();
      const duration = Math.max(1, Number(b.duration) || 4);
      let overlayMedia = null;
      if ((b.type === 'avatar' || b.type === 'silent') && b.mode && b.mode !== 'normal') {
        const ov = parseMediaRef(b.overlayRef);
        const entry = ov ? (ov.mediaType === 'image' ? imgs[ov.mediaIndex] : vids[ov.mediaIndex]) : null;
        overlayMedia = ov ? {
          mode: b.mode,
          type: ov.mediaType,
          mediaIndex: ov.mediaIndex,
          url: entry?.url || '',
          name: entry?.name || entry?.file?.name || ''
        } : { mode: b.mode, type: '', mediaIndex: -1, url: '', name: '' };
      }
      if (b.type === 'avatar' || b.type === 'silent') {
        const clip = state.media.find(m => m.id === b.clipId) || null;
        const isSil = b.type === 'silent' || isSilentClip(clip);
        const look = itemLook(clip) || 'avatar';
        const phrase = isSil ? '' : itemPhrase(clip);
        return {
          kind: b.type,
          videoUrl: clip?.url || '',
          videoName: clip?.filename || (isSil ? 'silencio-10s.mp4' : `${look}-clip.mp4`),
          meta: clip ? {
            isAvatar: look === 'avatar' || isSil,
            isClone: look === 'clon' && !isSil,
            look: isSil ? 'avatar' : look,
            phraseText: phrase,
            avatarPhrase: clip.avatarPhrase || '',
            clonePhrase: clip.clonePhrase || '',
            avatarRole: isSil ? 'silent' : (clip.avatarRole || ''),
            spokenRole: isSil ? 'silencio' : (clip.spokenRole || ''),
            sharedWardrobe: Boolean(clip.sharedWardrobe),
            uploadId: clip.id || '',
            sourceUrl: clip.url || ''
          } : null,
          mediaType: 'video',
          mediaIndex: -1,
          duration: Number(clip?.durationSec) > 0 ? Number(clip.durationSec) : (isSil ? 10 : duration),
          text,
          sub,
          keepAudio: !isSil,
          overlayMedia
        };
      }
      if (b.type === 'media') {
        const ref = parseMediaRef(b.mediaRef);
        const entry = ref ? (ref.mediaType === 'image' ? imgs[ref.mediaIndex] : vids[ref.mediaIndex]) : null;
        return {
          kind: 'media',
          videoUrl: entry?.url || '',
          videoName: entry?.name || entry?.file?.name || '',
          meta: entry?.__ksMeta || null,
          mediaType: ref?.mediaType || 'video',
          mediaIndex: ref ? ref.mediaIndex : -1,
          duration: ref?.mediaType === 'image' ? duration : (Number(entry?.duration) > 0 ? Number(entry.duration) : duration),
          text,
          sub,
          keepAudio: ref?.mediaType === 'video' ? Boolean(b.keepAudio) : false,
          overlayMedia: null
        };
      }
      return {
        kind: 'text',
        videoUrl: '',
        videoName: '',
        meta: null,
        mediaType: 'text',
        mediaIndex: -1,
        duration,
        text,
        sub,
        keepAudio: false,
        overlayMedia: null
      };
    });
  }

  function renderBuilder() {
    ensureDefaultBlocks();
    const spoken = builderAvatarClips();
    const silents = silentClips();
    const uploadIds = distinctBuilderUploadIds();
    const inputStyle = 'padding:6px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.25);color:inherit;font-size:12px;width:100%;box-sizing:border-box';
    const prejoinBanner = uploadIds.length > 4 ? `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 10px;border-radius:10px;border:1px solid rgba(245,158,11,.55);background:rgba(245,158,11,.12);font-size:12px;margin-bottom:10px">
      <span style="flex:1">⚠️ Estás usando <strong>${uploadIds.length}</strong> videos distintos del cliente (&gt; 4). Pre-unilos en el puente para una edición más rápida y liviana.</span>
      <button type="button" class="mini-btn" data-builder="prejoin" ${state.busy ? 'disabled' : ''}>🎞️ Pre-unir en puente</button>
    </div>` : '';

    const clipOptions = (list, selectedId, emptyLabel) => {
      if (!list.length) return `<option value="">${esc(emptyLabel)}</option>`;
      return `<option value="">— Elegir clip —</option>` + list.map(c => {
        const phrase = itemPhrase(c);
        const tag = isSilentClip(c) ? '🤫 Silencio 10 s' : (itemLook(c) === 'clon' ? '👕 MI clon' : 'Avatar');
        const label = `${tag}${phrase ? `: “${phrase.slice(0, 48)}”` : (c.filename ? ` · ${c.filename}` : '')}${Number(c.durationSec) > 0 ? ` (${Math.round(c.durationSec)} s)` : ''}`;
        return `<option value="${esc(c.id)}"${selectedId === c.id ? ' selected' : ''}>${esc(label)}</option>`;
      }).join('');
    };

    const blocksHtml = state.blocks.length ? state.blocks.map((b, i) => {
      const ref = parseMediaRef(b.mediaRef);
      const isPerson = b.type === 'avatar' || b.type === 'silent';
      const showOverlay = isPerson && b.mode && b.mode !== 'normal';
      const resourceHtml = b.type === 'avatar'
        ? `<select data-block-idx="${i}" data-block-field="clipId" style="${inputStyle}">${clipOptions(spoken, b.clipId, 'Sin clips hablados (Avatar / remera blanca)')}</select>`
        : b.type === 'silent'
          ? `<select data-block-idx="${i}" data-block-field="clipId" style="${inputStyle}">${clipOptions(silents, b.clipId, '⚠️ Falta clip silencio 10 s (grabalo arriba)')}</select>`
          : b.type === 'media'
            ? `<select data-block-idx="${i}" data-block-field="mediaRef" style="${inputStyle}">${mediaRefOptions(b.mediaRef, '— Elegir video/foto de la Fábrica —')}</select>`
            : `<div style="font-size:12px;opacity:.75;display:flex;align-items:center;gap:6px"><span>Duración (s):</span><input type="number" min="1" max="30" step="0.5" data-block-idx="${i}" data-block-field="duration" value="${esc(b.duration || 4)}" style="${inputStyle};width:72px"></div>`;
      const modeHtml = isPerson ? `
        <div style="display:grid;grid-template-columns:${showOverlay ? 'minmax(140px,1fr) minmax(160px,1.4fr)' : '1fr'};gap:6px;margin-top:6px">
          <select data-block-idx="${i}" data-block-field="mode" style="${inputStyle}">
            <option value="normal"${b.mode === 'normal' || !b.mode ? ' selected' : ''}>Modo: Normal (pantalla completa)</option>
            <option value="split"${b.mode === 'split' ? ' selected' : ''}>Modo: Split 50/50 (recomendado)</option>
            <option value="pip"${b.mode === 'pip' ? ' selected' : ''}>Modo: PiP burbuja</option>
            <option value="broll"${b.mode === 'broll' ? ' selected' : ''}>Modo: B-roll sobre voz</option>
          </select>
          ${showOverlay ? `<select data-block-idx="${i}" data-block-field="overlayRef" style="${inputStyle}">${mediaRefOptions(b.overlayRef, '— Apoyo visual (video/foto) —')}</select>` : ''}
        </div>` : '';
      const keepAudioHtml = (b.type === 'media' && ref?.mediaType === 'video')
        ? `<label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;margin-top:6px"><input type="checkbox" data-block-idx="${i}" data-block-field="keepAudio"${b.keepAudio ? ' checked' : ''}> Mantener audio</label>`
        : '';
      return `<div style="padding:10px;border-radius:10px;border:1px solid rgba(139,92,246,.32);background:rgba(255,255,255,.03);margin-bottom:8px">
        <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;flex-wrap:wrap">
          <strong style="font-size:12px">${i + 1}. ${esc(b.label || `Bloque ${i + 1}`)}</strong>
          <div style="margin-left:auto;display:flex;gap:4px">
            <button type="button" class="mini-btn" data-block-act="up" data-block-idx="${i}" title="Subir" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="mini-btn" data-block-act="down" data-block-idx="${i}" title="Bajar" ${i === state.blocks.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="mini-btn" data-block-act="remove" data-block-idx="${i}" title="Borrar">✕</button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:minmax(150px,.9fr) minmax(180px,1.5fr);gap:6px">
          <select data-block-idx="${i}" data-block-field="type" style="${inputStyle}">
            <option value="avatar"${b.type === 'avatar' ? ' selected' : ''}>🧑 Avatar/Clon hablando</option>
            <option value="silent"${b.type === 'silent' ? ' selected' : ''}>🤫 Silencio 10 s</option>
            <option value="media"${b.type === 'media' ? ' selected' : ''}>🎬 Tu video/foto</option>
            <option value="text"${b.type === 'text' ? ' selected' : ''}>📝 Solo texto</option>
          </select>
          ${resourceHtml}
        </div>
        ${modeHtml}
        <div style="margin-top:6px">
          <input type="text" data-block-idx="${i}" data-block-field="text" placeholder="Texto en pantalla…" value="${esc(b.text || '')}" style="${inputStyle}">
        </div>
        ${keepAudioHtml}
      </div>`;
    }).join('') : '<div style="padding:20px;text-align:center;opacity:.75;font-size:12px">No hay bloques. Tocá «+ Bloque» para empezar.</div>';

    $('ctBody').innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap">
        <span style="font-size:12px;opacity:.85">Armá la estructura de tu reel bloque por bloque y aplicala en 1 clic:</span>
        <button type="button" class="mini-btn" data-builder="add" style="margin-left:auto">+ Bloque</button>
      </div>
      ${prejoinBanner}
      ${blocksHtml}
    `;
    $('ctFoot').innerHTML = `
      <button type="button" class="mini-btn" data-act="reload">↻ Actualizar</button>
      <button type="button" class="mini-btn" data-builder="apply" style="background:#22c55e;color:#052e16;font-weight:700" ${!state.blocks.length || state.busy ? 'disabled' : ''}>✅ Aplicar al reel</button>
    `;
  }

  function render() {
    if (!$('ctTabs')) return;
    [...$('ctTabs').children].forEach(b => {
      const on = b.dataset.tab === state.tab;
      b.classList.toggle('is-on', on);
      b.style.background = on ? '#f5b942' : '';
      b.style.color = on ? '#1a1205' : '';
    });
    renderBanner();
    $('ctStatus').textContent = '';
    if (state.tab === 'preflight') renderPreflight();
    else if (state.tab === 'builder') renderBuilder();
    else if (state.tab === 'talks') renderTalks();
    else renderClips();
  }

  async function load(silent = false) {
    const seq = ++state.loadSeq;
    state.loading = true;
    if (!silent) $('ctStatus').textContent = '⏳ Cargando…';
    try {
      const [talks, media, status] = await Promise.all([
        api(`${base()}/clone/talks`).catch(err => ({ talks: [], error: err.message })),
        api(`${base()}/media`).catch(() => ({ items: [] })),
        api(`${base()}/character/status`).catch(() => null)
      ]);
      if (seq !== state.loadSeq) return;
      state.talks = talks.talks || [];
      state.media = media.items || [];
      state.status = status;
      // Elegir look por defecto según material disponible
      if (!clipsForLook(state.lookFilter).length) {
        if (clipsForLook('avatar').length) state.lookFilter = 'avatar';
        else if (clipsForLook('clon').length) state.lookFilter = 'clon';
        else if (clipsForLook('unified').length) state.lookFilter = 'unified';
      }
      // Actualizar bloques por defecto si aún no fueron editados
      if (state.blocks.length && !state.blocksTouched) ensureDefaultBlocks(true);
      // Podar IDs de clips que ya no pertenezcan al look activo
      const validIds = new Set(clipsForLook(state.lookFilter).map(c => c.id));
      state.order = state.order.filter(id => validIds.has(id));
      if (!silent) $('ctStatus').textContent = talks.error ? `⚠️ ${talks.error}` : '';
      syncPolling();
    } catch (err) {
      if (seq === state.loadSeq && !silent) $('ctStatus').textContent = `❌ ${err.message}`;
    } finally {
      if (seq === state.loadSeq) state.loading = false;
    }
    if (seq !== state.loadSeq || !$('ctDialog')?.open) return;
    const active = document.activeElement;
    const editingInDialog = silent && active && $('ctDialog').contains(active) && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT');
    if (editingInDialog) renderBanner();
    else render();
  }

  function removeLastOccurrence(id) {
    for (let i = state.order.length - 1; i >= 0; i--) {
      if (state.order[i] === id) { state.order.splice(i, 1); render(); return; }
    }
  }

  function onBodyContextMenu(e) {
    const card = e.target.closest('[data-clip]');
    if (!card) return;
    e.preventDefault();
    removeLastOccurrence(card.dataset.clip);
  }

  async function onBodyClick(e) {
    // 1. Acciones Preflight
    const pre = e.target.closest('[data-pre]')?.dataset.pre;
    if (pre === 'auto-avatar') {
      $('ctDialog').close();
      return window.AvatarAutopilot?.run?.();
    }
    if (pre === 'director-assistant') {
      $('ctDialog').close();
      const styleSel = document.getElementById('directorStyleSelect');
      if (styleSel) {
        styleSel.value = 'asistente';
        styleSel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (window.__reelsFactory?.produceRows) {
        return window.__reelsFactory.produceRows({ force: true });
      }
      const dirBtn = document.getElementById('directorPrepareAll');
      if (dirBtn) return dirBtn.click();
      return toast('Abrí el botón Director y elegí «Avatar + asistente».');
    }

    // 2. Charlas listas
    const loadBtn = e.target.closest('[data-load-talk]');
    if (loadBtn) {
      const t = state.talks.find(x => x.id === loadBtn.dataset.loadTalk);
      if (!t?.video) return;
      loadBtn.disabled = true;
      $('ctStatus').textContent = '⬇️ Bajando la charla…';
      try {
        const subText = (t.phrases || []).join(' ');
        await loadIntoFactory(t.video.url, t.title, { look: t.look || 'avatar', subtitlesText: subText, uploadId: t.video.id || '', activateAvatarMode: true });
        $('ctDialog').close();
        toast(`🎙️ Charla «${t.title}» cargada con modo Avatar activo y subtítulos precargados.`);
      } catch (err) {
        $('ctStatus').textContent = `❌ ${err.message}`;
        loadBtn.disabled = false;
      }
      return;
    }

    // 3. Armar con clips
    const lookBtn = e.target.closest('[data-look]');
    if (lookBtn) {
      const nextLook = lookBtn.dataset.look;
      if (nextLook !== state.lookFilter) { state.lookFilter = nextLook; state.order = []; render(); }
      return;
    }
    const unpickId = e.target.closest('[data-unpick]')?.dataset.unpick;
    if (unpickId) { e.stopPropagation(); return removeLastOccurrence(unpickId); }
    const card = e.target.closest('[data-clip]');
    if (card) { state.order.push(card.dataset.clip); render(); return; }

    // 4. Armador por bloques
    const blkBtn = e.target.closest('[data-block-act]');
    if (blkBtn) {
      const idx = Number(blkBtn.dataset.blockIdx);
      const act = blkBtn.dataset.blockAct;
      if (!Number.isInteger(idx) || idx < 0 || idx >= state.blocks.length) return;
      state.blocksTouched = true;
      if (act === 'up' && idx > 0) {
        const tmp = state.blocks[idx - 1];
        state.blocks[idx - 1] = state.blocks[idx];
        state.blocks[idx] = tmp;
      } else if (act === 'down' && idx < state.blocks.length - 1) {
        const tmp = state.blocks[idx + 1];
        state.blocks[idx + 1] = state.blocks[idx];
        state.blocks[idx] = tmp;
      } else if (act === 'remove') {
        state.blocks.splice(idx, 1);
      }
      return renderBuilder();
    }

    const bAct = e.target.closest('[data-builder]')?.dataset.builder;
    if (bAct === 'add') {
      state.blocksTouched = true;
      const firstSpoken = builderAvatarClips()[0];
      state.blocks.push({
        id: newBlockId(),
        label: `Bloque ${state.blocks.length + 1}`,
        type: 'avatar',
        clipId: firstSpoken?.id || '',
        mediaRef: '',
        mode: 'normal',
        overlayRef: '',
        text: '',
        sub: '',
        duration: 4,
        keepAudio: false
      });
      return renderBuilder();
    }
    if (bAct === 'prejoin') {
      await handleBuilderPrejoin();
      return;
    }
    if (bAct === 'apply') {
      await handleBuilderApply();
      return;
    }
  }

  async function handleBuilderPrejoin() {
    if (state.busy) return;
    const uploadIds = distinctBuilderUploadIds();
    if (uploadIds.length <= 4) return;
    state.busy = true; renderBuilder();
    $('ctStatus').textContent = `🎞️ Pre-uniendo ${uploadIds.length} videos en el puente…`;
    try {
      const r = await api(`${base()}/media/prejoin`, { method: 'POST', body: JSON.stringify({ uploadIds }) });
      const info = [r.clipCount ? `${r.clipCount} clips` : '', r.durationSec ? `${r.durationSec} s` : ''].filter(Boolean).join(' · ');
      toast(`🎞️ Puente pre-unido${info ? ` (${info})` : ''}.`);
      await load(true);
    } catch (err) {
      $('ctStatus').textContent = `❌ ${err.message}`;
    } finally {
      state.busy = false;
      if ($('ctDialog')?.open && state.tab === 'builder') renderBuilder();
    }
  }

  async function handleBuilderApply() {
    if (state.busy || !state.blocks.length) return;
    const rf = window.ReelsFactory;
    if (!rf?.applyCharacterBlocks) {
      $('ctStatus').textContent = '❌ La Fábrica todavía no tiene disponible applyCharacterBlocks.';
      return;
    }
    const payload = buildApplyBlocksPayload();
    state.busy = true; renderBuilder();
    $('ctStatus').textContent = '⏳ Aplicando bloques al reel…';
    try {
      await rf.applyCharacterBlocks(payload);
      $('ctDialog').close();
      toast(`✅ Armador aplicado: ${payload.length} bloque(s) en el reel.`);
    } catch (err) {
      $('ctStatus').textContent = `❌ ${err.message}`;
    } finally {
      state.busy = false;
      if ($('ctDialog')?.open && state.tab === 'builder') renderBuilder();
    }
  }

  async function onFootClick(e) {
    const bAct = e.target.closest('[data-builder]')?.dataset.builder;
    if (bAct === 'apply') return handleBuilderApply();
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'reload') return load();
    if (act === 'clear') { state.order = []; return render(); }
    if (act !== 'compose' || state.busy) return;
    state.busy = true; render();
    $('ctStatus').textContent = `🎞️ Uniendo ${state.order.length} clips en el puente… (puede tardar un par de minutos)`;
    try {
      const r = await api(`${base()}/clone/compose`, { method: 'POST', body: JSON.stringify({ uploadIds: state.order }) });
      const chosenItems = state.order.map(id => state.media.find(c => c.id === id)).filter(Boolean);
      const chosenPhrases = chosenItems.map(itemPhrase).filter(Boolean).join(' ');
      const composeLook = state.lookFilter === 'unified'
        ? (chosenItems.length && chosenItems.every(c => itemLook(c) === 'clon') ? 'clon' : 'avatar')
        : state.lookFilter;
      await loadIntoFactory(r.upload.url, 'clips', { look: composeLook, subtitlesText: chosenPhrases, uploadId: r.upload.id || '', activateAvatarMode: true });
      state.order = [];
      $('ctDialog').close();
      toast(`🎙️ Video unido (${r.clipCount} clips · ${r.durationSec} s) y cargado con modo Avatar y subtítulos.`);
    } catch (err) {
      $('ctStatus').textContent = `❌ ${err.message}`;
    } finally {
      state.busy = false;
      if ($('ctDialog')?.open) render();
    }
  }

  function open(tab) {
    if (!CLIENT_ID) return toast('Abrí la Fábrica desde un cliente para usar su personaje.');
    if (tab) state.tab = tab;
    buildDialog();
    ensureDefaultBlocks();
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
      await loadIntoFactory(job.url, job.title, { look: job.look || 'avatar', subtitlesText: job.subtitlesText || '', activateAvatarMode: true });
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
      b.title = 'Personaje (Avatar & MI Clon): preflight del reel, kit del nicho, charlas, armar con clips y decir texto';
      b.textContent = '🧑 Personaje';
      b.onclick = () => open();
      anchor.insertAdjacentElement('afterend', b);
    }
    setTimeout(takeHandoff, 1500);
    window.addEventListener('storage', e => { if (e.key === HANDOFF_KEY && e.newValue) takeHandoff(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.CloneTalkPanel = Object.freeze({ open });
})();
