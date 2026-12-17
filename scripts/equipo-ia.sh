#!/usr/bin/env bash
# Equipo de IAs coordinado por Claude Code (el jefe): delega una consigna a otras IAs en modo SOLO LECTURA.
#
#   ./scripts/equipo-ia.sh <ia|todos|equipo-agy> <archivo-consigna> [carpeta-salida]
#
# IAs:
#   agy        Antigravity  · solo lee archivos (si intenta ejecutar un comando, se aborta la revisión)
#   codex      Codex (ChatGPT) · sandbox read-only: puede correr node --check / tests, no escribir
#   pickle     OpenCode + Big Pickle (gratis) · agente plan: no edita, puede correr comandos
#   muse       OpenCode + muse-ember-1.1-free (gratis, el más rápido en la prueba: 6/6 bugs en ~20 s)
#   hy4        OpenCode + hy4-flash-free (gratis, suplente: 6/6 bugs en ~20 s)
#   <modelo>   Cualquier modelo de OpenCode, ej: opencode/deepseek-v4.1-flash-free
#   todos      Corre en paralelo el equipo de EQUIPO_IA_TODOS
#   equipo-agy Corre en paralelo codex + pickle + muse (sin agy, para cuando coordina Antigravity)
#
# Cada respuesta queda en <carpeta-salida>/<ia>.txt (por defecto .agent/logs/equipo-ia/<fecha-hora>/).
[ -z "${BASH_VERSION:-}" ] && exec bash "$0" "$@"
set -uo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:$HOME/.opencode/bin:$HOME/.npm-global/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

IA="${1:-}"; CONSIGNA="${2:-}"
OUT="${3:-.agent/logs/equipo-ia/$(date +%F_%H%M%S)}"
TIMEOUT="${EQUIPO_IA_TIMEOUT:-15m}"
# Equipo por defecto para "todos" y para "equipo-agy"
EQUIPO_IA_TODOS="${EQUIPO_IA_TODOS:-agy codex pickle muse}"
EQUIPO_IA_AGY="${EQUIPO_IA_AGY:-codex pickle muse}"
EQUIPO_IA_JEFE="${EQUIPO_IA_JEFE:-Antigravity}"

if [ -z "$IA" ] || [ ! -f "$CONSIGNA" ]; then
  sed -n '2,17p' "$0" | grep '^#'; exit 2
fi
mkdir -p "$OUT"
PROMPT="$(cat "$CONSIGNA")

REGLAS FIJAS: trabajás en modo SOLO LECTURA. No edites ni crees archivos, no hagas commits, no mandes mensajes,
no toques cuentas, bases de datos ni servicios externos, no instales nada. Respondé en español y corto."

run_one() {
  local ia="$1" file s code
  file="$OUT/$(echo "$ia" | tr '/' '_').txt"
  s=$(date +%s)
  case "$ia" in
    agy)    timeout "$TIMEOUT" agy -p "$PROMPT
IMPORTANTE: NO ejecutes comandos de terminal (en este modo se aborta la revisión). Solo leé archivos." --mode plan --sandbox --print-timeout "$TIMEOUT" ;;
    codex)  timeout "$TIMEOUT" codex exec -s read-only --ephemeral -C "$PWD" -o "$file.last" "$PROMPT" ;;
    pickle) timeout "$TIMEOUT" opencode run --model opencode/big-pickle --agent plan --auto --archived --title "Equipo IA (${EQUIPO_IA_JEFE})" "$PROMPT" ;;
    muse)   timeout "$TIMEOUT" opencode run --model opencode/muse-ember-1.1-free --agent plan --auto --archived --title "Equipo IA (${EQUIPO_IA_JEFE})" "$PROMPT" ;;
    hy4)    timeout "$TIMEOUT" opencode run --model opencode/hy4-flash-free --agent plan --auto --archived --title "Equipo IA (${EQUIPO_IA_JEFE})" "$PROMPT" ;;
    opencode/*) timeout "$TIMEOUT" opencode run --model "$ia" --agent plan --auto --archived --title "Equipo IA (${EQUIPO_IA_JEFE})" "$PROMPT" ;;
    *) echo "IA desconocida: $ia"; return 2 ;;
  esac >"$file" 2>&1 </dev/null
  code=$?
  # Codex: la respuesta final va aparte (sin el log de herramientas)
  [ -f "$file.last" ] && { mv "$file" "$file.log"; mv "$file.last" "$file"; }
  printf '\n' >>"$file"
  echo "=== $ia · ${code} · $(( $(date +%s) - s ))s ===" >>"$file"
  echo "$ia terminó (código $code) → $file"
}

if [ "$IA" = "todos" ]; then
  for x in $EQUIPO_IA_TODOS; do run_one "$x" & done
  wait
elif [ "$IA" = "equipo-agy" ]; then
  for x in $EQUIPO_IA_AGY; do run_one "$x" & done
  wait
else
  run_one "$IA"
fi
echo "Salidas en: $OUT"
