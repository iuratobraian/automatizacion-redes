import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AVATAR_HOOKS_BY_NICHE, normalizeAvatarNiche, getHooksForNiche, avatarHookKey } from '../avatar-hooks.mjs';
import { AVATAR_SCENE_CLOSERS } from '../avatar-scenes.mjs';

const bank = (name) => JSON.parse(fs.readFileSync(new URL(`../avatar-hooks-bank/${name}.json`, import.meta.url), 'utf8'));
const words = s => s.trim().split(/\s+/).length;
const NICHES = Object.keys(AVATAR_HOOKS_BY_NICHE);

test('rubros: los 16 nuevos existen y cada clave se reconoce a sí misma', () => {
  for (const k of ['moda', 'belleza', 'servicios', 'emprendimiento', 'finanzas', 'productividad', 'psicologia', 'creadores',
    'ia', 'mascotas', 'educacion', 'turismo', 'automotor', 'construccion', 'legal', 'eventos']) assert.ok(NICHES.includes(k), `falta ${k}`);
  for (const k of NICHES) assert.equal(normalizeAvatarNiche(k), k);
});

test('rubros: lo que escribe el cliente cae en el rubro más puntual', () => {
  const casos = {
    'Peluquería canina': 'mascotas', 'Veterinaria': 'mascotas', 'Agencia de viajes': 'turismo', 'Cabañas en la sierra': 'turismo',
    'Fiesta de 15': 'eventos', 'Casamientos': 'eventos', 'Estudio contable': 'legal', 'Abogada laboral': 'legal',
    'Taller mecánico': 'automotor', 'Concesionaria': 'automotor', 'Corralón': 'construccion', 'Arquitectura y reformas': 'construccion',
    'Agencia de IA': 'ia', 'Tecnología': 'ia', 'Psicóloga': 'psicologia', 'Estética facial': 'estetica', 'Barbería': 'belleza',
    'Peluquería': 'belleza', 'Ropa deportiva': 'moda', 'Gimnasio': 'fitness', 'Comida tradicional': 'gastronomia',
    'Cafetería': 'gastronomia', 'Bienestar': 'salud', 'Inversiones inmobiliarias': 'inmobiliaria', 'Cripto': 'trading',
    'Finanzas personales': 'finanzas', 'Diseño gráfico': 'marketing', 'Creadora de contenido': 'creadores', 'Tienda online': 'ecommerce',
    'Clases de inglés': 'educacion', 'Coach ontológico': 'coaching', 'Plomería y gas': 'servicios', 'Productividad': 'productividad',
    'Emprendedores': 'emprendimiento', '': 'general', 'algo que no existe': 'general',
    // palabras comunes que no tienen que arrastrar a otro rubro
    'Lavadero de ropa': 'servicios', 'Terapia facial': 'estetica', 'Terapia de pareja': 'psicologia', 'Fitoterapia': 'general',
    'Hacemos unas viandas caseras': 'gastronomia', 'Traductora': 'general', 'Obra social': 'general', 'Venta de cursos': 'coaching',
    'Limpieza de casas': 'servicios', 'Decoloración': 'general', 'Taller de cerámica': 'general'
  };
  for (const [raw, want] of Object.entries(casos)) assert.equal(normalizeAvatarNiche(raw), want, raw);
});

test('rubros: cada uno tiene banco grande y guiones, cortos (~3 s) y sin repetir', () => {
  const closerKeys = new Set(AVATAR_SCENE_CLOSERS.map(c => avatarHookKey(c.phrase)));
  for (const k of NICHES) {
    const b = bank(k), g = bank(`${k}-guiones`);
    assert.ok(b.length >= 150, `${k}.json tiene ${b.length}`);
    assert.ok(g.length >= 50, `${k}-guiones.json tiene ${g.length}`);
    for (const list of [b, g]) {
      assert.equal(new Set(list.map(avatarHookKey)).size, list.length, `${k}: repetidos`);
      for (const h of list) assert.ok(words(h) <= 9, `${k}: "${h}" es largo`);
    }
    const hooks = getHooksForNiche(k);
    assert.ok(hooks.length >= 300, `${k}: solo ${hooks.length} ganchos`);
    assert.equal(hooks.filter(h => closerKeys.has(avatarHookKey(h))).length, 0, `${k}: un gancho es igual a un cierre`);
  }
});

test('cierres: los del banco se cargan todos, en tríos, con gesto conocido', () => {
  const extra = bank('_cierres');
  assert.ok(extra.length >= 90 && extra.length % 3 === 0, `_cierres.json: ${extra.length}`);
  const ids = new Set(AVATAR_SCENE_CLOSERS.map(c => c.id));
  for (const [id] of extra) assert.ok(ids.has(id), `${id} no se cargó (¿gesto desconocido?)`);
});
