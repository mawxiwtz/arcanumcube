# Arcanum Cube Real テーマ — 仕様

[English](SPECS.md) · [README](../README.ja.md)

## 使い方

センター、エッジ、コーナー、中心軸、ステッカーのメッシュをパラメトリックに生成するテーマです。WebGL と WebGPU で利用でき、テーマ固有のアニメーションはありません。

Real は共通の形状生成関数で各ピースの外殻と内向きの突起を1つのメッシュに結合します。中心軸も直交する3本の回転体を結合して作ります。

```ts
import { webgpuRenderer } from '@arcanumcube/arcanumcube/webgpu';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { realTheme } from '@arcanumcube/theme-real';

const cube = new ArcanumCube({ renderer: webgpuRenderer(), container, theme: realTheme() });
await cube.init();
```

ボディとステッカーの両方に環境反射を加えるには、`realTheme({ skin: { body: { envMapUrl }, sticker: { envMapUrl } } })` でsRGBの正距円筒画像のURLを指定します。省略した場合は環境マップを設定しません。

ボディと中心軸は `0x20242b`、ステッカーは U・F・R・D・B・L 順に `0xf5f5ee`、`0x20ab60`、`0xe63842`、`0xffd849`、`0x387cf5`、`0xff882f` を使います。色はスキンプラグインで変更できます。

`realTheme({ geometry })` では、ボディのサイズとベベル半径、およびステッカーのサイズ、厚み、ベベル半径、角丸半径を指定できます。指定した共通寸法には Real テーマ固有の縮尺が適用されます。厚みを `0` にすると平面のステッカーになります。ステッカーの表裏に面が残るよう、ベベル半径はステッカーサイズの半分未満にしてください。

`realTheme()` では `layout.pieceSpacing` と、スキンの色・粗さ・金属度・不透明度・環境反射の強さも指定できます。
