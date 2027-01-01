# Arcanum Cube Controls

[日本語](README.ja.md) · [API](docs/SPECS.md)

Turn layers with a mouse, pen or touch. Your application controls the camera and handles background gestures.

```sh
npm install @arcanumcube/control @arcanumcube/arcanumcube three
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
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { CubeControls } from '@arcanumcube/control/three';

const cube = new ArcanumCube({ renderer: threeRenderer(), container: document.querySelector<HTMLElement>('#cube')! });
await cube.init();
const controls = new CubeControls(cube);
```

The second install command supplies the TypeScript declarations. Call `controls.dispose()` before `cube.dispose()` when removing the cube.

Setting `controls.enabled = false` cancels manual input. You can still call `cube.twist()`. For an external Three.js scene, see [Connecting a view](docs/SPECS.md#connecting-a-view).

Use `@arcanumcube/control/webgpu` for native rendering. External mode accepts a camera from `@moonglow/celestia-controls/webgpu`.
