/* ═══════════════════════════════════════════════════════════════════
   sports-scene-model.js — PURE MODEL LAYER (no three.js, no DOM, no I/O).
   Plain ES module, importable in node for acceptance tests.

   buildSceneModel(config, specs) → deterministic array of scene objects.

   SCENE CONVENTION (fixed — do not change):
     · units = metres
     · field centred at origin; ground plane is y=0
     · X runs along the field LENGTH (east), Z along the WIDTH (south), Y up
     · every scene object is one of:
         plane     {type:'plane',    pos:[x,y,z] centre,          size:[sx,sz]}
         box       {type:'box',      pos:[x,y,z] centre of BASE,  size:[sx,sy,sz]}
         cylinder  {type:'cylinder', pos = base centre when dir 'y' (default),
                                     pos = centre when dir 'x'|'z',
                                     radius, height, dir}
         torus     {type:'torus',    pos:[x,y,z] centre, radius, tube, flat:true}
         line      {type:'line',     points:[[x,y,z],[x,y,z]], width} — flat strip
         arc       {type:'arc',      pos:[x,y,z] centre, radius, width,
                                     a0, a1} — arc point = (x + r·cos a, y, z + r·sin a)
         net-panel {type:'net-panel', pos:[x,yBase,z] centre of base edge,
                                     axis:'x'|'z' (panel runs along that axis),
                                     size:[len,h]}
         text      {type:'text',     pos:[x,y,z], text, size (line height, m)}
         billboard {type:'billboard', pos:[x,y,z] base centre, size:[w,h],
                    img:'img/p/<file>.webp'} — upright photo panel
                    (renderer swaps geometry width to h*photoAspect on load;
                    meta.fp {w,d,h} keeps the real footprint for base/fallback;
                    imgT:null when no secondary image is available
                    exists — renderer may then upgrade the panel to a sprite
                    impostor; sprite-ness is a renderer decision)
     · optional fields on any object: color '#rrggbb', opacity, rotY, tiltX,
       tiltZ, material
       {surface texture descriptor}, meta {kind, ...}
   meta.kind vocabulary: field, field-zone, apron, marking, goal, net, hoop,
     station, fence, fence-post, gate, gallery-net, roof, pole, bench, stands,
     equipment, halo, dim-line.
   Equipment descriptors may carry pin:[x,z,rotY,elev,tiltX,tiltZ] — user-locked position (scene
     coords, metres, field centre origin). Pinned units are placed exactly at
     (x,z) instead of the first-fit/workout slot; positions outside the field
     are placed verbatim. A pinned entry with qty>1 anchors its FIRST unit at
     (x,z); the rest trail at +(fp.w+1) m along X. Emitted equipment objects
     carry meta.pinned:true so the renderer can flag user-locked units.
   ═══════════════════════════════════════════════════════════════════ */

import { SCENE_SPECS } from './sports-scene-specs.js?v=20261221p15';
import {
  computeNaturalLayout, derivePlanSeed, obbCorners, obbOverlap,
  computeRoundedPlotContour, computeOrganicSurfacingBlobs,
  computeSoftPondContour, computeCurvedPaths, pointDistToPaths
} from './natural-layout.js?v=20261221p15';

const TAU = Math.PI * 2;
const HPI = Math.PI / 2;
const MARK_Y = 0.02;              // marking strip base height above surface

/* ── small numeric helpers ─────────────────────────────────────────── */
const num = (v, fb) => { const n = typeof v === 'string' ? parseFloat(String(v).replace(',', '.')) : +v; return Number.isFinite(n) ? n : fb; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEFAULT_HEIGHT_M = Object.freeze({
  multiplay: 3.2, swings: 2.4, springers: 0.9, climbers: 2.6, rope: 3.0,
  parkour: 1.6, walls: 2.4, slides: 2.2, carousels: 1.0, playhouses: 2.2,
  shelters: 2.8, fitness: 2.2, street: 2.6, trampoline: 0.4, sandboxes: 0.4,
  balance: 0.6, thematic: 1.6, figures: 1.4, interactive: 1.6, water: 1.2,
  info: 2.0, benches: 0.85, tables: 0.75, picnic: 0.75, planters: 0.6,
  bins: 1.0, bike: 0.8, bollards: 1.0, lamps: 4.5, fences: 1.2
});

/* "101 x 75 x 167 cm" / "85х63х174 см" → {w:1.01, d:0.75, h:1.67} metres.
   The unit is decided once for the whole string; strings without 2 usable
   numbers → null (caller skips the footprint). */
export function parseFootprint(dims, purp) {
  const raw = String(dims == null ? '' : dims);
  const m = raw.replace(/,/g, '.').match(/\d+(?:\.\d+)?/g);
  if (!m || m.length < 2) return null;
  const values = m.slice(0, 3).map((v) => parseFloat(v));
  let scale = 1;
  if (/\bmm\b|мм/i.test(raw)) scale = 0.001;
  else if (/\bcm\b|см/i.test(raw)) scale = 0.01;
  else if (values.some((v) => v > 25)) scale = 0.01;
  const [a, b, c = 0] = values.map((v) => v * scale);
  if (!(a > 0.05 && b > 0.05)) return null;
  if (c > 0.05) return { w: a, d: b, h: c, hSource: 'observed' };
  return { w: a, d: b, h: DEFAULT_HEIGHT_M[purp] || 1.5, hDefault: true };
}

/* "12,1 m2" → 12.1 | null */
export function parseZone(zone) {
  const m = String(zone == null ? '' : zone).replace(/,/g, '.').match(/\d+(?:\.\d+)?/);
  if (!m) return null;
  const v = parseFloat(m[0]);
  return v > 0 ? v : null;
}

const fmtM = (v) => String(Math.round(v * 100) / 100) + ' m';

/* descriptor pin → [x,z,rotY,elev,tiltX,tiltZ] (scene metres) | null; coords must be finite */
function pinOf(it) {
  const p = it && it.pin;
  if (!Array.isArray(p) || p.length < 2) return null;
  const x = num(p[0], NaN), z = num(p[1], NaN);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const rotY = p.length > 2 && Number.isFinite(num(p[2], NaN)) ? num(p[2], 0) : null;
  const elev = p.length > 3 && Number.isFinite(num(p[3], NaN)) ? num(p[3], 0) : null;
  const tiltX = p.length > 4 && Number.isFinite(num(p[4], NaN)) ? num(p[4], 0) : null;
  const tiltZ = p.length > 5 && Number.isFinite(num(p[5], NaN)) ? num(p[5], 0) : null;
  const res = [x, z];
  if (rotY != null) res[2] = rotY;
  if (elev != null) res[3] = elev;
  if (tiltX != null) res[4] = tiltX;
  if (tiltZ != null) res[5] = tiltZ;
  return res;
}

/* ── generic marking emitters ──────────────────────────────────────── */
function mLine(out, mark, x0, z0, x1, z1, w, color, y) {
  out.push({ type: 'line', points: [[x0, y, z0], [x1, y, z1]], width: w, color, meta: { kind: 'marking', mark } });
}
function mArc(out, mark, x, z, r, a0, a1, w, color, y) {
  if (!(r > 0) || !(a1 > a0)) return;
  out.push({ type: 'arc', pos: [x, y, z], radius: r, width: w, a0, a1, color, meta: { kind: 'marking', mark } });
}
function mSpot(out, mark, x, z, r, color, y) {
  out.push({ type: 'cylinder', pos: [x, y, z], radius: r, height: 0.02, color, meta: { kind: 'marking', mark } });
}
function mRect(out, mark, L, W, w, color, y) {
  const hx = L / 2, hz = W / 2;
  mLine(out, mark, -hx, -hz, hx, -hz, w, color, y);
  mLine(out, mark, hx, -hz, hx, hz, w, color, y);
  mLine(out, mark, hx, hz, -hx, hz, w, color, y);
  mLine(out, mark, -hx, hz, -hx, -hz, w, color, y);
}
/* three-sided box opening toward the field centre from end s (−1 west / +1 east) */
function mEndBox(out, mark, s, L, d, halfW, w, color, y) {
  const gx = s * L / 2, xi = gx - s * d;
  mLine(out, mark, gx, -halfW, xi, -halfW, w, color, y);
  mLine(out, mark, gx, halfW, xi, halfW, w, color, y);
  mLine(out, mark, xi, -halfW, xi, halfW, w, color, y);
}
/* arc centred on (cx, 0), symmetrical about the inward direction of end s */
function mEndArc(out, mark, s, cx, r, alpha, w, color, y) {
  const base = s < 0 ? 0 : Math.PI;
  mArc(out, mark, cx, 0, r, base - alpha, base + alpha, w, color, y);
}

/* ── per-sport marking builders (numbers come from specs) ──────────── */

function footballMarks(sp, L, W, color, y, out, equip) {
  const lw = sp.lineW || 0.1;
  mRect(out, 'perimeter', L, W, lw, color, y);
  mLine(out, 'midline', 0, -W / 2, 0, W / 2, lw, color, y);
  if (sp.centerR) {
    mArc(out, 'center-circle', 0, 0, sp.centerR, 0, TAU, lw, color, y);
    mSpot(out, 'center-spot', 0, 0, Math.max(0.09, lw * 1.2), color, y);
  }
  if (sp.cornerR) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const base = Math.atan2(-sz, -sx);
      mArc(out, 'corner-arc', sx * L / 2, sz * W / 2, sp.cornerR, base - HPI / 2, base + HPI / 2, lw, color, y);
    }
  }
  const e = sp.end || {};
  for (const s of [-1, 1]) {
    const gx = s * L / 2, inward = -s;
    if (e.style === 'boxes') {
      if (e.goalArea) mEndBox(out, 'goal-area', s, L, e.goalArea.d, e.goalArea.w / 2, lw, color, y);
      if (e.penalty) {
        mEndBox(out, 'penalty-area', s, L, e.penalty.d, e.penalty.w / 2, lw, color, y);
        const sx = gx + inward * e.penalty.spot;
        mSpot(out, 'penalty-spot', sx, 0, Math.max(0.09, lw * 1.1), color, y);
        if (e.penalty.arcR > (e.penalty.d - e.penalty.spot)) {
          const alpha = Math.acos(clamp((e.penalty.d - e.penalty.spot) / e.penalty.arcR, -1, 1));
          mEndArc(out, 'penalty-arc', s, sx, e.penalty.arcR, alpha, lw, color, y);
        }
      }
    } else if (e.style === 'quarters' && sp.goal) {
      /* futsal: quarter circles r centred on each post (outer side, endpoint
         on the goal line r metres out) + straight segment at r depth,
         penalty spot at spotA, optional second spot at spotB */
      const gw2 = sp.goal.w / 2, r = e.r || 6;
      for (const s2 of [-1, 1]) {
        const zc = s2 * gw2;
        const aMid = s < 0 ? 0 : Math.PI;
        const aLine = aMid + (s < 0 ? s2 : -s2) * HPI;
        mArc(out, 'penalty-arc', gx, zc, r, Math.min(aLine, aMid), Math.max(aLine, aMid), lw, color, y);
      }
      mLine(out, 'penalty-line', gx + inward * r, -gw2, gx + inward * r, gw2, lw, color, y);
      if (e.spotA) mSpot(out, 'penalty-spot', gx + inward * e.spotA, 0, Math.max(0.09, lw * 1.1), color, y);
      if (e.spotB) mSpot(out, 'second-spot', gx + inward * e.spotB, 0, Math.max(0.09, lw * 1.1), color, y);
    }
  }
  if (sp.goal && equip) for (const s of [-1, 1]) equip.push({ kind: 'goal', s, gx: s * L / 2, w: sp.goal.w, h: sp.goal.h, depth: sp.goal.depth, r: sp.goal.r });
}

