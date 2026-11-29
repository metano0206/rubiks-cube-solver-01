[![make.fun bounty](https://make.fun/api/og/competition-badge/rubiks-cube-solver-01-run-20261129?metric=bounty)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![make.fun rank](https://make.fun/api/og/competition-badge/rubiks-cube-solver-01-run-20261129?metric=rank)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![make.fun reward](https://make.fun/api/og/competition-badge/rubiks-cube-solver-01-run-20261129?metric=reward)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

# Rubik's Cube Solver

Entry for the make.fun bounty [rubiks-cube-solver-01-run-20261129](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129).

An original implementation of Herbert Kociemba's two-phase algorithm,
written from scratch for this bounty. Phase 1 brings the cube into the
subgroup G1 (orientations solved, slice edges in the slice); phase 2 solves
inside G1 using only U, D and half turns of R, L, F, B. Both phases are
IDA\* searches guided by pattern databases — Flip×Slice, Twist×Slice and
Flip×Twist for phase 1, CornerPerm×SlicePerm and UDEdgePerm×SlicePerm for
phase 2 — taking the maximum of the tables, never the sum.

Everything the search needs is generated at startup in about two seconds:
cubie move tables derived from the geometry of the cube, coordinate move
tables, and the five pruning tables by breadth-first search. Nothing is
precomputed on disk and nothing is downloaded.

The run is deterministic by construction. The whole set of ten cubes shares
a budget of 850 million search expansions (at most 85M per cube, with a
reserve kept for the cubes still to come); the search never reads the clock
and uses no randomness, so two executions write byte-identical answers.

Each cube's allowance is spent across six decompositions of the same
two-phase split: the three choices of which physical axis plays the U/D
role (the slice and the phase-2 move set are defined relative to that
axis), each run on the cube and on its inverse. The split is not symmetric
under either change, so the six searches reach different intermediate
states and different totals. The driver keeps the shortest solution found
anywhere and hands every later search the bound "current best minus one",
so later searches only pay for states that could still improve the answer,
and node slices a search does not use roll forward to the searches that
remain.

On the kit's practice set this solves all ten cubes in 183 moves total
(score 725,481, against the house two-phase baseline's 564,967 and the
first version's 662,198) in about thirty-three seconds of the sixty
allowed. On twenty freshly generated random scrambles it likewise never
returned a longer solution than the first version for any single cube
(346 moves against 364 in total).

## Layout

- `main.ts` — reads `/input/<id>/cube.txt`, writes `/output/<id>/solution.txt`
  (paths overridable via `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR`), and
  splits the node budget across the set.
- `cube.ts` — the cubie model: move tables, facelet conversion, and the
  coordinates (twist, flip, slice, corner and edge permutations).
- `solver.ts` — table generation, the two-phase IDA\* search, and the
  six-decomposition driver (`solveMulti`) with its frame rotations and
  cube inversion.

Run it with Node 22 or newer (type-stripping, no build step, no
dependencies):

```
node main.ts
```
