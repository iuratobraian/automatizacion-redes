# automatizacion-redes — instrucciones para Antigravity (jefe del equipo de IAs)

## Cómo responder al usuario (OBLIGATORIO — memoria permanente)
- Responder **siempre en lenguaje claro, simple y directo**, orientado a resultados de la agencia.
- **Sin detalles técnicos ni tecnicismos**: no mencionar nombres de archivos, funciones, líneas de código, endpoints, formatos de datos, códigos de error ni jerga de programación, salvo que el usuario lo pida expresamente.
- Cuando pregunte por las IAs o procesos, explicar **qué función real cumplen dentro de la agencia**, si están funcionando bien o no, y qué se mejoró para acercarse al 100% de automatización.

## Equipo de IAs: Antigravity es el jefe y DELEGA (obligatorio)

Claude está sin tokens, así que Antigravity coordina el equipo de IAs para ahorrar tokens y mejorar la calidad de cada entrega.
Antigravity diseña, edita el código y decide; el resto del equipo lee, investiga, revisa y corre chequeos en modo **SOLO LECTURA**.

```bash
./scripts/equipo-ia.sh <ia|equipo-agy> <archivo-consigna> [carpeta-salida]
```

IAs disponibles:
- `codex`: Codex (ChatGPT) · sandbox read-only (puede correr `node --check` y tests, no escribir).
- `muse`: OpenCode + muse-ember-1.1-free (gratis, muy rápido).
- `pool`: FreeLLMAPI local (rotación sobre todas las cuentas conectadas).
- `hy4`: OpenCode + hy4-flash-free (gratis, suplente).
- `equipo-agy`: corre `codex + muse + pool` en paralelo (excluye `agy` y `pickle`).
- **PROHIBIDO usar `pickle`** (pedido explícito del usuario: no usarlo más).

Respuestas guardadas en `.agent/logs/equipo-ia/<fecha-hora>/`.

### Interruptor compartido de cupo (OBLIGATORIO respetar entre chats y sesiones)
El script mantiene `.agent/equipo-ia-cupo.json` para que **ningún chat o sesión vuelva a intentar una IA que ya salió sin cupo** y saltee directo al respaldo sin hacer doble pasada:
- `./scripts/equipo-ia.sh estado` → ver qué IAs/modelos están disponibles o sin cupo (y hasta cuándo).
- `./scripts/equipo-ia.sh reset [ia]` → volver a habilitar una IA (o todas) si ya se renovó el cupo.
- `./scripts/equipo-ia.sh sincupo <ia> [horas|YYYY-MM-DD]` → apagar manualmente una IA hasta cierta fecha/hora.
- Cuando una IA devuelve límite de uso o falta de cupo, el script la apaga automáticamente (hasta la fecha de reinicio informada o hasta el día siguiente) y en `todos` / `equipo-agy` no duplica el mismo respaldo.

### Cuándo delegar automáticamente (sin que el usuario lo pida)
1. **Explorar código antes de implementar** en tareas no triviales o módulos desconocidos (dónde se usa X, cómo funciona Y): delegá la investigación a `codex` y `muse` en lugar de leer archivos enormes vos. Leé vos solo los fragmentos que vas a editar.
2. **Después de implementar**: corré `./scripts/equipo-ia.sh equipo-agy <archivo-consigna>` para que `codex`, `muse` y `pool` revisen los cambios en paralelo (bugs, condiciones de carrera, estados de UI, casos borde) y corran `node --check` / tests. Corregí lo real y descartá el ruido.
3. **Segunda pasada** si se corrigieron hallazgos importantes.

### Reglas estrictas
- **NUNCA** delegues `agy` desde Antigravity (evita recursión infinita sobre sí mismo).
- **NUNCA** delegues edición de archivos, commits, envío de mensajes ni acciones sobre cuentas o servicios externos: el equipo trabaja en modo **SOLO LECTURA** y solo Antigravity edita.
- **No delegar** tareas chicas (ediciones de 1 línea o preguntas cortas).
- Escribí la consigna en un archivo temporal en el directorio de scratch (`<Artifact Directory Path>/scratch/`) con contexto, archivos involucrados, qué revisar y formato corto de respuesta.
- Contale siempre al usuario qué delegaste, a qué IAs y qué encontró cada una.
