# Arcanum Cube Real theme

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

A WebGL and WebGPU theme with parametric meshes for the centers, edges, corners, fixed internal axis, and stickers.

## Install

```sh
npm install @arcanumcube/theme-real @arcanumcube/arcanumcube three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { realTheme } from '@arcanumcube/theme-real';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, theme: realTheme() });
await cube.init();
```
