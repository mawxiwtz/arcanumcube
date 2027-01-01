# Arcanum Cube

[日本語](README.ja.md) · [Specifications](docs/SPECS.md) · [Plugin development](docs/README.plugins.md)

Turn a 3×3×3 cube in your browser, or use your camera to scan the colors of a physical cube and let the app solve it. Click the cube icon in the upper-right corner to open the settings, where you can switch to wireframe view, add effects, or change themes.

Arcanum Cube handles cube state, rendering, and input independently. This makes it easy to render a static image of the cube with just a few lines of code.

<img src="./images/screenshot_default.png" alt="Default cube" width="200px" /> <img src="./images/screenshot_gelatinous_cube.png" alt="Cube with the Gelatinous Cube theme" width="210px" /> <img src="./images/screenshot_earth.png" alt="Cube with The Earth theme" width="243px" />

[Demo](https://mawxiwtz.github.io/arcanumcube/)

## Run the demo

The demo defaults to **Three**, which tries Three.js WebGPU and falls back to Three.js WebGL. **WebGPU** uses native WebGPU exclusively.

```sh
$ npm ci
$ npm run dev
```

Open the URL that Vite prints in the terminal. Drag a face to turn a layer.
Use **Scan** to capture each face of a physical cube with your camera.
Try **Scramble** and **Solve** to see the solver in action.

## Choose your packages

- [core](packages/core/README.md) is required. It tracks the cube’s state and defines the rules for each move.
- [arcanumcube](packages/arcanumcube/README.md) renders the cube, animates turns, and applies themes.
- [control](packages/control/README.md) lets you turn layers with a mouse, pen, or touch.

The demo uses [Celestia Controls](https://github.com/mawxiwtz/celestia-controls) for 360° rotation and zoom. Drag the background to rotate the cube.

Additional plugins and themes provide skins, effects, animations, scanning, and solving. You can also develop your own plugins and themes. For details on animation support, see `supportsAnimation` in the [plugin development guide](docs/README.plugins.md#render-timing).

## Use the npm packages

### 1. Display the cube

This example uses Three.js to render a static 3D view of the cube.

```sh
$ npm install @arcanumcube/arcanumcube three
$ npm install -D @types/three
```

```html
<style>
    canvas {
        background: #e2e8f0;
        width: 100%;
        height: 100%;
    }
</style>
<canvas id="cube" style="width: 360px; height: 360px"></canvas>
```

```ts
import * as THREE from 'three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { threeRenderer } from '@arcanumcube/arcanumcube/three';

/* Set up Three.js */
const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
new ResizeObserver(() => renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)).observe(canvas);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, canvas.clientWidth / canvas.clientHeight, 0.1, 100);
camera.position.set(4, 4, 12.5);
camera.lookAt(0, 0, 0);
const light = new THREE.DirectionalLight(0xffffff, 2.5);
light.position.set(5, 8, 7);

/* Create the cube and add it to the scene */
const cube = new ArcanumCube({ renderer: threeRenderer({ mode: 'external' }) });
await cube.init();
scene.add(cube.view.object, light, new THREE.AmbientLight(0xffffff, 1));

/* Render the scene */
renderer.render(scene, camera);
```

### 2. Twist cube

Install the `control` package to turn individual layers by dragging the cube. The camera stays fixed until you add camera controls in the next step.

```sh
$ npm install @arcanumcube/control
```

```diff
  import * as THREE from 'three';
  import { ArcanumCube } from '@arcanumcube/arcanumcube';
  import { threeRenderer } from '@arcanumcube/arcanumcube/three';
+ import { CubeControls } from '@arcanumcube/control/three';
```

```diff
  const cube = new ArcanumCube({ renderer: threeRenderer({ mode: 'external' }) });
  await cube.init();
  scene.add(cube.view.object, light, new THREE.AmbientLight(0xffffff, 1));

- renderer.render(scene, camera);
+ const twistControls = new CubeControls({ canvas, camera, cubes: [cube], autoConnect: true });
+
+ renderer.setAnimationLoop((time) => {
+     cube.update(time);
+     renderer.render(scene, camera);
+ });
```

### 3. Add camera controls

To view the cube from any angle, add camera controls such as `OrbitControls` from Three.js. Drag the background to orbit the camera around the cube, or drag a face to turn a layer.

```diff
  <canvas id="cube" style="width: 360px; height: 360px"></canvas>
  <script type="module">
      import * as THREE from 'three';
+     import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
      import { ArcanumCube } from '@arcanumcube/arcanumcube';
  import { threeRenderer } from '@arcanumcube/arcanumcube/three';
      import { CubeControls } from '@arcanumcube/control/three';
```

```diff
  const twistControls = new CubeControls({ canvas, camera, cubes: [cube], autoConnect: true });
+ canvas.addEventListener('pointerdown', (event) => {
+     if (twistControls.active) event.stopImmediatePropagation();
+ });

+ const orbitControls = new OrbitControls(camera, canvas);
+ orbitControls.enablePan = false;
+
  renderer.setAnimationLoop((time) => {
      cube.update(time);
+     cube.view.prepare(camera);
      renderer.render(scene, camera);
  });
```

### 4. Apply a theme

Append `?theme=crystal` to the demo URL to try the [Crystal glass theme](packages/theme-crystal/README.md).

Install `@arcanumcube/theme-earth` and apply **The Earth** to the cube.

```sh
$ npm install @arcanumcube/theme-earth
```

```diff
  import { ArcanumCube } from '@arcanumcube/arcanumcube';
  import { threeRenderer } from '@arcanumcube/arcanumcube/three';
  import { CubeControls } from '@arcanumcube/control/three';
+ import { earthTheme } from '@arcanumcube/theme-earth';

  const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
```

```diff
- const cube = new ArcanumCube({ renderer: threeRenderer({ mode: 'external' }) });
+ const theme = earthTheme();
+ const cube = new ArcanumCube({ renderer: threeRenderer({ mode: 'external' }), theme });
  await cube.init();
```

Here is the complete script.

```ts
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { CubeControls } from '@arcanumcube/control/three';
import { earthTheme } from '@arcanumcube/theme-earth';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
new ResizeObserver(() => renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)).observe(canvas);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, canvas.clientWidth / canvas.clientHeight, 0.1, 100);
camera.position.set(4, 4, 12.5);
camera.lookAt(0, 0, 0);
const light = new THREE.DirectionalLight(0xffffff, 5.5);
light.position.set(5, 8, 7);

const theme = earthTheme();
const cube = new ArcanumCube({ renderer: threeRenderer({ mode: 'external' }), theme });
await cube.init();
scene.add(cube.view.object, light, new THREE.AmbientLight(0xffffff, 1));

const twistControls = new CubeControls({ canvas, camera, cubes: [cube], autoConnect: true });
canvas.addEventListener('pointerdown', (event) => {
    if (twistControls.active) event.stopImmediatePropagation();
});

const orbitControls = new OrbitControls(camera, canvas);
orbitControls.enablePan = false;

renderer.setAnimationLoop((time) => {
    cube.update(time);
    cube.view.prepare(camera);
    renderer.render(scene, camera);
});
```

### 5. Use a CDN

To load the packages from a CDN, place this import map before the module script in your HTML.

```html
<script type="importmap">
    {
        "imports": {
            "three": "https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js",
            "three/webgpu": "https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.webgpu.js",
            "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/",
            "@arcanumcube/core": "https://cdn.jsdelivr.net/npm/@arcanumcube/core@0.3.0/esm/index.min.js",
            "@arcanumcube/arcanumcube": "https://cdn.jsdelivr.net/npm/@arcanumcube/arcanumcube@0.3.0/esm/index.js",
            "@arcanumcube/arcanumcube/three": "https://cdn.jsdelivr.net/npm/@arcanumcube/arcanumcube@0.3.0/esm/three.js",
            "@arcanumcube/control/three": "https://cdn.jsdelivr.net/npm/@arcanumcube/control@0.3.0/esm/three.js",
            "@arcanumcube/theme-earth": "https://cdn.jsdelivr.net/npm/@arcanumcube/theme-earth@0.3.0/esm/index.min.js"
        }
    }
</script>
```

[CDN examples for UMD and ESM](packages/arcanumcube/README.md#using-a-cdn)

## Integrate with a WebGPU app

Pass your app's existing `GPUDevice` to `webgpuRenderer({ device, canvas })` to render on a dedicated cube canvas. The app can continue using the device after `cube.dispose()`.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ device: app.device, canvas }) });
await cube.init();
```

See [Share a GPUDevice](packages/arcanumcube/README.md#share-a-gpudevice) to drive updates from your app's render loop. To place a cube directly in an existing Three.js scene, use `/three` as shown above.
