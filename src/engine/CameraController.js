import * as THREE from 'three';
import CameraControls from 'camera-controls';

CameraControls.install({ THREE });

/**
 * Damped 3rd-person CameraController powered by yomotsu/camera-controls
 * with soft target lock-on, wall/structure collision avoidance, and directional shake.
 */
export class CameraController {
  constructor(camera, domElement = null) {
    this.camera = camera;
    this.offset = new THREE.Vector3(0, 14.5, 15.5);
    this.currentLook = new THREE.Vector3();
    this.zoom = 1.0;
    this.shakeIntensity = 0;
    this.shakeDir = new THREE.Vector3();
    this.initialized = false;
    this.lockedTarget = null;

    this.controls = domElement ? new CameraControls(camera, domElement) : null;
    if (this.controls) {
      this.controls.dampingFactor = 0.12;
      this.controls.draggingDampingFactor = 0.2;
      this.controls.minDistance = 9;
      this.controls.maxDistance = 28;
      this.controls.maxPolarAngle = Math.PI * 0.44;
      this.controls.minPolarAngle = Math.PI * 0.16;
      // Leave left/right/middle mouse free for combat & lock-on
      this.controls.mouseButtons.left = CameraControls.ACTION.NONE;
      this.controls.mouseButtons.right = CameraControls.ACTION.NONE;
      this.controls.mouseButtons.middle = CameraControls.ACTION.NONE;
      this.controls.mouseButtons.wheel = CameraControls.ACTION.DOLLY;
    }

    this._raycaster = new THREE.Raycaster();
    this._desiredCamPos = new THREE.Vector3();
  }

  setLockTarget(target) {
    this.lockedTarget = target && target.alive ? target : null;
  }

  addShake(amount, dirX = 0, dirZ = 0) {
    this.shakeIntensity = Math.min(1.8, this.shakeIntensity + amount);
    if (dirX !== 0 || dirZ !== 0) {
      this.shakeDir.set(dirX, 0, dirZ).normalize();
    } else {
      this.shakeDir.set(0, 0, 0);
    }
  }

  adjustZoom(delta) {
    this.zoom = THREE.MathUtils.clamp(this.zoom + delta * 0.08, 0.7, 1.45);
  }

  snapTo(targetPos) {
    this.currentLook.copy(targetPos);
    const desiredPos = targetPos.clone().addScaledVector(this.offset, this.zoom);
    if (this.controls) {
      this.controls.setLookAt(
        desiredPos.x, desiredPos.y, desiredPos.z,
        targetPos.x, targetPos.y + 1.2, targetPos.z,
        false
      );
    } else {
      this.camera.position.copy(desiredPos);
      this.camera.lookAt(this.currentLook);
    }
    this.initialized = true;
  }

  update(dt, targetPos, occluders = []) {
    if (!this.initialized) {
      this.snapTo(targetPos);
      return;
    }

    if (this.lockedTarget && !this.lockedTarget.alive) {
      this.lockedTarget = null;
    }

    // Soft target lock-on biases look point slightly toward locked enemy/boss
    const lookGoal = targetPos.clone();
    if (this.lockedTarget) {
      const dist = targetPos.distanceTo(this.lockedTarget.position);
      if (dist > 28) {
        this.lockedTarget = null;
      } else {
        lookGoal.lerp(this.lockedTarget.position, 0.32);
      }
    }

    const lerpFactor = 1 - Math.exp(-9.0 * dt);
    this.currentLook.lerp(lookGoal, lerpFactor);

    this._desiredCamPos.copy(this.currentLook).addScaledVector(this.offset, this.zoom);
    if (this.lockedTarget) {
      // Shift camera slightly behind player opposite the locked target
      const away = new THREE.Vector3().subVectors(targetPos, this.lockedTarget.position);
      away.y = 0;
      if (away.lengthSq() > 0.1) {
        away.normalize();
        this._desiredCamPos.x = targetPos.x + away.x * 13.5 * this.zoom;
        this._desiredCamPos.z = targetPos.z + away.z * 13.5 * this.zoom;
        this._desiredCamPos.y = targetPos.y + 11.5 * this.zoom;
      }
    }

    // Wall / structure collision avoidance raycast
    if (occluders.length > 0) {
      const origin = new THREE.Vector3(targetPos.x, targetPos.y + 1.5, targetPos.z);
      const dir = new THREE.Vector3().subVectors(this._desiredCamPos, origin);
      const maxDist = dir.length();
      if (maxDist > 1) {
        dir.normalize();
        this._raycaster.set(origin, dir);
        this._raycaster.far = maxDist;
        const hits = this._raycaster.intersectObjects(occluders, true);
        if (hits.length > 0 && hits[0].distance > 2.2) {
          this._desiredCamPos.copy(origin).addScaledVector(dir, hits[0].distance - 0.6);
        }
      }
    }

    if (this.shakeIntensity > 0.005) {
      const s = this.shakeIntensity;
      const osc = Math.sin(performance.now() * 0.075);
      this._desiredCamPos.x += this.shakeDir.x * s * osc * 0.85 + (Math.random() - 0.5) * s * 0.55;
      this._desiredCamPos.y += (Math.random() - 0.5) * s * 0.45;
      this._desiredCamPos.z += this.shakeDir.z * s * osc * 0.85 + (Math.random() - 0.5) * s * 0.55;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 3.2);
    }

    if (this.controls) {
      this.controls.setLookAt(
        this._desiredCamPos.x, this._desiredCamPos.y, this._desiredCamPos.z,
        this.currentLook.x, this.currentLook.y + 1.1, this.currentLook.z,
        true
      );
      this.controls.update(dt);
    } else {
      this.camera.position.lerp(this._desiredCamPos, lerpFactor);
      this.camera.lookAt(this.currentLook.x, this.currentLook.y + 1.1, this.currentLook.z);
    }
  }
}
