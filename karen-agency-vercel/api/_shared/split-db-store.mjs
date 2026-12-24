// Base de la agencia en Supabase guardada POR PARTES: una fila por cliente + una fila "base" con el resto.
// Antes era un único bloque (~2,5 MB) que se bajaba y subía entero en cada pedido y se cortaba por tiempo.
//
// Lectura incremental: primero se pide solo la lista de filas con su updated_at (bytes), y se bajan únicamente
// las filas que cambiaron desde la última lectura de esta instancia. Guardado incremental: se suben solo las
// filas cuyo contenido cambió. Dos cambios en clientes distintos ya no se pisan entre sí.
//
// Compatibilidad: si la fila base todavía tiene el formato viejo (con `clients` adentro y sin `__clientsSplit`),
// se lee igual; el próximo guardado la pasa al formato nuevo.
import crypto from 'crypto';

export const BASE_KEY = 'karen_agency_db';
export const CLIENT_PREFIX = 'karen_agency_client:';
export const BACKUP_KEY = 'karen_agency_backup_pre_split';

const isClientKey = (k) => typeof k === 'string' && k.startsWith(CLIENT_PREFIX);
const clientKey = (id) => `${CLIENT_PREFIX}${id}`;
const hashOf = (json) => crypto.createHash('sha1').update(json).digest('hex');
/**
 * updated_at en MICROsegundos (Postgres guarda 6 decimales). Lo que mandamos y lo que devuelve Postgres
 * ("…Z" vs "…+00:00") da el mismo número, así una fila recién guardada no se vuelve a bajar.
 */
export function stampOf(s) {
  const str = String(s || '');
  const frac = (str.match(/\.(\d+)/) || [])[1] || '';
  const ms = Date.parse(str.replace(/\.\d+/, ''));
  if (!Number.isFinite(ms)) return 0;
  return ms * 1000 + Number((frac + '000000').slice(0, 6));
}

let lastStampMicros = 0;
/** Marca única por guardado (microsegundos crecientes): dos guardados en el mismo ms no se confunden. */
function nextStamp() {
  const nowMicros = Date.now() * 1000;
  lastStampMicros = Math.max(nowMicros, lastStampMicros + 1);
  const ms = Math.floor(lastStampMicros / 1000);
  const micros = String(lastStampMicros % 1_000_000).padStart(6, '0');
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, `.${micros}Z`);
}

/** Arma la base completa a partir de la fila base y las filas de clientes (strings JSON). */
export function assembleDb(baseJson, clientJsonByKey) {
  const base = JSON.parse(baseJson);
  if (!base.__clientsSplit) return base; // formato viejo: los clientes vienen adentro
  const { __clientsSplit, clientOrder = [], ...rest } = base;
  const deleted = new Set(Array.isArray(rest.deletedClientIds) ? rest.deletedClientIds : []);
  const byId = new Map();
  for (const [key, json] of clientJsonByKey) {
    const id = key.slice(CLIENT_PREFIX.length);
    if (!deleted.has(id)) byId.set(id, JSON.parse(json));
  }
  const ordered = [];
  for (const id of clientOrder) {
    if (byId.has(id)) { ordered.push(byId.get(id)); byId.delete(id); }
  }
  // Clientes con fila pero fuera del orden (los agregó otra instancia): no se pierden, van al final.
  for (const c of byId.values()) ordered.push(c);
  const withoutId = Array.isArray(rest.clientsWithoutId) ? rest.clientsWithoutId : [];
  delete rest.clientsWithoutId;
  return { ...rest, clients: [...withoutId, ...ordered] };
}

/** Parte la base en filas: { [key]: jsonString }. */
export function splitDb(db) {
  const { clients = [], ...rest } = db || {};
  const rows = new Map();
  const clientOrder = [];
  const clientsWithoutId = [];
  for (const c of clients) {
    if (c && c.id) {
      clientOrder.push(c.id);
      rows.set(clientKey(c.id), JSON.stringify(c));
    } else if (c) {
      clientsWithoutId.push(c);
    }
  }
  const base = { ...rest, __clientsSplit: 1, clientOrder };
  if (clientsWithoutId.length) base.clientsWithoutId = clientsWithoutId;
  rows.set(BASE_KEY, JSON.stringify(base));
  return rows;
}

/**
 * Store con memoria por instancia. `request(url, init)` hace el fetch (con reintentos/timeout a cargo de quien llama)
 * y `encode`/`decode` convierten entre objeto y el valor guardado (gzip+base64).
 */
