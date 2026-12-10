import * as THREE from 'three';
import { AnimationStateMachine } from '../engine/AnimationStateMachine.js';
import { MythicShaders } from '../../assets/shaders/MythicShaders.js';

export const WEAPON_CATALOG = {
  khadga: {
    id: 'khadga',
    name: 'Khadga',
    icon: '⚔️',
    desc: 'Curved Damascus celestial blade. 3rd hit unleashes a golden crescent wave.',
    baseDamage: 22,
    armorBreak: 12,
    range: 3.1,
    arc: Math.PI * 0.72,
    cooldown: 0.32,
  },
  gada: {
    id: 'gada',
    name: 'Gada',
    icon: '🔨',
    desc: 'Fluted bronze mace. Crushes Asura armor with heavy impacts.',
    baseDamage: 36,
    armorBreak: 42,
    range: 3.3,
    arc: Math.PI * 0.85,
    cooldown: 0.58,
  },
  dhanush: {
    id: 'dhanush',
    name: 'Pinaka Dhanush',
    icon: '🏹',
    desc: 'Recurve horn-and-gold bow. Fires piercing Tapas light arrows.',
    baseDamage: 26,
    armorBreak: 15,
    range: 18.0,
    arc: Math.PI * 0.3,
    cooldown: 0.42,
    ranged: true,
  },
  vajra_gada: {
    id: 'vajra_gada',
    name: "Vanara's Vajra-Gada",
    icon: '⚡',
    desc: 'Enchanted mace with seismic leap-slam shockwave AoE.',
    baseDamage: 52,
    armorBreak: 65,
    range: 4.5,
    arc: Math.PI * 2,
    cooldown: 0.52,
  },
  nagastra: {
    id: 'nagastra',
    name: 'Nagastra Twin Blades',
    icon: '🗡️',
    desc: 'Twin serpent daggers. Rapid 5-hit venom flurry.',
    baseDamage: 28,
    armorBreak: 16,
    range: 2.9,
    arc: Math.PI * 0.68,
    cooldown: 0.2,
  },
};

export class Player {
  constructor(scene, physics, assets = null) {
    this.scene = scene;
    this.physics = physics;
    this.assets = assets;
    this.position = new THREE.Vector3(0, 0, 36);
    this.facingAngle = Math.PI;
    this.radius = 0.75;

    // Vitals
    this.maxHp = 120;
    this.hp = 120;
    this.maxTapas = 100;
    this.tapas = 100;
    this.maxStamina = 100;
    this.stamina = 100;

    // Progression & Karma
    this.dharma = 0;
    this.soma = 2;
    this.ratna = 2;
    this.meteoriteOre = 0;
    this.hasKavacha = false;
    this.sadhanaPerks = {
      pranaSurge: false,
      vajraTempo: false,
      rudraRiposte: false,
      astraMastery: false,
    };

    // Arsenal
    this.unlockedWeapons = ['khadga', 'gada', 'dhanush'];
    this.activeWeapon = 'khadga';
    this.weaponTiers = { khadga: 1, gada: 1, dhanush: 1, vajra_gada: 1, nagastra: 1 };

    this.unlockedAstras = [];
    this.activeAstra = null;
    this.astraCooldowns = { agneyastra: 0, varunastra: 0, vayavyastra: 0, brahmastra: 0 };

    // Action States
    this.speed = 9.2;
    this.dodgeTimer = 0;
    this.dodgeCooldown = 0;
    this.dodgeDir = new THREE.Vector3();
    this.iframeTimer = 0;
    this.parryTimer = 0;
    this.parryCooldown = 0;
    this.attackCooldown = 0;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.swingAnimTimer = 0;
    this.swingDuration = 0.24;
    this.hurtFlashTimer = 0;
    this.combatDrawTimer = 0;
    this.weaponHolstered = true;
    this.astraHaloTimer = 0;
    this._footstepTimer = 0;
    this._trailHistory = [];

    this.animSM = null;
    this.sockets = null;
    this.capeMesh = null;

    this.group = this._buildRig();
    this.scene.add(this.group);
    this.refreshWeaponVisual();
    this.syncTransform();
    this._tryLoadCustomGLB();
  }

