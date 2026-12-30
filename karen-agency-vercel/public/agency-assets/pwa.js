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

  const hasSW = 'serviceWorker' in navigator && location.protocol !== 'file:';
  if (hasSW) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
      // Le pasa al service worker los archivos que esta página ya cargó, para que queden
      // guardados y la app abra sin datos desde la primera vez.
      navigator.serviceWorker.ready.then(reg => {
        const urls = performance.getEntriesByType('resource').map(e => e.name)
          .filter(u => /\/(agency-assets|icons)\/|fonts\.(googleapis|gstatic)\.com/.test(u) && !/\.(mp4|webm|mov|mp3|wav|ogg|m4a)(\?|$)/i.test(u));
        if (reg.active && urls.length) reg.active.postMessage({ type: 'ks-cache-urls', urls });
      }).catch(() => {});
    });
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

  // ── App Android: versión instalada y aviso de versión nueva ──
  // La APK abre la web con ?ksApk=<versionCode>&ksApkName=<versionName> (LauncherActivity).
  // Se guarda, se limpia de la URL y se compara con /downloads/version.json
  // (lo genera scripts/apk-android.sh en cada APK nueva).
  const APK_KEY = 'ks_apk_version';
  function apkInstalada() {
    try {
      const q = new URLSearchParams(location.search);
      const code = parseInt(q.get('ksApk') || '', 10);
      if (code > 0) {
        const info = { code, name: String(q.get('ksApkName') || '').slice(0, 20), fresh: true };
        localStorage.setItem(APK_KEY, JSON.stringify({ code: info.code, name: info.name }));
        q.delete('ksApk'); q.delete('ksApkName');
        const s = q.toString();
        history.replaceState(history.state, '', location.pathname + (s ? '?' + s : '') + location.hash);
        return info;
      }
      const saved = JSON.parse(localStorage.getItem(APK_KEY) || 'null');
      return saved && saved.code > 0 ? saved : null;
    } catch (_) { return null; }
  }
  const apk = apkInstalada();
  window.ksAndroidApp = apk ? { versionCode: apk.code, versionName: apk.name } : null;

  async function avisoApkNueva() {
    // Solo dentro de la app (la guardada en localStorage también la ve Chrome común).
    if (!apk || !(apk.fresh || isStandalone())) return;
    let latest = null;
    try {
      const r = await fetch('/downloads/version.json', { cache: 'no-store' });
      if (r.ok) latest = await r.json();
    } catch (_) {}
    if (!latest || !(Number(latest.versionCode) > apk.code)) return;
    const cerradoKey = 'ks_apk_aviso_cerrado_' + latest.versionCode;
    try { if (sessionStorage.getItem(cerradoKey)) return; } catch (_) {}
    if (document.getElementById('ksApkUpdate')) return;
    const href = /^\/downloads\/[\w.-]+\.apk(\?v=\d+)?$/.test(String(latest.url || '')) ? latest.url : '/downloads/karen-studio.apk';
    const bar = document.createElement('div');
    bar.id = 'ksApkUpdate';
    bar.setAttribute('role', 'status');
    bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:2147483000;display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:16px;background:#0b1124;color:#eef0f8;border:1px solid rgba(225,29,137,.55);box-shadow:0 14px 40px rgba(0,0,0,.5);font-size:13.5px;line-height:1.35;';
    const txt = document.createElement('div');
    txt.style.flex = '1';
    txt.innerHTML = '<b>Hay una versión nueva, actualizá.</b><br><span style="color:#aeb7d1;font-size:12px;"></span>';
    txt.querySelector('span').textContent = 'Tenés la ' + (apk.name || apk.code) + ', la nueva es la ' + (latest.versionName || latest.versionCode) + '.';
    const a = document.createElement('a');
    a.href = href;
    a.setAttribute('download', 'karen-studio.apk');
    a.textContent = 'Actualizar';
    a.style.cssText = 'padding:9px 14px;border-radius:12px;background:#e11d89;color:#fff;font-weight:700;text-decoration:none;white-space:nowrap;';
    const x = document.createElement('button');
    x.type = 'button';
    x.setAttribute('aria-label', 'Cerrar aviso');
    x.textContent = '✕';
    x.style.cssText = 'background:rgba(255,255,255,.08);color:#eef0f8;border:0;border-radius:999px;width:30px;height:30px;cursor:pointer;flex:none;';
    x.addEventListener('click', () => { try { sessionStorage.setItem(cerradoKey, '1'); } catch (_) {} bar.remove(); });
    bar.append(txt, a, x);
    document.body.appendChild(bar);
  }

  // ── Modo sin conexión: aviso arriba cuando se ven datos guardados ──
  let offlineDesde = null; // fecha de la copia más vieja que se mostró
  function barraOffline() {
    let bar = document.getElementById('ksOfflineBar');
    const online = navigator.onLine && offlineDesde === null;
    if (online) { if (bar) bar.remove(); return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'ksOfflineBar';
      bar.setAttribute('role', 'status');
      bar.style.cssText = 'position:fixed;top:calc(8px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);z-index:2147483001;max-width:calc(100vw - 24px);display:flex;align-items:center;gap:8px;padding:7px 12px;border-radius:999px;background:#2a1f05;color:#f5d08a;border:1px solid rgba(245,208,138,.35);font-size:12.5px;box-shadow:0 8px 24px rgba(0,0,0,.4);';
      document.body.appendChild(bar);
    }
    let txt = 'Sin conexión';
    if (offlineDesde) {
      const min = Math.max(1, Math.round((Date.now() - offlineDesde) / 60000));
      txt += ' · datos guardados de hace ' + (min < 60 ? min + ' min' : min < 2880 ? Math.round(min / 60) + ' h' : Math.round(min / 1440) + ' días');
    } else if (offlineDesde === 0) txt += ' · algunos datos no están guardados';
    bar.textContent = txt;
    if (navigator.onLine && offlineDesde !== null) {
      // Hay red en el teléfono pero la nube no respondió (señal débil) o ya volvió la conexión.
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = volvioRed ? 'Actualizar' : 'Reintentar';
      b.style.cssText = 'border:0;border-radius:999px;padding:4px 10px;background:#e11d89;color:#fff;font-weight:700;cursor:pointer;';
      b.addEventListener('click', () => location.reload());
      if (volvioRed) bar.textContent = 'Volvió la conexión';
      bar.appendChild(b);
    }
  }
  if (hasSW) {
    navigator.serviceWorker.addEventListener('message', ev => {
      const m = ev.data || {};
      if (m.type !== 'ks-offline-data') return;
      const t = Number(m.savedAt) || 0;
      offlineDesde = offlineDesde === null ? t : (t && offlineDesde ? Math.min(offlineDesde, t) : (offlineDesde || t));
      if (document.body) barraOffline();
    });
  }
  let volvioRed = false;
  window.addEventListener('offline', () => { volvioRed = false; barraOffline(); });
  window.addEventListener('online', () => { volvioRed = true; barraOffline(); });

  // Al cerrar sesión se borran los datos guardados de ese usuario.
  function engancharCierreSesion() {
    const auth = window.KarenAuth;
    if (!auth || typeof auth.clearSession !== 'function' || auth.__ksOfflineHook) return;
    const orig = auth.clearSession;
    auth.clearSession = function (...args) {
      try { navigator.serviceWorker?.controller?.postMessage({ type: 'ks-clear-user-data' }); } catch (_) {}
      return orig.apply(this, args);
    };
    auth.__ksOfflineHook = true;
  }

  const alCargar = () => { show(!isStandalone() && isIOS); avisoApkNueva(); engancharCierreSesion(); if (!navigator.onLine) barraOffline(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', alCargar);
  else alCargar();
})();
