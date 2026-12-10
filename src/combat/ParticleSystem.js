import * as THREE from 'three';
import { MythicShaders } from '../../assets/shaders/MythicShaders.js';

/**
 * Lightweight 3D particle bursts and Brahmastra sky-beam VFX.
 */
export class ParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.ambientParticles = [];
    this.beams = [];
    this.shockwaves = [];
    this.decals = [];
    this.streaks = [];
    this._geo = new THREE.SphereGeometry(0.18, 6, 6);
    this._streakGeo = new THREE.BoxGeometry(0.08, 0.08, 1.3);
    this._matCache = new Map();
    this._ambientSpawnTimer = 0;
  }

  _getMat(color) {
    if (!this._matCache.has(color)) {
      this._matCache.set(color, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92 }));
    }
    return this._matCache.get(color);
  }

  emitBurst(x, y, z, color, count = 12, speed = 6, life = 0.5, scale = 1) {
    const mat = this._getMat(color);
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this._geo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = (0.4 + Math.random() * 0.8) * speed;
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: 1.5 + Math.random() * speed * 0.65,
        vz: Math.sin(angle) * spd,
        life,
        maxLife: life,
      });
    }
  }

  emitCone(origin, forwardDir, color, count = 18, speed = 13, life = 0.45) {
    const mat = this._getMat(color);
    const baseAngle = Math.atan2(forwardDir.x, forwardDir.z);
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this._geo, mat);
      mesh.position.set(origin.x, origin.y + 1.0, origin.z);
      mesh.scale.setScalar(1.3);
      this.scene.add(mesh);

      const spread = (Math.random() - 0.5) * 0.85;
      const a = baseAngle + spread;
      const spd = speed * (0.65 + Math.random() * 0.6);
      this.particles.push({
        mesh,
        vx: Math.sin(a) * spd,
        vy: (Math.random() - 0.3) * 2.2,
        vz: Math.cos(a) * spd,
        life,
        maxLife: life,
      });
    }
  }

  spawnCosmicBeam(x, y, z) {
    const mat = MythicShaders.createCosmicBeamMaterial();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 5.2, 34, 16, 1, true), mat);
    beam.position.set(x, y + 17, z);
    this.scene.add(beam);
    this.beams.push({ mesh: beam, mat, life: 1.4, maxLife: 1.4 });
  }

  spawnShockwaveRing(x, y, z, color = '#fbbf24', maxRadius = 6.5, life = 0.52) {
    const mat = MythicShaders.createShockwaveMaterial(color);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.14, z);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, mat, life, maxLife: life, maxRadius });
  }

  spawnGroundDecal(x, y, z, color = '#7c2d12', radius = 4.2, life = 4.5) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 20), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.08, z);
    this.scene.add(mesh);
    this.decals.push({ mesh, mat, life, maxLife: life });
  }

  spawnSlashWave(origin, dir, color = '#fde047', speed = 22, life = 0.42, scale = 1.0) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.9 * scale, 1.55 * scale, 16, 1, -Math.PI * 0.4, Math.PI * 0.8), mat);
    mesh.position.set(origin.x, origin.y + 1.15, origin.z);
    mesh.rotation.x = Math.PI / 2;
    mesh.rotation.z = -Math.atan2(dir.x, dir.z);
    this.scene.add(mesh);
    this.streaks.push({ mesh, mat, dir: dir.clone().normalize(), speed, life, maxLife: life });
  }

  spawnLightArrow(origin, dir) {
    const mat = new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.96 });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 6), mat);
    mesh.position.set(origin.x, origin.y + 1.25, origin.z);
    mesh.rotation.x = Math.PI / 2;
    mesh.rotation.z = -Math.atan2(dir.x, dir.z);
    this.scene.add(mesh);
    this.streaks.push({ mesh, mat, dir: dir.clone().normalize(), speed: 34, life: 0.5, maxLife: 0.5 });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 9.5 * dt;
      p.mesh.scale.setScalar(Math.max(0.05, (p.life / p.maxLife) * 1.2));
    }

    const now = performance.now() * 0.001;
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      b.mat.uniforms.uTime.value = now;
      b.mat.uniforms.uAlpha.value = Math.max(0, b.life / b.maxLife);
      if (b.life <= 0) {
        this.scene.remove(b.mesh);
        this.beams.splice(i, 1);
      }
    }

    for (let i = this.ambientParticles.length - 1; i >= 0; i--) {
      const a = this.ambientParticles[i];
      a.life -= dt;
      if (a.life <= 0) {
        this.scene.remove(a.mesh);
        this.ambientParticles.splice(i, 1);
        continue;
      }
      a.mesh.position.x += a.vx * dt;
      a.mesh.position.y += a.vy * dt + (a.flutter ? Math.sin(now * 5 + a.phase) * 0.6 * dt : 0);
      a.mesh.position.z += a.vz * dt;
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - s.life / s.maxLife;
      s.mesh.scale.setScalar(0.4 + p * s.maxRadius);
      s.mat.uniforms.uAlpha.value = 1 - p;
    }

    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        this.decals.splice(i, 1);
        continue;
      }
      d.mat.opacity = 0.45 * (d.life / d.maxLife);
    }

    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const st = this.streaks[i];
      st.life -= dt;
      if (st.life <= 0) {
        this.scene.remove(st.mesh);
        this.streaks.splice(i, 1);
        continue;
      }
      st.mesh.position.addScaledVector(st.dir, st.speed * dt);
      st.mat.opacity = st.life / st.maxLife;
    }
  }

  spawnFootstepEffect(pos, isWater = false) {
    if (!pos) return;
    if (isWater) {
      this.spawnShockwaveRing(pos.x, pos.y + 0.04, pos.z, '#7dd3fc', 1.35, 0.35);
    } else {
      this.emitBurst(pos.x, pos.y + 0.08, pos.z, '#d6c7a9', 2, 1.8, 0.24, 0.48);
    }
  }

  updateAmbient(dt, playerPos, regionName, isNight, sampleHeight) {
    this._ambientSpawnTimer += dt;
    if (this._ambientSpawnTimer < 0.14 || this.ambientParticles.length >= 42) return;
    this._ambientSpawnTimer = 0;

    const rx = playerPos.x + (Math.random() - 0.5) * 26;
    const rz = playerPos.z + (Math.random() - 0.5) * 26;
    const baseY = sampleHeight(rx, rz);

    if (regionName.includes('Agni')) {
      // Floating glowing embers
      const mat = this._getMat(Math.random() > 0.5 ? '#fb923c' : '#fde047');
      const mesh = new THREE.Mesh(this._geo, mat);
      mesh.position.set(rx, baseY + 0.4 + Math.random() * 1.2, rz);
      mesh.scale.setScalar(0.55);
      this.scene.add(mesh);
      this.ambientParticles.push({
        mesh,
        vx: (Math.random() - 0.5) * 0.9,
        vy: 1.4 + Math.random() * 1.2,
        vz: (Math.random() - 0.5) * 0.9,
        life: 2.2,
        flutter: true,
        phase: Math.random() * 6,
      });
    } else if (regionName.includes('Varuna')) {
      // Monsoon rain streaks + drifting mist motes
      const isRain = Math.random() < 0.65;
      const mat = this._getMat(isRain ? '#bae6fd' : '#7dd3fc');
      const mesh = new THREE.Mesh(isRain ? this._streakGeo : this._geo, mat);
      if (isRain) {
        mesh.rotation.z = Math.PI * 0.44;
        mesh.position.set(rx, baseY + 8.5 + Math.random() * 3.5, rz);
      } else {
        mesh.position.set(rx, baseY + 0.6 + Math.random() * 1.4, rz);
        mesh.scale.setScalar(1.25);
      }
      this.scene.add(mesh);
      this.ambientParticles.push({
        mesh,
        vx: isRain ? -1.4 : 0.9 + Math.random() * 0.6,
        vy: isRain ? -16.5 : 0.15,
        vz: isRain ? 0.5 : (Math.random() - 0.5) * 0.6,
        life: isRain ? 0.58 : 2.6,
        flutter: !isRain,
        phase: Math.random() * 6,
      });
    } else if (regionName.includes('Vayu')) {
      // Fast wind streaks
      const mat = this._getMat('#ddd6fe');
      const mesh = new THREE.Mesh(this._streakGeo, mat);
      mesh.position.set(rx, baseY + 1.2 + Math.random() * 2.5, rz);
      mesh.rotation.y = Math.PI * 0.25;
      this.scene.add(mesh);
      this.ambientParticles.push({
        mesh,
        vx: 7.5,
        vy: 0.1,
        vz: 7.5,
        life: 1.1,
        flutter: false,
        phase: 0,
      });
    } else if (regionName.includes('Dandaka') && isNight) {
      // Fireflies at night
      const mat = this._getMat('#bef264');
      const mesh = new THREE.Mesh(this._geo, mat);
      mesh.position.set(rx, baseY + 0.8 + Math.random() * 2.0, rz);
      mesh.scale.setScalar(0.5);
      this.scene.add(mesh);
      this.ambientParticles.push({
        mesh,
        vx: (Math.random() - 0.5) * 1.2,
        vy: (Math.random() - 0.5) * 0.4,
        vz: (Math.random() - 0.5) * 1.2,
        life: 2.8,
        flutter: true,
        phase: Math.random() * 6,
      });
    }
  }
}
