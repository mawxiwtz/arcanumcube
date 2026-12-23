# Gelatinous Cube

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Watch soft pieces flex and stick together as you turn the cube.

## Install

```sh
npm install @arcanumcube/theme-gelatinous-cube @arcanumcube/arcanumcube three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { gelatinousCubeTheme } from '@arcanumcube/theme-gelatinous-cube';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, theme: gelatinousCubeTheme() });
await cube.init();
```
