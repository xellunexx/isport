/* ═══════════════════════════════════════════════════════════════════
   park-visuals.js — Frontier Lightweight Visual Layer for open_park
   - Custom GLSL water shader (two-wave normals, Fresnel sky reflection,
     sun specular, shallow/deep tint, shoreline shimmer, 6 live ripples)
   - Single-draw-call InstancedMesh grass tufts & pond reeds driven by
     the shared wind field purely on the GPU (zero per-frame JS loops)
   - Floating pond lily pads & blossoms that bob coherently with waves
   ═══════════════════════════════════════════════════════════════════ */

import * as THREE from 'three';

const TAU = Math.PI * 2;
const MAX_RIPPLES = 6;

function mulberry32(seed) {
  let a = (seed >>> 0) || 1337;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── 0. Shared Seamless Unified Park Lawn Texture (zero oval rings!) ─ */
let _unifiedLawnTex = null;
export function getUnifiedLawnTexture() {
  if (_unifiedLawnTex) return _unifiedLawnTex;
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const rnd = mulberry32(5519);

  // Clean sunlit European park green base
  g.fillStyle = '#5e8447';
  g.fillRect(0, 0, S, S);

  // Ultra-soft seamless sunlight & shade clouding (radial gradients — ZERO hard ellipses!)
  for (let i = 0; i < 28; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 68 + rnd() * 96;
    const bright = rnd() < 0.52;
    const rgb = bright ? '122,162,84' : '64,98,48';
    const alpha = 0.045 + rnd() * 0.035;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const gx = x + ox, gy = y + oy;
      if (gx + r < 0 || gx - r > S || gy + r < 0 || gy - r > S) continue;
      const grad = g.createRadialGradient(gx, gy, r * 0.05, gx, gy, r);
      grad.addColorStop(0, `rgba(${rgb},${alpha})`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grad;
      g.fillRect(gx - r, gy - r, r * 2, r * 2);
    }
  }

  // Subtle close-mown turf grain speckle (reads crisp up close, seamless from afar)
  for (let i = 0; i < 9500; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const s = 1 + rnd() * 2.1;
    g.fillStyle = rnd() < 0.5 ? '#4a7035' : (rnd() < 0.78 ? '#769c56' : '#85ab63');
    g.globalAlpha = 0.09 + rnd() * 0.11;
    g.fillRect(x, y, s, s * (0.9 + rnd() * 0.9));
  }
  g.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.userData.__shared = true;
  _unifiedLawnTex = tex;
  return tex;
}

export function buildNaturalContour(cx, cz, rx, rz, seed = 901, segs = 28) {
  const rnd = mulberry32(seed);
  const p1 = rnd() * TAU, p2 = rnd() * TAU, p3 = rnd() * TAU;
  const pts = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * TAU;
    const wob = 1.0 + 0.13 * Math.sin(a * 2 + p1) + 0.08 * Math.sin(a * 3 + p2) + 0.04 * Math.cos(a * 5 + p3);
    pts.push([cx + Math.cos(a) * rx * wob, cz + Math.sin(a) * rz * wob]);
  }
  return pts;
}

