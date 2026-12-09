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

  hasAction(name) {
    return this.actions.has(name);
  }

  _resolveActionName(name) {
    if (this.actions.has(name)) return name;
    const fallbacks = {
      Sprint: ['Run', 'Walk', 'Idle'],
      Run: ['Walk', 'Sprint', 'Idle'],
      Walk: ['Run', 'Idle'],
      LightAttack_2: ['LightAttack_1', 'HeavySlam'],
      LightAttack_3: ['LightAttack_1', 'HeavySlam'],
      HeavySlam: ['LightAttack_1'],
      CastAstra: ['LightAttack_1', 'Idle'],
      DodgeRoll: ['Sprint', 'Run'],
      ParryStance: ['Idle'],
      HitReact: ['Idle'],
    };
    const candidates = fallbacks[name];
    if (!candidates) return null;
    for (const c of candidates) {
      if (this.actions.has(c)) return c;
    }
    return null;
  }

  fadeToAction(name, duration = 0.16, loopOnce = false, force = false) {
    const resolved = this._resolveActionName(name);
    const next = resolved ? this.actions.get(resolved) : null;
    if (!next) return false;
    if (!force && this.currentName === resolved) return true;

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
    this.currentName = resolved;
    return true;
  }

  isLocked() {
    return performance.now() * 0.001 < this.lockedUntil;
  }

  update(dt) {
    this.mixer.update(dt);
  }
}
