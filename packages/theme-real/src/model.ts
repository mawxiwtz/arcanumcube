import { FACES, getFaceNormal, type Piece, type Vector } from '@arcanumcube/core';
import { meshModel, extent, type MeshPart } from '@arcanumcube/arcanumcube/model';
import { axes, axisAngle, basisQuaternion, between, compose, cross, dot, scale } from '@arcanumcube/arcanumcube/pose';
import type { Skin } from '@arcanumcube/arcanumcube/plugin';
import { createRealMeshes } from './geometry.js';

export const realSkin: Skin = {
    bodyColor: 0x20242b,
    stickerColors: [0xf5f5ee, 0x20ab60, 0xe63842, 0xffd849, 0x387cf5, 0xff882f],
    roughness: 0.1,
    metalness: 0.8,
};
function face(n: Vector) {
    return n[2] === -1 ? axisAngle(axes[1], Math.PI) : between(axes[2], n);
}
function rotation(piece: Piece) {
    const [y, z, third] = piece.stickers.map(({ color }) => getFaceNormal(FACES[color]));
    if (!y) return;
    if (!z) return face(y);
    const front = third && dot(cross(y, z), third) < 0 ? third : z;
    return basisQuaternion([cross(y, front), y, front]);
}
export const realMesh = meshModel('real', ({ dimensions }) => {
    const meshes = createRealMeshes(dimensions);
    const back = extent(meshes.sticker, [0, 0, -1]) * 1.2;
    return (snapshot) => {
        const parts: MeshPart[] = [];
        for (const piece of snapshot.pieces) {
            const mesh = meshes[piece.kind],
                localMatrix = compose(undefined, rotation(piece), [1.07, 1.07, 1.07]);
            parts.push({ mesh, localMatrix, pieceId: piece.id, hiddenFromPicking: piece.kind === 'axis' });
            for (const { color } of piece.stickers) {
                const n = getFaceNormal(FACES[color]);
                const position = scale(n, extent(mesh, n, localMatrix) + back + 0.00001);
                parts.push({
                    mesh: meshes.sticker,
                    pieceId: piece.id,
                    color,
                    localMatrix: compose(position, face(n), [0.92, 0.92, 1.2]),
                });
            }
        }
        return parts;
    };
});
