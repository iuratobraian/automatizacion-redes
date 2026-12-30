# Karen Studio — App Android (TWA)

Proyecto Trusted Web Activity (TWA) que empaqueta la web en producción (`https://autredes.vercel.app`; el host sale de `twa-manifest.json`) en **una sola app Android** (`com.karenstudio.app`).

- **Inicio por defecto:** `/client` (`Mi espacio`)
- **Alcance (`scope`):** `/` (tanto `/client`, `/admin` como el portal público se abren dentro de la app sin barra de Chrome una vez publicado `/.well-known/assetlinks.json`).
- **Atajos al mantener presionado el ícono:** *Mi espacio* (`/client`) y *Dirección* (`/admin`).

## Archivos importantes

- `twa-manifest.json` — Configuración del paquete, íconos, colores y shortcuts.
- `android.keystore` — **SECRETO (gitignored).** Clave de firma de la app. **Hacé una copia de seguridad fuera de la PC**; Google Play y las futuras actualizaciones del APK requieren exactamente la misma clave.
- `keystore.properties` — **SECRETO (gitignored).** Contraseña y alias del keystore.
- `../karen-agency-vercel/public/.well-known/assetlinks.json` — Vincula el dominio con la firma del APK para ocultar la barra del navegador.
- `../karen-agency-vercel/public/downloads/karen-studio.apk` — APK listo para descarga directa desde el botón de la web.

## Cómo recompilar (APK + AAB para Play Store)

Lo hace solo `preparar-deploy-vercel.sh`, que llama a `scripts/apk-android.sh`:

- Calcula una huella de lo nativo (`twa-manifest.json` sin la versión, `app/src`, los `build.gradle`).
- Si cambió respecto de `karen-agency-vercel/public/downloads/version.json`, sube `appVersionCode`/`appVersionName`
  en `twa-manifest.json`, compila con gradle (JDK y SDK de `~/.bubblewrap/config.json`), firma con `android.keystore`
  + `keystore.properties`, verifica la firma contra `assetlinks.json` y publica `downloads/karen-studio.apk`,
  `downloads/version.json`, `app-release-signed.apk` y `app-release-bundle.aab`.
- Si no cambió, no hace nada. Si falta el keystore, el JDK o el SDK, avisa y sigue.

A mano: `bash scripts/apk-android.sh` (o `--forzar` para recompilar igual, `--revisar` para solo comprobar).

**No usar `bubblewrap update`**: regenera `app/build.gradle` y `LauncherActivity.java` y borra lo propio
(host y versión leídos de `twa-manifest.json`, parámetro de versión en la URL).

## Aviso de versión nueva

`LauncherActivity` abre la web con `?ksApk=<versionCode>&ksApkName=<versionName>`. `agency-assets/pwa.js` lo guarda
(`window.ksAndroidApp`), lo compara con `/downloads/version.json` y, si la instalada es menor, muestra
"Hay una versión nueva, actualizá" con el link de descarga.
