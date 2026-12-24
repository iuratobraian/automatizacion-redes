/**
 * avatar-scenes.mjs — Variedad de cámara y cierres de escena para Avatar y MI clon.
 * - Ángulos: cada video se graba con un encuadre distinto (selfi a mano, selfi caminando, escritorio…)
 *   para que el feed no se vea siempre igual. Dentro de un mismo video el encuadre no cambia (se corta en clips).
 * - Cierres: clips cortos con un gesto final (mano a la cámara, saludo, señalar un botón abajo…) que el
 *   director de la Fábrica usa para terminar los videos. Se generan de a 3 con pausas, igual que los ganchos.
 */

export const AVATAR_CAMERA_ANGLES = [
  { id: 'selfie_mano', label: 'Selfi a mano', prompt: 'grabado en modo selfi con la cámara frontal del celular sostenido con el brazo extendido, apenas por encima de la altura de los ojos, con el leve movimiento natural de la mano (sin temblores bruscos), como alguien que habla a su propio celular' },
  { id: 'selfie_cerca', label: 'Selfi de cerca', prompt: 'grabado en modo selfi de cerca: el celular a unos 40 cm, la cara y los hombros llenan el cuadro, leve movimiento natural de la mano, mirada directa al lente como una conversación íntima' },
  { id: 'selfie_caminando', label: 'Selfi caminando', prompt: 'grabado en modo selfi mientras la persona camina despacio, el celular en una mano a la altura del pecho-cara, con el balanceo suave y natural de caminar y el fondo moviéndose levemente desenfocado' },
  { id: 'selfie_lateral', label: 'Selfi en ángulo 3/4', prompt: 'grabado en modo selfi con el celular un poco hacia un costado (ángulo de tres cuartos), la persona gira la cabeza hacia el lente al hablar, encuadre natural de creador de contenido' },
  { id: 'escritorio', label: 'Celular apoyado (escritorio)', prompt: 'grabado con el celular apoyado en un escritorio frente a la persona sentada, a la altura del pecho, encuadre de vlog prolijo y estable con las manos a la vista' },
  { id: 'plano_medio', label: 'Plano medio en trípode', prompt: 'grabado con el celular en trípode a la altura de los ojos, plano medio de la cintura para arriba con las dos manos a la vista' }
];

/** Ángulo número `n` (rota por la lista). Sirve para que cada video nuevo use otro encuadre. */
export function pickAvatarAngle(n = 0) {
  const list = AVATAR_CAMERA_ANGLES;
  const i = ((Math.floor(Number(n) || 0) % list.length) + list.length) % list.length;
  return list[i];
}

/** Ángulo fijo para una semilla (ej: el id de una charla: todas sus tomas con el mismo encuadre). */
export function angleForSeed(seed = '') {
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return pickAvatarAngle(h);
}

export function findAvatarAngle(id = '') {
  return AVATAR_CAMERA_ANGLES.find(a => a.id === id) || null;
}

/**
 * Cierres de escena: frase corta + gesto final. Cada uno queda como clip propio (avatarRole = 'closer')
 * para que el director lo ponga al final del video.
 */
export const AVATAR_SCENE_CLOSERS = [
  { id: 'mano_camara', phrase: 'Y esto recién empieza', gesture: 'al terminar acerca la palma abierta hacia la cámara hasta tapar casi todo el lente (como transición para cortar)' },
  { id: 'saludo', phrase: '¡Nos vemos en el próximo!', gesture: 'al terminar sonríe y hace un saludo breve y cordial con la mano a la cámara' },
  { id: 'boton_abajo', phrase: 'Tocá el botón de acá abajo', gesture: 'mientras lo dice mira hacia abajo y señala con el dedo índice hacia la parte inferior de la pantalla, como marcando un botón' },
  { id: 'link_bio', phrase: 'El link está en mi perfil', gesture: 'mientras lo dice señala hacia arriba con el pulgar por encima del hombro y vuelve a mirar a cámara' },
  { id: 'guardalo', phrase: 'Guardalo para no perderlo', gesture: 'al terminar hace un gesto de guardar (junta las manos o toca el celular) y asiente con una sonrisa' },
  { id: 'seguime', phrase: 'Seguime para más de esto', gesture: 'al terminar señala directo a la cámara con el índice y asiente con una sonrisa' },
  { id: 'escribime', phrase: 'Escribime y te cuento', gesture: 'al terminar hace el gesto de escribir en el celular con el pulgar y mira a cámara' },
  { id: 'pulgar', phrase: 'Dale, que vos podés', gesture: 'al terminar levanta el pulgar hacia la cámara con una sonrisa segura' },
  { id: 'acercarse', phrase: 'Te lo digo en serio', gesture: 'al terminar se inclina un poco hacia la cámara con expresión seria y cercana, mirando fijo al lente, y corta' }
];

export function findCloserByPhrase(phrase = '') {
  const k = String(phrase || '').toLowerCase().replace(/[^a-z0-9áéíóúñü ]+/g, '').trim();
  return AVATAR_SCENE_CLOSERS.find(c => c.phrase.toLowerCase().replace(/[^a-z0-9áéíóúñü ]+/g, '').trim() === k) || null;
}

/** Instrucción de cámara para el prompt (va igual en Avatar y MI clon). */
export function angleInstruction(angle) {
  const a = typeof angle === 'string' ? findAvatarAngle(angle) : angle;
  if (!a) return '';
  return `Ángulo de cámara: ${a.prompt}. Mantené este mismo encuadre durante todo el video.`;
}

/** Instrucción de los gestos de cierre: uno por frase, en orden. */
export function closersInstruction(closers = []) {
  if (!closers.length) return '';
  return `Son cierres de video del mismo canal que los ganchos: misma persona, misma ropa prolija y el mismo tono profesional y seguro (cercano pero no informal ni payasesco). Después de cada frase la persona hace su gesto final, breve y medido, y recién ahí queda quieta en la pausa. ${closers.map((c, i) => `Frase ${i + 1}: ${c.gesture}.`).join(' ')}`;
}
