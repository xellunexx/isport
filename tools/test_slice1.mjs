// Slice 1 behavioral & static acceptance tests (Items 3, 5, 10).
// Rule J compliant: zero hardcoded ports, zero sleeps >= 1s, fast <= 1.5s.
// Run: node tools/test_slice1.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const BASE = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => readFileSync(join(BASE, rel), "utf8");

const AUD_SLUGS = ["uchilishta", "detski-gradini", "hoteli", "obshtini", "stroiteli", "arhitekti"];
const EXPECTED_NAV = [
  "Продукти",
  "Настилки",
  "За кого",
  "Услуги",
  "Обекти",
  "Производители",
  "Каталози",
  "За нас",
  "Контакти",
];
const PAGES = ["index.html", "catalog.html", "uslugi.html", "about.html", "projects.html", "product.html"];

function makeMiniDom(hdrV2 = "1") {
  const listeners = new Map();
  const makeEl = (tag, id = "") => {
    const attrs = new Map();
    const classes = new Set();
    const children = [];
    const elListeners = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      id,
      hidden: false,
      dataset: {},
      _innerHTML: "",
      textContent: "",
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
      querySelector: sel => {
        if (sel === "#hdrNav") return el._nav || null;
        if (sel === "[data-aud-trigger]") return el._audBtn || null;
        if (sel === ".aud-popover" || sel === "#audPopover") return el._audPop || null;
        return null;
      },
      querySelectorAll: sel => {
        if (sel === "[data-dd-trigger]") return el._ddBtns || [];
        return [];
      },
      addEventListener: (ev, fn) => {
        if (!elListeners.has(ev)) elListeners.set(ev, []);
        elListeners.get(ev).push(fn);
      },
      dispatchEvent: ev => {
        for (const fn of elListeners.get(ev.type) || []) fn(ev);
      },
      click: () => {
        for (const fn of elListeners.get("click") || []) fn({ type: "click", target: el, preventDefault() {}, stopPropagation() {} });
      },
      focus: () => {},
      closest: sel => (sel === "#hdr" && id === "hdr" ? el : null),
    };
    Object.defineProperty(el, "innerHTML", {
      get: () => el._innerHTML,
      set: val => {
        el._innerHTML = String(val);
        // Lightweight hydration hooks for interactive behavioral assertions
        if (el._innerHTML.includes("data-aud-trigger")) {
          const btn = makeEl("button", "audTrigger");
          btn.setAttribute("aria-expanded", "false");
          btn.setAttribute("data-aud-trigger", "1");
          el._audBtn = btn;
          const pop = makeEl("div", "audPopover");
          pop.hidden = true;
          const m = el._innerHTML.match(/<div[^>]*id="audPopover"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i);
          pop._innerHTML = m ? m[1] : el._innerHTML;
          el._audPop = pop;
        }
      },
    });
    return el;
  };

  const hdr = makeEl("header", "hdr");
  hdr._innerHTML = '<nav class="hdr-nav" id="hdrNav"></nav>';
  const nav = makeEl("nav", "hdrNav");
  hdr._nav = nav;

  const docEl = { lang: "bg", dataset: hdrV2 !== undefined ? { hdrV2 } : {} };
  const doc = {
    readyState: "complete",
    documentElement: docEl,
    body: makeEl("body"),
    getElementById: id => (id === "hdr" ? hdr : id === "hdrNav" ? nav : null),
    querySelector: sel => (sel === "#hdr" ? hdr : sel === "#hdrNav" ? nav : null),
    querySelectorAll: () => [],
    createElement: tag => makeEl(tag),
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    dispatchEvent: ev => {
      for (const fn of listeners.get(ev.type) || []) fn(ev);
    },
  };
  return { doc, hdr, nav };
}

