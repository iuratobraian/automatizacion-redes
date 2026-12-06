"""
Stealth & Anti-Detection Driver for Python Playwright Bots
==========================================================
Provides:
- Gaussian / bell-curve randomized delays with natural jitter.
- Human-like typing with cognitive bursts and punctuation pacing.
- Natural smooth scrolling with cubic bezier acceleration/deceleration.
- Playwright fingerprint evasion (webdriver masking, plugin/language/chrome mocks).
- Intelligent Circuit Breaker for rate limits, 429s, action blocks, and captcha checkpoints.
"""

import os
import sys
import time
import json
import math
import random
from pathlib import Path
from datetime import datetime, timezone

# ─────────────────────────────────────────────────────────────
# RUTAS DE CIRCUIT BREAKER Y CONFIGURACIÓN
# ─────────────────────────────────────────────────────────────
SCRIPT_DIR = Path(__file__).parent.resolve()
PROJECT_ROOT = SCRIPT_DIR.parent
AGENT_DIR = PROJECT_ROOT / ".agent"
PARENT_AGENT_DIR = PROJECT_ROOT.parent / ".agent"

CIRCUIT_BREAKER_PATHS = [
    AGENT_DIR / "circuit_breaker.json",
    PARENT_AGENT_DIR / "circuit_breaker.json"
]

# ─────────────────────────────────────────────────────────────
# 1. DELAYS GAUSSIANOS Y JITTER NATURAL
# ─────────────────────────────────────────────────────────────

def gaussian_delay(mean: float, std_dev: float = None, min_val: float = None, max_val: float = None) -> float:
    """
    Genera un delay basado en distribución normal (Gaussiana) con jitter natural y límites estrictos.
    Evita los patrones lineales y predecibles de sleeps planos.
    """
    if std_dev is None:
        std_dev = mean * 0.25
    if min_val is None:
        min_val = max(0.01, mean * 0.35)
    if max_val is None:
        max_val = mean * 2.2

    # Muestreo gaussiano
    val = random.gauss(mean, std_dev)
    
    # Micro-jitter aditivo (+/- 5%)
    jitter = (random.random() - 0.5) * 0.1 * mean
    val += jitter
    
    # Clamping dentro de límites
    return max(min_val, min(val, max_val))

def gaussian_sleep(mean: float, std_dev: float = None, min_val: float = None, max_val: float = None):
    """Ejecuta un time.sleep utilizando una duración gaussiana."""
    d = gaussian_delay(mean, std_dev, min_val, max_val)
    time.sleep(d)
    return d

HUMAN_PROFILES = {
    "keystroke": (0.075, 0.022, 0.030, 0.150),
    "keystroke_punct": (0.320, 0.085, 0.140, 0.600),
    "keystroke_space": (0.110, 0.035, 0.050, 0.220),
    "hesitation": (0.550, 0.180, 0.250, 1.100),
    "pre_click": (0.420, 0.130, 0.180, 0.850),
    "post_click": (1.300, 0.350, 0.600, 2.500),
    "scroll_step": (0.032, 0.009, 0.015, 0.065),
    "think": (2.600, 0.700, 1.200, 5.000),
    "page_read": (3.500, 0.900, 1.800, 7.000),
    "cycle_rest": (180.0, 35.0, 120.0, 300.0)
}

def human_sleep(profile: str = "think") -> float:
    """Aplica una pausa humana según el perfil conductual requerido."""
    params = HUMAN_PROFILES.get(profile, HUMAN_PROFILES["think"])
    return gaussian_sleep(*params)

# ─────────────────────────────────────────────────────────────
# 2. EMULACIÓN DE TIPEO HUMANO Y SCROLL SUAVE (BÉZIER/EASING)
# ─────────────────────────────────────────────────────────────

