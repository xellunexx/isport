/* ═══════════════════════════════════════════════════════════════════
   sports-scene3d.js — WebGL renderer for the sports configurator scene engine.
   ES module: imports three (importmap) + OrbitControls from ./vendor (same
   vendored r186 setup as spatial3d.js). ALL geometry comes from
   buildSceneModel() (sports-scene-model.js) fed by sports-scene-specs.js —
   this file contains zero per-sport hardcoding.

   Exposed as window.SportsScene3D:
     mount(el, config, opts) → handle | null   (null when WebGL unavailable —
                                          caller falls back to the SVG plan)
       opts.onPinDrop(id, H, V, q, rotY, elev, tiltX, tiltZ) — fired when the user drag-drops an
                                          equipment unit: pointer-drag on a
                                          unit's plate/box/halo moves it along
                                          the ground plane (orbit locked during
                                          the drag); on drop the callback gets
                                          the PIN coordinates (metres from the
                                          field min corner, H along length,
                                          V along width) and the unit's qty
                                          index q. Clicks without movement are
                                          ignored (auto layout untouched).
     handle.update(config)               rebuild from same config family,
                                          camera untouched
     handle.setView('perspective'|'top')
     handle.fit()
     handle.toggleDims()                 outer L×W dimension overlay on/off
     handle.setFullscreen(bool)          mount element position:fixed inset:0,
                                          Esc exits
     handle.destroy()

   Textures (turf stripes, tartan/clay speckle to CanvasTexture, chain-link
   alpha) are generated deterministically (seeded PRNG) from the surface
   descriptor the model emits — no image assets, no randomness at runtime.
   ═══════════════════════════════════════════════════════════════════ */

import * as THREE from 'three';
import { OrbitControls } from './vendor/jsm/controls/OrbitControls.js';
import { GLTFLoader } from './vendor/jsm/loaders/GLTFLoader.js';
import { toCreasedNormals } from './vendor/jsm/utils/BufferGeometryUtils.js';
import { SCENE_SPECS } from './sports-scene-specs.js?v=20261221p15';
import { buildSceneModel } from './sports-scene-model.js?v=20261221p15';
import { buildBoundedPark } from './sports-bounded-park.js?v=20261220p13';
import { buildBotanicalTree, buildBotanicalShrub } from './park-trees.js?v=20261220p13';
import { derivePlanSeed } from './natural-layout.js?v=20261221p15';
import { STYLE_DAY, STYLE_NIGHT, SELECT_COLORS, styleContactShadow, polishUnitMaterials } from './scene-style.js?v=20261220p13';
import { createSpringTracker } from './scene-motion.js?v=20261220lol2';
import { WIND_CONFIG, windAt, getSurfacePhysics, createTerrainField, createEquipmentPhysics } from './park-world.js?v=20261220p13';
import { getUnifiedLawnTexture, createPondWaterController, buildPondLilies, buildWindAtmosphere } from './park-visuals.js?v=20261220p13';
import { MATCH_SPORTS, createSportMatch } from './sport-matches.js?v=20261220p13';

const FADE_MS = 380;
const ANIMATED = [];

/* i18n: reuse the global t() when present (works in every language), else EN */
const FALLBACK = {
  perspective: 'Perspective', top: 'Top / Plan', fit: 'Fit',
  dims: 'Dims', night: 'Night', safetyZones: 'EN 1176', kids: 'Kids',
  shuffle: 'Try another arrangement',
  enOk: 'EN 1176 · Safety zones: OK', enOverlap: 'EN 1176 · Zone overlap ({n})', enOut: 'EN 1176 · Outside boundary ({n})',
  surround: 'Surroundings', surroundField: 'Open field',
  surroundVillage: 'Village', surroundSuburb: 'Suburb', surroundCity: 'City',
  fullscreen: 'Fullscreen', exitFullscreen: 'Exit fullscreen',
  rotate: 'Rotate', tilt: 'Tilt', raise: 'Raise', lower: 'Lower',
  reset: 'Reset', grid: 'Grid', sideTilt: 'Side tilt',
  hint: 'Drag to move · handles: ring rotate / green raise / arrows slide / orange tilt · Space no snap · Del remove',
  gridSnap: 'Grid 0.25 m', rotSnap: '15°', equipment: 'Equipment', deselect: 'Deselect',
  x: 'X', z: 'Z', elev: 'Alt', rot: 'Rot', tiltZ: 'TiltZ', propHint: 'Drag a ball to kick it · grab the racket and swing'
};
function tr(k) {
  try {
    if (typeof window !== 'undefined' && typeof window.t === 'function') {
      const v = window.t('sports.scene.view.' + k);
      if (v && v !== 'sports.scene.view.' + k) return v;
    }
  } catch (_) { /* fall through to English */ }
  return FALLBACK[k] || k;
}

/* deterministic PRNG for texture speckle (same seed → same texture) */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── texture factory (memoised per key) ────────────────────────────── */
const TEX_CACHE = new Map();
const MAT_CACHE = new Map();
const PALETTE_CACHE = new Map();
const PHOTO_CARD_CACHE = new Map();
const RIG_GEO_CACHE = new Map();
const DEFAULT_ACCENTS = ['#d3542c', '#2563eb', '#16a34a', '#d97706'];

function standardMaterial(color, preset = 'default', options = {}) {
  const hex = new THREE.Color(color || '#888888').getHexString();
  const cacheable = !options.map && !options.alphaMap && !options.transparent &&
    !options.emissive && options.opacity == null;
  const key = hex + '|' + preset;
  if (cacheable && MAT_CACHE.has(key)) return MAT_CACHE.get(key);
  const presets = {
    default: { roughness: 0.65, metalness: 0.05 },
    steel: { roughness: 0.35, metalness: 0.6 },
    plastic: { roughness: 0.45, metalness: 0 },
    wood: { roughness: 0.8, metalness: 0 }
  };
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color || '#888888'),
    ...(presets[preset] || presets.default),
    ...options
  });
  if (cacheable) MAT_CACHE.set(key, mat);
  return mat;
}

function extractPalette(url, cb) {
  if (!url) return cb(null);
  const cached = PALETTE_CACHE.get(url);
  if (cached && cached.value) return cb(cached.value);
  if (cached) return cached.cbs.push(cb);
  const rec = { cbs: [cb], value: null };
  PALETTE_CACHE.set(url, rec);
  const img = new Image();
  img.onload = () => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 48;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, 48, 48);
    const bins = new Array(24).fill(0);
    const data = ctx.getImageData(0, 0, 48, 48).data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const c = new THREE.Color(`rgb(${data[i]},${data[i + 1]},${data[i + 2]})`);
      const hsl = {}; c.getHSL(hsl);
      if (hsl.s < 0.25 || hsl.l < 0.15 || hsl.l > 0.9) continue;
      bins[Math.min(23, Math.floor(hsl.h * 24))]++;
    }
    const top = bins.map((count, i) => ({ count, i })).sort((a, b) => b.count - a.count || a.i - b.i).slice(0, 2);
    const value = top.map(({ i }) => new THREE.Color().setHSL((i + 0.5) / 24, 0.8, 0.4));
    rec.value = value.length ? value : DEFAULT_ACCENTS.slice(0, 2).map((c) => new THREE.Color(c));
    rec.cbs.splice(0).forEach((fn) => fn(rec.value));
  };
  img.onerror = () => {
    rec.value = DEFAULT_ACCENTS.slice(0, 2).map((c) => new THREE.Color(c));
    rec.cbs.splice(0).forEach((fn) => fn(rec.value));
  };
  img.src = url;
}

function photoCardTexture(tex) {
  const key = tex.uuid;
  if (PHOTO_CARD_CACHE.has(key)) return PHOTO_CARD_CACHE.get(key);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.beginPath(); g.roundRect(18, 20, 220, 220, 18); g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath(); g.roundRect(12, 12, 220, 220, 18); g.fill();
  const img = tex.image;
  if (img) {
    const scale = Math.min(196 / img.width, 196 / img.height);
    const w = img.width * scale, h = img.height * scale;
    g.drawImage(img, 30 + (184 - w) / 2, 30 + (184 - h) / 2, w, h);
  }
  const out = new THREE.CanvasTexture(cv);
  out.colorSpace = THREE.SRGBColorSpace;
  PHOTO_CARD_CACHE.set(key, out);
  CACHED_TEX.add(out);
  return out;
}

/* Product shot → cutout texture. Background is removed by flood-filling from
   the image edges: a pixel joins the backdrop when it's close to the sampled
   border colour OR close to an already-cleared neighbour, so uniform and
   softly graded backdrops (incl. studio shadow) are stripped while interior
   product pixels — even white ones — survive. Returns null when nothing
   extractable was found, so callers can fall back to the framed card. */
const PHOTO_CUT_CACHE = new Map();
function photoCutoutTexture(tex) {
  const key = tex.uuid;
  if (PHOTO_CUT_CACHE.has(key)) return PHOTO_CUT_CACHE.get(key);
  const img = tex.image;
  if (!img || !img.width || !img.height) return null;
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const scale = Math.min(488 / img.width, 488 / img.height);
  const w = img.width * scale, h = img.height * scale;
  g.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
  const data = g.getImageData(0, 0, S, S);
  const px = data.data;
  const N = S * S;
  /* the photo's real edge is the drawn rect's perimeter — the canvas border
     itself is padding and is often fully transparent */
  const x0 = Math.max(0, Math.round((S - w) / 2)), y0 = Math.max(0, Math.round((S - h) / 2));
  const x1 = Math.min(S - 1, x0 + Math.round(w) - 1), y1 = Math.min(S - 1, y0 + Math.round(h) - 1);
  const isBorder = (i) => { const x = i % S, y = (i / S) | 0; return x === 0 || y === 0 || x === S - 1 || y === S - 1 || x === x0 || x === x1 || y === y0 || y === y1; };
  let br = 0, bg = 0, bb = 0, bn = 0;
  for (let x = x0; x <= x1; x++) for (const y of [y0, y1]) {
    const i = y * S + x; if (px[i * 4 + 3] < 128) continue;
    br += px[i * 4]; bg += px[i * 4 + 1]; bb += px[i * 4 + 2]; bn++;
  }
  for (let y = y0; y <= y1; y++) for (const x of [x0, x1]) {
    const i = y * S + x; if (px[i * 4 + 3] < 128) continue;
    br += px[i * 4]; bg += px[i * 4 + 1]; bb += px[i * 4 + 2]; bn++;
  }
  if (bn) { br /= bn; bg /= bn; bb /= bn; } else { br = bg = bb = 255; }
  const dist = (a, r, gg, b) => {
    const dr = px[a * 4] - r, dg = px[a * 4 + 1] - gg, db = px[a * 4 + 2] - b;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };
  /* tight chain tolerance — a loose one leaks through the antialiased edge
     gradient and eats light-coloured products along with the backdrop */
  const BG_TOL = 48, CHAIN_TOL = 10;
  const cleared = new Uint8Array(N);
  const queue = [];
  for (let i = 0; i < N; i++) {
    if (isBorder(i) && (px[i * 4 + 3] < 128 || dist(i, br, bg, bb) < BG_TOL)) { cleared[i] = 1; queue.push(i); }
  }
  while (queue.length) {
    const i = queue.pop();
    const x = i % S, y = (i / S) | 0;
    const ir = px[i * 4], ig = px[i * 4 + 1], ib = px[i * 4 + 2];
    const nb = [];
    if (x > 0) nb.push(i - 1);
    if (x < S - 1) nb.push(i + 1);
    if (y > 0) nb.push(i - S);
    if (y < S - 1) nb.push(i + S);
    for (const j of nb) {
      if (cleared[j]) continue;
      if (px[j * 4 + 3] < 128 || dist(j, br, bg, bb) < BG_TOL || dist(j, ir, ig, ib) < CHAIN_TOL) {
        cleared[j] = 1; queue.push(j);
      }
    }
  }
  /* enclosed pockets: opaque islands that are uniformly background-coloured
     are backdrop trapped inside the product's silhouette (e.g. inside a
     curved arm) — clear the sizeable ones, keep small white details */
  {
    const seen = new Uint8Array(N);
    const minPocket = Math.round(N * 0.015);
    for (let s = 0; s < N; s++) {
      if (cleared[s] || seen[s] || px[s * 4 + 3] < 128 || dist(s, br, bg, bb) >= BG_TOL) continue;
      const comp = [], q2 = [s];
      seen[s] = 1;
      while (q2.length) {
        const i = q2.pop();
        comp.push(i);
        const x = i % S, y = (i / S) | 0;
        if (x > 0 && !cleared[i - 1] && !seen[i - 1] && px[(i - 1) * 4 + 3] >= 128 && dist(i - 1, br, bg, bb) < BG_TOL) { seen[i - 1] = 1; q2.push(i - 1); }
        if (x < S - 1 && !cleared[i + 1] && !seen[i + 1] && px[(i + 1) * 4 + 3] >= 128 && dist(i + 1, br, bg, bb) < BG_TOL) { seen[i + 1] = 1; q2.push(i + 1); }
        if (y > 0 && !cleared[i - S] && !seen[i - S] && px[(i - S) * 4 + 3] >= 128 && dist(i - S, br, bg, bb) < BG_TOL) { seen[i - S] = 1; q2.push(i - S); }
        if (y < S - 1 && !cleared[i + S] && !seen[i + S] && px[(i + S) * 4 + 3] >= 128 && dist(i + S, br, bg, bb) < BG_TOL) { seen[i + S] = 1; q2.push(i + S); }
      }
      if (comp.length > minPocket) for (const i of comp) cleared[i] = 1;
    }
  }
  let n = 0;
  for (let i = 0; i < N; i++) if (cleared[i]) { px[i * 4 + 3] = 0; n++; }
  /* soften the halo ring left by antialiased edges */
  for (let i = 0; i < N; i++) {
    if (cleared[i] || px[i * 4 + 3] === 0) continue;
    const x = i % S, y = (i / S) | 0;
    if ((x > 0 && cleared[i - 1]) || (x < S - 1 && cleared[i + 1]) ||
      (y > 0 && cleared[i - S]) || (y < S - 1 && cleared[i + S])) {
      px[i * 4 + 3] = Math.min(px[i * 4 + 3], 96);
    }
  }
  g.putImageData(data, 0, 0);
  const frac = n / N;
  /* reject only hopeless results: too little removed means the backdrop isn't
     extractable, ~everything gone means the product vanished with it */
  if (frac < 0.08 || frac > 0.995) { PHOTO_CUT_CACHE.set(key, null); return null; }
  const out = new THREE.CanvasTexture(cv);
  out.colorSpace = THREE.SRGBColorSpace;
  PHOTO_CUT_CACHE.set(key, out);
  CACHED_TEX.add(out);
  return out;
}

/* ── equipment photo textures (memoised per URL, async) ────────────── */
const PHOTO_TEX = new Map();   // url -> {tex}|{err:true}|pending record
let _texLoader = null;
let _maxAniso = 4;             // bumped to renderer max on mount (sprites ask for max)
/* load photo for url; cb(tex, isErr) — called synchronously from cache when possible */
function loadPhotoTexture(url, cb) {
  const rec = PHOTO_TEX.get(url);
  if (rec) {
    if (rec.tex) return cb(rec.tex, false);
    if (rec.err) return cb(null, true);
    rec.cbs.push(cb);
    return;
  }
  const r = { tex: null, err: false, cbs: [cb] };
  PHOTO_TEX.set(url, r);
  if (!_texLoader) _texLoader = new THREE.TextureLoader();
  const done = (fn) => { const cbs = r.cbs; r.cbs = []; cbs.forEach(fn); };
  _texLoader.load(url,
    (tex) => {
      r.tex = tex;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = _maxAniso;
      CACHED_TEX.add(tex);
      done((f) => f(tex, false));
    },
    undefined,
    () => { r.err = true; done((f) => f(null, true)); });
}

/* ── proper-item GLB models (properitems-first-50 pack) ──────────────
   img/mdl/manifest.json maps catalog id → model file. When a unit's id is
   listed, its GLB replaces the photo cutout + rig entirely — real geometry
   instead of a flat image. Models are metre-scale, Y-up, ground-aligned. */
let _properMap = null;   // Promise<Map<catalogId, url>> | null
function properModels() {
  if (!_properMap) {
    _properMap = Promise.all([
      fetch('img/mdl/manifest.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)),
      fetch('img/mdl/real-manifest.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([m, real]) => {
        const map = new Map();
        for (const it of (m && m.models) || []) {
          if (it && it.id && it.model) map.set(String(it.id), 'img/mdl/' + String(it.model).split('/').pop());
        }
        /* Verified Rhino exports override the older simplified stand-ins. */
        for (const it of (real && real.models) || []) {
          if (it && it.enabled === true && it.id && it.model) map.set(String(it.id), 'img/mdl/' + String(it.model).split('/').pop());
        }
        return map;
      })
      .catch(() => new Map());
  }
  return _properMap;
}
let _gltfLoader = null;
const PROPER_GLB_CACHE = new Map();  // url -> THREE.Group prototype (cloned per unit)
function cadFallbackColour(o) {
  const id = String((o.meta && o.meta.id) || '').toLowerCase();
  if (id.includes('fitness') || id.includes('active') || id.includes('workout')) return 0x27afe4;
  if (id.includes('wooden') || id.includes('recycled') || id.includes('climboo') || id.includes('crooc')) return 0x39795c;
  if (id.includes('arena')) return 0x1973bd;
  return 0x4b99bd;
}
function repairCadMaterials(root, o) {
  const fallback = cadFallbackColour(o);
  root.traverse((n) => {
    if (!n.isMesh) return;
    const isArray = Array.isArray(n.material);
    const materials = isArray ? n.material : [n.material];
    const repaired = materials.map((mat) => {
      if (!mat || !mat.color) return mat;
      const darkness = mat.color.r + mat.color.g + mat.color.b;
      if (darkness > 0.08) return mat;
      const fixed = mat.clone();
      fixed.color.setHex(fallback);
      fixed.roughness = Math.max(0.42, fixed.roughness == null ? 0.7 : fixed.roughness);
      fixed.metalness = Math.min(0.35, fixed.metalness == null ? 0.12 : fixed.metalness);
      return fixed;
    });
    n.material = isArray ? repaired : repaired[0];
  });
}
/* Frontier model polish: smooth faceted curved CAD geometry with crease-angle
   normals (~43 deg) so poles, slides, roofs & ropes lose hard polygon edges while
   sharp structural corners stay crisp, and calibrate natural sunlit PBR materials. */
function polishGlbModel(root, o) {
  const hsl = { h: 0, s: 0, l: 0 };
  const isMobile = typeof window !== 'undefined' && window.innerWidth <= 860;
  root.traverse((n) => {
    if (!n.isMesh) return;
    const geo = n.geometry;
    let rad = 1;
    if (geo) {
      if (!geo.boundingSphere) { try { geo.computeBoundingSphere(); } catch (_) { } }
      if (geo.boundingSphere) rad = geo.boundingSphere.radius || 0;
    }
    n.castShadow = isMobile ? (rad >= 0.24) : (rad >= 0.08);
    n.receiveShadow = true;
    n.userData.sp3 = o;
    if (geo && !n.isSkinnedMesh && !geo.morphAttributes?.position && geo.attributes?.position) {
      const vc = geo.attributes.position.count;
      const minVc = isMobile ? 72 : 24;
      if (vc >= minVc && vc <= 45000 && !geo.userData.__creased) {
        try {
          const smooth = toCreasedNormals(geo, Math.PI / 4.2);
          if (smooth && smooth.attributes?.position?.count > 0) {
            smooth.userData.__creased = true;
            n.geometry = smooth;
          }
        } catch (_) { /* keep original geometry if non-manifold */ }
      }
    }
    const isArr = Array.isArray(n.material);
    const mats = isArr ? n.material : [n.material];
    const tuned = mats.map((mat) => {
      if (!mat) return mat;
      const m = mat.clone();
      if ('flatShading' in m) m.flatShading = false;
      if (m.color) {
        m.color.getHSL(hsl);
        // Gently calm hyper-saturated CAD pigments toward natural sunlit outdoor tones
        if (hsl.s > 0.72) {
          m.color.setHSL(hsl.h, 0.72 + (hsl.s - 0.72) * 0.45, THREE.MathUtils.clamp(hsl.l, 0.16, 0.76));
        } else if (hsl.l < 0.08) {
          m.color.setHSL(hsl.h, hsl.s * 0.6, 0.14);
        }
      }
      if ('roughness' in m && m.roughness != null) {
        const isMetal = (m.metalness || 0) > 0.45;
        m.roughness = isMetal
          ? THREE.MathUtils.clamp(m.roughness, 0.28, 0.56)
          : THREE.MathUtils.clamp(Math.max(m.roughness, 0.42), 0.42, 0.82);
      }
      if ('envMapIntensity' in m) m.envMapIntensity = 0.88;
      for (const tk of ['map', 'roughnessMap', 'metalnessMap', 'normalMap']) {
        if (m[tk] && m[tk].isTexture) m[tk].anisotropy = _maxAniso;
      }
      m.needsUpdate = true;
      return m;
    });
    n.material = isArr ? tuned : tuned[0];
  });
}
function getGltfLoader() {
  if (_gltfLoader) return _gltfLoader;
  _gltfLoader = new GLTFLoader();
  // Draco-ready hook: if host supplies DRACOLoader + decoder path on deploy, attach automatically
  if (typeof window !== 'undefined' && window.THREE_DRACO_LOADER && window.IC_DRACO_PATH) {
    try {
      const draco = new window.THREE_DRACO_LOADER();
      draco.setDecoderPath(window.IC_DRACO_PATH);
      _gltfLoader.setDRACOLoader(draco);
    } catch (_) { }
  }
  return _gltfLoader;
}
function tryProperModel(bmesh, o) {
  const id = o.meta && o.meta.id;
  if (!id) return;
  properModels().then((map) => {
    const url = map.get(String(id));
    if (!url) return;
    const attach = (proto) => {
      queueMicrotask(() => {
        if (!bmesh.parent || bmesh.userData.modelReady) return;
        const root = proto.clone(true);
        /* normalise: uniform scale so model height matches the catalog
           footprint, recentre x/z on the unit origin, sit on the ground */
        const bb = new THREE.Box3().setFromObject(root);
        const mh = Math.max(0.01, bb.max.y - bb.min.y);
        const fp = (o.meta && o.meta.fp) || {};
        const target = fp.h || (o.size && o.size[1]) || mh;
        root.scale.setScalar(target / mh);
        bb.setFromObject(root);
        root.position.set(
          -(bb.min.x + bb.max.x) / 2,
          -bb.min.y,
          -(bb.min.z + bb.max.z) / 2
        );
        const bw = Math.max(0.4, bb.max.x - bb.min.x);
        const bd = Math.max(0.4, bb.max.z - bb.min.z);
        const bh = Math.max(0.4, bb.max.y - bb.min.y);
        /* clones share the prototype's userData — re-stamp sp3 so picks
           resolve to THIS unit's descriptor */
        root.traverse((n) => { if (n.isMesh) n.userData.sp3 = o; });
        root.userData.properModel = true;
        for (const c of bmesh.children) c.visible = false;
        // Grounded soft ambient-occlusion contact shadow beneath the real GLB
        const sh = contactShadow(bw * 1.18, bd * 1.18);
        sh.material = sh.material.clone();
        sh.material.opacity = 0.42;
        sh.position.y = 0.008;
        bmesh.add(sh);
        bmesh.userData.modelReady = true;
        bmesh.userData.modelDims = { w: bw, h: bh, d: bd };
        bmesh.add(root);
        if (typeof bmesh.userData.onGlbReady === 'function') {
          try { bmesh.userData.onGlbReady({ w: bw, h: bh, d: bd }); } catch (_) { }
        }
      });
    };
    const proto = PROPER_GLB_CACHE.get(url);
    if (proto) return attach(proto);
    const loader = getGltfLoader();
    loader.load(url, (g) => {
      const protoScene = g.scene;
      if (url.includes('/real-')) repairCadMaterials(protoScene, o);
      polishGlbModel(protoScene, o);
      PROPER_GLB_CACHE.set(url, protoScene);
      attach(protoScene);
    }, undefined, () => { });
  });
}

/* default perspective camera azimuth (doFit perspective position) — billboards
   orient to face it at build time; static, never per-frame */
const BBOARD_YAW = Math.atan2(0.78, -0.92);

function surfaceTexture(desc, L, W) {
  if (!desc || !desc.spec || !desc.variant) return null;
  const { spec, variant } = desc;
  const key = desc.kind + '|' + variant.key + '|' + Math.round(L) + 'x' + Math.round(W);
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const rnd = mulberry32(1337);
  g.fillStyle = variant.base || '#3f9c55';
  g.fillRect(0, 0, S, S);
  if (desc.kind === 'turf' && spec.stripePitch > 0) {
    /* soft mowing bands: a two-band tile repeats every 6 m. */
    const bands = 2;
    g.fillStyle = variant.alt || variant.base;
    g.globalAlpha = 0.42;
    g.fillRect(0, 0, S / bands, S);
    g.globalAlpha = 1;
  }
  if (variant.speckle || desc.kind === 'tartan' || desc.kind === 'clay') {
    /* fine fleck noise: darker + lighter grains */
    const n = desc.kind === 'tartan' || desc.kind === 'clay' ? 1400 : 700;
    for (let i = 0; i < n; i++) {
      const x = rnd() * S, y = rnd() * S, sz = 1 + rnd() * 2.2;
      g.globalAlpha = 0.05 + rnd() * 0.12;
      g.fillStyle = rnd() < 0.5 ? '#000000' : '#ffffff';
      g.fillRect(x, y, sz, sz);
    }
    g.globalAlpha = 1;
  }
  if (desc.kind === 'lawn') {
    const patches = variant.patches || ['#6fae55', '#559143'];
    for (let i = 0; i < 180; i++) {
      g.globalAlpha = 0.16 + rnd() * 0.18;
      g.fillStyle = patches[i % patches.length];
      const x = rnd() * S, y = rnd() * S, r = 2 + rnd() * 10;
      g.beginPath(); g.ellipse(x, y, r * 1.8, r, rnd() * Math.PI, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }
  if (desc.kind === 'paving') {
    const joint = variant.joint || '#68737e';
    g.strokeStyle = joint;
    g.lineWidth = 2;
    const slab = Math.max(4, Math.round(S * 0.6 / 6));
    const base = new THREE.Color(variant.base || '#9aa3ad');
    for (let x = 0; x < S; x += slab) for (let y = 0; y < S; y += slab) {
      const jitter = (rnd() - 0.5) * 0.08;
      const tile = base.clone();
      tile.offsetHSL(0, 0, jitter);
      g.fillStyle = '#' + tile.getHexString();
      g.fillRect(x + 1, y + 1, slab - 2, slab - 2);
    }
    for (let x = 0; x <= S; x += slab) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }
    for (let y = 0; y <= S; y += slab) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (desc.kind === 'turf' && spec.stripePitch > 0) tex.repeat.set(Math.max(1, L / 6), 1);
  else tex.repeat.set(Math.max(1, L / 6), Math.max(1, W / 6));
  TEX_CACHE.set(key, tex);
  CACHED_TEX.add(tex);
  return tex;
}

function siteGroundTexture() {
  const key = 'site-ground|grass';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const rnd = mulberry32(4801);
  g.fillStyle = '#5f8f3f';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    const v = 0.94 + rnd() * 0.12;
    const c = new THREE.Color('#5f8f3f').multiplyScalar(v);
    g.fillStyle = `#${c.getHexString()}`;
    const x = rnd() * S, y = rnd() * S, r = 1 + rnd() * 2;
    g.fillRect(x, y, r, r);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(200, 200);
  tex.colorSpace = THREE.SRGBColorSpace;
  TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
  return tex;
}

function apronTexture() {
  const key = 'site-ground|apron';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#c9c6bd'; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(92,96,98,.18)'; g.lineWidth = 1;
  for (let x = 0; x <= S; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }
  for (let y = 0; y <= S; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
  return tex;
}

function waterTexture() {
  const key = 'water';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 128, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#5aa9d6'; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(220,245,255,0.55)'; g.lineWidth = 2;
  for (let y = 10; y < S; y += 22) {
    g.beginPath();
    for (let x = -8; x <= S + 8; x += 8) g.lineTo(x, y + Math.sin(x * 0.14) * 3);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
  return tex;
}

/* unified seamless meadow/park lawn texture shared with outer bounded park */
function organicLawnTexture() {
  return getUnifiedLawnTexture();
}

/* natural decomposed-granite gravel or muted architectural stone path texture */
function gravelPathTexture(baseHex = '#ddd2ba', paved = false) {
  const key = 'organic-path|' + baseHex + '|' + (paved ? 'p' : 'g');
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const rnd = mulberry32(paved ? 7711 : 3191);
  g.fillStyle = baseHex;
  g.fillRect(0, 0, S, S);
  const base = new THREE.Color(baseHex);
  if (paved) {
    // Muted warm sandstone/limestone running-bond pavers
    const rowH = 32, colW = 42;
    for (let row = 0; row * rowH < S; row++) {
      const shift = (row % 2) * (colW / 2);
      for (let col = -1; col * colW < S + colW; col++) {
        const tile = base.clone();
        tile.offsetHSL((rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.04, (rnd() - 0.5) * 0.06);
        g.fillStyle = '#' + tile.getHexString();
        g.fillRect(col * colW + shift + 1, row * rowH + 1, colW - 2, rowH - 2);
      }
    }
    g.strokeStyle = 'rgba(92,86,74,0.22)';
    g.lineWidth = 1.5;
    for (let y = 0; y <= S; y += rowH) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
  } else {
    // Warm sunlit compacted gravel with subtle pebble variation and soft foot-traffic drift
    for (let i = 0; i < 40; i++) {
      const x = rnd() * S, y = rnd() * S, r = 12 + rnd() * 28;
      const c = base.clone(); c.offsetHSL(0, 0, (rnd() - 0.5) * 0.07);
      g.fillStyle = '#' + c.getHexString();
      g.globalAlpha = 0.22;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 2200; i++) {
      const x = rnd() * S, y = rnd() * S, sz = 0.9 + rnd() * 2.1;
      g.globalAlpha = 0.08 + rnd() * 0.14;
      g.fillStyle = rnd() < 0.55 ? '#8e8068' : '#f5efe2';
      g.fillRect(x, y, sz, sz);
    }
    g.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, _maxAniso || 4);
  TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
  return tex;
}

/* poured EPDM rubber safety-surfacing texture — tactile fine crumb speckle */
function epdmGranuleTexture(baseHex = '#d7a173') {
  const key = 'epdm|' + baseHex;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const rnd = mulberry32(8831);
  g.fillStyle = baseHex;
  g.fillRect(0, 0, S, S);
  const base = new THREE.Color(baseHex);
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * S, y = rnd() * S, sz = 1 + rnd() * 1.9;
    const c = base.clone();
    c.offsetHSL((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.18);
    g.globalAlpha = 0.35 + rnd() * 0.35;
    g.fillStyle = '#' + c.getHexString();
    g.fillRect(x, y, sz, sz);
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, _maxAniso || 4);
  TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
  return tex;
}

/* soft feathered alpha gradient across a path/edge transition strip */
function softEdgeAlphaTexture() {
  const key = 'soft-edge-alpha';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const W = 64, H = 64, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.18, 'rgba(255,255,255,1)');
  grad.addColorStop(0.82, 'rgba(255,255,255,1)');
  grad.addColorStop(1.0, 'rgba(0,0,0,1)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // Subtle organic dither along the outer feathered edge
  const rnd = mulberry32(6101);
  for (let i = 0; i < 360; i++) {
    const x = rnd() * W;
    const top = rnd() < 0.5;
    const y = top ? rnd() * 12 : H - rnd() * 12;
    g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.28)';
    g.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
  return tex;
}

function contourToShape(contour) {
  const sh = new THREE.Shape();
  if (!contour || contour.length < 3) return sh;
  sh.moveTo(contour[0][0], -contour[0][1]);
  for (let i = 1; i < contour.length; i++) sh.lineTo(contour[i][0], -contour[i][1]);
  sh.closePath();
  return sh;
}

function applyPlanarWorldUV(geo, tileMetres = 6) {
  const pos = geo.attributes.position;
  if (!pos) return;
  const uvs = new Float32Array(pos.count * 2);
  const inv = 1 / Math.max(0.5, tileMetres);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = pos.getX(i) * inv;
    uvs[i * 2 + 1] = pos.getZ(i) * inv;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function pointInContour(x, z, contour) {
  let inside = false;
  for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) {
    const xi = contour[i][0], zi = contour[i][1];
    const xj = contour[j][0], zj = contour[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-9) + xi)) inside = !inside;
  }
  return inside;
}

/* alpha grid: diagonal = chain-link fence, orthogonal = sport net */
function gridTexture(kind) {
  const key = 'grid|' + kind;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = kind === 'diag' ? 256 : 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  /* alphaMap samples the green channel, so paint opaque grey levels (a
     translucent fill would unpremultiply back to white = solid wall) */
  g.fillStyle = kind === 'diag' ? '#0a0a0a' : '#000000';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = '#ffffff';
  g.lineWidth = kind === 'diag' ? 2.4 : 3;
  if (kind === 'diag') {
    const cell = S / 20;
    g.beginPath();
    for (let i = -S; i <= S * 2; i += cell) { g.moveTo(i, 0); g.lineTo(i + S, S); }
    for (let i = 0; i <= S * 3; i += cell) { g.moveTo(i, 0); g.lineTo(i - S, S); }
    g.stroke();
  } else {
    g.beginPath();
    for (let i = 0; i <= S; i += 16) { g.moveTo(i, 0); g.lineTo(i, S); g.moveTo(0, i); g.lineTo(S, i); }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = _maxAniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  TEX_CACHE.set(key, tex);
  CACHED_TEX.add(tex);
  return tex;
}

function nightPoolTexture() {
  const key = 'night|pool';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.32)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
  return tex;
}

function surroundRoadTexture() {
  const key = 'surround|road';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#3e454a'; g.fillRect(0, 0, S, S);
  g.fillStyle = 'rgba(255,255,255,.82)';
  for (let x = 8; x < S; x += 42) g.fillRect(x, S * .47, 24, 5);
  const rnd = mulberry32(6911);
  for (let i = 0; i < 500; i++) {
    const v = 0.8 + rnd() * 0.2;
    g.fillStyle = `rgba(220,225,228,${0.02 + v * 0.03})`;
    g.fillRect(rnd() * S, rnd() * S, 1, 1);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
  return tex;
}

function surroundWindowTexture(kind = 'suburb') {
  const key = 'surround|windows|' + kind;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = kind === 'city' ? '#737a80' : '#8d8175'; g.fillRect(0, 0, S, S);
  const rnd = mulberry32(9217);
  const rows = kind === 'city' ? 6 : 2;
  const cols = kind === 'city' ? 5 : 4;
  const cellW = S / cols, cellH = S / rows;
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const x = col * cellW + cellW * 0.18, y = row * cellH + cellH * 0.16;
    const ww = cellW * 0.58, wh = cellH * 0.5;
    g.fillStyle = rnd() < 0.55 ? '#ffd9a0' : '#27303a';
    g.fillRect(x, y, ww, wh);
    g.fillStyle = 'rgba(15,23,42,.55)';
    g.fillRect(x + ww + cellW * 0.08, y, Math.max(2, cellW * 0.05), wh);
    if (kind !== 'city' && row === rows - 1 && col === 0) {
      g.fillStyle = '#4d3b32';
      g.fillRect(x + ww * 0.28, y + wh * 0.12, ww * 0.44, wh * 0.88);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
  return tex;
}

/* new-build residential facade: white slab bands, recessed glass balconies,
   warm terracotta accent fields — the developer-render look, not panel blocks */
function residentialTexture(variant = 'a') {
  const key = 'surround|res|' + variant;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const Wd = 512, Hd = 256, cv = document.createElement('canvas');
  cv.width = Wd; cv.height = Hd;
  const g = cv.getContext('2d');
  const rnd = mulberry32(variant === 'a' ? 331 : variant === 'b' ? 517 : 911);
  const base = { a: '#ece7de', b: '#e4ddd2', c: '#dfe3e0' }[variant];
  const accent = { a: '#c0623c', b: '#a96f4e', c: '#6d7b83' }[variant];
  g.fillStyle = base; g.fillRect(0, 0, Wd, Hd);
  // warm accent fields on ~1/3 of the bays (terracotta/ochre sections)
  for (let s = 0; s < 4; s++) {
    if (rnd() < 0.6) {
      g.globalAlpha = 0.55 + rnd() * 0.2;
      g.fillStyle = accent;
      g.fillRect(s * Wd / 4 + 2, 0, Wd / 4 - 4, Hd);
    }
  }
  g.globalAlpha = 1;
  // 3 floor-rows x 8 bays: recessed balcony + glass railing / window pairs
  const rows = 3, cols = 8, cw = Wd / cols, ch = Hd / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = c * cw, y = r * ch;
    // recessed balcony cavity (dark) with floor slab line + glass rail
    g.fillStyle = 'rgba(24,30,38,.72)';
    g.fillRect(x + cw * 0.10, y + ch * 0.10, cw * 0.68, ch * 0.80);
    g.fillStyle = 'rgba(236,231,222,.9)';                       // slab edge = band
    g.fillRect(x, y + ch * 0.86, cw, ch * 0.10);
    g.fillStyle = 'rgba(150,175,195,.55)';                      // glass rail
    g.fillRect(x + cw * 0.10, y + ch * 0.52, cw * 0.68, ch * 0.30);
    g.fillStyle = 'rgba(30,36,44,.5)';                          // rail posts
    for (let b = 0; b <= 4; b++) g.fillRect(x + cw * 0.10 + b * cw * 0.17, y + ch * 0.52, 1.5, ch * 0.30);
    // window beside balcony on alternating bays
    if (c % 2 === 0) {
      const lit = rnd() < 0.28;
      g.fillStyle = lit ? '#ffd9a0' : '#37424e';
      g.fillRect(x + cw * 0.82, y + ch * 0.20, cw * 0.12, ch * 0.55);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
  return tex;
}

function surroundContactTexture() {
  const key = 'surround|contact';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 64, cv = document.createElement('canvas');
  cv.width = S; cv.height = 16;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, S, 0);
  grad.addColorStop(0, 'rgba(0,0,0,.48)');
  grad.addColorStop(0.45, 'rgba(0,0,0,.2)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, S, 16);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
  return tex;
}

const TREE_GEO = new Map();
let treeAutoSeed = 1;
/* irregular foliage blob — icosahedron with deterministic radial jitter,
   shared geometry across trees of the same size bucket */
function treeBlob(r, seed, squash = 0.85) {
  const key = 'tb|' + r.toFixed(2) + '|' + seed + '|' + squash;
  if (TREE_GEO.has(key)) return TREE_GEO.get(key);
  const geo = new THREE.SphereGeometry(r, 16, 10);
  const rnd = mulberry32(seed * 7919 + 13);
  const pos = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = 0.94 + 0.065 * Math.sin(v.x / r * 5.1 + seed) * Math.cos(v.z / r * 4.3 + seed * 0.7) + 0.04 * Math.sin(v.y / r * 7.0);
    pos.setXYZ(i, v.x * n, v.y * n * squash, v.z * n);
  }
  geo.computeVertexNormals();
  TREE_GEO.set(key, geo);
  return geo;
}
function shade(hex, dl) {
  const c = new THREE.Color(hex); c.offsetHSL(0, 0, dl);
  return '#' + c.getHexString();
}
function makeTree(height = 4, crown = 1.2, variant = 'round', color = '#3e7d3a') {
  const s = (treeAutoSeed = (treeAutoSeed * 31 + 17) % 99991);
  const rnd = mulberry32(s);
  const g = new THREE.Group();
  g.userData.surroundTree = true;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.15, height * 0.55, 7),
    standardMaterial('#72533b', 'wood'));
  trunk.position.y = height * 0.27;
  trunk.rotation.z = (rnd() - 0.5) * 0.08;   // slight lean — nothing in nature is straight
  trunk.castShadow = true;
  g.add(trunk);
  const mid = standardMaterial(color, 'plastic');
  const dark = standardMaterial(shade(color, -0.06), 'plastic');
  const lite = standardMaterial(shade(color, 0.07), 'plastic');
  if (variant === 'conifer') {
    /* layered spruce: stacked irregular discs shrinking toward the tip,
       slight offsets/tilts so no two read alike */
    const L = 5;
    for (let i = 0; i < L; i++) {
      const t = i / (L - 1);
      const r = crown * (1.06 - t * 0.62) * (0.92 + rnd() * 0.16);
      const b = new THREE.Mesh(treeBlob(r, (s * 7 + i) % 6, 0.42), i < 2 ? dark : i > 3 ? lite : mid);
      b.position.set((rnd() - 0.5) * 0.14 * crown, height * (0.42 + t * 0.42), (rnd() - 0.5) * 0.14 * crown);
      b.rotation.y = rnd() * TAU;
      b.castShadow = true;
      g.add(b);
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(crown * 0.34, height * 0.16, 8), lite);
    tip.position.y = height * 0.93; tip.castShadow = true; g.add(tip);
  } else {
    /* broadleaf: irregular cluster — core blob + ring of smaller blobs +
       a darker underside skirt and a couple of peeking branches */
    const fol = new THREE.Group(); fol.position.y = height * 0.66; g.add(fol);
    const blobs = [
      [0, 0.05, 0, 1.0, mid],
      [0.55, -0.05, 0.2, 0.62, dark],
      [-0.5, 0.02, -0.25, 0.58, mid],
      [0.1, 0.12, -0.55, 0.55, lite],
      [-0.3, 0.15, 0.45, 0.5, lite],
      [0, -0.42, 0, 0.55, dark],
    ];
    blobs.forEach(([x, y, z, rf, m], i) => {
      const b = new THREE.Mesh(treeBlob(crown * rf, (s * 11 + i) % 6, 0.8), m);
      b.position.set(x * crown, y * crown, z * crown);
      b.rotation.y = rnd() * TAU;
      b.castShadow = true;
      fol.add(b);
    });
    for (let i = 0; i < 2; i++) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, height * 0.3, 5),
        standardMaterial('#72533b', 'wood'));
      const a = rnd() * TAU;
      br.position.set(Math.cos(a) * 0.1, height * 0.52, Math.sin(a) * 0.1);
      br.rotation.z = Math.cos(a) * 0.7; br.rotation.x = Math.sin(a) * 0.7;
      g.add(br);
    }
  }
  return g;
}

/* soft elliptical fake contact shadow: radial gradient dark centre → transparent */
function shadowTexture() {
  const key = 'shadow|contact';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.80)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.30)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  TEX_CACHE.set(key, tex);
  CACHED_TEX.add(tex);
  return tex;
}

function cloudShadowTexture() {
  const key = 'cloud|shadow';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#000000';
  g.fillRect(0, 0, S, S);
  const rnd = mulberry32(4099);
  for (let i = 0; i < 24; i++) {
    const cx = rnd() * S, cy = rnd() * S;
    const rx = 28 + rnd() * 54, ry = 20 + rnd() * 38;
    const alpha = 0.22 + rnd() * 0.34;
    // Wrap seamlessly across tile edges
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const grad = g.createRadialGradient(cx + ox, cy + oy, 2, cx + ox, cy + oy, rx);
      grad.addColorStop(0, `rgba(255,255,255,${alpha.toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(255,255,255,${(alpha * 0.42).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.save();
      g.translate(cx + ox, cy + oy);
      g.scale(1, ry / rx);
      g.translate(-(cx + ox), -(cy + oy));
      g.fillStyle = grad;
      g.beginPath(); g.arc(cx + ox, cy + oy, rx, 0, TAU); g.fill();
      g.restore();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.0, 2.0);
  TEX_CACHE.set(key, tex);
  CACHED_TEX.add(tex);
  return tex;
}

function glowTexture() {
  const key = 'glow|lamp';
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 128, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,245,190,0.75)');
  grad.addColorStop(0.4, 'rgba(255,226,130,0.25)');
  grad.addColorStop(1, 'rgba(255,226,130,0)');
  g.fillStyle = grad; g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
  return tex;
}

function contactShadow(fpw, fpd) {
  const geo = new THREE.PlaneGeometry(Math.max(0.1, fpw * 1.15), Math.max(0.1, fpd * 1.15));
  geo.rotateX(-HPI);
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTexture(), transparent: true, opacity: 0.38, depthWrite: false,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.userData.contactShadow = true;
  return mesh;
}

function animateMesh(mesh, options) {
  mesh.userData = { ...(mesh.userData || {}), ...options };
  ANIMATED.push(mesh);
  return mesh;
}

function textSprite(text, size, color) {
  const fs = 64, pad = 12;
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  g.font = '600 ' + fs + 'px system-ui, sans-serif';
  const wTxt = Math.ceil(g.measureText(text).width);
  cv.width = wTxt + pad * 2;
  cv.height = fs + pad * 2;
  const g2 = cv.getContext('2d');
  g2.font = '600 ' + fs + 'px system-ui, sans-serif';
  g2.textBaseline = 'middle';
  g2.textAlign = 'center';
  g2.lineWidth = 8;
  g2.strokeStyle = 'rgba(10,14,20,0.85)';
  g2.strokeText(text, cv.width / 2, cv.height / 2);
  g2.fillStyle = color || '#f2f5f7';
  g2.fillText(text, cv.width / 2, cv.height / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const spr = new THREE.Sprite(mat);
  const aspect = cv.width / cv.height;
  spr.scale.set(size * aspect, size, 1);
  spr.renderOrder = 990;
  return spr;
}

/* ── procedural 3D physical apparatus for sports & playground items ─── */
function buildEquipmentRig3D(o) {
  const grp = new THREE.Group();
  grp.userData = { unitGroup: true, sp3: o, paletteParts: [] };
  const m = o.meta || {};
  const name = String(m.name || m.id || '').toLowerCase();
  const id = String(m.id || '').toLowerCase();
  const purp = String(m.purp || '').toLowerCase();
  const sz = o.size || [1.5, 2.0, 1.0];
  const W = Math.max(0.6, sz[0] || 1.2);
  const H = Math.max(0.8, sz[1] || 2.0);
  const D = Math.max(0.4, sz[2] || 0.8);
  const colIdx = m.idx != null ? m.idx : (m.unit || 0);
  const accentCols = ['#d3542c', '#2563eb', '#16a34a', '#d97706'];
  const accent = accentCols[colIdx % accentCols.length];
  const steel = '#1e293b';
  const steelLight = '#94a3b8';

  const addPart = (geo, matColor, px, py, pz, rx, ry, rz, castShadow = true) => {
    const preset = /steel|mast|frame|post|bar|rail/i.test(matColor) ? 'steel' : 'plastic';
    const mat = standardMaterial(matColor, preset);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(px, py, pz);
    if (rx) mesh.rotation.x = rx;
    if (ry) mesh.rotation.y = ry;
    if (rz) mesh.rotation.z = rz;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.userData = { sp3: o };
    if (matColor === accent) {
      mesh.userData.palette = 'a1';
      grp.userData.paletteParts.push(mesh);
    } else if (matColor === accentCols[(colIdx + 1) % accentCols.length]) {
      mesh.userData.palette = 'a2';
      grp.userData.paletteParts.push(mesh);
    }
    grp.add(mesh);
    return mesh;
  };
  const addRod = (a, b, radius, color = steel) => {
    const av = new THREE.Vector3(...a), bv = new THREE.Vector3(...b);
    const dir = bv.clone().sub(av), len = dir.length();
    if (!(len > 0.001)) return null;
    const mesh = addPart(new THREE.CylinderGeometry(radius, radius, len, 10), color, 0, 0, 0);
    mesh.position.copy(av.clone().add(bv).multiplyScalar(0.5));
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return mesh;
  };
  const addTube = (points, radius, color = accent) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return addPart(new THREE.TubeGeometry(curve, Math.max(4, points.length * 3), radius, 8, false), color, 0, 0, 0);
  };
  const addHalfPipe = (points, width, floorColor = accent, sideColor = accent2) => {
    const floor = addTube(points, Math.max(0.025, width * 0.22), floorColor);
    const left = points.map(([x, y, z]) => [x - width * 0.43, y + width * 0.34, z]);
    const right = points.map(([x, y, z]) => [x + width * 0.43, y + width * 0.34, z]);
    addTube(left, Math.max(0.018, width * 0.09), sideColor);
    addTube(right, Math.max(0.018, width * 0.09), sideColor);
    return floor;
  };
  const addRail = (x0, z0, x1, z1, y, color = steel) => {
    addRod([x0, y, z0], [x1, y, z1], 0.025, color);
    addRod([x0, 0, z0], [x0, y, z0], 0.025, steel);
    addRod([x1, 0, z1], [x1, y, z1], 0.025, steel);
  };
  const addNet = (w, h, cells, color = steelLight, z = 0, x = 0, y = 0) => {
    const n = Math.max(2, Math.round(cells));
    for (let i = 0; i <= n; i++) {
      const xx = x - w / 2 + (w * i) / n;
      addRod([xx, y, z], [xx, y + h, z], 0.012, color);
      const yy = y + (h * i) / n;
      addRod([x - w / 2, yy, z], [x + w / 2, yy, z], 0.012, color);
    }
  };
  const accent2 = accentCols[(colIdx + 1) % accentCols.length];
  let enhanced = false;

  if (purp === 'slides') {
    const postH = Math.min(H * 0.62, Math.max(0.75, H - 0.25));
    const platformY = Math.min(H - 0.25, Math.max(0.55, H * 0.55));
    for (const x of [-W * 0.34, W * 0.34]) for (const z of [-D * 0.28, D * 0.28]) {
      addRod([x, 0, z], [x, postH, z], 0.045, steel);
    }
    addPart(new THREE.BoxGeometry(W * 0.72, 0.08, D * 0.52), accent, 0, platformY, -D * 0.08);
    addRail(-W * 0.34, -D * 0.32, W * 0.34, -D * 0.32, platformY + 0.42, steel);
    addRail(-W * 0.34, -D * 0.32, -W * 0.34, D * 0.12, platformY + 0.42, steel);
    addRail(W * 0.34, -D * 0.32, W * 0.34, D * 0.12, platformY + 0.42, steel);
    const ladderZ = -D * 0.4;
    addRod([-W * 0.22, 0, ladderZ], [-W * 0.22, platformY, ladderZ], 0.025, steel);
    addRod([W * 0.22, 0, ladderZ], [W * 0.22, platformY, ladderZ], 0.025, steel);
    for (let y = 0.18; y < platformY; y += 0.22) addRod([-W * 0.22, y, ladderZ], [W * 0.22, y, ladderZ], 0.018, steelLight);
    if (H > 1.8) {
      const roofY = Math.min(H - 0.08, platformY + 0.78);
      addPart(new THREE.BoxGeometry(W * 0.48, 0.07, D * 0.7), accent2, -W * 0.15, roofY, -D * 0.08, 0, 0, -0.22);
      addPart(new THREE.BoxGeometry(W * 0.48, 0.07, D * 0.7), accent2, W * 0.15, roofY, -D * 0.08, 0, 0, 0.22);
      addRod([-W * 0.32, roofY + 0.12, -D * 0.08], [W * 0.32, roofY + 0.12, -D * 0.08], 0.025, steel);
    }
    const chute = [
      [0, platformY - 0.02, D * 0.12],
      [0, platformY * 0.78, D * 0.27],
      [0, 0.42, D * 0.43],
      [0, 0.3, D * 0.48]
    ];
    addHalfPipe(chute, Math.min(W * 0.48, 0.65), accent, accent2);
    addPart(new THREE.BoxGeometry(Math.min(W * 0.48, 0.65), 0.035, D * 0.16), accent, 0, 0.28, D * 0.48);
    enhanced = true;
  } else if (purp === 'multiplay') {
    const towerXs = [-W * 0.3, W * 0.3];
    const platformY = Math.min(H - 0.28, Math.max(0.8, H * 0.55));
    towerXs.forEach((tx, ti) => {
      const tz = -D * 0.1;
      for (const dx of [-W * 0.16, W * 0.16]) for (const dz of [-D * 0.16, D * 0.16]) {
        addRod([tx + dx, 0, tz + dz], [tx + dx, platformY, tz + dz], 0.045, steel);
      }
      addPart(new THREE.BoxGeometry(W * 0.34, 0.08, D * 0.38), accent, tx, platformY, tz);
      const roofY = Math.min(H - 0.08, platformY + 0.72);
      addPart(new THREE.BoxGeometry(W * 0.3, 0.07, D * 0.42), accent2, tx - W * 0.09, roofY, tz, 0, 0, -0.24);
      addPart(new THREE.BoxGeometry(W * 0.3, 0.07, D * 0.42), accent2, tx + W * 0.09, roofY, tz, 0, 0, 0.24);
    });
    const bridgeZ = -D * 0.1;
    addTube([[-W * 0.18, platformY + 0.08, bridgeZ - D * 0.15], [0, platformY + 0.02, bridgeZ - D * 0.15], [W * 0.18, platformY + 0.08, bridgeZ - D * 0.15]], 0.025, steel);
    addTube([[-W * 0.18, platformY + 0.08, bridgeZ + D * 0.15], [0, platformY + 0.02, bridgeZ + D * 0.15], [W * 0.18, platformY + 0.08, bridgeZ + D * 0.15]], 0.025, steel);
    for (let x = -W * 0.18; x <= W * 0.18; x += Math.max(0.18, W * 0.12)) {
      addPart(new THREE.BoxGeometry(Math.max(0.12, W * 0.09), 0.06, D * 0.22), accent, x, platformY, bridgeZ);
    }
    addNet(W * 0.38, Math.min(H * 0.72, platformY), 5, accent2, bridgeZ - D * 0.18, W * 0.3, 0);
    const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(W, D) * 0.22, Math.min(W, D) * 0.22, W * 0.55, 16, 1, true), standardMaterial(accent2, 'plastic'));
    tunnel.rotation.z = HPI; tunnel.position.set(0, Math.min(0.55, platformY * 0.55), bridgeZ); tunnel.userData = { sp3: o }; tunnel.castShadow = true; grp.add(tunnel);
    addHalfPipe([[towerXs[0], platformY - 0.03, bridgeZ + D * 0.15], [towerXs[0] + W * 0.06, platformY * 0.7, bridgeZ + D * 0.25], [towerXs[0] + W * 0.1, 0.35, D * 0.42]], Math.min(W * 0.32, 0.5), accent, accent2);
    enhanced = true;
  } else if (purp === 'swings') {
    const seats = W > 3.5 ? 3 : 2;
    const topY = Math.min(H, Math.max(1.75, H * 0.92));
    for (const x of [-W * 0.34, W * 0.34]) {
      addRod([x - 0.16, 0, -D * 0.34], [x, topY, 0], 0.045, steel);
      addRod([x + 0.16, 0, D * 0.34], [x, topY, 0], 0.045, steel);
      // Anchoring base flanges & top beam end-caps
      addPart(new THREE.CylinderGeometry(0.11, 0.13, 0.035, 10), steel, x - 0.16, 0.017, -D * 0.34);
      addPart(new THREE.CylinderGeometry(0.11, 0.13, 0.035, 10), steel, x + 0.16, 0.017, D * 0.34);
      addPart(new THREE.SphereGeometry(0.072, 10, 8), accent2, x, topY, 0);
    }
    addRod([-W * 0.34, topY, 0], [W * 0.34, topY, 0], 0.06, steel);
    grp.userData.swingPivots = [];
    const armL = topY * 0.58;
    const chainSegGeo = new THREE.TorusGeometry(0.019, 0.006, 5, 8);
    const chainMat = standardMaterial(steelLight, 'steel');
    for (let i = 0; i < seats; i++) {
      const x = (i - (seats - 1) / 2) * Math.min(0.82, W * 0.24);
      const pivot = new THREE.Group();
      pivot.position.set(x, topY, 0);
      pivot.userData = { sp3: o, swing: true, armL, slotX: x, topY, phase: i * 1.1 + colIdx * 0.5 };
      for (const side of [-1, 1]) {
        // Bearing hanger bracket around crossbar
        const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 10), standardMaterial(steel, 'steel'));
        hanger.rotation.z = HPI; hanger.position.set(side * 0.13, 0, 0); hanger.userData = { sp3: o }; pivot.add(hanger);
        // Segmented steel chain links instead of stiff straight rods
        const links = Math.max(8, Math.round(armL / 0.11));
        for (let l = 0; l < links; l++) {
          const link = new THREE.Mesh(chainSegGeo, chainMat);
          link.position.set(side * 0.13, -(l + 0.5) * (armL / links), 0);
          if (l % 2 === 1) link.rotation.y = HPI;
          link.scale.set(0.7, 1.8, 0.7);
          link.userData = { sp3: o };
          pivot.add(link);
        }
      }
      // Curved rubber swing seat with side cleats
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.045, 0.22), standardMaterial(accent, 'plastic'));
      seat.position.set(0, -armL, 0); seat.userData = { sp3: o, siteSeat: true }; pivot.add(seat);
      for (const side of [-1, 1]) {
        const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.065, 0.22), standardMaterial('#1e293b', 'steel'));
        cleat.position.set(side * 0.20, -armL + 0.025, 0); cleat.userData = { sp3: o }; pivot.add(cleat);
      }
      grp.add(pivot);
      grp.userData.swingPivots.push(pivot);
    }
    enhanced = true;
  } else if (purp === 'springers') {
    // Base anchor plate + helical coil spring
    addPart(new THREE.CylinderGeometry(0.24, 0.27, 0.04, 14), steel, 0, 0.02, 0);
    const coilPoints = [];
    for (let i = 0; i <= 32; i++) {
      const t = i / 32, a = t * TAU * 7;
      coilPoints.push([Math.cos(a) * 0.11, 0.04 + t * 0.36, Math.sin(a) * 0.11]);
    }
    addTube(coilPoints, 0.021, steel);
    addPart(new THREE.CylinderGeometry(0.16, 0.16, 0.035, 12), steel, 0, 0.41, 0);
    // Unified rocking assembly so body, head, ears, saddle & handles rock as ONE rigid object!
    const asm = new THREE.Group();
    asm.position.set(0, 0.56, 0);
    asm.userData = { sp3: o, springPhase: colIdx * 0.8 };
    const mk = (geo, col, px, py, pz, rx = 0, ry = 0, rz = 0, pal = null) => {
      const m = new THREE.Mesh(geo, standardMaterial(col, /steel|#1e293b|#94a3b8/i.test(col) ? 'steel' : 'plastic'));
      m.position.set(px, py, pz);
      if (rx || ry || rz) m.rotation.set(rx, ry, rz);
      m.castShadow = true; m.receiveShadow = true; m.userData = { sp3: o };
      if (pal) { m.userData.palette = pal; grp.userData.paletteParts.push(m); }
      asm.add(m);
      return m;
    };
    mk(new THREE.CapsuleGeometry(Math.min(D * 0.22, 0.18), Math.max(0.26, W * 0.48), 8, 14), accent, -W * 0.03, 0.06, 0, 0, 0, HPI, 'a1');
    mk(new THREE.SphereGeometry(Math.min(0.16, W * 0.16), 14, 10), accent2, W * 0.28, 0.16, 0, 0, 0, 0, 'a2');
    mk(new THREE.ConeGeometry(0.055, 0.16, 8), accent2, W * 0.22, 0.31, -0.09, 0, 0, 0, 'a2');
    mk(new THREE.ConeGeometry(0.055, 0.16, 8), accent2, W * 0.34, 0.31, 0.09, 0, 0, 0, 'a2');
    mk(new THREE.BoxGeometry(W * 0.26, 0.06, D * 0.28), '#8b5a2b', -W * 0.04, 0.22, 0);
    const handle = new THREE.CylinderGeometry(0.017, 0.017, Math.max(0.28, D * 0.42), 8);
    handle.rotateX(HPI);
    mk(handle, steel, W * 0.22, 0.32, 0);
    mk(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 8), steel, W * 0.22, 0.24, -0.09);
    mk(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 8), steel, W * 0.22, 0.24, 0.09);
    const footBar = new THREE.CylinderGeometry(0.016, 0.016, Math.max(0.32, D * 0.56), 8);
    footBar.rotateX(HPI);
    mk(footBar, steelLight, W * 0.16, -0.14, 0);
    grp.add(asm);
    grp.userData.springBody = asm;
    enhanced = true;
  } else if (purp === 'carousels') {
    const radius = Math.min(W, D) * 0.43;
    // Central bearing column & base flange
    addPart(new THREE.CylinderGeometry(0.16, 0.20, 0.05, 14), steel, 0, 0.025, 0);
    addPart(new THREE.CylinderGeometry(0.08, 0.10, 0.38, 14), steel, 0, 0.19, 0);
    // Rotating platform group: disc + seats + handrails + center cap ALL spin together!
    const discGroup = new THREE.Group();
    discGroup.position.set(0, 0.35, 0);
    discGroup.userData = { sp3: o, spin: true };
    const mkC = (geo, col, px, py, pz, rx = 0, ry = 0, rz = 0, pal = null) => {
      const m = new THREE.Mesh(geo, standardMaterial(col, /#1e293b|#94a3b8/i.test(col) ? 'steel' : 'plastic'));
      m.position.set(px, py, pz);
      if (rx || ry || rz) m.rotation.set(rx, ry, rz);
      m.castShadow = true; m.receiveShadow = true; m.userData = { sp3: o };
      if (pal) { m.userData.palette = pal; grp.userData.paletteParts.push(m); }
      discGroup.add(m);
      return m;
    };
    mkC(new THREE.CylinderGeometry(radius, radius, 0.075, 28), accent, 0, 0, 0, 0, 0, 0, 'a1');
    mkC(new THREE.TorusGeometry(radius, 0.038, 8, 28), steel, 0, 0.015, 0, HPI);
    mkC(new THREE.CylinderGeometry(0.07, 0.08, 0.62, 12), steel, 0, 0.32, 0);
    mkC(new THREE.SphereGeometry(0.14, 12, 10), accent2, 0, 0.66, 0, 0, 0, 0, 'a2');
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      const x = Math.cos(a) * radius * 0.62, z = Math.sin(a) * radius * 0.62;
      mkC(new THREE.BoxGeometry(0.30, 0.065, 0.22), accent2, x, 0.14, z, 0, -a, 0, 'a2');
      // Curved grab rail anchored to platform rim and central hub
      const railCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.56, 0),
        new THREE.Vector3(x * 0.65, 0.52, z * 0.65),
        new THREE.Vector3(x * 1.15, 0.40, z * 1.15),
        new THREE.Vector3(x * 1.18, 0.04, z * 1.18),
      ]);
      mkC(new THREE.TubeGeometry(railCurve, 12, 0.018, 8, false), steelLight, 0, 0, 0);
    }
    grp.add(discGroup);
    grp.userData.carouselDisc = discGroup;
    if (H > 2) addPart(new THREE.ConeGeometry(radius * 0.9, 0.45, 16), accent2, 0, H - 0.22, 0);
    enhanced = true;
  } else if (purp === 'climbers' || purp === 'rope' || purp === 'parkour' || purp === 'walls') {
    const postH = Math.min(H, Math.max(1, H * 0.9));
    for (const x of [-W * 0.42, W * 0.42]) {
      addRod([x, 0, -D * 0.35], [x, postH, -D * 0.15], 0.045, steel);
      addRod([x, 0, D * 0.35], [x, postH, D * 0.15], 0.045, steel);
      addPart(new THREE.CylinderGeometry(0.10, 0.12, 0.035, 10), steel, x, 0.017, -D * 0.35);
      addPart(new THREE.CylinderGeometry(0.10, 0.12, 0.035, 10), steel, x, 0.017, D * 0.35);
    }
    addRod([-W * 0.42, postH, -D * 0.15], [W * 0.42, postH, -D * 0.15], 0.045, steel);
    if (purp === 'walls') {
      addPart(new THREE.BoxGeometry(W * 0.72, H * 0.62, 0.1), accent, 0, H * 0.32, -D * 0.25);
      for (let i = 0; i < 12; i++) addPart(new THREE.SphereGeometry(0.055, 8, 6), i % 2 ? accent2 : '#f59e0b', (i % 4 - 1.5) * W * 0.16, H * (0.18 + (Math.floor(i / 4) * 0.18)), -D * 0.32);
    } else {
      addNet(W * 0.7, Math.min(H * 0.8, postH), 6, accent2, 0, 0, 0.08);
      for (let y = 0.35; y < postH; y += 0.35) addRod([-W * 0.3, y, D * 0.1], [W * 0.3, y, D * 0.1], 0.018, accent);
    }
    enhanced = true;
  } else if (purp === 'fitness' || purp === 'street' || /fitnes|fitness|workout|street/i.test(name + ' ' + id)) {
    const hw = W * 0.36, hd = D * 0.3, topY = Math.min(H, 2.2);
    for (const x of [-hw, hw]) {
      addRod([x, 0, -hd], [x, topY, -hd], 0.045, steel);
      addPart(new THREE.CylinderGeometry(0.11, 0.13, 0.035, 10), steel, x, 0.017, -hd);
    }
    addRod([-hw, topY, -hd], [hw, topY, -hd], 0.03, accent);
    addRod([-hw, 0.95, hd], [hw, 0.95, hd], 0.028, accent);
    addRod([-hw, 0.95, hd + 0.18], [hw, 0.95, hd + 0.18], 0.028, accent);
    addRod([-hw, 0.35, hd], [hw, 0.75, -hd], 0.04, steel);
    addPart(new THREE.BoxGeometry(W * 0.35, 0.06, D * 0.18), accent2, 0, 0.72, 0);
    enhanced = true;
  } else if (purp === 'benches') {
    for (let i = 0; i < 5; i++) addPart(new THREE.BoxGeometry(W * 0.9, 0.045, Math.min(0.1, D * 0.16)), '#8b5a2b', 0, 0.46, -D * 0.32 + i * D * 0.16);
    for (let i = 0; i < 3; i++) addPart(new THREE.BoxGeometry(W * 0.9, 0.045, Math.min(0.1, D * 0.16)), '#8b5a2b', 0, 0.72 + i * 0.12, -D * 0.38);
    for (const x of [-W * 0.36, W * 0.36]) {
      addRod([x, 0, -D * 0.28], [x, 0.46, -D * 0.28], 0.035, steel);
      addRod([x, 0.46, -D * 0.28], [x, 0.72, -D * 0.38], 0.035, steel);
    }
    enhanced = true;
  } else if (purp === 'playhouses' || purp === 'shelters') {
    const wallH = Math.min(H * 0.58, 1.25);
    for (const x of [-W * 0.38, W * 0.38]) for (const z of [-D * 0.34, D * 0.34]) addRod([x, 0, z], [x, H * 0.75, z], 0.04, steel);
    addPart(new THREE.BoxGeometry(W * 0.28, wallH, 0.06), accent, -W * 0.34, wallH / 2, D * 0.34);
    addPart(new THREE.BoxGeometry(W * 0.28, wallH, 0.06), accent, W * 0.34, wallH / 2, D * 0.34);
    addPart(new THREE.BoxGeometry(W * 0.72, 0.06, 0.06), accent2, 0, wallH * 0.55, -D * 0.34);
    addRail(-W * 0.16, D * 0.37, W * 0.16, D * 0.37, wallH * 0.7, steel);
    addPart(new THREE.BoxGeometry(W * 0.55, 0.08, D * 0.9), accent2, -W * 0.18, H * 0.78, 0, 0, 0, -0.22);
    addPart(new THREE.BoxGeometry(W * 0.55, 0.08, D * 0.9), accent2, W * 0.18, H * 0.78, 0, 0, 0, 0.22);
    enhanced = true;
  } else if (purp === 'trampoline') {
    const radius = Math.min(W, D) * 0.42;
    addPart(new THREE.TorusGeometry(radius, 0.08, 12, 32), '#2563eb', 0, 0.12, 0, HPI);
    const mat = addPart(new THREE.CylinderGeometry(radius * 0.86, radius * 0.86, 0.045, 28), '#172554', 0, 0.16, 0);
    grp.userData.trampMat = mat;
    addPart(new THREE.TorusGeometry(radius * 0.9, 0.055, 10, 28), accent, 0, 0.18, 0, HPI);
    enhanced = true;
  } else if (/клатуш|seesaw|balanced/i.test(name + ' ' + id) && purp !== 'balance') {
    const plankLen = Math.max(2.2, W * 0.92);
    const pivotY = 0.54;
    // Central pedestal + rubber shock bumpers on both sides
    addPart(new THREE.CylinderGeometry(0.16, 0.22, 0.05, 12), steel, 0, 0.025, 0);
    addPart(new THREE.CylinderGeometry(0.085, 0.105, pivotY, 12), steel, 0, pivotY / 2, 0);
    for (const sx of [-1, 1]) {
      addPart(new THREE.CylinderGeometry(0.09, 0.11, 0.16, 10), '#1f2937', sx * plankLen * 0.36, 0.08, 0);
    }
    const plankGroup = new THREE.Group();
    plankGroup.position.set(0, pivotY, 0);
    plankGroup.userData = { sp3: o, seesaw: true, halfLen: plankLen * 0.42, pivotY };
    const mkS = (geo, col, px, py, pz, rx = 0, ry = 0, rz = 0, pal = null) => {
      const m = new THREE.Mesh(geo, standardMaterial(col, /#1e293b|#94a3b8/i.test(col) ? 'steel' : 'plastic'));
      m.position.set(px, py, pz);
      if (rx || ry || rz) m.rotation.set(rx, ry, rz);
      m.castShadow = true; m.receiveShadow = true; m.userData = { sp3: o };
      if (pal) { m.userData.palette = pal; grp.userData.paletteParts.push(m); }
      plankGroup.add(m);
      return m;
    };
    mkS(new THREE.BoxGeometry(plankLen, 0.09, 0.28), accent, 0, 0, 0, 0, 0, 0, 'a1');
    for (const sx of [-1, 1]) {
      mkS(new THREE.BoxGeometry(0.38, 0.06, 0.30), accent2, sx * plankLen * 0.40, 0.075, 0, 0, 0, 0, 'a2');
      const grip = new THREE.CylinderGeometry(0.016, 0.016, 0.24, 8);
      grip.rotateX(HPI);
      mkS(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 8), steel, sx * plankLen * 0.28, 0.15, 0);
      mkS(grip, steelLight, sx * plankLen * 0.28, 0.26, 0);
    }
    grp.add(plankGroup);
    grp.userData.seesawPlank = plankGroup;
    enhanced = true;
  } else if (purp === 'planters') {
    addPart(new THREE.CylinderGeometry(Math.min(W, D) * 0.28, Math.min(W, D) * 0.42, H * 0.55, 16), '#8b5a2b', 0, H * 0.275, 0);
    addPart(new THREE.CylinderGeometry(Math.min(W, D) * 0.28, Math.min(W, D) * 0.28, 0.04, 16), '#4b3621', 0, H * 0.56, 0);
    for (let i = 0; i < 3; i++) addPart(new THREE.SphereGeometry(Math.min(W, D) * 0.22, 10, 8), '#3f8f45', (i - 1) * W * 0.2, H * 0.72, (i % 2 - 0.5) * D * 0.2);
    for (let i = 0; i < 6; i++) addPart(new THREE.SphereGeometry(0.035, 6, 5), i % 2 ? '#ffffff' : accent, Math.cos(i) * W * 0.22, H * 0.9, Math.sin(i) * D * 0.22);
    enhanced = true;
  } else if (purp === 'tables' || purp === 'picnic') {
    addPart(new THREE.BoxGeometry(W * 0.85, 0.08, D * 0.42), '#8b5a2b', 0, 0.72, 0);
    for (const x of [-W * 0.32, W * 0.32]) addRod([x, 0, 0], [x, 0.72, 0], 0.04, steel);
    if (purp === 'picnic') for (const z of [-D * 0.62, D * 0.62]) addPart(new THREE.BoxGeometry(W * 0.78, 0.07, 0.12), '#8b5a2b', 0, 0.45, z);
    enhanced = true;
  } else if (!purp || (!['basketball', 'goals', 'arenas', 'sandboxes', 'balance', 'bins', 'bike', 'bollards', 'dog', 'info', 'fences'].includes(purp))) {
    const hw = W * 0.38, hd = D * 0.34;
    for (const x of [-hw, hw]) addRod([x, 0, -hd], [x, H, -hd], 0.04, steel);
    addRod([-hw, H, -hd], [hw, H, -hd], 0.035, accent);
    addPart(new THREE.BoxGeometry(W * 0.5, H * 0.28, 0.08), accent2, 0, H * 0.48, -hd);
    addNet(W * 0.62, H * 0.55, 4, steelLight, hd, 0, H * 0.12);
    enhanced = true;
  }

  // 1. BASKETBALL HOOP
  if (!enhanced && (/basket|kosh|кош|arena[-_ ]?242|arena[-_ ]?243|r1390|r2212/i.test(name) || /basket|kosh|arena-242|arena-243|r1390|r2212/i.test(id))) {
    const mastH = Math.max(2.8, H);
    // Base anchor plate & bolts
    addPart(new THREE.BoxGeometry(0.4, 0.03, 0.4), '#0f172a', 0, 0.015, 0);
    // Upright main mast
    addPart(new THREE.BoxGeometry(0.12, mastH, 0.12), steel, 0, mastH / 2, 0);
    // Protective padding sleeve
    addPart(new THREE.BoxGeometry(0.24, 1.2, 0.24), accent, 0, 0.6, 0);
    // Overhang cantilever arm
    const armLen = 1.1;
    const armGeo = new THREE.BoxGeometry(0.1, 0.1, armLen);
    armGeo.translate(0, 0, armLen / 2);
    addPart(armGeo, steel, 0, mastH - 0.25, 0, -0.15, 0, 0);
    // Backboard
    const bbW = 1.8, bbH = 1.05;
    const bbZ = armLen + 0.1;
    const bbY = mastH - 0.1;
    addPart(new THREE.BoxGeometry(bbW, bbH, 0.03), '#f8fafc', 0, bbY, bbZ);
    // Inner target rectangle (red outline)
    addPart(new THREE.BoxGeometry(0.59, 0.03, 0.035), '#dc2626', 0, bbY + 0.225, bbZ);
    addPart(new THREE.BoxGeometry(0.59, 0.03, 0.035), '#dc2626', 0, bbY - 0.225, bbZ);
    addPart(new THREE.BoxGeometry(0.03, 0.45, 0.035), '#dc2626', -0.28, bbY, bbZ);
    addPart(new THREE.BoxGeometry(0.03, 0.45, 0.035), '#dc2626', 0.28, bbY, bbZ);
    // Orange Rim (mounted at regulation height)
    const rimY = bbY - bbH / 2 + 0.15;
    const rimZ = bbZ + 0.38;
    const rimGeo = new THREE.TorusGeometry(0.225, 0.016, 8, 24);
    rimGeo.rotateX(HPI);
    const rim = addPart(rimGeo, '#ea580c', 0, rimY, rimZ);
    rim.userData.sp3 = { ...o, meta: { ...(o.meta || {}), part: 'rim', rimR: 0.225 } };
    // White net mesh
    const netGeo = new THREE.CylinderGeometry(0.22, 0.12, 0.38, 12, 1, true);
    netGeo.translate(0, -0.19, 0);
    const netMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#f1f5f9'), wireframe: true, transparent: true, opacity: 0.75, roughness: 0.5 });
    const netMesh = new THREE.Mesh(netGeo, netMat);
    netMesh.position.set(0, rimY, rimZ);
    netMesh.userData = { sp3: o };
    grp.add(animateMesh(netMesh, { amp: 0.03, period: 2100, phase: (colIdx + 1) * 0.7 }));
  }
  // 2. GOAL / ARENA GOAL
  else if (/vrata|goal|футбол|хандбал|минифутбол|arena[-_ ]?240|arena[-_ ]?241/i.test(name) || /vrata|goal|football|handbal|arena-240|arena-241/i.test(id)) {
    const gW = W, gH = H, gD = Math.max(0.6, D);
    const postR = 0.045;
    const postGeo = new THREE.CylinderGeometry(postR, postR, gH, 16);
    postGeo.translate(0, gH / 2, 0);
    addPart(postGeo, '#ffffff', -gW / 2, 0, 0);
    addPart(postGeo, '#ffffff', gW / 2, 0, 0);
    const barGeo = new THREE.CylinderGeometry(postR, postR, gW, 16);
    barGeo.rotateZ(HPI);
    addPart(barGeo, '#ffffff', 0, gH, 0);
    // Rear ground frame
    const baseSideGeo = new THREE.CylinderGeometry(0.03, 0.03, gD, 12);
    baseSideGeo.rotateX(HPI);
    baseSideGeo.translate(0, 0.03, -gD / 2);
    addPart(baseSideGeo, '#ffffff', -gW / 2, 0, 0);
    addPart(baseSideGeo, '#ffffff', gW / 2, 0, 0);
    const baseBackGeo = new THREE.CylinderGeometry(0.03, 0.03, gW, 12);
    baseBackGeo.rotateZ(HPI);
    baseBackGeo.translate(0, 0.03, -gD);
    addPart(baseBackGeo, '#ffffff', 0, 0, 0);
    // Top depth arms
    const topArmLen = gD * 0.7;
    const topArmGeo = new THREE.CylinderGeometry(0.025, 0.025, topArmLen, 12);
    topArmGeo.rotateX(HPI);
    topArmGeo.translate(0, 0, -topArmLen / 2);
    addPart(topArmGeo, '#ffffff', -gW / 2, gH, 0);
    addPart(topArmGeo, '#ffffff', gW / 2, gH, 0);
    // Diagonal net back stays
    const diagLen = Math.hypot(gH, gD - topArmLen);
    const diagAng = Math.atan2(gD - topArmLen, gH);
    const diagGeo = new THREE.CylinderGeometry(0.02, 0.02, diagLen, 12);
    diagGeo.translate(0, diagLen / 2, 0);
    diagGeo.rotateX(-diagAng);
    addPart(diagGeo, '#ffffff', -gW / 2, 0, -gD);
    addPart(diagGeo, '#ffffff', gW / 2, 0, -gD);
    // Net back panel
    const netP = new THREE.PlaneGeometry(gW, gH);
    netP.translate(0, gH / 2, -gD * 0.6);
    netP.rotateX(-0.25);
    const netM = new THREE.MeshBasicMaterial({ color: new THREE.Color('#f1f5f9'), wireframe: true, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
    const netMesh = new THREE.Mesh(netP, netM);
    netMesh.userData = { sp3: o };
    grp.add(animateMesh(netMesh, { amp: 0.02, period: 2400, phase: (colIdx + 1) * 0.5 }));
  }
  // 3. PLAYGROUND SLIDE
  else if (purp === 'slides' || /пързал|parzalka|slide|тобоган|tobogan/i.test(name) || /parzalka|slide|tobogan/i.test(id)) {
    const postGeo = new THREE.CylinderGeometry(0.045, 0.045, H * 0.6, 12);
    postGeo.translate(0, H * 0.3, 0);
    for (const x of [-W * 0.35, W * 0.35]) for (const z of [-D * 0.3, D * 0.3]) addPart(postGeo.clone(), steel, x, 0, z);
    const platformY = H * 0.6;
    addPart(new THREE.BoxGeometry(W * 0.75, 0.08, D * 0.55), accent, 0, platformY, 0);
    const rungGeo = new THREE.CylinderGeometry(0.018, 0.018, H * 0.45, 10);
    rungGeo.rotateZ(HPI);
    for (let i = 0; i < 4; i++) addPart(rungGeo.clone(), steelLight, -W * 0.35, 0.18 + i * 0.13, D * 0.38);
    const chuteLen = Math.max(D * 0.9, H * 0.65);
    const chuteAng = Math.atan2(platformY - 0.3, chuteLen);
    const chute = new THREE.BoxGeometry(W * 0.35, 0.06, chuteLen);
    chute.translate(0, 0, chuteLen / 2);
    addPart(chute, accent, 0, 0.3, D * 0.45, chuteAng, 0, 0);
    addPart(new THREE.BoxGeometry(0.05, 0.18, chuteLen), steel, -W * 0.2, 0.38, D * 0.45, chuteAng, 0, 0);
    addPart(new THREE.BoxGeometry(0.05, 0.18, chuteLen), steel, W * 0.2, 0.38, D * 0.45, chuteAng, 0, 0);
  }
  // 4. PLAYGROUND SWING
  else if (purp === 'swings' || /люл|lyulka|swing/i.test(name) || /lyulka|swing/i.test(id)) {
    const legGeo = new THREE.CylinderGeometry(0.045, 0.045, H, 12);
    legGeo.translate(0, H / 2, 0);
    for (const x of [-W * 0.38, W * 0.38]) for (const z of [-D * 0.35, D * 0.35]) {
      addPart(legGeo.clone(), steel, x, 0, z, z < 0 ? -0.18 : 0.18);
    }
    const beam = new THREE.CylinderGeometry(0.055, 0.055, W, 12);
    beam.rotateZ(HPI);
    addPart(beam, steelLight, 0, H, 0);
    for (const x of [-W * 0.2, W * 0.2]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, H, 0);
      pivot.userData = { sp3: o, swing: true };
      const addPivotPart = (geo, matColor, px, py, pz) => {
        const mesh = new THREE.Mesh(geo, standardMaterial(matColor, 'plastic'));
        mesh.position.set(px, py, pz);
        mesh.userData = { sp3: o };
        pivot.add(mesh);
        return mesh;
      };
      const rope = new THREE.CylinderGeometry(0.012, 0.012, H * 0.48, 8);
      rope.translate(0, -H * 0.24, 0);
      addPivotPart(rope.clone(), steelLight, -0.1, 0, 0);
      addPivotPart(rope.clone(), steelLight, 0.1, 0, 0);
      addPivotPart(new THREE.BoxGeometry(0.45, 0.03, 0.2), accent, 0, -H * 0.5, 0).userData.siteSeat = true;
      grp.add(animateMesh(pivot, { swing: true, amp: 0.15, period: 1800, phase: (x + W) * 2 }));
    }
  }
  // 5. CLIMBING FRAME / WALL
  else if (purp === 'climbers' || purp === 'rope' || /катеруш|katerene|katerushka|climb|стена|stena|wall/i.test(name) || /kater|climb|stena|wall/i.test(id)) {
    for (let ix = 0; ix < 3; ix++) for (let iz = 0; iz < 3; iz++) {
      const h = H * (0.7 + 0.15 * ((ix + iz) % 3));
      const post = new THREE.CylinderGeometry(0.04, 0.04, h, 12);
      post.translate(0, h / 2, 0);
      addPart(post, steel, (ix - 1) * W * 0.4, 0, (iz - 1) * D * 0.4);
    }
    const rungStep = 0.3;
    for (let y = rungStep; y < H; y += rungStep) {
      addPart(new THREE.BoxGeometry(W * 0.8, 0.035, 0.04), (Math.round(y / rungStep) % 2) ? accent : steelLight, 0, y, 0);
      addPart(new THREE.BoxGeometry(0.04, 0.035, D * 0.8), (Math.round(y / rungStep) % 2) ? steelLight : accent, 0, y, 0);
    }
    if (/стена|stena|wall/i.test(name + ' ' + id)) {
      addPart(new THREE.BoxGeometry(W * 0.75, H * 0.65, 0.08), '#b45309', 0, H * 0.35, -D * 0.35);
      for (let i = 0; i < 5; i++) {
        const hold = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), standardMaterial(accent, 'plastic'));
        hold.position.set((i - 2) * W * 0.13, H * (0.25 + (i % 2) * 0.16), -D * 0.42);
        hold.userData = { sp3: o };
        grp.add(hold);
      }
    }
  }
  // 6. CAROUSEL
  else if (purp === 'carousels' || /въртел|въртящ|махало|vartelezhka|vartqshto|mahalo|carousel/i.test(name) || /vartelezhka|vartqshto|mahalo|carousel/i.test(id)) {
    addPart(new THREE.CylinderGeometry(0.08, 0.08, H, 12), steel, 0, H / 2, 0);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(W / 2, W / 2, 0.06, 24), standardMaterial(accent, 'plastic'));
    disc.position.y = 0.45;
    disc.userData = { sp3: o, spin: true };
    grp.add(animateMesh(disc, { spin: true, speed: 0.15 }));
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      const bar = new THREE.CylinderGeometry(0.018, 0.018, W * 0.7, 8);
      bar.rotateZ(HPI);
      addPart(bar, steelLight, Math.cos(a) * W * 0.25, 0.72, Math.sin(a) * W * 0.25, 0, a, 0);
    }
  }
  // 7. SPRING RIDER
  else if (purp === 'springers' || /пружин|prujin|spring|rocker/i.test(name) || /prujin|spring|rocker/i.test(id)) {
    for (let i = 0; i < 5; i++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 8, 18), standardMaterial(steel, 'steel'));
      coil.position.y = 0.08 + i * 0.06;
      coil.userData = { sp3: o };
      grp.add(coil);
    }
    const body = addPart(new THREE.BoxGeometry(W * 0.55, 0.18, D * 0.35), accent, 0, 0.55, 0);
    animateMesh(body, { amp: 0.08, period: 1500, phase: colIdx * 0.8 });
    addPart(new THREE.BoxGeometry(0.25, 0.04, 0.18), accent, 0, 0.68, D * 0.16);
    const grip = new THREE.CylinderGeometry(0.018, 0.018, 0.35, 8);
    grip.rotateX(HPI);
    addPart(grip, steel, -0.16, 0.68, D * 0.22);
    addPart(grip.clone(), steel, 0.16, 0.68, D * 0.22);
  }
  // 8. SANDBOX / BALANCE BEAM / SEESAW
  else if (purp === 'sandboxes' || /пясъч|sandbox/i.test(name) || /sandbox/i.test(id)) {
    const sand = new THREE.PlaneGeometry(W, D);
    sand.rotateX(-HPI);
    addPart(sand, '#d6b36a', 0, 0.02, 0);
    addPart(new THREE.BoxGeometry(W, 0.22, 0.08), steel, 0, 0.11, -D / 2);
    addPart(new THREE.BoxGeometry(W, 0.22, 0.08), steel, 0, 0.11, D / 2);
    addPart(new THREE.BoxGeometry(0.08, 0.22, D), steel, -W / 2, 0.11, 0);
    addPart(new THREE.BoxGeometry(0.08, 0.22, D), steel, W / 2, 0.11, 0);
  }
  else if (purp === 'balance' || /греда|баланс|beam|balance/i.test(name) || /greda|balans|beam|balance/i.test(id)) {
    addPart(new THREE.BoxGeometry(W, 0.12, 0.18), accent, 0, 0.55, 0);
    addPart(new THREE.BoxGeometry(0.12, 0.55, 0.12), steel, -W * 0.3, 0.27, 0);
    addPart(new THREE.BoxGeometry(0.12, 0.55, 0.12), steel, W * 0.3, 0.27, 0);
  }
  else if (/клатуш|seesaw/i.test(name) || /klatushka|seesaw/i.test(id)) {
    const plank = addPart(new THREE.BoxGeometry(W, 0.12, 0.28), accent, 0, 0.55, 0);
    animateMesh(plank, { amp: 0.12, period: 1900, phase: colIdx * 0.6 });
    addPart(new THREE.ConeGeometry(0.22, 0.5, 4), steel, 0, 0.25, 0);
  }
  else if (purp === 'playhouses') {
    addPart(new THREE.BoxGeometry(W * 0.75, H * 0.48, D * 0.7), accent, 0, H * 0.24, 0);
    const roof = Math.atan2(H * 0.28, Math.max(0.2, W * 0.42));
    const half = new THREE.BoxGeometry(W * 0.55, 0.08, D * 0.82);
    addPart(half.clone(), accent, -W * 0.2, H * 0.62, 0, 0, 0, -roof);
    addPart(half.clone(), accent, W * 0.2, H * 0.62, 0, 0, 0, roof);
  }
  else if (purp === 'multiplay') {
    const post = new THREE.CylinderGeometry(0.05, 0.05, H * 0.72, 10);
    post.translate(0, H * 0.36, 0);
    for (const x of [-W * 0.3, W * 0.3]) for (const z of [-D * 0.25, D * 0.25]) addPart(post.clone(), steel, x, 0, z);
    for (const py of [H * 0.45, H * 0.7]) addPart(new THREE.BoxGeometry(W * 0.58, 0.08, D * 0.5), accent, 0, py, 0);
    const roof = new THREE.BoxGeometry(W * 0.45, 0.08, D * 0.45);
    addPart(roof, accent, 0, H * 0.92, 0, 0, 0, Math.atan2(H * 0.12, W * 0.25));
    const chute = new THREE.BoxGeometry(W * 0.28, 0.06, D * 0.8);
    chute.translate(0, 0, D * 0.4);
    addPart(chute, accent, W * 0.42, H * 0.35, 0, Math.atan2(H * 0.35, D * 0.8), 0, 0);
    addPart(new THREE.BoxGeometry(0.05, H * 0.55, D * 0.1), steelLight, -W * 0.42, H * 0.27, 0);
  }
  else if (purp === 'trampoline') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.max(0.25, W * 0.42), 0.06, 8, 24), standardMaterial(steel, 'steel'));
    ring.rotation.x = HPI; ring.userData = { sp3: o }; grp.add(ring);
    const mat = new THREE.Mesh(new THREE.CylinderGeometry(Math.max(0.2, W * 0.36), Math.max(0.2, W * 0.36), 0.04, 24), standardMaterial('#1f2937', 'plastic'));
    mat.position.y = 0.08; mat.userData = { sp3: o }; grp.add(mat);
  }
  else if (purp === 'benches') {
    for (let i = -1; i <= 1; i++) addPart(new THREE.BoxGeometry(W * 0.9, 0.055, 0.09), '#b45309', 0, 0.48, i * 0.12);
    for (const x of [-W * 0.38, W * 0.38]) addPart(new THREE.BoxGeometry(0.07, 0.48, D * 0.7), steel, x, 0.24, 0);
    addPart(new THREE.BoxGeometry(W * 0.9, 0.14, 0.06), '#b45309', 0, 0.78, -D * 0.28);
  }
  else if (purp === 'tables' || purp === 'picnic') {
    addPart(new THREE.BoxGeometry(W * 0.9, 0.08, D * 0.7), '#b45309', 0, 0.7, 0);
    for (const x of [-W * 0.3, W * 0.3]) addPart(new THREE.BoxGeometry(0.08, 0.7, D * 0.55), steel, x, 0.35, 0);
    if (purp === 'picnic') for (const z of [-D * 0.65, D * 0.65]) addPart(new THREE.BoxGeometry(W * 0.85, 0.06, 0.12), '#b45309', 0, 0.45, z);
  }
  else if (purp === 'planters') {
    addPart(new THREE.BoxGeometry(W * 0.7, H * 0.35, D * 0.7), '#9a6b43', 0, H * 0.175, 0);
    addPart(new THREE.SphereGeometry(Math.min(W, D) * 0.42, 12, 8), '#3f8f45', 0, H * 0.62, 0);
  }
  else if (purp === 'bins') {
    addPart(new THREE.CylinderGeometry(W * 0.35, W * 0.4, H * 0.7, 16), steel, 0, H * 0.35, 0);
    addPart(new THREE.CylinderGeometry(W * 0.38, W * 0.38, 0.06, 16), accent, 0, H * 0.72, 0);
  }
  else if (purp === 'bike') {
    for (let i = -1; i <= 1; i++) {
      const x = i * W * 0.28;
      addPart(new THREE.CylinderGeometry(0.025, 0.025, H * 0.75, 8), steel, x - 0.16, H * 0.375, 0);
      addPart(new THREE.CylinderGeometry(0.025, 0.025, H * 0.75, 8), steel, x + 0.16, H * 0.375, 0);
      const bar = new THREE.CylinderGeometry(0.025, 0.025, 0.32, 8); bar.rotateX(HPI);
      addPart(bar, steel, x, H * 0.75, 0);
    }
  }
  else if (purp === 'bollards') {
    addPart(new THREE.CylinderGeometry(W * 0.2, W * 0.24, H * 0.75, 12), steel, 0, H * 0.375, 0);
    addPart(new THREE.SphereGeometry(W * 0.24, 12, 8), accent, 0, H * 0.78, 0);
  }
  else if (purp === 'dog') {
    const post = new THREE.CylinderGeometry(0.035, 0.035, H * 0.7, 8);
    addPart(post, steel, -W * 0.3, H * 0.35, 0); addPart(post.clone(), steel, W * 0.3, H * 0.35, 0);
    addPart(new THREE.CylinderGeometry(0.025, 0.025, W * 0.6, 8), accent, 0, H * 0.55, 0, 0, 0, HPI);
  }
  else if (purp === 'info') {
    addPart(new THREE.CylinderGeometry(0.04, 0.04, H * 0.65, 8), steel, 0, H * 0.325, 0);
    addPart(new THREE.BoxGeometry(W * 0.75, H * 0.35, 0.05), accent, 0, H * 0.75, 0);
  }
  else if (purp === 'fences') {
    for (const x of [-W * 0.4, 0, W * 0.4]) addPart(new THREE.CylinderGeometry(0.03, 0.03, H, 8), steel, x, H / 2, 0);
    addPart(new THREE.BoxGeometry(W * 0.8, 0.05, 0.05), accent, 0, H * 0.35, 0);
    addPart(new THREE.BoxGeometry(W * 0.8, 0.05, 0.05), accent, 0, H * 0.7, 0);
  }
  else if (purp === 'shelters') {
    const post = new THREE.CylinderGeometry(0.04, 0.04, H * 0.8, 8);
    for (const x of [-W * 0.4, W * 0.4]) for (const z of [-D * 0.35, D * 0.35]) addPart(post.clone(), steel, x, H * 0.4, z);
    addPart(new THREE.BoxGeometry(W, 0.1, D), accent, 0, H * 0.8, 0);
  }
  // 3. FITNESS / CALISTHENICS / WORKOUT STATION
  else if (/fitnes|fitness|lost|shved|uspored|pull|dip|gym|street|workout|trenajor|steper|kater/i.test(name) || /fitnes|fitness|lost|shved|uspored|pull|dip|gym|street|workout|trenajor|steper|kater/i.test(id)) {
    const postR = 0.045, barR = 0.018;
    const hw = W / 2, hd = D / 2;
    const postGeo = new THREE.CylinderGeometry(postR, postR, H, 16);
    postGeo.translate(0, H / 2, 0);
    addPart(postGeo, steel, -hw, 0, -hd);
    addPart(postGeo, steel, hw, 0, -hd);
    addPart(postGeo, steel, -hw, 0, hd);
    addPart(postGeo, steel, hw, 0, hd);
    // Top pull-up / cross bars
    const barXGeo = new THREE.CylinderGeometry(barR, barR, W, 12);
    barXGeo.rotateZ(HPI);
    addPart(barXGeo, accent, 0, H - 0.05, -hd);
    addPart(barXGeo, accent, 0, H - 0.05, hd);
    const barZGeo = new THREE.CylinderGeometry(barR, barR, D, 12);
    barZGeo.rotateX(HPI);
    addPart(barZGeo, steelLight, -hw, H - 0.05, 0);
    addPart(barZGeo, steelLight, hw, H - 0.05, 0);
    // Intermediate horizontal rungs
    const rungs = Math.max(2, Math.floor(H / 0.35));
    for (let i = 1; i < rungs; i++) {
      const ry = (H / rungs) * i;
      addPart(barXGeo.clone(), steelLight, 0, ry, -hd);
    }
    // Parallel dip bar handles
    const dipGeo = new THREE.CylinderGeometry(0.022, 0.022, D * 1.2, 12);
    dipGeo.rotateX(HPI);
    addPart(dipGeo, accent, -hw - 0.25, Math.min(1.1, H * 0.5), 0);
    addPart(dipGeo, accent, hw + 0.25, Math.min(1.1, H * 0.5), 0);
    addPart(new THREE.BoxGeometry(0.25, 0.04, 0.04), steel, -hw - 0.125, Math.min(1.1, H * 0.5), -hd * 0.6);
    addPart(new THREE.BoxGeometry(0.25, 0.04, 0.04), steel, hw + 0.125, Math.min(1.1, H * 0.5), -hd * 0.6);
  }
  // 4. BENCH / TABLE / REST PROPS
  else if (/peyk|bench|stol|masa|table|most|greda|tramplin|kanyon/i.test(name) || /peyk|bench|stol|masa|table|most|greda|tramplin|kanyon/i.test(id)) {
    const seatH = Math.min(0.48, H * 0.6);
    const legGeo = new THREE.BoxGeometry(0.06, seatH, 0.06);
    legGeo.translate(0, seatH / 2, 0);
    addPart(legGeo, steel, -W / 2 + 0.1, 0, -D / 2 + 0.1);
    addPart(legGeo, steel, W / 2 - 0.1, 0, -D / 2 + 0.1);
    addPart(legGeo, steel, -W / 2 + 0.1, 0, D / 2 - 0.1);
    addPart(legGeo, steel, W / 2 - 0.1, 0, D / 2 - 0.1);
    // Wooden slats for top
    const slatW = 0.12, gap = 0.02;
    const numSlats = Math.max(2, Math.floor(D / (slatW + gap)));
    for (let i = 0; i < numSlats; i++) {
      const sz = -D / 2 + (i + 0.5) * (D / numSlats);
      addPart(new THREE.BoxGeometry(W, 0.04, slatW), '#b45309', 0, seatH + 0.02, sz);
    }
    if (H > 0.6) {
      addPart(new THREE.BoxGeometry(0.05, 0.45, 0.05), steel, -W / 2 + 0.1, seatH + 0.22, -D / 2 + 0.05);
      addPart(new THREE.BoxGeometry(0.05, 0.45, 0.05), steel, W / 2 - 0.1, seatH + 0.22, -D / 2 + 0.05);
      addPart(new THREE.BoxGeometry(W, 0.14, 0.03), '#b45309', 0, seatH + 0.35, -D / 2 + 0.03);
    }
  }
  // 5. GENERIC ARCHITECTURAL APPARATUS
  else {
    const postR = 0.035;
    const hw = W / 2, hd = D / 2;
    const postGeo = new THREE.CylinderGeometry(postR, postR, H, 16);
    postGeo.translate(0, H / 2, 0);
    addPart(postGeo, steel, -hw, 0, -hd);
    addPart(postGeo, steel, hw, 0, -hd);
    addPart(postGeo, steel, -hw, 0, hd);
    addPart(postGeo, steel, hw, 0, hd);
    // Perimeter safety top rail
    const railX = new THREE.CylinderGeometry(0.02, 0.02, W, 12);
    railX.rotateZ(HPI);
    addPart(railX, accent, 0, H, -hd);
    addPart(railX, accent, 0, H, hd);
    const railZ = new THREE.CylinderGeometry(0.02, 0.02, D, 12);
    railZ.rotateX(HPI);
    addPart(railZ, accent, -hw, H, 0);
    addPart(railZ, accent, hw, H, 0);
    addPart(railX.clone(), steelLight, 0, H * 0.5, -hd);
    addPart(railX.clone(), steelLight, 0, H * 0.5, hd);
  }

  const sh = contactShadow(W, D);
  sh.position.set(0, -(o.pos[1] || 0) + 0.008, 0);
  sh.rotation.order = 'YXZ';
  sh.rotation.set(-(o.tiltX || 0), 0, -(o.tiltZ || 0));
  grp.add(sh);

  grp.rotation.order = 'YXZ';
  grp.position.set(o.pos[0], o.pos[1] || 0, o.pos[2]);
  const rigRotY = typeof o.rotY === 'number' ? o.rotY : (o.pos[2] < 0 ? Math.PI : 0);
  grp.rotation.set(typeof o.tiltX === 'number' ? o.tiltX : 0, rigRotY, typeof o.tiltZ === 'number' ? o.tiltZ : 0);
  grp.traverse((part) => {
    if (part.isMesh && !part.userData.contactShadow) {
      part.castShadow = true;
      part.receiveShadow = true;
    }
  });
  return grp;
}

/* ── one scene object → THREE.Object3D ─────────────────────────────── */
const HPI = Math.PI / 2;
const TAU = Math.PI * 2;
const CACHED_TEX = new WeakSet();
function isFenceKind(kind) { return kind === 'fence' || kind === 'fence-post' || kind === 'gallery-net' || kind === 'gate'; }
/* Standing photo panel for an equipment unit: two perpendicular planes so the
   product reads from every azimuth. Hidden until the texture resolves. */
function buildPhotoPanel(o, fp) {
  const grp = new THREE.Group();
  grp.userData = { photoPanel: true };
  const h = Math.max(0.4, fp.h || (o.size && o.size[1]) || 1);
  const w = Math.min(fp.w || (o.size && o.size[0]) || h, h * 1.3);
  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(0, h / 2, 0);
  const mat = new THREE.MeshBasicMaterial({
    transparent: true, alphaTest: 0.06, side: THREE.DoubleSide, depthWrite: false
  });
  for (const a of [0, HPI]) {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.y = a;
    m.renderOrder = 60;
    m.userData = { sp3: o, photoPlane: true };
    grp.add(m);
  }
  grp.visible = false;
  return grp;
}

const FOLIAGE_UNIT = (() => {
  const cyl = new THREE.CylinderGeometry(0.72, 1, 1, 8);
  const cone = new THREE.ConeGeometry(1, 1, 11, 3);
  const cPos = cone.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i), y = cPos.getY(i), z = cPos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.04) {
      const ang = Math.atan2(z, x);
      const lump = 0.88 + 0.16 * Math.sin(ang * 5 + y * 3.1) + 0.09 * Math.cos(ang * 3 - y * 2.4);
      const droop = (y < -0.15) ? -0.08 * (0.5 + 0.5 * Math.sin(ang * 7)) : 0;
      cPos.setXYZ(i, x * lump, y + droop, z * lump);
    }
  }
  cone.computeVertexNormals();
  const sphere = new THREE.SphereGeometry(1, 14, 11);
  const sPos = sphere.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const x = sPos.getX(i), y = sPos.getY(i), z = sPos.getZ(i);
    const n = 0.90 + 0.10 * Math.sin(x * 4.2 + z * 2.7) * Math.cos(y * 3.8 + x * 1.9)
            + 0.06 * Math.sin(z * 6.3 - y * 4.1);
    sPos.setXYZ(i, x * n, y * n, z * n);
  }
  sphere.computeVertexNormals();
  const disc = new THREE.CircleGeometry(1, 18);
  disc.rotateX(-HPI);
  for (const g of [cyl, cone, sphere, disc]) g.userData.__shared = true;
  return { cyl, cone, sphere, disc };
})();
const FOLIAGE_SHADOW_MAT = new THREE.MeshBasicMaterial({
  color: '#1b2617', transparent: true, opacity: 0.20, depthWrite: false
});
FOLIAGE_SHADOW_MAT.userData.__shared = true;
const FOLIAGE_MAT_CACHE = new Map();
function foliagePaletteMat(hex, rough = 0.88) {
  const k = hex + '|' + rough;
  if (FOLIAGE_MAT_CACHE.has(k)) return FOLIAGE_MAT_CACHE.get(k);
  const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 0.01 });
  m.userData.__shared = true;
  FOLIAGE_MAT_CACHE.set(k, m);
  return m;
}
function shadePaletteHex(baseHex, dl) {
  const c = new THREE.Color(baseHex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0.12, Math.min(0.84, hsl.l + dl)));
  return '#' + c.getHexString();
}

function buildObject(o, L, W, onPhoto) {
  const kind = o.meta && o.meta.kind;
  const isMark = kind === 'marking';
  const isDim = kind === 'dim-line';
  if (o.type === 'text') {
    const spr = textSprite(o.text, o.size, o.color);
    spr.position.set(o.pos[0], o.pos[1], o.pos[2]);
    return spr;
  }
  if (o.type === 'billboard' && kind === 'equipment' && o.meta?.part === 'photo') {
    /* Product photography is a reference card for a physical rig, not the
       apparatus itself. Keep the photo available above the rig. */
    const fp = o.meta.fp || { w: o.size[0], h: o.size[1], d: o.size[2] || o.size[0] };
    const rigObj = Object.assign({}, o, {
      type: 'box',
      size: [fp.w, fp.h, fp.d],
      meta: Object.assign({}, o.meta, { part: null })
    });
    const rig = buildEquipmentRig3D(rigObj);
    if (typeof onPhoto === 'function') onPhoto(rig, o, L, W);
    tryProperModel(rig, o);
    return rig;
  }
  if (o.type === 'billboard') {
    const bh = o.size[1] || 1;
    const bw = o.size[0] || bh;
    const geo = new THREE.PlaneGeometry(bw, bh);
    geo.translate(0, bh / 2, 0);
    const frontMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffffff'), transparent: true, opacity: 0, alphaTest: 0.05, side: THREE.DoubleSide, depthWrite: false
    });
    const front = new THREE.Mesh(geo, frontMat);
    front.userData = { sp3: o, photoPlane: true };
    const fp = (o.meta && o.meta.fp) || { w: bw, d: bw };
    const grp = new THREE.Group();
    grp.userData = { sp3: o, unitGroup: true, billboard: true };
    grp.add(front);
    const sh = contactShadow(fp.w || bw, fp.d || bw);
    sh.position.set(0, -(o.pos[1] || 0) + 0.008, 0);
    sh.rotation.order = 'YXZ';
    sh.rotation.set(-(o.tiltX || 0), 0, -(o.tiltZ || 0));
    grp.add(sh);
    grp.position.set(o.pos[0], o.pos[1] || 0, o.pos[2]);
    grp.rotation.order = 'YXZ';
    const initRot = typeof o.rotY === 'number' ? o.rotY : (o.pos[2] < 0 ? Math.PI : 0);
    grp.rotation.set(typeof o.tiltX === 'number' ? o.tiltX : 0, initRot, typeof o.tiltZ === 'number' ? o.tiltZ : 0);
    if (typeof onPhoto === 'function') onPhoto(grp, o, L, W);
    return grp;
  }
  if (o.type === 'ribbon' && Array.isArray(o.points) && o.points.length >= 2) {
    // Raised variable-width organic curved path with sloped chamfered sides + soft grass-to-path skirt
    const pts = o.points;
    const closed = !!o.closed;
    const count = closed ? pts.length + 1 : pts.length;
    const baseY = -0.018;
    const topY = 0.004; // 2.2 cm proud of the -0.016 park lawn (flush with outer park paths)
    const bevelW = 0.16;
    const verts = [], uvs = [], indices = [];
    const skirtVerts = [], skirtUvs = [], skirtIdx = [];
    let arcLen = 0;

    for (let i = 0; i < count; i++) {
      const idx = i % pts.length;
      const prev = pts[closed ? (idx - 1 + pts.length) % pts.length : Math.max(0, idx - 1)];
      const cur = pts[idx];
      const next = pts[closed ? (idx + 1) % pts.length : Math.min(pts.length - 1, idx + 1)];
      if (i > 0) {
        const pPrev = pts[(i - 1) % pts.length];
        arcLen += Math.hypot(cur[0] - pPrev[0], cur[1] - pPrev[1]);
      }
      let tx = next[0] - prev[0], tz = next[1] - prev[1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const nx = -tz, nz = tx;
      const hw = cur[2] != null ? cur[2] : 1.0;
      const u = arcLen / 4.2;

      // 4 cross-section vertices: outer-left (y=baseY), top-left, top-right, outer-right (y=baseY)
      verts.push(
        cur[0] + nx * (hw + bevelW), baseY, cur[1] + nz * (hw + bevelW),
        cur[0] + nx * hw,            topY,  cur[1] + nz * hw,
        cur[0] - nx * hw,            topY,  cur[1] - nz * hw,
        cur[0] - nx * (hw + bevelW), baseY, cur[1] - nz * (hw + bevelW)
      );
      uvs.push(u, 0, u, 0.12, u, 0.88, u, 1);

      // Soft feathered grass-edge transition skirt extending +0.42m past the path edge
      const sw = hw + bevelW + 0.42;
      skirtVerts.push(
        cur[0] + nx * sw, baseY + 0.005, cur[1] + nz * sw,
        cur[0] - nx * sw, baseY + 0.005, cur[1] - nz * sw
      );
      skirtUvs.push(u, 0, u, 1);

      if (i < count - 1) {
        const b = i * 4, n = (i + 1) * 4;
        // 3 quads across cross section (left slope, flat top, right slope)
        for (let q = 0; q < 3; q++) {
          indices.push(b + q, n + q, b + q + 1, b + q + 1, n + q, n + q + 1);
        }
        const sb = i * 2, sn = (i + 1) * 2;
        skirtIdx.push(sb, sn, sb + 1, sb + 1, sn, sn + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const pathTex = gravelPathTexture(o.color || '#ddd2ba', !!o.paved);
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: pathTex, roughness: o.paved ? 0.84 : 0.92, metalness: 0.02
    });
    const grp = new THREE.Group();
    grp.userData = { sp3: o };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true; mesh.castShadow = false;
    mesh.userData = { sp3: o };
    grp.add(mesh);

    // Subtle feathered moss-edge transition strictly beneath the path edge so intersections stay crisp
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtVerts, 3));
    sGeo.setAttribute('uv', new THREE.Float32BufferAttribute(skirtUvs, 2));
    sGeo.setIndex(skirtIdx);
    sGeo.computeVertexNormals();
    const sMat = new THREE.MeshStandardMaterial({
      color: '#9c977b', alphaMap: softEdgeAlphaTexture(),
      transparent: true, opacity: 0.24, depthWrite: false, roughness: 0.96
    });
    const sMesh = new THREE.Mesh(sGeo, sMat);
    sMesh.position.y = -0.006;
    sMesh.receiveShadow = true; sMesh.castShadow = false;
    sMesh.userData = { sp3: o };
    grp.add(sMesh);
    return grp;
  }
  if (o.type === 'blob' && Array.isArray(o.contour) && o.contour.length >= 3) {
    const grp = new THREE.Group();
    grp.userData = { sp3: o };
    if (kind === 'field-organic') {
      const sh = contourToShape(o.contour);
      const geo = new THREE.ExtrudeGeometry(sh, {
        depth: 0.019, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.28, bevelSegments: 2
      });
      geo.rotateX(-HPI);
      applyPlanarWorldUV(geo, 9);
      const mat = new THREE.MeshStandardMaterial({
        color: '#ffffff', map: organicLawnTexture(), roughness: 0.94, metalness: 0
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = -0.035; // top sits cleanly at y = -0.016 (seamless with outer lawn)
      mesh.receiveShadow = true; mesh.castShadow = false;
      mesh.userData = { sp3: o };
      grp.add(mesh);
      return grp;
    }
    if (kind === 'plaza-organic') {
      const sh = contourToShape(o.contour);
      const geo = new THREE.ExtrudeGeometry(sh, {
        depth: 0.022, bevelEnabled: true, bevelThickness: 0.010, bevelSize: 0.12, bevelSegments: 2
      });
      geo.rotateX(-HPI);
      applyPlanarWorldUV(geo, 4.2);
      const mat = new THREE.MeshStandardMaterial({
        color: '#ffffff', map: gravelPathTexture(o.color || '#ddd2ba', !!o.paved),
        roughness: o.paved ? 0.84 : 0.92, metalness: 0.02,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = -0.0185; // flush with path-ribbon top (+0.0035..+0.004)
      mesh.receiveShadow = true; mesh.castShadow = false;
      mesh.userData = { sp3: o };
      grp.add(mesh);
      return grp;
    }
    if (kind === 'safety-pad') {
      // Raised beveled EPDM rubber safety-surfacing island with tactile kerb edge
      const sh = contourToShape(o.contour);
      const rimGeo = new THREE.ExtrudeGeometry(sh, {
        depth: 0.032, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.18, bevelSegments: 3
      });
      rimGeo.rotateX(-HPI);
      const rimMat = new THREE.MeshStandardMaterial({
        color: o.rimColor || '#7d664f', roughness: 0.90, metalness: 0.02
      });
      const rimMesh = new THREE.Mesh(rimGeo, rimMat);
      rimMesh.position.y = -0.027;
      rimMesh.receiveShadow = true; rimMesh.castShadow = true;
      rimMesh.userData = { sp3: o };
      grp.add(rimMesh);

      const topGeo = new THREE.ExtrudeGeometry(sh, {
        depth: 0.024, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.04, bevelSegments: 2
      });
      topGeo.rotateX(-HPI);
      applyPlanarWorldUV(topGeo, 3.6);
      const topMat = new THREE.MeshStandardMaterial({
        color: '#ffffff', map: epdmGranuleTexture(o.color || '#d7a173'),
        roughness: 0.88, metalness: 0.01
      });
      const topMesh = new THREE.Mesh(topGeo, topMat);
      topMesh.position.y = -0.018; // top sits cleanly at y = +0.006 (2.2 cm proud of lawn, below 0.017 EN lines)
      topMesh.receiveShadow = true; topMesh.castShadow = false;
      topMesh.userData = { sp3: o };
      grp.add(topMesh);
      return grp;
    }
    if (kind === 'water-organic') {
      // Natural kidney pond: hollow pebble bank ring + dark basin (y=0.008) + animated rippled water (y=0.026)
      if (Array.isArray(o.bankContour) && o.bankContour.length >= 3) {
        const bShape = contourToShape(o.bankContour);
        const hole = new THREE.Path();
        hole.moveTo(o.contour[0][0], -o.contour[0][1]);
        for (let i = 1; i < o.contour.length; i++) hole.lineTo(o.contour[i][0], -o.contour[i][1]);
        hole.closePath();
        bShape.holes.push(hole);
        const bGeo = new THREE.ExtrudeGeometry(bShape, {
          depth: 0.020, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.20, bevelSegments: 2
        });
        bGeo.rotateX(-HPI);
        applyPlanarWorldUV(bGeo, 3.5);
        const bMesh = new THREE.Mesh(bGeo, new THREE.MeshStandardMaterial({
          color: '#ffffff', map: gravelPathTexture('#cdc3ac', false), roughness: 0.92
        }));
        bMesh.position.y = -0.022; // top sits at y = +0.006, framing the water without sitting under it
        bMesh.receiveShadow = true; bMesh.userData = { sp3: o };
        grp.add(bMesh);
      }
      const wShape = contourToShape(o.contour);
      const basinGeo = new THREE.ShapeGeometry(wShape, 18);
      basinGeo.rotateX(-HPI);
      const basin = new THREE.Mesh(basinGeo, new THREE.MeshStandardMaterial({
        color: '#234958', roughness: 0.88
      }));
      basin.position.y = 0.008;
      basin.receiveShadow = true; basin.userData = { sp3: o };
      grp.add(basin);

      const pondCenter = o.pos ? [o.pos[0], o.pos[2]] : [0, 0];
      const pondRadius = o.radius || 3.5;
      const waterCtrl = createPondWaterController(o.contour, pondCenter, pondRadius);
      const waterGeo = new THREE.ShapeGeometry(wShape, 28);
      waterGeo.rotateX(-HPI);
      const water = new THREE.Mesh(waterGeo, waterCtrl.material);
      water.position.y = 0.026;
      water.receiveShadow = false; water.userData = { sp3: o, isWater: true };
      grp.add(water);
      const lilies = buildPondLilies(pondCenter, pondRadius, Math.abs(Math.round(pondCenter[0] * 100 + pondCenter[1] * 31)));
      lilies.position.y = 0.012; // floats right on top of y=0.026 water surface
      grp.add(lilies);
      grp.userData.pondWater = waterCtrl;
      grp.userData.pondLilies = lilies;
      return grp;
    }
    if (kind === 'flowerbed-organic') {
      // Mounded organic planting bed with lush leafy cushion + grouped blossoms (4 instanced meshes)
      const sh = contourToShape(o.contour);
      const curbGeo = new THREE.ExtrudeGeometry(sh, {
        depth: 0.085, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.14, bevelSegments: 2
      });
      curbGeo.rotateX(-HPI);
      const curb = new THREE.Mesh(curbGeo, standardMaterial('#9c9586', 'default'));
      curb.position.y = -0.022;
      curb.receiveShadow = true; curb.castShadow = true;
      curb.userData = { sp3: o };
      grp.add(curb);

      const soilGeo = new THREE.ExtrudeGeometry(sh, {
        depth: 0.095, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2
      });
      soilGeo.rotateX(-HPI);
      const soil = new THREE.Mesh(soilGeo, standardMaterial('#4c3926', 'wood'));
      soil.position.y = -0.006;
      soil.receiveShadow = true; soil.castShadow = false;
      soil.userData = { sp3: o };
      grp.add(soil);

      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [px, pz] of o.contour) {
        if (px < minX) minX = px; if (px > maxX) maxX = px;
        if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
      }
      const bSeed = Math.abs(Math.round((minX + maxX) * 500) * 7919 + Math.round((minZ + maxZ) * 500));
      const rnd = mulberry32(bSeed);

      // Dense green leafy cushion mounds covering the soil organically
      const leafCount = 38;
      const leafMatA = foliagePaletteMat('#456e35', 0.88);
      const leafMatB = foliagePaletteMat('#588442', 0.86);
      const leavesA = new THREE.InstancedMesh(FOLIAGE_UNIT.sphere, leafMatA, leafCount);
      const leavesB = new THREE.InstancedMesh(FOLIAGE_UNIT.sphere, leafMatB, leafCount);
      const bloomCount = 34;
      const bloomGeo = FOLIAGE_UNIT.sphere;
      const bloomA = new THREE.InstancedMesh(bloomGeo, standardMaterial(o.color || '#d8667a', 'default'), bloomCount);
      const bloomB = new THREE.InstancedMesh(bloomGeo, standardMaterial('#f0cf65', 'default'), bloomCount);
      const dummy = new THREE.Object3D();
      let la = 0, lb = 0, ba = 0, bb = 0, tries = 0;
      while ((la + lb) < leafCount && tries++ < 420) {
        const px = minX + rnd() * (maxX - minX);
        const pz = minZ + rnd() * (maxZ - minZ);
        if (!pointInContour(px, pz, o.contour)) continue;
        const r = 0.22 + rnd() * 0.22;
        dummy.position.set(px, 0.14 + rnd() * 0.08, pz);
        dummy.rotation.set(0, rnd() * TAU, 0);
        dummy.scale.set(r * (0.9 + rnd() * 0.25), r * (0.58 + rnd() * 0.24), r * (0.9 + rnd() * 0.25));
        dummy.updateMatrix();
        if (rnd() < 0.55) leavesA.setMatrixAt(la++, dummy.matrix);
        else leavesB.setMatrixAt(lb++, dummy.matrix);
        if (rnd() < 0.78 && (ba + bb) < bloomCount) {
          for (let k = 0; k < 2 && (ba + bb) < bloomCount; k++) {
            const br = 0.065 + rnd() * 0.045;
            dummy.position.set(px + (rnd() - 0.5) * r * 1.1, 0.24 + r * 0.42 + rnd() * 0.06, pz + (rnd() - 0.5) * r * 1.1);
            dummy.scale.set(br * 1.15, br * 0.85, br * 1.15);
            dummy.updateMatrix();
            if ((ba + bb) % 3 !== 0) bloomA.setMatrixAt(ba++, dummy.matrix);
            else bloomB.setMatrixAt(bb++, dummy.matrix);
          }
        }
      }
      leavesA.count = la; leavesA.instanceMatrix.needsUpdate = true; leavesA.castShadow = true; leavesA.receiveShadow = true;
      leavesB.count = lb; leavesB.instanceMatrix.needsUpdate = true; leavesB.castShadow = true; leavesB.receiveShadow = true;
      bloomA.count = ba; bloomA.instanceMatrix.needsUpdate = true;
      bloomB.count = bb; bloomB.instanceMatrix.needsUpdate = true;
      grp.add(leavesA, leavesB, bloomA, bloomB);
      return grp;
    }
  }
  if (o.type === 'berm') {
    // Smooth cosine-bell grassy meadow mound for real terrain relief
    const rings = 5, segs = 22;
    const verts = [], uvs = [], indices = [];
    const rx = o.rx || 4, rz = o.rz || 3, h = o.h || 0.55;
    verts.push(0, h, 0);
    uvs.push(0, 0);
    for (let r = 1; r <= rings; r++) {
      const t = r / rings;
      const y = h * 0.5 * (1 + Math.cos(Math.PI * t));
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * TAU;
        const x = Math.cos(a) * rx * t;
        const z = Math.sin(a) * rz * t;
        verts.push(x, y, z);
        uvs.push(x / 16, z / 16);
      }
    }
    for (let s = 0; s < segs; s++) {
      indices.push(0, 1 + ((s + 1) % segs), 1 + s);
    }
    for (let r = 1; r < rings; r++) {
      const rowA = 1 + (r - 1) * segs;
      const rowB = 1 + r * segs;
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        indices.push(rowA + s, rowA + sn, rowB + s, rowB + s, rowA + sn, rowB + sn);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: organicLawnTexture('#5a7e42'), roughness: 0.94, metalness: 0
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(o.pos[0], -0.018, o.pos[2]);
    m.rotation.y = o.rotY || 0;
    m.receiveShadow = true; m.castShadow = true;
    m.userData = { sp3: o };
    return m;
  }
  if (o.type === 'tree') {
    // Realistic botanical tree (real branching trunk + alpha-cutout leaf cards)
    // Auto-instanced by foliageBatch in rebuild() for ultra-low draw calls!
    const height = Math.max(4.4, o.height || 6.2), crown = Math.max(1.4, o.crown || 2.1);
    const variant = o.variant || 'broadleaf';
    const seed = Math.abs(Math.round((o.pos[0] || 0) * 1000) * 7919 + Math.round((o.pos[2] || 0) * 1000));
    const trnd = mulberry32(seed);
    const windBucket = 'wind' + (seed % 4);
    const lean = typeof o.lean === 'number' ? o.lean : (trnd() - 0.5) * 0.14;
    const autumn = variant === 'ornamental' && /c992|bb78|c792|d98/i.test(String(o.color || ''));
    const grp = buildBotanicalTree({
      height,
      crown,
      variant,
      seed,
      lean,
      autumn,
      castShadow: true,
      tagBatch: windBucket,
    });
    grp.position.set(o.pos[0], o.pos[1] || 0, o.pos[2]);
    grp.rotation.y = trnd() * TAU;
    grp.userData = { sp3: o, foliageRoot: true };
    grp.traverse((child) => {
      if (child.isMesh) child.userData.sp3 = o;
    });
    return grp;
  }
  if (o.type === 'shrub') {
    // Realistic leaf-card botanical shrub cluster (auto-instanced!)
    const s = Math.max(0.50, o.scale || 0.85);
    const seed = Math.abs(Math.round((o.pos[0] || 0) * 1000) * 3571 + Math.round((o.pos[2] || 0) * 1000));
    const srnd = mulberry32(seed);
    const grp = buildBotanicalShrub({ scale: s, seed, bloomColor: o.bloom || null, tagBatch: 'static' });
    grp.position.set(o.pos[0], o.pos[1] || 0, o.pos[2]);
    grp.rotation.y = srnd() * TAU;
    grp.userData = { sp3: o, foliageRoot: true };
    grp.traverse((child) => {
      if (child.isMesh) child.userData.sp3 = o;
    });
    return grp;
  }
  if (kind === 'flowerbed') {
    const r = o.radius || 1;
    const grp = new THREE.Group();
    grp.position.set(o.pos[0], o.pos[1] || 0, o.pos[2]);
    grp.userData = { sp3: o };
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.08, 32),
      standardMaterial('#4b3621', 'wood'));
    soil.position.y = 0.04;
    soil.receiveShadow = true;
    grp.add(soil);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.92, 0.09, 8, 32),
      standardMaterial('#8a8f98', 'default'));
    ring.rotation.x = HPI;
    ring.position.y = 0.08;
    ring.castShadow = true;
    grp.add(ring);
    const flowerCols = [o.color || '#e0457b', '#ffffff', '#f2c14e'];
    const seed = Math.abs(Math.round((o.pos[0] || 0) * 1000) * 7919 + Math.round((o.pos[2] || 0) * 1000));
    const random = mulberry32(seed);
    const count = 48;
    const stemGeo = new THREE.CylinderGeometry(0.008, 0.012, 0.22, 5);
    const headGeo = new THREE.SphereGeometry(0.045, 6, 5);
    const stems = new THREE.InstancedMesh(stemGeo, standardMaterial('#398044', 'plastic'), count);
    const heads = flowerCols.map((color) => new THREE.InstancedMesh(headGeo, standardMaterial(color, 'plastic'), Math.ceil(count / 3)));
    const dummy = new THREE.Object3D();
    const headIndexes = heads.map(() => 0);
    for (let i = 0; i < count; i++) {
      const a = random() * TAU, d = Math.sqrt(random()) * r * 0.78;
      const x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.15 + random() * 0.2;
      dummy.position.set(x, h / 2 + 0.08, z); dummy.scale.set(1, h / 0.22, 1); dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);
      const headSlot = i % heads.length;
      const head = heads[headSlot];
      dummy.position.set(x, h + 0.08, z); dummy.scale.setScalar(0.7 + random() * 0.6); dummy.updateMatrix();
      head.setMatrixAt(headIndexes[headSlot]++, dummy.matrix);
    }
    heads.forEach((head, i) => { head.count = headIndexes[i]; head.position.y = 0; head.castShadow = true; grp.add(head); });
    stems.instanceMatrix.needsUpdate = true; stems.castShadow = true; grp.add(stems);
    return grp;
  }
  if (kind === 'water') {
    const geo = new THREE.CylinderGeometry(o.radius, o.radius, o.height || 0.016, 40);
    geo.translate(0, (o.height || 0.016) / 2, 0);
    const mat = new THREE.MeshStandardMaterial({ map: waterTexture(), color: '#75b9df', transparent: true, opacity: o.opacity == null ? 0.9 : o.opacity, roughness: 0.2, metalness: 0.05 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(o.pos[0], o.pos[1] || 0, o.pos[2]);
    mesh.userData = { sp3: o };
    animateMesh(mesh, { ripple: true });
    return mesh;
  }
  if (kind === 'equipment' && !o.meta.part) {
    /* solid apparatus tier: rich 3D physical model instead of monolithic grey box */
    return buildEquipmentRig3D(o);
  }
  let geo = null, mat = null;
  if (o.type === 'plane') {
    geo = new THREE.PlaneGeometry(o.size[0], o.size[1]);
    geo.rotateX(-HPI);
    const tex = o.material && o.material.kind !== 'flat' ? surfaceTexture(o.material, L, W) : null;
    /* texture already carries the surface colorway — white albedo keeps spec hues true */
    mat = standardMaterial(tex ? '#ffffff' : (kind === 'site-ground' ? '#c9c5bd' : (o.color || '#3f9c55')), 'default', { map: tex || null });
  } else if (o.type === 'box') {
    geo = new THREE.BoxGeometry(o.size[0], o.size[1], o.size[2]);
    geo.translate(0, o.size[1] / 2, 0);       // pos = centre of base
    mat = standardMaterial(o.color || '#888888', kind === 'bench' ? 'wood' : 'default');
  } else if (o.type === 'cylinder') {
    if (kind === 'flowerbed' && o.radius <= 1.05) {
      geo = new THREE.SphereGeometry(o.radius, 20, 12, 0, TAU, 0, HPI);
      geo.scale(1, 0.35, 1);
    } else if (kind === 'pole' && o.meta && o.meta.part === 'lamp') {
      geo = new THREE.SphereGeometry(0.3, 16, 10);
    } else {
      const mr = isMark ? o.radius * 1.7 : o.radius;
      geo = new THREE.CylinderGeometry(mr, mr, o.height, 20);
      if (o.dir === 'x') geo.rotateZ(HPI);
      else if (o.dir === 'z') geo.rotateX(HPI);
      else geo.translate(0, o.height / 2, 0);   // pos = base centre for dir 'y'
    }
    const postColor = kind === 'fence-post' ? '#374151' : (o.color || '#888888');
    mat = (o.meta && o.meta.mark)
      ? new THREE.MeshBasicMaterial({ color: new THREE.Color(o.color || '#ffffff') })
      : standardMaterial(postColor, kind === 'pole' || isFenceKind(kind) ? 'steel' : 'default');
  } else if (o.type === 'torus') {
    geo = new THREE.TorusGeometry(o.radius, o.tube || 0.02, 8, 24);
    if (o.flat) geo.rotateX(HPI);
    mat = standardMaterial(o.color || '#e6702c', 'plastic');
  } else if (o.type === 'line') {
    const [p0, p1] = o.points;
    const dx = p1[0] - p0[0], dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dz);
    if (!(len > 1e-6)) return null;
    const isPathLine = kind === 'path';
    const w = isPathLine ? Math.max(0.4, o.width || 1.8) : Math.max(0.24, (o.width || 0.1) * 2.2);
    geo = new THREE.BoxGeometry(len + w, 0.02, w);
    geo.translate(0, 0.01, 0);
    mat = isPathLine
      ? standardMaterial(o.color || '#ddd2ba', 'default')
      : standardMaterial('#fafafa', 'default', { emissive: new THREE.Color('#fafafa'), emissiveIntensity: 0.05 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.y = -Math.atan2(dz, dx);
    mesh.position.set((p0[0] + p1[0]) / 2, p0[1], (p0[2] + p1[2]) / 2);
    mesh.receiveShadow = isPathLine;
    mesh.userData = { sp3: o };
    return mesh;
  } else if (o.type === 'arc') {
    const aw = Math.max(0.24, (o.width || 0.1) * 2.2);
    const r0 = o.radius - aw / 2, r1 = o.radius + aw / 2;
    if (!(r1 > 0)) return null;
    /* model angle a: (x + r·cos a, z + r·sin a); after rotateX(-PI/2) a ring
       point (r·cos t, r·sin t) lands on z = −r·sin t → t = −a          */
    geo = new THREE.RingGeometry(Math.max(0.001, r0), r1, 48, 1, -o.a1, o.a1 - o.a0);
    geo.rotateX(-HPI);
    mat = standardMaterial(o.color || '#ffffff', 'default');
  } else if (o.type === 'net-panel') {
    geo = new THREE.PlaneGeometry(o.size[0], o.size[1]);
    if (o.axis === 'z') geo.rotateY(HPI);
    geo.translate(0, o.size[1] / 2, 0);       // pos = centre of base edge
    const chain = kind === 'fence';
    const diag = chain || isFenceKind(kind);
    const grid = gridTexture(diag ? 'diag' : 'ortho').clone(); // own repeat per panel
    grid.needsUpdate = true;
    mat = new THREE.MeshStandardMaterial({
      color: chain ? '#6b7280' : new THREE.Color(o.color || '#dfe6ee'),
      alphaMap: grid, alphaTest: chain ? 0.5 : 0, transparent: false, opacity: 1,
      side: THREE.DoubleSide, depthWrite: true, roughness: chain ? 0.5 : (isFenceKind(kind) ? 0.35 : 0.65),
      metalness: chain ? 0.4 : (isFenceKind(kind) ? 0.6 : 0.05),
      emissive: chain ? new THREE.Color('#475569') : undefined,
      emissiveIntensity: chain ? 0.08 : 0
    });
    const repeatUnit = chain ? 0.6 : 0.4;
    mat.alphaMap.repeat.set(o.size[0] / repeatUnit, o.size[1] / repeatUnit);
    if (chain) mat.alphaMap.anisotropy = _maxAniso;
  } else {
    return null;
  }
  if (!geo || !mat) return null;
  if (o.opacity != null && o.opacity < 1 && kind !== 'fence') { mat.transparent = true; mat.opacity = o.opacity; }
  if (kind === 'halo') { mat.transparent = true; mat.opacity = o.opacity != null ? o.opacity : 0.16; mat.depthWrite = false; }
  if (kind === 'equipment' && o.meta && o.meta.part === 'base') {
    /* base plate is an invisible hit handle for drag interaction — zero grey box rendering */
    mat.transparent = true; mat.opacity = 0; mat.depthWrite = false;
  }
  if (o.meta && o.meta.part === 'lamp') {
    /* luminaire head: barely self-lit so poles read as floodlights in daylight too */
    mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f6e7b0'),
      emissive: new THREE.Color('#ffe4a0'),
      emissiveIntensity: 0.65, roughness: 0.35
    });
  }
  if (kind === 'roof') { mat.transparent = true; mat.opacity = o.opacity != null ? o.opacity : 0.3; mat.side = THREE.DoubleSide; mat.depthWrite = false; }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData = { sp3: o };
  const fenceCaster = kind === 'fence-post' || kind === 'pole';
  mesh.castShadow = !isMark && kind !== 'dim-line' && kind !== 'halo' && kind !== 'field' && kind !== 'apron' &&
    (!isFenceKind(kind) || fenceCaster);
  mesh.receiveShadow = kind === 'site-ground' || kind === 'field' || kind === 'apron' || kind === 'path' ||
    kind === 'plaza' || kind === 'pad' || kind === 'water' || kind === 'site-ground';
  if (o.meta && o.meta.part === 'lamp') {
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 10),
      new THREE.MeshStandardMaterial({
        color: '#f6e7b0', emissive: '#fff1c2', emissiveIntensity: 0.8,
        roughness: 0.3, metalness: 0.05
      }));
    head.position.y = 0.04;
    head.castShadow = false;
    head.userData = { sp3: o, lampHead: true };
    mesh.add(head);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: '#fff1c2', transparent: true, opacity: 0.72,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    glow.scale.set(0.9, 0.9, 1);
    glow.position.y = 0.06;
    glow.userData = { sp3: o, lampGlow: true };
    mesh.add(glow);
  }
  if (isFenceKind(kind) && o.type === 'net-panel') {
    const panelMat = new THREE.MeshStandardMaterial({
      color: '#8e99a6', transparent: true, opacity: 0.22,
      depthWrite: false, side: THREE.DoubleSide, roughness: 0.82, metalness: 0.04
    });
    const panelGeo = new THREE.PlaneGeometry(o.size[0], o.size[1]);
    panelGeo.translate(0, o.size[1] / 2, 0);
    const panel = new THREE.Mesh(panelGeo, panelMat);
    if (o.axis === 'z') panel.rotation.y = HPI;
    panel.position.set(o.axis === 'z' ? 0.005 : 0, 0, o.axis === 'x' ? 0.005 : 0);
    panel.userData = { sp3: o, fenceFill: true };
    panel.castShadow = false;
    panel.receiveShadow = false;
    mesh.add(panel);
    const railW = Math.max(0.2, o.size[0] || 1);
    const railH = Math.max(0.4, o.size[1] || 1);
    const railMat = new THREE.MeshStandardMaterial({
      color: '#374151', emissive: '#64748b', emissiveIntensity: 0.08, roughness: 0.35, metalness: 0.6
    });
    for (const y of [railH * 0.5, railH * 0.98]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, railW, 10), railMat);
      if (o.axis === 'z') rail.rotation.x = HPI;
      else rail.rotation.z = HPI;
      rail.position.y = y;
      rail.castShadow = false;
      rail.userData = { sp3: o, fenceRail: true };
      mesh.add(rail);
    }
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(railW, 0.35), new THREE.MeshBasicMaterial({
      map: surroundContactTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide
    }));
    contact.rotation.x = -HPI;
    contact.position.y = 0.006;
    contact.userData = { sp3: o, contactStrip: true };
    mesh.add(contact);
  }
  if (isFenceKind(kind) && o.type === 'cylinder' && (o.radius || 0) <= 0.1) {
    const postH = Math.max(0.1, o.height || 1);
    const capR = Math.max(0.025, (o.radius || 0.04) * 0.9);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(capR, capR, 0.035, 12),
      standardMaterial('#374151', 'steel'));
    cap.position.y = postH + 0.018;
    cap.castShadow = false;
    cap.userData = { sp3: o, fenceCap: true };
    mesh.add(cap);
    const footing = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.15, 0.25), standardMaterial('#b8b4aa', 'default'));
    footing.position.y = 0.075;
    footing.castShadow = true; footing.receiveShadow = true;
    footing.userData = { sp3: o, fenceFooting: true };
    mesh.add(footing);
  }
  if (kind === 'pad' && o.type === 'box') {
    const curbMat = standardMaterial('#6f7780', 'steel');
    const curbH = 0.15;
    const curbT = 0.06;
    const [cw, , cd] = o.size;
    for (const [x, z, w, d] of [[0, -cd / 2, cw, curbT], [0, cd / 2, cw, curbT],
    [-cw / 2, 0, curbT, cd], [cw / 2, 0, curbT, cd]]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(w, curbH, d), curbMat);
      curb.position.set(x, curbH / 2, z);
      curb.castShadow = true; curb.receiveShadow = true; curb.userData = { sp3: o };
      mesh.add(curb);
    }
  }
  if (kind === 'water' && o.type === 'cylinder' && o.radius) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(o.radius * 0.96, 0.12, 8, 32),
      standardMaterial('#8a8f98', 'default'));
    rim.rotation.x = HPI;
    rim.position.y = 0.025;
    rim.castShadow = true; rim.receiveShadow = true; rim.userData = { sp3: o };
    mesh.add(rim);
  }
  if (kind === 'equipment') {
    const grp = new THREE.Group();
    grp.userData = { unitGroup: true, sp3: o };
    grp.rotation.order = 'YXZ';
    mesh.position.set(0, 0, 0);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(0, 0, 0);
    grp.add(mesh);
    const fp = (o.meta && o.meta.fp) || { w: o.size[0], d: o.size[2] };
    const sh = contactShadow(fp.w || o.size[0], fp.d || o.size[2]);
    sh.position.set(0, -(o.pos[1] || 0) + 0.008, 0);
    sh.rotation.order = 'YXZ';
    sh.rotation.set(-(o.tiltX || 0), 0, -(o.tiltZ || 0));
    grp.add(sh);
    grp.position.set(o.pos[0], o.pos[1] || 0, o.pos[2]);
    grp.rotation.set(typeof o.tiltX === 'number' ? o.tiltX : 0, typeof o.rotY === 'number' ? o.rotY : 0, typeof o.tiltZ === 'number' ? o.tiltZ : 0);
    return grp;
  }
  mesh.position.set(o.pos[0], o.pos[1] || 0, o.pos[2]);
  mesh.rotation.order = 'YXZ';
  mesh.rotation.set(typeof o.tiltX === 'number' ? o.tiltX : 0, typeof o.rotY === 'number' ? o.rotY : 0, typeof o.tiltZ === 'number' ? o.tiltZ : 0);
  if (kind === 'field' && o.type === 'plane' && o.size) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(o.size[0], 0.14, o.size[1]), standardMaterial('#b8b4aa', 'default'));
    slab.position.y = -0.09;
    slab.castShadow = false; slab.receiveShadow = false; slab.userData = { sp3: o, slab: true };
    mesh.add(slab);
    const kerbMat = standardMaterial('#b8b4aa', 'default');
    const kerb = 0.055;
    const edge = 0.05;
    for (const [x, z, w, d] of [[0, -o.size[1] / 2, o.size[0], kerb], [0, o.size[1] / 2, o.size[0], kerb],
    [-o.size[0] / 2, 0, kerb, o.size[1]], [o.size[0] / 2, 0, kerb, o.size[1]]]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(w, edge, d), kerbMat);
      line.position.set(x, edge / 2, z);
      line.castShadow = true; line.receiveShadow = true; line.userData = { sp3: o, kerb: true };
      mesh.add(line);
    }
  }
  return mesh;
}

/* ═══════════════════════════════════════════════════════════════════ */

function mount(el, config, opts) {
  if (!el) return null;
  if (el.__sp3d && el.__sp3d.destroy) el.__sp3d.destroy();
  const onPinDrop = opts && typeof opts.onPinDrop === 'function' ? opts.onPinDrop : null;
  const onUnpin = opts && typeof opts.onUnpin === 'function' ? opts.onUnpin : null;
  const onRemove = opts && typeof opts.onRemove === 'function' ? opts.onRemove : null;
  const onShuffle = opts && typeof opts.onShuffle === 'function' ? opts.onShuffle : null;
  const onContextLostCallback = opts && typeof opts.onContextLost === 'function' ? opts.onContextLost : null;

  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  } catch (_) { return null; }
  if (!renderer) return null;
  /* software rasterizer (SwiftShader/llvmpipe/basic render) -> force the
     cheapest pipeline; a CPU-drawn scene would slide-show on any machine */
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rname = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    if (/swiftshader|llvmpipe|software|basic render/i.test(rname)) window.__sp3dSoftwareRenderer = rname;
  } catch (_) { }

  renderer.shadowMap.enabled = !window.__sp3dSoftwareRenderer;
  if (window.__sp3dSoftwareRenderer) renderer.setPixelRatio(1);
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = STYLE_DAY.exposure;
  const invalidateShadows = () => {
    if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
  };
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);                 // transparent: app theme shows through
  _maxAniso = renderer.capabilities.getMaxAnisotropy();
  if (!window.__sp3dSoftwareRenderer && typeof window !== 'undefined' && window.devicePixelRatio) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  }
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;';

  const scene = new THREE.Scene();
  /* No fog: the site is a bounded island — the void beyond the slab edge is
     just the background colour, and at large site sizes a fixed fog band
     (120–420 m) ends up veiling the facility itself. */
  scene.fog = null;
  scene.background = new THREE.Color('#c8d7d6');
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(
    new THREE.SphereGeometry(80, 24, 12),
    new THREE.MeshBasicMaterial({ color: '#7fa6cf', side: THREE.BackSide })
  );
  envScene.add(envSky);
  const envGround = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 120),
    new THREE.MeshBasicMaterial({ color: '#4b5546' })
  );
  envGround.rotation.x = -HPI;
  envScene.add(envGround);
  const envSun = new THREE.Mesh(
    new THREE.SphereGeometry(8, 12, 8),
    new THREE.MeshStandardMaterial({ color: '#fff8df', emissive: '#fff4cc', emissiveIntensity: 1.2, roughness: 0.25 })
  );
  envSun.position.set(-25, 35, 18);
  envScene.add(envSun);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromScene(envScene);
  scene.environment = envTarget.texture;
  pmrem.dispose();
  const skyGeo = new THREE.SphereGeometry(620, 32, 16);
  const skyColors = [], skyDay = [], skyNight = [];
  const skyPos = skyGeo.attributes.position;
  for (let i = 0; i < skyPos.count; i++) {
    const y = THREE.MathUtils.clamp(skyPos.getY(i) / 620, -1, 1);
    const t = THREE.MathUtils.clamp((y + 0.04) / 1.04, 0, 1);
    const horizon = new THREE.Color('#e5ecea');
    const midSky = new THREE.Color('#b9d6e9');
    const zenith = new THREE.Color('#6ea4cf');
    const day = t < 0.24
      ? horizon.clone().lerp(midSky, t / 0.24)
      : midSky.clone().lerp(zenith, Math.pow((t - 0.24) / 0.76, 0.72));
    const night = new THREE.Color('#132238').lerp(new THREE.Color('#040914'), Math.pow(t, 0.7));
    skyColors.push(day.r, day.g, day.b);
    skyDay.push(day.r, day.g, day.b);
    skyNight.push(night.r, night.g, night.b);
  }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyColors, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
  sky.visible = true; // Graded sunlit daylight/dusk sky dome with atmospheric depth
  scene.add(sky);
  const hemi = new THREE.HemisphereLight(STYLE_DAY.hemiSky, STYLE_DAY.hemiGround, STYLE_DAY.hemiIntensity);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(STYLE_DAY.sunColor, STYLE_DAY.sunIntensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 0.1;
  sun.shadow.camera.far = 300;
  sun.shadow.bias = STYLE_DAY.sunShadowBias;
  sun.shadow.normalBias = STYLE_DAY.sunShadowNormalBias;
  sun.shadow.radius = STYLE_DAY.sunShadowRadius;
  sun.position.set(...STYLE_DAY.sunPos);
  scene.add(sun);
  scene.add(sun.target);
  const fillLight = new THREE.DirectionalLight(STYLE_DAY.fillColor, STYLE_DAY.fillIntensity);
  fillLight.position.set(-25, 30, -20);
  scene.add(fillLight);
  scene.add(fillLight.target);
  const rimLight = new THREE.DirectionalLight(STYLE_DAY.rimColor, STYLE_DAY.rimIntensity);
  rimLight.position.set(-22, 22, -28);
  rimLight.castShadow = false;
  scene.add(rimLight);

  const environment = new THREE.Group();
  environment.name = 'sports-environment';
  scene.add(environment);
  const terrainField = createTerrainField();
  const equipPhysics = createEquipmentPhysics();
  const innerWindHolders = [];
  let activePondWater = null;
  let activePondLilies = null;
  let activeGrassField = null;
  let activeWindFx = null;
  function spawnWaterRipple(wx, wz, strength = 1.0) {
    if (activePondWater) activePondWater.spawnRipple(wx, wz, strength);
    const outerWaters = surroundGroup?.userData?.pondWaters;
    if (Array.isArray(outerWaters)) {
      for (let i = 0; i < outerWaters.length; i++) {
        outerWaters[i].spawnRipple(wx, wz, strength);
      }
    }
  }
  const _waterEnvSunDir = new THREE.Vector3();
  function registerRigPhysics(root, o) {
    if (!root || !root.userData) return;
    const wx = (o && o.pos && o.pos[0]) || 0;
    const wz = (o && o.pos && o.pos[2]) || 0;
    if (Array.isArray(root.userData.swingPivots)) {
      root.userData.swingPivots.forEach((pv, i) => {
        equipPhysics.registerSwing(pv, { armL: pv.userData?.armL || 1.5, phase: pv.userData?.phase ?? i * 0.9, worldX: wx, worldZ: wz });
      });
    }
    if (root.userData.carouselDisc) {
      equipPhysics.registerCarousel(root.userData.carouselDisc, { worldX: wx, worldZ: wz, initialOmega: 0.22 });
    }
    if (root.userData.springBody) {
      equipPhysics.registerSpring(root.userData.springBody, { phase: root.userData.springBody.userData?.springPhase || 0, worldX: wx, worldZ: wz });
    }
    if (root.userData.trampMat) {
      equipPhysics.registerTrampoline(root.userData.trampMat, { baseY: root.userData.trampMat.position.y, worldX: wx, worldZ: wz });
    }
    if (root.userData.seesawPlank) {
      equipPhysics.registerSeesaw(root.userData.seesawPlank, { phase: ((wx + wz) * 0.37), worldX: wx, worldZ: wz });
    }
  }
  // Subtle slow-drifting cloud shadows across the park (1 draw call, off at night/top view)
  const cloudTex = cloudShadowTexture();
  const cloudMat = new THREE.MeshBasicMaterial({
    color: '#1b2c3a', alphaMap: cloudTex, transparent: true, opacity: 0.075, depthWrite: false
  });
  const cloudPlane = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), cloudMat);
  cloudPlane.rotation.x = -HPI;
  cloudPlane.position.y = 0.011;
  cloudPlane.renderOrder = 2;
  environment.add(cloudPlane);
  const groundMat = new THREE.MeshStandardMaterial({
    color: '#ffffff', map: siteGroundTexture(), roughness: 0.95, metalness: 0
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), groundMat);
  ground.rotation.x = -HPI; ground.position.y = -0.12;
  ground.receiveShadow = true; environment.add(ground);
  const apronMat = new THREE.MeshStandardMaterial({
    color: '#ffffff', map: apronTexture(), roughness: 0.9, metalness: 0
  });
  const apronParts = [];
  const apronGroup = new THREE.Group();
  apronGroup.name = 'sports-apron';
  environment.add(apronGroup);
  let surroundGroup = null;
  const surroundNight = [];
  let surroundGroundTint = new THREE.Color('#ffffff');
  const surroundKinds = new Set(['field', 'village', 'suburb', 'city']);
  function surroundSeed(kind, L, W) {
    const text = kind + Math.round(L * 10) + Math.round(W * 10);
    let seed = 2166136261;
    for (let i = 0; i < text.length; i++) seed = Math.imul(seed ^ text.charCodeAt(i), 16777619);
    return seed >>> 0;
  }
  function surroundMesh(root, geo, mat, x, y, z, cast = true) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    const d = Math.hypot(x, z);
    mesh.castShadow = cast && d < 35;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }
  function surroundMat(color, options = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.02, ...options });
  }
  function surroundContact(root, w, x, z, ry = 0) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.35), new THREE.MeshBasicMaterial({
      map: surroundContactTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide
    }));
    mesh.rotation.set(-HPI, ry, 0); mesh.position.set(x, 0.006, z); root.add(mesh);
  }
  function isInsideCourt(x, z, L, W, margin = 3) {
    return Math.abs(x) < L / 2 + 4 + margin && Math.abs(z) < W / 2 + 4 + margin;
  }
  function keepOut(x, z, L, W, margin = 3) {
    if (!isInsideCourt(x, z, L, W, margin)) return [x, z];
    const edgeX = L / 2 + 4 + margin;
    const edgeZ = W / 2 + 4 + margin;
    const remainingX = edgeX - Math.abs(x);
    const remainingZ = edgeZ - Math.abs(z);
    if (remainingX < remainingZ && x !== 0) return [x < 0 ? -edgeX : edgeX, z];
    return [x, z < 0 ? -edgeZ : edgeZ];
  }
  function addSurroundBuilding(root, x, z, w, d, h, bodyColor, roofColor, windows = true) {
    const wallMat = surroundMat(bodyColor);
    const body = surroundMesh(root, new THREE.BoxGeometry(w, h, d), wallMat, x, h / 2, z);
    body.userData.surroundBuilding = true;
    const pitch = h > 7 ? 0 : (h < 3.5 ? 35 : 30);
    if (pitch) {
      const roofW = w + 0.5;
      const roofH = (roofW / 2) * Math.tan(pitch * Math.PI / 180);
      const shape = new THREE.Shape();
      shape.moveTo(-roofW / 2, 0);
      shape.lineTo(0, roofH);
      shape.lineTo(roofW / 2, 0);
      shape.closePath();
      const roofDepth = d + 0.45;
      const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: roofDepth, bevelEnabled: false });
      roofGeo.translate(0, 0, -roofDepth / 2);
      const roof = surroundMesh(root, roofGeo, surroundMat(roofColor, { roughness: 0.7 }), x, h, z, true);
      roof.userData.surroundRoof = true;
      for (const side of [-1, 1]) {
        const gable = new THREE.Mesh(new THREE.ShapeGeometry(shape), wallMat);
        gable.position.set(x, h, z + side * (d / 2 + 0.012));
        gable.scale.z = side;
        gable.castShadow = true;
        gable.receiveShadow = true;
        root.add(gable);
      }
      surroundMesh(root, new THREE.BoxGeometry(0.16, 0.65, 0.16), surroundMat('#6b4b3b'), x + w * 0.25, h + 0.3, z, true);
    } else {
      const parapet = surroundMesh(root, new THREE.BoxGeometry(w + 0.18, 0.28, d + 0.18), surroundMat(roofColor, { roughness: 0.7 }), x, h + 0.14, z, true);
      parapet.userData.surroundParapet = true;
      surroundMesh(root, new THREE.BoxGeometry(w * 0.22, 0.34, d * 0.22), surroundMat('#59616a'), x - w * 0.25, h + 0.45, z, true);
      surroundMesh(root, new THREE.BoxGeometry(w * 0.18, 0.3, d * 0.18), surroundMat('#59616a'), x + w * 0.22, h + 0.43, z, true);
      surroundMesh(root, new THREE.BoxGeometry(w + 0.12, 0.22, d + 0.12), surroundMat('#77716a'), x, 0.11, z, true);
    }
    if (windows) {
      const facade = surroundWindowTexture(h > 7 ? 'city' : 'suburb');
      const wallPanels = [
        [w, 0.035, x, h * 0.54, z - d / 2 - 0.021, 0],
        [w, 0.035, x, h * 0.54, z + d / 2 + 0.021, 0],
        [d, 0.035, x - w / 2 - 0.021, h * 0.54, z, HPI],
        [d, 0.035, x + w / 2 + 0.021, h * 0.54, z, HPI]
      ];
      wallPanels.forEach(([pw, pd, px, py, pz, ry]) => {
        const winMat = new THREE.MeshStandardMaterial({
          map: facade, emissiveMap: facade, emissive: new THREE.Color('#ffd9a0'),
          emissiveIntensity: 0, roughness: 0.48, metalness: 0.05
        });
        surroundNight.push({ material: winMat, type: 'window' });
        const win = surroundMesh(root, new THREE.BoxGeometry(pw * 0.86, h * 0.72, pd), winMat, px, py, pz, false);
        win.rotation.y = ry;
        win.material.map.repeat.set(Math.max(1, pw / 4), Math.max(1, h / 3));
        win.material.emissiveMap.repeat.copy(win.material.map.repeat);
        win.userData.surroundWindow = true;
      });
    }
    surroundContact(root, w, x, z - d / 2);
    return body;
  }
  /* modern residential block — glass-balcony facade, pilotis ground floor,
     flat roof with solar panels (developer-render look, not panel) */
  function addResBlock(root, x, z, len, dep, floors, ry, variant = 'a') {
    const h = floors * 2.9;
    const grp = new THREE.Group();
    grp.position.set(x, 0, z); grp.rotation.y = ry; root.add(grp);
    const wall = { a: '#e8e2d7', b: '#ddd5c8', c: '#cfd5d3' }[variant];
    // pilotis: recessed dark ground floor + column row on the courtyard side
    surroundMesh(grp, new THREE.BoxGeometry(len * 0.97, 2.7, dep * 0.94), surroundMat('#3a3f45', { roughness: 0.6 }), 0, 1.35, 0, true);
    const colMat = surroundMat('#5a5148', { roughness: 0.6 });
    const nCol = Math.max(3, Math.round(len / 6));
    for (let i = 0; i < nCol; i++) {
      surroundMesh(grp, new THREE.BoxGeometry(0.28, 2.7, 0.28), colMat, -len / 2 + 1.2 + i * ((len - 2.4) / (nCol - 1)), 1.35, -dep / 2 + 0.2, true);
    }
    // main body above pilotis
    const body = surroundMesh(grp, new THREE.BoxGeometry(len, h, dep), surroundMat(wall), 0, 2.7 + h / 2, 0, true);
    body.userData.surroundBuilding = true;
    // flat roof: dark parapet + solar panel rows
    surroundMesh(grp, new THREE.BoxGeometry(len + 0.2, 0.3, dep + 0.2), surroundMat('#3d4147'), 0, 2.7 + h + 0.15, 0, true);
    const solMat = surroundMat('#1c2733', { roughness: 0.35, metalness: 0.5 });
    for (let i = 0; i < Math.floor(len / 5); i++) {
      const p = surroundMesh(grp, new THREE.BoxGeometry(3.4, 0.08, 2.1), solMat, -len / 2 + 3 + i * 5, 2.7 + h + 0.35, 0, false);
      p.rotation.x = -0.24;
    }
    // textured facades on both long faces
    const facade = residentialTexture(variant);
    for (const side of [-1, 1]) {
      const t = facade.clone(); t.needsUpdate = true;
      t.repeat.set(Math.max(1, Math.round(len / 16)), Math.max(1, Math.round(floors / 3)));
      const mat = new THREE.MeshStandardMaterial({
        map: t, emissiveMap: t, emissive: new THREE.Color('#ffd9a0'),
        emissiveIntensity: 0, roughness: 0.5, metalness: 0.05
      });
      surroundNight.push({ material: mat, type: 'window' });
      const p = surroundMesh(grp, new THREE.BoxGeometry(len * 0.995, h * 0.94, 0.04), mat, 0, 2.7 + h * 0.5, side * (dep / 2 + 0.022), false);
      p.userData.surroundWindow = true;
    }
    // entrance on the courtyard face: glass door + canopy
    surroundMesh(grp, new THREE.BoxGeometry(2.0, 2.5, 0.4), surroundMat('#22292f'), -len * 0.2, 1.25, -dep / 2 - 0.05, true);
    surroundMesh(grp, new THREE.BoxGeometry(2.6, 0.1, 1.2), surroundMat('#4a5258'), -len * 0.2, 2.62, -dep / 2 - 0.5, true);
    surroundContact(grp, len, 0, -dep / 2);
    return grp;
  }
  /* clipped shrub ball / shrub belt blob */
  function addShrub(root, x, z, r, col = '#3d6b35', rnd = Math.random) {
    const g = treeBlob(r * 1.25, Math.floor(rnd() * 1e6), 0.82);
    const m = surroundMesh(root, g, surroundMat(col, { roughness: 0.95 }), x, r * 0.72, z, true);
    m.scale.y = 0.85;
    return m;
  }
  /* narrow cypress accent — thin dark teardrop */
  function addCypress(root, x, z, h, rnd = Math.random) {
    const grp = new THREE.Group(); grp.position.set(x, 0, z); root.add(grp);
    surroundMesh(grp, new THREE.CylinderGeometry(0.06, 0.09, h * 0.2, 6), surroundMat('#5a4a38'), 0, h * 0.1, 0, true);
    const g = treeBlob(h * 0.5, Math.floor(rnd() * 1e6), 0.12);
    const crown = surroundMesh(grp, g, surroundMat('#2f4a2e', { roughness: 0.95 }), 0, h * 0.62, 0, true);
    crown.scale.set(0.42, 1.9, 0.42);
    return grp;
  }
  /* merge colored primitive parts into one geometry (vertex colors) —
     lets a whole tree be a single instanced draw */
  function mergeColoredGeo(parts) {
    const geos = parts.map((p) => {
      const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
      g.applyMatrix4(p.m);
      const n = g.attributes.position.count;
      const c = new THREE.Color(p.color);
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    });
    const total = geos.reduce((s, g) => s + g.attributes.position.count, 0);
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
    let o = 0;
    for (const g of geos) {
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      col.set(g.attributes.color.array, o * 3);
      o += g.attributes.position.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return out;
  }
  /* one whole tree baked into a single vertex-colored geometry */
  function forestTreeGeo(kind, seed) {
    const rnd = mulberry32(seed);
    const parts = [];
    const trunkH = kind === 'conifer' ? 2.2 : 2.8;
    parts.push({
      geo: new THREE.CylinderGeometry(0.14, 0.24, trunkH, 6),
      color: '#6b4f37', m: new THREE.Matrix4().makeTranslation(0, trunkH / 2, 0)
    });
    const base = new THREE.Color(kind === 'conifer' ? '#2f4d33' : '#4f8a45');
    const lobes = kind === 'conifer' ? 4 : 5;
    for (let l = 0; l < lobes; l++) {
      const c = base.clone().offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.1);
      let m;
      if (kind === 'conifer') {
        const s = 1 - l * 0.18;
        m = new THREE.Matrix4().makeTranslation((rnd() - 0.5) * 0.35, trunkH + l * 1.05, (rnd() - 0.5) * 0.35)
          .multiply(new THREE.Matrix4().makeScale(2.1 * s, 0.8, 2.1 * s));
      } else {
        const a = l * 2.4, rr = l ? 1.2 : 0;
        m = new THREE.Matrix4().makeTranslation(Math.cos(a) * rr, trunkH + 1.3 + (l % 3) * 0.85, Math.sin(a) * rr)
          .multiply(new THREE.Matrix4().makeScale(1.6, 1.2, 1.6));
      }
      parts.push({ geo: treeBlob(1, seed + l * 11, 0.2), color: '#' + c.getHexString(), m });
    }
    if (kind === 'conifer') {
      parts.push({
        geo: treeBlob(1, seed + 99, 0.14), color: '#3d6440',
        m: new THREE.Matrix4().makeTranslation(0, trunkH + lobes * 1.05, 0).multiply(new THREE.Matrix4().makeScale(0.55, 1.5, 0.55))
      });
    }
    return mergeColoredGeo(parts);
  }
  /* forest belt — instanced trees in clumps filling the outer void.
     Excludes road strips and the courtyard/building zone. */
  function addForest(root, rnd, L, W, extraOk) {
    const clearX = L / 2 + 4, clearZ = W / 2 + 4;
    const roadZ = clearZ + 5;
    const ok = (x, z) => {
      if (Math.abs(Math.abs(z) - roadZ) < 5.5) return false;                    // road corridors
      if (Math.abs(x) < clearX + 4 && Math.abs(z) < clearZ + 4) return false;   // park
      if (Math.abs(x) < L / 2 + 14 && Math.abs(z) < clearZ + 14) return false;  // near sidewalk zone
      return extraOk ? extraOk(x, z) : true;
    };
    const spots = { round: [], conifer: [] };
    const tryAdd = (x, z, kind) => { if (ok(x, z)) spots[kind].push([x, z]); };
    // clumped groves — forests grow in patches, not grids
    for (let c = 0; c < 14; c++) {
      const ang = rnd() * TAU, d = 62 + rnd() * 55;
      const cx = Math.cos(ang) * d, cz = Math.sin(ang) * d * 0.9;
      const kind = rnd() < 0.25 ? 'conifer' : 'round';
      const n = 4 + Math.floor(rnd() * 5);
      for (let i = 0; i < n; i++) tryAdd(cx + (rnd() - 0.5) * 14, cz + (rnd() - 0.5) * 12, kind);
    }
    // denser band along the far horizon
    for (let i = 0; i < 26; i++) {
      const x = -150 + i * 12 + rnd() * 6, z = 105 + rnd() * 35;
      tryAdd(x, z, rnd() < 0.3 ? 'conifer' : 'round');
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02 });
    for (const kind of ['round', 'conifer']) {
      if (!spots[kind].length) continue;
      const geo = forestTreeGeo(kind, kind === 'conifer' ? 733 : 412);
      const inst = new THREE.InstancedMesh(geo, mat, spots[kind].length);
      const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();
      spots[kind].forEach(([x, z], i) => {
        const s = 0.85 + rnd() * 0.9;
        E.set(0, rnd() * TAU, 0); Q.setFromEuler(E); V.set(x, 0, z); S.set(s, s * (0.9 + rnd() * 0.35), s);
        M.compose(V, Q, S); inst.setMatrixAt(i, M);
      });
      inst.castShadow = false; inst.receiveShadow = false;   // far field — skip shadow cost
      inst.name = 'forest-' + kind;
      root.add(inst);
    }
  }
  /* allée — straight path flanked by a paired row of trees */
  function addAlley(root, x, z, len, ry, rnd, treeCol = '#5d9450') {
    const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = ry; root.add(grp);
    const pathMat = surroundMat('#cfc9bd');
    surroundMesh(grp, new THREE.BoxGeometry(1.8, 0.05, len), pathMat, 0, -0.005, 0, false);
    const n = Math.floor(len / 4.6);
    for (let i = 0; i <= n; i++) {
      for (const side of [-1, 1]) {
        const col = rnd() < 0.85 ? treeCol : '#b85c38';
        const tree = makeTree(3.4 + rnd() * 0.9, 0.85 + rnd() * 0.25, 'round', col);
        tree.position.set(side * (2.1 + rnd() * 0.3), 0, -len / 2 + i * 4.6 + rnd() * 0.8);
        grp.add(tree);
      }
    }
    return grp;
  }
  /* distant district — fog-faded skyline blocks at the far road end */
  function addDistantDistrict(root, rnd) {
    const cols = ['#97a3ae', '#a8b0b4', '#8d99a5', '#a89f95'];
    for (let i = 0; i < 9; i++) {
      const x = -120 + i * 30 + rnd() * 12, z = 150 + rnd() * 40;
      const h = 13 + rnd() * 12;
      const b = surroundMesh(root, new THREE.BoxGeometry(16 + rnd() * 14, h, 10), surroundMat(cols[i % 4], { roughness: 0.9 }), x, h / 2, z, false);
      b.castShadow = false; b.receiveShadow = false;
    }
    // a low ridge line closing the horizon
    for (let i = 0; i < 3; i++) {
      const hill = surroundMesh(root, new THREE.SphereGeometry(60 + rnd() * 30, 14, 8), surroundMat('#8fa884', { roughness: 1 }), -100 + i * 110, -50, 195 + rnd() * 30, false);
      hill.scale.y = 0.16; hill.castShadow = false; hill.receiveShadow = false;
    }
  }
  /* big flat mottled discs breaking the flat green field */
  function addFieldPatches(root, rnd, L, W) {
    const cols = ['#6a9450', '#5d8748', '#78a35c', '#547c42'];
    for (let i = 0; i < 14; i++) {
      const a = rnd() * TAU, d = 55 + rnd() * 90;
      const x = Math.cos(a) * d, z = Math.sin(a) * d * 0.85;
      if (Math.abs(x) < L / 2 + 14 && Math.abs(z) < W / 2 + 14) continue;
      const p = surroundMesh(root, new THREE.CylinderGeometry(9 + rnd() * 22, 9 + rnd() * 22, 0.015, 14), surroundMat(cols[i % 4], { roughness: 1 }), x, -0.015, z, false);
      p.receiveShadow = true; p.castShadow = false;
    }
  }
  /* rolling lawn mound — flattened dome rising ~0.38r above grade; returns
     the dome top so trees/shrubs can be planted on the slope */
  function addMound(root, x, z, r, col = '#79a35b') {
    const m = surroundMesh(root, new THREE.SphereGeometry(r, 14, 8), surroundMat(col, { roughness: 0.95 }), x, -r * 0.12, z, false);
    m.scale.y = 0.5;
    return { mesh: m, top: r * 0.38 };
  }
  function addLamp(root, x, z) {
    const poleMat = surroundMat('#374151', { metalness: 0.65, roughness: 0.4 });
    surroundMesh(root, new THREE.CylinderGeometry(0.035, 0.05, 3.4, 8), poleMat, x, 1.7, z, true);
    const headMat = new THREE.MeshStandardMaterial({
      color: '#f6e7b0', emissive: new THREE.Color('#ffe9b8'), emissiveIntensity: 0, roughness: 0.3
    });
    surroundNight.push({ material: headMat, type: 'lamp' });
    surroundMesh(root, new THREE.SphereGeometry(0.14, 10, 8), headMat, x, 3.42, z, true);
  }
  /* Small, mundane street cues do more for a sense of place than another
     distant building.  They also give the visitor a believable scale cue
     when looking from an oblique, pedestrian-height camera. */
  function addNeighbourhoodStreet(root, L, W, clearX, clearZ, kind) {
    const curbMat = surroundMat('#a9aba8', { roughness: 0.88 });
    const paintMat = surroundMat('#ece8de', { roughness: 0.72 });
    const ironMat = surroundMat('#485057', { metalness: 0.45, roughness: 0.48 });
    const roadZ = clearZ + 5;
    const span = Math.max(72, L + clearX * 2 + 4);
    // raised kerbs give the pavement/road boundary a physical edge
    for (const z of [roadZ - 3.08, roadZ + 3.08, -roadZ - 3.08, -roadZ + 3.08]) {
      surroundMesh(root, new THREE.BoxGeometry(span, 0.16, 0.16), curbMat, 0, 0.015, z, false);
    }
    // a restrained zebra at the park entrance, instead of a featureless road
    for (const z of [roadZ, -roadZ]) {
      for (let i = -3; i <= 3; i++) {
        surroundMesh(root, new THREE.BoxGeometry(0.52, 0.018, 4.3), paintMat, i * 0.78, -0.034, z, false);
      }
      // two storm drains beside the crossing: a tiny but powerful reality cue
      for (const x of [-5.1, 5.1]) {
        const drain = surroundMesh(root, new THREE.BoxGeometry(0.42, 0.025, 0.65), ironMat, x, -0.02, z + (z > 0 ? 2.74 : -2.74), false);
        drain.rotation.y = HPI;
      }
    }
    // short anti-parking bollards and a bin, only where people would use them
    for (const x of [-10, -7.5, 7.5, 10]) {
      for (const z of [clearZ + 1.75, -clearZ - 1.75]) {
        surroundMesh(root, new THREE.CylinderGeometry(0.09, 0.11, 0.72, 8), ironMat, x, 0.36, z, true);
      }
    }
    const bin = surroundMesh(root, new THREE.BoxGeometry(0.42, 0.75, 0.38), ironMat, -clearX - 0.9, 0.375, clearZ + 1.25, true);
    bin.userData.streetFurniture = true;
    if (kind === 'suburb') {
      // modest noticeboard / bus stop: an ordinary suburb has a reason to be walked through
      surroundMesh(root, new THREE.BoxGeometry(1.7, 0.08, 0.72), surroundMat('#6e7d75', { metalness: 0.25 }), -clearX - 5.8, 1.65, clearZ + 4.1, true);
      surroundMesh(root, new THREE.CylinderGeometry(0.07, 0.08, 2.6, 8), ironMat, -clearX - 6.45, 1.3, clearZ + 4.1, true);
      surroundMesh(root, new THREE.CylinderGeometry(0.07, 0.08, 2.6, 8), ironMat, -clearX - 5.15, 1.3, clearZ + 4.1, true);
    }
  }
  /* ── Requirement B: Real Street Life vehicles (sedan, van, bus) with spinning wheels & brake lights ── */
  const ACTIVE_CROSSERS = [];
  const STREET_VEHICLES = [];
  const STREET_CARE = [];

  function addVehicle(root, type = 'sedan', rnd = Math.random) {
    const grp = new THREE.Group();
    grp.name = 'street-' + type;
    grp.userData.surroundCar = true;
    grp.userData.vehicleType = type;
    const wheels = [];
    const wheelMat = surroundMat('#1b1e22', { roughness: 0.92 });
    const hubMat = surroundMat('#9ea6ae', { roughness: 0.45, metalness: 0.45 });
    const glassMat = surroundMat('#1f2d38', { roughness: 0.16, metalness: 0.55 });
    const trimDark = surroundMat('#282d33', { roughness: 0.72 });
    const headMat = new THREE.MeshStandardMaterial({
      color: '#fff6d5', emissive: new THREE.Color('#fff1c2'), emissiveIntensity: 0.1, roughness: 0.3, metalness: 0.05
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: '#881826', emissive: new THREE.Color('#ff2f2f'), emissiveIntensity: 0.15, roughness: 0.34, metalness: 0.02
    });
    surroundNight.push({ material: headMat, type: 'lamp' }, { material: tailMat, type: 'lamp' });

    const addWheelPair = (wx, wz, r = 0.34, w = 0.24) => {
      for (const s of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(wx, r, s * wz);
        const tire = surroundMesh(pivot, new THREE.CylinderGeometry(r, r, w, 12), wheelMat, 0, 0, 0, false);
        tire.rotation.x = HPI;
        const hub = surroundMesh(pivot, new THREE.CylinderGeometry(r * 0.54, r * 0.54, w + 0.02, 10), hubMat, 0, 0, 0, false);
        hub.rotation.x = HPI;
        grp.add(pivot);
        wheels.push({ pivot, r });
      }
    };

    let len = 4.3, wid = 1.82;
    if (type === 'bus') {
      // Sculpted modern European low-floor city bus (8.4 m) with curved nose, panoramic glass & dual AC pods
      len = 8.4; wid = 2.34;
      const liveries = [['#e2ad3f', '#243c4d'], ['#2f76a3', '#eef2f5'], ['#447e5c', '#ece8dc']];
      const [colA, colB] = liveries[Math.floor(rnd() * liveries.length)];
      const bodyM = new THREE.MeshStandardMaterial({ color: colA, roughness: 0.34, metalness: 0.25, envMapIntensity: 1.3 });
      const stripeM = surroundMat(colB, { roughness: 0.42 });
      const roofM = surroundMat('#eceff2', { roughness: 0.50 });
      const busShape = new THREE.Shape();
      busShape.moveTo(-4.12, 0.32);
      busShape.lineTo(4.06, 0.32);
      busShape.quadraticCurveTo(4.26, 0.38, 4.24, 0.88);
      busShape.quadraticCurveTo(4.20, 2.28, 3.88, 2.66);
      busShape.quadraticCurveTo(3.68, 2.82, 3.25, 2.84);
      busShape.lineTo(-3.65, 2.84);
      busShape.quadraticCurveTo(-4.08, 2.80, -4.16, 2.48);
      busShape.lineTo(-4.18, 0.58);
      busShape.quadraticCurveTo(-4.18, 0.35, -4.12, 0.32);
      const busGeo = new THREE.ExtrudeGeometry(busShape, {
        depth: wid - 0.18, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.05, bevelSegments: 3
      });
      busGeo.translate(0, 0, -(wid - 0.18) / 2);
      surroundMesh(grp, busGeo, bodyM, 0, 0, 0, true);
      // Side livery stripe + lower dark skirt/bumpers
      surroundMesh(grp, new THREE.BoxGeometry(8.16, 0.20, wid + 0.04), stripeM, -0.02, 1.18, 0, false);
      surroundMesh(grp, new THREE.BoxGeometry(8.30, 0.18, wid + 0.03), trimDark, 0, 0.40, 0, false);
      // Curved panoramic side & front window band
      const bWinShape = new THREE.Shape();
      bWinShape.moveTo(-3.88, 1.38); bWinShape.lineTo(3.96, 1.38);
      bWinShape.quadraticCurveTo(4.12, 2.18, 3.82, 2.48);
      bWinShape.lineTo(-3.84, 2.48); bWinShape.closePath();
      const bWinGeo = new THREE.ExtrudeGeometry(bWinShape, { depth: wid + 0.03, bevelEnabled: false });
      bWinGeo.translate(0, 0, -(wid + 0.03) / 2);
      surroundMesh(grp, bWinGeo, glassMat, 0, 0, 0, false);
      // Window pillars & doors
      for (const px of [-2.4, -0.8, 0.8, 2.4]) {
        surroundMesh(grp, new THREE.BoxGeometry(0.14, 1.12, wid + 0.05), trimDark, px, 1.93, 0, false);
      }
      // Curved roof cap + destination display + dual streamlined AC pods
      surroundMesh(grp, new THREE.BoxGeometry(7.2, 0.14, wid - 0.28), roofM, -0.15, 2.86, 0, false);
      surroundMesh(grp, new THREE.BoxGeometry(0.12, 0.20, 1.12), new THREE.MeshBasicMaterial({ color: '#ffcf6b' }), 4.02, 2.58, 0, false);
      surroundMesh(grp, new THREE.BoxGeometry(1.7, 0.22, 1.24), surroundMat('#cfd5da', { roughness: 0.62 }), -1.1, 2.98, 0, false);
      surroundMesh(grp, new THREE.BoxGeometry(1.3, 0.18, 1.10), surroundMat('#cfd5da', { roughness: 0.62 }), 1.2, 2.96, 0, false);
      for (const s of [-1, 1]) {
        surroundMesh(grp, new THREE.BoxGeometry(0.22, 0.28, 0.24), trimDark, 4.18, 2.02, s * (wid * 0.56), false);
      }
      addWheelPair(-2.45, wid * 0.49, 0.44, 0.28);
      addWheelPair(2.48, wid * 0.49, 0.44, 0.28);
      for (const wz of [-0.82, 0.82]) {
        surroundMesh(grp, new THREE.BoxGeometry(0.08, 0.16, 0.36), headMat, 4.28, 0.68, wz, false);
        surroundMesh(grp, new THREE.BoxGeometry(0.08, 0.22, 0.28), tailMat, -4.22, 0.86, wz, false);
      }
    } else if (type === 'van') {
      // Sculpted aerodynamic delivery / utility van (5.2 m) with rounded roof & sloped windshield
      len = 5.2; wid = 1.98;
      const vanCols = ['#eceae4', '#c9d5df', '#4d6f89', '#c49669'];
      const bodyM = new THREE.MeshStandardMaterial({
        color: vanCols[Math.floor(rnd() * vanCols.length)],
        roughness: 0.32, metalness: 0.32, envMapIntensity: 1.35
      });
      const vanShape = new THREE.Shape();
      vanShape.moveTo(-2.52, 0.30);
      vanShape.lineTo(2.48, 0.30);
      vanShape.quadraticCurveTo(2.62, 0.36, 2.60, 0.72);
      vanShape.quadraticCurveTo(2.50, 1.06, 1.92, 1.18);
      vanShape.lineTo(1.16, 2.08);
      vanShape.quadraticCurveTo(0.96, 2.22, 0.50, 2.22);
      vanShape.lineTo(-2.22, 2.22);
      vanShape.quadraticCurveTo(-2.52, 2.18, -2.56, 1.88);
      vanShape.lineTo(-2.56, 0.52);
      vanShape.closePath();
      const vanGeo = new THREE.ExtrudeGeometry(vanShape, {
        depth: wid - 0.20, bevelEnabled: true, bevelThickness: 0.10, bevelSize: 0.06, bevelSegments: 3
      });
      vanGeo.translate(0, 0, -(wid - 0.20) / 2);
      surroundMesh(grp, vanGeo, bodyM, 0, 0, 0, true);
      // Sloped cab glass + bumper/grille + side mirrors
      const vWinShape = new THREE.Shape();
      vWinShape.moveTo(0.86, 1.24); vWinShape.lineTo(1.86, 1.24);
      vWinShape.lineTo(1.18, 2.02); vWinShape.lineTo(0.86, 2.02); vWinShape.closePath();
      const vWinGeo = new THREE.ExtrudeGeometry(vWinShape, { depth: wid + 0.02, bevelEnabled: false });
      vWinGeo.translate(0, 0, -(wid + 0.02) / 2);
      surroundMesh(grp, vWinGeo, glassMat, 0, 0, 0, false);
      surroundMesh(grp, new THREE.BoxGeometry(5.12, 0.15, wid + 0.04), trimDark, 0, 0.34, 0, false);
      surroundMesh(grp, new THREE.BoxGeometry(0.10, 0.20, 1.15), trimDark, 2.60, 0.56, 0, false);
      for (const s of [-1, 1]) {
        surroundMesh(grp, new THREE.BoxGeometry(0.16, 0.18, 0.18), trimDark, 1.48, 1.32, s * (wid * 0.55), false);
      }
      addWheelPair(-1.62, wid * 0.49, 0.37, 0.24);
      addWheelPair(1.62, wid * 0.49, 0.37, 0.24);
      for (const wz of [-0.68, 0.68]) {
        surroundMesh(grp, new THREE.BoxGeometry(0.07, 0.15, 0.30), headMat, 2.62, 0.78, wz, false);
        surroundMesh(grp, new THREE.BoxGeometry(0.07, 0.24, 0.22), tailMat, -2.59, 0.86, wz, false);
      }
    } else {
      // Sculpted rounded family sedan / hatchback (4.3 m) with glossy paint, flush glass & mirrors
      const palette = ['#b8c0c7', '#2b323b', '#e2e5e7', '#8f2934', '#294c78', '#4e6653', '#b38c62'];
      const bodyM = new THREE.MeshStandardMaterial({
        color: palette[Math.floor(rnd() * palette.length)],
        roughness: 0.22, metalness: 0.44, envMapIntensity: 1.55
      });
      const chassisShape = new THREE.Shape();
      chassisShape.moveTo(-2.12, 0.28);
      chassisShape.lineTo(2.08, 0.28);
      chassisShape.quadraticCurveTo(2.22, 0.34, 2.16, 0.62);
      chassisShape.quadraticCurveTo(1.98, 0.80, 1.36, 0.84);
      chassisShape.lineTo(0.84, 1.36);
      chassisShape.quadraticCurveTo(0.66, 1.45, -0.96, 1.45);
      chassisShape.quadraticCurveTo(-1.18, 1.42, -1.68, 0.88);
      chassisShape.lineTo(-2.06, 0.80);
      chassisShape.quadraticCurveTo(-2.18, 0.72, -2.14, 0.36);
      chassisShape.closePath();
      const chassisGeo = new THREE.ExtrudeGeometry(chassisShape, {
        depth: 1.56, bevelEnabled: true, bevelThickness: 0.13, bevelSize: 0.06, bevelSegments: 3
      });
      chassisGeo.translate(0, 0, -0.78);
      surroundMesh(grp, chassisGeo, bodyM, 0, 0, 0, true);
      surroundMesh(grp, new THREE.BoxGeometry(4.24, 0.11, 1.84), trimDark, 0, 0.29, 0, false);
      surroundMesh(grp, new THREE.BoxGeometry(0.08, 0.18, 1.05), trimDark, 2.19, 0.44, 0, false);
      const winShape = new THREE.Shape();
      winShape.moveTo(-1.50, 0.88);
      winShape.lineTo(-1.02, 1.33);
      winShape.lineTo(0.76, 1.33);
      winShape.lineTo(1.26, 0.88);
      winShape.closePath();
      const winGeo = new THREE.ExtrudeGeometry(winShape, { depth: 1.70, bevelEnabled: false });
      winGeo.translate(0, 0, -0.85);
      surroundMesh(grp, winGeo, glassMat, 0, 0, 0, false);
      surroundMesh(grp, new THREE.BoxGeometry(0.11, 0.44, 1.73), trimDark, -0.14, 1.11, 0, false); // B-pillar
      for (const s of [-1, 1]) {
        surroundMesh(grp, new THREE.BoxGeometry(0.14, 0.10, 0.18), bodyM, 0.92, 0.96, s * 0.96, false);
      }
      addWheelPair(-1.38, 0.86, 0.34, 0.22);
      addWheelPair(1.38, 0.86, 0.34, 0.22);
      for (const wz of [-0.62, 0.62]) {
        surroundMesh(grp, new THREE.BoxGeometry(0.06, 0.11, 0.34), headMat, 2.19, 0.66, wz, false);
        surroundMesh(grp, new THREE.BoxGeometry(0.06, 0.11, 0.38), tailMat, -2.19, 0.69, wz, false);
      }
    }
    const contact = surroundMesh(grp, new THREE.PlaneGeometry(len + 0.4, wid + 0.3), new THREE.MeshBasicMaterial({
      map: surroundContactTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide
    }), 0, 0.008, 0, false);
    contact.rotation.x = -HPI;
    grp.userData.wheels = wheels;
    grp.userData.tailMat = tailMat;
    grp.userData.halfLen = len * 0.5;
    root.add(grp);
    return grp;
  }

  function addCar(root, x, z, rot = 0, rnd = Math.random) {
    const car = addVehicle(root, 'sedan', rnd);
    car.position.set(x, 0, z);
    car.rotation.y = rot;
    return car;
  }
  function addHills(root, rnd) {
    for (let i = 0; i < 4; i++) {
      const x = (rnd() < 0.5 ? -1 : 1) * (150 + rnd() * 150);
      const z = -140 - rnd() * 120;
      const hill = surroundMesh(root, new THREE.SphereGeometry(70 + rnd() * 50, 16, 8), surroundMat(i % 2 ? '#9db08c' : '#7f9a6a'), x, -45, z, false);
      hill.scale.y = 0.22; hill.castShadow = false; hill.receiveShadow = false;
    }
  }
  function addTreeline(root, rnd, count = 18, radius = 58, L, W) {
    const clearX = L / 2 + 4, clearZ = W / 2 + 4;
    radius = Math.max(radius, Math.hypot(clearX, clearZ) + 8);
    for (let i = 0; i < count; i++) {
      const a = rnd() * TAU, d = radius + rnd() * 18;
      const col = rnd() < 0.12 ? ['#b5762e', '#c9913d', '#a06a35'][Math.floor(rnd() * 3)] : ['#477348', '#557f4c', '#5d8a4f'][Math.floor(rnd() * 3)];
      const tree = makeTree(3.6 + rnd() * 2.5, 0.9 + rnd() * 0.5, i % 4 === 0 ? 'conifer' : 'round', col);
      const [x, z] = keepOut(Math.cos(a) * d, Math.sin(a) * d - 45, L, W);
      tree.position.set(x, 0, z);
      tree.traverse((o) => { if (o.isMesh) { o.castShadow = d < 35; o.receiveShadow = true; } });
      root.add(tree);
    }
  }
  /* ── ambient life: articulated people, dogs, cyclists, moving cars ── */
  const AMBIENT = [];
  const AMB_SKIN = ['#f0c8a5', '#e0b08a', '#c98d62', '#a86f46', '#8a5a3b', '#f5d3b3'];
  const AMB_TOP = ['#d1495b', '#3a7ca5', '#e0a458', '#6b8f71', '#845ec2', '#ef6f6c', '#2a9d8f', '#c5cbd3', '#f4f1de', '#4a6fa5'];
  const AMB_BOT = ['#2d3a4a', '#6b705c', '#4a4e69', '#7f5539', '#22223b', '#556b6e'];
  const AMB_HAIR = ['#2b2118', '#4a3728', '#7a5230', '#c9a227', '#d8d8d8', '#1a1a1a', '#8a4a2b'];
  const ambPick = (r, a) => a[Math.floor(r() * a.length) % a.length];
  const ambMat = (c, opt = {}) => standardMaterial(c, 'default', { roughness: opt.rough ?? 0.8 });
  const ambCap = (r, len, mat) => new THREE.Mesh(
    THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(r, len, 3, 8) : new THREE.CylinderGeometry(r, r, len + 2 * r, 10), mat);

  function ambPerson(rnd, o = {}) {
    const child = !!o.child;
    const s = child ? 0.62 : (o.tall ? 1.04 : 0.96 + rnd() * 0.08);
    const skinM = ambMat(o.skin || ambPick(rnd, AMB_SKIN));
    const topM = ambMat(o.top || ambPick(rnd, AMB_TOP));
    const botM = ambMat(o.bot || ambPick(rnd, AMB_BOT));
    const hairM = ambMat(o.hair || ambPick(rnd, AMB_HAIR), { rough: 0.9 });
    const shoeM = ambMat('#26221f', { rough: 0.72 });
    const soleM = ambMat('#ebe7df', { rough: 0.82 });
    const sph = (r, m, seg = 14) => new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg - 4)), m);
    const g = new THREE.Group();
    const refs = {};
    const hipY = 0.90 * s;
    const pelvis = new THREE.Group(); pelvis.position.y = hipY; g.add(pelvis);
    refs.pelvis = pelvis; refs.hipY = hipY;

    // Smooth organic pelvis sphere (zero boxy pelvis)
    const hipMesh = sph(0.142 * s, botM, 16);
    hipMesh.scale.set(1.08, 0.74, 0.86);
    pelvis.add(hipMesh);

    // Tapered organic torso + rounded shoulder bridge (zero sharp box shoulders)
    const torso = new THREE.Group(); torso.position.y = 0.04 * s; pelvis.add(torso);
    refs.torso = torso;
    const waistBand = new THREE.Mesh(new THREE.CylinderGeometry(0.128 * s, 0.132 * s, 0.045 * s, 14), botM);
    waistBand.scale.set(1.05, 1, 0.82); waistBand.position.y = 0.055 * s; torso.add(waistBand);
    const chest = ambCap(0.138 * s, 0.28 * s, topM);
    chest.position.y = 0.26 * s; chest.scale.set(1.04, 1.0, 0.80); torso.add(chest);
    const shoulderBar = ambCap(0.082 * s, 0.22 * s, topM);
    shoulderBar.rotation.z = HPI; shoulderBar.position.y = 0.43 * s; shoulderBar.scale.set(1.0, 1.0, 0.92); torso.add(shoulderBar);

    // Proportional neck, head & fuller natural hair hugging skull and temples
    const neck = new THREE.Group(); neck.position.y = 0.52 * s; torso.add(neck);
    refs.head = neck;
    const neckM = ambCap(0.042 * s, 0.045 * s, skinM); neckM.position.y = 0.03 * s; neck.add(neckM);
    const head = sph(0.118 * s, skinM, 16);
    head.position.y = 0.155 * s; head.scale.set(0.95, 1.05, 0.98); neck.add(head);
    const eyeMat = ambMat('#1e1d1c', { rough: 0.3 });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011 * s, 6, 5), eyeMat);
      eye.position.set(side * 0.036 * s, 0.162 * s, 0.106 * s);
      neck.add(eye);
    }
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.126 * s, 18, 12, 0, TAU, 0, 1.92), hairM);
    hair.position.set(0, 0.168 * s, -0.008 * s); hair.rotation.x = -0.22; hair.scale.set(0.97, 1.03, 1.01); neck.add(hair);
    if (o.longHair) {
      const tail = ambCap(0.044 * s, 0.14 * s, hairM);
      tail.position.set(0, 0.085 * s, -0.125 * s); tail.rotation.x = 0.48; neck.add(tail);
    }
    if (child && rnd() < 0.55) {
      const packCol = ambPick(rnd, ['#e05d3a', '#3b82f6', '#eab308', '#10b981']);
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.18 * s, 0.24 * s, 0.095 * s), ambMat(packCol, { rough: 0.72 }));
      pack.position.set(0, 0.28 * s, -0.125 * s);
      torso.add(pack);
    }

    // Continuous articulated limbs with rounded joint spheres (zero gaps or brick feet)
    for (const side of [-1, 1]) {
      const nm = side < 0 ? 'L' : 'R';
      const sh = new THREE.Group(); sh.position.set(side * 0.192 * s, 0.43 * s, 0); torso.add(sh);
      sh.add(sph(0.056 * s, topM, 12));
      const ua = ambCap(0.046 * s, 0.19 * s, topM); ua.position.y = -0.12 * s; sh.add(ua);
      const el = new THREE.Group(); el.position.y = -0.25 * s; sh.add(el);
      el.add(sph(0.039 * s, skinM, 10));
      const fa = ambCap(0.037 * s, 0.17 * s, skinM); fa.position.y = -0.105 * s; el.add(fa);
      const hand = sph(0.042 * s, skinM, 10); hand.position.y = -0.22 * s; hand.scale.set(0.88, 1.12, 0.78); el.add(hand);
      refs['sh' + nm] = sh; refs['el' + nm] = el;

      const hip = new THREE.Group(); hip.position.set(side * 0.092 * s, -0.02 * s, 0); pelvis.add(hip);
      hip.add(sph(0.068 * s, botM, 12));
      const th = ambCap(0.064 * s, 0.31 * s, botM); th.position.y = -0.18 * s; hip.add(th);
      const kn = new THREE.Group(); kn.position.y = -0.39 * s; hip.add(kn);
      kn.add(sph(0.054 * s, botM, 12));
      const shin = ambCap(0.050 * s, 0.31 * s, botM); shin.position.y = -0.185 * s; kn.add(shin);
      const ankle = sph(0.040 * s, botM, 10); ankle.position.y = -0.37 * s; kn.add(ankle);
      const shoe = ambCap(0.044 * s, 0.095 * s, shoeM);
      shoe.rotation.x = HPI; shoe.position.set(0, -0.395 * s, 0.048 * s); shoe.scale.set(0.95, 1.0, 0.78); kn.add(shoe);
      const sole = ambCap(0.046 * s, 0.098 * s, soleM);
      sole.rotation.x = HPI; sole.position.set(0, -0.415 * s, 0.048 * s); sole.scale.set(0.98, 1.0, 0.32); kn.add(sole);
      refs['hip' + nm] = hip; refs['knee' + nm] = kn;
    }
    const isMobShadow = typeof window !== 'undefined' && window.innerWidth <= 860;
    g.traverse((m) => { if (m.isMesh) { m.castShadow = false; } });
    if (!isMobShadow) { chest.castShadow = true; shoulderBar.castShadow = true; head.castShadow = true; }
    const pShadow = surroundMesh(g, new THREE.PlaneGeometry(0.62 * s, 0.62 * s), new THREE.MeshBasicMaterial({
      map: surroundContactTexture(), transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide
    }), 0, 0.012, 0, false);
    pShadow.rotation.x = -HPI;
    return { group: g, refs, s };
  }

  function ambDog(rnd) {
    const g = new THREE.Group();
    const coatHex = ambPick(rnd, ['#9c7548', '#523f2e', '#cfb58e', '#32302d', '#b56e3e']);
    const coat = ambMat(coatHex, { rough: 0.88 });
    const dark = ambMat('#241f1b', { rough: 0.55 });
    const collar = ambMat(ambPick(rnd, ['#c94038', '#2f6aa8', '#3c8556']), { rough: 0.65 });
    const refs = {};
    // Slightly fuller chest + tapered waist for a real canine silhouette
    const body = ambCap(0.095, 0.30, coat); body.rotation.x = HPI; body.position.set(0, 0.35, -0.02); g.add(body);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), coat);
    chest.position.set(0, 0.36, 0.14); chest.scale.set(0.95, 1.02, 1.05); g.add(chest);
    const rump = new THREE.Mesh(new THREE.SphereGeometry(0.098, 10, 8), coat);
    rump.position.set(0, 0.34, -0.17); g.add(rump);
    const neckCol = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.017, 6, 12), collar);
    neckCol.rotation.x = HPI - 0.35; neckCol.position.set(0, 0.41, 0.21); g.add(neckCol);

    const neckG = new THREE.Group(); neckG.position.set(0, 0.44, 0.24); g.add(neckG); refs.head = neckG;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.092, 12, 9), coat);
    head.position.set(0, 0.02, 0.05); head.scale.set(0.95, 0.92, 1.08); neckG.add(head);
    const snout = ambCap(0.036, 0.075, coat);
    snout.rotation.x = HPI; snout.position.set(0, -0.008, 0.145); neckG.add(snout);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.020, 7, 6), dark);
    nose.position.set(0, -0.002, 0.195); neckG.add(nose);
    for (const sx of [-1, 1]) {
      const ear = ambCap(0.024, 0.075, dark);
      ear.position.set(sx * 0.078, 0.025, 0.03); ear.rotation.set(0.18, 0, sx * 0.42); neckG.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 5), dark);
      eye.position.set(sx * 0.036, 0.048, 0.125); neckG.add(eye);
    }
    const tail = ambCap(0.022, 0.21, coat);
    tail.position.set(0, 0.45, -0.27); tail.rotation.x = -0.82; g.add(tail); refs.tail = tail;
    refs.legs = [];
    for (const sx of [-0.075, 0.075]) for (const sz of [0.15, -0.17]) {
      const leg = new THREE.Group(); leg.position.set(sx, 0.31, sz); g.add(leg);
      const lm = ambCap(0.024, 0.24, coat); lm.position.y = -0.14; leg.add(lm);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.028, 7, 6), coat);
      paw.position.set(0, -0.28, 0.02); paw.scale.set(1.0, 0.65, 1.35); leg.add(paw);
      refs.legs.push(leg);
    }
    g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    return { group: g, refs };
  }

  function ambSquirrel(coatHex = '#b55628') {
    const g = new THREE.Group();
    const bodyG = new THREE.Group(); // tilted independently for hopping/climbing/perching
    g.add(bodyG);
    const coat = ambMat(coatHex, { rough: 0.88 });
    const tailM = ambMat(coatHex, { rough: 0.96 });
    const belly = ambMat('#e8dcc6', { rough: 0.9 });
    const dark = ambMat('#1e1a16', { rough: 0.5 });
    const nutM = ambMat('#7a4b24', { rough: 0.8 });
    const capM = ambMat('#4a2d14', { rough: 0.92 });
    const s = 1.32; // readable from isometric park camera

    const torso = ambCap(0.068 * s, 0.14 * s, coat);
    torso.rotation.x = HPI;
    torso.position.set(0, 0.088 * s, 0);
    bodyG.add(torso);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.064 * s, 8, 7), belly);
    chest.position.set(0, 0.072 * s, 0.048 * s);
    chest.scale.set(0.86, 0.82, 0.92);
    bodyG.add(chest);
    const haunch = new THREE.Mesh(new THREE.SphereGeometry(0.076 * s, 9, 8), coat);
    haunch.position.set(0, 0.095 * s, -0.065 * s);
    bodyG.add(haunch);

    const headG = new THREE.Group();
    headG.position.set(0, 0.13 * s, 0.095 * s);
    bodyG.add(headG);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.056 * s, 9, 8), coat);
    head.scale.set(0.94, 0.92, 1.08);
    headG.add(head);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.015 * s, 6, 5), dark);
    nose.position.set(0, -0.008 * s, 0.062 * s);
    headG.add(nose);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.019 * s, 0.042 * s, 6), coat);
      ear.position.set(sx * 0.036 * s, 0.048 * s, -0.005 * s);
      ear.rotation.set(-0.18, 0, -sx * 0.28);
      headG.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.009 * s, 5, 4), dark);
      eye.position.set(sx * 0.032 * s, 0.018 * s, 0.040 * s);
      headG.add(eye);
    }

    // Bushy S-curved fluffy tail
    const tailG = new THREE.Group();
    tailG.position.set(0, 0.105 * s, -0.105 * s);
    bodyG.add(tailG);
    const t1 = ambCap(0.044 * s, 0.11 * s, tailM);
    t1.position.set(0, 0.06 * s, -0.04 * s); t1.rotation.x = -0.68; tailG.add(t1);
    const t2 = ambCap(0.058 * s, 0.13 * s, tailM);
    t2.position.set(0, 0.155 * s, -0.055 * s); t2.rotation.x = 0.18; tailG.add(t2);
    const t3 = new THREE.Mesh(new THREE.SphereGeometry(0.056 * s, 8, 7), tailM);
    t3.position.set(0, 0.235 * s, -0.01 * s); t3.scale.set(0.88, 1.15, 0.95); tailG.add(t3);

    const legs = [];
    for (const [sx, sz, lh] of [[-0.046, 0.065, 0.072], [0.046, 0.065, 0.072], [-0.054, -0.065, 0.088], [0.054, -0.065, 0.088]]) {
      const leg = new THREE.Group();
      leg.position.set(sx * s, lh * s, sz * s);
      const lm = ambCap(0.018 * s, lh * 0.78 * s, coat);
      lm.position.y = -lh * 0.4 * s;
      leg.add(lm);
      bodyG.add(leg);
      legs.push(leg);
    }

    // Tiny acorn carried in front paws while foraging / climbing
    const nut = new THREE.Group();
    const nBody = new THREE.Mesh(new THREE.SphereGeometry(0.028 * s, 7, 6), nutM);
    nBody.scale.set(0.95, 1.15, 0.95); nut.add(nBody);
    const nCap = new THREE.Mesh(new THREE.SphereGeometry(0.030 * s, 7, 5, 0, TAU, 0, HPI), capM);
    nCap.position.y = 0.008 * s; nut.add(nCap);
    nut.position.set(0, 0.065 * s, 0.125 * s);
    nut.visible = false;
    bodyG.add(nut);

    g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    return { group: g, refs: { bodyG, headG, tailG, legs, nut } };
  }

  function ambSquirrelActor(sq, trees, rnd) {
    if (!trees.length) return;
    const nutMeshes = trees.map((t) => {
      const a = rnd() * TAU, d = 1.1 + rnd() * 2.2;
      const nx = t.x + Math.cos(a) * d, nz = t.z + Math.sin(a) * d;
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 5), ambMat('#7a4b24', { rough: 0.85 }));
      m.position.set(nx, 0.032, nz);
      m.scale.set(0.95, 1.15, 0.95);
      sq.group.parent.add(m);
      return { mesh: m, tree: t, x: nx, z: nz, respawnAt: 0 };
    });

    const pickTree = () => trees[Math.floor(rnd() * trees.length)];
    let curTree = pickTree();
    let curNut = nutMeshes[0];
    const startAngle = rnd() * TAU;
    sq.group.position.set(curTree.x + Math.cos(startAngle) * 1.4, 0, curTree.z + Math.sin(startAngle) * 1.4);

    const st = {
      phase: 'scurryToNut',
      timer: 0,
      climbAngle: rnd() * TAU,
      climbY: 0.12,
      targetY: 2.6 + rnd() * 1.4,
      hopPh: rnd() * 10,
      hasNut: false,
      tx: curNut.x,
      tz: curNut.z,
    };

    AMBIENT.push({
      squirrel: sq,
      update(now, dt) {
        const g = sq.group, r = sq.refs;
        if (st.phase === 'scurryToNut' || st.phase === 'runToTree') {
          const dx = st.tx - g.position.x, dz = st.tz - g.position.z;
          const dist = Math.hypot(dx, dz);
          const speed = st.hasNut ? 2.6 : 3.2;
          if (dist < 0.14) {
            r.bodyG.position.y = 0;
            r.bodyG.rotation.x = 0;
            if (st.phase === 'scurryToNut') {
              st.phase = 'forage';
              st.timer = 1.6 + rnd() * 1.4;
              if (curNut && curNut.mesh.visible) {
                curNut.mesh.visible = false;
                curNut.respawnAt = now + 18000 + rnd() * 14000;
                st.hasNut = true;
                r.nut.visible = true;
              }
            } else {
              st.phase = 'climbUp';
              st.climbY = 0.16;
              st.climbAngle = Math.atan2(g.position.z - curTree.z, g.position.x - curTree.x);
              st.targetY = 2.5 + rnd() * 1.5;
            }
          } else {
            const step = Math.min(dist, speed * dt);
            g.position.x += (dx / dist) * step;
            g.position.z += (dz / dist) * step;
            g.position.y = 0;
            g.rotation.y = Math.atan2(dx, dz);
            st.hopPh += dt * 15;
            r.bodyG.position.y = Math.abs(Math.sin(st.hopPh)) * 0.10;
            r.bodyG.rotation.x = Math.cos(st.hopPh) * 0.22;
            r.tailG.rotation.x = -0.15 + 0.25 * Math.sin(st.hopPh * 0.8);
            r.headG.rotation.x = 0;
            for (let i = 0; i < 4; i++) {
              r.legs[i].rotation.x = Math.sin(st.hopPh + (i < 2 ? 0 : Math.PI)) * 0.7;
            }
          }
        } else if (st.phase === 'forage') {
          st.timer -= dt;
          r.bodyG.position.y = 0.03;
          r.bodyG.rotation.x = -0.58 + 0.12 * Math.sin(now / 190); // nibbling upright
          r.headG.rotation.y = 0.35 * Math.sin(now / 320);
          r.headG.rotation.x = 0.25 + 0.16 * Math.sin(now / 140);
          r.tailG.rotation.x = 0.42 + 0.18 * Math.sin(now / 260);
          if (st.timer <= 0) {
            r.headG.rotation.set(0, 0, 0);
            curTree = curNut ? curNut.tree : pickTree();
            const ang = Math.atan2(g.position.z - curTree.z, g.position.x - curTree.x);
            st.tx = curTree.x + Math.cos(ang) * 0.32;
            st.tz = curTree.z + Math.sin(ang) * 0.32;
            st.phase = 'runToTree';
          }
        } else if (st.phase === 'climbUp') {
          const trunkR = 0.27;
          st.climbY += dt * 1.45;
          st.climbAngle += dt * 0.55;
          st.hopPh += dt * 18;
          g.position.set(curTree.x + Math.cos(st.climbAngle) * trunkR, st.climbY, curTree.z + Math.sin(st.climbAngle) * trunkR);
          g.rotation.y = Math.atan2(curTree.x - g.position.x, curTree.z - g.position.z);
          r.bodyG.position.y = 0;
          r.bodyG.rotation.x = -HPI;
          r.tailG.rotation.x = 0.15 + 0.22 * Math.sin(st.hopPh);
          for (let i = 0; i < 4; i++) r.legs[i].rotation.x = Math.sin(st.hopPh + (i < 2 ? 0 : Math.PI)) * 0.65;
          if (st.climbY >= st.targetY) {
            st.phase = 'perch';
            st.timer = 2.4 + rnd() * 2.2;
            st.hasNut = false;
            r.nut.visible = false; // stashed the acorn in the tree!
          }
        } else if (st.phase === 'perch') {
          st.timer -= dt;
          r.bodyG.rotation.x = 0.08;
          r.headG.rotation.y = 0.48 * Math.sin(now / 420);
          r.tailG.rotation.x = 0.15 + 0.35 * Math.sin(now / 280);
          if (st.timer <= 0) {
            r.headG.rotation.set(0, 0, 0);
            st.phase = 'climbDown';
          }
        } else if (st.phase === 'climbDown') {
          const trunkR = 0.27;
          st.climbY -= dt * 1.65;
          st.climbAngle -= dt * 0.45;
          st.hopPh += dt * 18;
          g.position.set(curTree.x + Math.cos(st.climbAngle) * trunkR, Math.max(0, st.climbY), curTree.z + Math.sin(st.climbAngle) * trunkR);
          g.rotation.y = Math.atan2(curTree.x - g.position.x, curTree.z - g.position.z);
          r.bodyG.rotation.x = HPI;
          r.tailG.rotation.x = -0.1 + 0.2 * Math.sin(st.hopPh);
          for (let i = 0; i < 4; i++) r.legs[i].rotation.x = Math.sin(st.hopPh + (i < 2 ? 0 : Math.PI)) * 0.6;
          if (st.climbY <= 0.08) {
            g.position.y = 0;
            r.bodyG.rotation.x = 0;
            curNut = nutMeshes[Math.floor(rnd() * nutMeshes.length)];
            st.tx = curNut.x;
            st.tz = curNut.z;
            st.phase = 'scurryToNut';
          }
        }
        // Respawn collected acorns on the ground after a while
        for (const nm of nutMeshes) {
          if (!nm.mesh.visible && now >= nm.respawnAt) {
            const a = rnd() * TAU, d = 1.1 + rnd() * 2.2;
            nm.x = nm.tree.x + Math.cos(a) * d;
            nm.z = nm.tree.z + Math.sin(a) * d;
            nm.mesh.position.set(nm.x, 0.032, nm.z);
            nm.mesh.visible = true;
          }
        }
      }
    });
  }

  function ambBench(root, x, z, ry) {
    const b = new THREE.Group(); b.position.set(x, 0, z); b.rotation.y = ry; root.add(b);
    const wood = surroundMat('#8a6544', { roughness: 0.8 });
    const legM = surroundMat('#3a3f45', { roughness: 0.6 });
    surroundMesh(b, new THREE.BoxGeometry(1.8, 0.06, 0.45), wood, 0, 0.45, 0, true);
    const back = surroundMesh(b, new THREE.BoxGeometry(1.8, 0.4, 0.05), wood, 0, 0.72, -0.22, true);
    back.rotation.x = -0.15;
    for (const lx of [-0.7, 0.7]) surroundMesh(b, new THREE.BoxGeometry(0.06, 0.45, 0.4), legM, lx, 0.22, 0, true);
    return b;
  }

  /* poses — all rotations on pivot groups, forward = +Z of the person group */
  function ambZeroPose(refs) {
    for (const k of ['hipL', 'hipR', 'kneeL', 'kneeR', 'shL', 'shR', 'elL', 'elR']) refs[k].rotation.set(0, 0, 0);
    refs.torso.rotation.set(0, 0, 0);
    refs.head.rotation.set(0, 0, 0);
  }
  function ambPoseWalk(refs, ph, run = false) {
    const A = run ? 0.92 : 0.56;
    const s = Math.sin(ph);
    refs.hipL.rotation.x = -A * s;
    refs.hipR.rotation.x = -A * Math.sin(ph + Math.PI);
    refs.kneeL.rotation.x = (run ? 1.42 : 0.98) * Math.max(0, Math.sin(ph + 0.72));
    refs.kneeR.rotation.x = (run ? 1.42 : 0.98) * Math.max(0, Math.sin(ph + Math.PI + 0.72));
    refs.shL.rotation.x = A * 0.72 * s;
    refs.shR.rotation.x = A * 0.72 * Math.sin(ph + Math.PI);
    refs.elL.rotation.x = -0.38 - (run ? 0.52 : 0.16) * Math.max(0, s);
    refs.elR.rotation.x = -0.38 - (run ? 0.52 : 0.16) * Math.max(0, Math.sin(ph + Math.PI));
    // Human biomechanics: counter-phase torso twist, subtle hip sway, and stabilized gaze
    refs.torso.rotation.x = (run ? 0.17 : 0.055) + 0.014 * Math.sin(ph * 2);
    refs.torso.rotation.y = (run ? 0.12 : 0.085) * s;
    refs.torso.rotation.z = -0.025 * s;
    refs.pelvis.rotation.z = 0.042 * s;
    refs.head.rotation.y = -0.055 * s;
    refs.head.rotation.x = -0.02 * Math.sin(ph * 2);
    refs.pelvis.position.y = refs.hipY + (run ? 0.048 : 0.028) * Math.abs(s);
  }
  function ambPoseSit(refs) {
    refs.hipL.rotation.x = -HPI; refs.hipR.rotation.x = -HPI;
    refs.kneeL.rotation.x = HPI; refs.kneeR.rotation.x = HPI;
    refs.shL.rotation.x = -0.55; refs.shR.rotation.x = -0.55;
    refs.elL.rotation.x = -0.5; refs.elR.rotation.x = -0.5;
    refs.pelvis.position.y = 0.53;
  }
  function ambPoseTalk(refs, now, seed) {
    refs.head.rotation.y = 0.22 * Math.sin(now / 2400 + seed);
    refs.head.rotation.x = 0.06 * Math.sin(now / 1500 + seed * 2);
    const g = Math.sin(now / 3100 + seed * 3);
    refs.shR.rotation.x = -0.55 - (g > 0.55 ? (g - 0.55) * 1.6 : 0);
    refs.elR.rotation.x = -0.5 - (g > 0.55 ? (g - 0.55) * 1.8 : 0);
  }
  function ambPoseIdle(refs, now, seed) {
    const breath = Math.sin(now / 1650 + seed * 1.3);
    refs.torso.rotation.z = 0.022 * Math.sin(now / 2600 + seed);
    refs.torso.rotation.x = 0.025 + 0.02 * breath;
    refs.torso.rotation.y = 0.03 * Math.sin(now / 3800 + seed * 0.7);
    refs.shL.rotation.z = -0.02 - 0.015 * breath;
    refs.shR.rotation.z = 0.02 + 0.015 * breath;
    refs.head.rotation.y = 0.28 * Math.sin(now / 4200 + seed * 1.7);
    refs.head.rotation.x = 0.04 * Math.sin(now / 3200 + seed);
  }

  /* walker: follows a polyline path, pauses at flagged waypoints */
  function ambWalker(person, path, opt = {}) {
    const pts = path.map(p => new THREE.Vector3(p[0], 0, p[1]));
    const segs = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) { const l = pts[i + 1].distanceTo(pts[i]); segs.push(l); total += l; }
    return {
      person, pts, segs, total,
      d: opt.startDist != null ? opt.startDist : 0,
      dir: 1, speed: opt.speed || 1.1, run: !!opt.run,
      loop: opt.loop || 'pingpong', pauseAt: opt.pauseAt || {}, phase: Math.random() * 10,
      pauseUntil: 0,
    };
  }
  function ambWalkerStep(w, dt, now) {
    const g = w.person.group;
    if (w.pauseUntil && now < w.pauseUntil) { ambPoseIdle(w.person.refs, now, w.phase); return true; }
    w.d += w.dir * w.speed * dt;
    if (w.d >= w.total) {
      if (w.loop === 'loop') w.d = 0;
      else if (w.loop === 'once') return false;
      else { w.d = w.total; w.dir = -1; w.pauseUntil = now + (w.pauseEnd || 2500 + Math.random() * 4000); }
    }
    if (w.d <= 0 && w.dir < 0) { w.d = 0; w.dir = 1; w.pauseUntil = now + (w.pauseEnd || 2500 + Math.random() * 4000); }
    let acc = 0, i = 0;
    while (i < segsLen(w) - 1 && acc + w.segs[i] < w.d) { acc += w.segs[i]; i++; }
    const l = w.segs[i], t = l > 0 ? (w.d - acc) / l : 0;
    const a = w.pts[i], b = w.pts[i + 1];
    g.position.set(a.x + (b.x - a.x) * t, 0, a.z + (b.z - a.z) * t);
    const face = Math.atan2((b.x - a.x) * w.dir, (b.z - a.z) * w.dir);
    g.rotation.y = face;
    if (w.pauseAt[i] && Math.abs(w.d - acc) < 0.05) w.pauseUntil = now + w.pauseAt[i];
    ambPoseWalk(w.person.refs, w.d * (w.run ? 2.6 : 3.4), w.run);
    return true;
    function segsLen(x) { return x.segs.length; }
  }

  /* Two-way right-hand-drive lane vehicle with weighted acceleration/braking,
     rotating wheels, reactive brake lights, vehicle-ahead spacing & zebra crossing yielding */
  function ambMovingCar(root, rnd, rect, dirX, speed, startCorner = null, vehicleType = 'sedan', crossings = [], startFracOpt = null) {
    const car = addVehicle(root, vehicleType, rnd);
    const laneOff = rect.laneOff != null ? rect.laneOff : 1.75;
    // Right-hand traffic: dirX > 0 circles CCW on outer lane; dirX < 0 circles CW on inner lane
    const off = dirX > 0 ? laneOff : -laneOff;
    const c0 = [rect.x0 - off, rect.z1 + off]; // SW
    const c1 = [rect.x1 + off, rect.z1 + off]; // SE
    const c2 = [rect.x1 + off, rect.z0 - off]; // NE
    const c3 = [rect.x0 - off, rect.z0 - off]; // NW
    const pts = dirX > 0 ? [c0, c1, c2, c3] : [c0, c3, c2, c1];
    const startIdx = startCorner != null ? (startCorner % 4) : Math.floor(rnd() * 4);
    const startFrac = startFracOpt != null ? startFracOpt : (0.15 + rnd() * 0.65);
    const pA = pts[startIdx], pB = pts[(startIdx + 1) % 4];
    const initX = pA[0] + (pB[0] - pA[0]) * startFrac;
    const initZ = pA[1] + (pB[1] - pA[1]) * startFrac;
    car.position.set(initX, 0, initZ);
    car.rotation.y = Math.atan2(-(pB[1] - pA[1]), pB[0] - pA[0]);

    const a = {
      kind: 'car', vehicleType, dir: dirX > 0 ? 1 : -1, group: car,
      i: startIdx, maxSpeed: speed, curSpeed: speed * 0.5, yielding: false,
      halfLen: car.userData.halfLen || 2.2
    };
    STREET_VEHICLES.push(a);

    a.update = (now, dt) => {
      const t = pts[(a.i + 1) % 4];
      const dx = t[0] - car.position.x, dz = t[1] - car.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.1) { a.i = (a.i + 1) % 4; return; }
      const fx = dx / d, fz = dz / d;

      // 1) Corner easing speed target
      let targetSpeed = Math.min(a.maxSpeed, Math.max(1.8, d * 0.72));
      let mustYield = false;

      // 2) Zebra crossing check: yield & stop smoothly ahead of crossing when any pedestrian is on/entering it!
      const stopLead = a.halfLen + 3.4;
      for (let ci = 0; ci < crossings.length; ci++) {
        const zc = crossings[ci];
        const cx = zc.x - car.position.x, cz = zc.z - car.position.z;
        const along = cx * fx + cz * fz;
        const lateral = Math.abs(-cx * fz + cz * fx);
        if (along > a.halfLen + 0.5 && along < stopLead + 9.5 && lateral < (zc.roadW || 7.4) * 0.65) {
          // Check if any pedestrian is actively crossing or stepping onto this zebra crossing
          let pedOnCrossing = false;
          for (let pi = 0; pi < ACTIVE_CROSSERS.length; pi++) {
            const p = ACTIVE_CROSSERS[pi];
            if (!p || !p.active) continue;
            const pd = Math.hypot(p.x - zc.x, p.z - zc.z);
            if (pd < (zc.roadW || 7.4) * 0.78 + 2.4) { pedOnCrossing = true; break; }
          }
          if (pedOnCrossing) {
            mustYield = true;
            if (along <= stopLead + 1.1) {
              targetSpeed = 0;
            } else {
              targetSpeed = Math.min(targetSpeed, Math.max(0.4, (along - stopLead) * 0.55));
            }
          }
        }
      }

      // 3) Same-lane vehicle-ahead headway spacing (prevents rear-ending when a bus/car yields!)
      for (let vi = 0; vi < STREET_VEHICLES.length; vi++) {
        const other = STREET_VEHICLES[vi];
        if (other === a || other.dir !== a.dir) continue;
        const ox = other.group.position.x - car.position.x;
        const oz = other.group.position.z - car.position.z;
        const along = ox * fx + oz * fz;
        const lateral = Math.abs(-ox * fz + oz * fx);
        const minGap = a.halfLen + other.halfLen + 3.2;
        if (along > 0.5 && along < minGap + 8.5 && lateral < 2.2) {
          if (along <= minGap) { targetSpeed = 0; mustYield = true; }
          else targetSpeed = Math.min(targetSpeed, Math.max(0.5, (along - minGap) * 0.65));
        }
      }

      // Weighted acceleration / braking physics (smooth, never jerky!)
      const accel = targetSpeed < a.curSpeed ? 6.8 : 2.9;
      if (a.curSpeed < targetSpeed) a.curSpeed = Math.min(targetSpeed, a.curSpeed + accel * dt);
      else a.curSpeed = Math.max(targetSpeed, a.curSpeed - accel * dt);
      a.yielding = mustYield && a.curSpeed < 1.2;

      // Illuminate red brake lights when decelerating or stopped at a crossing
      if (car.userData.tailMat) {
        const braking = targetSpeed < a.curSpeed - 0.25 || a.yielding;
        car.userData.tailMat.emissiveIntensity = braking ? 2.1 : (state.night ? 1.1 : 0.18);
      }

      car.position.x += fx * a.curSpeed * dt;
      car.position.z += fz * a.curSpeed * dt;
      const goalYaw = Math.atan2(-fz, fx);
      car.rotation.y = lerpAngle(car.rotation.y, goalYaw, Math.min(1, dt * 6.5));

      // Rotate wheels proportionally to linear distance travelled
      const wheels = car.userData.wheels;
      if (wheels && a.curSpeed > 0.02) {
        const distStep = a.curSpeed * dt;
        for (let wi = 0; wi < wheels.length; wi++) {
          wheels[wi].pivot.rotation.z -= distStep / wheels[wi].r;
        }
      }
    };
    AMBIENT.push(a);
    return car;
  }

  /* a car that cruises the outer right-hand lane, parallel-parks by the curb, waits, pulls out
     and keeps circulating — parks again on the next lap */
  function ambParkingCar(root, rnd, rect) {
    const car = addCar(root, 0, 0, 0, rnd);
    const laneOff = rect.laneOff != null ? rect.laneOff : 1.75;
    const driveZ = rect.z1 + laneOff, parkZ = rect.z1 + laneOff + 0.95;
    const slotX = 11 + rnd() * 7;
    const wps = [
      [rect.x0 - laneOff, driveZ], [slotX - 7, driveZ], [slotX - 2.2, parkZ - 0.3],
      [slotX, parkZ, 24000 + rnd() * 26000], [slotX + 2.8, parkZ - 0.3],
      [rect.x1 + laneOff, driveZ], [rect.x1 + laneOff, rect.z0 - laneOff],
      [rect.x0 - laneOff, rect.z0 - laneOff], [rect.x0 - laneOff, driveZ]
    ];
    const a = { group: car, i: 2, wait: 0 }; // starts already sliding smoothly into curb slot
    car.position.set(wps[2][0], 0, wps[2][1]);
    a.update = (now, dt) => {
      if (a.wait) { if (now < a.wait) return; a.wait = 0; }
      const ni = (a.i + 1) % wps.length;
      const next = wps[ni];
      const px = car.position.x, pz = car.position.z;
      const dx = next[0] - px, dz = next[1] - pz;
      const d = Math.hypot(dx, dz);
      if (d < 0.5) { a.i = ni; if (next[2]) a.wait = now + next[2]; return; }
      const slow = ni >= 1 && ni <= 4;
      const speed = slow ? Math.max(0.6, d * 0.9) : Math.min(5.8, Math.max(2.0, d * 0.35));
      const step = Math.min(d, speed * dt);
      car.position.set(px + dx / d * step, 0, pz + dz / d * step);
      car.rotation.y = lerpAngle(car.rotation.y, Math.atan2(-dz, dx), Math.min(1, dt * 6));
      if (car.userData.wheels) {
        for (const w of car.userData.wheels) w.pivot.rotation.z -= step / w.r;
      }
    };
    AMBIENT.push(a);
    return car;
  }

  function ambCyclist(rnd) {
    const g = new THREE.Group();
    const frameCol = ambPick(rnd, ['#2a4d69', '#8f2d36', '#3d6349', '#3a414a', '#b56734']);
    const frame = ambMat(frameCol, { rough: 0.36 });
    const metal = ambMat('#aeb6be', { rough: 0.35 });
    const tireM = ambMat('#1c1f24', { rough: 0.88 });
    const saddleM = ambMat('#2b2623', { rough: 0.72 });
    const wheels = [];
    for (const wz of [-0.54, 0.54]) {
      const wg = new THREE.Group();
      wg.position.set(0, 0.34, wz);
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.028, 8, 22), tireM);
      tire.rotation.y = HPI; wg.add(tire);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.011, 6, 20), metal);
      rim.rotation.y = HPI; wg.add(rim);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.06, 8), metal);
      hub.rotation.z = HPI; wg.add(hub);
      for (let sp = 0; sp < 4; sp++) {
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.56, 4), metal);
        spoke.rotation.x = (sp / 4) * Math.PI;
        wg.add(spoke);
      }
      g.add(wg);
      wheels.push(wg);
    }
    const mkBar = (x1, y1, z1, x2, y2, z2, r = 0.020, mat = frame) => {
      const u = new THREE.Vector3(x1, y1, z1), v = new THREE.Vector3(x2, y2, z2);
      const d = v.clone().sub(u), len = d.length();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 7), mat);
      m.position.copy(u).add(v).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      g.add(m); return m;
    };
    // Proper diamond frame + front fork + seatpost + handlebar stem
    mkBar(0, 0.34, -0.54, 0, 0.36, -0.02, 0.015); // chainstay
    mkBar(0, 0.34, -0.54, 0, 0.80, -0.22, 0.014); // seatstay
    mkBar(0, 0.36, -0.02, 0, 0.90, -0.24, 0.019); // seat tube
    mkBar(0, 0.36, -0.02, 0, 0.80, 0.38, 0.020);  // down tube
    mkBar(0, 0.80, -0.22, 0, 0.82, 0.38, 0.018);  // top tube
    mkBar(0, 0.34, 0.54, 0, 0.88, 0.38, 0.017);   // front fork
    mkBar(0, 0.88, 0.38, 0, 1.00, 0.36, 0.016, metal); // stem
    // Saddle
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.25), saddleM);
    saddle.position.set(0, 0.92, -0.25); g.add(saddle);
    // Curved handlebar + dark rubber grips
    mkBar(-0.26, 1.00, 0.32, 0.26, 1.00, 0.32, 0.014, metal);
    for (const sx of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.09, 8), saddleM);
      grip.rotation.z = HPI; grip.position.set(sx * 0.27, 1.00, 0.31); g.add(grip);
    }
    const person = ambPerson(rnd, {});
    person.group.position.set(0, 0.24, -0.20);
    g.add(person.group);
    g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    return { group: g, person, wheels };
  }
  function ambPoseCycle(refs, ph) {
    refs.hipL.rotation.x = -1.18 + 0.38 * Math.sin(ph);
    refs.hipR.rotation.x = -1.18 + 0.38 * Math.sin(ph + Math.PI);
    refs.kneeL.rotation.x = 0.95 + 0.52 * Math.sin(ph + HPI);
    refs.kneeR.rotation.x = 0.95 + 0.52 * Math.sin(ph + Math.PI + HPI);
    refs.torso.rotation.x = 0.44;
    // Reach forward to grip the actual handlebar!
    refs.shL.rotation.x = -1.08; refs.shR.rotation.x = -1.08;
    refs.shL.rotation.z = -0.14; refs.shR.rotation.z = 0.14;
    refs.elL.rotation.x = -0.35; refs.elR.rotation.x = -0.35;
    refs.head.rotation.x = -0.34;
    refs.pelvis.position.y = refs.hipY - 0.10;
  }

  function ambCyclistActor(cyc, path, opt = {}) {
    const pts = path.map(p => new THREE.Vector3(p[0], 0, p[1]));
    const segs = []; let total = 0;
    for (let i = 0; i < pts.length - 1; i++) { const l = pts[i + 1].distanceTo(pts[i]); segs.push(l); total += l; }
    const crossings = opt.crossings || [];
    const a = { kind: 'cyclist', cyc, pts, segs, total, d: opt.startDist || 0, dir: 1, maxSpeed: opt.speed || 4.4, curSpeed: opt.speed || 4.4, phase: Math.random() * 9, loop: opt.loop || 'pingpong', yielding: false };
    a.update = (now, dt) => {
      let acc = 0, i = 0;
      while (i < a.segs.length - 1 && acc + a.segs[i] < a.d) { acc += a.segs[i]; i++; }
      const p0 = a.pts[i], p1 = a.pts[i + 1];
      const segDx = (p1.x - p0.x) * a.dir, segDz = (p1.z - p0.z) * a.dir;
      const segL = Math.hypot(segDx, segDz) || 1;
      const fx = segDx / segL, fz = segDz / segL;
      let targetV = a.maxSpeed;
      a.yielding = false;
      for (const zc of crossings) {
        const cx = zc.x - cyc.group.position.x, cz = zc.z - cyc.group.position.z;
        const along = cx * fx + cz * fz, lat = Math.abs(-cx * fz + cz * fx);
        if (along > 0.4 && along < 7.0 && lat < 4.5) {
          if (ACTIVE_CROSSERS.some(p => p && p.active && Math.hypot(p.x - zc.x, p.z - zc.z) < 5.5)) {
            targetV = along < 3.6 ? 0 : 0.8;
            a.yielding = targetV === 0;
          }
        }
      }
      const rate = targetV < a.curSpeed ? 5.5 : 2.6;
      a.curSpeed = a.curSpeed < targetV ? Math.min(targetV, a.curSpeed + rate * dt) : Math.max(targetV, a.curSpeed - rate * dt);
      a.d += a.dir * a.curSpeed * dt;
      if (a.d >= a.total) { if (a.loop === 'loop') a.d -= a.total; else { a.d = a.total; a.dir = -1; } }
      if (a.d <= 0 && a.dir < 0) { a.d = 0; a.dir = 1; }
      acc = 0; i = 0;
      while (i < a.segs.length - 1 && acc + a.segs[i] < a.d) { acc += a.segs[i]; i++; }
      const l = a.segs[i], t = l > 0 ? (a.d - acc) / l : 0;
      const pa = a.pts[i], pb = a.pts[i + 1];
      cyc.group.position.set(pa.x + (pb.x - pa.x) * t, 0, pa.z + (pb.z - pa.z) * t);
      cyc.group.rotation.y = Math.atan2((pb.x - pa.x) * a.dir, (pb.z - pa.z) * a.dir);
      ambPoseCycle(cyc.person.refs, a.d * 4.2 + a.phase);
      for (const w of cyc.wheels) w.rotation.x += a.curSpeed * dt / 0.33;
    };
    AMBIENT.push(a); return a;
  }

  /* scripted vignette: sequential steps per actor */
  function ambScript(person, steps, opt = {}) {
    const a = { person, steps, si: 0, walker: null, waitUntil: 0, repeat: opt.repeat !== false, phase: Math.random() * 7 };
    a.update = (now, dt) => {
      if (a.si >= a.steps.length) {
        if (!a.repeat) return;
        a.si = 0; a.walker = null;
      }
      const st = a.steps[a.si];
      if (st.type === 'wait') { if (!a.waitUntil) a.waitUntil = now + st.dur; if (now < a.waitUntil) { (st.pose === 'talk' ? ambPoseTalk : ambPoseIdle)(a.person.refs, now, a.phase); return; } a.waitUntil = 0; a.si++; return; }
      if (st.type === 'walk' || st.type === 'run') {
        if (!a.walker) a.walker = ambWalker(a.person, st.path, { speed: st.speed || (st.type === 'run' ? 2.4 : 1.15), run: st.type === 'run', loop: 'once', pauseEnd: 0 });
        if (!ambWalkerStep(a.walker, dt, now)) { a.walker = null; a.si++; }
        return;
      }
      if (st.type === 'sit') {
        a.person.group.position.set(st.at[0], 0, st.at[1]);
        a.person.group.rotation.y = st.ry != null ? st.ry : 0;
        ambZeroPose(a.person.refs); ambPoseSit(a.person.refs);
        a.si++; return;
      }
      if (st.type === 'stand') {
        a.person.group.position.set(st.at[0], 0, st.at[1]);
        a.person.group.rotation.y = st.ry != null ? st.ry : 0;
        a.si++; return;
      }
      if (st.type === 'pose') { (st.pose === 'talk' ? ambPoseTalk : ambPoseIdle)(a.person.refs, now, a.phase); return; }
      if (st.type === 'loop') { st.to = a.si - (st.back || 1); a.si = Math.max(0, st.to); return; }
      a.si++;
    };
    AMBIENT.push(a);
    return a;
  }

  /* cast the neighbourhood per surround kind */
  function populateAmbient(root, kind, L, W, rnd) {
    const clearX = L / 2 + 4, clearZ = W / 2 + 4;
    // bounded-island geometry: loop path hugs the clearing, the sidewalk ring
    // sits at the park edge, roads run one band further out (see
    // sports-bounded-park.js for the shared layout constants)
    const cx = L / 2 + 3, cz = W / 2 + 3;
    const rw = kind === 'village' ? 4.5 : 7;
    const swNear = cz + 7.8;                                // loop path, park side
    const swFar = -(cz + 12 + 1.5);                         // far sidewalk centreline
    const roadN = cz + 12 + 3 + rw / 2, roadF = -roadN;     // ring road centrelines
    const pk = (x, z) => [x, z];

    if (kind === 'suburb' || kind === 'city') {
      /* signature vignette: mother brings daughter to the playground, sits with
         another mother, child runs off to play */
      const benchX = 6.5;
      ambBench(root, benchX, swNear + 0.6, Math.PI); // bench faces the court (-z)
      const momA = ambPerson(rnd, { top: '#d1495b', bot: '#2d3a4a', longHair: true });
      const momB = ambPerson(rnd, { top: '#3a7ca5', bot: '#556b6e', longHair: true });
      const kid = ambPerson(rnd, { child: true, top: '#e0a458', bot: '#4a4e69' });
      root.add(momA.group, momB.group, kid.group);
      // mom B already seated on bench, talking
      ambScript(momB, [
        { type: 'sit', at: [benchX - 0.45, swNear + 0.62], ry: Math.PI },
        { type: 'pose', pose: 'talk' },
      ]);
      // mom A + kid walk in, mom A sits beside B and talks
      const gateX = 1.5;
      ambScript(momA, [
        { type: 'walk', path: [[-L / 2 - 14, swNear], [benchX + 0.9, swNear]], speed: 1.15 },
        { type: 'sit', at: [benchX + 0.45, swNear + 0.62], ry: Math.PI },
        { type: 'pose', pose: 'talk' },
      ]);
      // kid trails mom in, waits on the sidewalk, then runs to play around
      // whatever item the user places; returns to the sidewalk if it's removed
      const kidWait = [benchX + 2.4, swNear];
      AMBIENT.push({
        person: kid, state: 'enter', walker: null, u: null, orbit: 0, pauseTill: 0, phase: Math.random() * 9,
        update(now, dt) {
          const g = kid.group, refs = kid.refs;
          const u = dragUnits.length ? dragUnits[dragUnits.length - 1] : null;
          const goTo = (dst, speed, run) => {
            if (!this.walker) this.walker = ambWalker(kid, [[g.position.x, g.position.z], dst], { speed, run, loop: 'once', pauseEnd: 0 });
            if (!ambWalkerStep(this.walker, dt, now)) { this.walker = null; return true; }
            return false;
          };
          if (this.state === 'enter') {
            if (!this.walker) this.walker = ambWalker(kid, [[-L / 2 - 15.5, swNear], [gateX, swNear], kidWait], { speed: 1.2, loop: 'once', pauseEnd: 0 });
            if (!ambWalkerStep(this.walker, dt, now)) { this.walker = null; this.state = 'idle'; }
            return;
          }
          if (u !== this.u) { this.u = u; this.state = u ? 'goto' : 'back'; this.walker = null; this.pauseTill = 0; }
          if (this.state === 'idle') {
            g.position.set(kidWait[0], 0, kidWait[1]);
            g.rotation.y = Math.atan2(-kidWait[0], -kidWait[1]);
            ambZeroPose(refs); ambPoseIdle(refs, now, this.phase);
            refs.pelvis.position.y = refs.hipY + 0.035 * Math.abs(Math.sin(now / 420 + this.phase)); // eager bounce
            return;
          }
          if (this.state === 'back') { if (goTo(kidWait, 1.1, false)) this.state = 'idle'; return; }
          const r = Math.min(Math.max(u.fp.w, u.fp.d) / 2 + 1.1, 5);
          if (this.state === 'goto') {
            const a = Math.atan2(g.position.z - u.baseZ, g.position.x - u.baseX);
            if (goTo([u.baseX + Math.cos(a) * r, u.baseZ + Math.sin(a) * r], 2.4, true)) { this.state = 'play'; this.orbit = a; }
            return;
          }
          // play: orbit the item, sometimes stop and look at it
          if (this.pauseTill) {
            if (now < this.pauseTill) {
              g.rotation.y = Math.atan2(u.baseX - g.position.x, u.baseZ - g.position.z);
              ambZeroPose(refs); ambPoseIdle(refs, now, this.phase);
              refs.pelvis.position.y = refs.hipY + 0.05 * Math.abs(Math.sin(now / 170));
              return;
            }
            this.pauseTill = 0;
          }
          if (Math.random() < dt * 0.10) { this.pauseTill = now + 1300 + Math.random() * 900; return; }
          this.orbit += dt * 2.3 / r;
          const px = u.baseX + Math.cos(this.orbit) * r, pz = u.baseZ + Math.sin(this.orbit) * r;
          g.rotation.y = Math.atan2(px - g.position.x, pz - g.position.z);
          g.position.set(px, 0, pz);
          ambPoseWalk(refs, this.orbit * r * 2.6, true);
        }
      });
      // dog walker strolling the far sidewalk with a visible leash connecting hand to collar
      const dw = ambPerson(rnd, { top: '#6b8f71' });
      const dog = ambDog(rnd);
      const leashMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, 1, 5),
        ambMat('#5c3d28', { rough: 0.85 })
      );
      leashMesh.castShadow = false;
      root.add(dw.group, dog.group, leashMesh);
      const dwPath = [[-L / 2 - 14, swFar], [L / 2 + 14, swFar]];
      ambScript(dw, [
        { type: 'walk', path: dwPath, speed: 0.98 },
        { type: 'wait', dur: 3500 },
        { type: 'walk', path: [dwPath[1], dwPath[0]], speed: 0.98 },
        { type: 'wait', dur: 4500 },
      ]);
      const leashUp = new THREE.Vector3(0, 1, 0), leashA = new THREE.Vector3(), leashB = new THREE.Vector3(), leashDir = new THREE.Vector3();
      AMBIENT.push({
        kind: 'dog-walker',
        update(now) {
          const dx = Math.sin(dw.group.rotation.y), dz = Math.cos(dw.group.rotation.y);
          dog.group.position.set(
            dw.group.position.x + dx * 0.72 - dz * 0.42, 0,
            dw.group.position.z + dz * 0.72 + dx * 0.42
          );
          dog.group.rotation.y = dw.group.rotation.y;
          dog.refs.legs.forEach((l, i) => { l.rotation.x = 0.55 * Math.sin(now / 125 + i * Math.PI); });
          dog.refs.tail.rotation.z = 0.55 * Math.sin(now / 150);
          // Connect walker's right hand to dog's collar dynamically
          leashA.set(dw.group.position.x - dz * 0.24 + dx * 0.12, 0.92, dw.group.position.z + dx * 0.24 + dz * 0.12);
          leashB.set(dog.group.position.x + dx * 0.22, 0.40, dog.group.position.z + dz * 0.22);
          leashDir.subVectors(leashB, leashA);
          const len = Math.max(0.05, leashDir.length());
          leashMesh.position.copy(leashA).add(leashB).multiplyScalar(0.5);
          leashMesh.scale.set(1, len, 1);
          leashMesh.quaternion.setFromUnitVectors(leashUp, leashDir.normalize());
        }
      });

      // Purposeful neighborhood residents: exit real building doors -> cross marked zebra crossings -> visit park -> return home!
      const sMeta = root.userData?.streetMeta || {};
      const crossings = Array.isArray(sMeta.crossings) ? sMeta.crossings : [];
      const doors = Array.isArray(sMeta.doors) ? sMeta.doors : [];
      const roadRing = sMeta.ring || { x0: -(cx + 11 + 3.2 + rw / 2), x1: cx + 24 + 3.2 + rw / 2, z0: -roadN, z1: roadN, laneOff: 1.75 };

      // 2-way right-hand traffic mix: sedan eastbound + municipal bus westbound on South road (approaching South zebra crossing!), plus van & second sedan on far roads
      ambMovingCar(root, rnd, roadRing, 1, 6.2, 0, 'sedan', crossings, 0.27);
      ambMovingCar(root, rnd, roadRing, -1, 5.2, 3, 'bus', crossings, 0.30);
      ambMovingCar(root, rnd, roadRing, 1, 5.6, 1, 'van', crossings, 0.38);
      ambMovingCar(root, rnd, roadRing, -1, 6.4, 1, 'sedan', crossings, 0.32);

      // Spawn 3 purposeful doorway-to-park crossing residents (registering in ACTIVE_CROSSERS so vehicles yield & stop!)
      const residentColors = [
        { top: '#c7644b', bot: '#2f3d4c' },
        { top: '#437c90', bot: '#3c4048' },
        { top: '#d29c46', bot: '#2a3542' }
      ];
      for (let ri = 0; ri < Math.min(3, Math.max(1, crossings.length)); ri++) {
        const zc = crossings[ri % crossings.length];
        if (!zc) continue;
        // Pick closest building doorway to this crossing
        let door = doors.length ? doors[0] : null;
        let bestD = Infinity;
        for (const d of doors) {
          const dist = Math.hypot(d.outX - zc.x, d.outZ - zc.z);
          if (dist < bestD) { bestD = dist; door = d; }
        }
        const res = ambPerson(rnd, residentColors[ri % residentColors.length]);
        root.add(res.group);
        const outerPt = zc.axis === 'x' ? [zc.x + (ri - 1) * 0.65, zc.sideOut] : [zc.sideOut, zc.z + (ri - 1) * 0.65];
        const innerPt = zc.axis === 'x' ? [zc.x + (ri - 1) * 0.65, zc.sideIn] : [zc.sideIn, zc.z + (ri - 1) * 0.65];
        const parkSpot = zc.axis === 'x'
          ? [zc.x + (ri % 2 === 0 ? 5.5 : -5.5), zc.sideIn + (zc.z < 0 ? 3.2 : -3.2)]
          : [zc.sideIn + (zc.x < 0 ? 3.2 : -3.2), zc.z + (ri % 2 === 0 ? 5.0 : -5.0)];
        const doorStart = door ? [door.x, door.z] : outerPt;
        const doorOut = door ? [door.outX, door.outZ] : outerPt;
        const crosserRec = { x: outerPt[0], z: outerPt[1], active: false };
        ACTIVE_CROSSERS.push(crosserRec);
        const speed = 1.18 + ri * 0.1;
        const script = ambScript(res, [
          { type: 'walk', path: [doorStart, doorOut, outerPt], speed },
          { type: 'wait', dur: 1100 + ri * 400 }, // brief look-both-ways pause at curb
          { type: 'walk', path: [outerPt, innerPt], speed: speed * 1.12, crossing: true },
          { type: 'walk', path: [innerPt, parkSpot], speed },
          { type: 'wait', dur: 3800 + ri * 1200, pose: 'idle' },
          { type: 'walk', path: [parkSpot, innerPt], speed },
          { type: 'wait', dur: 900 },
          { type: 'walk', path: [innerPt, outerPt], speed: speed * 1.12, crossing: true },
          { type: 'walk', path: [outerPt, doorOut, doorStart], speed },
          { type: 'wait', dur: 2600 + ri * 900, pose: 'idle' }
        ]);
        // Start resident #1 already approaching the crossing so crossing & yielding happen right away!
        if (ri === 0) { script.si = 2; res.group.position.set(outerPt[0], 0, outerPt[1]); }
        AMBIENT.push({
          kind: 'crosser-tracker',
          update() {
            const st = script.steps[script.si];
            crosserRec.x = res.group.position.x;
            crosserRec.z = res.group.position.z;
            crosserRec.active = !!(st && st.crossing);
          }
        });
      }

      // Park caretaker watering flowers beside an organic flowerbed (with watering can + shimmering water stream!)
      {
        const bed = (sMeta.flowerbeds && sMeta.flowerbeds[0]) || { x: -cx - 7.5, z: cz + 6.8 };
        const gard = ambPerson(rnd, { top: '#5d8a66', bot: '#5a4a3a' });
        const can = new THREE.Group();
        const canMat = ambMat('#3d7d6e', { rough: 0.45 });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.24, 10), canMat);
        const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.028, 0.26, 6), canMat);
        spout.position.set(0, 0.04, 0.18); spout.rotation.x = 1.05;
        const stream = new THREE.Mesh(
          new THREE.ConeGeometry(0.075, 0.48, 8, 1, true),
          new THREE.MeshBasicMaterial({ color: '#8ad4f5', transparent: true, opacity: 0.52, side: THREE.DoubleSide, depthWrite: false })
        );
        stream.position.set(0, -0.14, 0.34); stream.rotation.x = 0.22;
        can.add(body, spout, stream);
        can.position.set(0.04, -0.26, 0.10);
        gard.refs.elR.add(can);
        root.add(gard.group);
        const spots = [
          [bed.x - 1.9, bed.z + 0.5],
          [bed.x + 0.2, bed.z + 1.65],
          [bed.x + 1.85, bed.z - 0.3]
        ];
        const gActor = { kind: 'gardener', watering: true, si: 0, t: 0, person: gard };
        gard.group.position.set(spots[0][0], 0, spots[0][1]);
        STREET_CARE.push(gActor);
        gActor.update = (now, dt) => {
          gActor.t += dt;
          const r = gard.refs;
          ambZeroPose(r);
          const cur = spots[gActor.si % spots.length];
          const nxt = spots[(gActor.si + 1) % spots.length];
          if (gActor.t < 5.5) {
            // Pouring water gently over the flowers
            gActor.watering = true;
            gard.group.position.set(cur[0], 0, cur[1]);
            gard.group.rotation.y = Math.atan2(bed.x - cur[0], bed.z - cur[1]);
            r.torso.rotation.x = 0.28 + 0.05 * Math.sin(now / 550);
            r.shR.rotation.x = -0.95 + 0.12 * Math.sin(now / 420);
            r.elR.rotation.x = -0.35;
            r.shL.rotation.x = -0.35;
            r.head.rotation.x = 0.25;
            can.rotation.x = 0.55 + 0.12 * Math.sin(now / 420);
            stream.visible = true;
            stream.scale.setScalar(0.92 + 0.14 * Math.sin(now / 120));
          } else if (gActor.t < 8.0) {
            // Stepping smoothly to the next patch around the flowerbed
            gActor.watering = false;
            stream.visible = false;
            can.rotation.x = 0;
            const q = (gActor.t - 5.5) / 2.5;
            const eq = q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2;
            const px = THREE.MathUtils.lerp(cur[0], nxt[0], eq);
            const pz = THREE.MathUtils.lerp(cur[1], nxt[1], eq);
            gard.group.position.set(px, 0, pz);
            gard.group.rotation.y = Math.atan2(nxt[0] - cur[0], nxt[1] - cur[1]);
            ambPoseWalk(r, q * 8.5, false);
            r.shR.rotation.x = -0.25; r.elR.rotation.x = -0.15;
          } else {
            gActor.si = (gActor.si + 1) % spots.length;
            gActor.t = 0;
          }
        };
        AMBIENT.push(gActor);
      }

      // delivery person: outer sidewalk -> real building entrance -> back (never jaywalking in traffic!)
      const del = ambPerson(rnd, { top: '#c5cbd3', bot: '#22223b' });
      const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.22), ambMat('#a6794e'));
      parcel.position.set(0.24, 1.15, 0.12); del.group.add(parcel);
      del.refs.shR.rotation.x = -1.15; del.refs.elR.rotation.x = -0.35; // carries parcel
      root.add(del.group);
      const southDoor = doors.find((d) => d.z > roadN + 3) || { x: -(L / 2 + 5), z: roadN + 6.6, outX: -(L / 2 + 5), outZ: roadN + 5.0 };
      ambScript(del, [
        { type: 'walk', path: [[southDoor.outX - 12, southDoor.outZ], [southDoor.outX, southDoor.outZ], [southDoor.x, southDoor.z]], speed: 1.2 },
        { type: 'wait', dur: 3500 },
        { type: 'walk', path: [[southDoor.x, southDoor.z], [southDoor.outX, southDoor.outZ], [southDoor.outX + 14, southDoor.outZ]], speed: 1.2 },
        { type: 'wait', dur: 7500, pose: 'idle' },
      ]);
      const ring = roadRing;
      // spectator pair at the far fence watching the court
      const sp1 = ambPerson(rnd, {}), sp2 = ambPerson(rnd, {});
      sp1.group.position.set(-3, 0, -W / 2 - 1.1); sp1.group.rotation.y = Math.PI;
      sp2.group.position.set(-2.3, 0, -W / 2 - 1.0); sp2.group.rotation.y = Math.PI - 0.3;
      root.add(sp1.group, sp2.group);
      ambScript(sp1, [{ type: 'pose', pose: 'idle' }]);
      ambScript(sp2, [{ type: 'pose', pose: 'idle' }]);
      // person on a phone standing cleanly on the outer sidewalk beside a building entrance
      const ph = ambPerson(rnd, { top: '#845ec2' });
      ph.group.position.set(southDoor.outX + 2.4, 0, southDoor.outZ + 0.35); ph.group.rotation.y = Math.PI;
      root.add(ph.group);
      AMBIENT.push({
        person: ph, update(now) {
          const r = ph.refs;
          ambZeroPose(r); ambPoseIdle(r, now, 3);
          r.head.rotation.x = 0.5;                       // looking down at the phone
          r.shR.rotation.x = -1.3; r.elR.rotation.x = -1.55; // hand up, holding it
        }
      });
      // two people chatting by a bicycle rack
      const rackX = 13.5, rackZ = swNear + 0.55;
      const rackM = surroundMat('#4a5058');
      for (let i = 0; i < 3; i++) {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.028, 8, 12, Math.PI), rackM);
        hoop.position.set(rackX + i * 0.9 - 0.9, 0.34, rackZ); root.add(hoop);
      }
      const t1 = ambPerson(rnd, {}), t2 = ambPerson(rnd, {});
      t1.group.position.set(rackX - 0.5, 0, rackZ - 0.9); t1.group.rotation.y = 0.9;
      t2.group.position.set(rackX + 0.4, 0, rackZ - 0.2); t2.group.rotation.y = -2.23;
      root.add(t1.group, t2.group);
      ambScript(t1, [{ type: 'pose', pose: 'talk' }]);
      ambScript(t2, [{ type: 'pose', pose: 'talk' }]);
      // a car that pulls in, parks, waits, and drives off
      ambParkingCar(root, rnd, ring);
      if (kind === 'suburb') {
        // ice-cream cart on the verge: seller behind, customer in front, swaying umbrella
        const cart = new THREE.Group(); cart.position.set(-4, 0, swNear + 1.0); cart.rotation.y = Math.PI; root.add(cart);
        surroundMesh(cart, new THREE.BoxGeometry(1.3, 0.85, 0.7), surroundMat('#f4f1de'), 0, 0.78, 0, true);
        surroundMesh(cart, new THREE.BoxGeometry(1.36, 0.07, 0.76), surroundMat('#d1495b'), 0, 1.22, 0, true);
        for (const wx of [-0.45, 0.45]) {
          const w = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 12), ambMat('#2b2b2b'));
          w.rotation.z = HPI; w.position.set(wx, 0.16, 0.37); cart.add(w);
        }
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.0, 8), ambMat('#8a8f96'));
        pole.position.set(0.2, 1.55, -0.05); cart.add(pole);
        const canG = new THREE.Group(); canG.position.set(0.2, 2.45, -0.05); cart.add(canG);
        const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.42, 10), ambMat('#e0a458'));
        canopy.position.y = -0.15; canG.add(canopy);
        canG.userData.surroundAnim = true;
        animateMesh(canG, { sway: true, amp: 0.05, period: 2600, phase: rnd() * 6 });
        const seller = ambPerson(rnd, { top: '#f4f1de', bot: '#22223b' });
        seller.group.position.set(-4, 0, swNear + 1.9); seller.group.rotation.y = Math.PI;
        const cust = ambPerson(rnd, {});
        cust.group.position.set(-4.4, 0, swNear + 0.2); cust.group.rotation.y = 0.4;
        root.add(seller.group, cust.group);
        ambScript(seller, [{ type: 'pose', pose: 'idle' }]);
        ambScript(cust, [{ type: 'pose', pose: 'talk' }]);
      }

      // extra pedestrians + cyclist + balcony resident + one more ring car
      {
        const extraWalkers = (typeof window !== 'undefined' && window.innerWidth <= 860) ? 1 : 3;
        for (let i = 0; i < extraWalkers; i++) {
          const p = ambPerson(rnd, {});
          root.add(p.group);
          const zz = i % 2 ? swNear : swFar;
          ambScript(p, [
            { type: 'walk', path: [[-L / 2 - 18 + i * 9, zz], [L / 2 + 18 - i * 7, zz]], speed: 1.0 + rnd() * 0.5 },
            { type: 'wait', dur: 3000 + i * 2500 },
            { type: 'walk', path: [[L / 2 + 18 - i * 7, zz], [-L / 2 - 18 + i * 9, zz]], speed: 1.0 + rnd() * 0.5 },
            { type: 'wait', dur: 4000 + i * 1500 },
          ]);
        }
        const cyc = ambCyclist(rnd); root.add(cyc.group);
        ambCyclistActor(cyc, [[ring.x0 - 1.5, ring.z0 - 2.4], [ring.x1 + 1.5, ring.z0 - 2.4]], { speed: 4.5, crossings });
        /* balcony resident — leans on a REAL balcony (floor + 3-side rail +
           doorway) hung on the first west side-block's park-facing (+x) wall.
           Second floor y≈5.7. No more roof-edge jumper. */
        const balc = ambPerson(rnd, {});
        const sideN0 = Math.max(2, Math.floor((2 * (cz + 12)) / 22));
        const bz0 = -(cz + 12) + (0.5 / sideN0) * 2 * (cz + 12);
        const bx = -(L / 2 + 3 + 11 + 3 + rw + 3.5 + 5.5), faceX = bx + 4.55, by = 5.72;
        surroundMesh(root, new THREE.BoxGeometry(1.05, 0.12, 2.2), surroundMat('#6a7076'), faceX + 0.5, by - 0.06, bz0, true);
        surroundMesh(root, new THREE.BoxGeometry(0.05, 0.85, 2.2), surroundMat('#39424c'), faceX + 1.02, by + 0.45, bz0, true);
        surroundMesh(root, new THREE.BoxGeometry(1.0, 0.85, 0.05), surroundMat('#39424c'), faceX + 0.52, by + 0.45, bz0 - 1.08, true);
        surroundMesh(root, new THREE.BoxGeometry(1.0, 0.85, 0.05), surroundMat('#39424c'), faceX + 0.52, by + 0.45, bz0 + 1.08, true);
        surroundMesh(root, new THREE.BoxGeometry(0.1, 2.0, 0.9), surroundMat('#232a31'), faceX + 0.04, by + 1.0, bz0 + 0.6, true);
        balc.group.position.set(faceX + 0.5, by + 0.02, bz0 - 0.2); balc.group.rotation.y = Math.PI / 2;
        balc.refs.torso.rotation.x = 0.4; balc.refs.shL.rotation.x = -1.0; balc.refs.shR.rotation.x = -1.0;
        balc.refs.elL.rotation.x = -0.9; balc.refs.elR.rotation.x = -0.9;
        root.add(balc.group);
        ambScript(balc, [{ type: 'pose', pose: 'idle' }]);
        // café tables + umbrellas beside the pond pavilion, swaying in the wind
        const pavX = L / 2 + 3 + 13, pavZ = -9.5;
        for (const [ux, uz] of [[pavX - 5, pavZ - 0.5], [pavX + 5.2, pavZ - 0.3]]) {
          surroundMesh(root, new THREE.CylinderGeometry(0.03, 0.03, 2.1, 8), ambMat('#7c828a'), ux, 1.05, uz, true);
          const canG = new THREE.Group(); canG.position.set(ux, 2.12, uz); root.add(canG);
          const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.34, 8), ambMat('#d1495b'));
          canG.add(canopy);
          canG.userData.surroundAnim = true;
          animateMesh(canG, { sway: true, amp: 0.06, period: 2400 + rnd() * 1200, phase: rnd() * 6 });
          surroundMesh(root, new THREE.CylinderGeometry(0.42, 0.42, 0.05, 10), surroundMat('#d9d2c5'), ux, 0.74, uz, true);
          surroundMesh(root, new THREE.CylinderGeometry(0.05, 0.05, 0.74, 8), surroundMat('#8a8f96'), ux, 0.37, uz, true);
        }
      }
    } else if (kind === 'village') {
      // slow elder + dog along the road shoulder, cyclist, gardener near a house
      const el = ambPerson(rnd, { top: '#8a7a5c', bot: '#4a4e69' });
      const dog = ambDog(rnd);
      root.add(el.group, dog.group);
      const roadX = -(L / 2 + 3 + 11 + 3 + 2.25); // west ring-road centreline
      ambScript(el, [
        { type: 'walk', path: [[roadX, -23], [roadX, 22]], speed: 0.75 },
        { type: 'wait', dur: 6000 },
        { type: 'walk', path: [[roadX, 22], [roadX, -23]], speed: 0.75 },
        { type: 'wait', dur: 9000 },
      ]);
      AMBIENT.push({
        update(now) {
          const dx = Math.sin(el.group.rotation.y), dz = Math.cos(el.group.rotation.y);
          dog.group.position.set(el.group.position.x - dx * 0.7 + dz * 0.5, 0, el.group.position.z - dz * 0.7 - dx * 0.5);
          dog.group.rotation.y = el.group.rotation.y;
          dog.refs.legs.forEach((l, i) => { l.rotation.x = 0.5 * Math.sin(now / 150 + i * Math.PI); });
          dog.refs.tail.rotation.z = 0.4 * Math.sin(now / 170);
        }
      });
      const cyc = ambCyclist(rnd); root.add(cyc.group);
      ambCyclistActor(cyc, [[roadX - 1.2, -23], [roadX - 1.2, 22]], { speed: 3.6 });
      const gard = ambPerson(rnd, { top: '#6b8f71', bot: '#7f5539' });
      gard.group.position.set(-(L / 2 + 5), 0, cz + 18.3); gard.group.rotation.y = 0.6;
      root.add(gard.group);
      ambScript(gard, [{ type: 'pose', pose: 'idle' }]);
    } else {
      // field: jogger loop + a walking pair on the dirt path, stronger wind
      const jog = ambPerson(rnd, { top: '#ef6f6c', bot: '#22223b' });
      root.add(jog.group);
      const jr = Math.max(L, W) / 2 + 9;
      ambScript(jog, [
        { type: 'run', path: [[-jr, clearZ + 7], [0, clearZ + 8.5], [jr, clearZ + 7], [jr, -clearZ - 7], [0, -clearZ - 8.5], [-jr, -clearZ - 7], [-jr, clearZ + 7]], speed: 2.6 },
        { type: 'wait', dur: 12000 },
      ]);
      const w1 = ambPerson(rnd, {}), w2 = ambPerson(rnd, {});
      root.add(w1.group, w2.group);
      const wp = [[-cx - 9, cz + 8], [cx + 15, cz + 8]];
      ambScript(w1, [
        { type: 'walk', path: wp, speed: 0.9 },
        { type: 'walk', path: [wp[1], wp[0]], speed: 0.9 },
      ]);
      ambScript(w2, [
        { type: 'walk', path: wp.map(([x, z]) => [x - 0.8, z + 0.5]), speed: 0.9 },
        { type: 'walk', path: wp.map(([x, z]) => [x - 0.8, z + 0.5]).reverse(), speed: 0.9 },
      ]);
    }
    /* ── court-side life — closest to the equipment (all surroundings) ── */
    // a player arrives through the gate area, catches breath, runs small drills
    const gateX = 1.5;
    const px0 = gateX + 1.2, pz0 = W / 2 - 1.6;
    const player = ambPerson(rnd, { top: '#ef6f6c', bot: '#22223b' });
    root.add(player.group);
    ambScript(player, [
      { type: 'walk', path: [[-L / 2 - 20, swNear], [gateX, swNear]], speed: 1.3 },
      { type: 'run', path: [[gateX, swNear], [px0, W / 2 + 1.4], [px0, pz0]], speed: 2.5 },
      { type: 'wait', dur: 14000 },
      { type: 'run', path: [[px0, pz0], [px0 - 3, pz0 - 3], [px0 - 6, pz0], [px0 - 3, pz0 + 2], [px0, pz0]], speed: 2.2 },
      { type: 'wait', dur: 18000 },
      { type: 'loop', back: 2 },
    ]);
    // someone resting on a bench near the court with a water bottle
    ambBench(root, -5.5, W / 2 + 3.4, Math.PI);
    const sitter = ambPerson(rnd, { top: '#2a9d8f' });
    sitter.group.position.set(-5.5, 0, W / 2 + 3.42); sitter.group.rotation.y = Math.PI;
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 8), ambMat('#4a6fa5'));
    bottle.position.set(0.02, -0.27, 0.03);
    sitter.refs.elR.add(bottle);
    root.add(sitter.group);
    AMBIENT.push({
      person: sitter, update(now) {
        const r = sitter.refs;
        ambZeroPose(r); ambPoseSit(r);
        const c = (now % 16000) / 16000;
        if (c > 0.9) { // lifts the bottle for a drink
          r.shR.rotation.x = -2.05; r.elR.rotation.x = -2.3; r.head.rotation.x = -0.22;
        } else {
          r.shR.rotation.x = -0.85; r.elR.rotation.x = -1.45; // bottle resting on the lap
          r.head.rotation.y = 0.3 * Math.sin(now / 3800);
        }
      }
    });
    // a stray ball near the boundary rolls a little every so often, then rests
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), ambMat('#e0a458'));
    const bx0 = -8, bz0 = W / 2 + 0.7;
    ball.position.set(bx0, 0.11, bz0); ball.castShadow = true; root.add(ball);
    AMBIENT.push({
      group: ball, tx: bx0, tz: bz0, rollUntil: 0, next: 9000 + rnd() * 15000, vx: 0, vz: 0,
      update(now, dt) {
        if (now < this.next) return;
        if (now > this.rollUntil) {
          const a = rnd() * TAU;
          this.tx = bx0 + Math.cos(a) * 2.6; this.tz = bz0 + Math.sin(a) * 1.0;
          const d = Math.max(0.4, Math.hypot(this.tx - ball.position.x, this.tz - ball.position.z));
          const v = Math.min(1.0, d * 0.8);
          this.vx = (this.tx - ball.position.x) / d * v; this.vz = (this.tz - ball.position.z) / d * v;
          this.rollUntil = now + d / v * 1000;
          return;
        }
        ball.position.x += this.vx * dt; ball.position.z += this.vz * dt;
        ball.rotation.x += this.vz * dt / 0.11; ball.rotation.z -= this.vx * dt / 0.11;
        if (Math.hypot(this.tx - ball.position.x, this.tz - ball.position.z) < 0.15) this.next = now + 20000 + Math.random() * 30000;
      }
    });
    // two squirrels scurrying between real park trees, collecting acorns & climbing trunks
    const wt = Array.isArray(root?.userData?.windTrees) ? root.userData.windTrees : [];
    const parkTrees = wt.filter((t) => t && Math.abs(t.z) < W / 2 + 24 && Math.hypot(t.x, t.z) > Math.min(L, W) * 0.45);
    const leftTrees = parkTrees.filter((t) => t.x < 0).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, 4);
    const rightTrees = parkTrees.filter((t) => t.x >= 0).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, 4);
    const sqGroups = [
      { coat: '#b55628', trees: leftTrees.length ? leftTrees : parkTrees.slice(0, 4) },
      { coat: '#8a4626', trees: rightTrees.length ? rightTrees : parkTrees.slice(-4) },
    ];
    for (const sc of sqGroups) {
      if (!sc.trees.length) continue;
      const sq = ambSquirrel(sc.coat);
      root.add(sq.group);
      ambSquirrelActor(sq, sc.trees, rnd);
    }
  }

  function updateAmbient(now, dt) {
    for (const a of AMBIENT) {
      try { a.update(now, dt); } catch (_) { }
    }
    const wt = surroundGroup?.userData?.windTrees;
    if (wt && wt.length) {
      const t = now * 0.001;
      for (let i = 0; i < wt.length; i++) {
        const w = wt[i];
        const wf = windAt(w.x || 0, w.z || 0, t);
        const ph = t * w.speed + w.phase;
        const swayZ = (wf.vx * 0.55 + Math.sin(ph) * 0.45 * wf.strength) * w.amp;
        const swayX = (wf.vz * 0.55 + Math.cos(ph * 0.81 + 0.4) * 0.35 * wf.strength) * w.amp;
        w.g.rotation.z = w.baseRz + swayZ;
        w.g.rotation.x = w.baseRx + swayX;
      }
    }
  }

  function planSeedFor(cfg) {
    const c = cfg || state.config || {};
    return derivePlanSeed({
      sport: c.sport || 'open_park',
      l: num0(c.dims, 'l', 20),
      w: num0(c.dims, 'w', 12),
      surface: c.surface || '',
      items: Array.isArray(c.equipment) ? c.equipment : [],
      variant: c.layoutVariant || 0
    });
  }

  // Illustrative context in metres. One layout drives paving, planting and life.
  // It deliberately does not claim to reconstruct a surveyed location.
  function buildSurroundings(kind, L, W, seed, entryAnchors = null) {
    ground.visible = false;
    return buildBoundedPark(kind, L, W, surroundNight, seed, entryAnchors);
  }

  let envKey = '';
  function updateEnvironment(L, W, seed, entryAnchors = null) {
    const parkSeed = Number.isFinite(seed) ? (seed >>> 0) : planSeedFor(state.config);
    const isParkSport = state.config?.sport === 'open_park';
    const eaKey = entryAnchors ? `${Math.round(entryAnchors.southX || 0)},${Math.round(entryAnchors.northX || 0)}` : '';
    const key = state.surround + '|' + L + '|' + W + '|' + parkSeed + '|' + (isParkSport ? 'p' : 'c') + '|' + eaKey;
    if (surroundGroup && envKey === key) return;
    envKey = key;
    while (apronGroup.children.length) {
      const part = apronGroup.children.pop();
      part.geometry.dispose();
    }
    if (isParkSport) {
      // Seamless organic meadow underlay flush below outer/inner lawn edges — zero dashed rectangular seam!
      const meadowGeo = new THREE.PlaneGeometry(L + 4, W + 4);
      meadowGeo.rotateX(-HPI);
      applyPlanarWorldUV(meadowGeo, 9);
      const meadowMat = new THREE.MeshStandardMaterial({
        color: '#ffffff', map: organicLawnTexture(), roughness: 0.94, metalness: 0
      });
      const meadow = new THREE.Mesh(meadowGeo, meadowMat);
      meadow.position.y = -0.022;
      meadow.receiveShadow = true;
      apronGroup.add(meadow);
    } else {
      const gap = 2.5;
      const parts = [
        [L + gap * 2, 0.04, gap, 0, 0, -(W + gap) / 2],
        [L + gap * 2, 0.04, gap, 0, 0, (W + gap) / 2],
        [gap, 0.04, W, -(L + gap) / 2, 0, 0],
        [gap, 0.04, W, (L + gap) / 2, 0, 0]
      ];
      parts.forEach(([sx, sy, sz, x, y, z]) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.10, sz), apronMat);
        const sy2 = 0.10;
        mesh.position.set(x, y - sy2 / 2 - 0.03, z); mesh.receiveShadow = true; apronGroup.add(mesh);
      });
    }
    if (surroundGroup) {
      environment.remove(surroundGroup);
      isolateMaterials(surroundGroup);
      queueFade(surroundGroup, false);
      pendingDispose.push(surroundGroup);
    }
    AMBIENT.length = 0;
    ACTIVE_CROSSERS.length = 0;
    STREET_VEHICLES.length = 0;
    STREET_CARE.length = 0;
    surroundNight.length = 0;
    for (let i = ANIMATED.length - 1; i >= 0; i--) {
      if (ANIMATED[i].userData && ANIMATED[i].userData.surroundAnim) ANIMATED.splice(i, 1);
    }
    const envKind = surroundKinds.has(state.surround) ? state.surround : 'suburb';
    surroundGroup = buildSurroundings(envKind, L, W, parkSeed, entryAnchors);
    if (isParkSport) surroundGroup.position.y = -0.068;
    populateAmbient(surroundGroup, envKind, L, W, mulberry32((parkSeed ^ 0x51a7) >>> 0));
    environment.add(surroundGroup);
    collectFade(surroundGroup, true);
  }

  /* content group (mesh objects) + separate dim overlay + shadow ground */
  let group = new THREE.Group();
  group.name = 'sports-scene';
  let buildTarget = group;
  const PROPS = new THREE.Group();
  PROPS.name = 'sports-props';
  const FX = new THREE.Group();
  FX.name = 'sports-fx';
  const dimsGroup = new THREE.Group();
  dimsGroup.name = 'sports-dims';
  dimsGroup.visible = false;
  scene.add(group, PROPS, FX, dimsGroup);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.5, 1500);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.11;
  controls.minPolarAngle = 0.35;
  controls.maxPolarAngle = 1.555;

  /* ── visible selection gizmo ── */
  const selectRingGroup = new THREE.Group();
  selectRingGroup.name = 'sports-gizmo';
  selectRingGroup.visible = false;
  const gizmo = selectRingGroup;
  const gizmoGround = new THREE.Group();
  gizmoGround.userData.gizmo = null;
  gizmo.add(gizmoGround);
  const gizmoMaterials = [];
  const gizmoMat = (color, opacity = 0.9) => {
    const m = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color), side: THREE.DoubleSide, transparent: true,
      opacity, depthTest: false
    });
    gizmoMaterials.push({ material: m, color: new THREE.Color(color) });
    return m;
  };
  const markGizmo = (obj, mode) => {
    obj.renderOrder = 999;
    obj.userData = { ...(obj.userData || {}), gizmo: mode };
    obj.traverse?.((child) => {
      child.renderOrder = 999;
      child.userData = { ...(child.userData || {}), gizmo: mode };
    });
    return obj;
  };
  /* invisible fattened raycast target: the 3 cm handles look right but are
     miserable to hit — every handle gets a ~3× bigger invisible proxy so
     grabbing feels effortless instead of pixel-hunting */
  const hitProxyMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const hitProxy = (geo) => new THREE.Mesh(geo, hitProxyMat);
  const makeArrow = (axis, sign, color, mode) => {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 8), gizmoMat(color));
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 12), gizmoMat(color));
    const offset = 0.75 * sign;
    const proxy = hitProxy(new THREE.CylinderGeometry(0.14, 0.14, 1.15, 6));
    if (axis === 'x') {
      shaft.rotation.z = HPI;
      cone.rotation.z = sign > 0 ? -HPI : HPI;
      shaft.position.x = 0.45 * sign;
      cone.position.x = offset;
      proxy.rotation.z = HPI;
      proxy.position.x = 0.5 * sign;
    } else {
      shaft.rotation.x = sign > 0 ? HPI : -HPI;
      cone.rotation.x = sign > 0 ? HPI : -HPI;
      shaft.position.z = 0.45 * sign;
      cone.position.z = offset;
      proxy.rotation.x = sign > 0 ? HPI : -HPI;
      proxy.position.z = 0.5 * sign;
    }
    g.add(shaft, cone, proxy);
    return markGizmo(g, mode);
  };
  const ringGeo = new THREE.RingGeometry(0.85, 0.95, 32);
  ringGeo.rotateX(-HPI);
  const ringMesh = markGizmo(new THREE.Mesh(ringGeo, gizmoMat('#38bdf8', 0.85)), 'rot');
  gizmo.add(ringMesh);
  const ringProxyGeo = new THREE.RingGeometry(0.72, 1.08, 32);
  ringProxyGeo.rotateX(-HPI);
  gizmo.add(markGizmo(hitProxy(ringProxyGeo), 'rot'));
  const arrowCone = markGizmo(new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.45, 16), gizmoMat('#38bdf8')), 'rot');
  arrowCone.rotation.x = HPI;
  arrowCone.position.set(0, 0.02, 1.15);
  const arrowStem = markGizmo(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.4), gizmoMat('#38bdf8')), 'rot');
  arrowStem.position.set(0, 0.02, 0.8);
  gizmo.add(arrowCone, arrowStem);
  const worldHandles = new THREE.Group();
  worldHandles.rotation.order = 'YXZ';
  gizmo.add(worldHandles);
  worldHandles.add(makeArrow('x', -1, '#ef4444', 'move-x'), makeArrow('x', 1, '#ef4444', 'move-x'));
  worldHandles.add(makeArrow('z', -1, '#3b82f6', 'move-z'), makeArrow('z', 1, '#3b82f6', 'move-z'));
  const elevHandle = new THREE.Group();
  const elevShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 8), gizmoMat('#22c55e'));
  elevShaft.position.y = 0.65;
  const elevTop = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), gizmoMat('#22c55e'));
  elevTop.position.y = 1.3;
  const elevProxy = hitProxy(new THREE.CylinderGeometry(0.17, 0.17, 1.6, 6));
  elevProxy.position.y = 0.7;
  elevHandle.add(elevShaft, elevTop, elevProxy);
  gizmo.add(markGizmo(elevHandle, 'elev'));
  const tiltXHandle = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.03, 8, 24, Math.PI / 2),
    gizmoMat('#f59e0b')
  );
  tiltXHandle.rotation.y = HPI;
  tiltXHandle.position.z = 0.65;
  const tiltXProxy = hitProxy(new THREE.TorusGeometry(0.55, 0.14, 6, 24, Math.PI / 2));
  tiltXProxy.rotation.y = HPI;
  tiltXProxy.position.z = 0.65;
  const tiltZHandle = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.03, 8, 24, Math.PI / 2),
    gizmoMat('#f59e0b')
  );
  tiltZHandle.position.x = 0.65;
  const tiltZProxy = hitProxy(new THREE.TorusGeometry(0.55, 0.14, 6, 24, Math.PI / 2));
  tiltZProxy.position.x = 0.65;
  gizmo.add(markGizmo(tiltXHandle, 'tilt-x'), markGizmo(tiltZHandle, 'tilt-z'),
    markGizmo(tiltXProxy, 'tilt-x'), markGizmo(tiltZProxy, 'tilt-z'));
  scene.add(gizmo);

  /* ── equipment drag-to-place state (active only with opts.onPinDrop) ── */
  const ray = new THREE.Raycaster();
  ray.camera = camera;                  // Sprite.raycast needs the camera, else it throws
  const ndc = new THREE.Vector2();
  const PIN_PAD = 3;                    // placement may exceed the field by 3 m
  let dragUnits = [];                   // per-unit drag records (see rebuild)
  let dragByUnit = new Map();
  let selectedUnit = null;
  let hoverUnit = null;
  let spaceHeld = false;
  const originalMaterials = new WeakMap();
  const drag = {
    on: false, started: false, unit: null, mode: 'move', ptr: null,
    startX: 0, startY: 0, startRot: 0, startElev: 0, startTiltX: 0, startTiltZ: 0,
    offX: 0, offZ: 0, startBaseX: 0, startBaseZ: 0, lastT: null,
    snap: { grid: true, rot: true }
  };
  /* hand-carried prop (the tennis racket): grab it, swing through balls */
  const propDrag = { on: false, root: null, ptr: null, started: false, sx: 0, sy: 0 };
  const guides = new THREE.Group();
  guides.name = 'sports-guides';
  scene.add(guides);

  /* ── floating HUD transform widget ── */
  const hudEl = document.createElement('div');
  hudEl.className = 'sp3d-hud';
  hudEl.style.display = 'none';
  hudEl.innerHTML =
    '<div class="sp3d-hud-hint">' + tr('hint') + '</div>' +
    '<span class="sp3d-hud-row">' +
    '<span class="sp3d-hud-coords"></span>' +
    '<span class="sp3d-hud-snaps">' +
    '<button class="sp3d-hud-btn" data-act="snap-grid" title="' + tr('gridSnap') + '">▦</button>' +
    '<button class="sp3d-hud-btn" data-act="snap-rot" title="' + tr('rotSnap') + '">∠</button>' +
    '</span>' +
    '</span>';
  el.appendChild(hudEl);
  const propHintEl = document.createElement('div');
  propHintEl.className = 'sp3d-prop-hint';
  propHintEl.textContent = tr('propHint');
  propHintEl.style.cssText = 'display:none;position:absolute;left:50%;bottom:10px;transform:translateX(-50%);padding:4px 9px;border-radius:999px;background:rgba(10,14,20,0.72);color:#dbeafe;font:600 11px system-ui,sans-serif;pointer-events:none;z-index:4;';
  el.appendChild(propHintEl);

  hudEl.addEventListener('click', (e) => {
    e.stopPropagation();
    const btn = e.target.closest('button');
    if (!btn || !selectedUnit) return;
    const act = btn.dataset.act;
    const u = selectedUnit;
    if (act === 'snap-grid') {
      drag.snap.grid = !drag.snap.grid;
      updateHud(u);
      return;
    } else if (act === 'snap-rot') {
      drag.snap.rot = !drag.snap.rot;
      updateHud(u);
      return;
    }
  });

  function selectUnit(u) {
    if (selectedUnit && selectedUnit !== u) restoreHighlight(selectedUnit);
    selectedUnit = u;
    refreshHighlights();
    propHintEl.style.display = 'none';
    if (!u) {
      selectRingGroup.visible = false;
      hudEl.style.display = 'none';
      propHintEl.style.display = propRoots.length ? 'block' : 'none';
      return;
    }
    selectRingGroup.position.set(u.baseX, u.elev || 0, u.baseZ);
    selectRingGroup.rotation.y = u.rotY || 0;
    worldHandles.rotation.y = -(u.rotY || 0);
    selectRingGroup.visible = true;
    updateGroundRefs(u);
    updateContactShadows(u);
    updateHud(u);
    hudEl.style.display = 'block';
    rebuildSafetyZones();
  }

  function deselect() {
    if (selectedUnit) restoreHighlight(selectedUnit);
    selectedUnit = null;
    refreshHighlights();
    selectRingGroup.visible = false;
    hudEl.style.display = 'none';
    rebuildSafetyZones();
  }

  function updateHud(u) {
    if (!hudEl || !u) return;
    const coords = hudEl.querySelector('.sp3d-hud-coords');
    if (coords) {
      const l = state.config.dims && +state.config.dims.l, w = state.config.dims && +state.config.dims.w;
      const L = Number.isFinite(l) && l > 0 ? l : 20, W = Number.isFinite(w) && w > 0 ? w : 12;
      const hx = +(u.baseX + L / 2).toFixed(1);
      const vz = +(u.baseZ + W / 2).toFixed(1);
      const deg = Math.round(((u.rotY || 0) * 180 / Math.PI) % 360);
      const normDeg = deg < 0 ? deg + 360 : deg;
      const tiltDeg = Math.round(((u.tiltX || 0) * 180 / Math.PI));
      const tiltZDeg = Math.round(((u.tiltZ || 0) * 180 / Math.PI));
      const alt = (+(u.elev || 0)).toFixed(1);
      coords.textContent = `X: ${hx}m  Z: ${vz}m  H: ${alt}m  yaw: ${normDeg}°  tiltX: ${tiltDeg}°  tiltZ: ${tiltZDeg}°`;
    }
    hudEl.querySelector('[data-act="snap-grid"]')?.classList.toggle('on', drag.snap.grid);
    hudEl.querySelector('[data-act="snap-rot"]')?.classList.toggle('on', drag.snap.rot);
  }

  /* ── toolbar overlay (own styles, sp3d- prefix, no external css) ── */
  const state = {
    config: config || {}, view: 'perspective', dims: false, fs: false, night: false,
    safetyZones: true, kids: true,
    surround: 'suburb', disposed: false, contextLost: false, qualityLevel: 0
  };
  /* ── EN 1176 safety-zone outlines + real-time SAT overlap & boundary check ── */
  const safetyGroup = new THREE.Group();
  safetyGroup.name = 'sports-en1176-zones';
  scene.add(safetyGroup);
  const enBadgeEl = document.createElement('div');
  enBadgeEl.className = 'sp3d-en-badge';
  enBadgeEl.style.display = 'none';
  el.appendChild(enBadgeEl);
  let lastEnStatus = { ok: true, overlaps: 0, outOfBounds: 0, count: 0 };

  function unitZoneDims(u) {
    const bw = Math.max(0.6, (u.modelDims && u.modelDims.w) || (u.fp && u.fp.w) || 1.5);
    const bd = Math.max(0.6, (u.modelDims && u.modelDims.d) || (u.fp && u.fp.d) || 1.2);
    // Standard EN 1176 falling-space buffer (+1.5m each side = +3.0m total), expanded if catalog zone_m2 is larger
    let sw = bw + 3.0;
    let sd = bd + 3.0;
    const zArea = parseFloat(String(u.zone || '').replace(',', '.').match(/\d+(?:\.\d+)?/)?.[0] || '0');
    if (Number.isFinite(zArea) && zArea > sw * sd) {
      const k = Math.sqrt(zArea / (sw * sd));
      sw *= k; sd *= k;
    }
    return { sw, sd, bw, bd };
  }
  function obbCorners(cx, cz, hw, hd, rotY) {
    const c = Math.cos(rotY || 0), s = Math.sin(rotY || 0);
    return [
      [cx + (-hw) * c + (-hd) * s, cz - (-hw) * s + (-hd) * c],
      [cx + (hw) * c + (-hd) * s, cz - (hw) * s + (-hd) * c],
      [cx + (hw) * c + (hd) * s, cz - (hw) * s + (hd) * c],
      [cx + (-hw) * c + (hd) * s, cz - (-hw) * s + (hd) * c]
    ];
  }
  function obbOverlap(a, b) {
    const axes = [];
    for (const poly of [a, b]) {
      for (let i = 0; i < 2; i++) {
        const dx = poly[i + 1][0] - poly[i][0], dz = poly[i + 1][1] - poly[i][1];
        const len = Math.hypot(dx, dz) || 1;
        axes.push([-dz / len, dx / len]);
      }
    }
    for (const [ax, az] of axes) {
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const p of a) { const v = p[0] * ax + p[1] * az; if (v < minA) minA = v; if (v > maxA) maxA = v; }
      for (const p of b) { const v = p[0] * ax + p[1] * az; if (v < minB) minB = v; if (v > maxB) maxB = v; }
      if (maxA <= minB + 0.04 || maxB <= minA + 0.04) return false;
    }
    return true;
  }
  function relaxUnpinnedAfterGlb() {
    if (!dragUnits.length) return;
    const sp = state.config?.sport;
    if (sp !== 'open_park' && sp !== 'street_workout') return;
    const L = num0(state.config?.dims, 'l', 20), W = num0(state.config?.dims, 'w', 12);
    const halfL = L / 2 - 0.15, halfW = W / 2 - 0.15;
    const getRec = (u) => {
      const { sw, sd } = unitZoneDims(u);
      const corners = obbCorners(u.baseX, u.baseZ, sw / 2, sd / 2, u.rotY || 0);
      const out = corners.some(([x, z]) => Math.abs(x) > halfL + 0.1 || Math.abs(z) > halfW + 0.1);
      return { u, sw, sd, corners, out };
    };
    const clampRec = (r) => {
      const c = Math.abs(Math.cos(r.u.rotY || 0)), s = Math.abs(Math.sin(r.u.rotY || 0));
      const extX = (r.sw * 0.5) * c + (r.sd * 0.5) * s;
      const extZ = (r.sw * 0.5) * s + (r.sd * 0.5) * c;
      const limX = Math.max(0, halfL - extX), limZ = Math.max(0, halfW - extZ);
      const nx = Math.max(-limX, Math.min(limX, r.u.baseX));
      const nz = Math.max(-limZ, Math.min(limZ, r.u.baseZ));
      if (nx !== r.u.baseX || nz !== r.u.baseZ) {
        applyTransform(r.u, nx, nz, r.u.elev, r.u.rotY, r.u.tiltX, r.u.tiltZ, false);
        r.corners = obbCorners(r.u.baseX, r.u.baseZ, r.sw / 2, r.sd / 2, r.u.rotY || 0);
        return true;
      }
      return false;
    };
    let recs = dragUnits.map(getRec);
    let needsFix = recs.some((r) => !r.u.pinned && r.out);
    for (let i = 0; !needsFix && i < recs.length; i++) {
      for (let j = i + 1; j < recs.length; j++) {
        if ((recs[i].u.pinned && recs[j].u.pinned)) continue;
        if (obbOverlap(recs[i].corners, recs[j].corners)) { needsFix = true; break; }
      }
    }
    if (!needsFix) return;
    for (let iter = 0; iter < 60; iter++) {
      let moved = false;
      for (const r of recs) if (!r.u.pinned && clampRec(r)) moved = true;
      for (let i = 0; i < recs.length; i++) {
        for (let j = i + 1; j < recs.length; j++) {
          const A = recs[i], B = recs[j];
          if (A.u.pinned && B.u.pinned) continue;
          if (!obbOverlap(A.corners, B.corners)) continue;
          const dx = A.u.baseX - B.u.baseX, dz = A.u.baseZ - B.u.baseZ;
          const dist = Math.hypot(dx, dz) || 0.01;
          const ux = dx / dist, uz = dz / dist;
          const step = 0.22;
          if (!A.u.pinned) {
            applyTransform(A.u, A.u.baseX + ux * step, A.u.baseZ + uz * step, A.u.elev, A.u.rotY, A.u.tiltX, A.u.tiltZ, false);
            clampRec(A);
            A.corners = obbCorners(A.u.baseX, A.u.baseZ, A.sw / 2, A.sd / 2, A.u.rotY || 0);
          }
          if (!B.u.pinned) {
            applyTransform(B.u, B.u.baseX - ux * step, B.u.baseZ - uz * step, B.u.elev, B.u.rotY, B.u.tiltX, B.u.tiltZ, false);
            clampRec(B);
            B.corners = obbCorners(B.u.baseX, B.u.baseZ, B.sw / 2, B.sd / 2, B.u.rotY || 0);
          }
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  function rebuildSafetyZones() {
    while (safetyGroup.children.length) disposeChild(safetyGroup.children.pop());
    if (!state.safetyZones || !dragUnits.length) {
      safetyGroup.visible = false;
      enBadgeEl.style.display = 'none';
      lastEnStatus = { ok: true, overlaps: 0, outOfBounds: 0, count: dragUnits.length };
      return;
    }
    safetyGroup.visible = true;
    const L = num0(state.config?.dims, 'l', 20), W = num0(state.config?.dims, 'w', 12);
    const halfL = L / 2 + 0.08, halfW = W / 2 + 0.08;
    const recs = dragUnits.map((u) => {
      const { sw, sd } = unitZoneDims(u);
      const corners = obbCorners(u.baseX, u.baseZ, sw / 2, sd / 2, u.rotY || 0);
      const out = corners.some(([x, z]) => Math.abs(x) > halfL || Math.abs(z) > halfW);
      return { u, sw, sd, corners, out, overlap: false };
    });
    let overlapPairs = 0;
    for (let i = 0; i < recs.length; i++) {
      for (let j = i + 1; j < recs.length; j++) {
        if (obbOverlap(recs[i].corners, recs[j].corners)) {
          recs[i].overlap = true;
          recs[j].overlap = true;
          overlapPairs++;
        }
      }
    }
    let outCount = 0;
    for (const r of recs) {
      if (r.out) outCount++;
      const warn = r.overlap || r.out;
      const isSel = selectedUnit === r.u;
      const col = warn ? '#f05e0e' : (isSel ? '#151515' : '#256c47');
      const g = new THREE.Group();
      g.position.set(r.u.baseX, 0.017, r.u.baseZ);
      g.rotation.y = r.u.rotY || 0;
      const fill = new THREE.Mesh(
        new THREE.PlaneGeometry(r.sw, r.sd),
        new THREE.MeshBasicMaterial({
          color: col, transparent: true,
          opacity: warn ? 0.16 : (isSel ? 0.10 : 0.055),
          depthWrite: false, side: THREE.DoubleSide
        })
      );
      fill.rotation.x = -HPI;
      const hw = r.sw / 2, hd = r.sd / 2;
      const pts = [
        new THREE.Vector3(-hw, 0.006, -hd),
        new THREE.Vector3(hw, 0.006, -hd),
        new THREE.Vector3(hw, 0.006, hd),
        new THREE.Vector3(-hw, 0.006, hd),
        new THREE.Vector3(-hw, 0.006, -hd)
      ];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(
        lineGeo,
        new THREE.LineDashedMaterial({
          color: col, transparent: true,
          opacity: warn ? 0.96 : (isSel ? 0.92 : 0.72),
          dashSize: 0.35, gapSize: 0.22, depthWrite: false
        })
      );
      line.computeLineDistances();
      g.add(fill, line);
      safetyGroup.add(g);
    }
    lastEnStatus = { ok: overlapPairs === 0 && outCount === 0, overlaps: overlapPairs, outOfBounds: outCount, count: recs.length };
    enBadgeEl.classList.toggle('is-warn', !lastEnStatus.ok);
    if (overlapPairs > 0) enBadgeEl.textContent = tr('enOverlap').replace('{n}', String(overlapPairs));
    else if (outCount > 0) enBadgeEl.textContent = tr('enOut').replace('{n}', String(outCount));
    else enBadgeEl.textContent = tr('enOk');
    enBadgeEl.style.display = 'inline-flex';
  }

  /* ── Interactive Playground Kids AI: articulated smooth kids that run to
     and genuinely play ON any placed playground/park/fitness equipment ── */
  const playKidsGroup = new THREE.Group();
  playKidsGroup.name = 'sports-play-kids';
  scene.add(playKidsGroup);
  const matchGroup = new THREE.Group();
  matchGroup.name = 'sports-match';
  scene.add(matchGroup);
  let activeMatch = null;
  let activeMatchKey = '';
  function syncSportMatch() {
    const sportKey = String(state.config?.sport || '').toLowerCase();
    const L = num0(state.config?.dims, 'l', 20);
    const W = num0(state.config?.dims, 'w', 12);
    const shouldRun = !!state.kids && MATCH_SPORTS.has(sportKey);
    const nextKey = shouldRun ? `${sportKey}|${L}|${W}` : '';
    if (nextKey === activeMatchKey) return;
    activeMatchKey = nextKey;
    while (matchGroup.children.length) matchGroup.remove(matchGroup.children[0]);
    activeMatch = null;
    if (shouldRun) {
      activeMatch = createSportMatch(sportKey, L, W);
      if (activeMatch && activeMatch.group) matchGroup.add(activeMatch.group);
    }
  }
  const PLAY_KIDS = [];
  const KID_OUTFITS = [
    { top: '#d46a4e', bot: '#394656', skin: '#f0c8a5', hair: '#4a3728', cap: '#e6dfd1', style: 'cap', scale: 0.63 },
    { top: '#4c758e', bot: '#4a4e58', skin: '#e4b792', hair: '#2b2118', cap: null, style: 'pigtails', scale: 0.59 },
    { top: '#d7a14a', bot: '#2f3d4c', skin: '#f4d3b6', hair: '#8d5b34', cap: null, style: 'ponytail', scale: 0.65 },
    { top: '#5d8368', bot: '#3d3f45', skin: '#c98d62', hair: '#1d1917', cap: '#3b434b', style: 'cap', scale: 0.61 },
    { top: '#9c5b7c', bot: '#364352', skin: '#ecc2a0', hair: '#5a3a22', cap: null, style: 'pigtails', scale: 0.60 }
  ];

  function makePlayKid(idx) {
    const o = KID_OUTFITS[idx % KID_OUTFITS.length];
    const s = o.scale;
    const mat = (c, rough = 0.78) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: rough, metalness: 0.02 });
    const skinM = mat(o.skin, 0.72);
    const topM = mat(o.top, 0.82);
    const botM = mat(o.bot, 0.85);
    const hairM = mat(o.hair, 0.88);
    const shoeM = mat('#2a2928', 0.72);
    const soleM = mat('#ece8df', 0.8);
    const cap = (r, len, m) => new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 8, 16), m);
    const sph = (r, m) => new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), m);

    const g = new THREE.Group();
    const refs = {};
    const hipY = 0.90 * s;
    const pelvis = new THREE.Group();
    pelvis.position.y = hipY;
    g.add(pelvis);
    refs.pelvis = pelvis;
    refs.hipY = hipY;

    // Smooth organic pelvis + tapered torso (zero blocky boxes)
    const hipMesh = sph(0.145 * s, botM);
    hipMesh.scale.set(1.08, 0.72, 0.85);
    pelvis.add(hipMesh);

    const torso = new THREE.Group();
    torso.position.y = 0.05 * s;
    pelvis.add(torso);
    refs.torso = torso;

    const chest = cap(0.142 * s, 0.28 * s, topM);
    chest.position.y = 0.27 * s;
    chest.scale.set(1.05, 1.0, 0.82);
    torso.add(chest);

    const shoulderBar = cap(0.088 * s, 0.22 * s, topM);
    shoulderBar.rotation.z = HPI;
    shoulderBar.position.y = 0.43 * s;
    torso.add(shoulderBar);

    // Head & expressive hair/cap
    const neck = new THREE.Group();
    neck.position.y = 0.54 * s;
    torso.add(neck);
    refs.head = neck;

    const neckCyl = cap(0.044 * s, 0.04 * s, skinM);
    neckCyl.position.y = 0.03 * s;
    neck.add(neckCyl);

    const head = sph(0.128 * s, skinM);
    head.position.y = 0.165 * s;
    head.scale.set(0.96, 1.04, 0.98);
    neck.add(head);

    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.135 * s, 20, 14, 0, TAU, 0, 1.68), hairM);
    hairCap.position.y = 0.18 * s;
    hairCap.rotation.x = -0.24;
    neck.add(hairCap);

    if (o.style === 'pigtails') {
      for (const sx of [-1, 1]) {
        const bun = sph(0.052 * s, hairM);
        bun.position.set(sx * 0.135 * s, 0.18 * s, -0.04 * s);
        neck.add(bun);
      }
    } else if (o.style === 'ponytail') {
      const tail = cap(0.042 * s, 0.13 * s, hairM);
      tail.position.set(0, 0.12 * s, -0.13 * s);
      tail.rotation.x = 0.55;
      neck.add(tail);
    } else if (o.cap) {
      const capM = mat(o.cap, 0.82);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.138 * s, 20, 12, 0, TAU, 0, 1.35), capM);
      dome.position.y = 0.195 * s;
      neck.add(dome);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.13 * s, 0.018 * s, 18, 1, false, -0.9, 1.8), capM);
      brim.position.set(0, 0.21 * s, 0.08 * s);
      brim.rotation.x = 0.14;
      neck.add(brim);
    }

    // Articulated smooth arms & legs
    for (const side of [-1, 1]) {
      const nm = side < 0 ? 'L' : 'R';
      const sh = new THREE.Group();
      sh.position.set(side * 0.195 * s, 0.43 * s, 0);
      torso.add(sh);
      const ua = cap(0.046 * s, 0.18 * s, topM);
      ua.position.y = -0.12 * s;
      sh.add(ua);
      const el = new THREE.Group();
      el.position.y = -0.25 * s;
      sh.add(el);
      const fa = cap(0.039 * s, 0.16 * s, skinM);
      fa.position.y = -0.10 * s;
      el.add(fa);
      const hand = sph(0.044 * s, skinM);
      hand.position.y = -0.22 * s;
      el.add(hand);
      refs['sh' + nm] = sh;
      refs['el' + nm] = el;

      const hip = new THREE.Group();
      hip.position.set(side * 0.095 * s, -0.02 * s, 0);
      pelvis.add(hip);
      const th = cap(0.064 * s, 0.26 * s, botM);
      th.position.y = -0.17 * s;
      hip.add(th);
      const kn = new THREE.Group();
      kn.position.y = -0.39 * s;
      hip.add(kn);
      const shin = cap(0.052 * s, 0.26 * s, botM);
      shin.position.y = -0.17 * s;
      kn.add(shin);
      const shoe = cap(0.046 * s, 0.095 * s, shoeM);
      shoe.rotation.x = HPI;
      shoe.position.set(0, -0.37 * s, 0.045 * s);
      kn.add(shoe);
      const sole = cap(0.044 * s, 0.095 * s, soleM);
      sole.rotation.x = HPI;
      sole.position.set(0, -0.395 * s, 0.045 * s);
      kn.add(sole);
      refs['hip' + nm] = hip;
      refs['knee' + nm] = kn;
    }

    g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    const shadow = contactShadow(0.62 * s / 0.62, 0.62 * s / 0.62);
    shadow.material = shadow.material.clone();
    shadow.material.opacity = 0.36;
    shadow.position.y = 0.013;
    return { group: g, shadow, refs, s };
  }

  function lerpAngle(a, b, t) {
    let d = ((b - a + Math.PI) % TAU) - Math.PI;
    if (d < -Math.PI) d += TAU;
    return a + d * t;
  }
  function unitLocalToWorld(u, lx, lz) {
    const c = Math.cos(u.rotY || 0), s = Math.sin(u.rotY || 0);
    return { x: u.baseX + lx * c + lz * s, z: u.baseZ - lx * s + lz * c };
  }
  function smooth01(a, b, x) {
    if (a === b) return x >= b ? 1 : 0;
    const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function findUnitRig(u) {
    if (!u || !u.targets) return null;
    for (const t of u.targets) {
      if (t && t.userData && (t.userData.swingPivots || t.userData.carouselDisc || t.userData.springBody || t.userData.trampMat || t.userData.seesawPlank)) return t;
    }
    return null;
  }
  function classifyPlayUnit(u) {
    const bw = Math.max(0.8, (u.modelDims && u.modelDims.w) || (u.fp && u.fp.w) || 1.8);
    const bh = Math.max(0.8, (u.modelDims && u.modelDims.h) || (u.fp && u.fp.h) || 1.8);
    const bd = Math.max(0.8, (u.modelDims && u.modelDims.d) || (u.fp && u.fp.d) || 1.5);
    const purp = String(u.purp || '').toLowerCase();
    const hay = `${purp} ${u.name || ''} ${u.id || ''}`.toLowerCase();
    const rig = findUnitRig(u);
    let mode = 'explore';
    if (purp === 'swings' || /swing|люлк/.test(hay)) mode = 'swing';
    else if (purp === 'trampolines' || purp === 'trampoline' || /tramp|трамп|батут/.test(hay)) mode = 'tramp';
    else if (purp === 'carousels' || /carousel|spinner|roundabout|въртел|махало/.test(hay)) mode = 'carousel';
    else if (rig?.userData?.seesawPlank || /seesaw|клатушк/.test(hay)) mode = 'seesaw';
    else if (purp === 'springers' || /spring|rocker|пружин/.test(hay)) mode = 'spring';
    else if (purp === 'climbers' || purp === 'rope' || purp === 'walls' || purp === 'balance' || (/climb|rope|wall|balance|катеруш|стена|мреж|баланс/.test(hay) && !/slide|multiplay|playhouse|пързалк|комбинир/.test(hay))) mode = 'climber';
    else if (purp === 'slides' || purp === 'multiplay' || purp === 'playhouses' || /slide|multiplay|playhouse|tower|пързалк|комбинир|къщичк/.test(hay)) mode = 'slide';
    else if (purp === 'fitness' || purp === 'street' || purp === 'parkour' || purp === 'trim' || /fitness|street|parkour|trim|workout|фитнес|стрийт|лост/.test(hay)) mode = 'workout';
    else if (bh >= 1.7 && !/bench|seat|table|bin|lamp|пейк|кош|мас/.test(hay)) mode = 'slide';
    const capMap = {
      swing: rig?.userData?.swingPivots?.length || 2,
      slide: 2, climber: 2, carousel: 3, spring: 1, seesaw: 2, tramp: 1, workout: 2, explore: 3
    };
    return { mode, bw, bh, bd, cap: capMap[mode] || 2, rig };
  }
  function slotOffsetFor(slotIdx, cap) {
    if (cap <= 1) return 0;
    return ((slotIdx % cap) - (cap - 1) * 0.5) * 0.72;
  }
  function kidEntryLocal(spec, slotOffset) {
    const ox = slotOffset * 0.65;
    if (spec.mode === 'slide') return { lx: ox * 0.65, lz: -(spec.bd * 0.52 + 0.50) };
    if (spec.mode === 'climber') return { lx: ox * 0.85, lz: -(spec.bd * 0.45 + 0.52) };
    if (spec.mode === 'swing') return { lx: ox, lz: spec.bd * 0.48 + 0.65 };
    if (spec.mode === 'carousel') return { lx: Math.min(spec.bw, spec.bd) * 0.46 + 0.45, lz: 0 };
    if (spec.mode === 'tramp' || spec.mode === 'spring') return { lx: 0, lz: spec.bd * 0.48 + 0.55 };
    if (spec.mode === 'workout') return { lx: ox, lz: spec.bd * 0.5 + 0.55 };
    return { lx: ox, lz: spec.bd * 0.52 + 0.58 };
  }
  function kidExitLocal(spec, slotOffset) {
    const ox = slotOffset * 0.55;
    if (spec.mode === 'slide') return { lx: ox * 0.65, lz: spec.bd * 0.55 + 0.82 };
    return kidEntryLocal(spec, slotOffset);
  }
  function kidPlayAnchor(u, spec, kid, atEnd) {
    const ry = u.rotY || 0;
    const elev0 = u.elev || 0;
    const ox = slotOffsetFor(kid.slotIdx || 0, spec.cap);
    if (spec.mode === 'slide') {
      const lz = atEnd ? (spec.bd * 0.52 + 0.65) : -(spec.bd * 0.48 + 0.35);
      const w = unitLocalToWorld(u, ox * 0.55, lz);
      return { x: w.x, y: elev0 + (atEnd ? 0.04 : 0.06), z: w.z, yaw: ry };
    }
    if (spec.mode === 'climber') {
      const w = unitLocalToWorld(u, ox * 0.72, -(spec.bd * 0.32 + 0.16));
      return { x: w.x, y: elev0 + 0.08, z: w.z, yaw: ry };
    }
    if (spec.mode === 'swing') {
      const pivots = spec.rig?.userData?.swingPivots;
      const pv = pivots && pivots.length ? pivots[(kid.slotIdx || 0) % pivots.length] : null;
      const lx = pv ? pv.userData.slotX : ox * 0.72;
      const seatY = pv ? (pv.userData.topY - pv.userData.armL) : THREE.MathUtils.clamp(spec.bh * 0.28, 0.45, 0.68);
      const w = unitLocalToWorld(u, lx, 0);
      return { x: w.x, y: elev0 + seatY, z: w.z, yaw: ry };
    }
    if (spec.mode === 'spring') {
      const seatY = THREE.MathUtils.clamp(spec.bh * 0.46, 0.38, 0.58);
      const w = unitLocalToWorld(u, 0, 0);
      return { x: w.x, y: elev0 + seatY, z: w.z, yaw: ry };
    }
    if (spec.mode === 'carousel') {
      const rad = THREE.MathUtils.clamp(Math.min(spec.bw, spec.bd) * 0.34, 0.55, 1.15);
      const a = atEnd ? kid.carouselAng : (kid.slotIdx || 0) * (TAU / Math.max(2, spec.cap));
      const w = unitLocalToWorld(u, Math.cos(a) * rad, Math.sin(a) * rad);
      return { x: w.x, y: elev0 + 0.36, z: w.z, yaw: ry - a };
    }
    if (spec.mode === 'tramp') {
      const w = unitLocalToWorld(u, ox * 0.25, 0);
      return { x: w.x, y: elev0 + 0.14, z: w.z, yaw: ry };
    }
    if (spec.mode === 'workout') {
      const w = unitLocalToWorld(u, ox * 0.55, 0);
      return { x: w.x, y: elev0 + 0.12, z: w.z, yaw: ry + Math.PI };
    }
    const rad = Math.max(spec.bw, spec.bd) * 0.52 + 0.58;
    const a = kid.phase;
    const w = unitLocalToWorld(u, Math.cos(a) * rad, Math.sin(a) * rad);
    return { x: w.x, y: elev0, z: w.z, yaw: Math.atan2(u.baseX - w.x, u.baseZ - w.z) };
  }
  function findFreeSlot(u, spec, excludeKid) {
    const used = new Set();
    for (const k of PLAY_KIDS) {
      if (k === excludeKid || k.targetKey !== u.key) continue;
      if (k.state === 'mount' || k.state === 'play' || k.state === 'dismount') used.add(k.slotIdx);
    }
    for (let s = 0; s < spec.cap; s++) if (!used.has(s)) return s;
    return -1;
  }
  function playPreferredUnits() {
    const active = dragUnits.filter((u) => classifyPlayUnit(u).mode !== 'explore');
    return active.length ? active : dragUnits;
  }
  function pickTargetUnit(kid, avoidKey) {
    const base = playPreferredUnits();
    if (!base.length) return null;
    const pool = base.length > 1 && avoidKey
      ? base.filter((u) => u.key !== avoidKey)
      : base;
    const withRoom = pool.filter((u) => findFreeSlot(u, classifyPlayUnit(u), kid) >= 0);
    const list = withRoom.length ? withRoom : pool;
    return list[Math.floor((kid.idx + Math.random() * list.length)) % list.length];
  }
  function clearPlayKids() {
    while (playKidsGroup.children.length) disposeChild(playKidsGroup.children.pop());
    PLAY_KIDS.length = 0;
  }
  function syncPlayKids() {
    if (!state.kids || !dragUnits.length) {
      clearPlayKids();
      return;
    }
    const playPool = playPreferredUnits();
    const targetCount = Math.min(7, Math.max(5, playPool.length + 2));
    while (PLAY_KIDS.length > targetCount) {
      const k = PLAY_KIDS.pop();
      playKidsGroup.remove(k.person.group, k.person.shadow);
      disposeChild(k.person.group);
      disposeChild(k.person.shadow);
    }
    const L = num0(state.config?.dims, 'l', 20), W = num0(state.config?.dims, 'w', 12);
    // Find a 1-capacity or popular unit so two kids naturally demonstrate turn-taking queueing when 4+ kids spawn
    const singleUnit = playPool.find((u) => classifyPlayUnit(u).cap === 1) || playPool[0];
    while (PLAY_KIDS.length < targetCount) {
      const idx = PLAY_KIDS.length;
      const person = makePlayKid(idx);
      playKidsGroup.add(person.group, person.shadow);
      const u0 = (idx === targetCount - 1 && targetCount >= 4) ? singleUnit : playPool[idx % playPool.length];
      const spec0 = classifyPlayUnit(u0);
      const ang = (idx * 2.05) + 0.55;
      const dist = idx === 0 ? 1.45 : (idx === targetCount - 1 ? 3.2 : 2.1 + idx * 0.55);
      const sx = THREE.MathUtils.clamp(u0.baseX + Math.cos(ang) * dist, -L / 2 + 0.8, L / 2 - 0.8);
      const sz = THREE.MathUtils.clamp(u0.baseZ + Math.sin(ang) * dist, -W / 2 + 0.8, W / 2 - 0.8);
      person.group.position.set(sx, 0, sz);
      person.shadow.position.set(sx, 0.013, sz);
      PLAY_KIDS.push({
        idx, person,
        state: 'approach',
        targetKey: u0.key,
        slotIdx: idx % spec0.cap,
        slotOffset: slotOffsetFor(idx, spec0.cap),
        mode: spec0.mode,
        t: 0,
        dur: 8.5 + (idx % 3) * 1.4,
        waitDur: 4.8 + (idx % 3) * 1.1,
        maxSpeed: 2.25 + (idx % 3) * 0.18,
        curSpeed: 0.4,
        phase: idx * 1.7,
        carouselAng: idx * 1.9,
        yaw: Math.atan2(u0.baseX - sx, u0.baseZ - sz),
        mountFrom: null,
        dismountFrom: null,
        dismountTo: null
      });
    }
    // Rebind any kid whose target unit was deleted, and spread excess kids onto newly added unclaimed play equipment!
    const claimedCounts = new Map();
    for (const kid of PLAY_KIDS) {
      if (!dragByUnit.has(kid.targetKey)) {
        const next = pickTargetUnit(kid, null);
        kid.targetKey = next ? next.key : null;
        kid.state = 'approach';
        kid.t = 0;
        kid.curSpeed = 0.2;
      }
      if (kid.targetKey) claimedCounts.set(kid.targetKey, (claimedCounts.get(kid.targetKey) || 0) + 1);
    }
    const unclaimedPlay = playPool.filter((u) => !claimedCounts.get(u.key));
    for (const uNew of unclaimedPlay) {
      // Redirect a kid who is currently approaching/queuing at an over-subscribed unit (prefer keeping 2 on singleUnit if possible)
      const donor = PLAY_KIDS.find((k) =>
        (k.state === 'approach' || k.state === 'queue') &&
        (claimedCounts.get(k.targetKey) || 0) > (k.targetKey === singleUnit.key ? 2 : 1)
      ) || PLAY_KIDS.find((k) => (claimedCounts.get(k.targetKey) || 0) > 1);
      if (!donor) break;
      claimedCounts.set(donor.targetKey, (claimedCounts.get(donor.targetKey) || 1) - 1);
      donor.targetKey = uNew.key;
      donor.state = 'approach';
      donor.t = 0;
      donor.curSpeed = 0.35;
      claimedCounts.set(uNew.key, 1);
    }
  }
  function updatePlayKids(now, dt) {
    if (!state.kids || !PLAY_KIDS.length || !dragUnits.length || dt <= 0) return;
    const L = num0(state.config?.dims, 'l', 20), W = num0(state.config?.dims, 'w', 12);
    for (const kid of PLAY_KIDS) {
      let u = dragByUnit.get(kid.targetKey);
      if (!u) {
        u = pickTargetUnit(kid, null);
        if (!u) continue;
        kid.targetKey = u.key;
        kid.state = 'approach';
        kid.t = 0;
        kid.curSpeed = 0.2;
      }
      const spec = classifyPlayUnit(u);
      kid.mode = spec.mode;
      const g = kid.person.group;
      const r = kid.person.refs;
      const s = kid.person.s;
      ambZeroPose(r);
      r.pelvis.position.set(0, r.hipY, 0);
      r.pelvis.rotation.set(0, 0, 0);

      if (kid.state === 'approach') {
        const entryL = kidEntryLocal(spec, kid.slotOffset);
        const target = unitLocalToWorld(u, entryL.lx, entryL.lz);
        let dx = target.x - g.position.x;
        let dz = target.z - g.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.34) {
          kid.curSpeed = 0;
          const freeSlot = findFreeSlot(u, spec, kid);
          if (freeSlot >= 0) {
            kid.slotIdx = freeSlot;
            kid.slotOffset = slotOffsetFor(freeSlot, spec.cap);
            kid.mountFrom = { x: g.position.x, y: g.position.y, z: g.position.z, yaw: kid.yaw };
            kid.carouselAng = freeSlot * (TAU / Math.max(2, spec.cap));
            kid.state = 'mount';
            kid.t = 0;
          } else {
            kid.state = 'queue';
            kid.t = 0;
            kid.waitDur = 4.6 + (kid.idx % 3) * 1.1;
          }
        } else {
          let vx = dx / dist, vz = dz / dist;
          // Gentle obstacle avoidance around OTHER placed equipment footprints + pond/beds/benches
          for (const other of dragUnits) {
            if (other === u) continue;
            const ox = g.position.x - other.baseX, oz = g.position.z - other.baseZ;
            const od = Math.hypot(ox, oz) || 0.001;
            const rad = Math.max((other.modelDims?.w || other.fp?.w || 1.5), (other.modelDims?.d || other.fp?.d || 1.5)) * 0.52 + 0.58;
            if (od < rad) {
              const push = (rad - od) / rad;
              vx += (ox / od) * push * 2.2;
              vz += (oz / od) * push * 2.2;
            }
          }
          const tfAvoid = terrainField.avoidanceForce(g.position.x, g.position.z, 0.55);
          vx += tfAvoid.fx;
          vz += tfAvoid.fz;
          const vn = Math.hypot(vx, vz) || 1;
          vx /= vn; vz /= vn;
          // Weighted acceleration & smooth arrival deceleration (no instant speed pops!)
          const targetV = Math.min(kid.maxSpeed, Math.max(0.52, dist * 1.45));
          const accel = targetV < kid.curSpeed ? 5.8 : 3.8;
          kid.curSpeed = kid.curSpeed < targetV
            ? Math.min(targetV, kid.curSpeed + accel * dt)
            : Math.max(targetV, kid.curSpeed - accel * dt);
          const step = Math.min(dist, kid.curSpeed * dt);
          g.position.x = THREE.MathUtils.clamp(g.position.x + vx * step, -L / 2 - 2, L / 2 + 2);
          g.position.z = THREE.MathUtils.clamp(g.position.z + vz * step, -W / 2 - 2, W / 2 + 2);
          const groundY = Math.max(0, terrainField.heightAt(g.position.x, g.position.z));
          g.position.y = THREE.MathUtils.lerp(g.position.y, groundY, Math.min(1, dt * 10));
          const goalYaw = Math.atan2(vx, vz);
          kid.yaw = lerpAngle(kid.yaw, goalYaw, Math.min(1, dt * 7.5));
          g.rotation.set(0, kid.yaw, 0);
          kid.phase += dt * Math.max(0.6, kid.curSpeed) * 4.2;
          ambPoseWalk(r, kid.phase, kid.curSpeed > 1.75);
        }
      } else if (kid.state === 'queue') {
        // Real turn-taking + social swing pushing: if another kid is swinging here, push them in rhythm!
        kid.t += dt;
        const entryL = kidEntryLocal(spec, kid.slotOffset);
        const isSwingQueue = spec.mode === 'swing' && spec.rig?.userData?.swingPivots?.length;
        const rider = isSwingQueue ? PLAY_KIDS.find((k) => k !== kid && k.targetKey === u.key && k.state === 'play') : null;
        const waitZ = isSwingQueue && rider ? -(spec.bd * 0.42 + 0.85) : (entryL.lz + (entryL.lz < 0 ? -0.55 : 0.55));
        const waitX = isSwingQueue && rider ? slotOffsetFor(rider.slotIdx || 0, spec.cap) : (entryL.lx + ((kid.idx % 2) ? 0.45 : -0.45));
        const waitSpot = unitLocalToWorld(u, waitX, waitZ);
        g.position.x = THREE.MathUtils.lerp(g.position.x, waitSpot.x, Math.min(1, dt * 3.5));
        g.position.z = THREE.MathUtils.lerp(g.position.z, waitSpot.z, Math.min(1, dt * 3.5));
        const qGroundY = Math.max(0, terrainField.heightAt(g.position.x, g.position.z));
        g.position.y = THREE.MathUtils.lerp(g.position.y, qGroundY, Math.min(1, dt * 8));
        kid.yaw = lerpAngle(kid.yaw, Math.atan2(u.baseX - g.position.x, u.baseZ - g.position.z), Math.min(1, dt * 6));
        g.rotation.set(0, kid.yaw, 0);
        if (rider && isSwingQueue) {
          const pv = spec.rig.userData.swingPivots[(rider.slotIdx || 0) % spec.rig.userData.swingPivots.length];
          const pst = pv ? equipPhysics.getState(pv) : null;
          const pushWave = Math.max(0, Math.sin(kid.t * 2.55));
          r.shL.rotation.x = -0.95 - pushWave * 0.85;
          r.shR.rotation.x = -0.95 - pushWave * 0.85;
          r.elL.rotation.x = -0.5 + pushWave * 0.35;
          r.elR.rotation.x = -0.5 + pushWave * 0.35;
          r.torso.rotation.x = 0.12 + pushWave * 0.16;
          if (pst && pst.theta < -0.18 && pst.omega >= -0.05 && (now - (kid.lastPushT || 0)) > 900) {
            equipPhysics.impulse(pv, 0.72);
            kid.lastPushT = now;
          }
        } else {
          ambPoseIdle(r, now, kid.phase);
          const eager = Math.max(0, Math.sin(kid.t * 3.2 + kid.phase)) * 0.04;
          r.pelvis.position.y = r.hipY + eager;
          r.torso.rotation.z = 0.05 * Math.sin(kid.t * 2.2 + kid.idx);
        }
        const freeSlot = findFreeSlot(u, spec, kid);
        if (freeSlot >= 0) {
          kid.slotIdx = freeSlot;
          kid.slotOffset = slotOffsetFor(freeSlot, spec.cap);
          kid.mountFrom = { x: g.position.x, y: g.position.y, z: g.position.z, yaw: kid.yaw };
          kid.carouselAng = freeSlot * (TAU / Math.max(2, spec.cap));
          kid.state = 'mount';
          kid.t = 0;
        } else if (kid.t >= kid.waitDur) {
          const next = pickTargetUnit(kid, kid.targetKey);
          kid.targetKey = next ? next.key : kid.targetKey;
          kid.state = 'approach';
          kid.t = 0;
          kid.curSpeed = 0.25;
        }
      } else if (kid.state === 'mount') {
        // Smooth 0.55 s cubic mount onto apparatus start anchor — zero teleporting!
        kid.t += dt;
        const dur = 0.55;
        const q = Math.min(1, kid.t / dur);
        const e = q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
        const dst = kidPlayAnchor(u, spec, kid, false);
        const src = kid.mountFrom || { x: g.position.x, y: 0, z: g.position.z, yaw: kid.yaw };
        g.position.set(
          THREE.MathUtils.lerp(src.x, dst.x, e),
          THREE.MathUtils.lerp(src.y, dst.y, e) + Math.sin(q * Math.PI) * 0.14,
          THREE.MathUtils.lerp(src.z, dst.z, e)
        );
        kid.yaw = lerpAngle(src.yaw, dst.yaw, e);
        g.rotation.set(0, kid.yaw, 0);
        r.hipL.rotation.x = -0.85 * Math.sin(q * Math.PI);
        r.kneeL.rotation.x = 0.95 * Math.sin(q * Math.PI);
        r.shL.rotation.x = -1.1 * e; r.shR.rotation.x = -1.1 * e;
        if (q >= 1) {
          kid.state = 'play';
          kid.t = 0;
          kid.dur = 7.8 + (kid.idx % 3) * 1.4;
        }
      } else if (kid.state === 'play') {
        kid.t += dt;
        const p = Math.min(1, kid.t / kid.dur);
        const ry = u.rotY || 0;
        const elev0 = u.elev || 0;
        const ox = slotOffsetFor(kid.slotIdx || 0, spec.cap);

        if (spec.mode === 'slide') {
          // 1) Rung-by-rung climb -> 2) Pause & wave at top deck -> 3) Gravity-accelerating chute -> 4) Cushioned crouch landing!
          const deckY = THREE.MathUtils.clamp(spec.bh * 0.44, 0.75, 1.80);
          const climbZ0 = -(spec.bd * 0.48 + 0.35);
          const slideZ1 = spec.bd * 0.52 + 0.65;
          if (p < 0.38) {
            const q = p / 0.38;
            const rungQ = THREE.MathUtils.clamp(q + 0.016 * Math.sin(q * Math.PI * 10), 0, 1);
            const w = unitLocalToWorld(u, ox * 0.55, THREE.MathUtils.lerp(climbZ0, -spec.bd * 0.10, q));
            g.position.set(w.x, elev0 + 0.06 + rungQ * (deckY - 0.06), w.z);
            g.rotation.set(0, ry, 0);
            const cph = q * Math.PI * 10;
            r.hipL.rotation.x = -0.95 - 0.42 * Math.sin(cph);
            r.hipR.rotation.x = -0.95 + 0.42 * Math.sin(cph);
            r.kneeL.rotation.x = 1.25 + 0.35 * Math.sin(cph);
            r.kneeR.rotation.x = 1.25 - 0.35 * Math.sin(cph);
            r.shL.rotation.x = -2.15 + 0.55 * Math.sin(cph);
            r.shR.rotation.x = -2.15 - 0.55 * Math.sin(cph);
            r.elL.rotation.x = -0.65; r.elR.rotation.x = -0.65;
            r.torso.rotation.x = 0.24;
          } else if (p < 0.52) {
            const q = (p - 0.38) / 0.14;
            const w = unitLocalToWorld(u, ox * 0.55, THREE.MathUtils.lerp(-spec.bd * 0.10, spec.bd * 0.10, smooth01(0, 1, q)));
            g.position.set(w.x, elev0 + deckY, w.z);
            g.rotation.set(0, ry, 0);
            r.shR.rotation.z = 2.6 + 0.32 * Math.sin(kid.t * 10);
            r.elR.rotation.z = 0.22 * Math.sin(kid.t * 10);
            r.shL.rotation.z = -0.25;
            r.head.rotation.y = 0.35 * Math.sin(kid.t * 4.5);
          } else if (p < 0.86) {
            const q = (p - 0.52) / 0.34;
            const slideQ = Math.pow(q, 1.75); // genuine gravity acceleration down the chute!
            const lz = THREE.MathUtils.lerp(spec.bd * 0.10, slideZ1, slideQ);
            const ly = THREE.MathUtils.lerp(deckY, 0.10, slideQ);
            const w = unitLocalToWorld(u, ox * 0.55, lz);
            g.position.set(w.x, elev0 + ly, w.z);
            g.rotation.set(0, ry, 0);
            r.pelvis.position.y = 0.36 * s;
            r.hipL.rotation.x = -1.38; r.hipR.rotation.x = -1.38;
            r.kneeL.rotation.x = 0.18; r.kneeR.rotation.x = 0.18;
            r.torso.rotation.x = -0.24;
            r.shL.rotation.z = -2.1; r.shR.rotation.z = 2.1;
            r.shL.rotation.x = -0.5; r.shR.rotation.x = -0.5;
          } else {
            // Cushioned crouch absorption on landing!
            const q = (p - 0.86) / 0.14;
            const crouch = Math.sin(q * Math.PI);
            const w = unitLocalToWorld(u, ox * 0.55, slideZ1 + q * 0.25);
            g.position.set(w.x, elev0 + 0.04 * (1 - q), w.z);
            g.rotation.set(0, ry, 0);
            r.pelvis.position.y = r.hipY - crouch * 0.22 * s;
            r.hipL.rotation.x = -crouch * 0.85; r.hipR.rotation.x = -crouch * 0.85;
            r.kneeL.rotation.x = crouch * 1.15; r.kneeR.rotation.x = crouch * 1.15;
            r.shL.rotation.z = -1.4 * (1 - q * 0.6); r.shR.rotation.z = 1.4 * (1 - q * 0.6);
          }
        } else if (spec.mode === 'climber') {
          // Real climbing frame/net/wall: hand-over-hand climb UP -> triumph wave at apex -> careful climb DOWN!
          const topY = THREE.MathUtils.clamp(spec.bh * 0.72, 1.0, 2.35);
          const baseZ = -(spec.bd * 0.32 + 0.16);
          if (p < 0.46) {
            const q = p / 0.46;
            const traverseX = ox * 0.72 + Math.sin(q * Math.PI * 2) * 0.26;
            const w = unitLocalToWorld(u, traverseX, baseZ + q * 0.18);
            g.position.set(w.x, elev0 + 0.08 + smooth01(0, 1, q) * (topY - 0.08), w.z);
            g.rotation.set(0, ry, 0);
            const cph = q * Math.PI * 10;
            r.hipL.rotation.x = -0.95 - 0.42 * Math.sin(cph);
            r.hipR.rotation.x = -0.95 + 0.42 * Math.sin(cph);
            r.kneeL.rotation.x = 1.3 + 0.35 * Math.sin(cph);
            r.kneeR.rotation.x = 1.3 - 0.35 * Math.sin(cph);
            r.shL.rotation.x = -2.25 + 0.58 * Math.sin(cph);
            r.shR.rotation.x = -2.25 - 0.58 * Math.sin(cph);
            r.elL.rotation.x = -0.7; r.elR.rotation.x = -0.7;
            r.torso.rotation.x = 0.18;
          } else if (p < 0.58) {
            const w = unitLocalToWorld(u, ox * 0.72, baseZ + 0.18);
            g.position.set(w.x, elev0 + topY, w.z);
            g.rotation.set(0, ry + 0.35 * Math.sin(kid.t * 3), 0);
            r.shR.rotation.z = 2.65 + 0.32 * Math.sin(kid.t * 9);
            r.shL.rotation.x = -1.65; r.elL.rotation.x = -0.75; // holding frame with other hand!
            r.head.rotation.y = 0.42 * Math.sin(kid.t * 4);
          } else {
            const q = (p - 0.58) / 0.42;
            const traverseX = ox * 0.72 - Math.sin(q * Math.PI * 2) * 0.22;
            const w = unitLocalToWorld(u, traverseX, baseZ + (1 - q) * 0.18);
            g.position.set(w.x, elev0 + 0.08 + (1 - smooth01(0, 1, q)) * (topY - 0.08), w.z);
            g.rotation.set(0, ry, 0);
            const cph = q * Math.PI * 9;
            r.hipL.rotation.x = -0.85 + 0.38 * Math.sin(cph);
            r.hipR.rotation.x = -0.85 - 0.38 * Math.sin(cph);
            r.kneeL.rotation.x = 1.15 - 0.30 * Math.sin(cph);
            r.kneeR.rotation.x = 1.15 + 0.30 * Math.sin(cph);
            r.shL.rotation.x = -2.05 - 0.48 * Math.sin(cph);
            r.shR.rotation.x = -2.05 + 0.48 * Math.sin(cph);
            r.elL.rotation.x = -0.65; r.elR.rotation.x = -0.65;
            r.torso.rotation.x = 0.20;
          }
        } else if (spec.mode === 'swing') {
          // Real damped gravity pendulum driven by kid pumping torque; coasts naturally after dismount!
          const pivots = spec.rig?.userData?.swingPivots;
          const pv = pivots && pivots.length ? pivots[(kid.slotIdx || 0) % pivots.length] : null;
          const pst = pv ? equipPhysics.getState(pv) : null;
          const armL = pv ? pv.userData.armL : THREE.MathUtils.clamp(spec.bh * 0.58, 1.1, 1.9);
          const seatY = pv ? (pv.userData.topY - pv.userData.armL) : THREE.MathUtils.clamp(spec.bh * 0.28, 0.45, 0.68);
          const lx = pv ? pv.userData.slotX : ox * 0.72;
          const env = smooth01(0, 0.22, p) * smooth01(1.0, 0.72, p);
          let ang = Math.sin(kid.t * 2.55 + kid.phase) * 0.72 * env;
          if (pst) {
            // Kid pumps legs in resonance with pendulum velocity
            const pumpDir = Math.abs(pst.omega) > 0.06 ? Math.sign(pst.omega) : Math.sign(Math.cos(kid.t * 2.5 + kid.phase));
            pst.kidTorque = pumpDir * 3.1 * env;
            ang = pst.theta;
          }
          const lz = Math.sin(ang) * armL;
          const ly = seatY + (1 - Math.cos(ang)) * armL;
          const w = unitLocalToWorld(u, lx, lz);
          g.position.set(w.x, elev0 + ly, w.z);
          g.rotation.set(0, ry, 0);
          r.pelvis.position.y = 0.42 * s;
          r.pelvis.rotation.x = -ang * 0.72;
          r.hipL.rotation.x = -1.45 - ang * 0.42;
          r.hipR.rotation.x = -1.45 - ang * 0.42;
          r.kneeL.rotation.x = Math.max(0.12, 0.92 - ang * 1.05);
          r.kneeR.rotation.x = Math.max(0.12, 0.92 - ang * 1.05);
          r.shL.rotation.x = -1.95; r.shR.rotation.x = -1.95;
          r.elL.rotation.x = -0.65; r.elR.rotation.x = -0.65;
        } else if (spec.mode === 'spring') {
          const env = smooth01(0, 0.16, p) * smooth01(1.0, 0.78, p);
          const sb = spec.rig?.userData?.springBody;
          const sst = sb ? equipPhysics.getState(sb) : null;
          let rock = Math.sin(kid.t * 5.0 + kid.phase) * 0.34 * env;
          if (sst) {
            sst.kidTorque = Math.sin(kid.t * 5.2 + kid.phase) * 16.5 * env;
            rock = sst.theta * 0.72;
          }
          const seatY = THREE.MathUtils.clamp(spec.bh * 0.56, 0.48, 0.76);
          const w = unitLocalToWorld(u, Math.sin(rock) * 0.14, 0);
          g.position.set(w.x, elev0 + seatY - Math.abs(Math.sin(rock)) * 0.06, w.z);
          g.rotation.set(0, ry + HPI, 0);
          r.pelvis.position.y = 0.40 * s;
          r.pelvis.rotation.x = rock;
          r.hipL.rotation.x = -1.25; r.hipR.rotation.x = -1.25;
          r.kneeL.rotation.x = 1.05; r.kneeR.rotation.x = 1.05;
          r.shL.rotation.x = -1.15; r.shR.rotation.x = -1.15;
          r.elL.rotation.x = -0.45; r.elR.rotation.x = -0.45;
        } else if (spec.mode === 'seesaw') {
          // Two-kid balanced seesaw coupled through real beam angle & bumper physics!
          const plank = spec.rig?.userData?.seesawPlank;
          const sst = plank ? equipPhysics.getState(plank) : null;
          const side = (kid.slotIdx || 0) % 2 === 0 ? -1 : 1;
          const halfLen = (plank && plank.userData?.halfLen) || Math.max(0.85, spec.bw * 0.38);
          const pivotY = (plank && plank.userData?.pivotY) || 0.54;
          const env = smooth01(0, 0.18, p) * smooth01(1.0, 0.80, p);
          let ang = Math.sin(kid.t * 2.2 + kid.phase) * 0.30 * env;
          if (sst) {
            // Each kid pushes off with their legs near their own downward phase
            const pushWave = Math.sin(kid.t * 2.4 + (side < 0 ? 0 : Math.PI));
            sst.kidTorque += side * Math.max(0, pushWave) * 2.8 * env;
            ang = sst.theta;
          }
          const lx = side * halfLen * Math.cos(ang);
          const ly = pivotY + 0.08 + side * halfLen * Math.sin(ang);
          const w = unitLocalToWorld(u, lx, 0);
          g.position.set(w.x, elev0 + ly, w.z);
          g.rotation.set(0, ry + (side < 0 ? HPI : -HPI), 0);
          r.pelvis.position.y = 0.38 * s;
          r.hipL.rotation.x = -1.35; r.hipR.rotation.x = -1.35;
          r.kneeL.rotation.x = 1.05; r.kneeR.rotation.x = 1.05;
          r.shL.rotation.x = -1.25; r.shR.rotation.x = -1.25;
          r.elL.rotation.x = -0.45; r.elR.rotation.x = -0.45;
        } else if (spec.mode === 'carousel') {
          // Real rotational inertia & spin-down synced 1:1 to carouselDisc group!
          const rad = THREE.MathUtils.clamp(Math.min(spec.bw, spec.bd) * 0.30, 0.55, 1.08);
          const env = smooth01(0, 0.22, p) * smooth01(1.0, 0.72, p);
          const disc = spec.rig?.userData?.carouselDisc;
          const cst = disc ? equipPhysics.getState(disc) : null;
          let ang = kid.carouselAng;
          if (cst) {
            cst.kidTorque += 0.92 * env;
            ang = cst.angle + (kid.slotIdx || 0) * (TAU / Math.max(2, spec.cap));
            kid.carouselAng = ang;
          } else {
            kid.carouselAng += 2.0 * env * dt;
            ang = kid.carouselAng;
          }
          const w = unitLocalToWorld(u, Math.cos(ang) * rad, Math.sin(ang) * rad);
          g.position.set(w.x, elev0 + 0.42, w.z);
          g.rotation.set(0, ry - ang, 0);
          const leanFactor = cst ? THREE.MathUtils.clamp(Math.abs(cst.omega) * 0.11, 0, 0.26) : 0.18 * env;
          r.torso.rotation.x = -leanFactor; // centrifugal lean outward
          r.shL.rotation.x = -1.35; r.shR.rotation.x = -1.35;
          r.elL.rotation.x = -0.5; r.elR.rotation.x = -0.5;
        } else if (spec.mode === 'tramp') {
          const env = smooth01(0, 0.18, p) * smooth01(1.0, 0.78, p);
          const bph = kid.t * 3.8 + kid.phase;
          const sVal = Math.abs(Math.sin(bph));
          const trampMat = spec.rig?.userData?.trampMat;
          const tst = trampMat ? equipPhysics.getState(trampMat) : null;
          // Depress membrane physics right as feet strike down!
          if (trampMat && tst && sVal < 0.16 && (now - (kid.lastTrampHit || 0)) > 420) {
            equipPhysics.impulse(trampMat, 0.85 * env);
            kid.lastTrampHit = now;
          }
          const matDisp = tst ? tst.disp : 0;
          const jump = Math.pow(sVal, 0.85) * 1.15 * env;
          const crouch = sVal < 0.18 ? (0.18 - sVal) / 0.18 : 0;
          const w = unitLocalToWorld(u, ox * 0.25, 0);
          g.position.set(w.x, elev0 + 0.16 + matDisp + jump, w.z);
          g.rotation.set(0, ry + Math.sin(kid.t * 1.1) * 0.35 * env, 0);
          r.pelvis.position.y = r.hipY - crouch * 0.16 * s;
          r.shL.rotation.z = -1.7 - jump * 0.75; r.shR.rotation.z = 1.7 + jump * 0.75;
          r.hipL.rotation.x = -jump * 0.55 - crouch * 0.6; r.hipR.rotation.x = -jump * 0.55 - crouch * 0.6;
          r.kneeL.rotation.x = jump * 0.95 + crouch * 0.9; r.kneeR.rotation.x = jump * 0.95 + crouch * 0.9;
        } else if (spec.mode === 'workout') {
          const w = unitLocalToWorld(u, ox * 0.55, 0);
          const env = smooth01(0, 0.15, p) * smooth01(1.0, 0.85, p);
          const pull = (0.5 - 0.5 * Math.cos(kid.t * 2.9 + kid.idx)) * env;
          const hangY = THREE.MathUtils.clamp(spec.bh * 0.36, 0.35, 0.85);
          g.position.set(w.x, elev0 + 0.12 + pull * hangY, w.z);
          g.rotation.set(0, ry + Math.PI, 0);
          r.shL.rotation.x = -2.85 + pull * 0.85; r.shR.rotation.x = -2.85 + pull * 0.85;
          r.elL.rotation.x = -0.25 - pull * 1.45; r.elR.rotation.x = -0.25 - pull * 1.45;
          r.kneeL.rotation.x = 0.35 + pull * 0.65; r.kneeR.rotation.x = 0.35 + pull * 0.65;
        } else {
          // Explore / playful skips around any other placed item
          const a = kid.t * 0.85 + kid.phase;
          const rad = Math.max(spec.bw, spec.bd) * 0.52 + 0.58;
          const w = unitLocalToWorld(u, Math.cos(a) * rad, Math.sin(a) * rad);
          const hop = Math.max(0, Math.sin(kid.t * 5.2)) * 0.14;
          g.position.set(w.x, elev0 + hop, w.z);
          g.rotation.set(0, Math.atan2(u.baseX - w.x, u.baseZ - w.z), 0);
          ambPoseWalk(r, kid.t * 5.2, false);
          if (Math.sin(kid.t * 2.2) > 0.5) r.shR.rotation.z = 2.4 + 0.25 * Math.sin(kid.t * 12);
        }

        if (p >= 1) {
          const exitL = kidExitLocal(spec, kid.slotOffset);
          const exitW = unitLocalToWorld(u, exitL.lx, exitL.lz);
          kid.dismountFrom = { x: g.position.x, y: g.position.y, z: g.position.z, yaw: g.rotation.y };
          kid.dismountTo = { x: exitW.x, y: 0, z: exitW.z, yaw: Math.atan2(exitW.x - g.position.x, exitW.z - g.position.z) };
          kid.state = 'dismount';
          kid.t = 0;
        }
      } else if (kid.state === 'dismount') {
        // Smooth 0.50 s cubic step-off onto solid ground — zero abrupt jumps!
        kid.t += dt;
        const dur = 0.50;
        const q = Math.min(1, kid.t / dur);
        const e = q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
        const src = kid.dismountFrom || { x: g.position.x, y: g.position.y, z: g.position.z, yaw: kid.yaw };
        const dst = kid.dismountTo || { x: g.position.x, y: 0, z: g.position.z, yaw: kid.yaw };
        g.position.set(
          THREE.MathUtils.lerp(src.x, dst.x, e),
          THREE.MathUtils.lerp(src.y, dst.y, e) + Math.sin(q * Math.PI) * 0.10,
          THREE.MathUtils.lerp(src.z, dst.z, e)
        );
        kid.yaw = lerpAngle(src.yaw, dst.yaw, e);
        g.rotation.set(0, kid.yaw, 0);
        ambPoseWalk(r, q * Math.PI * 2, false);
        if (q >= 1) {
          kid.state = 'celebrate';
          kid.t = 0;
          g.position.y = 0;
        }
      } else {
        // Brief joyful hop/wave on ground, then run to another placed item
        kid.t += dt;
        g.position.y = Math.max(0, Math.sin(kid.t * Math.PI * 2.2)) * 0.16;
        r.shL.rotation.z = -2.1; r.shR.rotation.z = 2.1;
        r.head.rotation.y = 0.28 * Math.sin(kid.t * 6);
        if (kid.t >= 0.95) {
          const next = pickTargetUnit(kid, kid.targetKey);
          kid.targetKey = next ? next.key : kid.targetKey;
          kid.state = 'approach';
          kid.t = 0;
          kid.curSpeed = 0.25;
          g.position.y = 0;
        }
      }

      // Grounded contact shadow tracks kid X/Z and softens subtly with jump/climb height
      kid.person.shadow.position.set(g.position.x, 0.013, g.position.z);
      const airK = THREE.MathUtils.clamp(g.position.y / 2.2, 0, 1);
      kid.person.shadow.material.opacity = 0.36 * (1 - airK * 0.65);
      kid.person.shadow.scale.setScalar(1 + airK * 0.45);
    }
  }
  try { state.night = localStorage.getItem('sp3d.night') === '1'; } catch (_) { }
  try {
    const saved = localStorage.getItem('sp3d.surround');
    if (surroundKinds.has(saved)) state.surround = saved;
  } catch (_) { }
  const nightLights = new THREE.Group();
  const nightPools = new THREE.Group();
  nightLights.name = 'sports-night-lights';
  nightPools.name = 'sports-night-pools';
  scene.add(nightPools, nightLights);
  let nightTween = { from: 0, to: state.night ? 1 : 0, start: -Infinity, immediate: true };
  let nightSkyUpdate = false;
  let nightLightRefs = [];
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0;
  let rafTimer = 0;
  let loopRunning = false;
  let intersecting = true;
  let contextLossTimer = 0;
  let contextLossNotified = false;
  let intersectionObserver = null;
  let qualityLevel = window.__sp3dSoftwareRenderer ? 3 : 0;
  let qualityFrames = 0;
  let qualitySince = typeof performance !== 'undefined' ? performance.now() : Date.now();
  let qualitySamples = [];
  let frameCount = 0;
  function clearNightLights() {
    while (nightLights.children.length) {
      const c = nightLights.children[nightLights.children.length - 1];
      nightLights.remove(c);
      if (c.target) scene.remove(c.target);
      if (c.dispose) c.dispose();
    }
    while (nightPools.children.length) {
      const c = nightPools.children[nightPools.children.length - 1];
      nightPools.remove(c);
      if (c.material && c.material.map && !CACHED_TEX.has(c.material.map)) c.material.map.dispose();
      c.geometry?.dispose(); c.material?.dispose();
    }
    nightLightRefs = [];
  }
  function rebuildNightLights() {
    clearNightLights();
    const lighting = Number(state.config?.lighting?.poles || 0) > 0;
    if (!lighting) return;
    const center = new THREE.Vector3();
    const L = num0(state.config?.dims, 'l', 20), W = num0(state.config?.dims, 'w', 12);
    group.traverse((node) => {
      const meta = node.userData?.sp3?.meta;
      if (!meta || meta.kind !== 'pole' || meta.part !== 'lamp') return;
      const world = node.getWorldPosition(new THREE.Vector3());
      const spot = new THREE.SpotLight(0xfff1c1, 0, 45, 0.7, 0.8, 1.5);
      spot.position.copy(world);
      spot.castShadow = false;
      spot.shadow.bias = -0.0005;
      spot.shadow.normalBias = 0.05;
      spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.camera.near = 1;
      spot.shadow.camera.far = Math.max(12, world.y + Math.hypot(L, W));
      const target = new THREE.Object3D();
      target.position.set(THREE.MathUtils.clamp(world.x * 0.35, -L / 2, L / 2), 0, THREE.MathUtils.clamp(world.z * 0.35, -W / 2, W / 2));
      scene.add(target); spot.target = target;
      nightLights.add(spot);
      const pool = new THREE.Mesh(
        new THREE.CircleGeometry(Math.max(2, Math.min(L, W) * 0.35), 48),
        new THREE.MeshBasicMaterial({
          map: nightPoolTexture(), color: '#ffe9b8', transparent: true,
          opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      pool.rotation.x = -HPI; pool.position.copy(target.position); pool.position.y = 0.012;
      nightPools.add(pool);
      nightLightRefs.push({ spot, pool, target });
      center.add(target.position);
    });
    if (nightLightRefs.length) center.multiplyScalar(1 / nightLightRefs.length);
  }
  function setNight(on, immediate = false) {
    const target = !!on;
    const previous = state.night;
    state.night = target;
    try { localStorage.setItem('sp3d.night', target ? '1' : '0'); } catch (_) { }
    const from = nightTween && Number.isFinite(nightTween.value) ? nightTween.value : (previous ? 1 : 0);
    nightTween = { from, to: target ? 1 : 0, start: performance.now(), immediate };
    if (immediate) {
      nightTween.start = -Infinity;
    }
    syncToolbar();
  }
  function setSurround(kind) {
    const next = surroundKinds.has(kind) ? kind : 'suburb';
    if (next === state.surround && surroundGroup) {
      syncToolbar();
      return;
    }
    state.surround = next;
    try { localStorage.setItem('sp3d.surround', next); } catch (_) { }
    const L = num0(state.config?.dims, 'l', 20), W = num0(state.config?.dims, 'w', 12);
    updateEnvironment(L, W);
    fitSun(); doFit(false);
    fadeStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    applyNightMix(state.night ? 1 : 0);
    syncToolbar();
  }
  const _todSkyCol = new THREE.Color();
  const _todColA = new THREE.Color();
  const _todColB = new THREE.Color();
  const _todGoldenSun = new THREE.Color('#ffb56b');
  const _todGoldenSky = new THREE.Color('#e6c9b2');
  const _todGoldenHemi = new THREE.Color('#f7cba4');
  const _todGoldenRim = new THREE.Color('#ffd3a8');
  let currentHour = state.night ? 22.0 : 13.5;

  function applySunArc(hour) {
    // Solar arc from 06:00 sunrise to 20:00 sunset; low sun angles yield dramatic golden-hour shadows
    const daySpan = THREE.MathUtils.clamp((hour - 6.0) / 14.0, 0, 1);
    const elevAng = Math.sin(daySpan * Math.PI); // 0 at horizon, 1 at solar noon
    const azAng = THREE.MathUtils.lerp(-1.15, 1.35, daySpan);
    const radius = 48;
    const hY = Math.max(8, 8 + elevAng * 32);
    const hR = Math.sqrt(Math.max(1, radius * radius - hY * hY * 0.45));
    sun.position.set(Math.sin(azAng) * hR, hY, Math.cos(azAng) * hR);
    return elevAng;
  }

  function applyTimeOfDay(hourRaw) {
    const hour = ((Number(hourRaw) || 0) % 24 + 24) % 24;
    currentHour = hour;
    const isDark = hour < 6.0 || hour > 20.0;
    let nightK = 0;
    if (isDark) nightK = 1;
    else if (hour < 7.5) nightK = 1 - (hour - 6.0) / 1.5;
    else if (hour > 18.2) nightK = (hour - 18.2) / 1.8;
    nightK = THREE.MathUtils.clamp(nightK, 0, 1);
    const goldenW = (hour >= 6.0 && hour <= 9.2)
      ? Math.sin(THREE.MathUtils.clamp((hour - 6.0) / 3.2, 0, 1) * Math.PI)
      : (hour >= 16.4 && hour <= 20.0)
        ? Math.sin(THREE.MathUtils.clamp((hour - 16.4) / 3.6, 0, 1) * Math.PI)
        : 0;

    state.night = nightK > 0.55;
    nightTween = null;
    applySunArc(hour);
    applyNightMix(nightK, goldenW);
    if (todLabelEl) {
      const hh = String(Math.floor(hour)).padStart(2, '0');
      const mm = String(Math.round((hour % 1) * 60) % 60).padStart(2, '0');
      todLabelEl.textContent = `${hh}:${mm}`;
    }
    if (todSliderEl && Math.abs(parseFloat(todSliderEl.value) - hour) > 0.08) {
      todSliderEl.value = String(hour);
    }
  }

  function applyNightMix(k, goldenW = 0) {
    const attr = skyGeo.attributes.color;
    for (let i = 0; i < attr.count * 3; i++) {
      attr.array[i] = THREE.MathUtils.lerp(skyDay[i], skyNight[i], k);
    }
    attr.needsUpdate = true;
    _todSkyCol.set(STYLE_DAY.skyHex).lerp(_todColA.set(STYLE_NIGHT.skyHex), k);
    if (goldenW > 0.01) _todSkyCol.lerp(_todGoldenSky, goldenW * 0.42);
    scene.background.copy(_todSkyCol);
    if (scene.fog) scene.fog.color.copy(_todSkyCol);
    cloudMat.opacity = THREE.MathUtils.lerp(0.075, 0, k) * (1 - goldenW * 0.25);
    hemi.color.set(STYLE_DAY.hemiSky).lerp(_todColA.set(STYLE_NIGHT.hemiSky), k);
    if (goldenW > 0.01) hemi.color.lerp(_todGoldenHemi, goldenW * 0.35);
    hemi.intensity = THREE.MathUtils.lerp(STYLE_DAY.hemiIntensity, STYLE_NIGHT.hemiIntensity, k);
    hemi.groundColor.set(STYLE_DAY.hemiGround).lerp(_todColA.set(STYLE_NIGHT.hemiGround), k);
    sun.color.set(STYLE_DAY.sunColor).lerp(_todColA.set(STYLE_NIGHT.sunColor), k);
    if (goldenW > 0.01) sun.color.lerp(_todGoldenSun, goldenW * 0.72);
    sun.intensity = THREE.MathUtils.lerp(STYLE_DAY.sunIntensity, STYLE_NIGHT.sunIntensity, k) * (1 - goldenW * 0.14);
    fillLight.color.set(STYLE_DAY.fillColor).lerp(_todColA.set(STYLE_NIGHT.fillColor), k);
    fillLight.intensity = THREE.MathUtils.lerp(STYLE_DAY.fillIntensity, STYLE_NIGHT.fillIntensity, k);
    rimLight.color.set(STYLE_DAY.rimColor).lerp(_todColA.set(STYLE_NIGHT.rimColor), k);
    if (goldenW > 0.01) rimLight.color.lerp(_todGoldenRim, goldenW * 0.55);
    rimLight.intensity = THREE.MathUtils.lerp(STYLE_DAY.rimIntensity, STYLE_NIGHT.rimIntensity, k);
    renderer.toneMappingExposure = THREE.MathUtils.lerp(STYLE_DAY.exposure, STYLE_NIGHT.exposure, k) + goldenW * 0.08;
    invalidateShadows();
    groundMat.color.copy(surroundGroundTint).multiplyScalar(THREE.MathUtils.lerp(1, 0.35, k));
    apronMat.color.setScalar(THREE.MathUtils.lerp(1, 0.55, k));
    group.traverse((node) => {
      if (node.isMesh) node.receiveShadow = k < 0.5;
      if (!node.material) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((mat) => {
        if (!mat.emissive) return;
        if (node.userData?.lampHead) {
          mat.emissive.set('#fff3c4'); mat.emissiveIntensity = THREE.MathUtils.lerp(0.65, 2.5, k);
        } else if (isFenceKind(node.userData?.sp3?.meta?.kind) || node.userData?.sp3?.meta?.mark || node.userData?.sp3?.type === 'line') {
          mat.emissive.set(node.userData?.sp3?.type === 'line' ? '#fafafa' : '#b8c0c8');
          mat.emissiveIntensity = THREE.MathUtils.lerp(0.05, 0.25, k);
        }
      });
    });
    surroundNight.forEach(({ material, type }) => {
      material.emissiveIntensity = THREE.MathUtils.lerp(0, type === 'window' ? 1.1 : 1.6, k);
    });
    nightLightRefs.forEach(({ spot, pool }) => {
      spot.intensity = 8 * k;
      pool.material.opacity = 0;
    });
  }

  function enterKidEyeView() {
    const L = num0(state.config?.dims, 'l', 20), W = num0(state.config?.dims, 'w', 12);
    state.view = 'perspective';
    controls.maxPolarAngle = 1.62;
    const camX = -L * 0.28;
    const camZ = W * 0.30;
    const camY = Math.max(0, terrainField.heightAt(camX, camZ)) + 1.45;
    const pond = terrainField.getPond();
    const tgtX = pond ? pond.cx * 0.45 : L * 0.08;
    const tgtZ = pond ? pond.cz * 0.45 : -W * 0.08;
    const fromP = camera.position.clone();
    const fromT = controls.target.clone();
    const toP = new THREE.Vector3(camX, camY, camZ);
    const toT = new THREE.Vector3(tgtX, 1.15, tgtZ);
    cameraTween = { fromP, toP, fromT, toT, start: typeof performance !== 'undefined' ? performance.now() : Date.now(), duration: 950 };
    syncToolbar();
  }
  const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
  if (cs && cs.position === 'static') el.style.position = 'relative';
  if (cs && (!el.clientHeight || parseFloat(cs.height) === 0)) el.style.minHeight = el.style.minHeight || '320px';
  el.classList.add('sp3d-host');
  ensureStyles();
  const toolbar = document.createElement('div');
  toolbar.className = 'sp3d-toolbar';
  const PRIMARY_BTNS = [['perspective', 'perspective'], ['top', 'top'], ['fit', 'fit'], ['shuffle', 'shuffle'], ['reset', 'reset'], ['fullscreen', 'fullscreen']];
  const SECONDARY_BTNS = [['dims', 'dims'], ['safety', 'safetyZones'], ['kids', 'kids'], ['night', 'night']];
  const makeToolbarBtn = ([act, key]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sp3d-btn';
    b.dataset.sp3d = act;
    b.textContent = tr(key);
    b.title = tr(key);
    return b;
  };
  PRIMARY_BTNS.forEach((def) => toolbar.appendChild(makeToolbarBtn(def)));
  const moreWrap = document.createElement('div');
  moreWrap.className = 'sp3d-more-wrap';
  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'sp3d-btn sp3d-more-btn';
  moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.title = 'Още опции';
  moreBtn.textContent = '⋯';
  const moreMenu = document.createElement('div');
  moreMenu.className = 'sp3d-more-menu';
  moreMenu.hidden = true;
  SECONDARY_BTNS.forEach((def) => moreMenu.appendChild(makeToolbarBtn(def)));
  // Kid-eye immersive ground-level camera button
  const kidEyeBtn = document.createElement('button');
  kidEyeBtn.type = 'button';
  kidEyeBtn.className = 'sp3d-btn';
  kidEyeBtn.dataset.sp3d = 'kideye';
  kidEyeBtn.textContent = 'Разходка';
  kidEyeBtn.title = 'Камера на нивото на детето в парка';
  moreMenu.appendChild(kidEyeBtn);

  // Smooth Time-of-Day slider (Morning / Noon / Golden Hour / Night)
  const todWrap = document.createElement('div');
  todWrap.className = 'sp3d-surround';
  todWrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;padding-top:6px;border-top:1px solid rgba(128,128,128,.22);';
  const todHead = document.createElement('div');
  todHead.style.cssText = 'display:flex;justify-content:space-between;align-items:center;font-size:11px;opacity:.85;';
  const todTitle = document.createElement('span');
  todTitle.textContent = 'Час на деня';
  const todLabelEl = document.createElement('span');
  todLabelEl.textContent = state.night ? '22:00' : '13:30';
  todHead.append(todTitle, todLabelEl);
  const todSliderEl = document.createElement('input');
  todSliderEl.type = 'range';
  todSliderEl.min = '0'; todSliderEl.max = '23.9'; todSliderEl.step = '0.1';
  todSliderEl.value = String(currentHour);
  todSliderEl.style.cssText = 'width:100%;accent-color:#e08f3d;cursor:pointer;';
  todSliderEl.addEventListener('input', () => applyTimeOfDay(parseFloat(todSliderEl.value)));
  const todPresets = document.createElement('div');
  todPresets.style.cssText = 'display:flex;gap:4px;margin-top:2px;';
  [['07:30', 7.5], ['13:30', 13.5], ['17:45', 17.75], ['22:00', 22.0]].forEach(([lbl, hr]) => {
    const pb = document.createElement('button');
    pb.type = 'button';
    pb.className = 'sp3d-btn';
    pb.style.cssText = 'flex:1;padding:2px 4px;font-size:10px;';
    pb.textContent = lbl;
    pb.title = hr === 17.75 ? 'Златен час' : lbl;
    pb.addEventListener('click', (ev) => { ev.stopPropagation(); applyTimeOfDay(hr); });
    todPresets.appendChild(pb);
  });
  todWrap.append(todHead, todSliderEl, todPresets);
  moreMenu.appendChild(todWrap);

  const surroundWrap = document.createElement('div');
  surroundWrap.className = 'sp3d-surround';
  const surroundTitle = document.createElement('span');
  surroundTitle.className = 'sp3d-surround-title';
  surroundTitle.textContent = tr('surround');
  surroundWrap.appendChild(surroundTitle);
  [['field', 'surroundField'], ['village', 'surroundVillage'], ['suburb', 'surroundSuburb']].forEach(([kind, label]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'sp3d-btn';
    b.dataset.sp3d = 'surround:' + kind;
    b.textContent = tr(label); b.title = tr(label);
    surroundWrap.appendChild(b);
  });
  moreMenu.appendChild(surroundWrap);
  moreWrap.appendChild(moreBtn);
  moreWrap.appendChild(moreMenu);
  toolbar.appendChild(moreWrap);
  moreBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const open = moreMenu.hidden;
    moreMenu.hidden = !open;
    moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    moreBtn.classList.toggle('active', open);
  });
  const closeMoreMenu = (ev) => {
    if (moreMenu.hidden || moreWrap.contains(ev.target)) return;
    moreMenu.hidden = true;
    moreBtn.setAttribute('aria-expanded', 'false');
    moreBtn.classList.remove('active');
  };
  el.addEventListener('pointerdown', closeMoreMenu);
  toolbar.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-sp3d]');
    if (!b) return;
    cancelFocusReturn();
    const act = b.dataset.sp3d;
    if (act === 'perspective') { controls.maxPolarAngle = 1.555; setView('perspective'); }
    else if (act === 'top') setView('top');
    else if (act === 'kideye') enterKidEyeView();
    else if (act === 'fit') { controls.maxPolarAngle = 1.555; doFit(true); }
    else if (act === 'shuffle') {
      if (onShuffle) onShuffle();
      else {
        const nextCfg = { ...(state.config || {}), layoutVariant: ((state.config && state.config.layoutVariant) || 0) + 1 };
        rebuild(nextCfg, false);
      }
    }
    else if (act === 'reset') {
      if (selectedUnit) {
        selectedUnit.rotY = 0; selectedUnit.elev = 0; selectedUnit.tiltX = 0; selectedUnit.tiltZ = 0;
        applyTransform(selectedUnit, selectedUnit.baseX, selectedUnit.baseZ, 0, 0, 0, 0, false);
        commitTransform(selectedUnit);
      } else {
        controls.maxPolarAngle = 1.555;
        doFit(true);
        resetProps();
      }
    }
    else if (act === 'dims') toggleDims();
    else if (act === 'safety') { state.safetyZones = !state.safetyZones; rebuildSafetyZones(); syncToolbar(); }
    else if (act === 'kids') { state.kids = !state.kids; syncPlayKids(); syncSportMatch(); syncToolbar(); }
    else if (act === 'night') {
      setNight(!state.night);
      currentHour = state.night ? 22.0 : 13.5;
      if (todSliderEl) todSliderEl.value = String(currentHour);
      if (todLabelEl) todLabelEl.textContent = state.night ? '22:00' : '13:30';
    }
    else if (act.startsWith('surround:')) setSurround(act.slice(9));
    else if (act === 'fullscreen') setFullscreen(!state.fs);
  });

  /* ── (re)build scene content from config ── */
  let fadeStart = 0;
  let fadeEnabled = true;
  let rebuildCount = 0;
  let staticSceneKey = null;
  const unitObjects = new Map();
  const unitSignatures = new Map();
  const fadeMats = [];
  const pendingDispose = [];
  const fenceMorphs = [];
  const lightingPops = [];
  const settleDrops = [];
  let lastModelOrganic = null;
  const billboards = [];
  const propRoots = [];
  const propBodies = [];
  let propHover = null;
  let activeBodies = 0;
  let lastPropTick = 0;
  const pointerTrail = [];
  const photoCards = [];
  const unitSprings = createSpringTracker();
  const propGeo = {
    ball: new THREE.SphereGeometry(1, 16, 10),
    disc: new THREE.CylinderGeometry(1, 1, 0.035, 24),
    torus: new THREE.TorusGeometry(0.14, 0.02, 8, 24),
    plane: new THREE.PlaneGeometry(1, 1),
    rod: new THREE.CylinderGeometry(0.02, 0.02, 1, 8),
    bird: new THREE.BoxGeometry(0.28, 0.025, 0.035)
  };
  const propMat = {
    football: null, basketball: null, volleyball: null, tennis: null,
    generic: null, dark: null, bright: null, shadow: null
  };

  function propTexture(kind) {
    const key = 'prop|' + kind;
    if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
    const S = 128, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, S, S);
    if (kind === 'football') {
      g.fillStyle = '#f8fafc'; g.fillRect(0, 0, S, S);
      g.fillStyle = '#17202b';
      for (const [x, y] of [[32, 32], [96, 34], [64, 96], [18, 92], [110, 92]]) {
        g.beginPath(); g.moveTo(x, y - 10); g.lineTo(x + 9, y - 3); g.lineTo(x + 6, y + 9); g.lineTo(x - 6, y + 9); g.lineTo(x - 9, y - 3); g.closePath(); g.fill();
      }
      g.strokeStyle = '#94a3b8'; g.lineWidth = 2; g.strokeRect(8, 8, S - 16, S - 16);
    } else if (kind === 'basketball') {
      g.fillStyle = '#e87924'; g.fillRect(0, 0, S, S);
      g.strokeStyle = '#111827'; g.lineWidth = 5;
      g.beginPath(); g.arc(64, 64, 44, 0, Math.PI * 2); g.moveTo(8, 64); g.lineTo(120, 64); g.moveTo(64, 8); g.lineTo(64, 120); g.stroke();
    } else if (kind === 'tennis') {
      g.fillStyle = '#d9f044'; g.fillRect(0, 0, S, S);
      g.strokeStyle = '#f8fafc'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 42, -1.1, 1.1); g.stroke();
    } else {
      g.fillStyle = '#f7fbff'; g.fillRect(0, 0, S, S);
      g.fillStyle = '#facc15'; g.fillRect(0, S * 0.33, S, S * 0.34);
      g.fillStyle = '#2563eb'; g.fillRect(S * 0.33, 0, S * 0.34, S);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    TEX_CACHE.set(key, tex); CACHED_TEX.add(tex);
    return tex;
  }

  function makePropMaterials() {
    if (propMat.football) return;
    const ball = (kind, color) => new THREE.MeshStandardMaterial({ color: new THREE.Color(color), map: propTexture(kind), roughness: 0.45, metalness: 0.02 });
    propMat.football = ball('football', '#ffffff');
    propMat.basketball = ball('basketball', '#e87924');
    propMat.tennis = ball('tennis', '#d9f044');
    propMat.volleyball = ball('volleyball', '#ffffff');
    propMat.generic = standardMaterial('#b8c2cc', 'plastic');
    propMat.dark = standardMaterial('#17202b', 'default');
    propMat.dark.map = gridTexture('ortho');
    propMat.dark.needsUpdate = true;
    propMat.bright = standardMaterial('#f97316', 'plastic');
    propMat.shadow = new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  }

  function addPropShadow(root, radius) {
    const shadow = contactShadow(radius * 2.2, radius * 1.15);
    shadow.geometry.dispose();
    shadow.geometry = propGeo.plane;
    shadow.material.dispose();
    shadow.material = propMat.shadow;
    shadow.position.y = -root.position.y + 0.008;
    shadow.scale.set(radius * 2.2, radius * 1.15, 1);
    shadow.userData.propShadow = true;
    root.add(shadow);
    root.userData.shadow = shadow;
  }

  function markPropMesh(root, mesh, ball = false) {
    mesh.userData = { ...(mesh.userData || {}), propRoot: root };
    (root.userData.propMeshes || (root.userData.propMeshes = [])).push({
      mesh, baseScale: mesh.scale.clone(), basePos: mesh.position.clone(), ball
    });
    return mesh;
  }

  function addBall(x, z, radius, kind, index) {
    const root = new THREE.Group();
    root.name = 'hero-ball-' + index;
    root.position.set(x, radius, z);
    root.userData = {
      prop: true, propKind: 'ball', ballType: kind, radius,
      visualBoost: kind === 'basketball' ? 1.35 : 1.15,
      default: [x, radius, z], index, rimAwarded: false
    };
    const mesh = new THREE.Mesh(propGeo.ball, propMat[kind]);
    mesh.scale.setScalar(radius);
    markPropMesh(root, mesh, true);
    root.add(mesh);
    addPropShadow(root, radius);
    PROPS.add(root); propRoots.push(root); propBodies.push(root.userData);
    return root;
  }

  function addFrisbee(x, z, index) {
    const root = new THREE.Group();
    root.name = 'hero-frisbee';
    root.position.set(x, 0.04, z);
    root.userData = { prop: true, propKind: 'frisbee', radius: 0.0175, default: [x, 0.04, z], index, rimAwarded: false };
    const mesh = new THREE.Mesh(propGeo.disc, propMat.bright);
    mesh.scale.set(0.14, 1, 0.14);
    mesh.position.y = -0.0175; markPropMesh(root, mesh, true); root.add(mesh);
    addPropShadow(root, 0.14);
    PROPS.add(root); propRoots.push(root); propBodies.push(root.userData);
    return root;
  }

  function addRacket(x, z, index) {
    const root = new THREE.Group();
    root.name = 'hero-racket'; root.position.set(x, 0.02, z);
    root.userData = { prop: true, propKind: 'racket', default: [x, 0.02, z], index, swingFrom: 0, swingTo: 0, swingT: 0 };
    const head = new THREE.Mesh(propGeo.torus, propMat.dark);
    head.rotation.x = HPI; head.position.y = 0.06; markPropMesh(root, head);
    const strings = new THREE.Mesh(propGeo.plane, propMat.dark);
    strings.scale.set(0.23, 0.23, 1); strings.rotation.x = -HPI; strings.position.y = 0.06; markPropMesh(root, strings);
    const handle = new THREE.Mesh(propGeo.rod, propMat.dark);
    handle.scale.y = 0.3; handle.rotation.x = HPI; handle.position.set(0, 0.04, 0.28); markPropMesh(root, handle);
    /* forgiving grab target over the whole racket footprint */
    const grab = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.5, 12),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    grab.position.set(0, 0.25, 0.1); markPropMesh(root, grab);
    root.add(head, strings, handle, grab); addPropShadow(root, 0.18);
    PROPS.add(root); propRoots.push(root);
    return root;
  }

  function addKettlebell(x, z, index) {
    const root = new THREE.Group();
    root.name = 'hero-kettlebell'; root.position.set(x, 0, z);
    root.userData = { prop: true, propKind: 'kettlebell', heavy: true, default: [x, 0, z], index };
    const body = new THREE.Mesh(propGeo.ball, propMat.generic);
    body.scale.setScalar(0.12); body.position.y = 0.12; markPropMesh(root, body);
    const handle = new THREE.Mesh(propGeo.torus, propMat.dark);
    handle.scale.set(0.72, 1.2, 0.72); handle.position.y = 0.29; markPropMesh(root, handle);
    root.add(body, handle); addPropShadow(root, 0.14);
    PROPS.add(root); propRoots.push(root);
    return root;
  }

  function addAmbientLife(L, W) {
    const seed = Math.round(L * 100) * 7919 + Math.round(W * 100);
    const rnd = mulberry32(seed);
    for (let i = 0; i < 4 + Math.floor(rnd() * 3); i++) {
      const root = new THREE.Group();
      const baseA = rnd() * Math.PI * 2;
      const bird = { phase: rnd() * Math.PI * 2, rx: L * (0.25 + rnd() * 0.16), rz: W * (0.22 + rnd() * 0.15), cy: 9 + rnd() * 5, speed: 0.00032 + rnd() * 0.00018 };
      root.position.set(Math.cos(baseA) * bird.rx, bird.cy, Math.sin(baseA) * bird.rz);
      const bodyMat = i % 2 === 0 ? propMat.dark : standardMaterial('#5e6670', 'default');
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.18, 4, 7), bodyMat);
      body.rotation.x = HPI; root.add(body);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 4), bodyMat);
      tail.rotation.x = -HPI; tail.scale.set(1.2, 1.0, 0.22); tail.position.z = -0.16; root.add(tail);
      const wingPivots = [];
      for (const side of [-1, 1]) {
        const wL = new THREE.Group();
        wL.position.set(side * 0.025, 0.01, 0.02);
        const inner = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.014, 0.095), bodyMat);
        inner.position.set(side * 0.11, 0, -0.01); inner.rotation.y = side * 0.12; wL.add(inner);
        const tipPiv = new THREE.Group();
        tipPiv.position.set(side * 0.22, 0, -0.02);
        const outer = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.010, 0.065), bodyMat);
        outer.position.set(side * 0.095, 0, -0.02); outer.rotation.y = side * 0.30; tipPiv.add(outer);
        wL.add(tipPiv);
        root.add(wL);
        wingPivots.push({ side, root: wL, tip: tipPiv });
      }
      root.userData = { ambient: 'bird', bird, wingPivots, base: rnd() * Math.PI * 2 };
      PROPS.add(root);
    }
    const beds = lastModelOrganic?.pathNet?.beds;
    const flowers = Array.isArray(beds) && beds.length
      ? beds.map((b) => [b.cx, b.cz])
      : [[-Math.min(L, W) * 0.16, Math.min(L, W) * 0.14], [Math.min(L, W) * 0.18, -Math.min(L, W) * 0.12]];
    flowers.forEach(([x, z], bi) => {
      for (let i = 0; i < 3; i++) {
        const root = new THREE.Group();
        const a = rnd() * Math.PI * 2;
        root.userData = { ambient: 'butterfly', phase: a, radius: 0.35 + rnd() * 0.25, cx: x, cz: z, speed: 0.0007 + rnd() * 0.0003 };
        root.position.set(x + Math.cos(a) * root.userData.radius, 0.75 + rnd() * 0.25, z + Math.sin(a) * root.userData.radius);
        const l = new THREE.Mesh(propGeo.plane, propMat.bright), r = new THREE.Mesh(propGeo.plane, propMat.bright);
        l.scale.set(0.06, 0.09, 1); r.scale.set(0.06, 0.09, 1); l.position.x = -0.045; r.position.x = 0.045;
        l.rotation.y = HPI * 0.25; r.rotation.y = -HPI * 0.25; root.add(l, r); PROPS.add(root);
      }
    });
  }

  function buildProps(cfg, L, W) {
    makePropMaterials();
    const sport = String(cfg.sport || '').toLowerCase();
    let i = 0;
    const liveMatch = !!state.kids && MATCH_SPORTS.has(sport);
    if (/^football(5|7|11)$/.test(sport)) {
      if (!liveMatch) { addBall(0, 0, 0.11, 'football', i++); addBall(L * 0.42, 0, 0.11, 'football', i++); }
    } else if (sport === 'basketball') {
      if (!liveMatch) addBall(0, -W * 0.25, 0.12, 'basketball', i++);
    } else if (sport === 'volleyball') {
      if (!liveMatch) addBall(0, W * 0.22, 0.105, 'volleyball', i++);
    } else if (sport === 'tennis') {
      addBall(-L * 0.38, -W * 0.34, 0.06, 'tennis', i++);
      addBall(-L * 0.32, -W * 0.34, 0.06, 'tennis', i++);
      addBall(-L * 0.26, -W * 0.34, 0.06, 'tennis', i++);
      addRacket(-L * 0.18, -W * 0.29, i++);
    } else if (sport === 'multisport') {
      if (!liveMatch) { addBall(-L * 0.18, 0, 0.11, 'football', i++); addBall(L * 0.18, 0, 0.12, 'basketball', i++); }
    } else if (sport === 'street_workout') {
      addKettlebell(-W * 0.2, 0, i++);
      const root = new THREE.Group(); root.name = 'hero-medicine-ball'; root.position.set(W * 0.2, 0.13, 0);
      root.userData = { prop: true, propKind: 'ball', ballType: 'generic', heavy: true, radius: 0.13, visualBoost: 1.2, default: [W * 0.2, 0.13, 0], index: i++, rimAwarded: false };
      const mesh = new THREE.Mesh(propGeo.ball, propMat.generic); mesh.scale.setScalar(0.13); markPropMesh(root, mesh, true); root.add(mesh);
      addPropShadow(root, 0.15); PROPS.add(root); propRoots.push(root); propBodies.push(root.userData);
    } else if (sport === 'open_park') {
      addAmbientLife(L, W);
      const pond = terrainField.getPond();
      const safeSpot = (tx, tz) => {
        if (pond && Math.hypot(tx - pond.cx, tz - pond.cz) < pond.r * 1.45) {
          return [-tx, tz];
        }
        return [tx, tz];
      };
      const [bx, bz] = safeSpot(-Math.min(L * 0.14, 5.2), Math.min(W * 0.12, 3.6));
      const [fx, fz] = safeSpot(Math.min(L * 0.16, 6.0), -Math.min(W * 0.12, 3.2));
      addBall(bx, bz, 0.115, 'football', i++);
      addFrisbee(fx, fz, i++);
    }
  }

  function propVisualScale() {
    const distance = camera.position.distanceTo(controls.target);
    return THREE.MathUtils.clamp(distance * 0.02, 1.0, 1.6);
  }

  function applyPropVisualScale(root, scale) {
    const meshes = root.userData && root.userData.propMeshes;
    if (!meshes) return;
    const factor = scale * (root.userData.visualBoost || 1) * (root === propHover ? 1.08 : 1);
    for (const entry of meshes) {
      if (!entry.mesh.parent) continue;
      entry.mesh.scale.copy(entry.baseScale).multiplyScalar(factor);
      if (entry.ball) {
        const r = root.userData.radius || 0.04;
        const centerY = Math.max(root.position.y, r * factor);
        entry.mesh.position.set(entry.basePos.x, centerY - root.position.y, entry.basePos.z);
      } else {
        entry.mesh.position.copy(entry.basePos).multiplyScalar(factor);
      }
    }
  }

  function setPropHover(root) {
    if (propHover === root) return;
    if (propHover) {
      propHover.traverse((o) => { if (o.material?.emissive) o.material.emissive.set('#000000'); });
    }
    propHover = root;
    if (root) {
      root.traverse((o) => { if (o.material?.emissive) { o.material.emissive.set('#38bdf8'); o.material.emissiveIntensity = 0.22; } });
    }
  }

  function pickProp(e) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1; ndc.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
    ray.setFromCamera(ndc, camera);
    let hits = [];
    try { hits = ray.intersectObjects(PROPS.children, true); } catch (_) { return null; }
    for (const h of hits) {
      let n = h.object;
      while (n && n !== PROPS) {
        if (n.userData?.prop && !n.userData.ambient) return n;
        n = n.parent;
      }
    }
    let nearest = null, nearestPx = 22;
    const pointer = new THREE.Vector2(e.clientX, e.clientY);
    const projected = new THREE.Vector3();
    for (const root of propRoots) {
      if (!root.userData?.ballType && root.userData?.propKind !== 'frisbee') continue;
      root.getWorldPosition(projected).project(camera);
      const sx = r.left + (projected.x + 1) * r.width / 2;
      const sy = r.top + (-projected.y + 1) * r.height / 2;
      const px = Math.hypot(pointer.x - sx, pointer.y - sy);
      if (px < nearestPx) { nearestPx = px; nearest = root; }
    }
    if (nearest) return nearest;
    return null;
  }

  function pointerVelocity() {
    if (pointerTrail.length < 2) return new THREE.Vector3();
    const first = pointerTrail[0], last = pointerTrail[pointerTrail.length - 1];
    const span = last.t - first.t;
    if (span < 8) return new THREE.Vector3();
    const v = new THREE.Vector3(
      (last.x - first.x) / (span / 1000), 0, (last.z - first.z) / (span / 1000)
    );
    if (v.length() > 14) v.setLength(14);
    return v;
  }

  function activateBody(b) {
    if (!b.active) { b.active = true; activeBodies++; }
  }

  function kickBody(root, hit, pv) {
    const b = root && root.userData;
    if (!b || !['ball', 'frisbee'].includes(b.propKind)) return;
    const speed = pv && pv.length();
    b.rimAwarded = false;
    b.prevY = root.position.y;
    if (speed > 1.2) {
      const mass = b.heavy ? 0.25 :
        ({ basketball: 0.9, football: 0.9, volleyball: 0.9, tennis: 1.1 }[b.ballType] || 0.9);
      const horizontal = pv.clone().multiplyScalar(b.propKind === 'frisbee' ? 1.2 : 1);
      b.velocity = horizontal.multiplyScalar(mass);
      b.velocity.y = b.heavy ? Math.min(0.6, speed * 0.35) :
        b.propKind === 'frisbee' ? 1.5 : THREE.MathUtils.clamp(speed * 0.35, 0.4, 4.5);
      b.lastKickT = typeof performance !== 'undefined' ? performance.now() : Date.now();
      activateBody(b);
      return;
    }
    const dx = root.position.x - (hit?.x || root.position.x), dz = root.position.z - (hit?.z || root.position.z);
    const len = Math.hypot(dx, dz) || 1;
    const cam = camera.getWorldDirection(new THREE.Vector3()); cam.y = 0; cam.normalize();
    const dir = new THREE.Vector3(dx / len, 0, dz / len).multiplyScalar(0.65).add(cam.multiplyScalar(0.35)).normalize();
    root.position.x += dir.x * 0.01;
    root.position.z += dir.z * 0.01;
    b.velocity = new THREE.Vector3(dir.x * 7.5, b.propKind === 'frisbee' ? 2 : 4, dir.z * 7.5);
    activateBody(b);
  }

  function hitRacket(root, pv) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (root.userData.racketT && now - root.userData.racketT < 300) return;
    root.userData.racketT = now;
    root.userData.racketHit = true;
    if (pv && pv.length() > 1.2) {
      root.userData.swingFrom = root.rotation.y;
      root.userData.swingTo = Math.atan2(pv.x, pv.z);
      root.userData.swingT = now;
    }
    for (const p of propRoots) {
      if (p.userData?.ballType === 'tennis' && p.position.distanceTo(root.position) < 1.5) {
        const dir = pv && pv.length() > 1.2 ? pv.clone() : new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        dir.y = 0; dir.normalize();
        p.userData.velocity = dir.multiplyScalar(pv && pv.length() > 1.2 ? 1.3 * pv.length() : 7);
        p.userData.velocity.y = pv && pv.length() > 1.2 ? THREE.MathUtils.clamp(pv.length() * 0.4, 1, 4) : 3.2;
        p.userData.prevY = p.position.y;
        p.userData.rimAwarded = false;
        activateBody(p.userData);
      }
    }
  }

  function rimTargets() {
    const rims = [];
    group.traverse((node) => {
      const meta = node.userData?.sp3?.meta;
      if (node.isMesh && meta?.part === 'rim') {
        rims.push({ pos: node.getWorldPosition(new THREE.Vector3()), radius: meta.rimR || 0.225 });
      }
    });
    return rims;
  }

  function spawnConfetti(pos) {
    if (reducedMotion) return;
    const colors = ['#f97316', '#22c55e', '#3b82f6', '#eab308', '#ec4899'];
    for (let i = 0; i < 36; i++) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.06, 0.1),
        new THREE.MeshBasicMaterial({ color: colors[i % colors.length], transparent: true, side: THREE.DoubleSide })
      );
      mesh.position.copy(pos);
      mesh.userData.fx = {
        age: 0, maxAge: 1.6,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 2, (Math.random() - 0.5) * 3),
        spin: (Math.random() - 0.5) * 12
      };
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      FX.add(mesh);
    }
  }

  const _puffGeo = new THREE.SphereGeometry(0.065, 6, 5);
  function spawnDustBurst(x, y, z, color = '#d6cca8', count = 10, spread = 1.6) {
    if (reducedMotion || FX.children.length > 90) return;
    const n = Math.min(18, Math.max(4, count));
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72, depthWrite: false });
      const mesh = new THREE.Mesh(_puffGeo, mat);
      mesh.userData.sharedGeo = true;
      mesh.position.set(x, y + 0.04, z);
      const a = Math.random() * TAU;
      const spd = (0.35 + Math.random() * 0.95) * spread;
      mesh.userData.fx = {
        age: 0, maxAge: 0.55 + Math.random() * 0.45,
        velocity: new THREE.Vector3(Math.cos(a) * spd, 0.9 + Math.random() * 1.4 * (spread * 0.65), Math.sin(a) * spd),
        spin: 0,
        grow: 1.6 + Math.random() * 1.2,
      };
      FX.add(mesh);
    }
  }

  function scatterAmbientNear(x, z, radius = 9.0) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    for (let i = 0; i < PROPS.children.length; i++) {
      const root = PROPS.children[i];
      const b = root.userData;
      if (!b || (b.ambient !== 'bird' && b.ambient !== 'butterfly')) continue;
      if (Math.hypot(root.position.x - x, root.position.z - z) < radius) {
        b.scareUntil = now + 2600 + Math.random() * 1400;
      }
    }
  }

  function updateFx(dt) {
    const step = Math.min(0.05, Math.max(0, dt));
    for (let i = FX.children.length - 1; i >= 0; i--) {
      const mesh = FX.children[i], fx = mesh.userData.fx;
      if (!fx) continue;
      fx.age += step;
      fx.velocity.y -= (fx.grow ? 4.2 : 9.81) * step;
      mesh.position.addScaledVector(fx.velocity, step);
      if (fx.grow) {
        const s = 0.65 + (fx.age / fx.maxAge) * fx.grow;
        mesh.scale.setScalar(s);
        fx.velocity.x *= Math.max(0, 1 - 2.6 * step);
        fx.velocity.z *= Math.max(0, 1 - 2.6 * step);
      } else {
        mesh.rotation.x += fx.spin * step;
        mesh.rotation.y += fx.spin * 0.7 * step;
        mesh.rotation.z += fx.spin * 0.45 * step;
      }
      mesh.material.opacity = Math.max(0, (fx.grow ? 0.68 : 1) * (1 - fx.age / fx.maxAge));
      if (fx.age >= fx.maxAge) {
        FX.remove(mesh);
        if (!mesh.userData.sharedGeo) mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
  }

  function clearFx() {
    while (FX.children.length) {
      const mesh = FX.children.pop();
      if (!mesh.userData?.sharedGeo) mesh.geometry?.dispose();
      mesh.material?.dispose();
    }
  }

  function resetProps() {
    for (const root of propRoots) {
      const b = root.userData, d = b.default;
      root.position.set(d[0], d[1], d[2]); root.rotation.set(0, 0, 0);
      b.velocity = null; b.active = false; b.rimAwarded = false; b.prevY = root.position.y;
      if (b.shadow) b.shadow.material.opacity = 0.28;
    }
    activeBodies = 0; setPropHover(null); clearFx();
  }

  function updateProps(now, dt) {
    if (state.view === 'top') return;
    const totalDt = Math.min(0.05, Math.max(0, dt));
    const steps = Math.min(3, Math.max(1, Math.ceil(totalDt / (1 / 60))));
    const stepDt = totalDt / steps;
    const tSec = now * 0.001;
    if (activeBodies > 0) {
      const L = num0(state.config.dims, 'l', 20), W = num0(state.config.dims, 'w', 12);
      const fenced = configFenceOn(state.config);
      const rims = rimTargets();
      for (let step = 0; step < steps; step++) for (const root of propRoots) {
        const b = root.userData;
        if (!b.active || !b.velocity) continue;
        const radius = b.radius || 0.04;
        const prevY = root.position.y;
        const surf = terrainField.surfaceAt(root.position.x, root.position.z);
        const surfPhys = getSurfacePhysics(surf);
        const inWater = surf === 'water';
        const terrainY = inWater ? 0.014 : Math.max(0, terrainField.heightAt(root.position.x, root.position.z));
        const floor = terrainY + radius;

        // Gravity (plus gentle aerodynamic lift on frisbee, and buoyancy on water!)
        if (inWater && root.position.y <= 0.014 + radius * 0.85) {
          const depth = (0.014 + radius * 0.55) - root.position.y;
          b.velocity.y += (depth * 26.0 - 9.81 * 0.55) * stepDt;
          b.velocity.y *= Math.max(0, 1 - 4.2 * stepDt);
          // Drift softly along the shared park wind field
          const wf = windAt(root.position.x, root.position.z, tSec);
          b.velocity.x += wf.vx * 0.45 * stepDt;
          b.velocity.z += wf.vz * 0.45 * stepDt;
          // Continuous gentle wake ripple while moving across the pond
          if (Math.hypot(b.velocity.x, b.velocity.z) > 0.25 && (!b.lastWakeT || now - b.lastWakeT > 340)) {
            spawnWaterRipple(root.position.x, root.position.z, 0.55);
            b.lastWakeT = now;
          }
        } else {
          b.velocity.y += (b.propKind === 'frisbee' ? -3.1 : -9.81) * stepDt;
          // Frisbee catches gentle crosswind drift in flight
          if (b.propKind === 'frisbee' && root.position.y > floor + 0.12) {
            const wf = windAt(root.position.x, root.position.z, tSec);
            b.velocity.x += wf.vx * 0.35 * stepDt;
            b.velocity.z += wf.vz * 0.35 * stepDt;
          }
        }

        // First splash when entering the pond from above!
        if (inWater && !b.wasInWater && root.position.y <= 0.06 + radius) {
          spawnWaterRipple(root.position.x, root.position.z, 1.45);
          spawnDustBurst(root.position.x, 0.02, root.position.z, '#cdeaf7', 12, 1.8);
          scatterAmbientNear(root.position.x, root.position.z, 7.5);
        }
        b.wasInWater = inWater && root.position.y <= 0.06 + radius;

        root.position.addScaledVector(b.velocity, stepDt);
        const edgeX = fenced ? L / 2 - radius : L / 2 + 2;
        const edgeZ = fenced ? W / 2 - radius : W / 2 + 2;
        if (root.position.x < -edgeX || root.position.x > edgeX) { root.position.x = THREE.MathUtils.clamp(root.position.x, -edgeX, edgeX); b.velocity.x *= -0.55; }
        if (root.position.z < -edgeZ || root.position.z > edgeZ) { root.position.z = THREE.MathUtils.clamp(root.position.z, -edgeZ, edgeZ); b.velocity.z *= -0.55; }

        if (!inWater && root.position.y <= floor) {
          const impactV = -b.velocity.y;
          root.position.y = floor;
          if (b.velocity.y < 0) {
            const baseRest = b.heavy ? 0.15 : (b.propKind === 'frisbee' ? 0.16 : (b.ballType === 'basketball' ? 0.78 : b.ballType === 'tennis' ? 0.72 : 0.62));
            // Blend intrinsic ball bounciness with surface softness (sand absorbs, EPDM springs!)
            const effRest = Math.min(0.85, baseRest * (0.65 + surfPhys.restitution * 0.55));
            b.velocity.y *= -effRest;
            if (impactV > 1.8 && (!b.lastDustT || now - b.lastDustT > 260)) {
              spawnDustBurst(root.position.x, terrainY, root.position.z, surfPhys.dust, surf === 'sand' ? 9 : 6, 0.9);
              scatterAmbientNear(root.position.x, root.position.z, 5.5);
              b.lastDustT = now;
            }
          }
        }
        if (!inWater && root.position.y <= floor + 0.012) {
          // Real slope gravity rolling on grassy meadow berms!
          const n = terrainField.normalAt(root.position.x, root.position.z);
          if (Math.abs(n.x) > 0.01 || Math.abs(n.z) > 0.01) {
            b.velocity.x += n.x * 7.2 * stepDt;
            b.velocity.z += n.z * 7.2 * stepDt;
          }
          const fric = Math.max(0, 1 - (b.heavy ? 5.6 : surfPhys.friction) * stepDt);
          b.velocity.x *= fric; b.velocity.z *= fric;
        }
        const airDrag = Math.max(0, 1 - surfPhys.drag * stepDt);
        b.velocity.x *= airDrag;
        b.velocity.z *= airDrag;
        if (b.ballType === 'basketball' && !b.rimAwarded && b.velocity.y < 0 && prevY > 0) {
          for (const rim of rims) {
            if (prevY >= rim.pos.y && root.position.y <= rim.pos.y &&
              Math.hypot(root.position.x - rim.pos.x, root.position.z - rim.pos.z) < rim.radius * 0.9) {
              root.position.x = THREE.MathUtils.lerp(root.position.x, rim.pos.x, 0.5);
              root.position.z = THREE.MathUtils.lerp(root.position.z, rim.pos.z, 0.5);
              b.rimAwarded = true;
              spawnConfetti(rim.pos);
              break;
            }
          }
        }
        root.rotation.x += b.velocity.z * stepDt / Math.max(0.04, radius);
        root.rotation.z -= b.velocity.x * stepDt / Math.max(0.04, radius);
        if (b.shadow) {
          b.shadow.position.y = -root.position.y + floor + 0.008;
          b.shadow.material.opacity = (inWater ? 0.14 : 0.28) * Math.max(0, 1 - Math.max(0, root.position.y - floor) / 4);
        }
        b.prevY = root.position.y;
        if (!inWater && b.velocity.length() < 0.08 && root.position.y <= floor + 0.015) {
          b.velocity.set(0, 0, 0); b.active = false; b.rimAwarded = false; activeBodies = Math.max(0, activeBodies - 1);
        }
      }
    }

    // Playful kid-to-ball coupling: running kids occasionally kick a nearby resting/rolling ball!
    if (state.kids && PLAY_KIDS.length && propRoots.length) {
      for (const root of propRoots) {
        const b = root.userData;
        if (!b || b.propKind !== 'ball' || b.wasInWater) continue;
        if (now - (b.lastKickT || 0) < 1100) continue;
        for (let ki = 0; ki < PLAY_KIDS.length; ki++) {
          const kid = PLAY_KIDS[ki];
          if (kid.state !== 'approach' && kid.state !== 'celebrate') continue;
          const kp = kid.person.group.position;
          const d = Math.hypot(root.position.x - kp.x, root.position.z - kp.z);
          if (d < 0.78) {
            const dx = (root.position.x - kp.x) / (d || 1);
            const dz = (root.position.z - kp.z) / (d || 1);
            b.velocity = new THREE.Vector3(dx * 5.2, 2.2, dz * 5.2);
            b.lastKickT = now;
            b.rimAwarded = false;
            activateBody(b);
            spawnDustBurst(root.position.x, root.position.y, root.position.z, '#d6cca8', 5, 0.7);
            break;
          }
        }
      }
    }

    PROPS.children.forEach((root) => {
      const b = root.userData;
      const scared = b?.scareUntil && b.scareUntil > now;
      if (b?.ambient === 'bird') {
        const spdMul = scared ? 2.2 : 1.0;
        const a = now * b.bird.speed * spdMul + b.bird.phase;
        const rx = b.bird.rx * (scared ? 1.25 : 1);
        const rz = b.bird.rz * (scared ? 1.25 : 1);
        const climb = scared ? 3.2 : 0;
        const px = Math.cos(a) * rx;
        const pz = Math.sin(a) * rz;
        root.position.set(px, b.bird.cy + climb + Math.sin(a * 2) * 0.35, pz);
        // Align nose to tangent velocity + natural bank into the turn
        const vx = -Math.sin(a) * rx;
        const vz = Math.cos(a) * rz;
        root.rotation.set(0, Math.atan2(vx, vz), 0.22);
        root.scale.setScalar(1);
        if (b.wingPivots) {
          const glideWindow = scared ? 1.0 : (0.5 + 0.5 * Math.sin(now * 0.0009 + b.bird.phase * 2));
          const flapAmp = glideWindow > 0.38 ? 0.62 : 0.08;
          const flap = Math.sin(now / (scared ? 78 : 115) + b.bird.phase * 3) * flapAmp;
          const tipLag = Math.sin(now / (scared ? 78 : 115) + b.bird.phase * 3 - 0.65) * flapAmp * 0.7;
          for (const wp of b.wingPivots) {
            wp.root.rotation.z = wp.side * flap;
            wp.tip.rotation.z = wp.side * tipLag;
          }
        }
      } else if (b?.ambient === 'butterfly') {
        const spdMul = scared ? 2.8 : 1.0;
        const a = now * b.speed * spdMul + b.phase;
        const radMul = scared ? 2.2 : 1.0;
        const lift = scared ? 0.95 : 0;
        root.position.set(b.cx + Math.cos(a) * b.radius * radMul, 0.75 + lift + Math.sin(a * 2) * 0.12, b.cz + Math.sin(a) * b.radius * radMul);
        root.rotation.y = -a;
      }
      if (b?.swingT && now - b.swingT < 150) {
        const k = THREE.MathUtils.clamp((now - b.swingT) / 150, 0, 1);
        root.rotation.y = THREE.MathUtils.lerp(b.swingFrom, b.swingTo, 1 - Math.pow(1 - k, 3));
      }
      if (b?.racketHit && now - b.racketT < 800) root.rotation.z = Math.sin((now - b.racketT) / 800 * Math.PI) * 0.8;
    });
  }

  function replaceUnitTarget(oldObj, newObj, o) {
    if (!oldObj || !newObj) return;
    const key = o && o.meta ? unitKey(o.meta) : null;
    if (key && dragByUnit.has(key)) {
      const u = dragByUnit.get(key);
      const idx = u.targets.indexOf(oldObj);
      if (idx >= 0) u.targets[idx] = newObj;
      else u.targets.push(newObj);
      const offsetY = (o && o.pos && Number.isFinite(o.pos[1]) ? o.pos[1] : 0) - (u.elev || 0);
      u.targetOffsets.set(newObj, offsetY);
      newObj.position.set(u.baseX, (u.elev || 0) + offsetY, u.baseZ);
      newObj.rotation.order = 'YXZ';
      newObj.rotation.set(u.tiltX || 0, u.rotY || 0, u.tiltZ || 0);
    }
  }

  function applyPalette(grp, cols) {
    if (!grp || !cols || !cols.length) return;
    const parts = grp.userData?.paletteParts || [];
    parts.forEach((part) => {
      if (!part.material) return;
      const col = cols[part.userData.palette === 'a2' ? 1 : 0];
      if (part.userData.sharedMaterial) {
        const base = part.userData.sharedMaterial.clone();
        base.color.copy(col);
        part.userData.sharedMaterial = base;
        part.material.color.copy(col);
        const orig = originalMaterials.get(part.material);
        if (orig && orig.color) orig.color.copy(col);
        return;
      }
      part.material = part.material.clone();
      part.material.color.copy(col);
      part.material.needsUpdate = true;
    });
  }

  /* Product photography is shown as a floating reference card above the
     physical rig. The rig remains present even while either texture loads. */
  function handlePhoto(bmesh, o) {
    loadPhotoTexture(o.img || o.imgT, (tex, isErr) => {
      queueMicrotask(() => {
        if (!bmesh.parent || state.disposed) return;
        if (isErr || !tex || bmesh.userData.photoCardRef) return;
        const fp = o.meta?.fp || { h: o.size[1] || 1 };
        const card = new THREE.Sprite(new THREE.SpriteMaterial({
          map: photoCardTexture(tex), transparent: true, depthTest: false, depthWrite: false
        }));
        card.scale.set(0.35, 0.35, 1);
        card.position.set(0, (fp.h || 1) + 0.6, 0);
        card.userData = { sp3: o, photoCard: true };
        card.renderOrder = 80;
        bmesh.userData.photoCardRef = card;
        bmesh.add(card);
        extractPalette(o.imgT, (cols) => applyPalette(bmesh, cols));
      });
    });
  }

  /* Cutouts only provide rig colours now; the full photo remains the card. */
  function handleSprite(spr, o, L, W) {
    extractPalette(o.imgT, (cols) => {
      queueMicrotask(() => {
        if (spr.parent && !state.disposed) applyPalette(spr, cols);
      });
    });
    handlePhoto(spr, o);
  }

  function stableSceneKey(value) {
    if (Array.isArray(value)) return '[' + value.map(stableSceneKey).join(',') + ']';
    if (value && typeof value === 'object') {
      return '{' + Object.keys(value).filter((k) => k !== 'equipment').sort().map((k) => JSON.stringify(k) + ':' + stableSceneKey(value[k])).join(',') + '}';
    }
    if (typeof value === 'number' && Number.isFinite(value)) return String(Math.round(value * 1000) / 1000);
    return JSON.stringify(value);
  }
  function sceneStaticKey(cfg) {
    const c = cfg || {};
    const base = stableSceneKey(c);
    if (c.sport === 'open_park' || c.sport === 'street_workout') {
      // Include equipment ids+qtys (NOT pins!) so adding/removing items updates
      // planSeed & clears park trees, while dragging a pin stays in fast updateEquipment()
      const eqSig = Array.isArray(c.equipment)
        ? c.equipment.map((e) => `${e?.id ?? ''}:${e?.qty ?? 1}`).sort().join(',')
        : '';
      return base + '|eq=' + eqSig;
    }
    return base;
  }
  function sceneFacilityKey(cfg) {
    const copy = { ...(cfg || {}) };
    delete copy.fenceHeight;
    if (copy.fencing && typeof copy.fencing === 'object') copy.fencing = { ...copy.fencing, height: undefined };
    return stableSceneKey(copy);
  }
  function configFenceHeight(cfg) {
    return Number(cfg?.fenceHeight ?? cfg?.fencing?.height ?? 0);
  }
  function configFenceOn(cfg) {
    return configFenceHeight(cfg) > 0;
  }
  function unitSignature(o) {
    const meta = o.meta ? { ...o.meta } : null;
    if (meta) {
      delete meta.pinned;
      delete meta.clusterId;
      delete meta.focal;
      delete meta.planSeed;
    }
    return stableSceneKey({ ...o, pos: undefined, rotY: undefined, tiltX: undefined, tiltZ: undefined, meta });
  }
  function objectUnitGroups(objects) {
    const groups = new Map();
    for (const o of objects) {
      const m = o.meta;
      if (!m || (m.kind !== 'equipment' && m.kind !== 'halo') || dragIdOf(m) == null) continue;
      const key = unitKey(m);
      const row = groups.get(key) || { objects: [], signature: [] };
      row.objects.push(o);
      row.signature.push(unitSignature(o));
      groups.set(key, row);
    }
    groups.forEach((row) => { row.signature = row.signature.sort().join('|'); });
    return groups;
  }
  function removeUnitObjects(key) {
    const row = unitObjects.get(key);
    if (!row) return;
    for (const mesh of row.meshes) {
      if (mesh.parent) mesh.parent.remove(mesh);
      disposeChild(mesh);
    }
    unitObjects.delete(key);
    unitSignatures.delete(key);
    const u = dragByUnit.get(key);
    if (u) {
      if (selectedUnit === u) deselect();
      restoreHighlight(u);
      dragByUnit.delete(key);
      const i = dragUnits.indexOf(u);
      if (i >= 0) dragUnits.splice(i, 1);
    }
  }
  function applyModelUnit(u, row) {
    const main = row.objects.find((o) => o.meta?.kind === 'equipment') || row.objects[0];
    if (!main || !u) return;
    const elev = Number.isFinite(main.pos?.[1]) ? main.pos[1] : 0;
    applyTransform(u, main.pos[0], main.pos[2], elev, typeof main.rotY === 'number' ? main.rotY : u.rotY, typeof main.tiltX === 'number' ? main.tiltX : u.tiltX, typeof main.tiltZ === 'number' ? main.tiltZ : u.tiltZ, false);
  }
  function addUnitObjects(key, row, L, W, allowFade) {
    const meshes = [];
    fadeEnabled = !!allowFade;
    for (const o of row.objects) {
      const photoCb = o.type === 'billboard'
        ? (o.imgT ? ((m, oo) => handleSprite(m, oo, L, W)) : handlePhoto)
        : undefined;
      let mesh = null;
      try { mesh = buildObject(o, L, W, photoCb); } catch (_) { mesh = null; }
      if (!mesh) continue;
      mesh.userData.fadeAllowed = !!allowFade;
      collectFade(mesh, !!allowFade);
      registerDrag(mesh, o);
      if (mesh.userData?.billboard) {
        mesh.visible = state.view !== 'top';
        billboards.push(mesh);
      }
      if (o.meta?.kind === 'halo') buildTarget.add(mesh);
      else buildTarget.add(mesh);
      meshes.push(mesh);
    }
    fadeEnabled = false;
    unitObjects.set(key, { meshes, objects: row.objects });
    unitSignatures.set(key, row.signature);
  }

  function updateEquipment(cfg) {
    state.config = cfg || {};
    const L = num0(state.config.dims, 'l', 20), W = num0(state.config.dims, 'w', 12);
    let objects = [];
    try { objects = buildSceneModel(state.config, SCENE_SPECS) || []; } catch (_) { objects = []; }
    lastModelOrganic = objects.organic || null;
    const next = objectUnitGroups(objects);
    const selKey = selectedUnit ? selectedUnit.key : null;
    const selId = selectedUnit ? selectedUnit.id : null;
    for (const key of unitObjects.keys()) if (!next.has(key)) removeUnitObjects(key);
    for (const [key, row] of next) {
      const oldSig = unitSignatures.get(key);
      if (oldSig === row.signature) {
        const u = dragByUnit.get(key);
        if (u) applyModelUnit(u, row);
        continue;
      }
      removeUnitObjects(key);
      addUnitObjects(key, row, L, W, true);
      const u = dragByUnit.get(key);
      if (u) {
        applyModelUnit(u, row);
        // Weighted settle-in drop animation when a brand-new item lands on the park!
        if (!oldSig && !reducedMotion && u.targets && u.targets.length) {
          const baseYs = u.targets.map((m) => m.position.y);
          u.targets.forEach((m, i) => { m.position.y = baseYs[i] + 0.62; m.scale.set(0.95, 1.06, 0.95); });
          settleDrops.push({ targets: u.targets.slice(), baseYs, start: performance.now(), dur: 520 });
        }
      }
    }
    /* a rebuilt unit drops its drag record — restore the user's selection by
       key (or id) so the gizmo doesn't vanish mid-edit like rebuild() does */
    if (!selectedUnit && selKey) {
      const u = dragByUnit.get(selKey) || dragUnits.find(x => x.id === selId);
      if (u) selectUnit(u);
    }
    /* clear props before respawning — updateEquipment runs on every equipment
       change, and buildProps() appends a fresh set each time (balls multiply) */
    for (const root of [...PROPS.children]) { PROPS.remove(root); disposeChild(root); }
    propRoots.length = 0;
    propBodies.length = 0;
    activeBodies = 0;
    setPropHover(null);
    buildProps(state.config, L, W);
    propHintEl.style.display = propRoots.length && !selectedUnit ? 'block' : 'none';
    rebuildSafetyZones();
    syncPlayKids();
    syncSportMatch();
  }

  function isolateMaterials(root) {
    const seen = new Map();
    root.traverse((obj) => {
      if (!obj.material) return;
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      const cloned = list.map((mat) => {
        if (!mat || mat.isShaderMaterial || mat.alphaTest > 0) return mat;
        if (!seen.has(mat)) seen.set(mat, mat.clone());
        return seen.get(mat);
      });
      obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
    });
  }
  function queueFade(root, fromZero) {
    root.traverse((obj) => {
      if (!obj.material) return;
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      list.forEach((m) => {
        if (!m || m.userData?.fadeQueued || m.isShaderMaterial || m.alphaTest > 0 || m.userData?.__shared) return;
        m.userData = { ...(m.userData || {}), fadeQueued: true };
        const target = m.opacity == null ? 1 : m.opacity;
        const wasT = !!m.transparent;
        m.transparent = true;
        m.opacity = fromZero ? 0 : target;
        fadeMats.push({ m, from: fromZero ? 0 : target, to: fromZero ? target : 0, wasT });
      });
    });
  }
  function rebuild(cfg, first = false, opts = {}) {
    rebuildCount++;
    while (pendingDispose.length) {
      const stale = pendingDispose.shift();
      if (stale.parent) stale.parent.remove(stale);
      disposeChild(stale);
    }
    if (fadeMats.length) {
      for (let i = 0; i < fadeMats.length; i++) {
        const f = fadeMats[i];
        if (!f || !f.m) continue;
        f.m.opacity = f.to;
        f.m.transparent = f.wasT;
        if (f.m.userData) delete f.m.userData.fadeQueued;
      }
      fadeMats.length = 0;
    }
    state.config = cfg || {};
    const prevKey = selectedUnit ? selectedUnit.key : null;
    const prevId = selectedUnit ? selectedUnit.id : null;
    const oldGroup = group;
    const oldProps = first ? null : new THREE.Group();
    if (oldProps) {
      while (PROPS.children.length) oldProps.add(PROPS.children[0]);
      oldProps.name = 'sports-props-transition';
      scene.add(oldProps);
    }
    if (!drag.on) {
      dragUnits = [];
      dragByUnit = new Map();
    }
    ANIMATED.length = 0;
    while (PROPS.children.length) PROPS.remove(PROPS.children[PROPS.children.length - 1]);
    clearFx();
    pointerTrail.length = 0;
    while (dimsGroup.children.length) disposeChild(dimsGroup.children.pop());
    billboards.length = 0;
    unitObjects.clear();
    unitSignatures.clear();
    propRoots.length = 0;
    propBodies.length = 0;
    activeBodies = 0;
    const nextGroup = first ? oldGroup : new THREE.Group();
    nextGroup.name = 'sports-scene';
    buildTarget = nextGroup;
    if (first) while (nextGroup.children.length) disposeChild(nextGroup.children.pop());
    const L = num0(state.config.dims, 'l', 20), W = num0(state.config.dims, 'w', 12);
    let objects = [];
    try { objects = buildSceneModel(state.config, SCENE_SPECS) || []; } catch (_) { objects = []; }
    lastModelOrganic = objects.organic || null;
    // Extract exact inner park south/north entry anchors so outer zebra paths connect smoothly
    let entryAnchors = null;
    if (String(state.config?.sport || '') === 'open_park') {
      let southPt = null, northPt = null;
      for (const o of objects) {
        if (o && o.meta && o.meta.kind === 'path-ribbon' && Array.isArray(o.points) && o.points.length >= 2) {
          const id = o.meta.pathId;
          if (id === 'spine') {
            southPt = o.points[0];
            northPt = o.points[o.points.length - 1];
          } else if (id === 'entry_s') southPt = o.points[0];
          else if (id === 'entry_n') northPt = o.points[0];
        }
      }
      if (southPt || northPt) {
        entryAnchors = {
          southX: southPt ? southPt[0] : 0,
          southZ: southPt ? southPt[1] : (W / 2 + 0.4),
          northX: northPt ? northPt[0] : 0,
          northZ: northPt ? northPt[1] : -(W / 2 + 0.4),
        };
      }
    }
    updateEnvironment(L, W, undefined, entryAnchors);
    terrainField.reset(state.config.surface);
    equipPhysics.clear();
    innerWindHolders.length = 0;
    activePondWater = null;
    activePondLilies = null;
    activeGrassField = null;
    activeWindFx = null;
    if (String(state.config?.sport || '') === 'open_park') {
      activeWindFx = buildWindAtmosphere(L, W, planSeedFor(state.config));
      nextGroup.add(activeWindFx);
    }
    for (const o of objects) {
      terrainField.registerObject(o);
      let mesh = null;
      const photoCb = o.type === 'billboard'
        ? (o.imgT ? ((m, oo) => handleSprite(m, oo, L, W)) : handlePhoto)
        : undefined;
      try { mesh = buildObject(o, L, W, photoCb); } catch (_) { mesh = null; }
      if (!mesh) continue;
      registerRigPhysics(mesh, o);
      if (mesh.userData?.pondWater) activePondWater = mesh.userData.pondWater;
      if (mesh.userData?.pondLilies) activePondLilies = mesh.userData.pondLilies;
      mesh.userData.fadeAllowed = !!first;
      collectFade(mesh, !!first);
      registerDrag(mesh, o);
      if (mesh.userData?.billboard) {
        mesh.visible = state.view !== 'top';
        billboards.push(mesh);
      }
      if (o.meta && o.meta.kind === 'dim-line') dimsGroup.add(mesh);
      else buildTarget.add(mesh);
      if (o.meta && (o.meta.kind === 'equipment' || o.meta.kind === 'halo')) {
        const key = unitKey(o.meta);
        const row = unitObjects.get(key) || { meshes: [], objects: [] };
        row.meshes.push(mesh); row.objects.push(o);
        unitObjects.set(key, row);
      }
    }
    unitObjects.forEach((row, key) => { unitSignatures.set(key, objectUnitGroups(row.objects).get(key)?.signature || row.objects.map(unitSignature).sort().join('|')); });
    // Batch all inner park trees & shrubs into minimal InstancedMeshes (~14 draw calls total!)
    // grouped into static trunks/shadows + 4 gentle out-of-phase wind sway groups
    {
      nextGroup.updateMatrixWorld(true);
      const buckets = new Map();
      const emptyRoots = [];
      nextGroup.traverse((node) => {
        if (node.userData?.foliageRoot) emptyRoots.push(node);
        if (!node.isMesh || node.isInstancedMesh || !node.userData?.foliageBatch) return;
        const bTag = node.userData.foliageBatch;
        const key = bTag + '|' + node.geometry.uuid + '|' + node.material.uuid + '|' + (node.castShadow ? '1' : '0');
        if (!buckets.has(key)) buckets.set(key, { tag: bTag, geo: node.geometry, mat: node.material, cast: node.castShadow, recv: node.receiveShadow, list: [] });
        buckets.get(key).list.push(node);
      });
      const windHolders = new Map();
      for (const b of buckets.values()) {
        if (b.list.length < 2) continue;
        const inst = new THREE.InstancedMesh(b.geo, b.mat, b.list.length);
        inst.castShadow = b.cast;
        inst.receiveShadow = b.recv;
        inst.userData.instancedFoliage = true;
        b.list.forEach((m, i) => {
          inst.setMatrixAt(i, m.matrixWorld);
          m.removeFromParent();
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        if (b.tag.startsWith('wind')) {
          let holder = windHolders.get(b.tag);
          if (!holder) {
            holder = new THREE.Group();
            const wi = Number(b.tag.slice(4)) || 0;
            holder.userData.windSway = { phase: wi * 1.57, period: 3100 + wi * 420, amp: 0.0085, x: (wi - 1.5) * 9, z: ((wi % 2) - 0.5) * 14 };
            windHolders.set(b.tag, holder);
            innerWindHolders.push(holder);
            nextGroup.add(holder);
          }
          holder.add(inst);
        } else {
          nextGroup.add(inst);
        }
      }
      for (const r of emptyRoots) {
        if (!r.children.length && r.parent) r.parent.remove(r);
      }
    }
    buildProps(state.config, L, W);
    propHintEl.style.display = propRoots.length && !selectedUnit ? 'block' : 'none';
    group = nextGroup;
    if (!first && !opts.fenceMorph) {
      isolateMaterials(oldGroup);
      isolateMaterials(nextGroup);
      scene.add(nextGroup);
      queueFade(oldGroup, false);
      queueFade(nextGroup, true);
      if (oldProps && oldProps.children.length) {
        isolateMaterials(oldProps);
        queueFade(oldProps, false);
        isolateMaterials(PROPS);
        queueFade(PROPS, true);
        pendingDispose.push(oldProps);
      }
      pendingDispose.push(oldGroup);
      fadeStart = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    } else if (!first && opts.fenceMorph) {
      if (oldGroup.parent) oldGroup.parent.remove(oldGroup);
      disposeChild(oldGroup);
      if (oldProps) {
        if (oldProps.parent) oldProps.parent.remove(oldProps);
        disposeChild(oldProps);
      }
      scene.add(nextGroup);
      fadeStart = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    } else {
      collectFade(nextGroup, true);
      fadeStart = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    }
    buildTarget = group;
    fitSun();
    rebuildNightLights();
    if (qualityLevel > 0) applyQualityLevel(qualityLevel);
    applyNightMix(state.night ? 1 : 0);
    if (opts.lightingPop) {
      group.traverse((obj) => {
        if (obj.userData?.sp3?.meta?.part !== 'lamp') return;
        obj.scale.setScalar(0.85);
        lightingPops.push({ obj, start: performance.now() });
      });
    }
    if (opts.fenceMorph && !first) {
      const oldH = Math.max(0.1, +opts.oldFenceHeight || 1);
      const newH = Math.max(0.1, configFenceHeight(state.config) || 1);
      group.traverse((obj) => {
        if (!isFenceKind(obj.userData?.sp3?.meta?.kind)) return;
        obj.scale.y = oldH / newH;
        fenceMorphs.push({ obj, from: oldH / newH, to: 1, start: performance.now() });
      });
      for (let i = 0; i < fadeMats.length; i++) {
        const f = fadeMats[i];
        if (!f || !f.m) continue;
        f.m.opacity = f.to;
        f.m.transparent = f.wasT;
        if (f.m.userData) delete f.m.userData.fadeQueued;
      }
      fadeMats.length = 0;
    }
    staticSceneKey = sceneStaticKey(state.config);
    fadeEnabled = false;
    unitSprings.clear();
    polishUnitMaterials(group);
    photoCards.length = 0;
    group.traverse((node) => {
      if (node.userData?.photoCard === true) photoCards.push(node);
    });
    invalidateShadows();

    if (prevKey && dragByUnit.has(prevKey)) {
      selectUnit(dragByUnit.get(prevKey));
    } else if (prevId) {
      const match = dragUnits.find(u => u.id === prevId);
      if (match) selectUnit(match);
      else deselect();
    }
    rebuildSafetyZones();
    syncPlayKids();
    syncSportMatch();
  }

  function collectFade(obj, allowFade = true) {
    obj.traverse((c) => {
      if (!c.material) return;
      if (c.userData?.photoPlane) return;
      const m = c.material;
      if (m.isShaderMaterial || m.alphaTest > 0 || m.userData?.__shared) return;
      /* the async photo tiers push their own fade entry (t:1) when the texture
         is already cached — never let the generic sweep override that claim,
         else a post-commit rebuild leaves the sprite pinned at opacity 0 */
      if (fadeMats.some((f) => f.m === m)) return;
      if (allowFade) {
        fadeMats.push({ m, from: 0, to: m.opacity == null ? 1 : m.opacity, wasT: m.transparent });
        m.transparent = true;
        m.opacity = 0;
      }
    });
  }

  /* ── drag-to-place & 3D multi-axis transform internals ──────────────── */
  const dragIdOf = (m) => (m && (m.id != null ? m.id : m.eqId)) ?? null;
  const unitKey = (m) => String(dragIdOf(m)) + '|' + String(m.unit != null ? m.unit : (m.slot != null ? m.slot : (m.idx != null ? m.idx : 0)));
  function registerDrag(mesh, o) {
    if (!onPinDrop) return;
    const m = o.meta;
    if (!m || dragIdOf(m) == null) return;
    if (m.kind !== 'equipment' && m.kind !== 'halo') return;
    const key = unitKey(m);
    let u = dragByUnit.get(key);
    if (!u) {
      const initRot = typeof o.rotY === 'number' ? o.rotY : (o.pos[2] < 0 ? Math.PI : 0);
      const initElev = (o.pos && Number.isFinite(o.pos[1])) ? o.pos[1] : 0;
      const initTilt = typeof o.tiltX === 'number' ? o.tiltX : 0;
      const initTiltZ = typeof o.tiltZ === 'number' ? o.tiltZ : 0;
      const cfgEq = (state.config?.equipment || []).find((x) => String(x.id) === String(dragIdOf(m))) || null;
      u = {
        id: String(dragIdOf(m)),
        name: m.name || cfgEq?.name || m.id || 'Equipment',
        purp: m.purp || cfgEq?.purp || '',
        cat: m.cat || cfgEq?.cat || '',
        zone: m.zone || cfgEq?.zone || 0,
        pinned: !!m.pinned,
        q: m.q || 0,
        key,
        targets: [],
        halos: [],
        targetOffsets: new Map(),
        initX: o.pos[0],
        initZ: o.pos[2],
        baseX: o.pos[0],
        baseZ: o.pos[2],
        baseY: initElev,
        rotY: initRot,
        tiltX: initTilt,
        tiltZ: initTiltZ,
        elev: initElev,
        fp: m.fp || { w: o.size ? o.size[0] : 1.5, d: o.size ? o.size[2] : 1.0, h: o.size ? o.size[1] : 1.5 }
      };
      dragByUnit.set(key, u);
      dragUnits.push(u);
    }
    if (m.kind === 'halo') {
      u.halos.push(mesh);
    } else {
      if (typeof o.rotY === 'number') u.rotY = o.rotY;
      u.targets.push(mesh);
      u.targetOffsets.set(mesh, (o.pos && Number.isFinite(o.pos[1]) ? o.pos[1] : 0) - u.elev);
      mesh.userData.onGlbReady = (dims) => {
        u.modelDims = dims;
        relaxUnpinnedAfterGlb();
        rebuildSafetyZones();
      };
      if (mesh.userData.modelDims) u.modelDims = mesh.userData.modelDims;
      updateContactShadows(u);
    }
  }

  function restoreHighlight(u) {
    if (!u) return;
    for (const target of u.targets) target.traverse?.((obj) => {
      if (!obj.material || obj.userData?.contactShadow) return;
      const shared = obj.userData.sharedMaterial;
      if (shared) {
        if (obj.material !== shared) obj.material.dispose?.();
        obj.material = shared;
        delete obj.userData.sharedMaterial;
        return;
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        const original = originalMaterials.get(mat);
        if (!original) continue;
        if (original.color && mat.color) mat.color.copy(original.color);
        if (original.emissive && mat.emissive) mat.emissive.copy(original.emissive);
        if (original.emissiveIntensity != null) mat.emissiveIntensity = original.emissiveIntensity;
        originalMaterials.delete(mat);
      }
    });
  }

  function applyHighlight(u, strength) {
    if (!u) return;
    for (const target of u.targets) target.traverse?.((obj) => {
      if (!obj.material || obj.userData?.contactShadow) return;
      /* rig parts share cached materials; highlight a private clone so other units stay untouched */
      if (!Array.isArray(obj.material) && obj.userData.sp3 && !obj.userData.sharedMaterial && !originalMaterials.has(obj.material)) {
        obj.userData.sharedMaterial = obj.material;
        obj.material = obj.material.clone();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!originalMaterials.has(mat)) originalMaterials.set(mat, {
          color: mat.color?.clone(),
          emissive: mat.emissive?.clone(),
          emissiveIntensity: mat.emissiveIntensity
        });
        if (mat.emissive) {
          mat.emissive.set(strength > 0.1 ? '#38bdf8' : '#7dd3fc');
          mat.emissiveIntensity = strength;
        } else if (mat.map && mat.color) {
          mat.color.set(strength > 0.1 ? '#e0f2fe' : '#f0f9ff');
        }
      }
    });
  }

  function refreshHighlights() {
    const units = new Set([selectedUnit, hoverUnit].filter(Boolean));
    for (const u of units) restoreHighlight(u);
    if (hoverUnit && hoverUnit !== selectedUnit) applyHighlight(hoverUnit, SELECT_COLORS.hoverStrength);
    if (selectedUnit) applyHighlight(selectedUnit, SELECT_COLORS.activeStrength);
  }

  function setHover(u) {
    if (hoverUnit === u) return;
    if (hoverUnit && hoverUnit !== selectedUnit) restoreHighlight(hoverUnit);
    hoverUnit = u;
    refreshHighlights();
  }

  function groundPoint(e) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
    ray.setFromCamera(ndc, camera);
    const dy = ray.ray.direction.y;
    if (!(Math.abs(dy) > 1e-6)) return null;
    const t = -ray.ray.origin.y / dy;
    if (!Number.isFinite(t) || t <= 0) return null;
    const p = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t);
    p.y = 0;
    return p;
  }

  function pickDragUnit(e) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
    ray.setFromCamera(ndc, camera);

    if (selectedUnit && selectRingGroup.visible) {
      let gizmoHits = [];
      try { gizmoHits = ray.intersectObjects(gizmo.children, true); } catch (_) { gizmoHits = []; }
      for (const h of gizmoHits) {
        let n = h.object;
        while (n && n !== gizmo) {
          if (n.userData && n.userData.gizmo) return selectedUnit;
          n = n.parent;
        }
      }
    }

    let hits = [];
    try { hits = ray.intersectObjects(group.children, true); } catch (_) { hits = []; }
    for (const h of hits) {
      let n = h.object, sp = null;
      while (n) { if (n.userData && n.userData.sp3) { sp = n.userData.sp3; break; } n = n.parent; }
      if (!sp || !sp.meta) continue;
      const m = sp.meta;
      if (dragIdOf(m) == null) continue;
      if (m.kind !== 'equipment' && m.kind !== 'halo') continue;
      const u = dragByUnit.get(unitKey(m));
      if (u) return u;
    }
    return null;
  }

  function updateGroundRefs(u) {
    while (gizmoGround.children.length) disposeChild(gizmoGround.children.pop());
    if (!(u.elev > 0.02)) return;
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -u.elev, 0), new THREE.Vector3(0, 0, 0)
    ]);
    const lineMat = new THREE.LineDashedMaterial({ color: '#38bdf8', transparent: true, opacity: 0.7, dashSize: 0.12, gapSize: 0.08, depthTest: false });
    const line = new THREE.Line(lineGeo, lineMat);
    line.renderOrder = 999;
    line.computeLineDistances();
    line.userData = { gizmo: null };
    const w = Math.max(0.05, u.fp?.w || 1), d = Math.max(0.05, u.fp?.d || 1);
    const footprintGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-w / 2, -u.elev + 0.01, -d / 2),
      new THREE.Vector3(w / 2, -u.elev + 0.01, -d / 2),
      new THREE.Vector3(w / 2, -u.elev + 0.01, d / 2),
      new THREE.Vector3(-w / 2, -u.elev + 0.01, d / 2)
    ]);
    const footprint = new THREE.LineLoop(footprintGeo, new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.7, depthTest: false }));
    footprint.renderOrder = 999;
    footprint.userData = { gizmo: null };
    gizmoGround.add(line, footprint);
  }

  function updateContactShadows(u) {
    for (const target of u.targets) {
      target.traverse?.((obj) => {
        if (!obj.userData?.contactShadow || !obj.material) return;
        const cs = styleContactShadow(u.elev + unitSprings.getOffset(u));
        obj.material.opacity = cs.opacity;
        obj.position.y = -u.elev - unitSprings.getOffset(u) - (u.targetOffsets.get(target) || 0) + 0.008;
        obj.rotation.order = 'YXZ';
        obj.rotation.set(-u.tiltX, 0, -u.tiltZ);
        obj.scale.setScalar(cs.scale);
      });
    }
  }

  function applyTransform(u, tx, tz, elev, rotY, tiltX, tiltZ, isDragging) {
    u.baseX = tx;
    u.baseZ = tz;
    u.elev = Number.isFinite(elev) ? Math.max(0, Math.min(6, elev)) : 0;
    if (u.elev < 0.05) u.elev = 0;
    u.rotY = Number.isFinite(rotY) ? rotY : 0;
    u.tiltX = Number.isFinite(tiltX) ? Math.max(-0.8, Math.min(0.8, tiltX)) : 0;
    u.tiltZ = Number.isFinite(tiltZ) ? Math.max(-0.8, Math.min(0.8, tiltZ)) : 0;

    unitSprings.setTarget(u, isDragging ? 0.14 : 0);
    const targetY = unitSprings.getOffset(u) + u.elev;
    for (const t of u.targets) {
      t.position.set(tx, targetY + (u.targetOffsets.get(t) || 0), tz);
      t.rotation.order = 'YXZ';
      t.rotation.set(u.tiltX, u.rotY, u.tiltZ);
    }
    for (const h of u.halos) {
      h.position.set(tx, 0.005, tz);
    }
    /* ring/handles/HUD belong to the selection only — pin syncs for other
       units must not flash the gizmo on a unit the user never picked */
    if (u === selectedUnit) {
      selectRingGroup.position.set(tx, u.elev || 0, tz);
      selectRingGroup.rotation.y = u.rotY;
      worldHandles.rotation.y = -u.rotY;
      selectRingGroup.visible = true;
      updateGroundRefs(u);
      updateHud(u);
    }
    updateContactShadows(u);
    rebuildSafetyZones();
    invalidateShadows();
    drag.lastT = [tx, tz];
  }

  function commitTransform(u) {
    if (!onPinDrop || !u) return;
    const l = state.config.dims && +state.config.dims.l, w = state.config.dims && +state.config.dims.w;
    const L = Number.isFinite(l) && l > 0 ? l : 20, W = Number.isFinite(w) && w > 0 ? w : 12;
    const hx = +(u.baseX + L / 2).toFixed(2);
    const vz = +(u.baseZ + W / 2).toFixed(2);
    onPinDrop(u.id, hx, vz, u.q || 0, +(u.rotY).toFixed(3), +(u.elev).toFixed(3), +(u.tiltX || 0).toFixed(3), +(u.tiltZ || 0).toFixed(3));
  }

  function cancelDrag(restore) {
    if (!drag.on) return;
    const u = drag.unit;
    if (u) unitSprings.setTarget(u, 0);
    drag.on = false; drag.started = false; drag.unit = null; drag.lastT = null; drag.ptr = null;
    controls.enabled = true;
    controls.enableZoom = true;
    canvas.style.cursor = '';
    if (restore && u) {
      try { applyTransform(u, u.baseX, u.baseZ, u.elev, u.rotY, u.tiltX, u.tiltZ, false); } catch (_) { }
    }
  }

  function gizmoModeAt(e) {
    if (!selectedUnit || !gizmo.visible) return null;
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
    ray.setFromCamera(ndc, camera);
    let hits = [];
    try { hits = ray.intersectObjects(gizmo.children, true); } catch (_) { hits = []; }
    for (const h of hits) {
      let n = h.object;
      while (n && n !== gizmo) {
        if (n.userData && n.userData.gizmo) return n.userData.gizmo;
        n = n.parent;
      }
    }
    return null;
  }

  /* metres per screen pixel at the unit's depth — elevation drags feel 1:1,
     the item tracks the cursor instead of crawling at a fixed rate */
  function elevScale(u) {
    const d = camera.position.distanceTo(new THREE.Vector3(u.baseX, u.elev || 0, u.baseZ));
    const hPx = canvas.clientHeight || el.clientHeight || 1;
    return (2 * Math.max(0.5, d) * Math.tan((camera.fov * Math.PI / 180) / 2)) / hPx;
  }

  function clearGuides() {
    while (guides.children.length) disposeChild(guides.children.pop());
  }

  function applySnapping(u, tx, tz, free, axis = 'both') {
    clearGuides();
    if (free) return [tx, tz];
    if (drag.snap.grid) {
      if (axis !== 'z') tx = Math.round(tx / 0.25) * 0.25;
      if (axis !== 'x') tz = Math.round(tz / 0.25) * 0.25;
    }
    const l = state.config.dims && +state.config.dims.l, w = state.config.dims && +state.config.dims.w;
    const L = Number.isFinite(l) && l > 0 ? l : 20, W = Number.isFinite(w) && w > 0 ? w : 12;
    const xs = [-L / 2, 0, L / 2], zs = [-W / 2, 0, W / 2];
    for (const other of dragUnits) {
      if (other === u) continue;
      xs.push(other.baseX);
      zs.push(other.baseZ);
    }
    let xGuide = null, zGuide = null;
    if (axis !== 'z') for (const c of xs) {
      if (Math.abs(tx - c) < 0.2) { tx = c; xGuide = c; break; }
    }
    if (axis !== 'x') for (const c of zs) {
      if (Math.abs(tz - c) < 0.2) { tz = c; zGuide = c; break; }
    }
    const guideMat = () => {
      return new THREE.LineBasicMaterial({ color: '#f472b6', transparent: true, opacity: 0.9, depthTest: false });
    };
    if (xGuide != null) {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(xGuide, 0.02, -W / 2 - PIN_PAD),
        new THREE.Vector3(xGuide, 0.02, W / 2 + PIN_PAD)
      ]);
      const line = new THREE.Line(g, guideMat());
      line.renderOrder = 998;
      guides.add(line);
    }
    if (zGuide != null) {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-L / 2 - PIN_PAD, 0.02, zGuide),
        new THREE.Vector3(L / 2 + PIN_PAD, 0.02, zGuide)
      ]);
      const line = new THREE.Line(g, guideMat());
      line.renderOrder = 998;
      guides.add(line);
    }
    return [tx, tz];
  }

  function onPointerDown(e) {
    noteInteraction();
    if (drag.on) return;
    if (e.target !== canvas) return;
    try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (_e) { } }
    const prop = pickProp(e);
    if (prop) {
      const hit = groundPoint(e);
      const pv = pointerVelocity();
      if (prop.userData.propKind === 'racket') {
        /* hold to carry the racket; a bare click still swings in place */
        propDrag.on = true; propDrag.root = prop; propDrag.ptr = e.pointerId;
        propDrag.started = false; propDrag.sx = e.clientX; propDrag.sy = e.clientY;
        controls.enabled = false;
        canvas.style.cursor = 'grabbing';
      }
      else if (prop.userData.propKind === 'frisbee') kickBody(prop, hit, pv.length() > 1.2 ? pv : null);
      else if (prop.userData.propKind === 'ball') kickBody(prop, hit, pv.length() > 1.2 ? pv : null);
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (_) { }
      return;
    }
    if (!onPinDrop) {
      if (e.button === 0 && e.detail >= 2) resetProps();
      return;
    }
    const u = pickDragUnit(e);
    if (!u) {
      const clickG = groundPoint(e);
      if (clickG) {
        const pc = surroundGroup?.userData?.pondCenter;
        const inOuterPond = Array.isArray(pc) && Math.hypot(clickG.x - pc[0], clickG.z - pc[1]) < 8.2;
        if (terrainField.isInPond(clickG.x, clickG.z) || inOuterPond) {
          spawnWaterRipple(clickG.x, clickG.z, 1.35);
        }
      }
      if (e.button === 0 && e.detail >= 2) resetProps();
      if (e.button === 0 && selectedUnit && !drag.on) deselect();
      return;
    }
    selectUnit(u);
    {
      const rig = findUnitRig(u);
      if (rig && rig.userData) {
        if (Array.isArray(rig.userData.swingPivots)) {
          rig.userData.swingPivots.forEach((pv, i) => equipPhysics.impulse(pv, 0.95 + i * 0.12));
        }
        if (rig.userData.carouselDisc) equipPhysics.impulse(rig.userData.carouselDisc, 1.15);
        if (rig.userData.springBody) equipPhysics.impulse(rig.userData.springBody, 1.25);
        if (rig.userData.trampMat) equipPhysics.impulse(rig.userData.trampMat, 1.0);
        if (rig.userData.seesawPlank) equipPhysics.impulse(rig.userData.seesawPlank, 1.1);
      }
    }
    const g = groundPoint(e);
    let mode = gizmoModeAt(e) || 'move';
    if (mode === 'move' && (e.button === 2 || e.ctrlKey)) mode = 'rot';
    else if (mode === 'move' && e.shiftKey) mode = 'elev';
    else if (mode === 'move' && e.altKey) mode = 'tilt';
    if (!g && !['elev', 'tilt-x', 'tilt-z'].includes(mode)) return;
    drag.on = true; drag.started = false; drag.unit = u; drag.mode = mode; drag.ptr = e.pointerId;
    drag.startX = e.clientX; drag.startY = e.clientY;
    drag.startRot = u.rotY || 0; drag.startElev = u.elev || 0;
    drag.startTiltX = u.tiltX || 0; drag.startTiltZ = u.tiltZ || 0;
    drag.startBaseX = u.baseX; drag.startBaseZ = u.baseZ;
    const gx = g ? g.x : u.baseX, gz = g ? g.z : u.baseZ;
    drag.startAngle = Math.atan2(gz - u.baseZ, gx - u.baseX);
    drag.startG = { x: gx, z: gz };
    drag.offX = gx - u.baseX; drag.offZ = gz - u.baseZ; drag.lastT = null;
    drag.free = spaceHeld;
    drag.mpp = elevScale(u);
    controls.enabled = false;
    controls.enableZoom = false;
    canvas.style.cursor =
      (mode === 'rot' || mode === 'rotate' || mode === 'move-x') ? 'ew-resize' :
        (mode === 'move-z' || mode === 'tilt' || mode === 'tilt-x' || mode === 'tilt-z' || mode === 'elev') ? 'ns-resize' :
          'grabbing';
    e.preventDefault(); e.stopPropagation();
    try { el.setPointerCapture(e.pointerId); } catch (_) { }
  }

  function onPointerMove(e) {
    if (propDrag.on) {
      if (propDrag.ptr != null && e.pointerId != null && e.pointerId !== propDrag.ptr) return;
      const g = groundPoint(e);
      if (g) {
        pointerTrail.push({ x: g.x, z: g.z, t: typeof performance !== 'undefined' ? performance.now() : Date.now() });
        const tNow = pointerTrail[pointerTrail.length - 1].t;
        while (pointerTrail.length > 6 || (pointerTrail.length && tNow - pointerTrail[0].t > 120)) pointerTrail.shift();
      }
      if (!propDrag.started) {
        if (Math.hypot(e.clientX - propDrag.sx, e.clientY - propDrag.sy) < 4) return;
        propDrag.started = true;
      }
      if (g && propDrag.started) {
        const r = propDrag.root;
        r.position.set(g.x, 0.55, g.z);
        const pv = pointerVelocity();
        if (pv.lengthSq() > 0.04) {
          /* racket faces the swing direction, head tilted forward */
          r.rotation.order = 'YXZ';
          r.rotation.set(-0.4, Math.atan2(pv.x, pv.z), 0);
          for (const p of propRoots) {
            if (p.userData?.propKind !== 'ball') continue;
            const dx = p.position.x - r.position.x, dz = p.position.z - r.position.z;
            const dy = p.position.y - r.position.y;
            if (Math.hypot(dx, dz) < 0.55 && Math.abs(dy) < 0.85) {
              const dir = pv.clone().normalize();
              const sp = Math.min(14, Math.max(3, pv.length() * 1.4));
              p.userData.velocity = new THREE.Vector3(dir.x * sp, THREE.MathUtils.clamp(pv.length() * 0.5, 1.5, 5), dir.z * sp);
              p.userData.prevY = p.position.y;
              p.userData.rimAwarded = false;
              activateBody(p.userData);
              r.userData.racketHit = true;
              r.userData.racketT = typeof performance !== 'undefined' ? performance.now() : Date.now();
            }
          }
        }
      }
      e.preventDefault();
      return;
    }
    if (!drag.on) {
      /* Skip passive hover raycasting while orbiting/panning with mouse button held */
      if (e.buttons) return;
      if (e.target === canvas && propRoots.length) {
        const point = groundPoint(e);
        if (point) {
          pointerTrail.push({ x: point.x, z: point.z, t: typeof performance !== 'undefined' ? performance.now() : Date.now() });
          const now = pointerTrail[pointerTrail.length - 1].t;
          while (pointerTrail.length > 6 || (pointerTrail.length && now - pointerTrail[0].t > 120)) pointerTrail.shift();
        }
        const prop = pickProp(e);
        if (prop) {
          setPropHover(prop);
          setHover(null);
          canvas.style.cursor = prop.userData.propKind === 'racket' ? 'grab' : 'pointer';
          const pv = pointerVelocity();
          const speed = pv.length();
          const b = prop.userData;
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          if (prop.userData.propKind === 'racket' && speed > 1.2) {
            hitRacket(prop, pv);
          } else if (['ball', 'frisbee'].includes(prop.userData.propKind) && speed > 1.2 &&
            now - (b.lastKickT || 0) > 180) {
            kickBody(prop, point, pv);
          }
          return;
        }
        setPropHover(null);
      }
      if (onPinDrop && e.target === canvas && dragUnits.length) {
        const hovered = pickDragUnit(e);
        setHover(hovered);
        let mode = null;
        let gizmoHits = [];
        if (selectedUnit && selectRingGroup.visible) {
          const r = canvas.getBoundingClientRect();
          if (r.width && r.height) {
            ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
            ndc.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
            ray.setFromCamera(ndc, camera);
            try { gizmoHits = ray.intersectObjects(gizmo.children, true); } catch (_) { gizmoHits = []; }
            for (const h of gizmoHits) {
              let n = h.object;
              while (n && n !== gizmo) {
                if (n.userData?.gizmo) { mode = n.userData.gizmo; break; }
                n = n.parent;
              }
              if (mode) break;
            }
          }
        }
        gizmoMaterials.forEach(({ material, color }) => material.color.copy(color));
        if (mode) {
          for (const h of gizmoHits) {
            let n = h.object;
            while (n && n !== gizmo) {
              if (n.userData?.gizmo === mode && n.material?.color) {
                n.material.color.lerp(new THREE.Color('#ffffff'), 0.45);
              }
              n = n.parent;
            }
          }
          canvas.style.cursor = mode === 'rot' ? 'ew-resize' : (mode === 'elev' || mode === 'tilt' || mode === 'tilt-x' || mode === 'tilt-z' ? 'ns-resize' : 'grab');
        } else {
          canvas.style.cursor = hovered ? 'grab' : '';
        }
      }
      return;
    }
    if (drag.ptr != null && e.pointerId != null && e.pointerId !== drag.ptr) return;
    const u = drag.unit;
    if (!u) return;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4) return;
      drag.started = true;
    }
    if (drag.mode === 'rot') {
      const g = groundPoint(e);
      if (g) {
        const currentAngle = Math.atan2(g.z - u.baseZ, g.x - u.baseX);
        const deltaAngle = currentAngle - drag.startAngle;
        let newRot = drag.startRot + deltaAngle;
        if (drag.snap.rot && !drag.free) newRot = Math.round(newRot / (Math.PI / 12)) * (Math.PI / 12);
        applyTransform(u, u.baseX, u.baseZ, u.elev, newRot, u.tiltX, u.tiltZ, true);
      }
    } else if (drag.mode === 'rotate') {
      const deltaX = (e.clientX - drag.startX) * 0.02;
      let newRot = drag.startRot + deltaX;
      if (drag.snap.rot && !drag.free) newRot = Math.round(newRot / (Math.PI / 12)) * (Math.PI / 12);
      applyTransform(u, u.baseX, u.baseZ, u.elev, newRot, u.tiltX, u.tiltZ, true);
    } else if (drag.mode === 'tilt') {
      const deltaX = (e.clientX - drag.startX) * 0.01;
      const deltaY = -(e.clientY - drag.startY) * 0.01;
      const tiltX = Math.max(-0.8, Math.min(0.8, drag.startTiltX + deltaY));
      const tiltZ = Math.max(-0.8, Math.min(0.8, drag.startTiltZ + deltaX));
      applyTransform(u, u.baseX, u.baseZ, u.elev, u.rotY, tiltX, tiltZ, true);
    } else if (drag.mode === 'tilt-x' || drag.mode === 'tilt-z') {
      const deltaY = -(e.clientY - drag.startY) * 0.01;
      const value = Math.max(-0.8, Math.min(0.8, (drag.mode === 'tilt-x' ? drag.startTiltX : drag.startTiltZ) + deltaY));
      applyTransform(u, u.baseX, u.baseZ, u.elev, u.rotY, drag.mode === 'tilt-x' ? value : u.tiltX, drag.mode === 'tilt-z' ? value : u.tiltZ, true);
    } else if (drag.mode === 'elev') {
      const newElev = Math.max(0, Math.min(6.0, drag.startElev + (drag.startY - e.clientY) * (drag.mpp || 0.01)));
      applyTransform(u, u.baseX, u.baseZ, newElev, u.rotY, u.tiltX, u.tiltZ, true);
    } else {
      const g = groundPoint(e);
      if (!g) return;
      let tx = drag.mode === 'move-x' ? drag.startBaseX + (g.x - drag.startG.x) : g.x - drag.offX;
      let tz = drag.mode === 'move-z' ? drag.startBaseZ + (g.z - drag.startG.z) : g.z - drag.offZ;
      const l = state.config.dims && +state.config.dims.l, w = state.config.dims && +state.config.dims.w;
      const L = Number.isFinite(l) && l > 0 ? l : 20, W = Number.isFinite(w) && w > 0 ? w : 12;
      tx = Math.max(-L / 2 - PIN_PAD, Math.min(L / 2 + PIN_PAD, tx));
      tz = Math.max(-W / 2 - PIN_PAD, Math.min(W / 2 + PIN_PAD, tz));
      [tx, tz] = applySnapping(u, tx, tz, drag.free, drag.mode === 'move-x' ? 'x' : (drag.mode === 'move-z' ? 'z' : 'both'));
      if (drag.mode === 'move-x') tz = u.baseZ;
      if (drag.mode === 'move-z') tx = u.baseX;
      applyTransform(u, tx, tz, u.elev, u.rotY, u.tiltX, u.tiltZ, true);
    }
    e.preventDefault();
  }

  function endPropDrag(e, allowSwing) {
    const r = propDrag.root, started = propDrag.started;
    propDrag.on = false; propDrag.root = null; propDrag.ptr = null; propDrag.started = false;
    controls.enabled = true;
    canvas.style.cursor = '';
    if (e) { try { el.releasePointerCapture(e.pointerId); } catch (_) { } }
    if (!r) return;
    if (!started) {
      if (allowSwing) hitRacket(r, pointerVelocity());
      return;
    }
    /* dropped: lay it flat where the user let go */
    r.position.y = 0.02;
    r.rotation.set(0, r.rotation.y, 0);
    if (Array.isArray(r.userData.default)) {
      r.userData.default = [r.position.x, 0.02, r.position.z];
    }
  }

  function onPointerUp(e) {
    if (propDrag.on) {
      if (propDrag.ptr != null && e.pointerId != null && e.pointerId !== propDrag.ptr) return;
      endPropDrag(e, true);
      return;
    }
    if (!drag.on) return;
    if (drag.ptr != null && e.pointerId != null && e.pointerId !== drag.ptr) return;
    const u = drag.unit, started = drag.started;
    drag.on = false; drag.started = false; drag.unit = null; drag.ptr = null;
    controls.enabled = true;
    controls.enableZoom = true;
    canvas.style.cursor = '';
    try { el.releasePointerCapture(e.pointerId); } catch (_) { }
    if (!started || !u) {
      if (u) applyTransform(u, u.baseX, u.baseZ, u.elev, u.rotY, u.tiltX, u.tiltZ, false);
      clearGuides();
      return;
    }
    applyTransform(u, u.baseX, u.baseZ, u.elev, u.rotY, u.tiltX, u.tiltZ, false);
    clearGuides();
    commitTransform(u);
  }

  /* wheel stays with OrbitControls — scrolling always zooms, like every
     other 3D viewer; elevation/rotation live on the gizmo handles instead */
  const onWheel = () => { noteInteraction(); };

  function onSceneKey(e) {
    noteInteraction();
    if (e.code === 'Space') { spaceHeld = e.type === 'keydown'; e.preventDefault(); return; }
    if (e.key === 'Escape' && propDrag.on) { endPropDrag(null, false); e.preventDefault(); return; }
    const u = selectedUnit;
    if (!u) return;
    const step = e.shiftKey ? 1 : 0.1;
    let handled = true;
    if (e.key === 'ArrowLeft') u.baseX -= step;
    else if (e.key === 'ArrowRight') u.baseX += step;
    else if (e.key === 'ArrowUp') u.baseZ -= step;
    else if (e.key === 'ArrowDown') u.baseZ += step;
    else if (e.key === 'PageUp') u.elev = Math.min(6, (u.elev || 0) + 0.1);
    else if (e.key === 'PageDown') u.elev = Math.max(0, (u.elev || 0) - 0.1);
    else if (e.key.toLowerCase() === 'q') u.rotY = (u.rotY || 0) - Math.PI / 12;
    else if (e.key.toLowerCase() === 'e') u.rotY = (u.rotY || 0) + Math.PI / 12;
    else if (e.key.toLowerCase() === 'r') { u.rotY = 0; u.tiltX = 0; u.tiltZ = 0; u.elev = 0; }
    else if (e.key === 'Escape') { e.preventDefault(); deselect(); return; }
    else if (e.key === 'Delete' || e.key === 'Backspace') {
      /* Del removes the item outright (same as the chip's ×); the pin
         fallback only matters when no remove handler was provided */
      if (onRemove) onRemove(u.id);
      else if (onUnpin) onUnpin(u.id);
      deselect();
      e.preventDefault();
      return;
    } else handled = false;
    if (!handled) return;
    e.preventDefault();
    applyTransform(u, u.baseX, u.baseZ, u.elev, u.rotY, u.tiltX, u.tiltZ, false);
    commitTransform(u);
  }

  const onContextMenu = (e) => { if (pickProp(e) || pickDragUnit(e)) e.preventDefault(); };
  const onSpaceUp = (e) => { if (e.code === 'Space') spaceHeld = false; };
  const onPointerCancel = (e) => {
    if (propDrag.on) { endPropDrag(e, false); return; }
    cancelDrag(true);
  };
  const onPointerLeave = () => { if (!drag.on) { setHover(null); setPropHover(null); controls.enableZoom = true; } };
  el.addEventListener('pointerdown', onPointerDown, true);
  el.addEventListener('keydown', onSceneKey);
  el.setAttribute('tabindex', '0');
  el.style.outline = 'none';
  canvas.addEventListener('wheel', onWheel, { passive: true });
  hudEl.addEventListener('wheel', (e) => {
    if (selectedUnit) { e.preventDefault(); e.stopPropagation(); }
  }, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('pointerleave', onPointerLeave);
  if (typeof window !== 'undefined') {
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerCancel, true);
    window.addEventListener('keyup', onSpaceUp, true);
  }
  function disposeChild(c) {
    if (!c) return;
    if (c.traverse) c.traverse((x) => {
      if (x.geometry && !x.geometry.userData?.__shared && x.geometry.dispose) x.geometry.dispose();
      if (x.material) {
        const mats = Array.isArray(x.material) ? x.material : [x.material];
        mats.forEach((m) => {
          if (m.userData?.__shared) return;
          if (m.map && !CACHED_TEX.has(m.map) && m.map.dispose) m.map.dispose();
          if (m.alphaMap && !CACHED_TEX.has(m.alphaMap) && m.alphaMap.dispose) m.alphaMap.dispose();
          if (m.dispose) m.dispose();
        });
      }
    });
  }

  function num0(d, k, fb) { const v = d && +d[k]; return Number.isFinite(v) && v > 0 ? v : fb; }

  /* sun + fill lighting sized from the facility bounding box */
  function fullSceneBounds() {
    const bb = new THREE.Box3().setFromObject(group);
    if (surroundGroup) {
      surroundGroup.updateMatrixWorld(true);
      surroundGroup.traverse(o => {
        if (!o.isMesh && !o.isInstancedMesh) return;
        for (let p = o; p && p !== surroundGroup; p = p.parent) if (p.userData.noFit) return;
        bb.expandByObject(o);
      });
    }
    return bb;
  }
  function fitSun() {
    const bb = fullSceneBounds();
    if (bb.isEmpty()) return;
    const c = bb.getCenter(new THREE.Vector3());
    const radius = bb.getSize(new THREE.Vector3()).length() * .65;
    sun.position.copy(c).add(new THREE.Vector3(-.6, 1, .45).normalize().multiplyScalar(radius * 1.8));
    sun.target.position.copy(c); sun.target.updateMatrixWorld(); sun.updateMatrixWorld(); sun.shadow.updateMatrices(sun);
    const bounds = new THREE.Box3();
    for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z])
      bounds.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(sun.shadow.camera.matrixWorldInverse));
    Object.assign(sun.shadow.camera, { left: bounds.min.x - 3, right: bounds.max.x + 3, bottom: bounds.min.y - 3, top: bounds.max.y + 3, near: Math.max(.1, -bounds.max.z - 5), far: -bounds.min.z + 10 });
    sun.shadow.camera.updateProjectionMatrix();
    fillLight.position.copy(c).add(new THREE.Vector3(radius, radius, -radius)); fillLight.target.position.copy(c);
    // Dynamic distance-tuned atmospheric depth haze: keeps the playground 100% crisp
    // while distant perimeter architecture & far trees pick up natural aerial perspective
    const fogNear = Math.max(92, radius * 1.45);
    const fogFar = Math.max(300, radius * 4.5);
    if (!scene.fog) {
      scene.fog = new THREE.Fog(scene.background.clone(), fogNear, fogFar);
    } else {
      scene.fog.near = fogNear;
      scene.fog.far = fogFar;
      scene.fog.color.copy(scene.background);
    }
  }

  /* ── camera: fit / views — presence bias: steeper 3/4 aerial, tighter margin ── */
  function fitInfo() {
    // Camera composition follows the configured facility only. Surroundings
    // provide context, but including their buildings/roads here makes the
    // actual design read like a miniature in an oversized render box.
    const bb = new THREE.Box3().setFromObject(group);
    const c = bb.isEmpty() ? new THREE.Vector3() : bb.getCenter(new THREE.Vector3());
    const sz = bb.isEmpty() ? new THREE.Vector3(20, 0, 12) : bb.getSize(new THREE.Vector3());
    const r = Math.max(3, Math.hypot(sz.x, sz.z) / 2) + sz.y * 0.15;
    const vFov = camera.fov * Math.PI / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const dist = Math.max(r / Math.tan(hFov / 2), r / Math.tan(vFov / 2)) * 1.02;
    return { c, r, dist, bb, hFov, vFov };
  }
  /* smallest camera distance along `dir` (from `target`) that keeps every
     corner of `bb` inside the frustum — tight framing instead of a bounding
     sphere, so a long rectangular field fills the viewport                 */
  function fitDistance(bb, target, dir, hFov, vFov) {
    const f = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, f).normalize();
    const th = Math.tan(hFov / 2), tv = Math.tan(vFov / 2);
    let D = 0;
    const p = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).sub(target);
      const depth = p.dot(f);
      D = Math.max(D, Math.abs(p.dot(right)) / th - depth, Math.abs(p.dot(up)) / tv - depth);
    }
    return D * 1.04 + 0.5;
  }
  let cameraTween = null;
  let focusReturnTimer = 0;
  function cancelCameraTween() { cameraTween = null; }
  function cancelFocusReturn() {
    if (focusReturnTimer) {
      clearTimeout(focusReturnTimer);
      focusReturnTimer = 0;
    }
  }
  let idleTimer = 0;
  function noteInteraction() {
    cancelFocusReturn();
    cancelCameraTween();
    controls.autoRotate = false;
    if (idleTimer) clearTimeout(idleTimer);
    // Keep the composed arrival view stationary; motion belongs to the site.
  }
  function tweenCamera(position, target, duration = 700, immediate = false) {
    if (immediate || reducedMotion) {
      camera.position.copy(position); controls.target.copy(target); controls.update(); cameraTween = null; return;
    }
    cameraTween = {
      fromP: camera.position.clone(), toP: position.clone(),
      fromT: controls.target.clone(), toT: target.clone(),
      start: performance.now(), duration
    };
  }
  function doFit(immediate = false, margin = 0.92) {
    cancelFocusReturn();
    const portrait = camera.aspect < 0.8;
    camera.fov = portrait ? 62 : 46;
    camera.updateProjectionMatrix();
    const { c, r, bb, hFov, vFov } = fitInfo();
    let dist;
    const targetY = 0.3;
    const target = new THREE.Vector3(c.x, targetY, c.z);
    let position;
    if (state.view === 'top') {
      const box = bb.isEmpty() ? new THREE.Box3(new THREE.Vector3(-10, 0, -6), new THREE.Vector3(10, 0, 6)) : bb;
      dist = fitDistance(box, target, new THREE.Vector3(0, 1, 0.00001).normalize(), hFov, vFov);
      position = new THREE.Vector3(c.x, Math.max(12, dist * margin), c.z + 0.001);
    } else {
      target.copy(c);
      // Lower architectural eye-level perspective for parks so height, trees, berms & buildings read with real volume!
      const isParkSport = state.config?.sport === 'open_park';
      const dir = (isParkSport ? new THREE.Vector3(0.88, 0.48, 1.0) : new THREE.Vector3(0.82, 0.64, 1.0)).normalize();
      dist = fitDistance(bb, target, dir, hFov, vFov) * (isParkSport ? 0.94 : 1.02) * margin;
      position = target.clone().add(dir.multiplyScalar(dist));
    }

    // Keep useful precision between the shallow landscape surface layers.
    camera.near = 0.5;
    camera.far = Math.max(500, dist * 5 + r);
    camera.updateProjectionMatrix();
    controls.minDistance = 4;
    controls.maxDistance = Math.min(dist * 4 * margin, r * 2.2 + 40);
    tweenCamera(position, target, 700, immediate);
  }
  function focusBox(box, { margin = 1.25, duration = 900, hold = 3200 } = {}) {
    cancelFocusReturn();
    if (state.view === 'top' || !box || box.isEmpty()) {
      doFit(false);
      return;
    }
    const target = box.getCenter(new THREE.Vector3());
    target.y = Math.max(0.3, target.y);
    const current = camera.position.clone().sub(target);
    let azimuth = Math.atan2(current.z, current.x);
    if (!Number.isFinite(azimuth)) azimuth = -Math.PI / 4;
    const horizontal = Math.hypot(current.x, current.z);
    const elevation = THREE.MathUtils.clamp(
      Math.atan2(Math.max(0.001, current.y), Math.max(0.001, horizontal)),
      20 * Math.PI / 180,
      40 * Math.PI / 180
    );
    const dir = new THREE.Vector3(
      Math.cos(elevation) * Math.cos(azimuth),
      Math.sin(elevation),
      Math.cos(elevation) * Math.sin(azimuth)
    ).normalize();
    const { hFov, vFov } = fitInfo();
    const dist = fitDistance(box, target, dir, hFov, vFov) * margin;
    const position = target.clone().add(dir.multiplyScalar(dist));
    noteInteraction();
    tweenCamera(position, target, duration);
    focusReturnTimer = setTimeout(() => {
      focusReturnTimer = 0;
      doFit(false);
    }, hold);
  }
  function viewCenter() {
    if (!el || !canvas || !camera) return null;
    const L = num0(state.config?.dims, 'l', 20);
    const W = num0(state.config?.dims, 'w', 12);
    ndc.set(0, 0);
    ray.setFromCamera(ndc, camera);
    const hit = ray.ray.intersectPlane(
      new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
      new THREE.Vector3()
    );
    const target = hit || controls.target;
    const halfL = Math.max(0, L / 2 - 1);
    const halfW = Math.max(0, W / 2 - 1);
    const cx = Math.min(halfL, Math.max(-halfL, target.x));
    const cz = Math.min(halfW, Math.max(-halfW, target.z));
    return { x: cx + L / 2, z: cz + W / 2 };
  }
  function selectById(id, opts = {}) {
    if (typeof opts === 'boolean') opts = { retry: opts };
    const retry = opts.retry !== false;
    const u = dragUnits.find(item => String(item.id) === String(id) && (item.q || 0) === 0);
    if (u) {
      selectUnit(u);
      if (opts.focus) {
        const box = new THREE.Box3();
        (u.targets || []).forEach((target) => box.expandByObject(target));
        focusBox(box, { margin: 2.2, hold: 2600 });
      }
      return true;
    }
    if (retry && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => selectById(id, { ...opts, retry: false }));
    }
    return false;
  }
  function setView(v) {
    state.view = v === 'top' ? 'top' : 'perspective';
    controls.minPolarAngle = state.view === 'top' ? 0 : 0.35;
    controls.maxPolarAngle = state.view === 'top' ? 0.001 : 1.555;
    /* technical view stays clean: photos out, footprint plates + halos stay */
    billboards.forEach((b) => { b.visible = state.view !== 'top'; });
    doFit(false);
    syncToolbar();
  }
  function toggleDims() {
    state.dims = !state.dims;
    dimsGroup.visible = state.dims;
    syncToolbar();
  }
  function syncToolbar() {
    toolbar.querySelectorAll('[data-sp3d]').forEach((b) => {
      const a = b.dataset.sp3d;
      const on = (a === 'perspective' && state.view === 'perspective') || (a === 'top' && state.view === 'top') ||
        (a === 'dims' && state.dims) || (a === 'safety' && state.safetyZones) || (a === 'kids' && state.kids) ||
        (a === 'night' && state.night) ||
        (a === 'fullscreen' && state.fs) || (a.startsWith('surround:') && a.slice(9) === state.surround);
      b.classList.toggle('active', !!on);
      b.classList.toggle('on', !!on);
      if (a === 'fullscreen') b.textContent = tr(state.fs ? 'exitFullscreen' : 'fullscreen');
    });
  }

  /* ── fullscreen (element goes fixed inset:0; Esc exits) ── */
  let savedStyle = null;
  function setFullscreen(on) {
    on = !!on;
    if (on === state.fs) return;
    state.fs = on;
    if (on) {
      savedStyle = el.getAttribute('style');
      el.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(10,14,20,0.94);';
      el.classList.add('sp3d-fs');
      window.addEventListener('keydown', onKey);
    } else {
      el.classList.remove('sp3d-fs');
      if (savedStyle != null) el.setAttribute('style', savedStyle);
      else el.removeAttribute('style');
      const cs2 = getComputedStyle(el);
      if (cs2.position === 'static') el.style.position = 'relative';
      window.removeEventListener('keydown', onKey);
    }
    fitSize();
    doFit(false);
    syncToolbar();
  }
  function onKey(e) {
    if (e.key === 'Escape') setFullscreen(false);
  }

  /* ── sizing ── */
  function fitSize() {
    if (state.disposed) return;
    const w = el.clientWidth || 0, h = el.clientHeight || 0;
    if (!w || !h) return;
    const nextAspect = w / h;
    const aspectChanged = Math.abs(camera.aspect - nextAspect) > 0.001;
    // Keep full-screen expanded mobile canvases silky-smooth by capping DPR & shadow map on narrow screens
    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 860;
    const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    if (isMobileViewport && !window.__sp3dSoftwareRenderer) {
      const mobileCap = (w * h > 190000) ? 1.0 : 1.35;
      renderer.setPixelRatio(Math.min(dpr, mobileCap));
      if (sun.shadow.mapSize.x > 1024) setShadowMapSize(sun, 1024);
    } else if (!window.__sp3dSoftwareRenderer && qualityLevel === 0) {
      renderer.setPixelRatio(Math.min(dpr, 2));
    }
    renderer.setSize(w, h, false);
    camera.aspect = nextAspect;
    camera.updateProjectionMatrix();
    // ResizeObserver may report unchanged sizes during interaction. Recompose
    // only when the viewport shape changes, preserving ordinary orbit/zoom.
    if (aspectChanged && surroundGroup && group.children.length) doFit(true);
  }

  function setShadowMapSize(light, size) {
    if (!light?.shadow) return;
    light.shadow.mapSize.set(size, size);
    if (light.shadow.map) {
      light.shadow.map.dispose();
      light.shadow.map = null;
    }
  }
  function applyQualityLevel(level) {
    qualityLevel = Math.max(0, Math.min(3, level));
    state.qualityLevel = qualityLevel;
    const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    renderer.setPixelRatio(window.__sp3dSoftwareRenderer ? 1 : (qualityLevel === 0 ? Math.min(dpr, 2) : qualityLevel === 1 ? Math.min(dpr, 1.25) : 1));
    if (qualityLevel >= 2) {
      setShadowMapSize(sun, 1024);
      nightLights.traverse((node) => { if (node.isSpotLight) setShadowMapSize(node, 512); });
    } else {
      setShadowMapSize(sun, 2048);
      nightLights.traverse((node) => { if (node.isSpotLight) setShadowMapSize(node, 1024); });
    }
    if (qualityLevel >= 3) {
      renderer.shadowMap.type = THREE.PCFShadowMap;
      nightLights.traverse((node) => { if (node.isSpotLight) node.castShadow = false; });
    } else {
      renderer.shadowMap.type = THREE.PCFShadowMap;
    }
    fitSize();
  }
  function stepQualityDown() {
    if (qualityLevel >= 3) return;
    applyQualityLevel(qualityLevel + 1);
    console.info(`[sports3d] adaptive quality level ${qualityLevel}`);
  }
  function sampleQuality(now, elapsed) {
    if (now - qualitySince < 2000 || elapsed <= 0 || elapsed > 250) return;
    qualitySamples.push(elapsed);
    qualityFrames++;
    if (qualityFrames < 60) return;
    const mean = qualitySamples.reduce((sum, value) => sum + value, 0) / qualitySamples.length;
    qualityFrames = 0;
    qualitySamples = [];
    if (mean > 28) stepQualityDown();
  }
  function canRunLoop() {
    return !state.disposed && !state.contextLost &&
      !(typeof document !== 'undefined' && document.hidden) && intersecting;
  }
  function scheduleNextTick(renderMs) {
    if (!canRunLoop()) {
      loopRunning = false;
      raf = 0;
      if (rafTimer) { clearTimeout(rafTimer); rafTimer = 0; }
      return;
    }
    if (window.__sp3dSoftwareRenderer || renderMs > 38) {
      const waitMs = Math.min(220, Math.max(24, Math.round(renderMs * 0.9)));
      if (rafTimer) clearTimeout(rafTimer);
      raf = 0;
      rafTimer = setTimeout(() => {
        rafTimer = 0;
        if (canRunLoop()) raf = requestAnimationFrame(tick);
      }, waitMs);
    } else {
      raf = requestAnimationFrame(tick);
    }
  }
  function startLoop() {
    if (loopRunning || !canRunLoop()) return;
    loopRunning = true;
    lastPropTick = 0;
    raf = requestAnimationFrame(tick);
  }
  function stopLoop() {
    loopRunning = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (rafTimer) clearTimeout(rafTimer);
    rafTimer = 0;
    lastPropTick = 0;
  }
  function onVisibilityChange() {
    if (canRunLoop()) startLoop();
    else stopLoop();
  }
  function onIntersection(entries) {
    intersecting = !!entries[0]?.isIntersecting;
    onVisibilityChange();
  }
  function onContextLost(e) {
    e.preventDefault();
    state.contextLost = true;
    contextLossNotified = false;
    stopLoop();
    clearTimeout(contextLossTimer);
    contextLossTimer = setTimeout(() => {
      if (state.contextLost && !contextLossNotified) {
        contextLossNotified = true;
        onContextLostCallback?.(new Error('WebGL context lost'));
      }
    }, 4000);
  }
  function onContextRestored() {
    state.contextLost = false;
    contextLossNotified = false;
    clearTimeout(contextLossTimer);
    lastPropTick = 0;
    renderer.render(scene, camera);
    startLoop();
  }

  /* ── render loop: orbit damping + ≤250 ms ease-in of new content ── */
  const photoWorld = new THREE.Vector3();
  function tick() {
    if (!canRunLoop()) {
      loopRunning = false;
      raf = 0;
      return;
    }
    const frameStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const now = frameStart;
    const elapsed = lastPropTick ? Math.max(0, now - lastPropTick) : 0;
    const dt = Math.min(0.05, elapsed / 1000);
    lastPropTick = now;
    frameCount++;
    sampleQuality(now, elapsed);
    if (cameraTween) {
      const k = Math.min(1, (now - cameraTween.start) / cameraTween.duration);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      camera.position.lerpVectors(cameraTween.fromP, cameraTween.toP, e);
      controls.target.lerpVectors(cameraTween.fromT, cameraTween.toT, e);
      if (k >= 1) cameraTween = null;
    }
    if (nightTween) {
      const k = nightTween.start === -Infinity ? 1 : Math.min(1, (now - nightTween.start) / 1200);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const value = THREE.MathUtils.lerp(nightTween.from, nightTween.to, e);
      nightTween.value = value;
      applyNightMix(value);
      if (k >= 1) nightTween = null;
    }
    for (let i = fenceMorphs.length - 1; i >= 0; i--) {
      const f = fenceMorphs[i];
      const k = Math.min(1, (now - f.start) / 450);
      const e = 1 - Math.pow(1 - k, 3);
      f.obj.scale.y = THREE.MathUtils.lerp(f.from, f.to, e);
      if (k >= 1) fenceMorphs.splice(i, 1);
    }
    for (let i = lightingPops.length - 1; i >= 0; i--) {
      const f = lightingPops[i];
      const k = Math.min(1, (now - f.start) / 400);
      const e = k === 1 ? 1 : 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2);
      f.obj.scale.setScalar(THREE.MathUtils.lerp(0.85, 1, e));
      if (k >= 1) lightingPops.splice(i, 1);
    }
    for (let i = settleDrops.length - 1; i >= 0; i--) {
      const s = settleDrops[i];
      const k = Math.min(1, (now - s.start) / s.dur);
      // Gravity drop (first 62%) + damped spring landing cushion (final 38%)
      let dy = 0, sx = 1, sy = 1;
      if (k < 0.62) {
        const t = k / 0.62;
        dy = (1 - t * t) * 0.62;
        sy = 1 + (1 - t) * 0.05;
        sx = 1 - (1 - t) * 0.03;
      } else {
        if (!s.impacted && s.targets.length && s.targets[0]) {
          s.impacted = true;
          const tx = s.targets[0].position.x;
          const tz = s.targets[0].position.z;
          const sPhys = getSurfacePhysics(terrainField.surfaceAt(tx, tz));
          const ty = Math.max(0, terrainField.heightAt(tx, tz));
          spawnDustBurst(tx, ty, tz, sPhys.dust, 10, 1.45);
          scatterAmbientNear(tx, tz, 9.5);
        }
        const t = (k - 0.62) / 0.38;
        const damp = Math.exp(-t * 4.5) * Math.sin(t * Math.PI * 1.5);
        dy = Math.max(0, damp * 0.055);
        sy = 1 - damp * 0.055;
        sx = 1 + damp * 0.032;
      }
      s.targets.forEach((m, idx) => {
        if (!m || !m.parent) return;
        m.position.y = s.baseYs[idx] + dy;
        m.scale.set(sx, sy, sx);
      });
      if (k >= 1) {
        s.targets.forEach((m, idx) => {
          if (!m || !m.parent) return;
          m.position.y = s.baseYs[idx];
          m.scale.set(1, 1, 1);
        });
        settleDrops.splice(i, 1);
      }
    }
    const tSec = now * 0.001;
    cloudPlane.visible = state.view !== 'top' && !state.night && cloudMat.opacity > 0.004;
    if (cloudPlane.visible && dt > 0) {
      const cw = windAt(0, 0, tSec);
      const cSpeed = 0.0038 + cw.gust * 0.0028;
      cloudTex.offset.x = (cloudTex.offset.x + dt * cSpeed * WIND_CONFIG.dirX) % 1;
      cloudTex.offset.y = (cloudTex.offset.y + dt * cSpeed * WIND_CONFIG.dirZ) % 1;
    }
    if (fadeMats.length) {
      const k = Math.min(1, (now - fadeStart) / FADE_MS);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      if (k >= 1) {
        fadeMats.forEach(({ m, to, wasT }) => { m.opacity = to; m.transparent = wasT; if (m.userData) delete m.userData.fadeQueued; });
        while (pendingDispose.length) {
          const old = pendingDispose.shift();
          if (old.parent) old.parent.remove(old);
          disposeChild(old);
        }
        fadeMats.length = 0;
      } else fadeMats.forEach(({ m, from, to }) => { m.opacity = THREE.MathUtils.lerp(from, to, e); });
    }
    controls.update();
    if (unitSprings.hasActive()) {
      const moved = unitSprings.step(dt, (u, liftY) => {
        for (const t of u.targets) {
          t.position.y = liftY + u.elev + (u.targetOffsets.get(t) || 0);
        }
        updateContactShadows(u);
      });
      if (moved) invalidateShadows();
    }
    if (gizmo.visible) {
      const d = camera.position.distanceTo(gizmo.position);
      gizmo.scale.setScalar(Math.max(0.6, Math.min(3, d * 0.045)));
      ringMesh.material.opacity = 0.55 + 0.3 * Math.sin(now / 300);
    }
    if (propRoots.length) {
      const visualScale = propVisualScale();
      propRoots.forEach((root) => applyPropVisualScale(root, visualScale));
    }
    if (photoCards.length) {
      const showCard = state.view !== 'top' && (!!selectedUnit || !!hoverUnit);
      for (const node of photoCards) {
        if (!showCard) { node.visible = false; continue; }
        const world = node.getWorldPosition(photoWorld);
        const cardScale = THREE.MathUtils.clamp(camera.position.distanceTo(world) * 0.02, 0.2, 0.65);
        node.scale.set(cardScale * 0.45, cardScale * 0.45, 1);
        node.visible = true;
      }
    }
    matchGroup.visible = state.view !== 'top' && !!state.kids;
    if (state.view !== 'top') {
      updatePlayKids(now, Math.min(0.22, elapsed / 1000));
      if (activeMatch) activeMatch.update(dt, tSec);
      equipPhysics.step(dt, tSec);
      const parkWind = windAt(0, 0, tSec);
      const nightMixNow = nightTween ? (nightTween.value ?? (state.night ? 1 : 0)) : (state.night ? 1 : 0);
      const outerWaters = surroundGroup?.userData?.pondWaters;
      if (activePondWater || (Array.isArray(outerWaters) && outerWaters.length)) {
        _waterEnvSunDir.copy(sun.position).normalize();
        const waterEnv = {
          sunDir: _waterEnvSunDir,
          sunColor: sun.color,
          skyColor: scene.background,
          night: nightMixNow,
        };
        if (activePondWater) activePondWater.update(tSec, parkWind, waterEnv);
        if (Array.isArray(outerWaters)) {
          for (let wi = 0; wi < outerWaters.length; wi++) {
            outerWaters[wi].update(tSec, parkWind, waterEnv);
          }
        }
      }
      if (activePondLilies && activePondLilies.userData?.update) {
        activePondLilies.userData.update(tSec, parkWind.strength);
      }
      const outerLilies = surroundGroup?.userData?.pondLilies;
      if (Array.isArray(outerLilies)) {
        for (let li = 0; li < outerLilies.length; li++) {
          if (outerLilies[li]?.userData?.update) outerLilies[li].userData.update(tSec, parkWind.strength);
        }
      }
      if (activeGrassField && activeGrassField.userData?.update) {
        activeGrassField.userData.update(tSec, parkWind, nightMixNow);
      }
      if (activeWindFx && activeWindFx.userData?.update) {
        activeWindFx.userData.update(tSec, dt, windAt, nightMixNow);
      }
      for (let i = 0; i < innerWindHolders.length; i++) {
        const holder = innerWindHolders[i];
        const ws = holder.userData.windSway;
        const wf = windAt(ws.x || 0, ws.z || 0, tSec);
        const ph = now / (ws.period * 0.72) + ws.phase;
        holder.position.x = (wf.vx * 0.145 + Math.sin(ph) * 0.115 * wf.strength);
        holder.position.z = (wf.vz * 0.145 + Math.cos(ph * 0.79) * 0.085 * wf.strength);
      }
      for (const a of ANIMATED) {
        if (a.userData.kidDrivenUntil > now) continue;
        if (a.userData.spin) a.rotation.y += (a.userData.speed || 0.15) / 60;
        if (a.userData.amp) a.rotation.x = a.userData.amp * Math.sin(now / (a.userData.period || 2000) + (a.userData.phase || 0));
        if (a.userData.sway) a.rotation.z = a.userData.amp * Math.sin(now / (a.userData.period || 2000) + (a.userData.phase || 0));
        if (a.userData.windSway) {
          const ws = a.userData.windSway;
          const ph = now / ws.period + ws.phase;
          a.position.x = Math.sin(ph) * 0.09;
          a.position.z = Math.cos(ph * 0.77) * 0.055;
        }
        if (a.userData.ripple && a.material && a.material.map) {
          a.material.map.offset.x += 0.00025;
          a.material.map.offset.y += 0.00015;
        }
      }
      updateProps(now, dt);
      updateAmbient(now, dt);
    }
    updateFx(dt);
    if (propHintEl) {
      const showHint = propRoots.length && !selectedUnit;
      propHintEl.style.display = showHint ? 'block' : 'none';
      if (showHint) {
        propHintEl.textContent = String(state.config?.sport || '') === 'open_park'
          ? 'Влачи топката или фризбито · кликни уред за тласък · кликни в езерцето за вълнички'
          : tr('propHint');
      }
    }

    renderer.render(scene, camera);
    const frameEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();
    scheduleNextTick(Math.max(0, frameEnd - frameStart));
  }

  rebuild(config || {}, true);
  el.appendChild(canvas);
  el.appendChild(toolbar);
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange);
  if (typeof IntersectionObserver !== 'undefined') {
    intersectionObserver = new IntersectionObserver(onIntersection, { threshold: 0 });
    intersectionObserver.observe(el);
  }
  fitSize();
  doFit(true);
  if (state.night) setNight(true, true);
  syncToolbar();
  startLoop();

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(fitSize);
    ro.observe(el);
  } else if (typeof window !== 'undefined') {
    window.addEventListener('resize', fitSize);
  }

  const handle = {
    update(cfg) {
      const prevConfig = state.config || {};
      const sportChanged = state.config?.sport !== cfg?.sport;
      const dimsChanged = Number(prevConfig?.dims?.l || 0) !== Number(cfg?.dims?.l || 0) ||
        Number(prevConfig?.dims?.w || 0) !== Number(cfg?.dims?.w || 0);
      const nextKey = sceneStaticKey(cfg || {});
      if (staticSceneKey == null || nextKey !== staticSceneKey) {
        const fenceOnly = sceneFacilityKey(prevConfig) === sceneFacilityKey(cfg || {}) &&
          configFenceHeight(prevConfig) !== configFenceHeight(cfg || {});
        const fenceOnChanged = configFenceOn(prevConfig) !== configFenceOn(cfg || {});
        const prevPoles = Number(prevConfig?.lighting?.poles || 0);
        const nextPoles = Number(cfg?.lighting?.poles || 0);
        const lightingOn = prevPoles <= 0 && nextPoles > 0;
        rebuild(cfg, false, { fenceMorph: fenceOnly, oldFenceHeight: configFenceHeight(prevConfig), lightingPop: lightingOn });
        if (sportChanged || dimsChanged) {
          // Keep the user's camera when the new facility already sits inside the
          // current frame; only refit when something would be off-screen.
          const fb = new THREE.Box3().setFromObject(group);
          const pv = new THREE.Vector3(); let fits = !fb.isEmpty();
          for (let i = 0; i < 8 && fits; i++) {
            pv.set(i & 1 ? fb.max.x : fb.min.x, i & 2 ? fb.max.y : fb.min.y, i & 4 ? fb.max.z : fb.min.z).project(camera);
            if (Math.abs(pv.x) > .93 || Math.abs(pv.y) > .93 || pv.z < -1 || pv.z > 1) fits = false;
          }
          if (!fits) doFit(false);
        }
        // surface/fence/lighting option changes keep the camera where it is —
        // the facility itself is already in frame, yanking is worse than losing a hint
      } else {
        updateEquipment(cfg);
      }
    },
    viewCenter,
    selectById,
    setView,
    fit() { doFit(); },
    toggleDims,
    setNight,
    setSurround,
    setFullscreen,
    quality() { return qualityLevel; },
    siteDebug() { return { ...surroundGroup?.userData.siteSummary, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }; },
    contextDebugView(angle = 0, radius = 95, height = 55) {
      state.view = 'perspective'; controls.minPolarAngle = 0.01; controls.maxPolarAngle = 1.555; controls.maxDistance = Math.max(500, radius * 3);
      cancelFocusReturn(); controls.autoRotate = false;
      tweenCamera(new THREE.Vector3(Math.sin(angle) * radius, height, Math.cos(angle) * radius), new THREE.Vector3(0, 0, 0), 700);
      syncToolbar();
    },
    cameraDebug() { return { pos: camera.position.toArray(), target: controls.target.toArray() }; },
    stats() { return { frames: frameCount, quality: qualityLevel, running: loopRunning, contextLost: state.contextLost }; },
    propsDebug() { return PROPS.children.length; },
    ambientDebug() {
      const out = [];
      for (const a of AMBIENT) {
        const g = a.person ? a.person.group : (a.cyc ? a.cyc.group : (a.group || null));
        if (g) out.push({ si: a.si, pos: [+g.position.x.toFixed(1), +g.position.z.toFixed(1)] });
        else out.push({ si: a.si });
      }
      return out;
    },
    rebuildDebug() { return rebuildCount; },
    /* test hook: drag registry snapshot (ids, bases, part counts) */
    dragDebug() {
      return {
        cb: !!onPinDrop, on: drag.on, mode: drag.mode || null,
        gizmo: gizmo.visible,
        sel: selectedUnit ? selectedUnit.id : null,
        pd: propDrag.on ? { started: propDrag.started, kind: propDrag.root?.userData?.propKind } : null,
        units: dragUnits.map((u) => ({
          id: u.id, q: u.q, base: [u.baseX, u.baseZ],
          rot: u.rotY || 0, elev: u.elev || 0, tiltX: u.tiltX || 0, tiltZ: u.tiltZ || 0,
          sel: u === selectedUnit,
          parts: [...u.targets, ...u.halos].map((obj) => ({
            t: obj.type || obj.constructor?.name,
            k: obj.userData?.sp3?.meta?.part || null,
            op: obj.material ? +obj.material.opacity.toFixed(2) : null,
            map: !!(obj.material && obj.material.map)
          }))
        }))
      };
    },
    destroy() {
      state.disposed = true;
      stopLoop();
      cancelFocusReturn();
      clearTimeout(contextLossTimer);
      if (intersectionObserver) intersectionObserver.disconnect();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('webglcontextlost', onContextLost, false);
      canvas.removeEventListener('webglcontextrestored', onContextRestored, false);
      if (ro) ro.disconnect();
      else if (typeof window !== 'undefined') window.removeEventListener('resize', fitSize);
      window.removeEventListener('keydown', onKey);
      el.removeEventListener('pointerdown', onPointerDown, true);
      el.removeEventListener('pointerdown', closeMoreMenu);
      el.removeEventListener('keydown', onSceneKey);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointermove', onPointerMove, true);
        window.removeEventListener('pointerup', onPointerUp, true);
        window.removeEventListener('pointercancel', onPointerCancel, true);
        window.removeEventListener('keyup', onSpaceUp, true);
      }
      controls.dispose();
      while (group.children.length) disposeChild(group.children.pop());
      if (surroundGroup) {
        environment.remove(surroundGroup);
        disposeChild(surroundGroup);
        surroundGroup = null;
      }
      while (PROPS.children.length) PROPS.remove(PROPS.children[PROPS.children.length - 1]);
      clearFx();
      while (dimsGroup.children.length) disposeChild(dimsGroup.children.pop());
      while (safetyGroup.children.length) disposeChild(safetyGroup.children.pop());
      clearPlayKids();
      while (guides.children.length) disposeChild(guides.children.pop());
      while (gizmo.children.length) disposeChild(gizmo.children.pop());
      scene.remove(guides, gizmo, FX, safetyGroup, playKidsGroup, matchGroup);
      renderer.dispose();
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      if (toolbar.parentNode) toolbar.parentNode.removeChild(toolbar);
      if (hudEl.parentNode) hudEl.parentNode.removeChild(hudEl);
      if (enBadgeEl.parentNode) enBadgeEl.parentNode.removeChild(enBadgeEl);
      if (propHintEl.parentNode) propHintEl.parentNode.removeChild(propHintEl);
      Object.values(propMat).forEach((m) => m?.dispose?.());
      Object.values(propGeo).forEach((g) => g?.dispose?.());
      el.classList.remove('sp3d-host', 'sp3d-fs');
      if (el.__sp3d === handle) el.__sp3d = null;
    }
  };
  el.__sp3d = handle;
  if (typeof window !== 'undefined') {
    const fenceShadowClass = (node) => {
      const sp3 = node?.userData?.sp3;
      const kind = sp3?.meta?.kind;
      if (!isFenceKind(kind)) return null;
      if (node.userData?.fenceRail) return 'rail';
      if (node.userData?.fenceCap) return 'cap';
      if (node.userData?.fenceFooting) return 'footing';
      if (node.userData?.fenceFill) return 'panel-fill';
      if (sp3.type === 'net-panel') return kind === 'gallery-net' ? 'gallery-net' : 'panel';
      if (kind === 'gate') return 'gate';
      if (kind === 'fence-post') return 'post';
      return kind;
    };
    window.__sp3debug = {
      props: () => PROPS.children.length,
      propScreenPos() {
        const root = propRoots.find((p) => p.userData?.ballType);
        if (!root) return null;
        const p = root.getWorldPosition(new THREE.Vector3()).project(camera);
        const r = canvas.getBoundingClientRect();
        return { x: r.left + (p.x + 1) * r.width / 2, y: r.top + (-p.y + 1) * r.height / 2 };
      },
      propScreen(i) {
        const root = propRoots[Number(i) || 0];
        if (!root) return null;
        const p = root.getWorldPosition(new THREE.Vector3()).project(camera);
        const r = canvas.getBoundingClientRect();
        return { x: r.left + (p.x + 1) * r.width / 2, y: r.top + (-p.y + 1) * r.height / 2, kind: root.userData.propKind };
      },
      surround: () => ({ kind: state.surround, children: surroundGroup ? surroundGroup.children.length : 0 }),
      apronBounds() {
        const apronBox = new THREE.Box3().setFromObject(apronGroup);
        const fieldBox = new THREE.Box3();
        let fieldCount = 0;
        group.traverse((node) => {
          if (node.userData?.sp3?.meta?.kind !== 'field') return;
          fieldBox.expandByObject(node);
          fieldCount++;
        });
        return {
          apron: { min: apronBox.min.toArray(), max: apronBox.max.toArray(), count: apronGroup.children.length },
          field: { min: fieldBox.min.toArray(), max: fieldBox.max.toArray(), count: fieldCount }
        };
      },
      fenceShadows() {
        const out = {};
        group.traverse((node) => {
          const cls = fenceShadowClass(node);
          if (!cls) return;
          const row = out[cls] || { total: 0, cast: 0 };
          row.total++;
          if (node.castShadow) row.cast++;
          out[cls] = row;
        });
        for (const cls of ['post', 'footing', 'panel', 'panel-fill', 'rail', 'gate', 'gallery-net', 'cap']) {
          if (!out[cls]) out[cls] = { total: 0, cast: 0 };
        }
        return out;
      },
      fenceShadowAssertion() {
        const report = window.__sp3debug.fenceShadows();
        const allowed = new Set(['post', 'footing']);
        const violations = Object.entries(report)
          .filter(([cls, row]) => !allowed.has(cls) && row.cast > 0)
          .map(([cls, row]) => ({ cls, cast: row.cast }));
        return { report, violations, ok: violations.length === 0 };
      },
      setFenceShadows(className, enabled) {
        let changed = 0;
        group.traverse((node) => {
          if (fenceShadowClass(node) !== className) return;
          node.castShadow = !!enabled;
          changed++;
        });
        return { className, enabled: !!enabled, changed, report: window.__sp3debug.fenceShadows() };
      },
      ballScreenRadius() {
        const root = propRoots.find((p) => p.userData?.ballType);
        if (!root) return null;
        const center = root.getWorldPosition(new THREE.Vector3()).project(camera);
        const edge = root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(root.userData.radius || 0.1, 0, 0)).project(camera);
        const r = canvas.getBoundingClientRect();
        const cx = (center.x + 1) * r.width / 2, cy = (-center.y + 1) * r.height / 2;
        const ex = (edge.x + 1) * r.width / 2, ey = (-edge.y + 1) * r.height / 2;
        return Math.hypot(ex - cx, ey - cy);
      },
      pointerVelocity: () => pointerVelocity().toArray(),
      pointerTrail: () => pointerTrail.map((p) => ({ ...p })),
      propState(i) {
        const root = propRoots[Number(i) || 0];
        if (!root) return null;
        return { position: root.position.toArray(), velocity: root.userData.velocity?.toArray() || null };
      },
      setPropState(i, position, velocity) {
        const root = propRoots[Number(i) || 0];
        if (!root) return false;
        const b = root.userData;
        if (position) root.position.set(position[0], position[1], position[2]);
        b.velocity = velocity ? new THREE.Vector3(velocity[0], velocity[1], velocity[2]) : null;
        b.prevY = root.position.y; b.rimAwarded = false;
        if (b.velocity) activateBody(b);
        return true;
      },
      rims: () => rimTargets().map((r) => ({ position: r.pos.toArray(), radius: r.radius })),
      fx: () => FX.children.length,
      fit: () => { const f = fitInfo(); const bb = new THREE.Box3().setFromObject(group); return { c: f.c.toArray(), r: f.r, dist: f.dist, min: bb.min.toArray(), max: bb.max.toArray(), aspect: camera.aspect, cam: camera.position.toArray(), tgt: controls.target.toArray(), w: canvas.clientWidth, h: canvas.clientHeight }; },
      photoCards: () => {
        let n = 0;
        group.traverse((node) => { if (node.userData?.photoCard === true) n++; });
        return n;
      },
      rebuilds: rebuildCount,
      position: (i) => {
        const root = propRoots[Number(i) || 0];
        return root ? [root.position.x, root.position.y, root.position.z] : null;
      },
      deselect: () => { deselect(); return true; },
      select: (i) => {
        const u = dragUnits[Number(i) || 0];
        if (!u) return false;
        selectUnit(u);
        return true;
      },
      kick: (i) => {
        const root = propRoots[Number(i) || 0];
        if (root) kickBody(root, root.position);
        return !!root;
      },
      units: () => dragUnits.map((u) => {
        const t = u.targets && u.targets[0];
        const o = t && t.userData && t.userData.sp3;
        const source = (u.targets || []).map((target) => target.userData && target.userData.sp3)
          .find((item) => item && item.meta && item.meta.fp) || o;
        const box = new THREE.Box3();
        let parts = 0;
        for (const target of (u.targets || [])) { box.expandByObject(target); parts += target.children.length; }
        const sz = box.isEmpty() ? null : box.getSize(new THREE.Vector3());
        return {
          id: u.id, name: u.name,
          img: source && source.img,
          purp: source && source.meta && source.meta.purp, dims: source && source.meta && source.meta.dims, size: source && source.size,
          fp: (source && source.meta && source.meta.fp) || u.fp,
          bbox: sz ? [sz.x, sz.y, sz.z].map((v) => Math.round(v * 100) / 100) : null,
          parts, targets: (u.targets || []).length
        };
      }),
      mats: (i) => {
        const u = dragUnits[Number(i) || 0];
        if (!u) return null;
        const out = [];
        (u.targets || []).forEach((t) => t.traverse((n) => {
          if (n.material && n.material.color && out.length < 80) out.push({ pal: n.userData.palette, pp: !!n.userData.photoPlane, pan: !!n.userData.photoPanel, vis: n.visible, c: '#' + n.material.color.getHexString(), op: n.material.opacity, tr: n.material.transparent, mp: !!n.material.map, em: n.material.emissive && '#' + n.material.emissive.getHexString() });
        }));
        return out;
      },
      probe: (i) => {
        const u = dragUnits[Number(i) || 0];
        if (!u) return null;
        return (u.targets || []).map((t) => {
          const chain = [];
          for (let n = t; n; n = n.parent) chain.push({ type: n.type, sc: [n.scale.x, n.scale.y, n.scale.z].map((v) => +v.toFixed(3)), pos: [n.position.x, n.position.y, n.position.z].map((v) => +v.toFixed(2)), rot: [n.rotation.x, n.rotation.y, n.rotation.z].map((v) => +v.toFixed(2)), kids: n.children.length, vis: n.visible });
          const box = new THREE.Box3().setFromObject(t);
          return { bbox: box.isEmpty() ? null : [box.min.y, box.max.y].map((v) => +v.toFixed(2)), chain };
        });
      },
      look: (i, dist) => {
        const u = dragUnits[Number(i) || 0];
        if (!u) return false;
        const p = { x: u.baseX, y: u.baseY || 0, z: u.baseZ };
        const d = Number(dist) || 8;
        controls.target.set(p.x, p.y + 1, p.z);
        camera.position.set(p.x + d * 0.7, p.y + d * 0.55, p.z + d * 0.7);
        controls.update();
    if (unitSprings.hasActive()) {
      const moved = unitSprings.step(dt, (u, liftY) => {
        for (const t of u.targets) {
          t.position.y = liftY + u.elev + (u.targetOffsets.get(t) || 0);
        }
        updateContactShadows(u);
      });
      if (moved) invalidateShadows();
    }
        return true;
      },
      lookAt: (tx, ty, tz, cx, cy, cz) => {
        controls.target.set(tx, ty, tz);
        camera.position.set(cx, cy, cz);
        controls.update();
    if (unitSprings.hasActive()) {
      const moved = unitSprings.step(dt, (u, liftY) => {
        for (const t of u.targets) {
          t.position.y = liftY + u.elev + (u.targetOffsets.get(t) || 0);
        }
        updateContactShadows(u);
      });
      if (moved) invalidateShadows();
    }
        return true;
      },
      en1176: () => ({ ...lastEnStatus }),
      planSeed: () => planSeedFor(state.config),
      kids: () => PLAY_KIDS.map((k) => ({
        idx: k.idx, state: k.state, mode: k.mode, slot: k.slotIdx, targetKey: k.targetKey,
        speed: +(k.curSpeed || 0).toFixed(2),
        x: +k.person.group.position.x.toFixed(2),
        y: +k.person.group.position.y.toFixed(2),
        z: +k.person.group.position.z.toFixed(2)
      })),
      street: () => ({
        vehicles: STREET_VEHICLES.map((v) => ({
          type: v.vehicleType, dir: v.dir, speed: +v.curSpeed.toFixed(2), yielding: !!v.yielding,
          x: +v.group.position.x.toFixed(2), z: +v.group.position.z.toFixed(2)
        })),
        crossers: ACTIVE_CROSSERS.map((c, idx) => ({
          idx, active: !!c.active, x: +c.x.toFixed(2), z: +c.z.toFixed(2)
        })),
        care: STREET_CARE.map((g) => ({
          kind: g.kind, watering: !!g.watering,
          x: +g.person.group.position.x.toFixed(2), z: +g.person.group.position.z.toFixed(2)
        })),
        meta: surroundGroup?.userData?.streetMeta ? {
          crossings: (surroundGroup.userData.streetMeta.crossings || []).length,
          doors: (surroundGroup.userData.streetMeta.doors || []).length,
          benches: (surroundGroup.userData.streetMeta.benches || []).length,
          flowerbeds: (surroundGroup.userData.streetMeta.flowerbeds || []).length
        } : null
      })
    };
    Object.defineProperty(window.__sp3debug, 'rebuilds', {
      configurable: true,
      get: () => rebuildCount
    });
  }
  return handle;
}

let stylesDone = false;
function ensureStyles() {
  if (stylesDone || typeof document === 'undefined') return;
  stylesDone = true;
  const st = document.createElement('style');
  st.textContent =
    '.sp3d-toolbar{position:absolute;top:10px;left:10px;right:10px;display:flex;gap:5px;z-index:5;flex-wrap:nowrap;align-items:center;justify-content:flex-end;pointer-events:none}' +
    '.sp3d-toolbar>*{pointer-events:auto}' +
    '.sp3d-more-wrap{position:relative;display:inline-flex;align-items:center}' +
    '.sp3d-more-btn{min-width:30px;padding:6px 8px;font-size:13px;letter-spacing:.08em}' +
    '.sp3d-more-menu{position:absolute;top:calc(100% + 6px);right:0;min-width:190px;padding:8px;border-radius:12px;border:1px solid rgba(148,163,184,0.35);background:rgba(15,23,42,0.9);backdrop-filter:blur(8px);box-shadow:0 12px 32px rgba(0,0,0,0.35);display:grid;gap:5px;z-index:30}' +
    '.sp3d-more-menu[hidden]{display:none}' +
    '.sp3d-more-menu .sp3d-btn{text-align:left;width:100%}' +
    '.sp3d-surround{display:grid;gap:4px;margin-top:4px;padding-top:6px;border-top:1px solid rgba(148,163,184,0.22)}' +
    '.sp3d-surround-title{padding:2px 4px;color:#94a3b8;font:600 10px/1 system-ui,sans-serif;text-transform:uppercase;letter-spacing:.05em}' +
    '.sp3d-btn{appearance:none;border:1px solid rgba(148,163,184,0.42);background:rgba(15,23,42,0.74);color:#f1f5f9;' +
    'font:600 11px/1 system-ui,sans-serif;padding:6px 10px;border-radius:8px;cursor:pointer;backdrop-filter:blur(6px);transition:border-color .12s ease,background .12s ease}' +
    '.sp3d-btn:hover{border-color:rgba(226,232,240,0.85);background:rgba(30,41,59,0.88)}' +
    '.sp3d-btn.active{background:rgba(14,116,144,0.92);border-color:rgba(56,189,248,0.9);color:#f0f9ff}' +
    '.sp3d-hud{position:absolute;z-index:20;left:8px;bottom:8px;background:rgba(15,23,42,0.66);backdrop-filter:blur(6px);border:1px solid rgba(56,189,248,0.3);border-radius:14px;padding:4px 9px;box-shadow:0 4px 14px rgba(0,0,0,0.28);color:#f8fafc;font:500 10px/1.2 system-ui,sans-serif;user-select:none;pointer-events:auto;transition:opacity 0.15s ease;max-width:95%}' +
    '.sp3d-hud-row{display:flex;align-items:center;justify-content:space-between;gap:8px}' +
    '.sp3d-hud-btn{appearance:none;background:#1e293b;border:1px solid #334155;color:#f1f5f9;padding:3px 7px;border-radius:5px;cursor:pointer;font:600 11px/1 system-ui,sans-serif;transition:all 0.12s ease}' +
    '.sp3d-hud-btn:hover{background:#334155;border-color:#38bdf8;color:#38bdf8}' +
    '.sp3d-hud-btn.on{background:#075985;border-color:#38bdf8;color:#f0f9ff}' +
    '.sp3d-hud-hint{font-size:9px;line-height:1.25;color:#94a3b8;margin:0 0 5px;max-width:430px;text-align:center}' +
    '.sp3d-hud-btn:active{transform:scale(0.96)}' +
    '.sp3d-en-badge{position:absolute;bottom:10px;right:10px;z-index:6;display:inline-flex;align-items:center;gap:6px;padding:6px 11px;background:rgba(255,255,255,0.95);border:1px solid #151515;color:#151515;font:650 11px/1 "Inter",system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;pointer-events:none}' +
    '.sp3d-en-badge::before{content:"";width:7px;height:7px;background:#256c47;display:inline-block}' +
    '.sp3d-en-badge.is-warn{border-color:#f05e0e;color:#151515;background:#fff8f4}' +
    '.sp3d-en-badge.is-warn::before{background:#f05e0e}';
  document.head.appendChild(st);
}

function supported() {
  try {
    if (typeof window === 'undefined' || !window.WebGLRenderingContext) return false;
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch (_) { return false; }
}

window.SportsScene3D = { mount, supported };
try { window.dispatchEvent(new CustomEvent('sportsscene3d:ready')); } catch (_) { /* no-op */ }
export { mount, supported };
