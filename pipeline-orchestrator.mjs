/**
 * pipeline-orchestrator.mjs — TradeShare Resource-Optimized Sequential Orchestrator
 * ══════════════════════════════════════════════════════════════════════════════════
 * Diseñado para NO saturar la PC:
 * 1. Ejecución estrictamente SECUENCIAL (Concurrencia = 1).
 * 2. Un bot arranca únicamente cuando el anterior finaliza con éxito o termina su turno.
 * 3. Pausa de enfriamiento (cooldown) configurable entre bots para liberar RAM y CPU.
 * 4. Limpieza automática de pestañas huérfanas y procesos antes y después de cada ciclo.
 * 5. Telemetría de consumo de recursos en tiempo real (CPU, RAM del sistema y de Node).
 * ══════════════════════════════════════════════════════════════════════════════════
 */

import { spawn, exec } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { promisify } from 'util';
import { fileURLToPath } from 'url';

const execAsync = promisify(exec);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

const CONFIG_FILE = path.join(PROJECT_ROOT, '.agent', 'pipeline_config.json');
const HISTORY_FILE = path.join(PROJECT_ROOT, '.agent', 'pipeline_history.json');
const LOG_FILE = path.join(PROJECT_ROOT, '.agent', 'pipeline_log.txt');

// Definición de tareas disponibles y sus comandos
export const TASK_DEFINITIONS = {
  scheduler_slot: {
    id: 'scheduler_slot',
    name: 'Daily Scheduler (Post / Historia)',
    description: 'Verifica y publica contenido programado en Instagram, Threads, Facebook y TradeShare',
    command: 'node',
    args: ['automatizacion-redes/daily-scheduler.mjs', '--check-now'],
    color: '#8b5cf6',
    icon: '📅',
    estimatedSeconds: 45
  },
  ig_comments: {
    id: 'ig_comments',
    name: 'Instagram Comments & Growth',
    description: 'Escanea comentarios, responde con IA y registra crecimiento de seguidores',
    command: 'node',
    args: ['automatizacion-redes/ig-playwriter-daemon.mjs', '--once'],
    color: '#ec4899',
    icon: '💬',
    estimatedSeconds: 60
  },
  dm_monitor: {
    id: 'dm_monitor',
    name: 'Instagram DM Monitor',
    description: 'Monitorea bandeja de mensajes directos y califica prospectos al CRM',
    command: 'node',
    args: ['automatizacion-redes/dm-monitor.mjs', '--test'],
    color: '#a855f7',
    icon: '📬',
    estimatedSeconds: 45
  },
  x_publisher: {
    id: 'x_publisher',
    name: 'X (Twitter) Publisher',
    description: 'Publica análisis, hilos y tips de trading en x.com con límites seguros',
    command: 'node',
    args: ['automatizacion-redes/x-publisher.mjs', '--auto'],
    color: '#000000',
    icon: '𝕏',
    estimatedSeconds: 45
  },
  reddit_publisher: {
    id: 'reddit_publisher',
    name: 'Reddit Publisher',
    description: 'Publica debates y contenido educativo de valor técnico en Reddit',
    command: 'node',
    args: ['automatizacion-redes/reddit-publisher.mjs', '--auto'],
    color: '#ff4500',
    icon: '🔴',
    estimatedSeconds: 60
  },
  threads_quotes: {
    id: 'threads_quotes',
    name: 'Threads Auto-Quotes (Pausado)',
    description: 'Publica debates rotativos en Threads (Pausado temporalmente)',
    command: 'node',
    args: ['automatizacion-redes/threads-quotes-bot.mjs', '--test'],
    color: '#3b82f6',
    icon: '🧵',
    estimatedSeconds: 35
  },
  threads_outreach: {
    id: 'threads_outreach',
    name: 'Threads Outreach (Desactivado por Seguridad)',
    description: 'Desactivado permanentemente para evitar baneos por spam en Meta',
    command: 'node',
    args: ['-e', 'console.log("Tarea de outreach masivo desactivada por seguridad.")'],
    color: '#6b7280',
    icon: '⛔',
    estimatedSeconds: 5
  },
  facebook_groups: {
    id: 'facebook_groups',
    name: 'Facebook Groups (Desactivado por Seguridad)',
    description: 'Desactivado permanentemente para evitar baneos por spam en Meta',
    command: 'node',
    args: ['-e', 'console.log("Tarea de publicación en grupos ajenos desactivada por seguridad.")'],
    color: '#6b7280',
    icon: '⛔',
    estimatedSeconds: 5
  },
  video_publisher: {
    id: 'video_publisher',
    name: 'Multi-Network Video Robot',
    description: 'Publica videos en cola en TikTok, YouTube Shorts e Instagram Reels',
    command: 'node',
    args: ['automatizacion-redes/video-publisher-daemon.mjs', '--type=all'],
    color: '#ef4444',
    icon: '🎬',
    estimatedSeconds: 90
  },
  content_generator: {
    id: 'content_generator',
    name: 'Generador IA Autónomo',
    description: 'Genera nuevas piezas gráficas y copies automáticos para el vault',
    command: 'node',
    args: ['automatizacion-redes/marketing-loop-orchestrator.mjs', '--generate-only'],
    color: '#10b981',
    icon: '🎨',
    estimatedSeconds: 60
  }
};

