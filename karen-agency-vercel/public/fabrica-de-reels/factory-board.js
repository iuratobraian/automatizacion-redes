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
  let busy = false;
  let retrying = false;

  function stagePill(stage) {
    const st = PQ()?.STAGES[stage] || PQ()?.STAGES.pendiente;
    return `<span class="fb-pill fb-${esc(stage)}">${st.icon} ${esc(st.label)}</span>`;
  }

  function storyboard(row) {
    const plan = row.directorPlan || {};
    const dirs = plan.stageDirection || [];
    if (!dirs.length) return '<p class="fb-empty">Todavía no hay storyboard: se arma al producir el reel.</p>';
    const ND = window.NarrativeDirector;
    const head = `<p class="fb-meta">Video <b>${esc(plan.videoType || '—')}</b> · apertura <b>${esc(ND?.HOOK_TYPES?.[plan.hookType] || plan.hookType || '—')}</b>`
      + ` · perfil ${esc(plan.durationProfile || '—')} · ${plan.voiceSyncedCuts ? 'cortes sincronizados con la voz' : 'cortes por etapa'}</p>`;
    const rows = dirs.map(d => `<tr><td>${esc(d.stage)}</td><td>${Number(d.start || 0).toFixed(1)}–${(Number(d.start || 0) + Number(d.dur || 0)).toFixed(1)} s</td>`
      + `<td>${esc(d.emotion || '')}</td><td><span class="fb-bar"><i style="width:${Math.round((Number(d.intensity) || 0) * 100)}%"></i></span></td>`
      + `<td>${esc(d.shot || '')}</td><td>${d.editorial ? '✍️ texto' : ''}${d.graphic ? ` · ${esc(d.graphic)}` : ''}</td></tr>`).join('');
    const variants = (plan.hookVariants || []).length
      ? `<p class="fb-meta">Aperturas alternativas (del propio guion):</p><ul class="fb-variants">${plan.hookVariants.map(v => `<li><b>${esc(ND?.HOOK_TYPES?.[v.type] || v.type)}:</b> ${esc(v.text)}</li>`).join('')}</ul>`
      : '';
    const qc = row.qcReport;
    const qcHtml = qc ? `<p class="fb-meta">Control de calidad: <b>${esc(qc.status)}</b> · ${Math.round(Number(qc.score) || 0)}/100${(qc.issues || []).length ? ` · ${qc.issues.map(x => esc(x.message)).slice(0, 4).join(' · ')}` : ''}${(qc.repairs || []).length ? `<br>Reparado: ${qc.repairs.map(esc).join(' · ')}` : ''}</p>` : '';
    const ai = plan.aiReport ? `<p class="fb-meta">La IA respetó: ${(plan.aiReport.respected || []).map(esc).join(', ') || 'nada bloqueado'} · cambió: ${(plan.aiReport.changes || []).map(esc).join(' · ') || '—'}</p>` : '';
    return `${head}<table class="fb-table"><thead><tr><th>Etapa</th><th>Tiempo</th><th>Emoción</th><th>Intensidad</th><th>Plano</th><th>En pantalla</th></tr></thead><tbody>${rows}</tbody></table>${variants}${qcHtml}${ai}`;
  }

  function render() {
    const box = $('factoryBoard');
    const s = studio()?.state;
    if (!box || !s || !PQ()) return;
    const rows = s.rows || [];
    const tracked = rows.some(r => r.production);
    box.hidden = !tracked;
    if (!tracked) return;
    const sum = PQ().summary(rows);
    busy = retrying || sum.active > 0 || Boolean(s.exporting);
    const chips = Object.entries(sum.counts).filter(([, n]) => n > 0)
      .map(([k, n]) => `<span class="fb-chip fb-${k}">${PQ().STAGES[k].icon} ${esc(PQ().STAGES[k].label)}: <b>${n}</b></span>`).join('');
    const failed = rows.map((r, i) => i).filter(i => ['error', 'intervencion'].includes(rows[i].production?.stage));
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
    box.innerHTML = `<div class="fb-head"><strong>🏭 AI Video Factory · producción del lote</strong>
        <span class="fb-progress">${sum.done}/${sum.total} listos${sum.failed ? ` · ${sum.failed} para revisar` : ''}</span>
        ${failed.length && !busy ? `<button type="button" class="mini-btn" data-fb-retry-all>🔁 Reintentar ${failed.length} fallido(s)</button>` : ''}</div>
      <div class="fb-chips">${chips}</div>
      <ol class="fb-list">${list}</ol>`;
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
      if (t.dataset.fbBoard != null) { const i = Number(t.dataset.fbBoard); open.has(i) ? open.delete(i) : open.add(i); render(); }
      else if (t.dataset.fbRetry != null) retry([Number(t.dataset.fbRetry)]);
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
    // Al recargar, lo que quedó a medias vuelve a «pendiente» (los clips no sobreviven a la recarga)
    const rows = studio()?.state?.rows || [];
    if (PQ()?.normalizeAfterReload(rows)) studio()?.changed?.();
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(bind, 0));
  else setTimeout(bind, 0);
  window.FactoryBoard = Object.freeze({ render });
})();
