import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { projectDragCandidates } from '../src/drag-projection.js';
import { createDragTurn } from '../src/drag-turn.js';

const camera = new PerspectiveCamera(35, 800 / 600, 0.1, 100);
camera.position.set(6.24, 4.26, 6.24);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();
const project = (point: Vector3) => point.clone().project(camera);
const cubeToWorld = new Matrix4();
const viewport = { width: 800, height: 600 };

test('each sticker face selects only the two layers whose axes lie in its plane', () => {
    const position = [1, -1, 0] as const;
    const cases = [
        { face: new Vector3(1, 0, 0), moves: ['D', 'S'] },
        { face: new Vector3(0, -1, 0), moves: ['R', 'S'] },
        { face: new Vector3(0, 0, 1), moves: ['R', 'D'] },
    ];
    for (const { face, moves } of cases) {
        deepStrictEqual(
            projectDragCandidates(position, face, camera, cubeToWorld).map(({ move }) => move),
            moves,
        );
        const positive = projectDragCandidates(position, face, camera, cubeToWorld);
        const negative = projectDragCandidates(position, face.clone().negate(), camera, cubeToWorld);
        for (const [index, { direction }] of positive.entries()) {
            const opposite = negative[index].direction;
            ok(Math.abs(direction.x * opposite.y - direction.y * opposite.x) < 1e-12);
            ok(direction.x * opposite.x + direction.y * opposite.y < 0);
        }
    }
});

test('a drag on the right sticker chooses the same layer and direction throughout the sticker', () => {
    const candidates = projectDragCandidates([1, -1, -1], new Vector3(1, 0, 0), camera, cubeToWorld);
    const displacements = [
        { tangent: new Vector3(0, 0, -1), move: 'D' },
        { tangent: new Vector3(0, 0, 1), move: "D'" },
        { tangent: new Vector3(0, 1, 0), move: 'B' },
    ];
    for (const point of [new Vector3(1.56, -1.35, -1.35), new Vector3(1.56, -0.8, -0.8)]) {
        const start = project(point);
        const origin = { x: (start.x * viewport.width) / 2, y: (-start.y * viewport.height) / 2 };
        const drag = createDragTurn(origin, candidates, viewport);
        for (const { tangent, move } of displacements) {
            const direction = project(tangent);
            const end = {
                x: origin.x + (direction.x * viewport.width) / 5,
                y: origin.y - (direction.y * viewport.height) / 5,
            };
            equal(drag(end)?.move, move);
        }
    }
});