function basketballMarks(sp, L, W, color, y, out, equip) {
  const lw = sp.lineW || 0.05;
  mRect(out, 'perimeter', L, W, lw, color, y);
  mLine(out, 'midline', 0, -W / 2, 0, W / 2, lw, color, y);
  if (sp.centerR) mArc(out, 'center-circle', 0, 0, sp.centerR, 0, TAU, lw, color, y);
  const t3 = sp.three;
  for (const s of [-1, 1]) {
    const gx = s * L / 2, inward = -s;
    const k = sp.key;
    if (k) {
      mLine(out, 'key', gx, -k.halfW, gx + inward * k.depth, -k.halfW, lw, color, y);
      mLine(out, 'key', gx, k.halfW, gx + inward * k.depth, k.halfW, lw, color, y);
      mLine(out, 'key', gx + inward * k.depth, -k.halfW, gx + inward * k.depth, k.halfW, lw, color, y);
      if (k.ftR) mEndArc(out, 'freethrow-arc', s, gx + inward * k.depth, k.ftR, HPI, lw, color, y);
    }
    if (t3) {
      const zs = W / 2 - t3.inset;
      mLine(out, 'three-line', gx, -zs, gx + inward * t3.straight, -zs, lw, color, y);
      mLine(out, 'three-line', gx, zs, gx + inward * t3.straight, zs, lw, color, y);
      const xc = gx + inward * t3.anchor;
      const alpha = Math.acos(clamp((t3.straight - t3.anchor) / t3.r, -1, 1));
      mEndArc(out, 'three-arc', s, xc, t3.r, alpha, lw, color, y);
      if (sp.chargeR) mEndArc(out, 'charge-arc', s, xc, sp.chargeR, HPI, lw, color, y);
    }
  }
  if (sp.hoop && equip) for (const s of [-1, 1]) equip.push({ kind: 'hoop', s, hoop: sp.hoop, L });
}

function volleyballMarks(sp, L, W, color, y, out) {
  const lw = sp.lineW || 0.05;
  mRect(out, 'perimeter', L, W, lw, color, y);
  mLine(out, 'net-line', 0, -W / 2, 0, W / 2, lw, color, y);
  if (sp.attackD) {
    mLine(out, 'attack-line', -sp.attackD, -W / 2, -sp.attackD, W / 2, lw, color, y);
    mLine(out, 'attack-line', sp.attackD, -W / 2, sp.attackD, W / 2, lw, color, y);
  }
}

function tennisMarks(sp, L, W, color, y, out) {
  const lw = sp.lineW || 0.1;
  mRect(out, 'perimeter', L, W, lw, color, y);                 // doubles court
  const zs = W / 2 - sp.singlesInset;                          // singles sidelines (1.37 m inset)
  mLine(out, 'singles', -L / 2, -zs, L / 2, -zs, lw, color, y);
  mLine(out, 'singles', -L / 2, zs, L / 2, zs, lw, color, y);
  mLine(out, 'service', -sp.serviceD, -zs, -sp.serviceD, zs, lw, color, y);
  mLine(out, 'service', sp.serviceD, -zs, sp.serviceD, zs, lw, color, y);
  mLine(out, 'center-service', -sp.serviceD, 0, sp.serviceD, 0, lw, color, y);
  for (const s of [-1, 1]) mLine(out, 'center-mark', s * L / 2, 0, s * (L / 2) + s * -0.1, 0, lw, color, y);
}

/* ── equipment materialisers (descriptors → primitive objects) ─────── */

function goalObjects(out, d, colors) {
  const { s, gx, w, h } = d, dep = d.depth || 0.8, r = d.r || 0.06;
  const meta = { kind: 'goal', side: s, w, h };
  for (const z of [-w / 2, w / 2]) {
    out.push({ type: 'cylinder', pos: [gx, 0, z], radius: r, height: h, color: colors.goalFrame, meta: { ...meta, part: 'post' } });
  }
  out.push({ type: 'cylinder', pos: [gx, h, 0], radius: r, height: w, dir: 'z', color: colors.goalFrame, meta: { ...meta, part: 'bar' } });
  /* net volume (back + sides), low-opacity panels read as netting */
  out.push({ type: 'net-panel', pos: [gx + s * dep, 0, 0], axis: 'z', size: [w, h], color: colors.net, opacity: 0.32, meta: { ...meta, part: 'net' } });
  for (const z of [-w / 2, w / 2]) {
    out.push({ type: 'net-panel', pos: [gx + s * dep / 2, 0, z], axis: 'x', size: [dep, h * 0.75], color: colors.net, opacity: 0.22, meta: { ...meta, part: 'net' } });
  }
}

function hoopObjects(out, d, colors) {
  const s = d.s, p = d.hoop, L = d.L;
  const unit = s < 0 ? 0 : 1;
  const meta = { kind: 'hoop', unit };
  const poleX = s * (L / 2 + p.poleOff);
  const poleH = p.boardBottom + p.boardH + 0.1;
  out.push({ type: 'box', pos: [poleX, 0, 0], size: [p.pole, poleH, p.pole], color: colors.steelDark, meta: { ...meta, part: 'pole' } });
  const boardCX = s * (L / 2 - p.boardFaceOff - p.boardThick / 2);
  const armLen = Math.abs(poleX - s * p.pole / 2 - (boardCX + s * p.boardThick / 2));
  const armCX = (poleX - s * p.pole / 2 + boardCX + s * p.boardThick / 2) / 2;
  out.push({ type: 'box', pos: [armCX, poleH - 0.42, 0], size: [armLen, 0.12, 0.12], color: colors.steelDark, meta: { ...meta, part: 'arm' } });
  out.push({ type: 'box', pos: [boardCX, p.boardBottom, 0], size: [p.boardThick, p.boardH, p.boardW], color: '#f2f5f7', meta: { ...meta, part: 'board' } });
  const rimX = s * (L / 2 - p.boardFaceOff - p.boardThick - 0.381 + p.rimR);
  out.push({ type: 'torus', pos: [rimX, p.rimH, 0], radius: p.rimR, tube: 0.02, flat: true, color: '#e6702c', meta: { ...meta, part: 'rim', rimH: p.rimH } });
  out.push({ type: 'cylinder', pos: [rimX, p.rimH - 0.4, 0], radius: p.rimR - 0.02, height: 0.38, color: colors.net, opacity: 0.35, meta: { ...meta, part: 'net' } });
}

