/* ═══════════════════════════════════════════════════════════════════
   natural-layout.js — Shared landscape-designer layout & seed engine.
   Pure ES module (zero Three.js, zero DOM — safe in Node & browser).
   Also exposes globalThis.ICNaturalLayout for classic scripts
   (plan.js, composer.js, sports.js) so 2D plans and 3D scenes render
   the EXACT same organic layout and strict EN 1176 safety clearances.
   ═══════════════════════════════════════════════════════════════════ */

const TAU = Math.PI * 2;
const HPI = Math.PI / 2;
const GOLDEN_ANGLE = 2.399963229728653; // ~137.508°

/* ── deterministic PRNG + plan-derived seed ───────────────────────── */

export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fnv1a32(str, init = 2166136261) {
  let h = init >>> 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Derive a deterministic 32-bit seed from the plan itself (space/sport,
 * dimensions/area, surface, sorted equipment ids+qtys, and user-chosen
 * layoutVariant). Two different plans produce distinct seeds; the same
 * plan + variant always produces the exact same seed.
 */
export function derivePlanSeed(input = {}) {
  const space = String(input.sport || input.space || 'open_park');
  const L = Math.round((Number(input.l ?? input.L) || 0) * 10);
  const W = Math.round((Number(input.w ?? input.W) || 0) * 10);
  const area = Math.round((Number(input.areaM2 ?? input.area) || 0) * 10);
  const age = String(input.age || '');
  const surface = String(input.surface || '');
  const variant = Math.max(0, Math.round(Number(input.variant ?? input.layoutVariant) || 0));

  const rawItems = Array.isArray(input.items || input.equipment) ? (input.items || input.equipment) : [];
  const itemSig = rawItems
    .map((it) => {
      if (!it) return '';
      const id = String(it.id ?? it.p?.id ?? it.name ?? '');
      const qty = Math.max(1, Math.round(Number(it.qty) || 1));
      const purp = String(it.purp ?? it.p?.purp ?? '');
      return `${id}:${qty}:${purp}`;
    })
    .filter(Boolean)
    .sort()
    .join(',');

  const key = `ic-plan-v1|${space}|${L}x${W}|a=${area}|age=${age}|sf=${surface}|eq=[${itemSig}]|v=${variant}`;
  // Mix twice for strong avalanche across adjacent variant integers (0, 1, 2…)
  let h = fnv1a32(key, 2166136261);
  h = fnv1a32(`mix:${variant * 2654435761}:${h}`, h ^ 0x9e3779b9);
  return (h >>> 0) || 1337;
}

/* ── EN 1176 safety-zone & OBB geometry (exact match to sports-scene3d.js) ── */

export function parseZoneArea(zone) {
  if (typeof zone === 'number') return Number.isFinite(zone) && zone > 0 ? zone : 0;
  const m = String(zone ?? '').replace(/,/g, '.').match(/\d+(?:\.\d+)?/);
  if (!m) return 0;
  const v = parseFloat(m[0]);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/**
 * Exact EN 1176 falling-space safety zone dimensions matching
 * sports-scene3d.js `unitZoneDims`:
 *   bw = max(0.6, w), bd = max(0.6, d)
 *   sw = bw + 3.0, sd = bd + 3.0 (+1.5 m buffer on every side)
 *   expanded uniformly if catalog zone_m2 exceeds sw * sd.
 */
export function en1176ZoneDims(w, d, zone) {
  const bw = Math.max(0.6, Number(w) || 1.5);
  const bd = Math.max(0.6, Number(d) || 1.2);
  let sw = bw + 3.0;
  let sd = bd + 3.0;
  const zArea = parseZoneArea(zone);
  if (zArea > sw * sd) {
    const k = Math.sqrt(zArea / (sw * sd));
    sw *= k;
    sd *= k;
  }
  return { sw, sd, bw, bd };
}

/**
 * Exact OBB corners using Three.js Y-rotation sign convention:
 *   worldX = cx + lx*cos(rotY) + lz*sin(rotY)
 *   worldZ = cz - lx*sin(rotY) + lz*cos(rotY)
 */
export function obbCorners(cx, cz, hw, hd, rotY = 0) {
  const c = Math.cos(rotY || 0);
  const s = Math.sin(rotY || 0);
  return [
    [cx + (-hw) * c + (-hd) * s, cz - (-hw) * s + (-hd) * c],
    [cx + (hw) * c + (-hd) * s, cz - (hw) * s + (-hd) * c],
    [cx + (hw) * c + (hd) * s, cz - (hw) * s + (hd) * c],
    [cx + (-hw) * c + (hd) * s, cz - (-hw) * s + (hd) * c]
  ];
}

/**
 * Separating Axis Theorem overlap test between two 4-point OBBs.
 * Positive `gap` requires at least `gap` metres of separation;
 * sports-scene3d.js checks with gap = -0.04 tolerance, so using gap >= 0.08
 * guarantees zero overlaps in the 3D EN 1176 validator.
 */
export function obbOverlap(a, b, gap = 0.04) {
  for (let pIdx = 0; pIdx < 2; pIdx++) {
    const poly = pIdx === 0 ? a : b;
    for (let i = 0; i < 2; i++) {
      const dx = poly[i + 1][0] - poly[i][0];
      const dz = poly[i + 1][1] - poly[i][1];
      const len = Math.hypot(dx, dz) || 1;
      const ax = -dz / len;
      const az = dx / len;
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (let k = 0; k < 4; k++) {
        const va = a[k][0] * ax + a[k][1] * az;
        if (va < minA) minA = va;
        if (va > maxA) maxA = va;
        const vb = b[k][0] * ax + b[k][1] * az;
        if (vb < minB) minB = vb;
        if (vb > maxB) maxB = vb;
      }
      if (maxA + gap <= minB || maxB + gap <= minA) return false;
    }
  }
  return true;
}

export function obbInBounds(corners, halfL, halfW) {
  for (let i = 0; i < 4; i++) {
    if (Math.abs(corners[i][0]) > halfL || Math.abs(corners[i][1]) > halfW) return false;
  }
  return true;
}

/* ── activity & age grouping (landscape architect zoning) ─────────── */

const FOCAL_PURPS = new Set(['multiplay', 'climbers', 'rope', 'thematic', 'arenas']);
const TODDLER_PURPS = new Set(['toddler', 'sandboxes', 'springers', 'playhouses', 'interactive', 'water', 'figures']);
const ACTIVE_PURPS = new Set(['swings', 'slides', 'carousels', 'balance', 'tramp', 'trampoline', 'walls', 'skate', 'dog']);
const FITNESS_PURPS = new Set(['street', 'fitness', 'parkour', 'trim', 'goals', 'tables']);
const SEATING_PURPS = new Set([
  'benches', 'tables_p', 'picnic', 'bins', 'planters', 'bike',
  'shelters', 'smart', 'info', 'busstop', 'wells', 'bollards', 'fences', 'lamps'
]);

export function classifyActivityGroup(item) {
  const cat = String(item?.cat || item?.p?.cat || '').toLowerCase();
  const purp = String(item?.purp || item?.p?.purp || '').toLowerCase();
  const age = Array.isArray(item?.age) ? item.age : (Array.isArray(item?.p?.age) ? item.p.age : null);

  if (cat === 'flooring') return 'underlay';
  if (cat === 'park' || SEATING_PURPS.has(purp)) return 'seating';
  if (FOCAL_PURPS.has(purp)) {
    // Small toddler multiplay/playhouse stays with toddlers; large becomes focal
    if (age && age[1] <= 4 && (Number(item?.w) || 2) * (Number(item?.d) || 2) < 9) return 'toddler';
    return 'focal';
  }
  if (TODDLER_PURPS.has(purp)) return 'toddler';
  if (FITNESS_PURPS.has(purp) || (cat === 'sport' && !ACTIVE_PURPS.has(purp))) return 'fitness';
  if (ACTIVE_PURPS.has(purp)) {
    if (age && age[1] <= 4) return 'toddler';
    return 'active';
  }
  if (age && age[1] <= 4) return 'toddler';
  if (age && age[0] >= 14) return 'fitness';
  return 'active';
}

/**
 * Pick a natural orientation angle (radians, Y-up) that avoids stiff
 * 0° / 90° / 180° / 270° axis alignment by gently nudging away from
 * right angles when within ±9°.
 */
function softenAngle(angle, rnd) {
  let a = ((angle % TAU) + TAU) % TAU;
  const nearest90 = Math.round(a / HPI) * HPI;
  const diff = a - nearest90;
  if (Math.abs(diff) < 0.16) {
    const dir = diff === 0 ? (rnd() < 0.5 ? -1 : 1) : Math.sign(diff);
    a = nearest90 + dir * (0.18 + rnd() * 0.22);
  }
  return a;
}

/** Compute the Y-rotation so an object's local +Z front faces target (tx, tz). */
function yawFacing(x, z, tx, tz) {
  return Math.atan2(tx - x, tz - z);
}

function hitsObstacle(cx, cz, sw, sd, obstacles) {
  if (!obstacles || !obstacles.length) return false;
  const r = Math.hypot(sw, sd) * 0.48;
  for (let i = 0; i < obstacles.length; i++) {
    const ob = obstacles[i];
    if (!ob) continue;
    if (ob.r != null) {
      if (Math.hypot(cx - ob.x, cz - ob.z) < ob.r + r) return true;
    } else if (ob.hw != null && ob.hd != null) {
      if (Math.abs(cx - ob.x) < ob.hw + sw * 0.5 && Math.abs(cz - ob.z) < ob.hd + sd * 0.5) return true;
    }
  }
  return false;
}

/* ── main landscape-designer layout solver ────────────────────────── */

/**
 * Lay out equipment organically by age & activity around focal pieces,
 * with uneven natural gaps, inward-facing orientations, perimeter seating
 * overlooking the play zones, and strict EN 1176 OBB non-overlap.
 *
 * Coordinate frame: centred at (0, 0), X in [-L/2, +L/2], Z in [-W/2, +W/2].
 *
 * @param {Array} itemsIn - array of item descriptors:
 *   { id, q, w, d, h, zone, pad, cat, purp, age, pin:[x,z,rotY,elev,tiltX,tiltZ] }
 * @param {Object} opts - {
 *   L, W, seed, sport, space, surface, variant,
 *   strictEn1176: true,      // true: +1.5m/side & zone_m2; false: uses item.pad
 *   margin: 0.45,            // extra inset inside plot boundary
 *   obstacles: [],           // [{ x, z, r }] keep-out areas (e.g. pond)
 *   cushion: 0.35            // extra clearance buffer for GLB tolerance
 * }
 */
export function computeNaturalLayout(itemsIn, opts = {}) {
  const L = Math.max(4, Number(opts.L ?? opts.l) || 24);
  const W = Math.max(4, Number(opts.W ?? opts.w) || 18);
  const halfL = L / 2;
  const halfW = W / 2;
  const strictEn1176 = opts.strictEn1176 !== false;
  const edgeMargin = Number.isFinite(opts.margin) ? opts.margin : 0.45;
  const safeHalfL = Math.max(1, halfL - edgeMargin);
  const safeHalfW = Math.max(1, halfW - edgeMargin);
  const obstacles = Array.isArray(opts.obstacles) ? opts.obstacles : [];
  const cushion = Number.isFinite(opts.cushion) ? opts.cushion : (strictEn1176 ? 0.38 : 0.16);

  const seed = Number.isFinite(opts.seed)
    ? (opts.seed >>> 0)
    : derivePlanSeed({
        sport: opts.sport,
        space: opts.space,
        l: L,
        w: W,
        surface: opts.surface,
        items: itemsIn,
        variant: opts.variant
      });
  const rnd = mulberry32(seed);

  // Normalize entries and compute strict safety-zone dimensions
  const entries = (itemsIn || []).map((raw, idx) => {
    const w = Math.max(0.4, Number(raw?.w ?? raw?.fp?.w ?? raw?.dims?.w) || 1.6);
    const d = Math.max(0.4, Number(raw?.d ?? raw?.fp?.d ?? raw?.dims?.d) || 1.4);
    const h = Math.max(0.3, Number(raw?.h ?? raw?.fp?.h ?? raw?.dims?.h) || 1.5);
    const group = classifyActivityGroup({ ...raw, w, d });

    let sw, sd;
    if (strictEn1176) {
      const z = en1176ZoneDims(w, d, raw?.zone ?? raw?.zone_m2);
      sw = z.sw;
      sd = z.sd;
    } else {
      const pad = Math.max(0.5, Number(raw?.pad) || 0.6);
      sw = w + pad * 2;
      sd = d + pad * 2;
    }

    const pin = Array.isArray(raw?.pin) && raw.pin.length >= 2 && Number.isFinite(+raw.pin[0]) && Number.isFinite(+raw.pin[1])
      ? raw.pin
      : null;

    return {
      idx,
      raw,
      id: String(raw?.id ?? idx),
      q: Number(raw?.q) || 0,
      w,
      d,
      h,
      sw,
      sd,
      area: sw * sd,
      group,
      purp: String(raw?.purp || raw?.p?.purp || '').toLowerCase(),
      cat: String(raw?.cat || raw?.p?.cat || '').toLowerCase(),
      pin
    };
  });

  const placements = new Array(entries.length);
  const placedOBBs = []; // { idx, x, z, sw, sd, rotY, corners, group, pinned }

  // 1) Respect all user-pinned items verbatim as immovable constraints
  for (const e of entries) {
    if (!e.pin) continue;
    const x = +e.pin[0];
    const z = +e.pin[1];
    const rotY = e.pin[2] != null && Number.isFinite(+e.pin[2]) ? +e.pin[2] : 0;
    const corners = obbCorners(x, z, e.sw / 2, e.sd / 2, rotY);
    const rec = {
      idx: e.idx, x, z, rotY, sw: e.sw, sd: e.sd,
      corners, group: e.group, clusterId: 'pinned', focal: false, pinned: true,
      outOfBounds: !obbInBounds(corners, halfL + 0.08, halfW + 0.08)
    };
    placements[e.idx] = rec;
    if (e.group !== 'underlay') placedOBBs.push(rec);
  }

  // Helper: check if candidate (x, z, rotY) is strictly collision-free & inside plot
  const canPlace = (x, z, sw, sd, rotY, gap, checkObstacles = true, useCushion = cushion) => {
    const effW = sw + useCushion;
    const effD = sd + useCushion;
    const corners = obbCorners(x, z, effW / 2, effD / 2, rotY);
    const tightCorners = obbCorners(x, z, sw / 2, sd / 2, rotY);
    if (!obbInBounds(tightCorners, safeHalfL, safeHalfW)) return null;
    if (checkObstacles && hitsObstacle(x, z, effW, effD, obstacles)) return null;
    for (let i = 0; i < placedOBBs.length; i++) {
      if (obbOverlap(corners, placedOBBs[i].corners, gap)) return null;
    }
    return tightCorners;
  };

  // Partition unpinned items into semantic clusters
  const unpinned = entries.filter((e) => !e.pin && e.group !== 'underlay');
  const underlays = entries.filter((e) => !e.pin && e.group === 'underlay');

  const focalItems = unpinned.filter((e) => e.group === 'focal').sort((a, b) => b.area - a.area);
  const activeItems = unpinned.filter((e) => e.group === 'active').sort((a, b) => b.area - a.area);
  const toddlerItems = unpinned.filter((e) => e.group === 'toddler').sort((a, b) => b.area - a.area);
  const fitnessItems = unpinned.filter((e) => e.group === 'fitness').sort((a, b) => b.area - a.area);
  const seatingItems = unpinned.filter((e) => e.group === 'seating').sort((a, b) => b.area - a.area);

  // Build active zone clusters (landscape-architect zoning)
  const zoneBuckets = [];
  const mainPlay = [...focalItems, ...activeItems];
  if (mainPlay.length) {
    zoneBuckets.push({ id: 'play', group: 'play', members: mainPlay, weight: mainPlay.reduce((s, x) => s + x.area, 0) });
  }
  if (toddlerItems.length) {
    // If play cluster exists and there is only 1 tiny toddler item on a small plot, still give it its own cozy side pocket
    zoneBuckets.push({ id: 'toddler', group: 'toddler', members: toddlerItems, weight: toddlerItems.reduce((s, x) => s + x.area, 0) });
  }
  if (fitnessItems.length) {
    zoneBuckets.push({ id: 'fitness', group: 'fitness', members: fitnessItems, weight: fitnessItems.reduce((s, x) => s + x.area, 0) });
  }
  // If the entire plan is ONLY park furniture (e.g. "Парк" space with benches/picnic/planters), make seating the primary clearing
  let seatingIsPrimary = false;
  if (!zoneBuckets.length && seatingItems.length) {
    seatingIsPrimary = true;
    zoneBuckets.push({ id: 'plaza', group: 'seating', members: seatingItems, weight: seatingItems.reduce((s, x) => s + x.area, 0) });
  }

  // Sort clusters by visual weight so the dominant activity anchors the composition
  zoneBuckets.sort((a, b) => b.weight - a.weight);

  // 2) Choose seeded asymmetric site composition & natural cluster anchors
  const usableX = Math.max(2, halfL - Math.min(6.5, L * 0.16));
  const usableZ = Math.max(2, halfW - Math.min(5.5, W * 0.16));
  const siteYaw = rnd() * TAU;
  const twinAxis = (rnd() - 0.5) * 0.95 + (rnd() < 0.5 ? 0 : Math.PI);
  const flipX = rnd() < 0.5 ? 1 : -1;
  const flipZ = rnd() < 0.5 ? 1 : -1;

  // Natural entrance points on the plot rim (used for orienting focal pieces & Slice 2 paths)
  const entranceShift = (rnd() - 0.5) * L * 0.24;
  const entrances = [
    { x: entranceShift, z: halfW, side: 'south' },
    { x: -entranceShift * 0.8 + (rnd() - 0.5) * L * 0.14, z: -halfW, side: 'north' }
  ];

  const clusters = [];
  const nZ = zoneBuckets.length;

  const pickZoneSeedPoint = (zi) => {
    let cx = 0, cz = 0;
    if (nZ === 1) {
      // Slightly off-center focal glade — never dead geometric center
      cx = flipX * (0.08 + rnd() * 0.16) * usableX;
      cz = flipZ * (0.06 + rnd() * 0.16) * usableZ;
    } else if (nZ === 2) {
      // Coherent diagonal / gently offset twin-glade layout on opposite sides of one shared axis
      const sepX = usableX * (0.34 + rnd() * 0.12);
      const sepZ = usableZ * (0.26 + rnd() * 0.14);
      const sign = zi === 0 ? -0.85 : 1.0;
      cx = Math.cos(twinAxis) * sepX * sign + (rnd() - 0.5) * 1.8;
      cz = Math.sin(twinAxis) * sepZ * sign + (rnd() - 0.5) * 1.6;
    } else {
      // 3 distinct glades arranged in an asymmetric triangle around a curved promenade
      const baseA = siteYaw + zi * (TAU / 3) + (rnd() - 0.5) * 0.38;
      const rx = usableX * (0.44 + rnd() * 0.14);
      const rz = usableZ * (0.38 + rnd() * 0.14);
      cx = Math.cos(baseA) * rx;
      cz = Math.sin(baseA) * rz;
    }
    // Clamp away from obstacles (e.g. pond)
    for (const ob of obstacles) {
      if (ob.r != null) {
        const dx = cx - ob.x, dz = cz - ob.z;
        const dist = Math.hypot(dx, dz) || 0.01;
        const need = ob.r + 5.5;
        if (dist < need) {
          cx = ob.x + (dx / dist) * need;
          cz = ob.z + (dz / dist) * need;
        }
      }
    }
    cx = Math.max(-usableX * 0.78, Math.min(usableX * 0.78, cx));
    cz = Math.max(-usableZ * 0.78, Math.min(usableZ * 0.78, cz));
    return { cx, cz };
  };

  // Site generosity factor: larger parks get wider uneven breathing gaps between pieces
  const totalSafeArea = entries.reduce((s, e) => s + e.area, 0);
  const plotArea = L * W;
  const density = Math.min(1.5, totalSafeArea / Math.max(1, plotArea));
  const generosity = Math.max(0.2, Math.min(1.35, 1.15 - density * 0.95));

  // Place a single item around a preferred target (tx, tz) with natural angles & strict OBB check
  function searchSpot(e, tx, tz, preferRotFn, minR, maxR, baseGap) {
    const attempts = [
      { gap: baseGap, useObs: true, useCushion: cushion },
      { gap: Math.max(0.22, baseGap * 0.45), useObs: true, useCushion: cushion * 0.5 },
      { gap: 0.08, useObs: false, useCushion: 0.04 }
    ];
    const startAng = rnd() * TAU;

    for (let gl = 0; gl < attempts.length; gl++) {
      const { gap, useObs, useCushion } = attempts[gl];
      // Phase A: organic spiral / golden-angle rings around preferred cluster point
      const rings = 9;
      for (let ring = 0; ring < rings; ring++) {
        const t = ring / (rings - 1);
        const rBase = minR + (maxR - minR) * Math.pow(t, 1.15);
        const samples = ring === 0 && minR < 0.2 ? 1 : 12 + ring * 4;
        for (let s = 0; s < samples; s++) {
          const ang = startAng + s * (TAU / samples) + (rnd() - 0.5) * (TAU / samples) * 0.65;
          const rJit = ring === 0 && minR < 0.2 ? rBase : rBase * (0.88 + rnd() * 0.28);
          const cx = tx + Math.cos(ang) * rJit;
          const cz = tz + Math.sin(ang) * rJit;
          const rotY = preferRotFn(cx, cz, ang);
          const corners = canPlace(cx, cz, e.sw, e.sd, rotY, gap, useObs, useCushion);
          if (corners) return { x: cx, z: cz, rotY, corners };
          if (gl > 0) {
            for (const dRot of [0.55, -0.55, HPI]) {
              const r2 = rotY + dRot;
              const c2 = canPlace(cx, cz, e.sw, e.sd, r2, gap, useObs, useCushion);
              if (c2) return { x: cx, z: cz, rotY: r2, corners: c2 };
            }
          }
        }
      }

      // Phase B: plot-wide sweep (sorted closest to target) so dense plots still fit cleanly
      const step = gl === 2
        ? Math.max(0.75, Math.min(1.4, Math.min(L, W) / 20))
        : Math.max(1.2, Math.min(2.6, Math.min(L, W) / 14));
      const minHalf = Math.min(e.sw, e.sd) * 0.5;
      const cands = [];
      for (let gx = -safeHalfL + minHalf; gx <= safeHalfL - minHalf + 0.01; gx += step) {
        for (let gz = -safeHalfW + minHalf; gz <= safeHalfW - minHalf + 0.01; gz += step) {
          const j = gl === 2 ? 0 : step * 0.6;
          const cx = gx + (rnd() - 0.5) * j;
          const cz = gz + (rnd() - 0.5) * j;
          cands.push({ cx, cz, dist: Math.hypot(cx - tx, cz - tz) });
        }
      }
      cands.sort((a, b) => a.dist - b.dist);
      for (let i = 0; i < cands.length; i++) {
        const { cx, cz } = cands[i];
        const rotY = preferRotFn(cx, cz, Math.atan2(cz - tz, cx - tx));
        const tryRots = gl === 2 ? [rotY, rotY + HPI, 0.22, HPI + 0.22, 0, HPI] : (gl === 1 ? [rotY, rotY + HPI] : [rotY]);
        for (let ri = 0; ri < tryRots.length; ri++) {
          const rTry = tryRots[ri];
          const corners = canPlace(cx, cz, e.sw, e.sd, rTry, gap, useObs, useCushion);
          if (corners) return { x: cx, z: cz, rotY: rTry, corners };
        }
      }
    }

    // Emergency clamped fallback (only if site is physically smaller than total safety areas)
    const fx = Math.max(-safeHalfL + e.sw * 0.5, Math.min(safeHalfL - e.sw * 0.5, tx));
    const fz = Math.max(-safeHalfW + e.sd * 0.5, Math.min(safeHalfW - e.sd * 0.5, tz));
    const rotY = preferRotFn(fx, fz, 0);
    return { x: fx, z: fz, rotY, corners: obbCorners(fx, fz, e.sw / 2, e.sd / 2, rotY), fallback: true };
  }

  // 3) Place each active cluster: focal anchor first, then uneven companions facing the clearing
  for (let zi = 0; zi < zoneBuckets.length; zi++) {
    const bucket = zoneBuckets[zi];
    const seedPt = pickZoneSeedPoint(zi);
    const memberIndices = [];
    let anchorPos = { x: seedPt.cx, z: seedPt.cz };
    let anchorRadius = 2.4;

    bucket.members.forEach((e, mi) => {
      const isFocal = mi === 0;
      const baseGap = (0.55 + rnd() * 1.15) * generosity;
      let spot;

      if (isFocal) {
        // Focal centerpiece sits at the heart of its glade, angled naturally toward the main entrance / site center
        const entrance = entrances[0];
        const baseYaw = softenAngle(yawFacing(seedPt.cx, seedPt.cz, entrance.x, entrance.z) + (rnd() - 0.5) * 0.55, rnd);
        spot = searchSpot(
          e,
          seedPt.cx,
          seedPt.cz,
          () => baseYaw,
          0,
          Math.min(L, W) * 0.35,
          Math.max(0.35, baseGap)
        );
        anchorPos = { x: spot.x, z: spot.z };
        anchorRadius = Math.hypot(e.sw, e.sd) * 0.52;
      } else {
        // Companion orbits its focal piece at uneven angle + varied breathing distance, facing inward
        const idealAng = mi * GOLDEN_ANGLE + siteYaw + (rnd() - 0.5) * 0.55;
        const ownR = Math.hypot(e.sw, e.sd) * 0.5;
        const unevenBreath = (0.7 + rnd() * 2.4) * generosity;
        const targetR = anchorRadius + ownR + unevenBreath;
        const prefX = anchorPos.x + Math.cos(idealAng) * targetR;
        const prefZ = anchorPos.z + Math.sin(idealAng) * targetR;
        const jitterYaw = (rnd() - 0.5) * 0.34;
        // Swings orient slightly tangentially so the swing arc stays clear of the focal clearing
        const tangentBias = e.purp === 'swings' ? (rnd() < 0.5 ? 0.35 : -0.35) : 0;

        spot = searchSpot(
          e,
          prefX,
          prefZ,
          (cx, cz) => softenAngle(yawFacing(cx, cz, anchorPos.x, anchorPos.z) + jitterYaw + tangentBias, rnd),
          0,
          Math.max(8, Math.min(L, W) * 0.45),
          baseGap
        );
      }

      const rec = {
        idx: e.idx,
        x: +spot.x.toFixed(3),
        z: +spot.z.toFixed(3),
        rotY: +spot.rotY.toFixed(4),
        sw: e.sw,
        sd: e.sd,
        corners: spot.corners,
        group: e.group,
        clusterId: bucket.id,
        focal: isFocal,
        pinned: false,
        outOfBounds: !obbInBounds(spot.corners, halfL + 0.08, halfW + 0.08)
      };
      placements[e.idx] = rec;
      placedOBBs.push(rec);
      memberIndices.push(e.idx);
    });

    // Compute true centroid and bounding radius of the placed cluster
    if (memberIndices.length) {
      let sx = 0, sz = 0;
      for (const idx of memberIndices) { sx += placements[idx].x; sz += placements[idx].z; }
      const cx = sx / memberIndices.length;
      const cz = sz / memberIndices.length;
      let maxR = 2.5;
      for (const idx of memberIndices) {
        const p = placements[idx];
        maxR = Math.max(maxR, Math.hypot(p.x - cx, p.z - cz) + Math.hypot(p.sw, p.sd) * 0.5);
      }
      clusters.push({
        id: bucket.id,
        group: bucket.group,
        cx: +cx.toFixed(3),
        cz: +cz.toFixed(3),
        radius: +maxR.toFixed(3),
        focalIdx: memberIndices[0],
        memberIndices,
        hubAngle: +(rnd() * TAU).toFixed(4)
      });
    }
  }

  // 4) Place seating & park furniture along the relaxed periphery of clusters, facing INWARD toward play
  if (!seatingIsPrimary && seatingItems.length) {
    const watchClusters = clusters.length ? clusters : [{ cx: 0, cz: 0, radius: Math.min(L, W) * 0.22 }];
    const benchSpots = [];

    seatingItems.forEach((e, si) => {
      const targetCluster = watchClusters[si % watchClusters.length];
      let prefX, prefZ, faceX = targetCluster.cx, faceZ = targetCluster.cz;

      if (e.purp === 'bins' && benchSpots.length) {
        // Tuck bins quietly beside an existing bench (offset 2.2-3.5m outside bench safety zone)
        const b = benchSpots[si % benchSpots.length];
        const sideAng = b.rotY + (si % 2 === 0 ? HPI : -HPI) + (rnd() - 0.5) * 0.35;
        const dist = (b.sw + e.sw) * 0.5 + 0.7 + rnd() * 0.9;
        prefX = b.x + Math.cos(sideAng) * dist;
        prefZ = b.z + Math.sin(sideAng) * dist;
      } else {
        // Benches, picnic tables, planters, shelters sit around the outer overlook of the cluster
        // Biased slightly toward the south/sunny/entrance side so visitors encounter seating naturally
        const arcSpread = si * GOLDEN_ANGLE + siteYaw + 0.7 + (rnd() - 0.5) * 0.5;
        const rimDist = targetCluster.radius + Math.max(e.sw, e.sd) * 0.5 + (0.9 + rnd() * 2.4) * generosity;
        prefX = targetCluster.cx + Math.cos(arcSpread) * rimDist;
        prefZ = targetCluster.cz + Math.sin(arcSpread) * rimDist;
      }

      const yawNoise = (rnd() - 0.5) * 0.24;
      const spot = searchSpot(
        e,
        prefX,
        prefZ,
        (cx, cz) => softenAngle(yawFacing(cx, cz, faceX, faceZ) + yawNoise, rnd),
        0,
        Math.max(8, Math.min(L, W) * 0.48),
        Math.max(0.45, 0.75 * generosity)
      );

      const rec = {
        idx: e.idx,
        x: +spot.x.toFixed(3),
        z: +spot.z.toFixed(3),
        rotY: +spot.rotY.toFixed(4),
        sw: e.sw,
        sd: e.sd,
        corners: spot.corners,
        group: 'seating',
        clusterId: 'seating',
        focal: false,
        pinned: false,
        outOfBounds: !obbInBounds(spot.corners, halfL + 0.08, halfW + 0.08)
      };
      placements[e.idx] = rec;
      placedOBBs.push(rec);
      if (e.purp === 'benches' || e.purp === 'picnic' || e.purp === 'tables_p') {
        benchSpots.push(rec);
      }
    });
  }

  // 5) Underlay items (flooring category in #diy) span the play cluster organically
  for (const e of underlays) {
    const c0 = clusters[0] || { cx: 0, cz: 0, radius: Math.min(L, W) * 0.3 };
    placements[e.idx] = {
      idx: e.idx,
      x: c0.cx,
      z: c0.cz,
      rotY: 0,
      sw: c0.radius * 2,
      sd: c0.radius * 2,
      corners: obbCorners(c0.cx, c0.cz, c0.radius, c0.radius, 0),
      group: 'underlay',
      clusterId: 'underlay',
      focal: false,
      pinned: false,
      underlay: true,
      outOfBounds: false
    };
  }

  // 5b) Targeted OBB separation relaxation ONLY if any unpinned item hit emergency fallback
  const hasAnyOverlap = () => {
    for (let i = 0; i < placedOBBs.length; i++) {
      for (let j = i + 1; j < placedOBBs.length; j++) {
        if (obbOverlap(placedOBBs[i].corners, placedOBBs[j].corners, 0.04)) return true;
      }
    }
    return false;
  };
  if (hasAnyOverlap()) {
    const clampInBounds = (r) => {
      const c = Math.abs(Math.cos(r.rotY || 0)), s = Math.abs(Math.sin(r.rotY || 0));
      const extX = (r.sw * 0.5) * c + (r.sd * 0.5) * s;
      const extZ = (r.sw * 0.5) * s + (r.sd * 0.5) * c;
      const limX = Math.max(0, safeHalfL - extX);
      const limZ = Math.max(0, safeHalfW - extZ);
      r.x = Math.max(-limX, Math.min(limX, r.x));
      r.z = Math.max(-limZ, Math.min(limZ, r.z));
      r.corners = obbCorners(r.x, r.z, r.sw / 2, r.sd / 2, r.rotY);
    };
    const mtv = (a, b) => {
      let minPen = Infinity, bestAx = 0, bestAz = 0;
      for (let pIdx = 0; pIdx < 2; pIdx++) {
        const poly = pIdx === 0 ? a.corners : b.corners;
        for (let i = 0; i < 2; i++) {
          const dx = poly[i + 1][0] - poly[i][0], dz = poly[i + 1][1] - poly[i][1];
          const len = Math.hypot(dx, dz) || 1;
          const ax = -dz / len, az = dx / len;
          let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
          for (let k = 0; k < 4; k++) {
            const va = a.corners[k][0] * ax + a.corners[k][1] * az;
            if (va < minA) minA = va; if (va > maxA) maxA = va;
            const vb = b.corners[k][0] * ax + b.corners[k][1] * az;
            if (vb < minB) minB = vb; if (vb > maxB) maxB = vb;
          }
          const pen = Math.min(maxA, maxB) - Math.max(minA, minB) + 0.08;
          if (pen <= 0) return null;
          if (pen < minPen) {
            minPen = pen;
            const dir = (a.x - b.x) * ax + (a.z - b.z) * az >= 0 ? 1 : -1;
            bestAx = ax * dir; bestAz = az * dir;
          }
        }
      }
      return { ax: bestAx, az: bestAz, pen: minPen };
    };
    for (let iter = 0; iter < 120; iter++) {
      let moved = false;
      for (let i = 0; i < placedOBBs.length; i++) {
        for (let j = i + 1; j < placedOBBs.length; j++) {
          const A = placedOBBs[i], B = placedOBBs[j];
          if (A.pinned && B.pinned) continue;
          const push = mtv(A, B);
          if (!push) continue;
          moved = true;
          const wA = A.pinned ? 0 : (B.pinned ? 1 : 0.54);
          const wB = B.pinned ? 0 : (A.pinned ? 1 : 0.54);
          if (wA) { A.x += push.ax * push.pen * wA; A.z += push.az * push.pen * wA; clampInBounds(A); }
          if (wB) { B.x -= push.ax * push.pen * wB; B.z -= push.az * push.pen * wB; clampInBounds(B); }
        }
      }
      if (!moved) break;
    }
    for (const r of placedOBBs) {
      if (!r.pinned) {
        r.x = +r.x.toFixed(3);
        r.z = +r.z.toFixed(3);
        r.corners = obbCorners(r.x, r.z, r.sw / 2, r.sd / 2, r.rotY);
        r.outOfBounds = !obbInBounds(r.corners, halfL + 0.08, halfW + 0.08);
      }
    }
  }

  // 6) Final strict EN 1176 verification audit (exact same rules as sports-scene3d.js)
  let overlaps = 0;
  let outOfBounds = 0;
  const activePlaced = placements.filter((p) => p && !p.underlay);
  for (let i = 0; i < activePlaced.length; i++) {
    const a = activePlaced[i];
    if (!obbInBounds(a.corners, halfL + 0.08, halfW + 0.08)) {
      a.outOfBounds = true;
      outOfBounds++;
    }
    for (let j = i + 1; j < activePlaced.length; j++) {
      if (obbOverlap(a.corners, activePlaced[j].corners, -0.04)) {
        overlaps++;
      }
    }
  }

  return {
    seed,
    plotL: L,
    plotW: W,
    placements,
    clusters,
    entrances,
    enStatus: {
      ok: overlaps === 0 && outOfBounds === 0,
      overlaps,
      outOfBounds,
      count: activePlaced.length
    }
  };
}

/* ── organic landscape geometry helpers (shared 2D + 3D parity) ───── */

export function catmullRom2D(pts, segmentsPerSpan = 10, closed = false) {
  const n = pts ? pts.length : 0;
  if (n < 2) return pts ? pts.slice() : [];
  if (n === 2) {
    const out = [];
    for (let i = 0; i <= segmentsPerSpan; i++) {
      const t = i / segmentsPerSpan;
      const p0 = pts[0], p1 = pts[1];
      const pt = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
      if (p0.length > 2) pt.push(p0[2] + (p1[2] - p0[2]) * t);
      out.push(pt);
    }
    return out;
  }
  const at = (i) => {
    if (closed) return pts[((i % n) + n) % n];
    return pts[Math.max(0, Math.min(n - 1, i))];
  };
  const spans = closed ? n : n - 1;
  const out = [];
  for (let i = 0; i < spans; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const steps = (i === spans - 1 && !closed) ? segmentsPerSpan : segmentsPerSpan - 1;
    for (let s = 0; s <= steps; s++) {
      const t = s / segmentsPerSpan;
      const t2 = t * t, t3 = t2 * t;
      const evalC = (idx) => 0.5 * (
        (2 * p1[idx]) +
        (-p0[idx] + p2[idx]) * t +
        (2 * p0[idx] - 5 * p1[idx] + 4 * p2[idx] - p3[idx]) * t2 +
        (-p0[idx] + 3 * p1[idx] - 3 * p2[idx] + p3[idx]) * t3
      );
      const res = [evalC(0), evalC(1)];
      if (p1.length > 2) res.push(Math.max(0.35, evalC(2)));
      out.push(res);
    }
  }
  return out;
}

export function convexHull2D(points) {
  if (!points || points.length < 3) return points ? points.slice() : [];
  const pts = points.slice().sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (let i = 0; i < pts.length; i++) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[i]) <= 0) lower.pop();
    lower.push(pts[i]);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[i]) <= 0) upper.pop();
    upper.push(pts[i]);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

