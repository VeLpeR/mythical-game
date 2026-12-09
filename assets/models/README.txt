Custom GLB (glTF 2.0) Drop-in Directory — Astra: Chronicles of the Astral Realms
=============================================================================

Drop optional custom .glb / .gltf files (Draco-compressed or standard) into:
  - assets/models/characters/
      player.glb
      npc_acharya.glb, npc_tvashta.glb, npc_kesari.glb, npc_vasuki.glb
      enemy_asura_scout.glb, enemy_rakshasa.glb, enemy_agni_imp.glb,
      enemy_jala_serpent.glb, enemy_vayu_harpy.glb
      boss_vanguard_captain.glb, boss_agni_guardian.glb, boss_varuna_guardian.glb,
      boss_vayu_guardian.glb, boss_kumbha_rakshasa.glb, boss_takshaka_spawn.glb,
      boss_mahasura.glb
  - assets/models/structures/
      gurukul_hut.glb, torana_gate.glb, agni_shrine.glb,
      temple_gopuram.glb, ruined_arch.glb, obsidian_pillar.glb, signpost.glb
  - assets/models/weapons/
      khadga.glb, gada.glb, vajra_gada.glb, nagastra.glb, dhanush.glb

To register local files for static HTTP mode (or fetch a CC0 rigged humanoid sample):
  npm run fetch:models
  (or `node scripts/fetch-cc0-models.mjs --manifest-only`)
In Electron desktop mode, `electron/main.cjs` automatically scans all 3 folders on boot.

AssetManager automatically normalizes bounding-box height, grounds feet at y=0,
and maps common animation clip names (Idle, Walk, Run, Attack, Hit, Death).
