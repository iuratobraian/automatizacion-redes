# Playbook diario de PROSPECTOS para IAs (Claude · ChatGPT · Antigravity · Gemini · OpenCode)

Objetivo: encontrar **hasta 15 negocios por día** (por IA) de Argentina 🇦🇷 o Brasil 🇧🇷 que puedan ser clientes de la agencia,
y dejarlos como carpetas en el sector **PROSPECTOS** del admin, con diagnóstico y mensaje listo.
Vos solo **buscás y cargás**. No contactás a nadie.

## Reglas (obligatorias)

- Trabajá desde la carpeta `automatizacion-redes`. Usá **solo** `node tools/prospectos.mjs …` y tu búsqueda web.
- **No** edites, crees ni borres archivos del proyecto. **No** hagas commits.
- **No** mandes DMs, no sigas cuentas, no des likes, no comentes, no inicies sesión en ningún lado.
- **No inventes usuarios**: solo cargá @ que viste en una fuente real (resultado de búsqueda, perfil, hashtag).
- Máximo **2 llamadas a `hashtag`** por día (cuidan la cuenta de Instagram de la agencia).
- Si un comando devuelve un error de **Chrome/Playwriter/sesión**, frená y reportalo: no reintentes en loop.

## Cómo correr los comandos (importante)

- **De a UN comando por vez, siempre.** Esperá a que termine y leé su JSON antes de correr el siguiente.
  **Nunca** lances dos comandos en paralelo ni en segundo plano (`&`), ni varios en la misma línea.
- `plan`, `existe` y `resumen` son instantáneos (no usan Chrome).
- `hashtag`, `perfil` y `agregar` **usan tu Chrome** (Playwriter) y tardan: `hashtag` 1-3 min; `agregar` ~5 s por usuario
  (10 usuarios ≈ 1 min). Dales hasta **10 minutos** de timeout. Es normal que no muestren nada mientras trabajan.
- Si ves **"Tu Chrome está ocupado (…). Espero mi turno…"**: otro bot está usando Chrome. **No hagas nada**:
  el comando sigue solo cuando se libera. No lo canceles ni lances otro.
- Si un comando responde **`OCUPADO: ya hay otro comando usando tu Chrome`**: tenés otro comando tuyo corriendo.
  Esperá a que termine (1-2 minutos) y reintentá ese mismo comando una sola vez.
- Si la sesión de Instagram de la agencia está cerrada y hay clave guardada, la herramienta **inicia sesión sola**
  (puede tardar 1-2 minutos más). Si responde que falta la clave, frená y avisá: el usuario la carga en
  **PROSPECTOS → 🔑 Conectar cuenta**.
- Si un comando da **error de Chrome/Playwriter/sesión**, dice **"Chrome de la agencia en pausa"** o se corta a los
  10 minutos, **no reintentes a ciegas**. Corré una vez:
  ```bash
  node tools/prospectos.mjs chrome
  ```
  (instantáneo, no abre nada) y hacé lo que diga `queHacer`:
  - `estado: "listo"` → Chrome ya está conectado: reintentá **una** vez el comando que falló (la pausa no frena con Chrome conectado).
  - `estado: "playwriter_apagado"` → reintentá **una** vez (la herramienta lo prende sola).
  - `estado: "chrome_sin_conectar"` → **frená** y reportá: el usuario tiene que abrir Chrome con la cuenta de la agencia
    en instagram.com y tocar el ícono de Playwriter hasta que quede **verde**.
  - `estado: "instagram_pide_verificacion"` → **frená** y reportá: Instagram pide verificación o login.
  - "En pausa, faltan N min" **no** significa que haya que esperar esos minutos: significa que Chrome no está conectado.
    Apenas el usuario lo pone en verde, los comandos siguen solos aunque la pausa no haya terminado.
  - Si el usuario te dice que ya lo conectó: corré `chrome` de nuevo antes de reintentar. Si sigue `chromeConectados: 0`,
    decile que falta tocar el ícono de Playwriter en la pestaña de instagram.com (abrir Chrome solo no alcanza).
- Si la **API de Meta** está conectada, `perfil` y `agregar` leen las cuentas profesionales por la API (rápido, sin Chrome;
  en la respuesta `fuenteDatos: "api-meta"`) y solo abren Chrome para las cuentas personales. Si Chrome no está
  disponible, podés agregar `--sin-chrome` para cargar solo lo que la API pueda leer.
