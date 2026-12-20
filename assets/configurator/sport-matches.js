/* ═══════════════════════════════════════════════════════════════════
   sport-matches.js — Real-Telemetry Live Match Simulator
   - Football (football11 11v11, football7 7v7, football5 5v5, multisport 3v3):
     Powered by REAL Metrica Sports Open Data (Sample_Game_1, frames 67099-68301,
     48.0s continuous open play, BOTH teams contesting & passing, 100% ball coverage,
     all 22 players actively moving 123–203 m!).
   - Basketball (5v5 full-court):
     Powered by REAL NBA SportVU 3D Tracking Data (0021500491 DAL at MIA, Q1,
     43.1s continuous end-to-end play with REAL 3D ball height z!).
   - Volleyball (6v6):
     Extended multi-pattern FIVB rally sequence (float serve, digs, middle quick,
     outside high ball, back-row pipe, double block, cross-court spikes).
   - Tennis (1v1):
     Extended 20-shot ATP-style rally (serve, crosscourt, inside-out, slice,
     approach volley, lob, overhead smash).
   ═══════════════════════════════════════════════════════════════════ */

import * as THREE from 'three';
import { FOOTBALL_TELEMETRY } from './telemetry-football.js?v=20261220p13';
import { BASKETBALL_TELEMETRY } from './telemetry-basketball.js?v=20261220p13';

const TAU = Math.PI * 2;
const HPI = Math.PI / 2;
const GRAVITY = 9.81;

export const MATCH_SPORTS = new Set([
  'football5', 'football7', 'football11', 'multisport',
  'basketball', 'volleyball', 'tennis',
]);

/* ── Shared Lightweight Geometry & Material Caches ───────────────── */
const GEO = new Map();
const MAT = new Map();

function gCache(key, make) {
  if (!GEO.has(key)) {
    const g = make();
    g.userData.__shared = true;
    GEO.set(key, g);
  }
  return GEO.get(key);
}

function mCache(hex, rough = 0.78, metal = 0.02) {
  const k = `${hex}|${rough}|${metal}`;
  if (!MAT.has(k)) {
    const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal });
    m.userData.__shared = true;
    MAT.set(k, m);
  }
  return MAT.get(k);
}

let _shadowTex = null;
function getContactTex() {
  if (_shadowTex) return _shadowTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, 'rgba(0,0,0,0.44)');
  gr.addColorStop(0.55, 'rgba(0,0,0,0.18)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.userData.__shared = true;
  _shadowTex = t;
  return t;
}

function makeBallMat(kind) {
  const k = 'ballMat|' + kind;
  if (MAT.has(k)) return MAT.get(k);
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const g = cv.getContext('2d');
  if (kind === 'football') {
    g.fillStyle = '#f8f9fa'; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#1b1e23';
    for (let y = 16; y < 128; y += 36) {
      for (let x = ((y / 36) % 2) * 24 + 16; x < 256; x += 48) {
        g.beginPath(); g.arc(x, y, 11, 0, TAU); g.fill();
      }
    }
  } else if (kind === 'basketball') {
    g.fillStyle = '#e07224'; g.fillRect(0, 0, 256, 128);
    g.strokeStyle = '#231c18'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(0, 64); g.lineTo(256, 64); g.stroke();
    g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 128); g.stroke();
    g.beginPath(); g.moveTo(192, 0); g.lineTo(192, 128); g.stroke();
    g.beginPath(); g.ellipse(64, 64, 34, 64, 0, 0, TAU); g.stroke();
  } else if (kind === 'volleyball') {
    g.fillStyle = '#f5f2e6'; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#255da8'; g.fillRect(0, 0, 84, 128);
    g.fillStyle = '#e8c43a'; g.fillRect(170, 0, 86, 128);
    g.strokeStyle = '#ffffff'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(84, 0); g.lineTo(84, 128); g.moveTo(170, 0); g.lineTo(170, 128); g.stroke();
  } else {
    g.fillStyle = '#d4ef3a'; g.fillRect(0, 0, 256, 128);
    g.strokeStyle = '#ffffff'; g.lineWidth = 5;
    g.beginPath(); g.arc(64, 64, 48, -1.1, 1.1); g.stroke();
    g.beginPath(); g.arc(192, 64, 48, Math.PI - 1.1, Math.PI + 1.1); g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.__shared = true;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: kind === 'tennis' ? 0.88 : 0.42, metalness: 0.04 });
  mat.userData.__shared = true;
  MAT.set(k, mat);
  return mat;
}

const SKIN_TONES = ['#f0c8a5', '#e0b08a', '#c98d62', '#a86f46', '#f5d3b3', '#8a5a3b'];
const HAIR_TONES = ['#241b14', '#4a3728', '#7a5230', '#c9a227', '#1a1a1a', '#8c4e2e'];

function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}
function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

/* ── Catmull-Rom Track Sampler for Silky 60fps Playback ──────────── */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function sampleTrack2D(flat, frames, fFloat, L, W) {
  const n = frames;
  const i1 = clamp(Math.floor(fFloat), 0, n - 1);
  const t = clamp(fFloat - i1, 0, 1);
  const i0 = Math.max(0, i1 - 1);
  const i2 = Math.min(n - 1, i1 + 1);
  const i3 = Math.min(n - 1, i1 + 2);
  const nx = catmullRom(flat[i0 * 2], flat[i1 * 2], flat[i2 * 2], flat[i3 * 2], t) / 10000;
  const nz = catmullRom(flat[i0 * 2 + 1], flat[i1 * 2 + 1], flat[i2 * 2 + 1], flat[i3 * 2 + 1], t) / 10000;
  return [(nx - 0.5) * L, (nz - 0.5) * W];
}

