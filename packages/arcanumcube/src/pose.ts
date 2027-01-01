import type { CubeSnapshot, Piece, Vector, Orientation } from '@arcanumcube/core';
import type { PieceEffect, RenderFrame, ResetPiecePose } from './plugin.js';
import { defaultPieceSpacing } from './appearance-options.js';

export type Quaternion = ResetPiecePose['quaternion'];
export type Matrix = ArrayLike<number>;
export const axes: Orientation = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
];
export const origin: Vector = [0, 0, 0];
export const identity: Quaternion = [0, 0, 0, 1];
export function dot(a: Vector, b: Vector) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
export function cross([x, y, z]: Vector, [a, b, c]: Vector): Vector {
    return [y * c - z * b, z * a - x * c, x * b - y * a];
}
export function scale(a: Vector, k: number): Vector {
    return [a[0] * k, a[1] * k, a[2] * k];
}
export function add(a: Vector, b: Vector): Vector {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
export function unit(v: Vector) {
    return scale(v, 1 / (Math.hypot(...v) || 1));
}
export function axisAngle(axis: Vector, angle: number): Quaternion {
    return [...scale(axis, Math.sin(angle / 2)), Math.cos(angle / 2)];
}
export function product([x, y, z, w]: Quaternion, [a, b, c, d]: Quaternion): Quaternion {
    return [
        w * a + x * d + y * c - z * b,
        w * b + y * d + z * a - x * c,
        w * c + z * d + x * b - y * a,
        w * d - x * a - y * b - z * c,
    ];
}
export function rotate([x, y, z, w]: Quaternion, v: Vector) {
    const u: Vector = [x, y, z];
    const t = scale(cross(u, v), 2);
    return add(v, add(scale(t, w), cross(u, t)));
}
export function between(a: Vector, b: Vector): Quaternion {
    const w = 1 + dot(a, b);
    if (w < 1e-12) return [...unit(Math.abs(a[0]) > Math.abs(a[2]) ? [-a[1], a[0], 0] : [0, -a[2], a[1]]), 0];
    const c = cross(a, b),
        k = 1 / Math.hypot(...c, w);
    return [...scale(c, k), w * k];
}
export function slerp(a: Quaternion, b: Quaternion, t: number): Quaternion {
    const d = a.reduce((sum, x, i) => sum + x * b[i], 0);
    const angle = Math.acos(Math.min(1, Math.abs(d)));
    const weight = (s: number) => (angle < 1e-8 ? s : Math.sin(s * angle) / Math.sin(angle));
    const k = weight(1 - t),
        l = weight(t) * (d < 0 ? -1 : 1);
    const component = (i: number) => k * a[i] + l * b[i];
    return [component(0), component(1), component(2), component(3)];
}
export function basisQuaternion([a, b, c]: Orientation): Quaternion {
    const trace = a[0] + b[1] + c[2];
    if (trace > 0) {
        const k = 2 * Math.sqrt(1 + trace);
        return [(b[2] - c[1]) / k, (c[0] - a[2]) / k, (a[1] - b[0]) / k, k / 4];
    }
    const m = [a, b, c],
        i = a[0] > b[1] && a[0] > c[2] ? 0 : b[1] > c[2] ? 1 : 2,
        j = (i + 1) % 3,
        l = (i + 2) % 3;
    const k = 2 * Math.sqrt(1 + m[i][i] - m[j][j] - m[l][l]);
    const q: [number, number, number, number] = [0, 0, 0, (m[j][l] - m[l][j]) / k];
    q[i] = k / 4;
    q[j] = (m[i][j] + m[j][i]) / k;
    q[l] = (m[i][l] + m[l][i]) / k;
    return q;
}
export function piecePose(piece: Piece, spacing = defaultPieceSpacing): ResetPiecePose {
    return {
        position: scale(piece.position, spacing),
        quaternion: piece.orientation ? basisQuaternion(piece.orientation) : between(piece.home, piece.position),
    };
}
export function compose(position: Vector = origin, q: Quaternion = identity, size: Vector = [1, 1, 1]) {
    const m = new Float32Array(16);
    for (let i = 0; i < 3; i++) m.set(scale(rotate(q, axes[i]), size[i]), i * 4);
    m.set(position, 12);
    m[15] = 1;
    return m;
}
export function multiply(a: Matrix, b: Matrix) {
    const out = new Float32Array(16);
    for (let c = 0; c < 16; c += 4)
        for (let r = 0; r < 4; r++)
            out[c + r] = a[r] * b[c] + a[4 + r] * b[c + 1] + a[8 + r] * b[c + 2] + a[12 + r] * b[c + 3];
    return out;
}
export function transform(m: Matrix, [x, y, z]: Vector, w = 1): Vector {
    const value = (i: number) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i] * w;
    return [value(0), value(1), value(2)];
}
export function inverseAffine(m: Matrix) {
    const a: Vector = [m[0], m[1], m[2]],
        b: Vector = [m[4], m[5], m[6]],
        c: Vector = [m[8], m[9], m[10]];
    const x = cross(b, c),
        y = cross(c, a),
        z = cross(a, b),
        d = dot(a, x);
    if (!d) return;
    const out = compose();
    for (let i = 0; i < 3; i++) out.set([x[i] / d, y[i] / d, z[i] / d], 4 * i);
    out.set(transform(out, [-m[12], -m[13], -m[14]], 0), 12);
    return out;
}
export function applyPoseEffects(base: ResetPiecePose, items?: readonly PieceEffect[]) {
    let { position, quaternion } = base;
    let size: Vector = [1, 1, 1];
    for (const item of items ?? []) {
        const replace = item.mode === 'replace';
        if (item.position) position = add(replace ? base.position : position, rotate(base.quaternion, item.position));
        if (item.rotation) {
            if (replace) quaternion = base.quaternion;
            for (let i = 0; i < 3; i++) quaternion = product(quaternion, axisAngle(axes[i], item.rotation[i]));
        }
        if (item.scale) {
            const [x, y, z] = item.scale;
            size = replace ? item.scale : [size[0] * x, size[1] * y, size[2] * z];
        }
    }
    return { position, quaternion, size };
}
/** Column-major transforms indexed by stable piece ID, before the cube-wide transform. */
export class CubePose {
    readonly pieceMatrices = new Float32Array(27 * 16);
    readonly cubeMatrix = compose();
    constructor(readonly pieceSpacing = defaultPieceSpacing) {}
    update(snapshot: CubeSnapshot, frame: RenderFrame) {
        const { turn } = frame;
        const pivot = turn && compose(origin, axisAngle(axes[turn.axis], turn.radians));
        for (const piece of snapshot.pieces) {
            const base = frame.reset?.poses.get(piece.id) ?? piecePose(piece, this.pieceSpacing);
            const { position, quaternion, size } = applyPoseEffects(base, frame.effects.get(piece.id));
            const matrix = compose(position, quaternion, size);
            this.pieceMatrices.set(
                turn && pivot && piece.position[turn.axis] === turn.layer ? multiply(pivot, matrix) : matrix,
                piece.id * 16,
            );
        }
        const cube = applyPoseEffects({ position: origin, quaternion: identity }, frame.appearance?.cube);
        this.cubeMatrix.set(compose(cube.position, cube.quaternion, cube.size));
    }
    matrix(id: number) {
        return this.pieceMatrices.subarray(id * 16, id * 16 + 16);
    }
    getPieceMatrix(id: number, target: Float32Array) {
        if (!Number.isInteger(id) || id < 0 || id >= 27) return false;
        target.set(this.matrix(id));
        return true;
    }
}
