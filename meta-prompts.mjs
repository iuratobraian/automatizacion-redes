/**
 * meta-prompts.mjs — Prompts de video para Meta AI, por rubro y por cliente.
 * ─────────────────────────────────────────────────────────────
 * Un generador de video entiende mejor UNA escena por pedido que un brief largo. Por eso:
 *  - Gemini lee el brief del cliente y escribe campañas de 2-3 clips (gancho → problema/solución → cierre).
 *  - Cada clip se convierte en un prompt corto y concreto: personaje fijo + escena + cámara + luz + 1 frase.
 *  - La ficha del personaje se repite igual en cada clip (el generador no recuerda la ropa ni la cara).
 *  - Nada de textos, logos ni pantallas legibles dentro del video (los generadores los deforman):
 *    el nombre de la marca lo pone la Fábrica de Reels encima, y la voz se puede rehacer con VoxStudio.
 */
import { extractJson } from './gemini-growth.mjs';
import { formatDossierForPrompt, callStudioAiJson, normalizeContentTypeCode } from './karen-agency-vercel/api/_shared/studio-ks-bible.mjs';

export const STYLE_BLOCK = 'Video vertical 9:16, hiperrealista, como filmado con cámara profesional. Luz natural cinematográfica, profundidad de campo, cámara en mano suave con un cambio de plano. Personas con gestos y piel naturales, actuación creíble y relajada.';
export const AVOID_BLOCK = 'Sin textos, letras, logos ni pantallas legibles en la imagen. Sin aspecto de inteligencia artificial, sin piel plástica, sin caras congeladas, sin oficinas futuristas ni hologramas.';

/** Plantillas por rubro. `services` son ideas para repartir entre campañas (una por campaña). */
export const META_TEMPLATES = {
  agencia: {
    label: 'Agencia de marketing (Studio KS Marketing)',
    brand: 'Studio KS Marketing',
    audience: 'emprendedores y dueños de negocios argentinos que no tienen tiempo para sus redes',
    character: 'Mujer argentina de unos 30 años, pelo castaño ondulado a la altura de los hombros, blazer beige sobre remera blanca, aros dorados chicos, sonrisa natural',
    settings: ['oficina luminosa con plantas y escritorio de madera', 'local de un emprendedor con clientes', 'cafetería con laptop y celular', 'taller o showroom de un pequeño negocio'],
    services: [
      'gestión integral de redes sociales', 'planificación de contenidos', 'creación y edición de reels', 'carruseles, publicaciones e historias',
      'respuesta de comentarios y mensajes', 'seguimiento de consultas y potenciales clientes', 'panel privado para ver los objetivos',
      'tiendas online y catálogos', 'páginas web y landing pages', 'posicionamiento en buscadores', 'publicidad en Meta Ads y Google Ads',
      'publicaciones programadas automáticas', 'bots y agentes de inteligencia artificial', 'automatización de mensajes y calificación de consultas',
      'integraciones con WhatsApp, CRM y Google Drive', 'herramientas e integraciones a medida'
    ],
    voice: 'femenina, acento rioplatense con voseo, fresca, simpática y profesional'
  },
  local: {
    label: 'Negocio local / comercio',
    audience: 'vecinos y clientes de la zona',
    character: 'Dueño o dueña del negocio, de unos 35 años, ropa de trabajo prolija con los colores de la marca, actitud cercana',
    settings: ['el local abierto con clientes entrando', 'el mostrador atendiendo', 'la vereda del local por la mañana'],
    services: ['un producto estrella', 'la atención personalizada', 'una novedad o temporada', 'cómo encargar o reservar', 'detrás de escena del negocio'],
    voice: 'cercana, rioplatense, con voseo'
  },
  producto: {
    label: 'Tienda / producto',
    audience: 'personas que compran online',
    character: 'Mujer o varón de 25-35 años, ropa casual moderna, manos cuidadas mostrando el producto',
    settings: ['mesa con luz de ventana', 'uso del producto en casa', 'unboxing en un escritorio prolijo'],
    services: ['el producto en uso real', 'un detalle de calidad', 'cómo elegir el tamaño o modelo', 'el empaque y la entrega', 'un antes y después honesto'],
    voice: 'entusiasta y natural, rioplatense'
  },
  gastronomia: {
    label: 'Gastronomía',
    audience: 'gente de la zona que busca dónde comer o pedir',
    character: 'Cocinero o cocinera de unos 35 años, delantal oscuro, gorro o pelo recogido, manos en acción',
    settings: ['cocina profesional en plena preparación', 'plato servido en la mesa con luz cálida', 'el salón con clientes disfrutando'],
    services: ['el plato más pedido', 'cómo se prepara', 'una promo del día', 'cómo pedir por delivery', 'el ambiente del lugar'],
    voice: 'cálida y apetitosa, rioplatense'
  },
  estetica: {
    label: 'Estética / belleza / bienestar',
    audience: 'personas que cuidan su imagen y bienestar',
    character: 'Profesional de unos 30 años, ambo claro, pelo recogido, manos cuidadas',
    settings: ['gabinete luminoso y ordenado', 'sillón de atención con la clienta relajada', 'espejo con luz suave'],
    services: ['un tratamiento explicado simple', 'un antes y después honesto', 'un consejo de cuidado en casa', 'cómo reservar turno', 'el cuidado y la higiene del lugar'],
    voice: 'suave, confiable y cercana, rioplatense'
  },
  servicios: {
    label: 'Servicio profesional (consultorio, estudio, oficio)',
    audience: 'personas que necesitan resolver un problema concreto',
    character: 'Profesional de unos 40 años, ropa de trabajo prolija, actitud segura y amable',
    settings: ['escritorio o consultorio ordenado', 'trabajo en el lugar del cliente', 'explicando algo con las manos'],
    services: ['el problema más común que resuelve', 'un error frecuente de los clientes', 'cómo es el proceso paso a paso', 'por qué confiar', 'cómo pedir un presupuesto'],
    voice: 'clara y segura, rioplatense'
  }
};
export const TEMPLATE_IDS = Object.keys(META_TEMPLATES);

