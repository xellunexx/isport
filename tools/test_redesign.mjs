// Slice 8 adversarial static & SEO acceptance tests (T3, T4, T5, T6, T7).
// Rule J compliant: zero hardcoded ports, zero sleeps >= 1s, fast <= 1.5s.
// Run: node tools/test_redesign.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const BASE = join(dirname(fileURLToPath(import.meta.url)), "..");
const WEBROOT = join(BASE, ".server", "webroot");
const read = rel => readFileSync(join(BASE, rel), "utf8");

const CATS_5 = ["play", "sport", "flooring", "park", "pieto"];
const LANGS_7 = ["bg", "en", "ro", "el", "sr", "mk", "sq"];
const FLOORING_PURPS = new Set([
  "tiles", "cork", "poured", "acrylic", "epoxy", "pu", "turf", "stone", "gym",
  "ck_floors", "ck_bordering", "ck_walls", "ck_ramps", "ck_design", "ck_metal", "ck_accessories", "other",
]);
const PIETO_PURPS = new Set(["pieto_classic", "pieto_themed"]);

const CANONICAL_SITEMAP_ROUTES = [
  "/catalog.html",
  "/brand.html",
  "/uslugi.html",
  "/uslugi-regioni.html",
  "/uslugi-personalizirani.html",
  "/uslugi-montazh.html",
  "/uslugi-nastilki-narachnik.html",
  "/uslugi-poseshtaemost-gdpr.html",
  "/about.html",
  "/filosofiya.html",
  "/projects.html",
  "/kontakti.html",
  "/catalogs.html",
  "/matinale.html",
  "/karieri.html",
  "/obshi-usloviya.html",
  "/rosehill/",
  "/sanisphere/",
];

const EXPECTED_REDIRECTS = {
  "/kontakti/": "/kontakti.html",
  "/katalozi/": "/catalogs.html",
  "/obshi-usloviya/": "/obshi-usloviya.html",
  "/uslugi/": "/uslugi.html",
};

const HUBSPOT_VIRALITY_RE = /app\.hubspot\.com\/signup-hubspot|hubspot-forms-virality/i;

function loadWindowScript(rel, extra = {}) {
  const ctx = { window: {}, ...extra };
  ctx.globalThis = ctx;
  vm.runInNewContext(read(rel), ctx);
  return ctx.window;
}

function unescapeHtml(str) {
  return String(str)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'");
}