export function chaikinSmooth(poly, iterations = 3) {
  if (!poly || poly.length < 3) return poly ? poly.slice() : [];
  let cur = poly;
  for (let it = 0; it < iterations; it++) {
    const next = [];
    const n = cur.length;
    for (let i = 0; i < n; i++) {
      const a = cur[i], b = cur[(i + 1) % n];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    cur = next;
  }
  return cur;
}

export function computeRoundedPlotContour(L, W, cornerR) {
  const halfL = L / 2, halfW = W / 2;
  const r = Math.min(cornerR != null ? cornerR : Math.min(L, W) * 0.14, halfL * 0.45, halfW * 0.45);
  const corners = [
    [halfL - r, -halfW + r, -HPI, 0],
    [halfL - r, halfW - r, 0, HPI],
    [-halfL + r, halfW - r, HPI, Math.PI],
    [-halfL + r, -halfW + r, Math.PI, TAU - HPI]
  ];
  const pts = [];
  const segs = 10;
  for (const [cx, cz, a0, a1] of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (a1 - a0) * (i / segs);
      pts.push([+(cx + Math.cos(a) * r).toFixed(3), +(cz + Math.sin(a) * r).toFixed(3)]);
    }
  }
  return pts;
}

/**
 * Clamp a 2D point strictly inside a rounded rectangle of size (L, W) and corner radius r.
 */