test("Item 3: self-hosted Inter + Sofia Sans fonts and main.css tokens", () => {
  assert.ok(existsSync(join(BASE, "assets/css/fonts.css")), "assets/css/fonts.css must exist");
  const fontsCss = read("assets/css/fonts.css");
  assert.match(fontsCss, /font-family:\s*"Inter"/, "fonts.css must declare Inter");
  assert.match(fontsCss, /font-family:\s*"Sofia Sans"[\s\S]*font-style:\s*italic/, "fonts.css must declare Sofia Sans italic");
  assert.match(fontsCss, /font-family:\s*"Sofia Sans"[\s\S]*font-style:\s*normal/, "fonts.css must declare Sofia Sans normal");

  const urls = [...fontsCss.matchAll(/url\("\.\.\/fonts\/([^"?]+\.woff2)(?:\?[^"]*)?"\)/g)].map(m => m[1]); // ?v= cache-bust allowed
  assert.ok(urls.length >= 15, `expected >= 15 font woff2 faces, got ${urls.length}`);
  for (const f of urls) {
    const p = join(BASE, "assets/fonts", f);
    assert.ok(existsSync(p), `missing font file: assets/fonts/${f}`);
    assert.ok(statSync(p).size > 1000, `font file unexpectedly small: ${f}`);
  }

  const mainCss = read("assets/css/main.css");
  assert.match(mainCss, /@import\s+url\(["']\.\/fonts\.css["']\)/, "main.css must import ./fonts.css");
  assert.match(mainCss, /--fd:\s*"Inter"/, "main.css --fd must use Inter");
  assert.match(mainCss, /--fb:\s*"Sofia Sans"\s*,\s*"Inter"/, "main.css --fb must use Sofia Sans, Inter");
  assert.doesNotMatch(mainCss, /fonts\.googleapis\.com/, "main.css must not load external Google Fonts CDN");
});

test("Item 5: window.IC_AUD_ICONS exports all 6 valid SVG audience pictograms", () => {
  assert.ok(existsSync(join(BASE, "assets/js/aud-icons.js")), "assets/js/aud-icons.js must exist");
  const ctx = { window: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(read("assets/js/aud-icons.js"), ctx);
  const icons = ctx.window.IC_AUD_ICONS;
  assert.ok(icons && typeof icons === "object", "window.IC_AUD_ICONS must be defined");
  for (const slug of AUD_SLUGS) {
    const svg = icons[slug];
    assert.equal(typeof svg, "string", `missing SVG icon for ${slug}`);
    assert.match(svg, /^<svg\b[^>]*viewBox="[^"]+"[\s\S]*<\/svg>$/, `invalid SVG markup for ${slug}`);
    assert.match(svg, /<(path|rect|circle)\b/, `SVG for ${slug} must contain vector geometry`);
  }
});

test("Items 5 & 10: unified infraconcept.bg header mounts and ЗА КОГО opens 6-pictogram popover", () => {
  assert.ok(existsSync(join(BASE, "assets/js/header.js")), "assets/js/header.js must exist");
  assert.ok(existsSync(join(BASE, "assets/css/header.css")), "assets/css/header.css must exist");

  const { doc, hdr } = makeMiniDom("1");
  const ctx = { window: {}, document: doc, location: { pathname: "/index.html", hash: "" } };
  ctx.window.document = doc;
  ctx.window.location = ctx.location;
  vm.runInNewContext(read("data/menu.js"), ctx);
  vm.runInNewContext(read("data/brands.js"), ctx);
  vm.runInNewContext(read("assets/js/aud-icons.js"), ctx);
  vm.runInNewContext(read("assets/js/header.js"), ctx);

  assert.ok(ctx.window.IC_HEADER && typeof ctx.window.IC_HEADER.mount === "function", "window.IC_HEADER.mount must exist");
  const mounted = ctx.window.IC_HEADER.mount(hdr);
  assert.equal(mounted, true, "IC_HEADER.mount should return true when hdr-v2 is active");

  const html = hdr.innerHTML;
  for (const label of EXPECTED_NAV) {
    assert.ok(html.includes(label), `header must include nav item "${label}"`);
  }
  assert.ok(html.includes("Приложение") && html.includes("Видове настилки"), "Настилки dropdown must mirror infraconcept.bg 2-column structure");
  assert.match(html, /<button[^>]*data-aud-trigger[^>]*aria-expanded="false"[^>]*>[\s\S]*За кого/i, "За кого must be a button with aria-expanded");

  // Behavioral check: click За кого toggles aria-expanded and reveals 6 pictograms; Escape closes
  const audBtn = hdr.querySelector("[data-aud-trigger]");
  const audPop = hdr.querySelector("#audPopover");
  assert.ok(audBtn && audPop, "За кого trigger button and #audPopover must exist");
  assert.equal(audPop.hidden, true, "audPopover starts hidden");
  const svgMatches = audPop.innerHTML.match(/<svg\b/g) || [];
  assert.equal(svgMatches.length, 6, `audPopover must render exactly 6 SVG pictograms, got ${svgMatches.length}`);
  for (const slug of AUD_SLUGS) {
    assert.ok(audPop.innerHTML.includes(slug), `audPopover must link audience slug "${slug}"`);
  }

  audBtn.click();
  assert.equal(audBtn.getAttribute("aria-expanded"), "true", "clicking За кого sets aria-expanded=true");
  assert.equal(audPop.hidden, false, "clicking За кого reveals audPopover");

  doc.dispatchEvent({ type: "keydown", key: "Escape" });
  assert.equal(audBtn.getAttribute("aria-expanded"), "false", "Escape resets aria-expanded=false");
  assert.equal(audPop.hidden, true, "Escape hides audPopover");
});

test("Item 10: all 6 canonical pages and tools/seo_build.py wire unified header & fonts", () => {
  for (const page of PAGES) {
    const html = read(page);
    assert.match(html, /assets\/css\/header\.css/, `${page} must include assets/css/header.css`);
    assert.match(html, /assets\/js\/aud-icons\.js/, `${page} must include assets/js/aud-icons.js`);
    assert.match(html, /assets\/js\/header\.js/, `${page} must include assets/js/header.js`);
    assert.match(html, /<header[^>]*id="hdr"/, `${page} must have <header id="hdr">`);
  }

  const seo = read("tools/seo_build.py");
  assert.match(seo, /fonts\.css/, "tools/seo_build.py must reference fonts.css");
  assert.match(seo, /header\.css/, "tools/seo_build.py must reference header.css");
  assert.match(seo, /aud-icons\.js/, "tools/seo_build.py must reference aud-icons.js");
  assert.match(seo, /header\.js/, "tools/seo_build.py must reference header.js");
  assert.match(seo, /"Inter"/, "tools/seo_build.py CSS must use Inter font");
  assert.match(seo, /"Sofia Sans"/, "tools/seo_build.py CSS must use Sofia Sans font");
  assert.match(seo, /id="hdr"/, "tools/seo_build.py header must include id='hdr'");
});

test("Rollback switch: data-hdr-v2='0' preserves legacy header DOM and CSS", () => {
  const { doc, hdr } = makeMiniDom("0");
  const legacyMarkup = '<nav class="hdr-nav" id="hdrNav"><a href="#catalog">Legacy</a></nav>';
  hdr._innerHTML = legacyMarkup;

  const ctx = { window: {}, document: doc, location: { pathname: "/index.html", hash: "" } };
  ctx.window.document = doc;
  ctx.window.location = ctx.location;
  vm.runInNewContext(read("assets/js/aud-icons.js"), ctx);
  vm.runInNewContext(read("assets/js/header.js"), ctx);

  const mounted = ctx.window.IC_HEADER.mount(hdr);
  assert.equal(mounted, false, "IC_HEADER.mount must no-op when data-hdr-v2='0'");
  assert.equal(hdr.innerHTML, legacyMarkup, "legacy header markup must remain untouched when data-hdr-v2='0'");

  const headerCss = read("assets/css/header.css");
  assert.match(headerCss, /html:not\(\[data-hdr-v2="0"\]\)/, "header.css must scope v2 overrides under html:not([data-hdr-v2='0'])");
});
