/**
 * child-watchdog.mjs — Tiempo máximo y manejo de errores para los procesos hijos que lanza el puente (bots de DMs,
 * comentarios, prospectos).
 *
 * Sin esto, un bot colgado (un page.evaluate o una IA que no responde) dejaba su estado en "running" para siempre y
 * no se podía volver a lanzar hasta reiniciar el puente. Y un error al crear el proceso (sin memoria, sin node) emitía
 * 'error' sin nadie escuchando, lo que tiraba el puente entero.
 *
 * @param {import('node:child_process').ChildProcess} child
 * @param {{ timeoutMs?: number, graceMs?: number, onTimeout?: () => void, onError?: (error: Error) => void }} [opts]
 * @returns {{ timedOut: boolean }} se pone en true si se cortó por tiempo (para que 'close' lo distinga de un error)
 */
export function watchChild(child, { timeoutMs = 0, graceMs = 10_000, onTimeout, onError } = {}) {
  const state = { timedOut: false };
  let timer = null;
  let killTimer = null;
  const clear = () => { clearTimeout(timer); clearTimeout(killTimer); };
  child.on('error', error => {
    clear();
    try { onError?.(error); } catch {}
  });
  child.once('exit', clear);
  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      state.timedOut = true;
      try { onTimeout?.(); } catch {}
      // SIGTERM primero: los bots guardan lo hecho y cierran Chrome. Si no salen, SIGKILL.
      try { child.kill('SIGTERM'); } catch {}
      killTimer = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, graceMs);
      killTimer.unref?.();
    }, timeoutMs);
    timer.unref?.();
  }
  return state;
}
