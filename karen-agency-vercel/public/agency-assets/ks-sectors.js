/* ks-sectors.js — Textos de las landing pages por sector (/servicios/<slug>). Solo datos; los dibuja servicios.html. */
window.KS_SECTORS = {
  'tienda-online': {
    slug: 'tienda-online', navLabel: 'Tienda Online', emoji: '🛍️',
    eyebrow: 'TIENDA ONLINE · CREACIÓN, MIGRACIÓN Y ADMINISTRACIÓN',
    title: 'Tu tienda online, armada o migrada por un equipo que se encarga de todo',
    lead: 'Si ya vendés online, pasamos tu tienda a TiendaCloud y nos ocupamos de la mudanza. Si todavía no tenés, creamos tu primera tienda a medida, lista para cobrar. Y si querés, después la administramos nosotros todos los meses.',
    image: '/agency-assets/srv-tiendacloud.webp', imageAlt: 'Tienda online personalizada TiendaCloud de Karen Studio',
    needs: ['migrar', 'tienda'],
    pains: [
      'Tu tienda actual te queda chica, te cobra comisiones o plantillas que no podés adaptar, y no sabés cómo mudarte sin perder productos ni posicionamiento.',
      'Querés vender online por primera vez pero no sabés por dónde empezar: plataforma, pagos, diseño, dominio, envíos.',
      'Cargar productos, actualizar precios y stock te come las horas que necesitás para atender tu negocio.'
    ],
    includes: [
      { icon: '🚚', title: 'Mudanza de tu tienda actual', text: 'Si venís de Tiendanube, Shopify, WooCommerce, Mercado Shops, Empretienda u otra, pasamos tu catálogo y te dejamos la tienda funcionando en TiendaCloud.' },
      { icon: '🆕', title: 'Tu primera tienda, de cero', text: 'Armamos la estructura, categorías y fichas de producto con vos, sin que tengas que saber nada de tecnología.' },
      { icon: '🛒', title: 'Catálogo y carrito', text: 'Un catálogo ordenado y un carrito simple para que comprar sea fácil desde el celular.' },
      { icon: '💳', title: 'Pagos para tus clientes', text: 'Cobrás por transferencia, MercadoPago o USDT, según lo que te sirva a vos y a tu público.' },
      { icon: '🎨', title: 'Diseño a medida', text: 'Una tienda con la identidad de tu marca, no una plantilla genérica igual a la de todos.' },
      { icon: '🌐', title: 'Dominio de regalo · NOVEDAD', text: 'Tu dominio propio (tumarca.com) va incluido gratis con el pago: lo registramos y conectamos nosotros. Si ya tenés uno, lo conectamos igual.' }
    ],
    process: [
      { title: 'Nos contás tu caso', text: 'Elegís el servicio online y nos decís si ya tenés tienda o es la primera.' },
      { title: 'Juntamos tu material', text: 'Nos pasás productos, logo y fotos; si ya vendés, nos ocupamos de exportar lo que haga falta de tu tienda actual.' },
      { title: 'Construimos y te mostramos', text: 'Armamos la tienda y la revisás en tu Panel Privado, donde pedís los ajustes.' },
      { title: 'Entrega en 7 a 10 días', text: 'Publicamos, conectamos el dominio y los medios de pago, y te queda lista para vender.' }
    ],
    forWho: ['Marcas que ya venden en otra plataforma y quieren más control', 'Emprendedores que lanzan su primera tienda', 'Negocios con local que quieren sumar ventas online', 'Marcas que quieren delegar la carga y el mantenimiento'],
    vsAgencies: [
      { them: 'Te piden armar todo vos y te entregan una plantilla', us: 'Diseño a medida y nosotros nos encargamos de la carga inicial' },
      { them: 'La mudanza queda por tu cuenta', us: 'Nos ocupamos de pasar tu tienda a TiendaCloud' },
      { them: 'Presupuestos que tardan días y cambian', us: 'Precio visible y contratación online en el momento' },
      { them: 'El dominio se cobra aparte', us: 'Dominio propio de regalo, incluido en el pago' },
      { them: 'Después de entregar, desaparecen', us: 'Podés sumar la administración mensual con inicio en 24 a 48 hs' },
      { them: 'Comunicación dispersa por mensajes y mails', us: 'Panel Privado de Cliente con todo ordenado en un solo lugar' }
    ],
    faq: [
      { q: 'Ya tengo tienda en otra plataforma: ¿pueden pasarla?', a: 'Sí. Pasamos tu tienda a TiendaCloud y nos ocupamos de la mudanza; el alcance exacto lo ajustamos con vos antes de empezar.' },
      { q: 'No tengo tienda: ¿empiezo desde cero?', a: 'Sí, es lo más común. Con tus productos y tu marca armamos la primera tienda completa.' },
      { q: '¿En cuánto tiempo está lista?', a: 'La entrega es de 7 a 10 días y el servicio se paga una sola vez.' },
      { q: '¿Cómo cobran mis clientes?', a: 'Por transferencia, MercadoPago o USDT, y la tienda queda conectada a tu dominio.' },
      { q: '¿El dominio se paga aparte?', a: 'No. El dominio propio va de regalo con tu tienda: lo registramos y conectamos nosotros, sin costo extra.' },
      { q: '¿Me ayudan a mantenerla después?', a: 'Sí, con la Administración Integral de Tienda Online y Web mensual: productos, precios, stock, banners, SEO técnico y soporte. Arranca en 24 a 48 hs.' }
    ],
    ctaTitle: 'Armemos tu tienda online',
    ctaText: 'Elegí si querés migrar o empezar de cero, mirá el precio al instante y contratalo online.'
  },
  'community-manager': {
    slug: 'community-manager', navLabel: 'Community Manager', emoji: '📱',
    eyebrow: 'COMMUNITY MANAGER · REDES SOCIALES MENSUALES',
    title: 'Tus redes manejadas por un equipo real, con tu aprobación en cada paso',
    lead: 'Nos ocupamos de tu Instagram y Threads todos los meses: contenido, edición, historias y comunidad. Vos armás el plan que necesitás y lo aprobás desde tu Panel Privado.',
    image: '/agency-assets/team-office.webp', imageAlt: 'Equipo de Karen Studio trabajando en la gestión de redes',
    needs: ['cm'],
    pains: [
      'Sabés que tenés que publicar, pero no te alcanza el tiempo y las redes quedan abandonadas semanas enteras.',
      'Los mensajes y comentarios se acumulan sin respuesta y se te escapan consultas de clientes.',
      'Contrataste a alguien suelto y terminás persiguiendo archivos y respuestas por WhatsApp.'
    ],
    includes: [
      { icon: '🖼️', title: 'Publicaciones de feed', text: 'Diseñamos y programamos las publicaciones de tu feed con la identidad de tu marca.' },
      { icon: '🎬', title: 'Reels con edición', text: 'Editamos tus reels a partir del material que nos pasás, con ritmo y estilo cuidados.' },
      { icon: '⭐', title: 'Historias diarias', text: 'Mantenemos tus historias activas todos los días para que tu cuenta siga viva.' },
      { icon: '💬', title: 'Gestión de comunidad', text: 'Atendemos comentarios y cuidamos tu perfil para que tu audiencia se sienta escuchada.' },
      { icon: '📥', title: 'Seguimiento de mensajes privados', text: 'Te ayudamos a no perder consultas que llegan por mensaje directo.' },
      { icon: '🧭', title: 'Dirección creativa y Panel Privado', text: 'Una línea creativa coherente, con calendario y aprobaciones en tu Panel Privado de Cliente.' }
    ],
    process: [
      { title: 'Armás tu plan', text: 'Elegís las cantidades de publicaciones, reels e historias que necesitás.' },
      { title: 'Conocemos tu marca', text: 'Definimos tono, estilo y objetivos para que el contenido suene a vos.' },
      { title: 'Aprobás en el panel', text: 'Ves el calendario y aprobás o pedís cambios antes de que se publique.' },
      { title: 'Publicamos y acompañamos', text: 'Publicamos, gestionamos la comunidad y ajustamos mes a mes.' }
    ],
    forWho: ['Comercios y marcas con poco tiempo para sus redes', 'Profesionales y consultorios que quieren presencia constante', 'Emprendimientos que recién empiezan y quieren un plan chico', 'Negocios que quieren ordenar su comunicación'],
    vsAgencies: [
      { them: 'Paquetes cerrados que no se adaptan', us: 'Armás tu plan eligiendo cantidades' },
      { them: 'Contratos largos y forzosos', us: 'Planes mensuales sin contratos forzosos' },
      { them: 'Todo por chat y archivos sueltos', us: 'Panel Privado con calendario y aprobaciones' },
      { them: 'Un freelancer que un día no contesta', us: 'Equipo humano real dirigido por Karen' },
      { them: 'Redes por un lado, web y ads por otro', us: 'Todo en un mismo lugar, con 10% de bonificación mensual al combinar con web o publicidad' }
    ],
    faq: [
      { q: '¿Con qué redes trabajan?', a: 'Gestionamos Instagram y Threads.' },
      { q: '¿Puedo empezar con algo chico?', a: 'Sí. Podés arrancar con un plan chico y subir cuando quieras.' },
      { q: '¿Tengo que aprobar lo que se publica?', a: 'Sí, desde tu Panel Privado ves el calendario y aprobás o pedís cambios.' },
      { q: '¿Hay contrato de permanencia?', a: 'No. Son planes mensuales sin contratos forzosos.' },
      { q: '¿Cómo pago?', a: 'Por transferencia, MercadoPago, tarjeta o USDT, y contratás online en el momento.' }
    ],
    ctaTitle: 'Armá tu plan de redes',
    ctaText: 'Elegí las cantidades, mirá el precio en vivo y empezá cuando quieras.'
  },
  'landing-page': {
    slug: 'landing-page', navLabel: 'Landing Page', emoji: '🚀',
    eyebrow: 'LANDING PAGE · CAPTÁ CONSULTAS, TURNOS Y VENTAS',
    title: 'Una página hecha a medida para que tus visitas se conviertan en consultas',
    lead: 'Diseñamos una landing page pensada para una sola cosa: que quien llega actúe. La conectamos con tu Instagram, tu WhatsApp y el pixel de medición, y te la entregamos en pocos días.',
    image: '/agency-assets/srv-landingpage.webp', imageAlt: 'Landing page a medida de alta conversión',
    needs: ['landing'],
    pains: [
      'Mandás gente a tu perfil o a un link genérico y se pierde antes de escribirte.',
      'No sabés qué visitas llegan ni cuáles terminan consultando, porque nada se mide.',
      'Una web completa te parece demasiado para lo que necesitás hoy.'
    ],
    includes: [
      { icon: '🎯', title: 'Diseño enfocado en convertir', text: 'Estructura clara con un mensaje, una propuesta y un llamado a la acción bien visible.' },
      { icon: '🎨', title: 'A medida de tu marca', text: 'Colores, textos e imágenes que reflejan tu negocio, sin plantillas repetidas.' },
      { icon: '📸', title: 'Conexión con Instagram', text: 'Tu perfil y tu contenido integrados para reforzar la confianza.' },
      { icon: '💬', title: 'Botón directo a WhatsApp', text: 'Quien te quiere consultar lo hace en un toque, con el mensaje ya armado.' },
      { icon: '📊', title: 'Pixel de medición', text: 'Instalamos el pixel para que puedas medir visitas y acciones, y usarlo después en publicidad.' },
      { icon: '📱', title: 'Pensada para el celular', text: 'Se ve y carga bien en el teléfono, que es desde donde entra casi todo el mundo.' },
      { icon: '🌐', title: 'Dominio de regalo · NOVEDAD', text: 'Tu landing con dominio propio (tumarca.com) incluido gratis en el pago. Si ya tenés uno, lo conectamos.' }
    ],
    process: [
      { title: 'Elegís el servicio', text: 'Lo contratás online y nos contás qué querés lograr con la página.' },
      { title: 'Armamos el contenido', text: 'Definimos mensaje, secciones y material con vos.' },
      { title: 'Revisás en el panel', text: 'Ves el avance y pedís ajustes desde tu Panel Privado.' },
      { title: 'Entrega en 4 a 6 días', text: 'Publicamos la landing con WhatsApp, Instagram y pixel funcionando.' }
    ],
    forWho: ['Profesionales que toman turnos o consultas', 'Comercios que lanzan una promoción o producto', 'Servicios locales que quieren captar contactos', 'Quienes preparan una campaña de publicidad'],
    vsAgencies: [
      { them: 'Semanas de ida y vuelta para una sola página', us: 'Entrega en 4 a 6 días, con plazo claro' },
      { them: 'Pagos mensuales por una página', us: 'Pago único' },
      { them: 'Presupuesto a pedido', us: 'Precio visible y contratación online' },
      { them: 'El dominio se cobra aparte', us: 'Dominio propio de regalo, incluido en el pago' },
      { them: 'Cambios que se pierden en los mensajes', us: 'Panel Privado para pedir y aprobar ajustes' },
      { them: 'Web, ads y redes con proveedores distintos', us: 'Un solo equipo para todo, con 10% de bonificación mensual al combinar redes con web o publicidad' }
    ],
    faq: [
      { q: '¿En cuánto tiempo la tengo?', a: 'La entrega es de 4 a 6 días.' },
      { q: '¿Es un pago mensual?', a: 'No, es un pago único.' },
      { q: '¿El dominio se paga aparte?', a: 'No. El dominio propio va de regalo con tu landing: lo registramos y conectamos nosotros.' },
      { q: '¿Sirve para tomar turnos o consultas?', a: 'Sí, está pensada para captar consultas, turnos o ventas, con acceso directo a tu WhatsApp.' },
      { q: '¿Puedo usarla para publicidad?', a: 'Sí. Con el pixel instalado queda lista para medir y para conectar con campañas.' },
      { q: '¿Cómo pago?', a: 'Por transferencia, MercadoPago, tarjeta o USDT.' }
    ],
    ctaTitle: 'Tené tu landing lista esta semana',
    ctaText: 'Contratala online, mirá el precio al instante y la recibís en 4 a 6 días.'
  },
  'publicidad': {
    slug: 'publicidad', navLabel: 'Publicidad', emoji: '📣',
    eyebrow: 'PUBLICIDAD · META ADS Y GOOGLE ADS',
    title: 'Campañas bien configuradas en Meta y Google para llegar a quien ya te busca',
    lead: 'Dejamos listas y lanzadas tus campañas en Meta Ads (Instagram y Facebook) y Google Ads (búsqueda), con una estructura ordenada y el seguimiento de conversiones activo.',
    image: '/agency-assets/srv-meta-google-ads.webp', imageAlt: 'Configuración de campañas en Meta Ads y Google Ads',
    needs: ['ads'],
    pains: [
      'Probaste promocionar publicaciones y no sabés si sirvió de algo.',
      'Las campañas que armaste solo gastan sin una estructura ni un objetivo claro.',
      'No tenés medición: no sabés qué anuncio trae consultas y cuál no.'
    ],
    includes: [
      { icon: '🏗️', title: 'Estructura de campañas', text: 'Armamos campañas, conjuntos y anuncios ordenados según tu objetivo.' },
      { icon: '📸', title: 'Meta Ads', text: 'Configuramos y lanzamos tus anuncios en Instagram y Facebook.' },
      { icon: '🔎', title: 'Google Ads en búsqueda', text: 'Llegás a quienes ya buscan lo que vendés, con anuncios en la búsqueda de Google.' },
      { icon: '🎯', title: 'Segmentación por intención', text: 'Pensamos el público según la intención de compra, no al azar.' },
      { icon: '📈', title: 'Seguimiento de conversiones', text: 'Dejamos configurada la medición para ver qué acciones generan tus anuncios.' },
      { icon: '🧩', title: 'Todo conectado', text: 'Si tenés tienda o landing con nosotros, la medición queda alineada con ellas.' }
    ],
    process: [
      { title: 'Definimos el objetivo', text: 'Nos contás qué querés conseguir: consultas, turnos o ventas.' },
      { title: 'Diseñamos la estructura', text: 'Planteamos campañas, públicos y mensajes para cada plataforma.' },
      { title: 'Configuramos y medimos', text: 'Armamos las cuentas, los anuncios y el seguimiento de conversiones.' },
      { title: 'Lanzamiento en 3 a 5 días', text: 'Activamos tus campañas y te entregamos todo explicado.' }
    ],
    forWho: ['Comercios que quieren vender más online', 'Servicios y profesionales que buscan consultas', 'Tiendas online con productos para empujar', 'Negocios con landing page o tienda ya armada'],
    vsAgencies: [
      { them: 'Cobran un porcentaje de tu inversión', us: 'Pago único de configuración; la pauta la pagás directo a Meta o Google' },
      { them: 'Nunca sabés a dónde va tu plata', us: 'Tu presupuesto va directo a las plataformas, con tu propia cuenta' },
      { them: 'Reportes que nadie entiende', us: 'Conversiones medidas y explicadas con claridad' },
      { them: 'Un especialista por plataforma', us: 'Meta y Google con un solo equipo' },
      { them: 'Presupuestos a pedido', us: 'Precio visible, contratación online y 10% de bonificación mensual al combinar redes con publicidad' }
    ],
    faq: [
      { q: '¿El precio incluye la inversión en anuncios?', a: 'No. Pagás una configuración única; el presupuesto de pauta lo abonás vos directo a Meta o Google.' },
      { q: '¿En qué plataformas trabajan?', a: 'Meta Ads (Instagram y Facebook) y Google Ads en búsqueda.' },
      { q: '¿En cuánto tiempo lanzan?', a: 'La entrega es de 3 a 5 días.' },
      { q: '¿Me prometen resultados?', a: 'No prometemos ventas ni cifras; dejamos las campañas bien armadas y medidas para que decidas con datos.' },
      { q: '¿Necesito tener web?', a: 'Ayuda mucho tener una landing o tienda, y podemos armarla con nosotros.' }
    ],
    ctaTitle: 'Lanzá tus campañas con base firme',
    ctaText: 'Contratá la configuración online y mirá el precio al instante.'
  },
  'google-maps': {
    slug: 'google-maps', navLabel: 'Google Maps', emoji: '📍',
    eyebrow: 'GOOGLE MAPS · POSICIONAMIENTO PARA NEGOCIOS LOCALES',
    title: 'Que te encuentren en Google Maps cuando buscan tu rubro cerca',
    lead: 'Optimizamos tu perfil de Google Business y lo mantenemos activo todos los meses, para que quien busca tu tipo de negocio en tu zona te vea y te elija.',
    image: '/agency-assets/hero-3d.webp', imageAlt: 'Posicionamiento de un negocio local en Google Maps',
    needs: ['maps'],
    pains: [
      'Tu local existe pero casi nadie lo encuentra cuando busca en Google Maps.',
      'Tu perfil tiene datos desactualizados, pocas fotos o horarios incorrectos.',
      'Las reseñas quedan sin respuesta y eso da mala imagen.'
    ],
    includes: [
      { icon: '🗂️', title: 'Perfil optimizado', text: 'Completamos y ordenamos tus datos de Google Business para que sean claros y consistentes.' },
      { icon: '🏷️', title: 'Categorías correctas', text: 'Elegimos las categorías que mejor describen tu negocio.' },
      { icon: '📷', title: 'Fotos', text: 'Cargamos y cuidamos las fotos de tu local, productos o servicios.' },
      { icon: '🕒', title: 'Horarios al día', text: 'Mantenemos horarios y datos de contacto actualizados.' },
      { icon: '📝', title: 'Publicaciones semanales', text: 'Publicamos novedades y promociones todas las semanas en tu perfil.' },
      { icon: '⭐', title: 'Respuesta a reseñas', text: 'Respondemos las reseñas de tus clientes con un tono cuidado y profesional.' }
    ],
    process: [
      { title: 'Revisamos tu perfil', text: 'Vemos cómo está hoy tu ficha y qué conviene mejorar.' },
      { title: 'Lo optimizamos', text: 'Ajustamos datos, categorías, fotos y horarios.' },
      { title: 'Empezamos en 48 hs', text: 'Arrancamos con las publicaciones y la gestión mensual.' },
      { title: 'Mantenemos activo', text: 'Publicamos cada semana y respondemos reseñas.' }
    ],
    forWho: ['Locales a la calle con dirección abierta al público', 'Gastronomía, belleza y salud', 'Comercios de barrio y servicios de zona', 'Profesionales con consultorio o estudio'],
    vsAgencies: [
      { them: 'Optimizan una vez y se olvidan', us: 'Gestión mensual con publicaciones semanales' },
      { them: 'Ignoran las reseñas', us: 'Respondemos cada reseña' },
      { them: 'Servicios sueltos y confusos', us: 'Todo en un mismo lugar: redes, web, publicidad y mapas' },
      { them: 'Contratos de permanencia', us: 'Planes mensuales sin contratos forzosos' },
      { them: 'Presupuesto a pedido', us: 'Precio visible, inicio en 48 hs y 10% de bonificación mensual al combinar redes con web o publicidad' }
    ],
    faq: [
      { q: '¿Sirve para cualquier negocio?', a: 'Está pensado para negocios con local a la calle, con dirección abierta al público. Es un requisito.' },
      { q: '¿Cuándo empiezan?', a: 'El inicio es en 48 hs.' },
      { q: '¿Qué hacen cada mes?', a: 'Mantenemos tu perfil, hacemos publicaciones semanales y respondemos reseñas.' },
      { q: '¿Prometen el primer puesto?', a: 'No. Optimizamos y mantenemos tu perfil con buenas prácticas, sin prometer posiciones.' },
      { q: '¿Hay permanencia?', a: 'No, es un plan mensual sin contratos forzosos.' }
    ],
    ctaTitle: 'Que tu local se vea en el mapa',
    ctaText: 'Contratá online, mirá el precio al instante y arrancamos en 48 hs.'
  },
  'sistemas-a-medida': {
    slug: 'sistemas-a-medida', navLabel: 'Sistemas a Medida', emoji: '⚙️',
    eyebrow: 'SISTEMAS A MEDIDA · HERRAMIENTAS PARA TU NEGOCIO',
    title: 'Herramientas hechas a tu medida para trabajar menos y ordenar más',
    lead: 'Armamos la herramienta que tu negocio necesita: tienda conectada con WhatsApp, stock al día, contactos en planilla o CRM, alertas y reportes. Se cotiza según el alcance.',
    image: '/agency-assets/srv-custom-automation.webp', imageAlt: 'Sistemas y automatizaciones a medida',
    needs: ['sistema'],
    pains: [
      'Llevás stock, pedidos y contactos en planillas sueltas que se desactualizan.',
      'Repetís a mano las mismas tareas todos los días y se te pasan vencimientos.',
      'Las herramientas de estantería no se adaptan a cómo trabaja tu negocio.'
    ],
    includes: [
      { icon: '🛒', title: 'Tienda conectada con WhatsApp', text: 'Los pedidos de tu tienda llegan y se gestionan desde WhatsApp.' },
      { icon: '📦', title: 'Stock al día', text: 'Tu inventario se actualiza para que no vendas lo que no tenés.' },
      { icon: '📇', title: 'Contactos en planilla o CRM', text: 'Ordenamos tus clientes y consultas en una planilla o en un CRM simple.' },
      { icon: '⏰', title: 'Alertas de vencimientos', text: 'Recibís avisos de pagos, renovaciones o fechas que no querés olvidar.' },
      { icon: '📊', title: 'Reportes', text: 'Informes claros con los datos de tu negocio para decidir mejor.' },
      { icon: '🧰', title: 'Pensado para vos', text: 'Se diseña según cómo trabajás, sin forzarte a cambiar tus hábitos.' }
    ],
    process: [
      { title: 'Nos contás el problema', text: 'Explicás qué tarea querés ordenar o automatizar.' },
      { title: 'Definimos el alcance', text: 'Acordamos qué incluye la herramienta y su precio.' },
      { title: 'La construimos', text: 'La armamos y la probás en tu Panel Privado.' },
      { title: 'Entrega y ajustes', text: 'La dejamos funcionando y la ajustamos con tu uso real.' }
    ],
    forWho: ['Comercios con stock y pedidos por WhatsApp', 'Negocios con clientes recurrentes y vencimientos', 'Equipos que viven entre planillas', 'Marcas que quieren reportes simples'],
    vsAgencies: [
      { them: 'Software genérico que no encaja', us: 'Herramienta hecha a la medida de tu negocio' },
      { them: 'Presupuestos opacos', us: 'Precio según alcance, definido antes de empezar' },
      { them: 'Cuesta hablar con quien programa', us: 'Equipo humano real dirigido por Karen' },
      { them: 'Todo disperso en distintos proveedores', us: 'Tienda, web, redes y sistemas en un mismo lugar' },
      { them: 'Entregan y no acompañan', us: 'Comunicación ordenada en tu Panel Privado de Cliente' }
    ],
    faq: [
      { q: '¿Cuánto cuesta?', a: 'Depende del alcance. Nos contás qué necesitás y lo definimos antes de empezar.' },
      { q: '¿Puedo conectar mi tienda con WhatsApp?', a: 'Sí, es uno de los casos más pedidos.' },
      { q: '¿Sirve si uso planillas?', a: 'Sí, podemos trabajar sobre tus planillas o pasarlas a un CRM simple.' },
      { q: '¿Puedo empezar por algo chico?', a: 'Sí. Conviene arrancar por la tarea que más tiempo te saca y crecer desde ahí.' },
      { q: '¿Cómo seguimos después?', a: 'Te acompañamos y ajustamos la herramienta con tu uso real.' }
    ],
    ctaTitle: 'Contanos qué querés ordenar',
    ctaText: 'Escribinos tu caso y armamos la herramienta a tu medida.'
  }
};
