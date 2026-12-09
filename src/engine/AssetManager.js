import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { ProceduralTextures } from '../../assets/textures/ProceduralTextures.js';

/**
 * Centralized PBR AssetManager supporting .glb (glTF 2.0 + Draco) loading,
 * SkeletonUtils cloning, procedural normal/roughness maps, articulated skeletal
 * fallback rigs with real AnimationClips, and modular multi-part 3D structures.
 */
export class AssetManager {
  constructor() {
    this.gltfLoader = new GLTFLoader();
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('./node_modules/three/examples/jsm/libs/draco/');
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    this.modelCache = new Map();
    this.availableModels = null;
    this._manifestPromise = null;
    this.materials = this._createPBRMaterials();
    this.sharedClips = this._createProceduralAnimationClips();
  }

  async _ensureManifest() {
    if (this.availableModels !== null) return this.availableModels;
    if (!this._manifestPromise) {
      this._manifestPromise = fetch('./assets/models/manifest.json')
        .then((r) => (r.ok ? r.json() : { files: [] }))
        .then((data) => {
          this.availableModels = new Set(Array.isArray(data.files) ? data.files : []);
          return this.availableModels;
        })
        .catch(() => {
          this.availableModels = new Set();
          return this.availableModels;
        });
    }
    return this._manifestPromise;
  }