function sampleTrack3D(flat, frames, fFloat, L, W) {
  const n = frames;
  const i1 = clamp(Math.floor(fFloat), 0, n - 1);
  const t = clamp(fFloat - i1, 0, 1);
  const i0 = Math.max(0, i1 - 1);
  const i2 = Math.min(n - 1, i1 + 1);
  const i3 = Math.min(n - 1, i1 + 2);
  const nx = catmullRom(flat[i0 * 3], flat[i1 * 3], flat[i2 * 3], flat[i3 * 3], t) / 10000;
  const nz = catmullRom(flat[i0 * 3 + 1], flat[i1 * 3 + 1], flat[i2 * 3 + 1], flat[i3 * 3 + 1], t) / 10000;
  const ft = catmullRom(flat[i0 * 3 + 2], flat[i1 * 3 + 2], flat[i2 * 3 + 2], flat[i3 * 3 + 2], t) / 100;
  return [(nx - 0.5) * L, (nz - 0.5) * W, Math.max(0.145, ft * 0.3048)];
}

/* ── Articulated Lightweight Athlete Factory ─────────────────────── */
function makeAthlete(idx, opts) {
  const s = opts.scale || 1.0;
  const skinM = mCache(SKIN_TONES[(idx * 5 + opts.team * 3) % SKIN_TONES.length], 0.72);
  const jerseyM = mCache(opts.jersey, 0.76);
  const shortM = mCache(opts.shorts, 0.80);
  const sockM = mCache(opts.socks || opts.jersey, 0.82);
  const hairM = mCache(HAIR_TONES[(idx * 7 + opts.team) % HAIR_TONES.length], 0.90);
  const shoeM = mCache(opts.shoe || '#f2f3f5', 0.58);
  const eyeM = mCache('#1c1b1a', 0.35);

  const g = new THREE.Group();
  const refs = {};
  const sphG = gCache('sph', () => new THREE.SphereGeometry(1, 10, 8));
  const capBodyG = gCache('capB', () => new THREE.CapsuleGeometry(0.142, 0.28, 3, 8));
  const capShG = gCache('capS', () => new THREE.CapsuleGeometry(0.076, 0.24, 3, 8));
  const capArmUG = gCache('capAU', () => new THREE.CapsuleGeometry(0.044, 0.19, 3, 6));
  const capArmLG = gCache('capAL', () => new THREE.CapsuleGeometry(0.036, 0.17, 3, 6));
  const capThG = gCache('capTh', () => new THREE.CapsuleGeometry(0.062, 0.28, 3, 6));
  const capShnG = gCache('capShn', () => new THREE.CapsuleGeometry(0.047, 0.29, 3, 6));
  const hairG = gCache('hair', () => new THREE.SphereGeometry(0.122, 12, 8, 0, TAU, 0, 1.88));
  const shoeG = gCache('shoe', () => new THREE.BoxGeometry(0.095, 0.065, 0.21));
  const shadowG = gCache('pShad', () => {
    const pg = new THREE.PlaneGeometry(0.76, 0.76);
    pg.rotateX(-HPI);
    return pg;
  });
  if (!MAT.has('pShadowMat')) {
    const sm = new THREE.MeshBasicMaterial({ map: getContactTex(), transparent: true, opacity: 0.72, depthWrite: false });
    sm.userData.__shared = true;
    MAT.set('pShadowMat', sm);
  }

  const hipY = 0.90 * s;
  const pelvis = new THREE.Group();
  pelvis.position.y = hipY;
  g.add(pelvis);
  refs.pelvis = pelvis;
  refs.hipY = hipY;

  const hipMesh = new THREE.Mesh(sphG, shortM);
  hipMesh.scale.set(0.148 * s, 0.105 * s, 0.120 * s);
  pelvis.add(hipMesh);

  const torso = new THREE.Group();
  torso.position.y = 0.05 * s;
  pelvis.add(torso);
  refs.torso = torso;

  const chest = new THREE.Mesh(capBodyG, jerseyM);
  chest.position.y = 0.25 * s;
  chest.scale.set(1.04 * s, 1.0 * s, 0.80 * s);
  chest.castShadow = true;
  torso.add(chest);

  const shBar = new THREE.Mesh(capShG, jerseyM);
  shBar.rotation.z = HPI;
  shBar.position.y = 0.43 * s;
  shBar.scale.set(s, s, 0.90 * s);
  shBar.castShadow = true;
  torso.add(shBar);

  const bandG = gCache('band', () => new THREE.CylinderGeometry(0.146, 0.146, 0.08, 10));
  const band = new THREE.Mesh(bandG, mCache(opts.accent || '#ffffff', 0.7));
  band.scale.set(1.03 * s, s, 0.82 * s);
  band.position.y = 0.29 * s;
  torso.add(band);

  const head = new THREE.Group();
  head.position.y = 0.54 * s;
  torso.add(head);
  refs.head = head;
  const skull = new THREE.Mesh(sphG, skinM);
  skull.position.y = 0.14 * s;
  skull.scale.set(0.112 * s, 0.124 * s, 0.115 * s);
  skull.castShadow = true;
  head.add(skull);
  const hair = new THREE.Mesh(hairG, hairM);
  hair.position.set(0, 0.155 * s, -0.008 * s);
  hair.rotation.x = -0.22;
  hair.scale.setScalar(s);
  head.add(hair);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(sphG, eyeM);
    eye.position.set(side * 0.036 * s, 0.15 * s, 0.104 * s);
    eye.scale.setScalar(0.011 * s);
    head.add(eye);
  }

  for (const side of [-1, 1]) {
    const nm = side < 0 ? 'L' : 'R';
    const sh = new THREE.Group();
    sh.position.set(side * 0.195 * s, 0.43 * s, 0);
    torso.add(sh);
    const ua = new THREE.Mesh(capArmUG, jerseyM);
    ua.position.y = -0.11 * s; ua.scale.setScalar(s); sh.add(ua);
    const el = new THREE.Group();
    el.position.y = -0.24 * s; sh.add(el);
    const fa = new THREE.Mesh(capArmLG, skinM);
    fa.position.y = -0.10 * s; fa.scale.setScalar(s); el.add(fa);
    const hand = new THREE.Mesh(sphG, skinM);
    hand.position.y = -0.21 * s; hand.scale.setScalar(0.042 * s); el.add(hand);
    refs['sh' + nm] = sh; refs['el' + nm] = el;

    const hip = new THREE.Group();
    hip.position.set(side * 0.095 * s, -0.02 * s, 0);
    pelvis.add(hip);
    const th = new THREE.Mesh(capThG, shortM);
    th.position.y = -0.17 * s; th.scale.setScalar(s); hip.add(th);
    const kn = new THREE.Group();
    kn.position.y = -0.37 * s; hip.add(kn);
    const shin = new THREE.Mesh(capShnG, sockM);
    shin.position.y = -0.18 * s; shin.scale.setScalar(s); kn.add(shin);
    const shoe = new THREE.Mesh(shoeG, shoeM);
    shoe.position.set(0, -0.39 * s, 0.05 * s); shoe.scale.setScalar(s); kn.add(shoe);
    refs['hip' + nm] = hip; refs['kn' + nm] = kn;
  }

  if (opts.racket) {
    const rk = new THREE.Group();
    rk.position.set(0, -0.22 * s, 0.04 * s);
    rk.rotation.x = HPI * 0.72;
    const grip = new THREE.Mesh(gCache('rkG', () => new THREE.CylinderGeometry(0.015, 0.018, 0.24, 6)), mCache('#232528', 0.8));
    grip.position.y = -0.10; rk.add(grip);
    const frame = new THREE.Mesh(gCache('rkF', () => new THREE.TorusGeometry(0.145, 0.014, 6, 18)), mCache(opts.team === 0 ? '#1d4ed8' : '#dc2626', 0.4, 0.2));
    frame.position.y = -0.36; frame.scale.set(0.86, 1.18, 1); rk.add(frame);
    const strings = new THREE.Mesh(gCache('rkS', () => new THREE.CircleGeometry(0.138, 12)), mCache('#e8e5d8', 0.65));
    strings.position.y = -0.36; strings.scale.set(0.82, 1.12, 1); rk.add(strings);
    refs.elR.add(rk);
  }

  const shadow = new THREE.Mesh(shadowG, MAT.get('pShadowMat'));
  shadow.position.y = 0.015;
  return {
    group: g, shadow, refs,
    team: opts.team, role: opts.role || 'outfield',
    homeX: 0, homeZ: 0,
    x: 0, z: 0, y: 0,
    vx: 0, vz: 0,
    yaw: opts.team === 0 ? HPI : -HPI,
    phase: (idx * 1.37) % TAU,
    action: 'idle', actionT: 0, actionSide: 1,
  };
}

