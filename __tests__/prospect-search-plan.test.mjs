import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyWebPresence, scoreProspect, buildOutreachMessage, todaysSearch, planForPanel,
  NICHE_ROTATION, MIN_FOLLOWERS, detectCountry, recommendServices, capProspects, assignmentFor
} from '../prospect-search-plan.mjs';
import { personFirstName } from '../prospect-messages.mjs';

test('classifyWebPresence distingue sin web, WhatsApp, Linktree, tienda y landing', () => {
  assert.equal(classifyWebPresence('', 'Uñas esculpidas en Rosario'), 'none');
  assert.equal(classifyWebPresence('https://wa.me/5493410000000'), 'whatsapp');
  assert.equal(classifyWebPresence('https://linktr.ee/minegocio'), 'linkhub');
  assert.equal(classifyWebPresence('https://www.facebook.com/minegocio'), 'social');
  assert.equal(classifyWebPresence('https://minegocio.mitiendanube.com'), 'store');
  assert.equal(classifyWebPresence('https://minhaloja.nuvemshop.com.br'), 'store');
  assert.equal(classifyWebPresence('https://minegocio.com.ar'), 'landing');
  assert.equal(classifyWebPresence('', 'Comprá en www.minegocio.com.ar'), 'landing');
});

const base = {
  username: 'cafe_lupe', fullName: 'Lupe Café', category: 'Cafetería', bio: 'Cafetería de especialidad 🍰',
  isBusiness: true, followers: 2400, posts: 40, externalUrl: '', highlightCount: 0, hasContact: false,
  daysSinceLastPost: 15, reelsShare: 0.1, engagementRate: 0.8, isPrivate: false
};

test('un negocio sin web, desordenado y mal posicionado es prospecto caliente', () => {
  const r = scoreProspect(base);
  assert.ok(r.score >= 70, `score ${r.score}`);
  assert.equal(r.webPresence, 'none');
  assert.equal(r.country, 'AR');
  assert.ok(r.flags.noWeb && r.flags.disorganized && r.flags.lowPositioning);
  assert.ok(r.diagnosis.web.length && r.diagnosis.order.length && r.diagnosis.position.length);
  const ids = r.services.map(s => s.id);
  assert.ok(ids.includes('landing') && ids.includes('redes'), ids.join(','));
  assert.ok(!ids.includes('avatar'), `cafetería no debe recibir avatar: ${ids.join(',')}`);
});

test('si ya tiene tienda con mensualidad sigue sirviendo: se le ofrece TiendaCloud pago único', () => {
  const r = scoreProspect({ ...base, externalUrl: 'https://lupe.mitiendanube.com' });
  assert.ok(r.score >= 45, `score ${r.score}`);
  assert.equal(r.services[0].id, 'tiendacloud');
  assert.match(r.services[0].why, /pago único/);
  const msg = buildOutreachMessage({ ...base, externalUrl: 'https://lupe.mitiendanube.com', webPresence: 'store', services: r.services });
  assert.match(msg, /sin mensualidad/);
});

test('cuentas sin seguidores, privadas o agencias quedan afuera', () => {
  assert.equal(scoreProspect({ ...base, followers: MIN_FOLLOWERS - 1 }).score, 0);
  assert.equal(scoreProspect({ ...base, bio: 'Agencia de marketing digital' }).score, 0);
  assert.equal(scoreProspect({ ...base, isPrivate: true }).score, 0);
});

test('el mensaje en español nombra problemas reales, servicios y la agencia', () => {
  const r = scoreProspect(base);
  const msg = buildOutreachMessage({ ...base, ...r }, 'Karen Studio');
  assert.match(msg, /@cafe_lupe/);
  assert.match(msg, /web propia/);
  assert.match(msg, /15 días/);
  assert.match(msg, /Karen Studio/);
  assert.doesNotMatch(msg, /Hola Lupe!/, 'Lupe Café es un negocio: no se saluda como persona');
  assert.doesNotMatch(msg, /\{\w+\}/, 'no quedan variables sin reemplazar');
});

