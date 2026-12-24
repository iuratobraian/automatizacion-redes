import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const PUBLIC_DIR = path.join(ROOT, 'karen-agency-vercel', 'public');
const BASE = path.join(ROOT, 'promo-video-studio', 'portal-promo-v3');
const CLIPS_DIR = path.join(BASE, 'clips');
fs.mkdirSync(CLIPS_DIR, { recursive: true });

const FPS = 15;
const VIEWPORT = { width: 1280, height: 760 };

const now = new Date();
const Y = now.getFullYear();
const M = String(now.getMonth() + 1).padStart(2, '0');
const mkDate = (day, hour = '18:00') => `${Y}-${M}-${String(day).padStart(2, '0')}T${hour}:00.000Z`;

// Rich realistic demo client with igAnalytics.account populated so ZERO KPIs show 0
const DEMO_CLIENT = {
  id: 'demo_aura_botanicals',
  name: 'Sofía',
  businessName: 'Aura Botanicals',
  igHandle: 'aurabotanicals.ar',
  email: 'hola@aurabotanicals.com',
  plan: 'growth_ecosystem',
  status: 'active',
  driveConnected: true,
  onboardingCompleted: true,
  onboardingDone: true,
  tiendacloudSlug: 'aura-botanicals',
  storyAutoOverlays: true,
  socialLinks: {
    instagram: 'https://instagram.com/aurabotanicals.ar',
    storeUrl: 'https://tiendacloud.com/aura-botanicals',
    facebook: 'https://facebook.com/aurabotanicals',
    tiktok: 'https://tiktok.com/@aurabotanicals'
  },
  enabledPanels: {
    redes: true,
    dms: true,
    comments: true,
    tienda: true,
    landing: true,
    ads: true,
    automation: true
  },
  serviceConfigs: {
    automation: { maxAccounts: 10 }
  },
  metrics: {
    followersStart: 12450,
    followers: 13290,
    monthlyFollowersGoal: 1000,
    reachMonthly: 68400,
    engagementRate: 6.8,
    dmSalesCount: 47,
    igPostsTotal: 42
  },
  igAnalytics: {
    account: {
      followers: 13290,
      reach28d: 68400,
      views28d: 148200,
      profileViews28d: 12840,
      totalInteractions28d: 9420,
      accountsEngaged28d: 6820,
      mediaCount: 42,
      avgLikes: 482,
      avgComments: 39
    }
  },
  monthlyStats: [
    {
      month: `${Y}-${M}`,
      label: now.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }),
      followersStart: 12450,
      followersEnd: 13290,
      followersGain: 840,
      followersGoal: 1000,
      postsPublished: 18,
      reachMonthly: 68400,
      engagementRate: 6.8,
      dmSalesCount: 47
    }
  ],
  objectives: [
    { id: 'obj1', title: 'Crecimiento orgánico + Reels de alto alcance', current: 840, target: 1000, unit: 'seguidores' },
    { id: 'obj2', title: 'Consultas calificadas por DM & WhatsApp', current: 142, target: 160, unit: 'leads' },
    { id: 'obj3', title: 'Órdenes automatizadas en Tienda Online', current: 64, target: 75, unit: 'ventas' }
  ],
  uploads: [
    { id: 'up1', url: '/agency-assets/guide-angle-45deg.jpg', mediaUrl: '/agency-assets/guide-angle-45deg.jpg', filename: 'serum-vitamina-c.jpg', type: 'image', mediaType: 'image', category: 'feed', groupId: 'g1', createdAt: mkDate(2, '14:00'), caption: 'Sérum Vitamina C Pura' },
    { id: 'up2', url: '/agency-assets/guide-angle-detail.jpg', mediaUrl: '/agency-assets/guide-angle-detail.jpg', filename: 'textura-botanica.jpg', type: 'image', mediaType: 'image', category: 'reels', groupId: 'g2', createdAt: mkDate(4, '15:00'), caption: 'Textura & detalle' },
    { id: 'up3', url: '/agency-assets/guide-angle-flatlay.jpg', mediaUrl: '/agency-assets/guide-angle-flatlay.jpg', filename: 'kit-rutina-nocturna.jpg', type: 'image', mediaType: 'image', category: 'feed', groupId: 'g1', createdAt: mkDate(5, '11:00'), caption: 'Kit Rutina Nocturna' },
    { id: 'up4', url: '/agency-assets/guide-angle-lifestyle.jpg', mediaUrl: '/agency-assets/guide-angle-lifestyle.jpg', filename: 'lifestyle-aura.jpg', type: 'image', mediaType: 'image', category: 'stories', groupId: 'g3', createdAt: mkDate(6, '17:00'), caption: 'Lifestyle campaña verano' },
    { id: 'up5', url: '/agency-assets/bienvenidosaks.mp4', mediaUrl: '/agency-assets/bienvenidosaks.mp4', filename: 'reel-rutina-glow.mp4', type: 'video', mediaType: 'video', mimeType: 'video/mp4', category: 'reels', groupId: 'g2', createdAt: mkDate(7, '16:00'), caption: 'Reel Rutina Glow' },
    { id: 'up6', url: '/agency-assets/bienvenidosaks.mp4', mediaUrl: '/agency-assets/bienvenidosaks.mp4', filename: 'reel-unboxing-kit.mp4', type: 'video', mediaType: 'video', mimeType: 'video/mp4', category: 'reels', groupId: 'g2', createdAt: mkDate(8, '18:00'), caption: 'Reel Unboxing Kit' }
  ],
  avatarUrl: '/agency-assets/guide-angle-45deg.jpg',
  bio: 'Cosmética botánica consciente ✨ Envíos a todo el país · 3 cuotas sin interés',
  posts: [
    { id: 'p1', type: 'reel', title: 'Rutina Glow en 30s', caption: 'Rutina Glow en 30 segundos con Sérum Vitamina C', status: 'published', publishedAt: mkDate(2, '19:00'), scheduledAt: mkDate(2, '19:00'), imageUrl: '/agency-assets/guide-angle-45deg.jpg', mediaUrl: '/agency-assets/guide-angle-45deg.jpg' },
    { id: 'p2', type: 'carousel', title: '3 errores al hidratar', caption: '3 errores comunes al hidratar tu piel', status: 'published', publishedAt: mkDate(4, '18:30'), scheduledAt: mkDate(4, '18:30'), imageUrl: '/agency-assets/guide-angle-detail.jpg', mediaUrl: '/agency-assets/guide-angle-detail.jpg' },
    { id: 'p3', type: 'story', title: 'Promo 3 cuotas s/int', caption: 'Lanzamiento 3 cuotas sin interés en Tienda Online', status: 'published', publishedAt: mkDate(6, '13:00'), scheduledAt: mkDate(6, '13:00'), imageUrl: '/agency-assets/guide-angle-flatlay.jpg', mediaUrl: '/agency-assets/guide-angle-flatlay.jpg' },
    { id: 'p4', type: 'reel', title: 'Unboxing Kit Nocturno', caption: 'Unboxing del Kit Hidratación Nocturna', status: 'published', publishedAt: mkDate(8, '20:00'), scheduledAt: mkDate(8, '20:00'), imageUrl: '/agency-assets/guide-angle-lifestyle.jpg', mediaUrl: '/agency-assets/guide-angle-lifestyle.jpg' },
    { id: 'p5', type: 'feed', title: 'Testimonio clienta real', caption: 'Resultados reales en 14 días de uso', status: 'scheduled', scheduledAt: mkDate(11, '19:00'), imageUrl: '/agency-assets/guide-angle-45deg.jpg', mediaUrl: '/agency-assets/guide-angle-45deg.jpg' },
    { id: 'p6', type: 'reel', title: 'Detrás de escena Lab', caption: 'Cómo formulamos nuestros activos botánicos', status: 'scheduled', scheduledAt: mkDate(14, '19:30'), imageUrl: '/agency-assets/guide-angle-detail.jpg', mediaUrl: '/agency-assets/guide-angle-detail.jpg' },
    { id: 'p7', type: 'carousel', title: 'Guía según tu piel', caption: 'Elegí el sérum ideal para tu tipo de piel', status: 'scheduled', scheduledAt: mkDate(17, '18:00'), imageUrl: '/agency-assets/guide-angle-flatlay.jpg', mediaUrl: '/agency-assets/guide-angle-flatlay.jpg' },
    { id: 'p8', type: 'reel', title: 'Lanzamiento Pack Duo', caption: 'Nuevo Pack Dúo con envío bonificado', status: 'scheduled', scheduledAt: mkDate(21, '20:00'), imageUrl: '/agency-assets/guide-angle-lifestyle.jpg', mediaUrl: '/agency-assets/guide-angle-lifestyle.jpg' },
    { id: 'p9', type: 'feed', title: 'Cierre de mes + Q&A', caption: 'Respondemos las dudas más frecuentes', status: 'scheduled', scheduledAt: mkDate(25, '19:00'), imageUrl: '/agency-assets/guide-angle-45deg.jpg', mediaUrl: '/agency-assets/guide-angle-45deg.jpg' }
  ],
  dms: [
    {
      id: 'dm1',
      username: 'camila.morales',
      direction: 'received',
      status: 'ai_drafted',
      priorityFollowUp: true,
      receivedAt: new Date(Date.now() - 12 * 60000).toISOString(),
      message: '¡Hola! Vi el Reel del Sérum de Vitamina C. ¿Hacen envíos a Córdoba y tienen 3 cuotas sin interés?',
      aiSuggestedReply: '¡Hola Camila! ✨ Sí, enviamos a todo Córdoba en 48hs y tenés 3 cuotas sin interés en nuestra tienda online. Te paso el link directo con info y stock disponible 💛'
    },
    {
      id: 'dm2',
      username: 'valentina.estudio',
      direction: 'received',
      status: 'ai_drafted',
      priorityFollowUp: true,
      receivedAt: new Date(Date.now() - 38 * 60000).toISOString(),
      message: 'Buenas! Quiero el Kit Rutina Nocturna para piel mixta, ¿me confirmás stock?',
      aiSuggestedReply: '¡Hola Valen! Tenemos stock disponible del Kit Nocturno para piel mixta 🌿 Podés reservarlo ahora directo en la tienda y sale hoy mismo.'
    },
    {
      id: 'dm3',
      username: 'martina_gomez',
      direction: 'received',
      status: 'auto_replied',
      receivedAt: new Date(Date.now() - 120 * 60000).toISOString(),
      message: '¿Cuál es el precio del Sérum?',
      replyText: '¡Hola Martina! Ya te dejamos el detalle del Sérum Vitamina C y las cuotas disponibles ✨'
    }
  ],
  comments: [
    {
      id: 'cm1',
      username: 'julieta.ok',
      postTitle: 'Rutina Glow en 30s',
      text: '¡Lo necesito! ¿Precio del kit completo?',
      status: 'replied',
      replyText: '¡Hola Juli! Te enviamos toda la info por DM ✨',
      timestamp: new Date(Date.now() - 45 * 60000).toISOString()
    }
  ]
};