function clampToRoundedPlot(x, z, halfL, halfW, r) {
  let px = Math.max(-halfL, Math.min(halfL, x));
  let pz = Math.max(-halfW, Math.min(halfW, z));
  const ix = halfL - r, iz = halfW - r;
  if (Math.abs(px) > ix && Math.abs(pz) > iz) {
    const cx = Math.sign(px) * ix, cz = Math.sign(pz) * iz;
    const dx = px - cx, dz = pz - cz;
    const d = Math.hypot(dx, dz) || 1;
    if (d > r) {
      px = cx + (dx / d) * r;
      pz = cz + (dz / d) * r;
    }
  }
  return [px, pz];
}

const SURFACING_PALETTE = {
  play:    { color: '#c4ba9b', rimColor: '#91886d' }, // warm architectural stone-sand EPDM
  toddler: { color: '#d8cfa6', rimColor: '#a49a74' }, // soft bright sand-cork safety surfacing
  fitness: { color: '#6b8293', rimColor: '#4c5f6e' }, // crisp slate-blue athletic EPDM
  pinned:  { color: '#8ba0ad', rimColor: '#637582' }
};

/**
 * Build flowing organic safety-surfacing islands that smoothly envelope each
 * active equipment cluster's EN 1176 safety zones (zero hard rectangles!).
 */