test('saluda por el nombre solo si es una persona', () => {
  const r = scoreProspect({ ...base, fullName: 'Sofía Pérez', username: 'nailsbysofi' });
  assert.match(buildOutreachMessage({ ...base, ...r, fullName: 'Sofía Pérez', username: 'nailsbysofi' }), /Sofía/);
  assert.equal(personFirstName('Barberia Popular', 'barberiapopular'), '');
  assert.equal(personFirstName('Black Chair Barbería', 'blackchair'), '');
  assert.equal(personFirstName('Sofía Pérez', 'nailsbysofi'), 'Sofía');
});

test('los mensajes son distintos entre prospectos y "otro mensaje" da otra versión', () => {
  const users = ['barberiapopular', 'blackchairbarberia', 'barbershopcordoba', 'cafe_lupe', 'deco_lunar', 'nails.by.sofi', 'velas_mar', 'lupe.pasteleria'];
  const msgs = users.map(u => { const p = { ...base, username: u, fullName: '' }; return buildOutreachMessage({ ...p, ...scoreProspect(p) }); });
  assert.equal(new Set(msgs).size, users.length);
  const firstSentences = new Set(msgs.map(m => m.split('.')[0].replace(/@\S+/g, '')));
  assert.ok(firstSentences.size >= 3, `aperturas distintas: ${firstSentences.size}`);
  const p = { ...base, ...scoreProspect(base) };
  assert.equal(buildOutreachMessage(p), buildOutreachMessage(p), 'mismo usuario y variante = mismo mensaje');
  assert.notEqual(buildOutreachMessage(p, 'Karen Studio', { variant: 1 }), buildOutreachMessage(p));
});

test('Brasil: detecta el país y escribe en portugués', () => {
  const br = { ...base, username: 'unhas_da_bia', fullName: 'Bia Souza', category: 'Salão de beleza', bio: 'Unhas em gel 💅 Agende pelo WhatsApp' };
  assert.equal(detectCountry(br, 'unhasdecoradas'), 'BR');
  assert.equal(detectCountry(br, ''), 'BR');
  assert.equal(detectCountry(base, 'unasrosario'), 'AR');
  const r = scoreProspect({ ...br, country: 'BR' });
  const msg = buildOutreachMessage({ ...br, ...r });
  assert.match(msg, /^(Oi|Olá) Bia/);
  assert.match(msg, /(loja online|site próprio)/);
  assert.doesNotMatch(msg, /\b(Hola|tienda)\b/);
});

test('recommendServices sugiere SEO y publicidad cuando ya tiene web y no llega', () => {
  const ids = recommendServices({ ...base, externalUrl: 'https://lupe.com.ar', webPresence: 'landing' }, { lowPositioning: true }).map(s => s.id);
  assert.ok(ids.includes('seo') && ids.includes('ads'), ids.join(','));
});

test('el plan rota los rubros foco por día (sin saltear) y busca en Argentina y Brasil', () => {
  const ids = NICHE_ROTATION.map(n => n.id);
  for (const id of ['comida', 'estetica', 'peluqueria', 'indumentaria', 'infantil', 'marroquineria', 'bazar', 'jugueteria', 'ferreteria', 'eventos', 'inmobiliaria', 'gimnasio', 'medicos', 'odontologia', 'juridico', 'talleres']) assert.ok(ids.includes(id), id);
  const lunes = todaysSearch(new Date(2026, 11, 14));
  assert.equal(lunes.byCountry.AR.length, 2);
  assert.equal(lunes.byCountry.BR.length, 2);
  assert.equal(lunes.hashtags.length, 4);
  assert.equal(todaysSearch(new Date(2026, 11, 14), ['BR']).hashtags.length, 2);
  const seen = new Set();
  for (let i = 0; i < NICHE_ROTATION.length; i++) seen.add(todaysSearch(new Date(2026, 11, 14 + i)).niche);
  assert.equal(seen.size, NICHE_ROTATION.length);
  const panel = planForPanel(new Date(2026, 11, 14));
  assert.ok(panel.steps.length >= 8);
  assert.equal(panel.rotation.length, NICHE_ROTATION.length);
  assert.equal(panel.rotation.filter(n => n.today).length, 1);
  assert.equal(panel.services.length, 7);
});

