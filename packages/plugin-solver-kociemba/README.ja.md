# Kociemba Solver

[English](README.md) · [仕様書](docs/SPECS.ja.md)

Kociemba の二段階探索で3×3×3のキューブを解きます。

## インストール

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
