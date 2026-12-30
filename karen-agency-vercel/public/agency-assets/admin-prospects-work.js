// Prospectos · Mesa de trabajo: qué hacer hoy, estadísticas reales y los reels de prueba de cada carpeta.
// Los datos salen del puente local (/api/agency/admin/agency-prospects-work). Lo montan admin-prospects.js y la carpeta de admin.html.
(function () {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const ic = (n, cls = '') => `<span class="material-symbols-outlined ksx-ic ${cls}" aria-hidden="true">${n}</span>`;
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const pctTxt = (n) => `${String(n).replace('.', ',')}%`;
  const MAX_PHOTOS = 6;
  // Reels de prueba: 3 reels hechos por la Fábrica con las fotos de su Instagram, antes de escribirle.
  const GIFT_ON = true;
  const W = { data: null, for: null, loading: false, timer: 0, tab: 'niche', forms: {}, scripts: {}, videos: {} };
  const call = (path, opts) => apiAdmin(`/api/agency/admin/${path}`, opts || {}, true);
  const toast = (t) => { try { showToast(t); } catch {} };
  const fail = (err) => toast('❌ ' + (err?.message || err));
  const list = () => { try { return apState.data?.prospects || []; } catch { return []; } };
  const formOf = (u) => (W.forms[u] ||= { photos: [] });
  const nameOf = (p) => p.fullName || p.username;

  const css = `
  .kpw{display:flex;flex-direction:column;gap:18px;margin-top:18px}
  .kpw-cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
  .kpw-side{display:flex;flex-direction:column;gap:18px;min-width:0}
  .kpw-group{display:flex;flex-direction:column;gap:6px;padding:12px 0;border-top:1px solid rgba(var(--md-on-surface-rgb),.1)}
  .kpw-group:first-child{border-top:0;padding-top:0}
  .kpw-people{display:flex;flex-wrap:wrap;gap:6px}
  .kpw .kpw-person{border:1px solid rgba(var(--md-on-surface-rgb),.15);background:var(--md-surface-ctr);color:var(--md-on-surface);border-radius:999px;padding:6px 12px;min-height:32px;font:600 12px/16px var(--font-sans);cursor:pointer;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kpw .kpw-person:hover{border-color:var(--md-primary)}
  .kpw-funnel{display:flex;flex-direction:column;gap:10px}
  .kpw-frow{display:grid;grid-template-columns:130px minmax(0,1fr) 92px;gap:10px;align-items:center;font:400 13px/18px var(--font-sans);color:var(--md-on-surface)}
  .kpw-track{height:12px;border-radius:0 4px 4px 0;background:rgba(var(--md-on-surface-rgb),.07)}
  .kpw-track i{display:block;height:100%;border-radius:0 4px 4px 0;background:var(--md-tertiary)}
  .kpw-frow b{font-variant-numeric:tabular-nums}
  .kpw-weeks{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:6px;align-items:end;border-bottom:1px solid rgba(var(--md-on-surface-rgb),.2)}
  .kpw-week{position:relative;height:140px;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px;background:none;border:0;padding:0;outline-offset:2px}
  .kpw-week i{display:block;width:min(24px,80%)}
  .kpw-week .no{background:color-mix(in srgb,var(--md-on-surface-variant) 45%,var(--md-surface-lowest));border-radius:4px 4px 0 0}
  .kpw-week .yes{background:var(--md-tertiary)} .kpw-week .yes:first-of-type{border-radius:4px 4px 0 0}
  .kpw-week .n{font:600 11px/14px var(--font-sans);color:var(--md-on-surface-variant)}
  .kpw-tip{display:none;position:absolute;bottom:100%;left:50%;transform:translateX(-50%);z-index:5;background:var(--md-on-surface);color:var(--md-surface-lowest);padding:6px 10px;border-radius:8px;font:500 12px/16px var(--font-sans);white-space:nowrap;pointer-events:none}
  .kpw-week:hover .kpw-tip,.kpw-week:focus-visible .kpw-tip{display:block}
  .kpw-week:nth-child(-n+2) .kpw-tip{left:0;transform:none} .kpw-week:nth-child(n+7) .kpw-tip{left:auto;right:0;transform:none}
  .kpw-xl{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:6px;text-align:center;font:400 11px/14px var(--font-sans);color:var(--md-on-surface-variant);margin-top:4px}
  .kpw-legend{display:flex;gap:14px;flex-wrap:wrap;font:400 12px/16px var(--font-sans);color:var(--md-on-surface-variant)}
  .kpw-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
  .kpw table{width:100%;border-collapse:collapse;font:400 13px/18px var(--font-sans);color:var(--md-on-surface);font-variant-numeric:tabular-nums}
  .kpw th,.kpw td{padding:8px 6px;text-align:right;border-top:1px solid rgba(var(--md-on-surface-rgb),.1)} .kpw th:first-child,.kpw td:first-child{text-align:left}
  .kpw th{font-weight:600;color:var(--md-on-surface-variant);border-top:0;font-size:12px}
  .kpw-note{margin:0;font:400 12px/17px var(--font-sans);color:var(--md-on-surface-variant)}
  .kpw-gift video{width:100%;border-radius:12px;background:#000;aspect-ratio:9/16;display:block}
  .kpw-reels{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
  .kpw-reel{display:flex;flex-direction:column;gap:6px;min-width:0;font:400 12px/16px var(--font-sans)}
  .kpw-ph{aspect-ratio:9/16;border-radius:12px;border:1px dashed rgba(var(--md-on-surface-rgb),.3);background:var(--md-surface-ctr);color:var(--md-on-surface);cursor:pointer;font:600 12px/16px var(--font-sans);width:100%;min-height:0}
  .kpw-thumbs{display:flex;gap:6px;flex-wrap:wrap} .kpw-thumbs button{padding:0;border:0;background:none;cursor:pointer;position:relative} .kpw-thumbs img{width:52px;height:52px;object-fit:cover;border-radius:10px;display:block}
  .kpw-script{display:flex;flex-direction:column;gap:6px;padding:12px;border-radius:14px;background:var(--md-surface-ctr);font:400 13px/19px var(--font-sans);color:var(--md-on-surface)} .kpw-script p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
  .kpw-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:36px;padding:6px 14px;border-radius:999px;border:1px solid rgba(var(--md-on-surface-rgb),.2);background:var(--md-surface-ctr);color:var(--md-on-surface);font:600 12px/16px var(--font-sans);cursor:pointer;text-decoration:none}
  .kpw-btn.pri{background:var(--md-primary-ctr);color:var(--md-on-primary-ctr);border-color:transparent} .kpw-btn:disabled{opacity:.5;cursor:default}
  .kpw-name{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font:400 12px/16px var(--font-sans);color:var(--md-on-surface-variant)} .kpw-name input{min-height:34px;border-radius:10px;border:1px solid rgba(var(--md-on-surface-rgb),.2);background:var(--md-surface-lowest);color:var(--md-on-surface);padding:4px 10px;width:170px}
  @media(max-width:900px){.kpw-cols{grid-template-columns:minmax(0,1fr)}}
  @media(max-width:480px){.kpw th,.kpw td{padding:8px 3px}.kpw-frow{grid-template-columns:104px minmax(0,1fr) 76px}.kpw-btn{min-height:44px}.kpw .kpw-person{min-height:44px}}`;
  function ensureCss() {
    if (document.getElementById('kpwCss')) return;
    const s = document.createElement('style'); s.id = 'kpwCss'; s.textContent = css; document.head.appendChild(s);
  }

  // ── Hoy: a quién le toca qué ──
  function agendaHtml(d) {
    const people = new Map(list().map(p => [p.username, p]));
    const total = d.agenda.reduce((a, g) => a + g.count, 0);
    const groups = d.agenda.map(g => (!GIFT_ON && g.id === 'prepare' ? { ...g, title: 'Escribiles hoy', hint: 'Los mejores puntajes que todavía no contactaste.' } : g)).map(g => `<div class="kpw-group"><div class="ksx-between"><b class="ksx-title-md">${esc(g.title)}</b><span class="ksx-pill ${['deliver', 'answer', 'propose'].includes(g.id) ? 'sec' : 'neu'}">${g.count}</span></div>
      <p class="kpw-note">${esc(g.hint)}</p>
      <div class="kpw-people">${g.usernames.map(u => `<button type="button" class="kpw-person" data-kw="open" data-u="${esc(u)}">${esc(nameOf(people.get(u) || { username: u }))}</button>`).join('')}${g.count > g.usernames.length ? `<span class="kpw-note" style="align-self:center">y ${g.count - g.usernames.length} más</span>` : ''}
      ${GIFT_ON && g.id === 'prepare' ? `<button type="button" class="kpw-btn pri" data-kw="batch"${d.engineReady ? '' : ' disabled'}>${ic('movie')}Crear reels de prueba (3 carpetas)</button>` : ''}</div></div>`).join('');
    const busy = Object.entries(d.jobs).filter(([, j]) => j.state !== 'error');
    return `<div class="ksx-card"><div class="ksx-between" style="flex-wrap:wrap"><h2 class="ksx-h2">Tu trabajo de hoy</h2><span class="ksx-body-sm">${plural(d.stats.today.contacted, 'mensaje enviado', 'mensajes enviados')} · ${plural(d.stats.today.replied, 'respuesta', 'respuestas')} hoy</span></div>
      ${busy.length ? `<p class="kpw-note" role="status">${ic('movie')} ${busy.map(([u, j]) => `@${esc(u)}: ${esc(j.phase || 'en la fila')} (${j.done}/${j.total})`).join(', ')}. Cada tanda tarda unos minutos.</p>` : ''}
      <div>${total ? groups : '<p class="kpw-note">Nada pendiente. Lanzá una búsqueda para sumar negocios nuevos.</p>'}</div>
      ${!GIFT_ON || d.engineReady ? '' : '<p class="kpw-note">La Fábrica de Reels automática no está lista en esta PC: reiniciá el puente.</p>'}
      ${GIFT_ON ? `<label class="kpw-name">Tu nombre en los mensajes <input data-kw-sender maxlength="40" value="${esc(d.senderName)}" placeholder="Ej.: Ana" autocomplete="off"></label>${d.cases?.total > 0 ? `<p class="kpw-note">${ic('school')} El equipo ya aprendió de ${plural(d.cases.total, 'caso real', 'casos reales')} (${d.cases.replied} contestaron, ${d.cases.clients} se hicieron clientes).</p>` : ''}` : ''}</div>`;
  }

  // ── Estadísticas ──
  function funnelHtml(s) {
    const max = Math.max(1, s.funnel[0].n), contacted = s.total.sent;
    return `<div class="ksx-card"><h2 class="ksx-h2">Tu embudo</h2><div class="kpw-funnel">${s.funnel.filter(f => GIFT_ON || f.id !== 'delivered').map((f, i) => `<div class="kpw-frow"><span>${f.label}</span><div class="kpw-track"><i style="width:${f.n ? Math.max(1, f.n / max * 100) : 0}%"></i></div><span><b>${f.n}</b>${i > 1 && contacted ? ` · ${pctTxt(Math.round(f.n / contacted * 1000) / 10)}` : ''}</span></div>`).join('')}</div>
      <p class="kpw-note">Los porcentajes son sobre los contactados.${s.medianReplyHours != null ? ` Cuando responden, la mitad lo hace en menos de ${s.medianReplyHours < 48 ? plural(Math.max(1, Math.round(s.medianReplyHours)), 'hora', 'horas') : plural(Math.round(s.medianReplyHours / 24), 'día', 'días')}.` : ''}</p>
      <p class="kpw-note"><b>${contacted < s.minSample ? `Llevás ${plural(contacted, 'contacto', 'contactos')}: con menos de ${s.minSample} todavía no hay conclusiones, solo hay que seguir escribiendo.` : `Respuesta: ${pctTxt(s.total.replyPct)} · Cierre: ${pctTxt(s.total.closePct)}.`}</b></p></div>`;
  }
  function weeksHtml(s) {
    const max = Math.max(1, ...s.byWeek.map(w => w.sent)), H = 118;
    return `<div class="ksx-card"><div class="ksx-between" style="flex-wrap:wrap"><h2 class="ksx-h2">Mensajes por semana</h2><div class="kpw-legend"><span><i style="background:var(--md-tertiary)"></i>Respondieron</span><span><i style="background:color-mix(in srgb,var(--md-on-surface-variant) 45%,var(--md-surface-lowest))"></i>Sin respuesta</span></div></div>
      <div><div class="kpw-weeks">${s.byWeek.map(w => { const y = w.replied / max * H, n = (w.sent - w.replied) / max * H; const tip = `Semana del ${w.label}: ${plural(w.sent, 'mensaje', 'mensajes')}, ${plural(w.replied, 'respuesta', 'respuestas')}`; return `<div class="kpw-week" tabindex="0" role="img" aria-label="${tip}"><span class="kpw-tip">${tip}</span>${w.sent ? `<span class="n">${w.sent}</span>` : ''}${n ? `<i class="no" style="height:${n}px"></i>` : ''}${y ? `<i class="yes" style="height:${y}px"></i>` : ''}</div>`; }).join('')}</div>
      <div class="kpw-xl">${s.byWeek.map(w => `<span>${w.label}</span>`).join('')}</div></div>
      <p class="kpw-note">Cada respuesta se cuenta en la semana en que escribiste, no en la que contestaron.</p></div>`;
  }
  const TABS = [['niche', 'Por rubro', 'byNiche'], ['approach', 'Por enfoque', 'approach'], ...(GIFT_ON ? [['gift', 'Con o sin reels de prueba', 'gift']] : []), ['country', 'Por país', 'byCountry'], ['channel', 'Por canal', 'byChannel'], ['week', 'Por semana', 'byWeek']];
  function tableHtml(s) {
    const rows = W.tab === 'approach' ? (W.setter?.byApproach || []).map(r => ({ ...r, replyPct: r.replyRatePct, enough: r.sent >= s.minSample })) : s[TABS.find(t => t[0] === W.tab)[2]];
    return `<div class="ksx-card"><div class="ksx-between" style="flex-wrap:wrap"><h2 class="ksx-h2">Qué está funcionando</h2><div class="ksx-tools" style="gap:4px;flex-wrap:wrap">${TABS.map(([k, l]) => `<button type="button" class="ksx-chip${W.tab === k ? ' on' : ''}" style="padding:4px 8px" data-kw="tab" data-k="${k}" aria-pressed="${W.tab === k}">${l}</button>`).join('')}</div></div>
      ${rows.some(r => r.sent) ? `<div style="overflow-x:auto"><table><thead><tr><th scope="col">Grupo</th><th scope="col">Escritos</th><th scope="col">Respuestas</th><th scope="col">%</th><th scope="col">Clientes</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.label)}</td><td>${r.sent}</td><td>${r.replied}</td><td>${r.sent ? pctTxt(r.replyPct) + (r.enough ? '' : ' *') : '—'}</td><td>${r.clients}</td></tr>`).join('')}</tbody></table></div>
      ${rows.some(r => r.sent && !r.enough) ? `<p class="kpw-note">* Menos de ${s.minSample} contactos: el porcentaje puede ser casualidad.</p>` : ''}` : '<p class="kpw-note">Todavía no escribiste a nadie. Esta tabla se llena sola con cada mensaje.</p>'}</div>`;
  }
  // Lo que ya medía «Rendimiento Setter»: enfoque ganador, DMs respondidos por la API y la guía de venta
  function setterHtml() {
    const x = W.setter; if (!x) return '';
    const m = x.summary || {}, w = x.winner, guide = x.advisoryGuide || [];
    return `<div class="ksx-card"><h2 class="ksx-h2">Setter y guía de venta</h2>
      <p class="kpw-note">DMs respondidos solos: <b>${m.apiAutoReplied || 0} de ${m.apiIncoming || 0}</b> · Interesados detectados: <b>${m.apiHotLeads || 0}</b>${w && w.sent ? ` · Enfoque que más respuestas trae: <b>${esc(w.label)}</b> (${w.replied} de ${w.sent})` : ''}</p>
      ${guide.length ? `<details><summary style="cursor:pointer;font-weight:600">Cómo responder y vender por DM</summary><ul style="margin:10px 0 0;padding-left:18px;font-size:13px;line-height:1.5">${guide.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : ''}</div>`;
  }
  function render() {
    const el = document.getElementById('ksProspectWork');
    if (!el) return;
    if (el.contains(document.activeElement) && document.activeElement.matches('[data-kw-sender]')) return; // no pisar lo que se está escribiendo
    const d = W.data;
    el.innerHTML = d ? `<div class="kpw">${`<div class="kpw-cols">${agendaHtml(d)}<div class="kpw-side">${funnelHtml(d.stats)}${weeksHtml(d.stats)}</div></div>${tableHtml(d.stats)}${setterHtml()}`}</div>` : '';
  }

  async function load() {
    if (W.loading) { W.again = true; return; }
    W.loading = true;
    try {
      const before = Object.keys(W.data?.jobs || {}).filter(u => W.data.jobs[u].state !== 'error');
      [W.data, W.setter] = await Promise.all([call('agency-prospects-work'), call('setter-stats').catch(() => W.setter || null)]);
      const finished = before.filter(u => !W.data.jobs[u] || W.data.jobs[u].state === 'error');
      render();
      refreshCard();
      if (finished.length) {
        finished.forEach(u => { delete W.scripts[u]; toast(W.data.jobs[u] ? `❌ No se pudieron hacer los reels de prueba de @${u}` : `🎬 Reels de prueba listos para @${u}`); });
        window.loadAgencyProspects?.();
      }
      clearTimeout(W.timer);
      if (Object.values(W.data.jobs).some(j => j.state !== 'error')) W.timer = setTimeout(load, 5000);
    } catch { /* PC apagada o puente viejo: la herramienta de siempre ya lo avisa */ } finally {
      W.loading = false;
      if (W.again) { W.again = false; load(); }
    }
  }
  /** Lo llama el resumen cada vez que se redibuja: solo vuelve a pedir datos si la lista cambió. */
  function sync() {
    ensureCss();
    render();
    let d = null; try { d = apState.data; } catch {}
    if (d && d !== W.for) { W.for = d; load(); }
  }

  // ── Tarjeta «Reels de prueba» dentro de la carpeta ──
  function giftInner(p) {
    const u = p.username, f = formOf(u), job = W.data?.jobs?.[u], busy = job && job.state !== 'error', reels = p.gift?.reels || [];
    const diagnosis = p.gift?.diagnosis, problems = diagnosis?.problems || [], summary = diagnosis?.summary;
    const s = W.scripts[u];
    const script = (title, text, extra = '') => text ? `<div class="kpw-script"><b>${title}</b><p>${esc(text)}</p><div class="pfx-row wrap"><button type="button" class="kpw-btn" data-kw="copy" data-text="${esc(text)}">${ic('content_copy')}Copiar</button>${extra}</div></div>` : '';
    const wa = s?.whatsapp ? `<a class="kpw-btn" data-kw="wa" target="_blank" rel="noopener noreferrer" href="https://wa.me/${esc(s.whatsapp)}?text=${encodeURIComponent(p.message || '')}">${ic('chat')}Escribirle por WhatsApp</a>` : '';
    let steps = '';
    if (s && p.status === 'contacted') steps = script('Si no contesta en 3 días', s.followUp);
    if (s && p.status === 'replied') steps = !p.giftDeliveredAt
      ? script('Dijo que sí: mandale los reels con esto', reels.length ? s.delivery : '', `<button type="button" class="kpw-btn pri" data-kw="delivered">${ic('check')}Ya se los mandé</button>`)
      : script('A los 2 días', s.checkin) + script('La propuesta', s.proposal, p.proposalAt ? `<span class="pfx-muted">Propuesta hecha el ${new Date(p.proposalAt).toLocaleDateString('es-AR')}</span>` : `<button type="button" class="kpw-btn pri" data-kw="proposal">${ic('check')}Ya se la hice</button>`);
    const maker = busy ? `<p class="kpw-note" role="status">${job.state === 'queued' ? 'En la fila: hay otra tanda haciéndose antes.' : `${esc(job.phase || 'Haciendo los reels')}: ${job.done} de ${job.total} listos.`} Podés seguir con otra cosa.</p>` : `
      <p class="kpw-note">Las fotos se buscan solas en su Instagram. Si preferís elegirlas vos, subí de 3 a ${MAX_PHOTOS} (de su cuenta o de su local).${W.data?.autoPhotos === false ? ' Ahora no se pueden buscar solas: subilas a mano o saldrá con video de stock del rubro.' : ''}</p>
      ${f.photos.length ? `<div class="kpw-thumbs">${f.photos.map((src, i) => `<button type="button" data-kw="rmphoto" data-i="${i}" aria-label="Quitar foto ${i + 1}" title="Quitar"><img src="${src}" alt=""></button>`).join('')}</div>` : ''}
      <div class="pfx-row wrap"><label class="kpw-btn">${ic('add_photo_alternate')}Subir fotos<input type="file" accept="image/*" multiple hidden data-kw-photos></label>
        <button type="button" class="kpw-btn${reels.length ? '' : ' pri'}" data-kw="make"${W.data?.engineReady === false ? ' disabled' : ''}>${ic('movie')}${reels.length ? 'Rehacer reels de prueba' : 'Crear reels de prueba'}</button></div>`;
    return `<div class="pfx-head"><h2>${ic('movie', 'lg c-pri')}Reels de prueba para su negocio</h2>${p.giftDeliveredAt ? '<span class="apx-pill ter">Entregado</span>' : reels.length ? '<span class="apx-pill ter">Listo</span>' : ''}</div>
      ${job?.state === 'error' ? `<p class="kpw-note c-err" role="alert">No se pudieron hacer: ${esc(job.error)}</p>` : ''}
      ${problems.length ? `<div class="kpw-script"><b>${ic('search')} Lo que vimos en su Instagram</b>${summary ? `<p>${esc(summary)}</p>` : ''}<ul style="margin:6px 0 0 18px;padding:0">${problems.map(x => `<li><b>${esc(x.problem)}</b> → ${esc(x.solution)}</li>`).join('')}</ul></div>` : ''}${reels.length ? `<div class="kpw-reels">${reels.map((r, i) => { const v = W.videos[`${u}/${r.file}`]; return `<div class="kpw-reel">${v ? `<video controls playsinline preload="metadata" src="${v}"></video><a class="kpw-btn" href="${v}" download="${esc(u)}-reel-${i + 1}.mp4">${ic('download')}Bajar</a>` : `<button type="button" class="kpw-ph" data-kw="video" data-file="${esc(r.file)}">${ic('play_circle', 'lg')}<br>Ver reel ${i + 1}</button>`}${r.angle ? `<p class="kpw-note">${esc(r.angle)}</p>` : ''}<button type="button" class="kpw-btn" data-kw="copy" data-text="${esc(r.caption)}">Copiar texto</button></div>`; }).join('')}</div><p class="kpw-note">Los hizo la Fábrica de Reels con sus fotos y música. Miralos antes de mandarlos.</p>` : ''}
      ${maker}${steps}${['new', 'approved'].includes(p.status) ? wa : ''}`;
  }
  const giftCard = (p) => { if (!GIFT_ON) return ''; ensureCss(); if (!W.scripts[p.username]) loadScripts(p.username); return `<section class="pfx-card pri kpw-gift" data-gift="${esc(p.username)}">${giftInner(p)}</section>`; };
  function refreshCard() {
    const el = document.querySelector('[data-gift]');
    const p = el && list().find(x => x.username === el.dataset.gift);
    if (!p || [...el.querySelectorAll('video')].some(v => !v.paused)) return;
    el.innerHTML = giftInner(p);
  }
  async function loadScripts(u) {
    try { W.scripts[u] = await call(`agency-prospects/${encodeURIComponent(u)}/scripts`); refreshCard(); } catch {}
  }
  /** Achica la foto en el navegador: viaja liviana y siempre como JPG. */
  async function shrink(file) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.86);
  }
  async function sendEvent(p, event) {
    const r = await call(`agency-prospects/${encodeURIComponent(p.username)}/event`, { method: 'POST', body: JSON.stringify({ event }) });
    Object.assign(p, r.prospect);
  }

  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.matches?.('[data-kw-sender]')) {
      try { const r = await call('agency-prospects-sender', { method: 'PUT', body: JSON.stringify({ name: t.value }) }); W.data.senderName = r.name; W.scripts = {}; toast('💾 Tu nombre quedó en los mensajes'); window.loadAgencyProspects?.(); } catch (err) { fail(err); }
      return;
    }
    const u = t.closest?.('[data-gift]')?.dataset.gift;
    if (!u) return;
    if (t.matches('[data-kw-photos]')) {
      const f = formOf(u); let bad = 0;
      for (const file of [...t.files]) { if (f.photos.length >= MAX_PHOTOS) break; try { f.photos.push(await shrink(file)); } catch { bad++; } }
      if (bad) toast(`No se pudo leer ${plural(bad, 'foto', 'fotos')}: probá con JPG o PNG`);
      refreshCard();
    }
  });
  document.addEventListener('click', async (e) => {
    const b = e.target.closest?.('[data-kw]');
    if (!b) return;
    const a = b.dataset.kw, u = b.closest('[data-gift]')?.dataset.gift || b.dataset.u, p = list().find(x => x.username === u);
    try {
      if (a === 'tab') { W.tab = b.dataset.k; render(); }
      else if (a === 'open' && p) window.KSProspects?.openFolder(p.status, p.username);
      else if (a === 'copy') { await navigator.clipboard.writeText(b.dataset.text); toast('📋 Copiado'); }
      else if (a === 'rmphoto') { formOf(u).photos.splice(Number(b.dataset.i), 1); refreshCard(); }
      else if (a === 'batch') { b.disabled = true; const r = await call('agency-prospects-gifts', { method: 'POST', body: JSON.stringify({ count: 3 }) }); toast(`🎬 Creando reels de prueba para ${plural(r.queued.length, 'carpeta', 'carpetas')}`); load(); }
      else if (a === 'make') { b.disabled = true; const f = formOf(u); await call(`agency-prospects/${encodeURIComponent(u)}/gift`, { method: 'POST', body: JSON.stringify(f) }); toast('🎬 Haciendo los reels'); load(); }
      else if (a === 'wa' && p) sendEvent(p, 'whatsapp').catch(() => {});
      else if (a === 'delivered' || a === 'proposal') { b.disabled = true; await sendEvent(p, a); toast('💾 Anotado'); refreshCard(); load(); }
      else if (a === 'video') {
        b.disabled = true; b.textContent = 'Cargando…';
        // El video pide sesión y <video> no manda el token: se baja con fetch y se muestra desde memoria
        const res = await fetch(`${bridge()}/api/agency/admin/agency-prospects/${encodeURIComponent(u)}/gift/${encodeURIComponent(b.dataset.file)}`, { headers: { Authorization: `Bearer ${getAdminToken(true)}` } });
        if (!res.ok) { b.disabled = false; b.textContent = 'Reintentar'; throw new Error('El video no está en esta PC'); }
        W.videos[`${u}/${b.dataset.file}`] = URL.createObjectURL(await res.blob());
        refreshCard();
      }
    } catch (err) { if (b.isConnected && a !== 'video') b.disabled = false; fail(err); }
  });
  window.KSProspectWork = { sync, giftCard, load };
})();
