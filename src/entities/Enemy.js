import * as THREE from 'three';
import * as YUKA from 'yuka';
import { AnimationStateMachine } from '../engine/AnimationStateMachine.js';

export const ENEMY_TYPES = {
  asura_scout: {
    name: 'Asura Scout',
    hp: 65,
    armor: 0,
    damage: 12,
    speed: 4.8,
    aggroRange: 14,
    attackRange: 2.3,
    color: '#991b1b',
    scale: 1.0,
    airborne: false,
    element: 'physical',
  },
  rakshasa: {
    name: 'Rakshasa Marauder',
    hp: 110,
    armor: 45,
    damage: 18,
    speed: 4.3,
    aggroRange: 15,
    attackRange: 2.6,
    color: '#581c87',
    scale: 1.25,
    airborne: false,
    element: 'shadow',
  },
  agni_imp: {
    name: 'Agni-Asura Fiend',
    hp: 95,
    armor: 30,
    damage: 19,
    speed: 5.0,
    aggroRange: 16,
    attackRange: 6.2,
    color: '#ea580c',
    scale: 1.05,
    airborne: false,
    element: 'fire',
  },
  jala_serpent: {
    name: 'Jala-Naga Warrior',
    hp: 105,
    armor: 25,
    damage: 17,
    speed: 5.3,
    aggroRange: 15,
    attackRange: 3.0,
    color: '#0284c7',
    scale: 1.15,
    airborne: false,
    element: 'water',
  },
  vayu_harpy: {
    name: 'Vayu-Pishacha (Airborne)',
    hp: 85,
    armor: 0,
    damage: 16,
    speed: 6.2,
    aggroRange: 18,
    attackRange: 5.2,
    color: '#7c3aed',
    scale: 1.0,
    airborne: true,
    element: 'wind',
  },
};

class PatrolState extends YUKA.State {
  execute(owner) {
    const e = owner.host;
    e.patrolAngle += e._dt * 0.7;
    const tx = e.home.x + Math.cos(e.patrolAngle) * 4.5;
    const tz = e.home.z + Math.sin(e.patrolAngle) * 4.5;
    const dx = tx - e.position.x;
    const dz = tz - e.position.z;
    const d = Math.hypot(dx, dz) || 1;
    e.position.x += (dx / d) * e._curSpeed * 0.45 * e._dt;
    e.position.z += (dz / d) * e._curSpeed * 0.45 * e._dt;
    e.group.rotation.y = Math.atan2(dx, dz);
    if (e.animSM && !e.animSM.isLocked()) e.animSM.fadeToAction('Walk', 0.16);
    if (e._distToPlayer <= e.aggroRange) {
      e.yukaSM.changeTo('chase');
      e._alertSquad();
    }
  }
}

class FlankChaseState extends YUKA.State {
  execute(owner) {
    const e = owner.host;
    const player = e._playerRef;
    const toPlayer = new THREE.Vector3().subVectors(player.position, e.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    if (dist > e.aggroRange * 1.45) {
      e.yukaSM.changeTo('patrol');
      return;
    }

    // Group coordination: circle/flank tangentially when in mid-range
    toPlayer.normalize();
    const tangent = new THREE.Vector3(-toPlayer.z * e.flankSign, 0, toPlayer.x * e.flankSign);
    const flankWeight = dist < e.attackRange * 2.3 ? 0.65 : 0.25;
    const steer = toPlayer.clone().addScaledVector(tangent, flankWeight).normalize();

    if (dist <= e.attackRange) {
      e.yukaSM.changeTo('windup');
      return;
    }

    e.position.addScaledVector(steer, e._curSpeed * e._dt);
    e.group.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);
    if (e.animSM && !e.animSM.isLocked()) e.animSM.fadeToAction('Run', 0.14);
  }
}

