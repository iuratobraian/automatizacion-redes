/**
 * Plan de búsqueda de PROSPECTOS de la agencia: el "camino exacto" que se sigue cada día.
 *
 * Mercados: Argentina 🇦🇷 y Brasil 🇧🇷 (mensajes en español o portugués según el país).
 * Prospecto ideal: negocio real con seguidores (busca crecer) que
 *   1. no tiene tienda online ni landing → TiendaCloud / landing a medida,
 *      o tiene tienda con mensualidad → TiendaCloud: web propia con PAGO ÚNICO, sin mensualidad,
 *   2. tiene el Instagram desordenado → manejo de redes, Tu Avatar Real, branding,
 *   3. está mal posicionado → publicidad y SEO.
 *
 * Lo usan: agency-prospect-hunter.mjs (puntaje + diagnóstico + servicios), agency-routes.mjs
 * (búsqueda automática diaria) y el panel admin (sector PROSPECTOS).
 */

/** Mínimo de seguidores: una cuenta con comunidad propia es un negocio que busca crecer. */
export const MIN_FOLLOWERS = 300;

/** Servicios de la agencia que se le pueden ofrecer a cada prospecto. */
export const SERVICES = {
  tiendacloud: { label: 'TiendaCloud', icon: '🛒', pitch: { es: 'una tienda online propia con TiendaCloud (pago único, sin mensualidad)', pt: 'uma loja online própria com a TiendaCloud (pagamento único, sem mensalidade)' } },
  landing: { label: 'Landing page personalizada', icon: '🌐', pitch: { es: 'una web propia para mostrar trabajos y recibir consultas directo', pt: 'um site próprio para mostrar o trabalho e receber orçamentos direto' } },
  redes: { label: 'Manejo de redes (feed, reels, historias y DMs)', icon: '📱', pitch: { es: 'el manejo de redes (reels, feed e historias) para mostrar lo que hacen y llegar a más clientes', pt: 'a gestão de redes (reels, feed e stories) para mostrar o trabalho e atrair novos clientes' } },
  avatar: { label: 'Tu Avatar Real (contenido orgánico)', icon: '🧑‍🎤', pitch: { es: 'Tu Avatar Real, para grabar reels y contenido orgánico todos los días sin ponerte frente a cámara', pt: 'o Avatar Real, para criar reels e conteúdo orgânico todos os dias sem precisar gravar' } },
  branding: { label: 'Logo y branding personalizado', icon: '🎨', pitch: { es: 'logo y branding personalizado para que la marca se vea más profesional', pt: 'logo e branding personalizado para a marca ficar mais profissional' } },
  ads: { label: 'Publicidad (Meta Ads)', icon: '📣', pitch: { es: 'publicidad en Instagram y Facebook para llegar a clientes nuevos', pt: 'anúncios no Instagram e Facebook para atrair novos clientes' } },
  seo: { label: 'SEO (aparecer en Google)', icon: '🔍', pitch: { es: 'SEO para aparecer en Google cuando buscan el rubro', pt: 'SEO para aparecer no Google quando procuram o serviço' } }
};

/** Pasos del plan, en orden. Se muestran en el panel para que cualquiera siga el mismo camino. */
export const SEARCH_PLAN_STEPS = [
  { id: 'niche', title: 'Rubro del día', detail: 'Cada día se busca un rubro distinto de la lista foco (comida, estética, peluquerías, ropa, marroquinerías, bazares, jugueterías, ferreterías, salones de eventos, inmobiliarias, gimnasios, consultorios, estudios jurídicos y talleres, más los que agregues a mano) en Argentina y en Brasil. La lista rota completa, sin repetir rubro hasta terminarla.' },
  { id: 'hashtags', title: 'Hashtags de rubro + ciudad', detail: 'Por país: 1 hashtag del rubro y 1 de rubro+ciudad (ej. #unasrosario, #unhassaopaulo). Los negocios locales son los que más necesitan presencia digital.' },
  { id: 'filter', title: 'Filtro duro', detail: `Solo negocios reales, cuentas públicas y con al menos ${MIN_FOLLOWERS} seguidores (tienen comunidad y buscan crecer). Se descartan agencias/community managers y cuentas grandes (+80k) que ya tienen equipo.` },
  { id: 'web', title: '¿Tiene tienda online o landing?', detail: 'Sin link, solo WhatsApp o Linktree → ofrecer TiendaCloud o landing. Si ya tiene tienda (Tiendanube, Shopify, etc.) → ofrecer TiendaCloud: web propia con pago único, sin mensualidad. Si tiene web → SEO y redes.' },
  { id: 'order', title: '¿Instagram ordenado?', detail: 'Sin historias destacadas, bio sin contacto, sin publicar hace +10 días, casi sin reels = perfil desordenado → manejo de redes y Tu Avatar Real.' },
  { id: 'position', title: '¿Bien posicionado?', detail: 'Engagement menor al 1,5% o cuenta que no crece = no llega a su público → publicidad y SEO.' },
  { id: 'score', title: 'Puntaje, servicios y carpeta', detail: 'Cada prospecto recibe un puntaje 0-100, los servicios recomendados y una carpeta con todos sus datos, el diagnóstico y un mensaje en su idioma. 70+ = carpeta caliente (contactar primero).' },
  { id: 'contact', title: 'Contacto desde tu Chrome', detail: 'Revisar la carpeta, ajustar el mensaje y aprobar. La ronda de DMs sale desde tu Chrome personal (Playwriter) con la cuenta de la agencia: tope de 15 por día, pausas de 2-5 minutos.' },
  { id: 'follow', title: 'Seguimiento', detail: 'Si a los 3 días no respondió, un segundo mensaje corto. Marcar cada carpeta: Contactado → Respondió → Pasó a cliente, o Descartado.' }
];

/**
 * Rubros foco de la agencia (negocios físicos u online). Se busca UN rubro por día y la lista
 * rota completa: cada rubro vuelve cada N días (N = cantidad de rubros, más los agregados a mano).
 */
