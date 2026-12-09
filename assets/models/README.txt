Custom GLB/GLTF (glTF 2.0) Drop-in Directory — Astra: Chronicles of the Astral Realms
====================================================================================

Drop optional custom .glb / .gltf files (Draco-compressed or standard) into:
  - assets/models/characters/
      player.glb (or .gltf)
      npc_acharya.glb, npc_tvashta.glb, npc_kesari.glb, npc_vasuki.glb
      enemy_asura_scout.glb, enemy_rakshasa.glb, enemy_agni_imp.glb,
      enemy_jala_serpent.glb, enemy_vayu_harpy.glb
      boss_vanguard_captain.glb, boss_agni_guardian.glb, boss_varuna_guardian.glb,
      boss_vayu_guardian.glb, boss_kumbha_rakshasa.glb, boss_takshaka_spawn.glb,
      boss_mahasura.glb
  - assets/models/structures/
      gurukul_hut.glb, torana_gate.glb, agni_shrine.glb,
      temple_gopuram.glb, mossy_pillar.glb, obsidian_pillar.glb,
      floating_bridge.glb, signpost.glb
  - assets/models/weapons/
      khadga.glb, gada.glb, vajra_gada.glb, nagastra.glb, dhanush.glb

Recommended CC0 / Open-Source Model Catalogs:
  - kayquer/kit-cidade-lowpoly (low-poly structures & props)
  - ToxSam/cc0-models-Polygonal-Mind (CC0 characters & props)
  - lucas-martinic/polyfork-catalog (CC0 stylized 3D models)
  - KhronosGroup/glTF-Sample-Assets & Three.js examples

To register local files for static HTTP mode (or fetch sample CC0 GLBs):
  npm run fetch:models
  (or `node scripts/fetch-cc0-models.mjs --manifest-only`)
In Electron desktop mode, `electron/main.cjs` automatically scans all 3 folders on boot.

AssetManager automatically normalizes bounding-box scale, grounds feet at y=0,
and maps common animation clip names (Idle, Walk, Run, Sprint, Attack, Hit, Death).
