# Arcanum Cube Reset Explosion — 仕様

[English](SPECS.md) · [README](../README.ja.md)

## 使い方

`new ArcanumCube({ renderer, plugins: [resetExplosion()] })` で指定します。`resetExplosion` は `@arcanumcube/plugin-reset-explosion` から読み込みます。

- `durationMs` は合計時間です。省略時は2,000msを使用し、0なら即時リセットします。
- `distance` はピースごとに選ぶ追加距離の範囲です。既定は `[4, 5]` です。
- `easing` は共通の関数か、`explode`・`rotate`・`contract` ごとの関数を指定します。既定では拡散と収縮に EaseInOutExpo、回転に EaseInOutQuart を使います。

合計時間は拡散・回転・収縮に6:9:7で割り当てます。中心軸は原点に留まり、回転段階で初期の向きに戻ります。

`kind: "animation"`、`target: "reset"` です。今回だけ演出を省略する場合は `cube.reset({ durationMs: 0 })` を呼びます。

演出には `supportsAnimation: true` のレンダラーとクロックが必要です。いずれかがない場合は準備を省略して盤面と履歴を即時リセットします。外部クロックでは `reset()` の完了まで毎フレーム `cube.update(timeMs)` を呼びます。