export const NICHE_ROTATION = [
  { id: 'comida', label: 'Casas de comida, pizzerías, hamburgueserías y rotiserías',
    AR: { base: ['pizzeria', 'hamburgueseria', 'rotiseria', 'casadecomidas'], hashtags: ['pizzeriaargentina', 'hamburguesasargentinas', 'rotiseria', 'casadecomidas', 'comidasparallevar', 'deliverydecomida'] },
    BR: { base: ['pizzaria', 'hamburgueria', 'marmitaria'], hashtags: ['pizzariadelivery', 'hamburgueriaartesanal', 'marmitaria', 'deliverydecomida', 'comidacaseira'] } },
  { id: 'estetica', label: 'Estética y uñas (manicura, pestañas, cejas, depilación)',
    AR: { base: ['unas', 'estetica', 'pestanas'], hashtags: ['nailsargentina', 'unasesculpidas', 'esteticaintegral', 'lashesargentina', 'cejasperfectas'] },
    BR: { base: ['unhas', 'estetica', 'cilios'], hashtags: ['unhasdecoradas', 'designdesobrancelhas', 'extensaodecilios', 'esteticafacial', 'manicurebrasil'] } },
  { id: 'peluqueria', label: 'Peluquerías y barberías',
    AR: { base: ['peluqueria', 'barberia', 'barber'], hashtags: ['peluqueriaargentina', 'barberiaargentina', 'colorista', 'balayageargentina', 'barbershopargentina'] },
    BR: { base: ['salao', 'barbearia', 'cabeleireira'], hashtags: ['salaodebeleza', 'barbeariabrasil', 'cabeleireira', 'mechas', 'loirossaudaveis'] } },
  { id: 'indumentaria', label: 'Tiendas de ropa (mujer y hombre)',
    AR: { base: ['ropa', 'indumentaria', 'tiendaderopa'], hashtags: ['indumentariafemenina', 'indumentariamasculina', 'ropademujer', 'ropadehombre', 'tiendaderopa', 'showroomargentina'] },
    BR: { base: ['modafeminina', 'modamasculina', 'lojaderoupas'], hashtags: ['modafemininabrasil', 'modamasculina', 'lojaderoupas', 'roupasfemininas', 'roupamasculina'] } },
  { id: 'infantil', label: 'Ropa de niños y niñas',
    AR: { base: ['ropainfantil', 'ropadebebe', 'ropaninos'], hashtags: ['ropainfantil', 'ropadebebe', 'ropaparaninos', 'modainfantilargentina', 'indumentariainfantil'] },
    BR: { base: ['modainfantil', 'roupainfantil', 'lojainfantil'], hashtags: ['modainfantil', 'roupainfantil', 'lojainfantil', 'modabebe', 'roupadebebe'] } },
  { id: 'marroquineria', label: 'Marroquinerías (carteras, bolsos, cuero)',
    AR: { base: ['marroquineria', 'carteras', 'cuero'], hashtags: ['marroquineria', 'marroquineriaargentina', 'carterasdecuero', 'bolsosdecuero', 'billeteras'] },
    BR: { base: ['bolsas', 'couro', 'marroquinaria'], hashtags: ['bolsasfemininas', 'bolsasdecouro', 'marroquinaria', 'artigosemcouro', 'carteirasfemininas'] } },
  { id: 'bazar', label: 'Casas de bazar y regalería',
    AR: { base: ['bazar', 'regaleria', 'bazaryregaleria'], hashtags: ['bazarargentina', 'bazar', 'regaleria', 'articulosdecocina', 'bazaryregaleria'] },
    BR: { base: ['utilidades', 'presentes', 'utensilios'], hashtags: ['lojadeutilidades', 'utilidadesdomesticas', 'lojadepresentes', 'utensiliosdecozinha', 'casaecozinha'] } },
  { id: 'jugueteria', label: 'Jugueterías',
    AR: { base: ['jugueteria', 'juguetes', 'jugueteriadidactica'], hashtags: ['jugueteria', 'juguetesdidacticos', 'jugueteriaargentina', 'juguetesdemadera', 'jugueteriaonline'] },
    BR: { base: ['brinquedos', 'lojadebrinquedos'], hashtags: ['lojadebrinquedos', 'brinquedoseducativos', 'brinquedosdemadeira', 'brinquedos', 'brinquedosinfantis'] } },
  { id: 'ferreteria', label: 'Ferreterías',
    AR: { base: ['ferreteria', 'herramientas', 'corralon'], hashtags: ['ferreteria', 'ferreteriaargentina', 'herramientas', 'corralon', 'materialesdeconstruccion'] },
    BR: { base: ['ferragens', 'materialdeconstrucao', 'ferramentas'], hashtags: ['lojadeferragens', 'ferragens', 'materialdeconstrucao', 'ferramentas', 'casadeconstrucao'] } },
  { id: 'eventos', label: 'Salones de fiesta y eventos',
    AR: { base: ['salondefiestas', 'salondeeventos', 'eventos'], hashtags: ['salondefiestas', 'salondeeventos', 'salondefiestasinfantiles', 'fiestasyeventos', 'quintaparaeventos'] },
    BR: { base: ['espacodeeventos', 'salaodefestas', 'buffet'], hashtags: ['salaodefestas', 'espacodeeventos', 'buffetinfantil', 'festasinfantis', 'casadefestas'] } },
  { id: 'inmobiliaria', label: 'Inmobiliarias',
    AR: { base: ['inmobiliaria', 'propiedades', 'alquileres'], hashtags: ['inmobiliariaargentina', 'inmobiliaria', 'propiedadesenventa', 'alquileres', 'bienesraices'] },
    BR: { base: ['imobiliaria', 'imoveis', 'corretor'], hashtags: ['imobiliaria', 'imoveisavenda', 'corretordeimoveis', 'imoveis', 'apartamentoavenda'] } },
  { id: 'gimnasio', label: 'Gimnasios',
    AR: { base: ['gimnasio', 'gym', 'crossfit'], hashtags: ['gimnasioargentina', 'gym', 'crossfitargentina', 'entrenamientofuncional', 'gimnasio'] },
    BR: { base: ['academia', 'crossfit', 'gym'], hashtags: ['academiabrasil', 'academia', 'crossfitbrasil', 'treinofuncional', 'musculacao'] } },
  { id: 'medicos', label: 'Consultorios médicos y clínicas',
    AR: { base: ['consultorio', 'clinica', 'medico'], hashtags: ['consultoriomedico', 'clinicamedica', 'medicinaestetica', 'dermatologia', 'pediatria'] },
    BR: { base: ['clinica', 'consultorio', 'medico'], hashtags: ['clinicamedica', 'consultoriomedico', 'dermatologista', 'pediatra', 'medicinaintegrativa'] } },
  { id: 'odontologia', label: 'Consultorios odontológicos',
    AR: { base: ['odontologia', 'dentista', 'ortodoncia'], hashtags: ['odontologia', 'odontologiaargentina', 'ortodoncia', 'implantesdentales', 'dentista'] },
    BR: { base: ['odontologia', 'dentista', 'ortodontia'], hashtags: ['dentista', 'ortodontia', 'implantedentario', 'clinicaodontologica', 'odontologiabrasil'] } },
  { id: 'juridico', label: 'Estudios jurídicos y abogados',
    AR: { base: ['abogado', 'estudiojuridico', 'abogados'], hashtags: ['abogadosargentina', 'estudiojuridico', 'abogado', 'derecholaboral', 'derechodefamilia'] },
    BR: { base: ['advogado', 'advocacia', 'escritoriodeadvocacia'], hashtags: ['advocacia', 'advogado', 'escritoriodeadvocacia', 'direitotrabalhista', 'direitodefamilia'] } },
  { id: 'talleres', label: 'Talleres mecánicos',
    AR: { base: ['tallermecanico', 'mecanica', 'taller'], hashtags: ['tallermecanico', 'mecanicaautomotriz', 'tallerdeautos', 'chapaypintura', 'mecanicageneral'] },
    BR: { base: ['oficinamecanica', 'mecanica', 'autocenter'], hashtags: ['oficinamecanica', 'mecanicaautomotiva', 'autocenter', 'funilariaepintura', 'mecanicadecarros'] } }
];

