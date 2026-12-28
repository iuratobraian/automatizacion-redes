// 💬 Panel de WhatsApp Business Cloud API + Prueba en vivo de Julieta Morales (por cliente)
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function authHeaders() {
    const h = { 'Content-Type': 'application/json' };
    try {
      const onLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
      const tok = (onLocal ? localStorage.getItem('karen_admin_bridge_token') : '') || localStorage.getItem('karen_admin_token') || '';
      if (tok) h.Authorization = `Bearer ${tok}`;
    } catch {}
    return h;
  }
  async function apiReq(url, opts = {}) {
    const r = await fetch(url, { ...opts, headers: { ...authHeaders(), ...(opts.headers || {}) } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.success === false) throw new Error(d.error || `Error ${r.status}`);
    return d;
  }

  window.KSWhatsapp = {
    async mount(el, client) {
      if (!el || !client?.id) return;
      el.innerHTML = '<div style="padding:12px;color:#64748b;font-size:13px">Cargando configuración de WhatsApp…</div>';
      let cfg = { enabled: false, autoReply: true, displayPhone: '', phoneNumberId: '', wabaId: '', hasAccessToken: false, verifyToken: 'ks_whatsapp_verify', welcomeMessage: '', handoffKeyword: 'ASESOR', connected: false };
      let recentLog = [];
      try {
        const res = await apiReq(`/api/agency/admin/clients/${encodeURIComponent(client.id)}/whatsapp`);
        cfg = res.whatsapp || cfg;
        recentLog = res.recentLog || [];
      } catch {}

      const history = [];
      const guideHistory = [];
      const render = (notice = '') => {
        el.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:16px">
            <div style="display:flex;align-items:center;gap:10px">
              <div style="width:40px;height:40px;border-radius:12px;background:#dcfce7;display:flex;align-items:center;justify-content:center">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="#16a34a"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.85 9.85 0 0 0 12.04 2z"/></svg>
              </div>
              <div>
                <h2 style="margin:0;font-size:17px;color:#0f172a">WhatsApp de ${esc(client.businessName || client.name)}</h2>
                <div style="font-size:12px;color:#64748b">API Oficial de Meta · Atención humana automática con Julieta Morales (agente de DMs)</div>
              </div>
            </div>
            <span style="padding:5px 12px;border-radius:999px;font-size:12px;font-weight:700;background:${cfg.connected ? '#dcfce7' : '#fef3c7'};color:${cfg.connected ? '#166534' : '#92400e'}">${cfg.connected ? '● Conectado' : 'Listo para conectar'}</span>
          </div>
          ${notice ? `<div style="margin-bottom:12px;padding:9px 12px;border-radius:10px;background:#dcfce7;color:#166534;font-size:12.5px;font-weight:600">${esc(notice)}</div>` : ''}
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px">
            <form id="ksWspForm" style="display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0">
              <strong style="font-size:13.5px;color:#0f172a">Conexión API Oficial</strong>
              <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:#0f172a"><input type="checkbox" name="enabled" ${cfg.enabled ? 'checked' : ''} /> Habilitar sector WhatsApp en este cliente</label>
              <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:#0f172a"><input type="checkbox" name="autoReply" ${cfg.autoReply !== false ? 'checked' : ''} /> Responder automático con IA (Julieta)</label>
              <input name="displayPhone" value="${esc(cfg.displayPhone)}" placeholder="Número visible (ej: +54 9 11 ...)" style="padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:12.5px" />
              <input name="phoneNumberId" value="${esc(cfg.phoneNumberId)}" placeholder="Phone Number ID (de Meta Business)" style="padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:12.5px" />
              <input name="wabaId" value="${esc(cfg.wabaId)}" placeholder="WhatsApp Business Account ID (WABA)" style="padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:12.5px" />
              <input name="accessToken" type="password" value="${cfg.hasAccessToken ? '••••••••••' : ''}" placeholder="Token de acceso oficial de Meta" style="padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:12.5px" />
              <input name="verifyToken" value="${esc(cfg.verifyToken)}" placeholder="Token de verificación de webhook" style="padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:12.5px" />
              <input name="handoffKeyword" value="${esc(cfg.handoffKeyword)}" placeholder="Palabra clave para pasar a humano (ej: ASESOR)" style="padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:12.5px" />
              <textarea name="welcomeMessage" rows="2" placeholder="Mensaje de bienvenida" style="padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:12.5px">${esc(cfg.welcomeMessage)}</textarea>
              <button type="submit" style="padding:9px 14px;border-radius:10px;border:none;background:#16a34a;color:#fff;font-weight:700;font-size:13px;cursor:pointer">Guardar configuración</button>
            </form>
            <div style="display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0">
              <strong style="font-size:13.5px;color:#0f172a">Probá cómo contesta Julieta (IA humana)</strong>
              <div id="ksWspChatBox" style="min-height:170px;max-height:240px;overflow-y:auto;padding:10px;border-radius:10px;background:#e5ddd5;display:flex;flex-direction:column;gap:6px;font-size:12.5px">
                ${history.length ? history.map(m => `<div style="align-self:${m.role === 'user' ? 'flex-end' : 'flex-start'};background:${m.role === 'user' ? '#dcf8c6' : '#fff'};color:#111;padding:7px 10px;border-radius:10px;max-width:85%">${esc(m.text)}</div>`).join('') : '<div style="color:#475569;font-size:12px">Escribí un mensaje como si fueras un cliente para probar la respuesta automática.</div>'}
              </div>
              <form id="ksWspTestForm" style="display:flex;gap:6px">
                <input name="msg" placeholder="Ej: Hola, cuánto sale el servicio?" style="flex:1;padding:8px 10px;border-radius:8px;border:1px solid #cbd5e1;font-size:12.5px" />
                <button type="submit" style="padding:8px 12px;border-radius:8px;border:none;background:#0f172a;color:#fff;font-weight:700;font-size:12.5px;cursor:pointer">Probar</button>
              </form>
              <div style="font-size:11.5px;color:#64748b">Primeros 1.000 chats iniciados por el cliente al mes gratis (72 hs gratis si vienen desde anuncios de Meta).</div>
              ${recentLog.length ? `<div style="font-size:11.5px;color:#334155"><strong>Últimos mensajes reales (${recentLog.length}):</strong> ${recentLog.slice(0, 3).map(l => `<div>• ${esc(l.from)}: "${esc(l.incoming)}" → "${esc(l.reply)}"</div>`).join('')}</div>` : ''}
            </div>
          </div>
          ${cfg.connected ? '' : `<div style="margin-top:16px;padding:14px;border-radius:12px;background:#eff6ff;border:1px solid #bfdbfe">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px">
              <strong style="font-size:13.5px;color:#1e3a8a">🧭 Asistente de conexión paso a paso (Lucas Cabrera)</strong>
              <span style="font-size:11px;color:#1d4ed8;font-weight:700">Te acompaña hasta dejarlo andando</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:6px;margin-bottom:10px;font-size:11.5px;color:#1e3a8a">
              <div style="padding:6px 9px;border-radius:8px;background:#fff;border:1px solid #dbeafe">${cfg.enabled ? '✅' : '1️⃣'} Habilitar WhatsApp</div>
              <div style="padding:6px 9px;border-radius:8px;background:#fff;border:1px solid #dbeafe">${cfg.phoneNumberId ? '✅' : '2️⃣'} Phone Number ID</div>
              <div style="padding:6px 9px;border-radius:8px;background:#fff;border:1px solid #dbeafe">${cfg.wabaId ? '✅' : '3️⃣'} WABA ID</div>
              <div style="padding:6px 9px;border-radius:8px;background:#fff;border:1px solid #dbeafe">${cfg.hasAccessToken ? '✅' : '4️⃣'} Token oficial Meta</div>
            </div>
            <div id="ksWspGuideBox" style="min-height:70px;max-height:170px;overflow-y:auto;padding:9px;border-radius:9px;background:#fff;border:1px solid #dbeafe;font-size:12px;color:#0f172a;display:flex;flex-direction:column;gap:6px;margin-bottom:8px">
              ${guideHistory.length ? guideHistory.map(m => `<div style="align-self:${m.role === 'user' ? 'flex-end' : 'flex-start'};background:${m.role === 'user' ? '#dbeafe' : '#f1f5f9'};padding:6px 9px;border-radius:8px;max-width:88%;white-space:pre-wrap">${esc(m.text)}</div>`).join('') : '<div style="color:#475569">Preguntame cualquier duda mientras conectás tu número real (ej: “¿dónde encuentro el Phone Number ID?”).</div>'}
            </div>
            <form id="ksWspGuideForm" style="display:flex;gap:6px">
              <input name="q" placeholder="Ej: Guiame desde cero para conectar este WhatsApp real" style="flex:1;padding:8px 10px;border-radius:8px;border:1px solid #93c5fd;font-size:12px;background:#fff" />
              <button type="submit" style="padding:8px 12px;border-radius:8px;border:none;background:#1d4ed8;color:#fff;font-weight:700;font-size:12px;cursor:pointer">Preguntar a Lucas</button>
            </form>
          </div>`}
        `;

        el.querySelector('#ksWspForm').onsubmit = async e => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            const out = await apiReq(`/api/agency/admin/clients/${encodeURIComponent(client.id)}/whatsapp`, {
              method: 'PUT',
              body: JSON.stringify({
                enabled: Boolean(fd.get('enabled')),
                autoReply: Boolean(fd.get('autoReply')),
                displayPhone: fd.get('displayPhone'),
                phoneNumberId: fd.get('phoneNumberId'),
                wabaId: fd.get('wabaId'),
                accessToken: fd.get('accessToken'),
                verifyToken: fd.get('verifyToken'),
                handoffKeyword: fd.get('handoffKeyword'),
                welcomeMessage: fd.get('welcomeMessage')
              })
            });
            cfg = out.whatsapp;
            render('Configuración de WhatsApp guardada.');
          } catch (err) { render(`Error: ${err.message}`); }
        };

        el.querySelector('#ksWspTestForm').onsubmit = async e => {
          e.preventDefault();
          const msg = String(new FormData(e.target).get('msg') || '').trim();
          if (!msg) return;
          history.push({ role: 'user', text: msg });
          render();
          try {
            const out = await apiReq(`/api/agency/admin/clients/${encodeURIComponent(client.id)}/whatsapp/test-reply`, {
              method: 'POST',
              body: JSON.stringify({ message: msg, history: history.slice(-6) })
            });
            history.push({ role: 'assistant', text: out.reply });
            render();
          } catch (err) {
            history.push({ role: 'assistant', text: `Error probando respuesta: ${err.message}` });
            render();
          }
        };

        const guideForm = el.querySelector('#ksWspGuideForm');
        if (guideForm) guideForm.onsubmit = async e => {
          e.preventDefault();
          const q = String(new FormData(e.target).get('q') || '').trim() || 'Guiame paso a paso para conectar WhatsApp real.';
          guideHistory.push({ role: 'user', text: q });
          render();
          try {
            const out = await apiReq(`/api/agency/admin/clients/${encodeURIComponent(client.id)}/whatsapp/guide`, {
              method: 'POST',
              body: JSON.stringify({ question: q })
            });
            guideHistory.push({ role: 'assistant', text: out.reply });
            render();
          } catch (err) {
            guideHistory.push({ role: 'assistant', text: `Error: ${err.message}` });
            render();
          }
        };
      };
      render();
    }
  };
})();
