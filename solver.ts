// solver.ts — move tables, pattern-database pruning tables and the two-phase
// search itself, following Herbert Kociemba's two-phase algorithm.
//
// Phase 1 brings the cube into the subgroup G1 (all orientations correct and
// the four UD-slice edges inside the slice) guided by three pattern
// databases, Flip x Slice, Twist x Slice and Flip x Twist. Every state of
// G1 that phase 1 reaches is handed to phase 2, which solves inside G1 with
// the ten G1 moves, guided by CornerPerm x SlicePerm and UDEdgePerm x
// SlicePerm databases. A heuristic is the largest of its database distances
// (never the sum, which would stop being a lower bound).
//
// Strengthened driver (solveMulti): one cube is attacked through six
// decompositions of the same two-phase split — the three choices of which
// physical axis plays the role of the U/D axis, each on the cube and on its
// inverse. The split is not symmetric under these changes, so the six
// searches reach different G1 states and different totals; the driver keeps
// the shortest solution found anywhere and hands every later search the
// bound "current best minus one", so later searches only pay for states
// that could still improve the answer. Unused node slices roll forward to
// the decompositions that remain.
//
// All tables are generated at start-up; nothing is shipped but the sources.
// The search is budgeted in nodes only — it never reads the clock and uses no
// randomness — so two runs of the program write byte-identical answers.

import {
  Cube, MOVES, cornerPermCoord, cubeFromFacelets, cubeToFacelets, flipCoord,
  permRank, permUnrank, setFlip, setSlice, setTwist, sliceCoord, twistCoord,
} from './cube.ts';

/** The ten moves that keep a cube inside G1: U, U2, U', D, D2, D', R2, L2, F2, B2. */
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

const SLICES = 495; // C(12, 4)

// Coordinate move tables, row-major: table[coord * moves + move].
// (Exported so the verification scripts can check them against direct
// cubie-level application; the search itself is their only other reader.)
export let twistMove: Uint16Array;
export let flipMove: Uint16Array;
export let sliceMove: Uint16Array;
export let cornerMove: Uint16Array;
export let cornerMove18: Uint16Array;
export let udEdgeMove: Uint16Array;
export let slicePermMove: Uint16Array;
// Pruning tables: exact distances of the combined coordinates, -1 = unreached.
export let pruneFlipSlice: Int8Array;
export let pruneTwistSlice: Int8Array;
export let pruneCornerSlice: Int8Array;
export let pruneUdSlice: Int8Array;
// The third phase-1 database, Flip x Twist, held nibble-packed (two
// distances per byte): its exact distances never exceed 9, and the packed
// form halves the footprint so the table stays cache-friendly in the
// search. ftDist() below is its only reader.
export let pruneFTPacked: Uint8Array;

let tablesReady = false;

/** Builds every table once. Takes a few seconds; the tables are ~8 MB in all. */
export function initTables(): void {
  if (tablesReady) return;
  buildPhase1Tables();
  buildPhase2Tables();
  pruneFlipSlice = bfs(2048 * SLICES, (s, m) => {
    const flip = (s / SLICES) | 0;
    const slice = s - flip * SLICES;
    return flipMove[flip * 18 + m] * SLICES + sliceMove[slice * 18 + m];
  }, 18);
  pruneTwistSlice = bfs(2187 * SLICES, (s, m) => {
    const twist = (s / SLICES) | 0;
    const slice = s - twist * SLICES;
    return twistMove[twist * 18 + m] * SLICES + sliceMove[slice * 18 + m];
  }, 18);
  pruneFlipTwistPack();
  pruneCornerSlice = bfs(40320 * 24, (s, k) => {
    const cp = (s / 24) | 0;
    const sp = s - cp * 24;
    return cornerMove[cp * 10 + k] * 24 + slicePermMove[sp * 10 + k];
  }, 10);
  pruneUdSlice = bfs(40320 * 24, (s, k) => {
    const ud = (s / 24) | 0;
    const sp = s - ud * 24;
    return udEdgeMove[ud * 10 + k] * 24 + slicePermMove[sp * 10 + k];
  }, 10);
  tablesReady = true;
}

