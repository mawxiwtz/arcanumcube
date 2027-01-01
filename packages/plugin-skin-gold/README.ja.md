# Arcanum Cube ゴールドスキン

[English](README.md) · [仕様書](docs/SPECS.ja.md)

ピースのボディをメタリックな金色にします。

## インストール

```sh
npm install @arcanumcube/plugin-skin-gold @arcanumcube/arcanumcube three
```

```ts
import { threeRenderer } from '@arcanumcube/arcanumcube/three';
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { goldSkin } from '@arcanumcube/plugin-skin-gold';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ renderer: threeRenderer(), container, plugins: [goldSkin()] });
await cube.init();
```
