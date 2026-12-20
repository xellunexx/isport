/* Innoflex — Cursor-Tracked Sheen, Micro-Rewards & Scroll Settle */
(function () {
  if (typeof window === 'undefined' || !document.documentElement) return;
  const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en') || location.pathname.includes('/en/');
  const WHISPERS = isEn
    ? ['EN 1177', 'SBR / EPDM', 'Made in BG', 'Shock-Absorbing', 'Weatherproof']
    : ['БДС EN 1177', 'SBR / EPDM', 'BG производство', 'Ударопоглъщаща', 'UV устойчива'];

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  let rafId = 0, pendingEl = null, px = 0, py = 0;
  function flush() {
    rafId = 0;
    if (!pendingEl) return;
    const r = pendingEl.getBoundingClientRect();
    if (r.width && r.height) {
      pendingEl.style.setProperty('--mx', ((px - r.left) / r.width * 100).toFixed(1) + '%');
      pendingEl.style.setProperty('--my', ((py - r.top) / r.height * 100).toFixed(1) + '%');
    }
    pendingEl = null;
  }

  const io = (!REDUCED && 'IntersectionObserver' in window)
    ? new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('dp-in');
        io.unobserve(e.target);
      }
    }, { rootMargin: '0px 0px -24px 0px', threshold: 0.04 })
    : null;

  function boot() {
    const cards = document.querySelectorAll('.cat-tile, .prod-card, .str-item, .pbox');
    cards.forEach((card, i) => {
      const h = hashStr(card.getAttribute('href') || card.textContent.slice(0, 28) || String(i));
      card.classList.add('dp-sheen');
      if ((card.classList.contains('cat-tile') || card.classList.contains('prod-card')) && (h % 3) === 0 && !card.querySelector('.dp-whisper')) {
        const chip = document.createElement('span');
        chip.className = 'dp-whisper';
        chip.setAttribute('aria-hidden', 'true');
        chip.textContent = WHISPERS[(h >>> 4) % WHISPERS.length];
        card.appendChild(chip);
      }
      if (io && (card.classList.contains('cat-tile') || card.classList.contains('prod-card'))) {
        card.classList.add('dp-reveal');
        io.observe(card);
      }
    });
    if (!REDUCED) {
      document.addEventListener('pointermove', (ev) => {
        const c = ev.target && ev.target.closest ? ev.target.closest('.dp-sheen') : null;
        if (!c) return;
        pendingEl = c; px = ev.clientX; py = ev.clientY;
        if (!rafId) rafId = requestAnimationFrame(flush);
      }, { passive: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
