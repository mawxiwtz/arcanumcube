# Arcanum Cube Core

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Browser and Node.js cube state with zero runtime dependencies.

## Install

```sh
npm install @arcanumcube/core
```

```ts
import { ArcanumCubeCore } from '@arcanumcube/core';

const cube = new ArcanumCubeCore();
cube.twist('R');
console.log(cube.getStickerColors());
```
