import type { MeshData, MeshIndexArray } from './types.js';
import { validateMesh } from './validation.js';

export type MeshVertexLayout = 'separate' | 'interleaved';

export interface MeshBufferOptions {
    readonly layout?: MeshVertexLayout;
}

export interface VertexAttribute {
    readonly location: number;
    readonly offset: number;
    readonly format: 'float32x2' | 'float32x3';
}

export interface VertexBufferData {
    readonly data: Float32Array<ArrayBuffer>;
    readonly stride: number;
    readonly attributes: readonly VertexAttribute[];
}

export interface MeshBufferData {
    readonly vertexBuffers: readonly VertexBufferData[];
    readonly indices: MeshIndexArray;
    readonly indexFormat: 'uint16' | 'uint32';
    readonly vertexCount: number;
    readonly indexCount: number;
    readonly topology: 'triangle-list';
    readonly frontFace: 'ccw';
}
/** Byte offsets and strides for vertex input. Separate streams borrow the mesh arrays. */

export function createMeshBuffers(mesh: MeshData, { layout = 'separate' }: MeshBufferOptions = {}): MeshBufferData {
    validateMesh(mesh);
    const vertexCount = mesh.positions.length / 3;
    const vertexBuffers: VertexBufferData[] = [];
    const attributes: VertexAttribute[] = [];
    const streams = [mesh.positions, mesh.normals, mesh.uv, mesh.uv1];
    let stride = 0;
    streams.forEach((data, location) => {
        if (!data) return;
        const bytes = location < 2 ? 12 : 8;
        const format = location < 2 ? 'float32x3' : 'float32x2';
        if (layout === 'separate')
            vertexBuffers.push({ data, stride: bytes, attributes: [{ location, offset: 0, format }] });
        else attributes.push({ location, offset: stride, format });
        stride += bytes;
    });
    if (layout === 'interleaved') {
        const data = new Float32Array((vertexCount * stride) / 4);
        for (const { location, offset } of attributes) {
            const source = streams[location]!,
                size = location < 2 ? 3 : 2;
            for (let i = 0; i < vertexCount; i++)
                for (let j = 0; j < size; j++) data[(i * stride + offset) / 4 + j] = source[i * size + j];
        }
        vertexBuffers.push({ data, stride, attributes });
    } else if (layout !== 'separate') throw new RangeError('Invalid vertex layout');
    let indices = mesh.indices;
    const indexCount = indices.length;
    if (indices instanceof Uint16Array && indexCount % 2) {
        indices = new Uint16Array(indexCount + 1);
        indices.set(mesh.indices);
    }
    return {
        vertexBuffers,
        indices,
        indexFormat: indices instanceof Uint16Array ? 'uint16' : 'uint32',
        vertexCount,
        indexCount,
        topology: 'triangle-list',
        frontFace: 'ccw',
    };
}
