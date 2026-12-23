# The Earth

[日本語](README.ja.md) · [Specifications](docs/SPECS.md)

Turn six miniature landscapes into a living planet. Join the dunes or the ocean and watch a camel or whale cross from one piece to the next.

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
