/* Importador de escenas Jitter/Lottie -> widgets nativos Motion Studio. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const toast = msg => window.__reelsToast ? window.__reelsToast(msg) : console.log(msg);
  const slug = s => String(s || 'widget').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36);
  function analyze(json, filename) {
    const layers = Array.isArray(json.layers) ? json.layers : [];
    const assets = Array.isArray(json.assets) ? json.assets : [];
    const seconds = Number(json.fr) > 0 ? Math.max(.5, (Number(json.op) - Number(json.ip || 0)) / Number(json.fr)) : 3;
    const layerTypes = layers.reduce((acc, layer) => { acc[layer.ty] = (acc[layer.ty] || 0) + 1; return acc; }, {});
    return { id: `external-${slug(filename.replace(/\.json$/i, '')) || Date.now().toString(36)}`, label: `${filename.replace(/\.json$/i, '')} · Motion widget`, icon: '🧩', category: 'Importados · Jitter/Lottie', desc: `${layers.length} capas · ${assets.length} assets · ${seconds.toFixed(1)} s`, defaultDur: Math.min(8, seconds), defaultX: .5, defaultY: .42, defaultScale: .92, defaults: { title: '¿Cómo funciona?', subtitle: 'Te explico en un mensaje', value: 'QUIERO INFO', badge: 'MENSAJE NUEVO', theme: 'dark' }, externalWidget: { source: filename, width: json.w, height: json.h, fps: json.fr, duration: seconds, layers: layers.length, assets: assets.length, layerTypes } };
  }
  function register(spec, addNow = true) {
    const widget = window.DynamicFX?.registerWidget?.(spec);
    if (!widget) return toast('El motor Motion Studio todavía no está disponible.');
    try { const saved = JSON.parse(localStorage.getItem('reels-motion-widgets-v1') || '[]'); localStorage.setItem('reels-motion-widgets-v1', JSON.stringify([...saved.filter(x => x.id !== widget.id), widget].slice(-30))); } catch {}
    if (addNow) window.ReelsFactory?.addMotionWidget?.(widget.id);
    toast(`🧩 Widget agregado: ${widget.label}`);
    return widget;
  }
  function install() {
    const btn = $('importMotionJsonBtn'), input = $('motionJsonFile');
    if (!btn || !input) return;
    window.DynamicFX?.registerWidget?.({ id: 'mensaje-iphone', label: 'Mensaje iPhone · Jitter', icon: '📱', category: 'Importados · Jitter/Lottie', desc: 'Widget nativo basado en mensaje iphone.json · 6 capas · 17 assets', defaultDur: 3, defaultX: .5, defaultY: .42, defaultScale: .92, externalWidget: { source: 'mensaje iphone.json', width: 1080, height: 312, fps: 60, duration: 3, layers: 6, assets: 17 } });
    btn.onclick = () => input.click();
    input.onchange = async e => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; try { const json = JSON.parse(await file.text()); if (!json || (!Array.isArray(json.layers) && !Array.isArray(json.assets))) throw new Error('No parece una escena Jitter/Lottie válida.'); register(analyze(json, file.name), true); } catch (err) { toast(`❌ No se pudo importar el Motion JSON: ${err.message}`); } };
    try { const saved = JSON.parse(localStorage.getItem('reels-motion-widgets-v1') || '[]'); saved.forEach(spec => window.DynamicFX?.registerWidget?.(spec)); } catch {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install); else install();
})();