function makeBallMesh(kind, radius) {
  const geo = gCache('mball', () => new THREE.SphereGeometry(1, 16, 12));
  const mesh = new THREE.Mesh(geo, makeBallMat(kind));
  mesh.scale.setScalar(radius);
  mesh.castShadow = true;
  if (!MAT.has('bShadowMat')) {
    const sm = new THREE.MeshBasicMaterial({ map: getContactTex(), transparent: true, opacity: 0.58, depthWrite: false });
    sm.userData.__shared = true;
    MAT.set('bShadowMat', sm);
  }
  const shGeo = gCache('bShad', () => { const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-HPI); return pg; });
  const shadow = new THREE.Mesh(shGeo, MAT.get('bShadowMat'));
  shadow.position.y = 0.016;
  shadow.scale.setScalar(radius * 2.8);
  return { mesh, shadow, radius };
}

function facePlayer(p, targetYaw, dt, rate = 9.0) {
  const diff = wrapAngle(targetYaw - p.yaw);
  p.yaw = wrapAngle(p.yaw + diff * (1 - Math.exp(-rate * dt)));
}

function poseAthlete(p, speed, dt, tSec) {
  const r = p.refs;
  const moveT = clamp(speed / 4.8, 0, 1);
  if (speed > 0.28) p.phase += dt * (4.6 + speed * 2.05);
  else p.phase += dt * 1.9;

  const s = Math.sin(p.phase);
  const c = Math.cos(p.phase);
  const legAmp = 0.04 + moveT * 0.72;
  const armAmp = 0.05 + moveT * 0.64;
  const kneeBase = moveT < 0.2 ? 0.14 : 0.10;
  const lean = 0.04 + moveT * 0.17;
  const bob = moveT > 0.15 ? Math.abs(c) * 0.055 * moveT : Math.sin(tSec * 2.4 + p.phase) * 0.014;

  r.hipL.rotation.set(s * legAmp, 0, 0);
  r.hipR.rotation.set(-s * legAmp, 0, 0);
  r.knL.rotation.x = kneeBase + Math.max(0, -c) * 0.70 * moveT;
  r.knR.rotation.x = kneeBase + Math.max(0, c) * 0.70 * moveT;
  r.shL.rotation.set(-s * armAmp, 0, 0.08);
  r.shR.rotation.set(s * armAmp, 0, -0.08);
  r.elL.rotation.x = -0.35 - moveT * 0.56;
  r.elR.rotation.x = -0.35 - moveT * 0.56;
  r.torso.rotation.set(lean, -s * 0.08 * moveT, 0);

  if (p.actionT > 0) {
    p.actionT = Math.max(0, p.actionT - dt);
    const k = clamp(p.actionT / 0.42, 0, 1);
    const bell = Math.sin(k * Math.PI);
    if (p.action === 'kick') {
      r.hipR.rotation.x = -0.88 * bell + 0.35 * (1 - k);
      r.knR.rotation.x = 0.25 + 0.55 * k;
      r.shL.rotation.x = -0.65 * bell;
      r.torso.rotation.x = 0.18 * bell;
    } else if (p.action === 'shoot' || p.action === 'reach') {
      r.shR.rotation.set(-2.35 * bell, 0, -0.15);
      r.shL.rotation.set(-2.05 * bell, 0, 0.15);
      r.elR.rotation.x = -0.30; r.elL.rotation.x = -0.45;
      if (p.action === 'shoot') p.y = Math.max(p.y, Math.sin(k * Math.PI) * 0.44);
    } else if (p.action === 'dig') {
      r.torso.rotation.x = 0.42 * bell;
      r.shL.rotation.set(-1.15 * bell, 0.22, 0.14);
      r.shR.rotation.set(-1.15 * bell, -0.22, -0.14);
      r.elL.rotation.x = -0.10; r.elR.rotation.x = -0.10;
      r.knL.rotation.x = 0.48 * bell; r.knR.rotation.x = 0.48 * bell;
    } else if (p.action === 'set') {
      r.shL.rotation.set(-2.45 * bell, 0.25, 0.20);
      r.shR.rotation.set(-2.45 * bell, -0.25, -0.20);
      r.elL.rotation.x = -0.65 * bell; r.elR.rotation.x = -0.65 * bell;
      r.torso.rotation.x = -0.12 * bell;
    } else if (p.action === 'spike') {
      r.shR.rotation.set(-2.65 * bell + 0.4 * (1 - k), 0, -0.25);
      r.shL.rotation.set(-1.6 * bell, 0, 0.22);
      r.torso.rotation.x = -0.22 * bell + 0.32 * (1 - k);
    } else if (p.action === 'swing') {
      const side = p.actionSide || 1;
      const sw = Math.sin((1 - k) * Math.PI * 1.15 - 0.5);
      r.torso.rotation.y = side * sw * 0.65 * bell;
      r.shR.rotation.set(-1.25 * bell, side * sw * 0.9, -0.25);
      r.elR.rotation.x = -0.25;
      r.shL.rotation.set(-0.5 * bell, 0, 0.3);
    }
  } else if (p.action === 'dribble') {
    const db = Math.abs(Math.sin(tSec * 8.2));
    r.shR.rotation.set(-0.65 - db * 0.38, 0, -0.18);
    r.elR.rotation.x = -0.65 + db * 0.35;
  }

  r.pelvis.position.y = r.hipY + bob;
  p.group.position.set(p.x, p.y, p.z);
  p.group.rotation.y = p.yaw;
  p.shadow.position.set(p.x, 0.015, p.z);
  p.shadow.scale.setScalar(clamp(1 - p.y * 0.32, 0.55, 1.0));
}

