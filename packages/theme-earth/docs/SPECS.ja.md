# The Earth

[English](SPECS.md) · [使い方](../README.ja.md)

`earthTheme(options?: EarthThemeOptions)` は Three.js とネイティブ WebGPU に対応するテーマ `earth` を返します。両版で景観とアニメーションを共有します。全モデルをローカルで生成します。デモでは `?theme=earth` で選択できます。

## 地形と操作

U は雪山と降雪、雪原を歩く2匹のイエティ、F は熱帯林とインコ、R は噴煙と溶岩の流れる火山とレッドドラゴン1頭、D は砂丘とピラミッドと遺跡と2頭のラクダ、B は波と島とカモメと帆船と不定期に潮を吹く鯨、L は峡谷と川、ワシとプロペラ機です。ドラゴンは火山の上を水平に飛び、不定期に滞空して上体を起こし、息を吸い込みます。地面へ顔を突き出して約2秒間火を吐き、姿勢を戻して飛行を再開します。鯨は潮を吹いている間とその前後0.5秒ずつ静止します。各面は共通の高さ関数から9枚の地形を生成し、切断面は地形の輪郭に沿って面の色で塞ぎます。各ステッカーの外向きがその地形の上方向です。

Twist の判定には54枚の平面だけを使います。回転中も地形の高さを保ちます。移動物は1枚のステッカーに属し、端からはみ出すことがあります。現在同じ方向を向き、元の色が同じで、辺を共有するステッカーにだけ移動します。回転・リセット・センター補正中は移動先を切り替えません。陸上と海上では簡易的な障害物判定を使うため、一部で重なりが生じます。

6面がそれぞれ単色になると、センターの地形が浮き上がり、コーナーに向きを揃えて着地します。論理上の向きや操作履歴は変化しません。次の回転が始まると補正は即時完了します。回転中はマントルが明るくなります。中心のマグマはゆっくり脈動し、リセットのアニメーション中に強く発光します。

## オプション

すべて省略可能です。本体サイズとピース間隔を除き、長さは本体1個の幅を1とします。

- `quality` は `low`、`medium`（既定）、`high` の順に各タイルの一辺を8、16、32分割します。火山は最低16分割です。`seed` は整数で既定値は12345です。
- `geometry.body.size` の既定値は1、`layout.pieceSpacing` は本体サイズの1.01倍です。`skin.bodyColor` で地殻の色、`skin.stickerColors` で地形の色味を調整します。
- `terrain.heightScale` の既定値は1で、下記6種類の起伏の設定に一括で掛けます。
- `objects` 内の `scale`、`treeScale`、`birdScale`、`airplaneScale`、`dragonScale`、`shipScale`、`whaleScale`、`camelScale`、`ruinsScale`、`rockScale` の既定値は1です。`objects.yetiScale` の既定値は0.5、`objects.flightHeight` の既定値は0.54です。
- `animation` 内の `enabled`、`weather`、`animals`、`water`、`lava`、`core`、`wind` は既定ですべて有効です。`animation.speed` の既定値は1です。無効化または速度0で動きを止め、センターは即時補正します。`animation.centerCorrectionMs` は速度とは独立した補正時間で、既定値は500ミリ秒です。0で即時補正になります。

```ts
import { earthTheme } from '@arcanumcube/theme-earth';

const theme = earthTheme({
    terrain: {
        heightScale: 1,
        snow: { mountainHeight: 0.44 },
        forest: { groundHeight: 0.13 },
        volcano: { mountainHeight: 0.44 },
        desert: { duneHeight: 0.15 },
        ocean: { waveHeight: 0.018 },
        canyon: { plateauHeight: 0.29 },
    },
});
```
