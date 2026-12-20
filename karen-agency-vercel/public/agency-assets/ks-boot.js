/* ks-boot.js — Pantalla de carga KS al abrir el panel (admin o cliente).
 * Tapa la página hasta que la pantalla nueva está lista, así no se ve un instante la versión vieja.
 * Se carga en el <head>. Se quita sola cuando: el panel nuevo ya se dibujó, aparece la pantalla de
 * entrar (login), o pasan 10 segundos (por seguridad, nunca queda trabada).
 */
(function () {
  'use strict';
  if (window.ksBootDone) return;
  var root = document.documentElement;
  root.classList.add('ks-booting');
  var css = document.createElement('style');
  css.textContent =
    'html.ks-booting body{visibility:hidden!important}' +
    '#ksBoot{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:var(--ks-ground);transition:opacity .35s ease}' +
    '#ksBoot.out{opacity:0;pointer-events:none}' +
    '#ksBoot .r{position:relative;width:120px;height:120px;display:flex;align-items:center;justify-content:center}' +
    '#ksBoot .r:before{content:"";position:absolute;inset:0;border-radius:50%;border:3px solid rgba(245,185,66,.15);border-top-color:#f5b942;border-right-color:#e11d89;animation:ksbspin 1s linear infinite}' +
    '#ksBoot img{width:70px;height:auto;animation:ksbpulse 1.6s ease-in-out infinite}' +
    '#ksBoot span{font:600 12px/1 system-ui,sans-serif;letter-spacing:.25em;color:var(--ks-gold-strong)}' +
    '@keyframes ksbspin{to{transform:rotate(360deg)}}@keyframes ksbpulse{50%{transform:scale(1.07);filter:drop-shadow(0 0 14px rgba(245,185,66,.55))}}' +
    '@media (prefers-reduced-motion:reduce){#ksBoot .r:before,#ksBoot img{animation:none}}';
  root.appendChild(css);
  var box = document.createElement('div');
  box.id = 'ksBoot';
  box.setAttribute('role', 'status');
  box.setAttribute('aria-label', 'Cargando');
  box.innerHTML = '<div class="r"><img src="/agency-assets/karen-ks-logo.webp" alt="KS"></div><span>CARGANDO</span>';
  root.appendChild(box);

  var done = false;
  window.ksBootDone = function () {
    if (done) return;
    done = true;
    root.classList.remove('ks-booting');
    box.classList.add('out');
    setTimeout(function () { box.remove(); }, 400);
  };
  var visible = function (id) { var el = document.getElementById(id); return el && !el.classList.contains('hidden') && el.offsetParent !== null; };
  var shown = function (id) { var el = document.getElementById(id); return el && !el.classList.contains('hidden'); };
  var t0 = Date.now();
  var timer = setInterval(function () {
    if (done) return clearInterval(timer);
    var ready =
      document.body && (
        document.body.classList.contains('ksc-on') ||                 // portal del cliente dibujado
        (document.getElementById('ksdScreen') && document.getElementById('ksdScreen').children.length && window.__ksOverviewState) || // admin con datos
        shown('authSection') || shown('adminAuthSection')             // pantalla de entrar
      );
    if (ready || Date.now() - t0 > 10000) { clearInterval(timer); setTimeout(window.ksBootDone, 120); }
  }, 120);
})();