class WindupState extends YUKA.State {
  enter(owner) {
    const e = owner.host;
    const durMap = { asura_scout: 0.44, rakshasa: 0.78, agni_imp: 0.58, jala_serpent: 0.52, vayu_harpy: 0.55 };
    e.stateTimer = durMap[e.typeKey] || 0.6;
    e._windupTotal = e.stateTimer;
    e.telegraphRing.visible = true;
    e.glintMesh.visible = true;
  }
  execute(owner) {
    const e = owner.host;
    e.stateTimer -= e._dt;
    const p = 1 - Math.max(0, e.stateTimer / (e._windupTotal || 0.6));
    e.telegraphRing.scale.setScalar(0.85 + p * (e.typeKey === 'rakshasa' ? 0.75 : 0.45));
    e.glintMesh.scale.setScalar(0.6 + Math.sin(p * Math.PI) * 1.3);
    e.glintMesh.rotation.y += e._dt * 12;

    const toP = new THREE.Vector3().subVectors(e._playerRef.position, e.position);
    toP.y = 0;
    if (toP.lengthSq() > 0.01) e.group.rotation.y = Math.atan2(toP.x, toP.z);

    if (e.stateTimer <= 0) {
      e.telegraphRing.visible = false;
      e.glintMesh.visible = false;
      if (e.animSM) e.animSM.fadeToAction(e.typeKey === 'rakshasa' ? 'HeavySlam' : 'LightAttack_1', 0.06, true, true);

      const dir = toP.lengthSq() > 0.01 ? toP.clone().normalize() : new THREE.Vector3(0, 0, 1);

      if (e.typeKey === 'agni_imp' || e.typeKey === 'vayu_harpy') {
        // Ranged firebolt / wind-slash projectile + burst
        e._spawnProjectile(dir, e.typeKey === 'agni_imp' ? '#fb923c' : '#c4b5fd');
        if (e._particlesRef) {
          e._particlesRef.emitBurst(e.position.x, e.position.y + 1.3, e.position.z, e.typeKey === 'agni_imp' ? '#fb923c' : '#c4b5fd', 10, 6, 0.35);
        }
        if (e._distToPlayer <= 2.6) {
          e._onAttackHit(e, e._curDamage);
        }
      } else {
        // Melee lunge/slam archetypes
        if (e.typeKey === 'asura_scout' || e.typeKey === 'jala_serpent') {
          e.position.addScaledVector(dir, e.typeKey === 'jala_serpent' ? 1.85 : 1.5);
        } else if (e.typeKey === 'rakshasa' && e._particlesRef) {
          const slamPt = e.position.clone().addScaledVector(dir, 1.4);
          e._particlesRef.spawnShockwaveRing(slamPt.x, e.position.y, slamPt.z, '#f97316', 4.2, 0.42);
        }
        const reachBonus = e.typeKey === 'rakshasa' ? 1.45 : 1.15;
        if (e._distToPlayer <= e.attackRange + reachBonus) {
          e._onAttackHit(e, e._curDamage);
        }
      }
      e.yukaSM.changeTo('recover');
    }
  }
  exit(owner) {
    owner.host.telegraphRing.visible = false;
    owner.host.glintMesh.visible = false;
  }
}

class RecoverState extends YUKA.State {
  enter(owner) { owner.host.stateTimer = 0.72; }
  execute(owner) {
    const e = owner.host;
    e.stateTimer -= e._dt;
    if (e.animSM && !e.animSM.isLocked()) e.animSM.fadeToAction('Idle', 0.16);
    if (e.stateTimer <= 0) e.yukaSM.changeTo('chase');
  }
}

class StaggerRetreatState extends YUKA.State {
  execute(owner) {
    const e = owner.host;
    e.stateTimer -= e._dt;
    // Retreat gently away from player when staggered
    const away = new THREE.Vector3().subVectors(e.position, e._playerRef.position);
    away.y = 0;
    if (away.lengthSq() > 0.01) {
      away.normalize();
      e.position.addScaledVector(away, 2.2 * e._dt);
    }
    if (e.stateTimer <= 0) e.yukaSM.changeTo('chase');
  }
}

export class Enemy {
  constructor(scene, physics, typeKey, x, z, questTag = null, assets = null) {
    this.scene = scene;
    this.physics = physics;
    this.assets = assets;
    this.typeKey = typeKey;
    const spec = ENEMY_TYPES[typeKey] || ENEMY_TYPES.asura_scout;

    this.name = spec.name;
    this.maxHp = spec.hp;
    this.hp = spec.hp;
    this.maxArmor = spec.armor;
    this.armor = spec.armor;
    this.baseDamage = spec.damage;
    this.baseSpeed = spec.speed;
    this.aggroRange = spec.aggroRange;
    this.attackRange = spec.attackRange;
    this.airborne = spec.airborne;
    this.element = spec.element;
    this.questTag = questTag;

    this.home = new THREE.Vector3(x, physics.getHeightAt(x, z), z);
    this.position = this.home.clone();
    this.radius = 0.78 * spec.scale;
    this.alive = true;

    this.flankSign = Math.random() > 0.5 ? 1 : -1;
    this.ambushNight = Boolean(questTag && questTag.ambushNight);
    this.squadId = questTag && questTag.squadId ? questTag.squadId : null;
    this.wings = null;
    this.projectiles = [];
    this.stateTimer = 0;
    this._windupTotal = 0.6;
    this.patrolAngle = Math.random() * Math.PI * 2;
    this.burnTimer = 0;
    this.poisonTimer = 0;
    this.hitFlashTimer = 0;
    this.velocity = new THREE.Vector3();

    this.animSM = null;
    this.group = this._buildMesh(spec);
    this.scene.add(this.group);

    // Yuka Vehicle + StateMachine
    this.yukaVehicle = new YUKA.Vehicle();
    this.yukaVehicle.host = this;
    this.yukaSM = new YUKA.StateMachine(this.yukaVehicle);
    this.yukaSM.add('patrol', new PatrolState());
    this.yukaSM.add('chase', new FlankChaseState());
    this.yukaSM.add('windup', new WindupState());
    this.yukaSM.add('recover', new RecoverState());
    this.yukaSM.add('staggered', new StaggerRetreatState());
    this.yukaSM.changeTo('patrol');

    this.syncTransform();
    this._tryLoadCustomGLB();
  }

