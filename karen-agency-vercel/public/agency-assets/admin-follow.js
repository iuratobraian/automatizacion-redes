// Bot de seguir (EN PRUEBA, no se vende ni se ofrece): ventana con estado, ajustes y listas.
// Solo aparece si el perfil tiene el módulo "🧪 Bot de seguir" habilitado. Todo pasa por el puente de la PC
// (el bot usa tu Chrome con Playwriter). Rutas: /api/agency/admin/clients/:id/follow* y /bot/run|stop (ig_follow).
(function () {
  'use strict';
  const toast = (m) => { try { showToast(m); } catch { console.log(m); } };
  const api = (path, opts = {}) => apiAdmin(path, opts, true);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const when = (ms) => ms ? new Date(ms).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  const ig = (u) => `<a href="https://www.instagram.com/${encodeURIComponent(u)}/" target="_blank" rel="noopener" style="color:inherit">@${esc(u)}</a>`;
  const B = 'height:32px;padding:0 10px;border-radius:9px;border:1px solid rgba(var(--ks-ink-rgb),0.16);background:var(--ks-card);color:var(--ks-text);font-weight:600;font-size:12.5px;cursor:pointer';
  const GOLD = 'height:34px;padding:0 12px;border-radius:9px;border:0;background:#f5b942;color:#040712;font-weight:700;font-size:13px;cursor:pointer';
  const REASONS = { no_te_sigue: 'no te sigue', no_devolvio: 'no devolvió el follow', manual: 'agregado a mano' };
  const S = { cid: '', data: null, tab: 'nonf', timer: null, dlg: null, busy: false };

  function dialog() {
    if (S.dlg) return S.dlg;
    const d = document.createElement('dialog');
    d.id = 'ksFollowDialog';
    d.style.cssText = 'max-width:860px;width:96vw;max-height:92vh;padding:18px;background:var(--ks-card);color:var(--ks-text);border:1px solid rgba(245,185,66,.35);border-radius:16px';
    d.addEventListener('click', onClick);
    d.addEventListener('close', () => { clearInterval(S.timer); S.timer = null; });
    document.body.appendChild(d);
    S.dlg = d;
    return d;
  }

  async function load() {
    try {
      const res = await api(`/api/agency/admin/clients/${encodeURIComponent(S.cid)}/follow`);
      if (!res?.success) throw new Error(res?.error || 'No se pudo leer el bot');
      S.data = res;
    } catch (err) { S.data = { error: err.message || String(err) }; }
    paint();
  }

  function stat(label, value, hint = '') {
    return `<div style="padding:10px 12px;border-radius:12px;background:rgba(var(--ks-ink-rgb),0.05);min-width:120px"><div style="font-size:11.5px;opacity:.7">${esc(label)}</div><div style="font-size:18px;font-weight:700">${value}</div>${hint ? `<div style="font-size:11px;opacity:.6">${esc(hint)}</div>` : ''}</div>`;
  }

  function rows(list, render, empty) {
    if (!list.length) return `<p style="opacity:.65;font-size:13px">${esc(empty)}</p>`;
    return `<div style="max-height:340px;overflow:auto;border:1px solid rgba(var(--ks-ink-rgb),0.1);border-radius:10px">${list.slice(0, 500).map(x => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 10px;border-bottom:1px solid rgba(var(--ks-ink-rgb),0.06);font-size:13px">${render(x)}</div>`).join('')}</div>${list.length > 500 ? `<p style="font-size:12px;opacity:.6">Mostrando 500 de ${list.length}.</p>` : ''}`;
  }

  function tabBody(s) {
    const queued = new Set(s.unfollowQueue.map(q => q.username));
    const prot = new Set(s.protected);
    if (S.tab === 'nonf') {
      const free = s.nonFollowers.filter(n => !queued.has(n.username) && !prot.has(n.username));
      return `<p style="font-size:12.5px;opacity:.75;margin:0 0 8px">Cuentas que seguís y no te siguen (última lectura ${when(s.snapshot.at)}${s.snapshot.complete ? '' : ' · incompleta'}). Las verificadas no se agregan solas. Protegé a las que quieras conservar.</p>
        ${free.length ? `<button style="${B};margin-bottom:8px" data-fa="queueAll">➕ Agregar las ${free.length} libres a la lista</button>` : ''}
        ${rows(s.nonFollowers, n => `<span>${ig(n.username)} ${n.verified ? '✔️' : ''} ${prot.has(n.username) ? '🛡️' : queued.has(n.username) ? '<small style="opacity:.6">en la lista</small>' : ''}</span>
          <span style="display:flex;gap:6px">${prot.has(n.username) ? '' : queued.has(n.username) ? `<button style="${B}" data-fa="unqueue" data-u="${esc(n.username)}">Sacar</button>` : `<button style="${B}" data-fa="queue" data-u="${esc(n.username)}">A la lista</button>`}
          <button style="${B}" data-fa="${prot.has(n.username) ? 'unprotect' : 'protect'}" data-u="${esc(n.username)}">${prot.has(n.username) ? 'Desproteger' : '🛡️ Proteger'}</button></span>`, 'Todavía no hay lectura completa. Tocá "📋 Leer ahora".')}`;
    }
    if (S.tab === 'queue') {
      const now = Date.now();
      return `<p style="font-size:12.5px;opacity:.75;margin:0 0 8px">El bot entra a cada perfil y deja de seguir de a ${s.config.burstMax} cada ${s.config.burstWindowMin} min (tope ${s.limits.unfollowPerDay} por día). Antes de tocar, revisa que no te siga. Cada cuenta espera 24 h en la lista para que puedas sacarla.</p>
        ${rows(s.unfollowQueue, q => `<span>${ig(q.username)} <small style="opacity:.6">${esc(REASONS[q.reason] || q.reason)} · ${q.readyAt > now ? `lista desde ${when(q.readyAt)}` : 'lista'}</small></span>
          <span style="display:flex;gap:6px"><button style="${B}" data-fa="unqueue" data-u="${esc(q.username)}">Sacar</button><button style="${B}" data-fa="protect" data-u="${esc(q.username)}">🛡️ Proteger</button></span>`, 'La lista está vacía.')}`;
    }
    if (S.tab === 'bot') {
      return rows(s.recentFollowed, f => `<span>${ig(f.username)} <small style="opacity:.6">${when(f.at)}${f.source ? ` · de ${esc(f.source)}` : ''}</small></span>
        <span style="font-size:12.5px">${f.unfollowedAt ? '👋 dejado de seguir' : f.followedBack ? '✅ te sigue (se mantiene)' : '⏳ esperando follow-back'}</span>`, 'El bot todavía no siguió a nadie.');
    }
    if (S.tab === 'prot') {
      return rows(s.protected.map(u => ({ username: u })), p => `<span>🛡️ ${ig(p.username)}</span><button style="${B}" data-fa="unprotect" data-u="${esc(p.username)}">Quitar</button>`, 'No protegiste ninguna cuenta.');
    }
    const logs = S.data.logs || [];
    return `<pre style="max-height:340px;overflow:auto;font-size:11.5px;white-space:pre-wrap;background:rgba(var(--ks-ink-rgb),0.05);padding:10px;border-radius:10px">${esc(logs.join('\n') || 'Sin registro en esta sesión del puente.')}</pre>`;
  }

  function settings(s) {
    const c = s.config;
    const num = (k, label, min, max) => `<label style="display:flex;flex-direction:column;font-size:12px;gap:3px">${label}<input type="number" data-fc="${k}" value="${esc(c[k])}" min="${min}" max="${max}" style="height:32px;border-radius:8px;padding:0 8px;width:110px"></label>`;
    return `<details style="margin:12px 0"><summary style="cursor:pointer;font-weight:600">⚙️ Ajustes</summary>
      <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:10px">
        ${num('followPerDay', `Seguir por día (máx ${s.hardLimits.followPerDay})`, 0, s.hardLimits.followPerDay)}
        ${num('unfollowPerDay', `Dejar de seguir por día (máx ${s.hardLimits.unfollowPerDay})`, 0, s.hardLimits.unfollowPerDay)}
        ${num('burstMax', 'Por tanda (máx 5)', 1, 5)}
        ${num('burstWindowMin', 'Cada cuántos min (mín 15)', 15, 120)}
        ${num('activeFrom', 'Desde (hora)', 0, 23)}
        ${num('activeTo', 'Hasta (hora)', 1, 24)}
        ${num('graceDays', 'Días para devolver el follow', 3, 30)}
      </div>
      <label style="display:flex;gap:6px;align-items:center;font-size:13px;margin-top:10px"><input type="checkbox" data-fc="autoQueueNonFollowers" ${c.autoQueueNonFollowers ? 'checked' : ''}> Agregar solos a la lista los que no te siguen (menos verificados y protegidos)</label>
      <label style="display:flex;flex-direction:column;font-size:12px;gap:3px;margin-top:10px">Cuentas semilla de tu tema (se sigue a quienes comentan en sus publicaciones). Separadas por coma o espacio.
        <textarea data-fc="seeds" rows="2" style="border-radius:8px;padding:6px 8px">${esc((c.seeds || []).join(', '))}</textarea></label>
      <button style="${GOLD};margin-top:10px" data-fa="saveCfg">💾 Guardar ajustes</button></details>`;
  }

  function paint() {
    const d = dialog();
    const res = S.data;
    const head = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px"><strong style="font-size:16px">🧪 Bot de seguir <small style="opacity:.6;font-weight:500">en prueba · usa tu Chrome</small></strong><button style="${B}" data-fa="close">Cerrar</button></div>`;
    if (!res) { d.innerHTML = `${head}<p>Cargando…</p>`; return; }
    if (res.error) { d.innerHTML = `${head}<p style="color:#fb7185">${esc(res.error)}</p><p style="font-size:12.5px;opacity:.7">El bot funciona solo con el puente de la PC prendido.</p>`; return; }
    if (!res.enabled) { d.innerHTML = `${head}<p style="margin:6px 0 12px">Este perfil todavía no tiene habilitado el Bot de seguir.</p><button type="button" style="${GOLD}" data-fa="enableHere">✅ Activar Bot de seguir en esta cuenta</button>`; return; }
    const s = res.summary;
    const cooldown = s.cooldownUntil ? `<div style="padding:10px 12px;border-radius:10px;background:rgba(251,113,133,.12);border:1px solid rgba(251,113,133,.4);margin-bottom:10px;font-size:13px">⛔ Instagram mostró un aviso de límite. El bot queda frenado hasta <b>${when(s.cooldownUntil)}</b>.${s.lastBlock ? ` <small style="opacity:.7">(${esc(s.lastBlock.detail)})</small>` : ''}</div>` : '';
    const tabs = [['nonf', `No te siguen (${s.nonFollowers.length})`], ['queue', `Para dejar de seguir (${s.unfollowQueue.length})`], ['bot', `Seguidos por el bot (${s.followedByBot})`], ['prot', `Protegidos (${s.protected.length})`], ['log', 'Registro']];
    d.innerHTML = `${head}${cooldown}
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px">
        ${stat('Estado', res.running ? '🟢 Trabajando' : '⚪ Detenido', s.activeNow ? `horario ${s.config.activeFrom}-${s.config.activeTo} h` : 'fuera de horario')}
        ${stat('Seguidos hoy', `${s.today.follows}/${s.limits.followPerDay}`, s.limits.warmupDay < 3 ? `calentando (día ${s.limits.warmupDay + 1})` : '')}
        ${stat('Dejados hoy', `${s.today.unfollows}/${s.limits.unfollowPerDay}`, `${s.config.burstMax} cada ${s.config.burstWindowMin} min`)}
        ${stat('Devolvieron el follow', s.followBackRate == null ? '—' : `${s.followBackRate}%`, `${s.followedBack} de ${s.followedByBot}`)}
        ${stat('Candidatos', s.candidates, s.config.seeds.length ? `${s.config.seeds.length} semillas` : 'cargá semillas')}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        ${res.running ? `<button style="${GOLD}" data-fa="stop">⏹ Detener</button>` : `
          <button style="${GOLD}" data-fa="run" data-mode="auto">▶ Seguir y dejar de seguir</button>
          <button style="${B}" data-fa="run" data-mode="unfollow">▶ Solo dejar de seguir</button>
          <button style="${B}" data-fa="run" data-mode="follow">▶ Solo seguir</button>
          <button style="${B}" data-fa="run" data-mode="scan">📋 Leer ahora</button>`}
        <button style="${B}" data-fa="reload">↻</button>
      </div>
      ${settings(s)}
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px">${tabs.map(([k, l]) => `<button style="${B};${S.tab === k ? 'background:#f5b942;color:#040712;border:0' : ''}" data-fa="tab" data-tab="${k}">${esc(l)}</button>`).join('')}</div>
      ${tabBody(s)}`;
  }

  async function act(fn, okMsg) {
    if (S.busy) return;
    S.busy = true;
    try { const r = await fn(); if (r && r.success === false) throw new Error(r.error || 'Error'); if (okMsg) toast(okMsg); }
    catch (err) { toast('❌ ' + (err.message || err)); }
    S.busy = false;
    await load();
  }

  const base = () => `/api/agency/admin/clients/${encodeURIComponent(S.cid)}`;
  const list = (action, usernames) => api(`${base()}/follow/list`, { method: 'POST', body: JSON.stringify({ action, usernames }) });

  function onClick(e) {
    const el = e.target.closest('[data-fa]');
    if (!el) return;
    const a = el.dataset.fa, u = el.dataset.u;
    if (a === 'close') return S.dlg.close();
    if (a === 'enableHere') return act(() => api(`${base()}/panels`, { method: 'PUT', body: JSON.stringify({ enabledPanels: { follow: true } }) }), '✅ Bot de seguir activado en esta cuenta');
    if (a === 'reload') return load();
    if (a === 'tab') { S.tab = el.dataset.tab; return paint(); }
    if (a === 'run') {
      const mode = el.dataset.mode;
      return act(() => api(`${base()}/bot/run`, { method: 'POST', body: JSON.stringify({ botType: 'ig_follow', mode, once: mode === 'scan' }) }), mode === 'scan' ? '📋 Leyendo seguidores y seguidos…' : '▶ Bot en marcha en tu Chrome');
    }
    if (a === 'stop') return act(() => api(`${base()}/bot/stop`, { method: 'POST', body: JSON.stringify({ botType: 'ig_follow' }) }), '⏹ Deteniendo…');
    if (['queue', 'unqueue', 'protect', 'unprotect'].includes(a)) return act(() => list(a, [u]));
    if (a === 'queueAll') {
      const s = S.data.summary; const q = new Set(s.unfollowQueue.map(x => x.username)); const p = new Set(s.protected);
      return act(() => list('queue', s.nonFollowers.filter(n => !q.has(n.username) && !p.has(n.username)).map(n => n.username)), 'Agregadas a la lista');
    }
    if (a === 'saveCfg') {
      const patch = {};
      S.dlg.querySelectorAll('[data-fc]').forEach(inp => { patch[inp.dataset.fc] = inp.type === 'checkbox' ? inp.checked : inp.value; });
      return act(() => api(`${base()}/follow/config`, { method: 'PUT', body: JSON.stringify(patch) }), '✅ Ajustes guardados');
    }
  }

  function open(client) {
    if (!client?.id) return toast('Seleccioná primero un cliente.');
    S.cid = client.id; S.data = null; S.tab = 'nonf';
    dialog().showModal();
    paint();
    load();
    clearInterval(S.timer);
    // Refresca cada 15 s mientras está abierta, sin pisar lo que estás escribiendo en Ajustes
    S.timer = setInterval(() => { if (!S.dlg.querySelector('details[open]')) load(); }, 15000);
  }

  window.KSFollow = { open };
})();
