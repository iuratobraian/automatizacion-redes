/* Catálogo visual curado de stock (Pixabay + Pexels) por nicho para la Fábrica de Reels.
 * Reemplaza búsquedas pobres de 1 palabra (ej. "trading") o frases largas por consultas cortas
 * en inglés (2–4 palabras) organizadas por intención: core (núcleo del rubro), lifestyle
 * (escenas aspiracionales y de calidad visual) y pain (problemas/fricción acorde al rubro).
 *
 * Módulo UMD: funciona en el navegador (window.StockNicheCatalog) y en Node (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.StockNicheCatalog = api;
  if (typeof window !== 'undefined' && window !== root) window.StockNicheCatalog = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
  'use strict';

  const norm = s => String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const seedOf = str => {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  const clampWords = (q, max = 4) => String(q || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .slice(0, max)
    .join(' ');

  const unique = list => {
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      const q = clampWords(raw, 4);
      const k = q.toLowerCase();
      if (!q || seen.has(k)) continue;
      seen.add(k);
      out.push(q);
    }
    return out;
  };

  const rotate = (list, seed) => {
    if (!list.length) return [];
    const start = Math.abs(Number(seed) || 0) % list.length;
    return list.slice(start).concat(list.slice(0, start));
  };

  const NICHES = {
    marketing: {
      label: 'Marketing y Ventas',
      core: [
        'digital marketing laptop',
        'social media smartphone',
        'business team meeting',
        'creative studio office',
        'content creator filming',
        'online advertising screen'
      ],
      lifestyle: [
        'entrepreneurs working laptop',
        'business success celebration',
        'modern office workspace',
        'female entrepreneur leading',
        'remote work coffee',
        'online shopping smartphone',
        'luxury watch office',
        'airplane travel window',
        'planner notebook desk',
        'city skyline sunset',
        'handshake business deal',
        'artificial intelligence screen'
      ],
      pain: [
        'stressed entrepreneur laptop',
        'tired office desk',
        'frustrated business phone'
      ],
      chips: [
        { label: 'Emprendedores con laptop', q: 'entrepreneurs working laptop' },
        { label: 'Éxito empresarial', q: 'business success celebration' },
        { label: 'Redes sociales', q: 'social media smartphone' },
        { label: 'Trabajo con café', q: 'remote work coffee' },
        { label: 'Compras online', q: 'online shopping smartphone' },
        { label: 'Reunión y cierre', q: 'handshake business deal' },
        { label: 'Emprendimiento femenino', q: 'female entrepreneur leading' },
        { label: 'Viajes y libertad', q: 'airplane travel window' },
        { label: 'Lujo y relojes', q: 'luxury watch office' },
        { label: 'Atardecer inspirador', q: 'city skyline sunset' }
      ]
    },
    trading: {
      label: 'Trading y Gestión de Riesgo',
      core: [
        'stock market chart',
        'trader laptop screen',
        'candlestick chart monitor',
        'wall street exchange',
        'financial analysis desk',
        'trading terminal graphs',
        'stock exchange ticker',
        'forex trading screen',
        'financial data analytics',
        'bitcoin crypto screen'
      ],
      lifestyle: [
        'stock market monitor',
        'financial analysis laptop',
        'modern office workspace',
        'wall street exchange',
        'trader analyzing chart',
        'business planning desk',
        'financial news screen',
        'notebook pen desk',
        'stock exchange ticker'
      ],
      pain: [
        'stressed trader screen',
        'red stock chart',
        'financial loss graph'
      ],
      chips: [
        { label: 'Autos de alta gama', q: 'luxury sports car' },
        { label: 'Yates navegando', q: 'yacht sailing ocean' },
        { label: 'Mansiones con pileta', q: 'luxury mansion pool' },
        { label: 'Wall Street', q: 'wall street exchange' },
        { label: 'Motos de agua', q: 'jet ski ocean' },
        { label: 'Restaurante premium', q: 'fine dining restaurant' },
        { label: 'Jet privado', q: 'private jet luxury' },
        { label: 'Reloj de lujo', q: 'luxury watch close up' },
        { label: 'Penthouse ciudad', q: 'penthouse city view' },
        { label: 'Gráficos y velas', q: 'stock market chart' }
      ]
    },
    dinero: {
      label: 'Dinero Personal y Ahorro',
      core: [
        'counting cash money',
        'personal finance notebook',
        'credit card payment',
        'piggy bank savings',
        'calculator budget desk',
        'mobile banking phone'
      ],
      lifestyle: [
        'luxury apartment interior',
        'couple enjoying coffee',
        'beach vacation freedom',
        'modern city skyline',
        'peaceful morning coffee',
        'fine dining dinner',
        'shopping bags luxury',
        'first class travel'
      ],
      pain: [
        'paying bills stressed',
        'empty wallet close up',
        'worried woman calculator'
      ],
      chips: [
        { label: 'Contando dinero', q: 'counting cash money' },
        { label: 'Ahorro y metas', q: 'piggy bank savings' },
        { label: 'Presupuesto en cuaderno', q: 'personal finance notebook' },
        { label: 'Banca en celular', q: 'mobile banking phone' },
        { label: 'Viaje y libertad', q: 'beach vacation freedom' },
        { label: 'Depto moderno', q: 'luxury apartment interior' },
        { label: 'Estrés de cuentas', q: 'paying bills stressed' }
      ]
    },
    ia: {
      label: 'IA y Automatización',
      core: [
        'artificial intelligence screen',
        'futuristic technology data',
        'software developer coding',
        'modern robot hand',
        'digital network glowing',
        'laptop dashboard analytics'
      ],
      lifestyle: [
        'sleek tech workspace',
        'modern office night',
        'cyber city neon',
        'minimalist desk setup',
        'engineer working studio',
        'smartphone future interface',
        'server room lights',
        'glass skyscraper city'
      ],
      pain: [
        'overwhelmed worker laptop',
        'late night coding',
        'busy office papers'
      ],
      chips: [
        { label: 'Inteligencia artificial', q: 'artificial intelligence screen' },
        { label: 'Robots modernos', q: 'modern robot hand' },
        { label: 'Código y software', q: 'software developer coding' },
        { label: 'Escritorio tech', q: 'sleek tech workspace' },
        { label: 'Ciudad futurista', q: 'cyber city neon' },
        { label: 'Dashboard digital', q: 'laptop dashboard analytics' },
        { label: 'Servidores y datos', q: 'server room lights' }
      ]
    },
    emprendimiento: {
      label: 'Emprendimiento y Negocios',
      core: [
        'small business owner',
        'startup team meeting',
        'founder working laptop',
        'modern office desk',
        'handshake business deal',
        'notebook strategy planning'
      ],
      lifestyle: [
        'business success celebration',
        'corporate skyscraper glass',
        'executive walking city',
        'luxury car arrival',
        'modern coffee shop',
        'female leader office',
        'rooftop city view',
        'business travel airport'
      ],
      pain: [
        'stressed business owner',
        'working late office',
        'tired founder desk'
      ],
      chips: [
        { label: 'Dueño de negocio', q: 'small business owner' },
        { label: 'Equipo startup', q: 'startup team meeting' },
        { label: 'Celebrando logros', q: 'business success celebration' },
        { label: 'Acuerdo y apretón', q: 'handshake business deal' },
        { label: 'Edificios corporativos', q: 'corporate skyscraper glass' },
        { label: 'Ejecutivo en ciudad', q: 'executive walking city' },
        { label: 'Café de negocios', q: 'modern coffee shop' }
      ]
    },
    productividad: {
      label: 'Productividad y Hábitos',
      core: [
        'writing planner notebook',
        'minimalist desk setup',
        'typing laptop morning',
        'reading book coffee',
        'time management clock',
        'sticky notes planning'
      ],
      lifestyle: [
        'morning sunlight window',
        'running sunrise outdoor',
        'healthy breakfast desk',
        'calm workspace plants',
        'meditation morning home',
        'journaling peaceful room',
        'modern library study',
        'pour over coffee'
      ],
      pain: [
        'messy desk papers',
        'tired person phone',
        'late night alarm'
      ],
      chips: [
        { label: 'Agenda y planificación', q: 'writing planner notebook' },
        { label: 'Escritorio minimalista', q: 'minimalist desk setup' },
        { label: 'Lectura y café', q: 'reading book coffee' },
        { label: 'Correr al amanecer', q: 'running sunrise outdoor' },
        { label: 'Rutina de mañana', q: 'morning sunlight window' },
        { label: 'Café filtrado', q: 'pour over coffee' },
        { label: 'Organización y foco', q: 'time management clock' }
      ]
    },
    creadores: {
      label: 'Creación de Contenido y Redes',
      core: [
        'filming smartphone tripod',
        'content creator studio',
        'video editing laptop',
        'camera lens close up',
        'podcast microphone talking',
        'ring light filming'
      ],
      lifestyle: [
        'influencer cafe lifestyle',
        'photographer city sunset',
        'creative desk camera',
        'modern studio neon',
        'travel vlogger beach',
        'aesthetic coffee shop',
        'behind scenes studio',
        'recording audio desk'
      ],
      pain: [
        'tired editor screen',
        'low battery phone',
        'creative block notebook'
      ],
      chips: [
        { label: 'Grabando con celular', q: 'filming smartphone tripod' },
        { label: 'Estudio de creador', q: 'content creator studio' },
        { label: 'Editando video', q: 'video editing laptop' },
        { label: 'Micrófono podcast', q: 'podcast microphone talking' },
        { label: 'Cámara y lente', q: 'camera lens close up' },
        { label: 'Aro de luz', q: 'ring light filming' },
        { label: 'Vlog de viaje', q: 'travel vlogger beach' }
      ]
    },
    finanzas: {
      label: 'Educación Financiera',
      core: [
        'financial chart laptop',
        'investment analysis desk',
        'business office meeting',
        'real estate investment',
        'reading financial news',
        'stock ticker screen'
      ],
      lifestyle: [
        'skyscraper glass district',
        'luxury penthouse view',
        'executive suit walking',
        'modern architecture lobby',
        'luxury car city',
        'fine dining business',
        'classic watch wrist',
        'golf course sunset'
      ],
      pain: [
        'confused charts screen',
        'stressed office desk',
        'calculator bills night'
      ],
      chips: [
        { label: 'Análisis financiero', q: 'investment analysis desk' },
        { label: 'Gráficos de bolsa', q: 'financial chart laptop' },
        { label: 'Distrito financiero', q: 'skyscraper glass district' },
        { label: 'Inversión inmobiliaria', q: 'real estate investment' },
        { label: 'Reloj clásico', q: 'classic watch wrist' },
        { label: 'Ejecutivo moderno', q: 'executive suit walking' },
        { label: 'Penthouse con vista', q: 'luxury penthouse view' }
      ]
    },
    psicologia: {
      label: 'Psicología y Mentalidad',
      core: [
        'calm meditation breathing',
        'journaling peaceful morning',
        'therapy conversation sofa',
        'mindful walking nature',
        'reading book quiet',
        'reflective window rain'
      ],
      lifestyle: [
        'sunrise mountain view',
        'ocean waves calm',
        'forest sunlight walk',
        'cozy tea window',
        'zen garden stones',
        'woman smiling sunset',
        'peaceful lake morning',
        'soft candlelight evening'
      ],
      pain: [
        'anxious person window',
        'overthinking night bed',
        'stressed head hands'
      ],
      chips: [
        { label: 'Respiración y calma', q: 'calm meditation breathing' },
        { label: 'Amanecer en montaña', q: 'sunrise mountain view' },
        { label: 'Mar tranquilo', q: 'ocean waves calm' },
        { label: 'Caminata en bosque', q: 'forest sunlight walk' },
        { label: 'Escribir diario', q: 'journaling peaceful morning' },
        { label: 'Té junto a ventana', q: 'cozy tea window' },
        { label: 'Conversación terapéutica', q: 'therapy conversation sofa' }
      ]
    },
    tendencias: {
      label: 'Tendencias Virales y Formatos',
      core: [
        'scrolling smartphone screen',
        'filming vertical video',
        'neon studio lighting',
        'social media creator',
        'modern editing desk',
        'young friends phone'
      ],
      lifestyle: [
        'city night lights',
        'street fashion walking',
        'cool cafe aesthetic',
        'concert crowd lights',
        'stylish studio dance',
        'rooftop sunset party',
        'luxury car night',
        'modern art gallery'
      ],
      pain: [
        'bored scrolling phone',
        'tired creator night',
        'empty studio lights'
      ],
      chips: [
        { label: 'Scroll en celular', q: 'scrolling smartphone screen' },
        { label: 'Luces neón estudio', q: 'neon studio lighting' },
        { label: 'Ciudad de noche', q: 'city night lights' },
        { label: 'Moda urbana', q: 'street fashion walking' },
        { label: 'Café estético', q: 'cool cafe aesthetic' },
        { label: 'Grabando reels', q: 'filming vertical video' },
        { label: 'Auto de noche', q: 'luxury car night' }
      ]
    },
    estetica: {
      label: 'Estética, Belleza y Cuidado',
      core: [
        'skincare facial serum',
        'beauty salon treatment',
        'manicure nail salon',
        'makeup brush close up',
        'facial massage spa',
        'hair styling salon'
      ],
      lifestyle: [
        'luxury spa interior',
        'glowing skin portrait',
        'cosmetic bottles aesthetic',
        'silk robe morning',
        'minimalist skincare flatlay',
        'mirror beauty routine',
        'rose petals water',
        'minimalist bathroom luxury'
      ],
      pain: [
        'dry skin mirror',
        'tired face morning',
        'messy vanity table'
      ],
      chips: [
        { label: 'Sérum y skincare', q: 'skincare facial serum' },
        { label: 'Spa de lujo', q: 'luxury spa interior' },
        { label: 'Masaje facial', q: 'facial massage spa' },
        { label: 'Uñas y manicura', q: 'manicure nail salon' },
        { label: 'Piel luminosa', q: 'glowing skin portrait' },
        { label: 'Cosmética estética', q: 'cosmetic bottles aesthetic' },
        { label: 'Salón de pelo', q: 'hair styling salon' }
      ]
    },
    gastronomia: {
      label: 'Gastronomía y Locales',
      core: [
        'chef plating food',
        'restaurant kitchen flame',
        'artisan coffee pour',
        'fresh pasta cooking',
        'gourmet burger close up',
        'cocktail bartender pouring'
      ],
      lifestyle: [
        'fine dining restaurant',
        'friends dinner toast',
        'luxury rooftop bar',
        'bakery croissant fresh',
        'pizza wood oven',
        'sushi chef slicing',
        'wine glass pouring',
        'cafe terrace sunny'
      ],
      pain: [
        'empty restaurant tables',
        'busy chef rush',
        'messy kitchen sink'
      ],
      chips: [
        { label: 'Chef emplatando', q: 'chef plating food' },
        { label: 'Restaurante premium', q: 'fine dining restaurant' },
        { label: 'Fuego en cocina', q: 'restaurant kitchen flame' },
        { label: 'Café artesanal', q: 'artisan coffee pour' },
        { label: 'Tragos de autor', q: 'cocktail bartender pouring' },
        { label: 'Brindis con vino', q: 'wine glass pouring' },
        { label: 'Pizza al horno', q: 'pizza wood oven' }
      ]
    },
    fitness: {
      label: 'Salud, Fitness y Entrenamiento',
      core: [
        'gym workout weights',
        'athlete running track',
        'woman yoga stretching',
        'boxing bag training',
        'dumbbell close up',
        'fitness coach training'
      ],
      lifestyle: [
        'running sunrise beach',
        'healthy meal prep',
        'athletic body silhouette',
        'modern luxury gym',
        'mountain trail running',
        'swimming pool lap',
        'protein smoothie pour',
        'outdoor calisthenics park'
      ],
      pain: [
        'exhausted athlete rest',
        'stretching sore back',
        'early alarm gym'
      ],
      chips: [
        { label: 'Pesas en gym', q: 'gym workout weights' },
        { label: 'Correr al amanecer', q: 'running sunrise beach' },
        { label: 'Yoga y estiramiento', q: 'woman yoga stretching' },
        { label: 'Boxeo entrenamiento', q: 'boxing bag training' },
        { label: 'Gym de lujo', q: 'modern luxury gym' },
        { label: 'Comida saludable', q: 'healthy meal prep' },
        { label: 'Trail de montaña', q: 'mountain trail running' }
      ]
    },
    inmobiliaria: {
      label: 'Inmobiliaria y Propiedades',
      core: [
        'modern luxury house',
        'apartment interior design',
        'real estate keys',
        'living room sunlit',
        'architect blueprint desk',
        'modern kitchen marble'
      ],
      lifestyle: [
        'luxury mansion pool',
        'penthouse city view',
        'villa ocean terrace',
        'modern glass facade',
        'infinity pool sunset',
        'minimalist bedroom luxury',
        'rooftop garden apartment',
        'drone neighborhood homes'
      ],
      pain: [
        'empty old room',
        'moving boxes stressed',
        'signing contract close up'
      ],
      chips: [
        { label: 'Mansión con pileta', q: 'luxury mansion pool' },
        { label: 'Casa moderna', q: 'modern luxury house' },
        { label: 'Penthouse ciudad', q: 'penthouse city view' },
        { label: 'Villa frente al mar', q: 'villa ocean terrace' },
        { label: 'Cocina de mármol', q: 'modern kitchen marble' },
        { label: 'Living luminoso', q: 'living room sunlit' },
        { label: 'Entrega de llaves', q: 'real estate keys' }
      ]
    },
    moda: {
      label: 'Moda, Indumentaria y Estilo',
      core: [
        'fashion model walking',
        'clothing rack boutique',
        'fabric texture close up',
        'styling outfit mirror',
        'leather bag detail',
        'fashion studio shoot'
      ],
      lifestyle: [
        'luxury boutique interior',
        'street style paris',
        'sunglasses sunset portrait',
        'tailored suit detail',
        'high heels walking',
        'jewelry gold close up',
        'editorial fashion lighting',
        'designer watch wrist'
      ],
      pain: [
        'messy closet clothes',
        'indecisive outfit mirror',
        'ironing shirt rush'
      ],
      chips: [
        { label: 'Modelo desfilando', q: 'fashion model walking' },
        { label: 'Boutique de lujo', q: 'luxury boutique interior' },
        { label: 'Street style', q: 'street style paris' },
        { label: 'Traje sastre', q: 'tailored suit detail' },
        { label: 'Accesorios dorados', q: 'jewelry gold close up' },
        { label: 'Sesión editorial', q: 'fashion studio shoot' },
        { label: 'Perchero boutique', q: 'clothing rack boutique' }
      ]
    },
    salud: {
      label: 'Salud y Atención Profesional',
      core: [
        'doctor consultation clinic',
        'modern medical clinic',
        'dentist smiling patient',
        'physiotherapy session',
        'healthy food bowl',
        'stethoscope desk clean'
      ],
      lifestyle: [
        'calm wellness spa',
        'drinking water morning',
        'happy family park',
        'morning walk sunlight',
        'yoga breathing calm',
        'fresh fruit market',
        'peaceful sleep bedroom',
        'bright modern reception'
      ],
      pain: [
        'tired person desk',
        'headache stressed home',
        'waiting room clock'
      ],
      chips: [
        { label: 'Consulta médica', q: 'doctor consultation clinic' },
        { label: 'Clínica moderna', q: 'modern medical clinic' },
        { label: 'Odontología', q: 'dentist smiling patient' },
        { label: 'Kinesiología', q: 'physiotherapy session' },
        { label: 'Bienestar y agua', q: 'drinking water morning' },
        { label: 'Alimentación sana', q: 'healthy food bowl' }
      ]
    },
    servicios: {
      label: 'Servicios Profesionales y Oficios',
      core: [
        'customer service office',
        'professional handshake deal',
        'architect studio desk',
        'technician repair work',
        'consultant laptop meeting',
        'clean modern workshop'
      ],
      lifestyle: [
        'modern office lobby',
        'happy client smiling',
        'executive coffee meeting',
        'craftsman leather tool',
        'team celebrating office',
        'city office sunrise',
        'organized tool wall',
        'signing tablet contract'
      ],
      pain: [
        'ringing phone desk',
        'stressed manager papers',
        'broken pipe tool'
      ],
      chips: [
        { label: 'Atención al cliente', q: 'customer service office' },
        { label: 'Acuerdo profesional', q: 'professional handshake deal' },
        { label: 'Reunión consultor', q: 'consultant laptop meeting' },
        { label: 'Cliente satisfecho', q: 'happy client smiling' },
        { label: 'Taller moderno', q: 'clean modern workshop' },
        { label: 'Firma de contrato', q: 'signing tablet contract' }
      ]
    },
    ecommerce: {
      label: 'Tienda Online y E-commerce',
      core: [
        'online shopping smartphone',
        'packing shipping box',
        'warehouse delivery parcels',
        'credit card checkout',
        'unboxing package hands',
        'product photo studio'
      ],
      lifestyle: [
        'cosmetic product flatlay',
        'clothing boutique packaging',
        'courier delivering parcel',
        'happy customer unboxing',
        'modern minimalist store',
        'tech gadget display',
        'laptop online store',
        'gift box ribbon'
      ],
      pain: [
        'late night packing',
        'empty warehouse shelf',
        'delayed shipping box'
      ],
      chips: [
        { label: 'Compras por celular', q: 'online shopping smartphone' },
        { label: 'Armando envíos', q: 'packing shipping box' },
        { label: 'Unboxing paquete', q: 'unboxing package hands' },
        { label: 'Pago con tarjeta', q: 'credit card checkout' },
        { label: 'Foto de producto', q: 'product photo studio' },
        { label: 'Entrega a domicilio', q: 'courier delivering parcel' },
        { label: 'Cosméticos producto', q: 'cosmetic product flatlay' }
      ]
    },
    mascotas: {
      label: 'Mascotas y Veterinarias',
      core: [
        'happy dog portrait',
        'cute cat sofa',
        'veterinarian examining dog',
        'dog grooming bath',
        'puppy running grass',
        'feeding dog bowl'
      ],
      lifestyle: [
        'golden retriever sunset',
        'owner walking dog',
        'playful puppy park',
        'cat sleeping sunlight',
        'dog beach running',
        'cozy pet home',
        'dogs playing together',
        'cat playing toy'
      ],
      pain: [
        'sad dog window',
        'messy puppy shoe',
        'vet waiting room'
      ],
      chips: [
        { label: 'Perro feliz', q: 'happy dog portrait' },
        { label: 'Gato tierno', q: 'cute cat sofa' },
        { label: 'Veterinaria', q: 'veterinarian examining dog' },
        { label: 'Peluquería canina', q: 'dog grooming bath' },
        { label: 'Golden al atardecer', q: 'golden retriever sunset' },
        { label: 'Perro en la playa', q: 'dog beach running' }
      ]
    },
    educacion: {
      label: 'Educación y Cursos',
      core: [
        'online course laptop',
        'teacher explaining board',
        'student taking notes',
        'library books study',
        'workshop group table',
        'graduation celebration'
      ],
      lifestyle: [
        'aesthetic study desk',
        'modern university campus',
        'reading book sunlight',
        'coffee study notebook',
        'digital tablet notes',
        'speaker stage audience',
        'bright modern classroom',
        'success smiling student'
      ],
      pain: [
        'tired student books',
        'late night studying',
        'confused laptop notes'
      ],
      chips: [
        { label: 'Curso online', q: 'online course laptop' },
        { label: 'Tomando apuntes', q: 'student taking notes' },
        { label: 'Biblioteca y libros', q: 'library books study' },
        { label: 'Workshop grupal', q: 'workshop group table' },
        { label: 'Conferencia / charla', q: 'speaker stage audience' },
        { label: 'Escritorio de estudio', q: 'aesthetic study desk' }
      ]
    },
    turismo: {
      label: 'Turismo y Alojamientos',
      core: [
        'airplane window clouds',
        'luxury hotel lobby',
        'tropical beach drone',
        'hotel pool resort',
        'mountain cabin view',
        'suitcase airport travel'
      ],
      lifestyle: [
        'yacht sailing ocean',
        'infinity pool sunset',
        'european street cafe',
        'resort breakfast balcony',
        'city skyline night',
        'desert dunes sunset',
        'snow chalet fireplace',
        'couple exploring city'
      ],
      pain: [
        'crowded airport line',
        'packing suitcase rush',
        'rainy window travel'
      ],
      chips: [
        { label: 'Avión y nubes', q: 'airplane window clouds' },
        { label: 'Playa paradisíaca', q: 'tropical beach drone' },
        { label: 'Resort con pileta', q: 'hotel pool resort' },
        { label: 'Yate en el mar', q: 'yacht sailing ocean' },
        { label: 'Cabaña montaña', q: 'mountain cabin view' },
        { label: 'Pileta infinita', q: 'infinity pool sunset' },
        { label: 'Calles europeas', q: 'european street cafe' }
      ]
    },
    automotor: {
      label: 'Autos, Talleres y Concesionarias',
      core: [
        'luxury sports car',
        'car detailing polish',
        'mechanic garage engine',
        'car showroom lights',
        'sports car driving',
        'car dashboard night'
      ],
      lifestyle: [
        'supercar sunset road',
        'convertible coastal drive',
        'luxury suv mountain',
        'car wheel close up',
        'motorcycle highway sunset',
        'car wash foam',
        'race track car',
        'city drive night'
      ],
      pain: [
        'car breakdown hood',
        'dashboard warning light',
        'flat tire road'
      ],
      chips: [
        { label: 'Deportivo de lujo', q: 'luxury sports car' },
        { label: 'Detailing y brillo', q: 'car detailing polish' },
        { label: 'Concesionaria', q: 'car showroom lights' },
        { label: 'Taller mecánico', q: 'mechanic garage engine' },
        { label: 'Ruta al atardecer', q: 'supercar sunset road' },
        { label: 'Manejando de noche', q: 'city drive night' },
        { label: 'Descapotable costa', q: 'convertible coastal drive' }
      ]
    },
    construccion: {
      label: 'Construcción y Reformas',
      core: [
        'construction site engineer',
        'architect blueprint plan',
        'interior renovation modern',
        'carpenter wood workshop',
        'concrete building structure',
        'home remodeling kitchen'
      ],
      lifestyle: [
        'modern house architecture',
        'luxury bathroom marble',
        'wood floor installation',
        'drone building timelapse',
        'minimalist concrete interior',
        'glass facade sunrise',
        'modern staircase design',
        'bright renovated living'
      ],
      pain: [
        'messy renovation dust',
        'old cracked wall',
        'unfinished brick room'
      ],
      chips: [
        { label: 'Obra e ingeniero', q: 'construction site engineer' },
        { label: 'Planos de arquitectura', q: 'architect blueprint plan' },
        { label: 'Reforma interior', q: 'interior renovation modern' },
        { label: 'Casa moderna', q: 'modern house architecture' },
        { label: 'Carpintería', q: 'carpenter wood workshop' },
        { label: 'Remodelación cocina', q: 'home remodeling kitchen' }
      ]
    },
    'legal-contable': {
      label: 'Estudios Legales y Contables',
      core: [
        'signing contract document',
        'lawyer office desk',
        'accounting calculator desk',
        'business meeting documents',
        'financial report laptop',
        'handshake office suit'
      ],
      lifestyle: [
        'modern law library',
        'city skyscraper office',
        'executive boardroom glass',
        'fountain pen signature',
        'confident lawyer portrait',
        'architecture courthouse',
        'organized desk folder',
        'luxury office evening'
      ],
      pain: [
        'stack of paperwork',
        'stressed tax forms',
        'late night documents'
      ],
      chips: [
        { label: 'Firma de contrato', q: 'signing contract document' },
        { label: 'Estudio jurídico', q: 'lawyer office desk' },
        { label: 'Contabilidad', q: 'accounting calculator desk' },
        { label: 'Sala de directorio', q: 'executive boardroom glass' },
        { label: 'Biblioteca legal', q: 'modern law library' },
        { label: 'Pluma estilográfica', q: 'fountain pen signature' }
      ]
    },
    eventos: {
      label: 'Eventos y Celebraciones',
      core: [
        'wedding dinner lights',
        'champagne toast party',
        'event table decoration',
        'dj stage lights',
        'catering food display',
        'crowd celebrating concert'
      ],
      lifestyle: [
        'sparklers night party',
        'luxury wedding venue',
        'floral centerpiece candle',
        'rooftop cocktail event',
        'confetti celebration slow',
        'outdoor string lights',
        'fashion gala evening',
        'dancing friends night'
      ],
      pain: [
        'empty event hall',
        'setting chairs rush',
        'rainy outdoor tent'
      ],
      chips: [
        { label: 'Casamiento luces', q: 'wedding dinner lights' },
        { label: 'Brindis champagne', q: 'champagne toast party' },
        { label: 'Decoración de mesas', q: 'event table decoration' },
        { label: 'DJ y escenario', q: 'dj stage lights' },
        { label: 'Bengalas de noche', q: 'sparklers night party' },
        { label: 'Fiesta en terraza', q: 'rooftop cocktail event' }
      ]
    },
    'frases-cotidianas': {
      label: 'Frases cotidianas',
      core: [
        'morning coffee window',
        'walking city street',
        'rain drops window',
        'cozy home sunlight',
        'friends laughing cafe',
        'evening sunset balcony'
      ],
      lifestyle: [
        'ocean waves sunset',
        'autumn park walk',
        'warm bakery morning',
        'reading book sofa',
        'city lights night',
        'tea cup steam',
        'peaceful road drive',
        'balcony plants morning'
      ],
      pain: [
        'tired evening couch',
        'cloudy sky window',
        'busy traffic night'
      ],
      chips: [
        { label: 'Café de mañana', q: 'morning coffee window' },
        { label: 'Lluvia en ventana', q: 'rain drops window' },
        { label: 'Paseo urbano', q: 'walking city street' },
        { label: 'Atardecer en el mar', q: 'ocean waves sunset' },
        { label: 'Amigos en café', q: 'friends laughing cafe' },
        { label: 'Lectura acogedora', q: 'reading book sofa' }
      ]
    },
    motivacion: {
      label: 'Frases motivadoras',
      core: [
        'running sunrise road',
        'mountain summit view',
        'athlete training hard',
        'person overlooking ocean',
        'city sunrise timelapse',
        'boxing workout focus'
      ],
      lifestyle: [
        'luxury sports car',
        'eagle soaring sky',
        'waves crashing cliffs',
        'golden hour forest',
        'celebrating mountain top',
        'yacht sunset horizon',
        'modern skyline dawn',
        'highway desert freedom'
      ],
      pain: [
        'walking rain alone',
        'exhausted runner rest',
        'stormy ocean waves'
      ],
      chips: [
        { label: 'Correr al amanecer', q: 'running sunrise road' },
        { label: 'Cima de montaña', q: 'mountain summit view' },
        { label: 'Contemplando el mar', q: 'person overlooking ocean' },
        { label: 'Entrenamiento intenso', q: 'athlete training hard' },
        { label: 'Auto de lujo', q: 'luxury sports car' },
        { label: 'Amanecer en ciudad', q: 'city sunrise timelapse' }
      ]
    },
    interaccion: {
      label: 'Frases para interactuar',
      core: [
        'coffee cup table',
        'friends talking cafe',
        'typing smartphone chat',
        'cozy living morning',
        'notebook pen desk',
        'smiling portrait natural'
      ],
      lifestyle: [
        'sunset beach silhouette',
        'city cafe terrace',
        'aesthetic desk coffee',
        'dinner table friends',
        'rooftop city evening',
        'morning sunlight room',
        'walking sunny park',
        'warm cafe lights'
      ],
      pain: [
        'thinking person window',
        'waiting phone table',
        'quiet empty cafe'
      ],
      chips: [
        { label: 'Café en mesa', q: 'coffee cup table' },
        { label: 'Charla con amigos', q: 'friends talking cafe' },
        { label: 'Escribiendo mensaje', q: 'typing smartphone chat' },
        { label: 'Atardecer en playa', q: 'sunset beach silhouette' },
        { label: 'Terraza de café', q: 'city cafe terrace' },
        { label: 'Retrato sonriente', q: 'smiling portrait natural' }
      ]
    },
    'buenos-dias': {
      label: 'Buenos días (Mañana)',
      core: [
        'morning coffee sunrise',
        'sunlight window curtain',
        'breakfast table sunny',
        'city sunrise timelapse',
        'pour over coffee',
        'fresh flowers morning'
      ],
      lifestyle: [
        'beach sunrise waves',
        'mountain morning mist',
        'running morning park',
        'balcony coffee view',
        'luxury hotel breakfast',
        'croissant espresso cafe'
      ],
      pain: [
        'morning alarm clock',
        'sleepy person bed',
        'cloudy morning window'
      ],
      chips: [
        { label: 'Café al amanecer', q: 'morning coffee sunrise' },
        { label: 'Sol en ventana', q: 'sunlight window curtain' },
        { label: 'Desayuno soleado', q: 'breakfast table sunny' },
        { label: 'Playa amanecer', q: 'beach sunrise waves' },
        { label: 'Montaña con niebla', q: 'mountain morning mist' }
      ]
    },
    'buenas-tardes': {
      label: 'Buenas tardes (Tarde)',
      core: [
        'golden hour city',
        'afternoon coffee cafe',
        'sunny street walk',
        'warm light window',
        'working laptop cafe',
        'park sunlight trees'
      ],
      lifestyle: [
        'rooftop sunset drink',
        'ocean golden hour',
        'beach palm sunset',
        'convertible road sunset',
        'terrace cafe friends',
        'mountain golden light'
      ],
      pain: [
        'tired afternoon desk',
        'busy traffic street',
        'hot sun city'
      ],
      chips: [
        { label: 'Hora dorada ciudad', q: 'golden hour city' },
        { label: 'Café de la tarde', q: 'afternoon coffee cafe' },
        { label: 'Terraza atardecer', q: 'rooftop sunset drink' },
        { label: 'Mar hora dorada', q: 'ocean golden hour' },
        { label: 'Parque soleado', q: 'park sunlight trees' }
      ]
    },
    'buenas-noches': {
      label: 'Buenas noches (Noche)',
      core: [
        'city lights night',
        'cozy candle night',
        'moon clouds night',
        'rain window night',
        'warm lamp bedroom',
        'night skyline timelapse'
      ],
      lifestyle: [
        'luxury hotel night',
        'starry sky mountain',
        'fireplace cozy evening',
        'quiet ocean moonlight',
        'penthouse night view',
        'tea evening calm'
      ],
      pain: [
        'insomnia night bed',
        'late clock night',
        'working dark laptop'
      ],
      chips: [
        { label: 'Luces de ciudad', q: 'city lights night' },
        { label: 'Velas acogedoras', q: 'cozy candle night' },
        { label: 'Cielo estrellado', q: 'starry sky mountain' },
        { label: 'Chimenea de noche', q: 'fireplace cozy evening' },
        { label: 'Penthouse nocturno', q: 'penthouse night view' }
      ]
    },
    general: {
      label: 'General / Negocios',
      core: [
        'modern office workspace',
        'business team meeting',
        'entrepreneur working laptop',
        'smartphone social media',
        'city skyline sunset',
        'coffee shop laptop'
      ],
      lifestyle: [
        'luxury sports car',
        'yacht sailing ocean',
        'modern architecture glass',
        'fine dining restaurant',
        'airplane window clouds',
        'luxury hotel lobby'
      ],
      pain: [
        'stressed worker laptop',
        'busy office desk',
        'tired person phone'
      ],
      chips: [
        { label: 'Oficina moderna', q: 'modern office workspace' },
        { label: 'Emprendedor laptop', q: 'entrepreneur working laptop' },
        { label: 'Reunión de equipo', q: 'business team meeting' },
        { label: 'Autos de lujo', q: 'luxury sports car' },
        { label: 'Yates navegando', q: 'yacht sailing ocean' },
        { label: 'Ciudad atardecer', q: 'city skyline sunset' }
      ]
    }
  };

  const ALIASES = {
    'negocio': 'emprendimiento',
    'negocios': 'emprendimiento',
    'emprender': 'emprendimiento',
    'startup': 'emprendimiento',
    'pyme': 'emprendimiento',
    'ventas': 'marketing',
    'publicidad': 'marketing',
    'ks-disenos': 'marketing',
    'ks': 'marketing',
    'cripto': 'trading',
    'crypto': 'trading',
    'bitcoin': 'trading',
    'bolsa': 'trading',
    'forex': 'trading',
    'inversiones': 'trading',
    'inversion': 'finanzas',
    'educacion-financiera': 'finanzas',
    'ahorro': 'dinero',
    'finanzas-personales': 'dinero',
    'automatizacion': 'ia',
    'inteligencia-artificial': 'ia',
    'tecnologia': 'ia',
    'tech': 'ia',
    'habitos': 'productividad',
    'organizacion': 'productividad',
    'redes': 'creadores',
    'contenido': 'creadores',
    'instagram': 'creadores',
    'viral': 'tendencias',
    'virales': 'tendencias',
    'belleza': 'estetica',
    'unas': 'estetica',
    'piel': 'estetica',
    'skincare': 'estetica',
    'spa': 'estetica',
    'peluqueria': 'estetica',
    'restaurante': 'gastronomia',
    'restaurant': 'gastronomia',
    'comida': 'gastronomia',
    'cocina': 'gastronomia',
    'cafe': 'gastronomia',
    'bar': 'gastronomia',
    'gym': 'fitness',
    'gimnasio': 'fitness',
    'entrenamiento': 'fitness',
    'deporte': 'fitness',
    'propiedades': 'inmobiliaria',
    'bienes-raices': 'inmobiliaria',
    'real-estate': 'inmobiliaria',
    'arquitectura': 'construccion',
    'reformas': 'construccion',
    'obra': 'construccion',
    'indumentaria': 'moda',
    'ropa': 'moda',
    'estilo': 'moda',
    'clinica': 'salud',
    'medico': 'salud',
    'odontologia': 'salud',
    'tienda': 'ecommerce',
    'tienda-online': 'ecommerce',
    'ventas-online': 'ecommerce',
    'veterinaria': 'mascotas',
    'perros': 'mascotas',
    'gatos': 'mascotas',
    'cursos': 'educacion',
    'clases': 'educacion',
    'viajes': 'turismo',
    'hotel': 'turismo',
    'alojamiento': 'turismo',
    'autos': 'automotor',
    'auto': 'automotor',
    'taller': 'automotor',
    'concesionaria': 'automotor',
    'abogados': 'legal-contable',
    'contadores': 'legal-contable',
    'legal': 'legal-contable',
    'contable': 'legal-contable',
    'fiestas': 'eventos',
    'casamientos': 'eventos',
    'bodas': 'eventos',
    'mentalidad': 'psicologia',
    'bienestar': 'psicologia',
    'motivador': 'motivacion',
    'cotidianas': 'frases-cotidianas',
    'comunidad': 'interaccion',
    'oficios': 'servicios',
    'saludo-hora': 'buenos-dias'
  };

  // Conceptos concretos para afinar búsquedas por frase o narración (siempre cortos: 2–3 palabras y con límites de palabra)
  const PHRASE_CONCEPTS = [
    [/\b(autos?|coches?|ferrari|lamborghini|porsche|deportivos?)\b/, 'luxury sports car'],
    [/\b(yates?|barcos?|mar|mares|naveg\w*)\b/, 'yacht sailing ocean'],
    [/\b(mansion(?:es)?|casa de lujo|piletas?|piscinas?|penthouse)\b/, 'luxury mansion pool'],
    [/\b(moto de agua|jet\s?ski)\b/, 'jet ski ocean'],
    [/\b(wall street|bolsa|nasdaq|acciones)\b/, 'wall street exchange'],
    [/\b(jet privado|avion(?:es)?|vuelos?|viaj\w*)\b/, 'private jet luxury'],
    [/\b(restaurantes?|cenar|gastronomia|alta cocina)\b/, 'fine dining restaurant'],
    [/\b(reloj(?:es)?|rolex|lujo|millonari\w*)\b/, 'luxury watch close up'],
    [/\b(grafic\w*|velas?|chart|tendenc\w*|soporte|resistenc\w*|indicador\w*)\b/, 'stock market chart'],
    [/\b(cripto\w*|bitcoin|btc|eth)\b/, 'bitcoin crypto screen'],
    [/\b(perd[ei]\w*|quem\w*|liquid\w*|error\w*)\b/, 'red stock chart'],
    [/\b(celular\w*|telefon\w*|notific\w*|whatsapp|mensajes?|dm|instagram|redes)\b/, 'social media smartphone'],
    [/\b(laptop\w*|computadora\w*|pantalla\w*|monitor\w*|software)\b/, 'entrepreneur working laptop'],
    [/\b(compr[ao]\w*|tienda\w*|carrito|envios?|pedidos?|paquetes?)\b/, 'online shopping smartphone'],
    [/\b(clientes?|ventas?|vend[ei]\w*|cierre\w*|acuerdos?)\b/, 'handshake business deal'],
    [/\b(equipos?|reuni\w*|oficina\w*|estrateg\w*)\b/, 'business team meeting'],
    [/\b(agendas?|plan(?:es|ific\w*)?|diarios?|anot\w*|organiz\w*|rutinas?)\b/, 'planner notebook desk'],
    [/\b(entren\w*|ejercic\w*|gym|gimnasio|correr|corriendo|corro|corres)\b/, 'gym workout weights'],
    [/\b(comida\w*|cocin\w*|platos?|recetas?)\b/, 'chef plating food'],
    [/\b(piel|facial\w*|belleza|serum|estetica)\b/, 'skincare facial serum'],
    [/\b(casas?|deptos?|departamentos?|propiedad\w*|alquil\w*)\b/, 'modern luxury house'],
    [/\b(perros?|gatos?|mascotas?|vet|veterinari\w*)\b/, 'happy dog portrait'],
    [/\b(aprend\w*|estudi\w*|cursos?|clases?|libros?)\b/, 'reading book coffee'],
    [/\b(cafe\w*|manana\w*)\b/, 'morning coffee window'],
    [/\b(noches?|ciudad\w*)\b/, 'city lights night'],
    [/\b(atardecer\w*|playas?|paisajes?|libertad)\b/, 'city skyline sunset'],
    [/\b(feliz|felices|logr\w*|exito\w*|celebr\w*)\b/, 'business success celebration']
  ];

  // Keywords que no aportan valor cuando se mezclan con otro nicho
  const LUXURY_OK_NICHES = new Set(['trading', 'dinero', 'finanzas', 'emprendimiento', 'marketing', 'inmobiliaria', 'automotor', 'turismo', 'motivacion', 'eventos', 'moda']);

  const escRe = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hasWholePhrase = (text, phrase) => {
    const p = String(phrase || '').replace(/-/g, ' ').trim();
    if (!p) return false;
    return new RegExp(`(?:^|[\\s-])${escRe(p)}(?:$|[\\s-])`).test(text);
  };

  function resolveNiche(raw) {
    const k = norm(raw);
    if (!k) return { id: 'general', ...NICHES.general };
    if (NICHES[k]) return { id: k, ...NICHES[k] };
    const slug = k.replace(/\s+/g, '-');
    if (NICHES[slug]) return { id: slug, ...NICHES[slug] };
    if (ALIASES[k]) return { id: ALIASES[k], ...NICHES[ALIASES[k]] };
    if (ALIASES[slug]) return { id: ALIASES[slug], ...NICHES[ALIASES[slug]] };

    // Búsqueda por palabra/frase completa (más larga primero) para evitar falsos positivos tipo "redes" -> "ia" o "casa" -> "ia"
    const keys = Object.keys(NICHES).filter(id => id !== 'general').sort((a, b) => b.length - a.length);
    const byId = keys.find(id => hasWholePhrase(k, id));
    if (byId) return { id: byId, ...NICHES[byId] };
    const aliasesSorted = Object.keys(ALIASES).sort((a, b) => b.length - a.length);
    const byAlias = aliasesSorted.find(a => hasWholePhrase(k, a));
    if (byAlias) {
      const target = ALIASES[byAlias];
      return { id: target, ...NICHES[target] };
    }
    return { id: 'general', ...NICHES.general };
  }

  function listNiches() {
    const order = [
      'trading', 'marketing', 'emprendimiento', 'dinero', 'finanzas', 'ia',
      'creadores', 'productividad', 'tendencias', 'psicologia', 'estetica',
      'gastronomia', 'fitness', 'inmobiliaria', 'moda', 'salud', 'servicios',
      'ecommerce', 'mascotas', 'educacion', 'turismo', 'automotor',
      'construccion', 'legal-contable', 'eventos', 'frases-cotidianas',
      'motivacion', 'interaccion', 'buenos-dias', 'buenas-tardes', 'buenas-noches'
    ];
    return order
      .filter(id => NICHES[id])
      .map(id => ({ id, label: NICHES[id].label, chips: NICHES[id].chips.slice() }));
  }

  const FINANCE_CONCEPT_NICHES = new Set(['trading', 'dinero', 'finanzas']);

  function conceptFromText(text, nicheId) {
    const s = norm(text);
    if (!s) return '';
    for (const [re, q] of PHRASE_CONCEPTS) {
      if (!re.test(s)) continue;
      // Evitar conceptos de trading/finanzas en nichos no financieros (ej. "error" o "perdidos" en bienestar/marketing)
      if (!FINANCE_CONCEPT_NICHES.has(nicheId) && /red stock chart|stock market chart|wall street exchange|bitcoin crypto/.test(q)) {
        if (q === 'red stock chart') return 'person stressed desk';
        continue;
      }
      // Evitar conceptos de lujo extremo en nichos clínicos/mascotas/bienestar si aparece una palabra accidental
      if (!LUXURY_OK_NICHES.has(nicheId) && /luxury sports car|yacht|jet ski|private jet|mansion/.test(q)) continue;
      return q;
    }
    return '';
  }

  function queriesForStage(nicheRaw, stage = {}, row = {}) {
    const niche = resolveNiche(nicheRaw || row.topicId || row.topic || '');
    const stName = String(stage.stage || '').toUpperCase();
    const intent = String(stage.visualIntent || '').toLowerCase();
    const seed = seedOf(`${row.id || ''}|${row.hook || ''}|${stName}|${intent}`);

    const text = `${stage.narration || ''} ${stage.headline || ''}`;
    const boost = conceptFromText(text, niche.id);

    const core = rotate(niche.core, seed);
    const lifestyle = rotate(niche.lifestyle, seed >>> 2);
    const pain = rotate(niche.pain, seed >>> 3);

    const isPain = stName === 'PROBLEMA' || intent === 'relatable_pain';
    const isHero = stName === 'HOOK' || stName === 'CTA' || intent === 'attention_arrest' || intent === 'brand_close';

    const list = [];
    if (isPain) {
      list.push(...pain.slice(0, 2));
      if (boost && !/celebration|yacht|mansion/.test(boost)) list.push(boost);
      list.push(...core.slice(0, 2), ...lifestyle.slice(0, 1));
    } else if (isHero) {
      list.push(...lifestyle.slice(0, 3));
      if (boost) list.push(boost);
      list.push(...core.slice(0, 2));
    } else {
      if (boost) list.push(boost);
      list.push(core[0], lifestyle[0], core[1], lifestyle[1], core[2]);
    }
    return unique(list).slice(0, 6);
  }

  const STRICT_CORE_NICHES = new Set(['trading', 'finanzas', 'dinero', 'legal-contable', 'salud', 'educacion', 'estetica', 'marketing']);

  function queriesForReel(nicheRaw, row = {}, count = 6) {
    const niche = resolveNiche(nicheRaw || row.topicId || row.topic || '');
    const seed = seedOf(`${row.id || ''}|${row.hook || ''}|${niche.id}`);
    const core = rotate(niche.core, seed >>> 3);
    const pain = rotate(niche.pain || [], seed >>> 1);
    const life = rotate(niche.lifestyle, seed);
    const mixed = [];
    if (STRICT_CORE_NICHES.has(niche.id)) {
      mixed.push(...core, ...pain);
    } else {
      const maxLen = Math.max(core.length, life.length);
      for (let i = 0; i < maxLen; i++) {
        if (core[i]) mixed.push(core[i]);
        if (life[i]) mixed.push(life[i]);
      }
    }
    return unique(mixed).slice(0, Math.max(1, Number(count) || 6));
  }

  function queryForPhrase(nicheRaw, phraseText = '', seed = 0) {
    const niche = resolveNiche(nicheRaw);
    const concept = conceptFromText(phraseText, niche.id);
    if (concept) return clampWords(concept, 4);
    const pool = STRICT_CORE_NICHES.has(niche.id)
      ? unique([...niche.core, ...(niche.pain || [])])
      : unique([...niche.core, ...niche.lifestyle]);
    const idx = Math.abs((Number(seed) || 0) + seedOf(phraseText)) % pool.length;
    return pool[idx] || niche.core[0] || 'modern office workspace';
  }

  return {
    NICHES,
    ALIASES,
    resolveNiche,
    listNiches,
    queriesForStage,
    queriesForReel,
    queryForPhrase
  };
});
