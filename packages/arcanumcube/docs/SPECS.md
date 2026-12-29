# Arcanum Cube — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

## Entry points and environments

| Entry point                                 | Purpose                                                                                         |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `@arcanumcube/arcanumcube`                  | `ArcanumCube` and the public plugin API. Runs in browsers and Node.js.                          |
| `@arcanumcube/arcanumcube/three`            | External scene `ArcanumCube` and `ArcanumCubeObject`.                                           |
| `@arcanumcube/arcanumcube/webgl`, `/webgpu` | Built-in `webgl()` and `webgpu()` renderer factories.                                           |
| `@arcanumcube/arcanumcube/plugin`           | Plugin types and the `definePlugin()` helper.                                                   |
| `@arcanumcube/arcanumcube/view`             | Shared `createThreeView()`, `ThreeOptions`, and `ThreeBackend` for external Three.js renderers. |
| `@arcanumcube/arcanumcube/geometry`         | Mesh types and utilities that work without Three.js.                                            |
| `@arcanumcube/arcanumcube/three-pose`       | `createPiecePose()` for computing piece transforms.                                             |

The host owns a core instance. Its color and move formats follow `@arcanumcube/core`. WebGL and WebGPU renderers are built into the host with Three.js as an optional peer. A static renderer can produce output in Node.js without Three.js.

## Host API

| Option                        | Behavior                                                                                                                            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `renderer`                    | A configured renderer or an ordered list of renderer candidates. When omitted, the host tries WebGPU followed by WebGL.             |
| `twist`                       | Configure duration, easing, commit angle and settle duration.                                                                       |
| `frameClock`                  | Set to `'external'` to supply timestamps from the application.                                                                      |
| `container`, `canvasFactory`  | Supply a fresh canvas per GPU renderer candidate. The host appends and removes canvases it creates for the container.               |
| `theme`, `plugins`            | Select one theme and apply appearance plugins in order. The built-in theme ID is `default` and its factory is `defaultTheme()`.     |
| `oriented`                    | Require matching piece orientations for completion when true. Defaults to false. The read-only `cube.oriented` reports the setting. |
| `colors`                      | Optional 54-color starting state. Omit for the standard solved state.                                                               |
| `onChange(snapshot, history)` | Receive updated state and history after state updates or preview completion.                                                        |
| `onError(error)`              | Receive errors from the continuous animation loop. Await asynchronous methods to handle their rejections.                           |

| Method                                                                   | Behavior                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `init()`                                                                 | Validate plugin registration and capabilities, prepare the appearance, and try each renderer in order through its first draw. Failed candidates are disposed before the next attempt. Configuration and animation hook errors fail initialization directly. Concurrent calls share initialization. |
| `update(timeMs)`                                                         | Advance the external clock.                                                                                                                                                                                                                                                                        |
| `beginTwist()`                                                           | Start a manual turn session or return `undefined` when unavailable.                                                                                                                                                                                                                                |
| `render(timeMs?)`                                                        | Return the renderer's output. Defaults to the last external timestamp, or the performance clock if none has been supplied. Requires initialization.                                                                                                                                                |
| `twist(moveOrMoves, { durationMs, signal }?)`                            | Apply and record each move in order.                                                                                                                                                                                                                                                               |
| `undo(steps = 1, { durationMs = 0 }?)`                                   | Apply up to the requested number of inverse moves and remove each entry on completion. An empty history is a no-op.                                                                                                                                                                                |
| `scramble(steps = 25, { durationMs = 0, random, doubleTwist = false }?)` | Generate and apply a random sequence. Set `doubleTwist: true` to also allow half-turns.                                                                                                                                                                                                            |
| `getSnapshot()`                                                          | Return a copy of the committed board, excluding previews.                                                                                                                                                                                                                                          |
| `getStickerColors()`, `getHistory()`, `isSolved()`                       | Read independent color and history arrays or check completion using the core’s configured rule.                                                                                                                                                                                                    |
| `reset({ durationMs }?)`                                                 | Interrupt pending moves and previews. Restore the standard solved state and clear history.                                                                                                                                                                                                         |
| `solve(options?)`                                                        | Verify moves for the captured state. Requires a solver.                                                                                                                                                                                                                                            |
| `scan({ source, ...options })`                                           | Read 54 colors without changing this cube. Requires a scanner.                                                                                                                                                                                                                                     |
| `loadStickerColors(colors)`                                              | Validate the input and replace the board, clearing history.                                                                                                                                                                                                                                        |
| `dispose()`                                                              | Abort initialization, stop animation, and release the renderer. Repeated disposal is harmless.                                                                                                                                                                                                     |

