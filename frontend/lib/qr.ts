// A small QR code maker (no library). It is used only to show the key of the
// authenticator app (two-factor login of the admin) as a picture to scan.
//
// Byte mode, error correction level M, versions 1 to 10 (up to 213 bytes).
// Longer text returns null and the page shows the key to type by hand instead.
// Written from the QR standard (ISO 18004) and checked by decoding the result
// with an independent QR reader for thousands of random texts.

// ---------------------------------------------------------------- tables

// Level M: [error-correction codewords per block, [blocks, data codewords]...]
const BLOCKS_M: Record<number, [number, ...[number, number][]]> = {
  1: [10, [1, 16]],
  2: [16, [1, 28]],
  3: [26, [1, 44]],
  4: [18, [2, 32]],
  5: [24, [2, 43]],
  6: [16, [4, 27]],
  7: [18, [4, 31]],
  8: [22, [2, 38], [2, 39]],
  9: [22, [3, 36], [2, 37]],
  10: [26, [4, 43], [1, 44]],
};

const ALIGNMENT: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

const MAX_VERSION = 10;

const dataCodewords = (version: number): number => {
  const [, ...groups] = BLOCKS_M[version];
  return groups.reduce((sum, [blocks, size]) => sum + blocks * size, 0);
};

// ------------------------------------------------------ Reed-Solomon (GF 256)

const EXP = new Array<number>(512);
const LOG = new Array<number>(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

const gfMul = (a: number, b: number): number =>
  a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];

const generatorPoly = (degree: number): number[] => {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
};

const errorCorrection = (data: number[], ecLength: number): number[] => {
  const gen = generatorPoly(ecLength);
  const rest = [...data, ...new Array<number>(ecLength).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const factor = rest[i];
    if (factor === 0) continue;
    for (let j = 0; j < gen.length; j++) rest[i + j] ^= gfMul(gen[j], factor);
  }
  return rest.slice(data.length);
};

// ----------------------------------------------------------- data codewords

const utf8 = (text: string): number[] => Array.from(new TextEncoder().encode(text));

const buildCodewords = (bytes: number[], version: number): number[] => {
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };

  push(0b0100, 4); // byte mode
  push(bytes.length, version >= 10 ? 16 : 8); // size of the length field
  for (const b of bytes) push(b, 8);

  const capacityBits = dataCodewords(version) * 8;
  push(0, Math.min(4, capacityBits - bits.length)); // terminator
  while (bits.length % 8 !== 0) bits.push(0);

  const words: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let w = 0;
    for (let j = 0; j < 8; j++) w = (w << 1) | bits[i + j];
    words.push(w);
  }
  for (let pad = 0xec; words.length < dataCodewords(version); ) {
    words.push(pad);
    pad = pad === 0xec ? 0x11 : 0xec;
  }
  return words;
};

// Cuts the data into blocks, adds the error correction to each block, and
// mixes them (first byte of every block, then the second...).
const interleave = (data: number[], version: number): number[] => {
  const [ecLength, ...groups] = BLOCKS_M[version];
  const dataBlocks: number[][] = [];
  let pos = 0;
  for (const [count, size] of groups) {
    for (let i = 0; i < count; i++) {
      dataBlocks.push(data.slice(pos, pos + size));
      pos += size;
    }
  }
  const ecBlocks = dataBlocks.map((block) => errorCorrection(block, ecLength));

  const out: number[] = [];
  const longest = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < longest; i++) {
    for (const block of dataBlocks) if (i < block.length) out.push(block[i]);
  }
  for (let i = 0; i < ecLength; i++) {
    for (const block of ecBlocks) out.push(block[i]);
  }
  return out;
};

// ------------------------------------------------------------------ matrix

type Grid = { size: number; dark: boolean[][]; fixed: boolean[][] };

const makeGrid = (version: number): Grid => {
  const size = 17 + 4 * version;
  return {
    size,
    dark: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)),
    fixed: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)),
  };
};

const setFixed = (g: Grid, r: number, c: number, dark: boolean) => {
  if (r < 0 || c < 0 || r >= g.size || c >= g.size) return;
  g.dark[r][c] = dark;
  g.fixed[r][c] = true;
};

const drawFinder = (g: Grid, row: number, col: number) => {
  // 7x7 pattern plus the white border around it (the "separator")
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const dark =
        inside &&
        (dr === 0 ||
          dr === 6 ||
          dc === 0 ||
          dc === 6 ||
          (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
      setFixed(g, row + dr, col + dc, dark);
    }
  }
};

const drawAlignment = (g: Grid, centerRow: number, centerCol: number) => {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
      setFixed(g, centerRow + dr, centerCol + dc, dark);
    }
  }
};

const bch = (value: number, generator: number, genBits: number): number => {
  // remainder of value * x^(genBits-1) divided by the generator
  let rem = value << (genBits - 1);
  const top = (n: number) => 31 - Math.clz32(n);
  while (rem !== 0 && top(rem) >= genBits - 1) {
    rem ^= generator << (top(rem) - (genBits - 1));
  }
  return rem;
};

const formatBits = (mask: number): number => {
  const data = (0b00 << 3) | mask; // level M = 00
  const code = (data << 10) | bch(data, 0x537, 11);
  return code ^ 0x5412;
};

const versionBits = (version: number): number =>
  (version << 12) | bch(version, 0x1f25, 13);

