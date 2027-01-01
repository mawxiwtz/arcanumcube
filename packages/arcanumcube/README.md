# Arcanum Cube

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

A 3×3×3 cube with built-in WebGL and WebGPU renderers and an extensible appearance pipeline.

## Install

```sh
npm install @arcanumcube/arcanumcube
```

| Import          | Factory                 | Backend         |
| --------------- | ----------------------- | --------------- |
| `/three`        | `threeRenderer()`       | Three.js WebGL  |
| `/three-webgpu` | `threeWebgpuRenderer()` | Three.js WebGPU |
| `/webgpu`       | `webgpuRenderer()`      | Native WebGPU   |

For the ArcanumCube class, specifying a `renderer` which determines the rendering method is mandatory. Install `three` and its TypeScript declarations `@types/three` for the two Three.js factories. Supply `renderer: [threeWebgpuRenderer(), threeRenderer()]` for ordered fallback.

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

import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, renderer: webgpuRenderer() });
await cube.init();
await cube.twist('R', { durationMs: 300 });
```

For drag input, install `@arcanumcube/control` (`@arcanumcube/control/webgpu`) and call `new CubeControls(cube)` after initialization. The app handles camera gestures.

## Animation and rendering

The built-in WebGL and WebGPU renderers support timed turns. For an existing Three.js scene, import from `/three` and call `cube.update(timeMs)` in the render loop.

Custom renderers opt into timed turns and resets with `supportsAnimation: true`. The default is immediate completion. See [Render timing](docs/SPECS.md#render-timing) for idle redraws and external clocks.

## Share a GPUDevice

Several cubes can share your app's existing `GPUDevice`. Give each cube a dedicated canvas with `webgpuRenderer({ device, canvas })` or supply a `container` to create one automatically.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';

const cube = new ArcanumCube({
    container: document.querySelector<HTMLElement>('#cube')!,
    renderer: webgpuRenderer({ device: app.device }),
    frameClock: 'external',
});
await cube.init();

// Call this once per frame from the app's render loop.
function frame(timeMs: number) {
    cube.update(timeMs);
    app.render();
}
```

For automatic updates, omit `frameClock` and `cube.update()`.

To remove a cube, stop updating it and call `cube.dispose()`. The app owns device destruction and handles `device.lost`. Recreate the cube with the replacement device after a loss.

## Draw into an existing WebGPU pass

`mode: 'external'` uses the application clock automatically. Pass a camera from `@moonglow/celestia-controls/webgpu` or any object with `position` and `viewProjectionMatrix`. The app updates the camera and viewport.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { realTheme } from '@arcanumcube/theme-real';

const cube = new ArcanumCube({
    theme: realTheme(),
    renderer: webgpuRenderer({
        mode: 'external',
        device: world.device,
        colorFormat: world.colorFormat,
        depthFormat: world.depthFormat,
        sampleCount: world.sampleCount,
        reversedZ: world.reversedZ,
    }),
});
await cube.init();

function draw(timeMs: number, pass: GPURenderPassEncoder) {
    cube.update(timeMs);
    cube.view.prepare({ camera, worldMatrix });
    cube.view.draw(pass);
}
```

The application ends the pass and submits the commands. Omitting `worldMatrix` uses the identity. `cube.view.getPieceMatrix(id, new Float32Array(16))` writes the piece-to-cube transform during a turn. Use `cube.view.getPieceWorldMatrix` to include the world transform.

For native WebGPU, import Default and Real from the package roots. Import Artifact, Crystal, Gelatinous Cube, Clay, Fabric, Earth, Glow and Lightning from their respective `/webgpu` subpaths. Both renderers share the deformation and recovery of Clay and Fabric, Fabric’s woven textures and stitches, and the animated world of The Earth.

## Using a CDN

```html
<script type="importmap">
    {
        "imports": {
            "@arcanumcube/core": "https://cdn.jsdelivr.net/npm/@arcanumcube/core@0.3.0/esm/index.js"
        }
    }
</script>
<canvas id="cube" style="width:360px;height:360px"></canvas>
<script type="module">
    import { ArcanumCube } from 'https://cdn.jsdelivr.net/npm/@arcanumcube/arcanumcube@0.3.0/esm/index.js';
    import { webgpuRenderer } from 'https://cdn.jsdelivr.net/npm/@arcanumcube/arcanumcube@0.3.0/esm/webgpu.js';
    const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas: document.querySelector('#cube') }) });
    await cube.init();
</script>
```