  _buildRig() {
    const g = new THREE.Group();

    if (this.assets) {
      const rig = this.assets.buildRiggedCharacter({
        scale: 1.06,
        bodyColor: '#ea580c',
        skinColor: '#d99b66',
        accentColor: '#fbbf24',
        horns: false,
        isWarrior: true,
      });
      this.rigRoot = rig.root;
      this.bodyMat = rig.bodyMat;
      this.capeMesh = rig.capeMesh;
      this.sockets = rig.sockets;
      this.animSM = new AnimationStateMachine(this.rigRoot, rig.clips);
      g.add(this.rigRoot);
    } else {
      this.bodyMat = new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.75 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 1.35, 10), this.bodyMat);
      body.position.y = 0.85;
      g.add(body);
    }

    // Gleaming Surya-Kavacha golden sun-plate armor overlay
    this.kavachaMesh = this.assets
      ? this.assets.buildSuryaKavachaMesh()
      : new THREE.Mesh(
          new THREE.CylinderGeometry(0.38, 0.3, 0.52, 8),
          new THREE.MeshStandardMaterial({ color: '#fbbf24', metalness: 0.88, roughness: 0.22 })
        );
    this.kavachaMesh.visible = false;
    if (this.sockets && this.sockets.Chest) {
      this.sockets.Chest.add(this.kavachaMesh);
    } else {
      this.kavachaMesh.position.y = 1.1;
      g.add(this.kavachaMesh);
    }

    // Parry Golden Shield Ring
    this.parryRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.06, 8, 24),
      new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.88 })
    );
    this.parryRing.position.set(0, 1.2, 0.58);
    this.parryRing.visible = false;
    g.add(this.parryRing);

    // Weapon Pivots (Hand_R / Spine_Back + Hand_L off-hand for Nagastra twin blades)
    this.weaponPivot = new THREE.Group();
    this.weaponPivotL = new THREE.Group();
    if (this.sockets && this.sockets.Hand_L) {
      this.sockets.Hand_L.add(this.weaponPivotL);
      this.weaponPivotL.rotation.set(Math.PI * 0.45, 0, 0);
    }

    // Custom GLSL Slash Ribbon Mesh
    this.slashMat = MythicShaders.createSlashRibbonMaterial('#fde047');
    this.swingTrail = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 3.0, 24, 1, -Math.PI * 0.48, Math.PI * 0.96),
      this.slashMat
    );
    this.swingTrail.rotation.x = -Math.PI / 2;
    this.swingTrail.position.set(0, 1.2, 0.35);
    this.swingTrail.visible = false;
    g.add(this.swingTrail);

    // Ethereal Trishula & Sudarshana Chakra Astra Halos behind shoulders
    this.trishulaHalo = this.assets ? this.assets.buildTrishulaHalo() : new THREE.Group();
    this.trishulaHalo.position.set(0, 2.0, -0.45);
    this.trishulaHalo.visible = false;
    g.add(this.trishulaHalo);

    this.chakraHalo = this.assets ? this.assets.buildSudarshanaChakra() : new THREE.Group();
    this.chakraHalo.position.set(0, 1.85, -0.42);
    this.chakraHalo.visible = false;
    g.add(this.chakraHalo);

    if (this.assets) {
      g.add(this.assets.createContactShadow(0.85));
    }

    // Dynamic Blade-Tip World-Space Ribbon Mesh
    const segs = 9;
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segs * 2 * 3), 3));
    const indices = [];
    for (let i = 0; i < segs - 1; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    ribbonGeo.setIndex(indices);
    this._ribbonMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this._ribbonMesh = new THREE.Mesh(ribbonGeo, this._ribbonMat);
    this._ribbonMesh.frustumCulled = false;
    this._ribbonMesh.visible = false;
    this.scene.add(this._ribbonMesh);

    this._attachWeaponToSocket('Spine_Back');
    return g;
  }

  async _tryLoadCustomGLB() {
    if (!this.assets) return;
    const loaded = await this.assets.loadModelBySlug('characters', 'player', { targetHeight: 1.92 });
    if (!loaded) return;

    if (this.rigRoot) this.group.remove(this.rigRoot);
    this.rigRoot = loaded.scene;
    this._glbMaterials = this.assets.cloneInstanceMaterials(this.rigRoot);
    this.group.add(this.rigRoot);

    const findBone = (name) => this.rigRoot.getObjectByName(name) || null;
    this.sockets = {
      Hand_R: findBone('attach-righthand') || findBone('Hand_R') || findBone('mixamorigRightHand') || findBone('RightHand') || this.rigRoot,
      Hand_L: findBone('attach-lefthand') || findBone('Hand_L') || findBone('mixamorigLeftHand') || findBone('LeftHand') || this.rigRoot,
      Spine_Back: findBone('Spine_Back') || findBone('Spine2') || findBone('Spine') || findBone('mixamorigSpine2') || this.rigRoot,
      Chest: findBone('Chest') || findBone('Spine2') || findBone('mixamorigSpine2') || this.rigRoot,
    };

    if (this.kavachaMesh) {
      this.sockets.Chest.add(this.kavachaMesh);
    }
    if (this.weaponPivotL) {
      this.sockets.Hand_L.add(this.weaponPivotL);
      this.weaponPivotL.rotation.set(Math.PI * 0.45, 0, 0);
    }

    const clips = this.assets.mergeAnimationClips(loaded.animations || []);
    this.animSM = new AnimationStateMachine(this.rigRoot, clips);
    this.capeMesh = null; // Custom GLB carries its own garments
    this._attachWeaponToSocket(this.weaponHolstered ? 'Spine_Back' : 'Hand_R');
  }

  _attachWeaponToSocket(socketName) {
    if (!this.sockets) {
      this.group.add(this.weaponPivot);
      this.weaponPivot.position.set(0.55, 1.1, 0.2);
      return;
    }
    const target = this.sockets[socketName];
    if (!target) return;
    target.add(this.weaponPivot);
    if (socketName === 'Spine_Back') {
      this.weaponHolstered = true;
      this.weaponPivot.position.set(0.06, -0.08, -0.08);
      this.weaponPivot.rotation.set(0.12, 0, -0.48);
      this.weaponPivotL.visible = false;
    } else {
      this.weaponHolstered = false;
      this.weaponPivot.position.set(0, 0, 0.02);
      this.weaponPivot.rotation.set(Math.PI * 0.46, 0, 0);
      this.weaponPivotL.visible = this.activeWeapon === 'nagastra';
    }
  }

  drawWeapon() {
    this.combatDrawTimer = 4.2;
    if (this.weaponHolstered) {
      this._attachWeaponToSocket('Hand_R');
    }
  }

  applyAttackLunge(dir, distance = 1.35) {
    if (!dir) return;
    const delta = { x: dir.x * distance, y: 0, z: dir.z * distance };
    this.physics.movePlayerKinematic(this.position, delta, this.radius);
    this.syncTransform();
  }

  refreshWeaponVisual() {
    this.weaponPivot.clear();
    this.weaponPivotL.clear();

    if (this.assets) {
      const mainMesh = this.assets.buildMythicWeapon(this.activeWeapon);
      this.weaponPivot.add(mainMesh);
      const weaponId = this.activeWeapon;
      this.assets.loadWeaponGLB(weaponId).then((glbMesh) => {
        if (glbMesh && this.activeWeapon === weaponId) {
          this.weaponPivot.clear();
          this.weaponPivot.add(glbMesh);
        }
      });
      if (this.activeWeapon === 'nagastra') {
        const offMesh = this.assets.buildMythicWeapon('nagastra');
        this.weaponPivotL.add(offMesh);
        this.weaponPivotL.visible = !this.weaponHolstered;
      } else {
        this.weaponPivotL.visible = false;
      }
    }
    this.kavachaMesh.visible = this.hasKavacha;
  }

  selectWeaponBySlot(slotIndex) {
    if (slotIndex < 0 || slotIndex >= this.unlockedWeapons.length) return false;
    this.activeWeapon = this.unlockedWeapons[slotIndex];
    this.drawWeapon();
    this.refreshWeaponVisual();
    return true;
  }

  unlockWeapon(weaponId) {
    if (!this.unlockedWeapons.includes(weaponId)) {
      this.unlockedWeapons.push(weaponId);
    }
    this.activeWeapon = weaponId;
    this.drawWeapon();
    this.refreshWeaponVisual();
  }

  unlockAstra(astraId) {
    if (!this.unlockedAstras.includes(astraId)) {
      this.unlockedAstras.push(astraId);
    }
    if (!this.activeAstra) this.activeAstra = astraId;
  }

  getWeaponDamage(heavy = false) {
    const spec = WEAPON_CATALOG[this.activeWeapon] || WEAPON_CATALOG.khadga;
    const tier = this.weaponTiers[this.activeWeapon] || 1;
    const tierMult = 1 + (tier - 1) * 0.25;
    const karmaMeleeMult = this.dharma <= -25 ? 1.18 : 1.0;
    const kavachaMult = this.hasKavacha ? 1.15 : 1.0;
    const heavyMult = heavy ? 1.65 : 1.0 + this.comboStep * 0.12;
    return {
      damage: Math.round(spec.baseDamage * tierMult * heavyMult * karmaMeleeMult * kavachaMult),
      armorBreak: Math.round(spec.armorBreak * tierMult * (heavy ? 1.8 : 1.0)),
      range: spec.range,
      arc: spec.arc,
      poison: this.activeWeapon === 'nagastra',
      seismic: this.activeWeapon === 'vajra_gada' && heavy,
      ranged: Boolean(spec.ranged),
    };
  }

  triggerAttackAnimation(heavy = false, comboIdx = 0) {
    this.drawWeapon();
    this.swingDuration = heavy ? 0.38 : comboIdx === 2 ? 0.32 : 0.25;
    this.swingAnimTimer = this.swingDuration;
    this._activeSwingCombo = comboIdx;
    this._activeSwingHeavy = heavy;

    if (this.activeWeapon !== 'dhanush') {
      const spec = WEAPON_CATALOG[this.activeWeapon] || WEAPON_CATALOG.khadga;
      this.swingTrail.visible = true;
      this.swingTrail.scale.setScalar((spec.range / 3.0) * (heavy ? 1.2 : 1.0));
      if (heavy) {
        // Vertical overhead smash arc
        this.swingTrail.rotation.set(0, Math.PI / 2, -0.35);
        this.swingTrail.position.set(0.15, 1.35, 0.55);
      } else if (comboIdx % 3 === 0) {
        // Diagonal downward-left cut
        this.swingTrail.rotation.set(-Math.PI / 2 + 0.48, 0.38, 0);
        this.swingTrail.position.set(0, 1.25, 0.42);
      } else if (comboIdx % 3 === 1) {
        // Reverse upward-right slash
        this.swingTrail.rotation.set(-Math.PI / 2 - 0.45, -0.42, 0);
        this.swingTrail.position.set(0, 1.18, 0.42);
      } else {
        // Sweeping horizontal finisher wave
        this.swingTrail.rotation.set(-Math.PI / 2, 0, 0);
        this.swingTrail.position.set(0, 1.2, 0.35);
      }
      this.slashMat.uniforms.uProgress.value = 0;
      this.slashMat.uniforms.uColor.value.set(
        this.activeWeapon === 'nagastra' ? '#34d399' : heavy ? '#fb923c' : comboIdx === 2 ? '#fef08a' : '#fde047'
      );
    }

    if (this.animSM) {
      if (this.activeWeapon === 'dhanush') {
        this.animSM.fadeToAction('CastAstra', 0.05, true, true);
      } else {
        const clip = heavy ? 'HeavySlam' : `LightAttack_${(comboIdx % 3) + 1}`;
        this.animSM.fadeToAction(clip, 0.05, true, true);
      }
    }
  }

  triggerAstraAnimation(astraId = 'agneyastra') {
    this.drawWeapon();
    this.astraHaloTimer = 0.72;
    this.trishulaHalo.visible = astraId !== 'brahmastra';
    this.chakraHalo.visible = astraId === 'brahmastra';
    if (this.animSM) this.animSM.fadeToAction('CastAstra', 0.08, true, true);
  }

  startDodge(moveVec, camBasis = null) {
    if (this.dodgeTimer > 0 || this.dodgeCooldown > 0 || this.stamina < 22) return false;
    this.stamina -= 22;
    this.dodgeTimer = 0.28;
    this.dodgeCooldown = 0.45;
    this.iframeTimer = 0.36;
    let mx = moveVec.x;
    let mz = moveVec.z;
    if (camBasis && (mx !== 0 || mz !== 0)) {
      mx = moveVec.x * camBasis.rightX - moveVec.z * camBasis.forwardX;
      mz = moveVec.x * camBasis.rightZ - moveVec.z * camBasis.forwardZ;
    }
    if (mx !== 0 || mz !== 0) {
      this.dodgeDir.set(mx, 0, mz).normalize();
      this.facingAngle = Math.atan2(this.dodgeDir.x, this.dodgeDir.z);
    } else {
      this.dodgeDir.set(Math.sin(this.facingAngle), 0, Math.cos(this.facingAngle));
    }
    if (this.animSM) this.animSM.fadeToAction('DodgeRoll', 0.05, true, true);
    return true;
  }

  useSomaHerb() {
    if (this.soma <= 0) return { ok: false, reason: 'No Soma Herbs remaining!' };
    if (this.hp >= this.maxHp) return { ok: false, reason: 'Prana is already full.' };
    this.soma -= 1;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + 45);
    return { ok: true, healed: Math.round(this.hp - before) };
  }

  startParry() {
    if (this.parryTimer > 0 || this.parryCooldown > 0 || this.stamina < 12) return false;
    this.drawWeapon();
    this.stamina -= 12;
    const parryDur = this.sadhanaPerks?.rudraRiposte ? 0.46 : 0.34;
    this.parryTimer = parryDur;
    this.parryCooldown = 0.65;
    this.parryRing.visible = true;
    if (this.animSM) this.animSM.fadeToAction('ParryStance', 0.05, true, true);
    return true;
  }

  takeDamage(amount) {
    if (this.iframeTimer > 0) return { hit: false, parried: false };
    if (this.parryTimer > 0) {
      this.tapas = Math.min(this.maxTapas, this.tapas + 22);
      this.iframeTimer = 0.25;
      return { hit: false, parried: true };
    }
    const mitigation = this.hasKavacha ? 0.65 : 1.0;
    const finalDmg = Math.max(1, Math.round(amount * mitigation));
    this.hp = Math.max(0, this.hp - finalDmg);
    this.hurtFlashTimer = 0.18;
    if (this.animSM && !this.animSM.isLocked()) {
      this.animSM.fadeToAction('HitReact', 0.05, true, true);
    }
    return { hit: true, parried: false, damage: finalDmg };
  }

  update(dt, input, isDawn = false, lockTarget = null, camBasis = null, onFootstep = null) {
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.iframeTimer = Math.max(0, this.iframeTimer - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);

    if (this.astraHaloTimer > 0) {
      this.astraHaloTimer -= dt;
      if (this.chakraHalo.visible) this.chakraHalo.rotation.z += dt * 14;
      if (this.trishulaHalo.visible) this.trishulaHalo.position.y = 2.0 + Math.sin(performance.now() * 0.015) * 0.12;
      if (this.astraHaloTimer <= 0) {
        this.trishulaHalo.visible = false;
        this.chakraHalo.visible = false;
      }
    }

    if (this.combatDrawTimer > 0) {
      this.combatDrawTimer -= dt;
      if (this.combatDrawTimer <= 0 && !this.weaponHolstered) {
        this._attachWeaponToSocket('Spine_Back');
      }
    }

    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }

    if (this.parryTimer > 0) {
      this.parryTimer -= dt;
      if (this.parryTimer <= 0) this.parryRing.visible = false;
    }

    for (const key of Object.keys(this.astraCooldowns)) {
      this.astraCooldowns[key] = Math.max(0, this.astraCooldowns[key] - dt);
    }

    const rawMove = input.getMovementVector();
    const move = camBasis && (rawMove.x !== 0 || rawMove.z !== 0)
      ? {
          x: rawMove.x * camBasis.rightX - rawMove.z * camBasis.forwardX,
          z: rawMove.x * camBasis.rightZ - rawMove.z * camBasis.forwardZ,
        }
      : rawMove;
    const isMoving = move.x !== 0 || move.z !== 0;
    const isSprinting = isMoving && (input.isDown('ShiftLeft') || input.padSprint) && this.stamina > 8 && this.dodgeTimer <= 0;

    if (isSprinting) {
      this.stamina = Math.max(0, this.stamina - 16 * dt);
    } else {
      this.stamina = Math.min(this.maxStamina, this.stamina + 26 * dt);
    }

    const tapasRegen = (this.dharma >= 25 ? 4.5 : 2.2) + (isDawn ? 3.5 : 0);
    this.tapas = Math.min(this.maxTapas, this.tapas + tapasRegen * dt);

    const desiredDelta = { x: 0, y: 0, z: 0 };
    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      desiredDelta.x = this.dodgeDir.x * 22 * dt;
      desiredDelta.z = this.dodgeDir.z * 22 * dt;
    } else if (isMoving) {
      const moveSpeed = isSprinting ? this.speed * 1.38 : this.speed;
      desiredDelta.x = move.x * moveSpeed * dt;
      desiredDelta.z = move.z * moveSpeed * dt;
      const targetAngle = lockTarget
        ? Math.atan2(lockTarget.position.x - this.position.x, lockTarget.position.z - this.position.z)
        : Math.atan2(move.x, move.z);

      let diff = targetAngle - this.facingAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.facingAngle += diff * Math.min(1, 14 * dt);
    } else if (lockTarget) {
      const targetAngle = Math.atan2(lockTarget.position.x - this.position.x, lockTarget.position.z - this.position.z);
      let diff = targetAngle - this.facingAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.facingAngle += diff * Math.min(1, 10 * dt);
    }

    this.physics.movePlayerKinematic(this.position, desiredDelta, this.radius);

    if (onFootstep && isMoving && this.dodgeTimer <= 0) {
      this._footstepTimer -= dt * (isSprinting ? 1.45 : 1.0);
      if (this._footstepTimer <= 0) {
        this._footstepTimer = 0.36;
        onFootstep(this.position, this.position.y < 0.05);
      }
    }

    // Dynamic cape / scarf flow during sprinting & dodge rolls
    if (this.capeMesh) {
      const now = performance.now() * 0.008;
      const flowBase = this.dodgeTimer > 0 ? 1.15 : isSprinting ? 0.85 : isMoving ? 0.5 : 0.16;
      const flutter = Math.sin(now * (isSprinting ? 2.4 : 1.0)) * (isMoving ? 0.16 : 0.05);
      this.capeMesh.rotation.x = flowBase + flutter;
    }

    if (this.animSM) {
      if (!this.animSM.isLocked()) {
        if (isSprinting) this.animSM.fadeToAction('Sprint', 0.14);
        else if (isMoving) this.animSM.fadeToAction('Run', 0.14);
        else this.animSM.fadeToAction('Idle', 0.18);
      }
      this.animSM.update(dt);
    }

    if (this.swingAnimTimer > 0) {
      this.swingAnimTimer -= dt;
      const p = 1 - Math.max(0, this.swingAnimTimer / this.swingDuration);
      this.slashMat.uniforms.uProgress.value = p;
      const dirSign = this._activeSwingHeavy ? 1 : (this._activeSwingCombo % 2 === 0 ? 1 : -1);
      this.swingTrail.rotation.z = dirSign * (-0.95 + p * 1.9);
      if (this.swingAnimTimer <= 0) this.swingTrail.visible = false;

      if (this._ribbonMesh && this.activeWeapon !== 'dhanush') {
        this.weaponPivot.updateWorldMatrix(true, false);
        const hilt = new THREE.Vector3(0, 0.05, 0).applyMatrix4(this.weaponPivot.matrixWorld);
        const tip = new THREE.Vector3(0, 1.18, 0).applyMatrix4(this.weaponPivot.matrixWorld);
        this._trailHistory.unshift({ hilt, tip });
        if (this._trailHistory.length > 9) this._trailHistory.pop();
        if (this._trailHistory.length >= 2) {
          const posAttr = this._ribbonMesh.geometry.getAttribute('position');
          for (let i = 0; i < 9; i++) {
            const sample = this._trailHistory[Math.min(i, this._trailHistory.length - 1)];
            posAttr.setXYZ(i * 2, sample.hilt.x, sample.hilt.y, sample.hilt.z);
            posAttr.setXYZ(i * 2 + 1, sample.tip.x, sample.tip.y, sample.tip.z);
          }
          posAttr.needsUpdate = true;
          this._ribbonMat.color.set(this.activeWeapon === 'nagastra' ? '#34d399' : this._activeSwingHeavy ? '#fb923c' : '#fde047');
          this._ribbonMesh.visible = true;
        }
      }
    } else if (this._ribbonMesh && this._ribbonMesh.visible) {
      this._ribbonMesh.visible = false;
      this._trailHistory.length = 0;
    }

    this.bodyMat.emissive.set(this.hurtFlashTimer > 0 ? '#ef4444' : '#000000');
    if (this._glbMaterials) {
      for (const m of this._glbMaterials) {
        if (m.emissive) {
          m.emissive.set(this.hurtFlashTimer > 0 ? '#ef4444' : '#000000');
          m.emissiveIntensity = this.hurtFlashTimer > 0 ? 0.75 : 0.0;
        }
      }
    }
    this.syncTransform();
  }

  syncTransform() {
    this.group.position.copy(this.position);
    this.group.rotation.y = this.facingAngle;
  }

  serialize() {
    return {
      x: this.position.x,
      z: this.position.z,
      hp: this.hp,
      maxHp: this.maxHp,
      tapas: this.tapas,
      dharma: this.dharma,
      soma: this.soma,
      ratna: this.ratna,
      meteoriteOre: this.meteoriteOre,
      hasKavacha: this.hasKavacha,
      sadhanaPerks: this.sadhanaPerks,
      unlockedWeapons: this.unlockedWeapons,
      activeWeapon: this.activeWeapon,
      weaponTiers: this.weaponTiers,
      unlockedAstras: this.unlockedAstras,
      activeAstra: this.activeAstra,
    };
  }

  deserialize(data) {
    if (!data) return;
    this.position.set(data.x ?? 0, this.physics.getHeightAt(data.x ?? 0, data.z ?? 36), data.z ?? 36);
    this.hp = data.hp ?? this.maxHp;
    this.tapas = data.tapas ?? this.maxTapas;
    this.dharma = data.dharma ?? 0;
    this.soma = data.soma ?? 0;
    this.ratna = data.ratna ?? 0;
    this.meteoriteOre = data.meteoriteOre ?? 0;
    this.hasKavacha = Boolean(data.hasKavacha);
    if (data.sadhanaPerks && typeof data.sadhanaPerks === 'object') {
      Object.assign(this.sadhanaPerks, data.sadhanaPerks);
      if (this.sadhanaPerks.pranaSurge) {
        this.maxHp = 150;
        this.maxTapas = 125;
      }
    }
    if (Array.isArray(data.unlockedWeapons)) {
      this.unlockedWeapons = data.unlockedWeapons;
      if (!this.unlockedWeapons.includes('dhanush')) this.unlockedWeapons.push('dhanush');
    }
    this.activeWeapon = data.activeWeapon || 'khadga';
    if (data.weaponTiers) this.weaponTiers = data.weaponTiers;
    if (Array.isArray(data.unlockedAstras)) this.unlockedAstras = data.unlockedAstras;
    this.activeAstra = data.activeAstra || this.unlockedAstras[0] || null;
    this.refreshWeaponVisual();
    this.syncTransform();
  }
}
