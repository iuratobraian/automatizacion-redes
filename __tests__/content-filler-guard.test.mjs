import test from 'node:test';
import assert from 'node:assert/strict';
import { fillerReason } from '../content-filler-guard.mjs';

test('fillerReason detecta el carrusel de relleno publicado en TradeShare (30-dic)', () => {
  assert.match(fillerReason({ type: 'carousel', title: 'Carrusel local', caption: 'x' }), /título/);
  assert.match(fillerReason({ type: 'carousel', title: 'Algo', carouselSlides: [{ headline: 'Gancho' }, { headline: 'Punto 1', subtext: 'Un paso simple que podés aplicar hoy.' }] }), /lámina/);
  assert.match(fillerReason({ type: 'carousel', title: 'Algo', caption: 'Compartimos estas claves prácticas de TradeShare sobre trading para que las tengas a mano.' }), /texto/);
  assert.match(fillerReason({ type: 'carousel', title: 'Algo', aiEngine: 'local' }), /plantilla fija/);
});

test('fillerReason deja pasar contenido escrito por la IA', () => {
  assert.equal(fillerReason({ type: 'carousel', title: 'Rutinas que dan gusto', aiEngine: 'freellmapi/gemini', carouselSlides: [{ headline: 'Esperar el finde te arruina la semana', subtext: 'Sumá algo lindo hoy' }], caption: 'Una pausa hoy cambia tu semana. ¿Qué hacés vos?' }), '');
  assert.equal(fillerReason({ type: 'reel', title: 'Gestión de riesgo', caption: 'Tu stop no es opcional.' }), '');
});

test('repeatedCarouselTitle frena temas repetidos en la misma cuenta', async () => {
  const { repeatedCarouselTitle, titleSimilarity } = await import('../content-filler-guard.mjs');
  const client = { posts: [
    { type: 'carousel', status: 'scheduled', title: 'Errores al elegir agencia de marketing' },
    { type: 'carousel', status: 'discarded', title: 'Tu rutina no es el enemigo' }
  ] };
  assert.equal(titleSimilarity('Rutinas que dan gusto', 'Rutinas que dan gusto'), 1);
  assert.equal(repeatedCarouselTitle(client, 'Errores al elegir servicios de marketing'), 'Errores al elegir agencia de marketing');
  assert.equal(repeatedCarouselTitle(client, 'Tu rutina no es el enemigo'), ''); // lo descartado no cuenta
  assert.equal(repeatedCarouselTitle(client, 'Cómo medir el retorno de una campaña'), '');
});
