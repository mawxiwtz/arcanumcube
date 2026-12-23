# TwistCost Solver for Arcanum Cube — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

## Usage

TwistCost uses the original Arcanum Cube Demo model to guide best-first search. The browser Worker runs fixed WebGPU compute kernels, with a CPU implementation for browsers without WebGPU or when GPU execution fails. The model is loaded on the first solve that needs it. Widget rendering and the solver can use different backends.

```ts
import { twistCostSolver } from '@arcanumcube/plugin-solver-twistcost';

const moves = await cube.solve({ solver: twistCostSolver() });
await cube.twist(moves);
```

You can also set `solver: twistCostSolver()` in the cube constructor. Pass `backend: 'cpu'` to `cube.solve()` to select CPU execution. `onProgress` reports the prediction-based estimate as a fraction, along with the number of expanded queue entries and the inference backend. The estimate is based on the range of model scores seen so far.

The package ships the inference module and weights alongside its entry point. Deploy these files together or supply explicit `moduleUrl` and `weightsUrl` options. For a bundler, the package's default URLs resolve relative to the module and may be rewritten as emitted assets.

TwistCost solves by face color. Its 18 search moves include middle layers and one quarter-turn at a time. It returns the first solution found. Solving a deeply scrambled cube on the CPU can take substantially longer than using the Kociemba solver.

Before preparing the model, TwistCost checks all solutions up to two quarter-turns in move order, shortest first. These solves skip model progress events. Both backends expand up to 150 queue entries per round. Set `twistCostSolver({ maxExpanded: 50000 })` to limit queue expansions (positive integer, unlimited by default). When the limit prevents further expansion, the solve rejects with `TwistCost expansion limit reached`.

CPU inference uses WebAssembly SIMD when available and falls back to JavaScript. WebGPU submits up to two batches of 100 states and processes results in order. The next automatic solve retries WebGPU after failure. On cancellation the Worker can retain its model if it acknowledges the abort before the next solve and within one second.

## Numerical verification

`npm test` compares 62 fixed states against TensorFlow.js 4.22.0 CPU predictions using the original model, weights, and input encoding. The fixtures include all 24 completed orientations, all 18 single turns, and deterministic scrambles. There is no TensorFlow.js package dependency. The optional fixture regeneration script takes the external TensorFlow.js UMD bundle, the original core source, and the original model directory as arguments.

For the WebGPU comparison, serve the package directory with Vite and open `/test/webgpu.html` from a WebGPU-capable browser:

```sh
npm run dev -- packages/plugin-solver-twistcost
```

The page compares GPU predictions with both the CPU implementation and the TensorFlow.js reference, checks single-state and batched results, and reports timings.

Model weights and the original search are from Arcanum Cube Demo (MIT, copyright 2024 mawxiwtz).
