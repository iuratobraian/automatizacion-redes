/**
 * Motor de ESCENAS para HyperFrames (9:16).
 *
 * El reel se escribe como una página web determinista: cada escena es un bloque
 * (título, contador, tarjeta, pasos, sello, antes/después, llamado a la acción)
 * que entra y sale con movimiento, con subtítulos palabra a palabra.
 * `window.__timelines.reel.seek(t)` dibuja cualquier instante, por eso HyperFrames
 * puede convertirlo en MP4 cuadro por cuadro, sin generadores de video con IA ni créditos.
 *
 * Funciona en Node (render MP4) y en el navegador (vista previa con iframe srcdoc).
 */

const H_EDITORIAL = '"Playfair Display", Georgia, serif';
const H_SPACE = '"Space Grotesk", system-ui, sans-serif';
const H_SYNE = '"Syne", "Montserrat", sans-serif';
const H_CORMORANT = '"Cormorant Garamond", Georgia, serif';
const H_SORA = '"Sora", system-ui, sans-serif';
const H_BEBAS = '"Bebas Neue", "Montserrat", sans-serif';
const H_MONTS = '"Montserrat", system-ui, sans-serif';
const H_OUTFIT = '"Outfit", system-ui, sans-serif';
const H_FRAUNCES = '"Fraunces", Georgia, serif';
const B_JAKARTA = '"Plus Jakarta Sans", system-ui, sans-serif';

