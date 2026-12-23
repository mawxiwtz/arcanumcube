import { DoubleSide, MeshBasicNodeMaterial, StorageBufferAttribute } from 'three/webgpu';
import type { ThreeCompute } from '@arcanumcube/arcanumcube/view';
import { Fn, fract, instanceIndex, mix, positionLocal, storage, vertexIndex } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { CreateLightningCompute } from './lightning-batch.js';

export function createLightningCompute(compute: ThreeCompute): CreateLightningCompute {
    return (geometry, capacity) => {
        const axes = new StorageBufferAttribute(capacity, 4);
        const noise = new StorageBufferAttribute(capacity, 4);
        const offsets = new StorageBufferAttribute(capacity, 4);
        // Geometry owns these buffers so its disposal releases their GPU allocations.
        geometry.setAttribute('lightningAxes', axes);
        geometry.setAttribute('lightningNoise', noise);
        geometry.setAttribute('lightningOffsets', offsets);
        const axesBuffer = storage(axes, 'vec4', capacity).toReadOnly();
        const noiseBuffer = storage(noise, 'vec4', capacity).toReadOnly();
        const output = storage(offsets, 'vec4', capacity);
        const sample = (key: Node<'float'>, time: Node<'float'>) => {
            const tick = time.floor();
            const t = time.fract();
            const a = fract(fract(key.add(tick).mul(0.1031)).mul(17.713)).sub(0.5);
            const b = fract(fract(key.add(tick).add(1).mul(0.1031)).mul(17.713)).sub(0.5);
            return mix(a, b, t.mul(t).mul(t.mul(-2).add(3)));
        };
        const kernel = Fn(() => {
            const axis = axesBuffer.element(instanceIndex);
            const params = noiseBuffer.element(instanceIndex);
            const displacement = sample(params.x, axis.w).mul(params.y).add(sample(params.z, axis.w).mul(params.w));
            output.element(instanceIndex).assign(axis.mul(displacement));
        })().compute(capacity);
        const material = new MeshBasicNodeMaterial({
            transparent: true,
            vertexColors: true,
            depthWrite: false,
            toneMapped: false,
            side: DoubleSide,
            forceSinglePass: true,
        });
        material.positionNode = positionLocal.add(
            storage(offsets, 'vec4', capacity).toReadOnly().element(vertexIndex).xyz,
        );
        return {
            material,
            axes,
            noise,
            update(count) {
                for (const attribute of [axes, noise]) {
                    attribute.clearUpdateRanges();
                    attribute.addUpdateRange(0, count * 4);
                    attribute.needsUpdate = true;
                }
                kernel.count = count;
                compute(kernel);
            },
            dispose() {
                kernel.dispatchEvent({ type: 'dispose' });
                material.dispose();
            },
        };
    };
}
