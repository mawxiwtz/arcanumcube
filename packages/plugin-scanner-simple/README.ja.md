# Simple Scanner

[English](README.md) · [仕様書](docs/SPECS.ja.md)

動画や連続するRGBA画像からキューブの配色を認識します。

## インストール

```sh
npm install @arcanumcube/plugin-scanner-simple @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { simpleScanner } from '@arcanumcube/plugin-scanner-simple';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, scanner: simpleScanner() });
await cube.init();
```
