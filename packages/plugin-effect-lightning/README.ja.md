# Arcanum Cube 雷エフェクト

[English](README.md) · [仕様書](docs/SPECS.ja.md)

ステッカーの表面を走る放電と、完成時の発光を追加します。

## インストール

```sh
npm install @arcanumcube/plugin-effect-lightning @arcanumcube/arcanumcube three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { lightningEffect } from '@arcanumcube/plugin-effect-lightning';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, plugins: [lightningEffect()] });
await cube.init();
```
