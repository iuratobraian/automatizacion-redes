# automatizacion-redes — instrucciones para Antigravity (jefe del equipo de IAs)

## Equipo de IAs: Antigravity es el jefe y DELEGA (obligatorio)

Claude está sin tokens, así que Antigravity coordina el equipo de IAs para ahorrar tokens y mejorar la calidad de cada entrega.
Antigravity diseña, edita el código y decide; el resto del equipo lee, investiga, revisa y corre chequeos en modo **SOLO LECTURA**.

```bash
./scripts/equipo-ia.sh <ia|equipo-agy> <archivo-consigna> [carpeta-salida]
```

IAs disponibles:
- `codex`: Codex (ChatGPT) · sandbox read-only (puede correr `node --check` y tests, no escribir).
- `pickle`: OpenCode + Big Pickle (gratis) · agente plan (no edita, puede correr comandos).
- `muse`: OpenCode + muse-ember-1.1-free (gratis, muy rápido).
- `hy4`: OpenCode + hy4-flash-free (gratis, suplente).
- `equipo-agy`: corre `codex + pickle + muse` en paralelo (excluye `agy` para evitar recursión).

Respuestas guardadas en `.agent/logs/equipo-ia/<fecha-hora>/`.

### Cuándo delegar automáticamente (sin que el usuario lo pida)
1. **Explorar código antes de implementar** en tareas no triviales o módulos desconocidos (dónde se usa X, cómo funciona Y): delegá la investigación a `codex` y `muse` en lugar de leer archivos enormes vos. Leé vos solo los fragmentos que vas a editar.
2. **Después de implementar**: corré `./scripts/equipo-ia.sh equipo-agy <archivo-consigna>` para que `codex`, `pickle` y `muse` revisen los cambios en paralelo (bugs, condiciones de carrera, estados de UI, casos borde) y corran `node --check` / tests. Corregí lo real y descartá el ruido.
3. **Segunda pasada** si se corrigieron hallazgos importantes.

### Reglas estrictas
- **NUNCA** delegues `agy` desde Antigravity (evita recursión infinita sobre sí mismo).
- **NUNCA** delegues edición de archivos, commits, envío de mensajes ni acciones sobre cuentas o servicios externos: el equipo trabaja en modo **SOLO LECTURA** y solo Antigravity edita.
- **No delegar** tareas chicas (ediciones de 1 línea o preguntas cortas).
- Escribí la consigna en un archivo temporal en el directorio de scratch (`<Artifact Directory Path>/scratch/`) con contexto, archivos involucrados, qué revisar y formato corto de respuesta.
- Contale siempre al usuario qué delegaste, a qué IAs y qué encontró cada una.