const drawFunctionPatterns = (g: Grid, version: number) => {
  const n = g.size;
  drawFinder(g, 0, 0);
  drawFinder(g, 0, n - 7);
  drawFinder(g, n - 7, 0);

  // timing lines
  for (let i = 8; i < n - 8; i++) {
    setFixed(g, 6, i, i % 2 === 0);
    setFixed(g, i, 6, i % 2 === 0);
  }

  // alignment patterns (not where they would touch a finder)
  const pos = ALIGNMENT[version];
  for (const r of pos) {
    for (const c of pos) {
      const onFinder =
        (r === 6 && c === 6) ||
        (r === 6 && c === pos[pos.length - 1]) ||
        (r === pos[pos.length - 1] && c === 6);
      if (!onFinder) drawAlignment(g, r, c);
    }
  }

  // the always-dark module
  setFixed(g, n - 8, 8, true);

  // reserve the format areas (filled in later) and the version areas
  for (let i = 0; i < 9; i++) {
    if (!g.fixed[8][i]) setFixed(g, 8, i, false);
    if (!g.fixed[i][8]) setFixed(g, i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    setFixed(g, 8, n - 1 - i, false);
    setFixed(g, n - 1 - i, 8, false);
  }
  setFixed(g, n - 8, 8, true);

  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = (i % 3) + n - 11;
      setFixed(g, a, b, dark);
      setFixed(g, b, a, dark);
    }
  }
};

const drawFormat = (g: Grid, mask: number) => {
  const n = g.size;
  const bits = formatBits(mask);
  const bit = (i: number) => ((bits >> i) & 1) === 1;

  // first copy: around the top-left finder
  for (let i = 0; i <= 5; i++) setFixed(g, i, 8, bit(i));
  setFixed(g, 7, 8, bit(6));
  setFixed(g, 8, 8, bit(7));
  setFixed(g, 8, 7, bit(8));
  for (let i = 9; i < 15; i++) setFixed(g, 8, 14 - i, bit(i));

  // second copy: top-right and bottom-left
  for (let i = 0; i < 8; i++) setFixed(g, 8, n - 1 - i, bit(i));
  for (let i = 8; i < 15; i++) setFixed(g, n - 15 + i, 8, bit(i));
  setFixed(g, n - 8, 8, true);
};

// Data goes in a zigzag of 2-module-wide columns, from the bottom right
const placeData = (g: Grid, codewords: number[]) => {
  const n = g.size;
  const bits: boolean[] = [];
  for (const w of codewords) for (let i = 7; i >= 0; i--) bits.push(((w >> i) & 1) === 1);

  let index = 0;
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // the vertical timing line is skipped
    for (let step = 0; step < n; step++) {
      const row = upward ? n - 1 - step : step;
      for (let k = 0; k < 2; k++) {
        const col = right - k;
        if (g.fixed[row][col]) continue;
        g.dark[row][col] = index < bits.length ? bits[index] : false;
        index++;
      }
    }
    upward = !upward;
  }
};

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

const applyMask = (g: Grid, mask: number): boolean[][] =>
  g.dark.map((row, r) =>
    row.map((dark, c) => (g.fixed[r][c] ? dark : dark !== MASKS[mask](r, c)))
  );

// The four penalty rules of the standard: the mask with the lowest score wins
const penalty = (m: boolean[][]): number => {
  const n = m.length;
  let score = 0;

  const lineScore = (get: (i: number) => boolean): number => {
    let s = 0;
    let run = 1;
    for (let i = 1; i < n; i++) {
      if (get(i) === get(i - 1)) {
        run++;
        if (run === 5) s += 3;
        else if (run > 5) s += 1;
      } else run = 1;
    }
    return s;
  };
  for (let i = 0; i < n; i++) {
    score += lineScore((j) => m[i][j]);
    score += lineScore((j) => m[j][i]);
  }

  // 2x2 blocks of one color
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = m[r][c];
      if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
    }
  }

  // finder-like patterns 1:1:3:1:1 with 4 white modules on a side
  const pattern = [true, false, true, true, true, false, true];
  const matchAt = (get: (i: number) => boolean, i: number): boolean => {
    for (let k = 0; k < 7; k++) if (get(i + k) !== pattern[k]) return false;
    const white = (from: number, to: number) => {
      for (let k = from; k < to; k++) {
        if (k >= 0 && k < n && get(k)) return false;
      }
      return true;
    };
    return white(i - 4, i) || white(i + 7, i + 11);
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j + 7 <= n; j++) {
      if (matchAt((k) => m[i][k], j)) score += 40;
      if (matchAt((k) => m[k][i], j)) score += 40;
    }
  }

  // balance of dark and light
  let dark = 0;
  for (const row of m) for (const v of row) if (v) dark++;
  const percent = (dark * 100) / (n * n);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;

  return score;
};

// -------------------------------------------------------------- public API

// Returns the rows of the code (true = dark module), or null if the text is
// too long for the versions supported here.
// `forceMask` exists only for the tests.
export function makeQr(text: string, forceMask?: number): boolean[][] | null {
  const bytes = utf8(text);

  let version = 0;
  for (let v = 1; v <= MAX_VERSION; v++) {
    const lengthBits = v >= 10 ? 16 : 8;
    const needed = 4 + lengthBits + bytes.length * 8;
    if (needed <= dataCodewords(v) * 8) {
      version = v;
      break;
    }
  }
  if (version === 0) return null;

  const codewords = interleave(buildCodewords(bytes, version), version);

  const base = makeGrid(version);
  drawFunctionPatterns(base, version);
  placeData(base, codewords);

  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  const masks = forceMask === undefined ? [0, 1, 2, 3, 4, 5, 6, 7] : [forceMask];
  for (const mask of masks) {
    const grid: Grid = {
      size: base.size,
      fixed: base.fixed.map((row) => [...row]),
      dark: applyMask(base, mask),
    };
    drawFormat(grid, mask);
    const score = penalty(grid.dark);
    if (score < bestScore) {
      bestScore = score;
      best = grid.dark;
    }
  }
  return best;
}
