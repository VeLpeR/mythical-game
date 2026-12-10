import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { CSM } from 'three/addons/csm/CSM.js';
import { WFCGenerator, WFC_TILES } from './WFCGenerator.js';
import { ProceduralTextures } from '../../assets/textures/ProceduralTextures.js';
import { MythicShaders } from '../../assets/shaders/MythicShaders.js';

export const REGIONS = [
  { id: 'gurukul', name: 'Gurukul Village', x: 0, z: 32, radius: 36, color: '#4ade80' },
  { id: 'naga_cavern', name: 'Naga Cavern', x: -132, z: 102, radius: 26, color: '#10b981' },
  { id: 'dandaka', name: 'Dandaka Forest', x: -88, z: 72, radius: 54, color: '#22c55e' },
  { id: 'agni', name: "Agni's Volcanic Ridge", x: -98, z: -82, radius: 56, color: '#f97316' },
  { id: 'varuna', name: "Varuna's Sunken Temple", x: 96, z: 68, radius: 56, color: '#38bdf8' },
  { id: 'vayu', name: "Vayu's Floating Cliffs", x: 98, z: -82, radius: 56, color: '#a78bfa' },
  { id: 'citadel', name: 'Asura Citadel (Patala-Durga)', x: 0, z: -140, radius: 46, color: '#ef4444' },
];

