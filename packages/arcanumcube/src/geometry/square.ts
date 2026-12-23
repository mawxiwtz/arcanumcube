import { createRoundedBoxMesh } from './box.js';
import { createRoundedPlateMesh } from './plate.js';
import { createPlaneMesh } from './plane.js';
import { count } from './mesh.js';
import type { MeshData, SquareMeshOptions } from './types.js';

export function createSquareMesh({
    size,
    thickness = 0,
    cornerRadius = 0,
    cornerSegments,
    bevelRadius = 0,
    minSegments = 1,
}: SquareMeshOptions): MeshData {
    const segments = Math.max(
        count(minSegments, 'Minimum segments', 1, 128),
        bevelRadius > 0 || cornerRadius === size / 2 ? 12 : 1,
    );
    const width = size,
        height = size;
    if (thickness > 0 && cornerRadius === 0)
        return createRoundedBoxMesh({
            width,
            height,
            depth: thickness,
            radius: bevelRadius,
            grid: [segments, segments, segments],
            uv: true,
        });
    if (thickness === 0 && cornerRadius === 0 && bevelRadius === 0)
        return createPlaneMesh({ width, height, grid: [segments, segments] });
    return createRoundedPlateMesh({
        width,
        height,
        thickness,
        cornerRadius,
        cornerSegments,
        bevelRadius,
        grid: [segments, segments],
        sideSegments: 2,
        uv: true,
    });
}
