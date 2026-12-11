// Claves de Instagram de los clientes, cifradas de punta a punta.
// El navegador del cliente cifra con la clave PÚBLICA; solo esta PC tiene la clave PRIVADA
// (en .agent/, que nunca se sube a GitHub). Vercel guarda solo el texto cifrado y no puede leerlo.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { DATA_DIR } from './agency-manager.mjs';

const KEY_FILE = () => path.join(DATA_DIR, 'ig-credentials-private.pem');

function loadOrCreateKeys() {
  const file = KEY_FILE();
  if (fs.existsSync(file)) {
    const privateKey = crypto.createPrivateKey(fs.readFileSync(file, 'utf8'));
    return { privateKey, publicKey: crypto.createPublicKey(privateKey) };
  }
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  return { privateKey, publicKey };
}

/** Clave pública en formato SPKI base64 (la que usa el navegador para cifrar) + un id corto. */
export function getCredentialPublicKey() {
  const { publicKey } = loadOrCreateKeys();
  const spki = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const keyId = crypto.createHash('sha256').update(spki).digest('hex').slice(0, 12);
  return { spki, keyId };
}

/** Descifra lo que mandó el navegador. Devuelve { username, password }. */
export function decryptCredential(enc) {
  if (!enc?.data) throw new Error('El cliente todavía no cargó su clave de Instagram.');
  const { privateKey } = loadOrCreateKeys();
  const { keyId } = getCredentialPublicKey();
  if (enc.keyId && enc.keyId !== keyId) throw new Error('La clave se cifró para otra PC. Pedile al cliente que la vuelva a cargar.');
  const plain = crypto.privateDecrypt(
    { key: privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    Buffer.from(enc.data, 'base64')
  ).toString('utf8');
  const parsed = JSON.parse(plain);
  if (!parsed?.password) throw new Error('La clave guardada está vacía.');
  return { username: String(parsed.username || '').replace(/^@/, ''), password: String(parsed.password) };
}
