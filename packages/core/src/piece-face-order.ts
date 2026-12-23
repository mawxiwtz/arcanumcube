import type { Face, Vector } from './index.js';

export function faceOrder(position: Vector, corner: boolean): Face[] {
    const [x, y, z] = position;
    const vertical = y === 1 ? 'U' : 'D';
    const horizontal = x === 1 ? 'R' : 'L';
    const depth = z === 1 ? 'F' : 'B';
    if (corner) return x * y * z === 1 ? [vertical, horizontal, depth] : [vertical, depth, horizontal];
    if (y === 0) return [depth, horizontal];
    return [vertical, x === 0 ? depth : horizontal];
}
