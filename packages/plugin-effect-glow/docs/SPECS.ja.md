# Arcanum Cube 実験用 Glow — 仕様

[English](SPECS.md) · [README](../README.ja.md)

## 使い方

`glowEffect()` をキューブの `plugins` に渡します。スティッカーが適用中のスキンの色で発光し、全面が揃うと発光の強弱が徐々に減衰します。アニメーション付き Reset では、軸を描画するテーマの中心軸も発光します。

`stickerIntensity` の既定値は0.07、`axisIntensity` は3、`axisColor` は白です。強度を0にすると該当箇所の発光をオフにできます。独自の描画ループで光のにじみを表示する場合は `createGlowPipeline()` を追加します。デモでは **Glow** で両方を切り替えられます。

レンダラーの初期化後に `await createGlowPipeline(renderer, scene, camera)` を実行します。サイズ変更時は `setSize(width, height, pixelRatio)`、キューブ更新後は `render()`、レンダラー破棄前は `dispose()` を呼びます。WebGL と WebGPU に対応し、Real と Gelatinous Cube は軸も発光します。
