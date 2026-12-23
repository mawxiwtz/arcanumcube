# ファブリックの設定

[English](SPECS.md) · [使い方](../README.ja.md)

四角く硬めのピースにする例です。形と押し心地は別々に調整できます。

```ts
fabricTheme({ puffiness: 0.1, softness: 0.2, stitchColor: 0x75452a, skin: { bodyColor: 0xede8de } });
```

数値は色と時間を除いて 0〜1 です。

| オプション      | 既定値   | 効果                                                         |
| --------------- | -------- | ------------------------------------------------------------ |
| puffiness       | 0.65     | 0 で面が平らになり、1 で面の膨らみと角の丸みが最大になります |
| softness        | 0.5      | 大きいほど深く広くへこみます                                 |
| skin.bodyColor  | 0xede8de | 布地の RGB 色です。白面のパッチは独立しています              |
| recoveryMs      | 450      | 離してから復元するまでのミリ秒数です。0 なら即座に戻ります   |
| weaveStrength   | 0.85     | 平織りの凹凸と白・茶の繊維の強さ                             |
| stitching       | true     | 各パッチの周囲に縫い糸を表示します                           |
| stitchColor     | 0x693919 | 縫い糸の RGB 色                                              |
| wrinkleStrength | 0.4      | 押した周囲のシワの強さ                                       |

共通の `layout` と `skin` に対応します。`geometry.body.size` と `geometry.body.bevelRadius` で本体寸法と丸みを指定できます。明示した半径は角の自動調整に優先します。パッチの寸法は `geometry.sticker` の `size`、`thickness`、`cornerRadius`、`bevelRadius` で指定します。幅の既定値は本体の一辺の 80%、厚みは 3.8% です。ピースの中心間隔は `layout.pieceSpacing` で指定でき、既定値は 1.00 です。

本体の各面とパッチは、それぞれ異なる位置と角度で布を切り出します。模様はピースの回転や押し込みに追従し、再初期化しても同じ配置になります。