export function computeOrganicSurfacingBlobs(placements, clusters, opts = {}) {
  const L = Math.max(4, Number(opts.L) || 60);
  const W = Math.max(4, Number(opts.W) || 40);
  const seed = Number.isFinite(opts.seed) ? (opts.seed >>> 0) : 1337;
  const rnd = mulberry32((seed ^ 0x6a09e667) >>> 0);
  const inset = Number.isFinite(opts.inset) ? opts.inset : 0.7;
  const halfL = Math.max(2, L / 2 - inset);
  const halfW = Math.max(2, W / 2 - inset);
  const cornerR = Math.min(halfL, halfW) * 0.22;

  const active = (placements || []).filter((p) => p && !p.underlay && p.group !== 'seating');
  if (!active.length) return [];

  // Bucket by clusterId (keep seating outside rubber safety surfacing)
  const buckets = new Map();
  for (const p of active) {
    const cid = p.clusterId || 'play';
    if (!buckets.has(cid)) buckets.set(cid, []);
    buckets.get(cid).push(p);
  }

  const blobs = [];
  for (const [cid, members] of buckets.entries()) {
    const samples = [];
    // Sample rounded corners + edge midpoints of every member's EN 1176 OBB
    // with an outward lip (+0.45m) so the organic contour strictly encloses every safety zone
    const lip = 0.45;
    for (const m of members) {
      const hw = (m.sw || 3) * 0.5 + lip;
      const hd = (m.sd || 3) * 0.5 + lip;
      const cs = obbCorners(m.x, m.z, hw, hd, m.rotY || 0);
      const rArc = 0.55;
      for (let i = 0; i < 4; i++) {
        const c = cs[i];
        const prev = cs[(i + 3) % 4];
        const next = cs[(i + 1) % 4];
        // Rounded arc sample points at each OBB corner
        const vx = c[0] - m.x, vz = c[1] - m.z;
        const baseA = Math.atan2(vz, vx);
        for (let k = -2; k <= 2; k++) {
          const a = baseA + k * 0.34;
          samples.push([c[0] + Math.cos(a) * rArc * 0.32, c[1] + Math.sin(a) * rArc * 0.32]);
        }
        // Subtle outward bulge along edge midpoints for a softer pebble silhouette
        const mx = (c[0] + next[0]) * 0.5, mz = (c[1] + next[1]) * 0.5;
        const ex = mx - m.x, ez = mz - m.z;
        const el = Math.hypot(ex, ez) || 1;
        const bulge = 0.32 + rnd() * 0.25;
        samples.push([mx + (ex / el) * bulge, mz + (ez / el) * bulge]);
        // Keep prev reference used cleanly
        if (prev) samples.push([c[0], c[1]]);
      }
    }

    const hull = convexHull2D(samples);
    if (hull.length < 3) continue;
    // Subdivide long straight hull spans with a gentle outward organic bulge before Chaikin smoothing
    let cxH = 0, czH = 0;
    for (const pt of hull) { cxH += pt[0]; czH += pt[1]; }
    cxH /= hull.length; czH /= hull.length;
    const subdiv = [];
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length];
      subdiv.push(a);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len > 3.2) {
        const steps = Math.min(4, Math.ceil(len / 3.0));
        const dx = b[0] - a[0], dz = b[1] - a[1];
        // Outward unit normal relative to hull centroid
        let nx = -dz / len, nz = dx / len;
        const mx0 = (a[0] + b[0]) * 0.5, mz0 = (a[1] + b[1]) * 0.5;
        if (nx * (mx0 - cxH) + nz * (mz0 - czH) < 0) { nx = -nx; nz = -nz; }
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const arch = Math.sin(t * Math.PI) * Math.min(0.85, len * 0.075);
          subdiv.push([a[0] + dx * t + nx * arch, a[1] + dz * t + nz * arch]);
        }
      }
    }
    const smooth = chaikinSmooth(subdiv, 4);

    let cx = 0, cz = 0;
    for (const pt of smooth) { cx += pt[0]; cz += pt[1]; }
    cx /= smooth.length;
    cz /= smooth.length;

    // Gentle outward-only organic wave modulation (never pinches inside EN 1176 zones)
    const phaseA = rnd() * TAU, phaseB = rnd() * TAU;
    const contour = [];
    let maxR = 2;
    for (let i = 0; i < smooth.length; i++) {
      const dx = smooth[i][0] - cx, dz = smooth[i][1] - cz;
      const dist = Math.hypot(dx, dz) || 1;
      const ang = Math.atan2(dz, dx);
      const wave = Math.max(0, 0.22 * Math.sin(ang * 2 + phaseA) + 0.14 * Math.cos(ang * 3 + phaseB));
      const rx = smooth[i][0] + (dx / dist) * wave;
      const rz = smooth[i][1] + (dz / dist) * wave;
      const clamped = clampToRoundedPlot(rx, rz, halfL, halfW, cornerR);
      contour.push([+clamped[0].toFixed(3), +clamped[1].toFixed(3)]);
      maxR = Math.max(maxR, Math.hypot(clamped[0] - cx, clamped[1] - cz));
    }

    const groupKey = cid === 'toddler' ? 'toddler' : (cid === 'fitness' ? 'fitness' : (cid === 'pinned' ? 'pinned' : 'play'));
    const pal = SURFACING_PALETTE[groupKey] || SURFACING_PALETTE.play;
    blobs.push({
      id: cid,
      group: groupKey,
      cx: +cx.toFixed(3),
      cz: +cz.toFixed(3),
      radius: +maxR.toFixed(3),
      color: pal.color,
      rimColor: pal.rimColor,
      contour
    });
  }
  return blobs;
}

