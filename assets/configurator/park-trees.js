/* ═══════════════════════════════════════════════════════════════════
   park-trees.js — Lightweight Photorealistic Botanical Trees
   Replaces smooth cartoon spheres/cones with:
     - Tapered leaning trunks with flared root bases & real branching limbs
     - High-detail procedural CanvasTextures of REAL leaf clusters, birch
       sprigs, and evergreen spruce/pine needle boughs (alphaTest: 0.42)
     - Curved multi-plane foliage cards (zero sphere/cone balloon look!)
     - Authentic bark textures (oak/pine furrow bark + silver birch lenticels)
     - 100% instancing-friendly shared geometries & materials (tiny draw calls)
   ═══════════════════════════════════════════════════════════════════ */

import * as THREE from 'three';

const TAU = Math.PI * 2;
const TEX_CACHE = new Map();
const MAT_CACHE = new Map();
const GEO_CACHE = new Map();

function mulberry32(seed) {
  let a = (seed >>> 0) || 4219;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── 1. Procedural Bark Textures ─────────────────────────────────── */
export function getBarkMaterial(kind = 'oak') {
  const key = 'bark|' + kind;
  if (MAT_CACHE.has(key)) return MAT_CACHE.get(key);
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const rnd = mulberry32(kind === 'birch' ? 911 : 307);

  if (kind === 'birch') {
    g.fillStyle = '#ddd7cb';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 48; i++) {
      const y = rnd() * S, x = rnd() * S, w = 10 + rnd() * 26, h = 1.5 + rnd() * 3.5;
      g.fillStyle = rnd() < 0.65 ? '#3e3933' : '#6c655c';
      g.globalAlpha = 0.55 + rnd() * 0.35;
      g.fillRect(x, y, w, h);
    }
    // Dark diamond knot scars
    for (let i = 0; i < 6; i++) {
      g.fillStyle = '#2d2823';
      g.globalAlpha = 0.72;
      g.beginPath();
      g.ellipse(rnd() * S, rnd() * S, 6 + rnd() * 6, 4 + rnd() * 4, 0, 0, TAU);
      g.fill();
    }
  } else {
    g.fillStyle = '#5c4634';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 120; i++) {
      const x = rnd() * S;
      const w = 1.5 + rnd() * 3.8;
      g.fillStyle = rnd() < 0.55 ? '#3f2e21' : '#735a44';
      g.globalAlpha = 0.35 + rnd() * 0.35;
      g.fillRect(x, 0, w, S);
    }
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = '#2e2016';
      g.globalAlpha = 0.4;
      g.lineWidth = 1;
      const x = rnd() * S, y = rnd() * S;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd() - 0.5) * 8, y + 18 + rnd() * 28);
      g.stroke();
    }
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.94, metalness: 0.0
  });
  mat.userData.__shared = true;
  MAT_CACHE.set(key, mat);
  return mat;
}

