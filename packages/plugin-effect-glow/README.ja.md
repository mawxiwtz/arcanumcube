# Arcanum Cube 実験用 Glow

[English](README.md) · [仕様書](docs/SPECS.ja.md)

ステッカーを発光させ、完成時に光を脈動させます。

## インストール

```sh
npm install @arcanumcube/plugin-effect-glow @arcanumcube/arcanumcube three
```

TypeScript を使う場合は Three.js の型定義もインストールしてください。

```sh
npm install -D @types/three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { glowEffect } from '@arcanumcube/plugin-effect-glow';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, plugins: [glowEffect()] });
await cube.init();
```
