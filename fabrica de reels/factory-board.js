/* AI Video Factory · tablero del lote: estado de cada reel (ProductionQueue), puntaje del control de calidad,
 * storyboard del Director antes de grabar y «Reintentar» por reel o de todos los que fallaron.
 * Solo interfaz: la lógica de estados está en production-queue.js y la producción en app.js (window.__reelsFactory). */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const studio = () => window.ReelStudio;
  const PQ = () => window.ProductionQueue;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const open = new Set();
  const COLLAPSE_KEY = 'ks-factory-board-open';
  let expanded = false;
  try { expanded = localStorage.getItem(COLLAPSE_KEY) === '1'; } catch (_) {}
  let tickerPaused = false;
  let busy = false;
  let retrying = false;

  function setExpanded(next) {
    expanded = Boolean(next);
    try { localStorage.setItem(COLLAPSE_KEY, expanded ? '1' : '0'); } catch (_) {}
  }

  function ensureShell(box) {
    if (box.querySelector('.fb-compact-bar')) return;
    box.innerHTML = `<div class="fb-compact-bar">
        <button type="button" class="fb-toggle-head" data-fb-toggle aria-expanded="${expanded}" title="Expandir o comprimir el panel del Director y la fábrica">
          <span class="fb-toggle-icon" aria-hidden="true">${expanded ? '▾' : '▸'}</span>
          <span class="fb-compact-title"></span>
        </button>
        <div class="fb-ticker" tabindex="0" aria-label="Mensajes del Director y la fábrica">
          <div class="fb-ticker-track"></div>
        </div>
        <button type="button" class="fb-ticker-ctrl" data-fb-ticker-pause aria-label="Pausar mensajes" title="Pausar o reanudar desplazamiento">⏸</button>
        <div class="fb-compact-actions">
          <span class="fb-quick-btns"></span>
          <button type="button" class="mini-btn fb-expand-btn" data-fb-toggle aria-expanded="${expanded}">${expanded ? 'Ocultar ▴' : 'Ver ▾'}</button>
        </div>
      </div>
      <div class="fb-body"${expanded ? '' : ' hidden'}></div>`;
  }

  function buildTickerItems(rows, sum, busy) {
    const F = window.__reelsFactory;
    const lib = window.ReelsIdeaLibrary;
    const topic = F?.clientTopicId?.() || '';
    const topicLabel = lib?.themes?.find(x => x.id === topic)?.label || topic || 'sin rubro';
    const client = studio()?.state?.clientContext?.name || '';
    const on = $('directorModeToggle')?.checked;
    const armed = on && window.__reelsDirectorArmed === true;
    let voice = '';
    try { voice = localStorage.getItem('ks-director-voice') || ''; } catch (_) {}
    const style = $('directorStyleSelect')?.value || 'auto';
    const len = $('directorLengthSelect')?.value === 'largo' ? 'largo' : 'corto';
    const state = !on ? 'apagado' : armed ? 'trabajando' : 'en pausa';
    const items = [];
    const now = window.__reelsFactoryNow;
    if (busy && now && Date.now() - now.at < 120000) {
      items.push({ kind: 'now', text: `Ahora: reel #${now.index + 1} · ${now.msg}` });
    }
    const off = F?.offTopicRows?.() || [];
    if (off.length) {
      const offTopics = [...new Set(off.map(i => lib?.themes?.find(x => x.id === rows[i]?.topicId)?.label || rows[i]?.topicId))].join(', ');
      items.push({ kind: 'warn', text: `⚠️ ${off.length} guion(es) son de ${offTopics}, no de ${topicLabel}` });
    }
    rows.forEach((r, i) => {
      if (r.production?.error) items.push({ kind: 'warn', text: `⚠️ #${i + 1}: ${r.production.error}` });
    });
    (window.__directorLessons || []).slice(0, 2).forEach(msg => {
      if (msg) items.push({ kind: 'info', text: String(msg) });
    });
    items.push({
      kind: 'meta',
      text: `${client ? `${client} · ` : ''}rubro ${topicLabel} · ${state}${on ? ` · estilo ${STYLE_LABEL[style] || style} · ${len}${voice ? ` · ${VOICE_LABEL[voice] || voice}` : ''}` : ''}`
    });
    items.push({
      kind: 'meta',
      text: `Lote: ${sum.done}/${sum.total} listos${sum.failed ? ` · ${sum.failed} para revisar` : ''}`
    });
    const B = window.DirectorBrain?.unifiedSummary?.() || window.DirectorBrain?.summary?.();
    if (B?.counts) {
      items.push({
        kind: 'meta',
        text: `Red del Director · confianza ${Math.round((B.trust || 0) * 100)}% · videos: ${B.counts.real || 0} · correcciones: ${B.counts.edits || 0}`
      });
    }
    return { items, offCount: off.length, on, armed };
  }

  function renderTicker(box, items) {
    const ticker = box.querySelector('.fb-ticker');
    const track = box.querySelector('.fb-ticker-track');
    if (!ticker || !track) return;
    const sig = items.map(x => `${x.kind}:${x.text}`).join('|');
    if (ticker.dataset.sig === sig) return;
    ticker.dataset.sig = sig;
    const totalChars = items.reduce((acc, x) => acc + x.text.length + 3, 0);
    const dur = Math.max(18, Math.min(60, Math.round(totalChars * 0.17)));
    track.style.setProperty('--fb-ticker-dur', `${dur}s`);
    const seq = items.map(x => `<span class="fb-ticker-msg fb-t-${x.kind}">${esc(x.text)}</span>`).join('<span class="fb-ticker-sep" aria-hidden="true"> · </span>');
    track.innerHTML = `<span class="fb-ticker-seq">${seq}<span class="fb-ticker-sep" aria-hidden="true"> · </span></span><span class="fb-ticker-seq" aria-hidden="true">${seq}<span class="fb-ticker-sep" aria-hidden="true"> · </span></span>`;
  }

  function stagePill(stage) {
    const st = PQ()?.STAGES[stage] || PQ()?.STAGES.pendiente;
    return `<span class="fb-pill fb-${esc(stage)}">${st.icon} ${esc(st.label)}</span>`;
  }

  function storyboard(row) {
    const plan = row.directorPlan || {};
    const dirs = plan.stageDirection || [];
    // Lo que pensó el Director de su propio plan y por qué eligió cada cosa
    const B = window.DirectorBrain;
    const decisions = B?.decisionsFor?.(row.__brainKey || B.reelKey(row, Math.max(0, studio()?.state?.rows?.indexOf(row) ?? 0))) || [];
    const TYPE = { scene: 'Escena', template: 'Plantilla', transition: 'Transición' };
    const whyList = decisions.filter(d => d.why).slice(0, 8).map(d => `<li><b>${esc(TYPE[d.type] || d.type)} ${esc(d.option)}</b>${d.why.text && !['avatar', 'apoyo'].includes(d.why.text) ? ` para «${esc(d.why.text.slice(0, 40))}»` : ''}: la red le daba ${Math.round(d.why.net * 100)}%, las reglas ${Math.round(d.why.prior * 100)}%${(d.why.alt || []).length ? ` (también pensó en ${d.why.alt.map(a => `${esc(a.id)} ${Math.round(a.net * 100)}%`).join(', ')})` : ''}</li>`).join('');
    const mind = (plan.thoughts || []).length || whyList
      ? `<div class="fb-mind"><p class="fb-meta"><b>🧠 Lo que pensó el Director</b></p><ul class="fb-variants">${(plan.thoughts || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>${whyList ? `<details><summary class="fb-meta">Por qué eligió cada cosa</summary><ul class="fb-variants">${whyList}</ul></details>` : ''}</div>`
      : '';
    const m = plan.aiMentor;
    const mentorBtnIdx = Math.max(0, studio()?.state?.rows?.indexOf(row) ?? -1);
    const mentorBtn = mentorBtnIdx >= 0 ? `<button type="button" class="mini-btn" data-fb-mentor="${mentorBtnIdx}">${m ? '🔄 Re-evaluar con IA' : '🤖 Pedir revisión IA'}</button>` : '';
    const mentor = m
      ? `<div class="fb-mind"><p class="fb-meta"><b>🤖 Mentor IA en vivo</b>${m.score != null ? ` · <b>${m.score}/100</b>` : ''} ${mentorBtn}</p>${m.verdict ? `<p class="fb-meta">${esc(m.verdict)}</p>` : ''}${(m.improvements || []).length ? `<ul class="fb-variants">${m.improvements.slice(0, 3).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${m.hookSuggestion ? `<p class="fb-meta">Apertura sugerida: <i>«${esc(m.hookSuggestion)}»</i></p>` : ''}</div>`
      : (Object.keys(plan).length ? `<p class="fb-meta">${mentorBtn}</p>` : '');
    const beats = Array.isArray(plan.beats) ? plan.beats : [];
    const interRaw = plan.interaction;
    const interText = interRaw
      ? (typeof interRaw === 'string' ? interRaw : (interRaw.label || interRaw.type || interRaw.keyword || interRaw.prompt || ''))
      : '';
    const interHtml = interText ? `<p class="fb-meta">💬 Interacción / CTA: <b>${esc(interText)}</b></p>` : '';
    const qc = row.qcReport;
    const qcHtml = qc ? `<p class="fb-meta">Control de calidad: <b>${esc(qc.status)}</b> · ${Math.round(Number(qc.score) || 0)}/100${(qc.issues || []).length ? ` · ${qc.issues.map(x => esc(x.message)).slice(0, 4).join(' · ')}` : ''}${(qc.repairs || []).length ? `<br>Reparado: ${qc.repairs.map(esc).join(' · ')}` : ''}</p>` : '';
    const ai = plan.aiReport ? `<p class="fb-meta">La IA respetó: ${(plan.aiReport.respected || []).map(esc).join(', ') || 'nada bloqueado'} · cambió: ${(plan.aiReport.changes || []).map(esc).join(' · ') || '—'}</p>` : '';
    const ND = window.NarrativeDirector;
    const variants = (plan.hookVariants || []).length
      ? `<p class="fb-meta">Aperturas alternativas (del propio guion):</p><ul class="fb-variants">${plan.hookVariants.map(v => `<li><b>${esc(ND?.HOOK_TYPES?.[v.type] || v.type)}:</b> ${esc(v.text)}</li>`).join('')}</ul>`
      : '';
    if (!dirs.length) {
      if (!beats.length) return mind || '<p class="fb-empty">Todavía no hay storyboard: se arma al producir el reel.</p>';
      const head = `<p class="fb-meta">Video <b>${esc(plan.videoType || plan.style || '—')}</b>${plan.total ? ` · ${Number(plan.total).toFixed(1)} s` : ''}${plan.hookType ? ` · apertura <b>${esc(ND?.HOOK_TYPES?.[plan.hookType] || plan.hookType)}</b>` : ''}</p>`;
      const bRows = beats.map(b => {
        const start = Number(b.start || 0);
        const end = start + Number(b.dur || 0);
        const role = b.stage || b.role || b.kind || '—';
        const note = b.sub || b.templateText || '';
        const text = b.text || '';
        return `<tr><td>${esc(role)}</td><td>${start.toFixed(1)}–${end.toFixed(1)} s</td><td>${esc(note)}</td><td>${esc(text)}</td></tr>`;
      }).join('');
      return `${mind}${mentor}${head}${interHtml}<table class="fb-table"><thead><tr><th>Etapa / rol</th><th>Tiempo</th><th>Emoción / nota</th><th>Contenido</th></tr></thead><tbody>${bRows}</tbody></table>${variants}${qcHtml}${ai}`;
    }
    const head = `<p class="fb-meta">Video <b>${esc(plan.videoType || '—')}</b> · apertura <b>${esc(ND?.HOOK_TYPES?.[plan.hookType] || plan.hookType || '—')}</b>`
      + ` · perfil ${esc(plan.durationProfile || '—')} · ${plan.voiceSyncedCuts ? 'cortes sincronizados con la voz' : 'cortes por etapa'}</p>`;
    const rows = dirs.map(d => `<tr><td>${esc(d.stage)}</td><td>${Number(d.start || 0).toFixed(1)}–${(Number(d.start || 0) + Number(d.dur || 0)).toFixed(1)} s</td>`
      + `<td>${esc(d.emotion || '')}</td><td><span class="fb-bar"><i style="width:${Math.round((Number(d.intensity) || 0) * 100)}%"></i></span></td>`
      + `<td>${esc(d.shot || '')}</td><td>${d.editorial ? '✍️ texto' : ''}${d.graphic ? ` · ${esc(d.graphic)}` : ''}</td></tr>`).join('');
    return `${mind}${mentor}${head}${interHtml}<table class="fb-table"><thead><tr><th>Etapa</th><th>Tiempo</th><th>Emoción</th><th>Intensidad</th><th>Plano</th><th>En pantalla</th></tr></thead><tbody>${rows}</tbody></table>${variants}${qcHtml}${ai}`;
  }

  let lastMirrorAt = 0;
  let lastMirrorMsg = '';
  const cleanFactoryChatText = (raw) => {
    const s = String(raw || '').trim();
    if (!s) return '';
    // Traducir avisos ruidosos o técnicos a mensajes claros y cortos para la sala «Fábrica de Reels»
    if (/asistente grabando la explicaci[oó]n\s*(\d+)\/(\d+)/i.test(s)) {
      const m = s.match(/(\d+)\/(\d+)/);
      return m && m[1] === '1' ? 'Empezando a grabar la voz y los subtítulos del reel.' : '';
    }
    if (/pixabay por frase|pexels por frase|buscando en pixabay|buscando en pexels/i.test(s)) {
      return 'Buscando clips visuales de apoyo acordes al rubro.';
    }
    if (/apoyo humano silencioso|avatar-presencia-silenciosa|\.(mp4|mov|webm|mp3|wav)/i.test(s)) {
      return 'Sumando clip real de presencia del cliente.';
    }
    return s.replace(/[\w-]+\.(mp4|mov|webm|jpg|jpeg|png|webp|mp3|wav)/gi, '').replace(/\s+/g, ' ').trim();
  };
  function logTeam(agent, role, msg, kind = 'info') {
    const rawMsg = String(msg || '').trim();
    const cleanMsg = cleanFactoryChatText(rawMsg);
    if (!cleanMsg) return;
    const entry = {
      at: new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      agent: String(agent || 'Director'),
      role: String(role || ''),
      msg: cleanMsg,
      kind
    };
    window.__directorTeamFeed = [entry, ...(window.__directorTeamFeed || [])].slice(0, 20);
    // Enviar hitos limpios a la sala dedicada «Fábrica de Reels» del chat flotante (sin repetir el mismo aviso)
    const nowMs = Date.now();
    const isImportant = kind === 'ok' || kind === 'warn' || /arrancamos|calificado|reemplac|guion|lote|no pude|error|buscando clips|sumando clip|empezando a grabar/i.test(cleanMsg);
    if (window.KSTeamChat?.post && isImportant && (cleanMsg !== lastMirrorMsg || nowMs - lastMirrorAt > 12000)) {
      lastMirrorMsg = cleanMsg;
      lastMirrorAt = nowMs;
      const tag = kind === 'warn' ? 'alerta' : /guion/i.test(cleanMsg) ? 'guiones' : /calificado|calidad/i.test(cleanMsg) ? 'calidad' : 'fábrica';
      window.KSTeamChat.post(entry.agent, cleanMsg, tag, 'fabrica');
    }
    if (typeof window.__reelsNotifyProduction === 'function') {
      try { window.__reelsNotifyProduction(); } catch (_) {}
    } else {
      try { render(); } catch (_) {}
    }
  }
  window.DirectorTeamLog = { push: logTeam, clear: () => { window.__directorTeamFeed = []; render(); }, list: () => (window.__directorTeamFeed || []) };

  function render() {
    const box = $('factoryBoard');
    const s = studio()?.state;
    if (!box || !s || !PQ()) return;
    const rows = s.rows || [];
    // SIEMPRE visible (haya guiones cargados o no) para que el botón «Armar con el Director» nunca desaparezca
    box.hidden = false;
    ensureShell(box);
    const sum = PQ().summary(rows);
    busy = retrying || sum.active > 0 || Boolean(s.exporting);
    const failed = rows.map((r, i) => i).filter(i => ['error', 'intervencion'].includes(rows[i].production?.stage));
    const { items: tickerItems, offCount, on, armed } = buildTickerItems(rows, sum, busy);
    const hasWarn = offCount > 0 || failed.length > 0 || rows.some(r => r.production?.error);

    box.classList.toggle('is-collapsed', !expanded);
    box.classList.toggle('is-ticker-paused', tickerPaused);
    box.classList.toggle('has-warning', hasWarn);

    const icon = !on ? '⏸' : armed ? '🟢' : '🎬';
    const titleEl = box.querySelector('.fb-compact-title');
    if (titleEl) {
      titleEl.textContent = rows.length
        ? `${icon} Director · ${sum.done}/${sum.total}${sum.failed ? ` · ⚠️${sum.failed}` : ''}`
        : `🎬 Director listo · sin guiones todavía`;
    }
    box.querySelectorAll('[data-fb-toggle]').forEach(btn => {
      btn.setAttribute('aria-expanded', String(expanded));
      if (btn.classList.contains('fb-expand-btn')) btn.textContent = expanded ? 'Ocultar ▴' : 'Ver IAs ▾';
    });
    const toggleIcon = box.querySelector('.fb-toggle-icon');
    if (toggleIcon) toggleIcon.textContent = expanded ? '▾' : '▸';
    const pauseBtn = box.querySelector('[data-fb-ticker-pause]');
    if (pauseBtn) {
      pauseBtn.textContent = tickerPaused ? '▶' : '⏸';
      pauseBtn.setAttribute('aria-label', tickerPaused ? 'Reanudar mensajes' : 'Pausar mensajes');
    }
    renderTicker(box, tickerItems);

    const quickBtns = box.querySelector('.fb-quick-btns');
    if (quickBtns) {
      const startBtn = !busy ? '<button type="button" class="mini-btn accent-mini" data-fb-start>🎬 Armar reels con el Director</button>' : '';
      const carBtn = !busy ? '<button type="button" class="mini-btn" data-fb-carousel title="Armar un carrusel completo por láminas con el equipo IA" style="background:#2563eb;color:#fff;border-color:#2563eb;">🖼️ Armar carrusel</button>' : '';
      const retryBtn = failed.length && !busy ? `<button type="button" class="mini-btn" data-fb-retry-all>🔁 ${failed.length}</button>` : '';
      quickBtns.innerHTML = `${startBtn}${carBtn}${retryBtn}`;
    }

    const bodyEl = box.querySelector('.fb-body');
    if (!bodyEl) return;
    bodyEl.hidden = !expanded;
    if (!expanded) return;

    const latest = (window.__directorTeamFeed || [])[0];
    const feedHtml = `<div class="fb-team-bar" style="margin:8px 0;padding:8px 12px;border:1px solid rgba(253,186,84,.28);border-radius:10px;background:rgba(12,19,34,.72);color:#DCE2F7;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
      <span style="font-size:12px;line-height:1.35;min-width:0;flex:1;">
        ${latest
          ? `<strong style="color:${latest.kind === 'warn' ? '#FBBF24' : latest.kind === 'ok' ? '#34D399' : '#93CCFF'};">${esc(latest.agent)}:</strong> ${esc(latest.msg)}`
          : `<span style="opacity:.82;">💬 Toda la charla del equipo se guarda en la sala <b>Fábrica de Reels</b> del chat flotante.</span>`}
      </span>
      <button type="button" class="mini-btn accent-mini" data-fb-open-chat style="font-size:11.5px;white-space:nowrap;">💬 Ver sala Fábrica de Reels</button>
    </div>`;

    if (!rows.length) {
      bodyEl.innerHTML = `${directorPanel(rows, busy)}${feedHtml}<p class="fb-empty">No hay guiones cargados todavía. Tocá <b>«Armar reels con el Director»</b> y el equipo prepara guiones del rubro del cliente automáticamente.</p>`;
      return;
    }

    const chips = Object.entries(sum.counts).filter(([, n]) => n > 0)
      .map(([k, n]) => `<span class="fb-chip fb-${k}">${PQ().STAGES[k].icon} ${esc(PQ().STAGES[k].label)}: <b>${n}</b></span>`).join('');
    const list = rows.map((r, i) => {
      const p = r.production || { stage: 'pendiente' };
      const score = Math.round(Number(p.qc?.score) || 0);
      const qc = p.qc ? `<span class="fb-score ${p.qc.status === 'rechazado' ? 'bad' : score >= 85 ? 'good' : ''}">${score}</span>` : '';
      const err = p.error ? `<div class="fb-err">${esc(p.error)}</div>` : '';
      const retry = PQ().canRetry(r) && !busy ? `<button type="button" class="mini-btn" data-fb-retry="${i}">🔁 Reintentar</button>` : '';
      return `<li class="fb-item${i === s.current ? ' is-current' : ''}">
        <div class="fb-line">
          <button type="button" class="fb-open" data-fb-open="${i}" title="Abrir este reel en el editor">#${i + 1} ${esc(String(r.hook || '').slice(0, 70))}</button>
          ${stagePill(p.stage)} ${qc}
          <span class="fb-actions"><button type="button" class="mini-btn" data-fb-board="${i}">${open.has(i) ? '▴' : '🎞'} Storyboard</button>${retry}</span>
        </div>${err}
        ${open.has(i) ? `<div class="fb-story">${storyboard(r)}</div>` : ''}
      </li>`;
    }).join('');
    bodyEl.innerHTML = `${directorPanel(rows, busy)}${feedHtml}<div class="fb-head"><strong>🏭 AI Video Factory · producción del lote</strong>
        <span class="fb-progress">${sum.done}/${sum.total} listos${sum.failed ? ` · ${sum.failed} para revisar` : ''}</span></div>
      <div class="fb-chips">${chips}</div>
      <ol class="fb-list">${list}</ol>`;
  }

  const STYLE_LABEL = { auto: 'automático', tarjetas: 'tarjetas + B-roll', charla: 'charla a cámara', avatar: 'avatar + apoyo + plantillas', asistente: 'avatar + asistente' };
  const VOICE_LABEL = { avatar: 'toda la voz del avatar', free: 'voz gratis', gemini: 'voz Gemini' };
  const BRAIN_TYPE = { scene: 'escena', template: 'plantilla', transition: 'transición', style: 'estilo' };

  /** Lo que está trabajando el Director: cliente, rubro, estilo, voz, el paso actual y lo que aprendió su red. */
  function directorPanel(rows, busy) {
    const F = window.__reelsFactory;
    const lib = window.ReelsIdeaLibrary;
    const topic = F?.clientTopicId?.() || '';
    const topicLabel = lib?.themes?.find(x => x.id === topic)?.label || topic || 'sin rubro';
    const client = studio()?.state?.clientContext?.name || '';
    const on = $('directorModeToggle')?.checked;
    const armed = on && window.__reelsDirectorArmed === true;
    let voice = '';
    try { voice = localStorage.getItem('ks-director-voice') || ''; } catch (_) {}
    const style = $('directorStyleSelect')?.value || 'auto';
    const len = $('directorLengthSelect')?.value === 'largo' ? 'largo' : 'corto';
    const state = !on ? '⏸ apagado' : armed ? '🟢 trabajando' : '⏸ en pausa (no arranca solo al recargar)';
    const now = window.__reelsFactoryNow;
    const nowLine = busy && now && Date.now() - now.at < 120000 ? `<p class="fb-meta">Ahora: <b>reel #${now.index + 1}</b> · ${esc(now.msg)}</p>` : '';
    const off = F?.offTopicRows?.() || [];
    const offTopics = [...new Set(off.map(i => lib?.themes?.find(x => x.id === rows[i]?.topicId)?.label || rows[i]?.topicId))].join(', ');
    const offLine = off.length ? `<p class="fb-err">⚠️ ${off.length} guion(es) son de ${esc(offTopics)}, no de ${esc(topicLabel)}. ${busy ? '' : '<button type="button" class="mini-btn" data-fb-topic>🔄 Cambiar por guiones del rubro</button>'}</p>` : '';
    const B = window.DirectorBrain?.unifiedSummary?.() || window.DirectorBrain?.summary?.();
    const fmt = r => { const [t, id] = r.key.split(':'); return `${BRAIN_TYPE[t] || t} ${esc(id)} (${Math.round(r.avg * 100)}%)`; };
    const c = B?.counts || {};
    const rb = B?.reelBrain;
    const rbParts = [];
    if (rb?.productions) rbParts.push(`${rb.productions} producción(es)`);
    rbParts.push(`${c.real || 0} señal(es) reales`);
    if (rb?.best?.interactionType?.length) rbParts.push(`interacciones top: ${rb.best.interactionType.slice(0, 2).map(x => `${esc(x.value)} (${x.score}/10)`).join(', ')}`);
    if (rb?.best?.directorStyle?.length) rbParts.push(`estilos top: ${rb.best.directorStyle.slice(0, 2).map(x => `${esc(x.value)} (${x.score}/10)`).join(', ')}`);
    const rbLine = (rb?.productions || rb?.best?.interactionType?.length || rb?.best?.directorStyle?.length)
      ? `<p class="fb-meta">📊 Memoria editorial: ${rbParts.join(' · ')}</p>` : '';
    const lessons = (window.__directorLessons || []).slice(0, 2);
    const brain = B ? `<p class="fb-meta">🧠 Red del Director · conocimiento base: ${c.base ? `${c.base} ejemplos estudiados` : 'cargando…'} · autocrítica: ${c.self || 0} · de tus videos: ${c.real || 0} · de tus correcciones: ${c.edits || 0} · confianza en lo aprendido ${Math.round((B.trust || 0) * 100)}%</p>`
      + `${B.best.length ? `<p class="fb-meta">Le funciona: ${B.best.map(fmt).join(', ')}${B.worst.length ? ` · evita: ${B.worst.map(fmt).join(', ')}` : ''}</p>` : ''}`
      + `${rbLine}`
      + `${lessons.length ? `<p class="fb-meta">${lessons.map(esc).join(' ')}</p>` : ''}` : '';
    return `<div class="fb-director"><div class="fb-head"><strong>🎬 Director${client ? ` · ${esc(client)}` : ''} · rubro ${esc(topicLabel)}</strong><span class="fb-progress">${state}</span></div>
      ${on ? `<p class="fb-meta">Estilo <b>${esc(STYLE_LABEL[style] || style)}</b> · duración <b>${len}</b>${voice ? ` · ${esc(VOICE_LABEL[voice] || voice)}` : ''}</p>` : ''}
      ${nowLine}${offLine}${brain}</div>`;
  }

  async function retry(indexes) {
    const F = window.__reelsFactory;
    if (!F || busy) return;
    retrying = true;
    render();
    try { for (const i of indexes) await F.retryReel(i); }
    finally { retrying = false; render(); }
  }

  function bind() {
    const box = $('factoryBoard');
    if (!box) return;
    box.addEventListener('click', e => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.fbToggle != null) { setExpanded(!expanded); render(); }
      else if (t.dataset.fbOpenChat != null) { window.KSTeamChat?.open?.('fabrica'); }
      else if (t.dataset.fbClearFeed != null) { window.DirectorTeamLog?.clear?.(); }
      else if (t.dataset.fbTickerPause != null) { tickerPaused = !tickerPaused; render(); }
      else if (t.dataset.fbBoard != null) { const i = Number(t.dataset.fbBoard); open.has(i) ? open.delete(i) : open.add(i); render(); }
      else if (t.dataset.fbMentor != null) {
        const i = Number(t.dataset.fbMentor);
        const r = studio()?.state?.rows?.[i];
        if (r?.directorPlan && window.DirectorMind?.critiqueWithAI) {
          // Antes de pedirle opinión al Mentor, el Director arregla lo que ya sabe arreglar
          const fixes = window.DirectorHead?.selfCorrect?.(r, i) || [];
          if (fixes.length) {
            r.directorPlan.thoughts = [`Corregí en vivo: ${fixes.join(' · ')}.`, ...(r.directorPlan.thoughts || [])].slice(0, 9);
            studio()?.refreshTimeline?.();
            studio()?.changed?.();
          }
          t.disabled = true;
          t.textContent = '⏳ Revisando...';
          const niche = window.__reelsFactory?.clientTopicId?.() || 'general';
          window.DirectorMind.critiqueWithAI(r, r.directorPlan, { niche, force: true, onUpdate: () => render() })
            .finally(() => render());
        }
      }
      else if (t.dataset.fbRetry != null) retry([Number(t.dataset.fbRetry)]);
      else if (t.dataset.fbStart != null) { setExpanded(true); render(); Promise.resolve(window.ReelDirector?.start?.()).then(render); }
      else if (t.dataset.fbCarousel != null) {
        if (typeof window.__ksOpenCarouselPrompt === 'function') window.__ksOpenCarouselPrompt();
      }
      else if (t.dataset.fbTopic != null) {
        const n = window.__reelsFactory?.replaceScriptsForClient?.();
        if (n) studio()?.toast?.(`🔄 ${n} guion(es) nuevos del rubro del cliente`);
        render();
      }
      else if (t.dataset.fbRetryAll != null) {
        const rows = studio()?.state?.rows || [];
        retry(rows.map((r, i) => i).filter(i => ['error', 'intervencion'].includes(rows[i].production?.stage)));
      } else if (t.dataset.fbOpen != null) {
        const s = studio();
        s.state.current = Number(t.dataset.fbOpen);
        s.reloadMedia?.();
        render();
      }
    });
    let pending = 0;
    const schedule = () => { if (!pending) pending = requestAnimationFrame(() => { pending = 0; render(); }); };
    window.addEventListener('reels:production', schedule);
    window.addEventListener('reels:project-change', schedule);
    window.addEventListener('ks:strategy', schedule); // cambió el cliente o su rubro
    ['directorModeToggle', 'directorStyleSelect', 'directorLengthSelect'].forEach(id => $(id)?.addEventListener('change', schedule));
    // Mientras la fábrica trabaja, actualiza sin gastar recursos si la pestaña está oculta
    let tickStep = 0;
    setInterval(() => {
      if (!busy || document.hidden) return;
      tickStep++;
      if (!expanded && tickStep % 2 !== 0) return;
      schedule();
    }, 1500);
    // Acompañamiento automático del Mentor IA para reels ya listos (tope por sesión para no spamear lotes grandes)
    const mentorRequested = new WeakSet();
    let autoMentorCount = 0;
    const MAX_AUTO_MENTOR = 3;
    const READY_STAGES = new Set(['listo', 'aprobado', 'exportado', 'publicado', 'en_cola']);
    const maybeAutoCritique = () => {
      if (autoMentorCount >= MAX_AUTO_MENTOR) return;
      const DM = window.DirectorMind;
      if (!DM?.critiqueWithAI) return;
      const rows = studio()?.state?.rows || [];
      const niche = window.__reelsFactory?.clientTopicId?.() || 'general';
      for (const r of rows) {
        const p = r?.directorPlan;
        const stage = r?.production?.stage;
        const isReady = READY_STAGES.has(stage) || Boolean(r?.production?.qc);
        if (isReady && p && !p.aiMentor && !mentorRequested.has(p) && (p.beats?.length || p.stageDirection?.length)) {
          mentorRequested.add(p);
          autoMentorCount += 1;
          DM.critiqueWithAI(r, p, { niche, onUpdate: schedule });
          break;
        }
      }
    };
    window.addEventListener('reels:production', maybeAutoCritique);
    // Al recargar, lo que quedó a medias vuelve a «pendiente» (los clips no sobreviven a la recarga)
    const rows = studio()?.state?.rows || [];
    if (PQ()?.normalizeAfterReload(rows)) studio()?.changed?.();
    render();
    setTimeout(maybeAutoCritique, 2500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(bind, 0));
  else setTimeout(bind, 0);
  window.FactoryBoard = Object.freeze({ render });
})();
