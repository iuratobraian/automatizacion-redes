#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# archivar-tradeshare.sh
# Mueve a _archivo-tradeshare/ los archivos de TradeShare que
# Karen Studio (puente local + portal + Fábrica) ya no usa.
# No borra nada. Por defecto SOLO MUESTRA lo que haría.
#
#   ./archivar-tradeshare.sh            → vista previa
#   ./archivar-tradeshare.sh --aplicar  → mueve los archivos
#
# La lista se armó siguiendo los imports desde agency-bridge-server.mjs:
# ninguno de estos archivos es cargado ni lanzado por la agencia.
# ─────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$0")"

DEST="_archivo-tradeshare"
APLICAR=0
[[ "${1:-}" == "--aplicar" ]] && APLICAR=1

ARCHIVOS=(
  # Bots y publicadores de TradeShare
  arena-auth.mjs arena-generator.mjs aurora-colmena-hive.mjs autonomous-content-engine.mjs
  bulk-generator.mjs chatgpt-auth.mjs chatgpt-generator.mjs content-auto-generator.mjs
  content-rotator.mjs facebook-groups-bot.mjs facebook-publisher.mjs folder-manager.mjs
  gemini-auth.mjs gemini-generator.mjs gemini-proxy.mjs ig-auth.mjs ig-bridge.mjs ig-bridge-v2.mjs
  ig-config-default.mjs ig-daemon.mjs ig-debug-comments.mjs ig-feed-from-folder.mjs
  ig-playwriter-daemon.mjs ig-publisher-debug.mjs image-resizer-studio.mjs keywords-master.mjs
  manus-auth.mjs manus-generator.mjs meta-auth.mjs meta-generator.mjs meta-video-synthesizer.mjs
  news-scraper.py news-scraper.log open-n8n-visual.mjs prompt-library.js real-news-publisher.mjs
  reddit-publisher.mjs reddit-setup-session.mjs sanitize-databases.mjs sharp-image-studio.mjs
  threads-dm.mjs threads-marketing-bot.py threads-publisher.mjs threads-setup-session.mjs
  tiktok-publisher.mjs trader-hunter-conversational.mjs trader-hunter-crm.mjs training-recorder.mjs
  video-publisher-daemon.mjs x-publisher.mjs x-setup-session.mjs youtube-publisher.mjs
  tradeshare-n8n-outreach.json trends-radar-db.json
  # Orquestadores y servidor viejo de TradeShare (puerto 5680 anterior)
  server.mjs daily-scheduler.mjs scheduler.mjs pipeline-orchestrator.mjs
  marketing-loop-orchestrator.mjs session-health-checker.mjs
  marketing-boot.sh start-local-automation.sh SOCIAL_BOTS_MANUAL.md
  # Grabaciones y capturas de promos viejas
  capture-fullpage.mjs capture-screenshots.mjs compile-promo-video.mjs
  record-promo-sectors-4k.mjs record-promo-video.mjs
  # Pruebas de TradeShare
  qa-endpoints-battery.mjs test-ai-token-optimizer.mjs test-autonomous-content-pipeline.mjs
  test-autonomous-qa.mjs test-meta-video-synthesizer.mjs test-performance-crm.mjs
  test-playwriter.mjs test-server-endpoints.mjs test-trader-hunter-battery.mjs
  # Utilidades que solo usaban los bots viejos
  utils/cloudinary-uploader.mjs utils/imageHelper.js utils/logger.js utils/safe-limits.mjs
  utils/stealth-driver.mjs utils/stealth_driver.py
  # Copias que no publica nadie: Vercel y el puente usan karen-agency-vercel/public
  vercel.json api public
)

es_rastreado() { git ls-files --error-unmatch "$1" >/dev/null 2>&1; }

movidos=0; faltan=0
for f in "${ARCHIVOS[@]}"; do
  if [[ ! -e "$f" ]]; then
    echo "  (no existe) $f"; faltan=$((faltan+1)); continue
  fi
  destino="$DEST/$f"
  if [[ $APLICAR -eq 1 ]]; then
    mkdir -p "$(dirname "$destino")"
    if es_rastreado "$f"; then git mv "$f" "$destino"; else mv "$f" "$destino"; fi
    echo "  movido   $f"
  else
    echo "  movería  $f"
  fi
  movidos=$((movidos+1))
done

echo
if [[ $APLICAR -eq 1 ]]; then
  echo "✅ $movidos elementos movidos a $DEST/ ($faltan no existían)."
  echo "Comprobando que el puente sigue compilando..."
  node --check agency-bridge-server.mjs && node --check agency-routes.mjs && node --check agency-manager.mjs && echo "✅ Puente OK"
  echo "Reiniciá Karen Studio — Puente Local & Bots y probá /agency, /admin, /client y /fabrica-de-reels."
else
  echo "Vista previa: $movidos elementos. Para moverlos: ./archivar-tradeshare.sh --aplicar"
fi

echo
echo "Nota: .threads-cookies.json y .threads-commented-posts.json no se tocan."
echo "Tienen datos de sesión viejos de Threads: si ya no los usan, conviene borrarlos a mano."