export const SCENE_BRANDS = {
  // 1. Editorial (5)
  crema: { id: 'crema', label: 'Crema & Coral', category: 'Editorial', featured: true, bg: '#f6eee3', bg2: '#efe2d1', ink: '#1f1a16', soft: '#6b5f55', accent: '#e8743b', good: '#2f9e5f', bad: '#d6453d', card: '#ffffff', dark: false, head: H_EDITORIAL, body: B_JAKARTA, pattern: 'dots', cardStyle: 'soft' },
  marfil: { id: 'marfil', label: 'Marfil & Olivo', category: 'Editorial', bg: '#f8f5ee', bg2: '#eae3d2', ink: '#1d241b', soft: '#606b5c', accent: '#5a7d4c', good: '#2f855a', bad: '#c53030', card: '#fffdf8', dark: false, head: H_FRAUNCES, body: B_JAKARTA, pattern: 'lines', cardStyle: 'border' },
  tinta: { id: 'tinta', label: 'Tinta & Papel', category: 'Editorial', bg: '#f3f1ec', bg2: '#e4e0d8', ink: '#111111', soft: '#55524b', accent: '#c83e2b', good: '#1e7e4f', bad: '#c83e2b', card: '#ffffff', dark: false, head: H_EDITORIAL, body: B_JAKARTA, pattern: 'grid', cardStyle: 'sharp' },
  pergamino: { id: 'pergamino', label: 'Pergamino & Vino', category: 'Editorial', bg: '#f4ebe1', bg2: '#e6d7c6', ink: '#26171a', soft: '#6f565b', accent: '#8c2d3b', good: '#2a7f62', bad: '#b83232', card: '#fdf9f5', dark: false, head: H_CORMORANT, body: B_JAKARTA, pattern: 'none', cardStyle: 'border' },
  vogue: { id: 'vogue', label: 'Vogue Blanco & Negro', category: 'Editorial', featured: true, bg: '#ffffff', bg2: '#efefef', ink: '#0d0d0d', soft: '#595959', accent: '#0d0d0d', good: '#15803d', bad: '#dc2626', card: '#fafafa', dark: false, head: H_FRAUNCES, body: B_JAKARTA, pattern: 'lines', cardStyle: 'sharp' },

  // 2. Noche & Tech (5)
  noche: { id: 'noche', label: 'Noche & Turquesa', category: 'Noche & Tech', featured: true, bg: '#0c1118', bg2: '#141c28', ink: '#f4f7fb', soft: '#9aa7b8', accent: '#35e0c2', good: '#35e0c2', bad: '#ff6b6b', card: '#18212e', dark: true, head: H_SPACE, body: B_JAKARTA, pattern: 'dots', cardStyle: 'soft' },
  cyber: { id: 'cyber', label: 'Cyber Neón Cian', category: 'Noche & Tech', featured: true, bg: '#070913', bg2: '#12162e', ink: '#eef6ff', soft: '#8d9ec4', accent: '#00f0ff', good: '#2ef2a4', bad: '#ff3d7f', card: '#11162b', dark: true, head: H_SYNE, body: B_JAKARTA, pattern: 'grid', cardStyle: 'glass' },
  matrix: { id: 'matrix', label: 'Terminal Verde', category: 'Noche & Tech', bg: '#060d09', bg2: '#0c1b12', ink: '#e8fff0', soft: '#7ea88e', accent: '#22c55e', good: '#4ade80', bad: '#f87171', card: '#0f2217', dark: true, head: H_SPACE, body: B_JAKARTA, pattern: 'grid', cardStyle: 'border' },
  vapor: { id: 'vapor', label: 'Vaporwave Violeta', category: 'Noche & Tech', bg: '#150b24', bg2: '#261242', ink: '#fdf4ff', soft: '#bfa3d9', accent: '#f43f5e', good: '#34d399', bad: '#fb7185', card: '#211138', dark: true, head: H_OUTFIT, body: B_JAKARTA, pattern: 'diag', cardStyle: 'glass' },
  ultravioleta: { id: 'ultravioleta', label: 'Ultravioleta Pro', category: 'Noche & Tech', featured: true, bg: '#0e0b1f', bg2: '#1c153d', ink: '#f5f3ff', soft: '#a59ec9', accent: '#8b5cf6', good: '#34d399', bad: '#fb7185', card: '#1a1436', dark: true, head: H_SORA, body: B_JAKARTA, pattern: 'mesh', cardStyle: 'soft' },

  // 3. Pop & Impacto (5)
  sol: { id: 'sol', label: 'Sol & Negro', category: 'Pop & Impacto', featured: true, bg: '#ffd84a', bg2: '#ffc700', ink: '#14110c', soft: '#4a4028', accent: '#14110c', good: '#0f8a4f', bad: '#c62828', card: '#fffbea', dark: false, head: H_SYNE, body: B_JAKARTA, pattern: 'dots', cardStyle: 'sharp' },
  acido: { id: 'acido', label: 'Lima Ácido', category: 'Pop & Impacto', bg: '#d9ff3f', bg2: '#b8f01a', ink: '#111408', soft: '#3f4722', accent: '#111408', good: '#15803d', bad: '#dc2626', card: '#f7ffe0', dark: false, head: H_BEBAS, body: B_JAKARTA, pattern: 'diag', cardStyle: 'sharp' },
  fuego: { id: 'fuego', label: 'Fuego & Carbón', category: 'Pop & Impacto', featured: true, bg: '#160b09', bg2: '#2b120d', ink: '#fff5f2', soft: '#c79b91', accent: '#ff5722', good: '#22c55e', bad: '#ff3b30', card: '#24120e', dark: true, head: H_MONTS, body: B_JAKARTA, pattern: 'rings', cardStyle: 'soft' },
  electrico: { id: 'electrico', label: 'Azul Eléctrico', category: 'Pop & Impacto', bg: '#0c27ff', bg2: '#0717a8', ink: '#ffffff', soft: '#bfd0ff', accent: '#ffe600', good: '#4ade80', bad: '#ff6b6b', card: '#1430c9', dark: true, head: H_SYNE, body: B_JAKARTA, pattern: 'dots', cardStyle: 'sharp' },
  comic: { id: 'comic', label: 'Cómic Pop', category: 'Pop & Impacto', bg: '#fff4d6', bg2: '#ffe4a3', ink: '#171717', soft: '#574c35', accent: '#ef4444', good: '#16a34a', bad: '#dc2626', card: '#ffffff', dark: false, head: H_BEBAS, body: B_JAKARTA, pattern: 'dots', cardStyle: 'border' },

  // 4. Belleza & Pastel (5)
  rosa: { id: 'rosa', label: 'Rosa & Fucsia', category: 'Belleza & Pastel', featured: true, bg: '#fdeef0', bg2: '#f8d9df', ink: '#2a1620', soft: '#7d5a68', accent: '#d6246e', good: '#2f9e75', bad: '#d6453d', card: '#ffffff', dark: false, head: H_CORMORANT, body: B_JAKARTA, pattern: 'dots', cardStyle: 'soft' },
  lavanda: { id: 'lavanda', label: 'Lavanda Suave', category: 'Belleza & Pastel', bg: '#f3effb', bg2: '#e4dcf6', ink: '#221b33', soft: '#6b6085', accent: '#7c3aed', good: '#10b981', bad: '#e11d48', card: '#ffffff', dark: false, head: H_FRAUNCES, body: B_JAKARTA, pattern: 'rings', cardStyle: 'soft' },
  durazno: { id: 'durazno', label: 'Durazno Glow', category: 'Belleza & Pastel', bg: '#fff1e8', bg2: '#ffdcc7', ink: '#2d1a12', soft: '#7d5b4c', accent: '#ea580c', good: '#16a34a', bad: '#dc2626', card: '#fffaf7', dark: false, head: H_OUTFIT, body: B_JAKARTA, pattern: 'mesh', cardStyle: 'soft' },
  menta: { id: 'menta', label: 'Menta Fresca', category: 'Belleza & Pastel', bg: '#eafaf4', bg2: '#d2f2e5', ink: '#112921', soft: '#4a7063', accent: '#059669', good: '#059669', bad: '#e11d48', card: '#ffffff', dark: false, head: H_SORA, body: B_JAKARTA, pattern: 'dots', cardStyle: 'soft' },
  perla: { id: 'perla', label: 'Perla & Rosé', category: 'Belleza & Pastel', bg: '#faf6f5', bg2: '#efe5e3', ink: '#292021', soft: '#786668', accent: '#be6a7a', good: '#2f9e75', bad: '#c94a4a', card: '#ffffff', dark: false, head: H_CORMORANT, body: B_JAKARTA, pattern: 'none', cardStyle: 'border' },

  // 5. Océano & Fresco (5)
  oceano: { id: 'oceano', label: 'Océano & Cielo', category: 'Océano & Fresco', bg: '#0b2545', bg2: '#13315c', ink: '#f2f7ff', soft: '#a9bcd6', accent: '#59b4ff', good: '#4cd6a0', bad: '#ff7a7a', card: '#16355f', dark: true, head: H_SORA, body: B_JAKARTA, pattern: 'dots', cardStyle: 'soft' },
  glaciar: { id: 'glaciar', label: 'Glaciar Polar', category: 'Océano & Fresco', bg: '#eef7fc', bg2: '#d7ecf8', ink: '#0f2537', soft: '#4c6d85', accent: '#0284c7', good: '#0d9488', bad: '#dc2626', card: '#ffffff', dark: false, head: H_OUTFIT, body: B_JAKARTA, pattern: 'lines', cardStyle: 'soft' },
  turquesa: { id: 'turquesa', label: 'Turquesa Caribe', category: 'Océano & Fresco', bg: '#082c30', bg2: '#0f474d', ink: '#ecfeff', soft: '#8ac5cb', accent: '#2dd4bf', good: '#34d399', bad: '#fb7185', card: '#123e44', dark: true, head: H_MONTS, body: B_JAKARTA, pattern: 'rings', cardStyle: 'glass' },
  laguna: { id: 'laguna', label: 'Laguna Profunda', category: 'Océano & Fresco', bg: '#071c2c', bg2: '#0c304a', ink: '#f0f9ff', soft: '#92b6cf', accent: '#38bdf8', good: '#34d399', bad: '#f87171', card: '#102b40', dark: true, head: H_SPACE, body: B_JAKARTA, pattern: 'grid', cardStyle: 'soft' },
  cielo: { id: 'cielo', label: 'Cielo Claro', category: 'Océano & Fresco', bg: '#f0f7ff', bg2: '#dcebff', ink: '#12263f', soft: '#536c8d', accent: '#2563eb', good: '#16a34a', bad: '#e11d48', card: '#ffffff', dark: false, head: H_SORA, body: B_JAKARTA, pattern: 'dots', cardStyle: 'border' },

  // 6. Lujo & Premium (5)
  obsidiana: { id: 'obsidiana', label: 'Obsidiana & Oro', category: 'Lujo & Premium', featured: true, bg: '#0a0a0c', bg2: '#16161b', ink: '#faf7f0', soft: '#a69d8b', accent: '#d4af37', good: '#4ade80', bad: '#f87171', card: '#141418', dark: true, head: H_EDITORIAL, body: B_JAKARTA, pattern: 'lines', cardStyle: 'border' },
  champagne: { id: 'champagne', label: 'Champagne & Seda', category: 'Lujo & Premium', featured: true, bg: '#f7f1e6', bg2: '#eadcc7', ink: '#231d15', soft: '#736552', accent: '#a87e38', good: '#2f855a', bad: '#c53030', card: '#fffcf7', dark: false, head: H_CORMORANT, body: B_JAKARTA, pattern: 'none', cardStyle: 'soft' },
  esmeralda: { id: 'esmeralda', label: 'Esmeralda Real', category: 'Lujo & Premium', featured: true, bg: '#071f18', bg2: '#0d3328', ink: '#f2fbf7', soft: '#8cb8a8', accent: '#d9b36c', good: '#34d399', bad: '#fb7185', card: '#102c23', dark: true, head: H_FRAUNCES, body: B_JAKARTA, pattern: 'rings', cardStyle: 'border' },
  burdeos: { id: 'burdeos', label: 'Burdeos Velvet', category: 'Lujo & Premium', bg: '#22090f', bg2: '#38101a', ink: '#fdf2f4', soft: '#c99ba6', accent: '#f0b86e', good: '#4ade80', bad: '#fb7185', card: '#2d0d15', dark: true, head: H_EDITORIAL, body: B_JAKARTA, pattern: 'mesh', cardStyle: 'glass' },
  bronce: { id: 'bronce', label: 'Bronce & Ónix', category: 'Lujo & Premium', bg: '#13100e', bg2: '#221c18', ink: '#f7f2ed', soft: '#ad9d91', accent: '#cd7f32', good: '#4ade80', bad: '#f87171', card: '#1c1714', dark: true, head: H_SYNE, body: B_JAKARTA, pattern: 'diag', cardStyle: 'soft' },

  // 7. Gastronomía & Cálido (5)
  terracota: { id: 'terracota', label: 'Terracota Artesanal', category: 'Gastronomía & Cálido', featured: true, bg: '#f8ece4', bg2: '#ecd4c5', ink: '#2b1912', soft: '#7d5c4e', accent: '#c2410c', good: '#15803d', bad: '#b91c1c', card: '#fffaf6', dark: false, head: H_FRAUNCES, body: B_JAKARTA, pattern: 'dots', cardStyle: 'soft' },
  espresso: { id: 'espresso', label: 'Espresso & Crema', category: 'Gastronomía & Cálido', featured: true, bg: '#1b130e', bg2: '#2e2017', ink: '#faf3eb', soft: '#bca694', accent: '#e09f5a', good: '#4ade80', bad: '#f87171', card: '#261a13', dark: true, head: H_EDITORIAL, body: B_JAKARTA, pattern: 'rings', cardStyle: 'soft' },
  matcha: { id: 'matcha', label: 'Matcha Latte', category: 'Gastronomía & Cálido', bg: '#eff5ea', bg2: '#dbe7d0', ink: '#1b2615', soft: '#5a6b50', accent: '#4d7c0f', good: '#15803d', bad: '#dc2626', card: '#fafdf7', dark: false, head: H_OUTFIT, body: B_JAKARTA, pattern: 'dots', cardStyle: 'soft' },
  azafran: { id: 'azafran', label: 'Azafrán & Especias', category: 'Gastronomía & Cálido', bg: '#fff5e0', bg2: '#fde2b0', ink: '#291a05', soft: '#75592f', accent: '#d97706', good: '#15803d', bad: '#dc2626', card: '#fffdf7', dark: false, head: H_MONTS, body: B_JAKARTA, pattern: 'diag', cardStyle: 'border' },
  canela: { id: 'canela', label: 'Canela & Vainilla', category: 'Gastronomía & Cálido', bg: '#f5ebe0', bg2: '#e3d5ca', ink: '#2c2018', soft: '#756052', accent: '#9c5221', good: '#2f855a', bad: '#c53030', card: '#fdfaf7', dark: false, head: H_CORMORANT, body: B_JAKARTA, pattern: 'lines', cardStyle: 'soft' },

  // 8. Urbano & Brutalista (5)
  cemento: { id: 'cemento', label: 'Cemento Urbano', category: 'Urbano & Brutalista', bg: '#e5e7eb', bg2: '#d1d5db', ink: '#111827', soft: '#4b5563', accent: '#ef4444', good: '#16a34a', bad: '#dc2626', card: '#f9fafb', dark: false, head: H_BEBAS, body: B_JAKARTA, pattern: 'grid', cardStyle: 'sharp' },
  asfalto: { id: 'asfalto', label: 'Asfalto & Naranja', category: 'Urbano & Brutalista', bg: '#18181b', bg2: '#27272a', ink: '#fafafa', soft: '#a1a1aa', accent: '#f97316', good: '#22c55e', bad: '#ef4444', card: '#222226', dark: true, head: H_MONTS, body: B_JAKARTA, pattern: 'diag', cardStyle: 'sharp' },
  grafito: { id: 'grafito', label: 'Grafito Minimal', category: 'Urbano & Brutalista', bg: '#111315', bg2: '#1d2024', ink: '#f3f4f6', soft: '#9ca3af', accent: '#e5e7eb', good: '#34d399', bad: '#f87171', card: '#191c20', dark: true, head: H_SPACE, body: B_JAKARTA, pattern: 'grid', cardStyle: 'border' },
  alerta: { id: 'alerta', label: 'Alerta Industrial', category: 'Urbano & Brutalista', bg: '#141414', bg2: '#212121', ink: '#ffffff', soft: '#a3a3a3', accent: '#facc15', good: '#4ade80', bad: '#ef4444', card: '#1c1c1c', dark: true, head: H_BEBAS, body: B_JAKARTA, pattern: 'diag', cardStyle: 'border' },
  neopunk: { id: 'neopunk', label: 'Neo Punk Magenta', category: 'Urbano & Brutalista', bg: '#140914', bg2: '#260f26', ink: '#fff0fb', soft: '#c797bf', accent: '#ec4899', good: '#34d399', bad: '#fb7185', card: '#1f0d1f', dark: true, head: H_SYNE, body: B_JAKARTA, pattern: 'grid', cardStyle: 'sharp' },

  // 9. Fintech & Pro (5)
  pizarra: { id: 'pizarra', label: 'Pizarra Ejecutiva', category: 'Fintech & Pro', featured: true, bg: '#0f172a', bg2: '#1e293b', ink: '#f8fafc', soft: '#94a3b8', accent: '#38bdf8', good: '#22c55e', bad: '#ef4444', card: '#172236', dark: true, head: H_SORA, body: B_JAKARTA, pattern: 'grid', cardStyle: 'soft' },
  cobalto: { id: 'cobalto', label: 'Cobalto Corporativo', category: 'Fintech & Pro', bg: '#f1f5f9', bg2: '#e2e8f0', ink: '#0f172a', soft: '#475569', accent: '#1d4ed8', good: '#16a34a', bad: '#dc2626', card: '#ffffff', dark: false, head: H_MONTS, body: B_JAKARTA, pattern: 'lines', cardStyle: 'border' },
  bosque: { id: 'bosque', label: 'Bosque Capital', category: 'Fintech & Pro', bg: '#091914', bg2: '#112b22', ink: '#f0fdf4', soft: '#86b5a0', accent: '#10b981', good: '#34d399', bad: '#f87171', card: '#0e241c', dark: true, head: H_SPACE, body: B_JAKARTA, pattern: 'dots', cardStyle: 'soft' },
  titanio: { id: 'titanio', label: 'Titanio & Índigo', category: 'Fintech & Pro', bg: '#f4f4f7', bg2: '#e4e4ec', ink: '#18181b', soft: '#52525b', accent: '#4f46e5', good: '#16a34a', bad: '#dc2626', card: '#ffffff', dark: false, head: H_OUTFIT, body: B_JAKARTA, pattern: 'grid', cardStyle: 'soft' },
  zafiro: { id: 'zafiro', label: 'Zafiro Analítico', category: 'Fintech & Pro', bg: '#091124', bg2: '#122142', ink: '#f0f6ff', soft: '#8ea8d1', accent: '#60a5fa', good: '#34d399', bad: '#fb7185', card: '#101b36', dark: true, head: H_SORA, body: B_JAKARTA, pattern: 'mesh', cardStyle: 'glass' },

  // 10. Cine & Orgánico (5)
  sepia: { id: 'sepia', label: 'Sepia Analógico', category: 'Cine & Orgánico', bg: '#efe4d4', bg2: '#dfd0b8', ink: '#292118', soft: '#6e5e4b', accent: '#9a5b25', good: '#2f855a', bad: '#c53030', card: '#f9f4ec', dark: false, head: H_EDITORIAL, body: B_JAKARTA, pattern: 'lines', cardStyle: 'border' },
  atardecer: { id: 'atardecer', label: 'Atardecer Cálido', category: 'Cine & Orgánico', bg: '#26111c', bg2: '#471b27', ink: '#fff4f0', soft: '#d1a3ab', accent: '#fb923c', good: '#4ade80', bad: '#fb7185', card: '#361623', dark: true, head: H_FRAUNCES, body: B_JAKARTA, pattern: 'mesh', cardStyle: 'soft' },
  aurora: { id: 'aurora', label: 'Aurora Boreal', category: 'Cine & Orgánico', featured: true, bg: '#08181e', bg2: '#102b33', ink: '#ecfeff', soft: '#87b7bf', accent: '#2dd4bf', good: '#4ade80', bad: '#fb7185', card: '#0e242b', dark: true, head: H_OUTFIT, body: B_JAKARTA, pattern: 'mesh', cardStyle: 'glass' },
  selva: { id: 'selva', label: 'Selva Botánica', category: 'Cine & Orgánico', bg: '#142419', bg2: '#1e3625', ink: '#f2f9f4', soft: '#96b89f', accent: '#a3e635', good: '#4ade80', bad: '#f87171', card: '#192e20', dark: true, head: H_FRAUNCES, body: B_JAKARTA, pattern: 'rings', cardStyle: 'soft' },
  arena: { id: 'arena', label: 'Arena & Sol', category: 'Cine & Orgánico', bg: '#f4ece1', bg2: '#e8dac6', ink: '#262018', soft: '#706352', accent: '#d97706', good: '#15803d', bad: '#b91c1c', card: '#fcf9f4', dark: false, head: H_OUTFIT, body: B_JAKARTA, pattern: 'rings', cardStyle: 'soft' }
};

