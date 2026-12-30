// 🎨 Estudio de dibujos animados (pestaña «Dibujos animados» de la ficha del cliente).
// Personaje fijo del cliente (se elige una vez) → series con capítulos → Flow genera los clips (cada uno sigue al anterior)
// → reel + historia + carrusel programados en Instagram, TikTok y YouTube Shorts → resultados para decidir cada cuánto publicar.
// Rutas: /api/agency/admin/dibujos/* y /api/agency/admin/clients/:id/dibujos/* (todo pasa por el puente de la PC).
(function () {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const g = (fn) => { try { return fn(); } catch { return undefined; } };
  const toast = (m) => { const t = g(() => showToast); if (typeof t === 'function') t(m); else console.log(m); };
  const fmt = (n) => Number(n || 0).toLocaleString('es-AR');
  const when = (iso) => iso ? new Date(iso).toLocaleString('es-AR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  const MES = { ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5, jul: 6, ago: 7, sep: 8, sept: 8, oct: 9, nov: 10, dic: 11, jan: 0, apr: 3, aug: 7, dec: 11 };
  const S = { root: null, cid: '', data: null, err: '', loading: false, pending: false, poll: null, busy: new Set(), ideas: null, seriesIdeas: null, filtro: 'todos', editing: null };

  // ── API ─────────────────────────────────────────────────────
  const unwrap = (r, fb) => { if (!r || r.success === false) throw new Error(r?.error || fb); return r; };
  const base = () => `/api/agency/admin/clients/${encodeURIComponent(S.cid)}/dibujos`;
  const call = async (path, method = 'GET', body) => unwrap(await apiAdmin(path, method === 'GET' ? { method } : { method, body: JSON.stringify(body || {}) }, true), 'No se pudo completar la operación');
  const media = (u) => {
    const s = String(u || '');
    if (!s || /^(https?:|data:|blob:)/i.test(s)) return s;
    const b = String(g(() => bridge()) || g(() => localStorage.getItem('karen_bridge_url')) || '').replace(/\/+$/, '');
    return b ? `${b}${s}` : s;
  };

  // ── Estilos ─────────────────────────────────────────────────
  const css = `
  .ksdb{--a1:#7c3aed;--a2:#ec4899;--a3:#f59e0b;display:flex;flex-direction:column;gap:16px;color:var(--ks-text)}
  .ksdb *{box-sizing:border-box}
  .ksdb .hero{position:relative;overflow:hidden;border-radius:22px;padding:22px 24px;color:#fff;background:radial-gradient(120% 140% at 0% 0%,#3b0764 0%,#7c3aed 38%,#db2777 72%,#f59e0b 100%);box-shadow:0 18px 40px -18px rgba(124,58,237,.65)}
  .ksdb .hero:after{content:"";position:absolute;inset:auto -40px -60px auto;width:260px;height:260px;border-radius:50%;background:rgba(255,255,255,.10);filter:blur(2px)}
  .ksdb .hero h2{margin:0;font-size:24px;letter-spacing:-.02em}
  .ksdb .hero p{margin:4px 0 0;opacity:.88;font-size:13.5px}
  .ksdb .row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
  .ksdb .between{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center}
  .ksdb .pill{height:34px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.14);color:#fff;font-weight:700;font-size:12.5px;cursor:pointer;backdrop-filter:blur(6px)}
  .ksdb .pill.on{background:#fff;color:#5b21b6;border-color:#fff}
  .ksdb .seg{display:inline-flex;padding:3px;border-radius:999px;background:rgba(0,0,0,.22)}
  .ksdb .seg button{border:0;background:transparent;color:#fff;font-weight:700;font-size:12.5px;padding:7px 14px;border-radius:999px;cursor:pointer}
  .ksdb .seg button.on{background:#fff;color:#5b21b6}
  .ksdb .hero select{background:rgba(255,255,255,.16);color:#fff;border:1px solid rgba(255,255,255,.35);border-radius:999px;padding:6px 10px;font-weight:700;font-size:12px}
  .ksdb .hero select option{color:#111}
  .ksdb .avatar{width:64px;height:64px;border-radius:50%;object-fit:cover;border:3px solid rgba(255,255,255,.85);background:rgba(255,255,255,.2);flex:none}
  .ksdb .card{background:var(--ks-card);border:1px solid rgba(var(--ks-ink-rgb),.10);border-radius:18px;padding:18px}
  .ksdb .card h3{margin:0;font-size:16px}
  .ksdb .muted{color:var(--ks-text-muted);font-size:12.5px;line-height:1.5}
  .ksdb .btn{height:36px;padding:0 14px;border-radius:11px;border:1px solid rgba(var(--ks-ink-rgb),.16);background:var(--ks-card);color:var(--ks-text);font-weight:700;font-size:12.5px;cursor:pointer;white-space:nowrap}
  .ksdb .btn.go{border:0;color:#fff;background:linear-gradient(90deg,var(--a1),var(--a2))}
  .ksdb .btn.hot{border:0;color:#fff;background:linear-gradient(90deg,var(--a2),var(--a3))}
  .ksdb .btn:disabled{opacity:.5;cursor:wait}
  .ksdb .field{width:100%;background:rgba(var(--ks-ink-rgb),.04);color:var(--ks-text);border:1px solid rgba(var(--ks-ink-rgb),.14);border-radius:11px;padding:9px 11px;font:inherit;font-size:13px}
  .ksdb textarea.field{resize:vertical;min-height:56px}
  .ksdb .meter{height:12px;border-radius:999px;background:rgba(var(--ks-ink-rgb),.08);overflow:hidden}
  .ksdb .meter>div{height:100%;border-radius:999px;background:linear-gradient(90deg,#22c55e,#eab308,#ef4444);background-size:300% 100%}
  .ksdb .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
  .ksdb .stat{border-radius:14px;padding:12px;background:rgba(var(--ks-ink-rgb),.035)}
  .ksdb .stat b{display:block;font-size:22px;letter-spacing:-.02em}
  .ksdb .stat span{font-size:11.5px;color:var(--ks-text-muted)}
  .ksdb .cast{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
  .ksdb .presets-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}
  .ksdb .who{border-radius:16px;border:1px solid rgba(var(--ks-ink-rgb),.12);overflow:hidden;display:flex;flex-direction:column;background:rgba(var(--ks-ink-rgb),.02);position:relative}
  .ksdb .who.rec{border:2px solid var(--a1);box-shadow:0 10px 26px -14px rgba(124,58,237,.55)}
  .ksdb .who .pic{aspect-ratio:3/4;background:linear-gradient(180deg,#f5f3ff,#fdf2f8);display:grid;place-items:center;font-size:44px;overflow:hidden;padding:4px}
  .ksdb .who .pic img{width:100%;height:100%;object-fit:contain;display:block}
  .ksdb .who .rec-badge{position:absolute;top:8px;left:8px;z-index:2;font-size:11px;font-weight:800;padding:4px 9px;border-radius:999px;background:linear-gradient(90deg,var(--a1),var(--a2));color:#fff;box-shadow:0 4px 12px rgba(0,0,0,.2)}
  .ksdb .who .body{padding:12px;display:flex;flex-direction:column;gap:6px;flex:1}
  .ksdb .shelf{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(200px,230px);gap:12px;overflow-x:auto;padding-bottom:6px}
  .ksdb .poster{position:relative;border-radius:16px;overflow:hidden;aspect-ratio:3/4;background:linear-gradient(160deg,#4c1d95,#be185d);color:#fff;display:flex;flex-direction:column;justify-content:flex-end;padding:12px;border:2px solid transparent}
  .ksdb .poster.on{border-color:var(--a3)}
  .ksdb .poster img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.75}
  .ksdb .poster>*:not(img){position:relative}
  .ksdb .poster:before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 35%,rgba(0,0,0,.8));z-index:0}
  .ksdb .poster b{font-size:15px;line-height:1.2}
  .ksdb .chips{display:flex;gap:6px;flex-wrap:wrap}
  .ksdb .chip{font-size:11.5px;font-weight:700;padding:4px 9px;border-radius:999px;background:rgba(var(--ks-ink-rgb),.06);white-space:nowrap}
  .ksdb .chip.ok{background:rgba(34,197,94,.16);color:#15803d}
  .ksdb .chip.wait{background:rgba(59,130,246,.14);color:#1d4ed8}
  .ksdb .chip.bad{background:rgba(239,68,68,.14);color:#b91c1c}
  .ksdb .chip.idea{cursor:pointer;background:rgba(124,58,237,.10);color:#6d28d9;font-weight:600;white-space:normal;text-align:left}
  .ksdb .eps{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}
  .ksdb .ep{border-radius:18px;border:1px solid rgba(var(--ks-ink-rgb),.10);background:var(--ks-card);overflow:hidden;display:flex;flex-direction:column}
  .ksdb .ep .media{position:relative;aspect-ratio:4/5;max-height:400px;background:#111;display:grid;place-items:center;color:#fff}
  .ksdb .ep .media video,.ksdb .ep .media img{width:100%;height:100%;object-fit:cover}
  .ksdb .ep .badge{position:absolute;top:10px;left:10px;font-size:11.5px;font-weight:800;padding:5px 10px;border-radius:999px;background:rgba(0,0,0,.6);color:#fff}
  .ksdb .ep .done{position:absolute;top:10px;right:10px;width:30px;height:30px;border-radius:50%;background:#22c55e;color:#fff;display:grid;place-items:center;font-weight:900;box-shadow:0 4px 12px rgba(0,0,0,.35)}
  .ksdb .ep .body{padding:14px;display:flex;flex-direction:column;gap:10px}
  .ksdb .steps{display:flex;gap:4px}
  .ksdb .steps i{flex:1;height:6px;border-radius:999px;background:rgba(var(--ks-ink-rgb),.10)}
  .ksdb .steps i.on{background:linear-gradient(90deg,var(--a1),var(--a2))}
  .ksdb .steps i.run{background:linear-gradient(90deg,var(--a2),var(--a3));animation:ksdbPulse 1.2s ease-in-out infinite}
  @keyframes ksdbPulse{50%{opacity:.45}}
  .ksdb .scene{border-left:3px solid var(--a1);padding:4px 0 4px 10px;display:flex;flex-direction:column;gap:4px}
  .ksdb .tabs{display:flex;gap:6px;flex-wrap:wrap}
  .ksdb .tabs button{border:1px solid rgba(var(--ks-ink-rgb),.14);background:transparent;color:var(--ks-text);border-radius:999px;padding:6px 12px;font-weight:700;font-size:12px;cursor:pointer}
  .ksdb .tabs button.on{background:var(--ks-text);color:var(--ks-card)}
  #ksdbPlayer{border:0;padding:0;background:#000;border-radius:18px;max-width:min(96vw,980px);width:96vw;color:#fff}
  #ksdbPlayer::backdrop{background:rgba(10,0,25,.82)}
  #ksdbPlayer .wrap{display:grid;grid-template-columns:minmax(0,420px) 1fr;gap:0}
  #ksdbPlayer video{width:100%;max-height:86vh;background:#000;display:block}
  #ksdbPlayer ol{margin:0;padding:16px 16px 16px 34px;max-height:86vh;overflow:auto;font-size:13px;line-height:1.6}
  #ksdbPlayer li.on{color:#f9a8d4;font-weight:800}
  @media (max-width:720px){#ksdbPlayer .wrap{grid-template-columns:1fr}}`;
  function addCss() {
    if (document.getElementById('ksdbCss')) return;
    const st = document.createElement('style'); st.id = 'ksdbCss'; st.textContent = css; document.head.appendChild(st);
  }

  // ── Helpers de vista ────────────────────────────────────────
  const busy = (k) => S.busy.has(k);
  const dis = (k) => (busy(k) ? 'disabled' : '');
  /** Días hasta que Flow renueva los puntos: lee «15 ene» del saldo; si no se entiende, el próximo día 15. */
  function daysToReset(reset) {
    const now = new Date();
    const m = String(reset || '').match(/(\d{1,2})\s+(?:de\s+)?([a-záé]{3,4})/i);
    const mo = m ? (MES[m[2].toLowerCase()] ?? MES[m[2].toLowerCase().slice(0, 3)]) : undefined;
    let t = mo != null ? new Date(now.getFullYear(), mo, Number(m[1])) : new Date(now.getFullYear(), now.getMonth() + (now.getDate() >= 15 ? 1 : 0), 15);
    if (t < now) t = new Date(t.getFullYear() + 1, t.getMonth(), t.getDate());
    return Math.ceil((t - now) / 86_400_000);
  }
  const PIEZA = { reel: '🎬 Reel', historia: '📲 Historia', feed: '🖼️ Carrusel', youtube: '▶️ Shorts' };
  function pieceChip(k, p) {
    if (!p) return '';
    const label = PIEZA[k] || k;
    if (p.estado === 'publicado') return `<span class="chip ok" title="${esc(when(p.publicadoEn))}">✓ ${label}</span>`;
    if (p.estado === 'error') return `<span class="chip bad" title="${esc(p.error || '')}">⚠️ ${label}</span>`;
    if (p.estado === 'pendiente') return `<span class="chip wait" title="${esc(p.aviso || 'Se sube solo a la hora programada')}">${p.aviso ? '⚠️' : '🕒'} ${label} · ${esc(when(p.programado))}</span>`;
    if (p.estado === 'publicando') return `<span class="chip wait">⏫ ${label}: publicando…</span>`;
    if (p.estado === 'sin-post') return `<span class="chip">${label}: sin programar</span>`;
    return `<span class="chip wait">🕒 ${label} · ${esc(when(p.programado))}</span>`;
  }
  function stepsOf(h) {
    const n = h.story?.escenas?.length || 3;
    const clips = h.urls?.clips?.length || 0;
    const marks = [true]; // guion
    for (let i = 0; i < n; i++) marks.push(i < clips ? true : h.estado === 'generando' && i === clips ? 'run' : false);
    marks.push(Boolean(h.urls?.reel));
    marks.push(h.estadoPub === 'publicado' ? true : h.estadoPub === 'programado' ? 'run' : false);
    return `<div class="steps" title="Guion → ${n} escenas → unido → publicado">${marks.map(m => `<i class="${m === 'run' ? 'run' : m ? 'on' : ''}"></i>`).join('')}</div>`;
  }
  const ESTADO = { borrador: '📝 Guion', 'en-cola': '⏳ En cola', generando: '🎬 Generando', listo: '✅ Listo', error: '⚠️ Error' };

  // ── Secciones ───────────────────────────────────────────────
  function hero(d) {
    const pj = d.personaje?.elegido;
    const r = d.redes || {};
    return `<header class="hero">
      <div class="between">
        <div class="row" style="gap:14px">
          ${pj?.img ? `<img class="avatar" src="${esc(media(pj.img))}" alt="${esc(pj.nombre)}">` : '<div class="avatar" style="display:grid;place-items:center;font-size:30px">🎨</div>'}
          <div><h2>Estudio de dibujos animados</h2><p>${pj ? `Protagonista: <b>${esc(pj.nombre)}</b> · ${esc(d.nicho || '')}` : 'Series animadas con un personaje propio para atraer seguidores'}</p></div>
        </div>
        <button type="button" class="pill ${d.enabled ? 'on' : ''}" data-a="toggle">${d.enabled ? '● Activado' : '○ Desactivado'}</button>
      </div>
      ${d.enabled ? `<div class="row" style="margin-top:16px;gap:12px">
        <div class="seg" role="group" aria-label="Modo"><button type="button" data-a="modo" data-v="manual" class="${d.modo !== 'auto' ? 'on' : ''}">✋ Manual</button><button type="button" data-a="modo" data-v="auto" class="${d.modo === 'auto' ? 'on' : ''}">⚡ Automático</button></div>
        ${d.modo === 'auto' ? `<select data-set="porSemana" aria-label="Capítulos por semana">${[1, 2, 3, 4, 5, 7].map(n => `<option value="${n}" ${n === d.porSemana ? 'selected' : ''}>${n} por semana</option>`).join('')}</select>` : ''}
        <select data-set="hora" aria-label="Hora de publicación">${[9, 12, 13, 17, 18, 19, 20, 21].map(n => `<option value="${n}" ${n === d.hora ? 'selected' : ''}>Publicar ${n}:00 h</option>`).join('')}</select>
        <select data-set="clips" aria-label="Duración">${[2, 3].map(n => `<option value="${n}" ${n === d.clips ? 'selected' : ''}>${n * 10} s (${n} clips)</option>`).join('')}</select>
        <span class="row" style="gap:6px">${[['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['youtube', 'Shorts']].map(([k, l]) => `<button type="button" class="pill ${r[k] ? 'on' : ''}" data-a="red" data-v="${k}" style="height:30px;font-size:12px">${r[k] ? '✓ ' : ''}${l}</button>`).join('')}</span>
      </div>
      <p style="margin-top:10px">${d.modo === 'auto' ? `⚡ Automático: escribe, genera y programa ${d.porSemana} capítulo(s) por semana solo.` : '✋ Manual: revisás cada guion y tocás Generar y Publicar.'}</p>` : ''}
    </header>`;
  }

  function credits(d) {
    const c = d.creditos || {};
    const pct = Math.max(0, Math.min(100, Number(c.pct) || 0));
    const dias = daysToReset(c.reset);
    const reels = c.restante != null ? Math.floor(c.restante / ((d.clips || 3) * 30)) : null;
    const hint = c.restante != null && dias != null
      ? (reels > 0 ? `Quedan ${dias} días: alcanza para ${reels} capítulo(s) más (${(reels / Math.max(1, dias / 7)).toFixed(1)} por semana para usarlos todos antes de que se renueven).` : 'Sin puntos para otro capítulo hasta que se renueven.')
      : 'Tocá «Actualizar» para leer el saldo real de Flow.';
    return `<section class="card" aria-label="Puntos de Google Flow">
      <div class="between"><h3>⚡ Puntos de Flow ${c.plan ? `<span class="chip">${esc(c.plan)}</span>` : ''}</h3><button type="button" class="btn" data-a="saldo" ${dis('saldo')}>${busy('saldo') ? 'Leyendo…' : 'Actualizar'}</button></div>
      <div class="stats" style="margin:12px 0">
        <div class="stat"><b>${c.restante != null ? fmt(c.restante) : '—'}</b><span>puntos disponibles</span></div>
        <div class="stat"><b>${c.clipsRestantes ?? '—'}</b><span>clips de 10 s</span></div>
        <div class="stat"><b>${reels ?? '—'}</b><span>capítulos de ${(d.clips || 3) * 10} s</span></div>
        <div class="stat"><b>${dias ?? '—'}</b><span>días para renovar${c.reset ? ` (${esc(c.reset)})` : ''}</span></div>
      </div>
      <div class="meter" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><div style="width:${pct}%;background-position:${pct}% 0"></div></div>
      <p class="muted" style="margin:8px 0 0">Usados ${fmt(c.usado)} de ${fmt(c.limite)} · este cliente: ${fmt(c.porCliente?.[S.cid] || 0)} · ${esc(hint)}</p>
    </section>`;
  }

  function character(d) {
    const p = d.personaje;
    if (p?.elegido) return '';
    const presets = Array.isArray(d.presets) ? d.presets : [];
    const preId = p?.preseleccionadoId || d.preseleccionadoId || '';
    const prePreset = presets.find(x => x.id === preId) || presets[0] || null;
    const opts = p?.opciones || [];
    const creating = p?.estado === 'en-cola' || p?.estado === 'creando';
    const sortedPresets = [...presets].sort((a, b) => (a.id === preId ? -1 : b.id === preId ? 1 : 0));
    const presetCards = sortedPresets.map(pr => {
      const isRec = pr.id === preId;
      return `<article class="who ${isRec ? 'rec' : ''}">
        ${isRec ? '<span class="rec-badge">⭐ Pre-elegido para esta cuenta</span>' : ''}
        <div class="pic"><img src="${esc(media(pr.img))}" alt="${esc(pr.nombre)}"></div>
        <div class="body">
          <b>${esc(pr.nombre)}</b>
          <span class="muted" style="font-size:11.5px;font-weight:700;color:var(--a1)">${esc(pr.rubro || '')}</span>
          <span class="muted" style="font-size:11.5px">${esc(pr.personalidad || pr.descripcion || '')}</span>
          <button type="button" class="btn ${isRec ? 'hot' : 'go'}" data-a="elegirPreset" data-pid="${esc(pr.id)}" data-pname="${esc(pr.nombre)}" ${dis('elegir')}>${isRec ? `⭐ Confirmar a ${esc(pr.nombre)}` : `Elegir a ${esc(pr.nombre)}`}</button>
        </div>
      </article>`;
    }).join('');
    const cards = opts.map((o, i) => `<article class="who ${o.preseleccionado ? 'rec' : ''}">
      ${o.preseleccionado ? '<span class="rec-badge">⭐ Pre-elegido</span>' : ''}
      <div class="pic">${o.img ? `<img src="${esc(media(o.img))}" alt="${esc(o.nombre)}">` : creating ? '<span class="muted">🎨 Dibujando…</span>' : '🧑'}</div>
      <div class="body">
        ${p.estado === 'propuestas' && !o.img ? `<input class="field" data-pj="${i}" data-k="nombre" value="${esc(o.nombre)}" aria-label="Nombre"><textarea class="field" data-pj="${i}" data-k="descripcion" rows="4" aria-label="Cómo se ve">${esc(o.descripcion)}</textarea>`
          : `<b>${esc(o.nombre)}</b><span class="muted">${esc(o.descripcion)}</span>`}
        ${o.personalidad ? `<span class="muted">💬 ${esc(o.personalidad)}</span>` : ''}
        ${o.img && ['eligiendo', 'propuestas'].includes(p.estado) ? `<button type="button" class="btn hot" data-a="elegir" data-i="${i}" ${dis('elegir')}>⭐ Elegir a ${esc(o.nombre)}</button>` : ''}
      </div></article>`).join('');
    return `<section class="card" aria-label="Personaje del cliente">
      <div class="between"><div><h3>🧑‍🎨 Paso 1 · Elegí el personaje de ${esc(d.nicho || 'tu marca')}</h3><p class="muted" style="margin:4px 0 0">${prePreset ? `Te dejamos pre-elegido a <b>${esc(prePreset.nombre)}</b> para esta cuenta. Podés confirmarlo o elegir cualquiera de los ${presets.length} avatares de cuerpo entero.` : 'Una persona en dibujo animado de cuerpo entero que protagoniza todas las series. Se elige <b>una sola vez</b> y no hay que volver a crearla.'}</p></div>
      ${!creating ? `<div class="row"><input class="field" id="ksdbPjNotas" placeholder="Opcional: cómo te lo imaginás (edad, estilo…)" style="width:260px"><button type="button" class="btn" data-a="pjSugerir" ${dis('pjSugerir')}>${busy('pjSugerir') ? 'Pensando…' : '🔄 Otras propuestas con Flow'}</button></div>` : ''}</div>
      ${d.propuesta?.serie?.titulo ? `<p class="muted" style="margin:8px 0 0">🎬 Propuesta del showrunner: <b>${esc(d.propuesta.personaje?.nombre || '')}</b> en la serie <b>«${esc(d.propuesta.serie.titulo)}»</b> — ${esc(String(d.propuesta.serie.premisa || '').slice(0, 160))}. Si confirmás a ${esc(d.propuesta.personaje?.nombre || 'ese personaje')}, arranca con esta serie; si elegís otro, se arma otra.</p>` : ''}
      ${p?.error ? `<p class="muted" style="color:#b91c1c">⚠️ ${esc(p.error)}</p>` : ''}
      ${presets.length ? `<div class="presets-grid" style="margin-top:14px">${presetCards}</div>` : ''}
      ${!presets.length && opts.length ? `<div class="cast" style="margin-top:14px">${cards}</div>` : ''}
      ${!presets.length && (p?.estado === 'propuestas' || p?.estado === 'error') ? `<div class="row" style="margin-top:12px"><button type="button" class="btn go" data-a="pjCrear" ${dis('pjCrear')}>🎨 Dibujarlos en Flow</button><span class="muted">Flow crea una imagen de cada uno (sin gastar puntos de video) y después elegís.</span></div>` : ''}
      ${creating ? '<p class="muted" style="margin-top:10px">🎨 Flow está dibujando las opciones… tarda 1-2 minutos.</p>' : ''}
    </section>`;
  }

  function series(d) {
    const pj = d.personaje?.elegido;
    if (!pj) return '';
    const hs = d.historias || [];
    const posters = (d.series || []).map(s => {
      const eps = hs.filter(h => h.serieId === s.id).sort((a, b) => a.capitulo - b.capitulo);
      const cover = eps.find(h => h.urls?.feed?.[0])?.urls.feed[0] || pj.img;
      const pub = eps.filter(h => h.estadoPub === 'publicado').length;
      return `<article class="poster ${s.activa ? 'on' : ''}">
        ${cover ? `<img src="${esc(media(cover))}" alt="">` : ''}
        <span class="chip" style="align-self:flex-start;background:rgba(255,255,255,.2);color:#fff">${eps.length} cap. · ${pub} publicados</span>
        <b style="margin-top:6px">${esc(s.titulo)}</b>
        <span style="font-size:11.5px;opacity:.85;line-height:1.35;margin-top:3px">${esc(s.premisa.slice(0, 110))}</span>
        <div class="row" style="margin-top:8px;gap:6px">
          ${eps.some(h => h.urls?.reel) ? `<button type="button" class="btn" style="height:30px" data-a="play" data-sid="${esc(s.id)}">▶ Ver de corrido</button>` : ''}
          ${s.activa ? '' : `<button type="button" class="btn" style="height:30px" data-a="activar" data-sid="${esc(s.id)}">Usar</button>`}
        </div></article>`;
    }).join('');
    const ideas = S.seriesIdeas ? `<div class="chips" style="margin-top:10px">${S.seriesIdeas.map((x, i) => `<button type="button" class="chip idea" data-a="serieCrear" data-i="${i}"><b>${esc(x.titulo)}</b><br>${esc(x.premisa)}</button>`).join('')}</div>` : '';
    return `<section class="card" aria-label="Series">
      <div class="between"><div><h3>📺 Series de ${esc(pj.nombre)}</h3><p class="muted" style="margin:4px 0 0">Cada capítulo recuerda lo anterior y deja ganas del próximo: así la gente se engancha y te sigue.</p></div>
      <button type="button" class="btn ${(d.series || []).length ? '' : 'go'}" data-a="serieSugerir" ${dis('serieSugerir')}>${busy('serieSugerir') ? 'Pensando…' : '💡 Nueva serie'}</button></div>
      ${posters ? `<div class="shelf" style="margin-top:14px">${posters}</div>` : '<p class="muted">Todavía no hay series. Tocá «Nueva serie» y elegí una idea.</p>'}
      ${ideas}
    </section>`;
  }

  function composer(d) {
    if (!d.personaje?.elegido) return '';
    const activa = (d.series || []).find(s => s.activa);
    const cap = activa ? (d.historias || []).filter(h => h.serieId === activa.id).length + 1 : 0;
    const ideas = S.ideas ? `<div class="chips">${S.ideas.map((x, i) => `<button type="button" class="chip idea" data-a="usarIdea" data-i="${i}"><b>${esc(x.titulo)}</b> — ${esc(x.premisa)}</button>`).join('')}</div>` : '';
    return `<section class="card" aria-label="Nuevo capítulo">
      <h3>✍️ ${activa ? `Capítulo ${cap} de «${esc(activa.titulo)}»` : 'Nuevo capítulo suelto'}</h3>
      <div style="display:flex;flex-direction:column;gap:10px;margin-top:10px">
        <textarea id="ksdbIdea" class="field" rows="2" placeholder="Opcional: de qué trata (un problema del día a día). Si lo dejás vacío, lo inventa el guionista."></textarea>
        ${ideas}
        <div class="row"><button type="button" class="btn" data-a="ideas" ${dis('ideas')}>${busy('ideas') ? 'Pensando…' : '💡 Sugerir 5 ideas'}</button>
        <button type="button" class="btn go" data-a="escribir" ${dis('escribir')}>${busy('escribir') ? 'Escribiendo…' : '✍️ Escribir guion (gratis)'}</button>
        <span class="muted">Generarlo en Flow cuesta ~${(d.clips || 3) * 30} puntos.</span></div>
      </div></section>`;
  }

  /** De qué trata y qué dijo la revisión del guion (solo mientras se puede corregir). */
  function review(h) {
    const trata = h.story?.logline ? `<p style="margin:0;font-size:13px">${esc(h.story.logline)}</p>` : '';
    if (!['borrador', 'error'].includes(h.estado) || !h.calidad) return trata;
    const nota = h.calidad.nota != null ? ` · ${esc(h.calidad.nota)}/10` : '';
    const chip = h.calidad.aprobado === false ? `<span class="chip" style="color:#b91c1c">⚠️ Conviene corregirlo${nota}</span>`
      : h.calidad.nota != null ? `<span class="chip ok">✓ Se entiende${nota}</span>` : '<span class="chip">Sin prueba de lectura (la IA no respondió)</span>';
    return `${trata}<div class="chips">${chip}</div>${h.calidad.entendi ? `<p class="muted" style="margin:0">👀 Quien lo ve por primera vez entiende: ${esc(h.calidad.entendi)}</p>` : ''}
      ${(h.revision || []).length ? `<ul class="muted" style="margin:0;padding-left:18px">${h.revision.slice(0, 5).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`;
  }

  function episode(d, h) {
    const st = h.story || {};
    const serie = (d.series || []).find(s => s.id === h.serieId);
    const edit = S.editing === h.id && ['borrador', 'error'].includes(h.estado);
    const active = h.estado === 'en-cola' || h.estado === 'generando';
    const pub = h.publicacion || {};
    const m = pub.reel?.metricas;
    const thumb = h.urls?.reel
      ? `<video controls preload="metadata" src="${esc(media(h.urls.reel))}" poster="${esc(media(h.urls.feed?.[0] || ''))}"></video>`
      : h.urls?.clips?.length ? `<video controls preload="metadata" src="${esc(media(h.urls.clips[h.urls.clips.length - 1]))}"></video>`
      : `<div style="padding:20px;text-align:center"><div style="font-size:40px">${active ? '🎬' : '📝'}</div><div class="muted" style="color:#ddd">${active ? 'Flow está animando…' : 'Guion listo para revisar'}</div></div>`;
    const scenes = (st.escenas || []).map((e, i) => edit
      ? `<div class="scene"><b style="font-size:12px">Escena ${i + 1}</b><textarea class="field" rows="5" data-esc="${i}" data-k="accion">${esc(e.accion)}</textarea><textarea class="field" rows="2" data-esc="${i}" data-k="dialogo" placeholder="Diálogo">${esc(e.dialogo || e.narracion || '')}</textarea>${e.fin ? `<textarea class="field" rows="2" data-esc="${i}" data-k="fin" aria-label="Cómo termina la escena ${i + 1}" title="Último cuadro: la escena siguiente arranca acá">${esc(e.fin)}</textarea>` : ''}</div>`
      : `<div class="scene"><span style="font-size:12.5px"><b>${i + 1}.</b> ${esc(e.accion)}</span>${e.dialogo || e.narracion ? `<span class="muted">💬 ${esc(e.dialogo || e.narracion)}</span>` : ''}</div>`).join('');
    const actions = [];
    if (['borrador', 'error'].includes(h.estado)) {
      actions.push(edit ? `<button type="button" class="btn" data-a="guardar" data-id="${esc(h.id)}">💾 Guardar</button>` : `<button type="button" class="btn" data-a="editar" data-id="${esc(h.id)}">✏️ Editar</button>`);
      if (!edit) actions.push(`<button type="button" class="btn go" data-a="generar" data-id="${esc(h.id)}" ${dis(`g${h.id}`)}>🎬 Generar (~${(st.escenas || []).length * 30} pts)</button>`);
    }
    if (h.estado === 'listo' && !h.publicacion) {
      actions.push(`<input type="datetime-local" class="field" style="width:auto;height:36px" data-cuando="${esc(h.id)}" aria-label="Cuándo publicar">`);
      actions.push(`<button type="button" class="btn hot" data-a="publicar" data-id="${esc(h.id)}" ${dis(`p${h.id}`)}>🚀 Programar en redes</button>`);
    }
    if (h.publicacion && h.estadoPub !== 'publicado') actions.push(`<button type="button" class="btn" data-a="despublicar" data-id="${esc(h.id)}">Cancelar programación</button>`);
    if (pub.youtube?.estado === 'error' || pub.youtube?.reintentarDesde) actions.push(`<button type="button" class="btn" data-a="ytReintentar" data-id="${esc(h.id)}">↻ Reintentar Shorts</button>`);
    if (['pendiente', 'error'].includes(pub.youtube?.estado) && h.urls?.reel) actions.push(`<a class="btn" style="display:inline-flex;align-items:center;text-decoration:none" href="${esc(media(h.urls.reel))}" download>⬇️ Reel para Shorts</a><button type="button" class="btn" data-a="ytHecho" data-id="${esc(h.id)}">✓ Ya está en Shorts</button>`);
    if (h.estado === 'listo' && !h.publicacion) actions.push(`<button type="button" class="btn" data-a="rehacer" data-id="${esc(h.id)}">🔁 Rehacer</button>`);
    if (!active && !h.publicacion) actions.push(`<button type="button" class="btn" data-a="borrar" data-id="${esc(h.id)}">🗑</button>`);
    return `<article class="ep" data-hid="${esc(h.id)}">
      <div class="media">${thumb}<span class="badge">${serie ? `Cap. ${h.capitulo} · ` : ''}${ESTADO[h.estado] || esc(h.estado)}</span>${h.estadoPub === 'publicado' ? '<span class="done" title="Publicado">✓</span>' : ''}</div>
      <div class="body">
        ${stepsOf(h)}
        <div><b style="font-size:15px">${esc(st.titulo)}</b>${serie ? `<div class="muted">📺 ${esc(serie.titulo)}</div>` : ''}</div>
        ${h.error ? `<p class="muted" style="color:#b91c1c;margin:0">⚠️ ${esc(h.error)}</p>` : ''}
        ${(h.avisos || []).length ? `<p class="muted" style="margin:0">ℹ️ ${esc(h.avisos[h.avisos.length - 1])}</p>` : ''}
        ${h.publicacion ? `<div class="chips">${['reel', 'historia', 'feed', 'youtube'].map(k => pieceChip(k, pub[k])).join('')}${pub.reel?.tiktok ? `<span class="chip ${pub.reel.tiktok.estado === 'published' ? 'ok' : 'wait'}">${pub.reel.tiktok.estado === 'published' ? '✓' : '🕒'} TikTok</span>` : ''}</div>` : ''}
        ${m ? `<div class="chips"><span class="chip">👁 ${fmt(m.views)}</span><span class="chip">❤ ${fmt(m.likes)}</span><span class="chip">💬 ${fmt(m.comments)}</span></div>` : ''}
        ${review(h)}
        <details ${edit ? 'open' : ''}><summary class="muted" style="cursor:pointer">Guion (${(st.escenas || []).length} escenas)</summary><div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">${scenes}${st.caption ? `<p class="muted" style="margin:0">📝 ${esc(st.caption)}</p>` : ''}</div></details>
        <div class="row">${actions.join('')}</div>
      </div></article>`;
  }

  function results(d) {
    const r = d.resultados || {};
    if (!r.publicados) return '';
    const rec = r.conVistas >= 3 ? (r.promedioVistas >= 1000 ? 'Va muy bien: probá subir a 1 capítulo por día.' : 'Mantené 2-3 por semana y repetí el estilo del mejor capítulo.') : 'Con 3 capítulos publicados con vistas ya se puede ver cada cuánto conviene publicar.';
    return `<section class="card" aria-label="Resultados"><h3>📈 Cómo les va</h3>
      <div class="stats" style="margin-top:12px">
        <div class="stat"><b>${fmt(r.publicados)}</b><span>capítulos publicados</span></div>
        <div class="stat"><b>${r.promedioVistas != null ? fmt(r.promedioVistas) : '—'}</b><span>vistas promedio por reel</span></div>
        <div class="stat"><b style="font-size:15px">${r.mejor ? esc(r.mejor.titulo) : '—'}</b><span>${r.mejor ? `mejor capítulo · ${fmt(r.mejor.views)} vistas` : 'mejor capítulo'}</span></div>
        <div class="stat"><b style="font-size:15px;text-transform:capitalize">${esc(r.mejorDia || '—')}</b><span>mejor día</span></div>
      </div><p class="muted" style="margin:10px 0 0">💡 ${esc(rec)} Las vistas se actualizan solas cada 2 días.</p></section>`;
  }

  function list(d) {
    const hs = d.historias || [];
    if (!hs.length) return '';
    const F = { todos: () => true, guion: h => ['borrador', 'error'].includes(h.estado), curso: h => ['en-cola', 'generando'].includes(h.estado), programados: h => h.publicacion && h.estadoPub !== 'publicado', publicados: h => h.estadoPub === 'publicado' };
    const count = k => hs.filter(F[k]).length;
    const tabs = [['todos', 'Todos'], ['guion', '📝 Guiones'], ['curso', '🎬 En curso'], ['programados', '🕒 Programados'], ['publicados', '✓ Publicados']];
    const shown = hs.filter(F[S.filtro] || F.todos);
    return `<section aria-label="Capítulos" style="display:flex;flex-direction:column;gap:12px">
      <div class="between"><h3 style="margin:0;font-size:17px">🎞️ Capítulos</h3><div class="tabs">${tabs.map(([k, l]) => `<button type="button" data-a="filtro" data-v="${k}" class="${S.filtro === k ? 'on' : ''}">${l} ${count(k)}</button>`).join('')}</div></div>
      ${shown.length ? `<div class="eps">${shown.map(h => episode(d, h)).join('')}</div>` : '<p class="muted">Nada por acá.</p>'}
    </section>`;
  }

  // ── Pintar y cargar ─────────────────────────────────────────
  /** Lo que se está escribiendo sobrevive a cada repintado (polling, otra acción o la ficha que vuelve a dibujar). */
  const INPUTS = '#ksdbIdea,#ksdbPjNotas,[data-pj],[data-esc],[data-cuando]';
  const keyOf = el => el.id || ['pj', 'k', 'esc', 'cuando'].map(k => `${k}=${el.dataset[k] ?? ''}`).join('&');
  function keepInputs() {
    if (!S.root) return null;
    const vals = new Map([...S.root.querySelectorAll(INPUTS)].map(el => [keyOf(el), el.value]));
    const a = document.activeElement;
    const focus = a && S.root.contains(a) && a.matches(INPUTS) ? { key: keyOf(a), start: a.selectionStart, end: a.selectionEnd } : null;
    return { vals, focus };
  }
  function restoreInputs(k) {
    if (!k) return;
    S.root.querySelectorAll(INPUTS).forEach(el => {
      const key = keyOf(el);
      if (k.vals.has(key)) el.value = k.vals.get(key);
      if (k.focus?.key === key) { el.focus(); try { el.setSelectionRange(k.focus.start, k.focus.end); } catch { /* datetime */ } }
    });
  }
  function paint() {
    if (!S.root?.isConnected) return stopPoll();
    const d = S.data;
    if (!d) { S.root.innerHTML = `<div class="ksdb"><div class="card">${S.err ? `<p style="color:#b91c1c">⚠️ ${esc(S.err)}</p><button type="button" class="btn" data-a="reload">Reintentar</button>` : '<p class="muted">Cargando el estudio…</p>'}</div></div>`; return; }
    const open = new Set([...S.root.querySelectorAll('.ep details[open]')].map(x => x.closest('.ep')?.dataset.hid));
    const kept = keepInputs();
    S.root.innerHTML = `<div class="ksdb">${S.err ? `<div class="card" style="border-color:rgba(239,68,68,.4)"><span class="muted" style="color:#b91c1c">⚠️ No se pudo actualizar: ${esc(S.err)} (se muestra lo último que se cargó)</span></div>` : ''}${hero(d)}${d.enabled ? `${character(d)}${series(d)}${composer(d)}${results(d)}${list(d)}` : '<div class="card"><p class="muted" style="margin:0">Activalo para crear series animadas con un personaje propio. Cada clip de 10 s gasta 30 puntos de la cuenta premium de Flow.</p></div>'}${credits(d)}</div>`;
    S.root.querySelectorAll('.ep').forEach(ep => { if (open.has(ep.dataset.hid)) ep.querySelector('details')?.setAttribute('open', ''); });
    restoreInputs(kept);
    syncPoll();
  }
  async function load() {
    if (S.loading) { S.pending = true; return; }
    S.loading = true;
    const cid = S.cid;
    try { const d = await call(base()); if (cid === S.cid) { S.data = d; S.err = ''; } }
    catch (e) { if (cid === S.cid) S.err = e.message; }
    finally { S.loading = false; }
    if (S.pending) { S.pending = false; return load(); }
    paint();
  }
  const isActive = d => Boolean(d?.generando) || ['en-cola', 'creando'].includes(d?.personaje?.estado) || (d?.historias || []).some(h => ['en-cola', 'generando'].includes(h.estado));
  function stopPoll() { if (S.poll) { clearInterval(S.poll); S.poll = null; } }
  function syncPoll() {
    if (isActive(S.data) && !S.poll) S.poll = setInterval(() => { if (!S.root?.isConnected) return stopPoll(); if (!document.hidden) load(); }, 8000);
    else if (!isActive(S.data)) stopPoll();
  }

  // ── Reproductor «ver de corrido» ────────────────────────────
  function play(sid) {
    const d = S.data;
    const eps = (d.historias || []).filter(h => h.serieId === sid && h.urls?.reel).sort((a, b) => a.capitulo - b.capitulo);
    if (!eps.length) return;
    let dlg = document.getElementById('ksdbPlayer');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'ksdbPlayer'; document.body.appendChild(dlg); dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); dlg.addEventListener('close', () => dlg.querySelector('video')?.pause()); }
    const serie = (d.series || []).find(s => s.id === sid);
    dlg.innerHTML = `<div class="wrap"><video controls autoplay playsinline></video><div><div style="padding:16px 16px 0" class="between"><b>📺 ${esc(serie?.titulo || 'Serie')}</b><button type="button" class="btn" style="height:30px" data-close>✕</button></div><ol>${eps.map((h, i) => `<li data-i="${i}" style="cursor:pointer">Cap. ${h.capitulo}: ${esc(h.story?.titulo)}</li>`).join('')}</ol></div></div>`;
    const v = dlg.querySelector('video');
    let i = 0;
    const go = k => { i = k; v.src = media(eps[k].urls.reel); v.play().catch(() => {}); dlg.querySelectorAll('li').forEach((li, j) => li.classList.toggle('on', j === k)); };
    v.addEventListener('ended', () => { if (i + 1 < eps.length) go(i + 1); });
    dlg.querySelectorAll('li').forEach(li => li.addEventListener('click', () => go(Number(li.dataset.i))));
    dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
    if (!dlg.open) dlg.showModal();
    go(0);
  }

  // ── Acciones ────────────────────────────────────────────────
  async function run(key, fn, ok) {
    if (busy(key)) return;
    S.busy.add(key); paint();
    try { const r = await fn(); if (ok) toast(typeof ok === 'function' ? ok(r) : ok); }
    catch (e) { toast(`⚠️ ${e.message}`); }
    finally { S.busy.delete(key); await load(); }
  }
  const findH = id => (S.data?.historias || []).find(h => h.id === id);
  const A = {
    reload: () => load(),
    toggle: () => run('toggle', () => call(base(), 'PUT', { enabled: !S.data.enabled }), () => (S.data.enabled ? '⏸ Dibujos desactivados' : '🎨 Dibujos activados')),
    modo: el => run('modo', () => call(base(), 'PUT', { modo: el.dataset.v }), el.dataset.v === 'auto' ? '⚡ Modo automático: ahora escribe, genera y programa solo' : '✋ Modo manual'),
    red: el => run('red', () => call(base(), 'PUT', { redes: { [el.dataset.v]: !S.data.redes?.[el.dataset.v] } })),
    saldo: () => run('saldo', async () => {
      const antes = S.data?.creditos?.leidoEn || '';
      const r = await call('/api/agency/admin/dibujos/saldo', 'POST');
      if (r.ocupado) return 'Flow está ocupado generando: el saldo se lee cuando termine.';
      for (let i = 0; i < 12; i++) { // hasta 2 min: el bot abre Flow y lee la cuenta
        await new Promise(res => setTimeout(res, 10000));
        const d = await call(base());
        if ((d.creditos?.leidoEn || '') !== antes) { S.data = d; return 'Saldo actualizado'; }
      }
      return 'Flow todavía no respondió: probá de nuevo en un rato.';
    }, r => r),
    pjSugerir: () => (S.data.personaje?.opciones || []).some(o => o.img) && !confirm('¿Descartar los personajes ya dibujados y pedir otras propuestas?') ? null : run('pjSugerir', () => call(`${base()}/personaje/sugerir`, 'POST', { notas: document.getElementById('ksdbPjNotas')?.value || '' })),
    pjCrear: () => {
      const opts = (S.data.personaje?.opciones || []).map((o, i) => {
        const v = k => S.root.querySelector(`[data-pj="${i}"][data-k="${k}"]`)?.value ?? o[k];
        return { ...o, nombre: v('nombre'), descripcion: v('descripcion') };
      });
      return run('pjCrear', () => call(`${base()}/personaje/crear`, 'POST', { opciones: opts }), '🎨 Flow está dibujando los personajes');
    },
    elegir: el => {
      const o = S.data.personaje?.opciones?.[Number(el.dataset.i)];
      if (!o || !confirm(`¿Elegir a ${o.nombre} como personaje fijo? Se usa en todos los videos y no se vuelve a elegir.`)) return;
      return run('elegir', () => call(`${base()}/personaje/elegir`, 'POST', { indice: Number(el.dataset.i) }), `⭐ ${o.nombre} es el personaje del cliente`);
    },
    elegirPreset: el => {
      const pid = el.dataset.pid;
      const pname = el.dataset.pname || 'este personaje';
      if (!pid || !confirm(`¿Elegir a ${pname} como personaje fijo de cuerpo entero? Se usa en todos los videos.`)) return;
      return run('elegir', () => call(`${base()}/personaje/elegir-preset`, 'POST', { presetId: pid }), `⭐ ${pname} quedó elegido como personaje del cliente`);
    },
    serieSugerir: () => run('serieSugerir', async () => { S.seriesIdeas = (await call(`${base()}/series/sugerir`, 'POST')).ideas || []; }),
    serieCrear: el => { const x = S.seriesIdeas?.[Number(el.dataset.i)]; if (!x) return; S.seriesIdeas = null; return run('serieCrear', () => call(`${base()}/series`, 'POST', x), `📺 Serie «${x.titulo}» creada`); },
    activar: el => run('activar', () => call(`${base()}/series/${encodeURIComponent(el.dataset.sid)}`, 'PUT', { activa: true })),
    play: el => play(el.dataset.sid),
    ideas: () => run('ideas', async () => { S.ideas = (await call(`${base()}/ideas`, 'POST', { serieId: (S.data.series || []).find(s => s.activa)?.id })).ideas || []; }),
    usarIdea: el => { const x = S.ideas?.[Number(el.dataset.i)]; const t = document.getElementById('ksdbIdea'); if (x && t) t.value = `${x.titulo}: ${x.premisa}`; },
    escribir: () => {
      const idea = document.getElementById('ksdbIdea')?.value || '';
      return run('escribir', async () => { await call(`${base()}/capitulo`, 'POST', { idea, serieId: (S.data.series || []).find(s => s.activa)?.id || '' }); S.ideas = null; const t = document.getElementById('ksdbIdea'); if (t) t.value = ''; S.filtro = 'todos'; }, '✍️ Guion listo: revisalo y tocá Generar');
    },
    editar: el => { S.editing = el.dataset.id; paint(); },
    guardar: el => {
      const h = findH(el.dataset.id); if (!h) return;
      const story = JSON.parse(JSON.stringify(h.story));
      S.root.querySelectorAll('[data-esc]').forEach(t => { const e = story.escenas[Number(t.dataset.esc)]; if (!e) return; if (t.dataset.k === 'fin') e.fin = t.value; else if (t.dataset.k !== 'dialogo') e.accion = t.value; else if (e.dialogo || !e.narracion) e.dialogo = t.value; else e.narracion = t.value; });
      S.editing = null;
      return run(`s${h.id}`, () => call(`${base()}/historia/${encodeURIComponent(h.id)}`, 'PUT', { story }), '💾 Guardado');
    },
    generar: el => run(`g${el.dataset.id}`, () => call(`${base()}/historia/${encodeURIComponent(el.dataset.id)}/generar`, 'POST', {}), '🎬 En la cola de Flow'),
    rehacer: el => { if (!confirm('¿Rehacer los clips? Vuelve a gastar puntos.')) return; return run(`g${el.dataset.id}`, () => call(`${base()}/historia/${encodeURIComponent(el.dataset.id)}/generar`, 'POST', { rehacer: true }), '🔁 En la cola'); },
    publicar: el => {
      const v = S.root.querySelector(`[data-cuando="${CSS.escape(el.dataset.id)}"]`)?.value;
      return run(`p${el.dataset.id}`, () => call(`${base()}/historia/${encodeURIComponent(el.dataset.id)}/publicar`, 'POST', { cuando: v ? new Date(v).toISOString() : '' }), '🚀 Reel, historia y carrusel programados');
    },
    despublicar: el => { if (!confirm('¿Cancelar lo que todavía no se publicó?')) return; return run('desp', () => call(`${base()}/historia/${encodeURIComponent(el.dataset.id)}/publicar`, 'DELETE', {}), r => (r.quedanPublicados ? `Cancelado lo pendiente (${r.quedanPublicados} pieza/s ya estaban publicadas)` : 'Programación cancelada')); },
    ytReintentar: el => run('yt', () => call(`${base()}/historia/${encodeURIComponent(el.dataset.id)}/youtube/reintentar`, 'POST', {}), '↻ Se sube a Shorts en unos minutos'),
    ytHecho: el => { const url = prompt('Enlace del Short (opcional):', '') ?? null; if (url === null) return; return run('yt', () => call(`${base()}/historia/${encodeURIComponent(el.dataset.id)}/youtube`, 'POST', { url }), '✓ Marcado en Shorts'); },
    borrar: el => { if (!confirm('¿Borrar este capítulo?')) return; return run('borrar', () => call(`${base()}/historia/${encodeURIComponent(el.dataset.id)}`, 'DELETE', {}), 'Borrado'); },
    filtro: el => { S.filtro = el.dataset.v; paint(); }
  };

  function bindRoot(el) {
    if (el.dataset.ksdb) return;
    el.dataset.ksdb = '1';
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-a]');
      if (!b || !el.contains(b) || b.disabled) return;
      const fn = A[b.dataset.a];
      if (fn) { e.preventDefault(); fn(b); }
    });
    el.addEventListener('change', e => {
      const s = e.target.closest('[data-set]');
      if (s) run('set', () => call(base(), 'PUT', { [s.dataset.set]: Number(s.value) }));
    });
  }

  /** La ficha del cliente vuelve a dibujar seguido: se reusa lo cargado. */
  function mount(el, clientId) {
    if (!el) return;
    addCss();
    bindRoot(el);
    const changed = clientId !== S.cid;
    S.root = el;
    if (changed) { S.cid = clientId; S.data = null; S.err = ''; S.ideas = null; S.seriesIdeas = null; S.filtro = 'todos'; S.editing = null; stopPoll(); }
    paint();
    if (changed || !S.data) load();
  }
  window.KSDibujos = { mount };
})();
