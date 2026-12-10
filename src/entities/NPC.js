import * as THREE from 'three';
import { AnimationStateMachine } from '../engine/AnimationStateMachine.js';

/**
 * Interactive mythic NPCs with rigged skeletal animations & optional .glb loading.
 */
export class NPC {
  constructor(scene, physics, config, assets = null) {
    this.id = config.id;
    this.name = config.name;
    this.role = config.role;
    this.dialogueId = config.dialogueId;
    this.assets = assets;
    this.position = new THREE.Vector3(config.x, physics.getHeightAt(config.x, config.z), config.z);
    this.interactRadius = 3.6;

    this.group = new THREE.Group();
    this.group.position.copy(this.position);

    if (assets) {
      const rig = assets.buildRiggedCharacter({
        scale: 1.02,
        bodyColor: config.color || '#facc15',
        skinColor: config.skinColor || '#d49a6a',
        accentColor: '#fde047',
        horns: false,
      });
      this.rigRoot = rig.root;
      this.animSM = new AnimationStateMachine(this.rigRoot, rig.clips);
      this.group.add(this.rigRoot);
    } else {
      const robe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.58, 1.35, 10),
        new THREE.MeshStandardMaterial({ color: config.color || '#facc15', roughness: 0.7 })
      );
      robe.position.y = 0.85;
      robe.castShadow = true;
      this.group.add(robe);
    }

    // Floating golden quest indicator halo
    this.halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.05, 8, 20),
      new THREE.MeshBasicMaterial({ color: '#fde047' })
    );
    this.halo.rotation.x = Math.PI / 2;
    this.halo.position.y = 2.45;
    this.group.add(this.halo);

    if (assets) {
      this.group.add(assets.createContactShadow(0.75));
    }

    scene.add(this.group);
    physics.addCircleCollider(config.x, config.z, 0.65);
    this._tryLoadCustomGLB();
  }

  async _tryLoadCustomGLB() {
    if (!this.assets) return;
    const loaded = await this.assets.loadModelBySlug('characters', `npc_${this.id}`, { targetHeight: 1.85 });
    if (!loaded) return;
    if (this.rigRoot) this.group.remove(this.rigRoot);
    this.rigRoot = loaded.scene;
    this.group.add(this.rigRoot);
    const clips = this.assets.mergeAnimationClips(loaded.animations || []);
    this.animSM = new AnimationStateMachine(this.rigRoot, clips);
  }

  update(dt, playerPos, badgeState = 'available') {
    const t = performance.now() * 0.003;
    this.halo.position.y = 2.42 + Math.sin(t) * 0.1;
    this.halo.rotation.z += dt * (badgeState === 'ready' ? 3.2 : 1.5);

    if (badgeState === 'ready') {
      this.halo.visible = true;
      this.halo.material.color.set('#38bdf8');
      this.halo.scale.setScalar(1.15 + Math.sin(t * 2.5) * 0.16);
    } else if (badgeState === 'completed') {
      this.halo.visible = true;
      this.halo.material.color.set('#64748b');
      this.halo.scale.setScalar(0.75);
    } else if (badgeState === 'active') {
      this.halo.visible = true;
      this.halo.material.color.set('#fb923c');
      this.halo.scale.setScalar(0.95);
    } else {
      this.halo.visible = true;
      this.halo.material.color.set('#fde047');
      this.halo.scale.setScalar(1.0);
    }

    if (this.animSM) this.animSM.update(dt);

    const dist = this.position.distanceTo(playerPos);
    if (dist < 8) {
      this.group.rotation.y = Math.atan2(playerPos.x - this.position.x, playerPos.z - this.position.z);
    }
  }
}
