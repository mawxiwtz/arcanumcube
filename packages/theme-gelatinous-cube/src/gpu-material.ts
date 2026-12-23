import type { Node } from 'three/webgpu';
import type { Texture } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
    attribute,
    mat4,
    normalLocal,
    positionLocal,
    storage,
    transformNormalToView,
    uint,
    varying,
    vec3,
    vec4,
    wgslFn,
} from 'three/tsl';
import type { createSolver } from './solver.js';

const interpolate = wgslFn(`
fn gelInterpolate(p000: vec3f, p100: vec3f, p010: vec3f, p110: vec3f,
    p001: vec3f, p101: vec3f, p011: vec3f, p111: vec3f, f: vec3f) -> mat4x4f {
    let a = mix(p000, p100, f.x);
    let b = mix(p010, p110, f.x);
    let c = mix(p001, p101, f.x);
    let d = mix(p011, p111, f.x);
    let x = mix(mix(p100 - p000, p110 - p010, f.y), mix(p101 - p001, p111 - p011, f.y), f.z);
    let y = mix(b - a, d - c, f.z);
    let z = mix(c, d, f.y) - mix(a, b, f.y);
    let p = mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
    return mat4x4f(vec4f(x, 0), vec4f(y, 0), vec4f(z, 0), vec4f(p, 1));
}
`) as (...args: Parameters<ReturnType<typeof wgslFn>>) => Node<'mat4'>;

export function createGelMaterial(
    solver: ReturnType<typeof createSolver>,
    resolution: number,
    color: number,
    roughness: number,
    opacity: number,
    emissiveIntensity: number,
    metalness: number,
    halfSize: number,
    envMap?: Texture | null,
    envMapIntensity = 1,
) {
    const material = new MeshStandardNodeMaterial({
        color,
        roughness,
        opacity,
        metalness,
        transparent: opacity < 1,
        depthWrite: opacity === 1,
        emissive: color,
        emissiveIntensity,
    });
    material.envMap = envMap ?? null;
    material.envMapIntensity = envMapIntensity;
    const positions = storage(solver.position, 'vec4', solver.position.count).toReadOnly();
    const poses = storage(solver.poses, 'vec4', solver.poses.count).toReadOnly();
    const grid = vec4(attribute('gelGrid', 'vec4'));
    const base = grid.x.toUint();
    const pose = grid.x
        .div(resolution ** 3)
        .floor()
        .toUint()
        .mul(4);
    const inverse = mat4(
        poses.element(pose),
        poses.element(pose.add(1)),
        poses.element(pose.add(2)),
        poses.element(pose.add(3)),
    );
    const z = resolution ** 2;
    const read = (offset: number) => positions.element(base.add(offset)).xyz;
    const shape = inverse.mul(
        mat4(
            interpolate(
                read(0),
                read(1),
                read(resolution),
                read(resolution + 1),
                read(z),
                read(z + 1),
                read(z + resolution),
                read(z + resolution + 1),
                grid.yzw,
            ),
        ),
    ) as Node<'mat4'> & { element(index: Node<'uint'>): Node<'vec4'> };
    const bounded = positionLocal.clamp(vec3(-halfSize), vec3(halfSize));
    material.positionNode = vec4(shape.element(uint(3))).xyz.add(positionLocal.sub(bounded));
    const xAxis = vec4(shape.element(uint(0))).xyz;
    const yAxis = vec4(shape.element(uint(1))).xyz;
    const zAxis = vec4(shape.element(uint(2))).xyz;
    const deformedNormal = yAxis
        .cross(zAxis)
        .mul(normalLocal.x)
        .add(zAxis.cross(xAxis).mul(normalLocal.y))
        .add(xAxis.cross(yAxis).mul(normalLocal.z))
        .normalize();
    material.normalNode = transformNormalToView(varying(deformedNormal)).normalize();
    return material;
}
