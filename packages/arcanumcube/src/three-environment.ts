import {
    DataTexture,
    DataUtils,
    HalfFloatType,
    LinearFilter,
    RGBAFormat,
    EquirectangularReflectionMapping,
    SRGBColorSpace,
    TextureLoader,
} from 'three';
import type { Texture } from 'three';

/* Built-in HDR studio lighting for body and sticker envMapUrl. */
import { reflectionEnvironmentUrl } from './view.js';
export { reflectionEnvironmentUrl };

function reflectionEnvironment() {
    const width = 128;
    const height = 64;
    const data = new Uint16Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const u = (x + 0.5) / width;
            const v = (y + 0.5) / height;
            const studio =
                0.12 +
                3.0 * Math.exp(-(((u - 0.23) / 0.035) ** 2) - ((v - 0.64) / 0.26) ** 2) +
                1.5 * Math.exp(-(((u - 0.68) / 0.17) ** 2) - ((v - 0.79) / 0.045) ** 2);
            const offset = (y * width + x) * 4;
            data.set([studio * 0.93, studio * 0.97, studio, 1].map(DataUtils.toHalfFloat), offset);
        }
    }
    const environment = new DataTexture(data, width, height, RGBAFormat, HalfFloatType);
    environment.magFilter = environment.minFilter = LinearFilter;
    environment.mapping = EquirectangularReflectionMapping;
    environment.needsUpdate = true;
    return environment;
}

export interface SurfaceEnvironment {
    readonly body: Texture | null;
    readonly sticker: Texture | null;
    dispose(): void;
}

export async function loadSurfaceEnvironment(
    signal: AbortSignal,
    bodyUrl?: string,
    stickerUrl?: string,
): Promise<SurfaceEnvironment> {
    signal.throwIfAborted();
    const textures = new Map<string, Texture>();
    const urls = new Set([bodyUrl, stickerUrl].filter((url): url is string => Boolean(url)));
    const loader = new TextureLoader();
    const results = await Promise.allSettled(
        [...urls].map(async (url) => {
            if (url === reflectionEnvironmentUrl) {
                textures.set(url, reflectionEnvironment());
                return;
            }
            const texture = await loader.loadAsync(url);
            texture.mapping = EquirectangularReflectionMapping;
            texture.colorSpace = SRGBColorSpace;
            textures.set(url, texture);
        }),
    );
    function dispose() {
        for (const texture of textures.values()) texture.dispose();
        textures.clear();
    }
    const failure = results.find((result) => result.status === 'rejected');
    if (signal.aborted || failure) {
        dispose();
        signal.throwIfAborted();
        if (failure) throw failure.reason;
    }
    return {
        body: (bodyUrl && textures.get(bodyUrl)) || null,
        sticker: (stickerUrl && textures.get(stickerUrl)) || null,
        dispose,
    };
}
