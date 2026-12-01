/**
 * AURELIA VIRTUAL LIBRARY — Architectural Scene & Ambient Motion Controller
 * Manages crossfading dual background layers, Ken Burns drift, mouse parallax,
 * golden dust motes canvas, spatial immersion mode, and WCAG 2.2.2 motion pause.
 */

const FALLBACK_SCENES = [
  {
    id: 'entrance',
    name: 'エントランスホール',
    subtitle: '朝の光条が差し込む大理石とウォールナットの壮大な入館アトリウム',
    file: './assets/scene_entrance.jpg',
    recommendedState: 'entry',
    overlayGradient:
      'linear-gradient(135deg, rgba(255, 250, 242, 0.34) 0%, rgba(250, 241, 226, 0.16) 48%, rgba(246, 236, 218, 0.38) 100%)',
    ambientColor: '#b8822e',
    kenBurns: {
      fromScale: 1.06,
      toScale: 1.13,
      fromX: '-1.2%',
      toX: '1.2%',
      fromY: '0.6%',
      toY: '-0.8%',
      durationSec: 32,
    },
  },
  {
    id: 'stacks',
    name: '大書架回廊',
    subtitle: '天井までそびえるウォールナット書架と真鍮のスライド梯子が連なる蔵書空間',
    file: './assets/scene_stacks.jpg',
    recommendedState: 'search',
    overlayGradient:
      'linear-gradient(180deg, rgba(253, 247, 237, 0.36) 0%, rgba(248, 238, 222, 0.20) 50%, rgba(243, 231, 212, 0.40) 100%)',
    ambientColor: '#ad7624',
    kenBurns: {
      fromScale: 1.07,
      toScale: 1.14,
      fromX: '0.8%',
      toX: '-1.0%',
      fromY: '0.4%',
      toY: '-0.6%',
      durationSec: 30,
    },
  },
  {
    id: 'reading',
    name: '静謐な閲覧室',
    subtitle: 'エメラルドグリーンのバンカーズランプと木漏れ日が灯るクラシック読書席',
    file: './assets/scene_reading_room.jpg',
    recommendedState: 'detail',
    overlayGradient:
      'linear-gradient(125deg, rgba(250, 248, 241, 0.36) 0%, rgba(246, 241, 230, 0.18) 52%, rgba(240, 235, 222, 0.40) 100%)',
    ambientColor: '#287e59',
    kenBurns: {
      fromScale: 1.06,
      toScale: 1.12,
      fromX: '-1.0%',
      toX: '0.9%',
      fromY: '-0.5%',
      toY: '0.7%',
      durationSec: 34,
    },
  },
  {
    id: 'constellation',
    name: '円形ドーム特別書庫',
    subtitle: '深い藍色の天窓と琥珀色の灯りが知の相関図を浮かび上がらせるロタンダ書庫',
    file: './assets/scene_archive_constellation.jpg',
    recommendedState: 'graph',
    overlayGradient:
      'radial-gradient(circle at 50% 45%, rgba(252, 245, 232, 0.24) 0%, rgba(242, 232, 214, 0.36) 62%, rgba(230, 216, 194, 0.48) 100%)',
    ambientColor: '#b8822e',
    kenBurns: {
      fromScale: 1.07,
      toScale: 1.13,
      fromX: '0.0%',
      toX: '0.0%',
      fromY: '0.9%',
      toY: '-0.9%',
      durationSec: 36,
    },
  },
  {
    id: 'evening',
    name: '夜間アトリウム',
    subtitle: 'トワイライトブルーのガラス屋根と黄金色の書架ライトが調和する静かな夜館',
    file: './assets/scene_evening_atrium.jpg',
    recommendedState: 'ambient',
    overlayGradient:
      'linear-gradient(160deg, rgba(24, 32, 52, 0.42) 0%, rgba(36, 30, 28, 0.30) 50%, rgba(18, 22, 36, 0.48) 100%)',
    ambientColor: '#d8a85c',
    kenBurns: {
      fromScale: 1.06,
      toScale: 1.12,
      fromX: '1.1%',
      toX: '-1.1%',
      fromY: '-0.6%',
      toY: '0.6%',
      durationSec: 38,
    },
  },
];

