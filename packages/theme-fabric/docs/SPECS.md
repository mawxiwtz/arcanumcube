# Fabric options

[日本語](SPECS.ja.md) · [Usage](../README.md)

For a boxier, firmer cushion, tune the shape and response independently.

```ts
fabricTheme({ puffiness: 0.1, softness: 0.2, stitchColor: 0x75452a, skin: { bodyColor: 0xede8de } });
```

Numeric controls range from 0 to 1 except for colors and time.

| Option          | Default  | Effect                                                          |
| --------------- | -------- | --------------------------------------------------------------- |
| puffiness       | 0.65     | Flat faces at 0, maximum crown and rounding at 1                |
| softness        | 0.5      | Higher values give deeper, wider dents                          |
| skin.bodyColor  | 0xede8de | RGB cloth color independent of the white patch                  |
| recoveryMs      | 450      | Milliseconds to recover after release, 0 for immediate recovery |
| weaveStrength   | 0.85     | Plain weave relief and white and brown fibres                   |
| stitching       | true     | Show running stitches around each patch                         |
| stitchColor     | 0x693919 | RGB thread colour                                               |
| wrinkleStrength | 0.4      | Folds around a press                                            |

Supports shared `layout` and `skin` options. Set `geometry.body.size` for size and `geometry.body.bevelRadius` to override automatic rounding. Set patch dimensions with `geometry.sticker` fields `size`, `thickness`, `cornerRadius` and `bevelRadius`. Width defaults to 80% of the body size and thickness to 3.8%. Centre spacing defaults to `layout.pieceSpacing = 1.00`.

Each body face and patch samples a distinct position and angle on the cloth. The pattern follows twists and presses and stays consistent across initializations.
