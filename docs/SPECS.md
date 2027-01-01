# Arcanum Cube — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

## Portable core

A cube consists of 26 visible pieces and one internal axis piece. The puzzle coordinates range from −1 to +1, with +X right, +Y up, and +Z front. Solved-face IDs are U=0, F=1, R=2, D=3, B=4, L=5. Each face has nine stickers, stored in row-major order, in that same face sequence.

| Face | Fixed coordinate | Column direction | Row direction |
| ---- | ---------------- | ---------------- | ------------- |
| U    | y = +1           | +X               | +Z            |
| F    | z = +1           | +X               | −Y            |
| R    | x = +1           | −Z               | −Y            |
| D    | y = −1           | +X               | −Z            |
| B    | z = −1           | −X               | −Y            |
| L    | x = −1           | +Z               | −Y            |

- `new ArcanumCubeCore()` starts solved. `fromStickerColors()` accepts arrays and typed arrays of 54 color IDs and starts with empty history. Validation checks counts, piece identity and orientation, and reachability. The centers are first normalized by a whole-cube rotation so validation accounts for middle-layer turns.
- `twist()` accepts one token or an array, validates the whole input, and applies tokens in order. The nine layers U F R D B L M E S use an apostrophe for the inverse quarter turn or `2` for a half turn. `undo(steps)` reverses up to that many recorded turns. Zero leaves the current state intact. `reset()` restores the standard solved state and clears history.
- `getStickerColors()` and `getHistory()` return fresh arrays. `snapshot()` includes stable piece IDs, home positions, current positions, stickers, and an orientation basis, whose columns are the images of the local axes. For a color-only import, center rotation about the face normal and the internal axis orientation are unknown. Those orientations remain `null` during subsequent turns. `isSolved()` checks uniform colors on each face by default. The `oriented: true` option also requires known surface piece orientations matching a common whole-cube rotation of the solved state.
- `getStickerLocation()` and `getStickerIndex()` map between sticker indices and position/face pairs. `getFaceNormal()`, `getTwistRule()`, `invertTwist()`, `createScramble()` and `formatStickerNet()` provide rotation, scramble and debugging helpers.

## Display and plugins

The demo defaults to **Three**, which tries Three.js WebGPU and falls back to Three.js WebGL. **WebGPU** uses native WebGPU exclusively. Version 0.3.0 requires an explicit `renderer`.

`init()` tries configured renderers in order. The host manages canvases created for `container`. The caller owns a supplied canvas. `dispose()` stops pending operations and releases resources.

Use `renderer` for ordered candidates, `theme` for one theme, `plugins` for skin, geometry, model, appearance, animation and effect, and `solver` and `scanner` for independent algorithms.

View changes never write puzzle history. A drag previews a candidate layer turn and commits it on release beyond the threshold. Programmatic sequences commit each completed move once. Static plugins can return strings and use the same host in both supported environments.

The demo uses CelestiaControls for background drags and zoom.