/* ── 2. High-Detail Procedural Alpha-Cutout Foliage Cluster Textures ── */
function createLeafClusterTexture(kind = 'broadleaf') {
  const key = 'leafTex|' + kind;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, S, S);
  const rnd = mulberry32(kind === 'conifer' ? 7103 : kind === 'birch' ? 5191 : kind === 'maple' ? 8821 : 2207);

  if (kind === 'conifer' || kind === 'pine') {
    // Rich radiating evergreen spruce/pine needle sprays
    const cx = S * 0.5, cy = S * 0.52;
    const twigCount = kind === 'pine' ? 14 : 18;
    // Fine dark brown inner twigs
    g.strokeStyle = '#3f3022';
    g.lineWidth = 3.2;
    g.lineCap = 'round';
    for (let t = 0; t < twigCount; t++) {
      const a = (t / twigCount) * TAU + (rnd() - 0.5) * 0.25;
      const len = S * (0.26 + rnd() * 0.18);
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      g.stroke();
    }
    // Layered needle needles radiating from each twig
    const cols = kind === 'pine'
      ? ['#2d4e2f', '#385d38', '#446b41', '#4f7649']
      : ['#22412c', '#2c5236', '#37613f', '#437049'];
    for (let t = 0; t < twigCount * 2; t++) {
      const a = rnd() * TAU;
      const dist = S * (0.04 + Math.pow(rnd(), 0.72) * 0.36);
      const bx = cx + Math.cos(a) * dist;
      const by = cy + Math.sin(a) * dist;
      const needles = 16;
      for (let n = 0; n < needles; n++) {
        const na = a + (rnd() - 0.5) * 1.9;
        const nLen = 10 + rnd() * 14;
        g.strokeStyle = cols[Math.floor((dist / (S * 0.42)) * cols.length) % cols.length];
        g.lineWidth = 2.6 + rnd() * 1.6;
        g.beginPath();
        g.moveTo(bx, by);
        g.lineTo(bx + Math.cos(na) * nLen, by + Math.sin(na) * nLen);
        g.stroke();
      }
    }
  } else {
    // Broadleaf / birch / ornamental maple — clustered pointed leaves on fine twigs
    const cx = S * 0.5, cy = S * 0.5;
    const leafCount = kind === 'birch' ? 78 : 92;
    const palettes = {
      broadleaf: ['#2e4d25', '#3c612e', '#4c7638', '#5e8842', '#70984c'],
      birch:     ['#4a6b31', '#5c803b', '#709446', '#83a552', '#95b260'],
      maple:     ['#8f4a24', '#ab5e29', '#c4762e', '#d69037', '#e0a94a'],
    };
    const pal = palettes[kind] || palettes.broadleaf;
    // Draw fine branching inner twigs first
    g.strokeStyle = '#473628';
    g.lineWidth = 2.2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + (rnd() - 0.5) * 0.35;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * S * 0.30, cy + Math.sin(a) * S * 0.30);
      g.stroke();
    }
    // Paint leaves from center outward (darker deep inside, sunlit bright at outer rim)
    const leaves = [];
    for (let i = 0; i < leafCount; i++) {
      const a = rnd() * TAU;
      const r = Math.pow(rnd(), 0.62) * S * 0.38;
      leaves.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, rNorm: r / (S * 0.38), a: a + (rnd() - 0.5) * 1.1 });
    }
    leaves.sort((p, q) => p.rNorm - q.rNorm);
    for (const lf of leaves) {
      const len = (kind === 'birch' ? 16 : 20) + rnd() * 11;
      const wid = len * (kind === 'birch' ? 0.50 : 0.62);
      const colIdx = Math.min(pal.length - 1, Math.floor(lf.rNorm * pal.length * 0.85 + rnd() * 1.2));
      g.save();
      g.translate(lf.x, lf.y);
      g.rotate(lf.a);
      g.fillStyle = pal[colIdx];
      g.beginPath();
      g.moveTo(-len * 0.45, 0);
      g.quadraticCurveTo(0, -wid, len * 0.55, 0);
      g.quadraticCurveTo(0, wid, -len * 0.45, 0);
      g.closePath();
      g.fill();
      // Subtle midrib highlight
      g.strokeStyle = 'rgba(255,255,235,0.12)';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(-len * 0.35, 0);
      g.lineTo(len * 0.38, 0);
      g.stroke();
      g.restore();
    }
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  TEX_CACHE.set(key, tex);
  return tex;
}

export function getFoliageCardMaterial(kind = 'broadleaf') {
  const key = 'leafMat|' + kind;
  if (MAT_CACHE.has(key)) return MAT_CACHE.get(key);
  const mat = new THREE.MeshStandardMaterial({
    map: createLeafClusterTexture(kind),
    alphaTest: 0.40,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
  });
  mat.userData.__shared = true;
  MAT_CACHE.set(key, mat);
  return mat;
}

