/* ═══════════════════════════════════════════════════════════════════
   Infraconcept — Magnetic 3D Program Idle Puzzle (v2)
   After ~2s of calm pointer idle over open light background, real
   3D Program rubber playground figures (white background removed via
   edge flood-fill so white eyes/teeth stay intact) are sliced into
   interlocking jigsaw pieces and drawn inward slowly, mysteriously,
   as if pulled by a hidden magnet at the cursor:
     1 piece → 1 piece → 2 → 2 → 3 → 4 ... (gradual acceleration)
   Any real pointer move (>10px), click, scroll, or keypress smoothly
   dissolves the pieces back out and halts animation (0% idle CPU).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !document.documentElement) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;

  const IDLE_MS = 1800;        // begin mystery after ~1.8s idle
  const HOLD_MS = 5800;        // admire assembled figure before cycling
  const GAP_MS = 1400;         // quiet pause between figures on long idle
  const MOVE_CANCEL_PX = 10;   // ignore micro-jitter
  const DISMISS_MS = 380;      // silky fade + drift outward
  const MIN_FREE_PX = 24;      // work in any calm light gap under the cursor
  const FINAL_ALPHA = 0.56;    // airy yet clearly legible watermark presence
  const WAVE_SIZES = [1, 1, 2, 2, 3, 3, 4, 5, 6]; // gradual mystery → magnetic pull

  const FIGURES = [
    { name: 'kalinka',       label: 'Калинка',       src: '/img/p/kalinka-c01_1.webp',       cols: 5, rows: 4 },
    { name: 'morska-zvezda', label: 'Морска звезда', src: '/img/p/morska-zvezda-b10_1.webp', cols: 5, rows: 5 },
    { name: 'slunce',        label: 'Слънце',        src: '/img/p/slunce-b07_1.webp',        cols: 5, rows: 4 },
    { name: 'mini-pchela',   label: 'Мини пчела',    src: '/img/p/mini-pchela-m01_1.webp',   cols: 5, rows: 4 },
    { name: 'mini-zaek',     label: 'Мини заек',     src: '/img/p/mini-zaek-m03_1.webp',     cols: 5, rows: 4 },
    { name: 'mini-kuche',    label: 'Мини куче',     src: '/img/p/mini-kuche-m02_1.webp',    cols: 5, rows: 4 },
    { name: 'oktopod',       label: 'Октопод',       src: '/img/p/oktopod-c03_1.webp',       cols: 6, rows: 4 },
    { name: 'gasenica',      label: 'Гъсеница',      src: '/img/p/gasenica-b06_1.webp',      cols: 6, rows: 4 }
  ];

  /* Deterministic tab sign so neighboring pieces interlock cleanly */
  function hashPair(a, b, c) {
    let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) & 1) ? 1 : -1;
  }

  /* Smooth magnetic easing: slow mysterious drift that accelerates gently, then cushions in */
  function easeMagnetic(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // Cubic in-out biased slightly toward a calm, tactile magnetic dock
    return t < 0.5
      ? 2.8 * t * t * t
      : 1 - Math.pow(-2 * t + 2, 3) / 2.24;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function easeInQuad(t) {
    return t * t;
  }

  /* Trace interlocking puzzle cell centered at (0, 0) with width w, height h */
  function traceJigsaw(ctx, w, h, tabs) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    const unit = Math.min(w, h);
    const tab = unit * 0.22;
    const neck = unit * 0.16;

    function edge(x1, y1, x2, y2, dir) {
      if (!dir) {
        ctx.lineTo(x2, y2);
        return;
      }
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      const ux = dx / len;
      const uy = dy / len;
      const nx = uy * dir;
      const ny = -ux * dir;
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5;

      ctx.lineTo(mx - ux * neck, my - uy * neck);
      ctx.bezierCurveTo(
        mx - ux * (neck * 0.45) + nx * (tab * 0.25),
        my - uy * (neck * 0.45) + ny * (tab * 0.25),
        mx - ux * (tab * 0.85) + nx * (tab * 1.08),
        my - uy * (tab * 0.85) + ny * (tab * 1.08),
        mx + nx * tab,
        my + ny * tab
      );
      ctx.bezierCurveTo(
        mx + ux * (tab * 0.85) + nx * (tab * 1.08),
        my + uy * (tab * 0.85) + ny * (tab * 1.08),
        mx + ux * (neck * 0.45) + nx * (tab * 0.25),
        my + uy * (neck * 0.45) + ny * (tab * 0.25),
        mx + ux * neck,
        my + uy * neck
      );
      ctx.lineTo(x2, y2);
    }

    ctx.beginPath();
    ctx.moveTo(-hw, -hh);
    edge(-hw, -hh, hw, -hh, tabs.top);
    edge(hw, -hh, hw, hh, tabs.right);
    edge(hw, hh, -hw, hh, tabs.bottom);
    edge(-hw, hh, -hw, -hh, tabs.left);
    ctx.closePath();
  }

  /* Edge flood-fill knocks out ONLY exterior white background so white eyes/teeth remain solid */
  function cutoutFigure(img) {
    const maxSide = 440;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const sw = Math.max(1, Math.round((img.naturalWidth || 400) * scale));
    const sh = Math.max(1, Math.round((img.naturalHeight || 400) * scale));
    const off = document.createElement('canvas');
    off.width = sw;
    off.height = sh;
    const o = off.getContext('2d', { willReadFrequently: true });
    o.drawImage(img, 0, 0, sw, sh);

    const imgData = o.getImageData(0, 0, sw, sh);
    const d = imgData.data;
    const visited = new Uint8Array(sw * sh);
    const stack = new Int32Array(sw * sh);
    let sp = 0;

    function isBg(idx) {
      const p = idx * 4;
      const a = d[p + 3];
      if (a < 30) return true;
      const r = d[p], g = d[p + 1], b = d[p + 2];
      return r > 236 && g > 236 && b > 236;
    }

    function push(x, y) {
      if (x < 0 || y < 0 || x >= sw || y >= sh) return;
      const idx = y * sw + x;
      if (visited[idx]) return;
      if (!isBg(idx)) return;
      visited[idx] = 1;
      stack[sp++] = idx;
    }

    for (let x = 0; x < sw; x++) {
      push(x, 0);
      push(x, sh - 1);
    }
    for (let y = 0; y < sh; y++) {
      push(0, y);
      push(sw - 1, y);
    }

    while (sp > 0) {
      const idx = stack[--sp];
      const p = idx * 4;
      d[p + 3] = 0;
      const x = idx % sw;
      const y = (idx - x) / sw;
      push(x - 1, y);
      push(x + 1, y);
      push(x, y - 1);
      push(x, y + 1);
    }

    // Soften 1px anti-aliased white halo around removed edges
    let minX = sw, minY = sh, maxX = 0, maxY = 0;
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const idx = y * sw + x;
        const p = idx * 4;
        if (d[p + 3] === 0) continue;
        // Soft edge feather if adjacent to knocked-out pixel and very bright
        const r = d[p], g = d[p + 1], b = d[p + 2];
        if (r > 224 && g > 224 && b > 224) {
          const adj = (x > 0 && d[(idx - 1) * 4 + 3] === 0) ||
                      (x < sw - 1 && d[(idx + 1) * 4 + 3] === 0) ||
                      (y > 0 && d[(idx - sw) * 4 + 3] === 0) ||
                      (y < sh - 1 && d[(idx + sw) * 4 + 3] === 0);
          if (adj) d[p + 3] = Math.round(d[p + 3] * 0.28);
        }
        if (d[p + 3] > 18) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    o.putImageData(imgData, 0, 0);

    if (maxX <= minX || maxY <= minY) return { canvas: off, w: sw, h: sh };
    const pad = 4;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(sw - 1, maxX + pad);
    maxY = Math.min(sh - 1, maxY + pad);
    const cw = maxX - minX + 1;
    const ch = maxY - minY + 1;
    const crop = document.createElement('canvas');
    crop.width = cw;
    crop.height = ch;
    crop.getContext('2d').drawImage(off, minX, minY, cw, ch, 0, 0, cw, ch);
    return { canvas: crop, w: cw, h: ch };
  }

  /* Cache processed cropped canvases & sliced piece sets */
  const figureCache = new Map();

  function loadFigure(fig) {
    if (figureCache.has(fig.name)) return Promise.resolve(figureCache.get(fig.name));
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        try {
          const cut = cutoutFigure(img);
          const sliced = sliceIntoPieces(cut, fig.cols, fig.rows);
          const entry = { fig, cut, pieces: sliced };
          figureCache.set(fig.name, entry);
          resolve(entry);
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('Failed to load ' + fig.src));
      img.src = fig.src;
    });
  }

  /* Slice cropped transparent figure canvas into interlocking jigsaw pieces, skipping empty corners */
  function sliceIntoPieces(cut, cols, rows) {
    const cw = cut.w;
    const ch = cut.h;
    const pw = cw / cols;
    const ph = ch / rows;
    const bleed = Math.max(pw, ph) * 0.34;
    const probeCtx = cut.canvas.getContext('2d', { willReadFrequently: true });

    // First pass: detect occupied cells
    const occ = new Set();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const data = probeCtx.getImageData(
          Math.floor(c * pw), Math.floor(r * ph),
          Math.max(1, Math.ceil(pw)), Math.max(1, Math.ceil(ph))
        ).data;
        let opaque = 0;
        const total = data.length / 4;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] > 28) opaque++;
        }
        if (opaque / Math.max(1, total) >= 0.14) {
          occ.add(`${c},${r}`);
        }
      }
    }

    const pieces = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!occ.has(`${c},${r}`)) continue;
        const tabs = {
          top:    occ.has(`${c},${r - 1}`) ? -hashPair(c, r - 1, 1) : 0,
          right:  occ.has(`${c + 1},${r}`) ?  hashPair(c, r, 2) : 0,
          bottom: occ.has(`${c},${r + 1}`) ?  hashPair(c, r, 1) : 0,
          left:   occ.has(`${c - 1},${r}`) ? -hashPair(c - 1, r, 2) : 0
        };

        const tileW = Math.ceil(pw + bleed * 2);
        const tileH = Math.ceil(ph + bleed * 2);
        const pc = document.createElement('canvas');
        pc.width = tileW;
        pc.height = tileH;
        const pctx = pc.getContext('2d');

        // Clip to exact interlocking jigsaw silhouette
        pctx.save();
        pctx.translate(tileW * 0.5, tileH * 0.5);
        traceJigsaw(pctx, pw + 0.5, ph + 0.5, tabs);
        pctx.clip();

        // Draw matching slice of the cropped 3D Program figure
        const srcX = c * pw - bleed;
        const srcY = r * ph - bleed;
        pctx.drawImage(cut.canvas, srcX, srcY, tileW, tileH, -tileW * 0.5, -tileH * 0.5, tileW, tileH);

        // Subtle sculptural seam sheen drawn ONLY over actual figure pixels (no ghost boxes!)
        pctx.globalCompositeOperation = 'source-atop';
        pctx.strokeStyle = 'rgba(255,255,255,0.48)';
        pctx.lineWidth = 1.7;
        traceJigsaw(pctx, pw - 0.5, ph - 0.5, tabs);
        pctx.stroke();

        pctx.strokeStyle = 'rgba(15,23,42,0.28)';
        pctx.lineWidth = 1.0;
        traceJigsaw(pctx, pw + 0.4, ph + 0.4, tabs);
        pctx.stroke();
        pctx.globalCompositeOperation = 'source-over';
        pctx.restore();

        pieces.push({
          canvas: pc,
          normX: (c + 0.5) / cols - 0.5, // -0.5..+0.5 inside figure bbox
          normY: (r + 0.5) / rows - 0.5,
          tileW,
          tileH,
          srcW: cw,
          srcH: ch,
          fill: occ.has(`${c},${r}`) ? (function () {
            const d = probeCtx.getImageData(Math.floor(c * pw), Math.floor(r * ph), Math.max(1, Math.ceil(pw)), Math.max(1, Math.ceil(ph))).data;
            let o = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 28) o++;
            return o / Math.max(1, d.length / 4);
          })() : 0
        });
      }
    }
    return pieces;
  }

  /* Open background check so tiles only materialize over calm empty whitespace */
  const BLOCK_SEL = [
    'a', 'button', 'input', 'select', 'textarea', 'label',
    'img', 'svg', 'canvas', 'video', 'iframe', 'picture',
    'header', 'nav', 'footer', 'form', 'table',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li', 'span', 'strong', 'em',
    '.card', '.dcard', '.tcard', '.pg-card', '.proj-card',
    '.home-cat-card', '.home-series-card', '.brand-tile',
    '.home-process-grid li', '.home-resources a', '.home-proof > div',
    '.home-hero', '.hero', '.mega-menu', '.dp-puzzle-flyer',
    '.home-map-wrap', '.home-map-list', '.sc3d-host', '.cfg', '[role="dialog"]'
  ].join(',');

  function isOpenAt(x, y) {
    if (x < 12 || y < 12 || x > window.innerWidth - 12 || y > window.innerHeight - 12) return false;
    const el = document.elementFromPoint(x, y);
    if (!el || el === canvas) return false;
    if (el.closest && el.closest(BLOCK_SEL)) return false;
    const cs = window.getComputedStyle(el);
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return false;
    const bg = cs.backgroundColor;
    if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (m) {
        const lum = 0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3];
        const a = m[4] === undefined ? 1 : +m[4];
        if (a > 0.15 && lum < 218) return false;
      }
    }
    return true;
  }

  function freeRadiusAround(x, y) {
    if (!isOpenAt(x, y)) return 0;
    const dirs = 8;
    const maxR = 165;
    let sum = 0;
    for (let i = 0; i < dirs; i++) {
      const ang = (i / dirs) * Math.PI * 2;
      let hit = maxR;
      for (let r = 28; r <= maxR; r += 22) {
        if (!isOpenAt(x + Math.cos(ang) * r, y + Math.sin(ang) * r)) {
          hit = Math.max(24, r - 10);
          break;
        }
      }
      sum += hit;
    }
    return Math.round(sum / dirs);
  }

  /* State */
  let canvas = null;
  let ctx = null;
  let idleTimer = 0;
  let cycleTimer = 0;
  let rafId = 0;
  let loadSeq = 0;
  let ptrX = -999;
  let ptrY = -999;
  let lastMoveX = -999;
  let lastMoveY = -999;
  let phase = 'idle'; // 'idle' | 'entering' | 'holding' | 'leaving'
  let phaseStart = 0;
  let activeFig = null;
  let tiles = [];
  let bag = [];
  let centerX = 0;
  let centerY = 0;
  let totalAssemblyMs = 0;

  function ensureCanvas() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:35;';
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    resize();
    window.addEventListener('resize', resize, { passive: true });
  }

  function resize() {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
    canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function nextFigure() {
    if (!bag.length) {
      bag = FIGURES.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = bag[i];
        bag[i] = bag[j];
        bag[j] = tmp;
      }
      if (activeFig && FIGURES[bag[bag.length - 1]].name === activeFig.name && bag.length > 1) {
        const first = bag.shift();
        bag.push(first);
      }
    }
    return FIGURES[bag.pop()];
  }

  /* Build slow, mysterious wave-by-wave magnetic schedule:
     1 piece → 1 piece → 2 → 2 → 3 → 3 → 4 ... */
  function buildMotionTiles(entry, cx, cy, availR) {
    const pieces = entry.pieces.slice();
    const srcW = entry.cut.w;
    const srcH = entry.cut.h;
    const targetSpan = Math.min(265, Math.max(155, availR * 1.75));
    const scale = targetSpan / Math.max(srcW, srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;

    // Bias opening lonely pieces toward rich/fuller pieces so the very first arrival sparks curiosity
    pieces.sort((a, b) => (b.fill || 0) - (a.fill || 0) + (Math.random() - 0.5) * 0.42);

    const list = [];
    let cursor = 0;
    let timeCursor = 60; // start first lonely piece right after magnetic pulse wakes
    let waveIdx = 0;

    while (cursor < pieces.length) {
      const waveCount = WAVE_SIZES[Math.min(waveIdx, WAVE_SIZES.length - 1)];
      const waveGap = Math.max(300, 1050 - waveIdx * 155); // starts slow & mysterious, builds pull!
      const travelDur = Math.max(920, 1480 - waveIdx * 110);

      for (let k = 0; k < waveCount && cursor < pieces.length; k++) {
        const p = pieces[cursor++];
        const tx = cx + p.normX * drawW;
        const ty = cy + p.normY * drawH;
        const baseAng = Math.atan2(ty - cy, tx - cx);
        const ang = (Math.abs(tx - cx) < 4 && Math.abs(ty - cy) < 4)
          ? Math.random() * Math.PI * 2
          : baseAng + (Math.random() - 0.5) * 0.95;
        const dist = 140 + Math.random() * 115;
        const swirlDir = Math.random() < 0.5 ? -1 : 1;
        const rawSx = cx + Math.cos(ang) * dist;
        const rawSy = cy + Math.sin(ang) * dist;

        list.push({
          piece: p,
          tx, ty,
          drawW: p.tileW * scale,
          drawH: p.tileH * scale,
          sx: Math.max(36, Math.min(window.innerWidth - 36, rawSx)),
          sy: Math.max(36, Math.min(window.innerHeight - 36, rawSy)),
          swirl: swirlDir * (38 + Math.random() * 52),
          sRot: swirlDir * (0.38 + Math.random() * 0.52),
          delay: timeCursor + k * (190 + Math.random() * 90),
          dur: travelDur + (Math.random() - 0.5) * 200
        });
      }

      timeCursor += waveGap;
      waveIdx++;
    }

    const maxEnd = list.reduce((m, t) => Math.max(m, t.delay + t.dur), 0);
    return { list, maxEnd };
  }

  function startEntry(entry, cx, cy, availR) {
    ensureCanvas();
    activeFig = entry.fig;
    centerX = cx;
    centerY = cy;
    const built = buildMotionTiles(entry, cx, cy, availR);
    tiles = built.list;
    totalAssemblyMs = built.maxEnd;
    phase = 'entering';
    phaseStart = performance.now();
    window.clearTimeout(cycleTimer);
    cycleTimer = window.setTimeout(() => {
      if (phase === 'entering' || phase === 'holding') dismiss(true);
    }, totalAssemblyMs + HOLD_MS);
    if (!rafId) rafId = window.requestAnimationFrame(tick);
  }

  function trySpawn() {
    if (document.hidden) return;
    if (ptrX < 0 || ptrY < 0) return;
    const freeR = freeRadiusAround(ptrX, ptrY);
    if (freeR < MIN_FREE_PX) return;
    const seq = ++loadSeq;
    const sx = ptrX;
    const sy = ptrY;
    const fig = nextFigure();
    loadFigure(fig).then((entry) => {
      if (seq !== loadSeq || document.hidden) return;
      startEntry(entry, sx, sy, freeR);
    }).catch(() => {});
  }

  function dismiss(requeue) {
    loadSeq++;
    window.clearTimeout(cycleTimer);
    if (!tiles.length || phase === 'idle' || phase === 'leaving') {
      if (requeue) {
        window.clearTimeout(idleTimer);
        idleTimer = window.setTimeout(trySpawn, GAP_MS);
      }
      return;
    }
    phase = 'leaving';
    phaseStart = performance.now();
    tiles.forEach((t) => {
      t.ex = t.tx + (t.sx - t.tx) * 0.42;
      t.ey = t.ty + (t.sy - t.ty) * 0.42;
    });
    if (requeue) {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(trySpawn, DISMISS_MS + GAP_MS);
    }
    if (!rafId) rafId = window.requestAnimationFrame(tick);
  }

  function clearCanvas() {
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }

  function drawMagnetPulse(elapsed) {
    // Whisper-soft concentric pulse around cursor while pieces arrive
    const pulseAlpha = phase === 'entering'
      ? Math.max(0.03, 0.14 * (1 - Math.min(1, elapsed / (totalAssemblyMs + 600))))
      : 0.04;
    const wave = (elapsed * 0.00065) % 1;
    const r = 12 + wave * 92;
    ctx.save();
    ctx.strokeStyle = `rgba(71,85,105,${(pulseAlpha * (1 - wave)).toFixed(3)})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(centerX, centerY, r, 0, Math.PI * 2);
    ctx.stroke();

    // Tiny soft magnetic core dot
    ctx.fillStyle = `rgba(240,94,14,${(pulseAlpha * 2.2).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(centerX, centerY, 3.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function tick(now) {
    rafId = 0;
    clearCanvas();
    if (!tiles.length || phase === 'idle') return;

    const elapsed = now - phaseStart;

    if (phase === 'entering' || phase === 'holding') {
      if (phase === 'entering') drawMagnetPulse(elapsed);

      let allDone = true;
      const breathe = 0.02 * Math.sin(now * 0.0014);

      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        const raw = (elapsed - t.delay) / t.dur;
        if (raw <= 0) {
          allDone = false;
          continue;
        }
        const u = Math.min(1, raw);
        if (u < 1) allDone = false;

        const p = easeMagnetic(u);
        const arc = Math.sin(u * Math.PI); // gentle curved magnetic pull
        const dx = t.tx - t.sx;
        const dy = t.ty - t.sy;
        const dist = Math.hypot(dx, dy) || 1;
        const px = -dy / dist;
        const py = dx / dist;

        const x = t.sx + dx * p + px * t.swirl * arc * (1 - p * 0.45);
        const y = t.sy + dy * p + py * t.swirl * arc * (1 - p * 0.45) +
                  (u >= 1 ? Math.sin(now * 0.0012 + i * 0.65) * 0.5 : 0);
        const rot = t.sRot * (1 - easeOutCubic(u));
        const scale = 0.78 + 0.22 * p;
        // Gradual fade-in: starts mysterious yet visible, solidifies gently on approach
        const alpha = FINAL_ALPHA * (0.28 + 0.72 * easeOutCubic(Math.min(1, u * 1.35))) +
                      (u >= 1 ? breathe : 0);

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.scale(scale, scale);

        const lift = u < 1 ? (1 - u) : 0;
        ctx.shadowColor = `rgba(15,23,42,${(0.06 + 0.14 * lift) * alpha})`;
        ctx.shadowBlur = 3 + 12 * lift;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 1 + 6 * lift;
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.drawImage(t.piece.canvas, -t.drawW * 0.5, -t.drawH * 0.5, t.drawW, t.drawH);

        // Quiet lock shimmer as piece clicks home
        if (u >= 0.88) {
          const post = (elapsed - (t.delay + t.dur * 0.88)) / 420;
          if (post > 0 && post < 1) {
            ctx.shadowColor = 'transparent';
            ctx.globalAlpha = (1 - post) * 0.25;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(0, 0, Math.min(t.drawW, t.drawH) * 0.28 * (0.4 + post * 0.7), 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      if (allDone && phase === 'entering') {
        phase = 'holding';
      }
      rafId = window.requestAnimationFrame(tick);
      return;
    }

    if (phase === 'leaving') {
      const u = Math.min(1, elapsed / DISMISS_MS);
      const p = easeInQuad(u);
      const fade = 1 - easeOutCubic(u);
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        const x = t.tx + (t.ex - t.tx) * p;
        const y = t.ty + (t.ey - t.ty) * p;
        const rot = t.sRot * 0.35 * p;
        const scale = 1 - 0.12 * p;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.scale(scale, scale);
        ctx.globalAlpha = fade * FINAL_ALPHA;
        ctx.drawImage(t.piece.canvas, -t.drawW * 0.5, -t.drawH * 0.5, t.drawW, t.drawH);
        ctx.restore();
      }
      if (u >= 1) {
        tiles = [];
        phase = 'idle';
        clearCanvas();
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function scheduleIdle() {
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(trySpawn, IDLE_MS);
  }

  document.addEventListener('pointermove', (ev) => {
    ptrX = ev.clientX;
    ptrY = ev.clientY;
    if (lastMoveX < 0) {
      lastMoveX = ptrX;
      lastMoveY = ptrY;
      scheduleIdle();
      return;
    }
    const dist = Math.hypot(ptrX - lastMoveX, ptrY - lastMoveY);
    if (dist < MOVE_CANCEL_PX) return;
    lastMoveX = ptrX;
    lastMoveY = ptrY;
    loadSeq++;
    if (phase === 'entering' || phase === 'holding') dismiss(false);
    scheduleIdle();
  }, { passive: true });

  ['pointerdown', 'wheel', 'keydown'].forEach((evt) => {
    document.addEventListener(evt, () => {
      loadSeq++;
      if (phase === 'entering' || phase === 'holding') dismiss(false);
      scheduleIdle();
    }, { passive: true });
  });

  document.addEventListener('pointerleave', () => {
    loadSeq++;
    window.clearTimeout(idleTimer);
    if (phase === 'entering' || phase === 'holding') dismiss(false);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      loadSeq++;
      window.clearTimeout(idleTimer);
      window.clearTimeout(cycleTimer);
      phase = 'idle';
      tiles = [];
      clearCanvas();
    }
  });

  /* Preload first shuffled figure on idle so 1.8s trigger is instant */
  function warmFirst() {
    if (!bag.length) nextFigure();
    const peek = FIGURES[bag[bag.length - 1] !== undefined ? bag[bag.length - 1] : 0];
    if (peek) loadFigure(peek).catch(() => {});
  }
  if ('requestIdleCallback' in window) window.requestIdleCallback(warmFirst, { timeout: 2500 });
  else window.setTimeout(warmFirst, 1200);

  /* Minimal inspection hook for local QA */
  window.__idleMosaic = {
    figures: () => FIGURES.map((f) => ({ name: f.name, label: f.label, src: f.src })),
    state: () => ({ phase, figure: activeFig ? activeFig.name : null, tiles: tiles.length, totalAssemblyMs: Math.round(totalAssemblyMs) }),
    show: (name, x, y, r) => {
      const f = FIGURES.find((item) => item.name === name) || FIGURES[0];
      return loadFigure(f).then((entry) => {
        startEntry(entry, x == null ? window.innerWidth * 0.5 : x, y == null ? window.innerHeight * 0.5 : y, r || 140);
        return entry.fig.name;
      });
    },
    hide: () => dismiss(false)
  };
})();