test('rubros agregados a mano: entran en la rotación, se reconocen y se pueden forzar', async () => {
  const { normalizeCustomNiche, nicheList, matchesNiche } = await import('../prospect-search-plan.mjs');
  const optica = normalizeCustomNiche({ label: 'Ópticas', keywords: 'óptica, anteojos', hashtagsBR: 'ótica, #oculosdegrau' });
  assert.equal(optica.id, 'custom-opticas');
  assert.deepEqual(optica.AR.hashtags, ['optica', 'anteojos']);
  assert.deepEqual(optica.BR.hashtags, ['otica', 'oculosdegrau']);
  assert.throws(() => normalizeCustomNiche({ label: 'ab' }));
  const custom = [JSON.parse(JSON.stringify(optica)), { label: '' }]; // como queda guardado en la db
  assert.equal(nicheList(custom).length, NICHE_ROTATION.length + 1);
  const forced = todaysSearch(new Date(2026, 11, 14), ['AR', 'BR'], custom, 'custom-opticas');
  assert.equal(forced.niche, 'custom-opticas');
  assert.ok(forced.byCountry.AR.length && forced.byCountry.BR.length);
  assert.equal(planForPanel(new Date(2026, 11, 14), ['AR', 'BR'], custom).rotation.length, NICHE_ROTATION.length + 1);
  assert.ok(matchesNiche({ username: 'optica_sol', bio: 'Anteojos recetados' }, 'custom-opticas', custom));
  assert.ok(!matchesNiche({ username: 'pizzas_juan', bio: 'Pizzas a la piedra' }, 'custom-opticas', custom));
});

test('detectCountry reconoce BH/BR por fullName, source y portugués, y no confunde español con BR', () => {
  assert.equal(detectCountry({
    username: 'decor.festabh',
    fullName: 'Decor Festa BH',
    bio: 'Transformando celebrações com locação de peças, móveis e confecção de balões',
    source: 'DuckDuckGo: site:instagram.com decoração e velas Belo Horizonte'
  }), 'BR');
  assert.equal(detectCountry({
    username: 'belaflordecoracoesbh',
    fullName: 'Bela Flor Decorações',
    bio: 'Pegue & Monte e Decoração de festas'
  }), 'BR');
  assert.equal(detectCountry({
    username: 'mf_decoracoesbh',
    fullName: 'ALUGUEL DE DECORAÇÃO - Belo Horizonte Mg',
    bio: '📍 Céu Azul | Belo Horizonte - MG\n📲 Orçamentos'
  }), 'BR');
  assert.equal(detectCountry({
    username: 'rosario_decoracion',
    fullName: 'Rosario_Decoracion',
    bio: 'Tienda física pago contra entrega para todo santo Domingo.\nEnvío para todo el país.',
    source: 'DuckDuckGo: site:instagram.com decoración Rosario'
  }), 'AR');
});

test('decor.festabh: negocio de alquiler/decoración de fiestas no recibe Avatar Real ni TiendaCloud', () => {
  const decor = {
    username: 'decor.festabh',
    fullName: 'Decor Festa BH',
    category: '',
    bio: 'Producto/servicio\nTransformando celebrações com locação de peças, móveis e confecção de balões ✨\nPor Débora & Bruno\n📲 (31) 99836-4383',
    externalUrl: 'https://linktr.ee/decorfesta',
    followers: 9063,
    posts: 590,
    isBusiness: true,
    reelsShare: 0,
    daysSinceLastPost: 0,
    highlightCount: 7,
    country: 'BR',
    niche: 'Deco, hogar y hecho a mano'
  };
  const r = scoreProspect(decor);
  const ids = r.services.map(s => s.id);
  assert.ok(!ids.includes('avatar'), `no debe ofrecer avatar: ${ids.join(',')}`);
  assert.ok(!ids.includes('tiendacloud'), `no debe ofrecer tiendacloud: ${ids.join(',')}`);
  assert.ok(ids.includes('landing') && ids.includes('redes'), ids.join(','));
  const msg = buildOutreachMessage({ ...decor, ...r });
  assert.doesNotMatch(msg, /Avatar Real/i);
  assert.doesNotMatch(msg, /TiendaCloud/i);
  assert.doesNotMatch(msg, /loja própria onde comprem na hora/i);
  assert.doesNotMatch(msg, /procurando deco\b/i);
});

