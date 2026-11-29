#!/usr/bin/env node
/**
 * compress_glb.mjs — Deployment optimizer for Infraconcept 3D .glb catalog.
 *
 * Compresses a source folder of .glb models into a CDN-ready output folder using
 * gltf-transform (Draco mesh compression + WebP texture compression + dedup/prune),
 * typically shrinking model payloads by 70-85% without mutating source files.
 *
 * Usage:
 *   node tools/compress_glb.mjs <srcDir> <outDir> [--limit N]
 *
 * Example (before uploading to Cloudflare R2 / CDN):
 *   node tools/compress_glb.mjs C:\lab\3wd\bulk\vinci_glb C:\lab\3wd\bulk\vinci_glb_cdn
 *
 * At runtime, set before sports-scene3d.js loads:
 *   window.THREE_DRACO_LOADER = DRACOLoader;
 *   window.IC_DRACO_PATH = '/assets/configurator/vendor/draco/';
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const srcDir = args[0];
const outDir = args[1];
const limitIdx = args.indexOf('--limit');
const limit = limitIdx >= 0 ? Math.max(1, parseInt(args[limitIdx + 1], 10) || 0) : Infinity;

if (!srcDir || !outDir) {
  console.error('Usage: node tools/compress_glb.mjs <srcDir> <outDir> [--limit N]');
  process.exit(1);
}
if (!fs.existsSync(srcDir)) {
  console.error('Source directory does not exist:', srcDir);
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

// Copy JSON manifests (featured.json, manifest.json, real-manifest.json) untouched
for (const f of fs.readdirSync(srcDir)) {
  if (f.endsWith('.json')) {
    fs.copyFileSync(path.join(srcDir, f), path.join(outDir, f));
  }
}

const glbs = fs.readdirSync(srcDir).filter((f) => f.toLowerCase().endsWith('.glb')).slice(0, limit);
console.log(`Optimizing ${glbs.length} .glb files from ${srcDir} -> ${outDir}...`);

let totalIn = 0, totalOut = 0, ok = 0, fail = 0;
for (let i = 0; i < glbs.length; i++) {
  const f = glbs[i];
  const src = path.join(srcDir, f);
  const dst = path.join(outDir, f);
  const szIn = fs.statSync(src).size;
  totalIn += szIn;
  const res = spawnSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['--yes', '@gltf-transform/cli', 'optimize', src, dst, '--compress', 'draco', '--texture-compress', 'webp'],
    { stdio: 'pipe', encoding: 'utf8' }
  );
  if (res.status === 0 && fs.existsSync(dst)) {
    const szOut = fs.statSync(dst).size;
    totalOut += szOut;
    ok++;
    if ((i + 1) % 25 === 0 || i + 1 === glbs.length) {
      const pct = totalIn ? ((1 - totalOut / totalIn) * 100).toFixed(1) : '0.0';
      console.log(`[${i + 1}/${glbs.length}] ${ok} ok, ${fail} fallback | ${(totalIn / 1e6).toFixed(1)} MB -> ${(totalOut / 1e6).toFixed(1)} MB (-${pct}%)`);
    }
  } else {
    fs.copyFileSync(src, dst);
    totalOut += szIn;
    fail++;
    console.warn(`Fallback (uncompressed copy) for ${f}: ${(res.stderr || '').trim().slice(0, 140)}`);
  }
}
const pct = totalIn ? ((1 - totalOut / totalIn) * 100).toFixed(1) : '0.0';
console.log(`\nDone: ${ok}/${glbs.length} Draco-compressed. Total: ${(totalIn / 1e6).toFixed(2)} MB -> ${(totalOut / 1e6).toFixed(2)} MB (-${pct}%).`);
