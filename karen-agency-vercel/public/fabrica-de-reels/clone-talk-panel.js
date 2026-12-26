/* clone-talk-panel.js — Panel unificado «🧑 Personaje» en la Fábrica de Reels.
 *
 * Reúne Avatar + MI clon + Charlas largas + Decir texto (palabras) en un solo lugar:
 *  - Banner superior: estado del cliente (foto, IG, conteos, cobertura del kit) + «Grabar faltantes del kit».
 *  - «Para este reel» (Preflight): qué frases encajan por tema / universales con el guion actual,
 *    acciones en 1 clic («Armar con Avatar + Asistente», «Armar solo Avatar», «Grabar gancho»).
 *  - «Charlas»: charlas listas (con badge de look), «Usar en el reel» (conservando avatarMode y subtítulos),
 *    «Generar y unir» y «Crear charla desde el guion de este reel».
 *  - «Armar con clips»: selector de look (Solo Avatar / Solo MI Clon, nunca mezclados),
 *    clic derecho / botón − para sacar la última aparición, y «Recortar» para tomas sin separar.
 *  - «Decir texto (palabras)»: planificar palabras grabadas vs faltantes y grabar/unir desde la Fábrica.
 *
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
    wordPlan: null,
    wordText: '',
    busy: false,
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
        isAvatar: true,
        isClone: look === 'clon',
        look,
        avatarPhrase: text,
        clonePhrase: look === 'clon' ? text : '',
        spokenRole: 'charla',
        uploadId: opts.uploadId || '',
        sourceUrl: url
      },
      activateAvatarMode: opts.activateAvatarMode !== false,
      subtitlesText: text
    };
    await rf.loadVideosFromUrls([item]);
  }

  function clipsForLook(look) {
    return state.media.filter(it => {
      if (it.kind !== 'video' || it.status === 'trashed' || it.cloneType === 'complete') return false;
      const l = itemLook(it);
      return l === look && (it.avatarPhrase || it.clonePhrase || it.isAvatarHook || it.isCloneVideo || it.avatarTalkClip);
    });
  }

  function allSpokenClips() {
    return state.media.filter(it => it.kind === 'video' && it.status !== 'trashed' && it.cloneType !== 'complete' && itemLook(it));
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
          <button type="button" class="mini-btn" data-tab="talks">Charlas</button>
          <button type="button" class="mini-btn" data-tab="clips">Armar con clips</button>
          <button type="button" class="mini-btn" data-tab="words">Decir texto (palabras)</button>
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
    $('ctBanner').onclick = onBannerClick;
    $('ctBody').onclick = onBodyClick;
    $('ctBody').addEventListener('contextmenu', onBodyContextMenu);
    $('ctFoot').onclick = onFootClick;
  }

  function stopPolling() {
    if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; }
  }

  function syncPolling() {
    const anyRunning = state.talks.some(t => t.running) || Boolean(state.status?.ready?.browserBusy);
    if (anyRunning && $('ctDialog')?.open && !state.pollTimer) {
      state.pollTimer = setInterval(() => {
        if ($('ctDialog')?.open) load(true);
        else stopPolling();
      }, 6000);
    } else if (!anyRunning) {
      stopPolling();
    }
  }

  function getMissingKitPhrases() {
    const kit = state.status?.kit;
    if (!kit?.functions?.length) return [];
    const targetFns = Array.isArray(kit.missingForFirstVideo) && kit.missingForFirstVideo.length
      ? kit.missingForFirstVideo
      : kit.functions.filter(f => !f.recorded?.length && f.missing?.length).map(f => f.fn);
    const out = [];
    for (const fn of targetFns) {
      const entry = kit.functions.find(f => f.fn === fn);
      const phrase = entry?.missing?.[0];
      if (phrase && !out.includes(phrase)) out.push(phrase);
      if (out.length >= 3) break;
    }
    return out;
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
    const missingPhrases = getMissingKitPhrases();
    const badges = [
      r.hasPhoto ? '✅ Foto' : '⚠️ Sin foto',
      r.hasIgHandle ? '✅ Perfil' : '⚠️ Sin @usuario',
      r.browserBusy ? '⏳ Chrome ocupado' : '🟢 Libre'
    ].join(' · ');
    el.innerHTML = `
      <div style="flex:1;min-width:220px;line-height:1.45">
        <div><strong>${badges}</strong> · ${c.avatarClips || 0} Avatar · ${c.clonePhraseClips || 0} MI Clon · ${c.cloneWordClips || 0} Palabras · ${c.talksReady || 0}/${c.talksTotal || 0} Charlas</div>
        <div style="opacity:.8">Kit del nicho (${esc(r.niche || 'general')}): <strong>${covered}/${totalFns}</strong> funciones${st.plan ? ' · ✅ Recorrido completo listo' : (st.kit?.missingForFirstVideo?.length ? ` · faltan ${st.kit.missingForFirstVideo.length} para primer video completo` : '')}</div>
      </div>
      ${missingPhrases.length ? `<button type="button" class="mini-btn" data-banner="record-kit" ${state.busy || r.browserBusy || !r.hasPhoto || !r.hasIgHandle ? 'disabled' : ''}>⚡ Grabar faltantes del kit (${missingPhrases.length})</button>` : ''}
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
    const hookHasClip = hookText && clips.some(c => itemPhrase(c).toLowerCase() === hookText.toLowerCase());
    const chip = (c, tone) => {
      const look = itemLook(c) === 'clon' ? 'MI clon' : 'Avatar';
      const role = c.spokenRole ? ` · ${c.spokenRole}` : '';
      return `<div style="padding:7px 10px;border-radius:10px;border:1px solid ${tone};font-size:12px;margin-bottom:6px;display:flex;gap:8px;align-items:center">
        <span style="flex:1">“${esc(itemPhrase(c))}”</span>
        <small style="opacity:.75;white-space:nowrap">${esc(look + role)}</small>
      </div>`;
    };
    const r = state.status?.ready || {};
    $('ctBody').innerHTML = `
      <div style="padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.12);margin-bottom:10px">
        <div style="font-size:11px;opacity:.7;text-transform:uppercase">Guion del reel actual</div>
        <div style="font-weight:700;margin-top:2px">${esc(hookText || row.topic || '(sin gancho)')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
          <button type="button" class="mini-btn" data-pre="director-assistant">🎬 Armar con Avatar + Asistente</button>
          <button type="button" class="mini-btn" data-pre="auto-avatar">🧑 Armar solo Avatar</button>
          ${hookText && !hookHasClip ? `<button type="button" class="mini-btn" data-pre="record-hook" ${state.busy || r.browserBusy || !r.hasPhoto || !r.hasIgHandle ? 'disabled' : ''}>🎥 Grabar gancho de este reel</button>` : ''}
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
    const row = currentRow();
    const defaultScript = rowScriptText(row);
    const defaultTitle = String(row?.hook || row?.topic || '').slice(0, 60);
    const createBox = `<details style="margin-bottom:10px;border:1px solid rgba(139,92,246,.3);border-radius:10px;padding:8px 10px">
      <summary style="cursor:pointer;font-weight:700;font-size:12px">➕ Crear charla desde el guion de este reel</summary>
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
        <input id="ctNewTalkTitle" type="text" placeholder="Título de la charla" value="${esc(defaultTitle)}" style="padding:7px 9px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.2);color:inherit">
        <textarea id="ctNewTalkScript" rows="4" placeholder="Una frase por renglón o separadas por punto…" style="padding:7px 9px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.2);color:inherit">${esc(defaultScript)}</textarea>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <label style="font-size:12px;display:flex;align-items:center;gap:5px"><input type="checkbox" id="ctNewTalkConnectors" checked> Sumar conectores rioplatenses</label>
          <button type="button" class="mini-btn" data-talk-act="create-and-run" style="margin-left:auto" ${state.busy ? 'disabled' : ''}>🎙️ Crear, generar y unir</button>
        </div>
      </div>
    </details>`;
    const rowsHtml = list.length ? list.map(t => {
      const lookBadge = t.look === 'clon' ? '🎙️ MI clon' : '🧑 Avatar';
      const detail = t.video ? `✅ lista ${fmt(t.video.durationSec)}` : t.running ? `⏳ ${esc(t.progress || 'generando…')}` : t.missingCount ? `faltan ${t.missingCount} frases` : (t.error ? `⚠️ ${esc(t.error)}` : 'sin unir todavía');
      return `<div style="display:flex;align-items:center;gap:10px;padding:10px;border-radius:12px;border:1px solid rgba(139,92,246,.35);margin-bottom:8px;flex-wrap:wrap">
        <div style="flex:1;min-width:180px">
          <div style="font-weight:700">${esc(t.title)} <span style="font-size:11px;font-weight:400;opacity:.8;margin-left:4px;padding:2px 6px;border-radius:99px;background:rgba(255,255,255,.08)">${lookBadge}${t.kind === 'palabras' ? ' · palabras' : ''}</span></div>
          <div style="font-size:12px;opacity:.75">${(t.phrases || []).length} piezas · ${detail}</div>
        </div>
        ${!t.video && !t.running ? `<button type="button" class="mini-btn" data-run-talk="${esc(t.id)}" ${state.busy ? 'disabled' : ''}>▶ Generar y unir</button>` : ''}
        ${t.video ? `<button type="button" class="mini-btn" data-load-talk="${esc(t.id)}">➕ Usar en el reel</button>` : ''}
      </div>`;
    }).join('')
      : '<div style="padding:20px;text-align:center;opacity:.75">Todavía no hay charlas. Creá una acá arriba desde el guion del reel o armá una en «Armar con clips».</div>';
    $('ctBody').innerHTML = createBox + rowsHtml;
    $('ctFoot').innerHTML = '<button type="button" class="mini-btn" data-act="reload">↻ Actualizar</button>';
  }

  function renderClips() {
    const avCount = clipsForLook('avatar').length;
    const clCount = clipsForLook('clon').length;
    const clips = clipsForLook(state.lookFilter);
    const pos = id => state.order.reduce((a, x, i) => (x === id ? [...a, i + 1] : a), []);
    const lookBar = `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px">
      <button type="button" class="mini-btn" data-look="avatar" style="${state.lookFilter === 'avatar' ? 'background:#f5b942;color:#1a1205' : ''}">🧑 Solo Avatar (${avCount})</button>
      <button type="button" class="mini-btn" data-look="clon" style="${state.lookFilter === 'clon' ? 'background:#f5b942;color:#1a1205' : ''}">🎙️ Solo MI Clon (${clCount})</button>
      <span style="font-size:11px;opacity:.7;margin-left:auto">Nunca se mezclan looks en el mismo video.</span>
    </div>`;
    $('ctBody').innerHTML = lookBar + (clips.length ? `<div style="font-size:12px;opacity:.8;margin-bottom:8px">Tocá los clips en orden (podés repetir conectores). Clic derecho o botón <b>−</b> quita la última vez que lo elegiste.</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px">${clips.map(u => {
        const p = pos(u.id);
        const phrase = itemPhrase(u);
        const unsplit = !isSinglePhrase(u) && phrase.includes(' | ');
        return `<div class="cm-card${p.length ? ' is-sel' : ''}" data-clip="${esc(u.id)}" title="${esc(phrase)}">
          <video src="${esc(u.url)}#t=0.3" muted preload="metadata" playsinline></video>
          ${p.length ? `<span class="cm-badge" style="left:6px;right:auto">#${p.join(', #')}</span><button type="button" class="mini-btn" data-unpick="${esc(u.id)}" title="Quitar última aparición" style="position:absolute;top:6px;right:6px;padding:1px 6px;font-size:12px;z-index:2">−</button>` : ''}
          <div class="cm-meta"><span>“${esc(phrase.slice(0, 70))}”</span><small>${fmt(u.durationSec)}${u.spokenRole ? ` · ${esc(u.spokenRole)}` : ''}${Number(u.usageCount) > 0 ? ` · ${u.usageCount} uso(s)` : ''}</small></div>
          ${unsplit ? `<button type="button" class="mini-btn" data-resplit="${esc(u.id)}" style="margin:4px 6px 6px;font-size:11px">✂️ Recortar</button>` : ''}
        </div>`;
      }).join('')}</div>`
      : `<div style="padding:24px;text-align:center;opacity:.75">No hay clips de ${state.lookFilter === 'clon' ? 'MI Clon' : 'Avatar'}.</div>`);
    const total = state.order.reduce((a, id) => a + (Number(clips.find(c => c.id === id)?.durationSec) || 0), 0);
    $('ctStatus').textContent = state.order.length ? `${state.order.length} clips · ~${Math.round(total)} s` : '';
    $('ctFoot').innerHTML = `<button type="button" class="mini-btn" data-act="clear" ${state.order.length ? '' : 'disabled'}>Vaciar</button>
      <button type="button" class="mini-btn" data-act="compose" ${new Set(state.order).size >= 2 && !state.busy ? '' : 'disabled'}>🎞️ Unir y usar en el reel</button>`;
  }

  function renderWords() {
    const plan = state.wordPlan;
    const planHtml = plan ? `<div style="margin-top:10px;padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.12);font-size:12px">
      <div style="margin-bottom:6px"><strong>${(plan.units || []).length} piezas</strong> · ${plan.missingCount ? `faltan <strong>${plan.missingCount}</strong> (${plan.takesNeeded || 1} toma/s)` : '✅ todas ya están grabadas'}</div>
      <div style="display:flex;flex-wrap:wrap;gap:5px">${(plan.units || []).map(u => `<span style="padding:2px 7px;border-radius:99px;border:1px solid ${u.recorded ? 'rgba(34,197,94,.5)' : 'rgba(245,158,11,.55)'};background:${u.recorded ? 'rgba(34,197,94,.12)' : 'rgba(245,158,11,.12)'}">${esc(u.text)}</span>`).join('')}</div>
    </div>` : '';
    $('ctBody').innerHTML = `<div style="display:flex;flex-direction:column;gap:8px">
      <div style="display:flex;align-items:center;gap:8px">
        <span style="font-size:12px;opacity:.85">Escribí qué querés que diga tu clon palabra por palabra:</span>
        <button type="button" class="mini-btn" data-words="from-reel" style="margin-left:auto">Usar texto del reel actual</button>
      </div>
      <textarea id="ctWordInput" rows="4" placeholder="Ej: Hola, hoy te cuento el error número uno…" style="padding:9px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.2);color:inherit">${esc(state.wordText)}</textarea>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="mini-btn" data-words="plan" ${state.busy ? 'disabled' : ''}>🔍 Ver palabras</button>
        <button type="button" class="mini-btn" data-words="say" ${state.busy ? 'disabled' : ''}>🎙️ Grabar y generar video</button>
      </div>
      ${planHtml}
    </div>`;
    $('ctFoot').innerHTML = '<button type="button" class="mini-btn" data-act="reload">↻ Actualizar</button>';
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
    else if (state.tab === 'talks') renderTalks();
    else if (state.tab === 'clips') renderClips();
    else renderWords();
  }

  async function load(silent = false) {
    if (!silent) $('ctStatus').textContent = '⏳ Cargando…';
    try {
      const [talks, media, status] = await Promise.all([
        api(`${base()}/clone/talks`).catch(err => ({ talks: [], error: err.message })),
        api(`${base()}/media`).catch(() => ({ items: [] })),
        api(`${base()}/character/status`).catch(() => null)
      ]);
      state.talks = talks.talks || [];
      state.media = media.items || [];
      state.status = status;
      // Elegir look por defecto según material disponible
      if (!clipsForLook(state.lookFilter).length) {
        if (clipsForLook('avatar').length) state.lookFilter = 'avatar';
        else if (clipsForLook('clon').length) state.lookFilter = 'clon';
      }
      if (!silent) $('ctStatus').textContent = talks.error ? `⚠️ ${talks.error}` : '';
      syncPolling();
    } catch (err) {
      if (!silent) $('ctStatus').textContent = `❌ ${err.message}`;
    }
    if ($('ctDialog')?.open) render();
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

  async function onBannerClick(e) {
    const b = e.target.closest('[data-banner="record-kit"]');
    if (!b || state.busy) return;
    const hooks = getMissingKitPhrases();
    if (!hooks.length) return;
    state.busy = true; render();
    $('ctStatus').textContent = `⚡ Mandando a grabar ${hooks.length} frase(s) faltantes del kit…`;
    try {
      await api(`${base()}/avatar/generate`, { method: 'POST', body: JSON.stringify({ hooks, maxVideos: 1 }) });
      toast(`⚡ Grabación iniciada: ${hooks.length} frase(s) del kit. Te aviso al terminar.`);
      await load(true);
    } catch (err) {
      $('ctStatus').textContent = `❌ ${err.message}`;
    } finally {
      state.busy = false;
      if ($('ctDialog')?.open) render();
    }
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
      const styleSel = document.getElementById('directorStyle');
      if (styleSel) styleSel.value = 'asistente';
      const dirBtn = document.getElementById('directorStartBtn') || document.getElementById('autoDirectorBtn');
      if (dirBtn) return dirBtn.click();
      return toast('Abrí el botón Director y elegí «Avatar + asistente».');
    }
    if (pre === 'record-hook') {
      const hook = String(currentRow()?.hook || '').trim();
      if (!hook || state.busy) return;
      state.busy = true; render();
      $('ctStatus').textContent = '🎥 Mandando a grabar el gancho de este reel…';
      try {
        await api(`${base()}/avatar/generate`, { method: 'POST', body: JSON.stringify({ hooks: [hook], maxVideos: 1 }) });
        toast('🎥 Grabación del gancho iniciada en el perfil del cliente.');
        await load(true);
      } catch (err) {
        $('ctStatus').textContent = `❌ ${err.message}`;
      } finally {
        state.busy = false;
        if ($('ctDialog')?.open) render();
      }
      return;
    }

    // 2. Charlas
    const talkAct = e.target.closest('[data-talk-act]')?.dataset.talkAct;
    if (talkAct === 'create-and-run') {
      const title = String($('ctNewTalkTitle')?.value || '').trim();
      const script = String($('ctNewTalkScript')?.value || '').trim();
      const withConnectors = Boolean($('ctNewTalkConnectors')?.checked);
      if (!script) return $('ctStatus').textContent = 'Escribí al menos 2 frases para la charla.';
      state.busy = true; render();
      $('ctStatus').textContent = '🎙️ Creando charla y lanzando generación…';
      try {
        const created = await api(`${base()}/clone/talks`, { method: 'POST', body: JSON.stringify({ title, script, withConnectors }) });
        const talkId = created.talk?.id;
        if (talkId) await api(`${base()}/clone/talks/${encodeURIComponent(talkId)}/run`, { method: 'POST', body: '{}' });
        toast('🎙️ Charla creada y generando frases faltantes.');
        await load(true);
      } catch (err) {
        $('ctStatus').textContent = `❌ ${err.message}`;
      } finally {
        state.busy = false;
        if ($('ctDialog')?.open) render();
      }
      return;
    }

    const runTalkId = e.target.closest('[data-run-talk]')?.dataset.runTalk;
    if (runTalkId) {
      state.busy = true;
      $('ctStatus').textContent = '▶ Iniciando generación y unión de la charla…';
      try {
        await api(`${base()}/clone/talks/${encodeURIComponent(runTalkId)}/run`, { method: 'POST', body: '{}' });
        toast('▶ Generando frases faltantes y uniendo la charla.');
        await load(true);
      } catch (err) {
        $('ctStatus').textContent = `❌ ${err.message}`;
      } finally {
        state.busy = false;
        if ($('ctDialog')?.open) render();
      }
      return;
    }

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
    const resplitId = e.target.closest('[data-resplit]')?.dataset.resplit;
    if (resplitId) {
      e.stopPropagation();
      if (state.busy) return;
      state.busy = true;
      $('ctStatus').textContent = '✂️ Recortando la toma en servidor…';
      try {
        const r = await api(`${base()}/media/${encodeURIComponent(resplitId)}/resplit`, { method: 'POST', body: '{}' });
        toast(`✂️ Listo: se separaron ${(r.clips || []).length} clips.`);
        await load(true);
      } catch (err) {
        $('ctStatus').textContent = `❌ ${err.message}`;
      } finally {
        state.busy = false;
        if ($('ctDialog')?.open) render();
      }
      return;
    }
    const card = e.target.closest('[data-clip]');
    if (card) { state.order.push(card.dataset.clip); render(); return; }

    // 4. Decir texto (palabras)
    const wAct = e.target.closest('[data-words]')?.dataset.words;
    if (wAct) {
      const input = $('ctWordInput');
      if (wAct === 'from-reel') {
        state.wordText = rowScriptText(currentRow()).replace(/\n+/g, ' ');
        state.wordPlan = null;
        return render();
      }
      state.wordText = String(input?.value || '').trim();
      if (!state.wordText) return $('ctStatus').textContent = 'Escribí el texto que querés que diga tu clon.';
      state.busy = true; render();
      $('ctStatus').textContent = wAct === 'plan' ? '🔍 Analizando palabras…' : '🎙️ Grabando palabras faltantes y generando video…';
      try {
        if (wAct === 'plan') {
          state.wordPlan = await api(`${base()}/clone/words/plan`, { method: 'POST', body: JSON.stringify({ text: state.wordText }) });
          $('ctStatus').textContent = state.wordPlan.missingCount ? `Faltan ${state.wordPlan.missingCount} palabra(s)` : '✅ Todas las palabras están grabadas';
        } else {
          const r = await api(`${base()}/clone/words/say`, { method: 'POST', body: JSON.stringify({ text: state.wordText }) });
          toast('🎙️ Video de palabras en marcha. Revisá la pestaña «Charlas».');
          state.tab = 'talks';
          await load(true);
        }
      } catch (err) {
        $('ctStatus').textContent = `❌ ${err.message}`;
      } finally {
        state.busy = false;
        if ($('ctDialog')?.open) render();
      }
    }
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
      const chosenPhrases = state.order.map(id => itemPhrase(state.media.find(c => c.id === id))).filter(Boolean).join(' ');
      await loadIntoFactory(r.upload.url, 'clips', { look: state.lookFilter, subtitlesText: chosenPhrases, uploadId: r.upload.id || '', activateAvatarMode: true });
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
