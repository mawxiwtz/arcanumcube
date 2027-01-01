import { Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { toThreeGeometry } from '@arcanumcube/arcanumcube/three';
import { createBodyMesh, createStickerMesh } from './geometry.js';
import { latticeIndex } from './lattice.js';
export function createBodyGeometry(...args: Parameters<typeof createBodyMesh>) {
    return toThreeGeometry(createBodyMesh(...args));
}
export function createStickerGeometry(...args: Parameters<typeof createStickerMesh>) {
    return toThreeGeometry(createStickerMesh(...args));
}

export function placeStickerGeometry(geometry: BufferGeometry, normal: Vector3, halfSize: number, thickness: number) {
    const surface = halfSize + 0.006 + thickness / 2;
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), normal));
    return geometry.translate(normal.x * surface, normal.y * surface, normal.z * surface);
}

export function bindLattice(
    geometry: BufferGeometry,
    resolution: number,
    slot: number,
    halfSize: number,
): BufferGeometry {
    const position = geometry.attributes.position;
    const grid = new Float32Array(position.count * 4);
    const value = (component: number) =>
        ((Math.min(halfSize, Math.max(-halfSize, component)) + halfSize) / (2 * halfSize)) * (resolution - 1);
    for (let i = 0; i < position.count; i++) {
        const x = value(position.getX(i));
        const y = value(position.getY(i));
        const z = value(position.getZ(i));
        const ix = Math.min(resolution - 2, Math.floor(x));
        const iy = Math.min(resolution - 2, Math.floor(y));
        const iz = Math.min(resolution - 2, Math.floor(z));
        grid.set([slot * resolution ** 3 + latticeIndex(ix, iy, iz, resolution), x - ix, y - iy, z - iz], i * 4);
    }
    geometry.setAttribute('gelGrid', new Float32BufferAttribute(grid, 4));
    return geometry;
}
