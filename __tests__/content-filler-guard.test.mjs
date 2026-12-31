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
