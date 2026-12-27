// 🏢 Oficina Central — Studio KS (Rediseño visual Mesa de Sectores + Alertas + Informe Individual + Configuración + Jefes + Cupos + Mejoras).
// 100% CSS encapsulado (.oc-*), paleta Azul Noche + Ámbar Dorado (#0C1322 / #FDBA54), conectado a datos reales en vivo.
(function () {
  'use strict';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const g = fn => { try { return fn(); } catch { return undefined; } };
  const toast = m => { const t = g(() => showToast); if (typeof t === 'function') t(m); else console.log(m); };
  const api = (p, opts = {}) => apiAdmin(p, opts, true);
  const fmtWhen = iso => iso ? new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'todavía no';
  const initialsOf = name => String(name || 'IA').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');

  const SECTORS = ['Contenido', 'Video', 'Diseño', 'Crecimiento', 'Estrategia', 'Relación', 'Técnica'];
  const ENGINE_OPTIONS = [
    'OpenRouter 120B + Gemma 4 + Groq',
    'Google Gemma 4 + OpenRouter + Groq',
    'Groq Qwen ultra rápido (0.26s)',
    'Groq 120B + Gemma 4 + Gemini',
    'OpenCode (auditoría) + Gemma 4 + Groq',
    'ChatGPT Web + OpenRouter',
    'Meta AI Web + Groq 120B',
    'Gemini Web + Groq Qwen',
    'Fábrica de Reels (esta PC)'
  ];

  const S = {
    dlg: null,
    inlineEl: null,
    data: null,
    loading: false,
    saving: false,
    testingOc: false,
    reviewing: '',
    tab: 'sectores', // sectores | alertas | detalle | jefes | cupos | mejoras | config
    alertsOnly: false,
    search: '',
    alertFilter: 'Todas',
    alertSearch: '',
    resolvedAlerts: new Set(),
    drawerId: '',
    detailId: ''
  };

  function ensureFonts() {
    if (document.getElementById('ksOcFonts')) return;
    const lk = document.createElement('link');
    lk.id = 'ksOcFonts';
    lk.rel = 'stylesheet';
    lk.href = 'https://fonts.googleapis.com/css2?family=Red+Hat+Display:wght@600;700&family=Commissioner:wght@400;600&family=Red+Hat+Mono:wght@500&display=swap';
    document.head.appendChild(lk);
  }

  const css = `
  #ksSalaDlg{max-width:1460px;width:97vw;max-height:94vh;padding:0;background:#0C1322;color:#DCE2F7;border:1px solid #323949;border-radius:16px;box-shadow:0 28px 80px rgba(0,0,0,.6);overflow:hidden}
  #ksSalaDlg::backdrop{background:rgba(7,14,29,.78);backdrop-filter:blur(6px)}
  .oc-inline{background:#0C1322;color:#DCE2F7;border:1px solid #323949;border-radius:16px;overflow:hidden;box-shadow:0 12px 40px rgba(0,0,0,.35)}
  .oc-root{--oc-bg:#0C1322;--oc-low:#141B2B;--oc-card:#191F2F;--oc-high:#232A3A;--oc-highest:#2E3545;--oc-lowest:#070E1D;--oc-border:#323949;--oc-text:#DCE2F7;--oc-muted:#D5C4B0;--oc-gold:#FDBA54;--oc-gold-bg:#D99B38;--oc-on-gold:#452B00;--oc-ok:#34D399;--oc-ok-bg:#064E3B;--oc-ok-tx:#A7F3D0;--oc-warn:#FBBF24;--oc-warn-bg:#451A03;--oc-warn-tx:#FDE68A;--oc-err-bg:#93000A;--oc-err-tx:#FFDAD6;--oc-info-bg:#003F63;--oc-info-tx:#93CCFF;
    font-family:"Commissioner",system-ui,-apple-system,sans-serif;background:var(--oc-bg);color:var(--oc-text);display:flex;flex-direction:column;min-height:420px;box-sizing:border-box}
  #ksSalaDlg .oc-root{max-height:94vh}
  .oc-root *,.oc-root *::before,.oc-root *::after{box-sizing:border-box}
  .oc-h{font-family:"Red Hat Display","Commissioner",system-ui,sans-serif;font-weight:700;letter-spacing:-.015em;margin:0;color:var(--oc-text)}
  .oc-mono{font-family:"Red Hat Mono",ui-monospace,monospace;font-variant-numeric:tabular-nums}
  .oc-header{background:var(--oc-lowest);border-bottom:1px solid var(--oc-border);padding:12px 20px}
  .oc-header-in{max-width:1440px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
  .oc-brand{display:flex;align-items:center;gap:12px}
  .oc-logo{width:38px;height:38px;border-radius:8px;background:var(--oc-gold-bg);color:#543600;display:flex;align-items:center;justify-content:center;font-family:"Red Hat Display",sans-serif;font-weight:700;font-size:15px;flex-shrink:0}
  .oc-brand-title{display:flex;align-items:center;gap:8px}
  .oc-brand-title h1{font-size:18px;line-height:1.2}
  .oc-brand-sub{font-size:11.5px;color:var(--oc-muted);display:block;margin-top:2px}
  .oc-nav{display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:4px;border-radius:10px;background:var(--oc-low);border:1px solid var(--oc-border)}
  .oc-tab{border:0;background:transparent;color:var(--oc-muted);font:inherit;font-size:12.5px;font-weight:600;padding:6px 11px;border-radius:7px;cursor:pointer;white-space:nowrap;transition:background .12s,color .12s}
  .oc-tab:hover{color:var(--oc-text);background:var(--oc-card)}
  .oc-tab.on{background:var(--oc-gold);color:var(--oc-on-gold)}
  .oc-header-acts{display:flex;align-items:center;gap:8px}
  .oc-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 13px;border-radius:8px;border:1px solid var(--oc-border);background:var(--oc-high);color:var(--oc-text);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap;transition:background .12s,border-color .12s,opacity .12s}
  .oc-btn:hover:not(:disabled){background:var(--oc-highest);border-color:var(--oc-gold)}
  .oc-btn:disabled{opacity:.55;cursor:wait}
  .oc-btn-primary{background:var(--oc-gold);color:var(--oc-on-gold);border-color:transparent}
  .oc-btn-primary:hover:not(:disabled){opacity:.9;background:var(--oc-gold)}
  .oc-strip{background:var(--oc-low);border-bottom:1px solid var(--oc-border);padding:10px 20px}
  .oc-strip-grid{max-width:1440px;margin:0 auto;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
  .oc-kpi{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-radius:8px;background:var(--oc-card);border:1px solid var(--oc-border);color:var(--oc-text);font:inherit}
  .oc-kpi span{font-size:11.5px;color:var(--oc-muted);font-weight:600}
  .oc-kpi strong{font-family:"Red Hat Display",sans-serif;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums}
  .oc-kpi strong.warn{color:var(--oc-warn)}
  .oc-kpi strong.ok{color:var(--oc-ok)}
  .oc-kpi-alert{background:var(--oc-warn-bg);color:var(--oc-warn-tx);border-color:rgba(251,191,36,.35);cursor:pointer;text-align:left}
  .oc-kpi-alert span{color:var(--oc-warn-tx)}
  .oc-kpi-alert:hover{filter:brightness(1.08)}
  .oc-main{flex:1;padding:20px;overflow-y:auto}
  .oc-wrap{max-width:1440px;margin:0 auto;display:flex;flex-direction:column;gap:18px}
  .oc-sec-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
  .oc-sec-bar h2{font-size:22px;line-height:1.25}
  .oc-sec-bar p{margin:3px 0 0;font-size:13px;color:var(--oc-muted)}
  .oc-search-wrap{position:relative;min-width:240px;flex:0 1 290px}
  .oc-search{width:100%;height:36px;padding:0 12px 0 12px;border-radius:8px;background:var(--oc-low);border:1px solid var(--oc-border);color:var(--oc-text);font:inherit;font-size:13px;outline:none}
  .oc-search::placeholder{color:#9D8E7D}
  .oc-search:focus{border-color:var(--oc-gold)}
  .oc-badge{display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap}
  .oc-badge.ok{background:var(--oc-ok-bg);color:var(--oc-ok-tx)}
  .oc-badge.warn{background:var(--oc-warn-bg);color:var(--oc-warn-tx)}
  .oc-badge.err{background:var(--oc-err-bg);color:var(--oc-err-tx)}
  .oc-badge.info{background:var(--oc-info-bg);color:var(--oc-info-tx)}
  .oc-badge.muted{background:var(--oc-high);color:var(--oc-muted)}
  .oc-sectors{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;align-items:start}
  .oc-sector{background:var(--oc-low);border:1px solid var(--oc-border);border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:10px}
  .oc-sector-head{display:flex;align-items:center;justify-content:space-between;padding-bottom:8px;border-bottom:1px solid var(--oc-border)}
  .oc-sector-head h3{font-size:16px}
  .oc-member{width:100%;text-align:left;background:var(--oc-card);border:1px solid var(--oc-border);border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:7px;cursor:pointer;color:var(--oc-text);font:inherit;transition:border-color .12s,background .12s}
  .oc-member:hover{border-color:var(--oc-gold);background:#1e2538}
  .oc-member-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .oc-member-id{display:flex;align-items:center;gap:9px;min-width:0}
  .oc-avatar{width:34px;height:34px;border-radius:999px;object-fit:cover;background:var(--oc-highest);color:var(--oc-gold);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0;border:1px solid var(--oc-border)}
  .oc-member-names{min-width:0;display:flex;flex-direction:column}
  .oc-member-names strong{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .oc-member-names span{font-size:12px;color:var(--oc-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .oc-member-sum{font-size:12.5px;color:#c9d2eb;line-height:1.4;margin:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .oc-member-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:4px;font-size:12px}
  .oc-member-kpi{color:var(--oc-gold);font-family:"Red Hat Mono",monospace;font-weight:500}
  .oc-read-link{color:var(--oc-text);font-weight:600}
  .oc-grid-2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
  .oc-grid-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
  .oc-grid-4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
  .oc-panel{background:var(--oc-low);border:1px solid var(--oc-border);border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:12px}
  .oc-subcard{background:var(--oc-card);border:1px solid var(--oc-border);border-radius:10px;padding:14px;display:flex;flex-direction:column;gap:8px}
  .oc-bar{height:7px;border-radius:999px;background:var(--oc-high);overflow:hidden}
  .oc-bar > i{display:block;height:100%;border-radius:999px}
  .oc-bar > i.verde{background:var(--oc-ok)}
  .oc-bar > i.amarillo{background:var(--oc-warn)}
  .oc-bar > i.rojo{background:#f87171}
  .oc-alert-box{background:var(--oc-warn-bg);color:var(--oc-warn-tx);border:1px solid rgba(251,191,36,.3);border-radius:8px;padding:11px 14px;font-size:13px;line-height:1.45}
  .oc-sev-grid{display:grid;grid-template-columns:repeat(3,minmax(108px,1fr));gap:10px}
  .oc-sev-card{border-radius:10px;padding:10px 14px;display:flex;flex-direction:column;gap:2px}
  .oc-sev-card span{font-size:11.5px;font-weight:600}
  .oc-sev-card strong{font-family:"Red Hat Display",sans-serif;font-size:22px;font-variant-numeric:tabular-nums}
  .oc-sev-card.crit{background:var(--oc-err-bg);color:var(--oc-err-tx)}
  .oc-sev-card.warn{background:var(--oc-warn-bg);color:var(--oc-warn-tx)}
  .oc-sev-card.ok{background:var(--oc-ok-bg);color:var(--oc-ok-tx)}
  .oc-pills{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .oc-pill{height:32px;padding:0 13px;border-radius:999px;border:1px solid var(--oc-border);background:var(--oc-high);color:var(--oc-muted);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
  .oc-pill.on{background:var(--oc-gold);color:var(--oc-on-gold);border-color:transparent}
  .oc-select{height:36px;padding:0 10px;border-radius:8px;background:var(--oc-lowest);border:1px solid var(--oc-border);color:var(--oc-text);font:inherit;font-size:13px}
  .oc-table{width:100%;border-collapse:collapse;text-align:left}
  .oc-table th{background:var(--oc-card);border-bottom:1px solid var(--oc-border);padding:10px 14px;font-size:11.5px;color:var(--oc-muted);font-weight:600}
  .oc-table td{border-bottom:1px solid var(--oc-border);padding:11px 14px;font-size:13px;color:var(--oc-text)}
  .oc-check{width:18px;height:18px;accent-color:#FDBA54;cursor:pointer}
  .oc-drawer-bg{position:fixed;inset:0;z-index:9999;background:rgba(7,14,29,.78);display:flex;justify-content:flex-end}
  .oc-drawer{width:100%;max-width:560px;height:100vh;background:var(--oc-low);border-left:1px solid var(--oc-border);padding:22px;display:flex;flex-direction:column;justify-content:space-between;gap:16px;overflow-y:auto;color:var(--oc-text)}
  .oc-empty{padding:26px;text-align:center;border:1px dashed var(--oc-border);border-radius:12px;color:var(--oc-muted);font-size:13px}
  @media(max-width:1180px){.oc-sectors,.oc-grid-3,.oc-grid-4{grid-template-columns:repeat(2,minmax(0,1fr))}.oc-strip-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
  @media(max-width:720px){.oc-sectors,.oc-grid-2,.oc-grid-3,.oc-grid-4{grid-template-columns:1fr}.oc-strip-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.oc-main{padding:12px}}
  `;

  function ensureCss() {
    ensureFonts();
    if (document.getElementById('ksSalaCss')) document.getElementById('ksSalaCss').remove();
    const st = document.createElement('style');
    st.id = 'ksSalaCss';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function statusMeta(status) {
    if (status === 'activo') return { cls: 'ok', text: 'Activo' };
    if (status === 'atención') return { cls: 'warn', text: 'Atención' };
    if (status === 'pausado') return { cls: 'muted', text: 'En pausa' };
    return { cls: 'info', text: 'En espera' };
  }

  function memberKpi(m) {
    if (m.id === 'bruno-acosta' && S.data?.stats?.avgQuality != null) return `${S.data.stats.avgQuality}/100`;
    if (m.id === 'tomas-herrera' && (S.data?.stats?.queueFailed || 0) > 0) return `${S.data.stats.queueFailed} error(es)`;
    if (m.id === 'nicolas-vega') return `${S.data?.stats?.prospectsTotal || 0} leads`;
    if (m.id === 'mateo-alvarez' && !S.data?.stats?.metaRoundEnabled) return 'Pausada';
    if (m.id === 'lucas-cabrera') return `${(S.data?.programmerIdeas || []).filter(i => i.status === 'pendiente').length} ideas`;
    if (m.todayCount > 0) return `${m.todayCount} hoy`;
    return m.quota?.label || 'Listo';
  }

  async function load() {
    S.loading = true;
    render();
    try {
      const r = await api('/api/agency/admin/sala-trabajo');
      const payload = r?.data && typeof r.data === 'object' ? r.data : r;
      if (payload?.success) {
        S.data = payload;
        if (!S.detailId && payload.members?.length) {
          S.detailId = payload.members.find(m => m.status === 'atención')?.id || payload.members[0].id;
        }
      } else toast(payload?.error || 'No se pudo cargar la Oficina Central.');
    } catch {
      toast('Conectá la PC local para ver la Oficina Central en vivo.');
    } finally {
      S.loading = false;
      render();
    }
  }

  async function triggerBossReview(bossId) {
    if (S.reviewing) return;
    S.reviewing = bossId;
    render();
    try {
      const r = await api('/api/agency/admin/sala-trabajo/review', { method: 'POST', body: JSON.stringify({ bossId }) });
      const payload = r?.data && typeof r.data === 'object' ? r.data : r;
      if (payload?.success) {
        toast(`✅ ${payload.review?.bossName || 'El jefe'} completó la revisión diaria.`);
        await load();
      } else toast(payload?.error || 'No se pudo completar la revisión.');
    } catch {
      toast('No se pudo conectar con la PC local.');
    } finally {
      S.reviewing = '';
      render();
    }
  }

  async function setIdeaStatus(ideaId, status) {
    try {
      const r = await api('/api/agency/admin/sala-trabajo/idea-status', { method: 'POST', body: JSON.stringify({ ideaId, status }) });
      const payload = r?.data && typeof r.data === 'object' ? r.data : r;
      if (payload?.success) {
        toast(status === 'aplicada' ? '✅ Mejora marcada como lista.' : 'Idea descartada.');
        await load();
      }
    } catch {
      toast('No se pudo actualizar la idea.');
    }
  }

  async function saveSettings(root) {
    if (S.saving) return;
    S.saving = true;
    render();
    try {
      const autoPublish = Boolean(root.querySelector('#oc-cfg-autopub')?.checked);
      const metaRoundEnabled = Boolean(root.querySelector('#oc-cfg-meta')?.checked);
      const minScore = Number(root.querySelector('#oc-cfg-qmin')?.value || 80);
      const reviewSchedule = String(root.querySelector('#oc-cfg-sched')?.value || '09:00');
      const sectors = {};
      SECTORS.forEach(sec => {
        const sel = root.querySelector(`[data-oc-sec-engine="${sec}"]`);
        const curActive = S.data?.settings?.sectors?.[sec]?.active;
        sectors[sec] = {
          active: curActive !== undefined ? Boolean(curActive) : true,
          engine: sel ? sel.value : ''
        };
      });
      const r = await api('/api/agency/admin/sala-trabajo/settings', {
        method: 'PUT',
        body: JSON.stringify({ autoPublish, metaRoundEnabled, minScore, reviewSchedule, sectors })
      });
      const payload = r?.data && typeof r.data === 'object' ? r.data : r;
      if (payload?.success) {
        toast('✅ Ajustes de la Oficina Central guardados.');
        await load();
      } else toast(payload?.error || 'No se pudieron guardar los ajustes.');
    } catch {
      toast('No se pudo guardar en la PC local.');
    } finally {
      S.saving = false;
      render();
    }
  }

  async function testOpenCode() {
    if (S.testingOc) return;
    S.testingOc = true;
    render();
    try {
      const r = await api('/api/agency/admin/sala-trabajo/test-opencode', { method: 'POST', body: '{}' });
      const payload = r?.data && typeof r.data === 'object' ? r.data : r;
      if (payload?.success) {
        toast(`✅ OpenCode activo (${payload.model}): ${payload.reply}`);
        await load();
      } else toast(payload?.error || 'OpenCode no respondió.');
    } catch {
      toast('No se pudo probar OpenCode ahora.');
    } finally {
      S.testingOc = false;
      render();
    }
  }

  function renderAvatar(m, size = 34) {
    if (m.photo) return `<img class="oc-avatar" style="width:${size}px;height:${size}px" src="${esc(m.photo)}" alt="${esc(m.name)}" loading="lazy" />`;
    return `<span class="oc-avatar" style="width:${size}px;height:${size}px">${esc(initialsOf(m.name))}</span>`;
  }

  function activeAlertsList() {
    const raw = Array.isArray(S.data?.alerts) ? S.data.alerts : [];
    return raw.map(a => ({ ...a, resolved: a.resolved || S.resolvedAlerts.has(a.id) }));
  }

  function renderViewSectores(data) {
    const members = Array.isArray(data.members) ? data.members : [];
    const q = S.search.trim().toLowerCase();
    const cards = SECTORS.map(sec => {
      const list = members.filter(m => {
        if (m.area !== sec) return false;
        if (S.alertsOnly && !m.needsAttention && m.status !== 'atención') return false;
        if (q && !`${m.name} ${m.role} ${m.summary} ${m.area} ${m.engineLabel || ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
      if (!list.length) return '';
      return `
        <section class="oc-sector">
          <div class="oc-sector-head">
            <h3 class="oc-h">${esc(sec)}</h3>
            <span class="oc-mono" style="font-size:12px;color:#D5C4B0">${list.length} IA(s)</span>
          </div>
          ${list.map(m => {
            const st = statusMeta(m.status);
            return `
              <button type="button" class="oc-member" data-oc-open="${esc(m.id)}">
                <div class="oc-member-top">
                  <div class="oc-member-id">
                    ${renderAvatar(m, 34)}
                    <div class="oc-member-names">
                      <strong>${esc(m.name)}</strong>
                      <span>${esc(m.role)}</span>
                    </div>
                  </div>
                  <span class="oc-badge ${st.cls}">${esc(st.text)}</span>
                </div>
                <p class="oc-member-sum">${esc(m.summary)}</p>
                <div class="oc-member-foot">
                  <span class="oc-member-kpi">${esc(memberKpi(m))}</span>
                  <span class="oc-read-link">Leer informe →</span>
                </div>
              </button>`;
          }).join('')}
        </section>`;
    }).join('');

    return `
      <div class="oc-sec-bar">
        <div>
          <h2 class="oc-h">Mesa de Sectores</h2>
          <p>Cada sector agrupa a sus especialistas IA. Hacé clic en cualquier tarjeta para abrir su informe completo.</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          ${S.alertsOnly ? `<button type="button" class="oc-btn oc-btn-primary" data-oc-show-all="1">Ver todos los sectores</button>` : ''}
          <div class="oc-search-wrap">
            <input class="oc-search" data-oc-search="sectores" type="search" value="${esc(S.search)}" placeholder="Buscar IA, sector o entrega..." aria-label="Buscar IA, sector o entrega" />
          </div>
        </div>
      </div>
      <div class="oc-sectors">${cards || '<div class="oc-empty" style="grid-column:1/-1">No se encontraron informes con ese criterio.</div>'}</div>`;
  }

  function renderViewAlertas() {
    const all = activeAlertsList();
    const crit = all.filter(a => !a.resolved && a.severity === 'Crítica').length;
    const warn = all.filter(a => !a.resolved && a.severity === 'Atención').length;
    const ok = all.filter(a => a.resolved).length;
    const q = S.alertSearch.trim().toLowerCase();
    const filtered = all.filter(a => {
      const label = a.resolved ? 'Resuelta' : a.severity;
      if (S.alertFilter !== 'Todas' && label !== S.alertFilter) return false;
      if (q && !`${a.title} ${a.detail} ${a.sector} ${a.specialist}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return `
      <div class="oc-sec-bar">
        <div>
          <h2 class="oc-h">Centro de Alertas y Notificaciones</h2>
          <p>Incidencias operativas, cupos agotados y tareas frenadas reportadas por las IAs de cada sector.</p>
        </div>
        <div class="oc-sev-grid">
          <div class="oc-sev-card crit"><span>Críticas</span><strong>${crit}</strong></div>
          <div class="oc-sev-card warn"><span>Atención</span><strong>${warn}</strong></div>
          <div class="oc-sev-card ok"><span>Resueltas</span><strong>${ok}</strong></div>
        </div>
      </div>
      <div class="oc-sec-bar">
        <div class="oc-pills">
          ${['Todas', 'Crítica', 'Atención', 'Resuelta'].map(f => `<button type="button" class="oc-pill ${S.alertFilter === f ? 'on' : ''}" data-oc-af="${f}">${f === 'Todas' ? `Todas (${all.length})` : f}</button>`).join('')}
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <input class="oc-search" style="min-width:220px" data-oc-search="alertas" type="search" value="${esc(S.alertSearch)}" placeholder="Buscar alerta, sector o IA..." />
          <button type="button" class="oc-btn" data-oc-mark-all="1">Marcar todas leídas</button>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px">
        ${filtered.length ? filtered.map(a => {
          const bCls = a.resolved ? 'ok' : (a.severity === 'Crítica' ? 'err' : 'warn');
          const bTxt = a.resolved ? 'Resuelta' : a.severity;
          return `
            <article class="oc-panel" style="${a.resolved ? 'opacity:.72' : ''};flex-direction:row;flex-wrap:wrap;justify-content:space-between;align-items:center">
              <div style="flex:1;min-width:260px;display:flex;flex-direction:column;gap:5px">
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
                  <span class="oc-badge ${bCls}">${esc(bTxt)}</span>
                  <span style="font-size:12px;font-weight:600;color:#FDBA54">${esc(a.sector)} · ${esc(a.specialist)}</span>
                </div>
                <h3 class="oc-h" style="font-size:16px">${esc(a.title)}</h3>
                <p style="margin:0;font-size:13px;color:#D5C4B0;line-height:1.45">${esc(a.detail)}</p>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                ${a.goTab ? `<button type="button" class="oc-btn oc-btn-primary" data-oc-tab="${esc(a.goTab)}">${esc(a.actionLabel || 'Abrir')}</button>` : a.specialistId ? `<button type="button" class="oc-btn oc-btn-primary" data-oc-detail="${esc(a.specialistId)}">${esc(a.actionLabel || 'Ver informe')}</button>` : ''}
                ${!a.resolved ? `<button type="button" class="oc-btn" data-oc-res-alert="${esc(a.id)}">Marcar leída</button>` : `<span class="oc-badge ok">✓ Atendida</span>`}
              </div>
            </article>`;
        }).join('') : '<div class="oc-empty">No hay alertas en esta categoría.</div>'}
      </div>`;
  }

  function renderViewDetalle(data) {
    const members = Array.isArray(data.members) ? data.members : [];
    const m = members.find(x => x.id === S.detailId) || members[0];
    if (!m) return '<div class="oc-empty">Sin especialistas cargados.</div>';
    const st = statusMeta(m.status);
    return `
      <div class="oc-sec-bar">
        <div>
          <h2 class="oc-h">Detalle de Informe de IA</h2>
          <p>Lectura individual de actividad, cupo real y controles del especialista.</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <select class="oc-select" data-oc-detail-select="1" aria-label="Cambiar especialista">
            ${members.map(x => `<option value="${esc(x.id)}" ${x.id === m.id ? 'selected' : ''}>${esc(x.name)} · ${esc(x.area)}</option>`).join('')}
          </select>
          <button type="button" class="oc-btn oc-btn-primary" data-oc-reload="1">${S.loading ? 'Actualizando…' : 'Pedir nuevo informe'}</button>
        </div>
      </div>
      <section class="oc-panel" style="flex-direction:row;flex-wrap:wrap;align-items:center;gap:16px">
        ${renderAvatar(m, 64)}
        <div style="display:flex;flex-direction:column;gap:4px;min-width:220px;flex:1">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <h3 class="oc-h" style="font-size:22px">${esc(m.name)}</h3>
            <span class="oc-badge ${st.cls}">${esc(st.text)}</span>
          </div>
          <div style="color:#FDBA54;font-size:13.5px;font-weight:600">${esc(m.role)} · Sector ${esc(m.area)}</div>
          <div class="oc-mono" style="font-size:12px;color:#D5C4B0">Motor: ${esc(m.engineLabel || m.assignedAi || '—')} · Cupo: ${esc(m.quota?.label || 'Disponible')}</div>
        </div>
      </section>
      <div class="oc-grid-4">
        <div class="oc-panel"><span style="font-size:12px;color:#D5C4B0">Actividad de hoy</span><strong class="oc-h" style="font-size:24px">${esc(memberKpi(m))}</strong></div>
        <div class="oc-panel"><span style="font-size:12px;color:#D5C4B0">Sector operativo</span><strong class="oc-h" style="font-size:20px">${esc(m.area)}</strong></div>
        <div class="oc-panel"><span style="font-size:12px;color:#D5C4B0">Estado actual</span><strong class="oc-h" style="font-size:20px">${esc(st.text)}</strong></div>
        <div class="oc-panel"><span style="font-size:12px;color:#D5C4B0">Cupo disponible</span><strong class="oc-h" style="font-size:18px">${esc(m.quota?.remainingPct != null ? `${m.quota.remainingPct}%` : (m.quota?.label || 'OK'))}</strong></div>
      </div>
      ${m.needsAttention ? `<div class="oc-alert-box"><strong>Observación principal:</strong> ${esc(m.needsAttention)}</div>` : ''}
      <section class="oc-panel" style="padding:0;overflow:hidden">
        <div style="padding:14px 18px;border-bottom:1px solid #323949"><h3 class="oc-h" style="font-size:16px">Resumen y controles activos</h3></div>
        <div style="overflow-x:auto">
          <table class="oc-table">
            <thead><tr><th>Concepto</th><th>Detalle</th><th>Estado</th></tr></thead>
            <tbody>
              <tr><td><strong>Informe del día</strong></td><td>${esc(m.summary)}</td><td><span class="oc-badge ${st.cls}">${esc(st.text)}</span></td></tr>
              <tr><td><strong>Misión dentro de la agencia</strong></td><td>${esc(m.mission)}</td><td><span class="oc-badge info">Fijo</span></td></tr>
              ${(m.highlights || []).map(h => `<tr><td><strong>Control activo</strong></td><td>${esc(h)}</td><td><span class="oc-badge ok">OK</span></td></tr>`).join('')}
              ${m.quota ? `<tr><td><strong>Capacidad del motor</strong></td><td>${esc(m.quota.detailText)} · ${esc(m.quota.advice || '')}</td><td><span class="oc-badge ${m.quota.level === 'verde' ? 'ok' : m.quota.level === 'rojo' ? 'err' : 'warn'}">${esc(m.quota.label)}</span></td></tr>` : ''}
            </tbody>
          </table>
        </div>
      </section>`;
  }

  function renderViewJefes(data) {
    const bosses = Array.isArray(data.bosses) ? data.bosses : [];
    const hist = Array.isArray(data.reviewsHistory) ? data.reviewsHistory : [];
    return `
      <div class="oc-sec-bar"><div><h2 class="oc-h">Jefes de Revisión Diaria</h2><p>Supervisión ejecutiva alternada entre Gemini (Director General) y Claude (Jefe de Control).</p></div></div>
      <div class="oc-grid-2">
        ${bosses.map(b => {
          const rev = b.latestReview;
          const busy = S.reviewing === b.id;
          return `
            <article class="oc-panel" style="justify-content:space-between">
              <div style="display:flex;flex-direction:column;gap:12px">
                <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
                  <div style="display:flex;gap:12px;align-items:center">
                    ${renderAvatar(b, 56)}
                    <div>
                      <span style="font-size:11.5px;color:#FDBA54;font-weight:600">Jefe de revisión diaria</span>
                      <h3 class="oc-h" style="font-size:18px">${esc(b.displayName || b.name)}</h3>
                      <span style="font-size:12.5px;color:#D5C4B0">${esc(b.role)} · ${rev ? esc(fmtWhen(rev.createdAt)) : 'En espera'}</span>
                    </div>
                  </div>
                  ${rev ? `<span class="oc-badge ${rev.score >= 85 ? 'ok' : rev.score >= 70 ? 'warn' : 'err'} oc-mono">${esc(rev.score)}/100</span>` : `<span class="oc-badge muted">En espera</span>`}
                </div>
                <p style="margin:0;font-size:13.5px;color:#D5C4B0;line-height:1.5">${esc(b.mission)}</p>
                ${rev ? `
                  <div class="oc-subcard">
                    <strong style="color:#FDBA54;font-size:13px">${esc(rev.verdict)}</strong>
                    ${(rev.alerts || []).length ? `<div style="font-size:12.5px;color:#FDE68A">${rev.alerts.map(a => `• ${esc(a)}`).join('<br>')}</div>` : ''}
                    ${(rev.wentWell || []).length ? `<div style="font-size:12.5px;color:#A7F3D0">${rev.wentWell.map(w => `✓ ${esc(w)}`).join('<br>')}</div>` : ''}
                  </div>` : ''}
              </div>
              <div style="display:flex;justify-content:flex-end;border-top:1px solid #323949;padding-top:12px">
                <button type="button" class="oc-btn oc-btn-primary" data-oc-review="${esc(b.id)}" ${S.reviewing ? 'disabled' : ''}>${busy ? 'Revisando…' : `Pedir revisión a ${esc(b.name)}`}</button>
              </div>
            </article>`;
        }).join('')}
      </div>
      <section class="oc-panel">
        <h3 class="oc-h" style="font-size:16px">Historial de revisiones recientes</h3>
        ${hist.length ? hist.map(r => `
          <div class="oc-subcard" style="flex-direction:row;justify-content:space-between;align-items:center;flex-wrap:wrap">
            <div>
              <strong>${esc(r.bossName)}</strong> · <span class="oc-mono" style="font-size:12px;color:#D5C4B0">${esc(r.dateKey)} · ${esc(fmtWhen(r.createdAt))}</span>
              <div style="font-size:12.5px;color:#D5C4B0;margin-top:2px">${esc(r.verdict)}</div>
            </div>
            <span class="oc-badge ${r.score >= 85 ? 'ok' : r.score >= 70 ? 'warn' : 'err'} oc-mono">${esc(r.score)}/100</span>
          </div>`).join('') : '<div class="oc-empty">Todavía no hay revisiones guardadas.</div>'}
      </section>`;
  }

  function renderViewCupos(data) {
    const budget = data.dailyBudget || {};
    const quotas = Array.isArray(data.quotas) ? data.quotas : [];
    return `
      <div class="oc-sec-bar">
        <div>
          <h2 class="oc-h">Cupos, Capacidad y Gasto Diario</h2>
          <p>Gasto estimado hoy: <strong style="color:#34D399">$0 USD</strong> · Usados hoy: <strong>${esc(budget.todayRequests || 0)}</strong> de <strong>~${esc((budget.dailyCapRequests || 0).toLocaleString('es-AR'))}</strong> gratis/día (${esc(budget.utilizationPct ?? 0)}% usado).</p>
        </div>
        <button type="button" class="oc-btn oc-btn-primary" data-oc-test-oc="1" ${S.testingOc ? 'disabled' : ''}>${S.testingOc ? 'Probando OpenCode…' : '⚡ Probar OpenCode ahora'}</button>
      </div>
      <div class="oc-grid-4">
        ${quotas.map(q => {
          const pct = q.remainingPct != null ? q.remainingPct : (q.level === 'verde' ? 88 : q.level === 'amarillo' ? 45 : 15);
          const bCls = q.level === 'verde' ? 'ok' : (q.level === 'rojo' ? 'err' : 'warn');
          return `
            <article class="oc-panel" style="padding:14px;gap:8px;justify-content:space-between">
              <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
                <strong style="font-size:13.5px;line-height:1.25">${esc(q.name)}</strong>
                <span class="oc-badge ${bCls}">${esc(q.label)}</span>
              </div>
              <div class="oc-bar"><i class="${esc(q.level || 'verde')}" style="width:${Math.max(4, Math.min(100, pct))}%"></i></div>
              <span class="oc-mono" style="font-size:11.5px;color:#D5C4B0">${esc(q.detailText)}</span>
              <span style="font-size:11.5px;color:#9D8E7D">${esc(q.accountsText)}</span>
            </article>`;
        }).join('')}
      </div>`;
  }

  function renderViewMejoras(data) {
    const ideas = Array.isArray(data.programmerIdeas) ? data.programmerIdeas : [];
    return `
      <div class="oc-sec-bar"><div><h2 class="oc-h">Ideas de Mejora (Lucas Cabrera · Programador)</h2><p>Propuestas detectadas según los datos reales de hoy para acercar la agencia al 100% automático.</p></div></div>
      <div class="oc-grid-3">
        ${ideas.length ? ideas.map(i => `
          <article class="oc-panel" style="justify-content:space-between;${i.status === 'aplicada' ? 'opacity:.65' : ''}">
            <div style="display:flex;flex-direction:column;gap:8px">
              <div style="display:flex;justify-content:space-between;gap:6px;align-items:center">
                <span class="oc-badge ${i.impact === 'Alto' ? 'warn' : 'info'}">Impacto ${esc(i.impact)}</span>
                <span style="font-size:11.5px;color:#D5C4B0">Esfuerzo ${esc(i.effort)}</span>
              </div>
              <h3 class="oc-h" style="font-size:15.5px">${esc(i.title)}</h3>
              <p style="margin:0;font-size:13px;color:#D5C4B0;line-height:1.45">${esc(i.detail)}</p>
            </div>
            <div style="display:flex;gap:8px;padding-top:6px">
              ${i.status === 'aplicada'
                ? `<span class="oc-badge ok">✓ Lista</span>`
                : `<button type="button" class="oc-btn" data-oc-idea="${esc(i.id)}" data-oc-idea-st="aplicada">Marcar lista</button>
                   <button type="button" class="oc-btn" data-oc-idea="${esc(i.id)}" data-oc-idea-st="descartada">Descartar</button>`}
            </div>
          </article>`).join('') : '<div class="oc-empty" style="grid-column:1/-1">Sin mejoras pendientes por ahora.</div>'}
      </div>`;
  }

  function renderViewConfig(data) {
    const cfg = data.settings || {};
    const members = Array.isArray(data.members) ? data.members : [];
    return `
      <div class="oc-sec-bar">
        <div>
          <h2 class="oc-h">Configuración y Ajustes de Sectores</h2>
          <p>Definí las reglas de automatización global, los umbrales de calidad y el motor asignado a cada sector.</p>
        </div>
        <button type="button" class="oc-btn oc-btn-primary" data-oc-save-cfg="1" ${S.saving ? 'disabled' : ''}>${S.saving ? 'Guardando…' : '💾 Guardar ajustes'}</button>
      </div>
      <section class="oc-panel">
        <h3 class="oc-h" style="font-size:17px">Reglas de Automatización y Revisión Diaria</h3>
        <div class="oc-grid-2">
          <label class="oc-subcard" style="flex-direction:row;align-items:center;justify-content:space-between;cursor:pointer">
            <div><strong>Publicación automática con nota ≥ 85</strong><div style="font-size:12.5px;color:#D5C4B0;margin-top:2px">Aprobar sin visto bueno manual los reels que superen 85 puntos.</div></div>
            <input id="oc-cfg-autopub" class="oc-check" type="checkbox" ${cfg.autoPublish ? 'checked' : ''} />
          </label>
          <label class="oc-subcard" style="flex-direction:row;align-items:center;justify-content:space-between;cursor:pointer">
            <div><strong>Ronda diaria de videos con Meta AI</strong><div style="font-size:12.5px;color:#D5C4B0;margin-top:2px">Generar clips de historia todos los días de forma automática.</div></div>
            <input id="oc-cfg-meta" class="oc-check" type="checkbox" ${cfg.metaRoundEnabled ? 'checked' : ''} />
          </label>
          <div class="oc-subcard" style="flex-direction:row;align-items:center;justify-content:space-between">
            <div><strong>Umbral mínimo de calidad</strong><div style="font-size:12.5px;color:#D5C4B0;margin-top:2px">Piezas por debajo quedan retenidas para revisión.</div></div>
            <select id="oc-cfg-qmin" class="oc-select">
              ${[75, 80, 85].map(v => `<option value="${v}" ${(Number(cfg.minScore) || 80) === v ? 'selected' : ''}>${v} / 100</option>`).join('')}
            </select>
          </div>
          <div class="oc-subcard" style="flex-direction:row;align-items:center;justify-content:space-between">
            <div><strong>Revisión automática de Jefes</strong><div style="font-size:12.5px;color:#D5C4B0;margin-top:2px">Alternancia diaria entre Gemini y Claude.</div></div>
            <select id="oc-cfg-sched" class="oc-select">
              <option value="09:00" ${(cfg.reviewSchedule || '09:00') === '09:00' ? 'selected' : ''}>09:00 a. m. · Alternada</option>
              <option value="18:00" ${cfg.reviewSchedule === '18:00' ? 'selected' : ''}>06:00 p. m. · Alternada</option>
              <option value="manual" ${cfg.reviewSchedule === 'manual' ? 'selected' : ''}>Solo revisión manual</option>
            </select>
          </div>
        </div>
      </section>
      <section style="display:flex;flex-direction:column;gap:12px">
        <h3 class="oc-h" style="font-size:17px">Ajustes por Sector Operativo (7 sectores)</h3>
        <div class="oc-grid-3">
          ${SECTORS.map(sec => {
            const secMembers = members.filter(m => m.area === sec);
            const lead = secMembers.map(m => m.name).join(' + ') || 'Equipo KS';
            const savedSec = cfg.sectors?.[sec];
            const isActive = savedSec?.active !== undefined ? Boolean(savedSec.active) : (sec !== 'Estrategia' || Boolean(cfg.metaRoundEnabled));
            const curEngine = savedSec?.engine || secMembers[0]?.engineLabel || ENGINE_OPTIONS[0];
            return `
              <article class="oc-panel" style="justify-content:space-between">
                <div style="display:flex;flex-direction:column;gap:8px">
                  <div style="display:flex;justify-content:space-between;align-items:center">
                    <h4 class="oc-h" style="font-size:16px">${esc(sec)}</h4>
                    <span class="oc-badge ${isActive ? 'ok' : 'warn'}">${isActive ? 'Operativo' : 'Pausado'}</span>
                  </div>
                  <div style="font-size:12.5px;color:#D5C4B0">${esc(lead)}</div>
                  <select class="oc-select" data-oc-sec-engine="${esc(sec)}">
                    ${[curEngine, ...ENGINE_OPTIONS.filter(o => o !== curEngine)].map(o => `<option value="${esc(o)}" ${o === curEngine ? 'selected' : ''}>${esc(o)}</option>`).join('')}
                  </select>
                </div>
                <div style="display:flex;justify-content:flex-end;border-top:1px solid #323949;padding-top:10px">
                  <button type="button" class="oc-btn" data-oc-toggle-sec="${esc(sec)}">${isActive ? 'Pausar' : 'Activar'}</button>
                </div>
              </article>`;
          }).join('')}
        </div>
      </section>`;
  }

  function renderDrawer(data) {
    if (!S.drawerId || !data) return '';
    const members = Array.isArray(data.members) ? data.members : [];
    const idx = members.findIndex(m => m.id === S.drawerId);
    if (idx < 0) return '';
    const m = members[idx];
    const st = statusMeta(m.status);
    return `
      <div class="oc-drawer-bg" data-oc-drawer-bg="1">
        <aside class="oc-drawer" role="dialog" aria-modal="true" aria-label="Informe de ${esc(m.name)}">
          <div style="display:flex;flex-direction:column;gap:16px">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
              <div style="display:flex;gap:12px;align-items:center">
                ${renderAvatar(m, 48)}
                <div>
                  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                    <h2 class="oc-h" style="font-size:19px">${esc(m.name)}</h2>
                    <span class="oc-badge ${st.cls}">${esc(st.text)}</span>
                  </div>
                  <div style="font-size:13px;color:#FDBA54">${esc(m.role)} · Sector ${esc(m.area)}</div>
                </div>
              </div>
              <button type="button" class="oc-btn" data-oc-drawer-close="1" aria-label="Cerrar informe">✕</button>
            </div>
            <div class="oc-grid-3">
              <div class="oc-subcard"><span style="font-size:11.5px;color:#D5C4B0">Motor</span><strong style="font-size:13px">${esc(m.assignedAi || m.engineLabel || '—')}</strong></div>
              <div class="oc-subcard"><span style="font-size:11.5px;color:#D5C4B0">Cupo</span><strong style="font-size:13px">${esc(m.quota?.label || 'OK')}</strong></div>
              <div class="oc-subcard"><span style="font-size:11.5px;color:#D5C4B0">Destacado</span><strong class="oc-mono" style="font-size:13px;color:#FDBA54">${esc(memberKpi(m))}</strong></div>
            </div>
            ${m.needsAttention ? `<div class="oc-alert-box">⚠️ ${esc(m.needsAttention)}</div>` : ''}
            <div class="oc-subcard">
              <h3 class="oc-h" style="font-size:15px">Informe de trabajo de hoy</h3>
              <p style="margin:0;font-size:13.5px;color:#DCE2F7;line-height:1.5">${esc(m.summary)}</p>
              <div style="font-size:12.5px;color:#A7F3D0;display:flex;flex-direction:column;gap:4px;margin-top:4px">
                ${(m.highlights || []).map(h => `<span>✓ ${esc(h)}</span>`).join('')}
              </div>
            </div>
            <div class="oc-subcard">
              <h3 class="oc-h" style="font-size:14px">Misión en la agencia</h3>
              <p style="margin:0;font-size:13px;color:#D5C4B0;line-height:1.45">${esc(m.mission)}</p>
            </div>
            <button type="button" class="oc-btn" data-oc-detail="${esc(m.id)}">Abrir vista completa de este informe →</button>
          </div>
          <div style="display:flex;justify-content:space-between;gap:10px;border-top:1px solid #323949;padding-top:14px">
            <button type="button" class="oc-btn" data-oc-drawer-step="-1">← Anterior</button>
            <button type="button" class="oc-btn oc-btn-primary" data-oc-drawer-step="1">Siguiente informe →</button>
          </div>
        </aside>
      </div>`;
  }

  function renderInto(host, isInline) {
    const data = S.data;
    const stats = data?.stats || {};
    const allAlerts = activeAlertsList();
    const openAlertsCount = allAlerts.filter(a => !a.resolved).length;
    const ideasCount = (data?.programmerIdeas || []).filter(i => i.status === 'pendiente').length;
    const supName = data?.nextAutoBoss === 'claude-boss' ? 'Claude' : 'Gemini';

    let bodyHtml = '<div class="oc-empty">Cargando Oficina Central en vivo…</div>';
    if (data) {
      if (S.tab === 'sectores') bodyHtml = renderViewSectores(data);
      else if (S.tab === 'alertas') bodyHtml = renderViewAlertas(data);
      else if (S.tab === 'detalle') bodyHtml = renderViewDetalle(data);
      else if (S.tab === 'jefes') bodyHtml = renderViewJefes(data);
      else if (S.tab === 'cupos') bodyHtml = renderViewCupos(data);
      else if (S.tab === 'mejoras') bodyHtml = renderViewMejoras(data);
      else if (S.tab === 'config') bodyHtml = renderViewConfig(data);
    }

    host.innerHTML = `
      <div class="oc-root">
        <header class="oc-header">
          <div class="oc-header-in">
            <div class="oc-brand">
              <div class="oc-logo">KS</div>
              <div>
                <div class="oc-brand-title">
                  <h1 class="oc-h">Oficina Central</h1>
                  <span class="oc-badge ok">En línea</span>
                </div>
                <span class="oc-brand-sub oc-mono">STUDIO KS · ${esc(data?.dateKey || 'Hoy')} · Supervisa: ${esc(supName)} · Costo: $0/día</span>
              </div>
            </div>
            <nav class="oc-nav" aria-label="Áreas de la oficina">
              <button type="button" class="oc-tab ${S.tab === 'sectores' ? 'on' : ''}" data-oc-tab="sectores">Mesa de Sectores</button>
              <button type="button" class="oc-tab ${S.tab === 'alertas' ? 'on' : ''}" data-oc-tab="alertas">Alertas (${openAlertsCount})</button>
              <button type="button" class="oc-tab ${S.tab === 'detalle' ? 'on' : ''}" data-oc-tab="detalle">Informe Individual</button>
              <button type="button" class="oc-tab ${S.tab === 'jefes' ? 'on' : ''}" data-oc-tab="jefes">Jefes (2)</button>
              <button type="button" class="oc-tab ${S.tab === 'cupos' ? 'on' : ''}" data-oc-tab="cupos">Cupos e IAs (${(data?.quotas || []).length})</button>
              <button type="button" class="oc-tab ${S.tab === 'mejoras' ? 'on' : ''}" data-oc-tab="mejoras">Mejoras (${ideasCount})</button>
              <button type="button" class="oc-tab ${S.tab === 'config' ? 'on' : ''}" data-oc-tab="config">Configuración</button>
            </nav>
            <div class="oc-header-acts">
              <button type="button" class="oc-btn" data-oc-reload="1" ${S.loading ? 'disabled' : ''}>${S.loading ? 'Actualizando…' : '↻ Actualizar'}</button>
              ${isInline ? '' : `<button type="button" class="oc-btn" data-oc-close="1">Cerrar</button>`}
            </div>
          </div>
        </header>
        <section class="oc-strip" aria-label="Resumen operativo">
          <div class="oc-strip-grid">
            <div class="oc-kpi"><span>Equipo</span><strong>13 + 2</strong></div>
            <div class="oc-kpi"><span>Clientes</span><strong>${esc(stats.activeClients ?? 0)}</strong></div>
            <div class="oc-kpi"><span>Reels hoy</span><strong>${esc(stats.queueDoneToday ?? 0)}</strong></div>
            <div class="oc-kpi"><span>Visto bueno</span><strong>${esc(stats.postsPendingApproval ?? 0)}</strong></div>
            <div class="oc-kpi"><span>Calidad</span><strong class="${(stats.avgQuality ?? 100) < 80 ? 'warn' : 'ok'}">${stats.avgQuality != null ? `${esc(stats.avgQuality)}/100` : '—'}</strong></div>
            <button type="button" class="oc-kpi oc-kpi-alert" data-oc-toggle-alerts="1"><span>Alertas activas</span><strong>${openAlertsCount}</strong></button>
          </div>
        </section>
        <main class="oc-main"><div class="oc-wrap">${bodyHtml}</div></main>
        ${renderDrawer(data)}
      </div>`;
  }

  function onClick(e) {
    const t = e.target;
    const host = e.currentTarget;
    if (t.closest('[data-oc-close]')) { S.dlg?.close(); return; }
    if (t.closest('[data-oc-reload]')) { load(); return; }
    if (t.closest('[data-oc-test-oc]')) { testOpenCode(); return; }
    if (t.closest('[data-oc-save-cfg]')) { saveSettings(host); return; }
    const tabBtn = t.closest('[data-oc-tab]');
    if (tabBtn) { S.tab = tabBtn.dataset.ocTab; S.drawerId = ''; render(); return; }
    const detBtn = t.closest('[data-oc-detail]');
    if (detBtn) { S.detailId = detBtn.dataset.ocDetail; S.tab = 'detalle'; S.drawerId = ''; render(); return; }
    const openBtn = t.closest('[data-oc-open]');
    if (openBtn) { S.drawerId = openBtn.dataset.ocOpen; render(); return; }
    if (t.closest('[data-oc-drawer-close]') || t.dataset?.ocDrawerBg) { S.drawerId = ''; render(); return; }
    const stepBtn = t.closest('[data-oc-drawer-step]');
    if (stepBtn && S.data?.members?.length) {
      const list = S.data.members;
      const cur = Math.max(0, list.findIndex(m => m.id === S.drawerId));
      const next = (cur + Number(stepBtn.dataset.ocDrawerStep) + list.length) % list.length;
      S.drawerId = list[next].id;
      render();
      return;
    }
    if (t.closest('[data-oc-toggle-alerts]')) { S.alertsOnly = !S.alertsOnly; S.tab = 'sectores'; render(); return; }
    if (t.closest('[data-oc-show-all]')) { S.alertsOnly = false; render(); return; }
    const afBtn = t.closest('[data-oc-af]');
    if (afBtn) { S.alertFilter = afBtn.dataset.ocAf; render(); return; }
    const resAlertBtn = t.closest('[data-oc-res-alert]');
    if (resAlertBtn) { S.resolvedAlerts.add(resAlertBtn.dataset.ocResAlert); render(); return; }
    if (t.closest('[data-oc-mark-all]')) { activeAlertsList().forEach(a => S.resolvedAlerts.add(a.id)); render(); return; }
    const revBtn = t.closest('[data-oc-review]');
    if (revBtn) { triggerBossReview(revBtn.dataset.ocReview); return; }
    const ideaBtn = t.closest('[data-oc-idea]');
    if (ideaBtn) { setIdeaStatus(ideaBtn.dataset.ocIdea, ideaBtn.dataset.ocIdeaSt); return; }
    const toggleSec = t.closest('[data-oc-toggle-sec]');
    if (toggleSec && S.data) {
      const sec = toggleSec.dataset.ocToggleSec;
      S.data.settings = S.data.settings || {};
      S.data.settings.sectors = S.data.settings.sectors || {};
      const cur = S.data.settings.sectors[sec]?.active;
      const fallback = sec !== 'Estrategia' || Boolean(S.data.settings.metaRoundEnabled);
      S.data.settings.sectors[sec] = { ...(S.data.settings.sectors[sec] || {}), active: cur !== undefined ? !cur : !fallback };
      render();
    }
  }

  function onInput(e) {
    const t = e.target;
    if (t.dataset?.ocSearch === 'sectores') {
      S.search = t.value;
      const pos = t.selectionStart;
      render();
      const next = e.currentTarget.querySelector('[data-oc-search="sectores"]');
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
    } else if (t.dataset?.ocSearch === 'alertas') {
      S.alertSearch = t.value;
      const pos = t.selectionStart;
      render();
      const next = e.currentTarget.querySelector('[data-oc-search="alertas"]');
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
    }
  }

  function onChange(e) {
    const t = e.target;
    if (t.dataset?.ocDetailSelect) {
      S.detailId = t.value;
      render();
    }
  }

  function bindHost(el) {
    if (el.dataset.salaBound) return;
    el.dataset.salaBound = '1';
    el.addEventListener('click', onClick);
    el.addEventListener('input', onInput);
    el.addEventListener('change', onChange);
  }

  function dialog() {
    if (S.dlg) return S.dlg;
    ensureCss();
    const d = document.createElement('dialog');
    d.id = 'ksSalaDlg';
    d.setAttribute('aria-label', 'Oficina Central — Studio KS');
    bindHost(d);
    document.body.appendChild(d);
    S.dlg = d;
    return d;
  }

  function render() {
    if (S.dlg && S.dlg.open) renderInto(S.dlg, false);
    if (S.inlineEl && document.body.contains(S.inlineEl)) renderInto(S.inlineEl, true);
  }

  function mount(el) {
    if (!el) return;
    ensureCss();
    el.classList.add('oc-inline');
    bindHost(el);
    S.inlineEl = el;
    renderInto(el, true);
    if (!S.data && !S.loading) load();
  }

  function open() {
    const d = dialog();
    if (!d.open) d.showModal();
    load();
  }

  window.KSSalaTrabajo = { open, mount, reload: load };
})();
