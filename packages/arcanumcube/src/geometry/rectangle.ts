import { count, positive, finite, type Vec2 } from './mesh.js';
import { roundedRectangleOutline, indexedOutlineMesh, extrudeRectangle } from './outline.js';
import type { MeshData, RectangleMeshOptions } from './types.js';

export function createRectangleMesh({
    width,
    height,
    thickness = 0,
    cornerRadius = 0,
    cornerSegments = 3,
    bevelRadius = 0,
    bevelSegments = 3,
}: RectangleMeshOptions): MeshData {
    const x = positive(width, 'width') / 2,
        y = positive(height, 'height') / 2;
    if (
        finite(thickness, 'thickness') < 0 ||
        !(bevelRadius >= 0 && bevelRadius <= thickness / 2 && bevelRadius < Math.min(x, y))
    )
        throw new RangeError('Invalid rectangle thickness or bevel');
    count(bevelSegments, 'Bevel segments', 1, 128);
    const outline = (inset: number): Vec2[] => {
        if (cornerRadius !== 0) return roundedRectangleOutline(width, height, cornerRadius, cornerSegments, inset);
        const a = x - inset,
            b = y - inset;
        return [
            [-a, -b],
            [a, -b],
            [a, b],
            [-a, b],
        ];
    };
    const mesh = thickness
        ? extrudeRectangle(outline(0), thickness, bevelRadius, bevelSegments, outline)
        : indexedOutlineMesh(outline(0));
    // Map the outline's XZ plane to XY, with extrusion toward +Z.
    for (const values of [mesh.positions, mesh.normals])
        for (let i = 0; i < values.length; i += 3) [values[i + 1], values[i + 2]] = [values[i + 2], values[i + 1]];
    const { indices } = mesh;
    for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
    return mesh;
}
