// Efectos de carga y protección contra cierres accidentales para toda la app (admin, cliente y Fábrica):
// · Al tocar un botón, si dispara pedidos al servidor, el botón muestra "cargando" y evita doble clic.
// · Una barra fina arriba indica que algo se está cargando o al cambiar de sección.
// · Para procesos largos o críticos (importar álbumes, Drive, subir archivos, sincronizar, borrar en lote,
//   publicar, generar con IA, renderizar, etc.) o cualquier acción del usuario que tarde >1,5 s, muestra
//   un cartel bloqueante claro con "No cierres ni recargues esta pestaña" y activa confirmación al cerrar.
(function () {
  if (window.__ksLoading) return;
  window.__ksLoading = true;

  // Estilos propios de respaldo para que funcione también dentro de la Fábrica u otras páginas sin styles.css
  function injectFallbackStyles() {
    if (document.getElementById('ksLoadingInlineStyle')) return;
    const s = document.createElement('style');
    s.id = 'ksLoadingInlineStyle';
    s.textContent = `
      .ks-topbar{position:fixed;top:0;left:0;right:0;height:3px;z-index:99999;pointer-events:none;opacity:0;transition:opacity .2s;background:linear-gradient(90deg,transparent,#d4af37,#f5d77a,#d4af37,transparent);background-size:50% 100%;background-repeat:no-repeat}
      .ks-topbar.on{opacity:1;animation:ks-topbar-move 1s linear infinite}
      @keyframes ks-topbar-move{from{background-position:-50% 0}to{background-position:150% 0}}
      .ks-busy{position:relative;pointer-events:none;cursor:progress;opacity:.8}
      .ks-busy::after{content:'';display:inline-block;width:12px;height:12px;margin-left:8px;vertical-align:-2px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:ks-spin .7s linear infinite;flex:0 0 auto}
      @keyframes ks-spin{to{transform:rotate(360deg)}}
      .ks-wait-overlay{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(6,9,18,.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);opacity:0;pointer-events:none;transition:opacity .2s ease}
      .ks-wait-overlay.on{opacity:1;pointer-events:auto}
      .ks-wait-card{width:min(440px,94vw);background:linear-gradient(165deg,#131927,#0b0f19);border:1px solid rgba(245,185,66,.35);border-radius:20px;padding:26px 24px;text-align:center;box-shadow:0 26px 80px rgba(0,0,0,.65);color:#f8fafc;font-family:'Plus Jakarta Sans',system-ui,sans-serif}
      .ks-wait-ring{width:46px;height:46px;margin:0 auto 14px;border-radius:50%;border:3.5px solid rgba(245,185,66,.2);border-top-color:#f5b942;animation:ks-spin .85s linear infinite}
      .ks-wait-title{font-size:16px;font-weight:800;line-height:1.3;margin:0 0 6px;color:#fff}
      .ks-wait-detail{font-size:12.8px;color:#cbd5e1;line-height:1.45;margin:0 0 14px}
      .ks-wait-warn{display:flex;align-items:center;justify-content:center;gap:7px;padding:9px 12px;border-radius:12px;background:rgba(245,158,11,.14);border:1px solid rgba(245,185,66,.38);color:#fde68a;font-size:12px;font-weight:700;line-height:1.35}
      .ks-wait-elapsed{margin-top:10px;font-size:11px;color:#94a3b8}
    `;
    (document.head || document.documentElement).appendChild(s);
  }
  injectFallbackStyles();

  const bar = document.createElement('div');
  bar.className = 'ks-topbar';

  const overlay = document.createElement('div');
  overlay.className = 'ks-wait-overlay';
  overlay.setAttribute('role', 'alertdialog');
  overlay.setAttribute('aria-live', 'assertive');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="ks-wait-card">
      <div class="ks-wait-ring" aria-hidden="true"></div>
      <div class="ks-wait-title" id="ksWaitTitle">Procesando tu solicitud…</div>
      <div class="ks-wait-detail" id="ksWaitDetail">Estamos trabajando en esto. Puede tardar unos segundos.</div>
      <div class="ks-wait-warn" id="ksWaitWarn">⚠️ Por favor, no cierres ni recargues esta pestaña hasta que termine.</div>
      <div class="ks-wait-elapsed" id="ksWaitElapsed"></div>
    </div>
  `;

  const mountUI = () => {
    if (!document.body) return;
    if (!bar.isConnected) document.body.appendChild(bar);
    if (!overlay.isConnected) document.body.appendChild(overlay);
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', mountUI) : mountUI();

  let active = 0, barTimer = null, navTimer = null;
  let overlayDepth = 0;
  let overlayStartedAt = 0;
  let elapsedTimer = null;
  let beforeUnloadBound = false;

  const onBeforeUnload = (e) => {
    if (overlayDepth <= 0) return;
    e.preventDefault();
    e.returnValue = 'Hay una operación en curso. Si salís o recargás ahora, puede cortarse.';
    return e.returnValue;
  };
  function setUnloadGuard(on) {
    if (on && !beforeUnloadBound) {
      window.addEventListener('beforeunload', onBeforeUnload);
      beforeUnloadBound = true;
    } else if (!on && beforeUnloadBound) {
      window.removeEventListener('beforeunload', onBeforeUnload);
      beforeUnloadBound = false;
    }
  }

  function updateElapsed() {
    const el = overlay.querySelector('#ksWaitElapsed');
    if (!el || overlayDepth <= 0) return;
    const sec = Math.max(0, Math.floor((Date.now() - overlayStartedAt) / 1000));
    el.textContent = sec >= 4 ? `Lleva ${sec} s · Seguimos procesando…` : '';
  }

  function showOverlay(opts = {}) {
    mountUI();
    const {
      title = 'Procesando tu solicitud…',
      detail = 'Estamos guardando los cambios. Puede tardar unos segundos.',
      warn = '⚠️ Por favor, no cierres ni recargues esta pestaña hasta que termine.'
    } = typeof opts === 'string' ? { title: opts } : (opts || {});
    const tEl = overlay.querySelector('#ksWaitTitle');
    const dEl = overlay.querySelector('#ksWaitDetail');
    const wEl = overlay.querySelector('#ksWaitWarn');
    if (tEl && title) tEl.textContent = title;
    if (dEl && detail) dEl.textContent = detail;
    if (wEl && warn) wEl.textContent = warn;
    if (overlayDepth === 0) {
      overlayStartedAt = Date.now();
      clearInterval(elapsedTimer);
      elapsedTimer = setInterval(updateElapsed, 1000);
      updateElapsed();
      setUnloadGuard(true);
    }
    overlayDepth++;
    overlay.classList.add('on');
    barOn();
  }

  function updateOverlay(opts = {}) {
    if (!overlay.isConnected) return;
    const tEl = overlay.querySelector('#ksWaitTitle');
    const dEl = overlay.querySelector('#ksWaitDetail');
    const wEl = overlay.querySelector('#ksWaitWarn');
    if (tEl && opts.title) tEl.textContent = opts.title;
    if (dEl && opts.detail) dEl.textContent = opts.detail;
    if (wEl && opts.warn) wEl.textContent = opts.warn;
  }

  function hideOverlay(force = false) {
    overlayDepth = force ? 0 : Math.max(0, overlayDepth - 1);
    if (overlayDepth === 0) {
      overlay.classList.remove('on');
      clearInterval(elapsedTimer);
      elapsedTimer = null;
      const el = overlay.querySelector('#ksWaitElapsed');
      if (el) el.textContent = '';
      setUnloadGuard(false);
      barOff();
    }
  }

  function barOn() { clearTimeout(barTimer); barTimer = setTimeout(() => bar.classList.add('on'), 120); }
  function barOff() { if (active > 0 || overlayDepth > 0) return; clearTimeout(barTimer); bar.classList.remove('on'); }

  let lastClick = { at: 0, el: null };
  const busyCount = new WeakMap();
  function setBusy(el, delta) {
    if (!el) return;
    const n = Math.max(0, (busyCount.get(el) || 0) + delta);
    busyCount.set(el, n);
    if (n > 0) { el.classList.add('ks-busy'); el.setAttribute('aria-busy', 'true'); }
    else { el.classList.remove('ks-busy'); el.removeAttribute('aria-busy'); }
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('button, a.btn, .btn, .menu-item, [role="button"], [data-tab], [data-goto-id], .ks-drawer-link, .nav-link');
    if (!el) return;
    if (el.classList.contains('ks-busy')) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    lastClick = { at: Date.now(), el };
    if (el.matches('[data-tab], [data-goto-id], .ks-drawer-link, .nav-link, .tab-btn, .seg-btn')) {
      bar.classList.add('on');
      clearTimeout(navTimer);
      navTimer = setTimeout(() => barOff(), 450);
    }
  }, true);

  // Mensajes claros por tipo de operación lenta/crítica
  const BACKGROUND_RE = /\/(notifications|bot-activity|health|status|team-chat|agency-prospects\/runs|remote-queue|cloudinary-config|media-proxy)(\?|$)/i;
  const SLOW_RULES = [
    [/import-google-photos|google-photos\/album/i, { title: 'Leyendo álbum de Google Fotos…', detail: 'Estamos revisando las fotos, videos y buscando duplicados en otros álbumes.' }],
    [/google-photos-sync/i, { title: 'Sincronizando álbumes de Google Fotos…', detail: 'Buscando fotos nuevas y verificando duplicados.' }],
    [/import-drive|drive-sync|drive\/(organize|cleanup)/i, { title: 'Procesando Google Drive…', detail: 'Trayendo y organizando tus archivos.' }],
    [/remove-duplicates/i, { title: 'Eliminando fotos duplicadas…', detail: 'Conservamos una copia y todo lo que ya fue usado en publicaciones.' }],
    [/uploads\/bulk/i, { title: 'Actualizando archivos seleccionados…', detail: 'Aplicando cambios en lote de forma segura.' }],
    [/sync\/(import|export)/i, { title: 'Sincronizando tu PC con la nube…', detail: 'Manteniendo al día todos los clientes y materiales.' }],
    [/\/(upload|save-production)(\?|$)/i, { title: 'Subiendo y guardando material…', detail: 'No cierres la pestaña hasta confirmar que quedó guardado.' }],
    [/(publish|publish-bot|publish-now|tiktok\/publish)/i, { title: 'Publicando contenido…', detail: 'Enviando la publicación a tus redes.' }],
    [/(auto-produce|avatar\/generate|generate|render|story-director|carousel|clone|voiceover)/i, { title: 'Generando contenido con IA…', detail: 'Esto puede tardar unos momentos según la cantidad de piezas.' }],
    [/(cleanup|connect|disconnect|authorize)/i, { title: 'Actualizando configuración…', detail: 'Guardando los cambios de forma segura.' }]
  ];

  function classifyRequest(url, method) {
    const u = String(url || '');
    if (BACKGROUND_RE.test(u)) return null;
    if (/\/api\/agency\/admin\/overview(\?|$)/i.test(u)) return null;
    for (const [re, meta] of SLOW_RULES) {
      if (re.test(u)) return { immediate: true, ...meta };
    }
    const m = String(method || 'GET').toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(m)) {
      return { immediate: false, title: 'Guardando cambios…', detail: 'Estamos esperando la confirmación del servidor.' };
    }
    return { immediate: false, title: 'Cargando información…', detail: 'Esto está tardando un poquito más de lo habitual.' };
  }

  const origFetch = window.fetch.bind(window);
  window.fetch = function (...args) {
    const reqUrl = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
    const reqMethod = (args[1]?.method || (typeof args[0] === 'object' ? args[0]?.method : '') || 'GET');
    const userTriggered = Date.now() - lastClick.at < 1500;
    const isApi = /\/api\//.test(reqUrl);
    if (!userTriggered || !isApi) return origFetch(...args);

    const el = lastClick.el && lastClick.el.isConnected ? lastClick.el : null;
    const info = classifyRequest(reqUrl, reqMethod);
    let shownOverlay = false;
    let overlayTimer = null;

    if (info && !window.__ksSkipAutoOverlay) {
      const delay = info.immediate ? 180 : 1500;
      overlayTimer = setTimeout(() => {
        shownOverlay = true;
        showOverlay(info);
      }, delay);
    }

    active++; barOn(); setBusy(el, +1);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(overlayTimer);
      if (shownOverlay) hideOverlay();
      active--; setBusy(el, -1); barOff();
    };
    const safety = setTimeout(finish, 120_000);
    return origFetch(...args).finally(() => { clearTimeout(safety); finish(); });
  };

  window.KSLoading = {
    wrap(el, promise) {
      active++; barOn(); setBusy(el, +1);
      return Promise.resolve(promise).finally(() => { active--; setBusy(el, -1); barOff(); });
    },
    bar(on) { on ? barOn() : barOff(); },
    show: showOverlay,
    update: updateOverlay,
    hide: hideOverlay,
    async withOverlay(opts, fnOrPromise) {
      showOverlay(opts);
      const prevSkip = window.__ksSkipAutoOverlay;
      window.__ksSkipAutoOverlay = true;
      try {
        const res = typeof fnOrPromise === 'function' ? fnOrPromise() : fnOrPromise;
        return await res;
      } finally {
        window.__ksSkipAutoOverlay = prevSkip;
        hideOverlay();
      }
    }
  };
})();
