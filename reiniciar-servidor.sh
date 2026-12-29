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

# Si está instalado el servicio de systemd, el puente SIEMPRE corre ahí: sobrevive a que se cierre la terminal
# o la app que lo reinició, deja su registro en journalctl y no queda un segundo arranque peleando por el puerto.
UNIT="karen-studio-bridge"
if command -v systemctl >/dev/null 2>&1 && systemctl --user cat "$UNIT" >/dev/null 2>&1; then
  echo "🚀 Iniciando servidor con systemd ($UNIT)..."
  systemctl --user reset-failed "$UNIT" >/dev/null 2>&1 || true
  systemctl --user restart "$UNIT"
  NEW_PID="$(systemctl --user show -p MainPID --value "$UNIT" 2>/dev/null || echo 0)"
  LOG="(journalctl --user -u $UNIT -f)"
  TRIES=120   # systemd corre git pull y chequeos antes de abrir el puerto: hasta 60 s
else
  # Iniciar en segundo plano (desacoplado de la terminal)
  echo "🚀 Iniciando servidor..."
  nohup bash ./start-agency-bridge.sh >"$LOG" 2>&1 </dev/null &
  NEW_PID=$!
  TRIES=20
fi

# Esperar a que responda el puerto
OK=0
for _ in $(seq 1 "$TRIES"); do
  sleep 0.5
  CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 2 "http://127.0.0.1:$PORT/" 2>/dev/null || true)"
  if [ -n "$CODE" ] && [ "$CODE" != "000" ]; then
    OK=1
    break
  fi
  if [ "${NEW_PID:-0}" != "0" ] && ! kill -0 "$NEW_PID" 2>/dev/null; then
    break
  fi
done

if [ "$OK" -eq 1 ]; then
  BRIDGE_PID="$(pgrep -f 'agency-bridge-server\.mjs' | head -1 || echo "$NEW_PID")"
  echo "✅ Servidor activo en http://127.0.0.1:$PORT (PID $BRIDGE_PID, HTTP $CODE)"
  case "$LOG" in "("*) echo "📄 Registro: $LOG" ;; *) echo "📄 Log: $(pwd)/$LOG" ;; esac
else
  echo "❌ El servidor no respondió en el puerto $PORT. Últimas líneas del log:"
  case "$LOG" in "("*) journalctl --user -u "$UNIT" -n 20 --no-pager 2>/dev/null || true ;; *) tail -n 20 "$LOG" 2>/dev/null || true ;; esac
  exit 1
fi
