import * as THREE from 'three';

/**
 * Open-world interactables:
 * - Agni-Kund Shrines (fast travel, meditation, dawn regen)
 * - Solar Alignment Mirrors (Surya-Kavacha puzzle)
 * - Mantra Resonance Pillars (Vayu timing puzzle)
 * - Meteorite Ore Nodes, Corrupted Grove Totems, and Soma/Ratna pickups
 */
export class InteractableManager {
  constructor(scene, physics, assets = null) {
    this.scene = scene;
    this.physics = physics;
    this.assets = assets;
    this.shrines = [];
    this.mirrors = [];
    this.mantraPillars = [];
    this.ores = [];
    this.totems = [];
    this.pickups = [];
    this.destructibles = [];
    this.chests = [];

    this.solarSolved = false;
    this.mantraSolved = false;
    this._mantraSequence = [];
    this._mantraTimer = 0;
  }

  populateWorld(world) {
    // 5 Agni-Kund Sacred Fire Shrines (380x380 scale)
    const shrineSpecs = [
      { id: 'shrine_gurukul', name: 'Gurukul Agni-Kund', x: 0, z: 22, discovered: true },
      { id: 'shrine_dandaka', name: 'Dandaka Grove Shrine', x: -74, z: 54, discovered: false },
      { id: 'shrine_agni', name: "Agni's Ridge Shrine", x: -78, z: -62, discovered: false },
      { id: 'shrine_varuna', name: 'Varuna Coast Shrine', x: 68, z: 52, discovered: false },
      { id: 'shrine_vayu', name: 'Vayu Cliff Shrine', x: 74, z: -60, discovered: false },
    ];
    shrineSpecs.forEach((s) => this._createShrine(s, world));

    // Solar Alignment Puzzle (between Gurukul & Varuna at x: 46..66, z: 12..20)
    const mirrorCoords = [
      { id: 'mirror_0', x: 46, z: 20, targetAngle: 1 },
      { id: 'mirror_1', x: 56, z: 12, targetAngle: 2 },
      { id: 'mirror_2', x: 66, z: 20, targetAngle: 3 },
    ];
    mirrorCoords.forEach((m) => this._createMirror(m, world));

    // Mantra Chanting Resonance Pillars (Vayu Floating Cliffs)
    const pillarCoords = [
      { id: 'pillar_0', order: 0, label: 'OM (1)', x: 88, z: -76 },
      { id: 'pillar_1', order: 1, label: 'TAT (2)', x: 98, z: -94 },
      { id: 'pillar_2', order: 2, label: 'SAT (3)', x: 108, z: -76 },
    ];
    pillarCoords.forEach((p) => this._createMantraPillar(p, world));

    // 3 Meteorite Ore Nodes (Quest of the Sun-Forged Armor)
    const oreCoords = [
      { id: 'ore_0', x: -56, z: -42 },
      { id: 'ore_1', x: -114, z: -64 },
      { id: 'ore_2', x: 32, z: -46 },
    ];
    oreCoords.forEach((o) => this._createOre(o, world));

    // 3 Corrupted Grove Totems (The Vanara's Lost Mace)
    const totemCoords = [
      { id: 'totem_0', x: -82, z: 82 },
      { id: 'totem_1', x: -98, z: 74 },
      { id: 'totem_2', x: -90, z: 58 },
    ];
    totemCoords.forEach((t) => this._createTotem(t, world));

    // Scatter Soma Herbs & Ratna Gems across the expanded world
    const pickupCoords = [
      ['soma', -10, 36], ['ratna', 10, 36], ['soma', -48, 46], ['ratna', -66, 68],
      ['soma', 46, 48], ['ratna', 76, 42], ['soma', -78, -46], ['ratna', -92, -88],
      ['soma', 68, -68], ['ratna', 106, -68], ['soma', -24, -92], ['ratna', 24, -92],
      ['soma', -112, 88], ['ratna', 112, 74],
    ];
    pickupCoords.forEach(([kind, x, z], i) => this.spawnPickup(kind, x, z, world, `pick_${i}`));

    // Smashable Gurukul Pots & Temple Crates
    const destructibleCoords = [
      ['pot', -10.5, 27], ['pot', -11.4, 27.6], ['crate', 10.8, 26.8], ['pot', 11.6, 27.4],
      ['crate', -13, 37.5], ['pot', -14, 38.2], ['pot', 43, 21], ['crate', 44.2, 22],
      ['pot', 82, 68], ['crate', 84, 71], ['pot', -74, -56], ['crate', -76, -59],
      ['pot', 86, -68], ['crate', 88, -71],
    ];
    destructibleCoords.forEach(([kind, x, z], i) => this._createDestructible({ id: `dest_${i}`, kind, x, z }, world));

    // 5 Hidden Astral Relic Chests
    const chestCoords = [
      { id: 'chest_gurukul', name: 'Gurukul Relic Chest', x: -21, z: 42 },
      { id: 'chest_dandaka', name: 'Dandaka Grove Chest', x: -96, z: 66 },
      { id: 'chest_varuna', name: 'Sunken Treasury Chest', x: 108, z: 86 },
      { id: 'chest_vayu', name: 'Sky-Cliff Sanctum Chest', x: 112, z: -92 },
      { id: 'chest_agni', name: 'Obsidian Forge Chest', x: -116, z: -84 },
    ];
    chestCoords.forEach((c) => this._createChest(c, world));
  }

