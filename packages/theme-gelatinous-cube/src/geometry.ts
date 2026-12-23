import { createRoundedBoxMesh, createRoundedPlateMesh, type MeshData } from '@arcanumcube/arcanumcube/geometry';
export function createBodyMesh(resolution: number, halfSize: number, radius: number): MeshData {
    const size = halfSize * 2,
        segments = resolution * 4;
    return createRoundedBoxMesh({
        width: size,
        height: size,
        depth: size,
        radius,
        grid: [segments, segments, segments],
    });
}
export function createStickerMesh(
    resolution: number,
    size: number,
    thickness: number,
    bevel: number,
    cornerRadius = 0,
): MeshData {
    const segments = resolution * 3;
    const radius = Math.min(bevel, thickness / 2, size / 2);
    if (thickness > 0 && cornerRadius === 0)
        return createRoundedBoxMesh({
            width: size,
            height: size,
            depth: thickness,
            radius,
            grid: [segments, segments, thickness === size ? segments : 2],
        });
    return createRoundedPlateMesh({
        width: size,
        height: size,
        thickness,
        cornerRadius,
        bevelRadius: radius,
        grid: [segments, segments],
        sideSegments: 2,
    });
}
