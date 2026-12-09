import RAPIER from '@dimforge/rapier3d-compat';

/**
 * Hybrid PhysicsSystem combining @dimforge/rapier3d-compat kinematic character
 * grounding (smooth stairs, slopes, bridges) with deterministic circle/hazard queries.
 */
export class PhysicsSystem {
  constructor(worldHalfSize = 115) {
    this.worldHalfSize = worldHalfSize;
    this.colliders = []; // { id, x, z, radius, type, active }
    this.hazards = [];   // { id, x, z, radius, element, damagePerSec, active }
    this.heightSampler = () => 0;

    this.cellSize = 10;
    this._spatialGrid = new Map();
    this._queryStamp = 1;

    this.rapierReady = false;
    this.rapierWorld = null;
    this.charController = null;
    this.playerCollider = null;
    this.playerBody = null;
  }

  _cellKey(cx, cz) {
    return `${cx},${cz}`;
  }

  _insertColliderIntoGrid(col) {
    const pad = col.radius + 1;
    const minX = Math.floor((col.x - pad) / this.cellSize);
    const maxX = Math.floor((col.x + pad) / this.cellSize);
    const minZ = Math.floor((col.z - pad) / this.cellSize);
    const maxZ = Math.floor((col.z + pad) / this.cellSize);
    for (let cz = minZ; cz <= maxZ; cz++) {
      for (let cx = minX; cx <= maxX; cx++) {
        const key = this._cellKey(cx, cz);
        let bucket = this._spatialGrid.get(key);
        if (!bucket) {
          bucket = [];
          this._spatialGrid.set(key, bucket);
        }
        bucket.push(col);
      }
    }
  }

  async initRapier(startX = 0, startZ = 26) {
    try {
      await RAPIER.init();
      this.rapierWorld = new RAPIER.World({ x: 0.0, y: -20.0, z: 0.0 });

      // Kinematic Character Controller for stairs, slopes & temple bridges
      this.charController = this.rapierWorld.createCharacterController(0.12);
      this.charController.setUp({ x: 0, y: 1, z: 0 });
      this.charController.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
      this.charController.enableAutostep(0.85, 0.32, true);
      this.charController.enableSnapToGround(0.55);

      const startY = this.getHeightAt(startX, startZ) + 0.9;
      const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(startX, startY, startZ);
      this.playerBody = this.rapierWorld.createRigidBody(bodyDesc);
      const colDesc = RAPIER.ColliderDesc.capsule(0.45, 0.55);
      this.playerCollider = this.rapierWorld.createCollider(colDesc, this.playerBody);

      // Register existing static obstacles into Rapier world
      for (const c of this.colliders) {
        if (c.active) this._addRapierStaticCylinder(c);
      }

      this.rapierReady = true;
    } catch (err) {
      console.warn('Rapier WASM init fallback to deterministic physics:', err);
      this.rapierReady = false;
    }
  }

  _addRapierStaticCylinder(c) {
    if (!this.rapierWorld) return;
    const h = this.getHeightAt(c.x, c.z);
    const body = this.rapierWorld.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(c.x, h + 2.0, c.z)
    );
    const col = this.rapierWorld.createCollider(RAPIER.ColliderDesc.cylinder(2.2, c.radius), body);
    c._rapierBody = body;
    c._rapierCollider = col;
  }

  setHeightSampler(fn) {
    this.heightSampler = fn;
  }

  getHeightAt(x, z) {
    return this.heightSampler(x, z);
  }

  addCircleCollider(x, z, radius, id = null, type = 'solid') {
    const col = { id, x, z, radius, type, active: true, _stamp: 0 };
    this.colliders.push(col);
    this._insertColliderIntoGrid(col);
    if (this.rapierReady) this._addRapierStaticCylinder(col);
    return col;
  }

  setColliderActive(col, active) {
    if (!col) return;
    col.active = active;
    if (col._rapierCollider) {
      col._rapierCollider.setEnabled(active);
    }
  }

  addHazard(x, z, radius, element, damagePerSec, id = null) {
    const haz = { id, x, z, radius, element, damagePerSec, active: true };
    this.hazards.push(haz);
    return haz;
  }

  movePlayerKinematic(pos, desiredDelta, radius) {
    if (this.rapierReady && this.charController && this.playerCollider) {
      this.playerBody.setTranslation({ x: pos.x, y: pos.y + 0.9, z: pos.z }, true);
      this.charController.computeColliderMovement(this.playerCollider, {
        x: desiredDelta.x,
        y: desiredDelta.y || 0,
        z: desiredDelta.z,
      });
      const corrected = this.charController.computedMovement();
      pos.x += corrected.x;
      pos.z += corrected.z;
      this.rapierWorld.step();
    } else {
      pos.x += desiredDelta.x;
      pos.z += desiredDelta.z;
    }
    this.resolveMovement(pos, radius);
  }

  resolveMovement(pos, radius, ignoreBarriers = false) {
    const limit = this.worldHalfSize - radius;
    if (pos.x < -limit) pos.x = -limit;
    if (pos.x > limit) pos.x = limit;
    if (pos.z < -limit) pos.z = -limit;
    if (pos.z > limit) pos.z = limit;

    const stamp = ++this._queryStamp;
    const searchPad = radius + 5;
    const minX = Math.floor((pos.x - searchPad) / this.cellSize);
    const maxX = Math.floor((pos.x + searchPad) / this.cellSize);
    const minZ = Math.floor((pos.z - searchPad) / this.cellSize);
    const maxZ = Math.floor((pos.z + searchPad) / this.cellSize);

    for (let cz = minZ; cz <= maxZ; cz++) {
      for (let cx = minX; cx <= maxX; cx++) {
        const bucket = this._spatialGrid.get(this._cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const c = bucket[i];
          if (c._stamp === stamp) continue;
          c._stamp = stamp;
          if (!c.active) continue;
          if (ignoreBarriers && c.type === 'barrier') continue;
          const dx = pos.x - c.x;
          const dz = pos.z - c.z;
          const minDist = radius + c.radius;
          const distSq = dx * dx + dz * dz;
          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq) || 0.0001;
            const push = minDist - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          }
        }
      }
    }

    pos.y = this.getHeightAt(pos.x, pos.z);
  }

  queryHazards(x, z) {
    const activeHits = [];
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      if (!h.active) continue;
      const dx = x - h.x;
      const dz = z - h.z;
      if (dx * dx + dz * dz <= h.radius * h.radius) {
        activeHits.push(h);
      }
    }
    return activeHits;
  }
}