test('marca personal experta con pocos reels SÍ recibe Avatar Real', () => {
  const nutri = {
    ...base,
    username: 'lic_carla_nutri',
    fullName: 'Carla Gómez',
    category: 'Nutricionista',
    bio: 'Nutricionista clínica • Consultorio y asesoría online • Turnos por WhatsApp',
    reelsShare: 0.1
  };
  const r = scoreProspect(nutri);
  assert.ok(r.services.some(s => s.id === 'avatar'), r.services.map(s => s.id).join(','));
});

test('tienda de productos físicos (velas/deco) recibe TiendaCloud y redes, no Avatar Real', () => {
  const shop = {
    ...base,
    username: 'benditorosariovelas',
    fullName: 'Bendito Rosario | Velas artesanales',
    category: 'Tienda de velas',
    bio: 'Velas de soja y Refill 🕯️ Envíos a todo el país',
    reelsShare: 0,
    daysSinceLastPost: 20
  };
  const r = scoreProspect(shop);
  const ids = r.services.map(s => s.id);
  assert.ok(ids.includes('tiendacloud') && ids.includes('redes'), ids.join(','));
  assert.ok(!ids.includes('avatar'), ids.join(','));
});

test('reglas de calidad: linkhub no-Linktree, threads.com, inactividad larga y sin @ duplicado', () => {
  assert.equal(classifyWebPresence('https://www.threads.com/@rosario_decoracion', ''), 'social');
  const taplinkMsg = buildOutreachMessage({ ...base, username: 'sobrerorosario', fullName: 'SOBRERO ROSARIO | Muebles & Deco', externalUrl: 'https://sobrerorosario.taplink.bio/', webPresence: 'linkhub' });
  assert.doesNotMatch(taplinkMsg, /Linktree/i);

  const oldMsg = buildOutreachMessage({ ...base, username: 'decoar.rosario', fullName: 'DecoAr', daysSinceLastPost: 877 });
  assert.doesNotMatch(oldMsg, /877/);

  for (const fullName of ['', 'Rosario_Decoracion']) {
    const msg = buildOutreachMessage({ ...base, username: 'rosario_decoracion', fullName });
    const count = (msg.match(/@rosario_decoracion/g) || []).length;
    assert.equal(count, 1, `@username debe aparecer 1 sola vez (fue ${count}): ${msg}`);
  }
});

test('localDay usa la fecha local, no la de UTC', async () => {
  const { localDay, isSameLocalDay } = await import('../prospect-messages.mjs');
  const d = new Date(2026, 11, 16, 23, 30); // 16/12 a las 23:30 hora local
  assert.equal(localDay(d), '2026-12-16');
  assert.equal(isSameLocalDay(d.toISOString(), new Date(2026, 11, 16, 9, 0)), true);
  assert.equal(isSameLocalDay(d.toISOString(), new Date(2026, 11, 17, 0, 5)), false);
  assert.equal(isSameLocalDay('', d), false);
});

