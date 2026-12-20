/* ═══════════════════════════════════════════════════════════════════
   Infraconcept — Depth & Intermittent-Reward Micro-Interaction Layer
   - rAF-throttled cursor-tracked specular sheen on hovered cards
   - Quiet, occasional (~1-in-5) engineering micro-reward whisper on
     catalog cards so curiosity gets subtly rewarded without noise
   - One-shot scroll settle via IntersectionObserver
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  if (typeof window === 'undefined' || !document.documentElement) return;
  const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const WHISPERS = [
    'EN 1176',
    '3D детайл',
    'Инженерен фокус',
    'Модулна серия',
    'Прецизна сглобка',
    'Дълъг цикъл'
  ];

  /* Simple deterministic hash so the same card gets the same rare reward */
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  let rafId = 0;
  let pendingCard = null;
  let pendingX = 0;
  let pendingY = 0;

  function flushSheen() {
    rafId = 0;
    if (!pendingCard) return;
    const r = pendingCard.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      pendingCard.style.setProperty('--mx', ((pendingX - r.left) / r.width * 100).toFixed(1) + '%');
      pendingCard.style.setProperty('--my', ((pendingY - r.top) / r.height * 100).toFixed(1) + '%');
    }
    pendingCard = null;
  }

  function enhanceCard(card, idx) {
    if (card.dataset.dpReady) return;
    card.dataset.dpReady = '1';
    const key = card.dataset.id || card.getAttribute('href') || card.textContent.slice(0, 28) || String(idx);
    const h = hashStr(key);

    /* Variable light sheen on ~60% of cards (tactile directional light) */
    if ((h % 10) < 6) {
      card.classList.add('dp-sheen');
    }

    /* Intermittent micro-reward whisper on ~1 in 4 featured/catalog/brand cards */
    if ((card.classList.contains('card') || card.classList.contains('home-series-card') || card.classList.contains('brand-tile')) && (h % 4) === 0 && !card.querySelector('.dp-whisper')) {
      const chip = document.createElement('span');
      chip.className = 'dp-whisper';
      chip.setAttribute('aria-hidden', 'true');
      chip.textContent = WHISPERS[(h >>> 4) % WHISPERS.length];
      card.appendChild(chip);
    }
  }

  const io = (!REDUCED && 'IntersectionObserver' in window)
    ? new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('dp-in');
        io.unobserve(e.target);
      }
    }, { rootMargin: '0px 0px -30px 0px', threshold: 0.04 })
    : null;

  function scan(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const nodes = scope.querySelectorAll('.card, .dcard, .tcard, .pg-card, .proj-card, .home-cat-card, .home-series-card, .brand-tile, .home-process-grid li, .mega-brand, .mega-sector, .svcc, .blog-card, .au-card, .brand-hub-card, .pd-rel-i');
    nodes.forEach((el, i) => {
      enhanceCard(el, i);
      if (io && !el.dataset.dpObs && (el.classList.contains('home-cat-card') || el.classList.contains('home-series-card'))) {
        el.dataset.dpObs = '1';
        el.classList.add('dp-reveal');
        io.observe(el);
      }
    });
  }

  if (!REDUCED) {
    document.addEventListener('pointermove', (ev) => {
      if (!ev.target || !ev.target.closest) return;
      const dyn = ev.target.closest('.mega-brand, .mega-sector, .hdr-brand, .aud-pop-card, .series-card, .corp-card, .corp-cat-card, .mat-item, .hub-card, .hub-mini-card, .svp-card, .svp-mgr-card');
      if (dyn && !dyn.dataset.dpReady) enhanceCard(dyn, 0);
      const card = ev.target.closest('.dp-sheen');
      if (!card) return;
      pendingCard = card;
      pendingX = ev.clientX;
      pendingY = ev.clientY;
      if (!rafId) rafId = window.requestAnimationFrame(flushSheen);
    }, { passive: true });
  }

  /* Watch dynamically rendered catalog grid cards */
  let mutTimer = 0;
  function scheduleScan() {
    if (mutTimer) return;
    mutTimer = window.setTimeout(() => { mutTimer = 0; scan(document); }, 120);
  }

  function boot() {
    scan(document);
    if ('MutationObserver' in window) {
      const mo = new MutationObserver(scheduleScan);
      const grid = document.getElementById('grid');
      if (grid) mo.observe(grid, { childList: true });
      else mo.observe(document.body, { childList: true, subtree: false });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();

  /* 2.1x Floating Magnifier Card for .series-card (InfraPLAY layer diagrams, etc.) */
  let zoomEl = null, zoomCur = null;
  function ensureZoom() {
    if (zoomEl) return zoomEl;
    zoomEl = document.createElement('div');
    zoomEl.className = 'dp-zoom-card';
    zoomEl.hidden = true;
    zoomEl.innerHTML = '<div class="dp-zoom-media"><img alt=""></div><div class="dp-zoom-meta"><b></b><span></span></div>';
    document.body.appendChild(zoomEl);
    return zoomEl;
  }
  function showZoom(card) {
    if (REDUCED || window.innerWidth < 760) return;
    const img = card.querySelector('img');
    if (!img || !img.src) return;
    const z = ensureZoom();
    const r = card.getBoundingClientRect();
    const zw = Math.min(window.innerWidth - 32, Math.max(460, Math.round(r.width * 2.15)));
    const zh = Math.round(zw * 0.75 + 66);
    let left = r.left + r.width / 2 - zw / 2;
    let top = r.top + r.height / 2 - zh / 2;
    left = Math.max(16, Math.min(window.innerWidth - zw - 16, left));
    top = Math.max(16, Math.min(window.innerHeight - zh - 16, top));
    z.style.width = zw + 'px';
    z.style.left = left + 'px';
    z.style.top = top + 'px';
    z.querySelector('img').src = img.currentSrc || img.src;
    const titleEl = card.querySelector('b, h3, .sc-t');
    const subEl = card.querySelector('small, .sc-sub, span');
    z.querySelector('b').textContent = titleEl ? titleEl.textContent.trim() : (img.alt || '');
    const subTxt = (subEl && subEl !== titleEl) ? subEl.textContent.trim() : '';
    z.querySelector('span').textContent = subTxt;
    z.hidden = false;
    zoomCur = card;
    requestAnimationFrame(() => z.classList.add('is-open'));
  }
  function hideZoom() {
    zoomCur = null;
    if (!zoomEl) return;
    zoomEl.classList.remove('is-open');
    zoomEl.hidden = true;
  }
  document.addEventListener('pointerover', (ev) => {
    const card = ev.target && ev.target.closest ? ev.target.closest('.series-card') : null;
    if (!card) return;
    if (card !== zoomCur) showZoom(card);
  }, { passive: true });
  document.addEventListener('pointerout', (ev) => {
    if (!zoomCur) return;
    const to = ev.relatedTarget;
    if (to && zoomCur.contains(to)) return;
    hideZoom();
  }, { passive: true });
  window.addEventListener('scroll', hideZoom, { passive: true });

  /* Interlocking EPDM Rubber-Tile Puzzle Lift (v9 — GPU FLIP, state machine, zero flicker) */
  let pBack = null, pFly = null, pSrc = null, pState = 'idle', pOpenTimer = 0, pCloseTimer = 0, pEndTimer = 0, pHoverTile = null, pPtrX = -1, pPtrY = -1;
  let pTargetW = 390, pTargetH = 272;
  const TILE_SVG =
    '<svg class="dpf-svg" viewBox="0 0 420 300" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="dpTileGrad" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0%" stop-color="#ffffff"/>' +
          '<stop offset="68%" stop-color="#f7f9fc"/>' +
          '<stop offset="100%" stop-color="#eaf0f6"/>' +
        '</linearGradient>' +
        '<pattern id="dpEpdm" width="12" height="12" patternUnits="userSpaceOnUse">' +
          '<circle cx="2" cy="3" r="0.8" fill="rgba(15,23,42,0.06)"/>' +
          '<circle cx="8" cy="9" r="0.7" fill="rgba(15,23,42,0.05)"/>' +
          '<circle cx="10" cy="2" r="0.6" fill="rgba(240,94,14,0.08)"/>' +
        '</pattern>' +
      '</defs>' +
      '<path d="M26,18 L178,18 C184,18 186,4 210,4 C234,4 236,18 242,18 L394,18 Q402,18 402,26 ' +
               'L402,120 C402,126 416,128 416,150 C416,172 402,174 402,180 L402,274 Q402,282 394,282 ' +
               'L242,282 C236,282 234,268 210,268 C186,268 184,282 178,282 L26,282 Q18,282 18,274 ' +
               'L18,180 C18,174 32,172 32,150 C32,128 18,126 18,120 L18,26 Q18,18 26,18 Z" ' +
            'fill="url(#dpTileGrad)" stroke="rgba(15,23,42,0.20)" stroke-width="2" vector-effect="non-scaling-stroke"/>' +
      '<path d="M26,18 L178,18 C184,18 186,4 210,4 C234,4 236,18 242,18 L394,18 Q402,18 402,26 ' +
               'L402,120 C402,126 416,128 416,150 C416,172 402,174 402,180 L402,274 Q402,282 394,282 ' +
               'L242,282 C236,282 234,268 210,268 C186,268 184,282 178,282 L26,282 Q18,282 18,274 ' +
               'L18,180 C18,174 32,172 32,150 C32,128 18,126 18,120 L18,26 Q18,18 26,18 Z" ' +
            'fill="url(#dpEpdm)"/>' +
      '<path d="M366,18 L394,18 Q402,18 402,26 L402,54" fill="none" stroke="#f05e0e" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linecap="round"/>' +
    '</svg>';

  function ensurePuzzle() {
    if (pFly) return;
    pBack = document.createElement('div');
    pBack.className = 'dp-puzzle-backdrop';
    pBack.hidden = true;
    pFly = document.createElement('a');
    pFly.className = 'dp-puzzle-flyer';
    pFly.hidden = true;
    pFly.innerHTML =
      TILE_SVG +
      '<div class="dpf-logo"><img alt=""></div>' +
      '<div class="dpf-foot"><div><b class="dpf-title"></b><span class="dpf-meta"></span></div><span class="dpf-cta">Отвори →</span></div>';
    document.body.appendChild(pBack);
    document.body.appendChild(pFly);

    pBack.addEventListener('pointerdown', () => { closePuzzle(); });
    pFly.addEventListener('pointerenter', () => { clearTimeout(pCloseTimer); });
    pFly.addEventListener('pointerleave', () => { scheduleClose(); });
  }

  function flipTransformFor(rect, cx, cy, tw, th) {
    const sx = rect.width / tw;
    const sy = rect.height / th;
    const dx = (rect.left + rect.width / 2) - cx;
    const dy = (rect.top + rect.height / 2) - cy;
    return `translate3d(${cx - tw / 2 + dx}px, ${cy - th / 2 + dy}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
  }

  function centerTransform(cx, cy, tw, th) {
    return `translate3d(${Math.round(cx - tw / 2)}px, ${Math.round(cy - th / 2)}px, 0) scale(1, 1)`;
  }

  function openPuzzle(tile) {
    if (REDUCED || window.innerWidth < 820) return;
    if (pState !== 'idle' && pSrc === tile) return;
    if (pSrc && pSrc !== tile) resetInstant();
    ensurePuzzle();
    const r = tile.getBoundingClientRect();
    if (!r.width || !r.height) return;

    pSrc = tile;
    pState = 'opening';
    const img = tile.querySelector('img');
    const nameEl = tile.querySelector('.bname, b');
    const metaEl = tile.querySelector('.bmeta, small');
    const slug = tile.dataset.brand || '';
    pFly.href = tile.getAttribute('href') || (slug === 'innoflex' ? 'innoflex/index.html' : '#');
    pFly.querySelector('img').src = img ? (img.currentSrc || img.src) : '';
    pFly.querySelector('img').alt = nameEl ? nameEl.textContent.trim() : '';
    pFly.querySelector('.dpf-title').textContent = nameEl ? nameEl.textContent.trim() : '';
    pFly.querySelector('.dpf-meta').textContent = metaEl ? metaEl.textContent.trim() : '';
    pFly.querySelector('.dpf-cta').textContent = slug === 'innoflex' ? 'Към Innoflex →' : 'Отвори →';

    pTargetW = Math.min(430, Math.max(340, Math.round(r.width * 1.48)));
    pTargetH = Math.min(300, Math.max(248, Math.round(r.height * 1.38)));
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;

    // Place instantly at socket (GPU transform ONLY — zero layout thrash)
    pFly.style.transition = 'none';
    pFly.style.width = pTargetW + 'px';
    pFly.style.height = pTargetH + 'px';
    pFly.style.opacity = '1';
    pFly.style.pointerEvents = 'none';
    pFly.style.transform = flipTransformFor(r, cx, cy, pTargetW, pTargetH);
    pFly.hidden = false;
    pBack.hidden = false;

    tile.classList.remove('is-snapping');
    tile.classList.add('is-detached');

    // Force one paint at socket before gliding smoothly to center
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (pSrc !== tile || pState !== 'opening') return;
        pFly.style.transition = 'transform 0.50s cubic-bezier(.22, 1.06, .36, 1), opacity 0.24s ease';
        pFly.style.transform = centerTransform(cx, cy, pTargetW, pTargetH);
        pBack.classList.add('is-open');
        clearTimeout(pEndTimer);
        pEndTimer = setTimeout(() => {
          if (pSrc !== tile) return;
          pState = 'open';
          pFly.style.pointerEvents = 'auto';
        }, 420);
      });
    });
  }

  function closePuzzle() {
    clearTimeout(pOpenTimer);
    clearTimeout(pCloseTimer);
    if (!pSrc || !pFly || pState === 'idle' || pState === 'closing') return;
    const tile = pSrc;
    pState = 'closing';
    pFly.style.pointerEvents = 'none';
    const r = tile.getBoundingClientRect();
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    pBack.classList.remove('is-open');
    pFly.style.transition = 'transform 0.42s cubic-bezier(.32, .06, .24, 1), opacity 0.28s ease';
    pFly.style.transform = flipTransformFor(r, cx, cy, pTargetW, pTargetH);

    clearTimeout(pEndTimer);
    pEndTimer = setTimeout(() => {
      if (pSrc !== tile) return;
      pFly.hidden = true;
      pBack.hidden = true;
      tile.classList.remove('is-detached');
      tile.classList.remove('is-snapping');
      void tile.offsetWidth;
      tile.classList.add('is-snapping');
      pSrc = null;
      pState = 'idle';
      setTimeout(() => tile.classList.remove('is-snapping'), 520);
      // If cursor is already resting on any brand tile when previous card finishes closing, open it immediately!
      if (pPtrX >= 0 && pPtrY >= 0) {
        const under = document.elementFromPoint(pPtrX, pPtrY);
        const nextTile = under && under.closest ? under.closest('.brands-grid .brand-tile') : null;
        if (nextTile) {
          pHoverTile = nextTile;
          clearTimeout(pOpenTimer);
          pOpenTimer = setTimeout(() => { if (pHoverTile === nextTile) openPuzzle(nextTile); }, 45);
        }
      }
    }, 410);
  }

  function resetInstant() {
    clearTimeout(pOpenTimer);
    clearTimeout(pCloseTimer);
    clearTimeout(pEndTimer);
    if (pSrc) { pSrc.classList.remove('is-detached', 'is-snapping'); pSrc = null; }
    if (pFly) { pFly.hidden = true; pFly.style.pointerEvents = 'none'; }
    if (pBack) { pBack.classList.remove('is-open'); pBack.hidden = true; }
    pState = 'idle';
  }

  function scheduleClose() {
    clearTimeout(pCloseTimer);
    pCloseTimer = setTimeout(closePuzzle, 160);
  }

  document.addEventListener('pointermove', (ev) => {
    pPtrX = ev.clientX; pPtrY = ev.clientY;
    const t = ev.target && ev.target.closest ? ev.target.closest('.brands-grid .brand-tile') : null;
    pHoverTile = t;
    // Recover instantly if mouse sits on a tile while state is idle (e.g., returned right after previous close)
    if (t && pState === 'idle' && !pOpenTimer) {
      pOpenTimer = setTimeout(() => { pOpenTimer = 0; if (pHoverTile === t && pState === 'idle') openPuzzle(t); }, 140);
    }
  }, { passive: true });

  document.addEventListener('pointerover', (ev) => {
    pPtrX = ev.clientX; pPtrY = ev.clientY;
    const tile = ev.target && ev.target.closest ? ev.target.closest('.brands-grid .brand-tile') : null;
    pHoverTile = tile;
    if (!tile) return;
    if (tile === pSrc) {
      clearTimeout(pCloseTimer);
      // If user re-entered the SAME tile while it was closing, smoothly reopen it instead of dropping it!
      if (pState === 'closing') {
        clearTimeout(pEndTimer);
        pState = 'opening';
        const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
        pFly.style.transition = 'transform 0.44s cubic-bezier(.22, 1.06, .36, 1), opacity 0.2s ease';
        pFly.style.transform = centerTransform(cx, cy, pTargetW, pTargetH);
        pBack.classList.add('is-open');
        pEndTimer = setTimeout(() => {
          if (pSrc !== tile) return;
          pState = 'open';
          pFly.style.pointerEvents = 'auto';
        }, 380);
      }
      return;
    }
    clearTimeout(pOpenTimer);
    pOpenTimer = setTimeout(() => { pOpenTimer = 0; if (pHoverTile === tile) openPuzzle(tile); }, 135);
  }, { passive: true });

  document.addEventListener('pointerout', (ev) => {
    const tile = ev.target && ev.target.closest ? ev.target.closest('.brands-grid .brand-tile') : null;
    if (!tile) return;
    if (tile === pHoverTile) pHoverTile = null;
    clearTimeout(pOpenTimer); pOpenTimer = 0;
    const to = ev.relatedTarget;
    if (to && (tile.contains(to) || (pFly && pFly.contains(to)))) return;
    if (pSrc === tile && (pState === 'open' || pState === 'opening')) scheduleClose();
  }, { passive: true });

  window.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && pState !== 'idle') closePuzzle(); });
  window.addEventListener('scroll', () => { if (pState !== 'idle') resetInstant(); }, { passive: true });
})();
