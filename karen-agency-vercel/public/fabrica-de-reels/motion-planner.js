/* Planificador de contenido PROBLEMA → SOLUCIÓN para Motion Studio.
 *
 * De un tema (y opcionalmente un problema y una solución escritos por el usuario)
 * arma, con la misma historia, tres formatos listos para producir:
 *   - reel animado (escenas para HyperFrames)
 *   - carrusel de feed (láminas 4:5)
 *   - historias en cadena (cuadros 9:16)
 * más la descripción para Instagram con llamado a comentar una palabra clave.
 *
 * Es determinista (misma semilla = mismo resultado) y no necesita internet.
 */
(() => {
  const B = (o) => o;
  const BANKS = {
    marketing: B({
      noun: 'tus redes', lose: 'clientes', win: 'más consultas', stat: { n: 12, unit: ' h', label: 'Horas por semana' }, kw: ['GUIA', 'PLAN', 'QUIERO'],
      pains: ['Publicás sin estrategia', 'Cada reel te lleva horas', 'No sabés qué funciona', 'Dejás mensajes sin responder'],
      fixes: [['Definí 1 objetivo', 'Cada semana, una sola meta clara: consultas, ventas o seguidores.'], ['Hacé los reels en lote', 'Grabá una vez y producí varios contenidos en una tarde.'], ['Medí lo que importa', 'Guardados y compartidos pesan más que los likes.'], ['Automatizá respuestas', 'Un mensaje inicial automático no deja enfriar al interesado.']],
      before: ['Improvisás cada día', 'Sin métricas claras'], after: ['Calendario semanal', 'Decisiones con datos'], stampSub: 'y no requiere más tiempo', tags: '#marketingdigital #redessociales #instagram #contenido #estrategia'
    }),
    trading: B({
      noun: 'tu trading', lose: 'dinero', win: 'consistencia', stat: { n: 80, unit: '%', label: 'Pierden por emociones' }, kw: ['PLAN', 'GUIA', 'REGLAS'],
      pains: ['Operás sin plan escrito', 'Movés el stop por miedo', 'Querés recuperar con revancha', 'No llevás registro de trades'],
      fixes: [['Escribí tu plan', 'Entrada, stop y objetivo definidos antes de operar, no durante.'], ['Arriesgá poco por trade', 'Un porcentaje fijo y bajo evita que una mala racha te saque.'], ['Cerrá tras tu límite', 'Un tope diario de pérdida protege tu cuenta y tu cabeza.'], ['Llevá un diario', 'Revisar tus trades muestra patrones que hoy no ves.']],
      before: ['Decisiones emocionales', 'Pérdidas sin explicación'], after: ['Reglas claras', 'Resultados medibles'], stampSub: 'con disciplina, no con suerte', tags: '#trading #forex #disciplina #mercados #inversion'
    }),
    estetica: B({
      noun: 'tu agenda', lose: 'turnos', win: 'agenda llena', stat: { n: 30, unit: '%', label: 'Turnos que se caen' }, kw: ['TURNO', 'RESERVA', 'PRECIOS'],
      pains: ['Turnos que se cancelan', 'Consultas que no cierran', 'Fotos sin mostrar resultados', 'Respondés fuera de hora'],
      fixes: [['Confirmá 24 h antes', 'Un recordatorio automático baja las ausencias casi a cero.'], ['Mostrá antes y después', 'Los resultados reales generan más confianza que cualquier promo.'], ['Respondé con plantillas', 'Precios y horarios listos en un toque, sin perder la venta.'], ['Pedí reseñas', 'Cada clienta feliz es tu mejor publicidad.']],
      before: ['Agenda con huecos', 'Respuestas tardías'], after: ['Turnos confirmados', 'Clientas que vuelven'], stampSub: 'y se nota en tu agenda', tags: '#estetica #belleza #turnos #skincare #emprendedora'
    }),
    gastronomia: B({
      noun: 'tu local', lose: 'pedidos', win: 'más pedidos', stat: { n: 40, unit: '%', label: 'Mesas vacías' }, kw: ['MENU', 'PROMO', 'RESERVA'],
      pains: ['Fotos que no dan hambre', 'Menú difícil de encontrar', 'Horas muertas sin clientes', 'Pedidos por mensaje sin orden'],
      fixes: [['Foto con luz natural', 'Plato cerca de una ventana y a 45 grados: se ve mejor y vende más.'], ['Menú en un toque', 'Un enlace claro con precios evita preguntas repetidas.'], ['Promo de horario valle', 'Un incentivo para las horas flojas llena esas mesas.'], ['Ordená los pedidos', 'Una plantilla de pedido ahorra errores y tiempo.']],
      before: ['Mesas vacías', 'Pedidos desordenados'], after: ['Promos que llenan', 'Pedidos claros'], stampSub: 'sin gastar en publicidad', tags: '#gastronomia #restaurante #comida #foodie #emprendimiento'
    }),
    fitness: B({
      noun: 'tu entrenamiento', lose: 'progreso', win: 'resultados', stat: { n: 8, unit: ' sem', label: 'Para notar cambios' }, kw: ['RUTINA', 'PLAN', 'RETO'],
      pains: ['Entrenás sin rutina', 'Dejás todo al mes', 'Comés sin medir nada', 'Dormís poco y mal'],
      fixes: [['Elegí 3 días fijos', 'La constancia le gana a la intensidad: agendá y cumplí.'], ['Progresá cada semana', 'Subí un poco el peso o las repeticiones y anotalo.'], ['Priorizá la proteína', 'Es la base para recuperar y construir músculo.'], ['Cuidá tu sueño', 'Dormir bien es parte del entrenamiento.']],
      before: ['Sin constancia', 'Sin medir avances'], after: ['Rutina fija', 'Avances visibles'], stampSub: 'con constancia, no con magia', tags: '#fitness #entrenamiento #gym #salud #motivacion'
    }),
    inmobiliaria: B({
      noun: 'tus propiedades', lose: 'compradores', win: 'ventas', stat: { n: 70, unit: '%', label: 'Buscan primero online' }, kw: ['VISITA', 'LISTA', 'INFO'],
      pains: ['Fotos oscuras y torcidas', 'Precio sin explicar', 'Consultas que se enfrían', 'Sin recorrido en video'],
      fixes: [['Fotos con luz del día', 'Abrí cortinas, ordená y fotografiá en horizontal.'], ['Explicá el valor', 'Zona, metros y servicios justifican el precio.'], ['Respondé en minutos', 'El primero que contesta suele quedarse con la visita.'], ['Sumá un recorrido', 'Un video corto filtra interesados reales.']],
      before: ['Consultas frías', 'Visitas sin cierre'], after: ['Respuesta inmediata', 'Visitas calificadas'], stampSub: 'y se vende más rápido', tags: '#inmobiliaria #propiedades #realestate #venta #hogar'
    }),
    ia: B({
      noun: 'tu trabajo', lose: 'tiempo', win: 'horas libres', stat: { n: 10, unit: ' h', label: 'Tareas repetitivas' }, kw: ['CHAT', 'GUIA', 'ACCESO'],
      pains: ['Repetís las mismas tareas', 'Escribís todo desde cero', 'Pagás herramientas sueltas', 'No sabés por dónde empezar'],
      fixes: [['Elegí 1 tarea', 'Empezá por lo que más tiempo te roba cada semana.'], ['Dale contexto a la IA', 'Cuanto mejor explicás, mejor es el resultado.'], ['Guardá tus prompts', 'Una biblioteca propia te ahorra pensar dos veces.'], ['Revisá siempre', 'La IA acelera, pero vos validás antes de publicar.']],
      before: ['Todo manual', 'Horas perdidas'], after: ['Tareas automatizadas', 'Tiempo para crecer'], stampSub: 'en menos de 5 minutos', tags: '#ia #inteligenciaartificial #automatizacion #productividad #tecnologia'
    }),
    finanzas: B({
      noun: 'tus finanzas', lose: 'ahorro', win: 'tranquilidad', stat: { n: 3, unit: ' de 4', label: 'No llevan presupuesto' }, kw: ['PLAN', 'GUIA', 'AHORRO'],
      pains: ['No sabés en qué gastás', 'Ahorrás lo que sobra', 'Mezclás gastos y deudas', 'Sin fondo de emergencia'],
      fixes: [['Anotá 30 días', 'Ver dónde se va el dinero es el primer paso real.'], ['Ahorrá primero', 'Apartá un monto fijo apenas cobrás, antes de gastar.'], ['Ordená tus deudas', 'Priorizá las de mayor interés y pagalas primero.'], ['Armá tu colchón', 'Tres meses de gastos te dan margen ante imprevistos.']],
      before: ['Gastos sin control', 'Estrés a fin de mes'], after: ['Presupuesto claro', 'Ahorro constante'], stampSub: 'sin recortar todo lo que disfrutás', tags: '#finanzaspersonales #ahorro #presupuesto #educacionfinanciera #dinero'
    }),
    dinero: B({
      noun: 'tu dinero', lose: 'plata', win: 'más margen', stat: { n: 20, unit: '%', label: 'Se va en gastos hormiga' }, kw: ['PLAN', 'GUIA', 'DINERO'],
      pains: ['Gastos hormiga sin ver', 'Suscripciones olvidadas', 'Compras por impulso', 'Ingresos sin ordenar'],
      fixes: [['Revisá tus suscripciones', 'Cancelá lo que no usás hace un mes.'], ['Esperá 24 horas', 'Antes de comprar por impulso, dejalo reposar un día.'], ['Separá por sobres', 'Asigná un monto a cada categoría al inicio del mes.'], ['Subí tus ingresos', 'Un ingreso extra mueve más la aguja que recortar.']],
      before: ['Plata que se escurre', 'Sin rumbo'], after: ['Cada peso con destino', 'Margen para crecer'], stampSub: 'y empieza hoy', tags: '#dinero #ahorro #finanzas #habitos #libertadfinanciera'
    }),
    psicologia: B({
      noun: 'tu mente', lose: 'energía', win: 'calma', stat: { n: 6, unit: ' de 10', label: 'Sienten estrés a diario' }, kw: ['CALMA', 'GUIA', 'RUTINA'],
      pains: ['Pensás todo en bucle', 'Te exigís de más', 'Evitás poner límites', 'Dormís con la cabeza prendida'],
      fixes: [['Poné el pensamiento en papel', 'Escribirlo lo saca del bucle y lo vuelve manejable.'], ['Bajá la vara', 'Un objetivo posible hoy vale más que uno perfecto nunca.'], ['Practicá decir que no', 'Poner límites cuida tu energía y tus vínculos.'], ['Armá un ritual de cierre', 'Diez minutos sin pantallas antes de dormir cambian la noche.']],
      before: ['Mente saturada', 'Cansancio constante'], after: ['Mente más liviana', 'Descanso real'], stampSub: 'de a un pequeño paso', tags: '#psicologia #saludmental #bienestar #autocuidado #mindset'
    }),
    creadores: B({
      noun: 'tu contenido', lose: 'alcance', win: 'comunidad', stat: { n: 3, unit: ' s', label: 'Para captar atención' }, kw: ['IDEAS', 'GUIA', 'REELS'],
      pains: ['Empezás sin gancho', 'Videos largos que aburren', 'Subís sin constancia', 'No pedís interacción'],
      fixes: [['Gancho en 3 segundos', 'Empezá con el problema o el resultado, no con el saludo.'], ['Cortá lo que sobra', 'Cada segundo tiene que aportar o se va.'], ['Publicá en bloques', 'Grabá varios y programalos: constancia sin agobio.'], ['Cerrá con una pregunta', 'Pedí comentar o guardar y el alcance sube.']],
      before: ['Videos que se pierden', 'Sin comunidad'], after: ['Retención alta', 'Comentarios reales'], stampSub: 'y se aprende rápido', tags: '#creadordecontenido #reels #instagram #contenido #crecimiento'
    }),
    productividad: B({
      noun: 'tu día', lose: 'tiempo', win: 'foco', stat: { n: 23, unit: ' min', label: 'Para reenfocarte' }, kw: ['FOCO', 'PLAN', 'GUIA'],
      pains: ['Empezás mil cosas', 'Revisás el celular cada rato', 'Sin prioridades claras', 'Dejás lo difícil para después'],
      fixes: [['Elegí 3 prioridades', 'Si todo es urgente, nada avanza: definí lo esencial del día.'], ['Bloques de foco', '45 minutos sin interrupciones rinden más que 3 horas dispersas.'], ['Hacé lo difícil primero', 'Con la energía de la mañana, lo pesado cuesta menos.'], ['Cerrá el día', 'Anotá lo pendiente para arrancar mañana sin pensar.']],
      before: ['Días dispersos', 'Tareas sin terminar'], after: ['Días con foco', 'Avance real'], stampSub: 'sin trabajar más horas', tags: '#productividad #habitos #foco #organizacion #tiempo'
    }),
    emprendimiento: B({
      noun: 'tu negocio', lose: 'ventas', win: 'más ventas', stat: { n: 9, unit: ' de 10', label: 'Fallan por no vender' }, kw: ['PLAN', 'GUIA', 'VENTAS'],
      pains: ['Vendés solo cuando te acordás', 'No sabés quién es tu cliente', 'Precios puestos a ojo', 'Sin seguimiento a interesados'],
      fixes: [['Definí tu cliente ideal', 'Hablarle a todos es no hablarle a nadie.'], ['Calculá tus costos', 'Un precio sin números te hace trabajar gratis.'], ['Seguí a cada interesado', 'La venta suele cerrarse en el segundo o tercer contacto.'], ['Pedí recomendaciones', 'El boca a boca sigue siendo tu canal más barato.']],
      before: ['Ventas irregulares', 'Sin sistema'], after: ['Ventas previsibles', 'Proceso claro'], stampSub: 'y se arma en una tarde', tags: '#emprendedores #negocios #ventas #pyme #emprender'
    })
  };

  const GENERIC = 'marketing';

  // Modelos narrativos: reutilizan las mismas tarjetas editables, pero cambian
  // el ritmo y el orden visual del reel. El contenido nunca queda incrustado
  // en el modelo: sigue viviendo en `data` y puede editarse desde Motion Studio.
  const MODELS = {
    'problema-solucion': { label: 'Problema → solución', order: ['title', 'title', 'counter', 'list', 'quote', 'stamp', 'checklist', 'versus', 'poll', 'cta'] },
    'dato-impacto': { label: 'Dato → impacto', order: ['counter', 'title', 'list', 'quote', 'checklist', 'versus', 'cta'] },
    'paso-a-paso': { label: 'Paso a paso', order: ['title', 'checklist', 'counter', 'list', 'quote', 'stamp', 'cta'] },
    'mito-realidad': { label: 'Mito → realidad', order: ['title', 'quote', 'counter', 'versus', 'list', 'checklist', 'cta'] },
    'encuesta-viral': { label: 'Encuesta viral', order: ['poll', 'title', 'list', 'counter', 'checklist', 'cta'] },
    'antes-despues': { label: 'Antes → después', order: ['title', 'versus', 'counter', 'list', 'quote', 'checklist', 'cta'] },
    'mini-clase': { label: 'Mini clase', order: ['title', 'list', 'checklist', 'counter', 'quote', 'versus', 'cta'] }
  };

  const hash = (str) => {
    let h = 2166136261;
    String(str || '').split('').forEach(c => { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); });
    return h >>> 0;
  };
  const pick = (arr, seed, off = 0) => arr[(seed + off) % arr.length];
  const lower1 = s => (s || '').charAt(0).toLowerCase() + (s || '').slice(1);
  const splitLines = (txt) => String(txt || '').split(/\n|;|\|/).map(s => s.trim()).filter(Boolean);

  const TITLES = [
    b => ({ lines: ['El error que', 'te cuesta', b.lose], accent: b.lose }),
    b => ({ lines: ['Dejá de perder', b.lose, 'por esto'], accent: b.lose }),
    b => ({ lines: ['Lo que frena', b.noun, 'y nadie te dice'], accent: b.noun }),
    b => ({ lines: ['Así recuperás', b.win, 'en pocos pasos'], accent: b.win })
  ];

  /* Segundo gancho: aparece unos segundos después del primero, para sostener la atención
   * y no depender de un único golpe de efecto (no repite la forma del título). */
  const HOOKS2 = [
    b => ({ lines: ['Y la mayoría', 'ni se da cuenta'], accent: b.noun }),
    b => ({ lines: ['Quedate', 'porque sigue'], accent: b.win }),
    b => ({ lines: ['Esto es lo que', 'nadie te explica'], accent: b.lose }),
    b => ({ lines: ['Mirá bien', 'esto cambia todo'], accent: b.win })
  ];

  /* Ritmo de lectura: segundos necesarios para que el texto se lea y se escuche completo. */
  const WORDS_PER_SECOND = 2.35;
  const wordCount = (txt) => String(txt || '').trim().split(/\s+/).filter(Boolean).length;
  const readDur = (txt, min = 2.4, max = 7.5) => Math.min(max, Math.max(min, wordCount(txt) / WORDS_PER_SECOND + 0.9));

  function plan(opts = {}) {
    const topicId = BANKS[opts.topicId] ? opts.topicId : GENERIC;
    const bank = BANKS[topicId];
    const seed = hash(`${topicId}|${opts.seed || 0}|${opts.problem || ''}|${opts.solution || ''}`);
    const keyword = String(opts.keyword || pick(bank.kw, seed)).toUpperCase().replace(/[^A-ZÁÉÍÓÚÑ0-9]/g, '').slice(0, 14) || 'GUIA';
    const handle = opts.handle || '';

    const userPains = splitLines(opts.problem);
    const userFixes = splitLines(opts.solution);
    const pains = (userPains.length ? userPains : bank.pains).slice(0, 4);
    let fixes = bank.fixes.map(([t, d]) => ({ t, d }));
    if (userFixes.length) fixes = userFixes.slice(0, 4).map(t => ({ t: t.length > 34 ? `${t.slice(0, 32)}…` : t, d: t }));
    const steps = fixes.slice(0, 3);
    const title = TITLES[seed % TITLES.length](bank);
    const hook2 = HOOKS2[(seed + 1) % HOOKS2.length](bank);
    const hookSentence = `${title.lines.join(' ')}.`;
    const hook2Sentence = `${hook2.lines.join(' ')}.`;
    const nMain = steps.length;
    const stat = bank.stat;
    const ctaAfter = opts.ctaAfter || 'y te lo mando por mensaje';

    /* ---- Reel animado: 10 escenas (7 pasos Studio KS + interacción + CTA) ----
     * Cada escena trae "vo" (texto natural para que VoxStudio lo lea en voz alta)
     * y su duración se calcula según cuánto tarda en leerse ese texto. */
    const pollQuestion = `¿Cuál te frena más con ${bank.noun}?`;
    const pollOpts = pains.slice(0, 2).map(p => p.length > 26 ? `${p.slice(0, 24)}…` : p);
    const quoteText = `El problema no es falta de ganas en ${bank.noun}, sino trabajar sin un sistema claro.`;
    const baseScenes = [
      { type: 'title', dur: readDur(hookSentence, 2.8, 4.2), emoji: '😮', caption: hookSentence, vo: hookSentence, data: { lines: title.lines, accent: title.accent } },
      { type: 'title', dur: readDur(hook2Sentence, 2.2, 3.6), emoji: '👀', caption: hook2Sentence, vo: hook2Sentence, data: { lines: hook2.lines, accent: hook2.accent } },
      { type: 'counter', dur: readDur(stat.label, 2.8, 4), emoji: '⏱️', caption: `Mirá este dato: ${stat.label.toLowerCase()}`, vo: `Mirá este dato. ${stat.label}: ${stat.n}${stat.unit}.`, data: { cards: [{ label: stat.label, from: 0, to: stat.n, suffix: stat.unit, tone: 'bad' }] } },
      { type: 'list', dur: readDur(pains.slice(0, 3).join('. '), 4, 7), emoji: '🤯', caption: `Si te pasa esto, no estás solo`, vo: `Si te pasa esto, no sos el único. ${pains.slice(0, 3).join('. ')}.`, data: { title: 'Lo que pasa hoy', tone: 'bad', items: pains.slice(0, 3) } },
      { type: 'quote', dur: readDur(quoteText, 3.2, 5.2), emoji: '💡', caption: quoteText, vo: quoteText, data: { tag: 'EL DETALLE CLAVE', text: quoteText } },
      { type: 'stamp', dur: 2.6, caption: 'Pero hay solución', vo: `Pero hay solución, ${lower1(bank.stampSub)}.`, data: { text: 'Solución', sub: bank.stampSub } },
      { type: 'checklist', dur: readDur(steps.map(s => s.t).join('. '), 4.2, 7.5), emoji: '🚀', caption: `Te lo resumo en ${nMain} pasos`, vo: `Te lo resumo en ${nMain} pasos. ${steps.map((s, i) => `${i + 1}: ${s.t}`).join('. ')}.`, data: { title: `En ${nMain} pasos`, items: steps.map(s => s.t) } },
      { type: 'versus', dur: readDur(`${bank.before.join(' ')} ${bank.after.join(' ')}`, 3.6, 6), caption: 'Antes y después de aplicarlo', vo: `Así queda antes y después. Antes: ${bank.before.join(', ')}. Después: ${bank.after.join(', ')}.`, data: { left: { title: 'Antes', items: bank.before }, right: { title: 'Después', items: bank.after } } },
      { type: 'poll', dur: 3.4, emoji: '🗳️', caption: pollQuestion, vo: `${pollQuestion} Contame en los comentarios.`, data: { title: pollQuestion, options: pollOpts.length >= 2 ? pollOpts : ['Falta de tiempo', 'Falta de orden'] } },
      { type: 'cta', dur: readDur(`Comentá ${keyword} ${ctaAfter}`, 3.4, 5), emoji: '👇', caption: `Comentá ${keyword} y te lo mando`, vo: `Comentá la palabra ${keyword} ${ctaAfter}.`, data: { line: 'Comentá', keyword, after: ctaAfter, user: 'vos' } }
    ];
    const modelId = MODELS[opts.modelId] ? opts.modelId : 'problema-solucion';
    const model = MODELS[modelId];
    const scenePool = baseScenes.map((scene, index) => ({ scene, index }));
    const scenes = model.order.map(type => {
      const found = scenePool.find(x => x.scene.type === type);
      if (!found) return null;
      scenePool.splice(scenePool.indexOf(found), 1);
      return { ...found.scene, data: found.scene.data && typeof found.scene.data === 'object' ? { ...found.scene.data } : found.scene.data };
    }).filter(Boolean);
    const duration = scenes.reduce((a, s) => a + s.dur, 0);
    const voiceover = scenes.map(s => s.vo).filter(Boolean).join(' ');

    /* ---- Carrusel de feed (4:5) ---- */
    const slides = [
      { kind: 'cover', title: title.lines.join(' '), accent: title.accent, sub: 'Deslizá para verlo paso a paso', emoji: '👉' },
      { kind: 'list', tone: 'bad', title: 'Lo que está pasando', items: pains.slice(0, 4), note: '¿Te suena alguno?' },
      { kind: 'stat', title: stat.label, value: `${stat.n}${stat.unit}`, note: `Es lo que cuesta ignorar esto con ${bank.noun}.` },
      ...steps.map((s, i) => ({ kind: 'step', n: i + 1, title: s.t, body: s.d })),
      { kind: 'versus', title: 'Antes vs. después', left: { title: 'Antes', items: bank.before }, right: { title: 'Después', items: bank.after } },
      { kind: 'cta', title: 'Comentá', keyword, note: opts.ctaAfter || 'y te lo mando por mensaje', foot: 'Guardalo y compartilo con quien lo necesite' }
    ];

    /* ---- Historias en cadena (9:16) ---- */
    const frames = [
      { kind: 'question', title: `¿Te pasa esto con ${bank.noun}?`, items: [pains[0]], options: ['Sí, siempre', 'A veces'], emoji: '🤔' },
      { kind: 'list', tone: 'bad', title: 'Lo que más se repite', items: pains.slice(0, 3), emoji: '😵' },
      { kind: 'stat', title: stat.label, value: `${stat.n}${stat.unit}`, note: `Y casi nadie lo mide.`, emoji: '📊' },
      { kind: 'step', n: 1, title: 'La solución empieza por esto', body: steps[0].t + '. ' + steps[0].d, emoji: '💡' },
      { kind: 'cta', title: 'Escribime', keyword, note: `y te paso el paso a paso completo`, emoji: '📩' }
    ];

    const caption = [
      `${hookSentence}`,
      '',
      `❌ ${pains.slice(0, 3).join('\n❌ ')}`,
      '',
      `✅ ${steps.map(s => s.t).join('\n✅ ')}`,
      '',
      `👉 Comentá “${keyword}” y te lo mando por mensaje.`,
      '💾 Guardalo para no olvidarlo · 📤 Compartilo con quien lo necesite',
      '',
      bank.tags
    ].join('\n');

    return { topicId, modelId, modelLabel: model.label, keyword, title, hook: hookSentence, hook2: hook2Sentence, voiceover, reel: { scenes, duration }, carousel: { slides }, stories: { frames }, caption, hashtags: bank.tags, handle };
  }

  window.MotionPlanner = Object.freeze({
    plan,
    topics: Object.keys(BANKS),
    models: Object.entries(MODELS).map(([id, value]) => ({ id, label: value.label })),
    keywordsFor: id => (BANKS[id] || BANKS[GENERIC]).kw.slice()
  });
})();