export function createSplitStore({ url, key, request, encode, decode }) {
  const rest = `${url}/rest/v1/agency_kv`;
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const known = new Map(); // key -> { stamp:number, json:string, hash:string }

  async function getJson(path) {
    const resp = await request(`${rest}?${path}`, { headers });
    if (!resp.ok) throw new Error(`Error leyendo Supabase (${resp.status}).`);
    return resp.json();
  }

  async function fetchValues(keys) {
    const out = [];
    // Pedir la fila base aparte de los clientes para que un bloque grande en base no haga expirar las filas de clientes.
    const groups = [];
    if (keys.includes(BASE_KEY)) groups.push([BASE_KEY]);
    const rest = keys.filter(k => k !== BASE_KEY);
    for (let i = 0; i < rest.length; i += 40) groups.push(rest.slice(i, i + 40));
    for (const group of groups) {
      const chunk = group.map(k => `"${k.replace(/"/g, '')}"`).join(',');
      out.push(...await getJson(`select=key,value,updated_at&key=in.(${encodeURIComponent(chunk)})`));
    }
    return out;
  }

  /** Devuelve la base completa (objeto nuevo en cada llamada) o null si no hay nada guardado. */
  async function read() {
    const list = await getJson('select=key,updated_at&key=like.karen_agency*');
    const rows = (Array.isArray(list) ? list : []).filter(r => r.key === BASE_KEY || isClientKey(r.key));
    if (!rows.some(r => r.key === BASE_KEY)) return null;
    const present = new Set(rows.map(r => r.key));
    for (const k of [...known.keys()]) if (!present.has(k)) known.delete(k);
    const stale = rows.filter(r => known.get(r.key)?.stamp !== stampOf(r.updated_at)).map(r => r.key);
    if (stale.length) {
      for (const r of await fetchValues(stale)) {
        if (!r?.value) continue;
        const json = JSON.stringify(decode(r.value));
        known.set(r.key, { stamp: stampOf(r.updated_at), json, hash: hashOf(json) });
      }
    }
    const base = known.get(BASE_KEY);
    // La fila base existe pero no se pudo bajar: devolver null haría sembrar la demo y borrar los clientes reales
    if (!base) throw new Error('La base existe pero no se pudo leer su fila principal; reintentá en unos segundos.');
    const clients = [...known.entries()].filter(([k]) => isClientKey(k)).map(([k, v]) => [k, v.json]);
    return assembleDb(base.json, clients);
  }

  /** Sube solo las filas que cambiaron; borra las de clientes eliminados. Devuelve las claves escritas. */
  async function save(db) {
    const rows = splitDb(db);
    const now = nextStamp();
    const changed = [];
    for (const [k, json] of rows) {
      const hash = hashOf(json);
      if (known.get(k)?.hash !== hash) changed.push({ k, json, hash });
    }
    // Migración: antes de reemplazar la fila vieja (todo junto), se guarda una copia intacta para poder volver atrás.
    const prevBase = known.get(BASE_KEY);
    if (prevBase && !JSON.parse(prevBase.json).__clientsSplit && changed.some(c => c.k === BASE_KEY)) {
      changed.push({ k: BACKUP_KEY, json: prevBase.json, hash: hashOf(prevBase.json) });
    }
    if (changed.length) {
      const resp = await request(`${rest}?on_conflict=key`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(changed.map(c => ({ key: c.k, value: encode(JSON.parse(c.json)), updated_at: now })))
      });
      if (!resp.ok) {
        const txt = await resp.text().catch(() => '');
        throw new Error(`Error guardando en Supabase (${resp.status}): ${txt.slice(0, 180)}`);
      }
      for (const c of changed) known.set(c.k, { stamp: stampOf(now), json: c.json, hash: c.hash });
    }
    // Clientes eliminados a propósito (deletedClientIds): se borra su fila para que no vuelvan.
    const deleted = (Array.isArray(db?.deletedClientIds) ? db.deletedClientIds : []).map(clientKey).filter(k => known.has(k));
    if (deleted.length) {
      const list = deleted.map(k => `"${k.replace(/"/g, '')}"`).join(',');
      const resp = await request(`${rest}?key=in.(${encodeURIComponent(list)})`, { method: 'DELETE', headers });
      if (!resp.ok) throw new Error(`No se pudo borrar en Supabase un cliente eliminado (${resp.status}).`);
      for (const k of deleted) known.delete(k);
    }
    return changed.map(c => c.k).filter(k => k !== BACKUP_KEY);
  }

  return { read, save, _known: known };
}
