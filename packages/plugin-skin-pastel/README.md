# Arcanum Cube Pastel skin

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Give the stickers a pastel palette.

## Install

```sh
npm install @arcanumcube/plugin-skin-pastel @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { pastelSkin } from '@arcanumcube/plugin-skin-pastel';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, plugins: [pastelSkin()] });
await cube.init();
```
