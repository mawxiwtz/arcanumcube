import { equal, ok, throws } from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { Box3, Matrix4, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { ArcanumCube } from '../../arcanumcube/test/scene-cube.js';
import { createPointerCanvas } from '../../arcanumcube/test/pointer-canvas.js';
import { CubeControls } from '../src/three.js';

async function setup(t: TestContext) {
    const { canvas } = createPointerCanvas(320, 320, 20, 40);
    const camera = new PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.z = 9;
    const front = new ArcanumCube({ twist: { settleDurationMs: 0, commitAngle: Math.PI / 6 } });
    const back = new ArcanumCube({ twist: { settleDurationMs: 0 } });
    back.object.position.z = -4;
    await Promise.all([front.init(), back.init()]);
    const controls = new CubeControls({ canvas, camera, cubes: () => [back, front], autoConnect: false });
    t.after(() => {
        controls.dispose();
        front.dispose();
        back.dispose();
    });
    return { front, back, controls, canvas };
}
function pointer(type: string, clientX = 180, timeStamp = 1, pointerId = 1) {
    return { type, clientX, clientY: 200, pointerId, button: 0, pointerType: 'mouse', timeStamp } as PointerEvent;
}
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test('selection uses distance, visibility and cube-specific thresholds, with configurable sensitivity', async (t) => {
    const { front, back, controls } = await setup(t);
    equal(controls.pointerDown(pointer('pointerdown')), true);
    equal(controls.activeCube, front);
    controls.pointerMove(pointer('pointermove', 220));
    controls.pointerUp(pointer('pointerup', 220));
    await settle();
    equal(front.historyLength, 0);
    controls.sensitivity = 2;
    controls.pointerDown(pointer('pointerdown'));
    controls.pointerMove(pointer('pointermove', 220));
    controls.pointerUp(pointer('pointerup', 220));
    await settle();
    equal(front.historyLength, 1);
    equal(back.historyLength, 0);
    front.object.visible = false;
    controls.pointerDown(pointer('pointerdown'));
    equal(controls.activeCube, back);
    controls.enabled = false;
    equal(controls.active, false);
    equal(controls.pointerDown(pointer('pointerdown')), false);
    await back.twist('R');
    throws(() => {
        controls.sensitivity = 0;
    }, RangeError);
});

test('release ignores stale coordinates, drags returning to origin and clicks without motion', async (t) => {
    const { front, controls } = await setup(t);
    for (const mode of ['stale', 'origin', 'click', 'retreat', 'second', 'reset']) {
        controls.pointerDown(pointer('pointerdown'));
        if (mode !== 'click') controls.pointerMove(pointer('pointermove', mode === 'stale' ? 185 : 290, 10));
        if (mode === 'origin') controls.pointerMove(pointer('pointermove', 180, 11));
        if (mode === 'retreat') controls.pointerMove(pointer('pointermove', 185, 11));
        if (mode === 'second') controls.pointerDown(pointer('pointerdown', 180, 12, 2));
        if (mode === 'reset') await front.reset();
        controls.pointerUp(pointer('pointerup', mode === 'retreat' ? 185 : 290, mode === 'stale' ? 9 : 12));
        await settle();
        equal(controls.active, false);
        equal(front.historyLength, 0, mode);
    }
});

test('the view provides model-space bounds, piece transforms and a logical hit through gaps', async (t) => {
    const { front } = await setup(t);
    front.object.position.x = 3;
    const { view } = front;
    const bounds = view.getBounds(new Box3());
    ok(bounds.containsPoint(new Vector3(0, 0, 1)));
    const world = view.getWorldMatrix(new Matrix4());
    equal(world.elements[12], 3);
    const hit = view.pick(new Raycaster(new Vector3(3 + view.pieceSpacing / 2, 0, 8), new Vector3(0, 0, -1)));
    ok(hit);
    equal(hit.face, 'F');
    equal(hit.intersection, undefined);
    ok(Math.abs(hit.localPoint.x - view.pieceSpacing / 2) < 1e-6);
    const matrix = new Matrix4();
    ok(view.getPieceMatrix(hit.pieceId, matrix));
    ok(hit.piecePoint.clone().applyMatrix4(matrix).distanceTo(hit.localPoint) < 1e-6);
    equal(view.getPieceMatrix(-1, matrix), false);
});

test('disconnect, disable, blur and disposal release DOM capture and restore touch behavior', async (t) => {
    const { controls, canvas, front } = await setup(t);
    canvas.style.touchAction = 'pan-y';
    function down() {
        canvas.dispatchEvent(
            Object.assign(new Event('pointerdown', { cancelable: true }), {
                clientX: 180,
                clientY: 200,
                pointerType: 'touch',
                pointerId: 1,
                button: 0,
            }),
        );
    }
    down();
    equal(controls.active, false);
    controls.connect();
    controls.connect();
    down();
    equal(controls.activeCube, front);
    equal(canvas.hasPointerCapture(1), true);
    controls.enabled = false;
    equal(canvas.style.touchAction, 'pan-y');
    equal(canvas.hasPointerCapture(1), false);
    controls.enabled = true;
    down();
    equal(controls.active, true);
    canvas.ownerDocument.defaultView!.dispatchEvent(new Event('blur'));
    equal(controls.active, false);
    equal(canvas.hasPointerCapture(1), false);
    down();
    controls.disconnect();
    equal(canvas.style.touchAction, 'pan-y');
    equal(controls.active, false);
    down();
    equal(controls.active, false);
    controls.connect();
    down();
    equal(controls.active, true);
    controls.dispose();
    equal(canvas.hasPointerCapture(1), false);
    equal(canvas.style.touchAction, 'pan-y');
    throws(() => controls.connect(), /disposed/);
});
