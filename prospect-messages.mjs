/**
 * Mensajes de contacto para prospectos: cada uno distinto, natural y acorde al rubro.
 * Combina saludos, observaciones reales, 1 servicio principal y cierres según el perfil,
 * manteniendo consistencia de voz (persona vs negocio) en español (AR) o portugués (BR).
 */
import { SERVICES, recommendServices, classifyWebPresence, classifyBusinessModel, detectCountry } from './prospect-search-plan.mjs';
import { callFreeLlmApi } from './llm-router.mjs';
import { buildTrainedSystemPrompt } from './agency-ai-bible.mjs';
import { buildSetterCoachingHint } from './setter-analytics.mjs';
import { giftReady, giftCount, buildGiftFirstMessage, buildGiftFollowUp } from './prospect-gift.mjs';

export const MESSAGE_VERSION = 3;

const MONTHLY_STORE_RE = /(tiendanube|mitiendanube|nuvemshop|lojaintegrada|shopify|myshopify|empretienda|mercadoshops|tiendup|wix)/i;
const BUSINESS_NAME_RE = /(barber|barbe|peluq|salon|sal[aã]o|studio|estudio|est[eé]tica|beauty|nails?|u[ñn]as|unhas|caf[eé]|cafeter|pasteler|confeit|resto|bar\b|shop|store|tienda|loja|deco|home|casa|velas|moda|ropa|boutique|showroom|gym|fit|yoga|pilates|nutri|pet|vet|inmobili|imobili|spa|lash|cejas|make|club|market|tattoo|design|dise[ñn]o|kids|baby|food|burger|pizza|sushi|panader|padaria|helad|joy|accesorios|style|by\b|oficial|official|festas?|fiestas?|eventos?|aluguel|loca[cç][aã]o|alquiler|muebles|m[oó]veis|marquer|chapa|artesanato|\d)/i;
const GENERIC_DESC_PREFIX_RE = /^(aluguel de|loca[cç][aã]o de|alquiler de|venta de|tienda de|loja de|marcos y|decoraci[oó]n de)/i;
const KEEP_UPPER_RE = /^(BH|MG|SP|RJ|BA|AR|BR|CABA)$/i;

