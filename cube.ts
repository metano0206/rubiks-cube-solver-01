// cube.ts — cubie model of the 3x3x3 cube and the Kociemba two-phase coordinates.
//
// Corner order: URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB.
// Edge order:   UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR.
// A move number is face * 3 + power, faces U=0, R=1, F=2, D=3, L=4, B=5 and
// power 0 = clockwise quarter, 1 = half, 2 = counter-clockwise quarter
// (the half-turn metric: every power counts as one move).
//
// The six basic quarter turns below were derived from the 3D geometry of the
// cube net (each facelet given a 3D position and an outward normal, a face
// turn taken as a -90 degree rotation about that normal) and cross-checked
// against the competition kit's reference tables: all six agree.

export const FACES = 'URFDLB';
export const MOVE_NAMES: string[] = [];
for (let f = 0; f < 6; f++) for (let p = 0; p < 3; p++) MOVE_NAMES.push(FACES[f] + ['', '2', "'"][p]);

/** One cubie-level turn: where each position's cubie comes from, and the orientation it gains. */
export interface CubieMove {
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];
}

/** The six clockwise quarter turns, in face order U, R, F, D, L, B. */
export const BASIC_MOVES: CubieMove[] = [
  { // U
    cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  { // R
    cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  { // F
    cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  },
  { // D
    cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  { // L
    cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  { // B
    cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
  },
];

/** All 18 moves as cubie turns: MOVES[m] applies the basic turn (power + 1) times. */
export const MOVES: CubieMove[] = (() => {
  const out: CubieMove[] = [];
  for (let f = 0; f < 6; f++) {
    let acc: CubieMove = {
      cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
      ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    };
    for (let p = 0; p < 3; p++) {
      acc = multiplyMove(acc, BASIC_MOVES[f]);
      out.push(acc);
    }
  }
  return out;
})();

/** The composition a * b: the turn that first applies a, then b. */
export function multiplyMove(a: CubieMove, b: CubieMove): CubieMove {
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  for (let i = 0; i < 8; i++) {
    const from = b.cp[i];
    cp[i] = a.cp[from];
    co[i] = (a.co[from] + b.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const from = b.ep[i];
    ep[i] = a.ep[from];
    eo[i] = (a.eo[from] + b.eo[i]) % 2;
  }
  return { cp, co, ep, eo };
}

/** A cube in cubie form. */
export class Cube {
  cp: number[] = [0, 1, 2, 3, 4, 5, 6, 7];
  co: number[] = [0, 0, 0, 0, 0, 0, 0, 0];
  ep: number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  eo: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

  clone(): Cube {
    const c = new Cube();
    c.cp = this.cp.slice();
    c.co = this.co.slice();
    c.ep = this.ep.slice();
    c.eo = this.eo.slice();
    return c;
  }

  /** this = this * m, at the cubie level. */
  multiply(m: CubieMove): Cube {
    const r = multiplyMove(this, m);
    this.cp = r.cp;
    this.co = r.co;
    this.ep = r.ep;
    this.eo = r.eo;
    return this;
  }

  /** Applies move number m (face * 3 + power). */
  turn(m: number): Cube {
    return this.multiply(MOVES[m]);
  }

  isSolved(): boolean {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
}

// Facelet layout of the net (face order U, R, F, D, L, B, nine facelets each,
// row by row as the face is seen from outside). For every corner and edge
// position, the facelets it shows, the U/D facelet first for corners.
const CORNER_FACELET: number[][] = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET: number[][] = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

/**
 * The cube a 54-letter facelet string names, or null when the string names no
 * reachable cube (bad letters, moved centres, a repeated cubie, or a string
 * whose colours no cubie assignment reproduces).
 */
export function cubeFromFacelets(s: string): Cube | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let f = 0; f < 6; f++) if (s[9 * f + 4] !== FACES[f]) return null;
  const c = new Cube();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    // The orientation of a corner is the position of its U/D-coloured facelet.
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const first = s[CORNER_FACELET[i][ori]];
    const second = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const third = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === first && cc[1] === second && cc[2] === third);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}

/** The facelet string of a cubie cube (the inverse of cubeFromFacelets). */
export function cubeToFacelets(c: Cube): string {
  const out = new Array<string>(54);
  for (let f = 0; f < 6; f++) out[9 * f + 4] = FACES[f];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  }
  return out.join('');
}

// ---------------------------------------------------------------------------
// Coordinates. Every coordinate is 0 exactly on the solved cube.
//
// Phase 1 (defined on every cube):
//   twist — the first seven corner orientations in base 3        (0..2186)
//   flip  — the first eleven edge orientations in base 2         (0..2047)
//   slice — where the four UD-slice edges sit, as a combination  (0..494)
// Phase 2 (defined inside the subgroup G1 that phase 1 reaches):
//   cornerPerm    — the corner permutation in factorial number   (0..40319)
//   udEdgePerm    — the eight non-slice edges' permutation       (0..40319)
//   sliceEdgePerm — the four slice edges' permutation            (0..23)
// ---------------------------------------------------------------------------

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

function binom(n: number, k: number): number {
  if (k < 0 || k > n || n < 0) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

export function twistCoord(c: Cube): number {
  let v = 0;
  for (let i = 0; i < 7; i++) v = v * 3 + c.co[i];
  return v;
}

export function setTwist(c: Cube, coord: number): void {
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    c.co[i] = coord % 3;
    sum += c.co[i];
    coord = (coord / 3) | 0;
  }
  c.co[7] = (3 - (sum % 3)) % 3; // the eighth orientation keeps the sum a multiple of 3
}

export function flipCoord(c: Cube): number {
  let v = 0;
  for (let i = 0; i < 11; i++) v = v * 2 + c.eo[i];
  return v;
}

export function setFlip(c: Cube, coord: number): void {
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    c.eo[i] = coord % 2;
    parity += c.eo[i];
    coord = (coord / 2) | 0;
  }
  c.eo[11] = parity % 2; // the twelfth orientation keeps the total even
}

/** Sorted positions of the four slice edges (FR, FL, BL, BR = cubies 8..11). */
function slicePositions(c: Cube): number[] {
  const pos: number[] = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) pos.push(i);
  return pos;
}