/**
 * Palabras que confirman que el perfil es del rubro (ES + PT), y las que lo sacan del rubro
 * aunque compartan alguna palabra (ej. "ropa para bebés" en un jardín de infantes no es tienda).
 */
export const NICHE_FIT = {
  comida: { match: /(pizz|hamburgues|burgers?|rotiser|casa de comidas?|comidas?\b|delivery|empanad|milanes|lomiter|parrill|sandwich|minutas?|viandas?|hamburgueria|pizzaria|marmit|lanchonete|restaurante|resto\b|\bfood\b|sushi|pastas)/i },
  estetica: { match: /(u[ñn]as|nails?|pesta[ñn]as|lash|cejas|brows?|est[eé]tica|manicur|\bspa\b|depila|cosmet|unhas|c[ií]lios|sobrancelhas|maquill|make ?up|belleza|beleza|facial|podolog|micropigment)/i },
  peluqueria: { match: /(peluquer|barber|hair|cabell|colorista|balayage|alisad|sal[aã]o|cabeleire|mechas|\bcortes?\b)/i },
  indumentaria: { match: /(ropa|roupas?|indumentaria|showroom|\bmoda\b|boutique|camisas?|camisetas?|pantalones|accesorios|acess[oó]rios|calzado|zapat|lencer|talles|prendas|cal[cç]ados|vestidos|remeras|jeans|buzos|camperas)/i },
  infantil: {
    match: /(infantil|beb[eéê]s?|ni[ñn][oa]s|\bkids\b|nenes|nenas|crian[cç]as?|\bbaby\b|reci[eé]n nacid|minis?\b)/i,
    exclude: /(jard[ií]n de infantes|colegio|escuela|pediatr|animaci[oó]n|cumplea[ñn]os|fonoaudi|psicopedagog)/i
  },
  marroquineria: { match: /(marroquin|cuero|carteras?|bolsos?|billeteras?|mochilas?|cintur[oó]n|valijas?|bolsas?\b|couro|carteiras?|malas?\b|ri[ñn]oneras?)/i },
  bazar: { match: /(bazar|regaler|vajilla|art[ií]culos (de|para el) (hogar|cocina)|cristaler|menaje|utilidades|presentes|utens[ií]lios|cozinha|tazas|ollas|termos?\b|bazares)/i },
  jugueteria: { match: /(juguet|did[aá]ctic|peluches?|brinquedo|\btoys?\b|lego|mu[ñn]ecas?|juegos de mesa)/i },
  ferreteria: { match: /(ferreter|herramient|corral[oó]n|bulonera|pinturer|sanitari|materiales de construcci|ferragens|ferramentas|material de constru|electricidad)/i },
  eventos: {
    match: /(sal[oó]n (de|para) (fiestas|eventos)|eventos|fiestas|quinta|cumplea[ñn]os|casamientos?|bodas?|quince|15 a[ñn]os|catering|sal[aã]o de festas|espa[cç]o de eventos|buffet|festas|casamentos?)/i,
    exclude: /(peluquer|barber|belleza|beleza|u[ñn]as|unhas|est[eé]tica|cabeleire)/i
  },
  inmobiliaria: { match: /(inmobiliari|imobili|propiedades|bienes ra[ií]ces|alquiler|real estate|corredor inmobiliario|martiller|im[oó]veis|corretor)/i },
  gimnasio: { match: /(gimnasio|\bgym\b|crossfit|funcional|entrenamient|fitness|musculaci|academia|treino|muscula[cç][aã]o|spinning)/i },
  medicos: { match: /(m[eé]dic|cl[ií]nica|consultorio|consult[oó]rio|dermat|pediatr|ginec|traumat|cardi[oó]|kinesi|fisio|nutri|psic[oó]log|oftalm|\bdra?\b|salud|sa[uú]de)/i },
  odontologia: { match: /(odont|dentist|dental|dientes|ortodon|implantes?|sonrisa|sorriso|dentes|blanqueamiento|clareamento)/i },
  juridico: { match: /(abogad|jur[ií]dic|derecho|legal|escriban|notari|advoga|advocacia|direito|sucesiones|divorcio|previsional)/i },
  talleres: { match: /(taller|mec[aá]nic|automotor|chapa y pintura|gomer[ií]a|lubricentro|escapes?|frenos|tren delantero|funilaria|auto ?center|autope[cç]as|repuestos)/i }
};

