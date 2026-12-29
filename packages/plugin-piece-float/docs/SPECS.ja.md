# Arcanum Cube Float プラグイン — 仕様

[English](SPECS.md) · [README](../README.ja.md)

`floatPieces(options?)` は種別 `animation`、ID `float`、プラグイン API バージョン 1 を登録します。ピース ID `id` と時刻 `timeMs` から、ローカル Y 方向の変位 `amplitude * sin(2π * timeMs / periodMs + id * phaseOffset)` を返します。時計は表示ホストから受け取り、盤面や履歴は更新しません。

| オプション    | 既定値 | 条件                                     |
| ------------- | -----: | ---------------------------------------- |
| `amplitude`   |  0.032 | 表示座標の振幅。有限な非負数             |
| `periodMs`    |   640π | ミリ秒の周期。有限な正数                 |
| `phaseOffset` |    0.4 | ピース ID ごとの位相差。ラジアンの有限値 |

不正な設定には `RangeError` を返します。

ESM を提供し、表示ホスト ^0.2.0 をピア依存に宣言します。実行時の import はありません。ブラウザー用 ESM は `esm/index.min.js`、スクリプトタグ用 UMD は `index.umd.min.js` です。UMD では `ARCANUMCUBE.floatPieces` を公開します。

## 使い方

```sh
npm install @arcanumcube/plugin-piece-float
```

`floatPieces` を import し、`capabilities` に `'animation'` を含むレンダラーを使うキューブに `plugins: [floatPieces()]` を指定します。振幅や周期を変えるには、プリセットの代わりに `floatPieces({ amplitude: 0.05, periodMs: 1800 })` を登録します。

`plugins` に登録する `kind: "animation"`、`target: "piece"` のプラグインです。

本体はピース用のフックを `continuous: true` として扱います。浮遊は待機中も更新されます。外部クロックでは毎フレーム `cube.update(timeMs)` を呼んでください。`supportsAnimation` は回転やリセットの補間を制御します。
