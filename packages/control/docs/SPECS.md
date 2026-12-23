# CubeControls

[日本語](SPECS.ja.md) · [Installation](../README.md)

## Connecting a view

After `cube.init()`, use `new CubeControls(cube, options?)` with the built-in WebGL or WebGPU renderer. In an external Three.js scene, supply the canvas, the rendering camera and an array or function returning the current cubes. Keep calling `cube.update(timeMs, camera)` in your render loop.

```ts
import { CubeControls } from '@arcanumcube/control';

const controls = new CubeControls({ canvas, camera, cubes: () => [cubeA, cubeB] });
```

The nearest visible surface wins. If no mesh was hit, a ray through a gap can select a piece using the model bounds. Both modes project the two possible layer axes onto the screen and compare them with the drag normalized by the canvas width and height. The angle in radians equals three times the normalized drag length times `sensitivity` (positive, default 1). The next drag uses the current sensitivity.

## Lifecycle

- `enabled` defaults to true. Setting it to false cancels manual input. Programmatic turns remain available.
- `active` and `activeCube` report the current gesture. A second pointer, lost focus or `cancel()` cancels it.
- `connect()` attaches DOM listeners and sets the canvas touch action to none. `disconnect()` cancels input and restores the previous value. `dispose()` disconnects permanently.
- `onError(error)` handles rejected releases. Without a handler the canvas receives an error event.

## External input

Use `autoConnect: false` when a camera controller owns the events. Call `pointerDown(event)` with the original PointerEvent. Capture the pointer for the cube only when it returns true. Forward movement and raw samples through `pointerMove(event)`, release through `pointerUp(event)`, and cancellation or lost capture through `pointerCancel(event)`. Call `cancel()` on gesture interruption. While `active`, the app can suppress zoom. No camera library is required.

A mouse release can cross the threshold after the last movement. A stale release cannot undo a valid turn. Loss of capture with the left button up uses the latest movement. A click or a return to the starting point leaves the board unchanged. The cube's TwistSession owns the threshold and settle animation.

A turn commits strictly above the cube’s `twist.commitAngle` (default 15°, configured in radians). On release, the cube settles over `twist.settleDurationMs` (default 140 ms). With zero duration, no clock or a renderer without timed operations, the same decision takes effect immediately.
