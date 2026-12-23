#!/usr/bin/env bash
# Búsqueda diaria de PROSPECTOS con una IA: chatgpt | gemini | antigravity | opencode
# y el RELEVO de la noche: si a una IA no le alcanzó el cupo y su porción quedó vacía, otra la hace.
# La programan temporizadores de systemd (1 vez por día cada una). A mano:
#   ./scripts/prospectos-ia.sh gemini
#   ./scripts/prospectos-ia.sh relevo
# Modelos (se prueban en orden; si uno no tiene cupo, sigue el próximo):
#   PROSPECTOS_GEMINI_AGY_MODEL (por defecto gemini-helium-medium, vía Antigravity; es el primero que se prueba)
#   PROSPECTOS_GEMINI_MODELS   (relevo con la CLI de Gemini: gemini-3.5-flash-lite gemini-3-flash)
#   PROSPECTOS_OPENCODE_MODELS (por defecto opencode/big-pickle opencode/hy4-flash-free opencode/muse-ember-1.1-free)
[ -z "${BASH_VERSION:-}" ] && exec bash "$0" "$@"
set -uo pipefail
IA="${1:-}"
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:$HOME/.opencode/bin:$HOME/.npm-global/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

LOG_DIR=".agent/logs/prospectos-ia"
mkdir -p "$LOG_DIR"
HOY="$(date +%F)"
TIMEOUT="${PROSPECTOS_TIMEOUT:-45m}"
GEMINI_AGY_MODEL="${PROSPECTOS_GEMINI_AGY_MODEL:-gemini-helium-medium}"
GEMINI_MODELS="${PROSPECTOS_GEMINI_MODELS:-gemini-3.5-flash-lite gemini-3-flash}"
OPENCODE_MODELS="${PROSPECTOS_OPENCODE_MODELS:-${PROSPECTOS_OPENCODE_MODEL:-opencode/big-pickle} opencode/hy4-flash-free opencode/muse-ember-1.1-free}"
# Orden del relevo (Claude corre aparte con su tarea programada y no hace relevos)
RELAY_ORDER="${PROSPECTOS_RELEVO:-chatgpt gemini opencode antigravity}"
PORCIONES="claude chatgpt antigravity gemini opencode"
QUOTA_RE='usage limit|rate limit|quota|resource.?exhausted|429|too many requests|exceeded|sin cupo|no longer available'

prompt_for() { # $1 = IA que trabaja, $2 = porción que cubre (vacío = la suya)
  local extra="" flags="--ia=$1"
  if [ -n "${2:-}" ]; then
    flags="--ia=$1 --cubre=$2"
    extra=" Hoy hacés el RELEVO de '$2', que se quedó sin cupo: usá '$flags' en plan y agregar."
  fi
  # Antigravity (y Gemini, que corre en Antigravity) usa sandbox de terminal y desde ahí no llega a Playwriter.
  local chrome=""
  case "$1" in antigravity|gemini) chrome="
Los comandos hashtag, perfil y agregar usan Chrome vía Playwriter (127.0.0.1:19988) y desde el sandbox de terminal
fallan con 'No pude prender Playwriter': corré esos tres fuera del sandbox desde el primer intento." ;; esac
  printf '%s' "Sos el buscador de prospectos de la agencia. Tu nombre de IA es '$1'.$extra
Leé docs/prospectos-ia-playbook.md y seguilo al pie de la letra, usando $flags en todos los comandos.
Solo podés ejecutar 'node tools/prospectos.mjs ...' y buscar en la web. No edites archivos, no hagas commits,
no mandes mensajes ni interactúes con cuentas.$chrome Terminá con el resumen de 3-5 líneas."
}

# Cuántos prospectos tiene hoy una porción
porcion_hoy() {
  node tools/prospectos.mjs resumen --asignacion="$1" 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).total||0)}catch{console.log(0)}})'
}

