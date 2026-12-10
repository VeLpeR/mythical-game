import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { ProceduralTextures } from '../../assets/textures/ProceduralTextures.js';
import { MythicShaders } from '../../assets/shaders/MythicShaders.js';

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
    this.manifestMetadata = {};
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
          this.manifestMetadata = (data && typeof data.metadata === 'object' && data.metadata) ? data.metadata : {};
          return this.availableModels;
        })
        .catch(() => {
          this.availableModels = new Set();
          this.manifestMetadata = {};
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
   * Attempts to load a custom .glb/.gltf from assets/models/ (cached), automatically normalizing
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

    const meta = this.manifestMetadata[url] || {};
    const rotateX = opts.rotateX ?? meta.rotateX ?? 0;
    const rotateY = opts.rotateY ?? meta.rotateY ?? 0;
    const targetHeight = opts.targetHeight ?? meta.targetHeight ?? null;

    const cloned = SkeletonUtils.clone(gltf.scene);
    const wrapper = new THREE.Group();
    wrapper.add(cloned);

    if (rotateX) cloned.rotation.x = rotateX;
    if (rotateY) cloned.rotation.y = rotateY;
    cloned.updateMatrixWorld(true);

    // Normalize bounding box height & ground cleanly at y = 0
    if (targetHeight) {
      const box = new THREE.Box3().setFromObject(cloned);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.y > 0.001) {
        const s = targetHeight / size.y;
        cloned.scale.multiplyScalar(s);
        cloned.updateMatrixWorld(true);
      }
    }

    if (opts.ground !== false) {
      const box2 = new THREE.Box3().setFromObject(cloned);
      if (Number.isFinite(box2.min.y)) {
        const center = new THREE.Vector3();
        box2.getCenter(center);
        cloned.position.x -= center.x;
        cloned.position.z -= center.z;
        cloned.position.y -= box2.min.y;
      }
    }

    return {
      scene: wrapper,
      animations: this.mapAnimationClips(gltf.animations || []),
    };
  }

  mergeAnimationClips(nativeClips = []) {
    const merged = [...nativeClips];
    const existingNames = new Set(merged.map((c) => c.name));
    Object.values(this.sharedClips || {}).forEach((clip) => {
      if (clip && !existingNames.has(clip.name)) {
        merged.push(clip);
      }
    });
    return merged;
  }

  cloneInstanceMaterials(root) {
    const mats = [];
    if (!root) return mats;
    root.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) => {
            const c = m.clone();
            mats.push(c);
            return c;
          });
        } else {
          const c = obj.material.clone();
          obj.material = c;
          mats.push(c);
        }
      }
    });
    return mats;
  }

  async loadModelBySlug(folder, slug, opts = {}) {
    const manifest = await this._ensureManifest();
    for (const ext of ['glb', 'gltf']) {
      const url = `./assets/models/${folder}/${slug}.${ext}`;
      if (manifest.has(url)) {
        return this.loadGLB(url, opts);
      }
    }
    return null;
  }

  async loadStructureGLB(slug, targetGroup, opts = {}) {
    const loaded = await this.loadModelBySlug('structures', slug, opts);
    if (!loaded || !targetGroup) return null;
    const keep = [];
    for (const child of targetGroup.children) {
      if (child.userData && child.userData.keepOnGLB) keep.push(child);
    }
    targetGroup.clear();
    keep.forEach((c) => targetGroup.add(c));
    targetGroup.add(loaded.scene);
    return loaded.scene;
  }

  async loadWeaponGLB(weaponId) {
    const loaded = await this.loadModelBySlug('weapons', weaponId, { targetHeight: 1.25, ground: true });
    if (!loaded) return null;
    // Shift handle/grip to hand pivot (y = 0) instead of blade tip or pommel base
    loaded.scene.children.forEach((c) => {
      c.position.y -= 0.18;
    });
    return loaded.scene;
  }

  async loadInstancedTemplates(slug, opts = {}) {
    const loaded = await this.loadModelBySlug('structures', slug, opts);
    if (!loaded) return null;
    loaded.scene.updateMatrixWorld(true);
    const out = [];
    loaded.scene.traverse((obj) => {
      if (obj.isMesh && obj.geometry) {
        const geom = obj.geometry.clone();
        geom.applyMatrix4(obj.matrixWorld);
        out.push({ geometry: geom, material: obj.material });
      }
    });
    return out.length ? out : null;
  }

  createContactShadow(radius = 0.85) {
    if (!this._contactShadowMat) {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d');
      const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
      grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.22)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(c);
      this._contactShadowMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      });
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), this._contactShadowMat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.03;
    return m;
  }

  mapAnimationClips(clips) {
    if (!clips || clips.length === 0) return [];
    const mapped = [...clips];
    const rules = [
      ['Idle', /idle|stand|breath|rest/i],
      ['Walk', /walk|stroll|march/i],
      ['Run', /run|jog/i],
      ['Sprint', /sprint|dash|gallop/i],
      ['DodgeRoll', /roll|dodge|evade|jump/i],
      ['LightAttack_1', /attack|slash|swing|strike|bite|punch|hit_1/i],
      ['LightAttack_2', /attack.?2|slash.?2|combo.?2/i],
      ['LightAttack_3', /attack.?3|slash.?3|combo.?3/i],
      ['HeavySlam', /heavy|slam|smash|special|cast/i],
      ['CastAstra', /cast|spell|magic|channel/i],
      ['HitReact', /hit|hurt|damage|flinch/i],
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
    armL.position.set(0.4, 0.24, 0);
    chest.add(armL);

    const handL = new THREE.Bone();
    handL.name = 'Hand_L';
    handL.position.set(0, -0.44, 0.04);
    armL.add(handL);

    const armR = new THREE.Bone();
    armR.name = 'Arm_R';
    armR.position.set(-0.4, 0.24, 0);
    chest.add(armR);

    const handR = new THREE.Bone();
    handR.name = 'Hand_R';
    handR.position.set(0, -0.44, 0.04);
    armR.add(handR);

    const legL = new THREE.Bone();
    legL.name = 'Leg_L';
    legL.position.set(0.18, -0.06, 0);
    hips.add(legL);

    const legR = new THREE.Bone();
    legR.name = 'Leg_R';
    legR.position.set(-0.18, -0.06, 0);
    hips.add(legR);

    root.add(hips);

    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.54, metalness: 0.22 });
    const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.62 });
    MythicShaders.applyRimLightShader(bodyMat, horns ? '#fb7185' : '#fde68a', 3.0, horns ? 0.35 : 0.45);
    MythicShaders.applyRimLightShader(skinMat, horns ? '#fb7185' : '#fde68a', 3.2, 0.32);
    const trimMat = new THREE.MeshStandardMaterial({ color: accentColor, metalness: 0.85, roughness: 0.24 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#d97706', metalness: 0.82, roughness: 0.28 });

    // Tapered Pelvis + Pleated Dhoti Waist Skirt
    const pelvisMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.31, 0.34, 10), bodyMat);
    pelvisMesh.castShadow = true;
    hips.add(pelvisMesh);

    const dhotiGroup = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const pleat = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.46, 6), bodyMat);
      pleat.scale.set(1.0, 1.0, 0.42);
      pleat.position.set(Math.sin(a) * 0.24, -0.2, Math.cos(a) * 0.22);
      pleat.rotation.y = a;
      pleat.rotation.x = -0.15;
      pleat.castShadow = true;
      dhotiGroup.add(pleat);
    }
    const dhotiHem = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.025, 6, 16), trimMat);
    dhotiHem.rotation.x = Math.PI / 2;
    dhotiHem.position.y = -0.4;
    dhotiGroup.add(dhotiHem);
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
        (side < 0 ? armR : armL).add(pauldron);
      });
    } else {
      // Warrior-Sage Topknot (Shikha) + Mukuta Diadem + Glowing Forehead Tilak + Kundala Earrings + Brass Pauldrons
      const darkHairMat = new THREE.MeshStandardMaterial({ color: '#1c1917', roughness: 0.72 });
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.238, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), darkHairMat);
      hair.position.y = 0.15;
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), darkHairMat);
      bun.position.set(0, 0.4, -0.05);
      const mukutaBand = new THREE.Mesh(new THREE.TorusGeometry(0.228, 0.024, 6, 16), trimMat);
      mukutaBand.rotation.x = Math.PI / 2;
      mukutaBand.position.y = 0.25;
      const tilak = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.095, 0.025), new THREE.MeshBasicMaterial({ color: '#fbbf24' }));
      tilak.position.set(0, 0.185, 0.226);
      const eyeMat = new THREE.MeshBasicMaterial({ color: '#1e293b' });
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), eyeMat);
      eyeL.position.set(-0.075, 0.145, 0.215);
      const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), eyeMat);
      eyeR.position.set(0.075, 0.145, 0.215);
      head.add(hair, bun, mukutaBand, tilak, eyeL, eyeR);

      if (isWarrior) {
        const mukutaCrest = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.2, 6), trimMat);
        mukutaCrest.position.set(0, 0.34, 0.15);
        mukutaCrest.rotation.x = 0.22;
        const kanthi = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.032, 6, 14), trimMat);
        kanthi.rotation.x = Math.PI / 2 + 0.25;
        kanthi.position.set(0, 0.33, 0.04);
        head.add(mukutaCrest);
        chest.add(kanthi);

        [-1, 1].forEach((side) => {
          const kundala = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 5, 10), trimMat);
          kundala.position.set(side * 0.225, 0.08, 0.02);
          head.add(kundala);

          const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.165, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), brassMat);
          pauldron.position.set(side * 0.04, 0.04, 0);
          pauldron.rotation.z = -side * 0.35;
          (side < 0 ? armR : armL).add(pauldron);

          const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.09, 0.18, 10), brassMat);
          bracer.position.y = -0.36;
          (side < 0 ? armR : armL).add(bracer);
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
      sockets: {
        Hand_R: handR,
        Hand_L: handL,
        Arm_L: armL,
        Arm_R: armR,
        Leg_L: legL,
        Leg_R: legR,
        Spine_Back: spineBack,
        Chest: chest,
        Head: head,
        Hips: hips,
      },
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
      LightAttack_1: new THREE.AnimationClip('LightAttack_1', 0.32, [
        makeTrack('Arm_R', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(-1.7, 0.55, -0.75), ...q(-0.15, -1.05, -0.35), ...q(0.15, -1.1, -0.25), ...q(0, 0, -0.12)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(-0.4, 0.3, 0.25), ...q(0.45, -0.35, 0.35), ...q(0.35, -0.25, 0.25), ...q(0, 0, 0.12)]),
        makeTrack('Chest', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(-0.1, -0.55, 0), ...q(0.22, 0.65, -0.1), ...q(0.18, 0.55, 0), ...q(0, 0, 0)]),
        makeTrack('Leg_L', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(0.2, 0, 0), ...q(-0.5, 0, 0), ...q(-0.4, 0, 0), ...q(0, 0, 0)]),
        makeTrack('Leg_R', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(-0.15, 0, 0), ...q(0.45, 0, 0), ...q(0.35, 0, 0), ...q(0, 0, 0)]),
        // Mixamo/Polyfork GLB compatible tracks
        makeTrack('RightArm', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(-0.55, 0.4, 0.25), ...q(-0.95, -0.95, 0.85), ...q(-0.75, -0.85, 0.95), ...q(0.12, 0, 1.15)]),
        makeTrack('RightForeArm', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(0, 0, -0.65), ...q(0, 0, -0.25), ...q(0, 0, -0.3), ...q(0, 0, -0.2)]),
        makeTrack('LeftArm', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(0.15, 0.2, -1.1), ...q(0.35, -0.45, -0.95), ...q(0.25, -0.3, -1.05), ...q(0.1, 0, -1.15)]),
        makeTrack('Spine2', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(-0.08, -0.52, 0), ...q(0.22, 0.68, 0), ...q(0.16, 0.52, 0), ...q(0, 0, 0)]),
      ]),
      LightAttack_2: new THREE.AnimationClip('LightAttack_2', 0.32, [
        makeTrack('Arm_R', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(-0.95, -0.95, 0.4), ...q(-0.55, 1.05, -0.6), ...q(-0.3, 1.15, -0.5), ...q(0, 0, -0.12)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(-0.9, 0.6, -0.35), ...q(-0.3, -0.8, 0.4), ...q(-0.15, -0.7, 0.35), ...q(0, 0, 0.12)]),
        makeTrack('Chest', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(0.05, 0.6, 0), ...q(0.2, -0.68, 0.1), ...q(0.15, -0.55, 0), ...q(0, 0, 0)]),
        makeTrack('Leg_R', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(0.2, 0, 0), ...q(-0.48, 0, 0), ...q(-0.35, 0, 0), ...q(0, 0, 0)]),
        makeTrack('RightArm', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(-0.45, -0.85, 0.9), ...q(-0.85, 0.75, 0.35), ...q(-0.65, 0.85, 0.45), ...q(0.12, 0, 1.15)]),
        makeTrack('LeftArm', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(-0.45, 0.4, -0.9), ...q(-0.65, -0.65, -0.65), ...q(-0.4, -0.5, -0.85), ...q(0.1, 0, -1.15)]),
        makeTrack('Spine2', 'quaternion', [0, 0.08, 0.16, 0.32], [...q(0.05, 0.55, 0), ...q(0.2, -0.65, 0), ...q(0.14, -0.48, 0), ...q(0, 0, 0)]),
      ]),
      LightAttack_3: new THREE.AnimationClip('LightAttack_3', 0.38, [
        makeTrack('Hips', 'quaternion', [0, 0.09, 0.21, 0.38], [...q(0, -0.5, 0), ...q(0.12, 1.3, 0), ...q(0.08, 0.5, 0), ...q(0, 0, 0)]),
        makeTrack('Arm_R', 'quaternion', [0, 0.09, 0.21, 0.38], [...q(-2.2, 0.4, -0.5), ...q(-0.3, -1.25, -0.45), ...q(0.2, -0.6, -0.25), ...q(0, 0, -0.12)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.09, 0.21, 0.38], [...q(-1.1, 0.3, 0.5), ...q(-0.4, -0.7, 0.6), ...q(0.2, 0, 0.2), ...q(0, 0, 0.12)]),
        makeTrack('Spine', 'quaternion', [0, 0.09, 0.21, 0.38], [...q(-0.22, 0, 0), ...q(0.38, 0, 0), ...q(0.24, 0, 0), ...q(0, 0, 0)]),
        makeTrack('RightArm', 'quaternion', [0, 0.09, 0.21, 0.38], [...q(-1.1, 0.35, -0.2), ...q(-0.6, -1.1, 0.85), ...q(-0.25, -0.5, 1.05), ...q(0.12, 0, 1.15)]),
        makeTrack('Spine2', 'quaternion', [0, 0.09, 0.21, 0.38], [...q(-0.18, -0.4, 0), ...q(0.28, 0.75, 0), ...q(0.18, 0.35, 0), ...q(0, 0, 0)]),
      ]),
      HeavySlam: new THREE.AnimationClip('HeavySlam', 0.52, [
        makeTrack('Arm_R', 'quaternion', [0, 0.16, 0.28, 0.52], [...q(-2.85, 0, -0.22), ...q(0.72, 0, -0.1), ...q(0.55, 0, -0.1), ...q(0, 0, -0.12)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.16, 0.28, 0.52], [...q(-2.45, 0, 0.22), ...q(0.52, 0, 0.14), ...q(0.38, 0, 0.14), ...q(0, 0, 0.12)]),
        makeTrack('Spine', 'quaternion', [0, 0.16, 0.28, 0.52], [...q(-0.35, 0, 0), ...q(0.56, 0, 0), ...q(0.42, 0, 0), ...q(0, 0, 0)]),
        makeTrack('Leg_L', 'quaternion', [0, 0.16, 0.28, 0.52], [...q(0.15, 0, 0), ...q(-0.58, 0, 0), ...q(-0.45, 0, 0), ...q(0, 0, 0)]),
        makeTrack('Leg_R', 'quaternion', [0, 0.16, 0.28, 0.52], [...q(-0.15, 0, 0), ...q(0.52, 0, 0), ...q(0.4, 0, 0), ...q(0, 0, 0)]),
        makeTrack('RightArm', 'quaternion', [0, 0.16, 0.28, 0.52], [...q(-1.6, 0.15, -0.65), ...q(-1.15, -0.5, 0.95), ...q(-0.85, -0.4, 1.05), ...q(0.12, 0, 1.15)]),
        makeTrack('LeftArm', 'quaternion', [0, 0.16, 0.28, 0.52], [...q(-1.55, -0.15, 0.65), ...q(-1.0, 0.4, -0.9), ...q(-0.7, 0.3, -1.0), ...q(0.1, 0, -1.15)]),
        makeTrack('Spine2', 'quaternion', [0, 0.16, 0.28, 0.52], [...q(-0.28, 0, 0), ...q(0.42, 0, 0), ...q(0.28, 0, 0), ...q(0, 0, 0)]),
      ]),
      ParryStance: new THREE.AnimationClip('ParryStance', 0.34, [
        makeTrack('Arm_R', 'quaternion', [0, 0.17, 0.34], [...q(-1.25, 0.7, 0.3), ...q(-1.25, 0.7, 0.3), ...q(0, 0, -0.12)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.17, 0.34], [...q(-1.05, -0.5, -0.2), ...q(-1.05, -0.5, -0.2), ...q(0, 0, 0.12)]),
        makeTrack('RightArm', 'quaternion', [0, 0.17, 0.34], [...q(-0.9, 0.65, 0.45), ...q(-0.9, 0.65, 0.45), ...q(0.12, 0, 1.15)]),
        makeTrack('LeftArm', 'quaternion', [0, 0.17, 0.34], [...q(-0.85, -0.55, -0.45), ...q(-0.85, -0.55, -0.45), ...q(0.1, 0, -1.15)]),
      ]),
      CastAstra: new THREE.AnimationClip('CastAstra', 0.45, [
        makeTrack('Arm_R', 'quaternion', [0, 0.2, 0.45], [...q(-2.4, 0, -0.4), ...q(-1.4, 0, 0), ...q(0, 0, -0.12)]),
        makeTrack('Arm_L', 'quaternion', [0, 0.2, 0.45], [...q(-2.4, 0, 0.4), ...q(-1.4, 0, 0), ...q(0, 0, 0.12)]),
        makeTrack('RightArm', 'quaternion', [0, 0.2, 0.45], [...q(-1.25, 0, -0.35), ...q(-1.05, 0, 0.2), ...q(0.12, 0, 1.15)]),
        makeTrack('LeftArm', 'quaternion', [0, 0.2, 0.45], [...q(-1.25, 0, 0.35), ...q(-1.05, 0, -0.2), ...q(0.1, 0, -1.15)]),
      ]),
      HitReact: new THREE.AnimationClip('HitReact', 0.25, [
        makeTrack('Spine', 'quaternion', [0, 0.1, 0.25], [...q(0, 0, 0), ...q(-0.35, 0, 0), ...q(0, 0, 0)]),
      ]),
      Death: new THREE.AnimationClip('Death', 0.55, [
        makeTrack('Hips', 'quaternion', [0, 0.55], [...q(0, 0, 0), ...q(-1.45, 0, 0.2)]),
      ]),
    };
  }

  _createKalashaMesh(scale = 1.0) {
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.42, 0.0),
      new THREE.Vector2(0.48, 0.18),
      new THREE.Vector2(0.26, 0.34),
      new THREE.Vector2(0.36, 0.54),
      new THREE.Vector2(0.16, 0.72),
      new THREE.Vector2(0.02, 1.15),
    ];
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 12), this.materials.gold);
    m.scale.setScalar(scale);
    m.castShadow = true;
    return m;
  }

  // ==================== MODULAR 3D ARCHITECTURAL STRUCTURES ====================

  buildGurukulHut(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    // 2-tier Stepped Stone Plinth + Veranda Bevel
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.75, 0.35, 10), this.materials.sandstone);
    plinth.position.y = 0.17;
    plinth.receiveShadow = true;
    const plinthTrim = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.35, 0.22, 10), this.materials.gold);
    plinthTrim.position.y = 0.44;
    g.add(plinth, plinthTrim);

    // Plastered Wattle Wall + Waist Molding
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.85, 2.6, 10), this.materials.plaster);
    wall.position.y = 1.8;
    wall.castShadow = true;
    wall.receiveShadow = true;
    const cornice = new THREE.Mesh(new THREE.TorusGeometry(2.85, 0.11, 6, 16), this.materials.timber);
    cornice.rotation.x = Math.PI / 2;
    cornice.position.y = 3.05;
    g.add(wall, cornice);

    // Timber Frame Posts (6 posts around perimeter)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 2.8, 6), this.materials.timber);
      post.position.set(Math.cos(a) * 2.88, 1.85, Math.sin(a) * 2.88);
      post.castShadow = true;
      g.add(post);
    }

    // Carved Side Lattice Windows
    [-2.78, 2.78].forEach((wx) => {
      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.95, 0.95), this.materials.timber);
      winFrame.position.set(wx, 1.95, 0);
      const winGlow = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.65, 0.65), new THREE.MeshBasicMaterial({ color: '#fbbf24' }));
      winGlow.position.set(wx, 1.95, 0);
      g.add(winFrame, winGlow);
    });

    // Double-layered Thatched Eaves + Brass Rim + Kalasha Finial
    const lowerRoof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.4, 10), this.materials.thatch);
    lowerRoof.position.y = 3.65;
    lowerRoof.castShadow = true;
    g.add(lowerRoof);

    const upperRoof = new THREE.Mesh(new THREE.ConeGeometry(2.8, 1.55, 10), this.materials.thatch);
    upperRoof.position.y = 4.55;
    upperRoof.castShadow = true;
    g.add(upperRoof);

    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), this.materials.gold);
    finial.position.y = 5.45;
    g.add(finial);

    // Timber Doorway Portico + Veranda Step + Oil Lamp (Diya)
    const doorStep = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.28, 1.0), this.materials.sandstone);
    doorStep.position.set(0, 0.25, 3.25);
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.2, 0.5), this.materials.timber);
    doorFrame.position.set(0, 1.55, 2.75);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 0.65), this.materials.gold);
    lintel.position.set(0, 2.72, 2.8);
    g.add(doorStep, doorFrame, lintel);

    const diya = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#ff9e2c' })
    );
    diya.position.set(0.95, 1.45, 2.95);
    g.add(diya);

    this.loadStructureGLB('gurukul_hut', g, { targetHeight: 5.8 });
    return g;
  }

  buildToranaGate(x, y, z, colorHex = '#d4a359') {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const isCitadel = colorHex === '#991b1b';
    const mat = isCitadel ? this.materials.obsidian : this.materials.sandstone;

    [-4.5, 4.5].forEach((px) => {
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 2.6), mat);
      step.position.set(px, 0.22, 0);
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.65, 2.1), mat);
      base.position.set(px, 0.75, 0);
      base.receiveShadow = true;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.82, 5.2, 8), mat);
      shaft.position.set(px, 3.6, 0);
      shaft.castShadow = true;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.72, 0.35, 8), this.materials.gold);
      collar.position.set(px, 5.75, 0);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.65, 1.95), this.materials.gold);
      cap.position.set(px, 6.25, 0);
      g.add(step, base, shaft, collar, cap);
    });

    // Double-tiered Torana Beams + Curved Arch Bracket + Medallion + Kalasha Finials
    const beam1 = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.9, 1.45), mat);
    beam1.position.set(0, 6.95, 0);
    beam1.castShadow = true;
    const beam2 = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.7, 1.15), isCitadel ? this.materials.obsidian : this.materials.timber);
    beam2.position.set(0, 7.9, 0);
    beam2.castShadow = true;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.24, 6, 18, Math.PI), this.materials.gold);
    arch.position.set(0, 3.1, 0);
    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshBasicMaterial({ color: isCitadel ? '#ef4444' : '#fbbf24' }));
    emblem.position.set(0, 7.45, 0.78);
    g.add(beam1, beam2, arch, emblem);

    [-3.2, 0, 3.2].forEach((kx) => {
      const kalash = this._createKalashaMesh(0.85);
      kalash.position.set(kx, 8.22, 0);
      g.add(kalash);
    });

    // Hanging Brass Temple Bells (Ghanta) under Torana Arch
    [-1.8, 1.8].forEach((bx) => {
      const bell = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 8), this.materials.gold);
      bell.position.set(bx, 6.22, 0);
      g.add(bell);
    });

    this.loadStructureGLB(isCitadel ? 'citadel_gate' : 'torana_gate', g, { targetHeight: 9.2 });
    return g;
  }

  buildAgniShrine(x, y, z, discovered = false) {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    // 2-step Mandapa Platform + Brass Rim
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.45, 5.4), this.materials.sandstone);
    step1.position.y = 0.22;
    step1.receiveShadow = true;
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.4, 4.2), this.materials.sandstone);
    step2.position.y = 0.62;
    step2.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.BoxGeometry(4.35, 0.14, 4.35), this.materials.gold);
    rim.position.y = 0.85;
    g.add(step1, step2, rim);

    // 4 Corner Carved Pillars supporting Mandapa Canopy + Corner Diyas
    [[-1.65, -1.65], [1.65, -1.65], [-1.65, 1.65], [1.65, 1.65]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 3.0, 8), this.materials.sandstone);
      p.position.set(px, 2.25, pz);
      p.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.55), this.materials.gold);
      cap.position.set(px, 3.72, pz);
      g.add(p, cap);
    });

    const canopy = new THREE.Mesh(new THREE.ConeGeometry(3.35, 1.35, 4), this.materials.sandstone);
    canopy.rotation.y = Math.PI / 4;
    canopy.position.y = 4.45;
    canopy.castShadow = true;
    const finial = this._createKalashaMesh(0.75);
    finial.position.y = 5.05;
    g.add(canopy, finial);

    // Brass Fire Altar (Agni-Kund)
    const kund = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.65, 0.75, 8), this.materials.gold);
    kund.position.y = 1.22;
    kund.userData.keepOnGLB = true;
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
    flame.userData.keepOnGLB = true;
    g.add(flame);

    const light = {
      isVirtualLight: true,
      color: new THREE.Color('#ff8c24'),
      intensity: discovered ? 2.8 : 0,
      distance: 16,
      position: new THREE.Vector3(x, y + 2.4, z),
    };

    this.loadStructureGLB('agni_shrine', g, { targetHeight: 5.2 });
    return { group: g, flame, light };
  }

  buildTempleGopuram(x, y, z, obsidian = false) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const mat = obsidian ? this.materials.obsidian : this.materials.sandstone;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.7, 5.2), mat);
    plinth.position.y = 0.35;
    plinth.receiveShadow = true;
    g.add(plinth);

    const portalArch = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 4.7), new THREE.MeshBasicMaterial({ color: obsidian ? '#450a0a' : '#1e1b2e' }));
    portalArch.position.y = 1.4;
    g.add(portalArch);

    for (let tier = 0; tier < 4; tier++) {
      const w = 6.2 - tier * 1.15;
      const d = 4.4 - tier * 0.75;
      const h = 2.2;
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      box.position.y = 1.4 + tier * 2.1;
      box.castShadow = true;
      box.receiveShadow = true;
      g.add(box);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.32, 0.25, d + 0.32), this.materials.gold);
      trim.position.y = 2.45 + tier * 2.1;
      g.add(trim);
    }

    const amalaka = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.26, 8, 16), mat);
    amalaka.rotation.x = Math.PI / 2;
    amalaka.position.y = 9.2;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.05, 1.1, 10), this.materials.gold);
    crown.position.y = 9.65;
    const kalash = this._createKalashaMesh(1.15);
    kalash.position.y = 10.15;
    g.add(amalaka, crown, kalash);

    this.loadStructureGLB(obsidian ? 'obsidian_gopuram' : 'temple_gopuram', g, { targetHeight: 11.0 });
    return g;
  }

  buildMossyColonnadePillar(x, y, z, height = 5.5) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 2.2), this.materials.mossyStone);
    base.position.y = 0.4;
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.18, 0.35, 10), this.materials.gold);
    trim.position.y = 0.92;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.92, height, 10), this.materials.mossyStone);
    shaft.position.y = height / 2 + 0.6;
    shaft.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.65, 2.1), this.materials.mossyStone);
    cap.position.y = height + 0.85;
    g.add(base, trim, shaft, cap);

    this.loadStructureGLB('mossy_pillar', g, { targetHeight: height + 1.2 });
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
      new THREE.TorusGeometry(1.18, 0.11, 6, 12),
      new THREE.MeshBasicMaterial({ color: '#f97316' })
    );
    vein.rotation.x = Math.PI / 2;
    vein.position.y = 2.6;
    const vein2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.78, 0.08, 6, 12),
      new THREE.MeshBasicMaterial({ color: '#fde047' })
    );
    vein2.rotation.x = Math.PI / 2;
    vein2.position.y = 4.2;
    g.add(base, spire, vein, vein2);

    this.loadStructureGLB('obsidian_pillar', g, { targetHeight: 7.5 });
    return g;
  }

  buildEnemyArchetypeRig(typeKey, spec) {
    const paletteMap = {
      asura_scout: { body: '#991b1b', skin: '#7f1d1d', accent: '#fde047' },
      rakshasa: { body: '#3b0764', skin: '#450a0a', accent: '#f59e0b' },
      agni_imp: { body: '#ea580c', skin: '#9a3412', accent: '#fde047' },
      jala_serpent: { body: '#0284c7', skin: '#0f766e', accent: '#67e8f9' },
      vayu_harpy: { body: '#6d28d9', skin: '#4c1d95', accent: '#ddd6fe' },
    };
    const pal = paletteMap[typeKey] || { body: spec.color, skin: spec.color, accent: '#fef08a' };

    const rig = this.buildRiggedCharacter({
      scale: spec.scale,
      bodyColor: pal.body,
      skinColor: pal.skin,
      accentColor: pal.accent,
      horns: true,
      airborne: spec.airborne,
    });

    const { Chest, Head, Hand_R, Hand_L, Arm_L, Arm_R, Leg_L, Leg_R, Hips } = rig.sockets;
    const steelMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.88, roughness: 0.22 });
    const emberMat = new THREE.MeshBasicMaterial({ color: '#fb923c' });

    if (typeKey === 'asura_scout') {
      // Lean, agile crimson raider with curved twin scimitars & spiked crest
      rig.root.scale.set(spec.scale * 0.86, spec.scale * 1.02, spec.scale * 0.86);
      if (Head) {
        const crest = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.36, 5), this.materials.gold);
        crest.position.set(0, 0.4, -0.05);
        crest.rotation.x = -0.35;
        Head.add(crest);
      }
      [Hand_R, Hand_L].forEach((hand) => {
        if (!hand) return;
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.08), this.materials.gold);
        guard.position.set(0, 0.02, 0.14);
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.78, 0.12), steelMat);
        blade.position.set(0, 0.28, 0.28);
        blade.rotation.x = Math.PI * 0.42;
        hand.add(guard, blade);
      });
    } else if (typeKey === 'rakshasa') {
      // Hulking, broad-shouldered brute with heavy shoulder armor, fangs & obsidian war-cleaver
      rig.root.scale.set(spec.scale * 1.28, spec.scale * 1.12, spec.scale * 1.22);
      if (Chest) {
        const chestPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.56, 8), this.materials.obsidian);
        chestPlate.position.y = 0.14;
        chestPlate.scale.set(1.12, 1.0, 0.85);
        Chest.add(chestPlate);
      }
      [Arm_L, Arm_R].forEach((arm, idx) => {
        if (!arm) return;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.44, 5), this.materials.gold);
        spike.position.set(idx === 0 ? -0.18 : 0.18, 0.14, 0);
        spike.rotation.z = idx === 0 ? 0.65 : -0.65;
        arm.add(spike);
      });
      if (Head) {
        [-0.09, 0.09].forEach((tx) => {
          const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 5), new THREE.MeshStandardMaterial({ color: '#fef3c7' }));
          tusk.position.set(tx, 0.04, 0.22);
          tusk.rotation.x = 0.25;
          Head.add(tusk);
        });
      }
      if (Hand_R) {
        const club = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.07, 1.45, 7), this.materials.obsidian);
        club.position.set(0, 0.42, 0.38);
        club.rotation.x = Math.PI * 0.42;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 5), this.materials.gold);
        spike.position.y = 0.78;
        club.add(spike);
        Hand_R.add(club);
      }
    } else if (typeKey === 'agni_imp') {
      // Compact, hunched ember-skinned skirmisher with blazing flame crown, molten core & ember claws
      rig.root.scale.set(spec.scale * 0.84, spec.scale * 0.8, spec.scale * 0.84);
      if (Chest) {
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: '#fde047' }));
        core.position.set(0, 0.14, 0.24);
        Chest.add(core);
      }
      if (Head) {
        for (let i = -1; i <= 1; i++) {
          const flameCrest = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.46 - Math.abs(i) * 0.1, 5), emberMat);
          flameCrest.position.set(i * 0.11, 0.44, -0.02);
          flameCrest.rotation.z = -i * 0.28;
          Head.add(flameCrest);
        }
      }
      [Hand_R, Hand_L].forEach((hand) => {
        if (!hand) return;
        const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), emberMat);
        orb.position.set(0, 0.05, 0.18);
        hand.add(orb);
      });
    } else if (typeKey === 'jala_serpent') {
      // Sleek aquatic naga attacker with flared cobra hood, serpentine tail & glowing coral trident
      if (Leg_L) Leg_L.visible = false;
      if (Leg_R) Leg_R.visible = false;
      if (Hips) {
        const tailMat = new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.45, metalness: 0.25 });
        for (let i = 0; i < 4; i++) {
          const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.24 - i * 0.045, 0.22 - i * 0.045, 0.38, 8), tailMat);
          seg.position.set(0, -0.25 - i * 0.2, -0.14 - i * 0.28);
          seg.rotation.x = 0.55 + i * 0.18;
          Hips.add(seg);
        }
      }
      if (Head) {
        const hood = new THREE.Mesh(
          new THREE.SphereGeometry(0.36, 10, 8),
          new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.35, metalness: 0.35 })
        );
        hood.scale.set(1.55, 1.2, 0.32);
        hood.position.set(0, 0.16, -0.12);
        Head.add(hood);
      }
      if (Chest) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.32), new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
        fin.position.set(0, 0.18, -0.28);
        Chest.add(fin);
      }
      if (Hand_R) {
        const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.55, 6), this.materials.gold);
        spear.position.set(0, 0.32, 0.3);
        spear.rotation.x = Math.PI * 0.42;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 5), new THREE.MeshBasicMaterial({ color: '#67e8f9' }));
        tip.position.y = 0.88;
        spear.add(tip);
        Hand_R.add(spear);
      }
    } else if (typeKey === 'vayu_harpy') {
      // Airborne wind striker with multi-feathered swept wings, wind talons & storm crest
      const wingMat = new THREE.MeshStandardMaterial({ color: '#a78bfa', emissive: '#4c1d95', emissiveIntensity: 0.42, side: THREE.DoubleSide });
      const featherTipMat = new THREE.MeshBasicMaterial({ color: '#ddd6fe', side: THREE.DoubleSide });
      const wings = [];
      [-1, 1].forEach((side) => {
        const wingRoot = new THREE.Group();
        wingRoot.position.set(side * 0.35, 0.28, -0.18);
        for (let f = 0; f < 3; f++) {
          const feather = new THREE.Mesh(new THREE.BoxGeometry(0.95 - f * 0.16, 0.22, 0.04), f === 0 ? featherTipMat : wingMat);
          feather.position.set(side * (0.48 - f * 0.06), 0.12 - f * 0.16, -f * 0.06);
          feather.rotation.z = side * (0.28 - f * 0.24);
          feather.rotation.y = side * 0.25;
          wingRoot.add(feather);
        }
        if (Chest) Chest.add(wingRoot);
        wings.push(wingRoot);
      });
      if (Head) {
        const crest = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.45, 5), featherTipMat);
        crest.position.set(0, 0.4, -0.14);
        crest.rotation.x = -0.65;
        Head.add(crest);
      }
      rig.wings = wings;
    }

    return rig;
  }

  buildBossArchetypeRig(bossId, spec) {
    const isMahasura = bossId === 'mahasura';
    const accentMap = {
      vanguard_captain: '#fbbf24',
      agni_guardian: '#fb923c',
      varuna_guardian: '#38bdf8',
      vayu_guardian: '#c4b5fd',
      kumbha_rakshasa: '#4ade80',
      takshaka_spawn: '#10b981',
      mahasura: '#f43f5e',
    };
    const accent = accentMap[bossId] || '#fbbf24';

    const rig = this.buildRiggedCharacter({
      scale: spec.scale,
      bodyColor: spec.color,
      skinColor: spec.color,
      accentColor: accent,
      horns: true,
    });

    const { Chest, Head, Hand_R, Hand_L, Arm_L, Arm_R } = rig.sockets;
    const accentMat = new THREE.MeshBasicMaterial({ color: accent });

    // Boss armored breastplate + shoulder spikes
    if (Chest) {
      const armor = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.32, 0.58, 10), this.materials.obsidian);
      armor.position.y = 0.14;
      armor.scale.set(1.14, 1.0, 0.88);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), accentMat);
      core.position.set(0, 0.16, 0.31);
      Chest.add(armor, core);
    }

    [Arm_L, Arm_R].forEach((arm, idx) => {
      if (!arm) return;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.48, 6), this.materials.gold);
      spike.position.set(idx === 0 ? -0.2 : 0.2, 0.14, 0);
      spike.rotation.z = idx === 0 ? 0.65 : -0.65;
      arm.add(spike);
    });

    if (Head) {
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 6, 12), this.materials.gold);
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 0.42;
      Head.add(crown);
    }

    // Boss signature weapon or wings
    if (bossId === 'varuna_guardian' && Hand_R) {
      const trident = this.buildTrishulaHalo();
      trident.scale.setScalar(0.65);
      trident.position.set(0, 0.35, 0.32);
      trident.rotation.x = Math.PI * 0.42;
      Hand_R.add(trident);
    } else if ((bossId === 'vayu_guardian' || isMahasura) && Chest) {
      const wingMat = new THREE.MeshStandardMaterial({
        color: isMahasura ? '#4c0519' : '#7c3aed',
        emissive: accent,
        emissiveIntensity: 0.45,
        side: THREE.DoubleSide,
      });
      const wings = [];
      [-1, 1].forEach((side) => {
        const w = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.42, 0.06), wingMat);
        w.position.set(side * 0.85, 0.32, -0.26);
        w.rotation.z = side * 0.3;
        w.rotation.y = side * 0.3;
        Chest.add(w);
        wings.push(w);
      });
      rig.wings = wings;
    }

    if (Hand_R && bossId !== 'varuna_guardian') {
      const weaponId = (bossId === 'kumbha_rakshasa' || bossId === 'vanguard_captain') ? 'vajra_gada' : 'khadga';
      const wMesh = this.buildMythicWeapon(weaponId);
      wMesh.scale.setScalar(1.25);
      wMesh.position.set(0, 0.15, 0.25);
      wMesh.rotation.x = Math.PI * 0.42;
      Hand_R.add(wMesh);
    }

    if (isMahasura && Chest && Hand_L) {
      // Extra demonic secondary arms + floating dark Chakra behind Mahasura
      [-1, 1].forEach((side) => {
        const extraArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.48, 4, 8), this.materials.obsidian);
        extraArm.position.set(side * 0.56, 0.08, -0.14);
        extraArm.rotation.z = side * 0.9;
        const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), accentMat);
        orb.position.set(0, -0.34, 0.12);
        extraArm.add(orb);
        Chest.add(extraArm);
      });
      const offBlade = this.buildMythicWeapon('nagastra');
      offBlade.scale.setScalar(1.35);
      offBlade.position.set(0, 0.15, 0.22);
      offBlade.rotation.x = Math.PI * 0.42;
      Hand_L.add(offBlade);
    }

    return rig;
  }

  buildFloatingBridge(x, y, z, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.45, 11.5), this.materials.skyStone);
    deck.receiveShadow = true;
    deck.castShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.16, 11.6), this.materials.gold);
    trim.position.y = -0.18;
    g.add(deck, trim);
    [-1.7, 1.7].forEach((rx) => {
      [-4.2, 0, 4.2].forEach((rz) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.5, 6), this.materials.gold);
        post.position.set(rx, 0.85, rz);
        const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: '#a78bfa' }));
        cap.position.set(rx, 1.7, rz);
        g.add(post, cap);
      });
    });

    this.loadStructureGLB('floating_bridge', g, { targetHeight: 2.2 });
    return g;
  }

  buildSignpost(x, y, z, rotY = 0, accentHex = '#facc15') {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 0.38, 6), this.materials.sandstone);
    plinth.position.y = 0.19;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.55, 6), this.materials.timber);
    post.position.y = 1.4;
    post.castShadow = true;
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.44, 0.14), this.materials.timber);
    board.position.set(0.32, 2.28, 0);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 4), new THREE.MeshBasicMaterial({ color: accentHex }));
    tip.rotation.z = -Math.PI / 2;
    tip.position.set(1.22, 2.28, 0);
    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial({ color: accentHex }));
    lantern.position.set(0, 2.82, 0);
    g.add(plinth, post, board, tip, lantern);

    this.loadStructureGLB('signpost', g, { targetHeight: 2.8 });
    return g;
  }
}
