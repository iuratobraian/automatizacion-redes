/* theme.js — Tema claro / oscuro de todo el sitio.
 * Va en el <head> (antes de dibujar) para que no se vea un parpadeo del otro tema.
 * Guarda la elección en localStorage ('ks-theme': 'light' | 'dark'). Por defecto: oscuro.
 * Cualquier elemento con [data-ks-theme-toggle] cambia el tema al tocarlo.
 * Siempre se agrega un botón flotante; se oculta por CSS cuando el panel dibuja el suyo en la barra de arriba.
 */
(function () {
  'use strict';
  var KEY = 'ks-theme';
  var root = document.documentElement;
  function saved() { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch (e) { return 'dark'; } }
  function paint() {
    var t = root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'light' ? '#F8F9FF' : '#070b18');
    var btns = document.querySelectorAll('[data-ks-theme-toggle]');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      b.setAttribute('aria-label', t === 'light' ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro');
      b.setAttribute('title', b.getAttribute('aria-label'));
      b.textContent = t === 'light' ? '☾' : '☀';
    }
  }
  function set(t) {
    root.setAttribute('data-theme', t);
    try { localStorage.setItem(KEY, t); } catch (e) { /* sin almacenamiento */ }
    paint();
  }
  root.setAttribute('data-theme', saved());
  paint();
  window.ksTheme = {
    get: function () { return root.getAttribute('data-theme'); },
    set: set,
    toggle: function () { set(root.getAttribute('data-theme') === 'light' ? 'dark' : 'light'); },
    paint: paint
  };
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest && e.target.closest('[data-ks-theme-toggle]');
    if (!el) return;
    e.preventDefault();
    window.ksTheme.toggle();
  });
  window.addEventListener('storage', function (e) { if (e.key === KEY) { root.setAttribute('data-theme', saved()); paint(); } });
  function mount() {
    if (!document.querySelector('.ks-theme-float')) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ks-theme-toggle ks-theme-float';
      b.setAttribute('data-ks-theme-toggle', '');
      document.body.appendChild(b);
    }
    paint();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
