// Slice 2 (Item 7 / D2=A — PIETO® 5th category & 12 official silhouettes).
// Run: node tools/test_slice2.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import os from "node:os";
import vm from "node:vm";

const BASE = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => readFileSync(join(BASE, rel), "utf8");

const LANGS_7 = ["bg", "en", "ro", "el", "sr", "mk", "sq"];
const CATS_5 = ["play", "sport", "flooring", "park", "pieto"];
const ITEM7_BG_LABELS = {
  cat_play: "Детски площадки",
  cat_sport: "Спортно оборудване",
  cat_flooring: "Настилки",
  cat_park: "Градски дизайн",
  cat_pieto: "Пието",
};
const HOTLINK_RE = /https?:\/\/(?:www\.)?(?:pieto\.eu|playgones\.com|sportkapt\.com|hubspot\.com|hsforms\.net)/i;

function loadWindowScript(rel) {
  const ctx = { window: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(read(rel), ctx);
  return ctx.window;
}

test("Item 7 / D2=A: crawl/pieto.raw.json exists with all 12 official PIETO® silhouettes (5 Classic + 7 Other)", () => {
  const rawPath = join(BASE, "crawl/pieto.raw.json");
  assert.ok(existsSync(rawPath), "crawl/pieto.raw.json must exist");
  const raw = JSON.parse(readFileSync(rawPath, "utf8"));
  const items = Array.isArray(raw) ? raw : raw.products;
  assert.ok(Array.isArray(items), "crawl/pieto.raw.json must contain a products array");
  assert.equal(items.length, 12, `expected 12 official PIETO® silhouettes, got ${items.length}`);

  const classic = items.filter(x => x.subcat === "pieto_classic");
  const themed = items.filter(x => x.subcat === "pieto_themed");
  assert.equal(classic.length, 5, `expected 5 PIETO® Classic color silhouettes, got ${classic.length}`);
  assert.equal(themed.length, 7, `expected 7 PIETO® Other/Themed silhouettes, got ${themed.length}`);

  const slugs = new Set();
  for (const item of items) {
    assert.ok(item.slug && item.title_bg && item.title_en, `PIETO® item missing slug/titles: ${JSON.stringify(item)}`);
    assert.ok(!slugs.has(item.slug), `duplicate PIETO® slug '${item.slug}'`);
    slugs.add(item.slug);
    assert.ok(Array.isArray(item.images) && item.images.length >= 1, `PIETO® item ${item.slug} missing local images`);
    for (const im of item.images) {
      assert.match(im, /^img\/p\/pieto-[a-z0-9._-]+\.webp$/i, `PIETO® image '${im}' must be local img/p/pieto-*.webp`);
      assert.ok(existsSync(join(BASE, im)), `PIETO® image missing on disk: ${im}`);
    }
  }
});

test("Item 7 / D2=A: IC_DATA.products has 2,689 SKUs (2,579 baseline + 98 CK + 12 PIETO®) with local WebP images and zero hotlinks", () => {
  const data = loadWindowScript("data/catalog.js").IC_DATA;
  assert.ok(Array.isArray(data.products), "IC_DATA.products must be an array");
  assert.equal(data.products.length, 2689, `expected 2689 total SKUs, got ${data.products.length}`);
  assert.equal(data.count, 2689, `IC_DATA.count must equal 2689, got ${data.count}`);

  const pieto = data.products.filter(p => p.brand === "pieto");
  const ck = data.products.filter(p => p.brand === "conradi-kaiser");
  const base = data.products.filter(p => p.brand !== "pieto" && p.brand !== "conradi-kaiser");
  assert.equal(pieto.length, 12, `expected 12 PIETO® SKUs, got ${pieto.length}`);
  assert.equal(ck.length, 98, `expected 98 Conradi+Kaiser SKUs, got ${ck.length}`);
  assert.equal(base.length, 2579, `expected 2579 baseline SKUs, got ${base.length}`);

  for (const p of pieto) {
    assert.equal(p.cat, "pieto", `PIETO® SKU ${p.id} must have cat='pieto', got '${p.cat}'`);
    assert.ok(["pieto_classic", "pieto_themed"].includes(p.purp), `unexpected PIETO® purp '${p.purp}' on ${p.id}`);
    assert.ok(Array.isArray(p.img) && p.img.length >= 1, `PIETO® SKU ${p.id} must have >=1 image`);
    for (const im of p.img) {
      assert.doesNotMatch(im, HOTLINK_RE, `external hotlink in PIETO® SKU ${p.id}: ${im}`);
      assert.match(im, /^img\/p\/pieto-[a-z0-9._-]+\.webp$/i, `PIETO® SKU ${p.id} image must be local img/p/pieto-*.webp`);
      assert.ok(existsSync(join(BASE, im)), `PIETO® SKU ${p.id} image missing on disk: ${im}`);
    }
  }
});

test("Item 7 / D2=A: data/brands.js defines enabled pieto brand with local img/brands/pieto.png logo", () => {
  const brands = loadWindowScript("data/brands.js").IC_BRANDS;
  assert.ok(brands && brands.pieto, "IC_BRANDS.pieto must exist");
  assert.notEqual(brands.pieto.enabled, false, "IC_BRANDS.pieto must be enabled");
  assert.match(brands.pieto.name, /PIETO/i, "IC_BRANDS.pieto.name must mention PIETO");
  assert.ok(existsSync(join(BASE, "img/brands/pieto.png")), "img/brands/pieto.png must exist on disk");
});

test("Item 7 / D2=A: 5 categories (play, sport, flooring, park, pieto) with exact BG labels active across i18n x7 langs, facets, header, menu & SEO", () => {
  const i18n = loadWindowScript("data/i18n.js").IC_I18N;
  const langIds = Array.from(i18n.langs, x => x.id);
  assert.deepEqual(langIds, LANGS_7, `IC_I18N.langs must be ${LANGS_7.join(",")}`);

  for (const [k, expectedBg] of Object.entries(ITEM7_BG_LABELS)) {
    assert.equal(i18n.t.bg[k], expectedBg, `i18n.t.bg.${k} must equal '${expectedBg}', got '${i18n.t.bg[k]}'`);
  }

  const requiredKeys = ["cat_play", "cat_sport", "cat_flooring", "cat_park", "cat_pieto", "p_pieto_classic", "p_pieto_themed"];
  for (const lang of LANGS_7) {
    const dict = i18n.t[lang];
    assert.ok(dict, `missing i18n dictionary for '${lang}'`);
    for (const k of requiredKeys) {
      assert.ok(typeof dict[k] === "string" && dict[k].trim().length > 0, `i18n[${lang}] missing '${k}'`);
    }
  }

  const facetsSrc = read("assets/js/facets.js");
  for (const c of CATS_5) {
    assert.match(facetsSrc, new RegExp(`["']${c}["']`), `assets/js/facets.js missing category '${c}'`);
  }
  assert.match(facetsSrc, /pieto\s*:\s*\[/, "assets/js/facets.js missing PURP_ORDER.pieto");

  const headerSrc = read("assets/js/header.js");
  assert.match(headerSrc, /["']pieto["']/, "assets/js/header.js missing pieto in PRODUCT_CATS");
  assert.match(headerSrc, /Детски площадки/, "assets/js/header.js missing Item 7 label 'Детски площадки'");
  assert.match(headerSrc, /Спортно оборудване/, "assets/js/header.js missing Item 7 label 'Спортно оборудване'");
  assert.match(headerSrc, /Градски дизайн/, "assets/js/header.js missing Item 7 label 'Градски дизайн'");
  assert.match(headerSrc, /Пието/, "assets/js/header.js missing Item 7 label 'Пието'");

  const menu = loadWindowScript("data/menu.js").IC_MENU;
  assert.ok(menu && menu.cats && menu.cats.pieto, "data/menu.js missing IC_MENU.cats.pieto");
  assert.equal(menu.cats.pieto.n, 12, `IC_MENU.cats.pieto.n must equal 12, got ${menu.cats.pieto.n}`);
  assert.equal(menu.cats.pieto.label.bg, "Пието", "IC_MENU.cats.pieto.label.bg must be 'Пието'");

  const seoSrc = read("tools/seo_build.py");
  assert.match(seoSrc, /"pieto"/, "tools/seo_build.py must include 'pieto' category");
  assert.match(seoSrc, /Пието/, "tools/seo_build.py must include BG label 'Пието'");
});

test("Item 7 rollback: tools/build_data.py cleanly restores 2,677 SKUs (0 PIETO®) when --pieto-raw is absent", () => {
  const buildSrc = read("tools/build_data.py");
  assert.match(buildSrc, /pieto\.raw\.json/, "tools/build_data.py must support additive crawl/pieto.raw.json input");
  assert.match(buildSrc, /--pieto-raw/, "tools/build_data.py must accept --pieto-raw for isolated rollback verification");

  const tmpDir = mkdtempSync(join(os.tmpdir(), "isport-s2-rollback-"));
  try {
    const missingRaw = join(tmpDir, "absent-pieto.raw.json");
    const outJs = join(tmpDir, "catalog.rollback.js");
    const pyExe = existsSync("C:\\Python312\\python.exe") ? "C:\\Python312\\python.exe" : "python";
    execFileSync(
      pyExe,
      [join(BASE, "tools/build_data.py"), "--pieto-raw", missingRaw, "--out", outJs],
      {
        cwd: BASE,
        env: { ...process.env, PYTHONPYCACHEPREFIX: join(tmpDir, "pycache") },
        stdio: "pipe",
      }
    );
    const ctx = { window: {} };
    ctx.globalThis = ctx;
    vm.runInNewContext(readFileSync(outJs, "utf8"), ctx);
    const rolled = ctx.window.IC_DATA;
    assert.equal(rolled.products.length, 2677, `rollback must restore 2677 SKUs, got ${rolled.products.length}`);
    assert.equal(rolled.count, 2677, "rollback IC_DATA.count must equal 2677");
    assert.equal(
      rolled.products.filter(p => p.brand === "pieto").length,
      0,
      "rollback must contain 0 pieto SKUs"
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
