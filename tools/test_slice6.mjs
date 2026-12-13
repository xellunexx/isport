// Slice 6 (Items 6, 15, 16, 17, 18, 19, 21 — D3=A, D4=A, D6=B).
// Rule J compliant: ephemeral port 0, per-test mkdtempSync, zero sleeps >= 1s, fast <= 1.5s.
// Run: node tools/test_slice6.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import vm from "node:vm";

const BASE = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => readFileSync(join(BASE, rel), "utf8");
const require = createRequire(import.meta.url);

const SLICE6_PAGES = [
  "kontakti.html",
  "catalogs.html",
  "filosofiya.html",
  "matinale.html",
  "karieri.html",
  "obshi-usloviya.html",
];

const CANONICAL_PAGES = [
  "index.html",
  "catalog.html",
  "uslugi.html",
  "about.html",
  "projects.html",
  "product.html",
  "brand.html",
];

const HOTLINK_RE = /(?:src|href|poster)\s*=\s*["']https?:\/\/(?:www\.)?(?:playgones\.com|hubspot\.com|hsforms\.net|hs-sites\.com|hubspotusercontent)/i;
const HUBSPOT_RE = /hubspot|hsforms\.net|hubs_id|hubspot-forms-virality/i;

function loadWindowScript(rel, extraCtx = {}) {
  const ctx = { window: {}, ...extraCtx };
  ctx.globalThis = ctx;
  vm.runInNewContext(read(rel), ctx);
  return ctx.window;
}

test("Items 6, 15-18, 21: all 6 corporate HTML pages exist, load #hdr + #ftr + fonts + CSS, and have zero external hotlinks", () => {
  let localImgs = 0;
  for (const page of SLICE6_PAGES) {
    assert.ok(existsSync(join(BASE, page)), `missing page: ${page}`);
    const html = read(page);
    assert.match(html, /id=["']hdr["']/, `${page} must contain #hdr`);
    assert.match(html, /id=["']ftr["']/, `${page} must contain #ftr`);
    assert.match(html, /assets\/css\/main\.css/, `${page} must load assets/css/main.css (Inter + Sofia Sans)`);
    assert.match(html, /assets\/css\/header\.css/, `${page} must load assets/css/header.css`);
    assert.match(html, /assets\/css\/corporate-pages\.css/, `${page} must load assets/css/corporate-pages.css`);
    assert.match(html, /assets\/js\/header\.js/, `${page} must load assets/js/header.js`);
    assert.match(html, /assets\/js\/footer\.js/, `${page} must load assets/js/footer.js`);
    assert.doesNotMatch(html, HOTLINK_RE, `external Playgones/HubSpot hotlink found in ${page}`);
    assert.doesNotMatch(html, HUBSPOT_RE, `HubSpot reference found in ${page}`);

    for (const m of html.matchAll(/["'](img\/corp\/[a-zA-Z0-9._\-]+\.webp)["']/g)) {
      assert.ok(existsSync(join(BASE, m[1])), `missing local image ${m[1]} referenced in ${page}`);
      localImgs++;
    }
  }
  assert.ok(existsSync(join(BASE, "assets/css/corporate-pages.css")), "assets/css/corporate-pages.css must exist");
  assert.ok(localImgs >= 5, `expected >= 5 self-hosted img/corp/*.webp references across the 6 pages, got ${localImgs}`);
});

test("Items 6, 15, 18: data/contacts.js, data/catalogs.js, and data/careers.js provide complete localized data", () => {
  // Contacts (Item 6)
  assert.ok(existsSync(join(BASE, "data/contacts.js")), "data/contacts.js must exist");
  const contactsWin = loadWindowScript("data/contacts.js");
  const contacts = contactsWin.IC_CONTACTS;
  assert.ok(contacts && Array.isArray(contacts.offices) && contacts.offices.length >= 2, "IC_CONTACTS.offices must list Burgas HQ & Varna North");
  const contactsBlob = JSON.stringify(contacts);
  for (const token of [
    "Бургас 8000",
    "Комплекс Перла",
    "Варна 9000",
    "+359 894 445 492",
    "office@infraconcept.bg",
    "+359 894 445 495",
    "marketing@infraconcept.bg",
    "Георги Георгиев",
    "+359 894 445 490",
    "georgi.georgiev@infraconcept.bg",
    "Георги Петров",
    "+359 894 445 491",
    "georgi.petrov@infraconcept.bg",
  ]) {
    assert.ok(contactsBlob.includes(token), `data/contacts.js missing required contact token: ${token}`);
  }

  // Catalogs (Item 15)
  assert.ok(existsSync(join(BASE, "data/catalogs.js")), "data/catalogs.js must exist");
  const catRaw = read("data/catalogs.js");
  assert.doesNotMatch(catRaw, HOTLINK_RE, "data/catalogs.js must not hotlink playgones.com/hubspot");
  const catWin = loadWindowScript("data/catalogs.js");
  const cats = catWin.IC_CATALOGS;
  assert.ok(cats && Array.isArray(cats.items) && cats.items.length >= 6, "IC_CATALOGS.items must have >= 6 catalog entries");
  const divisions = new Set(cats.items.map(x => x.division));
  for (const div of ["play", "sport", "park", "flooring"]) {
    assert.ok(divisions.has(div), `IC_CATALOGS.items must cover division '${div}'`);
  }

  // Careers (Item 18)
  assert.ok(existsSync(join(BASE, "data/careers.js")), "data/careers.js must exist");
  const carWin = loadWindowScript("data/careers.js");
  const careers = carWin.IC_CAREERS;
  assert.ok(careers && Array.isArray(careers.tracks) && careers.tracks.length >= 3, "IC_CAREERS.tracks must have >= 3 career tracks");
  const trackIds = new Set(careers.tracks.map(t => t.id));
  for (const id of ["commercial", "technical", "internships"]) {
    assert.ok(trackIds.has(id), `IC_CAREERS.tracks must include '${id}'`);
  }
  assert.ok(careers.spontaneous && careers.spontaneous.email, "IC_CAREERS must include spontaneous application details");
});

test("Items 16 & 17 (D3=A): Active Design 4 pillars on filosofiya.html and La Matinale chronological search/tag filtering", () => {
  const philHtml = read("filosofiya.html");
  assert.match(philHtml, /Активен дизайн|Active Design/i, "filosofiya.html must present Active Design philosophy");
  assert.match(philHtml, /детски мащаб|мащаб на детето/i, "filosofiya.html must cover child-scale pillar");
  assert.match(philHtml, /микситет|разнообразие|поколения/i, "filosofiya.html must cover mixity/intergenerational pillar");
  assert.match(philHtml, /приобщаване|инклузивн/i, "filosofiya.html must cover inclusion pillar");
  assert.match(philHtml, /възрастни|сеньори/i, "filosofiya.html must cover seniors pillar");

  assert.ok(existsSync(join(BASE, "data/matinale.js")), "data/matinale.js must exist");
  assert.ok(existsSync(join(BASE, "assets/js/corporate-pages.js")), "assets/js/corporate-pages.js must exist");

  const ctx = { window: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(read("data/matinale.js"), ctx);
  vm.runInNewContext(read("assets/js/corporate-pages.js"), ctx);

  const mat = ctx.window.IC_MATINALE;
  assert.ok(mat && Array.isArray(mat.entries) && mat.entries.length >= 6, "IC_MATINALE.entries must have >= 6 briefings");
  assert.ok(ctx.window.IC_CORP && typeof ctx.window.IC_CORP.filterMatinale === "function", "IC_CORP.filterMatinale must be exported");

  const firstTag = mat.entries[0].tags[0];
  const byTag = ctx.window.IC_CORP.filterMatinale(mat.entries, { tag: firstTag, query: "" });
  assert.ok(byTag.length >= 1 && byTag.every(e => e.tags.includes(firstTag)), "filterMatinale must filter accurately by tag");

  const sampleWord = mat.entries[0].title.split(/\s+/).find(w => w.length >= 5) || mat.entries[0].title;
  const byQuery = ctx.window.IC_CORP.filterMatinale(mat.entries, { tag: "all", query: sampleWord });
  assert.ok(byQuery.length >= 1, `filterMatinale must match query '${sampleWord}'`);

  const empty = ctx.window.IC_CORP.filterMatinale(mat.entries, { tag: "all", query: "zzzz-nonexistent-term-999" });
  assert.equal(empty.length, 0, "filterMatinale must return 0 results for unmatched query");
});

test("Item 21 (D6=B): obshi-usloviya.html renders all 13 clean Bulgarian CGV clauses for Infraconcept Ltd. with NO red review banner", () => {
  const html = read("obshi-usloviya.html");
  assert.match(html, /ОБЩИ УСЛОВИЯ ЗА ПРОДАЖБА/i, "obshi-usloviya.html must display ОБЩИ УСЛОВИЯ ЗА ПРОДАЖБА heading");
  assert.match(html, /Инфра Концепт ООД|Infraconcept/i, "obshi-usloviya.html must name Infraconcept Ltd.");
  assert.doesNotMatch(html, /LEGAL REVIEW REQUIRED|draft-warning|bg-red-review/i, "D6=B: live CGV page must NOT show a red [LEGAL REVIEW REQUIRED] banner");

  for (let i = 1; i <= 13; i++) {
    assert.match(html, new RegExp(`data-clause=["']${i}["']`), `obshi-usloviya.html missing CGV clause ${i}`);
  }
});

test("Items 6, 15-18, 21: global footer.js, header.js routing, overlay.js CGV consent link, and canonical page wiring", () => {
  assert.ok(existsSync(join(BASE, "assets/js/footer.js")), "assets/js/footer.js must exist");
  const ftr = { id: "ftr", innerHTML: "", dataset: {}, setAttribute() {} };
  const doc = {
    readyState: "complete",
    documentElement: { lang: "bg", dataset: {} },
    getElementById: id => (id === "ftr" ? ftr : null),
    addEventListener() {},
  };
  const win = loadWindowScript("assets/js/footer.js", { document: doc, location: { pathname: "/index.html" } });
  assert.ok(win.IC_FOOTER && typeof win.IC_FOOTER.mount === "function", "window.IC_FOOTER.mount must exist");
  win.IC_FOOTER.mount(ftr);
  assert.match(ftr.innerHTML, /obshi-usloviya\.html/, "footer must link to obshi-usloviya.html");
  assert.match(ftr.innerHTML, /Общи условия за продажба/, "footer must label Общи условия за продажба");
  assert.match(ftr.innerHTML, /kontakti\.html/, "footer must link to kontakti.html");
  assert.match(ftr.innerHTML, /catalogs\.html/, "footer must link to catalogs.html");

  for (const page of CANONICAL_PAGES) {
    const html = read(page);
    assert.match(html, /id=["']ftr["']/, `${page} must include #ftr mount`);
    assert.match(html, /assets\/js\/footer\.js/, `${page} must load assets/js/footer.js`);
    assert.match(html, /assets\/css\/corporate-pages\.css/, `${page} must load assets/css/corporate-pages.css`);
  }

  const hdrSrc = read("assets/js/header.js");
  assert.match(hdrSrc, /catalogs\.html/, "header.js must route Каталози to catalogs.html");
  assert.match(hdrSrc, /kontakti\.html/, "header.js must route Контакти to kontakti.html");
  assert.match(hdrSrc, /filosofiya\.html/, "header.js За нас must link to filosofiya.html");
  assert.match(hdrSrc, /matinale\.html/, "header.js За нас must link to matinale.html");
  assert.match(hdrSrc, /karieri\.html/, "header.js За нас must link to karieri.html");

  const overlaySrc = read("assets/js/overlay.js");
  assert.match(overlaySrc, /obshi-usloviya\.html/, "overlay.js must include CGV consent link to obshi-usloviya.html");
});

test("Item 19 (D4=A): native forms.js & .server/server.js POST /api/contact validate and persist cleanly on ephemeral port 0", async () => {
  assert.ok(existsSync(join(BASE, "assets/js/forms.js")), "assets/js/forms.js must exist");
  const formsSrc = read("assets/js/forms.js");
  assert.doesNotMatch(formsSrc, HUBSPOT_RE, "D4=A: forms.js must have zero HubSpot links/scripts");

  const formsWin = loadWindowScript("assets/js/forms.js");
  assert.ok(formsWin.IC_FORMS && typeof formsWin.IC_FORMS.validate === "function", "window.IC_FORMS.validate must exist");
  assert.equal(formsWin.IC_FORMS.validate({ name: "", email: "bad", message: "" }).ok, false, "forms.validate rejects invalid payload");
  assert.equal(formsWin.IC_FORMS.validate({ name: "Иван Иванов", email: "ivan@example.bg", message: "Запитване за детска площадка", consent: true }).ok, true, "forms.validate accepts valid payload");
  assert.match(formsWin.IC_FORMS.buildMailto({ name: "Иван", email: "ivan@example.bg", message: "Тест" }), /^mailto:office@infraconcept\.bg\?/, "forms.buildMailto provides offline fallback");

  const srvMod = require(join(BASE, ".server/server.js"));
  assert.equal(typeof srvMod.createAppServer, "function", ".server/server.js must export createAppServer for ephemeral-port testing");

  const tmpDir = mkdtempSync(join(tmpdir(), "ic-contact-test-"));
  const { server, contactFile } = srvMod.createAppServer({ dataDir: tmpDir, logFile: null });
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    assert.ok(port > 0, "ephemeral port must be assigned");

    const badRes = await fetch(`http://127.0.0.1:${port}/api/contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "", email: "not-an-email", message: "" }),
    });
    assert.equal(badRes.status, 400, "POST /api/contact must return 400 on invalid payload");

    const goodRes = await fetch(`http://127.0.0.1:${port}/api/contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        formType: "contact",
        name: "Мария Петрова",
        organization: "Община Бургас",
        location: "Бургас",
        email: "maria@burgas.example.bg",
        phone: "+359888123456",
        topic: "Детска площадка",
        message: "Моля за оферта и каталог за общински парк.",
        consent: true,
      }),
    });
    assert.equal(goodRes.status, 200, "POST /api/contact must return 200 on valid payload");
    const body = await goodRes.json();
    assert.equal(body.ok, true, "POST /api/contact response must have ok: true");
    assert.ok(body.id, "POST /api/contact response must return submission id");

    assert.ok(existsSync(contactFile), "contact submission file must be persisted in isolated dataDir");
    const saved = readFileSync(contactFile, "utf8");
    assert.ok(saved.includes("Мария Петрова") && saved.includes("Община Бургас"), "saved contact record must contain submitted data");
  } finally {
    await new Promise(resolve => server.close(resolve));
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
