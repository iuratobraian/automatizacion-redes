# automatizacion-redes — instrucciones para Claude Code

## Equipo de IAs: Claude es el jefe y DELEGA (obligatorio, en CADA chat y CADA pedido)

El usuario quiere que todo trabajo use el equipo de IAs, sin que lo pida, para gastar menos tokens de Claude y que
el resultado salga mejor. Claude diseña, reparte, revisa y decide; el equipo lee, edita lo mecánico y revisa.

```bash
./scripts/equipo-ia.sh <ia|todos> <archivo-consigna> [carpeta-salida]
```
- `muse` — lee/revisa (gratis, el mejor encontrando bugs). Si se queda sin cupo, el script pasa solo a hy4 → big-pickle.
- `muse-edita` — **edita** solo los archivos que nombra la consigna (mismo relevo de modelos). Deja `muse-edita.diff`
  y la lista de archivos que cambió.
- `codex` (GPT) — leer código LARGO y responder corto (dónde está X, qué hace Y, líneas exactas), `node --check`, tests.
- `todos` = codex + muse en paralelo. `agy`, `pickle`, `hy4` solo si hace falta una opinión más.
Respuestas en `.agent/logs/equipo-ia/<carpeta>/<ia>.txt` (sin el rastro de herramientas, que va a `.log`).

Flujo por pedido (sin que el usuario lo pida):
1. **Explorar**: pregunta a `codex` (código largo) y/o `muse`. Claude no lee archivos grandes enteros: lee solo lo que
   va a decidir o revisar.
2. **Implementar**: lo mecánico y bien delimitado (cambiar llamadas, textos, agregar una ruta parecida a otra, tests)
   va a `muse-edita` con una consigna precisa (archivos, qué cambiar, criterio de listo). Claude hace lo delicado
   (diseño, lógica de plata/sync/seguridad) y después **revisa el diff** de Muse antes de seguir.
3. **Revisar**: `todos` (codex + muse). Corregir lo real, descartar el ruido. Segunda pasada si hubo cambios grandes.
4. **Chequeos**: `node --check` y tests los corre `codex` o `muse`.
5. **Tareas largas o pedidos distintos**: proponer una sesión nueva por pedido en vez de alargar el chat.

Límites del equipo (también en modo edición): sin commits ni push, sin cambiar de rama, sin instalar, sin tocar `.env`,
cuentas, mensajes ni servicios externos. Solo Claude hace commits y decide qué queda.

Cómo:
- Consigna en el scratchpad (contexto, archivos, qué hacer, formato de respuesta corto) y el script con
  `run_in_background: true`; seguir con otra cosa mientras tanto.
- Leer solo el final de cada respuesta (`tail`), no el `.log`.
- Contarle al usuario qué se delegó, a quién y qué salió.

Particularidades:
- `agy` sin ventana aborta TODO si intenta ejecutar un comando. Si pide login, el usuario corre `agy` una vez.
- `codex` es rápido pero se le escapan bugs de fechas y marcó falsos problemas de seguridad: no confiar solo en él.
- El cupo gratis de OpenCode se agota: el script hace relevo de modelos; si todos fallan, avisarlo y seguir con codex.
- Un plugin de privacidad bloquea los comandos Bash de Claude que nombran `agency-routes.mjs` o `karen-agency-vercel/api/index.js`
  (tienen el email del dueño). No esquivarlo: usar la herramienta Read, o pedirle la búsqueda a `codex` por consigna.