const SHORT_LABELS = {
  entrance: 'エントランス',
  stacks: '書架回廊',
  reading: '閲覧室',
  constellation: '特別書庫',
  evening: '夜間空間',
};

export class SceneController {
  constructor() {
    this.scenes = [...FALLBACK_SCENES];
    this.sceneMap = new Map(this.scenes.map((s) => [s.id, s]));
    this.currentSceneId = 'entrance';
    this.previousAutoSceneId = 'entrance';
    this.nightModeLocked = false;
    this.spatialView = false;
    this.activeLayerKey = 'a';
    this.transitionSeq = 0;

    this.prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.motionPaused = this.prefersReducedMotion;

    this.layerA = document.getElementById('scene-layer-a');
    this.layerB = document.getElementById('scene-layer-b');
    this.imgA = document.getElementById('scene-img-a');
    this.imgB = document.getElementById('scene-img-b');
    this.parallaxEl = document.getElementById('scene-parallax');
    this.scrimEl = document.getElementById('scene-scrim');
    this.dustCanvas = document.getElementById('ambient-dust');

    this.footerNameEl = document.getElementById('footer-scene-name');
    this.footerSubtitleEl = document.getElementById('footer-scene-subtitle');
    this.footerPillsEl = document.getElementById('footer-scene-pills');

    this.spatialHudEl = document.getElementById('spatial-hud');
    this.spatialTitleEl = document.getElementById('spatial-scene-title');
    this.spatialSubtitleEl = document.getElementById('spatial-scene-subtitle');
    this.spatialPillsEl = document.getElementById('spatial-scene-pills');

    this.motionBtnEl = document.getElementById('btn-toggle-motion');
    this.nightBtnEl = document.getElementById('btn-night-mode');

    this.dustCtx = this.dustCanvas ? this.dustCanvas.getContext('2d') : null;
    this.dustParticles = [];
    this.dustRafId = null;
    this.dustColor = '#d8a85c';
    this.preloaded = new Set(['./assets/scene_entrance.jpg']);
  }

