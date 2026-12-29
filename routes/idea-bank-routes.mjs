// Banco de ideas de video: alta, revisión, envío al director y producción
// Movido tal cual desde mountAgencyRoutes (agency-routes.mjs); el estado compartido llega por `deps`.
import { readAgencyDB } from '../agency-manager.mjs';
import { callFreeLlmApi } from '../llm-router.mjs';
import { postTeamMessage } from '../team-chat-bus.mjs';
import {
  listIdeas as listVideoIdeas, addIdea as addVideoIdea, updateIdea as updateVideoIdea,
  deleteIdea as deleteVideoIdea, generateIdeasForProfile, reviewIdeasWithAI, buildDirectorBlueprint,
  stripBrokenGlyphs, auditAndUpgradeBlueprintWithAgents
} from '../video-idea-bank.mjs';

export function mountIdeaBankRoutes(app, deps) {
  const {
    ideaBankPath
  } = deps;

  app.get('/api/agency/admin/idea-bank', (req, res) => {
    try {
      const clientId = String(req.query?.clientId || '').trim();
      const niche = String(req.query?.niche || '').trim();
      const status = String(req.query?.status || '').trim();
      const limit = Number(req.query?.limit) || 100;
      return res.json({ success: true, ...listVideoIdeas({ clientId, niche, status, limit, filePath: ideaBankPath }) });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/idea-bank', (req, res) => {
    try {
      const body = req.body || {};
      const entry = addVideoIdea(body, { filePath: ideaBankPath });
      if (!entry) return res.status(400).json({ success: false, error: 'Falta título o gancho (o ya existe un guion con ese gancho en el perfil).' });
      return res.json({ success: true, idea: entry });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.patch('/api/agency/admin/idea-bank/:id', (req, res) => {
    try {
      const updated = updateVideoIdea(req.params.id, req.body || {}, { filePath: ideaBankPath });
      if (!updated) return res.status(404).json({ success: false, error: 'Idea o guion no encontrado.' });
      return res.json({ success: true, idea: updated });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/agency/admin/idea-bank/:id', (req, res) => {
    try {
      const ok = deleteVideoIdea(req.params.id, { filePath: ideaBankPath });
      if (!ok) return res.status(404).json({ success: false, error: 'Idea o guion no encontrado.' });
      return res.json({ success: true, removed: true });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/idea-bank/generate', async (req, res) => {
    if (deps.ideaBankBusy) return res.status(429).json({ success: false, error: 'El equipo ya está generando ideas en este momento.' });
    deps.ideaBankBusy = true;
    try {
      const db = readAgencyDB();
      const clients = Array.isArray(db?.clients) ? db.clients : [];
      const targetId = String(req.body?.clientId || '').trim();
      const count = Math.max(1, Math.min(5, Number(req.body?.count) || 3));
      const targets = targetId ? clients.filter(c => c.id === targetId) : clients;
      if (!targets.length) return res.status(404).json({ success: false, error: 'No se encontró el perfil.' });
      const results = [];
      for (const client of targets) {
        try {
          const out = await generateIdeasForProfile({ client, count, filePath: ideaBankPath });
          results.push({ clientId: client.id, clientName: client.name || client.businessName, added: out.added.length, model: out.model });
        } catch (clientErr) {
          results.push({ clientId: client.id, clientName: client.name || client.businessName, added: 0, error: clientErr.message });
        }
      }
      return res.json({ success: true, results });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    } finally {
      deps.ideaBankBusy = false;
    }
  });

  app.post('/api/agency/admin/idea-bank/review', async (req, res) => {
    if (deps.ideaBankBusy) return res.status(429).json({ success: false, error: 'El equipo ya está revisando guiones en este momento.' });
    deps.ideaBankBusy = true;
    try {
      const clientId = String(req.body?.clientId || '').trim();
      const limit = Math.max(1, Math.min(15, Number(req.body?.limit) || 10));
      const out = await reviewIdeasWithAI({ clientId, limit, filePath: ideaBankPath });
      return res.json({ success: true, ...out });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    } finally {
      deps.ideaBankBusy = false;
    }
  });

  app.post('/api/agency/admin/idea-bank/:id/send-to-director', (req, res) => {
    try {
      const list = listVideoIdeas({ limit: 250, filePath: ideaBankPath });
      const idea = list.ideas.find(i => i.id === req.params.id);
      if (!idea) return res.status(404).json({ success: false, error: 'Idea no encontrada.' });
      if (idea.status === 'descartada') return res.status(400).json({ success: false, error: 'Esta idea está descartada. Cambiale el estado antes de enviarla.' });
      if (!idea.hook && !(idea.beats || []).length) return res.status(400).json({ success: false, error: 'La idea no tiene gancho ni bloques de guion cargados.' });
      const targetFormat = String(req.body?.format || idea.format || 'reel').trim();
      const blueprint = buildDirectorBlueprint(idea, targetFormat);
      updateVideoIdea(idea.id, { status: 'aprobada', format: blueprint.format }, { filePath: ideaBankPath });
      return res.json({ success: true, blueprint });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/idea-bank/:id/produce', (req, res) => {
    try {
      const list = listVideoIdeas({ limit: 250, filePath: ideaBankPath });
      const idea = list.ideas.find(i => i.id === req.params.id);
      if (!idea) return res.status(404).json({ success: false, error: 'Idea no encontrada.' });
      if (idea.status === 'descartada') return res.status(400).json({ success: false, error: 'Esta idea está descartada.' });
      if (!idea.hook && !(idea.beats || []).length) return res.status(400).json({ success: false, error: 'La idea no tiene gancho ni guion.' });
      const target = String(req.body?.target || idea.format || 'reel').toLowerCase() === 'carrusel' ? 'carrusel' : 'reel';
      const blueprint = buildDirectorBlueprint(idea, target);
      updateVideoIdea(idea.id, { status: 'aprobada', format: target }, { filePath: ideaBankPath });
      return res.json({ success: true, target, sector: blueprint.targetSector, blueprint });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/agency/admin/idea-bank/from-prompt', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt || '').trim();
      if (!prompt || prompt.length < 5) return res.status(400).json({ success: false, error: 'Contame de qué querés el reel o carrusel.' });
      const format = String(req.body?.format || 'reel').toLowerCase() === 'carrusel' ? 'carrusel' : 'reel';
      const db = readAgencyDB();
      const client = (db?.clients || []).find(c => c.id === String(req.body?.clientId || '').trim()) || { id: '', name: 'Estudio', niche: String(req.body?.niche || 'general') };

      if (format === 'carrusel') {
        const nicheLabel = String(client.niche || req.body?.niche || 'general').trim();
        const sysPrompt = [
          `Sos el estratega editorial de carruseles para Instagram de una agencia profesional.`,
          `Tu objetivo es crear carruseles ESTÁTICOS de feed (5 a 6 láminas) que generen RETENCIÓN REAL: que la gente deslice hasta el final, aprenda algo concreto, lo guarde y lo comparta.`,
          `Estructura obligatoria:`,
          `- Lámina 1 (Portada): título claro y potente que plantee un problema real, un mito común o una promesa concreta que invite a deslizar.`,
          `- Láminas 2 a 4 (Desarrollo): explicá los puntos importantes del tema. Contá la problemática real, por qué pasa y cómo solucionarlo paso a paso con consejos accionables.`,
          `- Última lámina (Resumen): síntesis breve + invitación natural a guardar el carrusel o contar su experiencia en comentarios.`,
          `Reglas estrictas:`,
          `- PROHIBIDO usar palabras internas de guion como "Gancho", "Hook", "Giro", "Prueba", "Costo", "Agitación", "CTA", "Cierre" como título o etiqueta visible.`,
          `- PROHIBIDO decir "reel" o "video": esto es un carrusel estático de imágenes para feed.`,
          `- PROHIBIDO inventar cifras, ganancias o porcentajes falsos (ej: "+150%", "perdiste $2.000").`,
          `- Español rioplatense claro, directo, humano y fácil de leer en celular.`,
          `- PROHIBIDO usar emojis, símbolos raros o números en cajita (como 1⃣, 2⃣, 3⃣). Para enumerar usá solo "1.", "2.", "3." o texto limpio.`,
          `- Cada lámina lleva una frase principal corta (máx. 10-12 palabras), una bajada clara (1 línea opcional que explique el punto) y una búsqueda breve en inglés (imageQuery) para una foto limpia SIN TEXTO en Pixabay/Pexels (o "" si queda mejor sin foto).`,
          `Respondé SOLO JSON válido con esta forma exacta:`,
          `{"title":"...","hook":"...","cta":"...","caption":"...","slides":[{"slide":1,"role":"Portada","headline":"...","sub":"...","imageQuery":"..."}]}`
        ].join('\n');
        const userPrompt = `Rubro: ${nicheLabel}\nCliente: ${client.name || 'Marca'}\nPedido: ${prompt}\nArmá un carrusel de 5 láminas de alto valor y retención.`;
        const tryGenCarousel = async (profileName, timeoutMs) => {
          const llmRes = await callFreeLlmApi({
            systemPrompt: sysPrompt,
            userPrompt,
            profile: profileName,
            maxTokens: 1300,
            temperature: 0.65,
            timeoutMs
          }).catch(() => null);
          const rawText = String(llmRes?.text || llmRes?.content || '').trim();
          let parsed = null;
          try {
            const m = rawText.match(/\{[\s\S]*\}/);
            if (m) parsed = JSON.parse(m[0]);
          } catch {}
          return { parsed, llmRes };
        };
        let { parsed, llmRes } = await tryGenCarousel('fast', 25_000);
        if (!parsed || !Array.isArray(parsed.slides) || parsed.slides.length < 4) {
          ({ parsed, llmRes } = await tryGenCarousel('quality', 32_000));
        }
        if (parsed && Array.isArray(parsed.slides) && parsed.slides.length >= 4) {
          const forbiddenRole = /\b(gancho|hook|giro|prueba|costo|agitaci[oó]n|desarrollo|cta|cierre)\b/i;
          const cleanSlides = parsed.slides.slice(0, 6).map((s, idx) => {
            const rawRole = String(s.role || '').trim();
            const safeRole = rawRole && !forbiddenRole.test(rawRole)
              ? rawRole
              : (idx === 0 ? 'Portada' : idx === parsed.slides.length - 1 ? 'Resumen' : `Punto ${idx}`);
            return {
              slide: idx + 1,
              role: stripBrokenGlyphs(safeRole),
              headline: stripBrokenGlyphs(String(s.headline || s.title || '').replace(/\b(gancho|hook)\b[:\s-]*/gi, '').replace(/\breel\b/gi, 'carrusel')),
              sub: stripBrokenGlyphs(String(s.sub || s.body || '').replace(/\b(gancho|hook)\b[:\s-]*/gi, '').replace(/\breel\b/gi, 'carrusel')),
              imageQuery: String(s.imageQuery || '').trim()
            };
          }).filter(s => s.headline);
          if (cleanSlides.length >= 2) {
            const hookTitle = String(parsed.hook || parsed.title || cleanSlides[0].headline).trim();
            const draftBlueprint = {
              format: 'carrusel',
              targetSector: 'carruseles',
              title: String(parsed.title || hookTitle).slice(0, 90),
              hook: hookTitle,
              script: cleanSlides.map(s => `${s.headline}${s.sub ? ` — ${s.sub}` : ''}`).join('\n'),
              slides: cleanSlides,
              beats: cleanSlides.map((s, idx) => ({
                role: s.role,
                text: s.headline,
                sub: s.sub,
                visual: s.imageQuery
              })),
              cta: String(parsed.cta || 'Guardá este carrusel para tenerlo a mano cuando lo necesites.').replace(/\breel\b/gi, 'carrusel'),
              caption: String(parsed.caption || '').replace(/\breel\b/gi, 'carrusel'),
              niche: nicheLabel
            };
            const audited = await auditAndUpgradeBlueprintWithAgents({ blueprint: draftBlueprint, format: 'carrusel', client, prompt });
            const blueprint = audited.blueprint;
            try {
              postTeamMessage({ room: 'fabrica', from: 'valentina-rios', tag: 'guiones', text: `Carrusel armado para ${client.name || 'la cuenta'}: «${blueprint.title}» (${(blueprint.slides || []).length} láminas).`, engine: llmRes?.model || '' });
              postTeamMessage({ room: 'fabrica', from: 'bruno-acosta', tag: 'calidad', text: `Revisión editorial carrusel (${audited.audit.score}/100): ${audited.audit.notes}`, engine: audited.audit.model || '' });
            } catch {}
            return res.json({ success: true, idea: { title: blueprint.title, format: 'carrusel' }, blueprint, audit: audited.audit, model: llmRes?.model || 'equipo IA' });
          }
        }
      }

      let out = await generateIdeasForProfile({
        client: { ...client, niche: `${client.niche || 'general'} — Pedido puntual: ${prompt}` },
        count: 1,
        filePath: ideaBankPath
      });
      if (!out?.added?.[0]) {
        await new Promise(r => setTimeout(r, 800));
        out = await generateIdeasForProfile({
          client: { ...client, niche: `${client.niche || 'general'} — Pedido puntual: ${prompt}` },
          count: 1,
          filePath: ideaBankPath
        });
      }
      const idea = out?.added?.[0];
      if (!idea) return res.status(500).json({ success: false, error: 'El equipo no pudo armar el guion en este momento. Probá de nuevo.' });
      const draftBlueprint = buildDirectorBlueprint({ ...idea, format }, format);
      const audited = await auditAndUpgradeBlueprintWithAgents({ blueprint: draftBlueprint, format, client, prompt });
      const blueprint = audited.blueprint;
      updateVideoIdea(idea.id, {
        format,
        title: blueprint.title.slice(0, 90),
        hook: blueprint.hook,
        cta: blueprint.cta,
        beats: blueprint.beats,
        score: audited.audit.score,
        reviewNotes: audited.audit.notes,
        status: audited.audit.score >= 75 ? 'aprobada' : 'en_revision',
        source: 'pedido_fabrica'
      }, { filePath: ideaBankPath });
      try {
        postTeamMessage({ room: 'fabrica', from: 'valentina-rios', tag: 'guiones', text: `Guion ${format} listo para ${client.name || 'la cuenta'}: «${blueprint.hook}».`, engine: out.model || '' });
        postTeamMessage({ room: 'fabrica', from: 'bruno-acosta', tag: 'calidad', text: `Revisión guion (${audited.audit.score}/100): ${audited.audit.notes}`, engine: audited.audit.model || '' });
      } catch {}
      return res.json({ success: true, idea: { ...idea, format, title: blueprint.title, hook: blueprint.hook }, blueprint, audit: audited.audit, model: out.model });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });
}