The duration is the total time in milliseconds and is divided evenly among moves. Each move commits once after its animation finishes. Programmatic moves requested while a turn or preview is active reject. Disposal stops later moves while retaining already committed moves. Reset replaces the board and its history.

`cube.solve()` verifies and returns the moves produced by the solver. Call the package export `shortenSolution(moves, { doubleTwist = false }?)` to apply shortening. Shortening preserves the resulting piece state up to a whole-cube rotation. By default, half-turns are represented as two quarter-turns. Set `doubleTwist: true` to allow notation such as `L2`.

## Render timing

Timed `twist()`, `undo()`, `scramble()`, `TwistSession.release()` and `reset()` interpolate when all three conditions hold.

1. The selected `RendererPlugin` declares `supportsAnimation: true`.
2. The effective duration exceeds 0 ms, measured per move for a sequence.
3. The environment provides `requestAnimationFrame` or the cube uses an external clock.

An animated reset also requires a reset animation plugin. If any requirement is missing, the operation completes immediately. Multiple moves emit one `batch`, reset skips animation preparation, and the manual turn threshold still applies.

| Renderer                         | Timed operations                      | Time source                                                                  |
| -------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------- |
| Built-in WebGL and WebGPU        | Supported                             | Browser by default                                                           |
| `@arcanumcube/arcanumcube/three` | Supported                             | The application calls `cube.update(timeMs, camera)` each frame               |
| Custom renderer                  | `supportsAnimation` defaults to false | Browser by default. Set `frameClock: 'external'` on the cube to supply time. |

With an external clock, keep calling `cube.update(timeMs)` with increasing timestamps in milliseconds while an operation is pending. The last update supplies the start time, or the first update if there was none. `render(timeMs)` draws the current state. Use `update` to advance the animation.

Idle frames depend on `Renderer.continuous` and the `continuous` flags of appearance hooks and effects. Use `context.requestRender?.()` for a single redraw. Including `'animation'` in `capabilities` enables appearance hooks. `CubeControls.enabled` governs manual input.

## Operation animations

Register a `ResetAnimationPlugin` in `plugins`. An animated reset also requires a reset plugin. Without one, reset commits immediately. A plugin receives the starting and solved snapshots, piece spacing, and effective duration (1000 ms when omitted). Its sampler receives whole-animation progress and elapsed time, and returns piece positions and quaternions in model coordinates. The host commits the solved board and clears the move history on completion. Reset Explosion is an optional plugin that divides its scalar duration 6:9:7.

`twist.durationMs` defaults to 0 ms and can be overridden by the `twist()` call. Multiple moves divide the total evenly. `undo()` and `scramble()` retain their own 0 ms defaults. Twist easing takes the progress of each move and uses exact endpoints. The default is `t * t * (3 - 2 * t)`. The same easing applies to both outcomes of `session.release()`. Calling `session.cancel()` discards the preview immediately.

A reset interrupts a pending turn and uses the last committed board. Concurrent animated resets share one promise. While resetting, turn requests are rejected. For externally clocked cubes, `update(timeMs)` advances the operation. `RenderFrame.reset` contains `progress` (0–1) and `poses` keyed by piece ID. Each pose has model-space `position` and `quaternion` (x, y, z, w). The reset change event is emitted on commit.

## Manual turns and view queries

`cube.beginTwist()` returns a TwistSession only on an initialized, idle cube. The session excludes other turns. Configure `twist.commitAngle` per cube in radians (at least 0 and below π/2, default π/12) and `twist.settleDurationMs` (default 140 ms).