const slugTag = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const listOf = v => (Array.isArray(v) ? v : String(v || '').split(/[,\n;]/)).map(x => String(x).trim()).filter(Boolean);

/**
 * Rubro agregado a mano desde el panel: nombre, palabras clave (para reconocer el perfil) y
 * hashtags opcionales por país. Sin hashtags de Argentina, se arman con las palabras clave.
 */
export function normalizeCustomNiche(n = {}) {
  const label = String(n.label || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (label.length < 3) throw new Error('Poné el nombre del rubro (mínimo 3 letras).');
  const keywords = [...new Set(listOf(n.keywords).map(k => k.toLowerCase().slice(0, 40)))].slice(0, 15);
  if (!keywords.length) keywords.push(label.toLowerCase());
  const tags = v => [...new Set(listOf(v).map(slugTag).filter(t => t.length >= 3 && t.length <= 40))].slice(0, 10);
  const kwTags = [...new Set(keywords.map(slugTag).filter(t => t.length >= 3 && t.length <= 30))];
  // Acepta lo que manda el panel (hashtagsAR/BR) o un rubro ya guardado (AR/BR.hashtags)
  const tagsAR = tags(n.hashtagsAR ?? n.AR?.hashtags);
  const tagsBR = tags(n.hashtagsBR ?? n.BR?.hashtags);
  const id = /^custom-[a-z0-9-]{1,60}$/.test(String(n.id || '')) ? n.id : `custom-${slugTag(label).slice(0, 40) || 'rubro'}`;
  const out = { id, label, custom: true, keywords };
  const ar = tagsAR.length ? tagsAR : kwTags;
  if (ar.length) out.AR = { base: (kwTags.length ? kwTags : ar).slice(0, 3), hashtags: ar };
  if (tagsBR.length) out.BR = { base: tagsBR.slice(0, 3), hashtags: tagsBR };
  if (!out.AR && !out.BR) throw new Error('Agregá al menos una palabra clave o un hashtag válido.');
  return out;
}

/** Rubros fijos + los agregados a mano (los inválidos o repetidos se ignoran). */
export function nicheList(custom = []) {
  const out = [...NICHE_ROTATION];
  for (const raw of Array.isArray(custom) ? custom : []) {
    try {
      const n = normalizeCustomNiche(raw);
      if (!out.some(x => x.id === n.id)) out.push(n);
    } catch { /* rubro manual incompleto: no entra en la rotación */ }
  }
  return out;
}

const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** ¿El perfil es del rubro? Mira nombre, usuario, categoría y bio. Rubro desconocido = no filtra. */
export function matchesNiche(p = {}, nicheId = '', custom = []) {
  const text = `${p.username || ''} ${p.fullName || ''} ${p.category || ''} ${p.bio || ''}`.replace(/[._]/g, ' ');
  const fit = NICHE_FIT[nicheId];
  if (fit) return fit.match.test(text) && !(fit.exclude && fit.exclude.test(text));
  const manual = nicheList(custom).find(n => n.id === nicheId);
  if (!manual?.keywords) return true;
  const t = fold(text);
  return manual.keywords.some(k => t.includes(fold(k)));
}

/** Ciudades que rotan por día del mes (negocios locales). */
export const CITY_ROTATION = {
  AR: ['buenosaires', 'cordoba', 'rosario', 'mendoza', 'laplata', 'mardelplata', 'tucuman', 'salta', 'neuquen', 'santafe', 'caba', 'quilmes', 'lanus', 'pilar'],
  BR: ['saopaulo', 'riodejaneiro', 'belohorizonte', 'curitiba', 'portoalegre', 'salvador', 'recife', 'fortaleza', 'brasilia', 'goiania', 'florianopolis', 'campinas', 'santos', 'natal']
};
export const COUNTRIES = { AR: { label: 'Argentina', flag: '🇦🇷', lang: 'es' }, BR: { label: 'Brasil', flag: '🇧🇷', lang: 'pt' } };

/** Número de día (calendario local) para rotar los rubros sin saltear ninguno. */
const dayNumber = d => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);

/**
 * Búsqueda del día: rubro + hashtags exactos por país. countries = ['AR','BR'] por defecto.
 * custom = rubros agregados a mano; nicheId fuerza un rubro (búsqueda manual de un rubro puntual).
 */
export function todaysSearch(date = new Date(), countries = ['AR', 'BR'], custom = [], nicheId = '') {
  const list = nicheList(custom);
  const start = dayNumber(date) % list.length;
  let niche = nicheId ? list.find(n => n.id === nicheId) : null;
  if (!niche) {
    // El rubro del día; si no tiene hashtags para los países elegidos, el siguiente que sí tenga.
    for (let i = 0; i < list.length && !niche; i++) {
      const cand = list[(start + i) % list.length];
      if (countries.some(c => cand[c])) niche = cand;
    }
    niche = niche || list[start];
  }
  const byCountry = {};
  const cities = {};
  for (const c of countries.filter(x => niche[x] && CITY_ROTATION[x])) {
    const set = niche[c];
    const city = CITY_ROTATION[c][(date.getDate() - 1) % CITY_ROTATION[c].length];
    const tag = set.hashtags[date.getDate() % set.hashtags.length];
    const base = set.base[date.getDate() % set.base.length];
    byCountry[c] = [...new Set([tag, `${base}${city}`])];
    cities[c] = city;
  }
  const hashtags = Object.values(byCountry).flat();
  return { date: date.toLocaleDateString('en-CA'), niche: niche.id, nicheLabel: niche.label, custom: Boolean(niche.custom), city: cities.AR || cities.BR || '', cities, byCountry, hashtags };
}

