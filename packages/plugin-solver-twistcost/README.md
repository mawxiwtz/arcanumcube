# TwistCost Solver for Arcanum Cube

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

TwistCost uses the original Arcanum Cube Demo model to guide best-first search.

## Install

```sh
npm install @arcanumcube/plugin-solver-twistcost @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { twistCostSolver } from '@arcanumcube/plugin-solver-twistcost';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, solver: twistCostSolver() });
await cube.init();
```
