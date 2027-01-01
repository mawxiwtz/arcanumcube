import { DataTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';
import type { Texture } from 'three';

import { engravingData } from './engraving.js';
const size = 256;
function texture(data: Uint8Array, resolution = size) {
    const result = new DataTexture(data, resolution, resolution);
    result.magFilter = LinearFilter;
    result.minFilter = LinearMipmapLinearFilter;
    result.generateMipmaps = true;
    result.needsUpdate = true;
    return result;
}

export function engraving(index?: number) {
    const { bump, mask } = engravingData(index);
    return { bump: texture(bump.pixels, bump.size), mask: texture(mask.pixels, mask.size) };
}
export function heightPixels(map: Texture, resolution = size) {
    if (map instanceof DataTexture && map.image.data instanceof Uint8Array) {
        return { size: map.image.width, pixels: map.image.data };
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = resolution;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Could not read Artifact engraving texture');
    // Match the UV orientation used by Three.js for a loaded image.
    if (map.flipY) {
        context.translate(0, resolution);
        context.scale(1, -1);
    }
    context.drawImage(map.image as HTMLImageElement, 0, 0, resolution, resolution);
    return { size: resolution, pixels: context.getImageData(0, 0, resolution, resolution).data };
}

export function platingShading(bump: Texture, strength: number) {
    const { size: resolution, pixels: height } = heightPixels(bump);
    const data = new Uint8Array(resolution * resolution * 4);
    for (let i = 0; i < data.length; i += 4) {
        // Darken the bottom under the shoulders while preserving the palette tint.
        const light = 255 - (255 - height[i]) * Math.min(0.55, strength * 12);
        data.set([light, light, light, 255], i);
    }
    return texture(data, resolution);
}