function buildPhase1Tables(): void {
  twistMove = new Uint16Array(2187 * 18);
  flipMove = new Uint16Array(2048 * 18);
  sliceMove = new Uint16Array(SLICES * 18);
  for (let v = 0; v < 2187; v++) {
    const base = new Cube();
    setTwist(base, v);
    for (let m = 0; m < 18; m++) twistMove[v * 18 + m] = twistCoord(base.clone().turn(m));
  }
  for (let v = 0; v < 2048; v++) {
    const base = new Cube();
    setFlip(base, v);
    for (let m = 0; m < 18; m++) flipMove[v * 18 + m] = flipCoord(base.clone().turn(m));
  }
  for (let v = 0; v < SLICES; v++) {
    const base = new Cube();
    setSlice(base, v);
    for (let m = 0; m < 18; m++) sliceMove[v * 18 + m] = sliceCoord(base.clone().turn(m));
  }
}

function buildPhase2Tables(): void {
  // The phase-2 edge coordinates are only defined inside G1, and a quarter
  // turn of R, L, F or B leaves G1 — so the edge tables are built by applying
  // each of the ten G1 moves whole to a representative state, never by
  // composing quarter-turn tables (whose intermediate states are outside G1
  // and would corrupt the result).
  // The corner permutation is defined on every state, so its tables are
  // composed from the six quarter turns instead: cornerMove18 holds all 18
  // moves (phase 1 tracks the coordinate too), cornerMove the ten G1 moves.
  const cornerQuarter = new Uint16Array(40320 * 6);
  cornerMove18 = new Uint16Array(40320 * 18);
  cornerMove = new Uint16Array(40320 * 10);
  for (let v = 0; v < 40320; v++) {
    const corners = permUnrank(v, 8);
    for (let f = 0; f < 6; f++) {
      const mc = MOVES[f * 3].cp;
      const nc = new Array<number>(8);
      for (let i = 0; i < 8; i++) nc[i] = corners[mc[i]];
      cornerQuarter[v * 6 + f] = permRank(nc);
    }
  }
  // Separate pass: composing row v needs rows of other coordinates, which
  // only exist once every quarter-turn row above is filled.
  for (let v = 0; v < 40320; v++) {
    for (let f = 0; f < 6; f++) {
      const c1 = cornerQuarter[v * 6 + f];
      const c2 = cornerQuarter[c1 * 6 + f];
      const c3 = cornerQuarter[c2 * 6 + f];
      cornerMove18[v * 18 + f * 3] = c1;
      cornerMove18[v * 18 + f * 3 + 1] = c2;
      cornerMove18[v * 18 + f * 3 + 2] = c3;
    }
    for (let k = 0; k < 10; k++) cornerMove[v * 10 + k] = cornerMove18[v * 18 + P2_MOVES[k]];
  }
  udEdgeMove = new Uint16Array(40320 * 10);
  slicePermMove = new Uint16Array(24 * 10);
  for (let v = 0; v < 40320; v++) {
    const udEdges = permUnrank(v, 8);
    for (let k = 0; k < 10; k++) {
      const mv = MOVES[P2_MOVES[k]];
      const ep = udEdges.concat([8, 9, 10, 11]);
      const ne = new Array<number>(12);
      for (let i = 0; i < 12; i++) ne[i] = ep[mv.ep[i]];
      udEdgeMove[v * 10 + k] = permRank(ne.slice(0, 8));
    }
  }
  for (let v = 0; v < 24; v++) {
    const sliceEdges = permUnrank(v, 4).map((e) => e + 8);
    const ep = [0, 1, 2, 3, 4, 5, 6, 7].concat(sliceEdges);
    for (let k = 0; k < 10; k++) {
      const mv = MOVES[P2_MOVES[k]];
      const ne = new Array<number>(12);
      for (let i = 0; i < 12; i++) ne[i] = ep[mv.ep[i]];
      slicePermMove[v * 10 + k] = permRank(ne.slice(8).map((e) => e - 8));
    }
  }
}

