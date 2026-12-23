import * as THREE from 'three';
import type { Lightning, LightningProfile } from './lightning-types.js';

const maxStrokes = 24;
const maxSegments = 16;
const coats = [
    { color: 'outerGlowColor', width: 1, opacity: 0.17 },
    { color: 'innerGlowColor', width: 0.46, opacity: 0.39 },
    { color: 'coreColor', width: 0, opacity: 1 },
] as const;
const capacity = maxStrokes * maxSegments * coats.length * 6;

export interface LightningCompute {
    readonly material: THREE.Material;
    /** Two four-component attributes describing the direction and animated noise per vertex. */
    readonly axes: THREE.BufferAttribute;
    readonly noise: THREE.BufferAttribute;
    update(count: number): void;
    dispose(): void;
}

export type CreateLightningCompute = (geometry: THREE.BufferGeometry, capacity: number) => LightningCompute;

function fraction(value: number): number {
    return value - Math.floor(value);
}

function noiseAt(key: number, time: number): number {
    const tick = Math.floor(time);
    const t = time - tick;
    const a = fraction(fraction((key + tick) * 0.1031) * 17.713) - 0.5;
    const b = fraction(fraction((key + tick + 1) * 0.1031) * 17.713) - 0.5;
    return THREE.MathUtils.lerp(a, b, t * t * (3 - 2 * t));
}