- Orden recomendado: buscá **primero en la web** (no usa Chrome), juntá todos los candidatos, y recién al final
  usá Chrome: `existe` → `agregar` en tandas de 8-10.

## Qué es un buen prospecto

- Negocio real (local, emprendimiento, profesional) con **al menos 300 seguidores** → tiene comunidad y busca crecer.
- Cuenta pública, que **no** sea agencia de marketing ni cuenta gigante (+80k).
- Mejor todavía si:
  - **no tiene tienda online ni landing** (sin link, solo WhatsApp o Linktree) → TiendaCloud / landing;
  - **tiene tienda con mensualidad** (Tiendanube/Nuvemshop, Shopify, Empretienda…) → TiendaCloud: web propia con **pago único, sin mensualidad**;
  - Instagram **desordenado** (sin destacadas, sin contacto en la bio, sin publicar hace +10 días, sin reels) → manejo de redes, Tu Avatar Real, branding;
  - **mal posicionado** (engagement bajo, poco alcance) → publicidad y SEO.

**No traigas** (la herramienta los rechaza igual y gastás Chrome): cuentas personales, creadores de contenido /
influencers / blogs / cuentas de "tips" o noticias, cadenas y franquicias, cuentas de otro rubro aunque compartan
una palabra (ej. en deco: globos, cotillón, chocolates, sublimación, inmobiliarias) y cuentas del país que no te toca.
`agregar` rechaza lo que no es del **rubro del día**; si un negocio vale la pena igual, sumá `--rubro=cualquiera`.
Los hashtags traen mucho de esto: preferí la búsqueda web con el producto concreto (ej. "mantas tejidas Rosario").

El puntaje y los servicios los calcula la herramienta sola. Vos traé buenos candidatos.

## Paso a paso

1. **Ver qué te toca hoy**
   ```bash
   node tools/prospectos.mjs plan --ia=<tu-ia>
   ```
   (`<tu-ia>` = `claude`, `chatgpt`, `antigravity`, `gemini` u `opencode`; si te pasaron `--cubre=<otra-ia>`, agregalo también en `plan` y `agregar`). Te da rubro, países, ciudades, hashtags y cuántos te quedan (`remaining`).
   Si `remaining` es 0, terminaste por hoy.

2. **Buscar candidatos** (juntá 25-40 usuarios de Instagram del rubro y las ciudades asignadas):
   - **Búsqueda web (preferida, no gasta la cuenta de Instagram):**
     - `"<rubro> <ciudad>" instagram` · `site:instagram.com <rubro> <ciudad>`
     - Fichas de Google Maps del rubro en la ciudad **sin sitio web** o solo con WhatsApp/Instagram.
     - Directorios: Páginas Amarillas / Guía Oleo (AR), Guiamais / Apontador (BR), Facebook pages del rubro.
     - En Brasil buscá en portugués (ej. `salão de beleza curitiba instagram`, `confeitaria em recife`).
   - **Hashtags (si no tenés búsqueda web o te faltan candidatos):**
     ```bash
     node tools/prospectos.mjs hashtag <hashtag-del-plan> --max=20
     ```

3. **Sacar los repetidos**
   ```bash
   node tools/prospectos.mjs existe usuario1 usuario2 usuario3 …
   ```
   Seguí solo con los `nuevos`.

4. **Cargar** (de a 8-10 por vez; la herramienta lee cada perfil, puntúa y guarda los que califican):
   ```bash
   node tools/prospectos.mjs agregar usuario1 usuario2 … --ia=<tu-ia> --fuente="Google Maps: barberías Córdoba"
   ```
   Mirá `agregados` y `rechazados`. Si muchos se rechazan por pocos seguidores o por ser agencias, cambiá de fuente.
   Pará cuando `quedanHoy` llegue a 0.

5. **Cerrar** con
   ```bash
   node tools/prospectos.mjs resumen --ia=<tu-ia>
   ```
   y respondé en 3-5 líneas: cuántos agregaste, de qué rubro/ciudades, qué fuentes funcionaron mejor y cualquier error.


---

## Anexo: Fuentes directas sin login, hashtags amplios y guía exacta para OpenCode / IAs sin búsqueda web

### 1. Cómo funciona la herramienta (no abras perfiles a mano)

No tenés que navegar ni buscar cómo entrar a cada perfil desde el buscador de Instagram. Los comandos de `tools/prospectos.mjs` hacen todo por vos:

- `node tools/prospectos.mjs hashtag <tag> --max=20` → abre el hashtag en Chrome, extrae automáticamente los `@usuario` de las publicaciones y devuelve `{ nuevos, yaConocidos }`.
- `node tools/prospectos.mjs existe usuario1 usuario2 …` → descarta los que ya están cargados en la base.
- `node tools/prospectos.mjs perfil usuario1 usuario2 --fuente="..."` → entra automáticamente a cada perfil (primero por API de Meta si está conectada, si no en Chrome) y muestra diagnóstico/puntaje sin guardar.
- `node tools/prospectos.mjs agregar usuario1 usuario2 … --ia=<tu-ia> --fuente="..."` → entra a cada perfil, puntúa y guarda en **PROSPECTOS** los que califican (`score >= 45`).

### 2. Qué hacer si tu búsqueda web devuelve HTTP 402 (sin cuota)

Seguí este orden exacto:

1. Corré `node tools/prospectos.mjs plan --ia=<tu-ia>` para ver rubro, ciudades y `remaining`.
2. Consultá las URLs públicas de directorios (sin login) de la sección 3 para obtener nombres reales de negocios y sus `@` de Instagram cuando figuren en la ficha o en la web del local.
3. Usá tus **2 llamadas diarias de `hashtag`** con hashtags amplios de buen volumen (1 para AR y 1 para BR; nunca gastes las dos en hashtags ultra-específicos si el primero devolvió 0).
4. Pasá los `nuevos` por `node tools/prospectos.mjs existe ...` y cargalos en tandas de 8–10 con:
   ```bash
   node tools/prospectos.mjs agregar usuario1 usuario2 ... --ia=<tu-ia> --fuente="Instagram #<tag>"
   ```
5. Si ya agotaste las 2 llamadas de `hashtag` del día y no tenés más `@` reales verificados, frená y cerrá con `node tools/prospectos.mjs resumen --ia=<tu-ia>`. **Nunca inventes `@`**.

### 3. URLs públicas verificadas (sin login) para directorios

- **Argentina — Rosario (Deco / Hogar / Hecho a mano):**
  - Páginas Amarillas AR (decoración): `https://www.paginasamarillas.com.ar/buscar/q/decoracion/rosario/`
  - Páginas Amarillas AR (artículos de decoración): `https://www.paginasamarillas.com.ar/buscar/q/articulos-de-decoracion/rosario/`
  - Páginas Amarillas AR (velas): `https://www.paginasamarillas.com.ar/buscar/q/velas/rosario/`
  - Patrón reutilizable AR: `https://www.paginasamarillas.com.ar/buscar/q/<rubro>/<ciudad>/`
  - **Nota sobre Guía Oleo:** `https://www.guiaoleo.com.ar/restaurantes/rosario` es solo para **gastronomía** (cafeterías/restaurantes), no sirve para deco.

- **Brasil — Belo Horizonte (Decoração / Artesanato):**
  - GuiaMais (artesanato): `https://www.guiamais.com.br/belo-horizonte-mg/artesanato`
  - Apontador (decoração): `https://www.apontador.com.br/local/mg/belo_horizonte/decoracao`
  - Apontador (artesanato): `https://www.apontador.com.br/local/mg/belo_horizonte/artesanato`
  - Patrones reutilizables BR:
    - `https://www.guiamais.com.br/<ciudad>-<uf>/<rubro>`
    - `https://www.apontador.com.br/local/<uf>/<ciudad_con_guion_bajo>/<rubro>`
  - Directorios locales extra BH: `https://feirahippie.com` (expositores de artesanato/deco en BH) y `https://portalbelohorizonte.com.br`.

### 4. Hashtags más amplios de respaldo (cuando los del plan devuelven 0 cuentas)

- **Deco AR (Rosario):** `decoracionrosario`, `decorosario`, `decoargentina`, `decoracionhogar`, `velasdesoja`, `hechoamano`
- **Deco BR (Belo Horizonte):** `decoracaobh`, `artesanatobelohorizonte`, `artesanatobh`, `decoracaodecasa`, `artesanatobrasil`, `feitoamao`
- **Regla general para cualquier día/rubro:** si `<base><ciudad>` devuelve 0 cuentas, probá primero la forma corta de la ciudad (ej. `bh`, `sp`, `rj`, `cba`, `mdz`, `rosario`) o el hashtag nacional del rubro (`NICHE_ROTATION`), siempre respetando el tope de 2 llamadas a `hashtag` por día.
