// main.ts — entry point: answers every instance of a set in one run.
//
// Reads /input/<id>/cube.txt (or $MAKEFUN_INPUT_DIR) and writes
// /output/<id>/solution.txt (or $MAKEFUN_OUTPUT_DIR), creating each output
// directory. An instance whose cube.txt is unreadable or names no reachable
// cube still gets its answer file — an empty line, worth no points but in
// the stated format — and never stops the run.
//
// The wall is budgeted by work, never by the clock: the whole set shares a
// budget of 850 million search nodes, at most 85M per cube, and every cube
// keeps an 85M-node reserve for each cube after it, so an early cube cannot
// starve the later ones. Unused budget rolls forward to the cubes that
// remain. Each cube's allowance is spent by solveMulti across six
// two-phase decompositions (three choices of U/D axis, on the cube and on
// its inverse). The budget is lower than the second version's 1.1 billion
// because the third phase-1 pruning table (Flip x Twist) makes every node
// dearer and buys more depth per node than the extra nodes did.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOVE_NAMES, cubeFromFacelets } from './cube.ts';
import { initTables, solveMulti } from './solver.ts';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const TOTAL_NODES = 850_000_000;
const PER_CUBE_NODES = 85_000_000;
const RESERVE_PER_REMAINING = 85_000_000;

function main(): void {
  const ids = readdirSync(INPUT_DIR).sort();
  initTables();
  let usedNodes = 0;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    let answer = '\n';
    try {
      const raw = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
      const cube = cubeFromFacelets(raw);
      if (cube !== null) {
        const reserve = RESERVE_PER_REMAINING * (ids.length - 1 - i);
        const cap = Math.max(0, Math.min(PER_CUBE_NODES, TOTAL_NODES - usedNodes - reserve));
        const result = solveMulti(cube, cap);
        usedNodes += result.nodes;
        if (result.moves !== null) answer = result.moves.map((m) => MOVE_NAMES[m]).join(' ') + '\n';
      }
    } catch {
      answer = '\n'; // keep the run going: this instance stays unanswered
    }
    mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
    writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), answer);
  }
}

main();
