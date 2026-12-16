#!/usr/bin/env bash
# Búsqueda diaria de PROSPECTOS con una IA (antigravity | opencode).
# La programa un temporizador de systemd (1 vez por día). A mano: ./scripts/prospectos-ia.sh opencode
[ -z "${BASH_VERSION:-}" ] && exec bash "$0" "$@"
set -uo pipefail
IA="${1:-}"
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:$HOME/.opencode/bin:$HOME/.npm-global/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

LOG_DIR=".agent/logs/prospectos-ia"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/$(date +%F)-$IA.log"

PROMPT="Sos el buscador de prospectos de la agencia. Tu nombre de IA es '$IA'.
Leé docs/prospectos-ia-playbook.md y seguilo al pie de la letra, usando --ia=$IA en todos los comandos.
Solo podés ejecutar 'node tools/prospectos.mjs ...' y buscar en la web. No edites archivos, no hagas commits,
no mandes mensajes ni interactúes con cuentas. Terminá con el resumen de 3-5 líneas."

{
  echo "=== $(date '+%F %T') · Prospectos con $IA ==="
  case "$IA" in
    antigravity)
      agy -p "$PROMPT" --dangerously-skip-permissions --print-timeout 45m
      ;;
    opencode)
      MODEL="${PROSPECTOS_OPENCODE_MODEL:-opencode/big-pickle}"
      opencode run --model "$MODEL" --auto --archived --title "Prospectos diarios $(date +%F)" "$PROMPT"
      ;;
    *)
      echo "Uso: $0 antigravity|opencode"; exit 2
      ;;
  esac
  echo "=== Fin $(date '+%F %T') (código $?) ==="
} >>"$LOG" 2>&1
