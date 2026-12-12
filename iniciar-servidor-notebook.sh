#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "$0" 2>/dev/null || echo "$0")")" && pwd)"
cd "$SCRIPT_DIR"

echo "===================================================="
echo "  Karen Studio — Servidor Local (Notebook / PC)"
echo "===================================================="

if ! command -v node >/dev/null 2>&1; then
  echo "❌ No se encontró Node.js instalado."
  echo "   Instalalo desde https://nodejs.org/ (LTS) y volvé a ejecutar este archivo."
  read -rp "Presioná Enter para cerrar..."
  exit 1
fi

if [[ ! -d node_modules ]]; then
  echo "📦 Instalando dependencias por primera vez (npm install)..."
  npm install
fi

if [[ ! -f .env.local ]] && [[ -f environment.example ]]; then
  cp environment.example .env.local
  chmod 600 .env.local 2>/dev/null || true
  echo ""
  echo "⚠️  Se creó .env.local a partir de environment.example."
  echo "   Editá .env.local y completá ADMIN_PASSWORD, ADMIN_SESSION_SECRET y PIXABAY_API_KEY"
  echo "   (usando los mismos valores que tu PC principal / Vercel)."
  echo ""
fi

if [[ -f .env.local ]] && grep -q "replace-with-a" .env.local 2>/dev/null; then
  echo "⚠️  Recordá reemplazar los valores de ejemplo en .env.local antes de usar el panel."
fi

# Crear acceso directo en el Escritorio de la notebook si todavía no existe
DESKTOP_DIR="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Escritorio")"
if [[ -d "$DESKTOP_DIR" ]] && [[ ! -f "$DESKTOP_DIR/Karen-Studio-Bridge.desktop" ]]; then
  cat > "$DESKTOP_DIR/Karen-Studio-Bridge.desktop" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Karen Studio — Puente Local & Bots
Comment=Inicia el servidor local de Karen Studio (Puerto 5680)
Path=$SCRIPT_DIR
Exec=bash -c "bash '$SCRIPT_DIR/iniciar-servidor-notebook.sh'; echo; read -rp 'Enter para cerrar...'"
Icon=utilities-terminal
Terminal=true
Categories=Development;Network;Utility;
EOF
  chmod +x "$DESKTOP_DIR/Karen-Studio-Bridge.desktop"
  gio set "$DESKTOP_DIR/Karen-Studio-Bridge.desktop" metadata::trusted true 2>/dev/null || true
  echo "🖥️  Acceso directo creado en: $DESKTOP_DIR/Karen-Studio-Bridge.desktop"
fi

echo "🚀 Iniciando servidor en http://localhost:5680 ..."
echo "   - Centro de Mando: http://localhost:5680/admin"
echo "   - Fábrica de Reels: http://localhost:5680/fabrica-de-reels/"
echo ""
node agency-bridge-server.mjs