  get state() {
    if (!this.yukaSM || !this.yukaSM.currentState) return 'patrol';
    if (this.yukaSM.currentState instanceof FlankChaseState) return 'chase';
    if (this.yukaSM.currentState instanceof WindupState) return 'windup';
    if (this.yukaSM.currentState instanceof RecoverState) return 'recover';
    if (this.yukaSM.currentState instanceof StaggerRetreatState) return 'staggered';
    return 'patrol';
  }

  _buildMesh(spec) {
    const g = new THREE.Group();
    const s = spec.scale;

    if (this.assets) {
      const rig = this.assets.buildEnemyArchetypeRig(this.typeKey, spec);
      this.rigRoot = rig.root;
      this.bodyMat = rig.bodyMat;
      this.wings = rig.wings || null;
      this.animSM = new AnimationStateMachine(this.rigRoot, rig.clips);
      g.add(this.rigRoot);
    } else {
      this.bodyMat = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.65 });
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * s, 0.55 * s, 1.4 * s, 8), this.bodyMat);
      torso.position.y = (spec.airborne ? 1.8 : 0.85) * s;
      g.add(torso);
    }

    // Attack Telegraph Ring + Weapon Glint
    this.telegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(0.8 * s, 1.45 * s, 24),
      new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
    );
    this.telegraphRing.rotation.x = -Math.PI / 2;
    this.telegraphRing.position.y = 0.14;
    this.telegraphRing.visible = false;
    g.add(this.telegraphRing);

    this.glintMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28 * s, 0),
      new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.95 })
    );
    this.glintMesh.position.set(0.45 * s, 1.45 * s, 0.45 * s);
    this.glintMesh.visible = false;
    g.add(this.glintMesh);

    if (this.assets) {
      g.add(this.assets.createContactShadow(0.75 * s));
    }

    return g;
  }

  async _tryLoadCustomGLB() {
    if (!this.assets) return;
    const spec = ENEMY_TYPES[this.typeKey] || ENEMY_TYPES.asura_scout;
    const loaded = await this.assets.loadModelBySlug('characters', `enemy_${this.typeKey}`, {
      targetHeight: 1.85 * spec.scale,
    });
    if (!loaded) return;
    if (this.rigRoot) this.group.remove(this.rigRoot);
    this.rigRoot = loaded.scene;
    this._glbMaterials = this.assets.cloneInstanceMaterials(this.rigRoot);
    this.group.add(this.rigRoot);
    const clips = this.assets.mergeAnimationClips(loaded.animations || []);
    this.animSM = new AnimationStateMachine(this.rigRoot, clips);
  }

  takeDamage(amount, armorBreak = 0, knockDir = null, element = 'physical') {
    if (!this.alive) return { killed: false };

    if (this.armor > 0) {
      this.armor = Math.max(0, this.armor - armorBreak);
    }

    let mult = this.armor > 0 ? 0.55 : 1.0;
    if (this.element === 'fire' && element === 'water') mult *= 1.65;
    if (this.element === 'water' && element === 'fire') mult *= 1.25;
    if (this.airborne && element === 'wind') mult *= 1.85;

    const finalDmg = Math.max(2, Math.round(amount * mult));
    this.hp = Math.max(0, this.hp - finalDmg);
    this.hitFlashTimer = 0.095;
    if (this.animSM && !this.animSM.isLocked()) this.animSM.fadeToAction('HitReact', 0.05, true, true);

    if (knockDir) {
      this.velocity.addScaledVector(knockDir, 7.5);
    }

    if (element === 'fire') this.burnTimer = 3.0;
    if (element === 'poison') this.poisonTimer = 4.0;
    if (element === 'wind' && this.airborne) {
      this.stagger(1.6);
    }

    if (this.hp <= 0) {
      this.die();
      return { killed: true, damage: finalDmg };
    }
    return { killed: false, damage: finalDmg };
  }

  stagger(duration = 1.4) {
    const mult = this.typeKey === 'rakshasa' ? 0.45 : 1.0; // Rakshasa Brutes have high stagger resistance
    this.stateTimer = duration * mult;
    this.yukaSM.changeTo('staggered');
  }

  die() {
    this.alive = false;
    this.group.visible = false;
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles.length = 0;
  }

  _alertSquad() {
    if (!this._allEnemiesRef) return;
    for (const mate of this._allEnemiesRef) {
      if (!mate.alive || mate === this) continue;
      if (mate.ambushNight && !mate.group.visible) continue;
      const sameSquad = this.squadId && mate.squadId === this.squadId;
      const closeEnough = mate.position.distanceTo(this.position) <= 12;
      if ((sameSquad || closeEnough) && mate.state === 'patrol') {
        mate.yukaSM.changeTo('chase');
      }
    }
  }

  _spawnProjectile(dir, color) {
    const isWind = this.typeKey === 'vayu_harpy';
    const geo = isWind ? new THREE.TorusGeometry(0.42, 0.1, 6, 12, Math.PI) : new THREE.OctahedronGeometry(0.28, 0);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
    mesh.position.set(this.position.x, this.position.y + 1.3, this.position.z);
    if (isWind) {
      mesh.rotation.x = Math.PI / 2;
      mesh.rotation.z = -Math.atan2(dir.x, dir.z);
    }
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      dir: dir.clone().normalize(),
      speed: isWind ? 15.5 : 13.0,
      life: 1.6,
      damage: this._curDamage,
    });
  }

  update(dt, player, isNight, onAttackHit, allEnemies = null, particles = null) {
    // Update active enemy projectiles even if enemy is defeated
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.mesh.position.addScaledVector(pr.dir, pr.speed * dt);
      pr.mesh.rotation.y += dt * 8;
      const hitPlayer = player && Math.hypot(pr.mesh.position.x - player.position.x, pr.mesh.position.z - player.position.z) <= 1.25;
      if (hitPlayer) {
        onAttackHit(this, pr.damage);
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      } else if (pr.life <= 0) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    if (!this.alive) return;

    // Night-time ambush squads remain hidden by day and emerge at night
    if (this.ambushNight) {
      this.group.visible = isNight;
      if (!isNight) return;
    }

    if (this.wings) {
      const flap = Math.sin(performance.now() * 0.015 + this.home.x) * 0.45;
      this.wings[0].rotation.z = flap;
      this.wings[1].rotation.z = -flap;
      if (this.rigRoot) {
        this.rigRoot.position.y = Math.sin(performance.now() * 0.005 + this.home.z) * 0.22;
      }
    }

    if (this.burnTimer > 0) {
      this.burnTimer -= dt;
      this.hp -= 6 * dt;
      if (this.hp <= 0) { this.die(); return; }
    }
    if (this.poisonTimer > 0) {
      this.poisonTimer -= dt;
      this.hp -= 5 * dt;
      if (this.hp <= 0) { this.die(); return; }
    }

    const nightMult = isNight ? 1.35 : 1.0;
    this._curSpeed = this.baseSpeed * nightMult;
    this._curDamage = Math.round(this.baseDamage * nightMult);
    this._dt = dt;
    this._playerRef = player;
    this._onAttackHit = onAttackHit;
    this._allEnemiesRef = allEnemies;
    this._particlesRef = particles;
    this._distToPlayer = Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 1.65;
      if (this._glbMaterials) {
        for (const m of this._glbMaterials) {
          if (m.emissive) {
            m.emissive.set('#ffffff');
            m.emissiveIntensity = 0.9;
          }
        }
      }
    } else {
      this.bodyMat.emissiveIntensity = 1.0;
      const targetHex = this.state === 'staggered' ? '#facc15' : isNight ? '#450a0a' : '#000000';
      this.bodyMat.emissive.set(targetHex);
      if (this._glbMaterials) {
        for (const m of this._glbMaterials) {
          if (m.emissive) {
            m.emissive.set(targetHex);
            m.emissiveIntensity = targetHex === '#000000' ? 0.0 : 0.42;
          }
        }
      }
    }

    if (this.velocity.lengthSq() > 0.01) {
      this.position.addScaledVector(this.velocity, dt);
      this.velocity.multiplyScalar(Math.exp(-8 * dt));
    }

    this.yukaSM.update();
    if (this.animSM) this.animSM.update(dt);

    this.physics.resolveMovement(this.position, this.radius);
    this.syncTransform();
  }

  syncTransform() {
    this.group.position.copy(this.position);
  }
}
