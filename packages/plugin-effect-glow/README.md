# Experimental Glow effect for Arcanum Cube

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Give stickers a soft glow that pulses when the cube is solved.

## Three.js installation

```sh
npm install @arcanumcube/plugin-effect-glow @arcanumcube/arcanumcube three
```

For TypeScript projects, also install the Three.js type declarations.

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

## Native WebGPU

Use these imports to render without Three.js. The renderer adds halos around emissive surfaces in the same render pass. `createGlowPipeline()` is specific to Three.js.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { glowEffect } from '@arcanumcube/plugin-effect-glow/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), plugins: [glowEffect()] });
await cube.init();
```
