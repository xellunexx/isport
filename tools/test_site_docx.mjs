// Сайт.docx alignment gates (2026-12-13): header IA, no dead menu links, upright fonts, 5 divisions.
// Mounts the REAL header.js against the REAL catalogue data (catalog.js, brands.js, menu.js) in a
// minimal DOM stub, then checks every link it renders. Run: node tools/test_site_docx.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const BASE = process.env.SITE_BASE || join(dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => readFileSync(join(BASE, rel), "utf8");
const sha = rel => createHash("sha256").update(readFileSync(join(BASE, rel))).digest("hex");

/* Mount header.js with real data; returns { html, window }. */
function mountHeader() {
  const host = {
    dataset: {}, innerHTML: "", attrs: {},
    querySelector: () => null, querySelectorAll: () => [],
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {},
  };
  const document = {
    readyState: "complete",
    documentElement: { dataset: {}, lang: "bg" },
    getElementById: id => (id === "hdr" ? host : null),
    addEventListener() {},
  };
  const window = { location: { pathname: "/index.html" } };
  const ctx = { window, document };
  ctx.globalThis = ctx;
  for (const f of ["data/catalog.js", "data/brands.js", "data/menu.js", "assets/js/aud-icons.js", "assets/js/header.js"]) {
    vm.runInNewContext(read(f), ctx, { filename: f });
  }
  assert.ok(host.innerHTML.includes('id="ddFlooring"'), "header.js must mount its nav into #hdr");
  return { html: host.innerHTML, window };
}