```ts
const session = cube.beginTwist();
if (session) {
    const preview = session.preview('R', 0.5);
    console.log(preview.radians, preview.pastCommitThreshold);
    await session.release();
}
```

`preview(move, fraction)` records the nonnegative fraction of the specified turn synchronously. Values above 1 are allowed. On `release()` the layer settles to the full turn only if the absolute angle strictly exceeds the threshold, otherwise it returns to rest. Themes receive the same decision in `TurnFrame.pastCommitThreshold`. Use `clear()` to remove the preview while keeping the session open and `cancel()` to discard it. Reset and disposal also make `active` false. Calling `preview()` on an inactive session throws.

After Three.js renderer initialization, `cube.view.pick(raycaster)` returns the piece, logical face, world-space `point`, cube-space `localPoint` and `normal`, and piece-space `piecePoint` and `pieceNormal`. A fallback hit through a gap has no `intersection`. Use `getBounds(target)` for cube-space bounds, `getWorldMatrix(target)` for the cube-to-world transform and `getPieceMatrix(id, target)` for the piece-to-cube transform. Built-in renderers also supply `canvas` and `camera`. For these queries in TypeScript, install `@types/three` and include types from `@arcanumcube/arcanumcube/view`, `/three` or `@arcanumcube/control`.

In the demo and built-in WebGL and WebGPU views, the camera moves back if the initial pose would span more than 75% of the canvas width. Resizing recalculates this fit from the initial pose. Rotation and zoom can exceed 75%. Cameras in external Three.js scenes remain under application control.

Use `cube.contacts.set(id, { pieceId, position, normal, pressure, pointerType })` with piece-space triples. Keep the position array stable during pressure changes. Remove contacts with `delete(id)` or `clear()`.

## Plugin API version 1

Public plugin factories accept their own settings and return configured plugins. Each plugin declares `kind`, `id`, and `apiVersion: 1`. Appearance plugins run once for each entry in the plugins array. Plugins may come from any npm package. Extension plugins can restrict supported renderer IDs with `outputs`. Renderers declare supported extension kinds with `capabilities`. The host rejects unsupported selections during initialization.

| Kind                  | Contract                                                                                                                                                                                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `renderer`            | `create(context)` returns a renderer or a promise. The renderer implements `render(snapshot, frame)` and `dispose()`. Declare `supportsAnimation: true` on the plugin to enable timed operations.                                                          |
| `skin`                | `create()` supplies any of the body color, six sticker colors, metalness, roughness, and body/sticker texture URLs. Sticker properties follow core color ID order.                                                                                         |
| `geometry`            | `piece(piece)` and `sticker(color)` return mesh data or `undefined` to use the default shape. `MeshData` supplies positions, normals, indices, and optional UVs. Positions and normals use XYZ triples and UVs use pairs. Sticker geometry faces local +Z. |
| `model`               | Declare a `format` string. `prepare({ skin, geometry, signal })` returns a builder with `build(snapshot)` and `dispose()`. The renderer advertises supported formats via `modelFormats`.                                                                   |
| `theme`, `appearance` | `prepare({ signal })` returns optional skin, geometry, model providers, and animation hooks. Layers can require renderer capabilities with `requires` and can release resources through `dispose()`.                                                       |
| `effect`              | `defineEffectPlugin()` pairs a frame sampler with target-specific views.                                                                                                                                                                                   |
| `solver`              | `moduleUrl` points to the Worker module.                                                                                                                                                                                                                   |
| `scanner`             | `scan(options)` returns a promise of 54 Core color IDs.                                                                                                                                                                                                    |
| `animation` (reset)   | `target: "reset"` prepares a whole-board sampler.                                                                                                                                                                                                          |
| `animation` (piece)   | `target: "piece"` and `sample(piece, timeMs)` returns an optional local translation, Euler rotations in radians, or scale factors. The host adapts these effects to the animation chain.                                                                   |

`RendererContext` provides the selected skin, geometry, and model, an abort signal, and a redraw callback. Browser renderers request a canvas with `context.getCanvas(supplied?)`. A supplied canvas takes precedence over the host canvas factory and container.

