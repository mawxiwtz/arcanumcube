# Simple Scanner — Specifications

[日本語](SPECS.ja.md) · [README](../README.md)

Use `scan({ source, signal, onProgress })` for a playing video or a sync/async iterable of RGBA frames. The app starts and stops the camera. Video uses WebGPU with CPU fallback unless `backend: "cpu"` is selected. Raw frames run on CPU without a DOM. The result is 54 validated IDs in U F R D B L order. An exhausted stream without a solution rejects.

```ts
import { scan, createScanSession } from '@arcanumcube/plugin-scanner-simple';

const colors = await scan({ source: video, signal });
const session = createScanSession();
try {
    const snapshot = await session.process(imageData);
    console.log(snapshot.confirmed);
} finally {
    session.dispose();
}
```

Feed one `ImageData` or `{ data: Uint8ClampedArray, width, height }` at a time. Use `subscribe`, `getSnapshot`, `reset` and `dispose` for tracking. For video use `start(video)` and `stop()`. The optional `/view` entry exports `drawScanOverlay`, `mountStickerNet` and `SCAN_PALETTE`. `faceColors` selects the palette. Set `debug` to inspect conflicts and hue ranges.
