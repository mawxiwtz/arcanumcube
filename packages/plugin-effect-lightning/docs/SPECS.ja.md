# Arcanum Cube 雷エフェクト — 仕様

[English](SPECS.md) · [README](../README.ja.md)

## 使い方

キューブ表面の微放電、回転確定時の放電、6面が揃ったときの約3秒間の放電を追加する外観プラグインです。音は出ません。Three.js WebGPU が利用できる場合は放電形状の揺らぎをGPUで計算し、WebGLではCPUで計算します。

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { lightningEffect } from '@arcanumcube/plugin-effect-lightning';

const cube = new ArcanumCube({ renderer: threeRenderer(), container, plugins: [lightningEffect()] });
await cube.init();

const customLightning = lightningEffect({
    palette: { outerGlowColor: 0x526dff },
    ambient: { count: [1, 2], lifetimeMs: [60, 120] },
    twist: { durationMs: 180 },
    solved: { durationMs: 4000, decayStartMs: 1000 },
});
// カスタマイズした設定は plugins: [customLightning] で登録します。
```

## オプション

各項目は省略できます。各演出の `palette` で共通色を個別に上書きできます。色はRGB整数、時間はミリ秒、幅・長さ・表面からの距離はピース1辺を約1とするモデル座標です。

| 項目       | 設定と既定値                                                                                                                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `palette`  | 白芯 `coreColor` (0xffffff)、内側光 `innerGlowColor` (0xc7e8ff)、外側光 `outerGlowColor` (0x398aff)                                                                                                                                               |
| `ambient`  | 本数 `count` ([1, 4])、寿命 `lifetimeMs` ([45, 110])、放電間隔 `gapMs` ([65, 190])、強度 `intensity` (0.48)、長さ `length` ([0.35, 1.25])、表面からの距離 `surfaceOffset` (0.013)                                                                 |
| `twist`    | 本数 `count` ([4, 8])、演出時間 `durationMs` (150)、最大強度の持続時間 `peakMs` (30)、強度 `intensity` (0.95)、長さ `length` ([0.9, 2.2])、表面からの距離 `surfaceOffset` (0.019)                                                                 |
| `solved`   | 本数 `count` (8)、全体時間 `durationMs` (3000)、閃光の長さ `flashMs` (120)、減衰開始 `decayStartMs` (850)、放電の強度 `intensity` (0.9)、閃光の強度 `flashIntensity` (1)、放電の長さ `length` ([1.0, 2.6])、表面からの距離 `surfaceOffset` (0.02) |
| `geometry` | 芯幅 `coreWidth` (0.014)、光の幅 `glowWidth` (0.085)、折れ幅係数 `roughness` (0.19)、枝数 `branches` (2)、枝の長さ `branchLength` (幹の長さの0.28倍)、分割数 `segments` (16)、揺らぎの更新間隔 `noiseIntervalMs` (38)                             |
| `seed`     | 32ビット符号なし整数のシード (0x4c47544e)                                                                                                                                                                                                         |

描画は枝を含めて最大24本です。強度は0〜1で、`intensity: 0` で該当する放電を無効化できます。完成時の閃光は `solved.flashIntensity: 0` で無効化できます。完成演出の時間は `flashMs <= decayStartMs <= durationMs` を満たす必要があります。デモでは **Lightning** チェックボックスで既定の演出を切り替えられます。

通常帯電の間隔にばらつきを出すには `ambient.gapMs` の範囲を広げます。発生頻度をさらに下げるなら `[100, 300]` などに設定します。待ち時間はスロットごと、放電ごとに範囲から選ばれます。`ambient.count` は同時に使うスロット数です。

表面放電はステッカーの継ぎ目を斜めにまたいだり、キューブの縁を回り込んだりします。各演出の `length` は、放電先を選ぶときに面に沿った経路が届く距離です。

`ambient.reseedMs` の既定値は420ms、`solved.flashCount` は3回、`solved.pulseMs` は85msです。

## ネイティブ WebGPU

Three.js を使わない場合は、以下のサブパスから読み込みます。CPU で放電経路と分岐を計算し、WebGPU で芯と光を加算描画します。

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { lightningEffect } from '@arcanumcube/plugin-effect-lightning/webgpu';

const canvas = document.querySelector<HTMLCanvasElement>('#cube')!;
const cube = new ArcanumCube({ renderer: webgpuRenderer({ canvas }), plugins: [lightningEffect()] });
await cube.init();
```
