import * as THREE from 'three';

/**
 * Generates crisp canvas-drawn textures for biomes, temples, and sacred runes.
 */
export class ProceduralTextures {
  static createTerrainTexture() {
    return this.createTerrainPBRMaps().map;
  }

  static createTerrainPBRMaps() {
    const size = 512;
    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = size;
    diffCanvas.height = size;
    const dCtx = diffCanvas.getContext('2d');

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d');

    const normCanvas = document.createElement('canvas');
    normCanvas.width = size;
    normCanvas.height = size;
    const nCtx = normCanvas.getContext('2d');

    // Neutral soil/grass base (multiplies cleanly with vertex biome colors)
    dCtx.fillStyle = '#c8cec0';
    dCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#dcdcdc';
    rCtx.fillRect(0, 0, size, size);
    nCtx.fillStyle = 'rgb(128,128,255)';
    nCtx.fillRect(0, 0, size, size);

    // Organic soil patches, mossy tufts & pebble grit
    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const rad = 1 + Math.random() * 3.8;
      const dark = Math.random() > 0.45;
      dCtx.fillStyle = dark ? 'rgba(42, 34, 24, 0.14)' : 'rgba(255, 252, 238, 0.12)';
      dCtx.fillRect(x, y, rad, rad);

      const rv = dark ? 235 : 175;
      rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
      rCtx.fillRect(x, y, rad + 1, rad + 1);

      const nx = 110 + Math.floor(Math.random() * 36);
      const ny = 110 + Math.floor(Math.random() * 36);
      nCtx.fillStyle = `rgb(${nx},${ny},245)`;
      nCtx.fillRect(x, y, rad, rad);
    }

    const wrap = (c) => {
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(28, 28);
      return t;
    };

    const map = wrap(diffCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return {
      map,
      roughnessMap: wrap(roughCanvas),
      normalMap: wrap(normCanvas),
    };
  }

  static createDamascusTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, 128, 256);
    for (let y = 0; y < 256; y += 6) {
      ctx.strokeStyle = y % 12 === 0 ? 'rgba(51,65,85,0.45)' : 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= 128; x += 8) {
        const wy = y + Math.sin(x * 0.14 + y * 0.08) * 3;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  static createTempleStoneTexture(baseHex = '#9b8362', accentHex = '#6e583d') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      const offset = (y / 32) % 2 === 0 ? 0 : 32;
      for (let x = offset; x < 256; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 32);
        ctx.stroke();
      }
    }

    // Carved border motif
    ctx.strokeStyle = 'rgba(244, 193, 82, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, 240, 240);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  static createMandalaTexture(color = '#f4c152') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    const cx = 128;
    const cy = 128;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;

    // Outer & inner sacred rings
    [116, 98, 72, 42].forEach((rad) => {
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    });

    // 12 lotus petals
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(44, 0);
      ctx.quadraticCurveTo(78, 18, 96, 0);
      ctx.quadraticCurveTo(78, -18, 44, 0);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = color;
    ctx.font = 'bold 34px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ॐ', cx, cy + 2);

    return new THREE.CanvasTexture(canvas);
  }
}
