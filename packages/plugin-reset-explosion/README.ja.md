# Arcanum Cube Reset Explosion

[English](README.md) · [仕様書](docs/SPECS.ja.md)

ピースが飛び散ったあと、完成したキューブに戻ります。

## インストール

```sh
npm install @arcanumcube/plugin-reset-explosion @arcanumcube/arcanumcube
```

```ts
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { resetExplosion } from '@arcanumcube/plugin-reset-explosion';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer(), container, plugins: [resetExplosion()] });
await cube.init();
await cube.scramble();
await cube.reset();
```

組み込みの WebGL・WebGPU はこの演出に対応します。独自レンダラーでは `supportsAnimation: true` が必要です。
