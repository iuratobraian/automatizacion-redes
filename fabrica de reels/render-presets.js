/* Presets visuales Pro para Fábrica de Reels:
 * Tipografías editoriales y display (Google Fonts + respaldo local),
 * parejas tipográficas, 28 plantillas con arquitecturas distintas,
 * modos de texto, acabados, encuadres, paletas y secuenciador con soporte de favoritas.
 */
(() => {
  const fonts = [
    /* --- Caligráficas / Script / Firma Beauty --- */
    ['great-vibes', 'Great Vibes (Caligrafía Lujo)', '"Great Vibes",Caveat,cursive'],
    ['alex-brush', 'Alex Brush (Firma Elegante)', '"Alex Brush",Caveat,cursive'],
    ['allura', 'Allura (Script Fina Beauty)', 'Allura,Caveat,cursive'],
    ['dancing-script', 'Dancing Script (Cursiva Fluida)', '"Dancing Script",Caveat,cursive'],
    ['sacramento', 'Sacramento (Script Minimal)', 'Sacramento,Caveat,cursive'],
    ['parisienne', 'Parisienne (París Caligráfica)', 'Parisienne,Caveat,cursive'],
    ['satisfy', 'Satisfy (Manuscrita Editorial)', 'Satisfy,Caveat,cursive'],
    ['pinyon-script', 'Pinyon Script (Caligrafía Real)', '"Pinyon Script",Georgia,cursive'],
    ['mr-de-haviland', 'Mr De Haviland (Alta Costura)', '"Mr De Haviland",cursive'],
    ['tangerine', 'Tangerine (Script Fina Clásica)', 'Tangerine,cursive'],
    ['la-belle-aurore', 'La Belle Aurore (Firma Delicada)', '"La Belle Aurore",cursive'],
    ['kaushan-script', 'Kaushan Script (Brush Dinámica)', '"Kaushan Script",cursive'],
    ['pacifico', 'Pacifico (Brush Verano)', 'Pacifico,cursive'],
    ['lobster', 'Lobster (Retro Script)', 'Lobster,cursive'],
    ['caveat', 'Caveat (Manuscrita Firma)', 'Caveat,Z003,cursive'],
    ['permanent-marker', 'Permanent Marker (Marcador Urbano)', '"Permanent Marker",cursive'],
    /* --- Serif Finas / Beauty / Editorial --- */
    ['italiana', 'Italiana (Serif Fina Beauty)', 'Italiana,"Playfair Display",serif'],
    ['poiret-one', 'Poiret One (Art Déco Fina)', '"Poiret One",Outfit,sans-serif'],
    ['prata', 'Prata (Serif Editorial Fina)', 'Prata,Georgia,serif'],
    ['marcellus', 'Marcellus (Serif Clásica Ligera)', 'Marcellus,Georgia,serif'],
    ['aboreto', 'Aboreto (Display Fina Lujo)', 'Aboreto,Cinzel,serif'],
    ['yeseva-one', 'Yeseva One (Serif Curva Elegante)', '"Yeseva One",Georgia,serif'],
    ['abril-fatface', 'Abril Fatface (Revista Impacto)', '"Abril Fatface",Georgia,serif'],
    ['playfair', 'Playfair Display (Editorial Serif)', '"Playfair Display","Noto Serif",Georgia,serif'],
    ['cormorant', 'Cormorant Garamond (Alta Costura)', '"Cormorant Garamond",P052,Georgia,serif'],
    ['cinzel', 'Cinzel (Cine Monumental)', 'Cinzel,"URW Bookman",Georgia,serif'],
    ['bodoni', 'Bodoni Moda (Revista Lujo)', '"Bodoni Moda",C059,"Noto Serif",serif'],
    ['instrument-serif', 'Instrument Serif (Minimal Arte)', '"Instrument Serif","Playfair Display",Georgia,serif'],
    ['dm-serif', 'DM Serif Display (Portada)', '"DM Serif Display",Caladea,Georgia,serif'],
    ['fraunces', 'Fraunces (Editorial Cálida)', 'Fraunces,"Bitstream Charter",Georgia,serif'],
    /* --- Display / Impacto / Modernas --- */
    ['bebas', 'Bebas Neue (Póster Impacto)', '"Bebas Neue","Nimbus Sans Narrow",Impact,sans-serif'],
    ['anton', 'Anton (Brutalista Bold)', 'Anton,Impact,"Arial Black",sans-serif'],
    ['syne', 'Syne (Agencia Creativa)', 'Syne,"URW Gothic",sans-serif'],
    ['unbounded', 'Unbounded (Futurista)', 'Unbounded,"URW Gothic",sans-serif'],
    ['bricolage', 'Bricolage Grotesque (Expresiva)', '"Bricolage Grotesque","Open Sans",sans-serif'],
    ['archivo-black', 'Archivo Black (Titular Viral)', '"Archivo Black",Impact,sans-serif'],
    ['oswald', 'Oswald (Condensada Pro)', 'Oswald,"Nimbus Sans Narrow",sans-serif'],
    ['tenor-sans', 'Tenor Sans (Sans Editorial Fina)', '"Tenor Sans",Outfit,sans-serif'],
    ['raleway', 'Raleway (Elegante Fina)', 'Raleway,"Plus Jakarta Sans",sans-serif'],
    ['montserrat-alt', 'Montserrat Alternates (Creativa)', '"Montserrat Alternates",Montserrat,sans-serif'],
    ['plus-jakarta', 'Plus Jakarta Sans (UI Premium)', '"Plus Jakarta Sans","Open Sans",sans-serif'],
    ['space-grotesk', 'Space Grotesk (Suiza Tech)', '"Space Grotesk",Cantarell,sans-serif'],
    ['sora', 'Sora (Fintech Minimal)', 'Sora,"Noto Sans",sans-serif'],
    ['outfit', 'Outfit (Geométrica Limpia)', 'Outfit,"URW Gothic",sans-serif'],
    ['montserrat', 'Montserrat (Creadores Pro)', 'Montserrat,"Open Sans",sans-serif'],
    ['righteous', 'Righteous (Retro Display)', 'Righteous,Comfortaa,sans-serif'],
    ['jetbrains-mono', 'JetBrains Mono (Código Pro)', '"JetBrains Mono",Hack,"Liberation Mono",monospace'],
    ['open-sans', 'Open Sans (Clásica)', '"Open Sans",Arial,sans-serif'],
    ['comfortaa', 'Comfortaa (Redondeada)', 'Comfortaa,"Trebuchet MS",sans-serif'],
    ['p052', 'Palatino Clásico', 'P052,"Palatino Linotype",Georgia,serif'],
    ['c059', 'Century Magazine', 'C059,"Century Schoolbook",Georgia,serif'],
    ['urw-gothic', 'URW Gothic', '"URW Gothic","Century Gothic",sans-serif'],
    ['impact', 'Impact Display', 'Impact,"Nimbus Sans Narrow",sans-serif']
  ].map(([id, label, stack]) => ({ id, label, stack }));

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
    { id: 'collage-3', label: 'Collage 3 paneles (Canva Moda)' },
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
    { id: 'crossfade', label: 'Fundido suave (Crossfade)' },
    { id: 'slide-left', label: 'Deslizamiento izquierda' },
    { id: 'slide-right', label: 'Deslizamiento derecha' },
    { id: 'slide-up', label: 'Deslizamiento arriba' },
    { id: 'zoom-in', label: 'Zoom impulso (CapCut)' },
    { id: 'zoom-out', label: 'Zoom alejar' },
    { id: 'whip-pan', label: 'Barrido rápido (Whip Pan)' },
    { id: 'flash-white', label: 'Destello flash blanco' },
    { id: 'fade-black', label: 'Corte a negro' },
    { id: 'wipe-diagonal', label: 'Barrido diagonal' },
    { id: 'circle-reveal', label: 'Apertura circular' },
    { id: 'glitch-cut', label: 'Corte Glitch RGB' },
    { id: 'laser-slice', label: 'Corte láser neón' },
    { id: 'tetris-blocks', label: 'Bloques Tetris' },
    { id: 'glass-shatter', label: 'Rotura de vidrio' },
    { id: 'prism-split', label: 'Separación prismática' },
    { id: 'cube-spin', label: 'Giro 3D Cubo' },
    { id: 'portal-iris', label: 'Portal 3D Neón' },
    { id: 'film-burn', label: 'Quemado de película (Film Burn)' },
    { id: 'blinds-3d', label: 'Persianas 3D' },
    { id: 'whirl-zoom', label: 'Espiral Zoom (Vortex)' },
    { id: 'curtain-split', label: 'Apertura Telón Cine' },
    { id: 'rgb-wave', label: 'Onda Cromática RGB' },
    { id: 'diamond-wipe', label: 'Diamante 3D' },
    { id: 'none', label: 'Corte directo' }
  ];

  const transitionSounds = [
    { id: 'auto', label: 'Automático (según transición)' },
    { id: 'whoosh', label: 'Whoosh cinematográfico' },
    { id: 'swoosh', label: 'Swoosh rápido (Whip)' },
    { id: 'whip-crack', label: 'Latigazo rápido (Whip Crack)' },
    { id: 'bass-drop', label: 'Bass Drop profundo (Impacto)' },
    { id: 'cinematic-boom', label: 'Boom cinematográfico' },
    { id: 'riser', label: 'Impacto / Riser ascendente' },
    { id: 'pop', label: 'Pop suave moderno' },
    { id: 'bubble-pop', label: 'Burbuja Pop (Texto/Cartel)' },
    { id: 'ui-click', label: 'Click UI nítido (Sticker)' },
    { id: 'typewriter-tick', label: 'Tecla mecánica / Typewriter' },
    { id: 'card-flip', label: 'Volteo de tarjeta / Cartel' },
    { id: 'stamp-thud', label: 'Golpe Sello / Póster' },
    { id: 'sparkle', label: 'Chispa mágica (Glamour)' },
    { id: 'chime', label: 'Destello editorial' },
    { id: 'bell-soft', label: 'Campana suave (Atención)' },
    { id: 'marimba-hit', label: 'Nota Marimba moderna' },
    { id: 'shutter', label: 'Flash / Disparo cámara' },
    { id: 'glitch', label: 'Glitch digital RGB' },
    { id: 'laser-sweep', label: 'Barrido Laser / Tech' },
    { id: 'tape-rewind', label: 'Rebobinado Tape / Retro' },
    { id: 'vinyl-cut', label: 'Corte vinilo / Scratch' },
    { id: 'sparkle-rise', label: '✨ Sparkle Rise moderno' },
    { id: 'notification', label: '📲 Notificación social' },
    { id: 'camera-swipe', label: '📸 Camera Swipe' },
    { id: 'digital-pulse', label: '💠 Pulso digital' },
    { id: 'soft-impact', label: '🥁 Soft Impact' },
    { id: 'glamour-shine', label: '💎 Glamour Shine' },
    { id: 'vinyl-stop', label: '⏪ Vinyl Stop' },
    { id: 'cash-register', label: '💰 Cash Register' },
    { id: 'heartbeat', label: '💓 Heartbeat' },
    { id: 'crowd-cheer', label: '🙌 Crowd Cheer' },
    { id: 'none', label: 'Sin sonido' }
  ];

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
    // Mismos filtros que la mejora de fotos del panel del cliente (photo-enhance.js), para fotos y videos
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
    { id: 'rose-cream', label: ' Seda Rosa & Tinta', fg: '#221b29', secondary: '#5c4f69', accent: '#c94c7c', tint: ['#f7dce4', '#e5dcf7'], lightCard: true },
    { id: 'arctic-ice', label: 'Plata & Azul Noche', fg: '#f7fbff', secondary: '#c8dcf5', accent: '#7ab8ff', tint: ['#132740', '#0a101d'] }
  ];

  /* 40 plantillas con arquitecturas estructurales diferenciadas (28 originales + 12 Canva Pro):
   * vogue, bento, viral, brutalist, split-sheet, cinema, social-verified,
   * cyber-hud, monument-quote, journal, magazine-cover, polaroid-luxe, swiss-index, sticker-pop,
   * collage-grid, summer-wave, player-minimal, film-strip, scrapbook, device-frame,
   * aurora-mesh, marquee-tape, arch-frame, story-card, diagonal-split
   */
  const templates = [
    {
      id: 'editorial', label: 'Vogue Editorial', layout: 'vogue', mode: 'editorial', category: 'Lujo',
      fg: '#fbf7f0', secondary: '#dfd2bc', accent: '#d8b26e', align: 'left',
      tint: ['#1c1613', '#0d1016'], scale: 1.06, italicHook: true,
      defaults: { font: 'playfair', bodyFont: 'plus-jakarta', textMode: 'two-act', textEffect: 'clean', transition: 'fade-up', framing: 'ken-burns', cameraMotion: 'zoom-in-slow', sceneTransition: 'fade-black', bgEffect: 'vignette', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'cristal', label: 'Bento Glass Pro', layout: 'bento', mode: 'cristal', category: 'UI Lujo',
      fg: '#f7fbff', secondary: '#cedef2', accent: '#7cc4ff', align: 'left',
      tint: ['#16293d', '#0f1629'], scale: 0.96,
      defaults: { font: 'plus-jakarta', bodyFont: 'sora', textMode: 'line-by-line', textEffect: 'clean', transition: 'mask-center', framing: 'framed-blur', cameraMotion: 'float-handheld', sceneTransition: 'blur-focus', bgEffect: 'particles', colorGrade: 'cool-tech', position: 'center' }
    },
    {
      id: 'tiktok', label: 'Creator Viral Pro', layout: 'viral', mode: 'subtitle', category: 'Creadores',
      fg: '#ffffff', secondary: '#f4f6f8', accent: '#ffe44d', align: 'center',
      tint: ['#111319', '#1d1b29'], scale: 1.0,
      defaults: { font: 'montserrat', bodyFont: 'plus-jakarta', textMode: 'karaoke-pill', textEffect: 'hard-shadow', transition: 'pop', framing: 'full', cameraMotion: 'pulse-zoom', sceneTransition: 'zoom-burst', bgEffect: 'vignette', colorGrade: 'vivid', position: 'bottom' }
    },
    {
      id: 'split', label: 'Split Editorial', layout: 'split-sheet', mode: 'split', category: 'Revista',
      fg: '#f8fafc', secondary: '#cbd5e1', accent: '#5eead4', align: 'left',
      tint: ['#0f172a', '#090d16'], scale: 0.96,
      defaults: { font: 'syne', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'wipe-up', framing: 'split-top', cameraMotion: 'pan-left', sceneTransition: 'slide-up-reveal', bgEffect: 'none', colorGrade: 'natural', position: 'bottom' }
    },
    {
      id: 'cine', label: 'A24 Cinema 35mm', layout: 'cinema', mode: 'cinema', category: 'Cine',
      fg: '#fcfaf5', secondary: '#f3dd99', accent: '#e5c17b', align: 'center',
      tint: ['#0d181f', '#24141b'], scale: 0.95,
      defaults: { font: 'cinzel', bodyFont: 'cormorant', textMode: 'line-by-line', textEffect: 'outline', transition: 'blur-in', framing: 'cinema-wide', cameraMotion: 'zoom-out-slow', sceneTransition: 'film-burn', bgEffect: 'grain', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'poster', label: 'Póster Suizo', layout: 'brutalist', mode: 'poster', category: 'Impacto',
      fg: '#ffffff', secondary: '#e8eaed', accent: '#f5df4d', align: 'left', upper: true,
      tint: ['#1d1210', '#0c0d10'], scale: 1.18,
      defaults: { font: 'bebas', bodyFont: 'space-grotesk', textMode: 'two-act', textEffect: 'hard-shadow', transition: 'stamp', framing: 'ken-burns', cameraMotion: 'whip-enter', sceneTransition: 'wipe-diagonal', bgEffect: 'grain', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'tarjeta', label: 'Post Verificado', layout: 'social-verified', mode: 'card', category: 'Social',
      fg: '#14171f', secondary: '#4b5563', accent: '#1d9bf0', align: 'left',
      tint: ['#181c28', '#29223a'], scale: 0.92,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'slide-left', framing: 'framed-blur', cameraMotion: 'static', sceneTransition: 'none', bgEffect: 'particles', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'cita', label: 'Cita de Autor', layout: 'monument-quote', mode: 'quote', category: 'Lujo',
      fg: '#fffdf9', secondary: '#e6d7c3', accent: '#e5a970', align: 'center', italicHook: true,
      tint: ['#24191c', '#10131a'], scale: 1.04,
      defaults: { font: 'cormorant', bodyFont: 'sora', textMode: 'two-act', textEffect: 'clean', transition: 'fade-up', framing: 'ken-burns', cameraMotion: 'zoom-in-slow', sceneTransition: 'fade-black', bgEffect: 'light-leak', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'magazine', label: 'Portada Forbes', layout: 'magazine-cover', mode: 'magazine', category: 'Revista',
      fg: '#ffffff', secondary: '#e5e7eb', accent: '#ef5b44', align: 'left', upper: true,
      tint: ['#3d1914', '#0f1b26'], scale: 1.08,
      defaults: { font: 'bodoni', bodyFont: 'outfit', textMode: 'line-by-line', textEffect: 'clean', transition: 'wipe-right', framing: 'full', cameraMotion: 'pan-up', sceneTransition: 'curtain-open', bgEffect: 'vignette', colorGrade: 'vivid', position: 'bottom' }
    },
    {
      id: 'minimal', label: 'Kinfolk Minimal', layout: 'swiss-index', mode: 'minimal', category: 'Lujo',
      fg: '#faf9f6', secondary: '#cfd4dc', accent: '#e2ccb2', align: 'left', italicHook: true,
      tint: ['#181a1f', '#0a0b0e'], scale: 1.02,
      defaults: { font: 'instrument-serif', bodyFont: 'space-grotesk', textMode: 'two-act', textEffect: 'clean', transition: 'fade-down', framing: 'ken-burns', cameraMotion: 'zoom-out-slow', sceneTransition: 'fade-black', bgEffect: 'grain', colorGrade: 'noir', position: 'center' }
    },
    {
      id: 'neon', label: 'Cyber HUD Pro', layout: 'cyber-hud', mode: 'neon', category: 'Tech',
      fg: '#f6ffff', secondary: '#f5a8ff', accent: '#33f2ef', align: 'left',
      tint: ['#062033', '#2d113d'], scale: 0.98,
      defaults: { font: 'unbounded', bodyFont: 'jetbrains-mono', textMode: 'karaoke-color', textEffect: 'neon-glow', transition: 'glitch', framing: 'ken-burns', cameraMotion: 'dutch-drift', sceneTransition: 'flash-white', bgEffect: 'particles', colorGrade: 'cool-tech', position: 'center' }
    },
    {
      id: 'pastel', label: 'Seda & Marfil', layout: 'bento', mode: 'pastel', category: 'Suave',
      fg: '#211c2b', secondary: '#574c68', accent: '#c94c7c', align: 'center',
      tint: ['#f3d1dc', '#d8cdf2'], scale: 0.95,
      defaults: { font: 'fraunces', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'elastic', framing: 'framed-blur', cameraMotion: 'float-handheld', sceneTransition: 'blur-focus', bgEffect: 'particles', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'cuaderno', label: 'Atelier Journal', layout: 'journal', mode: 'paper', category: 'Educativo',
      fg: '#1e242b', secondary: '#8f3931', accent: '#b8443a', align: 'left',
      tint: ['#f5f0e3', '#fcf9f2'], scale: 0.96,
      defaults: { font: 'fraunces', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'wipe-left', framing: 'tilt-card', cameraMotion: 'static', sceneTransition: 'none', bgEffect: 'none', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'polaroid', label: 'Galería Polaroid', layout: 'polaroid-luxe', mode: 'polaroid', category: 'Social',
      fg: '#1b1d22', secondary: '#525866', accent: '#d94e3b', align: 'center',
      tint: ['#241e2c', '#12151e'], scale: 0.93,
      defaults: { font: 'dm-serif', bodyFont: 'outfit', textMode: 'block', textEffect: 'clean', transition: 'elastic', framing: 'polaroid', cameraMotion: 'float-handheld', sceneTransition: 'flash-white', bgEffect: 'grain', colorGrade: 'warm-cine', position: 'bottom' }
    },
    {
      id: 'monocromo', label: 'Noir de Autor', layout: 'vogue', mode: 'monocromo', category: 'Cine',
      fg: '#ffffff', secondary: '#d1d5db', accent: '#ffffff', align: 'center', italicHook: true,
      tint: ['#2b2b2b', '#0b0b0b'], scale: 1.03,
      defaults: { font: 'bodoni', bodyFont: 'sora', textMode: 'two-act', textEffect: 'clean', transition: 'tracking', framing: 'cinema-wide', cameraMotion: 'zoom-in-slow', sceneTransition: 'fade-black', bgEffect: 'grain', colorGrade: 'noir', position: 'center' }
    },
    {
      id: 'clasico', label: 'Obsidiana Studio', layout: 'swiss-index', mode: 'classic', category: 'Lujo',
      fg: '#ffffff', secondary: '#d8dee9', accent: '#f05a48', align: 'left',
      tint: ['#10151f', '#1b2230'], scale: 1.0,
      defaults: { font: 'bricolage', bodyFont: 'plus-jakarta', textMode: 'word', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'zoom-in-slow', sceneTransition: 'none', bgEffect: 'vignette', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'vibrante', label: 'Aura Gradiente', layout: 'viral', mode: 'vibrant', category: 'Creadores',
      fg: '#ffffff', secondary: '#fff5d6', accent: '#ffd84d', align: 'center',
      tint: ['#c82963', '#4921a6'], scale: 1.03,
      defaults: { font: 'syne', bodyFont: 'outfit', textMode: 'karaoke-pill', textEffect: 'clean', transition: 'bounce-up', framing: 'framed-blur', cameraMotion: 'pulse-zoom', sceneTransition: 'zoom-burst', bgEffect: 'particles', colorGrade: 'vivid', position: 'center' }
    },
    {
      id: 'solar', label: 'Solsticio Oro', layout: 'monument-quote', mode: 'solar', category: 'Lujo',
      fg: '#fffbf0', secondary: '#f7dfb9', accent: '#f4c152', align: 'center',
      tint: ['#7a3418', '#1f131a'], scale: 1.04,
      defaults: { font: 'dm-serif', bodyFont: 'plus-jakarta', textMode: 'word', textEffect: 'gradient-fill', transition: 'zoom-in', framing: 'full', cameraMotion: 'zoom-in-slow', sceneTransition: 'film-burn', bgEffect: 'light-leak', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'bosque', label: 'Botánica Emerald', layout: 'vogue', mode: 'bosque', category: 'Suave',
      fg: '#f4fbf5', secondary: '#cce3d1', accent: '#a8db81', align: 'left',
      tint: ['#103628', '#09171b'], scale: 1.0,
      defaults: { font: 'cormorant', bodyFont: 'sora', textMode: 'line-by-line', textEffect: 'clean', transition: 'fade-up', framing: 'ken-burns', cameraMotion: 'pan-right', sceneTransition: 'fade-black', bgEffect: 'particles', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'oceano', label: ' Atlántico Glass', layout: 'bento', mode: 'oceano', category: 'UI Lujo',
      fg: '#f0fbff', secondary: '#c5e8f7', accent: '#56e3dc', align: 'center',
      tint: ['#084f63', '#12153b'], scale: 0.97,
      defaults: { font: 'sora', bodyFont: 'plus-jakarta', textMode: 'karaoke-color', textEffect: 'clean', transition: 'wipe-up', framing: 'ken-burns', cameraMotion: 'float-handheld', sceneTransition: 'iris-circle', bgEffect: 'particles', colorGrade: 'cool-tech', position: 'center' }
    },
    {
      id: 'berry', label: 'Velvet Magenta', layout: 'viral', mode: 'berry', category: 'Creadores',
      fg: '#fff5fb', secondary: '#f5d5eb', accent: '#ff7ab8', align: 'center',
      tint: ['#5e173d', '#1f1135'], scale: 1.01,
      defaults: { font: 'outfit', bodyFont: 'plus-jakarta', textMode: 'karaoke-pill', textEffect: 'clean', transition: 'pop', framing: 'framed-blur', cameraMotion: 'pulse-zoom', sceneTransition: 'flash-white', bgEffect: 'pulse-beat', colorGrade: 'vivid', position: 'center' }
    },
    {
      id: 'ember', label: 'Impacto Condensado', layout: 'brutalist', mode: 'ember', category: 'Impacto',
      fg: '#fff7f0', secondary: '#f5d0b5', accent: '#ff6e38', align: 'left', upper: true,
      tint: ['#6b2410', '#170f16'], scale: 1.12,
      defaults: { font: 'oswald', bodyFont: 'space-grotesk', textMode: 'boxed-lines', textEffect: 'hard-shadow', transition: 'slide-right', framing: 'full', cameraMotion: 'whip-enter', sceneTransition: 'wipe-diagonal', bgEffect: 'vignette', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'terminal', label: ' Dev Console Pro', layout: 'cyber-hud', mode: 'terminal', category: 'Tech',
      fg: '#d4ffdc', secondary: '#a8f0b8', accent: '#5ef289', align: 'left',
      tint: ['#0c2619', '#050d09'], scale: 0.91,
      defaults: { font: 'jetbrains-mono', bodyFont: 'space-grotesk', textMode: 'typewriter', textEffect: 'neon-glow', transition: 'typewriter', framing: 'framed-blur', cameraMotion: 'static', sceneTransition: 'none', bgEffect: 'scanlines', colorGrade: 'cool-tech', position: 'center' }
    },
    {
      id: 'comic', label: 'Pop Art Studio', layout: 'sticker-pop', mode: 'comic', category: 'Impacto',
      fg: '#ffffff', secondary: '#fff5a8', accent: '#ffe033', align: 'center', upper: true,
      tint: ['#22449c', '#3d1e78'], scale: 1.08,
      defaults: { font: 'anton', bodyFont: 'outfit', textMode: 'boxed-lines', textEffect: 'outline', transition: 'stamp', framing: 'tilt-card', cameraMotion: 'pulse-zoom', sceneTransition: 'zoom-burst', bgEffect: 'pulse-beat', colorGrade: 'vivid', position: 'center' }
    },
    {
      id: 'outline', label: 'Arquitectura Línea', layout: 'magazine-cover', mode: 'outline', category: 'Revista',
      fg: '#ffffff', secondary: '#f5d5e6', accent: '#ff5997', align: 'left',
      tint: ['#311647', '#0d1321'], scale: 1.04,
      defaults: { font: 'syne', bodyFont: 'space-grotesk', textMode: 'two-act', textEffect: 'outline', transition: 'zoom-out', framing: 'ken-burns', cameraMotion: 'dutch-drift', sceneTransition: 'curtain-open', bgEffect: 'vignette', colorGrade: 'duotone', position: 'center' }
    },
    {
      id: 'retro', label: 'Analógico 70s', layout: 'cinema', mode: 'retro', category: 'Cine',
      fg: '#fff4dc', secondary: '#f2cb91', accent: '#f59252', align: 'center',
      tint: ['#753120', '#241729'], scale: 1.02,
      defaults: { font: 'righteous', bodyFont: 'plus-jakarta', textMode: 'karaoke-color', textEffect: 'hard-shadow', transition: 'drop-in', framing: 'framed-blur', cameraMotion: 'float-handheld', sceneTransition: 'film-burn', bgEffect: 'grain', colorGrade: 'retro-sepia', position: 'center' }
    },
    {
      id: 'vhs', label: 'Camcorder 98', layout: 'cyber-hud', mode: 'vhs', category: 'Tech',
      fg: '#ffffff', secondary: '#ccf7ff', accent: '#ff6bd6', align: 'left',
      tint: ['#172954', '#260e36'], scale: 0.99,
      defaults: { font: 'space-grotesk', bodyFont: 'jetbrains-mono', textMode: 'word', textEffect: 'pill-bg', transition: 'glitch', framing: 'full', cameraMotion: 'float-handheld', sceneTransition: 'flash-white', bgEffect: 'scanlines', colorGrade: 'retro-sepia', position: 'center' }
    },
    {
      id: 'duotono', label: 'Galería Duotono', layout: 'sticker-pop', mode: 'duotono', category: 'Revista',
      fg: '#fff9eb', secondary: '#f7d4ca', accent: '#f3c84c', align: 'center',
      tint: ['#8f2742', '#173763'], scale: 1.03,
      defaults: { font: 'dm-serif', bodyFont: 'sora', textMode: 'karaoke-color', textEffect: 'gradient-fill', transition: 'rotate-in', framing: 'ken-burns', cameraMotion: 'zoom-out-slow', sceneTransition: 'wipe-diagonal', bgEffect: 'grain', colorGrade: 'duotone', position: 'center' }
    },

    /* === 12 NUEVAS PLANTILLAS ESTILO CANVA PRO === */
    {
      id: 'collage-moda', label: 'Collage Moda Marrón/Azul', layout: 'collage-grid', mode: 'collage-moda', category: 'Canva Pro',
      fg: '#f8f2ea', secondary: '#dfd4c7', accent: '#d29c64', align: 'left', upper: true,
      tint: ['#3a281f', '#1c344d'], scale: 0.96,
      defaults: { font: 'oswald', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'ascend-mask', framing: 'collage-3', cameraMotion: 'pan-left', sceneTransition: 'curtain-open', bgEffect: 'grain', colorGrade: 'warm-cine', position: 'bottom' }
    },
    {
      id: 'verano-pop', label: 'Verano Multicolor Pop', layout: 'summer-wave', mode: 'verano-pop', category: 'Canva Pro',
      fg: '#ffffff', secondary: '#fff5d1', accent: '#ffcf48', align: 'center',
      tint: ['#ff576c', '#18b9d6'], scale: 1.02,
      defaults: { font: 'bricolage', bodyFont: 'outfit', textMode: 'karaoke-pill', textEffect: 'hard-shadow', transition: 'kinetic-pop', framing: 'framed-blur', cameraMotion: 'pulse-zoom', sceneTransition: 'iris-circle', bgEffect: 'confetti-pop', colorGrade: 'vivid', position: 'center' }
    },
    {
      id: 'aesthetic-play', label: 'Minimal Aesthetic Play', layout: 'player-minimal', mode: 'aesthetic-play', category: 'Canva Pro',
      fg: '#1a1c21', secondary: '#5c626e', accent: '#1a1c21', align: 'center',
      tint: ['#f8f7f3', '#eae7df'], scale: 0.91,
      defaults: { font: 'instrument-serif', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'cinema-fade', framing: 'framed-blur', cameraMotion: 'zoom-in-slow', sceneTransition: 'blur-focus', bgEffect: 'none', colorGrade: 'natural', position: 'bottom' }
    },
    {
      id: 'film-strip', label: 'Carrete 35mm Film', layout: 'film-strip', mode: 'film-strip', category: 'Canva Pro',
      fg: '#faf4e8', secondary: '#e0cfa9', accent: '#f08b49', align: 'center',
      tint: ['#171311', '#261c17'], scale: 0.94,
      defaults: { font: 'dm-serif', bodyFont: 'jetbrains-mono', textMode: 'two-act', textEffect: 'clean', transition: 'shift-blur', framing: 'framed-blur', cameraMotion: 'float-handheld', sceneTransition: 'film-burn', bgEffect: 'dust-scratches', colorGrade: 'retro-sepia', position: 'center' }
    },
    {
      id: 'scrapbook-cut', label: 'Scrapbook Collage Tape', layout: 'scrapbook', mode: 'scrapbook', category: 'Canva Pro',
      fg: '#211d1a', secondary: '#6b5748', accent: '#d15a3f', align: 'center',
      tint: ['#f4ede1', '#e8dfd0'], scale: 0.93,
      defaults: { font: 'fraunces', bodyFont: 'caveat', textMode: 'line-by-line', textEffect: 'clean', transition: 'wave-float', framing: 'tilt-card', cameraMotion: 'float-handheld', sceneTransition: 'slide-up-reveal', bgEffect: 'grain', colorGrade: 'warm-cine', position: 'bottom' }
    },
    {
      id: 'phone-mockup', label: 'Showcase Móvil 3D', layout: 'device-frame', mode: 'phone-mockup', category: 'Canva Pro',
      fg: '#f5f8ff', secondary: '#c9d7f0', accent: '#5be3b8', align: 'center',
      tint: ['#10182b', '#1c2a48'], scale: 0.92,
      defaults: { font: 'plus-jakarta', bodyFont: 'sora', textMode: 'line-by-line', textEffect: 'clean', transition: 'ascend-mask', framing: 'phone-mock', cameraMotion: 'zoom-in-slow', sceneTransition: 'zoom-burst', bgEffect: 'aura-glow', colorGrade: 'cool-tech', position: 'bottom' }
    },
    {
      id: 'gradient-aurora', label: 'Aurora Mesh Canva', layout: 'aurora-mesh', mode: 'aurora', category: 'Canva Pro',
      fg: '#ffffff', secondary: '#e4e8ff', accent: '#7df9ff', align: 'left',
      tint: ['#2d1b69', '#0f4c75'], scale: 1.0,
      defaults: { font: 'syne', bodyFont: 'plus-jakarta', textMode: 'two-act', textEffect: 'clean', transition: 'focus-zoom', framing: 'ken-burns', cameraMotion: 'dutch-drift', sceneTransition: 'blur-focus', bgEffect: 'prism-flare', colorGrade: 'vivid', position: 'center' }
    },
    {
      id: 'kinetic-marquee', label: 'Kinetic Marquee Hype', layout: 'marquee-tape', mode: 'marquee', category: 'Canva Pro',
      fg: '#ffffff', secondary: '#e7f5c8', accent: '#c9ff4d', align: 'left', upper: true,
      tint: ['#121417', '#1c2026'], scale: 1.08,
      defaults: { font: 'archivo-black', bodyFont: 'space-grotesk', textMode: 'boxed-lines', textEffect: 'hard-shadow', transition: 'skew-slide', framing: 'full', cameraMotion: 'whip-enter', sceneTransition: 'wipe-diagonal', bgEffect: 'grid-pulse', colorGrade: 'vivid', position: 'center' }
    },
    {
      id: 'arch-window', label: 'Arco Bohemio Editorial', layout: 'arch-frame', mode: 'arch', category: 'Canva Pro',
      fg: '#25201c', secondary: '#695b4e', accent: '#c46c49', align: 'center', italicHook: true,
      tint: ['#f2eadf', '#dfd4c4'], scale: 0.93,
      defaults: { font: 'cormorant', bodyFont: 'outfit', textMode: 'line-by-line', textEffect: 'clean', transition: 'cinema-fade', framing: 'arch', cameraMotion: 'zoom-out-slow', sceneTransition: 'iris-circle', bgEffect: 'bokeh-warm', colorGrade: 'warm-cine', position: 'bottom' }
    },
    {
      id: 'story-poll', label: 'Tarjeta Story Interactiva', layout: 'story-card', mode: 'story-card', category: 'Canva Pro',
      fg: '#17191f', secondary: '#4d5563', accent: '#ff4d79', align: 'center',
      tint: ['#2d153d', '#731d47'], scale: 0.92,
      defaults: { font: 'outfit', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'kinetic-pop', framing: 'framed-blur', cameraMotion: 'pulse-zoom', sceneTransition: 'flash-white', bgEffect: 'aura-glow', colorGrade: 'vivid', position: 'center' }
    },
    {
      id: 'split-diagonal', label: 'Corte Diagonal Dinámico', layout: 'diagonal-split', mode: 'diagonal', category: 'Canva Pro',
      fg: '#ffffff', secondary: '#d8e4f5', accent: '#ff5e3a', align: 'left', upper: true,
      tint: ['#0e1526', '#1e1026'], scale: 1.02,
      defaults: { font: 'bebas', bodyFont: 'plus-jakarta', textMode: 'two-act', textEffect: 'hard-shadow', transition: 'skew-slide', framing: 'split-top', cameraMotion: 'pan-right', sceneTransition: 'wipe-diagonal', bgEffect: 'prism-flare', colorGrade: 'vivid', position: 'bottom' }
    },
    {
      id: 'luxury-lookbook', label: 'Lookbook Pasarela', layout: 'collage-grid', mode: 'lookbook', category: 'Canva Pro',
      fg: '#faf8f5', secondary: '#d8d2c7', accent: '#e5c17b', align: 'left', italicHook: true,
      tint: ['#141416', '#211d19'], scale: 0.98,
      defaults: { font: 'bodoni', bodyFont: 'sora', textMode: 'two-act', textEffect: 'clean', transition: 'split-reveal', framing: 'collage-3', cameraMotion: 'zoom-in-slow', sceneTransition: 'curtain-open', bgEffect: 'bokeh-warm', colorGrade: 'noir', position: 'bottom' }
    },

    /* === 4 PLANTILLAS DE LETRAS LIMPIAS (VIDEO SIMPLE + DETALLE EN TIPOGRAFÍA) === */
    {
      id: 'beauty-script', label: 'Beauty Serif & Script', layout: 'beauty-script', mode: 'beauty-script', category: 'Letras Limpias',
      fg: '#ffffff', secondary: '#f4c7d6', accent: '#f2b8cc', align: 'center', upper: true,
      tint: ['#2a2224', '#161316'], scale: 1.08,
      defaults: { font: 'italiana', bodyFont: 'allura', textMode: 'script-overlap', textEffect: 'soft-halo', transition: 'cinema-fade', framing: 'full', cameraMotion: 'zoom-in-slow', sceneTransition: 'fade-black', bgEffect: 'vignette', colorGrade: 'warm-cine', position: 'top' }
    },
    {
      id: 'script-serif-clean', label: 'Caligrafía & Serif Fina', layout: 'script-serif-clean', mode: 'script-serif-clean', category: 'Letras Limpias',
      fg: '#ffffff', secondary: '#f3f1ed', accent: '#e7d7c1', align: 'center',
      tint: ['#1d1c1b', '#101012'], scale: 1.12,
      defaults: { font: 'alex-brush', bodyFont: 'italiana', textMode: 'script-overlap', textEffect: 'soft-halo', transition: 'ascend-mask', framing: 'full', cameraMotion: 'float-handheld', sceneTransition: 'blur-focus', bgEffect: 'none', colorGrade: 'natural', position: 'top' }
    },
    {
      id: 'signature-minimal', label: 'Firma Minimalista Pro', layout: 'signature-minimal', mode: 'signature-minimal', category: 'Letras Limpias',
      fg: '#ffffff', secondary: '#e8e2d8', accent: '#e5c17b', align: 'center',
      tint: ['#181715', '#0e0f12'], scale: 1.05,
      defaults: { font: 'great-vibes', bodyFont: 'marcellus', textMode: 'letter-by-letter', textEffect: 'gold-foil', transition: 'focus-zoom', framing: 'full', cameraMotion: 'zoom-out-slow', sceneTransition: 'fade-black', bgEffect: 'bokeh-warm', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'kinetic-clean', label: 'Tipografía Cinética Pura', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Letras Limpias',
      fg: '#ffffff', secondary: '#e4e8f0', accent: '#ffe066', align: 'center',
      tint: ['#12151c', '#0b0d12'], scale: 1.04,
      defaults: { font: 'poiret-one', bodyFont: 'tenor-sans', textMode: 'letter-by-letter', textEffect: 'soft-halo', transition: 'wave-float', framing: 'full', cameraMotion: 'pan-up', sceneTransition: 'blur-focus', bgEffect: 'none', colorGrade: 'natural', position: 'center' }
    },
    /* Simples: sin efectos, sin movimiento, sin filtro. Filtros: lo mismo, con un filtro de color de las fotos. */
    {
      id: 'simple-limpio', label: 'Simple · Limpio', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Simple', isZeroBase: true,
      fg: '#ffffff', secondary: '#eef1f6', accent: '#ffffff', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 1.0,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'none', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', clipTransition: 'none', textSfx: 'none', clipSfx: 'none', bgEffect: 'none', shade: 0, colorGrade: 'none', progressBar: false, autoContrast: false, position: 'center' }
    },
    {
      id: 'simple-abajo', label: 'Simple · Texto abajo', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Simple',
      fg: '#ffffff', secondary: '#eef1f6', accent: '#ffffff', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 0.94,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', bgEffect: 'none', shade: 0.22, colorGrade: 'none', position: 'bottom' }
    },
    {
      id: 'simple-arriba', label: 'Simple · Texto arriba', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Simple',
      fg: '#ffffff', secondary: '#eef1f6', accent: '#ffffff', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 0.94,
      defaults: { font: 'outfit', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', bgEffect: 'none', shade: 0.22, colorGrade: 'none', position: 'top' }
    },
    {
      id: 'filtro-mejorada', label: 'Filtro · Mejorada', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Filtros',
      fg: '#ffffff', secondary: '#eef1f6', accent: '#fde68a', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 1.0,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', bgEffect: 'none', shade: 0.22, colorGrade: 'f-mejorada', position: 'center' }
    },
    {
      id: 'filtro-calido', label: 'Filtro · Cálido', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Filtros',
      fg: '#ffffff', secondary: '#eef1f6', accent: '#fbbf77', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 1.0,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', bgEffect: 'none', shade: 0.22, colorGrade: 'f-calido', position: 'center' }
    },
    {
      id: 'filtro-frio', label: 'Filtro · Frío', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Filtros',
      fg: '#ffffff', secondary: '#eef1f6', accent: '#93c5fd', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 1.0,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', bgEffect: 'none', shade: 0.22, colorGrade: 'f-frio', position: 'center' }
    },
    {
      id: 'filtro-vivido', label: 'Filtro · Vívido', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Filtros',
      fg: '#ffffff', secondary: '#eef1f6', accent: '#f472b6', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 1.0,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', bgEffect: 'none', shade: 0.22, colorGrade: 'f-vivido', position: 'center' }
    },
    {
      id: 'filtro-suave', label: 'Filtro · Suave', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Filtros',
      fg: '#ffffff', secondary: '#eef1f6', accent: '#f5d0c5', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 1.0,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', bgEffect: 'none', shade: 0.22, colorGrade: 'f-suave', position: 'center' }
    },
    {
      id: 'filtro-cine', label: 'Filtro · Cine', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Filtros',
      fg: '#ffffff', secondary: '#eef1f6', accent: '#fcd34d', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 1.0,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', bgEffect: 'none', shade: 0.22, colorGrade: 'f-cine', position: 'center' }
    },
    {
      id: 'filtro-vintage', label: 'Filtro · Vintage', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Filtros',
      fg: '#ffffff', secondary: '#eef1f6', accent: '#e7c9a0', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 1.0,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', bgEffect: 'none', shade: 0.22, colorGrade: 'f-vintage', position: 'center' }
    },
    {
      id: 'filtro-luminoso', label: 'Filtro · Luminoso', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Filtros',
      fg: '#ffffff', secondary: '#eef1f6', accent: '#fef3c7', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 1.0,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', bgEffect: 'none', shade: 0.22, colorGrade: 'f-luminoso', position: 'center' }
    },
    {
      id: 'filtro-bn', label: 'Filtro · Blanco y negro', layout: 'kinetic-clean', mode: 'kinetic-clean', category: 'Filtros',
      fg: '#ffffff', secondary: '#eef1f6', accent: '#e5e7eb', align: 'center',
      tint: ['#111318', '#0a0b0f'], scale: 1.0,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'fade-up', framing: 'full', cameraMotion: 'still', sceneTransition: 'none', bgEffect: 'none', shade: 0.22, colorGrade: 'f-bn', position: 'center' }
    }
  ];

  // 20 variantes listas para redes: combinan arquitecturas existentes con
  // paletas, tipografías y ritmos distintos para atraer y convertir.
  const extraTemplateVariants = [
    ['hook-neon', 'Hook Neón Magnético', '#f8ffff', '#4bf4e8', '#10132b', 'bebas', 'Creadores'],
    ['lead-coral', 'Oferta Coral Directa', '#fff9f0', '#ff765e', '#301820', 'outfit', 'Negocios'],
    ['client-proof', 'Prueba Social Premium', '#fffdf8', '#d3ad68', '#17221e', 'playfair', 'Negocios'],
    ['myth-buster', 'Mito vs Realidad', '#ffffff', '#a5f36b', '#172217', 'syne', 'Educación'],
    ['mini-tutorial', 'Tutorial en 3 Pasos', '#f9fbff', '#70b7ff', '#111e36', 'plus-jakarta', 'Educación'],
    ['before-after', 'Antes y Después', '#fff8f2', '#ff9872', '#2a1830', 'montserrat', 'Creadores'],
    ['founder-story', 'Historia de Fundador', '#fffaf0', '#d7bd91', '#25201b', 'cormorant', 'Editorial'],
    ['product-drop', 'Lanzamiento de Producto', '#ffffff', '#f8db40', '#17181e', 'anton', 'Negocios'],
    ['faq-fast', 'FAQ al Instante', '#f7f8ff', '#bd9aff', '#211939', 'outfit', 'Educación'],
    ['checklist-save', 'Checklist para Guardar', '#ffffff', '#49d6a7', '#102c2c', 'sora', 'Educación'],
    ['price-breakdown', 'Precio sin Misterio', '#fffaf4', '#f3a45b', '#2b1c17', 'syne', 'Negocios'],
    ['day-in-life', 'Un Día en 15 Segundos', '#fffdf8', '#f4a6be', '#33232c', 'playfair', 'Lifestyle'],
    ['hot-take', 'Opinión que Detiene el Scroll', '#ffffff', '#ff5d70', '#29151d', 'bebas', 'Creadores'],
    ['quick-win', 'Resultado Rápido', '#f5fffd', '#4de2cb', '#102526', 'unbounded', 'Negocios'],
    ['behind-scenes', 'Detrás de Cámara', '#fff8ed', '#eabf75', '#25201d', 'cormorant', 'Lifestyle'],
    ['service-menu', 'Servicios Claros', '#ffffff', '#70a7ff', '#131c34', 'plus-jakarta', 'Negocios'],
    ['mistake-fix', 'Error y Solución', '#fff9f4', '#ff826b', '#29191c', 'anton', 'Educación'],
    ['community-poll', 'Pregunta para la Comunidad', '#fffdf6', '#ffc857', '#26202e', 'outfit', 'Creadores'],
    ['testimonial-quote', 'Testimonio que Convence', '#fffdf8', '#8ed4a6', '#15251e', 'playfair', 'Negocios'],
    ['cta-dm', 'CTA Escríbeme por DM', '#ffffff', '#c19cff', '#201634', 'syne', 'Negocios'],
    ['motion-glass', 'Motion Glass · Capas suaves', '#f8fbff', '#8b5cf6', '#10152f', 'sora', 'Tech e IA'],
    ['emoji-3d-pop', 'Emoji 3D · Pop social', '#ffffff', '#38bdf8', '#111827', 'outfit', 'Creadores'],
    ['laser-editorial', 'Laser Editorial · Corte moderno', '#ffffff', '#f43f5e', '#180d24', 'space-grotesk', 'Creadores'],
    ['bento-conversion', 'Bento · Conversión clara', '#f8fafc', '#22c55e', '#10221d', 'plus-jakarta', 'Negocios'],
    ['creator-cinema', 'Creator Cinema · Historia real', '#fffaf0', '#f59e0b', '#211a13', 'dm-serif', 'Storytelling']
  ];
  const variantLayouts = ['viral', 'bento', 'split-sheet', 'cinema', 'social-verified', 'journal', 'magazine-cover', 'story-card'];
  // Estas arquitecturas dibujan una tarjeta BLANCA: el texto tiene que ser oscuro
  // (igual que "Post Verificado"), si no queda blanco sobre blanco e ilegible.
  const lightCardLayouts = ['social-verified', 'journal', 'story-card'];
  extraTemplateVariants.forEach(([id, label, fg, accent, tint, font, category], index) => {
    const base = templates[index % templates.length];
    const layout = variantLayouts[index % variantLayouts.length];
    const onLightCard = lightCardLayouts.includes(layout);
    templates.push({
      ...base, id, label, category,
      fg: onLightCard ? '#14171f' : fg,
      accent,
      secondary: onLightCard ? '#4b5563' : '#f3eee7',
      tint: [tint, '#111827'],
      layout: variantLayouts[index % variantLayouts.length], mode: 'editorial', scale: 1 + (index % 3) * 0.04,
      defaults: { ...base.defaults, font, bodyFont: 'plus-jakarta', position: index % 2 ? 'bottom' : 'center' }
    });
  });

  const transitions = [
    ['none', 'Sin animación (directo)'],
    ['fade-up', 'Elevación suave'],
    ['fade-down', 'Descenso editorial'],
    ['slide-left', 'Entrada lateral izquierda'],
    ['slide-right', 'Entrada lateral derecha'],
    ['zoom-in', 'Impulso óptico'],
    ['zoom-out', 'Plano abierto suave'],
    ['pop', 'Pop dinámico'],
    ['bounce-up', 'Rebote calibrado'],
    ['rotate-in', 'Giro sutil'],
    ['flip-horizontal', 'Rotación eje Y'],
    ['flip-vertical', 'Rotación eje X'],
    ['blur-in', 'Enfoque de lente'],
    ['wipe-left', 'Revelado lineal izq.'],
    ['wipe-right', 'Revelado lineal der.'],
    ['wipe-up', 'Cortina ascendente'],
    ['wipe-down', 'Cortina descendente'],
    ['glitch', 'Distorsión RGB'],
    ['neon-pulse', 'Destello neón'],
    ['typewriter', 'Escritura progresiva'],
    ['drop-in', 'Caída limpia'],
    ['elastic', 'Resorte fino'],
    ['tracking', 'Contracción tipográfica'],
    ['mask-center', 'Apertura simétrica'],
    ['swing', 'Péndulo suave'],
    ['stamp', 'Sello editorial'],
    ['ascend-mask', 'Ascenso desde máscara (Canva)'],
    ['shift-blur', 'Deslizamiento con blur'],
    ['kinetic-pop', 'Pop cinético escalonado'],
    ['wave-float', 'Ola flotante orgánica'],
    ['split-reveal', 'Apertura vertical centro'],
    ['skew-slide', 'Entrada inclinada veloz'],
    ['focus-zoom', 'Enfoque + Zoom cinematográfico'],
    ['type-bounce', 'Rebote elástico vertical'],
    ['cinema-fade', 'Fundido lento de cine'],
    ['neon-flicker', 'Parpadeo eléctrico']
  ].map(([id, label]) => ({ id, label }));

  /* Secuencia curada que alterna Letras Limpias, Canva Pro, variantes de conversión y arquitecturas clásicas */
  const varietySequence = [
    'beauty-script', 'hook-neon', 'collage-moda', 'mini-tutorial', 'verano-pop',
    'editorial', 'lead-coral', 'kinetic-marquee', 'cristal', 'myth-buster',
    'tiktok', 'film-strip', 'before-after', 'split', 'arch-window',
    'cine', 'product-drop', 'poster', 'phone-mockup', 'checklist-save',
    'tarjeta', 'gradient-aurora', 'hot-take', 'cita', 'story-poll',
    'magazine', 'scrapbook-cut', 'quick-win', 'minimal', 'split-diagonal',
    'neon', 'luxury-lookbook', 'faq-fast', 'pastel', 'cuaderno',
    'polaroid', 'client-proof', 'monocromo', 'vibrante', 'cta-dm',
    'clasico', 'solar', 'oceano', 'ember', 'bosque',
    'comic', 'terminal', 'berry', 'outline', 'retro',
    'duotono', 'vhs', 'script-serif-clean', 'signature-minimal', 'kinetic-clean',
    'aesthetic-play', 'founder-story', 'price-breakdown', 'day-in-life', 'behind-scenes',
    'service-menu', 'mistake-fix', 'community-poll', 'testimonial-quote'
  ];

  const STYLE_PROFILE_POOLS = {
    'impacto-viral': ['tiktok', 'kinetic-marquee', 'poster', 'ember', 'comic', 'hook-neon', 'hot-take', 'mistake-fix'],
    'editorial-lujo': ['editorial', 'cita', 'minimal', 'monocromo', 'beauty-script', 'script-serif-clean', 'signature-minimal', 'luxury-lookbook', 'founder-story'],
    'canva-dinamico': ['collage-moda', 'verano-pop', 'split-diagonal', 'story-poll', 'gradient-aurora', 'scrapbook-cut', 'arch-window', 'before-after', 'community-poll'],
    'educativo-estructurado': ['cristal', 'split', 'cuaderno', 'tarjeta', 'phone-mockup', 'mini-tutorial', 'myth-buster', 'checklist-save', 'faq-fast'],
    'cine-storytelling': ['cine', 'film-strip', 'polaroid', 'retro', 'solar', 'bosque', 'day-in-life', 'behind-scenes'],
    'tech-futuro': ['neon', 'terminal', 'vhs', 'oceano', 'quick-win', 'vibrante'],
    'ks-alto-impacto': ['editorial', 'tiktok', 'kinetic-marquee', 'gradient-aurora', 'split-diagonal'],
    'limpio-organico': ['kinetic-clean', 'aesthetic-play', 'filtro-cine', 'filtro-vivido', 'filtro-calido', 'filtro-luminoso', 'simple-limpio', 'simple-abajo']
  };

  const paletteCycle = palettes.filter(p => p.id !== 'auto').map(p => p.id);

  function curatedConfigForIndex(index, seed = 0, allowedStyles = null) {
    // Las plantillas bloqueadas o eliminadas nunca se usan en la generación automática.
    // Las creadas por vos entran en la rotación junto con la secuencia curada.
    const usable = id => templates.some(t => t.id === id) && !blockedIds.has(id);
    const customIds = templates.filter(t => t.customCreated).map(t => t.id);
    const pool = Array.isArray(allowedStyles) && allowedStyles.length
      ? allowedStyles.filter(usable)
      : [...varietySequence, ...customIds].filter(usable);
    const activePool = pool.length ? pool : varietySequence.filter(usable).concat(varietySequence).slice(0, varietySequence.length);

    const step = (index + seed * 3) % activePool.length;
    const styleId = activePool[step];
    const tpl = templateById[styleId] || templates[0];
    const d = tpl.defaults || {};

    const altTransitions = ['ascend-mask', 'fade-up', 'kinetic-pop', 'mask-center', 'shift-blur', 'focus-zoom', 'skew-slide', 'wipe-right', 'elastic'];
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
      // Si la guardaste con estos valores, se respetan
      ...(d.palette ? { palette: d.palette } : {})
    };
  }

  /**
   * Elige la configuración visual óptima combinando la recomendación editorial del guion
   * (suggestedTemplate / visualStyle) con la rotación curada, respetando bloqueos y favoritas.
   */
  function configForScript(script = null, index = 0, seed = 0, allowedStyles = null) {
    const usable = id => templates.some(t => t.id === id) && !blockedIds.has(id);
    const hasAllowed = Array.isArray(allowedStyles) && allowedStyles.length > 0;
    const isAllowed = id => usable(id) && (!hasAllowed || allowedStyles.includes(id));

    let chosenId = '';
    const suggested = String(script?.suggestedTemplate || '').trim();
    if (suggested && isAllowed(suggested)) {
      chosenId = suggested;
    } else if (script?.visualStyle && STYLE_PROFILE_POOLS[script.visualStyle]) {
      const stylePool = STYLE_PROFILE_POOLS[script.visualStyle].filter(isAllowed);
      if (stylePool.length) {
        chosenId = stylePool[Math.abs(index + seed * 3) % stylePool.length];
      }
    }

    if (!chosenId) {
      return curatedConfigForIndex(index, seed, allowedStyles);
    }

    const tpl = templateById[chosenId] || templates[0];
    const d = tpl.defaults || {};
    const sfxPool = ['whoosh-fast', 'pop-triple', 'bubble-pop', 'chime', 'ui-click', 'sparkle-rise'];
    const clipTxPool = ['zoom-in', 'whip-pan', 'slide-left', 'flash-white', 'circle-reveal', 'wipe-diagonal', 'crossfade'];
    const textSfx = d.textSfx || (Array.isArray(script?.suggestedSfx) && script.suggestedSfx[0]) || sfxPool[Math.abs(index + seed) % sfxPool.length];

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
  // Arquitecturas (diseños base) disponibles para crear plantillas desde cero
  const layouts = [...new Set(templates.map(t => t.layout).filter(Boolean))];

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

  /** Elimina una plantilla: las tuyas se borran; las originales se ocultan (se pueden restaurar). */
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

  /** Vuelve a mostrar las plantillas originales ocultas (requiere recargar la Fábrica). */
  function restoreDeletedTemplates() {
    deletedIds.clear();
    writeSet(DELETED_KEY, deletedIds);
    notifyLibraryChanged();
  }

  /** Quita los cambios hechos a una plantilla original y la deja como venía. */
  function resetTemplate(id) {
    try {
      const prev = JSON.parse(localStorage.getItem(CUSTOM_TPL_KEY) || '[]');
      localStorage.setItem(CUSTOM_TPL_KEY, JSON.stringify((Array.isArray(prev) ? prev : []).filter(x => x && x.id !== id)));
    } catch {}
    notifyLibraryChanged();
  }

  /** Biblioteca completa (para guardarla en el servidor y tenerla igual en la PC y en la nube). */
  function exportLibrary() {
    let custom = [];
    try { custom = JSON.parse(localStorage.getItem(CUSTOM_TPL_KEY) || '[]'); } catch {}
    return { customTemplates: Array.isArray(custom) ? custom : [], blocked: [...blockedIds], deleted: [...deletedIds] };
  }
  /** Carga la biblioteca guardada en el servidor. Devuelve true si cambió algo (recargar para aplicar). */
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
    fontById: Object.fromEntries(fonts.map(x => [x.id, x])),
    templateById,
    transitionById: Object.fromEntries(transitions.map(x => [x.id, x])),
    textModeById: Object.fromEntries(textModes.map(x => [x.id, x])),
    textEffectById: Object.fromEntries(textEffects.map(x => [x.id, x])),
    videoFramingById: Object.fromEntries(videoFramings.map(x => [x.id, x])),
    cameraMotionById: Object.fromEntries(cameraMotions.map(x => [x.id, x])),
    sceneTransitionById: Object.fromEntries(sceneTransitions.map(x => [x.id, x])),
    clipTransitionById: Object.fromEntries(clipTransitions.map(x => [x.id, x])),
    transitionSoundById: Object.fromEntries(transitionSounds.map(x => [x.id, x])),
    bgEffectById: Object.fromEntries(bgEffects.map(x => [x.id, x])),
    colorGradeById: Object.fromEntries(colorGrades.map(x => [x.id, x])),
    paletteById: Object.fromEntries(palettes.map(x => [x.id, x]))
  });
})();