const BR_TAGS = new Set(NICHE_ROTATION.flatMap(n => n.BR.hashtags));
const BR_BASES = [...new Set(NICHE_ROTATION.flatMap(n => n.BR.base))];
const PT_WORDS = /ç[aãõ]|\b(voc[eê]s?|loja|encomendas?|agendamentos?|agende|or[cç]amentos?|frete|pe[cç]a j[aá]|atendimento|sal[aã]o|unhas|c[ií]lios|cilios|sobrancelhas|feito [aà] m[aã]o|artesanato|decora[cç][aãõ]|aluguel|loca[cç][aãõ]|pe[cç]as|anivers[aá]rios?|bal[oõ]es|n[aã]o|tamb[eé]m|seg a sex|segunda a sexta|enviamos para todo o brasil)\b|\.com\.br|\+55\b/i;
const BR_LOCATION_RE = /\b(brasil|brazil|belo horizonte|s[aã]o paulo|rio de janeiro|curitiba|porto alegre|salvador(?!\s+de\s+jujuy)|recife|fortaleza|bras[ií]lia|goi[aâ]nia|florian[oó]polis|campinas)\b|🇧🇷|\b(?:bh|mg|sp|rj)\b(?=\s*[-,|/•]|\s*$)/i;

/** País del prospecto: por el hashtag donde apareció y, si no alcanza, por el idioma de la bio. */
export function detectCountry(p = {}, tag = '') {
  const src = String(tag || p.source || '');
  const t = src.replace(/^#/, '').toLowerCase();
  if (BR_TAGS.has(t) || CITY_ROTATION.BR.some(c => t.endsWith(c) && BR_BASES.some(b => t.startsWith(b)))) return 'BR';
  const text = `${p.bio || ''} ${p.city || ''} ${p.fullName || ''} ${p.externalUrl || ''} ${src}`;
  if (BR_LOCATION_RE.test(text) || PT_WORDS.test(text)) return 'BR';
  return 'AR';
}

const STORE_RE = /(tiendanube|mitiendanube|nuvemshop|lojaintegrada|shopify|myshopify|empretienda|mercadoshops|tiendup|woocommerce|wixsite\.com\/.*(shop|tienda|loja)|\/(shop|tienda|loja|productos|produtos)\b|^tienda\.|\.tienda\b|\.store\b|\.shop\b)/i;
const MONTHLY_STORE_RE = /(tiendanube|mitiendanube|nuvemshop|lojaintegrada|shopify|myshopify|empretienda|mercadoshops|tiendup|wix)/i;
const WHATSAPP_RE = /(wa\.me|whatsapp\.com|wa\.link|walink|api\.whatsapp)/i;
const LINKHUB_RE = /(linktr\.ee|linktree|beacons\.ai|taplink|lnk\.bio|bio\.link|linkin\.bio|campsite\.bio|solo\.to|msha\.ke|allmylinks|carrd\.co|linkbio|hoo\.be|linkme\.bio)/i;
const SOCIAL_RE = /(instagram\.com|facebook\.com|fb\.me|tiktok\.com|youtube\.com|youtu\.be|x\.com|twitter\.com|threads\.(?:net|com)|pinterest\.)/i;
const BIO_DOMAIN_RE = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]{2,}\.(?:com|com\.ar|com\.br|ar|br|net|store|shop|site|online|tienda)\b/i;

/** Qué presencia web tiene, según el link de la bio (y dominios escritos en la bio). */
export function classifyWebPresence(externalUrl = '', bio = '') {
  const url = String(externalUrl || '').trim();
  if (!url) {
    const inBio = String(bio || '').match(BIO_DOMAIN_RE)?.[0] || '';
    if (inBio && !SOCIAL_RE.test(inBio) && !WHATSAPP_RE.test(inBio)) return STORE_RE.test(inBio) ? 'store' : 'landing';
    return 'none';
  }
  if (WHATSAPP_RE.test(url)) return 'whatsapp';
  if (LINKHUB_RE.test(url)) return 'linkhub';
  if (SOCIAL_RE.test(url)) return 'social';
  if (STORE_RE.test(url)) return 'store';
  return 'landing';
}

export const WEB_PRESENCE_LABEL = {
  none: 'Sin link en la bio', whatsapp: 'Solo WhatsApp', social: 'Solo redes sociales',
  linkhub: 'Solo Linktree / agregador', store: 'Tiene tienda online', landing: 'Tiene web / landing'
};
const NO_WEB = ['none', 'whatsapp', 'social', 'linkhub'];

