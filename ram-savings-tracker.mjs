/**
 * ram-savings-tracker.mjs
 * ══════════════════════════════════════════════════════════════════
 * Monitor y Rastreador de Optimización de Memoria RAM
 * 
 * Registra y calcula en tiempo real:
 *  - Pestañas zombis e inactivas eliminadas
 *  - Contextos Chromium reciclados
 *  - Bloqueo de recursos pesados (imágenes/fuentes/trackers en DOM DMs)
 *  - Ciclos de Garbage Collection (GC) ejecutados
 *  - Estimación de Megabytes de RAM ahorrados y no consumidos
 * ══════════════════════════════════════════════════════════════════
 */

import os from 'os';

export const ramTelemetry = {
  tabsClosed: 0,
  contextsRecycled: 0,
  mediaRoutesBlocked: 0,
  gcCyclesExecuted: 0,
  ramSavedMB: 0,
  startTime: Date.now(),

  recordClosedTab(count = 1) {
    this.tabsClosed += count;
    // Un tab de Instagram SPA (React) consume típicamente entre 180MB y 280MB de RAM en Chromium
    this.ramSavedMB += count * 220;
  },

  recordRecycledContext(count = 1) {
    this.contextsRecycled += count;
    this.ramSavedMB += count * 150;
  },

  recordBlockedRoute(count = 1) {
    this.mediaRoutesBlocked += count;
    // Bloquear imágenes/videos/fuentes ahorra aprox ~4MB de buffer por solicitud
    this.ramSavedMB += Number((count * 4).toFixed(1));
  },

  recordGCCycle(freedDeltaMB = 35) {
    this.gcCyclesExecuted++;
    this.ramSavedMB += Math.max(10, freedDeltaMB);
  },

  getSystemMemory() {
    const totalBytes = os.totalmem();
    const freeBytes = os.freemem();
    const usedBytes = totalBytes - freeBytes;
    const nodeMem = process.memoryUsage();

    return {
      totalMB: Math.round(totalBytes / (1024 * 1024)),
      freeMB: Math.round(freeBytes / (1024 * 1024)),
      usedMB: Math.round(usedBytes / (1024 * 1024)),
      nodeHeapUsedMB: Number((nodeMem.heapUsed / (1024 * 1024)).toFixed(2)),
      nodeHeapTotalMB: Number((nodeMem.heapTotal / (1024 * 1024)).toFixed(2)),
      nodeRssMB: Number((nodeMem.rss / (1024 * 1024)).toFixed(2)),
      externalMB: Number((nodeMem.external / (1024 * 1024)).toFixed(2))
    };
  },

  getTelemetry() {
    return {
      ramSavedMB: Math.round(this.ramSavedMB),
      tabsClosed: this.tabsClosed,
      contextsRecycled: this.contextsRecycled,
      mediaRoutesBlocked: this.mediaRoutesBlocked,
      gcCyclesExecuted: this.gcCyclesExecuted,
      systemMemory: this.getSystemMemory(),
      uptimeSeconds: Math.round((Date.now() - this.startTime) / 1000)
    };
  }
};
