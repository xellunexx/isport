import * as THREE from 'three';

/** A bounded Common Ground block driven by the plan's deterministic seed.
 * All measurements are metres: land and paths grow with the sports footprint;
 * architecture, groves, kerbs, zebra crossings and residents do not.
 * Exports `root.userData.streetMeta` (two-way lanes, crossings, doorways,
 * benches, sidewalks) so ambient traffic & purposeful residents act on real geometry. */
export function buildBoundedPark(kind, L, W, nightMaterials = [], seedIn = 7821) {
  const root = new THREE.Group();
  root.name = 'common-ground-' + kind;
  const rural = kind === 'village', field = kind === 'field', urban = !rural && !field;
  const cx = Math.max(1, L / 2) + 3, cz = Math.max(1, W / 2) + 3;
  const wing = field ? 14 : 24;
  const left = -cx - 11, right = cx + wing, back = -cz - 12, front = cz + 12;
  const sw = field ? 0 : 3.2, rw = field ? 0 : rural ? 4.8 : 7.4; // wider 2-way road for clear right-hand lanes
  const verge = field ? 5 : 3.6, bDepth = rural ? 9 : 11;
  const edge = 3.6;
  const minX = left - sw - rw - verge - bDepth - edge, maxX = right + sw + rw + verge + bDepth + edge;
  const minZ = back - sw - rw - verge - bDepth - edge, maxZ = front + sw + rw + verge + bDepth + edge;
  const midX = (minX + maxX) / 2, midZ = (minZ + maxZ) / 2;

  // Deterministic PRNG seeded from the plan (never identical across different plans)
  let seed = (Number.isFinite(seedIn) ? (seedIn >>> 0) : 7821) || 7821;
  const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };

  const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.86, ...extra });
  const M = {
    slab: material('#dcd4c0', { roughness: 0.92 }),
    apron: material('#e7e1d2', { roughness: 0.88 }),
    kerb: material('#bcb5a6', { roughness: 0.84 }),
    path: material('#ebe4d6', { roughness: 0.88 }),
    lawn: material(field ? '#8a996e' : '#8ea073', { roughness: 0.94 }),
    lawn2: material('#7e9164', { roughness: 0.94 }),
    lawn3: material('#99ac7d', { roughness: 0.94 }),
    berm: material('#849869', { roughness: 0.95 }),
    asphalt: material(rural ? '#7f7a6f' : '#585f67', { roughness: 0.90 }),
    white: material('#f5f2e8', { roughness: 0.76 }),
    wood: material('#886b4c', { roughness: 0.84 }),
    metal: material('#3b4340', { roughness: 0.48, metalness: 0.30 }),
    lampGlow: material('#fff5d6', { roughness: 0.35, emissive: '#ffdf9a', emissiveIntensity: 0.15 }),
    glass: material('#5a82a4', { roughness: 0.12, metalness: 0.68, envMapIntensity: 1.75, emissive: '#e8bc7a', emissiveIntensity: 0 }),
    doorDark: material('#233238', { roughness: 0.45, metalness: 0.22 }),
    water: material('#4a7677', { roughness: 0.16, metalness: 0.36 }),
    soil: material('#665c45', { roughness: 0.95 }),
    bark: material('#6f563e', { roughness: 0.92 }),
    birchBark: material('#d7d1c4', { roughness: 0.86 }),
    roofGreen: material('#8ba166', { roughness: 0.88 }),
    roofGreenDark: material('#738854', { roughness: 0.90 }),
    roofTileA: material('#9e5e46', { roughness: 0.84 }),
    roofTileB: material('#7a5346', { roughness: 0.86 }),
    roofSlate: material('#596068', { roughness: 0.82 }),
    deck: material('#bca07c', { roughness: 0.84 }),
    plinthA: material('#cac0a8', { roughness: 0.90 }),
    plinthB: material('#bdb9ae', { roughness: 0.90 }),
    shadow: new THREE.MeshBasicMaterial({ color: '#1b2418', transparent: true, opacity: 0.18, depthWrite: false })
  };
  nightMaterials.push({ material: M.glass, type: 'window' });
  nightMaterials.push({ material: M.lampGlow, type: 'window' });

  // Rich botanical foliage palette (7 shades: evergreen, olive, sunlit emerald, sage, warm amber accent)
  const foliage = [
    '#49653d', '#5c7847', '#6f8b55', '#3b5637',
    '#2f5335', '#7c965c', '#c79248'
  ].map(c => material(c, { roughness: 0.88 }));
  const shrubM = ['#48663d', '#5d7c4a', '#6d8a55', '#3e5938'].map(c => material(c, { roughness: 0.90 }));
  const bloomM = ['#d4717a', '#e3ba59', '#9d82be'].map(c => material(c, { roughness: 0.82 }));
  // 6 varied European urban architectural facade palettes (calibrated for sunlit ACES tone-mapping)
  const wall = [
    '#dfd5c3', '#d6b09a', '#cfbf9f', '#b8c5b6', '#d9c59b', '#c4bdb3'
  ].map(c => material(c, { roughness: 0.88 }));
  const trimM = ['#efe9dc', '#ded7c8', '#d7d3c8'].map(c => material(c, { roughness: 0.84 }));

  // Shared unit geometries — auto-batched into minimal InstancedMeshes at the end!
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const sphere = new THREE.SphereGeometry(1, 16, 12);
  const cylinder = new THREE.CylinderGeometry(0.85, 1, 1, 12);
  const cone = new THREE.ConeGeometry(1, 1, 7);
  const disc = new THREE.CircleGeometry(1, 20);
  disc.rotateX(-Math.PI / 2);
  // Reusable unit gable prism (width 1 along X, height 1 along Y [0..1], depth 1 along Z [-0.5..0.5])
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-0.5, 0); gableShape.lineTo(0, 1); gableShape.lineTo(0.5, 0); gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 1, bevelEnabled: false });
  gableGeo.translate(0, 0, -0.5);
  gableGeo.computeVertexNormals();

  const footprints = [];
  const windTrees = [];
  const counts = { buildings: 0, trees: 0, people: 0, benches: 0, cars: 0, paths: 0 };
  const streetMeta = {
    kind,
    L, W, cx, cz, left, right, back, front, sw, rw, verge,
    ring: field ? null : {
      x0: left - sw - rw / 2, x1: right + sw + rw / 2,
      z0: back - sw - rw / 2, z1: front + sw + rw / 2,
      laneOff: rural ? 1.05 : 1.75
    },
    sidewalks: field ? null : {
      x0: left - sw / 2, x1: right + sw / 2,
      z0: back - sw / 2, z1: front + sw / 2
    },
    crossings: [],
    doors: [],
    benches: [],
    flowerbeds: [],
    pathPoints: []
  };

  function mesh(geo, mat, x, y, z, sx, sy, sz, parent = root, cast = null) {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    o.scale.set(sx, sy, sz);
    o.castShadow = cast !== null ? cast : (sy > 0.25);
    o.receiveShadow = true;
    parent.add(o);
    return o;
  }
  const box = (x, y, z, w, h, d, m, p, cast = null) => mesh(cube, m, x, y, z, w, h, d, p, cast);
  const ball = (x, y, z, w, h, d, m, p, cast = null) => mesh(sphere, m, x, y, z, w, h, d, p, cast);
  const cyl = (x, y, z, r, h, m, p, cast = null) => mesh(cylinder, m, x, y, z, r, h, r, p, cast);
  const coneM = (x, y, z, r, h, m, p, cast = true) => mesh(cone, m, x, y, z, r, h, r, p, cast);

  function shadowDisc(x, z, rx, rz = rx, y = 0.058, p = root) {
    const o = new THREE.Mesh(disc, M.shadow);
    o.position.set(x, y, z);
    o.scale.set(rx, 1, rz);
    o.castShadow = false;
    o.receiveShadow = false;
    p.add(o);
    return o;
  }
  function line(a, b, r, m, p = root, cast = true) {
    const u = new THREE.Vector3(...a), v = new THREE.Vector3(...b), d = v.clone().sub(u);
    const o = mesh(cylinder, m, 0, 0, 0, r, d.length(), r, p, cast);
    o.position.copy(u).add(v).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return o;
  }
  function ellipse(x, z, rx, rz, y, m, p = root) {
    const o = mesh(new THREE.CircleGeometry(1, 48), m, x, y, z, rx, rz, 1, p, false);
    o.rotation.x = -Math.PI / 2;
    o.castShadow = false;
    return o;
  }
  function path(points, width, m = M.path, closed = false) {
    const c = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0.075, z)), closed, 'centripetal');
    const segs = 80;
    const ps = c.getPoints(segs), vertices = [], indices = [];
    ps.forEach((p, i) => {
      const t = c.getTangent(i / segs), nx = -t.z * width / 2, nz = t.x * width / 2;
      vertices.push(p.x + nx, 0.075, p.z + nz, p.x - nx, 0.075, p.z - nz);
      if (i < segs) { const j = i * 2; indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    const o = new THREE.Mesh(g, m);
    o.receiveShadow = true;
    root.add(o);
    counts.paths++;
    streetMeta.pathPoints.push({ closed, points: ps.map(p => [p.x, p.z]) });
    return c;
  }
  function record(type, x, z, w, d) {
    footprints.push({ type, minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  }
  function inFacilityClearance(x, z, pad = 2.8) {
    return Math.abs(x) < cx + pad && Math.abs(z) < cz + pad;
  }

  // ── 5 distinct botanical tree forms with natural lean, scale & contact shadows ──
  function tree(x, z, s = 1, species = -1) {
    const form = species >= 0 ? (species % 5) : Math.floor(random() * 5);
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = random() * Math.PI * 2;
    g.userData.isWindTree = true;
    root.add(g);
    windTrees.push({
      g,
      baseRx: 0,
      baseRz: 0,
      phase: x * 0.14 + z * 0.11 + random() * 0.9,
      speed: 0.68 + form * 0.08 + random() * 0.18,
      amp: form === 2 ? 0.016 : (form === 1 ? 0.042 : 0.028),
    });
    const leanX = (random() - 0.5) * 0.45 * s;
    const leanZ = (random() - 0.5) * 0.45 * s;
    shadowDisc(x, z, 2.6 * s, 2.3 * s, 0.056);

    if (form === 2) {
      // Layered evergreen spruce (4-tier tapering dark spruce cones)
      line([0, 0, 0], [leanX * 0.3, 2.8 * s, leanZ * 0.3], 0.17 * s, M.bark, g);
      const colA = foliage[4], colB = foliage[3], colC = foliage[0];
      for (let i = 0; i < 4; i++) {
        const t = i / 3;
        const r = (2.15 - t * 1.15) * s * (0.92 + random() * 0.16);
        const h = (2.7 - t * 0.45) * s;
        const y = (2.5 + i * 1.55) * s;
        coneM(leanX * (0.3 + t * 0.4), y, leanZ * (0.3 + t * 0.4), r, h, i < 2 ? colA : (i === 2 ? colB : colC), g, true);
      }
    } else if (form === 1) {
      // Tall slender silver birch / columnar poplar (pale bark + tall airy crown)
      line([0, 0, 0], [leanX * 0.6, 5.4 * s, leanZ * 0.6], 0.13 * s, M.birchBark, g);
      const cA = foliage[5], cB = foliage[2], cC = foliage[1];
      for (let i = 0; i < 4; i++) {
        const y = (3.4 + i * 1.35) * s;
        const rad = (1.15 + (i === 1 || i === 2 ? 0.35 : -0.15) + random() * 0.2) * s;
        ball(leanX * 0.5 + (random() - 0.5) * 0.45 * s, y, leanZ * 0.5 + (random() - 0.5) * 0.45 * s, rad, rad * 1.32, rad * 0.95, i === 3 ? cA : (i % 2 ? cB : cC), g);
      }
    } else if (form === 3) {
      // Multi-stem ornamental maple (V-forked trunk + occasional warm golden autumn accent)
      const warmAccent = random() < 0.32;
      const basePal = warmAccent ? [foliage[6], foliage[2], foliage[5]] : [foliage[1], foliage[2], foliage[0]];
      line([0, 0, 0], [leanX * 0.4, 2.2 * s, leanZ * 0.4], 0.16 * s, M.bark, g);
      line([leanX * 0.35, 1.9 * s, leanZ * 0.35], [leanX + 0.9 * s, 4.4 * s, leanZ + 0.35 * s], 0.10 * s, M.bark, g);
      line([leanX * 0.35, 1.9 * s, leanZ * 0.35], [leanX - 0.85 * s, 4.1 * s, leanZ - 0.45 * s], 0.10 * s, M.bark, g);
      const offsets = [[0.9, 4.7, 0.3, 1.75], [-0.85, 4.4, -0.45, 1.65], [0.1, 5.3, 0.2, 1.55], [0.2, 4.2, -0.8, 1.25]];
      offsets.forEach(([ox, oy, oz, r], i) => {
        ball(leanX + ox * s, oy * s, leanZ + oz * s, r * s, r * 0.72 * s, r * 0.95 * s, basePal[i % 3], g);
      });
    } else if (form === 4) {
      // Sculpted umbrella / Mediterranean pine (tall clean trunk + wide parasol crown)
      line([0, 0, 0], [leanX * 0.85, 5.8 * s, leanZ * 0.85], 0.18 * s, M.bark, g);
      const pA = foliage[0], pB = foliage[3], pC = foliage[1];
      ball(leanX * 0.85, 6.2 * s, leanZ * 0.85, 2.55 * s, 0.82 * s, 2.35 * s, pA, g);
      ball(leanX * 0.85 + 1.15 * s, 5.85 * s, leanZ * 0.85 + 0.55 * s, 1.65 * s, 0.65 * s, 1.55 * s, pB, g);
      ball(leanX * 0.85 - 1.05 * s, 5.95 * s, leanZ * 0.85 - 0.65 * s, 1.55 * s, 0.68 * s, 1.45 * s, pC, g);
      ball(leanX * 0.85, 6.65 * s, leanZ * 0.85, 1.6 * s, 0.58 * s, 1.5 * s, pC, g);
    } else {
      // Spreading broadleaf oak / linden (asymmetric rich layered canopy)
      line([0, 0, 0], [leanX * 0.65, 4.9 * s, leanZ * 0.65], 0.21 * s, M.bark, g);
      const n = 5;
      for (let i = 0; i < n; i++) {
        const a = i * 2.399 + random() * 0.5;
        const r = (i ? 1.05 + random() * 0.75 : 0) * s;
        const bw = (1.65 + random() * 0.55) * s;
        ball(
          leanX * 0.65 + Math.cos(a) * r,
          (4.9 + (i === 0 ? 1.1 : random() * 1.4)) * s,
          leanZ * 0.65 + Math.sin(a) * r,
          bw, bw * (0.72 + random() * 0.2), bw * (0.9 + random() * 0.18),
          foliage[(i + (random() < 0.2 ? 5 : 0)) % 4], g
        );
      }
    }
    counts.trees++;
    record('tree', x, z, 5.5 * s, 5.5 * s);
  }

  function shrub(x, z, s = 1, type = 0, withFlowers = false) {
    const mA = shrubM[type % shrubM.length];
    const mB = shrubM[(type + 1) % shrubM.length];
    ball(x, 0.36 * s, z, 1.15 * s, 0.68 * s, 1.05 * s, mA, root, false);
    ball(x + 0.72 * s, 0.28 * s, z + 0.34 * s, 0.78 * s, 0.48 * s, 0.75 * s, mB, root, false);
    ball(x - 0.55 * s, 0.24 * s, z + 0.42 * s, 0.64 * s, 0.42 * s, 0.62 * s, shrubM[(type + 2) % shrubM.length], root, false);
    if (withFlowers) {
      const bm = bloomM[type % bloomM.length];
      ball(x + 0.18 * s, 0.68 * s, z - 0.12 * s, 0.22 * s, 0.18 * s, 0.22 * s, bm, root, false);
      ball(x + 0.72 * s, 0.52 * s, z + 0.34 * s, 0.18 * s, 0.15 * s, 0.18 * s, bm, root, false);
    }
  }

  function bench(x, z, angle = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0.05, z);
    g.rotation.y = angle;
    root.add(g);
    shadowDisc(x, z, 1.25, 0.62, 0.055);
    for (const p of [-0.75, 0.75]) box(p, 0.25, 0, 0.1, 0.5, 0.55, M.metal, g);
    for (let j = 0; j < 4; j++) box(0, 0.53, -0.23 + j * 0.15, 2.0, 0.09, 0.12, M.wood, g);
    for (let j = 0; j < 3; j++) box(0, 0.8 + j * 0.14, -0.28, 2.0, 0.1, 0.07, M.wood, g);
    counts.benches++;
    streetMeta.benches.push({ x, z, angle });
    record('bench', x, z, 2.2, 2.2);
  }

  function lamp(x, z) {
    cyl(x, 1.75, z, 0.055, 3.5, M.metal);
    cyl(x, 0.12, z, 0.13, 0.24, M.metal, root, false);
    box(x, 3.52, z, 0.42, 0.06, 0.42, M.metal, root, false);
    ball(x, 3.64, z, 0.22, 0.24, 0.22, M.lampGlow, root, false);
  }

  // ── Varied neighborhood architecture (widths, heights 2–6F, 3 roof styles, distinct facades) ──
  function building(x, z, w, d, floors, angle, style) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = angle;
    root.add(g);

    const floorH = 2.85 + (style % 3) * 0.12;
    const h = floors * floorH + 0.55;
    const wallM = wall[style % wall.length];
    const trim = trimM[style % trimM.length];
    const plinth = style % 2 === 0 ? M.plinthA : M.plinthB;
    const roofMode = rural ? 1 : (style % 3); // 0 = stepped green terrace, 1 = pitched gable, 2 = modern parapet + skylight
    const terr = !rural && roofMode === 0 && floors >= 3;
    const hMain = terr ? h - floorH : h;
    const roofW = terr ? Math.max(6, w - 2.4) : w;
    const roofD = terr ? Math.max(5.5, d - 2.2) : d;

    // Ground shadow footprint under building
    box(0, hMain / 2, 0, w, hMain, d, wallM, g);
    if (!rural) {
      // Ground floor recessed stone plinth band + corner pilasters
      box(0, floorH * 0.5, 0, w + 0.14, floorH, d + 0.14, plinth, g);
      for (const px of [-w / 2, w / 2]) for (const pz of [-d / 2, d / 2]) {
        box(px, hMain / 2, pz, 0.34, hMain, 0.34, trim, g, false);
      }
    }

    if (roofMode === 1) {
      // Pitched gable roof using shared unit prism (auto-instanced!)
      const gableH = rural ? 2.4 : (2.1 + (style % 2) * 0.7);
      const tileMat = style % 3 === 0 ? M.roofTileA : (style % 3 === 1 ? M.roofTileB : M.roofSlate);
      box(0, h + 0.08, 0, w + 0.7, 0.18, d + 0.7, trim, g, false); // overhanging eave cornice
      mesh(gableGeo, tileMat, 0, h + 0.16, 0, w + 0.85, gableH, d + 0.75, g, true);
      // Chimney accent
      box(w * 0.24, h + gableH * 0.65, -d * 0.18, 0.7, 1.3, 0.7, plinth, g, false);
    } else if (roofMode === 0) {
      // Stepped green-terrace crown with timber pergola accent
      box(0, h + 0.06, 0, roofW + 0.55, 0.16, roofD + 0.55, trim, g, false);
      if (terr) {
        box(0, hMain + 0.12, 0, w + 0.28, 0.24, d + 0.28, M.roofGreen, g, false);
        box(0, hMain + (h - hMain) / 2 + 0.12, 0, roofW, h - hMain - 0.08, roofD, wallM, g);
      }
      box(0, h + 0.16, 0, roofW + 0.24, 0.26, roofD + 0.24, M.roofGreen, g, false);
      box(0, h + 0.31, 0, Math.max(2, roofW - 1.8), 0.12, Math.max(2, roofD - 1.8), M.roofGreenDark, g, false);
      for (const sz of [-1, 1]) box(0, h + 0.38, sz * (roofD / 2 + 0.08), roofW + 0.28, 0.26, 0.14, trim, g, false);
      for (const sx of [-1, 1]) box(sx * (roofW / 2 + 0.08), h + 0.38, 0, 0.14, 0.26, roofD + 0.28, trim, g, false);
      box(-roofW * 0.24, h + 0.58, -roofD * 0.16, 2.3, 0.52, 1.8, trim, g, false);
    } else {
      // Contemporary flat parapet + recessed dark cornice + clerestory penthouse box
      box(0, h + 0.12, 0, w + 0.42, 0.26, d + 0.42, trim, g, false);
      box(0, h + 0.28, 0, Math.max(2, w - 0.8), 0.12, Math.max(2, d - 0.8), M.roofSlate, g, false);
      for (const sz of [-1, 1]) box(0, h + 0.42, sz * (d / 2 + 0.05), w + 0.2, 0.34, 0.18, wallM, g, false);
      for (const sx of [-1, 1]) box(sx * (w / 2 + 0.05), h + 0.42, 0, 0.18, 0.34, d + 0.2, wallM, g, false);
      box(w * 0.16, h + 0.72, 0, Math.min(4.2, w * 0.35), 0.85, Math.min(3.4, d * 0.36), trim, g, false);
      box(w * 0.16, h + 0.72, Math.min(3.4, d * 0.36) * 0.5 + 0.02, Math.min(3.4, w * 0.28), 0.55, 0.06, M.glass, g, false);
    }

    // Varied window grid & staggered balconies
    const winW = style % 2 === 0 ? 1.35 : 1.12;
    const winH = style % 3 === 1 ? 1.55 : 1.75;
    const bayStep = style % 2 === 0 ? 2.45 : 2.15;
    const bays = Math.max(2, Math.floor(w / bayStep));
    const rows = terr ? floors - 1 : floors;
    for (let f = 0; f < rows; f++) {
      for (let b = 0; b < bays; b++) {
        const bx = bays > 1 ? (-w / 2 + 1.4 + b * (w - 2.8) / (bays - 1)) : 0;
        const by = 1.85 + f * floorH;
        for (const face of [-1, 1]) {
          // Leave ground-floor center bay clear for the front entrance portal!
          if (face === 1 && f === 0 && Math.abs(bx) < 1.35) continue;
          const fz = face * (d / 2 + 0.05);
          // Architectural window surround: reveal frame + reflective glass + mullion + sill + lintel
          box(bx, by, fz - face * 0.01, winW + 0.18, winH + 0.16, 0.07, trim, g, false);
          box(bx, by, fz + face * 0.01, winW, winH, 0.08, M.glass, g, false);
          box(bx, by, fz + face * 0.045, 0.055, winH, 0.04, trim, g, false);
          box(bx, by + winH * 0.12, fz + face * 0.045, winW, 0.045, 0.04, trim, g, false);
          box(bx, by - winH / 2 - 0.07, fz + face * 0.06, winW + 0.24, 0.11, 0.18, trim, g, false);
          box(bx, by + winH / 2 + 0.09, fz + face * 0.045, winW + 0.24, 0.09, 0.13, trim, g, false);
          if (urban && f > 0 && (b + style + (f % 2)) % 3 === 1) {
            const bz = fz + face * 0.44;
            box(bx, by - 0.78, bz, winW + 0.52, 0.13, 0.86, trim, g, false);
            box(bx, by - 0.22, bz + face * 0.40, winW + 0.52, 0.07, 0.07, M.metal, g, false);
            for (const s of [-1, 1]) box(bx + s * (winW + 0.52) / 2, by - 0.48, bz, 0.07, 0.52, 0.76, M.metal, g, false);
          }
        }
      }
    }
    if (terr) {
      const pbays = Math.max(2, Math.floor(roofW / 2.4)), pby = 1.85 + (floors - 1) * floorH;
      for (let b = 0; b < pbays; b++) {
        const bx = pbays > 1 ? (-roofW / 2 + 1.4 + b * (roofW - 2.8) / (pbays - 1)) : 0;
        for (const face of [-1, 1]) box(bx, pby, face * (roofD / 2 + 0.05), winW, winH, 0.09, M.glass, g, false);
      }
    }
    const sbays = Math.max(2, Math.floor(d / 2.8));
    for (const side of [-1, 1]) {
      for (let f = 0; f < rows; f++) {
        for (let b = 0; b < sbays; b++) {
          const bz = sbays > 1 ? (-d / 2 + 1.5 + b * (d - 3) / (sbays - 1)) : 0;
          const by = 1.85 + f * floorH;
          const fz = side * (w / 2 + 0.03);
          box(fz - side * 0.01, by, bz, 0.06, winH + 0.16, winW + 0.18, trim, g, false);
          box(fz + side * 0.01, by, bz, 0.07, winH, winW, M.glass, g, false);
          box(fz + side * 0.045, by, bz, 0.04, winH, 0.055, trim, g, false);
          box(fz + side * 0.045, by + winH * 0.12, bz, 0.04, 0.045, winW, trim, g, false);
          if (!rural) {
            box(fz + side * 0.06, by - winH / 2 - 0.07, bz, 0.18, 0.11, winW + 0.24, trim, g, false);
            box(fz + side * 0.045, by + winH / 2 + 0.09, bz, 0.13, 0.09, winW + 0.24, trim, g, false);
          }
        }
      }
    }

    // Recessed entrance doorway + protective canopy + stone entry pad
    box(0, 1.32, d / 2 + 0.08, 1.85, 2.64, 0.16, M.doorDark, g, false);
    box(0, 1.32, d / 2 + 0.14, 1.35, 2.38, 0.08, M.glass, g, false);
    if (!rural) box(0, 2.95, d / 2 + 0.88, 3.8, 0.15, 1.75, trim, g, true);
    box(0, 0.06, d / 2 + 1.55, 3.4, 0.08, 3.2, M.apron, g, false);

    // Record exact world doorway position & outward normal for purposeful street residents
    const nx = Math.sin(angle), nz = Math.cos(angle);
    streetMeta.doors.push({
      x: +(x + nx * (d / 2 + 0.55)).toFixed(2),
      z: +(z + nz * (d / 2 + 0.55)).toFixed(2),
      outX: +(x + nx * (d / 2 + 2.8)).toFixed(2),
      outZ: +(z + nz * (d / 2 + 2.8)).toFixed(2),
      nx: +nx.toFixed(3), nz: +nz.toFixed(3),
      floors, w, d
    });

    counts.buildings++;
    const rotSide = Math.abs(Math.sin(angle)) > 0.5;
    record('building', x, z, rotSide ? d + 3.5 : w + 2, rotSide ? w + 2 : d + 3.5);
  }

  function parkedCar(x, z, a, color) {
    const g = new THREE.Group();
    g.position.set(x, 0.04, z);
    g.rotation.y = a;
    root.add(g);
    const paint = material(color, { roughness: 0.26, metalness: 0.45, envMapIntensity: 1.45 });
    shadowDisc(x, z, Math.abs(Math.sin(a)) > 0.5 ? 2.2 : 1.05, Math.abs(Math.sin(a)) > 0.5 ? 1.05 : 2.2, 0.052);
    box(0, 0.58, 0, 1.82, 0.56, 4.15, paint, g);
    box(0, 1.08, -0.18, 1.62, 0.56, 2.15, M.glass, g);
    box(0, 1.40, -0.16, 1.66, 0.10, 1.95, paint, g);
    for (const wx of [-0.86, 0.86]) for (const wz of [-1.25, 1.25]) {
      const o = cyl(wx, 0.36, wz, 0.33, 0.2, M.metal, g, false);
      o.rotation.z = Math.PI / 2;
    }
    counts.cars++;
  }

  // ── 1. The bounded base slab ──
  box(midX, -0.505, midZ, maxX - minX, 1, maxZ - minZ, M.slab, root, false);

  const fx0 = -L / 2 - 1, fx1 = L / 2 + 1, fz0 = -W / 2 - 1, fz1 = W / 2 + 1;
  const lawnW = right - left, lawnD = front - back;

  if (field) {
    box((left + right) / 2, 0.02, (minZ + fz0) / 2, lawnW + 20, 0.05, fz0 - minZ, M.lawn, root, false);
    box((left + right) / 2, 0.02, (fz1 + maxZ) / 2, lawnW + 20, 0.05, maxZ - fz1, M.lawn, root, false);
    box((minX + fx0) / 2, 0.02, (fz0 + fz1) / 2, fx0 - minX, 0.05, fz1 - fz0, M.lawn, root, false);
    box((fx1 + maxX) / 2, 0.02, (fz0 + fz1) / 2, maxX - fx1, 0.05, fz1 - fz0, M.lawn, root, false);
    for (let i = 0; i < 6; i++) {
      const ex = left + 7 + i * (lawnW - 6) / 5, ez = (random() - 0.5) * lawnD * 0.65;
      if (ex > fx0 && ex < fx1 && ez > fz0 && ez < fz1) continue;
      ellipse(ex, ez, 7 + random() * 6, 4 + random() * 4, 0.055, [M.lawn2, M.lawn3, M.soil][i % 3]);
    }
    for (const z of [minZ + 3, maxZ - 3]) for (let x = minX + 6; x < maxX - 4; x += 7) if (random() > 0.15) shrub(x, z, 1.0 + random() * 0.45, Math.floor(random() * 4));
    for (const x of [minX + 3, maxX - 3]) for (let z = minZ + 6; z < maxZ - 4; z += 7) if (random() > 0.15) shrub(x, z, 1.0 + random() * 0.45, Math.floor(random() * 4));
  } else {
    // Two-way ring road + raised granite kerb + sidewalk apron wrapping the park interior
    const orx = { l: left - sw - rw, r: right + sw + rw, b: back - sw - rw, f: front + sw + rw };
    box((orx.l + orx.r) / 2, 0.02, back - sw - rw / 2, orx.r - orx.l, 0.04, rw, M.asphalt, root, false);
    box((orx.l + orx.r) / 2, 0.02, front + sw + rw / 2, orx.r - orx.l, 0.04, rw, M.asphalt, root, false);
    box(left - sw - rw / 2, 0.02, midZ, rw, 0.04, front - back + sw * 2, M.asphalt, root, false);
    box(right + sw + rw / 2, 0.02, midZ, rw, 0.04, front - back + sw * 2, M.asphalt, root, false);

    const sq = { l: left - sw, r: right + sw, b: back - sw, f: front + sw };
    box((sq.l + sq.r) / 2, 0.036, sq.b + sw / 2, sq.r - sq.l, 0.072, sw, M.apron, root, false);
    box((sq.l + sq.r) / 2, 0.036, sq.f - sw / 2, sq.r - sq.l, 0.072, sw, M.apron, root, false);
    box(sq.l + sw / 2, 0.036, midZ, sw, 0.072, front - back, M.apron, root, false);
    box(sq.r - sw / 2, 0.036, midZ, sw, 0.072, front - back, M.apron, root, false);

    // Raised tactile granite kerb lines along inner & outer road edges (Requirement D volume!)
    const kw = 0.24, kh = 0.095;
    box((sq.l + sq.r) / 2, kh / 2, sq.b, sq.r - sq.l + kw, kh, kw, M.kerb, root, false);
    box((sq.l + sq.r) / 2, kh / 2, sq.f, sq.r - sq.l + kw, kh, kw, M.kerb, root, false);
    box(sq.l, kh / 2, midZ, kw, kh, sq.f - sq.b, M.kerb, root, false);
    box(sq.r, kh / 2, midZ, kw, kh, sq.f - sq.b, M.kerb, root, false);

    // Verge between road and buildings
    const vg = { l: orx.l - verge, r: orx.r + verge, b: orx.b - verge, f: orx.f + verge };
    box((vg.l + orx.l) / 2, 0.02, midZ, verge, 0.04, orx.f - orx.b + verge * 2, M.lawn2, root, false);
    box((orx.r + vg.r) / 2, 0.02, midZ, verge, 0.04, orx.f - orx.b + verge * 2, M.lawn2, root, false);
    box(midX, 0.02, (vg.b + orx.b) / 2, vg.r - vg.l, 0.04, verge, M.lawn2, root, false);
    box(midX, 0.02, (orx.f + vg.f) / 2, vg.r - vg.l, 0.04, verge, M.lawn2, root, false);

    // Two-way road lane dividers + marked zebra pedestrian crossings (on ALL 4 road sides!)
    const zBack = back - sw - rw / 2, zFront = front + sw + rw / 2;
    const xLeft = left - sw - rw / 2, xRight = right + sw + rw / 2;
    for (let x = left + 4; x < right - 4; x += 7.5) {
      if (Math.abs(x) < 5.0) continue; // clear of zebra crossings
      for (const z of [zBack, zFront]) box(x, 0.056, z, 2.8, 0.022, 0.18, M.white, root, false);
    }
    for (let z = back + 4; z < front - 4; z += 7.5) {
      if (Math.abs(z) < 5.0) continue;
      for (const x of [xLeft, xRight]) box(x, 0.056, z, 0.18, 0.022, 2.8, M.white, root, false);
    }
    // Marked zebra crossings + curb ramps + recorded crossing metadata for yielding traffic
    const zebraCrossings = [
      { id: 'north', axis: 'x', x: 0, z: zBack, width: 5.4, roadW: rw, sideIn: back - sw * 0.5, sideOut: back - sw - rw - 1.1 },
      { id: 'south', axis: 'x', x: 0, z: zFront, width: 5.4, roadW: rw, sideIn: front + sw * 0.5, sideOut: front + sw + rw + 1.1 },
      { id: 'west',  axis: 'z', x: xLeft, z: 0, width: 5.4, roadW: rw, sideIn: left - sw * 0.5, sideOut: left - sw - rw - 1.1 },
      { id: 'east',  axis: 'z', x: xRight, z: 0, width: 5.4, roadW: rw, sideIn: right + sw * 0.5, sideOut: right + sw + rw + 1.1 }
    ];
    for (const zc of zebraCrossings) {
      streetMeta.crossings.push(zc);
      for (let i = -3; i <= 3; i++) {
        if (zc.axis === 'x') {
          box(zc.x + i * 0.82, 0.058, zc.z, 0.46, 0.022, rw - 0.7, M.white, root, false);
        } else {
          box(zc.x, 0.058, zc.z + i * 0.82, rw - 0.7, 0.022, 0.46, M.white, root, false);
        }
      }
      // Crisp pedestrian stop lines ahead of each zebra crossing in the right-hand lane
      if (urban) {
        if (zc.axis === 'x') {
          box(zc.x - 4.0, 0.057, zc.z + rw * 0.25, 0.30, 0.020, rw * 0.44, M.white, root, false);
          box(zc.x + 4.0, 0.057, zc.z - rw * 0.25, 0.30, 0.020, rw * 0.44, M.white, root, false);
        } else {
          box(zc.x - rw * 0.25, 0.057, zc.z - 4.0, rw * 0.44, 0.020, 0.30, M.white, root, false);
          box(zc.x + rw * 0.25, 0.057, zc.z + 4.0, rw * 0.44, 0.020, 0.30, M.white, root, false);
        }
      }
    }

    // Planted verge corner pockets (varied species + flowering shrubs)
    [[vg.l, vg.b], [vg.r, vg.b], [vg.l, vg.f]].forEach(([gx, gz], i) => {
      ellipse(gx, gz, 2.9, 2.9, 0.045, M.lawn3);
      tree(gx, gz, 0.72 + random() * 0.26, (i + Math.floor(seed % 5)) % 5);
      shrub(gx - 1.9, gz + 1.5, 0.85, i + 1, i === 0);
      shrub(gx + 1.7, gz - 1.8, 0.72, i + 2, i === 2);
    });
    // SE verge parallel-parking bay
    {
      const pkZ = (orx.f + vg.f) / 2, pkX = cx + 2;
      box(pkX + 9.5, 0.05, pkZ, 19, 0.03, verge - 0.3, M.apron, root, false);
      for (let i = 0; i < 4; i++) box(pkX + i * 6.6, 0.07, pkZ, 0.14, 0.015, verge - 0.7, M.white, root, false);
      const carPalette = ['#7d96a8', '#b8b0a1', '#6e7e74', '#b48a78', '#c8c4bc'];
      parkedCar(pkX + 4.5, pkZ, Math.PI / 2, carPalette[Math.floor(random() * carPalette.length)]);
      parkedCar(pkX + 14.2, pkZ, Math.PI / 2, carPalette[Math.floor(random() * carPalette.length)]);
      tree(pkX + 20.4, pkZ, 0.68 + random() * 0.15, 3);
      lamp(pkX - 1.2, pkZ);
    }
  }

  // ── 2. Park interior lawn bands + subtle organic ground-relief berms ──
  box((left + right) / 2, 0.025, (back + fz0) / 2, lawnW, 0.05, fz0 - back, M.lawn, root, false);
  box((left + right) / 2, 0.025, (fz1 + front) / 2, lawnW, 0.05, front - fz1, M.lawn, root, false);
  box((left + fx0) / 2, 0.025, (fz0 + fz1) / 2, fx0 - left, 0.05, fz1 - fz0, M.lawn, root, false);
  box((fx1 + right) / 2, 0.025, (fz0 + fz1) / 2, right - fx1, 0.05, fz1 - fz0, M.lawn, root, false);
  ellipse((left + fx0) / 2, (fz0 + fz1) * 0.3, (fx0 - left) * 0.42, (fz1 - fz0) * 0.30, 0.054, M.lawn2);
  ellipse((left + right) / 2 - 7, (back + fz0) / 2, lawnW * 0.20, (fz0 - back) * 0.28, 0.054, M.lawn2);
  ellipse((left + right) / 2 + 6, (fz1 + front) / 2, lawnW * 0.22, (front - fz1) * 0.30, 0.054, M.lawn3);

  // Subtle sculpted outer meadow mounds (Requirement D: ground isn't flat!)
  const wingX = right - 11;
  const outerBermSpots = [
    [left + 4.8, -cz - 6.5, 4.6, 3.2, 0.65],
    [left + 5.2, cz + 6.2, 4.8, 3.0, 0.62],
    [wingX + 5.5, -cz - 5.5, 5.2, 3.8, 0.78],
    [wingX + 5.0, cz + 6.8, 4.8, 3.4, 0.72]
  ];
  for (const [bx, bz, rx, rz, bh] of outerBermSpots) {
    if (inFacilityClearance(bx, bz, Math.max(rx, rz) * 0.6)) continue;
    ball(bx + (random() - 0.5) * 2.2, -bh * 0.12, bz + (random() - 0.5) * 1.8, rx, bh, rz, M.berm, root, false);
  }

  // ── 3. Intersecting curved park footpaths + crossing connectors ──
  const ringPts = [
    [-cx - 5.2, -cz - 4.8], [0, -cz - 7.4], [cx + 6.2, -cz - 4.8], [cx + 9.4, 0],
    [cx + 6.2, cz + 4.8], [0, cz + 7.4], [-cx - 5.2, cz + 4.8], [-cx - 7.8, 0]
  ];
  path(ringPts, urban ? 2.9 : 2.3, field ? M.apron : M.path, true);
  // North, South, West & East crossing connectors linking zebra crossings straight into the park paths!
  path([[0, back - sw * 0.4], [0, -(fz1 + 0.3)]], 2.9);
  path([[0, front + sw * 0.4], [0, fz1 + 0.3]], 2.9);
  path([[left - sw * 0.4, 0], [-cx - 7.8, 0]], 2.5);
  path([[right + sw * 0.4, 0], [cx + 9.4, 0]], 2.5);

  // Outer wing landmarks
  let pondCenter = null;
  if (urban) {
    const px = wingX + 1.2, pz = 2.5 + (random() - 0.5) * 4;
    pondCenter = [px, pz];
    ellipse(px, pz, 6.9, 8.4, 0.064, M.path);
    ellipse(px, pz, 6.1, 7.6, 0.072, M.water);
    record('pond', px, pz, 14, 17);
    path([[cx + 9.4, 1.8], [px - 7.8, 0.5], [px - 5.8, -9.2], [px + 2.2, -13.2]], 2.5);
    const dpx = px - 1.2, dpz = pz - 11.4;
    box(dpx, 0.14, dpz, 9.2, 0.16, 5.6, M.deck, root, true);
    for (const dx of [-4, 4]) for (const dz of [-2.4, 2.4]) cyl(dpx + dx, 1.5, dpz + dz, 0.095, 3.0, M.wood);
    box(dpx, 3.16, dpz, 10.2, 0.24, 6.8, M.roofGreen);
    box(dpx, 3.32, dpz, 9.2, 0.12, 5.8, M.roofGreenDark, root, false);
    record('pavilion', dpx, dpz, 10.5, 7.2);
    bench(px - 7.2, pz + 6.8, 0.55);
    bench(px + 6.2, pz + 7.6, -0.55);
    // Ornamental flowerbeds near pavilion & west entrance for Slice 4B gardener/watering
    const beds = [[dpx - 6.0, dpz + 1.8], [-cx - 7.5, cz + 6.8]];
    beds.forEach(([fbx, fbz], bi) => {
      ellipse(fbx, fbz, 1.75, 1.15, 0.07, M.soil);
      shrub(fbx, fbz, 0.65, bi, true);
      streetMeta.flowerbeds.push({ x: fbx, z: fbz });
    });
  } else if (rural) {
    ellipse(wingX, 1, 7.5, 9.5, 0.06, M.apron);
    cyl(wingX, 0.4, 0, 1.15, 0.8, M.apron);
    cyl(wingX, 0.82, 0, 0.76, 0.03, M.water, root, false);
    record('well', wingX, 0, 2.3, 2.3);
    path([[cx + 8, -cz - 5], [wingX - 5, -10], [wingX - 7, 3], [wingX - 4, 15], [cx + 6, cz + 5]], 2.2);
    for (let z = -12; z <= 16; z += 7) tree(wingX + 5 + (random() - 0.5) * 1.4, z + (random() - 0.5) * 1.2, 0.62 + random() * 0.2, 3);
    bench(wingX - 3, 4, Math.PI / 2);
    bench(wingX + 1, 7, 0);
    streetMeta.flowerbeds.push({ x: wingX - 3.5, z: -2.2 });
    ellipse(wingX - 3.5, -2.2, 1.6, 1.1, 0.07, M.soil);
    shrub(wingX - 3.5, -2.2, 0.62, 1, true);
  } else {
    for (let i = 0; i < 3; i++) box(wingX + (i - 1) * 5, 0.06, 0, 4.7, 0.02, lawnD - 10, material(['#aaa777', '#8d986a', '#a2a77b'][i]), root, false);
    path([[cx + 6, -cz - 5], [wingX, -15], [wingX + 2, 0], [wingX - 5, 17], [cx + 6, cz + 5]], 2.0, M.apron);
    box(wingX, 2.7, 5, 6, 0.23, 4, M.wood);
    for (const dx of [-2.5, 2.5]) for (const dz of [-1.5, 1.5]) box(wingX + dx, 1.35, 5 + dz, 0.14, 2.7, 0.14, M.wood);
    record('shelter', wingX, 5, 6, 4);
    bench(wingX, 5, 0);
  }

  // ── 4. Seeded botanical groves (clusters of varied trees & companion shrubs, NOT even spacing!) ──
  const placedTrees = [];
  const canPlaceTree = (tx, tz, minSep = 3.2) => {
    if (inFacilityClearance(tx, tz, 3.0)) return false;
    if (pondCenter && Math.hypot(tx - pondCenter[0], tz - pondCenter[1]) < 9.5) return false;
    if (tx < left + 2.2 || tx > right - 2.2 || tz < back + 2.2 || tz > front - 2.2) return false;
    if (Math.abs(tx) < 3.4 || Math.abs(tz) < 3.2) return false; // keep crossing axes open
    for (const pt of placedTrees) if (Math.hypot(pt[0] - tx, pt[1] - tz) < minSep) return false;
    return true;
  };
  const groveAnchors = [
    [left + 5.2, -cz - 5.2],
    [left + 5.6, cz + 5.5],
    [cx + 6.5, -cz - 7.2],
    [cx + 5.5, cz + 7.5],
    [wingX + 5.5, -13.5],
    [wingX + 3.5, 14.5]
  ];
  groveAnchors.forEach(([gx0, gz0], gi) => {
    const gx = gx0 + (random() - 0.5) * 3.0;
    const gz = gz0 + (random() - 0.5) * 2.6;
    const primarySpecies = (gi + Math.floor(seed % 5)) % 5;
    if (canPlaceTree(gx, gz, 2.8)) {
      tree(gx, gz, 0.96 + random() * 0.28, primarySpecies);
      placedTrees.push([gx, gz]);
    }
    const companions = 2 + (gi % 2);
    for (let k = 0; k < companions; k++) {
      const a = random() * Math.PI * 2;
      const dist = 3.4 + random() * 3.2;
      const tx = gx + Math.cos(a) * dist, tz = gz + Math.sin(a) * dist;
      if (canPlaceTree(tx, tz, 3.0)) {
        const sp = random() < 0.55 ? primarySpecies : ((primarySpecies + 1 + k) % 5);
        tree(tx, tz, 0.65 + random() * 0.35, sp);
        placedTrees.push([tx, tz]);
      }
    }
    // Companion shrub drift nestled at each grove edge
    for (let sIdx = 0; sIdx < 2; sIdx++) {
      const sa = random() * Math.PI * 2;
      const sx = gx + Math.cos(sa) * (2.6 + random() * 2.0);
      const sz = gz + Math.sin(sa) * (2.2 + random() * 1.8);
      if (!inFacilityClearance(sx, sz, 2.4) && sx > left + 1.5 && sx < right - 1.5 && sz > back + 1.5 && sz < front - 1.5) {
        shrub(sx, sz, 0.72 + random() * 0.35, gi + sIdx, random() < 0.35);
      }
    }
  });

  // Pond-bank shrubs & purposeful park benches + lamps at crossings/junctions
  if (pondCenter) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + random() * 0.3;
      shrub(pondCenter[0] + Math.cos(a) * 8.2, pondCenter[1] + Math.sin(a) * 9.6, 0.58 + random() * 0.25, i, i % 3 === 0);
    }
  }
  bench(-cx - 8.2, 7.2, -Math.PI / 2);
  bench(2.8, cz + 9.2, Math.PI);
  bench(cx + 10.8, -5.8, Math.PI / 2);

  if (!field) {
    // Lamps placed purposefully beside crossings, entrances, and promenade corners
    const lampSpots = [
      [-4.2, back - sw * 0.5], [4.2, front + sw * 0.5],
      [left - sw * 0.5, -4.4], [right + sw * 0.5, 4.4],
      [left - sw * 0.5, cz + 4], [right + sw * 0.5, -cz - 4],
      [-cx - 2, front + sw * 0.5], [cx + 8, back - sw * 0.5]
    ];
    for (const [lx, lz] of lampSpots) lamp(lx, lz);
  }

  // ── 5. Varied surrounding buildings (different heights 2–6F, widths, depths, roof styles & facades) ──
  if (!field) {
    const bz = back - sw - rw - verge - bDepth / 2;
    const spacing = rural ? 19 : 22;
    const n = Math.max(rural ? 2 : 3, Math.floor((right - left) / spacing));
    for (let i = 0; i < n; i++) {
      const slotW = (right - left) / n;
      const jitterX = (random() - 0.5) * 2.2;
      const x = left + (i + 0.5) * slotW + jitterX;
      const bw = rural ? (8.5 + random() * 3.0) : (11.5 + random() * 6.5);
      const bd = rural ? (7.5 + random() * 1.6) : (9.0 + random() * 2.4);
      const fl = rural ? (1 + (random() < 0.45 ? 1 : 0)) : (2 + Math.floor(random() * 5)); // 2 to 6 stories!
      const style = Math.floor(random() * 18);
      building(x, bz + (random() - 0.5) * 1.1, bw, bd, fl, 0, style);
      if (rural) box(x, 0.05, bz + bd / 2 + 2.5, bw + 1.5, 0.05, 3.8, M.lawn2, root, false);
    }
    const sideN = Math.max(rural ? 1 : 2, Math.floor((front - back) / (rural ? 23 : 21)));
    for (let i = 0; i < sideN; i++) {
      const z = back + (i + 0.5) * (front - back) / sideN + (random() - 0.5) * 1.8;
      const flL = rural ? 1 : (2 + Math.floor(random() * 4));
      const flR = rural ? (1 + (i % 2)) : (3 + Math.floor(random() * 4));
      building(left - sw - rw - verge - bDepth / 2, z, rural ? 9 : (10.5 + random() * 4.5), rural ? 8 : (8.5 + random() * 2.0), flL, Math.PI / 2, Math.floor(random() * 18));
      building(right + sw + rw + verge + bDepth / 2, z, rural ? 9.5 : (11.0 + random() * 4.5), rural ? 8 : (8.5 + random() * 2.0), flR, -Math.PI / 2, Math.floor(random() * 18));
    }
    // Lower near-side arrival blocks (2–3 stories) frame the view without obstructing the park
    building(left + 9.5, front + sw + rw + verge + bDepth / 2, rural ? 9 : (11.5 + random() * 3.5), rural ? 8 : 9.6, rural ? 1 : (2 + Math.floor(random() * 2)), Math.PI, Math.floor(random() * 18));
    building(right - 9.5, front + sw + rw + verge + bDepth / 2, rural ? 9 : (12.0 + random() * 3.5), rural ? 8 : 9.6, rural ? 1 : (2 + Math.floor(random() * 2)), Math.PI, Math.floor(random() * 18));

    // Place verge trees AFTER buildings so zero trees ever pierce walls, doorsteps, or entrance canopies
    const treeClearOfDoorsAndWalls = (tx, tz, doorPad = 5.4, wallPad = 3.2) => {
      for (const door of streetMeta.doors) {
        if (Math.hypot(tx - door.x, tz - door.z) < doorPad) return false;
        if (Math.hypot(tx - door.outX, tz - door.outZ) < doorPad) return false;
      }
      for (const fp of footprints) {
        if (fp.type !== 'building') continue;
        if (tx > fp.minX - wallPad && tx < fp.maxX + wallPad && tz > fp.minZ - wallPad && tz < fp.maxZ + wallPad) return false;
      }
      return true;
    };
    for (const zBase of [back - sw - rw - verge / 2, front + sw + rw + verge / 2]) {
      let x = left - 1 + random() * 3.5;
      while (x < right + 1) {
        const tz = zBase + (random() - 0.5) * 0.6;
        if (Math.abs(x) > 5.8 && random() > 0.16 && treeClearOfDoorsAndWalls(x, tz)) {
          tree(x, tz, 0.54 + random() * 0.30, Math.floor(random() * 5));
        }
        x += 10.5 + random() * 6.5;
      }
    }
    for (const xBase of [left - sw - rw - verge / 2, right + sw + rw + verge / 2]) {
      let z = back + 3 + random() * 3.5;
      while (z < front - 3) {
        const tx = xBase + (random() - 0.5) * 0.6;
        if (Math.abs(z) > 5.8 && random() > 0.22 && treeClearOfDoorsAndWalls(tx, z)) {
          tree(tx, z, 0.52 + random() * 0.28, Math.floor(random() * 5));
        }
        z += 11.5 + random() * 6.5;
      }
    }
  }

  // Merge identical static geometry/material pairs into InstancedMesh batches (keeps draw calls ultra-low!)
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const isInsideWindTree = (obj) => {
    let cur = obj;
    while (cur && cur !== root) {
      if (cur.userData && cur.userData.isWindTree) return true;
      cur = cur.parent;
    }
    return false;
  };
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || isInsideWindTree(o)) return;
    const k = o.geometry.uuid + '|' + o.material.uuid + '|' + (o.castShadow ? '1' : '0');
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(o);
  });
  for (const list of buckets.values()) {
    if (list.length < 3) continue;
    const b = new THREE.InstancedMesh(list[0].geometry, list[0].material, list.length);
    b.castShadow = list[0].castShadow;
    b.receiveShadow = list[0].receiveShadow;
    list.forEach((o, i) => { b.setMatrixAt(i, o.matrixWorld); o.removeFromParent(); });
    b.computeBoundingSphere();
    root.add(b);
  }

  const clearanceViolations = footprints.filter(p => p.minX < cx && p.maxX > -cx && p.minZ < cz && p.maxZ > -cz);
  root.userData.streetMeta = streetMeta;
  root.userData.windTrees = windTrees;
  root.userData.siteSummary = {
    illustrative: true, finite: true, kind,
    bounds: { minX, maxX, minZ, maxZ },
    core: { minX: -L / 2, maxX: L / 2, minZ: -W / 2, maxZ: W / 2 },
    clearance: { minX: -cx, maxX: cx, minZ: -cz, maxZ: cz },
    ...counts, clearanceViolations, treeForms: 5
  };
  return root;
}
