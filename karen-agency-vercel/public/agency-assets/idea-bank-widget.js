// 🎬 Centro de Ideas, Guiones y Plan Diario de Métricas (Studio KS)
// Botón flotante apilado limpiamente ARRIBA de "Equipo IA" (sin encimar el reproductor de música).
// Pestañas: Ideas y Guiones (con Fabricar Reel / Fabricar Carrusel) + Plan Diario (métricas reales e historial).
(function () {
  'use strict';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const STATUS_META = {
    lista: { label: 'Lista', color: '#60a5fa', bg: 'rgba(96,165,250,0.16)' },
    aprobada: { label: 'Aprobada', color: '#34d399', bg: 'rgba(52,211,153,0.16)' },
    en_revision: { label: 'En revisión', color: '#fbbf24', bg: 'rgba(251,191,36,0.16)' },
    producida: { label: 'Producida', color: '#c084fc', bg: 'rgba(192,132,252,0.16)' },
    descartada: { label: 'Descartada', color: '#9ca3af', bg: 'rgba(156,163,175,0.16)' }
  };

  function authHeaders() {
    const h = { 'Content-Type': 'application/json' };
    try {
      const onLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
      const tok = (onLocal ? localStorage.getItem('karen_admin_bridge_token') : '') || localStorage.getItem('karen_admin_token') || '';
      if (tok) h.Authorization = `Bearer ${tok}`;
    } catch {}
    return h;
  }

  function apiBase() {
    try { return /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? location.origin : ''; }
    catch { return ''; }
  }

  async function apiReq(url, opts = {}) {
    const res = await fetch(apiBase() + url, { ...opts, headers: { ...authHeaders(), ...(opts.headers || {}) } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }

  const state = {
    open: false,
    tab: 'ideas', // 'ideas' | 'plan' | 'whatsapp'
    clients: [],
    clientId: '',
    status: 'all',
    ideas: [],
    counts: {},
    growth: null,
    growthAll: [],
    loading: false,
    busy: '',
    editingId: null,
    creating: false,
    toast: ''
  };

  function activeClientFromHost() {
    try {
      const c = typeof window.currentClient === 'function' ? window.currentClient() : null;
      return c?.id || '';
    } catch { return ''; }
  }

  function setToast(msg) {
    state.toast = msg;
    render();
    setTimeout(() => { if (state.toast === msg) { state.toast = ''; render(); } }, 4200);
  }

  function syncFabPosition() {
    const fab = document.getElementById('ks-ib-toggle');
    if (!fab) return;
    const chatFab = document.querySelector('.ksw-fab');
    if (chatFab) {
      const r = chatFab.getBoundingClientRect();
      if (r.height > 0 && r.top > 0) {
        const bottomPx = Math.round(window.innerHeight - r.top + 10);
        fab.style.bottom = `${Math.max(82, bottomPx)}px`;
        fab.style.right = `${Math.max(12, Math.round(window.innerWidth - r.right))}px`;
        return;
      }
    }
    fab.style.bottom = '138px';
    fab.style.right = '16px';
  }

  async function loadClients() {
    try {
      const data = await apiReq('/api/agency/admin/clients');
      state.clients = Array.isArray(data.clients) ? data.clients : (Array.isArray(data.data) ? data.data : []);
      if (!state.clientId) {
        const hostId = activeClientFromHost();
        if (hostId && state.clients.some(c => c.id === hostId)) state.clientId = hostId;
      }
    } catch {}
  }

  async function loadIdeas() {
    state.loading = true;
    render();
    try {
      const qs = new URLSearchParams();
      if (state.clientId) qs.set('clientId', state.clientId);
      if (state.status && state.status !== 'all') qs.set('status', state.status);
      const data = await apiReq(`/api/agency/admin/idea-bank?${qs.toString()}`);
      state.ideas = Array.isArray(data.ideas) ? data.ideas : [];
      state.counts = data.counts || {};
    } catch (err) {
      setToast(`No se pudo cargar el banco: ${err.message}`);
    } finally {
      state.loading = false;
      render();
    }
  }

  async function loadGrowth() {
    state.loading = true;
    render();
    try {
      if (state.clientId) {
        state.growth = await apiReq(`/api/agency/admin/growth-advisor?clientId=${encodeURIComponent(state.clientId)}`);
        state.growthAll = [];
      } else {
        const data = await apiReq('/api/agency/admin/growth-advisor');
        state.growthAll = Array.isArray(data.clients) ? data.clients : [];
        state.growth = null;
      }
    } catch (err) {
      setToast(`No se pudo cargar el plan diario: ${err.message}`);
    } finally {
      state.loading = false;
      render();
    }
  }

  function injectStyles() {
    if (document.getElementById('ks-idea-bank-style')) return;
    const style = document.createElement('style');
    style.id = 'ks-idea-bank-style';
    style.textContent = `
      .ks-ib-fab {
        position: fixed; right: 16px; bottom: 138px; z-index: 9989;
        display: inline-flex; align-items: center; gap: 8px;
        background: linear-gradient(135deg, #0C1322, #1E293B);
        color: #f8fafc; border: 1px solid rgba(251,191,36,0.48);
        border-radius: 999px; height: 42px; padding: 0 14px; cursor: pointer;
        font: 700 12.5px/1 system-ui, -apple-system, sans-serif;
        box-shadow: 0 10px 26px rgba(0,0,0,0.45);
        transition: transform .14s ease, border-color .14s ease, bottom .18s ease;
      }
      .ks-ib-fab:hover { border-color: #fbbf24; transform: translateY(-1px); }
      .ks-ib-panel {
        position: fixed; right: 16px; bottom: 78px; z-index: 9995;
        width: min(790px, calc(100vw - 28px)); max-height: min(84vh, 740px);
        display: flex; flex-direction: column; overflow: hidden;
        background: rgba(11, 20, 26, 0.98); color: #f1f5f9;
        border: 1px solid #323949; border-radius: 16px;
        box-shadow: 0 24px 70px rgba(0,0,0,0.7);
        font-family: system-ui, -apple-system, sans-serif;
      }
      .ks-ib-hdr {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        padding: 12px 16px; border-bottom: 1px solid #263042; background: #141B2B;
      }
      .ks-ib-hdr h3 { margin: 0; font-size: 14.5px; font-weight: 700; color: #f8fafc; }
      .ks-ib-hdr p { margin: 2px 0 0; font-size: 11px; color: #94a3b8; }
      .ks-ib-tabs { display: flex; gap: 6px; padding: 8px 14px; background: #101725; border-bottom: 1px solid #263042; }
      .ks-ib-tab {
        padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer;
        border: 1px solid rgba(148,163,184,0.22); background: transparent; color: #cbd5e1;
      }
      .ks-ib-tab.active { background: #fbbf24; color: #0f172a; border-color: #fbbf24; }
      .ks-ib-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 14px; border-bottom: 1px solid rgba(148,163,184,0.14); }
      .ks-ib-sel, .ks-ib-inp, .ks-ib-txt {
        background: #0f172a; color: #f1f5f9; border: 1px solid rgba(148,163,184,0.3);
        border-radius: 8px; padding: 6px 9px; font-size: 12px;
      }
      .ks-ib-txt { width: 100%; min-height: 76px; resize: vertical; }
      .ks-ib-btn {
        background: #1e293b; color: #e2e8f0; border: 1px solid rgba(148,163,184,0.3);
        border-radius: 8px; padding: 6px 10px; font-size: 11.5px; font-weight: 600; cursor: pointer;
      }
      .ks-ib-btn:hover { background: #334155; }
      .ks-ib-btn.reel { background: #d97706; border-color: #f59e0b; color: #fff; }
      .ks-ib-btn.carousel { background: #2563eb; border-color: #3b82f6; color: #fff; }
      .ks-ib-btn.ok { background: #059669; border-color: #10b981; color: #fff; }
      .ks-ib-btn.warn { background: rgba(251,191,36,0.16); border-color: rgba(251,191,36,0.45); color: #fde68a; }
      .ks-ib-btn.danger { background: rgba(239,68,68,0.15); border-color: rgba(239,68,68,0.4); color: #fca5a5; }
      .ks-ib-pills { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 14px; border-bottom: 1px solid rgba(148,163,184,0.12); }
      .ks-ib-pill { padding: 3px 9px; border-radius: 999px; font-size: 11px; cursor: pointer; border: 1px solid rgba(148,163,184,0.25); background: transparent; color: #cbd5e1; }
      .ks-ib-pill.active { background: #fbbf24; color: #0f172a; border-color: #fbbf24; font-weight: 700; }
      .ks-ib-body { flex: 1; overflow-y: auto; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
      .ks-ib-card { background: rgba(30,41,59,0.68); border: 1px solid rgba(148,163,184,0.2); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 7px; }
      .ks-ib-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
      .ks-ib-hook { font-size: 13.5px; font-weight: 700; color: #fef3c7; }
      .ks-ib-meta { font-size: 11px; color: #94a3b8; display: flex; flex-wrap: wrap; gap: 8px; }
      .ks-ib-badge { padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 700; white-space: nowrap; }
      .ks-ib-beats { font-size: 12px; color: #cbd5e1; padding-left: 16px; margin: 2px 0; }
      .ks-ib-note { font-size: 11.5px; color: #fde68a; background: rgba(251,191,36,0.08); border-radius: 8px; padding: 6px 8px; }
      .ks-ib-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
      .ks-ib-form { display: flex; flex-direction: column; gap: 7px; background: rgba(15,23,42,0.9); border: 1px solid rgba(251,191,36,0.35); border-radius: 12px; padding: 12px; }
      .ks-ib-toast { padding: 7px 14px; background: #065f46; color: #d1fae5; font-size: 12px; font-weight: 600; }
      .ks-ib-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
      .ks-ib-kpi { background: #0f172a; border: 1px solid #263042; border-radius: 10px; padding: 8px 10px; }
      .ks-ib-kpi strong { display: block; font-size: 16px; color: #f8fafc; }
      .ks-ib-kpi span { font-size: 10.5px; color: #94a3b8; }
      .ks-ib-plan-hero { background: linear-gradient(135deg, rgba(217,119,6,0.22), rgba(37,99,235,0.16)); border: 1px solid rgba(251,191,36,0.4); border-radius: 12px; padding: 12px; }
    `;
    document.head.appendChild(style);
  }

  function renderForm(idea = null) {
    const isNew = !idea;
    const beatsText = (idea?.beats || []).map(b => `${b.role ? b.role + ': ' : ''}${b.text}`).join('\n');
    return `
      <form class="ks-ib-form" data-form-id="${esc(idea?.id || 'new')}">
        <div style="font-size:12.5px;font-weight:700;color:#fbbf24">${isNew ? 'Nueva idea / guion' : 'Editar idea / guion'}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <select class="ks-ib-sel" name="format">
            <option value="reel" ${(idea?.format || 'reel') === 'reel' ? 'selected' : ''}>Reel</option>
            <option value="carrusel" ${idea?.format === 'carrusel' ? 'selected' : ''}>Carrusel</option>
            <option value="historia" ${idea?.format === 'historia' ? 'selected' : ''}>Historia</option>
          </select>
          <select class="ks-ib-sel" name="status">
            ${Object.entries(STATUS_META).map(([k, m]) => `<option value="${k}" ${(idea?.status || 'lista') === k ? 'selected' : ''}>${m.label}</option>`).join('')}
          </select>
        </div>
        <input class="ks-ib-inp" name="title" placeholder="Título interno" value="${esc(idea?.title || '')}" />
        <input class="ks-ib-inp" name="hook" placeholder="Gancho (≤7 palabras, directo)" value="${esc(idea?.hook || '')}" required />
        <textarea class="ks-ib-txt" name="beats" placeholder="Guion por líneas (una frase por línea, ej: gancho: ...)">${esc(beatsText)}</textarea>
        <input class="ks-ib-inp" name="visualPlan" placeholder="Cómo armar la pieza (plan visual)" value="${esc(idea?.visualPlan || '')}" />
        <input class="ks-ib-inp" name="cta" placeholder="Cierre / pregunta para comentar o guardar" value="${esc(idea?.cta || '')}" />
        <input class="ks-ib-inp" name="reviewNotes" placeholder="Notas de revisión (opcional)" value="${esc(idea?.reviewNotes || '')}" />
        <div class="ks-ib-actions">
          <button type="submit" class="ks-ib-btn ok">Guardar</button>
          <button type="button" class="ks-ib-btn" data-cancel-form>Cancelar</button>
        </div>
      </form>
    `;
  }

  function renderCard(idea) {
    if (state.editingId === idea.id) return renderForm(idea);
    const meta = STATUS_META[idea.status] || STATUS_META.lista;
    const scoreTxt = idea.score != null ? `${idea.score}/100` : 'Sin nota';
    const ready = ['lista', 'aprobada'].includes(idea.status);
    return `
      <div class="ks-ib-card">
        <div class="ks-ib-card-top">
          <div>
            <div class="ks-ib-hook">${esc(idea.hook || idea.title)}</div>
            <div class="ks-ib-meta">
              <span>${esc(idea.clientName || 'Sin perfil')} · ${esc((idea.niche || '').slice(0, 26))}</span>
              <span>Formato: <strong>${esc(idea.format || 'reel')}</strong></span>
              <span>Nota: <strong>${esc(scoreTxt)}</strong></span>
            </div>
          </div>
          <span class="ks-ib-badge" style="color:${meta.color};background:${meta.bg}">${meta.label}</span>
        </div>
        ${(idea.beats || []).length ? `<ul class="ks-ib-beats">${idea.beats.slice(0, 6).map(b => `<li><strong>${esc(b.role || 'bloque')}:</strong> ${esc(b.text)}${b.visual ? ` <span style="color:#94a3b8">[${esc(b.visual)}]</span>` : ''}</li>`).join('')}</ul>` : ''}
        ${idea.visualPlan ? `<div style="font-size:11.5px;color:#93c5fd"><strong>Armado:</strong> ${esc(idea.visualPlan)}</div>` : ''}
        ${idea.cta ? `<div style="font-size:11.5px;color:#a7f3d0"><strong>Cierre:</strong> ${esc(idea.cta)}</div>` : ''}
        ${idea.reviewNotes ? `<div class="ks-ib-note"><strong>Revisión:</strong> ${esc(idea.reviewNotes)}</div>` : ''}
        <div class="ks-ib-actions">
          ${ready ? `<button class="ks-ib-btn reel" data-produce="${esc(idea.id)}:reel">🎬 Fabricar Reel</button>` : ''}
          ${ready ? `<button class="ks-ib-btn carousel" data-produce="${esc(idea.id)}:carrusel">🖼️ Fabricar Carrusel</button>` : ''}
          ${idea.status !== 'aprobada' ? `<button class="ks-ib-btn ok" data-status="${esc(idea.id)}:aprobada">Aprobar</button>` : ''}
          ${idea.status !== 'en_revision' ? `<button class="ks-ib-btn warn" data-status="${esc(idea.id)}:en_revision">En revisión</button>` : ''}
          <button class="ks-ib-btn" data-edit="${esc(idea.id)}">Editar</button>
          <button class="ks-ib-btn danger" data-del="${esc(idea.id)}">Borrar</button>
        </div>
      </div>
    `;
  }

  function renderGrowthBlock(snap, label = '') {
    const latest = snap?.latest;
    const m = snap?.liveMetrics || latest?.metrics;
    const f = m?.formats || {};
    return `
      <div class="ks-ib-card">
        <div class="ks-ib-plan-hero">
          <div style="font-size:11px;color:#fde68a;font-weight:700;text-transform:uppercase;letter-spacing:.04em">${label ? `${esc(label)} · ` : ''}Recomendación para hoy ${latest?.dateKey ? `(${esc(latest.dateKey)})` : ''}</div>
          <div style="font-size:16px;font-weight:800;color:#fff;margin-top:3px">${latest?.plan?.headline ? `Publicar: ${esc(latest.plan.headline)}` : 'Todavía sin análisis de hoy'}</div>
          ${latest?.plan?.reason ? `<div style="font-size:12px;color:#e2e8f0;margin-top:5px">${esc(latest.plan.reason)}</div>` : '<div style="font-size:12px;color:#cbd5e1;margin-top:4px">Tocá “↻ Analizar métricas” para estudiar las cifras reales y guardar el plan de hoy.</div>'}
          ${latest?.plan?.learningNote ? `<div style="font-size:11.5px;color:#a7f3d0;margin-top:6px"><strong>Aprendizaje guardado:</strong> ${esc(latest.plan.learningNote)}</div>` : ''}
        </div>
        ${m ? `
          <div class="ks-ib-grid">
            <div class="ks-ib-kpi"><strong>${m.totalPosts}</strong><span>Posts totales (${m.measuredPosts} medidos)</span></div>
            <div class="ks-ib-kpi"><strong>${f.reel?.last7d ?? 0}</strong><span>Reels últimos 7d · eng ${f.reel?.avgEngagement ?? '—'}</span></div>
            <div class="ks-ib-kpi"><strong>${f.carrusel?.last7d ?? 0}</strong><span>Carruseles 7d · eng ${f.carrusel?.avgEngagement ?? '—'}</span></div>
            <div class="ks-ib-kpi"><strong>${m.pendingVideos} / ${m.pendingPhotos}</strong><span>Videos / fotos listos</span></div>
          </div>
        ` : ''}
        ${(snap?.history || []).length > 1 ? `
          <div style="font-size:11px;color:#94a3b8;margin-top:4px"><strong>Historial guardado (${snap.history.length} días):</strong></div>
          <ul class="ks-ib-beats">
            ${snap.history.slice(0, 6).map(h => `<li><strong>${esc(h.dateKey)}:</strong> ${esc(h.plan?.headline || '—')} ${h.plan?.learningNote ? `— <span style="color:#a7f3d0">${esc(h.plan.learningNote)}</span>` : ''}</li>`).join('')}
          </ul>
        ` : ''}
      </div>
    `;
  }

  function renderWhatsAppTab() {
    const c = state.clients.find(x => x.id === state.clientId);
    const name = c ? (c.name || c.businessName) : 'cada cliente';
    return `
      <div class="ks-ib-card">
        <div class="ks-ib-plan-hero" style="background:linear-gradient(135deg, rgba(16,185,129,0.22), rgba(5,150,105,0.12));border-color:rgba(52,211,153,0.45)">
          <div style="font-size:11px;color:#6ee7b7;font-weight:700;text-transform:uppercase;letter-spacing:.04em">Sector WhatsApp · API Oficial de Meta</div>
          <div style="font-size:16px;font-weight:800;color:#fff;margin-top:3px">Listo para conectar ${esc(name)}</div>
          <div style="font-size:12px;color:#e2e8f0;margin-top:5px">Conectando la API oficial de WhatsApp Business podés responder mensajes en automático con chatbot, calificar interesados y ofrecer este servicio desde tu panel.</div>
        </div>
        <div class="ks-ib-grid">
          <div class="ks-ib-kpi"><strong>1.000 / mes</strong><span>Conversaciones de servicio gratis</span></div>
          <div class="ks-ib-kpi"><strong>72 hs gratis</strong><span>Si el cliente llega desde un anuncio Meta</span></div>
          <div class="ks-ib-kpi"><strong>Chatbot 24/7</strong><span>Respuestas automáticas + derivación</span></div>
          <div class="ks-ib-kpi"><strong>Sin CRM extra</strong><span>Todo centralizado en tu panel</span></div>
        </div>
        <div style="font-size:12px;color:#cbd5e1;line-height:1.45">
          <strong style="color:#fef3c7">Qué se necesita para activarlo en ${esc(name)}:</strong>
          <ul class="ks-ib-beats" style="margin-top:6px">
            <li>Un número de teléfono dedicado (o migrar el número de WhatsApp Business a la API oficial).</li>
            <li>Cuenta de Meta Business verificada y token de acceso de WhatsApp Cloud API.</li>
            <li>Definir mensajes automáticos de bienvenida, preguntas frecuentes y palabra clave para pasar a humano.</li>
          </ul>
          <div style="margin-top:8px;font-size:11.5px;color:#94a3b8">Costo real: los primeros 1.000 chats iniciados por el cliente cada mes son gratis; solo se cobran los envíos promocionales o recordatorios iniciados por la agencia fuera de la ventana de 24 hs.</div>
        </div>
      </div>
    `;
  }

  function renderProfileInlineBar() {
    // La barra integrada ahora la dibuja admin-design.js justo debajo de las 4 estadísticas.
  }

  function ensureRoot() {
    let root = document.getElementById('ks-idea-bank-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'ks-idea-bank-root';
      document.body.appendChild(root);
    }
    return root;
  }

  function render() {
    injectStyles();
    const root = ensureRoot();
    const readyCount = (state.counts.lista || 0) + (state.counts.aprobada || 0);
    if (!state.open) {
      root.innerHTML = `<button class="ks-ib-fab" id="ks-ib-toggle" title="Ideas, guiones y plan diario por perfil">🎬 Ideas y Plan${readyCount ? ` <span style="background:#fbbf24;color:#0f172a;border-radius:999px;padding:1px 6px;font-size:10.5px">${readyCount}</span>` : ''}</button>`;
      syncFabPosition();
      root.querySelector('#ks-ib-toggle').onclick = () => {
        state.open = true;
        loadClients().then(() => state.tab === 'plan' ? loadGrowth() : loadIdeas());
      };
      return;
    }

    const pills = [
      ['all', 'Todas'],
      ['aprobada', `Aprobadas (${state.counts.aprobada || 0})`],
      ['lista', `Listas (${state.counts.lista || 0})`],
      ['en_revision', `En revisión (${state.counts.en_revision || 0})`],
      ['producida', `Producidas (${state.counts.producida || 0})`],
      ['descartada', `Descartadas (${state.counts.descartada || 0})`]
    ];

    root.innerHTML = `
      <button class="ks-ib-fab" id="ks-ib-toggle">🎬 Cerrar</button>
      <div class="ks-ib-panel">
        <div class="ks-ib-hdr">
          <div>
            <h3>🎬 Ideas, Guiones y Plan Diario</h3>
            <p>Aprobación automática · Producción directa de Reels y Carruseles · Métricas reales</p>
          </div>
          <button class="ks-ib-btn" id="ks-ib-close">✕</button>
        </div>
        <div class="ks-ib-tabs">
          <button class="ks-ib-tab ${state.tab === 'ideas' ? 'active' : ''}" data-tab="ideas">🎬 Ideas y Guiones</button>
          <button class="ks-ib-tab ${state.tab === 'plan' ? 'active' : ''}" data-tab="plan">📊 Plan Diario (Métricas)</button>
          <button class="ks-ib-tab ${state.tab === 'whatsapp' ? 'active' : ''}" data-tab="whatsapp">💬 WhatsApp</button>
        </div>
        ${state.toast ? `<div class="ks-ib-toast">${esc(state.toast)}</div>` : ''}
        <div class="ks-ib-bar">
          <select class="ks-ib-sel" id="ks-ib-client">
            <option value="">Todos los perfiles</option>
            ${state.clients.map(c => `<option value="${esc(c.id)}" ${state.clientId === c.id ? 'selected' : ''}>${esc(c.name || c.businessName)} (${esc((c.niche || '').slice(0, 22))})</option>`).join('')}
          </select>
          ${state.tab === 'ideas' ? `
            <button class="ks-ib-btn ok" id="ks-ib-new">+ Nueva idea</button>
            <button class="ks-ib-btn reel" id="ks-ib-gen" ${state.busy ? 'disabled' : ''}>${state.busy === 'gen' ? 'Generando…' : '✨ Generar con IA'}</button>
            <button class="ks-ib-btn warn" id="ks-ib-rev" ${state.busy ? 'disabled' : ''}>${state.busy === 'rev' ? 'Revisando…' : '🧠 Auto-aprobar / Revisar'}</button>
          ` : state.tab === 'plan' ? `
            <button class="ks-ib-btn reel" id="ks-ib-analyze" ${state.busy ? 'disabled' : ''}>${state.busy === 'an' ? 'Estudiando…' : '↻ Analizar métricas reales'}</button>
          ` : ''}
        </div>
        ${state.tab === 'ideas' ? `<div class="ks-ib-pills">${pills.map(([k, lbl]) => `<button class="ks-ib-pill ${state.status === k ? 'active' : ''}" data-pill="${k}">${lbl}</button>`).join('')}</div>` : ''}
        <div class="ks-ib-body">
          ${state.tab === 'ideas' ? `
            ${state.creating ? renderForm(null) : ''}
            ${state.loading ? '<div style="color:#94a3b8;font-size:13px;padding:12px">Cargando ideas…</div>' : ''}
            ${!state.loading && !state.ideas.length && !state.creating ? '<div style="color:#94a3b8;font-size:13px;padding:12px">No hay ideas en este filtro. Probá “✨ Generar con IA”.</div>' : ''}
            ${!state.loading ? state.ideas.map(renderCard).join('') : ''}
          ` : state.tab === 'plan' ? `
            ${state.loading ? '<div style="color:#94a3b8;font-size:13px;padding:12px">Leyendo métricas reales…</div>' : ''}
            ${!state.loading && state.growth ? renderGrowthBlock(state.growth) : ''}
            ${!state.loading && state.growthAll.length ? state.growthAll.map(g => renderGrowthBlock(g, g.clientName)).join('') : ''}
          ` : renderWhatsAppTab()}
        </div>
      </div>
    `;
    syncFabPosition();

    root.querySelector('#ks-ib-toggle').onclick = () => { state.open = false; render(); };
    root.querySelector('#ks-ib-close').onclick = () => { state.open = false; render(); };
    root.querySelector('#ks-ib-client').onchange = e => {
      state.clientId = e.target.value; state.editingId = null;
      if (state.tab === 'plan') loadGrowth();
      else if (state.tab === 'ideas') loadIdeas();
      else render();
    };
    root.querySelectorAll('[data-tab]').forEach(t => {
      t.onclick = () => {
        state.tab = t.dataset.tab;
        if (state.tab === 'plan') loadGrowth();
        else if (state.tab === 'ideas') loadIdeas();
        else render();
      };
    });
    if (state.tab === 'whatsapp') return;

    if (state.tab === 'plan') {
      const anBtn = root.querySelector('#ks-ib-analyze');
      if (anBtn) anBtn.onclick = async () => {
        state.busy = 'an'; render();
        try {
          await apiReq('/api/agency/admin/growth-advisor/analyze', {
            method: 'POST',
            body: JSON.stringify({ clientId: state.clientId || '', useAI: true })
          });
          setToast('Estudio diario de métricas guardado en el historial.');
          await loadGrowth();
        } catch (err) { setToast(`Error analizando: ${err.message}`); }
        finally { state.busy = ''; render(); }
      };
      return;
    }

    root.querySelector('#ks-ib-new').onclick = () => { state.creating = true; state.editingId = null; render(); };
    root.querySelectorAll('[data-pill]').forEach(el => {
      el.onclick = () => { state.status = el.dataset.pill; loadIdeas(); };
    });
    root.querySelector('#ks-ib-gen').onclick = async () => {
      state.busy = 'gen'; render();
      try {
        const res = await apiReq('/api/agency/admin/idea-bank/generate', {
          method: 'POST', body: JSON.stringify({ clientId: state.clientId || '', count: 2 })
        });
        const totalAdded = (res.results || []).reduce((a, r) => a + (r.added || 0), 0);
        setToast(`Se agregaron ${totalAdded} idea(s) nueva(s).`);
        await loadIdeas();
      } catch (err) { setToast(`Error generando ideas: ${err.message}`); }
      finally { state.busy = ''; render(); }
    };
    root.querySelector('#ks-ib-rev').onclick = async () => {
      state.busy = 'rev'; render();
      try {
        const res = await apiReq('/api/agency/admin/idea-bank/review', {
          method: 'POST', body: JSON.stringify({ clientId: state.clientId || '', limit: 10 })
        });
        setToast(`Revisados: ${res.reviewed} · Aprobados: ${res.approved} · En revisión: ${res.flagged}`);
        await loadIdeas();
      } catch (err) { setToast(`Error revisando: ${err.message}`); }
      finally { state.busy = ''; render(); }
    };
    root.querySelectorAll('[data-cancel-form]').forEach(btn => {
      btn.onclick = () => { state.creating = false; state.editingId = null; render(); };
    });
    root.querySelectorAll('form[data-form-id]').forEach(form => {
      form.onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(form);
        const lines = String(fd.get('beats') || '').split('\n').map(l => l.trim()).filter(Boolean);
        const beats = lines.map((line, i) => {
          const m = line.match(/^([^:]{2,20}):\s*(.+)$/);
          return m ? { role: m[1].trim(), text: m[2].trim(), visual: '', sfx: '' } : { role: i === 0 ? 'gancho' : 'bloque', text: line, visual: '', sfx: '' };
        });
        const payload = {
          format: String(fd.get('format') || 'reel'),
          title: String(fd.get('title') || '').trim(),
          hook: String(fd.get('hook') || '').trim(),
          visualPlan: String(fd.get('visualPlan') || '').trim(),
          cta: String(fd.get('cta') || '').trim(),
          status: String(fd.get('status') || 'lista'),
          reviewNotes: String(fd.get('reviewNotes') || '').trim(),
          beats
        };
        const fid = form.dataset.formId;
        try {
          if (fid === 'new') {
            const c = state.clients.find(x => x.id === state.clientId);
            await apiReq('/api/agency/admin/idea-bank', {
              method: 'POST',
              body: JSON.stringify({ ...payload, clientId: c?.id || '', clientName: c?.name || c?.businessName || '', niche: c?.niche || 'general', source: 'manual' })
            });
            state.creating = false;
            setToast('Idea guardada.');
          } else {
            await apiReq(`/api/agency/admin/idea-bank/${encodeURIComponent(fid)}`, {
              method: 'PATCH', body: JSON.stringify(payload)
            });
            state.editingId = null;
            setToast('Cambios guardados.');
          }
          await loadIdeas();
        } catch (err) { setToast(`No se pudo guardar: ${err.message}`); }
      };
    });
    root.querySelectorAll('[data-edit]').forEach(btn => {
      btn.onclick = () => { state.editingId = btn.dataset.edit; state.creating = false; render(); };
    });
    root.querySelectorAll('[data-status]').forEach(btn => {
      btn.onclick = async () => {
        const [id, st] = btn.dataset.status.split(':');
        try {
          await apiReq(`/api/agency/admin/idea-bank/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status: st }) });
          setToast(`Estado: "${STATUS_META[st]?.label || st}".`);
          await loadIdeas();
        } catch (err) { setToast(`Error: ${err.message}`); }
      };
    });
    root.querySelectorAll('[data-del]').forEach(btn => {
      btn.onclick = async () => {
        try {
          await apiReq(`/api/agency/admin/idea-bank/${encodeURIComponent(btn.dataset.del)}`, { method: 'DELETE' });
          setToast('Idea eliminada.');
          await loadIdeas();
        } catch (err) { setToast(`Error: ${err.message}`); }
      };
    });
    root.querySelectorAll('[data-produce]').forEach(btn => {
      btn.onclick = async () => {
        const [id, target] = btn.dataset.produce.split(':');
        try {
          const res = await apiReq(`/api/agency/admin/idea-bank/${encodeURIComponent(id)}/produce`, {
            method: 'POST', body: JSON.stringify({ target })
          });
          const bp = res.blueprint;
          const txt = target === 'carrusel'
            ? (bp.slides || []).map(s => `Slide ${s.slide}: ${s.headline}`).join('\n') + (bp.cta ? `\n\nCierre: ${bp.cta}` : '')
            : `${bp.hook}\n\n${bp.script}${bp.cta ? `\n\n${bp.cta}` : ''}`;
          try { await navigator.clipboard.writeText(txt); } catch {}
          const ideaObj = state.ideas.find(x => x.id === id);
          const cid = ideaObj?.clientId || state.clientId || '';
          const qs = new URLSearchParams({ format: target, ideaId: id });
          if (cid) qs.set('clientId', cid);
          if (ideaObj?.niche) qs.set('niche', ideaObj.niche);
          const url = `${apiBase()}/fabrica-de-reels/?${qs.toString()}`;
          window.open(url, '_blank', 'noopener');
          setToast(target === 'carrusel'
            ? 'Abriendo la Fábrica con tu Carrusel listo.'
            : 'Abriendo la Fábrica con tu Reel listo.');
          await loadIdeas();
        } catch (err) { setToast(`Error: ${err.message}`); }
      };
    });
  }

  async function mountInline(el, client) {
    if (!el || !client?.id) return;
    let expanded = false;
    let tab = 'ideas';
    let ideasData = { ideas: [], counts: {} };
    let growthData = null;
    let wspData = null;
    let msg = '';

    const loadAll = async () => {
      try {
        const [iRes, gRes, wRes] = await Promise.all([
          apiReq(`/api/agency/admin/idea-bank?clientId=${encodeURIComponent(client.id)}`).catch(() => ({ ideas: [], counts: {} })),
          apiReq(`/api/agency/admin/growth-advisor?clientId=${encodeURIComponent(client.id)}`).catch(() => null),
          apiReq(`/api/agency/admin/clients/${encodeURIComponent(client.id)}/whatsapp`).catch(() => null)
        ]);
        ideasData = iRes;
        growthData = gRes;
        wspData = wRes;
      } catch {}
    };

    const draw = () => {
      const counts = ideasData.counts || {};
      const ideas = (ideasData.ideas || []).slice(0, 6);
      const latest = growthData?.latest;
      const m = growthData?.liveMetrics || latest?.metrics;
      const f = m?.formats || {};
      const wsp = wspData?.whatsapp || {};

      const tabBtn = (id, label, activeColor, activeBg) =>
        `<button type="button" data-inl-tab="${id}" style="padding:7px 13px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid ${tab === id ? activeColor : '#e2e8f0'};background:${tab === id ? activeBg : '#fff'};color:${tab === id ? activeColor : '#475569'}">${label}</button>`;

      let body = '';
      if (tab === 'ideas') {
        body = `
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px">
            <div style="font-size:12px;color:#475569"><strong>${(counts.aprobada || 0) + (counts.lista || 0)}</strong> listas/aprobadas · <strong>${counts.en_revision || 0}</strong> en revisión</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" id="ksInlGenBtn" style="padding:6px 11px;border-radius:8px;border:none;background:#d97706;color:#fff;font-size:11.5px;font-weight:700;cursor:pointer">✨ Generar nuevas</button>
              <button type="button" id="ksInlRevBtn" style="padding:6px 11px;border-radius:8px;border:1px solid #f59e0b;background:#fef3c7;color:#92400e;font-size:11.5px;font-weight:700;cursor:pointer">🧠 Auto-aprobar / Revisar</button>
            </div>
          </div>
          ${!ideas.length ? '<div style="font-size:12.5px;color:#64748b;padding:8px 0">Todavía no hay ideas para este perfil. Tocá “✨ Generar nuevas”.</div>' : `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px">
              ${ideas.map(i => `
                <div style="padding:11px 12px;border-radius:12px;border:1px solid #e2e8f0;background:#f8fafc;display:flex;flex-direction:column;gap:6px">
                  <div style="display:flex;justify-content:space-between;gap:6px;align-items:flex-start">
                    <strong style="font-size:13px;color:#0f172a">${esc(i.hook || i.title)}</strong>
                    <span style="font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:999px;background:#e2e8f0;color:#334155;white-space:nowrap">${esc(STATUS_META[i.status]?.label || i.status)}</span>
                  </div>
                  <div style="font-size:11px;color:#64748b">Formato: <strong>${esc(i.format || 'reel')}</strong> · Nota: <strong>${i.score != null ? `${i.score}/100` : '—'}</strong></div>
                  ${i.visualPlan ? `<div style="font-size:11.5px;color:#334155">${esc(i.visualPlan.slice(0, 120))}${i.visualPlan.length > 120 ? '…' : ''}</div>` : ''}
                  <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:2px">
                    <button type="button" data-inl-prod="${esc(i.id)}:reel" style="padding:5px 9px;border-radius:7px;border:none;background:#d97706;color:#fff;font-size:11px;font-weight:700;cursor:pointer">🎬 Reel</button>
                    <button type="button" data-inl-prod="${esc(i.id)}:carrusel" style="padding:5px 9px;border-radius:7px;border:none;background:#2563eb;color:#fff;font-size:11px;font-weight:700;cursor:pointer">🖼️ Carrusel</button>
                    ${i.status !== 'aprobada' ? `<button type="button" data-inl-st="${esc(i.id)}:aprobada" style="padding:5px 8px;border-radius:7px;border:1px solid #10b981;background:#dcfce7;color:#166534;font-size:11px;font-weight:700;cursor:pointer">Aprobar</button>` : ''}
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        `;
      } else if (tab === 'plan') {
        body = `
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;padding:12px 14px;border-radius:12px;background:linear-gradient(135deg,#fffbeb,#eff6ff);border:1px solid #fcd34d">
            <div>
              <div style="font-size:11px;font-weight:700;color:#92400e;text-transform:uppercase">Recomendación real para hoy ${latest?.dateKey ? `(${esc(latest.dateKey)})` : ''}</div>
              <div style="font-size:16px;font-weight:800;color:#0f172a;margin-top:2px">${latest?.plan?.headline ? `Publicar: ${esc(latest.plan.headline)}` : 'Sin estudio de hoy todavía'}</div>
              ${latest?.plan?.reason ? `<div style="font-size:12px;color:#334155;margin-top:4px">${esc(latest.plan.reason)}</div>` : ''}
            </div>
            <button type="button" id="ksInlAnalyzeBtn" style="padding:7px 12px;border-radius:9px;border:none;background:#1d4ed8;color:#fff;font-size:12px;font-weight:700;cursor:pointer">↻ Analizar ahora</button>
          </div>
          ${m ? `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px">
              <div style="padding:9px 11px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0"><strong style="display:block;font-size:15px;color:#0f172a">${m.totalPosts}</strong><span style="font-size:11px;color:#64748b">Posts (${m.measuredPosts} medidos)</span></div>
              <div style="padding:9px 11px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0"><strong style="display:block;font-size:15px;color:#0f172a">${f.reel?.last7d ?? 0}</strong><span style="font-size:11px;color:#64748b">Reels 7d · eng ${f.reel?.avgEngagement ?? '—'}</span></div>
              <div style="padding:9px 11px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0"><strong style="display:block;font-size:15px;color:#0f172a">${f.carrusel?.last7d ?? 0}</strong><span style="font-size:11px;color:#64748b">Carruseles 7d · eng ${f.carrusel?.avgEngagement ?? '—'}</span></div>
              <div style="padding:9px 11px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0"><strong style="display:block;font-size:15px;color:#0f172a">${m.pendingVideos} / ${m.pendingPhotos}</strong><span style="font-size:11px;color:#64748b">Videos / fotos listos</span></div>
            </div>
          ` : ''}
        `;
      } else {
        body = `
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:12px 14px;border-radius:12px;background:#f0fdf4;border:1px solid #86efac">
            <div>
              <div style="font-size:13px;font-weight:800;color:#166534">${wsp.connected ? '● WhatsApp conectado con IA activa' : 'WhatsApp listo para conectar (API Oficial de Meta)'}</div>
              <div style="font-size:12px;color:#15803d;margin-top:3px">Julieta Morales (agente de DMs) contesta automático en tono humano. Primeros 1.000 chats entrantes/mes gratis.</div>
            </div>
            <button type="button" onclick="window.KSAdminOpenTab?.('whatsapp')" style="padding:8px 14px;border-radius:9px;border:none;background:#16a34a;color:#fff;font-size:12px;font-weight:700;cursor:pointer">Abrir configuración y prueba</button>
          </div>
        `;
      }

      el.innerHTML = `
        <div id="ksInlHeader" style="padding:10px 16px;border-bottom:${expanded ? '1px solid #e2e8f0' : 'none'};display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;background:#f8fafc;cursor:pointer">
          <div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center">
            ${tabBtn('ideas', `🎬 Ideas y Guiones (${(counts.aprobada || 0) + (counts.lista || 0)})`, '#92400e', '#fef3c7')}
            ${tabBtn('plan', '📊 Plan Diario (Métricas)', '#1e40af', '#dbeafe')}
            ${tabBtn('wsp', '💬 WhatsApp', '#166534', '#dcfce7')}
          </div>
          <div style="display:flex;align-items:center;gap:8px">
            ${msg ? `<span style="font-size:11.5px;font-weight:700;color:#059669">${esc(msg)}</span>` : ''}
            <button type="button" id="ksInlToggleBtn" style="padding:5px 10px;border-radius:999px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-size:11.5px;font-weight:700;cursor:pointer">${expanded ? 'Ocultar ▴' : 'Abrir ▾'}</button>
          </div>
        </div>
        ${expanded ? `<div style="padding:14px 16px">${body}</div>` : ''}
      `;

      el.querySelector('#ksInlToggleBtn')?.addEventListener('click', e => { e.stopPropagation(); expanded = !expanded; draw(); });
      el.querySelector('#ksInlHeader')?.addEventListener('click', e => { if (e.target.closest('button')) return; expanded = !expanded; draw(); });
      el.querySelectorAll('[data-inl-tab]').forEach(b => {
        b.onclick = e => {
          e.stopPropagation();
          if (expanded && tab === b.dataset.inlTab) expanded = false;
          else { tab = b.dataset.inlTab; expanded = true; }
          msg = ''; draw();
        };
      });
      el.querySelector('#ksInlGenBtn')?.addEventListener('click', async () => {
        msg = 'Generando ideas…'; draw();
        await apiReq('/api/agency/admin/idea-bank/generate', { method: 'POST', body: JSON.stringify({ clientId: client.id, count: 2 }) }).catch(() => {});
        await loadAll(); msg = 'Ideas actualizadas.'; draw();
      });
      el.querySelector('#ksInlRevBtn')?.addEventListener('click', async () => {
        msg = 'Revisando…'; draw();
        const r = await apiReq('/api/agency/admin/idea-bank/review', { method: 'POST', body: JSON.stringify({ clientId: client.id, limit: 8 }) }).catch(() => null);
        await loadAll(); msg = r ? `Aprobadas: ${r.approved} · En revisión: ${r.flagged}` : 'Listo.'; draw();
      });
      el.querySelector('#ksInlAnalyzeBtn')?.addEventListener('click', async () => {
        msg = 'Analizando métricas reales…'; draw();
        await apiReq('/api/agency/admin/growth-advisor/analyze', { method: 'POST', body: JSON.stringify({ clientId: client.id, useAI: true }) }).catch(() => {});
        await loadAll(); msg = 'Plan diario actualizado.'; draw();
      });
      el.querySelectorAll('[data-inl-st]').forEach(b => {
        b.onclick = async () => {
          const [id, st] = b.dataset.inlSt.split(':');
          await apiReq(`/api/agency/admin/idea-bank/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status: st }) }).catch(() => {});
          await loadAll(); msg = 'Estado actualizado.'; draw();
        };
      });
      el.querySelectorAll('[data-inl-prod]').forEach(b => {
        b.onclick = async () => {
          const [id, target] = b.dataset.inlProd.split(':');
          await apiReq(`/api/agency/admin/idea-bank/${encodeURIComponent(id)}/produce`, { method: 'POST', body: JSON.stringify({ target }) }).catch(() => {});
          const qs = new URLSearchParams({ clientId: client.id, ideaId: id, format: target, niche: client.niche || '' });
          window.open(`${apiBase()}/fabrica-de-reels/?${qs.toString()}`, '_blank', 'noopener');
        };
      });
    };

    el.innerHTML = '<div style="padding:12px 16px;font-size:12px;color:#64748b">Cargando centro del perfil…</div>';
    await loadAll();
    draw();
  }

  window.KSIdeaBank = {
    mountInline,
    openForClient(clientId = '', tab = 'ideas') {
      state.open = true;
      state.tab = ['ideas', 'plan', 'whatsapp'].includes(tab) ? tab : 'ideas';
      if (clientId) state.clientId = clientId;
      loadClients().then(() => {
        if (state.tab === 'plan') loadGrowth();
        else if (state.tab === 'ideas') loadIdeas();
        else render();
      });
    }
  };

  window.addEventListener('resize', syncFabPosition);
  setInterval(() => { syncFabPosition(); renderProfileInlineBar(); }, 2000);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { render(); renderProfileInlineBar(); });
  else { render(); renderProfileInlineBar(); }
})();
