import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Piece } from '@arcanumcube/core';
import type { TurnFrame } from '@arcanumcube/arcanumcube/plugin';

export const defaultHalfSize = 0.49;
export const latticeIndex = (x: number, y: number, z: number, size: number) => x + y * size + z * size * size;
export type Constraint = { nodes: readonly number[]; rest: number; compliance: number };

export function createLattice(
    size: number,
    count: number,
    stiffness: number,
    volume: number,
    halfSize = defaultHalfSize,
) {
    const nodes: Vector3[] = [];
    const boundary: number[] = [];
    const step = (2 * halfSize) / (size - 1);
    const last = size - 1;
    for (let z = 0; z < size; z++)
        for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++) {
                if ([x, y, z].some((value) => value === 0 || value === last)) boundary.push(nodes.length);
                nodes.push(new Vector3(x * step - halfSize, y * step - halfSize, z * step - halfSize));
            }

    const elementEdges = new Map<string, Constraint>();
    const elements: Constraint[] = [];
    const edgeCompliance = (1 - stiffness) ** 2 * 0.002 + 0.000001;
    const volumeCompliance = ((1 - volume) ** 2 * 0.002 + 0.000001) * step ** 4;
    const tets = [
        [0, 1, 3, 7],
        [0, 3, 2, 7],
        [0, 2, 6, 7],
        [0, 6, 4, 7],
        [0, 4, 5, 7],
        [0, 5, 1, 7],
    ];
    for (let z = 0; z < last; z++)
        for (let y = 0; y < last; y++)
            for (let x = 0; x < last; x++) {
                const corners = Array.from({ length: 8 }, (_, i) =>
                    latticeIndex(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2), size),
                );
                for (const tet of tets) {
                    const ids = tet.map((corner) => corners[corner]);
                    if (volume > 0) elements.push({ nodes: ids, rest: step ** 3, compliance: volumeCompliance });
                    if (stiffness === 0) continue;
                    for (let a = 0; a < 4; a++)
                        for (let b = a + 1; b < 4; b++) {
                            const from = Math.min(ids[a], ids[b]);
                            const to = Math.max(ids[a], ids[b]);
                            const key = `${from}:${to}`;
                            if (!elementEdges.has(key)) {
                                elementEdges.set(key, {
                                    nodes: [from, to],
                                    rest: nodes[from].distanceTo(nodes[to]),
                                    compliance: edgeCompliance,
                                });
                            }
                        }
                }
            }
    const local = [...elementEdges.values(), ...elements];
    const constraints = Array.from({ length: count }, (_, slot) =>
        local.map((constraint) => ({
            ...constraint,
            nodes: constraint.nodes.map((id) => id + slot * nodes.length),
        })),
    ).flat();
    return { nodes, boundary, constraints, halfSize };
}

export function adhesionConstraints(
    pieces: readonly Piece[],
    lattice: ReturnType<typeof createLattice>,
    adhesion: number,
    turn: TurnFrame | undefined,
    pieceSpacing: number,
): Constraint[] {
    if (adhesion === 0) return [];
    const sites = new Map<string, { slot: number; node: number }[]>();
    const matrix = new Matrix4();
    const rotation = new Quaternion();
    const point = new Vector3();
    const center = new Vector3();
    const home = new Vector3();
    const bonds: Constraint[] = [];
    for (const [slot, piece] of pieces.entries()) {
        center.set(...piece.position);
        if (piece.orientation) {
            matrix.makeBasis(...(piece.orientation.map((axis) => new Vector3(...axis)) as [Vector3, Vector3, Vector3]));
            rotation.setFromRotationMatrix(matrix);
        } else {
            rotation.setFromUnitVectors(home.set(...piece.home), center);
        }
        for (const i of lattice.boundary) {
            point
                .copy(lattice.nodes[i])
                .multiplyScalar(0.5 / lattice.halfSize)
                .applyQuaternion(rotation)
                .add(center);
            const key = point
                .toArray()
                .map((value) => Math.round(value * 1000))
                .join(',');
            const site = sites.get(key) ?? [];
            for (const other of site) {
                const neighbor = pieces[other.slot];
                const distance = neighbor.position.reduce(
                    (sum, value, axis) => sum + Math.abs(value - piece.position[axis]),
                    0,
                );
                if (distance !== 1) continue;
                if (
                    turn?.pastCommitThreshold &&
                    (piece.position[turn.axis] === turn.layer) !== (neighbor.position[turn.axis] === turn.layer)
                )
                    continue;
                bonds.push({
                    nodes: [other.node, slot * lattice.nodes.length + i],
                    rest: Math.max(0, pieceSpacing - lattice.halfSize * 2),
                    compliance: 0.000008 + (1 - adhesion) ** 2 * 0.0007,
                });
            }
            site.push({ slot, node: slot * lattice.nodes.length + i });
            sites.set(key, site);
        }
    }
    return bonds;
}