`RenderFrame` contains the time in milliseconds, optional `turn`, and ordered `effects` grouped by piece ID. A turn specifies the move, axis ID, layer coordinate, and signed radians. Treat the snapshot and frame as read-only. Renderers dispose of their resources. The caller retains ownership of the supplied canvas.

## Appearance and animation

The host starts with the `default` theme’s model, square geometry, and palette. It applies the selected theme and then each appearance plugin. Skin properties and model formats are replaced by later providers individually. Geometry lookups use the last provider returning a mesh for that piece or sticker. Recreate the cube to change this configuration.

Each frame, the host samples theme hooks followed by plugin hooks. Each hook can read the accumulated appearance for that frame. The renderer applies local piece effects, the layer turn, whole-cube effects, and the view transform in that order. In each scope, translations add in the base local coordinate system, rotations compose in chain order, and scales multiply. `mode: 'replace'` restarts each specified component from its base. Morph weights and emission use the last value for each target. An explicit hook key allows a later layer to replace the hook or disable it with `disableAnimations`. The default model supports named absolute morph positions through `MeshData.morphPositions`. Frame overrides reset to the baseline before each draw.

The renderer's advertised capabilities determine which frame fields it receives. A required capability missing from a candidate triggers fallback. A renderer or hook can request idle frames with `continuous: true`. Custom renderers can use `context.requestRender()` to request a host-evaluated frame. Turn data includes a gesture ID, fraction, and preview, commit, or cancel phase.

## Common appearance options

Theme and plugin factories expose the appearance settings they use through `CubeLayoutOptions`, `CubeGeometryOptions`, and `CubeSkinOptions`. Configure these settings on the factory. The constructor takes the configured theme and plugins.

| Option                                              | Meaning                                                                                                                                                                                                                     |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `layout.pieceSpacing`                               | Distance between adjacent piece centers. Defaults to `1.04`.                                                                                                                                                                |
| `geometry.body.size`, `bevelRadius`                 | Body edge length and bevel radius. The default model uses `0.99` and `0`.                                                                                                                                                   |
| `geometry.sticker.size`, `thickness`, `bevelRadius` | Sticker width, thickness and bevel radius. The default model uses `0.83`, `0.025` and `0`.                                                                                                                                  |
| `geometry.sticker.cornerRadius`                     | Radius of the corners in the sticker plane, from zero to half the sticker width. Default uses 6.71% of the width with five segments per corner. Set `0` for square corners.                                                 |
| `skin.bodyColor`, `stickerColors`                   | Body RGB color and six sticker RGB colors in U, F, R, D, B, L order.                                                                                                                                                        |
| `skin.body`, `skin.sticker`                         | Independent `opacity`, `roughness` and `metalness` in the range 0–1.                                                                                                                                                        |
| `skin.body.envMapUrl` / `skin.sticker.envMapUrl`    | Use an sRGB equirectangular image URL or `reflectionEnvironmentUrl` from `@arcanumcube/arcanumcube/view` for built-in HDR reflections. Omit to leave the map unset. Adjust intensity with the material’s `envMapIntensity`. |

Dimensions are in model units. Spacing, sizes and explicit thickness are positive finite values. Bevel radii range from zero to half the smallest relevant dimension. The nominal gap between procedural bodies is `pieceSpacing - geometry.body.size`. The default model derives sticker placement from the body's bounds and sticker thickness.

Skin layers merge in order from built-in defaults through the theme and plugins. Body and sticker material properties merge individually. Within each layer, the flat `Skin.roughness` and `Skin.metalness` values apply to both surfaces and the corresponding nested values take precedence. A sticker palette replaces the complete six-color array.

