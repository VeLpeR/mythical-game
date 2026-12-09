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
    aggroRange: 15,
    attackRange: 2.6,
    color: '#ea580c',
    scale: 1.1,
    airborne: false,
    element: 'fire',
  },
  jala_serpent: {
    name: 'Jala-Naga Warrior',
    hp: 105,
    armor: 25,
    damage: 17,
    speed: 5.2,
    aggroRange: 15,
    attackRange: 2.7,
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
    speed: 6.1,
    aggroRange: 17,
    attackRange: 2.9,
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
    e.stateTimer = 0.6;
    e.telegraphRing.visible = true;
    e.glintMesh.visible = true;
  }
  execute(owner) {
    const e = owner.host;
    e.stateTimer -= e._dt;
    const p = 1 - Math.max(0, e.stateTimer / 0.6);
    e.telegraphRing.scale.setScalar(0.85 + p * 0.45);
    e.glintMesh.scale.setScalar(0.6 + Math.sin(p * Math.PI) * 1.3);
    e.glintMesh.rotation.y += e._dt * 12;

    if (e.stateTimer <= 0) {
      e.telegraphRing.visible = false;
      e.glintMesh.visible = false;
      if (e.animSM) e.animSM.fadeToAction(e.typeKey === 'rakshasa' ? 'HeavySlam' : 'LightAttack_1', 0.06, true, true);

      // Archetype attack dash: Asura Scouts & Agni Imps lunge forward on strike
      if (e.typeKey === 'asura_scout' || e.typeKey === 'agni_imp' || e.typeKey === 'vayu_harpy') {
        const dash = new THREE.Vector3().subVectors(e._playerRef.position, e.position);
        dash.y = 0;
        if (dash.lengthSq() > 0.01) {
          dash.normalize();
          e.position.addScaledVector(dash, 1.45);
        }
      }

      if (e._distToPlayer <= e.attackRange + 1.15) {
        e._onAttackHit(e, e._curDamage);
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
    this.wings = null;
    this.stateTimer = 0;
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

    return g;
  }

  async _tryLoadCustomGLB() {
    if (!this.assets) return;
    const loaded = await this.assets.loadGLB(`./assets/models/characters/enemy_${this.typeKey}.glb`);
    if (!loaded) return;
    if (this.rigRoot) this.group.remove(this.rigRoot);
    this.rigRoot = loaded.scene;
    this.group.add(this.rigRoot);
    const clips = loaded.animations && loaded.animations.length ? loaded.animations : this.assets.sharedClips;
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
    const mult = this.typeKey === 'rakshasa' ? 0.55 : 1.0; // Rakshasa Brutes have high stagger resistance
    this.stateTimer = duration * mult;
    this.yukaSM.changeTo('staggered');
  }

  die() {
    this.alive = false;
    this.group.visible = false;
  }

  update(dt, player, isNight, onAttackHit) {
    if (!this.alive) return;

    // Night-time ambush squads remain hidden by day and emerge at night
    if (this.ambushNight) {
      this.group.visible = isNight;
      if (!isNight) return;
    }

    if (this.wings) {
      const flap = Math.sin(performance.now() * 0.014 + this.home.x) * 0.45;
      this.wings[0].rotation.z = flap;
      this.wings[1].rotation.z = -flap;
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
    this._distToPlayer = Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      this.bodyMat.emissive.set('#ffffff');
      this.bodyMat.emissiveIntensity = 1.65;
    } else {
      this.bodyMat.emissiveIntensity = 1.0;
      this.bodyMat.emissive.set(
        this.state === 'staggered' ? '#facc15' : isNight ? '#450a0a' : '#000000'
      );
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
