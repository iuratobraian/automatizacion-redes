# Karen Studio — App Android (TWA)

Proyecto Trusted Web Activity (TWA) que empaqueta la web en producción (`https://karen-agency-vercel.vercel.app`) en **una sola app Android** (`com.karenstudio.app`).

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

Desde `android-app/`:

```bash
export BUBBLEWRAP_KEYSTORE_PASSWORD="<tu-clave>"
export BUBBLEWRAP_KEY_PASSWORD="<tu-clave>"
npx --yes @bubblewrap/cli@1.28.1 update --skipVersionUpgrade
npx --yes @bubblewrap/cli@1.28.1 build
```

Eso genera:
- `app-release-signed.apk` → copiar a `../karen-agency-vercel/public/downloads/karen-studio.apk`
- `app-release-bundle.aab` → subir a **Google Play Console** cuando la lances en la tienda.
