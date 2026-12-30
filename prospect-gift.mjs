/**
 * prospect-gift.mjs — «El regalo»: 3 reels hechos para el prospecto ANTES de hablarle, y los mensajes para entregarlos.
 *
 *   buildGiftPlan(prospecto, { photos, accent, seed }) → 3 reels (escenas de HyperFrames + texto para publicar)
 *   giftMessages(prospecto, { senderName, agencyName }) → primer mensaje, recordatorio, entrega, «¿los subiste?» y propuesta
 *
 * Reglas:
 * - El reel le habla a los CLIENTES del negocio (el prospecto lo tiene que poder publicar tal cual), nunca al dueño.
 * - No inventa datos del negocio: ni precios, ni envíos, ni horarios, ni opiniones, ni cifras.
 * - Los mensajes dicen exactamente cuántos reels hay hechos. Sin regalo listo no se promete ninguno.
 */
import { SCENE_BRANDS } from './fabrica de reels/hyperframes-scenes.mjs';
import { detectCountry } from './prospect-search-plan.mjs';
import { personFirstName, businessName } from './prospect-messages.mjs';

export const GIFT_MAX_PHOTOS = 6;

function hash(str) {
  let h = 2166136261;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const pick = (arr, seed) => arr[hash(seed) % arr.length];
export const langOf = p => ((p?.country || detectCountry(p)) === 'BR' ? 'pt' : 'es');

/* Rubro → guiones. hook: gancho del reel 1 (líneas cortas) · tips: consejos útiles para el público · ask: pregunta con 2 opciones */
const SCRIPTS = {
  comida: {
    brands: ['terracota', 'azafran', 'fuego'], emoji: '🍕', re: /comida|pizz|hambur|rotiser|gastro|restaur|marmit|sushi|empanad/,
    es: { hook: ['Hoy no', 'cocines'], hookAcc: 'cocines', tipT: 'Para pedir mejor', tips: ['Pedí antes de la hora pico', 'Aclará si querés sin algo', 'Tené la dirección a mano'], askQ: ['¿Cuál', 'pedís?'], ask: ['La de siempre', 'Una nueva'], tag: '#comida #delivery' },
    pt: { hook: ['Hoje não', 'cozinhe'], hookAcc: 'cozinhe', tipT: 'Para pedir melhor', tips: ['Peça antes do pico', 'Avise se quer sem algo', 'Deixe o endereço à mão'], askQ: ['Qual você', 'pede?'], ask: ['A de sempre', 'Uma nova'], tag: '#comida #delivery' }
  },
  cafe: {
    brands: ['espresso', 'canela', 'matcha'], emoji: '☕', re: /caf[eé]|cafeter|pasteler|panader|confeit|padaria|bolos|tortas|helad|doces/,
    es: { hook: ['Tu pausa', 'del día'], hookAcc: 'pausa', tipT: 'Una pausa bien hecha', tips: ['Dejá el celular un rato', 'Pedí algo rico', 'Vení con alguien'], askQ: ['¿Dulce', 'o salado?'], ask: ['Team dulce', 'Team salado'], tag: '#cafe #merienda' },
    pt: { hook: ['Sua pausa', 'do dia'], hookAcc: 'pausa', tipT: 'Uma pausa bem feita', tips: ['Deixe o celular um pouco', 'Peça algo gostoso', 'Venha com alguém'], askQ: ['Doce ou', 'salgado?'], ask: ['Time doce', 'Time salgado'], tag: '#cafe #lanche' }
  },
  estetica: {
    brands: ['rosa', 'perla', 'lavanda'], emoji: '💅', re: /est[eé]tic|u[ñn]as|unhas|nails?|pesta[ñn]|c[ií]lios|cejas|sobrancelh|depil|belleza|beleza|spa\b|lash/,
    es: { hook: ['Un rato', 'para vos'], hookAcc: 'para vos', tipT: 'Antes de tu turno', tips: ['Elegí una foto de idea', 'Avisá si tenés alergias', 'Vení con tiempo'], askQ: ['¿Clásico', 'o jugado?'], ask: ['Clásico', 'Bien jugado'], tag: '#estetica #belleza' },
    pt: { hook: ['Um tempo', 'pra você'], hookAcc: 'pra você', tipT: 'Antes do seu horário', tips: ['Escolha uma foto de ideia', 'Conte se tem alergia', 'Venha com tempo'], askQ: ['Clássico', 'ou ousado?'], ask: ['Clássico', 'Bem ousado'], tag: '#estetica #beleza' }
  },
  peluqueria: {
    brands: ['obsidiana', 'asfalto', 'bronce'], emoji: '✂️', re: /peluq|barber|barbear|sal[aã]o de beleza|cabelei|colorist|cabelo|pelo\b/,
    es: { hook: ['Ese corte', 'que buscás'], hookAcc: 'corte', tipT: 'Para que salga como querés', tips: ['Traé una foto', 'Contá cómo te peinás', 'Preguntá cómo cuidarlo'], askQ: ['¿Cambio', 'o retoque?'], ask: ['Cambio total', 'Solo las puntas'], tag: '#corte #pelo' },
    pt: { hook: ['O corte que', 'você quer'], hookAcc: 'corte', tipT: 'Para sair como você quer', tips: ['Traga uma foto', 'Conte como você penteia', 'Pergunte como cuidar'], askQ: ['Mudança', 'ou retoque?'], ask: ['Mudança total', 'Só as pontas'], tag: '#corte #cabelo' }
  },
  indumentaria: {
    brands: ['vogue', 'champagne', 'tinta'], emoji: '👗', re: /indument|ropa|moda|roupa|showroom|boutique|calzado|zapat/,
    es: { hook: ['Tu próximo', 'look'], hookAcc: 'look', tipT: 'Para no errarle al talle', tips: ['Medí una prenda tuya', 'Pedí las medidas', 'Preguntá por la tela'], askQ: ['¿Cómodo', 'o producido?'], ask: ['Siempre cómodo', 'Bien producido'], tag: '#moda #look' },
    pt: { hook: ['Seu próximo', 'look'], hookAcc: 'look', tipT: 'Para acertar o tamanho', tips: ['Meça uma peça sua', 'Peça as medidas', 'Pergunte do tecido'], askQ: ['Básico ou', 'produzido?'], ask: ['Sempre básico', 'Bem produzido'], tag: '#moda #look' }
  },
  infantil: {
    brands: ['menta', 'comic', 'cielo'], emoji: '🧸', re: /ni[ñn]os|beb[eé]|infantil|crian[cç]a|kids|juguet|brinqued|did[aá]ctic/,
    es: { hook: ['Para los', 'más chicos'], hookAcc: 'chicos', tipT: 'Antes de regalar', tips: ['Preguntá la edad', 'Pensá qué le gusta', 'Consultá si hay cambio'], askQ: ['¿Quién', 'elige en casa?'], ask: ['Yo, obvio', 'El más chiquito'], tag: '#niños #regalos' },
    pt: { hook: ['Para os', 'pequenos'], hookAcc: 'pequenos', tipT: 'Antes de presentear', tips: ['Pergunte a idade', 'Pense no que gosta', 'Veja se tem troca'], askQ: ['Quem escolhe', 'em casa?'], ask: ['Eu, claro', 'O menorzinho'], tag: '#criancas #presentes' }
  },
  deco: {
    brands: ['marfil', 'arena', 'terracota'], emoji: '🪴', re: /\bdeco|hogar|muebl|m[oó]veis|velas|cuadros|bazar|regaler|vajilla|artesan|cer[aá]mic|plantas|florer[ií]a|floricultura|\bflores\b|utilidades/,
    es: { hook: ['Tu casa,', 'más tuya'], hookAcc: 'más tuya', tipT: 'Un rincón distinto', tips: ['Elegí un solo rincón', 'Medí antes de comprar', 'Sumá algo con textura'], askQ: ['¿Menos', 'es más?'], ask: ['Todo simple', 'Lleno de cosas'], tag: '#deco #hogar' },
    pt: { hook: ['Sua casa,', 'mais sua'], hookAcc: 'mais sua', tipT: 'Um cantinho diferente', tips: ['Escolha um só cantinho', 'Meça antes de comprar', 'Some algo com textura'], askQ: ['Menos', 'é mais?'], ask: ['Tudo simples', 'Cheio de coisas'], tag: '#decoracao #casa' }
  },
  marroquineria: {
    brands: ['sepia', 'pergamino', 'canela'], emoji: '👜', re: /marroquin|cuero|carter|bolso|mochil|couro|bolsa/,
    es: { hook: ['Lo que llevás', 'todos los días'], hookAcc: 'todos los días', tipT: 'Para que te dure', tips: ['No la guardes húmeda', 'Alejala del sol directo', 'Preguntá cómo limpiarla'], askQ: ['¿Grande', 'o chica?'], ask: ['Entra todo', 'Lo justo'], tag: '#carteras #cuero' },
    pt: { hook: ['O que você', 'leva todo dia'], hookAcc: 'todo dia', tipT: 'Para durar mais', tips: ['Não guarde úmida', 'Longe do sol direto', 'Pergunte como limpar'], askQ: ['Grande ou', 'pequena?'], ask: ['Cabe tudo', 'Só o básico'], tag: '#bolsas #couro' }
  },
  mascotas: {
    brands: ['menta', 'durazno', 'matcha'], emoji: '🐶', re: /mascot|veterin|pet\b|\bperr[oa]s?\b|\bgatos?\b|cachorr|canin/,
    es: { hook: ['Por ellos,', 'todo'], hookAcc: 'todo', tipT: 'Que esté cómodo', tips: ['Agua fresca siempre', 'Un paseo tranquilo', 'Ante la duda, consultá'], askQ: ['¿Perro', 'o gato?'], ask: ['Team perro', 'Team gato'], tag: '#mascotas #perros' },
    pt: { hook: ['Por eles,', 'tudo'], hookAcc: 'tudo', tipT: 'Para ele ficar bem', tips: ['Água fresca sempre', 'Um passeio tranquilo', 'Na dúvida, pergunte'], askQ: ['Cachorro', 'ou gato?'], ask: ['Time cachorro', 'Time gato'], tag: '#pets #cachorro' }
  },
  gimnasio: {
    brands: ['alerta', 'fuego', 'grafito'], emoji: '💪', re: /gimnas|\bgym\b|crossfit|entren|fitness|pilates|yoga|treino|funcional/,
    es: { hook: ['Hoy', 'empezás'], hookAcc: 'empezás', tipT: 'Tu primera semana', tips: ['Empezá con poco', 'Elegí un horario fijo', 'Preguntá la técnica'], askQ: ['¿Mañana', 'o noche?'], ask: ['Bien temprano', 'A última hora'], tag: '#entrenamiento #gym' },
    pt: { hook: ['Hoje você', 'começa'], hookAcc: 'começa', tipT: 'Sua primeira semana', tips: ['Comece com pouco', 'Escolha um horário fixo', 'Pergunte a técnica'], askQ: ['Manhã', 'ou noite?'], ask: ['Bem cedo', 'No fim do dia'], tag: '#treino #academia' }
  },
  salud: {
    brands: ['glaciar', 'menta', 'cielo'], emoji: '🩺', re: /m[eé]dic|cl[ií]nic|consult[oó]ri|odont|dentist|dental|kinesi|fisio|psic|nutri|salud|sa[uú]de/,
    es: { hook: ['Ese turno', 'pendiente'], hookAcc: 'turno', tipT: 'Para tu consulta', tips: ['Anotá tus dudas', 'Llevá tus estudios', 'Contá qué tomás'], askQ: ['¿Hace cuánto', 'no te controlás?'], ask: ['Estoy al día', 'Hace bastante'], tag: '#salud #bienestar' },
    pt: { hook: ['Aquela consulta', 'pendente'], hookAcc: 'consulta', tipT: 'Para a sua consulta', tips: ['Anote suas dúvidas', 'Leve seus exames', 'Conte o que você toma'], askQ: ['Há quanto tempo', 'não se cuida?'], ask: ['Estou em dia', 'Faz tempo'], tag: '#saude #bemestar' }
  },
  inmobiliaria: {
    brands: ['cobalto', 'pizarra', 'champagne'], emoji: '🏡', re: /inmobil|imobil|propiedad|im[oó]ve|corretor|martiller|real estate/,
    es: { hook: ['Tu próxima', 'casa'], hookAcc: 'casa', tipT: 'Antes de visitar', tips: ['Mirá la zona de día', 'Preguntá las expensas', 'Anotá lo que no negociás'], askQ: ['¿Casa', 'o depto?'], ask: ['Casa con patio', 'Depto céntrico'], tag: '#propiedades #casa' },
    pt: { hook: ['Sua próxima', 'casa'], hookAcc: 'casa', tipT: 'Antes de visitar', tips: ['Veja a região de dia', 'Pergunte o condomínio', 'Anote o essencial'], askQ: ['Casa ou', 'apartamento?'], ask: ['Casa com quintal', 'Apê no centro'], tag: '#imoveis #casa' }
  },
  eventos: {
    brands: ['atardecer', 'burdeos', 'vapor'], emoji: '🎉', re: /evento|fiesta|sal[oó]n|casamient|boda|quince|catering|festa|buffet|cumplea/,
    es: { hook: ['Tu fiesta', 'empieza acá'], hookAcc: 'fiesta', tipT: 'Para organizarla fácil', tips: ['Definí la fecha primero', 'Contá los invitados', 'Preguntá qué incluye'], askQ: ['¿De día', 'o de noche?'], ask: ['Al aire libre', 'Hasta tarde'], tag: '#eventos #fiesta' },
    pt: { hook: ['Sua festa', 'começa aqui'], hookAcc: 'festa', tipT: 'Para organizar fácil', tips: ['Defina a data primeiro', 'Conte os convidados', 'Pergunte o que inclui'], askQ: ['De dia', 'ou de noite?'], ask: ['Ao ar livre', 'Até tarde'], tag: '#eventos #festa' }
  },
  talleres: {
    brands: ['asfalto', 'alerta', 'grafito'], emoji: '🔧', re: /taller|mec[aá]n|automotor|gomer|lubricent|funilar|auto ?center|repuest|ferreter|herramient|pinturer|corral[oó]n|ferragen|constru|electric/,
    es: { hook: ['No lo dejes', 'para después'], hookAcc: 'después', tipT: 'Antes de venir', tips: ['Sacale una foto', 'Anotá la medida o modelo', 'Contanos qué pasó'], askQ: ['¿Lo arreglás', 'vos o no?'], ask: ['Me doy maña', 'Lo llevo seguro'], tag: '#taller #arreglos' },
    pt: { hook: ['Não deixe', 'pra depois'], hookAcc: 'depois', tipT: 'Antes de vir', tips: ['Tire uma foto', 'Anote a medida ou modelo', 'Conte o que aconteceu'], askQ: ['Você mesmo', 'conserta?'], ask: ['Eu me viro', 'Levo com certeza'], tag: '#oficina #conserto' }
  },
  juridico: {
    brands: ['pizarra', 'burdeos', 'cobalto'], emoji: '⚖️', re: /abogad|jur[ií]d|legal|notari|escriban|advoga|contad|contab/,
    es: { hook: ['Antes de', 'firmar'], hookAcc: 'firmar', tipT: 'Para tu consulta', tips: ['Juntá los papeles', 'Anotá las fechas', 'Escribí tus preguntas'], askQ: ['¿Leés todo', 'antes de firmar?'], ask: ['Hasta la letra chica', 'Casi nunca'], tag: '#consultas #derecho' },
    pt: { hook: ['Antes de', 'assinar'], hookAcc: 'assinar', tipT: 'Para a sua consulta', tips: ['Junte os papéis', 'Anote as datas', 'Escreva suas perguntas'], askQ: ['Você lê tudo', 'antes de assinar?'], ask: ['Até a letra miúda', 'Quase nunca'], tag: '#consulta #direito' }
  },
  general: {
    brands: ['crema', 'pizarra', 'arena'], emoji: '✨', re: /$^/,
    es: { hook: ['Nos', 'presentamos'], hookAcc: 'presentamos', tipT: 'Para consultar fácil', tips: ['Contanos qué buscás', 'Mandanos una foto', 'Decinos para cuándo'], askQ: ['¿Ya nos', 'conocías?'], ask: ['Sí, de siempre', 'Recién los veo'], tag: '#negociolocal #emprendimiento' },
    pt: { hook: ['Muito', 'prazer'], hookAcc: 'prazer', tipT: 'Para consultar fácil', tips: ['Conte o que procura', 'Mande uma foto', 'Diga para quando'], askQ: ['Já conhecia', 'a gente?'], ask: ['Sim, faz tempo', 'Acabei de ver'], tag: '#negociolocal #empreendedorismo' }
  }
};
const NICHE_ALIAS = { comida: 'comida', cafeteria: 'cafe', estetica: 'estetica', peluqueria: 'peluqueria', indumentaria: 'indumentaria', infantil: 'infantil', jugueteria: 'infantil', marroquineria: 'marroquineria', bazar: 'deco', deco: 'deco', mascotas: 'mascotas', gimnasio: 'gimnasio', medicos: 'salud', odontologia: 'salud', inmobiliaria: 'inmobiliaria', eventos: 'eventos', talleres: 'talleres', ferreteria: 'talleres', juridico: 'juridico' };

const UI = {
  es: { by: 'en', write: 'Escribinos', hi: 'HOLA', after: 'y te contamos todo', save: 'Guardalo para después', comment: ['Te leemos', 'en comentarios'], cap1: n => `Somos ${n}. Si es la primera vez que nos ves, escribinos «hola» y te contamos todo.`, cap2: (t, tips) => `${t}:\n${tips.map(x => `• ${x}`).join('\n')}\n\nGuardalo para cuando lo necesites.`, cap3: (q, o) => `${q} ¿${o[0]} o ${o[1].charAt(0).toLowerCase()}${o[1].slice(1)}? Te leemos en los comentarios.`, titles: ['Presentación', 'Consejos útiles', 'Pregunta para comentar'] },
  pt: { by: 'em', write: 'Escreva', hi: 'OI', after: 'e a gente conta tudo', save: 'Salve para depois', comment: ['Conte pra gente', 'nos comentários'], cap1: n => `Somos ${n}. Se é a primeira vez que você vê a gente, mande um «oi» e contamos tudo.`, cap2: (t, tips) => `${t}:\n${tips.map(x => `• ${x}`).join('\n')}\n\nSalve para quando precisar.`, cap3: (q, o) => `${q} ${o[0]} ou ${o[1].charAt(0).toLowerCase()}${o[1].slice(1)}? Conte nos comentários.`, titles: ['Apresentação', 'Dicas úteis', 'Pergunta para comentar'] }
};

/** Rubro del regalo: primero el nombre, la categoría y la bio de ESTE negocio; si no alcanza, el rubro de la búsqueda. */
export function giftNicheOf(p = {}) {
  const own = `${String(p.username || '').replace(/[._]/g, ' ')} ${p.fullName || ''} ${p.category || ''}`.toLowerCase();
  const find = text => Object.keys(SCRIPTS).find(k => SCRIPTS[k].re.test(text));
  return find(own) || NICHE_ALIAS[p.nicheId] || find(String(p.niche || '').toLowerCase()) || find(String(p.bio || '').toLowerCase()) || 'general';
}

/** Guion base del rubro (lo usa el agente de reels de prueba como respaldo y como ejemplo del tono). */
export function nicheScriptOf(p = {}) {
  const lang = langOf(p), nicheKey = giftNicheOf(p), def = SCRIPTS[nicheKey];
  return { lang, nicheKey, emoji: def.emoji, script: def[lang], ui: UI[lang], name: displayName(p) };
}

const isPhoto = s => /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(String(s || ''));

/** Nombre para mostrar en el reel. */
export function displayName(p = {}) {
  return businessName(p) || String(p.fullName || '').split(/\s*[|•/]\s*/)[0].trim().slice(0, 26) || `@${p.username}`;
}
/** Parte un nombre en hasta 3 líneas cortas para que entre grande en pantalla. */
function splitName(name) {
  const out = [];
  for (const w of String(name).split(/\s+/).filter(Boolean)) {
    if (out.length && (out[out.length - 1] + ' ' + w).length <= 11) out[out.length - 1] += ` ${w}`;
    else out.push(w);
  }
  return out.length > 3 ? [...out.slice(0, 2), out.slice(2).join(' ')] : out;
}

/**
 * Plan de los 3 reels. photos = data URLs (fotos del propio negocio); sin fotos sale todo con tipografía animada.
 * Los 3 comparten paleta, así se ven como una marca y no como tres plantillas sueltas.
 */
export function buildGiftPlan(p = {}, { photos = [], accent = '', seed = 0 } = {}) {
  const lang = langOf(p);
  const nicheKey = giftNicheOf(p);
  const def = SCRIPTS[nicheKey], s = def[lang], u = UI[lang];
  const base = hash(`${p.username}|${seed}`);
  const brandId = def.brands[base % def.brands.length];
  const handle = `@${String(p.username || '').replace(/^@/, '')}`;
  const name = displayName(p);
  const city = String(p.city || '').trim();
  const pics = (Array.isArray(photos) ? photos : []).filter(isPhoto).slice(0, GIFT_MAX_PHOTOS);
  let next = 0;
  const photo = () => pics[next++ % pics.length];
  /** Con fotos, la escena va sobre una foto real; sin fotos, título animado. */
  const title = (dur, lines, acc, emoji = '') => (pics.length
    ? { type: 'photo', dur, data: { src: photo(), lines, accent: acc } }
    : { type: 'title', dur, emoji, data: { lines, accent: acc } });
  const nameLines = splitName(name);

  const reels = [
    {
      caption: `${u.cap1(name)}\n\n${s.tag}`,
      scenes: [
        title(2.8, s.hook, s.hookAcc, def.emoji),
        title(3, city ? [...nameLines, `${u.by} ${city}`] : nameLines, city ? `${u.by} ${city}` : nameLines.at(-1)),
        { type: 'cta', dur: 3.8, data: { line: u.write, keyword: u.hi, after: u.after, user: 'a' } }
      ]
    },
    {
      caption: `${u.cap2(s.tipT, s.tips)}\n\n${s.tag}`,
      scenes: [
        title(2.8, splitName(s.tipT), '', def.emoji),
        { type: 'checklist', dur: 5, data: { title: name.length <= 18 ? name : handle, items: s.tips } },
        { type: 'kinetic', dur: 2.4, data: { text: u.save, accent: u.save.split(' ')[0] } }
      ]
    },
    {
      caption: `${u.cap3(s.askQ.join(' '), s.ask)}\n\n${s.tag}`,
      scenes: [
        title(2.8, s.askQ, s.askQ[1], def.emoji),
        { type: 'steps', dur: 3.6, data: { title: s.askQ.join(' '), items: s.ask } },
        title(3, u.comment, u.comment[1])
      ]
    }
  ].map((r, i) => ({
    ...r,
    title: u.titles[i],
    input: {
      engine: 'scenes', scenes: r.scenes, brandId, handle, seed: base + i * 101, look: 'moderno', subtitles: false, centered: true,
      quality: '1080x1920@30', ...(/^#[0-9a-f]{6}$/i.test(accent) ? { brand: { accent } } : {})
    }
  }));
  return { lang, nicheKey, brandId, brandLabel: SCENE_BRANDS[brandId]?.label || brandId, photosUsed: pics.length, reels };
}

// ── Mensajes ───────────────────────────────────────────────────────────────
export const giftCount = p => (Array.isArray(p?.gift?.reels) ? p.gift.reels.length : 0);
export const giftReady = p => giftCount(p) > 0;

const MSG = {
  es: {
    n: k => (k === 1 ? 'un reel' : `${k} reels`),
    me: (me, ag) => (me ? `Soy ${me}, hago videos para negocios.` : `Te escribo de ${ag}, hacemos videos para negocios.`),
    hi: { person: ['Hola {n}!', 'Hola {n}, ¿cómo va?'], business: ['Hola! ¿Cómo va?', 'Hola, ¿cómo están?'] },
    seen: {
      reels: { person: 'Vi que casi no subís videos', business: 'Vi que casi no suben videos' },
      quiet: { person: 'Vi que hace un tiempo no publicás', business: 'Vi que hace un tiempo no publican' },
      any: { person: 'Estuve mirando tu perfil', business: 'Estuve mirando el perfil' }
    },
    gift: { person: ['y te armé {k} con tu marca, ya {hechos}.', 'y me puse a hacerte {k}, ya {hechos}.'], business: ['y les armé {k} con su marca, ya {hechos}.', 'y me puse a hacerles {k}, ya {hechos}.'] },
    done: k => (k === 1 ? 'está hecho' : 'están hechos'),
    ask: { person: ['¿Te {los} paso por acá? Si te {sirven} {los} usás gratis.', 'Son para vos, gratis. ¿Te {los} mando?'], business: ['¿Se {los} paso por acá? Si les {sirven} {los} usan gratis.', 'Son para ustedes, gratis. ¿Se {los} mando?'] },
    follow: { person: 'Hola {n}, acá tengo {k} con tu marca, por si se te pasó el mensaje. ¿Te {los} mando? Si no te interesa todo bien, no te escribo más.', business: 'Hola, acá tengo {k} con su marca, por si se les pasó el mensaje. ¿Se {los} mando? Si no les interesa todo bien, no les escribo más.' },
    delivery: { person: 'Acá va. Es para vos, usalo como quieras. Va sin música para que le pongas la que esté sonando en Instagram. ¿Qué te parece? Si algo no va con tu marca decime y lo cambio.', business: 'Acá va. Es para ustedes, úsenlo como quieran. Va sin música para que le pongan la que esté sonando en Instagram. ¿Qué les parece? Si algo no va con su marca díganme y lo cambio.' },
    deliveryMany: { person: 'Acá van los {num}. Son para vos, usalos como quieras. Van sin música para que les pongas la que esté sonando en Instagram. ¿Cuál te gustó más? Si algo no va con tu marca decime y lo cambio.', business: 'Acá van los {num}. Son para ustedes, úsenlos como quieran. Van sin música para que les pongan la que esté sonando en Instagram. ¿Cuál les gustó más? Si algo no va con su marca díganme y lo cambio.' },
    checkin: { person: 'Hola {n}! ¿Llegaste a subir alguno? Contame cómo te fue, y si no te convenció también, así aprendo.', business: 'Hola! ¿Llegaron a subir alguno? Cuéntenme cómo les fue, y si no les convenció también, así aprendo.' },
    proposal: { person: 'Si te sirvió, puedo hacerte esto todos los meses: yo armo los videos y los publico, vos solo me decís que sí antes de que salgan. ¿Querés que te cuente cómo sería y cuánto sale?', business: 'Si les sirvió, puedo hacerles esto todos los meses: yo armo los videos y los publico, ustedes solo me dicen que sí antes de que salgan. ¿Quieren que les cuente cómo sería y cuánto sale?' }
  },
  pt: {
    n: k => (k === 1 ? 'um reel' : `${k} reels`),
    me: (me, ag) => (me ? `Sou ${me}, faço vídeos para negócios.` : `Escrevo da ${ag}, fazemos vídeos para negócios.`),
    hi: { person: ['Oi {n}!', 'Oi {n}, tudo bem?'], business: ['Oi! Tudo bem?', 'Oi, tudo bem com vocês?'] },
    seen: {
      reels: { person: 'Vi que você quase não posta vídeos', business: 'Vi que vocês quase não postam vídeos' },
      quiet: { person: 'Vi que faz um tempo que você não publica', business: 'Vi que faz um tempo que vocês não publicam' },
      any: { person: 'Estava olhando seu perfil', business: 'Estava olhando o perfil' }
    },
    gift: { person: ['e fiz {k} com a sua marca, já {hechos}.', 'e resolvi fazer {k} pra você, já {hechos}.'], business: ['e fiz {k} com a marca de vocês, já {hechos}.', 'e resolvi fazer {k} pra vocês, já {hechos}.'] },
    done: k => (k === 1 ? 'está pronto' : 'estão prontos'),
    ask: { person: ['Posso mandar por aqui? Se servir, pode usar de graça.', 'É de graça. Quer que eu mande?'], business: ['Posso mandar por aqui? Se servir, podem usar de graça.', 'É de graça. Querem que eu mande?'] },
    follow: { person: 'Oi {n}, tenho aqui {k} com a sua marca, caso não tenha visto a mensagem. Posso mandar? Se não tiver interesse, tudo bem, não escrevo mais.', business: 'Oi, tenho aqui {k} com a marca de vocês, caso não tenham visto a mensagem. Posso mandar? Se não tiverem interesse, tudo bem, não escrevo mais.' },
    delivery: { person: 'Aqui está. É seu, use como quiser. Vai sem música para você colocar a que estiver em alta no Instagram. O que achou? Se algo não combina com a sua marca, me fala que eu mudo.', business: 'Aqui está. É de vocês, usem como quiserem. Vai sem música para colocarem a que estiver em alta no Instagram. O que acharam? Se algo não combina com a marca, me falem que eu mudo.' },
    deliveryMany: { person: 'Aqui estão os {num}. São seus, use como quiser. Vão sem música para você colocar a que estiver em alta no Instagram. De qual gostou mais? Se algo não combina com a sua marca, me fala que eu mudo.', business: 'Aqui estão os {num}. São de vocês, usem como quiserem. Vão sem música para colocarem a que estiver em alta no Instagram. De qual gostaram mais? Se algo não combina com a marca, me falem que eu mudo.' },
    checkin: { person: 'Oi {n}! Chegou a postar algum? Me conta como foi, e se não gostou também, assim eu aprendo.', business: 'Oi! Chegaram a postar algum? Me contem como foi, e se não gostaram também, assim eu aprendo.' },
    proposal: { person: 'Se serviu, posso fazer isso todo mês: eu faço os vídeos e publico, você só aprova antes de sair. Quer que eu conte como seria e quanto custa?', business: 'Se serviu, posso fazer isso todo mês: eu faço os vídeos e publico, vocês só aprovam antes de sair. Querem que eu conte como seria e quanto custa?' }
  }
};

function ctx(p) {
  const n = personFirstName(p.fullName, p.username);
  return { t: MSG[langOf(p)], n, voice: n ? 'person' : 'business', k: giftCount(p) };
}
const fillWith = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, key) => v[key] ?? '').replace(/\s{2,}/g, ' ').trim();

