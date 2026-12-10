import { REGIONS } from '../engine/WorldBuilder.js';

export class Minimap {
  constructor(onFastTravel) {
    this.miniCanvas = document.getElementById('minimap-canvas');
    this.miniCtx = this.miniCanvas.getContext('2d');

    this.mapOverlay = document.getElementById('map-overlay');
    this.worldCanvas = document.getElementById('worldmap-canvas');
    this.worldCtx = this.worldCanvas.getContext('2d');
    this.btnClose = document.getElementById('btn-close-map');

    this.isOpen = false;
    this.onFastTravel = onFastTravel;
    this._shrinesRef = [];

    this._fogBuffer = document.createElement('canvas');
    this._fogBuffer.width = this.miniCanvas.width;
    this._fogBuffer.height = this.miniCanvas.height;
    this._fogBufferCtx = this._fogBuffer.getContext('2d');
    this._lastFogRedraw = 0;

    this.btnClose.addEventListener('click', () => this.closeWorldMap());
    this.worldCanvas.addEventListener('click', (e) => this._handleWorldMapClick(e));
  }

  _worldToCanvas(wx, wz, sizePx, worldSize = 380) {
    return {
      x: ((wx + worldSize / 2) / worldSize) * sizePx,
      y: ((wz + worldSize / 2) / worldSize) * sizePx,
    };
  }

