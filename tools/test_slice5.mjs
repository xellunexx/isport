// Slice 5 (Items 11, 12, 13, 14, 20 — 5 Playgones franchise Services pages + SportKapt enabled D5=B).
// Run: node tools/test_slice5.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const BASE = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => readFileSync(join(BASE, rel), "utf8");

const SERVICE_PAGES = [
  "uslugi-regioni.html",
  "uslugi-personalizirani.html",
  "uslugi-montazh.html",
  "uslugi-nastilki-narachnik.html",
  "uslugi-poseshtaemost-gdpr.html",
];

const HOTLINK_SRC_RE = /(?:src|poster)\s*=\s*["']https?:\/\/(?:www\.)?(?:playgones\.com|pieto\.eu|sportkapt\.com|hubspot\.com|hsforms\.net|hs-sites\.com|hubspotusercontent)/i;
const HUBSPOT_RE = /hubspot|hsforms\.net|hubs_id/i;

function loadWindowScript(rel) {
  const ctx = { window: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(read(rel), ctx);
  return ctx.window;
}

test("Item 20 / D5=B: data/brands.js enables SportKapt with official local representative copy", () => {
  const brands = loadWindowScript("data/brands.js").IC_BRANDS;
  assert.ok(brands && brands.sportkapt, "IC_BRANDS.sportkapt must exist");
  assert.equal(brands.sportkapt.enabled, true, "D5=B: IC_BRANDS.sportkapt.enabled must be true");

  const blob = JSON.stringify(brands.sportkapt);
  assert.doesNotMatch(blob, /pending commercial agreement|предстои търговско споразумение/i, "D5=B: stale pending-agreement copy must be replaced");
  assert.match(blob, /GDPR|CNIL/i, "SportKapt brand copy must mention GDPR/CNIL compliance");
});

test("Items 11-14, 20: all 5 franchise service pages exist, share unified #hdr + services-pages assets, and are linked from uslugi.html & header.js", () => {
  const hubHtml = read("uslugi.html");
  const hdrSrc = read("assets/js/header.js");

  for (const page of SERVICE_PAGES) {
    assert.ok(existsSync(join(BASE, page)), `missing service page: ${page}`);
    const html = read(page);
    assert.match(html, /id=["']hdr["']/, `${page} must contain unified #hdr`);
    assert.match(html, /assets\/js\/header\.js/, `${page} must load assets/js/header.js`);
    assert.match(html, /assets\/css\/services-pages\.css/, `${page} must load assets/css/services-pages.css`);
    assert.match(html, /assets\/js\/services-pages\.js/, `${page} must load assets/js/services-pages.js`);
    assert.ok(hubHtml.includes(page), `uslugi.html hub must link to ${page}`);
    // CLIENT OVERRIDE 2026-12-13: "remove Всички услуги + Във вашия регион" from the УСЛУГИ dropdown.
    // uslugi-regioni.html stays online and linked from the uslugi.html hub, but not from header.js.
    if (page === "uslugi-regioni.html") {
      assert.ok(!hdrSrc.includes(`"${page}"`), `client override: header.js Услуги dropdown must NOT link ${page}`);
      continue;
    }
    assert.ok(hdrSrc.includes(page), `assets/js/header.js Услуги dropdown must link to ${page}`);
  }
});

test("Items 11-14, 20: each service page implements its required Playgones franchise sections & localized Bulgarian content", () => {
  // Item 11: Regional coverage
  const regHtml = read("uslugi-regioni.html");
  assert.match(regHtml, /data\/bg-map\.js/, "uslugi-regioni.html must load data/bg-map.js");
  assert.match(regHtml, /Георги Георгиев/, "uslugi-regioni.html must include South regional manager Георги Георгиев");
  assert.match(regHtml, /Георги Петров/, "uslugi-regioni.html must include North regional manager Георги Петров");
  assert.match(regHtml, /data-sv-map|id=["']svBgMap["']/, "uslugi-regioni.html must include interactive BG map mount");

  // Item 12: Bespoke custom playgrounds
  const persHtml = read("uslugi-personalizirani.html");
  assert.match(persHtml, /4\s*(?:стъпки|етапа|подписа|сигнатури)/i, "uslugi-personalizirani.html must present 4-step studio / 4 signatures");
  assert.match(persHtml, /configurator|index\.html#\/?(?:plan|live)|catalog\.html/, "uslugi-personalizirani.html must link to 3D configurator / DIY composer");
  assert.match(persHtml, /data-faq|svc-faq/, "uslugi-personalizirani.html must include FAQ accordion");

  // Item 13: Installation by own teams + EN 1176/1177 + 7-item FAQ
  const montHtml = read("uslugi-montazh.html");
  assert.match(montHtml, /EN\s*1176/i, "uslugi-montazh.html must reference EN 1176");
  assert.match(montHtml, /EN\s*1177/i, "uslugi-montazh.html must reference EN 1177");
  assert.match(montHtml, /собствени\s+(?:сертифицирани\s+)?екипи/i, "uslugi-montazh.html must highlight own certified installation teams");
  const faqMatches = montHtml.match(/class=["'][^"']*svc-faq-item/g) || [];
  assert.ok(faqMatches.length >= 7, `uslugi-montazh.html must have >= 7 FAQ items, got ${faqMatches.length}`);

  // Item 14: Safety surfacing guide + EN 1177/HIC table + EPDM/tiles/cork + flooring deep-links
  const nastHtml = read("uslugi-nastilki-narachnik.html");
  assert.match(nastHtml, /EN\s*1177/i, "uslugi-nastilki-narachnik.html must reference EN 1177");
  assert.match(nastHtml, /HIC/i, "uslugi-nastilki-narachnik.html must include HIC fall-height table");
  assert.match(nastHtml, /EPDM/i, "uslugi-nastilki-narachnik.html must compare EPDM surfacing");
  assert.match(nastHtml, /Corkeen|корк/i, "uslugi-nastilki-narachnik.html must compare cork surfacing");
  assert.match(nastHtml, /catalog\.html#\/c\?cat=flooring/, "uslugi-nastilki-narachnik.html must deep-link to flooring catalog");

  // Item 20: SportKapt GDPR/CNIL attendance measurement
  const gdprHtml = read("uslugi-poseshtaemost-gdpr.html");
  assert.match(gdprHtml, /SportKapt/, "D5=B: uslugi-poseshtaemost-gdpr.html must openly brand SportKapt");
  assert.match(gdprHtml, /GDPR/i, "uslugi-poseshtaemost-gdpr.html must explain GDPR compliance");
  assert.match(gdprHtml, /CNIL/i, "uslugi-poseshtaemost-gdpr.html must reference CNIL anonymous counting");
  assert.match(gdprHtml, /без\s+(?:видео|камери|лични данни)/i, "uslugi-poseshtaemost-gdpr.html must explain zero-PII/no-video architecture");
});

test("Items 11-14, 20: data/services-pages.js & assets/js/services-pages.js expose valid data & interactive helpers", () => {
  assert.ok(existsSync(join(BASE, "data/services-pages.js")), "data/services-pages.js must exist");
  assert.ok(existsSync(join(BASE, "assets/js/services-pages.js")), "assets/js/services-pages.js must exist");
  assert.ok(existsSync(join(BASE, "assets/css/services-pages.css")), "assets/css/services-pages.css must exist");

  const win = loadWindowScript("data/services-pages.js");
  assert.ok(win.IC_SERVICES_PAGES, "window.IC_SERVICES_PAGES must be defined");
  assert.ok(Array.isArray(win.IC_SERVICES_PAGES.hubCards) && win.IC_SERVICES_PAGES.hubCards.length >= 5, "hubCards must list all 5 service pages");
  assert.ok(Array.isArray(win.IC_SERVICES_PAGES.regions) && win.IC_SERVICES_PAGES.regions.length >= 6, "regions directory must cover Bulgarian planning regions");
  assert.ok(Array.isArray(win.IC_SERVICES_PAGES.hicTable) && win.IC_SERVICES_PAGES.hicTable.length >= 5, "hicTable must provide EN 1177 HIC thickness rows");
  assert.ok(Array.isArray(win.IC_SERVICES_PAGES.montazhFaq) && win.IC_SERVICES_PAGES.montazhFaq.length >= 7, "montazhFaq must have >= 7 items");
});

test("Items 11-14, 20: 100% self-hosted local assets (zero broken local images, zero external Playgones/HubSpot hotlinks)", () => {
  const filesToScan = ["uslugi.html", ...SERVICE_PAGES, "data/services-pages.js", "assets/js/services-pages.js"];
  let localImgsChecked = 0;

  for (const rel of filesToScan) {
    const text = read(rel);
    assert.doesNotMatch(text, HOTLINK_SRC_RE, `external hotlinked media found in ${rel}`);
    assert.doesNotMatch(text, HUBSPOT_RE, `HubSpot virality/form script found in ${rel}`);

    for (const m of text.matchAll(/["'](img\/[a-zA-Z0-9._\-\/А-Яа-я]+\.(?:webp|png|jpg|jpeg|svg))["']/g)) {
      const imgPath = m[1];
      assert.ok(existsSync(join(BASE, imgPath)), `broken local image reference '${imgPath}' in ${rel}`);
      localImgsChecked++;
    }
  }
  assert.ok(localImgsChecked >= 10, `expected >= 10 verified local image references across service pages, got ${localImgsChecked}`);
});
