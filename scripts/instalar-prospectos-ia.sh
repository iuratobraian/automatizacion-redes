#!/usr/bin/env bash
# Instala (o quita con --quitar) las búsquedas diarias de prospectos:
#   ChatGPT 09 hs · Antigravity 13 hs · Gemini 16 hs · OpenCode 19 hs · Relevo 22 hs
# (Claude corre a las 11 hs con su propia tarea programada.)
# El relevo hace la porción de cualquier IA que ese día no tuvo cupo, con otra IA que sí tenga.
# Usa temporizadores de systemd del usuario: si la PC estaba apagada a esa hora, corre al prenderla.
[ -z "${BASH_VERSION:-}" ] && exec bash "$0" "$@"
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
UNITS="$HOME/.config/systemd/user"
TAREAS="chatgpt:09 antigravity:13 gemini:16 opencode:19 relevo:22"
TIMERS=""
for pair in $TAREAS; do TIMERS="$TIMERS prospectos-${pair%%:*}.timer"; done

if [ "${1:-}" = "--quitar" ]; then
  # shellcheck disable=SC2086
  systemctl --user disable --now $TIMERS 2>/dev/null || true
  for pair in $TAREAS; do rm -f "$UNITS/prospectos-${pair%%:*}".{service,timer}; done
  systemctl --user daemon-reload
  echo "🗑️  Búsquedas diarias de prospectos quitadas."
  exit 0
fi

echo "🔧 Instalando búsquedas diarias de prospectos (ChatGPT 09 · Antigravity 13 · Gemini 16 · OpenCode 19 · Relevo 22 hs)..."
chmod +x "$ROOT/scripts/prospectos-ia.sh"
mkdir -p "$UNITS"
for pair in $TAREAS; do
  IA="${pair%%:*}"; HORA="${pair##*:}"
  cat > "$UNITS/prospectos-$IA.service" <<EOF
[Unit]
Description=Karen Studio · Prospectos diarios con $IA

[Service]
Type=oneshot
WorkingDirectory=$ROOT
ExecStart=$ROOT/scripts/prospectos-ia.sh $IA
TimeoutStartSec=$([ "$IA" = relevo ] && echo 240min || echo 60min)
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
# shellcheck disable=SC2086
systemctl --user enable --now $TIMERS
echo "✅ Listo. Próximas búsquedas:"
systemctl --user list-timers | grep prospectos || true
echo "📄 Registros en: $ROOT/.agent/logs/prospectos-ia/"
