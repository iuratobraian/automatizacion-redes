/* motion-auto-panel.js — Pestaña «🤖 Motion automático» de Motion Studio.
 * Es un generador APARTE (historias diarias, carruseles automáticos y la Fábrica siguen igual): por cliente se
 * eligen cuántos reels animados, paquetes de historias animadas y carruseles con plantillas por semana, a qué
 * hora y si se publican solos o quedan para aprobar. El servidor (routes/motion-auto-routes.mjs) los genera
 * con su propio horario; «Generar ahora» hace un paquete completo al instante.
 */
(() => {
  'use strict';
  const token = () => { try { return localStorage.getItem('karen_admin_bridge_token') || localStorage.getItem('karen_admin_token') || ''; } catch { return ''; } };
  const fetchApi = (p, i = {}) => (window.__reelsLocalApiFetch ? window.__reelsLocalApiFetch(p, i) : fetch(p, i).then(res => ({ res, baseUrl: '' })));
  async function call(path, init = {}) {
    const t = token();
    const headers = { 'content-type': 'application/json', ...(t ? { 'x-client-token': t, authorization: `Bearer ${t}` } : {}) };
    const { res } = await fetchApi(path, { ...init, headers });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('Iniciá sesión de administrador (panel Admin) en esta misma pestaña del puente.');
    if (!res.ok || data.success === false) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const FORMATS = [['reel', '🎬 Reels animados'], ['stories', '🎞 Historias animadas (paquete de 4)'], ['carousel', '🖼 Carruseles con plantillas']];
  const DEF_W = { reel: 3, stories: 2, carousel: 1 }, DEF_H = { reel: 19, stories: 12, carousel: 21 };
  const STATUS = { pending_approval: '✋ Para aprobar', scheduled: '📅 Programado', published: '✅ Publicado', pending_publish: '⏳ Publicando', rejected: '✗ Rechazado' };

  const css = `
  #msAuto .ma-grid{display:grid;grid-template-columns:minmax(300px,420px) 1fr;gap:18px}
  #msAuto .ma-f{display:grid;grid-template-columns:1fr 84px 84px;gap:8px;align-items:center;padding:9px 0;border-top:1px solid rgba(255,255,255,.06);font-size:12.5px;font-weight:700}
  #msAuto .ma-f:first-of-type{border-top:0}
  #msAuto .ma-sw{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-radius:14px;background:linear-gradient(135deg,rgba(255,122,69,.16),rgba(168,85,247,.14));border:1px solid rgba(255,255,255,.08);font-weight:800;color:#f4f4f5;cursor:pointer}
  #msAuto .ma-sw input{width:46px;height:26px;accent-color:#e8743b}
  #msAuto .ma-list{display:flex;flex-direction:column;gap:8px;max-height:430px;overflow:auto}
  #msAuto .ma-item{display:flex;gap:10px;align-items:center;padding:9px 11px;border-radius:12px;background:rgba(255,255,255,.04);font-size:12px}
  #msAuto .ma-item b{font-size:12.5px}
  #msAuto .ma-chip{margin-left:auto;white-space:nowrap;font-size:11px;padding:3px 9px;border-radius:99px;background:rgba(255,255,255,.08)}
  #msAuto .ma-due{display:flex;gap:6px;flex-wrap:wrap}
  #msAuto .ma-due span{font-size:11px;padding:4px 10px;border-radius:99px;background:rgba(232,116,59,.18);color:#ffd3b8;font-weight:700}
  @media(max-width:900px){#msAuto .ma-grid{grid-template-columns:1fr}}`;

  let mounted = null, pollTimer = null;
  function mount(host) {
    if (!host) return;
    if (mounted !== host) {
      mounted = host;
      const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
      host.innerHTML = `
      <div class="ma-grid">
        <div class="ms-col">
          <div class="ms-card ms-col">
            <div class="ms-note">Un generador <b>aparte</b>: arma solo reels con escenas animadas, historias animadas y carruseles con las plantillas nuevas, con temas del rubro del cliente y estilos que rotan sin repetirse. No toca las historias diarias ni los carruseles automáticos que ya existen.</div>
            <div><label class="ms-l" for="maClient">Cliente (ID)</label><div class="ms-row"><input id="maClient" type="text" placeholder="id del cliente"><button id="maLoad" type="button" class="secondary-btn">Cargar</button></div></div>
            <label class="ma-sw"><span>🤖 Piloto automático de Motion</span><input id="maOn" type="checkbox"></label>
            <label class="ma-sw" style="background:rgba(255,255,255,.04)"><span>Publicar sin aprobar <span class="ms-note" style="font-weight:600">(si no, quedan «para aprobar»)</span></span><input id="maApprove" type="checkbox"></label>
          </div>
          <div class="ms-card">
            <div class="ma-f" style="color:var(--muted);font-size:10.5px;letter-spacing:.06em;text-transform:uppercase"><span>Qué genera</span><span>Por semana</span><span>Hora</span></div>
            ${FORMATS.map(([id, label]) => `<div class="ma-f"><span>${label}</span><input id="maW_${id}" type="number" min="0" max="7" value="${DEF_W[id]}"><input id="maH_${id}" type="number" min="6" max="23" value="${DEF_H[id]}"></div>`).join('')}
          </div>
          <div class="ms-card ms-col">
            <div class="ms-row"><div style="flex:1"><label class="ms-l" for="maLook">Look</label><select id="maLook"><option value="moderno">⚡ Moderno</option><option value="clasico">📰 Clásico</option></select></div>
              <div style="flex:1"><label class="ms-l" for="maSub">Subtítulos</label><select id="maSub"><option value="auto">🔄 Rotar</option><option value="palabra-activa">Palabra activa</option><option value="caja-activa">Caja</option><option value="de-a-dos">De a dos</option><option value="clasico">Píldora</option></select></div></div>
            <div><label class="ms-l" for="maGap">Minutos entre historias de un paquete</label><input id="maGap" type="number" min="1" max="120" value="3"></div>
          </div>
          <div class="ms-row"><button id="maSave" type="button" class="ms-go">💾 Guardar</button><button id="maRun" type="button" class="secondary-btn accent" style="flex:1">⚡ Generar ahora</button></div>
          <div class="ms-status" id="maStatus"></div>
        </div>
        <div class="ms-col">
          <div class="ms-sec"><h4>Toca generar</h4><div class="ma-due" id="maDue"><span class="ms-note">Cargá un cliente.</span></div></div>
          <div class="ms-sec"><h4>Últimas piezas de Motion automático</h4><div class="ma-list" id="maPieces"><div class="ms-note">Todavía no hay piezas.</div></div></div>
        </div>
      </div>`;
      host.querySelector('#maLoad').onclick = () => load();
      host.querySelector('#maSave').onclick = () => save();
      host.querySelector('#maRun').onclick = () => run();
      const id = window.__reelsClientId || '';
      if (id) host.querySelector('#maClient').value = id;
    }
    if (host.querySelector('#maClient').value) load();
  }
  const $ = id => mounted?.querySelector(`#${id}`);
  const status = m => { if ($('maStatus')) $('maStatus').textContent = m || ''; };
  const clientId = () => String($('maClient')?.value || '').trim();

  function fill(d, onlyStatus = false) {
    const c = d.config || {};
    if (!onlyStatus) {
    $('maOn').checked = Boolean(c.enabled);
    $('maApprove').checked = Boolean(c.autoApprove);
    FORMATS.forEach(([id]) => { $(`maW_${id}`).value = c.perWeek?.[id] ?? 0; $(`maH_${id}`).value = c.hours?.[id] ?? 19; });
    $('maLook').value = c.look || 'moderno';
    $('maSub').value = c.subStyle || 'auto';
    $('maGap').value = c.storyGapMinutes || 3;
    }
    const label = Object.fromEntries(FORMATS);
    $('maDue').innerHTML = (c.enabled ? (d.due || []) : []).map(f => `<span>${esc(label[f] || f)}</span>`).join('') || `<span class="ms-note">${c.enabled ? 'Nada por ahora: está al día.' : 'El piloto está apagado.'}</span>`;
    $('maPieces').innerHTML = (d.pieces || []).map(p => `<div class="ma-item"><span>${p.type === 'reel' ? '🎬' : p.type === 'story' ? '🎞' : '🖼'}</span><div><b>${esc(p.title || p.type)}</b><div class="ms-note">${p.scheduledAt ? new Date(p.scheduledAt).toLocaleString() : ''}</div></div>${/^https?:\/\//i.test(String(p.mediaUrl || '')) ? `<a class="ms-note" href="${esc(p.mediaUrl)}" target="_blank" rel="noopener">ver</a>` : ''}<span class="ma-chip">${STATUS[p.status] || esc(p.status)}</span></div>`).join('') || '<div class="ms-note">Todavía no hay piezas.</div>';
    if (d.running) status('Generando… (un reel tarda 1–3 minutos)');
  }
  async function load(quiet = false, onlyStatus = false) {
    if (!clientId()) { status('Escribí el ID del cliente.'); return null; }
    // Mientras genera solo se refrescan las piezas: no pisa lo que estés editando en el formulario
    try { const d = await call(`/api/agency/admin/clients/${encodeURIComponent(clientId())}/motion-auto`); fill(d, onlyStatus); if (!quiet && !d.running) status(''); return d; } catch (err) { status(err.message); return null; }
  }
  function readForm() {
    const num = (id, d) => { const n = Number($(id).value); return Number.isFinite(n) ? n : d; };
    return {
      enabled: $('maOn').checked, autoApprove: $('maApprove').checked,
      perWeek: Object.fromEntries(FORMATS.map(([id]) => [id, num(`maW_${id}`, 0)])),
      hours: Object.fromEntries(FORMATS.map(([id]) => [id, num(`maH_${id}`, 19)])),
      look: $('maLook').value, subStyle: $('maSub').value, storyGapMinutes: num('maGap', 3)
    };
  }
  async function save() {
    if (!clientId()) return status('Escribí el ID del cliente.');
    try { await call(`/api/agency/admin/clients/${encodeURIComponent(clientId())}/motion-auto`, { method: 'PUT', body: JSON.stringify({ config: readForm() }) }); status('Guardado.'); load(true); } catch (err) { status(err.message); }
  }
  async function run() {
    if (!clientId()) return status('Escribí el ID del cliente.');
    try {
      await call(`/api/agency/admin/clients/${encodeURIComponent(clientId())}/motion-auto/run`, { method: 'POST', body: JSON.stringify({ formats: FORMATS.map(([id]) => id).filter(id => Number($(`maW_${id}`).value) > 0) }) });
      status('Generando el paquete (reel, historias y carrusel)… se actualiza solo.');
      clearInterval(pollTimer);
      let n = 0;
      pollTimer = setInterval(async () => {
        const d = await load(true, true);
        if ((d && !d.running) || ++n > 80) { clearInterval(pollTimer); if (d && !d.running) status('Listo: revisá las piezas nuevas.'); }
      }, 8000);
    } catch (err) { status(err.message); }
  }

  window.MotionAutoPanel = Object.freeze({ mount, load });
})();