/** Plantilla que corresponde al cliente: la elegida o una deducida del rubro. */
export function templateFor(client = {}) {
  const chosen = client.metaAi?.template;
  if (META_TEMPLATES[chosen]) return { id: chosen, ...META_TEMPLATES[chosen] };
  const n = `${client.niche || ''} ${client.businessName || ''}`.toLowerCase();
  const id = /marketing|agencia|community|redes/.test(n) ? 'agencia'
    : /resto|bar|caf[eé]|comida|pizz|burger|parrill|sushi|empanad|panader|gastro|cocina|helad/.test(n) ? 'gastronomia'
      : /est[eé]tica|belleza|u[ñn]as|nail|pelu|spa|cosmet|depil|lash|makeup|maquill/.test(n) ? 'estetica'
        : /tienda|shop|store|ropa|indument|accesor|venta online|ecommerce|deco/.test(n) ? 'producto'
          : /abogad|contad|m[eé]dic|odont|psic|consultor|estudio|t[eé]cnic|plomer|electric|arquitect/.test(n) ? 'servicios'
            : 'local';
  return { id, ...META_TEMPLATES[id] };
}

/** Prompt final de un clip (lo que se le manda a Meta AI). */
export function clipPrompt({ character, scene, line, voice, brand }) {
  const speech = line ? ` La protagonista mira a cámara y dice en español argentino rioplatense, con voz ${voice || 'natural'}: "${line}".` : '';
  return `${STYLE_BLOCK} Personaje (igual en todos los clips): ${character}. Escena: ${scene}.${speech} ${brand ? `Es para la marca ${brand}, pero no aparece ningún logo ni texto.` : ''} ${AVOID_BLOCK}`.replace(/\s+/g, ' ').trim();
}