  cleanseTotemsInRange(x, z, range = 4.2) {
    let newlyCleaned = 0;
    for (const t of this.totems) {
      if (t.cleansed) continue;
      if (Math.hypot(t.x - x, t.z - z) <= range) {
        this.applyTotemCleansedVisual(t);
        newlyCleaned++;
      }
    }
    return newlyCleaned;
  }

  applyTotemCleansedVisual(t) {
    t.cleansed = true;
    t.mesh.material.emissive.set('#22c55e');
    t.mesh.material.color.set('#166534');
    if (t.crystal) {
      t.crystal.material.color.set('#4ade80');
      t.crystal.material.emissive.set('#22c55e');
    }
  }

  applySolarSolvedVisuals() {
    this.solarSolved = true;
    this.mirrors.forEach((m) => {
      m.angleStep = m.targetAngle;
      m.disc.rotation.z = (m.angleStep * Math.PI) / 2;
      m.disc.material.emissive.set('#fef08a');
      if (m.beam) m.beam.material.color.set('#fef08a');
    });
  }

  applyMantraSolvedVisuals() {
    this.mantraSolved = true;
    this.mantraPillars.forEach((p) => {
      p.active = true;
      p.mesh.material.emissive.set('#fde047');
    });
  }

  _createShrine(spec, world) {
    const y = world.sampleHeight(spec.x, spec.z);
    if (this.assets) {
      const { group, flame, light } = this.assets.buildAgniShrine(spec.x, y, spec.z, spec.discovered);
      this.scene.add(group);
      this.physics.addCircleCollider(spec.x, spec.z, 1.85);
      world.registerVirtualLight?.({ light, x: spec.x, y: y + 2.4, z: spec.z, color: '#ff8c24', distance: 16 });
      this.shrines.push({ ...spec, y, group, flame, light });
      return;
    }

    const group = new THREE.Group();
    group.position.set(spec.x, y, spec.z);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 2.0, 0.8, 8),
      new THREE.MeshStandardMaterial({ color: '#786248', roughness: 0.75 })
    );
    base.position.y = 0.4;
    group.add(base);

    const flame = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.65, 0),
      new THREE.MeshStandardMaterial({
        color: spec.discovered ? '#ff9e2c' : '#6b7280',
        emissive: spec.discovered ? '#ff5500' : '#000000',
        emissiveIntensity: 1.2,
      })
    );
    flame.position.y = 1.35;
    group.add(flame);

    const light = new THREE.PointLight('#ff8c24', spec.discovered ? 2.5 : 0, 14);
    light.position.y = 2.0;
    group.add(light);

    this.scene.add(group);
    this.physics.addCircleCollider(spec.x, spec.z, 1.3);
    this.shrines.push({ ...spec, y, group, flame, light });
  }

  _createMirror(spec, world) {
    const y = world.sampleHeight(spec.x, spec.z);
    const group = new THREE.Group();
    group.position.set(spec.x, y, spec.z);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.15, 0.35, 8),
      new THREE.MeshStandardMaterial({ color: '#786248', roughness: 0.75 })
    );
    plinth.position.y = 0.18;
    group.add(plinth);

    const stand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.55, 1.2, 8),
      new THREE.MeshStandardMaterial({ color: '#92400e', metalness: 0.55 })
    );
    stand.position.y = 0.85;
    group.add(stand);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 0.16, 16),
      new THREE.MeshStandardMaterial({ color: '#fde047', metalness: 0.9, roughness: 0.15, emissive: '#ca8a04', emissiveIntensity: 0.45 })
    );
    disc.rotation.x = Math.PI / 2;
    disc.position.y = 1.8;
    group.add(disc);

    // Directional solar beam indicator showing mirror alignment
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 3.2, 6),
      new THREE.MeshBasicMaterial({ color: '#fb923c', transparent: true, opacity: 0.78 })
    );
    beam.position.set(0, 1.6, 0);
    disc.add(beam);

    this.scene.add(group);
    this.physics.addCircleCollider(spec.x, spec.z, 0.95);
    this.mirrors.push({ ...spec, y, angleStep: 0, group, disc, beam });
  }

  _createMantraPillar(spec, world) {
    const y = world.sampleHeight(spec.x, spec.z);
    const mat = new THREE.MeshStandardMaterial({ color: '#8b5cf6', emissive: '#4c1d95', emissiveIntensity: 0.4 });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 3.0, 6), mat);
    mesh.position.set(spec.x, y + 1.5, spec.z);
    this.scene.add(mesh);
    this.physics.addCircleCollider(spec.x, spec.z, 0.9);
    this.mantraPillars.push({ ...spec, y, mesh, active: false });
  }

  _createOre(spec, world) {
    const y = world.sampleHeight(spec.x, spec.z);
    const group = new THREE.Group();
    group.position.set(spec.x, y, spec.z);

    const crater = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.45, 0.35, 8),
      new THREE.MeshStandardMaterial({ color: '#292524', roughness: 0.9 })
    );
    crater.position.y = 0.18;
    const core = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.82, 0),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#ea580c', emissiveIntensity: 0.65, metalness: 0.75 })
    );
    core.position.y = 0.78;
    const shard = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshBasicMaterial({ color: '#fef08a' })
    );
    shard.position.set(0.45, 1.1, 0.2);
    group.add(crater, core, shard);

    this.scene.add(group);
    this.ores.push({ ...spec, y, mesh: group, collected: false });
  }

  _createTotem(spec, world) {
    const y = world.sampleHeight(spec.x, spec.z);
    const group = new THREE.Group();
    group.position.set(spec.x, y, spec.z);

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.5, 1.5),
      new THREE.MeshStandardMaterial({ color: '#272030', roughness: 0.85 })
    );
    base.position.y = 0.25;
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#7f1d1d', emissive: '#dc2626', emissiveIntensity: 0.6 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.5, 0.95), pillarMat);
    mesh.position.y = 1.5;
    mesh.castShadow = true;

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55, 0),
      new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 1.1 })
    );
    crystal.position.y = 3.25;

    group.add(base, mesh, crystal);
    this.scene.add(group);
    this.physics.addCircleCollider(spec.x, spec.z, 0.95, spec.id);
    this.totems.push({ ...spec, y, group, mesh, crystal, cleansed: false });
  }

  spawnPickup(kind, x, z, world, id = null) {
    const y = world.sampleHeight(x, z);
    const color = kind === 'soma' ? '#34d399' : '#38bdf8';
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7 })
    );
    mesh.position.set(x, y + 0.65, z);
    this.scene.add(mesh);
    this.pickups.push({ id, kind, x, z, baseY: y + 0.65, mesh, collected: false });
  }

  discoverNearbyShrines(playerPos, onDiscover) {
    for (const s of this.shrines) {
      if (!s.discovered && Math.hypot(playerPos.x - s.x, playerPos.z - s.z) < 6.5) {
        s.discovered = true;
        s.flame.material.color.set('#ff9e2c');
        s.flame.material.emissive.set('#ff5500');
        s.light.intensity = 2.5;
        if (onDiscover) onDiscover(s);
      }
    }
  }

  findNearestInteractable(playerPos) {
    let best = null;
    let bestDist = 4.2;

    for (const s of this.shrines) {
      const d = Math.hypot(playerPos.x - s.x, playerPos.z - s.z);
      if (d < bestDist) { bestDist = d; best = { type: 'shrine', data: s, prompt: `Press [E] to Meditate at ${s.name}` }; }
    }
    if (!this.solarSolved) {
      for (const m of this.mirrors) {
        const d = Math.hypot(playerPos.x - m.x, playerPos.z - m.z);
        if (d < bestDist) { bestDist = d; best = { type: 'mirror', data: m, prompt: `Press [E] to Rotate Sun Mirror (${m.angleStep + 1}/4)` }; }
      }
    }
    if (!this.mantraSolved) {
      for (const p of this.mantraPillars) {
        const d = Math.hypot(playerPos.x - p.x, playerPos.z - p.z);
        if (d < bestDist) { bestDist = d; best = { type: 'pillar', data: p, prompt: `Press [E] to Chant ${p.label}` }; }
      }
    }
    for (const o of this.ores) {
      if (o.collected) continue;
      const d = Math.hypot(playerPos.x - o.x, playerPos.z - o.z);
      if (d < bestDist) { bestDist = d; best = { type: 'ore', data: o, prompt: 'Press [E] to Harvest Meteorite Ore' }; }
    }
    for (const t of this.totems) {
      if (t.cleansed) continue;
      const d = Math.hypot(playerPos.x - t.x, playerPos.z - t.z);
      if (d < bestDist) { bestDist = d; best = { type: 'totem', data: t, prompt: 'Press [E] to Purify Corrupted Totem' }; }
    }
    for (const c of this.chests) {
      if (c.opened) continue;
      const d = Math.hypot(playerPos.x - c.x, playerPos.z - c.z);
      if (d < bestDist) { bestDist = d; best = { type: 'chest', data: c, prompt: 'Press [E] to Open Astral Chest' }; }
    }
    return best;
  }

  _createDestructible(spec, world) {
    const y = world.sampleHeight(spec.x, spec.z);
    const isCrate = spec.kind === 'crate';
    const mesh = new THREE.Mesh(
      isCrate ? new THREE.BoxGeometry(0.88, 0.88, 0.88) : new THREE.CylinderGeometry(0.32, 0.42, 0.78, 8),
      new THREE.MeshStandardMaterial({ color: isCrate ? '#8b5a2b' : '#b45309', roughness: 0.82 })
    );
    mesh.position.set(spec.x, y + (isCrate ? 0.44 : 0.39), spec.z);
    mesh.castShadow = true;
    const group = new THREE.Group();
    group.position.set(spec.x, y, spec.z);
    mesh.position.set(0, isCrate ? 0.44 : 0.39, 0);
    group.add(mesh);
    this.scene.add(group);
    if (this.assets) {
      this.assets.loadModelBySlug('structures', isCrate ? 'wooden_crate' : 'clay_pot', { targetHeight: isCrate ? 0.95 : 0.85 }).then((loaded) => {
        if (!loaded) return;
        group.clear();
        group.add(loaded.scene);
      });
    }
    this.destructibles.push({ ...spec, y, group, intact: true });
  }

  hitDestructiblesInRange(x, z, range = 3.6, particles = null, world = null) {
    let broken = 0;
    for (const d of this.destructibles) {
      if (!d.intact) continue;
      if (Math.hypot(d.x - x, d.z - z) <= range) {
        d.intact = false;
        d.group.visible = false;
        broken++;
        if (particles) {
          particles.emitBurst(d.x, d.y + 0.5, d.z, d.kind === 'crate' ? '#a16207' : '#d97706', 14, 6.5, 0.42, 1.1);
        }
        if (world && Math.random() < 0.75) {
          this.spawnPickup(Math.random() < 0.55 ? 'soma' : 'ratna', d.x, d.z, world);
        }
      }
    }
    return broken;
  }

  _createChest(spec, world) {
    const y = world.sampleHeight(spec.x, spec.z);
    const group = new THREE.Group();
    group.position.set(spec.x, y, spec.z);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.72, 0.78),
      new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.6, metalness: 0.2 })
    );
    body.position.y = 0.36;
    body.castShadow = true;
    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 1.18, 8, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', metalness: 0.85, roughness: 0.25, emissive: '#92400e', emissiveIntensity: 0.35 })
    );
    lid.rotation.z = Math.PI / 2;
    lid.position.y = 0.72;
    group.add(body, lid);
    this.scene.add(group);
    this.chests.push({ ...spec, y, group, lid, opened: false });
  }

  applyChestOpenedVisual(c) {
    c.opened = true;
    if (c.lid) c.lid.rotation.x = -0.85;
  }

  rotateMirror(mirror) {
    mirror.angleStep = (mirror.angleStep + 1) % 4;
    mirror.disc.rotation.z = (mirror.angleStep * Math.PI) / 2;
    const isMatched = mirror.angleStep === mirror.targetAngle;
    mirror.disc.material.emissive.set(isMatched ? '#fde047' : '#ca8a04');
    if (mirror.beam) mirror.beam.material.color.set(isMatched ? '#fef08a' : '#fb923c');

    const allAligned = this.mirrors.every((m) => m.angleStep === m.targetAngle);
    if (allAligned) {
      this.applySolarSolvedVisuals();
      return true;
    }
    return false;
  }

  chantPillar(pillar) {
    if (this.mantraSolved) return { status: 'already' };
    this._mantraTimer = 14;
    const expected = this._mantraSequence.length;
    if (pillar.order === expected) {
      this._mantraSequence.push(pillar.order);
      pillar.mesh.material.emissive.set('#fde047');
      pillar.active = true;
      if (this._mantraSequence.length === 3) {
        this.mantraSolved = true;
        return { status: 'solved' };
      }
      return { status: 'step', count: this._mantraSequence.length };
    } else {
      // Reset sequence on wrong timing/order
      this._mantraSequence = [];
      this.mantraPillars.forEach((p) => {
        p.active = false;
        p.mesh.material.emissive.set('#4c1d95');
      });
      return { status: 'reset' };
    }
  }

  update(dt, player, particles = null) {
    const t = performance.now() * 0.0025;
    for (const s of this.shrines) {
      s.flame.rotation.y += dt * 1.8;
      s.flame.position.y = 1.75 + Math.sin(t + s.x) * 0.1;
      if (s.discovered) {
        s.light.intensity = 2.6 + Math.sin(t * 4.5 + s.x) * 0.45;
        if (particles && Math.random() < dt * 4.5 && Math.hypot(player.position.x - s.x, player.position.z - s.z) < 28) {
          particles.emitBurst(s.x + (Math.random() - 0.5) * 0.6, s.y + 1.8, s.z + (Math.random() - 0.5) * 0.6, '#fb923c', 1, 2.2, 0.75, 0.55);
        }
      }
    }

    if (this._mantraTimer > 0 && !this.mantraSolved) {
      this._mantraTimer -= dt;
      if (this._mantraTimer <= 0) {
        this._mantraSequence = [];
        this.mantraPillars.forEach((p) => {
          p.active = false;
          p.mesh.material.emissive.set('#4c1d95');
        });
      }
    }

    for (const p of this.pickups) {
      if (p.collected) continue;
      p.mesh.rotation.y += dt * 2.2;
      p.mesh.position.y = p.baseY + Math.sin(t + p.x) * 0.15;
      if (Math.hypot(player.position.x - p.x, player.position.z - p.z) < 1.8) {
        p.collected = true;
        p.mesh.visible = false;
        if (p.kind === 'soma') player.soma++;
        else player.ratna++;
      }
    }
  }
}
