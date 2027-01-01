import { Matrix4, Raycaster, Vector2, type Camera } from 'three';
import type { CubeView, CubeHit } from '@arcanumcube/arcanumcube/three';
import { projectDragCandidates } from './drag-projection.js';
import { Controls, type Target, type SceneControlsOptions as SceneOptions } from './controls.js';
export type { CubeControlsOptions } from './controls.js';
export interface CubeTarget extends Target {
    readonly view: CubeView;
}
export type SceneControlsOptions = SceneOptions<CubeTarget, Camera>;
export class CubeControls extends Controls<CubeTarget, Camera> {
    readonly #ray = new Raycaster();
    protected select(cubes: readonly CubeTarget[], camera: Camera, x: number, y: number) {
        camera.updateWorldMatrix(true, false);
        this.#ray.setFromCamera(new Vector2(x, y), camera);
        let selected: { cube: CubeTarget; hit: CubeHit } | undefined;
        for (const cube of cubes) {
            const hit = cube.view.pick(this.#ray);
            if (!hit) continue;
            // A real surface wins over a fallback hit through a gap.
            if (
                !selected ||
                (hit.intersection && !selected.hit.intersection) ||
                (!!hit.intersection === !!selected.hit.intersection && hit.distance < selected.hit.distance)
            ) {
                selected = { cube, hit };
            }
        }
        if (!selected) return;
        const { cube, hit } = selected;
        const candidates = projectDragCandidates(
            hit.position,
            hit.normal,
            camera,
            cube.view.getWorldMatrix(new Matrix4()),
        );
        return {
            cube,
            candidates,
            hit: {
                pieceId: hit.pieceId,
                intersection: hit.intersection,
                piecePoint: hit.piecePoint.toArray(),
                pieceNormal: hit.pieceNormal.toArray(),
            },
        };
    }
}