Model `prepare()` receives the resolved `skin` and `pieceSpacing`, and the explicitly supplied geometry as `dimensions`. Geometry providers can read it through `piece(piece, dimensions)` and `sticker(color, dimensions)`. Models that support the common dimensions use explicit values and fill omitted fields with their own defaults. Default, Clay, Gelatinous Cube, and Real expose all geometry dimensions. Artifact exposes body size, body bevel radius, and sticker size. Default and Clay accept both texture URL fields, Artifact accepts `skin.bodyTexture`, and Real and Gelatinous Cube expose colors and materials without appearance texture URLs. Gold exposes body color and its metallic surface settings. Pastel exposes only the sticker palette. A custom appearance layer can supply `layout` and `dimensions`. Later layers take precedence for supplied fields. Both Three.js views, input, model updates, and Reset Explosion use the same resolved spacing. Animation frames change poses while retaining that baseline.

Real combines the shell and inward insert into one mesh per piece. Three perpendicular shafts form a single internal axis mesh. At default dimensions each body mesh has 104 vertices and 200 triangles. The axis has 768 vertices and 1,524 triangles. The sticker has 96 vertex entries at 48 distinct positions and 92 triangles, with separate normals for the caps and side wall.

## Scene effect plugins

Register effects defined with `defineEffectPlugin<Data>()` in the appearance-based `plugins` array. Each effect supplies a `prepare({ signal })` animation factory and a `renderers` map. The sample receives the current snapshot, clock, turn, and optional committed move or reset. The host calls `sample()` for each evaluated frame and uses its result for the matching view's `update(data)`. Return `undefined` to clear an effect. Set `continuous` on the animation to request idle frames. The effect's data type stays within its definition.

A renderer declares its `effectTarget` and mounts `context.sceneEffects` using the target's context. Missing targets trigger candidate fallback. Custom targets extend `EffectTargets` in `@arcanumcube/arcanumcube/plugin`. The renderer calls each mounted effect's `update()` before drawing and disposes the mounted views before releasing its backend. The host releases animation state through its optional `dispose()`.

The official renderers provide the `three` target. Its context is exported from `@arcanumcube/arcanumcube/view`. Each effect gets a dedicated model-local group. During `update`, it can query the current piece-to-model matrices, base sticker bounds in piece coordinates, and the camera position in model coordinates. A WebGPU backend also supplies its compute dispatcher. Camera-only redraws reuse the previously sampled data with current view transforms.

A Three.js model can implement `update({ snapshot, frame, contacts, compute, pieceSpacing })` to update its geometry after piece transforms and before rendering. A contact is anchored in the selected piece's local coordinates at pointer down and carries pressure while active. A model can set `continuous: true` to receive idle updates. Model preparation receives the `compute` feature only on an initialized compute-capable backend. A model can use `frame.turn.pastCommitThreshold` to synchronize a visual transition with the host's turn threshold.

## Built-in browser renderers

Use `@arcanumcube/arcanumcube/webgl` or `@arcanumcube/arcanumcube/webgpu` to select one explicitly. `webgpu({ allowWebGLFallback: true })` also permits Three.js to use its internal WebGL fallback.

`webgpu({ device })` uses an existing `GPUDevice` for drawing and compute dispatched through the renderer. Each cube has its own renderer and canvas. The factory restores the app's `device.onuncapturederror` when Three.js initialization finishes. The app owns device destruction and recovery after loss. Combining `device` with `allowWebGLFallback: true` throws at factory creation. If the supplied device cannot be used, that renderer candidate fails initialization. Explicit candidate arrays still run in order.

Both accept `canvas` in their factory options. When omitted, the host obtains a canvas from `canvasFactory` or creates one inside `container`. Use `autoRotate: true` in renderer options to rotate the displayed cube automatically. If WebGPU is unavailable, the default sequence attempts WebGL on a fresh canvas.

The shared view at `@arcanumcube/arcanumcube/view` accepts an initialized backend with `setSize()`, `setPixelRatio()`, `render()`, and `dispose()`. The caller releases the backend if view creation fails. After successful creation, disposing the view releases the backend. TypeScript users of this subpath install `@types/three`.

The package ships ESM with corresponding declarations. For browsers, use `esm/index.min.js` or load the core and display UMD scripts in order.

## Shared geometry

