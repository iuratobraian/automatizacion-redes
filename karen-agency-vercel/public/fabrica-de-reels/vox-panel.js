/* VoxStudio dentro de la Fábrica de Reels.
 * Crea la voz en off con VoxStudio (a través del puente local, puerto 5680) y la carga directo
 * como "Voz en off" del reel, sin descargar ni subir archivos. También puede hacerlo para todos
 * los reels del lote, cada uno con su propio texto.
 * Usa: window.ReelStudio (app.js), window.StudioAudio.setVoice (studio-audio.js),
 *      window.__reelsLocalApiFetch (app.js).
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const studio = () => window.ReelStudio;

  // Voces de Gemini TTS que usa VoxStudio, con una descripción para elegir rápido
  const VOICES = [
    ['Kore', 'Firme y clara (mujer)'],
    ['Aoede', 'Ligera y cercana (mujer)'],
    ['Leda', 'Joven y fresca (mujer)'],
    ['Zephyr', 'Brillante (mujer)'],
    ['Puck', 'Alegre y enérgica (hombre)'],
    ['Charon', 'Informativa, tipo locutor (hombre)'],
    ['Fenrir', 'Entusiasta (hombre)'],
    ['Orus', 'Firme y segura (hombre)']
  ];
  const STYLES = [
    ['', 'Natural'],
    ['Hablá en español rioplatense, cercano y con energía, como un creador de contenido.', 'Creador cercano'],
    ['Tono cálido y tranquilo, como contando un secreto.', 'Cálido y suave'],
    ['Tono de anuncio enérgico y entusiasta, ritmo ágil.', 'Enérgico / venta'],
    ['Tono profesional y seguro, como un experto que enseña.', 'Experto que enseña']
  ];

  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /** Texto sugerido para el reel i: gancho + mensajes + revelación (lo que se dice en pantalla). */
  function suggestedText(i) {
    const r = studio()?.state.rows[i];
    if (!r) return '';
    const parts = [r.hook, ...(Array.isArray(r.messages) ? r.messages : []), r.reveal]
      .map(x => String(x || '').replace(/\p{Extended_Pictographic}|️/gu, '').trim())
      .filter(Boolean);
    return parts.join('. ').replace(/\.\./g, '.');
  }

  function api(path, init) {
    if (typeof window.__reelsLocalApiFetch === 'function') return window.__reelsLocalApiFetch(path, init);
    return fetch(path, init).then(res => ({ res }));
  }

  /** Pide la voz a VoxStudio y la devuelve como archivo de audio. */
  async function generateVoiceFile(text, voice, style) {
    const { res } = await api('/api/voiceover/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, voice, style: style || undefined })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'VoxStudio no respondió. ¿Está abierto en esta PC?');
    let blob = null;
    const b64 = data.audioBase64 || data.audio || '';
    if (b64 && !/^https?:|^data:|^\//.test(b64)) {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
      blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
    } else {
      const url = data.audioUrl || data.mp3Url || data.wavUrl || data.mp4Url || b64;
      if (!url) throw new Error('VoxStudio no devolvió el audio.');
      const r = await fetch(url);
      if (!r.ok) throw new Error('No se pudo descargar el audio generado.');
      blob = await r.blob();
    }
    const ext = /mpeg|mp3/.test(blob.type) ? 'mp3' : /mp4|aac/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'wav';
    return new File([blob], `voz-voxstudio-${Date.now().toString(36)}.${ext}`, { type: blob.type || 'audio/wav' });
  }

  function build() {
    const anchor = $('voiceFile')?.closest('.field');
    if (!anchor || $('voxPanel')) return;
    const box = document.createElement('div');
    box.id = 'voxPanel';
    box.className = 'field vox-panel';
    box.innerHTML = `
      <label>🎙 VoxStudio · crear voz <span id="voxState" class="range-val">…</span></label>
      <textarea id="voxText" rows="3" placeholder="Texto que va a decir la voz. Vacío = gancho + mensajes + revelación del reel."></textarea>
      <div class="vox-row">
        <select id="voxVoice" title="Voz">${VOICES.map(([id, d]) => `<option value="${id}">${id} · ${esc(d)}</option>`).join('')}</select>
        <select id="voxStyle" title="Tono">${STYLES.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>
      </div>
      <div class="vox-row">
        <button id="voxFill" type="button" class="secondary-btn" title="Traer el texto del reel actual">↺ Texto del reel</button>
        <button id="voxOne" type="button" class="primary-btn">🎙 Crear y usar en este reel</button>
      </div>
      <button id="voxAll" type="button" class="secondary-btn">🎙 Crear voz para todos los reels del lote</button>
      <audio id="voxPreview" controls style="display:none; width:100%; margin-top:6px"></audio>
      <div id="voxStatus" class="vox-status"></div>`;
    anchor.after(box);

    try {
      $('voxVoice').value = localStorage.getItem('reels-vox-voice') || 'Kore';
      $('voxStyle').selectedIndex = Number(localStorage.getItem('reels-vox-style') || 1);
    } catch {}
    $('voxVoice').onchange = () => { try { localStorage.setItem('reels-vox-voice', $('voxVoice').value); } catch {} };
    $('voxStyle').onchange = () => { try { localStorage.setItem('reels-vox-style', String($('voxStyle').selectedIndex)); } catch {} };
    $('voxFill').onclick = () => { $('voxText').value = suggestedText(studio().state.current); };

    const setBusy = on => ['voxOne', 'voxAll', 'voxFill'].forEach(id => { $(id).disabled = on; });
    const status = txt => { $('voxStatus').textContent = txt; };

    $('voxOne').onclick = async () => {
      const s = studio();
      if (!s?.state.rows.length) return s?.toast('Crea o selecciona un reel primero');
      const i = s.state.current;
      const text = $('voxText').value.trim() || suggestedText(i);
      if (!text) return status('Escribí el texto de la voz.');
      setBusy(true);
      status('Creando la voz con VoxStudio…');
      try {
        const file = await generateVoiceFile(text, $('voxVoice').value, $('voxStyle').value);
        const prev = $('voxPreview');
        prev.src = URL.createObjectURL(file);
        prev.style.display = 'block';
        await window.StudioAudio.setVoice(file, i);
        status(`✅ Voz cargada en el reel ${i + 1}. Ajustá el volumen en el mezclador.`);
      } catch (err) {
        status(`❌ ${err.message}`);
      } finally { setBusy(false); }
    };

    $('voxAll').onclick = async () => {
      const s = studio();
      const n = s?.state.rows.length || 0;
      if (!n) return s?.toast('No hay reels en el lote');
      if (!confirm(`Se va a crear una voz para cada uno de los ${n} reels con su propio texto. ¿Seguimos?`)) return;
      setBusy(true);
      let ok = 0;
      for (let i = 0; i < n; i++) {
        status(`Creando voz ${i + 1} de ${n}…`);
        try {
          const text = suggestedText(i);
          if (!text) continue;
          const file = await generateVoiceFile(text, $('voxVoice').value, $('voxStyle').value);
          await window.StudioAudio.setVoice(file, i);
          ok++;
        } catch (err) {
          status(`❌ Reel ${i + 1}: ${err.message}`);
          if (/no respondió|no está corriendo|conexión/i.test(err.message)) break;
        }
      }
      setBusy(false);
      status(`✅ ${ok} de ${n} reels con voz en off.`);
    };

    checkStatus();
  }

  async function checkStatus() {
    const el = $('voxState');
    if (!el) return;
    try {
      const { res } = await api('/api/voiceover/status');
      const d = await res.json().catch(() => ({}));
      el.textContent = d.online ? (d.hasApiKey === false ? 'falta clave' : 'conectado') : 'apagado';
      el.title = d.online ? `VoxStudio en el puerto ${d.port}` : (d.message || 'Abrí VoxStudio en esta PC');
      el.classList.toggle('vox-off', !d.online);
    } catch {
      el.textContent = 'sin puente';
      el.title = 'La voz se crea en tu PC: encendé el puente local (puerto 5680).';
      el.classList.add('vox-off');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
  window.VoxPanel = Object.freeze({ suggestedText, generateVoiceFile, checkStatus });
})();
