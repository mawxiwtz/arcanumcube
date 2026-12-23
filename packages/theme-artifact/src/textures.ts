import { DataTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';
import type { Texture } from 'three';

type Path = readonly (readonly [number, number])[];

const border: Path = [
    [0.09, 0.23],
    [0.09, 0.12],
    [0.12, 0.09],
    [0.29, 0.09],
    [0.33, 0.13],
    [0.67, 0.13],
    [0.71, 0.09],
    [0.88, 0.09],
    [0.91, 0.12],
    [0.91, 0.23],
];
const corner: Path = [
    [0.14, 0.27],
    [0.14, 0.16],
    [0.17, 0.14],
    [0.25, 0.14],
    [0.28, 0.17],
    [0.28, 0.2],
    [0.22, 0.2],
    [0.22, 0.18],
];
const innerBand: Path = [
    [0.19, 0.29],
    [0.19, 0.22],
    [0.23, 0.25],
    [0.32, 0.25],
    [0.38, 0.19],
    [0.62, 0.19],
    [0.68, 0.25],
    [0.77, 0.25],
    [0.81, 0.22],
    [0.81, 0.29],
];

function borderPaths(): Path[] {
    const paths: Path[] = [];
    const diamond: Path = [
        [0.5, 0.153],
        [0.53, 0.17],
        [0.5, 0.186],
        [0.47, 0.17],
        [0.5, 0.153],
    ];
    const ticks: Path[] = [0.4, 0.43, 0.57, 0.6].map((x) => [
        [x, 0.132],
        [x + 0.008, 0.168],
    ]);
    const knot: Path = [
        [0.105, 0.3],
        [0.14, 0.28],
        [0.17, 0.31],
        [0.14, 0.34],
        [0.105, 0.3],
    ];
    for (let rotation = 0; rotation < 4; rotation++) {
        for (const path of [border, corner, innerBand, diamond, knot, ...ticks]) {
            paths.push(
                path.map(([x, y]) => {
                    for (let i = 0; i < rotation; i++) [x, y] = [1 - y, x];
                    return [x, y];
                }),
            );
        }
    }
    return paths;
}

const runes: readonly (readonly Path[])[] = [
    [
        [
            [0.36, 0.72],
            [0.36, 0.28],
        ],
        [
            [0.36, 0.32],
            [0.66, 0.43],
            [0.42, 0.49],
        ],
        [
            [0.36, 0.49],
            [0.61, 0.58],
        ],
    ],
    [
        [
            [0.34, 0.69],
            [0.34, 0.35],
            [0.48, 0.48],
            [0.66, 0.31],
            [0.66, 0.66],
        ],
        [
            [0.48, 0.48],
            [0.48, 0.69],
        ],
    ],
    [
        [
            [0.35, 0.71],
            [0.35, 0.29],
            [0.64, 0.41],
            [0.35, 0.51],
            [0.63, 0.72],
        ],
    ],
    [
        [
            [0.32, 0.34],
            [0.44, 0.71],
            [0.55, 0.42],
            [0.67, 0.68],
            [0.69, 0.31],
        ],
    ],
    [
        [
            [0.31, 0.64],
            [0.68, 0.34],
        ],
        [
            [0.34, 0.32],
            [0.65, 0.69],
        ],
        [
            [0.5, 0.28],
            [0.5, 0.73],
        ],
    ],
    [
        [
            [0.5, 0.29],
            [0.68, 0.47],
            [0.5, 0.62],
            [0.32, 0.47],
            [0.5, 0.29],
        ],
        [
            [0.32, 0.72],
            [0.5, 0.55],
            [0.68, 0.72],
        ],
    ],
];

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
    const resolution = index === undefined ? size : 512;
    const paths = index === undefined ? borderPaths() : runes[index];
    const radius = index === undefined ? 0.006 : 0.024;
    const wallWidth = index === undefined ? 0.011 : 0.018;
    const segments = paths.flatMap((path) =>
        path.slice(1).map(([x, y], i) => {
            const [x0, y0] = path[i];
            const dx = x - x0;
            const dy = y - y0;
            return { x0, y0, dx, dy, lengthSq: dx * dx + dy * dy };
        }),
    );
    const mask = new Uint8Array(resolution * resolution * 4);
    const height = new Uint8Array(mask.length);
    for (let i = 0; i < resolution * resolution; i++) {
        const x = ((i % resolution) + 0.5) / resolution;
        const y = 1 - (Math.floor(i / resolution) + 0.5) / resolution;
        let distance = Infinity;
        for (const { x0, y0, dx, dy, lengthSq } of segments) {
            const u = x - x0;
            const v = y - y0;
            const t = Math.max(0, Math.min(1, (u * dx + v * dy) / lengthSq));
            distance = Math.min(distance, (u - t * dx) ** 2 + (v - t * dy) ** 2);
        }
        const d = Math.sqrt(distance);
        const coverage = Math.max(0, Math.min(1, (radius - d) * resolution + 0.5));
        const wall = Math.max(0, Math.min(1, (d - radius * 0.36) / wallWidth));
        const groove = wall * wall * (3 - 2 * wall);
        mask.fill(Math.round(255 * coverage), i * 4, i * 4 + 3);
        height.fill(Math.round(255 * groove ** 2), i * 4, i * 4 + 3);
        mask[i * 4 + 3] = height[i * 4 + 3] = 255;
    }
    return { bump: texture(height, resolution), mask: texture(mask, resolution) };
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
