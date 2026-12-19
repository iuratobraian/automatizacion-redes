#!/usr/bin/env bash
# Instala (o quita con --quitar) el encendido/despertar automático de la PC con rtcwake + systemd.
#
# Crea tres unidades de sistema en /etc/systemd/system/:
#   1. karen-despertar.service       -> arma la alarma RTC (`rtcwake -m no`) antes del próximo evento
#   2. karen-despertar.timer         -> refresca la alarma cada 15 min y al iniciar la PC
#   3. karen-despertar-sleep.service -> arma la alarma automáticamente justo antes de suspender/hibernar
#
# Uso:
#   sudo ./scripts/instalar-despertar-pc.sh            # instala
#   sudo ./scripts/instalar-despertar-pc.sh --quitar   # quita todo y limpia la alarma
#   ./scripts/instalar-despertar-pc.sh --estado        # muestra alarma RTC, timer y próximos eventos
[ -z "${BASH_VERSION:-}" ] && exec bash "$0" "$@"
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$PWD"
ETC_UNITS="/etc/systemd/system"
LIBEXEC_DIR="/usr/local/libexec/karen-despertar"
VAR_LOG_DIR="/var/log/karen-despertar"
TARGET_USER="${SUDO_USER:-$(id -un)}"
ACTION="${1:-instalar}"

DATA_DIR_DEFAULT="$ROOT/.agent"
if [ -d "$(dirname "$ROOT")/.agent" ]; then
  DATA_DIR_DEFAULT="$(dirname "$ROOT")/.agent"
fi

if [ "$ACTION" = "--estado" ]; then
  echo "=== Alarma RTC actual (/sys/class/rtc/rtc0/wakealarm) ==="
  ALARM="$(cat /sys/class/rtc/rtc0/wakealarm 2>/dev/null || true)"
  if [ -n "$ALARM" ]; then
    if grep -q '^LOCAL$' /etc/adjtime 2>/dev/null; then
      echo "Epoch (RTC local): $ALARM -> $(date -u -d "@$ALARM" '+%Y-%m-%d %H:%M:%S' 2>/dev/null || echo '?') (hora local)"
    else
      echo "Epoch (RTC UTC): $ALARM -> $(date -d "@$ALARM" '+%Y-%m-%d %H:%M:%S %Z' 2>/dev/null || echo '?')"
    fi
  else
    echo "(ninguna alarma RTC armada)"
  fi
  echo ""
  echo "=== Timer de sistema karen-despertar.timer ==="
  systemctl status karen-despertar.timer --no-pager -l 2>/dev/null | head -n 12 || echo "(no instalado)"
  echo ""
  echo "=== Próximo despertar calculado ==="
  node "$ROOT/scripts/proximo-despertar.mjs" --user "$TARGET_USER" || true
  exit 0
fi

if [ "$(id -u)" -ne 0 ]; then
  echo "❌ Para instalar o quitar unidades de sistema ejecutá con sudo:" >&2
  echo "   sudo $0 ${1:-}" >&2
  exit 1
fi

if [ "$ACTION" = "--quitar" ]; then
  systemctl disable --now karen-despertar.timer 2>/dev/null || true
  systemctl disable karen-despertar-sleep.service 2>/dev/null || true
  rm -f \
    "$ETC_UNITS/karen-despertar.service" \
    "$ETC_UNITS/karen-despertar.timer" \
    "$ETC_UNITS/karen-despertar-sleep.service" \
    "/etc/karen-despertar.env"
  rm -rf "$LIBEXEC_DIR"
  systemctl daemon-reload
  rtcwake -m disable >/dev/null 2>&1 || true
  echo "🗑️  Despertar automático de PC quitado y alarma RTC limpiada."
  exit 0
fi

echo "🔧 Instalando despertar automático de PC (usuario: $TARGET_USER)..."
for cmd in rtcwake node; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "❌ Falta el comando requerido: $cmd" >&2
    exit 1
  fi