/* ── 1. Frontier GLSL Pond Water Shader ───────────────────────────── */
export function createPondWaterController(contour, center, radius) {
  // Precompute approximate normalised shoreline factor on vertex positions
  // so shallow turquoise edges blend naturally into a deeper pond center.
  const rippleArr = [];
  for (let i = 0; i < MAX_RIPPLES; i++) {
    rippleArr.push(new THREE.Vector4(0, 0, -100, 0)); // x, z, startTime, strength
  }
  let rippleCursor = 0;

  const uniforms = {
    uTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(Math.cos(0.42), Math.sin(0.42)) },
    uWindStrength: { value: 0.7 },
    uSunDir: { value: new THREE.Vector3(0.56, 0.68, 0.44).normalize() },
    uSunColor: { value: new THREE.Color('#ffe8b8') },
    uSkyColor: { value: new THREE.Color('#b6d8ee') },
    uShallowColor: { value: new THREE.Color('#69b3c4') },
    uDeepColor: { value: new THREE.Color('#275d72') },
    uFoamColor: { value: new THREE.Color('#e9f5f8') },
    uCenter: { value: new THREE.Vector2(center[0] || 0, center[1] || 0) },
    uRadius: { value: Math.max(1.2, radius || 3.5) },
    uRipples: { value: rippleArr },
    uNight: { value: 0.0 },
  };

  const vertexShader = /* glsl */ `
    uniform float uTime;
    uniform vec2 uWindDir;
    uniform float uWindStrength;
    uniform vec4 uRipples[${MAX_RIPPLES}];
    varying vec3 vWorldPos;
    varying vec3 vLocalPos;
    varying float vWaveH;

    void main() {
      vec3 p = position;
      vec4 wp = modelMatrix * vec4(p, 1.0);

      // Gentle wind-driven surface swell (kept shallow so surface never clips the pond basin)
      float d1 = dot(wp.xz, uWindDir);
      float d2 = dot(wp.xz, vec2(-uWindDir.y, uWindDir.x));
      float h = sin(d1 * 1.45 - uTime * 2.15) * 0.008 * uWindStrength
              + cos(d2 * 2.15 - uTime * 1.65) * 0.005 * uWindStrength;

      // Interactive concentric ripples (clicks / ball splashes)
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        vec4 r = uRipples[i];
        float age = uTime - r.z;
        if (age > 0.0 && age < 4.2 && r.w > 0.0) {
          float dist = length(wp.xz - r.xy);
          float front = age * 2.1;
          float env = exp(-pow(dist - front, 2.0) * 1.8) * exp(-age * 0.85) * r.w;
          h += sin((dist - front) * 11.0) * env * 0.018;
        }
      }

      wp.y += max(-0.008, h);
      vWorldPos = wp.xyz;
      vLocalPos = p;
      vWaveH = h;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform vec2 uWindDir;
    uniform float uWindStrength;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uSkyColor;
    uniform vec3 uShallowColor;
    uniform vec3 uDeepColor;
    uniform vec3 uFoamColor;
    uniform vec2 uCenter;
    uniform float uRadius;
    uniform vec4 uRipples[${MAX_RIPPLES}];
    uniform float uNight;
    varying vec3 vWorldPos;
    varying vec3 vLocalPos;
    varying float vWaveH;

    // Lightweight analytic dual-wave height derivative for crisp moving normals
    float waveField(vec2 p) {
      vec2 w1 = uWindDir * 1.35;
      vec2 w2 = vec2(-uWindDir.y * 0.82 + uWindDir.x * 0.57, uWindDir.x * 0.82 + uWindDir.y * 0.57) * 2.15;
      vec2 w3 = vec2(uWindDir.y, -uWindDir.x) * 3.4;
      float s = 0.0;
      s += sin(dot(p, w1) - uTime * 1.85) * 0.45;
      s += sin(dot(p, w2) - uTime * 2.35 + 1.4) * 0.30;
      s += cos(dot(p, w3) + uTime * 1.55) * 0.16;

      // Add live interactive ripple rings into fragment normal for crisp sparkle!
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        vec4 r = uRipples[i];
        float age = uTime - r.z;
        if (age > 0.0 && age < 4.2 && r.w > 0.0) {
          float dist = length(p - r.xy);
          float front = age * 2.1;
          float env = exp(-pow(dist - front, 2.0) * 1.9) * exp(-age * 0.82) * r.w;
          s += sin((dist - front) * 12.5) * env * 2.6;
        }
      }
      return s * (0.55 + 0.55 * uWindStrength);
    }

    void main() {
      float eps = 0.08;
      float hL = waveField(vWorldPos.xz - vec2(eps, 0.0));
      float hR = waveField(vWorldPos.xz + vec2(eps, 0.0));
      float hD = waveField(vWorldPos.xz - vec2(0.0, eps));
      float hU = waveField(vWorldPos.xz + vec2(0.0, eps));
      vec3 N = normalize(vec3((hL - hR) * 0.24, 1.0, (hD - hU) * 0.24));

      vec3 V = normalize(cameraPosition - vWorldPos);
      vec3 L = normalize(uSunDir);
      vec3 H = normalize(L + V);

      // Schlick Fresnel sky reflection
      float ndv = max(dot(N, V), 0.0);
      float fresnel = 0.08 + 0.86 * pow(1.0 - ndv, 3.8);

      // Shallow-to-deep depth tint from approximate radial distance
      float rNorm = clamp(length(vWorldPos.xz - uCenter) / max(1.0, uRadius), 0.0, 1.0);
      float depthFactor = smoothstep(0.98, 0.18, rNorm);
      vec3 bodyCol = mix(uShallowColor, uDeepColor, depthFactor);

      // Soft bright shore caustic/foam band near the bank
      float shoreNoise = 0.5 + 0.5 * sin(vWorldPos.x * 2.6 + uTime * 1.1) * cos(vWorldPos.z * 2.4 - uTime * 0.9);
      float foam = smoothstep(0.76, 0.97, rNorm + shoreNoise * 0.08);

      // Mix water body with reflected sky gradient
      vec3 skyRefl = mix(uSkyColor * 0.86, uSkyColor * 1.12, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
      vec3 col = mix(bodyCol, skyRefl, fresnel * mix(0.72, 0.42, uNight));

      // Crisp sun specular sparkle + soft crest sheen
      float spec = pow(max(dot(N, H), 0.0), 110.0) * (1.0 - uNight * 0.82);
      float broadSpec = pow(max(dot(N, H), 0.0), 18.0) * 0.16 * (1.0 - uNight * 0.78);
      col += uSunColor * (spec * 1.45 + broadSpec);

      // Night darkening with subtle moonlight sheen
      col *= mix(1.0, 0.34, uNight);

      // Ripple crest foam shimmer
      float rippleFoam = clamp(abs(vWaveH) * 14.0, 0.0, 1.0) * 0.18;
      col = mix(col, uFoamColor * mix(1.0, 0.35, uNight), clamp(foam * 0.42 + rippleFoam, 0.0, 0.58));

      // Soft translucent edge near shallow bank
      float alpha = mix(0.72, 0.93, depthFactor);
      gl_FragColor = vec4(col, alpha);
    }
  `;

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  function spawnRipple(worldX, worldZ, strength = 1.0) {
    const slot = rippleArr[rippleCursor];
    slot.set(worldX, worldZ, uniforms.uTime.value, Math.max(0.2, Math.min(2.0, strength)));
    rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
  }

  function update(tSec, windInfo, env) {
    uniforms.uTime.value = tSec;
    if (windInfo) {
      uniforms.uWindDir.value.set(windInfo.dirX || 0.9, windInfo.dirZ || 0.4).normalize();
      uniforms.uWindStrength.value = windInfo.strength != null ? windInfo.strength : 0.7;
    }
    if (env) {
      if (env.sunDir) uniforms.uSunDir.value.copy(env.sunDir).normalize();
      if (env.sunColor) uniforms.uSunColor.value.copy(env.sunColor);
      if (env.skyColor) uniforms.uSkyColor.value.copy(env.skyColor);
      if (env.night != null) uniforms.uNight.value = env.night;
    }
  }

  return { material, uniforms, spawnRipple, update };
}

