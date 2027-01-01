# Clay Theme — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

## Usage

Use `clayTheme()` from `@arcanumcube/theme-clay` to give the piece bodies and stickers a matte clay finish. Press a surface to dent the body and sticker together. Dents recover after release, and new presses can deepen a dent while it is recovering.

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { clayTheme } from '@arcanumcube/theme-clay';

const cube = new ArcanumCube({
    renderer: threeRenderer(),
    container,
    theme: clayTheme({
        hardness: 0.5,
        recoveryMs: 1500,
        geometry: { sticker: { size: 0.83, cornerRadius: 0.06 } },
    }),
});
```

| Option                                                     | Default    | Effect                                                                                                  |
| ---------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------- |
| `hardness`                                                 | `0.5`      | Higher values make dents shallower and narrower. Range 0–1                                              |
| `recoveryMs`                                               | `1500`     | Milliseconds from release until the surface returns to its original shape. Zero restores it immediately |
| `skin.bodyColor`                                           | `0xc0b0cc` | RGB body color                                                                                          |
| `skin.roughness`                                           | `0.88`     | Surface roughness of the bodies and stickers. Range 0–1                                                 |
| `skin.body.envMapIntensity / skin.sticker.envMapIntensity` | `0.25`     | Strength of reflections from the environment map                                                        |
| `skin.body.envMapUrl / skin.sticker.envMapUrl`             | Omitted    | URL of an sRGB equirectangular image for reflections                                                    |
| `grainStrength`                                            | `0.08`     | Strength of the fine surface grain. Range 0–1. Zero disables the grain                                  |

Use the theme's `geometry.sticker` options for sticker dimensions. Clay defaults to a sticker width of `0.75` and a corner radius of `0.2` in model units.
