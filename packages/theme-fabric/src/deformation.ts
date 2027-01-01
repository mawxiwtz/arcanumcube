import type { Vector } from '@arcanumcube/core';
import type { RenderFrame, SurfaceContact } from '@arcanumcube/arcanumcube/plugin';
import { scale, unit, type Matrix } from '@arcanumcube/arcanumcube/pose';
import { computeMeshNormals, type MeshData } from '@arcanumcube/arcanumcube/geometry';

interface Dent {
    readonly center: Vector;
    readonly normal: Vector;
    depth: number;
    releasedAt?: number;
}
interface FabricPiece {
    readonly meshes: ((dents: readonly Dent[], depths: readonly number[]) => void)[];
    readonly dents: Dent[];
}
const maximumDents = 8;
const releaseEnd = 8 * Math.exp(-7);

export function fabricDynamics(
    bodySize: number,
    settings: { softness: number; wrinkleStrength: number; recoveryMs: number },
) {
    const pieces = new Map<number, FabricPiece>();
    const activePieces = new Set<FabricPiece>();
    // Changes in pressure retain the initial contact anchor.
    const held = new Map<Vector, Dent>();
    const radius = 0.48 + settings.softness * 0.12;
    const pressDepth = 0.035 + settings.softness * 0.18;
    let lastTime: number | undefined;

    function bind(
        pieceId: number,
        local: Matrix,
        rest: MeshData,
        positions: MeshData['positions'],
        normals: MeshData['normals'],
        changed: () => void,
    ) {
        const piece: FabricPiece = pieces.get(pieceId) ?? { meshes: [], dents: [] };
        pieces.set(pieceId, piece);
        // Use the same piece-space coordinates for the filling, patch and thread.
        const points = new Float32Array(rest.positions.length);
        for (let i = 0; i < points.length; i += 3) {
            const x = rest.positions[i],
                y = rest.positions[i + 1],
                z = rest.positions[i + 2];
            for (let j = 0; j < 3; j++)
                points[i + j] = (local[j] * x + local[4 + j] * y + local[8 + j] * z + local[12 + j]) / bodySize;
        }
        piece.meshes.push((dents, depths) => {
            positions.set(rest.positions);
            if (!dents.length) {
                normals.set(rest.normals);
                changed();
                return;
            }
            for (let i = 0; i < positions.length; i += 3) {
                let mx = 0,
                    my = 0,
                    mz = 0;
                for (let j = 0; j < dents.length; j++) {
                    const { center, normal } = dents[j];
                    const dx = points[i] - center[0],
                        dy = points[i + 1] - center[1],
                        dz = points[i + 2] - center[2];
                    const r2 = (dx * dx + dy * dy + dz * dz) / (radius * radius);
                    if (r2 >= 1) continue;
                    // Compressed filling pushes up a shallow, wrinkled ring around the fingertip.
                    const ring = Math.exp(-((Math.sqrt(r2) - 0.69) ** 2) / 0.023);
                    const folds = Math.sin(44 * (dx + dy - dz)) * Math.sin(33 * (dy + dz));
                    const profile =
                        (1 - r2) ** 4 - (0.18 + settings.wrinkleStrength * 0.07 * folds) * ring * (1 - r2 ** 4);
                    const displacement = -depths[j] * profile;
                    mx += normal[0] * displacement;
                    my += normal[1] * displacement;
                    mz += normal[2] * displacement;
                }
                if (!mx && !my && !mz) continue;
                // The transpose of the rigid mesh rotation returns the displacement to local space.
                const factor = bodySize * Math.min(1, 0.24 / Math.hypot(mx, my, mz));
                for (let j = 0; j < 3; j++)
                    positions[i + j] += factor * (local[4 * j] * mx + local[4 * j + 1] * my + local[4 * j + 2] * mz);
            }
            normals.set(computeMeshNormals({ positions, indices: rest.indices, normals: rest.normals }));
            changed();
        });
    }
    function update(frame: RenderFrame, contacts: readonly SurfaceContact[] = frame.contacts ?? []) {
        const { timeMs, change, reset } = frame;
        const elapsed = lastTime === undefined ? 0 : Math.max(0, timeMs - lastTime);
        lastTime = timeMs;
        if (contacts.length === 0 && activePieces.size === 0) return;
        if (change?.kind === 'reset' || change?.kind === 'load' || reset) {
            held.clear();
            for (const piece of activePieces) piece.dents.length = 0;
        } else {
            const current = new Set(contacts.map((contact) => contact.position));
            for (const [anchor, dent] of held) {
                if (current.has(anchor)) continue;
                dent.releasedAt = timeMs;
                held.delete(anchor);
            }
            for (const contact of contacts) {
                const piece = pieces.get(contact.pieceId);
                if (!piece) continue;
                const targetDepth =
                    pressDepth * Math.min(1, Math.max(0, contact.pointerType === 'mouse' ? 1 : contact.pressure));
                const existing = held.get(contact.position);
                if (existing) {
                    existing.depth += (targetDepth - existing.depth) * -Math.expm1(-elapsed / 32);
                    continue;
                }
                if (piece.dents.length >= maximumDents) {
                    const oldestReleased = piece.dents.findIndex((dent) => dent.releasedAt !== undefined);
                    if (oldestReleased === -1) continue;
                    piece.dents.splice(oldestReleased, 1);
                }
                const dent = {
                    center: scale(contact.position, 1 / bodySize),
                    normal: unit(contact.normal),
                    depth: targetDepth * 0.35,
                };
                piece.dents.push(dent);
                held.set(contact.position, dent);
                activePieces.add(piece);
            }
        }
        for (const piece of activePieces) {
            const depths: number[] = [];
            for (let index = 0; index < piece.dents.length;) {
                const dent = piece.dents[index];
                const age = dent.releasedAt === undefined ? 0 : Math.max(0, timeMs - dent.releasedAt);
                if (dent.releasedAt !== undefined && age >= settings.recoveryMs) {
                    piece.dents.splice(index, 1);
                    continue;
                }
                const t = dent.releasedAt === undefined ? 0 : (7 * age) / settings.recoveryMs;
                depths.push(dent.depth * (((1 + t) * Math.exp(-t) - releaseEnd) / (1 - releaseEnd)));
                index++;
            }
            for (const deform of piece.meshes) deform(piece.dents, depths);
            if (piece.dents.length === 0) activePieces.delete(piece);
        }
    }
    return { bind, update };
}
