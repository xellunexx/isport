// Slice 7 (Items 8, 9 — D1=B: Rosehill Group & Sanisphere standalone-capable sub-brand hubs).
// Rule J compliant: zero hardcoded ports, zero sleeps >= 1s, fast <= 1.5s, vm timers unref'd.
// Run: node tools/test_slice7.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const BASE = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => readFileSync(join(BASE, rel), "utf8");

const ROSEHILL_DIVISIONS = ["tpv", "highways", "rail", "security", "energy", "drainage", "chemicals"];
const SANISPHERE_RANGES = ["Sanilight", "Sanimagine", "Sanimax", "Sanipop", "Saniter"];

const EXT_MEDIA_HOTLINK_RE = /(?:src|poster)\s*=\s*["']https?:\/\/[^"']*(?:rosehill\.group|sanisphere-fr\.com)/i;
const EXT_IMG_URL_RE = /https?:\/\/[^\s"'`)]*(?:rosehill\.group|sanisphere-fr\.com)[^\s"'`)]*\.(?:webp|png|jpe?g|gif|svg|avif)/i;

function unrefTimers(ctx) {
  ctx.setTimeout = (...a) => { const t = globalThis.setTimeout(...a); t.unref?.(); return t; };
  ctx.setInterval = (...a) => { const t = globalThis.setInterval(...a); t.unref?.(); return t; };
  ctx.clearTimeout = t => globalThis.clearTimeout(t);
  ctx.clearInterval = t => globalThis.clearInterval(t);
}

function loadWindowScript(rel, extraCtx = {}) {
  const ctx = { window: {}, ...extraCtx };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  unrefTimers(ctx);
  vm.runInNewContext(read(rel), ctx);
  return ctx;
}

function makeMiniEl(id = "", dataset = {}) {
  const attrs = {};
  const listeners = {};
  return {
    id,
    dataset: { ...dataset },
    innerHTML: "",
    hidden: false,
    textContent: "",
    className: "",
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return attrs[k] ?? null; },
    addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
    _attrs: attrs,
    _listeners: listeners,
  };
}

test("Item 8 & 9 (Shell & Assets): rosehill/index.html & sanisphere/index.html use relative ../ paths and 100% self-hosted img/hubs/*.webp", () => {
  const requiredFiles = [
    "rosehill/index.html",
    "sanisphere/index.html",
    "data/hub-rosehill.js",
    "data/hub-sanisphere.js",
    "assets/css/hub.css",
    "assets/js/hub.js",
  ];
  for (const rel of requiredFiles) {
    assert.ok(existsSync(join(BASE, rel)), `missing required Slice 7 file: ${rel}`);
  }

  for (const [slug, page, dataRel] of [
    ["rosehill", "rosehill/index.html", "data/hub-rosehill.js"],
    ["sanisphere", "sanisphere/index.html", "data/hub-sanisphere.js"],
  ]) {
    const html = read(page);
    assert.match(html, /id=["']hdr["']/, `${page} must include #hdr`);
    assert.match(html, /id=["']ftr["']/, `${page} must include #ftr`);
    assert.match(html, /id=["']hubRoot["']/, `${page} must include #hubRoot`);
    assert.match(html, /\.\.\/assets\/css\/main\.css/, `${page} must load ../assets/css/main.css`);
    assert.match(html, /\.\.\/assets\/css\/header\.css/, `${page} must load ../assets/css/header.css`);
    assert.match(html, /\.\.\/assets\/css\/corporate-pages\.css/, `${page} must load ../assets/css/corporate-pages.css`);
    assert.match(html, /\.\.\/assets\/css\/hub\.css/, `${page} must load ../assets/css/hub.css`);
    assert.match(html, /\.\.\/assets\/js\/header\.js/, `${page} must load ../assets/js/header.js`);
    assert.match(html, /\.\.\/assets\/js\/footer\.js/, `${page} must load ../assets/js/footer.js`);
    assert.match(html, /\.\.\/assets\/js\/forms\.js/, `${page} must load ../assets/js/forms.js`);
    assert.match(html, /\.\.\/assets\/js\/hub\.js/, `${page} must load ../assets/js/hub.js`);
    assert.match(html, new RegExp(`\\.\\.\\/${dataRel.replace("/", "\\/")}`), `${page} must load ../${dataRel}`);
    assert.doesNotMatch(html, EXT_MEDIA_HOTLINK_RE, `${page} must not hotlink external rosehill/sanisphere media`);
    assert.doesNotMatch(html, EXT_IMG_URL_RE, `${page} must not embed external rosehill/sanisphere image URLs`);
    assert.doesNotMatch(html, /hubspot|hsforms\.net/i, `${page} must not contain HubSpot embeds`);

    // Check data file and CSS for zero external image hotlinks
    const dataRaw = read(dataRel);
    assert.doesNotMatch(dataRaw, EXT_IMG_URL_RE, `${dataRel} must not embed external image URLs`);
    for (const m of dataRaw.matchAll(/["'](img\/hubs\/[a-z0-9\-_/]+\.webp)["']/gi)) {
      const full = join(BASE, m[1]);
      assert.ok(existsSync(full), `missing self-hosted WebP image ${m[1]} referenced in ${dataRel}`);
      assert.ok(statSync(full).size > 200, `self-hosted WebP image ${m[1]} appears empty/corrupt`);
    }
  }

  const cssRaw = read("assets/css/hub.css");
  assert.doesNotMatch(cssRaw, EXT_IMG_URL_RE, "assets/css/hub.css must not hotlink external images");
});

test("Item 8 (Rosehill Group): data/hub-rosehill.js covers all 7 polymer/infrastructure divisions with BG+EN copy and local WebP", () => {
  assert.ok(existsSync(join(BASE, "data/hub-rosehill.js")), "data/hub-rosehill.js must exist");
  const ctx = loadWindowScript("data/hub-rosehill.js");
  const hub = ctx.IC_HUB_ROSEHILL;
  assert.ok(hub && typeof hub === "object", "window.IC_HUB_ROSEHILL must be defined");
  assert.equal(hub.slug, "rosehill");
  assert.ok(hub.heroImg && hub.heroImg.startsWith("img/hubs/rosehill/") && hub.heroImg.endsWith(".webp"), "Rosehill heroImg must be local img/hubs/rosehill/*.webp");
  assert.ok(existsSync(join(BASE, hub.heroImg)), `Rosehill heroImg missing on disk: ${hub.heroImg}`);
  assert.ok(hub.repBadge && /Инфра Концепт/i.test(hub.repBadge.bg || ""), "Rosehill hub must state Infraconcept official representation in BG");

  assert.ok(Array.isArray(hub.divisions), "IC_HUB_ROSEHILL.divisions must be an array");
  assert.equal(hub.divisions.length, 7, `Rosehill must have exactly 7 divisions, got ${hub.divisions.length}`);
  const ids = hub.divisions.map(d => d.id);
  for (const divId of ROSEHILL_DIVISIONS) {
    assert.ok(ids.includes(divId), `Rosehill missing required division: ${divId}`);
  }
  for (const div of hub.divisions) {
    assert.ok(div.name && div.name.bg && div.name.en, `division ${div.id} must have bg and en names`);
    assert.ok(div.summary && div.summary.bg && div.summary.bg.length >= 40, `division ${div.id} must have substantive BG summary`);
    assert.ok(div.summary.en && div.summary.en.length >= 30, `division ${div.id} must have substantive EN summary`);
    assert.ok(Array.isArray(div.applications) && div.applications.length >= 2, `division ${div.id} must list >= 2 applications`);
    assert.ok(div.img && div.img.startsWith("img/hubs/rosehill/") && div.img.endsWith(".webp"), `division ${div.id} must use local img/hubs/rosehill/*.webp`);
    assert.ok(existsSync(join(BASE, div.img)), `division ${div.id} image missing on disk: ${div.img}`);
  }
});

test("Item 9 (Sanisphere): data/hub-sanisphere.js covers 5 dry-toilet ranges, 5 contexts, 3 services & patented tech in BG", () => {
  assert.ok(existsSync(join(BASE, "data/hub-sanisphere.js")), "data/hub-sanisphere.js must exist");
  const ctx = loadWindowScript("data/hub-sanisphere.js");
  const hub = ctx.IC_HUB_SANISPHERE;
  assert.ok(hub && typeof hub === "object", "window.IC_HUB_SANISPHERE must be defined");
  assert.equal(hub.slug, "sanisphere");
  assert.ok(hub.heroImg && hub.heroImg.startsWith("img/hubs/sanisphere/") && hub.heroImg.endsWith(".webp"), "Sanisphere heroImg must be local img/hubs/sanisphere/*.webp");
  assert.ok(existsSync(join(BASE, hub.heroImg)), `Sanisphere heroImg missing on disk: ${hub.heroImg}`);
  assert.ok(hub.repBadge && /Инфра Концепт/i.test(hub.repBadge.bg || ""), "Sanisphere hub must state Infraconcept official representation in BG");

  // 5 ranges
  assert.ok(Array.isArray(hub.ranges) && hub.ranges.length === 5, `Sanisphere must have 5 dry-toilet ranges, got ${hub.ranges?.length}`);
  const rangeNames = hub.ranges.map(r => r.name);
  for (const rName of SANISPHERE_RANGES) {
    assert.ok(rangeNames.includes(rName), `Sanisphere missing required range: ${rName}`);
  }
  for (const r of hub.ranges) {
    assert.ok(r.summary && r.summary.bg && r.summary.bg.length >= 35, `range ${r.name} must have substantive BG copy`);
    assert.ok(r.img && r.img.startsWith("img/hubs/sanisphere/") && r.img.endsWith(".webp"), `range ${r.name} must use local img/hubs/sanisphere/*.webp`);
    assert.ok(existsSync(join(BASE, r.img)), `range ${r.name} image missing on disk: ${r.img}`);
  }

  // 5 installation contexts
  assert.ok(Array.isArray(hub.contexts) && hub.contexts.length === 5, `Sanisphere must have 5 installation contexts, got ${hub.contexts?.length}`);
  for (const c of hub.contexts) {
    assert.ok(c.title && c.title.bg && c.desc && c.desc.bg, `Sanisphere context ${c.id} must have BG title and desc`);
  }

  // 3 services
  assert.ok(Array.isArray(hub.services) && hub.services.length === 3, `Sanisphere must have 3 services, got ${hub.services?.length}`);
  for (const s of hub.services) {
    assert.ok(s.title && s.title.bg && s.desc && s.desc.bg, `Sanisphere service ${s.id} must have BG title and desc`);
  }

  // Patented technology
  assert.ok(hub.technology && Array.isArray(hub.technology.pillars) && hub.technology.pillars.length >= 3, "Sanisphere must document >= 3 patented technology pillars");
  const techBlob = JSON.stringify(hub.technology).toLowerCase();
  assert.ok(techBlob.includes("вентилац") || techBlob.includes("ventilation"), "Sanisphere technology must cover natural ventilation");
  assert.ok(techBlob.includes("вермикомпост") || techBlob.includes("компост") || techBlob.includes("vermicompost"), "Sanisphere technology must cover aerobic vermicomposting");
});

test("Item 8 & 9 (Renderer): assets/js/hub.js renders both Rosehill & Sanisphere hubs with ../ paths and native inquiry hook", () => {
  assert.ok(existsSync(join(BASE, "assets/js/hub.js")), "assets/js/hub.js must exist");

  for (const [slug, dataRel, expectedTokens] of [
    ["rosehill", "data/hub-rosehill.js", ["Rosehill TPV", "Highways", "Rail", "Security", "Energy", "Drainage", "Chemicals", "../img/hubs/rosehill/", "../kontakti.html", "data-ic-form"]],
    ["sanisphere", "data/hub-sanisphere.js", ["Sanilight", "Sanimagine", "Sanimax", "Sanipop", "Saniter", "../img/hubs/sanisphere/", "../kontakti.html", "data-ic-form"]],
  ]) {
    const rootEl = makeMiniEl("hubRoot", { hub: slug, prefix: "../" });
    const doc = {
      readyState: "complete",
      title: "",
      documentElement: { lang: "bg", dataset: {} },
      getElementById: id => (id === "hubRoot" ? rootEl : null),
      addEventListener: () => {},
      querySelectorAll: () => [],
    };
    const ctx = {
      window: {},
      document: doc,
      location: { pathname: `/${slug}/`, search: "" },
      encodeURIComponent,
      decodeURIComponent,
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    unrefTimers(ctx);

    vm.runInNewContext(read(dataRel), ctx);
    vm.runInNewContext(read("assets/js/hub.js"), ctx);

    assert.ok(ctx.IC_HUB && typeof ctx.IC_HUB.render === "function", "window.IC_HUB.render must be exported");
    const html = rootEl.innerHTML;
    assert.ok(html.length > 1000, `rendered ${slug} hub HTML must be rich (>1000 chars), got ${html.length}`);
    for (const tok of expectedTokens) {
      assert.ok(html.includes(tok), `rendered ${slug} hub missing expected token: ${tok}`);
    }
    assert.doesNotMatch(html, EXT_MEDIA_HOTLINK_RE, `rendered ${slug} hub must not contain external media hotlinks`);
  }
});

test("Item 8 & 9 (Subdir Shell): IC_HEADER and IC_FOOTER mount cleanly inside /rosehill/ & /sanisphere/ with ../ prefix links", () => {
  for (const slug of ["rosehill", "sanisphere"]) {
    const hdr = makeMiniEl("hdr", { prefix: "../" });
    const ftr = makeMiniEl("ftr", { prefix: "../" });
    const doc = {
      readyState: "complete",
      documentElement: { lang: "bg", dataset: {} },
      getElementById: id => (id === "hdr" ? hdr : id === "ftr" ? ftr : null),
      addEventListener: () => {},
      querySelectorAll: () => [],
    };
    const ctx = {
      window: {},
      document: doc,
      location: { pathname: `/${slug}/index.html`, search: "" },
      encodeURIComponent,
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    unrefTimers(ctx);

    vm.runInNewContext(read("data/brands.js"), ctx);
    vm.runInNewContext(read("assets/js/header.js"), ctx);
    vm.runInNewContext(read("assets/js/footer.js"), ctx);

    assert.equal(hdr.getAttribute("data-hdr-mounted"), "v2", `IC_HEADER must mount on /${slug}/`);
    assert.ok(hdr.innerHTML.includes('href="../index.html"'), `IC_HEADER on /${slug}/ must use ../index.html`);
    assert.ok(hdr.innerHTML.includes('href="../kontakti.html"'), `IC_HEADER on /${slug}/ must use ../kontakti.html`);
    assert.ok(hdr.innerHTML.includes("../rosehill/index.html"), `IC_HEADER on /${slug}/ must link ../rosehill/index.html`);
    assert.ok(hdr.innerHTML.includes("../sanisphere/index.html"), `IC_HEADER on /${slug}/ must link ../sanisphere/index.html`);

    assert.equal(ftr.getAttribute("data-ftr-mounted"), "1", `IC_FOOTER must mount on /${slug}/`);
    assert.ok(ftr.innerHTML.includes('href="../index.html"'), `IC_FOOTER on /${slug}/ must use ../index.html`);
    assert.ok(ftr.innerHTML.includes('href="../obshi-usloviya.html"'), `IC_FOOTER on /${slug}/ must use ../obshi-usloviya.html`);
    assert.ok(ftr.innerHTML.includes("../rosehill/index.html"), `IC_FOOTER on /${slug}/ must link ../rosehill/index.html`);
    assert.ok(ftr.innerHTML.includes("../sanisphere/index.html"), `IC_FOOTER on /${slug}/ must link ../sanisphere/index.html`);
  }
});

test("Item 8 & 9 (Discovery): IC_BRANDS exposes hubUrl and brand.js renders dedicated hub CTA without breaking 0-SKU invariant", () => {
  const brandsCtx = loadWindowScript("data/brands.js");
  const brands = brandsCtx.IC_BRANDS;
  assert.equal(brands.rosehill.hubUrl, "rosehill/index.html", "IC_BRANDS.rosehill.hubUrl must be 'rosehill/index.html'");
  assert.equal(brands.sanisphere.hubUrl, "sanisphere/index.html", "IC_BRANDS.sanisphere.hubUrl must be 'sanisphere/index.html'");

  const data = loadWindowScript("data/catalog.js").IC_DATA;
  const i18n = loadWindowScript("data/i18n.js").IC_I18N;

  for (const [slug, expectedHref] of [
    ["rosehill", "rosehill/index.html"],
    ["sanisphere", "sanisphere/index.html"],
  ]) {
    const brandRoot = makeMiniEl("brandRoot");
    const doc = {
      readyState: "complete",
      title: "",
      documentElement: { lang: "bg", dataset: {} },
      getElementById: id => (id === "brandRoot" ? brandRoot : null),
      addEventListener: () => {},
      querySelectorAll: () => [],
    };
    const ctx = {
      window: {},
      document: doc,
      location: { search: `?b=${slug}`, pathname: "/brand.html", hash: "", href: `http://localhost/brand.html?b=${slug}` },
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
    assert.ok(html.includes(`href="${expectedHref}"`), `brand.html?b=${slug} must render CTA linking to ${expectedHref}`);
    assert.doesNotMatch(html, /class="brand-series-grid"/, `brand.html?b=${slug} must still preserve 0-SKU no-empty-grid invariant`);
    assert.match(html, new RegExp(`data-brand-inquiry="${slug}"`), `brand.html?b=${slug} must still preserve inquiry CTA`);
  }

  // Root header & footer also link to both hubs
  const rootHdr = makeMiniEl("hdr");
  const rootFtr = makeMiniEl("ftr");
  const rootDoc = {
    readyState: "complete",
    documentElement: { lang: "bg", dataset: {} },
    getElementById: id => (id === "hdr" ? rootHdr : id === "ftr" ? rootFtr : null),
    addEventListener: () => {},
    querySelectorAll: () => [],
  };
  const rCtx = {
    window: {},
    document: rootDoc,
    location: { pathname: "/index.html", search: "" },
    encodeURIComponent,
  };
  rCtx.window = rCtx;
  rCtx.globalThis = rCtx;
  unrefTimers(rCtx);
  vm.runInNewContext(read("data/brands.js"), rCtx);
  vm.runInNewContext(read("assets/js/header.js"), rCtx);
  vm.runInNewContext(read("assets/js/footer.js"), rCtx);

  assert.ok(rootHdr.innerHTML.includes('href="rosehill/index.html"'), "root header must link rosehill/index.html");
  assert.ok(rootHdr.innerHTML.includes('href="sanisphere/index.html"'), "root header must link sanisphere/index.html");
  assert.ok(rootFtr.innerHTML.includes('href="rosehill/index.html"'), "root footer must link rosehill/index.html");
  assert.ok(rootFtr.innerHTML.includes('href="sanisphere/index.html"'), "root footer must link sanisphere/index.html");
});