`MeshData` from `@arcanumcube/arcanumcube/geometry` uses right-handed coordinates, a +Z front and counterclockwise triangles. Positions and normals are XYZ Float32Arrays. Indices are Uint16Array or Uint32Array. Optional `uv` and `uv1` are Float32Array pairs increasing right and down from the upper left. Named `morphPositions` are absolute. The `/view` adapter `toThreeGeometry` copies attributes and flips V on both UV channels.

- `createBoxMesh` builds a cuboid. `createRoundedBoxMesh` samples a uniform grid. With UVs enabled the face order is +X, −X, +Y, −Y, +Z, −Z, in row order from each face's top left. UVs use the original box by default or the rounded surface with `basis: 'projected'`. Per-face clockwise rotations precede flips.
- `createPlaneMesh`, `createRectangleMesh` and `createRoundedPlateMesh` build an XY plane, an extruded outline and a gridded plate. `createSquareMesh` selects a plane, box or plate by thickness and corner radius. A bevel reaching half the square side leaves a round cross section independent of the corner radius.
- `createSphereMesh` samples rings and meridians. `createLatheMesh` revolves a [height, radius] profile around Y.
- `transformMesh` scales, rotates about X, Y and Z in radians, then translates. `mergeMeshes` concatenates matching UV and morph attributes without welding vertices. Both preserve the source meshes.
- `computeMeshNormals` returns area-weighted vertex normals. `createMeshIndices` selects 16 bits up to index 65535. `validateMesh` checks array types, lengths, finite values and index bounds.

`createMeshBuffers` borrows streams in the default `separate` layout and packs a new array for `interleaved`. Locations 0–3 are position, normal, UV and UV1. Absent attributes are skipped. Offsets and strides are in bytes. Morph data is separate. The draw count `indexCount` excludes upload padding. The renderer owns GPU resources.

## Usage

Give the container a CSS size and set its canvas to `display: block; width: 100%; height: 100%`. The default renderer order is WebGPU followed by WebGL. Import `webgl` from `@arcanumcube/arcanumcube/webgl` or `webgpu` from `@arcanumcube/arcanumcube/webgpu` to select a renderer explicitly. Use `renderer: webgl({ canvas })` for an existing canvas, or `renderer: [webgpu(), webgl()]` to specify fallback order. The host uses the supplied canvas first, then `canvasFactory` or `container` to obtain a distinct canvas for each candidate. `cube.rendererId` reports the active renderer after initialization.

Built-in renderers register no pointer controls. After initialization, use `new CubeControls(cube)` from `@arcanumcube/control` for layer turns. The application handles camera gestures.

Pass `wireframe: true` to draw the cube meshes as a wireframe in WebGL, WebGPU, or an existing Three.js scene. Set `wireframeColor` to a `#RRGGBB` color to override the default `#00ff00`. Both options are fixed when you create the cube.

`cube.scramble()` uses quarter-turns by default. Use `await cube.scramble(25, { doubleTwist: true })` to also allow half-turns.

## Turn and reset animations

By default, Reset immediately restores the solved board and clears the move history. To animate it, add a reset animation to `plugins`. A plugin without a duration uses 1000 ms. The demo uses Reset Explosion with its default duration of 2000 ms and adds its own camera animation.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { resetExplosion } from '@arcanumcube/plugin-reset-explosion';

const cube = new ArcanumCube({
    container,
    plugins: [resetExplosion({ distance: [1, 2] })],
    twist: { durationMs: 180, easing: (t) => t * t },
});
await cube.init();
await cube.twist('R');
await cube.reset();
```

Reset Explosion samples each piece’s travel distance in model coordinates from `distance`, which defaults to `[4, 5]`. The default twist duration is 0 ms and a duration passed per call takes precedence.

## Existing Three.js scene

Use the `/three` entry point to place the cube in a scene you own. Call `update` in the shared render loop to advance timed twists and animated plugins. Immediate operations update the affected objects before returning.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube/three';

const cube = new ArcanumCube();
await cube.init();
scene.add(cube.object);

renderer.setAnimationLoop((timeMs) => {
    cube.update(timeMs, camera);
    renderer.render(scene, camera);
});
await cube.twist('R', { durationMs: 220 });
```

