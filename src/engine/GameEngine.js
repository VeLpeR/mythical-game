import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { MythicShaders } from '../../assets/shaders/MythicShaders.js';
import { ECSWorld } from './ECS.js';
import { AssetManager } from './AssetManager.js';
import { AnimationStateMachine } from './AnimationStateMachine.js';
import { InputManager } from './InputManager.js';
import { CameraController } from './CameraController.js';
import { PhysicsSystem } from './Physics.js';
import { WorldBuilder } from './WorldBuilder.js';
import { SaveSystem } from './SaveSystem.js';
import { Player } from '../entities/Player.js';
import { NPC } from '../entities/NPC.js';
import { Enemy } from '../entities/Enemy.js';
import { Boss, BOSS_CONFIGS } from '../entities/Boss.js';
import { InteractableManager } from '../entities/Interactables.js';
import { ParticleSystem } from '../combat/ParticleSystem.js';
import { CombatSystem } from '../combat/CombatSystem.js';
import { AstraSystem, ASTRA_CATALOG } from '../combat/AstraSystem.js';
import { QuestManager } from '../quests/QuestManager.js';
import { AudioEngine } from '../audio/AudioEngine.js';
import { HUD } from '../ui/HUD.js';
import { AstraWheel } from '../ui/AstraWheel.js';
import { DialogueUI } from '../ui/DialogueUI.js';
import { Minimap } from '../ui/Minimap.js';
import { ShrineUI } from '../ui/ShrineUI.js';
import { UIManager } from '../ui/UIManager.js';
import { FloatingTextSystem } from '../ui/FloatingText.js';

