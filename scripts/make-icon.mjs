import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZE = 256;

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function generateAstraPNG() {
  const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));
  const cx = SIZE / 2;
  const cy = SIZE / 2;

  for (let y = 0; y < SIZE; y++) {
    const rowStart = y * (1 + SIZE * 4);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < SIZE; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      let R = 0, G = 0, B = 0, A = 0;
      if (r <= 122) {
        // Deep astral obsidian disc
        const t = r / 122;
        R = Math.round(18 + 38 * (1 - t));
        G = Math.round(12 + 16 * (1 - t));
        B = Math.round(36 + 34 * (1 - t));
        A = r > 119 ? Math.round((122 - r) / 3 * 255) : 255;

        // Outer golden rim
        if (r >= 106 && r <= 116) {
          R = 244; G = 193; B = 82;
        }
        // 12-spoke Sudarshana Chakra rays
        const spoke = Math.abs(Math.sin(ang * 6));
        if (r >= 44 && r <= 104 && spoke < 0.22) {
          R = 250; G = 204; B = 21;
        }
        // Inner Agni crimson lotus ring
        if (r >= 32 && r <= 44) {
          R = 234; G = 88; B = 12;
        }
        // Central radiant Prana core
        if (r < 32) {
          const glow = 1 - r / 32;
          R = Math.round(254 - 8 * (1 - glow));
          G = Math.round(215 + 35 * glow);
          B = Math.round(90 + 120 * glow);
        }
      }

      const idx = rowStart + 1 + x * 4;
      raw[idx] = R;
      raw[idx + 1] = G;
      raw[idx + 2] = B;
      raw[idx + 3] = A;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const png = generateAstraPNG();
const header = Buffer.alloc(22);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type 1 = ICO
header.writeUInt16LE(1, 4); // 1 image
header[6] = 0; // 256px width
header[7] = 0; // 256px height
header[8] = 0;
header[9] = 0;
header.writeUInt16LE(1, 10); // planes
header.writeUInt16LE(32, 12); // bpp
header.writeUInt32LE(png.length, 14);
header.writeUInt32LE(22, 18); // offset

fs.mkdirSync(path.resolve('build'), { recursive: true });
const outPath = path.resolve('build/icon.ico');
fs.writeFileSync(outPath, Buffer.concat([header, png]));
console.log(`Generated ${outPath} (${png.length + 22} bytes)`);
