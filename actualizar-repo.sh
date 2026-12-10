#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# actualizar-repo.sh — Publica todo en un solo paso:
#   1. Copia la Fábrica de Reels y las guías a la carpeta que publica Vercel.
#   2. Revisa que el código no tenga errores de sintaxis (si falla, no sigue).
#   3. Guarda los cambios en Git y los sube a GitHub.
#   4. Publica en Vercel (producción).
#
#       bash actualizar-repo.sh --solo-git "mensaje"   → commit y push, sin publicar en Vercel
#       Doble clic en "Subir-Cambios.desktop"          → abre una consola y hace el --solo-git
# ─────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

VERCEL=1
if [[ "${1:-}" == "--solo-git" ]]; then VERCEL=0; shift; fi
TOTAL=$(( 3 + VERCEL ))
MENSAJE="${1:-}"

echo "1/$TOTAL · Preparando archivos para Vercel..."
bash preparar-deploy-vercel.sh

echo "2/$TOTAL · Revisando el código..."
for f in agency-bridge-server.mjs agency-routes.mjs agency-manager.mjs bot-activity-log.mjs \
         reel-scripts.mjs reel-style-presets.mjs ig-publisher.mjs load-env.mjs \
         content-queue.mjs fabrica-auto-render.mjs tiktok-publisher.mjs agency-prospect-hunter.mjs \
         karen-agency-vercel/api/index.js karen-agency-vercel/api/shared/agency-insights.mjs; do
  if [[ -f "$f" ]]; then node --check "$f"; fi
done
node --test __tests__/*.test.mjs >/dev/null || { echo "   ❌ Fallaron las pruebas: node --test __tests__/*.test.mjs"; exit 1; }
echo "   ✅ Sin errores de sintaxis y pruebas OK"

echo "3/$TOTAL · Subiendo a GitHub..."
git add -A

# El repositorio es público: no dejar pasar archivos de claves ni claves escritas en el código.
PELIGROSOS=$(git diff --cached --name-only --diff-filter=ACMR | grep -E '(^|/)(\.env($|\.)|instagram_auth_|ig-config\.json|agency-db\.json|.*cookies?\.json|.*\.(pem|key)$)' | grep -v '\.example$' || true)
CLAVES=$(git diff --cached -M -U0 | grep -E '^\+' | grep -cE 'AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9_-]{32,}|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,}|[0-9]{8,10}:AA[A-Za-z0-9_-]{33}|BEGIN [A-Z ]*PRIVATE KEY' || true)
if [[ -n "$PELIGROSOS" || "$CLAVES" != "0" ]]; then
  echo "   ❌ No se sube nada: hay archivos o claves que no deben publicarse."
  if [[ -n "$PELIGROSOS" ]]; then echo "$PELIGROSOS"; fi
  if [[ "$CLAVES" != "0" ]]; then echo "   $CLAVES línea(s) con forma de clave en los cambios."; fi
  git reset -q
  exit 1
fi

if git diff --cached --quiet; then
  echo "   (no había cambios nuevos para guardar)"
else
  if [[ -z "$MENSAJE" ]]; then
    CARPETAS=$(git diff --cached --name-only | cut -d/ -f1 | sort -u | head -4 | paste -sd ',' | sed 's/,/, /g')
    MENSAJE="Actualización Karen Studio $(date '+%Y-%m-%d %H:%M'): $CARPETAS"
  fi
  git commit -q -m "$MENSAJE"
  git log -1 --format='   Commit %h · %s'
fi
# Si GitHub tiene algo que esta computadora no, se trae antes de subir.
if ! git pull --rebase -q; then
  git rebase --abort 2>/dev/null || true
  echo "   ❌ Hay un conflicto con lo que está en GitHub. El commit quedó guardado acá; pedí ayuda para unirlos."
  exit 1
fi
git push -q
echo "   ✅ GitHub actualizado"

if (( VERCEL )); then
  echo "4/$TOTAL · Publicando en Vercel..."
  if command -v vercel >/dev/null 2>&1; then
    (cd karen-agency-vercel && vercel --prod --yes)
  else
    (cd karen-agency-vercel && npx --yes vercel --prod --yes)
  fi
  echo "✅ Listo: GitHub y Vercel actualizados."
else
  echo "✅ Listo. Vercel no se publicó (para eso: bash actualizar-repo.sh)."
fi
echo "   Recordá reiniciar 'Karen Studio — Puente Local & Bots' para que el puente use los cambios."
