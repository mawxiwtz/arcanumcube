import { createRoundedBoxMesh, createRoundedPlateMesh, type MeshData } from '@arcanumcube/arcanumcube/geometry';
import type { CubeGeometryOptions } from '@arcanumcube/arcanumcube/plugin';
export function createClayMeshes(dimensions?: CubeGeometryOptions): { body: MeshData; sticker: MeshData } {
    const bodySize = dimensions?.body?.size ?? 0.99;
    const stickerSize = dimensions?.sticker?.size ?? 0.75;
    const thickness = dimensions?.sticker?.thickness ?? 0.025;
    const bevel = Math.min(dimensions?.sticker?.bevelRadius ?? 0.008, thickness / 2, stickerSize / 2);
    const cornerRadius = Math.min(dimensions?.sticker?.cornerRadius ?? 0.2, stickerSize / 2);

    const body = createRoundedBoxMesh({
        width: bodySize,
        height: bodySize,
        depth: bodySize,
        radius: Math.min(dimensions?.body?.bevelRadius ?? bodySize * 0.09, bodySize / 2),
        grid: [16, 16, 16],
        uv: true,
    });
    const sticker = createRoundedPlateMesh({
        width: stickerSize,
        height: stickerSize,
        thickness,
        cornerRadius,
        bevelRadius: bevel,
        grid: [12, 12],
        sideSegments: 2,
        uv: true,
    });
    return { body, sticker };
}