function tennisNetObjects(out, sp, W, colors) {
  const n = sp.net;
  const zPost = W / 2 + n.postOut, len = zPost * 2;
  for (const z of [-zPost, zPost]) {
    out.push({ type: 'cylinder', pos: [0, 0, z], radius: n.postR, height: n.hEnd, color: '#3a4350', meta: { kind: 'net', part: 'post' } });
  }
  out.push({ type: 'net-panel', pos: [0, 0, 0], axis: 'z', size: [len, n.hEnd], color: colors.net, opacity: 0.5, meta: { kind: 'net', part: 'net', hEnd: n.hEnd, hMid: n.hMid } });
  out.push({ type: 'box', pos: [0, n.hEnd - 0.05, 0], size: [0.05, 0.05, len], color: '#ffffff', meta: { kind: 'net', part: 'tape' } });
}

function volleyballNetObjects(out, sp, W, colors) {
  const n = sp.net;
  const len = W + n.postOut * 2, postH = n.h + 0.1;
  for (const z of [-len / 2, len / 2]) {
    out.push({ type: 'cylinder', pos: [0, 0, z], radius: n.postR, height: postH, color: colors.steelDark, meta: { kind: 'net', part: 'post' } });
  }
  out.push({ type: 'net-panel', pos: [0, n.h - n.clearH, 0], axis: 'z', size: [len, n.clearH], color: colors.net, opacity: 0.5, meta: { kind: 'net', part: 'net', hTop: n.h } });
  for (const z of [-W / 2, W / 2]) {
    out.push({ type: 'cylinder', pos: [0, n.h, z], radius: 0.01, height: n.antenna, color: '#d94545', meta: { kind: 'net', part: 'antenna' } });
  }
}

/* ── site context: fencing, roof, poles, benches, stands, equipment ── */

function fenceObjects(out, cfg, L, W, specs) {
  const site = specs.site, colors = specs.colors;
  const fc = (cfg && cfg.fencing) || {};
  const h = num(fc.height, 0);
  const opts = Array.isArray(fc.options) ? fc.options : [];
  const mg = site.fenceGap, Fx = L / 2 + mg, Fz = W / 2 + mg;
  if (h > 0) {
    const gates = Math.max(0, Math.round(num(fc.gates, 0)));
    const gw = site.gateWidth;
    const postCol = opts.includes('galvanized') ? colors.fencePostGalv : colors.fencePost;
    /* long edges first for gates: S(z=-Fz), N(z=+Fz) */
    const edges = [
      { id: 'S', axis: 'x', c: -Fz, a: -Fx, b: Fx, long: true },
      { id: 'N', axis: 'x', c: Fz, a: -Fx, b: Fx, long: true },
      { id: 'E', axis: 'z', c: Fx, a: -Fz, b: Fz, long: false },
      { id: 'W', axis: 'z', c: -Fx, a: -Fz, b: Fz, long: false }
    ];
    /* gates distributed on the two long edges: S gets the odd one */
    const perEdge = new Map();
    const longs = edges.filter(e => e.long);
    longs.forEach((e, i) => {
      perEdge.set(e.id, Math.floor(gates / 2) + (i === 0 && gates % 2 === 1 ? 1 : 0));
    });
    const seenPost = new Set();
    for (const e of edges) {
      const len = e.b - e.a;
      const k = perEdge.get(e.id) || 0;
      const spans = [];
      for (let i = 0; i < k; i++) {
        const c = e.a + (i + 1) * len / (k + 1);
        spans.push([c - gw / 2, c + gw / 2]);
      }
      /* posts every ~2.5 m skipping gate spans, corners deduped */
      const nBays = Math.max(1, Math.round(len / site.postSpacing));
      for (let i = 0; i <= nBays; i++) {
        const p = e.a + i * len / nBays;
        if (spans.some(([g0, g1]) => p > g0 - 0.09 && p < g1 + 0.09)) continue;
        const x = e.axis === 'x' ? p : e.c, z = e.axis === 'x' ? e.c : p;
        const key = x.toFixed(3) + '|' + z.toFixed(3);
        if (seenPost.has(key)) continue;
        seenPost.add(key);
        out.push({ type: 'cylinder', pos: [x, 0, z], radius: site.postRadius, height: h, color: postCol, meta: { kind: 'fence-post', height: h, edge: e.id } });
      }
      /* gate frame posts + header bar */
      for (const [g0, g1] of spans) {
        for (const p of [g0, g1]) {
          const x = e.axis === 'x' ? p : e.c, z = e.axis === 'x' ? e.c : p;
          out.push({ type: 'cylinder', pos: [x, 0, z], radius: site.gatePostRadius, height: h, color: colors.gateFrame, meta: { kind: 'gate', part: 'post', height: h, edge: e.id } });
        }
        const cx = (g0 + g1) / 2;
        const px = e.axis === 'x' ? cx : e.c, pz = e.axis === 'x' ? e.c : cx;
        out.push({ type: 'cylinder', pos: [px, h + 0.03, pz], radius: 0.03, height: gw + 0.12, dir: e.axis, color: colors.gateFrame, meta: { kind: 'gate', part: 'header', edge: e.id } });
      }
      /* mesh panel runs between gate gaps */
      let cur = e.a;
      const runs = [];
      for (const [g0, g1] of spans) { if (g0 > cur) runs.push([cur, g0]); cur = g1; }
      if (cur < e.b) runs.push([cur, e.b]);
      for (const [p, q] of runs) {
        if (q - p < 0.2) continue;
        const mid = (p + q) / 2;
        const px = e.axis === 'x' ? mid : e.c, pz = e.axis === 'x' ? e.c : mid;
        out.push({ type: 'net-panel', pos: [px, 0, pz], axis: e.axis, size: [q - p, h], color: '#ccd6e2', opacity: 0.62, meta: { kind: 'fence', height: h, edge: e.id } });
        if (opts.includes('gallery_protective_net')) {
          out.push({ type: 'net-panel', pos: [px, h, pz], axis: e.axis, size: [q - p, site.netRise], color: '#eef2f6', opacity: 0.28, meta: { kind: 'gallery-net', height: site.netRise, edge: e.id } });
        }
      }
    }
  }
  if (opts.includes('roof')) {
    const roofH = h > 0 ? h + 0.3 : site.roofFallbackHeight;
    out.push({ type: 'box', pos: [0, roofH, 0], size: [Fx * 2 + 0.4, site.roofThickness, Fz * 2 + 0.4], color: specs.colors.roof, opacity: 0.3, meta: { kind: 'roof', part: 'panel' } });
    if (h <= 0) {
      const cols = [[-Fx, -Fz], [Fx, -Fz], [Fx, Fz], [-Fx, Fz], [0, -Fz], [0, Fz]];
      for (const [x, z] of cols) {
        out.push({ type: 'cylinder', pos: [x, 0, z], radius: 0.09, height: roofH, color: specs.colors.steelDark, meta: { kind: 'roof', part: 'column' } });
      }
    }
  }
  return { Fx, Fz, fenceOn: h > 0 };
}

function poleObjects(out, count, Fx, Fz, specs) {
  const site = specs.site, colors = specs.colors, H = site.poleHeight;
  /* balanced along long edges: corners first, then edge midpoints */
  const cand = [
    [-Fx - 1, -Fz - 1], [Fx + 1, Fz + 1], [-Fx - 1, Fz + 1], [Fx + 1, -Fz - 1],
    [0, -Fz - 1], [0, Fz + 1],
    [-Fx / 2, -Fz - 1], [Fx / 2, Fz + 1], [Fx / 2, -Fz - 1], [-Fx / 2, Fz + 1],
    [-Fx - 1, 0], [Fx + 1, 0]
  ];
  const n = clamp(Math.round(num(count, 0)), 0, cand.length);
  for (let i = 0; i < n; i++) {
    const [x, z] = cand[i];
    const m = Math.max(Math.abs(x), Math.abs(z));
    const aim = [-x / m, -z / m];
    const unit = { kind: 'pole', idx: i };
    out.push({ type: 'cylinder', pos: [x, 0, z], radius: 0.11, height: H, color: colors.poleMast, meta: { ...unit, part: 'mast' } });
    const perp = [-aim[1], aim[0]];
    const rotY = -Math.atan2(perp[1], perp[0]);
    out.push({ type: 'box', pos: [x, H - 0.18, z], size: [1.5, 0.12, 0.3], rotY, color: colors.poleMast, meta: { ...unit, part: 'arm' } });
    for (const t of [-0.6, 0.6]) {
      out.push({ type: 'box', pos: [x + perp[0] * t, H - 0.34, z + perp[1] * t], size: [0.5, 0.16, 0.3], rotY, color: colors.lamp, aim, meta: { ...unit, part: 'lamp' } });
    }
  }
}

