# TwistCost Solver for Arcanum Cube

[English](README.md) · [仕様書](docs/SPECS.ja.md)

学習モデルの予測値を使って解法を探索します。

## インストール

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