export class GameEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.72;
    pmrem.dispose();
    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.4, 440);
    this.cameraCtrl = new CameraController(this.camera, canvas);

    // Cinematic post-processing pipeline: Render -> GTAO Contact AO -> Bloom -> Output -> Filmic Grading -> SMAA
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.gtaoPass = new GTAOPass(this.scene, this.camera, w, h);
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.blendIntensity = 0.62;
    this.gtaoPass.updateGtaoMaterial({ radius: 1.35, distanceExponent: 2.0, thickness: 1.4, scale: 1.0, samples: 12 });
    this.composer.addPass(this.gtaoPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2))),
      0.34,
      0.44,
      0.84
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.cinematicPass = new ShaderPass(MythicShaders.createCinematicPassShader());
    this.composer.addPass(this.cinematicPass);

    this.smaaPass = new SMAAPass(w * dpr, h * dpr);
    this.composer.addPass(this.smaaPass);

    this.ecs = new ECSWorld();
    this.assets = new AssetManager();
    this.input = new InputManager(canvas);
    this.physics = new PhysicsSystem(184);
    this.world = new WorldBuilder(this.scene, this.physics, this.assets, this.camera);
    this.particles = new ParticleSystem(this.scene);
    this.audio = new AudioEngine();
    this.floatingText = new FloatingTextSystem(this.camera);
    this.hitStopTimer = 0;
    this._attackBuffer = null;
    this._crosshairHitTimer = 0;
    this._crosshairSwingTimer = 0;
    this.combat = new CombatSystem(
      this.particles,
      this.audio,
      this.cameraCtrl,
      this.floatingText,
      (sec) => this.triggerHitStop(sec),
      (isBig) => this._flashCrosshairHit(isBig)
    );
    this.astraSystem = new AstraSystem(this.scene, this.world, this.particles, this.audio, this.cameraCtrl, this.floatingText, (sec) => this.triggerHitStop(sec));
    this.questManager = new QuestManager();

    this.interactables = new InteractableManager(this.scene, this.physics, this.assets);
    this.npcs = [];
    this.enemies = [];
    this.bosses = [];
    this.player = null;

    // Target Lock-On Reticle & Mouse Hover Reticle
    this.lockReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.18, 24),
      new THREE.MeshBasicMaterial({ color: '#fde047', side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    this.lockReticle.rotation.x = -Math.PI / 2;
    this.lockReticle.visible = false;
    this.scene.add(this.lockReticle);

    this.hoverReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 0.95, 20),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    this.hoverReticle.rotation.x = -Math.PI / 2;
    this.hoverReticle.visible = false;
    this.scene.add(this.hoverReticle);

    this.cursorReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.45, 16),
      new THREE.MeshBasicMaterial({ color: '#7dd3fc', side: THREE.DoubleSide, transparent: true, opacity: 0.48 })
    );
    this.cursorReticle.rotation.x = -Math.PI / 2;
    this.cursorReticle.visible = false;
    this.scene.add(this.cursorReticle);

    this._aimRaycaster = new THREE.Raycaster();
    this._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._aimSphere = new THREE.Sphere();
    this._aimTempPt = new THREE.Vector3();
    this.mouseWorldPos = new THREE.Vector3();
    this.hoveredTarget = null;
    this._hazardToastCooldown = 0;

    this.crosshairEl = document.getElementById('crosshair');

    // UI
    this.hud = new HUD();
    this.ui = new UIManager();
    this.astraWheel = new AstraWheel((astraId) => {
      if (this.player) {
        this.player.activeAstra = astraId;
        this.hud.toast(`Selected ${ASTRA_CATALOG[astraId].name}`);
      }
      this._syncInputLock();
    });
    this.dialogueUI = new DialogueUI(() => this._syncInputLock());
    this.minimap = new Minimap((shrine) => this.fastTravelTo(shrine));
    this.shrineUI = new ShrineUI({
      onMeditate: () => this._meditateAtShrine(),
      onUpgradeWeapon: () => this._upgradeActiveWeapon(),
      onUnlockSadhana: (perk) => this._unlockSadhanaPerk(perk),
      onFastTravel: (shrine) => this.fastTravelTo(shrine),
      onBossRematch: (boss) => this._startBossRematch(boss),
      onClose: () => this._syncInputLock(),
    });

    this.running = false;
    this.started = false;
    this._lastTime = 0;
    this._fpsSmooth = 60;
    this._autoSaveTimer = 0;
    this._hazardTickTimer = 0;
    this._dawnRegenTimer = 0;
    this._activeShrine = null;
    this._dialogueTarget = null;
    this._announcedBosses = new Set();
    this.ambientActors = [];

    this._bindGlobalEvents();
    this._buildWorldAndEntities();
    this.world.applyCSMToScene();
    this.ui.onSettingsChanged = (s) => this._applyGraphicsAudioSettings(s);
    this._applyGraphicsAudioSettings(this.ui.settings);
  }

  _applyGraphicsAudioSettings(s) {
    if (!s) return;
    this.audio.setMasterVolume(s.volume);
    if (this.bloomPass) this.bloomPass.enabled = Boolean(s.bloom);
    if (this.gtaoPass) this.gtaoPass.enabled = Boolean(s.gtao);
    if (this.smaaPass) this.smaaPass.enabled = Boolean(s.gtao);
    this.cameraCtrl.setCameraMode(s.ots === false ? 'classic' : 'ots');
    this.renderer.shadowMap.enabled = Boolean(s.shadows);
    this.world?.setShadowsEnabled(s.shadows);
    const maxDpr = Number(s.dpr) || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setPixelRatio(dpr);
    if (this.composer) this.composer.setPixelRatio(dpr);
    this._updateCrosshairVisibility();
  }

  _updateCrosshairVisibility() {
    if (!this.crosshairEl) return;
    const show = this.started && this.running && !this._isAnyModalOpen() && this.cameraCtrl.cameraMode === 'ots';
    this.crosshairEl.classList.toggle('hidden', !show);
  }

  _flashCrosshairHit(isBig = false) {
    this._crosshairHitTimer = isBig ? 0.22 : 0.14;
    if (this.crosshairEl) this.crosshairEl.classList.add('is-hit');
  }

  _bindGlobalEvents() {
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0 && this.running && !this._isAnyModalOpen() && this.cameraCtrl.cameraMode === 'ots') {
        if (!this.input.isPointerLocked() && this.canvas.requestPointerLock) {
          try {
            const p = this.canvas.requestPointerLock();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          } catch {
            // Ignore pointer lock rejection in headless/restricted contexts
          }
        }
      }
    });

    document.addEventListener('pointerlockchange', () => {
      this._updateCrosshairVisibility();
    });
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const dpr = this.renderer.getPixelRatio();
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      if (this.composer) this.composer.setSize(w, h);
      if (this.bloomPass) this.bloomPass.setSize(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
      if (this.gtaoPass) this.gtaoPass.setSize(w, h);
      if (this.smaaPass) this.smaaPass.setSize(w * dpr, h * dpr);
    });

    document.getElementById('btn-audio-toggle').addEventListener('click', () => {
      this.audio.init();
      const muted = this.audio.toggleMute();
      this.hud.setAudioMuted(muted);
    });

    this.ui.btnNewGame.addEventListener('click', () => {
      SaveSystem.clear();
      this.startGame(false);
    });

    this.ui.btnContinue.addEventListener('click', () => {
      this.startGame(true);
    });

    this.ui.btnRestartEnding.addEventListener('click', () => {
      window.location.reload();
    });

    this.ui.btnPauseSave.addEventListener('click', () => {
      const slot = Number(this.ui.settingSaveSlot?.value || 1);
      this.saveGame(slot);
      this.hud.toast(`Chronicle saved to Slot ${slot}!`);
    });

    this.ui.btnSlotLoad?.addEventListener('click', () => {
      const slot = Number(this.ui.settingSaveSlot?.value || 1);
      const data = SaveSystem.load(slot);
      if (!data) {
        this.hud.toast(`Slot ${slot} is empty.`);
        return;
      }
      this._applySaveData(data);
      this.cameraCtrl.snapTo(this.player.position);
      this.ui.closePause();
      this._syncInputLock();
      this.hud.toast(`Loaded Chronicle from Slot ${slot}.`);
    });

    this.ui.btnSlotExport?.addEventListener('click', () => {
      const slot = Number(this.ui.settingSaveSlot?.value || 1);
      this.saveGame(slot);
      const json = SaveSystem.exportJson(slot);
      if (!json) return;
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `astra-save-slot${slot}.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.hud.toast(`Exported Slot ${slot} backup.`);
    });

    this.ui.btnSlotImport?.addEventListener('click', () => {
      const slot = Number(this.ui.settingSaveSlot?.value || 1);
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.json,application/json';
      inp.addEventListener('change', async () => {
        const file = inp.files?.[0];
        if (!file) return;
        const text = await file.text();
        if (SaveSystem.importJson(text, slot)) {
          const data = SaveSystem.load(slot);
          if (data) this._applySaveData(data);
          this.cameraCtrl.snapTo(this.player.position);
          this.ui.closePause();
          this._syncInputLock();
          this.hud.toast(`Imported backup into Slot ${slot}!`);
        } else {
          this.hud.toast('Invalid save JSON file.');
        }
      });
      inp.click();
    });

    this.ui.btnPauseFullscreen.addEventListener('click', () => {
      if (window.astraDesktop) {
        window.astraDesktop.toggleFullscreen();
      } else if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    });

    this.ui.btnPauseExit.addEventListener('click', () => {
      this.saveGame();
      if (window.astraDesktop) {
        window.astraDesktop.quitApp();
      } else {
        window.location.reload();
      }
    });
  }

  _buildWorldAndEntities() {
    this.world.build();
    this.interactables.populateWorld(this.world);
    this.player = new Player(this.scene, this.physics, this.assets);
    this.cameraCtrl.snapTo(this.player.position);

    // Initialize Rapier kinematic grounding asynchronously
    this.physics.initRapier(this.player.position.x, this.player.position.z);

    // NPCs (380x380 world coordinates)
    const npcConfigs = [
      { id: 'acharya', name: 'Acharya Vashistha', role: 'Gurukul Sage', dialogueId: 'acharya', x: -5, z: 28, color: '#facc15' },
      { id: 'tvashta', name: 'Tvashta', role: "Vishwakarma's Disciple", dialogueId: 'tvashta', x: 36, z: 30, color: '#fb923c' },
      { id: 'kesari', name: 'Kesari', role: 'Vanara Forest Spirit', dialogueId: 'kesari', x: -68, z: 58, color: '#a3e635' },
      { id: 'vasuki', name: 'Vasuki-Duta', role: 'Naga Seer', dialogueId: 'vasuki', x: -114, z: 90, color: '#2dd4bf' },
    ];
    npcConfigs.forEach((cfg) => this.npcs.push(new NPC(this.scene, this.physics, cfg, this.assets)));

    // Guarded Patrol Squads & Night-Time Rakshasa Ambushers across the 380x380 world
    const enemySpawns = [
      // Gurukul Siege Vanguard Squad
      ['asura_scout', -7, 4, { squadId: 'gurukul_gate' }], ['asura_scout', 7, 4, { squadId: 'gurukul_gate' }],
      ['asura_scout', 0, -14, { squadId: 'gurukul_north' }], ['rakshasa', 0, -22, { squadId: 'gurukul_north' }],
      // Solar Mirrors / Ore Guard Squad
      ['asura_scout', 48, 22, { squadId: 'solar_mirrors' }], ['agni_imp', 62, 16, { squadId: 'solar_mirrors' }],
      ['rakshasa', -58, -44, { squadId: 'ore_west' }], ['agni_imp', -54, -40, { squadId: 'ore_west' }],
      // Dandaka Forest Patrol Squads
      ['asura_scout', -46, 48, { squadId: 'dandaka_1' }], ['rakshasa', -52, 52, { squadId: 'dandaka_1' }],
      ['rakshasa', -72, 68, { squadId: 'dandaka_2' }], ['asura_scout', -94, 80, { squadId: 'dandaka_2' }],
      // Naga Cavern Trial Squad
      ['jala_serpent', -120, 94, { squadId: 'naga_cavern' }], ['jala_serpent', -128, 106, { squadId: 'naga_cavern' }],
      // Agni Volcanic Ridge Squads
      ['agni_imp', -64, -46, { squadId: 'agni_1' }], ['agni_imp', -82, -62, { squadId: 'agni_1' }],
      ['rakshasa', -88, -68, { squadId: 'agni_2' }], ['agni_imp', -106, -74, { squadId: 'agni_2' }],
      // Varuna Sunken Temple Squads
      ['jala_serpent', 64, 54, { squadId: 'varuna_1' }], ['jala_serpent', 80, 46, { squadId: 'varuna_1' }],
      ['asura_scout', 86, 60, { squadId: 'varuna_2' }], ['jala_serpent', 106, 76, { squadId: 'varuna_2' }],
      // Vayu Floating Cliffs Squads
      ['vayu_harpy', 72, -52, { squadId: 'vayu_1' }], ['vayu_harpy', 86, -66, { squadId: 'vayu_1' }],
      ['vayu_harpy', 104, -74, { squadId: 'vayu_2' }], ['asura_scout', 92, -62, { squadId: 'vayu_2' }],
      // Patala-Durga Citadel Guard Squad
      ['rakshasa', -12, -98, { squadId: 'citadel_1' }], ['rakshasa', 12, -98, { squadId: 'citadel_1' }],
      ['agni_imp', -6, -106, { squadId: 'citadel_1' }], ['vayu_harpy', 6, -106, { squadId: 'citadel_1' }],
      // Night-Time Rakshasa Ambush Squads
      ['rakshasa', -26, 26, { ambushNight: true, squadId: 'night_w' }],
      ['rakshasa', 26, 26, { ambushNight: true, squadId: 'night_e' }],
      ['rakshasa', -42, -32, { ambushNight: true, squadId: 'night_nw' }],
    ];
    enemySpawns.forEach(([type, x, z, tag]) => {
      this.enemies.push(new Enemy(this.scene, this.physics, type, x, z, tag || null, this.assets));
    });

    // Bosses & Mini-Bosses
    Object.keys(BOSS_CONFIGS).forEach((bId) => {
      this.bosses.push(new Boss(this.scene, this.physics, bId, this.assets));
    });

    this._spawnAmbientActors();
    this.ui.showTitle(SaveSystem.hasSave());

    // Start live orbiting title diorama immediately
    this.running = true;
    this.started = false;
    this._lastTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _spawnAmbientActors() {
    const spots = [
      { kind: 'disciple', cx: -8, cz: 26, r: 6, speed: 1.5 },
      { kind: 'disciple', cx: 8, cz: 28, r: 6, speed: 1.4 },
      { kind: 'deer', cx: -52, cz: 48, r: 9, speed: 2.2 },
      { kind: 'deer', cx: -64, cz: 62, r: 10, speed: 2.4 },
      { kind: 'deer', cx: -42, cz: 58, r: 8, speed: 2.0 },
    ];
    spots.forEach((sp, i) => {
      const g = new THREE.Group();
      const y = this.world.sampleHeight(sp.cx, sp.cz);
      g.position.set(sp.cx, y, sp.cz);
      let animSM = null;
      if (sp.kind === 'disciple') {
        const rig = this.assets.buildRiggedCharacter({ scale: 0.94, bodyColor: '#f59e0b', skinColor: '#c98a5b', accentColor: '#fbbf24' });
        g.add(rig.root);
        g.add(this.assets.createContactShadow(0.65));
        animSM = new AnimationStateMachine(rig.root, rig.clips);
        animSM.fadeToAction('Walk', 0.1);
        this.assets.loadModelBySlug('characters', 'npc_acharya', { targetHeight: 1.72 }).then((loaded) => {
          if (!loaded) return;
          g.remove(rig.root);
          g.add(loaded.scene);
          const sm = new AnimationStateMachine(loaded.scene, loaded.animations || []);
          sm.fadeToAction('Walk', 0.1);
          actor.animSM = sm;
        });
      } else {
        const placeholder = new THREE.Mesh(
          new THREE.BoxGeometry(0.6, 0.7, 1.1),
          new THREE.MeshStandardMaterial({ color: '#a16207', roughness: 0.8 })
        );
        placeholder.position.y = 0.45;
        g.add(placeholder);
        g.add(this.assets.createContactShadow(0.6));
        this.assets.loadModelBySlug('characters', 'wildlife_deer', { targetHeight: 1.45 }).then((loaded) => {
          if (!loaded) return;
          g.remove(placeholder);
          g.add(loaded.scene);
          const sm = new AnimationStateMachine(loaded.scene, loaded.animations || []);
          sm.fadeToAction('Walk', 0.1);
          actor.animSM = sm;
        });
      }
      this.scene.add(g);
      const actor = { ...sp, group: g, angle: i * 1.4, animSM };
      this.ambientActors.push(actor);
    });
  }

  _updateAmbientActors(dt) {
    for (const a of this.ambientActors) {
      a.angle += (a.speed / Math.max(2, a.r)) * dt;
      const nx = a.cx + Math.cos(a.angle) * a.r;
      const nz = a.cz + Math.sin(a.angle) * a.r;
      const dx = nx - a.group.position.x;
      const dz = nz - a.group.position.z;
      const ny = this.world.sampleHeight(nx, nz);
      a.group.position.set(nx, ny, nz);
      if (dx * dx + dz * dz > 0.00001) {
        a.group.rotation.y = Math.atan2(dx, dz);
      }
      if (a.animSM) a.animSM.update(dt);
    }
  }

  startGame(loadSaved = false) {
    this.audio.init();
    this.ui.hideTitle();
    this.hud.show();
    this.started = true;

    if (loadSaved) {
      const save = SaveSystem.load();
      if (save) {
        this._applySaveData(save);
        this.hud.toast('Chronicle resumed from sacred memory.');
      }
    } else {
      this.hud.toast('Gurukul is under siege! Speak with Acharya Vashistha [E].');
    }

    this.cameraCtrl.yawAngle = 0;
    this.cameraCtrl.pitchAngle = 0.08;
    this.cameraCtrl.snapTo(this.player.position);
    this._updateCrosshairVisibility();
    if (!this.running) {
      this.running = true;
      this._lastTime = performance.now();
      requestAnimationFrame((t) => this._loop(t));
    }
  }

  _loop(now) {
    if (!this.running) return;
    const rawDt = (now - this._lastTime) * 0.001;
    this._lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    const instFps = 1 / Math.max(0.001, rawDt);
    this._fpsSmooth = this._fpsSmooth * 0.92 + instFps * 0.08;

    this._update(dt);
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.input.endFrame();

    requestAnimationFrame((t) => this._loop(t));
  }

  triggerHitStop(seconds = 0.05) {
    this.hitStopTimer = Math.max(this.hitStopTimer, seconds);
    if (this.cinematicPass?.uniforms?.uAberration) {
      this.cinematicPass.uniforms.uAberration.value = 0.0042;
    }
  }

  _update(dt) {
    this.input.pollGamepad();

    if (this.cinematicPass?.uniforms?.uAberration) {
      const ab = this.cinematicPass.uniforms.uAberration.value;
      if (ab > 0.0008) {
        this.cinematicPass.uniforms.uAberration.value = Math.max(0.0008, ab - dt * 0.018);
      }
    }
    this._handleGlobalToggles();

    if (this._crosshairHitTimer > 0) {
      this._crosshairHitTimer -= dt;
      if (this._crosshairHitTimer <= 0 && this.crosshairEl) this.crosshairEl.classList.remove('is-hit');
    }
    if (this._crosshairSwingTimer > 0) {
      this._crosshairSwingTimer -= dt;
      if (this._crosshairSwingTimer <= 0 && this.crosshairEl) this.crosshairEl.classList.remove('is-attacking');
    }
    if (this._attackBuffer) {
      this._attackBuffer.timer -= dt;
      if (this._attackBuffer.timer <= 0) this._attackBuffer = null;
    }

    if (!this.started) {
      this.world.update(dt);
      this.particles.update(dt);
      this._updateAmbientActors(dt);
      this.cameraCtrl.rotateYaw(dt * 0.14);
      this.cameraCtrl.pitchAngle = 0.18;
      const focus = new THREE.Vector3(0, this.world.sampleHeight(0, 24) + 1.2, 24);
      this.cameraCtrl.update(dt, focus, [], (x, z) => this.world.sampleHeight(x, z));
      return;
    }

    const modalOpen = this._isAnyModalOpen();
    this._syncInputLock();

    this.floatingText.update(dt);

    if (modalOpen) {
      this.world.update(dt);
      this.particles.update(dt);
      this._updateAmbientActors(dt);
      if (this.dialogueUI.isOpen && this._dialogueTarget) {
        this.cameraCtrl.setAimZoom(true);
        const mid = this.player.position.clone().lerp(this._dialogueTarget.position, 0.45);
        this.cameraCtrl.update(dt, mid, this.world.occluders, (x, z) => this.world.sampleHeight(x, z));
      } else {
        this._dialogueTarget = null;
      }
      return;
    }
    this._dialogueTarget = null;

    // Hit-stop (freeze frame) keeps camera shake responsive while pausing combat frames briefly
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      this.cameraCtrl.update(dt, this.player.position, this.world.occluders, (x, z) => this.world.sampleHeight(x, z));
      return;
    }

    // Always update world shaders & particles smoothly
    this.world.update(dt);
    this.particles.update(dt);

    // Camera zoom, free mouse-look & gamepad right-stick (scaled by Mouse Sensitivity)
    if (this.input.wheelDelta !== 0) {
      this.cameraCtrl.adjustZoom(this.input.wheelDelta);
    }
    const userSens = this.ui?.settings?.sensitivity ?? 1.0;
    if (this.input.isDown('KeyZ')) this.cameraCtrl.rotateYaw(-2.2 * dt * userSens);
    if (this.input.isDown('KeyX')) this.cameraCtrl.rotateYaw(2.2 * dt * userSens);

    const dx = this.input.mouseDelta.x;
    const dy = this.input.mouseDelta.y;
    const freeLook = this.input.isPointerLocked();
    const rightDragOrbit = this.input.isMouseDown(2) && this.input.rightDragDist >= 6;
    const altOrbit = this.input.isDown('AltLeft') || this.input.isDown('AltRight');
    if ((freeLook || rightDragOrbit || altOrbit) && (dx !== 0 || dy !== 0)) {
      const sens = (freeLook ? 0.0028 : 0.0042) * userSens;
      this.cameraCtrl.rotateYaw(-dx * sens);
      this.cameraCtrl.rotatePitch(dy * sens * 0.72);
    }
    if (this.input.padLook.x !== 0 || this.input.padLook.y !== 0) {
      this.cameraCtrl.rotateYaw(-this.input.padLook.x * dt * 2.4 * userSens);
      this.cameraCtrl.rotatePitch(this.input.padLook.y * dt * 1.7 * userSens);
    }

    // Bow aim zoom when holding Right Mouse with Pinaka Dhanush in OTS mode
    const bowZooming = this.cameraCtrl.cameraMode === 'ots' && this.player.activeWeapon === 'dhanush' && this.input.isMouseDown(2);
    this.cameraCtrl.setAimZoom(bowZooming);

    // Player update (camera-relative movement + footstep dust/ripples)
    const camBasis = this.cameraCtrl.getHorizontalBasis();
    this.player.update(
      dt,
      this.input,
      this.world.isDawn(),
      this.cameraCtrl.lockedTarget,
      camBasis,
      (pos, isWater) => this.particles.spawnFootstepEffect(pos, isWater)
    );
    this.cameraCtrl.update(dt, this.player.position, this.world.occluders, (x, z) => this.world.sampleHeight(x, z));
    this._updateAmbientActors(dt);

    // Update Lock-On & Mouse/Crosshair Aim Reticles
    this._updateCursorAim();
    const locked = this.cameraCtrl.lockedTarget;
    if (locked && locked.alive) {
      this.lockReticle.visible = true;
      this.lockReticle.position.set(locked.position.x, locked.position.y + 0.2, locked.position.z);
      this.lockReticle.rotation.z += dt * 2.5;
    } else {
      this.lockReticle.visible = false;
    }

    const isOtsMode = this.cameraCtrl.cameraMode === 'ots';
    if (this.hoveredTarget && this.hoveredTarget.alive && this.hoveredTarget !== locked) {
      this.hoverReticle.visible = true;
      this.hoverReticle.position.set(this.hoveredTarget.position.x, this.hoveredTarget.position.y + 0.18, this.hoveredTarget.position.z);
      this.hoverReticle.rotation.z -= dt * 2.0;
      this.cursorReticle.visible = false;
    } else {
      this.hoverReticle.visible = false;
      this.cursorReticle.visible = !locked && !isOtsMode;
      if (this.cursorReticle.visible) {
        const cy = this.world.sampleHeight(this.mouseWorldPos.x, this.mouseWorldPos.z);
        this.cursorReticle.position.set(this.mouseWorldPos.x, cy + 0.14, this.mouseWorldPos.z);
      }
    }

    if (this.crosshairEl && isOtsMode) {
      const hasTarget = Boolean((locked && locked.alive) || (this.hoveredTarget && this.hoveredTarget.alive));
      this.crosshairEl.classList.toggle('is-target', hasTarget);
      this.crosshairEl.classList.toggle('is-bow', this.player.activeWeapon === 'dhanush');
    }

    // Fog of war & shrine discovery
    this.world.revealFogAt(this.player.position.x, this.player.position.z, 22);
    this.interactables.discoverNearbyShrines(this.player.position, (s) => {
      this.audio.playShrineBell();
      this.hud.toast(`Discovered Agni-Kund: ${s.name}!`);
    });

    // Dawn regeneration near shrines
    if (this.world.isDawn()) {
      this._dawnRegenTimer += dt;
      if (this._dawnRegenTimer >= 1.0) {
        this._dawnRegenTimer = 0;
        const nearShrine = this.interactables.shrines.some(
          (s) => s.discovered && Math.hypot(s.x - this.player.position.x, s.z - this.player.position.z) < 9
        );
        if (nearShrine) {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 6);
        }
      }
    }

    // Elemental Hazards
    this._hazardToastCooldown = Math.max(0, this._hazardToastCooldown - dt);
    this._hazardTickTimer += dt;
    if (this._hazardTickTimer >= 0.5) {
      this._hazardTickTimer = 0;
      const hits = this.physics.queryHazards(this.player.position.x, this.player.position.z);
      if (hits.length > 0) {
        const res = this.player.takeDamage(hits[0].damagePerSec * 0.5);
        if (res.hit) {
          this.floatingText.spawn(this.player.position, `-${res.damage}`, 'playerHit', false);
          if (this._hazardToastCooldown <= 0) {
            this._hazardToastCooldown = 3.5;
            const elem = hits[0].element;
            const msg = elem === 'poison'
              ? 'Toxic Mist! Clear it with Vayavyastra or retreat!'
              : elem === 'water'
              ? 'Deep Whirlpool Current! Pull back!'
              : 'Scorching Hazard! Watch your step!';
            this.hud.toast(msg, 2200);
          }
          if (this.player.hp <= 0) this._handlePlayerDefeat();
        }
      }
    }

    // Player Combat Inputs
    this._handlePlayerActions();

    // Update NPCs, Interactables, Enemies, Bosses
    for (const npc of this.npcs) {
      const badge = this.questManager.getNPCBadgeState(npc.id, this.player, this.interactables);
      npc.update(dt, this.player.position, badge);
    }
    this.interactables.update(dt, this.player, this.particles);

    const isNight = this.world.isNight();
    let enemiesInAggro = false;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      if (enemy.state === 'chase' || enemy.state === 'windup') enemiesInAggro = true;
      enemy.update(dt, this.player, isNight, (atkEnemy, dmg) => {
        const outcome = this.combat.handleIncomingAttack(this.player, atkEnemy, dmg, () => this._handlePlayerDefeat());
        if (outcome === 'parried') this.hud.toast('PARRIED! +22 Tapas');
      }, this.enemies, this.particles);
    }

    let activeBoss = null;
    for (const boss of this.bosses) {
      if (!boss.alive) continue;
      boss.update(dt, this.player, (atkBoss, dmg) => {
        const outcome = this.combat.handleIncomingAttack(this.player, atkBoss, dmg, () => this._handlePlayerDefeat());
        if (outcome === 'parried') this.hud.toast('BOSS PARRIED! +22 Tapas');
      }, this.particles);
      if (boss.activeEncounter) {
        activeBoss = boss;
        enemiesInAggro = true;
        if (!this._announcedBosses.has(boss.id)) {
          this._announcedBosses.add(boss.id);
          this.audio.playShrineBell();
          this.hud.showBossIntro(boss.name, `${boss.element.toUpperCase()} GUARDIAN AWAKENS`);
        }
      }
    }

    this.combat.update(dt, this.enemies, this.bosses, (killed) => this._onTargetKilled(killed), (x, z) => this.world.sampleHeight(x, z));
    this.astraSystem.update(dt, this.enemies, this.bosses, (killed) => this._onTargetKilled(killed));
    const regionName = this.world.getCurrentRegion(this.player.position.x, this.player.position.z);
    this.audio.update(dt, enemiesInAggro, Boolean(activeBoss), regionName);
    if (regionName === 'Naga Cavern' && !this.questManager.flags.nagaCavernEntered) {
      this.questManager.flags.nagaCavernEntered = true;
      this.hud.toast('Entered Naga Cavern! Survive the venom trial and defeat Takshaka-Spawn!');
    }
    this.particles.updateAmbient(dt, this.player.position, regionName, isNight, (x, z) => this.world.sampleHeight(x, z));

    // Nearest interaction prompt
    const nearest = this._findNearestInteraction();
    const focusTarget = this.cameraCtrl.lockedTarget || this.hoveredTarget;
    this.hud.update(
      this.player,
      this.world,
      this.questManager,
      this.interactables,
      activeBoss,
      nearest ? nearest.prompt : null,
      this._fpsSmooth,
      focusTarget
    );
    this.floatingText.updateEnemyBars(this.enemies, this.bosses, this.player.position, this.cameraCtrl.lockedTarget);
    this.minimap.renderMinimap(
      this.world,
      this.player,
      this.interactables,
      this.enemies,
      this.bosses,
      this.questManager.getActiveWaypoint(),
      this.questManager.getSideQuestWaypoints(this.player, this.interactables)
    );

    // Auto-save periodically
    this._autoSaveTimer += dt;
    if (this._autoSaveTimer >= 25) {
      this._autoSaveTimer = 0;
      this.saveGame();
    }
  }

  _handleGlobalToggles() {
    const consumeRawPress = (code) => {
      if (this.input.pressed.has(code)) {
        this.input.pressed.delete(code);
        return true;
      }
      return false;
    };

    if (consumeRawPress('Escape')) {
      if (this.astraWheel.isOpen) this.astraWheel.close();
      else if (this.shrineUI.isOpen) this.shrineUI.close();
      else if (this.minimap.isOpen) this.minimap.closeWorldMap();
      else if (this.ui.isJournalOpen) this.ui.closeJournal();
      else if (this.ui.isPauseOpen) this.ui.closePause();
      else if (!this.dialogueUI.isOpen && !this.ui.isEndingOpen) this.ui.openPause();
      this._syncInputLock();
      return;
    }

    if (consumeRawPress('KeyP')) {
      if (this.ui.isPauseOpen) this.ui.closePause();
      else if (!this._isAnyModalOpen()) this.ui.openPause();
      this._syncInputLock();
      return;
    }

    if (consumeRawPress('KeyV')) {
      const mode = this.cameraCtrl.toggleCameraMode();
      this.ui.syncOtsCheckbox(mode === 'ots');
      this._updateCrosshairVisibility();
      this.hud.toast(mode === 'ots' ? 'Camera: Over-the-Shoulder (Crosshair)' : 'Camera: Tactical Isometric');
    }

    if (consumeRawPress('Tab') || consumeRawPress('KeyR')) {
      if (!this.dialogueUI.isOpen && !this.shrineUI.isOpen && !this.minimap.isOpen && !this.ui.isJournalOpen) {
        this.astraWheel.toggle(this.player);
        this._syncInputLock();
      }
    }
    if (consumeRawPress('KeyM')) {
      if (this.minimap.isOpen) {
        this.minimap.closeWorldMap();
      } else if (!this._isAnyModalOpen()) {
        this.minimap.openWorldMap(
          this.world,
          this.player,
          this.interactables,
          this.npcs,
          this.questManager.getActiveWaypoint(),
          this.questManager.getSideQuestWaypoints(this.player, this.interactables)
        );
      }
      this._syncInputLock();
    }
    if (consumeRawPress('KeyI') || consumeRawPress('KeyJ')) {
      if (this.ui.isJournalOpen) {
        this.ui.closeJournal();
      } else if (!this._isAnyModalOpen()) {
        this.ui.openJournal(
          this.player,
          this.questManager,
          this.interactables,
          (wId) => {
            this.player.activeWeapon = wId;
            this.player.refreshWeaponVisual();
          },
          (aId) => {
            this.player.activeAstra = aId;
          }
        );
      }
      this._syncInputLock();
    }
    if (consumeRawPress('KeyN')) {
      this.audio.init();
      const muted = this.audio.toggleMute();
      this.hud.setAudioMuted(muted);
      this.hud.toast(muted ? 'Audio Muted' : 'Audio Enabled');
    }
  }

  _handlePlayerActions() {
    // Weapon switching 1-5 & gamepad D-Pad left/right
    if (this.input.wasPressed('Digit1')) this.player.selectWeaponBySlot(0);
    if (this.input.wasPressed('Digit2')) this.player.selectWeaponBySlot(1);
    if (this.input.wasPressed('Digit3')) this.player.selectWeaponBySlot(2);
    if (this.input.wasPressed('Digit4')) this.player.selectWeaponBySlot(3);
    if (this.input.wasPressed('Digit5')) this.player.selectWeaponBySlot(4);
    if (this.input.padNextWeaponPressed || this.input.padPrevWeaponPressed) {
      const list = this.player.unlockedWeapons;
      const idx = Math.max(0, list.indexOf(this.player.activeWeapon));
      const next = this.input.padNextWeaponPressed ? (idx + 1) % list.length : (idx - 1 + list.length) % list.length;
      this.player.selectWeaponBySlot(next);
    }

    // Quick-Cycle Divya Astra [G]
    if (this.input.wasPressed('KeyG') && this.player.unlockedAstras.length > 0) {
      const list = this.player.unlockedAstras;
      const idx = list.indexOf(this.player.activeAstra);
      const nextId = list[(idx + 1) % list.length];
      this.player.activeAstra = nextId;
      this.audio.playAstraChime(nextId);
      this.hud.toast(`Astra: ${ASTRA_CATALOG[nextId].name}`);
    }

    // Dodge Roll
    if (this.input.wasPressed('Space')) {
      if (this.player.startDodge(this.input.getMovementVector(), this.cameraCtrl.getHorizontalBasis())) {
        this.particles.emitBurst(this.player.position.x, this.player.position.y + 0.5, this.player.position.z, '#e2e8f0', 6, 4, 0.25);
      }
    }

    // Quick-Heal Soma Herb [H]
    if (this.input.wasPressed('KeyH')) {
      const res = this.player.useSomaHerb();
      if (res.ok) {
        this.audio.playShrineBell();
        this.particles.emitBurst(this.player.position.x, this.player.position.y + 1.1, this.player.position.z, '#34d399', 14, 6, 0.45);
        this.floatingText.spawn(this.player.position, `+${res.healed} PRANA`, 'parry', false);
        this.hud.toast(`Consumed Soma Herb (+${res.healed} Prana)`);
      } else {
        this.hud.toast(res.reason);
      }
    }

    // Parry
    if (this.input.wasPressedAny(['KeyF', 'KeyQ'])) {
      this.player.startParry();
    }

    // Soft Target Lock-On (Middle Mouse or L)
    if (this.input.wasMousePressed(1) || this.input.wasPressed('KeyL')) {
      if (this.cameraCtrl.lockedTarget) {
        this.cameraCtrl.setLockTarget(null);
        this.hud.toast('Target lock released');
      } else {
        const nearest = this._findLockOnCandidate();
        if (nearest) {
          this.cameraCtrl.setLockTarget(nearest);
          this.hud.toast(`Locked onto ${nearest.name}`);
        }
      }
    }

    // Cast Divya Astra (C)
    const castAstra = this.input.wasPressed('KeyC');
    if (castAstra) {
      const res = this.astraSystem.castActiveAstra(
        this.player,
        this.enemies,
        this.bosses,
        (killed) => this._onTargetKilled(killed),
        (msg) => this.hud.toast(msg)
      );
      if (!res.ok && res.reason) this.hud.toast(res.reason);
      return;
    }

    // Melee Light & Heavy with Crosshair Aiming, Input Buffering & Timed Impact
    const aimTarget = this.cameraCtrl.lockedTarget || this.hoveredTarget;
    const aimPoint = aimTarget ? aimTarget.position : this.mouseWorldPos;
    const heavyTriggered =
      (this.input.isPointerLocked() && this.input.wasMousePressed(2)) ||
      this.input.wasRightQuickClicked() ||
      this.input.wasPressed('KeyK');

    if (this.input.wasMousePressed(0)) {
      this._attackBuffer = { heavy: false, timer: 0.24 };
    } else if (heavyTriggered) {
      this._attackBuffer = { heavy: true, timer: 0.24 };
    }

    if (this._attackBuffer && this.player.attackCooldown <= 0) {
      const queuedHeavy = this._attackBuffer.heavy;
      this._attackBuffer = null;
      const fired = this.combat.performMeleeAttack(
        this.player,
        this.enemies,
        this.bosses,
        queuedHeavy,
        (k) => this._onTargetKilled(k),
        aimPoint,
        aimTarget,
        {
          deferredImpact: true,
          onPostImpact: () => this._checkCombatTotemCleanse(),
        }
      );
      if (fired && this.crosshairEl) {
        this._crosshairSwingTimer = queuedHeavy ? 0.22 : 0.14;
        this.crosshairEl.classList.add('is-attacking');
      }
    }

    // Interact [E]
    if (this.input.wasPressed('KeyE')) {
      this._triggerNearestInteraction();
    }
  }

  _findNearestInteraction() {
    for (const npc of this.npcs) {
      if (Math.hypot(npc.position.x - this.player.position.x, npc.position.z - this.player.position.z) <= npc.interactRadius) {
        return { type: 'npc', data: npc, prompt: `Press [E] to Speak with ${npc.name}` };
      }
    }
    return this.interactables.findNearestInteractable(this.player.position);
  }

  _triggerNearestInteraction() {
    const target = this._findNearestInteraction();
    if (!target) return;

    if (target.type === 'npc') {
      this._dialogueTarget = target.data;
      const ctx = {
        storyAct: this.questManager.storyAct,
        flags: this.questManager.flags,
        sideQuests: this.questManager.sideQuests,
        dharma: this.player.dharma,
        player: this.player,
        interactables: this.interactables,
        applyDharma: (delta) => {
          this.player.dharma = Math.max(-100, Math.min(100, this.player.dharma + delta));
          this.hud.toast(`Dharma ${delta >= 0 ? '+' : ''}${delta}`);
        },
        executeAction: (action) => {
          this.questManager.executeAction(action, this.player, (m) => this.hud.toast(m));
          if (action.startsWith('complete_')) {
            this.audio.playShrineBell();
            this.particles.emitBurst(this.player.position.x, this.player.position.y + 1.5, this.player.position.z, '#fde047', 28, 10, 0.75, 1.4);
            this.particles.spawnShockwaveRing(this.player.position.x, this.player.position.y, this.player.position.z, '#fde047', 6.0, 0.55);
            this.floatingText.spawn(this.player.position, 'QUEST COMPLETE!', 'parry', true);
          }
          this.saveGame();
        },
      };
      this.dialogueUI.start(target.data.dialogueId, ctx);
      this._syncInputLock();
    } else if (target.type === 'shrine') {
      this.audio.playShrineBell();
      this._activeShrine = target.data;
      this.shrineUI.open(target.data, this.player, this.interactables.shrines, this.bosses);
      this._syncInputLock();
    } else if (target.type === 'mirror') {
      const solved = this.interactables.rotateMirror(target.data);
      this.audio.playParry();
      if (solved) {
        if (this.questManager.sideQuests.kavacha === 'available') this.questManager.sideQuests.kavacha = 'active';
        const readyMsg = (this.player.meteoriteOre >= 3 && this.questManager.flags.solarGuardianDefeated)
          ? 'Solar Mirrors Aligned! Return to Tvashta to forge Surya-Kavacha!'
          : 'Solar Mirrors Aligned! Gather 3 Meteorite Ores & defeat Surya-Graha.';
        this.hud.toast(readyMsg);
      } else {
        this.hud.toast(`Sun Mirror rotated (${target.data.angleStep + 1}/4).`);
      }
    } else if (target.type === 'pillar') {
      const res = this.interactables.chantPillar(target.data);
      this.audio.playAstraChime('vayavyastra');
      if (res.status === 'solved') {
        this.player.maxTapas += 25;
        this.player.tapas = this.player.maxTapas;
        this.hud.toast('Mantra Resonance Complete! Max Tapas increased by +25!');
      } else if (res.status === 'step') {
        this.hud.toast(`Mantra Resonates (${res.count}/3) — Chant the next pillar quickly!`);
      } else if (res.status === 'reset') {
        this.hud.toast('Chant sequence broken! Start with OM (1) -> TAT (2) -> SAT (3).');
      }
    } else if (target.type === 'ore') {
      target.data.collected = true;
      target.data.mesh.visible = false;
      this.player.meteoriteOre++;
      if (this.questManager.sideQuests.kavacha === 'available') this.questManager.sideQuests.kavacha = 'active';
      this.audio.playShrineBell();
      this.hud.toast(`Harvested Meteorite Ore (${this.player.meteoriteOre}/3)!`);
    } else if (target.type === 'totem') {
      this.interactables.applyTotemCleansedVisual(target.data);
      if (this.questManager.sideQuests.vanara === 'available') this.questManager.sideQuests.vanara = 'active';
      this.particles.emitBurst(target.data.x, target.data.y + 1.5, target.data.z, '#4ade80', 18, 7, 0.5);
      this.audio.playShrineBell();
      const count = this.interactables.totems.filter((t) => t.cleansed).length;
      if (count >= 3 && this.questManager.flags.kumbhaDefeated) {
        this.hud.toast('All 3 Totems Purified! Return to Kesari to claim Vajra-Gada!');
      } else {
        this.hud.toast(`Corrupted Totem Purified (${count}/3)!`);
      }
    } else if (target.type === 'chest') {
      this.interactables.applyChestOpenedVisual(target.data);
      this.player.soma += 2;
      this.player.ratna += 2;
      this.player.maxTapas += 15;
      this.player.tapas = Math.min(this.player.maxTapas, this.player.tapas + 30);
      this.audio.playShrineBell();
      this.particles.emitBurst(target.data.x, target.data.y + 0.9, target.data.z, '#fde047', 22, 8, 0.55, 1.3);
      this.floatingText.spawn(target.data, '+2 SOMA  +2 RATNA  +15 TAPAS', 'parry', true);
      this.hud.toast(`Opened ${target.data.name}! (+2 Soma, +2 Ratna, +15 Max Tapas)`);
    }
  }

  _updateCursorAim() {
    this._groundPlane.constant = -this.player.position.y;
    const aimNDC = this.cameraCtrl.cameraMode === 'ots' ? { x: 0, y: 0 } : this.input.mouseNDC;
    this._aimRaycaster.setFromCamera(aimNDC, this.camera);
    const hit = this._aimRaycaster.ray.intersectPlane(this._groundPlane, this.mouseWorldPos);

    const candidates = [...this.bosses, ...this.enemies];
    let directHit = null;
    let directDist = Infinity;

    for (const t of candidates) {
      if (!t.alive || (t.ambushNight && !t.group.visible)) continue;
      this._aimSphere.center.set(t.position.x, t.position.y + 1.15, t.position.z);
      this._aimSphere.radius = Math.max(1.25, t.radius * 1.45);
      if (this._aimRaycaster.ray.intersectSphere(this._aimSphere, this._aimTempPt)) {
        const camDist = this.camera.position.distanceToSquared(this._aimTempPt);
        if (camDist < directDist) {
          directDist = camDist;
          directHit = t;
        }
      }
    }

    if (directHit) {
      this.hoveredTarget = directHit;
      this.mouseWorldPos.copy(directHit.position);
      return;
    }

    if (!hit || this.mouseWorldPos.distanceTo(this.player.position) > 65) {
      // In over-the-shoulder camera mode, project horizon-aimed rays forward onto player XZ plane
      const rDir = this._aimRaycaster.ray.direction;
      const flatLen = Math.hypot(rDir.x, rDir.z) || 1;
      this.mouseWorldPos.set(
        this.player.position.x + (rDir.x / flatLen) * 18,
        this.player.position.y,
        this.player.position.z + (rDir.z / flatLen) * 18
      );
    }

    let best = null;
    let bestDist = 4.0;
    for (const t of candidates) {
      if (!t.alive || (t.ambushNight && !t.group.visible)) continue;
      const d = Math.hypot(t.position.x - this.mouseWorldPos.x, t.position.z - this.mouseWorldPos.z);
      if (d < bestDist + t.radius) {
        bestDist = d;
        best = t;
      }
    }
    this.hoveredTarget = best;
  }

  _checkCombatTotemCleanse() {
    const brokenProps = this.interactables.hitDestructiblesInRange(
      this.player.position.x,
      this.player.position.z,
      3.8,
      this.particles,
      this.world
    );
    if (brokenProps > 0) this.audio.playHit(false, false);

    const cleaned = this.interactables.cleanseTotemsInRange(this.player.position.x, this.player.position.z, 4.4);
    if (cleaned > 0) {
      if (this.questManager.sideQuests.vanara === 'available') this.questManager.sideQuests.vanara = 'active';
      this.audio.playShrineBell();
      const total = this.interactables.totems.filter((t) => t.cleansed).length;
      if (total >= 3 && this.questManager.flags.kumbhaDefeated) {
        this.hud.toast('Corrupted Totems Shattered (3/3)! Return to Kesari for Vajra-Gada!');
      } else {
        this.hud.toast(`Corrupted Totem Shattered (${total}/3)!`);
      }
    }
  }

  _onTargetKilled(target) {
    if (target instanceof Boss) {
      this.audio.playShrineBell();
      this.player.soma += 2;
      this.player.ratna += 2;
      const result = this.questManager.onBossDefeated(target.id, this.player, (m) => this.hud.toast(m));
      this.saveGame();
      if (result === 'ending') {
        const summary = this.questManager.getEndingSummary(this.player);
        this.ui.showEnding(summary, this.player);
        this._syncInputLock();
      }
    } else {
      // Regular enemy drop
      if (Math.random() < 0.65) {
        const kind = Math.random() < 0.5 ? 'soma' : 'ratna';
        this.interactables.spawnPickup(kind, target.position.x, target.position.z, this.world);
      }
    }
  }

  _meditateAtShrine() {
    this.player.hp = this.player.maxHp;
    this.player.tapas = this.player.maxTapas;
    this.player.stamina = this.player.maxStamina;
    this.saveGame();
    this.audio.playShrineBell();
    this.hud.toast('Dhyana Complete: Prana & Tapas restored, Chronicle Saved.');
  }

  _upgradeActiveWeapon() {
    const wId = this.player.activeWeapon;
    const tier = this.player.weaponTiers[wId] || 1;
    if (tier >= 5) {
      this.hud.toast('Weapon is already at Divine Tier 5!');
      return;
    }
    if (this.player.soma < 2 || this.player.ratna < 2) {
      this.hud.toast('Need 2 Soma Herbs and 2 Ratna Gems to forge upgrade.');
      return;
    }
    this.player.soma -= 2;
    this.player.ratna -= 2;
    this.player.weaponTiers[wId] = tier + 1;
    this.audio.playParry();
    this.hud.toast(`Forged ${wId.toUpperCase()} to Tier ${tier + 1}!`);
    this.shrineUI.open(this._activeShrine || this.interactables.shrines[0], this.player, this.interactables.shrines, this.bosses);
  }

  _unlockSadhanaPerk(perk) {
    if (!perk || this.player.sadhanaPerks?.[perk.id]) return;
    if (this.player.ratna < perk.cost) {
      this.hud.toast(`Need ${perk.cost} Ratna Gems to awaken ${perk.name}.`);
      return;
    }
    this.player.ratna -= perk.cost;
    this.player.sadhanaPerks[perk.id] = true;
    if (perk.id === 'pranaSurge') {
      this.player.maxHp += 30;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 30);
      this.player.maxTapas += 25;
      this.player.tapas = Math.min(this.player.maxTapas, this.player.tapas + 25);
    }
    this.audio.playShrineBell();
    this.saveGame();
    this.hud.toast(`Sadhana Awakened: ${perk.name}!`);
    this.shrineUI.open(this._activeShrine || this.interactables.shrines[0], this.player, this.interactables.shrines, this.bosses);
  }

  _startBossRematch(boss) {
    if (!boss) return;
    this._announcedBosses.delete(boss.id);
    boss.resetForRematch();
    const angle = Math.atan2(this.player.position.x - boss.home.x, this.player.position.z - boss.home.z);
    const dist = Math.min(18, Math.max(12, Math.hypot(this.player.position.x - boss.home.x, this.player.position.z - boss.home.z)));
    this.player.position.set(
      boss.home.x + Math.sin(angle) * dist,
      this.world.sampleHeight(boss.home.x + Math.sin(angle) * dist, boss.home.z + Math.cos(angle) * dist),
      boss.home.z + Math.cos(angle) * dist
    );
    this.player.syncTransform();
    this.cameraCtrl.snapTo(this.player.position);
    this.audio.playAstraChime('agneyastra');
    this.hud.toast(`Rematch Initiated: ${boss.name} awaits!`);
    this._syncInputLock();
  }

  fastTravelTo(shrine) {
    this.player.position.set(shrine.x, this.world.sampleHeight(shrine.x, shrine.z), shrine.z + 2.8);
    this.player.syncTransform();
    this.cameraCtrl.snapTo(this.player.position);
    this.audio.playAstraChime('vayavyastra');
    this.hud.toast(`Fast-traveled to ${shrine.name}.`);
    this._syncInputLock();
  }

  _handlePlayerDefeat() {
    // Respawn at nearest discovered Agni-Kund shrine
    const discovered = this.interactables.shrines.filter((s) => s.discovered);
    const fallback = discovered[0] || { x: 0, z: 22, name: 'Gurukul Agni-Kund' };
    this.player.hp = this.player.maxHp;
    this.player.tapas = this.player.maxTapas;
    this.player.position.set(fallback.x, this.world.sampleHeight(fallback.x, fallback.z), fallback.z + 3);
    this.player.syncTransform();
    this.cameraCtrl.snapTo(this.player.position);
    this.hud.toast(`Prana depleted! Awakened at ${fallback.name}.`);
  }

  _findLockOnCandidate() {
    let best = null;
    let bestDist = 24;
    const candidates = [...this.bosses, ...this.enemies];
    for (const t of candidates) {
      if (!t.alive || (t.ambushNight && !t.group.visible)) continue;
      const d = Math.hypot(t.position.x - this.player.position.x, t.position.z - this.player.position.z);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best;
  }

  _isAnyModalOpen() {
    return (
      this.astraWheel.isOpen ||
      this.dialogueUI.isOpen ||
      this.shrineUI.isOpen ||
      this.minimap.isOpen ||
      this.ui.isJournalOpen ||
      this.ui.isEndingOpen ||
      this.ui.isPauseOpen
    );
  }

  _syncInputLock() {
    this.input.lockedByUI = this._isAnyModalOpen();
    this._updateCrosshairVisibility();
    if (this.input.lockedByUI && this.input.isPointerLocked() && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
  }

  saveGame(slot = 1) {
    SaveSystem.save({
      player: this.player.serialize(),
      quests: this.questManager.serialize(),
      timeOfDay: this.world.timeOfDay,
      fogHex: this.world.serializeFog(),
      discoveredShrines: this.interactables.shrines.filter((s) => s.discovered).map((s) => s.id),
      solarSolved: this.interactables.solarSolved,
      mantraSolved: this.interactables.mantraSolved,
      collectedOres: this.interactables.ores.filter((o) => o.collected).map((o) => o.id),
      cleansedTotems: this.interactables.totems.filter((t) => t.cleansed).map((t) => t.id),
      openedChests: this.interactables.chests.filter((c) => c.opened).map((c) => c.id),
      clearedBarriers: Array.from(this.world.barriers.values()).filter((b) => b.cleared).map((b) => b.id),
      defeatedBosses: this.bosses.filter((b) => !b.alive).map((b) => b.id),
    }, slot);
  }

  _applySaveData(save) {
    this.player.deserialize(save.player);
    this.questManager.deserialize(save.quests);
    if (typeof save.timeOfDay === 'number') this.world.timeOfDay = save.timeOfDay;
    if (save.fogHex) this.world.deserializeFog(save.fogHex);

    if (Array.isArray(save.discoveredShrines)) {
      this.interactables.shrines.forEach((s) => {
        if (save.discoveredShrines.includes(s.id)) {
          s.discovered = true;
          s.flame.material.color.set('#ff9e2c');
          s.flame.material.emissive.set('#ff5500');
          s.light.intensity = 2.5;
        }
      });
    }
    if (save.solarSolved) this.interactables.applySolarSolvedVisuals();
    if (save.mantraSolved) this.interactables.applyMantraSolvedVisuals();
    if (Array.isArray(save.collectedOres)) {
      this.interactables.ores.forEach((o) => {
        if (save.collectedOres.includes(o.id)) { o.collected = true; o.mesh.visible = false; }
      });
    }
    if (Array.isArray(save.cleansedTotems)) {
      this.interactables.totems.forEach((t) => {
        if (save.cleansedTotems.includes(t.id)) {
          this.interactables.applyTotemCleansedVisual(t);
        }
      });
    }
    if (Array.isArray(save.openedChests)) {
      this.interactables.chests.forEach((c) => {
        if (save.openedChests.includes(c.id)) {
          this.interactables.applyChestOpenedVisual(c);
        }
      });
    }
    if (Array.isArray(save.clearedBarriers)) {
      save.clearedBarriers.forEach((id) => {
        const b = this.world.barriers.get(id);
        if (b) {
          b.cleared = true;
          b.mesh.visible = false;
          if (b.collider) b.collider.active = false;
          if (b.hazard) b.hazard.active = false;
        }
      });
    }
    if (Array.isArray(save.defeatedBosses)) {
      this.bosses.forEach((b) => {
        if (save.defeatedBosses.includes(b.id)) { b.alive = false; b.group.visible = false; }
      });
    }
  }
}
