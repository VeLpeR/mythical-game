import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ECSWorld } from './ECS.js';
import { AssetManager } from './AssetManager.js';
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
    this.camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.5, 440);
    this.cameraCtrl = new CameraController(this.camera, canvas);

    // Post-processing pipeline (RenderPass + subtle UnrealBloomPass + OutputPass)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.34, // subtle strength for Astras & Agni-Kund shrines
      0.42,
      0.84
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.ecs = new ECSWorld();
    this.assets = new AssetManager();
    this.input = new InputManager(canvas);
    this.physics = new PhysicsSystem(184);
    this.world = new WorldBuilder(this.scene, this.physics, this.assets);
    this.particles = new ParticleSystem(this.scene);
    this.audio = new AudioEngine();
    this.floatingText = new FloatingTextSystem(this.camera);
    this.hitStopTimer = 0;
    this.combat = new CombatSystem(this.particles, this.audio, this.cameraCtrl, this.floatingText, (sec) => this.triggerHitStop(sec));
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
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
    );
    this.hoverReticle.rotation.x = -Math.PI / 2;
    this.hoverReticle.visible = false;
    this.scene.add(this.hoverReticle);

    this._aimRaycaster = new THREE.Raycaster();
    this._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.mouseWorldPos = new THREE.Vector3();
    this.hoveredTarget = null;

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
      onFastTravel: (shrine) => this.fastTravelTo(shrine),
      onClose: () => this._syncInputLock(),
    });

    this.running = false;
    this._lastTime = 0;
    this._fpsSmooth = 60;
    this._autoSaveTimer = 0;
    this._hazardTickTimer = 0;
    this._dawnRegenTimer = 0;
    this._activeShrine = null;

    this._bindGlobalEvents();
    this._buildWorldAndEntities();
  }

  _bindGlobalEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if (this.composer) this.composer.setSize(window.innerWidth, window.innerHeight);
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
      this.saveGame();
      this.hud.toast('Chronicle saved!');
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
      ['asura_scout', -7, 4], ['asura_scout', 7, 4], ['asura_scout', 0, -14], ['rakshasa', 0, -22],
      // Dandaka Forest Patrol Squads
      ['asura_scout', -46, 48], ['rakshasa', -52, 52], ['rakshasa', -72, 68], ['asura_scout', -94, 80],
      // Agni Volcanic Ridge Squads
      ['agni_imp', -64, -46], ['agni_imp', -82, -62], ['rakshasa', -88, -68], ['agni_imp', -106, -74],
      // Varuna Sunken Temple Squads
      ['jala_serpent', 64, 54], ['jala_serpent', 80, 46], ['asura_scout', 86, 60], ['jala_serpent', 106, 76],
      // Vayu Floating Cliffs Squads
      ['vayu_harpy', 72, -52], ['vayu_harpy', 86, -66], ['vayu_harpy', 104, -74], ['asura_scout', 92, -62],
      // Patala-Durga Citadel Guard Squad
      ['rakshasa', -12, -98], ['rakshasa', 12, -98], ['agni_imp', -6, -106], ['vayu_harpy', 6, -106],
      // Night-Time Rakshasa Ambush Squads
      ['rakshasa', -26, 26, { ambushNight: true }],
      ['rakshasa', 26, 26, { ambushNight: true }],
      ['rakshasa', -42, -32, { ambushNight: true }],
    ];
    enemySpawns.forEach(([type, x, z, tag]) => {
      this.enemies.push(new Enemy(this.scene, this.physics, type, x, z, tag || null, this.assets));
    });

    // Bosses & Mini-Bosses
    Object.keys(BOSS_CONFIGS).forEach((bId) => {
      this.bosses.push(new Boss(this.scene, this.physics, bId, this.assets));
    });

    this.ui.showTitle(SaveSystem.hasSave());
  }

  startGame(loadSaved = false) {
    this.audio.init();
    this.ui.hideTitle();
    this.hud.show();

    if (loadSaved) {
      const save = SaveSystem.load();
      if (save) {
        this._applySaveData(save);
        this.hud.toast('Chronicle resumed from sacred memory.');
      }
    } else {
      this.hud.toast('Gurukul is under siege! Speak with Acharya Vashistha [E].');
    }

    this.cameraCtrl.snapTo(this.player.position);
    this.running = true;
    this._lastTime = performance.now();
    requestAnimationFrame((t) => this._loop(t));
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
  }

  _update(dt) {
    this._handleGlobalToggles();

    const modalOpen = this._isAnyModalOpen();
    this._syncInputLock();

    this.floatingText.update(dt);

    if (modalOpen) {
      this.world.update(dt);
      this.particles.update(dt);
      return;
    }

    // Hit-stop (freeze frame) keeps camera shake responsive while pausing combat frames briefly
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      this.cameraCtrl.update(dt, this.player.position, this.world.occluders);
      return;
    }

    // Always update world shaders & particles smoothly
    this.world.update(dt);
    this.particles.update(dt);

    // Camera zoom
    if (this.input.wheelDelta !== 0) {
      this.cameraCtrl.adjustZoom(this.input.wheelDelta);
    }

    // Player update
    this.player.update(dt, this.input, this.world.isDawn(), this.cameraCtrl.lockedTarget);
    this.cameraCtrl.update(dt, this.player.position, this.world.occluders);

    // Update Lock-On & Mouse Hover Reticles
    this._updateCursorAim();
    const locked = this.cameraCtrl.lockedTarget;
    if (locked && locked.alive) {
      this.lockReticle.visible = true;
      this.lockReticle.position.set(locked.position.x, locked.position.y + 0.2, locked.position.z);
      this.lockReticle.rotation.z += dt * 2.5;
    } else {
      this.lockReticle.visible = false;
    }

    if (this.hoveredTarget && this.hoveredTarget.alive && this.hoveredTarget !== locked) {
      this.hoverReticle.visible = true;
      this.hoverReticle.position.set(this.hoveredTarget.position.x, this.hoveredTarget.position.y + 0.18, this.hoveredTarget.position.z);
    } else {
      this.hoverReticle.visible = false;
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
    this._hazardTickTimer += dt;
    if (this._hazardTickTimer >= 0.5) {
      this._hazardTickTimer = 0;
      const hits = this.physics.queryHazards(this.player.position.x, this.player.position.z);
      if (hits.length > 0) {
        const res = this.player.takeDamage(hits[0].damagePerSec * 0.5);
        if (res.hit && this.player.hp <= 0) this._handlePlayerDefeat();
      }
    }

    // Player Combat Inputs
    this._handlePlayerActions();

    // Update NPCs, Interactables, Enemies, Bosses
    for (const npc of this.npcs) npc.update(dt, this.player.position);
    this.interactables.update(dt, this.player, this.particles);

    const isNight = this.world.isNight();
    let enemiesInAggro = false;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      if (enemy.state === 'chase' || enemy.state === 'windup') enemiesInAggro = true;
      enemy.update(dt, this.player, isNight, (atkEnemy, dmg) => {
        const outcome = this.combat.handleIncomingAttack(this.player, atkEnemy, dmg, () => this._handlePlayerDefeat());
        if (outcome === 'parried') this.hud.toast('PARRIED! +22 Tapas');
      });
    }

    let activeBoss = null;
    for (const boss of this.bosses) {
      if (!boss.alive) continue;
      boss.update(dt, this.player, (atkBoss, dmg) => {
        const outcome = this.combat.handleIncomingAttack(this.player, atkBoss, dmg, () => this._handlePlayerDefeat());
        if (outcome === 'parried') this.hud.toast('BOSS PARRIED! +22 Tapas');
      });
      if (boss.activeEncounter) {
        activeBoss = boss;
        enemiesInAggro = true;
      }
    }

    this.astraSystem.update(dt, this.enemies, this.bosses, (killed) => this._onTargetKilled(killed));
    this.audio.update(dt, enemiesInAggro, Boolean(activeBoss));

    const regionName = this.world.getCurrentRegion(this.player.position.x, this.player.position.z);
    this.particles.updateAmbient(dt, this.player.position, regionName, isNight, (x, z) => this.world.sampleHeight(x, z));

    // Nearest interaction prompt
    const nearest = this._findNearestInteraction();
    this.hud.update(
      this.player,
      this.world,
      this.questManager,
      this.interactables,
      activeBoss,
      nearest ? nearest.prompt : null,
      this._fpsSmooth
    );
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
        this.minimap.openWorldMap(this.world, this.player, this.interactables);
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
    // Weapon switching 1-5
    if (this.input.wasPressed('Digit1')) this.player.selectWeaponBySlot(0);
    if (this.input.wasPressed('Digit2')) this.player.selectWeaponBySlot(1);
    if (this.input.wasPressed('Digit3')) this.player.selectWeaponBySlot(2);
    if (this.input.wasPressed('Digit4')) this.player.selectWeaponBySlot(3);
    if (this.input.wasPressed('Digit5')) this.player.selectWeaponBySlot(4);

    // Dodge Roll
    if (this.input.wasPressed('Space')) {
      if (this.player.startDodge(this.input.getMovementVector())) {
        this.particles.emitBurst(this.player.position.x, this.player.position.y + 0.5, this.player.position.z, '#e2e8f0', 6, 4, 0.25);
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

    // Melee Light & Heavy with Direct Mouse Raycast Aiming & Soft Snap-Targeting
    const aimTarget = this.cameraCtrl.lockedTarget || this.hoveredTarget;
    const aimPoint = aimTarget ? aimTarget.position : this.mouseWorldPos;
    if (this.input.wasMousePressed(0)) {
      this.combat.performMeleeAttack(this.player, this.enemies, this.bosses, false, (k) => this._onTargetKilled(k), aimPoint, aimTarget);
      this._checkCombatTotemCleanse();
    } else if (this.input.wasMousePressed(2) || this.input.wasPressed('KeyK')) {
      this.combat.performMeleeAttack(this.player, this.enemies, this.bosses, true, (k) => this._onTargetKilled(k), aimPoint, aimTarget);
      this._checkCombatTotemCleanse();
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
      this.shrineUI.open(target.data, this.player, this.interactables.shrines);
      this._syncInputLock();
    } else if (target.type === 'mirror') {
      const solved = this.interactables.rotateMirror(target.data);
      this.audio.playParry();
      if (solved) {
        this.hud.toast('Solar Mirrors Aligned! Return to Tvashta with 3 Meteorite Ores.');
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
      target.data.cleansed = true;
      target.data.mesh.material.emissive.set('#22c55e');
      target.data.mesh.material.color.set('#166534');
      if (this.questManager.sideQuests.vanara === 'available') this.questManager.sideQuests.vanara = 'active';
      this.particles.emitBurst(target.data.x, target.data.y + 1.5, target.data.z, '#4ade80', 18, 7, 0.5);
      this.audio.playShrineBell();
      const count = this.interactables.totems.filter((t) => t.cleansed).length;
      this.hud.toast(`Corrupted Totem Purified (${count}/3)!`);
    }
  }

  _updateCursorAim() {
    this._groundPlane.constant = -this.player.position.y;
    this._aimRaycaster.setFromCamera(this.input.mouseNDC, this.camera);
    const hit = this._aimRaycaster.ray.intersectPlane(this._groundPlane, this.mouseWorldPos);
    if (!hit) {
      this.hoveredTarget = null;
      return;
    }

    let best = null;
    let bestDist = 4.0;
    const candidates = [...this.bosses, ...this.enemies];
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
    const cleaned = this.interactables.cleanseTotemsInRange(this.player.position.x, this.player.position.z, 4.2);
    if (cleaned > 0) {
      if (this.questManager.sideQuests.vanara === 'available') this.questManager.sideQuests.vanara = 'active';
      this.audio.playShrineBell();
      const total = this.interactables.totems.filter((t) => t.cleansed).length;
      this.hud.toast(`Corrupted Totem Shattered (${total}/3)!`);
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
    this.shrineUI.open(this._activeShrine || this.interactables.shrines[0], this.player, this.interactables.shrines);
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
      if (!t.alive) continue;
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
  }

  saveGame() {
    SaveSystem.save({
      player: this.player.serialize(),
      quests: this.questManager.serialize(),
      timeOfDay: this.world.timeOfDay,
      discoveredShrines: this.interactables.shrines.filter((s) => s.discovered).map((s) => s.id),
      solarSolved: this.interactables.solarSolved,
      mantraSolved: this.interactables.mantraSolved,
      collectedOres: this.interactables.ores.filter((o) => o.collected).map((o) => o.id),
      cleansedTotems: this.interactables.totems.filter((t) => t.cleansed).map((t) => t.id),
      clearedBarriers: Array.from(this.world.barriers.values()).filter((b) => b.cleared).map((b) => b.id),
      defeatedBosses: this.bosses.filter((b) => !b.alive).map((b) => b.id),
    });
  }

  _applySaveData(save) {
    this.player.deserialize(save.player);
    this.questManager.deserialize(save.quests);
    if (typeof save.timeOfDay === 'number') this.world.timeOfDay = save.timeOfDay;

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
    if (save.solarSolved) this.interactables.solarSolved = true;
    if (save.mantraSolved) this.interactables.mantraSolved = true;
    if (Array.isArray(save.collectedOres)) {
      this.interactables.ores.forEach((o) => {
        if (save.collectedOres.includes(o.id)) { o.collected = true; o.mesh.visible = false; }
      });
    }
    if (Array.isArray(save.cleansedTotems)) {
      this.interactables.totems.forEach((t) => {
        if (save.cleansedTotems.includes(t.id)) {
          t.cleansed = true;
          t.mesh.material.emissive.set('#22c55e');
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
