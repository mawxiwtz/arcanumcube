# Arcanum Cube 実験用 Glow

[English](README.md) · [仕様書](docs/SPECS.ja.md)

ステッカーを発光させ、完成時に光を脈動させます。

## Three.js 版のインストール

```sh
npm install @arcanumcube/plugin-effect-glow @arcanumcube/arcanumcube three
```

TypeScript を使う場合は Three.js の型定義もインストールしてください。

```sh
npm install -D @types/three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { glowEffect } from '@arcanumcube/plugin-effect-glow';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, plugins: [glowEffect()] });
await cube.init();
```

## ネイティブ WebGPU

Three.js を使わない場合は、以下のサブパスから読み込みます。発光面の光を同じレンダーパス内で加算します。Three.js 用の `createGlowPipeline()` は不要です。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { glowEffect } from '@arcanumcube/plugin-effect-glow/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), plugins: [glowEffect()] });
await cube.init();
```
