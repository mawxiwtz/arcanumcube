# Arcanum Cube

[日本語](README.ja.md) · [Specifications](docs/SPECS.md) · [Develop plugins](docs/README.plugins.md)

Turn a 3×3×3 cube in your browser, scan a physical cube with a camera, and play back a solution. Switch between WebGPU and WebGL, try different materials, or build your own effects.

[Demo](https://mawxiwtz.github.io/arcanumcube/)

## Run the demo

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Drag a face to turn it, then try **Scramble** and **Solve**.

## Choosing packages

- [core](packages/core/README.md) manages the board and move rules.
- [arcanumcube](packages/arcanumcube/README.md) renders the cube, animates moves and applies themes.
- [control](packages/control/README.md) adds mouse, pen and touch input for layer turns. The demo uses CelestiaControls for camera gestures.

For timed turns and resets in a custom renderer, see `supportsAnimation` in the [plugin guide](docs/README.plugins.md#render-timing).

## Install

```sh
npm install @arcanumcube/arcanumcube @arcanumcube/control three
npm install -D @types/three
```

```html
<style>
    #cube canvas {
        display: block;
        width: 100%;
        height: 100%;
    }
</style>
<div id="cube" style="width: 360px; height: 360px"></div>
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { CubeControls } from '@arcanumcube/control';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container });
await cube.init();
await cube.twist('R', { durationMs: 300 });
const controls = new CubeControls(cube);
```

[Controls](packages/control/README.md) are optional for programmatic turns. Dispose of the controls before disposing of the cube.

[CDN examples for UMD and ESM](packages/arcanumcube/README.md#using-a-cdn)