export function buildCampaignPrompt({ client, tpl, count, brief = '', insights = null, usedServices = [], usedLines = [], usedTitles = [] }) {
  const brand = tpl.brand || client.businessName || 'la marca';
  const pool = tpl.services.filter(s => !usedServices.includes(s));
  const dossier = formatDossierForPrompt(client);
  const avoidLines = (Array.isArray(usedLines) ? usedLines : []).filter(Boolean).slice(-14);
  const avoidTitles = (Array.isArray(usedTitles) ? usedTitles : []).filter(Boolean).slice(-12);
  return `Sos el AGENTE MASTER de Studio KS Marketing: director creativo y productor audiovisual de campañas cortas de alta retención para Instagram, TikTok y Reels.
Escribí ${count} campaña(s) de video para ${brand}${client.niche ? ` (${client.niche})` : ''}. Público: ${tpl.audience}.
${brief ? `Indicaciones de la marca: ${String(brief).slice(0, 1500)}` : ''}
${dossier ? `Dossier real del cliente (usalo como fuente de dolores, mitos, series y cosas prohibidas):\n${dossier}` : ''}
${insights?.rules?.length ? `Lo que mejor funcionó en esta cuenta: ${insights.rules.slice(0, 5).join(' / ')}` : ''}
Temas posibles (UNO por campaña, sin repetir): ${(pool.length ? pool : tpl.services).join('; ')}.
Lugares posibles: ${tpl.settings.join('; ')}.
${avoidTitles.length ? `Títulos/ganchos ya usados (PROHIBIDO repetir o parecerse): ${avoidTitles.join(' | ')}` : ''}
${avoidLines.length ? `Frases habladas recientes (inventá frases 100% nuevas): ${avoidLines.join(' | ')}` : ''}

Cada campaña cuenta una historia completa en 2 o 3 clips consecutivos de 8 a 10 segundos con continuidad visual, de vestuario y sonora:
- Clip 1 GANCHO: una situación cotidiana real que detenga el scroll en el primer segundo ("eso me pasa a mí"), con acción concreta en cámara desde el cuadro 1 (sin introducciones vacías).
- Clip 2 PROBLEMA Y SOLUCIÓN: qué cuesta no resolverlo y cómo lo resuelve ${brand} con un detalle verificable.
- Clip 3 (opcional) RECOMPENSA Y CTA: la tranquilidad u orden que se gana e invitación directa a escribir o consultar a ${brand}.
Reglas de producción audiovisual:
- Cada escena ("scene") debe especificar: escenario concreto, acción visible, expresión facial/gestual, encuadre/movimiento de cámara (ej. plano medio con leve paneo o acercamiento) e iluminación natural coherente.
- Frases cortas y naturales para hablar a cámara (máx. 14 palabras por clip), español rioplatense con voseo, nombrar a ${brand} en el clip 2 o 3.
- Prohibido: sin URL, sin inventar resultados, cifras, clientes ni testimonios, sin prometer ventas, sin enumerar servicios, sin frases publicitarias vacías ni pedir textos/logos dentro de la imagen generada.

Respondé SOLO este JSON:
{"campaigns":[{"title":"","service":"","contentType":"A|B|C|D|E|F|G","seriesName":"","hook":"","clips":[{"scene":"qué pasa, dónde, expresión, iluminación y movimiento de cámara","line":"lo que dice la protagonista"}]}]}`;
}