function benchObjects(out, count, Fx, Fz, specs) {
  const colors = specs.colors, bl = specs.site.benchLength;
  const n = clamp(Math.round(num(count, 0)), 0, 20);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (bl + 0.6);
    const z = Fz + 0.85;
    const meta = { kind: 'bench', idx: i };
    for (const dz of [-0.16, 0.16]) {
      for (const dx of [-bl / 2 + 0.15, bl / 2 - 0.15]) {
        out.push({ type: 'box', pos: [x + dx, 0, z + dz], size: [0.06, 0.45, 0.06], color: colors.benchFrame, meta: { ...meta, part: 'leg' } });
      }
    }
    out.push({ type: 'box', pos: [x, 0.45, z], size: [bl, 0.06, 0.45], color: colors.benchWood, meta: { ...meta, part: 'seat' } });
    out.push({ type: 'box', pos: [x, 0.45, z + 0.21], size: [bl, 0.42, 0.05], color: colors.benchWood, meta: { ...meta, part: 'back' } });
  }
}

function parkBenchObjects(out, count, hx, hz, specs, paved = false) {
  const colors = specs.colors, bl = specs.site.benchLength;
  const n = Math.max(0, Math.round(num(count, 0)));
  for (let i = 0; i < n; i++) {
    const side = i % 4, k = Math.floor(i / 4);
    const along = -hx + 2.2 + (k + 0.5) * Math.max(2.4, (2 * hx - 4.4) / Math.max(1, Math.ceil(n / 4)));
    const vertical = side === 2 || side === 3;
    let x = vertical ? (side === 2 ? hx + 0.85 : -hx - 0.85) : along;
    let z = vertical ? (side === 2 ? along : -along) : (side === 0 ? hz + 0.85 : -hz - 0.85);
    if (paved) {
      const padCount = Math.max(2, Math.min(4, Math.round((hx * 2) / 24)));
      const padX = (i % padCount - (padCount - 1) / 2) * Math.min(12, hx * 0.36);
      x = padX;
      z = i % 2 === 0 ? hz * 0.28 + 3.35 : -hz * 0.28 - 3.35;
    }
    const rotY = vertical ? HPI : 0;
    const meta = { kind: 'bench', idx: i };
    for (const dz of [-0.16, 0.16]) {
      for (const dx of [-bl / 2 + 0.15, bl / 2 - 0.15]) {
        const c = Math.cos(rotY), s = Math.sin(rotY);
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        out.push({ type: 'box', pos: [x + lx, 0, z + lz], size: [0.06, 0.45, 0.06], rotY, color: colors.benchFrame, meta: { ...meta, part: 'leg' } });
      }
    }
    out.push({ type: 'box', pos: [x, 0.45, z], size: [bl, 0.06, 0.45], rotY, color: colors.benchWood, meta: { ...meta, part: 'seat' } });
    const c = Math.cos(rotY), s = Math.sin(rotY);
    out.push({ type: 'box', pos: [x - 0.21 * s, 0.45, z + 0.21 * c], size: [bl, 0.42, 0.05], rotY, color: colors.benchWood, meta: { ...meta, part: 'back' } });
  }
}

function parkPondSpec(L, W, seed) {
  if (L * W < 1500) return null;
  const rnd = mulberry32((seed ^ 0x4f1bbcdc) >>> 0);
  const Fx = L / 2, Fz = W / 2, min = Math.min(L, W);
  const corner = Math.floor(rnd() * 4);
  const sx = corner === 0 || corner === 2 ? -1 : 1;
  const sz = corner < 2 ? 1 : -1;
  return {
    x: sx * Fx * (0.60 + rnd() * 0.08),
    z: sz * Fz * (0.48 + rnd() * 0.10),
    r: min * (0.068 + rnd() * 0.020)
  };
}

function emitParkBench(out, x, z, rotY, idx, specs) {
  const colors = specs.colors, bl = specs.site.benchLength;
  const meta = { kind: 'bench', idx };
  const c = Math.cos(rotY), s = Math.sin(rotY);
  for (const dz of [-0.16, 0.16]) {
    for (const dx of [-bl / 2 + 0.15, bl / 2 - 0.15]) {
      const lx = dx * c + dz * s, lz = -dx * s + dz * c;
      out.push({ type: 'box', pos: [x + lx, 0, z + lz], size: [0.06, 0.45, 0.06], rotY, color: colors.benchFrame, meta: { ...meta, part: 'leg' } });
    }
  }
  out.push({ type: 'box', pos: [x, 0.45, z], size: [bl, 0.06, 0.45], rotY, color: colors.benchWood, meta: { ...meta, part: 'seat' } });
  out.push({ type: 'box', pos: [x - 0.21 * s, 0.45, z - 0.21 * c], size: [bl, 0.42, 0.05], rotY, color: colors.benchWood, meta: { ...meta, part: 'back' } });
}