  _createBumpNormalMap(seedColor = '#808080', grain = 26) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = seedColor;
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 650; i++) {
      const v = 100 + Math.floor(Math.random() * grain * 2);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 3, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  _createPBRMaterials() {
    const stoneTex = ProceduralTextures.createTempleStoneTexture('#a68b67', '#6b5338');
    const mossyTex = ProceduralTextures.createTempleStoneTexture('#5c7c73', '#364d47');
    const obsidianTex = ProceduralTextures.createTempleStoneTexture('#241d2e', '#0f0b17');
    const damascusTex = ProceduralTextures.createDamascusTexture();
    const bumpMap = this._createBumpNormalMap('#808080', 32);

    return {
      damascus: new THREE.MeshStandardMaterial({
        map: damascusTex,
        metalness: 0.92,
        roughness: 0.18,
      }),
      sandstone: new THREE.MeshStandardMaterial({
        map: stoneTex,
        bumpMap,
        bumpScale: 0.08,
        roughness: 0.78,
        metalness: 0.06,
      }),
      mossyStone: new THREE.MeshStandardMaterial({
        map: mossyTex,
        bumpMap,
        bumpScale: 0.09,
        roughness: 0.84,
        metalness: 0.05,
      }),
      obsidian: new THREE.MeshStandardMaterial({
        map: obsidianTex,
        bumpMap,
        bumpScale: 0.1,
        roughness: 0.45,
        metalness: 0.35,
      }),
      timber: new THREE.MeshStandardMaterial({
        color: '#5c3a21',
        bumpMap,
        bumpScale: 0.06,
        roughness: 0.88,
      }),
      thatch: new THREE.MeshStandardMaterial({
        color: '#b7791f',
        bumpMap,
        bumpScale: 0.12,
        roughness: 0.94,
      }),
      plaster: new THREE.MeshStandardMaterial({
        color: '#e6d5b8',
        bumpMap,
        bumpScale: 0.03,
        roughness: 0.86,
      }),
      gold: new THREE.MeshStandardMaterial({
        color: '#fbbf24',
        metalness: 0.88,
        roughness: 0.24,
        emissive: '#78350f',
        emissiveIntensity: 0.2,
      }),
      skyStone: new THREE.MeshStandardMaterial({
        color: '#8e84ab',
        bumpMap,
        bumpScale: 0.07,
        roughness: 0.68,
        metalness: 0.12,
      }),
    };
  }

  /**
   * Attempts to load a custom .glb from assets/models/ (cached), automatically normalizing
   * scale, bounding-box grounding (feet at y = 0), and animation clip naming.
   */
  async loadGLB(url, opts = {}) {
    const manifest = await this._ensureManifest();
    if (!manifest.has(url)) {
      return null;
    }

    let gltf = this.modelCache.get(url);
    if (gltf === null) return null;

    if (!gltf) {
      try {
        gltf = await new Promise((resolve, reject) => {
          this.gltfLoader.load(url, resolve, undefined, reject);
        });
        gltf.scene.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        this.modelCache.set(url, gltf);
      } catch {
        this.modelCache.set(url, null);
        return null;
      }
    }

    const cloned = SkeletonUtils.clone(gltf.scene);
    const wrapper = new THREE.Group();
    wrapper.add(cloned);

    if (opts.rotateY) cloned.rotation.y = opts.rotateY;

    // Normalize bounding box height & ground cleanly at y = 0
    if (opts.targetHeight) {
      const box = new THREE.Box3().setFromObject(cloned);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.y > 0.001) {
        const s = opts.targetHeight / size.y;
        cloned.scale.multiplyScalar(s);
      }
      const box2 = new THREE.Box3().setFromObject(cloned);
      const center = new THREE.Vector3();
      box2.getCenter(center);
      cloned.position.x -= center.x;
      cloned.position.z -= center.z;
      cloned.position.y -= box2.min.y;
    }

    return {
      scene: wrapper,
      animations: this.mapAnimationClips(gltf.animations || []),
    };
  }

  async loadWeaponGLB(weaponId) {
    const loaded = await this.loadGLB(`./assets/models/weapons/${weaponId}.glb`, { targetHeight: 1.25 });
    return loaded ? loaded.scene : null;
  }

  mapAnimationClips(clips) {
    if (!clips || clips.length === 0) return [];
    const mapped = [...clips];
    const rules = [
      ['Idle', /idle|stand|breath/i],
      ['Walk', /walk|stroll/i],
      ['Run', /run|jog/i],
      ['Sprint', /sprint|dash/i],
      ['DodgeRoll', /roll|dodge|evade/i],
      ['LightAttack_1', /attack|slash|swing|strike/i],
      ['HeavySlam', /heavy|slam|smash/i],
      ['HitReact', /hit|hurt|damage/i],
      ['Death', /death|die|fall/i],
    ];
    for (const [targetName, rx] of rules) {
      if (!mapped.some((c) => c.name === targetName)) {
        const found = clips.find((c) => rx.test(c.name));
        if (found) {
          const clone = found.clone();
          clone.name = targetName;
          mapped.push(clone);
        }
      }
    }
    return mapped;
  }

  /**
   * Builds a genuine bone-rigged humanoid/mythic character with Hand_R & Spine_Back sockets.
   */
  buildRiggedCharacter(opts = {}) {
    const scale = opts.scale || 1.0;
    const bodyColor = opts.bodyColor || '#ea580c';
    const skinColor = opts.skinColor || '#d99b66';
    const accentColor = opts.accentColor || '#fbbf24';
    const horns = Boolean(opts.horns);
    const airborne = Boolean(opts.airborne);
    const isWarrior = Boolean(opts.isWarrior);

    const root = new THREE.Group();
    root.scale.setScalar(scale);

    // Bone Hierarchy
    const hips = new THREE.Bone();
    hips.name = 'Hips';
    hips.position.set(0, airborne ? 1.55 : 0.95, 0);

    const spine = new THREE.Bone();
    spine.name = 'Spine';
    spine.position.set(0, 0.24, 0);
    hips.add(spine);

    const spineBack = new THREE.Bone();
    spineBack.name = 'Spine_Back';
    spineBack.position.set(0, 0.36, -0.26);
    spine.add(spineBack);

    const chest = new THREE.Bone();
    chest.name = 'Chest';
    chest.position.set(0, 0.34, 0);
    spine.add(chest);

    const head = new THREE.Bone();
    head.name = 'Head';
    head.position.set(0, 0.4, 0);
    chest.add(head);

    const armL = new THREE.Bone();
    armL.name = 'Arm_L';
    armL.position.set(-0.4, 0.24, 0);
    chest.add(armL);

    const handL = new THREE.Bone();
    handL.name = 'Hand_L';
    handL.position.set(0, -0.48, 0.14);
    armL.add(handL);

    const armR = new THREE.Bone();
    armR.name = 'Arm_R';
    armR.position.set(0.4, 0.24, 0);
    chest.add(armR);

    const handR = new THREE.Bone();
    handR.name = 'Hand_R';
    handR.position.set(0, -0.48, 0.14);
    armR.add(handR);

    const legL = new THREE.Bone();
    legL.name = 'Leg_L';
    legL.position.set(-0.18, -0.06, 0);
    hips.add(legL);

    const legR = new THREE.Bone();
    legR.name = 'Leg_R';
    legR.position.set(0.18, -0.06, 0);
    hips.add(legR);

    root.add(hips);

    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.56, metalness: 0.18 });
    const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.65 });
    const trimMat = new THREE.MeshStandardMaterial({ color: accentColor, metalness: 0.85, roughness: 0.24 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#d97706', metalness: 0.82, roughness: 0.28 });

    // Tapered Pelvis + Pleated Dhoti Waist Skirt
    const pelvisMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.31, 0.34, 10), bodyMat);
    pelvisMesh.castShadow = true;
    hips.add(pelvisMesh);

    const dhotiGroup = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const pleat = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.44, 0.08), bodyMat);
      pleat.position.set(Math.sin(a) * 0.26, -0.18, Math.cos(a) * 0.24);
      pleat.rotation.y = a;
      pleat.rotation.x = -0.14;
      pleat.castShadow = true;
      dhotiGroup.add(pleat);
    }
    hips.add(dhotiGroup);

    // Tapered Muscular Torso
    const chestMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.24, 0.58, 10), horns ? bodyMat : skinMat);
    chestMesh.position.y = 0.13;
    chestMesh.scale.set(1.08, 1.0, 0.78);
    chestMesh.castShadow = true;
    chest.add(chestMesh);

    // Waist Girdle
    const sashMesh = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.055, 6, 14), trimMat);
    sashMesh.rotation.x = Math.PI / 2;
    sashMesh.position.y = 0.05;
    spine.add(sashMesh);

    // Layered Angavastram Sash across chest
    const angavastram = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.055, 6, 16), bodyMat);
    angavastram.rotation.set(0.35, 0.3, 0.65);
    angavastram.position.set(0, 0.14, 0);
    chest.add(angavastram);

    // Head + Glowing Tilak / Fierce Asura Eyes
    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 14), skinMat);
    headMesh.position.y = 0.14;
    headMesh.castShadow = true;
    head.add(headMesh);

    if (horns) {
      // Broad horned Rakshasa / Boss silhouette + glowing eyes + spiked obsidian pauldrons
      const hornGeo = new THREE.ConeGeometry(0.085, 0.44, 6);
      const hL = new THREE.Mesh(hornGeo, trimMat);
      hL.position.set(-0.2, 0.34, 0.02);
      hL.rotation.set(0.18, 0, 0.45);
      const hR = new THREE.Mesh(hornGeo, trimMat);
      hR.position.set(0.2, 0.34, 0.02);
      hR.rotation.set(0.18, 0, -0.45);
      head.add(hL, hR);

      const eyeMat = new THREE.MeshBasicMaterial({ color: '#ff3b30' });
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), eyeMat);
      eyeL.position.set(-0.09, 0.16, 0.21);
      const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), eyeMat);
      eyeR.position.set(0.09, 0.16, 0.21);
      head.add(eyeL, eyeR);

      [-1, 1].forEach((side) => {
        const pauldron = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.34, 5), this.materials.obsidian);
        pauldron.position.set(side * 0.06, 0.06, 0);
        pauldron.rotation.z = -side * 0.55;
        (side < 0 ? armL : armR).add(pauldron);
      });
    } else {
      // Warrior-Sage Topknot + Glowing Forehead Tilak + Brass Pauldrons + Bracers
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.235, 10, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), new THREE.MeshStandardMaterial({ color: '#1c1917' }));
      hair.position.y = 0.15;
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshStandardMaterial({ color: '#1c1917' }));
      bun.position.set(0, 0.39, -0.05);
      const tilak = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.085, 0.03), new THREE.MeshBasicMaterial({ color: '#fbbf24' }));
      tilak.position.set(0, 0.19, 0.225);
      head.add(hair, bun, tilak);

      if (isWarrior) {
        [-1, 1].forEach((side) => {
          const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), brassMat);
          pauldron.position.set(side * 0.04, 0.04, 0);
          pauldron.rotation.z = -side * 0.35;
          (side < 0 ? armL : armR).add(pauldron);

          const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.09, 0.18, 8), brassMat);
          bracer.position.y = -0.36;
          (side < 0 ? armL : armR).add(bracer);
        });
      }
    }

    // Dynamic Flowing Cape / Scarf Ribbon for Warrior-Sage
    let capeMesh = null;
    if (isWarrior) {
      const capeGeo = new THREE.PlaneGeometry(0.56, 1.15, 2, 6);
      capeGeo.translate(0, -0.55, 0);
      const capeMat = new THREE.MeshStandardMaterial({
        color: '#b91c1c',
        roughness: 0.72,
        side: THREE.DoubleSide,
      });
      capeMesh = new THREE.Mesh(capeGeo, capeMat);
      capeMesh.position.set(0, 0.06, 0.04);
      capeMesh.rotation.x = 0.22;
      capeMesh.castShadow = true;
      spineBack.add(capeMesh);
    }

    const limbGeo = new THREE.CapsuleGeometry(0.085, 0.38, 4, 8);
    const armMeshL = new THREE.Mesh(limbGeo, skinMat);
    armMeshL.position.y = -0.24;
    armMeshL.castShadow = true;
    armL.add(armMeshL);

    const armMeshR = new THREE.Mesh(limbGeo, skinMat);
    armMeshR.position.y = -0.24;
    armMeshR.castShadow = true;
    armR.add(armMeshR);

    const legGeo = new THREE.CapsuleGeometry(0.105, 0.5, 4, 8);
    const legMeshL = new THREE.Mesh(legGeo, bodyMat);
    legMeshL.position.y = -0.36;
    legMeshL.castShadow = true;
    legL.add(legMeshL);

    const legMeshR = new THREE.Mesh(legGeo, bodyMat);
    legMeshR.position.y = -0.36;
    legMeshR.castShadow = true;
    legR.add(legMeshR);

    return {
      root,
      bodyMat,
      capeMesh,
      dhotiGroup,
      sockets: { Hand_R: handR, Hand_L: handL, Spine_Back: spineBack, Chest: chest, Hips: hips },
      clips: this.sharedClips,
    };
  }

  buildSuryaKavachaMesh() {
    const g = new THREE.Group();
    const cuirass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.39, 0.28, 0.56, 10),
      this.materials.gold
    );
    cuirass.position.y = 0.14;
    cuirass.scale.set(1.12, 1.0, 0.84);
    g.add(cuirass);

    // Radiant Surya Sun Crest
    const crest = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.03, 6, 16),
      new THREE.MeshBasicMaterial({ color: '#fef08a' })
    );
    crest.position.set(0, 0.18, 0.27);
    g.add(crest);
    return g;
  }

  buildMythicWeapon(weaponId) {
    const g = new THREE.Group();
    const goldMat = this.materials.gold;
    const rubyMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#991b1b', emissiveIntensity: 0.7, metalness: 0.3, roughness: 0.2 });

    if (weaponId === 'khadga') {
      // Grip + Ruby Pommel + Ornate Lotus Crossguard
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.26, 8), this.materials.timber);
      const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), rubyMat);
      pommel.position.y = -0.15;
      const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.08, 0.06, 8), goldMat);
      guard.position.y = 0.14;
      g.add(grip, pommel, guard);

      // Curved Damascus Steel Blade (3 angled segments) + Glowing Rune Fuller
      const seg1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 0.14), this.materials.damascus);
      seg1.position.set(0, 0.36, 0.02);
      seg1.rotation.x = -0.06;
      const seg2 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.42, 0.17), this.materials.damascus);
      seg2.position.set(0, 0.74, -0.03);
      seg2.rotation.x = -0.22;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.28, 4), this.materials.damascus);
      tip.position.set(0, 1.04, -0.12);
      tip.rotation.x = -0.35;
      const rune = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.72, 0.03), new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
      rune.position.set(0, 0.56, 0);
      rune.rotation.x = -0.14;
      g.add(seg1, seg2, tip, rune);
    } else if (weaponId === 'gada' || weaponId === 'vajra_gada') {
      const isVajra = weaponId === 'vajra_gada';
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 1.15, 8), goldMat);
      shaft.position.y = 0.45;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), goldMat);
      head.position.y = 1.08;
      head.scale.set(1.0, 1.18, 1.0);
      g.add(shaft, head);

      // 8 Lotus-Petal Fluted Ridges
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.46, 6), isVajra ? new THREE.MeshBasicMaterial({ color: '#38bdf8' }) : goldMat);
        rib.position.set(Math.cos(a) * 0.25, 1.08, Math.sin(a) * 0.25);
        g.add(rib);
      }
      const finial = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.26, 6), goldMat);
      finial.position.y = 1.48;
      g.add(finial);
    } else if (weaponId === 'nagastra') {
      // Sinuous Wave-Bladed Emerald & Obsidian Serpent Dagger with Cobra-Hood Hilt
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.2, 8), this.materials.obsidian);
      const hood = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), goldMat);
      hood.scale.set(1.4, 0.55, 0.7);
      hood.position.y = 0.12;
      const waveMat = new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#059669', emissiveIntensity: 0.85, metalness: 0.75, roughness: 0.2 });
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.28, 0.09), waveMat);
      b1.position.set(0, 0.28, 0.025);
      b1.rotation.x = 0.24;
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.28, 0.08), waveMat);
      b2.position.set(0, 0.52, -0.02);
      b2.rotation.x = -0.26;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.18, 4), waveMat);
      tip.position.set(0, 0.72, 0.01);
      g.add(grip, hood, b1, b2, tip);
    } else if (weaponId === 'dhanush') {
      // Recurve Horn-and-Gold Bow + Glowing Tapas Light Arrow
      const bowCurve = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.042, 8, 20, Math.PI * 1.15),
        goldMat
      );
      bowCurve.rotation.z = -Math.PI * 0.575;
      bowCurve.position.set(0, 0.1, 0.15);
      const bowString = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, 1.18, 4),
        new THREE.MeshBasicMaterial({ color: '#fef08a' })
      );
      bowString.position.set(0, 0.1, -0.08);
      const arrow = new THREE.Mesh(
        new THREE.CylinderGeometry(0.015, 0.015, 0.95, 6),
        new THREE.MeshBasicMaterial({ color: '#fde047' })
      );
      arrow.rotation.x = Math.PI / 2;
      arrow.position.set(0, 0.1, 0.28);
      g.add(bowCurve, bowString, arrow);
    }

    return g;
  }

  buildTrishulaHalo() {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.9 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.2, 8), mat);
    const cross = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.04, 6, 14, Math.PI), mat);
    cross.rotation.z = Math.PI;
    cross.position.y = 0.65;
    const pCenter = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.58, 6), mat);
    pCenter.position.y = 1.32;
    const pL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.45, 6), mat);
    pL.position.set(-0.38, 0.9, 0);
    const pR = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.45, 6), mat);
    pR.position.set(0.38, 0.9, 0);
    g.add(shaft, cross, pCenter, pL, pR);
    return g;
  }

  buildSudarshanaChakra() {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.92 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.07, 8, 28), mat);
    g.add(ring);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 4), mat);
      tooth.position.set(Math.cos(a) * 1.32, Math.sin(a) * 1.32, 0);
      tooth.rotation.z = a - Math.PI / 2;
      g.add(tooth);
    }
    return g;
  }

  _createProceduralAnimationClips() {
    const q = (x, y, z) => {
      const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
      return [quat.x, quat.y, quat.z, quat.w];
    };

    const makeTrack = (bone, prop, times, values) => {
      if (prop === 'quaternion') return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, values);
      return new THREE.VectorKeyframeTrack(`${bone}.position`, times, values);
    };

    return {
      Idle: new THREE.AnimationClip('Idle', 1.6, [
        makeTrack('Spine', 'quaternion', [0, 0.8, 1.6], [...q(0, 0, 0), ...q(0.04, 0, 0), ...q(0, 0, 0)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.8, 1.6], [...q(0, 0, 0.12), ...q(0.06, 0, 0.16), ...q(0, 0, 0.12)]),
        makeTrack('Arm_R', 'quaternion', [0, 0.8, 1.6], [...q(0, 0, -0.12), ...q(-0.06, 0, -0.16), ...q(0, 0, -0.12)]),
        makeTrack('Leg_L', 'quaternion', [0, 1.6], [...q(0, 0, 0), ...q(0, 0, 0)]),
        makeTrack('Leg_R', 'quaternion', [0, 1.6], [...q(0, 0, 0), ...q(0, 0, 0)]),
      ]),
      Walk: new THREE.AnimationClip('Walk', 0.8, [
        makeTrack('Leg_L', 'quaternion', [0, 0.2, 0.4, 0.6, 0.8], [...q(0.42, 0, 0), ...q(0, 0, 0), ...q(-0.42, 0, 0), ...q(0, 0, 0), ...q(0.42, 0, 0)]),
        makeTrack('Leg_R', 'quaternion', [0, 0.2, 0.4, 0.6, 0.8], [...q(-0.42, 0, 0), ...q(0, 0, 0), ...q(0.42, 0, 0), ...q(0, 0, 0), ...q(-0.42, 0, 0)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.4, 0.8], [...q(-0.35, 0, 0.1), ...q(0.35, 0, 0.1), ...q(-0.35, 0, 0.1)]),
        makeTrack('Arm_R', 'quaternion', [0, 0.4, 0.8], [...q(0.35, 0, -0.1), ...q(-0.35, 0, -0.1), ...q(0.35, 0, -0.1)]),
        makeTrack('Spine', 'quaternion', [0, 0.4, 0.8], [...q(0.06, 0.06, 0), ...q(0.06, -0.06, 0), ...q(0.06, 0.06, 0)]),
      ]),
      Run: new THREE.AnimationClip('Run', 0.56, [
        makeTrack('Leg_L', 'quaternion', [0, 0.14, 0.28, 0.42, 0.56], [...q(0.75, 0, 0), ...q(0, 0, 0), ...q(-0.75, 0, 0), ...q(0, 0, 0), ...q(0.75, 0, 0)]),
        makeTrack('Leg_R', 'quaternion', [0, 0.14, 0.28, 0.42, 0.56], [...q(-0.75, 0, 0), ...q(0, 0, 0), ...q(0.75, 0, 0), ...q(0, 0, 0), ...q(-0.75, 0, 0)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.28, 0.56], [...q(-0.65, 0, 0.15), ...q(0.65, 0, 0.15), ...q(-0.65, 0, 0.15)]),
        makeTrack('Arm_R', 'quaternion', [0, 0.28, 0.56], [...q(0.65, 0, -0.15), ...q(-0.65, 0, -0.15), ...q(0.65, 0, -0.15)]),
        makeTrack('Spine', 'quaternion', [0, 0.28, 0.56], [...q(0.18, 0.1, 0), ...q(0.18, -0.1, 0), ...q(0.18, 0.1, 0)]),
      ]),
      Sprint: new THREE.AnimationClip('Sprint', 0.44, [
        makeTrack('Leg_L', 'quaternion', [0, 0.22, 0.44], [...q(0.95, 0, 0), ...q(-0.95, 0, 0), ...q(0.95, 0, 0)]),
        makeTrack('Leg_R', 'quaternion', [0, 0.22, 0.44], [...q(-0.95, 0, 0), ...q(0.95, 0, 0), ...q(-0.95, 0, 0)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.22, 0.44], [...q(-0.85, 0, 0.15), ...q(0.85, 0, 0.15), ...q(-0.85, 0, 0.15)]),
        makeTrack('Arm_R', 'quaternion', [0, 0.22, 0.44], [...q(0.85, 0, -0.15), ...q(-0.85, 0, -0.15), ...q(0.85, 0, -0.15)]),
        makeTrack('Spine', 'quaternion', [0, 0.44], [...q(0.32, 0, 0), ...q(0.32, 0, 0)]),
      ]),
      DodgeRoll: new THREE.AnimationClip('DodgeRoll', 0.3, [
        makeTrack('Hips', 'quaternion', [0, 0.15, 0.3], [...q(0.6, 0, 0), ...q(Math.PI, 0, 0), ...q(Math.PI * 2, 0, 0)]),
        makeTrack('Spine', 'quaternion', [0, 0.15, 0.3], [...q(0.5, 0, 0), ...q(0.65, 0, 0), ...q(0, 0, 0)]),
      ]),
      LightAttack_1: new THREE.AnimationClip('LightAttack_1', 0.3, [
        makeTrack('Arm_R', 'quaternion', [0, 0.12, 0.3], [...q(-1.6, 0.4, -0.6), ...q(-0.2, -0.8, -0.2), ...q(0, 0, -0.12)]),
        makeTrack('Chest', 'quaternion', [0, 0.14, 0.3], [...q(0, -0.4, 0), ...q(0.15, 0.55, 0), ...q(0, 0, 0)]),
      ]),
      LightAttack_2: new THREE.AnimationClip('LightAttack_2', 0.3, [
        makeTrack('Arm_R', 'quaternion', [0, 0.12, 0.3], [...q(-1.1, -0.7, 0.3), ...q(-0.5, 0.8, -0.5), ...q(0, 0, -0.12)]),
        makeTrack('Chest', 'quaternion', [0, 0.14, 0.3], [...q(0, 0.45, 0), ...q(0.15, -0.5, 0), ...q(0, 0, 0)]),
      ]),
      LightAttack_3: new THREE.AnimationClip('LightAttack_3', 0.34, [
        makeTrack('Arm_R', 'quaternion', [0, 0.16, 0.34], [...q(-2.4, 0, 0), ...q(0.35, 0, -0.2), ...q(0, 0, -0.12)]),
        makeTrack('Spine', 'quaternion', [0, 0.16, 0.34], [...q(-0.2, 0, 0), ...q(0.35, 0, 0), ...q(0, 0, 0)]),
      ]),
      HeavySlam: new THREE.AnimationClip('HeavySlam', 0.48, [
        makeTrack('Arm_R', 'quaternion', [0, 0.22, 0.48], [...q(-2.7, 0, -0.2), ...q(0.6, 0, 0), ...q(0, 0, -0.12)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.22, 0.48], [...q(-2.2, 0, 0.2), ...q(0.4, 0, 0.12), ...q(0, 0, 0.12)]),
        makeTrack('Spine', 'quaternion', [0, 0.22, 0.48], [...q(-0.25, 0, 0), ...q(0.48, 0, 0), ...q(0, 0, 0)]),
      ]),
      ParryStance: new THREE.AnimationClip('ParryStance', 0.34, [
        makeTrack('Arm_R', 'quaternion', [0, 0.17, 0.34], [...q(-1.25, 0.7, 0.3), ...q(-1.25, 0.7, 0.3), ...q(0, 0, -0.12)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.17, 0.34], [...q(-1.05, -0.5, -0.2), ...q(-1.05, -0.5, -0.2), ...q(0, 0, 0.12)]),
      ]),
      CastAstra: new THREE.AnimationClip('CastAstra', 0.45, [
        makeTrack('Arm_R', 'quaternion', [0, 0.2, 0.45], [...q(-2.4, 0, -0.4), ...q(-1.4, 0, 0), ...q(0, 0, -0.12)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.2, 0.45], [...q(-2.4, 0, 0.4), ...q(-1.4, 0, 0), ...q(0, 0, 0.12)]),
      ]),
      HitReact: new THREE.AnimationClip('HitReact', 0.25, [
        makeTrack('Spine', 'quaternion', [0, 0.1, 0.25], [...q(0, 0, 0), ...q(-0.35, 0, 0), ...q(0, 0, 0)]),
      ]),
      Death: new THREE.AnimationClip('Death', 0.55, [
        makeTrack('Hips', 'quaternion', [0, 0.55], [...q(0, 0, 0), ...q(-1.45, 0, 0.2)]),
      ]),
    };
  }

  // ==================== MODULAR 3D ARCHITECTURAL STRUCTURES ====================

  buildGurukulHut(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    // Stepped Stone Plinth
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.35, 3.6, 0.45, 10), this.materials.sandstone);
    plinth.position.y = 0.22;
    plinth.receiveShadow = true;
    g.add(plinth);

    // Plastered Wattle Wall
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.85, 2.6, 10), this.materials.plaster);
    wall.position.y = 1.7;
    wall.castShadow = true;
    wall.receiveShadow = true;
    g.add(wall);

    // Timber Frame Posts (6 posts around perimeter)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 2.8, 6), this.materials.timber);
      post.position.set(Math.cos(a) * 2.88, 1.75, Math.sin(a) * 2.88);
      post.castShadow = true;
      g.add(post);
    }

    // Double-layered Thatched Eaves + Finial
    const lowerRoof = new THREE.Mesh(new THREE.ConeGeometry(4.1, 1.4, 10), this.materials.thatch);
    lowerRoof.position.y = 3.55;
    lowerRoof.castShadow = true;
    g.add(lowerRoof);

    const upperRoof = new THREE.Mesh(new THREE.ConeGeometry(2.75, 1.55, 10), this.materials.thatch);
    upperRoof.position.y = 4.45;
    upperRoof.castShadow = true;
    g.add(upperRoof);

    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), this.materials.gold);
    finial.position.y = 5.3;
    g.add(finial);

    // Timber Doorway Portico + Flickering Oil Lamp (Diya)
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.1, 0.45), this.materials.timber);
    doorFrame.position.set(0, 1.45, 2.75);
    g.add(doorFrame);

    const diya = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#ff9e2c' })
    );
    diya.position.set(0.95, 1.35, 2.95);
    g.add(diya);

    return g;
  }

  buildToranaGate(x, y, z, colorHex = '#d4a359') {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const mat = colorHex === '#991b1b' ? this.materials.obsidian : this.materials.sandstone;

    [-4.5, 4.5].forEach((px) => {
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 2.2), mat);
      base.position.set(px, 0.4, 0);
      base.receiveShadow = true;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.8, 5.4, 8), mat);
      shaft.position.set(px, 3.4, 0);
      shaft.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.7, 1.9), this.materials.gold);
      cap.position.set(px, 6.2, 0);
      g.add(base, shaft, cap);
    });

    // Double-tiered Torana Beams + Kalasha Finials
    const beam1 = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.9, 1.4), mat);
    beam1.position.set(0, 6.9, 0);
    beam1.castShadow = true;
    const beam2 = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.7, 1.1), this.materials.timber);
    beam2.position.set(0, 7.85, 0);
    beam2.castShadow = true;
    g.add(beam1, beam2);

    [-3, 0, 3].forEach((kx) => {
      const kalash = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 8), this.materials.gold);
      kalash.position.set(kx, 8.6, 0);
      g.add(kalash);
    });

    return g;
  }

  buildAgniShrine(x, y, z, discovered = false) {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    // 2-step Mandapa Platform
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.45, 5.2), this.materials.sandstone);
    step1.position.y = 0.22;
    step1.receiveShadow = true;
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.4, 4.0), this.materials.sandstone);
    step2.position.y = 0.62;
    step2.receiveShadow = true;
    g.add(step1, step2);

    // 4 Corner Carved Pillars supporting Mandapa Canopy
    [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 3.0, 8), this.materials.sandstone);
      p.position.set(px, 2.2, pz);
      p.castShadow = true;
      g.add(p);
    });

    const canopy = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.35, 4), this.materials.sandstone);
    canopy.rotation.y = Math.PI / 4;
    canopy.position.y = 4.35;
    canopy.castShadow = true;
    g.add(canopy);

    // Brass Fire Altar (Agni-Kund)
    const kund = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.65, 0.75, 8), this.materials.gold);
    kund.position.y = 1.15;
    g.add(kund);

    const flame = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.6, 0),
      new THREE.MeshStandardMaterial({
        color: discovered ? '#ff9e2c' : '#6b7280',
        emissive: discovered ? '#ff5500' : '#000000',
        emissiveIntensity: 1.5,
      })
    );
    flame.position.y = 1.85;
    g.add(flame);

    const light = new THREE.PointLight('#ff8c24', discovered ? 2.8 : 0, 16);
    light.position.y = 2.4;
    g.add(light);

    return { group: g, flame, light };
  }

  buildTempleGopuram(x, y, z, obsidian = false) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const mat = obsidian ? this.materials.obsidian : this.materials.sandstone;

    for (let tier = 0; tier < 4; tier++) {
      const w = 6.2 - tier * 1.15;
      const d = 4.4 - tier * 0.75;
      const h = 2.2;
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      box.position.y = 1.1 + tier * 2.1;
      box.castShadow = true;
      box.receiveShadow = true;
      g.add(box);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.25, d + 0.3), this.materials.gold);
      trim.position.y = 2.15 + tier * 2.1;
      g.add(trim);
    }

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.0, 1.4, 8), this.materials.gold);
    crown.position.y = 9.2;
    g.add(crown);
    return g;
  }

  buildMossyColonnadePillar(x, y, z, height = 5.5) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.8, 2.1), this.materials.mossyStone);
    base.position.y = 0.4;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.92, height, 10), this.materials.mossyStone);
    shaft.position.y = height / 2 + 0.6;
    shaft.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.65, 2.0), this.materials.mossyStone);
    cap.position.y = height + 0.8;
    g.add(base, shaft, cap);
    return g;
  }

  buildObsidianMonolith(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.4, 1.2, 6), this.materials.obsidian);
    base.position.y = 0.6;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.75, 6.8, 6), this.materials.obsidian);
    spire.position.y = 4.2;
    spire.castShadow = true;
    const vein = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.1, 6, 12),
      new THREE.MeshBasicMaterial({ color: '#f97316' })
    );
    vein.rotation.x = Math.PI / 2;
    vein.position.y = 2.6;
    g.add(base, spire, vein);
    return g;
  }

  buildEnemyArchetypeRig(typeKey, spec) {
    const rig = this.buildRiggedCharacter({
      scale: spec.scale,
      bodyColor: spec.color,
      skinColor: spec.color,
      accentColor: typeKey === 'agni_imp' ? '#fde047' : typeKey === 'jala_serpent' ? '#7dd3fc' : '#fef08a',
      horns: true,
      airborne: spec.airborne,
    });

    const { Chest, Head, Hand_R, Hand_L } = rig.sockets;
    const weaponMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.85, roughness: 0.25 });

    if (typeKey === 'asura_scout') {
      // Agile twin-blade raider
      rig.root.scale.set(spec.scale * 0.88, spec.scale * 1.02, spec.scale * 0.88);
      [Hand_R, Hand_L].forEach((hand) => {
        if (!hand) return;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.11), weaponMat);
        blade.position.set(0, 0.26, 0.24);
        blade.rotation.x = Math.PI * 0.42;
        hand.add(blade);
      });
    } else if (typeKey === 'rakshasa') {
      // Broad-shouldered brute with heavy obsidian cleaver/club
      rig.root.scale.set(spec.scale * 1.24, spec.scale * 1.08, spec.scale * 1.18);
      if (Hand_R) {
        const club = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.06, 1.35, 7), this.materials.obsidian);
        club.position.set(0, 0.4, 0.35);
        club.rotation.x = Math.PI * 0.42;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 5), this.materials.gold);
        spike.position.y = 0.72;
        club.add(spike);
        Hand_R.add(club);
      }
    } else if (typeKey === 'agni_imp') {
      // Compact hunched ember skirmisher with blazing flame-crown crest
      rig.root.scale.set(spec.scale * 0.85, spec.scale * 0.82, spec.scale * 0.85);
      if (Head) {
        const flameCrest = new THREE.Mesh(
          new THREE.ConeGeometry(0.22, 0.48, 6),
          new THREE.MeshBasicMaterial({ color: '#fb923c' })
        );
        flameCrest.position.set(0, 0.44, -0.02);
        Head.add(flameCrest);
      }
    } else if (typeKey === 'jala_serpent') {
      // Sleek aquatic naga attacker with flared cobra hood & dorsal crest
      if (Head) {
        const hood = new THREE.Mesh(
          new THREE.SphereGeometry(0.34, 10, 8),
          new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.4, metalness: 0.3 })
        );
        hood.scale.set(1.45, 1.15, 0.32);
        hood.position.set(0, 0.16, -0.14);
        Head.add(hood);
      }
      if (Chest) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.26), new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
        fin.position.set(0, 0.18, -0.26);
        Chest.add(fin);
      }
    } else if (typeKey === 'vayu_harpy') {
      // Winged airborne striker with twin feathered wings
      const wingMat = new THREE.MeshStandardMaterial({ color: '#a78bfa', emissive: '#4c1d95', emissiveIntensity: 0.35, side: THREE.DoubleSide });
      const wings = [];
      [-1, 1].forEach((side) => {
        const wing = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.58), wingMat);
        wing.position.set(side * 0.72, 0.26, -0.18);
        wing.rotation.y = side * 0.28;
        if (Chest) Chest.add(wing);
        wings.push(wing);
      });
      rig.wings = wings;
    }

    return rig;
  }

  buildFloatingBridge(x, y, z, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.45, 11.5), this.materials.skyStone);
    deck.receiveShadow = true;
    deck.castShadow = true;
    g.add(deck);
    [-1.6, 1.6].forEach((rx) => {
      [-4.2, 0, 4.2].forEach((rz) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.5, 6), this.materials.gold);
        post.position.set(rx, 0.85, rz);
        g.add(post);
      });
    });
    return g;
  }

  buildSignpost(x, y, z, rotY = 0, accentHex = '#facc15') {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 0.35, 6), this.materials.sandstone);
    plinth.position.y = 0.18;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.5, 6), this.materials.timber);
    post.position.y = 1.35;
    post.castShadow = true;
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 0.14), this.materials.timber);
    board.position.set(0.3, 2.25, 0);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.4, 4), new THREE.MeshBasicMaterial({ color: accentHex }));
    tip.rotation.z = -Math.PI / 2;
    tip.position.set(1.18, 2.25, 0);
    g.add(plinth, post, board, tip);
    return g;
  }
}
