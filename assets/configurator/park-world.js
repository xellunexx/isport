/* ═══════════════════════════════════════════════════════════════════
   park-world.js — Shared World Field & Real Equipment Physics Solver
   Pure ES module (zero dependencies, safe in browser & Node tests).

   Unifies the park's physical simulation so wind, terrain relief,
   surface materials, playground equipment, props, water, and kids
   all react to the SAME physical world instead of separate Math.sin loops.
   ═══════════════════════════════════════════════════════════════════ */

const TAU = Math.PI * 2;
const GRAVITY = 9.81;

/* ── 1. Unified Travelling Wind Field ─────────────────────────────── */
export const WIND_CONFIG = {
  dirX: Math.cos(0.42),
  dirZ: Math.sin(0.42),
  baseSpeed: 1.0,
};

/**
 * Evaluates a travelling two-wave wind gust field at world (x, z, tSec).
 * Returns { vx, vz, strength (0..1.8), gust (0..1), phase }.
 */
export function windAt(x, z, tSec) {
  const dx = WIND_CONFIG.dirX;
  const dz = WIND_CONFIG.dirZ;
  const proj = x * dx + z * dz;
  const cross = -x * dz + z * dx;

  // Large weather gust rolling smoothly across the park (~28 m wavelength)
  const wave1 = 0.5 + 0.5 * Math.sin(tSec * 0.55 - proj * 0.14 + cross * 0.04);
  // Smaller rippling breeze eddy (~11 m wavelength)
  const wave2 = 0.5 + 0.5 * Math.sin(tSec * 1.28 - proj * 0.31 - cross * 0.19);
  const gust = 0.62 * wave1 + 0.38 * wave2; // 0..1
  const strength = 0.28 + gust * 1.18;       // calm floor .. brisk gust

  // Subtle lateral flutter perpendicular to primary wind direction
  const lat = Math.sin(tSec * 0.87 + proj * 0.09 + cross * 0.21) * 0.16 * gust;
  const vx = dx * strength - dz * lat;
  const vz = dz * strength + dx * lat;
  return { vx, vz, strength, gust, dirX: dx, dirZ: dz };
}

/* ── 2. Unified Terrain Height, Slope & Surface Material Field ────── */
const SURFACE_PHYSICS = {
  grass:  { restitution: 0.48, friction: 2.35, drag: 0.14, dust: '#8e9668', splash: false },
  epdm:   { restitution: 0.72, friction: 1.85, drag: 0.10, dust: '#d49a6a', splash: false },
  sand:   { restitution: 0.18, friction: 5.40, drag: 0.18, dust: '#dfd0a4', splash: false },
  path:   { restitution: 0.62, friction: 0.88, drag: 0.07, dust: '#cdc4af', splash: false },
  paved:  { restitution: 0.76, friction: 0.52, drag: 0.06, dust: '#b8bdc2', splash: false },
  water:  { restitution: 0.12, friction: 3.10, drag: 1.65, dust: '#bfe4f5', splash: true  },
};

export function getSurfacePhysics(surface) {
  return SURFACE_PHYSICS[surface] || SURFACE_PHYSICS.grass;
}

function pointInPoly2D(x, z, pts) {
  if (!Array.isArray(pts) || pts.length < 3) return false;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1];
    const xj = pts[j][0], zj = pts[j][1];
    const intersect = ((zi > z) !== (zj > z)) &&
      (x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function polyBounds(pts) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const px = pts[i][0], pz = pts[i][1];
    if (px < minX) minX = px; if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
  }
  return { minX, maxX, minZ, maxZ };
}

function distToSegmentSq(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-9) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  const qx = ax + dx * t, qz = az + dz * t;
  return (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
}

/**
 * Creates a fast terrain height / normal / surface / obstacle query field
 * built directly from the emitted scene model objects.
 */
