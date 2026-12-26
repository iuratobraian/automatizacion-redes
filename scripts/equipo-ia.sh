#!/usr/bin/env bash
# Equipo de IAs coordinado por Claude Code (el jefe): delega una consigna a otras IAs.
# Todas trabajan en SOLO LECTURA salvo `muse-edita`, que edita SOLO los archivos que nombra la consigna
# (después Claude revisa el cambio: el script deja la lista de archivos tocados y el diff).
#
#   ./scripts/equipo-ia.sh <ia|todos|equipo-agy> <archivo-consigna> [carpeta-salida]
#
# IAs:
#   agy        Antigravity  · solo lee archivos (si intenta ejecutar un comando, se aborta la revisión)
#   codex      Codex (ChatGPT) · sandbox read-only: puede correr node --check / tests, no escribir
#   pickle     OpenCode + Big Pickle (gratis) · agente plan: no edita, puede correr comandos
#   muse       OpenCode + muse-ember-1.1-free (gratis, el más rápido en la prueba: 6/6 bugs en ~20 s)
#   hy4        OpenCode + hy4-flash-free (gratis, suplente: 6/6 bugs en ~20 s)
#   pool       FreeLLMAPI local (auto → qwen3.8-27b → gemini-3.8-flash) · rotación sobre todas tus keys
#   freellmapi/<modelo> Cualquier modelo registrado en FreeLLMAPI, ej: freellmapi/qwen3.8-27b
#   <modelo>   Cualquier modelo de OpenCode, ej: opencode/deepseek-v4.1-flash-free
#   muse-edita OpenCode + muse-ember con permiso de EDITAR (agente build). Sin commits, sin instalar,
#              sin cuentas ni servicios. Deja <ia>.diff con el cambio para que Claude lo revise.
#   todos      Corre en paralelo el equipo de EQUIPO_IA_TODOS (por defecto: codex + muse)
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
EQUIPO_IA_TODOS="${EQUIPO_IA_TODOS:-codex muse}"
EQUIPO_IA_AGY="${EQUIPO_IA_AGY:-codex pickle muse}"
EQUIPO_IA_JEFE="${EQUIPO_IA_JEFE:-Antigravity}"

if [ -z "$IA" ] || [ ! -f "$CONSIGNA" ]; then
  sed -n '2,17p' "$0" | grep '^#'; exit 2
fi
mkdir -p "$OUT"
PROMPT="$(cat "$CONSIGNA")

REGLAS FIJAS: trabajás en modo SOLO LECTURA. No edites ni crees archivos, no hagas commits, no mandes mensajes,
no toques cuentas, bases de datos ni servicios externos, no instales nada. Respondé en español y corto."
PROMPT_EDIT="$(cat "$CONSIGNA")

REGLAS FIJAS (modo edición): editá SOLO los archivos que nombra la consigna; si hace falta tocar otro, no lo toques
y avisalo. No hagas commits ni push, no cambies de rama, no instales nada, no toques .env ni credenciales, no mandes
mensajes ni toques cuentas, bases de datos o servicios externos. Mantené el estilo del archivo. Al terminar corré
\`node --check\` sobre los .js/.mjs que tocaste y respondé en español, corto: qué cambiaste (archivo:línea) y qué no pudiste."

# OpenCode con relevo: si un modelo gratis se queda sin cupo, sigue el próximo (muse → hy4 → big-pickle)
oc_run() { # oc_run <agente> <prompt> <modelo1> [modelo2...]
  local agent="$1" prompt="$2" m out rc; shift 2
  for m in "$@"; do
    out="$(timeout "$TIMEOUT" opencode run --model "$m" --agent "$agent" --auto --archived --title "Equipo IA (${EQUIPO_IA_JEFE})" "$prompt" 2>&1 </dev/null)"
    rc=$?
    if printf '%s' "$out" | grep -qiE 'usage limit|rate limit|quota'; then echo "[relevo] $m sin cupo, pruebo el siguiente"; continue; fi
    if [ "$rc" -ne 0 ]; then echo "[relevo] $m falló (código $rc), pruebo el siguiente"; continue; fi
    echo "[modelo] $m"; printf '%s\n' "$out"; return 0
  done
  echo "Error: ningún modelo disponible de OpenCode/FreeLLMAPI respondió."; return 1
}

run_one() {
  local ia="$1" file s code before
  file="$OUT/$(echo "$ia" | tr '/' '_').txt"
  s=$(date +%s)
  [ "$ia" = "muse-edita" ] && { git diff >"$OUT/antes.diff" 2>/dev/null; git diff --stat=200 >"$OUT/antes.stat" 2>/dev/null; }
  case "$ia" in
    agy)    timeout "$TIMEOUT" agy -p "$PROMPT
IMPORTANTE: NO ejecutes comandos de terminal (en este modo se aborta la revisión). Solo leé archivos." --mode plan --sandbox --print-timeout "$TIMEOUT" ;;
    codex)  timeout "$TIMEOUT" codex exec -s read-only --ephemeral -C "$PWD" -o "$file.last" "$PROMPT" ;;
    pickle) oc_run plan "$PROMPT" opencode/big-pickle freellmapi/auto ;;
    pool)   oc_run plan "$PROMPT" freellmapi/auto freellmapi/qwen3.8-27b freellmapi/gemini-3.8-flash ;;
    muse-edita) oc_run build "$PROMPT_EDIT" opencode/muse-ember-1.1-free opencode/hy4-flash-free opencode/big-pickle ;;
    muse)   oc_run plan "$PROMPT" opencode/muse-ember-1.1-free opencode/hy4-flash-free opencode/big-pickle freellmapi/auto ;;
    hy4)    timeout "$TIMEOUT" opencode run --model opencode/hy4-flash-free --agent plan --auto --archived --title "Equipo IA (${EQUIPO_IA_JEFE})" "$PROMPT" ;;
    opencode/*|freellmapi/*) timeout "$TIMEOUT" opencode run --model "$ia" --agent plan --auto --archived --title "Equipo IA (${EQUIPO_IA_JEFE})" "$PROMPT" ;;
    *) echo "IA desconocida: $ia"; return 2 ;;
  esac >"$file" 2>&1 </dev/null
  code=$?
  # Codex: la respuesta final va aparte (sin el log de herramientas)
  [ -f "$file.last" ] && { mv "$file" "$file.log"; mv "$file.last" "$file"; }
  # OpenCode: el rastro de herramientas va a .log y en .txt queda solo la respuesta (menos tokens al leer)
  if [ ! -f "$file.log" ] && grep -q $'\e\\[' "$file" 2>/dev/null; then
    cp "$file" "$file.log"
    sed -E $'s/\e\\[[0-9;]*m//g' "$file.log" | grep -vE '^(> |→ |✱ |\$ |⚙ |←)|^[[:space:]]*$' >"$file"
  fi
  # Modo edición: qué archivos cambió y el diff, para que Claude revise solo eso
  if [ "$ia" = "muse-edita" ]; then
    git diff >"$OUT/despues.diff" 2>/dev/null
    git diff --stat=200 >"$OUT/despues.stat" 2>/dev/null
    diff "$OUT/antes.diff" "$OUT/despues.diff" >"$OUT/$ia.diff" 2>/dev/null
    { echo "--- Archivos que cambiaron durante la edición:"; diff "$OUT/antes.stat" "$OUT/despues.stat" | grep '^>' | grep '|' | sed 's/^> */  /'
      echo "Diff de esos cambios: $OUT/$ia.diff"; } >>"$file"
  fi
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
