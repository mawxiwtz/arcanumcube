# Arcanum Cube 雷エフェクト

[English](README.md) · [仕様書](docs/SPECS.ja.md)

ステッカーの表面を走る放電と、完成時の発光を追加します。

## Three.js 版のインストール

```sh
npm install @arcanumcube/plugin-effect-lightning @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { lightningEffect } from '@arcanumcube/plugin-effect-lightning';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, plugins: [lightningEffect()] });
await cube.init();
```

## ネイティブ WebGPU

Three.js を使わない場合は、以下のサブパスから読み込みます。CPU で放電経路と分岐を計算し、WebGPU で芯と光を加算描画します。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { lightningEffect } from '@arcanumcube/plugin-effect-lightning/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), plugins: [lightningEffect()] });
await cube.init();
```
