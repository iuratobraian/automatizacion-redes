import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = path.resolve(process.cwd());
const PUBLIC_DIR = path.join(ROOT, 'karen-agency-vercel', 'public');
const BASE = path.join(ROOT, 'promo-video-studio', 'portal-promo-v4');
const CLIPS_DIR = path.join(BASE, 'clips');
fs.mkdirSync(CLIPS_DIR, { recursive: true });

const FPS = 15;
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
  enabledPanels: { redes: true, dms: true, comments: true, tienda: true, landing: true, ads: true, automation: true },
  serviceConfigs: { automation: { maxAccounts: 10 } },
  metrics: {
    followersStart: 12450, followers: 13290, monthlyFollowersGoal: 1000,
    reachMonthly: 68400, engagementRate: 6.8, dmSalesCount: 47, igPostsTotal: 42
  },
  igAnalytics: {
    account: {
      followers: 13290, reach28d: 68400, views28d: 148200,
      profileViews28d: 12840, totalInteractions28d: 9420,
      accountsEngaged28d: 6820, mediaCount: 42, avgLikes: 482, avgComments: 39
    }
  },
  monthlyStats: [{
    month: `${Y}-${M}`,
    label: now.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }),
    followersStart: 12450, followersEnd: 13290, followersGain: 840,
    followersGoal: 1000, postsPublished: 18, reachMonthly: 68400, engagementRate: 6.8, dmSalesCount: 47
  }],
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
    { id: 'p1', type: 'reel', title: 'Rutina Glow en 30s', caption: 'Rutina Glow en 30 segundos con Sérum Vitamina C', status: 'published', publishedAt: mkDate(2, '19:00'), scheduledAt: mkDate(2, '19:00'), imageUrl: '/agency-assets/guide-angle-45deg.jpg', mediaUrl: '/agency-assets/guide-angle-45deg.jpg', views: 24800, totalInteractions: 1640 },
    { id: 'p2', type: 'carousel', title: '3 errores al hidratar', caption: '3 errores comunes al hidratar tu piel', status: 'published', publishedAt: mkDate(4, '18:30'), scheduledAt: mkDate(4, '18:30'), imageUrl: '/agency-assets/guide-angle-detail.jpg', mediaUrl: '/agency-assets/guide-angle-detail.jpg', views: 19400, totalInteractions: 1320 },
    { id: 'p3', type: 'story', title: 'Promo 3 cuotas s/int', caption: 'Lanzamiento 3 cuotas sin interés', status: 'published', publishedAt: mkDate(6, '13:00'), scheduledAt: mkDate(6, '13:00'), imageUrl: '/agency-assets/guide-angle-flatlay.jpg', mediaUrl: '/agency-assets/guide-angle-flatlay.jpg', views: 14200, totalInteractions: 980 },
    { id: 'p4', type: 'reel', title: 'Unboxing Kit Nocturno', caption: 'Unboxing del Kit Hidratación Nocturna', status: 'published', publishedAt: mkDate(8, '20:00'), scheduledAt: mkDate(8, '20:00'), imageUrl: '/agency-assets/guide-angle-lifestyle.jpg', mediaUrl: '/agency-assets/guide-angle-lifestyle.jpg', views: 31500, totalInteractions: 2290 },
    { id: 'p5', type: 'feed', title: 'Testimonio clienta real', caption: 'Resultados reales en 14 días', status: 'scheduled', scheduledAt: mkDate(11, '19:00'), imageUrl: '/agency-assets/guide-angle-45deg.jpg', mediaUrl: '/agency-assets/guide-angle-45deg.jpg' },
    { id: 'p6', type: 'reel', title: 'Detrás de escena Lab', caption: 'Cómo formulamos nuestros activos', status: 'scheduled', scheduledAt: mkDate(14, '19:30'), imageUrl: '/agency-assets/guide-angle-detail.jpg', mediaUrl: '/agency-assets/guide-angle-detail.jpg' }
  ],
  dms: [],
  comments: []
};

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json'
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
        res.end(JSON.stringify({ success: true, linked: true, summary: { productsCount: 38, totalStockUnits: 412, lowStockCount: 2, outOfStockCount: 0, ordersCount: 64 } }));
        return;
      }
      if (urlPath.startsWith('/api/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, gateway: {}, services: [] }));
        return;
      }
      if (/admin/i.test(urlPath)) { res.writeHead(403); res.end('Forbidden'); return; }
      let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      let filePath = path.join(PUBLIC_DIR, rel);
      if (!fs.existsSync(filePath) && !path.extname(rel) && fs.existsSync(filePath + '.html')) filePath += '.html';
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
        return;
      }
      res.writeHead(404); res.end('Not found');
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function preparePage(page, withCursor = true) {
  await page.evaluate((showCur) => {
    document.querySelectorAll('a, button').forEach(el => {
      const txt = (el.textContent || '').trim().toLowerCase();
      const href = (el.getAttribute('href') || '').toLowerCase();
      if (txt.includes('dirección') || txt.includes('direccion') || href.includes('admin')) el.style.display = 'none';
    });
    document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch {} });
    document.querySelectorAll('#clientDriveConnectDialog, #clOnbDialog, #clOnbOverlay, .ks-loading-overlay, #ksLoadingOverlay, #toast, .hero-video-unmute').forEach(el => {
      try { if (el.tagName === 'DIALOG' && el.open) el.close(); } catch {}
      el.style.display = 'none';
    });
    document.querySelectorAll('*').forEach(el => {
      if (el.id === 'promoCursor' || el.id === 'promoRipple') return;
      const cs = window.getComputedStyle(el);
      if (cs.position === 'fixed') {
        const rect = el.getBoundingClientRect();
        const tag = el.tagName.toLowerCase();
        const cls = (el.className || '').toString().toLowerCase();
        if (cls.includes('faq') || cls.includes('support') || cls.includes('fab') || cls.includes('onb')) {
          el.style.display = 'none';
        } else if (tag !== 'header' && tag !== 'nav' && tag !== 'dialog' && rect.top > window.innerHeight * 0.55 && rect.height < 140 && rect.width < 280) {
          el.style.display = 'none';
        }
      }
    });
    document.querySelectorAll('.reveal-section, [data-reveal]').forEach(el => {
      el.classList.add('is-visible'); el.style.opacity = '1'; el.style.transform = 'none';
    });
    document.querySelectorAll('video').forEach(v => { v.removeAttribute('controls'); try { v.pause(); } catch {} });

    if (showCur && !document.getElementById('promoCursorStyle')) {
      const st = document.createElement('style');
      st.id = 'promoCursorStyle';
      st.textContent = `
        #promoCursor {
          position: fixed; left: 0; top: 0; width: 28px; height: 28px;
          z-index: 2147483647; pointer-events: none; transform: translate(-100px, -100px);
          filter: drop-shadow(0 4px 10px rgba(0,0,0,0.55)) drop-shadow(0 0 8px rgba(16,185,129,0.75));
        }
        * { scroll-behavior: auto !important; }
      `;
      document.head.appendChild(st);
      const c = document.createElement('div');
      c.id = 'promoCursor';
      c.innerHTML = `<svg viewBox="0 0 28 28" width="28" height="28" fill="none"><path d="M5 3L23 13.5L14.2 15.8L10.5 24.5L5 3Z" fill="#ecfdf5" stroke="#06281e" stroke-width="2" stroke-linejoin="round"/></svg>`;
      document.body.appendChild(c);
    }
  }, withCursor);
}

