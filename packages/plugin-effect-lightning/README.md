# Arcanum Cube Lightning

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Draw electric arcs across stickers and a burst when the cube is solved.

## Three.js installation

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

## Native WebGPU

Use these imports to render without Three.js. The CPU computes arc paths and branches. WebGPU draws the cores and halos using additive blending.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { lightningEffect } from '@arcanumcube/plugin-effect-lightning/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), plugins: [lightningEffect()] });
await cube.init();
```
