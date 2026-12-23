import type { Node } from 'three/webgpu';
import { Vector4 } from 'three';
import { StorageBufferAttribute } from 'three/webgpu';
import { Fn, Loop, exp, float, instanceIndex, mat4, max, storage, uint, uniform, vec4, wgslFn } from 'three/tsl';
import type { ThreeCompute } from '@arcanumcube/arcanumcube/view';
import type { Constraint } from './lattice.js';
import type { GelInteraction, GelPhysics } from './options.js';

import { recoveryForce, solverRelaxation, solverStep as step, velocityDamping } from './solver-settings.js';

const project = wgslFn(`
fn gelProject(a: vec3f, b: vec3f, c: vec3f, d: vec3f, rest: f32, alpha: f32, lambda: f32, volume: bool) -> mat4x4f {
    let ab = b - a;
    let ac = c - a;
    let ad = d - a;
    var gA = vec3f(0);
    var gB = vec3f(0);
    var gC = vec3f(0);
    var gD = vec3f(0);
    var error = 0.0;
    if (volume) {
        gB = cross(ac, ad);
        gC = cross(ad, ab);
        gD = cross(ab, ac);
        gA = -(gB + gC + gD);
        error = dot(ab, gB) - rest;
    } else {
        let distance = length(ab);
        gB = ab / max(distance, 0.000001);
        gA = -gB;
        error = distance - rest;
    }
    let denominator = dot(gA, gA) + dot(gB, gB) + dot(gC, gC) + dot(gD, gD) + alpha;
    let delta = (-error - alpha * lambda) / max(denominator, 0.000001);
    return mat4x4f(vec4f(gA * delta, lambda + delta), vec4f(gB * delta, 0), vec4f(gC * delta, 0), vec4f(gD * delta, 0));
}
`) as (...args: Parameters<ReturnType<typeof wgslFn>>) => Node<'mat4'>;