const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
const ease = x => { const t = Math.max(0, Math.min(1, x)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

async function snap(cdp, dir, idx) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
  fs.writeFileSync(path.join(dir, `f_${String(idx).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
}

// Clip 1: Desktop Portal — #comparativa (Antes y Después) & #equipo
async function recordBeforeAfter(browser, baseUrl) {
  const dir = path.join(CLIPS_DIR, 'before_after');
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2000);
  await preparePage(page, true);

  const pos = await page.evaluate(() => {
    const eq = document.getElementById('equipo');
    const comp = document.getElementById('comparativa');
    return {
      compY: comp ? Math.max(0, comp.getBoundingClientRect().top + window.scrollY - 20) : 950,
      eqY: eq ? Math.max(0, eq.getBoundingClientRect().top + window.scrollY - 20) : 650,
      maxY: Math.max(800, document.documentElement.scrollHeight - window.innerHeight)
    };
  });

  const TOTAL = 95;
  for (let i = 0; i < TOTAL; i++) {
    const p = ease(i / (TOTAL - 1));
    const sy = lerp(pos.compY, Math.min(pos.compY + 520, pos.maxY), p);
    const cx = lerp(260, 1020, ease(Math.min(1, p * 1.15)));
    const cy = 340 + Math.sin(p * Math.PI * 2) * 85;
    await page.evaluate(({ y, cx, cy }) => {
      window.scrollTo(0, y);
      const c = document.getElementById('promoCursor');
      if (c) c.style.transform = `translate(${cx}px, ${cy}px)`;
    }, { y: Math.round(sy), cx, cy });
    await snap(cdp, dir, i);
  }
  await ctx.close();
  console.log(`✅ Clip "before_after" recorded (${TOTAL} frames)`);
  return { frames: TOTAL, fps: FPS };
}

// Clip 2: LIVE MOBILE iPhone (390x844) Walkthrough of client.html
async function recordMobilePanel(browser, baseUrl) {
  const dir = path.join(CLIPS_DIR, 'mobile_panel');
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.addInitScript(() => {
    localStorage.setItem('karen_client_token', 'demo_promo_token_2026');
    sessionStorage.setItem('karen_client_upload_popup_seen', '1');
    window.api = (u, opts) => fetch(u, opts).then(r => r.json());
  });
  await page.goto(`${baseUrl}/client.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2100);
  await preparePage(page, false);
  await page.evaluate(() => {
    document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch {} });
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(250);

  const maxScroll = await page.evaluate(() => Math.min(920, Math.max(300, document.documentElement.scrollHeight - window.innerHeight)));
  const TOTAL = 100;
  for (let i = 0; i < TOTAL; i++) {
    const p = i < 18 ? 0 : ease((i - 18) / (TOTAL - 19));
    const sy = Math.round(lerp(0, maxScroll, p));
    await page.evaluate((y) => {
      document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch {} });
      window.scrollTo(0, y);
    }, sy);
    await snap(cdp, dir, i);
  }
  await ctx.close();
  console.log(`✅ Clip "mobile_panel" recorded (${TOTAL} frames @ 390x844)`);
  return { frames: TOTAL, fps: FPS };
}

