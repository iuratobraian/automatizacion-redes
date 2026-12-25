#!/usr/bin/env node
/**
 * Corta los videos de avatar que ya están en la carpeta Avatar (enteros, de 3 frases) en un clip por frase.
 * Los clips quedan listos para la Fábrica, cada uno con su frase; el video entero va a la papelera
 * (se puede restaurar). Los videos de una sola frase solo se marcan con su frase.
 *
 *   node scripts/cortar-avatares.mjs --cuenta=braianiurato [--probar]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readAgencyDB, saveAgencyDB, saveRawClientUploadFile, uploadBase64ToCloudinary, CLIENT_UPLOADS_DIR } from '../agency-manager.mjs';
import { splitAvatarVideo } from '../avatar-split.mjs';
import { isUniversalAvatarHook } from '../avatar-hooks.mjs';

const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').split('=').slice(1).join('=');
const handle = arg('cuenta').replace(/^@/, '').toLowerCase();
const dryRun = process.argv.includes('--probar');
if (!/^[a-z0-9._]{1,40}$/.test(handle)) {
  console.error('Uso: node scripts/cortar-avatares.mjs --cuenta=<usuario de Instagram> [--probar]');
  process.exit(1);
}

const isAvatar = u => Boolean(u && (u.isAvatarHook || u.category === 'avatar' || u.groupId === 'folder_avatar'));
const findClient = db => (db.clients || []).find(c => String(c.igHandle || '').replace(/^@/, '').toLowerCase() === handle);

/** Archivo local del upload (copia guardada en el puente) o descarga desde su URL. */
async function localCopy(client, up, tmpDir) {
  const local = path.join(CLIENT_UPLOADS_DIR, client.id, path.basename(String(up.filename || '')));
  if (up.filename && local.startsWith(path.join(CLIENT_UPLOADS_DIR, client.id) + path.sep) && fs.existsSync(local)) return local;
  if (!/^https?:\/\//i.test(up.url || '')) return null;
  const res = await fetch(up.url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) return null;
  const out = path.join(tmpDir, `${up.id}.mp4`);
  fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  return out;
}

const db0 = readAgencyDB();
const client0 = findClient(db0);
if (!client0) { console.error(`No encontré la cuenta @${handle}.`); process.exit(1); }
const pending = (client0.uploads || []).filter(u => isAvatar(u) && u.type === 'video' && u.status !== 'trashed' && !u.avatarPhrase);
console.log(`@${handle}: ${pending.length} video(s) de avatar sin cortar.`);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cortar-avatares-'));
const newItems = [];
const updates = new Map(); // id original → cambios
let seq = 0;
for (const up of pending) {
  const phrases = String(up.avatarHook || '').split(' | ').map(s => s.trim()).filter(Boolean);
  const sourceId = `avsrc_${Date.now().toString(36)}${(seq++).toString(36)}`;
  if (phrases.length < 2) {
    // Video de una sola frase: ya es un clip, solo se le anota cuál es
    updates.set(up.id, { avatarPhrase: phrases[0] || '', avatarPhraseIndex: 0, avatarPhraseCount: 1, avatarSourceId: sourceId, avatarUniversal: isUniversalAvatarHook(phrases[0]) });
    console.log(`• ${up.id}: una sola frase → marcado ("${phrases[0] || 'sin texto'}")`);
    continue;
  }
  const file = await localCopy(client0, up, tmpDir).catch(() => null);
  if (!file) { console.log(`• ${up.id}: no encontré el archivo, lo salteo.`); continue; }
  const parts = await splitAvatarVideo(file, phrases, { outDir: tmpDir });
  if (!parts.length) { console.log(`• ${up.id}: no encontré las 3 pausas, queda entero.`); continue; }
  console.log(`• ${up.id}: cortado en ${parts.length} → ${parts.map(p => `${p.start}-${p.end}s`).join(', ')}`);
  if (dryRun) continue;
  const ids = [];
  for (const p of parts) {
    const buffer = fs.readFileSync(p.file);
    const name = path.basename(p.file);
    const saved = saveRawClientUploadFile(client0.id, name, buffer);
    let url = saved.url;
    let provider = 'gemini-avatar';
    try {
      const cld = await uploadBase64ToCloudinary(buffer.toString('base64'), name, 'video');
      if (cld?.url) { url = cld.url; provider = 'cloudinary'; }
    } catch {}
    const id = `up_${Date.now().toString(36)}${(seq++).toString(36)}`;
    ids.push(id);
    newItems.push({
      id, filename: saved.filename, url, provider, sizeBytes: saved.sizeBytes,
      type: 'video', targetFormat: 'reel', groupId: 'folder_avatar', groupName: 'Avatar',
      processingMode: 'edit', autoCreateReel: false,
      notes: `Avatar frase ${p.index + 1}/${parts.length}: ${p.phrase}`.slice(0, 480),
      status: 'pending', uploadedAt: new Date().toISOString(),
      category: 'avatar', isAvatarHook: true, aiGenerated: true,
      avatarHook: p.phrase.slice(0, 200), avatarPrompt: String(up.avatarPrompt || '').slice(0, 600),
      avatarPhrase: p.phrase.slice(0, 200), avatarPhraseIndex: p.index, avatarPhraseCount: parts.length,
      avatarSourceId: sourceId, avatarUniversal: isUniversalAvatarHook(p.phrase), splitFrom: up.id
    });
  }
  updates.set(up.id, { status: 'trashed', trashedAt: new Date().toISOString(), avatarSplitInto: ids });
}
fs.rmSync(tmpDir, { recursive: true, force: true });

if (dryRun) { console.log('Modo prueba: no guardé nada.'); process.exit(0); }
// Se vuelve a leer la base justo antes de guardar para no pisar cambios del puente
const db = readAgencyDB();
const client = findClient(db);
for (const u of client.uploads || []) if (updates.has(u.id)) Object.assign(u, updates.get(u.id));
const order = new Map((client.uploads || []).map((u, i) => [u.id, i]));
// Los clips nuevos van justo antes del video del que salieron
for (const item of newItems.reverse()) {
  const at = order.has(item.splitFrom) ? client.uploads.findIndex(u => u.id === item.splitFrom) : 0;
  client.uploads.splice(Math.max(0, at), 0, item);
}
saveAgencyDB(db);
console.log(`Listo: ${newItems.length} clip(s) nuevos en la carpeta Avatar, ${[...updates.values()].filter(u => u.status === 'trashed').length} video(s) enteros a la papelera.`);
