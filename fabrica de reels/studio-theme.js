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
})();
