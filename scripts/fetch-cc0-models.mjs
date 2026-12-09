#!/usr/bin/env node
/**
 * Fetches verified CC0 / open-source glTF 2.0 (.glb) assets from public
 * Khronos / Three.js / CC0 GitHub catalogs into assets/models/ and refreshes manifest.json.
 * Usage:
 *   node scripts/fetch-cc0-models.mjs           (downloads sample CC0/Khronos GLBs)
 *   node scripts/fetch-cc0-models.mjs --manifest-only  (scans local folders only)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MODELS_DIR = path.join(ROOT, 'assets', 'models');

const CC0_CATALOG = [
  {
    dest: 'characters/player.glb',
    url: 'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Soldier.glb',
    license: 'CC0 / Three.js Examples (Rigged Humanoid)',
  },
];

async function downloadFile(url, destPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buf);
}

function rebuildManifest() {
  const files = [];
  for (const sub of ['characters', 'structures', 'weapons']) {
    const dir = path.join(MODELS_DIR, sub);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (f.toLowerCase().endsWith('.glb') || f.toLowerCase().endsWith('.gltf')) {
        files.push(`./assets/models/${sub}/${f}`);
      }
    }
  }
  fs.writeFileSync(path.join(MODELS_DIR, 'manifest.json'), JSON.stringify({ files }, null, 2));
  console.log(`Updated assets/models/manifest.json (${files.length} model(s) registered).`);
}

async function main() {
  const manifestOnly = process.argv.includes('--manifest-only');
  if (!manifestOnly) {
    for (const item of CC0_CATALOG) {
      const target = path.join(MODELS_DIR, item.dest);
      if (fs.existsSync(target)) {
        console.log(`Exists, skipping: ${item.dest}`);
        continue;
      }
      try {
        console.log(`Fetching ${item.dest} (${item.license})...`);
        await downloadFile(item.url, target);
        console.log(`Saved -> ${item.dest}`);
      } catch (err) {
        console.warn(`Skipped ${item.dest}: ${err.message}`);
      }
    }
  }
  rebuildManifest();
}

main();