export function createTerrainField() {
  const berms = [];   // { x, z, rx, rz, h, cos, sin }
  const pads = [];    // { contour, bounds, topY, surface }
  const paths = [];   // { points, closed, topY, surface, bounds }
  const beds = [];    // { contour, bounds, cx, cz, r }
  const benches = []; // { x, z, r }
  let pond = null;    // { contour, bankContour, bounds, cx, cz, r, waterY }
  let defaultSurface = 'grass';

  function reset(cfgSurface) {
    berms.length = 0;
    pads.length = 0;
    paths.length = 0;
    beds.length = 0;
    benches.length = 0;
    pond = null;
    if (cfgSurface === 'paving') defaultSurface = 'paved';
    else if (cfgSurface === 'tartan' || cfgSurface === 'acrylic') defaultSurface = 'epdm';
    else if (cfgSurface === 'clay') defaultSurface = 'sand';
    else defaultSurface = 'grass';
  }

  function registerObject(o) {
    if (!o) return;
    const kind = o.meta && o.meta.kind;
    if (o.type === 'berm' && Array.isArray(o.pos)) {
      const ry = o.rotY || 0;
      berms.push({
        x: o.pos[0], z: o.pos[2],
        rx: Math.max(0.5, o.rx || 4),
        rz: Math.max(0.5, o.rz || 3),
        h: Math.max(0.05, o.h || 0.55),
        cos: Math.cos(-ry), sin: Math.sin(-ry),
      });
    } else if (kind === 'safety-pad' && Array.isArray(o.contour) && o.contour.length >= 3) {
      const isSand = /sand|d7a173|d6b36a|c9b/i.test(String(o.color || '')) && o.meta?.group === 'toddler';
      pads.push({
        contour: o.contour,
        bounds: polyBounds(o.contour),
        topY: 0.014,
        surface: isSand ? 'sand' : 'epdm',
      });
    } else if (kind === 'plaza-organic' && Array.isArray(o.contour) && o.contour.length >= 3) {
      pads.push({
        contour: o.contour,
        bounds: polyBounds(o.contour),
        topY: 0.004,
        surface: o.paved ? 'paved' : 'path',
      });
    } else if (kind === 'path-ribbon' && Array.isArray(o.points) && o.points.length >= 2) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      let maxHw = 1.0;
      for (let i = 0; i < o.points.length; i++) {
        const p = o.points[i];
        const hw = Math.max(0.4, p[2] || 1.0);
        if (hw > maxHw) maxHw = hw;
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
        if (p[1] < minZ) minZ = p[1]; if (p[1] > maxZ) maxZ = p[1];
      }
      paths.push({
        points: o.points,
        closed: !!o.closed,
        topY: 0.006,
        surface: o.paved ? 'paved' : 'path',
        bounds: { minX: minX - maxHw, maxX: maxX + maxHw, minZ: minZ - maxHw, maxZ: maxZ + maxHw },
      });
    } else if (kind === 'water-organic' && Array.isArray(o.contour) && o.contour.length >= 3) {
      pond = {
        contour: o.contour,
        bankContour: Array.isArray(o.bankContour) ? o.bankContour : null,
        bounds: polyBounds(o.contour),
        cx: (o.pos && o.pos[0]) || 0,
        cz: (o.pos && o.pos[2]) || 0,
        r: Math.max(1, o.radius || 3.5),
        waterY: 0.014,
      };
    } else if (kind === 'flowerbed-organic' && Array.isArray(o.contour) && o.contour.length >= 3) {
      const b = polyBounds(o.contour);
      beds.push({
        contour: o.contour,
        bounds: b,
        cx: (o.pos && o.pos[0]) ?? (b.minX + b.maxX) * 0.5,
        cz: (o.pos && o.pos[2]) ?? (b.minZ + b.maxZ) * 0.5,
        r: Math.max(0.8, Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) * 0.45),
      });
    } else if (kind === 'bench' && Array.isArray(o.pos)) {
      if (o.meta.part === 'seat') {
        benches.push({ x: o.pos[0], z: o.pos[2], r: 1.05 });
      }
    }
  }

  function bermHeightAt(x, z) {
    let maxH = 0;
    for (let i = 0; i < berms.length; i++) {
      const b = berms[i];
      const dx = x - b.x, dz = z - b.z;
      const lx = dx * b.cos - dz * b.sin;
      const lz = dx * b.sin + dz * b.cos;
      const t = Math.hypot(lx / b.rx, lz / b.rz);
      if (t >= 1) continue;
      // Exact match to buildObject('berm') cosine-bell mesh shifted by -0.018
      const y = b.h * 0.5 * (1 + Math.cos(Math.PI * t)) - 0.018;
      if (y > maxH) maxH = y;
    }
    return maxH;
  }

  function isInPond(x, z) {
    if (!pond) return false;
    const b = pond.bounds;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
    return pointInPoly2D(x, z, pond.contour);
  }

  function heightAt(x, z) {
    if (isInPond(x, z)) return -0.14;
    let y = bermHeightAt(x, z);
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      const b = p.bounds;
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (pointInPoly2D(x, z, p.contour) && p.topY > y) y = p.topY;
    }
    if (y < 0.006) {
      for (let i = 0; i < paths.length; i++) {
        const path = paths[i];
        const b = path.bounds;
        if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
        const pts = path.points;
        const n = path.closed ? pts.length : pts.length - 1;
        for (let k = 0; k < n; k++) {
          const p0 = pts[k], p1 = pts[(k + 1) % pts.length];
          const hw = Math.max(0.4, ((p0[2] || 1.0) + (p1[2] || 1.0)) * 0.5);
          if (distToSegmentSq(x, z, p0[0], p0[1], p1[0], p1[1]) <= hw * hw) {
            if (path.topY > y) y = path.topY;
            break;
          }
        }
      }
    }
    return y;
  }

  function normalAt(x, z) {
    const eps = 0.25;
    const hx1 = bermHeightAt(x + eps, z), hx0 = bermHeightAt(x - eps, z);
    const hz1 = bermHeightAt(x, z + eps), hz0 = bermHeightAt(x, z - eps);
    const nx = hx0 - hx1;
    const ny = 2 * eps;
    const nz = hz0 - hz1;
    const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
    return { x: nx * inv, y: ny * inv, z: nz * inv };
  }

  function surfaceAt(x, z) {
    if (isInPond(x, z)) return 'water';
    for (let i = pads.length - 1; i >= 0; i--) {
      const p = pads[i];
      const b = p.bounds;
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (pointInPoly2D(x, z, p.contour)) return p.surface;
    }
    for (let i = 0; i < paths.length; i++) {
      const path = paths[i];
      const b = path.bounds;
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      const pts = path.points;
      const n = path.closed ? pts.length : pts.length - 1;
      for (let k = 0; k < n; k++) {
        const p0 = pts[k], p1 = pts[(k + 1) % pts.length];
        const hw = Math.max(0.4, ((p0[2] || 1.0) + (p1[2] || 1.0)) * 0.5);
        if (distToSegmentSq(x, z, p0[0], p0[1], p1[0], p1[1]) <= hw * hw) {
          return path.surface;
        }
      }
    }
    return defaultSurface;
  }

  /**
   * Computes a gentle obstacle repulsion vector away from pond, flowerbeds, and benches
   * so kids and roaming actors stay on walkable ground.
   */
  function avoidanceForce(x, z, margin = 0.6) {
    let fx = 0, fz = 0;
    if (pond) {
      const dx = x - pond.cx, dz = z - pond.cz;
      const d = Math.hypot(dx, dz) || 0.001;
      const avoidR = pond.r * 1.18 + margin;
      if (d < avoidR) {
        const push = (avoidR - d) / avoidR;
        fx += (dx / d) * push * 3.2;
        fz += (dz / d) * push * 3.2;
      }
    }
    for (let i = 0; i < beds.length; i++) {
      const bed = beds[i];
      const dx = x - bed.cx, dz = z - bed.cz;
      const d = Math.hypot(dx, dz) || 0.001;
      const avoidR = bed.r + margin * 0.7;
      if (d < avoidR) {
        const push = (avoidR - d) / avoidR;
        fx += (dx / d) * push * 2.2;
        fz += (dz / d) * push * 2.2;
      }
    }
    for (let i = 0; i < benches.length; i++) {
      const bn = benches[i];
      const dx = x - bn.x, dz = z - bn.z;
      const d = Math.hypot(dx, dz) || 0.001;
      const avoidR = bn.r + margin * 0.5;
      if (d < avoidR) {
        const push = (avoidR - d) / avoidR;
        fx += (dx / d) * push * 1.6;
        fz += (dz / d) * push * 1.6;
      }
    }
    return { fx, fz };
  }

  return {
    reset,
    registerObject,
    bermHeightAt,
    heightAt,
    normalAt,
    surfaceAt,
    isInPond,
    avoidanceForce,
    getPond: () => pond,
    getBerms: () => berms,
    getPaths: () => paths,
    getBeds: () => beds,
    getBenches: () => benches,
    getPads: () => pads,
  };
}