test('isFollowUpDue: solo contactados, sin respuesta, 1.º a los 3 días y 2.º a los 4 días del 1.º', async () => {
  const { isFollowUpDue } = await import('../prospect-messages.mjs');
  const now = new Date('2026-12-16T15:00:00Z');
  const daysAgo = n => new Date(now.getTime() - n * 86_400_000).toISOString();
  assert.equal(isFollowUpDue({ status: 'contacted', contactedAt: daysAgo(3) }, now), true);
  assert.equal(isFollowUpDue({ status: 'contacted', manualContactAt: daysAgo(4) }, now), true);
  assert.equal(isFollowUpDue({ status: 'contacted', contactedAt: daysAgo(2) }, now), false);
  assert.equal(isFollowUpDue({ status: 'replied', contactedAt: daysAgo(5) }, now), false);
  assert.equal(isFollowUpDue({ status: 'contacted', contactedAt: daysAgo(5), followUpCount: 1 }, now), false);
  assert.equal(isFollowUpDue({ status: 'contacted', contactedAt: daysAgo(5), followUpCount: 1, followUpSentAt: daysAgo(4) }, now), true);
  assert.equal(isFollowUpDue({ status: 'contacted', contactedAt: daysAgo(5), followUpCount: 1, followUpSentAt: daysAgo(3) }, now), false);
  // Sin fecha del 1.º seguimiento: se supone a los 3 días del contacto (3 + 4 = 7 días)
  assert.equal(isFollowUpDue({ status: 'contacted', contactedAt: daysAgo(8), followUpCount: 1 }, now), true);
  assert.equal(isFollowUpDue({ status: 'contacted', contactedAt: daysAgo(10), followUpCount: 2, followUpSentAt: daysAgo(4) }, now), false);
  assert.equal(isFollowUpDue({ status: 'contacted' }, now), false);
});

test('buildFollowUpMessage arma un recordatorio corto en ES o PT y un último mensaje distinto', async () => {
  const { buildFollowUpMessage } = await import('../prospect-messages.mjs');
  const ar = { username: 'velas.rosario', fullName: 'Velas Rosario', country: 'AR' };
  const br = { username: 'doces.bh', fullName: 'Doces BH', country: 'BR' };
  const msgAr = buildFollowUpMessage(ar);
  const msgBr = buildFollowUpMessage(br);
  assert.match(msgAr, /@velas\.rosario/);
  assert.match(msgAr, /hace unos días/);
  assert.match(msgBr, /@doces\.bh/);
  assert.match(msgBr, /alguns dias/);
  assert.ok(msgAr.length < 260 && msgBr.length < 260);
  assert.equal(msgAr, buildFollowUpMessage(ar));
  const lastAr = buildFollowUpMessage({ ...ar, followUpCount: 1 });
  const lastBr = buildFollowUpMessage({ ...br, followUpCount: 1 });
  assert.notEqual(lastAr, msgAr);
  assert.notEqual(lastBr, msgBr);
  assert.match(lastAr, /[Úú]ltimo/);
  assert.match(lastBr, /[Úú]ltima/);
  assert.match(lastAr, /'muestra'/);
  assert.match(lastBr, /'amostra'/);
});

test('messageVariantFor: estable y reparte A y B; variante B es corta y sin lista de servicios', async () => {
  const { messageVariantFor, outreachVariant } = await import('../prospect-messages.mjs');
  const p = { ...base, ...scoreProspect(base) };
  assert.equal(messageVariantFor(p), messageVariantFor(p), 'mismo prospecto = misma variante');
  const counts = { A: 0, B: 0 };
  for (let i = 0; i < 100; i++) counts[messageVariantFor({ username: `prospecto_${i}` })]++;
  assert.ok(counts.A > 30 && counts.B > 30, `A=${counts.A} B=${counts.B}`);
  assert.equal(outreachVariant(p), messageVariantFor(p));
  assert.equal(outreachVariant({ ...p, gift: { reels: [{}, {}, {}] } }), 'GIFT');
  const a = buildOutreachMessage(p, 'Karen Studio', { variant: 'A' });
  const b = buildOutreachMessage(p, 'Karen Studio', { variant: 'B' });
  assert.notEqual(a, b);
  assert.ok(b.length < a.length, 'B es más corta');
  assert.match(b, /¿(Te|Les) paso gratis cómo lo arreglaría\?|¿(Querés|Quieren) que (te|les) muestre gratis cómo lo arreglaría\?/);
  assert.ok(b.split(/[.?!]+(?:\s|$)/).filter(s => s.trim()).length <= 2, `B tiene más de 2 oraciones: ${b}`);
  assert.doesNotMatch(b, /\{\w+\}/, 'no quedan variables sin reemplazar');
});

