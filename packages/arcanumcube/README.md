# Arcanum Cube

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

A 3×3×3 cube with built-in WebGL and WebGPU renderers and an extensible appearance pipeline.

## Install

```sh
npm install @arcanumcube/arcanumcube three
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

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container });
await cube.init();
await cube.twist('R', { durationMs: 300 });
```

For drag input, install `@arcanumcube/control` and call `new CubeControls(cube)` after initialization. The app handles camera gestures.

## Animation and rendering

The built-in WebGL and WebGPU renderers support timed turns. For an existing Three.js scene, import from `/three` and call `cube.update(timeMs, camera)` in the render loop.

Custom renderers opt into timed turns and resets with `supportsAnimation: true`. The default is immediate completion. See [Render timing](docs/SPECS.md#render-timing) for idle redraws and external clocks.

## Share a GPUDevice

Several cubes can share your app's existing `GPUDevice`. Give each cube a dedicated canvas with `webgpu({ device, canvas })` or supply a `container` to create one automatically.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpu } from '@arcanumcube/arcanumcube/webgpu';

const cube = new ArcanumCube({
    container: document.querySelector<HTMLElement>('#cube')!,
    renderer: webgpu({ device: app.device }),
    frameClock: 'external',
});
await cube.init();

// Call this once per frame from the app's render loop.
function frame(timeMs: number) {
    cube.update(timeMs);
    app.render();
}
```

For automatic updates, omit `frameClock` and `cube.update()`. An external device cannot be combined with `allowWebGLFallback: true`.

To remove a cube, stop updating it and call `cube.dispose()`. The app owns device destruction and handles `device.lost`. Recreate the cube with the replacement device after a loss.

## Using a CDN

Choose a compatible Three.js version and use it for all Three.js URLs. The packages load Three.js externally. This example uses 0.187.0. Place the import map first, then add either the UMD or ESM example below. Only ESM needs the `@arcanumcube/core` mapping.

```html
<script type="importmap">
    {
        "imports": {
            "three": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js",
            "three/webgpu": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.webgpu.js",
            "three/tsl": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.tsl.js",
            "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/",
            "@arcanumcube/core": "https://cdn.jsdelivr.net/npm/@arcanumcube/core@0.1.0/esm/index.min.js"
        }
    }
</script>
<div id="cube" style="width: 360px; height: 360px"></div>
```

### UMD

The versioned jsDelivr URL selects `index.umd.min.js`. Append `/index.umd.js` for debugging. Load core, the display library, then controls and extensions. `cube.init()` waits for Three.js. If you add extensions after initialization, call `await ARCANUMCUBE.ready()` before using them. Core alone supports synchronous `new ARCANUMCUBE.ArcanumCubeCore()`.

```html
<script src="https://cdn.jsdelivr.net/npm/@arcanumcube/core@0.1.0"></script>
<script src="https://cdn.jsdelivr.net/npm/@arcanumcube/arcanumcube@0.1.0"></script>
<script src="https://cdn.jsdelivr.net/npm/@arcanumcube/control@0.1.0"></script>
<script>
    (async function () {
        const cube = new ARCANUMCUBE.ArcanumCube({ container: document.getElementById('cube') });
        await cube.init();
        new ARCANUMCUBE.CubeControls(cube);
    })();
</script>
```

### ESM

```html
<script type="module">
    import { ArcanumCube } from 'https://cdn.jsdelivr.net/npm/@arcanumcube/arcanumcube@0.1.0/esm/index.min.js';
    import { CubeControls } from 'https://cdn.jsdelivr.net/npm/@arcanumcube/control@0.1.0/esm/index.min.js';

    const cube = new ArcanumCube({ container: document.getElementById('cube') });
    await cube.init();
    new CubeControls(cube);
</script>
```
