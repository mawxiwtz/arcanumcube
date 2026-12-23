import { BufferAttribute, Vector3, Vector4 } from 'three';
import type { ThreeCompute } from '@arcanumcube/arcanumcube/view';
import type { Constraint } from './lattice.js';
import type { GelInteraction, GelPhysics } from './options.js';
import { recoveryForce, solverRelaxation, solverStep as step, velocityDamping } from './solver-settings.js';

const attribute = (count: number) => new BufferAttribute(new Float32Array(count * 4), 4);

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
    const contact = new Vector4();
    const normal = new Vector4();
    const last = new Float32Array(count * 4);
    const sums = new Float32Array(count * 4);
    const degrees = new Uint8Array(count);
    const multipliers = new Float32Array(initial.length + count * 3);
    const gradients = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    const ab = new Vector3();
    const ac = new Vector3();
    const ad = new Vector3();
    const a = new Vector3();
    let constraints = initial;
    const iterations = Math.min(physics.iterations, 4);

    function contribute(index: number, constraint: Constraint): void {
        const [ia, ib, ic, id] = constraint.nodes;
        a.fromBufferAttribute(position, ia);
        ab.fromBufferAttribute(position, ib).sub(a);
        const [ga, gb, gc, gd] = gradients;
        let error: number;
        if (constraint.nodes.length === 4) {
            ac.fromBufferAttribute(position, ic).sub(a);
            ad.fromBufferAttribute(position, id).sub(a);
            gb.crossVectors(ac, ad);
            gc.crossVectors(ad, ab);
            gd.crossVectors(ab, ac);
            ga.copy(gb).add(gc).add(gd).negate();
            error = ab.dot(gb) - constraint.rest;
        } else {
            const distance = ab.length();
            gb.copy(ab).divideScalar(Math.max(distance, 0.000001));
            ga.copy(gb).negate();
            gc.set(0, 0, 0);
            gd.set(0, 0, 0);
            error = distance - constraint.rest;
        }
        const alpha = constraint.compliance / (step * step);
        const denominator = ga.lengthSq() + gb.lengthSq() + gc.lengthSq() + gd.lengthSq() + alpha;
        const lambda = multipliers[index];
        const delta = (-error - alpha * lambda) / Math.max(denominator, 0.000001);
        multipliers[index] = lambda + delta;
        for (let lane = 0; lane < constraint.nodes.length; lane++) {
            const offset = constraint.nodes[lane] * 4;
            const gradient = gradients[lane];
            sums[offset] += gradient.x * delta;
            sums[offset + 1] += gradient.y * delta;
            sums[offset + 2] += gradient.z * delta;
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
        advance(_compute?: ThreeCompute) {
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
