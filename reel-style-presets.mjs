/**
 * reel-style-presets.mjs — Estilos elegantes para los reels que arma el servidor (ffmpeg).
 * ─────────────────────────────────────────────────────────────
 * Antes todos los reels automáticos salían iguales (caja negra + letra blanca).
 * Ahora cada reel de un lote usa un estilo distinto: posición del texto, fondo,
 * colores, tipografía, tratamiento de color y aparición suave del texto.
 */
import fs from 'fs';

const FONT_CANDIDATES = {
  sansBold: [
    '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf', '/usr/share/fonts/google-noto/NotoSans-Bold.ttf',
    '/usr/share/fonts/noto/NotoSans-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf'
  ],
  sans: [
    '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf', '/usr/share/fonts/google-noto/NotoSans-Regular.ttf',
    '/usr/share/fonts/noto/NotoSans-Regular.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf', '/usr/share/fonts/TTF/DejaVuSans.ttf'
  ],
  serifBold: [
    '/usr/share/fonts/truetype/noto/NotoSerif-Bold.ttf', '/usr/share/fonts/google-noto/NotoSerif-Bold.ttf',
    '/usr/share/fonts/noto/NotoSerif-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf', '/usr/share/fonts/TTF/DejaVuSerif-Bold.ttf'
  ]
};

export function resolveOverlayFonts() {
  const pick = list => list.find(p => fs.existsSync(p)) || '';
  const sansBold = pick(FONT_CANDIDATES.sansBold);
  const sans = pick(FONT_CANDIDATES.sans) || sansBold;
  const serifBold = pick(FONT_CANDIDATES.serifBold) || sansBold;
  return { sansBold: sansBold || sans, sans, serifBold };
}

// Paletas sobrias alineadas con los carruseles editoriales (azul noche, grafito/oro, papel crema, salvia, perla).
const CURATED_STYLES = [
  { id: 'azul-noche-ejecutivo', hookFont: 'sansBold', hookColor: '#f4f7fb', accent: '#d4a359', position: 'center', box: 'soft', boxColor: '0x071326@0.76', grade: 'cool', hookSize: 68, upper: false },
  { id: 'grafito-oro-mate', hookFont: 'serifBold', hookColor: '#f5f4f0', accent: '#c5a572', position: 'center', box: 'soft', boxColor: '0x131315@0.78', grade: 'cine', hookSize: 66, upper: false },
  { id: 'papel-crema-editorial', hookFont: 'serifBold', hookColor: '#1d1b18', accent: '#b05a3c', position: 'center', box: 'soft', boxColor: '0xf4efe6@0.90', grade: 'soft', hookSize: 64, upper: false },
  { id: 'editorial-dorado', hookFont: 'serifBold', hookColor: '#fffaf0', accent: '#e8c27a', position: 'center', box: 'band', boxColor: 'black@0.38', grade: 'warm', hookSize: 64, upper: false },
  { id: 'titular-superior', hookFont: 'sansBold', hookColor: '#ffffff', accent: '#f5d58a', position: 'top', box: 'none', grade: 'neutral', hookSize: 66, upper: true },
  { id: 'subtitulo-cine', hookFont: 'sansBold', hookColor: '#ffffff', accent: '#e5e7eb', position: 'bottom', box: 'pill', boxColor: 'black@0.55', grade: 'cine', hookSize: 52, upper: false },
  { id: 'rosa-empolvado', hookFont: 'serifBold', hookColor: '#fff5f7', accent: '#f4b6c2', position: 'center', box: 'soft', boxColor: '0x2b1a22@0.42', grade: 'soft', hookSize: 62, upper: false },
  { id: 'salvia-minimal', hookFont: 'sansBold', hookColor: '#f7fbf8', accent: '#a8d5ba', position: 'top', box: 'soft', boxColor: '0x13241c@0.40', grade: 'cool', hookSize: 58, upper: false },
  { id: 'perla-lujo', hookFont: 'serifBold', hookColor: '#ffffff', accent: '#d9d3c7', position: 'bottom', box: 'band', boxColor: 'black@0.34', grade: 'mono-warm', hookSize: 60, upper: true },
  { id: 'impacto-limpio', hookFont: 'sansBold', hookColor: '#ffffff', accent: '#ffd166', position: 'center', box: 'none', grade: 'contrast', hookSize: 72, upper: true },
  { id: 'revista', hookFont: 'serifBold', hookColor: '#fffdf8', accent: '#c9a96e', position: 'top', box: 'band', boxColor: '0x161616@0.45', grade: 'warm', hookSize: 60, upper: false }
];