function parkObjects(out, cfg, L, W, specs, layoutCtx) {
  const colors = specs.colors, Fx = L / 2, Fz = W / 2, min = Math.min(L, W);
  const paved = cfg.surface === 'paving';
  const natural = cfg.surface === 'turf_natural';
  const pathColor = natural
    ? '#ddd2ba'
    : (cfg.colors && cfg.colors.surface === 'sand' ? '#d8c9a3' : '#b7b3a8');
  const seed = (layoutCtx && layoutCtx.seed) || derivePlanSeed({
    sport: cfg.sport || 'open_park', l: L, w: W, surface: cfg.surface,
    items: cfg.equipment, variant: cfg.layoutVariant || 0
  });
  const random = mulberry32(seed);
  const layout = (layoutCtx && layoutCtx.layout) || null;
  const eqPlacements = (layout && layout.placements) ? layout.placements.filter((p) => p && !p.underlay) : [];
  const clusters = (layout && layout.clusters) ? layout.clusters : [];
  const pond = (layoutCtx && layoutCtx.pond !== undefined) ? layoutCtx.pond : parkPondSpec(L, W, seed);

  const insideAnySafetyZone = (x, z, pad = 1.1) => {
    if (!eqPlacements.length) return false;
    const probe = obbCorners(x, z, pad, pad, 0);
    for (let i = 0; i < eqPlacements.length; i++) {
      if (obbOverlap(probe, eqPlacements[i].corners, 0.28)) return true;
    }
    return false;
  };

  // 1) Flowing organic safety-surfacing islands wrapping each active equipment cluster
  const blobs = computeOrganicSurfacingBlobs(eqPlacements, clusters, { L, W, seed });
  const insideAnyBlob = (x, z, pad = 0.8) => {
    for (let i = 0; i < blobs.length; i++) {
      if (Math.hypot(x - blobs[i].cx, z - blobs[i].cz) < blobs[i].radius + pad) return true;
    }
    return false;
  };

  // 2) Curved variable-width paths connecting entrances, promenade & clusters + organic planting beds
  // If any organic safety-surfacing island's hull expanded over the pond, keep the pond strictly clear
  const pondClear = pond && !insideAnySafetyZone(pond.x, pond.z, pond.r * 1.35) && !insideAnyBlob(pond.x, pond.z, pond.r * 0.6)
    ? pond : null;
  const pathNet = computeCurvedPaths(L, W, layout || { seed, placements: eqPlacements, clusters }, {
    seed, blobs, pond: pondClear, paved
  });
  const pondSpec = pondClear ? computeSoftPondContour(pondClear, seed) : null;

  // Emit curved paths (with real 3D raised thickness & soft edge blend in renderer)
  for (const p of pathNet.paths) {
    out.push({
      type: 'ribbon',
      points: p.points,
      closed: !!p.closed,
      y: 0.008,
      thickness: paved ? 0.055 : 0.042,
      color: pathColor,
      paved,
      meta: { kind: 'path-ribbon', pathId: p.id }
    });
  }
  // Organic widened gathering plaza where paths meet
  if (pathNet.node && pathNet.node.contour && pathNet.node.contour.length >= 6) {
    out.push({
      type: 'blob',
      contour: pathNet.node.contour,
      y: 0.007,
      thickness: paved ? 0.055 : 0.042,
      color: pathColor,
      paved,
      meta: { kind: 'plaza-organic' }
    });
  }

  // Emit raised beveled organic EPDM/sand safety-surfacing islands under equipment groups
  for (const b of blobs) {
    out.push({
      type: 'blob',
      contour: b.contour,
      y: 0.012,
      thickness: 0.052,
      color: b.color,
      rimColor: b.rimColor,
      meta: { kind: 'safety-pad', clusterId: b.id, group: b.group }
    });
  }

  // Emit natural kidney-shaped pond with organic pebble bank
  if (pondSpec) {
    out.push({
      type: 'blob',
      contour: pondSpec.contour,
      bankContour: pondSpec.bankContour,
      pos: [pondSpec.cx, 0.008, pondSpec.cz],
      radius: pondSpec.r,
      y: 0.008,
      thickness: 0.04,
      color: '#4e8ca8',
      opacity: 0.92,
      meta: { kind: 'water-organic' }
    });
  }

  // Emit asymmetric organic planting beds nestled into path bends (replaces 4-planter ring)
  for (const bed of (pathNet.beds || [])) {
    out.push({
      type: 'blob',
      contour: bed.contour,
      pos: [bed.cx, 0.01, bed.cz],
      y: 0.01,
      thickness: 0.14,
      color: bed.color,
      meta: { kind: 'flowerbed-organic', bedId: bed.id }
    });
  }

  // 3) Gentle sculptural grassy meadow berms in unused outer park pockets (real ground relief!)
  const berms = [];
  const bermTarget = L * W >= 1200 ? 4 : 2;
  let bermTry = 0;
  while (berms.length < bermTarget && bermTry++ < 120) {
    const sideX = random() < 0.5 ? -1 : 1;
    const sideZ = random() < 0.5 ? -1 : 1;
    const bx = sideX * (Fx * (0.45 + random() * 0.36));
    const bz = sideZ * (Fz * (0.35 + random() * 0.44));
    const rx = 3.2 + random() * 2.8, rz = 2.4 + random() * 2.2;
    const rMax = Math.max(rx, rz);
    if (Math.abs(bx) + rx > Fx - 1.2 || Math.abs(bz) + rz > Fz - 1.2) continue;
    if (insideAnySafetyZone(bx, bz, rMax + 0.8)) continue;
    if (insideAnyBlob(bx, bz, rMax * 0.7)) continue;
    if (pointDistToPaths(bx, bz, pathNet.paths) < rMax * 0.65) continue;
    if (pond && Math.hypot(bx - pond.x, bz - pond.z) < pond.r * 1.4 + rMax) continue;
    if (berms.some((m) => Math.hypot(m.pos[0] - bx, m.pos[2] - bz) < rMax + Math.max(m.rx, m.rz) + 1.5)) continue;
    berms.push({
      type: 'berm',
      pos: [+bx.toFixed(2), 0, +bz.toFixed(2)],
      rx: +rx.toFixed(2),
      rz: +rz.toFixed(2),
      h: +(0.52 + random() * 0.48).toFixed(2),
      rotY: +(random() * TAU).toFixed(3),
      color: random() < 0.5 ? '#7c9361' : '#738b59',
      meta: { kind: 'berm' }
    });
  }
  out.push(...berms);

  // 4) Botanical tree groves & layered companion shrubs (5 silhouettes, clustered with reason,
  //    strictly clear of EN 1176 safety zones, surfacing islands, curved paths & pond)
  const treeN = clamp(Math.round(L * W / 115 * (paved ? 0.72 : 1)), 10, 38);
  const coniferColors = ['#2f5838', '#396640', '#274d33'];
  const broadleafColors = ['#4d6f3f', '#5c7e49', '#6e8d55', '#42643a'];
  const birchColors = ['#7b9a57', '#6a8b4d', '#86a261'];
  const accentColors = ['#c99246', '#bb7846', '#67884e'];
  const speciesOrder = ['broadleaf', 'birch', 'conifer', 'ornamental', 'pine'];
  const trees = [];
  const shrubs = [];
  const treeClear = (x, z, minSep = 2.9) => {
    if (Math.abs(x) > Fx - 2.0 || Math.abs(z) > Fz - 2.0) return false;
    if (pointDistToPaths(x, z, pathNet.paths) < 1.85) return false;
    if (insideAnySafetyZone(x, z, 1.95) || insideAnyBlob(x, z, 1.25)) return false;
    if (pondClear && Math.hypot(x - pondClear.x, z - pondClear.z) < pondClear.r * 1.38 + 1.5) return false;
    if (trees.some((t) => Math.hypot(t.pos[0] - x, t.pos[2] - z) < minSep)) return false;
    return true;
  };
  const pickTreeColor = (variant) => {
    if (variant === 'conifer' || variant === 'pine') return coniferColors[Math.floor(random() * coniferColors.length)];
    if (variant === 'birch') return birchColors[Math.floor(random() * birchColors.length)];
    if (variant === 'ornamental') return accentColors[random() < 0.42 ? Math.floor(random() * 2) : 2];
    return broadleafColors[Math.floor(random() * broadleafColors.length)];
  };

  // Seed 4–6 natural groves around perimeter & berm shoulders
  const groveCount = L * W >= 1400 ? 6 : 4;
  const groveCenters = [];
  for (let g = 0; g < groveCount; g++) {
    let gx = 0, gz = 0, ok = false;
    for (let tr = 0; tr < 45; tr++) {
      const a = ((g + 0.25 + random() * 0.55) / groveCount) * TAU + (seed % 17) * 0.19;
      const band = 0.68 + random() * 0.22;
      gx = Math.cos(a) * Fx * band;
      gz = Math.sin(a) * Fz * band;
      if (treeClear(gx, gz, 3.6) && !groveCenters.some(c => Math.hypot(c[0] - gx, c[1] - gz) < 7.5)) {
        ok = true; break;
      }
    }
    if (!ok) continue;
    groveCenters.push([gx, gz]);
    const mainVar = speciesOrder[(g + (seed % 5)) % speciesOrder.length];
    // Tall grove anchor tree
    trees.push({
      type: 'tree', pos: [+gx.toFixed(2), 0, +gz.toFixed(2)],
      height: +(5.4 + random() * 2.6).toFixed(2), crown: +(1.85 + random() * 0.95).toFixed(2),
      variant: mainVar, color: pickTreeColor(mainVar),
      lean: +((random() - 0.5) * 0.14).toFixed(3),
      meta: { kind: 'tree', grove: g }
    });
    // 2–4 varied companion trees around the anchor
    const members = 2 + Math.floor(random() * 3);
    for (let m = 0; m < members && trees.length < treeN; m++) {
      for (let tr = 0; tr < 24; tr++) {
        const a = random() * TAU;
        const d = 2.8 + random() * 3.8;
        const tx = gx + Math.cos(a) * d, tz = gz + Math.sin(a) * d;
        if (!treeClear(tx, tz, 2.7)) continue;
        const v = random() < 0.52 ? mainVar : speciesOrder[Math.floor(random() * speciesOrder.length)];
        trees.push({
          type: 'tree', pos: [+tx.toFixed(2), 0, +tz.toFixed(2)],
          height: +(3.6 + random() * 3.0).toFixed(2), crown: +(1.25 + random() * 0.95).toFixed(2),
          variant: v, color: pickTreeColor(v),
          lean: +((random() - 0.5) * 0.16).toFixed(3),
          meta: { kind: 'tree', grove: g }
        });
        break;
      }
    }
    // Companion shrub & ground-cover drift tucked around the grove roots & edges
    const shrubCount = 2 + Math.floor(random() * 3);
    for (let s = 0; s < shrubCount; s++) {
      for (let tr = 0; tr < 18; tr++) {
        const sa = random() * TAU;
        const sd = 1.6 + random() * 3.2;
        const sx = gx + Math.cos(sa) * sd, sz = gz + Math.sin(sa) * sd;
        if (Math.abs(sx) > Fx - 1.5 || Math.abs(sz) > Fz - 1.5) continue;
        if (pointDistToPaths(sx, sz, pathNet.paths) < 1.15) continue;
        if (insideAnySafetyZone(sx, sz, 1.0) || insideAnyBlob(sx, sz, 0.7)) continue;
        if (pondClear && Math.hypot(sx - pondClear.x, sz - pondClear.z) < pondClear.r * 1.3 + 0.9) continue;
        shrubs.push({
          type: 'shrub', pos: [+sx.toFixed(2), 0, +sz.toFixed(2)],
          scale: +(0.65 + random() * 0.55).toFixed(2),
          color: broadleafColors[Math.floor(random() * broadleafColors.length)],
          bloom: random() < 0.28 ? (random() < 0.5 ? '#d97682' : '#e4ba5d') : null,
          meta: { kind: 'shrub', grove: g }
        });
        break;
      }
    }
  }

  // Fill remaining accent specimen trees in open outer lawn pockets
  let attempts = 0;
  while (trees.length < Math.min(treeN, 26) && attempts++ < 400) {
    const a = random() * TAU;
    const band = 0.72 + random() * 0.22;
    const x = Math.cos(a) * Fx * band, z = Math.sin(a) * Fz * band;
    if (!treeClear(x, z, 3.2)) continue;
    const v = speciesOrder[Math.floor(random() * speciesOrder.length)];
    trees.push({
      type: 'tree', pos: [+x.toFixed(2), 0, +z.toFixed(2)],
      height: +(4.0 + random() * 3.2).toFixed(2), crown: +(1.35 + random() * 1.0).toFixed(2),
      variant: v, color: pickTreeColor(v),
      lean: +((random() - 0.5) * 0.14).toFixed(3),
      meta: { kind: 'tree' }
    });
  }
  // Low edge shrub accents beside path curves & berms
  for (const bm of berms) {
    for (let k = 0; k < 2; k++) {
      const a = random() * TAU;
      const sx = bm.pos[0] + Math.cos(a) * (bm.rx * 0.75);
      const sz = bm.pos[2] + Math.sin(a) * (bm.rz * 0.75);
      if (Math.abs(sx) > Fx - 1.4 || Math.abs(sz) > Fz - 1.4) continue;
      if (pointDistToPaths(sx, sz, pathNet.paths) < 1.1 || insideAnySafetyZone(sx, sz, 1.0) || insideAnyBlob(sx, sz, 0.7)) continue;
      shrubs.push({
        type: 'shrub', pos: [+sx.toFixed(2), 0, +sz.toFixed(2)],
        scale: +(0.6 + random() * 0.45).toFixed(2),
        color: broadleafColors[Math.floor(random() * broadleafColors.length)],
        bloom: random() < 0.35 ? '#e4ba5d' : null,
        meta: { kind: 'shrub' }
      });
    }
  }
  out.push(...trees, ...shrubs);

  // 5) Park benches placed along the curved promenade facing inward toward the play zones
  const ex = cfg.extras || {};
  const benchTarget = num(ex.benches, 0) > 0 ? Math.min(12, Math.round(num(ex.benches, 0))) : 5;
  const loopPts = pathNet.paths[0] ? pathNet.paths[0].points : [];
  if (loopPts.length >= 8) {
    const placedBenches = [];
    for (let bi = 0; bi < benchTarget; bi++) {
      const baseIdx = Math.floor(((bi + 0.35 + random() * 0.3) / benchTarget) * loopPts.length) % loopPts.length;
      const p0 = loopPts[baseIdx], p1 = loopPts[(baseIdx + 1) % loopPts.length];
      const tx = p1[0] - p0[0], tz = p1[1] - p0[1], tl = Math.hypot(tx, tz) || 1;
      // Normal pointing outward from center so bench sits just outside promenade edge facing inward
      let nx = -tz / tl, nz = tx / tl;
      if (nx * p0[0] + nz * p0[1] < 0) { nx = -nx; nz = -nz; }
      const off = (p0[2] || 1.0) + 0.95;
      const bx = p0[0] + nx * off, bz = p0[1] + nz * off;
      if (Math.abs(bx) > Fx - 1.4 || Math.abs(bz) > Fz - 1.4) continue;
      if (insideAnySafetyZone(bx, bz, 1.3) || insideAnyBlob(bx, bz, 0.7)) continue;
      if (pond && Math.hypot(bx - pond.x, bz - pond.z) < pond.r * 1.4 + 1.2) continue;
      if (placedBenches.some((pb) => Math.hypot(pb[0] - bx, pb[1] - bz) < 4.5)) continue;
      const target = clusters.length ? clusters[bi % clusters.length] : { cx: 0, cz: 0 };
      const rotY = Math.atan2(target.cx - bx, target.cz - bz);
      emitParkBench(out, bx, bz, rotY, bi, specs);
      placedBenches.push([bx, bz]);
    }
  }

  // 6) Lamps placed near curved path bends, entrances & gathering node (not uniform intervals)
  const poleN = Math.min(Math.max(0, Math.round(num(cfg.lighting && cfg.lighting.poles, 0))) * 2, 12);
  if (poleN > 0 && loopPts.length >= 8) {
    const placedLamps = [];
    for (let i = 0; i < poleN; i++) {
      const jitter = (random() - 0.5) * 0.35;
      const idx = Math.floor((((i + 0.5 + jitter) / poleN + 1) % 1) * loopPts.length) % loopPts.length;
      const p0 = loopPts[idx], p1 = loopPts[(idx + 1) % loopPts.length];
      const tx = p1[0] - p0[0], tz = p1[1] - p0[1], tl = Math.hypot(tx, tz) || 1;
      let nx = -tz / tl, nz = tx / tl;
      if (nx * p0[0] + nz * p0[1] < 0) { nx = -nx; nz = -nz; }
      const off = (p0[2] || 1.0) + 0.65;
      const lx = p0[0] + nx * off, lz = p0[1] + nz * off;
      if (Math.abs(lx) > Fx - 1.0 || Math.abs(lz) > Fz - 1.0) continue;
      if (insideAnySafetyZone(lx, lz, 0.9) || insideAnyBlob(lx, lz, 0.5)) continue;
      if (placedLamps.some((pl) => Math.hypot(pl[0] - lx, pl[1] - lz) < 6.0)) continue;
      out.push({ type: 'cylinder', pos: [lx, 0, lz], radius: 0.08, height: 3.9, color: colors.poleMast, meta: { kind: 'pole', idx: i, part: 'mast' } });
      out.push({ type: 'cylinder', pos: [lx, 3.9, lz], radius: 0.28, height: 0.12, color: colors.lamp, meta: { kind: 'pole', idx: i, part: 'lamp' } });
      placedLamps.push([lx, lz]);
    }
  }

  return { blobs, pathNet, pondSpec };
}