  async init() {
    await this.loadManifest();
    this.renderScenePills();
    this.applyMotionState();
    this.setupParallax();
    this.setupDustMotes();
    this.setupKeyboardExit();

    const initial = this.sceneMap.get('entrance') || this.scenes[0];
    if (initial) {
      this.applySceneVisualMeta(initial);
      this.applyKenBurnsVars(this.imgA, initial.kenBurns);
      if (this.imgA && initial.file) {
        this.imgA.src = initial.file;
      }
      this.currentSceneId = initial.id;
      this.syncActivePills();
    }

    // Gently warm remaining scene images in idle time
    const warmImages = () => {
      for (const scene of this.scenes) {
        if (!this.preloaded.has(scene.file)) {
          const img = new Image();
          img.decoding = 'async';
          img.src = scene.file;
          this.preloaded.add(scene.file);
        }
      }
    };
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(warmImages, { timeout: 2500 });
    } else {
      window.setTimeout(warmImages, 1200);
    }
  }

  async loadManifest() {
    try {
      const res = await fetch('./assets/manifest.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const manifest = await res.json();
      if (Array.isArray(manifest?.scenes) && manifest.scenes.length > 0) {
        this.scenes = manifest.scenes.map((s) => ({
          ...s,
          file:
            typeof s.file === 'string' && s.file.startsWith('/assets/')
              ? `.${s.file}`
              : s.file,
        }));
        this.sceneMap = new Map(this.scenes.map((s) => [s.id, s]));
      }
    } catch {
      // Retain built-in fallback scene configuration
    }
  }

  applyKenBurnsVars(imgEl, kb = {}) {
    if (!imgEl) return;
    imgEl.style.setProperty('--kb-from-scale', String(kb.fromScale ?? 1.06));
    imgEl.style.setProperty('--kb-to-scale', String(kb.toScale ?? 1.13));
    imgEl.style.setProperty('--kb-from-x', String(kb.fromX ?? '-1%'));
    imgEl.style.setProperty('--kb-to-x', String(kb.toX ?? '1%'));
    imgEl.style.setProperty('--kb-from-y', String(kb.fromY ?? '0.5%'));
    imgEl.style.setProperty('--kb-to-y', String(kb.toY ?? '-0.5%'));
    imgEl.style.setProperty('--kb-duration', `${Number(kb.durationSec) || 32}s`);
  }

  applySceneVisualMeta(scene) {
    document.body.dataset.scene = scene.id;
    if (scene.overlayGradient) {
      document.documentElement.style.setProperty('--scene-overlay', scene.overlayGradient);
    }
    if (scene.ambientColor) {
      document.documentElement.style.setProperty('--scene-accent', scene.ambientColor);
      this.dustColor = scene.ambientColor;
    }
    if (this.footerNameEl) this.footerNameEl.textContent = scene.name;
    if (this.footerSubtitleEl) this.footerSubtitleEl.textContent = scene.subtitle;
    if (this.spatialTitleEl) this.spatialTitleEl.textContent = scene.name;
    if (this.spatialSubtitleEl) this.spatialSubtitleEl.textContent = scene.subtitle;
  }

  setAutoScene(sceneId) {
    this.previousAutoSceneId = sceneId;
    if (this.nightModeLocked) return;
    this.setScene(sceneId, { manual: false });
  }

  setScene(sceneId, { manual = true } = {}) {
    const target = this.sceneMap.get(sceneId);
    if (!target) return;

    if (manual) {
      this.nightModeLocked = sceneId === 'evening';
      if (this.nightBtnEl) {
        this.nightBtnEl.setAttribute('aria-pressed', String(this.nightModeLocked));
      }
    }

    if (target.id === this.currentSceneId) {
      this.applySceneVisualMeta(target);
      this.syncActivePills();
      return;
    }

    const seq = ++this.transitionSeq;
    const nextKey = this.activeLayerKey === 'a' ? 'b' : 'a';
    const nextLayer = nextKey === 'a' ? this.layerA : this.layerB;
    const prevLayer = this.activeLayerKey === 'a' ? this.layerA : this.layerB;
    const nextImg = nextKey === 'a' ? this.imgA : this.imgB;

    const commitSwap = () => {
      if (seq !== this.transitionSeq) return;
      this.applyKenBurnsVars(nextImg, target.kenBurns);
      if (nextImg) nextImg.src = target.file;
      if (nextLayer) nextLayer.classList.add('is-active');
      if (prevLayer) prevLayer.classList.remove('is-active');
      this.activeLayerKey = nextKey;
      this.currentSceneId = target.id;
      this.applySceneVisualMeta(target);
      this.syncActivePills();
    };

    if (this.preloaded.has(target.file)) {
      commitSwap();
      return;
    }

    const loader = new Image();
    loader.onload = () => {
      this.preloaded.add(target.file);
      commitSwap();
    };
    loader.onerror = () => {
      commitSwap();
    };
    loader.src = target.file;
  }

  toggleNightMode() {
    if (this.nightModeLocked) {
      this.nightModeLocked = false;
      if (this.nightBtnEl) this.nightBtnEl.setAttribute('aria-pressed', 'false');
      this.setScene(this.previousAutoSceneId || 'entrance', { manual: false });
    } else {
      this.nightModeLocked = true;
      if (this.nightBtnEl) this.nightBtnEl.setAttribute('aria-pressed', 'true');
      this.setScene('evening', { manual: true });
    }
    return this.nightModeLocked;
  }

  setSpatialView(enabled) {
    this.spatialView = Boolean(enabled);
    document.body.dataset.spatialView = String(this.spatialView);
    if (this.spatialHudEl) {
      this.spatialHudEl.hidden = !this.spatialView;
    }
    if (this.spatialView) {
      document.getElementById('btn-exit-spatial')?.focus();
    } else {
      document.getElementById('btn-spatial-view')?.focus();
    }
  }

  toggleMotion() {
    this.motionPaused = !this.motionPaused;
    this.applyMotionState();
    return this.motionPaused;
  }

  applyMotionState() {
    document.body.dataset.motionPaused = String(this.motionPaused);
    if (this.motionBtnEl) {
      this.motionBtnEl.textContent = this.motionPaused ? '背景モーション再開' : '背景モーション停止';
    }
    if (this.motionPaused) {
      if (this.parallaxEl) {
        this.parallaxEl.style.setProperty('--parallax-x', '0px');
        this.parallaxEl.style.setProperty('--parallax-y', '0px');
      }
      this.stopDustLoop();
    } else {
      this.startDustLoop();
    }
  }

  renderScenePills() {
    const containers = [this.footerPillsEl, this.spatialPillsEl].filter(Boolean);
    for (const container of containers) {
      container.replaceChildren();
      for (const scene of this.scenes) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'scene-pill';
        btn.dataset.sceneTarget = scene.id;
        btn.textContent = SHORT_LABELS[scene.id] || scene.name;
        btn.title = `${scene.name} — ${scene.subtitle}`;
        btn.addEventListener('click', () => {
          this.setScene(scene.id, { manual: true });
        });
        container.appendChild(btn);
      }
    }
    this.syncActivePills();
  }

  syncActivePills() {
    document.querySelectorAll('.scene-pill[data-scene-target]').forEach((btn) => {
      const active = btn.dataset.sceneTarget === this.currentSceneId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  setupParallax() {
    if (!this.parallaxEl) return;
    let rafPending = false;
    let targetX = 0;
    let targetY = 0;

    window.addEventListener(
      'pointermove',
      (e) => {
        if (this.motionPaused || this.prefersReducedMotion) return;
        const nx = e.clientX / Math.max(window.innerWidth, 1) - 0.5;
        const ny = e.clientY / Math.max(window.innerHeight, 1) - 0.5;
        targetX = Math.round(-nx * 24 * 10) / 10;
        targetY = Math.round(-ny * 16 * 10) / 10;

        if (!rafPending) {
          rafPending = true;
          window.requestAnimationFrame(() => {
            rafPending = false;
            if (this.motionPaused) return;
            this.parallaxEl.style.setProperty('--parallax-x', `${targetX}px`);
            this.parallaxEl.style.setProperty('--parallax-y', `${targetY}px`);
          });
        }
      },
      { passive: true }
    );

    document.addEventListener('mouseleave', () => {
      this.parallaxEl.style.setProperty('--parallax-x', '0px');
      this.parallaxEl.style.setProperty('--parallax-y', '0px');
    });

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    mq.addEventListener('change', (ev) => {
      this.prefersReducedMotion = ev.matches;
      this.motionPaused = ev.matches;
      this.applyMotionState();
    });
  }

  setupKeyboardExit() {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.spatialView) {
        this.setSpatialView(false);
      }
    });
  }

  setupDustMotes() {
    if (!this.dustCanvas || !this.dustCtx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.dustCanvas.width = Math.floor(w * dpr);
      this.dustCanvas.height = Math.floor(h * dpr);
      this.dustCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = w < 720 ? 22 : 42;
      this.dustParticles = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.7 + Math.random() * 1.9,
        vx: (Math.random() - 0.5) * 0.18,
        vy: -0.06 - Math.random() * 0.16,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.14 + Math.random() * 0.34,
      }));
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stopDustLoop();
      } else if (!this.motionPaused) {
        this.startDustLoop();
      }
    });

    if (!this.motionPaused) {
      this.startDustLoop();
    }
  }

  startDustLoop() {
    if (!this.dustCtx || this.dustRafId !== null || document.hidden) return;
    const renderFrame = (ts) => {
      if (this.motionPaused || document.hidden) {
        this.dustRafId = null;
        return;
      }
      const w = window.innerWidth;
      const h = window.innerHeight;
      const ctx = this.dustCtx;
      ctx.clearRect(0, 0, w, h);

      for (const p of this.dustParticles) {
        p.x += p.vx + Math.sin(ts * 0.0004 + p.phase) * 0.08;
        p.y += p.vy;
        if (p.y < -10) {
          p.y = h + 10;
          p.x = Math.random() * w;
        }
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;

        const twinkle = 0.65 + 0.35 * Math.sin(ts * 0.0012 + p.phase);
        ctx.globalAlpha = p.alpha * twinkle;
        ctx.fillStyle = this.dustColor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      this.dustRafId = window.requestAnimationFrame(renderFrame);
    };
    this.dustRafId = window.requestAnimationFrame(renderFrame);
  }

  stopDustLoop() {
    if (this.dustRafId !== null) {
      window.cancelAnimationFrame(this.dustRafId);
      this.dustRafId = null;
    }
    if (this.dustCtx && this.dustCanvas) {
      this.dustCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }
}