def human_type(page, text: str, burst_mode: bool = True):
    """
    Simula tipeo humano realista con:
    - Intervalos gaussianos entre teclas (evita ritmo metrónomo).
    - Ráfagas de tipeo (bursts de 2-5 teclas rápidas seguidas de micro-pausa).
    - Pausas cognitivas tras signos de puntuación (. , ! ? : ; Enter).
    - Ligeras dudas / micro-hesitaciones aleatorias (3% de probabilidad).
    """
    if not text:
        return

    burst_remaining = random.randint(2, 5) if burst_mode else 999
    
    for i, char in enumerate(text):
        # Enviar la tecla al elemento enfocado
        page.keyboard.type(char)
        
        # Evaluar pausa cognitiva según el carácter
        if char in ['.', '!', '?', ';']:
            gaussian_sleep(0.350, 0.090, 0.180, 0.650)
            burst_remaining = random.randint(2, 5)
        elif char in [',', ':', '-']:
            gaussian_sleep(0.220, 0.060, 0.120, 0.450)
            burst_remaining = random.randint(2, 4)
        elif char == ' ':
            gaussian_sleep(0.120, 0.035, 0.060, 0.240)
            burst_remaining -= 1
        else:
            # Carácter regular
            gaussian_sleep(0.065, 0.020, 0.025, 0.140)
            burst_remaining -= 1
        
        # Pausa de ráfaga
        if burst_mode and burst_remaining <= 0:
            if random.random() < 0.85:
                gaussian_sleep(0.180, 0.050, 0.090, 0.380)
            burst_remaining = random.randint(3, 6)
            
        # Micro-hesitación aleatoria (simula lectura o duda mental)
        if random.random() < 0.025 and i < len(text) - 1:
            gaussian_sleep(0.480, 0.150, 0.220, 0.950)

def natural_scroll(page, total_pixels: int = None, steps: int = None, direction: str = "down"):
    """
    Ejecuta un scroll natural con aceleración y desaceleración (Cubic Ease-In-Out),
    dividido en micro-pasos con variabilidad gaussiana y micro-ajustes.
    """
    if total_pixels is None:
        total_pixels = random.randint(350, 650)
    
    sign = 1 if direction == "down" else -1
    total_pixels = abs(total_pixels) * sign
    
    if steps is None:
        steps = max(10, min(28, int(abs(total_pixels) / 25)))
        
    # Función de interpolación cúbica (Smoothstep / Cubic Ease-In-Out)
    def cubic_ease_in_out(t: float) -> float:
        return 4 * t * t * t if t < 0.5 else 1 - math.pow(-2 * t + 2, 3) / 2

    previous_y = 0.0
    for step_idx in range(1, steps + 1):
        t = step_idx / float(steps)
        eased_t = cubic_ease_in_out(t)
        current_y = total_pixels * eased_t
        delta = current_y - previous_y
        previous_y = current_y
        
        # Jitter en el micro-paso (+/- 6%)
        jittered_delta = delta * (1.0 + (random.random() - 0.5) * 0.12)
        
        try:
            page.mouse.wheel(0, int(jittered_delta))
        except Exception:
            try:
                page.evaluate(f"window.scrollBy(0, {int(jittered_delta)})")
            except Exception:
                pass
                
        gaussian_sleep(0.028, 0.008, 0.012, 0.060)
        
    # 8% de probabilidad de micro-retroceso (como re-leyendo contenido)
    if random.random() < 0.08:
        rebound = int(random.randint(25, 60) * -sign)
        try:
            page.mouse.wheel(0, rebound)
            gaussian_sleep(0.120, 0.030, 0.060, 0.250)
        except Exception:
            pass

# ─────────────────────────────────────────────────────────────
# 3. EVASIÓN DE DETECCIÓN DE PLAYWRIGHT (STEALTH SCRIPT)
# ─────────────────────────────────────────────────────────────

