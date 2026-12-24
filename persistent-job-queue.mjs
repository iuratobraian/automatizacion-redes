import fs from 'fs';
import path from 'path';

const sleepBuffer = new SharedArrayBuffer(4);
const sleepView = new Int32Array(sleepBuffer);

function wait(ms) {
  Atomics.wait(sleepView, 0, 0, ms);
}

export class PersistentJobQueue {
  // jobTimeoutMs: tiempo máximo de un trabajo. Si el handler no termina (navegador o red colgados), el trabajo se marca
  // como fallido sin reintento (podría seguir corriendo y duplicar una publicación) y libera su lugar en la cola.
  constructor({ filePath, concurrency = 1, handler, logger = console, jobTimeoutMs = 30 * 60_000 }) {
    this.filePath = filePath;
    this.lockPath = `${filePath}.lock`;
    this.concurrency = Math.max(1, Number(concurrency) || 1);
    this.handler = handler;
    this.logger = logger;
    this.jobTimeoutMs = Math.max(0, Number(jobTimeoutMs) || 0);
    this.running = 0;
    this.timer = null;
    this.started = false;
    this.waiters = new Map();
    this.ensureStorage();
  }

  ensureStorage() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    if (!fs.existsSync(this.filePath)) this.writeState({ version: 1, jobs: [] });
  }

  readState() {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      return parsed && Array.isArray(parsed.jobs) ? parsed : { version: 1, jobs: [] };
    } catch (error) {
      this.logger.warn('[JOB-QUEUE] No se pudo leer el estado:', error.message);
      // La próxima escritura pisaría el archivo con una cola vacía: se guarda una copia para no perder los trabajos.
      if (error.code !== 'ENOENT') {
        try { fs.copyFileSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`); } catch {}
      }
      return { version: 1, jobs: [] };
    }
  }

  writeState(state) {
    const terminal = new Set(['completed', 'failed']);
    if (state.jobs.length > 500) {
      const active = state.jobs.filter(job => !terminal.has(job.status));
      const history = state.jobs.filter(job => terminal.has(job.status)).slice(-400);
      state.jobs = [...active, ...history].slice(-500);
    }
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    let lockFd;
    const startedAt = Date.now();
    try {
      while (lockFd === undefined) {
        try {
          lockFd = fs.openSync(this.lockPath, 'wx');
        } catch (error) {
          if (error.code !== 'EEXIST' || Date.now() - startedAt > 2_000) throw error;
          try {
            if (Date.now() - fs.statSync(this.lockPath).mtimeMs > 30_000) fs.unlinkSync(this.lockPath);
          } catch {}
          wait(20);
        }
      }
      fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf8');
      fs.renameSync(tempPath, this.filePath);
    } finally {
      if (lockFd !== undefined) {
        try { fs.closeSync(lockFd); } catch {}
        try { fs.unlinkSync(this.lockPath); } catch {}
      }
      try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch {}
    }
  }

  recoverRunningJobs() {
    const state = this.readState();
    let changed = false;
    for (const job of state.jobs) {
      if (job.status === 'running') {
        job.status = 'queued';
        job.recoveredAt = new Date().toISOString();
        changed = true;
      }
    }
    if (changed) this.writeState(state);
  }

  enqueue(type, payload, options = {}) {
    const state = this.readState();
    const key = options.idempotencyKey ? String(options.idempotencyKey) : '';
    if (key) {
      const existing = state.jobs.find(job => job.idempotencyKey === key && ['queued', 'running', 'retrying'].includes(job.status));
      if (existing) return existing;
    }
    const now = new Date().toISOString();
    const job = {
      id: `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
      type: String(type),
      payload,
      idempotencyKey: key || null,
      status: 'queued',
      attempts: 0,
      maxAttempts: Math.max(1, Math.min(10, Number(options.maxAttempts) || 3)),
      runAfter: options.runAfter || now,
      createdAt: now,
      updatedAt: now
    };
    state.jobs.push(job);
    this.writeState(state);
    this.drain();
    return job;
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.recoverRunningJobs();
    this.timer = setInterval(() => this.drain(), 2_000);
    this.timer.unref?.();
    this.drain();
  }

  stop() {
    this.started = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  snapshot() {
    return this.readState().jobs.slice(-100);
  }

  get(jobId) {
    return this.readState().jobs.find(job => job.id === jobId) || null;
  }

  // Avisa a quien espera este trabajo en el mismo proceso (sin releer el archivo cuatro veces por segundo).
  notify(jobId) {
    const set = this.waiters.get(jobId);
    if (!set) return;
    this.waiters.delete(jobId);
    for (const wake of set) wake();
  }

  async waitFor(jobId, timeoutMs = 10 * 60_000) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const job = this.get(jobId);
      if (!job) throw new Error('Trabajo no encontrado.');
      if (job.status === 'completed') return job.result;
      if (job.status === 'failed') throw new Error(job.lastError || 'El trabajo falló.');
      await new Promise(resolve => {
        const set = this.waiters.get(jobId) || new Set();
        const wake = () => { clearTimeout(timer); set.delete(wake); if (!set.size && this.waiters.get(jobId) === set) this.waiters.delete(jobId); resolve(); };
        const timer = setTimeout(wake, Math.min(2_000, Math.max(1, timeoutMs - (Date.now() - startedAt))));
        set.add(wake);
        this.waiters.set(jobId, set);
      });
    }
    throw new Error('El trabajo continúa en segundo plano.');
  }

  runHandler(job) {
    const work = Promise.resolve().then(() => this.handler(job));
    if (!this.jobTimeoutMs) return work;
    let timer;
    const limit = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error(`El trabajo superó el tiempo máximo (${Math.round(this.jobTimeoutMs / 60_000)} min) y se cortó.`);
        error.code = 'JOB_TIMEOUT';
        reject(error);
      }, this.jobTimeoutMs);
      timer.unref?.();
    });
    work.catch(() => {}); // si ya venció el tiempo, un error tardío del handler no queda como rechazo suelto
    return Promise.race([work, limit]).finally(() => clearTimeout(timer));
  }

  drain() {
    if (!this.started && this.timer === null) return;
    while (this.running < this.concurrency) {
      const state = this.readState();
      const now = Date.now();
      const job = state.jobs.find(item =>
        (item.status === 'queued' || item.status === 'retrying') &&
        new Date(item.runAfter || 0).getTime() <= now
      );
      if (!job) return;
      job.status = 'running';
      job.attempts = (Number(job.attempts) || 0) + 1;
      job.updatedAt = new Date().toISOString();
      this.writeState(state);
      this.running += 1;
      this.execute(job).finally(() => {
        this.running -= 1;
        this.drain();
      });
    }
  }

  async execute(job) {
    let result;
    let failure = null;
    try {
      result = await this.runHandler(job);
    } catch (error) {
      failure = error || new Error('El trabajo falló.');
    }
    // Guardar el resultado va aparte: si falla la escritura de "completado", el trabajo NO se reintenta
    // (antes caía al catch del handler y una publicación ya hecha volvía a la cola).
    try {
      const state = this.readState();
      const current = state.jobs.find(item => item.id === job.id);
      if (current && !failure) {
        current.status = 'completed';
        current.result = result ?? null;
        current.completedAt = new Date().toISOString();
        current.updatedAt = current.completedAt;
      } else if (current) {
        current.lastError = String(failure?.message || failure).slice(0, 500);
        current.updatedAt = new Date().toISOString();
        if (current.attempts < current.maxAttempts && failure?.code !== 'JOB_TIMEOUT') {
          current.status = 'retrying';
          current.runAfter = new Date(Date.now() + Math.min(30, current.attempts * 5) * 60_000).toISOString();
        } else {
          current.status = 'failed';
          current.failedAt = current.updatedAt;
          if (failure?.code === 'JOB_TIMEOUT') current.timedOut = true;
        }
      }
      this.writeState(state);
    } catch (writeError) {
      this.logger.warn(`[JOB-QUEUE] No se pudo guardar el estado de ${job.id}:`, writeError?.message || writeError);
    } finally {
      this.notify(job.id);
    }
    if (failure) this.logger.warn(`[JOB-QUEUE] ${job.type} ${job.id} falló:`, failure?.message || failure);
  }
}
