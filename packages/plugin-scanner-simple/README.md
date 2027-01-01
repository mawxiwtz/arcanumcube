# Simple Scanner

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Recognize a cube from video or a stream of RGBA frames.

## Install

```sh
npm install @arcanumcube/plugin-scanner-simple @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { simpleScanner } from '@arcanumcube/plugin-scanner-simple';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, scanner: simpleScanner() });
await cube.init();
```
