# Cómo se escribe un dibujo animado que se entiende y retiene

Reglas para **todos los clientes**. El guionista automático usa estas mismas reglas desde `cartoon-script-rules.mjs`:
si cambiás una, cambiala en los dos lados (un test avisa si falta alguna acá).

**La prueba rápida:** si no podés contar el capítulo en una frase —"X quiere A, pero B, y al final C"— no está listo.

## Las 10 reglas del guion

1. **Una sola historia.** Un protagonista, un problema, un lugar.
2. **Se entiende sin contexto.** Antes del segundo 5 se sabe quién es, qué quiere y qué salió mal. La primera frase lo dice.
3. **Causa y efecto.** Cada escena pasa *por culpa* de la anterior ("por eso", "pero"), nunca "y después".
4. **Una pregunta abierta.** Se abre en la escena 1 (¿lo va a lograr?) y se responde en los últimos segundos. Esto es lo que retiene.
5. **Tres momentos por escena.** Segundos 0-3, 3-7 y 7-10, con una sola acción en cada uno.
6. **Tiempo real y mismo lugar.** Sin saltos de tiempo, recuerdos, sueños ni montajes: cada clip arranca donde terminó el anterior.
7. **Solo lo que se ve o se oye.** Nada de pensamientos. Los clips no muestran texto: un mensaje o un cartel se dice en voz alta.
8. **Pocos personajes, desde el principio.** El protagonista y uno más. Quien aparece recién en la escena 2 sale con otra cara.
9. **Diálogo que hace avanzar.** Frases cortas; nadie describe lo que ya se ve. Máximo 20 palabras por escena.
10. **Remate sembrado.** Lo que resuelve la historia ya se veía en la escena 1. El problema se cierra siempre.

## Estructura de 30 segundos

| Segundos | Qué pasa | Qué siente quien mira |
| --- | --- | --- |
| 0-3 | El problema ya está pasando y alguien lo dice | "¿Qué pasó acá?" |
| 3-10 | Se ve qué se juega y el objeto que sirve para el final | "¿Lo va a lograr?" |
| 10-20 | Intenta arreglarlo y, **por eso**, empeora | "Uh, no" |
| 20-27 | Consecuencia directa y remate con algo ya visto | "¡Claro!" |
| 27-30 | Reacción, y si es serie, **un** hilo para el próximo | "Quiero el que sigue" |

Con 2 clips (20 s), el intento y el remate van juntos en la segunda escena.

## Cómo se arma una serie

- **Un motor que se repite.** La misma persona, con el mismo defecto, en un lío distinto cada vez.
- **Un deseo concreto para toda la temporada.** Que se pueda ver logrado o perdido (abrir el local), no "ser feliz".
- **Un mundo fijo.** Un lugar con 3 o 4 detalles que no cambian: la serie se reconoce al pasar.
- **Capítulos que se sostienen solos.** Cada uno cierra su problema; al siguiente pasa un solo hilo.
- **Temporada en orden.** 8 capítulos; el 7 es la crisis y el 8 responde al deseo.
- **Problemas reales del público.** El negocio es el mundo de la historia, nunca un anuncio.

## Ejemplo

**Confuso:** "Lucas está estresado en su café. Recuerda cuando empezó. Llegan clientes, recibe un mensaje y entiende que tiene que organizarse."
No hay un deseo, hay un recuerdo, un texto que no se lee y un pensamiento que no se ve.

**Claro:** "Lucas quiere impresionar a Bea con su café nuevo, pero la máquina explota, y al final ella le compra la taza rota."

- **Escena 1.** La máquina larga un chorro sobre el mostrador; Lucas la tapa con su delantal; Bea lo mira desde la barra con una taza rajada al lado. *Lucas: ¡Bea, tu café especial sale en un segundo!*
- **Escena 2** (por tapar la máquina, junta presión). El delantal se infla; Lucas se abraza a la máquina; el delantal sale volando y todo queda marrón. *Bea: ¿Ese era el especial?*
- **Escena 3** (todo el café quedó en el techo). Cae una gota justo en la taza rajada; Bea la prueba; sonríe y se lleva la taza. *Bea: Riquísimo. ¿La taza viene incluida?*

## Qué revisa el sistema antes de gastar puntos

1. **Control automático:** 3 momentos por escena, un lugar, personajes desde la escena 1, sin saltos de tiempo ni textos para leer.
2. **Espectador en frío:** otra lectura de la IA que solo recibe lo que se ve y se oye, y cuenta qué entendió. Aprueba con 7/10 de promedio y ninguna nota menor a 6.
3. Si falla, se corrige el mismo guion (hasta 3 versiones) y queda la mejor.
4. En **automático**, un guion que no aprueba no se manda a Flow: queda como borrador con el aviso.

## Qué mirar después de publicar

- **Se van antes de los 3 s:** falla la primera imagen o la primera frase (reglas 2 y 4).
- **Se van entre los 10 y 20 s:** la escena 2 no empeora nada o cambia de tema (regla 3).
- **Llegan al final y no comentan:** el remate no sorprende o la pregunta del texto es difícil de contestar (regla 10).
