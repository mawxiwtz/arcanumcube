export type MeshIndexArray = Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;

export type Vector3Tuple = readonly [number, number, number];

export type ProfilePoint = readonly [position: number, radius: number];

/** Right-handed, +Z front, CCW triangles. Texture coordinates start at the top left. */

export interface MeshData {
    readonly positions: Float32Array<ArrayBuffer>;
    readonly normals: Float32Array<ArrayBuffer>;
    readonly indices: MeshIndexArray;
    readonly uv?: Float32Array<ArrayBuffer>;
    readonly uv1?: Float32Array<ArrayBuffer>;
    /** Absolute target positions in vertex order. */
    readonly morphPositions?: Readonly<Record<string, Float32Array<ArrayBuffer>>>;
}

export interface BoxMeshOptions {
    readonly width: number;
    readonly height: number;
    readonly depth: number;
    readonly sharedVertices?: boolean;
    readonly bevelRadius?: number;
    readonly bevelSegments?: number;
}

export type BoxFace = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';

export interface UVTransform {
    readonly rotate?: 0 | 90 | 180 | 270;
    readonly flipU?: boolean;
    readonly flipV?: boolean;
}

export interface BoxUVOptions {
    readonly basis?: 'projected' | 'reference';
    readonly faces?: Partial<Record<BoxFace, UVTransform>>;
}

export interface RoundedBoxMeshOptions {
    readonly width: number;
    readonly height: number;
    readonly depth: number;
    readonly grid?: Vector3Tuple;
    readonly radius?: number;
    readonly uv?: boolean | BoxUVOptions;
}

export interface PlaneMeshOptions {
    readonly width: number;
    readonly height: number;
    readonly grid?: readonly [number, number];
    readonly uv?: boolean;
}

export interface RectangleMeshOptions {
    readonly width: number;
    readonly height: number;
    readonly thickness?: number;
    readonly cornerRadius?: number;
    readonly cornerSegments?: number;
    readonly bevelRadius?: number;
    readonly bevelSegments?: number;
}

export interface RoundedPlateMeshOptions extends PlaneMeshOptions, RectangleMeshOptions {
    readonly sideSegments?: number;
}

export interface SquareMeshOptions {
    readonly size: number;
    readonly thickness?: number;
    readonly cornerRadius?: number;
    readonly cornerSegments?: number;
    readonly bevelRadius?: number;
    readonly minSegments?: number;
}

export interface SphereMeshOptions {
    readonly radius: number;
    readonly segments?: number;
    readonly rings?: number;
}

export interface LatheMeshOptions {
    readonly profile: readonly ProfilePoint[];
    readonly segments?: number;
}

export interface MeshTransform {
    readonly translate?: Vector3Tuple;
    readonly rotate?: Vector3Tuple;
    readonly scale?: number | Vector3Tuple;
}