// ── Variedad automática ─────────────────────────────────────────
// Además de los 8 estilos curados, se generan combinaciones de paleta × posición × tipo de caja
// (tipografía, tratamiento de color, tamaño y mayúsculas varían de forma determinista).
// Así cada reel automático se ve distinto sin que nadie tenga que elegir nada.
const PALETTES = [
  { id: 'marfil',   hook: '#fffaf0', accent: '#e8c27a', box: 'black@0.38' },
  { id: 'rosa',     hook: '#fff5f7', accent: '#f4b6c2', box: '0x2b1a22@0.42' },
  { id: 'salvia',   hook: '#f7fbf8', accent: '#a8d5ba', box: '0x13241c@0.40' },
  { id: 'perla',    hook: '#ffffff', accent: '#d9d3c7', box: 'black@0.34' },
  { id: 'cielo',    hook: '#f4fbff', accent: '#9fd3ff', box: '0x0e2236@0.42' },
  { id: 'coral',    hook: '#fff7f3', accent: '#ff9f8a', box: '0x2a1410@0.42' },
  { id: 'lavanda',  hook: '#faf7ff', accent: '#c4b5fd', box: '0x1c1530@0.42' },
  { id: 'menta',    hook: '#ffffff', accent: '#7cf5c7', box: '0x08201a@0.45' },
  { id: 'arena',    hook: '#fffdf8', accent: '#d8b98a', box: '0x20180f@0.40' },
  { id: 'limon',    hook: '#ffffff', accent: '#ffe66d', box: 'black@0.45' }
];
const POSITIONS = ['top', 'upper', 'center', 'lower', 'bottom'];
const BOXES = ['none', 'band', 'soft', 'pill', 'outline'];
const GRADE_KEYS = ['neutral', 'warm', 'cool', 'soft', 'cine', 'mono-warm', 'contrast'];
const SIZES = [54, 58, 60, 62, 66, 70];

function buildGeneratedStyles() {
  const out = [];
  let n = 0;
  for (const pal of PALETTES) {
    for (const position of POSITIONS) {
      for (const box of BOXES) {
        n += 1;
        out.push({
          id: `${pal.id}-${position}-${box}`,
          hookFont: n % 3 === 0 ? 'sansBold' : 'serifBold',
          hookColor: pal.hook,
          accent: pal.accent,
          position,
          box,
          boxColor: pal.box,
          grade: GRADE_KEYS[(n * 3) % GRADE_KEYS.length],
          hookSize: SIZES[(n * 5) % SIZES.length],
          upper: n % 4 === 0
        });
      }
    }
  }
  return out;
}

export const REEL_STYLES = [...CURATED_STYLES, ...buildGeneratedStyles()];

const GRADES = {
  neutral: 'eq=brightness=-0.03:contrast=1.05:saturation=1.03',
  warm: 'eq=brightness=-0.03:contrast=1.06:saturation=1.08,colorbalance=rs=0.04:gs=0.01:bs=-0.04',
  cool: 'eq=brightness=-0.03:contrast=1.05:saturation=1.0,colorbalance=rs=-0.03:bs=0.04',
  soft: 'eq=brightness=0.0:contrast=0.98:saturation=0.95,colorbalance=rs=0.03:bs=0.01',
  cine: 'eq=brightness=-0.05:contrast=1.10:saturation=0.92,vignette=PI/5',
  'mono-warm': 'eq=saturation=0.35:contrast=1.06,colorbalance=rs=0.05:bs=-0.03',
  contrast: 'eq=brightness=-0.04:contrast=1.14:saturation=1.1'
};

// Memoria de los últimos estilos usados (para no repetir reel tras reel aunque se pidan de a uno).
const recentStyleIds = [];