export const SCENE_BRAND_LIST = Object.values(SCENE_BRANDS);
export const SCENE_BRAND_IDS = Object.keys(SCENE_BRANDS);

export function pickRotatedBrand(seed = 0, excludeIds = []) {
  const excluded = new Set(Array.isArray(excludeIds) ? excludeIds : []);
  const pool = SCENE_BRAND_IDS.filter(id => !excluded.has(id));
  const list = pool.length ? pool : SCENE_BRAND_IDS;
  const idx = Math.abs(Math.floor(Number(seed) || 0)) % list.length;
  return SCENE_BRANDS[list[idx]];
}

export function resolveBrand(input = {}) {
  const base = { ...(SCENE_BRANDS[input.brandId] || SCENE_BRANDS.crema) };
  const b = input.brand && typeof input.brand === 'object' ? input.brand : {};
  const hex = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? v : null);
  if (hex(b.accent)) base.accent = b.accent;
  if (hex(b.bg)) base.bg = b.bg;
  if (hex(b.ink)) base.ink = b.ink;
  return base;
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safeJson = o => JSON.stringify(o).replace(/<\//g, '<\\/').replace(/[\u2028\u2029]/g, ' ');

function fontLinks() {
  const fams = [
    'Playfair+Display:ital,wght@0,700;0,800;1,700',
    'Plus+Jakarta+Sans:wght@500;700;800',
    'Space+Grotesk:wght@500;700',
    'Syne:wght@700;800',
    'Cormorant+Garamond:ital,wght@0,600;1,600',
    'Sora:wght@600;800',
    'Bebas+Neue',
    'Montserrat:wght@700;800',
    'Outfit:wght@600;800',
    'Fraunces:ital,wght@0,700;1,700',
    // Look «moderno»: las mismas familias libres del editor de plantillas
    'Archivo:ital,wdth,wght@1,125,900',
    'Anton',
    'Rubik:ital,wght@1,900',
    'Russo+One',
    'Barlow:ital,wght@1,800'
  ];
  return `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?${fams.map(f => `family=${f}`).join('&')}&display=swap" rel="stylesheet">`;
}

/* Look «moderno»: titulares de las fuentes nuevas, elegidos por rubro de la marca y la semilla. */
const MODERN_HEADS = {
  archivo: { family: '"Archivo", "Archivo Black", Impact, sans-serif', style: 'italic', weight: 900, stretch: '125%', upper: true },
  anton: { family: '"Anton", Impact, sans-serif', style: 'normal', weight: 400, stretch: '100%', upper: true },
  rubik: { family: '"Rubik", "Montserrat", sans-serif', style: 'italic', weight: 900, stretch: '100%', upper: true },
  russo: { family: '"Russo One", "Montserrat", sans-serif', style: 'normal', weight: 400, stretch: '100%', upper: true },
  barlow: { family: '"Barlow", "Montserrat", sans-serif', style: 'italic', weight: 800, stretch: '100%', upper: false }
};
const MODERN_BY_CATEGORY = {
  'Pop & Impacto': ['archivo', 'anton', 'rubik'], 'Urbano & Brutalista': ['anton', 'archivo', 'russo'],
  'Noche & Tech': ['russo', 'archivo', 'rubik'], 'Fintech & Pro': ['archivo', 'barlow', 'russo'],
  'Océano & Fresco': ['barlow', 'archivo', 'rubik'], 'Belleza & Pastel': ['barlow', 'rubik', 'archivo'],
  'Gastronomía & Cálido': ['rubik', 'barlow', 'anton'], 'Lujo & Premium': ['archivo', 'barlow', 'anton'],
  'Cine & Orgánico': ['barlow', 'anton', 'archivo'], Editorial: ['archivo', 'barlow', 'anton']
};
export const SUB_STYLES = ['palabra-activa', 'caja-activa', 'de-a-dos', 'clasico'];
export function modernHeadFor(brand = {}, seed = 0) {
  const pool = MODERN_BY_CATEGORY[brand.category] || ['archivo', 'anton', 'barlow'];
  return MODERN_HEADS[pool[Math.abs(Math.floor(Number(seed) || 0)) % pool.length]];
}
/** Texto legible sobre el color de acento (negro sobre acentos claros, blanco sobre oscuros). */
function inkOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 160 ? '#111111' : '#ffffff';
}

export function sceneTotalDuration(scenes) {
  return scenes.reduce((a, s) => a + Math.max(1.2, Number(s.dur) || 3), 0);
}

/** Subtítulo de escena: si pasa el máximo, termina en la última oración o coma completa (nunca a mitad de palabra). */
function clipCaption(text, max = 140) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const head = s.slice(0, max);
  const end = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '));
  if (end >= max * 0.45) return head.slice(0, end + 1).trim();
  const comma = head.lastIndexOf(', ');
  if (comma >= max * 0.5) return head.slice(0, comma).trim();
  return head.slice(0, head.lastIndexOf(' ')).replace(/[\s,;:.-]+$/, '').trim();
}

