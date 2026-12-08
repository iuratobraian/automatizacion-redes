import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const AGENCY_DIR = path.join(ROOT, 'public', 'agency');
const OUT_DIR = path.join(ROOT, 'promo-video-studio', 'captures');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Build realistic dates for the current month so the calendar is richly populated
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
    dmSalesCount: 47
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
    },
    {
      id: 'dm4',
      username: 'lucia.ferrari',
      direction: 'received',
      status: 'replied',
      receivedAt: new Date(Date.now() - 240 * 60000).toISOString(),
      message: '¡Me llegó el pedido, hermoso el packaging!',
      replyText: '¡Qué alegría Lucía! Gracias por confiar en Aura Botanicals 💛'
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
  '.webp': 'image/webp'
};

function startMockServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];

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

      // Static files under /agency-assets/... or /agency/... or root
      let rel = urlPath.replace(/^\/(agency-assets|agency)\/?/, '');
      if (!rel || rel === '/') rel = 'client.html';
      const filePath = path.join(AGENCY_DIR, rel);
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
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

async function captureMode(browser, baseUrl, modeName, viewport) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 2
  });
  const page = await context.newPage();
  page.on('console', m => { if (m.type() === 'error') console.error('[PAGE CONSOLE]', m.text()); });
  page.on('pageerror', e => console.error('[PAGE ERROR]', e.message));

  // Pre-seed token, window.api shim, & suppress welcome upload popup so dashboard renders cleanly
  await page.addInitScript(() => {
    localStorage.setItem('karen_client_token', 'demo_promo_token_2026');
    sessionStorage.setItem('karen_client_upload_popup_seen', '1');
    window.api = (u, opts) => fetch(u, opts).then(r => r.json());
  });

  await page.goto(`${baseUrl}/agency/client.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);

  // Close any open modal just in case
  await page.evaluate(() => {
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    document.querySelectorAll('.reveal-section').forEach(s => s.classList.add('is-visible'));
    const toast = document.getElementById('toast');
    if (toast) toast.style.display = 'none';
  });
  await page.waitForTimeout(400);

  // 1. Overview (Top of Client Panel: Greeting + Growth Metrics + Objectives + IG Phone Mockup)
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT_DIR, `client_${modeName}_overview.png`), fullPage: false });

  // 2. Calendar section
  await page.evaluate(() => {
    const el = document.getElementById('clientCalendarSection');
    if (el) el.scrollIntoView({ behavior: 'instant', block: 'start' });
    window.scrollBy(0, -18);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT_DIR, `client_${modeName}_calendar.png`), fullPage: false });

  // 3. DMs dialog
  await page.evaluate(() => {
    const dmBtn = document.querySelector('#openClientDmBtn, [onclick*="openClientDm"]');
    if (dmBtn) dmBtn.click();
    const dlg = document.getElementById('clientDmDialog');
    if (dlg && !dlg.open) dlg.showModal();
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT_DIR, `client_${modeName}_dms.png`), fullPage: false });

  // 4. Ecosystem modules (close DM dialog first!)
  await page.evaluate(() => {
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    const tienda = document.getElementById('panelTienda');
    if (tienda) {
      tienda.scrollIntoView({ behavior: 'instant', block: 'start' });
      window.scrollBy(0, -18);
    }
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT_DIR, `client_${modeName}_ecosystem.png`), fullPage: false });

  await context.close();
  console.log(`✅ Captured ${modeName} views cleanly.`);
}

const { server, port } = await startMockServer();
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ headless: true });

try {
  await captureMode(browser, baseUrl, 'desktop', { width: 1360, height: 820 });
  await captureMode(browser, baseUrl, 'mobile', { width: 430, height: 820 });
} finally {
  await browser.close();
  server.close();
}
console.log('🎬 All Client Panel captures saved to:', OUT_DIR);
