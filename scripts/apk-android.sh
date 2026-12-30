#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
# scripts/apk-android.sh — mantiene al día la APK de Android (TWA) que se
# descarga desde el panel.
#
# La app es una Trusted Web Activity: abre la web en vivo (autredes), así que
# los cambios de la web le llegan solos. La APK solo hay que regenerarla cuando
# cambia lo nativo: host, íconos, código Java, build.gradle o twa-manifest.json.
#
# Qué hace:
#   1. Calcula una huella de esos archivos (sin contar los campos de versión).
#   2. Si es igual a la de karen-agency-vercel/public/downloads/version.json y la
#      APK existe → no hace nada.
#   3. Si cambió → sube appVersionCode (+1) y appVersionName (último número +1)
#      en twa-manifest.json, compila con gradle, firma con android.keystore,
#      verifica la firma contra assetlinks.json y publica:
#        karen-agency-vercel/public/downloads/karen-studio.apk
#        karen-agency-vercel/public/downloads/version.json  ← lo lee pwa.js
#        android-app/app-release-signed.apk y app-release-bundle.aab (Play Store)
#
# Uso:  bash scripts/apk-android.sh            (lo llama preparar-deploy-vercel.sh)
#       bash scripts/apk-android.sh --forzar   (recompila aunque no haya cambios)
#       bash scripts/apk-android.sh --revisar  (solo dice si hace falta; sale 3 si sí)
# Si falta el keystore, el JDK o el SDK avisa y sale 0 sin tocar nada.
# ─────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$0")/.."
RAIZ="$PWD"
APP="$RAIZ/android-app"
PUB="$RAIZ/karen-agency-vercel/public"
DESCARGAS="$PUB/downloads"
VERSION_JSON="$DESCARGAS/version.json"
MODO="${1:-}"

huella() {
  # twa-manifest sin campos de versión + fuentes nativas (sin build/).
  {
    node -e 'const m=require(process.argv[1]);for(const k of ["appVersionCode","appVersionName","appVersion"])delete m[k];process.stdout.write(JSON.stringify(m))' "$APP/twa-manifest.json"
    (cd "$APP" && find app/src build.gradle app/build.gradle settings.gradle gradle.properties -type f \
        ! -path 'app/src/main/res/xml/shortcuts.xml' -print0 | sort -z | xargs -0 sha256sum)
  } | sha256sum | cut -d' ' -f1
}

HUELLA="$(huella)"
HUELLA_PUBLICADA="$(node -e 'try{process.stdout.write(require(process.argv[1]).inputsHash||"")}catch{}' "$VERSION_JSON")"

if [[ "$MODO" != "--forzar" && "$HUELLA" == "$HUELLA_PUBLICADA" && -f "$DESCARGAS/karen-studio.apk" ]]; then
  echo "  APK Android al día ($(node -p 'require(process.argv[1]).versionName' "$VERSION_JSON"))."
  exit 0
fi
if [[ "$MODO" == "--revisar" ]]; then
  echo "  ⚠ La APK Android está desactualizada: correr bash scripts/apk-android.sh"
  exit 3
fi