/* ── 2. Floating Pond Lily Pads & Blossoms ────────────────────────── */
export function buildPondLilies(pondCenter, pondRadius, seed = 1337) {
  const grp = new THREE.Group();
  grp.name = 'pond-lilies';
  const rnd = mulberry32(seed ^ 0x4b1d);
  const padCount = Math.max(4, Math.min(9, Math.round(pondRadius * 1.45)));
  const padGeo = new THREE.CircleGeometry(1, 14, 0.25, TAU - 0.5);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({ color: '#4d7c46', roughness: 0.65, metalness: 0.04, side: THREE.DoubleSide });
  const petalGeo = new THREE.ConeGeometry(0.055, 0.09, 6);
  const flowerMatA = new THREE.MeshStandardMaterial({ color: '#f7d6e0', roughness: 0.58 });
  const flowerMatB = new THREE.MeshStandardMaterial({ color: '#fff8e1', roughness: 0.55 });
  const items = [];
  for (let i = 0; i < padCount; i++) {
    const a = (i / padCount) * TAU + (rnd() - 0.5) * 0.55;
    const dist = pondRadius * (0.28 + rnd() * 0.44);
    const x = pondCenter[0] + Math.cos(a) * dist;
    const z = pondCenter[1] + Math.sin(a) * dist;
    const r = 0.19 + rnd() * 0.16;
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(x, 0.022, z);
    pad.scale.setScalar(r);
    pad.rotation.y = rnd() * TAU;
    pad.receiveShadow = true;
    grp.add(pad);
    const phase = rnd() * TAU;
    items.push({ obj: pad, baseY: 0.022, baseYaw: pad.rotation.y, phase, x, z });
    if (rnd() < 0.45) {
      const fl = new THREE.Mesh(petalGeo, i % 2 === 0 ? flowerMatA : flowerMatB);
      fl.position.set(0, 0.038 / r, 0);
      fl.scale.setScalar(1 / Math.max(0.18, r) * 0.9);
      fl.rotation.x = Math.PI;
      pad.add(fl);
    }
  }
  grp.userData.update = (tSec, windStrength = 0.7) => {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      it.obj.position.y = it.baseY + Math.sin(tSec * 1.6 + it.phase) * 0.008 * (0.6 + windStrength * 0.5);
      it.obj.rotation.z = Math.sin(tSec * 1.3 + it.phase) * 0.04 * windStrength;
      it.obj.rotation.y = it.baseYaw + Math.sin(tSec * 0.45 + it.phase) * 0.06;
    }
  };
  return grp;
}