/* ── 3. Shared Curved Multi-Plane Foliage Cluster Geometry ────────── */
// 3 softly cupped, intersecting cards in ONE tiny geometry (18 tris!)
// Reads volumetric from every azimuth AND top-down without looking like a ball.
export function getFoliageClusterGeo() {
  const key = 'clusterGeo';
  if (GEO_CACHE.has(key)) return GEO_CACHE.get(key);
  const pos = [];
  const uvs = [];
  const norm = [];
  const idx = [];
  let vBase = 0;

  const pushCuppedCard = (rotY, rotX, rotZ, scale = 1.0) => {
    const seg = 2;
    const mat4 = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ)),
      new THREE.Vector3(scale, scale, scale)
    );
    const nMat = new THREE.Matrix3().getNormalMatrix(mat4);
    const v = new THREE.Vector3();
    const nv = new THREE.Vector3();
    for (let iy = 0; iy <= seg; iy++) {
      for (let ix = 0; ix <= seg; ix++) {
        const u = ix / seg, w = iy / seg;
        const x = (u - 0.5) * 1.15;
        const y = (w - 0.5) * 1.15;
        // Soft dome cup so no flat razor edge catches harsh speculars
        const z = -0.18 * ((u - 0.5) * (u - 0.5) + (w - 0.5) * (w - 0.5)) * 4.0;
        v.set(x, y, z).applyMatrix4(mat4);
        pos.push(v.x, v.y, v.z);
        uvs.push(u, w);
        // Outward-biased spherical normal for lush soft sunlit crown shading!
        nv.set(x * 0.65, y * 0.65 + 0.55, 0.72).normalize().applyMatrix3(nMat).normalize();
        norm.push(nv.x, nv.y, nv.z);
      }
    }
    const stride = seg + 1;
    for (let iy = 0; iy < seg; iy++) {
      for (let ix = 0; ix < seg; ix++) {
        const a = vBase + iy * stride + ix;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        idx.push(a, b, d, a, d, c);
      }
    }
    vBase += stride * stride;
  };

  // Three intersecting cupped planes: vertical cross + tilted canopy umbrella
  pushCuppedCard(0.0, 0.14, 0.05, 1.0);
  pushCuppedCard(1.08, -0.16, -0.06, 0.96);
  pushCuppedCard(2.14, 0.92, 0.12, 1.02);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setIndex(idx);
  geo.userData.__shared = true;
  GEO_CACHE.set(key, geo);
  return geo;
}

export function getTrunkGeo() {
  const key = 'trunkGeo';
  if (GEO_CACHE.has(key)) return GEO_CACHE.get(key);
  const geo = new THREE.CylinderGeometry(0.44, 1.0, 1.0, 8, 3);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // Natural flared root collar at bottom (y = -0.5)
    const rootT = Math.max(0, (-y - 0.18) / 0.32);
    const flare = 1 + rootT * rootT * 0.42;
    p.setXYZ(i, x * flare, y, z * flare);
  }
  geo.computeVertexNormals();
  geo.userData.__shared = true;
  GEO_CACHE.set(key, geo);
  return geo;
}

export function getBranchGeo() {
  const key = 'branchGeo';
  if (GEO_CACHE.has(key)) return GEO_CACHE.get(key);
  const geo = new THREE.CylinderGeometry(0.32, 0.85, 1.0, 6);
  geo.userData.__shared = true;
  GEO_CACHE.set(key, geo);
  return geo;
}