class PipelineOrchestrator {
  constructor() {
    this.queue = [];
    this.history = [];
    this.currentTask = null;
    this.status = 'idle'; // 'idle' | 'running' | 'cooldown' | 'paused'
    this.cooldownTimer = null;
    this.cooldownRemaining = 0;
    this.isProcessing = false;
    this.currentProcess = null;
    this.taskOutputBuffer = [];
    this.lastRunTimes = {};
    
    this.config = this.loadConfig();
    this.history = this.loadHistory();

    // Auto-arranque del bucle de verificación periódica
    this.schedulerInterval = setInterval(() => this.checkSchedule(), 30_000);
    this.log("🚀 Pipeline Orchestrator inicializado en modo Ultra-Liviano Secuencial.");
  }

  loadConfig() {
    const defaults = {
      autoScheduleEnabled: true,
      cooldownSeconds: 20,
      humanHours: { start: 8, end: 23 },
      intervalsMinutes: {
        scheduler_slot: 60,     // cada 60 min (verificar slots seguros)
        x_publisher: 240,       // cada 4 horas (máx 3/día con safe-limits)
        reddit_publisher: 720,  // cada 12 horas (máx 1/día con safe-limits)
        dm_monitor: 30,         // cada 30 min
        ig_comments: 0,         // pausado hasta nuevas cuentas
        threads_quotes: 0,      // pausado hasta nuevas cuentas
        threads_outreach: 0,    // DESACTIVADO PERMANENTE
        facebook_groups: 0,     // DESACTIVADO PERMANENTE
        video_publisher: 360    // cada 6 horas
      },
      lowResourceMode: true
    };

    try {
      if (fs.existsSync(CONFIG_FILE)) {
        const saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
        return { ...defaults, ...saved };
      }
    } catch (e) {
      this.log(`Error cargando config: ${e.message}`);
    }
    return defaults;
  }

