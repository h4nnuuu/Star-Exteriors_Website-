/* ==========================================================================
   STAR EXTERIORS — Scrollytelling Engine & Interactive UI
   ========================================================================== */

(function () {
  "use strict";

  const CFG = window.STAR_CONFIG;
  if (!CFG) return;

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isTouch = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  const isConstrained = (navigator.deviceMemory && navigator.deviceMemory <= 2) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

  if (prefersReducedMotion || isConstrained) {
    document.body.classList.add("no-grain");
  }

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const pad4 = (n) => String(n).padStart(4, "0");

  /* ---------- Preloader ---------- */
  const preloader = document.getElementById("preloader");
  const preloaderFill = document.getElementById("preloader-fill");
  const preloaderPct = document.getElementById("preloader-percent");
  const preloaderStatus = document.getElementById("preloader-status");
  const preloaderBarWrap = document.getElementById("preloader-bar-wrap");

  function setPreloaderProgress(pct, label) {
    const clamped = clamp(Math.round(pct), 0, 100);
    if (preloaderFill) preloaderFill.style.width = clamped + "%";
    if (preloaderPct) preloaderPct.textContent = clamped + "%";
    if (preloaderBarWrap) preloaderBarWrap.setAttribute("aria-valuenow", String(clamped));
    if (label && preloaderStatus) preloaderStatus.textContent = label;
  }

  function dismissPreloader() {
    if (!preloader || preloader.classList.contains("is-done")) return;
    setPreloaderProgress(100, "READY");
    preloader.classList.add("is-done");
  }

  /* ---------- Disable Automatic Scroll Restoration & Reset to Top ---------- */
  if ("scrollRestoration" in history) {
    history.scrollRestoration = "manual";
  }
  window.scrollTo(0, 0);

  /* ---------- Cinematic Intro Video Overlay (Replays on Every Refresh) ---------- */
  (function initIntro() {
    const overlay = document.getElementById("intro-overlay");
    const video = document.getElementById("intro-video");
    const canvas = document.getElementById("intro-canvas");
    const skipBtn = document.getElementById("skip-intro-btn");
    const introCfg = CFG.intro || {};
    const transitionMs = introCfg.transitionMs || 350;
    const startTimeoutMs = introCfg.startTimeoutMs || 3500;

    if (!overlay || !video) return;

    if (prefersReducedMotion) {
      overlay.remove();
      return;
    }

    document.documentElement.classList.add("intro-active");
    overlay.hidden = false;

    const isPortrait = window.innerHeight > window.innerWidth || window.innerWidth < 768;
    const selectedVideo = isPortrait
      ? (introCfg.mobileVideo || "assets/video/intro-mobile.mp4")
      : (introCfg.desktopVideo || "assets/video/intro-desktop.mp4");
    const fallbackFolder = isPortrait
      ? (introCfg.mobileFallbackPath || "assets/frames/intro-mobile/")
      : (introCfg.desktopFallbackPath || "assets/frames/intro-desktop/");
    const fallbackCount = introCfg.fallbackCount || 57;
    const fps = introCfg.fps || 30;

    let finished = false;
    let fallbackStarted = false;
    let startTimer = null;

    function finishIntro() {
      if (finished) return;
      finished = true;
      if (startTimer) clearTimeout(startTimer);
      window.scrollTo(0, 0);
      overlay.classList.add("is-leaving");
      dismissPreloader();
      setTimeout(() => {
        document.documentElement.classList.remove("intro-active");
        try { video.pause(); } catch { }
        overlay.remove();
      }, transitionMs);
    }

    function playCanvasFallback() {
      if (finished || fallbackStarted) return;
      fallbackStarted = true;
      if (startTimer) clearTimeout(startTimer);

      if (!canvas) {
        finishIntro();
        return;
      }

      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) {
        finishIntro();
        return;
      }

      video.hidden = true;
      try { video.pause(); } catch { }
      canvas.hidden = false;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(overlay.clientWidth * dpr);
      canvas.height = Math.round(overlay.clientHeight * dpr);

      const imgs = new Array(fallbackCount);
      let loaded = 0;
      let failed = 0;

      for (let i = 0; i < fallbackCount; i++) {
        const img = new Image();
        img.decoding = "async";
        img.src = `${fallbackFolder}frame_${pad4(i + 1)}.webp`;
        img.onload = () => {
          loaded += 1;
          imgs[i] = img;
          if (i === 0) startCanvasLoop();
        };
        img.onerror = () => {
          failed += 1;
          if (failed > 5 && loaded === 0) finishIntro();
        };
      }

      let loopStarted = false;
      function startCanvasLoop() {
        if (loopStarted || finished) return;
        loopStarted = true;
        const startTime = performance.now();
        const frameDuration = 1000 / fps;

        function step(now) {
          if (finished) return;
          const idx = Math.floor((now - startTime) / frameDuration);
          if (idx >= fallbackCount) {
            finishIntro();
            return;
          }
          const img = imgs[idx] || imgs.find(Boolean);
          if (img && img.naturalWidth) {
            const cw = canvas.width;
            const ch = canvas.height;
            const scale = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
            const dw = img.naturalWidth * scale;
            const dh = img.naturalHeight * scale;
            ctx.drawImage(img, (cw - dw) * 0.5, (ch - dh) * 0.5, dw, dh);
          }
          requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      }
    }

    // Configure muted inline playback attributes before setting src & calling play()
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.loop = false;
    video.controls = false;
    video.playbackRate = 1;
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.setAttribute("webkit-playsinline", "");
    video.src = selectedVideo;

    startTimer = setTimeout(() => {
      if (!finished && video.paused) {
        playCanvasFallback();
      }
    }, startTimeoutMs);

    video.addEventListener("loadedmetadata", () => {
      try { video.currentTime = 0; } catch { }
    }, { once: true });

    video.addEventListener("playing", () => {
      if (startTimer) clearTimeout(startTimer);
    }, { once: true });

    video.addEventListener("ended", finishIntro, { once: true });
    video.addEventListener("error", playCanvasFallback, { once: true });

    if (skipBtn) {
      skipBtn.addEventListener("click", finishIntro);
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !finished) {
        finishIntro();
      }
    });

    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        playCanvasFallback();
      });
    }
  })();

  /* ---------- Radiating Signal Cursor (Desktop) & Touch Ripple (Mobile) ---------- */
  (function initSignalInteractions() {
    if (prefersReducedMotion) return;

    const INTERACTIVE_SELECTOR = "a, button, .service-trigger, .service-slide, .project-card, .tint-btn, .menu-toggle, .mobile-nav-link";
    const EXCLUDED_SELECTOR = "input, select, textarea";

    // Desktop radiating signal cursor
    const cursor = document.getElementById("custom-cursor");
    if (cursor && !isTouch) {
      let active = false;
      let idleTimer = null;

      function updateInteractiveState(targetEl) {
        const isExcluded = targetEl && targetEl.closest(EXCLUDED_SELECTOR);
        const target = !isExcluded && targetEl && targetEl.closest(INTERACTIVE_SELECTOR);
        cursor.classList.toggle("is-interactive", Boolean(target));
      }

      window.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse") return;
        if (!active) {
          active = true;
          document.body.classList.add("has-custom-cursor");
        }
        cursor.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
        cursor.classList.remove("is-idle");

        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          cursor.classList.add("is-idle");
        }, 3000);

        updateInteractiveState(e.target);
      }, { passive: true });

      document.addEventListener("pointerover", (e) => {
        if (e.pointerType === "mouse") updateInteractiveState(e.target);
      }, { passive: true });

      document.addEventListener("pointerout", (e) => {
        if (e.pointerType === "mouse" && !e.relatedTarget) {
          cursor.classList.remove("is-interactive");
        }
      }, { passive: true });
    }

    // Mobile touch-activated radiating signal (Pointer Events)
    let pendingTap = null;

    function spawnTouchRipple(x, y) {
      for (let i = 0; i < 3; i++) {
        const ring = document.createElement("span");
        ring.className = "touch-ripple-ring";
        ring.style.left = `${x}px`;
        ring.style.top = `${y}px`;
        ring.style.animationDelay = `${i * 180}ms`;
        document.body.appendChild(ring);

        const cleanup = () => ring.remove();
        ring.addEventListener("animationend", cleanup, { once: true });
        setTimeout(cleanup, 1500 + i * 180 + 100);
      }
    }

    document.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" || !e.isPrimary) return;
      if (e.target.closest(EXCLUDED_SELECTOR)) {
        pendingTap = null;
        return;
      }
      const target = e.target.closest(INTERACTIVE_SELECTOR);
      if (!target) {
        pendingTap = null;
        return;
      }
      pendingTap = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        time: performance.now()
      };
    }, { passive: true });

    document.addEventListener("pointerup", (e) => {
      if (!pendingTap || e.pointerId !== pendingTap.id) return;
      const dx = e.clientX - pendingTap.x;
      const dy = e.clientY - pendingTap.y;
      const elapsed = performance.now() - pendingTap.time;
      const tapX = e.clientX;
      const tapY = e.clientY;
      pendingTap = null;

      // Distinguish deliberate tap from scroll/swipe
      if (Math.hypot(dx, dy) < 12 && elapsed < 500) {
        spawnTouchRipple(tapX, tapY);
      }
    }, { passive: true });

    document.addEventListener("pointercancel", () => { pendingTap = null; }, { passive: true });
    window.addEventListener("scroll", () => { pendingTap = null; }, { passive: true });
  })();

  /* ---------- Mobile Menu ---------- */
  (function initMobileMenu() {
    const toggle = document.getElementById("menu-toggle");
    const menu = document.getElementById("mobile-menu");
    if (!toggle || !menu) return;

    function closeMenu() {
      toggle.setAttribute("aria-expanded", "false");
      menu.hidden = true;
    }

    toggle.addEventListener("click", () => {
      const expanded = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!expanded));
      menu.hidden = expanded;
    });

    menu.addEventListener("click", (e) => {
      if (e.target.closest("a")) closeMenu();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !menu.hidden) {
        closeMenu();
        toggle.focus();
      }
    });
  })();

  /* ---------- Apply Dynamic Scene Heights ---------- */
  function applySceneHeights() {
    const mobile = window.innerWidth < 768;
    Object.keys(CFG.sequences).forEach((key) => {
      const wrapper = document.querySelector(`.scene-wrapper[data-scene="${key}"]`);
      const seq = CFG.sequences[key];
      if (!wrapper || !seq) return;
      if (prefersReducedMotion) {
        wrapper.style.height = "";
      } else {
        wrapper.style.height = mobile ? seq.mobileHeight : seq.desktopHeight;
      }
    });
  }
  applySceneHeights();
  window.addEventListener("resize", applySceneHeights, { passive: true });

  /* ---------- Scrollytelling Canvas Controller ---------- */
  class SceneController {
    constructor(key, seqCfg, onProgress) {
      this.key = key;
      this.cfg = seqCfg;
      this.onProgress = onProgress;
      this.wrapper = document.querySelector(`.scene-wrapper[data-scene="${key}"]`);
      this.stage = this.wrapper ? this.wrapper.querySelector(".scene-stage") : null;
      this.canvas = document.getElementById(`canvas-${key}`);
      this.ctx = this.canvas ? this.canvas.getContext("2d", { alpha: false }) : null;
      this.progressEl = document.getElementById(`progress-${key}`);

      this.isMobile = window.innerWidth < 768;
      this.maxCache = (this.isMobile || isConstrained) ? 24 : 40;
      this.cache = new Map(); // frameIndex -> HTMLImageElement
      this.pending = new Map(); // frameIndex -> Promise
      this.failedFrames = 0;

      this.currentFrame = 0;
      this.targetFrame = 0;
      this.lastDrawnFrame = -1;
      this.lastW = 0;
      this.lastH = 0;
      this.inView = key === "hero";
      this.initialized = false;
    }

    getFrameUrl(index) {
      const folder = (window.innerWidth < 768 && this.cfg.mobilePath)
        ? this.cfg.mobilePath
        : this.cfg.desktopPath;
      const fileIdx = this.cfg.reverse ? (this.cfg.count - 1 - index) : index;
      return `${folder}frame_${pad4(fileIdx + 1)}.webp`;
    }

    touchLRU(index, img) {
      if (this.cache.has(index)) {
        this.cache.delete(index);
      }
      this.cache.set(index, img);
      while (this.cache.size > this.maxCache) {
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey === 0) {
          // Keep frame 0 pinned as instant fallback
          const first = this.cache.get(0);
          this.cache.delete(0);
          this.cache.set(0, first);
          const nextKey = this.cache.keys().next().value;
          this.cache.delete(nextKey);
        } else {
          this.cache.delete(oldestKey);
        }
      }
    }

    loadFrame(index) {
      if (index < 0 || index >= this.cfg.count) return Promise.resolve(null);
      if (this.cache.has(index)) {
        const existing = this.cache.get(index);
        this.touchLRU(index, existing);
        return Promise.resolve(existing);
      }
      if (this.pending.has(index)) {
        return this.pending.get(index);
      }

      const promise = new Promise((resolve) => {
        const img = new Image();
        img.decoding = "async";
        img.src = this.getFrameUrl(index);
        const done = () => {
          this.pending.delete(index);
          this.touchLRU(index, img);
          resolve(img);
        };
        img.onload = () => {
          if (typeof img.decode === "function") {
            img.decode().then(done).catch(done);
          } else {
            done();
          }
        };
        img.onerror = () => {
          this.pending.delete(index);
          this.failedFrames += 1;
          if (index === 0 && this.failedFrames > 2 && this.wrapper) {
            this.wrapper.classList.add("is-static");
          }
          resolve(null);
        };
      });

      this.pending.set(index, promise);
      return promise;
    }

    preloadInitial(count, onItem) {
      this.initialized = true;
      const tasks = [];
      const limit = Math.min(count, this.cfg.count);
      for (let i = 0; i < limit; i++) {
        tasks.push(
          this.loadFrame(i).then((img) => {
            if (onItem) onItem(i, limit);
            if (i === 0 && img) this.draw(0, true);
            return img;
          })
        );
      }
      return Promise.all(tasks);
    }

    prefetchNearby(centerIndex, direction = 1) {
      const offsets = direction >= 0
        ? [0, 1, 2, 3, -1, 5, 8, -2, -4]
        : [0, -1, -2, -3, 1, -5, -8, 2, 4];
      for (const offset of offsets) {
        const idx = centerIndex + offset;
        if (idx >= 0 && idx < this.cfg.count && !this.cache.has(idx) && !this.pending.has(idx)) {
          if (this.pending.size >= 6) break;
          this.loadFrame(idx);
        }
      }
    }

    findNearestCached(targetIdx) {
      if (this.cache.has(targetIdx)) return this.cache.get(targetIdx);
      let best = null;
      let bestDist = Infinity;
      for (const [k, img] of this.cache.entries()) {
        const d = Math.abs(k - targetIdx);
        if (d < bestDist) {
          bestDist = d;
          best = img;
        }
      }
      return best;
    }

    resizeCanvasIfNeeded() {
      if (!this.canvas || !this.stage) return false;
      const dpr = Math.min(window.devicePixelRatio || 1, isConstrained ? 1.5 : 2);
      const w = Math.round(this.stage.clientWidth * dpr);
      const h = Math.round(this.stage.clientHeight * dpr);
      if (w <= 0 || h <= 0) return false;
      // On mobile, ignore minor vertical address-bar height shifts so the building never zooms while scrolling
      const isMobile = window.innerWidth < 768;
      const heightChangedSignificantly = Math.abs(this.canvas.height - h) > Math.round(160 * dpr);
      if (this.canvas.width !== w || (!isMobile && this.canvas.height !== h) || (isMobile && heightChangedSignificantly)) {
        this.canvas.width = w;
        this.canvas.height = h;
        this.lastW = w;
        this.lastH = h;
        return true;
      }
      return false;
    }

    draw(frameIdx, force = false) {
      if (!this.ctx || !this.canvas) return;
      const resized = this.resizeCanvasIfNeeded();
      if (!force && !resized && frameIdx === this.lastDrawnFrame) return;

      const img = this.findNearestCached(frameIdx);
      if (!img || !img.naturalWidth) return;

      const cw = this.canvas.width;
      const ch = this.canvas.height;
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;

      this.ctx.fillStyle = "#08090B";
      this.ctx.fillRect(0, 0, cw, ch);

      const isPortrait = ch > cw;
      const isMobileHero = this.key === "hero" && isPortrait;

      if (isMobileHero) {
        // Zoomed-out framing (~70% of 16:9 width) showing full roofline, facade & entrance without distortion
        const scale = (cw / iw) * 1.42;
        const dw = iw * scale;
        const dh = ih * scale;
        const dx = (cw - dw) * 0.62;
        const dy = (ch - dh) * 0.44;

        // Extend top sky softly without stretching lower-right ground artifacts
        if (dy > 0) {
          this.ctx.drawImage(img, 0, 0, iw, 2, dx, 0, dw, dy + 2);
          const topFade = this.ctx.createLinearGradient(0, 0, 0, dy + 16);
          topFade.addColorStop(0, "rgba(8, 9, 11, 0.75)");
          topFade.addColorStop(1, "rgba(8, 9, 11, 0)");
          this.ctx.fillStyle = topFade;
          this.ctx.fillRect(0, 0, cw, dy + 16);
        }

        this.ctx.drawImage(img, dx, dy, dw, dh);

        // Seamlessly feather the bottom edge into #08090B asphalt (no stretched hedge/curb streaks)
        const featherH = Math.round(dh * 0.12);
        const bottomStart = dy + dh - featherH;
        const bottomFade = this.ctx.createLinearGradient(0, bottomStart, 0, dy + dh);
        bottomFade.addColorStop(0, "rgba(8, 9, 11, 0)");
        bottomFade.addColorStop(1, "#08090B");
        this.ctx.fillStyle = bottomFade;
        this.ctx.fillRect(0, bottomStart, cw, ch - bottomStart);
      } else {
        const scale = isPortrait
          ? Math.min(cw / iw, ch / ih)   // contain-fit portrait for dismantle diagram
          : Math.max(cw / iw, ch / ih);  // cover-fit landscape/desktop

        const dw = iw * scale;
        const dh = ih * scale;
        const dx = (cw - dw) * 0.5;
        const dy = isPortrait ? (ch - dh) * 0.5 : (ch - dh) * 0.48;

        this.ctx.drawImage(img, dx, dy, dw, dh);
      }
      this.lastDrawnFrame = frameIdx;
    }

    updateScroll(dt = 0.016) {
      if (!this.wrapper || !this.stage) return;
      const maxScroll = Math.max(1, this.wrapper.offsetHeight - this.stage.offsetHeight);
      const progress = clamp(-this.wrapper.getBoundingClientRect().top / maxScroll, 0, 1);

      if (this.progressEl) {
        this.progressEl.style.width = (progress * 100).toFixed(2) + "%";
      }

      if (this.onProgress) {
        this.onProgress(progress);
      }

      if (prefersReducedMotion || !this.inView) return;

      const isMobileHero = this.key === "hero" && window.innerWidth < 768;
      let mappedProgress = progress;

      if (isMobileHero) {
        // Dedicate extra mobile scroll distance to framing and sapphire-blue glass installation
        if (progress <= 0.25) {
          mappedProgress = (progress / 0.25) * 0.30;
        } else if (progress <= 0.85) {
          mappedProgress = 0.30 + ((progress - 0.25) / 0.60) * 0.58;
        } else {
          mappedProgress = 0.88 + ((progress - 0.85) / 0.15) * 0.12;
        }
      }

      if (progress <= 0.001) {
        this.targetFrame = 0;
      } else if (progress >= 0.999) {
        this.targetFrame = this.cfg.count - 1;
      } else {
        this.targetFrame = Math.round(mappedProgress * (this.cfg.count - 1));
      }

      const diff = this.targetFrame - this.currentFrame;
      if (Math.abs(diff) < 0.05) {
        this.currentFrame = this.targetFrame;
      } else if (isMobileHero) {
        // Smooth 220ms time-based interpolation on mobile to prevent rapid-swipe frame jumps
        const alpha = 1 - Math.exp(-Math.min(dt, 0.05) / 0.22);
        this.currentFrame += diff * alpha;
      } else {
        this.currentFrame += diff * 0.15;
      }

      const rounded = clamp(Math.round(this.currentFrame), 0, this.cfg.count - 1);
      this.prefetchNearby(rounded, diff >= 0 ? 1 : -1);
      this.draw(rounded, false);
    }
  }

  /* ---------- Scene Overlays & Callouts ---------- */
  const heroChapters = Array.from(document.querySelectorAll(".hero-chapter"));
  const heroCounter = document.getElementById("hero-chapter-counter");

  function updateHeroOverlay(progress) {
    let activeChapter = "01";
    heroChapters.forEach((el) => {
      const start = parseFloat(el.dataset.start || "0");
      const end = parseFloat(el.dataset.end || "1");
      const active = progress >= start && progress <= end;
      el.classList.toggle("is-active", active);
      if (active) activeChapter = el.dataset.chapter || activeChapter;
    });
    if (heroCounter) heroCounter.textContent = `${activeChapter} / 04`;
  }

  const dismantleCalloutsEl = document.getElementById("dismantle-callouts");
  const dismantleListEl = document.getElementById("dismantle-callout-list");

  function renderDismantleCallouts() {
    if (!CFG.dismantleCallouts) return;
    if (dismantleCalloutsEl) {
      dismantleCalloutsEl.innerHTML = CFG.dismantleCallouts.map((c) => `
        <div class="callout-pin" style="left:${c.x}%;top:${c.y}%;">
          <span class="callout-dot"></span>
          <div class="callout-card ${c.x > 65 ? "is-left" : ""}">
            <span class="callout-name">${c.label}</span>
            <span class="callout-desc">${c.detail}</span>
          </div>
        </div>
      `).join("");
    }
    if (dismantleListEl) {
      dismantleListEl.innerHTML = CFG.dismantleCallouts.map((c) => `
        <li><strong>${c.label}</strong>${c.detail}</li>
      `).join("");
    }
  }
  renderDismantleCallouts();

  function updateDismantleOverlay(progress) {
    const show = prefersReducedMotion || progress >= 0.65;
    if (dismantleCalloutsEl) dismantleCalloutsEl.classList.toggle("is-visible", show);
    if (dismantleListEl) dismantleListEl.classList.toggle("is-visible", show);
  }

  /* ---------- Initialize Scene Controllers ---------- */
  const controllers = [
    new SceneController("hero", CFG.sequences.hero, updateHeroOverlay),
    new SceneController("dismantle", CFG.sequences.dismantle, updateDismantleOverlay)
  ];

  if (prefersReducedMotion) {
    document.querySelectorAll(".scene-wrapper").forEach((el) => el.classList.add("is-static"));
    updateHeroOverlay(0);
    updateDismantleOverlay(1);
    dismissPreloader();
  } else {
    // Preload hero poster + initial 12 frames, with a 2.5s max gate
    const heroCtrl = controllers[0];
    const safetyTimer = setTimeout(dismissPreloader, 2500);
    heroCtrl.preloadInitial(12, (idx, total) => {
      const pct = ((idx + 1) / total) * 100;
      setPreloaderProgress(pct, "LOADING ARCHITECTURAL SEQUENCE");
    }).then(() => {
      clearTimeout(safetyTimer);
      dismissPreloader();
    });

    // Lazy-load glass & dismantle when approaching viewport; suspend offscreen redraws
    if ("IntersectionObserver" in window) {
      const lazyObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          const key = entry.target.dataset.scene;
          const ctrl = controllers.find((c) => c.key === key);
          if (!ctrl) return;
          if (entry.isIntersecting && !ctrl.initialized) {
            ctrl.preloadInitial(10);
          }
        });
      }, { rootMargin: "700px 0px" });

      const activeObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          const key = entry.target.dataset.scene;
          const ctrl = controllers.find((c) => c.key === key);
          if (ctrl) ctrl.inView = entry.isIntersecting;
        });
      }, { rootMargin: "120px 0px" });

      controllers.forEach((ctrl) => {
        if (ctrl.wrapper) {
          lazyObserver.observe(ctrl.wrapper);
          activeObserver.observe(ctrl.wrapper);
        }
      });
    }

    // Continuous rAF loop (only redraws when frame changes or canvas resizes)
    let lastTick = performance.now();
    function tick(now) {
      const dt = Math.max(0.001, (now - lastTick) / 1000);
      lastTick = now;
      for (const ctrl of controllers) {
        ctrl.updateScroll(dt);
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* ---------- Headline Reveal Observer ---------- */
  if ("IntersectionObserver" in window && !prefersReducedMotion) {
    const revealObs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-revealed");
          revealObs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.25 });

    document.querySelectorAll(".dismantle-title-wrap").forEach((el) => {
      revealObs.observe(el);
    });
  } else {
    document.querySelectorAll(".dismantle-title-wrap").forEach((el) => {
      el.classList.add("is-revealed");
    });
  }

  /* ---------- Section 3: Our Impact in Numbers Animation ---------- */
  (function initImpactSection() {
    const section = document.getElementById("impact");
    if (!section) return;

    const statCards = Array.from(section.querySelectorAll(".impact-card"));
    const CIRCUMFERENCE = 2 * Math.PI * 70; // 439.82

    function formatNumber(val, format, suffix) {
      if (format === "compact") {
        if (val >= 1000) {
          const k = Math.floor(val / 1000);
          return `${k}K${suffix}`;
        }
        return `${Math.floor(val)}${suffix}`;
      } else if (format === "thousands") {
        return `${Math.floor(val).toLocaleString()}${suffix}`;
      }
      return `${Math.floor(val)}${suffix}`;
    }

    function animateCounter(card, index) {
      const numEl = card.querySelector(".impact-number");
      const ringFill = card.querySelector(".impact-ring-fill");
      if (!numEl) return;

      const target = parseFloat(numEl.dataset.target || "100");
      const format = numEl.dataset.format || "standard";
      const suffix = numEl.dataset.suffix || "+";

      const statCfg = (CFG.impactStatistics || [])[index] || {};
      const strokeRatio = typeof statCfg.strokeRatio === "number" ? statCfg.strokeRatio : 0.9;

      if (prefersReducedMotion) {
        numEl.textContent = formatNumber(target, format, suffix);
        if (ringFill) {
          ringFill.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - strokeRatio));
        }
        return;
      }

      // Animate SVG circular ring stroke
      if (ringFill) {
        ringFill.style.strokeDasharray = String(CIRCUMFERENCE);
        ringFill.style.strokeDashoffset = String(CIRCUMFERENCE);
        const ringDelay = index * 140;
        setTimeout(() => {
          ringFill.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - strokeRatio));
        }, ringDelay);
      }

      // Smooth requestAnimationFrame time-based counter (starts at 1, decelerates to target in 2500ms)
      const duration = 2500;
      let startTime = null;
      const startValue = 1;

      // Premium easeOutCubic deceleration
      function easeOutCubic(t) {
        return 1 - Math.pow(1 - t, 3);
      }

      function step(now) {
        if (!startTime) startTime = now;
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = easeOutCubic(progress);

        const current = Math.min(target, startValue + (target - startValue) * eased);
        numEl.textContent = formatNumber(current, format, progress >= 1 ? suffix : "");

        if (progress < 1) {
          requestAnimationFrame(step);
        } else {
          numEl.textContent = formatNumber(target, format, suffix);
        }
      }

      const counterDelay = index * 140;
      setTimeout(() => {
        requestAnimationFrame(step);
      }, counterDelay);
    }

    if (prefersReducedMotion) {
      section.classList.add("is-in-view");
      statCards.forEach((card, idx) => animateCounter(card, idx));
      return;
    }

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            section.classList.add("is-in-view");
            statCards.forEach((card, idx) => animateCounter(card, idx));
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.35 });

      observer.observe(section);
    } else {
      section.classList.add("is-in-view");
      statCards.forEach((card, idx) => animateCounter(card, idx));
    }
  })();

  /* ---------- Section 5: Services Accordion & Tint Swatches ---------- */
  const confirmedServices = (CFG.services || []).filter((s) => s.confirmed);
  const accordionEl = document.getElementById("services-accordion");
  const serviceSelect = document.getElementById("field-service");

  if (accordionEl && confirmedServices.length) {
    accordionEl.innerHTML = confirmedServices.map((srv, idx) => {
      const open = idx === 0;
      return `
        <article class="service-slide ${open ? "is-open" : ""}" data-index="${idx}">
          <button type="button"
                  class="service-trigger"
                  id="srv-btn-${srv.id}"
                  aria-expanded="${open}"
                  aria-controls="srv-panel-${srv.id}"
                  data-cursor="EXPLORE">
            <span class="service-trigger-left">
              <span class="service-num">${srv.number}</span>
              <span class="service-name">${srv.title}</span>
            </span>
          </button>
          <div class="service-panel" id="srv-panel-${srv.id}" role="region" aria-labelledby="srv-btn-${srv.id}">
            <div class="service-media">
              <img src="${srv.image}" alt="${srv.alt}" loading="lazy">
            </div>
            <div class="service-content">
              <p class="service-desc">${srv.description}</p>
              <a href="#contact" class="btn btn-primary service-quote-link" data-service="${srv.title}" data-cursor="EXPLORE">Request a quote</a>
            </div>
          </div>
        </article>
      `;
    }).join("");

    const slides = Array.from(accordionEl.querySelectorAll(".service-slide"));
    const triggers = Array.from(accordionEl.querySelectorAll(".service-trigger"));

    function setOpenSlide(idx) {
      slides.forEach((slide, i) => {
        const isOpen = i === idx;
        slide.classList.toggle("is-open", isOpen);
        triggers[i].setAttribute("aria-expanded", String(isOpen));
      });
    }

    triggers.forEach((btn, idx) => {
      btn.addEventListener("click", () => setOpenSlide(idx));
      btn.addEventListener("mouseenter", () => {
        if (window.innerWidth >= 900) setOpenSlide(idx);
      });
      btn.addEventListener("focus", () => {
        if (window.innerWidth >= 900) setOpenSlide(idx);
      });
      btn.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") {
          e.preventDefault();
          const next = (idx + 1) % triggers.length;
          setOpenSlide(next);
          triggers[next].focus();
        } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
          e.preventDefault();
          const prev = (idx - 1 + triggers.length) % triggers.length;
          setOpenSlide(prev);
          triggers[prev].focus();
        } else if (e.key === "Home") {
          e.preventDefault();
          setOpenSlide(0);
          triggers[0].focus();
        } else if (e.key === "End") {
          e.preventDefault();
          const last = triggers.length - 1;
          setOpenSlide(last);
          triggers[last].focus();
        }
      });
    });

    accordionEl.addEventListener("click", (e) => {
      const link = e.target.closest(".service-quote-link");
      if (link && serviceSelect) {
        serviceSelect.value = link.dataset.service || "";
      }
    });
  }

  if (serviceSelect) {
    serviceSelect.innerHTML = `<option value="">Select a service</option>` +
      confirmedServices.map((s) => `<option value="${s.title}">${s.title}</option>`).join("");
  }

  // Tint preferences
  const swatchesEl = document.getElementById("tint-swatches");
  const tintSelect = document.getElementById("field-tint");
  if (swatchesEl && Array.isArray(CFG.tintPreferences)) {
    swatchesEl.innerHTML = CFG.tintPreferences.map((t, i) => `
      <button type="button" class="tint-btn" role="radio" aria-checked="${i === 0}" data-tint="${t.name}">
        <span class="tint-chip" style="background:${t.hex};"></span>
        <span>${t.name}</span>
      </button>
    `).join("");

    if (tintSelect) {
      CFG.tintPreferences.forEach((t) => {
        const opt = document.createElement("option");
        opt.value = t.name;
        opt.textContent = `${t.name} (Enquiry preference)`;
        tintSelect.appendChild(opt);
      });
    }

    const tintBtns = Array.from(swatchesEl.querySelectorAll(".tint-btn"));
    tintBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        tintBtns.forEach((b) => b.setAttribute("aria-checked", "false"));
        btn.setAttribute("aria-checked", "true");
        if (tintSelect) tintSelect.value = btn.dataset.tint || "";
      });
    });
  }

  /* ---------- Section 6: Projects / Concept Gallery ---------- */
  (function renderProjects() {
    const container = document.getElementById("projects-container");
    if (!container) return;

    const hasActual = Array.isArray(CFG.projects) && CFG.projects.length > 0;
    if (hasActual) {
      document.getElementById("projects-index").textContent = "06 / COMPLETED WORK";
      document.getElementById("projects-title").textContent = "Selected Installations";
      document.getElementById("projects-subtitle").textContent = "Verified Star Exteriors installations across Vijayawada and Andhra Pradesh.";

      container.innerHTML = CFG.projects.map((p) => {
        if (p.beforeImage && p.afterImage) {
          return `
            <article class="ba-slider-wrap">
              <div class="ba-viewport" style="--split:50%;">
                <img class="ba-img" src="${p.beforeImage}" alt="${p.beforeAlt || p.title + ' before'}" loading="lazy">
                <img class="ba-img ba-img-after" src="${p.afterImage}" alt="${p.afterAlt || p.title + ' after'}" loading="lazy">
                <div class="ba-divider" aria-hidden="true"></div>
              </div>
              <div class="ba-controls">
                <label for="ba-range-${p.id}">Before / After Comparison — ${p.title}</label>
                <input id="ba-range-${p.id}" type="range" min="0" max="100" value="50">
              </div>
            </article>
          `;
        }
        return `
          <article class="project-card">
            <div class="project-media">
              <img src="${p.image}" alt="${p.alt || p.title}" loading="lazy">
            </div>
            <div class="project-meta">
              <h3>${p.title}</h3>
              <p>${p.description || ""}</p>
            </div>
          </article>
        `;
      }).join("");

      container.querySelectorAll('input[type="range"]').forEach((input) => {
        input.addEventListener("input", () => {
          const vp = input.closest(".ba-slider-wrap").querySelector(".ba-viewport");
          if (vp) vp.style.setProperty("--split", input.value + "%");
        });
      });
    } else {
      container.innerHTML = (CFG.conceptGallery || []).map((item) => `
        <article class="project-card">
          <div class="project-media">
            <img src="${item.image}" alt="${item.alt}" loading="lazy">
            <span class="concept-badge">Concept visualization</span>
          </div>
          <div class="project-meta">
            <h3>${item.title}</h3>
            <p>${item.caption}</p>
          </div>
        </article>
      `).join("");
    }
  })();

  /* ---------- Section 8: Contact & Quote Form ---------- */
  (function initContact() {
    const contactCfg = CFG.contact || {};
    const actionsEl = document.getElementById("direct-contact-actions");
    const stickyBar = document.getElementById("mobile-sticky-bar");
    const detailsEl = document.getElementById("contact-details");
    const bannerEl = document.getElementById("form-config-banner");
    const photoWrap = document.getElementById("photo-upload-wrap");
    const form = document.getElementById("quote-form");
    const submitBtn = document.getElementById("submit-btn");
    const submitLabel = document.getElementById("submit-label");
    const copyBtn = document.getElementById("copy-enquiry-btn");
    const statusEl = document.getElementById("form-status");

    if (contactCfg.address && document.getElementById("contact-address")) {
      document.getElementById("contact-address").textContent = contactCfg.address;
    }

    if (contactCfg.rating && contactCfg.reviewCount) {
      const badge = document.getElementById("google-rating-badge");
      if (badge) {
        badge.hidden = false;
        const link = contactCfg.reviewsUrl
          ? `<a href="${contactCfg.reviewsUrl}" target="_blank" rel="noopener noreferrer">${contactCfg.reviewCount} Google reviews</a>`
          : `<span>${contactCfg.reviewCount} Google reviews</span>`;
        badge.innerHTML = `<span>${contactCfg.rating} ★</span><span>&middot;</span>${link}`;
      }
    }

    if (contactCfg.phone && detailsEl) {
      detailsEl.insertAdjacentHTML("beforeend", `
        <div class="detail-row">
          <dt>Phone</dt>
          <dd><a href="tel:${contactCfg.phone}">${contactCfg.phoneDisplay || contactCfg.phone}</a></dd>
        </div>
      `);
    }

    if (contactCfg.hours && detailsEl) {
      detailsEl.insertAdjacentHTML("beforeend", `
        <div class="detail-row">
          <dt>Hours</dt>
          <dd>${contactCfg.hours}</dd>
        </div>
      `);
    }

    if (contactCfg.email && detailsEl) {
      detailsEl.insertAdjacentHTML("beforeend", `
        <div class="detail-row">
          <dt>Email</dt>
          <dd><a href="mailto:${contactCfg.email}">${contactCfg.email}</a></dd>
        </div>
      `);
    }

    if (actionsEl) {
      if (contactCfg.phone) {
        actionsEl.insertAdjacentHTML("beforeend", `<a class="btn btn-primary" href="tel:${contactCfg.phone}">Call ${contactCfg.phoneDisplay || contactCfg.phone}</a>`);
      }
      if (contactCfg.whatsapp) {
        const msg = encodeURIComponent("Hello Star Aluminium Glass Works, I would like a quotation for aluminium & glass work in Vijayawada.");
        actionsEl.insertAdjacentHTML("beforeend", `<a class="btn btn-secondary" target="_blank" rel="noopener noreferrer" href="https://wa.me/${contactCfg.whatsapp.replace(/\D/g, "")}?text=${msg}">WhatsApp</a>`);
      }
      if (contactCfg.mapUrl) {
        actionsEl.insertAdjacentHTML("beforeend", `<a class="btn btn-secondary" target="_blank" rel="noopener noreferrer" href="${contactCfg.mapUrl}">Directions</a>`);
      }
    }

    if (stickyBar) {
      if (contactCfg.phone) {
        stickyBar.insertAdjacentHTML("beforeend", `<a class="btn btn-secondary" href="tel:${contactCfg.phone}">Call</a>`);
      }
      if (contactCfg.whatsapp) {
        const msg = encodeURIComponent("Hello Star Exteriors, I would like to request a quote.");
        stickyBar.insertAdjacentHTML("beforeend", `<a class="btn btn-secondary" target="_blank" rel="noopener noreferrer" href="https://wa.me/${contactCfg.whatsapp.replace(/\D/g, "")}?text=${msg}">WhatsApp</a>`);
      }
      stickyBar.insertAdjacentHTML("beforeend", `<a class="btn btn-primary" href="#contact">Get a Quote</a>`);
    }

    if (photoWrap) {
      photoWrap.hidden = !contactCfg.supportsFileUpload;
    }

    const hasEndpoint = Boolean(contactCfg.enquiryEndpoint && contactCfg.enquiryEndpoint.trim());
    if (!hasEndpoint && bannerEl) {
      bannerEl.hidden = false;
      bannerEl.textContent = "Online form endpoint is not yet connected. Fill in your details to “Copy Summary” or call / WhatsApp 092903 38786 directly.";
    }

    function setFieldError(id, msg) {
      const el = document.getElementById(`error-${id}`);
      if (el) el.textContent = msg;
    }

    function validateForm() {
      let valid = true;
      const name = document.getElementById("field-name").value.trim();
      const phone = document.getElementById("field-phone").value.trim();
      const email = document.getElementById("field-email").value.trim();
      const location = document.getElementById("field-location").value.trim();
      const service = document.getElementById("field-service").value.trim();
      const message = document.getElementById("field-message").value.trim();

      setFieldError("name", name.length >= 2 ? "" : "Please enter your name.");
      if (name.length < 2) valid = false;

      const digits = phone.replace(/\D/g, "");
      const phoneOk = digits.length >= 10 && digits.length <= 15;
      setFieldError("phone", phoneOk ? "" : "Enter a valid 10-digit phone number.");
      if (!phoneOk) valid = false;

      const emailOk = !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      setFieldError("email", emailOk ? "" : "Enter a valid email address or leave blank.");
      if (!emailOk) valid = false;

      setFieldError("location", location.length >= 2 ? "" : "Please enter your project location.");
      if (location.length < 2) valid = false;

      setFieldError("service", service ? "" : "Please select a service category.");
      if (!service) valid = false;

      setFieldError("message", message.length >= 8 ? "" : "Please include brief project details or dimensions.");
      if (message.length < 8) valid = false;

      return valid;
    }

    function buildSummaryText() {
      const data = new FormData(form);
      return [
        "STAR EXTERIORS — QUOTATION ENQUIRY",
        `Name: ${data.get("name") || ""}`,
        `Phone: ${data.get("phone") || ""}`,
        `Email: ${data.get("email") || "Not provided"}`,
        `Location: ${data.get("location") || ""}`,
        `Service: ${data.get("service") || ""}`,
        `Glass Preference: ${data.get("tint") || "Discuss on site"}`,
        `Details: ${data.get("message") || ""}`
      ].join("\n");
    }

    if (copyBtn && form) {
      copyBtn.addEventListener("click", async () => {
        if (!validateForm()) {
          statusEl.className = "form-status is-error";
          statusEl.textContent = "Please complete the highlighted required fields before copying.";
          return;
        }
        try {
          await navigator.clipboard.writeText(buildSummaryText());
          statusEl.className = "form-status is-success";
          statusEl.textContent = "Enquiry summary copied to clipboard.";
        } catch {
          statusEl.className = "form-status is-error";
          statusEl.textContent = "Clipboard access unavailable. Please copy your details manually.";
        }
      });
    }

    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        statusEl.className = "form-status";
        statusEl.textContent = "";

        // Honeypot check
        const hp = document.getElementById("field-company");
        if (hp && hp.value.trim() !== "") return;

        if (!validateForm()) {
          statusEl.className = "form-status is-error";
          statusEl.textContent = "Please correct the highlighted fields.";
          return;
        }

        if (!hasEndpoint) {
          statusEl.className = "form-status is-error";
          statusEl.textContent = "Online submission is not configured. Please use “Copy Summary” or verified contact links.";
          return;
        }

        if (submitBtn.disabled) return;
        submitBtn.disabled = true;
        submitLabel.textContent = "Sending...";

        try {
          const rawPhone = document.getElementById("field-phone").value.trim().replace(/\D/g, "");
          const mobileStr = rawPhone.length === 10 ? `+91${rawPhone}` : `+${rawPhone}`;
          const tint = document.getElementById("field-tint").value.trim();
          const email = document.getElementById("field-email").value.trim();
          const baseMsg = document.getElementById("field-message").value.trim();
          const extra = [baseMsg, tint ? `Glass Preference: ${tint}` : "", email ? `Email: ${email}` : ""].filter(Boolean).join(" | ");

          const payload = {
            name: document.getElementById("field-name").value.trim(),
            mobile: mobileStr,
            location: document.getElementById("field-location").value.trim(),
            purpose: document.getElementById("field-service").value.trim(),
            details: extra,
            company_website: hp ? hp.value.trim() : ""
          };

          const res = await fetch(contactCfg.enquiryEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });

          const data = await res.json().catch(() => null);
          if (!res.ok || !data || data.success !== true) {
            throw new Error((data && data.error) || `HTTP ${res.status}`);
          }

          form.reset();
          statusEl.className = "form-status is-success";
          statusEl.textContent = "Thank you for contacting Star Exteriors! Your enquiry has been received successfully. Our team will contact you shortly.";
        } catch (err) {
          statusEl.className = "form-status is-error";
          statusEl.textContent = err.message || "Unable to submit right now. Please try again or use Copy Summary.";
        } finally {
          submitBtn.disabled = false;
          submitLabel.textContent = "Send Enquiry";
        }
      });
    }
  })();

  /* ---------- Architectural Glassmorphism Enquiry Popup (7s Auto-Open, Once Per Page Load) ---------- */
  (function initEnquiryPopup() {
    if (window.location.pathname.startsWith("/admin")) return;

    const popupCfg = CFG.enquiryPopup || {};
    const contactCfg = CFG.contact || {};
    const backdrop = document.getElementById("enquiry-popup-backdrop");
    const closeBtn = document.getElementById("popup-close-btn");
    const continueBtn = document.getElementById("popup-continue-btn");
    const purposeSelect = document.getElementById("popup-purpose");
    const form = document.getElementById("popup-enquiry-form");
    const formView = document.getElementById("popup-form-view");
    const successView = document.getElementById("popup-success-view");
    const submitBtn = document.getElementById("popup-submit-btn");
    const submitText = document.getElementById("popup-submit-text");
    const statusEl = document.getElementById("popup-status");
    const refEl = document.getElementById("popup-ref-id");

    if (!backdrop || !form) return;

    // Populate Purpose of Work dropdown from config
    if (purposeSelect) {
      const purposes = Array.isArray(popupCfg.purposes) ? popupCfg.purposes : [];
      purposeSelect.innerHTML = `<option value="">Select purpose of work</option>` +
        purposes.map((p) => `<option value="${p}">${p}</option>`).join("");
    }

    const delayMs = typeof popupCfg.delayMs === "number" ? popupCfg.delayMs : 7000;
    let savedScrollY = 0;
    let isSubmitting = false;
    let hasOpenedThisLoad = false;

    function openPopup() {
      if (hasOpenedThisLoad || !backdrop.hidden) return;
      hasOpenedThisLoad = true;
      savedScrollY = window.scrollY;
      backdrop.hidden = false;
      document.documentElement.classList.add("popup-open");
      requestAnimationFrame(() => {
        backdrop.classList.add("is-open");
      });
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    }

    function closePopup() {
      backdrop.classList.remove("is-open");
      setTimeout(() => {
        backdrop.hidden = true;
        document.documentElement.classList.remove("popup-open");
        window.scrollTo(0, savedScrollY);
      }, prefersReducedMotion ? 0 : 400);
    }

    function showConfirmationToast(enquiryId, submittedAtIst) {
      const existing = document.getElementById("star-enquiry-toast");
      if (existing) existing.remove();

      const toast = document.createElement("div");
      toast.id = "star-enquiry-toast";
      toast.className = "popup-toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");

      const refLine = enquiryId ? `<div class="popup-toast-meta">Enquiry ID: ${enquiryId}${submittedAtIst ? ` · ${submittedAtIst}` : ""}</div>` : "";
      toast.innerHTML = `
        <div class="popup-toast-body">
          <strong>Enquiry Received</strong>
          <p>Thank you for contacting Star Exteriors! Our team will contact you shortly.</p>
          ${refLine}
        </div>
        <button type="button" class="popup-toast-close" aria-label="Dismiss confirmation">&times;</button>
      `;
      document.body.appendChild(toast);
      requestAnimationFrame(() => toast.classList.add("is-visible"));

      const dismiss = () => {
        toast.classList.remove("is-visible");
        setTimeout(() => toast.remove(), 300);
      };
      toast.querySelector(".popup-toast-close").addEventListener("click", dismiss);
      setTimeout(dismiss, 9000);
    }

    setTimeout(openPopup, delayMs);

    if (closeBtn) closeBtn.addEventListener("click", closePopup);
    if (continueBtn) continueBtn.addEventListener("click", closePopup);

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closePopup();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !backdrop.hidden) {
        closePopup();
      }
    });

    function setErr(id, msg) {
      const el = document.getElementById(`popup-error-${id}`);
      if (el) el.textContent = msg;
    }

    function validatePopup() {
      let ok = true;
      const name = document.getElementById("popup-name").value.trim();
      const phoneDigits = document.getElementById("popup-phone").value.replace(/\D/g, "");
      const location = document.getElementById("popup-location").value.trim();
      const purpose = purposeSelect ? purposeSelect.value.trim() : "";

      setErr("name", name.length >= 2 ? "" : "Please enter your full name.");
      if (name.length < 2) ok = false;

      const phoneOk = /^[6-9]\d{9}$/.test(phoneDigits);
      setErr("phone", phoneOk ? "" : "Enter a valid 10-digit Indian mobile number.");
      if (!phoneOk) ok = false;

      setErr("location", location.length >= 2 ? "" : "Please enter your area or city.");
      if (location.length < 2) ok = false;

      setErr("purpose", purpose ? "" : "Please select purpose of work.");
      if (!purpose) ok = false;

      return ok;
    }

    async function submitPopupForm() {
      if (isSubmitting) return;
      if (statusEl) { statusEl.hidden = true; statusEl.innerHTML = ""; }

      const hp = document.getElementById("popup-hp");
      if (hp && hp.value.trim() !== "") return;

      if (!validatePopup()) return;

      const endpoint = (contactCfg.enquiryEndpoint || "").trim();
      if (!endpoint) {
        if (statusEl) {
          statusEl.hidden = false;
          const callLink = contactCfg.phone
            ? `<a class="popup-status-btn" href="tel:${contactCfg.phone}">Call ${contactCfg.phoneDisplay || contactCfg.phone}</a>`
            : "";
          statusEl.innerHTML = `
            <div>Online enquiry endpoint is not configured yet. No submission was sent.</div>
            <div class="popup-status-actions">
              <button type="button" class="popup-status-btn" id="popup-retry-btn">Retry</button>
              ${callLink}
            </div>
          `;
          const retry = document.getElementById("popup-retry-btn");
          if (retry) retry.addEventListener("click", submitPopupForm);
        }
        return;
      }

      isSubmitting = true;
      if (submitBtn) submitBtn.disabled = true;
      if (submitText) submitText.textContent = "SUBMITTING...";

      const phoneDigits = document.getElementById("popup-phone").value.replace(/\D/g, "");
      const payload = {
        name: document.getElementById("popup-name").value.trim(),
        mobile: "+91" + phoneDigits,
        location: document.getElementById("popup-location").value.trim(),
        purpose: purposeSelect.value.trim(),
        details: document.getElementById("popup-details").value.trim(),
        company_website: hp ? hp.value.trim() : ""
      };

      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || data.success !== true) {
          throw new Error((data && data.error) || `HTTP ${res.status}`);
        }

        form.reset();
        closePopup();
        showConfirmationToast(data.enquiryId || "", data.submittedAtIst || "");
      } catch (err) {
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.innerHTML = `
            <div>${err.message || "Unable to send your enquiry right now. Please try again."}</div>
            <div class="popup-status-actions">
              <button type="button" class="popup-status-btn" id="popup-retry-btn">Retry Submission</button>
            </div>
          `;
          const retry = document.getElementById("popup-retry-btn");
          if (retry) retry.addEventListener("click", submitPopupForm);
        }
      } finally {
        isSubmitting = false;
        if (submitBtn) submitBtn.disabled = false;
        if (submitText) submitText.textContent = "REQUEST A FREE QUOTE";
      }
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submitPopupForm();
    });
  })();
})();