/**
 * Builds the Flip x Twist pruning table and packs it two distances to a
 * byte. The product BFS runs flip-major so no division is needed per step.
 * Distances are clamped at 15 (the packing width); the exact maximum is 9,
 * and a clamped value would still be an admissible lower bound.
 */
function pruneFlipTwistPack(): void {
  const TW = 2187;
  const dist = new Int8Array(2048 * TW).fill(-1);
  const queue = new Int32Array(2048 * TW);
  let head = 0;
  let tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const s = queue[head++];
    const flip = (s / TW) | 0;
    const twist = s - flip * TW;
    const d = dist[s] + 1;
    const fRow = flip * 18;
    const tRow = twist * 18;
    for (let m = 0; m < 18; m++) {
      const t = flipMove[fRow + m] * TW + twistMove[tRow + m];
      if (dist[t] === -1) {
        dist[t] = d;
        queue[tail++] = t;
      }
    }
  }
  pruneFTPacked = new Uint8Array((dist.length + 1) >> 1);
  for (let i = 0; i < dist.length; i++) {
    const v = dist[i] > 15 ? 15 : dist[i];
    if ((i & 1) === 0) pruneFTPacked[i >> 1] |= v;
    else pruneFTPacked[i >> 1] |= v << 4;
  }
}

/** A Flip x Twist distance from the nibble-packed table. */
function ftDist(s: number): number {
  const b = pruneFTPacked[s >> 1];
  return (s & 1) === 0 ? (b & 15) : (b >> 4);
}

/** Breadth-first distances from state 0 over the given transition function. */
function bfs(size: number, step: (state: number, move: number) => number, moveCount: number): Int8Array {
  const dist = new Int8Array(size).fill(-1);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const s = queue[head++];
    const d = dist[s] + 1;
    for (let m = 0; m < moveCount; m++) {
      const t = step(s, m);
      if (dist[t] === -1) {
        dist[t] = d;
        queue[tail++] = t;
      }
    }
  }
  return dist;
}

// ---------------------------------------------------------------------------
// The search.
// ---------------------------------------------------------------------------

/**
 * Whether `face` may follow `prevFace` (both 0..5, prevFace -1 at the start).
 * The same face twice in a row is one move, not two, so it is never
 * generated; opposite faces commute, so on each axis only the
 * first-face-then-second order is generated (U before D, R before L,
 * F before B), which halves the tree without losing any state.
 */
function moveAllowed(face: number, prevFace: number): boolean {
  if (prevFace < 0) return true;
  if (face === prevFace) return false;
  if (face % 3 === prevFace % 3 && face < prevFace) return false;
  return true;
}

/** Allowed moves per previous face (index prevFace + 1), rules applied once. */
const P1_LISTS: number[][] = [];
const P2_LISTS: number[][] = [];
for (let pf = -1; pf < 6; pf++) {
  const l1: number[] = [];
  for (let m = 0; m < 18; m++) if (moveAllowed((m / 3) | 0, pf)) l1.push(m);
  P1_LISTS.push(l1);
  const l2: number[] = [];
  for (let k = 0; k < 10; k++) if (moveAllowed((P2_MOVES[k] / 3) | 0, pf)) l2.push(k);
  P2_LISTS.push(l2);
}

// Scratch edge permutations for tryPhase2 (no allocation on the hot path),
// and allocation-free factorial ranks of the two phase-2 edge coordinates.
const epWorkA = new Array<number>(12);
const epWorkB = new Array<number>(12);
const FACTS = [1, 1, 2, 6, 24, 120, 720, 5040];

function udRankOf(ep: number[]): number {
  let rank = 0;
  for (let i = 0; i < 8; i++) {
    let s = 0;
    for (let j = i + 1; j < 8; j++) if (ep[j] < ep[i]) s++;
    rank += s * FACTS[7 - i];
  }
  return rank;
}

