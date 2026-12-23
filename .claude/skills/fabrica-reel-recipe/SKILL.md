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

## Avatar (regla de la AI Video Factory)

Cada video de avatar de ~10 s trae 3 frases distintas de ~3 s separadas por pausas. Se cortan en las pausas y se
intercalan: avatar → apoyo (video de Pexels/Pixabay o imagen) → avatar → apoyo…, hasta desarrollar la idea; el apoyo
va silenciado. Con avatar nada va en la parte superior (la cara): los textos van desde la mitad para abajo.

En el editor: botón «🧑 Auto-avatar» de la línea de tiempo. En el Director: estilo «🧑 Avatar + apoyo» (o automático
si el reel trae un video `avatar-*.mp4`). Cada clip de video se puede silenciar con 🔊/🔇.

**Clon digital.** Cada video de Gemini se corta al llegar en 3 clips de una frase (`avatar-split.mjs`); cada clip
guarda `avatarPhrase`, `avatarPhraseIndex` y `avatarSourceId`. Los videos viejos se cortan con
`node scripts/cortar-avatares.mjs --cuenta=<usuario>`. El Director arma cada reel con 3 frases **de videos
distintos** (`pickAvatarPhraseClips`): las menos usadas primero, sin repetir frase y la de apertura al inicio, así
cada reel sale con otra combinación. En automático, si el reel no trae video propio y el cliente tiene 3+ frases,
uno de cada dos reels sale con el clon. El avatar se ve entero y quieto (sin movimiento, transición ni filtro) y su
voz suena a volumen pleno. Los videos de avatar nunca generan reels automáticos solos; los ganchos ya usados
(`avatarConfig.usedHooks`) no se vuelven a pedir a Gemini.
