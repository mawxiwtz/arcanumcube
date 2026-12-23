import { ArcanumCubeCore, FACES } from '@arcanumcube/core';
import type { Color } from '@arcanumcube/core';
import type { Point, Quad, RGB } from '../src/scan-vision.js';

export function scannedScramble(): Color[] {
    const cube = new ArcanumCubeCore();
    cube.twist(['F', 'U', 'R', 'D', 'B', 'L', 'F', 'U', 'F']);
    return cube.getStickerColors();
}

const rgb: RGB[] = [
    [235, 235, 235],
    [24, 150, 66],
    [205, 34, 42],
    [237, 213, 34],
    [28, 79, 193],
    [238, 115, 24],
];

const normal = {
    U: [0, 1, 0],
    F: [0, 0, 1],
    R: [1, 0, 0],
    D: [0, -1, 0],
    B: [0, 0, -1],
    L: [-1, 0, 0],
};
const tangent = {
    U: [
        [1, 0, 0],
        [0, 0, 1],
    ],
    F: [
        [1, 0, 0],
        [0, -1, 0],
    ],
    R: [
        [0, 0, -1],
        [0, -1, 0],
    ],
    D: [
        [1, 0, 0],
        [0, 0, -1],
    ],
    B: [
        [-1, 0, 0],
        [0, -1, 0],
    ],
    L: [
        [0, 0, 1],
        [0, -1, 0],
    ],
};
export function renderScanFrame(yaw: number, pitch: number, stickers: readonly Color[]) {
    const width = 300,
        height = 240;
    const rgba = new Uint8ClampedArray(width * height * 4).fill(24);
    for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
    const rotate = ([x, y, z]: readonly number[]) => {
        const u = x * Math.cos(yaw) + z * Math.sin(yaw);
        const w = -x * Math.sin(yaw) + z * Math.cos(yaw);
        return [u, y * Math.cos(pitch) - w * Math.sin(pitch), y * Math.sin(pitch) + w * Math.cos(pitch)];
    };
    const project = (point: readonly number[]): Point => {
        const [x, y, z] = rotate(point);
        return [150 + (285 * x) / (5 - z), 120 - (285 * y) / (5 - z)];
    };
    function draw(polygon: Quad, color: RGB) {
        const xs = polygon.map((p) => p[0]);
        const ys = polygon.map((p) => p[1]);
        const left = Math.max(0, Math.floor(Math.min(...xs)));
        const right = Math.min(width, Math.ceil(Math.max(...xs)));
        const top = Math.max(0, Math.floor(Math.min(...ys)));
        const bottom = Math.min(height, Math.ceil(Math.max(...ys)));
        for (let y = top; y < bottom; y++) {
            for (let x = left; x < right; x++) {
                const signs = polygon.map(([a, b], i) => {
                    const [c, d] = polygon[(i + 1) % 4];
                    return (c - a) * (y - b) - (d - b) * (x - a);
                });
                if (signs.every((n) => n >= 0) || signs.every((n) => n <= 0)) rgba.set(color, (y * width + x) * 4);
            }
        }
    }
    for (const face of FACES) {
        const n = normal[face];
        if (rotate(n)[2] <= 0.2) continue;
        const [right, down] = tangent[face];
        const point = (u: number, v: number) => project(n.map((value, k) => value + right[k] * u + down[k] * v));
        for (let i = 0; i < 9; i++) {
            const x = -1 + ((i % 3) * 2) / 3;
            const y = -1 + (Math.floor(i / 3) * 2) / 3;
            const left = x + 0.055,
                top = y + 0.055,
                r = x + 0.61,
                b = y + 0.61;
            draw(
                [point(left, top), point(r, top), point(r, b), point(left, b)],
                rgb[stickers[FACES.indexOf(face) * 9 + i]],
            );
        }
    }
    return { rgba, width, height };
}
