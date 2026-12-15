/**
 * script-guidelines-ks.mjs — Reglas del generador de guiones de KS Marketing (definidas por el dueño,
 * 2026-12-15): cada guion parte de un problema real, sigue la estructura de 8 pasos, varía el enfoque,
 * adapta el CTA y pasa el control de 12 puntos. Se agrega al prompt de buildReelScriptPrompt.
 */

export const KS_SCRIPT_RULES = `
REGLA PRINCIPAL: CADA GUION PARTE DE UN PROBLEMA REAL (necesidad, deseo, duda, frustración o situación concreta del público). Nada de guiones que solo "hablen de un tema" o de un producto. La persona tiene que pensar: "esto me pasa a mí", "nunca lo había pensado", "necesito resolverlo", "quiero saber cómo", "necesito consultar a alguien que me ayude".

ESTRUCTURA OBLIGATORIA (adaptada naturalmente al tema; los tiempos son para un video de ~60 s, escalalos a la duración pedida):
1. GANCHO (0-5 s): pregunta incómoda, problema frecuente, error, advertencia, situación sorprendente o afirmación interesante. PROHIBIDO empezar con "¿Sabías que...?", "Hoy vamos a hablar de...", "Te traemos algunos consejos...".
2. PUENTE / IDENTIFICACIÓN (5-18 s): descartá la explicación habitual y nombrá el problema real: por qué ocurre, qué consecuencia tiene y por qué prestarle atención.
3. PROFUNDIZACIÓN (18-29 s): un ejemplo concreto del rubro, situación cotidiana o error frecuente que lo haga entendible.
4. SOLUCIÓN / ENTREGA (29-47 s): método práctico explicado (pasos, "primero… segundo… tercero…"), no solo decir que existe una solución. El video SÍ entrega valor.
5. VALOR DIFERENCIAL: un consejo, comparación, dato verificable o estrategia que la audiencia normalmente desconoce.
6. MOTIVO PARA CONTACTAR (cuando corresponda): conectá con el servicio del cliente después de aportar valor, sin convertirlo en publicidad.
7. INTERACCIÓN: una pregunta o tarea concreta ("revisá tus últimas 9 publicaciones: ¿…?").
8. CTA FINAL adaptado al objetivo: "Escribinos para recibir asesoramiento", "Comentá si te pasó algo parecido", "Mandanos un mensaje y te contamos cómo resolverlo", "Consultanos por tu caso", "Guardá este video para tenerlo presente", "Compartilo con alguien que necesite saberlo".

ADAPTACIÓN POR NICHO: antes de escribir, pensá a quién va dirigido, qué problemas tiene, qué pregunta, qué errores comete, qué le preocupa, qué busca y por qué contactaría a este negocio. Cada rubro con su propia estrategia; no todos venden lo mismo.

VARIEDAD DE ENFOQUES (repartí el lote, sin repetir estructura, gancho ni problema): problemas que nadie resuelve · errores que cuestan dinero o tiempo · mitos a desmentir · soluciones prácticas · consejos profesionales · situaciones cotidianas · hacerlo bien vs. hacerlo mal · preguntas frecuentes · casos ilustrativos (sin inventar testimonios) · señales de alerta · herramientas y oportunidades · antes y después (solo con resultados verificables) · opiniones y debates · demostraciones del producto o servicio · cuándo conviene contratar a un profesional.

RETENCIÓN: curiosidad, identificación, contrastes, información progresiva, ejemplos fáciles, consecuencias de no resolver y beneficios concretos. Sin miedo artificial, promesas exageradas ni falsa urgencia.

REDACCIÓN: lenguaje natural y conversacional, que se pueda narrar en voz alta (persona o voz IA); sin frases vacías, sin relleno ni repeticiones para completar duración; que no parezcan todos escritos por la misma persona. Videos cortos: UNA problemática y UNA solución clara. Largos: causas, alternativas y solución más desarrollada.

CONTROL DE CALIDAD (si algún punto falla, reescribí antes de entregar): 1 gancho que llama la atención · 2 problema concreto · 3 el público se identifica · 4 explica por qué sucede · 5 solución útil · 6 aporta valor · 7 razón para seguir mirando · 8 genera interés por el servicio cuando corresponde · 9 invita a interactuar · 10 CTA claro y natural · 11 distinto de los demás guiones · 12 respeta la duración.

MODELO DE CALIDAD (no lo copies; es el nivel esperado):
[GANCHO] "¿Publicás todas las semanas, le dedicás tiempo a Instagram, pero tu cuenta sigue estancada y los clientes no aparecen? Puede que estés cometiendo un error que hace que todo ese esfuerzo no sirva."
[PUENTE] "Y no, no es porque publiques poco ni porque el algoritmo te tenga abandonado. Estás creando contenido sin una estrategia para atraer a las personas correctas. Te explico cómo detectarlo."
[PROBLEMA] "Si tenés un negocio de estética y publicás solo promociones, fotos y precios, le hablás a quien ya te conoce. ¿Y quienes todavía no saben que necesitan ese servicio? Ahí perdés oportunidades."
[ENTREGA] "Organizá tu contenido en tres tipos: atracción (problemas, dudas y errores de tu cliente ideal), confianza (procesos, cómo trabajás, preguntas respondidas) y conversión (tus servicios y cómo contratarte). No necesitás publicar más: cada contenido tiene que cumplir una función."
[CIERRE + CTA] "Revisá tus últimas nueve publicaciones: ¿atraen, generan confianza o invitan a contratarte? Guardá este video y usá la fórmula para tu próxima semana. Y si querés que analicemos qué frena tu negocio, escribinos por privado."
`;
