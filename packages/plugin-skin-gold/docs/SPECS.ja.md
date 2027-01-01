# Arcanum Cube ゴールドスキン — 仕様

[English](SPECS.md) · [README](../README.ja.md)

`goldSkin(options?)` はID `gold`、APIバージョン1のスキンプラグインです。ボディ色は `0xffc86b`、金属度は `0.92`、粗さは `0.24` です。`envMapUrl` でsRGBの正距円筒画像を指定できます。`envMapIntensity` の既定値は `1.15` で、有限の非負値を受け付けます。画像の読み込みと解放はモデルが行います。Pastelの後にGoldを登録すると、金色のボディとパステル色のスティッカーを組み合わせられます。

## 使い方

ピースのボディをメタリックな金色にします。スティッカーには選択中のテーマやスキンの配色が適用されます。反射にはsRGBの正距円筒画像を指定できます。デモの **Gold** はRealテーマと同じカフェの環境画像を使います。

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { goldSkin } from '@arcanumcube/plugin-skin-gold';

const cube = new ArcanumCube({
    renderer: threeRenderer(),
    container,
    plugins: [goldSkin({ skin: { body: { envMapUrl: '/textures/studio.png' } } })],
});
await cube.init();
```

反射の強さは `skin.body.envMapIntensity` で調整できます。既定値は `1.15` です。

本体の金色は `skin.bodyColor`、金属度と粗さは `skin.body.metalness` と `skin.body.roughness` で変更できます。
