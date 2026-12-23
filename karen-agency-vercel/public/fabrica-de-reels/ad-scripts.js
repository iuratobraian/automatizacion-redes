/* GUIONES PUBLICITARIOS para comercios (Fábrica de Reels).
 * Se cargan los datos del cliente una vez ({negocio}, {producto}, {oferta}…) y todos los guiones y
 * frases clave salen completos. Lo que queda vacío se completa con el rubro o con un texto neutro,
 * así el mismo guion sirve para cualquier comercio.
 *
 * API: AdScripts.open()  ·  AdScripts.fillVars(texto, vars?)  ·  AdScripts.list({ rubro, formula, q })
 */
(() => {
  'use strict';
  const D = () => window.AdScriptsData;
  const KEY = 'fabrica.adVars.v1';
  const clientCtx = () => window.ReelStudio?.state?.clientContext || null;
  const storeKey = () => `${KEY}:${clientCtx()?.id || 'general'}`;

  function loadVars() {
    let v = {};
    try { v = JSON.parse(localStorage.getItem(storeKey()) || '{}') || {}; } catch { v = {}; }
    const c = clientCtx();
    if (c?.name && !v.negocio) v.negocio = c.name;
    if (c?.handle && !v.usuario) v.usuario = String(c.handle).startsWith('@') ? c.handle : `@${c.handle}`;
    return v;
  }
  function saveVars(v) { try { localStorage.setItem(storeKey(), JSON.stringify(v)); } catch { /* sin espacio: queda en memoria */ } }

  /* Valor final de cada variable: lo cargado > lo del rubro > texto neutro */
  function resolvedVars(vars = loadVars()) {
    const data = D();
    const rub = data?.RUBROS?.[vars.rubroId] || data?.RUBROS?.general || {};
    const out = {};
    (data?.VARS || []).forEach(([k, , def]) => {
      const own = String(vars[k] ?? '').trim();
      out[k] = own || (typeof rub[k] === 'string' ? rub[k] : '') || def;
    });
    if (!String(vars.rubro ?? '').trim() && rub.label && vars.rubroId && vars.rubroId !== 'general') out.rubro = rub.label.split(' / ')[0].toLowerCase();
    return out;
  }

  /* {negocio} → valor; {NEGOCIO} → valor en MAYÚSCULAS. Dos pasadas porque un valor del rubro puede traer {barrio}. */
  function fillVars(text, vars) {
    const v = resolvedVars(vars || loadVars());
    const once = s => String(s ?? '').replace(/\{([A-Za-zÁÉÍÓÚáéíóú_]+)\}/g, (m, k) => {
      const val = v[k.toLowerCase()];
      if (val == null) return m;
      return k === k.toUpperCase() && k !== k.toLowerCase() ? String(val).toUpperCase() : String(val);
    });
    return once(once(text));
  }

  /* Guiones disponibles: fórmulas generales + ganchos propios del rubro elegido */
  function rawScripts(rubroId) {
    const data = D();
    if (!data) return [];
    const rub = data.RUBROS[rubroId] || data.RUBROS.general;
    const own = (rub.hooks || []).map((h, i) => ({ f: 'Gancho del rubro', b: rub.label.split(' / ')[0].toUpperCase(), h, h2: '{beneficio}', r: '{producto} / {diferencial} / {oferta}', c: i % 2 ? 'Escribinos por {whatsapp}' : 'Vení a {direccion} o seguinos en {usuario}' }));
    return [...own, ...data.SCRIPTS];
  }

  function toRow(s, idx, vars) {
    const v = vars || loadVars();
    const rub = D()?.RUBROS?.[v.rubroId] || D()?.RUBROS?.general || {};
    const f = t => fillVars(t, v);
    const hook = f(s.h), hook2 = f(s.h2 || ''), reveal = f(s.r || ''), cta = f(s.c || '');
    const neg = resolvedVars(v).negocio;
    return {
      id: `pub-${Date.now().toString(36)}-${idx}`,
      badge: f(s.b || 'PUBLICIDAD').toUpperCase().slice(0, 26),
      hook, hook2, reveal, cta,
      pillar: 'comercial', topic: 'Publicidad comercios', topicId: 'publicidad-comercios',
      voiceover: [hook, hook2, reveal.split(' / ').join('. '), cta].filter(Boolean).join('. ').replace(/\.\s*\./g, '.'),
      description: `${hook}\n\n${reveal.split(' / ').map(x => `✅ ${x}`).join('\n')}\n\n👉 ${cta}`,
      hashtags: `${rub.tags || ''} #${String(neg).normalize('NFD').replace(/[^\w]/g, '').toLowerCase()} #${String(resolvedVars(v).ciudad).normalize('NFD').replace(/[^\w]/g, '').toLowerCase()}`.replace(/#(\s|$)/g, '').trim(),
      formula: s.f,
      cfg: {}
    };
  }

  function list({ rubro, formula = 'all', q = '' } = {}, vars) {
    const v = vars || loadVars();
    const needle = q.trim().toLowerCase();
    return rawScripts(rubro || v.rubroId).map((s, i) => ({ s, row: toRow(s, i, v) }))
      .filter(({ s, row }) => (formula === 'all' || s.f === formula) && (!needle || `${row.hook} ${row.hook2} ${row.reveal} ${row.cta} ${s.f}`.toLowerCase().includes(needle)));
  }

  /* ── UI ─────────────────────────────────────────────────────────────── */
  const css = `
  .ad-dlg{border:0;padding:0;border-radius:16px;width:min(1080px,96vw);max-height:92vh;background:var(--md-surface-container,#15171c);color:inherit}
  .ad-dlg::backdrop{background:rgba(0,0,0,.6)}
  .ad-in{display:flex;flex-direction:column;gap:10px;padding:16px;max-height:92vh;box-sizing:border-box}
  .ad-head{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}.ad-head h3{margin:0;font-size:16px}
  .ad-vars{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px}
  .ad-vars label,.ad-bar label{display:flex;flex-direction:column;gap:3px;font-size:11px;opacity:.9}
  .ad-in input,.ad-in select{font:inherit;font-size:12px;padding:6px 8px;border-radius:8px;border:1px solid var(--line,#333);background:var(--md-surface-container-low,#0f1115);color:inherit}
  .ad-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:end}
  .ad-tabs{display:flex;gap:6px}.ad-tab{font:inherit;font-size:12px;padding:6px 12px;border-radius:999px;border:1px solid var(--line,#333);background:none;color:inherit;cursor:pointer}.ad-tab.on{background:var(--accent,#e8743b);color:#fff;border-color:transparent}
  .ad-body{overflow:auto;flex:1;min-height:200px;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px;align-content:start}
  .ad-card{border:1px solid var(--line,#333);border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:6px;font-size:12px;line-height:1.4}
  .ad-card .f{font-size:10px;text-transform:uppercase;letter-spacing:.06em;opacity:.65}.ad-card .h{font-weight:800;font-size:14px}.ad-card .r{opacity:.85}.ad-card .c{font-weight:700;color:var(--accent,#e8743b)}
  .ad-card .acts{display:flex;gap:5px;flex-wrap:wrap;margin-top:auto}
  .ad-btn{font:inherit;font-size:11px;padding:6px 10px;border-radius:999px;border:1px solid var(--line,#333);background:var(--md-surface-container-high,#222);color:inherit;cursor:pointer}
  .ad-btn.pri{background:var(--accent,#e8743b);color:#fff;border-color:transparent;font-weight:700}
  .ad-cat{grid-column:1/-1;margin:6px 0 0;font-size:12px;text-transform:uppercase;letter-spacing:.06em;opacity:.75}
  .ad-chip{text-align:left;font:inherit;font-size:12px;padding:8px 10px;border-radius:10px;border:1px solid var(--line,#333);background:none;color:inherit;cursor:copy}
  .ad-chip:hover{border-color:var(--accent,#e8743b)}
  .ad-note{font-size:11px;opacity:.7}`;

  let dlg = null;
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k.startsWith('on')) n[k] = v; else n.setAttribute(k, v); });
    kids.flat().forEach(k => k != null && n.append(k));
    return n;
  };
  const toast = t => (window.ReelStudio?.toast || window.toast || (() => {}))(t);
  async function copyText(t, note) {
    try { await navigator.clipboard.writeText(t); note.textContent = `📋 Copiado: «${t.slice(0, 70)}${t.length > 70 ? '…' : ''}»`; }
    catch { note.textContent = 'No se pudo copiar: seleccioná el texto a mano.'; }
  }
  function addReels(rows, note) {
    const add = window.ReelsFactory?.appendRows;
    if (typeof add !== 'function') { note.textContent = 'No encontré la lista de reels.'; return; }
    add(rows);
    note.textContent = `🎬 ${rows.length} guion(es) publicitario(s) sumados como reels nuevos.`;
    toast(note.textContent);
  }
  /* Imagen de feed: suma el guion como fila con plantilla Feed 4:5 y la muestra en la vista previa para editarla */
  function addFeed(row, s) {
    const add = window.ReelsFactory?.appendRows;
    if (typeof add !== 'function') return toast('No encontré la lista de reels.');
    const tpl = s.f === 'Oferta relámpago' ? 'feed-dato-sol' : s.f === '3 razones' ? 'feed-lista-menta' : 'feed-portada-crema';
    add([{ ...row, cfg: { ...(row.cfg || {}), feedTemplate: tpl } }]);
    window.KSLayer?.setFormat?.('feed', { silent: true });
    dlg?.close();
    toast('🖼 Lámina de feed creada: editala en la vista previa (doble clic en un texto).');
  }

  function open() {
    const data = D();
    if (!data) return alert('Los guiones publicitarios no cargaron (ad-scripts-data.js).');
    if (!document.getElementById('ad-scripts-css')) document.head.append(el('style', { id: 'ad-scripts-css' }, css));
    dlg?.remove();
    const vars = loadVars();
    let tab = 'scripts';

    const rubroSel = el('select', {}, Object.entries(data.RUBROS).map(([id, r]) => el('option', { value: id }, r.label)));
    rubroSel.value = vars.rubroId || 'general';
    const varsBox = el('div', { class: 'ad-vars' }, data.VARS.map(([k, label, def]) => {
      const i = el('input', { type: 'text', placeholder: data.RUBROS[rubroSel.value]?.[k] && typeof data.RUBROS[rubroSel.value][k] === 'string' ? data.RUBROS[rubroSel.value][k] : def, 'data-k': k });
      i.value = vars[k] || '';
      i.oninput = () => { vars[k] = i.value; saveVars(vars); paint(); };
      return el('label', {}, `${label} {${k}}`, i);
    }));
    rubroSel.onchange = () => {
      vars.rubroId = rubroSel.value; saveVars(vars);
      const rub = data.RUBROS[rubroSel.value];
      varsBox.querySelectorAll('input').forEach(i => { const k = i.dataset.k; const def = data.VARS.find(x => x[0] === k)?.[2]; i.placeholder = typeof rub[k] === 'string' ? rub[k] : def; });
      paint();
    };
    const formulas = ['all', 'Gancho del rubro', ...new Set(data.SCRIPTS.map(s => s.f))];
    const fSel = el('select', {}, formulas.map(f => el('option', { value: f }, f === 'all' ? 'Todas las fórmulas' : f)));
    fSel.onchange = () => paint();
    const qIn = el('input', { type: 'search', placeholder: 'Buscar (oferta, sorteo, delivery…)' });
    qIn.oninput = () => paint();
    const note = el('div', { class: 'ad-note' }, 'Completá solo lo que sepas: lo vacío se rellena con el rubro o con un texto neutro. Los datos quedan guardados por cliente.');
    const body = el('div', { class: 'ad-body', role: 'list' });
    const tabS = el('button', { type: 'button', class: 'ad-tab on', onclick: () => { tab = 'scripts'; tabS.classList.add('on'); tabP.classList.remove('on'); paint(); } }, `Guiones`);
    const tabP = el('button', { type: 'button', class: 'ad-tab', onclick: () => { tab = 'phrases'; tabP.classList.add('on'); tabS.classList.remove('on'); paint(); } }, 'Frases clave');
    const addAllBtn = el('button', { type: 'button', class: 'ad-btn pri', onclick: () => {
      const items = list({ rubro: rubroSel.value, formula: fSel.value, q: qIn.value }, vars).slice(0, 30);
      if (!items.length) return;
      if (items.length > 5 && !confirm(`¿Sumar ${items.length} guiones como reels nuevos?`)) return;
      addReels(items.map(x => ({ ...x.row })), note);
    } }, '+ Sumar los filtrados como reels');

    function paint() {
      body.replaceChildren();
      if (tab === 'phrases') {
        addAllBtn.hidden = true;
        const needle = qIn.value.trim().toLowerCase();
        Object.entries(data.PHRASES).forEach(([cat, arr]) => {
          const filled = arr.map(p => fillVars(p, vars)).filter(p => !needle || p.toLowerCase().includes(needle));
          if (!filled.length) return;
          body.append(el('div', { class: 'ad-cat' }, `${cat} · ${filled.length}`));
          filled.forEach(p => body.append(el('button', { type: 'button', class: 'ad-chip', title: 'Copiar', onclick: () => copyText(p, note) }, p)));
        });
        return;
      }
      addAllBtn.hidden = false;
      const items = list({ rubro: rubroSel.value, formula: fSel.value, q: qIn.value }, vars);
      tabS.textContent = `Guiones (${items.length})`;
      items.forEach(({ s, row }) => {
        const text = [row.hook, row.hook2, row.reveal.split(' / ').map(x => `• ${x}`).join('\n'), `👉 ${row.cta}`].filter(Boolean).join('\n');
        body.append(el('div', { class: 'ad-card', role: 'listitem' },
          el('span', { class: 'f' }, `${s.f} · ${row.badge}`),
          el('span', { class: 'h' }, row.hook),
          row.hook2 ? el('span', {}, row.hook2) : null,
          el('span', { class: 'r' }, row.reveal.split(' / ').join(' · ')),
          el('span', { class: 'c' }, `👉 ${row.cta}`),
          el('div', { class: 'acts' },
            el('button', { type: 'button', class: 'ad-btn pri', onclick: () => addReels([{ ...row, id: `${row.id}-${Date.now().toString(36)}` }], note) }, '+ Reel'),
            el('button', { type: 'button', class: 'ad-btn', title: 'Diseñar una imagen 1080×1350 con este texto', onclick: () => addFeed(row, s) }, '🖼 Imagen feed'),
            el('button', { type: 'button', class: 'ad-btn', onclick: () => copyText(`${text}\n\n${row.hashtags}`, note) }, '📋 Copiar'))));
      });
      if (!items.length) body.append(el('div', { class: 'ad-note' }, 'Ningún guion con ese filtro.'));
    }

    dlg = el('dialog', { class: 'ad-dlg', 'aria-label': 'Guiones publicitarios para comercios' },
      el('div', { class: 'ad-in' },
        el('div', { class: 'ad-head' }, el('h3', {}, '📣 Publicidad para comercios'), el('button', { type: 'button', class: 'ad-btn', onclick: () => dlg.close() }, 'Cerrar')),
        el('details', vars.negocio ? {} : { open: '' }, el('summary', { style: 'cursor:pointer;font-size:12px;margin-bottom:6px' }, 'Datos del cliente (se reemplazan en todos los textos)'),
          el('div', { class: 'ad-bar', style: 'margin-bottom:8px' }, el('label', {}, 'Rubro', rubroSel)), varsBox),
        el('div', { class: 'ad-bar' }, el('div', { class: 'ad-tabs' }, tabS, tabP), el('label', {}, 'Fórmula', fSel), el('label', { style: 'flex:1;min-width:160px' }, 'Buscar', qIn), addAllBtn),
        note, body));
    dlg.addEventListener('close', () => setTimeout(() => dlg?.remove(), 0));
    document.body.append(dlg);
    paint();
    dlg.showModal();
  }

  const wire = () => { const b = document.getElementById('openAdScriptsBtn'); if (b && !b.onclick) b.onclick = open; };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();

  window.AdScripts = Object.freeze({ open, fillVars, list, toRow, loadVars, resolvedVars });
})();