/** @param {{scenes:any[], brandId?:string, brand?:object, handle?:string, width?:number, height?:number, isPreview?:boolean, progressBar?:boolean}} input */
export function buildSceneReelHtml(input = {}) {
  const width = Math.max(360, Math.min(2160, Number(input.width) || 1080));
  const height = Math.max(640, Math.min(3840, Number(input.height) || 1920));
  const brand = resolveBrand(input);
  const scenes = (Array.isArray(input.scenes) ? input.scenes : []).slice(0, 20).map(s => ({
    type: String(s.type || 'title'),
    dur: Math.max(1.2, Math.min(12, Number(s.dur) || 3)),
    caption: clipCaption(s.caption, 140),
    emoji: s.emoji ? String(s.emoji).slice(0, 8) : '',
    data: s.data && typeof s.data === 'object' ? s.data : {}
  }));
  if (!scenes.length) scenes.push({ type: 'title', dur: 3, caption: '', emoji: '✨', data: { lines: ['Tu reel animado'], accent: 'animado' } });
  const duration = sceneTotalDuration(scenes);
  const handle = String(input.handle || '').slice(0, 40);
  // Semilla de transiciones: cambia con «Otra versión» y con el texto, así dos reels no cortan igual
  let seed = Math.abs(Math.floor(Number(input.seed) || 0));
  for (const ch of scenes.map(sc => sc.caption || sc.type).join('|')) seed = (Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0);
  const look = input.look === 'clasico' ? 'clasico' : 'moderno';
  const subStyle = SUB_STYLES.includes(input.subStyle) ? input.subStyle : (look === 'moderno' ? 'palabra-activa' : 'clasico');
  const mh = look === 'moderno' ? modernHeadFor(brand, seed) : null;
  const cfg = { width, height, duration, brand, scenes, handle, seed, subtitles: input.subtitles !== false, progress: input.progressBar !== false, look, subStyle, grain: look === 'moderno' && input.grain !== false, wideHead: mh?.stretch === '125%' };

  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=${width}, initial-scale=1">
<title>Reel animado · HyperFrames</title>
${fontLinks()}
<style>
:root{--w:${width}px;--h:${height}px;--s:${width / 1080};--bg:${brand.bg};--bg2:${brand.bg2};--ink:${brand.ink};--soft:${brand.soft};--accent:${brand.accent};--good:${brand.good};--bad:${brand.bad};--card:${brand.card};--head:${brand.head};--body:${brand.body}}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:var(--w);height:var(--h);overflow:hidden;background:var(--bg);color:var(--ink);font-family:var(--body)}
#stage{position:relative;width:var(--w);height:var(--h);overflow:hidden;background:linear-gradient(160deg,var(--bg),var(--bg2))}
.dots{position:absolute;inset:0;${brand.pattern === 'none' ? '' : brand.pattern === 'grid' ? `background-image:linear-gradient(${brand.dark ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.055)'} 1px,transparent 1px),linear-gradient(90deg,${brand.dark ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.055)'} 1px,transparent 1px);background-size:calc(48px*var(--s)) calc(48px*var(--s))` : brand.pattern === 'diag' ? `background-image:repeating-linear-gradient(45deg,${brand.dark ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.045)'} 0 calc(2px*var(--s)),transparent calc(2px*var(--s)) calc(28px*var(--s)))` : brand.pattern === 'lines' ? `background-image:repeating-linear-gradient(0deg,${brand.dark ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.04)'} 0 1px,transparent 1px calc(36px*var(--s)))` : brand.pattern === 'rings' ? `background-image:radial-gradient(circle at 50% 42%,transparent calc(160px*var(--s)),${brand.dark ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.05)'} calc(162px*var(--s)),transparent calc(164px*var(--s)),transparent calc(280px*var(--s)),${brand.dark ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.04)'} calc(282px*var(--s)),transparent calc(284px*var(--s)))` : brand.pattern === 'mesh' ? `background:radial-gradient(circle at 20% 25%,${brand.accent}33,transparent 55%),radial-gradient(circle at 80% 75%,${brand.good}28,transparent 50%)` : `background-image:radial-gradient(${brand.dark ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.07)'} calc(2px*var(--s)),transparent calc(2.5px*var(--s)));background-size:calc(34px*var(--s)) calc(34px*var(--s))`}}
.blob{position:absolute;border-radius:50%;filter:blur(calc(70px*var(--s)));opacity:.5;background:var(--accent)}
.scene{position:absolute;left:0;right:0;top:0;bottom:0;display:none}
.zone{position:absolute;left:calc(70px*var(--s));right:calc(70px*var(--s));top:calc(190px*var(--s));height:calc(1130px*var(--s));display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(34px*var(--s))}
.card{background:${brand.cardStyle === 'glass' ? (brand.dark ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.72)') : 'var(--card)'};${brand.cardStyle === 'glass' ? 'backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,.16);' : ''}${brand.cardStyle === 'border' ? `border:calc(4px*var(--s)) solid ${brand.accent};` : ''}border-radius:${brand.cardStyle === 'sharp' ? 'calc(18px*var(--s))' : 'calc(46px*var(--s))'};box-shadow:0 calc(26px*var(--s)) calc(70px*var(--s)) rgba(0,0,0,${brand.dark ? '.45' : '.14'});padding:calc(44px*var(--s));width:100%}
.poll-opt{position:relative;overflow:hidden;border-radius:calc(28px*var(--s));padding:calc(28px*var(--s)) calc(32px*var(--s));margin-top:calc(18px*var(--s));background:${brand.dark ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.05)'};display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:calc(46px*var(--s))}
.poll-fill{position:absolute;left:0;top:0;bottom:0;background:var(--accent);opacity:.26;transform-origin:left;transform:scaleX(0)}
.poll-opt>*{position:relative;z-index:1}
.q-mark{font-family:var(--head);font-size:calc(200px*var(--s));line-height:.6;color:var(--accent);opacity:.38;margin-bottom:calc(-12px*var(--s))}
.ck-count{font-family:var(--head);font-weight:800;font-size:calc(44px*var(--s));color:var(--accent);margin-left:auto}
.hdr{display:flex;align-items:center;gap:calc(14px*var(--s));margin-bottom:calc(34px*var(--s));font-weight:800;font-size:calc(48px*var(--s))}
.dot3{display:flex;gap:calc(9px*var(--s))}.dot3 i{width:calc(16px*var(--s));height:calc(16px*var(--s));border-radius:50%;background:rgba(127,127,127,.35);display:block}
.row{display:flex;align-items:center;gap:calc(24px*var(--s));padding:calc(24px*var(--s)) calc(26px*var(--s));border-radius:calc(28px*var(--s));background:${brand.dark ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.045)'};margin-top:calc(18px*var(--s));font-weight:700;font-size:calc(54px*var(--s));line-height:1.18}
.badge{flex:0 0 auto;width:calc(78px*var(--s));height:calc(78px*var(--s));border-radius:calc(22px*var(--s));display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:calc(44px*var(--s))}
.bad .badge{background:var(--bad)}.good .badge{background:var(--good)}.num .badge{background:var(--accent);color:${brand.accent === '#14110c' ? '#fff' : '#fff'}}
.ttl{font-family:var(--head);font-weight:800;text-align:center;line-height:1.04;letter-spacing:-.02em}
.ttl em{font-style:italic;color:var(--accent)}
.sub{position:absolute;left:calc(60px*var(--s));right:calc(60px*var(--s));bottom:calc(250px*var(--s));text-align:center;font-weight:800;font-size:calc(66px*var(--s));line-height:1.12;min-height:calc(150px*var(--s))}
.sub span{display:inline-block;margin:0 calc(9px*var(--s));transition:none}
.pill{display:inline-block;background:var(--accent);color:#fff;border-radius:calc(26px*var(--s));padding:calc(6px*var(--s)) calc(22px*var(--s))}
.emoji{position:absolute;top:calc(-46px*var(--s));right:calc(-8px*var(--s));font-size:calc(120px*var(--s));filter:drop-shadow(0 calc(12px*var(--s)) calc(14px*var(--s)) rgba(0,0,0,.25))}
.big{font-family:var(--head);font-weight:800;line-height:.95;letter-spacing:-.03em}
.lbl{font-weight:800;color:var(--soft);font-size:calc(34px*var(--s));letter-spacing:.05em;text-transform:uppercase;white-space:nowrap}
.stamp{border:calc(14px*var(--s)) solid var(--good);color:var(--good);border-radius:calc(30px*var(--s));padding:calc(10px*var(--s)) calc(60px*var(--s));font-family:var(--head);font-weight:800;font-size:calc(230px*var(--s));text-transform:uppercase;letter-spacing:.02em;background:${brand.dark ? 'rgba(53,224,194,.08)' : 'rgba(47,158,95,.07)'}}
.chip{display:inline-flex;align-items:center;gap:calc(16px*var(--s));background:var(--card);border-radius:calc(30px*var(--s));padding:calc(20px*var(--s)) calc(34px*var(--s));box-shadow:0 calc(12px*var(--s)) calc(34px*var(--s)) rgba(0,0,0,.14);font-weight:800;font-size:calc(60px*var(--s))}
.kw{background:var(--accent);color:#fff;font-family:var(--head);font-weight:800;font-size:calc(170px*var(--s));border-radius:calc(44px*var(--s));padding:calc(14px*var(--s)) calc(70px*var(--s));letter-spacing:.02em;box-shadow:0 calc(24px*var(--s)) calc(60px*var(--s)) rgba(0,0,0,.28)}
.bubble{display:flex;align-items:center;gap:calc(20px*var(--s));background:var(--card);border-radius:calc(60px*var(--s));padding:calc(22px*var(--s)) calc(40px*var(--s));font-weight:700;font-size:calc(46px*var(--s));box-shadow:0 calc(14px*var(--s)) calc(36px*var(--s)) rgba(0,0,0,.18)}
.av{width:calc(70px*var(--s));height:calc(70px*var(--s));border-radius:50%;background:var(--accent);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800}
.vs{display:flex;gap:calc(26px*var(--s));width:100%}.vs .card{padding:calc(34px*var(--s))}.vs .row{font-size:calc(38px*var(--s));margin-top:calc(14px*var(--s));padding:calc(20px*var(--s))}
.wm{position:absolute;left:0;right:0;bottom:calc(110px*var(--s));text-align:center;font-weight:800;font-size:calc(34px*var(--s));color:var(--soft);letter-spacing:.04em}
.pg{position:absolute;left:calc(60px*var(--s));right:calc(60px*var(--s));bottom:calc(60px*var(--s));height:calc(8px*var(--s));border-radius:9px;background:rgba(127,127,127,.25);overflow:hidden}
.pg i{display:block;height:100%;width:100%;background:var(--accent);transform-origin:left;transform:scaleX(0)}
${input.centered ? '.zone{top:calc(250px*var(--s));height:calc(1360px*var(--s))}' : ''}
${mh ? `/* Look moderno */
:root{--head:${mh.family};--on-accent:${inkOn(brand.accent)}}
.ttl,.big,.stamp,.kw,.q-mark{font-style:${mh.style};font-weight:${mh.weight};font-stretch:${mh.stretch}}
.ttl{letter-spacing:-.01em;line-height:.98;${mh.upper ? 'text-transform:uppercase;' : ''}}
.ttl em{font-style:${mh.style};color:var(--on-accent);background:var(--accent);padding:0 .14em;border-radius:.1em;display:inline-block;transform:rotate(-2deg);box-shadow:0 calc(10px*var(--s)) calc(30px*var(--s)) rgba(0,0,0,.18)}
.kw{color:var(--on-accent)}.pill{color:var(--on-accent)}
.kin{font-family:var(--head);font-style:${mh.style};font-weight:${mh.weight};font-stretch:${mh.stretch};text-transform:uppercase;text-align:center;line-height:.95;letter-spacing:-.01em}
.kin b{display:inline-block;color:var(--on-accent);background:var(--accent);padding:0 .12em;border-radius:.08em}
.sub.ms-act span,.sub.ms-duo span{font-family:var(--head);font-style:${mh.style};font-weight:${mh.weight};font-stretch:${mh.stretch};text-transform:uppercase;color:#fff;-webkit-text-stroke:calc(9px*var(--s)) #000;paint-order:stroke fill;text-shadow:0 calc(6px*var(--s)) calc(18px*var(--s)) rgba(0,0,0,.45)}
.sub.ms-act,.sub.ms-box{font-size:calc(78px*var(--s))}
.sub.ms-act span.on{color:var(--accent)}
.sub.ms-duo{font-size:calc(104px*var(--s))}
.sub.ms-duo span.on{color:var(--accent)}
.sub.ms-box span{font-family:var(--head);font-style:${mh.style};font-weight:${mh.weight};text-transform:uppercase}
.sub.ms-box span.on{background:var(--accent);color:var(--on-accent);border-radius:calc(14px*var(--s));padding:0 calc(14px*var(--s))}
.grain{position:absolute;inset:-20%;pointer-events:none;z-index:6;opacity:${brand.dark ? '.10' : '.07'};mix-blend-mode:overlay;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")}
.leak{position:absolute;inset:0;pointer-events:none;z-index:5;opacity:0;mix-blend-mode:screen;background:linear-gradient(115deg,rgba(255,170,90,0) 20%,rgba(255,170,90,.75) 45%,rgba(255,230,180,.55) 55%,rgba(255,170,90,0) 80%)}` : ''}
</style></head>
<body><div id="stage" data-composition-id="reel" data-start="0" data-duration="${duration}" data-width="${width}" data-height="${height}"><div class="dots"></div>
<div class="blob" id="b1" style="width:calc(620px*var(--s));height:calc(620px*var(--s));left:calc(-200px*var(--s));top:calc(120px*var(--s))"></div>
<div class="blob" id="b2" style="width:calc(520px*var(--s));height:calc(520px*var(--s));right:calc(-220px*var(--s));bottom:calc(380px*var(--s));opacity:.32"></div>
<div id="scenes"></div><div class="sub" id="sub"></div>
${handle ? `<div class="wm">${esc(handle)}</div>` : ''}${cfg.progress ? '<div class="pg"><i id="pg"></i></div>' : ''}
</div>
<script>
(() => {
const CFG = ${safeJson(cfg)};
const S = CFG.width / 1080;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const eo3 = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const eb = x => { const p = clamp(x, 0, 1) - 1, k = 1.70158; return 1 + p * p * ((k + 1) * p + k); };
const px = n => (n * S).toFixed(1) + 'px';
const fmt = n => Math.round(n).toLocaleString('es-AR');
const mk = (cls, html, style) => { const d = document.createElement('div'); if (cls) d.className = cls; if (html != null) d.innerHTML = html; if (style) d.style.cssText = style; return d; };
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Ancho medio de letra del titular: Archivo expandida ocupa mucho más y cortaba las palabras largas en los bordes
const CHAR_W = CFG.wideHead ? 1.08 : 0.5;
const wmEl = document.querySelector('.wm');
const host = document.getElementById('scenes');
const subEl = document.getElementById('sub');
const pgEl = document.getElementById('pg');
const b1 = document.getElementById('b1'), b2 = document.getElementById('b2');
const pop = (el, p, y = 40) => { const e = eo3(p); el.style.opacity = String(clamp(p * 2.2, 0, 1)); el.style.transform = 'translateY(' + (y * (1 - e) * S).toFixed(1) + 'px) scale(' + (0.9 + 0.1 * eb(p)).toFixed(3) + ')'; };

/* ---- Constructores de escena: devuelven { el, update(lt, dur) } ---- */
const B = {
  title(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const lines = (d.lines || ['']).slice(0, 5);
    const maxC = Math.max(...lines.map(l => l.length), 6);
    const size = Math.min(150, 1000 / (maxC * CHAR_W));
    const rows = lines.map(l => {
      const html = d.accent && l.includes(d.accent) ? esc(l).replace(esc(d.accent), '<em>' + esc(d.accent) + '</em>') : esc(l);
      const r = mk('ttl', html, 'font-size:' + px(size) + ';opacity:0'); z.appendChild(r); return r;
    });
    const em = emoji ? mk('', emoji, 'font-size:' + px(170) + ';opacity:0') : null; if (em) z.appendChild(em);
    return { el, update(lt) {
      rows.forEach((r, i) => pop(r, (lt - 0.12 - i * 0.16) / 0.45, 60));
      if (em) { const p = clamp((lt - 0.3 - rows.length * 0.12) / 0.5, 0, 1); em.style.opacity = String(p); em.style.transform = 'translateY(' + (Math.sin(lt * 3.4) * 14 * S).toFixed(1) + 'px) rotate(' + (Math.sin(lt * 2.2) * 0.12).toFixed(3) + 'rad) scale(' + (0.4 + 0.6 * eb(p)).toFixed(3) + ')'; }
    } };
  },
  // Foto a pantalla completa con texto encima (fotos del propio negocio). Solo imágenes incrustadas (data:)
  photo(d) {
    const el = mk('scene');
    const box = mk('', null, 'position:absolute;inset:-4%;overflow:hidden');
    const img = document.createElement('img');
    img.alt = '';
    if (/^data:image\\/(jpeg|png|webp);base64,/i.test(String(d.src || ''))) img.src = d.src;
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block';
    box.appendChild(img);
    el.append(box, mk('', null, 'position:absolute;inset:-4%;background:linear-gradient(180deg,rgba(0,0,0,.18) 20%,rgba(0,0,0,.2) 45%,rgba(0,0,0,.72) 82%)'));
    const z = mk('zone', null, 'justify-content:flex-end'); el.appendChild(z);
    const lines = (d.lines || []).slice(0, 5);
    const size = Math.min(140, 1000 / (Math.max(6, ...lines.map(l => l.length)) * Math.max(0.56, CHAR_W)));
    const rows = lines.map(l => {
      const html = d.accent && l.includes(d.accent) ? esc(l).replace(esc(d.accent), '<em>' + esc(d.accent) + '</em>') : esc(l);
      const r = mk('ttl', html, 'font-size:' + px(size) + ';opacity:0;color:#fff;text-shadow:0 ' + px(6) + ' ' + px(26) + ' rgba(0,0,0,.45)'); z.appendChild(r); return r;
    });
    return { el, update(lt, dur) {
      img.style.transform = 'scale(' + (1.04 + 0.08 * clamp(lt / dur, 0, 1)).toFixed(4) + ')';
      rows.forEach((r, i) => pop(r, (lt - 0.2 - i * 0.16) / 0.45, 60));
    } };
  },
  // Palabras de impacto: frase corta que entra palabra por palabra, gigante, con la clave resaltada
  kinetic(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const words = String(d.text || (d.lines || []).join(' ') || '').split(/\\s+/).filter(Boolean).slice(0, 9);
    const acc = String(d.accent || '').toLowerCase().split(/\\s+/).filter(Boolean);
    const lines = []; let cur = [];
    words.forEach(w => { cur.push(w); if (cur.join(' ').length > 9 || cur.length >= 2) { lines.push(cur); cur = []; } });
    if (cur.length) lines.push(cur);
    const maxC = Math.max(6, ...lines.map(l => l.join(' ').length));
    const size = Math.min(210, 1500 / maxC);
    let k = 0;
    const spans = [];
    lines.forEach(l => {
      const row = mk('kin', null, 'font-size:' + px(size));
      l.forEach((w, i) => {
        const clean = w.toLowerCase().replace(/[^\\p{L}\\p{N}]/gu, '');
        const sp = document.createElement(acc.includes(clean) ? 'b' : 'span');
        sp.textContent = w; sp.style.display = 'inline-block'; sp.style.opacity = '0'; sp.style.margin = '0 ' + px(10);
        row.appendChild(sp); spans.push({ sp, i: k++ });
      });
      z.appendChild(row);
    });
    const em = emoji ? mk('', emoji, 'font-size:' + px(150) + ';opacity:0') : null; if (em) z.appendChild(em);
    return { el, update(lt, dur) {
      const step = Math.min(0.32, Math.max(0.16, (dur - 0.9) / Math.max(1, spans.length)));
      spans.forEach(({ sp, i }) => {
        const p = clamp((lt - 0.08 - i * step) / 0.22, 0, 1);
        sp.style.opacity = String(p > 0 ? 1 : 0);
        sp.style.transform = 'scale(' + (1.9 - 0.9 * eb(p)).toFixed(3) + ') rotate(' + ((1 - p) * (i % 2 ? 6 : -6)).toFixed(1) + 'deg)';
        sp.style.filter = 'blur(' + ((1 - p) * 14 * S).toFixed(1) + 'px)';
      });
      if (em) pop(em, (lt - 0.2 - spans.length * step) / 0.4, 40);
    } };
  },
  counter(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const cards = (d.cards && d.cards.length ? d.cards : [{ label: d.label, from: d.from || 0, to: d.to || 0, prefix: d.prefix, suffix: d.suffix }]).slice(0, 2);
    const wrap = mk('', null, 'display:flex;gap:' + px(26) + ';width:100%');
    const nodes = cards.map(c => {
      const card = mk('card', null, 'flex:1;text-align:center;opacity:0');
      const lab = mk('lbl', esc(c.label || '')); const num = mk('big', '0', 'font-size:' + px(cards.length > 1 ? 190 : 330) + ';margin-top:' + px(10) + ';color:' + (c.tone === 'bad' ? 'var(--bad)' : c.tone === 'good' ? 'var(--good)' : 'var(--ink)'));
      card.append(lab, num); wrap.appendChild(card); return { c, card, num };
    });
    z.appendChild(wrap);
    if (d.note) z.appendChild(mk('ttl', esc(d.note), 'font-size:' + px(52) + ';color:var(--soft);font-weight:700'));
    if (emoji) { const e = mk('emoji', emoji); nodes[0].card.style.position = 'relative'; nodes[0].card.appendChild(e); }
    return { el, update(lt, dur) {
      nodes.forEach((n, i) => {
        pop(n.card, (lt - 0.1 - i * 0.18) / 0.5, 50);
        const p = eo3((lt - 0.35 - i * 0.18) / Math.max(0.8, dur * 0.6));
        const v = (n.c.from || 0) + ((n.c.to || 0) - (n.c.from || 0)) * p;
        n.num.textContent = (n.c.prefix || '') + fmt(v) + (n.c.suffix || '');
      });
    } };
  },
  list(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const tone = d.tone === 'good' ? 'good' : 'bad';
    const card = mk('card', null, 'opacity:0;position:relative');
    card.appendChild(mk('hdr', '<div class="dot3"><i></i><i></i><i></i></div><span>' + esc(d.title || '') + '</span>'));
    const rows = (d.items || []).slice(0, 5).map(t => { const r = mk('row ' + tone, '<div class="badge">' + (tone === 'good' ? '✓' : '✕') + '</div><div>' + esc(t) + '</div>', 'opacity:0'); card.appendChild(r); return r; });
    if (emoji) card.appendChild(mk('emoji', emoji));
    z.appendChild(card);
    return { el, update(lt, dur) {
      pop(card, (lt - 0.05) / 0.5, 50);
      const step = Math.min(0.75, (dur - 1.2) / Math.max(1, rows.length));
      rows.forEach((r, i) => { const p = (lt - 0.6 - i * step) / 0.4; r.style.opacity = String(clamp(p * 2, 0, 1)); r.style.transform = 'translateX(' + ((1 - eo3(p)) * -80 * S).toFixed(1) + 'px)'; });
    } };
  },
  steps(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    if (d.title) z.appendChild(mk('ttl', esc(d.title), 'font-size:' + px(86) + ';opacity:0'));
    const head = z.firstChild && d.title ? z.firstChild : null;
    const items = (d.items || []).slice(0, 5).map((t, i) => { const c = mk('chip', '<div class="badge" style="background:var(--accent);color:#fff">' + (i + 1) + '</div><span>' + esc(t) + '</span>', 'opacity:0;align-self:' + (i % 2 ? 'flex-end' : 'flex-start')); z.appendChild(c); return c; });
    const em = emoji ? mk('', emoji, 'font-size:' + px(150) + ';opacity:0') : null; if (em) z.appendChild(em);
    return { el, update(lt, dur) {
      if (head) pop(head, (lt - 0.05) / 0.5, 40);
      const step = Math.min(0.8, (dur - 1.0) / Math.max(1, items.length));
      items.forEach((c, i) => { const p = (lt - 0.5 - i * step) / 0.45; pop(c, p, 70); if (p > 0) c.style.transform += ' rotate(' + (Math.sin(clamp(p, 0, 1) * Math.PI) * (i % 2 ? 0.03 : -0.03)).toFixed(3) + 'rad)'; });
      if (em) { const p = clamp((lt - 0.8) / 0.5, 0, 1); em.style.opacity = String(p); em.style.transform = 'translateY(' + (Math.sin(lt * 3.2) * 12 * S).toFixed(1) + 'px) scale(' + (0.4 + 0.6 * eb(p)).toFixed(3) + ')'; }
    } };
  },
  stamp(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const stText = String(d.text || 'LISTO'); const s = mk('stamp', esc(stText), 'opacity:0;transform-origin:center;font-size:' + px(Math.min(230, 880 / (stText.length * 0.66))));
    const sub = d.sub ? mk('ttl', esc(d.sub), 'font-size:' + px(64) + ';opacity:0;margin-top:' + px(20)) : null;
    z.appendChild(s); if (sub) z.appendChild(sub);
    if (emoji) z.appendChild(mk('', emoji, 'font-size:' + px(140)));
    return { el, update(lt) {
      const p = clamp((lt - 0.15) / 0.28, 0, 1);
      const shake = lt > 0.43 && lt < 0.7 ? Math.sin(lt * 90) * 10 * (0.7 - lt) * S : 0;
      s.style.opacity = String(clamp(p * 3, 0, 1));
      s.style.transform = 'translateX(' + shake.toFixed(1) + 'px) rotate(-7deg) scale(' + (2.6 - 1.6 * eo3(p)).toFixed(3) + ')';
      if (sub) pop(sub, (lt - 0.7) / 0.5, 30);
    } };
  },
  versus(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const row = mk('vs'); z.appendChild(row);
    const mkCard = (side, tone) => { const c = mk('card', null, 'flex:1;opacity:0'); c.appendChild(mk('hdr', esc(side.title || ''), 'font-size:' + px(46) + ';color:' + (tone === 'bad' ? 'var(--bad)' : 'var(--good)'))); const rows = (side.items || []).slice(0, 4).map(t => { const r = mk('row ' + tone, '<div class="badge" style="width:' + px(52) + ';height:' + px(52) + ';font-size:' + px(30) + '">' + (tone === 'bad' ? '✕' : '✓') + '</div><div>' + esc(t) + '</div>', 'opacity:0'); c.appendChild(r); return r; }); row.appendChild(c); return { c, rows }; };
    const L = mkCard(d.left || {}, 'bad'), R = mkCard(d.right || {}, 'good');
    return { el, update(lt, dur) {
      [L, R].forEach((side, k) => { pop(side.c, (lt - 0.1 - k * 0.5) / 0.5, 60); side.rows.forEach((r, i) => { const p = (lt - 0.6 - k * 0.5 - i * 0.28) / 0.35; r.style.opacity = String(clamp(p * 2, 0, 1)); r.style.transform = 'translateY(' + ((1 - eo3(p)) * 30 * S).toFixed(1) + 'px)'; }); });
    } };
  },
  cta(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const a = mk('ttl', esc(d.line || 'Comentá'), 'font-size:' + px(120) + ';opacity:0');
    const k = mk('kw', esc(String(d.keyword || 'GUIA').toUpperCase()), 'opacity:0');
    const b = mk('bubble', '<div class="av">' + esc((d.user || 'tú')[0].toUpperCase()) + '</div><span></span>', 'opacity:0;align-self:flex-start');
    const after = mk('ttl', esc(d.after || ''), 'font-size:' + px(64) + ';opacity:0;color:var(--soft);font-weight:700');
    z.append(a, k, b, after);
    if (emoji) z.appendChild(mk('', emoji, 'font-size:' + px(130)));
    const kwText = String(d.keyword || 'GUIA').toUpperCase();
    return { el, update(lt) {
      pop(a, (lt - 0.05) / 0.45, 50);
      const p = clamp((lt - 0.4) / 0.4, 0, 1);
      k.style.opacity = String(clamp(p * 2, 0, 1)); k.style.transform = 'scale(' + (0.4 + 0.6 * eb(p) + Math.sin(lt * 6) * 0.025 * (lt > 0.9 ? 1 : 0)).toFixed(3) + ')';
      pop(b, (lt - 1.0) / 0.4, 40);
      const n = clamp(Math.floor((lt - 1.3) / 0.09), 0, kwText.length);
      b.lastChild.textContent = kwText.slice(0, n) + (n < kwText.length && lt > 1.3 ? '▍' : '');
      pop(after, (lt - 1.8) / 0.5, 30);
    } };
  },
  poll(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const card = mk('card', null, 'opacity:0;position:relative');
    card.appendChild(mk('hdr', '<div class="dot3"><i></i><i></i><i></i></div><span>' + esc(d.title || '¿Vos qué elegís?') + '</span>'));
    const opts = (d.options || ['Opción A', 'Opción B']).slice(0, 3);
    const pcts = opts.map((_, i) => i === 0 ? 0.68 : i === 1 ? 0.32 : 0.24);
    const rows = opts.map((opt, i) => {
      const r = mk('poll-opt', '<div class="poll-fill"></div><span>' + esc(opt) + '</span><span style="color:var(--accent)">0%</span>', 'opacity:0');
      card.appendChild(r);
      return { r, fill: r.firstChild, pctEl: r.lastChild, target: pcts[i] };
    });
    if (emoji) card.appendChild(mk('emoji', emoji));
    z.appendChild(card);
    return { el, update(lt, dur) {
      pop(card, (lt - 0.05) / 0.45, 50);
      rows.forEach((o, i) => {
        pop(o.r, (lt - 0.35 - i * 0.22) / 0.4, 30);
        const fillP = eo3((lt - 0.9 - i * 0.15) / Math.max(0.7, dur * 0.35));
        o.fill.style.transform = 'scaleX(' + (o.target * fillP).toFixed(3) + ')';
        o.pctEl.textContent = Math.round(o.target * 100 * fillP) + '%';
      });
    } };
  },
  quote(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const card = mk('card', null, 'opacity:0;position:relative;text-align:center');
    if (d.tag) card.appendChild(mk('lbl', esc(d.tag), 'margin-bottom:' + px(18) + ';color:var(--accent)'));
    card.appendChild(mk('q-mark', '“'));
    const txt = mk('ttl', esc(d.text || d.quote || ''), 'font-size:' + px(64) + ';line-height:1.18');
    card.appendChild(txt);
    if (d.author) card.appendChild(mk('lbl', '— ' + esc(d.author), 'margin-top:' + px(28)));
    if (emoji) card.appendChild(mk('emoji', emoji));
    z.appendChild(card);
    return { el, update(lt) {
      pop(card, (lt - 0.08) / 0.5, 50);
    } };
  },
  checklist(d, emoji) {
    const el = mk('scene'); const z = mk('zone'); el.appendChild(z);
    const card = mk('card', null, 'opacity:0;position:relative');
    const items = (d.items || []).slice(0, 5);
    const hdr = mk('hdr', '<div class="dot3"><i></i><i></i><i></i></div><span>' + esc(d.title || 'Checklist') + '</span><span class="ck-count">0/' + items.length + '</span>');
    card.appendChild(hdr);
    const countEl = hdr.querySelector('.ck-count');
    const rows = items.map(t => {
      const r = mk('row good', '<div class="badge" style="background:rgba(127,127,127,.25)">•</div><div>' + esc(t) + '</div>', 'opacity:0');
      card.appendChild(r);
      return r;
    });
    if (emoji) card.appendChild(mk('emoji', emoji));
    z.appendChild(card);
    return { el, update(lt, dur) {
      pop(card, (lt - 0.05) / 0.45, 50);
      const step = Math.min(0.75, (dur - 1.1) / Math.max(1, rows.length));
      let checked = 0;
      rows.forEach((r, i) => {
        const p = (lt - 0.45 - i * step) / 0.35;
        r.style.opacity = String(clamp(p * 2, 0, 1));
        r.style.transform = 'translateX(' + ((1 - eo3(p)) * -60 * S).toFixed(1) + 'px)';
        const done = lt >= 0.7 + i * step;
        if (done) checked += 1;
        r.firstChild.style.background = done ? 'var(--good)' : 'rgba(127,127,127,.25)';
        r.firstChild.textContent = done ? '✓' : '•';
      });
      if (countEl) countEl.textContent = checked + '/' + rows.length;
    } };
  }
};

/* ---- Armado de escenas ---- */
let acc = 0;
const built = CFG.scenes.map(s => {
  const fn = B[s.type] || B.title; const o = fn(s.data || {}, s.emoji); host.appendChild(o.el);
  const r = { s, start: acc, end: acc + s.dur, o, words: (s.caption || '').split(/\\s+/).filter(Boolean) }; acc += s.dur; return r;
});

const SUBCLS = { 'palabra-activa': 'ms-act', 'de-a-dos': 'ms-duo', 'caja-activa': 'ms-box' }[CFG.subStyle] || '';
if (SUBCLS) subEl.classList.add(SUBCLS);
function drawSub(sc, lt) {
  if (CFG.subtitles === false || !sc.words.length || sc.s.type === 'kinetic') { subEl.innerHTML = ''; return; }
  if (SUBCLS) {
    // Estilos del pack de subtítulos: grupos de 3 (o de 2) palabras, la que se dice en color y con un salto
    const total = Math.max(0.8, sc.s.dur - 0.6), n = sc.words.length;
    const f = ((lt - 0.2) / total) * n, idx = clamp(Math.floor(f), -1, n - 1);
    if (idx < 0) { subEl.innerHTML = ''; return; }
    const g = SUBCLS === 'ms-duo' ? 2 : 3, from = Math.floor(idx / g) * g, to = Math.min(n, from + g);
    const hop = Math.sin(clamp(f - idx, 0, 1) * Math.PI);
    let html = '';
    for (let i = from; i < to; i++) {
      const on = i === idx;
      html += '<span' + (on ? ' class="on"' : '') + ' style="opacity:' + (i <= idx ? 1 : 0.0) + ';transform:translateY(' + (on ? (-hop * 10 * S).toFixed(1) : 0) + 'px) scale(' + (on ? (1.08 + hop * 0.06).toFixed(3) : 1) + ')">' + esc(sc.words[i]) + '</span>';
    }
    subEl.innerHTML = html;
    return;
  }
  const total = Math.max(0.8, sc.s.dur - 0.6);
  const idx = clamp(Math.floor(((lt - 0.2) / total) * sc.words.length), -1, sc.words.length - 1);
  if (idx < 0) { subEl.innerHTML = ''; return; }
  const chunk = Math.floor(idx / 4), from = chunk * 4, to = Math.min(sc.words.length, from + 4);
  let html = '';
  for (let i = from; i < to; i++) {
    const cur = i === idx, past = i < idx;
    html += '<span' + (cur ? ' class="pill"' : '') + ' style="opacity:' + (past || cur ? 1 : 0.22) + (cur ? '' : '') + '">' + esc(sc.words[i]) + '</span>';
  }
  subEl.innerHTML = html;
}

/* Transiciones entre escenas: cada corte cambia de dirección (scroll arriba/abajo, zoom a través,
   empuje lateral, tarjeta apilada, giro, enfoque, iris, cortina diagonal, giro 3D, glitch) y el orden
   se baraja con la semilla del reel: dos reels no cortan igual y nunca se repite la del corte anterior. */
const TX_ALL = ['scroll-up', 'zoom-through', 'slide-left', 'scroll-down', 'stack-up', 'blur-pop', 'slide-right', 'spin', 'stack-down', 'iris', 'diag-wipe', 'flip', 'glitch', 'push-zoom', 'whip-blur'];
const TXS = (() => {
  let s = (CFG.seed >>> 0) || 1;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const out = TX_ALL.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const tmp = out[i]; out[i] = out[j]; out[j] = tmp; }
  return out;
})();
const HARD_TX = { 'zoom-through': 1, spin: 1, glitch: 1, 'whip-blur': 1, 'push-zoom': 1 };
const OV = 0.5;
const flashEl = (() => { const f = document.createElement('div'); f.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(circle at 50% 45%,rgba(255,255,255,.9),rgba(255,255,255,0) 65%);mix-blend-mode:screen;z-index:5'; document.getElementById('stage').appendChild(f); return f; })();
const grainEl = CFG.grain ? (() => { const g = document.createElement('div'); g.className = 'grain'; document.getElementById('stage').appendChild(g); return g; })() : null;
const leakEl = CFG.look === 'moderno' ? (() => { const g = document.createElement('div'); g.className = 'leak'; document.getElementById('stage').appendChild(g); return g; })() : null;
const eio = x => { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
function txStyle(kind, p, role) {
  // role: 'out' (escena que se va) o 'in' (escena que entra); p = progreso 0..1 ya suavizado
  const H = CFG.height, W = CFG.width, bump = Math.sin(Math.PI * p);
  const card = 'scale(' + (1 - 0.06 * bump).toFixed(3) + ')';
  switch (kind) {
    case 'scroll-up': return role === 'out' ? { t: 'translateY(' + (-H * p).toFixed(1) + 'px) ' + card, f: 'blur(' + (bump * 3).toFixed(1) + 'px)' } : { t: 'translateY(' + (H * (1 - p)).toFixed(1) + 'px) ' + card, f: 'blur(' + (bump * 3).toFixed(1) + 'px)' };
    case 'scroll-down': return role === 'out' ? { t: 'translateY(' + (H * p).toFixed(1) + 'px) ' + card, f: 'blur(' + (bump * 3).toFixed(1) + 'px)' } : { t: 'translateY(' + (-H * (1 - p)).toFixed(1) + 'px) ' + card, f: 'blur(' + (bump * 3).toFixed(1) + 'px)' };
    case 'slide-left': return role === 'out' ? { t: 'translateX(' + (-W * p).toFixed(1) + 'px) ' + card } : { t: 'translateX(' + (W * (1 - p)).toFixed(1) + 'px) ' + card };
    case 'slide-right': return role === 'out' ? { t: 'translateX(' + (W * p).toFixed(1) + 'px) ' + card } : { t: 'translateX(' + (-W * (1 - p)).toFixed(1) + 'px) ' + card };
    case 'zoom-through': return role === 'out' ? { t: 'scale(' + (1 + 0.6 * p * p).toFixed(3) + ')', f: 'blur(' + (10 * p).toFixed(1) + 'px)', o: 1 - p } : { t: 'scale(' + (1.3 - 0.3 * p).toFixed(3) + ')', f: 'blur(' + (8 * (1 - p)).toFixed(1) + 'px)', o: p };
    case 'stack-up': return role === 'out' ? { t: 'translateY(' + (-H * 0.08 * p).toFixed(1) + 'px) scale(' + (1 - 0.08 * p).toFixed(3) + ')', f: 'brightness(' + (1 - 0.45 * p).toFixed(2) + ')' } : { t: 'translateY(' + (H * (1 - p)).toFixed(1) + 'px)' };
    case 'stack-down': return role === 'out' ? { t: 'translateY(' + (H * 0.08 * p).toFixed(1) + 'px) scale(' + (1 - 0.08 * p).toFixed(3) + ')', f: 'brightness(' + (1 - 0.45 * p).toFixed(2) + ')' } : { t: 'translateY(' + (-H * (1 - p)).toFixed(1) + 'px)' };
    case 'iris': return role === 'out' ? { t: 'scale(' + (1 + 0.05 * p).toFixed(3) + ')', f: 'brightness(' + (1 - 0.35 * p).toFixed(2) + ')' } : { t: 'scale(' + (1.08 - 0.08 * p).toFixed(3) + ')', c: 'circle(' + (p * 75).toFixed(1) + '% at 50% 46%)' };
    case 'diag-wipe': return role === 'out' ? { t: 'translateX(' + (-W * 0.06 * p).toFixed(1) + 'px)' } : { t: 'translateX(' + (W * 0.06 * (1 - p)).toFixed(1) + 'px)', c: 'polygon(0 0,' + (p * 200).toFixed(1) + '% 0,' + (p * 200 - 100).toFixed(1) + '% 100%,0 100%)' };
    case 'flip': return role === 'out' ? { t: 'perspective(' + (W * 1.6).toFixed(0) + 'px) rotateY(' + (-90 * Math.min(1, p * 2)).toFixed(1) + 'deg)', o: p < 0.5 ? 1 : 0 } : { t: 'perspective(' + (W * 1.6).toFixed(0) + 'px) rotateY(' + (90 * (1 - Math.max(0, p * 2 - 1))).toFixed(1) + 'deg)', o: p < 0.5 ? 0 : 1 };
    case 'glitch': { const j = Math.sin(p * 61) * Math.sin(p * 23) * W * 0.05 * bump; return role === 'out' ? { t: 'translateX(' + j.toFixed(1) + 'px) skewX(' + (bump * 6).toFixed(1) + 'deg)', f: 'hue-rotate(' + (bump * 90).toFixed(0) + 'deg) saturate(' + (1 + bump * 2).toFixed(2) + ')', o: 1 - p } : { t: 'translateX(' + (-j).toFixed(1) + 'px) skewX(' + (-bump * 6).toFixed(1) + 'deg)', f: 'hue-rotate(' + (-bump * 90).toFixed(0) + 'deg) contrast(' + (1 + bump * 0.6).toFixed(2) + ')', o: p }; }
    case 'push-zoom': return role === 'out' ? { t: 'translateY(' + (-H * 0.35 * p).toFixed(1) + 'px) scale(' + (1 - 0.3 * p).toFixed(3) + ')', f: 'blur(' + (5 * p).toFixed(1) + 'px)', o: 1 - p * 0.8 } : { t: 'scale(' + (1.45 - 0.45 * p).toFixed(3) + ')', f: 'blur(' + (7 * (1 - p)).toFixed(1) + 'px)', o: Math.min(1, p * 1.6) };
    case 'whip-blur': return role === 'out' ? { t: 'translateX(' + (-W * 1.1 * p).toFixed(1) + 'px) skewX(' + (-10 * bump).toFixed(1) + 'deg)', f: 'blur(' + (18 * bump).toFixed(1) + 'px)' } : { t: 'translateX(' + (W * 1.1 * (1 - p)).toFixed(1) + 'px) skewX(' + (-10 * bump).toFixed(1) + 'deg)', f: 'blur(' + (18 * bump).toFixed(1) + 'px)' };
    case 'spin': return role === 'out' ? { t: 'rotate(' + (0.25 * p).toFixed(3) + 'rad) scale(' + (1 + 0.4 * p).toFixed(3) + ')', f: 'blur(' + (6 * p).toFixed(1) + 'px)', o: 1 - p } : { t: 'rotate(' + (-0.25 * (1 - p)).toFixed(3) + 'rad) scale(' + (1.4 - 0.4 * p).toFixed(3) + ')', f: 'blur(' + (6 * (1 - p)).toFixed(1) + 'px)', o: p };
    default: return role === 'out' ? { t: 'scale(' + (1 + 0.08 * p).toFixed(3) + ')', f: 'blur(' + (8 * p).toFixed(1) + 'px)', o: 1 - p } : { t: 'scale(' + (1.12 - 0.12 * p).toFixed(3) + ')', f: 'blur(' + (8 * (1 - p)).toFixed(1) + 'px)', o: p };
  }
}
function applyStyle(el, st, extra = '') {
  el.style.transform = (st.t || '') + extra;
  el.style.filter = st.f || 'none';
  el.style.opacity = st.o === undefined ? '1' : String(clamp(st.o, 0, 1));
  el.style.clipPath = st.c || 'none';
}

function seekTo(t) {
  t = clamp(t, 0, CFG.duration - 0.001);
  let ai = built.length - 1;
  for (let k = 0; k < built.length; k++) { if (t >= built[k].start && t < built[k].end) { ai = k; break; } }
  const active = built[ai];
  const lt = t - active.start, dur = active.s.dur;
  const inTx = ai > 0 && lt < OV;
  const prev = inTx ? built[ai - 1] : null;
  // Fondo: deriva continua + "salto" de los manchones en cada corte
  const kick = Math.exp(-Math.max(0, lt) / 0.35) * (ai > 0 ? 1 : 0);
  b1.style.transform = 'translate(' + (Math.sin(t * 0.5) * 80 * S).toFixed(1) + 'px,' + (Math.cos(t * 0.4) * 60 * S - kick * 90 * S).toFixed(1) + 'px) scale(' + (1 + kick * 0.25).toFixed(3) + ')';
  b2.style.transform = 'translate(' + (Math.cos(t * 0.45) * -70 * S).toFixed(1) + 'px,' + (Math.sin(t * 0.35) * 50 * S + kick * 80 * S).toFixed(1) + 'px) scale(' + (1 + kick * 0.2).toFixed(3) + ')';
  built.forEach(b => { b.o.el.style.display = (b === active || b === prev) ? 'block' : 'none'; });
  active.o.update(lt, dur);
  if (wmEl) wmEl.style.color = active.s.type === 'photo' ? '#fff' : ''; // sobre una foto, el @ en blanco
  // Cámara: acercamiento lento dentro de cada escena (nunca queda quieta)
  const drift = ' scale(' + (1 + 0.035 * clamp(lt / dur, 0, 1)).toFixed(4) + ')';
  if (inTx) {
    const kind = TXS[(ai - 1) % TXS.length];
    prev.o.el.style.zIndex = '1'; active.o.el.style.zIndex = '2';
    const p = eio(lt / OV);
    prev.o.update(prev.s.dur - 0.01 + lt, prev.s.dur);
    applyStyle(prev.o.el, txStyle(kind, p, 'out'));
    applyStyle(active.o.el, txStyle(kind, p, 'in'), drift);
    flashEl.style.opacity = HARD_TX[kind] ? String((Math.max(0, 1 - Math.abs(p - 0.5) / 0.18) * 0.55).toFixed(3)) : '0';
  } else {
    const outP = clamp((dur - lt) / 0.25, 0, 1);
    const last = ai === built.length - 1;
    active.o.el.style.filter = 'none';
    active.o.el.style.clipPath = 'none';
    active.o.el.style.opacity = String(ai === 0 ? clamp(lt / 0.3, 0, 1) : last ? Math.min(1, outP + 0.0001) : 1);
    // Rebote corto al aterrizar la escena (el corte «pega» en vez de quedar quieto)
    const settle = ai > 0 ? Math.exp(-(lt - OV) / 0.12) * Math.sin((lt - OV) * 26) * 0.012 : 0;
    active.o.el.style.transform = drift.trim() + (settle ? ' scale(' + (1 + settle).toFixed(4) + ')' : '');
    flashEl.style.opacity = '0';
  }
  if (grainEl) { const fr = Math.floor(t * 24); grainEl.style.transform = 'translate(' + (((fr * 37) % 100) - 50) * 0.3 * S + 'px,' + (((fr * 61) % 100) - 50) * 0.3 * S + 'px)'; }
  if (leakEl) {
    // Destello de luz cálida que cruza en cada corte (y al empezar)
    const q = ai > 0 ? clamp(lt / (OV + 0.35), 0, 1) : clamp(lt / 0.9, 0, 1);
    leakEl.style.opacity = (Math.sin(q * Math.PI) * (ai > 0 ? 0.55 : 0.35)).toFixed(3);
    leakEl.style.transform = 'translateX(' + ((q * 2 - 1) * CFG.width * 0.9).toFixed(1) + 'px)';
  }
  if (CFG.look === 'moderno' && !inTx) {
    // Cámara: golpe de zoom en el gancho y temblor cuando cae el sello
    let extra = '';
    if (ai === 0) extra = ' scale(' + (1 + 0.16 * Math.exp(-lt / 0.22)).toFixed(4) + ')';
    if (active.s.type === 'stamp' && lt > 0.4) { const q = Math.exp(-7 * (lt - 0.4)); extra += ' translate(' + (Math.sin(lt * 100) * 16 * S * q).toFixed(1) + 'px,' + (Math.cos(lt * 83) * 11 * S * q).toFixed(1) + 'px)'; }
    if (extra) active.o.el.style.transform += extra;
  }
  drawSub(active, lt);
  if (pgEl) pgEl.style.transform = 'scaleX(' + clamp(t / CFG.duration, 0, 1).toFixed(4) + ')';
}

const api = {
  duration: () => CFG.duration, totalDuration: () => CFG.duration,
  seek: t => { seekTo(t); return api; }, totalTime: t => { if (t !== undefined) seekTo(t); return 0; },
  time: t => { if (t !== undefined) seekTo(t); return 0; }, progress: p => { if (p !== undefined) seekTo(p * CFG.duration); return 0; },
  pause: () => api, play: () => api
};
window.__timelines = window.__timelines || {}; window.__timelines.reel = api;
seekTo(0);
${input.isPreview ? `
let t0 = performance.now(), paused = false, held = 0;
const loop = now => { if (!paused) { held = ((now - t0) / 1000) % CFG.duration; seekTo(held); } requestAnimationFrame(loop); };
requestAnimationFrame(loop);
document.addEventListener('click', () => { paused = !paused; if (!paused) t0 = performance.now() - held * 1000; });` : ''}
})();
</script></body></html>`;
}
