# Clay テーマ — 仕様

[English](SPECS.md) · [README](../README.ja.md)

## 使い方

`@arcanumcube/theme-clay` の `clayTheme()` を指定すると、ピース本体とスティッカーがマットな粘土のような質感になります。ポインターで表面を押すと、本体とスティッカーが一緒にわずかに凹みます。指を離すと元の形に戻り、戻る途中の凹みに押し跡を重ねられます。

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

| オプション                                                 | 既定値     | 効果                                                   |
| ---------------------------------------------------------- | ---------- | ------------------------------------------------------ |
| `hardness`                                                 | `0.5`      | 0〜1。高いほど凹みが浅く狭くなる                       |
| `recoveryMs`                                               | `1500`     | 指を離してから元の形に戻るまでのミリ秒数。0 で即時復元 |
| `skin.bodyColor`                                           | `0xc0b0cc` | 本体の RGB 色                                          |
| `skin.roughness`                                           | `0.88`     | 本体とスティッカーの表面の粗さ。0〜1                   |
| `skin.body.envMapIntensity / skin.sticker.envMapIntensity` | `0.25`     | 環境マップの反射の強さ                                 |
| `skin.body.envMapUrl / skin.sticker.envMapUrl`             | 省略       | 環境反射に使う sRGB の正距円筒画像の URL               |
| `grainStrength`                                            | `0.08`     | 表面の粒子感。0〜1。0 で無効                           |

スティッカーの寸法は `clayTheme()` の `geometry.sticker` で指定します。Clay の既定値は、一辺が `0.75`、角の半径が `0.2` です。
