#!/usr/bin/env bash
# Programa el RTC (rtcwake) para despertar la PC antes de la próxima publicación o ronda de bots.
#
# Modos:
#   --mostrar / --dry-run   Solo muestra el próximo despertar y el comando rtcwake (sin sudo)
#   --armar (default)       Carga la alarma RTC con `rtcwake -m no` sin suspender la PC
#   --suspender             Carga la alarma RTC y suspende en RAM (`mem` / S3 deep)
#   --hibernar              Carga la alarma RTC e hiberna a disco (`disk`)
#   --apagar                Carga la alarma RTC y apaga (`off`)
#   --auto-suspender        Igual que --suspender, pero cancela si hay bots activos o un evento en <10 min
#   --limpiar               Borra la alarma RTC actual (`rtcwake -m disable`)
#
# Opciones:
#   --lead <min>            Minutos de anticipación antes del evento (default: 3)
#   --user <usuario>        Usuario dueño de los timers systemd de usuario
#   --extra-times <HH:MM,…> Horarios diarios fijos adicionales separados por coma
[ -z "${BASH_VERSION:-}" ] && exec bash "$0" "$@"
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# Cuando corre desde /usr/local/libexec/karen-despertar (ej. vía sudoers/systemd),
# cargamos la configuración fija generada por instalar-despertar-pc.sh.
if [ -f /etc/karen-despertar.env ] && [ "$SCRIPT_DIR" = "/usr/local/libexec/karen-despertar" ]; then
  # shellcheck disable=SC1091
  . /etc/karen-despertar.env
fi
if [ -n "${DESPERTAR_REPO_ROOT:-}" ]; then
  ROOT="$DESPERTAR_REPO_ROOT"
else
  cd "$SCRIPT_DIR/.."
  ROOT="$PWD"
fi
LOG_DIR="${DESPERTAR_LOG_DIR:-$ROOT/.agent/logs/despertar}"
LOG_FILE="$LOG_DIR/$(date +%Y-%m-%d).log"
mkdir -p "$LOG_DIR" 2>/dev/null || true

MODE="armar"
LEAD="${DESPERTAR_LEAD_MIN:-3}"
TARGET_USER="${DESPERTAR_USER:-${SUDO_USER:-}}"
EXTRA_TIMES="${DESPERTAR_EXTRA_TIMES:-}"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --mostrar|--dry-run) MODE="mostrar" ;;
    --armar) MODE="armar" ;;
    --suspender) MODE="suspender" ;;
    --hibernar) MODE="hibernar" ;;
    --apagar) MODE="apagar" ;;
    --auto-suspender) MODE="auto-suspender" ;;
    --limpiar) MODE="limpiar" ;;
    --lead) LEAD="${2:-3}"; shift ;;
    --user) TARGET_USER="${2:-}"; shift ;;
    --extra-times) EXTRA_TIMES="${2:-}"; shift ;;
    -h|--help)
      sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Opción desconocida: $1" >&2
      exit 1
      ;;
  esac
  shift
done

log() {
  local line="[$(date '+%Y-%m-%d %H:%M:%S')] $*"
  echo "$line"
  echo "$line" >> "$LOG_FILE" 2>/dev/null || true
}

run_rtcwake() {
  if [ "$(id -u)" -eq 0 ]; then
    rtcwake "$@"
  elif sudo -n true 2>/dev/null; then
    sudo -n rtcwake "$@"
  else
    echo "❌ Se necesitan permisos de root para ejecutar rtcwake." >&2
    echo "   Probá: sudo $0 --$MODE" >&2
    echo "   O instalá el timer de sistema con: sudo ./scripts/instalar-despertar-pc.sh" >&2
    return 1
  fi
}

if [ "$MODE" = "limpiar" ]; then
  run_rtcwake -m disable
  log "🧹 Alarma RTC limpiada."
  exit 0
fi

CALC_ARGS=(--lead-minutes "$LEAD")
[ -n "$TARGET_USER" ] && CALC_ARGS+=(--user "$TARGET_USER")
[ -n "$EXTRA_TIMES" ] && CALC_ARGS+=(--extra-times "$EXTRA_TIMES")

