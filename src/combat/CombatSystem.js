import * as THREE from 'three';
import { WEAPON_CATALOG } from '../entities/Player.js';

/**
 * Real-time melee combat system: light combos, heavy armor-breakers,
 * Nagastra poison blades, Vajra-Gada seismic slam, and parry counter-attacks.
 */
export class CombatSystem {
  constructor(particles, audio, cameraCtrl, floatingText = null, onHitStop = null) {
    this.particles = particles;
    this.audio = audio;
    this.cameraCtrl = cameraCtrl;
    this.floatingText = floatingText;
    this.onHitStop = onHitStop;
    this.projectiles = [];
  }

  performMeleeAttack(player, enemies, bosses, heavy = false, onEnemyKilled = null, aimPoint = null, hoveredTarget = null) {
    if (player.attackCooldown > 0) return false;
    const spec = WEAPON_CATALOG[player.activeWeapon] || WEAPON_CATALOG.khadga;

    if (heavy) {
      if (player.stamina < 24) return false;
      player.stamina -= 24;
    }

    const targets = [...enemies, ...bosses].filter((t) => t.alive && !(t.ambushNight && !t.group.visible));

    // Direct Mouse Aim + Soft Snap-Targeting
    const snapMaxDist = spec.ranged ? 22 : spec.range + 4.8;
    let snapTarget = null;
    if (hoveredTarget && hoveredTarget.alive && !(hoveredTarget.ambushNight && !hoveredTarget.group.visible)) {
      const hDist = Math.hypot(hoveredTarget.position.x - player.position.x, hoveredTarget.position.z - player.position.z);
      if (hDist <= snapMaxDist + hoveredTarget.radius) {
        snapTarget = hoveredTarget;
      }
    }

    if (aimPoint && !snapTarget) {
      const aimDir = new THREE.Vector3(aimPoint.x - player.position.x, 0, aimPoint.z - player.position.z);
      if (aimDir.lengthSq() > 0.01) {
        aimDir.normalize();
        let bestScore = Infinity;
        for (const t of targets) {
          const toT = new THREE.Vector3(t.position.x - player.position.x, 0, t.position.z - player.position.z);
          const d = toT.length();
          if (d > snapMaxDist + t.radius) continue;
          if (d > 0.01) toT.normalize();
          const ang = d > 0.01 ? aimDir.angleTo(toT) : 0;
          if (ang <= 0.92 && d + ang * 3.0 < bestScore) {
            bestScore = d + ang * 3.0;
            snapTarget = t;
          }
        }
        player.facingAngle = snapTarget
          ? Math.atan2(snapTarget.position.x - player.position.x, snapTarget.position.z - player.position.z)
          : Math.atan2(aimDir.x, aimDir.z);
      }
    } else if (snapTarget) {
      player.facingAngle = Math.atan2(snapTarget.position.x - player.position.x, snapTarget.position.z - player.position.z);
    }

    player.attackCooldown = heavy ? spec.cooldown * 1.35 : spec.cooldown;
    const prevCombo = player.comboStep;
    const maxCombo = player.activeWeapon === 'nagastra' ? 5 : 3;
    player.comboStep = heavy ? 0 : (player.comboStep + 1) % maxCombo;
    player.comboResetTimer = 1.15;
    if (player.triggerAttackAnimation) {
      player.triggerAttackAnimation(heavy, prevCombo);
    } else {
      player.swingAnimTimer = 0.22;
    }

    this.audio.playSwing(heavy, player.activeWeapon);

    const stats = player.getWeaponDamage(heavy);
    const astraElementMap = {
      agneyastra: { element: 'fire', color: '#fb923c' },
      varunastra: { element: 'water', color: '#38bdf8' },
      vayavyastra: { element: 'wind', color: '#c4b5fd' },
      brahmastra: { element: 'brahmastra', color: '#fde047' },
    };
    const infusedAstra = heavy && player.activeAstra ? astraElementMap[player.activeAstra] : null;
    if (infusedAstra) {
      stats.armorBreak = Math.round(stats.armorBreak * 1.25);
    }

    const forward = new THREE.Vector3(Math.sin(player.facingAngle), 0, Math.cos(player.facingAngle));

    // Crisp forward micro-lunge into melee range (skip if ranged bow or already point-blank)
    if (!stats.ranged && player.applyAttackLunge) {
      const distToSnap = snapTarget ? Math.hypot(snapTarget.position.x - player.position.x, snapTarget.position.z - player.position.z) : 3.0;
      if (distToSnap > 1.65) {
        player.applyAttackLunge(forward, heavy ? 1.55 : 1.0);
      }
    }

    if (stats.seismic) {
      this.particles.emitBurst(player.position.x, player.position.y + 0.4, player.position.z, '#fde047', 24, 11, 0.58, 1.5);
      this.particles.spawnShockwaveRing(player.position.x, player.position.y, player.position.z, '#fbbf24', 5.5, 0.48);
      this.particles.spawnGroundDecal(player.position.x, player.position.y, player.position.z, '#451a03', 3.4, 3.5);
      this.cameraCtrl.addShake(0.55, forward.x, forward.z);
    } else if (stats.ranged) {
      const scene = this.particles?.scene || null;
      const angles = heavy ? [-0.15, 0, 0.15] : [0];
      const arrowElem = infusedAstra ? infusedAstra.element : 'physical';
      const arrowColor = infusedAstra ? infusedAstra.color : '#fef08a';
      if (scene) {
        angles.forEach((off) => {
          const a = player.facingAngle + off;
          const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
          this._spawnArrowProjectile(scene, player.position, dir, arrowColor, stats.damage * (heavy ? 0.72 : 1.0), stats.armorBreak, arrowElem, heavy);
        });
        return true;
      }
      this.particles.spawnLightArrow(player.position, forward);
    } else {
      const sparkPos = player.position.clone().addScaledVector(forward, 1.5);
      const sparkColor = infusedAstra ? infusedAstra.color : stats.poison ? '#34d399' : heavy ? '#f97316' : '#f8fafc';
      this.particles.emitBurst(sparkPos.x, player.position.y + 1.1, sparkPos.z, sparkColor, heavy ? 12 : 7, 4.8, 0.28, heavy ? 1.05 : 0.85);
      if (infusedAstra) {
        this.particles.spawnShockwaveRing(sparkPos.x, player.position.y, sparkPos.z, infusedAstra.color, 3.6, 0.34);
      }
      if (player.activeWeapon === 'khadga' && !heavy && prevCombo === 2) {
        this.particles.spawnSlashWave(player.position, forward, '#fde047', 22, 0.44, 1.25);
      }
    }

    let hitAny = false;
    let brokeArmor = false;
    const element = infusedAstra ? infusedAstra.element : (stats.poison ? 'poison' : 'physical');
    const isKhadgaWave = player.activeWeapon === 'khadga' && !heavy && prevCombo === 2;
    const effectiveRange = isKhadgaWave ? 10.5 : stats.range + 0.55;

    for (const target of targets) {
      if (!target.alive) continue;
      const toTarget = new THREE.Vector3().subVectors(target.position, player.position);
      toTarget.y = 0;
      const dist = toTarget.length();
      if (dist > effectiveRange + target.radius) continue;

      if (dist > 0.001) toTarget.normalize();
      else toTarget.copy(forward);
      const angle = forward.angleTo(toTarget);
      const hitCondition = stats.ranged
        ? (angle <= 0.34 || target === snapTarget)
        : (angle <= stats.arc * 0.62 || stats.seismic || target === snapTarget);

      if (hitCondition) {
        hitAny = true;
        const hadArmor = target.armor > 0;
        const res = target.takeDamage(stats.damage, stats.armorBreak, toTarget, element);
        const justBroke = hadArmor && target.armor === 0;
        if (justBroke) brokeArmor = true;

        this.audio.playHit(justBroke, heavy);
        this.particles.emitBurst(target.position.x, target.position.y + 1.2, target.position.z, stats.poison ? '#34d399' : '#fca5a5', 9, 5.5, 0.35);

        if (this.floatingText && res.damage) {
          this.floatingText.spawn(target.position, `${res.damage}`, element, heavy);
          if (justBroke) this.floatingText.spawn(target.position, 'ARMOR BROKEN!', 'armor', true);
        }

        if (res.killed && onEnemyKilled) {
          onEnemyKilled(target);
        }
      }
    }

    if (hitAny) {
      this.cameraCtrl.addShake(heavy ? 0.48 : 0.18, forward.x, forward.z);
      if ((heavy || brokeArmor) && this.onHitStop) {
        this.onHitStop(brokeArmor ? 0.068 : 0.052);
      }
    }
    return true;
  }

