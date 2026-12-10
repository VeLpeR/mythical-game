import * as THREE from 'three';
import * as YUKA from 'yuka';
import { AnimationStateMachine } from '../engine/AnimationStateMachine.js';

export const BOSS_CONFIGS = {
  vanguard_captain: {
    name: 'Vanguard Captain Krura',
    hp: 260,
    armor: 80,
    damage: 22,
    speed: 4.5,
    scale: 1.55,
    color: '#b91c1c',
    element: 'physical',
    x: 0,
    z: -8,
  },
  solar_guardian: {
    name: 'Surya-Graha (Eclipse Sentinel)',
    hp: 310,
    armor: 100,
    damage: 23,
    speed: 4.7,
    scale: 1.65,
    color: '#ca8a04',
    element: 'fire',
    x: 56,
    z: 18,
  },
  agni_guardian: {
    name: 'Kala-Dahana (Agni Guardian)',
    hp: 440,
    armor: 140,
    damage: 28,
    speed: 4.8,
    scale: 1.9,
    color: '#ea580c',
    element: 'fire',
    x: -98,
    z: -82,
  },
  varuna_guardian: {
    name: 'Samudra-Graha (Varuna Guardian)',
    hp: 460,
    armor: 110,
    damage: 27,
    speed: 5.0,
    scale: 1.9,
    color: '#0284c7',
    element: 'water',
    x: 96,
    z: 68,
  },
  vayu_guardian: {
    name: 'Marut-Bheda (Vayu Guardian)',
    hp: 420,
    armor: 90,
    damage: 26,
    speed: 5.8,
    scale: 1.8,
    color: '#7c3aed',
    element: 'wind',
    x: 98,
    z: -82,
  },
  kumbha_rakshasa: {
    name: 'Kumbha-Rakshasa (Grove Mini-Boss)',
    hp: 360,
    armor: 120,
    damage: 25,
    speed: 4.4,
    scale: 1.75,
    color: '#15803d',
    element: 'shadow',
    x: -88,
    z: 72,
  },
  takshaka_spawn: {
    name: 'Takshaka-Spawn (Serpent Guardian)',
    hp: 380,
    armor: 70,
    damage: 24,
    speed: 5.6,
    scale: 1.7,
    color: '#059669',
    element: 'poison',
    x: -132,
    z: 102,
  },
  mahasura: {
    name: 'Demon King Mahasura',
    hp: 960,
    armor: 240,
    damage: 35,
    speed: 5.4,
    scale: 2.45,
    color: '#4c0519',
    element: 'cosmic',
    x: 0,
    z: -142,
  },
};

class BossIdleState extends YUKA.State {
  execute(owner) {
    const b = owner.host;
    if (b.animSM) b.animSM.fadeToAction('Idle', 0.2);
    if (b.activeEncounter) b.yukaSM.changeTo('chase');
  }
}

class BossChaseState extends YUKA.State {
  execute(owner) {
    const b = owner.host;
    if (!b.activeEncounter) { b.yukaSM.changeTo('idle'); return; }
    const toPlayer = new THREE.Vector3().subVectors(b._playerRef.position, b.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    const atkRange = 2.9 * (b.scale * 0.65);
    if (dist <= atkRange) {
      b.yukaSM.changeTo('windup');
      return;
    }
    toPlayer.normalize();
    // Phase 2/3 strafing weave
    const tangent = new THREE.Vector3(-toPlayer.z * b.strafeSign, 0, toPlayer.x * b.strafeSign);
    const dir = toPlayer.clone().addScaledVector(tangent, b.phase >= 2 ? 0.35 : 0.1).normalize();
    const spd = b.speed * (b.phase === 3 ? 1.25 : 1.0);
    b.position.addScaledVector(dir, spd * b._dt);
    b.group.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);
    if (b.animSM && !b.animSM.isLocked()) b.animSM.fadeToAction('Run', 0.16);
  }
}

