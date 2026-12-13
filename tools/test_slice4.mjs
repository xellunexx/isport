// Slice 4 (Item 2 — D8=A, Q1=A, Q2=A, Q3=A): Conradi+Kaiser ingestion tests.
// Run: node tools/test_slice4.mjs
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

const CK_SUBCATS = [
  "ck_floors",
  "ck_bordering",
  "ck_walls",
  "ck_ramps",
  "ck_design",
  "ck_metal",
  "ck_accessories",
];
const LANGS_7 = ["bg", "en", "ro", "el", "sr", "mk", "sq"];
const EXCLUDED_RE = /livestock|tierhaltung|stilum\.com/i;

function loadWindowScript(rel) {
  const ctx = { window: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(read(rel), ctx);
  return ctx.window;
}

function loadCatalog() {
  return loadWindowScript("data/catalog.js").IC_DATA;
}

function loadI18n() {
  return loadWindowScript("data/i18n.js").IC_I18N;
}

test("Item 2 / D8=A: crawl/conradi.raw.json exists, covers all 7 ck_* subcategories, and excludes Livestock farming & stilum.com", () => {
  const rawPath = join(BASE, "crawl/conradi.raw.json");
  assert.ok(existsSync(rawPath), "crawl/conradi.raw.json must exist");
  const raw = JSON.parse(readFileSync(rawPath, "utf8"));
  const items = Array.isArray(raw) ? raw : raw.products;
  assert.ok(Array.isArray(items) && items.length >= 20, `expected >= 20 crawled products, got ${items?.length ?? 0}`);

  const seenCats = new Set();
  for (const item of items) {
    assert.ok(item.slug && item.title, "each crawled item must have slug and title");
    assert.ok(CK_SUBCATS.includes(item.subcat), `unexpected subcat '${item.subcat}' on ${item.slug}`);
    seenCats.add(item.subcat);
    const haystack = `${item.url || ""} ${item.title || ""} ${item.subcat_label || ""} ${item.desc || ""}`;
    assert.doesNotMatch(haystack, EXCLUDED_RE, `excluded Livestock/stilum content leaked into ${item.slug}`);
  }
  for (const sc of CK_SUBCATS) {
    assert.ok(seenCats.has(sc), `crawl/conradi.raw.json missing subcategory '${sc}'`);
  }
});

test("Item 2 / Q3=A: IC_DATA.products preserves 2,579 baseline SKUs and adds >= 20 conradi-kaiser flooring SKUs across all 7 ck_* subcategories", () => {
  const data = loadCatalog();
  assert.ok(Array.isArray(data.products), "IC_DATA.products must be an array");

  const nonCk = data.products.filter(p => p.brand !== "conradi-kaiser" && p.brand !== "pieto");
  const ck = data.products.filter(p => p.brand === "conradi-kaiser");

  assert.equal(nonCk.length, 2579, `baseline non-Conradi/non-PIETO SKU count must remain 2579, got ${nonCk.length}`);
  assert.ok(ck.length >= 20, `expected >= 20 conradi-kaiser SKUs, got ${ck.length}`);
  assert.equal(data.count, data.products.length, "IC_DATA.count must equal IC_DATA.products.length");

  const seenPurps = new Set();
  for (const p of ck) {
    assert.equal(p.cat, "flooring", `conradi-kaiser SKU ${p.id} must be in cat='flooring', got '${p.cat}'`);
    assert.ok(CK_SUBCATS.includes(p.purp), `conradi-kaiser SKU ${p.id} has invalid purp '${p.purp}'`);
    assert.equal(p.series, p.purp, `Q3=A: conradi-kaiser SKU ${p.id} series must match purp '${p.purp}', got '${p.series}'`);
    assert.ok(typeof p.sname === "string" && p.sname.trim().length > 0, `Q3=A: conradi-kaiser SKU ${p.id} must have non-empty sname`);
    assert.doesNotMatch(`${p.id} ${p.n} ${p.sname}`, EXCLUDED_RE, `excluded Livestock/stilum SKU leaked: ${p.id}`);
    seenPurps.add(p.purp);
  }
  for (const sc of CK_SUBCATS) {
    assert.ok(seenPurps.has(sc), `IC_DATA.products missing conradi-kaiser subcategory '${sc}'`);
  }
});

test("Item 2: every conradi-kaiser product has local img/p/ck-*.webp image(s) existing on disk", () => {
  const data = loadCatalog();
  const ck = data.products.filter(p => p.brand === "conradi-kaiser");
  assert.ok(ck.length >= 20, `expected >= 20 conradi-kaiser SKUs, got ${ck.length}`);

  for (const p of ck) {
    assert.ok(Array.isArray(p.img) && p.img.length >= 1, `conradi-kaiser SKU ${p.id} must have at least 1 image`);
    for (const im of p.img) {
      assert.match(im, /^img\/p\/ck-[a-z0-9._-]+\.webp$/i, `conradi-kaiser image '${im}' must match img/p/ck-*.webp`);
      assert.ok(existsSync(join(BASE, im)), `image missing on disk: ${im}`);
    }
  }
});

test("Item 2 / Q3=A: assets/js/facets.js PURP_ORDER.flooring includes all 7 ck_* subcategories in deterministic order", () => {
  const src = read("assets/js/facets.js");
  const m = src.match(/flooring\s*:\s*\[([^\]]+)\]/);
  assert.ok(m, "PURP_ORDER.flooring array must exist in assets/js/facets.js");
  const slugs = [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);

  let prevIdx = -1;
  for (const sc of CK_SUBCATS) {
    const idx = slugs.indexOf(sc);
    assert.ok(idx !== -1, `PURP_ORDER.flooring missing '${sc}'`);
    assert.ok(idx > prevIdx, `PURP_ORDER.flooring out of deterministic order at '${sc}'`);
    prevIdx = idx;
  }
  assert.equal(slugs[slugs.length - 1], "other", "PURP_ORDER.flooring must keep 'other' last");
});

