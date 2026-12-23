import {
    createBoxMesh,
    createLatheMesh,
    createRectangleMesh,
    transformMesh,
    mergeMeshes,
} from '@arcanumcube/arcanumcube/geometry';
import type { CubeGeometryOptions } from '@arcanumcube/arcanumcube/plugin';
const outerSize = 0.924856;
const stickerWidthUnits = 0.8655 / 0.83;
const stickerThicknessUnits = 0.0150043 / 0.025;

export function createRealMeshes(dimensions?: CubeGeometryOptions) {
    const { body, sticker } = dimensions ?? {};
    const bodySize = body?.size ?? 0.99;
    const bodyRatio = bodySize / 0.99;
    const size = outerSize * bodyRatio;
    const radius = body?.bevelRadius === undefined ? 0.02969 * bodyRatio : (body.bevelRadius / bodySize) * size;
    const shell = createBoxMesh({
        width: size,
        height: size,
        depth: size,
        sharedVertices: radius !== 0,
        bevelRadius: radius,
        bevelSegments: 3,
    });
    const insertSize = 0.4868 * bodyRatio;
    const insert = createBoxMesh({ width: insertSize, height: insertSize, depth: insertSize, sharedVertices: true });
    const offset = 0.3894 * bodyRatio;
    const center = mergeMeshes([shell, transformMesh(insert, { translate: [0, 0, -offset] })]);
    const edge = mergeMeshes([shell, transformMesh(insert, { translate: [0, -offset, -offset] })]);
    const corner = mergeMeshes([shell, transformMesh(insert, { translate: [-offset, -offset, -offset] })]);
    const shaft = transformMesh(
        createLatheMesh({
            profile: [
                [-0.77878, 0.22041],
                [-0.77291, 0.22704],
                [-0.75684, 0.23188],
                [-0.73497, 0.23365],
                [0.73497, 0.23365],
                [0.75684, 0.23188],
                [0.77291, 0.22704],
                [0.77878, 0.22041],
            ],
            segments: 32,
        }),
        { scale: bodyRatio },
    );
    const axis = mergeMeshes([
        shaft,
        transformMesh(shaft, { rotate: [Math.PI / 2, 0, 0] }),
        transformMesh(shaft, { rotate: [0, 0, Math.PI / 2] }),
    ]);
    const width = sticker?.size ?? 0.83;
    const depth = sticker?.thickness ?? 0.025;
    const bevel = sticker?.bevelRadius ?? 0;
    if (bevel >= width / 2)
        throw new RangeError('geometry.sticker.bevelRadius must be less than half the sticker size');
    const plate = createRectangleMesh({
        width,
        height: width,
        thickness: depth,
        cornerRadius: sticker?.cornerRadius ?? width * (0.05806 / 0.8655),
        cornerSegments: 5,
        bevelRadius: bevel,
        bevelSegments: 3,
    });
    const stickerMesh = transformMesh(plate, { scale: [stickerWidthUnits, stickerWidthUnits, stickerThicknessUnits] });
    return { center, edge, corner, axis, sticker: stickerMesh };
}
