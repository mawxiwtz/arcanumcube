# Fabric

[日本語](README.ja.md) · [Options](docs/SPECS.md)

Ivory cushions with thick fabric patches sewn on with brown thread. Press to dent the cloth. Try `?theme=fabric` in the demo.

```sh
npm install @arcanumcube/theme-fabric @arcanumcube/arcanumcube three
```

```ts
import { ArcanumCube } from '@arcanumcube/arcanumcube';
import { fabricTheme } from '@arcanumcube/theme-fabric';

const cube = new ArcanumCube({
    container: document.querySelector<HTMLElement>('#cube')!,
    theme: fabricTheme(),
});
await cube.init();
```
