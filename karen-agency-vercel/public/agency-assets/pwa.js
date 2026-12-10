/* pwa.js — Hace que el panel se pueda instalar como app (logo KS).
 * Registra el service worker y maneja los botones [data-install-app]:
 * en Chrome/Edge/Android abre el aviso de instalación; en iPhone/iPad explica cómo agregarla. */
(() => {
  'use strict';
  let deferred = null;
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const buttons = () => [...document.querySelectorAll('[data-install-app]')];
  const show = on => buttons().forEach(b => { b.hidden = !on; b.classList.toggle('hidden', !on); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {}));
  }
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; show(true); });
  window.addEventListener('appinstalled', () => { deferred = null; show(false); });

  function iosHelp() {
    const d = document.createElement('dialog');
    d.style.cssText = 'max-width:340px;border:1px solid rgba(255,255,255,.12);border-radius:18px;background:#0b1124;color:#eef0f8;padding:18px;font-family:inherit';
    d.innerHTML = `<h3 style="margin:0 0 8px">📲 Instalar Karen Studio</h3>
      <ol style="margin:0 0 12px 18px;padding:0;line-height:1.6;font-size:14px"><li>Tocá el botón <b>Compartir</b> (el cuadrado con la flecha) de Safari.</li><li>Elegí <b>Agregar a inicio</b>.</li><li>Tocá <b>Agregar</b>: el ícono de KS queda en tu pantalla.</li></ol>
      <button style="width:100%;padding:10px;border:0;border-radius:12px;background:#e11d89;color:#fff;font-weight:700">Entendido</button>`;
    d.querySelector('button').onclick = () => { d.close(); d.remove(); };
    document.body.appendChild(d);
    d.showModal();
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-install-app]');
    if (!b) return;
    e.preventDefault();
    if (deferred) { deferred.prompt(); await deferred.userChoice.catch(() => null); deferred = null; show(false); }
    else if (isIOS) iosHelp();
    else alert('Para instalarla: abrí el menú del navegador (⋮) y elegí "Instalar app" o "Agregar a la pantalla principal".');
  });

  document.addEventListener('DOMContentLoaded', () => show(!isStandalone() && isIOS));
})();
