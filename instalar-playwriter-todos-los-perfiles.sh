#!/usr/bin/env bash
# Instala Playwriter (y lo deja fijado en la barra) en TODOS los perfiles de Google Chrome, también los nuevos.
# Uso: sudo bash instalar-playwriter-todos-los-perfiles.sh      (para quitarlo: sudo rm /etc/opt/chrome/policies/managed/playwriter.json)
set -e
if [ "$(id -u)" -ne 0 ]; then echo "Corré este script con sudo."; exit 1; fi
DIR=/etc/opt/chrome/policies/managed
mkdir -p "$DIR"
cat > "$DIR/playwriter.json" <<'JSON'
{
  "ExtensionSettings": {
    "jfeammnjpkecdekppnclgkkffahnhfhe": {
      "installation_mode": "force_installed",
      "update_url": "https://clients2.google.com/service/update2/crx",
      "toolbar_pin": "force_pinned"
    }
  }
}
JSON
chmod 644 "$DIR/playwriter.json"
echo "✅ Listo. Cerrá Chrome por completo y abrilo de nuevo. Verificá en chrome://policy"
