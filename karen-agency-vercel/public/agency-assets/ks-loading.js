// Efectos de carga para toda la app (admin y cliente), sin tocar cada botón uno por uno:
// · Al tocar un botón, si dispara pedidos al servidor, el botón muestra "cargando" hasta que terminen
//   (y no se puede tocar dos veces).
// · Una barra fina arriba de la pantalla indica que algo se está cargando o al cambiar de sección.
// Los pedidos automáticos de fondo (refrescos periódicos) no muestran nada, para no molestar.
(function () {
  if (window.__ksLoading) return;
  window.__ksLoading = true;

  const bar = document.createElement('div');
  bar.className = 'ks-topbar';
  const mountBar = () => document.body && !bar.isConnected && document.body.appendChild(bar);
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', mountBar) : mountBar();

  let active = 0, barTimer = null, navTimer = null;
  function barOn() { clearTimeout(barTimer); barTimer = setTimeout(() => bar.classList.add('on'), 150); }
  function barOff() { if (active > 0) return; clearTimeout(barTimer); bar.classList.remove('on'); }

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
    // Cambio de sección: barra corta aunque no haya pedidos
    if (el.matches('[data-tab], [data-goto-id], .ks-drawer-link, .nav-link, .tab-btn, .seg-btn')) {
      bar.classList.add('on');
      clearTimeout(navTimer);
      navTimer = setTimeout(() => barOff(), 450);
    }
  }, true);

  const origFetch = window.fetch.bind(window);
  window.fetch = function (...args) {
    const userTriggered = Date.now() - lastClick.at < 1500;
    if (!userTriggered) return origFetch(...args);
    const el = lastClick.el && lastClick.el.isConnected ? lastClick.el : null;
    active++; barOn(); setBusy(el, +1);
    let done = false;
    const finish = () => { if (done) return; done = true; active--; setBusy(el, -1); barOff(); };
    const safety = setTimeout(finish, 120_000); // nunca queda trabado para siempre
    return origFetch(...args).finally(() => { clearTimeout(safety); finish(); });
  };

  // Para usar a mano en procesos largos que no son pedidos: KSLoading.wrap(boton, promesa)
  window.KSLoading = {
    wrap(el, promise) { active++; barOn(); setBusy(el, +1); return Promise.resolve(promise).finally(() => { active--; setBusy(el, -1); barOff(); }); },
    bar(on) { on ? bar.classList.add('on') : barOff(); }
  };
})();
