import { Matrix4, Vector3 } from 'three';
import type { Camera } from 'three';
import { getTwistRule, TWISTS } from '@arcanumcube/core';
import type { Vector } from '@arcanumcube/core';
import type { DragCandidate } from './drag-turn.js';

const layerTurns = TWISTS.filter((move) => move.length === 1).map((move) => ({ move, ...getTwistRule(move) }));

export function projectDragCandidates(
    position: Vector,
    faceNormal: Vector3,
    camera: Camera,
    cubeToWorld: Matrix4,
): DragCandidate[] {
    const cubeToView = new Matrix4().multiplyMatrices(camera.matrixWorldInverse, cubeToWorld);
    const cubeToClip = new Matrix4().multiplyMatrices(camera.projectionMatrix, cubeToView);
    const center = new Vector3().applyMatrix4(cubeToClip);
    return layerTurns.flatMap(({ move, axis, layer, turns }) => {
        if (position[axis] !== layer || faceNormal.getComponent(axis) !== 0) return [];
        // Use the face normal as the lever arm so every point on the sticker has the same drag directions.
        const tangent = new Vector3().setComponent(axis, turns).cross(faceNormal);
        const end = tangent.applyMatrix4(cubeToClip);
        return [
            {
                move,
                direction: { x: end.x - center.x, y: end.y - center.y },
            },
        ];
    });
}
