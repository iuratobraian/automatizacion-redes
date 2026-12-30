/* Diseñador de PUBLICACIONES para Motion Studio.
 *
 * Dibuja, con Canvas 2D y sin servidor, las láminas de:
 *   - carrusel / publicación de feed  (1080 × 1350, 4:5)
 *   - historias en cadena             (1080 × 1920, 9:16)
 * con la misma identidad visual que los reels animados (crema/coral, noche, etc.).
 *
 * API:  PostDesigner.render(item, { format, brandId, handle, index, total }) -> canvas
 *       PostDesigner.renderAll(items, opts) -> canvas[]
 *       PostDesigner.zip(files)  -> Blob  (ZIP sin compresión, para descargar todo junto)
 */
(() => {
  const H_EDITORIAL = '"Playfair Display", Georgia, serif';
  const H_SPACE = '"Space Grotesk", system-ui, sans-serif';
  const H_SYNE = '"Syne", "Montserrat", sans-serif';
  const H_CORMORANT = '"Cormorant Garamond", Georgia, serif';
  const H_SORA = '"Sora", system-ui, sans-serif';
  const H_BEBAS = '"Bebas Neue", "Montserrat", sans-serif';
  const H_MONTS = '"Montserrat", system-ui, sans-serif';
  const H_OUTFIT = '"Outfit", system-ui, sans-serif';
  const H_FRAUNCES = '"Fraunces", Georgia, serif';

  const BRANDS = {
    // 1. Editorial (5)
    crema: { id: 'crema', label: 'Crema & Coral', category: 'Editorial', featured: true, bg: '#f6eee3', bg2: '#efe2d1', ink: '#1f1a16', soft: '#6b5f55', accent: '#e8743b', good: '#2f9e5f', bad: '#d6453d', card: '#ffffff', dark: false, head: H_EDITORIAL, pattern: 'dots', cardStyle: 'soft' },
    marfil: { id: 'marfil', label: 'Marfil & Olivo', category: 'Editorial', bg: '#f8f5ee', bg2: '#eae3d2', ink: '#1d241b', soft: '#606b5c', accent: '#5a7d4c', good: '#2f855a', bad: '#c53030', card: '#fffdf8', dark: false, head: H_FRAUNCES, pattern: 'lines', cardStyle: 'border' },
    tinta: { id: 'tinta', label: 'Tinta & Papel', category: 'Editorial', bg: '#f3f1ec', bg2: '#e4e0d8', ink: '#111111', soft: '#55524b', accent: '#c83e2b', good: '#1e7e4f', bad: '#c83e2b', card: '#ffffff', dark: false, head: H_EDITORIAL, pattern: 'grid', cardStyle: 'sharp' },
    pergamino: { id: 'pergamino', label: 'Pergamino & Vino', category: 'Editorial', bg: '#f4ebe1', bg2: '#e6d7c6', ink: '#26171a', soft: '#6f565b', accent: '#8c2d3b', good: '#2a7f62', bad: '#b83232', card: '#fdf9f5', dark: false, head: H_CORMORANT, pattern: 'none', cardStyle: 'border' },
    vogue: { id: 'vogue', label: 'Vogue Blanco & Negro', category: 'Editorial', featured: true, bg: '#ffffff', bg2: '#efefef', ink: '#0d0d0d', soft: '#595959', accent: '#0d0d0d', good: '#15803d', bad: '#dc2626', card: '#fafafa', dark: false, head: H_FRAUNCES, pattern: 'lines', cardStyle: 'sharp' },

    // 2. Noche & Tech (5)
    noche: { id: 'noche', label: 'Noche & Turquesa', category: 'Noche & Tech', featured: true, bg: '#0c1118', bg2: '#141c28', ink: '#f4f7fb', soft: '#9aa7b8', accent: '#35e0c2', good: '#35e0c2', bad: '#ff6b6b', card: '#18212e', dark: true, head: H_SPACE, pattern: 'dots', cardStyle: 'soft' },
    cyber: { id: 'cyber', label: 'Cyber Neón Cian', category: 'Noche & Tech', featured: true, bg: '#070913', bg2: '#12162e', ink: '#eef6ff', soft: '#8d9ec4', accent: '#00f0ff', good: '#2ef2a4', bad: '#ff3d7f', card: '#11162b', dark: true, head: H_SYNE, pattern: 'grid', cardStyle: 'glass' },
    matrix: { id: 'matrix', label: 'Terminal Verde', category: 'Noche & Tech', bg: '#060d09', bg2: '#0c1b12', ink: '#e8fff0', soft: '#7ea88e', accent: '#22c55e', good: '#4ade80', bad: '#f87171', card: '#0f2217', dark: true, head: H_SPACE, pattern: 'grid', cardStyle: 'border' },
    vapor: { id: 'vapor', label: 'Vaporwave Violeta', category: 'Noche & Tech', bg: '#150b24', bg2: '#261242', ink: '#fdf4ff', soft: '#bfa3d9', accent: '#f43f5e', good: '#34d399', bad: '#fb7185', card: '#211138', dark: true, head: H_OUTFIT, pattern: 'diag', cardStyle: 'glass' },
    ultravioleta: { id: 'ultravioleta', label: 'Ultravioleta Pro', category: 'Noche & Tech', featured: true, bg: '#0e0b1f', bg2: '#1c153d', ink: '#f5f3ff', soft: '#a59ec9', accent: '#8b5cf6', good: '#34d399', bad: '#fb7185', card: '#1a1436', dark: true, head: H_SORA, pattern: 'mesh', cardStyle: 'soft' },

    // 3. Pop & Impacto (5)
    sol: { id: 'sol', label: 'Sol & Negro', category: 'Pop & Impacto', featured: true, bg: '#ffd84a', bg2: '#ffc700', ink: '#14110c', soft: '#4a4028', accent: '#14110c', good: '#0f8a4f', bad: '#c62828', card: '#fffbea', dark: false, head: H_SYNE, pattern: 'dots', cardStyle: 'sharp' },
    acido: { id: 'acido', label: 'Lima Ácido', category: 'Pop & Impacto', bg: '#d9ff3f', bg2: '#b8f01a', ink: '#111408', soft: '#3f4722', accent: '#111408', good: '#15803d', bad: '#dc2626', card: '#f7ffe0', dark: false, head: H_BEBAS, pattern: 'diag', cardStyle: 'sharp' },
    fuego: { id: 'fuego', label: 'Fuego & Carbón', category: 'Pop & Impacto', featured: true, bg: '#160b09', bg2: '#2b120d', ink: '#fff5f2', soft: '#c79b91', accent: '#ff5722', good: '#22c55e', bad: '#ff3b30', card: '#24120e', dark: true, head: H_MONTS, pattern: 'rings', cardStyle: 'soft' },
    electrico: { id: 'electrico', label: 'Azul Eléctrico', category: 'Pop & Impacto', bg: '#0c27ff', bg2: '#0717a8', ink: '#ffffff', soft: '#bfd0ff', accent: '#ffe600', good: '#4ade80', bad: '#ff6b6b', card: '#1430c9', dark: true, head: H_SYNE, pattern: 'dots', cardStyle: 'sharp' },
    comic: { id: 'comic', label: 'Cómic Pop', category: 'Pop & Impacto', bg: '#fff4d6', bg2: '#ffe4a3', ink: '#171717', soft: '#574c35', accent: '#ef4444', good: '#16a34a', bad: '#dc2626', card: '#ffffff', dark: false, head: H_BEBAS, pattern: 'dots', cardStyle: 'border' },

    // 4. Belleza & Pastel (5)
    rosa: { id: 'rosa', label: 'Rosa & Fucsia', category: 'Belleza & Pastel', featured: true, bg: '#fdeef0', bg2: '#f8d9df', ink: '#2a1620', soft: '#7d5a68', accent: '#d6246e', good: '#2f9e75', bad: '#d6453d', card: '#ffffff', dark: false, head: H_CORMORANT, pattern: 'dots', cardStyle: 'soft' },
    lavanda: { id: 'lavanda', label: 'Lavanda Suave', category: 'Belleza & Pastel', bg: '#f3effb', bg2: '#e4dcf6', ink: '#221b33', soft: '#6b6085', accent: '#7c3aed', good: '#10b981', bad: '#e11d48', card: '#ffffff', dark: false, head: H_FRAUNCES, pattern: 'rings', cardStyle: 'soft' },
    durazno: { id: 'durazno', label: 'Durazno Glow', category: 'Belleza & Pastel', bg: '#fff1e8', bg2: '#ffdcc7', ink: '#2d1a12', soft: '#7d5b4c', accent: '#ea580c', good: '#16a34a', bad: '#dc2626', card: '#fffaf7', dark: false, head: H_OUTFIT, pattern: 'mesh', cardStyle: 'soft' },
    menta: { id: 'menta', label: 'Menta Fresca', category: 'Belleza & Pastel', bg: '#eafaf4', bg2: '#d2f2e5', ink: '#112921', soft: '#4a7063', accent: '#059669', good: '#059669', bad: '#e11d48', card: '#ffffff', dark: false, head: H_SORA, pattern: 'dots', cardStyle: 'soft' },
    perla: { id: 'perla', label: 'Perla & Rosé', category: 'Belleza & Pastel', bg: '#faf6f5', bg2: '#efe5e3', ink: '#292021', soft: '#786668', accent: '#be6a7a', good: '#2f9e75', bad: '#c94a4a', card: '#ffffff', dark: false, head: H_CORMORANT, pattern: 'none', cardStyle: 'border' },

    // 5. Océano & Fresco (5)
    oceano: { id: 'oceano', label: 'Océano & Cielo', category: 'Océano & Fresco', bg: '#0b2545', bg2: '#13315c', ink: '#f2f7ff', soft: '#a9bcd6', accent: '#59b4ff', good: '#4cd6a0', bad: '#ff7a7a', card: '#16355f', dark: true, head: H_SORA, pattern: 'dots', cardStyle: 'soft' },
    glaciar: { id: 'glaciar', label: 'Glaciar Polar', category: 'Océano & Fresco', bg: '#eef7fc', bg2: '#d7ecf8', ink: '#0f2537', soft: '#4c6d85', accent: '#0284c7', good: '#0d9488', bad: '#dc2626', card: '#ffffff', dark: false, head: H_OUTFIT, pattern: 'lines', cardStyle: 'soft' },
    turquesa: { id: 'turquesa', label: 'Turquesa Caribe', category: 'Océano & Fresco', bg: '#082c30', bg2: '#0f474d', ink: '#ecfeff', soft: '#8ac5cb', accent: '#2dd4bf', good: '#34d399', bad: '#fb7185', card: '#123e44', dark: true, head: H_MONTS, pattern: 'rings', cardStyle: 'glass' },
    laguna: { id: 'laguna', label: 'Laguna Profunda', category: 'Océano & Fresco', bg: '#071c2c', bg2: '#0c304a', ink: '#f0f9ff', soft: '#92b6cf', accent: '#38bdf8', good: '#34d399', bad: '#f87171', card: '#102b40', dark: true, head: H_SPACE, pattern: 'grid', cardStyle: 'soft' },
    cielo: { id: 'cielo', label: 'Cielo Claro', category: 'Océano & Fresco', bg: '#f0f7ff', bg2: '#dcebff', ink: '#12263f', soft: '#536c8d', accent: '#2563eb', good: '#16a34a', bad: '#e11d48', card: '#ffffff', dark: false, head: H_SORA, pattern: 'dots', cardStyle: 'border' },

    // 6. Lujo & Premium (5)
    obsidiana: { id: 'obsidiana', label: 'Obsidiana & Oro', category: 'Lujo & Premium', featured: true, bg: '#0a0a0c', bg2: '#16161b', ink: '#faf7f0', soft: '#a69d8b', accent: '#d4af37', good: '#4ade80', bad: '#f87171', card: '#141418', dark: true, head: H_EDITORIAL, pattern: 'lines', cardStyle: 'border' },
    champagne: { id: 'champagne', label: 'Champagne & Seda', category: 'Lujo & Premium', featured: true, bg: '#f7f1e6', bg2: '#eadcc7', ink: '#231d15', soft: '#736552', accent: '#a87e38', good: '#2f855a', bad: '#c53030', card: '#fffcf7', dark: false, head: H_CORMORANT, pattern: 'none', cardStyle: 'soft' },
    esmeralda: { id: 'esmeralda', label: 'Esmeralda Real', category: 'Lujo & Premium', featured: true, bg: '#071f18', bg2: '#0d3328', ink: '#f2fbf7', soft: '#8cb8a8', accent: '#d9b36c', good: '#34d399', bad: '#fb7185', card: '#102c23', dark: true, head: H_FRAUNCES, pattern: 'rings', cardStyle: 'border' },
    burdeos: { id: 'burdeos', label: 'Burdeos Velvet', category: 'Lujo & Premium', bg: '#22090f', bg2: '#38101a', ink: '#fdf2f4', soft: '#c99ba6', accent: '#f0b86e', good: '#4ade80', bad: '#fb7185', card: '#2d0d15', dark: true, head: H_EDITORIAL, pattern: 'mesh', cardStyle: 'glass' },
    bronce: { id: 'bronce', label: 'Bronce & Ónix', category: 'Lujo & Premium', bg: '#13100e', bg2: '#221c18', ink: '#f7f2ed', soft: '#ad9d91', accent: '#cd7f32', good: '#4ade80', bad: '#f87171', card: '#1c1714', dark: true, head: H_SYNE, pattern: 'diag', cardStyle: 'soft' },

    // 7. Gastronomía & Cálido (5)
    terracota: { id: 'terracota', label: 'Terracota Artesanal', category: 'Gastronomía & Cálido', featured: true, bg: '#f8ece4', bg2: '#ecd4c5', ink: '#2b1912', soft: '#7d5c4e', accent: '#c2410c', good: '#15803d', bad: '#b91c1c', card: '#fffaf6', dark: false, head: H_FRAUNCES, pattern: 'dots', cardStyle: 'soft' },
    espresso: { id: 'espresso', label: 'Espresso & Crema', category: 'Gastronomía & Cálido', featured: true, bg: '#1b130e', bg2: '#2e2017', ink: '#faf3eb', soft: '#bca694', accent: '#e09f5a', good: '#4ade80', bad: '#f87171', card: '#261a13', dark: true, head: H_EDITORIAL, pattern: 'rings', cardStyle: 'soft' },
    matcha: { id: 'matcha', label: 'Matcha Latte', category: 'Gastronomía & Cálido', bg: '#eff5ea', bg2: '#dbe7d0', ink: '#1b2615', soft: '#5a6b50', accent: '#4d7c0f', good: '#15803d', bad: '#dc2626', card: '#fafdf7', dark: false, head: H_OUTFIT, pattern: 'dots', cardStyle: 'soft' },
    azafran: { id: 'azafran', label: 'Azafrán & Especias', category: 'Gastronomía & Cálido', bg: '#fff5e0', bg2: '#fde2b0', ink: '#291a05', soft: '#75592f', accent: '#d97706', good: '#15803d', bad: '#dc2626', card: '#fffdf7', dark: false, head: H_MONTS, pattern: 'diag', cardStyle: 'border' },
    canela: { id: 'canela', label: 'Canela & Vainilla', category: 'Gastronomía & Cálido', bg: '#f5ebe0', bg2: '#e3d5ca', ink: '#2c2018', soft: '#756052', accent: '#9c5221', good: '#2f855a', bad: '#c53030', card: '#fdfaf7', dark: false, head: H_CORMORANT, pattern: 'lines', cardStyle: 'soft' },

    // 8. Urbano & Brutalista (5)
    cemento: { id: 'cemento', label: 'Cemento Urbano', category: 'Urbano & Brutalista', bg: '#e5e7eb', bg2: '#d1d5db', ink: '#111827', soft: '#4b5563', accent: '#ef4444', good: '#16a34a', bad: '#dc2626', card: '#f9fafb', dark: false, head: H_BEBAS, pattern: 'grid', cardStyle: 'sharp' },
    asfalto: { id: 'asfalto', label: 'Asfalto & Naranja', category: 'Urbano & Brutalista', bg: '#18181b', bg2: '#27272a', ink: '#fafafa', soft: '#a1a1aa', accent: '#f97316', good: '#22c55e', bad: '#ef4444', card: '#222226', dark: true, head: H_MONTS, pattern: 'diag', cardStyle: 'sharp' },
    grafito: { id: 'grafito', label: 'Grafito Minimal', category: 'Urbano & Brutalista', bg: '#111315', bg2: '#1d2024', ink: '#f3f4f6', soft: '#9ca3af', accent: '#e5e7eb', good: '#34d399', bad: '#f87171', card: '#191c20', dark: true, head: H_SPACE, pattern: 'grid', cardStyle: 'border' },
    alerta: { id: 'alerta', label: 'Alerta Industrial', category: 'Urbano & Brutalista', bg: '#141414', bg2: '#212121', ink: '#ffffff', soft: '#a3a3a3', accent: '#facc15', good: '#4ade80', bad: '#ef4444', card: '#1c1c1c', dark: true, head: H_BEBAS, pattern: 'diag', cardStyle: 'border' },
    neopunk: { id: 'neopunk', label: 'Neo Punk Magenta', category: 'Urbano & Brutalista', bg: '#140914', bg2: '#260f26', ink: '#fff0fb', soft: '#c797bf', accent: '#ec4899', good: '#34d399', bad: '#fb7185', card: '#1f0d1f', dark: true, head: H_SYNE, pattern: 'grid', cardStyle: 'sharp' },

    // 9. Fintech & Pro (5)
    pizarra: { id: 'pizarra', label: 'Pizarra Ejecutiva', category: 'Fintech & Pro', featured: true, bg: '#0f172a', bg2: '#1e293b', ink: '#f8fafc', soft: '#94a3b8', accent: '#38bdf8', good: '#22c55e', bad: '#ef4444', card: '#172236', dark: true, head: H_SORA, pattern: 'grid', cardStyle: 'soft' },
    cobalto: { id: 'cobalto', label: 'Cobalto Corporativo', category: 'Fintech & Pro', bg: '#f1f5f9', bg2: '#e2e8f0', ink: '#0f172a', soft: '#475569', accent: '#1d4ed8', good: '#16a34a', bad: '#dc2626', card: '#ffffff', dark: false, head: H_MONTS, pattern: 'lines', cardStyle: 'border' },
    bosque: { id: 'bosque', label: 'Bosque Capital', category: 'Fintech & Pro', bg: '#091914', bg2: '#112b22', ink: '#f0fdf4', soft: '#86b5a0', accent: '#10b981', good: '#34d399', bad: '#f87171', card: '#0e241c', dark: true, head: H_SPACE, pattern: 'dots', cardStyle: 'soft' },
    titanio: { id: 'titanio', label: 'Titanio & Índigo', category: 'Fintech & Pro', bg: '#f4f4f7', bg2: '#e4e4ec', ink: '#18181b', soft: '#52525b', accent: '#4f46e5', good: '#16a34a', bad: '#dc2626', card: '#ffffff', dark: false, head: H_OUTFIT, pattern: 'grid', cardStyle: 'soft' },
    zafiro: { id: 'zafiro', label: 'Zafiro Analítico', category: 'Fintech & Pro', bg: '#091124', bg2: '#122142', ink: '#f0f6ff', soft: '#8ea8d1', accent: '#60a5fa', good: '#34d399', bad: '#fb7185', card: '#101b36', dark: true, head: H_SORA, pattern: 'mesh', cardStyle: 'glass' },

    // 10. Cine & Orgánico (5)
    sepia: { id: 'sepia', label: 'Sepia Analógico', category: 'Cine & Orgánico', bg: '#efe4d4', bg2: '#dfd0b8', ink: '#292118', soft: '#6e5e4b', accent: '#9a5b25', good: '#2f855a', bad: '#c53030', card: '#f9f4ec', dark: false, head: H_EDITORIAL, pattern: 'lines', cardStyle: 'border' },
    atardecer: { id: 'atardecer', label: 'Atardecer Cálido', category: 'Cine & Orgánico', bg: '#26111c', bg2: '#471b27', ink: '#fff4f0', soft: '#d1a3ab', accent: '#fb923c', good: '#4ade80', bad: '#fb7185', card: '#361623', dark: true, head: H_FRAUNCES, pattern: 'mesh', cardStyle: 'soft' },
    aurora: { id: 'aurora', label: 'Aurora Boreal', category: 'Cine & Orgánico', featured: true, bg: '#08181e', bg2: '#102b33', ink: '#ecfeff', soft: '#87b7bf', accent: '#2dd4bf', good: '#4ade80', bad: '#fb7185', card: '#0e242b', dark: true, head: H_OUTFIT, pattern: 'mesh', cardStyle: 'glass' },
    selva: { id: 'selva', label: 'Selva Botánica', category: 'Cine & Orgánico', bg: '#142419', bg2: '#1e3625', ink: '#f2f9f4', soft: '#96b89f', accent: '#a3e635', good: '#4ade80', bad: '#f87171', card: '#192e20', dark: true, head: H_FRAUNCES, pattern: 'rings', cardStyle: 'soft' },
    arena: { id: 'arena', label: 'Arena & Sol', category: 'Cine & Orgánico', bg: '#f4ece1', bg2: '#e8dac6', ink: '#262018', soft: '#706352', accent: '#d97706', good: '#15803d', bad: '#b91c1c', card: '#fcf9f4', dark: false, head: H_OUTFIT, pattern: 'rings', cardStyle: 'soft' }
  };
  const BRAND_LIST = Object.values(BRANDS);
  const BRAND_IDS = Object.keys(BRANDS);
  function pickRotatedBrand(seed = 0, excludeIds = []) {
    const excluded = new Set(Array.isArray(excludeIds) ? excludeIds : []);
    const pool = BRAND_IDS.filter(id => !excluded.has(id));
    const list = pool.length ? pool : BRAND_IDS;
    const idx = Math.abs(Math.floor(Number(seed) || 0)) % list.length;
    return BRANDS[list[idx]];
  }
  const BODY = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  const W = 1080;

  function brandFor(opts) {
    const b = { ...(BRANDS[opts.brandId] || BRANDS.crema) };
    const hex = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? v : null);
    // Colores editados a mano (Editor de lámina): pisan los de la paleta
    ['accent', 'bg', 'bg2', 'ink', 'soft', 'card'].forEach(k => { if (opts.brand && hex(opts.brand[k])) b[k] = opts.brand[k]; });
    return b;
  }

  const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

  function wrap(ctx, text, maxW) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    words.forEach(w => {
      const t = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
    });
    if (cur) lines.push(cur);
    return lines;
  }

  function background(ctx, b, H, seed) {
    const g = ctx.createLinearGradient(0, 0, W * 0.6, H);
    g.addColorStop(0, b.bg); g.addColorStop(1, b.bg2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.filter = 'blur(70px)';
    ctx.fillStyle = b.accent;
    const k = (seed * 47) % 200;
    ctx.beginPath(); ctx.arc(60 + k, H * 0.2, 280, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.28;
    ctx.beginPath(); ctx.arc(W - 40 - k / 2, H * 0.82, 240, 0, 7); ctx.fill();
    ctx.restore();
    const pat = b.pattern || 'dots';
    ctx.save();
    if (pat === 'dots') {
      ctx.fillStyle = b.dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
      for (let y = 18; y < H; y += 34) for (let x = 18; x < W; x += 34) { ctx.beginPath(); ctx.arc(x, y, 2, 0, 7); ctx.fill(); }
    } else if (pat === 'grid') {
      ctx.strokeStyle = b.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.055)';
      ctx.lineWidth = 1.5;
      for (let x = 0; x <= W; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y <= H; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    } else if (pat === 'diag') {
      ctx.strokeStyle = b.dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.045)';
      ctx.lineWidth = 2;
      for (let i = -H; i < W + H; i += 32) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H, H); ctx.stroke(); }
    } else if (pat === 'lines') {
      ctx.strokeStyle = b.dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.045)';
      ctx.lineWidth = 1.5;
      for (let y = 24; y < H; y += 38) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    } else if (pat === 'rings') {
      ctx.strokeStyle = b.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
      ctx.lineWidth = 2;
      [180, 310, 440, 570].forEach(r => { ctx.beginPath(); ctx.arc(W / 2, H * 0.44, r, 0, Math.PI * 2); ctx.stroke(); });
    } else if (pat === 'mesh') {
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = b.good;
      ctx.filter = 'blur(90px)';
      ctx.beginPath(); ctx.arc(W * 0.78, H * 0.28, 220, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  function handlePill(ctx, b, handle) {
    if (!handle) return;
    ctx.save();
    ctx.font = `800 30px ${BODY}`;
    const tw = ctx.measureText(handle).width;
    const w = tw + 100, h = 62, x = (W - w) / 2, y = 58;
    ctx.fillStyle = b.card; ctx.shadowColor = 'rgba(0,0,0,0.12)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 6;
    rr(ctx, x, y, w, h, 31); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = b.accent; ctx.beginPath(); ctx.arc(x + 36, y + h / 2, 18, 0, 7); ctx.fill();
    ctx.fillStyle = b.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(handle, x + 66, y + h / 2 + 1);
    ctx.restore();
  }

  /* Caja del último título dibujado (para seleccionar el bloque en la vista previa) */
  let lastBox = null;
  function linesBox(ctx, list, cx, y0, lh, align, size) {
    let mw = 0;
    list.forEach(l => { mw = Math.max(mw, ctx.measureText(String(l)).width); });
    const x = align === 'center' ? cx - mw / 2 : align === 'right' ? cx - mw : cx;
    return { x: x - 10, y: y0 - size * 0.95, w: mw + 20, h: (list.length - 1) * lh + size * 1.25 };
  }

  /* Título con una palabra acentuada (cursiva y color de marca) */
  function titleBlock(ctx, b, text, accent, cx, top, maxW, size, align = 'center') {
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    const fit = (sz) => { ctx.font = `800 ${sz}px ${b.head}`; return wrap(ctx, text, maxW); };
    let sz = size, lines = fit(sz);
    while (lines.length > 4 && sz > 54) { sz -= 6; lines = fit(sz); }
    const lh = sz * 1.08;
    let mw = 0;
    lines.forEach((line, i) => {
      ctx.font = `800 ${sz}px ${b.head}`; mw = Math.max(mw, ctx.measureText(line).width * 1.03);
      const y = top + sz + i * lh;
      const idx = accent ? line.toLowerCase().indexOf(accent.toLowerCase()) : -1;
      if (idx < 0) {
        ctx.font = `800 ${sz}px ${b.head}`; ctx.fillStyle = b.ink; ctx.textAlign = align;
        ctx.fillText(line, cx, y);
        return;
      }
      const pre = line.slice(0, idx), mid = line.slice(idx, idx + accent.length), post = line.slice(idx + accent.length);
      ctx.font = `800 ${sz}px ${b.head}`; const wPre = ctx.measureText(pre).width, wPost = ctx.measureText(post).width;
      ctx.font = `italic 800 ${sz}px ${b.head}`; const wMid = ctx.measureText(mid).width;
      const total = wPre + wMid + wPost;
      let x = align === 'center' ? cx - total / 2 : cx;
      ctx.textAlign = 'left';
      ctx.font = `800 ${sz}px ${b.head}`; ctx.fillStyle = b.ink; ctx.fillText(pre, x, y); x += wPre;
      ctx.font = `italic 800 ${sz}px ${b.head}`; ctx.fillStyle = b.accent; ctx.fillText(mid, x, y); x += wMid;
      ctx.font = `800 ${sz}px ${b.head}`; ctx.fillStyle = b.ink; ctx.fillText(post, x, y);
    });
    ctx.restore();
    const endY = top + sz + (lines.length - 1) * lh + sz * 0.25;
    const bx = align === 'center' ? cx - mw / 2 : cx;
    lastBox = { x: bx - 10, y: top + sz * 0.05, w: mw + 20, h: endY - top - sz * 0.05 };
    return endY;
  }

  function card(ctx, b, x, y, w, h) {
    ctx.save();
    const radius = b.cardStyle === 'sharp' ? 18 : 46;
    ctx.fillStyle = b.cardStyle === 'glass'
      ? (b.dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.74)')
      : b.card;
    ctx.shadowColor = `rgba(0,0,0,${b.dark ? 0.45 : 0.14})`; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24;
    rr(ctx, x, y, w, h, radius); ctx.fill();
    if (b.cardStyle === 'border') {
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = b.accent;
      ctx.lineWidth = 4;
      ctx.stroke();
    } else if (b.cardStyle === 'glass') {
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  function rowItem(ctx, b, x, y, w, text, tone, size = 46) {
    ctx.save();
    ctx.font = `700 ${size}px ${BODY}`;
    const lines = wrap(ctx, text, w - 180);
    const h = Math.max(104, lines.length * size * 1.22 + 52);
    ctx.fillStyle = b.dark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.045)';
    rr(ctx, x, y, w, h, 28); ctx.fill();
    ctx.fillStyle = tone === 'good' ? b.good : tone === 'accent' ? b.accent : b.bad;
    rr(ctx, x + 22, y + (h - 70) / 2, 70, 70, 20); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `800 42px ${BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(tone === 'good' ? '✓' : tone === 'accent' ? '→' : '✕', x + 57, y + h / 2 + 2);
    ctx.fillStyle = b.ink; ctx.font = `700 ${size}px ${BODY}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    lines.forEach((l, i) => ctx.fillText(l, x + 118, y + h / 2 - ((lines.length - 1) * size * 1.22) / 2 + size * 0.36 + i * size * 1.22));
    ctx.restore();
    return h;
  }

  function emojiAt(ctx, e, x, y, size, rot = 0) {
    if (!e) return null;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.font = `${size}px ${EMOJI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 10;
    ctx.fillText(e, 0, 0); ctx.restore();
    return { x: x - size * 0.6, y: y - size * 0.6, w: size * 1.2, h: size * 1.2 };
  }

  function pill(ctx, b, text, x, y, size = 40, fill) {
    ctx.save(); ctx.font = `800 ${size}px ${BODY}`;
    const w = ctx.measureText(text).width + size * 1.6, h = size * 1.9;
    ctx.fillStyle = fill || b.accent; rr(ctx, x - w / 2, y, w, h, h / 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + h / 2 + 2);
    ctx.restore(); return { x: x - w / 2, y, w, h };
  }

  function footer(ctx, b, H, opts, isStory) {
    ctx.save();
    if (!isStory && opts.total > 1) {
      const n = opts.total, gap = 26, startX = W / 2 - ((n - 1) * gap) / 2;
      for (let i = 0; i < n; i++) { ctx.fillStyle = i === opts.index ? b.accent : (b.dark ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.18)'); ctx.beginPath(); ctx.arc(startX + i * gap, H - 74, i === opts.index ? 9 : 7, 0, 7); ctx.fill(); }
      if (opts.index < n - 1) { ctx.fillStyle = b.soft; ctx.font = `800 40px ${BODY}`; ctx.textAlign = 'right'; ctx.fillText('→', W - 70, H - 62); }
    }
    ctx.restore();
  }

  function render(item, opts = {}) {
    const isStory = opts.format === 'story';
    const H = isStory ? 1920 : 1350;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const b = brandFor(opts);
    const top = isStory ? 230 : 190;
    const bottom = H - (isStory ? 220 : 150);
    const pad = 80, inner = W - pad * 2;
    const midY = (top + bottom) / 2;

    /* Plantilla de fondo del editor (editor-plantillas.js): el fondo es la imagen, los colores y la fuente salen
     * de la plantilla (o de la elección manual) y todo el contenido se encaja en su ZONA SEGURA. */
    const EP = window.EditorPlantillas;
    const tplId = opts.templateId && EP?.TEMPLATE_BY_ID?.[opts.templateId] ? opts.templateId : '';
    let zoneTx = null;
    if (tplId) {
      const hex = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? v : '');
      const st = EP.styleFor(tplId, { presetId: opts.presetId, fontId: opts.fontId, text: hex(opts.brand?.ink), accent: hex(opts.brand?.accent) });
      Object.assign(b, {
        ink: st.text, soft: st.text, accent: st.accent, good: st.accent, dark: st.template.dark,
        card: st.template.dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.72)', cardStyle: 'glass',
        head: EP.fontStack(st.font.id)
      });
      EP.loadFont(st.font.id);
      const mode = opts.bgMode === 'cover' ? 'cover' : 'extend';
      EP.drawBackground(ctx, tplId, W, H, mode);
      const z = EP.mapZone(tplId, W, H, mode);
      if (st.template.panel) { ctx.save(); ctx.fillStyle = st.template.panelColor; rr(ctx, z.x - 30, z.y - 30, z.w + 60, z.h + 60, 28); ctx.fill(); ctx.restore(); }
      if (!opts._measure) {
        // Primera pasada sin mover nada para medir el contenido real; después se encaja (centrado) en la zona
        const tmp = {};
        render(item, { ...opts, _measure: true, boxes: tmp, blockTx: {}, overlay: null });
        const list = Object.values(tmp).filter(bx => bx && bx.w > 0 && bx.h > 0);
        const oy0 = isStory ? 140 : 0;
        const u = list.length
          ? list.reduce((a, bx) => ({ x1: Math.min(a.x1, bx.x), y1: Math.min(a.y1, bx.y), x2: Math.max(a.x2, bx.x + bx.w), y2: Math.max(a.y2, bx.y + bx.h) }), { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity })
          : { x1: pad, y1: top + oy0, x2: W - pad, y2: bottom + oy0 };
        const uw = Math.max(1, u.x2 - u.x1), uh = Math.max(1, u.y2 - u.y1);
        const zs = Math.min(z.w / uw, z.h / uh, 1.5);
        zoneTx = { s: zs, x: z.x + (z.w - uw * zs) / 2 - u.x1 * zs, y: z.y + (z.h - uh * zs) / 2 - u.y1 * zs };
      }
    } else {
      background(ctx, b, H, (opts.index || 0) + 1);
      if (typeof opts.underlay === 'function') opts.underlay(ctx, W, H, b); // foto de fondo (Editor de lámina)
      handlePill(ctx, b, opts.handle);
      footer(ctx, b, H, opts, isStory);
    }
    const zoneScale = zoneTx ? zoneTx.s : 1;

    /* Bloques editables desde la vista previa: cada texto se dibuja con su propio desplazamiento/escala/color
     * (opts.blockTx[ruta] = { dx, dy, scale, color, hidden }) y su caja queda en opts.boxes[ruta].
     * La ruta es la del dato en el item ('title', 'items.0', 'left.title'…), así doble clic edita ese texto. */
    const tx = opts.blockTx || {};
    const boxes = opts.boxes || null;
    const oy = isStory ? 140 : 0;
    const blk = (key, ax, ay, fn) => {
      const t = tx[key] || {};
      if (t.hidden) return null;
      // En plantilla el contenido va escalado a la zona: el arrastre se compensa para que siga al puntero
      const s = Number(t.scale) > 0 ? Number(t.scale) : 1, dx = (Number(t.dx) || 0) / zoneScale, dy = (Number(t.dy) || 0) / zoneScale;
      const bb = t.color ? { ...b, ink: t.color, soft: t.color, accent: t.color, bad: t.color, good: t.color } : b;
      ctx.save();
      ctx.translate(ax + dx, ay + dy); if (s !== 1) ctx.scale(s, s); ctx.translate(-ax, -ay);
      const r = fn(bb);
      ctx.restore();
      if (boxes && r) boxes[key] = { x: ax + dx + (r.x - ax) * s, y: oy + ay + dy + (r.y - ay) * s, w: r.w * s, h: r.h * s };
      return r;
    };
    const title = (key, text, accent, cx, tTop, maxW, sz) => {
      let endY = tTop + sz * 1.25;
      blk(key, cx, tTop + sz, bb => { endY = titleBlock(ctx, bb, text, accent, cx, tTop, maxW, sz); return lastBox; });
      return endY;
    };
    // Renglones centrados (o a la izquierda) con su caja
    const lines = (key, list, cx, y0, lh, font, color, align = 'center') => {
      if (!list.length || !list.some(l => String(l).trim())) return null;
      return blk(key, cx, y0 + ((list.length - 1) * lh) / 2, bb => {
        ctx.font = font; ctx.fillStyle = bb[color] || color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
        list.forEach((l, i) => ctx.fillText(l, cx, y0 + i * lh));
        return linesBox(ctx, list, cx, y0, lh, align, parseInt(font.match(/(\d+)px/)?.[1] || 40, 10));
      });
    };
    const emo = (x, y, size, rot, fallback) => {
      const e = item.emoji ?? fallback;
      if (e) blk('emoji', x, y, () => emojiAt(ctx, e, x, y, size, rot));
    };

    ctx.save();
    if (zoneTx) { ctx.translate(zoneTx.x, zoneTx.y); ctx.scale(zoneTx.s, zoneTx.s); }
    if (isStory) ctx.translate(0, 140);
    switch (item.kind) {
      case 'cover': {
        const sz = isStory ? 160 : 140;
        const endY = title('title', item.title, item.accent, W / 2, top + (isStory ? 200 : 90), inner, sz);
        emo(W / 2, endY + 150, 170, -0.08, '✨');
        if (item.sub) blk('sub', W / 2, bottom - 34, bb => pill(ctx, bb, item.sub, W / 2, bottom - 70, 38, bb.ink === '#14110c' ? '#14110c' : bb.accent));
        break;
      }
      case 'list': {
        const endY = title('title', item.title, null, W / 2, top + 30, inner, 92);
        const items = (item.items || []).slice(0, 4);
        const y = endY + 50;
        const total = items.length * 126 + 90;
        card(ctx, b, pad, y, inner, total);
        let yy = y + 44;
        items.forEach((t, i) => {
          let h = 104;
          blk(`items.${i}`, W / 2, yy + 52, bb => { h = rowItem(ctx, bb, pad + 40, yy, inner - 80, t, item.tone === 'good' ? 'good' : 'bad', 46); return { x: pad + 40, y: yy, w: inner - 80, h }; });
          yy += h + 18;
        });
        if (item.note) lines('note', [item.note], W / 2, y + total + 90, 0, `700 46px ${BODY}`, 'soft');
        emo(W - 140, y - 10, 130, 0.12);
        break;
      }
      case 'stat': {
        lines('title', [String(item.title || '').toUpperCase()], W / 2, midY - 190, 0, `800 40px ${BODY}`, 'soft');
        blk('value', W / 2, midY + 15, bb => {
          card(ctx, bb, pad, midY - 150, inner, 330);
          ctx.fillStyle = bb.bad; ctx.font = `800 ${String(item.value).length > 5 ? 190 : 250}px ${bb.head}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(item.value, W / 2, midY + 15);
          return { x: pad, y: midY - 150, w: inner, h: 330 };
        });
        if (item.note) { ctx.font = `700 50px ${BODY}`; lines('note', wrap(ctx, item.note, inner - 40), W / 2, midY + 270, 64, `700 50px ${BODY}`, 'ink'); }
        emo(W - 150, midY - 160, 140, 0.15);
        break;
      }
      case 'step': {
        blk('n', W / 2, top + 62, bb => pill(ctx, bb, `Paso ${item.n}`, W / 2, top + 20, 44));
        const endY = title('title', item.title, null, W / 2, top + 150, inner, 104);
        ctx.font = `700 56px ${BODY}`;
        const bl = wrap(ctx, item.body || '', inner - 90);
        const h = bl.length * 78 + 100;
        blk('body', W / 2, endY + 40 + h / 2, bb => {
          card(ctx, bb, pad, endY + 40, inner, h);
          ctx.fillStyle = bb.ink; ctx.font = `700 56px ${BODY}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
          bl.forEach((l, i) => ctx.fillText(l, pad + 45, endY + 40 + 94 + i * 78));
          return { x: pad, y: endY + 40, w: inner, h };
        });
        ctx.save(); ctx.globalAlpha = 0.1; ctx.fillStyle = b.accent; ctx.font = `800 520px ${b.head}`; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; ctx.fillText(String(item.n), W - 40, bottom + 40); ctx.restore();
        emo(W - 140, endY + 20, 130, 0.12);
        break;
      }
      case 'versus': {
        const endY = title('title', item.title, null, W / 2, top + 20, inner, 88);
        const cw = (inner - 30) / 2;
        [['left', 'bad', pad], ['right', 'good', pad + cw + 30]].forEach(([side, tone, x]) => {
          const data = item[side] || {};
          const its = (data.items || []).slice(0, 3);
          const h = 120 + its.length * 150;
          card(ctx, b, x, endY + 40, cw, h);
          lines(`${side}.title`, [data.title || ''], x + 36, endY + 40 + 78, 0, `800 48px ${BODY}`, tone, 'left');
          its.forEach((t, i) => {
            const ry = endY + 40 + 110 + i * 150;
            blk(`${side}.items.${i}`, x + cw / 2, ry + 52, bb => ({ x: x + 22, y: ry, w: cw - 44, h: rowItem(ctx, bb, x + 22, ry, cw - 44, t, tone, 34) }));
          });
        });
        break;
      }
      case 'cta': {
        const sy = midY - 330;
        lines('title', [item.title || 'Comentá'], W / 2, sy + 130, 0, `800 ${isStory ? 150 : 130}px ${b.head}`, 'ink');
        const kw = String(item.keyword || 'GUIA').toUpperCase();
        blk('keyword', W / 2, sy + 320, bb => {
          ctx.font = `800 ${kw.length > 6 ? 150 : 190}px ${bb.head}`;
          const kwW = ctx.measureText(kw).width + 150;
          ctx.fillStyle = bb.accent; ctx.shadowColor = 'rgba(0,0,0,0.28)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 22; rr(ctx, (W - kwW) / 2, sy + 190, kwW, 260, 56); ctx.fill();
          ctx.shadowColor = 'transparent'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(kw, W / 2, sy + 322);
          return { x: (W - kwW) / 2, y: sy + 190, w: kwW, h: 260 };
        });
        ctx.font = `700 54px ${BODY}`;
        lines('note', wrap(ctx, item.note || '', inner), W / 2, sy + 540, 70, `700 54px ${BODY}`, 'soft');
        // burbuja de comentario (decorativa)
        ctx.save();
        ctx.font = `700 46px ${BODY}`; const bw = ctx.measureText(kw).width + 190;
        ctx.fillStyle = b.card; ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = 36; ctx.shadowOffsetY = 14; rr(ctx, W / 2 - bw / 2, sy + 650, bw, 110, 55); ctx.fill(); ctx.shadowColor = 'transparent';
        ctx.fillStyle = b.accent; ctx.beginPath(); ctx.arc(W / 2 - bw / 2 + 60, sy + 705, 34, 0, 7); ctx.fill();
        ctx.fillStyle = b.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(kw, W / 2 - bw / 2 + 118, sy + 708);
        ctx.restore();
        if (item.foot) { ctx.font = `700 40px ${BODY}`; lines('foot', wrap(ctx, item.foot, inner), W / 2, sy + 860, 54, `700 40px ${BODY}`, 'soft'); }
        emo(W / 2, sy - 10, 120, 0.1);
        break;
      }
      case 'quote': {
        if (item.tag) blk('tag', W / 2, top + 52, bb => pill(ctx, bb, String(item.tag).toUpperCase(), W / 2, top + 20, 34));
        card(ctx, b, pad, top + 120, inner, bottom - top - 240);
        ctx.fillStyle = b.accent; ctx.font = `800 180px ${b.head}`; ctx.textAlign = 'center'; ctx.fillText('“', W / 2, top + 280);
        title(item.text != null ? 'text' : 'title', item.text || item.title || '', item.accent, W / 2, top + 310, inner - 100, 74);
        if (item.note) lines('note', [item.note], W / 2, bottom - 170, 0, `700 42px ${BODY}`, 'soft');
        emo(W - 140, top + 110, 130, 0.12);
        break;
      }
      case 'poll': {
        const endY = title('title', item.title || '¿Vos qué elegís?', null, W / 2, top + 40, inner, 98);
        const optsList = (item.options || ['Opción A', 'Opción B']).slice(0, 3);
        const pcts = optsList.map((_, i) => i === 0 ? 68 : i === 1 ? 32 : 24);
        optsList.forEach((opt, i) => {
          const y = endY + 60 + i * 165;
          blk(`options.${i}`, W / 2, y + 67, bb => {
            card(ctx, bb, pad, y, inner, 134);
            ctx.save(); ctx.fillStyle = bb.accent; ctx.globalAlpha = 0.22;
            rr(ctx, pad, y, inner * (pcts[i] / 100), 134, bb.cardStyle === 'sharp' ? 18 : 46); ctx.fill(); ctx.restore();
            ctx.fillStyle = bb.ink; ctx.font = `800 44px ${BODY}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            ctx.fillText(String(opt), pad + 44, y + 68);
            ctx.fillStyle = bb.accent; ctx.textAlign = 'right'; ctx.fillText(`${pcts[i]}%`, W - pad - 44, y + 68);
            return { x: pad, y, w: inner, h: 134 };
          });
        });
        emo(W / 2, bottom - 90, 150, -0.08);
        break;
      }
      case 'question': {
        const endY = title('title', item.title, null, W / 2, top + 60, inner, 112);
        blk('items.0', W / 2, endY + 210, bb => {
          card(ctx, bb, pad, endY + 50, inner, 320);
          ctx.fillStyle = bb.ink; ctx.font = `700 54px ${BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
          wrap(ctx, `“${(item.items || [''])[0]}”`, inner - 100).forEach((l, i) => ctx.fillText(l, W / 2, endY + 170 + i * 72));
          return { x: pad, y: endY + 50, w: inner, h: 320 };
        });
        const bw = (inner - 30) / 2;
        (item.options || ['Sí', 'No']).slice(0, 2).forEach((o, i) => {
          const x = pad + i * (bw + 30), y = endY + 430;
          blk(`options.${i}`, x + bw / 2, y + 65, bb => {
            ctx.fillStyle = i === 0 ? bb.accent : bb.card; ctx.shadowColor = 'rgba(0,0,0,0.16)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12; rr(ctx, x, y, bw, 130, 65); ctx.fill(); ctx.shadowColor = 'transparent';
            ctx.fillStyle = i === 0 ? '#fff' : bb.ink; ctx.font = `800 46px ${BODY}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o, x + bw / 2, y + 66);
            return { x, y, w: bw, h: 130 };
          });
        });
        emo(W / 2, endY + 720, 200, -0.1);
        break;
      }
      default: {
        title('title', item.title || '', item.accent, W / 2, midY - 200, inner, 110);
      }
    }
    ctx.restore();
    if (zoneTx && boxes) {
      Object.values(boxes).forEach(bx => { bx.x = zoneTx.x + bx.x * zoneTx.s; bx.y = zoneTx.y + bx.y * zoneTx.s; bx.w *= zoneTx.s; bx.h *= zoneTx.s; });
    }
    if (typeof opts.overlay === 'function') opts.overlay(ctx, W, H, b); // logo / sello (Editor de lámina)
    return c;
  }

  function renderAll(items, opts = {}) {
    const list = Array.isArray(items) ? items : [];
    // Cada lámina puede traer su propia plantilla de fondo (Motion Studio elige una por rol: portada, lista, cierre…)
    return list.map((it, i) => render(it, { ...opts, ...(it && it.templateId ? { templateId: it.templateId } : {}), ...(it && it.presetId ? { presetId: it.presetId } : {}), index: i, total: list.length }));
  }

  /* ZIP "store" (sin compresión) para descargar todas las láminas juntas */
  const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

  async function zip(files) {
    const enc = new TextEncoder();
    const parts = []; const central = []; let offset = 0;
    for (const f of files) {
      const data = new Uint8Array(await f.blob.arrayBuffer());
      const name = enc.encode(f.name);
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(lh.buffer, name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      central.push(ch.buffer, name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((a, p) => a + (p.byteLength ?? p.length), 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
  }

  /* Sector «Feed 4:5» de la Fábrica: plantillas ESTÁTICAS nativas 1080×1350 (no recorte del 9:16).
   * Cada una combina un tipo de lámina con una marca; el texto sale del reel (gancho / revelación / CTA). */
  const FEED_TEMPLATES = [
    ['feed-portada-crema', 'Portada Crema', 'cover', 'crema'],
    ['feed-portada-esmeralda', 'Portada Esmeralda', 'cover', 'esmeralda'],
    ['feed-cita-vogue', 'Cita Vogue', 'quote', 'vogue'],
    ['feed-cita-obsidiana', 'Cita Obsidiana', 'quote', 'obsidiana'],
    ['feed-dato-pizarra', 'Dato Ejecutivo', 'stat', 'pizarra'],
    ['feed-dato-sol', 'Dato Impacto', 'stat', 'sol'],
    ['feed-lista-menta', 'Lista Sí', 'list', 'menta', { tone: 'good' }],
    ['feed-lista-fuego', 'Lista Errores', 'list', 'fuego', { tone: 'bad' }],
    ['feed-paso-champagne', 'Paso a Paso', 'step', 'champagne'],
    ['feed-versus-tinta', 'Versus Tinta', 'versus', 'tinta'],
    ['feed-pregunta-lavanda', 'Pregunta Lavanda', 'question', 'lavanda'],
    ['feed-encuesta-cielo', 'Encuesta Cielo', 'poll', 'cielo'],
    ['feed-cta-rosa', 'CTA Comentá', 'cta', 'rosa'],
    ['feed-cta-noche', 'CTA Noche', 'cta', 'noche']
  ].map(([id, label, kind, brandId, extra = {}]) => ({ id, label, kind, brandId, category: 'Feed 4:5', ...extra }));
  const FEED_BY_ID = Object.fromEntries(FEED_TEMPLATES.map(t => [t.id, t]));

  function splitItems(text) {
    const raw = String(text || '').trim();
    if (!raw) return [];
    let parts = raw.split(/\s*(?:\n|\s\/\s|\/|;|•)\s*/).filter(Boolean);
    if (parts.length < 2) parts = raw.split(/(?<=[.!?])\s+/).filter(Boolean);
    return parts.map(p => p.replace(/^\d{1,2}[.)]\s*/, '').trim()).filter(Boolean);
  }

  function itemFromRow(row = {}, tplId, index = 0) {
    const tpl = FEED_BY_ID[tplId] || FEED_TEMPLATES[0];
    const hook = String(row.hook || '').trim() || 'Tu idea en una frase';
    const reveal = String(row.reveal || '').trim();
    const cta = String(row.cta || '').trim();
    const items = splitItems(reveal);
    const kpi = (hook.match(/[+\-]?\d+(?:[.,]\d+)?\s?(?:%|x|k|K|M)?/) || reveal.match(/[+\-]?\d+(?:[.,]\d+)?\s?(?:%|x|k|K|M)?/) || [])[0];
    switch (tpl.kind) {
      case 'cover': return { kind: 'cover', title: hook, sub: cta || row.badge || items[0] || '', emoji: row.emoji || '✨' };
      case 'quote': return { kind: 'quote', text: hook, note: reveal.slice(0, 60), tag: row.badge || 'Idea' };
      case 'stat': return { kind: 'stat', value: (kpi || String(index + 1)).trim(), title: (kpi ? hook.replace(kpi, '').trim() : row.badge) || 'Resultado', note: reveal };
      case 'list': return { kind: 'list', title: hook, items: items.length ? items : [reveal || hook], tone: tpl.tone };
      case 'step': return { kind: 'step', n: index + 1, title: hook, body: reveal };
      case 'versus': {
        const pair = reveal.split(/\s+vs\.?\s+|\s\/\s/i).map(s => s.trim()).filter(Boolean);
        const half = Math.max(1, Math.ceil(items.length / 2));
        const left = pair.length === 2 ? [pair[0]] : items.slice(0, half);
        const right = pair.length === 2 ? [pair[1]] : items.slice(half);
        return { kind: 'versus', title: hook, left: { title: 'Antes', items: left.length ? left : ['Sin sistema'] }, right: { title: 'Ahora', items: right.length ? right : [reveal || 'Con sistema'] } };
      }
      case 'question': return { kind: 'question', title: hook, items: [reveal || '¿Qué opinás?'], options: ['Sí', 'No'] };
      case 'poll': return { kind: 'poll', title: hook, options: items.length >= 2 ? items.slice(0, 3) : ['Sí', 'No'] };
      case 'cta': {
        const kw = (cta.match(/\b[A-ZÁÉÍÓÚÑ]{3,}\b/) || [])[0] || (cta.split(/\s+/).pop() || 'INFO');
        return { kind: 'cta', title: 'Comentá', keyword: kw.replace(/[^\wÁÉÍÓÚÑáéíóúñ]/g, '').toUpperCase() || 'INFO', note: hook, foot: reveal };
      }
      default: return { kind: 'cover', title: hook, sub: reveal };
    }
  }

  /* Lámina de feed nativa 1080×1350 a partir de una fila de la Fábrica */
  function renderFeedRow(row, tplId, opts = {}) {
    const tpl = FEED_BY_ID[tplId] || FEED_TEMPLATES[0];
    // Si la lámina se editó en el Editor de lámina (feed-editor.js), se usa esa versión
    const ed = window.FeedEditor?.resolve?.(row, tpl.id);
    if (ed) return render(ed.item, { ...opts, ...ed.opts, format: 'feed' });
    return render(itemFromRow(row, tpl.id, opts.index || 0), { ...opts, format: 'feed', brandId: opts.brandId || tpl.brandId });
  }

  window.PostDesigner = Object.freeze({ render, renderAll, zip, BRANDS, BRAND_LIST, BRAND_IDS, pickRotatedBrand, FEED_TEMPLATES, FEED_BY_ID, itemFromRow, renderFeedRow });
})();