/* ── 4. Assemble a Single Realistic Botanical Tree Group ─────────── */
export function buildBotanicalTree({
  height = 5.8,
  crown = 2.0,
  variant = 'broadleaf', // 'broadleaf' | 'birch' | 'conifer' | 'pine' | 'ornamental'
  seed = 1337,
  lean = 0.06,
  autumn = false,
  castShadow = true,
  tagBatch = null,
} = {}) {
  const rnd = mulberry32(seed);
  const g = new THREE.Group();
  const barkMat = getBarkMaterial(variant === 'birch' ? 'birch' : 'oak');
  const leafKind = variant === 'conifer' ? 'conifer'
    : variant === 'pine' ? 'pine'
    : variant === 'birch' ? 'birch'
    : (variant === 'ornamental' && autumn) ? 'maple'
    : 'broadleaf';
  const leafMat = getFoliageCardMaterial(leafKind);
  const trunkGeo = getTrunkGeo();
  const branchGeo = getBranchGeo();
  const cardGeo = getFoliageClusterGeo();

  const addMesh = (geo, mat, px, py, pz, sx, sy, sz, rx = 0, ry = 0, rz = 0, batch = 'static', cast = castShadow) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px, py, pz);
    m.scale.set(sx, sy, sz);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = cast;
    m.receiveShadow = true;
    if (tagBatch) m.userData.foliageBatch = batch;
    g.add(m);
    return m;
  };

  const addLimb = (x0, y0, z0, x1, y1, z1, r) => {
    const u = new THREE.Vector3(x0, y0, z0);
    const v = new THREE.Vector3(x1, y1, z1);
    const d = v.clone().sub(u);
    const len = d.length();
    if (len < 0.05) return;
    const m = new THREE.Mesh(branchGeo, barkMat);
    m.position.copy(u).add(v).multiplyScalar(0.5);
    m.scale.set(r, len, r);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    m.castShadow = castShadow;
    m.receiveShadow = true;
    if (tagBatch) m.userData.foliageBatch = 'static';
    g.add(m);
  };

  const windTag = tagBatch || 'wind0';

  if (variant === 'conifer') {
    const tH = height * 0.88;
    const rBase = Math.max(0.14, height * 0.032);
    addMesh(trunkGeo, barkMat, 0, tH * 0.5, 0, rBase, tH, rBase, 0, 0, lean * 0.35, 'static');
    // Whorled evergreen spruce boughs made of real needle cards (NOT flat cones!)
    const tiers = 6;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const y = height * (0.24 + t * 0.66);
      const ringR = crown * (1.02 - t * 0.72);
      const cardsInTier = i < 2 ? 5 : (i < 4 ? 4 : 3);
      for (let k = 0; k < cardsInTier; k++) {
        const a = (k / cardsInTier) * TAU + i * 0.85 + rnd() * 0.35;
        const cx = Math.cos(a) * ringR * 0.55;
        const cz = Math.sin(a) * ringR * 0.55;
        const cs = (1.15 - t * 0.45) * crown * 0.72 * (0.9 + rnd() * 0.22);
        addMesh(cardGeo, leafMat, cx, y, cz, cs, cs * 0.62, cs, 0.25 + rnd() * 0.22, a, (rnd() - 0.5) * 0.25, windTag);
      }
    }
    // Leader crown tip
    addMesh(cardGeo, leafMat, 0, height * 0.94, 0, crown * 0.48, crown * 0.68, crown * 0.48, 0, rnd() * TAU, 0, windTag);
  } else if (variant === 'pine') {
    // Mediterranean umbrella pine with tall curved trunk & broad flat radiating boughs
    const tH = height * 0.74;
    const rBase = Math.max(0.15, height * 0.030);
    addMesh(trunkGeo, barkMat, lean * tH * 0.25, tH * 0.5, 0, rBase, tH, rBase, 0, 0, lean * 0.65, 'static');
    const topX = lean * tH * 0.58;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + rnd() * 0.45;
      const ex = topX + Math.cos(a) * crown * 0.85;
      const ez = Math.sin(a) * crown * 0.85;
      addLimb(topX * 0.75, tH * 0.78, 0, ex, height * 0.78, ez, 0.065);
      const cs = crown * (0.95 + rnd() * 0.25);
      addMesh(cardGeo, leafMat, ex * 0.88, height * 0.82 + (rnd() - 0.5) * 0.3, ez * 0.88, cs, cs * 0.48, cs, (rnd() - 0.5) * 0.25, a, (rnd() - 0.5) * 0.22, windTag);
    }
    addMesh(cardGeo, leafMat, topX, height * 0.88, 0, crown * 1.12, crown * 0.46, crown * 1.05, 0, rnd() * TAU, 0, windTag);
  } else if (variant === 'birch') {
    // Slender silver birch with airy upward branching & delicate sunlit sprays
    const tH = height * 0.82;
    const rBase = Math.max(0.10, height * 0.020);
    addMesh(trunkGeo, barkMat, lean * tH * 0.2, tH * 0.5, 0, rBase, tH, rBase, 0, 0, lean * 0.55, 'static');
    const topX = lean * tH * 0.42;
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const by = height * (0.42 + t * 0.36);
      const a = i * 2.399 + rnd() * 0.4;
      const ex = topX + Math.cos(a) * crown * (0.58 - t * 0.12);
      const ez = Math.sin(a) * crown * (0.58 - t * 0.12);
      addLimb(topX * t, by - 0.35, 0, ex, by + 0.35, ez, 0.042);
      const cs = crown * (0.85 + rnd() * 0.24);
      addMesh(cardGeo, leafMat, ex, by + 0.25, ez, cs, cs * 0.92, cs, (rnd() - 0.5) * 0.3, a, (rnd() - 0.5) * 0.3, windTag);
    }
    addMesh(cardGeo, leafMat, topX, height * 0.90, 0, crown * 0.88, crown * 0.98, crown * 0.88, 0, rnd() * TAU, 0, windTag);
  } else {
    // Spreading broadleaf oak / linden / ornamental maple with visible forked boughs
    const stemH = height * 0.46;
    const rBase = Math.max(0.16, height * 0.036);
    addMesh(trunkGeo, barkMat, 0, stemH * 0.5, 0, rBase, stemH, rBase, 0, 0, lean * 0.45, 'static');
    const forkX = -Math.sin(lean * 0.45) * stemH * 0.5;
    const limbs = 5;
    for (let i = 0; i < limbs; i++) {
      const a = (i / limbs) * TAU + rnd() * 0.42;
      const spread = crown * (0.62 + rnd() * 0.34);
      const tipY = height * (0.62 + rnd() * 0.20);
      const ex = forkX + Math.cos(a) * spread;
      const ez = Math.sin(a) * spread;
      addLimb(forkX * 0.8, stemH * 0.84, 0, ex, tipY, ez, rBase * 0.44);
      const cs = crown * (0.98 + rnd() * 0.32);
      addMesh(cardGeo, leafMat, ex * 0.86, tipY + 0.18, ez * 0.86, cs, cs * 0.78, cs, (rnd() - 0.5) * 0.35, a, (rnd() - 0.5) * 0.25, windTag);
    }
    // Crown apex & mid-fill cards so silhouettes are rich from every angle
    addMesh(cardGeo, leafMat, forkX, height * 0.82, 0, crown * 1.18, crown * 0.86, crown * 1.12, (rnd() - 0.5) * 0.2, rnd() * TAU, 0, windTag);
    addMesh(cardGeo, leafMat, forkX + (rnd() - 0.5) * crown * 0.3, height * 0.68, (rnd() - 0.5) * crown * 0.3, crown * 1.05, crown * 0.74, crown * 1.02, 0.2, rnd() * TAU, 0, windTag);
  }

  return g;
}

