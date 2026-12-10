import * as THREE from 'three';

const ELEMENT_COLORS = {
  physical: '#fde047',
  fire: '#ef4444',
  agneyastra: '#ef4444',
  water: '#38bdf8',
  varunastra: '#38bdf8',
  wind: '#34d399',
  vayavyastra: '#34d399',
  poison: '#34d399',
  brahmastra: '#fef9c3',
  parry: '#fde047',
  armor: '#e2e8f0',
  playerHit: '#f87171',
};

/**
 * Projects 3D world damage numbers & status callouts onto a lightweight 2D HTML layer.
 */
export class FloatingTextSystem {
  constructor(camera) {
    this.camera = camera;
    this.container = document.getElementById('floating-damage-layer');
    this.items = [];
    this._barPool = [];
    this._proj = new THREE.Vector3();
  }

  updateEnemyBars(enemies, bosses, playerPos, lockedTarget = null) {
    if (!this.container) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const candidates = [];
    for (const e of enemies) {
      if (!e.alive || (e.ambushNight && !e.group.visible)) continue;
      const dist = Math.hypot(e.position.x - playerPos.x, e.position.z - playerPos.z);
      if (dist > 22 && e !== lockedTarget) continue;
      if (e.hp < e.maxHp || e.state === 'staggered' || e === lockedTarget || dist < 11) {
        candidates.push({ ent: e, yOff: 2.6 * (e.scale || 1), isBoss: false });
      }
    }
    for (const b of bosses) {
      if (!b.alive || !b.activeEncounter) continue;
      candidates.push({ ent: b, yOff: 3.1 * (b.scale || 1.5), isBoss: true });
    }

    let used = 0;
    for (const { ent, yOff, isBoss } of candidates) {
      if (isBoss) continue; // Boss already has dedicated HUD boss bar
      this._proj.set(ent.position.x, ent.position.y + yOff, ent.position.z).project(this.camera);
      if (this._proj.z > 1 || this._proj.x < -1 || this._proj.x > 1 || this._proj.y < -1 || this._proj.y > 1) continue;
      let bar = this._barPool[used];
      if (!bar) {
        const el = document.createElement('div');
        el.className = 'world-hp-bar';
        const fill = document.createElement('div');
        fill.className = 'fill';
        const armor = document.createElement('div');
        armor.className = 'armor';
        el.append(fill, armor);
        this.container.appendChild(el);
        bar = { el, fill, armor };
        this._barPool.push(bar);
      }
      const sx = (this._proj.x * 0.5 + 0.5) * w;
      const sy = (-this._proj.y * 0.5 + 0.5) * h;
      bar.el.style.display = 'block';
      bar.el.classList.toggle('staggered', ent.state === 'staggered');
      bar.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
      bar.fill.style.width = `${Math.max(0, Math.min(100, (ent.hp / ent.maxHp) * 100)).toFixed(1)}%`;
      bar.armor.style.width = ent.maxArmor > 0 ? `${Math.max(0, Math.min(100, (ent.armor / ent.maxArmor) * 100)).toFixed(1)}%` : '0%';
      used++;
    }
    for (let i = used; i < this._barPool.length; i++) {
      this._barPool[i].el.style.display = 'none';
    }
  }

  spawn(worldPos, text, type = 'physical', big = false) {
    if (!this.container) return;
    const el = document.createElement('div');
    el.className = `float-dmg ${big ? 'big' : ''}`;
    el.textContent = text;
    el.style.color = ELEMENT_COLORS[type] || '#fde047';
    this.container.appendChild(el);

    this.items.push({
      el,
      pos: new THREE.Vector3(
        worldPos.x + (Math.random() - 0.5) * 0.6,
        worldPos.y + 1.8,
        worldPos.z + (Math.random() - 0.5) * 0.6
      ),
      vy: big ? 2.4 : 1.9,
      life: big ? 0.95 : 0.72,
      maxLife: big ? 0.95 : 0.72,
    });
  }

  update(dt) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      if (it.life <= 0) {
        it.el.remove();
        this.items.splice(i, 1);
        continue;
      }
      it.pos.y += it.vy * dt;
      it.vy *= Math.exp(-2.5 * dt);

      this._proj.copy(it.pos).project(this.camera);
      if (this._proj.z > 1) {
        it.el.style.opacity = '0';
        continue;
      }
      const sx = (this._proj.x * 0.5 + 0.5) * w;
      const sy = (-this._proj.y * 0.5 + 0.5) * h;
      it.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
      it.el.style.opacity = String(Math.min(1, (it.life / it.maxLife) * 1.4));
    }
  }
}