/**
 * Natural kidney-shaped pond contour + slightly wider pebble bank contour.
 */
export function computeSoftPondContour(pond, seed = 1337) {
  if (!pond) return null;
  const rnd = mulberry32((seed ^ 0xbb67ae85) >>> 0);
  const rot = rnd() * TAU;
  const cosR = Math.cos(rot), sinR = Math.sin(rot);
  const rx = pond.r * (1.22 + rnd() * 0.18);
  const rz = pond.r * (0.82 + rnd() * 0.16);
  const pinch = 0.16 + rnd() * 0.12;
  const p2 = rnd() * TAU;
  const contour = [];
  const bankContour = [];
  const N = 28;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    // Kidney indentation on one side + gentle natural shoreline irregularity
    const indent = 1 - pinch * Math.exp(-Math.pow(Math.sin((a - 1.1) * 0.5), 2) * 5.0);
    const ripple = 1 + 0.06 * Math.sin(a * 3 + p2) + 0.035 * Math.cos(a * 5 - p2);
    const lx = Math.cos(a) * rx * indent * ripple;
    const lz = Math.sin(a) * rz * indent * ripple;
    const wx = pond.x + lx * cosR - lz * sinR;
    const wz = pond.z + lx * sinR + lz * cosR;
    contour.push([+wx.toFixed(3), +wz.toFixed(3)]);
    const bankScale = 1 + 0.55 / Math.max(1.5, pond.r);
    const bx = pond.x + lx * bankScale * cosR - lz * bankScale * sinR;
    const bz = pond.z + lx * bankScale * sinR + lz * bankScale * cosR;
    bankContour.push([+bx.toFixed(3), +bz.toFixed(3)]);
  }
  return { cx: pond.x, cz: pond.z, r: pond.r, contour, bankContour };
}

