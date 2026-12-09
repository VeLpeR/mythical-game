#!/usr/bin/env node
/**
 * Fetches verified CC0 / open-source glTF 2.0 (.glb) assets from public
 * Khronos / Three.js / CC0 GitHub catalogs into assets/models/ and refreshes manifest.json.
 * Usage:
 *   node scripts/fetch-cc0-models.mjs                 (downloads sample CC0/Khronos GLBs)
 *   node scripts/fetch-cc0-models.mjs --manifest-only (scans local folders & updates manifest.json)
 *   node scripts/fetch-cc0-models.mjs --list          (prints catalog & drop-in slot names)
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
    rotateY: Math.PI,
    targetHeight: 1.92,
  },
  {
    dest: 'characters/enemy_jala_serpent.glb',
    url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/Fox/glTF-Binary/Fox.glb',
    license: 'CC0 / Khronos glTF-Sample-Assets (Rigged Creature Sample)',
    rotateY: 0,
    targetHeight: 1.75,
  },
  {
    dest: 'structures/signpost.glb',
    url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/Lantern/glTF-Binary/Lantern.glb',
    license: 'CC0 / Khronos glTF-Sample-Assets (Lantern Prop)',
    rotateY: 0,
    targetHeight: 2.6,
  },
];

const EXPECTED_SLOTS = {
  characters: [
    'player',
    'npc_acharya', 'npc_tvashta', 'npc_kesari', 'npc_vasuki',
    'enemy_asura_scout', 'enemy_rakshasa', 'enemy_agni_imp',
    'enemy_jala_serpent', 'enemy_vayu_harpy',
    'boss_vanguard_captain', 'boss_agni_guardian', 'boss_varuna_guardian',
    'boss_vayu_guardian', 'boss_kumbha_rakshasa', 'boss_takshaka_spawn',
    'boss_mahasura',
  ],
  structures: [
    'gurukul_hut', 'torana_gate', 'agni_shrine',
    'temple_gopuram', 'mossy_pillar', 'obsidian_pillar',
    'floating_bridge', 'signpost',
  ],
  weapons: ['khadga', 'gada', 'vajra_gada', 'nagastra', 'dhanush'],
};

async function downloadFile(url, destPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buf);
}

function rebuildManifest() {
  const files = [];
  const metadata = {};
  const catalogByDest = new Map(CC0_CATALOG.map((c) => [c.dest, c]));

  for (const sub of ['characters', 'structures', 'weapons']) {
    const dir = path.join(MODELS_DIR, sub);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      const lower = f.toLowerCase();
      if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
        const rel = `${sub}/${f}`;
        const url = `./assets/models/${rel}`;
        files.push(url);
        const cat = catalogByDest.get(rel);
        if (cat) {
          metadata[url] = {
            rotateY: cat.rotateY ?? 0,
            targetHeight: cat.targetHeight ?? undefined,
          };
        }
      }
    }
  }

  fs.writeFileSync(
    path.join(MODELS_DIR, 'manifest.json'),
    JSON.stringify({ files, metadata }, null, 2)
  );
  console.log(`Updated assets/models/manifest.json (${files.length} model(s) registered).`);
}

async function main() {
  if (process.argv.includes('--list')) {
    console.log('Drop-in GLB/GLTF slots under assets/models/:');
    for (const [folder, names] of Object.entries(EXPECTED_SLOTS)) {
      console.log(`  ${folder}/: ${names.map((n) => `${n}.glb`).join(', ')}`);
    }
    console.log('\nSuggested CC0 model sources: kayquer/kit-cidade-lowpoly, ToxSam/cc0-models-Polygonal-Mind, lucas-martinic/polyfork-catalog, KhronosGroup/glTF-Sample-Assets.');
    return;
  }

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