  saveConfig(newCfg) {
    this.config = { ...this.config, ...newCfg };
    try {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(this.config, null, 2), 'utf-8');
      this.log("💾 Configuración de Pipeline guardada.");
    } catch (e) {
      this.log(`Error guardando config: ${e.message}`);
    }
  }

  loadHistory() {
    try {
      if (fs.existsSync(HISTORY_FILE)) {
        return JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf-8')).slice(-50);
      }
    } catch {
      return [];
    }
    return [];
  }

  saveHistory() {
    try {
      fs.writeFileSync(HISTORY_FILE, JSON.stringify(this.history.slice(-50), null, 2), 'utf-8');
    } catch {}
  }

  log(msg) {
    const time = new Date().toLocaleTimeString('es-AR', { hour12: false });
    const line = `[${time}] [PIPELINE] ${msg}`;
    console.log(line);
    try {
      fs.appendFileSync(LOG_FILE, line + '\n');
    } catch {}
  }

  isWithinHumanHours() {
    const now = new Date();
    const argTime = new Date(now.toLocaleString("en-US", { timeZone: "America/Argentina/Buenos_Aires" }));
    const currentHour = argTime.getHours();
    const { start, end } = this.config.humanHours || { start: 8, end: 23 };
    return currentHour >= start && currentHour < end;
  }

  getSystemMetrics() {
    const now = Date.now();
    if (this._cachedMetrics && (now - this._metricsCachedAt < 1000)) {
      return this._cachedMetrics;
    }

    const totalMemBytes = os.totalmem();
    const freeMemBytes = os.freemem();
    const usedMemBytes = totalMemBytes - freeMemBytes;
    const memPercent = Math.round((usedMemBytes / totalMemBytes) * 100);

    const memUsage = process.memoryUsage();
    const nodeRssMB = Math.round(memUsage.rss / 1024 / 1024);

    if (!this.cpuCount) {
      this.cpuCount = os.cpus().length || 1;
    }
    const loadAvg = os.loadavg();
    const cpuLoad = Math.min(100, Math.round((loadAvg[0] / this.cpuCount) * 100));

    this._cachedMetrics = {
      cpuPercent: cpuLoad,
      totalMemGB: (totalMemBytes / 1024 / 1024 / 1024).toFixed(1),
      usedMemGB: (usedMemBytes / 1024 / 1024 / 1024).toFixed(1),
      freeMemGB: (freeMemBytes / 1024 / 1024 / 1024).toFixed(1),
      memPercent,
      nodeRssMB,
      cpuCores: this.cpuCount
    };
    this._metricsCachedAt = now;
    return this._cachedMetrics;
  }

  /**
   * Encola una tarea o ronda completa para ejecución secuencial
   */
  enqueue(taskId, options = {}) {
    if (taskId === 'all' || taskId === 'full_round') {
      const standardRound = [
        'scheduler_slot',
        'ig_comments',
        'dm_monitor',
        'threads_quotes',
        'threads_outreach',
        'facebook_groups',
        'video_publisher'
      ];
      this.log(`📋 Encolando Ronda Secuencial Completa (${standardRound.length} bots en cadena)...`);
      let count = 0;
      for (const t of standardRound) {
        if (this.enqueueSingle(t, { priority: options.priority || false, triggeredBy: 'Manual Round' })) {
          count++;
        }
      }
      return { success: true, message: `Ronda de ${count} bots encolada en secuencia limpia.` };
    }

    const enqueued = this.enqueueSingle(taskId, options);
    if (enqueued) {
      return { success: true, message: `Bot "${TASK_DEFINITIONS[taskId]?.name || taskId}" añadido a la cola.` };
    } else {
      return { success: false, message: `El bot "${taskId}" ya está en cola o en ejecución.` };
    }
  }

  enqueueSingle(taskId, options = {}) {
    const taskDef = TASK_DEFINITIONS[taskId];
    if (!taskDef) {
      this.log(`⚠️ Tarea desconocida: ${taskId}`);
      return false;
    }

    // Evitar duplicados exactos en cola
    const alreadyInQueue = this.queue.some(item => item.taskId === taskId);
    const isCurrentlyRunning = this.currentTask && this.currentTask.taskId === taskId;

    if (alreadyInQueue || (isCurrentlyRunning && !options.force)) {
      return false;
    }

    const item = {
      queueId: `q_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      taskId,
      taskDef,
      enqueuedAt: new Date().toISOString(),
      triggeredBy: options.triggeredBy || 'Manual',
      priority: options.priority || false
    };

    if (options.priority) {
      this.queue.unshift(item);
    } else {
      this.queue.push(item);
    }

    this.log(`📥 [COLA] Añadido: ${taskDef.name} (Posición #${this.queue.length})`);
    
    // Disparar procesamiento si está libre
    if (!this.isProcessing && this.status !== 'paused') {
      this.processNext();
    }

    return true;
  }

  /**
   * Limpia la cola de tareas pendientes
   */
  clearQueue() {
    const count = this.queue.length;
    this.queue = [];
    this.log(`🧹 Cola vaciada (${count} tareas descartadas).`);
    return { success: true, count };
  }

  /**
   * Detiene el proceso actual si está corriendo y vacía la cola
   */
  stop() {
    this.log("⏹️ [STOP] Solicitud de parada total del pipeline.");
    let killedCurrent = false;
    if (this.currentProcess) {
      try {
        this.currentProcess.kill('SIGTERM');
        setTimeout(() => {
          try { if (this.currentProcess) this.currentProcess.kill('SIGKILL'); } catch {}
        }, 1000);
        killedCurrent = true;
      } catch {}
      this.currentProcess = null;
    }
    const discardedCount = this.queue.length;
    this.queue = [];
    this.status = 'idle';
    this.isProcessing = false;
    this.currentTask = null;
    this.cooldownRemaining = 0;
    this.log(`⏹️ [STOP] Pipeline detenido. Tareas en cola descartadas: ${discardedCount}`);
    return {
      success: true,
      message: `Pipeline detenido exitosamente (${discardedCount} tareas descartadas${killedCurrent ? ', proceso actual terminado' : ''}).`,
      discardedCount,
      killedCurrent
    };
  }

  /**
   * Pausa o reanuda el orquestador
   */
  togglePause(shouldPause) {
    const newStatus = shouldPause !== undefined ? (shouldPause ? 'paused' : 'idle') : (this.status === 'paused' ? 'idle' : 'paused');
    this.status = newStatus;
    this.log(`⏯️ Estado del orquestador cambiado a: ${this.status}`);
    if (this.status === 'idle' && this.queue.length > 0 && !this.isProcessing) {
      this.processNext();
    }
    return { success: true, status: this.status };
  }

  /**
   * Bucle del Scheduler que verifica qué bots tocan ejecutarse periódicamente
   */
  checkSchedule() {
    if (!this.config.autoScheduleEnabled || this.status === 'paused') {
      return;
    }

    if (!this.isWithinHumanHours()) {
      return; // No encolar bots fuera del horario de mercado/humano
    }

    const now = Date.now();
    const intervals = this.config.intervalsMinutes || {};

    for (const [taskId, minutes] of Object.entries(intervals)) {
      if (!minutes || minutes <= 0) continue;
      const lastRun = this.lastRunTimes[taskId] || 0;
      const intervalMs = minutes * 60 * 1000;

      if (now - lastRun >= intervalMs) {
        // Toca ejecutar este bot: lo agregamos a la cola secuencial
        this.enqueueSingle(taskId, { triggeredBy: 'Auto-Scheduler' });
      }
    }
  }

  /**
   * Procesa la siguiente tarea de la cola secuencialmente
   */
  async processNext() {
    if (this.isProcessing || this.status === 'paused') {
      return;
    }

    if (this.queue.length === 0) {
      this.status = 'idle';
      this.currentTask = null;
      return;
    }

    this.isProcessing = true;
    this.status = 'running';
    const taskItem = this.queue.shift();
    const { taskId, taskDef, triggeredBy } = taskItem;

    const startTime = Date.now();
    this.taskOutputBuffer = [];
    this.currentTask = {
      ...taskItem,
      startedAt: new Date().toISOString(),
      outputSnippet: '',
      elapsedSeconds: 0
    };

    // Actualizador de segundos transcurridos
    const timerInterval = setInterval(() => {
      if (this.currentTask) {
        this.currentTask.elapsedSeconds = Math.round((Date.now() - startTime) / 1000);
      }
    }, 1000);

    this.log(`▶️ [EJECUCIÓN] Iniciando bot: ${taskDef.name} (${taskId})...`);

    let executionSuccess = false;
    let executionError = null;

    try {
      // 1. Ejecutar el proceso hijo de forma controlada
      const result = await this.runProcess(taskDef.command, taskDef.args, {
        cwd: PROJECT_ROOT,
        timeout: (taskDef.estimatedSeconds || 60) * 3000 // 3x el tiempo estimado como hard timeout
      });

      executionSuccess = result.success;
      if (!result.success) {
        executionError = result.error || 'Código de salida distinto de 0';
      }
    } catch (err) {
      executionSuccess = false;
      executionError = err.message;
      this.log(`❌ Error ejecutando ${taskDef.name}: ${err.message}`);
    } finally {
      clearInterval(timerInterval);
    }

    const durationSeconds = Math.round((Date.now() - startTime) / 1000);
    this.lastRunTimes[taskId] = Date.now();

    // Guardar en historial
    const historyEntry = {
      id: `h_${Date.now()}`,
      taskId,
      taskName: taskDef.name,
      triggeredBy,
      startedAt: this.currentTask.startedAt,
      completedAt: new Date().toISOString(),
      durationSeconds,
      success: executionSuccess,
      error: executionError,
      outputSnippet: this.taskOutputBuffer.slice(-15).join('\n')
    };

    this.history.unshift(historyEntry);
    this.saveHistory();

    this.log(`🏁 [FIN] Bot "${taskDef.name}" completado en ${durationSeconds}s. Estado: ${executionSuccess ? '✅ Éxito' : '❌ Falló'}`);

    // 2. Limpieza de memoria y recursos post-bot
    await this.performResourceCleanup();

    // 3. Pausa de Enfriamiento (Cooldown) antes del siguiente bot para que la PC descanse
    const cooldownSecs = this.config.cooldownSeconds || 20;
    if (this.queue.length > 0 && cooldownSecs > 0) {
      this.status = 'cooldown';
      this.currentTask = {
        taskId: 'cooldown',
        taskDef: { name: 'Pausa de Enfriamiento (Cool-down CPU/RAM)', icon: '❄️', color: '#10b981' },
        startedAt: new Date().toISOString(),
        elapsedSeconds: 0
      };

      this.log(`❄️ Pausa de descanso: ${cooldownSecs}s para que la PC libere memoria antes del siguiente bot...`);
      this.cooldownRemaining = cooldownSecs;
      
      await new Promise(resolve => {
        const interval = setInterval(() => {
          this.cooldownRemaining--;
          if (this.cooldownRemaining <= 0) {
            clearInterval(interval);
            resolve();
          }
        }, 1000);
      });
    }

    this.isProcessing = false;
    this.currentTask = null;

    // 4. Encadenar siguiente bot si hay en cola
    if (this.queue.length > 0 && this.status !== 'paused') {
      this.processNext();
    } else {
      this.status = 'idle';
    }
  }

  /**
   * Ejecuta un proceso hijo recolectando salida y aplicando timeout de seguridad
   */
  runProcess(command, args, options = {}) {
    return new Promise((resolve) => {
      let isDone = false;
      let outputAcc = '';

      const child = spawn(command, args, {
        cwd: options.cwd || PROJECT_ROOT,
        env: { ...process.env, PIPELINE_RUN: '1' }
      });

      this.currentProcess = child;

      const finish = (success, error = null) => {
        if (isDone) return;
        isDone = true;
        this.currentProcess = null;
        resolve({ success, error, output: outputAcc });
      };

      // Timeout de seguridad
      const timeoutMs = options.timeout || 180_000;
      const timer = setTimeout(() => {
        this.log(`⚠️ Timeout superado (${timeoutMs / 1000}s). Terminando proceso forzosamente...`);
        try { child.kill('SIGTERM'); } catch {}
        setTimeout(() => {
          try { child.kill('SIGKILL'); } catch {}
        }, 3000);
        finish(false, 'Timeout excedido');
      }, timeoutMs);

      child.stdout.on('data', (data) => {
        const text = data.toString();
        outputAcc += text;
        const lines = text.split('\n').filter(Boolean);
        lines.forEach(l => {
          this.taskOutputBuffer.push(l);
          if (this.currentTask) this.currentTask.outputSnippet = l;
        });
      });

      child.stderr.on('data', (data) => {
        const text = data.toString();
        outputAcc += text;
        const lines = text.split('\n').filter(Boolean);
        lines.forEach(l => {
          this.taskOutputBuffer.push(`[STDERR] ${l}`);
        });
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        finish(code === 0, code === 0 ? null : `Proceso terminó con código ${code}`);
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        finish(false, err.message);
      });
    });
  }

  /**
   * Rutina de limpieza profunda de memoria, pestañas y sockets
   */
  async performResourceCleanup() {
    try {
      // 1. Invocar garbage collector de V8 si está disponible
      if (global.gc) {
        global.gc();
      }
      
      // 2. Matar procesos zombies huérfanos de chromium si quedaron sueltos
      try {
        await execAsync('pkill -f "playwright/driver/package" 2>/dev/null || true');
      } catch {}

      this.log("🧹 Limpieza de recursos completada.");
    } catch (e) {
      this.log(`⚠️ Error en limpieza de recursos: ${e.message}`);
    }
  }

  /**
   * Forzar purga total de memoria y procesos
   */
  async purgeMemory() {
    this.log("🚨 [PURGA DE EMERGENCIA] Limpiando memoria y procesos colgados...");
    try {
      if (this.currentProcess) {
        try { this.currentProcess.kill('SIGKILL'); } catch {}
        this.currentProcess = null;
      }
      await this.performResourceCleanup();
      return { success: true, message: "Memoria y procesos purgados exitosamente." };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  /**
   * Obtiene el estado consolidado del pipeline para la UI
   */
  getStatus() {
    return {
      status: this.status, // 'idle' | 'running' | 'cooldown' | 'paused'
      isProcessing: this.isProcessing,
      currentTask: this.currentTask,
      cooldownRemaining: this.cooldownRemaining,
      queue: this.queue,
      queueLength: this.queue.length,
      history: this.history.slice(0, 30),
      lastRunTimes: this.lastRunTimes,
      config: this.config,
      systemMetrics: this.getSystemMetrics(),
      availableTasks: Object.values(TASK_DEFINITIONS)
    };
  }
}

// Instancia única singleton
export const orchestrator = new PipelineOrchestrator();
export default orchestrator;
