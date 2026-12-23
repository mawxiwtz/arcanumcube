# Arcanum Cube Core — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

## Runtime and distribution

`@arcanumcube/core` runs in browsers and Node.js without runtime dependencies. The package root provides ESM and corresponding TypeScript declarations. `esm/index.min.js` is browser-native ESM. `index.umd.min.js` exposes `globalThis.ARCANUMCUBE`. Three.js is used by the standalone demo.

## Coordinates and stickers

Coordinates are integers −1, 0, and +1. Positive axes point right (X), up (Y), and front (Z). `FACES` gives the order U, F, R, D, B, L. The six color IDs 0–5 refer to the corresponding solved faces. A surface array has 54 entries. For zero-based row and column, the index is `faceIndex * 9 + row * 3 + column`.

| Face | Fixed coordinate | Increasing column | Increasing row |
| ---- | ---------------- | ----------------- | -------------- |
| U    | y = +1           | +X                | +Z             |
| F    | z = +1           | +X                | −Y             |
| R    | x = +1           | −Z                | −Y             |
| D    | y = −1           | +X                | −Z             |
| B    | z = −1           | −X                | −Y             |
| L    | x = −1           | +Z                | −Y             |

`CubeSnapshot` contains `colors` and 27 `pieces`: six centers, twelve edges, eight corners, and one internal axis. A piece has a stable `id`, a `kind`, its solved position `home`, its current `position`, and `stickers` with current `face` and original `color`. Its `orientation` stores the images of the local X, Y, and Z axes as three vectors, or `null` when the full orientation is unspecified.

## Moves

`TWISTS` lists the 27 tokens. Each base letter means a quarter turn, an apostrophe inverts it, and `2` gives a half turn. For `getTwistRule()`, axis IDs 0, 1, and 2 represent X, Y, and Z. Signed quarter turns follow the right-hand rule around the positive axis.

| Move      | Axis |       Layer | Quarter turns |
| --------- | ---- | ----------: | ------------: |
| U / D / E | Y    | +1 / −1 / 0 |  −1 / +1 / +1 |
| F / B / S | Z    | +1 / −1 / 0 |  −1 / +1 / −1 |
| R / L / M | X    | +1 / −1 / 0 |  −1 / +1 / +1 |

## Core API

| API                                                   | Behavior                                                                                                                                                                                                                   |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `new ArcanumCubeCore({ oriented = false }?)`          | Create a solved cube with empty history. The read-only `oriented` property reports whether completion requires orientation.                                                                                                |
| `ArcanumCubeCore.fromStickerColors(colors, options?)` | Create a cube from 54 array-like color IDs with empty history. Accepts arrays and typed arrays.                                                                                                                            |
| `twist(moveOrMoves)`                                  | Validate every token before changing state. Apply and record the tokens in order.                                                                                                                                          |
| `undo(steps = 1)`                                     | Reverse up to the specified number of recorded turns in reverse order and remove them from history. Zero leaves state intact.                                                                                              |
| `reset()`                                             | Restore the standard solved state, including known orientations, and clear history.                                                                                                                                        |
| `getStickerColors()`, `getHistory()`, `snapshot()`    | Return independent copies.                                                                                                                                                                                                 |
| `isSolved()`                                          | Check that all nine stickers on each face share a color. With `oriented: true`, all 26 surface pieces must also match one common whole-cube rotation of the solved state. An unknown surface orientation fails this check. |

Import validates the array length, integer IDs, nine occurrences per color, matching pieces and sticker placement, center arrangement, edge flips, corner rotations, and permutation parity. Center positions are normalized by a whole-cube rotation before checking the remaining pieces so that middle-layer turns are accepted. Invalid data raises `RangeError`. Edge and corner orientations are reconstructed from colors. For imported centers, the face is known and rotation around its normal is unspecified. Imported centers therefore have `orientation: null`, which persists through turns. The axis stays at the origin, follows middle-layer turns, and returns to the starting orientation on reset or color import. Its orientation does not affect the solved check.

## Helpers

| API                                                            | Behavior                                                                                                                                                                                                                                        |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getFaceNormal(face)`                                          | Return the outward unit vector.                                                                                                                                                                                                                 |
| `getStickerLocation(index)`                                    | Convert a 0–53 sticker index to position and face.                                                                                                                                                                                              |
| `getStickerIndex(position, face)`                              | Convert a valid position on the specified face to its index.                                                                                                                                                                                    |
| `getTwistRule(move)`, `invertTwist(move)`                      | Return the axis, layer, and signed turn count, or return the inverse token.                                                                                                                                                                     |
| `createScramble(steps = 25, { random, doubleTwist = false }?)` | Generate a scramble with no consecutive turns of the same layer. By default, only quarter-turns are used. Set `doubleTwist: true` to also allow half-turns. The move count is a non-negative safe integer and the RNG returns values in [0, 1). |
| `formatStickerNet(colors)`                                     | Format a 54-color array as a multiline net, with U above L/F/R/B and D below.                                                                                                                                                                   |

## Usage

Colors use IDs 0–5 in solved-face order U, F, R, D, B, L. The 54-element array contains nine row-major entries per face. Loading colors validates the reachable state and leaves center rotation around the face normal unspecified. Completion checks face colors by default. Set `oriented: true` in the constructor or in the second argument to `fromStickerColors()` to require matching orientations as well. A color-only import leaves center orientations unknown, so it cannot pass the orientation check.

Use the package root for ESM. On a CDN, use the versioned `esm/index.min.js` for native browser ESM or `index.umd.min.js` for the `globalThis.ARCANUMCUBE` namespace. The class is available as `ARCANUMCUBE.ArcanumCubeCore` in the UMD namespace.

From the repository root, run `npm run dev:core` for the Three.js demo.

`createScramble()` generates quarter-turns by default. Pass `{ doubleTwist: true }` as the second argument to also allow half-turns. Pass a custom random number generator as `random` in that options object.

```ts
import { createScramble } from '@arcanumcube/core';

const moves = createScramble(25, { doubleTwist: true });
```

## Solve from sticker colors

Import `solve(colors)` from `@arcanumcube/plugin-solver-kociemba` to get a sequence of twists using Kociemba's two-phase search. Pass the same 54-color layout returned by `getStickerColors()`. A solved cube returns an empty array. Invalid inputs reject. To run the search off the main thread, use the browser API in `arcanumcube` or `solve(colors, { signal })` from `@arcanumcube/plugin-solver-kociemba/node`.

`historyLength` returns the current move count without cloning the history. `faceOrder(position, corner)` supplies the face order for orientation and solver coordinates.