function sliceRankOf(ep: number[]): number {
  let rank = 0;
  for (let i = 0; i < 4; i++) {
    let s = 0;
    for (let j = i + 1; j < 4; j++) if (ep[8 + j] < ep[8 + i]) s++;
    rank += s * FACTS[3 - i];
  }
  return rank;
}

export interface SolveResult {
  moves: number[] | null;
  nodes: number;
  /** True when the whole space up to the bound was explored (no abort). */
  completed: boolean;
}

interface Phase2Memo {
  limit: number; // the largest depth bound this state was fully searched to
  moves: number[] | null; // the optimal phase-2 continuation, once found
}

// Per-solve state, kept in module variables so the recursive searches stay lean.
let startCube: Cube;
let nodes = 0;
let nodeCap = 0;
let aborted = false;
let best: number[] | null = null;
let bound = 22; // no solution longer than this is accepted; tightens as solutions land
let targetD1 = 0;
let path1: number[] = [];
let path2: number[] = [];
let memo = new Map<number, Phase2Memo>();

/**
 * Solves one cube within the given node budget, accepting only solutions of
 * at most `initialBound` moves. Returns the shortest solution found, or null
 * when the budget ran out (or the space was exhausted) before any solution
 * within the bound was found. `completed` reports that the search finished
 * the whole space up to its final bound without aborting, which proves the
 * returned solution optimal for this decomposition — or, with a null result,
 * proves no solution within the bound exists here.
 *
 * The widening safety net (accept 23, 24, ... when nothing at all was found)
 * only applies to a full-bound search (initialBound >= 22); an
 * improvement-only search (initialBound < 22) never widens, because the
 * caller already holds a solution of initialBound + 1.
 */
export function solveCube(start: Cube, cap: number, initialBound = 22): SolveResult {
  initTables();
  startCube = start;
  nodes = 0;
  nodeCap = cap;
  aborted = false;
  best = null;
  bound = initialBound;
  path1 = [];
  path2 = [];
  memo = new Map();
  const tw = twistCoord(start);
  const fl = flipCoord(start);
  const sl = sliceCoord(start);
  const cp0 = cornerPermCoord(start);
  const h0 = Math.max(
    pruneFlipSlice[fl * SLICES + sl],
    pruneTwistSlice[tw * SLICES + sl],
    ftDist(fl * 2187 + tw),
  );
  while (true) {
    for (let d1 = h0; d1 <= bound; d1++) {
      targetD1 = d1;
      dfs1(tw, fl, sl, cp0, 0);
      if (aborted) return { moves: best, nodes, completed: false };
    }
    if (best !== null) return { moves: best, nodes, completed: true };
    if (bound >= 26 || initialBound < 22) return { moves: null, nodes, completed: true };
    bound++; // safety net only: widen the accepted length and search again
  }
}

function dfs1(tw: number, fl: number, sl: number, cp: number, depth: number): void {
  if (aborted) return;
  if (tw === 0 && fl === 0 && sl === 0) tryPhase2(depth, cp);
  if (depth === targetD1) return;
  const prevFace = depth === 0 ? -1 : ((path1[depth - 1] / 3) | 0);
  const rem = targetD1 - depth - 1;
  const twRow = tw * 18;
  const flRow = fl * 18;
  const slRow = sl * 18;
  const cpRow = cp * 18;
  for (const m of P1_LISTS[prevFace + 1]) {
    // The budget counts expansions (one per move tried), the unit the
    // per-cube caps in main.ts were calibrated in.
    if (++nodes > nodeCap) {
      aborted = true;
      return;
    }
    const ntw = twistMove[twRow + m];
    const nfl = flipMove[flRow + m];
    const nsl = sliceMove[slRow + m];
    if (pruneFlipSlice[nfl * SLICES + nsl] > rem) continue;
    if (pruneTwistSlice[ntw * SLICES + nsl] > rem) continue;
    if (ftDist(nfl * 2187 + ntw) > rem) continue;
    path1.push(m);
    dfs1(ntw, nfl, nsl, cornerMove18[cpRow + m], depth + 1);
    path1.pop();
    if (aborted) return;
  }
}

