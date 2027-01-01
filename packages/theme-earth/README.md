# The Earth

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Turn six miniature landscapes into a living planet. Join the dunes or the ocean and watch a camel or whale cross from one piece to the next. Look for the sailboat at sea and the propeller plane above the canyon. Set `objects.airplaneScale` to 0 to hide the plane.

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

For native WebGPU without Three.js, import the theme from `@arcanumcube/theme-earth/webgpu` and use `webgpuRenderer()`.
