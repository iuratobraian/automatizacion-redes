/* Presets visuales Pro para Fábrica de Reels:
 * 20 tipografías editoriales y display curadas (Google Fonts + respaldo local),
 * 25 plantillas reales en 5 categorías prácticas, compatibilidad con IDs heredados,
 * acabados, encuadres, paletas y secuenciador con soporte de favoritas.
 */
(() => {
  const fonts = [
    /* --- Editorial & Lujo (6) --- */
    ['playfair', 'Playfair Display (Editorial Serif)', '"Playfair Display","Noto Serif",Georgia,serif'],
    ['cormorant', 'Cormorant Garamond (Alta Costura)', '"Cormorant Garamond",P052,Georgia,serif'],
    ['bodoni', 'Bodoni Moda (Revista Lujo)', '"Bodoni Moda",C059,"Noto Serif",serif'],
    ['instrument-serif', 'Instrument Serif (Minimal Arte)', '"Instrument Serif","Playfair Display",Georgia,serif'],
    ['fraunces', 'Fraunces (Editorial Cálida)', 'Fraunces,"Bitstream Charter",Georgia,serif'],
    ['cinzel', 'Cinzel (Cine Monumental)', 'Cinzel,"URW Bookman",Georgia,serif'],
    /* --- Impacto & Display (6) --- */
    ['bebas', 'Bebas Neue (Póster Impacto)', '"Bebas Neue","Nimbus Sans Narrow",Impact,sans-serif'],
    ['anton', 'Anton (Brutalista Bold)', 'Anton,Impact,"Arial Black",sans-serif'],
    ['syne', 'Syne (Agencia Creativa)', 'Syne,"URW Gothic",sans-serif'],
    ['archivo-black', 'Archivo Black (Titular Viral)', '"Archivo Black",Impact,sans-serif'],
    ['oswald', 'Oswald (Condensada Pro)', 'Oswald,"Nimbus Sans Narrow",sans-serif'],
    ['unbounded', 'Unbounded (Futurista)', 'Unbounded,"URW Gothic",sans-serif'],
    /* --- Sans Moderna UI (5) --- */
    ['plus-jakarta', 'Plus Jakarta Sans (UI Premium)', '"Plus Jakarta Sans","Open Sans",sans-serif'],
    ['outfit', 'Outfit (Geométrica Limpia)', 'Outfit,"URW Gothic",sans-serif'],
    ['montserrat', 'Montserrat (Creadores Pro)', 'Montserrat,"Open Sans",sans-serif'],
    ['space-grotesk', 'Space Grotesk (Suiza Tech)', '"Space Grotesk",Cantarell,sans-serif'],
    ['sora', 'Sora (Fintech Minimal)', 'Sora,"Noto Sans",sans-serif'],
    /* --- Caligráfica / Firma legible (2) --- */
    ['dancing-script', 'Dancing Script (Firma Fluida)', '"Dancing Script",Caveat,cursive'],
    ['caveat', 'Caveat (Manuscrita Editorial)', 'Caveat,Z003,cursive'],
    /* --- Monospace (1) --- */
    ['jetbrains-mono', 'JetBrains Mono (Código Pro)', '"JetBrains Mono",Hack,"Liberation Mono",monospace'],
    /* --- Cursivas elegantes de tendencia (letras grandes de firma) --- */
    ['great-vibes', 'Great Vibes (Cursiva Lujo)', '"Great Vibes","Dancing Script",cursive', { weight: 400, script: true, sizeBoost: 1.32 }],
    ['allura', 'Allura (Cursiva Fina)', 'Allura,"Dancing Script",cursive', { weight: 400, script: true, sizeBoost: 1.36 }],
    ['parisienne', 'Parisienne (Cursiva París)', 'Parisienne,"Dancing Script",cursive', { weight: 400, script: true, sizeBoost: 1.22 }],
    ['pinyon-script', 'Pinyon Script (Caligrafía Clásica)', '"Pinyon Script","Dancing Script",cursive', { weight: 400, script: true, sizeBoost: 1.22 }],
    ['alex-brush', 'Alex Brush (Pincel Elegante)', '"Alex Brush","Dancing Script",cursive', { weight: 400, script: true, sizeBoost: 1.3 }],
    ['sacramento', 'Sacramento (Monoline Moderna)', 'Sacramento,"Dancing Script",cursive', { weight: 400, script: true, sizeBoost: 1.4 }],
    ['mrs-saint-delafield', 'Mrs Saint Delafield (Firma Autor)', '"Mrs Saint Delafield","Dancing Script",cursive', { weight: 400, script: true, sizeBoost: 1.45 }],
    ['corinthia', 'Corinthia (Firma Alta Costura)', 'Corinthia,"Dancing Script",cursive', { weight: 700, script: true, sizeBoost: 1.5 }],
    ['ephesis', 'Ephesis (Cursiva Suave)', 'Ephesis,"Dancing Script",cursive', { weight: 400, script: true, sizeBoost: 1.38 }],
    ['italianno', 'Italianno (Cursiva Italiana)', 'Italianno,"Dancing Script",cursive', { weight: 400, script: true, sizeBoost: 1.5 }],
    ['playball', 'Playball (Cursiva Deportiva)', 'Playball,"Dancing Script",cursive', { weight: 400, script: true, sizeBoost: 1.12 }],
    ['yellowtail', 'Yellowtail (Retro Firma)', 'Yellowtail,"Dancing Script",cursive', { weight: 400, script: true, sizeBoost: 1.12 }],
    ['kaushan-script', 'Kaushan Script (Pincel Bold)', '"Kaushan Script",Caveat,cursive', { weight: 400, script: true, sizeBoost: 1.08 }],
    /* --- Display de moda (titulares grandes) --- */
    ['dm-serif', 'DM Serif Display (Serif de Moda)', '"DM Serif Display","Playfair Display",Georgia,serif', { weight: 400 }],
    ['gloock', 'Gloock (Serif Contraste Alto)', 'Gloock,"Playfair Display",Georgia,serif', { weight: 400 }],
    ['italiana', 'Italiana (Fina Couture)', 'Italiana,"Cormorant Garamond",serif', { weight: 400, sizeBoost: 1.06 }],
    ['abril-fatface', 'Abril Fatface (Póster Editorial)', '"Abril Fatface","Bodoni Moda",serif', { weight: 400 }],
    ['young-serif', 'Young Serif (Serif Amable)', '"Young Serif",Fraunces,Georgia,serif', { weight: 400 }],
    ['marcellus', 'Marcellus (Romana Elegante)', 'Marcellus,"Cormorant Garamond",serif', { weight: 400 }],
    ['bricolage', 'Bricolage Grotesque (Grotesca Tendencia)', '"Bricolage Grotesque",Outfit,sans-serif'],
    ['inter-tight', 'Inter Tight (Sans Compacta Pro)', '"Inter Tight","Plus Jakarta Sans",sans-serif'],
    ['manrope', 'Manrope (Sans Minimal)', 'Manrope,"Plus Jakarta Sans",sans-serif']
  ].map(([id, label, stack, extra = {}]) => ({ id, label, stack, ...extra }));

  /* Fuentes del editor servidas localmente (editor-plantillas.js → assets/editor/fuentes). Las que ya estaban
   * (Great Vibes, Allura, Dancing Script, Yellowtail, Kaushan Script, Caveat) no se repiten. */
  const EP = window.EditorPlantillas;
  if (EP?.FONTS) {
    const have = new Set(fonts.map(f => f.id));
    EP.FONTS.forEach(f => {
      if (have.has(f.id)) return;
      fonts.push({
        id: f.id, label: `${f.label} (${f.script ? 'Cursiva' : 'Impacto'} · editor)`, stack: EP.fontStack(f.id),
        weight: f.svgWeight >= 700 ? f.svgWeight : 400, ...(f.script ? { script: true, sizeBoost: 1.15 } : {})
      });
    });
  }

  const LEGACY_FONT_ALIASES = {
    'satisfy': 'dancing-script',
    'mr-de-haviland': 'dancing-script',
    'tangerine': 'dancing-script',
    'la-belle-aurore': 'caveat',
    'pacifico': 'caveat',
    'lobster': 'caveat',
    'permanent-marker': 'anton',
    'poiret-one': 'instrument-serif',
    'prata': 'playfair',
    'aboreto': 'cinzel',
    'yeseva-one': 'playfair',
    'tenor-sans': 'plus-jakarta',
    'raleway': 'outfit',
    'montserrat-alt': 'montserrat',
    'righteous': 'unbounded',
    'open-sans': 'plus-jakarta',
    'comfortaa': 'outfit',
    'p052': 'playfair',
    'c059': 'bodoni',
    'urw-gothic': 'outfit',
    'impact': 'anton'
  };

  const bodyFonts = [
    { id: 'auto', label: 'Automática (pareja elegante)' },
    ...fonts
  ];

  const textModes = [
    { id: 'word', label: 'Palabra por palabra' },
    { id: 'letter-by-letter', label: 'Letra por letra cinematográfica' },
    { id: 'script-overlap', label: 'Pareja Script + Serif solapada' },
    { id: 'karaoke-pill', label: 'Karaoke con cápsula' },
    { id: 'karaoke-color', label: 'Karaoke iluminado' },
    { id: 'two-act', label: 'Dos actos (Gancho → Revelación)' },
    { id: 'line-by-line', label: 'Línea por línea elegante' },
    { id: 'boxed-lines', label: 'Bandas / Stickers editoriales' },
    { id: 'typewriter', label: 'Máquina de escribir' },
    { id: 'block', label: 'Bloque unificado' }
  ];

  const textEffects = [
    { id: 'clean', label: 'Sombra suave de estudio' },
    { id: 'soft-halo', label: 'Brillo etéreo suave (Beauty)' },
    { id: 'gold-foil', label: 'Degradado Oro Champagne' },
    { id: 'rose-gold', label: 'Degradado Oro Rosa' },
    { id: 'hard-shadow', label: 'Relieve 3D nítido' },
    { id: 'retro-offset', label: 'Sombra desplazada en acento' },
    { id: 'outline', label: 'Contorno contrastado' },
    { id: 'double-stroke', label: 'Doble contorno editorial' },
    { id: 'neon-glow', label: 'Halo luminoso neón' },
    { id: 'pill-bg', label: 'Cinta translúcida por renglón' },
    { id: 'glass-pill', label: 'Cápsula cristal fina' },
    { id: 'gradient-fill', label: 'Degradado metálico en gancho' }
  ];

  const videoFramings = [
    { id: 'full', label: 'Pantalla completa 9:16' },
    { id: 'ken-burns', label: 'Zoom suave de cámara (Ken Burns)' },
    { id: 'framed-blur', label: 'Ventana de galería sobre blur' },
    { id: 'split-top', label: 'Mitad superior video + ficha editorial' },
    { id: 'cinema-wide', label: 'Anamórfico cine con barras' },
    { id: 'tilt-card', label: 'Marco inclinado de estudio' },
    { id: 'collage-3', label: 'Collage 3 paneles (Moda)' },
    { id: 'arch', label: 'Ventana arco bohemio' },
    { id: 'circle-focus', label: 'Medallón circular centrado' },
    { id: 'phone-mock', label: 'Marco de smartphone flotante' }
  ];

  const cameraMotions = [
    { id: 'auto', label: 'Automático (según plantilla)' },
    { id: 'static', label: 'Cámara fija limpia' },
    { id: 'still', label: 'Totalmente quieta (fotos también)' },
    { id: 'zoom-in-slow', label: 'Zoom In cinematográfico' },
    { id: 'zoom-out-slow', label: 'Zoom Out revelador' },
    { id: 'pan-left', label: 'Paneo horizontal (Izq → Der)' },
    { id: 'pan-right', label: 'Paneo horizontal (Der → Izq)' },
    { id: 'pan-up', label: 'Tilt vertical ascendente' },
    { id: 'float-handheld', label: 'Cámara en mano orgánica' },
    { id: 'pulse-zoom', label: 'Zoom rítmico al pulso' },
    { id: 'dutch-drift', label: 'Deriva inclinada editorial' },
    { id: 'whip-enter', label: 'Impulso rápido de entrada' },
    { id: 'punch-in', label: '👊 Golpe de zoom (gancho)' },
    { id: 'temblor', label: '💥 Temblor de impacto' },
    { id: 'ken-burns-diag', label: '🎞️ Ken Burns diagonal' },
    { id: 'zoom-borroso', label: '🌀 Zoom con desenfoque' },
    { id: 'barrido', label: '💨 Barrido con desenfoque' }
  ];

  const sceneTransitions = [
    { id: 'none', label: 'Corte directo limpio' },
    { id: 'fade-black', label: 'Fundido cinematográfico (Negro)' },
    { id: 'flash-white', label: 'Destello flash de cámara' },
    { id: 'zoom-burst', label: 'Impulso Zoom de entrada' },
    { id: 'curtain-open', label: 'Apertura de cortina central' },
    { id: 'iris-circle', label: 'Apertura circular (Iris)' },
    { id: 'slide-up-reveal', label: 'Telón vertical ascendente' },
    { id: 'wipe-diagonal', label: 'Barrido diagonal moderno' },
    { id: 'blur-focus', label: 'Desenfoque a foco de lente' },
    { id: 'film-burn', label: 'Quemado de película 35mm' }
  ];

  const clipTransitions = [
    { id: 'none', label: 'Corte directo' },
    { id: 'crossfade', label: 'Fundido suave (Crossfade)' },
    { id: 'zoom-in', label: 'Zoom impulso (CapCut)' },
    { id: 'zoom-out', label: 'Zoom alejar' },
    { id: 'whip-pan', label: 'Barrido rápido (Whip Pan)' },
    { id: 'slide-left', label: 'Deslizamiento izquierda' },
    { id: 'slide-up', label: 'Deslizamiento arriba' },
    { id: 'flash-white', label: 'Destello flash blanco' },
    { id: 'fade-black', label: 'Corte a negro' },
    { id: 'wipe-diagonal', label: 'Barrido diagonal' },
    { id: 'circle-reveal', label: 'Apertura circular' },
    { id: 'film-burn', label: 'Quemado de película (Film Burn)' },
    { id: 'scroll-down', label: '↓ Scroll de feed (siguiente desde abajo)' },
    { id: 'scroll-up', label: '↑ Scroll de feed (siguiente desde arriba)' },
    { id: 'stack-up', label: '⬆ Tarjeta apilada desde abajo' },
    { id: 'stack-down', label: '⬇ Tarjeta apilada desde arriba' },
    { id: 'whip-up', label: '⇡ Barrido vertical rápido hacia arriba' },
    { id: 'whip-down', label: '⇣ Barrido vertical rápido hacia abajo' },
    { id: 'slide-down', label: 'Deslizamiento abajo' },
    { id: 'spin-zoom', label: '🌀 Giro con zoom' },
    { id: 'light-leak', label: '🌅 Destello de luz cálida (Light Leak)' },
    { id: 'tx-destello', label: '💥 Destello real (video, pack 05)' },
    { id: 'tx-quemado', label: '🎞️ Quemado de película (video, pack 05)' },
    // Ya dibujadas por reel-renderer.js (antes quedaban ocultas como alias)
    { id: 'slide-right', label: 'Deslizamiento derecha' },
    { id: 'glitch-cut', label: '📺 Corte glitch' },
    { id: 'laser-slice', label: '🔦 Corte láser' },
    { id: 'tetris-blocks', label: '🧱 Bloques que caen' },
    { id: 'glass-shatter', label: '🪟 Vidrio que se rompe' },
    { id: 'prism-split', label: '🔺 Prisma dividido' },
    { id: 'cube-spin', label: '🧊 Cubo giratorio 3D' },
    { id: 'portal-iris', label: '🌀 Portal (iris)' },
    { id: 'blinds-3d', label: '🪟 Persianas 3D' },
    { id: 'whirl-zoom', label: '🌪️ Remolino con zoom' },
    { id: 'curtain-split', label: '🎭 Telón que se abre' },
    { id: 'rgb-wave', label: '🌈 Onda RGB' },
    { id: 'diamond-wipe', label: '💎 Apertura en diamante' },
    // Nuevas
    { id: 'shake-cut', label: '🫨 Corte con temblor' },
    { id: 'zoom-blur', label: '💨 Zoom con desenfoque' },
    { id: 'pixelate', label: '👾 Pixelado' },
    { id: 'door-open', label: '🚪 Puertas que se abren' },
    { id: 'stripes', label: '〰️ Franjas alternadas' }
  ];

  const LEGACY_CLIP_TX_ALIASES = {
    'slide-right': 'slide-left',
    'glitch-cut': 'flash-white',
    'laser-slice': 'wipe-diagonal',
    'tetris-blocks': 'zoom-in',
    'glass-shatter': 'flash-white',
    'prism-split': 'whip-pan',
    'cube-spin': 'whip-pan',
    'portal-iris': 'circle-reveal',
    'blinds-3d': 'wipe-diagonal',
    'whirl-zoom': 'zoom-in',
    'curtain-split': 'crossfade',
    'rgb-wave': 'flash-white',
    'diamond-wipe': 'circle-reveal'
  };

  const transitionSounds = [
    { id: 'auto', label: 'Automático (según transición)' },
    { id: 'none', label: 'Sin sonido' },
    { id: 'whoosh', label: 'Whoosh cinematográfico' },
    { id: 'swoosh', label: 'Swoosh rápido (Whip)' },
    { id: 'pop', label: 'Pop suave moderno' },
    { id: 'bubble-pop', label: 'Burbuja Pop (Texto/Cartel)' },
    { id: 'ui-click', label: 'Click UI nítido (Sticker)' },
    { id: 'cinematic-boom', label: 'Boom cinematográfico' },
    { id: 'riser', label: 'Impacto / Riser ascendente' },
    { id: 'shutter', label: 'Flash / Disparo cámara' },
    { id: 'chime', label: 'Destello editorial' },
    { id: 'sparkle-rise', label: 'Sparkle Rise moderno' },
    { id: 'typewriter-tick', label: 'Tecla mecánica / Typewriter' },
    { id: 'stamp-thud', label: 'Golpe Sello / Póster' },
    { id: 'whoosh-impact', label: 'Whoosh con impacto' },
    { id: 'zoom-punch', label: 'Punch de zoom' },
    { id: 'glitch-stutter', label: 'Glitch entrecortado' },
    { id: 'magic-wand', label: 'Varita mágica' },
    { id: 'shake-rumble', label: 'Temblor con golpe' },
    { id: 'pixel-bits', label: 'Bits de píxel (8 bits)' },
    ...((window.RBSounds && window.RBSounds.catalog) || []).map(x => ({ id: x.id, label: x.label, group: x.group }))
  ];

  const LEGACY_SFX_ALIASES = {
    'whip-crack': 'swoosh',
    'bass-drop': 'cinematic-boom',
    'card-flip': 'whoosh',
    'sparkle': 'sparkle-rise',
    'bell-soft': 'chime',
    'marimba-hit': 'pop',
    'glitch': 'ui-click',
    'laser-sweep': 'swoosh',
    'tape-rewind': 'whoosh',
    'vinyl-cut': 'stamp-thud',
    'notification': 'bubble-pop',
    'camera-swipe': 'shutter',
    'digital-pulse': 'ui-click',
    'soft-impact': 'cinematic-boom',
    'glamour-shine': 'sparkle-rise',
    'vinyl-stop': 'whoosh',
    'cash-register': 'chime',
    'heartbeat': 'cinematic-boom',
    'crowd-cheer': 'chime'
  };

  const bgEffects = [
    { id: 'none', label: 'Limpio minimal' },
    { id: 'particles', label: 'Polvo de luz / Bokeh' },
    { id: 'grain', label: 'Textura fílmica 35mm' },
    { id: 'vignette', label: 'Viñeta profunda de estudio' },
    { id: 'scanlines', label: 'Trama analógica fina' },
    { id: 'light-leak', label: 'Reflejo cálido de lente' },
    { id: 'pulse-beat', label: 'Respiración lumínica' },
    { id: 'bokeh-warm', label: 'Bokeh dorado cinematográfico' },
    { id: 'confetti-pop', label: 'Chispas multicolor verano' },
    { id: 'prism-flare', label: 'Destello prismático arcoíris' },
    { id: 'dust-scratches', label: 'Polvo y rayas vintage 16mm' },
    { id: 'aura-glow', label: 'Aura degradada en bordes' },
    { id: 'grid-pulse', label: 'Retícula geométrica pulsante' },
    { id: 'tex-luz', label: '🌅 Luz cálida real (video)' },
    { id: 'tex-destello', label: '✨ Destellos reales (video)' },
    { id: 'tex-polvo', label: '🌫️ Polvo en el aire (video)' },
    { id: 'tex-lente', label: '🔆 Reflejo de lente (video)' }
  ];

  const colorGrades = [
    { id: 'natural', label: 'Natural balanceado' },
    { id: 'vivid', label: 'Editorial vibrante' },
    { id: 'warm-cine', label: 'Oro cálido de cine' },
    { id: 'cool-tech', label: 'Cobalto frío' },
    { id: 'noir', label: 'Blanco y negro de autor' },
    { id: 'retro-sepia', label: 'Analógico cálido' },
    { id: 'duotone', label: 'Bañado duotono' },
    { id: 'f-mejorada', label: 'Foto mejorada (luz y color)' },
    { id: 'f-calido', label: 'Filtro Cálido' },
    { id: 'f-frio', label: 'Filtro Frío' },
    { id: 'f-vivido', label: 'Filtro Vívido' },
    { id: 'f-suave', label: 'Filtro Suave' },
    { id: 'f-cine', label: 'Filtro Cine' },
    { id: 'f-vintage', label: 'Filtro Vintage' },
    { id: 'f-luminoso', label: 'Filtro Luminoso' },
    { id: 'f-bn', label: 'Filtro Blanco y negro' },
    { id: 'none', label: 'Sin filtro (original)' }
  ];

  const palettes = [
    { id: 'auto', label: 'Paleta curada de la plantilla' },
    { id: 'champagne-noir', label: 'Champagne & Obsidiana', fg: '#fbf8f3', secondary: '#dcd2c0', accent: '#d8b26e', tint: ['#121110', '#1d1814'] },
    { id: 'ivory-espresso', label: 'Marfil & Espresso Lujo', fg: '#1d1916', secondary: '#574d44', accent: '#9e5a3c', tint: ['#f5efe6', '#e8dfd1'], lightCard: true },
    { id: 'espresso-slate', label: 'Moda Marrón & Azul Pizarra', fg: '#f8f3ec', secondary: '#d8cfc4', accent: '#c99763', tint: ['#3d2a20', '#1e354d'] },
    { id: 'summer-fiesta', label: 'Verano Multicolor Coral & Sol', fg: '#ffffff', secondary: '#fff5d9', accent: '#ffcf48', tint: ['#ff5a6e', '#1fb6d5'] },
    { id: 'minimal-milk', label: 'Aesthetic Blanco & Grafito', fg: '#181a1f', secondary: '#5d6470', accent: '#181a1f', tint: ['#f8f7f3', '#e9e6de'], lightCard: true },
    { id: 'sage-terracotta', label: 'Salvia & Terracota Bohemio', fg: '#23201d', secondary: '#5e564d', accent: '#c76846', tint: ['#efe8dc', '#d8dfd3'], lightCard: true },
    { id: 'coral-dark', label: 'Bermellón & Carbón', fg: '#ffffff', secondary: '#e4e8ee', accent: '#ff5a47', tint: ['#11141c', '#21151d'] },
    { id: 'cyber-cyan', label: 'Cian Ártico & Violeta', fg: '#f6ffff', secondary: '#e2b8ff', accent: '#35f0ec', tint: ['#071e30', '#2b1240'] },
    { id: 'emerald-gold', label: 'Esmeralda Imperial & Oro', fg: '#f6fbf7', secondary: '#cfe3d5', accent: '#e2bd6b', tint: ['#0b261d', '#091412'] },
    { id: 'lime-studio', label: 'Lima Ácida & Grafito', fg: '#ffffff', secondary: '#d8f2be', accent: '#b4f069', tint: ['#131b15', '#0c0f12'] },
    { id: 'violet-pop', label: 'Ultravioleta & Ámbar', fg: '#ffffff', secondary: '#ffefad', accent: '#ffd447', tint: ['#391b7a', '#9c1f56'] },
    { id: 'ocean-mint', label: 'Aguamarina & Noche', fg: '#f1fbff', secondary: '#c5ecf7', accent: '#56e3dc', tint: ['#083e57', '#101538'] },
    { id: 'sunset-amber', label: 'Terracota & Cobre', fg: '#fff7ea', secondary: '#f7d5b5', accent: '#f58a4b', tint: ['#6e2b19', '#1c1118'] },
    { id: 'rose-cream', label: 'Seda Rosa & Tinta', fg: '#221b29', secondary: '#5c4f69', accent: '#c94c7c', tint: ['#f7dce4', '#e5dcf7'], lightCard: true },
    { id: 'arctic-ice', label: 'Plata & Azul Noche', fg: '#f7fbff', secondary: '#c8dcf5', accent: '#7ab8ff', tint: ['#132740', '#0a101d'] }
  ];

  /* Pack «Pausa» (20): plantillas de diseño propio que funcionan como pausa entre clips.
   * Cada una tiene arquitectura real (reel-layouts-extra.js o un layout clásico) y un texto de muestra. */
  const PACK_BASE = { textEffect: 'clean', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', clipTransition: 'crossfade', bgEffect: 'none', shade: 0, colorGrade: 'none', progressBar: false, autoContrast: false, position: 'center' };
  const pk = (tpl, defaults) => ({ dynamicLayout: false, mode: 'pack', pack: 'pausa', scale: 1, ...tpl, defaults: { ...PACK_BASE, ...defaults } });
  const PAUSE_PACK = [
    /* Editorial */
    pk({ id: 'vogue-editorial', label: 'Vogue Editorial Noche', layout: 'vogue', category: 'Editorial & Lujo', align: 'center', italicHook: true, tag: 'LUJO',
      fg: '#EAF1FF', secondary: '#c9d6ec', accent: '#FFE8B3', tint: ['#213145', '#16223a'], scale: 1.08, sample: { hook: '“Menos ruido, más criterio.”', reveal: 'La elegancia también se edita.' } },
    { font: 'playfair', bodyFont: 'plus-jakarta', textMode: 'block', transition: 'cinema-fade', cameraMotion: 'zoom-in-slow', sceneTransition: 'none' }),
    pk({ id: 'noir-de-autor', label: 'Noir de Autor', layout: 'noir-pill', category: 'Editorial & Lujo', align: 'center', italicHook: true, tag: 'AUTOR', signature: '@tumarca', pillFill: '#F8F9FF', pillInk: '#0B1C30',
      fg: '#F8F9FF', secondary: '#c7cfdc', accent: '#F8F9FF', tint: ['#0B1C30', '#06101d'], scale: 1.08, sample: { hook: '“El detalle que cambia todo.”', reveal: 'Lo que nadie mira es lo que te diferencia.' } },
    { font: 'playfair', bodyFont: 'plus-jakarta', textMode: 'line-by-line', transition: 'focus-zoom', cameraMotion: 'zoom-in-slow', sceneTransition: 'none', bgEffect: 'grain' }),
    pk({ id: 'revista-marfil', label: 'Revista Marfil', layout: 'issue-rule', category: 'Editorial & Lujo', align: 'left', italicHook: true, lightSurface: true, tag: 'EDICIÓN 03', panelFill: '#FFE8B3',
      fg: '#523800', secondary: '#6b5216', accent: '#7C5800', tint: ['#FFE8B3', '#f6dc9e'], scale: 1.04, sample: { hook: '3 secretos de marca que nadie cuenta.', reveal: 'El primero: tu feed habla antes que vos.' } },
    { font: 'playfair', bodyFont: 'plus-jakarta', textMode: 'line-by-line', transition: 'slide-left' }),
    pk({ id: 'seda-minimal', label: 'Seda Minimal', layout: 'swipe-cta', category: 'Editorial & Lujo', align: 'left', lightSurface: true, tag: 'MARCA', ctaLabel: 'Deslizá →', panelFill: '#F1F5FF',
      fg: '#0B1C30', secondary: '#3d4b60', accent: '#7C5800', tint: ['#F1F5FF', '#e4ebfb'], scale: 1.04, sample: { hook: 'Tu estética vende antes de hablar.', reveal: 'Cuidá el primer vistazo.' } },
    { font: 'playfair', bodyFont: 'plus-jakarta', textMode: 'block', transition: 'fade-up' }),
    /* Viral */
    pk({ id: 'karaoke-capsula', revealBoost: 1.6, label: 'Karaoke Cápsula', layout: 'capsule-stack', category: 'Viral & Limpio', align: 'center', upper: true, hookInk: '#FFFFFF', revealInk: '#0B1C30', capsuleAlt: '#FFFFFF',
      fg: '#FFFFFF', secondary: '#0B1C30', accent: '#DC1786', tint: ['#213145', '#121d2e'], scale: 1.04, sample: { hook: 'Este error', reveal: 'te frena' } },
    { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'line-by-line', transition: 'pop', cameraMotion: 'pulse-zoom' }),
    pk({ id: 'gancho-impacto', label: 'Gancho Impacto', layout: 'impact-poster', category: 'Viral & Limpio', align: 'center', upper: true, tag: 'ATENCIÓN', ctaLabel: 'Mirá cómo ↓', accentInk: '#B3006A',
      fg: '#FFFFFF', secondary: '#ffe3f1', accent: '#FFFFFF', tint: ['#DC1786', '#B3006A'], scale: 1.12, sample: { hook: 'Dejá de perder ventas en DM', reveal: 'Tres respuestas que cierran solas.' } },
    { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', transition: 'zoom-in', cameraMotion: 'pulse-zoom', sceneTransition: 'zoom-burst' }),
    pk({ id: 'mito-vs-realidad', revealBoost: 1.6, label: 'Mito vs Realidad', layout: 'split-myth', category: 'Viral & Limpio', align: 'center', lightSurface: true, hookInk: '#891933', revealInk: '#004D33',
      panelTop: '#FFDADC', panelBottom: '#D1FAE5', labelTop: 'MITO', labelBottom: 'REALIDAD', labelTopInk: '#891933', labelBottomBg: '#004D33',
      fg: '#891933', secondary: '#004D33', accent: '#891933', tint: ['#FFDADC', '#D1FAE5'], scale: 1.0, sample: { hook: 'Necesitás miles de seguidores', reveal: 'Necesitás una oferta clara' } },
    { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', transition: 'pop' }),
    pk({ id: 'pregunta-directa', label: 'Pregunta Directa', layout: 'question-mark', category: 'Viral & Limpio', align: 'center', lightSurface: true, ctaLabel: 'Te explico →', panelFill: '#E5EEFF',
      fg: '#0B1C30', secondary: '#3d4b60', accent: '#DC1786', tint: ['#E5EEFF', '#d6e3ff'], scale: 1.0, sample: { hook: '¿Por qué tu Reel tiene vistas pero no ventas?', reveal: 'Te falta un paso entre el like y el DM.' } },
    { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'line-by-line', transition: 'pop' }),
    /* CTA */
    pk({ id: 'bento-seda-clara', label: 'Bento Seda Clara', layout: 'bento-duo', category: 'Tarjetas & Conversión', align: 'center', lightSurface: true, tag: 'GUÍA GRATIS', keyword: 'QUIERO', cardFill: '#FFFFFF',
      fg: '#0B1C30', secondary: '#3d4b60', accent: '#B3006A', tint: ['#FFECF0', '#ffdfe7'], scale: 0.96, sample: { hook: 'Guía gratuita', reveal: 'Comentá QUIERO y te la paso por DM.' } },
    { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', transition: 'ascend-mask' }),
    pk({ id: 'tarjeta-story-cta', label: 'Tarjeta Story CTA', layout: 'offer-card', category: 'Tarjetas & Conversión', align: 'center', lightSurface: true, hookInk: '#0B1C30', revealInk: '#3d4b60', cardFill: '#FFFFFF', tag: 'OFERTA', ctaLabel: 'Link en bio ↗',
      fg: '#0B1C30', secondary: '#3d4b60', accent: '#DC1786', tint: ['#DC1786', '#7C5800'], scale: 0.98, sample: { hook: 'Agenda abierta', reveal: 'Quedan 5 lugares para enero.' } },
    { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', transition: 'kinetic-pop' }),
    pk({ id: 'checklist-3-pasos', label: 'Checklist 3 Pasos', layout: 'checklist', category: 'Tarjetas & Conversión', align: 'left', lightSurface: true, tag: 'CHECKLIST', checkFill: '#D1FAE5', checkInk: '#004D33', cardFill: '#FFFFFF',
      fg: '#0B1C30', secondary: '#3d4b60', accent: '#004D33', tint: ['#FFFFFF', '#F1F5FF'], scale: 1.0, sample: { hook: 'Antes de publicar', reveal: '1. Gancho claro / 2. Prueba social / 3. CTA directo' } },
    { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', transition: 'fade-up' }),
    pk({ id: 'antes-y-despues', revealBoost: 1.6, label: 'Antes y Después', layout: 'before-after', category: 'Tarjetas & Conversión', align: 'center', lightSurface: true, hookInk: '#26364d', revealInk: '#004D33',
      panelTop: '#E5EEFF', panelBottom: '#D1FAE5', labelTop: 'ANTES', labelBottom: 'DESPUÉS', labelTopInk: '#46546a', labelBottomBg: '#004D33',
      fg: '#0B1C30', secondary: '#004D33', accent: '#004D33', tint: ['#F1F5FF', '#e6edfc'], scale: 1.0, sample: { hook: 'Feed sin orden', reveal: 'Sistema + ventas' } },
    { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', transition: 'ascend-mask' }),
    /* Cine */
    pk({ id: 'cine-letterbox', label: 'Cine Letterbox', layout: 'cinema', category: 'Cine & Tech', align: 'center', italicHook: true, tag: 'ESCENA 01', barColor: '#213145',
      fg: '#F8F9FF', secondary: '#FFE8B3', accent: '#FFE8B3', tint: ['#0B1C30', '#162a44'], scale: 1.0, sample: { hook: 'Detrás de cada marca hay una historia.', reveal: 'Esta es la nuestra.' } },
    { font: 'playfair', bodyFont: 'plus-jakarta', textMode: 'line-by-line', transition: 'cinema-fade', cameraMotion: 'pan-right', sceneTransition: 'none', bgEffect: 'grain' }),
    pk({ id: 'cristal-flotante', label: 'Cristal Flotante Claro', layout: 'glass-card', category: 'Cine & Tech', align: 'center', lightSurface: true, tag: 'APPLE GLASS', blobA: '#DCE7FF', blobB: '#FFECF0', cardFill: 'rgba(255,255,255,0.62)',
      fg: '#0B1C30', secondary: '#3d4b60', accent: '#B3006A', tint: ['#DCE7FF', '#FFECF0'], scale: 1.0, sample: { hook: 'Estética limpia que retiene', reveal: 'Menos capas, más claridad.' } },
    { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', transition: 'blur-in', cameraMotion: 'float-handheld' }),
    pk({ id: 'hud-metrica', label: 'HUD Métrica', layout: 'kpi-hud', category: 'Cine & Tech', align: 'center', italicHook: true, tag: 'RESULTADO', accentInk: '#004D33',
      fg: '#EAF1FF', secondary: '#b8c6dc', accent: '#D1FAE5', tint: ['#213145', '#101b2c'], scale: 1.0, sample: { hook: '+340%', reveal: 'Alcance orgánico en 30 días' } },
    { font: 'playfair', bodyFont: 'plus-jakarta', textMode: 'block', transition: 'fade-up' }),
    pk({ id: 'terminal-ia', label: 'Terminal IA', layout: 'terminal', category: 'Cine & Tech', align: 'left', tag: 'IA · SYSTEM 01', ctaLabel: 'Run →', accentInk: '#0B1C30', cardFill: '#10243d',
      fg: '#F8F9FF', secondary: '#D1FAE5', accent: '#D1FAE5', tint: ['#0B1C30', '#071322'], scale: 0.96, sample: { hook: 'Automatizá tu contenido sin perder tu voz.', reveal: '> guion · voz · edición en 1 clic' } },
    { font: 'plus-jakarta', bodyFont: 'jetbrains-mono', textMode: 'typewriter', transition: 'typewriter' }),
    /* Educativo */
    pk({ id: 'tip-numerado', label: 'Tip Numerado', layout: 'big-number', category: 'Educativo', align: 'left', italicHook: true, lightSurface: true, panelFill: '#FFFFFF',
      fg: '#0B1C30', secondary: '#3d4b60', accent: '#7C5800', tint: ['#FFFFFF', '#f6f3ec'], scale: 1.0, sample: { hook: 'Mostrá el beneficio en los primeros 2 segundos.', reveal: 'Si no, el pulgar sigue de largo.' } },
    { font: 'playfair', bodyFont: 'plus-jakarta', textMode: 'block', transition: 'slide-left' }),
    pk({ id: 'salvia-serena', label: 'Salvia Serena', layout: 'organic-blob', category: 'Educativo', align: 'center', italicHook: true, lightSurface: true, tag: 'RUTINA', ctaLabel: '🔖  Guardalo', panelFill: '#D1FAE5', blobA: '#FFFFFF',
      fg: '#004D33', secondary: '#1f5f45', accent: '#006947', tint: ['#D1FAE5', '#bff2d9'], scale: 1.04, sample: { hook: 'Cuidá la luz natural antes de grabar.', reveal: 'Ventana de frente, nunca de espaldas.' } },
    { font: 'playfair', bodyFont: 'plus-jakarta', textMode: 'line-by-line', transition: 'cinema-fade', cameraMotion: 'zoom-in-slow' }),
    pk({ id: 'error-comun', label: 'Error Común', layout: 'alert-banner', category: 'Educativo', align: 'center', lightSurface: true, tag: 'NO HAGAS ESTO', alertFill: '#FFDADC', alertInk: '#891933', cardFill: '#FFFFFF',
      fg: '#0B1C30', secondary: '#3d4b60', accent: '#891933', tint: ['#F1F5FF', '#e6ecfa'], scale: 1.0, sample: { hook: 'Subir videos sin subtítulos ni gancho.', reveal: 'El 80% mira sin sonido.' } },
    { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', transition: 'pop' }),
    pk({ id: 'mini-carrusel', label: 'Mini Carrusel', layout: 'carousel-progress', category: 'Educativo', align: 'center', lightSurface: true, steps: 4, panelFill: '#FFFFFF',
      fg: '#0B1C30', secondary: '#3d4b60', accent: '#B3006A', tint: ['#FFFFFF', '#f7f3f6'], scale: 1.0, sample: { hook: '4 ideas para vender hoy mismo.', reveal: 'Deslizá y guardalo para después.' } },
    { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'line-by-line', transition: 'slide-left' })
  ];

  /* 25 plantillas curadas con identidad propia en 5 categorías prácticas:
   * - Viral & Limpio (5)
   * - Editorial & Lujo (5)
   * - Tarjetas & Conversión (5)
   * - Creativo & Canva (5)
   * - Cine & Tech (5)
   */
  const templates = [
    /* === 1. VIRAL & LIMPIO (5) === */
    {
      id: 'simple-limpio', dynamicLayout: true, label: 'Simple · Base Cero', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Viral & Limpio', isZeroBase: true,
      fg: '#ffffff', secondary: '#eef1f6', accent: '#ffffff', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 1.0,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'none', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', clipTransition: 'none', textSfx: 'none', clipSfx: 'none', bgEffect: 'none', shade: 0, colorGrade: 'none', progressBar: false, autoContrast: false, position: 'center' }
    },
    {
      id: 'kinetic-clean', dynamicLayout: true, label: 'Subtítulo Limpio Pro', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Viral & Limpio',
      fg: '#ffffff', secondary: '#e4e8f0', accent: '#ffe066', align: 'center',
      tint: ['#12151c', '#0b0d12'], scale: 1.02,
      defaults: { font: 'outfit', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'soft-halo', transition: 'fade-up', framing: 'full', cameraMotion: 'zoom-in-slow', sceneTransition: 'none', bgEffect: 'none', shade: 0.24, colorGrade: 'natural', position: 'bottom' }
    },
    {
      id: 'tiktok', label: 'Creator Karaoke Viral', layout: 'viral', mode: 'subtitle', category: 'Viral & Limpio',
      fg: '#ffffff', secondary: '#f4f6f8', accent: '#ffe44d', align: 'center',
      tint: ['#111319', '#1d1b29'], scale: 1.0,
      defaults: { font: 'montserrat', bodyFont: 'plus-jakarta', textMode: 'karaoke-pill', textEffect: 'hard-shadow', transition: 'pop', framing: 'full', cameraMotion: 'pulse-zoom', sceneTransition: 'zoom-burst', bgEffect: 'vignette', colorGrade: 'vivid', position: 'bottom' }
    },

    /* === 2. EDITORIAL & LUJO (5) === */
    {
      id: 'editorial', dynamicLayout: true, label: 'Vogue Dorado', layout: 'vogue', mode: 'editorial', category: 'Editorial & Lujo',
      fg: '#fbf7f0', secondary: '#dfd2bc', accent: '#d8b26e', align: 'left',
      tint: ['#1c1613', '#0d1016'], scale: 1.05, italicHook: true,
      defaults: { font: 'playfair', bodyFont: 'plus-jakarta', textMode: 'two-act', textEffect: 'clean', transition: 'fade-up', framing: 'ken-burns', cameraMotion: 'zoom-in-slow', sceneTransition: 'fade-black', bgEffect: 'vignette', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'minimal', dynamicLayout: true, label: 'Kinfolk Minimal', layout: 'swiss-index', mode: 'minimal', category: 'Editorial & Lujo',
      fg: '#faf9f6', secondary: '#cfd4dc', accent: '#e2ccb2', align: 'left', italicHook: true,
      tint: ['#181a1f', '#0a0b0e'], scale: 1.02,
      defaults: { font: 'instrument-serif', bodyFont: 'space-grotesk', textMode: 'two-act', textEffect: 'clean', transition: 'ascend-mask', framing: 'ken-burns', cameraMotion: 'zoom-out-slow', sceneTransition: 'fade-black', bgEffect: 'grain', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'cita', dynamicLayout: true, label: 'Cita Monumental', layout: 'monument-quote', mode: 'quote', category: 'Editorial & Lujo',
      fg: '#fffdf9', secondary: '#e6d7c3', accent: '#e5a970', align: 'center', italicHook: true,
      tint: ['#24191c', '#10131a'], scale: 1.04,
      defaults: { font: 'cormorant', bodyFont: 'sora', textMode: 'two-act', textEffect: 'clean', transition: 'fade-up', framing: 'ken-burns', cameraMotion: 'zoom-in-slow', sceneTransition: 'fade-black', bgEffect: 'light-leak', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'magazine', label: 'Portada Revista', layout: 'magazine-cover', mode: 'magazine', category: 'Editorial & Lujo',
      fg: '#ffffff', secondary: '#e5e7eb', accent: '#ef5b44', align: 'left', upper: true,
      tint: ['#3d1914', '#0f1b26'], scale: 1.06,
      defaults: { font: 'bodoni', bodyFont: 'outfit', textMode: 'line-by-line', textEffect: 'clean', transition: 'wipe-right', framing: 'full', cameraMotion: 'pan-up', sceneTransition: 'curtain-open', bgEffect: 'vignette', colorGrade: 'vivid', position: 'bottom' }
    },
    {
      id: 'beauty-script', label: 'Atelier Serif & Firma', layout: 'beauty-script', mode: 'beauty-script', category: 'Editorial & Lujo',
      fg: '#ffffff', secondary: '#f4c7d6', accent: '#f2b8cc', align: 'center',
      tint: ['#2a2224', '#161316'], scale: 1.06,
      defaults: { font: 'cormorant', bodyFont: 'dancing-script', textMode: 'script-overlap', textEffect: 'soft-halo', transition: 'cinema-fade', framing: 'full', cameraMotion: 'zoom-in-slow', sceneTransition: 'fade-black', bgEffect: 'vignette', colorGrade: 'warm-cine', position: 'top' }
    },

    /* === 3. TARJETAS & CONVERSIÓN (5) === */
    {
      id: 'cristal', dynamicLayout: true, label: 'Bento Glass Pro', layout: 'bento', mode: 'cristal', category: 'Tarjetas & Conversión',
      fg: '#f7fbff', secondary: '#cedef2', accent: '#7cc4ff', align: 'left',
      tint: ['#16293d', '#0f1629'], scale: 0.96,
      defaults: { font: 'plus-jakarta', bodyFont: 'sora', textMode: 'line-by-line', textEffect: 'clean', transition: 'ascend-mask', framing: 'framed-blur', cameraMotion: 'float-handheld', sceneTransition: 'blur-focus', bgEffect: 'particles', colorGrade: 'cool-tech', position: 'center' }
    },
    {
      id: 'tarjeta', dynamicLayout: true, label: 'Post Verificado', layout: 'social-verified', mode: 'card', category: 'Tarjetas & Conversión',
      fg: '#14171f', secondary: '#4b5563', accent: '#1d9bf0', align: 'left',
      tint: ['#181c28', '#29223a'], scale: 0.92,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'slide-left', framing: 'framed-blur', cameraMotion: 'static', sceneTransition: 'none', bgEffect: 'particles', colorGrade: 'natural', position: 'center' }
    },

    /* === 4. CREATIVO & CANVA (5) === */
    {
      id: 'arch-window', label: 'Arco Editorial', layout: 'arch-frame', mode: 'arch', category: 'Creativo & Canva',
      fg: '#25201c', secondary: '#695b4e', accent: '#c46c49', align: 'center', italicHook: true,
      tint: ['#f2eadf', '#dfd4c4'], scale: 0.93,
      defaults: { font: 'cormorant', bodyFont: 'outfit', textMode: 'line-by-line', textEffect: 'clean', transition: 'cinema-fade', framing: 'arch', cameraMotion: 'zoom-out-slow', sceneTransition: 'iris-circle', bgEffect: 'bokeh-warm', colorGrade: 'warm-cine', position: 'bottom' }
    },

    /* === 5. CINE & TECH (5) === */
    {
      id: 'cine', label: 'Cinema Anamórfico', layout: 'cinema', mode: 'cinema', category: 'Cine & Tech',
      fg: '#fcfaf5', secondary: '#f3dd99', accent: '#e5c17b', align: 'center',
      tint: ['#0d181f', '#24141b'], scale: 0.95,
      defaults: { font: 'cinzel', bodyFont: 'cormorant', textMode: 'line-by-line', textEffect: 'outline', transition: 'blur-in', framing: 'cinema-wide', cameraMotion: 'zoom-out-slow', sceneTransition: 'film-burn', bgEffect: 'grain', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'gradient-aurora', dynamicLayout: true, label: 'Aurora Mesh Studio', layout: 'aurora-mesh', mode: 'aurora', category: 'Cine & Tech',
      fg: '#ffffff', secondary: '#e4e8ff', accent: '#7df9ff', align: 'left',
      tint: ['#2d1b69', '#0f4c75'], scale: 1.0,
      defaults: { font: 'syne', bodyFont: 'plus-jakarta', textMode: 'two-act', textEffect: 'clean', transition: 'focus-zoom', framing: 'ken-burns', cameraMotion: 'dutch-drift', sceneTransition: 'blur-focus', bgEffect: 'prism-flare', colorGrade: 'vivid', position: 'center' }
    },

    /* === 6. MINIMAL DINÁMICO: cajas que abrazan el texto y viajan con él === */
    {
      id: 'glass-float', dynamicLayout: true, label: 'Cristal Nocturno', layout: 'float-glass', mode: 'minimal', category: 'Minimal Dinámico',
      fg: '#ffffff', secondary: '#e8ecf4', accent: '#a5b4fc', align: 'center',
      tint: ['#14161d', '#0b0c11'], scale: 1.22,
      defaults: { font: 'dm-serif', bodyFont: 'manrope', textMode: 'line-by-line', textEffect: 'clean', transition: 'blur-in', framing: 'full', cameraMotion: 'zoom-in-slow', sceneTransition: 'blur-focus', bgEffect: 'none', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'ivory-card', dynamicLayout: true, label: 'Tarjeta Marfil', layout: 'ink-card', mode: 'minimal', category: 'Minimal Dinámico',
      fg: '#1b1714', secondary: '#4a423b', accent: '#b07a4f', align: 'center', boxFill: '#f6f0e6', boxInk: '#1b1714', boxInkSoft: '#3f3730',
      tint: ['#201b17', '#0f0d0b'], scale: 1.18,
      defaults: { font: 'gloock', bodyFont: 'manrope', textMode: 'line-by-line', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'zoom-out-slow', sceneTransition: 'fade-black', bgEffect: 'none', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'blush-script', dynamicLayout: true, label: 'Rubor & Firma', layout: 'ink-card', mode: 'minimal', category: 'Minimal Dinámico',
      fg: '#3a1f2b', secondary: '#5e3a49', accent: '#d9738f', align: 'center', boxFill: '#f8e3e8', boxInk: '#3a1f2b', boxInkSoft: '#5e3a49', boxRadius: 26,
      tint: ['#2a1a21', '#140d11'], scale: 1.26,
      defaults: { font: 'great-vibes', bodyFont: 'manrope', textMode: 'block', textEffect: 'clean', transition: 'cinema-fade', framing: 'full', cameraMotion: 'zoom-in-slow', sceneTransition: 'fade-black', bgEffect: 'none', colorGrade: 'f-suave', position: 'center' }
    },
    {
      id: 'cobalt-card', dynamicLayout: true, label: 'Cobalto Nítido', layout: 'ink-card', mode: 'minimal', category: 'Minimal Dinámico',
      fg: '#ffffff', secondary: '#dbe4ff', accent: '#ffd166', align: 'left', boxFill: '#1f3bd6', boxInk: '#ffffff', boxInkSoft: '#e4eaff', boxRadius: 10,
      tint: ['#0d1430', '#070a18'], scale: 1.2,
      defaults: { font: 'bricolage', bodyFont: 'inter-tight', textMode: 'line-by-line', textEffect: 'clean', transition: 'kinetic-pop', framing: 'full', cameraMotion: 'zoom-in-slow', sceneTransition: 'none', bgEffect: 'none', colorGrade: 'vivid', position: 'center' }
    },
    {
      id: 'hairline-noir', dynamicLayout: true, label: 'Hairline Noir', layout: 'hairline', mode: 'minimal', category: 'Minimal Dinámico',
      fg: '#ffffff', secondary: '#e5e5e5', accent: '#ffffff', align: 'center',
      tint: ['#151515', '#070707'], scale: 1.22, italicHook: true,
      defaults: { font: 'bodoni', bodyFont: 'inter-tight', textMode: 'line-by-line', textEffect: 'clean', transition: 'blur-in', framing: 'full', cameraMotion: 'zoom-out-slow', sceneTransition: 'fade-black', bgEffect: 'grain', colorGrade: 'noir', position: 'center' }
    },
    {
      id: 'hairline-gold', dynamicLayout: true, label: 'Marco Champagne', layout: 'hairline', mode: 'minimal', category: 'Minimal Dinámico',
      fg: '#fbf6ec', secondary: '#eadfc8', accent: '#d8b26e', align: 'center',
      tint: ['#1d1913', '#0d0b08'], scale: 1.28,
      defaults: { font: 'pinyon-script', bodyFont: 'marcellus', textMode: 'block', textEffect: 'gold-foil', transition: 'cinema-fade', framing: 'full', cameraMotion: 'zoom-in-slow', sceneTransition: 'fade-black', bgEffect: 'none', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'emerald-bar', dynamicLayout: true, label: 'Barra Esmeralda', layout: 'accent-bar', mode: 'minimal', category: 'Minimal Dinámico',
      fg: '#f4fbf6', secondary: '#d3e8db', accent: '#34d399', align: 'left',
      tint: ['#0c1f18', '#06100c'], scale: 1.2,
      defaults: { font: 'young-serif', bodyFont: 'manrope', textMode: 'line-by-line', textEffect: 'clean', transition: 'slide-left', framing: 'full', cameraMotion: 'pan-right', sceneTransition: 'none', bgEffect: 'none', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'coral-bar', dynamicLayout: true, label: 'Coral Editorial', layout: 'accent-bar', mode: 'minimal', category: 'Minimal Dinámico',
      fg: '#ffffff', secondary: '#ffe4dc', accent: '#ff7a59', align: 'left',
      tint: ['#22120f', '#0f0807'], scale: 1.2,
      defaults: { font: 'abril-fatface', bodyFont: 'inter-tight', textMode: 'line-by-line', textEffect: 'clean', transition: 'ascend-mask', framing: 'full', cameraMotion: 'zoom-in-slow', sceneTransition: 'none', bgEffect: 'none', colorGrade: 'vivid', position: 'center' }
    },
    {
      id: 'soft-script', dynamicLayout: true, label: 'Luz Suave & Cursiva', layout: 'soft-spot', mode: 'minimal', category: 'Minimal Dinámico',
      fg: '#ffffff', secondary: '#f2ece6', accent: '#f5c6a5', align: 'center',
      tint: ['#1a1513', '#0b0908'], scale: 1.3,
      defaults: { font: 'allura', bodyFont: 'manrope', textMode: 'block', textEffect: 'soft-halo', transition: 'cinema-fade', framing: 'full', cameraMotion: 'zoom-in-slow', sceneTransition: 'blur-focus', bgEffect: 'none', colorGrade: 'f-suave', position: 'center' }
    },
    {
      id: 'lilac-glass', dynamicLayout: true, label: 'Lila Cristal', layout: 'float-glass', mode: 'minimal', category: 'Minimal Dinámico',
      fg: '#ffffff', secondary: '#efe7ff', accent: '#c4b5fd', align: 'center', boxFill: 'rgba(52,32,92,0.42)',
      tint: ['#1d1430', '#0d0918'], scale: 1.24,
      defaults: { font: 'parisienne', bodyFont: 'manrope', textMode: 'block', textEffect: 'soft-halo', transition: 'blur-in', framing: 'full', cameraMotion: 'float-handheld', sceneTransition: 'blur-focus', bgEffect: 'none', colorGrade: 'f-suave', position: 'center' }
    },
    {
      id: 'mono-spot', dynamicLayout: true, label: 'Spot Blanco Minimal', layout: 'soft-spot', mode: 'minimal', category: 'Minimal Dinámico',
      fg: '#ffffff', secondary: '#ececec', accent: '#ffffff', align: 'center',
      tint: ['#121212', '#060606'], scale: 1.24,
      defaults: { font: 'inter-tight', bodyFont: 'inter-tight', textMode: 'word', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', bgEffect: 'none', colorGrade: 'natural', position: 'center' }
    },
    ...PAUSE_PACK
  ];

  // Alias de compatibilidad: cualquier proyecto JSON o guion viejo con uno de estos IDs
  // resuelve automáticamente a su plantilla equivalente mejorada.
  const LEGACY_TEMPLATE_ALIASES = {
    // Retiradas por duplicar nombre y diseño con el pack «Pausa» (2026-12)
    'pastel': 'bento-seda-clara',
    'story-poll': 'tarjeta-story-cta',
    'monocromo': 'noir-de-autor',
    'sage-card': 'salvia-serena',
    // Plantillas retiradas por rígidas o poco profesionales → su reemplazo minimal dinámico
    'kinetic-marquee': 'cobalt-card',
    'ember': 'coral-bar',
    'neon': 'lilac-glass',
    'phone-mockup': 'glass-float',
    'film-strip': 'hairline-gold',
    'collage-moda': 'ivory-card',
    'split-diagonal': 'coral-bar',
    'polaroid': 'ivory-card',
    'split': 'emerald-bar',
    'poster': 'ember',
    'cuaderno': 'pastel',
    'clasico': 'minimal',
    'vibrante': 'tiktok',
    'solar': 'cita',
    'bosque': 'editorial',
    'oceano': 'cristal',
    'berry': 'tiktok',
    'terminal': 'neon',
    'comic': 'ember',
    'outline': 'magazine',
    'retro': 'cine',
    'vhs': 'neon',
    'duotono': 'gradient-aurora',
    'verano-pop': 'gradient-aurora',
    'aesthetic-play': 'polaroid',
    'scrapbook-cut': 'polaroid',
    'luxury-lookbook': 'collage-moda',
    'script-serif-clean': 'beauty-script',
    'signature-minimal': 'editorial',
    'simple-abajo': 'kinetic-clean',
    'simple-arriba': 'kinetic-clean',
    'filtro-mejorada': 'kinetic-clean',
    'filtro-calido': 'kinetic-clean',
    'filtro-frio': 'kinetic-clean',
    'filtro-vivido': 'kinetic-clean',
    'filtro-suave': 'kinetic-clean',
    'filtro-cine': 'cine',
    'filtro-vintage': 'film-strip',
    'filtro-luminoso': 'kinetic-clean',
    'filtro-bn': 'monocromo',
    'hook-neon': 'neon',
    'lead-coral': 'story-poll',
    'client-proof': 'tarjeta',
    'myth-buster': 'mito-vs-realidad',
    'mini-tutorial': 'cristal',
    'before-after': 'antes-y-despues',
    'founder-story': 'editorial',
    'product-drop': 'kinetic-marquee',
    'faq-fast': 'cristal',
    'checklist-save': 'checklist-3-pasos',
    'price-breakdown': 'pastel',
    'day-in-life': 'polaroid',
    'hot-take': 'ember',
    'quick-win': 'neon',
    'behind-scenes': 'film-strip',
    'service-menu': 'tarjeta',
    'mistake-fix': 'error-comun',
    'community-poll': 'story-poll',
    'testimonial-quote': 'cita',
    'cta-dm': 'story-poll',
    'motion-glass': 'cristal',
    'emoji-3d-pop': 'tiktok',
    'laser-editorial': 'split-diagonal',
    'bento-conversion': 'cristal',
    'creator-cinema': 'cine'
  };

  const transitions = [
    ['none', 'Sin animación (directo)'],
    ['fade-up', 'Elevación suave'],
    ['ascend-mask', 'Ascenso desde máscara (Canva)'],
    ['pop', 'Pop dinámico'],
    ['kinetic-pop', 'Pop cinético escalonado'],
    ['slide-left', 'Entrada lateral izquierda'],
    ['slide-right', 'Entrada lateral derecha'],
    ['zoom-in', 'Impulso óptico'],
    ['focus-zoom', 'Enfoque + Zoom cinematográfico'],
    ['blur-in', 'Enfoque de lente'],
    ['wipe-right', 'Revelado lineal'],
    ['typewriter', 'Escritura progresiva'],
    ['stamp', 'Sello editorial'],
    ['cinema-fade', 'Fundido lento de cine'],
    ['auto-flow', 'Automática (sigue el movimiento)'],
    ['scroll-up', 'Scroll desde abajo'],
    ['scroll-down', 'Scroll desde arriba']
  ].map(([id, label]) => ({ id, label }));

  const LEGACY_TRANSITION_ALIASES = {
    'fade-down': 'fade-up',
    'zoom-out': 'focus-zoom',
    'bounce-up': 'pop',
    'rotate-in': 'pop',
    'flip-horizontal': 'fade-up',
    'flip-vertical': 'fade-up',
    'wipe-left': 'wipe-right',
    'wipe-up': 'ascend-mask',
    'wipe-down': 'ascend-mask',
    'glitch': 'kinetic-pop',
    'neon-pulse': 'focus-zoom',
    'drop-in': 'fade-up',
    'elastic': 'pop',
    'tracking': 'cinema-fade',
    'mask-center': 'ascend-mask',
    'swing': 'fade-up',
    'shift-blur': 'blur-in',
    'wave-float': 'fade-up',
    'split-reveal': 'ascend-mask',
    'skew-slide': 'slide-left',
    'type-bounce': 'kinetic-pop',
    'neon-flicker': 'focus-zoom'
  };

  /* Secuencia curada: alterna plantillas minimal dinámicas (cajas que viajan con el texto)
   * con editoriales limpias, para que cada reel del lote tenga otro color y otra tipografía. */
  const varietySequence = [
    'glass-float', 'editorial', 'ivory-card', 'kinetic-clean', 'hairline-noir',
    'blush-script', 'cristal', 'emerald-bar', 'cita', 'cobalt-card',
    'soft-script', 'minimal', 'sage-card', 'hairline-gold', 'tiktok',
    'coral-bar', 'lilac-glass', 'tarjeta', 'mono-spot', 'beauty-script',
    'pastel', 'monocromo', 'gradient-aurora', 'magazine', 'cine', 'arch-window', 'story-poll'
  ];

  const STYLE_PROFILE_POOLS = {
    'impacto-viral': ['tiktok', 'cobalt-card', 'coral-bar', 'kinetic-clean', 'mono-spot'],
    'editorial-lujo': ['editorial', 'cita', 'hairline-gold', 'ivory-card', 'beauty-script', 'hairline-noir', 'monocromo'],
    'canva-dinamico': ['glass-float', 'blush-script', 'lilac-glass', 'gradient-aurora', 'arch-window', 'sage-card'],
    'educativo-estructurado': ['cristal', 'emerald-bar', 'ivory-card', 'tarjeta', 'pastel', 'cobalt-card'],
    'cine-storytelling': ['cine', 'hairline-noir', 'soft-script', 'monocromo', 'editorial'],
    'tech-futuro': ['glass-float', 'gradient-aurora', 'cristal', 'cobalt-card', 'lilac-glass'],
    'ks-alto-impacto': ['editorial', 'tiktok', 'cobalt-card', 'gradient-aurora', 'coral-bar'],
    'limpio-organico': ['kinetic-clean', 'simple-limpio', 'soft-script', 'sage-card', 'mono-spot', 'blush-script']
  };

  function resolveStyleId(id) {
    let clean = String(id || '').trim();
    // Los alias pueden encadenarse (p. ej. 'poster' → 'ember' → 'coral-bar')
    for (let k = 0; k < 4 && LEGACY_TEMPLATE_ALIASES[clean]; k++) clean = LEGACY_TEMPLATE_ALIASES[clean];
    return clean;
  }
  function curatedConfigForIndex(index, seed = 0, allowedStyles = null) {
    const usable = id => templates.some(t => t.id === id) && !blockedIds.has(id);
    const customIds = templates.filter(t => t.customCreated).map(t => t.id);
    const pool = Array.isArray(allowedStyles) && allowedStyles.length
      ? allowedStyles.map(resolveStyleId).filter(usable)
      : [...varietySequence, ...customIds].filter(usable);
    const activePool = pool.length ? pool : varietySequence.filter(usable).concat(varietySequence).slice(0, varietySequence.length);

    const step = (index + seed * 3) % activePool.length;
    const styleId = activePool[step];
    const tpl = templateById[styleId] || templates[0];
    const d = tpl.defaults || {};

    const altTransitions = ['ascend-mask', 'fade-up', 'kinetic-pop', 'focus-zoom', 'blur-in', 'wipe-right', 'pop'];
    const altTextModes = ['two-act', 'line-by-line', 'karaoke-pill', 'word', 'karaoke-color', 'boxed-lines'];
    const altFramings = ['ken-burns', 'framed-blur', 'full', 'split-top', 'cinema-wide', 'tilt-card'];
    const altMotions = ['zoom-in-slow', 'zoom-out-slow', 'pan-left', 'pan-right', 'float-handheld', 'dutch-drift'];
    const altSceneTx = ['fade-black', 'blur-focus', 'zoom-burst', 'curtain-open', 'iris-circle', 'wipe-diagonal', 'film-burn', 'flash-white'];

    const cycleRound = Math.floor((index + seed) / activePool.length);
    const varyExtra = cycleRound > 0;

    return {
      style: tpl.id,
      font: d.font || 'playfair',
      bodyFont: d.bodyFont || 'auto',
      transition: varyExtra ? altTransitions[(index + seed) % altTransitions.length] : (d.transition || 'fade-up'),
      textMode: varyExtra ? altTextModes[(index + seed * 2) % altTextModes.length] : (d.textMode || 'line-by-line'),
      textEffect: d.textEffect || 'clean',
      framing: varyExtra ? altFramings[(index + seed) % altFramings.length] : (d.framing || 'ken-burns'),
      cameraMotion: varyExtra ? altMotions[(index + seed) % altMotions.length] : (d.cameraMotion || 'auto'),
      sceneTransition: varyExtra ? altSceneTx[(index + seed) % altSceneTx.length] : (d.sceneTransition || 'none'),
      bgEffect: d.bgEffect || 'vignette',
      colorGrade: d.colorGrade || 'natural',
      palette: 'auto',
      position: d.position || 'center',
      textScale: tpl.scale || 1,
      ...(d.palette ? { palette: d.palette } : {})
    };
  }

  function configForScript(script = null, index = 0, seed = 0, allowedStyles = null) {
    const usable = id => templates.some(t => t.id === id) && !blockedIds.has(id);
    const normalizedAllowed = Array.isArray(allowedStyles) ? allowedStyles.map(resolveStyleId) : null;
    const hasAllowed = Array.isArray(normalizedAllowed) && normalizedAllowed.length > 0;
    const isAllowed = id => usable(id) && (!hasAllowed || normalizedAllowed.includes(id));

    let chosenId = '';
    const suggested = resolveStyleId(script?.suggestedTemplate || '');
    if (suggested && isAllowed(suggested)) {
      chosenId = suggested;
    } else if (script?.visualStyle && STYLE_PROFILE_POOLS[script.visualStyle]) {
      const stylePool = STYLE_PROFILE_POOLS[script.visualStyle].filter(isAllowed);
      if (stylePool.length) {
        chosenId = stylePool[Math.abs(index + seed * 3) % stylePool.length];
      }
    }

    if (!chosenId) {
      return curatedConfigForIndex(index, seed, normalizedAllowed);
    }

    const tpl = templateById[chosenId] || templates[0];
    const d = tpl.defaults || {};
    const sfxPool = ['whoosh', 'pop', 'bubble-pop', 'chime', 'ui-click', 'sparkle-rise'];
    const clipTxPool = ['zoom-in', 'whip-pan', 'slide-left', 'flash-white', 'circle-reveal', 'wipe-diagonal', 'crossfade'];
    const rawSfx = d.textSfx || (Array.isArray(script?.suggestedSfx) && script.suggestedSfx[0]) || sfxPool[Math.abs(index + seed) % sfxPool.length];
    const textSfx = LEGACY_SFX_ALIASES[rawSfx] || rawSfx;

    return {
      style: tpl.id,
      font: d.font || 'playfair',
      bodyFont: d.bodyFont || 'auto',
      transition: d.transition || 'fade-up',
      textMode: d.textMode || 'line-by-line',
      textEffect: d.textEffect || 'clean',
      framing: d.framing || 'ken-burns',
      cameraMotion: d.cameraMotion || 'auto',
      sceneTransition: d.sceneTransition || 'none',
      clipTransition: d.clipTransition || clipTxPool[Math.abs(index + seed) % clipTxPool.length],
      textSfx,
      bgEffect: d.bgEffect || 'vignette',
      colorGrade: d.colorGrade || 'natural',
      palette: d.palette || 'auto',
      position: d.position || 'center',
      textScale: tpl.scale || 1
    };
  }

  const CUSTOM_TPL_KEY = 'reels-factory-custom-templates-v1';
  const BLOCKED_KEY = 'reels-factory-tpl-blocked-v1';
  const DELETED_KEY = 'reels-factory-tpl-deleted-v1';
  const templateById = Object.fromEntries(templates.map(x => [x.id, x]));
  const builtInIds = new Set(templates.map(t => t.id));
  const readSet = key => { try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { return new Set(); } };
  const writeSet = (key, set) => { try { localStorage.setItem(key, JSON.stringify([...set])); } catch {} };
  const blockedIds = readSet(BLOCKED_KEY);
  const deletedIds = readSet(DELETED_KEY);
  const layouts = [...new Set(templates.map(t => t.layout).filter(Boolean))];

  function registerLegacyTemplateAliases() {
    Object.entries(LEGACY_TEMPLATE_ALIASES).forEach(([oldId, targetId]) => {
      const finalId = resolveStyleId(targetId);
      if (!templateById[oldId] && templateById[finalId]) {
        templateById[oldId] = templateById[finalId];
      }
    });
  }

  function hideDeleted() {
    for (let i = templates.length - 1; i >= 0; i--) {
      if (deletedIds.has(templates[i].id)) templates.splice(i, 1);
    }
  }

  function setBlocked(id, blocked) {
    if (blocked) blockedIds.add(id); else blockedIds.delete(id);
    writeSet(BLOCKED_KEY, blockedIds);
    notifyLibraryChanged();
  }

  function deleteTemplate(id) {
    const idx = templates.findIndex(t => t.id === id);
    if (idx < 0) return false;
    templates.splice(idx, 1);
    blockedIds.delete(id);
    writeSet(BLOCKED_KEY, blockedIds);
    try {
      const prev = JSON.parse(localStorage.getItem(CUSTOM_TPL_KEY) || '[]');
      localStorage.setItem(CUSTOM_TPL_KEY, JSON.stringify((Array.isArray(prev) ? prev : []).filter(x => x && x.id !== id)));
    } catch {}
    if (builtInIds.has(id)) { deletedIds.add(id); writeSet(DELETED_KEY, deletedIds); }
    notifyLibraryChanged();
    return true;
  }

  function restoreDeletedTemplates() {
    deletedIds.clear();
    writeSet(DELETED_KEY, deletedIds);
    notifyLibraryChanged();
  }

  function resetTemplate(id) {
    try {
      const prev = JSON.parse(localStorage.getItem(CUSTOM_TPL_KEY) || '[]');
      localStorage.setItem(CUSTOM_TPL_KEY, JSON.stringify((Array.isArray(prev) ? prev : []).filter(x => x && x.id !== id)));
    } catch {}
    notifyLibraryChanged();
  }

  function exportLibrary() {
    let custom = [];
    try { custom = JSON.parse(localStorage.getItem(CUSTOM_TPL_KEY) || '[]'); } catch {}
    return { customTemplates: Array.isArray(custom) ? custom : [], blocked: [...blockedIds], deleted: [...deletedIds] };
  }

  function importLibrary(lib) {
    if (!lib || typeof lib !== 'object') return false;
    const before = JSON.stringify(exportLibrary());
    try {
      if (Array.isArray(lib.customTemplates)) localStorage.setItem(CUSTOM_TPL_KEY, JSON.stringify(lib.customTemplates));
      if (Array.isArray(lib.blocked)) localStorage.setItem(BLOCKED_KEY, JSON.stringify(lib.blocked));
      if (Array.isArray(lib.deleted)) localStorage.setItem(DELETED_KEY, JSON.stringify(lib.deleted));
    } catch {}
    return before !== JSON.stringify(exportLibrary());
  }

  function notifyLibraryChanged() {
    try { window.dispatchEvent(new CustomEvent('reels-template-library-changed', { detail: exportLibrary() })); } catch {}
  }

  function applySavedCustomTemplates() {
    try {
      const saved = JSON.parse(localStorage.getItem(CUSTOM_TPL_KEY) || '[]');
      if (!Array.isArray(saved)) return;
      for (const item of saved) {
        if (!item || !item.id) continue;
        const idx = templates.findIndex(t => t.id === item.id);
        if (idx >= 0) {
          templates[idx] = { ...templates[idx], ...item, defaults: { ...(templates[idx].defaults || {}), ...(item.defaults || {}) }, customEdited: true };
          templateById[item.id] = templates[idx];
        } else {
          const added = { ...item, customCreated: true };
          templates.push(added);
          templateById[item.id] = added;
        }
      }
    } catch (_) {}
  }

  function saveTemplateOverride(updated) {
    if (!updated || !updated.id) return null;
    const idx = templates.findIndex(t => t.id === updated.id);
    let stored;
    if (idx >= 0) {
      stored = {
        ...templates[idx],
        ...updated,
        defaults: { ...(templates[idx].defaults || {}), ...(updated.defaults || {}) },
        customEdited: true
      };
      templates[idx] = stored;
    } else {
      stored = { ...updated, customCreated: true };
      templates.push(stored);
    }
    templateById[stored.id] = stored;
    try {
      const prev = JSON.parse(localStorage.getItem(CUSTOM_TPL_KEY) || '[]');
      const list = Array.isArray(prev) ? prev.filter(x => x && x.id !== stored.id) : [];
      list.push(stored);
      localStorage.setItem(CUSTOM_TPL_KEY, JSON.stringify(list));
    } catch (_) {}
    notifyLibraryChanged();
    return stored;
  }

  applySavedCustomTemplates();
  hideDeleted();
  registerLegacyTemplateAliases();

  const fontById = Object.fromEntries(fonts.map(x => [x.id, x]));
  Object.entries(LEGACY_FONT_ALIASES).forEach(([oldId, targetId]) => {
    if (!fontById[oldId] && fontById[targetId]) fontById[oldId] = fontById[targetId];
  });

  const transitionById = Object.fromEntries(transitions.map(x => [x.id, x]));
  Object.entries(LEGACY_TRANSITION_ALIASES).forEach(([oldId, targetId]) => {
    if (!transitionById[oldId] && transitionById[targetId]) transitionById[oldId] = transitionById[targetId];
  });

  const clipTransitionById = Object.fromEntries(clipTransitions.map(x => [x.id, x]));
  Object.entries(LEGACY_CLIP_TX_ALIASES).forEach(([oldId, targetId]) => {
    if (!clipTransitionById[oldId] && clipTransitionById[targetId]) clipTransitionById[oldId] = clipTransitionById[targetId];
  });

  const transitionSoundById = Object.fromEntries(transitionSounds.map(x => [x.id, x]));
  Object.entries(LEGACY_SFX_ALIASES).forEach(([oldId, targetId]) => {
    if (!transitionSoundById[oldId] && transitionSoundById[targetId]) transitionSoundById[oldId] = transitionSoundById[targetId];
  });

  window.ReelPresets = Object.freeze({
    fonts,
    bodyFonts,
    templates,
    transitions,
    textModes,
    textEffects,
    videoFramings,
    cameraMotions,
    sceneTransitions,
    clipTransitions,
    transitionSounds,
    bgEffects,
    colorGrades,
    palettes,
    varietySequence,
    curatedConfigForIndex,
    configForScript,
    resolveStyleId,
    saveTemplateOverride,
    layouts,
    isBlocked: id => blockedIds.has(id),
    isBuiltIn: id => builtInIds.has(id),
    setBlocked,
    deleteTemplate,
    resetTemplate,
    restoreDeletedTemplates,
    deletedCount: () => deletedIds.size,
    exportLibrary,
    importLibrary,
    fontById,
    templateById,
    transitionById,
    textModeById: Object.fromEntries(textModes.map(x => [x.id, x])),
    textEffectById: Object.fromEntries(textEffects.map(x => [x.id, x])),
    videoFramingById: Object.fromEntries(videoFramings.map(x => [x.id, x])),
    cameraMotionById: Object.fromEntries(cameraMotions.map(x => [x.id, x])),
    sceneTransitionById: Object.fromEntries(sceneTransitions.map(x => [x.id, x])),
    clipTransitionById,
    transitionSoundById,
    bgEffectById: Object.fromEntries(bgEffects.map(x => [x.id, x])),
    colorGradeById: Object.fromEntries(colorGrades.map(x => [x.id, x])),
    paletteById: Object.fromEntries(palettes.map(x => [x.id, x]))
  });
})();
