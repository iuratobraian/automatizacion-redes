/**
 * tools/conectar-todos-firefox.mjs
 * Conecta secuencialmente a todos los clientes activos con @handle en su propio
 * perfil persistente de Firefox (.agent/firefox-profiles/<handle>).
 *
 * Uso: node tools/conectar-todos-firefox.mjs
 */
import { readAgencyDB, saveAgencyDB } from '../agency-manager.mjs';
import { openInFirefoxProfile, resolveFirefoxProfileDir } from '../browser-profile-resolver.mjs';
import { normalizeHandle } from '../ig-account-switcher.mjs';

const log = (m) => console.log(`[${new Date().toLocaleTimeString('es-AR', { hour12: false })}] ${m}`);

async function main() {
  const db = readAgencyDB();
  const seen = new Set();
  const targets = [];

  for (const c of (db.clients || [])) {
    if (c.status && c.status !== 'active') continue;
    const handle = normalizeHandle(c.igHandle);
    if (!handle || seen.has(handle)) continue;
    seen.add(handle);
    targets.push({ id: c.id, businessName: c.businessName || handle, handle });
  }

  if (!targets.length) {
    log('No hay clientes activos con @usuario de Instagram para conectar.');
    return;
  }

  log(`🦊 Conectando ${targets.length} cuenta(s) en perfiles persistentes de Firefox…`);
  const results = [];

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    log(`\n[${i + 1}/${targets.length}] 🦊 Conectando @${t.handle} (${t.businessName}) en su perfil de Firefox…`);
    let ff = null;
    try {
      ff = await openInFirefoxProfile(t.handle, { log, manualLoginMs: 4 * 60_000, headless: false });
      const freshDb = readAgencyDB();
      let updated = false;
      for (const c of (freshDb.clients || [])) {
        if (normalizeHandle(c.igHandle) === t.handle) {
          c.igConnected = true;
          c.firefoxProfile = {
            profileDir: resolveFirefoxProfileDir(t.handle),
            loggedInAt: new Date().toISOString(),
            handle: t.handle
          };
          updated = true;
        }
      }
      if (updated) saveAgencyDB(freshDb);
      results.push({ handle: t.handle, ok: true });
      log(`✅ @${t.handle} conectada y guardada en su perfil de Firefox.`);
    } catch (err) {
      results.push({ handle: t.handle, ok: false, error: err?.message || String(err) });
      log(`❌ @${t.handle} falló: ${err?.message || err}`);
    } finally {
      if (ff?.context) await ff.context.close().catch(() => {});
    }
  }

  log('\n=== Resumen de conexión en Firefox ===');
  for (const r of results) {
    log(r.ok ? `✅ @${r.handle}` : `❌ @${r.handle}: ${r.error}`);
  }
}

main().catch((err) => {
  console.error(`❌ Error fatal: ${err?.message || err}`);
  process.exit(1);
});
