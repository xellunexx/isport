/* ═══════════════════════════════════════════════════════════════════
   scene-style.js — Stylized "League of Legends" clarity layer
   Clean warm-key / cool-shadow lighting rig, crisp silhouette rim light,
   grounded contact shadow curve, and subtle per-unit PBR polish so
   every piece reads as an independent, sculpted physical object.
   ═══════════════════════════════════════════════════════════════════ */

export const STYLE_DAY = {
  hemiSky: '#a4cefa',
  hemiGround: '#4a5c3a',
  hemiIntensity: 0.72,
  sunColor: '#ffe0a3',
  sunIntensity: 2.95,
  sunPos: [28, 34, 22],
  sunShadowBias: -0.0004,
  sunShadowNormalBias: 0.04,
  sunShadowRadius: 2.2,
  fillColor: '#86b8eb',
  fillIntensity: 0.42,
  rimColor: '#fff0c4',
  rimIntensity: 0.72,
  exposure: 0.96,
  skyHex: '#d5e2ea',
};

export const STYLE_NIGHT = {
  hemiSky: '#1e3a5f',
  hemiGround: '#0f172a',
  hemiIntensity: 0.28,
  sunColor: '#94a3b8',
  sunIntensity: 0.14,
  fillColor: '#1e3a5f',
  fillIntensity: 0.08,
  rimColor: '#60a5fa',
  rimIntensity: 0.22,
  exposure: 0.72,
  skyHex: '#111d2d',
};

export const SELECT_COLORS = {
  hover: '#7dd3fc',
  hoverStrength: 0.08,
  active: '#38bdf8',
  activeStrength: 0.14,
};

/**
 * Contact shadow opacity & scale curve tuned so units feel unmistakably
 * grounded at rest and naturally soften/spread as they lift.
 */
export function styleContactShadow(elev) {
  const h = Math.max(0, Number.isFinite(elev) ? elev : 0);
  const fade = Math.min(0.82, h / 2.1);
  return {
    opacity: 0.56 * (1 - fade),
    scale: 1 + Math.min(0.55, h * 0.24),
  };
}

/**
 * Applies a restrained stylized roughness/env polish to unit materials once
 * so silhouettes catch the golden key light & cool sky rim cleanly without
 * flattening native textures or breaking shared material caching.
 */
export function polishUnitMaterials(root) {
  if (!root || typeof root.traverse !== 'function') return;
  root.traverse((obj) => {
    if (!obj || !obj.isMesh || !obj.material || obj.userData?.contactShadow) return;
    if (obj.userData?.dpStylePolished) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || !mat.isMeshStandardMaterial) continue;
      if (mat.roughness != null && mat.roughness > 0.92) {
        mat.roughness = 0.84;
      }
      if (mat.envMapIntensity == null || mat.envMapIntensity < 1.15) {
        mat.envMapIntensity = 1.18;
      }
    }
    obj.userData.dpStylePolished = true;
  });
}
