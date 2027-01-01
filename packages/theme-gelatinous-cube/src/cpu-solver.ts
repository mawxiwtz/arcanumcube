import type { Constraint } from './lattice.js';
import type { GelInteraction, GelPhysics } from './options.js';
import { recoveryForce, solverRelaxation, solverStep as step, velocityDamping } from './solver-settings.js';

function attribute(count: number) {
    const array = new Float32Array(count * 4);
    return {
        array,
        needsUpdate: false,
        setXYZW(i: number, x: number, y: number, z: number, w: number) {
            array.set([x, y, z, w], 4 * i);
        },
    };
}
function vector() {
    return {
        x: 0,
        y: 0,
        z: 0,
        w: 0,
        set(x: number, y: number, z: number, w: number) {
            this.x = x;
            this.y = y;
            this.z = z;
            this.w = w;
        },
    };
}

export function createCpuSolver(
    count: number,
    poseCount: number,
    initial: readonly Constraint[],
    physics: GelPhysics,
    interaction: GelInteraction,
) {
    const position = attribute(count);
    const goal = attribute(count);
    const velocity = attribute(count);
    const poses = attribute(poseCount * 4);
    const contact = vector();
    const normal = vector();
    const last = new Float32Array(count * 4);
    const sums = new Float32Array(count * 4);
    const degrees = new Uint8Array(count);
    const multipliers = new Float32Array(initial.length + count * 3);
    const gradients = new Float64Array(12);
    const edges = new Float64Array(9);
    let constraints = initial;
    const iterations = Math.min(physics.iterations, 4);

    function contribute(index: number, constraint: Constraint): void {
        const { nodes } = constraint;
        const p = position.array;
        for (let i = 1; i < nodes.length; i++)
            for (let j = 0; j < 3; j++) edges[(i - 1) * 3 + j] = p[nodes[i] * 4 + j] - p[nodes[0] * 4 + j];
        let error: number;
        if (nodes.length === 4) {
            // Volume gradients of the tetrahedron, using the cyclic cross products.
            for (let lane = 0; lane < 3; lane++) {
                const b = ((lane + 1) % 3) * 3,
                    c = ((lane + 2) % 3) * 3;
                for (let j = 0; j < 3; j++) {
                    const x = (j + 1) % 3,
                        y = (j + 2) % 3;
                    gradients[(lane + 1) * 3 + j] = edges[b + x] * edges[c + y] - edges[b + y] * edges[c + x];
                }
            }
            for (let j = 0; j < 3; j++) gradients[j] = -gradients[j + 3] - gradients[j + 6] - gradients[j + 9];
            error = edges[0] * gradients[3] + edges[1] * gradients[4] + edges[2] * gradients[5] - constraint.rest;
        } else {
            const distance = Math.sqrt(edges[0] ** 2 + edges[1] ** 2 + edges[2] ** 2);
            for (let j = 0; j < 3; j++) {
                gradients[j + 3] = edges[j] / Math.max(distance, 0.000001);
                gradients[j] = -gradients[j + 3];
            }
            error = distance - constraint.rest;
        }
        const alpha = constraint.compliance / (step * step);
        let denominator = alpha;
        for (let i = 0; i < nodes.length * 3; i++) denominator += gradients[i] ** 2;
        const lambda = multipliers[index];
        const delta = (-error - alpha * lambda) / Math.max(denominator, 0.000001);
        multipliers[index] = lambda + delta;
        for (let lane = 0; lane < constraint.nodes.length; lane++) {
            const offset = constraint.nodes[lane] * 4;
            for (let j = 0; j < 3; j++) sums[offset + j] += gradients[3 * lane + j] * delta;
        }
    }

    return {
        position,
        goal,
        velocity,
        poses,
        contact,
        normal,
        updateConstraints(bonds: readonly Constraint[]) {
            constraints = [...initial, ...bonds];
            degrees.fill(0);
            for (const constraint of constraints) {
                for (const node of constraint.nodes) degrees[node]++;
            }
        },
        advance() {
            const p = position.array;
            const g = goal.array;
            const v = velocity.array;
            const recovery = recoveryForce(physics.recovery) * step * step;
            last.set(p);
            for (let i = 0; i < p.length; i += 4) {
                let press = 0;
                if (contact.w > 0) {
                    const distance =
                        (g[i] - contact.x) ** 2 + (g[i + 1] - contact.y) ** 2 + (g[i + 2] - contact.z) ** 2;
                    press =
                        contact.w *
                        (Math.exp(distance * (-1 / interaction.pressRadius ** 2)) + Math.exp(distance * -0.26) * 0.16);
                }
                p[i] += v[i] * step + (g[i] - normal.x * press - p[i]) * recovery;
                p[i + 1] += v[i + 1] * step + (g[i + 1] - normal.y * press - p[i + 1]) * recovery;
                p[i + 2] += v[i + 2] * step + (g[i + 2] - normal.z * press - p[i + 2]) * recovery;
            }
            multipliers.fill(0, 0, constraints.length);
            for (let iteration = 0; constraints.length && iteration < iterations; iteration++) {
                sums.fill(0);
                for (let i = 0; i < constraints.length; i++) contribute(i, constraints[i]);
                for (let i = 0; i < count; i++) {
                    const offset = i * 4;
                    const factor = 1 / Math.max(1, degrees[i] * solverRelaxation);
                    p[offset] += sums[offset] * factor;
                    p[offset + 1] += sums[offset + 1] * factor;
                    p[offset + 2] += sums[offset + 2] * factor;
                }
            }
            const damping = velocityDamping(physics.damping);
            for (let i = 0; i < p.length; i += 4) {
                const x = (p[i] - last[i]) * damping;
                const y = (p[i + 1] - last[i + 1]) * damping;
                const z = (p[i + 2] - last[i + 2]) * damping;
                const speed = Math.max(1, Math.sqrt(x * x + y * y + z * z) / 8);
                v[i] = x / speed;
                v[i + 1] = y / speed;
                v[i + 2] = z / speed;
            }
        },
    };
}