function steerPlayer(p, tx, tz, maxSpeed, dt, players, sepRadius = 1.25, bounds = null) {
  const dx = tx - p.x, dz = tz - p.z;
  const dist = Math.hypot(dx, dz);
  let desVx = 0, desVz = 0;
  if (dist > 0.14) {
    const speed = Math.min(maxSpeed, maxSpeed * clamp(dist / 1.4, 0.28, 1.0));
    desVx = (dx / dist) * speed;
    desVz = (dz / dist) * speed;
  }
  if (players && sepRadius > 0) {
    const minD2 = sepRadius * sepRadius;
    for (let i = 0; i < players.length; i++) {
      const o = players[i];
      if (o === p) continue;
      const sx = p.x - o.x, sz = p.z - o.z;
      const d2 = sx * sx + sz * sz;
      if (d2 > 1e-4 && d2 < minD2) {
        const d = Math.sqrt(d2);
        const push = (1 - d / sepRadius) * 2.2;
        desVx += (sx / d) * push;
        desVz += (sz / d) * push;
      }
    }
  }
  const blend = 1 - Math.exp(-7.2 * dt);
  p.vx += (desVx - p.vx) * blend;
  p.vz += (desVz - p.vz) * blend;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  if (bounds) {
    p.x = clamp(p.x, bounds.minX, bounds.maxX);
    p.z = clamp(p.z, bounds.minZ, bounds.maxZ);
  }
  return Math.hypot(p.vx, p.vz);
}

