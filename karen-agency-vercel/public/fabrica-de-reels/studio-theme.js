/*
 * Tema claro/oscuro de la Fábrica de Reels (mismo criterio que el panel: agency-assets/theme.js).
 * Guarda la elección en localStorage 'ks-theme' ('light' | 'dark'). Por defecto: oscuro.
 * Se carga en <head> sin defer para que no haya parpadeo. Cualquier [data-ks-theme-toggle] cambia el tema.
 */
(function () {
  var KEY = 'ks-theme';
  var root = document.documentElement;

  function saved() {
    try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch (_) { return 'dark'; }
  }

  function paint() {
    var light = root.getAttribute('data-theme') === 'light';
    var btns = document.querySelectorAll('[data-ks-theme-toggle]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('data-ic', light ? 'dark_mode' : 'light_mode');
      btns[i].setAttribute('data-tip', light ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro');
      btns[i].setAttribute('aria-label', light ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', light ? '#F8F9FF' : '#070D22');
  }

  function set(theme) {
    root.setAttribute('data-theme', theme);
    try { localStorage.setItem(KEY, theme); } catch (_) { /* sin almacenamiento: solo esta pestaña */ }
    paint();
  }

  root.setAttribute('data-theme', saved());
  paint();

  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest && e.target.closest('[data-ks-theme-toggle]');
    if (!el) return;
    e.preventDefault();
    set(root.getAttribute('data-theme') === 'light' ? 'dark' : 'light');
  });
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) { root.setAttribute('data-theme', saved()); paint(); }
  });
  document.addEventListener('DOMContentLoaded', paint);

  /* ── Modo de vista para pantallas anchas (34"): Dual vs Compacta ─────── */
  var LAYOUT_KEY = 'ks-studio-layout';
  function savedLayout() {
    try { return localStorage.getItem(LAYOUT_KEY) === 'compact' ? 'compact' : 'dual'; } catch (_) { return 'dual'; }
  }
  function paintLayout() {
    var mode = root.getAttribute('data-studio-layout') === 'compact' ? 'compact' : 'dual';
    var btns = document.querySelectorAll('[data-studio-layout-toggle]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('data-ic', mode === 'dual' ? 'view_column' : 'width_normal');
      btns[i].setAttribute('data-tip', mode === 'dual' ? 'Vista Dual activa · Clic para Vista Compacta' : 'Vista Compacta centrada · Clic para Vista Dual (34")');
      btns[i].setAttribute('aria-label', mode === 'dual' ? 'Cambiar a Vista Compacta centrada' : 'Cambiar a Vista Dual de 3 columnas');
    }
  }
  function ensureDualRightTab() {
    if (root.getAttribute('data-studio-layout') !== 'dual' || window.innerWidth < 1700) return;
    var tl = document.getElementById('timelineCard');
    if (tl && tl.tagName === 'DETAILS' && !tl.open) tl.open = true;
    var rightIds = ['scriptsCard', 'designCard', 'exportCard'];
    var hasRight = rightIds.some(function (id) {
      var el = document.getElementById(id);
      return el && el.classList.contains('is-active');
    });
    if (!hasRight) {
      var btn = document.querySelector('.ws-step-btn[data-ws-target="scriptsCard"]');
      if (btn) btn.click();
    }
  }
  function setLayout(mode) {
    var next = mode === 'compact' ? 'compact' : 'dual';
    root.setAttribute('data-studio-layout', next);
    try { localStorage.setItem(LAYOUT_KEY, next); } catch (_) { /* sin almacenamiento */ }
    paintLayout();
    ensureDualRightTab();
  }

  root.setAttribute('data-studio-layout', savedLayout());
  paintLayout();

  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest && e.target.closest('[data-studio-layout-toggle]');
    if (!el) return;
    e.preventDefault();
    setLayout(root.getAttribute('data-studio-layout') === 'dual' ? 'compact' : 'dual');
  });
  window.addEventListener('storage', function (e) {
    if (e.key === LAYOUT_KEY) { root.setAttribute('data-studio-layout', savedLayout()); paintLayout(); ensureDualRightTab(); }
  });
  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(ensureDualRightTab, 120);
  });
  document.addEventListener('DOMContentLoaded', function () {
    paintLayout();
    setTimeout(ensureDualRightTab, 0);
  });
})();