function listFiles(dir, extFilter, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      listFiles(full, extFilter, out);
    } else if (!extFilter || extFilter.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

test("T3: 5-category taxonomy conservation, Conradi+Kaiser/PIETO® integrity & image existence", () => {
  const data = loadWindowScript("data/catalog.js").IC_DATA;
  const i18n = loadWindowScript("data/i18n.js").IC_I18N;
  const brands = loadWindowScript("data/brands.js").IC_BRANDS;

  assert.ok(Array.isArray(data.products) && data.products.length > 0, "IC_DATA.products must be non-empty");

  // Run assets/js/store.js in a minimal VM sandbox to verify IC.countFor conservation
  const storeCtx = {
    window: {},
    document: { documentElement: { lang: "bg" } },
    location: { hash: "", pathname: "/catalog.html", search: "" },
    localStorage: { getItem: () => null, setItem() {} },
    history: { pushState() {}, replaceState() {} },
    addEventListener: () => {},
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
  };
  storeCtx.window = storeCtx;
  storeCtx.globalThis = storeCtx;
  storeCtx.IC_DATA = data;
  storeCtx.IC_I18N = i18n;
  storeCtx.IC_BRANDS = brands;
  vm.runInNewContext(read("assets/js/store.js"), storeCtx);

  const sumCats = CATS_5.reduce((acc, c) => acc + storeCtx.IC.countFor("cat", c), 0);
  assert.equal(
    sumCats,
    data.products.length,
    `sum(countFor('cat', c)) across 5 CATS (${sumCats}) must equal products.length (${data.products.length})`
  );

  for (const c of CATS_5) {
    assert.ok(storeCtx.IC.countFor("cat", c) > 0, `category '${c}' must have > 0 products`);
  }

  const seenIds = new Set();
  let ckCount = 0;
  let pietoCount = 0;
  const missingImgs = [];
  const smallImgs = [];

  for (const p of data.products) {
    assert.ok(p.id, "every product must have an id");
    assert.ok(!seenIds.has(p.id), `duplicate product id '${p.id}'`);
    seenIds.add(p.id);

    if (p.brand === "conradi-kaiser") {
      ckCount++;
      assert.equal(p.cat, "flooring", `Conradi+Kaiser SKU ${p.id} must have cat==='flooring', got '${p.cat}'`);
      assert.ok(FLOORING_PURPS.has(p.purp), `Conradi+Kaiser SKU ${p.id} invalid purp '${p.purp}'`);
    }
    if (p.brand === "pieto") {
      pietoCount++;
      assert.equal(p.cat, "pieto", `PIETO® SKU ${p.id} must have cat==='pieto', got '${p.cat}'`);
      assert.ok(PIETO_PURPS.has(p.purp), `PIETO® SKU ${p.id} invalid purp '${p.purp}'`);
    }

    assert.ok(Array.isArray(p.img) && p.img.length >= 1, `product ${p.id} must have >= 1 image`);
    for (const im of p.img) {
      const full = join(BASE, im);
      if (!existsSync(full)) {
        missingImgs.push(`${p.id}:${im}`);
      } else if (statSync(full).size <= 500) {
        smallImgs.push(`${p.id}:${im}`);
      }
    }
  }

  assert.equal(ckCount, 98, `expected 98 Conradi+Kaiser SKUs, got ${ckCount}`);
  assert.equal(pietoCount, 12, `expected 12 PIETO® SKUs, got ${pietoCount}`);
  assert.deepEqual(missingImgs, [], `missing product images: ${missingImgs.slice(0, 5).join(", ")}`);
  assert.deepEqual(smallImgs, [], `product images <= 500B: ${smallImgs.slice(0, 5).join(", ")}`);
});

test("T4: SEO brand & 5-category parity in .server/webroot and Slice 1-3 seo_build.py contracts", () => {
  const brands = loadWindowScript("data/brands.js").IC_BRANDS;

  for (const cat of CATS_5) {
    const p = join(WEBROOT, "cat", cat, "index.html");
    assert.ok(existsSync(p), `missing SEO category page: .server/webroot/cat/${cat}/index.html`);
    const html = readFileSync(p, "utf8");
    assert.match(html, /<h1>[\s\S]+?<\/h1>/i, `SEO cat/${cat} missing <h1>`);
  }

  const requiredBrands = ["conradi-kaiser", "pieto", "rosehill", "sanisphere", "sportkapt"];
  for (const slug of requiredBrands) {
    assert.ok(brands[slug] && brands[slug].enabled !== false, `required brand '${slug}' must be enabled in IC_BRANDS`);
  }

  for (const [slug, b] of Object.entries(brands)) {
    const p = join(WEBROOT, "brand", slug, "index.html");
    if (b.enabled === false) {
      assert.equal(existsSync(p), false, `disabled brand '${slug}' should not have SEO page`);
      continue;
    }
    assert.ok(existsSync(p), `missing SEO brand page for enabled brand '${slug}': ${p}`);
    const html = readFileSync(p, "utf8");
    const h1m = html.match(/<h1>([\s\S]*?)<\/h1>/i);
    assert.ok(h1m, `SEO brand/${slug} missing <h1>`);
    assert.equal(unescapeHtml(h1m[1]).trim(), b.name, `SEO brand/${slug} <h1> mismatch`);
  }

  const seoSrc = read("tools/seo_build.py");
  const contracts = [
    /fonts\.css/,
    /header\.css/,
    /aud-icons\.js/,
    /header\.js/,
    /"Inter"/,
    /"Sofia Sans"/,
    /id="hdr"/,
    /"pieto"/,
    /Пието/,
    /def build_brand_page\b/,
    /--brands-only/,
    /--out/,
  ];
  for (const re of contracts) {
    assert.match(seoSrc, re, `tools/seo_build.py violated preserved contract ${re}`);
  }
});

test("T5: Zero broken internal links/assets, zero dead href='#' and zero HubSpot virality leaks", () => {
  const redirectsPath = join(WEBROOT, "redirects.json");
  assert.ok(existsSync(redirectsPath), "missing .server/webroot/redirects.json");
  const redirects = JSON.parse(readFileSync(redirectsPath, "utf8"));

  const rootHtmlFiles = readdirSync(BASE)
    .filter(f => f.endsWith(".html"))
    .map(f => join(BASE, f));
  const hubHtmlFiles = [
    join(BASE, "rosehill", "index.html"),
    join(BASE, "sanisphere", "index.html"),
  ];
  const seoSampleFiles = [
    ...listFiles(join(WEBROOT, "cat"), /\.html$/i),
    ...listFiles(join(WEBROOT, "brand"), /\.html$/i),
    ...listFiles(join(WEBROOT, "audience"), /\.html$/i),
  ];

  const htmlFiles = [...rootHtmlFiles, ...hubHtmlFiles, ...seoSampleFiles];
  const brokenLinks = [];
  const deadHashLinks = [];
  const hubspotLeaks = [];

  function resolveInternal(rawTarget, sourceFile) {
    const clean = rawTarget.split("#")[0].split("?")[0].trim();
    if (!clean) return true; // pure hash or query
    if (clean.startsWith("/")) {
      if (redirects[clean]) return true;
      const rel = clean.replace(/^\/+/, "");
      if (!rel) return existsSync(join(BASE, "index.html"));
      const candidates = [
        join(BASE, rel),
        join(BASE, rel, "index.html"),
        join(WEBROOT, rel),
        join(WEBROOT, rel, "index.html"),
      ];
      return candidates.some(c => existsSync(c));
    }
    const baseDir = dirname(sourceFile);
    const targetPath = resolve(baseDir, clean);
    if (existsSync(targetPath) || existsSync(join(targetPath, "index.html"))) return true;
    const relFromBase = targetPath.startsWith(BASE)
      ? "/" + targetPath.slice(BASE.length).replace(/\\/g, "/").replace(/^\/+/, "")
      : null;
    if (relFromBase && redirects[relFromBase]) {
      return resolveInternal(redirects[relFromBase], join(BASE, "index.html"));
    }
    return false;
  }

  for (const file of htmlFiles) {
    assert.ok(existsSync(file), `expected HTML file missing: ${file}`);
    const content = readFileSync(file, "utf8");
    if (HUBSPOT_VIRALITY_RE.test(content)) {
      hubspotLeaks.push(file);
    }

    // Strip <script> blocks before scanning HTML attributes so JS template literals don't false-positive
    const noScripts = content.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
    // Check dead href="#" on visible/nav/legal links (exclude empty JS-hydrated modal slots like <a id="qvPage" href="#"></a>)
    const deadLinkRe = /<a\b[^>]*\bhref=["']#["'][^>]*>([\s\S]*?)<\/a>/gi;
    let dm;
    while ((dm = deadLinkRe.exec(noScripts)) !== null) {
      if (dm[1].replace(/<[^>]+>/g, "").trim().length > 0) {
        deadHashLinks.push(`${file}: ${dm[0].slice(0, 80)}`);
      }
    }

    const attrRe = /\b(href|src)=["']([^"']+)["']/gi;
    let m;
    while ((m = attrRe.exec(noScripts)) !== null) {
      const attr = m[1].toLowerCase();
      const val = m[2].trim();
      if (!val || val === "#") continue;
      if (/^(?:https?:|mailto:|tel:|data:|javascript:|#)/i.test(val)) continue;
      if (val.includes("${") || val.includes("{{")) continue;
      if (!resolveInternal(val, file)) {
        brokenLinks.push(`${file} -> ${attr}="${val}"`);
      }
    }
  }

  // Also scan JS, CSS, sitemap.xml, redirects.json for HubSpot virality leaks
  const extraScan = [
    ...listFiles(join(BASE, "assets", "js"), /\.js$/i),
    ...listFiles(join(BASE, "assets", "css"), /\.css$/i),
    ...listFiles(join(BASE, "data"), /\.js$/i),
    join(WEBROOT, "sitemap.xml"),
    redirectsPath,
  ];
  for (const file of extraScan) {
    if (!existsSync(file)) continue;
    if (HUBSPOT_VIRALITY_RE.test(readFileSync(file, "utf8"))) {
      hubspotLeaks.push(file);
    }
  }

  assert.deepEqual(brokenLinks, [], `broken internal links/assets:\n${brokenLinks.slice(0, 15).join("\n")}`);
  assert.deepEqual(deadHashLinks, [], `dead href="#" links:\n${deadHashLinks.slice(0, 10).join("\n")}`);
  assert.deepEqual(hubspotLeaks, [], `HubSpot virality leaks found in:\n${hubspotLeaks.join("\n")}`);
});

test("T6: sitemap.xml covers all 5 cats, enabled brands & Slice 5-7 canonical routes + robots.txt & redirects.json", () => {
  const smPath = join(WEBROOT, "sitemap.xml");
  const robotsPath = join(WEBROOT, "robots.txt");
  const redirectsPath = join(WEBROOT, "redirects.json");

  assert.ok(existsSync(smPath), "missing .server/webroot/sitemap.xml");
  assert.ok(existsSync(robotsPath), "missing .server/webroot/robots.txt");
  assert.ok(existsSync(redirectsPath), "missing .server/webroot/redirects.json");

  const sm = readFileSync(smPath, "utf8");
  const locs = new Set(
    [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => {
      try {
        return new URL(m[1]).pathname;
      } catch {
        return m[1];
      }
    })
  );

  for (const cat of CATS_5) {
    assert.ok(locs.has(`/cat/${cat}/`), `sitemap.xml missing /cat/${cat}/`);
  }

  const brands = loadWindowScript("data/brands.js").IC_BRANDS;
  for (const [slug, b] of Object.entries(brands)) {
    if (b.enabled === false) continue;
    assert.ok(locs.has(`/brand/${slug}/`), `sitemap.xml missing /brand/${slug}/`);
  }

  for (const route of CANONICAL_SITEMAP_ROUTES) {
    assert.ok(locs.has(route), `sitemap.xml missing canonical route ${route}`);
  }

  const robots = readFileSync(robotsPath, "utf8");
  assert.match(robots, /Sitemap:\s*https?:\/\/.+\/sitemap\.xml/i, "robots.txt must declare Sitemap URL");

  const redirects = JSON.parse(readFileSync(redirectsPath, "utf8"));
  for (const [from, to] of Object.entries(EXPECTED_REDIRECTS)) {
    assert.equal(redirects[from], to, `redirects.json missing ${from} -> ${to}`);
  }
});

test("T7: 7-language i18n parity & UTF-8 replacement-char hygiene", () => {
  const i18n = loadWindowScript("data/i18n.js").IC_I18N;
  const langIds = Array.from(i18n.langs, l => l.id);
  assert.deepEqual(langIds, LANGS_7, "IC_I18N.langs must match 7 languages");

  const bgKeys = Object.keys(i18n.t.bg).sort();
  for (const lang of LANGS_7) {
    const keys = Object.keys(i18n.t[lang] || {}).sort();
    assert.deepEqual(keys, bgKeys, `i18n key set mismatch for '${lang}' vs 'bg'`);
    for (const k of keys) {
      assert.equal(typeof i18n.t[lang][k], "string", `i18n.t.${lang}.${k} must be a string`);
    }
  }

  const authoredFiles = [
    ...readdirSync(BASE).filter(f => f.endsWith(".html")).map(f => join(BASE, f)),
    join(BASE, "rosehill", "index.html"),
    join(BASE, "sanisphere", "index.html"),
    ...listFiles(join(BASE, "assets", "js"), /\.js$/i),
    ...listFiles(join(BASE, "assets", "css"), /\.css$/i),
    ...listFiles(join(BASE, "data"), /\.js$/i),
  ];

  const badUtf8 = [];
  for (const file of authoredFiles) {
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8");
    if (text.includes("\uFFFD")) {
      badUtf8.push(file);
    }
  }
  assert.deepEqual(badUtf8, [], `UTF-8 replacement char \\uFFFD found in:\n${badUtf8.join("\n")}`);
});
