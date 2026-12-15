# Reporte de Reescritura del Banco de Guiones (Fase 1 — Biblioteca Guardada)

- **Fecha:** 2026-12-15
- **Reglas aplicadas:** `KS_SCRIPT_RULES` (`karen-agency-vercel/api/shared/script-guidelines-ks.mjs`) + validación con `evaluateBibleChecklist10` y `detectUnverifiedClaims` (`ks-guidelines-ai-v3`)
- **Base actualizada:** `/home/biurato/Documentos/tradeshare/trade-share/.agent/agency-db.json` (`factoryLibrary.scripts.customLists`)
- **Copia de seguridad previa:** `/home/biurato/Documentos/tradeshare/trade-share/.agent/agency-db.json.pre-rewrite-2026-12-15T07-57-12-267Z.bak.json`
- **Archivo de revisión comparativa (Antes vs Después):** `.agent/agency-db-upgraded.json.review.md`

---

## Resumen por categoría

| Lista (`id`) | Categoría | Actualizados | Revisión manual |
|---|---|---:|---:|
| `ia-marketing` | 🤖 IA · Marketing y Ventas | 79 | 0 |
| `csv-frases-instagram-para-ks` | `frases_instagram_para_ks` | 59 | 0 |
| `ia-trading` | 🤖 IA · Trading y Gestión de Riesgo | 18 | 0 |
| `ia-gastronomia` | 🤖 IA · Gastronomía y locales de comida | 5 | 0 |
| `ia-ks-all` | 🤖 IA KS+ · Variados | 4 | 0 |
| `ia-ia-trading` | 🤖 IA · ia-trading | 3 | 0 |
| **Total** | | **168** | **0** |

---

## Revisión manual y errores
- **Guiones en revisión manual:** `0`
- **Errores en la corrida final:** `0`
- **Pruebas unitarias (`node --test __tests__/*.test.mjs`):** `69/69` aprobadas.

---

## Pendiente (Fase 2 — Banco offline `fabrica de reels/ideas-library.js`)
- El banco offline contiene **3.672 guiones** (`50` de `ks-disenos`, `22` saludos y `3.600` generados combinatoriamente en runtime entre 18 rubros × 200).
- Se recomienda reemplazar el generador combinatorio por un banco curado 100% escrito con IA (~360–432 guiones únicos: 15–20 por rubro + `ks-disenos` + saludos) para evitar repeticiones mecánicas y mantener liviano el archivo en el navegador, ajustando el umbral `lib.total > 2000` en `__tests__/factory-library-store.test.mjs`.