/** Phase 2 from the G1 state that path1 reaches; records any better solution. */
function tryPhase2(d1len: number, cpCoord: number): void {
  const maxD2 = bound - d1len;
  if (maxD2 < 0) return;
  // Rebuild the edge permutation at the end of path1 in scratch arrays
  // (orientations do not feed the phase-2 coordinates). The corner
  // permutation coordinate is tracked incrementally by dfs1 itself.
  let src = epWorkA;
  let dst = epWorkB;
  for (let i = 0; i < 12; i++) src[i] = startCube.ep[i];
  for (const m of path1) {
    const mv = MOVES[m];
    for (let i = 0; i < 12; i++) dst[i] = src[mv.ep[i]];
    const t = src;
    src = dst;
    dst = t;
  }
  const sol2 = solvePhase2(
    cpCoord,
    udRankOf(src),
    sliceRankOf(src),
    maxD2,
    d1len === 0 ? -1 : path1[d1len - 1],
  );
  if (sol2 !== null) {
    best = path1.concat(sol2);
    bound = best.length - 1;
  }
}

/**
 * The shortest phase-2 continuation of a G1 state within maxD2 moves, or
 * null. Results are memoised per state: a found continuation is optimal
 * (iterative deepening meets the shortest first), and a state searched to
 * some bound without success is not searched again to a smaller bound.
 */
function solvePhase2(cp: number, ud: number, sp: number, maxD2: number, lastMove: number): number[] | null {
  const key = (cp * 40320 + ud) * 24 + sp;
  const hit = memo.get(key);
  if (hit !== undefined) {
    if (hit.moves !== null) return hit.moves.length <= maxD2 ? hit.moves.slice() : null;
    if (hit.limit >= maxD2) return null;
  }
  const h = Math.max(pruneCornerSlice[cp * 24 + sp], pruneUdSlice[ud * 24 + sp]);
  let found: number[] | null = null;
  for (let d2 = h; d2 <= maxD2; d2++) {
    path2 = [];
    if (dfs2(cp, ud, sp, 0, d2, lastMove)) {
      found = path2.slice(); // a copy: the caller keeps mutating path2's array
      break;
    }
    if (aborted) break;
  }
  if (!aborted) {
    if (found !== null) memo.set(key, { limit: maxD2, moves: found });
    else memo.set(key, { limit: Math.max(maxD2, hit?.limit ?? 0), moves: hit?.moves ?? null });
  }
  return found;
}