done
if [ "$TARGET_USER" = "root" ]; then
  echo "⚠️  Estás instalando con usuario destino 'root'. Si tus timers prospectos-* son de tu usuario normal, ejecutá con sudo desde tu usuario." >&2
fi
chmod +x "$ROOT/scripts/proximo-despertar.mjs" "$ROOT/scripts/programar-despertar.sh"
mkdir -p "$ROOT/.agent/logs/despertar" "$LIBEXEC_DIR" "$VAR_LOG_DIR"
chown -R "$TARGET_USER:$TARGET_USER" "$ROOT/.agent/logs/despertar" 2>/dev/null || true

# Archivo de entorno para que incluso vía `sudo` (con env_reset) encuentre DATA_DIR y usuario.
cat > /etc/karen-despertar.env <<EOF
DESPERTAR_USER=$TARGET_USER
DESPERTAR_REPO_ROOT=$ROOT
DESPERTAR_DATA_DIR=$DATA_DIR_DEFAULT
DESPERTAR_LOG_DIR=$VAR_LOG_DIR
EOF
chmod 0644 /etc/karen-despertar.env

# Copiamos los scripts a /usr/local/libexec para cumplir con SELinux en Fedora
# (systemd no permite ejecutar scripts ubicados en /home con contexto user_home_t).
install -m 0755 "$ROOT/scripts/programar-despertar.sh" "$LIBEXEC_DIR/programar-despertar.sh"
install -m 0755 "$ROOT/scripts/proximo-despertar.mjs" "$LIBEXEC_DIR/proximo-despertar.mjs"
if command -v restorecon >/dev/null 2>&1; then
  restorecon -RF "$LIBEXEC_DIR" "$VAR_LOG_DIR" >/dev/null 2>&1 || true
fi

cat > "$ETC_UNITS/karen-despertar.service" <<EOF
[Unit]
Description=Karen Studio · Programar alarma RTC para próxima publicación o bot

[Service]
Type=oneshot
TimeoutStartSec=30
Environment=DESPERTAR_USER=$TARGET_USER
Environment=DESPERTAR_REPO_ROOT=$ROOT
Environment=DESPERTAR_DATA_DIR=$DATA_DIR_DEFAULT
Environment=DESPERTAR_LOG_DIR=$VAR_LOG_DIR
ExecStart=$LIBEXEC_DIR/programar-despertar.sh --armar --user $TARGET_USER
EOF

cat > "$ETC_UNITS/karen-despertar.timer" <<EOF
[Unit]
Description=Karen Studio · Refrescar alarma RTC cada 15 minutos

[Timer]
OnBootSec=2min
OnUnitActiveSec=15min
AccuracySec=1min

[Install]
WantedBy=timers.target
EOF

cat > "$ETC_UNITS/karen-despertar-sleep.service" <<EOF
[Unit]
Description=Karen Studio · Armar alarma RTC antes de suspender o hibernar
Before=sleep.target
StopWhenUnneeded=yes

[Service]
Type=oneshot
TimeoutStartSec=30
Environment=DESPERTAR_USER=$TARGET_USER
Environment=DESPERTAR_REPO_ROOT=$ROOT
Environment=DESPERTAR_DATA_DIR=$DATA_DIR_DEFAULT
Environment=DESPERTAR_LOG_DIR=$VAR_LOG_DIR
ExecStart=$LIBEXEC_DIR/programar-despertar.sh --armar --user $TARGET_USER

[Install]
WantedBy=sleep.target
EOF

systemctl daemon-reload
systemctl enable --now karen-despertar.timer
systemctl enable karen-despertar-sleep.service
if ! systemctl start karen-despertar.service; then
  echo "⚠️  No se pudo armar la primera alarma ahora. Revisá: journalctl -u karen-despertar.service -n 20" >&2
fi

echo "✅ Listo. Estado actual:"
systemctl list-timers karen-despertar.timer --no-pager || true
echo ""
echo "📄 Registros del servicio en: $VAR_LOG_DIR/"
echo "ℹ️  Si alguna vez querés suspender ahora mismo con despertar automático:"
echo "   sudo $ROOT/scripts/programar-despertar.sh --suspender"