  renderMinimap(world, player, interactables, enemies, bosses, waypoint = null, sideWaypoints = []) {
    const ctx = this.miniCtx;
    const W = this.miniCanvas.width;
    const H = this.miniCanvas.height;

    const now = performance.now();
    if (now - this._lastFogRedraw > 250) {
      this._lastFogRedraw = now;
      const bCtx = this._fogBufferCtx;
      bCtx.fillStyle = '#09080f';
      bCtx.fillRect(0, 0, W, H);
      const gSize = world.gridSize;
      const cellPx = W / gSize;
      for (let gz = 0; gz < gSize; gz++) {
        for (let gx = 0; gx < gSize; gx++) {
          if (!world.fogGrid[gz * gSize + gx]) continue;
          const tile = world.wfcGrid[gz][gx];
          bCtx.fillStyle = this._tileColor(tile);
          bCtx.fillRect(gx * cellPx, gz * cellPx, cellPx + 0.5, cellPx + 0.5);
        }
      }
    }

    ctx.drawImage(this._fogBuffer, 0, 0);

    // Discovered Agni-Kund Shrines (Flame diamond icons)
    for (const s of interactables.shrines) {
      const p = this._worldToCanvas(s.x, s.z, W);
      if (s.discovered) {
        ctx.fillStyle = '#ff9e2c';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 5);
        ctx.lineTo(p.x + 3.8, p.y + 1);
        ctx.lineTo(p.x, p.y + 4.5);
        ctx.lineTo(p.x - 3.8, p.y + 1);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#fff7ed';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(156, 163, 175, 0.55)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Enemies (hide daytime dormant night-ambushers)
    ctx.fillStyle = '#ef4444';
    for (const e of enemies) {
      if (!e.alive || (e.ambushNight && !e.group.visible)) continue;
      const p = this._worldToCanvas(e.position.x, e.position.z, W);
      ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    }

    // Boss Arenas (Crimson ring + center dot)
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.006);
    for (const b of bosses) {
      if (!b.alive) continue;
      const p = this._worldToCanvas(b.position.x, b.position.z, W);
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.75)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6 + pulse * 1.8, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active Quest Waypoint (Pulsing golden star)
    if (waypoint) {
      const wp = this._worldToCanvas(waypoint.x, waypoint.z, W);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, 5.5 + pulse * 2.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(wp.x, wp.y - 4.5);
      ctx.lineTo(wp.x + 4, wp.y);
      ctx.lineTo(wp.x, wp.y + 4.5);
      ctx.lineTo(wp.x - 4, wp.y);
      ctx.closePath();
      ctx.fill();
    }

    // Side Quest Objective Markers
    for (const sw of sideWaypoints) {
      const sp = this._worldToCanvas(sw.x, sw.z, W);
      ctx.fillStyle = sw.color || '#34d399';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Cardinal Compass Markers on Minimap
    ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', W / 2, 10);
    ctx.fillText('S', W / 2, H - 3);
    ctx.fillText('W', 7, H / 2 + 3);
    ctx.fillText('E', W - 7, H / 2 + 3);

    // Player
    const pp = this._worldToCanvas(player.position.x, player.position.z, W);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  _tileColor(tile) {
    const palette = [
      '#3f6234', // MEADOW
      '#284424', // GROVE
      '#8b7352', // PATH
      '#40706e', // WATER_EDGE
      '#1a4660', // WATER
      '#42302d', // ASH_ROCK
      '#9a3412', // LAVA
      '#686284', // SKY_STONE
      '#31243d', // CITADEL
    ];
    return palette[tile] || '#3f6234';
  }

  openWorldMap(world, player, interactables, npcs = [], waypoint = null, sideWaypoints = []) {
    this.isOpen = true;
    this._shrinesRef = interactables.shrines;
    this.renderWorldMap(world, player, interactables, npcs, waypoint, sideWaypoints);
    this.mapOverlay.classList.remove('hidden');
  }

  closeWorldMap() {
    this.isOpen = false;
    this.mapOverlay.classList.add('hidden');
  }

  renderWorldMap(world, player, interactables, npcs = [], waypoint = null, sideWaypoints = []) {
    const ctx = this.worldCtx;
    const W = this.worldCanvas.width;
    const H = this.worldCanvas.height;
    ctx.fillStyle = '#0c0a14';
    ctx.fillRect(0, 0, W, H);

    const gSize = world.gridSize;
    const cellPx = W / gSize;

    for (let gz = 0; gz < gSize; gz++) {
      for (let gx = 0; gx < gSize; gx++) {
        const seen = world.fogGrid[gz * gSize + gx];
        if (!seen) {
          ctx.fillStyle = '#120f1c';
        } else {
          ctx.fillStyle = this._tileColor(world.wfcGrid[gz][gx]);
        }
        ctx.fillRect(gx * cellPx, gz * cellPx, cellPx + 0.6, cellPx + 0.6);
      }
    }

    // Region Labels
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    for (const r of REGIONS) {
      const p = this._worldToCanvas(r.x, r.z, W);
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(p.x - 68, p.y - 26, 136, 18);
      ctx.fillStyle = r.color;
      ctx.fillText(r.name, p.x, p.y - 13);
    }

    // Shrines (clickable fast travel)
    for (const s of interactables.shrines) {
      const p = this._worldToCanvas(s.x, s.z, W);
      ctx.fillStyle = s.discovered ? '#ff9e2c' : '#6b7280';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '10px sans-serif';
      ctx.fillText(s.discovered ? `🔥 ${s.name}` : 'Undiscovered Shrine', p.x, p.y + 18);
    }

    // NPCs
    for (const npc of npcs) {
      const p = this._worldToCanvas(npc.position.x, npc.position.z, W);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 5);
      ctx.lineTo(p.x + 5, p.y);
      ctx.lineTo(p.x, p.y + 5);
      ctx.lineTo(p.x - 5, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#bae6fd';
      ctx.font = '10px sans-serif';
      ctx.fillText(npc.name.split(' ')[0], p.x, p.y - 8);
    }

    // Main Story & Side Quest Waypoints
    if (waypoint) {
      const wp = this._worldToCanvas(waypoint.x, waypoint.z, W);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(`★ ${waypoint.label}`, wp.x, wp.y - 14);
    }

    for (const sw of sideWaypoints) {
      const sp = this._worldToCanvas(sw.x, sw.z, W);
      ctx.fillStyle = sw.color || '#34d399';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = sw.color || '#a7f3d0';
      ctx.font = '10px sans-serif';
      ctx.fillText(sw.label, sp.x, sp.y - 9);
    }

    // Player marker
    const pp = this._worldToCanvas(player.position.x, player.position.z, W);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  _handleWorldMapClick(e) {
    const rect = this.worldCanvas.getBoundingClientRect();
    const scaleX = this.worldCanvas.width / rect.width;
    const scaleY = this.worldCanvas.height / rect.height;
    const cx = (e.clientX - rect.left) * scaleX;
    const cy = (e.clientY - rect.top) * scaleY;

    for (const s of this._shrinesRef) {
      if (!s.discovered) continue;
      const p = this._worldToCanvas(s.x, s.z, this.worldCanvas.width);
      if (Math.hypot(cx - p.x, cy - p.y) <= 18) {
        this.closeWorldMap();
        if (this.onFastTravel) this.onFastTravel(s);
        break;
      }
    }
  }
}
