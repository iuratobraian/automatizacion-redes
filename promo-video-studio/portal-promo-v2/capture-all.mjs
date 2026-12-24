import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const PUBLIC_DIR = path.join(ROOT, 'karen-agency-vercel', 'public');
const OUT_DIR = path.join(ROOT, 'promo-video-studio', 'portal-promo-v2', 'captures');
fs.mkdirSync(OUT_DIR, { recursive: true });

const now = new Date();
const Y = now.getFullYear();
const M = String(now.getMonth() + 1).padStart(2, '0');
const mkDate = (day, hour = '18:00') => `${Y}-${M}-${String(day).padStart(2, '0')}T${hour}:00.000Z`;

const DEMO_CLIENT = {
  id: 'demo_aura_botanicals',
  name: 'Sofía',
  businessName: 'Aura Botanicals',
  igHandle: 'aurabotanicals.ar',
  email: 'hola@aurabotanicals.com',
  plan: 'growth_ecosystem',
  status: 'active',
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
    views28d: 148200,
    totalInteractions28d: 9420,
    profileViews28d: 12840
  },
  igStats: {
    account: {
      followers: 13290,
      reach28d: 68400,
      views28d: 148200,
      profileViews28d: 12840,
      totalInteractions28d: 9420,
      accountsEngaged28d: 6820,
      avgLikes: 482,
      avgComments: 39
    }
  },
  igAccountStats: {
    followers: 13290,
    reach28d: 68400,
    views28d: 148200,
    profileViews28d: 12840,
    totalInteractions28d: 9420,
    accountsEngaged28d: 6820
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
    { id: 'up1', url: '/agency-assets/guide-angle-45deg.jpg', mediaUrl: '/agency-assets/guide-angle-45deg.jpg', filename: 'serum-vitamina-c.jpg', type: 'image', category: 'feed', createdAt: mkDate(2, '14:00'), caption: 'Sérum Vitamina C Pura' },
    { id: 'up2', url: '/agency-assets/guide-angle-detail.jpg', mediaUrl: '/agency-assets/guide-angle-detail.jpg', filename: 'textura-botanica.jpg', type: 'image', category: 'reels', createdAt: mkDate(4, '15:00'), caption: 'Textura & detalle' },
    { id: 'up3', url: '/agency-assets/guide-angle-flatlay.jpg', mediaUrl: '/agency-assets/guide-angle-flatlay.jpg', filename: 'kit-rutina-nocturna.jpg', type: 'image', category: 'feed', createdAt: mkDate(5, '11:00'), caption: 'Kit Rutina Nocturna' },
    { id: 'up4', url: '/agency-assets/guide-angle-lifestyle.jpg', mediaUrl: '/agency-assets/guide-angle-lifestyle.jpg', filename: 'lifestyle-aura.jpg', type: 'image', category: 'stories', createdAt: mkDate(6, '17:00'), caption: 'Lifestyle campaña verano' }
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
      aiSuggestedReply: '¡Hola Camila! ✨ Sí, enviamos a todo Córdoba en 48hs y tenés 3 cuotas sin interés en nuestra tienda online. Te paso el link directo con 10% OFF en tu primera compra: tiendacloud.com/aura-botanicals 💛'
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
      replyText: '¡Hola Martina! El Sérum Vitamina C está $34.200 o 3 cuotas sin interés. Ya te dejé el link directo ✨'
    }
  ],
  comments: [
    {
      id: 'cm1',
      username: 'julieta.ok',
      postTitle: 'Rutina Glow en 30s',
      text: '¡Lo necesito! ¿Precio del kit completo?',
      status: 'replied',
      replyText: '¡Hola Juli! Te enviamos toda la info y el link directo por DM ✨',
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
      if (urlPath === '/api/agency/public/site-copy' || urlPath.startsWith('/api/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
        return;
      }

      // Strictly block admin.html just in case
      if (urlPath.includes('admin')) {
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
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

async function sanitizePage(page) {
  await page.evaluate(() => {
    // Hide any admin/direction link or payment alert banners
    document.querySelectorAll('a, button').forEach(el => {
      const txt = (el.textContent || '').trim().toLowerCase();
      const href = (el.getAttribute('href') || '').toLowerCase();
      if (txt.includes('dirección') || txt.includes('direccion') || href.includes('admin')) {
        el.style.display = 'none';
      }
    });
    document.querySelectorAll('.reveal-section, [data-reveal]').forEach(el => {
      el.classList.add('is-visible');
      el.style.opacity = '1';
      el.style.transform = 'none';
    });
    const toast = document.getElementById('toast');
    if (toast) toast.style.display = 'none';
    // Hide any floating support bubble, chat launcher, or loading overlay
    document.querySelectorAll('.ks-loading-overlay, #ksLoadingOverlay, .ks-splash, .faqs-agent-fab, #faqsAgentFab, .faqs-launcher, #supportFab, .floating-support').forEach(el => {
      el.style.display = 'none';
    });
    document.querySelectorAll('a, button, div').forEach(el => {
      const cs = window.getComputedStyle(el);
      if (cs.position === 'fixed') {
        const txt = (el.textContent || '').trim().toLowerCase();
        if (txt === 'soporte' || txt === '✦' || txt === '✳' || el.className.toString().toLowerCase().includes('faq')) {
          el.style.display = 'none';
        }
      }
    });
    document.querySelectorAll('video').forEach(v => {
      v.removeAttribute('controls');
      try { v.pause(); } catch {}
    });
    document.querySelectorAll('.hero-video-unmute').forEach(el => { el.style.display = 'none'; });
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
  });
}

async function capturePortal(browser, baseUrl, mode, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2200);
  await page.evaluate(() => {
    document.querySelectorAll('video').forEach(v => { try { v.pause(); } catch {} });
  });
  await sanitizePage(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT_DIR, `portal_${mode}_hero.png`) });

  if (mode === 'desktop') {
    await page.evaluate(() => {
      const el = document.querySelector('#comparativa') || document.querySelector('#ecosistema');
      if (el) el.scrollIntoView({ behavior: 'instant', block: 'start' });
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT_DIR, `portal_${mode}_transform.png`) });

    await page.goto(`${baseUrl}/servicios.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1600);
    await sanitizePage(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT_DIR, `servicios_${mode}.png`) });
  }
  await ctx.close();
  console.log(`✅ Portal captured (${mode})`);
}

async function captureClient(browser, baseUrl, mode, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('karen_client_token', 'demo_promo_token_2026');
    sessionStorage.setItem('karen_client_upload_popup_seen', '1');
    window.api = (u, opts) => fetch(u, opts).then(r => r.json());
  });
  await page.goto(`${baseUrl}/client.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2200);
  await sanitizePage(page);

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT_DIR, `client_${mode}_overview.png`) });

  await page.evaluate(() => {
    window.scrollTo(0, 0);
    const tabs = Array.from(document.querySelectorAll('button, [role="tab"]'));
    const calTab = tabs.find(b => /calendario/i.test((b.textContent || '').trim()) && b.offsetParent !== null);
    if (calTab) calTab.click();
  });
  await page.waitForTimeout(450);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT_DIR, `client_${mode}_calendar.png`) });

  await page.evaluate(() => {
    const dmBtn = document.querySelector('#openClientDmBtn, [onclick*="openClientDm"]');
    if (dmBtn) dmBtn.click();
    const dlg = document.getElementById('clientDmDialog');
    if (dlg && !dlg.open) dlg.showModal();
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, `client_${mode}_dms.png`) });

  await page.evaluate(() => {
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    window.scrollTo(0, 0);
    const tabs = Array.from(document.querySelectorAll('button, [role="tab"]'));
    const extTab = tabs.find(b => /módulos del plan|modulos del plan/i.test((b.textContent || '').trim()) && b.offsetParent !== null);
    if (extTab) extTab.click();
  });
  await page.waitForTimeout(450);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT_DIR, `client_${mode}_ecosystem.png`) });

  await ctx.close();
  console.log(`✅ Client panel captured (${mode})`);
}

const { server, port } = await startServer();
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ headless: true });
try {
  await capturePortal(browser, baseUrl, 'desktop', { width: 1360, height: 820 });
  await capturePortal(browser, baseUrl, 'mobile', { width: 430, height: 820 });
  await captureClient(browser, baseUrl, 'desktop', { width: 1360, height: 820 });
  await captureClient(browser, baseUrl, 'mobile', { width: 430, height: 820 });
} finally {
  await browser.close();
  server.close();
}
console.log('🎬 Fresh sanitized captures saved to:', OUT_DIR);
