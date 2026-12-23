import { BufferAttribute, DynamicDrawUsage, Matrix4, Vector3 } from 'three';
import type { BufferGeometry } from 'three';

export function createCpuMeshUpdater(resolution: number, count: number, halfSize: number) {
    const meshes: { geometry: BufferGeometry; rest: BufferGeometry }[] = [];
    const local = new Float32Array(count * 3);
    const point = new Vector3();
    const inverse = new Matrix4();
    const offset = new Vector3();
    const xAxis = new Vector3();
    const yAxis = new Vector3();
    const zAxis = new Vector3();
    const normal = new Vector3();
    const cross = new Vector3();
    const offsets = [
        0,
        1,
        resolution,
        resolution + 1,
        resolution ** 2,
        resolution ** 2 + 1,
        resolution ** 2 + resolution,
        resolution ** 2 + resolution + 1,
    ];
    function lerp(a: number, b: number, t: number) {
        return a + (b - a) * t;
    }

    return {
        bind(geometry: BufferGeometry) {
            const rest = geometry.clone();
            for (const attribute of [geometry.attributes.position, geometry.attributes.normal]) {
                if (attribute instanceof BufferAttribute) attribute.setUsage(DynamicDrawUsage);
            }
            meshes.push({ geometry, rest });
            return rest;
        },
        update(position: ArrayLike<number>, poses: ArrayLike<number>) {
            const nodes = resolution ** 3;
            for (let i = 0; i < count; i++) {
                if (i % nodes === 0) inverse.fromArray(poses, (i / nodes) * 16);
                const index = i * 4;
                point.set(position[index], position[index + 1], position[index + 2]).applyMatrix4(inverse);
                point.toArray(local, i * 3);
            }
            for (const { geometry, rest } of meshes) {
                const { position: original, normal: restNormal, gelGrid: grid } = rest.attributes;
                const { position: output, normal: outputNormal } = geometry.attributes;
                for (let i = 0; i < grid.count; i++) {
                    const base = grid.getX(i);
                    const x = grid.getY(i);
                    const y = grid.getZ(i);
                    const z = grid.getW(i);
                    for (let axis = 0; axis < 3; axis++) {
                        const p000 = local[(base + offsets[0]) * 3 + axis];
                        const p100 = local[(base + offsets[1]) * 3 + axis];
                        const p010 = local[(base + offsets[2]) * 3 + axis];
                        const p110 = local[(base + offsets[3]) * 3 + axis];
                        const p001 = local[(base + offsets[4]) * 3 + axis];
                        const p101 = local[(base + offsets[5]) * 3 + axis];
                        const p011 = local[(base + offsets[6]) * 3 + axis];
                        const p111 = local[(base + offsets[7]) * 3 + axis];
                        const a = lerp(p000, p100, x),
                            b = lerp(p010, p110, x);
                        const c = lerp(p001, p101, x),
                            d = lerp(p011, p111, x);
                        point.setComponent(axis, lerp(lerp(a, b, y), lerp(c, d, y), z));
                        xAxis.setComponent(
                            axis,
                            lerp(lerp(p100 - p000, p110 - p010, y), lerp(p101 - p001, p111 - p011, y), z),
                        );
                        yAxis.setComponent(axis, lerp(b - a, d - c, z));
                        zAxis.setComponent(axis, lerp(c, d, y) - lerp(a, b, y));
                    }
                    offset.fromBufferAttribute(original, i);
                    point.set(
                        point.x + offset.x - Math.min(halfSize, Math.max(-halfSize, offset.x)),
                        point.y + offset.y - Math.min(halfSize, Math.max(-halfSize, offset.y)),
                        point.z + offset.z - Math.min(halfSize, Math.max(-halfSize, offset.z)),
                    );
                    output.setXYZ(i, point.x, point.y, point.z);
                    normal
                        .crossVectors(yAxis, zAxis)
                        .multiplyScalar(restNormal.getX(i))
                        .addScaledVector(cross.crossVectors(zAxis, xAxis), restNormal.getY(i))
                        .addScaledVector(cross.crossVectors(xAxis, yAxis), restNormal.getZ(i))
                        .normalize();
                    outputNormal.setXYZ(i, normal.x, normal.y, normal.z);
                }
                output.needsUpdate = true;
                outputNormal.needsUpdate = true;
            }
        },
    };
}