export function sliceCoord(c: Cube): number {
  const p = slicePositions(c);
  const rank = binom(p[0], 1) + binom(p[1], 2) + binom(p[2], 3) + binom(p[3], 4);
  return 494 - rank; // the solved cube holds the largest rank, so it maps to 0
}

export function setSlice(c: Cube, coord: number): void {
  let rank = 494 - coord;
  const pos = [0, 0, 0, 0];
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (binom(p + 1, k) <= rank) p++;
    pos[k - 1] = p;
    rank -= binom(p, k);
  }
  const isSlice = new Array<boolean>(12).fill(false);
  for (const p of pos) isSlice[p] = true;
  let sliceCubie = 8;
  let udCubie = 0;
  for (let i = 0; i < 12; i++) c.ep[i] = isSlice[i] ? sliceCubie++ : udCubie++;
}

/** Factorial-number rank of a permutation of 0..n-1 held in an array. */
export function permRank(p: number[]): number {
  const n = p.length;
  let rank = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) smaller++;
    rank += smaller * FACT[n - 1 - i];
  }
  return rank;
}

/** The permutation of 0..n-1 with the given factorial-number rank. */
export function permUnrank(rank: number, n: number): number[] {
  const free = Array.from({ length: n }, (_, i) => i);
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const idx = (rank / f) | 0;
    rank -= idx * f;
    out[i] = free.splice(idx, 1)[0];
  }
  return out;
}

export function cornerPermCoord(c: Cube): number {
  return permRank(c.cp);
}

export function setCornerPerm(c: Cube, coord: number): void {
  c.cp = permUnrank(coord, 8);
}

/** Only meaningful in G1, where positions 0..7 hold exactly the edges 0..7. */
export function udEdgePermCoord(c: Cube): number {
  return permRank(c.ep.slice(0, 8));
}

export function setUdEdgePerm(c: Cube, coord: number): void {
  const p = permUnrank(coord, 8);
  for (let i = 0; i < 8; i++) c.ep[i] = p[i];
}

/** Only meaningful in G1, where positions 8..11 hold exactly the edges 8..11. */
export function sliceEdgePermCoord(c: Cube): number {
  return permRank(c.ep.slice(8).map((e) => e - 8));
}

export function setSliceEdgePerm(c: Cube, coord: number): void {
  const p = permUnrank(coord, 4);
  for (let i = 0; i < 4; i++) c.ep[8 + i] = p[i] + 8;
}
