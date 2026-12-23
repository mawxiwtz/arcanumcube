# Arcanum Cube Core

[English](README.md) · [仕様書](docs/SPECS.ja.md)

ブラウザーと Node.js で動作する、実行時依存ゼロのキューブコアです。

## インストール

```sh
npm install @arcanumcube/core
```

```ts
import { ArcanumCubeCore } from '@arcanumcube/core';

const cube = new ArcanumCubeCore();
cube.twist('R');
console.log(cube.getStickerColors());
```
