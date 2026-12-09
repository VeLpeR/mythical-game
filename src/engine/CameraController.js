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
    this.cameraMode = 'ots'; // 'ots' (God of War over-the-shoulder) | 'classic'
    this.offset = new THREE.Vector3(1.45, 4.1, 7.6);
    this.classicOffset = new THREE.Vector3(0, 14.5, 15.5);
    this.otsOffset = new THREE.Vector3(1.45, 4.1, 7.6);
    this.yawAngle = 0;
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
      this.controls.minDistance = 4.0;
      this.controls.maxDistance = 30;
      this.controls.maxPolarAngle = Math.PI * 0.48;
      this.controls.minPolarAngle = Math.PI * 0.12;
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

  setCameraMode(mode) {
    this.cameraMode = mode === 'classic' ? 'classic' : 'ots';
    this.offset.copy(this.cameraMode === 'ots' ? this.otsOffset : this.classicOffset);
  }

  toggleCameraMode() {
    this.setCameraMode(this.cameraMode === 'ots' ? 'classic' : 'ots');
    return this.cameraMode;
  }

  rotateYaw(deltaRad) {
    this.yawAngle += deltaRad;
  }

  getRotatedOffset() {
    const c = Math.cos(this.yawAngle);
    const s = Math.sin(this.yawAngle);
    return new THREE.Vector3(
      this.offset.x * c + this.offset.z * s,
      this.offset.y,
      -this.offset.x * s + this.offset.z * c
    );
  }

  getHorizontalBasis() {
    // Camera looks from rotated offset toward target (0,0,0), so forward = (-sin, -cos) when offset = (0, y, +z)
    const rot = this.getRotatedOffset();
    const fx = -rot.x;
    const fz = -rot.z;
    const len = Math.hypot(fx, fz) || 1;
    const forwardX = fx / len;
    const forwardZ = fz / len;
    // Right vector = forward x up(0,1,0) = (-forwardZ, forwardX)
    return {
      forwardX,
      forwardZ,
      rightX: -forwardZ,
      rightZ: forwardX,
    };
  }

  snapTo(targetPos) {
    const isOts = this.cameraMode === 'ots';
    const basis = this.getHorizontalBasis();
    const lookY = isOts ? 1.55 : 1.1;
    this.currentLook.copy(targetPos);
    if (isOts) {
      this.currentLook.x += basis.forwardX * 1.4;
      this.currentLook.z += basis.forwardZ * 1.4;
    }
    const desiredPos = targetPos.clone().addScaledVector(this.getRotatedOffset(), this.zoom);
    if (this.controls) {
      this.controls.setLookAt(
        desiredPos.x, desiredPos.y, desiredPos.z,
        this.currentLook.x, this.currentLook.y + lookY, this.currentLook.z,
        false
      );
      this.controls.update(0);
    } else {
      this.camera.position.copy(desiredPos);
      this.camera.lookAt(this.currentLook.x, this.currentLook.y + lookY, this.currentLook.z);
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

    const isOts = this.cameraMode === 'ots';
    const desiredFov = isOts ? (this.lockedTarget ? 41 : 45) : 52;
    if (Math.abs(this.camera.fov - desiredFov) > 0.05) {
      this.camera.fov += (desiredFov - this.camera.fov) * Math.min(1, 8 * dt);
      this.camera.updateProjectionMatrix();
    }

    // Soft target lock-on biases look point slightly toward locked enemy/boss
    const basis = this.getHorizontalBasis();
    const lookGoal = targetPos.clone();
    if (isOts && !this.lockedTarget) {
      lookGoal.x += basis.forwardX * 1.4;
      lookGoal.z += basis.forwardZ * 1.4;
    }
    if (this.lockedTarget) {
      const dist = targetPos.distanceTo(this.lockedTarget.position);
      if (dist > 28) {
        this.lockedTarget = null;
      } else {
        lookGoal.lerp(this.lockedTarget.position, isOts ? 0.42 : 0.32);
      }
    }

    const lerpFactor = 1 - Math.exp(-9.0 * dt);
    this.currentLook.lerp(lookGoal, lerpFactor);

    this._desiredCamPos.copy(targetPos).addScaledVector(this.getRotatedOffset(), this.zoom);
    if (this.lockedTarget) {
      // Shift camera slightly behind player opposite the locked target
      const away = new THREE.Vector3().subVectors(targetPos, this.lockedTarget.position);
      away.y = 0;
      if (away.lengthSq() > 0.1) {
        away.normalize();
        const distBack = isOts ? 7.4 : 13.5;
        const heightUp = isOts ? 3.8 : 11.5;
        const sideOffset = isOts ? 1.2 : 0;
        this._desiredCamPos.x = targetPos.x + away.x * distBack * this.zoom - away.z * sideOffset;
        this._desiredCamPos.z = targetPos.z + away.z * distBack * this.zoom + away.x * sideOffset;
        this._desiredCamPos.y = targetPos.y + heightUp * this.zoom;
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

    const lookY = isOts ? 1.55 : 1.1;
    if (this.controls) {
      this.controls.setLookAt(
        this._desiredCamPos.x, this._desiredCamPos.y, this._desiredCamPos.z,
        this.currentLook.x, this.currentLook.y + lookY, this.currentLook.z,
        true
      );
      this.controls.update(dt);
    } else {
      this.camera.position.lerp(this._desiredCamPos, lerpFactor);
      this.camera.lookAt(this.currentLook.x, this.currentLook.y + lookY, this.currentLook.z);
    }
  }
}