/* ── Main Factory: createSportMatch(sport, L, W) ─────────────────── */
export function createSportMatch(sport, L, W) {
  const sKey = String(sport || '').toLowerCase();
  if (!MATCH_SPORTS.has(sKey)) return null;

  const group = new THREE.Group();
  group.name = 'sport-match-' + sKey;
  const players = [];

  // ── 1. FOOTBALL — REAL 48s Metrica Sports Tracking Telemetry! ────
  if (sKey === 'football11' || sKey === 'football7' || sKey === 'football5' || sKey === 'multisport') {
    const T = FOOTBALL_TELEMETRY;
    const countPerTeam = sKey === 'football11' ? 11 : sKey === 'football7' ? 7 : sKey === 'football5' ? 5 : 3;
    // Active outfielders are sorted by distance moved (index 0 = GK), so slice(0, countPerTeam) always gives GK + most dynamic players!
    const teamKits = [
      { jersey: '#1e4ea8', shorts: '#f1f5f9', socks: '#1e4ea8', accent: '#ffffff', gk: '#e6b422' },
      { jersey: '#d6453a', shorts: '#1f2937', socks: '#d6453a', accent: '#fde68a', gk: '#22a66f' },
    ];
    const tracks = [];
    for (let t = 0; t < 2; t++) {
      const raw = t === 0 ? T.home : T.away;
      const kit = teamKits[t];
      for (let i = 0; i < Math.min(countPerTeam, raw.length); i++) {
        const isGk = i === 0;
        const p = makeAthlete(i, {
          team: t,
          role: isGk ? 'gk' : 'outfield',
          jersey: isGk ? kit.gk : kit.jersey,
          shorts: isGk ? '#1e242b' : kit.shorts,
          socks: isGk ? kit.gk : kit.socks,
          accent: kit.accent,
          scale: 0.96 + ((i + t) % 3) * 0.03,
        });
        const [x0, z0] = sampleTrack2D(raw[i], T.frames, 0, L * 0.96, W * 0.94);
        p.x = x0; p.z = z0;
        players.push(p);
        tracks.push(raw[i]);
        group.add(p.group, p.shadow);
      }
    }
    const ballObj = makeBallMesh('football', 0.145);
    group.add(ballObj.mesh, ballObj.shadow);

    const dur = (T.frames - 1) * T.dt;
    let clock = 0;
    let prevBx = 0, prevBz = 0, prevBSpd = 0;
    let ballY = ballObj.radius;
    const blendTail = 1.6; // smooth cross-fade back to frame 0 so the 48s clip loops cleanly!

    return {
      group,
      update(dt, tSec) {
        clock = (clock + dt) % dur;
        const fFloat = clock / T.dt;
        const seamK = clock > (dur - blendTail)
          ? clamp((clock - (dur - blendTail)) / blendTail, 0, 1)
          : 0;
        const ease = seamK * seamK * (3 - 2 * seamK);

        let [bx, bz] = sampleTrack2D(T.ball, T.frames, fFloat, L * 0.96, W * 0.94);
        if (ease > 0) {
          const [bx0, bz0] = sampleTrack2D(T.ball, T.frames, 0, L * 0.96, W * 0.94);
          bx += (bx0 - bx) * ease;
          bz += (bz0 - bz) * ease;
        }
        const safeDt = Math.max(0.008, dt);
        const bvx = (bx - prevBx) / safeDt;
        const bvz = (bz - prevBz) / safeDt;
        const bSpd = Math.hypot(bvx, bvz);
        const bAccel = (bSpd - prevBSpd) / safeDt;
        prevBx = bx; prevBz = bz; prevBSpd = bSpd;

        // Realistic parabolic loft hint when ball speed jumps sharply (real pass/cross/shot!)
        const targetH = bSpd > 10.5 ? clamp((bSpd - 10.5) * 0.22, 0.145, 2.8) : 0.145;
        ballY += (targetH - ballY) * (1 - Math.exp(-7.5 * dt));

        // Detect kick moment -> trigger crisp kick animation on closest player!
        let kicker = null;
        if (bAccel > 18 && bSpd > 5.5) {
          let bestD = 2.0;
          for (const p of players) {
            const d = Math.hypot(p.x - bx, p.z - bz);
            if (d < bestD) { bestD = d; kicker = p; }
          }
          if (kicker) { kicker.action = 'kick'; kicker.actionT = 0.42; }
        }

        for (let i = 0; i < players.length; i++) {
          const p = players[i];
          let [tx, tz] = sampleTrack2D(tracks[i], T.frames, fFloat, L * 0.96, W * 0.94);
          if (ease > 0) {
            const [tx0, tz0] = sampleTrack2D(tracks[i], T.frames, 0, L * 0.96, W * 0.94);
            tx += (tx0 - tx) * ease;
            tz += (tz0 - tz) * ease;
          }
          const vx = (tx - p.x) / safeDt;
          const vz = (tz - p.z) / safeDt;
          const sp = Math.min(7.5, Math.hypot(vx, vz));
          p.x = tx; p.z = tz; p.vx = vx; p.vz = vz;

          const yawBall = Math.atan2(bx - p.x, bz - p.z);
          const yawMove = Math.atan2(vx, vz);
          facePlayer(p, sp > 1.25 ? yawMove : yawBall, dt, 10.5);
          poseAthlete(p, sp, dt, tSec);
        }

        ballObj.mesh.position.set(bx, ballY, bz);
        ballObj.mesh.rotation.z -= bvx * dt / ballObj.radius;
        ballObj.mesh.rotation.x += bvz * dt / ballObj.radius;
        ballObj.shadow.position.set(bx, 0.016, bz);
        ballObj.shadow.scale.setScalar(ballObj.radius * 2.8 * clamp(1 - ballY * 0.14, 0.45, 1));
      },
    };
  }

  // ── 2. BASKETBALL — REAL 43.1s NBA SportVU 3D Tracking Telemetry! ─
  if (sKey === 'basketball') {
    const T = BASKETBALL_TELEMETRY;
    const kits = [
      { jersey: '#d97706', shorts: '#1e293b', socks: '#f8fafc', accent: '#ffffff' },
      { jersey: '#0284c7', shorts: '#0f172a', socks: '#f8fafc', accent: '#fde047' },
    ];
    const tracks = [];
    for (let t = 0; t < 2; t++) {
      const raw = t === 0 ? T.home : T.away;
      for (let i = 0; i < Math.min(5, raw.length); i++) {
        const p = makeAthlete(i, { team: t, role: 'bball', ...kits[t], scale: 1.02 + (i === 4 ? 0.07 : i * 0.015) });
        const [x0, z0] = sampleTrack2D(raw[i], T.frames, 0, L * 0.96, W * 0.94);
        p.x = x0; p.z = z0;
        players.push(p);
        tracks.push(raw[i]);
        group.add(p.group, p.shadow);
      }
    }
    const ballObj = makeBallMesh('basketball', 0.145);
    group.add(ballObj.mesh, ballObj.shadow);

    const dur = (T.frames - 1) * T.dt;
    let clock = 0;
    const blendTail = 1.6;

    return {
      group,
      update(dt, tSec) {
        clock = (clock + dt) % dur;
        const fFloat = clock / T.dt;
        const seamK = clock > (dur - blendTail) ? clamp((clock - (dur - blendTail)) / blendTail, 0, 1) : 0;
        const ease = seamK * seamK * (3 - 2 * seamK);

        let [bx, bz, by] = sampleTrack3D(T.ball, T.frames, fFloat, L * 0.96, W * 0.94);
        if (ease > 0) {
          const [bx0, bz0, by0] = sampleTrack3D(T.ball, T.frames, 0, L * 0.96, W * 0.94);
          bx += (bx0 - bx) * ease;
          bz += (bz0 - bz) * ease;
          by += (by0 - by) * ease;
        }
        const safeDt = Math.max(0.008, dt);

        // Closest player to ball drives dribble / shoot / reach poses directly from real 3D ball height!
        let closest = players[0], closestD = Infinity;
        for (const p of players) {
          const d = Math.hypot(p.x - bx, p.z - bz);
          if (d < closestD) { closestD = d; closest = p; }
        }

        for (let i = 0; i < players.length; i++) {
          const p = players[i];
          let [tx, tz] = sampleTrack2D(tracks[i], T.frames, fFloat, L * 0.96, W * 0.94);
          if (ease > 0) {
            const [tx0, tz0] = sampleTrack2D(tracks[i], T.frames, 0, L * 0.96, W * 0.94);
            tx += (tx0 - tx) * ease;
            tz += (tz0 - tz) * ease;
          }
          const vx = (tx - p.x) / safeDt;
          const vz = (tz - p.z) / safeDt;
          const sp = Math.min(7.0, Math.hypot(vx, vz));
          p.x = tx; p.z = tz; p.vx = vx; p.vz = vz;

          if (p === closest && closestD < 1.35) {
            if (by > 2.1 && p.actionT <= 0) { p.action = 'shoot'; p.actionT = 0.45; }
            else if (by < 1.45) p.action = 'dribble';
          } else if (closestD < 2.2 && Math.hypot(p.x - bx, p.z - bz) < 2.0 && by > 2.2 && p.actionT <= 0) {
            p.action = 'reach'; p.actionT = 0.36;
          } else {
            p.action = 'idle';
          }

          facePlayer(p, Math.atan2(bx - p.x, bz - p.z), dt, 10.5);
          poseAthlete(p, sp, dt, tSec);
          if (p.y > 0 && p.actionT <= 0) p.y = Math.max(0, p.y - 2.4 * dt);
        }

        ballObj.mesh.position.set(bx, Math.max(ballObj.radius, by), bz);
        ballObj.mesh.rotation.x += dt * 4.5;
        ballObj.shadow.position.set(bx, 0.016, bz);
        ballObj.shadow.scale.setScalar(ballObj.radius * 2.8 * clamp(1 - by * 0.14, 0.40, 1));
      },
    };
  }

  // ── 3. VOLLEYBALL (6v6 = 12 players, extended 6-rally FIVB plays!) ──
  if (sKey === 'volleyball') {
    const sideSpots = [
      [0.14, -0.30, 'front'], [0.14, 0.0, 'setter'], [0.14, 0.30, 'front'],
      [0.34, -0.28, 'back'],  [0.38, 0.0, 'back'],   [0.34, 0.28, 'back'],
    ];
    const kits = [
      { jersey: '#0e7490', shorts: '#0f172a', socks: '#f8fafc', accent: '#ffffff' },
      { jersey: '#be123c', shorts: '#1e293b', socks: '#f8fafc', accent: '#fde68a' },
    ];
    for (let t = 0; t < 2; t++) {
      const sign = t === 0 ? -1 : 1;
      sideSpots.forEach(([xf, zf, role], idx) => {
        const p = makeAthlete(idx, { team: t, role, ...kits[t], scale: 0.98 + (role === 'front' ? 0.05 : 0) });
        p.homeX = sign * xf * L;
        p.homeZ = zf * W;
        p.x = p.homeX; p.z = p.homeZ;
        p.yaw = t === 0 ? HPI : -HPI;
        players.push(p);
        group.add(p.group, p.shadow);
      });
    }
    const ballObj = makeBallMesh('volleyball', 0.13);
    group.add(ballObj.mesh, ballObj.shadow);

    // Varied authentic attack script: outside high, quick middle, opposite right, pipe back-row, tip, crosscourt!
    const attacks = [
      { name: 'outside', peakSet: 3.9, targetZ: -0.32, spikePeak: 3.35, landX: 0.36, landZ: 0.28 },
      { name: 'middle',  peakSet: 2.95, targetZ: 0.0,  spikePeak: 3.05, landX: 0.29, landZ: -0.18 },
      { name: 'right',   peakSet: 3.85, targetZ: 0.32, spikePeak: 3.35, landX: 0.37, landZ: -0.26 },
      { name: 'pipe',    peakSet: 3.7,  targetZ: 0.02, spikePeak: 3.45, landX: 0.40, landZ: 0.05 },
      { name: 'tip',     peakSet: 3.6,  targetZ: -0.28, spikePeak: 3.15, landX: 0.16, landZ: -0.10 },
      { name: 'cross',   peakSet: 4.0,  targetZ: 0.30, spikePeak: 3.55, landX: 0.35, landZ: -0.34 },
    ];
    let atkIdx = 0;

    const ball = { x: -L * 0.38, y: 1.5, z: 0, vx: 0, vy: 0, vz: 0 };
    const r = { team: 0, touch: 0, targetX: 0, targetZ: 0, targetPlayer: null, flightDur: 0.8, elapsed: 0, curAtk: attacks[0] };
    const bounds = { minX: -L / 2 + 0.5, maxX: L / 2 - 0.5, minZ: -W / 2 + 0.5, maxZ: W / 2 - 0.5 };
    const pickRole = (team, role) => players.filter((p) => p.team === team && p.role === role);

    const launchArc = (toX, toZ, peakH, endY) => {
      const startY = ball.y;
      const upH = Math.max(0.35, peakH - startY);
      const downH = Math.max(0.35, peakH - endY);
      const vy = Math.sqrt(2 * GRAVITY * upH);
      const T = vy / GRAVITY + Math.sqrt(2 * downH / GRAVITY);
      ball.vx = (toX - ball.x) / T;
      ball.vz = (toZ - ball.z) / T;
      ball.vy = vy;
      r.targetX = toX; r.targetZ = toZ;
      r.flightDur = T; r.elapsed = 0;
    };

    const server = pickRole(0, 'back')[1] || players[0];
    ball.x = server.x; ball.y = 1.65; ball.z = server.z;
    const rec0 = pickRole(1, 'back')[0];
    r.team = 1; r.touch = 0; r.targetPlayer = rec0;
    server.action = 'spike'; server.actionT = 0.44;
    launchArc(rec0.homeX, rec0.homeZ, 4.5, 1.05);

    return {
      group,
      update(dt, tSec) {
        r.elapsed += dt;
        ball.vy -= GRAVITY * dt;
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        ball.z += ball.vz * dt;

        if (r.elapsed >= r.flightDur) {
          const hitP = r.targetPlayer;
          if (r.touch === 0) {
            const setter = pickRole(r.team, 'setter')[0] || players[0];
            if (hitP) { hitP.action = 'dig'; hitP.actionT = 0.42; }
            ball.x = r.targetX; ball.z = r.targetZ; ball.y = 1.15;
            r.curAtk = attacks[atkIdx++ % attacks.length];
            r.touch = 1; r.targetPlayer = setter;
            launchArc(setter.homeX, setter.homeZ, r.curAtk.peakSet, 2.28);
          } else if (r.touch === 1) {
            const atk = r.curAtk;
            const hitters = pickRole(r.team, atk.name === 'pipe' ? 'back' : 'front');
            const hitter = hitters.reduce((a, b) => Math.abs(a.homeZ - atk.targetZ * W) < Math.abs(b.homeZ - atk.targetZ * W) ? a : b);
            if (hitP) { hitP.action = 'set'; hitP.actionT = 0.38; }
            ball.x = r.targetX; ball.z = r.targetZ; ball.y = 2.28;
            r.touch = 2; r.targetPlayer = hitter;
            const sign = r.team === 0 ? -1 : 1;
            const setX = atk.name === 'pipe' ? sign * L * 0.22 : sign * L * 0.085;
            launchArc(setX, atk.targetZ * W, atk.peakSet - 0.15, 2.58);
          } else {
            const atk = r.curAtk;
            if (hitP) { hitP.action = 'spike'; hitP.actionT = 0.45; hitP.y = 0.56; }
            const nextTeam = r.team === 0 ? 1 : 0;
            const nextSign = nextTeam === 0 ? -1 : 1;
            for (const b of pickRole(nextTeam, 'front')) { b.action = 'set'; b.actionT = 0.42; b.y = 0.48; }
            const lx = nextSign * L * atk.landX;
            const lz = W * atk.landZ;
            const rec = players.filter((p) => p.team === nextTeam).reduce((a, b) => Math.hypot(a.homeX - lx, a.homeZ - lz) < Math.hypot(b.homeX - lx, b.homeZ - lz) ? a : b);
            ball.x = r.targetX; ball.z = r.targetZ; ball.y = 2.60;
            r.team = nextTeam; r.touch = 0; r.targetPlayer = rec;
            launchArc(lx, lz, atk.spikePeak, 1.08);
          }
        }

        for (const p of players) {
          if (p.y > 0) p.y = Math.max(0, p.y - 2.3 * dt);
          const isTarget = p === r.targetPlayer;
          const tx = isTarget ? r.targetX : p.homeX + Math.sin(tSec * 1.15 + p.phase) * 0.40;
          const tz = isTarget ? r.targetZ : p.homeZ + Math.cos(tSec * 1.05 + p.phase) * 0.42;
          const sp = steerPlayer(p, tx, tz, isTarget ? 5.1 : 2.9, dt, players, 1.12, bounds);
          facePlayer(p, p.team === 0 ? HPI : -HPI, dt, 10);
          poseAthlete(p, sp, dt, tSec);
        }

        ballObj.mesh.position.set(ball.x, Math.max(ballObj.radius, ball.y), ball.z);
        ballObj.mesh.rotation.x += dt * 5.0;
        ballObj.shadow.position.set(ball.x, 0.016, ball.z);
        ballObj.shadow.scale.setScalar(ballObj.radius * 2.8 * clamp(1 - ball.y * 0.14, 0.42, 1));
      },
    };
  }

  // ── 4. TENNIS (1v1 = 2 players, extended 20-shot ATP-style rally!) ─
  const kits = [
    { jersey: '#ffffff', shorts: '#1e3a8a', socks: '#f8fafc', accent: '#3b82f6' },
    { jersey: '#f8fafc', shorts: '#9f1239', socks: '#f8fafc', accent: '#fb7185' },
  ];
  for (let t = 0; t < 2; t++) {
    const sign = t === 0 ? -1 : 1;
    const p = makeAthlete(t, { team: t, role: 'tennis', ...kits[t], racket: true, scale: 1.0 });
    p.homeX = sign * (L * 0.46); p.homeZ = 0;
    p.x = p.homeX; p.z = 0;
    p.yaw = t === 0 ? HPI : -HPI;
    players.push(p);
    group.add(p.group, p.shadow);
  }
  const ballObj = makeBallMesh('tennis', 0.088);
  group.add(ballObj.mesh, ballObj.shadow);

  // Authentic 20-shot rally choreography (serve wide, crosscourt, inside-out, slice, drop, approach volley, lob, smash!)
  const rallyScript = [
    [0.36, 0.34, 2.05], [0.45, 0.28, 2.35], [0.44, -0.32, 2.25], [0.43, -0.30, 2.50],
    [0.45, 0.36, 2.20], [0.46, 0.18, 2.40], [0.42, -0.34, 2.15], [0.46, -0.10, 2.55],
    [0.24, 0.32, 1.95], [0.22, -0.26, 2.10], [0.46, 0.30, 4.65], [0.30, 0.16, 2.05], // drop + lob + smash!
    [0.46, -0.34, 2.40], [0.44, 0.22, 2.25], [0.45, 0.34, 2.30], [0.43, -0.26, 2.45],
    [0.47, -0.38, 2.15], [0.46, 0.04, 2.50], [0.44, 0.34, 2.20], [0.45, -0.18, 2.40],
  ];
  let shotIdx = 0;
  const ball = { x: -L * 0.44, y: 1.05, z: 0, vx: 0, vy: 0, vz: 0 };
  const tn = { targetTeam: 1, targetX: L * 0.42, targetZ: 1.8, flight: 1.1, elapsed: 0 };
  const bounds = { minX: -L / 2 - 1.8, maxX: L / 2 + 1.8, minZ: -W / 2 + 0.5, maxZ: W / 2 - 0.5 };

  const strikeBall = (fromP, nextTeam) => {
    const [xf, zf, peakY] = rallyScript[shotIdx++ % rallyScript.length];
    const sign = nextTeam === 0 ? -1 : 1;
    const destX = sign * (L * xf);
    const destZ = W * zf;
    const startY = peakY > 4.0 ? 1.15 : 0.96;
    const vy = Math.sqrt(2 * GRAVITY * (peakY - startY));
    const T = vy / GRAVITY + Math.sqrt(2 * (peakY - 0.96) / GRAVITY);
    ball.x = fromP.x + (sign * 0.45);
    ball.y = startY;
    ball.z = fromP.z + (destZ > fromP.z ? 0.25 : -0.25);
    ball.vx = (destX - ball.x) / T;
    ball.vz = (destZ - ball.z) / T;
    ball.vy = vy;
    fromP.action = peakY > 4.0 ? 'shoot' : 'swing';
    fromP.actionSide = (ball.z >= fromP.z) ? 1 : -1;
    fromP.actionT = 0.42;
    tn.targetTeam = nextTeam;
    tn.targetX = destX; tn.targetZ = destZ;
    tn.flight = T; tn.elapsed = 0;
  };
  strikeBall(players[0], 1);

  return {
    group,
    update(dt, tSec) {
      tn.elapsed += dt;
      ball.vy -= GRAVITY * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.z += ball.vz * dt;
      if (ball.y <= 0.088) {
        ball.y = 0.088;
        ball.vy = Math.abs(ball.vy) * 0.72;
      }

      if (tn.elapsed >= tn.flight) {
        strikeBall(players[tn.targetTeam], tn.targetTeam === 0 ? 1 : 0);
      }

      for (let t = 0; t < 2; t++) {
        const p = players[t];
        const isReceiver = t === tn.targetTeam;
        const tx = isReceiver ? tn.targetX : p.homeX;
        const tz = isReceiver ? tn.targetZ : tn.targetZ * 0.16;
        const sp = steerPlayer(p, tx, tz, isReceiver ? 6.0 : 3.1, dt, null, 0, bounds);
        facePlayer(p, t === 0 ? HPI : -HPI, dt, 12);
        poseAthlete(p, sp, dt, tSec);
      }

      ballObj.mesh.position.set(ball.x, ball.y, ball.z);
      ballObj.shadow.position.set(ball.x, 0.016, ball.z);
      ballObj.shadow.scale.setScalar(ballObj.radius * 3.0 * clamp(1 - ball.y * 0.16, 0.45, 1));
    },
  };
}
