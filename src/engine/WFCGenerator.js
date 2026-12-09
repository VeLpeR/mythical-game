/**
 * Lightweight Wave Function Collapse (mxgmn/WaveFunctionCollapse logic)
 * Generates interconnected biome sub-tiles with adjacency constraints,
 * lowest-entropy observation, and stack-based constraint propagation.
 */

export const WFC_TILES = {
  MEADOW: 0,      // Dandaka / Gurukul grass clearing
  GROVE: 1,       // Dense sacred trees / forest edge
  PATH: 2,        // Cobble / dirt pilgrim path
  WATER_EDGE: 3,  // Shallow bank / Varuna shoreline
  WATER: 4,       // Sunken temple water basin
  ASH_ROCK: 5,    // Agni volcanic basalt
  LAVA: 6,        // Agni molten fissure
  SKY_STONE: 7,   // Vayu elevated plateau stone
  CITADEL: 8,     // Asura obsidian stone
};

const TILE_WEIGHTS = {
  [WFC_TILES.MEADOW]: 4.0,
  [WFC_TILES.GROVE]: 2.6,
  [WFC_TILES.PATH]: 2.8,
  [WFC_TILES.WATER_EDGE]: 1.8,
  [WFC_TILES.WATER]: 1.5,
  [WFC_TILES.ASH_ROCK]: 2.8,
  [WFC_TILES.LAVA]: 1.1,
  [WFC_TILES.SKY_STONE]: 2.5,
  [WFC_TILES.CITADEL]: 2.4,
};

