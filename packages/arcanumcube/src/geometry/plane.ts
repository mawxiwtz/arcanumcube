import { MeshBuilder, positive, count } from './mesh.js';
import type { MeshData, PlaneMeshOptions } from './types.js';

export function createPlaneMesh({ width, height, grid = [1, 1], uv = true }: PlaneMeshOptions): MeshData {
    positive(width, 'width');
    positive(height, 'height');
    const [cols, rows] = grid;
    count(cols, 'columns', 1, 128);
    count(rows, 'rows', 1, 128);
    const mesh = new MeshBuilder();
    for (let y = 0; y <= rows; y++)
        for (let x = 0; x <= cols; x++) {
            const u = x / cols,
                v = y / rows;
            mesh.add([(u - 0.5) * width, (0.5 - v) * height, 0], [0, 0, 1], uv ? [u, v] : undefined);
            if (x < cols && y < rows) {
                const i = y * (cols + 1) + x,
                    j = i + cols + 1;
                mesh.indices.push(i, j, i + 1, j, j + 1, i + 1);
            }
        }
    return mesh.mesh();
}
