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
    ['jetbrains-mono', 'JetBrains Mono (Código Pro)', '"JetBrains Mono",Hack,"Liberation Mono",monospace']
  ].map(([id, label, stack]) => ({ id, label, stack }));

  const LEGACY_FONT_ALIASES = {
    'great-vibes': 'dancing-script',
    'alex-brush': 'dancing-script',
    'allura': 'dancing-script',
    'sacramento': 'dancing-script',
    'parisienne': 'dancing-script',
    'satisfy': 'dancing-script',
    'pinyon-script': 'dancing-script',
    'mr-de-haviland': 'dancing-script',
    'tangerine': 'dancing-script',
    'la-belle-aurore': 'caveat',
    'kaushan-script': 'caveat',
    'pacifico': 'caveat',
    'lobster': 'caveat',
    'permanent-marker': 'anton',
    'italiana': 'bodoni',
    'poiret-one': 'instrument-serif',
    'prata': 'playfair',
    'marcellus': 'cormorant',
    'aboreto': 'cinzel',
    'yeseva-one': 'playfair',
    'abril-fatface': 'bodoni',
    'dm-serif': 'instrument-serif',
    'bricolage': 'syne',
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
    { id: 'whip-enter', label: 'Impulso rápido de entrada' }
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
    { id: 'film-burn', label: 'Quemado de película (Film Burn)' }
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
    { id: 'stamp-thud', label: 'Golpe Sello / Póster' }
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
    { id: 'grid-pulse', label: 'Retícula geométrica pulsante' }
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
      id: 'simple-limpio', label: 'Simple · Base Cero', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Viral & Limpio', isZeroBase: true,
      fg: '#ffffff', secondary: '#eef1f6', accent: '#ffffff', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 1.0,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'none', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', clipTransition: 'none', textSfx: 'none', clipSfx: 'none', bgEffect: 'none', shade: 0, colorGrade: 'none', progressBar: false, autoContrast: false, position: 'center' }
    },
    {
      id: 'kinetic-clean', label: 'Subtítulo Limpio Pro', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Viral & Limpio',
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
    {
      id: 'ember', label: 'Impacto Condensado', layout: 'brutalist', mode: 'ember', category: 'Viral & Limpio',
      fg: '#fff7f0', secondary: '#f5d0b5', accent: '#ff6e38', align: 'left', upper: true,
      tint: ['#3a1912', '#130e14'], scale: 1.12,
      defaults: { font: 'oswald', bodyFont: 'space-grotesk', textMode: 'boxed-lines', textEffect: 'hard-shadow', transition: 'slide-right', framing: 'full', cameraMotion: 'whip-enter', sceneTransition: 'wipe-diagonal', bgEffect: 'vignette', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'kinetic-marquee', label: 'Marquee Urbano', layout: 'marquee-tape', mode: 'marquee', category: 'Viral & Limpio',
      fg: '#ffffff', secondary: '#e7f5c8', accent: '#c9ff4d', align: 'left', upper: true,
      tint: ['#121417', '#1c2026'], scale: 1.06,
      defaults: { font: 'archivo-black', bodyFont: 'space-grotesk', textMode: 'boxed-lines', textEffect: 'hard-shadow', transition: 'kinetic-pop', framing: 'full', cameraMotion: 'whip-enter', sceneTransition: 'wipe-diagonal', bgEffect: 'grid-pulse', colorGrade: 'vivid', position: 'center' }
    },

    /* === 2. EDITORIAL & LUJO (5) === */
    {
      id: 'editorial', label: 'Vogue Editorial', layout: 'vogue', mode: 'editorial', category: 'Editorial & Lujo',
      fg: '#fbf7f0', secondary: '#dfd2bc', accent: '#d8b26e', align: 'left',
      tint: ['#1c1613', '#0d1016'], scale: 1.05, italicHook: true,
      defaults: { font: 'playfair', bodyFont: 'plus-jakarta', textMode: 'two-act', textEffect: 'clean', transition: 'fade-up', framing: 'ken-burns', cameraMotion: 'zoom-in-slow', sceneTransition: 'fade-black', bgEffect: 'vignette', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'minimal', label: 'Kinfolk Minimal', layout: 'swiss-index', mode: 'minimal', category: 'Editorial & Lujo',
      fg: '#faf9f6', secondary: '#cfd4dc', accent: '#e2ccb2', align: 'left', italicHook: true,
      tint: ['#181a1f', '#0a0b0e'], scale: 1.02,
      defaults: { font: 'instrument-serif', bodyFont: 'space-grotesk', textMode: 'two-act', textEffect: 'clean', transition: 'ascend-mask', framing: 'ken-burns', cameraMotion: 'zoom-out-slow', sceneTransition: 'fade-black', bgEffect: 'grain', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'cita', label: 'Cita Monumental', layout: 'monument-quote', mode: 'quote', category: 'Editorial & Lujo',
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
      id: 'cristal', label: 'Bento Glass Pro', layout: 'bento', mode: 'cristal', category: 'Tarjetas & Conversión',
      fg: '#f7fbff', secondary: '#cedef2', accent: '#7cc4ff', align: 'left',
      tint: ['#16293d', '#0f1629'], scale: 0.96,
      defaults: { font: 'plus-jakarta', bodyFont: 'sora', textMode: 'line-by-line', textEffect: 'clean', transition: 'ascend-mask', framing: 'framed-blur', cameraMotion: 'float-handheld', sceneTransition: 'blur-focus', bgEffect: 'particles', colorGrade: 'cool-tech', position: 'center' }
    },
    {
      id: 'pastel', label: 'Bento Seda Clara', layout: 'bento', mode: 'pastel', category: 'Tarjetas & Conversión',
      fg: '#211c2b', secondary: '#574c68', accent: '#c94c7c', align: 'center',
      tint: ['#f3d1dc', '#d8cdf2'], scale: 0.95,
      defaults: { font: 'fraunces', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'fade-up', framing: 'framed-blur', cameraMotion: 'float-handheld', sceneTransition: 'blur-focus', bgEffect: 'particles', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'split', label: 'Split Ficha Editorial', layout: 'split-sheet', mode: 'split', category: 'Tarjetas & Conversión',
      fg: '#f8fafc', secondary: '#cbd5e1', accent: '#5eead4', align: 'left',
      tint: ['#0f172a', '#090d16'], scale: 0.96,
      defaults: { font: 'syne', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'ascend-mask', framing: 'split-top', cameraMotion: 'pan-left', sceneTransition: 'slide-up-reveal', bgEffect: 'none', colorGrade: 'natural', position: 'bottom' }
    },
    {
      id: 'tarjeta', label: 'Post Verificado', layout: 'social-verified', mode: 'card', category: 'Tarjetas & Conversión',
      fg: '#14171f', secondary: '#4b5563', accent: '#1d9bf0', align: 'left',
      tint: ['#181c28', '#29223a'], scale: 0.92,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'slide-left', framing: 'framed-blur', cameraMotion: 'static', sceneTransition: 'none', bgEffect: 'particles', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'story-poll', label: 'Tarjeta Story CTA', layout: 'story-card', mode: 'story-card', category: 'Tarjetas & Conversión',
      fg: '#17191f', secondary: '#4d5563', accent: '#ff4d79', align: 'center',
      tint: ['#2d153d', '#731d47'], scale: 0.92,
      defaults: { font: 'outfit', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'kinetic-pop', framing: 'framed-blur', cameraMotion: 'pulse-zoom', sceneTransition: 'flash-white', bgEffect: 'aura-glow', colorGrade: 'vivid', position: 'center' }
    },

    /* === 4. CREATIVO & CANVA (5) === */
    {
      id: 'collage-moda', label: 'Collage 3 Paneles', layout: 'collage-grid', mode: 'collage-moda', category: 'Creativo & Canva',
      fg: '#f8f2ea', secondary: '#dfd4c7', accent: '#d29c64', align: 'left', upper: true,
      tint: ['#3a281f', '#1c344d'], scale: 0.96,
      defaults: { font: 'oswald', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'ascend-mask', framing: 'collage-3', cameraMotion: 'pan-left', sceneTransition: 'curtain-open', bgEffect: 'grain', colorGrade: 'warm-cine', position: 'bottom' }
    },
    {
      id: 'split-diagonal', label: 'Corte Diagonal', layout: 'diagonal-split', mode: 'diagonal', category: 'Creativo & Canva',
      fg: '#ffffff', secondary: '#d8e4f5', accent: '#ff5e3a', align: 'left', upper: true,
      tint: ['#0e1526', '#1e1026'], scale: 1.0,
      defaults: { font: 'bebas', bodyFont: 'plus-jakarta', textMode: 'two-act', textEffect: 'hard-shadow', transition: 'slide-left', framing: 'split-top', cameraMotion: 'pan-right', sceneTransition: 'wipe-diagonal', bgEffect: 'prism-flare', colorGrade: 'vivid', position: 'bottom' }
    },
    {
      id: 'polaroid', label: 'Galería Polaroid', layout: 'polaroid-luxe', mode: 'polaroid', category: 'Creativo & Canva',
      fg: '#1b1d22', secondary: '#525866', accent: '#d94e3b', align: 'center',
      tint: ['#241e2c', '#12151e'], scale: 0.93,
      defaults: { font: 'fraunces', bodyFont: 'outfit', textMode: 'block', textEffect: 'clean', transition: 'pop', framing: 'polaroid', cameraMotion: 'float-handheld', sceneTransition: 'flash-white', bgEffect: 'grain', colorGrade: 'warm-cine', position: 'bottom' }
    },
    {
      id: 'arch-window', label: 'Arco Editorial', layout: 'arch-frame', mode: 'arch', category: 'Creativo & Canva',
      fg: '#25201c', secondary: '#695b4e', accent: '#c46c49', align: 'center', italicHook: true,
      tint: ['#f2eadf', '#dfd4c4'], scale: 0.93,
      defaults: { font: 'cormorant', bodyFont: 'outfit', textMode: 'line-by-line', textEffect: 'clean', transition: 'cinema-fade', framing: 'arch', cameraMotion: 'zoom-out-slow', sceneTransition: 'iris-circle', bgEffect: 'bokeh-warm', colorGrade: 'warm-cine', position: 'bottom' }
    },
    {
      id: 'phone-mockup', label: 'Showcase Móvil 3D', layout: 'device-frame', mode: 'phone-mockup', category: 'Creativo & Canva',
      fg: '#f5f8ff', secondary: '#c9d7f0', accent: '#5be3b8', align: 'center',
      tint: ['#10182b', '#1c2a48'], scale: 0.92,
      defaults: { font: 'plus-jakarta', bodyFont: 'sora', textMode: 'line-by-line', textEffect: 'clean', transition: 'ascend-mask', framing: 'phone-mock', cameraMotion: 'zoom-in-slow', sceneTransition: 'zoom-burst', bgEffect: 'aura-glow', colorGrade: 'cool-tech', position: 'bottom' }
    },

    /* === 5. CINE & TECH (5) === */
    {
      id: 'cine', label: 'Cinema Anamórfico', layout: 'cinema', mode: 'cinema', category: 'Cine & Tech',
      fg: '#fcfaf5', secondary: '#f3dd99', accent: '#e5c17b', align: 'center',
      tint: ['#0d181f', '#24141b'], scale: 0.95,
      defaults: { font: 'cinzel', bodyFont: 'cormorant', textMode: 'line-by-line', textEffect: 'outline', transition: 'blur-in', framing: 'cinema-wide', cameraMotion: 'zoom-out-slow', sceneTransition: 'film-burn', bgEffect: 'grain', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'film-strip', label: 'Carrete 35mm', layout: 'film-strip', mode: 'film-strip', category: 'Cine & Tech',
      fg: '#faf4e8', secondary: '#e0cfa9', accent: '#f08b49', align: 'center',
      tint: ['#171311', '#261c17'], scale: 0.94,
      defaults: { font: 'instrument-serif', bodyFont: 'jetbrains-mono', textMode: 'two-act', textEffect: 'clean', transition: 'blur-in', framing: 'framed-blur', cameraMotion: 'float-handheld', sceneTransition: 'film-burn', bgEffect: 'dust-scratches', colorGrade: 'retro-sepia', position: 'center' }
    },
    {
      id: 'monocromo', label: 'Noir de Autor', layout: 'vogue', mode: 'monocromo', category: 'Cine & Tech',
      fg: '#ffffff', secondary: '#d1d5db', accent: '#ffffff', align: 'center', italicHook: true,
      tint: ['#2b2b2b', '#0b0b0b'], scale: 1.03,
      defaults: { font: 'bodoni', bodyFont: 'sora', textMode: 'two-act', textEffect: 'clean', transition: 'cinema-fade', framing: 'cinema-wide', cameraMotion: 'zoom-in-slow', sceneTransition: 'fade-black', bgEffect: 'grain', colorGrade: 'noir', position: 'center' }
    },
    {
      id: 'neon', label: 'Cyber HUD Pro', layout: 'cyber-hud', mode: 'neon', category: 'Cine & Tech',
      fg: '#f6ffff', secondary: '#f5a8ff', accent: '#33f2ef', align: 'left',
      tint: ['#062033', '#2d113d'], scale: 0.98,
      defaults: { font: 'unbounded', bodyFont: 'jetbrains-mono', textMode: 'karaoke-color', textEffect: 'neon-glow', transition: 'focus-zoom', framing: 'ken-burns', cameraMotion: 'dutch-drift', sceneTransition: 'flash-white', bgEffect: 'particles', colorGrade: 'cool-tech', position: 'center' }
    },
    {
      id: 'gradient-aurora', label: 'Aurora Mesh Studio', layout: 'aurora-mesh', mode: 'aurora', category: 'Cine & Tech',
      fg: '#ffffff', secondary: '#e4e8ff', accent: '#7df9ff', align: 'left',
      tint: ['#2d1b69', '#0f4c75'], scale: 1.0,
      defaults: { font: 'syne', bodyFont: 'plus-jakarta', textMode: 'two-act', textEffect: 'clean', transition: 'focus-zoom', framing: 'ken-burns', cameraMotion: 'dutch-drift', sceneTransition: 'blur-focus', bgEffect: 'prism-flare', colorGrade: 'vivid', position: 'center' }
    }
  ];

  // Alias de compatibilidad: cualquier proyecto JSON o guion viejo con uno de estos IDs
  // resuelve automáticamente a su plantilla equivalente mejorada.
  const LEGACY_TEMPLATE_ALIASES = {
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
    'myth-buster': 'split',
    'mini-tutorial': 'cristal',
    'before-after': 'split-diagonal',
    'founder-story': 'editorial',
    'product-drop': 'kinetic-marquee',
    'faq-fast': 'cristal',
    'checklist-save': 'split',
    'price-breakdown': 'pastel',
    'day-in-life': 'polaroid',
    'hot-take': 'ember',
    'quick-win': 'neon',
    'behind-scenes': 'film-strip',
    'service-menu': 'tarjeta',
    'mistake-fix': 'ember',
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
    ['cinema-fade', 'Fundido lento de cine']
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

  /* Secuencia curada que alterna las 25 plantillas reales por ritmo y categoría */
  const varietySequence = [
    'editorial', 'tiktok', 'cristal', 'beauty-script', 'collage-moda',
    'cine', 'ember', 'minimal', 'split', 'split-diagonal',
    'neon', 'kinetic-clean', 'cita', 'tarjeta', 'polaroid',
    'film-strip', 'kinetic-marquee', 'magazine', 'pastel', 'arch-window',
    'monocromo', 'story-poll', 'phone-mockup', 'gradient-aurora'
  ];

  const STYLE_PROFILE_POOLS = {
    'impacto-viral': ['tiktok', 'kinetic-marquee', 'ember', 'kinetic-clean', 'split-diagonal'],
    'editorial-lujo': ['editorial', 'cita', 'minimal', 'monocromo', 'beauty-script', 'magazine'],
    'canva-dinamico': ['collage-moda', 'split-diagonal', 'story-poll', 'gradient-aurora', 'arch-window', 'polaroid'],
    'educativo-estructurado': ['cristal', 'pastel', 'split', 'tarjeta', 'phone-mockup'],
    'cine-storytelling': ['cine', 'film-strip', 'polaroid', 'monocromo', 'editorial'],
    'tech-futuro': ['neon', 'gradient-aurora', 'cristal', 'phone-mockup'],
    'ks-alto-impacto': ['editorial', 'tiktok', 'kinetic-marquee', 'gradient-aurora', 'split-diagonal'],
    'limpio-organico': ['kinetic-clean', 'simple-limpio', 'beauty-script', 'minimal', 'polaroid']
  };

  function resolveStyleId(id) {
    const clean = String(id || '').trim();
    return LEGACY_TEMPLATE_ALIASES[clean] || clean;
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
    const altMotions = ['zoom-in-slow', 'zoom-out-slow', 'pan-left', 'pan-right', 'float-handheld', 'pulse-zoom', 'dutch-drift'];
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
      if (!templateById[oldId] && templateById[targetId]) {
        templateById[oldId] = templateById[targetId];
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