/** Hash estable (mismo usuario + variante = mismo mensaje). */
function hash(str) {
  let h = 2166136261;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const pick = (arr, seed, salt) => arr[hash(`${seed}|${salt}`) % arr.length];
const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

/** ¿El nombre parece de una persona? Devuelve el primer nombre o ''. */
export function personFirstName(fullName = '', username = '') {
  const name = String(fullName || '').trim();
  if (!name || BUSINESS_NAME_RE.test(name) || name.split(/\s+/).length > 3) return '';
  const first = name.split(/\s+/)[0].replace(/[^\p{L}]/gu, '');
  if (first.length < 3 || first.length > 12) return '';
  if (String(username).toLowerCase().replace(/[._\d]/g, '') === first.toLowerCase()) return '';
  return cap(first.toLowerCase());
}

/** Nombre limpio del negocio (o '' si no hay un nombre de marca claro). */
export function businessName(p) {
  const raw = String(p.fullName || '').trim();
  if (!raw || raw.includes('_')) return '';
  if (personFirstName(raw, p.username)) return '';
  const head = raw.split(/\s*(?:\||•|\/|\s-\s)\s*/)[0].trim();
  if (!head || head.length < 3 || head.length > 28) return '';
  if (GENERIC_DESC_PREFIX_RE.test(head)) return '';
  const isAllCaps = head === head.toUpperCase() && /[A-ZÁÉÍÓÚÑÇ]/.test(head);
  if (!isAllCaps) return head;
  return head.split(/\s+/).map(w => (KEEP_UPPER_RE.test(w) ? w.toUpperCase() : cap(w.toLowerCase()))).join(' ');
}

const NICHE_LABELS = {
  gastronomia: { es: 'gastronomía', pt: 'gastronomia' },
  estetica: { es: 'estética y belleza', pt: 'estética e beleza' },
  indumentaria: { es: 'indumentaria y accesorios', pt: 'moda e acessórios' },
  peluqueria: { es: 'peluquerías y barberías', pt: 'salões e barbearias' },
  deco: { es: 'decoración y hogar', pt: 'decoração e eventos' },
  bienestar: { es: 'salud y bienestar', pt: 'saúde e bem-estar' },
  servicios: { es: 'servicios locales', pt: 'serviços locais' }
};

function rubroText(p, lang) {
  const cat = String(p.category || '').trim();
  if (cat && !/^(producto\/servicio|product\/service|emprendedor\(a\)|entrepreneur)$/i.test(cat)) {
    return cat.toLowerCase();
  }
  const rawNiche = String(p.niche || '').trim().toLowerCase();
  if (NICHE_LABELS[rawNiche]) return NICHE_LABELS[rawNiche][lang];
  for (const [id, labels] of Object.entries(NICHE_LABELS)) {
    if (rawNiche.startsWith(id) || rawNiche.includes(labels.es.split(' ')[0])) return labels[lang];
  }
  const clean = rawNiche.replace(/\s*\(.*\)\s*/, '').split(/,| y | e /)[0].trim();
  if (clean && clean !== 'deco') return clean;
  return lang === 'pt' ? 'negócios locais' : 'emprendimientos';
}

const TXT = {
  es: {
    greet: {
      person: ['Hola {n}! 👋', '¡Hola {n}! ✨', 'Hola {n}, ¿cómo estás? 🙌', '¡Hola {n}! ¿Cómo va?'],
      businessNamed: ['¡Hola equipo de {b}! 👋', 'Hola gente de {b}! 🙌', '¡Hola {b}! ✨'],
      businessAnon: ['¡Hola! 👋', 'Hola, ¿cómo están? 🙌', '¡Hola! ✨']
    },
    intro: {
      person: [
        'Te escribo de {ag}. Estuve viendo @{u}{ciudad} y me gustó mucho tu trabajo.',
        'Soy de {ag}. Encontré @{u} buscando {rubro}{ciudad} y me encantó tu propuesta.',
        'Te escribe {ag} 💛 Me crucé con @{u} y se nota el laburo que le ponés.'
      ],
      business: [
        'Te escribo de {ag}. Estuve viendo @{u}{ciudad} y me gustó mucho lo que hacen.',
        'Soy de {ag}. Encontré @{u} buscando {rubro}{ciudad} y me encantó la propuesta.',
        'Te escribe {ag}. Pasé por @{u} y se nota el laburo que le ponen.',
        'Somos {ag}. Venimos mirando cuentas de {rubro}{ciudad} y @{u} nos llamó la atención.',
        'Te escribo de {ag} 💛 Me crucé con @{u} y me pareció un proyecto con mucho potencial.'
      ]
    },
    followersNote: {
      person: [' Con {f} seguidores ya tenés una comunidad linda.', ' Ya tenés {f} seguidores, una base muy buena para crecer.', ''],
      business: [' Con {f} seguidores ya tienen una comunidad linda.', ' Ya tienen {f} seguidores, una base muy buena para crecer.', '']
    },
    problemsIntro: {
      person: [
        ' Te comento algo que noté en tu perfil: {p}.',
        ' Mirando el perfil, hay un detalle que se puede mejorar rápido: {p}.',
        ' Algo que me llamó la atención: {p}.'
      ],
      business: [
        ' Vi un par de cosas que les pueden estar haciendo perder consultas: {p}.',
        ' Te comento algo que noté: {p}.',
        ' Mirando el perfil, hay detalles que se pueden mejorar rápido: {p}.',
        ' Algo que me llamó la atención: {p}.'
      ]
    },
    problem: {
      noShop: {
        person: ['todavía no tenés una tienda online propia donde te compren directo', 'las ventas dependen de responder mensajes porque no hay tienda online'],
        business: ['todavía no tienen una tienda online propia donde les compren directo', 'las ventas dependen de responder mensajes porque no hay tienda online']
      },
      noSite: {
        person: ['todavía no tenés una web propia donde mostrar tu trabajo y recibir consultas directo', 'hoy las consultas dependen solo de mensajes porque falta una web propia'],
        business: ['todavía no tienen una web propia donde mostrar trabajos y recibir consultas directo', 'hoy los presupuestos dependen solo de responder mensajes porque falta una web propia']
      },
      linkhubNamed: {
        person: ['el link de la bio va a un Linktree y no a una web propia'],
        business: ['el link de la bio va a un Linktree y no a una web propia']
      },
      linkhubGeneric: {
        person: ['el link de la bio va a un agregador de links y no a una web propia'],
        business: ['el link de la bio va a un agregador de links y no a una web propia']
      },
      store: {
        person: ['estás pagando una mensualidad fija por la tienda online'],
        business: ['están pagando una mensualidad fija por la tienda online']
      },
      inactiveRecent: {
        person: ['hace {d} días que no publicás'],
        business: ['hace {d} días que no publican']
      },
      inactiveLong: {
        person: ['hace un tiempo que no subís contenido nuevo'],
        business: ['hace un tiempo que no suben contenido nuevo']
      },
      highlights: {
        person: ['faltan historias destacadas ordenando precios, trabajos y consultas'],
        business: ['faltan historias destacadas ordenando precios, trabajos y consultas']
      },
      reels: {
        person: ['casi no estás usando reels para mostrar lo que hacés'],
        business: ['casi no están usando reels para mostrar lo que hacen']
      },
      eng: {
        person: ['las publicaciones están llegando a poca gente de tu comunidad'],
        business: ['las publicaciones están llegando a poca gente de su comunidad']
      }
    },
    offerIntro: {
      person: ['Te podemos ayudar con {s}.', 'Podríamos sumarte {s}.', 'Una idea para tu perfil: {s}.'],
      businessNamed: ['Les podemos ayudar con {s}.', 'Les podemos ofrecer {s}.', 'Una idea para {b}: {s}.', 'Podríamos sumarles {s}.'],
      businessAnon: ['Les podemos ayudar con {s}.', 'Les podemos ofrecer {s}.', 'Podríamos sumarles {s}.']
    },
    close: {
      person: [
        '¿Te paso gratis 3 mejoras concretas para tu perfil?',
        '¿Querés que te mande 2 ideas concretas, sin compromiso?',
        '¿Te interesa que te cuente cómo lo armaríamos en tu caso?'
      ],
      business: [
        '¿Les paso gratis 3 mejoras concretas para el perfil?',
        '¿Quieren que les mande 2 ideas concretas, sin compromiso?',
        '¿Les interesa que les cuente cómo lo armaríamos en su caso? Sin compromiso.'
      ]
    },
    shortOpen: {
      person: ['Hola {n}, vi @{u} y noté que {p}.', 'Hola {n}, en tu perfil @{u} me llamó la atención que {p}.'],
      business: ['Hola, soy de {ag} y vi @{u}: {p}.', 'Hola gente, soy de {ag}: en @{u} noté que {p}.']
    },
    shortClose: {
      person: ['¿Te paso gratis cómo lo arreglaría?', '¿Querés que te muestre gratis cómo lo arreglaría?'],
      business: ['¿Les paso gratis cómo lo arreglaría?', '¿Quieren que les muestre gratis cómo lo arreglaría?']
    },
    and: ' y ', inCity: ' de {c}'
  },
  pt: {
    greet: {
      person: ['Oi {n}! 👋', 'Olá {n}! ✨', 'Oi {n}, tudo bem? 🙌', 'Oi {n}! Como vai?'],
      businessNamed: ['Oi pessoal da {b}! 👋', 'Olá equipe da {b}! 🙌', 'Oi {b}! ✨'],
      businessAnon: ['Oi, tudo bem? 🙌', 'Olá! ✨', 'Oi pessoal! 👋']
    },
    intro: {
      person: [
        'Aqui é da {ag}. Vi o @{u}{ciudad} e gostei muito do seu trabalho.',
        'Sou da {ag}. Encontrei o @{u} procurando {rubro}{ciudad} e adorei a proposta.',
        'Aqui é da {ag} 💛 Vi o @{u} e dá pra ver o capricho no seu trabalho.'
      ],
      business: [
        'Aqui é da {ag}. Vi o perfil @{u}{ciudad} e gostei muito do que vocês fazem.',
        'Sou da {ag}. Encontrei o @{u} procurando {rubro}{ciudad} e adorei a proposta.',
        'Quem escreve é a {ag}. Passei pelo @{u} e dá pra ver o capricho de vocês.',
        'Somos a {ag}. Estamos olhando perfis de {rubro}{ciudad} e o @{u} chamou nossa atenção.',
        'Aqui é da {ag} 💛 Vi o @{u} e achei um projeto com muito potencial.'
      ]
    },
    followersNote: {
      person: [' Com {f} seguidores você já tem uma comunidade bacana.', ' Já são {f} seguidores, uma base ótima pra crescer.', ''],
      business: [' Com {f} seguidores vocês já têm uma comunidade bacana.', ' Já são {f} seguidores, uma base ótima pra crescer.', '']
    },
    problemsIntro: {
      person: [
        ' Te conto uma coisa que reparei no seu perfil: {p}.',
        ' Olhando o perfil, tem um detalhe que dá pra melhorar rápido: {p}.',
        ' Uma coisa que me chamou a atenção: {p}.'
      ],
      business: [
        ' Notei alguns pontos que podem estar fazendo vocês perderem pedidos: {p}.',
        ' Te conto uma coisa que reparei: {p}.',
        ' Olhando o perfil, tem detalhes que dá pra melhorar rápido: {p}.',
        ' Uma coisa que me chamou a atenção: {p}.'
      ]
    },
    problem: {
      noShop: {
        person: ['você ainda não tem uma loja online própria onde comprem direto', 'as vendas dependem de responder mensagens porque não tem loja online'],
        business: ['vocês ainda não têm uma loja online própria onde comprem direto', 'as vendas dependem de responder mensagens porque não tem loja online']
      },
      noSite: {
        person: ['você ainda não tem um site próprio para mostrar seu trabalho e receber orçamentos direto', 'os orçamentos dependem só de responder mensagens porque falta um site próprio'],
        business: ['vocês ainda não têm um site próprio para mostrar o trabalho e receber orçamentos direto', 'os orçamentos dependem só de responder mensagens porque falta um site próprio']
      },
      linkhubNamed: {
        person: ['o link da bio leva a um Linktree e não a um site próprio'],
        business: ['o link da bio leva a um Linktree e não a um site próprio']
      },
      linkhubGeneric: {
        person: ['o link da bio leva a um agregador de links e não a um site próprio'],
        business: ['o link da bio leva a um agregador de links e não a um site próprio']
      },
      store: {
        person: ['você paga mensalidade fixa pela loja online'],
        business: ['vocês pagam mensalidade fixa pela loja online']
      },
      inactiveRecent: {
        person: ['faz {d} dias que você não publica'],
        business: ['faz {d} dias que vocês não publicam']
      },
      inactiveLong: {
        person: ['faz um tempo que o perfil está sem publicações novas'],
        business: ['faz um tempo que o perfil está sem publicações novas']
      },
      highlights: {
        person: ['faltam destaques organizando preços, trabalhos e contato'],
        business: ['faltam destaques organizando preços, trabalhos e contato']
      },
      reels: {
        person: ['você quase não está usando reels para mostrar seu trabalho'],
        business: ['vocês quase não estão usando reels para mostrar o trabalho']
      },
      eng: {
        person: ['as publicações estão chegando a pouca gente da sua comunidade'],
        business: ['as publicações estão chegando a pouca gente da comunidade']
      }
    },
    offerIntro: {
      person: ['A gente pode te ajudar com {s}.', 'Podemos te oferecer {s}.', 'Uma ideia pro seu perfil: {s}.'],
      businessNamed: ['A gente pode ajudar vocês com {s}.', 'Podemos oferecer {s}.', 'Uma ideia para {b}: {s}.'],
      businessAnon: ['A gente pode ajudar vocês com {s}.', 'Podemos oferecer {s}.', 'Poderíamos somar {s}.']
    },
    close: {
      person: [
        'Posso te mandar grátis 3 melhorias concretas para o perfil?',
        'Quer que eu te mande 2 ideias concretas, sem compromisso?',
        'Te interessa saber como faríamos no seu caso?'
      ],
      business: [
        'Posso mandar grátis 3 melhorias concretas para o perfil de vocês?',
        'Querem que eu mande 2 ideias concretas, sem compromisso?',
        'Interessa saber como faríamos no caso de vocês? Sem compromisso.'
      ]
    },
    shortOpen: {
      person: ['Oi {n}, vi o @{u} e notei que {p}.', 'Oi {n}, no seu perfil @{u} me chamou a atenção que {p}.'],
      business: ['Oi, sou da {ag} e vi o @{u}: {p}.', 'Olá pessoal, sou da {ag}: no @{u} notei que {p}.']
    },
    shortClose: {
      person: ['Posso te mostrar grátis como eu arrumaria?', 'Quer que eu te mostre grátis como ficaria?'],
      business: ['Posso mostrar grátis como a gente arrumaria?', 'Querem que eu mostre grátis como ficaria?']
    },
    and: ' e ', inCity: ' de {c}'
  }
};

/** Versión A/B del primer mensaje: estable por prospecto (username/id), 50/50. */
export function messageVariantFor(p = {}) {
  const key = String(p?.username || p?.id || '').trim().replace(/^@/, '').toLowerCase();
  if (!key) return 'A';
  return hash(`${key}|ab`) % 2 ? 'B' : 'A';
}

/** Variante efectiva para guardar al contactar: 'GIFT' si el regalo ya está listo. */
export function outreachVariant(p = {}) {
  return giftReady(p) ? 'GIFT' : messageVariantFor(p);
}

/**
 * Mensaje personalizado y distinto para cada prospecto.
 * variant: 0 = el de siempre para ese usuario; 1, 2, … = otras versiones ("🔄 Otro mensaje").
 */
export function buildOutreachMessage(p, agencyName = 'Karen Studio', { variant = 0, senderName = '' } = {}) {
  // Con los reels de regalo ya hechos, el mensaje es otro: corto, de persona a persona y con el regalo
  if (giftReady(p)) return buildGiftFirstMessage(p, { senderName, agencyName, variant });
  const abVariant = (variant === 'A' || variant === 'B') ? variant : messageVariantFor(p);
  const lang = (p.country || detectCountry(p)) === 'BR' ? 'pt' : 'es';
  const t = TXT[lang];
  const seed = `${String(p.username || '').toLowerCase()}#${variant}`;
  const person = personFirstName(p.fullName, p.username);
  const bName = person ? '' : businessName(p);
  const voice = person ? 'person' : 'business';
  const rubro = rubroText(p, lang);
  const city = String(p.city || '').trim();
  const followers = Number(p.followers || 0);
  const vars = {
    n: person, b: bName, u: p.username, ag: agencyName,
    rubro,
    ciudad: city ? String(t.inCity).replace('{c}', city) : '',
    f: followers ? followers.toLocaleString(lang === 'pt' ? 'pt-BR' : 'es-AR') : ''
  };
  const fill = (s, extra = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => (extra[k] ?? vars[k] ?? ''));

  const greetPool = person ? t.greet.person : (bName ? t.greet.businessNamed : t.greet.businessAnon);
  const greet = fill(pick(greetPool, seed, 'g'));
  const intro = fill(pick(t.intro[voice], seed, 'i'));
  const followersNote = followers >= 500 ? fill(pick(t.followersNote[voice], seed, 'f')) : '';

  // Problemas reales del perfil (máximo 2, precisos según el modelo de negocio)
  const web = p.webPresence || classifyWebPresence(p.externalUrl, p.bio);
  const model = classifyBusinessModel(p);
  const keys = [];
  if (['none', 'whatsapp', 'social'].includes(web)) {
    keys.push([model.sellsProducts && !model.isServiceOrRental ? 'noShop' : 'noSite']);
  } else if (web === 'linkhub') {
    keys.push([/linktr\.ee|linktree/i.test(p.externalUrl || '') ? 'linkhubNamed' : 'linkhubGeneric']);
  } else if (web === 'store' && MONTHLY_STORE_RE.test(p.externalUrl || '')) {
    keys.push(['store']);
  }

  if (p.daysSinceLastPost > 60) keys.push(['inactiveLong']);
  else if (p.daysSinceLastPost > 10) keys.push(['inactiveRecent', { d: p.daysSinceLastPost }]);
  else if (p.highlightCount === 0) keys.push(['highlights']);
  else if (p.reelsShare !== null && p.reelsShare !== undefined && p.reelsShare < 0.3) keys.push(['reels']);

  if (keys.length < 2 && p.engagementRate !== null && p.engagementRate !== undefined && p.engagementRate < 1.5) keys.push(['eng']);

  const problems = keys.slice(0, 2).map(([k, extra], i) => fill(pick(t.problem[k][voice], seed, `p${k}${i}`), extra || {}));
  const problemText = problems.length ? fill(pick(t.problemsIntro[voice], seed, 'pi'), { p: problems.join(t.and) }) : '';

  // Versión B (A/B): 2 oraciones, UNA observación concreta y cierre sí/no, sin servicios
  if (abVariant === 'B') {
    const open = problems.length ? fill(pick(t.shortOpen[voice], seed, 'bo'), { p: problems[0] }) : fill(pick(t.intro[voice], seed, 'i'));
    const shortClose = fill(pick(t.shortClose[voice], seed, 'bc'));
    return `${open} ${shortClose}`.replace(/\s{2,}/g, ' ').trim();
  }

  // 1 servicio principal enfocado (el de mayor impacto para este negocio)
  const recommended = recommendServices({ ...p, webPresence: web }, p.flags || {});
  const primary = recommended[0] || (p.services && p.services[0]);
  const offerText = primary ? SERVICES[primary.id]?.pitch[lang] || '' : '';
  const offerPool = person ? t.offerIntro.person : (bName ? t.offerIntro.businessNamed : t.offerIntro.businessAnon);
  const offer = offerText ? ' ' + fill(pick(offerPool, seed, 'o'), { s: offerText }) : '';

  const close = ' ' + fill(pick(t.close[voice], seed, 'c'));
  return `${greet} ${intro}${followersNote}${problemText}${offer}${close}`.replace(/\s{2,}/g, ' ').trim();
}

// ── Seguimiento (Paso 9 del plan): recordatorio a los 3 días y, si sigue sin responder, el 2.º a los 4 días del 1.º ──
export const FOLLOW_UP_DAYS = 3;
export const SECOND_FOLLOW_UP_DAYS = 4;
export const MAX_FOLLOW_UPS = 2;

/** Fecha local (YYYY-MM-DD) en la zona horaria del proceso, no en UTC. */
export function localDay(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(x.getTime())) return '';
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

/** ¿Ese instante (ISO) cae en el mismo día local que `now`? */
export function isSameLocalDay(iso, now = new Date()) {
  const day = localDay(now);
  return Boolean(iso) && Boolean(day) && localDay(new Date(iso)) === day;
}

/** Le toca el seguimiento: contactado y sin respuesta; el 1.º a los 3 días del contacto, el 2.º a los 4 días del 1.º. */
export function isFollowUpDue(p, now = new Date()) {
  if (!p || p.status !== 'contacted') return false;
  const count = Number(p.followUpCount) || 0;
  if (count >= MAX_FOLLOW_UPS) return false;
  const isSecond = count >= 1;
  // Si falta la fecha del 1.º seguimiento (editado a mano o importado), se supone que salió a los 3 días del contacto
  const contacted = Date.parse(p.contactedAt || p.manualContactAt || '');
  const since = isSecond
    ? (Number.isFinite(Date.parse(p.followUpSentAt || '')) ? Date.parse(p.followUpSentAt) : contacted + FOLLOW_UP_DAYS * 86_400_000)
    : contacted;
  if (!Number.isFinite(since)) return false;
  return now.getTime() - since >= (isSecond ? SECOND_FOLLOW_UP_DAYS : FOLLOW_UP_DAYS) * 86_400_000;
}

const FOLLOW_TXT = {
  es: {
    greet: { person: ['Hola {n}! 👋', '¡Hola de nuevo, {n}!'], business: ['¡Hola de nuevo! 👋', 'Hola, ¿cómo va? 🙌'] },
    body: {
      person: [
        'Te escribí hace unos días por @{u}. Si te interesa, te mando las ideas sin compromiso.',
        'Retomo mi mensaje de hace unos días: tengo un par de ideas concretas para @{u}, ¿te las paso?'
      ],
      business: [
        'Les escribí hace unos días por @{u}. Si les interesa, les mando las ideas sin compromiso.',
        'Retomo mi mensaje de hace unos días: tenemos un par de ideas concretas para @{u}, ¿se las pasamos?'
      ]
    },
    close: { person: ['Si no es el momento, ¡no hay drama! 😊', 'Cualquier cosa me escribís.'], business: ['Si no es el momento, ¡no hay drama! 😊', 'Cualquier cosa nos escriben.'] }
  },
  pt: {
    greet: { person: ['Oi {n}! 👋', 'Oi de novo, {n}!'], business: ['Oi de novo! 👋', 'Oi, tudo bem? 🙌'] },
    body: {
      person: [
        'Te escrevi há alguns dias sobre o @{u}. Se tiver interesse, mando as ideias sem compromisso.',
        'Retomando minha mensagem de alguns dias atrás: tenho umas ideias concretas para o @{u}, posso mandar?'
      ],
      business: [
        'Escrevi para vocês há alguns dias sobre o @{u}. Se tiverem interesse, mando as ideias sem compromisso.',
        'Retomando nossa mensagem de alguns dias atrás: temos umas ideias concretas para o @{u}, podemos mandar?'
      ]
    },
    close: { person: ['Se não for o momento, tudo bem! 😊', 'Qualquer coisa é só chamar.'], business: ['Se não for o momento, tudo bem! 😊', 'Qualquer coisa é só chamar.'] }
  }
};

const LAST_FOLLOW_TXT = {
  es: {
    person: [
      "Último mensaje, prometido 🙂 Si algún día querés ver cómo quedaría tu contenido con nuestra mano, te armo una muestra gratis con tu marca. Solo respondé 'muestra'.",
      "No te quiero insistir: te dejo mi último mensaje. Si te sirve, te armo una muestra gratis de @{u} con tu marca, sin compromiso. Respondeme 'muestra' y te la mando.",
      "Te molesto con el último 🙂 La puerta queda abierta: si querés, te muestro una muestra gratis pensada para @{u}. Escribí 'muestra' y la preparamos."
    ],
    business: [
      "Último mensaje, prometido 🙂 Si en algún momento quieren ver cómo quedaría su contenido con nuestra mano, les armo una muestra gratis con su marca. Solo respondan 'muestra'.",
      "No les quiero insistir: este es mi último mensaje. Si les sirve, les armo una muestra gratis con su marca, sin compromiso. Respondan 'muestra' y se las mando.",
      "Los molesto con el último 🙂 La puerta queda abierta: si quieren, les muestro una muestra gratis pensada para @{u}. Escriban 'muestra' y la preparamos."
    ],
    giftPerson: [
      "Último mensaje, prometido 🙂 Tus reels siguen acá: tenés {k} hechos con tu marca, listos para usar gratis. Si querés te los paso: respondé 'reels'.",
      "No te quiero insistir: mis reels siguen disponibles gratis para vos, hechos con tu marca. Si te sirven respondé 'reels' y te los mando."
    ],
    giftBusiness: [
      "Último mensaje, prometido 🙂 Sus reels siguen acá: tienen {k} hechos con su marca, listos para usar gratis. Si quieren se los paso: respondan 'reels'.",
      "No les quiero insistir: los reels siguen disponibles gratis para ustedes, hechos con su marca. Si les sirven respondan 'reels' y se los mando."
    ]
  },
  pt: {
    person: [
      "Última mensagem, prometo 🙂 Se um dia quiser ver como ficaria seu conteúdo com a nossa mão, eu monto uma amostra grátis com a sua marca. É só responder 'amostra'.",
      "Não quero insistir: deixo minha última mensagem. Se fizer sentido, monto uma amostra grátis do @{u} com sua marca, sem compromisso. Responda 'amostra' que eu mando.",
      "Te incomodo com a última 🙂 A porta fica aberta: se quiser, mostro uma amostra grátis pensada para o @{u}. Escreva 'amostra' e preparamos."
    ],
    business: [
      "Última mensagem, prometo 🙂 Se algum dia quiserem ver como ficaria o conteúdo de vocês com a nossa mão, monto uma amostra grátis com a marca de vocês. É só responder 'amostra'.",
      "Não quero insistir: esta é minha última mensagem. Se fizer sentido, monto uma amostra grátis com a marca de vocês, sem compromisso. Respondam 'amostra' que eu mando.",
      "Incomodamos com a última 🙂 A porta fica aberta: se quiserem, mostramos uma amostra grátis pensada para o @{u}. Escrevam 'amostra' e preparamos."
    ],
    giftPerson: [
      "Última mensagem, prometo 🙂 Seus reels continuam aqui: você tem {k} feitos com a sua marca, prontos para usar de graça. Se quiser eu mando: responda 'reels'.",
      "Não quero insistir: os reels continuam disponíveis de graça para você, feitos com a sua marca. Se servir, responda 'reels' que eu mando."
    ],
    giftBusiness: [
      "Última mensagem, prometo 🙂 Os reels de vocês continuam aqui: vocês têm {k} feitos com a marca de vocês, prontos para usar de graça. Se quiserem eu mando: respondam 'reels'.",
      "Não quero insistir: os reels continuam disponíveis de graça para vocês, feitos com a marca de vocês. Se servir, respondam 'reels' que eu mando."
    ]
  }
};

/** Segundo mensaje corto (ES/PT), distinto por usuario. */
export function buildFollowUpMessage(p, agencyName = 'Karen Studio', { variant = 0 } = {}) {
  const isLast = (Number(p?.followUpCount) || 0) >= 1;
  const lang = (p.country || detectCountry(p)) === 'BR' ? 'pt' : 'es';
  const seed = `${String(p.username || '').toLowerCase()}#fu${variant}`;
  const person = personFirstName(p.fullName, p.username);
  const voice = person ? 'person' : 'business';
  const giftK = giftCount(p);
  const kText = giftK === 1 ? (lang === 'pt' ? 'um reel' : 'un reel') : `${giftK} reels`;
  const fill = s => String(s).replace(/\{(\w+)\}/g, (_, k) => ({ n: person, u: p.username, ag: agencyName, k: kText }[k] ?? ''));
  if (giftReady(p)) {
    if (!isLast) return buildGiftFollowUp(p);
    const lt = LAST_FOLLOW_TXT[lang];
    return fill(pick(person ? lt.giftPerson : lt.giftBusiness, seed, 'gl')).replace(/\s{2,}/g, ' ').trim();
  }
  if (isLast) {
    const lt = LAST_FOLLOW_TXT[lang];
    return fill(pick(lt[voice], seed, 'last')).replace(/\s{2,}/g, ' ').trim();
  }
  const t = FOLLOW_TXT[lang];
  return [pick(t.greet[voice], seed, 'g'), pick(t.body[voice], seed, 'b'), pick(t.close[voice], seed, 'c')]
    .map(fill).join(' ').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Reescribe el mensaje de contacto en frío con el pool local de IA para que cada persona
 * reciba un mensaje 100% único y humano (manteniendo idioma, tono y objetivo del mensaje base).
 * Si el pool no responde o la salida no pasa los controles, devuelve `baseMessage` intacto.
 */
export async function personalizeProspectMessageWithAI({
  prospect = {},
  agencyName = 'Karen Studio',
  baseMessage = '',
  isFollowUp = false,
  recentMessages = [],
  fetchImpl = fetch,
  apiKey
} = {}) {
  const fallback = String(baseMessage || '').trim();
  if (!fallback) return '';
  const lang = (prospect.country || detectCountry(prospect)) === 'BR' ? 'portugués de Brasil' : 'español rioplatense natural';
  const person = personFirstName(prospect.fullName, prospect.username);
  const voice = person ? `trato de persona (llamalo ${person})` : 'trato cercano a una marca o negocio';
  const avoid = (recentMessages || []).filter(Boolean).slice(-6).map((m, i) => `${i + 1}. "${String(m).slice(0, 120)}"`).join('\n');
  const ctxParts = [
    prospect.username ? `Usuario: @${String(prospect.username).replace(/^@/, '')}` : '',
    prospect.fullName ? `Nombre visible: ${String(prospect.fullName).slice(0, 60)}` : '',
    prospect.category || prospect.niche ? `Rubro: ${String(prospect.category || prospect.niche).slice(0, 60)}` : '',
    prospect.city ? `Ciudad: ${String(prospect.city).slice(0, 40)}` : '',
    prospect.bio ? `Bio: ${String(prospect.bio).replace(/\s+/g, ' ').slice(0, 180)}` : ''
  ].filter(Boolean).join(' | ');

  const coachingHint = buildSetterCoachingHint(prospect?.__db || null, { niche: prospect?.niche || '', country: prospect?.country || '' });
  const systemPrompt = buildTrainedSystemPrompt('prospect_outreach', {
    niche: prospect?.niche || '',
    includeLearned: false,
    extraRules: [
      `Sos un APPOINTMENT SETTER DE VENTAS de alto nivel escribiendo DMs de Instagram para "${agencyName}" (en ${lang}, ${voice}).`,
      `OBJETIVO REAL: lograr que la persona responda y abrir una conversación real de venta — NO vender en el primer mensaje ni sonar como agencia spam.`,
      `METODOLOGÍA SETTER OBLIGATORIA:`,
      `1. Apertura personalizada real (observación concreta del perfil/rubro/actividad, sin halagos falsos).`,
      `2. Señalar 1 sola oportunidad perdida o cuello de botella concreto (dolor real sin criticar ni abrumar).`,
      `3. Cerrar con 1 pregunta corta de baja fricción que invite a contestar "sí" o contar cómo lo manejan hoy (ej. si reciben consultas por DM, si quieren ver 2 ideas concretas, si lo llevan ellos o un equipo).`,
      `4. PROHIBIDO: frases cliché ("llevar tu marca al siguiente nivel", "soluciones integrales", "potenciar tus ventas"), párrafos largos, links, precios, listas con viñetas, markdown, comillas envolventes o placeholders entre llaves.`,
      `5. Largo: 1 a 2 oraciones cortas y humanas (máximo 250 caracteres), máximo 1 emoji, saludo distinto a los anteriores.`,
      `APRENDIZAJE Y ASESORAMIENTO: ${coachingHint}`,
      `Devolvé SOLO el texto final listo para enviar.`
    ].join('\n')
  });
  const userPrompt = [
    `Tipo: ${isFollowUp ? 'seguimiento corto y sin presión (retomar conversación, ofrecer 1 idea concreta o preguntar si sigue siendo prioridad)' : 'primer mensaje de prospección setter (observación real + 1 brecha + 1 pregunta fácil de responder)'}.`,
    ctxParts ? `Datos reales del perfil: ${ctxParts}.` : '',
    `Mensaje base a mejorar en poder de respuesta (mantener sentido e idioma): "${fallback}"`,
    avoid ? `NO repitas saludos, frases ni estructuras similares a estos mensajes ya enviados:\n${avoid}` : '',
    `Escribí el mensaje final:`
  ].filter(Boolean).join('\n');

  const res = await callFreeLlmApi({
    systemPrompt,
    userPrompt,
    profile: 'prospects',
    temperature: 0.9,
    maxTokens: 200,
    timeoutMs: 12_000,
    fetchImpl,
    apiKey
  });
  if (!res?.text) return fallback;
  const cleaned = res.text
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 35 || cleaned.length > 320) return fallback;
  if (/[{}]/.test(cleaned)) return fallback;
  if (/^(mensaje|respuesta|aquí|aqui)\s*:/i.test(cleaned)) return fallback;
  return cleaned;
}
