import * as THREE from 'three';

export const ASTRA_CATALOG = {
  agneyastra: {
    id: 'agneyastra',
    name: 'Agneyastra',
    icon: '🔥',
    element: 'fire',
    cost: 25,
    cooldown: 2.2,
    damage: 58,
    armorBreak: 55,
    desc: 'Purifying cone of Agni fire. Melts ice barriers & burns armored foes.',
  },
  varunastra: {
    id: 'varunastra',
    name: 'Varunastra',
    icon: '🌊',
    element: 'water',
    cost: 25,
    cooldown: 2.4,
    damage: 52,
    armorBreak: 30,
    desc: 'Torrential water wave. Extinguishes fire barriers & knocks back crowds.',
  },
  vayavyastra: {
    id: 'vayavyastra',
    name: 'Vayavyastra',
    icon: '🌪️',
    element: 'wind',
    cost: 20,
    cooldown: 1.8,
    damage: 45,
    armorBreak: 20,
    desc: 'High-speed gale blades. Clears poison mists & stuns airborne foes.',
  },
  brahmastra: {
    id: 'brahmastra',
    name: 'Brahmastra',
    icon: '✨',
    element: 'brahmastra',
    cost: 70,
    cooldown: 12.0,
    damage: 240,
    armorBreak: 200,
    desc: 'Supreme cosmic beam unlocked in the final siege. Devastates all Asuras.',
  },
};

/**
 * Manages Divya Astra invocations, projectiles, elemental barrier clearing, and cosmic beams.
 */
export class AstraSystem {
  constructor(scene, world, particles, audio, cameraCtrl, floatingText = null, onHitStop = null) {
    this.scene = scene;
    this.world = world;
    this.particles = particles;
    this.audio = audio;
    this.cameraCtrl = cameraCtrl;
    this.floatingText = floatingText;
    this.onHitStop = onHitStop;
    this.projectiles = [];
  }

  castActiveAstra(player, enemies, bosses, onEnemyKilled, onBarrierCleared) {
    const astraId = player.activeAstra;
    if (!astraId || !player.unlockedAstras.includes(astraId)) {
      return { ok: false, reason: 'No Divya Astra unlocked yet.' };
    }
    const spec = ASTRA_CATALOG[astraId];
    if (player.astraCooldowns[astraId] > 0) {
      return { ok: false, reason: `${spec.name} recharging (${player.astraCooldowns[astraId].toFixed(1)}s)` };
    }
    const effectiveCost = player.sadhanaPerks?.astraMastery ? Math.round(spec.cost * 0.75) : spec.cost;
    if (player.tapas < effectiveCost) {
      return { ok: false, reason: `Not enough Tapas (Need ${effectiveCost})` };
    }

    player.tapas -= effectiveCost;
    player.astraCooldowns[astraId] = spec.cooldown;
    if (player.triggerAstraAnimation) player.triggerAstraAnimation(astraId);
    this.audio.playAstraChime(astraId);

    const karmaBonus = (player.dharma >= 25 ? 1.25 : 1.0) * (player.sadhanaPerks?.astraMastery ? 1.18 : 1.0);
    const forward = new THREE.Vector3(Math.sin(player.facingAngle), 0, Math.cos(player.facingAngle));
    const origin = player.position.clone();

    if (astraId === 'agneyastra') {
      this.particles.emitCone(origin, forward, '#ff6b1a', 30, 16, 0.55);
      const impactPt = origin.clone().addScaledVector(forward, 4.5);
      this.particles.spawnShockwaveRing(impactPt.x, this.world.sampleHeight(impactPt.x, impactPt.z), impactPt.z, '#ef4444', 6.5, 0.48);
      this.particles.spawnGroundDecal(impactPt.x, this.world.sampleHeight(impactPt.x, impactPt.z), impactPt.z, '#450a0a', 4.4, 5.0);
      this.cameraCtrl.addShake(0.45, forward.x, forward.z);
      this._applyConeDamage(origin, forward, 10.5, Math.PI * 0.55, spec.damage * karmaBonus, spec.armorBreak, 'fire', enemies, bosses, onEnemyKilled);
      const cleared = this.world.clearBarrierByAstra('agneyastra', origin.x + forward.x * 5, origin.z + forward.z * 5, 9.5);
      if (cleared.length && onBarrierCleared) onBarrierCleared('Ice barrier melted by Agneyastra!');
    } else if (astraId === 'varunastra') {
      this._spawnWaveProjectile(origin, forward, '#38bdf8', 'water', spec.damage * karmaBonus, spec.armorBreak, 14, 0.85, 3.6);
      this.particles.spawnShockwaveRing(origin.x, origin.y, origin.z, '#38bdf8', 5.2, 0.45);
      this.cameraCtrl.addShake(0.35, forward.x, forward.z);
      const cleared = this.world.clearBarrierByAstra('varunastra', origin.x + forward.x * 5, origin.z + forward.z * 5, 11.0);
      if (cleared.length && onBarrierCleared) onBarrierCleared('Fire barrier extinguished by Varunastra!');
    } else if (astraId === 'vayavyastra') {
      // Three rapid gale blades fan
      [-0.25, 0, 0.25].forEach((offsetAngle) => {
        const a = player.facingAngle + offsetAngle;
        const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
        this._spawnWaveProjectile(origin, dir, '#c4b5fd', 'wind', spec.damage * karmaBonus * 0.65, spec.armorBreak, 20, 0.75, 1.8);
      });
      this.particles.spawnShockwaveRing(origin.x, origin.y, origin.z, '#34d399', 4.8, 0.4);
      this.cameraCtrl.addShake(0.25, forward.x, forward.z);
      const cleared = this.world.clearBarrierByAstra('vayavyastra', origin.x, origin.z, 12.0);
      if (cleared.length && onBarrierCleared) onBarrierCleared('Poison mist dispersed by Vayavyastra!');
    } else if (astraId === 'brahmastra') {
      const targetPt = origin.clone().addScaledVector(forward, 7);
      const ty = this.world.sampleHeight(targetPt.x, targetPt.z);
      this.particles.spawnCosmicBeam(targetPt.x, ty, targetPt.z);
      this.particles.spawnShockwaveRing(targetPt.x, ty, targetPt.z, '#fef08a', 14.0, 0.75);
      this.particles.spawnGroundDecal(targetPt.x, ty, targetPt.z, '#78350f', 7.5, 7.0);
      this.particles.emitBurst(targetPt.x, origin.y + 1.5, targetPt.z, '#fef08a', 42, 16, 0.9, 1.6);
      this.cameraCtrl.addShake(1.2, forward.x, forward.z);
      if (this.onHitStop) this.onHitStop(0.07);
      this._applyAoEDamage(targetPt, 18.0, spec.damage * karmaBonus, spec.armorBreak, 'brahmastra', enemies, bosses, onEnemyKilled);
      this.world.clearBarrierByAstra('brahmastra', targetPt.x, targetPt.z, 18.0);
    }

    return { ok: true, astra: spec };
  }