The application owns the scene, camera, renderer and canvas. Use `new CubeControls({ canvas, camera, cubes: [cube] })` from `@arcanumcube/control` for layer turns. Call `controls.dispose()` before `cube.dispose()`. For a WebGPU renderer with active compute, pass its bound compute method as `compute`. Use `getSnapshot()` for a copy of the committed board.

## Themes and plugins

`theme` defaults to the built-in `default` theme (`defaultTheme()`). Pass appearance plugins in order in `plugins`. Each plugin can override part of the active theme. For example:

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { pastelSkin } from '@arcanumcube/plugin-skin-pastel';
import { floatPieces } from '@arcanumcube/plugin-piece-float';

const cube = new ArcanumCube({
    container,
    plugins: [pastelSkin(), floatPieces()],
});
```

A theme or an appearance plugin may provide mesh data, materials, model builders, and a chain of animation hooks. A hook can animate the cube, individual pieces, morph targets and emission in the same frame. Use `defineEffectPlugin()` for effects that own separate scene objects and renderer-specific drawing. Recreate the cube to change its theme, plugins, or renderer settings.

## Geometry and material example

A piece contains its body and attached stickers. Geometry dimensions use model units. With the `/three` entry point, use `cube.object.scale` to scale the entire cube in a Three.js scene.

```ts
import { ArcanumCube, defaultTheme } from '@arcanumcube/arcanumcube';

const cube = new ArcanumCube({
    container,
    theme: defaultTheme({
        layout: { pieceSpacing: 1.04 },
        geometry: {
            body: { size: 0.99, bevelRadius: 0.06 },
            sticker: { size: 0.83, thickness: 0.025, cornerRadius: 0.06 },
        },
        skin: {
            bodyColor: 0x20242b,
            body: { roughness: 0.4 },
            sticker: { opacity: 0.92, roughness: 0.25 },
        },
    }),
});
```

Theme and plugin factories accept the appearance fields they use. The shared interfaces `CubeLayoutOptions`, `CubeGeometryOptions`, and `CubeSkinOptions` define the names and types. Skin plugins layer their values over the selected theme in plugin order. See the [specification](SPECS.md#common-appearance-options) for theme support and precedence.

## External renderers

An external renderer can produce any output, including a string in Node.js. Pass a configured renderer directly or as an entry in the renderer array. The host loads Three.js only when GPU drawing or a Three.js model is used.

```ts
import { ArcanumCube, definePlugin } from '@arcanumcube/arcanumcube';

const colorList = ({ separator = ',' } = {}) =>
    definePlugin({
        kind: 'renderer',
        id: 'color-list',
        apiVersion: 1,
        create() {
            return {
                render: (snapshot) => snapshot.colors.join(separator),
                dispose() {},
            };
        },
    });

const cube = new ArcanumCube({
    renderer: colorList({ separator: ',' }),
});
await cube.init();
console.log(cube.render());
cube.dispose();
```

The demo offers Kociemba and TwistCost (`@arcanumcube/plugin-solver-twistcost`).

## Distribution

Use the package's ESM entry point with Node.js and bundlers. In browsers, the CDN ESM build is `esm/index.min.js`. For classic scripts, load the core `index.umd.min.js` and then the display `index.umd.min.js`, which exposes `ARCANUMCUBE.ArcanumCube`.

## Solving the cube

`await cube.solve({ signal, onProgress })` finds a move sequence for the captured cube state in a Web Worker. Apply the sequence with `await cube.twist(moves)`. The Kociemba plugin tries WebGPU for large search batches and falls back to CPU. Pass `backend: 'cpu'` to select the CPU path.

To select a different algorithm, pass `solver: { kind: 'solver', id: 'custom', apiVersion: 1, moduleUrl, configuration }` to the constructor. Use a Worker-loadable JavaScript module exporting the `solve` function from the `SolverPluginModule` contract and provide structured-cloneable configuration. An `oriented: true` cube requires an orientation-aware plugin that declares `supportsOrientation: true`.

In the demo, **Solve** shows the move sequence and **Play** applies it. **Step** repeats the selected move and lets you jump by selecting its notation. **Exit Step** restores the starting state and undo history.

## Shortening move sequences

Import `shortenSolution` from the package and call it explicitly to shorten the moves returned by `cube.solve()`.

`shortenSolution(moves, { doubleTwist })` shortens a sequence while preserving the resulting piece state up to a whole-cube rotation. It remaps subsequent turns when removing a whole-cube rotation. By default, a half-turn uses two quarter-turns. Set `doubleTwist: true` to use notation such as `R2` and count it as one step. When **Shortened Solution** is on, the demo shows both sequences. Enable **Allow Double Twist in Solution** to allow half-turns during shortening. Play and Step use the shortened sequence when shortening is on and the original otherwise.

```ts
import { shortenSolution } from '@arcanumcube/arcanumcube';

