# Artifact テーマ — 仕様

[English](SPECS.md) · [README](../README.ja.md)

## 使い方

古びた黒い金属を基調に、金色の装飾溝と6色のルーン文字を表示します。ボディ色とルーンの配色は `artifactTheme()` の設定 `skin.bodyColor` と `skin.stickerColors` で指定できます。ボディ色の既定は黒です。Glow プラグインを併用するとルーンの輪郭に沿って光ります。

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { artifactTheme } from '@arcanumcube/theme-artifact';

const cube = new ArcanumCube({ renderer: threeRenderer(), container, theme: artifactTheme() });
```

| オプション                                                    | 既定値                      | 用途                                       |
| ------------------------------------------------------------- | --------------------------- | ------------------------------------------ |
| `skin.body.metalness` / `skin.body.roughness`                 | `0.88` / `0.56`             | 本体の金属度と粗さ                         |
| `skin.sticker.metalness` / `skin.sticker.roughness`           | `0.72` / `0.32`             | メッキの金属度と粗さ                       |
| `bodyMapUrl`                                                  | `rusty_metal_diffuse.jpg`   | `skin.bodyColor` と乗算する sRGB の色画像  |
| `bodyRoughnessMapUrl`                                         | `rusty_metal_roughness.jpg` | 金属面の粗さを指定する画像                 |
| `bodyBumpMapUrl`                                              | `rusty_metal_bump.jpg`      | 金属面の凹凸を指定するグレースケール画像   |
| `bodyBumpScale`                                               | `0.35`                      | 本体のバンプマップの強さ                   |
| `skin.body` / `skin.sticker` → `envMapUrl`, `envMapIntensity` | 省略 / `1.2`                | 環境画像のURLまたは組み込みHDRと反射の強さ |
| `patternColor`                                                | `0xd4af37`                  | 装飾溝のメッキ色                           |
| `patternMap` / `runeMaps`                                     | 同梱                        | 装飾溝とルーンのテクスチャ設定             |
| `patternBumpScale` / `runeBumpScale`                          | `0.018` / `0.042`           | 装飾溝とルーンの深さ（モデル単位）         |
| `axisScale`                                                   | `0.9`                       | 本体の一辺に対する軸球の直径               |

本体の画像は、上段が U・F・R、下段が D・B・L の横3列×縦2行として扱います。各面の領域をさらに3×3に分け、完成状態の各ピースの位置に割り当てます。

テクスチャを差し替えるには `{ bumpUrl, maskUrl }` を指定します。高さマップは溝を暗く、マスクはメッキ部分を白くします。`runeMaps` のキーは共通パレット順の `0〜5`（U、F、R、D、B、L）です。省略した画像には同梱の設定を使います。

本体の丸み半径の既定値は、本体の一辺の 0.5% です。`artifactTheme()` の設定 `geometry.body.bevelRadius` で上書きできます。

環境マップは省略すると設定されません。デモと同じ金属面と反射を使うには、次のように指定します。

```ts
import { reflectionEnvironmentUrl as envMapUrl } from '@arcanumcube/arcanumcube/view';

const theme = artifactTheme({
    skin: {
        bodyColor: 0xffffff,
        body: { envMapUrl, metalness: 0.79, roughness: 1 },
        sticker: { envMapUrl, metalness: 0.72, roughness: 1 },
    },
});
```

## ネイティブ WebGPU

Three.js を使わない場合は、以下のサブパスから読み込みます。金属のテクスチャと凹凸、金の装飾、6 種類のルーンを描画します。画像のデコードには `createImageBitmap` と `OffscreenCanvas` を使います。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { artifactTheme } from '@arcanumcube/theme-artifact/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), theme: artifactTheme() });
await cube.init();
```
