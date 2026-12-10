# Manual de Automatización Segura de Redes — TradeShare (Anti-Ban)

Este documento detalla la nueva arquitectura de publicación y automatización tras la reestructuración completa de seguridad.

---

## 🛡️ Políticas de Seguridad y Prevención de Baneos

Para garantizar que **NUNCA** vuelva a ocurrir una suspensión por spam, el sistema cuenta con el módulo [`utils/safe-limits.mjs`](file:///home/biurato/Documentos/tradeshare/trade-share/automatizacion-redes/utils/safe-limits.mjs) con las siguientes reglas inquebrantables:

1. **PROHIBIDO el Cold-Outreach en publicaciones ajenas:**
   - Ningún bot comentará en publicaciones ni en grupos de terceros invitando a TradeShare con enlaces o menciones masivas.
   - Las publicaciones se realizan **exclusivamente en el perfil propio de la marca o en debates formativos de alto valor**.
2. **Topes Diarios Estrictos (Daily Caps):**
   - **X (Twitter):** Máximo **3 publicaciones al día**, espaciadas al menos 3 horas.
   - **Reddit:** Máximo **1 post al día** (o cada 48h), aportando valor técnico o preguntas de debate.
   - **Instagram Feed:** Máximo **1 a 2 publicaciones al día**.
   - **Instagram Story:** Máximo **2 a 3 historias al día**.
   - **Threads Feed:** Máximo **2 hilos al día** (solo en feed propio).
   - **Facebook Page:** Máximo **1 publicación al día** (en la página de marca, cero grupos ajenos).
   - **Videos (TikTok / Shorts / Reels):** Máximo **1 video al día**.
3. **Simulación Humana (Stealth):**
   - Tipeo a velocidad variable con micro-pausas y jitter gaussiano.
   - Evasión de firmas de automatización de Playwright.

---

## 𝕏 Automatización para X (Twitter)

### 1. Iniciar sesión por primera vez (Setup)
Para que el bot pueda publicar, debes vincular tu cuenta una sola vez:
```bash
node automatizacion-redes/x-setup-session.mjs
```
* Se abrirá una ventana de navegador.
* Inicia sesión normalmente en tu cuenta de X.
* Cuando veas tu inicio (`x.com/home`), presiona `[ENTER]` en la terminal.
* Tu sesión quedará guardada de forma segura y encriptada en `.agent/x_auth.json`.

### 2. Publicar Tweets
* **Modo Automático:** Toma contenido del vault o temas educativos:
  ```bash
  node automatizacion-redes/x-publisher.mjs --auto
  ```
* **Modo Manual:**
  ```bash
  node automatizacion-redes/x-publisher.mjs --text="La consistencia en el trading depende de la gestión de riesgo. 📊 #Trading"
  ```
* **Con imagen:**
  ```bash
  node automatizacion-redes/x-publisher.mjs --text="Setup del día en el Nasdaq" --image="/ruta/a/grafico.png"
  ```

---

## 🔴 Automatización para Reddit

### 1. Iniciar sesión por primera vez (Setup)
```bash
node automatizacion-redes/reddit-setup-session.mjs
```
* Se abrirá la ventana de Reddit.
* Inicia sesión con tu cuenta de Reddit.
* Presiona `[ENTER]` en la terminal para guardar la sesión en `.agent/reddit_auth.json`.

### 2. Publicar en Reddit
* **Modo Automático:** Publica un artículo o debate de análisis técnico/psicotrading en subreddits de trading:
  ```bash
  node automatizacion-redes/reddit-publisher.mjs --auto
  ```
* **Modo Manual:**
  ```bash
  node automatizacion-redes/reddit-publisher.mjs --subreddit="Trading" --title="¿Cómo gestionan su drawdown diario?" --text="Cuerpo del post..."
  ```

---

## 🔄 Integración con el Orquestador y Panel Web

Ambos bots ya están integrados en el **Orquestador Secuencial** (`pipeline-orchestrator.mjs`) y en el servidor (`server.mjs`):

* **Consultar estado y cupos de publicación diarios:**
  ```bash
  curl http://localhost:5680/api/safe-limits
  ```
* **Disparar manualmente desde la API:**
  ```bash
  curl -X POST http://localhost:5680/api/bots/run-now -H "Content-Type: application/json" -d '{"bot":"x"}'
  curl -X POST http://localhost:5680/api/bots/run-now -H "Content-Type: application/json" -d '{"bot":"reddit"}'
  ```
* **Tareas peligrosas desactivadas:** `threads_outreach` y `facebook_groups` fueron bloqueadas permanentemente en el servidor para proteger la integridad de tus cuentas.