# Deja prendido el programa de fondo de Playwriter ANTES de lanzar a la IA: dentro del sandbox de un agente
# (Antigravity) no se puede levantar y todas las cargas fallaban con "No pude prender Playwriter".
# Va en un "scope" propio de systemd: si no, al terminar el servicio (Type=oneshot) systemd mata todo su grupo,
# setsid incluido, y Playwriter no queda prendido para la próxima IA. Si no arranca, no se reintenta en la misma corrida.
PLAYWRITER_FALLO=""
playwriter_arriba() { curl -sf -m 3 http://127.0.0.1:19988/extensions/status >/dev/null; }
preparar_playwriter() {
  playwriter_arriba && return 0
  [ -n "$PLAYWRITER_FALLO" ] && { echo "⚠️ Playwriter sigue apagado (ya falló en esta corrida)"; return 1; }
  echo "🔌 Prendo Playwriter antes de arrancar"
  # systemd-run --scope se pasa a sí mismo al scope y ejecuta npx; si no puede crear el scope, va el setsid de siempre
  ( systemd-run --user --scope --quiet --collect --unit="playwriter-prospectos-$$-$RANDOM" \
      npx -y playwriter@latest session new >/dev/null 2>&1 </dev/null \
    || setsid nohup npx -y playwriter@latest session new >/dev/null 2>&1 </dev/null ) &
  for _ in $(seq 1 30); do sleep 2; playwriter_arriba && { echo "✅ Playwriter listo"; return 0; }; done
  PLAYWRITER_FALLO=1
  echo "⚠️ Playwriter no prendió: las cargas pueden fallar"
  return 1
}

# Corre una IA. Devuelve 0 si arrancó y terminó sin error de cupo.
correr() { # $1 = IA, $2 = porción a cubrir (opcional)
  local ia="$1" cubre="${2:-}" prompt out code m
  preparar_playwriter
  prompt="$(prompt_for "$ia" "$cubre")"
  case "$ia" in
    chatgpt)
      out="$(timeout "$TIMEOUT" codex exec -s workspace-write -c sandbox_workspace_write.network_access=true --ephemeral -C "$PWD" "$prompt" 2>&1)"; code=$?
      printf '%s\n' "$out"
      [ $code -eq 0 ] && ! printf '%s' "$out" | tail -40 | grep -qiE "$QUOTA_RE" ;;
    gemini)
      # Gemini Helium (Medium) solo existe en Antigravity (la CLI de Gemini da 404)
      if [ -n "$GEMINI_AGY_MODEL" ]; then
        echo "--- Gemini con $GEMINI_AGY_MODEL (Antigravity)"
        out="$(timeout "$TIMEOUT" agy -p "$prompt" --model "$GEMINI_AGY_MODEL" --dangerously-skip-permissions --print-timeout 45m 2>&1)"; code=$?
        printf '%s\n' "$out"
        if [ $code -eq 0 ] && ! printf '%s' "$out" | tail -40 | grep -qiE "$QUOTA_RE"; then return 0; fi
        echo "[relevo] $GEMINI_AGY_MODEL no pudo, pruebo con la CLI de Gemini"
      fi
      for m in $GEMINI_MODELS; do
        echo "--- Gemini con $m"
        out="$(GEMINI_CLI_TRUST_WORKSPACE=true timeout "$TIMEOUT" gemini -m "$m" --approval-mode yolo -p "$prompt" 2>&1)"; code=$?
        printf '%s\n' "$out"
        if [ $code -ne 0 ] && printf '%s' "$out" | grep -qiE "$QUOTA_RE"; then echo "[relevo] $m sin cupo, pruebo el siguiente"; continue; fi
        [ $code -eq 0 ] && return 0
      done
      return 1 ;;
    opencode)
      for m in $OPENCODE_MODELS; do
        echo "--- OpenCode con $m"
        out="$(timeout "$TIMEOUT" opencode run --model "$m" --auto --archived --title "Prospectos diarios $HOY" "$prompt" 2>&1)"; code=$?
        printf '%s\n' "$out"
        if printf '%s' "$out" | grep -qiE "$QUOTA_RE"; then echo "[relevo] $m sin cupo, pruebo el siguiente"; continue; fi
        [ $code -eq 0 ] && return 0
      done
      return 1 ;;
    antigravity)
      out="$(timeout "$TIMEOUT" agy -p "$prompt" --dangerously-skip-permissions --print-timeout 45m 2>&1)"; code=$?
      printf '%s\n' "$out"
      [ $code -eq 0 ] && ! printf '%s' "$out" | tail -40 | grep -qiE "$QUOTA_RE" ;;
    *) echo "IA desconocida: $ia"; return 2 ;;
  esac
}

if [ "$IA" = "relevo" ]; then
  LOG="$LOG_DIR/$HOY-relevo.log"
  {
    echo "=== $(date '+%F %T') · Relevo de prospectos ==="
    for porcion in $PORCIONES; do
      [ "$(porcion_hoy "$porcion")" -gt 0 ] && { echo "✅ $porcion ya sumó prospectos hoy"; continue; }
      echo "⚠️ La porción de $porcion está vacía: busco quién la cubra"
      for r in $RELAY_ORDER; do
        [ "$r" = "$porcion" ] && continue
        [ -f "$LOG_DIR/$HOY-$r.sincupo" ] && { echo "   $r sin cupo hoy, sigo"; continue; }
        echo "   → $r cubre a $porcion"
        if correr "$r" "$porcion" && [ "$(porcion_hoy "$porcion")" -gt 0 ]; then echo "   ✅ $r cubrió a $porcion"; break; fi
        echo "   ❌ $r no pudo"; touch "$LOG_DIR/$HOY-$r.sincupo"
      done
    done
    echo "=== Fin relevo $(date '+%F %T') ==="
  } >>"$LOG" 2>&1
  exit 0
fi

case "$IA" in chatgpt|gemini|antigravity|opencode) ;; *) echo "Uso: $0 chatgpt|gemini|antigravity|opencode|relevo"; exit 2 ;; esac
LOG="$LOG_DIR/$HOY-$IA.log"
{
  echo "=== $(date '+%F %T') · Prospectos con $IA ==="
  if correr "$IA"; then
    rm -f "$LOG_DIR/$HOY-$IA.sincupo"
    if [ "$(porcion_hoy "$IA")" -gt 0 ]; then echo "✅ $IA sumó prospectos"; else echo "⚠️ $IA no encontró prospectos: el relevo prueba su porción con otra IA"; fi
  else
    # Sin cupo o con error: no se usa para relevos hoy y su porción la hace otra IA a la noche
    touch "$LOG_DIR/$HOY-$IA.sincupo"; echo "⚠️ $IA sin cupo o con error: queda para el relevo"
  fi
  echo "=== Fin $(date '+%F %T') ==="
} >>"$LOG" 2>&1
