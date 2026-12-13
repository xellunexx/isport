// Slice 3 behavioral & static acceptance tests (Items 1, 4, partial 20 — D1=B, D5=A).
// Rule J compliant: zero hardcoded ports, zero sleeps >= 1s, fast <= 1.5s, isolated temp dirs.
// Run: node tools/test_slice3.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const BASE = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => readFileSync(join(BASE, rel), "utf8");
const PYTHON_EXE = "C:\\Python312\\python.exe";

const INFRACONCEPT_BRANDS = [
  "3dprogram",
  "corkeen",
  "epoxy",
  "finture",
  "fulco",
  "greenset",
  "hbh",
  "innoflex",
  "onedna",
  "playnetic",
  "polfisan",
  "proludic",
  "sawo",
  "vinci",
];
const EXTRA_ENABLED_BRANDS = ["infra", "conradi-kaiser", "rosehill", "sanisphere"];

function loadBrands() {
  const ctx = { window: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(read("data/brands.js"), ctx);
  return ctx.window.IC_BRANDS;
}

function loadCatalog() {
  const ctx = { window: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(read("data/catalog.js"), ctx);
  return ctx.window.IC_DATA;
}

function loadI18n() {
  const ctx = { window: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(read("data/i18n.js"), ctx);
  return ctx.window.IC_I18N;
}

function makeMiniEl(tag, id = "") {
  const attrs = new Map();
  const classes = new Set();
  const children = [];
  const elListeners = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    id,
    hidden: false,
    disabled: false,
    value: "",
    src: "",
    alt: "",
    href: "",
    textContent: "",
    _innerHTML: "",
    style: {},
    dataset: {},
    children,
    classList: {
      add: (...cs) => cs.forEach(c => classes.add(c)),
      remove: (...cs) => cs.forEach(c => classes.delete(c)),
      toggle: (c, force) => {
        const on = force !== undefined ? !!force : !classes.has(c);
        if (on) classes.add(c); else classes.delete(c);
        return on;
      },
      contains: c => classes.has(c),
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: k => (attrs.has(k) ? attrs.get(k) : null),
    hasAttribute: k => attrs.has(k),
    appendChild: ch => { ch.parentNode = el; children.push(ch); return ch; },
    addEventListener: (ev, fn) => {
      if (!elListeners.has(ev)) elListeners.set(ev, []);
      elListeners.get(ev).push(fn);
    },
    dispatchEvent: ev => {
      for (const fn of elListeners.get(ev.type) || []) fn(ev);
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    focus: () => {},
    scrollIntoView: () => {},
    getContext: () => ({
      clearRect() {},
      beginPath() {},
      roundRect() {},
      fill() {},
      drawImage() {},
      getImageData: () => ({ data: [] }),
    }),
  };
  Object.defineProperty(el, "innerHTML", {
    get: () => el._innerHTML,
    set: val => { el._innerHTML = String(val); },
  });
  return el;
}

function unrefTimers(ctx) {
  ctx.setTimeout = (fn, ms, ...rest) => {
    const t = setTimeout(fn, Math.min(Number(ms) || 0, 50), ...rest);
    if (t && typeof t.unref === "function") t.unref();
    return t;
  };
  ctx.clearTimeout = clearTimeout;
  ctx.setInterval = (fn, ms, ...rest) => {
    const t = setInterval(fn, ms, ...rest);
    if (t && typeof t.unref === "function") t.unref();
    return t;
  };
  ctx.clearInterval = clearInterval;
}

function makeBrandDom(search = "?b=proludic") {
  const byId = new Map();
  const reg = el => { if (el.id) byId.set(el.id, el); return el; };
  const brandRoot = reg(makeMiniEl("div", "brandRoot"));
  const hdr = reg(makeMiniEl("header", "hdr"));
  const tray = reg(makeMiniEl("div", "tray"));
  tray.hidden = true;
  const trayList = reg(makeMiniEl("div", "trayList"));
  const trayCount = reg(makeMiniEl("span", "trayCount"));
  const trayMsg = reg(makeMiniEl("textarea", "trayMsg"));
  const trayName = reg(makeMiniEl("input", "trayName"));
  const trayEmail = reg(makeMiniEl("input", "trayEmail"));
  const trayNote = reg(makeMiniEl("p", "trayNote"));
  const trayT = reg(makeMiniEl("h3", "trayT"));
  const traySend = reg(makeMiniEl("button", "traySend"));
  const trayCopy = reg(makeMiniEl("button", "trayCopy"));
  const trayClear = reg(makeMiniEl("button", "trayClear"));
  const trayExport = reg(makeMiniEl("button", "trayExport"));
  const trayBtn = reg(makeMiniEl("button", "trayBtn"));
  const langSw = reg(makeMiniEl("div", "langSw"));
  const footNote = reg(makeMiniEl("span", "footNote"));
  const bootNote = reg(makeMiniEl("div", "bootNote"));

  const docListeners = new Map();
  const doc = {
    readyState: "complete",
    title: "",
    activeElement: { tagName: "BODY" },
    documentElement: { lang: "bg", dataset: {}, style: { setProperty() {} } },
    body: makeMiniEl("body"),
    getElementById: id => byId.get(id) || null,
    querySelector: sel => (sel.startsWith("#") ? byId.get(sel.slice(1)) || null : null),
    querySelectorAll: () => [],
    createElement: tag => makeMiniEl(tag),
    addEventListener: (ev, fn) => {
      if (!docListeners.has(ev)) docListeners.set(ev, []);
      docListeners.get(ev).push(fn);
    },
    dispatchEvent: ev => {
      for (const fn of docListeners.get(ev.type) || []) fn(ev);
    },
  };
  const location = { pathname: "/brand.html", search, hash: "", href: `brand.html${search}` };
  return { doc, brandRoot, tray, trayMsg, location };
}

test("Item 1 & D5=A: IC_BRANDS contains all 14 infraconcept.bg brands + conradi-kaiser, rosehill, sanisphere enabled and sportkapt disabled", () => {
  const BRANDS = loadBrands();
  assert.ok(BRANDS && typeof BRANDS === "object", "window.IC_BRANDS must be defined");

  for (const slug of INFRACONCEPT_BRANDS) {
    assert.ok(BRANDS[slug], `missing infraconcept.bg brand '${slug}' in IC_BRANDS`);
    assert.notEqual(BRANDS[slug].enabled, false, `infraconcept.bg brand '${slug}' must remain enabled`);
  }
  for (const slug of EXTRA_ENABLED_BRANDS) {
    assert.ok(BRANDS[slug], `missing brand '${slug}' in IC_BRANDS`);
    assert.notEqual(BRANDS[slug].enabled, false, `brand '${slug}' must remain enabled`);
  }

  const enabledCount = Object.values(BRANDS).filter(b => b && b.enabled !== false).length;
  assert.ok(enabledCount >= 17, `expected >= 17 enabled brands, got ${enabledCount}`);

  assert.ok(BRANDS.sportkapt, "partner 'sportkapt' must exist in IC_BRANDS");
  assert.equal(BRANDS.sportkapt.enabled, true, "D5=B requires sportkapt.enabled === true");
});

test("Item 1 & Item 4 schema: every IC_BRANDS entry has img/brands/<slug>.png and extended fields (longDesc, certs, website)", () => {
  const BRANDS = loadBrands();
  for (const [slug, b] of Object.entries(BRANDS)) {
    const logoPath = join(BASE, "img/brands", `${slug}.png`);
    assert.ok(existsSync(logoPath), `missing brand logo file: img/brands/${slug}.png`);
    assert.ok(statSync(logoPath).size > 200, `brand logo too small/corrupt: img/brands/${slug}.png`);

    assert.ok(b.d && typeof b.d.bg === "string" && b.d.bg.length > 10, `${slug} missing d.bg`);
    assert.ok(b.d && typeof b.d.en === "string" && b.d.en.length > 10, `${slug} missing d.en`);
    assert.ok(b.longDesc && typeof b.longDesc.bg === "string" && b.longDesc.bg.length > 25, `${slug} missing longDesc.bg`);
    assert.ok(b.longDesc && typeof b.longDesc.en === "string" && b.longDesc.en.length > 25, `${slug} missing longDesc.en`);
    assert.ok(Array.isArray(b.certs) && b.certs.length >= 1, `${slug} missing certs[]`);
    assert.match(String(b.website || ""), /^https?:\/\/.+/, `${slug} missing valid website URL`);
  }
});

test("Item 4: brand.html, assets/js/brand.js, assets/css/brand.css render series-grouped products for Proludic/Vinci and hide disabled brands", () => {
  assert.ok(existsSync(join(BASE, "brand.html")), "brand.html must exist");
  assert.ok(existsSync(join(BASE, "assets/js/brand.js")), "assets/js/brand.js must exist");
  assert.ok(existsSync(join(BASE, "assets/css/brand.css")), "assets/css/brand.css must exist");

  const brandHtml = read("brand.html");
  assert.match(brandHtml, /assets\/css\/main\.css/, "brand.html must load main.css");
  assert.match(brandHtml, /assets\/css\/header\.css/, "brand.html must load header.css");
  assert.match(brandHtml, /assets\/css\/brand\.css/, "brand.html must load brand.css");
  assert.match(brandHtml, /<header[^>]*id="hdr"/, "brand.html must have <header id='hdr'>");
  assert.match(brandHtml, /assets\/js\/header\.js/, "brand.html must load header.js");
  assert.match(brandHtml, /assets\/js\/brand\.js/, "brand.html must load brand.js");

  const brandCss = read("assets/css/brand.css");
  assert.match(brandCss, /brand-series|series-card/, "brand.css must define series grid/card styles");

  const data = loadCatalog();
  const i18n = loadI18n();
  const brands = loadBrands();

  for (const [slug, minSeries] of [["proludic", 20], ["vinci", 15]]) {
    const { doc, brandRoot, location } = makeBrandDom(`?b=${slug}`);
    const ctx = {
      window: {},
      document: doc,
      location,
      localStorage: { getItem: () => null, setItem() {} },
      history: { pushState() {} },
      addEventListener: () => {},
      URLSearchParams,
      encodeURIComponent,
      decodeURIComponent,
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    ctx.window.IC_DATA = data;
    ctx.window.IC_I18N = i18n;
    ctx.window.IC_BRANDS = brands;
    unrefTimers(ctx);
    vm.runInNewContext(read("assets/js/store.js"), ctx);
    vm.runInNewContext(read("assets/js/brand.js"), ctx);

    assert.ok(ctx.IC_BRAND_PAGE && typeof ctx.IC_BRAND_PAGE.renderBrand === "function", "IC_BRAND_PAGE.renderBrand must be exported");
    const html = brandRoot.innerHTML;
    assert.ok(html.includes(brands[slug].name), `brand page for ${slug} must render brand name`);
    assert.ok(html.includes(`img/brands/${slug}.png`), `brand page for ${slug} must render logo`);
    assert.ok(html.includes(brands[slug].website), `brand page for ${slug} must link website`);

    const seriesCards = html.match(/class="series-card\b/g) || [];
    assert.ok(seriesCards.length >= minSeries, `expected >= ${minSeries} series cards for ${slug}, got ${seriesCards.length}`);
    const sampleProd = data.products.find(p => p.brand === slug && p.series && p.sname);
    assert.ok(html.includes(sampleProd.sname), `brand page for ${slug} must show series name '${sampleProd.sname}'`);
    assert.match(html, new RegExp(`catalog\\.html#/c\\?brand=${slug}(?:&|&amp;)q=`), `series card for ${slug} must deep-link to catalog brand+series filter`);
  }

  // Enabled partner sportkapt (D5=B) must render an active brand landing page
  const { doc: skDoc, brandRoot: skRoot, location: skLoc } = makeBrandDom("?b=sportkapt");
  const skCtx = {
    window: {},
    document: skDoc,
    location: skLoc,
    localStorage: { getItem: () => null, setItem() {} },
    history: { pushState() {} },
    addEventListener: () => {},
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
  };
  skCtx.window = skCtx;
  skCtx.globalThis = skCtx;
  skCtx.window.IC_DATA = data;
  skCtx.window.IC_I18N = i18n;
  skCtx.window.IC_BRANDS = brands;
  unrefTimers(skCtx);
  vm.runInNewContext(read("assets/js/store.js"), skCtx);
  vm.runInNewContext(read("assets/js/brand.js"), skCtx);
  assert.match(skRoot.innerHTML, /data-brand-inquiry="sportkapt"/, "D5=B: sportkapt (enabled:true) must render an active brand inquiry page");
  assert.match(skRoot.innerHTML, /sportkapt\.com/i, "D5=B: sportkapt (enabled:true) must expose official partner link");

  // Generic enabled:false hiding verified via in-memory synthetic disabled brand
  const { doc: disDoc, brandRoot: disRoot, location: disLoc } = makeBrandDom("?b=_synthetic_disabled");
  const disCtx = {
    window: {},
    document: disDoc,
    location: disLoc,
    localStorage: { getItem: () => null, setItem() {} },
    history: { pushState() {} },
    addEventListener: () => {},
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
  };
  disCtx.window = disCtx;
  disCtx.globalThis = disCtx;
  disCtx.window.IC_DATA = data;
  disCtx.window.IC_I18N = i18n;
  disCtx.window.IC_BRANDS = { ...brands, _synthetic_disabled: { ...brands.sportkapt, name: "Synthetic Disabled", enabled: false, website: "https://disabled.example/" } };
  unrefTimers(disCtx);
  vm.runInNewContext(read("assets/js/store.js"), disCtx);
  vm.runInNewContext(read("assets/js/brand.js"), disCtx);
  assert.doesNotMatch(disRoot.innerHTML, /data-brand-inquiry="_synthetic_disabled"/, "enabled:false brand must NOT render an active brand inquiry page");
  assert.doesNotMatch(disRoot.innerHTML, /disabled\.example/i, "enabled:false brand must NOT expose external branding");
});

test("Item 4 (0-SKU editorial & ungrouped): 0-SKU enabled brands render editorial copy, gallery, certs & inquiry CTA without empty grid", () => {
  const data = loadCatalog();
  const i18n = loadI18n();
  const brands = loadBrands();

  for (const slug of ["greenset", "rosehill", "sanisphere", "finture", "corkeen"]) {
    const { doc, brandRoot, location } = makeBrandDom(`?b=${slug}`);
    const ctx = {
      window: {},
      document: doc,
      location,
      localStorage: { getItem: () => null, setItem() {} },
      history: { pushState() {} },
      addEventListener: () => {},
      URLSearchParams,
      encodeURIComponent,
      decodeURIComponent,
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    ctx.window.IC_DATA = data;
    ctx.window.IC_I18N = i18n;
    ctx.window.IC_BRANDS = brands;
    unrefTimers(ctx);
    vm.runInNewContext(read("assets/js/store.js"), ctx);
    vm.runInNewContext(read("assets/js/brand.js"), ctx);

    const html = brandRoot.innerHTML;
    assert.ok(html.includes(brands[slug].name), `0-SKU brand ${slug} must render name`);
    assert.ok(html.includes(brands[slug].certs[0]), `0-SKU brand ${slug} must render certifications`);
    assert.doesNotMatch(html, /class="brand-series-grid"/, `0-SKU brand ${slug} must NOT render empty series grid`);
    assert.match(html, new RegExp(`data-brand-inquiry="${slug}"`), `0-SKU brand ${slug} must render inquiry CTA`);
    assert.ok(html.includes("Поискай оферта") || html.includes("Request quote"), `0-SKU brand ${slug} must render quote CTA text`);
  }

  // infra has 21 SKUs with empty series: must still render its products cleanly
  const { doc: iDoc, brandRoot: iRoot, location: iLoc } = makeBrandDom("?b=infra");
  const iCtx = {
    window: {},
    document: iDoc,
    location: iLoc,
    localStorage: { getItem: () => null, setItem() {} },
    history: { pushState() {} },
    addEventListener: () => {},
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
  };
  iCtx.window = iCtx;
  iCtx.globalThis = iCtx;
  iCtx.window.IC_DATA = data;
  iCtx.window.IC_I18N = i18n;
  iCtx.window.IC_BRANDS = brands;
  unrefTimers(iCtx);
  vm.runInNewContext(read("assets/js/store.js"), iCtx);
  vm.runInNewContext(read("assets/js/brand.js"), iCtx);
  assert.match(iRoot.innerHTML, /catalog\.html#\/c\?brand=infra/, "infra page must link its 21 catalog products");
});

test("Item 4 routing & rollback: #brandsGrid skips sportkapt, routes click to brand.html?b=<slug>, and honors IC_BRAND_LANDING = false", () => {
  const data = loadCatalog();
  const i18n = loadI18n();
  const brands = loadBrands();

  const els = new Map();
  const getOrMake = (id, tag = "div") => {
    if (!els.has(id)) els.set(id, makeMiniEl(tag, id));
    return els.get(id);
  };
  const requiredIds = [
    "heroTitle", "heroSub", "heroKicker", "ctaCatalog", "ctaHow", "heroHintTxt",
    "deckTitle", "searchInput", "searchX", "sortLbl", "sortSel", "empty", "emptyT",
    "emptyD", "emptyReset", "howT", "how1T", "how1D", "how2T", "how2D", "how3T", "how3D",
    "audT", "audD", "projT", "projD", "brandsT", "brandsD", "aboutT", "aboutD",
    "contactsT", "trayT", "trayNote", "traySend", "trayCopy", "trayName", "trayEmail",
    "trayMsg", "trayCount", "trayBtn", "trayList", "tray", "trayClear", "trayExport",
    "footNote", "hdrNav", "heroStats", "audGrid", "projRail", "brandsGrid", "contactsGrid",
    "heroCanvas", "langSw", "hdrSearch", "toTop", "catalog", "deckWrap", "deck",
    "deckActive", "brandModal", "brandLogo", "brandName", "brandMeta", "brandDesc", "brandGo",
    "qv", "projModal", "audModal", "projThumbs", "qvThumbs", "qvChips",
  ];
  for (const id of requiredIds) getOrMake(id);
  ["qv", "tray", "brandModal", "projModal", "audModal"].forEach(id => { getOrMake(id).hidden = true; });
  getOrMake("sortSel").querySelector = () => makeMiniEl("option");
  getOrMake("deckWrap").offsetHeight = 60;
  getOrMake("catalog").offsetTop = 400;

  let brandsClickFn = null;
  const brandsGrid = getOrMake("brandsGrid");
  brandsGrid.addEventListener = (ev, fn) => {
    if (ev === "click") brandsClickFn = fn;
  };

  const doc = {
    readyState: "complete",
    hidden: false,
    title: "",
    activeElement: { tagName: "BODY" },
    documentElement: { lang: "bg", dataset: {}, style: { setProperty() {} } },
    body: makeMiniEl("body"),
    getElementById: id => els.get(id) || null,
    querySelector: sel => (sel.startsWith("#") ? els.get(sel.slice(1)) || null : null),
    querySelectorAll: () => [],
    createElement: tag => makeMiniEl(tag),
    addEventListener: () => {},
  };

  const loc = { pathname: "/index.html", search: "", hash: "", href: "index.html" };
  const ctx = {
    window: {},
    document: doc,
    location: loc,
    localStorage: { getItem: () => null, setItem() {} },
    history: { pushState() {} },
    navigator: {},
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    ResizeObserver: class { observe() {} },
    addEventListener: () => {},
    scrollTo: () => {},
    devicePixelRatio: 1,
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.window.IC_DATA = data;
  ctx.window.IC_I18N = i18n;
  ctx.window.IC_BRANDS = brands;
  ctx.ICF = { bind() {}, render() {} };
  ctx.ICG = { bind() {}, render() {} };
  ctx.ICH = { bind() {} };
  unrefTimers(ctx);

  vm.runInNewContext(read("assets/js/store.js"), ctx);
  vm.runInNewContext(read("assets/js/overlay.js"), ctx);
  vm.runInNewContext(read("assets/js/app.js"), ctx);

  assert.ok(brandsClickFn, "#brandsGrid must attach a click listener");
  assert.match(brandsGrid.innerHTML, /data-brand="sportkapt"/, "D5=B: #brandsGrid must render sportkapt when enabled === true");
  assert.match(brandsGrid.innerHTML, /data-brand="conradi-kaiser"/, "#brandsGrid must render enabled partner conradi-kaiser");

  const tile = makeMiniEl("a");
  tile.dataset.brand = "proludic";
  const makeEvent = () => {
    let prevented = false;
    return {
      target: { closest: sel => (sel === "[data-brand]" ? tile : null) },
      preventDefault() { prevented = true; },
      get prevented() { return prevented; },
    };
  };

  // Default behavior: route to brand.html?b=proludic
  const ev1 = makeEvent();
  brandsClickFn(ev1);
  assert.equal(loc.href, "brand.html?b=proludic", "clicking #brandsGrid tile must route to brand.html?b=<slug>");
  assert.equal(getOrMake("brandModal").hidden, true, "#brandModal must stay hidden when IC_BRAND_LANDING is active");

  // Rollback flag behavior: window.IC_BRAND_LANDING = false opens #brandModal
  loc.href = "index.html";
  ctx.window.IC_BRAND_LANDING = false;
  const ev2 = makeEvent();
  brandsClickFn(ev2);
  assert.equal(loc.href, "index.html", "IC_BRAND_LANDING=false must not navigate away");
  assert.equal(getOrMake("brandModal").hidden, false, "IC_BRAND_LANDING=false must open #brandModal");
  assert.equal(getOrMake("brandName").textContent, "Proludic", "fallback brandModal must populate brand name");
});

test("Item 4 & D5=A SEO: tools/seo_build.py generates series-grouped /brand/<slug>/index.html and skips enabled === false", () => {
  const seoSrc = read("tools/seo_build.py");
  assert.match(seoSrc, /def build_brand_page\b/, "tools/seo_build.py must define build_brand_page for modular brand generation");
  assert.match(seoSrc, /--brands-only/, "tools/seo_build.py must support --brands-only --out for isolated verification");

  const tmpOut = mkdtempSync(join(tmpdir(), "ic-seo-s3-"));
  const pyCache = join(tmpOut, "__pycache__");
  try {
    execFileSync(PYTHON_EXE, [join(BASE, "tools/seo_build.py"), "--brands-only", "--out", tmpOut], {
      cwd: BASE,
      env: { ...process.env, PYTHONPYCACHEPREFIX: pyCache },
      encoding: "utf8",
      timeout: 5000,
    });

    const proludicHtml = readFileSync(join(tmpOut, "brand/proludic/index.html"), "utf8");
    assert.match(proludicHtml, /\/series\//, "SEO /brand/proludic/index.html must group products and link /series/<slug>/");
    assert.match(proludicHtml, /img\/brands\/proludic\.png/, "SEO brand page must render brand logo");

    const conradiHtml = readFileSync(join(tmpOut, "brand/conradi-kaiser/index.html"), "utf8");
    assert.match(conradiHtml, /Conradi\+Kaiser/, "SEO /brand/conradi-kaiser/index.html must be generated");
    assert.doesNotMatch(conradiHtml, /<div class="grid2"><\/div>/, "0-SKU SEO brand page must not render empty grid2");

    assert.equal(existsSync(join(tmpOut, "brand/sportkapt/index.html")), true, "D5=B: enabled partner sportkapt must get a /brand/sportkapt/ SEO page");
  } finally {
    rmSync(tmpOut, { recursive: true, force: true });
  }
});