export function createSolver(
    count: number,
    poseCount: number,
    initial: readonly Constraint[],
    physics: GelPhysics,
    interaction: GelInteraction,
) {
    const capacity = initial.length + 3 * count;
    const incidenceCapacity = initial.reduce((sum, item) => sum + item.nodes.length, 0) + 6 * count;
    const position = new StorageBufferAttribute(count, 4);
    const old = new StorageBufferAttribute(count, 4);
    const velocity = new StorageBufferAttribute(count, 4);
    const goal = new StorageBufferAttribute(count, 4);
    const poses = new StorageBufferAttribute(poseCount * 4, 4);
    const topology = new StorageBufferAttribute(capacity, 4);
    const constraintData = new StorageBufferAttribute(capacity, 4);
    const corrections = new StorageBufferAttribute(capacity * 4, 4);
    const spans = new StorageBufferAttribute(count, 2);
    const incidences = new StorageBufferAttribute(incidenceCapacity, 1);
    const p = storage(position, 'vec4', count);
    const last = storage(old, 'vec4', count);
    const v = storage(velocity, 'vec4', count);
    const target = storage(goal, 'vec4', count).toReadOnly();
    const indices = storage(topology, 'vec4', capacity).toReadOnly();
    const settings = storage(constraintData, 'vec4', capacity).toReadOnly();
    const delta = storage(corrections, 'vec4', capacity * 4);
    const range = storage(spans, 'vec2', count).toReadOnly();
    const links = storage(incidences, 'float', incidenceCapacity).toReadOnly();
    const contact = uniform(new Vector4());
    const normal = uniform(new Vector4());
    let constraintCount = 0;

    const integrate = Fn(() => {
        const current = p.element(instanceIndex).toVar();
        const rest = target.element(instanceIndex).xyz;
        const distanceSquared = rest.sub(contact.xyz).lengthSq();
        const falloff = exp(distanceSquared.mul(-1 / interaction.pressRadius ** 2)).add(
            exp(distanceSquared.mul(-0.26)).mul(0.16),
        );
        const pressed = rest.sub(normal.xyz.mul(falloff.mul(contact.w)));
        const aim = pressed.sub(current.xyz);
        const acceleration = aim.mul(recoveryForce(physics.recovery));
        last.element(instanceIndex).assign(current);
        p.element(instanceIndex).assign(
            vec4(current.xyz.add(v.element(instanceIndex).xyz.mul(step)).add(acceleration.mul(step ** 2)), 0),
        );
    })().compute(count);
    const clear = Fn(() => {
        delta.element(instanceIndex.mul(4)).assign(vec4(0));
    })().compute(capacity);
    const constrain = Fn(() => {
        const ids = indices.element(instanceIndex);
        const params = settings.element(instanceIndex);
        const index = instanceIndex.mul(4);
        const correction = mat4(
            project(
                p.element(ids.x.toUint()).xyz,
                p.element(ids.y.toUint()).xyz,
                p.element(ids.z.toUint()).xyz,
                p.element(ids.w.toUint()).xyz,
                params.x,
                params.y,
                delta.element(index).w,
                params.z.greaterThan(0),
            ),
        ).toVar() as unknown as { element(index: Node<'uint'>): Node<'vec4'> };
        delta.element(index).assign(correction.element(uint(0)));
        delta.element(index.add(1)).assign(correction.element(uint(1)));
        delta.element(index.add(2)).assign(correction.element(uint(2)));
        delta.element(index.add(3)).assign(correction.element(uint(3)));
    })().compute(capacity);
    const apply = Fn(() => {
        const span = range.element(instanceIndex);
        const start = span.x.toUint();
        const sum = vec4(0).toVar();
        Loop({ start: uint(0), end: span.y.toUint(), type: 'uint', condition: '<' }, ({ i }) => {
            sum.addAssign(delta.element(links.element(start.add(i)).toUint()));
        });
        const relaxation = max(float(1), span.y.mul(solverRelaxation));
        p.element(instanceIndex).addAssign(vec4(sum.xyz.div(relaxation), 0));
    })().compute(count);
    const finish = Fn(() => {
        const next = p
            .element(instanceIndex)
            .xyz.sub(last.element(instanceIndex).xyz)
            .mul(velocityDamping(physics.damping));
        const speed = max(float(1), next.length().div(8));
        v.element(instanceIndex).assign(vec4(next.div(speed), 0));
    })().compute(count);
    const kernels = [integrate, clear, constrain, apply, finish];

    return {
        position,
        old,
        velocity,
        goal,
        poses,
        contact: contact.value,
        normal: normal.value,
        buffers: [position, old, velocity, goal, poses, topology, constraintData, corrections, spans, incidences],
        updateConstraints(bonds: readonly Constraint[]) {
            const adjacency: number[][] = Array.from({ length: count }, () => []);
            const constraints = [...initial, ...bonds];
            constraintCount = constraints.length;
            for (const [id, constraint] of constraints.entries()) {
                const [a, b, c = a, d = a] = constraint.nodes;
                topology.setXYZW(id, a, b, c, d);
                constraintData.setXYZW(
                    id,
                    constraint.rest,
                    constraint.compliance / step ** 2,
                    constraint.nodes.length === 4 ? 1 : 0,
                    0,
                );
                constraint.nodes.forEach((node, lane) => adjacency[node].push(id * 4 + lane));
            }
            let cursor = 0;
            for (const [i, entries] of adjacency.entries()) {
                spans.setXY(i, cursor, entries.length);
                for (const value of entries) incidences.setX(cursor++, value);
            }
            for (const buffer of [topology, constraintData, spans, incidences]) buffer.needsUpdate = true;
        },
        advance(compute?: ThreeCompute) {
            if (!compute) throw new Error('GPU solver requires a compute dispatcher');
            compute(integrate);
            if (constraintCount) {
                clear.count = constrain.count = constraintCount;
                compute(clear);
                for (let i = 0; i < physics.iterations; i++) {
                    compute(constrain);
                    compute(apply);
                }
            }
            compute(finish);
        },
        dispose() {
            for (const kernel of kernels) kernel.dispatchEvent({ type: 'dispose' });
        },
    };
}