test("Item 2 / Q2=A: data/i18n.js defines all 7 p_ck_* and conradi-kaiser mat_* keys across all 7 languages (bg, en, ro, el, sr, mk, sq)", () => {
  const i18n = loadI18n();
  const langIds = Array.from(i18n.langs, x => x.id);
  assert.deepEqual(langIds, LANGS_7, `Q2=A: IC_I18N.langs must be ${LANGS_7.join(",")}`);

  const data = loadCatalog();
  const ck = data.products.filter(p => p.brand === "conradi-kaiser");
  const ckMats = new Set(ck.flatMap(p => p.mats || []));
  assert.ok(ckMats.size >= 1, "conradi-kaiser products must declare at least 1 material");

  for (const lang of LANGS_7) {
    const dict = i18n.t[lang];
    assert.ok(dict, `missing i18n dictionary for '${lang}'`);
    for (const sc of CK_SUBCATS) {
      const key = "p_" + sc;
      assert.ok(typeof dict[key] === "string" && dict[key].trim().length > 0, `i18n[${lang}] missing '${key}'`);
    }
    for (const mat of ckMats) {
      const key = "mat_" + mat;
      assert.ok(typeof dict[key] === "string" && dict[key].trim().length > 0, `i18n[${lang}] missing '${key}'`);
    }
  }
});

test("Item 2 rollback: tools/build_data.py cleanly restores exact 2,579-SKU baseline when crawl/conradi.raw.json is absent", () => {
  const buildSrc = read("tools/build_data.py");
  assert.match(buildSrc, /conradi\.raw\.json/, "tools/build_data.py must support additive crawl/conradi.raw.json input");
  assert.match(buildSrc, /--conradi-raw/, "tools/build_data.py must accept --conradi-raw for isolated rollback verification");
  assert.match(buildSrc, /--out/, "tools/build_data.py must accept --out for isolated rollback verification");

  const tmpDir = mkdtempSync(join(os.tmpdir(), "isport-s4-rollback-"));
  try {
    const missingRaw = join(tmpDir, "absent-conradi.raw.json");
    const outJs = join(tmpDir, "catalog.rollback.js");
    const pyExe = existsSync("C:\\Python312\\python.exe") ? "C:\\Python312\\python.exe" : "python";
    execFileSync(
      pyExe,
      [join(BASE, "tools/build_data.py"), "--conradi-raw", missingRaw, "--out", outJs],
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
    const rolledBase = rolled.products.filter(p => p.brand !== "pieto");
    assert.equal(rolledBase.length, 2579, `rollback must restore 2579 baseline SKUs (excl. pieto), got ${rolledBase.length}`);
    assert.equal(rolled.count, rolled.products.length, "rollback IC_DATA.count must equal products.length");
    assert.equal(
      rolled.products.filter(p => p.brand === "conradi-kaiser").length,
      0,
      "rollback must contain 0 conradi-kaiser SKUs"
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
