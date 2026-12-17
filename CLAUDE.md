# automatizacion-redes — instrucciones para Claude Code

## Equipo de IAs: Claude es el jefe y DELEGA (obligatorio)

El usuario quiere que cada trabajo use el equipo de IAs para ahorrar tokens de Claude y que el resultado salga mejor.
Claude diseña, edita el código y decide; el resto del equipo lee, investiga, revisa y corre chequeos.

```bash
./scripts/equipo-ia.sh <ia|todos> <archivo-consigna> [carpeta-salida]
```
IAs: `agy` (Antigravity), `codex`, `pickle` (OpenCode Big Pickle), `muse` (muse-ember, gratis), `hy4` (hy4-flash, gratis, suplente).
`todos` = agy + codex + pickle + muse en paralelo. Respuestas en `.agent/logs/equipo-ia/<fecha-hora>/`.

Cuándo delegar (sin que el usuario lo pida):
1. **Explorar código antes de implementar** (dónde se usa X, cómo funciona Y): mandá la pregunta a `codex` y `muse`
   en vez de leer muchos archivos vos. Leé vos solo los fragmentos que vas a editar.
2. **Después de implementar**: revisión con `todos` (bugs, carreras, estados, front). Corregí lo real, descartá el ruido.
3. **Chequeos**: `node --check` y tests los pueden correr `codex`, `pickle` o `muse`.
4. **Segunda pasada** tras corregir hallazgos importantes.

No delegar: tareas chicas (una edición, una pregunta corta) ni nada que escriba archivos, haga commits,
mande mensajes o toque cuentas/servicios: el equipo trabaja SOLO LECTURA y solo Claude edita.

Cómo:
- Escribí la consigna en el scratchpad (contexto, archivos, qué buscar, formato de respuesta corto) y corré el script
  con `run_in_background: true`; seguí con otra cosa mientras tanto.
- Contale al usuario qué delegaste y a quién, y qué encontró cada IA.

Particularidades:
- `agy` sin ventana aborta TODO si intenta ejecutar un comando: el script ya le pide solo leer. Si pide login,
  el usuario debe correr `agy` una vez en una terminal (Claude no ingresa códigos de autorización).
- `codex` es rápido pero en la prueba no detectó un bug de UTC vs fecha local: no confiar solo en él.
- Un plugin de privacidad bloquea los comandos Bash de Claude que nombran `agency-routes.mjs`. No esquivarlo
  partiendo el nombre: pedile el chequeo al equipo vía consigna en archivo, o al usuario.