const BUSINESS_WORDS = /(env[ií]os|tienda|local|turnos|pedidos|ventas|emprend|hecho a mano|showroom|catalogo|catálogo|precios|whats ?app|wsp|reservas|delivery|mayorista|minorista|est[eé]tica|u[ñn]as|peluquer|barber|cafeter|resto|pasteler|indumentaria|ropa|accesorios|joyer|deco|estudio|consultorio|clases|nutri|gimnasio|gym|yoga|pilates|inmobiliaria|veterinari|pet ?shop|pizzer|hamburgues|rotiser|comidas|marroquin|bazar|jugueter|juguetes|ferreter|herramientas|odont|dentist|abogad|jur[ií]dic|taller|mec[aá]nic|cl[ií]nica|brinquedo|ferragens|advoga|oficina mec|sal[oó]n de (fiestas|eventos)|loja|entregas|encomenda|agendamento|sal[aã]o|confeitaria|moda|artesanato|academia|imobili|empreend|unhas|c[ií]lios|loca[cç][aã]o|aluguel|alquiler|bal[oõ]es)/i;
const AGENCY_WORDS = /(agencia|ag[eê]ncia|marketing digital|community manager|social media|smm|publicidad|publicidade|ads manager|growth|dise[ñn]o web|desenvolvimento web|desarrollo web|gestor de tr[aá]fego)/i;
const CREATOR_RE = /(creador(?:a)? de contenido|content creator|criador(?:a)? de conte[uú]do|creador(?:a)? digital|digital creator|influencer|blogger|bloguer|blog personal|personal blog|figura p[uú]blica|public figure|personaje p[uú]blico|ugc\b|lifestyle|periodista|medio de comunicaci|revista|\bnews\b|noticias|\btips\b|recomendaciones|gu[ií]a de)/i;
const COMMERCE_RE = /(env[ií]os|enviamos|pedidos|ventas|tienda|loja|precios|cat[aá]logo|mayorista|minorista|encomendas?|agendamentos?|turnos|reservas|whats ?app|wsp|wa\.me|showroom|local\b)/i;
const CHAIN_RE = /(franquicias?|franquias?|\b\d{2,}\s*(?:tiendas|locales|lojas|sucursales|filiais)\b|lojas? em todo o brasil|tiendas en todo el pa[ií]s)/i;
const CONTACT_WORDS =/(whats ?app|wsp|zap|wa\.me|tel[:. ]|\+?5[45]\s?9?|📞|📲|☎|mail|@gmail|@hotmail|turnos?|reservas?|agend|consultas? por (dm|md|privado)|direct)/i;

const SERVICE_OR_RENTAL_RE = /(loca[cç][aã]o|aluguel|alquiler|pegue\s*[&e]\s*monte|decora[cç][aã]o de festas|decoraci[oó]n de (fiestas|eventos)|assessoria para eventos|asesor[ií]a de eventos|or[cç]amentos?|presupuestos?|turnos?|reservas?|agendamentos?|agende|consult[oó]rio|clases|aulas|sal[aã]o|sal[oó]n|barbearia|barber[ií]a|peluquer[ií]a|cabeleireir|est[eé]tica|manicure|unhas|u[ñn]as|c[ií]lios|pesta[ñn]as|sobrancelhas|cejas|gimnasio|gym|academia|pilates|yoga|nutricionista|veterinari|inmobiliaria|imobili[aá]ria|corretor|cl[ií]nica|spa|taller|oficina|cafeter[ií]a|resto|restaurante|bar\b|pizzer[ií]a|hamburgues|rotiser[ií]a|casa de comidas|delivery|odont|dentist|abogad|advoga|estudio jur[ií]dico|mec[aá]nic|sal[oó]n de (fiestas|eventos))/i;
const PRODUCT_RETAIL_RE = /(env[ií]os|enviamos|frete|tienda|loja|ropa|indumentaria|accesorios|acess[oó]rios|joyer|velas|mayorista|minorista|hecho a mano|feito [aà] m[aã]o|artesanato|showroom|boutique|tortas|pasteler|confeitaria|bolos|doces|pet ?shop|cuadros|marquer[ií]a|cer[aá]mica|regalos|objetos de dise[ñn]o|fabricantes?|muebles|m[oó]veis|moda|marroquiner[ií]a|carteras|bolsos|bazar|jugueter[ií]a|juguetes|brinquedos|ferreter[ií]a|ferragens|ropa infantil|moda infantil)/i;
const RENTAL_EVENT_RE = /(loca[cç][aã]o|aluguel|alquiler|pegue\s*[&e]\s*monte|decora[cç][aã]o de festas|assessoria para eventos)/i;
const EXPLICIT_RETAIL_RE = /(tienda|loja|env[ií]os|frete|mayorista|minorista)/i;
const EXPERT_BRAND_RE = /(nutricionista|psic[oó]log|abogad|advogad|contador|coach|mentor|consultor|asesor|personal trainer|entrenador|profesor|professor|m[eé]dic|odont[oó]log|dermat[oó]log|kinesi[oó]log|fisioterapeut|corretor de im[oó]veis|agente inmobiliario|arquitect|arquitet|dise[ñn]ador de interiores|designer de interiores|terapeuta|osteo|educador|cursos?|mentor[ií]a|mentoria|especialista)/i;
const NON_AVATAR_SHOWCASE_RE = /(loca[cç][aã]o|aluguel|alquiler|festas|eventos|velas|muebles|m[oó]veis|artesanato|marquer[ií]a|cuadros|cafeter[ií]a|pasteler[ií]a|confeitaria|panader[ií]a|tienda de|loja de|showroom|boutique|indumentaria|ropa|moda|pet ?shop|regalos|chapa l[aá]ser|fabricantes?)/i;
const EXPLICIT_EDUCATION_RE = /(cursos?|mentor[ií]a|mentoria|coach|consultor)/i;

/** Clasifica el modelo de negocio para ofrecer solo servicios que realmente aplican. */
export function classifyBusinessModel(p = {}) {
  const text = `${p.fullName || ''} ${p.category || ''} ${p.bio || ''}`;
  const isServiceOrRental = SERVICE_OR_RENTAL_RE.test(text);
  const sellsProducts = PRODUCT_RETAIL_RE.test(text) && !(RENTAL_EVENT_RE.test(text) && !EXPLICIT_RETAIL_RE.test(text));
  const isAvatarEligible = EXPERT_BRAND_RE.test(text) && (!NON_AVATAR_SHOWCASE_RE.test(text) || EXPLICIT_EDUCATION_RE.test(text));
  return { isServiceOrRental, sellsProducts, isAvatarEligible };
}

