/*
 * Paneles plegables de la Fábrica de Reels.
 * Cada panel declarado abajo recibe un botón ▾ en su encabezado; clic en el encabezado (fuera de
 * botones/campos) lo pliega o despliega. El estado se guarda en localStorage 'fx-collapse:<clave>'.
 * También recuerda el estado de cualquier <details data-collapse-key="...">.
 */
(function () {
  var PANELS = [
    { id: 'clipTrimmerPanel', head: '.trimmer-head', key: 'clipTrimmer' },
    { id: 'imageClipPanel', head: '.trimmer-head', key: 'imageClip' },
    { id: 'layersTimelineWrap', head: '.layers-tl-head', key: 'layersTimeline' },
    { id: 'layerInspectorPanel', head: '.layer-insp-head', key: 'layerInspector' }
  ];
  var PREFIX = 'fx-collapse:';

  function read(key) {
    try { return localStorage.getItem(PREFIX + key); } catch (_) { return null; }
  }
  function write(key, val) {
    try { localStorage.setItem(PREFIX + key, val); } catch (_) {}
  }

  function setCollapsed(panel, btn, key, collapsed) {
    panel.classList.toggle('is-collapsed', collapsed);
    btn.textContent = collapsed ? '▸' : '▾';
    btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    btn.title = collapsed ? 'Desplegar' : 'Plegar';
    write(key, collapsed ? 'closed' : 'open');
  }

  function wire(cfg) {
    var panel = document.getElementById(cfg.id);
    if (!panel || panel.dataset.fxCollapse) return;
    var head = panel.querySelector(cfg.head);
    if (!head) return;
    panel.dataset.fxCollapse = '1';
    panel.classList.add('fx-collapsible');
    head.classList.add('fx-collapse-head');
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fx-collapse-btn';
    head.insertBefore(btn, head.firstChild);
    setCollapsed(panel, btn, cfg.key, read(cfg.key) === 'closed');
    head.addEventListener('click', function (ev) {
      var t = ev.target;
      if (t !== btn && t.closest('button, input, select, textarea, label, a')) return;
      setCollapsed(panel, btn, cfg.key, !panel.classList.contains('is-collapsed'));
    });
  }

  function wireDetails() {
    var list = document.querySelectorAll('details[data-collapse-key]');
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (d.dataset.fxCollapse) continue;
      d.dataset.fxCollapse = '1';
      var key = d.getAttribute('data-collapse-key');
      var saved = read(key);
      if (saved) d.open = saved === 'open';
      d.addEventListener('toggle', (function (el, k) {
        return function () { write(k, el.open ? 'open' : 'closed'); };
      })(d, key));
    }
  }

  function init() {
    PANELS.forEach(wire);
    wireDetails();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
