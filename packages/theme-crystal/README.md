# Arcanum Cube Crystal theme

[日本語](README.ja.md) · [Specification](docs/SPECS.md)

Ray trace clear, solid glass pieces and a clear central spindle. Stickers on the flat faces absorb light only from the front. Pure white leaves the glass clear. Select Crystal in the demo or append `?theme=crystal` to its URL.

The demo keeps the white “Arcanum Cube” lettering fixed on a black background. Rotate the cube to see refraction shift the letters through the glass.

- `density` controls how much light the stickers absorb. Higher values deepen the colors. Use any finite value of 0 or greater. The default is 1. At 0, all stickers are clear and colorless.
- `clarity` controls head-on reflections on a scale from 0 to 1. The default of 0 preserves the usual Fresnel reflection. The demo uses 1 to eliminate head-on reflections, making untinted glass nearly transparent while keeping reflections visible at an angle.

## Three.js

```sh
npm install @arcanumcube/theme-crystal @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { crystalTheme } from '@arcanumcube/theme-crystal';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({
    renderer: threeRenderer(),
    container,
    theme: crystalTheme({ ior: 1.5, density: 2.5, clarity: 1 }),
});
await cube.init();
```

For background refraction in Three.js, put the backdrop in the same scene as the cube. The shader cannot sample CSS behind the canvas.

## Native WebGPU

Use these imports to render without Three.js. For refraction in an external pass, pass sampleable color and optional depth views from a prior pass to `cube.view.prepare({ camera, background: { color, depth } })`. Without a background, the shader uses environment lighting and transparency.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { crystalTheme } from '@arcanumcube/theme-crystal/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), theme: crystalTheme() });
await cube.init();
```