/** Servicios recomendados para el prospecto, en orden de prioridad, con el motivo. */
export function recommendServices(p = {}, flags = {}) {
  const web = p.webPresence || classifyWebPresence(p.externalUrl, p.bio);
  const model = classifyBusinessModel(p);
  const out = [];
  const add = (id, why) => { if (!out.some(s => s.id === id)) out.push({ id, label: SERVICES[id].label, icon: SERVICES[id].icon, why }); };
  if (NO_WEB.includes(web)) {
    if (model.sellsProducts && !model.isServiceOrRental) {
      add('tiendacloud', 'No tiene tienda online: vende por Instagram/WhatsApp.');
      add('landing', 'No tiene web propia donde lo encuentren.');
    } else {
      add('landing', 'No tiene web propia donde mostrar trabajos y recibir consultas o reservas.');
    }
  } else if (web === 'store') {
    add('tiendacloud', MONTHLY_STORE_RE.test(p.externalUrl || '') ? 'Paga mensualidad en su plataforma de tienda: con TiendaCloud es pago único, sin mensualidad.' : 'Tiene tienda: TiendaCloud le da web propia con pago único, sin mensualidad.');
  }
  if (flags.disorganized || (p.daysSinceLastPost ?? 0) > 10) add('redes', 'Instagram desordenado o sin publicar seguido.');
  if (p.reelsShare !== null && p.reelsShare !== undefined && p.reelsShare < 0.3) {
    if (model.isAvatarEligible) add('avatar', 'Casi no hace reels: Tu Avatar Real crea contenido orgánico sin grabarse.');
    else add('redes', 'Casi no hace reels: contenido orgánico y reels mostrando sus trabajos o productos.');
  }
  if (!p.profilePic || String(p.bio || '').trim().length < 40 || p.highlightCount === 0) add('branding', 'La identidad visual del perfil es poco clara (bio/destacadas/logo).');
  if (flags.lowPositioning) add('ads', 'Le llega a poca gente: publicidad para clientes nuevos.');
  if (web === 'store' || web === 'landing' || p.city) add('seo', 'Negocio local o con web: aparecer en Google.');
  if (!out.some(s => s.id === 'redes')) add('redes', 'Contenido constante para crecer.');
  return out;
}

/**
 * Puntaje 0-100 de "nos necesita" + diagnóstico en 3 ejes (web, orden, posicionamiento) + servicios.
 * p: datos leídos del perfil (ver agency-prospect-hunter.mjs readProfile).
 */
export function scoreProspect(p) {
  const reasons = [];
  const diagnosis = { web: [], order: [], position: [] };
  const empty = (why) => ({ score: 0, reasons: [why], diagnosis, flags: {}, webPresence: 'none', services: [], country: detectCountry(p) });
  const bio = `${p.bio || ''} ${p.category || ''}`;
  const followers = Number(p.followers || 0);
  if (AGENCY_WORDS.test(bio)) return empty('Es una agencia o profesional de marketing (competencia)');
  if (p.isPrivate) return empty('Cuenta privada (no se puede analizar)');
  if (followers < MIN_FOLLOWERS) return empty(`Menos de ${MIN_FOLLOWERS} seguidores (todavía no tiene comunidad)`);
  if (followers > 80000) return empty('Cuenta grande (+80k): ya tiene equipo de marketing');
  const ownText = `${String(p.username || '').replace(/[._]/g, ' ')} ${p.fullName || ''} ${bio}`;
  const sells = BUSINESS_WORDS.test(ownText) || PRODUCT_RETAIL_RE.test(ownText) || SERVICE_OR_RENTAL_RE.test(ownText);
  if (CREATOR_RE.test(ownText) && !COMMERCE_RE.test(ownText)) return empty('Creador de contenido / medio, no un negocio que venda');
  if (CHAIN_RE.test(ownText)) return empty('Cadena o franquicia: ya tiene equipo de marketing');
  if (!sells && !(p.isBusiness && p.category)) return empty('No parece un negocio (cuenta personal sin productos ni servicios)');

  let score = 25;
  reasons.push('Es un negocio o emprendimiento');

  // 1. Tienda online / landing
  const webPresence = p.webPresence || classifyWebPresence(p.externalUrl, p.bio);
  if (['none', 'whatsapp', 'social'].includes(webPresence)) {
    score += 25;
    reasons.push(`Sin tienda online ni landing (${WEB_PRESENCE_LABEL[webPresence].toLowerCase()})`);
    diagnosis.web.push(`No tiene tienda online ni landing: ${WEB_PRESENCE_LABEL[webPresence].toLowerCase()}.`);
  } else if (webPresence === 'linkhub') {
    score += 18;
    reasons.push('Solo Linktree, sin web propia');
    diagnosis.web.push('El link de la bio va a un agregador (Linktree o similar), no a una web o tienda propia.');
  } else if (webPresence === 'store') {
    score += MONTHLY_STORE_RE.test(p.externalUrl || '') ? 12 : 6;
    reasons.push('Tiene tienda online (ofrecer TiendaCloud pago único)');
    diagnosis.web.push(MONTHLY_STORE_RE.test(p.externalUrl || '')
      ? 'Tiene tienda en una plataforma con mensualidad: con TiendaCloud tendría web propia con un único pago.'
      : 'Tiene tienda online: se puede mejorar con TiendaCloud (pago único) y SEO.');
  } else {
    score += 4;
    reasons.push('Tiene web (ofrecer SEO, redes y TiendaCloud)');
    diagnosis.web.push('Tiene web propia: falta que lo encuentren (SEO) y que Instagram le lleve visitas.');
  }

  // 2. Instagram ordenado
  if (p.highlightCount === 0) { score += 8; reasons.push('Sin historias destacadas'); diagnosis.order.push('No tiene historias destacadas (precios, envíos, trabajos, opiniones).'); }
  if (!p.hasContact && !CONTACT_WORDS.test(p.bio || '')) { score += 5; reasons.push('Bio sin contacto claro'); diagnosis.order.push('La bio no dice cómo comprar o contactar (WhatsApp, turnos, envíos).'); }
  if (p.daysSinceLastPost !== null && p.daysSinceLastPost !== undefined && p.daysSinceLastPost > 10) { score += 10; reasons.push(`No publica hace ${p.daysSinceLastPost} días`); diagnosis.order.push(`Hace ${p.daysSinceLastPost} días que no publica: el perfil parece inactivo.`); }
  if (p.reelsShare !== null && p.reelsShare !== undefined && p.reelsShare < 0.3) { score += 8; reasons.push('Casi no usa reels'); diagnosis.order.push('Casi no usa reels, que es el formato que más alcance da hoy.'); }
  if (Number(p.posts || 0) < 60) { score += 5; reasons.push(`Pocas publicaciones (${p.posts || 0})`); }

  // 3. Posicionamiento
  if (followers <= 15000) { score += 12; reasons.push(`Cuenta con base para crecer (${followers} seguidores)`); diagnosis.position.push(`Tiene ${followers.toLocaleString('es-AR')} seguidores: hay comunidad, falta llegar a más gente.`); }
  if (p.engagementRate !== null && p.engagementRate !== undefined && p.engagementRate < 1.5) {
    score += 10;
    reasons.push(`Engagement bajo (${p.engagementRate.toFixed(1)}%)`);
    diagnosis.position.push(`Engagement de ${p.engagementRate.toFixed(1)}%: sus publicaciones no le llegan a su propia comunidad.`);
  }

  const flags = {
    noWeb: NO_WEB.includes(webPresence),
    hasStore: webPresence === 'store',
    disorganized: diagnosis.order.length >= 2,
    lowPositioning: (p.engagementRate ?? 99) < 1.5 || (p.daysSinceLastPost ?? 0) > 20
  };
  const country = p.country || detectCountry(p);
  const services = recommendServices({ ...p, webPresence }, flags);
  return { score: Math.max(0, Math.min(100, score)), reasons, diagnosis, flags, webPresence, services, country };
}