test('filtros duros: cuenta personal, creador, cadena y +80k no califican', () => {
  const personal = { username: 'juli.de.casa', fullName: 'Juli', bio: 'Mamá de 2 🌸 Rosario', isBusiness: false, followers: 1500, posts: 20, isPrivate: false };
  assert.equal(scoreProspect(personal).score, 0);
  assert.match(scoreProspect(personal).reasons[0], /No parece un negocio/);
  const creator = { ...personal, fullName: 'Majo', bio: 'Creadora de contenido ✨ lifestyle', isBusiness: true, category: 'Creador digital' };
  assert.match(scoreProspect(creator).reasons[0], /Creador de contenido/);
  const chain = { ...base, bio: 'Deco para tu casa. 25 sucursales en todo el país' };
  assert.match(scoreProspect(chain).reasons[0], /Cadena o franquicia/);
  assert.equal(scoreProspect({ ...base, followers: 120000 }).score, 0);
  assert.ok(scoreProspect(base).score >= 70, 'el negocio real sigue calificando');
});

test('matchesNiche: confirma el rubro del día y excluye lo que solo comparte una palabra', async () => {
  const { matchesNiche } = await import('../prospect-search-plan.mjs');
  assert.ok(matchesNiche({ username: 'pizzeria_don_jose', bio: 'Pizzas a la piedra y empanadas · Delivery' }, 'comida'));
  assert.ok(matchesNiche({ username: 'rotiseria.lamamma', bio: 'Comidas para llevar' }, 'comida'));
  assert.ok(matchesNiche({ username: 'ferreteria_central', bio: 'Herramientas y bulonería' }, 'ferreteria'));
  assert.ok(matchesNiche({ username: 'estudio.perez', bio: 'Abogados · Derecho laboral y de familia' }, 'juridico'));
  assert.ok(matchesNiche({ username: 'mundo.kids', bio: 'Ropa para niños y niñas · envíos' }, 'infantil'));
  assert.ok(!matchesNiche({ username: 'jardin.arcoiris', bio: 'Jardín de infantes para niños de 2 a 5' }, 'infantil'));
  assert.ok(!matchesNiche({ username: 'cafe_lupe', bio: 'Cafetería de especialidad' }, 'talleres'));
  assert.ok(matchesNiche({ username: 'taller.ruta3', bio: 'Mecánica general y frenos' }, 'talleres'));
  assert.ok(matchesNiche({ username: 'quinta.losalamos', bio: 'Salón de fiestas y eventos · cumpleaños' }, 'eventos'));
  assert.ok(!matchesNiche({ username: 'salon.bella', bio: 'Salón de belleza · uñas y peluquería' }, 'eventos'));
  assert.ok(matchesNiche({ username: 'x', bio: 'lo que sea' }, 'rubro-inexistente'));
});

test('capProspects: el tope saca solo los "new" más viejos y nunca a los contactados', () => {
  const list = Array.from({ length: 1005 }, (_, i) => ({ username: `p${i}`, status: 'new' }));
  // Los más viejos (al final) ya fueron contactados o descartados
  list[1004] = { username: 'viejo.contactado', status: 'contacted', contactedAt: '2026-01-02T10:00:00Z' };
  list[1003] = { username: 'viejo.descartado', status: 'discarded' };
  list[1002] = { username: 'viejo.manual', status: 'new', manualContactAt: '2026-01-03T10:00:00Z' };
  const out = capProspects(list, 1000);
  assert.equal(out.length, 1000);
  const names = new Set(out.map(p => p.username));
  for (const u of ['viejo.contactado', 'viejo.descartado', 'viejo.manual', 'p0']) assert.ok(names.has(u), u);
  for (const u of ['p1001', 'p1000', 'p999', 'p998', 'p997']) assert.ok(!names.has(u), `${u} debía salir`);
  // Si los contactados solos pasan el tope, se quedan todos
  const contactados = Array.from({ length: 12 }, (_, i) => ({ username: `c${i}`, status: 'contacted' }));
  assert.equal(capProspects(contactados, 10).length, 12);
  assert.equal(capProspects(null).length, 0);
});

test('assignmentFor: la fecha es la del día local, también a la noche', () => {
  const noche = new Date(2026, 11, 24, 22, 30); // 22:30 hora local (01:30 UTC del 25 en Argentina)
  assert.equal(assignmentFor('claude', noche).date, '2026-12-24');
});
