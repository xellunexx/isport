/* content.js — merges IC_CONTENT overrides into the live site at boot.
   Runs after all data/*.js files, before page scripts. Contract:
     strings[key] = {lang: text}  → merged into IC_I18N.t (ICT picks them up)
     news = [...]                → replaces window.IC_NEWS wholesale (null = keep base)
     posts = [...]               → replaces window.IC_POSTS wholesale
     audience[slug] = {paras,imgs,url} → merged into IC_DATA.targets[slug]
     images[match] = url         → rewrites img/video src whose path ends with match
   Every merge is isolated — a malformed section can never break the site. */
(function () {
  const C = window.IC_CONTENT || {};
  const stats = { strings: 0, news: 0, posts: 0, audience: 0, images: 0 };
  window.IC_OVR = stats;

  // 1) i18n string overrides
  try {
    const T = window.IC_I18N && window.IC_I18N.t;
    const S = C.strings || {};
    for (const key of Object.keys(S)) {
      const ov = S[key] || {};
      for (const lang of Object.keys(ov)) {
        if (!T[lang]) T[lang] = {};
        if (ov[lang] != null && ov[lang] !== "") { T[lang][key] = ov[lang]; stats.strings++; }
      }
    }
  } catch (e) {}

  // 2) news / posts wholesale replacement
  try {
    if (Array.isArray(C.news) && C.news.length) { window.IC_NEWS = C.news; stats.news = C.news.length; }
  } catch (e) {}
  try {
    if (Array.isArray(C.posts) && C.posts.length) { window.IC_POSTS = C.posts; stats.posts = C.posts.length; }
  } catch (e) {}

  // 3) audience record overrides into IC_DATA.targets
  try {
    const A = C.audience || {};
    const tgts = window.IC_DATA && window.IC_DATA.targets;
    if (tgts && Object.keys(A).length) {
      for (const t of tgts) {
        const ov = A[t.slug];
        if (!ov) continue;
        for (const k of ["paras", "imgs", "url", "title"]) if (ov[k] != null) t[k] = ov[k];
        stats.audience++;
      }
    }
  } catch (e) {}

  // 4) image url overrides — suffix match on the resolved path
  try {
    const MAP = C.images || {};
    const keys = Object.keys(MAP);
    if (keys.length) {
      const norm = s => String(s || "").split("?")[0].replace(/^https?:\/\/[^/]+/i, "");
      const hit = src => {
        const p = norm(src);
        for (const k of keys) { const kk = norm(k); if (p === kk || p.endsWith("/" + kk) || p.endsWith(kk)) return MAP[k]; }
        return null;
      };
      const fix = el => {
        if (!el || !el.src) return;
        const r = hit(el.src);
        if (r && el.src !== r) el.src = r;
      };
      const scan = root => root.querySelectorAll && root.querySelectorAll("img[src],video[src]").forEach(fix);
      const mo = new MutationObserver(muts => {
        for (const m of muts) for (const n of m.addedNodes) {
          if (n.nodeType === 1) { if (n.matches && n.matches("img[src],video[src]")) fix(n); if (n.querySelectorAll) scan(n); }
        }
        for (const m of muts) if (m.type === "attributes" && m.target && (m.target.tagName === "IMG" || m.target.tagName === "VIDEO")) fix(m.target);
      });
      mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => scan(document));
      else scan(document);
      stats.images = keys.length;
    }
  } catch (e) {}
})();
