# Artifact Theme

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Use `artifactTheme()` from `@arcanumcube/theme-artifact` to display weathered black metal, gold engravings, and six plated runes.

## Three.js installation

```sh
npm install @arcanumcube/theme-artifact @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { artifactTheme } from '@arcanumcube/theme-artifact';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, theme: artifactTheme() });
await cube.init();
```

## Native WebGPU

Use these imports to render without Three.js. The native model draws the textured metal shell, its relief, gold trim and six runes. It uses `createImageBitmap` and `OffscreenCanvas` to decode maps.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { artifactTheme } from '@arcanumcube/theme-artifact/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), theme: artifactTheme() });
await cube.init();
```
