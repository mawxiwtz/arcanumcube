# Experimental Glow effect for Arcanum Cube

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Give stickers a soft glow that pulses when the cube is solved.

## Install

```sh
npm install @arcanumcube/plugin-effect-glow @arcanumcube/arcanumcube three
```

For TypeScript projects, also install the Three.js type declarations.

```sh
npm install -D @types/three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { glowEffect } from '@arcanumcube/plugin-effect-glow';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, plugins: [glowEffect()] });
await cube.init();
```
