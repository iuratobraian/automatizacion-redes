/**
 * cartoon-presets.mjs — Catálogo de 10 personajes animados de cuerpo entero listos para elegir
 * en el Estudio de dibujos animados (sin esperar a Flow ni ver emojis vacíos).
 *
 * Cada personaje se usa como opción pre-armada en Paso 1: se pre-elige uno acorde al rubro de
 * cada cuenta activa y el admin/cliente puede confirmar ese o elegir cualquiera de los 10.
 */

export const CARTOON_PRESET_BASE_DIR = 'media/historias-animadas/preset-characters';

export const CARTOON_PRESET_CHARACTERS = [
  {
    id: 'preset-alex',
    nombre: 'Alex',
    rubro: 'Marketing y contenido creativo',
    descripcion: 'Joven de piel clara con gafas redondas grandes, pelo corto alborotado color castaño, viste siempre sudadera oversize color amarillo neón, auriculares inalámbricos sobre el cuello, jogger gris oscuro y zapatillas blancas.',
    personalidad: 'Cercano, creativo y directo; explica ideas de marketing con humor y energía.',
    filename: 'alex.jpg'
  },
  {
    id: 'preset-nico',
    nombre: 'Nico',
    rubro: 'Trading, inversiones y finanzas',
    descripcion: 'Hombre de piel bronceada, barba corta bien cuidada, pelo oscuro con canas sutiles a los lados, viste camisa de lino azul claro arremangada, pantalón chino azul marino, mocasines marrones y sostiene una taza de café.',
    personalidad: 'Seguro, tranquilo y analítico; baja conceptos complejos a ejemplos simples.',
    filename: 'nico.jpg'
  },
  {
    id: 'preset-luna',
    nombre: 'Luna',
    rubro: 'Bienestar, comunidad y estilo de vida',
    descripcion: 'Mujer de piel cálida, cabello castaño oscuro ondulado semi recogido, sonrisa amplia y genuina, viste suéter tejido verde salvia, pantalón ancho color crema y zapatillas blancas minimalistas.',
    personalidad: 'Empática, alegre y motivadora; conecta desde experiencias cotidianas.',
    filename: 'luna.jpg'
  },
  {
    id: 'preset-camila',
    nombre: 'Camila',
    rubro: 'Marca personal y lifestyle',
    descripcion: 'Mujer carismática de piel cálida, cabello castaño caramelo hasta los hombros, viste blazer color coral sobre remera blanca lisa, jean recto celeste y zapatillas beige.',
    personalidad: 'Auténtica, moderna y segura; inspira con historias reales y consejos claros.',
    filename: 'camila.jpg'
  },
  {
    id: 'preset-bea',
    nombre: 'Bea',
    rubro: 'Emprendimiento y liderazgo',
    descripcion: 'Mujer de piel morena, cabello negro recogido en un rodete alto desordenado, viste blazer color fucsia sobre remera blanca básica, pantalón oscuro sastrero y reloj inteligente.',
    personalidad: 'Decidida, ágil y práctica; habla al grano con mucha personalidad.',
    filename: 'bea.jpg'
  },
  {
    id: 'preset-mateo',
    nombre: 'Mateo',
    rubro: 'Fitness, deporte y hábitos',
    descripcion: 'Hombre atlético de piel bronceada, corte degradado prolijo, viste remera deportiva gris carbón, jogger negro entallado y zapatillas naranjas con blanco.',
    personalidad: 'Dinámico, disciplinado y alentador; contagia ganas de moverse y mejorar.',
    filename: 'mateo.jpg'
  },
  {
    id: 'preset-sofi',
    nombre: 'Sofi',
    rubro: 'Estética, skincare y spa',
    descripcion: 'Mujer serena y elegante de cabello castaño oscuro corte bob, viste blusa de lino color crema, pantalón ancho beige, aritos de perla minimalistas y chatitas neutras.',
    personalidad: 'Cálida, cuidada y experta; transmite calma y confianza en cada consejo.',
    filename: 'sofi.jpg'
  },
  {
    id: 'preset-lucas',
    nombre: 'Lucas',
    rubro: 'Gastronomía, café y negocios locales',
    descripcion: 'Hombre simpático de cabello castaño ondulado, viste camisa blanca con mangas arremangadas bajo un delantal de lona verde oliva, jean oscuro y botas marrones.',
    personalidad: 'Amigable, apasionado y cercano; cuenta historias con mucho sabor local.',
    filename: 'lucas.jpg'
  },
  {
    id: 'preset-valen',
    nombre: 'Valen',
    rubro: 'Psicología, coaching y educación',
    descripcion: 'Mujer empática de cabello cobrizo rizado, anteojos finos dorados, viste cárdigan lavanda suave sobre remera marfil, pantalón topo y zapatos cómodos color crema.',
    personalidad: 'Serena, clara y comprensiva; invita a reflexionar con calidez.',
    filename: 'valen.jpg'
  },
  {
    id: 'preset-tomi',
    nombre: 'Tomi',
    rubro: 'Tecnología, innovación y negocios digitales',
    descripcion: 'Joven despierto de cabello oscuro despeinado, viste campera bomber azul rey sobre remera blanca, pantalón gris carbón, zapatillas blancas y lleva una tablet bajo el brazo.',
    personalidad: 'Curioso, ágil y práctico; convierte temas técnicos en soluciones fáciles.',
    filename: 'tomi.jpg'
  }
];

export function findCartoonPreset(presetId = '') {
  const id = String(presetId || '').trim();
  return CARTOON_PRESET_CHARACTERS.find(p => p.id === id) || null;
}

/**
 * Elige un personaje animado predeterminado acorde al rubro / cuenta del cliente.
 */
export function recommendPresetForClient(client = {}) {
  const hay = `${client.businessName || ''} ${client.igHandle || ''} ${client.niche || ''} ${client.avatarConfig?.niche || ''}`.toLowerCase();
  if (/agencia|market|publicidad|contenido|dise[nñ]o/.test(hay) && /karen|ks/.test(hay)) return findCartoonPreset('preset-alex');
  if (/modovida|modo\s*vida|comunidad|bienestar|inspiraci/.test(hay)) return findCartoonPreset('preset-luna');
  if (/trading|tradeshare|inversion|crypto|bolsa|braian|finanza/.test(hay)) return findCartoonPreset('preset-nico');
  if (/karenisilva|personal/.test(hay)) return findCartoonPreset('preset-camila');
  if (/fit|gym|entren|deporte/.test(hay)) return findCartoonPreset('preset-mateo');
  if (/est[eé]tica|skincare|spa|belleza/.test(hay)) return findCartoonPreset('preset-sofi');
  if (/gastro|caf[eé]|comida|restauran|cocina/.test(hay)) return findCartoonPreset('preset-lucas');
  if (/psico|coach|educa|terapia/.test(hay)) return findCartoonPreset('preset-valen');
  if (/tech|software|digital|ia\b|app/.test(hay)) return findCartoonPreset('preset-tomi');
  if (/emprend|lider|negocio|marketing/.test(hay)) return findCartoonPreset('preset-bea');
  return CARTOON_PRESET_CHARACTERS[0];
}

export function resolvePresetList(urlsById = {}) {
  return CARTOON_PRESET_CHARACTERS.map(p => ({
    ...p,
    img: String(urlsById[p.id] || `/media/historias-animadas/preset-characters/${p.filename}`)
  }));
}
