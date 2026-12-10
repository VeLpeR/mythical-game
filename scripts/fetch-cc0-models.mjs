#!/usr/bin/env node
/**
 * Fetches verified CC0 / CC-BY-4.0 (no attribution required) glTF 2.0 (.glb) assets
 * from Polyfork / Khronos / Three.js public catalogs into assets/models/ and updates manifest.json.
 * Usage:
 *   node scripts/fetch-cc0-models.mjs                 (downloads full 3D GLB pack)
 *   node scripts/fetch-cc0-models.mjs --manifest-only (scans local folders & updates manifest.json)
 *   node scripts/fetch-cc0-models.mjs --list          (prints catalog & drop-in slot names)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const MODELS_DIR = path.join(ROOT, "assets", "models");

const CC0_CATALOG = [
  // Player & NPCs (Sculpted Male Warrior Hero + Eastern/Fantasy Rigged NPCs, +Z forward)
  {
    dest: "characters/player.glb",
    url: "https://polyfork.dev/cdn/varka-5a6264.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 1.92,
  },
  {
    dest: "characters/npc_acharya.glb",
    url: "https://polyfork.dev/cdn/buddhist-monk-39f498.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 1.88,
  },
  {
    dest: "characters/npc_tvashta.glb",
    url: "https://polyfork.dev/cdn/knight-of-the-forge-7e2bee.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 1.88,
  },
  {
    dest: "characters/npc_kesari.glb",
    url: "https://polyfork.dev/cdn/beak-priest-688cf0.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 1.85,
  },
  {
    dest: "characters/npc_vasuki.glb",
    url: "https://polyfork.dev/cdn/undersea-priest-167ff5.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 1.85,
  },

  // Enemy Archetypes (Rigged & Animated Creatures / Warriors)
  {
    dest: "characters/enemy_asura_scout.glb",
    url: "https://polyfork.dev/cdn/ashen-assassin-1ab976.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 1.82,
  },
  {
    dest: "characters/enemy_rakshasa.glb",
    url: "https://polyfork.dev/cdn/volcano-barbarian-31dd2e.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 2.35,
  },
  {
    dest: "characters/enemy_agni_imp.glb",
    url: "https://polyfork.dev/cdn/red-fire-dragonling-5207c8.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 1.45,
  },
  {
    dest: "characters/enemy_jala_serpent.glb",
    url: "https://polyfork.dev/cdn/deep-dweller-1aedaf.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 1.75,
  },
  {
    dest: "characters/enemy_vayu_harpy.glb",
    url: "https://polyfork.dev/cdn/green-gas-dragonling-721336.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 1.65,
  },

  // Bosses & Mini-Bosses
  {
    dest: "characters/boss_vanguard_captain.glb",
    url: "https://polyfork.dev/cdn/dark-knight-f2fe62.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 2.85,
  },
  {
    dest: "characters/boss_agni_guardian.glb",
    url: "https://polyfork.dev/cdn/red-fire-dragon-ef296c.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 3.4,
  },
  {
    dest: "characters/boss_varuna_guardian.glb",
    url: "https://polyfork.dev/cdn/the-drowned-behemoth-889bd3.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 3.3,
  },
  {
    dest: "characters/boss_vayu_guardian.glb",
    url: "https://polyfork.dev/cdn/crystal-dragon-683de4.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 3.3,
  },
  {
    dest: "characters/boss_kumbha_rakshasa.glb",
    url: "https://polyfork.dev/cdn/cyclops-48b073.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 3.15,
  },
  {
    dest: "characters/boss_takshaka_spawn.glb",
    url: "https://polyfork.dev/cdn/bog-fiend-cfd54c.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 2.95,
  },
  {
    dest: "characters/boss_mahasura.glb",
    url: "https://polyfork.dev/cdn/purple-flame-dragon-72f7dd.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 4.1,
  },

  // World Structures & Props (Hindu Toranas, Shrines & Gopurams use dedicated sculpted Vedic architecture)
  {
    dest: "structures/gurukul_hut.glb",
    url: "https://polyfork.dev/cdn/thatched-cottage-0e63f5.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 5.2,
  },
  {
    dest: "structures/mossy_pillar.glb",
    url: "https://polyfork.dev/cdn/broken-stone-column-c91287.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 4.5,
  },
  {
    dest: "structures/obsidian_pillar.glb",
    url: "https://polyfork.dev/cdn/coiled-dragon-pillar-7d526a.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 5.6,
  },
  {
    dest: "structures/floating_bridge.glb",
    url: "https://polyfork.dev/cdn/wooden-bridge-9d2308.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 2.4,
  },
  {
    dest: "structures/signpost.glb",
    url: "https://polyfork.dev/cdn/signpost-8287c3.glb",
    license: "Polyfork",
    rotateY: 0,
    targetHeight: 2.5,
  },

  // Weapons
  {
    dest: "weapons/khadga.glb",
    url: "https://polyfork.dev/cdn/arming-sword-401972.glb",
    license: "Polyfork",
    rotateX: Math.PI,
    rotateY: 0,
    targetHeight: 1.25,
  },

  // Ambient Wildlife, Foliage, Rocks & Interactive Village Props
  { dest: "characters/wildlife_deer.glb", url: "https://polyfork.dev/cdn/forest-deer-fe648d.glb", license: "Polyfork", rotateY: 0, targetHeight: 1.45 },
  { dest: "structures/tree_oak.glb", url: "https://polyfork.dev/cdn/broadleaf-oak-997c22.glb", license: "Polyfork", rotateY: 0, targetHeight: 6.8 },
  { dest: "structures/tree_palm.glb", url: "https://polyfork.dev/cdn/date-palm-657fdb.glb", license: "Polyfork", rotateY: 0, targetHeight: 7.2 },
  { dest: "structures/tree_pine.glb", url: "https://polyfork.dev/cdn/sculpted-pine-e45d4f.glb", license: "Polyfork", rotateY: 0, targetHeight: 7.5 },
  { dest: "structures/grass_tuft.glb", url: "https://polyfork.dev/cdn/grass-tuft-a40a08.glb", license: "Polyfork", rotateY: 0, targetHeight: 0.65 },
  { dest: "structures/fern_plant.glb", url: "https://polyfork.dev/cdn/fern-plant-1559b8.glb", license: "Polyfork", rotateY: 0, targetHeight: 0.85 },
  { dest: "structures/wildflower.glb", url: "https://polyfork.dev/cdn/wildflower-68d3a1.glb", license: "Polyfork", rotateY: 0, targetHeight: 0.55 },
  { dest: "structures/bush.glb", url: "https://polyfork.dev/cdn/bush-8bb596.glb", license: "Polyfork", rotateY: 0, targetHeight: 1.25 },
  { dest: "structures/boulder.glb", url: "https://polyfork.dev/cdn/large-boulder-a29b99.glb", license: "Polyfork", rotateY: 0, targetHeight: 2.4 },
  { dest: "structures/rock_spire.glb", url: "https://polyfork.dev/cdn/rock-spire-13819c.glb", license: "Polyfork", rotateY: 0, targetHeight: 4.6 },
  { dest: "structures/lily_pad.glb", url: "https://polyfork.dev/cdn/lily-pad-86edbb.glb", license: "Polyfork", rotateY: 0, targetHeight: 0.16 },
  { dest: "structures/clay_pot.glb", url: "https://polyfork.dev/cdn/clay-storage-pot-626452.glb", license: "Polyfork", rotateY: 0, targetHeight: 0.85 },
  { dest: "structures/wooden_crate.glb", url: "https://polyfork.dev/cdn/wooden-crate-b9c96a.glb", license: "Polyfork", rotateY: 0, targetHeight: 0.95 },
  { dest: "structures/lantern_post.glb", url: "https://polyfork.dev/cdn/lantern-post-f47665.glb", license: "Polyfork", rotateY: 0, targetHeight: 3.0 },
];

const EXPECTED_SLOTS = {
  characters: [
    "player",
    "npc_acharya",
    "npc_tvashta",
    "npc_kesari",
    "npc_vasuki",
    "enemy_asura_scout",
    "enemy_rakshasa",
    "enemy_agni_imp",
    "enemy_jala_serpent",
    "enemy_vayu_harpy",
    "boss_vanguard_captain",
    "boss_agni_guardian",
    "boss_varuna_guardian",
    "boss_vayu_guardian",
    "boss_kumbha_rakshasa",
    "boss_takshaka_spawn",
    "boss_mahasura",
  ],
  structures: [
    "gurukul_hut",
    "torana_gate",
    "agni_shrine",
    "temple_gopuram",
    "mossy_pillar",
    "obsidian_pillar",
    "floating_bridge",
    "signpost",
  ],
  weapons: ["khadga", "gada", "vajra_gada", "nagastra", "dhanush"],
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

  for (const sub of ["characters", "structures", "weapons"]) {
    const dir = path.join(MODELS_DIR, sub);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      const lower = f.toLowerCase();
      if (lower.endsWith(".glb") || lower.endsWith(".gltf")) {
        const rel = `${sub}/${f}`;
        const url = `./assets/models/${rel}`;
        files.push(url);
        const cat = catalogByDest.get(rel);
        if (cat) {
          metadata[url] = {
            rotateX: cat.rotateX ?? 0,
            rotateY: cat.rotateY ?? 0,
            targetHeight: cat.targetHeight ?? undefined,
          };
        }
      }
    }
  }

  fs.writeFileSync(
    path.join(MODELS_DIR, "manifest.json"),
    JSON.stringify({ files, metadata }, null, 2),
  );
  console.log(
    `Updated assets/models/manifest.json (${files.length} model(s) registered).`,
  );
}

async function main() {
  if (process.argv.includes("--list")) {
    console.log("Drop-in GLB/GLTF slots under assets/models/:");
    for (const [folder, names] of Object.entries(EXPECTED_SLOTS)) {
      console.log(`  ${folder}/: ${names.map((n) => `${n}.glb`).join(", ")}`);
    }
    return;
  }

  const manifestOnly = process.argv.includes("--manifest-only");
  const force = process.argv.includes("--force");
  if (!manifestOnly) {
    for (const item of CC0_CATALOG) {
      const target = path.join(MODELS_DIR, item.dest);
      if (!force && fs.existsSync(target)) {
        console.log(`Exists, skipping: ${item.dest}`);
        continue;
      }
      try {
        console.log(`Fetching ${item.dest}...`);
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