const moves = await cube.solve();
const shortened = shortenSolution(moves, { doubleTwist: true });
```

## Camera scanning

Select **Scan** in the demo, show two or three adjacent faces, then slowly rotate the whole cube without turning its layers. Sticker dots and cyan outlines appear over the video. The net updates as positions are resolved. On completion the demo releases the camera and displays the scanned state in 3D. Start the dev demo with `npm run dev -- -d` (or `--debug`) to enable the hue display and tuning. Use trusted HTTPS when opening the demo from another device.

For an integration, import `createCubeScanner()` from `@arcanumcube/plugin-scanner-simple` and pass a playing `HTMLVideoElement` to `start(video)`. Subscribe to snapshots and feed them to `drawScanOverlay(canvas, snapshot.overlay)` and the `update(snapshot)` method returned by `mountStickerNet(container)`. Align the canvas to the visible video frame and use the same display transform for both.

While scanning, the sticker net preserves the last displayed color on faces outside the camera view. A dashed outline marks a retained color that needs checking. Scan validation and completion continue to use the current scanner snapshot. Pass `{ retainHiddenColors: false }` as the third argument to `mountStickerNet` to restore the live-only display.

Scan arrays use core cell order (U, F, R, D, B, L, each face top-left to bottom-right). On completion call `cube.loadStickerColors(toStickerColors(snapshot.stickers))` to map the scanned colors to core IDs and replace the cube state. Loading clears undo history. Dispose the scanner and net helper and stop the camera tracks owned by your app when finished.

## Geometry for plugins

`@arcanumcube/arcanumcube/geometry` runs in Node.js and browsers without Three.js or a GPU device. This plugin shares one body mesh across pieces and uses the default stickers.

```ts
import { createSquareMesh, createMeshBuffers } from '@arcanumcube/arcanumcube/geometry';
import type { GeometryPlugin } from '@arcanumcube/arcanumcube/plugin';

const body = createSquareMesh({ size: 0.96, thickness: 0.96, bevelRadius: 0.06 });
const geometry: GeometryPlugin = {
    kind: 'geometry',
    id: 'rounded-body',
    apiVersion: 1,
    piece: () => body,
    sticker: () => undefined,
};

const buffers = createMeshBuffers(body, { layout: 'interleaved' });
```

For Three.js, import `toThreeGeometry` from `@arcanumcube/arcanumcube/view` and call `toThreeGeometry(body)`. Dispose the resulting geometry after use.

For the complete plugin contracts see [Plugin API](../../../docs/README.plugins.md).

## Operations

Register `solver` and `scanner` explicitly. Per-call selection takes precedence. Missing plugins reject. `solve()` returns moves, `scan({ source })` returns 54 Core colors. Apply results with `twist` or `loadStickerColors`. Both operations accept `signal` and `onProgress`. The app owns the video stream. Import drawing helpers from `@arcanumcube/plugin-scanner-simple/view`.

`historyLength` reads the move count without copying. Instant multi-turn operations emit one `batch` with `moves` and one `onChange`. Animated turns commit individually. The last reset animation in `plugins` wins. `reset({ durationMs: 0 })` skips preparation. Per-call duration overrides the plugin, then the 1000 ms fallback. With no reset plugin, reset is immediate.