  _spawnWaveProjectile(origin, dir, color, element, damage, armorBreak, speed, life, hitRadius) {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(hitRadius * 0.45, 0.24, 8, 16, Math.PI),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })
    );
    mesh.position.set(origin.x, origin.y + 1.1, origin.z);
    mesh.rotation.x = Math.PI / 2;
    mesh.rotation.z = -Math.atan2(dir.x, dir.z);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      dir: dir.clone().normalize(),
      element,
      damage,
      armorBreak,
      speed,
      life,
      hitRadius,
      hitSet: new Set(),
    });
  }

  _applyConeDamage(origin, forward, range, coneAngle, damage, armorBreak, element, enemies, bosses, onEnemyKilled) {
    const targets = [...enemies, ...bosses];
    let hitAny = false;
    for (const t of targets) {
      if (!t.alive) continue;
      const toT = new THREE.Vector3().subVectors(t.position, origin);
      toT.y = 0;
      const dist = toT.length();
      if (dist > range + t.radius) continue;
      toT.normalize();
      if (forward.angleTo(toT) <= coneAngle * 0.5) {
        hitAny = true;
        const res = t.takeDamage(damage, armorBreak, toT, element);
        this.particles.emitBurst(t.position.x, t.position.y + 1.3, t.position.z, '#fb923c', 10, 6, 0.4);
        if (this.floatingText && res.damage) this.floatingText.spawn(t.position, `${res.damage}`, element, true);
        if (res.killed && onEnemyKilled) onEnemyKilled(t);
      }
    }
    if (hitAny && this.onHitStop) this.onHitStop(0.055);
  }

  _applyAoEDamage(center, radius, damage, armorBreak, element, enemies, bosses, onEnemyKilled) {
    const targets = [...enemies, ...bosses];
    for (const t of targets) {
      if (!t.alive) continue;
      const toT = new THREE.Vector3().subVectors(t.position, center);
      toT.y = 0;
      if (toT.length() <= radius + t.radius) {
        toT.normalize();
        const res = t.takeDamage(damage, armorBreak, toT, element);
        if (this.floatingText && res.damage) this.floatingText.spawn(t.position, `${res.damage}`, element, true);
        if (res.killed && onEnemyKilled) onEnemyKilled(t);
      }
    }
  }

  update(dt, enemies, bosses, onEnemyKilled) {
    const targets = [...enemies, ...bosses];
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.dir, p.speed * dt);
      p.mesh.position.y = this.world.sampleHeight(p.mesh.position.x, p.mesh.position.z) + 1.1;

      for (const t of targets) {
        if (!t.alive || p.hitSet.has(t)) continue;
        const d = Math.hypot(t.position.x - p.mesh.position.x, t.position.z - p.mesh.position.z);
        if (d <= p.hitRadius + t.radius) {
          p.hitSet.add(t);
          const res = t.takeDamage(p.damage, p.armorBreak, p.dir, p.element);
          this.particles.emitBurst(t.position.x, t.position.y + 1.2, t.position.z, p.element === 'water' ? '#38bdf8' : '#c4b5fd', 10, 6, 0.4);
          this.cameraCtrl.addShake(0.28, p.dir.x, p.dir.z);
          if (this.onHitStop) this.onHitStop(0.048);
          if (this.floatingText && res.damage) this.floatingText.spawn(t.position, `${res.damage}`, p.element, true);
          if (res.killed && onEnemyKilled) onEnemyKilled(t);
        }
      }
    }
  }
}
