import { TWISTS, getTwistRule, type Vector } from '@arcanumcube/core';
import { multiply, transform, axes, scale, cross } from '@arcanumcube/arcanumcube/pose';
import type { CubeHit, CubeView } from '@arcanumcube/arcanumcube/view';
import type { WebGPUCamera } from '@arcanumcube/arcanumcube/webgpu';
import { Controls, type Target, type SceneControlsOptions as SceneOptions } from './controls.js';
export type { CubeControlsOptions } from './controls.js';
export interface CubeTarget extends Target {
    readonly view: CubeView & { camera?: WebGPUCamera };
}
export type SceneControlsOptions = SceneOptions<CubeTarget, WebGPUCamera>;
export class CubeControls extends Controls<CubeTarget, WebGPUCamera> {
    protected select(cubes: readonly CubeTarget[], camera: WebGPUCamera, x: number, y: number) {
        const ray = camera.getRay(x, y);
        let selected: { cube: CubeTarget; hit: CubeHit } | undefined;
        for (const cube of cubes) {
            const hit = cube.view.pick(ray);
            if (
                hit &&
                (!selected ||
                    (hit.intersection && !selected.hit.intersection) ||
                    (!!hit.intersection === !!selected.hit.intersection && hit.distance < selected.hit.distance))
            )
                selected = { cube, hit };
        }
        if (!selected) return;
        const { cube, hit } = selected;
        const m = multiply(camera.viewProjectionMatrix, cube.view.getWorldMatrix(new Float32Array(16)));
        const project = (p: Vector) => scale(transform(m, p), 1 / (m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]));
        const center = project([0, 0, 0]);
        const candidates = TWISTS.flatMap((move) => {
            const { axis, layer, turns } = getTwistRule(move);
            if (move.length !== 1 || hit.position[axis] !== layer || hit.normal[axis] !== 0) return [];
            const end = project(cross(scale(axes[axis], turns), hit.normal));
            return [{ move, direction: { x: end[0] - center[0], y: end[1] - center[1] } }];
        });
        return { cube, hit, candidates };
    }
}