// Symmetric adjacency rules: which tiles may border each tile orthogonally
const ADJACENCY = {
  [WFC_TILES.MEADOW]: [WFC_TILES.MEADOW, WFC_TILES.GROVE, WFC_TILES.PATH, WFC_TILES.WATER_EDGE, WFC_TILES.ASH_ROCK, WFC_TILES.SKY_STONE],
  [WFC_TILES.GROVE]: [WFC_TILES.MEADOW, WFC_TILES.GROVE, WFC_TILES.PATH],
  [WFC_TILES.PATH]: [WFC_TILES.MEADOW, WFC_TILES.GROVE, WFC_TILES.PATH, WFC_TILES.WATER_EDGE, WFC_TILES.ASH_ROCK, WFC_TILES.SKY_STONE, WFC_TILES.CITADEL],
  [WFC_TILES.WATER_EDGE]: [WFC_TILES.MEADOW, WFC_TILES.PATH, WFC_TILES.WATER_EDGE, WFC_TILES.WATER],
  [WFC_TILES.WATER]: [WFC_TILES.WATER_EDGE, WFC_TILES.WATER],
  [WFC_TILES.ASH_ROCK]: [WFC_TILES.MEADOW, WFC_TILES.PATH, WFC_TILES.ASH_ROCK, WFC_TILES.LAVA, WFC_TILES.CITADEL],
  [WFC_TILES.LAVA]: [WFC_TILES.ASH_ROCK, WFC_TILES.LAVA],
  [WFC_TILES.SKY_STONE]: [WFC_TILES.MEADOW, WFC_TILES.PATH, WFC_TILES.SKY_STONE],
  [WFC_TILES.CITADEL]: [WFC_TILES.PATH, WFC_TILES.ASH_ROCK, WFC_TILES.CITADEL],
};

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export class WFCGenerator {
  constructor(width, height, seed = 108108) {
    this.width = width;
    this.height = height;
    this.rand = seededRandom(seed);
    this.allTiles = Object.values(WFC_TILES);
    this.wave = [];
    this.stack = [];
  }

  init(preSeedFn = null) {
    this.wave = new Array(this.width * this.height);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = y * this.width + x;
        const allowed = preSeedFn ? preSeedFn(x, y) : [...this.allTiles];
        this.wave[idx] = new Set(allowed);
      }
    }
    this.stack = [];
    // Propagate initial regional seeds
    for (let i = 0; i < this.wave.length; i++) {
      if (this.wave[i].size < this.allTiles.length) {
        this.stack.push(i);
      }
    }
    this.propagate();
  }

  entropy(cellSet) {
    if (cellSet.size <= 1) return 0;
    let sumW = 0;
    let sumWLogW = 0;
    for (const t of cellSet) {
      const w = TILE_WEIGHTS[t] || 1;
      sumW += w;
      sumWLogW += w * Math.log(w);
    }
    // Small random noise breaks ties naturally
    return Math.log(sumW) - sumWLogW / sumW + this.rand() * 0.001;
  }

  observe() {
    let minEntropy = Infinity;
    let bestIdx = -1;

    for (let i = 0; i < this.wave.length; i++) {
      const set = this.wave[i];
      if (set.size === 0) return -2; // Contradiction
      if (set.size > 1) {
        const e = this.entropy(set);
        if (e < minEntropy) {
          minEntropy = e;
          bestIdx = i;
        }
      }
    }

    if (bestIdx === -1) return -1; // All collapsed!

    // Weighted random collapse
    const candidates = Array.from(this.wave[bestIdx]);
    let totalW = 0;
    for (const t of candidates) totalW += TILE_WEIGHTS[t] || 1;
    let r = this.rand() * totalW;
    let chosen = candidates[0];
    for (const t of candidates) {
      r -= TILE_WEIGHTS[t] || 1;
      if (r <= 0) {
        chosen = t;
        break;
      }
    }

    this.wave[bestIdx] = new Set([chosen]);
    this.stack.push(bestIdx);
    return bestIdx;
  }

  propagate() {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    while (this.stack.length > 0) {
      const idx = this.stack.pop();
      const cx = idx % this.width;
      const cy = Math.floor(idx / this.width);
      const currentSet = this.wave[idx];

      // Union of allowed neighbors for all remaining states in current cell
      const allowedNeighbors = new Set();
      for (const t of currentSet) {
        const adj = ADJACENCY[t];
        for (let k = 0; k < adj.length; k++) allowedNeighbors.add(adj[k]);
      }

      for (let d = 0; d < 4; d++) {
        const nx = cx + dirs[d][0];
        const ny = cy + dirs[d][1];
        if (nx < 0 || nx >= this.width || ny < 0 || ny >= this.height) continue;
        const nIdx = ny * this.width + nx;
        const nSet = this.wave[nIdx];
        if (nSet.size <= 1) continue;

        let changed = false;
        for (const nt of Array.from(nSet)) {
          if (!allowedNeighbors.has(nt)) {
            nSet.delete(nt);
            changed = true;
          }
        }
        if (changed) {
          if (nSet.size === 0) {
            // Soft recovery: restore PATH so world stays walkable on rare contradictions
            nSet.add(WFC_TILES.PATH);
          }
          this.stack.push(nIdx);
        }
      }
    }
  }

  generate(preSeedFn = null) {
    this.init(preSeedFn);
    let safety = this.width * this.height + 50;
    while (safety-- > 0) {
      const status = this.observe();
      if (status === -1) break;
      if (status === -2) {
        // Contradiction fallback: replace empty cell with PATH
        for (let i = 0; i < this.wave.length; i++) {
          if (this.wave[i].size === 0) this.wave[i] = new Set([WFC_TILES.PATH]);
        }
        break;
      }
      this.propagate();
    }

    const grid = new Array(this.height);
    for (let y = 0; y < this.height; y++) {
      grid[y] = new Array(this.width);
      for (let x = 0; x < this.width; x++) {
        const set = this.wave[y * this.width + x];
        grid[y][x] = set.size > 0 ? set.values().next().value : WFC_TILES.MEADOW;
      }
    }
    return grid;
  }

  /**
   * BFS flood-fill validation to guarantee walkable paths from startCell to every targetCell.
   */
  static validateConnectivity(grid, startCell, targetCells, impassableTiles = new Set([WFC_TILES.LAVA])) {
    const h = grid.length;
    const w = grid[0].length;
    if (impassableTiles.has(grid[startCell.gz][startCell.gx])) {
      return { valid: false, unreachable: targetCells };
    }

    const visited = new Uint8Array(w * h);
    const queue = [startCell.gz * w + startCell.gx];
    visited[queue[0]] = 1;
    let head = 0;

    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (head < queue.length) {
      const idx = queue[head++];
      const cx = idx % w;
      const cy = Math.floor(idx / w);
      for (let d = 0; d < 4; d++) {
        const nx = cx + dirs[d][0];
        const ny = cy + dirs[d][1];
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const nIdx = ny * w + nx;
        if (visited[nIdx]) continue;
        if (impassableTiles.has(grid[ny][nx])) continue;
        visited[nIdx] = 1;
        queue.push(nIdx);
      }
    }

    const unreachable = [];
    for (const t of targetCells) {
      if (!visited[t.gz * w + t.gx]) {
        unreachable.push(t);
      }
    }
    return { valid: unreachable.length === 0, unreachable };
  }
}