export function createLightningBatch(createCompute?: CreateLightningCompute) {
    const geometry = new THREE.BufferGeometry();
    const positions = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const colors = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', positions);
    geometry.setAttribute('color', colors);
    const cpuMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        vertexColors: true,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
    });
    let compute: LightningCompute | undefined;
    try {
        compute = createCompute?.(geometry, capacity);
    } catch {
        // The standard material and CPU geometry remain usable on either backend.
    }
    const gpu = compute;
    const mesh = new THREE.Mesh(geometry, gpu?.material ?? cpuMaterial);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;

    const direction = new THREE.Vector3();
    const jitterAxis = new THREE.Vector3();
    const branchEnd = new THREE.Vector3();
    const branchStart = new THREE.Vector3();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const side = new THREE.Vector3();
    const eye = new THREE.Vector3();
    const tint = new THREE.Color();
    let vertexIndex = 0;
    let strokes = 0;

    function vertex(
        point: THREE.Vector3,
        width: number,
        opacity: number,
        key: number,
        weight: number,
        parentKey: number,
        parentWeight: number,
        time: number,
    ): void {
        const delta = compute ? 0 : noiseAt(key, time) * weight + noiseAt(parentKey, time) * parentWeight;
        positions.setXYZ(
            vertexIndex,
            point.x + side.x * width + jitterAxis.x * delta,
            point.y + side.y * width + jitterAxis.y * delta,
            point.z + side.z * width + jitterAxis.z * delta,
        );
        colors.setXYZW(vertexIndex, tint.r, tint.g, tint.b, opacity);
        if (compute) {
            compute.axes.setXYZW(vertexIndex, jitterAxis.x, jitterAxis.y, jitterAxis.z, time);
            compute.noise.setXYZW(vertexIndex, key, weight, parentKey, parentWeight);
        }
        vertexIndex++;
    }

    function stroke(
        from: THREE.Vector3,
        to: THREE.Vector3,
        camera: THREE.Vector3,
        style: LightningProfile,
        segments: number,
        key: number,
        opacity: number,
        widthScale: number,
        parentKey = 0,
        parentWeight = 0,
        taperFrom = 0,
        taperTo = 1,
    ): void {
        if (strokes >= maxStrokes) return;
        const length = from.distanceTo(to);
        const time = style.noiseTime % 1024;
        eye.subVectors(camera, from);
        side.subVectors(to, from).cross(eye).normalize();
        if (side.lengthSq() === 0) return;
        strokes++;
        for (const coat of coats) {
            tint.setHex(style[coat.color]);
            const halfWidth = (coat.width ? style.glowWidth * coat.width : style.coreWidth) * widthScale * 0.5;
            if (halfWidth <= 0) continue;
            for (let i = 0; i < segments; i++) {
                const t1 = i / segments;
                const t2 = (i + 1) / segments;
                a.lerpVectors(from, to, t1);
                b.lerpVectors(from, to, t2);
                const width1 = halfWidth * (1 - THREE.MathUtils.lerp(taperFrom, taperTo, t1) * 0.7);
                const width2 = halfWidth * (1 - THREE.MathUtils.lerp(taperFrom, taperTo, t2) * 0.7);
                const weight1 = length * Math.sin(Math.PI * t1) * style.roughness;
                const weight2 = length * Math.sin(Math.PI * t2) * style.roughness;
                const key1 = key + i * 7;
                const key2 = key1 + 7;
                const inherited1 = parentWeight * (1 - t1);
                const inherited2 = parentWeight * (1 - t2);
                const alpha = opacity * coat.opacity;
                vertex(a, -width1, alpha, key1, weight1, parentKey, inherited1, time);
                vertex(a, width1, alpha, key1, weight1, parentKey, inherited1, time);
                vertex(b, width2, alpha, key2, weight2, parentKey, inherited2, time);
                vertex(a, -width1, alpha, key1, weight1, parentKey, inherited1, time);
                vertex(b, width2, alpha, key2, weight2, parentKey, inherited2, time);
                vertex(b, -width2, alpha, key2, weight2, parentKey, inherited2, time);
            }
        }
    }

    return {
        mesh,
        begin() {
            vertexIndex = 0;
            strokes = 0;
        },
        add(
            effect: Lightning,
            style: LightningProfile,
            from: THREE.Vector3,
            to: THREE.Vector3,
            camera: THREE.Vector3,
            normal: THREE.Vector3 | undefined,
            remaining: number,
            taperFrom = 0,
            taperTo = 1,
        ) {
            if (strokes >= maxStrokes) return;
            const length = direction.subVectors(to, from).length();
            if (length < 0.00001) return;
            direction.divideScalar(length);
            jitterAxis.crossVectors(normal ?? eye.subVectors(camera, from), direction).normalize();
            if (jitterAxis.lengthSq() === 0) return;
            const segments = THREE.MathUtils.clamp(Math.floor(style.segments), 2, maxSegments);
            const key = ((effect.seed ?? 1) >>> 0) % 4096;
            const opacity = THREE.MathUtils.clamp(effect.intensity ?? 1, 0, 1);
            stroke(from, to, camera, style, segments, key, opacity, 1, 0, 0, taperFrom, taperTo);
            const branches = Math.min(4, style.branches);
            for (let i = 0; i < branches && strokes + remaining < maxStrokes; i++) {
                const index = Math.max(1, Math.floor(((i + 1) * segments) / (branches + 1)));
                const t = index / segments;
                const sign = (key + i) % 2 ? 1 : -1;
                const size = length * style.branchLength * (1 - t * 0.4);
                if (size <= 0.00001) break;
                branchStart.lerpVectors(from, to, t);
                branchEnd
                    .copy(branchStart)
                    .addScaledVector(direction, size)
                    .addScaledVector(jitterAxis, sign * size * 0.85);
                stroke(
                    branchStart,
                    branchEnd,
                    camera,
                    style,
                    Math.max(2, segments >> 1),
                    key + (i + 1) * 97,
                    opacity * 0.7,
                    0.62,
                    key + index * 7,
                    length * Math.sin(Math.PI * t) * style.roughness,
                );
            }
        },
        flush() {
            mesh.visible = vertexIndex > 0;
            if (!mesh.visible) return;
            geometry.setDrawRange(0, vertexIndex);
            positions.clearUpdateRanges();
            positions.addUpdateRange(0, vertexIndex * 3);
            positions.needsUpdate = true;
            colors.clearUpdateRanges();
            colors.addUpdateRange(0, vertexIndex * 4);
            colors.needsUpdate = true;
            if (compute) {
                try {
                    compute.update(vertexIndex);
                } catch {
                    for (let i = 0; i < vertexIndex; i++) {
                        const time = compute.axes.getW(i);
                        const delta =
                            noiseAt(compute.noise.getX(i), time) * compute.noise.getY(i) +
                            noiseAt(compute.noise.getZ(i), time) * compute.noise.getW(i);
                        positions.setXYZ(
                            i,
                            positions.getX(i) + compute.axes.getX(i) * delta,
                            positions.getY(i) + compute.axes.getY(i) * delta,
                            positions.getZ(i) + compute.axes.getZ(i) * delta,
                        );
                    }
                    mesh.material = cpuMaterial;
                    compute = undefined;
                }
            }
        },
        dispose() {
            mesh.removeFromParent();
            geometry.dispose();
            cpuMaterial.dispose();
            gpu?.dispose();
        },
    };
}
