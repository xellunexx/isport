import * as THREE from 'three';

/** A bounded Common Ground block. All measurements are metres: land and
 * paths grow with the sports footprint; architecture and residents do not.
 * The site is one raised cream island — lawn panels, curved paths, a pond
 * and pavilion inside, ring roads and low blocks around the rim. */
export function buildBoundedPark(kind, L, W, nightMaterials = []) {
  const root = new THREE.Group();
  root.name = 'common-ground-' + kind;
  const rural = kind === 'village', field = kind === 'field', urban = !rural && !field;
  const cx = Math.max(1, L / 2) + 3, cz = Math.max(1, W / 2) + 3;
  const wing = field ? 14 : 24;                              // east wing: pond / orchard / meadow
  const left = -cx - 11, right = cx + wing, back = -cz - 12, front = cz + 12;
  const sw = field ? 0 : 3, rw = field ? 0 : rural ? 4.5 : 7; // sidewalk + ring-road widths
  const verge = field ? 5 : 3.5, bDepth = rural ? 9 : 11;     // verge + building depth
  const edge = 3.5;                                          // island margin outside buildings
  const minX = left - sw - rw - verge - bDepth - edge, maxX = right + sw + rw + verge + bDepth + edge;
  const minZ = back - sw - rw - verge - bDepth - edge, maxZ = front + sw + rw + verge + bDepth + edge;
  const midX = (minX + maxX) / 2, midZ = (minZ + maxZ) / 2;
  let seed = 7821;
  const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
  const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .86, ...extra });
  const M = {
    slab: material('#dcd4c0', { roughness: .92 }), apron: material('#e7e1d2', { roughness: .9 }), path: material('#ede7da', { roughness: .88 }),
    lawn: material(field ? '#8a996e' : '#8ea073', { roughness: .94 }), lawn2: material('#7e9164', { roughness: .94 }), lawn3: material('#9aad7f', { roughness: .94 }),
    asphalt: material(rural ? '#858074' : '#636970', { roughness: .9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    white: material('#f0ece0', { roughness: .82 }), wood: material('#866b4e', { roughness: .84 }), metal: material('#3b4340', { roughness: .48, metalness: .3 }),
    glass: material('#2c4440', { roughness: .26, metalness: .3, emissive: '#e6b978', emissiveIntensity: 0 }),
    water: material('#4a7471', { roughness: .18, metalness: .38 }),
    soil: material('#6b664c', { roughness: .95 }), bark: material('#7c6248', { roughness: .92 }),
    roof: material('#8fa469', { roughness: .88 }), roofDark: material('#7a8f58', { roughness: .9 }), deck: material('#bca07c', { roughness: .84 })
  };
  nightMaterials.push({ material: M.glass, type: 'window' });
  const foliage = ['#4b633f', '#5d7648', '#708857', '#3c5438'].map(c => material(c, { roughness: .9 }));
  const wall = ['#e5ddd0', '#dcd2be', '#d6cbb8', '#dfd5c3'].map(c => material(c, { roughness: .88 }));
  const cube = new THREE.BoxGeometry(1, 1, 1), sphere = new THREE.SphereGeometry(1, 20, 14);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 16);
  const footprints = [];
  const counts = { buildings: 0, trees: 0, people: 0, benches: 0, cars: 0, paths: 0 };
  function mesh(geo, mat, x, y, z, sx, sy, sz, parent = root) {
    const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz);
    o.castShadow = sy > .2; o.receiveShadow = true; parent.add(o); return o;
  }
  const box = (x, y, z, w, h, d, m, p) => mesh(cube, m, x, y, z, w, h, d, p);
  const ball = (x, y, z, w, h, d, m, p) => mesh(sphere, m, x, y, z, w, h, d, p);
  const cyl = (x, y, z, r, h, m, p) => mesh(cylinder, m, x, y, z, r, h, r, p);
  function line(a, b, r, m, p = root) {
    const u = new THREE.Vector3(...a), v = new THREE.Vector3(...b), d = v.clone().sub(u);
    const o = mesh(cylinder, m, 0, 0, 0, r, d.length(), r, p);
    o.position.copy(u).add(v).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return o;
  }
  function ellipse(x, z, rx, rz, y, m, p = root) {
    const o = mesh(new THREE.CircleGeometry(1, 56), m, x, y, z, rx, rz, 1, p);
    o.rotation.x = -Math.PI / 2; o.castShadow = false; return o;
  }
  function path(points, width, m = M.path, closed = false) {
    const c = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, .075, z)), closed, 'centripetal');
    const ps = c.getPoints(96), vertices = [], indices = [];
    ps.forEach((p, i) => {
      const t = c.getTangent(i / 96), nx = -t.z * width / 2, nz = t.x * width / 2;
      vertices.push(p.x + nx, .075, p.z + nz, p.x - nx, .075, p.z - nz);
      if (i < 96) { const j = i * 2; indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); g.setIndex(indices); g.computeVertexNormals();
    const o = new THREE.Mesh(g, m); o.receiveShadow = true; root.add(o); counts.paths++; return c;
  }
  function record(type, x, z, w, d) { footprints.push({ type, minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 }); }

  function tree(x, z, s = 1, type = 0) {
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    line([0, 0, 0], [.18 * s, 5.6 * s, 0], .19 * s, M.bark, g);
    const n = 5 + (type % 2);
    for (let i = 0; i < n; i++) {
      const a = i * 2.399 + type * .7, r = (i ? 1 + random() * .8 : 0) * s;
      ball(Math.cos(a) * r, (5.5 + random() * 1.8) * s, Math.sin(a) * r, (1.7 + random() * .6) * s, (1.3 + random() * .6) * s, (1.7 + random() * .4) * s, foliage[(type + i) % 4], g);
    }
    counts.trees++; record('tree', x, z, 6 * s, 6 * s);
  }
  function shrub(x, z, s = 1, type = 0) {
    ball(x, .42 * s, z, 1.1 * s, .8 * s, 1.1 * s, foliage[type % 4]);
    ball(x + .75 * s, .32 * s, z + .3 * s, .7 * s, .55 * s, .7 * s, foliage[(type + 1) % 4]);
  }
  function bench(x, z, angle = 0) {
    const g = new THREE.Group(); g.position.set(x, .05, z); g.rotation.y = angle; root.add(g);
    for (const p of [-.75, .75]) box(p, .25, 0, .1, .5, .55, M.metal, g);
    for (let j = 0; j < 4; j++) box(0, .53, -.23 + j * .15, 2, .09, .12, M.wood, g);
    for (let j = 0; j < 3; j++) box(0, .8 + j * .14, -.28, 2, .1, .07, M.wood, g);
    counts.benches++; record('bench', x, z, 2.2, 2.2);
  }
  function lamp(x, z) {
    cyl(x, 1.6, z, .05, 3.2, M.metal); ball(x, 3.35, z, .22, .22, .22, M.white);
  }
  function building(x, z, w, d, floors, angle, style) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = angle; root.add(g);
    const h = floors * 2.9 + .5, wallM = wall[style % 4];
    const terr = !rural && floors >= 4 && style % 2 === 0;   // stepped crown, like the refs
    const hMain = terr ? h - 2.9 : h;
    const roofW = terr ? w - 2.6 : w, roofD = terr ? d - 2.6 : d;
    box(0, hMain / 2, 0, w, hMain, d, wallM, g);
    if (!rural) {
      box(0, 1.45, 0, w + .08, 2.9, d + .08, material('#cfc3a8'), g);      // recessed GF band
      for (const cx of [-w / 2, w / 2]) for (const cz of [-d / 2, d / 2])  // corner pilasters
        box(cx, hMain / 2, cz, .36, hMain, .36, M.apron, g);
    }
    if (rural) {
      const shape = new THREE.Shape(); shape.moveTo(-w / 2 - .4, 0); shape.lineTo(0, 2.3); shape.lineTo(w / 2 + .4, 0); shape.closePath();
      const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: d + .8, bevelEnabled: false }), material('#a0705c'));
      roof.position.set(0, h, -d / 2 - .4); roof.castShadow = true; g.add(roof);
    } else {
      // cream drip edge under the pad — layered roofline, like the refs
      box(0, h + .05, 0, roofW + .55, .14, roofD + .55, M.apron, g);
      if (terr) { // green terrace shelf + inset upper floor
        box(0, hMain + .12, 0, w + .25, .24, d + .25, M.roof, g);
        box(0, hMain + (h - hMain) / 2 + .12, 0, roofW, h - hMain - .1, roofD, wallM, g);
      }
      // signature flat green roof: pad, darker inset, cream parapet rim, skylights
      box(0, h + .14, 0, roofW + .25, .28, roofD + .25, M.roof, g);
      box(0, h + .3, 0, roofW - 1.8, .14, roofD - 1.8, M.roofDark, g);
      for (const sz of [-1, 1]) box(0, h + .38, sz * (roofD / 2 + .08), roofW + .3, .24, .12, M.apron, g);
      for (const sx of [-1, 1]) box(sx * (roofW / 2 + .08), h + .38, 0, .12, .24, roofD + .3, M.apron, g);
      box(-roofW * .28, h + .55, -roofD * .2, 2.4, .5, 1.8, M.apron, g);
      box(roofW * .3, h + .5, roofD * .18, 1.8, .4, 1.4, M.metal, g);
    }
    const winW = 1.25, winH = 1.7;
    const bays = Math.max(2, Math.floor(w / 2.3));
    const rows = terr ? floors - 1 : floors;
    for (let f = 0; f < rows; f++) for (let b = 0; b < bays; b++) {
      const bx = -w / 2 + 1.4 + b * (w - 2.8) / (bays - 1), by = 1.9 + f * 2.9;
      for (const face of [-1, 1]) {
        const fz = face * (d / 2 + .05);
        box(bx, by, fz, winW, winH, .09, M.glass, g);
        box(bx, by - winH / 2 - .07, fz + face * .03, winW + .14, .1, .14, M.apron, g); // sill
        if (urban && f > 0 && (b + style) % 3 === 1) { // balcony stack: slab + front rail + side returns
          const bz = fz + face * .42;
          box(bx, by - .78, bz, winW + .5, .12, .82, M.apron, g);
          box(bx, by - .24, bz + face * .39, winW + .5, .08, .07, M.metal, g);
          for (const s of [-1, 1]) box(bx + s * (winW + .5) / 2, by - .47, bz, .07, .52, .72, M.metal, g);
        }
      }
    }
    if (terr) { // penthouse row on the stepped crown
      const pbays = Math.max(2, Math.floor(roofW / 2.3)), pby = 1.9 + (floors - 1) * 2.9;
      for (let b = 0; b < pbays; b++) {
        const bx = -roofW / 2 + 1.4 + b * (roofW - 2.8) / (pbays - 1);
        for (const face of [-1, 1]) box(bx, pby, face * (roofD / 2 + .05), winW, winH, .09, M.glass, g);
      }
    }
    const sbays = Math.max(2, Math.floor(d / 2.7));
    for (const side of [-1, 1]) for (let f = 0; f < floors; f++) for (let b = 0; b < sbays; b++) {
      const bz = -d / 2 + 1.5 + b * (d - 3) / (sbays - 1), by = 1.9 + f * 2.9;
      box(side * (w / 2 + .02), by, bz, .06, winH, winW, M.glass, g);
      if (!rural) box(side * (w / 2 + .06), by - winH / 2 - .07, bz, .13, .1, winW + .14, M.apron, g); // sill
    }
    box(0, 1.3, d / 2 + .1, 1.6, 2.6, .15, M.glass, g);          // entrance
    if (!rural) box(0, 3.02, d / 2 + .85, 4.4, .14, 1.7, M.apron, g); // entrance canopy
    box(0, .06, d / 2 + 1.6, 3.4, .07, 3.4, M.apron, g);         // entrance pad
    counts.buildings++; record('building', x, z, angle ? d + 4 : w + 2, angle ? w + 2 : d + 4);
  }
  function person(x, z, color, angle = 0) {
    const g = new THREE.Group(); g.position.set(x, .06, z); g.rotation.y = angle; root.add(g);
    const cloth = material(color); ball(0, 1.55, 0, .14, .17, .14, material('#b98d6c'), g); box(0, 1.12, 0, .36, .57, .23, cloth, g);
    line([-.11, .87, 0], [-.14, .08, .05], .065, M.metal, g); line([.11, .87, 0], [.14, .08, -.08], .065, M.metal, g);
    line([-.2, 1.35, 0], [-.26, .82, .08], .05, cloth, g); line([.2, 1.35, 0], [.28, .82, -.1], .05, cloth, g);
    counts.people++; record('person', x, z, .7, .7);
  }
  function car(x, z, a, color) {
    const g = new THREE.Group(); g.position.set(x, .04, z); g.rotation.y = a; root.add(g); const paint = material(color);
    box(0, .63, 0, 1.8, .65, 4.1, paint, g); box(0, 1.12, -.15, 1.65, .63, 2.2, M.glass, g); box(0, 1.47, -.1, 1.7, .12, 1.9, paint, g);
    for (const x of [-.86, .86]) for (const z of [-1.2, 1.2]) { const o = cyl(x, .4, z, .34, .2, M.metal, g); o.rotation.z = Math.PI / 2; }
    counts.cars++;
  }

  // ── the island ────────────────────────────────────────────────────────
  // Raised cream slab — the whole block is one bounded piece, like the
  // reference renders. Layer tops are stepped 10-40 mm apart to avoid
  // z-fighting between coplanar surfaces.
  box(midX, -.505, midZ, maxX - minX, 1, maxZ - minZ, M.slab);

  /* facility clearing: the court the user picked must stay visible — lawn is
     carved into 4 bands around its footprint instead of paving over it */
  const fx0 = -L / 2 - 1, fx1 = L / 2 + 1, fz0 = -W / 2 - 1, fz1 = W / 2 + 1;

  const lawnW = right - left, lawnD = front - back;
  if (field) {
    // meadow island: grass to the rim, hedgerow bounding edge
    box((left + right) / 2, .02, (minZ + fz0) / 2, lawnW + 20, .05, fz0 - minZ, M.lawn);
    box((left + right) / 2, .02, (fz1 + maxZ) / 2, lawnW + 20, .05, maxZ - fz1, M.lawn);
    box((minX + fx0) / 2, .02, (fz0 + fz1) / 2, fx0 - minX, .05, fz1 - fz0, M.lawn);
    box((fx1 + maxX) / 2, .02, (fz0 + fz1) / 2, maxX - fx1, .05, fz1 - fz0, M.lawn);
    for (let i = 0; i < 5; i++) { const ex = left + 8 + i * (lawnW - 8) / 4, ez = (random() - .5) * lawnD * .6; if (ex > fx0 && ex < fx1 && ez > fz0 && ez < fz1) continue; ellipse(ex, ez, 7 + random() * 6, 4 + random() * 4, .06, [M.lawn2, M.lawn3, M.soil][i % 3]); }
    for (const z of [minZ + 3, maxZ - 3]) for (let x = minX + 6; x < maxX - 4; x += 7) if (random() > .15) box(x, .5, z, 5.5 + random() * 2, 1, 1.2, foliage[Math.floor(random() * 4)]);
    for (const x of [minX + 3, maxX - 3]) for (let z = minZ + 6; z < maxZ - 4; z += 7) if (random() > .15) box(x, .5, z, 1.2, 1, 5.5 + random() * 2, foliage[Math.floor(random() * 4)]);
  } else {
    // ring road + sidewalk apron wrapping the park interior
    const orx = { l: left - sw - rw, r: right + sw + rw, b: back - sw - rw, f: front + sw + rw };
    box((orx.l + orx.r) / 2, .02, back - sw - rw / 2, orx.r - orx.l, .04, rw, M.asphalt);
    box((orx.l + orx.r) / 2, .02, front + sw + rw / 2, orx.r - orx.l, .04, rw, M.asphalt);
    box(left - sw - rw / 2, .02, midZ, rw, .04, front - back + sw * 2, M.asphalt);
    box(right + sw + rw / 2, .02, midZ, rw, .04, front - back + sw * 2, M.asphalt);
    const sq = { l: left - sw, r: right + sw, b: back - sw, f: front + sw };
    box((sq.l + sq.r) / 2, .03, sq.b + sw / 2, sq.r - sq.l, .06, sw, M.apron);
    box((sq.l + sq.r) / 2, .03, sq.f - sw / 2, sq.r - sq.l, .06, sw, M.apron);
    box(sq.l + sw / 2, .03, midZ, sw, .06, front - back, M.apron);
    box(sq.r - sw / 2, .03, midZ, sw, .06, front - back, M.apron);
    // verge between road and buildings
    const vg = { l: orx.l - verge, r: orx.r + verge, b: orx.b - verge, f: orx.f + verge };
    box((vg.l + orx.l) / 2, .015, midZ, verge, .03, orx.f - orx.b + verge * 2, M.lawn2);
    box((orx.r + vg.r) / 2, .015, midZ, verge, .03, orx.f - orx.b + verge * 2, M.lawn2);
    box(midX, .015, (vg.b + orx.b) / 2, vg.r - vg.l, .03, verge, M.lawn2);
    box(midX, .015, (orx.f + vg.f) / 2, vg.r - vg.l, .03, verge, M.lawn2);
    if (urban) { // lane dashes + zebra crossings at the entrance axes
      for (let x = left + 6; x < right - 4; x += 8) for (const z of [back - sw - rw / 2, front + sw + rw / 2]) box(x, .05, z, 2.6, .015, .16, M.white);
      for (let z = back + 6; z < front - 4; z += 8) for (const x of [left - sw - rw / 2, right + sw + rw / 2]) box(x, .05, z, .16, .015, 2.6, M.white);
      for (const z of [back - sw - rw / 2, front + sw + rw / 2]) for (let i = -3; i <= 3; i++) box(i * .9, .055, z, .45, .015, rw - .8, M.white);
      for (const x of [left - sw - rw / 2, right + sw + rw / 2]) for (let i = -3; i <= 3; i++) box(x, .055, i * .9, rw - .8, .015, .45, M.white);
    }
    // verge corner pockets: three planted corners, one parking pocket (SE)
    [[vg.l, vg.b], [vg.r, vg.b], [vg.l, vg.f]].forEach(([gx, gz], i) => {
      ellipse(gx, gz, 2.7, 2.7, .045, M.lawn3);
      tree(gx, gz, .7 + random() * .2, i);
      shrub(gx - 1.9, gz + 1.5, .85, i + 1); shrub(gx + 1.7, gz - 1.9, .7, i + 2); shrub(gx + 1.4, gz + 2, .55, i);
    });
    { // SE verge: parallel-parking pocket — apron pad, bay ticks, parked cars
      const pkZ = (orx.f + vg.f) / 2, pkX = cx + 2;
      box(pkX + 9.5, .05, pkZ, 19, .03, verge - .3, M.apron);
      for (let i = 0; i < 4; i++) box(pkX + i * 6.6, .07, pkZ, .14, .015, verge - .7, M.white);
      car(pkX + 4.5, pkZ, Math.PI / 2, '#8fa5b3'); car(pkX + 14.2, pkZ, Math.PI / 2, '#b8b2a4');
      tree(pkX + 20.4, pkZ, .62, 2); lamp(pkX - 1, pkZ);
    }
  }

  // park interior: sage lawn bands around the facility clearing + tonal panels
  box((left + right) / 2, .025, (back + fz0) / 2, lawnW, .05, fz0 - back, M.lawn);
  box((left + right) / 2, .025, (fz1 + front) / 2, lawnW, .05, front - fz1, M.lawn);
  box((left + fx0) / 2, .025, (fz0 + fz1) / 2, fx0 - left, .05, fz1 - fz0, M.lawn);
  box((fx1 + right) / 2, .025, (fz0 + fz1) / 2, right - fx1, .05, fz1 - fz0, M.lawn);
  ellipse((left + fx0) / 2, (fz0 + fz1) * .3, (fx0 - left) * .38, (fz1 - fz0) * .28, .06, M.lawn2);
  ellipse((left + right) / 2 - 8, (back + fz0) / 2, lawnW * .18, (fz0 - back) * .26, .06, M.lawn2);
  ellipse((left + right) / 2 + 6, (fz1 + front) / 2, lawnW * .2, (front - fz1) * .28, .06, M.lawn3);
  ellipse((fx1 + right) / 2 - wing * .28, fz1 - (fz1 - fz0) * .2, (right - fx1) * .16, (fz1 - fz0) * .16, .06, M.lawn2);

  // paths: loop around the sports clearing + entrance spurs + wing spur
  const ring = [[-cx - 5, -cz - 5], [0, -cz - 7.5], [cx + 6, -cz - 5], [cx + 9.5, 0], [cx + 6, cz + 5], [0, cz + 7.5], [-cx - 5, cz + 5], [-cx - 8, 0]];
  path(ring, urban ? 3 : 2.4, field ? M.apron : M.path, true);
  for (const z of [back, front]) path([[0, z], [0, Math.sign(z) * (fz1 + .3)]], 3); // spur ends at the court edge
  const wingX = right - 11;

  if (urban) {
    // oval pond + rim on the east lawn, pavilion on its north bank
    const px = wingX + 1, pz = 2;
    ellipse(px, pz, 6.8, 8.6, .065, M.path);
    ellipse(px, pz, 6.1, 7.9, .07, M.water);
    record('pond', px, pz, 14, 18);
    path([[cx + 9.5, 2], [px - 8, 1], [px - 6, -9], [px + 2, -13]], 2.6);
    const dpx = px - 1, dpz = pz - 11.5; // pavilion deck on the north bank
    box(dpx, .12, dpz, 9, .14, 5.5, M.deck);
    for (const dx of [-4, 4]) for (const dz of [-2.4, 2.4]) cyl(dpx + dx, 1.5, dpz + dz, .09, 3, M.wood);
    box(dpx, 3.15, dpz, 10, .22, 6.6, M.roof);
    box(dpx, 3.3, dpz, 9.2, .1, 5.8, M.roofDark);
    record('pavilion', dpx, dpz, 10, 7);
    bench(px - 7, pz + 7, .5); bench(px + 6, pz + 8, -.5);
    person(px - 5, pz + 6, '#c58762', 2); person(dpx + 2, dpz + 1, '#e3d8bc', -1.4);
  } else if (rural) {
    // communal well under an orchard column on the east green
    ellipse(wingX, 1, 7.5, 9.5, .06, M.apron);
    cyl(wingX, .4, 0, 1.15, .8, M.apron); cyl(wingX, .82, 0, .76, .03, M.water); record('well', wingX, 0, 2.3, 2.3);
    path([[cx + 8, -cz - 5], [wingX - 5, -10], [wingX - 7, 3], [wingX - 4, 15], [cx + 6, cz + 5]], 2.2);
    for (const z of [-12, -5, 2, 9, 16]) tree(wingX + 5, z, .62, 2);
    bench(wingX - 3, 4, Math.PI / 2); bench(wingX + 1, 7);
  } else {
    // meadow bands and a timber shelter give open land a finished edge
    for (let i = 0; i < 3; i++) box(wingX + (i - 1) * 5, .06, 0, 4.7, .02, lawnD - 10, material(['#aaa777', '#8d986a', '#a2a77b'][i]));
    path([[cx + 6, -cz - 5], [wingX, -15], [wingX + 2, 0], [wingX - 5, 17], [cx + 6, cz + 5]], 2, M.apron);
    box(wingX, 2.7, 5, 6, .23, 4, M.wood);
    for (const dx of [-2.5, 2.5]) for (const dz of [-1.5, 1.5]) box(wingX + dx, 1.35, 5 + dz, .14, 2.7, .14, M.wood);
    record('shelter', wingX, 5, 6, 4); bench(wingX, 5);
  }

  // trees: park scatter, street rows on the verge, accents at entrances
  const parkTrees = [
    [-cx - 7, -cz - 2, 1.05, 0], [-cx - 6, cz + 2, .9, 1], [cx + 4, -cz - 8, .85, 2], [cx + 3, cz + 9, 1, 3],
    [left + 5, -cz - 4, 1.1, 0], [left + 6, cz - 3, .8, 2], [right - 4, -cz - 7, .75, 1],
    [-4, back + 5, .95, 0], [5, front - 5, .9, 1], [left + lawnW * .35, front - 6, 1.05, 3]
  ];
  if (urban) parkTrees.push([wingX + 2, 14, .8, 2], [wingX - 6, -14, .95, 0]);
  if (rural) parkTrees.push([wingX - 7, -12, .9, 1], [left + 4, 0, 1, 3]);
  parkTrees.forEach(([x, z, s, t]) => tree(x, z, s, t));
  if (!field) {
    // street trees on the outer verge — sparse, regular, like the renders
    for (let x = left - 2; x < right + 2; x += 13) for (const z of [back - sw - rw - verge / 2, front + sw + rw + verge / 2])
      if (Math.abs(x) > 6) tree(x + (random() - .5) * 2, z, .55 + random() * .25, Math.abs(Math.round(x)));
    for (let z = back + 4; z < front - 4; z += 14) for (const x of [left - sw - rw - verge / 2, right + sw + rw + verge / 2])
      if (random() > .25) tree(x, z + (random() - .5) * 2, .5 + random() * .25, Math.abs(Math.round(z)));
  }
  // shrub clusters along the loop path and around the pond edge
  for (const [sx, sz] of [[-cx - 4, -cz - 7], [cx + 8, -cz - 3], [-cx - 7, cz + 4], [cx + 8, cz + 6], [2, -cz - 9], [-3, cz + 9]])
    { shrub(sx, sz, .85, Math.abs(Math.round(sx))); shrub(sx + 2, sz + 1.2, .65, Math.abs(Math.round(sz))); }
  if (urban) for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; shrub(wingX + 1 + Math.cos(a) * 8, 2 + Math.sin(a) * 9.5, .6, i); }
  bench(-cx - 8, 7, -Math.PI / 2); bench(0, cz + 9.5); bench(cx + 11, -6, Math.PI / 2);
  if (!field) for (const [lx, lz] of [[left - sw / 2, -cz], [right + sw / 2, cz], [-cx, front + sw / 2], [cx + 8, back - sw / 2]]) lamp(lx, lz);

  // architecture ringing the block — low-rise, spaced, never stacked
  if (!field) {
    const bz = back - sw - rw - verge - bDepth / 2;
    const spacing = rural ? 20 : 24;
    const n = Math.max(rural ? 2 : 3, Math.floor((right - left) / spacing));
    for (let i = 0; i < n; i++) {
      const x = left + (i + .5) * (right - left) / n;
      building(x, bz, rural ? 9 : 14 + (i % 2) * 4, rural ? 8 : bDepth, rural ? 1 : 4 + (i % 3), 0, i);
      if (rural) box(x, .05, bz + bDepth / 2 + 2.5, 11, .05, 4, M.lawn2); // garden strip
    }
    const sideN = Math.max(rural ? 1 : 2, Math.floor((front - back) / (rural ? 24 : 22)));
    for (let i = 0; i < sideN; i++) {
      const z = back + (i + .5) * (front - back) / sideN;
      building(left - sw - rw - verge - bDepth / 2, z, rural ? 9 : 12, rural ? 8 : bDepth - 2, rural ? 1 : 4 + (i % 2), Math.PI / 2, i + 1);
      building(right + sw + rw + verge + bDepth / 2, z, rural ? 9 : 13, rural ? 8 : bDepth - 2, rural ? 1 : 4 + (i % 2), -Math.PI / 2, i + 2);
    }
    // low corner/arrival blocks on the near side keep the view into the park
    building(left + 9, front + sw + rw + verge + bDepth / 2, rural ? 9 : 13, rural ? 8 : bDepth, rural ? 1 : 3, Math.PI, 2);
    building(right - 9, front + sw + rw + verge + bDepth / 2, rural ? 9 : 13, rural ? 8 : bDepth, rural ? 1 : 3, Math.PI, 3);
    car(left - sw - rw / 2, 8, 0, '#c2a189'); car(right + sw + rw / 2, -8, 0, '#62776f');
    if (urban) { car(-8, back - sw - rw / 2, Math.PI / 2, '#b4b4a2'); car(10, front + sw + rw / 2, Math.PI / 2, '#cccac0'); }
  }

  const people = field
    ? [[wingX - 4, 14], [wingX - 3, 15], [-cx - 6, 5], [0, cz + 8]]
    : [[wingX - 6, 12], [wingX - 4, 12], [0, cz + 8], [1.4, cz + 8], [-cx - 7, 0], [2, -cz - 8], [left + 3, cz], [cx + 9, -3]];
  people.forEach(([x, z], i) => person(x, z, ['#c58762', '#e3d8bc', '#556a6d', '#bb9c65'][i % 4], i * .8));

  // Merge identical static geometry/material pairs into instanced batches.
  root.updateMatrixWorld(true);
  const buckets = new Map();
  root.traverse(o => { if (!o.isMesh || o.isInstancedMesh) return; const k = o.geometry.uuid + o.material.uuid + o.castShadow; if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(o); });
  for (const list of buckets.values()) {
    if (list.length < 3) continue;
    const b = new THREE.InstancedMesh(list[0].geometry, list[0].material, list.length); b.castShadow = list[0].castShadow; b.receiveShadow = true;
    list.forEach((o, i) => { b.setMatrixAt(i, o.matrixWorld); o.removeFromParent(); }); b.computeBoundingSphere(); root.add(b);
  }
  const clearanceViolations = footprints.filter(p => p.minX < cx && p.maxX > -cx && p.minZ < cz && p.maxZ > -cz);
  root.userData.siteSummary = { illustrative: true, finite: true, kind, bounds: { minX, maxX, minZ, maxZ }, core: { minX: -L / 2, maxX: L / 2, minZ: -W / 2, maxZ: W / 2 }, clearance: { minX: -cx, maxX: cx, minZ: -cz, maxZ: cz }, ...counts, clearanceViolations, treeForms: 4 };
  return root;
}
