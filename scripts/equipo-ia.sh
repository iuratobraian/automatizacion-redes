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
#   muse       OpenCode + muse-ember-1.1-free (gratis, el más rápido en la prueba: 6/6 bugs en ~20 s)
#   hy4        OpenCode + hy4-flash-free (gratis, suplente: 6/6 bugs en ~20 s)
#   pool       FreeLLMAPI local con modelos fijos (gemini-3.8-flash → gpt-oss-120b → qwen3.8-27b), nunca «auto»
#   freellmapi/<modelo> Cualquier modelo registrado en FreeLLMAPI, ej: freellmapi/qwen3.8-27b
#   <modelo>   Cualquier modelo de OpenCode, ej: opencode/deepseek-v4.1-flash-free
#   muse-edita OpenCode + muse-ember con permiso de EDITAR (agente build). Sin commits, sin instalar,
#              sin cuentas ni servicios. Deja <ia>.diff con el cambio para que Claude lo revise.
#   todos      Corre en paralelo el equipo de EQUIPO_IA_TODOS (por defecto: codex + muse)
#   equipo-agy Corre en paralelo codex + muse + pool (sin agy ni pickle)
#   estado     Muestra qué IAs/modelos están disponibles o marcados sin cupo
#   reset [ia] Limpia el interruptor de cupo de una IA/modelo (o de todas)
#   sincupo <ia> [horas|YYYY-MM-DD] Marca manualmente una IA/modelo como sin cupo
#
# Interruptor compartido de cupo: .agent/equipo-ia-cupo.json (si una IA/modelo sale sin cupo,
# cualquier chat o sesión futura la saltea directo al respaldo y evita pasadas duplicadas).
#
# Cada respuesta queda en <carpeta-salida>/<ia>.txt (por defecto .agent/logs/equipo-ia/<fecha-hora>/).
[ -z "${BASH_VERSION:-}" ] && exec bash "$0" "$@"
set -uo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:$HOME/.opencode/bin:$HOME/.npm-global/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

CUPO_HELPER="scripts/equipo-ia-cupo.mjs"
IA="${1:-}"; CONSIGNA="${2:-}"

case "$IA" in
  estado|status)
    node "$CUPO_HELPER" status; exit $? ;;
  reset)
    node "$CUPO_HELPER" reset "${2:-}"; exit $? ;;
  sincupo)
    node "$CUPO_HELPER" mark-until "${2:-}" "${3:-}" "${4:-}"; exit $? ;;
esac

OUT="${3:-.agent/logs/equipo-ia/$(date +%F_%H%M%S)}"
TIMEOUT="${EQUIPO_IA_TIMEOUT:-15m}"
# Equipo por defecto para "todos" y para "equipo-agy"
EQUIPO_IA_TODOS="${EQUIPO_IA_TODOS:-codex muse}"
EQUIPO_IA_AGY="${EQUIPO_IA_AGY:-codex muse pool}"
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

# OpenCode con relevo: si un modelo falla de verdad, sigue el próximo (muse → hy4 → gemini-3.8-flash → gpt-oss-120b; nunca «auto»)
# IMPORTANTE: no buscar la palabra suelta "quota" sobre una respuesta exitosa (rc=0), porque
# revisar código que habla de cuotas/límites daba falsos "sin cupo" y descartaba respuestas buenas.
oc_is_real_quota_error() {
  local rc="$1" out="$2"
  if [ "$rc" -ne 0 ]; then
    printf '%s' "$out" | grep -qiE 'usage limit|rate limit|quota|exceeded.*limit|too many requests|429|insufficient_quota'
    return $?
  fi
  printf '%s' "$out" | grep -qiE '^(Error:|API Error:|\[ERROR\]).*(usage limit|rate limit|quota|too many requests|429|insufficient_quota)|"error"[[:space:]]*:.*(usage limit|rate limit|quota|insufficient_quota)'
}
oc_run() { # oc_run <agente> <prompt> <modelo1> [modelo2...]
  local agent="$1" prompt="$2" m out rc hasta; shift 2
  for m in "$@"; do
    if hasta="$(node "$CUPO_HELPER" is-blocked "$m" 2>/dev/null)"; then
      echo "[omitido] $m ya estaba sin cupo ($hasta), voy directo al respaldo"
      continue
    fi
    out="$(timeout "$TIMEOUT" opencode run --model "$m" --agent "$agent" --auto --archived --title "Equipo IA (${EQUIPO_IA_JEFE})" "$prompt" 2>&1 </dev/null)"
    rc=$?
    if oc_is_real_quota_error "$rc" "$out"; then
      hasta="$(node "$CUPO_HELPER" mark "$m" "$out" 2>/dev/null || echo 'próxima medianoche')"
      echo "[relevo] $m sin cupo (queda apagado $hasta), pruebo el siguiente"
      continue
    fi
    if [ "$rc" -ne 0 ]; then echo "[relevo] $m falló (código $rc), pruebo el siguiente"; continue; fi
    if [ -z "${out//[[:space:]]/}" ]; then echo "[relevo] $m devolvió respuesta vacía, pruebo el siguiente"; continue; fi
    echo "[modelo] $m"; printf '%s\n' "$out"; return 0
  done
  echo "Error: ningún modelo disponible de OpenCode/FreeLLMAPI respondió."; return 1
}

