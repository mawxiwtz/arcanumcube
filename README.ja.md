# Arcanum Cube

[English](README.md) · [仕様書](docs/SPECS.ja.md) · [プラグイン開発](docs/README.plugins.ja.md)

ブラウザーで3×3×3のキューブを回し、カメラで実物の配色を読み取り、解く手順を再生できます。WebGPUとWebGLの切り替えや、材質とエフェクトの組み合わせも楽しめます。

[Demo](https://mawxiwtz.github.io/arcanumcube/)

## デモを実行

```sh
npm ci
npm run dev
```

Vite が表示する URL を開き、面をドラッグして回します。**Scramble** と **Solve** で解法を試せます。

## パッケージの選び方

- [core](packages/core/README.ja.md) は盤面や回転規則を扱います。
- [arcanumcube](packages/arcanumcube/README.ja.md) は描画、回転アニメーション、テーマを提供します。
- [control](packages/control/README.ja.md) を追加するとマウス、ペン、タッチで層を回せます。デモでは背景の回転とズームに CelestiaControls を使います。

独自レンダラーで時間をかけて回転やリセットを描画する場合は、[プラグイン開発ガイド](docs/README.plugins.ja.md#描画のタイミング) の `supportsAnimation` を参照してください。

## インストール

```sh
npm install @arcanumcube/arcanumcube @arcanumcube/control three
npm install -D @types/three
```

```html
<style>
    #cube canvas {
        display: block;
        width: 100%;
        height: 100%;
    }
</style>
<div id="cube" style="width: 360px; height: 360px"></div>
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { CubeControls } from '@arcanumcube/control';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container });
await cube.init();
await cube.twist('R', { durationMs: 300 });
const controls = new CubeControls(cube);
```

表示と自動回転だけの場合は [control](packages/control/README.ja.md) を省略できます。破棄時は `controls.dispose()`、`cube.dispose()` の順に呼びます。

[CDN から使う場合の UMD・ESM の例](packages/arcanumcube/README.ja.md#cdn-での利用)
