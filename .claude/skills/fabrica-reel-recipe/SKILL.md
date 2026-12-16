---
name: fabrica-reel-recipe
description: Crear reels de la Fábrica de Reels con una receta JSON y la línea de comandos (catalogo, validar, vista, exportar), sin abrir el editor ni usar Playwriter. Usar para generar reels, lotes de contenido, vistas previas o exportaciones automáticas.
---

# Recetas de reel (Fábrica de Reels)

La guía completa (formato, campos, reglas y ejemplos) está en
`../.agent/skills/fabrica-reel-recipe/SKILL.md` (raíz del repo `trade-share`). Leela antes de escribir una receta.

Resumen, desde `automatizacion-redes/`:

1. `node tools/fabrica-receta.mjs catalogo --salida /tmp/catalogo-fabrica.json` → valores válidos.
2. Escribí `receta.json` (mínimo: `{"reels":[{"guion":{"gancho":"…"}}]}`).
3. `node tools/fabrica-receta.mjs validar receta.json` → corregí errores y avisos.
4. `node tools/fabrica-receta.mjs vista receta.json --salida salida/` → abrí los JPG y revisalos.
5. Solo si el usuario lo pide: `node tools/fabrica-receta.mjs exportar receta.json --salida salida/`.

Ejemplos: `../.agent/skills/fabrica-reel-recipe/examples/`. La última línea de cada comando es `RESULTADO:{json}`.
No inventes cifras (escena `contador`) y usá `palabraClave`/`comenta` solo si el CTA pide comentar esa palabra.
