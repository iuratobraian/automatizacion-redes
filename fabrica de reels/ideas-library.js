/* Biblioteca Editorial Interactiva (Offline + Saludos por Hora del Día).
 * Guiones diseñados para atacar dolores reales, disparar preguntas en comentarios
 * y solicitar reacciones/palabras clave para contactar y ayudar a los prospectos.
 */
(() => {
  'use strict';

  function getTimeGreetingSlot(date = new Date()) {
    const h = date.getHours();
    if (h >= 5 && h < 13) return { id: 'buenos-dias', label: 'Buenos días', badge: 'BUENOS DÍAS' };
    if (h >= 13 && h < 20) return { id: 'buenas-tardes', label: 'Buenas tardes', badge: 'BUENAS TARDES' };
    return { id: 'buenas-noches', label: 'Buenas noches', badge: 'BUENAS NOCHES' };
  }

  const greetingBanks = {
    'buenos-dias': {
      label: '☀️ Buenos días (Mañana 05–12h)',
      tags: '#buenosdias #motivacion #comunidad #reels',
      items: [
        { hook: '¡Buenos días! ¿Qué es lo primero que quieres lograr hoy?', reveal: 'No necesitas hacer 20 cosas: elige UNA sola prioridad y cúmplela antes del mediodía. Comenta tu meta de hoy y te respondemos con ánimo 🔥' },
        { hook: 'Buenos días 👋 ¿Empezaste el día con foco o apagando incendios?', reveal: 'Si sientes que la semana te pasa por encima, respira 1 minuto y ordena tus 3 tareas clave. Reacciona con ☀️ si hoy vas con todo.' },
        { hook: '¡Buen día! El error de las 9 AM que te roba toda la mañana', reveal: 'Abrir mensajes antes de definir tu objetivo del día te pone en modo reacción. ¿Te pasa seguido? Comenta "SÍ" y te compartimos nuestra rutina.' },
        { hook: 'Buenos días a los que hoy van a dar ese paso que vienen postergando', reveal: 'El momento perfecto no llega solo, se construye hoy con una decisión pequeña. Deja un 🚀 en comentarios si hoy es tu día.' },
        { hook: '¡Buenos días! ¿Qué problema quieres resolver esta semana en tu proyecto?', reveal: 'Cuéntanos en comentarios qué te tiene trabado hoy y te escribimos por mensaje directo para ayudarte a destrabarlo 💬' },
        { hook: 'Buen día ✨ Un recordatorio rápido antes de arrancar tu jornada', reveal: 'Un 1% mejor hoy vale más que un plan perfecto que nunca ejecutas. ¿Qué vas a mejorar hoy? Te leemos abajo 👇' },
        { hook: '¡Buenos días! ¿Café en mano y sin saber por dónde empezar hoy?', reveal: 'Regla simple de mañana: ataca primero lo que más impacto tiene en tus resultados. Comenta "FOCO" y te enviamos la plantilla diaria.' },
        { hook: 'Buenos días ☀️ ¿Qué te gustaría celebrar hoy cuando termine el día?', reveal: 'Visualizar tu victoria de hoy cambia por completo tu energía. Escríbela aquí abajo y volvemos a leerla esta noche 🙌' },
        { hook: '¡Buen día comunidad! Hoy te hago una pregunta directa', reveal: 'Si pudieras solucionar UNA sola cosa de tu negocio o rutina esta mañana, ¿cuál sería? Comenta y te escribimos para ayudarte.' },
        { hook: 'Buenos días ⚡ Hoy no compites con nadie, solo con tu versión de ayer', reveal: 'Da el primer paso aunque sea pequeño. Reacciona con 💪 si ya estás en movimiento y cuéntanos en qué trabajas hoy.' },
        { hook: '¡Buenos días! Antes de mirar el celular sin rumbo, mira esto', reveal: 'Tus primeros 30 minutos marcan el ritmo de todo el día. ¿Cuál es tu hábito infaltable de la mañana? Te leemos 👇' },
        { hook: 'Buen día 🌟 ¿Necesitas una mano para ordenar tus objetivos de hoy?', reveal: 'A veces solo falta una mirada externa para ver el camino claro. Comenta "AYUDA" y te contactamos hoy mismo por privado.' }
      ]
    },
    'buenas-tardes': {
      label: '🌤 Buenas tardes (Tarde 13–19h)',
      tags: '#buenastardes #productividad #comunidad #reels',
      items: [
        { hook: '¡Buenas tardes! Pausa de 10 segundos: ¿cómo viene tu día hasta ahora?', reveal: 'Si la mañana se desordenó, todavía tienes toda la tarde para darle la vuelta. Comenta del 1 al 10 cómo vas hoy 👇' },
        { hook: 'Buenas tardes 👋 ¿El bajón de las 3 PM ya te atrapó?', reveal: 'Cambia de tarea 15 minutos, toma agua y elige una acción rápida que puedas cerrar hoy. Reacciona con ⚡ si necesitabas este empujón.' },
        { hook: '¡Buenas tardes! ¿Ya tachaste tu tarea más importante del día?', reveal: 'Si todavía está pendiente, bloquea 25 minutos ahora mismo y ciérrala sin distracciones. Comenta "HECHO" cuando la termines 🔥' },
        { hook: 'Buenas tardes comunidad ☕ Momento de chequeo real', reveal: '¿Qué es lo que más tiempo te está consumiendo hoy sin darte resultados? Escríbelo abajo y te respondemos con una solución práctica.' },
        { hook: '¡Buenas tardes! Todavía estás a tiempo de salvar tu día', reveal: 'No esperes al lunes ni a mañana: una sola llamada, mensaje o publicación hoy puede cambiar tu semana. ¿Qué vas a hacer ahora? 👇' },
        { hook: 'Buenas tardes 🌤 Pregunta rápida para los que están trabajando a full', reveal: '¿Prefieres resolver lo difícil a la mañana o te inspiras más a la tarde? Vota en comentarios y cuéntanos tu horario pico 💬' },
        { hook: '¡Buenas tardes! Si hoy sientes que no avanzaste nada, escucha esto', reveal: 'Muchas veces el progreso real no se nota en un solo día, sino en la constancia de no abandonar. Deja un ❤️ si sigues firme.' },
        { hook: 'Buenas tardes 👋 ¿Te ayudamos a destrabar eso que dejaste pendiente?', reveal: 'Si hay algo en tu negocio o contenido que te frena esta tarde, comenta "QUIERO" y te escribimos por DM para verlo juntos.' },
        { hook: '¡Buenas tardes! El truco de media tarde para cerrar con resultados', reveal: 'De todas tus tareas abiertas, elige SOLO 2 para terminar antes de las 19h. ¿Cuáles son las tuyas? Te leemos abajo 👇' },
        { hook: 'Buenas tardes ✨ A mitad de jornada también se agradece lo logrado', reveal: 'Cuenta en comentarios una pequeña victoria que ya tuviste hoy. ¡Queremos celebrarla contigo! 🎉' },
        { hook: '¡Buenas tardes! ¿Cómo recargas energía cuando el día viene pesado?', reveal: 'Cada persona tiene su ritual de media tarde. Comparte el tuyo abajo para ayudar a alguien de la comunidad 🙌' },
        { hook: 'Buenas tardes 🚀 Antes de que termine el día laboral, haz esto', reveal: 'Contacta a 1 cliente o retoma 1 conversación importante. Comenta "LISTO" si aceptas el reto y te escribimos con más ideas.' }
      ]
    },
    'buenas-noches': {
      label: '🌙 Buenas noches (Noche 20–04h)',
      tags: '#buenasnoches #reflexion #descanso #reels',
      items: [
        { hook: '¡Buenas noches! Antes de dormir, suelta lo que no salió perfecto hoy', reveal: 'Hiciste lo mejor que pudiste con la energía que tenías. Comenta "GRACIAS" si hoy aprendiste algo valioso y descansa tranquilo 🌙' },
        { hook: 'Buenas noches ✨ ¿Cómo cerrarías tu día en una sola palabra?', reveal: 'A veces poner en palabras cómo nos sentimos libera toda la tensión acumulada. Te leemos en los comentarios 👇' },
        { hook: '¡Buenas noches! El hábito de 3 minutos que cambia tu mañana', reveal: 'Anota ahora tus 3 prioridades para mañana y cierra la mente para descansar de verdad. ¿Lo aplicas? Reacciona con 🌙 si lo vas a probar.' },
        { hook: 'Buenas noches a los que siguen pensando en sus metas a esta hora', reveal: 'Tu esfuerzo silencioso de hoy está construyendo el resultado de mañana. Comenta 🔥 si tienes un sueño grande en marcha.' },
        { hook: '¡Buenas noches! Pregunta honesta antes de apagar el teléfono', reveal: '¿Hoy estuviste más cerca de tus objetivos o sentiste que te faltó una estrategia clara? Comenta "GUÍA" y mañana te escribimos para ayudarte.' },
        { hook: 'Buenas noches 🌌 Descansar también es parte de crecer', reveal: 'Sin descanso no hay claridad ni creatividad. Deja las pantallas en unos minutos y recarga tu energía. ¿A qué hora sueles dormirte? 👇' },
        { hook: '¡Buenas noches comunidad! ¿Qué fue lo mejor que te pasó hoy?', reveal: 'Entrenar la mente para ver lo bueno antes de dormir transforma tu descanso. Cuéntanos tu momento del día abajo 💬' },
        { hook: 'Buenas noches 👋 Si hoy fue un día difícil, guarda este mensaje', reveal: 'Un mal día no borra todo lo que ya avanzaste. Mañana es una página nueva. Reacciona con ❤️ si necesitabas leer esto hoy.' },
        { hook: '¡Buenas noches! ¿Qué tema te gustaría que trabajemos mañana?', reveal: 'Estamos preparando contenido para ayudarte con tus dudas reales. Déjanos tu pregunta en comentarios y te contactamos ✨' },
        { hook: 'Buenas noches 🌙 El secreto de los que arrancan fuertes cada mañana', reveal: 'No improvisan al despertar: deciden la noche anterior cuál será su primer paso. ¿Cuál será el tuyo mañana? Te leemos 👇' },
        { hook: '¡Buenas noches! Cierra pendientes mentales y regálate calma', reveal: 'Lo que no se resolvió hoy puede esperar a mañana con cabeza fresca. Comenta "PAZ" si te unes a desconectar ahora 🙌' },
        { hook: 'Buenas noches ✨ Mañana puede ser el día que cambie tu semana', reveal: 'Si quieres arrancar mañana con ayuda personalizada para tu proyecto, comenta "MAÑANA" y te enviamos un mensaje directo.' }
      ]
    }
  };

  const themes = [
    {
      id: 'marketing', label: 'Marketing y Ventas', tags: '#marketing #ventas #negocios #reels',
      areas: ['ganchos en los primeros 3 segundos','mensajes que convierten en DM','ofertas irresistibles','contenido que trae clientes','prueba social real','páginas de venta','marca personal','seguimiento de leads','anuncios rentables','marketing para negocios locales'],
      angles: ['dejar de recibir solo likes y empezar a cerrar consultas','responder la objeción del precio sin bajar tu valor','transformar preguntas de clientes en reels virales','mostrar el antes y después real de tu servicio','pedir comentarios con palabra clave para abrir conversaciones','simplificar tu oferta para que se entienda en 5 segundos','activar clientes que ya te consultaron antes','diferenciarte de tu competencia sin competir por precio','crear una serie de 3 reels que eduque y venda','detectar por qué la gente ve tu video pero no escribe'],
      openers: ['¿Por qué tus videos tienen vistas pero NO ventas en {area}?','El error silencioso en {area} que te hace perder clientes hoy','Si haces {area}, cambia esto YA para {angle}','¿Te pasa que publicas sobre {area} y nadie comenta? Mira esto','La fórmula directa en {area} para {angle}','Deja de regalar atención en {area}: haz esto para {angle}','3 señales de que tu {area} necesita un cambio urgente','¿Cuánto dinero estás dejando en la mesa por descuidar {area}?','Probamos esto en {area} para {angle} y el cambio fue inmediato','La pregunta que multiplica respuestas en {area}']
    },
    {
      id: 'trading', label: 'Trading y Gestión de Riesgo', tags: '#trading #gestionderiesgo #psicotrading #mercados',
      areas: ['gestión del riesgo','control del stop loss','diario de trading','plan operativo','sobreoperar por ansiedad','racha de pérdidas','tamaño de lote','esperar confirmación','sesiones de alta liquidez','psicología del trader'],
      angles: ['definir tu pérdida máxima diaria antes de abrir el gráfico','evitar entrar por impulso cuando el precio ya se fue','detectar el error que repite tu diario de operaciones','proteger tu cuenta en una mala semana sin operar por revancha','saber exactamente cuándo NO operar y cerrar la pantalla','separar una regla probada de una corazonada','mantener la calma cuando una operación válida toca stop','construir consistencia paso a paso sin buscar golpes de suerte','revisar tus 10 últimas entradas con total honestidad','preparar tu rutina de pre-mercado en 10 minutos'],
      openers: ['¿Por qué una sola mala tarde borra toda tu semana en {area}?','El error #1 en {area} que quema cuentas nuevas cada día','Antes de abrir tu próxima operación, revisa esto de {area}','¿Te cuesta respetar tus reglas en {area}? Mira este ajuste','La regla de oro en {area} para {angle}','Lo que separa a un trader disciplinado en {area}: {angle}','¿Operas con plan o con emociones en {area}? Respóndete hoy','Deja de buscar indicadores mágicos y arregla tu {area}','El hábito de 5 minutos en {area} para {angle}','¿Cuál es tu mayor freno hoy con {area}?']
    },
    {
      id: 'dinero', label: 'Dinero Personal y Ahorro', tags: '#finanzaspersonales #ahorro #dinero #controlfinanciero',
      areas: ['presupuesto real','fugas de gastos hormiga','fondo de emergencia','metas de ahorro mensual','compras por impulso','suscripciones invisibles','salir de deudas','ingresos variables','ordenar tus cuentas','hábitos financieros'],
      angles: ['frenar fugas pequeñas que suman un sueldo al año','armar tu primer fondo de tranquilidad sin ahogarte','aplicar la regla de las 24 horas antes de comprar','organizar ingresos irregulares sin estrés a fin de mes','priorizar qué deuda atacar primero para respirar mejor','detectar en 5 minutos en qué se te va el dinero','separar tu ahorro apenas cobras y no al final','crear un plan mensual realista en menos de 10 minutos','hablar de dinero sin culpa y con números claros','recuperar el control de tu tarjeta este mismo mes'],
      openers: ['¿Sientes que trabajas todo el mes y el dinero desaparece en {area}?','El fallo cotidiano en {area} que te impide ahorrar','Haz esta prueba hoy en {area} para {angle}','¿Por qué nunca alcanza? Revisa YA tu {area}','El método simple en {area} para {angle}','3 preguntas incómodas sobre tu {area} que te ordenan hoy','Antes de pasar la tarjeta, recuerda esto de {area}','Cómo empezar a ordenar tu {area} sin fórmulas mágicas','¿Cuánto podrías ahorrar este mes ajustando tu {area}?','El primer paso concreto en {area} para {angle}']
    },
    {
      id: 'ia', label: 'IA y Automatización', tags: '#inteligenciaartificial #automatizacion #negocios #ia',
      areas: ['prompts que sí funcionan','automatizar respuestas y leads','crear contenido en minutos','asistentes para tu negocio','resúmenes y análisis con IA','ahorrar horas operativas','flujos automáticos sin código','atención al cliente 24/7','revisión humana de IA','sistemas de productividad'],
      angles: ['ahorrar 10 horas a la semana automatizando tareas repetitivas','responder consultas en segundos sin perder el toque humano','armar un sistema de contenido que produzca un mes en 1 hora','escribir prompts con contexto para que la IA no suene robótica','conectar tus formularios y mensajes para no perder ningún lead','detectar qué tareas conviene delegar a la IA hoy mismo','evitar los errores típicos al usar IA sin supervisión','crear plantillas reutilizables para todo tu equipo','ordenar tu operación diaria con herramientas gratuitas','empezar a automatizar sin saber programar'],
      openers: ['¿Sigues haciendo esto a mano cuando la IA lo resuelve en {area}?','El error que hace que tus resultados en {area} suenen genéricos','Cómo usar {area} hoy para {angle}','¿Cuántas horas pierdes por semana por no aplicar {area}?','El flujo práctico de {area} para {angle}','Si tienes negocio, necesitas dominar {area} este año','Deja de usar prompts sueltos: aplica esto en {area}','Lo que nadie te explica al empezar con {area}','¿Qué tarea de tu negocio te gustaría automatizar en {area}?','La ventaja real de {area} para {angle}']
    },
    {
      id: 'emprendimiento', label: 'Emprendimiento y Negocios', tags: '#emprender #negocios #clientes #crecimiento',
      areas: ['conseguir clientes constantes','cobrar lo que vale tu trabajo','validar antes de invertir','atención post-venta','delegar tareas clave','diferenciar tu propuesta','cerrar presupuestos','procesos ordenados','errores al escalar','fidelizar compradores'],
      angles: ['dejar de depender solo del boca en boca para vender','presentar tus precios con seguridad sin miedo al "está caro"','detectar qué frena a tus clientes antes de comprarte','convertir un cliente contento en 3 referidos nuevos','ordenar tus procesos para no ser esclavo de tu negocio','validar una idea en 7 días con clientes reales','mejorar tu seguimiento para recuperar presupuestos fríos','poner límites claros y trabajar con mejores clientes','medir rentabilidad real y no solo facturación','construir un sistema predecible de consultas semanales'],
      openers: ['¿Trabajas 12 horas al día y tu negocio no despega en {area}?','La verdad incómoda sobre {area} que frena a muchos emprendedores','Si quieres crecer este mes, arregla tu {area} para {angle}','¿Por qué tus clientes piden precio y desaparecen en {area}?','El ajuste simple en {area} para {angle}','3 errores caros en {area} que puedes evitar hoy mismo','Cómo pasar de apagar incendios a dominar {area}','¿Qué es lo que más te cuesta hoy en {area}?','La decisión que cambia el juego en {area}: {angle}','No necesitas más horas, necesitas mejor {area}']
    },
    {
      id: 'productividad', label: 'Productividad y Hábitos', tags: '#productividad #habitos #enfoque #organizacion',
      areas: ['planificación semanal','bloques de foco profundo','cortar distracciones','dejar de procrastinar','energía diaria','prioridades reales','cierre del día','rutina de mañana','reuniones útiles','constancia sin agotarte'],
      angles: ['terminar lo importante antes del mediodía sin estrés','vencer la procrastinación con la regla de los 2 minutos','recuperar 2 horas al día eliminando interrupciones','elegir máximo 3 prioridades diarias y cumplirlas','diseñar un entorno que haga fácil enfocarte','evitar el agotamiento trabajando con bloques claros','convertir metas grandes en pasos pequeños diarios','cerrar tu jornada sin llevarte pendientes a la cama','retomar el ritmo rápido después de un mal día','sostener la disciplina incluso cuando no hay motivación'],
      openers: ['¿Terminas el día agotado pero sintiendo que no avanzaste en {area}?','El ladrón silencioso de tu tiempo en {area}','Aplica esta regla de {area} para {angle}','¿Por qué postergas lo más importante? Mira tu {area}','El cambio de 5 minutos en {area} para {angle}','Deja de llenar listas infinitas: usa {area} para {angle}','La diferencia entre estar ocupado y avanzar en {area}','¿Qué hábito de {area} te cuesta más sostener hoy?','Cómo recuperar el foco hoy mismo con {area}','El método realista en {area} para {angle}']
    },
    {
      id: 'creadores', label: 'Creación de Contenido y Redes', tags: '#creadores #reels #instagram #tiktok',
      areas: ['hooks que frenan el scroll','retención en reels','llamados a la acción','grabar con celular','edición dinámica','series de contenido','subtítulos legibles','constancia sin quemarte','crecer con cuentas chicas','monetizar tu audiencia'],
      angles: ['atrapar la atención en los primeros 2 segundos del video','hacer preguntas que disparen comentarios reales','grabar 10 reels en una sola tarde por lotes','usar transiciones y sonidos para mantener la retención alta','convertir seguidores silenciosos en clientes que escriben','reciclar tus mejores ideas sin quedarte sin temas','hablar directo a cámara con naturalidad y seguridad','diseñar portadas y textos que se lean al instante','detectar qué formato te trae más seguidores calificados','publicar con estrategia en vez de improvisar cada día'],
      openers: ['¿Subes reels con esfuerzo y se quedan en 200 vistas por {area}?','El cambio en {area} que duplica tu retención desde hoy','Si creas contenido, domina {area} para {angle}','¿Nadie comenta tus videos? Revisa tu {area}','El truco simple en {area} para {angle}','Deja de copiar tendencias vacías y mejora tu {area}','3 fallos rápidos en {area} que matan el alcance','¿Qué es lo que más te frena al publicar sobre {area}?','Cómo hacer que tu audiencia responda usando {area}','La estructura probada en {area} para {angle}']
    },
    {
      id: 'finanzas', label: 'Educación Financiera', tags: '#educacionfinanciera #finanzas #inversiones #dinero',
      areas: ['interés compuesto','protegerte de la inflación','diversificación inteligente','liquidez disponible','riesgo y retorno','costos y comisiones ocultas','horizonte a largo plazo','detectar estafas financieras','planificación patrimonial','entender tus números'],
      angles: ['entender cómo el tiempo multiplica el ahorro constante','no dejar tu dinero quieto perdiendo poder de compra','identificar señales claras de promesas financieras falsas','evaluar riesgo antes de tomar cualquier decisión','comparar opciones con criterios simples y objetivos','calcular cuánto te cuesta una comisión a largo plazo','construir una base sólida antes de buscar complejidad','hacer las preguntas correctas antes de contratar un servicio','separar educación financiera real del ruido en redes','dar tu primer paso ordenado sin miedo a equivocarte'],
      openers: ['Lo que nadie te enseñó en la escuela sobre {area}','¿Estás perdiendo poder adquisitivo por ignorar {area}?','Entiende {area} en 20 segundos para {angle}','La alerta roja en {area} que debes conocer antes de decidir','Finanzas claras: cómo usar {area} para {angle}','¿Cuál es tu mayor duda hoy sobre {area}?','El mito más caro sobre {area} desmentido con lógica','Antes de mover tu dinero, revisa esto de {area}','Cómo empezar a dominar {area} sin jerga complicada','Un dato clave de {area} para {angle}']
    },
    {
      id: 'psicologia', label: 'Psicología y Mentalidad', tags: '#psicologia #habitos #mentalidad #bienestar',
      areas: ['límites saludables','vencer el miedo al qué dirán','salir del estancamiento','autoconfianza real','manejar la ansiedad diaria','constancia emocional','diálogo interno','dejar el perfeccionismo','tomar decisiones difíciles','descanso mental'],
      angles: ['actuar incluso con miedo en vez de esperar sentirte listo','poner un límite claro sin sentir culpa después','cortar la sobreexigencia que te paraliza','reemplazar la autocrítica dura por acción compasiva','recuperar calma en 60 segundos cuando la mente se acelera','dejar de postergar por querer que todo salga perfecto','rodearte de hábitos que cuiden tu paz mental','soltar lo que no controlas y enfocarte en tu siguiente paso','escuchar qué te está pidiendo tu cuerpo y tu mente','construir confianza cumpliendo promesas pequeñas contigo'],
      openers: ['¿Te pasa que sabes qué hacer pero algo te frena en {area}?','El patrón invisible en {area} que drena tu energía','Guarda este recordatorio de {area} para {angle}','¿Por qué nos cuesta tanto {area}? La respuesta te sorprenderá','Un cambio mental simple en {area} para {angle}','Si hoy te sientes saturado, empieza por {area}','La pregunta honesta sobre {area} que necesitas hacerte hoy','Cómo cuidar tu {area} en medio del ruido diario','¿Con cuál de estos retos de {area} te identificas más?','No es falta de capacidad, es trabajar tu {area}']
    },
    {
      id: 'tendencias', label: 'Tendencias Virales 2026', tags: '#tendencias2026 #viral #reels #estrategia',
      areas: ['contenido crudo y humano','detrás de escena real','respuestas a comentarios en video','mini-historias de 10 segundos','retos con la comunidad','comparativas antes y después','opiniones honestas de nicho','tutoriales ultra directos','recap semanal del negocio','preguntas polémicas sanas'],
      angles: ['conectar con tu audiencia mostrando el proceso sin filtros','convertir una duda de comentarios en tu próximo video viral','hacer que la gente elija entre A o B y dispare el algoritmo','contar una lección real en menos de 15 segundos','invitar a la comunidad a opinar y generar debate real','mostrar lo que pasa detrás de tu marca cada día','adaptar un formato viral directamente a tu rubro','generar cercanía real en vez de sonar como un anuncio frío','crear una serie que la gente espere cada semana','pedir reacciones para enviar recursos exclusivos por DM'],
      openers: ['El formato de {area} que está disparando comentarios ahora','¿Ya probaste {area} para {angle}?','Por qué {area} funciona mejor que los videos súper editados','Cómo adaptar {area} a tu marca hoy para {angle}','La tendencia de {area} que convierte vistas en conversaciones','Deja de hacer anuncios aburridos y usa {area}','¿A o B? Así puedes usar {area} para activar tu comunidad','El giro humano en {area} para {angle}','Si quieres más alcance esta semana, prueba {area}','¿Qué opinas de {area}? Te leemos abajo']
    },
    {
      id: 'estetica', label: 'Estética, Belleza y Cuidado', tags: '#estetica #belleza #skincare #turnos',
      areas: ['rutina de skincare real','resultados antes y después','cuidados post-tratamiento','mitos de belleza','elección del tratamiento ideal','errores comunes en casa','piel luminosa todo el año','cuidado capilar y facial','turnos y asesoramiento','autoestima y bienestar'],
      angles: ['elegir el tratamiento adecuado para tu tipo de piel sin gastar de más','evitar el error casero que irrita o apaga tu piel','ver cambios reales desde las primeras sesiones','cuidar tu resultado en casa para que dure el doble','resolver dudas frecuentes antes de agendar tu primera cita','saber qué ingredientes sí funcionan para ti','dedicarte un momento real de autocuidado esta semana','desmentir un mito viral que puede dañar tu piel','mostrar el proceso relajante y seguro de cada sesión','recibir una evaluación personalizada por mensaje directo'],
      openers: ['¿Sigues cometiendo este error en {area} sin darte cuenta?','Lo que nadie te cuenta antes de elegir {area}','¿Quieres mejorar tu {area}? Haz esto para {angle}','El secreto profesional en {area} para {angle}','¿Te gustaría saber qué necesita tu piel en {area}?','Antes de comprar otro producto para {area}, mira esto','Resultado real en {area}: cómo lograr {angle}','3 señales de que necesitas renovar tu {area} hoy','¿Cuál es tu mayor duda sobre {area}? Te asesoramos','El cambio que notas cuando haces bien tu {area}']
    },
    {
      id: 'gastronomia', label: 'Gastronomía y Locales', tags: '#gastronomia #comida #foodlovers #restaurante',
      areas: ['platos estrella de la casa','detrás de cocina en vivo','maridajes y promos','ingredientes frescos del día','postres irresistibles','experiencia en el local','pedidos y delivery rápido','menú de temporada','secretos del chef','salidas con amigos o pareja'],
      angles: ['elegir tu próximo plato favorito solo con verlo','tentarte a probar nuestra especialidad de esta semana','descubrir el detalle artesanal detrás de cada preparación','etiquetar a la persona con la que vendrías a probarlo','aprovechar el menú especial antes de que se agote','conocer nuestro proceso fresco de cocina cada día','decidir dónde comer hoy sin dar mil vueltas','pedir por mensaje y recibirlo caliente en minutos','participar votando el próximo sabor de la carta','reservar tu mesa fácil para este fin de semana'],
      openers: ['¿Con quién compartirías esto hoy? Mira nuestro {area}','Lo que pasa en nuestra cocina con {area} te va a tentar','¿Antojo real hoy? Descubre {area} para {angle}','El secreto mejor guardado de nuestro {area}','Vota abajo: ¿cuál es tu favorito en {area}?','Si amas comer bien, no puedes perderte {area}','Así preparamos {area} cada día para {angle}','¿Plan para hoy? Resuélvelo con nuestro {area}','Etiqueta a quien te debe una salida por {area}','¿Probaste ya {area}? Cuéntanos qué te pareció']
    },
    {
      id: 'fitness', label: 'Salud, Fitness y Entrenamiento', tags: '#fitness #entrenamiento #salud #habitos',
      areas: ['entrenar con poco tiempo','técnica correcta sin lesiones','alimentación sostenible','constancia semanal','ganar fuerza y energía','bajar grasa sin dietas extremas','recuperación y descanso','empezar desde cero','motivación real','planes personalizados'],
      angles: ['lograr resultados visibles entrenando solo 30 minutos','corregir un error de postura que frena tu progreso','comer rico y ordenado sin prohibiciones imposibles','sostener tu rutina aunque tengas semanas ocupadas','recuperar energía física y mental desde la primera semana','evitar el efecto rebote con hábitos que sí disfrutas','dar tu primer paso hoy sin miedo al gimnasio','medir tu avance real más allá de la balanza','combinar fuerza y descanso para transformarte mejor','recibir un plan adaptado a tu nivel y horarios'],
      openers: ['¿Entrenas fuerte pero no ves cambios en {area}? Mira esto','El error en {area} que frena tus resultados cada semana','Cómo mejorar tu {area} hoy para {angle}','¿Te cuesta mantener la constancia en {area}?','3 ajustes simples en {area} para {angle}','No necesitas vivir en el gimnasio: aplica esto en {area}','¿Cuál es tu objetivo principal hoy en {area}?','Deja las dietas imposibles y enfócate en {area}','Si empiezas hoy con {area}, esto cambia en 30 días','¿Quieres que te ayudemos a armar tu {area}?']
    },
    {
      id: 'inmobiliaria', label: 'Inmobiliaria y Propiedades', tags: '#inmobiliaria #propiedades #inversion #hogar',
      areas: ['comprar tu primera propiedad','vender más rápido y mejor','invertir en ladrillos','errores al alquilar','valoración real de mercado','oportunidades de zona','recorridos y detalles clave','negociación segura','documentación sin sorpresas','asesoramiento personalizado'],
      angles: ['evitar errores legales o de precio antes de firmar','identificar propiedades con mayor potencial de valorización','preparar tu inmueble para atraer compradores calificados','comparar zonas y rentabilidad con datos reales','dar el paso a tu nuevo hogar con acompañamiento claro','saber exactamente qué revisar en una visita presencial','negociar mejores condiciones con información real','vender tu propiedad sin malvenderla ni esperar meses','resolver todas tus dudas sobre créditos o financiación','recibir opciones filtradas según tu presupuesto por DM'],
      openers: ['Antes de comprar o alquilar, revisa esto sobre {area}','El error más costoso en {area} que pocos ven a tiempo','¿Buscas avanzar en {area}? Aplica esto para {angle}','3 puntos clave en {area} que definen una buena decisión','Lo que miran los expertos en {area} antes de cerrar','¿Estás pensando en {area} este año? Mira este consejo','Cómo lograr {angle} en {area} sin dolores de cabeza','¿Qué es lo que más valoras hoy en {area}?','No decidas a ciegas en {area}: revisa este filtro','¿Quieres ver opciones reales en {area}? Escríbenos']
    }
  ];

  const revealForms = [
    'Empieza por {angle}. ¿Te pasa esto seguido? Comenta "QUIERO" y te escribimos por privado para ayudarte.',
    'La clave está en {angle}. Reacciona con 🔥 si te identificas y te enviamos la guía paso a paso por DM.',
    'Aplica hoy {angle} y nota la diferencia en {area}. ¿Cuál es tu mayor traba hoy? Te leemos abajo 👇',
    'Muchos fallan en {area} por no {angle}. Comenta "AYUDA" y nuestro equipo te contacta para verlo contigo.',
    'Paso práctico: {angle}. Guarda este reel y responde "SÍ" en comentarios si quieres que te ayudemos a implementarlo.',
    'Cambia el enfoque en {area}: {angle}. ¿Lo aplicarías esta semana? Cuéntanos en comentarios y te respondemos 💬',
    'El resultado llega cuando logras {angle}. Reacciona con ❤️ o comenta "INFO" y te escribimos directo para asesorarte.',
    'Antes de rendirte con {area}, prueba {angle}. ¿Qué parte te cuesta más? Déjala abajo y te ayudamos gratis.',
    'Resumen directo: {angle}. Comparte este video con quien lo necesite y comenta "LISTO" si quieres una mano personalizada.',
    'Si quieres destrabar {area}, enfócate en {angle}. Escribe "YO" en los comentarios y te contactamos hoy mismo 🚀',
    'La diferencia real en {area} es {angle}. ¿A ti qué te ha funcionado mejor? Debatamos abajo 👇',
    'No lo hagas solo: empieza por {angle}. Comenta "QUIERO AYUDA" y te mandamos un mensaje directo con el plan.'
  ];

  const fill = (s, area, angle) => s.replaceAll('{area}', area).replaceAll('{angle}', angle);
  const all = [];

  for (const theme of themes) {
    let n = 0;
    for (const area of theme.areas) {
      for (const angle of theme.angles) {
        const opening = theme.openers[n % theme.openers.length];
        const reveal = fill(revealForms[(n + Math.floor(n / theme.areas.length)) % revealForms.length], area, angle);
        all.push({
          id: `${theme.id}-${String(n + 1).padStart(3, '0')}`,
          topicId: theme.id,
          topic: theme.label,
          badge: theme.label.toUpperCase().slice(0, 22),
          hook: fill(opening, area, angle),
          reveal,
          description: `${fill(opening, area, angle)} — ${reveal}`,
          hashtags: theme.tags
        });
        n++;
      }
    }
  }

  for (const [slotId, bank] of Object.entries(greetingBanks)) {
    bank.items.forEach((item, idx) => {
      all.push({
        id: `${slotId}-${String(idx + 1).padStart(3, '0')}`,
        topicId: slotId,
        topic: bank.label,
        badge: slotId === 'buenos-dias' ? 'BUENOS DÍAS' : slotId === 'buenas-tardes' ? 'BUENAS TARDES' : 'BUENAS NOCHES',
        hook: item.hook,
        reveal: item.reveal,
        description: `${item.hook} ${item.reveal}`,
        hashtags: bank.tags
      });
    });
  }

  /* ── Guiones v2: fórmulas de gancho distintas + formas de interacción variadas ──
     Cada guion combina una fórmula de gancho (error, mito, POV, lista…) con un cierre
     que invita a interactuar de una manera diferente (votar, guardar, etiquetar, contar su caso…). */
  const hookFrameworks = [
    ['error', 'El error en {area} que casi nadie nota'],
    ['pregunta', '¿Te pasa esto con {area}? Mirá hasta el final'],
    ['mito', 'Mito o verdad: en {area} hacer más es mejor'],
    ['lista', '3 señales de que tu {area} necesita un ajuste'],
    ['pov', 'POV: por fin entendés cómo {angle}'],
    ['contraintuitivo', 'Dejá de hacer más en {area}. Hacé esto'],
    ['antes-despues', 'Antes y después de {angle}'],
    ['secreto', 'Lo que nadie te dice sobre {area}'],
    ['historia', 'Nos preguntaron cómo {angle}. Esto respondimos'],
    ['comparacion', '{area}: ¿rápido o bien hecho? Elegí'],
    ['tutorial', 'Cómo {angle} en 3 pasos'],
    ['detras', 'Detrás de escena: así trabajamos {area}']
  ];
  const valueLines = [
    'La clave: {angle}.',
    'Empezá por {angle}; es lo que más rápido se nota.',
    'Lo que cambia todo es {angle}, no hacer más cosas.',
    'Paso 1: mirá qué te frena. Paso 2: {angle}. Paso 3: medí y ajustá.',
    'No es suerte: es {angle} con constancia.',
    'Si tuvieras que elegir una sola cosa: {angle}.'
  ];
  const interactionCloses = [
    ['palabra-clave', 'Comentá "QUIERO" y te pasamos la guía por mensaje.'],
    ['encuesta', '¿Te pasa? Respondé 1 si sí o 2 si no 👇'],
    ['guardar', 'Guardalo para tenerlo a mano cuando lo necesites.'],
    ['etiquetar', 'Etiquetá a esa persona que tiene que ver esto.'],
    ['opinion', '¿Estás de acuerdo? Te leemos en los comentarios.'],
    ['completar', 'Completá la frase: "Lo que más me cuesta es…"'],
    ['experiencia', '¿Te pasó alguna vez? Contanos abajo.'],
    ['reto', 'Probalo esta semana y contanos cómo te fue.'],
    ['dm', 'Escribinos "INFO" por mensaje y te respondemos hoy.'],
    ['adivinar', '¿Cuál creés que es el paso más importante? Lo decimos en los comentarios.']
  ];
  for (const theme of themes) {
    if (!Array.isArray(theme.areas) || !Array.isArray(theme.angles)) continue;
    let n = 0;
    theme.areas.forEach((area, ai) => {
      theme.angles.forEach((angle, gi) => {
        // Recorrido en diagonal: cada combinación usa otra fórmula y otro cierre
        const [fwId, fwText] = hookFrameworks[(ai * 5 + gi * 7) % hookFrameworks.length];
        const [ctaId, ctaText] = interactionCloses[(ai * 3 + gi * 5 + 1) % interactionCloses.length];
        const value = fill(valueLines[(ai + gi * 2) % valueLines.length], area, angle);
        let hook = fill(fwText, area, angle);
        let fwUsed = fwId;
        if (hook.length > 64) {
          // Ganchos largos no se leen en 2 segundos: usar una fórmula basada en el área
          const alt = hookFrameworks.filter(([, t]) => !t.includes('{angle}'));
          const [altId, altText] = alt[(ai + gi) % alt.length];
          hook = fill(altText, area, angle);
          fwUsed = altId;
        }
        const reveal = `${value} ${ctaText}`;
        all.push({
          id: `${theme.id}-v2-${String(++n).padStart(3, '0')}`,
          topicId: theme.id,
          topic: theme.label,
          badge: theme.label.toUpperCase().slice(0, 22),
          hook: hook.charAt(0).toUpperCase() + hook.slice(1),
          reveal,
          description: `${hook}\n\n${value}\n\n${ctaText}`,
          hashtags: theme.tags,
          framework: fwUsed,
          interaction: ctaId,
          v2: true
        });
      });
    });
  }

  /* Selección variada: prioriza guiones v2 y evita repetir fórmula o cierre seguidos. */
  function diversePick(pool, n) {
    const v2 = shuffled(pool.filter(x => x.v2));
    const rest = shuffled(pool.filter(x => !x.v2));
    const candidates = [...v2, ...rest];
    const chosen = [];
    const usedFw = new Map(), usedCta = new Map();
    while (chosen.length < n && candidates.length) {
      let bestIdx = 0, bestScore = Infinity;
      for (let i = 0; i < Math.min(candidates.length, 60); i++) {
        const c = candidates[i];
        const score = (usedFw.get(c.framework || 'clasico') || 0) * 3 + (usedCta.get(c.interaction || 'clasico') || 0) * 2 + (c.v2 ? 0 : 1.5);
        if (score < bestScore) { bestScore = score; bestIdx = i; if (score === 0) break; }
      }
      const [c] = candidates.splice(bestIdx, 1);
      chosen.push(c);
      usedFw.set(c.framework || 'clasico', (usedFw.get(c.framework || 'clasico') || 0) + 1);
      usedCta.set(c.interaction || 'clasico', (usedCta.get(c.interaction || 'clasico') || 0) + 1);
    }
    return chosen;
  }

  function shuffled(items) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function resolveTopicForClient(meta = {}) {
    const haystack = `${meta.topic || ''} ${meta.niche || ''} ${meta.industry || ''} ${meta.rubro || ''} ${meta.name || ''} ${meta.handle || ''} ${meta.description || ''}`.toLowerCase();
    if (!haystack.trim()) return 'marketing';
    const rules = [
      [/trad|forex|cripto|crypto|bolsa|broker|futuros|nasdaq|btc/, 'trading'],
      [/estet|bellez|skin|uñas|nail|peluq|salon|spa|makeup|maquill|depil|lash|cejas|beauty/, 'estetica'],
      [/gastro|restaur|cafe|café|pizza|burger|comida|food|bar|pastel|panader|sushi|cocina/, 'gastronomia'],
      [/fit|gym|entren|nutri|salud|pilates|yoga|crossfit|deport|coach/, 'fitness'],
      [/inmob|propied|real estate|alquil|casa|depto|arquitect|construct/, 'inmobiliaria'],
      [/ia\b|inteligencia|automat|bot|software|tech|saas|app|digital/, 'ia'],
      [/finanz|ahorr|invers|contab|impuest|econom/, 'finanzas'],
      [/dinero|presup|deuda|sueldo/, 'dinero'],
      [/psicol|terap|mental|bienestar|mindset|coach/, 'psicologia'],
      [/creador|reel|tiktok|youtube|podcast|influenc/, 'creadores'],
      [/productiv|habit|tiemp|organiz/, 'productividad'],
      [/emprend|negoci|pyme|tienda|comercio|local|venta/, 'emprendimiento'],
      [/market|agencia|publicidad|redes|social/, 'marketing']
    ];
    for (const [re, id] of rules) {
      if (re.test(haystack)) return id;
    }
    return 'marketing';
  }

  const CUSTOM_DB_KEY = 'reels-factory-custom-csv-db-v1';
  let customLists = [];

  function loadCustomLists() {
    try {
      const saved = JSON.parse(localStorage.getItem(CUSTOM_DB_KEY) || '[]');
      if (Array.isArray(saved)) {
        customLists = saved
          .filter(l => l && l.id && l.label && Array.isArray(l.items) && l.items.length)
          .map(l => ({
            id: String(l.id),
            label: String(l.label),
            createdAt: l.createdAt || new Date().toISOString(),
            items: l.items.map((item, idx) => ({
              id: String(item.id || `${l.id}-${String(idx + 1).padStart(3, '0')}`),
              topicId: String(l.id),
              topic: String(l.label),
              badge: String(item.badge || l.label.toUpperCase().slice(0, 22)),
              hook: String(item.hook || ''),
              reveal: String(item.reveal || ''),
              description: String(item.description || ''),
              hashtags: String(item.hashtags || '')
            })).filter(x => x.hook.trim())
          }))
          .filter(l => l.items.length > 0);
      }
    } catch (_) {
      customLists = [];
    }
  }

  function persistCustomLists() {
    try {
      localStorage.setItem(CUSTOM_DB_KEY, JSON.stringify(customLists));
    } catch (_) {}
  }

  loadCustomLists();

  // 50 guiones optimizados para Diseños KS+ (placas, carruseles, historias y reels visuales)
  const ksDesignBank = {
    id: 'ks-disenos',
    label: '✦ Diseños KS+ (50 guiones)',
    tags: '#marketingdigital #emprendedores #contenido #diseñoks',
    items: [
      { badge: 'SERVICIOS', hook: 'Tu negocio merece crecer', reveal: 'Potenciamos tu presencia digital con estrategia, diseño y contenido que convierte.' },
      { badge: 'TIPS', hook: '3 claves para vender más', reveal: '1. Gancho claro en 2 segundos · 2. Oferta simple · 3. Llamado a la acción directo.' },
      { badge: 'NUEVO', hook: 'Dejá de publicar sin rumbo', reveal: 'Armamos tu sistema de contenido mensual para atraer clientes todos los días.' },
      { badge: 'CLAVE', hook: 'No te falta alcance, te falta claridad', reveal: 'Si tu cliente no entiende qué vendés en 5 segundos, pasa de largo.' },
      { badge: 'PROMO', hook: 'Cupos abiertos este mes', reveal: 'Reservá tu lugar hoy y llevate auditoría inicial de tu perfil sin cargo.' },
      { badge: 'ERROR', hook: 'El fallo que frena tus consultas', reveal: 'Subir solo fotos de producto sin mostrar el problema real que resolvés.' },
      { badge: 'GUÍA', hook: 'Cómo destacar frente a tu competencia', reveal: 'Mostrá tu proceso, respondé dudas reales y usá prueba social auténtica.' },
      { badge: 'CTA', hook: '¿Querés más clientes por Instagram?', reveal: 'Escribinos "QUIERO" por mensaje directo y revisamos tu cuenta juntos.' },
      { badge: 'FRASE', hook: 'Creá, conectá y crecé', reveal: 'La constancia con buena estética construye la confianza antes de la primera venta.' },
      { badge: 'AUTORIDAD', hook: 'Elegí calidad antes que improvisar', reveal: 'Tu imagen digital es la primera impresión de tu marca. Hacela inolvidable.' },
      { badge: 'ANTES/DESPUÉS', hook: 'De perfil invisible a marca que vende', reveal: 'Ordenamos tu biografía, tus destacados y tu estética visual en una semana.' },
      { badge: 'TIPS', hook: 'Checklist antes de publicar', reveal: 'Título corto · Beneficio claro · Diseño limpio · CTA concreto al final.' },
      { badge: 'OFERTA', hook: 'Pack completo para tu marca', reveal: 'Reels, placas de feed e historias listas para publicar sin perder horas editando.' },
      { badge: 'SECRETO', hook: 'Lo que sí miran antes de comprarte', reveal: 'Tu coherencia visual, tus respuestas en comentarios y qué tan fácil es contactarte.' },
      { badge: 'COMUNIDAD', hook: 'Guardá este diseño para hoy', reveal: 'Usalo de referencia cuando quieras armar una placa limpia que frene el scroll.' },
      { badge: 'SERVICIOS', hook: 'Diseño web que convierte visitas', reveal: 'Landing pages rápidas, claras y pensadas para llevar clientes directo a tu WhatsApp.' },
      { badge: 'SERVICIOS', hook: 'Tu tienda online abierta 24/7', reveal: 'Catalogo ordenado, pagos integrados y experiencia móvil impecable.' },
      { badge: 'SERVICIOS', hook: 'Community Manager para tu negocio', reveal: 'Vos atendés tu negocio, nosotros nos encargamos de que tu marca brille cada día.' },
      { badge: 'ERROR', hook: 'Bajar el precio no es la solución', reveal: 'Cuando comunicás mejor tu valor, dejás de competir por ser el más barato.' },
      { badge: 'TIPS', hook: 'Menos texto, más impacto', reveal: 'Dejá respirar el diseño: una idea fuerte por lámina siempre rinde el doble.' },
      { badge: 'CLAVE', hook: 'El primer segundo define todo', reveal: 'Usá tipografía protagonista y contraste alto para detener el dedo al instante.' },
      { badge: 'HISTORIA', hook: 'Así duplicamos las consultas reales', reveal: 'Cambiamos publicaciones genéricas por respuestas directas a dudas de clientes.' },
      { badge: 'RETO', hook: 'Probá esto en tu próximo carrusel', reveal: 'Portada con pregunta directa, 3 láminas de valor real y cierre con palabra clave.' },
      { badge: 'DM', hook: 'Hablemos de tu próximo proyecto', reveal: 'Mandanos un mensaje con tu rubro y te mostramos ideas concretas para tu marca.' },
      { badge: 'GRACIAS', hook: 'Gracias por ser parte', reveal: 'Cada mensaje, consulta y proyecto compartido nos impulsa a seguir creando juntos.' },
      { badge: 'MITO', hook: 'No necesitás 100 mil seguidores', reveal: 'Necesitás 100 personas correctas que confíen en lo que hacés y te escriban.' },
      { badge: 'TIPS', hook: 'Cómo usar tus historias para vender', reveal: 'Mostrá el detrás de escena, sumá encuesta simple y cerrá con link o DM.' },
      { badge: 'ESTRATEGIA', hook: 'Contenido que educa y vende', reveal: 'Resolvé una duda chica gratis y el cliente te va a elegir para resolver el problema grande.' },
      { badge: 'NUEVO', hook: 'Renová la estética de tu feed', reveal: 'Paleta coherente, tipografías legibles y piezas pensadas para cada formato.' },
      { badge: 'CLAVE', hook: 'No vendas características, vendé alivio', reveal: 'Contale a tu cliente cuánto tiempo, estrés o dinero se ahorra al elegirte.' },
      { badge: 'ERROR', hook: 'Publicar una vez al mes no alcanza', reveal: 'Sin presencia constante tu audiencia se olvida. Planificá por lotes y ganá tiempo.' },
      { badge: 'GUÍA', hook: '3 formatos que hoy funcionan mejor', reveal: 'Reels cortos con gancho · Carruseles guardables · Historias cercanas de día a día.' },
      { badge: 'CTA', hook: 'Comentá "DISEÑO" y te ayudamos', reveal: 'Te enviamos por privado una propuesta adaptada a la identidad de tu negocio.' },
      { badge: 'FRASE', hook: 'Lo simple bien hecho siempre gana', reveal: 'No compliques tu mensaje: decí exactamente qué hacés, para quién y cómo empezar.' },
      { badge: 'BENEFICIOS', hook: '¿Por qué trabajar con agencia?', reveal: 'Ahorrás horas · Mantenés calidad constante · Medís lo que realmente funciona.' },
      { badge: 'TIPS', hook: 'Cuidá la lectura en celular', reveal: 'Si no se lee en un segundo sin hacer zoom, achicá el texto o subí el contraste.' },
      { badge: 'AUTORIDAD', hook: 'Tu marca merece verse profesional', reveal: 'Un diseño cuidado transmite confianza inmediata incluso antes de hablar con vos.' },
      { badge: 'OFERTA', hook: 'Lanzá tu campaña este mes', reveal: 'Piezas listas para pauta y orgánico con identidad visual consistente.' },
      { badge: 'SECRETO', hook: 'El detalle que multiplica guardados', reveal: 'Resumí tu consejo en 3 puntos numerados fáciles de releer después.' },
      { badge: 'COMUNIDAD', hook: '¿Qué te frena hoy en redes?', reveal: 'Elegí: 1) Falta de tiempo · 2) Qué publicar · 3) Diseño. Respondé abajo 👇' },
      { badge: 'ANTES/DESPUÉS', hook: 'De ideas sueltas a calendario claro', reveal: 'Organizamos tus pilares de contenido para que cada semana tenga un objetivo.' },
      { badge: 'SERVICIOS', hook: 'Automatizá tus respuestas sin perder calidez', reveal: 'Atendé consultas al instante y derivá cada lead listo para cerrar.' },
      { badge: 'ERROR', hook: 'Copiar tendencias que no son de tu rubro', reveal: 'Las vistas vacías no pagan cuentas. Hablale directo a tu cliente ideal.' },
      { badge: 'TIPS', hook: 'Usá un color acento estratégico', reveal: 'Destacá solo la palabra más importante para guiar la vista del lector.' },
      { badge: 'CTA', hook: '¿Listo para dar el salto digital?', reveal: 'Tocá el enlace o escribinos por WhatsApp y coordinamos una charla rápida.' },
      { badge: 'FRASE', hook: 'Cada pieza cuenta una historia', reveal: 'Hacé que cada publicación refleje la calidad real de tu trabajo.' },
      { badge: 'GUÍA', hook: 'Fórmula rápida para placas virales', reveal: 'Dolor real arriba · Solución en 3 puntos al centro · Botón claro abajo.' },
      { badge: 'RETO', hook: 'Esta semana mostrá tu proceso real', reveal: 'La gente confía en lo que ve hacerse paso a paso. Animate a mostrar el detrás.' },
      { badge: 'DM', hook: 'Pedí tu diagnóstico de perfil', reveal: 'Comentá "PERFIL" y te marcamos 3 mejoras rápidas para aplicar hoy mismo.' },
      { badge: 'GRACIAS', hook: 'Seguimos creando juntos', reveal: 'Lo mejor de tu marca está por verse. Gracias por confiar en nuestro equipo.' }
    ]
  };

  ksDesignBank.items.forEach((item, idx) => {
    all.push({
      id: `ks-disenos-${String(idx + 1).padStart(3, '0')}`,
      topicId: 'ks-disenos',
      topic: ksDesignBank.label,
      badge: item.badge,
      hook: item.hook,
      reveal: item.reveal,
      description: `${item.hook}\n\n${item.reveal}`,
      hashtags: ksDesignBank.tags,
      v2: true
    });
  });

  const slotNow = getTimeGreetingSlot();
  const baseThemeList = [
    { id: 'ks-disenos', label: ksDesignBank.label, count: ksDesignBank.items.length },
    { id: 'saludo-hora', label: `🕒 Saludo automático según la hora (Ahora: ${slotNow.label})`, count: 36 },
    { id: 'buenos-dias', label: greetingBanks['buenos-dias'].label, count: greetingBanks['buenos-dias'].items.length },
    { id: 'buenas-tardes', label: greetingBanks['buenas-tardes'].label, count: greetingBanks['buenas-tardes'].items.length },
    { id: 'buenas-noches', label: greetingBanks['buenas-noches'].label, count: greetingBanks['buenas-noches'].items.length },
    ...themes.map(t => ({ id: t.id, label: t.label, count: t.areas.length * t.angles.length }))
  ];

  // Ediciones y borrados de guiones de la biblioteca original (los tuyos se editan en su lista)
  const EDITS_KEY = 'reels-factory-script-edits-v1';
  const HIDDEN_KEY = 'reels-factory-script-hidden-v1';
  let scriptEdits = {};
  let hiddenScripts = new Set();
  try { scriptEdits = JSON.parse(localStorage.getItem(EDITS_KEY) || '{}') || {}; } catch (_) { scriptEdits = {}; }
  try { hiddenScripts = new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) || '[]')); } catch (_) { hiddenScripts = new Set(); }
  const persistEdits = () => {
    try {
      localStorage.setItem(EDITS_KEY, JSON.stringify(scriptEdits));
      localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hiddenScripts]));
    } catch (_) {}
    notifyChanged();
  };
  function notifyChanged() {
    try { window.dispatchEvent(new CustomEvent('reels-scripts-library-changed')); } catch (_) {}
  }

  function getAllItems() {
    const customItems = customLists.flatMap(l => l.items.map(x => ({ ...x, custom: true })));
    const baseItems = all.filter(x => !hiddenScripts.has(x.id)).map(x => (scriptEdits[x.id] ? { ...x, ...scriptEdits[x.id], edited: true } : x));
    return [...customItems, ...baseItems];
  }

  /** Edita un guion (gancho, revelación, descripción, hashtags o etiqueta). */
  function updateItem(id, patch = {}) {
    const clean = {};
    for (const k of ['hook', 'reveal', 'description', 'hashtags', 'badge']) {
      if (patch[k] !== undefined) clean[k] = String(patch[k]).trim();
    }
    for (const l of customLists) {
      const item = l.items.find(x => x.id === id);
      if (item) { Object.assign(item, clean); persistCustomLists(); notifyChanged(); return true; }
    }
    if (all.some(x => x.id === id)) { scriptEdits[id] = { ...(scriptEdits[id] || {}), ...clean }; persistEdits(); return true; }
    return false;
  }

  /** Borra un guion: los tuyos se eliminan; los originales se ocultan. */
  function deleteItem(id) {
    for (const l of customLists) {
      const before = l.items.length;
      l.items = l.items.filter(x => x.id !== id);
      if (l.items.length !== before) {
        customLists = customLists.filter(x => x.items.length > 0);
        persistCustomLists();
        notifyChanged();
        return true;
      }
    }
    if (all.some(x => x.id === id)) { hiddenScripts.add(id); delete scriptEdits[id]; persistEdits(); return true; }
    return false;
  }

  /** Suma guiones a una lista (la crea si no existe) sin repetir ganchos ya guardados. Devuelve cuántos sumó. */
  function appendToList({ id, label, items }) {
    const known = new Set(getAllItems().map(x => String(x.hook || '').trim().toLowerCase()));
    const fresh = (Array.isArray(items) ? items : []).filter(x => {
      const k = String(x.hook || '').trim().toLowerCase();
      if (!k || known.has(k)) return false;
      known.add(k);
      return true;
    });
    if (!fresh.length) return 0;
    let list = customLists.find(l => l.id === id);
    if (!list) {
      list = { id, label: String(label || id), createdAt: new Date().toISOString(), items: [] };
      customLists.unshift(list);
    }
    const start = list.items.length;
    fresh.forEach((item, idx) => list.items.push({
      id: `${id}-${Date.now().toString(36)}-${String(start + idx + 1).padStart(3, '0')}`,
      topicId: id,
      topic: list.label,
      badge: String(item.badge || list.label.toUpperCase().slice(0, 22)),
      hook: String(item.hook || '').trim(),
      reveal: String(item.reveal || '').trim(),
      description: String(item.description || '').trim(),
      hashtags: String(item.hashtags || '').trim()
    }));
    persistCustomLists();
    notifyChanged();
    return fresh.length;
  }

  /** Copia completa de tus guiones (para guardarla en el servidor). */
  function exportScripts() {
    return { customLists, edits: scriptEdits, hidden: [...hiddenScripts] };
  }
  function importScripts(data) {
    if (!data || typeof data !== 'object') return false;
    const before = JSON.stringify(exportScripts());
    if (Array.isArray(data.customLists)) { try { localStorage.setItem(CUSTOM_DB_KEY, JSON.stringify(data.customLists)); } catch (_) {} loadCustomLists(); }
    if (data.edits && typeof data.edits === 'object') scriptEdits = data.edits;
    if (Array.isArray(data.hidden)) hiddenScripts = new Set(data.hidden);
    try {
      localStorage.setItem(EDITS_KEY, JSON.stringify(scriptEdits));
      localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hiddenScripts]));
    } catch (_) {}
    return before !== JSON.stringify(exportScripts());
  }

  function getThemesList() {
    const customThemes = customLists.map(l => ({
      id: l.id,
      label: `📂 ${l.label}`,
      count: l.items.length,
      custom: true,
      createdAt: l.createdAt
    }));
    return [...customThemes, ...baseThemeList];
  }

  function addCustomList({ id, label, items }) {
    const cleanLabel = String(label || 'Listado CSV').trim() || 'Listado CSV';
    const slug = cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'csv';
    const listId = id || `csv-${slug}-${Date.now().toString(36)}`;
    const normalized = (Array.isArray(items) ? items : [])
      .map((item, idx) => ({
        id: `${listId}-${String(idx + 1).padStart(3, '0')}`,
        topicId: listId,
        topic: cleanLabel,
        badge: String(item.badge || cleanLabel.toUpperCase().slice(0, 22)),
        hook: String(item.hook || '').trim(),
        reveal: String(item.reveal || '').trim(),
        description: String(item.description || '').trim(),
        hashtags: String(item.hashtags || '').trim()
      }))
      .filter(x => x.hook);

    if (!normalized.length) {
      throw new Error('El CSV no contiene guiones válidos con gancho.');
    }

    const entry = {
      id: listId,
      label: cleanLabel,
      createdAt: new Date().toISOString(),
      items: normalized
    };
    const existingIdx = customLists.findIndex(l => l.id === listId);
    if (existingIdx >= 0) customLists[existingIdx] = entry;
    else customLists.unshift(entry);

    persistCustomLists();
    notifyChanged();
    return entry;
  }

  function removeCustomList(listId) {
    const before = customLists.length;
    customLists = customLists.filter(l => l.id !== listId);
    if (customLists.length !== before) {
      persistCustomLists();
      notifyChanged();
      return true;
    }
    return false;
  }

  function getCustomLists() {
    return customLists.map(l => ({
      id: l.id,
      label: l.label,
      count: l.items.length,
      createdAt: l.createdAt
    }));
  }

  window.ReelsIdeaLibrary = {
    get themes() {
      return getThemesList();
    },
    get total() {
      return getAllItems().length;
    },
    updateItem,
    deleteItem,
    appendToList,
    exportScripts,
    importScripts,
    getTimeGreetingSlot,
    resolveTopicForClient,
    addCustomList,
    removeCustomList,
    getCustomLists,
    all: () => getAllItems().map(x => ({ ...x })),
    pick(id, count) {
      let targetId = id || 'all';
      if (targetId === 'saludo-hora') {
        targetId = getTimeGreetingSlot().id;
      }
      const combined = getAllItems();
      const pool = targetId === 'all'
        ? combined
        : combined.filter(x => x.topicId === targetId || x.id.startsWith(`${targetId}-`));
      const effectivePool = pool.length ? pool : combined;
      const n = Math.min(Math.max(1, Number(count) || 12), effectivePool.length);
      return diversePick(effectivePool, n).map(x => ({ ...x }));
    },
    csv(items) {
      const list = Array.isArray(items) ? items : getAllItems();
      const cell = v => '"' + String(v ?? '').replaceAll('"', '""') + '"';
      return '\uFEFFgancho,revelacion,descripcion,hashtags,etiqueta\r\n'
        + list.map(x => [x.hook, x.reveal, x.description, x.hashtags, x.badge || ''].map(cell).join(',')).join('\r\n');
    }
  };
})();
