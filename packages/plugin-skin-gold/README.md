# Arcanum Cube Gold skin

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Gold gives the cube a warm metallic body and keeps the active sticker palette.

## Install

```sh
npm install @arcanumcube/plugin-skin-gold @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { goldSkin } from '@arcanumcube/plugin-skin-gold';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, plugins: [goldSkin()] });
await cube.init();
```
