# The Earth

[English](README.md) · [仕様](docs/SPECS.ja.md)

雪山、ジャングル、火山、砂漠、海、峡谷を6面に乗せた小さな地球です。面を回して景色をつなぐと、ラクダや鯨が隣のピースへ移動します。

```sh
npm install @arcanumcube/theme-earth @arcanumcube/arcanumcube three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { earthTheme } from '@arcanumcube/theme-earth';

const container = document.querySelector<HTMLElement>('#cube')!;
const cube = new ArcanumCube({ container, theme: earthTheme() });
await cube.init();
```