/* ── 3. Real Mechanical Physics Solver for Playground Equipment ───── */
/**
 * Tracks real physical state (angle/omega, displacement/vel) for every
 * swing pivot, carousel disc, spring rider, trampoline mat, and seesaw.
 * Kids and pointer flicks inject real impulses/torques; equipment coasts
 * naturally to rest and responds gently to the shared wind field.
 */
export function createEquipmentPhysics() {
  const states = new Map(); // mesh -> physState

  function registerSwing(pivot, { armL = 1.6, phase = 0, worldX = 0, worldZ = 0 } = {}) {
    states.set(pivot, {
      kind: 'swing',
      obj: pivot,
      armL: Math.max(0.9, armL),
      theta: 0.02 * Math.sin(phase),
      omega: 0,
      phase,
      worldX, worldZ,
      kidTorque: 0,
      lastDriven: -1,
    });
  }

  function registerCarousel(disc, { worldX = 0, worldZ = 0, initialOmega = 0.24 } = {}) {
    states.set(disc, {
      kind: 'carousel',
      obj: disc,
      angle: 0,
      omega: initialOmega,
      worldX, worldZ,
      kidTorque: 0,
      lastDriven: -1,
    });
  }

  function registerSpring(body, { phase = 0, worldX = 0, worldZ = 0, stiffness = 42, damping = 3.2 } = {}) {
    states.set(body, {
      kind: 'spring',
      obj: body,
      theta: 0,
      omega: 0,
      roll: 0,
      rollOmega: 0,
      stiffness,
      damping,
      phase,
      worldX, worldZ,
      kidTorque: 0,
      baseY: body.position ? body.position.y : 0.62,
      baseRotZ: body.rotation ? body.rotation.z : 0,
    });
  }

  function registerTrampoline(mat, { baseY = 0.16, worldX = 0, worldZ = 0 } = {}) {
    states.set(mat, {
      kind: 'tramp',
      obj: mat,
      disp: 0,     // negative = depressed downward
      vel: 0,
      baseY,
      worldX, worldZ,
      lastImpact: 0,
    });
  }

  function registerSeesaw(plank, { maxAngle = 0.36, phase = 0, worldX = 0, worldZ = 0 } = {}) {
    states.set(plank, {
      kind: 'seesaw',
      obj: plank,
      theta: 0.08 * Math.sin(phase),
      omega: 0,
      maxAngle,
      phase,
      worldX, worldZ,
      kidTorque: 0,
      occupied: 0,
    });
  }

  function getState(obj) {
    return states.get(obj) || null;
  }

  function clear() {
    states.clear();
  }

  function pruneDetached() {
    for (const [obj, st] of states) {
      let cur = obj;
      let attached = false;
      while (cur) {
        if (cur.isScene) { attached = true; break; }
        cur = cur.parent;
      }
      if (!attached && st.touched) states.delete(obj);
      if (attached) st.touched = true;
    }
  }

  /**
   * Injects an impulse into a physical equipment part (from kid push or user click).
   */
  function impulse(obj, amount = 1.0, extra = {}) {
    const st = states.get(obj);
    if (!st) return false;
    if (st.kind === 'swing') {
      const dir = Math.abs(st.omega) > 0.08 ? Math.sign(st.omega) : (st.theta >= 0 ? -1 : 1);
      st.omega = Math.max(-2.8, Math.min(2.8, st.omega + dir * amount * 1.15));
      return true;
    }
    if (st.kind === 'carousel') {
      const dir = extra.dir || (st.omega >= -0.05 ? 1 : -1);
      st.omega = Math.max(-3.6, Math.min(3.6, st.omega + dir * amount * 1.25));
      return true;
    }
    if (st.kind === 'spring') {
      const dir = extra.dir || (st.theta >= 0 ? -1 : 1);
      st.omega = Math.max(-6.5, Math.min(6.5, st.omega + dir * amount * 2.8));
      st.rollOmega = Math.max(-3.2, Math.min(3.2, st.rollOmega + (Math.random() - 0.5) * amount * 1.2));
      return true;
    }
    if (st.kind === 'tramp') {
      st.vel = Math.max(-3.5, st.vel - Math.abs(amount) * 1.35);
      return true;
    }
    if (st.kind === 'seesaw') {
      const side = extra.side != null ? extra.side : (st.theta >= 0 ? -1 : 1);
      st.omega = Math.max(-2.8, Math.min(2.8, st.omega + side * amount * 1.25));
      return true;
    }
    return false;
  }

  /**
   * Advances all registered equipment rigs using sub-stepped semi-implicit Euler
   * coupled to the unified windAt() field.
   */
  function step(dt, tSec) {
    if (!states.size || !(dt > 0)) return;
    const clamped = Math.min(0.05, dt);
    const subSteps = 2;
    const h = clamped / subSteps;

    for (let stepIdx = 0; stepIdx < subSteps; stepIdx++) {
      const ts = tSec + stepIdx * h;
      for (const st of states.values()) {
        const obj = st.obj;
        if (!obj || !obj.parent) continue;

        if (st.kind === 'swing') {
          // Real damped gravity pendulum + wind nudge + optional kid pump torque
          const w = windAt(st.worldX, st.worldZ, ts);
          const windTorque = (w.gust - 0.35) * 0.24 * Math.sin(ts * 1.35 + st.phase);
          const damp = st.kidTorque !== 0 ? 0.14 : 0.42;
          const alpha = -(GRAVITY / st.armL) * Math.sin(st.theta) - damp * st.omega + windTorque + st.kidTorque;
          st.omega += alpha * h;
          st.theta += st.omega * h;
          // Soft physical limit (~54 deg)
          if (st.theta > 0.96) { st.theta = 0.96; st.omega *= -0.35; }
          else if (st.theta < -0.96) { st.theta = -0.96; st.omega *= -0.35; }
          obj.rotation.x = -st.theta;
          st.kidTorque *= 0.85;
        } else if (st.kind === 'carousel') {
          // Rotational inertia + bearing friction
          const friction = 0.34;
          const alpha = st.kidTorque - friction * st.omega;
          st.omega += alpha * h;
          // Gentle breeze keeps empty carousel creeping faintly only on strong gusts
          if (Math.abs(st.omega) < 0.01 && Math.abs(st.kidTorque) < 0.001) st.omega = 0;
          st.angle = (st.angle + st.omega * h) % TAU;
          obj.rotation.y = -st.angle;
          st.kidTorque *= 0.8;
        } else if (st.kind === 'spring') {
          // Spring-damper rocking horse / rider with subtle wind flutter
          const w = windAt(st.worldX, st.worldZ, ts);
          const windKick = w.gust > 0.72 ? (w.gust - 0.72) * 0.4 * Math.sin(ts * 3.1 + st.phase) : 0;
          const alphaP = -st.stiffness * st.theta - st.damping * st.omega + st.kidTorque + windKick;
          st.omega += alphaP * h;
          st.theta = Math.max(-0.52, Math.min(0.52, st.theta + st.omega * h));
          const alphaR = -(st.stiffness * 1.15) * st.roll - (st.damping * 1.2) * st.rollOmega;
          st.rollOmega += alphaR * h;
          st.roll = Math.max(-0.22, Math.min(0.22, st.roll + st.rollOmega * h));
          obj.rotation.z = (st.baseRotZ || 0) + st.theta * 0.72;
          obj.rotation.x = st.roll;
          // Subtle coil compression as rider leans forward/back
          if (obj.position) {
            obj.position.y = st.baseY - Math.abs(Math.sin(st.theta)) * 0.065;
          }
          st.kidTorque *= 0.75;
        } else if (st.kind === 'tramp') {
          // Tensioned membrane spring-damper depression
          const k = 120, c = 9.2;
          const accel = -k * st.disp - c * st.vel;
          st.vel += accel * h;
          st.disp = Math.max(-0.14, Math.min(0.08, st.disp + st.vel * h));
          if (obj.position) obj.position.y = st.baseY + st.disp;
          // Scale Y slightly and radial stretch subtly on depression
          const stretch = 1 + Math.max(0, -st.disp) * 0.35;
          obj.scale.set(stretch, 1, stretch);
        } else if (st.kind === 'seesaw') {
          // Balanced beam with rubber ground bumpers
          const k = 4.6, damp = 1.65;
          const alpha = -k * st.theta - damp * st.omega + st.kidTorque;
          st.omega += alpha * h;
          st.theta += st.omega * h;
          if (st.theta > st.maxAngle) {
            st.theta = st.maxAngle;
            st.omega = st.omega > 0 ? -st.omega * 0.28 : st.omega; // cushioned rubber bumper
          } else if (st.theta < -st.maxAngle) {
            st.theta = -st.maxAngle;
            st.omega = st.omega < 0 ? -st.omega * 0.28 : st.omega;
          }
          obj.rotation.z = st.theta;
          st.kidTorque *= 0.8;
        }
      }
    }
  }

  return {
    registerSwing,
    registerCarousel,
    registerSpring,
    registerTrampoline,
    registerSeesaw,
    getState,
    impulse,
    step,
    pruneDetached,
    clear,
    size: () => states.size,
  };
}
