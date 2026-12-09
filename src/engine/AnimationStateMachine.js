import * as THREE from 'three';

/**
 * Skeletal AnimationStateMachine wrapping THREE.AnimationMixer with smooth
 * cross-fade blending (fadeToAction) across locomotion & combat states.
 */
export class AnimationStateMachine {
  constructor(root, clipsMap) {
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = new Map();
    this.currentName = null;
    this.lockedUntil = 0;

    if (clipsMap) {
      if (Array.isArray(clipsMap)) {
        clipsMap.forEach((clip) => this._registerClip(clip.name, clip));
      } else {
        Object.entries(clipsMap).forEach(([name, clip]) => this._registerClip(name, clip));
      }
    }

    if (this.actions.has('Idle')) {
      this.fadeToAction('Idle', 0.01);
    }
  }

  _registerClip(name, clip) {
    if (!clip) return;
    const action = this.mixer.clipAction(clip);
    this.actions.set(name, action);
  }

  fadeToAction(name, duration = 0.16, loopOnce = false, force = false) {
    const next = this.actions.get(name);
    if (!next) return false;
    if (!force && this.currentName === name) return true;

    const prev = this.currentName ? this.actions.get(this.currentName) : null;

    if (loopOnce) {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
      const clipDur = next.getClip().duration || 0.35;
      this.lockedUntil = performance.now() * 0.001 + clipDur * 0.85;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = false;
    }

    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
    if (prev && prev !== next) {
      prev.crossFadeTo(next, duration, true);
    }
    this.currentName = name;
    return true;
  }

  isLocked() {
    return performance.now() * 0.001 < this.lockedUntil;
  }

  update(dt) {
    this.mixer.update(dt);
  }
}