const TIENDACLOUD_MOCK = {
  success: true,
  linked: true,
  summary: {
    productsCount: 38,
    totalStockUnits: 412,
    lowStockCount: 2,
    outOfStockCount: 0,
    ordersCount: 64
  }
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webmanifest': 'application/manifest+json'
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

      if (urlPath === '/api/agency/client/me') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, client: DEMO_CLIENT }));
        return;
      }
      if (urlPath === '/api/agency/client/tiendacloud') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(TIENDACLOUD_MOCK));
        return;
      }
      if (urlPath === '/api/agency/payment-gateway') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, gateway: {} }));
        return;
      }
      if (urlPath === '/api/agency/one-time-services') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, services: [] }));
        return;
      }
      if (urlPath.startsWith('/api/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
        return;
      }

      // Strictly block any admin route
      if (/admin/i.test(urlPath)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      let filePath = path.join(PUBLIC_DIR, rel);
      if (!fs.existsSync(filePath) && !path.extname(rel) && fs.existsSync(filePath + '.html')) {
        filePath = filePath + '.html';
      }
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

// Sanitize page (zero admin, zero fixed bottom bubbles/soporte overlap, zero video controls)
// and inject glowing animated cursor + click ripple overlay
async function preparePage(page) {
  await page.evaluate(() => {
    document.querySelectorAll('a, button').forEach(el => {
      const txt = (el.textContent || '').trim().toLowerCase();
      const href = (el.getAttribute('href') || '').toLowerCase();
      if (txt.includes('dirección') || txt.includes('direccion') || href.includes('admin')) {
        el.style.display = 'none';
      }
    });
    // Hide all fixed bottom floating bubbles / chat launchers / support pills
    document.querySelectorAll('*').forEach(el => {
      if (el.id === 'promoCursor' || el.id === 'promoRipple') return;
      const cs = window.getComputedStyle(el);
      if (cs.position === 'fixed') {
        const rect = el.getBoundingClientRect();
        const tag = el.tagName.toLowerCase();
        const cls = (el.className || '').toString().toLowerCase();
        if (cls.includes('loading') || cls.includes('splash') || cls.includes('toast') || cls.includes('faq') || cls.includes('support') || cls.includes('fab')) {
          el.style.display = 'none';
        } else if (tag !== 'header' && tag !== 'nav' && tag !== 'dialog' && rect.top > window.innerHeight * 0.55 && rect.height < 140 && rect.width < 280) {
          el.style.display = 'none';
        }
      }
    });
    document.querySelectorAll('.reveal-section, [data-reveal]').forEach(el => {
      el.classList.add('is-visible');
      el.style.opacity = '1';
      el.style.transform = 'none';
    });
    document.querySelectorAll('video').forEach(v => {
      v.removeAttribute('controls');
      try { v.pause(); } catch {}
    });
    document.querySelectorAll('.hero-video-unmute, #toast, .ks-loading-overlay, #ksLoadingOverlay, #clientDriveConnectDialog, #clOnbDialog, #clOnbOverlay').forEach(el => {
      try { if (el.tagName === 'DIALOG' && el.open) el.close(); } catch {}
      el.style.display = 'none';
    });
    // Close any auto-opened onboarding / welcome dialogs
    document.querySelectorAll('dialog[open]').forEach(d => {
      if (d.id !== 'clientDmDialog') {
        try { d.close(); } catch {}
      }
    });
    // Ensure Calendario / Resumen are visible without blurred backdrop from any modal
    document.querySelectorAll('.modal-backdrop, .onb-overlay, [id*="Onb"]').forEach(el => {
      if (el.id !== 'promoCursor' && el.id !== 'promoRipple') {
        try { if (el.tagName === 'DIALOG' && el.open) el.close(); } catch {}
        el.style.display = 'none';
      }
    });

    // Inject crisp glowing cursor + ripple
    if (!document.getElementById('promoCursorStyle')) {
      const st = document.createElement('style');
      st.id = 'promoCursorStyle';
      st.textContent = `
        #promoCursor {
          position: fixed; left: 0; top: 0; width: 28px; height: 28px;
          z-index: 2147483647; pointer-events: none;
          transform: translate(-100px, -100px);
          filter: drop-shadow(0 4px 10px rgba(0,0,0,0.55)) drop-shadow(0 0 8px rgba(245,200,107,0.65));
        }
        #promoRipple {
          position: fixed; left: 0; top: 0; width: 52px; height: 52px;
          margin-left: -26px; margin-top: -26px;
          border-radius: 50%; border: 3px solid #f5c86b;
          background: rgba(244,63,142,0.22);
          box-shadow: 0 0 24px rgba(245,200,107,0.75);
          z-index: 2147483646; pointer-events: none;
          opacity: 0; transform: translate(-100px, -100px) scale(0.2);
        }
        * { scroll-behavior: auto !important; }
      `;
      document.head.appendChild(st);
    }
    if (!document.getElementById('promoCursor')) {
      const c = document.createElement('div');
      c.id = 'promoCursor';
      c.innerHTML = `<svg viewBox="0 0 28 28" width="28" height="28" fill="none"><path d="M5 3L23 13.5L14.2 15.8L10.5 24.5L5 3Z" fill="#fff7e6" stroke="#180b24" stroke-width="2" stroke-linejoin="round"/></svg>`;
      document.body.appendChild(c);
    }
    if (!document.getElementById('promoRipple')) {
      const r = document.createElement('div');
      r.id = 'promoRipple';
      document.body.appendChild(r);
    }
  });
}

async function setCursor(page, x, y, clickScale = 1, rippleProgress = 0) {
  await page.evaluate(({ x, y, clickScale, rippleProgress }) => {
    const c = document.getElementById('promoCursor');
    const r = document.getElementById('promoRipple');
    if (c) c.style.transform = `translate(${x}px, ${y}px) scale(${clickScale})`;
    if (r) {
      if (rippleProgress > 0 && rippleProgress < 1) {
        r.style.opacity = String(1 - rippleProgress);
        r.style.transform = `translate(${x}px, ${y}px) scale(${0.25 + rippleProgress * 1.45})`;
      } else {
        r.style.opacity = '0';
      }
    }
  }, { x, y, clickScale, rippleProgress });
}

const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
const ease = x => {
  const t = Math.max(0, Math.min(1, x));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

async function snap(cdp, dir, idx) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
  const file = path.join(dir, `f_${String(idx).padStart(4, '0')}.jpg`);
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
}

async function getElCenter(page, selectorRegexOrFn) {
  return page.evaluate((mode) => {
    let el = null;
    if (mode === 'tab_calendario') {
      el = Array.from(document.querySelectorAll('button, [role="tab"]')).find(b => /calendario/i.test((b.textContent || '').trim()) && b.offsetParent !== null);
    } else if (mode === 'tab_modulos') {
      el = Array.from(document.querySelectorAll('button, [role="tab"]')).find(b => /módulos del plan|modulos del plan/i.test((b.textContent || '').trim()) && b.offsetParent !== null);
    } else if (mode === 'btn_dms') {
      el = document.querySelector('#openClientDmBtn, [onclick*="openClientDm"]');
      if (!el || el.offsetParent === null) {
        el = Array.from(document.querySelectorAll('button')).find(b => /abrir panel/i.test((b.textContent || '').trim()) && /mensajes|dm/i.test((b.closest('article, div, section')?.textContent || '')) && b.offsetParent !== null);
      }
    }
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
  }, selectorRegexOrFn);
}

// Clip 1: Real Portal (index.html) scrolling smoothly Hero -> Equipo/Antes y Después -> Tienda/Sistemas
async function recordPortal(browser, baseUrl) {
  const dir = path.join(CLIPS_DIR, 'portal');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2000);
  await preparePage(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);

  const targets = await page.evaluate(() => {
    const comp = document.querySelector('#comparativa');
    const eco = document.querySelector('#ecosistema') || document.querySelector('#tiendas') || document.querySelector('#servicios');
    return {
      maxScroll: Math.max(800, document.documentElement.scrollHeight - window.innerHeight),
      compY: comp ? Math.max(0, comp.getBoundingClientRect().top + window.scrollY - 24) : 820,
      ecoY: eco ? Math.max(0, eco.getBoundingClientRect().top + window.scrollY - 24) : 1700
    };
  });

  const TOTAL = 105; // 7s @ 15fps
  for (let i = 0; i < TOTAL; i++) {
    let sy = 0, cx = 320, cy = 440;
    if (i < 25) {
      const p = ease(i / 24);
      sy = 0;
      cx = lerp(240, 920, p);
      cy = lerp(520, 320, p);
    } else if (i < 65) {
      const p = ease((i - 25) / 39);
      sy = lerp(0, Math.min(targets.compY, targets.maxScroll), p);
      cx = lerp(920, 620, p);
      cy = lerp(320, 420, p);
    } else {
      const p = ease((i - 65) / 39);
      sy = lerp(Math.min(targets.compY, targets.maxScroll), Math.min(targets.ecoY, targets.maxScroll), p);
      cx = lerp(620, 880, p);
      cy = lerp(420, 380, p);
    }
    await page.evaluate((y) => window.scrollTo(0, y), Math.round(sy));
    await setCursor(page, cx, cy);
    await snap(cdp, dir, i);
  }
  await ctx.close();
  console.log(`✅ Clip "portal" recorded (${TOTAL} frames)`);
  return { frames: TOTAL, fps: FPS };
}

// Clip 2: Real Client Panel (Resumen) gliding across populated KPIs + scrolling down
async function recordPanel(browser, baseUrl) {
  const dir = path.join(CLIPS_DIR, 'panel');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.addInitScript(() => {
    localStorage.setItem('karen_client_token', 'demo_promo_token_2026');
    sessionStorage.setItem('karen_client_upload_popup_seen', '1');
    window.api = (u, opts) => fetch(u, opts).then(r => r.json());
  });
  await page.goto(`${baseUrl}/client.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2000);
  await preparePage(page);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch {} });
  });
  await page.waitForTimeout(250);

  const TOTAL = 105; // 7s @ 15fps
  for (let i = 0; i < TOTAL; i++) {
    let sy = 0, cx = 200, cy = 210;
    if (i < 42) {
      // Glide cursor across all 4 KPI cards (Seguidores, Alcance, Vistas, Interacciones)
      const p = ease(i / 41);
      sy = 0;
      cx = lerp(190, 1060, p);
      cy = 205 + Math.sin(p * Math.PI * 2) * 14;
    } else if (i < 66) {
      // Glide to Objetivos progress bar
      const p = ease((i - 42) / 23);
      sy = 0;
      cx = lerp(1060, 560, p);
      cy = lerp(205, 315, p);
    } else {
      // Scroll gently down to show Tu Material, Próximo en calendario & IG phone mockup
      const p = ease((i - 66) / 38);
      sy = lerp(0, 260, p);
      cx = lerp(560, 990, p);
      cy = lerp(315, 480, p);
    }
    await page.evaluate((y) => {
      document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch {} });
      window.scrollTo(0, y);
    }, Math.round(sy));
    await setCursor(page, cx, cy);
    await snap(cdp, dir, i);
  }
  await ctx.close();
  console.log(`✅ Clip "panel" recorded (${TOTAL} frames)`);
  return { frames: TOTAL, fps: FPS };
}

// Clip 3: Live tab click into Calendario + opening real DMs modal
async function recordAutomation(browser, baseUrl) {
  const dir = path.join(CLIPS_DIR, 'automation');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.addInitScript(() => {
    localStorage.setItem('karen_client_token', 'demo_promo_token_2026');
    sessionStorage.setItem('karen_client_upload_popup_seen', '1');
    window.api = (u, opts) => fetch(u, opts).then(r => r.json());
  });
  await page.goto(`${baseUrl}/client.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2000);
  await preparePage(page);
  await page.evaluate(() => {
    document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch {} });
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(250);

  const calPos = (await getElCenter(page, 'tab_calendario')) || { x: 340, y: 100 };
  const TOTAL = 120; // 8s @ 15fps
  let calClicked = false;
  let dmOpened = false;

  for (let i = 0; i < TOTAL; i++) {
    let cx = calPos.x, cy = calPos.y, cs = 1, rp = 0;
    if (i < 16) {
      const p = ease(i / 15);
      cx = lerp(140, calPos.x, p);
      cy = lerp(190, calPos.y, p);
    } else if (i < 24) {
      // Click Calendario tab with ripple!
      const p = (i - 16) / 7;
      cs = p < 0.4 ? 0.85 : 1.0;
      rp = p;
      if (!calClicked && i === 18) {
        await page.evaluate(() => {
          const tab = Array.from(document.querySelectorAll('button, [role="tab"]')).find(b => /calendario/i.test((b.textContent || '').trim()) && b.offsetParent !== null);
          if (tab) tab.click();
          window.scrollTo(0, 0);
        });
        calClicked = true;
      }
    } else if (i < 60) {
      // Hover across scheduled posts inside the real calendar
      const p = ease((i - 24) / 35);
      const sy = lerp(0, 120, Math.min(1, p * 1.4));
      await page.evaluate((y) => window.scrollTo(0, y), Math.round(sy));
      cx = lerp(calPos.x, 820, p);
      cy = lerp(calPos.y, 440, p);
    } else if (i < 68) {
      // Open DMs modal live with ripple
      const p = (i - 60) / 7;
      cx = 640; cy = 340; cs = p < 0.4 ? 0.88 : 1; rp = p;
      if (!dmOpened && i === 62) {
        await page.evaluate(() => {
          const dmBtn = document.querySelector('#openClientDmBtn, [onclick*="openClientDm"]');
          if (dmBtn) dmBtn.click();
          const dlg = document.getElementById('clientDmDialog');
          if (dlg && !dlg.open) dlg.showModal();
          // Ensure cursor & ripple stay on top of modal layer? Re-append inside dialog!
          const cur = document.getElementById('promoCursor');
          const rip = document.getElementById('promoRipple');
          if (dlg && cur) dlg.appendChild(cur);
          if (dlg && rip) dlg.appendChild(rip);
        });
        dmOpened = true;
      }
    } else {
      // Hover prepared replies inside the real DM dialog
      const p = ease((i - 68) / 51);
      cx = lerp(380, 960, p);
      cy = lerp(320, 465, p);
    }
    await setCursor(page, cx, cy, cs, rp);
    await snap(cdp, dir, i);
  }
  await ctx.close();
  console.log(`✅ Clip "automation" recorded (${TOTAL} frames)`);
  return { frames: TOTAL, fps: FPS };
}

// Clip 4: Click Módulos del plan -> navigate to real servicios.html and scroll all 6 cards
async function recordEcosystem(browser, baseUrl) {
  const dir = path.join(CLIPS_DIR, 'ecosystem');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.addInitScript(() => {
    localStorage.setItem('karen_client_token', 'demo_promo_token_2026');
    sessionStorage.setItem('karen_client_upload_popup_seen', '1');
    window.api = (u, opts) => fetch(u, opts).then(r => r.json());
  });
  await page.goto(`${baseUrl}/client.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1800);
  await preparePage(page);
  await page.evaluate(() => {
    const extTab = Array.from(document.querySelectorAll('button, [role="tab"]')).find(b => /módulos del plan|modulos del plan/i.test((b.textContent || '').trim()) && b.offsetParent !== null);
    if (extTab) extTab.click();
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(350);

  const TOTAL = 105; // 7s @ 15fps
  let navigatedServicios = false;

  for (let i = 0; i < TOTAL; i++) {
    if (i < 50) {
      // Hover across Módulos disponibles según tu plan
      const p = ease(i / 49);
      const cx = lerp(230, 980, p);
      const cy = p < 0.5 ? 290 : 420;
      await setCursor(page, cx, cy);
      await snap(cdp, dir, i);
    } else {
      if (!navigatedServicios) {
        await page.goto(`${baseUrl}/servicios.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(1200);
        await preparePage(page);
        await page.evaluate(() => window.scrollTo(0, 0));
        navigatedServicios = true;
      }
      const p = ease((i - 50) / 54);
      const sy = lerp(0, 140, p);
      await page.evaluate((y) => window.scrollTo(0, y), Math.round(sy));
      const cx = lerp(250, 950, p);
      const cy = p < 0.5 ? 390 : 540;
      await setCursor(page, cx, cy);
      await snap(cdp, dir, i);
    }
  }
  await ctx.close();
  console.log(`✅ Clip "ecosystem" recorded (${TOTAL} frames)`);
  return { frames: TOTAL, fps: FPS };
}

const { server, port } = await startServer();
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ headless: true });

const SKIP_PORTAL = process.argv.includes('--skip-portal');
try {
  const existing = SKIP_PORTAL && fs.existsSync(path.join(BASE, 'clips.json'))
    ? JSON.parse(fs.readFileSync(path.join(BASE, 'clips.json'), 'utf8')).clips
    : {};
  const meta = {
    fps: FPS,
    viewport: VIEWPORT,
    clips: {
      portal: SKIP_PORTAL && existing.portal ? existing.portal : await recordPortal(browser, baseUrl),
      panel: await recordPanel(browser, baseUrl),
      automation: await recordAutomation(browser, baseUrl),
      ecosystem: await recordEcosystem(browser, baseUrl)
    }
  };
  fs.writeFileSync(path.join(BASE, 'clips.json'), JSON.stringify(meta, null, 2));
  console.log('🎬 All live web walkthrough clips saved →', CLIPS_DIR);
} finally {
  await browser.close();
  server.close();
}