class BossWindupState extends YUKA.State {
  enter(owner) {
    const b = owner.host;
    b.stateTimer = 0.6;
    b.telegraphRing.visible = true;
    b.telegraphFill.visible = true;
    b.glintMesh.visible = true;
  }
  execute(owner) {
    const b = owner.host;
    b.stateTimer -= b._dt;
    const p = 1 - Math.max(0, b.stateTimer / 0.6);
    b.telegraphRing.scale.setScalar(0.95 + p * 0.25);
    b.telegraphFill.scale.setScalar(0.15 + p * 0.85);
    b.glintMesh.scale.setScalar(0.7 + Math.sin(p * Math.PI) * 1.45);
    b.glintMesh.rotation.y += b._dt * 14;
    if (b.stateTimer <= 0) {
      b.telegraphRing.visible = false;
      b.telegraphFill.visible = false;
      b.glintMesh.visible = false;
      if (b.animSM) b.animSM.fadeToAction('HeavySlam', 0.06, true, true);
      const hitRange = 3.2 * (b.scale * 0.65) + (b.phase >= 2 ? 1.85 : 1.1);
      const toP = new THREE.Vector3().subVectors(b._playerRef.position, b.position);
      toP.y = 0;
      const aimDir = toP.lengthSq() > 0.01 ? toP.clone().normalize() : new THREE.Vector3(0, 0, 1);

      // Signature Guardian & Mahasura Phase Attacks
      if (b._particlesRef) {
        const ringColor = b.element === 'water' ? '#38bdf8' : b.element === 'wind' ? '#c4b5fd' : b.element === 'poison' ? '#34d399' : b.element === 'cosmic' ? '#f43f5e' : '#f97316';
        if (b.phase >= 2 || b.id === 'kumbha_rakshasa') {
          b._particlesRef.spawnShockwaveRing(b.position.x, b.position.y, b.position.z, ringColor, hitRange, 0.48);
        }
        if (b.id === 'agni_guardian' && b.phase >= 2) {
          b._particlesRef.spawnGroundDecal(b.position.x, b.position.y, b.position.z, '#7c2d12', hitRange * 0.8, 3.5);
        }
      }

      if (b.id === 'varuna_guardian' && b.phase >= 2) {
        b._spawnBossWave(aimDir, '#38bdf8', 15, 1.4, b.damage * 0.85, 'water');
      } else if (b.id === 'vayu_guardian' && b.phase >= 2) {
        [-0.28, 0, 0.28].forEach((off) => {
          const a = Math.atan2(aimDir.x, aimDir.z) + off;
          b._spawnBossWave(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), '#c4b5fd', 18, 1.1, b.damage * 0.72, 'wind');
        });
      } else if (b.id === 'takshaka_spawn') {
        b._spawnBossWave(aimDir, '#10b981', 14, 1.0, b.damage * 0.8, 'poison');
      } else if (b.id === 'agni_guardian' && b.phase >= 2) {
        [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach((a) => {
          b._spawnBossWave(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), '#fb923c', 12, 1.0, b.damage * 0.75, 'fire');
        });
      } else if (b.id === 'mahasura' && b.phase >= 2) {
        const count = b.phase === 3 ? 6 : 4;
        for (let k = 0; k < count; k++) {
          const a = (k / count) * Math.PI * 2 + Math.atan2(aimDir.x, aimDir.z);
          b._spawnBossWave(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), b.phase === 3 ? '#f43f5e' : '#a855f7', 14.5, 1.2, b.damage * 0.8, 'cosmic');
        }
      }

      if (b._distToPlayer <= hitRange) {
        b._onBossAttack(b, b.damage * (b.phase >= 2 ? 1.25 : 1.0));
      }
      b.yukaSM.changeTo('recover');
    }
  }
  exit(owner) {
    owner.host.telegraphRing.visible = false;
    owner.host.telegraphFill.visible = false;
    owner.host.glintMesh.visible = false;
  }
}

class BossRecoverState extends YUKA.State {
  enter(owner) {
    owner.host.stateTimer = owner.host.phase === 3 ? 0.55 : 0.88;
    owner.host.strafeSign *= -1;
  }
  execute(owner) {
    const b = owner.host;
    b.stateTimer -= b._dt;
    if (b.animSM && !b.animSM.isLocked()) b.animSM.fadeToAction('Idle', 0.16);
    if (b.stateTimer <= 0) b.yukaSM.changeTo('chase');
  }
}

class BossStaggerState extends YUKA.State {
  execute(owner) {
    const b = owner.host;
    b.stateTimer -= b._dt;
    if (b.stateTimer <= 0) b.yukaSM.changeTo('chase');
  }
}