  _spawnArrowProjectile(scene, origin, dir, color, damage, armorBreak, element, heavy) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 1.85, 6),
      new THREE.MeshBasicMaterial({ color })
    );
    mesh.position.set(origin.x, origin.y + 1.25, origin.z);
    mesh.rotation.x = Math.PI / 2;
    mesh.rotation.z = -Math.atan2(dir.x, dir.z);
    scene.add(mesh);

    this.projectiles.push({
      scene,
      mesh,
      dir: dir.clone().normalize(),
      speed: 36,
      life: 0.85,
      damage: Math.round(damage),
      armorBreak,
      element,
      heavy,
      hitSet: new Set(),
    });
  }

  updateProjectiles(dt, enemies, bosses, onEnemyKilled, sampleHeight = null) {
    if (this.projectiles.length === 0) return;
    const targets = [...enemies, ...bosses];

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      p.mesh.position.addScaledVector(p.dir, p.speed * dt);
      if (sampleHeight) {
        p.mesh.position.y = sampleHeight(p.mesh.position.x, p.mesh.position.z) + 1.25;
      }

      let consumed = false;
      for (const t of targets) {
        if (!t.alive || (t.ambushNight && !t.group.visible) || p.hitSet.has(t)) continue;
        const d = Math.hypot(t.position.x - p.mesh.position.x, t.position.z - p.mesh.position.z);
        if (d <= t.radius + 0.95) {
          p.hitSet.add(t);
          const hadArmor = t.armor > 0;
          const res = t.takeDamage(p.damage, p.armorBreak, p.dir, p.element);
          const justBroke = hadArmor && t.armor === 0;
          this.audio.playHit(justBroke, p.heavy);
          this.particles.emitBurst(t.position.x, t.position.y + 1.2, t.position.z, '#fef08a', 8, 5, 0.3);
          if (this.floatingText && res.damage) {
            this.floatingText.spawn(t.position, `${res.damage}`, p.element, p.heavy);
            if (justBroke) this.floatingText.spawn(t.position, 'ARMOR BROKEN!', 'armor', true);
          }
          if (res.killed && onEnemyKilled) onEnemyKilled(t);
          if (!p.heavy) {
            consumed = true;
            break;
          }
        }
      }

      if (consumed) {
        p.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  handleIncomingAttack(player, attacker, rawDamage, onGameOver) {
    const dir = new THREE.Vector3().subVectors(player.position, attacker.position);
    dir.y = 0;
    if (dir.lengthSq() > 0.001) dir.normalize();

    const outcome = player.takeDamage(rawDamage);
    if (outcome.parried) {
      this.audio.playParry();
      attacker.stagger(1.7);
      this.particles.emitBurst(player.position.x, player.position.y + 1.3, player.position.z, '#fde047', 16, 8, 0.45, 1.3);
      this.cameraCtrl.addShake(0.42, -dir.x, -dir.z);
      if (this.onHitStop) this.onHitStop(0.065);
      if (this.floatingText) this.floatingText.spawn(player.position, 'PARRY!', 'parry', true);
      return 'parried';
    }
    if (outcome.hit) {
      this.audio.playHit(false, false);
      this.particles.emitBurst(player.position.x, player.position.y + 1.1, player.position.z, '#ef4444', 10, 5, 0.35);
      this.cameraCtrl.addShake(0.36, dir.x, dir.z);
      if (this.floatingText && outcome.damage) {
        this.floatingText.spawn(player.position, `-${outcome.damage}`, 'playerHit', false);
      }
      if (player.hp <= 0 && onGameOver) {
        onGameOver();
      }
      return 'hit';
    }
    return 'dodged';
  }
}