export class WorldBuilder {
  constructor(scene, physics, assets, camera = null) {
    this.scene = scene;
    this.physics = physics;
    this.assets = assets;
    this.camera = camera;
    this.csm = null;
    this.gridSize = 76;
    this.tileSize = 5; // 76 * 5 = 380x380 world (-190 to +190)
    this.wfcGrid = null;
    this.fogGrid = new Uint8Array(this.gridSize * this.gridSize);

    // Day-Night Cycle (0..1, starts at dawn 0.25)
    this.timeOfDay = 0.25;
    this.dayDurationSeconds = 180;

    this.sunLight = null;
    this.hemiLight = null;
    this.waterMat = MythicShaders.createWaterMaterial();
    this.lavaMat = MythicShaders.createLavaMaterial();
    this.mandalaTex = ProceduralTextures.createMandalaTexture('#f4c152');
    this.stoneTex = ProceduralTextures.createTempleStoneTexture();
    this.obsidianTex = ProceduralTextures.createTempleStoneTexture('#2a2233', '#15101d');

    this.animatedProps = [];
    this.occluders = [];
    this.fireLights = [];
    this._pooledFireLights = [];
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight('#ff9e2c', 0, 16, 1.6);
      this.scene.add(pl);
      this._pooledFireLights.push(pl);
    }
    this.elevationZones = [];
    this.grassUniforms = { uWindTime: { value: 0 } };
    this.sky = null;
    this.clouds = [];
    this.barriers = new Map();
    this.wfcValidated = false;
  }

  build() {
    this._setupLighting();
    this._generateWFCMap();
    this._buildTerrainMesh();
    this._buildLandmarksAndProps();
    this._buildInstancedFoliageAndWalkways();
    this._buildHorizonAndClouds();
    this.physics.setHeightSampler((x, z) => this.sampleHeight(x, z));
  }

  _setupLighting() {
    this.sky = new Sky();
    this.sky.scale.setScalar(1200);
    const skyUniforms = this.sky.material.uniforms;
    skyUniforms.turbidity.value = 6.5;
    skyUniforms.rayleigh.value = 2.1;
    skyUniforms.mieCoefficient.value = 0.005;
    skyUniforms.mieDirectionalG.value = 0.82;
    this.scene.add(this.sky);

    this.hemiLight = new THREE.HemisphereLight('#fde68a', '#241e38', 0.82);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff1d0', 1.65);
    this.sunLight.position.set(55, 80, 45);
    if (this.camera) {
      this.csm = new CSM({
        maxFar: 125,
        cascades: 2,
        mode: 'practical',
        parent: this.scene,
        shadowMapSize: 1024,
        lightDirection: new THREE.Vector3(-0.55, -0.82, -0.45).normalize(),
        lightIntensity: 1.55,
        shadowBias: -0.0003,
        camera: this.camera,
      });
      this.csm.fade = true;
    } else {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.camera.near = 5;
      this.sunLight.shadow.camera.far = 320;
      const d = 140;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.scene.add(this.sunLight);
    }

    this.scene.fog = new THREE.FogExp2('#1d182d', 0.0046);
  }

  setupCSMSafe(mat) {
    if (!this.csm || !mat) return;
    if (Array.isArray(mat)) {
      mat.forEach((m) => this.setupCSMSafe(m));
      return;
    }
    if (!mat.isMeshStandardMaterial && !mat.isMeshPhysicalMaterial) return;
    if (mat.userData?._csmApplied) return;
    mat.userData = mat.userData || {};
    mat.userData._csmApplied = true;

    const prevCompile = mat.onBeforeCompile;
    this.csm.setupMaterial(mat);
    const csmCompile = mat.onBeforeCompile;
    if (prevCompile && csmCompile) {
      mat.onBeforeCompile = (shader, renderer) => {
        prevCompile.call(mat, shader, renderer);
        csmCompile.call(mat, shader, renderer);
      };
    }
  }

  applyCSMToScene() {
    if (!this.csm) return;
    this.scene.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        this.setupCSMSafe(obj.material);
      }
    });
  }

  setShadowsEnabled(enabled) {
    const on = Boolean(enabled);
    if (this.csm) {
      this.csm.lights.forEach((l) => {
        l.castShadow = on;
      });
    } else if (this.sunLight) {
      this.sunLight.castShadow = on;
    }
  }

  _worldToGrid(wx, wz) {
    const half = (this.gridSize * this.tileSize) / 2;
    return {
      gx: Math.min(this.gridSize - 1, Math.max(0, Math.floor((wx + half) / this.tileSize))),
      gz: Math.min(this.gridSize - 1, Math.max(0, Math.floor((wz + half) / this.tileSize))),
    };
  }

  _generateWFCMap() {
    const startCell = this._worldToGrid(0, 32);
    const criticalCoords = [
      // 5 Agni-Kund Shrines
      [0, 22], [-74, 54], [-78, -62], [68, 52], [74, -60],
      // Side-quest items & landmarks
      [-56, -42], [-114, -64], [32, -46], // Meteorite ores
      [-82, 82], [-98, 74], [-90, 58],    // Corrupted totems
      [56, 12], [98, -94], [-132, 102],   // Sun mirrors, Mantra pillars, Naga cavern
      // Regional Guardians & Patala-Durga Citadel
      [-98, -82], [96, 68], [98, -82], [0, -142],
    ];
    const targetCells = criticalCoords.map(([x, z]) => this._worldToGrid(x, z));
    const blocked = new Set([WFC_TILES.LAVA]);

    const preSeedFn = (gx, gz) => {
      const wx = (gx - this.gridSize / 2 + 0.5) * this.tileSize;
      const wz = (gz - this.gridSize / 2 + 0.5) * this.tileSize;

      for (const tc of targetCells) {
        if (Math.abs(gx - tc.gx) <= 1 && Math.abs(gz - tc.gz) <= 1) {
          return [WFC_TILES.PATH, WFC_TILES.MEADOW, WFC_TILES.ASH_ROCK];
        }
      }
      // Cross-realm pilgrim roads connecting all biomes
      if (Math.abs(wx) < 6 || Math.abs(wz - 32) < 5 || Math.abs(wz + 76) < 5) {
        return [WFC_TILES.PATH, WFC_TILES.MEADOW];
      }
      // Gurukul Village center
      if (Math.hypot(wx, wz - 32) < 32) {
        return [WFC_TILES.MEADOW, WFC_TILES.PATH];
      }
      // Agni Volcanic Ridge (NW)
      if (wx < -38 && wz < -24) {
        return [WFC_TILES.ASH_ROCK, WFC_TILES.LAVA, WFC_TILES.PATH];
      }
      // Varuna Sunken Temple (SE)
      if (wx > 35 && wz > 14) {
        return [WFC_TILES.WATER_EDGE, WFC_TILES.WATER, WFC_TILES.PATH];
      }
      // Vayu Floating Cliffs (NE)
      if (wx > 38 && wz < -24) {
        return [WFC_TILES.SKY_STONE, WFC_TILES.PATH, WFC_TILES.MEADOW];
      }
      // Asura Citadel (N)
      if (Math.abs(wx) < 38 && wz < -98) {
        return [WFC_TILES.CITADEL, WFC_TILES.ASH_ROCK, WFC_TILES.PATH];
      }
      // Dandaka Forest (SW)
      if (wx < -28 && wz > 18) {
        return [WFC_TILES.MEADOW, WFC_TILES.GROVE, WFC_TILES.PATH];
      }
      return [WFC_TILES.MEADOW, WFC_TILES.GROVE, WFC_TILES.PATH];
    };

    let validation = { valid: false, unreachable: [] };
    for (let attempt = 0; attempt < 8; attempt++) {
      const wfc = new WFCGenerator(this.gridSize, this.gridSize, 786108 + attempt * 101);
      this.wfcGrid = wfc.generate(preSeedFn);
      validation = WFCGenerator.validateConnectivity(this.wfcGrid, startCell, targetCells, blocked);
      if (validation.valid) break;
    }

    if (!validation.valid) {
      for (const t of validation.unreachable) {
        let cx = startCell.gx;
        let cz = startCell.gz;
        while (cx !== t.gx || cz !== t.gz) {
          this.wfcGrid[cz][cx] = WFC_TILES.PATH;
          if (cx !== t.gx) cx += Math.sign(t.gx - cx);
          else if (cz !== t.gz) cz += Math.sign(t.gz - cz);
        }
        this.wfcGrid[t.gz][t.gx] = WFC_TILES.PATH;
      }
    }
    this.wfcValidated = true;
  }

  sampleTerrainHeight(x, z) {
    let h = 0;
    const distVayu = Math.hypot(x - 98, z + 82);
    if (distVayu < 50) {
      h += Math.max(0, (50 - distVayu) / 50) * 4.0;
    }
    const distAgni = Math.hypot(x + 98, z + 82);
    if (distAgni < 50) {
      h += Math.sin(x * 0.09) * Math.cos(z * 0.09) * 0.85 + 0.7;
    }
    const distVaruna = Math.hypot(x - 96, z - 68);
    if (distVaruna < 40) {
      h -= Math.max(0, (40 - distVaruna) / 40) * 0.65;
    }
    return h;
  }

  sampleHeight(x, z) {
    let h = this.sampleTerrainHeight(x, z);
    for (let i = 0; i < this.elevationZones.length; i++) {
      const zZone = this.elevationZones[i];
      if (zZone.kind === 'circle') {
        if (Math.hypot(x - zZone.x, z - zZone.z) <= zZone.radius) {
          h = Math.max(h, zZone.topY);
        }
      } else {
        const dx = x - zZone.x;
        const dz = z - zZone.z;
        const lx = dx * zZone.cos + dz * zZone.sin;
        const lz = -dx * zZone.sin + dz * zZone.cos;
        if (Math.abs(lx) <= zZone.halfW && Math.abs(lz) <= zZone.halfD) {
          h = Math.max(h, zZone.topY);
        }
      }
    }
    return h;
  }

  _registerBridgeDeck(x, y, z, rotY, halfW = 1.9, halfD = 5.75) {
    this.elevationZones.push({
      kind: 'box',
      x,
      z,
      halfW,
      halfD,
      cos: Math.cos(-rotY),
      sin: Math.sin(-rotY),
      topY: y + 0.24,
    });
  }

  _getTileColor(tile) {
    switch (tile) {
      case WFC_TILES.MEADOW: return new THREE.Color('#47693b');
      case WFC_TILES.GROVE: return new THREE.Color('#2f4f2b');
      case WFC_TILES.PATH: return new THREE.Color('#a0845c');
      case WFC_TILES.WATER_EDGE: return new THREE.Color('#4a7c7a');
      case WFC_TILES.WATER: return new THREE.Color('#1d4e68');
      case WFC_TILES.ASH_ROCK: return new THREE.Color('#3b2d2b');
      case WFC_TILES.LAVA: return new THREE.Color('#7c2d12');
      case WFC_TILES.SKY_STONE: return new THREE.Color('#706b8e');
      case WFC_TILES.CITADEL: return new THREE.Color('#272030');
      default: return new THREE.Color('#47693b');
    }
  }

  _buildTerrainMesh() {
    const size = this.gridSize * this.tileSize;
    const segs = 96;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const y = this.sampleHeight(wx, wz);
      pos.setY(i, y);

      const gx = Math.min(this.gridSize - 1, Math.max(0, Math.floor((wx + size / 2) / this.tileSize)));
      const gz = Math.min(this.gridSize - 1, Math.max(0, Math.floor((wz + size / 2) / this.tileSize)));
      const tile = this.wfcGrid[gz][gx];
      const c = this._getTileColor(tile);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const pbrTerrain = ProceduralTextures.createTerrainPBRMaps();
    pbrTerrain.map.repeat.set(42, 42);
    pbrTerrain.normalMap.repeat.set(42, 42);
    pbrTerrain.roughnessMap.repeat.set(42, 42);

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: pbrTerrain.map,
      normalMap: pbrTerrain.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: pbrTerrain.roughnessMap,
      roughness: 0.9,
      metalness: 0.04,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNormal;\n' +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );
      shader.fragmentShader =
        'varying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNormal;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float slopeAmt = clamp(1.0 - vTerrainWorldNormal.y, 0.0, 1.0);
           vec3 cliffTint = vec3(0.26, 0.24, 0.29);
           diffuseColor.rgb = mix(diffuseColor.rgb, cliffTint, smoothstep(0.08, 0.35, slopeAmt));
           float lowMist = clamp(1.0 - (vTerrainWorldPos.y + 0.5) * 0.45, 0.0, 1.0);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.88 + vec3(0.04, 0.06, 0.09), lowMist * 0.35);`
        );
    };

    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    // Varuna Sunken Temple shader water plane + Deep Current Hazard Visuals
    const waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(92, 92, 32, 32), this.waterMat);
    waterPlane.rotation.x = -Math.PI / 2;
    waterPlane.position.set(96, -0.22, 68);
    this.scene.add(waterPlane);

    [
      [114, 86, 11, 'varuna_whirlpool'],
      [78, 86, 8.5, 'varuna_undertow'],
    ].forEach(([wx, wz, rad, hid]) => {
      this.physics.addHazard(wx, wz, rad, 'water', 10, hid);
      const vortex = new THREE.Mesh(
        new THREE.RingGeometry(rad * 0.35, rad * 0.95, 24),
        new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.45, side: THREE.DoubleSide })
      );
      vortex.rotation.x = -Math.PI / 2;
      vortex.position.set(wx, -0.1, wz);
      this.scene.add(vortex);
      this.animatedProps.push({ mesh: vortex, baseY: -0.1, phase: wx, spinOnly: true });
    });

    // Agni Volcanic Ridge shader lava pools
    const lavaOffsets = [
      [-108, -92, 16],
      [-84, -66, 11],
      [-120, -72, 10],
    ];
    lavaOffsets.forEach(([lx, lz, rad]) => {
      const lavaMesh = new THREE.Mesh(new THREE.CircleGeometry(rad, 24), this.lavaMat);
      lavaMesh.rotation.x = -Math.PI / 2;
      lavaMesh.position.set(lx, this.sampleHeight(lx, lz) + 0.08, lz);
      this.scene.add(lavaMesh);
      this.physics.addHazard(lx, lz, rad * 0.85, 'fire', 15, `lava_${lx}`);
    });
  }

  _buildLandmarksAndProps() {
    // 1. Gurukul Village Huts, Campfire & Torana Gate
    this._createGurukulHut(-14, 24);
    this._createGurukulHut(14, 24);
    this._createGurukulHut(-16, 40);
    this._createCampfire(5.5, 30.5);
    this._createTempleArch(0, 12, '#d4a359');

    // Regional Signposts & Pilgrim Road Brazier Waystones at major crossroads
    [
      [5, 6, 0, '#facc15'],
      [-34, 32, -0.5, '#22c55e'],
      [34, 32, 0.5, '#38bdf8'],
      [-36, -42, 0.7, '#f97316'],
      [36, -42, -0.7, '#a78bfa'],
      [4, -84, 0, '#ef4444'],
      [-108, 86, -0.6, '#10b981'],
    ].forEach(([sx, sz, rot, col]) => {
      const sign = this.assets.buildSignpost(sx, this.sampleHeight(sx, sz), sz, rot, col);
      this.scene.add(sign);
      this.physics.addCircleCollider(sx, sz, 0.55);
    });

    [
      [0, -28, '#facc15'], [0, -64, '#ef4444'], [0, -96, '#ef4444'],
      [-26, 32, '#4ade80'], [-52, 48, '#22c55e'],
      [26, 32, '#38bdf8'], [52, 46, '#38bdf8'],
      [-30, -22, '#f97316'], [-56, -46, '#f97316'],
      [30, -22, '#a78bfa'], [56, -46, '#a78bfa'],
    ].forEach(([bx, bz, col]) => this._createWaystoneBrazier(bx, bz, col));

    // 2. Dandaka Forest Trees from WFC Grove cells (Instanced for GPU efficiency)
    const treePositions = [];
    for (let gz = 2; gz < this.gridSize - 2; gz += 2) {
      for (let gx = 2; gx < this.gridSize - 2; gx += 2) {
        if (this.wfcGrid[gz][gx] === WFC_TILES.GROVE && treePositions.length < 145) {
          const wx = (gx - this.gridSize / 2 + 0.5) * this.tileSize;
          const wz = (gz - this.gridSize / 2 + 0.5) * this.tileSize;
          if (Math.hypot(wx, wz - 32) > 28 && Math.hypot(wx + 88, wz - 72) > 14) {
            treePositions.push([wx, wz]);
          }
        }
      }
    }
    this._buildInstancedTrees(treePositions);

    // 3. Varuna Sunken Temple Mossy Colonnades, Stone Causeway Bridges & Gopuram
    this._createTemplePlatform(96, 68, 17, '#7c9eb2');
    [
      [74, 58, Math.PI * 0.35],
      [83, 63, Math.PI * 0.35],
    ].forEach(([bx, bz, brot]) => {
      const deckY = Math.max(-0.05, this.sampleTerrainHeight(bx, bz));
      const causeway = this.assets.buildFloatingBridge(bx, deckY, bz, brot);
      this.scene.add(causeway);
      this._registerBridgeDeck(bx, deckY, bz, brot);
    });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const px = 96 + Math.cos(a) * 20;
      const pz = 68 + Math.sin(a) * 20;
      const col = this.assets.buildMossyColonnadePillar(px, this.sampleHeight(px, pz), pz, 6.0);
      this.scene.add(col);
      this.physics.addCircleCollider(px, pz, 1.1);
    }
    const varunaGopuram = this.assets.buildTempleGopuram(96, this.sampleHeight(96, 90), 90, false);
    this.scene.add(varunaGopuram);
    this.physics.addCircleCollider(96, 90, 2.8);

    // 4. Vayu Floating Cliffs Monoliths, Floating Bridges & Sanctum
    this._createTemplePlatform(98, -82, 17, '#9b91b8');
    [
      [74, -68, Math.PI * 0.25],
      [83, -75, Math.PI * 0.25],
    ].forEach(([bx, bz, brot]) => {
      const deckY = this.sampleTerrainHeight(bx, bz) + 0.2;
      const bridge = this.assets.buildFloatingBridge(bx, deckY, bz, brot);
      this.scene.add(bridge);
      this._registerBridgeDeck(bx, deckY, bz, brot);
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const fx = 98 + Math.cos(a) * 22;
      const fz = -82 + Math.sin(a) * 22;
      this._createFloatingCrystal(fx, fz, '#a78bfa');
    }

    // 5. Agni Volcanic Ridge Obsidian Monoliths & Basalt Bridge
    const agniDeckY = this.sampleTerrainHeight(-82, -74) + 0.15;
    const agniBridge = this.assets.buildFloatingBridge(-82, agniDeckY, -74, Math.PI * 0.25);
    this.scene.add(agniBridge);
    this._registerBridgeDeck(-82, agniDeckY, -74, Math.PI * 0.25);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const ox = -98 + Math.cos(a) * 24;
      const oz = -82 + Math.sin(a) * 24;
      const mono = this.assets.buildObsidianMonolith(ox, this.sampleHeight(ox, oz), oz);
      this.scene.add(mono);
      this.physics.addCircleCollider(ox, oz, 2.0);
    }

    // 6. Asura Citadel Obsidian Gopuram & Fortress
    this._createTemplePlatform(0, -142, 24, '#2c2235', true);
    const citadelGopuram = this.assets.buildTempleGopuram(0, this.sampleHeight(0, -166), -166, true);
    this.scene.add(citadelGopuram);
    this.physics.addCircleCollider(0, -166, 3.0);
    this._createPillar(-11, -118, 8, '#3a2238');
    this._createPillar(11, -118, 8, '#3a2238');
    this._createTempleArch(0, -118, '#991b1b');

    // 7. Naga Cavern Entrance (South-West deep forest)
    this._createCavernEntrance(-132, 102);

    // 8. Elemental Barriers & Toxic Mist Pockets
    this.createBarrier('ice_barrier_agni', -72, -68, 4.5, 'ice', '#7dd3fc');
    this.createBarrier('fire_barrier_varuna', 74, 58, 4.5, 'fire', '#fb923c');
    this.createPoisonMist('poison_vayu', 84, -68, 8.5);
    this.createPoisonMist('poison_naga', -124, 98, 9.0);
    this.createPoisonMist('poison_dandaka', -64, 84, 7.0);
  }

  _createGurukulHut(x, z) {
    const y = this.sampleHeight(x, z);
    const group = this.assets.buildGurukulHut(x, y, z);
    this.scene.add(group);
    this.occluders.push(group);
    this.physics.addCircleCollider(x, z, 3.2);

    this.fireLights.push({
      x: x + 0.95,
      y: y + 1.55,
      z: z + 3.0,
      color: new THREE.Color('#ff9e2c'),
      baseIntensity: 1.8,
      distance: 12,
      phase: x * 0.7 + z,
    });
  }

  _createCampfire(x, z) {
    const y = this.sampleHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), this.assets.materials.sandstone);
      stone.position.set(Math.cos(a) * 0.72, 0.14, Math.sin(a) * 0.72);
      g.add(stone);
    }
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.38, 0.95, 6),
      new THREE.MeshBasicMaterial({ color: '#ff8c24' })
    );
    flame.position.y = 0.52;
    g.add(flame);

    this.scene.add(g);
    this.fireLights.push({
      x,
      y: y + 1.2,
      z,
      color: new THREE.Color('#ff7b1c'),
      flame,
      baseIntensity: 3.2,
      distance: 18,
      phase: 1.3,
    });
    this.physics.addCircleCollider(x, z, 0.85);
  }

  _buildInstancedFoliageAndWalkways() {
    const dummy = new THREE.Object3D();

    const grassGeo = new THREE.ConeGeometry(0.14, 0.72, 4);
    grassGeo.translate(0, 0.36, 0);
    const applyWindShader = (mat, amp = 0.14) => {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uWindTime = this.grassUniforms.uWindTime;
        shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float sway = sin(uWindTime * 2.4 + position.x * 0.8 + instanceMatrix[3][0] * 0.35 + instanceMatrix[3][2] * 0.35) * ${amp.toFixed(2)};
           transformed.x += sway * clamp(position.y, 0.0, 1.0);`
        );
      };
      mat.needsUpdate = true;
    };
    const grassMat = new THREE.MeshStandardMaterial({ color: '#4d7c3f', roughness: 0.88 });
    applyWindShader(grassMat, 0.16);

    const grassCount = 950;
    const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
    grassMesh.receiveShadow = true;

    const flowerGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#92400e', emissiveIntensity: 0.25, roughness: 0.65 });
    const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, 200);

    const fernMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.35, 0.75, 5), new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.85 }), 200);
    const boulderMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.1, 0), this.assets.materials.sandstone, 90);
    boulderMesh.castShadow = false;
    boulderMesh.receiveShadow = true;
    const spireMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(1.2, 4.2, 6), this.assets.materials.obsidian, 45);
    spireMesh.castShadow = false;
    const lilyMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 8), new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.75 }), 80);

    const slabGeo = new THREE.CylinderGeometry(0.62, 0.7, 0.1, 7);
    const slabMat = this.assets.materials.sandstone;
    const slabMesh = new THREE.InstancedMesh(slabGeo, slabMat, 520);
    slabMesh.receiveShadow = true;

    const halfWorld = (this.gridSize * this.tileSize) / 2;
    let gIdx = 0;
    let fIdx = 0;
    let sIdx = 0;
    let fernIdx = 0;
    let bldIdx = 0;
    let sprIdx = 0;
    let lilIdx = 0;

    const pathSegments = [
      [0, 38, 0, -118],
      [-12, 25, 0, 24],
      [12, 25, 0, 24],
      [-14, 39, -70, 56],
      [14, 32, 70, 54],
      [-12, 10, -76, -64],
      [12, 10, 74, -64],
      [-74, 58, -126, 98],
    ];
    for (const [x1, z1, x2, z2] of pathSegments) {
      const steps = Math.max(14, Math.min(48, Math.round(Math.hypot(x2 - x1, z2 - z1) / 3.2)));
      for (let i = 0; i <= steps && sIdx < 520; i++) {
        const t = i / steps;
        const wx = x1 + (x2 - x1) * t + (Math.random() - 0.5) * 0.45;
        const wz = z1 + (z2 - z1) * t + (Math.random() - 0.5) * 0.45;
        dummy.position.set(wx, this.sampleHeight(wx, wz) + 0.03, wz);
        dummy.rotation.set(0, Math.random() * Math.PI, 0);
        dummy.scale.set(0.85 + Math.random() * 0.4, 1, 0.75 + Math.random() * 0.35);
        dummy.updateMatrix();
        slabMesh.setMatrixAt(sIdx++, dummy.matrix);
      }
    }

    for (let attempt = 0; attempt < 12000 && (gIdx < grassCount || fIdx < 200 || fernIdx < 200 || bldIdx < 90 || sprIdx < 45 || lilIdx < 80); attempt++) {
      const wx = (Math.random() - 0.5) * 345;
      const wz = (Math.random() - 0.5) * 345;
      const gx = Math.min(this.gridSize - 1, Math.max(0, Math.floor((wx + halfWorld) / this.tileSize)));
      const gz = Math.min(this.gridSize - 1, Math.max(0, Math.floor((wz + halfWorld) / this.tileSize)));
      const tile = this.wfcGrid[gz][gx];
      const y = this.sampleHeight(wx, wz);

      if ((tile === WFC_TILES.MEADOW || tile === WFC_TILES.GROVE) && gIdx < grassCount) {
        dummy.position.set(wx, y, wz);
        dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
        const sc = 0.9 + Math.random() * 0.9;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        grassMesh.setMatrixAt(gIdx++, dummy.matrix);
      } else if ((tile === WFC_TILES.GROVE || tile === WFC_TILES.WATER_EDGE) && fernIdx < 200) {
        dummy.position.set(wx, y, wz);
        dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
        const sc = 0.95 + Math.random() * 0.8;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        fernMesh.setMatrixAt(fernIdx++, dummy.matrix);
      } else if ((tile === WFC_TILES.MEADOW || tile === WFC_TILES.WATER_EDGE) && fIdx < 200) {
        dummy.position.set(wx, y + 0.04, wz);
        dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
        dummy.scale.setScalar(0.95 + Math.random() * 0.65);
        dummy.updateMatrix();
        flowerMesh.setMatrixAt(fIdx++, dummy.matrix);
      } else if ((tile === WFC_TILES.WATER || tile === WFC_TILES.WATER_EDGE) && y < 0.05 && lilIdx < 80) {
        dummy.position.set(wx, -0.14, wz);
        dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
        dummy.scale.setScalar(1.0 + Math.random() * 0.9);
        dummy.updateMatrix();
        lilyMesh.setMatrixAt(lilIdx++, dummy.matrix);
      } else if ((tile === WFC_TILES.MOUNTAIN || tile === WFC_TILES.VOLCANIC || tile === WFC_TILES.GROVE) && bldIdx < 90 && Math.hypot(wx, wz - 32) > 28) {
        dummy.position.set(wx, y - 0.15, wz);
        dummy.rotation.set((Math.random() - 0.5) * 0.25, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.25);
        const sc = 0.9 + Math.random() * 1.1;
        dummy.scale.set(sc, sc * 0.85, sc);
        dummy.updateMatrix();
        boulderMesh.setMatrixAt(bldIdx++, dummy.matrix);
      } else if ((tile === WFC_TILES.VOLCANIC || tile === WFC_TILES.MOUNTAIN) && sprIdx < 45) {
        dummy.position.set(wx, y - 0.2, wz);
        dummy.rotation.set((Math.random() - 0.5) * 0.2, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.2);
        const sc = 0.85 + Math.random() * 0.9;
        dummy.scale.set(sc, sc * (0.9 + Math.random() * 0.5), sc);
        dummy.updateMatrix();
        spireMesh.setMatrixAt(sprIdx++, dummy.matrix);
      } else if (tile === WFC_TILES.PATH && sIdx < 520) {
        dummy.position.set(wx, y + 0.02, wz);
        dummy.rotation.set(0, Math.random() * Math.PI, 0);
        dummy.scale.set(0.45 + Math.random() * 0.4, 0.8, 0.45 + Math.random() * 0.4);
        dummy.updateMatrix();
        slabMesh.setMatrixAt(sIdx++, dummy.matrix);
      }
    }

    grassMesh.count = gIdx;
    flowerMesh.count = fIdx;
    fernMesh.count = fernIdx;
    boulderMesh.count = bldIdx;
    spireMesh.count = sprIdx;
    lilyMesh.count = lilIdx;
    slabMesh.count = sIdx;
    [grassMesh, flowerMesh, fernMesh, boulderMesh, spireMesh, lilyMesh, slabMesh].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
    });

    this.scene.add(grassMesh, flowerMesh, fernMesh, boulderMesh, spireMesh, lilyMesh, slabMesh);

    // Swap primitive foliage/rocks with real sculpted 3D GLB templates in 1 draw call each
    const swapGLB = (slug, targetMesh, targetHeight, windAmp = 0) => {
      this.assets.loadInstancedTemplates(slug, { targetHeight }).then((tpls) => {
        if (!tpls || !tpls.length) return;
        targetMesh.geometry = tpls[0].geometry;
        const mat = tpls[0].material.clone();
        if (windAmp > 0) applyWindShader(mat, windAmp);
        targetMesh.material = mat;
      });
    };
    swapGLB('grass_tuft', grassMesh, 0.68, 0.14);
    swapGLB('wildflower', flowerMesh, 0.55, 0.08);
    swapGLB('fern_plant', fernMesh, 0.9, 0.12);
    swapGLB('boulder', boulderMesh, 2.2, 0);
    swapGLB('rock_spire', spireMesh, 4.6, 0);
    swapGLB('lily_pad', lilyMesh, 0.16, 0);
  }

  _createTempleArch(x, z, color) {
    const y = this.sampleHeight(x, z);
    const gate = this.assets.buildToranaGate(x, y, z, color);
    this.scene.add(gate);
    this.occluders.push(gate);
    this.physics.addCircleCollider(x - 4.5, z, 1.2);
    this.physics.addCircleCollider(x + 4.5, z, 1.2);
  }

  _createWaystoneBrazier(x, z, colorHex = '#fbbf24') {
    const y = this.sampleHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.62, 1.1, 6), this.assets.materials.sandstone);
    plinth.position.y = 0.55;
    plinth.castShadow = true;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.3, 0.35, 6), this.assets.materials.gold);
    bowl.position.y = 1.25;
    const flame = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.26, 0),
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
    flame.position.y = 1.6;
    g.add(plinth, bowl, flame);

    this.scene.add(g);
    this.fireLights.push({
      x,
      y: y + 1.85,
      z,
      color: new THREE.Color(colorHex),
      flame,
      baseIntensity: 1.35,
      distance: 11,
      phase: x * 0.4 + z * 0.2,
    });
    this.physics.addCircleCollider(x, z, 0.65);
  }

  _buildInstancedTrees(positions) {
    if (!positions.length) return;
    const count = positions.length;
    const dummy = new THREE.Object3D();

    const rootMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.55, 0.95, 0.7, 7), this.assets.materials.timber, count);
    const trunkMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.38, 0.58, 3.4, 7), this.assets.materials.timber, count);
    const crownLowerMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(2.35, 1),
      new THREE.MeshStandardMaterial({ color: '#226b36', roughness: 0.85 }),
      count
    );
    const crownUpperMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.65, 1),
      new THREE.MeshStandardMaterial({ color: '#2e8544', roughness: 0.84 }),
      count
    );
    trunkMesh.castShadow = true;
    crownLowerMesh.castShadow = true;
    crownUpperMesh.castShadow = false;

    for (let i = 0; i < count; i++) {
      const [x, z] = positions[i];
      const y = this.sampleTerrainHeight(x, z);

      dummy.position.set(x, y + 0.35, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rootMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, y + 1.7, z);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, y + 3.7, z);
      dummy.scale.set(1.15, 0.78, 1.15);
      dummy.updateMatrix();
      crownLowerMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x + 0.25, y + 4.9, z - 0.15);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      crownUpperMesh.setMatrixAt(i, dummy.matrix);

      this.physics.addCircleCollider(x, z, 0.95);
    }

    rootMesh.instanceMatrix.needsUpdate = true;
    trunkMesh.instanceMatrix.needsUpdate = true;
    crownLowerMesh.instanceMatrix.needsUpdate = true;
    crownUpperMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(rootMesh, trunkMesh, crownLowerMesh, crownUpperMesh);

    // Swap fallback sphere-trees cleanly with sculpted 3D tree_oak.glb (1 draw call total!)
    this.assets.loadInstancedTemplates('tree_oak', { targetHeight: 7.4 }).then((tpls) => {
      if (!tpls || !tpls.length) return;
      const treeInst = new THREE.InstancedMesh(tpls[0].geometry, tpls[0].material, count);
      treeInst.castShadow = true;
      treeInst.receiveShadow = true;
      for (let i = 0; i < count; i++) {
        const [x, z] = positions[i];
        const y = this.sampleTerrainHeight(x, z);
        dummy.position.set(x, y - 0.1, z);
        dummy.rotation.set(0, ((x * 0.37 + z * 0.73) % (Math.PI * 2)), 0);
        const sc = 0.85 + (((i * 7) % 10) * 0.045);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        treeInst.setMatrixAt(i, dummy.matrix);
      }
      treeInst.instanceMatrix.needsUpdate = true;
      this.scene.remove(rootMesh, trunkMesh, crownLowerMesh, crownUpperMesh);
      this.scene.add(treeInst);
    });
  }

  _buildHorizonAndClouds() {
    // Distant Himalayan/Vindhya mountain silhouette ring encircling the realm
    const peakCount = 36;
    const mountainGeo = new THREE.ConeGeometry(34, 46, 5);
    const mountainMat = new THREE.MeshStandardMaterial({
      color: '#2e344d',
      roughness: 0.96,
      metalness: 0.02,
    });
    const mountains = new THREE.InstancedMesh(mountainGeo, mountainMat, peakCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < peakCount; i++) {
      const a = (i / peakCount) * Math.PI * 2;
      const r = 218 + (i % 3) * 18;
      const h = 0.75 + (i % 5) * 0.25;
      dummy.position.set(Math.cos(a) * r, 14 * h, Math.sin(a) * r);
      dummy.rotation.set(0, a + 0.4, 0);
      dummy.scale.set(1.2 + (i % 2) * 0.4, h, 1.1);
      dummy.updateMatrix();
      mountains.setMatrixAt(i, dummy.matrix);
    }
    mountains.instanceMatrix.needsUpdate = true;
    this.scene.add(mountains);

    // High-altitude drifting clouds
    const cloudMat = new THREE.MeshBasicMaterial({
      color: '#f8fafc',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    for (let i = 0; i < 16; i++) {
      const g = new THREE.Group();
      for (let b = 0; b < 3; b++) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(4.5 + b * 1.4, 1), cloudMat);
        puff.position.set((b - 1) * 5.2, b === 1 ? 1.4 : 0, (b % 2) * 2.2);
        puff.scale.set(1.5, 0.55, 1.1);
        g.add(puff);
      }
      g.position.set((Math.random() - 0.5) * 320, 38 + Math.random() * 14, (Math.random() - 0.5) * 320);
      this.scene.add(g);
      this.clouds.push({ mesh: g, speed: 1.4 + Math.random() * 1.6 });
    }
  }

  _createTemplePlatform(x, z, radius, color, obsidian = false) {
    const y = this.sampleTerrainHeight(x, z);
    const mat = new THREE.MeshStandardMaterial({
      color,
      map: obsidian ? this.obsidianTex : this.stoneTex,
      roughness: 0.75,
    });
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 1.2, 0.8, 16), mat);
    plat.position.set(x, y + 0.1, z);
    plat.receiveShadow = true;
    this.scene.add(plat);
    this.elevationZones.push({ kind: 'circle', x, z, radius, topY: y + 0.5 });

    const mandala = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 1.1, radius * 1.1),
      new THREE.MeshBasicMaterial({ map: this.mandalaTex, transparent: true, opacity: 0.45 })
    );
    mandala.rotation.x = -Math.PI / 2;
    mandala.position.set(x, y + 0.52, z);
    this.scene.add(mandala);
  }

  _createPillar(x, z, height, color) {
    const y = this.sampleHeight(x, z);
    const mat = new THREE.MeshStandardMaterial({ color, map: this.stoneTex, roughness: 0.7 });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, height, 8), mat);
    mesh.position.set(x, y + height / 2, z);
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.physics.addCircleCollider(x, z, 1.1);
  }

  _createFloatingCrystal(x, z, color) {
    const y = this.sampleHeight(x, z) + 3.2;
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.15, 0),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.25 })
    );
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.animatedProps.push({ mesh, baseY: y, phase: Math.random() * 6 });
  }

  _createCavernEntrance(x, z) {
    const y = this.sampleHeight(x, z);
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(4.6, 1),
      new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.9 })
    );
    rock.position.set(x, y + 1.9, z - 3.2);
    rock.scale.set(1.65, 1.05, 1.15);
    this.scene.add(rock);

    [-4.2, 4.2].forEach((ox) => {
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(1.0, 4.6, 6),
        new THREE.MeshStandardMaterial({ color: '#064e3b', roughness: 0.65 })
      );
      spire.position.set(x + ox, y + 2.3, z + 0.2);
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.45, 0),
        new THREE.MeshBasicMaterial({ color: '#34d399' })
      );
      crystal.position.set(x + ox, y + 4.9, z + 0.2);
      this.scene.add(spire, crystal);
      this.physics.addCircleCollider(x + ox, z + 0.2, 0.9);
    });

    const portal = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 3.8),
      new THREE.MeshBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.48, side: THREE.DoubleSide })
    );
    portal.position.set(x, y + 1.9, z - 0.5);
    this.scene.add(portal);
  }

  createBarrier(id, x, z, radius, element, color) {
    const y = this.sampleHeight(x, z);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 4.5, 12),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.72,
      })
    );
    mesh.position.set(x, y + 2.2, z);
    this.scene.add(mesh);

    const collider = this.physics.addCircleCollider(x, z, radius, id, 'barrier');
    const hazard = this.physics.addHazard(x, z, radius + 1.0, element, 12, id);
    this.barriers.set(id, { id, x, z, radius, element, mesh, collider, hazard, cleared: false });
  }

  createPoisonMist(id, x, z, radius) {
    const y = this.sampleHeight(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 2.5, 16),
      new THREE.MeshBasicMaterial({
        color: '#22c55e',
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      })
    );
    mesh.position.y = 1.25;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.82, radius, 24),
      new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    group.add(mesh, ring);
    this.scene.add(group);

    const hazard = this.physics.addHazard(x, z, radius, 'poison', 11, id);
    this.barriers.set(id, { id, x, z, radius, element: 'poison', mesh: group, collider: null, hazard, cleared: false });
  }

  clearBarrierByAstra(astraId, x, z, range = 10.5) {
    const counterMap = {
      agneyastra: 'ice',
      varunastra: 'fire',
      vayavyastra: 'poison',
      brahmastra: 'all',
    };
    const targetElement = counterMap[astraId];
    if (!targetElement) return [];

    const clearedNames = [];
    for (const b of this.barriers.values()) {
      if (b.cleared) continue;
      if (targetElement !== 'all' && b.element !== targetElement) continue;
      if (Math.hypot(b.x - x, b.z - z) <= range + b.radius) {
        b.cleared = true;
        b.mesh.visible = false;
        if (b.collider) this.physics.setColliderActive(b.collider, false);
        if (b.hazard) b.hazard.active = false;
        clearedNames.push(b.element);
      }
    }
    return clearedNames;
  }

  revealFogAt(wx, wz, radius = 26) {
    const size = this.gridSize * this.tileSize;
    const cx = Math.floor((wx + size / 2) / this.tileSize);
    const cz = Math.floor((wz + size / 2) / this.tileSize);
    const rTiles = Math.ceil(radius / this.tileSize);
    for (let dz = -rTiles; dz <= rTiles; dz++) {
      for (let dx = -rTiles; dx <= rTiles; dx++) {
        if (dx * dx + dz * dz > rTiles * rTiles) continue;
        const gx = cx + dx;
        const gz = cz + dz;
        if (gx >= 0 && gx < this.gridSize && gz >= 0 && gz < this.gridSize) {
          this.fogGrid[gz * this.gridSize + gx] = 1;
        }
      }
    }
  }

  serializeFog() {
    let hex = '';
    for (let i = 0; i < this.fogGrid.length; i += 4) {
      let nibble = 0;
      for (let b = 0; b < 4 && i + b < this.fogGrid.length; b++) {
        if (this.fogGrid[i + b]) nibble |= (1 << b);
      }
      hex += nibble.toString(16);
    }
    return hex;
  }

  deserializeFog(hex) {
    if (typeof hex !== 'string' || !hex.length) return;
    for (let i = 0; i < hex.length; i++) {
      const nibble = parseInt(hex[i], 16);
      if (Number.isNaN(nibble)) continue;
      const base = i * 4;
      for (let b = 0; b < 4 && base + b < this.fogGrid.length; b++) {
        this.fogGrid[base + b] = (nibble >> b) & 1;
      }
    }
  }

  getCurrentRegion(x, z) {
    for (const r of REGIONS) {
      if (Math.hypot(x - r.x, z - r.z) <= r.radius) return r.name;
    }
    return 'Astral Borderlands';
  }

  isNight() {
    return this.timeOfDay < 0.22 || this.timeOfDay > 0.78;
  }

  isDawn() {
    return this.timeOfDay >= 0.22 && this.timeOfDay <= 0.34;
  }

  getFormattedTime() {
    const totalMinutes = Math.floor(this.timeOfDay * 24 * 60);
    const hrs = Math.floor(totalMinutes / 60) % 24;
    const mins = totalMinutes % 60;
    const pad = (n) => String(n).padStart(2, '0');
    let phase = 'Day';
    let icon = '☀️';
    if (this.isNight()) {
      phase = 'Night (Rakshasas Empowered)';
      icon = '🌙';
    } else if (this.isDawn()) {
      phase = 'Dawn (Shrine Blessing)';
      icon = '🌅';
    } else if (this.timeOfDay > 0.68) {
      phase = 'Dusk';
      icon = '🌇';
    }
    return { text: `${phase} (${pad(hrs)}:${pad(mins)})`, icon };
  }

  registerVirtualLight({ light, x, y, z, color = '#ff8c24', distance = 16 }) {
    this.fireLights.push({
      light,
      x,
      y,
      z,
      color: new THREE.Color(color),
      baseIntensity: light?.intensity ?? 0,
      distance,
      phase: x * 0.3 + z * 0.5,
      isExternal: true,
    });
  }

  update(dt) {
    this.timeOfDay = (this.timeOfDay + dt / this.dayDurationSeconds) % 1.0;

    const now = performance.now() * 0.001;
    this.waterMat.uniforms.uTime.value = now;
    this.lavaMat.uniforms.uTime.value = now;
    this.grassUniforms.uWindTime.value = now;

    // Assign only the 4 closest active virtual lights to the fixed PointLight pool
    const camX = this.camera ? this.camera.position.x : 0;
    const camZ = this.camera ? this.camera.position.z : 40;
    const topLights = [];
    for (let i = 0; i < this.fireLights.length; i++) {
      const f = this.fireLights[i];
      const base = f.isExternal ? (f.light?.intensity ?? 0) : f.baseIntensity;
      if (base <= 0.01) continue;
      const flicker = 0.85 + Math.sin(now * 11 + f.phase) * 0.1 + Math.cos(now * 17 + f.phase * 2) * 0.08;
      if (f.flame) {
        f.flame.scale.set(1, 0.88 + flicker * 0.25, 1);
      }
      const dx = f.x - camX;
      const dz = f.z - camZ;
      const distSq = dx * dx + dz * dz;
      if (distSq > 2600) continue; // > ~51m away: skip point light contribution
      const score = distSq;
      if (topLights.length < 4) {
        topLights.push({ f, intensity: base * flicker, score });
        topLights.sort((a, b) => a.score - b.score);
      } else if (score < topLights[3].score) {
        topLights[3] = { f, intensity: base * flicker, score };
        topLights.sort((a, b) => a.score - b.score);
      }
    }
    for (let i = 0; i < this._pooledFireLights.length; i++) {
      const pl = this._pooledFireLights[i];
      const slot = topLights[i];
      if (slot) {
        pl.position.set(slot.f.x, slot.f.y, slot.f.z);
        pl.color.copy(slot.f.color);
        pl.intensity = slot.intensity;
        pl.distance = slot.f.distance;
      } else {
        pl.intensity = 0;
      }
    }

    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > 190) c.mesh.position.x = -190;
    }

    for (let i = 0; i < this.animatedProps.length; i++) {
      const p = this.animatedProps[i];
      if (p.spinOnly) {
        p.mesh.rotation.z += dt * 1.4;
      } else {
        p.mesh.position.y = p.baseY + Math.sin(now * 2.1 + p.phase) * 0.45;
        p.mesh.rotation.y += dt * 0.8;
      }
    }

    const angle = (this.timeOfDay - 0.25) * Math.PI * 2;
    const sunHeight = Math.sin(angle);
    const sunPos = new THREE.Vector3(Math.cos(angle) * 90, Math.max(14, Math.abs(sunHeight) * 95), 45);
    this.sunLight.position.copy(sunPos);
    this.waterMat.uniforms.uSunDir.value.copy(sunPos).normalize();

    if (this.csm) {
      this.csm.lightDirection.copy(sunPos).negate().normalize();
      this.csm.update();
    }

    if (this.sky) {
      const skySun = new THREE.Vector3(Math.cos(angle), Math.max(-0.08, sunHeight), 0.35).normalize();
      this.sky.material.uniforms.sunPosition.value.copy(skySun);
    }

    const dayFactor = THREE.MathUtils.clamp((sunHeight + 0.25) / 1.1, 0, 1);
    const isNight = sunHeight < -0.05;
    const isGolden = sunHeight >= -0.05 && sunHeight < 0.38;

    let sunCol = '#fff3d6';
    let sunInt = 1.75;
    if (isNight) {
      sunCol = '#82a8ff';
      sunInt = 0.72;
      this.hemiLight.color.set('#4c60a8');
      this.hemiLight.groundColor.set('#1a162b');
      this.hemiLight.intensity = 0.62;
    } else if (isGolden) {
      sunCol = '#ffae63';
      sunInt = 1.45;
      this.hemiLight.color.set('#ffd59e');
      this.hemiLight.groundColor.set('#2b1e33');
      this.hemiLight.intensity = 0.78;
    } else {
      this.hemiLight.color.set('#dbeafe');
      this.hemiLight.groundColor.set('#2a2438');
      this.hemiLight.intensity = 0.85;
    }
    this.sunLight.color.set(sunCol);
    this.sunLight.intensity = sunInt;
    if (this.csm) {
      this.csm.lights.forEach((l) => {
        l.color.set(sunCol);
        l.intensity = sunInt;
      });
    }

    const nightFog = new THREE.Color('#14172b');
    const dawnFog = new THREE.Color('#472e3e');
    const dayFog = new THREE.Color('#303c59');
    const fogColor = isNight ? nightFog : nightFog.clone().lerp(isGolden ? dawnFog : dayFog, dayFactor);
    this.scene.background = fogColor;
    this.scene.fog.color.copy(fogColor);
  }
}