function standObjects(out, count, Fx, specs) {
  const st = specs.site.stand, colors = specs.colors;
  const n = clamp(Math.round(num(count, 0)), 0, 10);
  const seatLen = st.seats * st.seatW;
  for (let j = 0; j < n; j++) {
    const zc = (j - (n - 1) / 2) * (seatLen + 1.5);
    for (let r = 0; r < st.rows; r++) {
      const h = st.stepH * (r + 1);
      const x = -(Fx + 1.4) - st.stepD * (r + 0.5);
      out.push({ type: 'box', pos: [x, 0, zc], size: [st.stepD, h, seatLen], color: colors.standStep, meta: { kind: 'stands', unit: j, part: 'step', row: r } });
      out.push({ type: 'box', pos: [x, h, zc], size: [0.35, 0.08, seatLen], color: colors.standSeat, meta: { kind: 'stands', unit: j, part: 'seats', row: r } });
    }
  }
}

/* Landscape-designer organic placement for open parks (via natural-layout.js),
   or deterministic perimeter placement for regulation sports courts.
   Pinned entries ALWAYS land verbatim at their pin. */
function equipmentObjects(out, items, Fx, Fz, specs, options) {
  const colors = specs.colors;
  const park = options && options.park;
  const L = (options && options.L) || Fx * 2, W = (options && options.W) || Fz * 2;

  if (park) {
    // Expand items into unit records for the shared landscape-designer layout engine
    const expanded = [];
    for (const it of items) {
      const fp = parseFootprint(it && it.dims, it && it.purp);
      if (!fp) continue;
      const qty = clamp(Math.round(num(it.qty, 1)), 1, 8);
      const zone = parseZone(it.zone != null ? it.zone : it.zone_m2);
      const img = typeof it.img === 'string' && it.img ? it.img : null;
      const imgT = typeof it.imgT === 'string' && it.imgT ? it.imgT : null;
      const pin = pinOf(it);
      for (let q = 0; q < qty; q++) {
        let unitPin = null;
        if (pin) {
          unitPin = [pin[0] + q * (fp.w + 1.0), pin[1]];
          if (pin[2] != null) unitPin[2] = pin[2];
          if (pin[3] != null) unitPin[3] = pin[3];
          if (pin[4] != null) unitPin[4] = pin[4];
          if (pin[5] != null) unitPin[5] = pin[5];
        }
        expanded.push({
          it, fp, zone, img, imgT, q,
          id: it.id != null ? String(it.id) : null,
          name: it.name || null,
          purp: it.purp || null,
          cat: it.cat || null,
          age: Array.isArray(it.age) ? it.age : null,
          w: fp.w, d: fp.d, h: fp.h,
          pin: unitPin
        });
      }
    }

    const obstacles = [];
    if (options && options.pond) {
      obstacles.push({ x: options.pond.x, z: options.pond.z, r: options.pond.r + 2.2 });
    }
    const layout = computeNaturalLayout(expanded, {
      L, W,
      seed: options && options.seed,
      sport: (options && options.sport) || 'open_park',
      surface: options && options.surface,
      variant: (options && options.variant) || 0,
      strictEn1176: true,
      margin: (L >= 30 && W >= 24) ? 4.2 : 1.4,
      obstacles
    });

    let placed = 0;
    expanded.forEach((u, idx) => {
      const pl = layout.placements[idx];
      if (!pl) return;
      const x = pl.x, z = pl.z;
      const y = (u.pin && u.pin[3] != null) ? u.pin[3] : 0;
      const rotY = (u.pin && u.pin[2] != null) ? u.pin[2] : pl.rotY;
      const tiltX = (u.pin && u.pin[4] != null) ? u.pin[4] : null;
      const tiltZ = (u.pin && u.pin[5] != null) ? u.pin[5] : null;
      const pinned = !!u.pin;

      const metaE = {
        kind: 'equipment',
        id: u.id, name: u.name, purp: u.purp, cat: u.cat,
        dims: u.it.dims != null ? String(u.it.dims) : null,
        zone: u.zone || 0,
        idx: placed, unit: placed, q: u.q,
        clusterId: pl.clusterId, focal: !!pl.focal
      };
      if (pinned) metaE.pinned = true;
      const rotProp = {
        ...(rotY != null ? { rotY } : {}),
        ...(tiltX != null ? { tiltX } : {}),
        ...(tiltZ != null ? { tiltZ } : {})
      };
      if (u.zone) {
        out.push({
          type: 'cylinder', pos: [x, y + 0.005, z],
          radius: Math.sqrt(u.zone / Math.PI), height: 0.01,
          color: specs.colors.halo, opacity: 0.16, ...rotProp,
          meta: { kind: 'halo', zone: u.zone, idx: placed, unit: placed, eqId: metaE.id, pinned }
        });
      }
      if (u.img) {
        out.push({ type: 'box', pos: [x, y, z], size: [u.fp.w, 0.05, u.fp.d], color: colors.equipment[placed % colors.equipment.length], ...rotProp, meta: { ...metaE, part: 'base' } });
        out.push({ type: 'billboard', pos: [x, y + 0.05, z], size: [Math.min(u.fp.w, u.fp.h), u.fp.h], img: u.img, imgT: u.imgT, ...rotProp, meta: { ...metaE, part: 'photo', fp: u.fp } });
      } else {
        out.push({ type: 'box', pos: [x, y, z], size: [u.fp.w, u.fp.h, u.fp.d], color: colors.equipment[placed % colors.equipment.length], ...rotProp, meta: metaE });
      }
      placed++;
    });
    return { placed, layout };
  }

  let cursor = { x: -Fx + 0.4, row: 0 };
  let placed = 0;
  for (const it of items) {
    const fp = parseFootprint(it && it.dims, it && it.purp);
    if (!fp) continue;                                    // gracefully skip unparseable
    const qty = clamp(Math.round(num(it.qty, 1)), 1, 8);
    const zone = parseZone(it.zone != null ? it.zone : it.zone_m2);
    const img = typeof it.img === 'string' && it.img ? it.img : null;
    const imgT = typeof it.imgT === 'string' && it.imgT ? it.imgT : null;
    const pin = pinOf(it);
    for (let q = 0; q < qty; q++) {
      let x, z, y = 0, rotY = null, tiltX = null, tiltZ = null, pinned = false;
      if (pin) {
        x = pin[0] + q * (fp.w + 1.0);
        z = pin[1];
        if (pin[2] != null) rotY = pin[2];
        if (pin[3] != null) y = pin[3];
        if (pin[4] != null) tiltX = pin[4];
        if (pin[5] != null) tiltZ = pin[5];
        pinned = true;
      } else {
        if (cursor.x + fp.w / 2 > Fx - 0.4) {
          if (cursor.row === 1) break;
          cursor = { x: -Fx + 0.4, row: 1 };
          if (cursor.x + fp.w / 2 > Fx - 0.4) break;
        }
        x = cursor.x + fp.w / 2;
        const zS = Fz + 0.7 + fp.d / 2;
        z = cursor.row === 0 ? zS : -zS;
        cursor.x += fp.w + 1.0;
      }
      const metaE = { kind: 'equipment', id: it.id != null ? String(it.id) : null, name: it.name || null, purp: it.purp || null, cat: it.cat || null, dims: it.dims != null ? String(it.dims) : null, idx: placed, unit: placed, q };
      if (pinned) metaE.pinned = true;
      if (zone) {
        out.push({ type: 'cylinder', pos: [x, y + 0.005, z], radius: Math.sqrt(zone / Math.PI), height: 0.01, color: specs.colors.halo, opacity: 0.16, meta: { kind: 'halo', zone, idx: placed, unit: placed, eqId: metaE.id, pinned } });
      }
      const rotProp = { ...(rotY != null ? { rotY } : {}), ...(tiltX != null ? { tiltX } : {}), ...(tiltZ != null ? { tiltZ } : {}) };
      if (img) {
        /* photo billboard on a base plate; real footprint stays in meta */
        out.push({ type: 'box', pos: [x, y, z], size: [fp.w, 0.05, fp.d], color: colors.equipment[placed % colors.equipment.length], ...rotProp, meta: { ...metaE, part: 'base' } });
        out.push({ type: 'billboard', pos: [x, y + 0.05, z], size: [Math.min(fp.w, fp.h), fp.h], img, imgT, ...rotProp, meta: { ...metaE, part: 'photo', fp } });
      } else {
        out.push({ type: 'box', pos: [x, y, z], size: [fp.w, fp.h, fp.d], color: colors.equipment[placed % colors.equipment.length], ...rotProp, meta: metaE });
      }
      placed++;
    }
  }
  return { placed, layout: null };
}

