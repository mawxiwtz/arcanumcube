# Clay Theme

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Give the cube a matte clay finish.

## Install

```sh
npm install @arcanumcube/theme-clay @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { clayTheme } from '@arcanumcube/theme-clay';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, theme: clayTheme() });
await cube.init();
```

For native WebGPU without Three.js, import the theme from `@arcanumcube/theme-clay/webgpu` and use `webgpuRenderer()`.