/** Primer mensaje cuando el regalo está hecho: quién soy, qué vi, qué hice y una sola pregunta. Solo texto, sin links. */
export function buildGiftFirstMessage(p = {}, { senderName = '', agencyName = 'Karen Studio', variant = 0 } = {}) {
  const { t, n, voice, k } = ctx(p);
  if (!k) return '';
  const seed = `${String(p.username || '').toLowerCase()}#g${variant}`;
  const seen = p.daysSinceLastPost > 20 ? 'quiet' : (p.reelsShare != null && p.reelsShare < 0.3) ? 'reels' : 'any';
  const one = k === 1;
  const v = { n, k: t.n(k), hechos: t.done(k), los: one ? 'lo' : 'los', sirven: one ? 'sirve' : 'sirven' };
  let ask = pick(t.ask[voice], `${seed}a`);
  if (one) ask = ask.replace(/^Son para/, 'Es para');
  return fillWith([pick(t.hi[voice], `${seed}h`), t.me(String(senderName || '').trim(), agencyName), `${t.seen[seen][voice]} ${pick(t.gift[voice], `${seed}r`)}`, ask].join(' '), v);
}

/** Único recordatorio (el sistema no manda más de uno). */
export function buildGiftFollowUp(p = {}) {
  const { t, n, voice, k } = ctx(p);
  return k ? fillWith(t.follow[voice], { n, k: t.n(k), los: k === 1 ? 'lo' : 'los' }) : '';
}

/** Mensajes de cada paso de la charla, listos para copiar. */
export function giftMessages(p = {}, opts = {}) {
  const { t, n, voice, k } = ctx(p);
  return {
    first: buildGiftFirstMessage(p, opts),
    followUp: buildGiftFollowUp(p),
    delivery: k ? fillWith((k > 1 ? t.deliveryMany : t.delivery)[voice], { n, num: String(k) }) : '',
    checkin: fillWith(t.checkin[voice], { n }),
    proposal: fillWith(t.proposal[voice], { n })
  };
}

/** WhatsApp publicado por el negocio en su link de la bio (no se adivina de textos sueltos). */
export function whatsappOf(p = {}) {
  const m = `${p.externalUrl || ''} ${p.bio || ''}`.match(/(?:wa\.me\/|(?:api|web)\.whatsapp\.com\/send\/?\?(?:[^\s]*&)?phone=)\+?(\d{8,15})/i);
  return m ? m[1] : '';
}