// Mensajes de contacto: ver prospect-messages.mjs (cada prospecto recibe uno distinto)
export { buildOutreachMessage, MESSAGE_VERSION } from './prospect-messages.mjs';

/**
 * IAs que buscan prospectos una vez por día. Cada una tiene su porción para no repetir trabajo:
 * Claude → Argentina (rubro del día), Antigravity → Brasil (rubro del día),
 * OpenCode (modelo gratuito) → rubro de mañana en los dos países,
 * ChatGPT (Codex) → Argentina, rubro de pasado mañana; Gemini (Helium Medium) → Brasil, rubro de pasado mañana.
 * Si una IA se queda sin cupo, a la noche otra hace su porción (relevo: scripts/prospectos-ia.sh relevo).
 */
export const AI_HUNTERS = {
  claude: { label: 'Claude', icon: '🟠', countries: ['AR'], dayOffset: 0, hour: 11 },
  chatgpt: { label: 'ChatGPT (Codex)', icon: '⚫', countries: ['AR'], dayOffset: 2, hour: 12 },
  antigravity: { label: 'Antigravity', icon: '🔵', countries: ['BR'], dayOffset: 0, hour: 14 },
  gemini: { label: 'Gemini (Helium Medium)', icon: '🟣', countries: ['BR'], dayOffset: 2, hour: 15 },
  opencode: { label: 'OpenCode (IA gratuita)', icon: '🟢', countries: ['AR', 'BR'], dayOffset: 1, hour: 17 }
};
/** Orden en que las IAs hacen el relevo de las porciones que quedaron vacías. */
export const AI_RELAY_ORDER = ['chatgpt', 'gemini', 'opencode', 'antigravity'];
export const AI_DAILY_MAX = 15;

/** Fecha AAAA-MM-DD del día local (con toISOString, desde las 21 h de Argentina ya era "mañana"). */
const localYmd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Tope de la lista de prospectos de la agencia. */
export const MAX_AGENCY_PROSPECTS = 1000;

/**
 * Recorta la lista (la más nueva primero) a `max` sacando solo prospectos "new" sin contactar, desde el más viejo.
 * Los contactados, respondidos o descartados se quedan siempre: si se borraban, la búsqueda los volvía a
 * encontrar como nuevos y se les escribía otra vez.
 */
export function capProspects(list, max = MAX_AGENCY_PROSPECTS) {
  if (!Array.isArray(list)) return [];
  let extra = list.length - max;
  if (extra <= 0) return list;
  const drop = new Set();
  for (let i = list.length - 1; i >= 0 && extra > 0; i--) {
    const p = list[i];
    if ((p?.status || 'new') === 'new' && !p?.contactedAt && !p?.manualContactAt) { drop.add(i); extra--; }
  }
  return drop.size ? list.filter((_, i) => !drop.has(i)) : list;
}

/** Qué le toca buscar hoy a cada IA. */
export function assignmentFor(ia, date = new Date(), custom = []) {
  const h = AI_HUNTERS[ia];
  if (!h) throw new Error(`IA desconocida: ${ia}. Opciones: ${Object.keys(AI_HUNTERS).join(', ')}`);
  const d = new Date(date);
  d.setDate(d.getDate() + h.dayOffset);
  const s = todaysSearch(d, h.countries, custom);
  return { ia, label: h.label, date: localYmd(new Date(date)), niche: s.niche, nicheLabel: s.nicheLabel, countries: h.countries, cities: s.cities, hashtags: s.byCountry, max: AI_DAILY_MAX, minFollowers: MIN_FOLLOWERS };
}

/** Datos para el panel: pasos del plan + búsqueda de hoy + rubros (fijos y a mano) + servicios. */
export function planForPanel(date = new Date(), countries = ['AR', 'BR'], custom = []) {
  const list = nicheList(custom);
  const today = todaysSearch(date, countries, custom);
  return {
    steps: SEARCH_PLAN_STEPS,
    today,
    rotation: list.map(n => ({ id: n.id, label: n.label, custom: Boolean(n.custom), keywords: n.keywords || [], hashtags: { AR: n.AR?.hashtags || [], BR: n.BR?.hashtags || [] }, today: n.id === today.niche })),
    services: Object.entries(SERVICES).map(([id, s]) => ({ id, label: s.label, icon: s.icon })),
    countries: COUNTRIES,
    minFollowers: MIN_FOLLOWERS
  };
}
