// Portal del cliente en el celular — pantalla 7 del diseño aprobado (11/12/2026).
// Se ve igual en el celular y en la computadora (en la compu, centrado como una columna).
//   Inicio: saludo, aviso «para aprobar», cómo se ve el perfil, «Subir material» y «Calendario»
//   Barra de abajo: Inicio · Contenido · Números · Mi cuenta (cada una muestra las secciones de siempre)
(function () {
  'use strict';
  const $id = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const mq = { matches: true, addEventListener() {} };
  const data = () => { try { return typeof clientData !== 'undefined' ? clientData : null; } catch { return null; } };
  const pad = (n) => String(n).padStart(2, '0');
  const dayOf = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const hhmm = (iso) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const typeLabel = (p) => p.type === 'reel' ? 'Reel' : p.type === 'story' ? 'Historia' : (Array.isArray(p.mediaUrls) && p.mediaUrls.length > 1) ? 'Carrusel' : 'Publicación';
  const TAB_FOR = { gallery: 'contenido', calendar: 'contenido', stats: 'numeros', objectives: 'numeros', extras: 'cuenta', ig: 'inicio', all: 'inicio' };
  const S = { tab: 'inicio', feed: 'feed', menu: false, ring: 'neon_azul', ringImg: null, ringTried: false, ringMsg: '' };
  const ring = 'border-radius:50%;padding:2px;background:linear-gradient(135deg,#e11d89,#f5b942);flex:0 0 auto';

  function thumb(p) {
    const fn = window.karenPostMediaHtml;
    const style = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block';
    if (fn) { try { return fn(p, { style }); } catch {} }
    const u = p.thumbnailUrl || p.mediaUrl || (p.mediaUrls || [])[0];
    return u ? `<img src="${esc(u)}" alt="" loading="lazy" style="${style}" onerror="this.remove()">` : '';
  }
  const cell = (inner, i, badge) => `<div style="aspect-ratio:4/5;background:${i % 2 ? '#1e2a52' : '#2a1d3f'};position:relative;overflow:hidden">${inner || ''}${badge ? `<span style="position:absolute;top:6px;right:6px;padding:1px 6px;border-radius:6px;background:#f5b942;color:#040712;font-size:10px;font-weight:700;z-index:2">${badge}</span>` : ''}</div>`;

  function igConnectCard(c) {
    const connected = Boolean(c.metaInstagramConnected || c.composioConnected || c.igConnected || c.chromeProfile?.loggedInAt || ($id('igConnectChip') && $id('igConnectChip').hidden));
    if (connected) return '';
    return `<div style="padding:14px;border-radius:14px;background:linear-gradient(135deg,rgba(225,29,137,0.14),rgba(245,185,66,0.12));border:1px solid rgba(245,185,66,0.4);display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:12px">
      <div style="flex:1 1 220px;font-size:13px"><strong style="font-size:14px;color:var(--ks-gold-text)">🔗 Conectá tu Instagram oficial</strong><br><span style="color:var(--ks-text-soft)">Seguí nuestra guía rápida en 2 pasos (sin riesgo de bloqueos).</span></div>
      <button type="button" data-k="igconnect" style="height:42px;padding:0 16px;border-radius:10px;border:0;background:linear-gradient(135deg,#e11d89,#f5b942);color:#fff;font-weight:700;cursor:pointer">🔗 Conectar Instagram (guía en 2 pasos)</button>
    </div>`;
  }
  function home(c, extras = true) {
    const posts = c.posts || [], today = dayOf(new Date());
    const published = posts.filter(p => p.status === 'published');
    const approvals = posts.filter(p => p.status === 'pending_approval').sort((a, b) => String(a.scheduledAt || '9999').localeCompare(String(b.scheduledAt || '9999')));
    const todayPost = posts.find(p => p.scheduledAt && dayOf(p.scheduledAt) === today && p.status !== 'published');
    const feedPosts = (S.feed === 'reels' ? published.filter(p => p.type === 'reel') : S.feed === 'stories' ? published.filter(p => p.type === 'story') : published.filter(p => p.type !== 'reel' && p.type !== 'story'))
      .slice().sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    const cells = [];
    if (todayPost && S.feed === 'feed') cells.push(cell(thumb(todayPost), 0, 'HOY'));
    feedPosts.slice(0, 6 - cells.length).forEach(p => cells.push(cell(thumb(p), cells.length)));
    while (cells.length < 6) cells.push(cell('', cells.length));
    const acc = (c.igAnalytics || c.instagramSnapshot?.insights || {}).account || {};
    const followers = Number(acc.followers ?? c.metrics?.followers ?? c.instagramSnapshot?.followers ?? 0);
    const following = Number(acc.following ?? c.instagramSnapshot?.following ?? 0);
    const profilePic = c.profilePicUrl || c.instagramSnapshot?.profilePicUrl || '';
    const av = profilePic ? `<img src="${esc(profilePic)}" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover;border:2px solid #000;box-sizing:border-box">` : `<div style="width:100%;height:100%;border-radius:50%;background:var(--ks-raised);border:2px solid #000;box-sizing:border-box"></div>`;
    const tabBtn = (k, l) => `<div data-k="feed:${k}" style="flex:1;padding:8px;cursor:pointer;${S.feed === k ? 'border-bottom:2px solid #f8fafc;font-weight:700' : 'color:var(--ks-text-muted)'}">${l}</div>`;
    const first = approvals[0];
    return `<div style="padding:12px 16px;display:flex;flex-direction:column;gap:12px">
      ${igConnectCard(c)}
      ${first ? `<div style="padding:12px;border-radius:14px;background:rgba(245,185,66,0.1);border:1px solid rgba(245,185,66,0.35);display:flex;align-items:center;gap:10px">
        <div style="flex:1;font-size:13px"><strong>${approvals.length} publicación${approvals.length === 1 ? '' : 'es'} para aprobar</strong><br><span style="color:var(--ks-text-soft)">${esc(typeLabel(first))}${first.scheduledAt ? (dayOf(first.scheduledAt) === today ? ' de hoy ' : ' del ' + new Date(first.scheduledAt).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) + ' ') + hhmm(first.scheduledAt) : ''}</span></div>
        <button type="button" data-k="approve:${esc(first.id)}" style="height:44px;padding:0 14px;border-radius:10px;border:0;background:#f5b942;color:#040712;font-weight:700">Ver</button></div>` : ''}
      <div style="border-radius:22px;border:1px solid rgba(245,185,66,0.35);background:#000;overflow:hidden">
        <div style="padding:12px 14px;display:flex;align-items:center;gap:12px">
          <div style="width:58px;height:58px;${ring}">${av}</div>
          <div style="flex:1;display:flex;justify-content:space-around;text-align:center;font-size:12px">
            <div><strong style="font-size:15px">${published.length.toLocaleString('es-AR')}</strong><br>posts</div>
            <div><strong style="font-size:15px">${followers.toLocaleString('es-AR')}</strong><br>seguidores</div>
            <div><strong style="font-size:15px">${following.toLocaleString('es-AR')}</strong><br>seguidos</div></div></div>
        <div style="padding:0 14px 10px;font-size:13px"><strong>@${esc(String(c.igHandle || '').replace(/^@/, ''))}</strong><br><span style="color:var(--ks-text-soft)">Así se va a ver tu perfil esta semana</span></div>
        <div style="display:flex;border-top:1px solid #222;font-size:12px;text-align:center">${tabBtn('feed', 'Feed')}${tabBtn('reels', 'Reels')}${tabBtn('stories', 'Historias')}</div>
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px">${cells.join('')}</div></div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
        <button type="button" data-k="upload" style="height:48px;border-radius:12px;border:0;background:linear-gradient(135deg,#e11d89,#f5b942);color:#fff;font-weight:700">Subir material</button>
        <button type="button" data-k="calendar" style="height:48px;border-radius:12px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-card);color:var(--ks-text);font-weight:600">Calendario</button></div>
      ${extras ? ringCard() + avatarCard(c) + brandingCard() : ''}</div>`;
  }

  // ── Foto de perfil con aro de color (oferta automática) ──
  function ringCard() {
    const T = window.KSTemplates;
    if (!T) return '';
    return `<section class="ksc-card" style="padding:14px;border-radius:16px;background:rgba(var(--ks-ground-rgb),0.6);border:1px solid rgba(var(--ks-ink-rgb),0.1);display:flex;flex-direction:column;gap:10px">
      <div><strong style="font-size:15px">✨ Mejorá tu foto de perfil</strong><div style="color:var(--ks-text-muted);font-size:12px">Le sumamos un aro de color para que tu perfil resalte. Gratis.</div></div>
      <div style="display:flex;gap:12px;align-items:center">
        <canvas id="kscRing" width="1080" height="1080" style="width:120px;height:120px;border-radius:50%;flex:0 0 auto;background:#05060d"></canvas>
        <div style="display:flex;flex-wrap:wrap;gap:6px">${T.rings.map(r => `<button type="button" data-k="ring:${r.id}" style="padding:6px 10px;border-radius:999px;font-size:12px;border:1px solid ${S.ring === r.id ? '#f5b942' : 'rgba(var(--ks-ink-rgb),0.14)'};background:${S.ring === r.id ? 'rgba(245,185,66,0.15)' : 'transparent'};color:var(--ks-text)">${r.name}</button>`).join('')}</div></div>
      ${S.ringMsg ? `<div style="font-size:12px;color:var(--ks-gold-text)">${esc(S.ringMsg)}</div>` : ''}
      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">
        <label style="height:40px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.14);display:flex;align-items:center;justify-content:center;font-size:12px;cursor:pointer">📷 Otra foto<input id="kscRingFile" type="file" accept="image/*" hidden></label>
        <button type="button" data-k="ringDownload" style="height:40px;border-radius:10px;border:0;background:#f5b942;color:#040712;font-weight:700;font-size:12px">Descargar</button>
        <button type="button" data-k="ringAsk" style="height:40px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:transparent;color:var(--ks-text);font-size:12px">Que me la pongan</button></div></section>`;
  }
  async function drawRing() {
    const T = window.KSTemplates, cv = $id('kscRing'), c = data();
    if (!T || !cv || !c) return;
    if (!S.ringImg && !S.ringTried) {
      S.ringTried = true;
      const pic = c.profilePicUrl || c.instagramSnapshot?.profilePicUrl || '';
      try { S.ringImg = pic ? await T.loadImage(pic) : null; } catch { S.ringImg = null; }
      if (!S.ringImg) { S.ringMsg = 'Elegí tu foto con «Otra foto» para verla con el aro.'; render(); return; }
    }
    await T.ring(S.ringImg, S.ring, null, { canvas: cv });
  }
  function ringDownload() {
    const cv = $id('kscRing');
    if (!S.ringImg) { S.ringMsg = 'Primero elegí tu foto con «Otra foto».'; render(); return; }
    try {
      const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = 'foto-de-perfil.png'; a.click();
      S.ringMsg = 'Listo. En Instagram: Editar perfil → Cambiar foto → elegí la que bajaste.'; render();
    } catch { S.ringMsg = 'Tu foto actual no se puede descargar desde acá: tocá «Otra foto» y elegila de tu celular.'; render(); }
  }
  async function sendRequest(topic, description) {
    const tk = (() => { try { return typeof getToken === 'function' ? getToken() : localStorage.getItem('karen_client_token'); } catch { return ''; } })();
    const res = await fetch('/api/agency/client/content-requests', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` }, body: JSON.stringify({ topic, format: 'cambio', description }) }).then(r => r.json()).catch(() => ({}));
    if (!res.success) throw new Error(res.error || 'No se pudo enviar. Probá de nuevo.');
  }
  // ── Avatar Real (videos gancho de 3s con Gemini) ──
  function avatarCard(c) {
    const cfg = c?.avatarConfig || {};
    const photo = cfg.photoUrl || c?.profilePicUrl || c?.instagramSnapshot?.profilePicUrl || '';
    const avatarCount = (c?.uploads || []).filter(u => u.category === 'avatar' || u.groupId === 'folder_avatar' || u.isAvatarHook).length;
    return `<section id="kscAvatarCard" class="ksc-card" style="padding:14px;border-radius:16px;background:linear-gradient(135deg,rgba(245,185,66,0.12),rgba(var(--ks-ground-rgb),0.65));border:1px solid rgba(245,185,66,0.35);display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;align-items:center;gap:10px">
        ${photo ? `<img src="${esc(photo)}" alt="Avatar" style="width:48px;height:48px;border-radius:50%;object-fit:cover;border:2px solid #f5b942;flex:0 0 auto">` : `<div style="width:48px;height:48px;border-radius:50%;background:var(--ks-raised);border:2px dashed rgba(245,185,66,0.5);display:flex;align-items:center;justify-content:center;font-size:20px;flex:0 0 auto">🧑</div>`}
        <div style="min-width:0;flex:1">
          <strong style="font-size:15px">🎬 Tu Avatar Real (videos de 3s)</strong>
          <div style="color:var(--ks-text-soft);font-size:12px">Subí una foto tuya de frente y creamos clips de 3s con ganchos virales y fondo de estudio difuminado para tus Reels.</div>
        </div>
      </div>
      ${avatarCount ? `<div style="font-size:12px;color:var(--ks-green-text)">✅ Tenés ${avatarCount} video(s) Avatar listos en tu carpeta Avatar.</div>` : ''}
      ${S.avatarMsg ? `<div style="font-size:12px;color:var(--ks-gold-text)">${esc(S.avatarMsg)}</div>` : ''}
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
        <label style="height:40px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.16);background:var(--ks-card);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;cursor:pointer">📷 ${photo ? 'Cambiar foto' : 'Subir foto de frente'}<input id="kscAvatarFile" type="file" accept="image/*" hidden></label>
        <button type="button" data-k="avatarAsk" style="height:40px;border-radius:10px;border:0;background:linear-gradient(135deg,#e11d89,#f5b942);color:#fff;font-weight:700;font-size:12px">✨ Pedir mis Avatares</button>
      </div>
    </section>`;
  }
  async function saveAvatarPhoto(file) {
    const tk = (() => { try { return typeof getToken === 'function' ? getToken() : localStorage.getItem('karen_client_token'); } catch { return ''; } })();
    S.avatarMsg = '⏳ Subiendo tu foto para el Avatar...';
    render();
    try {
      let photoUrl = '';
      if (window.KSDirectUpload) {
        const up = await window.KSDirectUpload.upload(file, { folder: 'karen-studio/avatars' });
        photoUrl = up.url;
      }
      const body = photoUrl ? { photoUrl, enabled: true } : {
        enabled: true,
        photoDataUrl: await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); })
      };
      const r = await fetch('/api/agency/client/avatar-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` },
        body: JSON.stringify(body)
      }).then(x => x.json());
      if (!r.success) throw new Error(r.error || 'No se pudo guardar la foto.');
      if (data()) data().avatarConfig = r.avatarConfig;
      S.avatarMsg = '✅ Foto guardada. Tocá «Pedir mis Avatares» para que generemos tus clips de 3s.';
    } catch (e) {
      S.avatarMsg = `⚠️ ${e.message}`;
    }
    render();
  }
  async function askAvatar() {
    const c = data();
    const photo = c?.avatarConfig?.photoUrl || c?.profilePicUrl || '';
    if (!photo) {
      S.avatarMsg = 'Primero subí una foto tuya de frente con «Subir foto de frente».';
      render();
      return;
    }
    try {
      await sendRequest('Pedido: videos Avatar Real (3s)', `El cliente quiere generar sus videos cortos de 3s con Avatar Real usando su foto configurada (${photo}).`);
      S.avatarMsg = '🚀 ¡Pedido enviado! Vamos a generar tus videos Avatar de 3s.';
    } catch (e) {
      S.avatarMsg = e.message;
    }
    render();
  }

  // ── Logo y branding personalizado ──
  const BRANDING_RANGE = 'USD 200 – 600';
  function brandingCard() {
    return `<section style="padding:14px;border-radius:16px;background:linear-gradient(135deg,rgba(139,61,255,0.18),rgba(var(--ks-ground-rgb),0.6));border:1px solid rgba(139,61,255,0.4);display:flex;flex-direction:column;gap:8px">
      <strong style="font-size:15px">🎨 Logo y branding personalizado</strong>
      <div style="color:var(--ks-text-soft);font-size:13px">Logo, colores, tipografías y plantillas con tu marca para todas tus publicaciones.</div>
      <div style="font-size:12px;color:var(--ks-text-muted)">Valor de mercado de referencia: <strong style="color:var(--ks-gold-text)">${BRANDING_RANGE}</strong> (diseñadores freelance, según lo que incluya)</div>
      <button type="button" data-k="branding" style="height:44px;border-radius:10px;border:0;background:linear-gradient(135deg,#8b3dff,#c084fc);color:#fff;font-weight:700">Pedir mi presupuesto</button></section>`;
  }
  async function askBranding() {
    if (!confirm('¿Querés que te pasemos un presupuesto de logo y branding personalizado? Te escribimos sin compromiso.')) return;
    try { await sendRequest('Pedido: logo y branding personalizado', `El cliente pidió presupuesto de logo y branding (valor de mercado de referencia ${BRANDING_RANGE}).`); alert('¡Listo! Te escribimos con el presupuesto.'); }
    catch (e) { alert(e.message); }
  }
  async function askRing() {
    try { await sendRequest('Pedido: foto de perfil con aro', `El cliente quiere su foto de perfil con el aro «${(window.KSTemplates?.rings.find(r => r.id === S.ring) || {}).name || S.ring}».`); S.ringMsg = '¡Pedido enviado! La cambiamos por vos.'; render(); }
    catch (e) { S.ringMsg = e.message; render(); }
  }

  function clientAuthToken() {
    return sessionStorage.getItem('karen_admin_preview_client_token') || localStorage.getItem('karen_client_token') || '';
  }

  function clientDossierForm(c) {
    const d = c?.nicheDossier || {};
    const val = (arr) => Array.isArray(arr) ? arr.join('\n') : String(arr || '');
    const inp = (id, label, ph, v) => `<label style="display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--ks-text-soft)"><strong>${label}</strong><textarea id="${id}" rows="2" placeholder="${ph}" style="width:100%;padding:10px;border-radius:10px;border:1px solid rgba(var(--ks-ink-rgb),0.14);background:var(--ks-deep);color:var(--ks-text);font-size:13px;resize:vertical">${esc(v)}</textarea></label>`;
    return `<div style="margin-top:14px;padding:16px;border-radius:14px;border:1px solid rgba(245,185,66,0.28);background:linear-gradient(160deg,rgba(var(--ks-ground-rgb),0.9),rgba(var(--ks-ground-rgb),0.95));display:flex;flex-direction:column;gap:10px">
      <div>
        <strong style="font-size:15px;color:var(--ks-gold-text)">🧠 Contanos sobre tu negocio</strong>
        <p style="margin:4px 0 0;color:var(--ks-text-muted);font-size:12px">Con 3 o 4 respuestas reales tuyas (lo que te preguntan por WhatsApp o lo que nunca querés decir) armamos videos que suenan 100 % a vos.</p>
      </div>
      ${inp('kscDosFreq', '1. ¿Qué te preguntan todos los días por WhatsApp o Instagram?', 'Ej: ¿Cuánto sale?, ¿hacen envíos?, ¿sirve para piel sensible?', val(d.frequentQuestions))}
      ${inp('kscDosPain', '2. ¿Qué problemas o frustraciones reales traen tus clientes?', 'Ej: Compran cosas que no les sirven, pierden tiempo...', val(d.painPoints))}
      ${inp('kscDosMistakes', '3. ¿Qué errores comunes o mitos ves en tu rubro?', 'Ej: Creen que más caro es mejor, usan productos sin asesoramiento...', val(d.commonMistakes))}
      ${inp('kscDosDebate', '4. ¿Qué temas generan charla o debate con tu público?', 'Ej: ¿Preferís turno rápido o atención detallada?', val(d.debateTopics))}
      ${inp('kscDosNever', '5. ¿Qué cosas NUNCA querés que digamos o prometamos?', 'Ej: No prometer resultados mágicos, no hablar de precios fijos...', val(d.voiceAndLimits?.neverSay))}
      ${inp('kscDosOffers', '6. ¿Qué servicios o productos querés destacar ahora?', 'Ej: Tratamiento facial de invierno, pack mensual...', val(d.priorityOffers))}
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <button type="button" data-k="saveDossier" style="height:42px;padding:0 18px;border-radius:10px;border:0;background:linear-gradient(135deg,#e11d89,#f5b942);color:#fff;font-weight:700;cursor:pointer">Guardar datos para mi contenido</button>
        <span id="kscDosStatus" style="font-size:12px;color:var(--ks-text-muted)">${d.clientCompletedAt ? '✅ Última actualización: ' + new Date(d.clientCompletedAt).toLocaleDateString('es-AR') : ''}</span>
      </div>
    </div>`;
  }

  function strategySummaryCard(c) {
    const d = c?.nicheDossier || {};
    const series = Array.isArray(d.recurringSeries) ? d.recurringSeries : [];
    const needsSetup = !d.clientCompletedAt;
    if (!needsSetup && !series.length) return '';
    const setupBanner = needsSetup ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 16px;border-radius:14px;background:rgba(245,185,66,0.12);border:1px solid rgba(245,185,66,0.3);margin-bottom:${series.length ? '12px' : '0'}">
        <div><strong style="color:var(--ks-gold-text)">🧠 Mejorá tus próximos videos</strong><div style="font-size:13px;color:var(--ks-text-soft)">Contanos qué te preguntan tus clientes todos los días para hacer guiones a medida.</div></div>
        <button type="button" data-k="openFicha" style="height:38px;padding:0 14px;border-radius:10px;border:0;background:#f5b942;color:#040712;font-weight:700;cursor:pointer">Completar ficha</button>
      </div>` : '';
    if (!series.length) return setupBanner;
    return card(`${setupBanner}<div><strong style="font-size:15px">🎬 Series activas de tu marca</strong><div style="margin-top:8px;display:flex;flex-direction:column;gap:6px">${series.slice(0, 3).map(s => `<div style="padding:8px 10px;border-radius:10px;background:var(--ks-navy);font-size:13px"><strong>${esc(s.title)}</strong>${s.premise ? ` — <span style="color:var(--ks-text-muted)">${esc(s.premise)}</span>` : ''}</div>`).join('')}</div></div>`);
  }

  async function saveClientDossier() {
    const status = $id('kscDosStatus');
    const tok = clientAuthToken();
    if (!tok) return;
    if (status) status.textContent = 'Guardando...';
    const body = {
      frequentQuestions: $id('kscDosFreq')?.value || '',
      painPoints: $id('kscDosPain')?.value || '',
      commonMistakes: $id('kscDosMistakes')?.value || '',
      debateTopics: $id('kscDosDebate')?.value || '',
      neverSay: $id('kscDosNever')?.value || '',
      priorityOffers: $id('kscDosOffers')?.value || ''
    };
    try {
      const res = await fetch('/api/agency/client/dossier', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify(body)
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'No se pudo guardar');
      if (data() && json.dossier) data().nicheDossier = json.dossier;
      if (status) status.textContent = '✅ ¡Guardado! Ya lo usamos en tus próximos guiones.';
    } catch (e) {
      if (status) status.textContent = '❌ ' + (e.message || 'Error al guardar');
    }
  }

  function account() {
    const c = data() || {};
    const row = (k, label, sub) => `<button type="button" data-k="${k}" style="display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;padding:14px;border-radius:12px;border:1px solid rgba(var(--ks-ink-rgb),0.08);background:var(--ks-card);color:var(--ks-text);text-align:left"><strong style="font-size:14px">${label}</strong><span style="color:var(--ks-text-muted);font-size:12px">${sub}</span></button>`;
    const needsConnect = $id('igConnectChip') && !$id('igConnectChip').hidden;
    return `<div style="padding:12px 16px 0;display:flex;flex-direction:column;gap:8px">
      ${needsConnect ? row('igconnect', '🔗 Conectar Instagram', 'Un toque y listo: así podemos publicar por vos') : ''}
      ${row('igaccess', '🔒 Mi Instagram', 'Tu acceso va cifrado y solo se usa para gestionar tu cuenta')}
      ${row('branding', '🎨 Logo y branding personalizado', 'Valor de mercado de referencia: ' + BRANDING_RANGE + ' · pedí tu presupuesto')}
      ${row('support', '🛟 Soporte', 'Escribinos si necesitás ayuda')}
      ${$id('logoutBtn') && !$id('logoutBtn').classList.contains('hidden') ? row('logout', $id('logoutBtn').textContent || 'Salir', 'Cerrar la sesión en este celular') : ''}
      ${clientDossierForm(c)}</div>`;
  }

  function header(c) {
    const first = String(c.name || c.contactName || c.businessName || '').trim().split(/\s+/)[0] || 'de nuevo';
    const connected = Boolean(c.metaInstagramConnected || c.composioConnected || c.igConnected || c.chromeProfile?.loggedInAt || ($id('igConnectChip') && $id('igConnectChip').hidden));
    return `<div style="height:3px;background:linear-gradient(90deg,#e11d89,#f5b942)"></div>
      <header style="display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid rgba(var(--ks-ink-rgb),0.08)">
        <img src="/agency-assets/karen-ks-logo.webp" alt="KS" style="height:38px;width:auto;display:block">
        <strong style="font-size:15px">Hola, ${esc(first)}</strong>
        <span data-k="${connected ? 'noop' : 'igconnect'}" style="margin-left:auto;padding:5px 10px;border-radius:999px;font-size:12px;${connected ? 'background:rgba(16,185,129,0.12);color:var(--ks-green-text)' : 'background:rgba(251,113,133,0.14);color:var(--ks-rose-text);cursor:pointer'}">${connected ? 'Instagram ✓' : 'Conectar Instagram'}</span>
      </header>`;
  }

  function nav() {
    const items = [['inicio', 'Inicio'], ['contenido', 'Contenido'], ['numeros', 'Números'], ['cuenta', 'Mi cuenta']];
    return `<nav aria-label="Secciones del portal" style="display:flex;border-top:1px solid rgba(var(--ks-ink-rgb),0.08);background:var(--ks-navy);font-size:11px;text-align:center">
      ${items.map(([k, l]) => `<a href="#" data-k="tab:${k}" style="flex:1;padding:12px 4px;text-decoration:none;${S.tab === k ? 'color:var(--ks-gold-text);font-weight:700' : 'color:var(--ks-text-muted)'}">${l}</a>`).join('')}</nav>`;
  }

  // ── Computadora: mismo formato que la ficha del cliente en el admin (encabezado centrado, ficha y pestañas) ──
  const isDesk = () => window.innerWidth > 900;
  const DTABS = [['todo', 'Todo'], ['contenido', 'Contenido'], ['calendario', 'Calendario'], ['numeros', 'Números'], ['cuenta', 'Mi cuenta']];
  const card = (inner, extra = '') => `<section style="padding:20px;border-radius:18px;background:rgba(var(--ks-ground-rgb),0.55);border:1px solid rgba(var(--ks-ink-rgb),0.1);box-shadow:inset 0 1px 0 rgba(var(--ks-ink-rgb),0.06);${extra}">${inner}</section>`;
  const h2 = t => `<h2 style="margin:0 0 12px;font-family:'Playfair Display',serif;font-size:21px">${t}</h2>`;
  function decisions(c) {
    if (c.requireApproval !== true) return '';
    const list = (c.posts || []).filter(p => p.status === 'pending_approval').sort((a, b) => String(a.scheduledAt || '9999').localeCompare(String(b.scheduledAt || '9999')));
    const rows = list.slice(0, 5).map(p => `<div data-k="approve:${esc(p.id)}" style="display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:12px;background:var(--ks-navy);cursor:pointer">
        <div style="width:48px;height:48px;border-radius:10px;overflow:hidden;position:relative;flex:0 0 auto;background:var(--ks-raised)">${thumb(p)}</div>
        <div style="flex:1;min-width:0"><strong>${esc(typeLabel(p))}${p.title ? ` «${esc(String(p.title).slice(0, 40))}»` : ''}</strong><div style="color:var(--ks-text-muted);font-size:13px">${p.scheduledAt ? new Date(p.scheduledAt).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'Sin fecha'}</div></div>
        <button type="button" data-k="approve:${esc(p.id)}" style="height:40px;padding:0 16px;border-radius:10px;border:0;background:#f5b942;color:#040712;font-weight:700">Ver y aprobar</button></div>`).join('');
    const open = window.__kscDec ?? list.length > 0;
    return card(`<details ${open ? 'open' : ''} ontoggle="window.__kscDec=this.open"><summary style="cursor:pointer;list-style:none;display:flex;align-items:center;gap:10px"><h2 style="margin:0;font-family:'Playfair Display',serif;font-size:21px;flex:1">Necesita tu aprobación${list.length ? ` <span style="font-family:inherit;font-size:14px;padding:2px 10px;border-radius:999px;background:rgba(245,185,66,0.15);color:var(--ks-gold-text)">${list.length}</span>` : ''}</h2><span style="color:var(--ks-text-muted)">▾</span></summary>
      <div style="margin-top:12px">${rows ? `<div style="display:flex;flex-direction:column;gap:8px">${rows}</div>` : '<p style="margin:0;color:var(--ks-text-muted)">Nada pendiente. 🎉</p>'}</div></details>`);
  }
  function agenda(c) {
    const now = Date.now();
    const next = (c.posts || []).filter(p => p.scheduledAt && p.status !== 'published' && new Date(p.scheduledAt).getTime() >= now - 3600e3)
      .sort((a, b) => String(a.scheduledAt).localeCompare(String(b.scheduledAt))).slice(0, 6);
    const rows = next.map(p => `<div style="display:flex;gap:12px;font-size:14px;padding:8px 10px;border-radius:10px;background:var(--ks-navy)"><span style="color:var(--ks-gold-strong);font-weight:700;width:170px;white-space:nowrap">${new Date(p.scheduledAt).toLocaleString('es-AR', { weekday: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</span><span>${esc(typeLabel(p))}</span></div>`).join('');
    return card(h2('Próximas publicaciones') + (rows ? `<div style="display:flex;flex-direction:column;gap:6px">${rows}</div>` : '<p style="margin:0;color:var(--ks-text-muted)">Todavía no hay publicaciones programadas.</p>') + `<a href="#" data-k="tab:calendario" style="display:inline-block;margin-top:12px;color:var(--ks-gold-text);font-weight:700">Ver calendario completo</a>`);
  }
  function deskHeader(c) {
    const first = String(c.name || c.contactName || c.businessName || '').trim().split(/\s+/)[0] || '';
    const connected = Boolean(c.metaInstagramConnected || c.composioConnected || c.igConnected || c.chromeProfile?.loggedInAt || ($id('igConnectChip') && $id('igConnectChip').hidden));
    const pend = (c.posts || []).filter(p => p.status === 'pending_approval').length;
    const pic = c.profilePicUrl || c.instagramSnapshot?.profilePicUrl || '';
    return `<header class="ksc-dhead" style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:16px 24px 12px">
        <div style="display:flex;align-items:center;gap:14px"><img src="/agency-assets/karen-ks-logo.webp" alt="KS" style="height:54px;width:auto"><div><div style="font-size:11px;letter-spacing:0.2em;color:var(--ks-gold-strong);font-weight:700">TU PANEL</div><strong style="font-size:20px;font-family:'Playfair Display',serif">Karen Studio</strong></div></div>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:12px 20px">
          <nav aria-label="Secciones" style="display:flex;gap:4px;flex-wrap:wrap;justify-content:center">${DTABS.map(([k, l]) => `<a href="#" data-k="tab:${k}" style="padding:10px 16px;border-radius:10px;text-decoration:none;${S.tab === k ? 'background:rgba(245,185,66,0.14);color:var(--ks-gold-text);font-weight:700' : 'color:var(--ks-text-soft)'}">${l}${k === 'todo' && pend ? ` <span style="margin-left:4px;padding:2px 8px;border-radius:999px;background:rgba(225,29,137,0.2);color:var(--ks-pink-text);font-size:12px">${pend}</span>` : ''}</a>`).join('')}</nav>
          <span data-k="${connected ? 'noop' : 'igconnect'}" style="padding:8px 12px;border-radius:999px;font-size:13px;${connected ? 'background:rgba(16,185,129,0.12);color:var(--ks-green-text)' : 'background:rgba(251,113,133,0.14);color:var(--ks-rose-text);cursor:pointer'}">${connected ? 'Instagram ✓' : 'Conectar Instagram'}</span>
          <button type="button" data-k="upload" style="height:44px;padding:0 18px;border-radius:12px;border:0;background:linear-gradient(135deg,#e11d89,#f5b942);color:#fff;font-weight:700;box-shadow:0 6px 20px rgba(225,29,137,0.28)">↑ Subir material</button>
        </div></header>
      <div style="max-width:1360px;margin:0 auto;padding:18px 32px 0;display:flex;align-items:center;gap:16px;flex-wrap:wrap">
        <div style="width:64px;height:64px;${ring}">${pic ? `<img src="${esc(pic)}" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover;border:2px solid var(--ks-ground);box-sizing:border-box">` : '<div style="width:100%;height:100%;border-radius:50%;background:var(--ks-raised);border:2px solid var(--ks-ground);box-sizing:border-box"></div>'}</div>
        <div style="flex:1;min-width:0"><h1 style="margin:0;font-family:'Playfair Display',serif;font-size:30px">${first ? `Hola, ${esc(first)}` : 'Hola'}</h1><div style="color:var(--ks-text-muted);font-size:14px">@${esc(String(c.igHandle || '').replace(/^@/, ''))}${c.plan?.name ? ` · Plan ${esc(c.plan.name)}` : ''}</div></div>
      </div>`;
  }
  function deskTop(c) {
    if (S.tab !== 'todo') return '';
    const inner = `${igConnectCard(c)}${decisions(c)}${strategySummaryCard(c)}`;
    if (!inner.trim()) return '';
    return `<div class="ksc-dgrid" style="max-width:1360px;margin:0 auto;padding:12px 32px 0;display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start">
      <div>${inner}</div></div>`;
  }

  function placeDeskExtras(on) {
    const dash = $id('dashSection');
    let ringHost = $id('kscRingHost'), brandHost = $id('kscBrandHost');
    if (!on) { ringHost?.remove(); brandHost?.remove(); return; }
    const phone = dash?.querySelector('.phone-wrap');
    if (phone) {
      if (!ringHost) { ringHost = document.createElement('div'); ringHost.id = 'kscRingHost'; ringHost.style.cssText = 'margin-top:16px;width:min(340px,100%)'; }
      if (ringHost.parentElement !== phone) phone.appendChild(ringHost);
      ringHost.innerHTML = ringCard();
    }
    if (dash) {
      if (!brandHost) { brandHost = document.createElement('div'); brandHost.id = 'kscBrandHost'; brandHost.style.cssText = 'margin-top:20px;display:flex;flex-direction:column;gap:14px'; }
      if (brandHost.parentElement !== dash || dash.lastElementChild !== brandHost) dash.appendChild(brandHost);
      brandHost.innerHTML = avatarCard(data()) + brandingCard();
    }
  }

  function render() {
    const app = $id('kscApp');
    const dash = $id('dashSection');
    const c = data();
    const on = mq.matches && c && dash && !dash.classList.contains('hidden');
    document.body.classList.toggle('ksc-on', Boolean(on));
    if (!app) return;
    if (!on) { app.innerHTML = ''; return; }
    const desk = isDesk();
    document.body.classList.toggle('ksc-desk', desk);
    if (desk && !DTABS.some(t => t[0] === S.tab)) S.tab = S.tab === 'numeros' || S.tab === 'cuenta' || S.tab === 'contenido' ? S.tab : 'todo';
    if (!desk && !['inicio', 'contenido', 'numeros', 'cuenta'].includes(S.tab)) S.tab = S.tab === 'calendario' ? 'contenido' : 'inicio';
    if (dash) { dash.dataset.mobileTab = 'all'; dash.dataset.ksc = desk ? 'd-' + S.tab : S.tab; }
    app.innerHTML = desk
      ? `${deskHeader(c)}<div id="kscBody">${deskTop(c)}${S.tab === 'cuenta' ? `<div style="max-width:1360px;margin:0 auto;padding:18px 32px 0">${account()}</div>` : ''}</div>`
      : `${header(c)}<div id="kscBody">${S.tab === 'inicio' ? home(c) : S.tab === 'cuenta' ? account() : ''}</div><div id="kscNav">${nav()}</div>`;
    placeDeskExtras(desk && S.tab === 'todo');
    if (S.tab === 'inicio' || S.tab === 'todo') drawRing();
  }

  function setTab(k, then) {
    S.tab = k;
    render();
    window.scrollTo({ top: 0 });
    if (then) setTimeout(then, 80);
  }

  const ACTIONS = {
    tab: (v) => setTab(v),
    feed: (v) => { S.feed = v; render(); },
    upload: () => $id('openClientUploadBtn')?.click(),
    calendar: () => isDesk() ? setTab('calendario') : setTab('contenido', () => $id('clientCalendarSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' })),
    approve: (v) => { if (typeof window.openClientPostDetail === 'function') window.openClientPostDetail(v); },
    igconnect: () => $id('igConnectChip')?.click(),
    igaccess: () => $id('igAccessChip')?.click(),
    support: () => { location.href = '/soporte'; },
    logout: () => $id('logoutBtn')?.click(),
    ring: (v) => { S.ring = v; render(); },
    ringDownload: () => ringDownload(),
    ringAsk: () => askRing(),
    avatarAsk: () => askAvatar(),
    branding: () => askBranding(),
    openFicha: () => typeof window.openClientOnboardingModal === 'function' ? window.openClientOnboardingModal({ force: true }) : setTab('cuenta'),
    saveDossier: () => saveClientDossier(),
    noop: () => {}
  };

  function init() {
    if (!$id('dashSection')) return setTimeout(init, 200);
    if (!$id('kscApp')) {
      const app = document.createElement('div');
      app.id = 'kscApp';
      document.body.prepend(app);
      document.addEventListener('click', (e) => {
        if (!e.target.closest('#kscApp, #kscRingHost, #kscBrandHost')) return;
        const el = e.target.closest('[data-k]');
        if (!el) return;
        e.preventDefault();
        const [a, ...rest] = el.dataset.k.split(':');
        ACTIONS[a]?.(rest.join(':'));
      });
      document.addEventListener('change', async (e) => {
        if (e.target.id === 'kscAvatarFile' && e.target.files?.[0]) {
          return saveAvatarPhoto(e.target.files[0]);
        }
        if (e.target.id !== 'kscRingFile' || !e.target.files?.[0]) return;
        try { S.ringImg = await window.KSTemplates.loadImage(e.target.files[0]); S.ringMsg = ''; render(); } catch { S.ringMsg = 'No se pudo abrir esa foto.'; render(); }
      });
    }
    // Los atajos viejos del portal llevan a la pestaña nueva que corresponde
    window.setClientMobileTab = (tab) => { if (mq.matches) setTab(TAB_FOR[tab] || 'inicio'); else { const d = $id('dashSection'); if (d) d.dataset.mobileTab = tab || 'all'; } };
    const orig = typeof renderDashboard === 'function' ? renderDashboard : null;
    if (orig && !orig.__ksc) {
      const w = function () { const r = orig.apply(this, arguments); try { render(); } catch (e) { console.warn('[portal]', e); } return r; };
      w.__ksc = true; window.renderDashboard = w;
    }
    mq.addEventListener?.('change', render);
    let wasDesk = isDesk(); window.addEventListener('resize', () => { if (isDesk() !== wasDesk) { wasDesk = isDesk(); render(); } });
    // Por si algo cambia sin pasar por renderDashboard (entrar, salir, chips de Instagram)
    setInterval(() => { const dash = $id('dashSection'); const on = mq.matches && data() && dash && !dash.classList.contains('hidden'); if (Boolean(on) !== document.body.classList.contains('ksc-on') || (on && !$id('kscBody'))) render(); }, 1000);
    render();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init();
})();