function seededRandom(seed) {
  let a = (Math.abs(Math.floor(Number(seed) || Date.now())) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Elige estilos distintos para un lote: al azar, sin repetir dentro del lote y evitando
 * los últimos usados. preferredIds limita el conjunto; blockedIds excluye estilos.
 */
export function pickReelStyles(count, seed = Date.now(), preferredIds = [], blockedIds = []) {
  let pool = preferredIds.length ? REEL_STYLES.filter(s => preferredIds.includes(s.id)) : REEL_STYLES;
  if (blockedIds.length) pool = pool.filter(s => !blockedIds.includes(s.id));
  if (!pool.length) pool = REEL_STYLES;
  const rnd = seededRandom(seed);
  const avoid = new Set(recentStyleIds.slice(-Math.min(24, Math.floor(pool.length / 2))));
  const picked = [];
  const used = new Set();
  for (let i = 0; i < count; i++) {
    let candidates = pool.filter(s => !used.has(s.id) && !avoid.has(s.id));
    if (!candidates.length) candidates = pool.filter(s => !used.has(s.id));
    if (!candidates.length) { used.clear(); candidates = pool; }
    const choice = candidates[Math.floor(rnd() * candidates.length)];
    used.add(choice.id);
    picked.push(choice);
  }
  for (const s of picked) recentStyleIds.push(s.id);
  if (recentStyleIds.length > 60) recentStyleIds.splice(0, recentStyleIds.length - 60);
  return picked;
}

function fadeAlpha(start, len = 0.45) {
  const a = Number(start).toFixed(2);
  // Las comas dentro de la expresión se escapan para que ffmpeg no las tome como separador de filtros.
  return `alpha='if(lt(t\\,${a})\\,0\\,if(lt(t\\,${a}+${len})\\,(t-${a})/${len}\\,1))'`;
}

/**
 * Devuelve la lista de filtros ffmpeg (después de escalar y recortar a 1080x1920).
 * Los textos deben venir ya escapados para drawtext y con saltos de línea.
 */
export function buildStyledOverlayFilters(style, { hookText = '', revealText = '', handleText = '', dur = 8, fonts = resolveOverlayFonts(), hookLines = 2, revealLines = 2 } = {}) {
  const f = [GRADES[style.grade] || GRADES.neutral];
  const hookFont = fonts[style.hookFont] || fonts.sansBold;
  const bodyFont = fonts.sans || fonts.sansBold;
  if (!hookFont) return f; // sin fuentes no se puede escribir texto
  const revealAt = Math.max(1.2, Math.min(dur - 2, dur * 0.32));
  const hookSize = style.hookSize || 62;
  const revealSize = Math.round(hookSize * 0.68);
  const hookH = hookLines * (hookSize + 14);
  const revealH = revealLines * (revealSize + 12);
  const blockH = hookH + 40 + revealH;
  const POS_Y = {
    top: 260,
    upper: 520,
    center: Math.round((1920 - blockH) / 2),
    lower: 1920 - 600 - blockH,
    bottom: 1920 - 380 - blockH
  };
  const top = Math.max(150, POS_Y[style.position] ?? POS_Y.center);
  const revealY = top + hookH + 40;

  if (style.box === 'band') f.push(`drawbox=x=0:y=${top - 50}:w=1080:h=${blockH + 100}:color=${style.boxColor}:t=fill`);
  if (style.box === 'soft') f.push(`drawbox=x=60:y=${top - 44}:w=960:h=${blockH + 88}:color=${style.boxColor}:t=fill`);
  if (style.box === 'outline') {
    f.push(`drawbox=x=60:y=${top - 44}:w=960:h=${blockH + 88}:color=${style.boxColor}:t=fill`);
    f.push(`drawbox=x=60:y=${top - 44}:w=960:h=${blockH + 88}:color=${style.accent}@0.9:t=3`);
  }
  if (style.box === 'pill') f.push(`drawbox=x=70:y=${top - 30}:w=940:h=${blockH + 60}:color=${style.boxColor}:t=fill`);
  // Línea de acento fina sobre el titular (detalle editorial)
  if (style.box !== 'pill' && style.box !== 'outline') f.push(`drawbox=x=(1080-120)/2:y=${top - 22}:w=120:h=4:color=${style.accent}@0.95:t=fill`);

  const shadow = style.box === 'none' ? ':shadowcolor=black@0.75:shadowx=0:shadowy=4:borderw=2:bordercolor=black@0.55' : ':shadowcolor=black@0.45:shadowx=0:shadowy=2';
  if (hookText) {
    f.push(`drawtext=fontfile='${hookFont}':text='${hookText}':fontcolor=${style.hookColor}:fontsize=${hookSize}:line_spacing=14:x=(w-text_w)/2:y=${top}${shadow}:${fadeAlpha(0.15)}`);
  }
  if (revealText) {
    f.push(`drawtext=fontfile='${bodyFont}':text='${revealText}':fontcolor=${style.accent}:fontsize=${revealSize}:line_spacing=12:x=(w-text_w)/2:y=${revealY}${shadow}:${fadeAlpha(revealAt)}`);
  }
  if (handleText) {
    f.push(`drawtext=fontfile='${bodyFont}':text='${handleText}':fontcolor=white@0.85:fontsize=32:x=(w-text_w)/2:y=h-170:shadowcolor=black@0.6:shadowx=0:shadowy=2`);
  }
  return f;
}

/** Cantidad de caracteres por línea según el tamaño y si va en mayúsculas (para que no se corte). */
export function hookWrapWidth(style) {
  const factor = style.upper ? 0.66 : 0.56;
  return Math.max(12, Math.floor(940 / ((style.hookSize || 62) * factor)));
}
export function revealWrapWidth(style) {
  return Math.max(18, Math.floor(940 / (Math.round((style.hookSize || 62) * 0.68) * 0.55)));
}

/** Texto de pantalla para la segunda parte: la invitación a interactuar (corta), sin emojis. */
export function overlayRevealText(reveal = '') {
  const clean = String(reveal).replace(/\p{Extended_Pictographic}|️/gu, '').replace(/\s+/g, ' ').trim();
  const sentences = clean.match(/[^.!?¿¡]*[¿¡]?[^.!?]*[.!?]+|[^.!?]+$/g)?.map(s => s.trim()).filter(Boolean) || [clean];
  // Tomar desde el final la invitación completa (ej.: "¿Te pasó alguna vez? Contanos abajo.")
  let pick = sentences[sentences.length - 1] || clean;
  for (let i = sentences.length - 2; i >= 0 && (pick.length < 30 || /\?$/.test(sentences[i])) && (sentences[i].length + pick.length) < 95; i--) {
    pick = `${sentences[i]} ${pick}`;
    if (!/\?$/.test(sentences[i])) break;
  }
  return pick.length > 95 ? `${pick.slice(0, 92).trim()}…` : pick;
}

export function overlayHookText(hook = '', style = {}) {
  const clean = String(hook).replace(/\p{Extended_Pictographic}|️/gu, '').replace(/\s+/g, ' ').trim();
  return style.upper ? clean.toUpperCase() : clean;
}