STEALTH_EVASION_JS = """
(() => {
    // 1. Eliminar rastro de navigator.webdriver
    try {
        Object.defineProperty(navigator, 'webdriver', {
            get: () => undefined,
            configurable: true
        });
        delete Object.getPrototypeOf(navigator).webdriver;
    } catch (e) {}

    // 2. Mock realista de navigator.plugins y mimeTypes
    try {
        if (!navigator.plugins || navigator.plugins.length === 0) {
            const fakePlugins = [
                { name: 'PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
                { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
                { name: 'Chromium PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
                { name: 'Microsoft Edge PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
                { name: 'WebKit built-in PDF', filename: 'internal-pdf-viewer', description: 'Portable Document Format' }
            ];
            
            const pluginArray = Object.create(PluginArray.prototype);
            fakePlugins.forEach((p, idx) => {
                const plugin = Object.create(Plugin.prototype);
                Object.defineProperties(plugin, {
                    name: { value: p.name, enumerable: true },
                    filename: { value: p.filename, enumerable: true },
                    description: { value: p.description, enumerable: true },
                    length: { value: 0, enumerable: true }
                });
                pluginArray[idx] = plugin;
            });
            Object.defineProperty(pluginArray, 'length', { value: fakePlugins.length });
            pluginArray.item = (i) => pluginArray[i] || null;
            pluginArray.namedItem = (name) => {
                for (let i = 0; i < pluginArray.length; i++) {
                    if (pluginArray[i].name === name) return pluginArray[i];
                }
                return null;
            };

            Object.defineProperty(navigator, 'plugins', {
                get: () => pluginArray,
                enumerable: true,
                configurable: true
            });
        }
    } catch (e) {}

    // 3. Mock de navigator.languages
    try {
        const languages = ['es-AR', 'es', 'es-419', 'en-US', 'en'];
        Object.defineProperty(navigator, 'languages', {
            get: () => languages,
            enumerable: true,
            configurable: true
        });
        Object.defineProperty(navigator, 'language', {
            get: () => 'es-AR',
            enumerable: true,
            configurable: true
        });
    } catch (e) {}

    // 4. Mock de window.chrome si no existe
    try {
        if (!window.chrome) {
            window.chrome = {};
        }
        if (!window.chrome.runtime) {
            window.chrome.runtime = {
                connect: () => {},
                sendMessage: () => {},
                onMessage: { addListener: () => {} }
            };
        }
        if (!window.chrome.loadTimes) {
            window.chrome.loadTimes = () => ({
                requestTime: Date.now() / 1000 - 0.5,
                startLoadTime: Date.now() / 1000 - 0.4,
                commitLoadTime: Date.now() / 1000 - 0.3,
                finishDocumentLoadTime: Date.now() / 1000 - 0.1,
                firstPaintTime: Date.now() / 1000 - 0.05,
                finishLoadTime: Date.now() / 1000,
                wasFetchedViaSpdy: true,
                wasNpnNegotiated: true,
                npnNegotiatedProtocol: 'h2',
                wasAlternateProtocolAvailable: false,
                connectionInfo: 'h2'
            });
        }
        if (!window.chrome.csi) {
            window.chrome.csi = () => ({
                startE: Date.now() - 500,
                onloadT: Date.now(),
                pageT: 500,
                tran: 15
            });
        }
    } catch (e) {}

    // 5. Normalizar navigator.permissions.query
    try {
        const originalQuery = window.navigator.permissions?.query;
        if (originalQuery) {
            window.navigator.permissions.query = (parameters) => (
                parameters && parameters.name === 'notifications' ?
                    Promise.resolve({ state: Notification.permission === 'denied' ? 'denied' : 'prompt', onchange: null }) :
                    originalQuery(parameters)
            );
        }
    } catch (e) {}

    // 6. Normalizar hardwareConcurrency y deviceMemory
    try {
        if (!navigator.hardwareConcurrency || navigator.hardwareConcurrency < 4) {
            Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8, configurable: true });
        }
        if (!navigator.deviceMemory || navigator.deviceMemory < 4) {
            Object.defineProperty(navigator, 'deviceMemory', { get: () => 8, configurable: true });
        }
    } catch (e) {}

    // 7. Sanitizar diálogos automáticos y beforeunload molestos
    try {
        window.addEventListener('beforeunload', (e) => {
            e.stopImmediatePropagation();
        }, { capture: true });
        window.alert = () => {};
        window.confirm = () => true;
        window.prompt = () => null;
    } catch (e) {}
})();
"""

def inject_stealth(page_or_context):
    """Inyecta el script de evasión anti-detección en una página o contexto de Playwright."""
    try:
        page_or_context.add_init_script(STEALTH_EVASION_JS)
        return True
    except Exception as e:
        print(f"⚠️ Error inyectando stealth script: {e}")
        return False

# ─────────────────────────────────────────────────────────────
# 4. CIRCUIT BREAKER (DISYUNTOR DE SEGURIDAD ANTI-BLOQUEO)
# ─────────────────────────────────────────────────────────────

RATE_LIMIT_PATTERNS = [
    r"try again later",
    r"int[eé]ntalo de nuevo m[aá]s tarde",
    r"intenta de nuevo m[aá]s tarde",
    r"action blocked",
    r"acci[oó]n bloqueada",
    r"we restrict certain activity",
    r"restringimos ciertas actividades",
    r"help us confirm that you own this account",
    r"ay[uú]danos a confirmar que esta cuenta te pertenece",
    r"ay[uú]danos a confirmar que tienes esta cuenta",
    r"suspicious activity detected",
    r"se detect[oó] actividad sospechosa",
    r"we noticed unusual activity",
    r"notamos actividad inusual",
    r"challenge_required",
    r"checkpoint_required",
    r"/challenge/",
    r"rate limit",
    r"l[ií]mite de velocidad alcanzado",
    r"feedback_required",
    r"your account has been temporarily blocked",
    r"tu cuenta ha sido bloqueada temporalmente"
]

