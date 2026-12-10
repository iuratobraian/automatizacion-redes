/**
 * load-env.mjs — carga .env.local (y .env) de esta carpeta al arrancar el puente.
 * No pisa variables que ya vengan del sistema. Se importa primero en agency-bridge-server.mjs.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const dir = path.dirname(fileURLToPath(import.meta.url));
for (const name of ['.env.local', '.env']) {
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) continue;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const key = line.slice(0, line.indexOf('=')).replace(/^export\s+/, '').trim();
    const value = line.slice(line.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}