/* street workout pad: two anchor rows; catalog equipment claims slots first.
   Pinned units land exactly at their pin instead of claiming a slot — the slot
   stays free and gets a default station (slot count is pin-invariant). */
function workoutObjects(out, cfg, sp, L, W, specs) {
  const colors = specs.colors;
  const sl = sp.slots || { rows: 2, perRow: 4, margin: 2 };
  const slots = [];
  for (let r = 0; r < sl.rows; r++) {
    const z = (r === 0 ? -1 : 1) * (W / 4);
    for (let i = 0; i < sl.perRow; i++) {
      slots.push([ -L / 2 + sl.margin + i * (L - 2 * sl.margin) / (sl.perRow - 1), z ]);
    }
  }
  const units = [];
  for (const it of (cfg.equipment || [])) {
    const fp = parseFootprint(it && it.dims, it && it.purp);
    if (!fp) continue;
    const zone = parseZone(it.zone != null ? it.zone : it.zone_m2);
    const qty = clamp(Math.round(num(it.qty, 1)), 1, 6);
    const pin = pinOf(it);
    for (let q = 0; q < qty; q++) {
      let unitPin = null;
      if (pin) {
        unitPin = [pin[0] + q * (fp.w + 1.0), pin[1]];
        if (pin[2] != null) unitPin[2] = pin[2];
        if (pin[3] != null) unitPin[3] = pin[3];
        if (pin[4] != null) unitPin[4] = pin[4];
        if (pin[5] != null) unitPin[5] = pin[5];
      }
      units.push({ fp, zone, id: it.id, name: it.name, purp: it.purp, cat: it.cat, dims: it.dims, q,
        img: typeof it.img === 'string' && it.img ? it.img : null,
        imgT: typeof it.imgT === 'string' && it.imgT ? it.imgT : null,
        pin: unitPin });
    }
  }
  /* one equipment unit → base + photo/box tier (+ halo). slot=null → pinned unit. */
  const emitUnit = (u, x, z, slot, uord) => {
    const metaE = { kind: 'equipment', id: u.id != null ? String(u.id) : null, name: u.name || null, purp: u.purp || null, cat: u.cat || null, dims: u.dims != null ? String(u.dims) : null, unit: uord, q: u.q };
    if (slot != null) metaE.slot = slot;
    else metaE.pinned = true;
    const colIdx = slot != null ? slot : uord;
    const rotY = u.pin && u.pin[2] != null ? u.pin[2] : null;
    const y = (u.pin && u.pin[3] != null ? u.pin[3] : 0);
    const tiltX = u.pin && u.pin[4] != null ? u.pin[4] : null;
    const tiltZ = u.pin && u.pin[5] != null ? u.pin[5] : null;
    const rotProp = { ...(rotY != null ? { rotY } : {}), ...(tiltX != null ? { tiltX } : {}), ...(tiltZ != null ? { tiltZ } : {}) };
    if (u.zone) {
      out.push({ type: 'cylinder', pos: [x, y + 0.005, z], radius: Math.sqrt(u.zone / Math.PI), height: 0.01, color: colors.halo, opacity: 0.16, meta: { kind: 'halo', zone: u.zone, unit: uord, eqId: metaE.id, pinned: slot == null } });
    }
    if (u.img) {
      /* workout slot claimed by catalog item with photo: billboard on base plate */
      out.push({ type: 'box', pos: [x, y, z], size: [u.fp.w, 0.05, u.fp.d], color: colors.equipment[colIdx % colors.equipment.length], ...rotProp, meta: { ...metaE, part: 'base' } });
      out.push({ type: 'billboard', pos: [x, y + 0.05, z], size: [Math.min(u.fp.w, u.fp.h), u.fp.h], img: u.img, imgT: u.imgT, ...rotProp, meta: { ...metaE, part: 'photo', fp: u.fp } });
    } else {
      out.push({ type: 'box', pos: [x, y, z], size: [u.fp.w, u.fp.h, u.fp.d], color: colors.equipment[colIdx % colors.equipment.length], ...rotProp, meta: metaE });
    }
  };
  units.forEach((u, ui) => { if (u.pin) emitUnit(u, u.pin[0], u.pin[1], null, ui); });
  const free = units.filter(u => !u.pin);
  const defaults = sp.stations || [];
  let di = 0;
  slots.forEach(([ax, az], si) => {
    if (si < free.length) {
      emitUnit(free[si], ax, az, si, units.indexOf(free[si]));
      return;
    }
    const st = defaults[di % defaults.length];
    di++;
    const meta = { kind: 'station', station: st.id, slot: si };
    for (const part of st.parts) {
      if (part.p === 'post') {
        out.push({ type: 'cylinder', pos: [ax + part.x, 0, az + part.z], radius: part.r || 0.045, height: part.h, color: part.color || colors.steel, meta: { ...meta, part: 'post' } });
      } else if (part.p === 'bar') {
        const x0 = ax + part.x0, z0 = az + part.z0, x1 = ax + part.x1, z1 = az + part.z1;
        const len = Math.hypot(x1 - x0, z1 - z0);
        out.push({ type: 'cylinder', pos: [(x0 + x1) / 2, part.y, (z0 + z1) / 2], radius: part.r || 0.018, height: len, dir: Math.abs(x1 - x0) >= Math.abs(z1 - z0) ? 'x' : 'z', color: part.color || colors.steelDark, meta: { ...meta, part: 'bar' } });
      } else if (part.p === 'box') {
        out.push({ type: 'box', pos: [ax + part.x, part.y || 0, az + part.z], size: part.size, color: part.color || colors.steelDark, meta: { ...meta, part: 'box' } });
      }
    }
  });
}