export class Boss {
  constructor(scene, physics, bossId, assets = null) {
    this.id = bossId;
    const spec = BOSS_CONFIGS[bossId];
    this.scene = scene;
    this.physics = physics;
    this.assets = assets;

    this.name = spec.name;
    this.maxHp = spec.hp;
    this.hp = spec.hp;
    this.maxArmor = spec.armor;
    this.armor = spec.armor;
    this.damage = spec.damage;
    this.speed = spec.speed;
    this.element = spec.element;
    this.scale = spec.scale;

    this.home = new THREE.Vector3(spec.x, physics.getHeightAt(spec.x, spec.z), spec.z);
    this.position = this.home.clone();
    this.radius = 1.2 * spec.scale * 0.65;
    this.alive = true;
    this.activeEncounter = false;
    this.phase = 1;
    this.strafeSign = 1;

    this.stateTimer = 0;
    this.hitFlashTimer = 0;
    this.burnTimer = 0;
    this.poisonTimer = 0;
    this.wings = null;
    this.projectiles = [];
    this.velocity = new THREE.Vector3();
    this.animSM = null;

    this.group = this._buildMesh(spec);
    this.scene.add(this.group);

    this.yukaVehicle = new YUKA.Vehicle();
    this.yukaVehicle.host = this;
    this.yukaSM = new YUKA.StateMachine(this.yukaVehicle);
    this.yukaSM.add('idle', new BossIdleState());
    this.yukaSM.add('chase', new BossChaseState());
    this.yukaSM.add('windup', new BossWindupState());
    this.yukaSM.add('recover', new BossRecoverState());
    this.yukaSM.add('staggered', new BossStaggerState());
    this.yukaSM.changeTo('idle');

    this.syncTransform();
    this._tryLoadCustomGLB();
  }

  get state() {
    if (!this.yukaSM || !this.yukaSM.currentState) return 'idle';
    if (this.yukaSM.currentState instanceof BossChaseState) return 'chase';
    if (this.yukaSM.currentState instanceof BossWindupState) return 'windup';
    if (this.yukaSM.currentState instanceof BossRecoverState) return 'recover';
    if (this.yukaSM.currentState instanceof BossStaggerState) return 'staggered';
    return 'idle';
  }