// Clip 3: Desktop Material & Avatar -> Publicados -> index.html#soluciones
async function recordAvatarSolutions(browser, baseUrl) {
  const dir = path.join(CLIPS_DIR, 'avatar_solutions');
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.addInitScript(() => {
    localStorage.setItem('karen_client_token', 'demo_promo_token_2026');
    sessionStorage.setItem('karen_client_upload_popup_seen', '1');
    window.api = (u, opts) => fetch(u, opts).then(r => r.json());
  });
  await page.goto(`${baseUrl}/client.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2000);
  await preparePage(page, true);
  await page.evaluate(() => {
    document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch {} });
    const tab = Array.from(document.querySelectorAll('button, [role="tab"]')).find(b => /material/i.test((b.textContent || '').trim()) && b.offsetParent !== null);
    if (tab) tab.click();
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(350);

  const TOTAL = 110;
  let pubClicked = false;
  let solNavigated = false;
  let solBaseY = 0;

  for (let i = 0; i < TOTAL; i++) {
    if (i < 46) {
      const p = ease(i / 45);
      const sy = Math.round(lerp(0, 220, p));
      await page.evaluate(({ y, cx, cy }) => {
        document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch {} });
        window.scrollTo(0, y);
        const c = document.getElementById('promoCursor');
        if (c) c.style.transform = `translate(${cx}px, ${cy}px)`;
      }, { y: sy, cx: lerp(240, 920, p), cy: lerp(260, 420, p) });
    } else if (i < 72) {
      if (!pubClicked) {
        await page.evaluate(() => {
          const tab = Array.from(document.querySelectorAll('button, [role="tab"]')).find(b => /publicados/i.test((b.textContent || '').trim()) && b.offsetParent !== null);
          if (tab) tab.click();
          window.scrollTo(0, 0);
        });
        await page.waitForTimeout(300);
        pubClicked = true;
      }
      const p = ease((i - 46) / 25);
      await page.evaluate(({ cx, cy }) => {
        const c = document.getElementById('promoCursor');
        if (c) c.style.transform = `translate(${cx}px, ${cy}px)`;
      }, { cx: lerp(340, 880, p), cy: 330 });
    } else {
      if (!solNavigated) {
        await page.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(1500);
        await preparePage(page, true);
        solBaseY = await page.evaluate(() => {
          const el = document.getElementById('soluciones');
          return el ? Math.max(0, el.getBoundingClientRect().top + window.scrollY - 24) : 2200;
        });
        solNavigated = true;
      }
      const p = ease((i - 72) / (TOTAL - 73));
      const sy = Math.round(lerp(solBaseY, solBaseY + 520, p));
      await page.evaluate(({ y, cx, cy }) => {
        window.scrollTo(0, y);
        const c = document.getElementById('promoCursor');
        if (c) c.style.transform = `translate(${cx}px, ${cy}px)`;
      }, { y: sy, cx: lerp(260, 960, p), cy: 360 + Math.sin(p * Math.PI) * 60 });
    }
    await snap(cdp, dir, i);
  }
  await ctx.close();
  console.log(`✅ Clip "avatar_solutions" recorded (${TOTAL} frames)`);
  return { frames: TOTAL, fps: FPS };
}

const { server, port } = await startServer();
const baseUrl = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ headless: true });
try {
  const meta = {
    fps: FPS,
    clips: {
      before_after: await recordBeforeAfter(browser, baseUrl),
      mobile_panel: await recordMobilePanel(browser, baseUrl),
      avatar_solutions: await recordAvatarSolutions(browser, baseUrl)
    }
  };
  fs.writeFileSync(path.join(BASE, 'clips.json'), JSON.stringify(meta, null, 2));
  console.log('🎬 All v4 live clips saved →', CLIPS_DIR);
} finally {
  await browser.close();
  server.close();
}