/* ── surface planes ────────────────────────────────────────────────── */
function surfaceObjects(out, surfaceId, variantKey, L, W, specs) {
  const surf = (specs.surfaces && specs.surfaces[surfaceId]) || null;
  if (!surf) return;
  const variants = surf.variants || [];
  const v = variants.find(x => x.key === variantKey) || variants[0];
  if (!v) return;
  if (surf.kind === 'acrylic') {
    /* two-tone: green apron out to the fence corner + blue playing zone */
    const gap = specs.site.fenceGap;
    out.push({ type: 'plane', pos: [0, -0.008, 0], size: [L + 2 * gap + 2.4, W + 2 * gap + 2.4], color: v.outer, material: { kind: 'flat', spec: surf, variant: v }, meta: { kind: 'apron', surface: surfaceId } });
    const grow = surf.zoneGrow || 0.4;
    out.push({ type: 'plane', pos: [0, 0, 0], size: [L + 2 * grow, W + 2 * grow], color: v.inner, material: { kind: 'flat', spec: surf, variant: v }, meta: { kind: 'field', surface: surfaceId, variant: v.key } });
  } else {
    out.push({ type: 'plane', pos: [0, 0, 0], size: [L, W], color: v.base, material: { kind: surf.kind, spec: surf, variant: v }, meta: { kind: 'field', surface: surfaceId, variant: v.key } });
  }
}

/* ── dimension overlay (outer L×W with metre labels) ───────────────── */
function dimObjects(out, L, W, Fx, Fz, specs) {
  const c = specs.colors.dimLine, y = 0.03, t = 0.035;
  const zD = Fz + 1.9, xD = Fx + 1.9;
  const meta = { kind: 'dim-line' };
  mLineX(out, -L / 2, zD, L / 2, zD, t, c, y, meta);
  mLineX(out, -L / 2, zD - 0.25, -L / 2, zD + 0.25, t, c, y, meta);
  mLineX(out, L / 2, zD - 0.25, L / 2, zD + 0.25, t, c, y, meta);
  out.push({ type: 'text', pos: [0, 0.55, zD], text: fmtM(L), size: 0.8, color: c, meta: { ...meta, axis: 'l' } });
  mLineX(out, xD, -W / 2, xD, W / 2, t, c, y, meta);
  mLineX(out, xD - 0.25, -W / 2, xD + 0.25, -W / 2, t, c, y, meta);
  mLineX(out, xD - 0.25, W / 2, xD + 0.25, W / 2, t, c, y, meta);
  out.push({ type: 'text', pos: [xD, 0.55, 0], text: fmtM(W), size: 0.8, color: c, meta: { ...meta, axis: 'w' } });
}
function mLineX(out, x0, z0, x1, z1, w, color, y, meta) {
  out.push({ type: 'line', points: [[x0, y, z0], [x1, y, z1]], width: w, color, meta });
}

/* ═══════════════════════════════════════════════════════════════════ */

export function buildSceneModel(config, specs) {
  specs = specs || SCENE_SPECS;
  const cfg = config || {};
  const out = [];
  const sp = (specs.sports && specs.sports[cfg.sport]) || null;
  const L = sp ? clamp(num(cfg.dims && cfg.dims.l, 0) || sp.dims.l, 2, 130)
               : clamp(num(cfg.dims && cfg.dims.l, 20), 2, 130);
  const W = sp ? clamp(num(cfg.dims && cfg.dims.w, 0) || sp.dims.w, 2, 130)
               : clamp(num(cfg.dims && cfg.dims.w, 12), 2, 130);
  const lineColor = specs.colors.line;

  const isPark = sp && sp.kind === 'park';
  const surfaceId = isPark ? 'lawn' : (cfg.surface || (sp && specs.surfaceOf && specs.surfaceOf[cfg.sport]) || null);
  const plotContour = isPark ? computeRoundedPlotContour(L, W, Math.min(L, W) * 0.14) : null;
  if (isPark) {
    const surf = specs.surfaces && specs.surfaces.lawn;
    const variant = surf && surf.variants ? surf.variants[0] : { key: 'green', base: '#6f9c57' };
    out.push({
      type: 'blob',
      contour: plotContour,
      y: -0.004,
      thickness: 0.032,
      color: variant.base || '#6f9c57',
      material: { kind: 'lawn', spec: surf, variant },
      meta: { kind: 'field-organic', surface: 'lawn', variant: variant.key, isPark: true }
    });
  } else {
    surfaceObjects(out, surfaceId, cfg.colors && cfg.colors.surface, L, W, specs);
  }

  const equip = [];
  if (sp) {
    if (sp.base === 'football') footballMarks(sp, L, W, lineColor, MARK_Y, out, equip);
    else if (sp.base === 'basketball') basketballMarks(sp, L, W, lineColor, MARK_Y, out, equip);
    else if (sp.base === 'volleyball') volleyballMarks(sp, L, W, lineColor, MARK_Y, out);
    else if (sp.base === 'tennis') tennisMarks(sp, L, W, lineColor, MARK_Y, out);
    else if (sp.base === 'multisport') {
      (sp.layers || []).forEach((ly, i) => {
        const LL = ly.l || L, WW = ly.w || W, col = ly.color || lineColor, y = MARK_Y + i * 0.004;
        if (ly.use === 'football') footballMarks(ly, LL, WW, col, y, out, equip);
        else if (ly.use === 'basketball') basketballMarks(ly, LL, WW, col, y, out, equip);
        else if (ly.use === 'volleyball') volleyballMarks(ly, LL, WW, col, y, out);
      });
    }
  }

  for (const d of equip) {
    if (d.kind === 'goal') goalObjects(out, d, specs.colors);
    else if (d.kind === 'hoop') hoopObjects(out, d, specs.colors);
  }
  if (sp && sp.base === 'tennis' && sp.net) tennisNetObjects(out, sp, W, specs.colors);
  if (sp && sp.base === 'volleyball' && sp.net) volleyballNetObjects(out, sp, W, specs.colors);

  const { Fx, Fz } = fenceObjects(out, cfg, L, W, specs);

  /* site slab: soft uniform ground pad under sports courts — skipped for open_park
     so the rounded organic park lawn blends softly into the surrounding bounded park */
  if (!isPark) {
    out.push({ type: 'plane', pos: [0, -0.02, 0], size: [2 * (Fx + 4.4), 2 * (Fz + 4.4)], color: specs.colors.siteSlab || '#e6ebf0', meta: { kind: 'site-ground' } });
  }

  const planSeed = derivePlanSeed({
    sport: cfg.sport || 'open_park',
    l: L, w: W,
    surface: cfg.surface || surfaceId,
    items: cfg.equipment,
    variant: cfg.layoutVariant || 0
  });
  let naturalLayout = null;
  let organicData = null;

  if (sp && sp.base === 'park') {
    const pond = parkPondSpec(L, W, planSeed);
    const eqRes = equipmentObjects(out, Array.isArray(cfg.equipment) ? cfg.equipment : [], Fx, Fz, specs, {
      park: true, L, W, seed: planSeed, sport: cfg.sport, surface: cfg.surface, variant: cfg.layoutVariant || 0, pond
    });
    naturalLayout = eqRes.layout;
    const pOut = parkObjects(out, cfg, L, W, specs, { seed: planSeed, pond, layout: naturalLayout });
    organicData = { plotContour, ...pOut };
  } else if (sp && sp.base === 'workout') {
    const eqList = Array.isArray(cfg.equipment) ? cfg.equipment : [];
    if (eqList.length) {
      const eqRes = equipmentObjects(out, eqList, Fx, Fz, specs, {
        park: true, L, W, seed: planSeed, sport: cfg.sport, surface: cfg.surface, variant: cfg.layoutVariant || 0, pond: null
      });
      naturalLayout = eqRes.layout;
    } else {
      workoutObjects(out, cfg, sp, L, W, specs);
    }
  } else {
    equipmentObjects(out, Array.isArray(cfg.equipment) ? cfg.equipment : [], Fx, Fz, specs, { L, W });
  }

  const ex = cfg.extras || {};
  const poles = cfg.lighting && cfg.lighting.poles;
  if (!(sp && sp.base === 'park')) poleObjects(out, poles, Fx, Fz, specs);
  if (!(sp && sp.base === 'park')) benchObjects(out, ex.benches, Fx, Fz, specs);
  standObjects(out, ex.stands_50, Fx, specs);

  dimObjects(out, L, W, Fx, Fz, specs);

  out.planSeed = planSeed;
  out.layout = naturalLayout;
  out.organic = organicData;
  return out;
}
