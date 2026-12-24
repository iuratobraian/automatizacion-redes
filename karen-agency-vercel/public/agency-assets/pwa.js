/* pwa.js — Hace que el panel se pueda instalar como app (logo KS).
 * Registra el service worker, maneja los botones [data-install-app] y muestra
 * una guía paso a paso al descargar el APK de Android (aviso de orígenes desconocidos). */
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

  function makeDialog(innerHtml) {
    const existing = document.getElementById('ksInstallGuideDialog');
    if (existing) existing.remove();
    const d = document.createElement('dialog');
    d.id = 'ksInstallGuideDialog';
    d.setAttribute('closedby', 'any');
    d.style.cssText = [
      'width:min(92vw,390px)',
      'border:1px solid rgba(255,255,255,.14)',
      'border-radius:20px',
      'background:#0b1124',
      'color:#eef0f8',
      'padding:20px',
      'font-family:inherit',
      'box-shadow:0 24px 60px rgba(0,0,0,.55)'
    ].join(';');
    d.innerHTML = innerHtml;
    const close = () => { try { d.close(); } catch (_) {} d.remove(); };
    d.querySelectorAll('[data-ks-close]').forEach(btn => btn.addEventListener('click', close));
    d.addEventListener('click', ev => { if (ev.target === d) close(); });
    document.body.appendChild(d);
    if (!document.getElementById('ksInstallGuideStyle')) {
      const st = document.createElement('style');
      st.id = 'ksInstallGuideStyle';
      st.textContent = '#ksInstallGuideDialog::backdrop{background:rgba(4,7,18,.72);backdrop-filter:blur(4px);}';
      document.head.appendChild(st);
    }
    d.showModal();
    return d;
  }

  function iosHelp(fromApkLink) {
    const note = fromApkLink
      ? '<p style="margin:0 0 10px;font-size:13px;color:#f5d08a;line-height:1.45;">El archivo <b>.apk</b> es solo para Android. En iPhone o iPad podés instalar la app igual desde Safari:</p>'
      : '';
    makeDialog(`
      <h3 style="margin:0 0 8px;font-size:18px;">📲 Instalar Karen Studio</h3>
      ${note}
      <ol style="margin:0 0 14px 18px;padding:0;line-height:1.65;font-size:14px;color:#d6dced;">
        <li>Tocá el botón <b>Compartir</b> (el cuadrado con la flecha) de Safari.</li>
        <li>Elegí <b>Agregar a inicio</b>.</li>
        <li>Tocá <b>Agregar</b>: el ícono de KS queda en tu pantalla.</li>
      </ol>
      <button type="button" data-ks-close style="width:100%;padding:11px;border:0;border-radius:12px;background:#e11d89;color:#fff;font-weight:700;cursor:pointer;">Entendido</button>
    `);
  }

  function apkInstallHelp(href) {
    const safeHref = String(href || '/downloads/karen-studio.apk');
    makeDialog(`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;">
        <h3 style="margin:0;font-size:18px;">📲 Cómo instalar la app</h3>
        <button type="button" data-ks-close aria-label="Cerrar" style="background:rgba(255,255,255,.08);color:#eef0f8;border:0;border-radius:999px;width:30px;height:30px;cursor:pointer;font-size:14px;">✕</button>
      </div>
      <p style="margin:0 0 12px;font-size:13.5px;color:#9de6be;line-height:1.45;">
        <b>La descarga de karen-studio.apk comenzó.</b> Seguí estos pasos cuando termine:
      </p>
      <ol style="margin:0 0 12px 18px;padding:0;line-height:1.6;font-size:13.5px;color:#e3e7f3;">
        <li style="margin-bottom:6px;">Tocá el archivo <b>karen-studio.apk</b> en tus notificaciones o en la carpeta <b>Descargas</b>.</li>
        <li style="margin-bottom:6px;">Si Android muestra el aviso de <b>«orígenes desconocidos»</b> o <b>«No se pueden instalar apps desconocidas»</b>, tocá <b>Configuración</b>.</li>
        <li style="margin-bottom:6px;">Activá <b>«Permitir desde esta fuente»</b> y volvé atrás.</li>
        <li>Tocá <b>Instalar</b> y luego <b>Abrir</b>. ¡Listo!</li>
      </ol>
      <div style="margin:0 0 14px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);font-size:12px;color:#aeb7d1;line-height:1.45;">
        🔒 Es seguro: el archivo está firmado oficialmente por <b>Karen Studio</b>. Próximamente también en Google Play.
      </div>
      <div style="display:flex;gap:8px;">
        <a href="${safeHref}" download="karen-studio.apk" style="flex:1;text-align:center;text-decoration:none;padding:11px;border-radius:12px;background:rgba(255,255,255,.09);color:#eef0f8;font-weight:600;font-size:13.5px;">Descargar de nuevo</a>
        <button type="button" data-ks-close style="flex:1;padding:11px;border:0;border-radius:12px;background:#e11d89;color:#fff;font-weight:700;font-size:13.5px;cursor:pointer;">Entendido</button>
      </div>
    `);
  }

  document.addEventListener('click', async e => {
    const apkLink = e.target.closest('a[href$=".apk"], a[href*=".apk?"]');
    if (apkLink) {
      const href = apkLink.getAttribute('href') || '/downloads/karen-studio.apk';
      if (isIOS) {
        e.preventDefault();
        iosHelp(true);
      } else {
        // Dejamos que el navegador inicie la descarga nativa del <a download>
        // y abrimos la guía al instante para el aviso de orígenes desconocidos.
        if (!apkLink.closest('#ksInstallGuideDialog')) {
          setTimeout(() => apkInstallHelp(href), 60);
        }
      }
      return;
    }

    const b = e.target.closest('[data-install-app]');
    if (!b) return;
    e.preventDefault();
    if (deferred) { deferred.prompt(); await deferred.userChoice.catch(() => null); deferred = null; show(false); }
    else if (isIOS) iosHelp(false);
    else alert('Para instalarla: abrí el menú del navegador (⋮) y elegí "Instalar app" o "Agregar a la pantalla principal".');
  });

  document.addEventListener('DOMContentLoaded', () => show(!isStandalone() && isIOS));
})();