if [ "$MODE" = "mostrar" ]; then
  JSON_OUT="$(node "$SCRIPT_DIR/proximo-despertar.mjs" --json "${CALC_ARGS[@]}")"
  node -e '
    const r = JSON.parse(process.argv[1]);
    console.log(`Datos: ${r.dataDir}`);
    console.log(`Ahora: ${new Date(r.nowIso).toLocaleString("es-AR", { hour12: false })}`);
    for (const w of r.warnings || []) console.log(`⚠️  ${w}`);
    if (r.overdueCount > 0) console.log(`ℹ️  Eventos vencidos en las últimas 48 h (ignorados para RTC): ${r.overdueCount}`);
    if (!r.nextEvent) {
      console.log("Sin eventos futuros detectados.");
      process.exit(2);
    }
    console.log(`\nPróximo evento: [${r.nextEvent.source}] ${r.nextEvent.detail}`);
    console.log(`  Hora evento : ${new Date(r.nextEvent.atMs).toLocaleString("es-AR", { hour12: false })} (${r.nextEvent.atIso})`);
    console.log(`  Despertar   : ${r.wakeAtLocal} (epoch ${r.wakeAtEpoch}, -${r.leadMinutes} min)`);
    if ((r.upcoming || []).length > 1) {
      console.log("\nSiguientes eventos:");
      for (const ev of r.upcoming.slice(1, 6)) console.log(`  - ${ev.atLocal}  [${ev.source}] ${ev.detail}`);
    }
    console.log("\nComando (solo armar, sin suspender):");
    console.log(`  sudo rtcwake -m disable && sudo rtcwake -m no -t ${r.wakeAtEpoch}`);
    console.log("Comando (suspender en RAM y despertar sola):");
    console.log(`  sudo rtcwake -m disable && sudo rtcwake -m mem -t ${r.wakeAtEpoch}`);
  ' "$JSON_OUT"
  exit 0
fi

# Obtenemos el epoch de despertar
EPOCH=""
if ! EPOCH="$(node "$SCRIPT_DIR/proximo-despertar.mjs" --epoch "${CALC_ARGS[@]}")"; then
  log "ℹ️  No hay eventos futuros para programar en el RTC."
  exit 0
fi

if ! [[ "$EPOCH" =~ ^[0-9]+$ ]]; then
  log "❌ Epoch inválido devuelto por proximo-despertar.mjs: '$EPOCH'"
  exit 1
fi

WAKE_HUMAN="$(date -d "@$EPOCH" '+%Y-%m-%d %H:%M:%S' 2>/dev/null || echo "epoch $EPOCH")"

if [ "$MODE" = "auto-suspender" ]; then
  NOW="$(date +%s)"
  DIFF="$((EPOCH - NOW))"
  if [ "$DIFF" -lt 600 ]; then
    log "⏭️  Auto-suspensión omitida: próximo despertar en ${DIFF}s (<10 min)."
    MODE="armar"
  elif pgrep -f 'prospectos-ia\.sh|agency-prospect-hunter\.mjs|ig-publisher\.mjs|dm-monitor\.mjs|tiktok-publisher\.mjs|fabrica-auto-render\.mjs' >/dev/null 2>&1; then
    log "⏭️  Auto-suspensión omitida: hay un bot corriendo en este momento."
    MODE="armar"
  else
    MODE="suspender"
  fi
fi

# Lock para evitar que el timer, el hook de sleep y una ejecución manual se pisen la alarma.
LOCK_FILE="/tmp/karen-despertar.lock"
exec 9>"$LOCK_FILE"
if command -v flock >/dev/null 2>&1; then
  flock -w 15 9 || { log "❌ No se pudo obtener lock en $LOCK_FILE"; exit 1; }
fi

# Limpiar alarma anterior evita errores en drivers RTC que no permiten sobrescribir directo.
run_rtcwake -m disable >/dev/null 2>&1 || true

case "$MODE" in
  armar)
    run_rtcwake -m no -t "$EPOCH" >/dev/null
    log "⏰ Alarma RTC armada para $WAKE_HUMAN (sin suspender)."
    ;;
  suspender)
    log "😴 Suspendiendo PC (mem/deep). Despertará el $WAKE_HUMAN..."
    run_rtcwake -m mem -t "$EPOCH"
    log "🌅 PC despertó."
    ;;
  hibernar)
    log "💤 Hibernando PC (disk). Despertará el $WAKE_HUMAN..."
    run_rtcwake -m disk -t "$EPOCH"
    log "🌅 PC volvió de hibernación."
    ;;
  apagar)
    log "⏻ Apagando PC (off). Intentará encender el $WAKE_HUMAN..."
    run_rtcwake -m off -t "$EPOCH"
    ;;
esac
