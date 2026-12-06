/* Local, offline library. Ten themes x 10 angles x 12 approaches = 1,200 ideas. */
(() => {
  const themes = [
    {
      id: 'marketing', label: 'Marketing', tags: '#marketing #contenido #negocios',
      areas: ['ganchos para videos cortos','mensajes de venta','contenido educativo','prueba social','páginas de aterrizaje','ofertas y promociones','marca personal','email marketing','retención de clientes','marketing para negocios locales'],
      angles: ['explicar un problema en 15 segundos','convertir una duda frecuente en una historia','mostrar el antes y el después del proceso','responder una objeción sin presionar','comparar dos llamadas a la acción','reutilizar una pregunta de un cliente','hacer una oferta más fácil de entender','mostrar el trabajo detrás del resultado','medir qué contenido trae conversaciones','crear una serie que invite a volver','enseñar un error común con un ejemplo','pedir a la comunidad que elija el siguiente tema'],
      openers: ['El detalle de {area} que cambia cuando quieres {angle}','Antes de probar otra táctica de {area}, mira cómo {angle}','Una prueba sencilla de {area}: {angle}','Si haces {area}, convierte {angle} en una demostración','La pregunta que ordena {area}: ¿cómo {angle}?','Un error frecuente en {area} es olvidar cómo {angle}','Haz este experimento con {area} para {angle}','La forma más clara de mostrar {area}: {angle}','Tres pasos para usar {area} y {angle}','Lo que probaría esta semana con {area}: {angle}']
    },
    {
      id: 'trading', label: 'Trading', tags: '#trading #gestionderiesgo #educacionfinanciera',
      areas: ['gestión del riesgo','tamaño de posición','diario de operaciones','plan de trading','stop loss','backtesting','sesiones de mercado','psicología del trader','racha de pérdidas','revisión semanal'],
      angles: ['definir una pérdida máxima antes de entrar','comparar el plan con la operación ejecutada','registrar el motivo de una entrada','explicar por qué una operación válida puede perder','reconocer cuándo no operar','separar una regla de una opinión','revisar una muestra sin elegir solo los ganadores','detectar una decisión tomada por impulso','medir consistencia sin prometer rentabilidad','crear una rutina de preparación y cierre','explicar una métrica con un ejemplo hipotético','convertir un error en una regla verificable'],
      openers: ['La regla de {area} que conviene escribir antes de {angle}','Una revisión honesta de {area}: {angle}','Antes de tocar {area}, comprueba si puedes {angle}','Qué sí y qué no puede enseñarte {area} al {angle}','El hábito detrás de {area}: {angle}','Prueba esta pregunta con {area}: ¿puedes {angle}?','Un ejemplo educativo de {area} para {angle}','La diferencia entre plan y resultado en {area}: {angle}','Cómo revisar {area} sin inventar certezas: {angle}','Una idea para tu diario sobre {area}: {angle}']
    },
    {
      id: 'dinero', label: 'Dinero personal', tags: '#finanzaspersonales #ahorro #dinero',
      areas: ['presupuesto mensual','gastos hormiga','fondo de emergencia','metas de ahorro','compras impulsivas','suscripciones','deudas de consumo','ingresos variables','planificación de gastos','conversaciones sobre dinero'],
      angles: ['hacer visible un gasto pequeño que se repite','elegir una meta concreta para el próximo mes','comparar necesidad, deseo y prioridad','preparar un plan para un ingreso irregular','revisar una compra después de esperar 24 horas','poner fecha y monto a un objetivo de ahorro','ordenar pagos por fecha y costo','crear una categoría para gastos inesperados','explicar una decisión financiera cotidiana','armar una revisión de diez minutos por semana','detectar una suscripción olvidada','hablar de límites de gasto en familia'],
      openers: ['Un paso práctico para ordenar {area}: {angle}','La pregunta de dinero que ayuda con {area}: ¿cómo {angle}?','Antes de gastar, usa esta idea para {area}: {angle}','Una forma simple de revisar {area} es {angle}','Lo que aprendí al ordenar {area}: {angle}','Haz una pausa y revisa {area}: {angle}','Un ejemplo cotidiano de {area}: {angle}','Prueba esta regla personal con {area}: {angle}','Cómo empezar con {area} sin buscar fórmulas mágicas: {angle}','El primer paso pequeño para {area}: {angle}']
    },
    {
      id: 'ia', label: 'IA y automatización', tags: '#inteligenciaartificial #automatizacion #productividad',
      areas: ['prompts reutilizables','automatización de tareas repetidas','resúmenes con IA','asistentes de trabajo','revisión humana de textos','organización de archivos','flujos sin código','búsqueda con IA','privacidad de datos','plantillas de contenido'],
      angles: ['convertir una tarea repetida en una lista de pasos','comparar una respuesta automática con la fuente original','crear una plantilla que pida contexto antes de responder','detectar qué datos no conviene pegar en un servicio','mostrar un flujo pequeño de principio a fin','medir el tiempo antes y después sin exagerar','revisar una respuesta para encontrar errores','separar una tarea que requiere criterio humano','documentar una automatización para otra persona','reutilizar una salida con un formato consistente','probar qué pasa cuando falta un dato','decidir cuándo no usar IA'],
      openers: ['Un uso concreto de {area}: {angle}','Antes de automatizar {area}, define cómo {angle}','La parte humana de {area}: {angle}','Una prueba responsable con {area}: {angle}','Lo que una IA sí puede hacer con {area}: {angle}','El límite que pondría en {area}: {angle}','Un flujo pequeño de {area} para {angle}','Cómo revisar {area} sin confiar a ciegas: {angle}','Una plantilla para mejorar {area}: {angle}','La pregunta clave para {area}: ¿cómo {angle}?']
    },
    {
      id: 'emprendimiento', label: 'Emprendimiento', tags: '#emprender #negocios #aprendizaje',
      areas: ['validación de una idea','primeras ventas','atención al cliente','costos de un servicio','propuesta de valor','negociación','procesos de negocio','errores de lanzamiento','trabajo con socios','crecimiento sostenible'],
      angles: ['hablar con cinco clientes potenciales antes de construir','probar una oferta pequeña con un plazo definido','mostrar cómo se resuelve un problema real','calcular el costo de una hora de trabajo','contar una decisión que tuvo que cambiarse','medir una señal de demanda sin confundir likes con ventas','documentar una tarea que solo conoce el fundador','hacer una pregunta útil después de una venta','explicar qué aprendiste de un intento fallido','elegir una prioridad para la próxima semana','separar ingresos, costos y ganancia','poner límites claros al alcance de un proyecto'],
      openers: ['Lo que haría antes de invertir tiempo en {area}: {angle}','Una lección práctica de {area}: {angle}','El experimento pequeño para {area}: {angle}','La pregunta incómoda de {area}: ¿puedes {angle}?','Un error que enseña sobre {area}: {angle}','Cómo llevar {area} a una prueba real: {angle}','Un paso que ordena {area}: {angle}','La diferencia entre idea y evidencia en {area}: {angle}','Una conversación útil para {area}: {angle}','Lo que no se ve al empezar {area}: {angle}']
    },
    {
      id: 'productividad', label: 'Productividad', tags: '#productividad #habitos #organizacion',
      areas: ['planificación semanal','bloques de concentración','gestión de notificaciones','listas de tareas','reuniones','descanso','prioridades','rutina de inicio','cierre del día','trabajo profundo'],
      angles: ['elegir una tarea importante antes de abrir mensajes','proteger 25 minutos sin interrupciones','cerrar una tarea antes de empezar otra','reducir una decisión repetitiva con una regla','dejar espacio para imprevistos en el calendario','revisar qué actividad sí movió el objetivo','convertir una tarea grande en el siguiente paso visible','poner una hora de cierre al trabajo','hacer una pausa antes de perder concentración','distinguir urgencia de importancia','preparar el entorno la noche anterior','eliminar un compromiso de poco valor'],
      openers: ['Un cambio realista en {area}: {angle}','Prueba esto durante un día con {area}: {angle}','El mito que complica {area}: {angle}','Una forma amable de mejorar {area}: {angle}','Antes de llenar tu agenda, usa {area} para {angle}','La regla mínima para {area}: {angle}','Cómo recuperar tiempo en {area}: {angle}','El siguiente paso para ordenar {area}: {angle}','Qué medir al trabajar en {area}: {angle}','Una idea para terminar el día con {area}: {angle}']
    },
    {
      id: 'creadores', label: 'Creación de contenido', tags: '#creadores #reels #contenido',
      areas: ['guion de un reel','grabación con celular','subtítulos','series de contenido','edición por lotes','llamadas a la acción','reciclaje de publicaciones','calendario editorial','comunidad de seguidores','análisis de resultados'],
      angles: ['abrir con una pregunta que el video responda','grabar una toma detrás de escena sin pulirla de más','convertir un comentario en el siguiente episodio','editar primero el silencio y luego los efectos','probar dos comienzos con el mismo contenido','mostrar una idea en tres pasos visuales','guardar una plantilla de edición reutilizable','medir guardados y respuestas además de vistas','contar el proceso y no solo el resultado','cerrar con una pregunta fácil de contestar','reutilizar un tema en formatos distintos','explicar por qué una tendencia sí encaja con tu voz'],
      openers: ['Una práctica para mejorar {area}: {angle}','Deja de complicar {area} y prueba esto: {angle}','La parte más útil de {area}: {angle}','Una idea de serie sobre {area}: {angle}','Cómo hacer {area} más reconocible: {angle}','Un formato sencillo para {area}: {angle}','Lo que aprendí al producir {area}: {angle}','Un reto de siete días para {area}: {angle}','La pregunta editorial detrás de {area}: {angle}','Haz que {area} invite a conversar: {angle}']
    },
    {
      id: 'finanzas', label: 'Educación financiera', tags: '#educacionfinanciera #finanzas #aprendizaje',
      areas: ['interés compuesto','inflación','diversificación','liquidez','riesgo y retorno','costos financieros','horizonte de inversión','fraude financiero','impuestos personales','lectura de estados de cuenta'],
      angles: ['explicar el concepto con números inventados y claros','comparar dos escenarios sin recomendar una compra','distinguir una tasa nominal de una efectiva','mostrar cómo una comisión afecta un ejemplo','explicar por qué rendimiento pasado no asegura futuro','hacer una lista de preguntas antes de contratar','identificar una señal de alerta en una promesa','entender cuándo se necesita liquidez','separar educación general de asesoramiento personal','comprobar una cifra en una fuente confiable','mostrar el efecto del plazo en un ejemplo','explicar una palabra financiera sin jerga'],
      openers: ['Finanzas en lenguaje simple: {area} y cómo {angle}','Antes de decidir sobre {area}, entiende cómo {angle}','Una explicación responsable de {area}: {angle}','Lo que conviene preguntar sobre {area}: {angle}','Un ejemplo educativo de {area} para {angle}','La diferencia importante en {area}: {angle}','Cómo hablar de {area} sin prometer resultados: {angle}','Una señal para revisar en {area}: {angle}','Desarma este concepto de {area}: {angle}','Un mito y un dato sobre {area}: {angle}']
    },
    {
      id: 'psicologia', label: 'Psicología y hábitos', tags: '#habitos #bienestar #psicologia',
      areas: ['motivación','constancia','descanso digital','autoconfianza','procrastinación','límites personales','manejo del error','rutinas','concentración','aprendizaje'],
      angles: ['empezar con una acción que tome menos de dos minutos','diseñar el entorno para facilitar una decisión','notar el pensamiento sin tratarlo como un hecho','poner un límite claro a una interrupción','recuperarse de un día que no salió según el plan','celebrar el progreso que se puede observar','hacer una pausa antes de responder en caliente','pedir ayuda cuando la situación supera tus recursos','vincular un hábito nuevo con uno existente','reducir fricción en vez de depender de voluntad','hablarte como hablarías a un amigo','proteger un momento diario sin pantalla'],
      openers: ['Una idea realista sobre {area}: {angle}','No necesitas hacerlo perfecto para trabajar en {area}: {angle}','Un pequeño experimento de {area}: {angle}','La parte que suele faltar en {area}: {angle}','Prueba esta pregunta para {area}: ¿puedes {angle}?','Cómo cuidar {area} en un día difícil: {angle}','Una historia cotidiana sobre {area}: {angle}','Lo que sí puedes controlar en {area}: {angle}','Un hábito de bajo esfuerzo para {area}: {angle}','Deja espacio para aprender en {area}: {angle}']
    },
    {
      id: 'tendencias', label: 'Tendencias virales 2026', tags: '#tendencias2026 #reels #creadores',
      areas: ['formato antes y ahora de un proceso','recap de un día cualquiera del negocio','meme de actuar nonchalant ante un logro','historias sin pulir','detrás de escena','comunidades de nicho','respuestas a comentarios','curiosidad inesperada','recomendaciones de la comunidad','valor emocional de una compra'],
      angles: ['mostrar qué salió distinto a lo planeado','explicar una curiosidad que te llevó a investigar más','dejar que la audiencia elija entre dos caminos','compartir el proceso y una decisión imperfecta','convertir una pregunta repetida en conversación','invitar a la comunidad a contar su propia experiencia','mostrar el valor que queda después de comprar','crear una serie alrededor de un interés muy específico','hacer una recapitulación honesta del aprendizaje','usar humor observacional sin copiar un audio viral','adaptar un formato popular a una experiencia propia','enseñar la parte invisible del trabajo diario'],
      openers: ['Una tendencia funciona mejor cuando se vuelve propia: {angle} con {area}','Un formato para hoy, con una historia real: {angle} en {area}','La versión honesta de {area}: {angle}','Lleva la curiosidad a {area}: {angle}','Haz que tu comunidad participe en {area}: {angle}','Un detrás de escena de {area}: {angle}','El giro humano para {area}: {angle}','Cuenta el proceso en {area}, incluyendo cómo {angle}','Menos pose, más contexto en {area}: {angle}','Una idea conversacional de {area}: {angle}']
    }
  ];

  const revealForms = [
    'Explica el primer paso, muestra un ejemplo concreto y cierra con una pregunta sobre {angle}.',
    'Cuenta qué suele salir mal, qué revisarías y cómo probar {angle} sin prometer un resultado.',
    'Desarrolla una mini guía de tres pasos sobre {area}; termina invitando a guardar el video.',
    'Compara una forma habitual con otra más clara de {angle}; deja que la audiencia opine.',
    'Usa un caso hipotético para explicar {area} y aclara qué dato haría falta para decidir.',
    'Muestra el proceso real de {angle}, incluido un límite o una dificultad que aprendiste a manejar.',
    'Responde una pregunta frecuente sobre {area} con una demostración breve y verificable.',
    'Convierte {angle} en una lista de comprobación que alguien pueda aplicar hoy.',
    'Empieza por un mito de {area}, aporta contexto y separa opinión de hecho.',
    'Cuenta una historia en tres escenas: situación, decisión y aprendizaje sobre {angle}.',
    'Invita a probar {angle} durante una semana y observar una señal concreta, sin vender certezas.',
    'Cierra con una pregunta abierta para que la comunidad comparta cómo aborda {area}.'
  ];
  const slug=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const fill=(s,area,angle)=>s.replaceAll('{area}',area).replaceAll('{angle}',angle);
  const all=[];
  for(const theme of themes){
    let n=0;
    for(const area of theme.areas) for(const angle of theme.angles){
      const opening=theme.openers[n%theme.openers.length];
      const idea={id:`${theme.id}-${String(n+1).padStart(3,'0')}`,topic:theme.label,hook:fill(opening,area,angle),reveal:fill(revealForms[(n+Math.floor(n/theme.areas.length))%revealForms.length],area,angle),description:`Idea de reel sobre ${area}: ${angle}. Desarrollo educativo, concreto y sin promesas.`,hashtags:theme.tags};
      all.push(idea);n++;
    }
  }
  function shuffled(items){const copy=items.slice();for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]]}return copy}
  window.ReelsIdeaLibrary=Object.freeze({themes:themes.map(t=>({id:t.id,label:t.label,count:t.areas.length*t.angles.length})),total:all.length,all:()=>all.map(x=>({...x})),pick(id,count){const pool=id==='all'?all:all.filter(x=>x.id.startsWith(`${id}-`));return shuffled(pool).slice(0,Math.min(Math.max(1,Number(count)||12),pool.length)).map(x=>({...x}))},csv(items=all){const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';return '\uFEFFgancho,revelacion,descripcion,hashtags\r\n'+items.map(x=>[x.hook,x.reveal,x.description,x.hashtags].map(cell).join(',')).join('\r\n')}});
})();
