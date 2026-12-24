import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const PUB_DIR = path.join(ROOT, 'karen-agency-vercel', 'public');
const OUT_DIR = path.join(ROOT, 'promo-video-studio', 'ks-nuevos-2026', 'captures');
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
  avatarUrl: '/agency-assets/guide-angle-45deg.jpg',
  profilePicUrl: '/agency-assets/guide-angle-45deg.jpg',
  avatarConfig: { photoUrl: '/agency-assets/guide-angle-45deg.jpg', requested: true },
  instagramSnapshot: {
    profilePicUrl: '/agency-assets/guide-angle-45deg.jpg',
    views28d: 184500,
    profileViews28d: 4280,
    totalInteractions28d: 9420
  },
  igAnalytics: {
    account: {
      profilePicUrl: '/agency-assets/guide-angle-45deg.jpg',
      views28d: 184500,
      profileViews28d: 4280,
      totalInteractions28d: 9420
    }
  },
  bio: 'Cosmética botánica consciente ✨ Envíos a todo el país · 3 cuotas sin interés',
  socialLinks: {
    instagram: 'https://instagram.com/aurabotanicals.ar',
    storeUrl: 'https://tiendacloud.com/aura-botanicals',
    facebook: 'https://facebook.com/aurabotanicals',
    tiktok: 'https://tiktok.com/@aurabotanicals'
  },
  enabledPanels: {
    redes: true, dms: true, comments: true, tienda: true, landing: true, ads: true, automation: true, maps: true
  },
  serviceConfigs: { automation: { maxAccounts: 10 } },
  metrics: {
    followersStart: 12450, followers: 13580, monthlyFollowersGoal: 1200,
    reachMonthly: 74200, engagementRate: 7.4, dmSalesCount: 53
  },
  monthlyStats: [{
    month: `${Y}-${M}`,
    label: now.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }),
    followersStart: 12450, followersEnd: 13580, followersGain: 1130, followersGoal: 1200,
    postsPublished: 21, reachMonthly: 74200, engagementRate: 7.4, dmSalesCount: 53
  }],
  objectives: [
    { id: 'obj1', title: 'Crecimiento orgánico + Reels', current: 1130, target: 1200, unit: 'seguidores' },
    { id: 'obj2', title: 'Consultas por DM & WhatsApp', current: 158, target: 170, unit: 'leads' },
    { id: 'obj3', title: 'Pedidos automáticos TiendaCloud', current: 78, target: 85, unit: 'ventas' }
  ],
  uploads: [
    { id: 'up1', url: '/agency-assets/guide-angle-45deg.jpg', mediaUrl: '/agency-assets/guide-angle-45deg.jpg', filename: 'serum-vitamina-c.jpg', type: 'image', category: 'feed', createdAt: mkDate(2, '14:00'), caption: 'Sérum Vitamina C' },
    { id: 'up2', url: '/agency-assets/guide-angle-detail.jpg', mediaUrl: '/agency-assets/guide-angle-detail.jpg', filename: 'textura.jpg', type: 'image', category: 'reels', createdAt: mkDate(4, '15:00'), caption: 'Textura' },
    { id: 'up3', url: '/agency-assets/guide-angle-flatlay.jpg', mediaUrl: '/agency-assets/guide-angle-flatlay.jpg', filename: 'kit.jpg', type: 'image', category: 'feed', createdAt: mkDate(5, '11:00'), caption: 'Kit Nocturno' },
    { id: 'up4', url: '/agency-assets/guide-angle-lifestyle.jpg', mediaUrl: '/agency-assets/guide-angle-lifestyle.jpg', filename: 'reel-avatar-1.mp4', type: 'video', category: 'avatar', createdAt: mkDate(6, '12:00'), caption: 'Avatar Hook 1' },
    { id: 'up5', url: '/agency-assets/guide-angle-45deg.jpg', mediaUrl: '/agency-assets/guide-angle-45deg.jpg', filename: 'reel-avatar-2.mp4', type: 'video', category: 'avatar', createdAt: mkDate(7, '12:00'), caption: 'Avatar Hook 2' },
    { id: 'up6', url: '/agency-assets/guide-angle-detail.jpg', mediaUrl: '/agency-assets/guide-angle-detail.jpg', filename: 'reel-avatar-3.mp4', type: 'video', category: 'avatar', createdAt: mkDate(8, '12:00'), caption: 'Avatar Hook 3' }
  ],
  posts: [
    { id: 'p1', type: 'reel', title: 'Rutina Glow 30s', caption: 'Rutina Glow en 30s', status: 'published', publishedAt: mkDate(2, '19:00'), scheduledAt: mkDate(2, '19:00'), imageUrl: '/agency-assets/guide-angle-45deg.jpg', mediaUrl: '/agency-assets/guide-angle-45deg.jpg' },
    { id: 'p2', type: 'carousel', title: '3 claves piel sana', caption: '3 claves para cuidar tu piel', status: 'published', publishedAt: mkDate(5, '18:30'), scheduledAt: mkDate(5, '18:30'), imageUrl: '/agency-assets/guide-angle-detail.jpg', mediaUrl: '/agency-assets/guide-angle-detail.jpg' },
    { id: 'p3', type: 'reel', title: 'Unboxing Kit Duo', caption: 'Unboxing Kit Duo', status: 'scheduled', scheduledAt: mkDate(12, '19:00'), imageUrl: '/agency-assets/guide-angle-flatlay.jpg', mediaUrl: '/agency-assets/guide-angle-flatlay.jpg' },
    { id: 'p4', type: 'feed', title: 'Promo 3 cuotas', caption: '3 cuotas sin interés', status: 'scheduled', scheduledAt: mkDate(16, '18:00'), imageUrl: '/agency-assets/guide-angle-lifestyle.jpg', mediaUrl: '/agency-assets/guide-angle-lifestyle.jpg' },
    { id: 'p5', type: 'reel', title: 'Lanzamiento Verano', caption: 'Lanzamiento Verano', status: 'scheduled', scheduledAt: mkDate(22, '20:00'), imageUrl: '/agency-assets/guide-angle-45deg.jpg', mediaUrl: '/agency-assets/guide-angle-45deg.jpg' }
  ],
  dms: [
    { id: 'dm1', username: 'camila.morales', direction: 'received', status: 'ai_drafted', priorityFollowUp: true, receivedAt: new Date(Date.now() - 8 * 60000).toISOString(), message: '¡Hola! ¿Tienen stock del Sérum y envían a Córdoba?', aiSuggestedReply: '¡Hola Camila! Sí, hay stock y enviamos en 48 hs a Córdoba ✨ Link directo con 3 cuotas s/int: tiendacloud.com/aura-botanicals' },
    { id: 'dm2', username: 'valentina.ok', direction: 'received', status: 'auto_replied', receivedAt: new Date(Date.now() - 50 * 60000).toISOString(), message: 'Precio del Kit Nocturno?', replyText: '¡Hola Valen! Sale $34.200 en 3 cuotas sin interés 💛' }
  ],
  comments: []
};

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json'
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/api/agency/client/me') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ success: true, client: DEMO_CLIENT }));
  }
  if (urlPath === '/api/agency/client/tiendacloud') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ success: true, linked: true, summary: { productsCount: 42, totalStockUnits: 518, lowStockCount: 1, outOfStockCount: 0, ordersCount: 78 } }));
  }
  if (urlPath === '/api/agency/payment-gateway' || urlPath === '/api/agency/one-time-services') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ success: true, gateway: {}, services: [] }));
  }

  let rel = urlPath.replace(/^\/+/, '');
  if (rel.startsWith('servicios/')) rel = 'servicios.html';
  else if (rel === 'servicios') rel = 'servicios.html';
  else if (rel === '' || rel === 'agency') rel = 'index.html';

  const filePath = path.join(PUB_DIR, rel);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
    return fs.createReadStream(filePath).pipe(res);
  }
  res.writeHead(404);
  res.end('Not found');
});

await new Promise(r => server.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });

try {
  // Capture desktop & mobile of current Dec 23 client.html and servicios.html
  for (const [name, vp] of [['desktop', { width: 1360, height: 820 }], ['mobile', { width: 430, height: 820 }]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      localStorage.setItem('karen_client_token', 'demo_promo_2026');
      sessionStorage.setItem('karen_client_upload_popup_seen', '1');
      window.api = (u, opts) => fetch(u, opts).then(r => r.json());
    });
    await page.goto(`${baseUrl}/client.html`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    await page.evaluate(() => {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      document.querySelectorAll('.reveal-section').forEach(s => s.classList.add('is-visible'));
      const t = document.getElementById('toast');
      if (t) t.style.display = 'none';
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT_DIR, `client_${name}_top.png`) });

    await page.evaluate(() => {
      document.querySelector('[data-k="tab:calendario"]')?.click();
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT_DIR, `client_${name}_cal.png`) });

    await page.evaluate(() => {
      document.querySelector('[data-k="tab:extras"]')?.click();
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT_DIR, `client_${name}_eco.png`) });
    await ctx.close();
  }
  console.log('✅ Fresh Dec 23 client panel views captured to', OUT_DIR);
} finally {
  await browser.close();
  server.close();
}