/**
 * Distance from point (x, z) to the closest segment of an array of ribbon paths.
 */
export function pointDistToPaths(x, z, paths) {
  if (!paths || !paths.length) return Infinity;
  let best = Infinity;
  for (let p = 0; p < paths.length; p++) {
    const pts = paths[p].points;
    if (!pts || pts.length < 2) continue;
    const closed = !!paths[p].closed;
    const count = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const l2 = dx * dx + dz * dz;
      const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)) : 0;
      const px = a[0] + dx * t, pz = a[1] + dz * t;
      const halfW = (a[2] != null && b[2] != null) ? (a[2] + (b[2] - a[2]) * t) : 1.1;
      const d = Math.hypot(x - px, z - pz) - halfW;
      if (d < best) best = d;
    }
  }
  return best;
}

/**
 * Generate organic, variable-width curved paths connecting park entrances,
 * meandering softly around the rounded rim, widening into natural meeting nodes
 * where paths intersect, and gently reaching each activity cluster without
 * slashing across equipment safety zones. Also emits 2-3 asymmetric organic
 * planting beds tucked naturally into path bends (replacing the 4-planter ring).
 */
export function computeCurvedPaths(L, W, layout, opts = {}) {
  const halfL = L / 2, halfW = W / 2;
  const seed = (layout && layout.seed) || (Number.isFinite(opts.seed) ? (opts.seed >>> 0) : 1337);
  const rnd = mulberry32((seed ^ 0x3c6ef372) >>> 0);
  const paved = !!opts.paved;
  const pond = opts.pond || null;
  const blobs = Array.isArray(opts.blobs) ? opts.blobs : [];
  const placements = (layout && layout.placements) ? layout.placements.filter((p) => p && !p.underlay) : [];
  const clusters = (layout && layout.clusters) ? layout.clusters : [];
  const entrances = (layout && layout.entrances && layout.entrances.length >= 2)
    ? layout.entrances
    : [{ x: (rnd() - 0.5) * L * 0.16, z: halfW, side: 'south' }, { x: (rnd() - 0.5) * L * 0.16, z: -halfW, side: 'north' }];

  const baseW = paved ? 2.5 : (L * W < 500 ? 1.5 : 1.9);
  const hw = baseW * 0.5;
  const rimInset = Math.max(2.0, Math.min(3.8, Math.min(L, W) * 0.085));
  const rx = halfL - rimInset;
  const rz = halfW - rimInset;

  // Exact signed distance to a polygon (negative inside, positive outside)
  const signedDistToPoly = (x, z, poly) => {
    if (!poly || poly.length < 3) return Infinity;
    let inside = false;
    let bestD2 = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
      if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-9) + xi)) inside = !inside;
      const dx = xj - xi, dz = zj - zi, l2 = dx * dx + dz * dz;
      const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - xi) * dx + (z - zi) * dz) / l2)) : 0;
      const px = xi + dx * t, pz = zi + dz * t;
      const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d2 < bestD2) bestD2 = d2;
    }
    return (inside ? -1 : 1) * Math.sqrt(bestD2);
  };
  const minDistToBlobs = (x, z) => {
    let best = Infinity;
    for (const b of blobs) {
      const d = b.contour ? signedDistToPoly(x, z, b.contour) : (Math.hypot(x - b.cx, z - b.cz) - b.radius);
      if (d < best) best = d;
    }
    return best;
  };

  // Push a path control point gently outside surfacing blobs & pond while staying inside plot
  const nudgeClear = (x, z, extra = 1.4, allowEdge = false) => {
    let px = x, pz = z;
    for (let pass = 0; pass < 5; pass++) {
      for (const b of blobs) {
        const sd = b.contour ? signedDistToPoly(px, pz, b.contour) : (Math.hypot(px - b.cx, pz - b.cz) - b.radius);
        if (sd < extra) {
          const dx = px - b.cx, dz = pz - b.cz;
          const d = Math.hypot(dx, dz) || 0.01;
          const push = (extra - sd) + 0.35;
          px += (dx / d) * push;
          pz += (dz / d) * push;
        }
      }
      if (pond) {
        const dx = px - pond.x, dz = pz - pond.z;
        const d = Math.hypot(dx, dz) || 0.01;
        const need = pond.r * 1.32 + extra;
        if (d < need) {
          px = pond.x + (dx / d) * need;
          pz = pond.z + (dz / d) * need;
        }
      }
      if (!allowEdge) {
        const c = clampToRoundedPlot(px, pz, halfL - 1.7, halfW - 1.7, Math.min(halfL, halfW) * 0.24);
        px = c[0]; pz = c[1];
      }
    }
    return [px, pz];
  };

  // 1) Meandering perimeter promenade loop (rounded corners + organic drift + wider arrival pockets)
  const entS = entrances[0], entN = entrances[1];
  const loopCtrl = [];
  const N = 12;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    // Superellipse exponent gives soft architectural rounded corners, NOT a sharp box
    const ca = Math.cos(a), sa = Math.sin(a);
    const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.72) * rx;
    const sz = Math.sign(sa) * Math.pow(Math.abs(sa), 0.72) * rz;
    const wave = (rnd() - 0.5) * Math.min(2.0, Math.min(L, W) * 0.045);
    const [nx, nz] = nudgeClear(sx + ca * wave, sz + sa * wave, 0.9, false);
    // Slightly wider near north/south arrival zones
    const nearArrival = Math.min(Math.hypot(nx - entS.x, nz - entS.z), Math.hypot(nx - entN.x, nz - entN.z));
    const wMod = nearArrival < 8 ? 1.32 : (0.92 + rnd() * 0.22);
    loopCtrl.push([nx, nz, hw * wMod]);
  }
  const loopPoints = catmullRom2D(loopCtrl, 7, true);
  const paths = [{ id: 'promenade', closed: true, points: loopPoints }];

  // 2) Flowing S-curve spine connecting South entrance -> gathering node -> North entrance
  // Pick a gathering plaza node strictly OUTSIDE every safety-surfacing island & pond
  const plazaR = hw * 2.05;
  const nodeCands = [];
  if (clusters.length >= 2) {
    nodeCands.push([(clusters[0].cx + clusters[1].cx) * 0.5, (clusters[0].cz + clusters[1].cz) * 0.5]);
  }
  // Sample points along the promenade and open corridors between entrance and interior
  for (let i = 0; i < loopPoints.length; i += Math.max(1, Math.floor(loopPoints.length / 16))) {
    const lp = loopPoints[i];
    nodeCands.push([lp[0], lp[1]]);
    nodeCands.push([lp[0] * 0.62, lp[1] * 0.62]);
  }
  for (let gx = -2; gx <= 2; gx++) {
    for (let gz = -1; gz <= 1; gz++) {
      nodeCands.push([gx * halfL * 0.34, gz * halfW * 0.42]);
    }
  }
  let nodeX = entS.x * 0.5, nodeZ = rz * 0.82;
  let bestNodeScore = -1e9;
  const idealX = (entS.x + entN.x) * 0.5 + (rnd() - 0.5) * L * 0.16;
  const idealZ = (rnd() - 0.5) * W * 0.25;
  for (const [cx0, cz0] of nodeCands) {
    const [cx, cz] = clampToRoundedPlot(cx0, cz0, halfL - plazaR - 1.2, halfW - plazaR - 1.2, Math.min(halfL, halfW) * 0.22);
    const dBlob = minDistToBlobs(cx, cz);
    const dPond = pond ? (Math.hypot(cx - pond.x, cz - pond.z) - pond.r * 1.32) : 99;
    if (dBlob < plazaR + 0.7 || dPond < plazaR + 0.8) continue;
    const distIdeal = Math.hypot(cx - idealX, cz - idealZ);
    const score = Math.min(dBlob, 6) * 1.5 - distIdeal * 0.35 + (rnd() - 0.5) * 0.4;
    if (score > bestNodeScore) { bestNodeScore = score; nodeX = cx; nodeZ = cz; }
  }
  const hasClearNode = bestNodeScore > -1e8;

  // Mid-waypoints between entrances and gathering node, nudged strictly clear of safety pads
  const sBend = (nodeX >= 0 ? 1 : -1) * Math.min(5.0, L * 0.085);
  const [m1x, m1z] = nudgeClear((entS.x + nodeX) * 0.5 + sBend * 0.6, (rz + nodeZ) * 0.5, hw + 0.9, false);
  const [m2x, m2z] = nudgeClear((entN.x + nodeX) * 0.5 - sBend * 0.4, (-rz + nodeZ) * 0.5, hw + 0.9, false);

  const spineCtrl = [
    [entS.x, halfW + 0.4, hw * 1.42],
    [entS.x + sBend * 0.2, rz, hw * 1.26],
    [m1x, m1z, hw * 1.0],
    [nodeX, nodeZ, hw * (hasClearNode ? 1.65 : 1.15)], // widens organically where paths meet
    [m2x, m2z, hw * 1.0],
    [entN.x - sBend * 0.2, -rz, hw * 1.24],
    [entN.x, -halfW - 0.4, hw * 1.38]
  ];
  // Only add interior spine if midpoints don't slice deep through a safety pad; otherwise connect entrances cleanly into promenade
  const spineClear = minDistToBlobs(m1x, m1z) > 0.2 && minDistToBlobs(m2x, m2z) > 0.2 && minDistToBlobs(nodeX, nodeZ) > 0.4;
  if (spineClear) {
    paths.push({ id: 'spine', closed: false, points: catmullRom2D(spineCtrl, 9, false) });
  } else {
    paths.push({ id: 'entry_s', closed: false, points: catmullRom2D([[entS.x, halfW + 0.4, hw * 1.45], [entS.x, rz, hw * 1.35]], 5, false) });
    paths.push({ id: 'entry_n', closed: false, points: catmullRom2D([[entN.x, -halfW - 0.4, hw * 1.42], [entN.x, -rz, hw * 1.32]], 5, false) });
  }

  // 3) Soft curved spurs connecting the gathering node to each surfacing island's rim
  blobs.forEach((b, bi) => {
    const dx = b.cx - nodeX, dz = b.cz - nodeZ;
    const dist = Math.hypot(dx, dz) || 1;
    if (!hasClearNode || dist < b.radius + 1.4) return;
    // Find actual closest point on blob contour to the gathering node so spur meets the exact kerb!
    let tx = nodeX + (dx / dist) * Math.max(0.8, dist - b.radius);
    let tz = nodeZ + (dz / dist) * Math.max(0.8, dist - b.radius);
    if (b.contour && b.contour.length >= 3) {
      let bestD2 = Infinity;
      for (const pt of b.contour) {
        const d2 = (pt[0] - nodeX) * (pt[0] - nodeX) + (pt[1] - nodeZ) * (pt[1] - nodeZ);
        if (d2 < bestD2) { bestD2 = d2; tx = pt[0]; tz = pt[1]; }
      }
    }
    const segLen = Math.hypot(tx - nodeX, tz - nodeZ);
    if (segLen < 1.2) return;
    const perpX = -(tz - nodeZ) / segLen, perpZ = (tx - nodeX) / segLen;
    const bend = (bi % 2 === 0 ? 1 : -1) * Math.min(2.0, segLen * 0.18);
    const midX = (nodeX + tx) * 0.5 + perpX * bend;
    const midZ = (nodeZ + tz) * 0.5 + perpZ * bend;
    const spurPts = catmullRom2D([
      [nodeX, nodeZ, hw * 1.2],
      [midX, midZ, hw * 0.82],
      [tx, tz, hw * 1.1]
    ], 8, false);
    paths.push({ id: 'spur_' + b.id, closed: false, points: spurPts });
  });

  // 4) Soft organic gathering plaza contour around the main node (only when strictly clear of blobs)
  const plazaContour = [];
  if (hasClearNode) {
    const pRot = rnd() * TAU;
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU;
      const rad = plazaR * (0.92 + 0.14 * Math.sin(a * 2 + pRot) + 0.06 * Math.cos(a * 3 - pRot));
      plazaContour.push([+(nodeX + Math.cos(a) * rad).toFixed(3), +(nodeZ + Math.sin(a) * rad).toFixed(3)]);
    }
  }

  // 5) 2–3 asymmetric organic planting beds nestled near path bends (NOT a 4-planter ring!)
  const beds = [];
  const bedColors = ['#d96b78', '#e5b857', '#a687c9', '#df8855'];
  const bedCount = L * W >= 900 ? 3 : 2;
  const bedAnchors = [
    [nodeX + (rnd() < 0.5 ? 1 : -1) * (plazaR + 2.0), nodeZ + (rnd() - 0.5) * 3.5],
    [entS.x + (rnd() < 0.5 ? 4.2 : -4.2), rz - 2.4],
    pond ? [pond.x + (pond.x < 0 ? pond.r + 2.6 : -(pond.r + 2.6)), pond.z - 1.2] : [entN.x + (rnd() < 0.5 ? 4.0 : -4.0), -rz + 2.4]
  ];
  for (let bi = 0; bi < bedAnchors.length && beds.length < bedCount; bi++) {
    let [bx, bz] = bedAnchors[bi];
    [bx, bz] = clampToRoundedPlot(bx, bz, halfL - 2.8, halfW - 2.8, Math.min(halfL, halfW) * 0.22);
    // Ensure bed stays clear of all paths, equipment safety zones, and pond
    if (pointDistToPaths(bx, bz, paths) < 1.35) continue;
    if (pond && Math.hypot(bx - pond.x, bz - pond.z) < pond.r * 1.35 + 1.4) continue;
    let hitsEq = false;
    const probe = obbCorners(bx, bz, 1.6, 1.3, 0);
    for (const m of placements) {
      if (obbOverlap(probe, m.corners, 0.4)) { hitsEq = true; break; }
    }
    if (hitsEq) continue;
    const bRot = rnd() * TAU;
    const brx = 1.55 + rnd() * 0.75, brz = 0.95 + rnd() * 0.45;
    const contour = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU;
      const wv = 1 + 0.12 * Math.sin(a * 2 + bi) - 0.08 * Math.cos(a * 3);
      const lx = Math.cos(a) * brx * wv, lz = Math.sin(a) * brz * wv;
      contour.push([
        +(bx + lx * Math.cos(bRot) - lz * Math.sin(bRot)).toFixed(3),
        +(bz + lx * Math.sin(bRot) + lz * Math.cos(bRot)).toFixed(3)
      ]);
    }
    beds.push({
      id: 'bed_' + bi,
      cx: +bx.toFixed(3),
      cz: +bz.toFixed(3),
      color: bedColors[(bi + Math.floor(rnd() * 4)) % bedColors.length],
      contour
    });
  }

  return {
    paths,
    node: { x: +nodeX.toFixed(3), z: +nodeZ.toFixed(3), r: +plazaR.toFixed(3), contour: plazaContour },
    beds
  };
}

/* ── global bridge for classic scripts (plan.js, composer.js, sports.js) ── */

const API = {
  mulberry32,
  fnv1a32,
  derivePlanSeed,
  parseZoneArea,
  en1176ZoneDims,
  obbCorners,
  obbOverlap,
  obbInBounds,
  classifyActivityGroup,
  computeNaturalLayout,
  catmullRom2D,
  convexHull2D,
  chaikinSmooth,
  computeRoundedPlotContour,
  computeOrganicSurfacingBlobs,
  computeSoftPondContour,
  pointDistToPaths,
  computeCurvedPaths
};

if (typeof globalThis !== 'undefined') {
  globalThis.ICNaturalLayout = API;
}
if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
  window.dispatchEvent(new CustomEvent('natural-layout:ready', { detail: API }));
}

export default API;
