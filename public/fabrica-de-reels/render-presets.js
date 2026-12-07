/* Presets visuales Pro para Fábrica de Reels:
 * Tipografías editoriales y display (Google Fonts + respaldo local),
 * parejas tipográficas, 28 plantillas con arquitecturas distintas,
 * modos de texto, acabados, encuadres, paletas y secuenciador con soporte de favoritas.
 */
(() => {
  const fonts = [
    ['playfair', 'Playfair Display (Editorial Serif)', '"Playfair Display","Noto Serif",Georgia,serif'],
    ['cormorant', 'Cormorant Garamond (Alta Costura)', '"Cormorant Garamond",P052,Georgia,serif'],
    ['cinzel', 'Cinzel (Cine Monumental)', 'Cinzel,"URW Bookman",Georgia,serif'],
    ['bodoni', 'Bodoni Moda (Revista Lujo)', '"Bodoni Moda",C059,"Noto Serif",serif'],
    ['instrument-serif', 'Instrument Serif (Minimal Arte)', '"Instrument Serif","Playfair Display",Georgia,serif'],
    ['dm-serif', 'DM Serif Display ( Portada )', '"DM Serif Display",Caladea,Georgia,serif'],
    ['fraunces', 'Fraunces (Editorial Cálida)', 'Fraunces,"Bitstream Charter",Georgia,serif'],
    ['bebas', 'Bebas Neue (Póster Impacto)', '"Bebas Neue","Nimbus Sans Narrow",Impact,sans-serif'],
    ['anton', 'Anton (Brutalista Bold)', 'Anton,Impact,"Arial Black",sans-serif'],
    ['syne', 'Syne (Agencia Creativa)', 'Syne,"URW Gothic",sans-serif'],
    ['unbounded', 'Unbounded (Futurista)', 'Unbounded,"URW Gothic",sans-serif'],
    ['bricolage', 'Bricolage Grotesque (Expresiva)', '"Bricolage Grotesque","Open Sans",sans-serif'],
    ['archivo-black', 'Archivo Black (Titular Viral)', '"Archivo Black",Impact,sans-serif'],
    ['oswald', 'Oswald (Condensada Pro)', 'Oswald,"Nimbus Sans Narrow",sans-serif'],
    ['plus-jakarta', 'Plus Jakarta Sans (UI Premium)', '"Plus Jakarta Sans","Open Sans",sans-serif'],
    ['space-grotesk', 'Space Grotesk (Suiza Tech)', '"Space Grotesk",Cantarell,sans-serif'],
    ['sora', 'Sora (Fintech Minimal)', 'Sora,"Noto Sans",sans-serif'],
    ['outfit', 'Outfit (Geométrica Limpia)', 'Outfit,"URW Gothic",sans-serif'],
    ['montserrat', 'Montserrat (Creadores Pro)', 'Montserrat,"Open Sans",sans-serif'],
    ['righteous', 'Righteous (Retro Display)', 'Righteous,Comfortaa,sans-serif'],
    ['caveat', 'Caveat (Manuscrita Firma)', 'Caveat,Z003,cursive'],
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
    { id: 'hard-shadow', label: 'Relieve 3D nítido' },
    { id: 'outline', label: 'Contorno contrastado' },
    { id: 'neon-glow', label: 'Halo luminoso' },
    { id: 'pill-bg', label: 'Cinta translúcida por renglón' },
    { id: 'gradient-fill', label: 'Degradado metálico en gancho' }
  ];

  const videoFramings = [
    { id: 'full', label: 'Pantalla completa 9:16' },
    { id: 'ken-burns', label: 'Zoom suave de cámara (Ken Burns)' },
    { id: 'framed-blur', label: 'Ventana de galería sobre blur' },
    { id: 'split-top', label: 'Mitad superior video + ficha editorial' },
    { id: 'cinema-wide', label: 'Anamórfico cine con barras' },
    { id: 'tilt-card', label: 'Marco inclinado de estudio' }
  ];

  const bgEffects = [
    { id: 'none', label: 'Limpio minimal' },
    { id: 'particles', label: 'Polvo de luz / Bokeh' },
    { id: 'grain', label: 'Textura fílmica 35mm' },
    { id: 'vignette', label: 'Viñeta profunda de estudio' },
    { id: 'scanlines', label: 'Trama analógica fina' },
    { id: 'light-leak', label: 'Reflejo cálido de lente' },
    { id: 'pulse-beat', label: 'Respiración lumínica' }
  ];

  const colorGrades = [
    { id: 'natural', label: 'Natural balanceado' },
    { id: 'vivid', label: 'Editorial vibrante' },
    { id: 'warm-cine', label: 'Oro cálido de cine' },
    { id: 'cool-tech', label: 'Cobalto frío' },
    { id: 'noir', label: 'Blanco y negro de autor' },
    { id: 'retro-sepia', label: 'Analógico cálido' },
    { id: 'duotone', label: 'Bañado duotono' }
  ];

  const palettes = [
    { id: 'auto', label: 'Paleta curada de la plantilla' },
    { id: 'champagne-noir', label: 'Champagne & Obsidiana', fg: '#fbf8f3', secondary: '#dcd2c0', accent: '#d8b26e', tint: ['#121110', '#1d1814'] },
    { id: 'ivory-espresso', label: 'Marfil & Espresso Lujo', fg: '#1d1916', secondary: '#574d44', accent: '#9e5a3c', tint: ['#f5efe6', '#e8dfd1'], lightCard: true },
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

  /* 28 plantillas con arquitecturas estructurales diferenciadas (layout):
   * vogue, bento, viral, brutalist, split-sheet, cinema, social-verified,
   * cyber-hud, monument-quote, journal, magazine-cover, polaroid-luxe, swiss-index, sticker-pop
   */
  const templates = [
    {
      id: 'editorial', label: 'Vogue Editorial', layout: 'vogue', mode: 'editorial', category: 'Lujo',
      fg: '#fbf7f0', secondary: '#dfd2bc', accent: '#d8b26e', align: 'left',
      tint: ['#1c1613', '#0d1016'], scale: 1.06, italicHook: true,
      defaults: { font: 'playfair', bodyFont: 'plus-jakarta', textMode: 'two-act', textEffect: 'clean', transition: 'fade-up', framing: 'ken-burns', bgEffect: 'vignette', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'cristal', label: 'Bento Glass Pro', layout: 'bento', mode: 'cristal', category: 'UI Lujo',
      fg: '#f7fbff', secondary: '#cedef2', accent: '#7cc4ff', align: 'left',
      tint: ['#16293d', '#0f1629'], scale: 0.96,
      defaults: { font: 'plus-jakarta', bodyFont: 'sora', textMode: 'line-by-line', textEffect: 'clean', transition: 'mask-center', framing: 'framed-blur', bgEffect: 'particles', colorGrade: 'cool-tech', position: 'center' }
    },
    {
      id: 'tiktok', label: 'Creator Viral Pro', layout: 'viral', mode: 'subtitle', category: 'Creadores',
      fg: '#ffffff', secondary: '#f4f6f8', accent: '#ffe44d', align: 'center',
      tint: ['#111319', '#1d1b29'], scale: 1.0,
      defaults: { font: 'montserrat', bodyFont: 'plus-jakarta', textMode: 'karaoke-pill', textEffect: 'hard-shadow', transition: 'pop', framing: 'full', bgEffect: 'vignette', colorGrade: 'vivid', position: 'bottom' }
    },
    {
      id: 'split', label: 'Split Editorial', layout: 'split-sheet', mode: 'split', category: 'Revista',
      fg: '#f8fafc', secondary: '#cbd5e1', accent: '#5eead4', align: 'left',
      tint: ['#0f172a', '#090d16'], scale: 0.96,
      defaults: { font: 'syne', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'wipe-up', framing: 'split-top', bgEffect: 'none', colorGrade: 'natural', position: 'bottom' }
    },
    {
      id: 'cine', label: 'A24 Cinema 35mm', layout: 'cinema', mode: 'cinema', category: 'Cine',
      fg: '#fcfaf5', secondary: '#f3dd99', accent: '#e5c17b', align: 'center',
      tint: ['#0d181f', '#24141b'], scale: 0.95,
      defaults: { font: 'cinzel', bodyFont: 'cormorant', textMode: 'line-by-line', textEffect: 'outline', transition: 'blur-in', framing: 'cinema-wide', bgEffect: 'grain', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'poster', label: 'Póster Suizo', layout: 'brutalist', mode: 'poster', category: 'Impacto',
      fg: '#ffffff', secondary: '#e8eaed', accent: '#f5df4d', align: 'left', upper: true,
      tint: ['#1d1210', '#0c0d10'], scale: 1.18,
      defaults: { font: 'bebas', bodyFont: 'space-grotesk', textMode: 'two-act', textEffect: 'hard-shadow', transition: 'stamp', framing: 'ken-burns', bgEffect: 'grain', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'tarjeta', label: 'Post Verificado', layout: 'social-verified', mode: 'card', category: 'Social',
      fg: '#14171f', secondary: '#4b5563', accent: '#1d9bf0', align: 'left',
      tint: ['#181c28', '#29223a'], scale: 0.92,
      defaults: { font: 'plus-jakarta', bodyFont: 'plus-jakarta', textMode: 'block', textEffect: 'clean', transition: 'slide-left', framing: 'framed-blur', bgEffect: 'particles', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'cita', label: 'Cita de Autor', layout: 'monument-quote', mode: 'quote', category: 'Lujo',
      fg: '#fffdf9', secondary: '#e6d7c3', accent: '#e5a970', align: 'center', italicHook: true,
      tint: ['#24191c', '#10131a'], scale: 1.04,
      defaults: { font: 'cormorant', bodyFont: 'sora', textMode: 'two-act', textEffect: 'clean', transition: 'fade-up', framing: 'ken-burns', bgEffect: 'light-leak', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'magazine', label: 'Portada Forbes', layout: 'magazine-cover', mode: 'magazine', category: 'Revista',
      fg: '#ffffff', secondary: '#e5e7eb', accent: '#ef5b44', align: 'left', upper: true,
      tint: ['#3d1914', '#0f1b26'], scale: 1.08,
      defaults: { font: 'bodoni', bodyFont: 'outfit', textMode: 'line-by-line', textEffect: 'clean', transition: 'wipe-right', framing: 'full', bgEffect: 'vignette', colorGrade: 'vivid', position: 'bottom' }
    },
    {
      id: 'minimal', label: 'Kinfolk Minimal', layout: 'swiss-index', mode: 'minimal', category: 'Lujo',
      fg: '#faf9f6', secondary: '#cfd4dc', accent: '#e2ccb2', align: 'left', italicHook: true,
      tint: ['#181a1f', '#0a0b0e'], scale: 1.02,
      defaults: { font: 'instrument-serif', bodyFont: 'space-grotesk', textMode: 'two-act', textEffect: 'clean', transition: 'fade-down', framing: 'ken-burns', bgEffect: 'grain', colorGrade: 'noir', position: 'center' }
    },
    {
      id: 'neon', label: 'Cyber HUD Pro', layout: 'cyber-hud', mode: 'neon', category: 'Tech',
      fg: '#f6ffff', secondary: '#f5a8ff', accent: '#33f2ef', align: 'left',
      tint: ['#062033', '#2d113d'], scale: 0.98,
      defaults: { font: 'unbounded', bodyFont: 'jetbrains-mono', textMode: 'karaoke-color', textEffect: 'neon-glow', transition: 'glitch', framing: 'ken-burns', bgEffect: 'particles', colorGrade: 'cool-tech', position: 'center' }
    },
    {
      id: 'pastel', label: 'Seda & Marfil', layout: 'bento', mode: 'pastel', category: 'Suave',
      fg: '#211c2b', secondary: '#574c68', accent: '#c94c7c', align: 'center',
      tint: ['#f3d1dc', '#d8cdf2'], scale: 0.95,
      defaults: { font: 'fraunces', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'elastic', framing: 'framed-blur', bgEffect: 'particles', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'cuaderno', label: 'Atelier Journal', layout: 'journal', mode: 'paper', category: 'Educativo',
      fg: '#1e242b', secondary: '#8f3931', accent: '#b8443a', align: 'left',
      tint: ['#f5f0e3', '#fcf9f2'], scale: 0.96,
      defaults: { font: 'fraunces', bodyFont: 'plus-jakarta', textMode: 'line-by-line', textEffect: 'clean', transition: 'wipe-left', framing: 'tilt-card', bgEffect: 'none', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'polaroid', label: 'Galería Polaroid', layout: 'polaroid-luxe', mode: 'polaroid', category: 'Social',
      fg: '#1b1d22', secondary: '#525866', accent: '#d94e3b', align: 'center',
      tint: ['#241e2c', '#12151e'], scale: 0.93,
      defaults: { font: 'dm-serif', bodyFont: 'outfit', textMode: 'block', textEffect: 'clean', transition: 'elastic', framing: 'polaroid', bgEffect: 'grain', colorGrade: 'warm-cine', position: 'bottom' }
    },
    {
      id: 'monocromo', label: 'Noir de Autor', layout: 'vogue', mode: 'monocromo', category: 'Cine',
      fg: '#ffffff', secondary: '#d1d5db', accent: '#ffffff', align: 'center', italicHook: true,
      tint: ['#2b2b2b', '#0b0b0b'], scale: 1.03,
      defaults: { font: 'bodoni', bodyFont: 'sora', textMode: 'two-act', textEffect: 'clean', transition: 'tracking', framing: 'cinema-wide', bgEffect: 'grain', colorGrade: 'noir', position: 'center' }
    },
    {
      id: 'clasico', label: 'Obsidiana Studio', layout: 'swiss-index', mode: 'classic', category: 'Lujo',
      fg: '#ffffff', secondary: '#d8dee9', accent: '#f05a48', align: 'left',
      tint: ['#10151f', '#1b2230'], scale: 1.0,
      defaults: { font: 'bricolage', bodyFont: 'plus-jakarta', textMode: 'word', textEffect: 'clean', transition: 'fade-up', framing: 'full', bgEffect: 'vignette', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'vibrante', label: 'Aura Gradiente', layout: 'viral', mode: 'vibrant', category: 'Creadores',
      fg: '#ffffff', secondary: '#fff5d6', accent: '#ffd84d', align: 'center',
      tint: ['#c82963', '#4921a6'], scale: 1.03,
      defaults: { font: 'syne', bodyFont: 'outfit', textMode: 'karaoke-pill', textEffect: 'clean', transition: 'bounce-up', framing: 'framed-blur', bgEffect: 'particles', colorGrade: 'vivid', position: 'center' }
    },
    {
      id: 'solar', label: 'Solsticio Oro', layout: 'monument-quote', mode: 'solar', category: 'Lujo',
      fg: '#fffbf0', secondary: '#f7dfb9', accent: '#f4c152', align: 'center',
      tint: ['#7a3418', '#1f131a'], scale: 1.04,
      defaults: { font: 'dm-serif', bodyFont: 'plus-jakarta', textMode: 'word', textEffect: 'gradient-fill', transition: 'zoom-in', framing: 'full', bgEffect: 'light-leak', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'bosque', label: 'Botánica Emerald', layout: 'vogue', mode: 'bosque', category: 'Suave',
      fg: '#f4fbf5', secondary: '#cce3d1', accent: '#a8db81', align: 'left',
      tint: ['#103628', '#09171b'], scale: 1.0,
      defaults: { font: 'cormorant', bodyFont: 'sora', textMode: 'line-by-line', textEffect: 'clean', transition: 'fade-up', framing: 'ken-burns', bgEffect: 'particles', colorGrade: 'natural', position: 'center' }
    },
    {
      id: 'oceano', label: ' Atlántico Glass', layout: 'bento', mode: 'oceano', category: 'UI Lujo',
      fg: '#f0fbff', secondary: '#c5e8f7', accent: '#56e3dc', align: 'center',
      tint: ['#084f63', '#12153b'], scale: 0.97,
      defaults: { font: 'sora', bodyFont: 'plus-jakarta', textMode: 'karaoke-color', textEffect: 'clean', transition: 'wipe-up', framing: 'ken-burns', bgEffect: 'particles', colorGrade: 'cool-tech', position: 'center' }
    },
    {
      id: 'berry', label: 'Velvet Magenta', layout: 'viral', mode: 'berry', category: 'Creadores',
      fg: '#fff5fb', secondary: '#f5d5eb', accent: '#ff7ab8', align: 'center',
      tint: ['#5e173d', '#1f1135'], scale: 1.01,
      defaults: { font: 'outfit', bodyFont: 'plus-jakarta', textMode: 'karaoke-pill', textEffect: 'clean', transition: 'pop', framing: 'framed-blur', bgEffect: 'pulse-beat', colorGrade: 'vivid', position: 'center' }
    },
    {
      id: 'ember', label: 'Impacto Condensado', layout: 'brutalist', mode: 'ember', category: 'Impacto',
      fg: '#fff7f0', secondary: '#f5d0b5', accent: '#ff6e38', align: 'left', upper: true,
      tint: ['#6b2410', '#170f16'], scale: 1.12,
      defaults: { font: 'oswald', bodyFont: 'space-grotesk', textMode: 'boxed-lines', textEffect: 'hard-shadow', transition: 'slide-right', framing: 'full', bgEffect: 'vignette', colorGrade: 'warm-cine', position: 'center' }
    },
    {
      id: 'terminal', label: ' Dev Console Pro', layout: 'cyber-hud', mode: 'terminal', category: 'Tech',
      fg: '#d4ffdc', secondary: '#a8f0b8', accent: '#5ef289', align: 'left',
      tint: ['#0c2619', '#050d09'], scale: 0.91,
      defaults: { font: 'jetbrains-mono', bodyFont: 'space-grotesk', textMode: 'typewriter', textEffect: 'neon-glow', transition: 'typewriter', framing: 'framed-blur', bgEffect: 'scanlines', colorGrade: 'cool-tech', position: 'center' }
    },
    {
      id: 'comic', label: 'Pop Art Studio', layout: 'sticker-pop', mode: 'comic', category: 'Impacto',
      fg: '#ffffff', secondary: '#fff5a8', accent: '#ffe033', align: 'center', upper: true,
      tint: ['#22449c', '#3d1e78'], scale: 1.08,
      defaults: { font: 'anton', bodyFont: 'outfit', textMode: 'boxed-lines', textEffect: 'outline', transition: 'stamp', framing: 'tilt-card', bgEffect: 'pulse-beat', colorGrade: 'vivid', position: 'center' }
    },
    {
      id: 'outline', label: 'Arquitectura Línea', layout: 'magazine-cover', mode: 'outline', category: 'Revista',
      fg: '#ffffff', secondary: '#f5d5e6', accent: '#ff5997', align: 'left',
      tint: ['#311647', '#0d1321'], scale: 1.04,
      defaults: { font: 'syne', bodyFont: 'space-grotesk', textMode: 'two-act', textEffect: 'outline', transition: 'zoom-out', framing: 'ken-burns', bgEffect: 'vignette', colorGrade: 'duotone', position: 'center' }
    },
    {
      id: 'retro', label: 'Analógico 70s', layout: 'cinema', mode: 'retro', category: 'Cine',
      fg: '#fff4dc', secondary: '#f2cb91', accent: '#f59252', align: 'center',
      tint: ['#753120', '#241729'], scale: 1.02,
      defaults: { font: 'righteous', bodyFont: 'plus-jakarta', textMode: 'karaoke-color', textEffect: 'hard-shadow', transition: 'drop-in', framing: 'framed-blur', bgEffect: 'grain', colorGrade: 'retro-sepia', position: 'center' }
    },
    {
      id: 'vhs', label: 'Camcorder 98', layout: 'cyber-hud', mode: 'vhs', category: 'Tech',
      fg: '#ffffff', secondary: '#ccf7ff', accent: '#ff6bd6', align: 'left',
      tint: ['#172954', '#260e36'], scale: 0.99,
      defaults: { font: 'space-grotesk', bodyFont: 'jetbrains-mono', textMode: 'word', textEffect: 'pill-bg', transition: 'glitch', framing: 'full', bgEffect: 'scanlines', colorGrade: 'retro-sepia', position: 'center' }
    },
    {
      id: 'duotono', label: 'Galería Duotono', layout: 'sticker-pop', mode: 'duotono', category: 'Revista',
      fg: '#fff9eb', secondary: '#f7d4ca', accent: '#f3c84c', align: 'center',
      tint: ['#8f2742', '#173763'], scale: 1.03,
      defaults: { font: 'dm-serif', bodyFont: 'sora', textMode: 'karaoke-color', textEffect: 'gradient-fill', transition: 'rotate-in', framing: 'ken-burns', bgEffect: 'grain', colorGrade: 'duotone', position: 'center' }
    }
  ];

  const transitions = [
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
    ['stamp', 'Sello editorial']
  ].map(([id, label]) => ({ id, label }));

  /* Secuencia curada que alterna arquitecturas radicalmente distintas (Lujo -> Bento -> Viral -> Split -> Cine -> Póster -> Social -> Cita...) */
  const varietySequence = [
    'editorial', 'cristal', 'tiktok', 'split', 'cine', 'poster',
    'tarjeta', 'cita', 'magazine', 'minimal', 'neon', 'pastel',
    'cuaderno', 'polaroid', 'monocromo', 'vibrante', 'clasico', 'solar',
    'oceano', 'ember', 'bosque', 'comic', 'terminal', 'berry',
    'outline', 'retro', 'duotono', 'vhs'
  ];

  const paletteCycle = palettes.filter(p => p.id !== 'auto').map(p => p.id);

  function curatedConfigForIndex(index, seed = 0, allowedStyles = null) {
    const pool = Array.isArray(allowedStyles) && allowedStyles.length
      ? allowedStyles.filter(id => templates.some(t => t.id === id))
      : varietySequence;
    const activePool = pool.length ? pool : varietySequence;

    const step = (index + seed * 3) % activePool.length;
    const styleId = activePool[step];
    const tpl = templates.find(t => t.id === styleId) || templates[0];
    const d = tpl.defaults || {};

    const altTransitions = ['fade-up', 'mask-center', 'pop', 'blur-in', 'wipe-right', 'zoom-in', 'slide-left', 'elastic'];
    const altTextModes = ['two-act', 'line-by-line', 'karaoke-pill', 'word', 'karaoke-color', 'boxed-lines'];
    const altFramings = ['ken-burns', 'framed-blur', 'full', 'split-top', 'cinema-wide', 'tilt-card'];

    const cycleRound = Math.floor((index + seed) / activePool.length);
    const varyExtra = cycleRound > 0;

    return {
      style: tpl.id,
      font: d.font || 'playfair',
      bodyFont: 'auto',
      transition: varyExtra ? altTransitions[(index + seed + cycleRound) % altTransitions.length] : (d.transition || 'fade-up'),
      textMode: varyExtra && tpl.layout !== 'social-verified'
        ? altTextModes[(index + seed + cycleRound) % altTextModes.length]
        : (d.textMode || 'line-by-line'),
      textEffect: d.textEffect || 'clean',
      framing: d.framing || (varyExtra ? altFramings[(index + seed) % altFramings.length] : 'ken-burns'),
      bgEffect: d.bgEffect || 'vignette',
      colorGrade: d.colorGrade || 'natural',
      palette: (varyExtra && !['card', 'paper', 'pastel', 'polaroid'].includes(tpl.mode))
        ? paletteCycle[(index + seed) % paletteCycle.length]
        : 'auto',
      position: d.position || 'center'
    };
  }

  window.ReelPresets = Object.freeze({
    fonts,
    bodyFonts,
    templates,
    transitions,
    textModes,
    textEffects,
    videoFramings,
    bgEffects,
    colorGrades,
    palettes,
    varietySequence,
    curatedConfigForIndex,
    fontById: Object.fromEntries(fonts.map(x => [x.id, x])),
    templateById: Object.fromEntries(templates.map(x => [x.id, x])),
    transitionById: Object.fromEntries(transitions.map(x => [x.id, x])),
    textModeById: Object.fromEntries(textModes.map(x => [x.id, x])),
    textEffectById: Object.fromEntries(textEffects.map(x => [x.id, x])),
    videoFramingById: Object.fromEntries(videoFramings.map(x => [x.id, x])),
    bgEffectById: Object.fromEntries(bgEffects.map(x => [x.id, x])),
    colorGradeById: Object.fromEntries(colorGrades.map(x => [x.id, x])),
    paletteById: Object.fromEntries(palettes.map(x => [x.id, x]))
  });
})();
