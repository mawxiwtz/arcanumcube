# Arcanum Cube Float plugin

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Make each piece float in a gentle rhythm.

## Install

```sh
npm install @arcanumcube/plugin-piece-float @arcanumcube/arcanumcube three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { floatPieces } from '@arcanumcube/plugin-piece-float';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, plugins: [floatPieces()] });
await cube.init();
```
