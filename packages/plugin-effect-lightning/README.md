# Arcanum Cube Lightning

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Draw electric arcs across stickers and a burst when the cube is solved.

## Install

```sh
npm install @arcanumcube/plugin-effect-lightning @arcanumcube/arcanumcube three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { lightningEffect } from '@arcanumcube/plugin-effect-lightning';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, plugins: [lightningEffect()] });
await cube.init();
```