/** Campañas listas para el bot: cada clip ya con su prompt final. */
export function finalizeCampaigns(raw, { client, tpl, maxClips }) {
  const brand = tpl.brand || client.businessName || '';
  const list = Array.isArray(raw?.campaigns) ? raw.campaigns : [];
  const out = [];
  let budget = maxClips;
  for (const c of list) {
    const clips = (Array.isArray(c.clips) ? c.clips : []).filter(x => x && x.scene).slice(0, 3);
    if (!clips.length || budget <= 0) continue;
    const take = clips.slice(0, budget);
    budget -= take.length;
    out.push({
      id: `mc_${Date.now().toString(36)}_${out.length + 1}`,
      title: String(c.title || c.service || 'Campaña').slice(0, 80),
      service: String(c.service || '').slice(0, 80),
      contentType: normalizeContentTypeCode(c.contentType || ''),
      seriesName: String(c.seriesName || '').slice(0, 80),
      hook: String(c.hook || '').slice(0, 120),
      clips: take.map(x => ({
        scene: String(x.scene).slice(0, 400),
        line: String(x.line || '').replace(/["“”]/g, '').slice(0, 120),
        prompt: clipPrompt({ character: tpl.character, scene: String(x.scene).slice(0, 400), line: String(x.line || '').replace(/["“”]/g, '').slice(0, 120), voice: tpl.voice, brand })
      }))
    });
  }
  return out;
}

/** Sin IA: campañas simples armadas con la plantilla (rotando escenas y frases distintas). */
export function fallbackCampaigns({ client, tpl, maxClips, seed = Date.now() }) {
  const brand = tpl.brand || client.businessName || 'la marca';
  const out = [];
  let k = Math.abs(Math.floor(seed / 1000)) % tpl.services.length;
  let budget = maxClips;
  const variantSet = (service, place, vIdx) => {
    const variants = [
      [
        { scene: `En ${place}, la persona mira el celular, suspira y lo apoya sobre la mesa. Plano medio que se acerca a su cara.`, line: `¿Otra semana donde ${service} queda para el último momento?` },
        { scene: `Mismo lugar. Se sienta con calma frente a su espacio de trabajo y habla directo a cámara. Plano corto.`, line: `En ${brand} ordenamos ${service} con un paso a paso simple.` },
        { scene: `Mismo lugar, más despejado y luminoso. Sonríe tranquila mirando a cámara. Plano general suave.`, line: `Escribinos a ${brand} y te mostramos cómo empezar.` }
      ],
      [
        { scene: `En ${place}, toma un café mientras revisa pendientes con gesto pensativo. Cámara en mano leve.`, line: `El error que más tiempo cuesta hoy tiene que ver con ${service}.` },
        { scene: `Mismo lugar. Muestra con las manos cómo organiza la tarea con seguridad. Plano medio.`, line: `Por eso en ${brand} resolvemos ${service} sin vueltas ni improvisar.` },
        { scene: `Mismo lugar, ambiente relajado al cerrar la jornada. Mirada cómplice a cámara.`, line: `Mandanos un mensaje a ${brand} y lo charlamos.` }
      ],
      [
        { scene: `En ${place}, arranca el día revisando una libreta y niega suavemente con la cabeza. Luz natural lateral.`, line: `Si sentís que improvisás con ${service}, no estás solo.` },
        { scene: `Mismo lugar. Se inclina un poco hacia cámara y explica con gesto cercano. Plano medio corto.`, line: `En ${brand} te acompañamos con ${service} para que trabajes con claridad.` },
        { scene: `Mismo lugar, todo ordenado y listo. Saludo amable antes de seguir con el día.`, line: `Consultanos hoy en ${brand} y vemos tu caso.` }
      ],
      [
        { scene: `En ${place}, ordena la mesa con ritmo tranquilo y mira a cámara de pronto. Corte sutil a plano medio.`, line: `Hablemos en serio: ¿qué tan prolijo tenés hoy ${service}?` },
        { scene: `Mismo lugar. Explica con tono sereno mientras apoya los brazos sobre el escritorio. Luz suave.`, line: `Cuando ${brand} se ocupa de ${service}, recuperás foco en lo importante.` },
        { scene: `Mismo lugar, gesto de alivio y sonrisa natural. Leve retroceso de cámara.`, line: `Si querés ordenarlo, escribinos a ${brand}.` }
      ],
      [
        { scene: `En ${place}, observa una pantalla un segundo, la cierra despacio y mira a cámara. Plano cercano.`, line: `Dejar ${service} al azar termina saliendo más caro de lo que parece.` },
        { scene: `Mismo lugar. Asiente con calma y enumera mentalmente con los dedos. Plano medio.`, line: `En ${brand} encaramos ${service} con criterio y seguimiento real.` },
        { scene: `Mismo lugar, luz cálida de tarde. Se despide con una sonrisa genuina.`, line: `Contanos qué necesitás en ${brand} y arrancamos.` }
      ]
    ];
    return variants[vIdx % variants.length];
  };
  while (budget > 0 && out.length < 5) {
    const service = tpl.services[k % tpl.services.length];
    const place = tpl.settings[k % tpl.settings.length];
    const scenes = variantSet(service, place, k).slice(0, Math.min(3, budget));
    budget -= scenes.length;
    out.push({
      id: `mc_${Date.now().toString(36)}_${out.length + 1}`,
      title: `${service[0].toUpperCase()}${service.slice(1)}`,
      service,
      hook: scenes[0].line,
      clips: scenes.map(x => ({ ...x, prompt: clipPrompt({ character: tpl.character, scene: x.scene, line: x.line, voice: tpl.voice, brand }) }))
    });
    k++;
  }
  return out;
}

/** Campañas del día para un cliente (IA si hay conexión; si no, plantilla variada). */
export async function buildMetaCampaigns({ apiKey, client, maxClips = 5, fetchImpl = fetch, insights = null }) {
  const tpl = templateFor(client);
  const hist = Array.isArray(client.metaAi?.history) ? client.metaAi.history : [];
  const usedServices = hist.slice(-12).map(h => h.service).filter(Boolean);
  const usedLines = hist.slice(-20).flatMap(h => Array.isArray(h.lines) ? h.lines : (h.line ? [h.line] : [])).filter(Boolean);
  const usedTitles = hist.slice(-15).map(h => h.title || h.hook).filter(Boolean);
  const count = Math.max(1, Math.ceil(maxClips / 2.5));
  const prompt = buildCampaignPrompt({ client, tpl, count, brief: client.metaAi?.brief || '', insights, usedServices, usedLines, usedTitles });
  try {
    const aiRes = await callStudioAiJson({
      prompt,
      expectArray: false,
      temperature: 0.9,
      maxOutputTokens: 4096,
      geminiKey: apiKey || '',
      fetchImpl
    });
    const campaigns = finalizeCampaigns(aiRes.data, { client, tpl, maxClips });
    if (campaigns.length) return { source: aiRes.provider.toLowerCase(), provider: aiRes.provider, template: tpl.id, campaigns };
  } catch (e) {
    console.warn('[META-PROMPTS] IA no armó las campañas, uso la plantilla:', e.message);
  }
  return { source: 'plantilla', provider: 'Plantilla local', template: tpl.id, campaigns: fallbackCampaigns({ client, tpl, maxClips }) };
}