function dfs2(cp: number, ud: number, sp: number, depth: number, target: number, prevMove: number): boolean {
  if (aborted) return false;
  if (cp === 0 && ud === 0 && sp === 0) return true;
  if (depth === target) return false;
  const prevFace = prevMove < 0 ? -1 : ((prevMove / 3) | 0);
  const rem = target - depth - 1;
  const cpRow = cp * 10;
  const udRow = ud * 10;
  const spRow = sp * 10;
  for (const k of P2_LISTS[prevFace + 1]) {
    if (++nodes > nodeCap) {
      aborted = true;
      return false;
    }
    const m = P2_MOVES[k];
    const ncp = cornerMove[cpRow + k];
    const nud = udEdgeMove[udRow + k];
    const nsp = slicePermMove[spRow + k];
    if (pruneCornerSlice[ncp * 24 + nsp] > rem) continue;
    if (pruneUdSlice[nud * 24 + nsp] > rem) continue;
    path2.push(m);
    if (dfs2(ncp, nud, nsp, depth + 1, target, m)) return true;
    path2.pop();
    if (aborted) return false;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Alternative decompositions: frame rotations and inversion.
//
// The two-phase split privileges one axis: the slice is the layer between
// the U and D faces, and phase 2 may only turn U, D and the half turns of
// the other faces. Nothing about a scrambled cube privileges that axis, so
// the same search is worth running with a different axis in the U/D role.
// A frame rotation renames the directions: every facelet keeps its colour
// identity but is described from a rotated frame, which is a different cube
// state whose two-phase totals differ. A solution found in the rotated
// frame maps back by renaming each move's face through the inverse
// rotation (a proper rotation preserves the turning direction about the
// outward normal, so the power is unchanged).
//
// Inversion is the other free change of decomposition: the phase-1 /
// phase-2 split of the inverse cube is unrelated to the original's, and a
// solution of the inverse, read backwards with each move inverted, solves
// the original.
// ---------------------------------------------------------------------------

type Vec = [number, number, number];

// The 3D embedding of the facelet net (face order U,R,F,D,L,B, each face's
// nine facelets row by row as seen from outside): every facelet gets the
// point it sits on and its outward normal. col/row are the directions of
// increasing column / row index in that outside view.
const FACE_FRAME: { center: Vec; normal: Vec; col: Vec; row: Vec }[] = [
  { center: [0, 1, 0], normal: [0, 1, 0], col: [1, 0, 0], row: [0, 0, 1] }, // U
  { center: [1, 0, 0], normal: [1, 0, 0], col: [0, 0, -1], row: [0, -1, 0] }, // R
  { center: [0, 0, 1], normal: [0, 0, 1], col: [1, 0, 0], row: [0, -1, 0] }, // F
  { center: [0, -1, 0], normal: [0, -1, 0], col: [1, 0, 0], row: [0, 0, -1] }, // D
  { center: [-1, 0, 0], normal: [-1, 0, 0], col: [0, 0, 1], row: [0, -1, 0] }, // L
  { center: [0, 0, -1], normal: [0, 0, -1], col: [-1, 0, 0], row: [0, -1, 0] }, // B
];
const FACELET_POINT: Vec[] = [];
const FACELET_NORMAL: Vec[] = [];
for (let f = 0; f < 6; f++) {
  const d = FACE_FRAME[f];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      FACELET_POINT.push([
        d.center[0] + d.col[0] * (c - 1) + d.row[0] * (r - 1),
        d.center[1] + d.col[1] * (c - 1) + d.row[1] * (r - 1),
        d.center[2] + d.col[2] * (c - 1) + d.row[2] * (r - 1),
      ]);
      FACELET_NORMAL.push(d.normal);
    }
  }
}
const faceletIndex = new Map<string, number>();
for (let i = 0; i < 54; i++) {
  faceletIndex.set(FACELET_POINT[i].join(',') + '|' + FACELET_NORMAL[i].join(','), i);
}

interface FrameRotation {
  /** Where a direction vector points after the rotation. */
  vec: (v: Vec) => Vec;
  /** letter[f] is the face letter that face f's colour carries afterwards. */
  letter: string;
  /** faceBack[rotated face] is the original face a move on it acts on. */
  faceBack: number[];
}

// The identity, and the two rotations that hand the U/D role to another
// axis: (x,y,z) -> (x,z,-y) brings the F/B axis into the U/D role (it sends
// the F normal to the U direction), and (x,y,z) -> (-y,x,z) does the same
// for the R/L axis. The letter strings list, for faces U,R,F,D,L,B in
// order, the face each normal lands on; faceBack is the inverse renaming,
// used on the way back for moves.
const FRAME_IDENTITY: FrameRotation = {
  vec: (v) => v,
  letter: 'URFDLB',
  faceBack: [0, 1, 2, 3, 4, 5],
};
const FRAME_FRONT_AXIS: FrameRotation = {
  vec: ([x, y, z]) => [x, z, -y],
  letter: 'BRUFLD',
  faceBack: [2, 1, 3, 5, 4, 0],
};
const FRAME_RIGHT_AXIS: FrameRotation = {
  vec: ([x, y, z]) => [-y, x, z],
  letter: 'LUFRDB',
  faceBack: [1, 3, 2, 4, 0, 5],
};

