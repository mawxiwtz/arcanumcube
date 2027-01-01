# Gelatinous Cube

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Watch soft pieces flex and stick together as you turn the cube.

## Three.js installation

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

## Native WebGPU

Use these imports to render without Three.js. The shared CPU solver handles pressure, adhesion and recovery with up to four constraint iterations per step. A WebGPU vertex shader deforms the bodies and stickers together.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { gelatinousCubeTheme } from '@arcanumcube/theme-gelatinous-cube/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), theme: gelatinousCubeTheme() });
await cube.init();
```
