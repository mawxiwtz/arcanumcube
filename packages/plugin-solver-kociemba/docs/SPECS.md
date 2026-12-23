# Kociemba Solver — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

Register `kociembaSolver()` as `solver`. The browser Worker loads the runtime asset via `moduleUrl`. Keep emitted assets with the entry point. Large batches can use WebGPU. Unavailable or failed GPU execution falls back to CPU. `cube.solve({ backend: "cpu" })` forces CPU. The algorithm solves face colors and does not support oriented centers.

```ts
import { solve } from '@arcanumcube/plugin-solver-kociemba';
import { solve as solveInWorker } from '@arcanumcube/plugin-solver-kociemba/node';

const moves = await solve(colors);
const workerMoves = await solveInWorker(colors, { signal, onProgress });
```

Direct search uses the calling thread. The Node entry runs a worker. Supply 54 Core color IDs. Invalid states reject and completed states return an empty list.