/* ── 3. GPU-Driven Lush Shoreline Reeds & Border Clumps (1 draw call) ── */
function createTuftGeometry() {
  // Lush soft fan clump of 6 curved broad blades (zero dark needle look)
  const positions = [];
  const uvs = [];
  const count = 6;
  const wBase = 0.068;
  const hBase = 0.34;
  for (let b = 0; b < count; b++) {
    const a = (b / count) * TAU + (b % 2) * 0.22;
    const ca = Math.cos(a), sa = Math.sin(a);
    const outLean = 0.14 + (b % 3) * 0.05;
    const h = hBase * (0.78 + (b % 3) * 0.14);
    const x0 = -ca * wBase, z0 = -sa * wBase;
    const x1 =  ca * wBase, z1 =  sa * wBase;
    const mx0 = -ca * wBase * 0.72 - sa * outLean * 0.55;
    const mz0 = -sa * wBase * 0.72 + ca * outLean * 0.55;
    const mx1 =  ca * wBase * 0.72 - sa * outLean * 0.55;
    const mz1 =  sa * wBase * 0.72 + ca * outLean * 0.55;
    const tx = -sa * outLean * 1.35;
    const tz =  ca * outLean * 1.35;
    positions.push(x0, 0, z0, x1, 0, z1, mx1, h * 0.58, mz1);
    uvs.push(0, 0, 1, 0, 1, 0.58);
    positions.push(x0, 0, z0, mx1, h * 0.58, mz1, mx0, h * 0.58, mz0);
    uvs.push(0, 0, 1, 0.58, 0, 0.58);
    positions.push(mx0, h * 0.58, mz0, mx1, h * 0.58, mz1, tx, h, tz);
    uvs.push(0, 0.58, 1, 0.58, 0.5, 1.0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

export function buildParkGrassField(terrainField, L, W, seed = 7821) {
  const grp = new THREE.Group();
  grp.name = 'park-grass-field';
  const rnd = mulberry32(seed ^ 0x7a33);
  const Fx = L / 2 - 0.8;
  const Fz = W / 2 - 0.8;

  const grassUniforms = {
    uTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(Math.cos(0.42), Math.sin(0.42)) },
    uWindStrength: { value: 0.7 },
    uNight: { value: 0.0 },
  };

  const grassMat = new THREE.ShaderMaterial({
    uniforms: grassUniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec2 uWindDir;
      uniform float uWindStrength;
      varying float vTip;
      varying vec3 vColor;

      void main() {
        vTip = uv.y;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(0.36, 0.52, 0.25);
        #endif
        vec3 p = position;
        vec4 worldOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float proj = dot(worldOrigin.xz, uWindDir);
        float wave = sin(uTime * 1.45 - proj * 0.28 + worldOrigin.x * 0.13) * 0.65
                   + sin(uTime * 2.65 - proj * 0.52) * 0.35;
        float bend = uv.y * uv.y * (0.03 + 0.09 * uWindStrength) * (0.45 + 0.55 * wave);
        p.x += uWindDir.x * bend;
        p.z += uWindDir.y * bend;
        p.y *= (1.0 - abs(bend) * 0.16);
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying float vTip;
      varying vec3 vColor;
      void main() {
        // Harmonious sunlit blade gradient matching the richer lawn albedo (NO black roots!)
        vec3 root = vColor * 0.88;
        vec3 tip = vColor * vec3(1.16, 1.15, 0.90);
        vec3 col = mix(root, tip, smoothstep(0.0, 0.92, vTip));
        col *= mix(1.0, 0.30, uNight);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });

  const tuftGeo = createTuftGeometry();
  const candidates = [];
  const dummy = new THREE.Object3D();
  // Matched directly to the enriched #5a7f42 lawn & natural reed banks
  const paletteGrass = ['#5a7f42', '#648948', '#52763c', '#6c9150'];
  const paletteReed = ['#4a6f3a', '#557a41', '#608647', '#6c8d4c'];
  const tmpColor = new THREE.Color();

  // 1) Lush reed clusters hugging the natural pond shoreline (in tight botanical pockets, NOT scattered singles)
  const pond = terrainField.getPond();
  if (pond && Array.isArray(pond.contour)) {
    const step = Math.max(1, Math.floor(pond.contour.length / 18));
    for (let i = 0; i < pond.contour.length; i += step) {
      if (rnd() > 0.62) continue;
      const pt = pond.contour[i];
      const dx = pt[0] - pond.cx, dz = pt[1] - pond.cz;
      const dl = Math.hypot(dx, dz) || 1;
      for (let k = 0; k < 5; k++) {
        const out = 0.16 + rnd() * 0.58;
        const spread = (rnd() - 0.5) * 0.95;
        const rx = pt[0] + (dx / dl) * out - (dz / dl) * spread;
        const rz = pt[1] + (dz / dl) * out + (dx / dl) * spread;
        if (terrainField.isInPond(rx, rz)) continue;
        candidates.push({ x: rx, z: rz, s: 1.0 + rnd() * 0.55, sy: 1.35 + rnd() * 1.15, reed: true });
      }
    }
  }

  // 2) Ornamental soft grass clusters nestled tightly around flowerbed contours
  const beds = terrainField.getBeds();
  for (const bed of beds) {
    const pts = bed.contour || [];
    for (let i = 0; i < pts.length; i += 2) {
      const pt = pts[i];
      const dx = pt[0] - bed.cx, dz = pt[1] - bed.cz;
      const dl = Math.hypot(dx, dz) || 1;
      for (let k = 0; k < 2; k++) {
        const rx = pt[0] + (dx / dl) * (0.12 + rnd() * 0.28) + (rnd() - 0.5) * 0.25;
        const rz = pt[1] + (dz / dl) * (0.12 + rnd() * 0.28) + (rnd() - 0.5) * 0.25;
        if (Math.abs(rx) > Fx || Math.abs(rz) > Fz) continue;
        if (terrainField.surfaceAt(rx, rz) !== 'grass') continue;
        candidates.push({ x: rx, z: rz, s: 0.95 + rnd() * 0.45, sy: 0.72 + rnd() * 0.48, reed: false });
      }
    }
  }

  if (candidates.length) {
    const inst = new THREE.InstancedMesh(tuftGeo, grassMat, candidates.length);
    inst.receiveShadow = false;
    inst.castShadow = false;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const y = Math.max(-0.014, terrainField.heightAt(c.x, c.z) - 0.010);
      dummy.position.set(c.x, y, c.z);
      dummy.rotation.set((rnd() - 0.5) * 0.06, rnd() * TAU, (rnd() - 0.5) * 0.06);
      dummy.scale.set(c.s, c.sy, c.s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      const pal = c.reed ? paletteReed : paletteGrass;
      tmpColor.set(pal[Math.floor(rnd() * pal.length)]);
      inst.setColorAt(i, tmpColor);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    grp.add(inst);
  }

  grp.userData.update = (tSec, windInfo, nightMix = 0) => {
    grassUniforms.uTime.value = tSec;
    if (windInfo) {
      grassUniforms.uWindDir.value.set(windInfo.dirX || 0.9, windInfo.dirZ || 0.4).normalize();
      grassUniforms.uWindStrength.value = windInfo.strength != null ? windInfo.strength : 0.7;
    }
    grassUniforms.uNight.value = nightMix;
  };

  return grp;
}

/* ── 4. Lightweight Airborne Wind Layer (Drifting Leaves & Motes) ─── */
export function buildWindAtmosphere(L = 60, W = 40, seed = 4421) {
  const grp = new THREE.Group();
  grp.name = 'park-wind-fx';
  const rnd = mulberry32(seed ^ 0x77b1);
  const count = 64;
  // Tiny diamond leaf / petal quad (2 triangles!)
  const leafGeo = new THREE.ShapeGeometry((() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.13);
    s.quadraticCurveTo(0.085, 0.02, 0, -0.11);
    s.quadraticCurveTo(-0.085, 0.02, 0, 0.13);
    return s;
  })());
  const leafMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const inst = new THREE.InstancedMesh(leafGeo, leafMat, count);
  inst.frustumCulled = false;
  inst.renderOrder = 4;

  const halfX = L * 0.62;
  const halfZ = W * 0.62;
  const items = [];
  const palette = ['#d68f3c', '#c9a648', '#83a854', '#e8d474', '#f2e8c4', '#72944a'];
  const c = new THREE.Color();
  const dummy = new THREE.Object3D();

  for (let i = 0; i < count; i++) {
    const isMote = i % 3 === 0;
    const it = {
      x: (rnd() * 2 - 1) * halfX,
      y: 0.55 + rnd() * 6.8,
      z: (rnd() * 2 - 1) * halfZ,
      rx: rnd() * TAU,
      ry: rnd() * TAU,
      rz: rnd() * TAU,
      spinX: (rnd() - 0.5) * 3.2,
      spinY: (rnd() - 0.5) * 2.8,
      spinZ: (rnd() - 0.5) * 2.4,
      speed: isMote ? (0.95 + rnd() * 0.65) : (1.15 + rnd() * 0.85),
      scale: isMote ? (0.42 + rnd() * 0.35) : (0.95 + rnd() * 0.85),
      phase: rnd() * TAU,
    };
    items.push(it);
    c.set(isMote ? '#f7f2dc' : palette[i % palette.length]);
    inst.setColorAt(i, c);
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(it.rx, it.ry, it.rz);
    dummy.scale.setScalar(it.scale);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  grp.add(inst);

  grp.userData.update = (tSec, dt, windAtFn, nightMix = 0) => {
    const step = Math.min(0.05, Math.max(0.001, dt || 0.016));
    leafMat.opacity = 0.82 * (1 - nightMix * 0.58);
    for (let i = 0; i < count; i++) {
      const it = items[i];
      const w = windAtFn ? windAtFn(it.x, it.z, tSec) : { vx: 1.0, vz: 0.4, strength: 0.8, gust: 0.4 };
      const swirl = Math.sin(tSec * 2.1 + it.phase);
      it.x += (w.vx * 2.45 * it.speed + swirl * 0.28) * step;
      it.z += (w.vz * 2.45 * it.speed + Math.cos(tSec * 1.7 + it.phase) * 0.28) * step;
      it.y += (Math.sin(tSec * 1.35 + it.phase) * 0.42 - 0.14 + w.gust * 0.24) * step;

      if (it.x > halfX) it.x -= halfX * 2;
      else if (it.x < -halfX) it.x += halfX * 2;
      if (it.z > halfZ) it.z -= halfZ * 2;
      else if (it.z < -halfZ) it.z += halfZ * 2;
      if (it.y < 0.28) it.y = 5.4 + ((i * 1.7) % 2.4);
      else if (it.y > 8.2) it.y = 0.7;

      const spinBoost = 0.65 + w.strength * 1.1;
      it.rx += it.spinX * spinBoost * step;
      it.ry += it.spinY * spinBoost * step;
      it.rz += it.spinZ * spinBoost * step;

      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.rx, it.ry, it.rz);
      dummy.scale.setScalar(it.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  };

  return grp;
}

