# Developing Arcanum Cube plugins

[日本語](README.plugins.ja.md) · [API](../packages/arcanumcube/docs/SPECS.md) · [Core](../packages/core/docs/SPECS.md)

## Start with a piece animation

Install `@arcanumcube/arcanumcube` and `@arcanumcube/core`. Add `three` for the built-in browser renderers. Export a factory that captures validated settings. Use `definePlugin` for type inference. It returns its input without registering or validating it.

```ts
import { ArcanumCube, definePlugin } from '@arcanumcube/arcanumcube';

export function bob(amplitude = 0.03) {
    if (!Number.isFinite(amplitude)) throw new RangeError('Invalid amplitude');
    return definePlugin({
        kind: 'animation',
        target: 'piece',
        id: 'example-bob',
        apiVersion: 1,
        sample(piece, timeMs) {
            if (piece.kind === 'axis') return;
            return { position: [0, amplitude * Math.sin(timeMs / 500), 0] as const };
        },
    });
}

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, plugins: [bob()] });
await cube.init();
```

Use a stable `id` and `apiVersion: 1`. Keep mutable state per instance. Treat snapshots as read-only. A local translation follows the piece orientation. Times are milliseconds, turn angles are radians, and piece IDs remain stable across turns.

## Choose a contract

| kind         | Option     | Contract                                                                       |
| ------------ | ---------- | ------------------------------------------------------------------------------ |
| `renderer`   | `renderer` | `create(context) → { render(snapshot, frame), dispose() }`                     |
| `theme`      | `theme`    | `prepare({ signal }) → AppearanceLayer`                                        |
| `appearance` | `plugins`  | `prepare({ signal }) → AppearanceLayer`                                        |
| `skin`       | `plugins`  | `create() → CubeSkinOptions`                                                   |
| `geometry`   | `plugins`  | `piece(piece, dimensions), sticker(color, dimensions) → MeshData or undefined` |
| `model`      | `plugins`  | `format, prepare(context) → { build(snapshot), dispose() }`                    |
| `animation`  | `plugins`  | `target: 'piece', sample(piece, timeMs) → PieceEffect or undefined`            |
| `animation`  | `plugins`  | `target: 'reset', prepare(context) → sample`                                   |
| `effect`     | `plugins`  | `defineEffectPlugin({ id, prepare, renderers })`                               |
| `solver`     | `solver`   | `moduleUrl, configuration?, supportsOrientation?`                              |
| `scanner`    | `scanner`  | `scan(options) → Promise<Color[]>`                                             |

The host prepares the default theme, the selected theme and then `plugins` in array order. Use `defineTheme` for themes. Restrict renderers with `outputs` and declare required features with `requires` where supported. A later keyed animation hook replaces the earlier one. `disableAnimations` removes matching hooks. Add local translations, compose rotations in order and multiply scales. `mode: "replace"` restores the affected component before applying its value.

## Render timing

When migrating a custom renderer that used `interactive`, declare `supportsAnimation: true` if it draws timed turns and resets. Choose each setting on the object that owns it.

| Owner                             | Setting                       | Behavior                                                                                                   |
| --------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `RendererPlugin`                  | `supportsAnimation: true`     | Interpolate turns, undo, scramble, settling after manual release and reset. Omit for immediate completion. |
| `RendererPlugin`                  | `capabilities: ['animation']` | Accept appearance hooks such as piece animations.                                                          |
| `Renderer` returned by `create()` | `continuous: true`            | Render while idle. Appearance hooks and scene effects can also request idle frames.                        |
| `new ArcanumCube(...)`            | `frameClock: 'external'`      | Supply time with `cube.update(timeMs)`. The default clock uses browser `requestAnimationFrame`.            |

The `bob()` plugin above requests idle frames as an appearance hook. Its renderer needs `'animation'` in `capabilities`. [CubeControls](../packages/control/docs/SPECS.md) handles pointer input separately.

This example advances a 200 ms turn with an external clock. It prints `R 0.5` at 100 ms and `R 1` at 200 ms, then records one move. Keep the clock running while the promise is pending.

