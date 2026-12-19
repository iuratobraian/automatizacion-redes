/* feed-photo-cropper.js — Editor de encuadre, proporción y zoom para fotos del Feed IG.
 * Uso: const res = await window.KSFeedCropper.open(fileOrBlob, { defaultAspect: '4:5', filename: 'foto.jpg' });
 *      -> { file, aspect, width, height } | null
 */
(() => {
  'use strict';

  const ASPECTS = {
    '4:5': { label: '4:5 Vertical', w: 1080, h: 1350 },
    '1:1': { label: '1:1 Cuadrado', w: 1080, h: 1080 },
    '1.91:1': { label: '1.91:1 Horizontal', w: 1080, h: 566 },
    '9:16': { label: '9:16 Historia', w: 1080, h: 1920 },
    original: { label: 'Original', w: 0, h: 0 }
  };

  function targetSize(aspectKey, rotW, rotH) {
    if (aspectKey === 'original' || !ASPECTS[aspectKey]) {
      const scale = Math.min(1, 1440 / Math.max(rotW, rotH));
      return { w: Math.max(1, Math.round(rotW * scale)), h: Math.max(1, Math.round(rotH * scale)) };
    }
    return { w: ASPECTS[aspectKey].w, h: ASPECTS[aspectKey].h };
  }

  async function loadImg(source) {
    const url = URL.createObjectURL(source);
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function renderFrame(ctx, outW, outH, img, state, showGrid) {
    const rot = ((state.rotate % 360) + 360) % 360;
    const swap = rot === 90 || rot === 270;
    const iw = swap ? img.naturalHeight : img.naturalWidth;
    const ih = swap ? img.naturalWidth : img.naturalHeight;

    ctx.clearRect(0, 0, outW, outH);

    if (state.fit === 'contain') {
      if (state.bg === 'white') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
      } else if (state.bg === 'black') {
        ctx.fillStyle = '#050812';
        ctx.fillRect(0, 0, outW, outH);
      } else {
        const bgScale = Math.max(outW / iw, outH / ih) * 1.15;
        ctx.save();
        ctx.filter = 'blur(26px) brightness(0.65)';
        ctx.translate(outW / 2, outH / 2);
        ctx.rotate((rot * Math.PI) / 180);
        ctx.drawImage(img, (-img.naturalWidth * bgScale) / 2, (-img.naturalHeight * bgScale) / 2, img.naturalWidth * bgScale, img.naturalHeight * bgScale);
        ctx.restore();
      }
    } else {
      ctx.fillStyle = '#050812';
      ctx.fillRect(0, 0, outW, outH);
    }

    const baseScale = state.fit === 'contain'
      ? Math.min(outW / iw, outH / ih)
      : Math.max(outW / iw, outH / ih);
    const scale = baseScale * state.zoom;
    const drawW = iw * scale;
    const drawH = ih * scale;

    let maxPanX = Math.max(0, (drawW - outW) / 2);
    let maxPanY = Math.max(0, (drawH - outH) / 2);
    if (state.fit === 'contain') {
      maxPanX = Math.max(maxPanX, outW * 0.25);
      maxPanY = Math.max(maxPanY, outH * 0.25);
    }
    state.panX = Math.max(-maxPanX, Math.min(maxPanX, state.panX));
    state.panY = Math.max(-maxPanY, Math.min(maxPanY, state.panY));

    ctx.save();
    ctx.translate(outW / 2 + state.panX, outH / 2 + state.panY);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(
      img,
      (-img.naturalWidth * scale) / 2,
      (-img.naturalHeight * scale) / 2,
      img.naturalWidth * scale,
      img.naturalHeight * scale
    );
    ctx.restore();

    if (showGrid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 2; i++) {
        const x = Math.round((outW * i) / 3) + 0.5;
        const y = Math.round((outH * i) / 3) + 0.5;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, outH); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(outW, y); ctx.stroke();
      }
      ctx.restore();
    }
  }

  async function open(source, opts = {}) {
    const img = await loadImg(source);
    const defaultAspect = ASPECTS[opts.defaultAspect] ? opts.defaultAspect : '4:5';
    const baseName = String(opts.filename || source?.name || 'feed-foto').replace(/\.[a-z0-9]+$/i, '');

    return new Promise((resolve) => {
      const state = {
        aspect: defaultAspect,
        fit: 'cover',
        bg: 'blur',
        zoom: 1,
        panX: 0,
        panY: 0,
        rotate: 0
      };

      const dlg = document.createElement('dialog');
      dlg.className = 'premium-dialog';
      dlg.style.cssText = 'max-width:560px; width:94vw; padding:18px; background:#0b1228; color:#f8fafc; border:1px solid rgba(245,185,66,.35); border-radius:18px;';
      dlg.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
          <div>
            <strong style="font-size:16px; color:#fde68a;">✂️ Ajustar foto para el Feed</strong>
            <div style="font-size:11.5px; color:#94a3b8;">Arrastrá la imagen para encuadrar · rueda o deslizador para zoom</div>
          </div>
          <button type="button" data-act="cancel" class="btn btn-outline btn-sm">✕</button>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;" data-group="aspect">
          ${Object.entries(ASPECTS).filter(([k]) => k !== '9:16' || defaultAspect === '9:16').map(([k, info]) =>
            `<button type="button" data-aspect="${k}" class="btn btn-sm ${k === state.aspect ? 'btn-primary' : 'btn-outline'}" style="font-size:11px; padding:4px 9px;">${info.label}</button>`
          ).join('')}
        </div>
        <div style="display:flex; justify-content:center; align-items:center; background:#050812; border:1px solid rgba(255,255,255,.12); border-radius:14px; padding:10px; min-height:300px; max-height:420px; overflow:hidden;">
          <canvas data-role="preview" style="max-width:100%; max-height:380px; border-radius:8px; cursor:grab; touch-action:none; display:block;"></canvas>
        </div>
        <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-top:10px;">
          <label style="display:flex; align-items:center; gap:6px; flex:1; min-width:160px; font-size:12px;">
            <span>🔍 Zoom</span>
            <input type="range" data-role="zoom" min="1" max="3" step="0.02" value="1" style="flex:1;" />
            <span data-role="zoomLbl" style="min-width:34px; text-align:right; color:#fde68a;">1.0×</span>
          </label>
          <button type="button" data-act="rotate" class="btn btn-outline btn-sm" title="Rotar 90°">↻ 90°</button>
          <button type="button" data-act="center" class="btn btn-outline btn-sm" title="Centrar encuadre">⌖ Centrar</button>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-top:10px; padding-top:10px; border-top:1px solid rgba(255,255,255,.08);">
          <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
            <span style="font-size:11.5px; color:#94a3b8;">Encuadre:</span>
            <button type="button" data-fit="cover" class="btn btn-sm btn-primary" style="font-size:11px; padding:4px 8px;">Rellenar</button>
            <button type="button" data-fit="contain" class="btn btn-sm btn-outline" style="font-size:11px; padding:4px 8px;">Encajar completa</button>
            <select data-role="bgSelect" class="hidden" style="font-size:11px; padding:3px 6px; border-radius:6px; background:#090f24; color:#f8fafc; border:1px solid rgba(255,255,255,.16);">
              <option value="blur">Fondo difuminado</option>
              <option value="black">Fondo negro</option>
              <option value="white">Fondo blanco</option>
            </select>
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" data-act="cancel" class="btn btn-outline btn-sm">Cancelar</button>
            <button type="button" data-act="apply" class="btn btn-primary btn-sm">✅ Aplicar recorte</button>
          </div>
        </div>`;

      document.body.appendChild(dlg);

      const canvas = dlg.querySelector('[data-role="preview"]');
      const ctx = canvas.getContext('2d');
      const zoomInput = dlg.querySelector('[data-role="zoom"]');
      const zoomLbl = dlg.querySelector('[data-role="zoomLbl"]');
      const bgSelect = dlg.querySelector('[data-role="bgSelect"]');

      function currentOutDims() {
        const rot = ((state.rotate % 360) + 360) % 360;
        const swap = rot === 90 || rot === 270;
        const iw = swap ? img.naturalHeight : img.naturalWidth;
        const ih = swap ? img.naturalWidth : img.naturalHeight;
        return targetSize(state.aspect, iw, ih);
      }

      function redraw() {
        const { w: outW, h: outH } = currentOutDims();
        const maxPreview = 360;
        const scale = Math.min(maxPreview / outW, maxPreview / outH);
        const pw = Math.max(120, Math.round(outW * scale));
        const ph = Math.max(120, Math.round(outH * scale));
        if (canvas.width !== pw || canvas.height !== ph) {
          canvas.width = pw;
          canvas.height = ph;
        }
        const panScale = pw / outW;
        const previewState = { ...state, panX: state.panX * panScale, panY: state.panY * panScale };
        renderFrame(ctx, pw, ph, img, previewState, true);
        state.panX = previewState.panX / panScale;
        state.panY = previewState.panY / panScale;
        zoomInput.value = String(state.zoom);
        zoomLbl.textContent = `${state.zoom.toFixed(1)}×`;
      }

      let dragging = false;
      let lastX = 0;
      let lastY = 0;

      canvas.addEventListener('pointerdown', (e) => {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        canvas.style.cursor = 'grabbing';
        canvas.setPointerCapture?.(e.pointerId);
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const { w: outW } = currentOutDims();
        const rect = canvas.getBoundingClientRect();
        const factor = outW / Math.max(1, rect.width);
        state.panX += (e.clientX - lastX) * factor;
        state.panY += (e.clientY - lastY) * factor;
        lastX = e.clientX;
        lastY = e.clientY;
        redraw();
      });
      const stopDrag = () => { dragging = false; canvas.style.cursor = 'grab'; };
      canvas.addEventListener('pointerup', stopDrag);
      canvas.addEventListener('pointercancel', stopDrag);
      canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        state.zoom = Math.max(1, Math.min(3, state.zoom + (e.deltaY < 0 ? 0.08 : -0.08)));
        redraw();
      }, { passive: false });

      zoomInput.addEventListener('input', () => {
        state.zoom = Number(zoomInput.value) || 1;
        redraw();
      });
      bgSelect.addEventListener('change', () => {
        state.bg = bgSelect.value || 'blur';
        redraw();
      });

      dlg.querySelectorAll('[data-aspect]').forEach(btn => {
        btn.onclick = () => {
          state.aspect = btn.dataset.aspect;
          state.panX = 0;
          state.panY = 0;
          dlg.querySelectorAll('[data-aspect]').forEach(b => {
            b.classList.toggle('btn-primary', b === btn);
            b.classList.toggle('btn-outline', b !== btn);
          });
          redraw();
        };
      });

      dlg.querySelectorAll('[data-fit]').forEach(btn => {
        btn.onclick = () => {
          state.fit = btn.dataset.fit;
          state.panX = 0;
          state.panY = 0;
          dlg.querySelectorAll('[data-fit]').forEach(b => {
            b.classList.toggle('btn-primary', b === btn);
            b.classList.toggle('btn-outline', b !== btn);
          });
          bgSelect.classList.toggle('hidden', state.fit !== 'contain');
          redraw();
        };
      });

      const finish = (val) => {
        if (dlg.open) dlg.close();
        dlg.remove();
        resolve(val);
      };

      dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
      dlg.querySelectorAll('[data-act="cancel"]').forEach(b => { b.onclick = () => finish(null); });
      dlg.querySelector('[data-act="rotate"]').onclick = () => {
        state.rotate = (state.rotate + 90) % 360;
        state.panX = 0;
        state.panY = 0;
        redraw();
      };
      dlg.querySelector('[data-act="center"]').onclick = () => {
        state.zoom = 1;
        state.panX = 0;
        state.panY = 0;
        redraw();
      };
      dlg.querySelector('[data-act="apply"]').onclick = async () => {
        const applyBtn = dlg.querySelector('[data-act="apply"]');
        applyBtn.disabled = true;
        applyBtn.textContent = 'Exportando...';
        try {
          const { w: outW, h: outH } = currentOutDims();
          const outCanvas = document.createElement('canvas');
          outCanvas.width = outW;
          outCanvas.height = outH;
          renderFrame(outCanvas.getContext('2d'), outW, outH, img, { ...state }, false);
          const blob = await new Promise((res, rej) => outCanvas.toBlob(b => (b ? res(b) : rej(new Error('No se pudo generar la imagen.'))), 'image/jpeg', 0.93));
          const file = new File([blob], `${baseName}-feed.jpg`, { type: 'image/jpeg' });
          finish({ file, aspect: state.aspect, width: outW, height: outH });
        } catch (err) {
          applyBtn.disabled = false;
          applyBtn.textContent = '✅ Aplicar recorte';
          window.showToast?.(err.message || 'Error al recortar');
        }
      };

      redraw();
      dlg.showModal();
    });
  }

  window.KSFeedCropper = Object.freeze({ open, ASPECTS });
})();
