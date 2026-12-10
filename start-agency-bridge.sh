#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

# Si se sumó una librería nueva (por ejemplo la voz gratis msedge-tts), se instala sola antes de arrancar
if [ ! -d node_modules/msedge-tts ] || [ package.json -nt node_modules/.package-lock.json ]; then
  echo "📦 Instalando librerías nuevas (una sola vez)..."
  npm install --no-audit --no-fund || echo "⚠️  No se pudieron instalar las librerías: el puente arranca igual."
fi

echo "🚀 Iniciando Puente Local Karen Studio (Puerto 5680)..."
node agency-bridge-server.mjs
