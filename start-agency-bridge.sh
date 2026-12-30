#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

# Si otro puente ya atiende el puerto (por ejemplo uno lanzado a mano), esperar a que se libere en vez de salir:
# salir con error hacía que systemd reintentara cada pocos segundos (con un git pull en cada intento).
if command -v curl >/dev/null 2>&1; then
  WAITED=0
  while [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 http://127.0.0.1:5680/ 2>/dev/null || true)" != "000" ]; do
    [ "$WAITED" -eq 0 ] && echo "⏳ Ya hay un puente atendiendo el puerto 5680: espero a que se libere para tomar la posta."
    WAITED=1
    sleep 30
  done
fi

# Actualizar el repo automáticamente al iniciar (seguro si no hay red o hay cambios locales)
if [ -d .git ] && command -v git >/dev/null 2>&1; then
  echo "🔄 Actualizando cambios desde GitHub..."
  # Si el pull choca (conflicto), se deshace: antes quedaba el rebase a medias, con el trabajo sin commit
  # escondido en el autostash y archivos con marcas <<<<<<< que tiraban el puente (y systemd lo relanzaba en bucle).
  if ! git pull --rebase --autostash origin main 2>/dev/null; then
    git rebase --abort 2>/dev/null || true
    echo "⚠️  No se pudo actualizar desde GitHub (arranco con la versión local)."
  fi
fi

# Si se sumó una librería nueva (por ejemplo la voz gratis msedge-tts), se instala sola antes de arrancar
if [ ! -d node_modules/msedge-tts ] || [ package.json -nt node_modules/.package-lock.json ]; then
  echo "📦 Instalando librerías nuevas (una sola vez)..."
  npm install --no-audit --no-fund || echo "⚠️  No se pudieron instalar las librerías: el puente arranca igual."
fi

# Reparar automáticamente el motor HyperFrames + ffmpeg en "fabrica de reels" (útil en la otra PC)
if [ -f "fabrica de reels/package.json" ] && { [ ! -e "fabrica de reels/node_modules/.bin/hyperframes" ] || [ ! -d "fabrica de reels/node_modules/ffmpeg-static" ]; }; then
  echo "🎬 Instalando motor HyperFrames en fabrica de reels (una sola vez)..."
  (cd "fabrica de reels" && npm install --no-audit --no-fund) || echo "⚠️  No se pudo instalar HyperFrames automáticamente."
fi

echo "🚀 Iniciando Puente Local Karen Studio (Puerto 5680)..."
node agency-bridge-server.mjs
