#!/usr/bin/env bash
# Reinicia el Puente Local de Karen Studio (puerto 5680) y lo deja corriendo en segundo plano.
set -uo pipefail
cd "$(dirname "$(readlink -f "$0")")" || exit 1

mkdir -p .agent/logs
LOG=".agent/logs/agency-bridge.log"
PORT=5680

echo "🔄 Reiniciando Puente Local Karen Studio (puerto $PORT)..."

# Detener procesos previos del puente
PIDS="$(pgrep -f 'agency-bridge-server\.mjs' || true)"
if [ -n "$PIDS" ]; then
  echo "⏹  Deteniendo proceso(s): $PIDS"
  # shellcheck disable=SC2086
  kill -TERM $PIDS 2>/dev/null || true
  for _ in $(seq 1 10); do
    sleep 0.5
    pgrep -f 'agency-bridge-server\.mjs' >/dev/null 2>&1 || break
  done
  REMAIN="$(pgrep -f 'agency-bridge-server\.mjs' || true)"
  if [ -n "$REMAIN" ]; then
    echo "⚠️  Forzando cierre: $REMAIN"
    # shellcheck disable=SC2086
    kill -KILL $REMAIN 2>/dev/null || true
    sleep 0.5
  fi
else
  echo "ℹ️  No había un proceso previo de agency-bridge-server.mjs."
fi

# Iniciar en segundo plano (desacoplado de la terminal)
echo "🚀 Iniciando servidor..."
nohup bash ./start-agency-bridge.sh >"$LOG" 2>&1 </dev/null &
NEW_PID=$!

# Esperar a que responda el puerto
OK=0
for _ in $(seq 1 20); do
  sleep 0.5
  CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 2 "http://127.0.0.1:$PORT/" 2>/dev/null || true)"
  if [ -n "$CODE" ] && [ "$CODE" != "000" ]; then
    OK=1
    break
  fi
  if ! kill -0 "$NEW_PID" 2>/dev/null; then
    break
  fi
done

if [ "$OK" -eq 1 ]; then
  BRIDGE_PID="$(pgrep -f 'agency-bridge-server\.mjs' | head -1 || echo "$NEW_PID")"
  echo "✅ Servidor activo en http://127.0.0.1:$PORT (PID $BRIDGE_PID, HTTP $CODE)"
  echo "📄 Log: $(pwd)/$LOG"
else
  echo "❌ El servidor no respondió en el puerto $PORT. Últimas líneas del log:"
  tail -n 20 "$LOG" 2>/dev/null || true
  exit 1
fi
