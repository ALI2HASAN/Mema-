const TARGET_MUSIC_VOLUME = 0.24;
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const dom = {
  bgMusic: document.getElementById("bgMusic"),
  envelopeStage: document.getElementById("envelopeStage"),
  waxSealBtn: document.getElementById("waxSealBtn"),
  sheetStage: document.getElementById("sheetStage"),
  rosePage: document.getElementById("rosePage"),
  openRoseBtn: document.getElementById("openRoseBtn"),
  closeRoseBtn: document.getElementById("closeRoseBtn"),
  candleFxCanvas: document.getElementById("candleFxCanvas"),
  candleHalo: document.getElementById("candleHalo"),
  candleWaxGlow: document.getElementById("candleWaxGlow"),
  wishHint: document.getElementById("wishHint"),
  roseTouchBtn: document.getElementById("roseTouchBtn"),
  roseSecret: document.getElementById("roseSecret")
};

/* Background Music */
const MusicController = {
  started: false,
  fadeTimer: null,

  cancelFade() {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  },

  fadeTo(targetVolume, durationMs) {
    if (!dom.bgMusic) return;
    this.cancelFade();
    const steps = Math.max(1, Math.floor(durationMs / 60));
    const startVol = dom.bgMusic.volume;
    const delta = targetVolume - startVol;
    let step = 0;

    this.fadeTimer = window.setInterval(() => {
      step += 1;
      const ratio = Math.min(step / steps, 1);
      dom.bgMusic.volume = Math.max(0, Math.min(1, startVol + delta * ratio));
      if (ratio >= 1) {
        this.cancelFade();
      }
    }, 60);
  },

  start() {
    if (this.started || !dom.bgMusic) return;
    this.started = true;
    dom.bgMusic.volume = 0;
    dom.bgMusic.play().then(() => {
      this.fadeTo(TARGET_MUSIC_VOLUME, 1400);
    }).catch(() => {});
  }
};