class CircuitBreaker:
    """
    Disyuntor de seguridad inteligente.
    Monitorea señales de bloqueo, rate limits y desafíos captcha.
    Si se dispara, persiste un estado de cooldown exponencial en `.agent/circuit_breaker.json`
    y bloquea la ejecución de acciones invasivas para proteger la cuenta.
    """
    
    BASE_COOLDOWNS = {
        1: 1800,    # 1er strike: 30 minutos
        2: 7200,    # 2do strike: 2 horas
        3: 21600,   # 3er strike: 6 horas
        4: 86400    # 4to strike: 24 horas
    }

    @classmethod
    def _get_active_file(cls) -> Path:
        for p in CIRCUIT_BREAKER_PATHS:
            if p.exists():
                return p
        # Fallback al directorio local
        AGENT_DIR.mkdir(parents=True, exist_ok=True)
        return AGENT_DIR / "circuit_breaker.json"

    @classmethod
    def load_state(cls) -> dict:
        """Carga el estado del Circuit Breaker desde el archivo JSON."""
        default_state = {
            "threads": {
                "tripped": False,
                "reason": None,
                "tripped_at": None,
                "cooldown_until": None,
                "cooldown_seconds": 0,
                "consecutive_blocks": 0
            },
            "instagram": {
                "tripped": False,
                "reason": None,
                "tripped_at": None,
                "cooldown_until": None,
                "cooldown_seconds": 0,
                "consecutive_blocks": 0
            },
            "global_metrics": {
                "total_trips": 0,
                "last_trip_timestamp": None
            }
        }
        
        file_path = cls._get_active_file()
        if not file_path.exists():
            return default_state
            
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                # Unir con valores por defecto
                for plat in ["threads", "instagram"]:
                    if plat not in data:
                        data[plat] = default_state[plat]
                return data
        except Exception as e:
            print(f"⚠️ [CircuitBreaker] Error leyendo {file_path}: {e}")
            return default_state

    @classmethod
    def save_state(cls, state: dict):
        """Guarda el estado en ambas ubicaciones posibles de .agent para máxima coherencia."""
        for p in CIRCUIT_BREAKER_PATHS:
            try:
                p.parent.mkdir(parents=True, exist_ok=True)
                with open(p, "w", encoding="utf-8") as f:
                    json.dump(state, f, indent=2)
            except Exception as e:
                pass

    @classmethod
    def is_tripped(cls, platform: str) -> tuple[bool, int, str]:
        """
        Verifica si el disyuntor está activo para una plataforma (threads o instagram).
        Retorna: (is_tripped: bool, remaining_seconds: int, reason: str)
        """
        state = cls.load_state()
        plat_data = state.get(platform.lower(), {})
        
        if not plat_data.get("tripped", False):
            return False, 0, ""
            
        cooldown_until_str = plat_data.get("cooldown_until")
        if not cooldown_until_str:
            return False, 0, ""
            
        try:
            until_dt = datetime.fromisoformat(cooldown_until_str)
            now_dt = datetime.now(timezone.utc)
            remaining = int((until_dt - now_dt).total_seconds())
            
            if remaining > 0:
                reason = plat_data.get("reason", "Action blocked")
                return True, remaining, reason
            else:
                # El cooldown expiró, restablecer estado
                print(f"🛡️ [CircuitBreaker] Cooldown de '{platform}' finalizado exitosamente. Restableciendo estado a operativo.")
                plat_data["tripped"] = False
                plat_data["reason"] = None
                plat_data["cooldown_until"] = None
                cls.save_state(state)
                return False, 0, ""
        except Exception as e:
            print(f"⚠️ [CircuitBreaker] Error evaluando timestamp de cooldown: {e}")
            return False, 0, ""

    @classmethod
    def trip(cls, platform: str, reason: str, custom_cooldown_seconds: int = None) -> dict:
        """
        Dispara el disyuntor de seguridad para una plataforma.
        Calcula cooldown con backoff exponencial según strikes consecutivos.
        """
        platform = platform.lower()
        state = cls.load_state()
        plat_data = state.get(platform, {})
        
        strikes = plat_data.get("consecutive_blocks", 0) + 1
        plat_data["consecutive_blocks"] = strikes
        
        if custom_cooldown_seconds is not None:
            cooldown = custom_cooldown_seconds
        else:
            cooldown = cls.BASE_COOLDOWNS.get(strikes, cls.BASE_COOLDOWNS[4])
            
        now_dt = datetime.now(timezone.utc)
        cooldown_until_dt = datetime.fromtimestamp(now_dt.timestamp() + cooldown, tz=timezone.utc)
        
        plat_data["tripped"] = True
        plat_data["reason"] = reason
        plat_data["tripped_at"] = now_dt.isoformat()
        plat_data["cooldown_until"] = cooldown_until_dt.isoformat()
        plat_data["cooldown_seconds"] = cooldown
        
        state[platform] = plat_data
        state.setdefault("global_metrics", {})
        state["global_metrics"]["total_trips"] = state["global_metrics"].get("total_trips", 0) + 1
        state["global_metrics"]["last_trip_timestamp"] = now_dt.isoformat()
        
        cls.save_state(state)
        
        minutes = round(cooldown / 60, 1)
        print("\n" + "🚨" * 30)
        print(f"🚨 [CIRCUIT BREAKER DISPARADO] Plataforma: {platform.upper()}")
        print(f"🚨 Motivo de corte: {reason}")
        print(f"🚨 Strikes consecutivos: {strikes}")
        print(f"🚨 Cooldown activado: {minutes} minutos (hasta {cooldown_until_dt.strftime('%H:%M:%S UTC')})")
        print(f"🚨 Suspendiendo acciones invasivas para proteger la cuenta.")
        print("🚨" * 30 + "\n")
        
        return plat_data

    @classmethod
    def record_success(cls, platform: str):
        """Registra una interacción exitosa sin bloqueos, reseteando los strikes."""
        platform = platform.lower()
        state = cls.load_state()
        if platform in state:
            if state[platform].get("consecutive_blocks", 0) > 0 or state[platform].get("tripped", False):
                state[platform]["consecutive_blocks"] = 0
                state[platform]["tripped"] = False
                state[platform]["reason"] = None
                state[platform]["cooldown_until"] = None
                cls.save_state(state)

    @classmethod
    def check_text_for_blocks(cls, text: str) -> tuple[bool, str]:
        """Comprueba si un texto contiene firmas de bloqueo o rate limits."""
        import re
        if not text:
            return False, ""
        lower = text.lower()
        for pattern in RATE_LIMIT_PATTERNS:
            if re.search(pattern, lower):
                return True, pattern
        return False, ""

    @classmethod
    def check_page_for_blocks(cls, page, platform: str) -> tuple[bool, str]:
        """
        Inspecciona el DOM de la página activa y modales emergentes
        en busca de avisos de bloqueo, captchas o rate limits.
        """
        try:
            # 1. Chequeo de URL
            current_url = page.url.lower() if hasattr(page, 'url') else ""
            if any(k in current_url for k in ["/challenge/", "checkpoint", "two_factor"]):
                reason = f"URL de desafío de seguridad detectada: {current_url}"
                cls.trip(platform, reason)
                return True, reason

            # 2. Chequeo de contenido en el DOM
            page_text = page.evaluate("""
                () => {
                    const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"], .modal, [data-testid="toast"]');
                    let modalText = '';
                    dialogs.forEach(d => { modalText += ' ' + (d.innerText || ''); });
                    
                    const bodyText = document.body ? document.body.innerText : '';
                    return {
                        modal: modalText.slice(0, 1500),
                        bodySnippet: bodyText.slice(0, 3000)
                    };
                }
            """)
            
            # Revisar modales primero
            is_blocked, pattern = cls.check_text_for_blocks(page_text.get("modal", ""))
            if is_blocked:
                reason = f"Modal de restricción detectado ('{pattern}')"
                cls.trip(platform, reason)
                return True, reason
                
            # Revisar cuerpo de la página
            is_blocked, pattern = cls.check_text_for_blocks(page_text.get("bodySnippet", ""))
            if is_blocked:
                reason = f"Texto de restricción en página ('{pattern}')"
                cls.trip(platform, reason)
                return True, reason
                
        except Exception as e:
            pass
            
        return False, ""

    @classmethod
    def check_response_status(cls, status_code: int, platform: str) -> tuple[bool, str]:
        """Verifica si el código de estado HTTP representa un rate limit (429) o bloqueo."""
        if status_code == 429:
            reason = "HTTP 429 Too Many Requests (Rate limit alcanzado)"
            cls.trip(platform, reason)
            return True, reason
        if status_code in [403, 401]:
            # Puede ser bloqueo o sesión expirada
            pass
        return False, ""
