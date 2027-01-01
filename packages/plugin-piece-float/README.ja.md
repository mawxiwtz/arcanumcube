# Arcanum Cube Float プラグイン

[English](README.md) · [仕様書](docs/SPECS.ja.md)

ピースを一つずつゆっくり浮遊させます。

## インストール

```sh
npm install @arcanumcube/plugin-piece-float @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { floatPieces } from '@arcanumcube/plugin-piece-float';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, plugins: [floatPieces()] });
await cube.init();
```
