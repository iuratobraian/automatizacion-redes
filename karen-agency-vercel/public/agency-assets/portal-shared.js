(() => {
  'use strict';

  const FONT_STORAGE_KEY = 'karen_site_font_preset';
  const MUSIC_STORAGE_KEY = 'karen_ambient_player_state_v1';

  const FONT_PRESETS = {
    classic: {
      label: 'Clásica Editorial (Playfair + Plus Jakarta)',
      serif: "'Playfair Display', Georgia, serif",
      sans: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
      gfont: 'Playfair+Display:ital,wght@0,600;0,700;1,600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800'
    },
    modern: {
      label: 'Moderna (Montserrat + Inter)',
      serif: "'Montserrat', system-ui, sans-serif",
      sans: "'Inter', system-ui, -apple-system, sans-serif",
      gfont: 'Montserrat:wght@600;700;800&family=Inter:wght@400;500;600;700'
    },
    minimal: {
      label: 'Minimalista (Poppins + DM Sans)',
      serif: "'Poppins', system-ui, sans-serif",
      sans: "'DM Sans', system-ui, -apple-system, sans-serif",
      gfont: 'Poppins:wght@600;700;800&family=DM+Sans:wght@400;500;600;700'
    },
    warm: {
      label: 'Cálida (Lora + Work Sans)',
      serif: "'Lora', Georgia, serif",
      sans: "'Work Sans', system-ui, -apple-system, sans-serif",
      gfont: 'Lora:ital,wght@0,600;0,700;1,600&family=Work+Sans:wght@400;500;600;700'
    },
    editorial: {
      label: 'Lujo Editorial (Cormorant + Plus Jakarta)',
      serif: "'Cormorant Garamond', Georgia, serif",
      sans: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
      gfont: 'Cormorant+Garamond:ital,wght@0,600;0,700;1,600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800'
    },
    luxury: {
      label: 'Alta Gama (Cinzel + Manrope)',
      serif: "'Cinzel', Georgia, serif",
      sans: "'Manrope', system-ui, -apple-system, sans-serif",
      gfont: 'Cinzel:wght@600;700&family=Manrope:wght@400;500;600;700;800'
    },
    tech: {
      label: 'Studio Tech (Space Grotesk + Inter)',
      serif: "'Space Grotesk', system-ui, sans-serif",
      sans: "'Inter', system-ui, -apple-system, sans-serif",
      gfont: 'Space+Grotesk:wght@600;700&family=Inter:wght@400;500;600;700'
    }
  };

  function ensureGoogleFontLoaded(gfont) {
    if (!gfont || typeof document === 'undefined') return;
    const href = `https://fonts.googleapis.com/css2?${gfont}&display=swap`;
    let link = document.getElementById('karenDynamicFontLink');
    if (!link) {
      link = document.createElement('link');
      link.id = 'karenDynamicFontLink';
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    if (link.href !== href) link.href = href;
  }

  function applyFontPreset(presetId, { persistLocal = false } = {}) {
    const key = FONT_PRESETS[presetId] ? presetId : 'classic';
    const p = FONT_PRESETS[key];
    ensureGoogleFontLoaded(p.gfont);
    document.documentElement.style.setProperty('--font-serif', p.serif);
    document.documentElement.style.setProperty('--font-sans', p.sans);
    document.documentElement.style.fontFamily = p.sans;
    if (document.body) document.body.style.fontFamily = p.sans;
    if (persistLocal) {
      try { localStorage.setItem(FONT_STORAGE_KEY, key); } catch {}
    }
    return key;
  }

  async function syncThemeFromServer() {
    try {
      const cached = localStorage.getItem(FONT_STORAGE_KEY);
      if (cached) applyFontPreset(cached);
    } catch {}
    try {
      const res = await fetch('/api/agency/theme', { cache: 'no-store' }).then(r => r.json());
      if (res?.success && res.fontPreset) {
        applyFontPreset(res.fontPreset, { persistLocal: true });
        return res.fontPreset;
      }
    } catch {}
    return null;
  }

  window.KarenTheme = Object.freeze({
    presets: FONT_PRESETS,
    applyFontPreset,
    syncThemeFromServer
  });

  // ── Persistent Global Ambient YouTube Player ───────────────────────────────
  function readMusicState() {
    try {
      return JSON.parse(localStorage.getItem(MUSIC_STORAGE_KEY) || 'null') || {};
    } catch {
      return {};
    }
  }

  function writeMusicState(patch) {
    try {
      const prev = readMusicState();
      localStorage.setItem(MUSIC_STORAGE_KEY, JSON.stringify({ ...prev, ...patch, savedAt: Date.now() }));
    } catch {}
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${String(rem).padStart(2, '0')}`;
  }

  function ensurePlayerDom() {
    let playerEl = document.getElementById('ambientPlayer');
    if (!playerEl) {
      playerEl = document.createElement('div');
      playerEl.id = 'ambientPlayer';
      playerEl.className = 'ambient-player hidden';
      playerEl.setAttribute('role', 'region');
      playerEl.setAttribute('aria-label', 'Música ambiental del portal');
      playerEl.innerHTML = `
        <button type="button" id="ambientToggleBtn" class="ambient-play-btn" aria-label="Reproducir o pausar música">▶</button>
        <div class="ambient-meta">
          <div style="display:flex; align-items:center; gap:6px;">
            <span class="eq-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
            <strong id="ambientTitle" class="ambient-title">Ambient Studio</strong>
            <span id="ambientTime" class="ambient-time">0:00</span>
          </div>
        </div>
        <input type="range" id="ambientVol" class="ambient-vol" min="5" max="100" value="40" aria-label="Volumen música" />
        <button type="button" id="ambientCollapseBtn" class="ambient-collapse-btn" title="Minimizar / expandir reproductor" aria-label="Minimizar reproductor">−</button>
      `;
      document.body.appendChild(playerEl);
    } else if (!playerEl.querySelector('#ambientCollapseBtn')) {
      const colBtn = document.createElement('button');
      colBtn.type = 'button';
      colBtn.id = 'ambientCollapseBtn';
      colBtn.className = 'ambient-collapse-btn';
      colBtn.title = 'Minimizar / expandir reproductor';
      colBtn.textContent = '−';
      playerEl.appendChild(colBtn);
    }

    let host = document.getElementById('ytHiddenHost');
    if (!host) {
      host = document.createElement('div');
      host.id = 'ytHiddenHost';
      host.setAttribute('aria-hidden', 'true');
      host.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;bottom:0;left:0;overflow:hidden;';
      document.body.appendChild(host);
    }
    return playerEl;
  }

  let ytPlayer = null;
  let musicCfg = null;
  let isMusicPlaying = false;
  let hasUnmuted = false;
  let saveTimer = null;

  function syncPlayerUI(playing, currentTime = null) {
    const playerEl = document.getElementById('ambientPlayer');
    const toggleBtn = document.getElementById('ambientToggleBtn');
    const timeEl = document.getElementById('ambientTime');
    if (toggleBtn) toggleBtn.textContent = playing ? '❚❚' : '▶';
    if (playerEl) playerEl.classList.toggle('playing', Boolean(playing));
    if (timeEl && currentTime !== null && Number.isFinite(currentTime)) {
      timeEl.textContent = fmtTime(currentTime);
    }
  }

  function snapshotPlaybackState() {
    if (!musicCfg?.videoId) return;
    let cur = readMusicState().currentTime || 0;
    try {
      if (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
        const t = ytPlayer.getCurrentTime();
        if (Number.isFinite(t) && t >= 0) cur = t;
      }
    } catch {}
    const volEl = document.getElementById('ambientVol');
    writeMusicState({
      videoId: musicCfg.videoId,
      currentTime: cur,
      isPlaying: isMusicPlaying,
      volume: Number(volEl?.value || musicCfg.volume || 40)
    });
    if (isMusicPlaying) syncPlayerUI(true, cur);
  }

  async function initAmbientMusic() {
    const playerEl = ensurePlayerDom();
    const volEl = document.getElementById('ambientVol');
    const toggleBtn = document.getElementById('ambientToggleBtn');
    const collapseBtn = document.getElementById('ambientCollapseBtn');
    const titleEl = document.getElementById('ambientTitle');

    try {
      const res = await fetch('/api/agency/music', { cache: 'no-store' }).then(r => r.json());
      if (!res?.success || !res.music?.enabled || !res.music?.videoId) return;
      musicCfg = res.music;
    } catch {
      return;
    }

    const saved = readMusicState();
    const sameTrack = saved.videoId === musicCfg.videoId;
    const savedVol = sameTrack && Number.isFinite(Number(saved.volume)) ? Number(saved.volume) : (Number(musicCfg.volume) || 40);
    let resumeSec = sameTrack && Number.isFinite(Number(saved.currentTime)) ? Number(saved.currentTime) : 0;
    if (sameTrack && saved.isPlaying && saved.savedAt) {
      const delta = (Date.now() - Number(saved.savedAt)) / 1000;
      if (delta > 0 && delta < 12) resumeSec += delta;
    }
    const wantPlay = sameTrack ? saved.isPlaying !== false : true;
    const startSectionSelector = document.body?.dataset?.musicStartSection || '';
    const startSectionEl = startSectionSelector ? document.querySelector(startSectionSelector) : null;
    const deferUntilSection = Boolean(startSectionEl);
    let sectionTriggered = !deferUntilSection;
    let userToggledMusic = false;
    let gestureUnlockBound = false;

    if (titleEl) titleEl.textContent = musicCfg.title || 'Lounge Studio';
    if (volEl) volEl.value = savedVol;
    const isSmallScreen = typeof window !== 'undefined' && window.innerWidth <= 768;
    const startMinimized = saved.minimized !== undefined ? Boolean(saved.minimized) : isSmallScreen;
    if (startMinimized) {
      playerEl.classList.add('is-minimized');
      if (collapseBtn) collapseBtn.textContent = '♫';
    }
    syncPlayerUI(false, resumeSec);
    playerEl.classList.remove('hidden');

    if (collapseBtn) {
      collapseBtn.onclick = (e) => {
        e.stopPropagation();
        const nextMin = !playerEl.classList.contains('is-minimized');
        playerEl.classList.toggle('is-minimized', nextMin);
        collapseBtn.textContent = nextMin ? '♫' : '−';
        writeMusicState({ minimized: nextMin });
      };
    }

    const unlockOnGesture = () => {
      if (!sectionTriggered) return;
      if (!ytPlayer || typeof ytPlayer.unMute !== 'function') return;
      if (!wantPlay && !isMusicPlaying) return;
      if (hasUnmuted) return;
      hasUnmuted = true;
      try {
        ytPlayer.unMute();
        ytPlayer.setVolume(Number(volEl?.value || savedVol));
        ytPlayer.playVideo();
        isMusicPlaying = true;
        syncPlayerUI(true, ytPlayer.getCurrentTime?.() || resumeSec);
        snapshotPlaybackState();
      } catch {}
    };

    const bindGestureUnlock = () => {
      if (gestureUnlockBound) return;
      gestureUnlockBound = true;
      ['click', 'touchstart', 'keydown', 'pointerdown'].forEach(evt => {
        window.addEventListener(evt, unlockOnGesture, { once: true, passive: true });
      });
    };

    if (!deferUntilSection) {
      bindGestureUnlock();
    }

    const startAmbientPlayback = () => {
      if (!ytPlayer || typeof ytPlayer.playVideo !== 'function') return;
      if ((userToggledMusic && !isMusicPlaying) || isMusicPlaying) return;
      try {
        ytPlayer.unMute();
        ytPlayer.setVolume(Number(volEl?.value || savedVol));
        ytPlayer.playVideo();
        setTimeout(() => {
          try {
            const st = ytPlayer.getPlayerState?.();
            if (st === 1) {
              hasUnmuted = true;
              isMusicPlaying = true;
              syncPlayerUI(true, ytPlayer.getCurrentTime?.() || resumeSec);
            } else {
              ytPlayer.mute();
              ytPlayer.playVideo();
              isMusicPlaying = true;
              syncPlayerUI(true, resumeSec);
              bindGestureUnlock();
            }
          } catch {}
        }, 450);
      } catch {
        try {
          ytPlayer.mute();
          ytPlayer.playVideo();
          isMusicPlaying = true;
          syncPlayerUI(true, resumeSec);
          bindGestureUnlock();
        } catch {}
      }
    };

    const triggerSectionMusic = () => {
      if (sectionTriggered) return;
      sectionTriggered = true;
      if (wantPlay && !userToggledMusic) {
        startAmbientPlayback();
      }
    };

    if (deferUntilSection) {
      const rect = startSectionEl.getBoundingClientRect();
      if (rect.top <= window.innerHeight) {
        sectionTriggered = true;
      } else if ('IntersectionObserver' in window) {
        const musicObserver = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting || entry.boundingClientRect.top <= window.innerHeight) {
              musicObserver.disconnect();
              triggerSectionMusic();
              break;
            }
          }
        }, { threshold: 0.05 });
        musicObserver.observe(startSectionEl);
      } else {
        sectionTriggered = true;
      }
    }

    if (toggleBtn) {
      toggleBtn.onclick = (e) => {
        e.stopPropagation();
        userToggledMusic = true;
        sectionTriggered = true;
        if (!ytPlayer || typeof ytPlayer.playVideo !== 'function') return;
        if (isMusicPlaying) {
          ytPlayer.pauseVideo();
          isMusicPlaying = false;
          syncPlayerUI(false, ytPlayer.getCurrentTime?.() || resumeSec);
          snapshotPlaybackState();
        } else {
          hasUnmuted = true;
          ytPlayer.unMute();
          ytPlayer.setVolume(Number(volEl?.value || savedVol));
          ytPlayer.playVideo();
          isMusicPlaying = true;
          syncPlayerUI(true, ytPlayer.getCurrentTime?.() || resumeSec);
          snapshotPlaybackState();
        }
      };
    }

    if (volEl) {
      volEl.oninput = (e) => {
        const v = Number(e.target.value) || 40;
        if (ytPlayer && typeof ytPlayer.setVolume === 'function') {
          ytPlayer.unMute();
          ytPlayer.setVolume(v);
        }
        writeMusicState({ volume: v });
      };
    }

    const mountYt = () => {
      const host = document.getElementById('ytHiddenHost');
      if (!host || !window.YT || !window.YT.Player) return;
      host.innerHTML = '';
      const node = document.createElement('div');
      node.id = 'ytAudioNode';
      host.appendChild(node);

      ytPlayer = new window.YT.Player('ytAudioNode', {
        height: '113',
        width: '200',
        videoId: musicCfg.videoId,
        playerVars: {
          autoplay: wantPlay && sectionTriggered ? 1 : 0,
          mute: 1,
          playsinline: 1,
          loop: 1,
          playlist: musicCfg.videoId,
          controls: 0,
          start: Math.floor(resumeSec)
        },
        events: {
          onReady: (ev) => {
            if (resumeSec > 1 && typeof ev.target.seekTo === 'function') {
              try { ev.target.seekTo(resumeSec, true); } catch {}
            }
            ev.target.setVolume(savedVol);
            if (wantPlay && sectionTriggered && !userToggledMusic) {
              startAmbientPlayback();
            } else if (!isMusicPlaying) {
              syncPlayerUI(false, resumeSec);
            }
          },
          onStateChange: (ev) => {
            if (window.YT?.PlayerState) {
              if (ev.data === window.YT.PlayerState.PLAYING) {
                isMusicPlaying = true;
                syncPlayerUI(true, ytPlayer.getCurrentTime?.() || null);
              } else if (ev.data === window.YT.PlayerState.PAUSED) {
                isMusicPlaying = false;
                syncPlayerUI(false, ytPlayer.getCurrentTime?.() || null);
                snapshotPlaybackState();
              } else if (ev.data === window.YT.PlayerState.ENDED) {
                try {
                  ev.target.seekTo(0, true);
                  ev.target.playVideo();
                } catch {}
              }
            }
          }
        }
      });
    };

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') { try { prevReady(); } catch {} }
      mountYt();
    };

    if (window.YT && window.YT.Player) {
      mountYt();
    } else if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    }

    if (saveTimer) clearInterval(saveTimer);
    saveTimer = setInterval(() => {
      if (isMusicPlaying) snapshotPlaybackState();
    }, 1000);

    window.addEventListener('pagehide', snapshotPlaybackState);
    window.addEventListener('beforeunload', snapshotPlaybackState);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') snapshotPlaybackState();
    });
  }

  window.KarenMusicPlayer = Object.freeze({
    init: initAmbientMusic,
    snapshot: snapshotPlaybackState
  });

  // ── Accessible Swipe-to-Close Mobile Navigation Drawer ─────────────────────
  function bindDrawer(drawerId, openBtnId, closeBtnId) {
    const drawer = typeof drawerId === 'string' ? document.getElementById(drawerId) : drawerId;
    const openBtn = typeof openBtnId === 'string' ? document.getElementById(openBtnId) : openBtnId;
    const closeBtn = typeof closeBtnId === 'string' ? document.getElementById(closeBtnId) : closeBtnId;
    if (!drawer || !openBtn) return null;

    const scroller = drawer.querySelector('.ks-drawer-scroller');
    const sheet = drawer.querySelector('.ks-drawer-sheet');
    if (!scroller || !sheet) return null;

    let isClosing = false;
    const supportsScrollInitial = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('scroll-initial-target', 'nearest');
    const supportsScrollTimeline = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('animation-timeline: scroll()');

    if (!supportsScrollTimeline) {
      scroller.addEventListener('scroll', () => {
        const w = Math.max(1, sheet.offsetWidth);
        const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / w));
        drawer.style.setProperty('--drawer-backdrop', String(ratio));
      }, { passive: true });
    }

    async function openDrawer() {
      if (drawer.open) return;
      isClosing = false;
      drawer.showModal();
      if (!supportsScrollInitial) {
        scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }
      if (!supportsScrollTimeline) {
        drawer.style.setProperty('--drawer-backdrop', '1');
      }
      scroller.scrollTo({ left: 0, behavior: 'auto' });
    }

    function closeDrawer() {
      if (!drawer.open || isClosing) return;
      isClosing = true;
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' });
      // Safety fallback if scroll snap event doesn't trigger intersection immediately
      setTimeout(() => {
        if (drawer.open && scroller.scrollLeft >= sheet.offsetWidth * 0.85) {
          drawer.close();
          openBtn.setAttribute('aria-expanded', 'false');
          isClosing = false;
        }
      }, 380);
    }

    const visibleThreshold = 1 / Math.max(320, window.innerWidth);
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry || !drawer.open) return;
        if (entry.intersectionRatio < visibleThreshold) {
          drawer.close();
          openBtn.setAttribute('aria-expanded', 'false');
          isClosing = false;
        } else if (entry.intersectionRatio >= 0.99) {
          openBtn.setAttribute('aria-expanded', 'true');
          isClosing = false;
        }
      },
      { root: drawer, threshold: [visibleThreshold, 1] }
    );
    observer.observe(sheet);

    openBtn.addEventListener('click', openDrawer);
    if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
    drawer.addEventListener('click', (e) => {
      if (!sheet.contains(e.target)) closeDrawer();
    });
    drawer.addEventListener('cancel', (e) => {
      if (e.cancelable) {
        e.preventDefault();
        closeDrawer();
      }
    });
    drawer.addEventListener('click', (e) => {
      const link = e.target?.closest?.('a[href^="#"], [data-drawer-close]');
      if (link) closeDrawer();
    });

    return { open: openDrawer, close: closeDrawer };
  }

  window.KarenDrawer = Object.freeze({ bind: bindDrawer });

  // ── Auto-hide Compact Topbar on Mobile Scroll Down ─────────────────────────
  function initAutoHideTopbar() {
    const bar = document.querySelector('.topbar[data-autohide="true"]');
    if (!bar) return;
    let lastY = window.scrollY;
    window.addEventListener('scroll', () => {
      if (window.innerWidth > 960) {
        bar.classList.remove('is-hidden');
        return;
      }
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const y = Math.max(0, Math.min(window.scrollY, maxScroll));
      if (y === lastY) return;
      const hide = y > lastY && y > bar.offsetHeight + 12;
      bar.classList.toggle('is-hidden', hide);
      lastY = y;
    }, { passive: true });
  }

  // ── Tactile Button Ripple & Pointer Micro-Interactions ─────────────────────
  function bindInteractiveButtonEffects() {
    document.addEventListener('pointerdown', (e) => {
      const btn = e.target?.closest?.('.btn, .up-choice-btn');
      if (!btn || btn.disabled) return;
      const rect = btn.getBoundingClientRect();
      btn.style.setProperty('--rx', `${e.clientX - rect.left}px`);
      btn.style.setProperty('--ry', `${e.clientY - rect.top}px`);
      btn.classList.remove('is-rippling');
      void btn.offsetWidth;
      btn.classList.add('is-rippling');
      setTimeout(() => btn.classList.remove('is-rippling'), 550);
    }, { passive: true });
  }

  const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v|avi|mkv)(\?.*)?$/i;
  const GPHOTOS_VIDEO_RE = /^https:\/\/lh[3-6]\.googleusercontent\.com\/pw\/[^=]+=dv$/i;

  window.karenIsVideoUrl = function (url) {
    const s = String(url || '').trim();
    // Google Fotos: "=dv" es el video original de un álbum compartido
    return Boolean(s && (VIDEO_EXT_RE.test(s) || s.includes('/video/upload/') || GPHOTOS_VIDEO_RE.test(s)));
  };

  window.karenResolveMediaUrl = function (url) {
    let s = String(url || '').trim();
    if (!s || /^data:/i.test(s) || /^blob:/i.test(s)) return s;
    const driveFile = s.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i) || s.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]+)/i);
    if (driveFile) return `https://lh3.googleusercontent.com/d/${driveFile[1]}=w1200`;
    if (/^http:\/\/res\.cloudinary\.com\//i.test(s)) s = s.replace(/^http:/i, 'https:');
    const isProtectedLocal = /^\/(media\/profiles|media\/uploads|agency-uploads)\//i.test(s);
    const isAnyLocalMedia = isProtectedLocal || /^\/media\//i.test(s);
    if (!isAnyLocalMedia) return s;
    try {
      const host = String(window.location?.hostname || '');
      const onLocal = /^(localhost|127\.0\.0\.1)$/i.test(host);
      // En la nube el archivo no está y el puente (http) no se puede pedir desde https: se usa la copia liviana
      // que cada PC sube a Cloudinary (cloud-media-mirror.mjs → mediaMirror)
      if (/\.vercel\.app$/i.test(host)) return `/api/agency/media-mirror?p=${encodeURIComponent(s.split('#')[0].split('?')[0])}`;
      if (!onLocal) {
        const rawBridge = (typeof window.karenGetBridgeUrl === 'function' ? window.karenGetBridgeUrl() : '')
          || localStorage.getItem('karen_bridge_url')
          || '';
        const bridgeBase = String(rawBridge || '').trim().replace(/\/+$/, '');
        if (bridgeBase) s = `${bridgeBase}${s}`;
      }
      if (isProtectedLocal && !/[?&]token=/.test(s)) {
        const token = localStorage.getItem('karen_admin_bridge_token')
          || localStorage.getItem('karen_admin_token')
          || localStorage.getItem('karen_client_token')
          || new URLSearchParams(window.location?.search || '').get('token')
          || '';
        if (token) {
          const hashIdx = s.indexOf('#');
          const basePart = hashIdx >= 0 ? s.slice(0, hashIdx) : s;
          const hashPart = hashIdx >= 0 ? s.slice(hashIdx) : '';
          const sep = basePart.includes('?') ? '&' : '?';
          s = `${basePart}${sep}token=${encodeURIComponent(token)}${hashPart}`;
        }
      }
    } catch {}
    return s;
  };

  // Cloudinary dejó de entregar los archivos (401 «ACL deny»): cuando una foto o un video de Cloudinary no carga,
  // se pide la copia que tiene la PC (puente /agency-cloud-copy; si es la miniatura de un video, saca un cuadro).
  // En la nube (*.vercel.app) no hay puente alcanzable por https: ahí no se toca nada.
  window.karenCloudCopyUrl = function (url) {
    const s = String(url || '').trim();
    if (!/^https:\/\/res\.cloudinary\.com\//i.test(s)) return '';
    try {
      const host = String(window.location?.hostname || '');
      if (/\.vercel\.app$/i.test(host)) return '';
      const onLocal = /^(localhost|127\.0\.0\.1)$/i.test(host);
      let base = '';
      if (!onLocal) {
        const rawBridge = (typeof window.karenGetBridgeUrl === 'function' ? window.karenGetBridgeUrl() : '') || localStorage.getItem('karen_bridge_url') || '';
        base = String(rawBridge || '').trim().replace(/\/+$/, '');
        if (!base) return '';
      }
      const token = localStorage.getItem('karen_admin_bridge_token') || localStorage.getItem('karen_admin_token')
        || localStorage.getItem('karen_client_token') || new URLSearchParams(window.location?.search || '').get('token') || '';
      if (!token) return '';
      return `${base}/agency-cloud-copy?u=${encodeURIComponent(s.split('#')[0])}&token=${encodeURIComponent(token)}`;
    } catch { return ''; }
  };
  // Respaldo en Google Drive de cada material y post (lo suben las PCs): miniatura para cuando ni Cloudinary ni la PC
  // tienen el archivo, y link para abrirlo en Google Drive. La ruta vive en la nube (también desde el panel local).
  const KS_DRIVE_MEDIA_ORIGIN = 'https://autredes.vercel.app';
  const driveMediaBase = () => (/\.vercel\.app$/i.test(String(window.location?.hostname || '')) ? '' : KS_DRIVE_MEDIA_ORIGIN);
  const isBackedUpRef = (s) => /^https:\/\/res\.cloudinary\.com\//i.test(s) || /\/api\/agency\/media-mirror\?/.test(s)
    || /^(https?:\/\/[^/]+)?\/(agency-uploads|media)\//i.test(s);
  window.karenDriveThumbUrl = function (url, size = 480) {
    const s = String(url || '').trim().split('#')[0];
    if (!s || !isBackedUpRef(s)) return '';
    return `${driveMediaBase()}/api/agency/media-drive?u=${encodeURIComponent(s)}&s=${Number(size) || 480}`;
  };
  window.karenDriveViewUrl = function (url, fileId = '') {
    if (fileId) return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`;
    const s = String(url || '').trim().split('#')[0];
    if (!s || !isBackedUpRef(s)) return s;
    return `${driveMediaBase()}/api/agency/media-drive?v=view&u=${encodeURIComponent(s)}`;
  };
  if (!window.__karenCloudCopyWatch) {
    window.__karenCloudCopyWatch = true;
    window.addEventListener('error', (ev) => {
      const el = ev.target;
      if (!el || !/^(IMG|VIDEO|SOURCE)$/.test(el.tagName || '') || el.dataset?.ksDriveThumb) return;
      const src = String(el.currentSrc || el.getAttribute('src') || '');
      const orig = el.dataset?.ksOrigSrc || src;
      const hash = src.includes('#') ? src.slice(src.indexOf('#')) : '';
      // 1º la copia que tiene la PC (panel local); 2º la miniatura del respaldo en Google Drive. Una vez cada una:
      // si tampoco está, el onerror propio de la pantalla sigue con sus respaldos.
      const copy = el.dataset?.ksCloudCopy ? '' : window.karenCloudCopyUrl(src);
      if (copy) {
        el.dataset.ksCloudCopy = '1';
        el.dataset.ksOrigSrc = orig;
        ev.stopPropagation();
        if (el.tagName === 'SOURCE') { el.setAttribute('src', copy + hash); el.parentElement?.load?.(); }
        else el.setAttribute('src', copy + hash);
        return;
      }
      const thumb = window.karenDriveThumbUrl(orig);
      if (!thumb) return;
      el.dataset.ksDriveThumb = '1';
      ev.stopPropagation();
      // Un video sin archivo muestra al menos su cuadro como portada
      if (el.tagName === 'IMG') el.setAttribute('src', thumb);
      else (el.tagName === 'SOURCE' ? el.parentElement : el)?.setAttribute?.('poster', thumb);
    }, true);
  }

  window.karenLightThumbUrl = function (url, isVideo = false) {
    const s = String(url || '').trim();
    if (!s || /^data:/i.test(s) || /^blob:/i.test(s)) return s;
    // Cloudinary: miniatura ultra-liviana (AVIF/WebP automático, máx 360px, compresión eco tipo Squoosh)
    if (s.includes('res.cloudinary.com')) {
      if (isVideo && s.includes('/video/upload/')) {
        if (/\/video\/upload\/so_auto,f_jpg,w_480,q_75\//i.test(s)) {
          return s.replace('/video/upload/so_auto,f_jpg,w_480,q_75/', '/video/upload/so_auto,f_jpg,w_360,q_50/');
        }
        if (/\/video\/upload\/[^/]*(w_\d+|q_auto|so_)/i.test(s)) return s;
        return s
          .replace('/video/upload/', '/video/upload/so_auto,f_jpg,w_360,q_50/')
          .replace(/\.(mp4|mov|webm|m4v|avi|mkv)(\?.*)?$/i, '.jpg$2');
      }
      if (!isVideo && s.includes('/image/upload/')) {
        if (/\/image\/upload\/[^/]*(c_limit,w_360|w_360,)/i.test(s)) return s;
        return s.replace('/image/upload/', '/image/upload/c_limit,w_360,h_360,q_auto:eco,f_auto/');
      }
      return s;
    }
    // Google Photos / Google Drive (lh*.googleusercontent.com): miniatura de 360px en lugar de =w1200 u original
    if (/^https:\/\/lh[3-6]\.googleusercontent\.com\//i.test(s) && !s.includes('?')) {
      if (/=dv$/i.test(s)) return s.replace(/=dv$/i, '=w360');
      if (/=(s|w|h)\d+[^/]*$/i.test(s) || /=d$/i.test(s)) {
        return s.replace(/=[^=/]+$/i, '=w360');
      }
      if (!/=[^/]+$/.test(s)) return `${s}=w360`;
      return s;
    }
    // Unsplash: versión liviana en WebP
    if (/^https:\/\/images\.unsplash\.com\//i.test(s)) {
      try {
        const u = new URL(s);
        u.searchParams.set('w', '360');
        u.searchParams.set('q', '45');
        u.searchParams.set('fm', 'webp');
        u.searchParams.set('auto', 'format');
        u.searchParams.set('fit', 'crop');
        return u.toString();
      } catch {}
    }
    return s;
  };

  window.karenVideoThumbUrl = function (url, explicitThumb = '') {
    const exp = window.karenResolveMediaUrl(explicitThumb);
    if (exp && !VIDEO_EXT_RE.test(exp) && !GPHOTOS_VIDEO_RE.test(exp)) return window.karenLightThumbUrl(exp, false);
    const s = window.karenResolveMediaUrl(url);
    if (GPHOTOS_VIDEO_RE.test(s)) return s.replace(/=dv$/i, '=w360');
    if (!s || !s.includes('res.cloudinary.com') || !s.includes('/video/upload/')) return '';
    return s
      .replace('/video/upload/', '/video/upload/so_auto,f_jpg,w_360,q_50/')
      .replace(/\.(mp4|mov|webm|m4v|avi|mkv)(\?.*)?$/i, '.jpg$2');
  };

  window.karenShowVideoPlaceholder = function (el, icon = '🎬', label = 'Reel') {
    if (!el || !el.parentNode) return;
    const box = document.createElement('div');
    if (el.className) box.className = el.className;
    const style = el.getAttribute('style') || '';
    box.setAttribute('style', `${style}; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; background:linear-gradient(135deg,var(--ks-card),var(--ks-raised)); color:var(--ks-text-soft); font-size:11.5px; font-weight:600; text-align:center;`);
    box.innerHTML = `<span style="font-size:18px; line-height:1;">${icon}</span>${label ? `<span style="font-size:10px; opacity:.8;">${label}</span>` : ''}`;
    el.replaceWith(box);
  };

  window.karenHandleBrokenVideoThumb = function (imgEl, videoUrl = '', label = 'Reel') {
    if (!imgEl || !imgEl.parentNode) return;
    const vUrl = window.karenResolveMediaUrl(videoUrl);
    if (vUrl && !imgEl.dataset.triedVideoFallback) {
      const vid = document.createElement('video');
      if (imgEl.className) vid.className = imgEl.className;
      const style = imgEl.getAttribute('style') || 'width:100%; height:100%; object-fit:cover; display:block;';
      vid.setAttribute('style', `${style}; background:var(--ks-navy);`);
      vid.preload = 'metadata';
      vid.muted = true;
      vid.playsInline = true;
      vid.src = vUrl.includes('#') ? vUrl : `${vUrl}#t=0.5`;
      vid.onerror = () => window.karenShowVideoPlaceholder(vid, '🎬', label);
      imgEl.replaceWith(vid);
      return;
    }
    window.karenShowVideoPlaceholder(imgEl, '🎬', label);
  };

  window.karenPostMediaHtml = function (postOrUrl, opts = {}) {
    const isObj = postOrUrl && typeof postOrUrl === 'object';
    const rawMediaUrl = isObj
      ? String(postOrUrl.mediaUrl || (Array.isArray(postOrUrl.mediaUrls) ? postOrUrl.mediaUrls[0] : '') || postOrUrl.url || '').trim()
      : String(postOrUrl || '').trim();
    const rawExplicitThumb = isObj ? String(postOrUrl.thumbnailUrl || opts.thumbnailUrl || '').trim() : String(opts.thumbnailUrl || '').trim();
    const mediaUrl = window.karenResolveMediaUrl(rawMediaUrl);
    const explicitThumb = window.karenResolveMediaUrl(rawExplicitThumb);
    const isStory = isObj && String(postOrUrl.type || '').toLowerCase() === 'story';
    const videoLabel = opts.videoLabel || (isStory ? 'Historia' : 'Reel');
    const isVideo = Boolean(opts.isVideo) || (isObj && (postOrUrl.type === 'reel' || postOrUrl.type === 'video')) || window.karenIsVideoUrl(rawMediaUrl);
    const style = opts.style || 'width:100%; height:100%; object-fit:cover; display:block;';
    const cls = opts.className || '';
    const alt = String(opts.alt || (isObj ? postOrUrl.title : '') || '').replace(/"/g, '&quot;');
    const escAttr = (v) => String(v || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;');

    const loadMode = opts.eager ? 'eager' : 'lazy';
    const prioAttr = opts.eager ? '' : ' fetchpriority="low"';
    if (isVideo) {
      const thumb = window.karenVideoThumbUrl(mediaUrl, explicitThumb);
      if (thumb) {
        return `<img src="${escAttr(thumb)}" alt="${alt}" loading="${loadMode}" decoding="async"${prioAttr} referrerpolicy="no-referrer" class="${escAttr(cls)}" style="${escAttr(style)}" onerror="window.karenHandleBrokenVideoThumb(this, '${escAttr(mediaUrl)}', '${escAttr(videoLabel)}')" />`;
      }
      if (mediaUrl) {
        const srcWithT = mediaUrl.includes('#') ? mediaUrl : `${mediaUrl}#t=0.5`;
        return `<video src="${escAttr(srcWithT)}" preload="none" muted playsinline class="${escAttr(cls)}" style="${escAttr(style)}; background:var(--ks-navy);" onerror="window.karenShowVideoPlaceholder(this, '🎬', '${escAttr(videoLabel)}')"></video>`;
      }
      return `<div class="${escAttr(cls)}" style="${escAttr(style)}; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; background:linear-gradient(135deg,var(--ks-card),var(--ks-raised)); color:var(--ks-text-soft); font-size:11.5px; font-weight:600;"><span style="font-size:18px; line-height:1;">🎬</span><span style="font-size:10px; opacity:.8;">${escAttr(videoLabel)}</span></div>`;
    }

    if (mediaUrl) {
      const lightUrl = window.karenLightThumbUrl ? window.karenLightThumbUrl(explicitThumb || mediaUrl, false) : (explicitThumb || mediaUrl);
      const fallbackUrl = (lightUrl && lightUrl !== mediaUrl) ? mediaUrl : '';
      const errHandler = fallbackUrl
        ? `if(!this.dataset.ksOrigFb){this.dataset.ksOrigFb='1';this.src='${escAttr(fallbackUrl)}';}else{window.karenShowVideoPlaceholder&&window.karenShowVideoPlaceholder(this,'🖼️','Imagen no disponible');}`
        : `window.karenShowVideoPlaceholder && window.karenShowVideoPlaceholder(this, '🖼️', 'Imagen no disponible')`;
      return `<img src="${escAttr(lightUrl || mediaUrl)}" alt="${alt}" loading="${loadMode}" decoding="async"${prioAttr} referrerpolicy="no-referrer" class="${escAttr(cls)}" style="${escAttr(style)}" onerror="${errHandler}" />`;
    }
    return `<div class="${escAttr(cls)}" style="${escAttr(style)}; display:flex; align-items:center; justify-content:center; background:var(--ks-card); color:var(--ks-text-dim); font-size:14px;">🖼️</div>`;
  };

  /**
   * Tarjetas con foto/miniatura para el popup "publicaciones del día" del calendario.
   * opts.onClick(post) debe devolver el código JS del onclick (string).
   * opts.statusClass(post) devuelve la clase del badge de estado.
   */
  window.karenCalendarDayCardsHtml = function (posts, opts = {}) {
    const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const list = Array.isArray(posts) ? posts : [];
    if (!list.length) return '<div style="font-size:12.5px; color:var(--text-muted); padding:8px 0;">Sin publicaciones en este día.</div>';
    return list.map(p => {
      const isPub = p.status === 'published';
      const dtRaw = p.scheduledAt || p.publishedAt || '';
      const timeLbl = dtRaw ? new Date(dtRaw).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : 'Sin hora';
      const statusTxt = isPub ? 'Publicada' : (p.status === 'scheduled' ? 'Programada' : 'Pendiente');
      const firstUrl = p.mediaUrl || (Array.isArray(p.mediaUrls) ? p.mediaUrls[0] : '') || '';
      const isVideo = p.type === 'reel' || p.type === 'video' || window.karenIsVideoUrl(firstUrl);
      const slides = Array.isArray(p.mediaUrls) ? p.mediaUrls.length : 0;
      const media = (firstUrl || p.thumbnailUrl)
        ? window.karenPostMediaHtml(firstUrl ? p : { ...p, mediaUrl: p.thumbnailUrl }, { isVideo, style: 'width:100%; height:100%; object-fit:cover; display:block;' })
        : `<div style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; background:var(--ks-card); color:var(--ks-text-dim); font-size:22px;">${isVideo ? '🎬' : '🖼️'}</div>`;
      const flag = opts.flag ? opts.flag(p) : '';
      return `
        <div class="cal-day-card" role="button" tabindex="0" onclick="${esc(opts.onClick ? opts.onClick(p) : '')}">
          <div class="cal-day-card-media">
            ${media}
            ${isVideo ? '<span class="cal-day-card-tag">▶ Reel</span>' : (slides > 1 ? `<span class="cal-day-card-tag">⧉ ${slides}</span>` : '')}
          </div>
          <div class="cal-day-card-body">
            <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
              <span class="badge ${esc(opts.statusClass ? opts.statusClass(p) : '')}" style="font-size:9.5px; padding:1px 6px;">${flag}${esc((p.type || 'feed').toUpperCase())}</span>
              <span style="font-size:10.5px; color:var(--text-muted);">🕒 ${esc(timeLbl)} · ${statusTxt}</span>
            </div>
            <strong class="cal-day-card-title">${esc(p.title || p.caption || 'Publicación')}</strong>
          </div>
        </div>`;
    }).join('');
  };

  // ── Google Auth (GSI) & Persistent Cross-Tab Session Sync (TradeShare Architecture) ──
  const SESSION_SYNC_CHANNEL = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('karen_session_sync') : null;
  let gsiScriptPromise = null;
  let cachedGoogleClientId = null;

  async function readJsonResponse(response, label = 'servidor') {
    const text = await response.text();
    let data = null;
    try { data = JSON.parse(text); } catch (_) {
      if (text.trim().startsWith('<')) throw new Error(`${label} devolvió HTML en lugar de JSON (${response.status}).`);
      throw new Error(`Respuesta inválida de ${label} (${response.status}).`);
    }
    return data;
  }

  function loadGsiScript() {
    if (window.google?.accounts?.id) return Promise.resolve(true);
    if (gsiScriptPromise) return gsiScriptPromise;
    gsiScriptPromise = new Promise((resolve) => {
      const existing = document.querySelector('script[src*="accounts.google.com/gsi/client"]');
      if (existing) {
        // La etiqueta de la página carga en paralelo (async): se espera a que termine, con margen
        // para celulares con señal lenta.
        existing.addEventListener('load', () => resolve(Boolean(window.google?.accounts?.id)));
        existing.addEventListener('error', () => resolve(false));
        setTimeout(() => resolve(Boolean(window.google?.accounts?.id)), 12000);
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = () => resolve(Boolean(window.google?.accounts?.id));
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
    return gsiScriptPromise;
  }

  let lastGoogleConfigError = '';

  async function fetchGoogleClientId() {
    if (cachedGoogleClientId) return cachedGoogleClientId;
    lastGoogleConfigError = '';
    try {
      const resp = await fetch('/api/agency/auth/google-config', { cache: 'no-store' });
      const res = await readJsonResponse(resp, 'la configuración de Google');
      if (res?.clientId) {
        cachedGoogleClientId = res.clientId;
        return cachedGoogleClientId;
      }
      if (res?.error) lastGoogleConfigError = res.error;
    } catch (err) {
      lastGoogleConfigError = err?.message || '';
    }
    return '';
  }

  function broadcastSessionEvent(type, payload = {}) {
    try {
      SESSION_SYNC_CHANNEL?.postMessage({ type, ...payload, ts: Date.now() });
    } catch {}
  }

  function saveAuthSession(mode, token, user = null) {
    try {
      if (mode === 'admin') {
        localStorage.setItem('karen_admin_token', token);
      } else {
        localStorage.setItem('karen_client_token', token);
      }
      localStorage.setItem(`karen_${mode}_session_at`, String(Date.now()));
      if (user) localStorage.setItem(`karen_${mode}_user`, JSON.stringify(user));
      broadcastSessionEvent('session_updated', { mode });
    } catch {}
  }

  function clearAuthSession(mode) {
    try {
      if (mode === 'admin') localStorage.removeItem('karen_admin_token');
      else localStorage.removeItem('karen_client_token');
      localStorage.removeItem(`karen_${mode}_session_at`);
      localStorage.removeItem(`karen_${mode}_user`);
      // Borra los datos guardados para usar sin conexión (sw.js).
      try { navigator.serviceWorker?.controller?.postMessage({ type: 'ks-clear-user-data' }); } catch (_) {}
      broadcastSessionEvent('session_cleared', { mode });
    } catch {}
  }

  async function mountGoogleButton(containerId, { mode = 'client', onSuccess, onError } = {}) {
    const host = typeof containerId === 'string' ? document.getElementById(containerId) : containerId;
    if (!host) return;
    const reportError = (msg) => {
      if (typeof onError === 'function') onError(msg);
    };
    const [loaded, clientId] = await Promise.all([loadGsiScript(), fetchGoogleClientId()]);
    if (!loaded || !window.google?.accounts?.id) {
      host.innerHTML = '';
      reportError('No se pudo cargar Google Identity Services (verificá bloqueadores de rastreo o conexión).');
      return;
    }
    if (!clientId) {
      host.innerHTML = '';
      reportError(lastGoogleConfigError || 'Falta configurar GOOGLE_CLIENT_ID en el servidor.');
      return;
    }
    try {
      window.google.accounts.id.initialize({
        client_id: clientId,
        ux_mode: 'popup',
        use_fedcm_for_prompt: false,
        auto_select: false,
        cancel_on_tap_outside: true,
        error_callback: (err) => {
          const type = err?.type || 'unknown';
          const origin = window.location.origin;
          if (type === 'popup_failed_to_open') {
            reportError('El navegador bloqueó la ventana emergente de Google. Permití popups para este sitio.');
          } else if (type === 'popup_closed') {
            reportError('Se cerró la ventana de Google antes de completar el acceso.');
          } else {
            reportError(`Error de autorización de Google (${type}). Verificá que "${origin}" esté autorizado en Google Cloud Console.`);
          }
        },
        callback: async (response) => {
          const credential = response?.credential;
          if (!credential) {
            reportError('Google no devolvió credenciales válidas.');
            return;
          }
          try {
            const response = await fetch('/api/agency/auth/google', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ credential, mode })
            });
            const res = await readJsonResponse(response, 'el login de Google');
            if (!res?.success || !res.token) {
              throw new Error(res?.error || 'No se pudo iniciar sesión con Google.');
            }
            saveAuthSession(mode, res.token, res.user || null);
            if (typeof onSuccess === 'function') onSuccess(res, credential);
          } catch (err) {
            reportError(err?.message || 'Error iniciando sesión con Google.');
          }
        }
      });
      host.innerHTML = '';
      const width = Math.min(360, Math.max(240, host.offsetWidth || 320));
      window.google.accounts.id.renderButton(host, {
        type: 'standard',
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        text: mode === 'admin' ? 'signin_with' : 'continue_with',
        logo_alignment: 'left',
        width
      });
    } catch (err) {
      reportError(`No se pudo inicializar el botón de Google (${err?.message || 'error'}). Origen actual: ${window.location.origin}`);
    }
  }

  if (SESSION_SYNC_CHANNEL) {
    SESSION_SYNC_CHANNEL.onmessage = (ev) => {
      const msg = ev?.data;
      if (!msg?.type) return;
      window.dispatchEvent(new CustomEvent('karen:session-sync', { detail: msg }));
    };
  }

  window.KarenAuth = Object.freeze({
    mountGoogleButton,
    saveSession: saveAuthSession,
    clearSession: clearAuthSession
  });

  // ── Cajas plegables estilo glass: el encabezado queda visible y al tocarlo se despliega el contenido ──
  // collapse(el, { key, open, scrollSel, scrollMax }) — key = recordar estado en este dispositivo.
  const COLLAPSE_STORE = 'ks_collapse_state_v1';
  const readCollapseState = () => { try { return JSON.parse(localStorage.getItem(COLLAPSE_STORE) || '{}'); } catch { return {}; } };
  const writeCollapseState = (key, open) => {
    if (!key) return;
    const s = readCollapseState();
    s[key] = open ? 1 : 0;
    try { localStorage.setItem(COLLAPSE_STORE, JSON.stringify(s)); } catch {}
  };
  const INTERACTIVE = 'button, a, input, select, textarea, label, summary, [role="button"], [contenteditable]';
  function setCollapseOpen(el, open, persist = true) {
    if (!el || !el.classList.contains('ks-collapse')) return;
    const was = !el.classList.contains('is-collapsed');
    el.classList.toggle('is-collapsed', !open);
    el.querySelector(':scope > .ks-collapse-head')?.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (persist) writeCollapseState(el.dataset.collapseKey, open);
    if (was !== open) el.dispatchEvent(new CustomEvent('ks-collapse-toggle', { detail: { open } }));
  }
  function makeCollapsible(el, opts = {}) {
    if (!el || el.classList.contains('ks-collapse')) return el;
    const head = el.firstElementChild;
    if (!head) return el;
    const body = document.createElement('div');
    body.className = 'ks-collapse-body';
    while (head.nextSibling) body.appendChild(head.nextSibling);
    el.appendChild(body);
    el.classList.add('ks-collapse', 'ks-glass');
    head.classList.add('ks-collapse-head');
    head.setAttribute('role', 'button');
    head.setAttribute('tabindex', '0');
    const chev = document.createElement('span');
    chev.className = 'ks-collapse-chev';
    chev.setAttribute('aria-hidden', 'true');
    chev.textContent = '▾';
    head.appendChild(chev);
    if (opts.key) el.dataset.collapseKey = opts.key;
    if (opts.scrollSel) {
      el.querySelectorAll(opts.scrollSel).forEach(box => {
        box.classList.add('ks-inner-scroll');
        if (opts.scrollMax) box.style.maxHeight = opts.scrollMax;
      });
    }
    const saved = opts.key ? readCollapseState()[opts.key] : undefined;
    setCollapseOpen(el, saved === undefined ? Boolean(opts.open) : saved === 1, false);
    const toggle = () => setCollapseOpen(el, el.classList.contains('is-collapsed'));
    head.addEventListener('click', e => {
      if (e.target !== head && e.target.closest(INTERACTIVE) && e.target.closest(INTERACTIVE) !== head) return;
      toggle();
    });
    head.addEventListener('keydown', e => {
      if (e.target !== head || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      toggle();
    });
    return el;
  }
  // Los accesos directos que saltan a una sección ("data-goto-id", "data-top-go") también la despliegan.
  document.addEventListener('click', e => {
    const jump = e.target.closest?.('[data-goto-id], [data-top-go]');
    if (!jump) return;
    const target = document.getElementById(jump.dataset.gotoId || jump.dataset.topGo);
    if (target) setCollapseOpen(target.closest('.ks-collapse') || target, true);
  }, true);
  window.KarenCollapse = Object.freeze({
    make: makeCollapsible,
    open: (el) => setCollapseOpen(typeof el === 'string' ? document.querySelector(el) : el, true),
    close: (el) => setCollapseOpen(typeof el === 'string' ? document.querySelector(el) : el, false)
  });

  // Boot immediately
  syncThemeFromServer();
  const bootShared = () => {
    initAmbientMusic();
    bindInteractiveButtonEffects();
    initAutoHideTopbar();
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootShared);
  } else {
    bootShared();
  }
})();