# ── Requisitos (no instala nada: si falta algo, avisa) ──
BW_CFG="$HOME/.bubblewrap/config.json"
JDK="${APK_JDK:-$(node -e 'try{process.stdout.write(require(process.argv[1]).jdkPath||"")}catch{}' "$BW_CFG")}"
SDK="${ANDROID_HOME:-$(node -e 'try{process.stdout.write(require(process.argv[1]).androidSdkPath||"")}catch{}' "$BW_CFG")}"
falta=()
[[ -f "$APP/android.keystore" ]] || falta+=("android-app/android.keystore")
[[ -f "$APP/keystore.properties" ]] || falta+=("android-app/keystore.properties")
[[ -n "$JDK" && -x "$JDK/bin/java" ]] || falta+=("JDK 17 (~/.bubblewrap/config.json → jdkPath)")
[[ -n "$SDK" && -d "$SDK/build-tools" ]] || falta+=("Android SDK (~/.bubblewrap/config.json → androidSdkPath)")
if (( ${#falta[@]} )); then
  echo "  ⚠ La APK Android cambió pero no se puede compilar en esta PC. Falta: ${falta[*]}"
  echo "    (se sigue con el deploy; la APK publicada queda en la versión anterior)"
  exit 0
fi
BT="$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)"
prop() { grep -E "^$1=" "$APP/keystore.properties" | head -1 | cut -d= -f2-; }
export KS_PASS="$(prop storePassword)" KEY_PASS="$(prop keyPassword)"
ALIAS="$(prop keyAlias)"

# ── Coherencia: el host de la app tiene que ser el de assetlinks/strings ──
HOST="$(node -p 'require(process.argv[1]).host' "$APP/twa-manifest.json")"
if ! grep -q "https://$HOST\\\\\"" "$APP/app/src/main/res/values/strings.xml"; then
  echo "  ✖ assetStatements de android-app/app/src/main/res/values/strings.xml no apunta a https://$HOST"; exit 1
fi

# ── Subir versión (si algo falla después, se vuelve a la anterior) ──
MANIFEST_PREVIO="$(cat "$APP/twa-manifest.json")"
PUBLICADO=0
restaurar() { [[ $PUBLICADO == 1 ]] || printf '%s\n' "$MANIFEST_PREVIO" > "$APP/twa-manifest.json"; }
trap restaurar EXIT
read -r CODE NAME < <(node -e '
  const fs=require("fs"),p=process.argv[1],v=process.argv[2];
  const m=JSON.parse(fs.readFileSync(p,"utf8"));
  let pub=0; try{pub=require(v).versionCode||0}catch{}
  const code=Math.max(m.appVersionCode||1,pub)+1;
  const parts=String(m.appVersionName||"1.0.0").split(".").map(n=>parseInt(n,10)||0);
  while(parts.length<3)parts.push(0); parts[parts.length-1]++;
  m.appVersionCode=code; m.appVersionName=parts.join("."); m.appVersion=String(code);
  fs.writeFileSync(p,JSON.stringify(m,null,2)+"\n");
  console.log(code, m.appVersionName);' "$APP/twa-manifest.json" "$VERSION_JSON")
echo "  Compilando APK Android $NAME (versionCode $CODE) para https://$HOST ..."

# ── Compilar (gradle directo: no usar "bubblewrap update", pisaría LauncherActivity) ──
(cd "$APP" && JAVA_HOME="$JDK" ANDROID_HOME="$SDK" ./gradlew -q --console=plain assembleRelease bundleRelease)

OUT="$APP/app/build/outputs"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"; restaurar' EXIT
"$BT/zipalign" -f -p 4 "$OUT/apk/release/app-release-unsigned.apk" "$TMP/alineada.apk"
"$BT/apksigner" sign --ks "$APP/android.keystore" --ks-key-alias "$ALIAS" \
  --ks-pass env:KS_PASS --key-pass env:KEY_PASS --out "$TMP/firmada.apk" "$TMP/alineada.apk"
cp "$OUT/bundle/release/app-release.aab" "$TMP/bundle.aab"
"$JDK/bin/jarsigner" -keystore "$APP/android.keystore" -storepass:env KS_PASS -keypass:env KEY_PASS \
  -sigalg SHA256withRSA -digestalg SHA-256 "$TMP/bundle.aab" "$ALIAS" >/dev/null

# ── La firma tiene que coincidir con assetlinks.json (si no, la app muestra la barra de Chrome) ──
FIRMA="$("$BT/apksigner" verify --print-certs "$TMP/firmada.apk" | grep -m1 'SHA-256 digest' | awk '{print toupper($NF)}' | sed 's/../&:/g;s/:$//')"
if ! grep -q "$FIRMA" "$PUB/.well-known/assetlinks.json"; then
  echo "  ✖ La firma de la APK ($FIRMA) no está en .well-known/assetlinks.json"; exit 1
fi

mkdir -p "$DESCARGAS"
PUBLICADO=1
cp "$TMP/firmada.apk" "$DESCARGAS/karen-studio.apk"
cp "$TMP/firmada.apk" "$APP/app-release-signed.apk"
cp "$TMP/bundle.aab" "$APP/app-release-bundle.aab"
node -e '
  const fs=require("fs"),crypto=require("crypto");
  const [out,apk,code,name,host,huella]=process.argv.slice(1);
  const buf=fs.readFileSync(apk);
  fs.writeFileSync(out,JSON.stringify({
    versionCode:Number(code), versionName:name, host,
    url:"/downloads/karen-studio.apk?v="+code,
    size:buf.length, sha256:crypto.createHash("sha256").update(buf).digest("hex"),
    builtAt:new Date().toISOString(), inputsHash:huella
  },null,2)+"\n");' "$VERSION_JSON" "$DESCARGAS/karen-studio.apk" "$CODE" "$NAME" "$HOST" "$HUELLA"
echo "  ✅ APK $NAME publicada en karen-agency-vercel/public/downloads/ (+ version.json). Commitear también android-app/twa-manifest.json."
