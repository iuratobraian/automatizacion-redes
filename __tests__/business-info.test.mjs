import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeBusinessInfo, activeOffer, todayAr, resolvePurpose, businessEndCard, captionBusinessFooter,
  withBusinessFooter, businessBriefForPrompt, reelsForDuration, normalizeContentPurpose, newerBusinessInfo
} from '../karen-agency-vercel/api/_shared/business-info.mjs';
import { normalizeNicheDossier, mergeClientSelfProfileIntoDossier } from '../karen-agency-vercel/api/_shared/studio-ks-bible.mjs';
import { normalizeVideoIdea, buildVideoPrompt } from '../gemini-growth.mjs';

const local = {
  kind: 'local', attendsPublic: true, address: 'Av. Rivadavia 1234, Caballito', hours: 'Lun a Sáb de 9 a 20',
  whatsapp: '11 5555-5555', payments: 'Efectivo y Mercado Pago', offer: { text: '2x1 en lavado', until: '2027-01-05' }
};
const now = new Date('2027-01-03T15:00:00Z');

test('sin datos cargados no se guarda nada', () => {
  assert.equal(normalizeBusinessInfo({}), null);
  assert.equal(normalizeBusinessInfo({ kind: 'cualquiera', address: '   ' }), null);
});

test('la oferta vence a la medianoche de Argentina, no de UTC', () => {
  const info = normalizeBusinessInfo(local, null, { now });
  // 6-ene 01:30 UTC = 5-ene 22:30 en Argentina: todavía vale
  assert.equal(activeOffer(info, new Date('2027-01-06T01:30:00Z')).text, '2x1 en lavado');
  // 6-ene 03:30 UTC = 6-ene 00:30 en Argentina: ya venció
  assert.equal(activeOffer(info, new Date('2027-01-06T03:30:00Z')).text, '');
  assert.equal(todayAr(new Date('2027-01-06T01:30:00Z')), '2027-01-05');
});

test('oferta sin fecha: vale 7 días desde que se cargó y conserva esa fecha al volver a guardar', () => {
  const first = normalizeBusinessInfo({ offer: { text: 'Envío gratis' } }, null, { now: new Date('2027-01-01T12:00:00Z') });
  assert.equal(activeOffer(first, new Date('2027-01-08T12:00:00Z')).text, 'Envío gratis');
  assert.equal(activeOffer(first, new Date('2027-01-09T12:00:00Z')).text, '');
  const again = normalizeBusinessInfo({ offer: { text: 'Envío gratis' }, hours: '9 a 18' }, first, { now: new Date('2027-01-05T12:00:00Z') });
  assert.equal(again.offer.savedAt, first.offer.savedAt);
  const changed = normalizeBusinessInfo({ offer: { text: 'Otra promo' } }, first, { now: new Date('2027-01-05T12:00:00Z') });
  assert.notEqual(changed.offer.savedAt, first.offer.savedAt);
  assert.equal(normalizeBusinessInfo({ offer: { text: '' }, hours: '9 a 18' }, first).offer, null);
  // Vencida y vuelta a guardar igual: vale de nuevo 7 días desde hoy
  const later = new Date('2027-01-20T12:00:00Z');
  const renewed = normalizeBusinessInfo({ offer: { text: 'Envío gratis' } }, first, { now: later });
  assert.equal(activeOffer(renewed, later).text, 'Envío gratis');
  // Volver a limpiar lo guardado (sin copia anterior) no la reactiva
  assert.equal(normalizeBusinessInfo(first, null, { now: later }).offer.savedAt, first.offer.savedAt);
});

test('entre dos copias de los datos gana la más nueva (la ficha del admin abierta hace rato no pisa al cliente)', () => {
  const viejo = { address: 'Calle vieja', updatedAt: '2027-01-01T10:00:00.000Z' };
  const nuevo = { address: 'Calle nueva', updatedAt: '2027-01-02T10:00:00.000Z' };
  assert.equal(newerBusinessInfo(viejo, nuevo).address, 'Calle nueva');
  assert.equal(normalizeNicheDossier({ business: viejo }, { preserveExisting: { business: nuevo } }).business.address, 'Calle nueva');
  assert.equal(newerBusinessInfo(null, nuevo), nuevo);
});

test('el propósito del cliente manda; «auto» usa el de Gemini; oferta vencida se arma como producto', () => {
  assert.equal(normalizeContentPurpose('raro'), 'auto');
  assert.equal(resolvePurpose('info_negocio', 'educativo', local, now), 'info_negocio');
  assert.equal(resolvePurpose('auto', 'educativo', local, now), 'educativo');
  assert.equal(resolvePurpose('oferta', '', local, now), 'oferta');
  assert.equal(resolvePurpose('oferta', '', local, new Date('2027-02-01T12:00:00Z')), 'producto');
});

test('la placa final cambia según para qué es el video', () => {
  const info = normalizeBusinessInfo(local, null, { now });
  const visit = businessEndCard(info, 'info_negocio', now);
  assert.equal(visit.badge, 'VISITANOS');
  assert.deepEqual(visit.lines, ['📍 Av. Rivadavia 1234, Caballito', '🕐 Lun a Sáb de 9 a 20', '💬 WhatsApp 11 5555-5555']);
  const offer = businessEndCard(info, 'oferta', now);
  assert.equal(offer.title, '2x1 en lavado');
  assert.equal(offer.lines[0], '⏳ Hasta el 05/01');
  assert.ok(businessEndCard(info, 'producto', now).lines.includes('💳 Efectivo y Mercado Pago'));
  for (const p of ['educativo', 'detras_escena', 'testimonio', 'entretenimiento', 'auto']) assert.equal(businessEndCard(info, p, now), null);
});

