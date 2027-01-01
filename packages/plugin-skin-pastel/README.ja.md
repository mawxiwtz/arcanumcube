# Arcanum Cube Pastel スキン

[English](README.md) · [仕様書](docs/SPECS.ja.md)

ステッカーをパステルカラーに変更します。

## インストール

```sh
npm install @arcanumcube/plugin-skin-pastel @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { pastelSkin } from '@arcanumcube/plugin-skin-pastel';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, plugins: [pastelSkin()] });
await cube.init();
```