/* ── 5. Realistic Botanical Shrub Cluster (alpha leaf cards, zero spheres) ── */
export function buildBotanicalShrub({ scale = 0.8, seed = 771, bloomColor = null, tagBatch = null } = {}) {
  const rnd = mulberry32(seed);
  const g = new THREE.Group();
  const leafMat = getFoliageCardMaterial('broadleaf');
  const cardGeo = getFoliageClusterGeo();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + rnd() * 0.6;
    const dist = i === 0 ? 0 : 0.38 * scale;
    const s = scale * (i === 0 ? 0.92 : 0.68 + rnd() * 0.16);
    const m = new THREE.Mesh(cardGeo, leafMat);
    m.position.set(Math.cos(a) * dist, s * 0.42, Math.sin(a) * dist);
    m.scale.set(s * 1.18, s * 0.72, s * 1.15);
    m.rotation.set((rnd() - 0.5) * 0.25, rnd() * TAU, (rnd() - 0.5) * 0.25);
    m.castShadow = false;
    m.receiveShadow = true;
    if (tagBatch) m.userData.foliageBatch = tagBatch;
    g.add(m);
  }
  if (bloomColor) {
    const bm = new THREE.MeshStandardMaterial({ color: bloomColor, roughness: 0.78 });
    const bg = new THREE.SphereGeometry(0.08 * scale, 6, 5);
    for (let i = 0; i < 4; i++) {
      const a = rnd() * TAU;
      const d = rnd() * 0.45 * scale;
      const fl = new THREE.Mesh(bg, bm);
      fl.position.set(Math.cos(a) * d, (0.48 + rnd() * 0.22) * scale, Math.sin(a) * d);
      g.add(fl);
    }
  }
  return g;
}