# FreeLLMAPI directo (como la agencia): sin el prompt de sistema ni las herramientas de OpenCode,
# que hacían que el pool respondiera "request too large". No lee archivos: la consigna debe traer el texto.
pool_run() { # pool_run <prompt> <modelo1> [modelo2...]
  local prompt="$1"; shift
  local diff_ctx=""
  diff_ctx="$(git diff -- ':!*.lock' ':!*.json' 2>/dev/null | head -c 14000 || true)"
  if [ -n "$diff_ctx" ]; then
    prompt="${prompt}

--- CAMBIOS ACTUALES (git diff, recortado a 14k chars) ---
${diff_ctx}"
  fi
  POOL_PROMPT="$prompt" timeout "$TIMEOUT" python3 - "$@" <<'PY'
import json, os, sys, urllib.request
cfg = json.load(open(os.path.expanduser('~/.config/opencode/opencode.json')))
opt = cfg['provider']['freellmapi']['options']
for m in sys.argv[1:]:
    body = json.dumps({'model': m, 'messages': [{'role': 'user', 'content': os.environ['POOL_PROMPT']}]}).encode()
    req = urllib.request.Request(opt['baseURL'].rstrip('/') + '/chat/completions', body,
        {'Authorization': 'Bearer ' + opt['apiKey'], 'Content-Type': 'application/json'})
    try:
        data = json.load(urllib.request.urlopen(req, timeout=240))
        text = (data['choices'][0]['message'].get('content') or '').strip()
        if text:
            print(f"[modelo] freellmapi/{m}\n{text}"); sys.exit(0)
        print(f"[relevo] {m} devolvió respuesta vacía, pruebo el siguiente")
    except Exception as e:
        msg = e.read().decode()[:160] if hasattr(e, 'read') else str(e)[:160]
        print(f"[relevo] {m} falló ({msg}), pruebo el siguiente")
print("Error: ningún modelo de FreeLLMAPI respondió."); sys.exit(1)
PY
}

codex_run() {
  local prompt="$1" last_file="$2" hasta log_out rc
  if hasta="$(node "$CUPO_HELPER" is-blocked codex 2>/dev/null)"; then
    echo "[omitido] codex ya estaba sin cupo ($hasta), no se vuelve a intentar"
    return 3
  fi
  timeout "$TIMEOUT" codex exec -s read-only --ephemeral -C "$PWD" -o "$last_file" "$prompt"
  rc=$?
  return $rc
}

run_one() {
  local ia="$1" file s code before
  file="$OUT/$(echo "$ia" | tr '/' '_').txt"
  s=$(date +%s)
  [ "$ia" = "muse-edita" ] && { git diff >"$OUT/antes.diff" 2>/dev/null; git diff --stat=200 >"$OUT/antes.stat" 2>/dev/null; }
  case "$ia" in
    agy)    timeout "$TIMEOUT" agy -p "$PROMPT
IMPORTANTE: NO ejecutes comandos de terminal (en este modo se aborta la revisión). Solo leé archivos." --mode plan --sandbox --print-timeout "$TIMEOUT" ;;
    codex)  codex_run "$PROMPT" "$file.last" ;;
    pickle) echo "pickle está desactivado por pedido del usuario."; return 2 ;;
    pool)   pool_run "$PROMPT" qwen3.8-27b gpt-oss-120b gemini-3.8-flash gemma-4-31b-it ;;
    muse-edita) oc_run build "$PROMPT_EDIT" opencode/muse-ember-1.1-free opencode/hy4-flash-free freellmapi/gemini-3.8-flash freellmapi/gpt-oss-120b ;;
    muse)   oc_run plan "$PROMPT" opencode/muse-ember-1.1-free opencode/hy4-flash-free freellmapi/gemini-3.8-flash freellmapi/gpt-oss-120b ;;
    hy4)    oc_run plan "$PROMPT" opencode/hy4-flash-free freellmapi/gemini-3.8-flash freellmapi/gpt-oss-120b ;;
    opencode/*|freellmapi/*) oc_run plan "$PROMPT" "$ia" ;;
    *) echo "IA desconocida: $ia"; return 2 ;;
  esac >"$file" 2>&1 </dev/null
  code=$?
  # Codex: guardar el log aparte y detectar automáticamente si se quedó sin cupo
  if [ "$ia" = "codex" ]; then
    local codex_log="$file"
    if [ -f "$file.last" ]; then
      mv "$file" "$file.log"; mv "$file.last" "$file"
      codex_log="$file.log"
    fi
    if [ "$code" -ne 0 ] && [ "$code" -ne 3 ] && oc_is_real_quota_error "$code" "$(cat "$codex_log" 2>/dev/null)"; then
      local hasta_codex
      hasta_codex="$(node "$CUPO_HELPER" mark codex "$(cat "$codex_log" 2>/dev/null)" 2>/dev/null || echo 'próxima medianoche')"
      echo "[relevo] codex sin cupo (queda apagado $hasta_codex)" >>"$file"
    fi
  elif [ -f "$file.last" ]; then
    mv "$file" "$file.log"; mv "$file.last" "$file"
  fi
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

run_group() {
  local planned x
  # shellcheck disable=SC2086
  planned="$(node "$CUPO_HELPER" plan-team "$@")"
  if [ -z "${planned//[[:space:]]/}" ]; then
    echo "Error: ninguna IA del equipo tiene cupo disponible ahora. Revisá: ./scripts/equipo-ia.sh estado"
    return 1
  fi
  for x in $planned; do run_one "$x" & done
  wait
}

if [ "$IA" = "todos" ]; then
  # shellcheck disable=SC2086
  run_group $EQUIPO_IA_TODOS
elif [ "$IA" = "equipo-agy" ]; then
  # shellcheck disable=SC2086
  run_group $EQUIPO_IA_AGY
else
  run_one "$IA"
fi
echo "Salidas en: $OUT"
