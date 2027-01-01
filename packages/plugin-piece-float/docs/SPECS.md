# Arcanum Cube Float plugin — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

`floatPieces(options?)` returns an `animation` plugin with ID `float` for plugin API version 1. For piece `id` and frame time `timeMs`, the plugin returns a local Y translation of `amplitude * sin(2π * timeMs / periodMs + id * phaseOffset)`. It uses the host's frame clock and affects drawing only.

| Option        | Default | Constraint                                |
| ------------- | ------: | ----------------------------------------- |
| `amplitude`   |   0.032 | Finite and non-negative, in display units |
| `periodMs`    |    640π | Finite and positive, in milliseconds      |
| `phaseOffset` |     0.4 | Finite, in radians per piece ID           |

The factory throws `RangeError` on invalid options.

The npm build supports ESM, with the host ^0.3.0 declared as a peer. The plugin has no runtime imports. Browser ESM is `esm/index.min.js`. The script-tag build is `index.umd.min.js` and exposes `ARCANUMCUBE.floatPieces`.

## Usage

```sh
npm install @arcanumcube/plugin-piece-float
```

Import `floatPieces`, and pass `plugins: [floatPieces()]` on a cube using a renderer with `'animation'` in `capabilities`. For a custom effect, use `floatPieces({ amplitude: 0.05, periodMs: 1800 })` in place of the preset.

Register in `plugins` with `kind: "animation"` and `target: "piece"`.

The host wraps the piece hook with `continuous: true`, so floating continues while idle. With an external clock, call `cube.update(timeMs)` every frame. The separate `supportsAnimation` flag governs timed turns and resets.