```ts
import { ArcanumCube, definePlugin } from '@arcanumcube/arcanumcube';

const trace = definePlugin({
    kind: 'renderer',
    id: 'turn-trace',
    apiVersion: 1,
    supportsAnimation: true,
    create() {
        return {
            render(_, frame) {
                if (frame.turn) console.log(frame.turn.move, frame.turn.fraction);
            },
            dispose() {},
        };
    },
});

const cube = new ArcanumCube({ renderer: trace, frameClock: 'external' });
await cube.init();
cube.update(0);
const turn = cube.twist('R', { durationMs: 200 });
cube.update(100);
cube.update(200);
await turn;
cube.dispose();
```

## Frames, resets and effects

Read `RenderFrame.turn` for the current pose. It supplies `id`, `move`, `axis`, `layer`, `fraction`, signed `radians`, `phase` (`preview`, `commit`, `cancel`) and `pastCommitThreshold`. Use that flag to synchronize material changes with the cube’s manual turn threshold. During contact, `frame.contacts` supplies piece-local positions, normals and pressure.

Process `frame.change` when the board changes. Its `kind` is `turn` for one move, `batch` with ordered `moves` for an immediate sequence, `load` or `reset`. Previews leave history unchanged.

The last registered reset plugin wins. Its `prepare({ from, to, pieceSpacing, durationMs })` runs once per animated reset. A zero duration, an unsupported renderer or an absent clock skips preparation. The sampler receives `{ progress, elapsedMs }` and returns a map from piece ID to model-space `{ position, quaternion }`. Quaternion order is x, y, z, w. Read `progress` and `poses` from `frame.reset`.

For scene effects, `prepare` returns `{ sample, continuous?, dispose? }`. Each `renderers` target creates a view with `update(data)` and `dispose()`. Handle `undefined` to clear an inactive effect. Extend `EffectTargets` through TypeScript module augmentation for a new target.

## Renderers and models

Renderer candidates run in order. Declare `capabilities`, `modelFormats` and `effectTarget` as needed. `RendererContext` supplies `getCanvas`, `requestRender`, model inputs and an abort signal. A static renderer can return a string in Node. For Three.js use `createThreeView` and `ThreeBackend` from `/view` and `createPiecePose` from `/three-pose`. Request one redraw with `context.requestRender?.()`. Geometry plugins can use the helpers in `/geometry` and return `undefined` for a fallback mesh.

For Three.js models, list interaction meshes in `ThreeCubeModel.pickables` and map them to piece IDs and colors with `getHit`. If decorations extend beyond the cube, set `interactionBounds` to a rest-pose `Box3` in model coordinates to constrain picking through gaps. Use `appearanceTargets` to apply appearance effects to display-only meshes.

## Solvers and scanners

Both plugins are optional. Pass an instance at construction or override per call. A solver points to an ES module loaded inside a Worker. Export the following function and send only structured-cloneable configuration. Bundle worker dependencies and ship the asset with the package.

```ts
import type { SolverPluginModule } from '@arcanumcube/arcanumcube';
import { solve as search } from '@arcanumcube/plugin-solver-kociemba';

export const solve: SolverPluginModule['solve'] = (snapshot, _, onProgress) => search(snapshot.colors, { onProgress });
```

The fourth argument is `auto` or `cpu`. The host verifies moves on a clone. Only declare `supportsOrientation` when the algorithm solves oriented pieces. A scanner accepts `source`, `signal`, `backend` and `onProgress`. Accept a playing video or iterable frames. Respect cancellation, release listeners, and leave the caller’s camera running. Return 54 IDs (0–5) in U F R D B L row-major order. Use `ArcanumCubeCore.fromStickerColors` to validate. Neither plugin mutates the displayed board.

## Packaging and tests

Publish declarations and explicit exports. Share the host and Three.js through peer dependencies when needed. Check aborts after awaits. Dispose owned GPU resources, listeners and timers even on partial initialization failure. Test two independent instances, initialization failure, disposal, external time, zero duration and unsupported targets. Run `npm run check`, `npm run build` and `npm run test:dist` from the workspace.

- [arcanumcube](../packages/arcanumcube/docs/SPECS.md)
- [plugin-reset-explosion](../packages/plugin-reset-explosion/docs/SPECS.md)
- [plugin-effect-lightning](../packages/plugin-effect-lightning/docs/SPECS.md)
- [plugin-solver-kociemba](../packages/plugin-solver-kociemba/docs/SPECS.md)
- [plugin-scanner-simple](../packages/plugin-scanner-simple/docs/SPECS.md)
