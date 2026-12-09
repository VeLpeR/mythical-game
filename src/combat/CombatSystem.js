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
  }

  performMeleeAttack(player, enemies, bosses, heavy = false, onEnemyKilled = null, aimPoint = null, hoveredTarget = null) {
    if (player.attackCooldown > 0) return false;
    const spec = WEAPON_CATALOG[player.activeWeapon] || WEAPON_CATALOG.khadga;

    if (heavy) {
      if (player.stamina < 24) return false;
      player.stamina -= 24;
    }

    const targets = [...enemies, ...bosses];

    // Direct Mouse Aim + Soft Snap-Targeting
    let snapTarget = hoveredTarget && hoveredTarget.alive ? hoveredTarget : null;
    if (aimPoint && !snapTarget) {
      const aimDir = new THREE.Vector3(aimPoint.x - player.position.x, 0, aimPoint.z - player.position.z);
      if (aimDir.lengthSq() > 0.01) {
        aimDir.normalize();
        let bestScore = Infinity;
        for (const t of targets) {
          if (!t.alive) continue;
          const toT = new THREE.Vector3(t.position.x - player.position.x, 0, t.position.z - player.position.z);
          const d = toT.length();
          if (d > (spec.ranged ? 18 : spec.range + 3.2)) continue;
          toT.normalize();
          const ang = aimDir.angleTo(toT);
          if (ang <= 0.85 && d + ang * 3 < bestScore) {
            bestScore = d + ang * 3;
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
    player.comboResetTimer = 1.1;
    if (player.triggerAttackAnimation) {
      player.triggerAttackAnimation(heavy, prevCombo);
    } else {
      player.swingAnimTimer = 0.22;
    }

    this.audio.playSwing(heavy, player.activeWeapon);

    const stats = player.getWeaponDamage(heavy);
    const forward = new THREE.Vector3(Math.sin(player.facingAngle), 0, Math.cos(player.facingAngle));

    // Crisp forward micro-lunge into melee range (skip if ranged bow or already point-blank)
    if (!stats.ranged && player.applyAttackLunge) {
      const distToSnap = snapTarget ? Math.hypot(snapTarget.position.x - player.position.x, snapTarget.position.z - player.position.z) : 3.0;
      if (distToSnap > 1.75) {
        player.applyAttackLunge(forward, heavy ? 1.5 : 0.95);
      }
    }

    if (stats.seismic) {
      this.particles.emitBurst(player.position.x, player.position.y + 0.4, player.position.z, '#fde047', 24, 11, 0.58, 1.5);
      this.particles.spawnShockwaveRing(player.position.x, player.position.y, player.position.z, '#fbbf24', 5.5, 0.48);
      this.particles.spawnGroundDecal(player.position.x, player.position.y, player.position.z, '#451a03', 3.4, 3.5);
      this.cameraCtrl.addShake(0.55, forward.x, forward.z);
    } else if (stats.ranged) {
      this.particles.spawnLightArrow(player.position, forward);
    } else {
      const sparkPos = player.position.clone().addScaledVector(forward, 1.5);
      this.particles.emitBurst(sparkPos.x, player.position.y + 1.1, sparkPos.z, stats.poison ? '#34d399' : heavy ? '#f97316' : '#f8fafc', 7, 4.5, 0.25, 0.85);
      if (player.activeWeapon === 'khadga' && !heavy && prevCombo === 2) {
        this.particles.spawnSlashWave(player.position, forward, '#fde047', 22, 0.44, 1.25);
      }
    }

    let hitAny = false;
    let brokeArmor = false;
    const element = stats.poison ? 'poison' : 'physical';
    const isKhadgaWave = player.activeWeapon === 'khadga' && !heavy && prevCombo === 2;
    const effectiveRange = isKhadgaWave ? 10.5 : stats.range + 0.45;

    for (const target of targets) {
      if (!target.alive) continue;
      const toTarget = new THREE.Vector3().subVectors(target.position, player.position);
      toTarget.y = 0;
      const dist = toTarget.length();
      if (dist > effectiveRange + target.radius) continue;

      toTarget.normalize();
      const angle = forward.angleTo(toTarget);
      const hitCondition = stats.ranged
        ? angle <= 0.28
        : (angle <= stats.arc * 0.58 || stats.seismic || target === snapTarget);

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
