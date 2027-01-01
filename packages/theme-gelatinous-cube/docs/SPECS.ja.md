# ゼラチナスキューブ — 仕様

[English](SPECS.md) · [README](../README.ja.md)

## 使い方

中心軸は他のピースと同じサイズ・ボディ材質で描画し、変形と接着の計算に含めます。

半透明の緑色のピースを持つ Arcanum Cube テーマです。表面を押すと接触位置が凹み、変形が周囲のピースへ伝わります。ステッカーはボディと同じ格子に追従し、手を離すと形が戻ります。Twist の境界は確定しきい値まで伸び、しきい値に達すると接着が解けます。

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { gelatinousCubeTheme } from '@arcanumcube/theme-gelatinous-cube';

const cube = new ArcanumCube({
    renderer: threeRenderer(),
    container,
    theme: gelatinousCubeTheme({
        geometry: { body: { bevelRadius: 0.065 } },
        skin: { bodyColor: 0x63d64e, roughness: 0.26, body: { opacity: 0.58 }, sticker: { opacity: 0.88 } },
        physics: { stiffness: 0.68, volumePreservation: 0.93, adhesion: 0.32 },
        interaction: { pressDepth: 0.24, pressRadius: 0.62 },
    }),
});
await cube.init();
```

Three.js WebGPU では Compute を使用できます。Three.js WebGL では CPU で計算し、反復回数を最大4回に抑えてメッシュの頂点数を減らします。フォールバックする場合は `renderer: [threeWebgpuRenderer(), threeRenderer()]` を指定します。デモではテーマの **Gelatinous Cube** から選択できます。

| 項目          | 設定と既定値                                                                                                                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `geometry`    | 本体とスティッカーの寸法。`body.bevelRadius` の既定値は 0.065。                                                                                                                                                                 |
| `skin`        | `bodyColor` (0x63d64e)、`body.opacity` (0.58)、`sticker.opacity` (0.88 と本体の不透明度の大きい方)、`roughness` (0.26)。                                                                                                        |
| `physics`     | 格子の一辺の点数 `resolution` (3、範囲3〜5)、制約の反復回数 `iterations` (4、範囲1〜10)、硬さ `stiffness` (0.68)、体積保持 `volumePreservation` (0.93)、減衰 `damping` (0.16)、接着 `adhesion` (0.32)、復元力 `recovery` (0.62) |
| `interaction` | 押し込み深さ `pressDepth` (0.24)、半径 `pressRadius` (0.62)、マウスの圧力 `mousePressure` (1)                                                                                                                                   |

物理係数と不透明度、粗さ、マウスの圧力は0〜1です。接触点は押し始めにピースへ固定し、タッチとペンの圧力は入力から取得できる場合に反映します。選択判定は変形前の表面を使います。二本指操作に切り替えたときは押し込みを解除します。

本体で明示した `geometry` と `skin` の対応項目は、テーマの寸法・材質の設定より優先されます。物理計算と入力の設定はテーマの引数で指定します。

## ネイティブ WebGPU

Three.js を使わない場合は、以下のサブパスから読み込みます。押し込み、粘着、復元を共通の CPU ソルバーで計算し、WebGPU の頂点シェーダーで本体とステッカーを変形します。CPU 版は `physics.iterations` の上限が 4 です。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { gelatinousCubeTheme } from '@arcanumcube/theme-gelatinous-cube/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), theme: gelatinousCubeTheme() });
await cube.init();
```
