# ゼラチナスキューブ

[English](README.md) · [仕様書](docs/SPECS.ja.md)

回転すると柔らかなピースが変形してくっつきます。

## Three.js 版のインストール

```sh
npm install @arcanumcube/theme-gelatinous-cube @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { gelatinousCubeTheme } from '@arcanumcube/theme-gelatinous-cube';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, theme: gelatinousCubeTheme() });
await cube.init();
```

## ネイティブ WebGPU

Three.js を使わない場合は、以下のサブパスから読み込みます。押し込み、粘着、復元を共通の CPU ソルバーで計算し、WebGPU の頂点シェーダーで本体とステッカーを変形します。CPU 版は `physics.iterations` の上限が 4 です。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { gelatinousCubeTheme } from '@arcanumcube/theme-gelatinous-cube/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), theme: gelatinousCubeTheme() });
await cube.init();
```