/** The cube state that `start` becomes when described in the rotated frame. */
function rotateFrame(start: Cube, rot: FrameRotation): Cube {
  const s = cubeToFacelets(start);
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) {
    const p = rot.vec(FACELET_POINT[i]);
    const n = rot.vec(FACELET_NORMAL[i]);
    const j = faceletIndex.get(p.join(',') + '|' + n.join(','))!;
    out[j] = rot.letter['URFDLB'.indexOf(s[i])];
  }
  const rotated = cubeFromFacelets(out.join(''));
  if (rotated === null) throw new Error('frame rotation produced no cube');
  return rotated;
}

/** A rotated frame's solution, renamed back into the original frame. */
function movesBack(moves: number[], rot: FrameRotation): number[] {
  return moves.map((m) => rot.faceBack[(m / 3) | 0] * 3 + (m % 3));
}

/** The inverse cube state: solving it and inverting the answer solves the original. */
function inverseCube(c: Cube): Cube {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) {
    inv.cp[c.cp[i]] = i;
    inv.co[c.cp[i]] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inv.ep[c.ep[i]] = i;
    inv.eo[c.ep[i]] = c.eo[i]; // edge orientations are their own inverse (mod 2)
  }
  return inv;
}

/** A solution of the inverse cube, turned into a solution of the original. */
function invertSequence(moves: number[]): number[] {
  const invPow = [2, 1, 0]; // quarter <-> counter-quarter, half stays half
  return moves.slice().reverse().map((m) => ((m / 3) | 0) * 3 + invPow[m % 3]);
}

interface Decomposition {
  rot: FrameRotation;
  inverted: boolean;
}

/** The six decompositions, in the order the driver tries them. */
const DECOMPOSITIONS: Decomposition[] = [
  { rot: FRAME_IDENTITY, inverted: false },
  { rot: FRAME_IDENTITY, inverted: true },
  { rot: FRAME_FRONT_AXIS, inverted: false },
  { rot: FRAME_FRONT_AXIS, inverted: true },
  { rot: FRAME_RIGHT_AXIS, inverted: false },
  { rot: FRAME_RIGHT_AXIS, inverted: true },
];

/**
 * Solves one cube through all six decompositions within a shared node
 * allowance. The allowance is sliced evenly over the decompositions that
 * remain, so nodes a decomposition does not use (because it proved its
 * space) roll forward. Every search after the first is improvement-only:
 * its bound is the current best length minus one. Returns the shortest
 * solution found and the total nodes spent.
 */
export function solveMulti(start: Cube, allowance: number): SolveResult {
  initTables();
  let bestMoves: number[] | null = null;
  let spent = 0;
  let completedAll = true;
  for (let di = 0; di < DECOMPOSITIONS.length; di++) {
    const left = allowance - spent;
    if (left <= 0) {
      completedAll = false;
      break;
    }
    const d = DECOMPOSITIONS[di];
    let target = rotateFrame(start, d.rot);
    if (d.inverted) target = inverseCube(target);
    const boundIn = bestMoves === null ? 22 : bestMoves.length - 1;
    if (boundIn < 0) break;
    const slice = Math.ceil(left / (DECOMPOSITIONS.length - di));
    const r = solveCube(target, slice, boundIn);
    spent += r.nodes;
    if (!r.completed) completedAll = false;
    if (r.moves !== null) {
      let cand = d.inverted ? invertSequence(r.moves) : r.moves;
      cand = movesBack(cand, d.rot);
      if (bestMoves === null || cand.length < bestMoves.length) bestMoves = cand;
    }
  }
  if (bestMoves === null && allowance - spent > 0) {
    // Insurance only: no decomposition produced a solution inside its
    // slice (never seen on the practice set). Spend what is left on one
    // plain full-bound search of the cube as given.
    const r = solveCube(start, allowance - spent, 22);
    spent += r.nodes;
    if (r.moves !== null) bestMoves = r.moves;
  }
  return { moves: bestMoves, nodes: spent, completed: completedAll && bestMoves !== null };
}
