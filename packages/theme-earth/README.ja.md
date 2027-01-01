# The Earth

[English](README.md) · [仕様](docs/SPECS.ja.md)

雪山、ジャングル、火山、砂漠、海、峡谷を6面に乗せた小さな地球です。面を回して景色をつなぐと、ラクダや鯨が隣のピースへ移動します。海には帆船が浮かび、峡谷の上にはプロペラ機が飛びます。`objects.airplaneScale` を 0 にすると飛行機を非表示にできます。

```sh
npm install @arcanumcube/theme-earth @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { earthTheme } from '@arcanumcube/theme-earth';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, theme: earthTheme() });
await cube.init();
```

ネイティブ WebGPU 専用の場合は `@arcanumcube/theme-earth/webgpu` からテーマを読み込み、`webgpuRenderer()` を指定します。
