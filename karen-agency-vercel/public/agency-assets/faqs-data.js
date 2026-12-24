/**
 * faqs-data.js — Base de conocimiento de FAQS para Karen Studio.
 * Compartida entre la portada (index.html) y el Centro de Soporte (soporte.html).
 * Todo el contenido refleja funciones y flujos reales de la plataforma.
 */
(function () {
  'use strict';

  const FAQ_CATEGORIES = [
    { id: 'todos', label: 'Todas', icon: '✦', desc: 'Todas las dudas frecuentes' },
    { id: 'planes', label: 'Planes y Pagos', icon: '💳', desc: 'Presupuestos, pagos y cambios' },
    { id: 'redes', label: 'Gestión de Redes', icon: '📱', desc: 'Publicaciones, DMs y estrategia' },
    { id: 'contenido', label: 'Contenido y Fotos', icon: '📸', desc: 'Material, calidad y calendario' },
    { id: 'web', label: 'Tiendas, Web y Ads', icon: '🛒', desc: 'TiendaCloud, landings y publicidad' },
    { id: 'panel', label: 'Panel y App', icon: '📲', desc: 'Acceso, aprobación y app Android' },
    { id: 'soporte', label: 'Seguridad y Soporte', icon: '🔐', desc: 'Privacidad, tickets y contacto' }
  ];

  const FAQ_ITEMS = [
    // ── PLANES Y PAGOS ───────────────────────────────────────────────────────
    {
      id: 'armar-plan',
      category: 'planes',
      q: '¿Cómo armo un plan a medida y veo cuánto sale?',
      short: 'Usá el armador interactivo para elegir servicios y ver el resumen al instante.',
      a: 'En la sección "Armar Plan" de la portada podés combinar gestión de redes (posteos, reels e historias), Tienda Online, Landing Page, campañas de Meta/Google Ads o soluciones a medida. Al seleccionar lo que necesitás ves el detalle y podés avanzar con tu pedido desde ahí mismo, sin esperas ni formularios eternos.',
      tags: ['precio', 'precios', 'costo', 'cuanto sale', 'cuanto cuesta', 'vale', 'tarifa', 'presupuesto', 'cotizar', 'plan', 'armar plan', 'paquete', 'contratar', 'empezar', 'servicios', 'combo', 'mensual'],
      cta: { label: 'Ir a Armar Plan →', href: '#contratar' },
      related: ['metodos-pago', 'permanencia-cambios', 'que-incluye-gestion']
    },
    {
      id: 'metodos-pago',
      category: 'planes',
      q: '¿Qué métodos de pago aceptan y cómo informo mi comprobante?',
      short: 'Aceptamos transferencia bancaria y USDT; cargás el comprobante directo en tu panel.',
      a: 'Podés abonar mediante transferencia bancaria o en USDT. Una vez realizado el pago, entrás a tu Panel de Clientes, cargás el comprobante o el hash de la operación y nuestro equipo valida tu plan en el día para activar o renovar tus servicios.',
      tags: ['pago', 'pagos', 'pagar', 'abonar', 'transferencia', 'banco', 'usdt', 'cripto', 'crypto', 'tether', 'binance', 'dolar', 'dolares', 'comprobante', 'recibo', 'hash', 'factura', 'facturacion', 'renovar', 'vencimiento'],
      cta: { label: 'Ir al Panel Clientes →', href: '/client' },
      related: ['armar-plan', 'permanencia-cambios', 'sumar-servicios']
    },
    {
      id: 'permanencia-cambios',
      category: 'planes',
      q: '¿Hay permanencia mínima o puedo cambiar o pausar mi plan?',
      short: 'Sin ataduras: podés ajustar la frecuencia, sumar servicios o pausar con aviso previo.',
      a: 'No te atamos con contratos rígidos a largo plazo. Podés ajustar la frecuencia de publicaciones, cambiar el enfoque de contenido o sumar servicios adicionales según el momento de tu negocio. Si necesitás pausar o modificar tu plan, avisanos desde tu Panel de Clientes o abriendo un ticket en Soporte antes del siguiente ciclo.',
      tags: ['permanencia', 'contrato', 'cancelar', 'baja', 'dar de baja', 'pausar', 'suspender', 'cambiar plan', 'modificar', 'mes a mes', 'ataduras', 'compromiso', 'salir'],
      cta: { label: 'Abrir Soporte', href: '/soporte', action: 'support' },
      related: ['sumar-servicios', 'armar-plan', 'metodos-pago']
    },
    {
      id: 'sumar-servicios',
      category: 'planes',
      q: '¿Puedo sumar Reels, Tienda Online o Meta Ads cuando ya soy cliente?',
      short: 'Sí, podés agregar packs o servicios en cualquier momento desde tu panel o ticket.',
      a: 'Claro. Si empezaste solo con gestión de redes y después querés sumar packs de Reels extra, una TiendaCloud, una Landing Page o campañas en Meta y Google Ads, podés pedirlo en cualquier momento desde tu Panel de Clientes o abriendo un ticket de soporte. Todo queda integrado en un mismo lugar.',
      tags: ['sumar', 'agregar', 'extra', 'adicional', 'pack', 'packs', 'reels extra', 'upgrade', 'ampliar', 'ya soy cliente', 'combinar', 'mas servicios'],
      cta: { label: 'Ver todos los servicios →', href: '/servicios' },
      related: ['armar-plan', 'tienda-online', 'meta-google-ads']
    },

    // ── GESTIÓN DE REDES ─────────────────────────────────────────────────────
    {
      id: 'que-incluye-gestion',
      category: 'redes',
      q: '¿Qué incluye la gestión de redes (Community Manager)?',
      short: 'Estrategia, diseño editorial, textos persuasivos, programación y seguimiento.',
      a: 'Nos encargamos del circuito completo para que tu marca se vea profesional y constante:\n• Planificación editorial pensada para tu rubro y objetivo.\n• Selección y edición estética de tus fotos y videos.\n• Redacción de copys claros con enfoque en consultas y ventas.\n• Programación en tu calendario (posteos, reels e historias).\n• Visualización y seguimiento desde tu Panel de Clientes.',
      tags: ['gestion', 'community', 'community manager', 'cm', 'redes', 'instagram', 'ig', 'insta', 'incluye', 'que hace', 'alcance', 'servicio', 'posteos', 'feed', 'reels', 'historias', 'stories', 'copys', 'textos'],
      cta: { label: 'Ver Gestión de Redes →', href: '/servicios/community-manager' },
      related: ['aprobar-contenido', 'dm-comentarios', 'enviar-material']
    },
    {
      id: 'dm-comentarios',
      category: 'redes',
      q: '¿Responden mensajes directos (DM) y comentarios de Instagram?',
      short: 'Sí, leemos consultas, filtramos contactos y respondemos con calidez comercial.',
      a: 'Según el plan elegido, cubrimos la atención de mensajes directos y comentarios: detectamos las consultas con intención de compra, separamos los contactos personales y respondemos siguiendo el tono de tu marca para convertir seguidores en clientes o turnos agendados.',
      tags: ['dm', 'dms', 'mensaje', 'mensajes', 'directo', 'directos', 'inbox', 'comentarios', 'responder', 'atencion', 'leads', 'consultas', 'ventas', 'bot', 'clientes'],
      cta: { label: 'Armar plan con atención →', href: '#contratar' },
      related: ['que-incluye-gestion', 'aprobar-contenido', 'sistemas-medida']
    },
    {
      id: 'decidir-publicaciones',
      category: 'redes',
      q: '¿Cómo deciden qué publicar cada mes?',
      short: 'Partimos de tu marca, tus productos más fuertes y las dudas reales de tus clientes.',
      a: 'Al comenzar relevamos tu identidad visual, público objetivo, diferenciales y las preguntas que te hacen todos los días por WhatsApp o Instagram. Con eso armamos un calendario equilibrado entre contenido de valor, confianza, muestra de productos/servicios y llamados a la acción para generar consultas.',
      tags: ['que publican', 'estrategia', 'ideas', 'guiones', 'planificacion', 'grilla', 'calendario', 'rubro', 'nicho', 'tono', 'marca', 'contenido'],
      cta: { label: 'Ver enfoque del estudio →', href: '#enfoque' },
      related: ['aprobar-contenido', 'enviar-material', 'no-tengo-fotos']
    },
    {
      id: 'frecuencia-historias',
      category: 'redes',
      q: '¿Cómo funcionan las historias y los reels del mes?',
      short: 'Combinamos alcance (Reels), estética (Feed) y cercanía diaria (Historias).',
      a: 'Los Reels ayudan a llegar a personas nuevas que todavía no te siguen; los posteos de feed consolidan tu catálogo y credibilidad; y las historias sostienen la relación diaria con encuestas, saludos acordes al horario, música y recordatorios de venta. Todo se coordina en la frecuencia que definas al armar tu plan.',
      tags: ['historias', 'story', 'stories', 'storie', 'reel', 'reels', 'frecuencia', 'cuantos posteos', 'cuantos reels', 'por semana', 'por dia', 'alcance', 'musica', 'video'],
      cta: { label: 'Elegir frecuencia →', href: '#contratar' },
      related: ['que-incluye-gestion', 'calidad-fotos', 'cambiar-fecha-post']
    },

    // ── CONTENIDO Y FOTOS ────────────────────────────────────────────────────
    {
      id: 'aprobar-contenido',
      category: 'contenido',
      q: '¿Puedo revisar y aprobar el contenido antes de que se publique?',
      short: 'Sí, ves todo ordenado en tu calendario del Panel de Clientes sin caos por WhatsApp.',
      a: 'Tu Panel de Clientes incluye la vista previa de tu perfil y tu calendario de publicaciones. Así podés revisar cómo queda tu feed, validar fechas y textos, y pedir ajustes si algo no te cierra, evitando idas y vueltas desordenadas por WhatsApp.',
      tags: ['aprobar', 'aprobacion', 'revisar', 'antes de publicar', 'vista previa', 'preview', 'autorizar', 'ver', 'feed', 'validar', 'corregir', 'edicion', 'cambios'],
      cta: { label: 'Conocer el Panel Clientes →', href: '/client' },
      related: ['cambiar-fecha-post', 'enviar-material', 'panel-clientes']
    },
    {
      id: 'cambiar-fecha-post',
      category: 'contenido',
      q: '¿Puedo cambiar el día o el horario de una publicación programada?',
      short: 'Sí, en segundos desde Tu Calendario de Publicaciones en el panel.',
      a: 'Desde la sección "Tu Calendario de Publicaciones" dentro del Panel de Clientes tocás cualquier post programado y elegís el nuevo día y horario al instante. No hace falta mandar correos ni esperar al día siguiente.',
      tags: ['cambiar fecha', 'cambiar dia', 'reprogramar', 'mover', 'horario', 'hora', 'calendario', 'programado', 'publicacion', 'post', 'fecha', 'retrasar', 'adelantar'],
      cta: { label: 'Abrir Panel Clientes →', href: '/client' },
      related: ['aprobar-contenido', 'panel-clientes', 'sumar-servicios']
    },
    {
      id: 'calidad-fotos',
      category: 'contenido',
      q: '¿Qué calidad deben tener mis fotos y videos?',
      short: 'Usá la cámara trasera, buena luz natural y envialas sin compresión de WhatsApp.',
      a: 'Para que tu marca se vea impecable sin necesidad de una producción cara:\n• Usá la cámara trasera del celular (nunca la selfie si podés evitarlo).\n• Grabá o sacá fotos con luz natural cerca de una ventana o al aire libre.\n• Limpiá el lente antes de grabar.\n• Evitá reenviarlas por WhatsApp porque baja la calidad; mejor subilas directo desde tu panel o Google Drive.\nDentro de tu panel también tenés una guía visual de ángulos recomendados.',
      tags: ['calidad', 'fotos', 'foto', 'videos', 'video', 'camara', 'luz', 'resolucion', 'pixelada', 'borrosa', 'angulos', 'whatsapp', 'compresion', 'grabar', 'material'],
      cta: { label: 'Ver antes y después →', href: '#comparativa' },
      related: ['enviar-material', 'no-tengo-fotos', 'que-incluye-gestion']
    },
    {
      id: 'enviar-material',
      category: 'contenido',
      q: '¿Cómo envío mis fotos, videos y logo al equipo?',
      short: 'Desde tu celular o Drive directo al panel, para mantener la calidad original.',
      a: 'Podés subir tu material desde el celular o compartirlo mediante carpeta de Google Drive vinculada a tu cuenta. Nuestro equipo selecciona las mejores tomas, hace los recortes y ediciones necesarias, escribe el texto y programa cada publicación.',
      tags: ['enviar', 'subir', 'cargar', 'mandar', 'drive', 'google drive', 'fotos', 'videos', 'logo', 'material', 'archivos', 'donde subo', 'compartir'],
      cta: { label: 'Ir al Panel Clientes →', href: '/client' },
      related: ['calidad-fotos', 'no-tengo-fotos', 'aprobar-contenido']
    },
    {
      id: 'no-tengo-fotos',
      category: 'contenido',
      q: '¿Qué pasa si todavía no tengo fotos profesionales?',
      short: 'No hace falta estudio fotográfico: arrancamos con lo que tenés y te guiamos.',
      a: 'La mayoría de las marcas empiezan con fotos sacadas desde el celular. Nosotros te indicamos qué tomas simples hacer en 10 minutos, mejoramos iluminación y encuadre, y combinamos tus fotos con piezas editoriales y diseño gráfico para que tu feed dé un salto visual inmediato.',
      tags: ['no tengo fotos', 'sin fotos', 'profesionales', 'estudio', 'fotografo', 'banco de imagenes', 'diseño', 'celular', 'empezar de cero', 'principiante'],
      cta: { label: 'Ver ejemplos reales →', href: '#comparativa' },
      related: ['calidad-fotos', 'enviar-material', 'decidir-publicaciones']
    },

    // ── TIENDAS, WEB Y ADS ───────────────────────────────────────────────────
    {
      id: 'tienda-online',
      category: 'web',
      q: '¿Cómo funciona el servicio de Tienda Online (TiendaCloud)?',
      short: 'Catálogo listo para vender, conectado a Instagram, stock ordenado y SEO en Google.',
      a: 'Armamos y gestionamos tu Tienda Online profesional con catálogo, carrito, promociones, control de stock y posicionamiento en Google. La conectamos con tu perfil de Instagram para que cada consulta o publicación pueda terminar directamente en una compra.',
      tags: ['tienda', 'tienda online', 'tiendacloud', 'ecommerce', 'e-commerce', 'catalogo', 'carrito', 'vender online', 'productos', 'stock', 'promos', 'cuotas', 'web ventas'],
      cta: { label: 'Ver Tienda Online →', href: '/servicios/tienda-online' },
      related: ['actualizar-productos', 'landing-page', 'meta-google-ads']
    },
    {
      id: 'actualizar-productos',
      category: 'web',
      q: '¿Cómo pido cargar o actualizar productos en mi tienda?',
      short: 'Desde el bloque de Tienda Online en tu panel o con un ticket en categoría Contenido/Tienda.',
      a: 'Cuando tengas nuevos ingresos, cambios de precio o productos sin stock, podés solicitar la actualización desde el bloque de tu Tienda Online dentro del Panel de Clientes o abriendo un ticket en Soporte bajo la categoría de Contenido/Tienda. Nuestro equipo lo aplica y te avisa cuando está publicado.',
      tags: ['cargar productos', 'actualizar productos', 'precios tienda', 'stock', 'nuevo producto', 'modificar tienda', 'subir producto', 'catalogo'],
      cta: { label: 'Abrir Soporte', href: '/soporte', action: 'support' },
      related: ['tienda-online', 'soporte-tecnico', 'panel-clientes']
    },
    {
      id: 'landing-page',
      category: 'web',
      q: '¿Qué incluyen las páginas web y landing pages?',
      short: 'Diseño a medida pensado para convertir visitas en consultas + dominio propio de regalo.',
      a: 'Diseñamos páginas rápidas y claras para móvil y computadora, con estructura persuasiva, prueba social/reseñas, SEO base y botón directo a WhatsApp o agenda. Además, al encargar tu landing page incluimos dominio propio de regalo.',
      tags: ['landing', 'landing page', 'pagina web', 'sitio web', 'web', 'dominio', 'dominio propio', 'gratis', 'regalo', 'sitio', 'convertir', 'turnos', 'whatsapp'],
      cta: { label: 'Ver Landing Pages →', href: '/servicios/landing-page' },
      related: ['meta-google-ads', 'google-maps', 'tienda-online']
    },
    {
      id: 'meta-google-ads',
      category: 'web',
      q: '¿Cómo funcionan las campañas de Meta Ads y Google Ads?',
      short: 'Pauta segmentada para llegar a personas con intención real de compra.',
      a: 'Combinamos dos canales complementarios:\n• **Google Ads**: captura a quienes ya están buscando exactamente tu servicio o producto en Google.\n• **Meta Ads (Instagram y Facebook)**: genera demanda local o nacional mostrando tus mejores anuncios a públicos segmentados.\nOptimizamos creatividades y presupuesto para mejorar el alcance y reducir el costo por consulta.',
      tags: ['ads', 'meta ads', 'google ads', 'publicidad', 'pauta', 'anuncios', 'anuncio', 'campaña', 'campañas', 'trafico', 'lead', 'leads', 'facebook ads', 'instagram ads', 'inversion'],
      cta: { label: 'Ver Publicidad →', href: '/servicios/publicidad' },
      related: ['landing-page', 'google-maps', 'sumar-servicios']
    },
    {
      id: 'google-maps',
      category: 'web',
      q: '¿Ayudan a posicionar mi negocio en Google Maps?',
      short: 'Sí, optimizamos tu ficha para que te encuentren primero en tu zona.',
      a: 'Si tenés local, consultorio o atendés por zona, optimizamos tu presencia en Google Maps (categorías, descripción, fotos, horarios y enlace de contacto) para ganar visibilidad local frente a quienes buscan un negocio cerca.',
      tags: ['google maps', 'maps', 'mapa', 'local', 'zona', 'cerca', 'ficha google', 'perfil negocio', 'seo local', 'reseñas', 'ubicacion'],
      cta: { label: 'Ver Google Maps →', href: '/servicios/google-maps' },
      related: ['landing-page', 'meta-google-ads', 'tienda-online']
    },

    // ── PANEL Y APP ──────────────────────────────────────────────────────────
    {
      id: 'panel-clientes',
      category: 'panel',
      q: '¿Qué es el Panel de Clientes y cómo ingreso?',
      short: 'Tu espacio privado para ver calendario, feed, pagos y soporte; entrás con Google.',
      a: 'El Panel de Clientes es tu centro de control privado en Karen Studio. Desde ahí podés ver tu calendario y reprogramar publicaciones, previsualizar tu perfil, consultar tus estadísticas, cargar comprobantes de pago y enviar tickets. Podés iniciar sesión fácilmente con tu cuenta de Google para mantener tu acceso seguro.',
      tags: ['panel', 'panel clientes', 'ingresar', 'entrar', 'login', 'acceso', 'acceder', 'google', 'sesion', 'cuenta', 'usuario', 'contraseña', 'pass', 'clave', 'dashboard'],
      cta: { label: 'Entrar al Panel Clientes →', href: '/client' },
      related: ['app-android', 'aprobar-contenido', 'seguridad-datos']
    },
    {
      id: 'app-android',
      category: 'panel',
      q: '¿Tienen aplicación para instalar en el celular?',
      short: 'Sí, podés descargar la app oficial para Android (APK) directo desde la web.',
      a: 'Sí. Tenemos nuestra app oficial de Karen Studio para Android (descarga directa en APK desde el botón de abajo). Además, la plataforma funciona como web app desde cualquier navegador en iPhone o computadora, sin ocupar espacio extra.',
      tags: ['app', 'aplicacion', 'android', 'apk', 'descargar', 'instalar', 'celular', 'celu', 'telefono', 'movil', 'iphone', 'ios', 'pwa', 'play store'],
      cta: { label: 'Descargar App Android (APK) ↓', href: '/downloads/karen-studio.apk', download: 'karen-studio.apk' },
      related: ['panel-clientes', 'soporte-tecnico', 'enviar-material']
    },

    // ── SEGURIDAD Y SOPORTE ──────────────────────────────────────────────────
    {
      id: 'seguridad-datos',
      category: 'soporte',
      q: '¿Quién ve mis tickets y qué tan seguros están mis datos?',
      short: 'Cada ticket y cuenta es 100% privado entre vos y Dirección de Karen Studio.',
      a: 'Tu información comercial, comprobantes y tickets de soporte son completamente privados entre tu cuenta y el equipo de Dirección. También podés consultar en cualquier momento nuestra Política de Privacidad y Condiciones del Servicio desde el pie de página.',
      tags: ['seguridad', 'privacidad', 'datos', 'quien ve', 'confidencial', 'privado', 'seguro', 'proteccion', 'terminos', 'politica', 'eliminacion', 'borrado'],
      cta: { label: 'Ver Política de Privacidad →', href: '/politica-de-privacidad' },
      related: ['panel-clientes', 'soporte-tecnico', 'contacto-paises']
    },
    {
      id: 'soporte-tecnico',
      category: 'soporte',
      q: '¿Cómo pido ayuda o hago un reclamo de soporte?',
      short: 'Abrí un ticket desde el Centro de Soporte y nuestro equipo responde en el día.',
      a: 'Podés abrir un ticket en cualquier momento desde el Centro de Soporte (/soporte) o tocando el botón flotante de ayuda. Los tickets técnicos y urgentes notifican de inmediato a Dirección para revisar y resolver cualquier inconveniente lo antes posible.',
      tags: ['soporte', 'ayuda', 'ticket', 'reclamo', 'problema', 'falla', 'error', 'tecnico', 'no funciona', 'urgente', 'contacto', 'escribir', 'whatsapp', 'email', 'correo', 'mail', 'hola'],
      cta: { label: 'Ir al Centro de Soporte →', href: '/soporte', action: 'support' },
      related: ['seguridad-datos', 'actualizar-productos', 'contacto-paises']
    },
    {
      id: 'sistemas-medida',
      category: 'web',
      q: '¿Desarrollan sistemas o automatizaciones a medida?',
      short: 'Sí: integraciones, stock, CRM, alertas y herramientas pensadas para tu negocio.',
      a: 'Además de marketing y redes, desarrollamos soluciones a medida para resolver tareas que hoy te quitan horas: tiendas conectadas con WhatsApp, sincronización de stock, planillas/CRM ordenados, alertas de vencimientos y reportes claros. Contanos tu proceso y armamos la propuesta.',
      tags: ['sistema', 'sistemas', 'a medida', 'automatizacion', 'automatizar', 'desarrollo', 'integracion', 'crm', 'planilla', 'reportes', 'alertas', 'proyecto', 'custom', 'software'],
      cta: { label: 'Ver Sistemas a Medida →', href: '/servicios/sistemas-a-medida' },
      related: ['dm-comentarios', 'tienda-online', 'soporte-tecnico']
    },
    {
      id: 'contacto-paises',
      category: 'soporte',
      q: '¿En qué países trabajan y cómo los contacto?',
      short: 'Base en Palermo Soho (Buenos Aires) con atención a toda LATAM y España.',
      a: 'Estamos en Palermo Soho, Buenos Aires (Argentina) y acompañamos marcas en toda Latinoamérica y España (como Argentina, Uruguay, Brasil y más). Podés escribirnos por el Centro de Soporte o al correo hola@karenstudio.com.',
      tags: ['pais', 'paises', 'donde estan', 'ubicacion', 'buenos aires', 'argentina', 'palermo', 'uruguay', 'españa', 'espana', 'latam', 'internacional', 'exterior', 'horario', 'atencion', 'correo', 'mail', 'email'],
      cta: { label: 'Escribir a hola@karenstudio.com', href: 'mailto:hola@karenstudio.com' },
      related: ['soporte-tecnico', 'metodos-pago', 'armar-plan']
    }
  ];

  // Sinónimos y equivalencias coloquiales para potenciar la inteligencia del chatbot
  const FAQ_SYNONYMS = {
    precio: ['sale', 'cuesta', 'vale', 'tarifa', 'presupuesto', 'cotizacion', 'cotizar', 'cuanto', 'valor', 'plata', 'inversion', 'monto', 'cobran'],
    pago: ['pagar', 'abonar', 'transferencia', 'banco', 'cbu', 'alias', 'usdt', 'cripto', 'crypto', 'tether', 'binance', 'comprobante', 'recibo', 'factura', 'hash', 'dolar', 'dolares'],
    cancelar: ['baja', 'pausar', 'suspender', 'permanencia', 'contrato', 'atadura', 'ataduras', 'dejar', 'cortar', 'salir'],
    panel: ['entrar', 'ingresar', 'login', 'sesion', 'acceder', 'acceso', 'clave', 'pass', 'contrasena', 'usuario', 'dashboard', 'cliente', 'clientes'],
    app: ['aplicacion', 'android', 'apk', 'descargar', 'instalar', 'celular', 'celu', 'telefono', 'movil', 'iphone', 'ios', 'pwa'],
    redes: ['instagram', 'ig', 'insta', 'community', 'cm', 'social', 'seguidores', 'perfil', 'cuenta', 'feed'],
    reels: ['reel', 'video', 'videos', 'tiktok', 'short', 'clip', 'clips'],
    historias: ['historia', 'story', 'stories', 'storie'],
    fotos: ['foto', 'imagen', 'imagenes', 'camara', 'luz', 'resolucion', 'calidad', 'drive', 'material', 'angulos'],
    aprobar: ['aprobacion', 'revisar', 'preview', 'autorizar', 'validar', 'corregir', 'editar', 'vista'],
    calendario: ['fecha', 'dia', 'hora', 'horario', 'reprogramar', 'mover', 'programar', 'programado', 'grilla'],
    dm: ['dms', 'mensaje', 'mensajes', 'inbox', 'privado', 'directo', 'comentario', 'comentarios', 'responder', 'atencion'],
    tienda: ['tiendacloud', 'ecommerce', 'catalogo', 'carrito', 'producto', 'productos', 'stock', 'vender', 'shop'],
    web: ['landing', 'pagina', 'paginas', 'sitio', 'dominio', 'url', 'homepage'],
    ads: ['publicidad', 'pauta', 'anuncio', 'anuncios', 'campana', 'campanas', 'meta', 'facebook', 'google', 'trafico', 'lead', 'leads'],
    maps: ['mapa', 'ubicacion', 'local', 'zona', 'cerca', 'ficha'],
    soporte: ['ayuda', 'ticket', 'reclamo', 'problema', 'falla', 'error', 'bug', 'urgente', 'contacto', 'escribir', 'whatsapp', 'wsp', 'wp', 'mail', 'email', 'correo'],
    seguridad: ['privacidad', 'datos', 'confidencial', 'seguro', 'proteccion', 'terminos', 'politica'],
    medida: ['sistema', 'sistemas', 'automatizacion', 'automatizar', 'crm', 'integracion', 'desarrollo', 'software', 'custom'],
    pais: ['paises', 'argentina', 'uruguay', 'espana', 'latam', 'mexico', 'chile', 'colombia', 'brasil', 'palermo', 'buenos', 'aires', 'horario']
  };

  window.KS_FAQS_DATA = {
    categories: FAQ_CATEGORIES,
    items: FAQ_ITEMS,
    synonyms: FAQ_SYNONYMS
  };
})();
