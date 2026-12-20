(function () {
  'use strict';

  const root = window;
  const syncLang = () => {
    const raw = (root.IC?.lang || document.documentElement?.lang || 'bg').toLowerCase();
    root.STATE.lang = raw.startsWith('bg') ? 'bg' : 'en';
    return root.STATE.lang;
  };
  root.STATE = root.STATE || { mode: 'sports', lang: 'bg', sportsAvailable: true };
  root.STATE.mode = 'sports';
  syncLang();
  root.STATE.sportsAvailable = true;
  root.I18N = root.I18N || { en: {}, bg: {} };
  root.I18N.en = root.I18N.en || {};
  root.I18N.bg = root.I18N.bg || {};
  root.I18N.en.actions = Object.assign({ back: "Back" }, root.I18N.en.actions || {});
  root.I18N.bg.actions = Object.assign({ back: "Назад" }, root.I18N.bg.actions || {});

  function deepGet(obj, path) { return String(path).split('.').reduce((a, k) => a?.[k], obj); }
  function interpolate(value, vars = {}) {
    return String(value ?? '').replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);
  }
  root.t = function (path, vars = {}) {
    const dict = root.I18N[root.STATE.lang] || root.I18N.en;
    const value = deepGet(dict, path) ?? deepGet(root.I18N.en, path) ?? path;
    return interpolate(value, vars);
  };
  root.$ = (selector, scope = document) => scope.querySelector(selector);
  root.$$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  root.esc = function (value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  };
  root.notify = function (title, message) {
    const text = [title, message].filter(Boolean).join(' — ');
    if (text) window.setTimeout(() => window.alert(text), 0);
  };

  const savedKey = 'ic.configurator.saved';
  const readSaved = () => {
    try {
      const value = JSON.parse(localStorage.getItem(savedKey) || '[]');
      return Array.isArray(value) ? value : [];
    } catch { return []; }
  };
  const writeSaved = value => localStorage.setItem(savedKey, JSON.stringify(value));
  const catalog = () => Array.isArray(root.IC_DATA?.products) ? root.IC_DATA.products : [];
  const mapProduct = p => ({
    id: String(p.id), cat: p.cat || '', name: p.n || String(p.id), brand: p.brand || '',
    purp: p.purp || '', age_min: Array.isArray(p.age) ? p.age[0] : 0, age_max: Array.isArray(p.age) ? p.age[1] : 99,
    age: Array.isArray(p.age) ? p.age : [0, 99], dims: p.sp?.d || null, fall: p.sp?.f || null,
    zone_m2: p.sp?.z || null, mats: Array.isArray(p.mats) ? p.mats : [], images: Array.isArray(p.img) ? p.img : [], cutout: false
  });
  root.api = function (path, opts = {}) {
    const url = String(path || '');
    if (url === '/api/sports/options') {
      return Promise.resolve(root.IC_SPORTS_OPTIONS || { sports: [], surfaces: [], fencing: {}, lighting: {}, extras: [] });
    }
    if (url.startsWith('/api/sports/catalog')) {
      const query = new URLSearchParams(url.split('?')[1] || '');
      const cats = new Set((query.get('cat') || '').split(',').map(x => x.trim()).filter(Boolean));
      let products = catalog().map(mapProduct);
      if (cats.size) products = products.filter(p => cats.has(String(p.cat)));
      return Promise.resolve(products);
    }
    if (url === '/api/sports/configurations') {
      return Promise.resolve(readSaved());
    }
    if (url.startsWith('/api/sports/configuration?id=')) {
      const id = decodeURIComponent(url.split('=')[1] || '');
      const found = readSaved().find(x => String(x.id) === String(id));
      return found ? Promise.resolve(found) : Promise.reject(new Error('Конфигурацията не е намерена.'));
    }
    if (url === '/api/sports/configuration' && String(opts.method || 'GET').toUpperCase() === 'POST') {
      return Promise.resolve().then(() => {
        const body = typeof opts.body === 'string' ? JSON.parse(opts.body || '{}') : (opts.body || {});
        const rows = readSaved();
        const id = String(Date.now());
        const record = { id, name: String(body.name || 'Конфигурация'), config: body.config || {}, updated_at: new Date().toISOString() };
        rows.push(record); writeSaved(rows); return { ok: true, id };
      });
    }
    return Promise.reject(new Error('Неподдържана локална заявка.'));
  };

  let rendered = false;
  let renderedLang = null;
  let pushedCfgHistory = false;
  function openConfigurator(event, presetSport, extraOpts) {
    event?.preventDefault();
    event?.stopImmediatePropagation();
    const overlay = document.getElementById('cfg');
    const mount = document.getElementById('cfgRoot');
    if (!overlay || !mount) return;
    const wasHidden = overlay.hidden;
    const curLang = syncLang();
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    if (wasHidden && !(history.state && history.state.icCfg)) {
      try {
        history.pushState(Object.assign({}, history.state || {}, { icCfg: true }), '', location.pathname + location.search + '#cfg' + (presetSport ? '=' + encodeURIComponent(presetSport) : ''));
        pushedCfgHistory = true;
      } catch {}
    }
    if ((!rendered || renderedLang !== curLang) && root.SportsView?.render) {
      rendered = true;
      renderedLang = curLang;
      root.SportsView.render(mount);
    }
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
      if (extraOpts && extraOpts.sharedConfig && root.SportsView?.loadSharedConfig) {
        root.SportsView.loadSharedConfig(extraOpts.sharedConfig);
        return;
      }
      if (presetSport) {
        if (root.SportsView?.selectSport) {
          root.SportsView.selectSport(presetSport, extraOpts && extraOpts.addProductId);
        } else {
          const pick = () => {
            const btn = mount.querySelector(`[data-sp-sport="${presetSport}"]`);
            if (btn) { btn.click(); return; }
            setTimeout(pick, 120);
          };
          setTimeout(pick, 80);
        }
      }
    });
  }
  root.openSportsConfigurator = (presetSport, extraOpts) => openConfigurator(null, presetSport, extraOpts);
  function hideOverlayOnly() {
    const overlay = document.getElementById('cfg');
    if (overlay) overlay.hidden = true;
    document.body.style.overflow = '';
  }
  function closeConfigurator() {
    const overlay = document.getElementById('cfg');
    if (!overlay || overlay.hidden) return;
    if (pushedCfgHistory && history.state && history.state.icCfg) {
      pushedCfgHistory = false;
      history.back();
      return;
    }
    hideOverlayOnly();
    if (/^#cfg/.test(location.hash || '')) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch {}
    }
  }
  function bind() {
    window.addEventListener('popstate', () => {
      const overlay = document.getElementById('cfg');
      if (overlay && !overlay.hidden) {
        pushedCfgHistory = false;
        hideOverlayOnly();
      }
    });
    const hero = document.getElementById('diyOpenHero');
    if (hero) hero.addEventListener('click', event => openConfigurator(event, 'open_park'), true);
    document.addEventListener('click', event => {
      const t = event.target.closest('[data-open-cfg]');
      if (!t) return;
      openConfigurator(event, t.dataset.openCfg || '');
    }, true);
    const overlay = document.getElementById('cfg');
    overlay?.addEventListener('click', event => {
      if (event.target.closest('[data-close]')) closeConfigurator();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !document.getElementById('cfg')?.hidden) {
        if (root.SportsView?.isExpanded?.()) {
          root.SportsView.setExpanded(false, { manual: true });
          return;
        }
        closeConfigurator();
      }
    });
    // Support deep-linking:
    //  1) #cfg3d=<base64url> — full shareable 3D configuration link
    //  2) #cfg[=<sport>][&add=<productId>] — preset or "Place in 3D park" from product.html
    const hash = location.hash || '';
    const mShare = /^#cfg3d=([A-Za-z0-9_-]+)$/.exec(hash);
    if (mShare) {
      setTimeout(() => {
        const cfg = root.SportsView?.decodeShareConfig?.(mShare[1]);
        if (cfg) openConfigurator(null, '', { sharedConfig: cfg });
      }, 320);
      return;
    }
    const m = /^#cfg(?:=([a-z0-9_]+))?(?:&add=([^&]+))?$/i.exec(hash);
    if (m) {
      const sport = m[1] || '';
      const addId = m[2] ? decodeURIComponent(m[2]) : '';
      setTimeout(() => openConfigurator(null, sport, addId ? { addProductId: addId } : null), 320);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
