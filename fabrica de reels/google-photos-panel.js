/* Álbum de Google Fotos en la Fábrica: pegás el enlace de un álbum compartido, elegís fotos/videos y
 * se suman al lote para armar el reel. NO se guardan en el Material del cliente (eso programa
 * publicaciones solo); quedan únicamente en esta sesión de la Fábrica.
 * Se autoinstala: agrega "📷 Álbum de Google Fotos" al menú de herramientas.
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const toast = m => (window.__reelsToast ? window.__reelsToast(m) : console.log(m));
  const LOCAL_BRIDGE = 'http://127.0.0.1:5680';
  const LAST_KEY = 'fabrica_gphotos_last_album';
  const PHRASES_KEY = 'fabrica_gphotos_phrases_v1';
  const COLOR_SWATCHES = ['#ffffff', '#ffd84d', '#ff5ca8', '#00f0ff', '#11131a'];
  const AUTO_PACKS = {
    inspiracion: {
      label: '✨ Inspiración / Lifestyle',
      phrases: [
        'Hay momentos que se sienten para siempre',
        'Donde el tiempo baja el ritmo',
        'La magia está en los pequeños detalles',
        'Hoy elegimos disfrutar el camino',
        'Una pausa que lo cambia todo',
        'Cuando el lugar habla por sí solo',
        'Capturando instantes reales',
        'Lo simple hecho inolvidable',
        'Respirá, mirá y sentí el momento'
      ]
    },
    comercial: {
      label: '🔥 Comercial / Marca / Ventas',
      phrases: [
        'Lo que estabas buscando ya está acá',
        'Calidad que se nota desde el primer segundo',
        'Pensado para destacar sin esfuerzo',
        'Deslizá para ver cada detalle',
        'Cupos y stock limitados',
        'Resultados reales, sin vueltas',
        'Hacé tu consulta por mensaje',
        'Elegido por quienes buscan lo mejor',
        'Llevá tu experiencia al siguiente nivel'
      ]
    },
    lujo: {
      label: '💎 Lujo / Editorial / Estética',
      phrases: [
        'Elegancia en estado puro',
        'Detalles que definen una identidad',
        'Menos ruido, más presencia',
        'Diseño atemporal en cada toma',
        'La excelencia no pide permiso',
        'Cada textura cuenta una historia',
        'Sofisticación sin exagerar',
        'Creado para perdurar',
        'Una mirada distinta a lo clásico'
      ]
    },
    recuerdos: {
      label: '📸 Recuerdos / Eventos / Viajes',
      phrases: [
        'Un día que vamos a recordar siempre',
        'Risas, encuentros y buena energía',
        'Lugares que dejan huella',
        'De esos planes que superan todo',
        'Gracias por ser parte de esto',
        'Coleccionando historias, no cosas',
        'Volveríamos a vivirlo mil veces',
        'La mejor parte fue compartirlo',
        'Otro capítulo para guardar'
      ]
    },
    motivacion: {
      label: '🚀 Motivación / Crecimiento',
      phrases: [
        'Todo gran cambio empieza con un paso',
        'La constancia supera al talento',
        'Enfocate en lo que suma',
        'Hoy es mejor que mañana',
        'Creá hábitos que te representen',
        'El progreso silencioso también cuenta',
        'Animate a probar algo distinto',
        'Tu próxima versión te lo va a agradecer',
        'Seguí avanzando a tu ritmo'
      ]
    }
  };
  const FALLBACK_FONTS = [
    { id: 'plus-jakarta', label: 'Plus Jakarta Sans (UI Premium)' },
    { id: 'playfair', label: 'Playfair Display (Editorial Serif)' },
    { id: 'bebas', label: 'Bebas Neue (Póster Impacto)' },
    { id: 'anton', label: 'Anton (Brutalista Bold)' },
    { id: 'montserrat', label: 'Montserrat (Creadores Pro)' },
    { id: 'outfit', label: 'Outfit (Geométrica Limpia)' },
    { id: 'cormorant', label: 'Cormorant Garamond (Alta Costura)' },
    { id: 'dancing-script', label: 'Dancing Script (Firma Fluida)' },
    { id: 'great-vibes', label: 'Great Vibes (Cursiva Lujo)' },
    { id: 'jetbrains-mono', label: 'JetBrains Mono (Código Pro)' }
  ];
  const VALID_MOTIONS = new Set([
    'fx:auto', 'fx:tx-split', 'fx:tx-blur', 'fx:tx-shiny', 'fx:tx-decrypt',
    'fx:tx-glitch', 'fx:tx-tech-text', 'fx:tx-fuzzy', 'fx:tx-true-focus', 'fx:tx-shatter',
    'txt:clean-fade', 'txt:glass-pill', 'txt:pill-bg', 'txt:gold-foil',
    'txt:neon-glow', 'txt:hard-shadow', 'txt:outline'
  ]);
  const VALID_POS = new Set(['top', 'upper', 'center', 'lower', 'bottom', 'alternate']);
  const normalizePhraseOpts = () => {
    const fonts = Array.isArray(window.ReelPresets?.fonts) && window.ReelPresets.fonts.length
      ? window.ReelPresets.fonts
      : FALLBACK_FONTS;
    if (!fonts.some(f => f.id === st.phraseFont)) st.phraseFont = fonts[0].id;
    if (!VALID_MOTIONS.has(st.phraseMotion)) st.phraseMotion = 'fx:tx-split';
    if (!VALID_POS.has(st.phrasePos)) st.phrasePos = 'center';
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(st.phraseColor || ''))) st.phraseColor = '#ffffff';
  };
  const isLocalOrigin = () => window.location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const tokenFor = (local) => {
    try {
      const cloudTok = localStorage.getItem('karen_admin_token') || '';
      const bridgeTok = localStorage.getItem('karen_admin_bridge_token') || '';
      return local ? (bridgeTok || cloudTok) : (cloudTok || bridgeTok);
    } catch { return ''; }
  };
  const authHeadersFor = (local) => {
    const t = tokenFor(local);
    return t ? { authorization: `Bearer ${t}`, 'x-client-token': t } : {};
  };
  /** Misma ruta en la nube o en el puente local, según dónde esté abierta la Fábrica. */
  async function apiFetch(pathname) {
    const targets = window.location.protocol === 'file:'
      ? [{ url: `${LOCAL_BRIDGE}${pathname}`, local: true }]
      : isLocalOrigin()
        ? [{ url: pathname, local: true }, { url: `${LOCAL_BRIDGE}${pathname}`, local: true }]
        : [{ url: pathname, local: false }, { url: `${LOCAL_BRIDGE}${pathname}`, local: true }];
    let lastRes = null;
    let lastErr = null;
    for (const t of targets) {
      const headers = authHeadersFor(t.local);
      if (!headers.authorization) continue;
      try {
        const res = await fetch(t.url, { headers });
        if (res.ok) return res;
        lastRes = res;
        if (![401, 404, 413, 503].includes(res.status)) return res;
      } catch (err) { lastErr = err; }
    }
    if (lastRes) return lastRes;
    if (!tokenFor(false) && !tokenFor(true)) throw new Error('Iniciá sesión en el Centro de Mando (/admin) para leer álbumes.');
    throw lastErr || new Error('No se pudo conectar con el servidor.');
  }

  // El álbum vive solo en memoria: sigue disponible para armar más reels hasta cerrar o recargar la página.
  // Solo se bajan los archivos elegidos (hasta el mismo tope de 300 que lee el servidor) y la grilla muestra
  // de a PAGE miniaturas para no colgar la Fábrica ni la PC.
  const MAX_PICK = 300;
  const PAGE = 60;
  const st = {
    items: [], selected: new Map(), used: new Set(), shown: PAGE, url: '', busy: false,
    phrasesOn: false,
    phrases: [],
    phraseFont: 'plus-jakarta',
    phraseMotion: 'fx:tx-split',
    phrasePos: 'center',
    phraseColor: '#ffffff',
    autoPack: 'inspiracion',
    packCursor: 0
  };
  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function loadPhrasePrefs() {
    try {
      const raw = localStorage.getItem(PHRASES_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      if (typeof saved.phrasesOn === 'boolean') st.phrasesOn = saved.phrasesOn;
      if (Array.isArray(saved.phrases)) {
        st.phrases = saved.phrases.map(x => String(x || '').trim()).filter(Boolean).slice(0, 30);
      }
      if (typeof saved.phraseFont === 'string' && saved.phraseFont) st.phraseFont = saved.phraseFont;
      if (typeof saved.phraseMotion === 'string' && saved.phraseMotion) st.phraseMotion = saved.phraseMotion;
      if (typeof saved.phrasePos === 'string' && saved.phrasePos) st.phrasePos = saved.phrasePos;
      if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(saved.phraseColor || ''))) st.phraseColor = saved.phraseColor;
      if (typeof saved.autoPack === 'string' && saved.autoPack) st.autoPack = saved.autoPack;
      normalizePhraseOpts();
    } catch {}
  }

  function savePhrasePrefs() {
    try {
      localStorage.setItem(PHRASES_KEY, JSON.stringify({
        phrasesOn: st.phrasesOn,
        phrases: st.phrases,
        phraseFont: st.phraseFont,
        phraseMotion: st.phraseMotion,
        phrasePos: st.phrasePos,
        phraseColor: st.phraseColor,
        autoPack: st.autoPack
      }));
    } catch {}
  }

  loadPhrasePrefs();

  const css = `
  #gphotosDlg{width:min(1100px,calc(100% - 24px));max-height:calc(100vh - 24px);overflow:auto;padding:16px}
  #gphotosDlg .gp-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0}
  #gphotosDlg input[type=url]{flex:1;min-width:220px;background:var(--surface-2);color:var(--ink);border:1px solid var(--line-strong);border-radius:9px;padding:8px 10px;font:inherit;font-size:13px}
  #gphotosDlg .gp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}
  #gphotosDlg .gp-item{position:relative;border-radius:10px;overflow:hidden;border:2px solid transparent;background:#000;aspect-ratio:9/14;cursor:pointer}
  #gphotosDlg .gp-item.sel{border-color:var(--pink)}
  #gphotosDlg .gp-item img{width:100%;height:100%;object-fit:cover;display:block}
  #gphotosDlg .gp-check{position:absolute;top:6px;right:6px;width:22px;height:22px;border-radius:50%;background:rgba(0,0,0,.6);border:2px solid #fff;display:grid;place-items:center;font-size:12px;color:#fff}
  #gphotosDlg .gp-item.sel .gp-check{background:var(--pink)}
  #gphotosDlg .gp-vid{position:absolute;left:6px;bottom:6px;padding:2px 6px;border-radius:6px;background:rgba(0,0,0,.7);color:#fff;font-size:10px;font-weight:700}
  #gphotosDlg .gp-foot{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-top:10px;position:sticky;bottom:-16px;background:var(--surface,#11131a);padding:10px 0}
  #gphotosDlg .gp-opts{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0 4px;padding:8px 10px;border-radius:10px;background:var(--surface-2,rgba(255,255,255,.04));border:1px solid var(--line-strong,rgba(255,255,255,.12));font-size:12px}
  #gphotosDlg .gp-opts label.gp-chk{display:flex;align-items:center;gap:6px;font-weight:600;cursor:pointer;margin:0}
  #gphotosDlg .gp-opts select{background:var(--surface,#11131a);color:var(--ink,#fff);border:1px solid var(--line-strong,rgba(255,255,255,.2));border-radius:7px;padding:4px 8px;font:inherit;font-size:12px}
  #gphotosDlg .gp-opts-sub{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
  #gphotosDlg .gp-opts-sub[hidden]{display:none}
  #gphotosDlg .gp-phrases{margin:6px 0 8px;padding:10px 12px;border-radius:10px;background:var(--surface-2,rgba(255,255,255,.04));border:1px solid var(--line-strong,rgba(255,255,255,.12));font-size:12px}
  #gphotosDlg .gp-phrases-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  #gphotosDlg .gp-phrases-head label{display:flex;align-items:center;gap:6px;font-weight:700;cursor:pointer;margin:0}
  #gphotosDlg .gp-phrases-badge{font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.08);color:var(--muted,#aaa)}
  #gphotosDlg .gp-phrases-body{margin-top:10px;display:flex;flex-direction:column;gap:9px}
  #gphotosDlg .gp-phrases-body[hidden]{display:none}
  #gphotosDlg .gp-style-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;align-items:end}
  #gphotosDlg .gp-field{display:flex;flex-direction:column;gap:3px}
  #gphotosDlg .gp-field > span{font-size:10.5px;font-weight:600;color:var(--muted,#aaa);letter-spacing:.02em;text-transform:uppercase}
  #gphotosDlg .gp-field select,#gphotosDlg .gp-auto-row select{background:var(--surface,#11131a);color:var(--ink,#fff);border:1px solid var(--line-strong,rgba(255,255,255,.2));border-radius:7px;padding:5px 8px;font:inherit;font-size:12px;width:100%}
  #gphotosDlg .gp-color-row{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
  #gphotosDlg .gp-color-row input[type=color]{width:30px;height:28px;padding:0;border:1px solid var(--line-strong,rgba(255,255,255,.25));border-radius:6px;background:transparent;cursor:pointer}
  #gphotosDlg .gp-swatch{width:20px;height:20px;border-radius:50%;border:2px solid rgba(255,255,255,.25);cursor:pointer;padding:0}
  #gphotosDlg .gp-swatch.active{border-color:var(--pink,#e91e63);transform:scale(1.1)}
  #gphotosDlg .gp-auto-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
  #gphotosDlg .gp-auto-row select{flex:1;min-width:190px}
  #gphotosDlg .gp-chips{display:flex;gap:5px;flex-wrap:wrap}
  #gphotosDlg .gp-chip{border:1px solid var(--line-strong,rgba(255,255,255,.18));background:rgba(255,255,255,.04);color:var(--ink,#fff);border-radius:999px;padding:4px 9px;font:inherit;font-size:11px;cursor:pointer;text-align:left;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #gphotosDlg .gp-chip:hover{border-color:var(--pink,#e91e63);background:rgba(233,30,99,.12)}
  #gphotosDlg .gp-add-row{display:flex;gap:6px;flex-wrap:wrap}
  #gphotosDlg .gp-add-row input[type=text]{flex:1;min-width:200px;background:var(--surface,#11131a);color:var(--ink,#fff);border:1px solid var(--line-strong,rgba(255,255,255,.2));border-radius:8px;padding:6px 10px;font:inherit;font-size:12.5px}
  #gphotosDlg .gp-plist{display:flex;flex-direction:column;gap:5px;max-height:210px;overflow:auto}
  #gphotosDlg .gp-prow{display:flex;align-items:center;gap:5px;background:rgba(0,0,0,.22);border:1px solid rgba(255,255,255,.09);border-radius:8px;padding:4px 6px}
  #gphotosDlg .gp-pnum{font-size:11px;font-weight:700;color:var(--pink,#e91e63);min-width:22px;text-align:center}
  #gphotosDlg .gp-prow input[type=text]{flex:1;min-width:120px;background:transparent;color:var(--ink,#fff);border:1px solid transparent;border-radius:6px;padding:4px 6px;font:inherit;font-size:12px}
  #gphotosDlg .gp-prow input[type=text]:focus{outline:none;border-color:var(--line-strong,rgba(255,255,255,.3));background:var(--surface,#11131a)}
  #gphotosDlg .gp-pbtn{width:24px;height:24px;border-radius:6px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:var(--ink,#fff);cursor:pointer;font-size:11px;display:grid;place-items:center;padding:0}
  #gphotosDlg .gp-pbtn:disabled{opacity:.35;cursor:default}
  #gphotosDlg .gp-pbtn:hover:not(:disabled){border-color:var(--pink,#e91e63)}
  #gphotosDlg .gp-plist-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11px;color:var(--muted,#aaa)}
  #gphotosDlg .gp-sm-btn{padding:5px 9px;border-radius:7px;border:1px solid var(--line-strong,rgba(255,255,255,.2));background:var(--surface,#11131a);color:var(--ink,#fff);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer}
  #gphotosDlg .gp-sm-btn:hover{border-color:var(--pink,#e91e63)}
  #gphotosDlg .gp-note{font-size:11.5px;color:var(--muted);line-height:1.5}
  #gphotosDlg .gp-ask{margin:6px 0 10px;padding:10px 12px;border-radius:10px;background:var(--pink-soft);border:1px solid var(--pink);font-size:13px;font-weight:700}
  #gphotosDlg .gp-item.used img{opacity:.45}
  #gphotosDlg .gp-used{position:absolute;left:6px;top:6px;padding:2px 6px;border-radius:6px;background:rgba(0,0,0,.75);color:#fff;font-size:10px;font-weight:700}
  #gpChip{position:fixed;left:14px;bottom:14px;z-index:900;padding:9px 13px;border-radius:999px;border:1px solid var(--pink,#e91e63);background:var(--surface,#11131a);color:var(--ink,#fff);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.35)}
  `;

  function build() {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const dlg = document.createElement('dialog');
    dlg.id = 'gphotosDlg';
    dlg.className = 'modal';
    dlg.innerHTML = `
      <div class="modal-head"><h3>📷 Álbum de Google Fotos · trabajar fotos sin subirlas a Material</h3><button id="gpClose" type="button" class="icon-btn" aria-label="Cerrar">×</button></div>
      <div class="gp-note">Pegá el enlace de un álbum compartido. Las fotos que elijas van solo a esta Fábrica para armar el reel: <b>no se guardan en el Material del cliente ni se programa nada</b>.</div>
      <div class="gp-bar">
        <input id="gpUrl" type="url" placeholder="https://photos.app.goo.gl/... o https://photos.google.com/share/..." />
        <button id="gpLoad" type="button" class="primary-btn">Abrir álbum</button>
      </div>
      <div id="gpStatus" class="gp-note"></div>
      <div id="gpAsk" class="gp-ask" hidden>¿Qué fotos o videos querés usar para este reel? Elegí todas las que necesites (hasta ${MAX_PICK}). El álbum queda abierto para armar más reels después.</div>
      <div id="gpOpts" class="gp-opts" hidden>
        <label class="gp-chk"><input id="gpCleanMode" type="checkbox" checked> ✨ Solo fotos/videos con efectos y transiciones automáticas (sin subtítulos, botones ni guiones)</label>
        <div id="gpOptsSub" class="gp-opts-sub">
          <select id="gpTxStyle" title="Tipo de transiciones automáticas entre fotos">
            <option value="varied">Transiciones: Variadas automáticas</option>
            <option value="soft">Transiciones: Suaves (crossfade/zoom)</option>
            <option value="dynamic">Transiciones: Dinámicas (scroll/whip/flash)</option>
          </select>
          <select id="gpFxStyle" title="Efecto visual y movimiento automático">
            <option value="vivid-kb">Efecto: Color vivo + Ken Burns</option>
            <option value="soft">Efecto: Ken Burns suave</option>
            <option value="none">Efecto: Sin movimiento</option>
          </select>
          <select id="gpPhotoDur" title="Duración por foto">
            <option value="1.5">1.5 s / foto</option>
            <option value="1.8" selected>1.8 s / foto</option>
            <option value="2.2">2.2 s / foto</option>
            <option value="3.0">3.0 s / foto</option>
          </select>
        </div>
      </div>
      <div id="gpPhrasesBox" class="gp-phrases" hidden>
        <div class="gp-phrases-head">
          <label><input id="gpPhrasesOn" type="checkbox"> 💬 Colocar frases en distintos momentos del video</label>
          <span id="gpPhrasesBadge" class="gp-phrases-badge">0 frases</span>
        </div>
        <div id="gpPhrasesBody" class="gp-phrases-body" hidden>
          <div class="gp-style-row">
            <label class="gp-field">
              <span>Estilo de letra</span>
              <select id="gpPhraseFont" title="Tipografía para las frases"></select>
            </label>
            <label class="gp-field">
              <span>Modelo de motion / estilo</span>
              <select id="gpPhraseMotion" title="Animación o estilo visual de las frases">
                <optgroup label="✨ Modelos de Motion animado">
                  <option value="fx:auto">Auto (variar modelos de motion)</option>
                  <option value="fx:tx-split">Split · Letras que suben</option>
                  <option value="fx:tx-blur">Blur · Palabras que se enfocan</option>
                  <option value="fx:tx-shiny">Shiny · Destello metálico</option>
                  <option value="fx:tx-decrypt">Decrypt · Texto descifrado</option>
                  <option value="fx:tx-glitch">Glitch · Cortes digitales</option>
                  <option value="fx:tx-tech-text">Tech Text · Armado en píxeles</option>
                  <option value="fx:tx-fuzzy">Fuzzy · Interferencia TV</option>
                  <option value="fx:tx-true-focus">True Focus · Marco por palabra</option>
                  <option value="fx:tx-shatter">Shatter · Se arma y se rompe</option>
                </optgroup>
                <optgroup label="🎬 Texto editorial / estilo visual">
                  <option value="txt:clean-fade">Limpio · Sombra suave + fade</option>
                  <option value="txt:glass-pill">Cápsula cristal fina</option>
                  <option value="txt:pill-bg">Cinta oscura por renglón</option>
                  <option value="txt:gold-foil">Oro champagne editorial</option>
                  <option value="txt:neon-glow">Halo luminoso neón</option>
                  <option value="txt:hard-shadow">Relieve 3D nítido</option>
                  <option value="txt:outline">Contorno contrastado</option>
                </optgroup>
              </select>
            </label>
            <label class="gp-field">
              <span>Dónde aparecen</span>
              <select id="gpPhrasePos" title="Posición vertical en pantalla">
                <option value="top">⬆️ Arriba</option>
                <option value="upper">↗️ Tercio superior</option>
                <option value="center" selected>⏺️ Centro</option>
                <option value="lower">↘️ Tercio inferior</option>
                <option value="bottom">⬇️ Abajo</option>
                <option value="alternate">🔀 Alternar posiciones</option>
              </select>
            </label>
            <div class="gp-field">
              <span>Color</span>
              <div class="gp-color-row">
                <input id="gpPhraseColor" type="color" value="#ffffff" title="Color del texto">
                ${COLOR_SWATCHES.map(c => `<button type="button" class="gp-swatch" data-color="${c}" style="background:${c}" title="${c}" aria-label="Color ${c}"></button>`).join('')}
              </div>
            </div>
          </div>
          <div class="gp-auto-row">
            <select id="gpAutoPack" title="Pack de frases automáticas"></select>
            <button id="gpAutoFill" type="button" class="gp-sm-btn">🎲 Auto-llenar</button>
            <button id="gpAutoSwap" type="button" class="gp-sm-btn">🔄 Cambiar por otras</button>
          </div>
          <div id="gpAutoChips" class="gp-chips"></div>
          <div class="gp-add-row">
            <input id="gpPhraseInput" type="text" placeholder="Escribí una frase y presioná Enter (también podés pegar varias líneas)…" maxlength="160">
            <button id="gpPhraseAdd" type="button" class="gp-sm-btn">➕ Agregar</button>
          </div>
          <div id="gpPhraseList" class="gp-plist"></div>
          <div class="gp-plist-foot">
            <span id="gpPhraseSummary">Agregá frases manualmente o elegí un pack automático.</span>
            <button id="gpPhraseClear" type="button" class="gp-sm-btn" hidden>🗑️ Vaciar</button>
          </div>
        </div>
      </div>
      <div id="gpGrid" class="gp-grid"></div>
      <div style="text-align:center;margin-top:8px"><button id="gpMore" type="button" class="secondary-btn" hidden>Mostrar más fotos</button></div>
      <div class="gp-foot">
        <div class="gp-note"><span id="gpSelCount">0 seleccionados</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button id="gpSelectAll" type="button" class="secondary-btn" hidden>Seleccionar todas</button>
          <button id="gpForget" type="button" class="secondary-btn" hidden>Cerrar álbum</button>
          <button id="gpClear" type="button" class="secondary-btn" hidden>Limpiar selección</button>
          <button id="gpAdd" type="button" class="primary-btn" disabled>➕ Usar en el reel</button>
        </div>
      </div>`;
    document.body.appendChild(dlg);

    $('gpClose').onclick = () => dlg.close();
    $('gpLoad').onclick = loadAlbum;
    $('gpUrl').addEventListener('keydown', e => { if (e.key === 'Enter') loadAlbum(); });
    try { $('gpUrl').value = localStorage.getItem(LAST_KEY) || ''; } catch {}
    $('gpClear').onclick = () => { st.selected.clear(); render(); syncSel(); };
    $('gpSelectAll').onclick = () => {
      st.selected.clear();
      st.items.slice(0, MAX_PICK).forEach(it => st.selected.set(it.id, it));
      render();
      syncSel();
    };
    $('gpCleanMode').onchange = () => {
      $('gpOptsSub').hidden = !$('gpCleanMode').checked;
    };
    $('gpPhrasesOn').checked = st.phrasesOn;
    $('gpPhrasesOn').onchange = () => {
      st.phrasesOn = $('gpPhrasesOn').checked;
      savePhrasePrefs();
      syncPhrasesUI();
    };
    $('gpPhraseFont').onchange = () => { st.phraseFont = $('gpPhraseFont').value || 'plus-jakarta'; savePhrasePrefs(); };
    $('gpPhraseMotion').value = st.phraseMotion;
    $('gpPhraseMotion').onchange = () => { st.phraseMotion = $('gpPhraseMotion').value || 'fx:tx-split'; savePhrasePrefs(); };
    $('gpPhrasePos').value = st.phrasePos;
    $('gpPhrasePos').onchange = () => { st.phrasePos = $('gpPhrasePos').value || 'center'; savePhrasePrefs(); };
    $('gpPhraseColor').value = st.phraseColor;
    $('gpPhraseColor').oninput = () => {
      st.phraseColor = $('gpPhraseColor').value || '#ffffff';
      syncColorSwatches();
      savePhrasePrefs();
    };
    dlg.querySelectorAll('.gp-swatch').forEach(btn => {
      btn.onclick = () => {
        st.phraseColor = btn.dataset.color || '#ffffff';
        $('gpPhraseColor').value = st.phraseColor;
        syncColorSwatches();
        savePhrasePrefs();
      };
    });
    $('gpAutoPack').onchange = () => {
      st.autoPack = $('gpAutoPack').value || 'inspiracion';
      st.packCursor = 0;
      savePhrasePrefs();
      renderAutoChips();
    };
    $('gpAutoFill').onclick = () => fillFromPack(false);
    $('gpAutoSwap').onclick = () => fillFromPack(true);
    $('gpAutoChips').addEventListener('click', e => {
      const chip = e.target.closest('[data-phrase]');
      if (!chip) return;
      addPhrases([chip.dataset.phrase]);
    });
    $('gpPhraseAdd').onclick = addFromInput;
    $('gpPhraseInput').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); addFromInput(); }
    });
    $('gpPhraseInput').addEventListener('paste', e => {
      const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
      if (!/\r?\n/.test(text)) return;
      e.preventDefault();
      const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      addPhrases(lines);
      $('gpPhraseInput').value = '';
    });
    $('gpPhraseClear').onclick = () => {
      st.phrases = [];
      savePhrasePrefs();
      renderPhraseList();
      syncPhrasesUI();
    };
    $('gpPhraseList').addEventListener('click', e => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const idx = Number(btn.dataset.idx);
      if (!Number.isInteger(idx) || idx < 0 || idx >= st.phrases.length) return;
      const act = btn.dataset.act;
      let focusIdx = idx;
      if (act === 'del') {
        st.phrases.splice(idx, 1);
        focusIdx = Math.min(idx, st.phrases.length - 1);
      } else if (act === 'up' && idx > 0) {
        [st.phrases[idx - 1], st.phrases[idx]] = [st.phrases[idx], st.phrases[idx - 1]];
        focusIdx = idx - 1;
      } else if (act === 'down' && idx < st.phrases.length - 1) {
        [st.phrases[idx + 1], st.phrases[idx]] = [st.phrases[idx], st.phrases[idx + 1]];
        focusIdx = idx + 1;
      } else {
        return;
      }
      savePhrasePrefs();
      renderPhraseList();
      syncPhrasesUI();
      if (focusIdx >= 0) {
        const nextBtn = $('gpPhraseList')?.querySelector(`button[data-act="${act}"][data-idx="${focusIdx}"]:not(:disabled)`);
        const nextInp = $('gpPhraseList')?.querySelector(`input[data-idx="${focusIdx}"]`);
        (nextBtn || nextInp)?.focus();
      }
    });
    $('gpPhraseList').addEventListener('input', e => {
      const inp = e.target.closest('input[data-idx]');
      if (!inp) return;
      const idx = Number(inp.dataset.idx);
      if (!Number.isInteger(idx) || idx < 0 || idx >= st.phrases.length) return;
      st.phrases[idx] = inp.value;
      savePhrasePrefs();
    });
    populateFontAndPackSelects();
    syncColorSwatches();
    renderAutoChips();
    renderPhraseList();
    $('gpMore').onclick = () => { st.shown += PAGE; render(); };
    $('gpForget').onclick = forgetAlbum;
    $('gpAdd').onclick = addSelected;
    $('gpGrid').addEventListener('click', e => {
      const card = e.target.closest('[data-id]');
      if (!card) return;
      const item = st.items.find(x => x.id === card.dataset.id);
      if (!item) return;
      if (!st.selected.has(item.id) && st.selected.size >= MAX_PICK) {
        toast(`Máximo ${MAX_PICK} por reel. Agregá estas y después elegí más.`);
        return;
      }
      if (st.selected.has(item.id)) st.selected.delete(item.id); else st.selected.set(item.id, item);
      card.classList.toggle('sel', st.selected.has(item.id));
      card.querySelector('.gp-check').textContent = st.selected.has(item.id) ? '✓' : '';
      syncSel();
    });
    return dlg;
  }

  function syncSel() {
    const used = st.used.size ? ` · ${st.used.size} ya usada${st.used.size === 1 ? '' : 's'}` : '';
    const cap = Math.min(MAX_PICK, st.items.length || MAX_PICK);
    $('gpSelCount').textContent = `${st.selected.size} elegida${st.selected.size === 1 ? '' : 's'}${st.items.length ? ` de ${st.items.length}` : ''}${st.items.length > MAX_PICK ? ` (máx. ${cap})` : ''}${used}`;
    $('gpAdd').disabled = !st.selected.size || st.busy;
    $('gpClear').hidden = !st.selected.size;
    $('gpSelectAll').hidden = !st.items.length || st.selected.size >= cap;
    $('gpForget').hidden = !st.items.length;
    $('gpAsk').hidden = !st.items.length;
    $('gpOpts').hidden = !st.items.length;
    $('gpOptsSub').hidden = !$('gpCleanMode')?.checked;
    $('gpPhrasesBox').hidden = !st.items.length;
    syncPhrasesUI();
    syncChip();
  }

  function populateFontAndPackSelects() {
    const fontSel = $('gpPhraseFont');
    if (fontSel) {
      const fonts = Array.isArray(window.ReelPresets?.fonts) && window.ReelPresets.fonts.length
        ? window.ReelPresets.fonts
        : FALLBACK_FONTS;
      fontSel.innerHTML = fonts.map(f => `<option value="${esc(f.id)}">${esc(f.label || f.id)}</option>`).join('');
      if (!fonts.some(f => f.id === st.phraseFont)) st.phraseFont = fonts[0].id;
      fontSel.value = st.phraseFont;
    }
    const packSel = $('gpAutoPack');
    if (packSel) {
      const builtIn = Object.entries(AUTO_PACKS)
        .map(([id, p]) => `<option value="${esc(id)}">${esc(p.label)}</option>`)
        .join('');
      let html = `<optgroup label="✨ Packs rápidos">${builtIn}</optgroup>`;
      const themes = Array.isArray(window.ReelsIdeaLibrary?.themes) ? window.ReelsIdeaLibrary.themes : [];
      if (themes.length) {
        const libOpts = themes
          .slice(0, 40)
          .map(t => `<option value="lib:${esc(t.id)}">${esc(t.label || t.id)}</option>`)
          .join('');
        html += `<optgroup label="📚 Biblioteca de la Fábrica">${libOpts}</optgroup>`;
      }
      packSel.innerHTML = html;
      const valid = [...packSel.options].some(o => o.value === st.autoPack);
      if (!valid) st.autoPack = 'inspiracion';
      packSel.value = st.autoPack;
    }
  }

  function getPackPhrases(packId, count = 8) {
    if (String(packId || '').startsWith('lib:') && typeof window.ReelsIdeaLibrary?.pick === 'function') {
      const themeId = String(packId).slice(4);
      try {
        const picked = window.ReelsIdeaLibrary.pick(themeId, Math.max(count, 10)) || [];
        const hooks = [...new Set(picked.map(x => String(x?.hook || '').trim()).filter(Boolean))];
        if (hooks.length) return hooks;
      } catch {}
    }
    return AUTO_PACKS[packId]?.phrases || AUTO_PACKS.inspiracion.phrases;
  }

  function renderAutoChips() {
    const box = $('gpAutoChips');
    if (!box) return;
    const pool = getPackPhrases(st.autoPack, 10);
    const start = st.packCursor % Math.max(1, pool.length);
    const suggestions = [];
    for (let i = 0; i < Math.min(5, pool.length); i++) {
      suggestions.push(pool[(start + i) % pool.length]);
    }
    box.innerHTML = suggestions.map(p => `<button type="button" class="gp-chip" data-phrase="${esc(p)}" title="Agregar: ${esc(p)}">＋ ${esc(p)}</button>`).join('');
  }

  function fillFromPack(replaceAll) {
    const pool = getPackPhrases(st.autoPack, 12);
    if (!pool.length) return;
    const selN = st.selected.size;
    const target = Math.max(4, Math.min(6, selN >= 6 ? 6 : selN >= 4 ? selN : 4));
    if (replaceAll) st.packCursor = (st.packCursor + target) % pool.length;
    const existing = new Set(st.phrases.map(s => String(s || '').trim().toLowerCase()));
    const picked = [];
    for (let i = 0; i < pool.length && picked.length < target; i++) {
      const cand = pool[(st.packCursor + i) % pool.length];
      if (!replaceAll && existing.has(String(cand || '').trim().toLowerCase())) continue;
      picked.push(cand);
    }
    if (!replaceAll) st.packCursor = (st.packCursor + target) % pool.length;
    if (replaceAll) {
      st.phrases = picked;
    } else {
      if (!picked.length) {
        toast('Ya agregaste todas las frases de este pack.');
        renderAutoChips();
        return;
      }
      addPhrases(picked);
      renderAutoChips();
      return;
    }
    st.phrasesOn = true;
    if ($('gpPhrasesOn')) $('gpPhrasesOn').checked = true;
    savePhrasePrefs();
    renderAutoChips();
    renderPhraseList();
    syncPhrasesUI();
  }

  function addPhrases(list) {
    let added = 0;
    for (const raw of list) {
      const clean = String(raw || '').trim();
      if (!clean) continue;
      if (st.phrases.length >= 30) {
        toast('Máximo 30 frases por reel.');
        break;
      }
      st.phrases.push(clean.slice(0, 160));
      added++;
    }
    if (!added) return;
    if (!st.phrasesOn) {
      st.phrasesOn = true;
      if ($('gpPhrasesOn')) $('gpPhrasesOn').checked = true;
    }
    savePhrasePrefs();
    renderPhraseList();
    syncPhrasesUI();
  }

  function addFromInput() {
    const inp = $('gpPhraseInput');
    if (!inp) return;
    const val = (inp.value || '').trim();
    if (!val) return;
    addPhrases([val]);
    inp.value = '';
    inp.focus();
  }

  function renderPhraseList() {
    const listEl = $('gpPhraseList');
    if (!listEl) return;
    if (!st.phrases.length) {
      listEl.innerHTML = '';
      return;
    }
    listEl.innerHTML = st.phrases.map((txt, idx) => `
      <div class="gp-prow">
        <span class="gp-pnum">#${idx + 1}</span>
        <input type="text" data-idx="${idx}" value="${esc(txt)}" maxlength="160" aria-label="Frase ${idx + 1}">
        <button type="button" class="gp-pbtn" data-act="up" data-idx="${idx}" title="Subir"${idx === 0 ? ' disabled' : ''}>↑</button>
        <button type="button" class="gp-pbtn" data-act="down" data-idx="${idx}" title="Bajar"${idx === st.phrases.length - 1 ? ' disabled' : ''}>↓</button>
        <button type="button" class="gp-pbtn" data-act="del" data-idx="${idx}" title="Quitar">✕</button>
      </div>`).join('');
  }

  function syncColorSwatches() {
    if (!dlgRef) return;
    const cur = String(st.phraseColor || '').toLowerCase();
    dlgRef.querySelectorAll('.gp-swatch').forEach(btn => {
      btn.classList.toggle('active', String(btn.dataset.color || '').toLowerCase() === cur);
    });
  }

  function syncPhrasesUI() {
    const body = $('gpPhrasesBody');
    const chk = $('gpPhrasesOn');
    const badge = $('gpPhrasesBadge');
    const summary = $('gpPhraseSummary');
    const clearBtn = $('gpPhraseClear');
    const cleanCount = st.phrases.filter(s => String(s || '').trim()).length;
    if (chk) chk.checked = st.phrasesOn;
    if (body) body.hidden = !st.phrasesOn;
    if (badge) badge.textContent = st.phrasesOn ? `${cleanCount} frase${cleanCount === 1 ? '' : 's'}` : 'Desactivado';
    if (summary) {
      summary.textContent = cleanCount
        ? `${cleanCount} frase${cleanCount === 1 ? '' : 's'} · se repartirán automáticamente en el video`
        : 'Agregá frases manualmente o elegí un pack automático.';
    }
    if (clearBtn) clearBtn.hidden = !st.phrases.length;
  }

  function render() {
    $('gpGrid').innerHTML = st.items.slice(0, st.shown).map(it => {
      const sel = st.selected.has(it.id);
      const used = st.used.has(it.id);
      return `
      <div class="gp-item${sel ? ' sel' : ''}${used ? ' used' : ''}" data-id="${esc(it.id)}">
        <img src="${esc(it.thumb)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">
        <span class="gp-check">${sel ? '✓' : ''}</span>
        ${used ? '<span class="gp-used">Ya usada</span>' : ''}
        ${it.type === 'video' ? '<span class="gp-vid">▶ Video</span>' : ''}
      </div>`;
    }).join('');
    $('gpMore').hidden = st.items.length <= st.shown;
    $('gpMore').textContent = `Mostrar más fotos (${st.items.length - Math.min(st.shown, st.items.length)} restantes)`;
  }

  /** Botón flotante para volver al álbum mientras esté abierto en esta sesión. */
  function syncChip() {
    let chip = $('gpChip');
    if (!st.items.length) { chip?.remove(); return; }
    if (!chip) {
      chip = document.createElement('button');
      chip.type = 'button';
      chip.id = 'gpChip';
      chip.title = 'Elegir más fotos del álbum de Google Fotos para otro reel';
      chip.onclick = openDialog;
      document.body.appendChild(chip);
    }
    chip.textContent = `📷 Álbum abierto · ${st.items.length} fotos${st.used.size ? ` (${st.used.size} usadas)` : ''}`;
  }

  function forgetAlbum() {
    st.items = [];
    st.selected.clear();
    st.used.clear();
    st.shown = PAGE;
    st.url = '';
    render();
    $('gpStatus').textContent = 'Álbum cerrado. Pegá otro enlace para trabajar con otras fotos.';
    syncSel();
  }

  let dlgRef = null;
  function openDialog() {
    dlgRef = dlgRef || build();
    populateFontAndPackSelects();
    renderAutoChips();
    renderPhraseList();
    if (!dlgRef.open) dlgRef.showModal();
    if (st.items.length) $('gpStatus').textContent = 'El álbum sigue abierto: elegí las fotos para el próximo reel.';
    syncSel();
    setTimeout(() => (st.items.length ? $('gpAdd') : $('gpUrl'))?.focus(), 50);
  }

  async function loadAlbum() {
    const url = ($('gpUrl').value || '').trim();
    if (!/^https:\/\/(photos\.app\.goo\.gl|photos\.google\.com|goo\.gl)\//i.test(url)) {
      $('gpStatus').textContent = '❌ Pegá un enlace de álbum compartido (photos.app.goo.gl/... o photos.google.com/share/...).';
      return;
    }
    $('gpLoad').disabled = true;
    $('gpStatus').textContent = '🔎 Leyendo el álbum…';
    try {
      const runLoad = async () => {
        const res = await apiFetch(`/api/agency/admin/google-photos/album?url=${encodeURIComponent(url)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || `Error ${res.status}`);
        return data;
      };
      const data = window.KSLoading?.withOverlay
        ? await window.KSLoading.withOverlay({ title: 'Abriendo álbum de Google Fotos…', detail: 'Leyendo todas las fotos y videos del enlace compartido.' }, runLoad)
        : await runLoad();
      if (url !== st.url) st.used.clear();
      st.items = data.items || [];
      st.selected.clear();
      st.shown = PAGE;
      st.url = url;
      try { localStorage.setItem(LAST_KEY, url); } catch {}
      render();
      const vids = st.items.filter(it => it.type === 'video').length;
      $('gpStatus').textContent = `✅ Álbum abierto: ${st.items.length} elemento(s)${vids ? ` (${vids} video${vids === 1 ? '' : 's'})` : ''}${data.total > st.items.length ? ` · se leen los primeros ${st.items.length} de ${data.total}` : ''}. Todavía no se bajó ninguna.`;
    } catch (err) {
      $('gpStatus').textContent = `❌ ${err.message}`;
    } finally {
      $('gpLoad').disabled = false;
      syncSel();
    }
  }

  /** Baja el archivo: los enlaces de Google Fotos van directo por el proxy local (Google bloquea CORS
   *  y los videos iPhone .MOV/HEVC se convierten solos a MP4 H.264 compatible con el navegador). */
  async function download(url, isVideoHint = false) {
    const isGooglePhoto = /^https:\/\/lh[3-6]\.googleusercontent\.com\//i.test(String(url || ''));
    if (!isGooglePhoto) {
      try {
        const r = await fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer' });
        const ct = String(r.headers.get('content-type') || '');
        if (r.ok && /^(image|video)\//i.test(ct)) return await r.blob();
      } catch {}
    }
    const compat = isVideoHint ? '&compat=1' : '';
    const res = await apiFetch(`/api/agency/admin/media-proxy?url=${encodeURIComponent(url)}${compat}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `No se pudo descargar (${res.status})`);
    }
    return res.blob();
  }

  function injectFiles(files) {
    const input = $('mediaFiles');
    if (!input) throw new Error('No encontré dónde cargar los archivos en la Fábrica.');
    const dt = new DataTransfer();
    files.forEach(f => dt.items.add(f));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function addSelected() {
    if (!st.selected.size) return;
    st.busy = true;
    syncSel();
    const files = [];
    const failed = [];
    const totalToDownload = st.selected.size;
    window.KSLoading?.show({ title: `Bajando ${totalToDownload} archivo(s) del álbum…`, detail: 'Preparando fotos y videos para la Fábrica.' });
    let i = 0;
    try {
      for (const it of st.selected.values()) {
        i++;
        $('gpStatus').textContent = `⬇️ Bajando ${i}/${totalToDownload}…`;
        window.KSLoading?.update({ title: `Bajando ${i} de ${totalToDownload} del álbum…`, detail: it.type === 'video' ? 'Descargando y adaptando video…' : 'Descargando foto en buena calidad…' });
        try {
          const blob = await download(it.url, it.type === 'video');
          const isVideo = it.type === 'video' || String(blob.type).startsWith('video/');
          const ext = isVideo ? 'mp4' : (String(blob.type).includes('png') ? 'png' : String(blob.type).includes('webp') ? 'webp' : 'jpg');
          files.push(new File([blob], `gfotos-${i}-${it.id.slice(-8)}.${ext}`, { type: blob.type || (isVideo ? 'video/mp4' : 'image/jpeg') }));
          st.used.add(it.id);
          st.selected.delete(it.id);
        } catch (err) {
          failed.push(`${it.type === 'video' ? 'video' : 'foto'} ${i}: ${err.message}`);
        }
      }
    } finally {
      window.KSLoading?.hide();
    }
    st.busy = false;
    if (!files.length) {
      $('gpStatus').textContent = `❌ No se pudo bajar ningún archivo. ${failed[0] || ''}`;
      syncSel();
      return;
    }
    const cleanMode = Boolean($('gpCleanMode')?.checked);
    normalizePhraseOpts();
    // Si escribió una frase y olvidó apretar Enter / Agregar, la sumamos igual
    if (($('gpPhraseInput')?.value || '').trim()) addFromInput();
    const activePhrases = st.phrases.map(s => String(s || '').trim()).filter(Boolean);
    const opts = {
      txStyle: $('gpTxStyle')?.value || 'varied',
      fxStyle: $('gpFxStyle')?.value || 'vivid-kb',
      photoDur: Number($('gpPhotoDur')?.value) || 1.8,
      phrasesEnabled: Boolean(st.phrasesOn && activePhrases.length),
      phrases: activePhrases,
      phraseFont: st.phraseFont,
      phraseMotion: st.phraseMotion,
      phrasePosition: st.phrasePos,
      phraseColor: st.phraseColor
    };
    if (cleanMode && typeof window.__reelsCreateCleanAlbumReel === 'function') {
      const rowIdx = await window.__reelsCreateCleanAlbumReel(files, opts);
      if (rowIdx < 0) {
        $('gpStatus').textContent = '❌ No se pudo cargar ninguna de las fotos/videos en la Fábrica.';
        syncSel();
        return;
      }
      const pMsg = opts.phrasesEnabled ? ' + frases distribuidas' : '';
      toast(`✨ ${files.length} medio(s) en un reel limpio con transiciones y efectos automáticos${pMsg}.`);
    } else {
      let appliedCount = 0;
      if (typeof window.__reelsImportAlbumMedia === 'function') {
        appliedCount = await window.__reelsImportAlbumMedia(files, opts);
      } else {
        injectFiles(files);
        if (opts.phrasesEnabled && typeof window.__reelsApplyAlbumPhrases === 'function') {
          appliedCount = window.__reelsApplyAlbumPhrases(opts) || 0;
        }
      }
      const pMsg = opts.phrasesEnabled && appliedCount ? ` + ${appliedCount} frase(s)` : '';
      toast(`📷 ${files.length} medio(s) agregados al reel${pMsg}. El álbum sigue abierto: tocá «📷 Álbum abierto» para elegir más.`);
    }
    render();
    if (failed.length) {
      $('gpStatus').textContent = `⚠️ Se agregaron ${files.length}; fallaron ${failed.length} (siguen marcadas): ${failed.slice(0, 2).join(' · ')}`;
      syncSel();
      return;
    }
    syncSel();
    $('gphotosDlg').close();
  }

  function install() {
    if ($('openGooglePhotosBtn')) return;
    const toolsPanel = document.getElementById('toolsMenuPanel');
    const anchor = document.querySelector('.quick-video-actions .upload-cta-btn');
    if (!toolsPanel && !anchor) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'openGooglePhotosBtn';
    btn.className = toolsPanel ? 'dropdown-item' : 'secondary-btn';
    if (toolsPanel) btn.setAttribute('role', 'menuitem');
    btn.title = 'Usar fotos de un álbum compartido de Google Fotos sin subirlas a Material';
    btn.textContent = '📷 Álbum de Google Fotos';
    btn.onclick = () => {
      document.getElementById('toolsMenuDropdown')?.removeAttribute('open');
      openDialog();
    };
    if (toolsPanel) toolsPanel.appendChild(btn);
    else anchor.insertAdjacentElement('afterend', btn);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
