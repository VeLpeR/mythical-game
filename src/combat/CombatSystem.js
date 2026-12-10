import * as THREE from 'three';
import { WEAPON_CATALOG } from '../entities/Player.js';

/**
 * Real-time melee combat system: light combos, heavy armor-breakers,
 * Nagastra poison blades, Vajra-Gada seismic slam, and parry counter-attacks.
 */
export class CombatSystem {
  constructor(particles, audio, cameraCtrl, floatingText = null, onHitStop = null, onHitConfirm = null) {
    this.particles = particles;
    this.audio = audio;
    this.cameraCtrl = cameraCtrl;
    this.floatingText = floatingText;
    this.onHitStop = onHitStop;
    this.onHitConfirm = onHitConfirm;
    this.projectiles = [];
    this.pendingSwings = [];
  }

  performMeleeAttack(player, enemies, bosses, heavy = false, onEnemyKilled = null, aimPoint = null, hoveredTarget = null, options = null) {
    if (player.attackCooldown > 0) return false;
    const spec = WEAPON_CATALOG[player.activeWeapon] || WEAPON_CATALOG.khadga;

    if (heavy) {
      if (player.stamina < 24) return false;
      player.stamina -= 24;
    }

    const targets = [...enemies, ...bosses].filter((t) => t.alive && !(t.ambushNight && !t.group.visible));

    // Direct Crosshair / Mouse Aim + Soft Snap-Targeting
    const snapMaxDist = spec.ranged ? 28 : spec.range + 4.8;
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
          if (ang <= 0.78 && d + ang * 3.0 < bestScore) {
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

    const tempoMult = player.sadhanaPerks?.vajraTempo ? 0.82 : 1.0;
    player.attackCooldown = (heavy ? spec.cooldown * 1.35 : spec.cooldown) * tempoMult;
    const prevCombo = player.comboStep;
    const maxCombo = player.activeWeapon === 'nagastra' ? 5 : 3;
    player.comboStep = heavy ? 0 : (player.comboStep + 1) % maxCombo;
    player.comboResetTimer = 1.25;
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

    // Crisp forward step-lunge into melee range (scaled cleanly per combo finisher)
    if (!stats.ranged && player.applyAttackLunge) {
      const distToSnap = snapTarget ? Math.hypot(snapTarget.position.x - player.position.x, snapTarget.position.z - player.position.z) : 3.2;
      if (distToSnap > 1.55) {
        const lungeDist = heavy ? 1.65 : prevCombo === 2 ? 1.35 : 0.92;
        player.applyAttackLunge(forward, Math.min(lungeDist, Math.max(0.55, distToSnap - 1.25)));
      }
    }

    const swingPayload = {
      player,
      enemies,
      bosses,
      heavy,
      prevCombo,
      stats,
      infusedAstra,
      snapTarget,
      aimPoint: aimPoint ? aimPoint.clone() : null,
      onEnemyKilled,
      onPostImpact: options?.onPostImpact || null,
    };

    if (options?.deferredImpact && !stats.ranged) {
      const hitDelay = heavy ? 0.135 : prevCombo === 2 ? 0.09 : 0.068;
      this.pendingSwings.push({ delay: hitDelay, payload: swingPayload });
      return true;
    }

    this._resolveSwingImpact(swingPayload);
    return true;
  }

  update(dt, enemies, bosses, onEnemyKilled, sampleHeight = null) {
    for (let i = this.pendingSwings.length - 1; i >= 0; i--) {
      const entry = this.pendingSwings[i];
      entry.delay -= dt;
      if (entry.delay <= 0) {
        this.pendingSwings.splice(i, 1);
        this._resolveSwingImpact(entry.payload);
      }
    }
    this.updateProjectiles(dt, enemies, bosses, onEnemyKilled, sampleHeight);
  }

  _resolveSwingImpact({ player, enemies, bosses, heavy, prevCombo, stats, infusedAstra, snapTarget, aimPoint, onEnemyKilled, onPostImpact }) {
    const targets = [...enemies, ...bosses].filter((t) => t.alive && !(t.ambushNight && !t.group.visible));
    const forward = new THREE.Vector3(Math.sin(player.facingAngle), 0, Math.cos(player.facingAngle));

    if (stats.seismic) {
      this.particles.emitBurst(player.position.x, player.position.y + 0.4, player.position.z, '#fde047', 24, 11, 0.58, 1.5);
      this.particles.spawnShockwaveRing(player.position.x, player.position.y, player.position.z, '#fbbf24', 5.5, 0.48);
      this.particles.spawnGroundDecal(player.position.x, player.position.y, player.position.z, '#451a03', 3.4, 3.5);
      this.cameraCtrl.addShake(0.55, forward.x, forward.z);
      this.cameraCtrl.addFovKick?.(2.8);
    } else if (stats.ranged) {
      const scene = this.particles?.scene || null;
      const angles = heavy ? [-0.12, 0, 0.12] : [0];
      const arrowElem = infusedAstra ? infusedAstra.element : 'physical';
      const arrowColor = infusedAstra ? infusedAstra.color : '#fef08a';
      if (scene) {
        const origin = new THREE.Vector3(player.position.x, player.position.y + 1.32, player.position.z);
        let baseDir = forward.clone();
        const aimDest = snapTarget
          ? new THREE.Vector3(snapTarget.position.x, snapTarget.position.y + 1.15, snapTarget.position.z)
          : aimPoint
            ? new THREE.Vector3(aimPoint.x, aimPoint.y + 0.95, aimPoint.z)
            : null;
        if (aimDest) {
          baseDir.subVectors(aimDest, origin).normalize();
        }
        const upAxis = new THREE.Vector3(0, 1, 0);
        angles.forEach((off) => {
          const dir = baseDir.clone().applyAxisAngle(upAxis, off);
          this._spawnArrowProjectile(scene, player.position, dir, arrowColor, stats.damage * (heavy ? 0.72 : 1.0), stats.armorBreak, arrowElem, heavy);
        });
        this.cameraCtrl.addShake(heavy ? 0.22 : 0.1, forward.x, forward.z);
        this.cameraCtrl.addFovKick?.(heavy ? 1.8 : 0.8);
        return;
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
    let didRiposte = false;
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
        const isRiposte = !heavy && !stats.ranged && target.state === 'staggered';
        if (isRiposte) didRiposte = true;
        const dmgToDeal = isRiposte ? Math.round(stats.damage * 2.2) : stats.damage;
        const breakToDeal = isRiposte ? stats.armorBreak + 30 : stats.armorBreak;

        const hadArmor = target.armor > 0;
        const res = target.takeDamage(dmgToDeal, breakToDeal, toTarget, element);
        const justBroke = hadArmor && target.armor === 0;
        if (justBroke) brokeArmor = true;

        this.audio.playHit(justBroke || isRiposte, heavy || isRiposte);
        const impactColor = isRiposte || justBroke ? '#fde047' : infusedAstra ? infusedAstra.color : stats.poison ? '#34d399' : '#fb923c';
        this.particles.emitBurst(target.position.x, target.position.y + 1.2, target.position.z, impactColor, heavy || justBroke || isRiposte ? 16 : 9, 6.6, 0.38);
        if (isRiposte) {
          this.particles.spawnShockwaveRing(target.position.x, target.position.y, target.position.z, '#fde047', 4.2, 0.36);
        }

        if (this.floatingText && res.damage) {
          this.floatingText.spawn(target.position, isRiposte ? `RIPOSTE! ${res.damage}` : `${res.damage}`, isRiposte ? 'parry' : element, heavy || isRiposte);
          if (justBroke) this.floatingText.spawn(target.position, 'ARMOR BROKEN!', 'armor', true);
        }

        if (res.killed && onEnemyKilled) {
          onEnemyKilled(target);
        }
      }
    }

    if (hitAny) {
      this.cameraCtrl.addShake(didRiposte ? 0.65 : heavy ? 0.52 : prevCombo === 2 ? 0.3 : 0.2, forward.x, forward.z);
      this.cameraCtrl.addFovKick?.(didRiposte ? 3.4 : heavy || brokeArmor ? 2.6 : 1.1);
      if (this.onHitConfirm) this.onHitConfirm(heavy || brokeArmor || didRiposte);
      if ((didRiposte || heavy || prevCombo === 2 || brokeArmor) && this.onHitStop) {
        this.onHitStop(didRiposte ? 0.075 : brokeArmor ? 0.068 : heavy ? 0.052 : 0.032);
      }
    }
    if (onPostImpact) onPostImpact(hitAny);
  }

  _spawnArrowProjectile(scene, origin, dir, color, damage, armorBreak, element, heavy) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 1.85, 6),
      new THREE.MeshBasicMaterial({ color })
    );
    mesh.position.set(origin.x, origin.y + 1.32, origin.z);
    const normDir = dir.clone().normalize();
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normDir);
    scene.add(mesh);

    this.projectiles.push({
      scene,
      mesh,
      dir: normDir,
      speed: 40,
      life: 0.9,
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
      if (sampleHeight && p.dir.y < 0.02) {
        const minY = sampleHeight(p.mesh.position.x, p.mesh.position.z) + 0.35;
        if (p.mesh.position.y < minY) p.mesh.position.y = minY;
      }

      let consumed = false;
      for (const t of targets) {
        if (!t.alive || (t.ambushNight && !t.group.visible) || p.hitSet.has(t)) continue;
        const d = Math.hypot(t.position.x - p.mesh.position.x, t.position.z - p.mesh.position.z);
        if (d <= t.radius + 1.05) {
          p.hitSet.add(t);
          const hadArmor = t.armor > 0;
          const res = t.takeDamage(p.damage, p.armorBreak, p.dir, p.element);
          const justBroke = hadArmor && t.armor === 0;
          this.audio.playHit(justBroke, p.heavy);
          this.particles.emitBurst(t.position.x, t.position.y + 1.2, t.position.z, justBroke ? '#fde047' : '#fef08a', 10, 5.5, 0.32);
          if (this.onHitConfirm) this.onHitConfirm(p.heavy || justBroke);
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
      attacker.stagger(player.sadhanaPerks?.rudraRiposte ? 2.2 : 1.7);
      if (player.sadhanaPerks?.rudraRiposte) {
        this.particles.spawnShockwaveRing(player.position.x, player.position.y, player.position.z, '#fde047', 4.6, 0.42);
        attacker.takeDamage?.(26, 20, dir.clone().negate(), 'physical');
      }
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
