#!/usr/bin/env bash
# Instala (o quita con --quitar) las búsquedas diarias de prospectos con Antigravity (14 hs) y OpenCode (17 hs).
# Usa temporizadores de systemd del usuario: si la PC estaba apagada a esa hora, corre al prenderla.
[ -z "${BASH_VERSION:-}" ] && exec bash "$0" "$@"
set -euo pipefail
cd "$(dirname "$0")/.."
echo "🔧 Instalando búsquedas diarias de prospectos (Antigravity 14 hs · OpenCode 17 hs)..."
ROOT="$PWD"
UNITS="$HOME/.config/systemd/user"

if [ "${1:-}" = "--quitar" ]; then
  systemctl --user disable --now prospectos-antigravity.timer prospectos-opencode.timer 2>/dev/null || true
  rm -f "$UNITS"/prospectos-{antigravity,opencode}.{service,timer}
  systemctl --user daemon-reload
  echo "🗑️  Búsquedas diarias con Antigravity y OpenCode quitadas."
  exit 0
fi

chmod +x "$ROOT/scripts/prospectos-ia.sh"
mkdir -p "$UNITS"
for pair in antigravity:14 opencode:17; do
  IA="${pair%%:*}"; HORA="${pair##*:}"
  cat > "$UNITS/prospectos-$IA.service" <<EOF
[Unit]
Description=Karen Studio · Prospectos diarios con $IA

[Service]
Type=oneshot
WorkingDirectory=$ROOT
ExecStart=$ROOT/scripts/prospectos-ia.sh $IA
TimeoutStartSec=60min
EOF
  cat > "$UNITS/prospectos-$IA.timer" <<EOF
[Unit]
Description=Karen Studio · Prospectos diarios con $IA (1 vez por día, $HORA hs)

[Timer]
OnCalendar=*-*-* $HORA:00:00
Persistent=true
RandomizedDelaySec=300

[Install]
WantedBy=timers.target
EOF
done
systemctl --user daemon-reload
systemctl --user enable --now prospectos-antigravity.timer prospectos-opencode.timer
echo "✅ Listo. Próximas búsquedas:"
systemctl --user list-timers | grep prospectos || true
echo "📄 Registros en: $ROOT/.agent/logs/prospectos-ia/"