/* Realistic Procedural Candle Flame & Soft Mist Smoke Engine */
const CandleFX = {
  canvas: dom.candleFxCanvas,
  ctx: dom.candleFxCanvas ? dom.candleFxCanvas.getContext("2d") : null,
  smokeSprites: null,
  width: 0,
  height: 0,
  dpr: 1,
  rafId: null,
  lastTime: 0,
  elapsed: 0,
  state: "lit",
  stateTime: 0,
  blowDir: 1,
  gustTarget: 0,
  gustTimer: 1.9,
  springX: 0,
  springV: 0,
  emberFlareSeed: 0,
  smokeEmitAccum: 0,
  smokeStopTime: 1.25,
  transitionDelay: 2.38,
  smokePuffs: [],
  detachedSpark: null,
  onExtinguished: null,
  transitionFired: false,

  clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  },

  smoothstep(e0, e1, x) {
    const t = this.clamp((x - e0) / (e1 - e0 || 1), 0, 1);
    return t * t * (3 - 2 * t);
  },

  hash(n) {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
  },

  smoothNoise(x) {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return this.hash(i) * (1 - u) + this.hash(i + 1) * u;
  },

  fbm(t) {
    return (
      (this.smoothNoise(t * 1.9) - 0.5) * 0.52 +
      (this.smoothNoise(t * 4.7 + 13.7) - 0.5) * 0.30 +
      (this.smoothNoise(t * 10.3 + 29.1) - 0.5) * 0.18
    );
  },

  bakeMistSprite(variant) {
    const size = 64;
    const half = size * 0.5;
    const off = document.createElement("canvas");
    off.width = size;
    off.height = size;
    const octx = off.getContext("2d");
    if (!octx) return off;

    const lobes = variant === 0
      ? [
          { x: 0.00, y: 0.00, r: 0.92, a: 0.30 },
          { x: -0.26, y: -0.06, r: 0.64, a: 0.22 },
          { x: 0.28, y: -0.04, r: 0.60, a: 0.20 },
          { x: -0.10, y: 0.16, r: 0.54, a: 0.14 },
          { x: 0.16, y: 0.14, r: 0.50, a: 0.14 }
        ]
      : [
          { x: 0.02, y: -0.02, r: 0.90, a: 0.28 },
          { x: -0.30, y: 0.04, r: 0.62, a: 0.20 },
          { x: 0.24, y: -0.10, r: 0.58, a: 0.20 },
          { x: 0.06, y: 0.16, r: 0.54, a: 0.14 },
          { x: -0.14, y: -0.18, r: 0.52, a: 0.14 }
        ];

    const img = octx.createImageData(size, size);
    const data = img.data;
    const rawAlpha = new Float32Array(size * size);
    let maxAlpha = 0.0001;

    for (let py = 0; py < size; py += 1) {
      const ny = (py + 0.5 - half) / half;
      for (let px = 0; px < size; px += 1) {
        const nx = (px + 0.5 - half) / half;
        const r2 = nx * nx + ny * ny;
        if (r2 >= 1) continue;

        let alpha = 0;
        for (let i = 0; i < lobes.length; i += 1) {
          const l = lobes[i];
          const dx = (nx - l.x) / l.r;
          const dy = (ny - l.y) / l.r;
          const d2 = dx * dx + dy * dy;
          if (d2 < 1) {
            const w = l.a * Math.pow(1 - d2, 2.6);
            alpha = 1 - (1 - alpha) * (1 - w);
          }
        }

        const edgeMask = Math.pow(Math.max(0, 1 - r2), 1.35);
        const val = alpha * edgeMask;
        rawAlpha[py * size + px] = val;
        if (val > maxAlpha) maxAlpha = val;
      }
    }

    const norm = 0.72 / maxAlpha;
    for (let i = 0; i < size * size; i += 1) {
      const idx = i * 4;
      data[idx] = 92;
      data[idx + 1] = 94;
      data[idx + 2] = 99;
      data[idx + 3] = Math.round(rawAlpha[i] * norm * 255);
    }

    octx.putImageData(img, 0, 0);
    return off;
  },

  initSmokeSprites() {
    if (this.smokeSprites) return;
    this.smokeSprites = [this.bakeMistSprite(0), this.bakeMistSprite(1)];
  },

  getMetrics() {
    const spriteSize = this.width / 1.6;
    return {
      spriteSize,
      scale: spriteSize / 138,
      wickTipX: this.width * 0.4988,
      wickTipY: this.height * 0.9271,
      baseX: this.width * 0.5,
      baseY: this.height * 0.9415,
      baseH: spriteSize * 0.165,
      baseW: spriteSize * 0.041
    };
  },

  resize() {
    if (!this.canvas || !this.ctx) return false;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    return true;
  },

  setAmbientGlow(intensity, swayX) {
    if (dom.candleHalo) {
      const clamped = this.clamp(intensity, 0, 1.2);
      dom.candleHalo.style.opacity = (clamped * 0.94).toFixed(3);
      dom.candleHalo.style.transform = `translate(calc(-50% + ${(swayX * 0.42).toFixed(1)}px), -50%) scale(${(0.86 + clamped * 0.17).toFixed(3)})`;
    }
    if (dom.candleWaxGlow) {
      const clamped = this.clamp(intensity, 0, 1.2);
      dom.candleWaxGlow.style.opacity = (clamped * 0.92).toFixed(3);
    }
  },

  activate({ relight = false } = {}) {
    if (!this.canvas || !this.ctx) return;
    this.initSmokeSprites();
    this.smokePuffs = [];
    this.detachedSpark = null;
    this.smokeEmitAccum = 0;
    this.onExtinguished = null;
    this.transitionFired = false;
    this.stateTime = 0;
    this.gustTarget = 0;
    this.springX = 0;
    this.springV = 0;
    this.state = relight && !prefersReducedMotion ? "relighting" : "lit";

    if (dom.openRoseBtn) {
      dom.openRoseBtn.disabled = false;
    }
    if (dom.wishHint) {
      dom.wishHint.classList.remove("is-hidden");
    }

    this.resize();
    if (prefersReducedMotion) {
      this.renderFrame(0.016);
      return;
    }

    if (this.rafId === null) {
      this.lastTime = performance.now();
      this.rafId = window.requestAnimationFrame((now) => this.loop(now));
    }
  },

  stop() {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.smokePuffs = [];
    this.detachedSpark = null;
    if (this.ctx) {
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
  },

  extinguish(callback) {
    if (this.state !== "lit" && this.state !== "relighting") return;
    if (prefersReducedMotion) {
      this.state = "out";
      this.setAmbientGlow(0, 0);
      if (this.ctx) this.ctx.clearRect(0, 0, this.width, this.height);
      if (callback) callback();
      return;
    }

    this.state = "blowing";
    this.stateTime = 0;
    this.blowDir = Math.random() > 0.5 ? 1 : -1;
    this.emberFlareSeed = Math.random() * 100;
    this.onExtinguished = callback || null;
    this.transitionFired = false;
    this.smokePuffs = [];
    this.detachedSpark = null;
    this.smokeEmitAccum = 0;
  },

  /* Flame Geometry Helpers */
  sampleFlameContour(baseX, baseY, h, maxHalfW, bend, waveAmp, waveFreq, widthScale, steps, sMin, sMax) {
    const left = [];
    const right = [];
    const span = sMax - sMin;

    for (let i = 0; i <= steps; i += 1) {
      const f = i / steps;
      const s = sMin + span * f;
      const y = baseY - h * s;

      /* Buoyancy-driven teardrop normalized to peak ~0.274 height */
      const rawProfile = Math.pow(this.clamp(s, 0, 1), 0.50) * Math.pow(this.clamp(1 - s, 0, 1), 1.32);
      const normProfile = rawProfile / 0.343;
      const breathe = 1 + Math.sin(this.elapsed * 10.6 - s * 5.2) * 0.055 * s;
      const hw = maxHalfW * normProfile * widthScale * breathe;

      /* Travelling upward wave + anchored flexible lean */
      const flex = Math.pow(s, 1.48);
      const travelWave =
        Math.sin(this.elapsed * waveFreq - s * 4.5) * waveAmp * Math.pow(s, 1.25) +
        Math.sin(this.elapsed * (waveFreq * 1.65) - s * 7.1 + 1.4) * (waveAmp * 0.32) * Math.pow(s, 1.6);
      const cx = baseX + bend * flex + travelWave;

      left.push({ x: cx - hw, y });
      right.push({ x: cx + hw, y });
    }

    return { left, right };
  },

  traceClosedContour(ctx, left, right) {
    if (left.length < 3 || right.length < 3) return;
    ctx.beginPath();
    ctx.moveTo((left[0].x + right[0].x) * 0.5, (left[0].y + right[0].y) * 0.5);

    for (let i = 0; i < left.length - 1; i += 1) {
      const mx = (left[i].x + left[i + 1].x) * 0.5;
      const my = (left[i].y + left[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(left[i].x, left[i].y, mx, my);
    }

    const last = left.length - 1;
    const tipX = (left[last].x + right[last].x) * 0.5;
    const tipY = (left[last].y + right[last].y) * 0.5;
    ctx.quadraticCurveTo(left[last].x, left[last].y, tipX, tipY);
    ctx.quadraticCurveTo(right[last].x, right[last].y, (right[last].x + right[last - 1].x) * 0.5, (right[last].y + right[last - 1].y) * 0.5);

    for (let i = right.length - 1; i > 0; i -= 1) {
      const mx = (right[i].x + right[i - 1].x) * 0.5;
      const my = (right[i].y + right[i - 1].y) * 0.5;
      ctx.quadraticCurveTo(right[i].x, right[i].y, mx, my);
    }

    ctx.closePath();
  },

  drawFlame(scale, bend, hFactor, flicker, widthFactor, waveAmp, waveFreq, basePinch) {
    if (scale <= 0.02) return;
    const ctx = this.ctx;
    const m = this.getMetrics();
    const h = Math.max(2, m.baseH * 1.12 * scale * hFactor);
    const maxHalfW = Math.max(0.8, h * 0.155 * widthFactor * (0.85 + 0.15 * scale));
    const baseLift = basePinch * h * 0.14;
    const by = m.baseY - baseLift;
    const effH = Math.max(1.8, h - baseLift);
    const topX = m.baseX + bend + Math.sin(this.elapsed * waveFreq - 4.5) * waveAmp;
    const topY = by - effH;
    const midX = m.baseX + bend * 0.34;
    const midY = by - effH * 0.42;

    ctx.save();

    /* Layer 1: Warm ambient light scatter halo */
    const haloR = Math.max(8, effH * 1.18);
    const halo = ctx.createRadialGradient(midX, midY, 0, midX, midY, haloR);
    halo.addColorStop(0, `rgba(226, 122, 24, ${(0.24 * flicker * scale).toFixed(3)})`);
    halo.addColorStop(0.45, `rgba(232, 158, 56, ${(0.10 * flicker * scale).toFixed(3)})`);
    halo.addColorStop(1, "rgba(232, 158, 56, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(midX, midY, haloR, 0, Math.PI * 2);
    ctx.fill();

    /* Subtle soot-amber plume haze when bending hard in a draft */
    if (Math.abs(bend) > 3.2 * m.scale) {
      const sootLen = Math.min(12 * m.scale, Math.abs(bend) * 0.72);
      const sootDir = bend >= 0 ? 1 : -1;
      const sx = topX + sootDir * sootLen * 0.65;
      const sy = topY - sootLen * 0.9;
      const sg = ctx.createLinearGradient(topX, topY + effH * 0.08, sx, sy);
      sg.addColorStop(0, `rgba(148, 72, 24, ${(0.22 * scale).toFixed(3)})`);
      sg.addColorStop(0.48, `rgba(92, 62, 42, ${(0.10 * scale).toFixed(3)})`);
      sg.addColorStop(1, "rgba(92, 62, 42, 0)");
      ctx.strokeStyle = sg;
      ctx.lineWidth = Math.max(1.2, maxHalfW * 0.78);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(topX, topY + effH * 0.08);
      ctx.quadraticCurveTo(topX + sootDir * sootLen * 0.25, topY - sootLen * 0.35, sx, sy);
      ctx.stroke();
    }

    /* Layer 2: Soft feathered burnt-amber outer fringe */
    const outerBloomA = this.sampleFlameContour(m.baseX, by, effH * 1.08, maxHalfW, bend, waveAmp, waveFreq, 1.32, 16, 0, 1);
    this.traceClosedContour(ctx, outerBloomA.left, outerBloomA.right);
    const bloomGradA = ctx.createLinearGradient(m.baseX, by, topX, topY - effH * 0.08);
    bloomGradA.addColorStop(0, `rgba(148, 52, 14, ${(0.10 * scale).toFixed(3)})`);
    bloomGradA.addColorStop(0.28, `rgba(218, 92, 16, ${(0.22 * flicker * scale).toFixed(3)})`);
    bloomGradA.addColorStop(0.68, `rgba(232, 134, 24, ${(0.18 * flicker * scale).toFixed(3)})`);
    bloomGradA.addColorStop(1, "rgba(182, 56, 12, 0)");
    ctx.fillStyle = bloomGradA;
    ctx.fill();

    const outerBloomB = this.sampleFlameContour(m.baseX, by, effH * 1.03, maxHalfW, bend, waveAmp, waveFreq, 1.14, 18, 0, 1);
    this.traceClosedContour(ctx, outerBloomB.left, outerBloomB.right);
    const bloomGradB = ctx.createLinearGradient(m.baseX, by, topX, topY);
    bloomGradB.addColorStop(0, `rgba(128, 48, 12, ${(0.14 * scale).toFixed(3)})`);
    bloomGradB.addColorStop(0.22, `rgba(208, 76, 12, ${(0.34 * flicker * scale).toFixed(3)})`);
    bloomGradB.addColorStop(0.60, `rgba(240, 138, 22, ${(0.32 * flicker * scale).toFixed(3)})`);
    bloomGradB.addColorStop(0.90, `rgba(196, 68, 10, ${(0.18 * scale).toFixed(3)})`);
    bloomGradB.addColorStop(1, "rgba(172, 48, 10, 0)");
    ctx.fillStyle = bloomGradB;
    ctx.fill();

    /* Layer 3: Main luminous amber-orange mantle */
    const mantle = this.sampleFlameContour(m.baseX, by, effH, maxHalfW, bend, waveAmp, waveFreq, 1.0, 20, 0, 1);
    this.traceClosedContour(ctx, mantle.left, mantle.right);
    const mantleGrad = ctx.createLinearGradient(m.baseX, by, topX, topY);
    mantleGrad.addColorStop(0, `rgba(42, 72, 168, ${(0.58 * scale).toFixed(3)})`);
    mantleGrad.addColorStop(0.11, `rgba(196, 74, 12, ${(0.88 * scale).toFixed(3)})`);
    mantleGrad.addColorStop(0.28, `rgba(240, 124, 18, ${(0.95 * scale).toFixed(3)})`);
    mantleGrad.addColorStop(0.56, `rgba(255, 192, 56, ${(0.96 * scale).toFixed(3)})`);
    mantleGrad.addColorStop(0.82, `rgba(238, 132, 24, ${(0.84 * scale).toFixed(3)})`);
    mantleGrad.addColorStop(0.96, `rgba(192, 66, 10, ${(0.36 * scale).toFixed(3)})`);
    mantleGrad.addColorStop(1, "rgba(170, 50, 10, 0)");
    ctx.fillStyle = mantleGrad;
    ctx.fill();

    /* Layer 4: Cobalt-cerulean blue combustion cup hugging lower flanks only */
    const blueCup = this.sampleFlameContour(m.baseX, by + 0.3 * m.scale, effH, maxHalfW, bend * 0.55, waveAmp * 0.25, waveFreq, 1.02, 10, 0, 0.30);
    ctx.beginPath();
    ctx.moveTo(blueCup.left[0].x, blueCup.left[0].y);
    for (let i = 1; i < blueCup.left.length; i += 1) {
      ctx.lineTo(blueCup.left[i].x, blueCup.left[i].y);
    }
    const topCupIdx = blueCup.left.length - 1;
    const cupDipY = by - effH * 0.14;
    ctx.quadraticCurveTo(
      (blueCup.left[topCupIdx].x + blueCup.right[topCupIdx].x) * 0.5,
      cupDipY,
      blueCup.right[topCupIdx].x,
      blueCup.right[topCupIdx].y
    );
    for (let i = blueCup.right.length - 2; i >= 0; i -= 1) {
      ctx.lineTo(blueCup.right[i].x, blueCup.right[i].y);
    }
    ctx.closePath();

    const cupGrad = ctx.createLinearGradient(m.baseX, by + 0.4 * m.scale, m.baseX, by - effH * 0.30);
    cupGrad.addColorStop(0, `rgba(22, 54, 152, ${(0.80 * scale).toFixed(3)})`);
    cupGrad.addColorStop(0.45, `rgba(42, 98, 212, ${(0.56 * scale).toFixed(3)})`);
    cupGrad.addColorStop(0.85, `rgba(88, 156, 232, ${(0.18 * scale).toFixed(3)})`);
    cupGrad.addColorStop(1, "rgba(88, 156, 232, 0)");
    ctx.fillStyle = cupGrad;
    ctx.fill();

    /* Subtle dark non-luminous fuel-vapor zone directly above the wick */
    const darkCone = this.sampleFlameContour(m.baseX + bend * 0.04, m.wickTipY + 1.0 * m.scale, effH, maxHalfW, bend * 0.35, waveAmp * 0.18, waveFreq, 0.44, 10, 0.02, 0.34);
    this.traceClosedContour(ctx, darkCone.left, darkCone.right);
    const darkGrad = ctx.createLinearGradient(m.baseX, m.wickTipY + 1.0 * m.scale, m.baseX, m.wickTipY - effH * 0.32);
    darkGrad.addColorStop(0, `rgba(38, 24, 16, ${(0.56 * scale).toFixed(3)})`);
    darkGrad.addColorStop(0.55, `rgba(64, 38, 22, ${(0.34 * scale).toFixed(3)})`);
    darkGrad.addColorStop(1, "rgba(92, 56, 24, 0)");
    ctx.fillStyle = darkGrad;
    ctx.fill();

    /* Layer 5: Luminous pale-gold inner mantle (soft feathered) */
    const innerSoft = this.sampleFlameContour(m.baseX, by, effH, maxHalfW, bend, waveAmp * 0.85, waveFreq, 0.78, 16, 0.16, 0.84);
    this.traceClosedContour(ctx, innerSoft.left, innerSoft.right);
    const innerSoftGrad = ctx.createLinearGradient(m.baseX, by - effH * 0.16, m.baseX + bend * 0.78, by - effH * 0.84);
    innerSoftGrad.addColorStop(0, "rgba(255, 228, 118, 0)");
    innerSoftGrad.addColorStop(0.32, `rgba(255, 242, 168, ${(0.76 * flicker * scale).toFixed(3)})`);
    innerSoftGrad.addColorStop(0.72, `rgba(255, 236, 148, ${(0.62 * flicker * scale).toFixed(3)})`);
    innerSoftGrad.addColorStop(1, "rgba(255, 198, 72, 0)");
    ctx.fillStyle = innerSoftGrad;
    ctx.fill();

    /* Layer 6: Incandescent white-cream core */
    const core = this.sampleFlameContour(m.baseX, by, effH, maxHalfW, bend * 0.86, waveAmp * 0.55, waveFreq, 0.48, 14, 0.24, 0.68);
    this.traceClosedContour(ctx, core.left, core.right);
    const coreGrad = ctx.createLinearGradient(m.baseX, by - effH * 0.24, m.baseX + bend * 0.6, by - effH * 0.68);
    coreGrad.addColorStop(0, "rgba(255, 252, 226, 0)");
    coreGrad.addColorStop(0.38, `rgba(255, 254, 246, ${(0.95 * Math.min(1, scale * 1.1)).toFixed(3)})`);
    coreGrad.addColorStop(0.75, `rgba(255, 248, 206, ${(0.64 * Math.min(1, scale * 1.05)).toFixed(3)})`);
    coreGrad.addColorStop(1, "rgba(255, 236, 152, 0)");
    ctx.fillStyle = coreGrad;
    ctx.fill();

    /* Tiny incandescent orange-red tip seated on the charred wick */
    const wickGlowR = Math.max(1.2, maxHalfW * 0.36);
    const wickGlow = ctx.createRadialGradient(m.wickTipX, m.wickTipY, 0, m.wickTipX, m.wickTipY, wickGlowR);
    wickGlow.addColorStop(0, `rgba(255, 186, 86, ${(0.88 * scale).toFixed(3)})`);
    wickGlow.addColorStop(0.45, `rgba(218, 74, 16, ${(0.52 * scale).toFixed(3)})`);
    wickGlow.addColorStop(1, "rgba(218, 74, 16, 0)");
    ctx.fillStyle = wickGlow;
    ctx.beginPath();
    ctx.arc(m.wickTipX, m.wickTipY, wickGlowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  },

  drawDetachedSpark(dt) {
    const sp = this.detachedSpark;
    if (!sp) return;
    sp.age += dt;
    if (sp.age >= sp.maxAge) {
      this.detachedSpark = null;
      return;
    }
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vy -= 18 * dt;
    sp.vx *= 0.94;

    const life = sp.age / sp.maxAge;
    const alpha = Math.pow(1 - life, 1.6);
    const r = sp.r * (1 - life * 0.55);
    const ctx = this.ctx;
    ctx.save();
    const g = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, Math.max(0.8, r * 2.2));
    g.addColorStop(0, `rgba(255, 240, 174, ${(alpha * 0.92).toFixed(3)})`);
    g.addColorStop(0.38, `rgba(242, 118, 22, ${(alpha * 0.80).toFixed(3)})`);
    g.addColorStop(1, "rgba(186, 48, 12, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, Math.max(0.8, r * 2.4), Math.max(0.8, r * 1.4), sp.angle, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },

  drawEmber(heat) {
    if (heat <= 0.02) return;
    const ctx = this.ctx;
    const m = this.getMetrics();
    const r = (1.1 + heat * 1.7) * m.scale;

    ctx.save();
    const glow = ctx.createRadialGradient(m.wickTipX, m.wickTipY, 0, m.wickTipX, m.wickTipY, r * 2.6);
    glow.addColorStop(0, `rgba(255, 206, 124, ${(heat * 0.94).toFixed(3)})`);
    glow.addColorStop(0.28, `rgba(248, 86, 18, ${(heat * 0.86).toFixed(3)})`);
    glow.addColorStop(0.62, `rgba(168, 28, 8, ${(heat * 0.36).toFixed(3)})`);
    glow.addColorStop(1, "rgba(140, 18, 6, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(m.wickTipX, m.wickTipY, r * 2.6, 0, Math.PI * 2);
    ctx.fill();

    /* Bright incandescent coal dot shifting from amber to deep crimson as it cools */
    const redG = Math.round(62 + heat * 138);
    const redB = Math.round(14 + heat * 78);
    ctx.fillStyle = `rgba(255, ${redG}, ${redB}, ${(Math.min(1, heat * 1.2)).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(m.wickTipX, m.wickTipY, (0.65 + heat * 0.55) * m.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },

  /* Simple Wide Short-Range Dissipating Smoke Puff Engine */
  spawnSmokePuff(isInitial, spreadHint) {
    const m = this.getMetrics();
    const spread = spreadHint !== undefined ? spreadHint : (Math.random() * 2 - 1);

    if (isInitial) {
      this.smokePuffs.push({
        x: m.wickTipX + (this.blowDir * (Math.random() * 4) + spread * 4.5) * m.scale,
        y: m.wickTipY - (4.0 + Math.random() * 3.0) * m.scale,
        vx: (this.blowDir * (12 + Math.random() * 14) + spread * (32 + Math.random() * 26)) * m.scale,
        vy: -(36 + Math.random() * 18) * m.scale,
        r0: (5.0 + Math.random() * 2.8) * m.scale,
        r1: (28 + Math.random() * 13) * m.scale,
        sx: 1.38 + Math.random() * 0.34,
        sy: 0.60 + Math.random() * 0.16,
        age: 0,
        maxAge: 1.30 + Math.random() * 0.45,
        alpha: 0.085 + Math.random() * 0.045,
        rot: (Math.random() - 0.5) * 0.58,
        rotSpeed: (Math.random() - 0.5) * 0.36,
        variant: Math.random() < 0.5 ? 0 : 1,
        phase: Math.random() * Math.PI * 2
      });
      return;
    }

    this.smokePuffs.push({
      x: m.wickTipX + spread * 2.8 * m.scale,
      y: m.wickTipY - (3.0 + Math.random() * 2.2) * m.scale,
      vx: (this.blowDir * (3 + Math.random() * 10) + spread * (18 + Math.random() * 28)) * m.scale,
      vy: -(30 + Math.random() * 16) * m.scale,
      r0: (4.5 + Math.random() * 2.4) * m.scale,
      r1: (27 + Math.random() * 14) * m.scale,
      sx: 1.40 + Math.random() * 0.35,
      sy: 0.58 + Math.random() * 0.16,
      age: 0,
      maxAge: 1.10 + Math.random() * 0.45,
      alpha: 0.065 + Math.random() * 0.04,
      rot: (Math.random() - 0.5) * 0.58,
      rotSpeed: (Math.random() - 0.5) * 0.34,
      variant: Math.random() < 0.5 ? 0 : 1,
      phase: Math.random() * Math.PI * 2
    });
  },

  seedInitialSmoke() {
    this.smokePuffs = [];
    const count = 7;
    for (let i = 0; i < count; i += 1) {
      const fan = (i / (count - 1) - 0.5) * 2 + (Math.random() - 0.5) * 0.3;
      this.spawnSmokePuff(true, this.clamp(fan, -1, 1));
    }
  },

  emitSmoke(dt) {
    if (this.stateTime >= this.smokeStopTime) return;
    const rate = this.stateTime < 0.60
      ? 1
      : Math.max(0, 1 - (this.stateTime - 0.60) / (this.smokeStopTime - 0.60));
    const interval = 0.075 + (1 - rate) * 0.095;

    this.smokeEmitAccum += dt;
    while (this.smokeEmitAccum >= interval) {
      this.smokeEmitAccum -= interval;
      this.spawnSmokePuff(false);
    }
  },

  updateSmoke(dt) {
    const m = this.getMetrics();
    const dragX = Math.exp(-dt * 1.45);
    const dragY = Math.exp(-dt * 2.55);

    for (let i = this.smokePuffs.length - 1; i >= 0; i -= 1) {
      const p = this.smokePuffs[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.smokePuffs.splice(i, 1);
        continue;
      }

      const life = p.age / p.maxAge;
      p.vx *= dragX;
      p.vy *= dragY;
      const sway = Math.sin(this.stateTime * 1.4 + p.phase) * 4.0 * m.scale;
      p.x += (p.vx + sway) * dt;
      p.y += (p.vy - 9.0 * m.scale * (1 - life * 0.35)) * dt;
      p.rot += p.rotSpeed * dt;
    }
  },

  drawSmoke() {
    if (!this.smokeSprites || this.smokePuffs.length === 0) return;
    const ctx = this.ctx;
    const m = this.getMetrics();

    ctx.save();
    for (let i = 0; i < this.smokePuffs.length; i += 1) {
      const p = this.smokePuffs[i];
      const life = p.age / p.maxAge;
      const fadeIn = this.smoothstep(0, 0.16, life);
      const fadeOut = Math.pow(1 - this.smoothstep(0.18, 1.0, life), 1.45);
      const sideFade = this.smoothstep(4, 24 * m.scale, p.x) * this.smoothstep(this.width - 4, this.width - 24 * m.scale, p.x);
      const alpha = p.alpha * fadeIn * fadeOut * sideFade;
      if (alpha <= 0.004) continue;

      const ease = 1 - Math.pow(1 - life, 2.1);
      const r = p.r0 + (p.r1 - p.r0) * ease;
      const rx = r * p.sx;
      const ry = r * p.sy;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.drawImage(this.smokeSprites[p.variant], -rx, -ry, rx * 2, ry * 2);
      ctx.restore();
    }
    ctx.restore();
  },

  renderFrame(dt) {
    if (!this.ctx) return;
    if (this.width < 2 || this.height < 2) {
      if (!this.resize()) return;
    }

    const m = this.getMetrics();
    this.elapsed += dt;
    this.stateTime += dt;
    this.ctx.clearRect(0, 0, this.width, this.height);

    if (prefersReducedMotion && this.state === "lit") {
      this.drawFlame(1, 0, 1, 1, 1, 0, 6, 0);
      this.setAmbientGlow(0.94, 0);
      return;
    }

    if (this.state === "lit" || this.state === "relighting") {
      this.gustTimer -= dt;
      if (this.gustTimer <= 0) {
        const strongDraft = Math.random() < 0.22;
        this.gustTarget = (Math.random() - 0.5) * (strongDraft ? 6.8 : 2.8) * m.scale;
        this.gustTimer = strongDraft ? (0.55 + Math.random() * 0.55) : (1.5 + Math.random() * 2.6);
      }

      /* Damped harmonic spring for natural air-current inertia */
      const noiseTarget = this.fbm(this.elapsed) * 3.8 * m.scale;
      const targetX = this.gustTarget + noiseTarget;
      const k = 28;
      const damping = 7.4;
      const accel = (targetX - this.springX) * k - this.springV * damping;
      this.springV += accel * dt;
      this.springX += this.springV * dt;

      let relightScale = 1;
      if (this.state === "relighting") {
        const rt = Math.min(1, this.stateTime / 0.48);
        relightScale = rt < 0.25
          ? (rt / 0.25) * 0.45
          : 0.45 + 0.55 * (1 - Math.pow(1 - (rt - 0.25) / 0.75, 3)) + Math.sin(rt * Math.PI) * 0.08;
        if (rt >= 1) this.state = "lit";
      }

      const speedFactor = Math.min(1, Math.abs(this.springV) / (18 * m.scale));
      const hFactor = 1 + this.fbm(this.elapsed + 19.4) * 0.11 + speedFactor * 0.10;
      const flicker = 0.92 + this.fbm(this.elapsed + 43.2) * 0.15;
      const waveAmp = (0.75 + speedFactor * 1.45) * m.scale;

      this.drawFlame(relightScale, this.springX, hFactor, flicker, 1 - speedFactor * 0.08, waveAmp, 8.6, 0);
      this.setAmbientGlow(flicker * Math.min(1, relightScale), this.springX);
      return;
    }

    if (this.state === "blowing") {
      const p = Math.min(1, this.stateTime / 0.28);
      const easeOut = 1 - Math.pow(1 - p, 2);

      const scale = p < 0.25 ? 1.0 - p * 0.12 : Math.pow(1 - (p - 0.25) / 0.75, 1.55);
      const bend = this.blowDir * m.scale * (easeOut * 19.0 + Math.sin(p * 30) * 1.8 * (1 - p));
      const hFactor = p < 0.35 ? 1 + p * 0.95 : 1.33 - (p - 0.35) * 0.35;
      const widthFactor = 1 - p * 0.40;
      const basePinch = p > 0.32 ? this.smoothstep(0.32, 0.85, p) : 0;
      const waveAmp = (1.6 + p * 2.4) * m.scale;

      if (!this.detachedSpark && p >= 0.48) {
        const effH = Math.max(1.8, m.baseH * 1.12 * scale * hFactor * (1 - basePinch * 0.14));
        const by = m.baseY - basePinch * m.baseH * 1.12 * scale * hFactor * 0.14;
        this.detachedSpark = {
          x: m.baseX + bend * 0.82,
          y: by - effH * 0.68,
          vx: this.blowDir * (42 + Math.random() * 14) * m.scale,
          vy: -(24 + Math.random() * 12) * m.scale,
          r: 2.3 * m.scale,
          angle: this.blowDir * 0.45,
          age: 0,
          maxAge: 0.19
        };
      }

      this.drawFlame(scale, bend, hFactor, Math.max(0.18, 1 - p * 0.62), widthFactor, waveAmp, 14.0, basePinch);
      this.drawDetachedSpark(dt);
      this.drawEmber(0.28 + p * 0.72);
      this.setAmbientGlow(scale * 0.92, bend * 0.65);

      if (p >= 1) {
        this.state = "smoking";
        this.stateTime = 0;
        this.seedInitialSmoke();
      }
      return;
    }

    if (this.state === "smoking") {
      const cool = this.clamp(1 - this.stateTime / 1.85, 0, 1);
      const emberPulse = 0.92 + Math.sin(this.stateTime * 11.5 + this.emberFlareSeed) * 0.08 * Math.exp(-this.stateTime * 1.4);
      const emberHeat = Math.pow(cool, 1.38) * emberPulse;

      this.drawDetachedSpark(dt);
      this.drawEmber(emberHeat);
      this.setAmbientGlow(emberHeat * 0.22, 0);

      this.emitSmoke(dt);
      this.updateSmoke(dt);
      this.drawSmoke();

      /* Exact +1.00s longer pause after extinguishment (2.38s vs 1.38s) */
      if (!this.transitionFired && this.stateTime >= this.transitionDelay) {
        this.transitionFired = true;
        if (this.onExtinguished) {
          const cb = this.onExtinguished;
          this.onExtinguished = null;
          cb();
        }
      }
      return;
    }

    this.setAmbientGlow(0, 0);
  },

  loop(now) {
    const dt = Math.min(0.05, Math.max(0.004, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.renderFrame(dt);
    this.rafId = window.requestAnimationFrame((t) => this.loop(t));
  }
};

/* Scene Transitions */
let letterOpened = false;
let sceneBusy = false;

function revealStage(stageEl, onRevealed) {
  stageEl.classList.remove("is-gone");
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      stageEl.classList.add("is-revealed");
      if (onRevealed) onRevealed();
    });
  });
}

function swapStages(fromEl, toEl, onAfterHide, onRevealed) {
  if (sceneBusy || !fromEl || !toEl) return;
  sceneBusy = true;

  fromEl.classList.remove("is-revealed");
  revealStage(toEl, onRevealed);
  window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });

  window.setTimeout(() => {
    fromEl.classList.add("is-gone");
    if (onAfterHide) onAfterHide();
    sceneBusy = false;
  }, prefersReducedMotion ? 200 : 620);
}

/* Envelope -> Letter */
function openToLetter() {
  if (letterOpened) return;
  letterOpened = true;

  MusicController.start();
  dom.waxSealBtn.disabled = true;
  dom.waxSealBtn.classList.add("is-pressed");

  const leaveDelay = prefersReducedMotion ? 0 : 120;
  const swapDelay = prefersReducedMotion ? 40 : 160;
  const finishDelay = prefersReducedMotion ? 160 : 720;

  window.setTimeout(() => {
    dom.envelopeStage.classList.add("is-leaving");
  }, leaveDelay);

  window.setTimeout(() => {
    revealStage(dom.sheetStage, () => {
      CandleFX.activate({ relight: false });
    });
  }, swapDelay);

  window.setTimeout(() => {
    dom.envelopeStage.classList.add("is-gone");
  }, finishDelay);
}

/* Letter -> Extinguish Candle -> Rose Page */
function openRosePage() {
  if (sceneBusy || !dom.openRoseBtn || dom.openRoseBtn.disabled) return;
  dom.openRoseBtn.disabled = true;
  if (dom.wishHint) {
    dom.wishHint.classList.add("is-hidden");
  }

  CandleFX.extinguish(() => {
    swapStages(
      dom.sheetStage,
      dom.rosePage,
      () => CandleFX.stop()
    );
  });
}

/* Reset Rose Secret State */
function resetRoseSecret() {
  if (dom.roseSecret) {
    dom.roseSecret.classList.remove("is-visible");
    dom.roseSecret.setAttribute("aria-hidden", "true");
  }
  if (dom.roseTouchBtn) {
    dom.roseTouchBtn.classList.remove("is-touched");
    dom.roseTouchBtn.setAttribute("aria-expanded", "false");
  }
}

/* Rose Page -> Relight Candle -> Letter */
function closeRosePage() {
  swapStages(
    dom.rosePage,
    dom.sheetStage,
    resetRoseSecret,
    () => CandleFX.activate({ relight: true })
  );
}

/* Secret Rose Discovery */
function revealRoseSecret() {
  if (!dom.roseTouchBtn) return;

  if (!prefersReducedMotion) {
    dom.roseTouchBtn.classList.remove("is-touched");
    void dom.roseTouchBtn.offsetWidth;
    dom.roseTouchBtn.classList.add("is-touched");
  }

  if (dom.roseSecret && !dom.roseSecret.classList.contains("is-visible")) {
    dom.roseSecret.classList.add("is-visible");
    dom.roseSecret.setAttribute("aria-hidden", "false");
    dom.roseTouchBtn.setAttribute("aria-expanded", "true");
  }
}

/* Init */
if (dom.waxSealBtn) {
  dom.waxSealBtn.addEventListener("click", openToLetter);
}

if (dom.openRoseBtn) {
  dom.openRoseBtn.addEventListener("click", openRosePage);
}

if (dom.roseTouchBtn) {
  dom.roseTouchBtn.addEventListener("click", revealRoseSecret);
}

if (dom.closeRoseBtn) {
  dom.closeRoseBtn.addEventListener("click", closeRosePage);
}

window.addEventListener("resize", () => {
  if (dom.sheetStage && !dom.sheetStage.classList.contains("is-gone")) {
    CandleFX.resize();
  }
});