const panelOf = (html, id) => {
  const start = html.indexOf(`id="${id}"`);
  assert.ok(start > 0, `panel #${id} must exist`);
  const ends = ['class="hdr-item', 'class="hdr-link"'].map(m => html.indexOf(m, start)).filter(i => i > 0);
  return html.slice(start, ends.length ? Math.min(...ends) : undefined);
};
const hrefs = s => [...s.matchAll(/href="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, "&"));
const texts = s => [...s.matchAll(/<a [^>]*>([\s\S]*?)<\/a>/g)].map(m => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());

/* Products the catalogue would show for a catalog.html#/c?... link (cat/purp/brand facets). */
function catalogCount(products, href) {
  const q = new URLSearchParams(href.split("#/c?")[1] || "");
  const set = k => (q.get(k) ? q.get(k).split(".").filter(Boolean) : null);
  const cat = q.get("cat"), purp = set("purp"), brand = set("brand");
  return products.filter(p => (!cat || p.cat === cat) && (!purp || purp.includes(p.purp)) && (!brand || brand.includes(p.brand))).length;
}

test("P0-1 / Item 3: every upright Sofia Sans file differs from its italic twin (no italic swap)", () => {
  for (const dir of ["assets/fonts", ".server/webroot/assets/fonts"]) {
    for (const sub of ["cyrillic", "cyrillic-ext", "greek", "latin", "latin-ext"]) {
      const up = `${dir}/sofia-${sub}.woff2`, it = `${dir}/sofia-italic-${sub}.woff2`;
      if (!existsSync(join(BASE, it))) continue;
      assert.notEqual(sha(up), sha(it), `${up} is byte-identical to ${it}: upright text would render slanted`);
    }
  }
  assert.match(read("tools/fonts.py"), /font-style/, "tools/fonts.py must key downloads on font-style (root cause of the swap)");
});

test("P0-3/4/6: every catalogue link in the header opens >= 1 product; every other link resolves", () => {
  const { html, window } = mountHeader();
  const products = window.IC_DATA.products;
  const brands = window.IC_BRANDS;
  const bad = [];
  for (const h of hrefs(html)) {
    if (h.startsWith("catalog.html#/c?")) {
      if (/[?&]rec=/.test(h)) continue; // persona links are checked in the browser suite
      const n = catalogCount(products, h);
      if (n < 1) bad.push(`${h} -> ${n} products`);
    } else if (h.startsWith("brand.html?b=")) {
      const slug = decodeURIComponent(h.split("=")[1]);
      if (!brands[slug] || brands[slug].enabled === false) bad.push(`${h} -> unknown/disabled brand`);
    } else if (/^[\w/.-]+\.(html|png)$/.test(h)) {
      if (!existsSync(join(BASE, h))) bad.push(`${h} -> missing file`);
    }
  }
  assert.deepEqual(bad, [], "dead header links");
});

test("P0-4 / Item 2: НАСТИЛКИ exposes every Conradi+Kaiser sub-category and no 0-SKU type", () => {
  const { html, window } = mountHeader();
  const fl = panelOf(html, "ddFlooring");
  const ckPurps = [...new Set(window.IC_DATA.products.filter(p => p.cat === "flooring" && /^ck_/.test(p.purp)).map(p => p.purp))];
  assert.ok(ckPurps.length >= 7, `expected >= 7 C+K sub-categories, got ${ckPurps.length}`);
  for (const id of ckPurps) assert.ok(fl.includes(`purp=${id}"`), `НАСТИЛКИ must link C+K sub-category ${id}`);
  assert.ok(fl.includes("purp=tiles.ck_floors"), "Каучукови плочи must show legacy tiles + C+K floor systems");
  assert.doesNotMatch(fl, /Каменен килим/, "operator decision 2026-12-13: stone carpet removed until real SKUs/copy exist");
  assert.ok(fl.includes("brand.html?b=corkeen"), "cork (0 SKUs) must open the Corkeen landing page");
  assert.ok(fl.includes("brand.html?b=greenset"), "acrylic (0 SKUs) must open the GreenSet landing page");
});

test("P0-5B / Items 11-14, 20: УСЛУГИ lists exactly the 4 Сайт.docx service pages", () => {
  const { html } = mountHeader();
  const svc = hrefs(panelOf(html, "ddServices"));
  assert.deepEqual(svc, ["uslugi-personalizirani.html", "uslugi-montazh.html", "uslugi-nastilki-narachnik.html", "uslugi-poseshtaemost-gdpr.html"]);
  assert.ok(existsSync(join(BASE, "uslugi.html")) && existsSync(join(BASE, "uslugi-regioni.html")), "removed pages stay online (no 404)");
});

test("P0-6 / Item 1: ПРОИЗВОДИТЕЛИ lists every enabled brand, English names, logo, hubs", () => {
  const { html, window } = mountHeader();
  const panel = panelOf(html, "ddBrands");
  const enabled = Object.entries(window.IC_BRANDS).filter(([, b]) => b && b.enabled !== false);
  assert.ok(enabled.length >= 20, `expected >= 20 enabled brands, got ${enabled.length}`);
  for (const [slug, b] of enabled) {
    assert.ok(panel.includes(`brand.html?b=${encodeURIComponent(slug)}"`), `brand ${slug} missing from ПРОИЗВОДИТЕЛИ`);
    assert.ok(panel.includes(`img/brands/${slug}.png`), `brand ${slug} logo missing`);
    assert.ok(existsSync(join(BASE, `img/brands/${slug}.png`)), `logo file img/brands/${slug}.png missing`);
    assert.doesNotMatch(b.name, /[Ѐ-ӿ]/, `brand name must be English: ${b.name}`);
  }
  assert.ok(panel.includes("rosehill/index.html") && panel.includes("sanisphere/index.html"), "hub links for Rosehill & Sanisphere");
  assert.ok(panel.includes('href="brand.html"'), "footer link to all manufacturers");
});

test("P0-3 / Item 7: ПРОДУКТИ has the 5 categories in order; brand labels are English", () => {
  const { html } = mountHeader();
  const panel = panelOf(html, "ddProducts");
  const heads = [...panel.matchAll(/class="hdr-dd-head" href="catalog\.html#\/c\?cat=(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(heads, ["play", "sport", "flooring", "park", "pieto"]);
  for (const t of texts(panel.split('class="hdr-dd-foot"')[0])) {
    if (/^\D+ \d+$/.test(t)) continue; // column head "Детски площадки 1889"
    assert.doesNotMatch(t, /[Ѐ-ӿ]/, `brand link must be English: ${t}`);
  }
});

test("Item 7: catalog.html bare view lists all 5 divisions incl. Пието", () => {
  const src = read("assets/js/grid.js");
  const divs = src.slice(src.indexOf("const DIVS"), src.indexOf("];", src.indexOf("const DIVS")));
  for (const id of ["play", "sport", "flooring", "park", "pieto"]) assert.match(divs, new RegExp(`id: "${id}"`), `DIVS must include ${id}`);
});

test("P0-5A: top-bar nav rules target only direct children (no leak into dropdown panels)", () => {
  for (const f of ["assets/css/main.css", "assets/css/concepts.css"]) {
    assert.doesNotMatch(read(f), /\.hdr-nav a(?![\w-])/, `${f}: '.hdr-nav a' leaks into nested panel links; use '.hdr-nav > a'`);
  }
});
