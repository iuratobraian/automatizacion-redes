/**
 * tools/abrir-perfiles-chrome.mjs
 * Registra el perfil real de Google Chrome (KS-<usuario>) para cada cliente activo
 * y permite abrir uno o todos bajo demanda.
 *
 * Uso:
 *   node tools/abrir-perfiles-chrome.mjs --sync-only
 *   node tools/abrir-perfiles-chrome.mjs --handle=modovida5
 *   node tools/abrir-perfiles-chrome.mjs --all
 */
import { readAgencyDB, saveAgencyDB } from '../agency-manager.mjs';
import { chromeProfileNameFor, openClientChromeProfile } from '../chrome-profiles.mjs';
import { normalizeHandle } from '../ig-account-switcher.mjs';

const args = process.argv.slice(2);
const arg = (name) => (args.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const targetHandle = normalizeHandle(arg('handle'));
const openAll = args.includes('--all');
const syncOnly = args.includes('--sync-only') || (!targetHandle && !openAll);

function main() {
  const db = readAgencyDB();
  let changed = false;
  const seen = new Set();
  const activeClients = [];

  for (const c of (db.clients || [])) {
    if (c.status && c.status !== 'active') continue;
    const handle = normalizeHandle(c.igHandle);
    if (!handle) continue;
    const expected = chromeProfileNameFor(c);
    if (!c.chromeProfile || c.chromeProfile.name !== expected) {
      c.chromeProfile = { ...(c.chromeProfile || {}), name: expected };
      changed = true;
    }
    if (!seen.has(handle)) {
      seen.add(handle);
      activeClients.push(c);
    }
  }

  if (changed) saveAgencyDB(db);

  console.log(`📋 Perfiles Chrome configurados (${activeClients.length} clientes activos):`);
  for (const c of activeClients) {
    console.log(`  • @${normalizeHandle(c.igHandle)} → ${c.chromeProfile.name} (${c.businessName || c.id})`);
  }

  if (syncOnly) {
    console.log('\nPara abrir un perfil específico en tu Chrome real:');
    console.log('  node tools/abrir-perfiles-chrome.mjs --handle=<usuario>');
    return;
  }

  const toOpen = openAll
    ? activeClients
    : activeClients.filter(c => normalizeHandle(c.igHandle) === targetHandle);

  if (!toOpen.length) {
    console.error(`❌ No encontré ningún cliente activo con @${targetHandle}.`);
    process.exit(1);
  }

  for (const c of toOpen) {
    const res = openClientChromeProfile(c, { force: true, manual: true });
    console.log(`🌐 Abierto perfil ${res.profile} para @${normalizeHandle(c.igHandle)}`);
  }
}

main();