The Real theme generates its body and internal axis meshes from parametric geometry. The display specifications describe their grouping and default mesh counts. [Common appearance options](../packages/arcanumcube/docs/SPECS.md#common-appearance-options)

## Render timing

The display library advances turns and resets. [Controls](../packages/control/docs/SPECS.md) are optional for programmatic moves.

| Setting                            | Responsibility                                                                                                                   |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `RendererPlugin.supportsAnimation` | Enables intermediate frames for timed moves, settling after release and animated resets. Defaults to false for custom renderers. |
| `continuous`                       | Requests idle frames for a renderer, appearance hook or scene effect.                                                            |
| `frameClock: 'external'`           | Lets the application supply time through `cube.update(timeMs)`. The default uses browser `requestAnimationFrame`.                |
| `CubeControls.enabled`             | Enables manual layer input.                                                                                                      |

All three renderers support animations. Set `mode: 'external'` for the host clock. See the [display specification](../packages/arcanumcube/docs/SPECS.md#render-timing) and [custom renderer example](README.plugins.md#render-timing).

## Operations

Register `solver` and `scanner` explicitly. Per-call selection takes precedence. Missing plugins reject. `solve()` returns moves, `scan({ source })` returns 54 Core colors. Apply results with `twist` or `loadStickerColors`. Both operations accept `signal` and `onProgress`. The app owns the video stream. Import drawing helpers from `@arcanumcube/plugin-scanner-simple/view`.

`historyLength` reads the move count without copying. Instant multi-turn operations emit one `batch` with `moves` and one `onChange`. Animated turns commit individually. The last reset animation in `plugins` wins. `reset({ durationMs: 0 })` skips preparation. Per-call duration overrides the plugin, then the 1000 ms fallback. With no reset plugin, reset is immediate.

The demo selects Kociemba and Simple Scanner. The library loads neither algorithm automatically. Install `@arcanumcube/plugin-solver-kociemba`, `@arcanumcube/plugin-scanner-simple` and `@arcanumcube/plugin-reset-explosion` for the example below. The caller supplies a sized container and a playing video.

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { kociembaSolver } from '@arcanumcube/plugin-solver-kociemba';
import { simpleScanner } from '@arcanumcube/plugin-scanner-simple';
import { resetExplosion } from '@arcanumcube/plugin-reset-explosion';

const cube = new ArcanumCube({
    container,
    solver: kociembaSolver(),
    scanner: simpleScanner(),
    plugins: [resetExplosion()],
});
await cube.init();
const colors = await cube.scan({ source: video });
cube.loadStickerColors(colors);
const moves = await cube.solve();
await cube.twist(moves, { durationMs: 180 * moves.length });
await cube.reset({ durationMs: 0 });
cube.dispose();
```

A reset interrupts an active turn and starts from the committed state. Concurrent animated resets share the same promise. Twist, Undo and Scramble reject during reset, even with an empty history. `RenderFrame.reset` has `progress` and a `poses` map keyed by piece ID. Each pose contains a model-space position and an x, y, z, w quaternion.

## Display demo settings

The dialog shows **Renderer**, **WebGPU Support**, **Wireframe**, **Shadow Map**, **Enable Momentum**, **Solver**, **Shortened Solution**, **Allow Double Twist in Solution**, **Theme**, and **Plugins** in that order. The Plugins list scrolls vertically within its box. The footer shows the version, **Save**, and **OK**.

Renderer defaults to **Three**, Solver to **Kociemba**, and Theme to **Default**. Wireframe, Shadow Map, and the plugins default to off. Enable Momentum defaults to on and adds inertia to camera gestures. Shadow Map enables self-shadowing on the cube in WebGL and WebGPU. Wireframe temporarily disables shadows without changing the saved setting. Shortened Solution defaults to on. Allow Double Twist in Solution defaults to off and is available while shortening is on. **OK** applies changes to the current session. **Save** stores them on the current device for the next launch.

**Solve** shows both sequences when shortening is on. Play and Step use the shortened sequence in that mode and the original sequence when shortening is off. **Scramble** generates 25 quarter-turns. The double-twist setting applies to solution shortening.

## Initial state by URL

Open the display demo with `?theme=earth` for The Earth. Try `?theme=earth&initial=R2M2L2U%27ED` to see the desert, canyon and ocean. Set `theme` once to `default`, `real`, `gelatinous-cube`, `clay`, `fabric`, `artifact` or `earth`. The startup selection takes precedence over the saved theme without updating storage. The demo warns and ignores invalid or repeated theme values.

On startup, the static display demo reads the optional `initial` query parameter with `URLSearchParams`. Move tokens use the core notation for the nine layers `U F R D B L M E S`, with an optional apostrophe or `2` per turn. Whitespace is ignored. The demo accepts one `initial` parameter, up to 1,024 decoded UTF-16 code units and 100 moves. Absent or empty input leaves the cube solved. Invalid, repeated, or oversized input leaves it solved and displays a fixed error message.

The demo applies the validated sequence without turn animation before attaching the display. The moves enter the normal history and can be undone. The query is read only during startup. The value supplies only move tokens and does not select URLs, network requests, or server-side actions.

## Releases

The npm packages ship ES modules and TypeScript declarations (`.d.ts`). Every package also provides browser ESM and UMD builds. The core build checks its declarations with an ES-only TypeScript library. Browser demos are built outside the npm package directories.

`npm run build:packages` builds each workspace in `packages/*/dist/` and stages its distribution and documentation in `dist/packages/<name>/`. Inspect the release with `npm pack ./dist/packages/core`, for example. `npm run test:dist` installs and checks the actual tarballs. `npm run build:demo` builds both demos. `npm run build` runs both builds. GitHub Pages receives only `dist/demo/cube/`.

In each published package, `exports["."]` maps `types` to `./types/index.d.ts` and `import` to the unminified `./esm/index.js`. The `unpkg` and `jsdelivr` fields select `./index.umd.min.js` for classic scripts. The `./esm` and `./cdn/esm` exports select `./esm/index.min.js`. The package also ships `index.umd.js` and source maps for debugging. Workers, weights and textures live in `assets/`.

The display package defines [common appearance options](../packages/arcanumcube/docs/SPECS.md#common-appearance-options) for layout, dimensions, skin precedence and model support.

## Development and deployment

```sh
npm ci
npm run dev
npm run dev:core
npm run check
npm run bench
npm run build
npm run test:dist
```

The display demo supports drag-to-rotate, drag-to-twist, Scramble, Reset, and renderer selection. The standalone core demo uses Three.js to show an orbiting camera and automatic layer turns. Built demos are in `dist/demo/cube/` and `dist/demo/core/`. Publish each library from `dist/packages/<name>/`.

The display demo’s **Settings** dialog configures renderer, solver, wireframe, shadow map, theme, plugins, and solution shortening. **OK** applies settings to the current session and **Save** stores them for the next launch. [Demo settings specification](SPECS.md#display-demo-settings)

### Open the demo with a move sequence

Append the `initial` query parameter to the display demo URL, for example `?initial=F+R+L2+M%27B` or `?initial=FRL2M%27B`. Both open the cube after applying `F R L2 M' B` from the solved state. Use `+` or `%20` for spaces and `%27` for an apostrophe. The moves appear in **Move history** and can be undone. The demo accepts up to 100 moves. [Initial state by URL](SPECS.md#initial-state-by-url)

### Serve the PWA with nginx

After running `npm run build`, copy the contents of `dist/demo/cube/` to the static web directory and serve them over HTTPS. The app fetches `pwa-version.json?check=…` without using the browser's HTTP cache and requests `sw.js?v=<build revision>` when the build changes. For an incremental upload, publish `pwa-version.json` after the other build files.

If you can edit nginx's configuration, you can also explicitly set `Cache-Control: no-cache` for `sw.js`. For a deployment at `https://example.com/cube/` with files in `/var/www/arcanumcube/cube/`, add this exact-match location inside the existing HTTPS `server` block.

```nginx
location = /cube/sw.js {
    root /var/www/arcanumcube;
    try_files $uri =404;
    expires off;
    add_header Cache-Control "no-cache" always;
}
```

Adjust the URL path and `root` to match your deployment. If the PWA is served at the domain root, use `location = /sw.js` and set `root` to the directory containing `sw.js`. With nginx's default inheritance rules, a location that defines `add_header` must also repeat any parent `add_header` directives that should apply here, such as security headers. [nginx headers documentation](https://nginx.org/en/docs/http/ngx_http_headers_module.html)

Validate the configuration, reload nginx, and inspect the response.

```sh
sudo nginx -t && sudo nginx -s reload
curl -I https://example.com/cube/sw.js
```

Confirm the response is `200 OK` with `Cache-Control: no-cache`. The app checks for updates at launch, when brought back to the foreground, and when connectivity returns. It refreshes automatically before interaction starts and applies the update on the next launch once interaction has started. The Vite development server uses HMR.

## Package reference

- [core](../packages/core/docs/SPECS.md)
- [plugin-solver-twistcost](../packages/plugin-solver-twistcost/docs/SPECS.md)
- [arcanumcube](../packages/arcanumcube/docs/SPECS.md)
- [control](../packages/control/docs/SPECS.md)
- [plugin-piece-float](../packages/plugin-piece-float/docs/SPECS.md)
- [plugin-effect-glow](../packages/plugin-effect-glow/docs/SPECS.md)
- [plugin-effect-lightning](../packages/plugin-effect-lightning/docs/SPECS.md)
- [plugin-reset-explosion](../packages/plugin-reset-explosion/docs/SPECS.md)
- [plugin-skin-pastel](../packages/plugin-skin-pastel/docs/SPECS.md)
- [plugin-skin-gold](../packages/plugin-skin-gold/docs/SPECS.md)
- [theme-earth](../packages/theme-earth/docs/SPECS.md)
- [theme-real](../packages/theme-real/docs/SPECS.md)
- [theme-crystal](../packages/theme-crystal/docs/SPECS.md)
- [theme-gelatinous-cube](../packages/theme-gelatinous-cube/docs/SPECS.md)
- [theme-clay](../packages/theme-clay/docs/SPECS.md)
- [theme-fabric](../packages/theme-fabric/docs/SPECS.md)
- [theme-artifact](../packages/theme-artifact/docs/SPECS.md)
- [plugin-solver-kociemba](../packages/plugin-solver-kociemba/docs/SPECS.md)
- [plugin-scanner-simple](../packages/plugin-scanner-simple/docs/SPECS.md)

[Plugin API](README.plugins.md)
