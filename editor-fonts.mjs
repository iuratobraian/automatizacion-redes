/**
 * editor-fonts.mjs — Fuentes del editor (fabrica de reels/assets/editor/fuentes) para el render del SERVIDOR.
 * ─────────────────────────────────────────────────────────────
 * sharp dibuja los SVG con librsvg + fontconfig, que no entiende @font-face: solo ve las fuentes que fontconfig
 * conoce. Este módulo arma un fonts.conf propio (las del sistema + la carpeta de fuentes del editor) y apunta
 * FONTCONFIG_FILE ahí ANTES de que sharp dibuje el primer texto. Importarlo lo más arriba posible.
 *
 * No toca las fuentes del sistema ni ~/.fonts: solo agrega la carpeta del repo para este proceso.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const EDITOR_FONTS_DIR = path.join(ROOT, 'fabrica de reels', 'assets', 'editor', 'fuentes');

const escXml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

let ready = false;
/** Deja listas las fuentes del editor para sharp/librsvg. Devuelve la ruta del fonts.conf usado (o '' si no hay fuentes). */
export function ensureEditorFonts() {
  if (ready) return process.env.FONTCONFIG_FILE || '';
  ready = true;
  if (!fs.existsSync(EDITOR_FONTS_DIR)) return '';
  const base = process.env.FONTCONFIG_FILE && fs.existsSync(process.env.FONTCONFIG_FILE)
    ? process.env.FONTCONFIG_FILE
    : '/etc/fonts/fonts.conf';
  if (base.includes('ks-editor-fonts')) return base; // ya es el nuestro (proceso hijo)
  const dir = path.join(os.tmpdir(), `ks-editor-fonts-${process.getuid?.() ?? 'u'}`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    const conf = path.join(dir, 'fonts.conf');
    const xml = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <include ignore_missing="yes">${escXml(base)}</include>${process.platform === 'win32' ? `
  <dir>${escXml(path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts'))}</dir>` : ''}
  <dir>${escXml(EDITOR_FONTS_DIR)}</dir>
  <cachedir>${escXml(path.join(dir, 'cache'))}</cachedir>
</fontconfig>
`;
    if (!fs.existsSync(conf) || fs.readFileSync(conf, 'utf8') !== xml) fs.writeFileSync(conf, xml);
    process.env.FONTCONFIG_FILE = conf;
    return conf;
  } catch (e) {
    console.warn('[editor-fonts] no se pudieron registrar las fuentes del editor:', e.message);
    return '';
  }
}

ensureEditorFonts();
