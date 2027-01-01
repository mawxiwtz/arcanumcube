# Reset Explosion for Arcanum Cube

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Scatter the pieces and bring them back together as a solved cube.

## Install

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

Built-in WebGL and WebGPU renderers support this animation. A custom renderer must opt in with `supportsAnimation: true`.