  _buildMesh(spec) {
    const g = new THREE.Group();
    const s = spec.scale;

    if (this.assets) {
      const rig = this.assets.buildBossArchetypeRig(this.id, spec);
      this.rigRoot = rig.root;
      this.bodyMat = rig.bodyMat;
      this.wings = rig.wings || null;
      this.animSM = new AnimationStateMachine(this.rigRoot, rig.clips);
      g.add(this.rigRoot);
    } else {
      this.bodyMat = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.45, metalness: 0.35 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.55 * s, 0.72 * s, 1.65 * s, 10), this.bodyMat);
      body.position.y = 0.9 * s;
      g.add(body);
    }

    const crown = new THREE.Mesh(
      new THREE.TorusGeometry(0.38 * s, 0.08 * s, 6, 12),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', metalness: 0.8 })
    );
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 2.28 * s;
    g.add(crown);

    this.telegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(1.4 * s, 2.35 * s, 32),
      new THREE.MeshBasicMaterial({ color: '#f97316', side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
    );
    this.telegraphRing.rotation.x = -Math.PI / 2;
    this.telegraphRing.position.y = 0.16;
    this.telegraphRing.visible = false;
    g.add(this.telegraphRing);

    this.telegraphFill = new THREE.Mesh(
      new THREE.CircleGeometry(2.3 * s, 32),
      new THREE.MeshBasicMaterial({ color: '#dc2626', side: THREE.DoubleSide, transparent: true, opacity: 0.25 })
    );
    this.telegraphFill.rotation.x = -Math.PI / 2;
    this.telegraphFill.position.y = 0.15;
    this.telegraphFill.visible = false;
    g.add(this.telegraphFill);

    this.glintMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42 * s, 0),
      new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.95 })
    );
    this.glintMesh.position.set(0.65 * s, 1.75 * s, 0.55 * s);
    this.glintMesh.visible = false;
    g.add(this.glintMesh);

    if (this.assets) {
      g.add(this.assets.createContactShadow(1.1 * s));
    }

    return g;
  }

  async _tryLoadCustomGLB() {
    if (!this.assets) return;
    const loaded = await this.assets.loadModelBySlug('characters', `boss_${this.id}`, {
      targetHeight: 1.95 * this.scale,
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

    let mult = this.armor > 0 ? 0.5 : 1.0;
    if (element === 'brahmastra') mult = 2.2;
    else if (this.element === 'fire' && element === 'water') mult *= 1.6;
    else if (this.element === 'water' && element === 'fire') mult *= 1.4;

    const finalDmg = Math.max(3, Math.round(amount * mult));
    this.hp = Math.max(0, this.hp - finalDmg);
    this.hitFlashTimer = 0.095;
    if (this.animSM && !this.animSM.isLocked()) this.animSM.fadeToAction('HitReact', 0.05, true, true);

    if (knockDir) this.velocity.addScaledVector(knockDir, 3.2);
    if (element === 'fire') this.burnTimer = 3.0;
    if (element === 'poison') this.poisonTimer = 4.0;

    const ratio = this.hp / this.maxHp;
    if (this.id === 'mahasura') {
      if (this.phase === 1 && ratio <= 0.66) {
        this.phase = 2;
        this.armor = 100;
      } else if (this.phase === 2 && ratio <= 0.33) {
        this.phase = 3;
      }
    } else if (this.phase === 1 && ratio <= 0.52) {
      this.phase = 2;
      this.armor = Math.max(this.armor, Math.round(this.maxArmor * 0.4));
    }

    if (this.hp <= 0) {
      this.alive = false;
      this.group.visible = false;
      this._clearProjectiles();
      return { killed: true, damage: finalDmg };
    }
    return { killed: false, damage: finalDmg };
  }

  stagger(duration = 1.6) {
    this.stateTimer = duration;
    this.yukaSM.changeTo('staggered');
  }

  _spawnBossWave(dir, color, speed, radius, damage, element) {
    const isCrescent = element === 'water' || element === 'wind';
    const geo = isCrescent ? new THREE.TorusGeometry(radius * 0.6, 0.16, 6, 14, Math.PI) : new THREE.OctahedronGeometry(0.42, 0);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
    mesh.position.set(this.position.x, this.position.y + 1.35, this.position.z);
    if (isCrescent) {
      mesh.rotation.x = Math.PI / 2;
      mesh.rotation.z = -Math.atan2(dir.x, dir.z);
    }
    this.scene.add(mesh);
    this.projectiles.push({ mesh, dir: dir.clone().normalize(), speed, radius, life: 1.85, damage: Math.round(damage) });
  }

  _clearProjectiles() {
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles.length = 0;
  }

  update(dt, player, onBossAttack, particles = null) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.dir, p.speed * dt);
      if (player && Math.hypot(p.mesh.position.x - player.position.x, p.mesh.position.z - player.position.z) <= p.radius + 0.65) {
        onBossAttack(this, p.damage);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      } else if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    if (!this.alive) return;

    if (this.wings) {
      const flap = Math.sin(performance.now() * 0.01 + this.home.x) * 0.35;
      this.wings[0].rotation.z = flap;
      this.wings[1].rotation.z = -flap;
    }

    if (this.burnTimer > 0) {
      this.burnTimer -= dt;
      this.hp -= 5.5 * dt;
      if (this.hp <= 0) { this.alive = false; this.group.visible = false; this._clearProjectiles(); return; }
    }
    if (this.poisonTimer > 0) {
      this.poisonTimer -= dt;
      this.hp -= 5.0 * dt;
      if (this.hp <= 0) { this.alive = false; this.group.visible = false; this._clearProjectiles(); return; }
    }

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
      const phaseHex = this.state === 'staggered'
        ? '#facc15'
        : this.phase === 2
        ? (this.id === 'mahasura' ? '#9333ea' : '#7c2d12')
        : this.phase === 3
        ? '#ef4444'
        : '#000000';
      this.bodyMat.emissive.set(phaseHex);
      if (this._glbMaterials) {
        for (const m of this._glbMaterials) {
          if (m.emissive) {
            m.emissive.set(phaseHex);
            m.emissiveIntensity = phaseHex === '#000000' ? 0.0 : 0.45;
          }
        }
      }
    }

    if (this.velocity.lengthSq() > 0.01) {
      this.position.addScaledVector(this.velocity, dt);
      this.velocity.multiplyScalar(Math.exp(-8 * dt));
    }

    this._dt = dt;
    this._playerRef = player;
    this._onBossAttack = onBossAttack;
    this._particlesRef = particles;
    this._distToPlayer = Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z);
    this.activeEncounter = this._distToPlayer < 24;

    this.yukaSM.update();
    if (this.animSM) this.animSM.update(dt);

    this.physics.resolveMovement(this.position, this.radius);
    this.syncTransform();
  }

  resetForRematch() {
    this.hp = this.maxHp;
    this.armor = this.maxArmor;
    this.phase = 1;
    this.alive = true;
    this.activeEncounter = false;
    this.stateTimer = 0;
    this.hitFlashTimer = 0;
    this.burnTimer = 0;
    this.poisonTimer = 0;
    this.position.copy(this.home);
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles = [];
    this.group.visible = true;
    this.yukaSM.changeTo('idle');
    this.syncTransform();
  }

  syncTransform() {
    this.group.position.copy(this.position);
  }
}
