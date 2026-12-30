// Configuración del panel admin (Admin → ⚙️ Configuración).
// Junta en una sola pantalla, ordenado por tema, todo lo que antes estaba desparramado:
// interruptores del sistema (settings.systemControls), cola de producción (settings.contentQueue),
// ronda de Meta AI (settings.metaAi), PCs (pc-fleet), clave de Composio, tipografía e intervalo entre bots.
// No cambia claves ni endpoints: guarda en los mismos lugares que las pantallas viejas.
(function () {
  'use strict';
  const G = {
    fetchAdminEndpoint: () => typeof fetchAdminEndpoint === 'function' ? fetchAdminEndpoint : undefined,
    getAdminToken: () => typeof getAdminToken === 'function' ? getAdminToken : undefined,
    bridgeOnline: () => typeof bridgeOnline !== 'undefined' ? bridgeOnline : false,
    bridge: () => typeof bridge === 'function' ? bridge : undefined,
    showToast: () => typeof showToast === 'function' ? showToast : undefined,
    applyFontPreset: () => typeof applyFontPreset === 'function' ? applyFontPreset : undefined,
    overviewData: () => typeof overviewData !== 'undefined' ? overviewData : undefined
  };
  const g = (k) => { try { return G[k]?.(); } catch { return undefined; } };
  const toast = (m) => g('showToast')?.(m);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const bridgeBase = () => (g('bridgeOnline') && g('bridge') && location.origin !== g('bridge')()) ? g('bridge')() : '';

  /** Primero la PC (puente), si no la nube. Igual que el Control del sistema viejo. */
  async function call(path, opts = {}) {
    const fetchFn = g('fetchAdminEndpoint');
    if (typeof fetchFn !== 'function') throw new Error('Sin acceso a la API del panel.');
    const b = bridgeBase();
    if (b) {
      try {
        const r = await fetchFn(b, path, opts, g('getAdminToken')(true));
        if (r?.data?.success) return r.data;
      } catch {}
    }
    const r = await fetchFn('', path, opts, g('getAdminToken')(false));
    if (!r?.data?.success) throw new Error(r?.data?.error || `Error ${r?.resp?.status || ''}`);
    return r.data;
  }
  const put = (path, body) => call(path, { method: 'PUT', body: JSON.stringify(body) });

  // ── Dónde va cada interruptor del sistema ─────────────────────────────────
  // Interruptores que no hacen nada (ningún código los consulta): no se muestran.
  const DEAD = new Set(['meta_api_publish', 'meta_api_stats', 'ig_meta_connect_bots']);
  const PLACE = {
    meta_api_dm_sync: 'cuentas',
    content_production: 'produccion', carousel_meta: 'produccion', carousel_chatgpt: 'produccion',
    meta_api_dm_agent: 'bots', agency_prospect_hunter: 'bots', agency_prospect_dms: 'bots', ig_follow_bot: 'bots',
    ig_browser_publish: 'publicacion',
    ig_browser_dms: 'avanzado', ig_browser_comments: 'avanzado', ig_browser_stats: 'avanzado'
  };
  const SECTIONS = [
    ['cuentas', '🔗', 'Cuentas y conexiones', 'Cómo se conecta el panel con Instagram y Meta.'],
    ['produccion', '🏭', 'Producción y cola', 'Qué se crea solo, cuánto y con qué control de calidad.'],
    ['bots', '🤖', 'IA y bots', 'Agentes que responden, buscan prospectos o siguen cuentas.'],
    ['publicacion', '📤', 'Publicación', 'Cómo y cada cuánto salen las publicaciones.'],
    ['pcs', '🖥️', 'PCs y puente', 'Qué PC hace cada tarea y la conexión con la PC local.'],
    ['avanzado', '🧰', 'Avanzado', 'Respaldos por navegador, apariencia del sitio y otros ajustes.']
  ];
  const FONTS = [['classic', 'Clásica Editorial (Playfair Display + Inter)'], ['modern', 'Moderna (Montserrat + Inter)'], ['minimal', 'Minimalista (Poppins + DM Sans)'], ['warm', 'Cálida Editorial (Lora + Work Sans)'], ['editorial', 'Lujo Contemporáneo (Cormorant Garamond + Plus Jakarta Sans)'], ['luxury', 'Alta Gama (Cinzel + Manrope)'], ['tech', 'Studio Tech (Space Grotesk + Inter)']];
  const PC_NAME = { principal: 'PC principal', segunda: 'Segunda PC' };

  const S = { mount: null, controls: null, queue: null, meta: null, settings: null, pcs: null, composio: null, errors: {}, busy: {}, loading: false };

  async function load() {
    if (S.loading) return;
    S.loading = true; S.errors = {}; paint();
    const job = async (key, fn) => { try { await fn(); } catch (e) { S.errors[key] = e.message || String(e); } };
    await Promise.all([
      job('controls', async () => { S.controls = (await call('/api/agency/admin/system-controls')).controls || []; }),
      job('queue', async () => { S.queue = (await call('/api/agency/admin/content-queue')).settings || null; }),
      job('meta', async () => { S.meta = (await call('/api/agency/admin/meta-ai')).settings || null; }),
      job('settings', async () => { S.settings = (await call('/api/agency/admin/settings')).settings || {}; }),
      job('pcs', async () => { S.pcs = await call('/api/agency/admin/pc-fleet'); }),
      job('composio', async () => { S.composio = await call('/api/agency/admin/composio/status'); })
    ]);
    S.loading = false; paint();
  }

  async function busy(key, fn) {
    if (S.busy[key]) return;
    S.busy[key] = true;
    try { await fn(); } catch (e) { toast('❌ ' + (e.message || e)); }
    S.busy[key] = false; paint();
  }

  // ── Guardado de cada grupo (mismas claves y endpoints que antes) ─────────
  const saveControl = (key, patch) => busy('cc:' + key, async () => {
    const cur = (S.controls || []).find(c => c.key === key) || {};
    const next = { enabled: patch.enabled ?? cur.enabled, reason: patch.reason ?? cur.reason ?? '' };
    if (key === 'content_production' && patch.enabled !== undefined) {
      // Mismo camino que los botones Parar/Arrancar: además despierta la cola al prender.
      try { await call('/api/agency/admin/production/switch', { method: 'POST', body: JSON.stringify({ on: next.enabled }) }); } catch {}
    }
    S.controls = (await put('/api/agency/admin/system-controls', { controls: { [key]: next } })).controls || S.controls;
    toast(patch.enabled === undefined ? '📝 Nota guardada' : `✅ ${cur.label || key}: ${next.enabled ? 'activado' : 'apagado'}`);
  });
  const saveQueue = (patch) => busy('queue', async () => {
    S.queue = (await put('/api/agency/admin/content-queue/settings', { ...S.queue, ...patch })).settings || S.queue;
    toast('🏭 Cola guardada');
  });
  const saveMeta = (patch) => busy('meta', async () => {
    const body = { ...S.meta, ...patch };
    if (patch.pauseMinSec !== undefined) body.pauseMaxSec = Math.round(patch.pauseMinSec * 1.8);
    S.meta = (await put('/api/agency/admin/meta-ai/settings', body)).settings || S.meta;
    toast('🎥 Ronda de Meta AI guardada');
  });
  const saveSettings = (patch, msg) => busy('settings', async () => {
    const res = await put('/api/agency/admin/settings', patch);
    S.settings = res.settings || { ...S.settings, ...patch };
    const ov = g('overviewData'); if (ov) ov.settings = S.settings;
    if (patch.fontPreset) g('applyFontPreset')?.(patch.fontPreset, true);
    toast(msg);
  });
  const savePcs = (patch) => busy('pcs', async () => {
    S.pcs = await put('/api/agency/admin/pc-fleet', patch);
    toast('✅ Reparto de PCs guardado. La otra PC se entera en la próxima sincronización (unos minutos).');
  });
  const syncPcs = () => busy('pcs', async () => {
    const r = await call('/api/agency/admin/pc-fleet/sync-now', { method: 'POST' });
    S.pcs = r.view || S.pcs;
    toast(r.ok ? '☁️ Sincronizado con la nube.' : '⚠️ ' + (r.error || 'No se pudo sincronizar.'));
  });
  const saveComposio = (key) => busy('composio', async () => {
    if (!key) throw new Error('Pegá primero la clave.');
    if (/^ck_/i.test(key)) throw new Error('Esa clave (ck_…) es la de "Sessions & API Key". El panel necesita la clave del proyecto.');
    await put('/api/agency/admin/composio/config', { composioApiKey: key });
    // Si hay PC conectada, la nube también la guarda (igual que la pantalla de conexión de cada cliente)
    if (bridgeBase()) { try { await g('fetchAdminEndpoint')('', '/api/agency/admin/composio/config', { method: 'PUT', body: JSON.stringify({ composioApiKey: key }) }, g('getAdminToken')(false)); } catch {} }
    try { S.composio = await call('/api/agency/admin/composio/status'); } catch {}
    toast('🔑 Clave de Composio guardada');
  });

  // ── Piezas de la pantalla ────────────────────────────────────────────────
  const sw = (attrs, on, dis = '') => `<label class="kscfg-sw"><span>${on ? 'Sí' : 'No'}</span><input type="checkbox" switch ${attrs} ${on ? 'checked' : ''} ${dis} /></label>`;
  const row = (title, desc, control, extra = '') => `<div class="kscfg-row"><div class="kscfg-info"><strong>${title}</strong>${desc ? `<small>${desc}</small>` : ''}${extra}</div><div class="kscfg-ctl">${control}</div></div>`;
  const sel = (attrs, val, opts) => `<select ${attrs}>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const num = (attrs, val, min, max) => `<input type="number" ${attrs} value="${esc(val ?? '')}" min="${min}" max="${max}" />`;
  const err = (k, what) => S.errors[k] ? `<div class="kscfg-warn">⚠️ ${esc(what)}: ${esc(S.errors[k])}</div>` : '';
  const loading = (what) => `<div class="kscfg-muted">${S.loading ? 'Cargando…' : `No disponible: ${esc(what)}`}</div>`;

  function controlRows(section) {
    const list = (S.controls || []).filter(c => !DEAD.has(c.key) && (PLACE[c.key] || 'avanzado') === section);
    return list.map(c => {
      const extra = `<details class="kscfg-note"><summary>Nota: ${esc(c.reason || '—')}</summary><input type="text" data-cc-reason="${esc(c.key)}" value="${esc(c.reason || '')}" maxlength="260" placeholder="Por qué está así (nota interna)" /></details>`;
      const tag = c.usesBrowser ? ' <span class="kscfg-tag">usa Chrome</span>' : '';
      return row(esc(c.label) + tag, esc(c.description), sw(`data-cc="${esc(c.key)}"`, c.enabled, S.busy['cc:' + c.key] ? 'disabled' : ''), extra);
    }).join('');
  }

  function queueRows() {
    const q = S.queue;
    if (!q) return err('queue', 'Cola de producción (necesita la PC conectada)') || loading('cola');
    const yn = [['1', 'Sí'], ['0', 'No']];
    return [
      row('Crear reels solos con videos nuevos', 'Apagado: los videos que suben los clientes quedan en Material sin usar y no se crea ni programa nada solo.', sw('data-q="enabled"', q.enabled)),
      row('Qué crea con cada video', 'Automático decide según el material.', sel('data-q="kind"', q.kind, [['reel', 'Solo reel'], ['both', 'Reel + historia'], ['auto', 'Automático']])),
      row('Al terminar', 'Si Gemini aprueba, lo que llega al puntaje de aprobación se programa sin tu revisión.', sel('data-q="autoPublish"', q.autoPublish ? '1' : '0', [['0', 'Esperar mi aprobación'], ['1', 'Gemini aprueba si el puntaje es alto']])),
      row('Videos por tanda', 'Cuántos videos procesa por vuelta (1 a 8).', num('data-q="maxPerJob"', q.maxPerJob, 1, 8)),
      row('Gemini mira cada video', 'Escribe el guion sobre lo que se ve en el video.', sel('data-q="geminiVideo"', q.geminiVideo === false ? '0' : '1', yn)),
      row('Revisión de calidad', 'Gemini puntúa cada pieza antes de seguir.', sel('data-q="qualityGate"', q.qualityGate === false ? '0' : '1', yn)),
      row('Rehacer si baja de', 'Puntaje mínimo: por debajo, la pieza se rehace (0 a 100).', num('data-q="minScore"', q.minScore ?? 60, 0, 100)),
      row('Aprobar desde', 'Desde este puntaje se aprueba sola (50 a 100).', num('data-q="autoApproveScore"', q.autoApproveScore ?? 80, 50, 100))
    ].join('');
  }

  function metaRows() {
    const m = S.meta;
    if (!m) return err('meta', 'Ronda de Meta AI (necesita la PC conectada)') || loading('Meta AI');
    return [
      row('Ronda diaria de videos con Meta AI', 'Genera videos con Meta AI para cada cliente que lo tenga activado.', sw('data-m="enabled"', m.enabled)),
      row('Videos por cuenta de Meta', 'Cupo diario por cuenta (1 a 20).', num('data-m="videosPerAccount"', m.videosPerAccount, 1, 20)),
      row('Hora de inicio', 'A partir de qué hora arranca la ronda (0 a 23).', num('data-m="startHour"', m.startHour, 0, 23)),
      row('Pausa entre videos (segundos)', 'Pausa mínima; la máxima se calcula sola (×1,8) para parecer humano.', num('data-m="pauseMinSec"', m.pauseMinSec, 5, 600))
    ].join('');
  }

  const ago = iso => {
    const t = Date.parse(iso || '');
    if (!t) return 'nunca';
    const m = Math.round((Date.now() - t) / 60000);
    return m < 1 ? 'recién' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`;
  };
  function pcRows() {
    if (!S.pcs) return err('pcs', 'PCs') || loading('PCs');
    const { fleet = {}, tasks = [], secondActive, runningOn = {}, me, share = {}, created = {} } = S.pcs;
    const st = fleet.status || {};
    const dis = S.busy.pcs || me !== 'principal' ? 'disabled' : '';
    const state = !fleet.secondEnabled ? 'Deshabilitada: todo lo hace esta PC.'
      : secondActive ? '🟢 Habilitada y conectada.' : '🟠 Habilitada pero sin señales hace más de 15 min: la principal retoma sus tareas sola.';
    const taskRows = tasks.map(t => {
      const v = t.split && share.tasks?.[t.key] ? 'ambas' : (fleet.tasks?.[t.key] || 'principal');
      const relay = v !== (runningOn[t.key] || 'principal') ? ' <span class="kscfg-tag">relevo: la hace la principal</span>' : '';
      const opts = [['principal', 'Esta PC (principal)'], ['segunda', 'Segunda PC']];
      if (t.split) opts.push(['ambas', 'Las dos (mitad de clientes c/u)']);
      return row(`${esc(t.icon || '')} ${esc(t.label)}${relay}`, '', sel(`data-pc-task="${esc(t.key)}" ${dis}`, v, opts));
    }).join('');
    const pcCard = pc => {
      const s = st[pc];
      if (!s) return `<li><strong>${PC_NAME[pc]}</strong>: todavía no dio señales.</li>`;
      const working = Array.isArray(s.working) ? s.working : [];
      const box = created[pc];
      const fail = s.lastSyncOk === false ? ` · ⚠️ ${esc(s.lastSyncError || 'falló la sincronización')}` : '';
      return `<li><strong>${PC_NAME[pc]}</strong>${s.host ? ` (${esc(s.host)})` : ''}${pc === me ? ' · este panel' : ''}: última señal ${ago(s.lastSeenAt)}${fail}
        <br><small>${working.length ? '⚙️ ' + working.map(j => esc(j.detalle)).join(' · ') : '😴 Sin nada en curso'}${box ? ` · 📋 creó ${box.total || 0} en ${created.hours || 24} h` : ''}</small></li>`;
    };
    return `${me !== 'principal' ? '<div class="kscfg-warn">Estás en la segunda PC: el reparto se cambia desde el panel de la principal.</div>' : ''}
      ${row('Segunda PC habilitada', esc(state), sw(`data-pc="enable" ${dis}`, fleet.secondEnabled))}
      <div class="kscfg-sub">Quién produce cada cosa <small>(publicar, DMs, estadísticas y calendario los hace siempre la principal)</small></div>
      ${taskRows}
      <div class="kscfg-sub">Estado de cada PC <button type="button" class="kscfg-btn" data-act="pc-sync" ${S.busy.pcs ? 'disabled' : ''}>☁️ Sincronizar ahora</button></div>
      <ul class="kscfg-list">${pcCard('principal')}${pcCard('segunda')}</ul>`;
  }

  function section(key) {
    const s = S.settings || {};
    let body = '';
    if (key === 'cuentas') {
      const c = S.composio;
      const cState = !c ? (S.errors.composio ? `⚠️ ${esc(S.errors.composio)}` : 'Verificando…') : c.configured ? '✅ Clave cargada.' : '⚠️ Falta la clave.';
      body = controlRows('cuentas')
        + row('Clave de Composio', `Cuenta de conexiones que usa la API oficial cuando un cliente no tiene la App de Meta propia. ${cState}`,
          `<input type="password" data-composio-key placeholder="Clave del proyecto" autocomplete="off" /><button type="button" class="kscfg-btn" data-act="composio" ${S.busy.composio ? 'disabled' : ''}>Guardar</button>`)
        + '<div class="kscfg-muted">Para conectar el Instagram de un cliente: abrí el cliente → Ajustes → Redes.</div>';
    } else if (key === 'produccion') {
      body = controlRows('produccion')
        + `<div class="kscfg-sub">Cola de producción</div>${queueRows()}`
        + `<div class="kscfg-sub">Videos con Meta AI</div>${metaRows()}`;
    } else if (key === 'bots') {
      body = controlRows('bots');
    } else if (key === 'publicacion') {
      body = (S.settings ? row('Minutos entre publicaciones de bots', 'Separación entre una publicación automática y la siguiente para no publicar todo junto (0 a 60).', num('data-set="botStaggerMinutes"', s.botStaggerMinutes ?? 5, 0, 60)) : (err('settings', 'Ajustes generales') || loading('ajustes')))
        + controlRows('publicacion');
    } else if (key === 'pcs') {
      const online = g('bridgeOnline');
      body = row('Puente con la PC local', online ? `🟢 Conectado a ${esc(g('bridge')?.() || '')}` : '🔴 Sin conexión con la PC local: lo que necesita la PC (cola, Meta AI, bots) no se puede cambiar.',
        '<button type="button" class="kscfg-btn" data-act="bridge">Cambiar dirección</button>') + pcRows();
    } else if (key === 'avanzado') {
      body = (S.settings ? row('Tipografía del sitio', 'Se aplica a todo el sitio: inicio, portal de clientes y este panel.', sel('data-set="fontPreset"', s.fontPreset || 'classic', FONTS)) : '')
        + row('Landing, textos y servicios', 'Foto principal, textos de la landing y valores del catálogo de servicios.', '<button type="button" class="kscfg-btn" data-act="landing">Abrir editor</button>')
        + '<div class="kscfg-sub">Instagram por navegador (respaldo) <small>Apagados salvo que la API falle: abren Instagram en Chrome.</small></div>'
        + controlRows('avanzado');
    }
    const [, icon, title, sub] = SECTIONS.find(x => x[0] === key);
    return `<section class="kscfg-card" id="kscfg-${key}"><header><h3>${icon} ${esc(title)}</h3><p>${esc(sub)}</p></header>${body}</section>`;
  }

  function render() {
    return `<div class="kscfg">
      <div class="kscfg-head"><div><h2>⚙️ Configuración</h2><p>Todo lo que define cómo trabaja el sistema, ordenado por tema. Cada cambio se guarda al momento.</p></div>
        <button type="button" class="kscfg-btn" data-act="reload" ${S.loading ? 'disabled' : ''}>${S.loading ? 'Cargando…' : '↻ Recargar'}</button></div>
      <nav class="kscfg-nav" aria-label="Secciones de la configuración">${SECTIONS.map(([k, i, t]) => `<a href="#kscfg-${k}" data-jump="${k}">${i} ${esc(t)}</a>`).join('')}</nav>
      ${err('controls', 'Interruptores del sistema')}
      ${SECTIONS.map(([k]) => section(k)).join('')}
    </div>`;
  }
  function paint() { if (S.mount?.isConnected) S.mount.innerHTML = render(); }

  function injectStyles() {
    if (document.getElementById('ksSettingsStyles')) return;
    const st = document.createElement('style');
    st.id = 'ksSettingsStyles';
    st.textContent = `
      .kscfg{display:flex;flex-direction:column;gap:16px;min-width:0}
      .kscfg-head{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}
      .kscfg-head h2{margin:0;font-family:'Playfair Display',serif;font-size:24px;color:var(--ks-gold-text)}
      .kscfg-head p,.kscfg-card header p{margin:4px 0 0;font-size:13px;color:var(--ks-text-muted)}
      .kscfg-nav{display:flex;flex-wrap:wrap;gap:6px;position:sticky;top:0;z-index:2;padding:8px 0;background:var(--ks-ground,transparent)}
      .kscfg-nav a{padding:6px 12px;border-radius:999px;border:1px solid rgba(var(--ks-ink-rgb),.14);font-size:12.5px;font-weight:600;color:var(--ks-text-soft);text-decoration:none;background:var(--ks-card)}
      .kscfg-nav a:hover{border-color:#f5b942;color:var(--ks-text)}
      .kscfg-card{padding:18px 20px;border-radius:18px;background:rgba(var(--ks-ground-rgb),.58);border:1px solid rgba(var(--ks-ink-rgb),.1);display:flex;flex-direction:column;gap:8px;scroll-margin-top:60px}
      .kscfg-card h3{margin:0;font-size:17px;color:var(--ks-text)}
      .kscfg-sub{margin:10px 0 2px;font-size:13px;font-weight:700;color:var(--ks-gold-text);display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .kscfg-sub small{font-weight:400;color:var(--ks-text-muted)}
      .kscfg-row{display:grid;grid-template-columns:1fr auto;gap:8px 16px;align-items:center;padding:11px 14px;border-radius:12px;background:var(--ks-navy);border:1px solid rgba(var(--ks-ink-rgb),.08)}
      .kscfg-info{display:flex;flex-direction:column;gap:3px;min-width:0}
      .kscfg-info strong{font-size:13.5px;color:var(--ks-text)}
      .kscfg-info small,.kscfg-muted{font-size:12px;color:var(--ks-text-muted);line-height:1.4}
      .kscfg-ctl{display:flex;gap:6px;align-items:center;justify-content:flex-end;flex-wrap:wrap}
      .kscfg-ctl select,.kscfg-ctl input[type=number],.kscfg-ctl input[type=password],.kscfg-note input{height:32px;border-radius:8px;padding:0 8px;border:1px solid rgba(var(--ks-ink-rgb),.14);background:rgba(var(--ks-ground-rgb),.55);color:var(--ks-text);font-size:12.5px}
      .kscfg-ctl input[type=number]{width:80px}
      .kscfg-sw{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;font-weight:700;color:var(--ks-text-soft)}
      .kscfg-sw input{width:20px;height:20px;accent-color:#f5b942;cursor:pointer;margin:0}
      .kscfg-btn{height:32px;padding:0 12px;border-radius:9px;border:1px solid rgba(var(--ks-ink-rgb),.14);background:var(--ks-card);color:var(--ks-text);font-weight:600;font-size:12.5px;cursor:pointer}
      .kscfg-btn:disabled{opacity:.55;cursor:not-allowed}
      .kscfg-tag{display:inline-block;font-size:10.5px;font-weight:700;padding:1px 7px;border-radius:999px;background:rgba(245,185,66,.14);color:#fcd34d;vertical-align:middle}
      .kscfg-note summary{cursor:pointer;font-size:11.5px;color:var(--ks-text-muted)}
      .kscfg-note input{width:100%;box-sizing:border-box;margin-top:4px}
      .kscfg-warn{font-size:12.5px;padding:8px 12px;border-radius:10px;background:rgba(251,113,133,.08);color:#fda4af}
      .kscfg-list{margin:0;padding-left:18px;font-size:12.5px;color:var(--ks-text-soft);display:flex;flex-direction:column;gap:6px}
      @media (max-width:640px){.kscfg-row{grid-template-columns:1fr}.kscfg-ctl{justify-content:flex-start}}
    `;
    document.head.appendChild(st);
  }

  function bind(el) {
    if (el.dataset.cfgBound) return;
    el.dataset.cfgBound = '1';
    el.addEventListener('click', (e) => {
      const jump = e.target.closest('[data-jump]');
      if (jump) { e.preventDefault(); document.getElementById('kscfg-' + jump.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      const a = e.target.closest('[data-act]')?.dataset.act;
      if (a === 'reload') load();
      else if (a === 'pc-sync') syncPcs();
      else if (a === 'composio') saveComposio(el.querySelector('[data-composio-key]')?.value.trim());
      else if (a === 'landing') document.getElementById('openGlobalConfigBtn')?.click();
      else if (a === 'bridge') { const p = document.getElementById('floatingBridgePopover'); p?.classList.remove('hidden'); document.getElementById('bridgeUrlInput')?.focus(); }
    });
    el.addEventListener('change', (e) => {
      const t = e.target, d = t.dataset;
      if (d.cc) saveControl(d.cc, { enabled: t.checked });
      else if (d.ccReason) saveControl(d.ccReason, { reason: t.value.trim() });
      else if (d.q) saveQueue({ [d.q]: t.type === 'checkbox' ? t.checked : t.tagName === 'SELECT' && (t.value === '1' || t.value === '0') ? t.value === '1' : t.type === 'number' ? Number(t.value) : t.value });
      else if (d.m) saveMeta({ [d.m]: t.type === 'checkbox' ? t.checked : Number(t.value) });
      else if (d.set === 'botStaggerMinutes') saveSettings({ botStaggerMinutes: Number(t.value) }, `⏱️ ${Number(t.value)} min entre publicaciones de bots`);
      else if (d.set === 'fontPreset') saveSettings({ fontPreset: t.value }, '🔤 Tipografía guardada para todo el sitio');
      else if (d.pc === 'enable') savePcs({ secondEnabled: t.checked });
      else if (d.pcTask) savePcs(t.value === 'ambas' ? { share: { [d.pcTask]: true } } : { tasks: { [d.pcTask]: t.value }, share: { [d.pcTask]: false } });
    });
  }

  function mount(el) {
    if (!el) return;
    injectStyles();
    S.mount = el;
    bind(el);
    paint();
    if (!S.controls && !S.loading) load();
  }

  window.KSSettings = { mount, reload: load };
})();
