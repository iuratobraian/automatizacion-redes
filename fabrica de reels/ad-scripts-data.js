/* Datos de GUIONES PUBLICITARIOS para comercios (Fábrica de Reels).
 * Todo usa variables entre llaves que se completan con los datos del cliente:
 *   {negocio} {rubro} {producto} {oferta} {precio} {ciudad} {barrio} {direccion} {horario}
 *   {whatsapp} {usuario} {web} {beneficio} {diferencial} {dolor} {fecha} {cupo} {envio}
 * El separador « / » dentro de reveal arma los ítems de las láminas de lista y los beats del reel.
 */
(() => {
  'use strict';

  const VARS = [
    ['negocio', 'Nombre del comercio', 'nuestro local'],
    ['rubro', 'Rubro', 'comercio'],
    ['producto', 'Producto o servicio estrella', 'nuestros productos'],
    ['oferta', 'Oferta / promo', 'una promo especial'],
    ['precio', 'Precio o descuento', 'precio especial'],
    ['ciudad', 'Ciudad', 'tu ciudad'],
    ['barrio', 'Barrio / zona', 'tu zona'],
    ['direccion', 'Dirección', 'nuestro local'],
    ['horario', 'Horario', 'todos los días'],
    ['whatsapp', 'WhatsApp', 'WhatsApp'],
    ['usuario', '@ de Instagram', '@nuestrolocal'],
    ['web', 'Web / link', 'el link del perfil'],
    ['beneficio', 'Beneficio principal', 'calidad y buena atención'],
    ['diferencial', 'Qué los hace distintos', 'la atención personalizada'],
    ['dolor', 'Problema que resuelven', 'perder tiempo buscando'],
    ['fecha', 'Fecha límite de la promo', 'este fin de semana'],
    ['cupo', 'Cupo / stock', 'pocas unidades'],
    ['envio', 'Envíos / delivery', 'envíos a domicilio']
  ];

  /* Rubros: completan las variables que el usuario deja vacías y suman ganchos propios */
  const RUBROS = {
    general: { label: 'Comercio en general', producto: 'nuestros productos', beneficio: 'calidad, buen precio y atención de verdad', dolor: 'perder tiempo y plata en cualquier lado', tags: '#comerciolocal #compralocal #emprendedores', hooks: [] },
    gastronomia: { label: 'Gastronomía / restaurante', producto: 'nuestros platos', beneficio: 'comida casera, abundante y rica', dolor: 'no saber qué comer hoy', tags: '#gastronomia #comida #delivery #foodie', hooks: ['¿Ya sabés qué vas a comer hoy? Nosotros sí', 'El plato que todos piden en {negocio}', 'Si pasás por {barrio} y no probaste esto, te estás perdiendo algo', 'Mirá cómo sale este {producto} de la cocina'] },
    cafeteria: { label: 'Cafetería / panadería', producto: 'café de especialidad y medialunas', beneficio: 'todo recién horneado', dolor: 'arrancar el día con un café feo', tags: '#cafeteria #cafe #panaderia #desayuno', hooks: ['Tu mañana arranca mejor con esto', 'Recién salidas del horno en {negocio}', 'El desayuno que te merecés está en {barrio}'] },
    moda: { label: 'Indumentaria / moda', producto: 'la nueva colección', beneficio: 'prendas que combinan con todo', dolor: 'abrir el placard y sentir que no tenés nada', tags: '#moda #outfit #indumentaria #tendencia', hooks: ['3 looks con una sola prenda de {negocio}', 'Llegó lo que nos venían pidiendo', 'Este outfit se agota siempre primero', 'Si abrís el placard y no tenés qué ponerte, mirá esto'] },
    estetica: { label: 'Estética / belleza', producto: 'nuestros tratamientos', beneficio: 'resultados que se notan desde la primera sesión', dolor: 'gastar en tratamientos que no funcionan', tags: '#estetica #belleza #skincare #cuidadodelapiel', hooks: ['Antes y después de una sola sesión', 'El tratamiento más pedido de {negocio}', 'Lo que nadie te dice sobre cuidar tu piel'] },
    peluqueria: { label: 'Peluquería / barbería', producto: 'cortes y color', beneficio: 'salir sintiéndote otra persona', dolor: 'el corte que no te queda como querías', tags: '#peluqueria #barberia #corte #estilo', hooks: ['Le cambiamos el look en 40 minutos', 'El corte de la temporada lo hacemos en {negocio}', 'Mirá esta transformación'] },
    gimnasio: { label: 'Gimnasio / deporte', producto: 'planes de entrenamiento', beneficio: 'resultados con profes que te acompañan', dolor: 'pagar un gimnasio y no ir nunca', tags: '#gimnasio #fitness #entrenamiento #vidasana', hooks: ['Si pagás el gym y no vas, esto es para vos', 'Tu primera clase en {negocio} va por nuestra cuenta', 'Así se entrena en {barrio}'] },
    inmobiliaria: { label: 'Inmobiliaria', producto: 'propiedades en {barrio}', beneficio: 'te acompañamos en todo el trámite', dolor: 'perder semanas visitando propiedades que no sirven', tags: '#inmobiliaria #propiedades #alquiler #venta', hooks: ['Entrá con nosotros a esta propiedad', 'Lo que tenés que revisar antes de alquilar', '¿Cuánto cuesta vivir en {barrio}?'] },
    ferreteria: { label: 'Ferretería / corralón', producto: 'herramientas y materiales', beneficio: 'te asesoramos para que compres lo justo', dolor: 'comprar de más o volver tres veces', tags: '#ferreteria #herramientas #construccion #hogar', hooks: ['El truco que todo el que arregla en casa tiene que saber', 'No compres esto sin preguntarnos antes', 'Todo para tu obra en un solo lugar'] },
    almacen: { label: 'Almacén / kiosco / dietética', producto: 'productos de todos los días', beneficio: 'precios de barrio y atención de siempre', dolor: 'ir al súper y gastar el doble', tags: '#almacen #dietetica #kiosco #barrio', hooks: ['Comparamos el changuito: súper vs {negocio}', 'Lo que no puede faltar en tu casa esta semana', 'Ofertas de la semana en {barrio}'] },
    farmacia: { label: 'Farmacia / perfumería', producto: 'cuidado personal y perfumería', beneficio: 'te asesoramos sin apuro', dolor: 'no saber qué producto elegir', tags: '#farmacia #perfumeria #cuidadopersonal', hooks: ['3 productos que tenés que tener en el botiquín', 'Te ayudamos a elegir el protector ideal', 'Novedades en {negocio}'] },
    veterinaria: { label: 'Veterinaria / pet shop', producto: 'alimentos y cuidado para tu mascota', beneficio: 'tu mascota en buenas manos', dolor: 'no saber qué darle de comer a tu mascota', tags: '#veterinaria #petshop #mascotas #perros #gatos', hooks: ['Lo que tu perro te diría si pudiera hablar', 'El error más común al alimentar a tu gato', 'Hoy vino de visita a {negocio}…'] },
    optica: { label: 'Óptica', producto: 'anteojos de receta y de sol', beneficio: 'armazones que te quedan bien y te duran', dolor: 'usar anteojos que no te gustan', tags: '#optica #anteojos #lentes #moda', hooks: ['Cómo elegir el armazón según tu cara', 'Llegaron los nuevos modelos de sol', 'Te hacemos los anteojos en el día'] },
    servicios: { label: 'Servicios profesionales', producto: 'nuestro servicio', beneficio: 'resolver tu problema sin vueltas', dolor: 'perder tiempo con gente que no responde', tags: '#servicios #profesionales #emprendedores', hooks: ['El error que te está costando plata', '3 preguntas que tenés que hacer antes de contratar', 'Así trabajamos en {negocio}'] },
    taller: { label: 'Taller / autos / motos', producto: 'service y mantenimiento', beneficio: 'te decimos lo que tiene, sin inventar', dolor: 'que te cobren arreglos que no hacían falta', tags: '#taller #mecanica #autos #service', hooks: ['Este ruido no es normal: escuchá', 'Cada cuánto cambiar el aceite (de verdad)', 'Lo que revisamos en cada service'] },
    tecnologia: { label: 'Tecnología / celulares', producto: 'celulares, accesorios y reparaciones', beneficio: 'reparaciones en el día con garantía', dolor: 'quedarte sin celular por días', tags: '#tecnologia #celulares #reparacion #accesorios', hooks: ['¿Se te rompió la pantalla? Mirá esto', '3 accesorios que le cambian la vida a tu celu', 'Reparado en el día en {negocio}'] },
    educacion: { label: 'Educación / cursos', producto: 'nuestros cursos', beneficio: 'aprendés con práctica real', dolor: 'empezar cursos y abandonarlos', tags: '#cursos #educacion #aprender #capacitacion', hooks: ['Lo que vas a saber hacer en 4 semanas', 'Abrimos inscripciones con {cupo}', 'Así es una clase en {negocio}'] },
    salud: { label: 'Salud / consultorio', producto: 'consultas y tratamientos', beneficio: 'atención cercana y turnos rápidos', dolor: 'esperar semanas por un turno', tags: '#salud #bienestar #consultorio #turnos', hooks: ['3 señales de que tenés que hacer un control', 'Turnos esta semana en {negocio}', 'Respondemos la pregunta que más nos hacen'] },
    hogar: { label: 'Deco / hogar / muebles', producto: 'muebles y deco', beneficio: 'tu casa linda sin gastar de más', dolor: 'que tu casa no se sienta tuya', tags: '#deco #hogar #muebles #interiorismo', hooks: ['Antes y después de este living', '3 cambios baratos que transforman un ambiente', 'Llegaron piezas nuevas a {negocio}'] }
  };

  /* Fórmulas publicitarias: f = fórmula, b = badge, h = gancho, h2 = segundo gancho, r = desarrollo, c = CTA */
  const SCRIPTS = [
    // AIDA
    { f: 'AIDA', b: 'NOVEDAD', h: 'Esto es lo que más nos piden en {negocio}', h2: 'Y ahora lo tenemos con {oferta}', r: '{producto} / {beneficio} / Solo {fecha}', c: 'Escribinos por {whatsapp} y reservá el tuyo' },
    { f: 'AIDA', b: 'EN {CIUDAD}', h: 'Si vivís en {ciudad}, frená un segundo', h2: 'Tenemos algo para vos', r: '{producto} con {beneficio} / A minutos de {barrio} / {oferta}', c: 'Vení a {direccion} o pedí por {whatsapp}' },
    { f: 'AIDA', b: 'IMPERDIBLE', h: '{oferta} en {negocio}. Sí, leíste bien', h2: 'Pero dura poco', r: 'Qué incluye: {producto} / Por qué conviene: {beneficio} / Hasta {fecha}', c: 'Mandá «QUIERO» por {whatsapp}' },
    // PAS: problema, agitación, solución
    { f: 'Problema-Solución', b: 'BASTA DE ESTO', h: '¿Cansado de {dolor}?', h2: 'No sos el único', r: 'El problema: {dolor} / Lo que te cuesta: tiempo, plata y paciencia / La solución: {producto} en {negocio}', c: 'Escribinos y lo resolvemos hoy' },
    { f: 'Problema-Solución', b: 'TE PASA?', h: 'Si te pasa esto, tenemos la solución', h2: '{dolor}', r: 'Lo intentaste todo / Nada funcionó / Probá {producto} con {beneficio}', c: 'Consultá sin compromiso por {whatsapp}' },
    { f: 'Problema-Solución', b: 'ERROR COMÚN', h: 'El error que comete el 90% con {producto}', h2: 'Y cómo evitarlo', r: 'Elegir solo por precio / No pedir asesoramiento / Comprar donde no te responden después', c: 'En {negocio} te asesoramos gratis: escribinos' },
    // Oferta / urgencia
    { f: 'Oferta relámpago', b: 'SOLO {FECHA}', h: '⚡ Oferta relámpago en {negocio}', h2: '{oferta}', r: '{producto} / {precio} / Válido {fecha} o hasta agotar stock', c: 'Reservá ya por {whatsapp}' },
    { f: 'Oferta relámpago', b: 'ÚLTIMAS UNIDADES', h: 'Quedan {cupo} y no vamos a reponer', h2: 'Después no digas que no avisamos', r: '{producto} / {precio} / Cuando se terminan, se terminan', c: 'Escribí «LO QUIERO» por {whatsapp}' },
    { f: 'Oferta relámpago', b: '2x1', h: '2x1 en {producto}. Traé a alguien', h2: 'Solo {fecha}', r: 'Venís con quien quieras / Pagan uno / Disfrutan los dos', c: 'Etiquetá a con quién venís' },
    { f: 'Oferta relámpago', b: 'DESCUENTO', h: '{precio} de descuento si nos mostrás este video', h2: 'Guardalo, que te va a servir', r: 'Mostralo en {negocio} / Válido para {producto} / Hasta {fecha}', c: 'Guardá el video y vení' },
    { f: 'Oferta relámpago', b: 'CUENTA REGRESIVA', h: 'Faltan pocas horas para que termine', h2: '{oferta}', r: 'Termina {fecha} / No se extiende / {cupo}', c: 'Pedilo ahora por {whatsapp}' },
    // Prueba social / testimonio
    { f: 'Testimonio', b: 'CLIENTES REALES', h: 'Esto nos escribió un cliente ayer', h2: 'Y nos alegró el día', r: '«Volví porque me atendieron como en ningún lado» / {beneficio} / Por eso nos eligen en {ciudad}', c: 'Vení a comprobarlo a {direccion}' },
    { f: 'Testimonio', b: '+500 CLIENTES', h: 'Por qué más de 500 vecinos de {barrio} nos eligen', h2: 'Te lo cuentan ellos', r: 'Por {beneficio} / Por {diferencial} / Porque siempre volvemos a responder', c: 'Sumate: escribinos por {whatsapp}' },
    { f: 'Testimonio', b: 'RESEÑA 5★', h: '⭐⭐⭐⭐⭐ «Lo recomiendo con los ojos cerrados»', h2: 'Esto dicen de {negocio}', r: 'Atención: excelente / {producto}: impecable / Volvería: sí, mil veces', c: 'Dejanos tu reseña y contanos tu experiencia' },
    // Antes / después
    { f: 'Antes y después', b: 'ANTES / DESPUÉS', h: 'Mirá el cambio', h2: 'Antes vs después de pasar por {negocio}', r: 'Antes: {dolor} / Después: {beneficio}', c: 'Pedí tu turno por {whatsapp}' },
    { f: 'Antes y después', b: 'TRANSFORMACIÓN', h: 'No vas a creer que es el mismo', h2: 'Transformación real en {negocio}', r: 'El problema / El proceso / El resultado', c: 'Querés el tuyo? Escribinos' },
    // Razones / lista
    { f: '3 razones', b: '3 RAZONES', h: '3 razones para elegir {negocio}', h2: 'La tercera es la que más nos dicen', r: '{beneficio} / {diferencial} / Te respondemos siempre, antes y después de comprar', c: 'Seguinos en {usuario} para más' },
    { f: '3 razones', b: 'POR QUÉ NOSOTROS', h: '¿Por qué comprar en {negocio} y no en cualquier lado?', h2: 'Te lo explicamos en 15 segundos', r: 'Porque somos de {barrio} / Porque {diferencial} / Porque {beneficio}', c: 'Visitanos en {direccion}' },
    { f: '3 razones', b: 'TIPS', h: '3 cosas que tenés que saber antes de comprar {producto}', h2: 'Guardalo para después', r: 'Preguntá qué incluye / Mirá la garantía / Elegí dónde te respondan después', c: 'Guardá el video y consultanos' },
    // Lanzamiento / novedad
    { f: 'Lanzamiento', b: 'LLEGÓ', h: 'Llegó lo que estaban esperando', h2: 'Nuevo en {negocio}', r: 'Te presentamos {producto} / {beneficio} / Primeros días con {oferta}', c: 'Escribí «NUEVO» por {whatsapp}' },
    { f: 'Lanzamiento', b: 'PREVENTA', h: 'Abrimos la preventa y es solo para seguidores', h2: '{cupo}', r: 'Reservás hoy / Pagás {precio} / Lo retirás antes que nadie', c: 'Comentá «PREVENTA» y te escribimos' },
    { f: 'Lanzamiento', b: 'INAUGURAMOS', h: '¡Abrimos en {barrio}!', h2: 'Y queremos festejarlo con vos', r: 'Dónde: {direccion} / Cuándo: {horario} / Regalo: {oferta} para los primeros', c: 'Etiquetá a quien te va a acompañar' },
    // Detrás de escena / confianza
    { f: 'Detrás de escena', b: 'ASÍ LO HACEMOS', h: 'Nadie muestra esto, nosotros sí', h2: 'Así se prepara tu {producto}', r: 'Elegimos lo mejor / Lo preparamos con cuidado / Te llega como te gusta', c: 'Seguinos en {usuario} para ver más' },
    { f: 'Detrás de escena', b: 'CONOCENOS', h: 'Detrás de {negocio} hay personas', h2: 'Te contamos quiénes somos', r: 'Empezamos con un sueño / Hoy atendemos a todo {barrio} / Y lo hacemos con {diferencial}', c: 'Pasá a saludarnos a {direccion}' },
    { f: 'Detrás de escena', b: 'UN DÍA EN', h: 'Un día en {negocio} en 30 segundos', h2: 'Arrancamos temprano', r: 'Abrimos {horario} / Preparamos todo / Te esperamos con {producto}', c: 'Te esperamos hoy' },
    // Pregunta / interacción
    { f: 'Pregunta', b: 'ENCUESTA', h: '¿Cuál elegís?', h2: 'Comentá 1 o 2', r: 'Opción 1: {producto} / Opción 2: {oferta}', c: 'Comentá tu elección y te mandamos un descuento' },
    { f: 'Pregunta', b: 'RESPONDEMOS', h: 'La pregunta que más nos hacen en {negocio}', h2: 'Y la respuesta te va a sorprender', r: '¿Hacen {envio}? / Sí, a todo {ciudad} / Y {oferta}', c: 'Dejanos tu pregunta en comentarios' },
    { f: 'Pregunta', b: 'MITO O VERDAD', h: '¿Mito o verdad? «Lo barato sale caro»', h2: 'Te lo respondemos', r: 'A veces sí / Lo importante es {beneficio} / En {negocio} tenés las dos cosas', c: 'Comentá si estás de acuerdo' },
    // Fecha especial / estacional
    { f: 'Fecha especial', b: 'DÍA DE LA MADRE', h: 'El regalo que mamá no se espera está en {negocio}', h2: '{oferta}', r: 'Ideas para regalar / {producto} / Envolvemos para regalo sin cargo', c: 'Reservá el tuyo por {whatsapp}' },
    { f: 'Fecha especial', b: 'NAVIDAD', h: 'Resolvé todos los regalos de Navidad en un solo lugar', h2: 'Sin filas y sin estrés', r: 'Regalos para todos / {oferta} / Retirás en {direccion} o {envio}', c: 'Escribinos y armamos tu pedido' },
    { f: 'Fecha especial', b: 'HOT SALE', h: 'Precios que no vas a ver otra vez este año', h2: 'Solo {fecha}', r: '{oferta} / {producto} / Stock limitado', c: 'Activá las notificaciones para no perdértelo' },
    { f: 'Fecha especial', b: 'FIN DE MES', h: 'Fin de mes y el bolsillo lo sabe', h2: 'Por eso hicimos esto', r: '{oferta} / Cuotas o efectivo con descuento / Hasta {fecha}', c: 'Consultá precios por {whatsapp}' },
    { f: 'Fecha especial', b: 'ANIVERSARIO', h: '¡{negocio} cumple años y el regalo es para vos!', h2: 'Gracias por elegirnos', r: 'Años en {barrio} / Miles de clientes felices / {oferta} para festejar', c: 'Comentá «FELIZ CUMPLE» y participá' },
    // Sorteo
    { f: 'Sorteo', b: 'SORTEO', h: '🎁 SORTEO en {negocio}', h2: 'Participar es muy fácil', r: 'Seguí a {usuario} / Dale me gusta a este post / Etiquetá a 2 amigos', c: 'Anunciamos el ganador {fecha}' },
    { f: 'Sorteo', b: 'GANÁ', h: 'Te regalamos {producto}', h2: 'Sí, gratis', r: 'Compartí este reel en tus historias / Mencionanos / Listo, ya participás', c: 'Etiquetá a quien se lo regalarías' },
    // Comparativa / objeciones
    { f: 'Comparativa', b: 'COMPARAMOS', h: 'Comprar en cualquier lado vs comprar en {negocio}', h2: 'La diferencia se nota', r: 'Cualquier lado: nadie te responde / {negocio}: {diferencial}', c: 'Probá y después nos contás' },
    { f: 'Objeción', b: '¿ES CARO?', h: '«¿No es muy caro?» Te respondemos con números', h2: 'Hagamos la cuenta juntos', r: 'Lo barato que se rompe: pagás dos veces / {producto}: {beneficio} / Y además {oferta}', c: 'Pedí tu presupuesto por {whatsapp}' },
    { f: 'Objeción', b: 'SIN EXCUSAS', h: '«No tengo tiempo de ir». Tranqui, vamos nosotros', h2: '{envio}', r: 'Pedís por {whatsapp} / Pagás como quieras / Te llega a {barrio}', c: 'Mandanos «PEDIDO» y lo armamos' },
    // Delivery / ubicación / horario
    { f: 'Ubicación', b: 'ESTAMOS ACÁ', h: '¿Dónde queda {negocio}? Te mostramos', h2: 'Llegar es facilísimo', r: 'Estamos en {direccion} / Abrimos {horario} / {envio}', c: 'Guardá este video para encontrarnos' },
    { f: 'Ubicación', b: 'DELIVERY', h: 'Pedís desde el sillón y te llega a casa', h2: '{envio}', r: 'Escribís por {whatsapp} / Elegís {producto} / Te llega en el día', c: 'Pedí ahora, escribinos' },
    // Educativo para vender
    { f: 'Educativo', b: 'GUÍA RÁPIDA', h: 'Cómo elegir {producto} sin equivocarte', h2: 'Guía rápida de {negocio}', r: 'Paso 1: definí para qué lo querés / Paso 2: compará calidad, no solo precio / Paso 3: pedí asesoramiento', c: 'Comentá «GUÍA» y te mandamos más tips' },
    { f: 'Educativo', b: 'SECRETO', h: 'El secreto que usan los que saben de {rubro}', h2: 'Y casi nadie cuenta', r: 'No es el precio / Es {diferencial} / Por eso duran más y rinden mejor', c: 'Seguinos en {usuario} para más secretos' },
    // Storytelling
    { f: 'Historia', b: 'NUESTRA HISTORIA', h: 'Así empezó {negocio}', h2: 'Con más ganas que plata', r: 'Abrimos en {barrio} / Los vecinos nos bancaron / Hoy seguimos con {diferencial}', c: 'Gracias por elegirnos: pasá a visitarnos' },
    { f: 'Historia', b: 'CASO REAL', h: 'Llegó con un problema y se fue con una sonrisa', h2: 'Caso real en {negocio}', r: 'Venía de {dolor} / Le recomendamos {producto} / Hoy es cliente fiel', c: 'Contanos tu caso por {whatsapp}' },
    // Fidelización / recompra
    { f: 'Fidelización', b: 'CLIENTE VIP', h: 'Si ya nos compraste, esto es para vos', h2: 'Beneficio exclusivo', r: 'Mostrá tu compra anterior / Te damos {oferta} / Solo para clientes', c: 'Escribinos «VIP» por {whatsapp}' },
    { f: 'Fidelización', b: 'REFERIDOS', h: 'Traé un amigo y los dos ganan', h2: 'Así de simple', r: 'Recomendás {negocio} / Tu amigo compra / Los dos reciben {oferta}', c: 'Etiquetá al amigo que traerías' },
    // Humor / tendencia
    { f: 'Humor', b: 'POV', h: 'POV: descubriste {negocio} y ya no comprás en otro lado', h2: 'Nos pasa seguido', r: 'Primera vez: curiosidad / Segunda vez: costumbre / Tercera vez: ya sos de la casa', c: 'Etiquetá a quien le pasa esto' },
    { f: 'Humor', b: 'NADIE:', h: 'Nadie: / Nosotros a las 8 de la mañana preparando {producto}', h2: 'Esto es amor por lo que hacemos', r: 'Madrugar / Preparar todo / Verte feliz', c: 'Seguinos en {usuario}' }
  ];

  /* Banco de FRASES CLAVE para armar publicidad a mano (todas con variables) */
  const PHRASES = {
    'Ganchos (primeros 2 segundos)': [
      'Frená el scroll: esto es para vos si vivís en {ciudad}', '¿Sabías que en {barrio} hay un lugar que hace esto?', 'No compres {producto} sin ver esto antes',
      'El secreto mejor guardado de {barrio}', 'Esto es lo más vendido de {negocio}', 'Te lo contamos en 10 segundos', 'Esto no lo vas a encontrar en otro lado',
      'Si te pasa esto, mirá hasta el final', 'Lo que nadie te dice sobre {producto}', 'Último aviso: {oferta}', '¿Seguís {dolor}? Mirá esto',
      'Lo pidieron tanto que volvió', 'Probamos {producto} para que no tengas que hacerlo vos', 'Vecinos de {barrio}: esto les interesa', 'Mirá lo que llegó hoy a {negocio}'
    ],
    'Beneficios': [
      '{beneficio}', 'Calidad que se nota desde el primer día', 'Atención personalizada, como antes', 'Te asesoramos sin compromiso', 'Precio justo, sin letra chica',
      'Garantía real: si algo falla, lo resolvemos', 'Productos seleccionados uno por uno', 'Ahorrás tiempo y plata', 'Resultados que se ven', 'Todo en un solo lugar'
    ],
    'Oferta y precio': [
      '{oferta}', '{precio} solo por {fecha}', '2x1 todos los martes', 'Hasta 3 cuotas sin interés', '10% off pagando en efectivo o transferencia',
      'Envío gratis en compras superiores', 'Combo especial: llevás más, pagás menos', 'Precio de lanzamiento', 'Descuento mostrando este post', 'Promo exclusiva para seguidores'
    ],
    'Urgencia y escasez': [
      'Solo {fecha}', 'Quedan {cupo}', 'Hasta agotar stock', 'Cupos limitados', 'Última semana', 'No se repite', 'Hoy es el último día',
      'Cuando se termina, se termina', 'Los primeros 20 se llevan un regalo', 'Reservá antes de que vuele'
    ],
    'Confianza y prueba social': [
      'Más de 500 clientes en {ciudad} ya nos eligen', '⭐⭐⭐⭐⭐ en reseñas de Google', 'Años atendiendo en {barrio}', '{diferencial}', 'Clientes que vuelven, eso nos define',
      'Recomendado por los vecinos', 'Garantía escrita', 'Te respondemos siempre, antes y después de comprar', 'Somos de acá, nos encontrás cuando nos necesites'
    ],
    'Ubicación, horario y entrega': [
      'Estamos en {direccion}', 'Abrimos {horario}', '{envio}', 'Retiro en el local sin cargo', 'A 5 minutos de {barrio}', 'Estacionamiento fácil',
      'Pedí online y retirá en 1 hora', 'Te lo llevamos en el día', 'También atendemos por {whatsapp}'
    ],
    'Llamados a la acción (CTA)': [
      'Escribinos por {whatsapp}', 'Reservá tu turno hoy', 'Comentá «QUIERO» y te escribimos', 'Mandá «PRECIO» por mensaje directo', 'Vení a {direccion}',
      'Seguinos en {usuario}', 'Guardá este video para después', 'Compartilo con quien lo necesita', 'Etiquetá a alguien que necesita esto', 'Tocá el link del perfil',
      'Activá las notificaciones', 'Pedí tu presupuesto sin cargo', 'Llamanos y lo resolvemos hoy'
    ],
    'Cierres de marca': [
      '{negocio}: {beneficio}', '{negocio}, el lugar de {barrio}', 'En {negocio} te esperamos', 'Hecho con amor en {ciudad}', '{negocio}. Calidad que se nota.', 'Siempre cerca tuyo'
    ]
  };

  window.AdScriptsData = Object.freeze({ VARS, RUBROS, SCRIPTS, PHRASES });
})();
