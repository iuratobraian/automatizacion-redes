#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# preparar-deploy-vercel.sh
# Deja karen-agency-vercel/ listo para publicar en Vercel.
#
# Fuentes únicas:
#   - Portal (agency, admin, client, soporte): karen-agency-vercel/public/
#     (el puente local ahora sirve exactamente esos archivos)
#   - Fábrica de Reels: "fabrica de reels/"  → se copia a
#     karen-agency-vercel/public/fabrica-de-reels/
#   - Guías: GUIAS/ → karen-agency-vercel/public/fabrica-de-reels/guias/
#   - APK Android: scripts/apk-android.sh la recompila (y sube la versión) solo si
#     cambió lo nativo de android-app/; deja downloads/version.json para el aviso.
#
# Uso:  ./preparar-deploy-vercel.sh
# Después:  commit + push a main (Vercel despliega solo)
# ─────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$0")"

ORIGEN="fabrica de reels"
DESTINO="karen-agency-vercel/public/fabrica-de-reels"
FRONT=(index.html app.js styles.css studio.css studio-theme.js reel-layouts-extra.js voice-edit.js reel-renderer.js render-presets.js script-clarity.js reel-brain.js ideas-library.js rb-sounds.js rb-sounds-recipes.js sfx-engine.js reel-dynamics.js motion-stickers.js dynamic-fx.js motion-scenes-fx.js elastic-fx.js text-fx.js text-fx2.js text-fx3.js motion-pack3.js micro-fx.js scene-fx.js lottie-widgets.js strategy-panel.js premium-production.js phrase-intent.js director-design.js motion-autopilot.js reel-director.js reel-recipe.js music-library.js motion-planner.js post-designer.js motion-studio.js motion-auto-panel.js stock-niche-catalog.js pixabay-panel.js google-photos-panel.js vox-panel.js client-media-panel.js hyperframes-scenes.mjs subtitles.js audio-timeline.js studio-items.js studio-audio.js studio-library.js ks-layer.js layout-organizer.js panel-collapse.js viral-panel.js render-audio-mix.js ai-locks.js video-qc.js narrative-director.js production-queue.js factory-board.js feed-editor.js ad-scripts-data.js ad-scripts.js avatar-autopilot.js clone-talk-panel.js assistant-director.js director-brain.js director-mind.js director-head.js editorial-carousel-style.js editor-plantillas.js)

mkdir -p "$DESTINO/guias"
for f in "${FRONT[@]}"; do
  if [[ -f "$ORIGEN/$f" ]]; then
    if ! cmp -s "$ORIGEN/$f" "$DESTINO/$f"; then
      cp "$ORIGEN/$f" "$DESTINO/$f"; echo "  actualizado  fabrica-de-reels/$f"
    fi
  else
    echo "  ⚠ falta $ORIGEN/$f"
  fi
done
cp GUIAS/*.md "$DESTINO/guias/"
# Plantillas de fondo (WebP) y fuentes (TTF) del editor
mkdir -p "$DESTINO/assets/editor"
cp -ru "$ORIGEN/assets/editor/." "$DESTINO/assets/editor/"
mkdir -p "$DESTINO/assets/motion"
cp -ru "$ORIGEN/assets/motion/." "$DESTINO/assets/motion/"

echo "Comprobando sintaxis..."
node --check karen-agency-vercel/api/index.js
for f in app.js studio-theme.js reel-layouts-extra.js voice-edit.js reel-renderer.js render-presets.js script-clarity.js reel-brain.js ideas-library.js rb-sounds.js rb-sounds-recipes.js sfx-engine.js reel-dynamics.js motion-stickers.js dynamic-fx.js motion-scenes-fx.js elastic-fx.js text-fx.js text-fx2.js text-fx3.js motion-pack3.js micro-fx.js scene-fx.js lottie-widgets.js strategy-panel.js premium-production.js phrase-intent.js director-design.js motion-autopilot.js reel-director.js reel-recipe.js music-library.js motion-planner.js post-designer.js motion-studio.js motion-auto-panel.js stock-niche-catalog.js pixabay-panel.js google-photos-panel.js vox-panel.js client-media-panel.js hyperframes-scenes.mjs subtitles.js audio-timeline.js studio-items.js studio-audio.js studio-library.js ks-layer.js layout-organizer.js panel-collapse.js viral-panel.js render-audio-mix.js ai-locks.js video-qc.js narrative-director.js production-queue.js factory-board.js feed-editor.js ad-scripts-data.js ad-scripts.js avatar-autopilot.js clone-talk-panel.js assistant-director.js director-brain.js director-mind.js editor-plantillas.js; do
  node --check "$DESTINO/$f"
done
node --check agency-routes.mjs
echo "Revisando la APK de Android..."
bash scripts/apk-android.sh
echo "✅ Listo. Se publica solo al hacer push a main (Vercel despliega desde GitHub)."
echo "   Y acordate de subir los cambios a GitHub:  git add -A && git commit && git push"
