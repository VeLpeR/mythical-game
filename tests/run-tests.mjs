import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';

import { WFCGenerator, WFC_TILES } from '../src/engine/WFCGenerator.js';
import { SaveSystem } from '../src/engine/SaveSystem.js';
import { QuestManager } from '../src/quests/QuestManager.js';
import { PhysicsSystem } from '../src/engine/Physics.js';
import { CombatSystem } from '../src/combat/CombatSystem.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

test('WFCGenerator produces connected walkable map', () => {
  const wfc = new WFCGenerator(24, 24, 108108);
  const grid = wfc.generate((gx, gz) => {
    if (gx === 12 && gz === 12) return [WFC_TILES.PATH];
    return [WFC_TILES.MEADOW, WFC_TILES.PATH, WFC_TILES.GROVE];
  });
  assert.equal(grid.length, 24);
  assert.equal(grid[0].length, 24);
  const check = WFCGenerator.validateConnectivity(
    grid,
    { gx: 12, gz: 12 },
    [{ gx: 2, gz: 2 }, { gx: 20, gz: 20 }],
    new Set([WFC_TILES.LAVA])
  );
  assert.equal(check.valid, true);
});

test('SaveSystem persists and loads astra_chronicles_save_v1', () => {
  globalThis.localStorage = createMemoryStorage();
  assert.equal(SaveSystem.hasSave(), false);
  assert.equal(SaveSystem.save({ storyAct: 2, dharma: 15 }), true);
  assert.equal(SaveSystem.hasSave(), true);
  const loaded = SaveSystem.load();
  assert.equal(loaded.version, 1);
  assert.equal(loaded.storyAct, 2);
  assert.equal(loaded.dharma, 15);
  SaveSystem.clear();
  assert.equal(SaveSystem.hasSave(), false);
});

test('QuestManager tracks main story, side quests, and NPC badge states', () => {
  const qm = new QuestManager();
  const mockPlayer = {
    meteoriteOre: 0,
    hasKavacha: false,
    unlockedWeapons: ['khadga', 'gada', 'dhanush'],
    unlockedAstras: [],
    activeWeapon: 'khadga',
    activeAstra: null,
    refreshWeaponVisual() {},
    unlockWeapon(w) { this.unlockedWeapons.push(w); this.activeWeapon = w; },
    unlockAstra(a) { this.unlockedAstras.push(a); this.activeAstra = a; },
  };
  const mockInteractables = {
    solarSolved: false,
    totems: [{ cleansed: false }, { cleansed: false }, { cleansed: false }],
    ores: [{ x: 1, z: 1, collected: false }],
  };

  assert.equal(qm.getNPCBadgeState('tvashta', mockPlayer, mockInteractables), 'available');
  qm.executeAction('start_kavacha', mockPlayer, () => {});
  assert.equal(qm.getNPCBadgeState('tvashta', mockPlayer, mockInteractables), 'active');

  mockPlayer.meteoriteOre = 3;
  mockInteractables.solarSolved = true;
  qm.onBossDefeated('solar_guardian', mockPlayer, () => {});
  assert.equal(qm.getNPCBadgeState('tvashta', mockPlayer, mockInteractables), 'ready');

  qm.executeAction('complete_kavacha', mockPlayer, () => {});
  assert.equal(mockPlayer.hasKavacha, true);
  assert.equal(qm.getNPCBadgeState('tvashta', mockPlayer, mockInteractables), 'completed');

  // Backwards-compatible deserialize for legacy saves
  const qm2 = new QuestManager();
  qm2.deserialize({ storyAct: 2, sideQuests: { kavacha: 'completed', vanara: 'available', naga: 'available' } });
  assert.equal(qm2.flags.solarGuardianDefeated, true);
});

test('PhysicsSystem spatial hash resolves circle collisions and hazards', () => {
  const phys = new PhysicsSystem(100);
  phys.setHeightSampler((x, z) => (x > 10 ? 2.5 : 0));
  phys.addCircleCollider(5, 0, 2.0, 'pillar');
  phys.addHazard(15, 0, 3.0, 'fire', 12, 'lava_1');

  const pos = new THREE.Vector3(6.2, 0, 0);
  phys.resolveMovement(pos, 1.0);
  assert.ok(pos.x >= 7.99, `Expected pushed out >= 8.0, got ${pos.x}`);

  const hPos = new THREE.Vector3(14, 0, 0);
  phys.resolveMovement(hPos, 1.0);
  assert.equal(hPos.y, 2.5);
  assert.equal(phys.queryHazards(14, 0).length, 1);
  assert.equal(phys.queryHazards(0, 0).length, 0);
});

test('CombatSystem executes mouse-aimed melee attacks and parries', () => {
  const noop = () => {};
  const particles = { emitBurst: noop, spawnShockwaveRing: noop, spawnGroundDecal: noop, spawnSlashWave: noop, spawnLightArrow: noop };
  const audio = { playSwing: noop, playHit: noop, playParry: noop };
  const cam = { addShake: noop };
  const combat = new CombatSystem(particles, audio, cam);

  const player = {
    position: new THREE.Vector3(0, 0, 0),
    facingAngle: 0,
    attackCooldown: 0,
    stamina: 100,
    activeWeapon: 'khadga',
    activeAstra: 'agneyastra',
    comboStep: 0,
    comboResetTimer: 0,
    getWeaponDamage: (heavy) => ({
      damage: heavy ? 36 : 22,
      armorBreak: heavy ? 22 : 12,
      range: 3.1,
      arc: Math.PI * 0.72,
      poison: false,
      seismic: false,
      ranged: false,
    }),
    takeDamage: () => ({ hit: false, parried: true }),
  };

  let enemyHp = 60;
  const enemy = {
    alive: true,
    position: new THREE.Vector3(2.0, 0, 0),
    radius: 0.8,
    armor: 20,
    staggered: false,
    takeDamage(dmg, armorBreak) {
      this.armor = Math.max(0, this.armor - armorBreak);
      enemyHp -= dmg;
      return { killed: enemyHp <= 0, damage: dmg };
    },
    stagger() {
      this.staggered = true;
    },
  };

  // Mouse-aimed heavy attack toward +X
  const ok = combat.performMeleeAttack(player, [enemy], [], true, null, new THREE.Vector3(2, 0, 0), enemy);
  assert.equal(ok, true);
  assert.ok(enemyHp < 60);
  assert.equal(enemy.armor, 0); // 22 * 1.25 Astra-infused armor break > 20

  const parryOutcome = combat.handleIncomingAttack(player, enemy, 20, null);
  assert.equal(parryOutcome, 'parried');
  assert.equal(enemy.staggered, true);
});
