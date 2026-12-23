# Arcanum Cube Pastel スキン — 仕様

[English](SPECS.md) · [README](../README.ja.md)

`pastelSkin()` は種別 `skin`、ID `pastel`、プラグイン API バージョン 1 を登録します。`create()` を呼ぶたびに独立した配色データを返します。コアの色 ID 順で、スティッカーの配色だけを指定します。

| 色 ID | 0 (U)     | 1 (F)     | 2 (R)     | 3 (D)     | 4 (B)     | 5 (L)     |
| ----- | --------- | --------- | --------- | --------- | --------- | --------- |
| RGB   | `#FFF5E2` | `#8CE8BB` | `#FD9B9D` | `#FFDF94` | `#83C7FF` | `#FFB986` |

マテリアルはレンダラーが生成します。ESM を提供し、表示ホスト ^0.1.0 をピア依存に宣言します。実行時の import はありません。ブラウザー用 ESM は `esm/index.min.js`、スクリプトタグ用 UMD は `index.umd.min.js` です。UMD では `ARCANUMCUBE.pastelSkin` を公開します。

## 使い方

```sh
npm install @arcanumcube/plugin-skin-pastel
```

`pastelSkin` を import し、`plugins: [pastelSkin()]` を指定します。スティッカーの配色だけを変更します。WebGL・WebGPU のどちらでも使用できます。

`pastelSkin()` に `skin.stickerColors` を渡すと、U・F・R・D・B・L 順の6色を変更できます。
