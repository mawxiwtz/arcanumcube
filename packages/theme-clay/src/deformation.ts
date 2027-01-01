import type { Vector } from '@arcanumcube/core';
import type { RenderFrame, SurfaceContact } from '@arcanumcube/arcanumcube/plugin';
import { transform, unit, inverseAffine, type Matrix } from '@arcanumcube/arcanumcube/pose';

interface Dent {
    center: Vector;
    normal: Vector;
    depth: number;
    releasedAt?: number;
}
const maxDepth = 0.085,
    maximumDents = 24,
    releaseEnd = 8 * Math.exp(-7);

export function clayDynamics(bodySize: number, hardness: number, recoveryMs: number) {
    const radiusSquared = ((0.36 - hardness * 0.17) * 3.5 * bodySize) ** 2;
    const pressDepth = 0.073 - hardness * 0.055;
    const held = new Map<Vector, Dent>();
    const active = new Map<number, Dent[]>();
    const surfaces = new Map<number, Array<(dents: Dent[], depths: number[]) => void>>();
    let lastTime: number | undefined;

    // Project each press into the mesh's rest frame once. The body and all plates
    // on the same piece then sample the same displacement field.
    function bind(id: number, local: Matrix, positions: Float32Array, normals: Float32Array, changed: () => void) {
        const inverse = inverseAffine(local)!;
        const rest = positions.slice(),
            restNormals = normals.slice();
        const callbacks = surfaces.get(id) ?? [];
        surfaces.set(id, callbacks);
        const gradient = new Float64Array(3);
        const displacement = new Float64Array(3);
        const jac = new Float64Array(9);
        callbacks.push((dents, depths) => {
            positions.set(rest);
            normals.set(restNormals);
            const localDents = dents.map(({ center, normal }, i) => ({
                center: transform(inverse, center),
                normal: transform(inverse, normal, 0),
                depth: depths[i],
            }));
            if (localDents.length)
                for (let i = 0; i < rest.length; i += 3) {
                    gradient.fill(0);
                    displacement.fill(0);
                    jac.fill(0);
                    let total = 0;
                    for (const { center, normal, depth } of localDents) {
                        const dx = rest[i] - center[0],
                            dy = rest[i + 1] - center[1],
                            dz = rest[i + 2] - center[2];
                        const weight = 1 - (dx * dx + dy * dy + dz * dz) / radiusSquared;
                        if (weight <= 0) continue;
                        const amount = depth * weight * weight;
                        total += amount;
                        for (let c = 0; c < 3; c++) {
                            displacement[c] += normal[c] * amount;
                            const g = (-4 * depth * weight * (rest[i + c] - center[c])) / radiusSquared;
                            gradient[c] += g;
                            for (let r = 0; r < 3; r++) jac[3 * c + r] += normal[r] * g;
                        }
                    }
                    if (!total) continue;
                    const saturation = 1 / (1 + total / maxDepth);
                    const scale = 10 * bodySize * saturation;
                    for (let c = 0; c < 3; c++) {
                        positions[i + c] -= displacement[c] * scale;
                        for (let r = 0; r < 3; r++)
                            jac[3 * c + r] =
                                Number(c === r) -
                                scale * (jac[3 * c + r] - (saturation * displacement[r] * gradient[c]) / maxDepth);
                    }
                    // Cofactors transform the rest normal by the inverse transpose of the Jacobian.
                    const [a, b, c, d, e, f, g, h, k] = jac;
                    const x = restNormals[i],
                        y = restNormals[i + 1],
                        z = restNormals[i + 2];
                    const nx = (e * k - f * h) * x + (h * c - k * b) * y + (b * f - c * e) * z;
                    const ny = (f * g - d * k) * x + (k * a - g * c) * y + (c * d - a * f) * z;
                    const nz = (d * h - e * g) * x + (g * b - h * a) * y + (a * e - b * d) * z;
                    const sign = Math.sign(a * (e * k - f * h) + b * (f * g - d * k) + c * (d * h - e * g));
                    const factor = sign / (Math.hypot(nx, ny, nz) || 1);
                    normals[i] = nx * factor;
                    normals[i + 1] = ny * factor;
                    normals[i + 2] = nz * factor;
                }
            changed();
        });
    }
    function update(frame: RenderFrame, contacts: readonly SurfaceContact[] = frame.contacts ?? []) {
        const { timeMs, reset, change } = frame;
        const elapsed = Math.max(0, timeMs - (lastTime ?? timeMs));
        lastTime = timeMs;
        if (!contacts.length && !active.size) return;
        if (reset || change?.kind === 'reset' || change?.kind === 'load') {
            held.clear();
            for (const dents of active.values()) dents.length = 0;
        } else {
            const current = new Set(contacts.map((c) => c.position));
            for (const [anchor, dent] of held) {
                if (current.has(anchor)) continue;
                held.delete(anchor);
                dent.releasedAt = timeMs;
            }
            for (const contact of contacts) {
                const { pieceId, position } = contact;
                if (!surfaces.has(pieceId)) continue;
                const target = pressDepth * Math.min(1, Math.max(0, contact.pressure));
                const existing = held.get(position);
                if (existing) {
                    existing.depth += (target - existing.depth) * -Math.expm1(-elapsed / 32);
                    continue;
                }
                const dents = active.get(pieceId) ?? [];
                if (dents.length === maximumDents) {
                    const index = dents.findIndex((d) => d.releasedAt !== undefined);
                    if (index < 0) continue;
                    dents.splice(index, 1);
                }
                const dent = { center: position, normal: unit(contact.normal), depth: target * 0.35 };
                dents.push(dent);
                active.set(pieceId, dents);
                held.set(position, dent);
            }
        }
        for (const [id, dents] of active) {
            const depths: number[] = [];
            for (let i = 0; i < dents.length;) {
                const dent = dents[i];
                const age = Math.max(0, timeMs - (dent.releasedAt ?? timeMs));
                if (dent.releasedAt !== undefined && age >= recoveryMs) {
                    dents.splice(i, 1);
                    continue;
                }
                const t = dent.releasedAt === undefined ? 0 : (7 * age) / recoveryMs;
                depths.push((dent.depth * ((1 + t) * Math.exp(-t) - releaseEnd)) / (1 - releaseEnd));
                i++;
            }
            for (const deform of surfaces.get(id)!) deform(dents, depths);
            if (!dents.length) active.delete(id);
        }
    }
    return { bind, update };
}
