# Reset Explosion for Arcanum Cube — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

## Usage

```ts
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { resetExplosion } from '@arcanumcube/plugin-reset-explosion';

const cube = new ArcanumCube({ renderer: webgpuRenderer(), container, plugins: [resetExplosion()] });
```

| Option       | Behaviour                                                                                                                                                                              |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `durationMs` | Total duration in milliseconds. Defaults to 2000 ms. Zero skips animation.                                                                                                             |
| `distance`   | Extra distance sampled once per piece in model coordinates. Defaults to `[4, 5]`.                                                                                                      |
| `easing`     | One function for every phase or an object with `explode`, `rotate` and `contract` functions. Defaults to EaseInOutExpo for explosion and contraction, and EaseInOutQuart for rotation. |

The plugin divides the total duration in a 6:9:7 ratio between explosion, orbit, and contraction. The central axis stays at the origin and rotates back to its starting orientation.

`kind: "animation"`, `target: "reset"`. Use `cube.reset({ durationMs: 0 })` to skip the animation once.

The animation requires `supportsAnimation: true` on the renderer plugin and an available clock. Otherwise the host skips preparation and immediately resets the board and history. With an external clock, keep calling `cube.update(timeMs)` until the reset finishes.
