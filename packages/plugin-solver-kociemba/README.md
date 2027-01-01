# Kociemba Solver

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Solve a 3×3×3 cube with Kociemba’s two-phase search.

## Install

```sh
npm install @arcanumcube/plugin-solver-kociemba @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { kociembaSolver } from '@arcanumcube/plugin-solver-kociemba';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, solver: kociembaSolver() });
await cube.init();
```
