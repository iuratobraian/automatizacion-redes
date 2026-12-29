#!/usr/bin/env node
/**
 * Crea los personajes de un cliente en Google Flow ("Crear personaje") y baja la imagen de cada uno.
 * Los personajes quedan guardados en el proyecto de Flow del cliente: los videos los adjuntan para que siempre sea el mismo.
 *
 *   node flow-character-bot.mjs --personajes=pedido.json --salida=carpeta [--cuenta=<email>]
 * pedido.json: { proyecto:'https://flow.google.com/project/…' (opcional), personajes:[{ nombre, prompt, info }] }
 * Eventos por consola (`FLOW:{json}`): saldo, proyecto, personaje { i, nombre, file }, aviso, error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './cartoon-story-bot.mjs';
import { openFlow, newProject, readBalance, emit, FLOW_EXIT, FLOW_HOME } from './flow-video-bot.mjs';
import { createCharacter } from './flow-ingredients.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_RE = /^https:\/\/flow\.google\.com\/project\/[\w-]+$/;

export function normalizeCharacterJob(raw) {
  const j = raw && typeof raw === 'object' ? raw : {};
  const personajes = (Array.isArray(j.personajes) ? j.personajes : [])
    .map(p => ({ nombre: String(p?.nombre || '').trim().slice(0, 40), prompt: String(p?.prompt || '').trim().slice(0, 1500), info: String(p?.info || '').trim().slice(0, 900) }))
    .filter(p => p.nombre && p.prompt)
    .slice(0, 4);
  if (!personajes.length) throw new Error('El pedido no tiene personajes con nombre y prompt.');
  return { proyecto: PROJECT_RE.test(String(j.proyecto || '')) ? j.proyecto : '', personajes };
}

export async function runCharacters(rawJob, { outDir, cuenta, log = console.log } = {}) {
  const job = normalizeCharacterJob(rawJob);
  fs.mkdirSync(outDir, { recursive: true });
  const flow = await openFlow({ cuenta, log });
  const { page } = flow;
  try {
    const saldo = await readBalance(page);
    if (saldo) emit('saldo', saldo);
    let url = job.proyecto;
    if (url) await page.goto(url, { waitUntil: 'domcontentloaded' });
    else url = await newProject(page);
    if (!/\/project\//.test(page.url())) {
      // El proyecto guardado ya no existe (lo borraron en Flow): se arma uno nuevo.
      await page.goto(FLOW_HOME, { waitUntil: 'domcontentloaded' });
      url = await newProject(page);
    }
    emit('proyecto', { url });
    await page.waitForTimeout(6000);
    let hechos = 0;
    for (const [i, p] of job.personajes.entries()) {
      const file = path.join(outDir, `personaje-${i + 1}.png`);
      try {
        log(`🧑‍🎨 Creando a ${p.nombre}…`);
        const bytes = await createCharacter(page, p, file);
        emit('personaje', { i, nombre: p.nombre, file, bytes });
        hechos++;
      } catch (err) {
        emit('aviso', { i, nombre: p.nombre, message: err.message });
        await page.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => {});
        await page.waitForTimeout(6000);
      }
    }
    const real = await readBalance(page);
    if (real) emit('saldo', real);
    if (!hechos) throw new Error('Flow no pudo crear ningún personaje.');
    return FLOW_EXIT.OK;
  } finally { await flow.close(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  Promise.resolve()
    .then(() => {
      if (!args.personajes || !args.salida) throw new Error('Uso: --personajes=pedido.json --salida=carpeta');
      const job = JSON.parse(fs.readFileSync(path.resolve(DIR, args.personajes), 'utf8'));
      return runCharacters(job, { outDir: path.resolve(DIR, args.salida), cuenta: args.cuenta || process.env.FLOW_ACCOUNT || '' });
    })
    .then(code => process.exit(code))
    .catch(err => {
      emit('error', { message: err.message, code: err.code || FLOW_EXIT.ERROR });
      console.error(`❌ Flow: ${err.message}`);
      process.exit(err.code || FLOW_EXIT.ERROR);
    });
}