test('una marca personal o un servicio a domicilio nunca muestra la dirección', () => {
  const personal = normalizeBusinessInfo({ ...local, kind: 'marca_personal' }, null, { now });
  assert.ok(!businessEndCard(personal, 'info_negocio', now).lines.some(l => l.startsWith('📍')));
  assert.ok(!captionBusinessFooter(personal, 'oferta', now).includes('Rivadavia'));
  const home = normalizeBusinessInfo({ kind: 'domicilio', zone: 'Zona oeste', whatsapp: '11 4444-4444' }, null, { now });
  assert.deepEqual(businessEndCard(home, 'info_negocio', now).lines, ['🚗 Zona oeste', '💬 WhatsApp 11 4444-4444']);
});

test('el pie de la caption: completo al vender, solo la dirección en un consejo, y sin repetirse', () => {
  const info = normalizeBusinessInfo(local, null, { now });
  assert.equal(captionBusinessFooter(info, 'educativo', now), '📍 Av. Rivadavia 1234, Caballito');
  assert.match(captionBusinessFooter(info, 'info_negocio', now), /🕐 Lun a Sáb de 9 a 20\n💬 WhatsApp 11 5555-5555/);
  const once = withBusinessFooter('Texto del reel', info, 'info_negocio', now);
  assert.equal(withBusinessFooter(once, info, 'info_negocio', now), once);
});

test('el prompt lleva los datos reales y no deja inventar promos sin oferta', () => {
  const info = normalizeBusinessInfo({ ...local, offer: null }, null, { now });
  const brief = businessBriefForPrompt(info, { purpose: 'auto', now });
  assert.match(brief, /Dirección: Av\. Rivadavia 1234/);
  assert.match(brief, /Oferta vigente: ninguna/);
  assert.match(brief, /campo "purpose"/);
  const prompt = buildVideoPrompt({ client: { businessName: 'X', aiContentBrief: 'Siempre de vos', nicheDossier: { business: info } }, purpose: 'info_negocio', duration: 90 });
  assert.match(prompt, /Instrucciones de la cuenta \(respetalas\): Siempre de vos/);
  assert.match(prompt, /moreSegments/);
  assert.doesNotMatch(buildVideoPrompt({ client: {}, duration: 20 }), /moreSegments/);
});

test('cuántos reels salen de un video según lo que dura', () => {
  assert.deepEqual([10, 34, 40, 60, 80, 100, 600].map(reelsForDuration), [1, 1, 2, 3, 4, 5, 5]);
});

test('tramos extra de un video largo: válidos, sin pisarse y con su propio guion', () => {
  const idea = normalizeVideoIdea({
    hook: 'Así quedó el local nuevo', bestStart: 0, bestEnd: 12, caption: 'Caption principal', purpose: 'info_negocio',
    moreSegments: [
      { bestStart: 20, bestEnd: 33, hook: 'El café que todos piden', messages: ['Se muele en el momento'], caption: 'Caption 2', purpose: 'producto' },
      { bestStart: 25, bestEnd: 35, hook: 'Se pisa con el anterior' },
      { bestStart: 40, bestEnd: 42, hook: 'Muy corto' },
      { bestStart: 50, bestEnd: 64, hook: '...' },
      { bestStart: 70, bestEnd: 84, hook: 'La vidriera de noche' }
    ]
  }, { duration: 90 });
  assert.equal(idea.purpose, 'info_negocio');
  assert.deepEqual(idea.segments.map(s => [s.trimStart, s.trimEnd, s.hook]), [[20, 33, 'El café que todos piden'], [70, 84, 'La vidriera de noche']]);
  assert.equal(idea.segments[0].caption, 'Caption 2');
  assert.equal(idea.segments[0].purpose, 'producto');
  assert.equal(idea.segments[1].purpose, 'info_negocio');
  assert.equal(idea.segments[1].caption, 'Caption principal');
  assert.deepEqual(idea.segments[0].segments, []);
  // Sin tramo principal (usa el video entero) no hay tramos extra
  assert.deepEqual(normalizeVideoIdea({ hook: 'Hola', moreSegments: [{ bestStart: 20, bestEnd: 33, hook: 'Otro' }] }, { duration: 90 }).segments, []);
});

test('la ficha guarda los datos del negocio sin borrar las respuestas, y viceversa', () => {
  const withAnswers = mergeClientSelfProfileIntoDossier({}, { frequentQuestions: '¿Hacen envíos?', priorityOffers: 'Pack mensual' }, 'cafeteria');
  const withBiz = mergeClientSelfProfileIntoDossier(withAnswers, { business: { address: 'Calle 1', kind: 'local' } }, 'cafeteria');
  assert.equal(withBiz.business.address, 'Calle 1');
  assert.deepEqual(withBiz.frequentQuestions, withAnswers.frequentQuestions);
  assert.deepEqual(withBiz.verifiedFacts, withAnswers.verifiedFacts);
  const answersAgain = mergeClientSelfProfileIntoDossier(withBiz, { frequentQuestions: '¿Abren domingos?' }, 'cafeteria');
  assert.equal(answersAgain.business.address, 'Calle 1');
  assert.equal(normalizeNicheDossier(answersAgain, { niche: 'cafeteria' }).business.address, 'Calle 1');
});
