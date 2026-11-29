[![make.fun bounty](https://make.fun/api/og/competition-badge/rubiks-cube-solver-01-run-20261129?metric=bounty)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![make.fun rank](https://make.fun/api/og/competition-badge/rubiks-cube-solver-01-run-20261129?metric=rank)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![make.fun reward](https://make.fun/api/og/competition-badge/rubiks-cube-solver-01-run-20261129?metric=reward)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

# Rubik's Cube Solver

Entry for the make.fun bounty [rubiks-cube-solver-01-run-20261129](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129).

An original implementation of Herbert Kociemba's two-phase algorithm,
written from scratch for this bounty. Phase 1 brings the cube into the
subgroup G1 (orientations solved, slice edges in the slice); phase 2 solves
inside G1 using only U, D and half turns of R, L, F, B. Both phases are
IDA\* searches guided by pattern databases — Flip×Slice and Twist×Slice for
phase 1, CornerPerm×SlicePerm and UDEdgePerm×SlicePerm for phase 2 — taking
the maximum of each pair, never the sum.

Everything the search needs is generated at startup in about two seconds:
cubie move tables derived from the geometry of the cube, coordinate move
tables, and the four pruning tables by breadth-first search. Nothing is
precomputed on disk and nothing is downloaded.

The run is deterministic by construction. The whole set of ten cubes shares
a budget of 300M search expansions (at most 30M per cube, with a reserve
kept for the cubes still to come); the search never reads the clock and
uses no randomness, so two executions write byte-identical answers. On the
kit's practice set it solves all ten cubes in 195 moves total (score
662,198, against the house two-phase baseline's 564,967) in about eleven
seconds of the sixty allowed.

## Layout

- `main.ts` — reads `/input/<id>/cube.txt`, writes `/output/<id>/solution.txt`
  (paths overridable via `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR`), and
  splits the node budget across the set.
- `cube.ts` — the cubie model: move tables, facelet conversion, and the
  coordinates (twist, flip, slice, corner and edge permutations).
- `solver.ts` — table generation and the two-phase IDA\* search.

Run it with Node 22 or newer (type-stripping, no build step, no
dependencies):

```
node main.ts
```
