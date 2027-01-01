import { deepEqual, equal, ok, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { LineSegments, Matrix4, Mesh, PerspectiveCamera, Raycaster, Scene, ShaderMaterial, Vector3 } from 'three';
import type { WebGLRenderTarget } from 'three';
import { ArcanumCube } from '../../arcanumcube/test/scene-cube.js';
import { inspectModel } from '../../arcanumcube/test/inspect-model.js';
import { crystalTheme } from '../src/index.js';
import { absorption, defaultColors } from '../src/model.js';

test('Crystal validates optical parameters', () => {
    equal(crystalTheme().id, 'crystal');
    for (const ior of [0.9, Infinity, NaN]) throws(() => crystalTheme({ ior }), RangeError);
    for (const clarity of [-0.1, 1.01, Infinity, NaN]) throws(() => crystalTheme({ clarity }), RangeError);
    for (const density of [-1, Infinity, NaN]) throws(() => crystalTheme({ density }), RangeError);
});

test('clarity defaults to physical Fresnel and reaches the shader independently of absorption', async () => {
    for (const clarity of [undefined, 0, 0.5, 1]) {
        const cube = new ArcanumCube({ theme: crystalTheme({ clarity }) });
        try {
            await cube.init();
            const volume = inspectModel(cube).root.children.find((o) => o instanceof Mesh);
            ok(volume instanceof Mesh && volume.material instanceof ShaderMaterial);
            const { uniforms } = volume.material;
            equal(uniforms.clarity.value, clarity ?? 0);
            equal(uniforms.settings.value.x, 1.5);
            const { data, width } = uniforms.poses.value.image;
            const front = cube.getSnapshot().pieces.find((p) => p.home[2] === 1)!;
            const offset = (front.id * width + 8) * 4;
            deepEqual(data.slice(offset, offset + 3), new Float32Array(absorption(defaultColors[1], 1)));
        } finally {
            cube.dispose();
        }
    }
});

test('front sticker absorption preserves white and scales optical depth with density', () => {
    const transmission = (hex: number, density: number) => absorption(hex, density).map((x) => Math.exp(-x));
    deepEqual(transmission(defaultColors[0], 1), [1, 1, 1]);
    for (const color of defaultColors) {
        deepEqual(transmission(color, 0), [1, 1, 1]);
        const doubled = transmission(color, 2);
        transmission(color, 1).forEach((t, i) => {
            ok(t > 0 && t <= 1);
            ok(Math.abs(t ** 2 - doubled[i]) < 1e-8);
        });
    }
    const red = transmission(0xff0000, 1);
    equal(red[0], 1);
    ok(red[1] < 0.1 && red[2] === red[1]);
});

test('one optical volume tracks the turn pivot while sticker IDs stay in local coordinates', async () => {
    const cube = new ArcanumCube({ theme: crystalTheme() });
    try {
        await cube.init();
        const model = inspectModel(cube);
        equal(model.groups.size, 27);
        equal(model.pickables.length, 80);
        ok(model.pickables.every((m) => m instanceof Mesh && !m.material.visible));
        const volume = model.root.children.find((m) => m instanceof Mesh);
        ok(volume instanceof Mesh && volume.material instanceof ShaderMaterial);
        const tex = volume.material.uniforms.poses.value;
        const data: Float32Array = tex.image.data;
        const ray = new Raycaster(new Vector3(0, 0, 10), new Vector3(0, 0, -1));
        const picked = cube.view.pick(ray);
        equal(picked?.color, 1);
        const corner = cube.getSnapshot().pieces.find((p) => p.home.every((c) => c === 1))!;
        const core = cube.getSnapshot().pieces.find((p) => p.kind === 'axis')!;
        const stride = tex.image.width * 4;
        const offset = corner.id * stride;
        const label = data.slice(offset + 20, offset + stride);
        deepEqual(Array.from(label.slice(0, 3)), [1, 1, 1]);
        // The positive Y sticker is clear. X and Z filter the transmitted light.
        ok(label.slice(8, 11).every((x) => x === 0));
        deepEqual(label.slice(4, 7), new Float32Array(absorption(defaultColors[2], 1)));
        deepEqual(label.slice(12, 15), new Float32Array(absorption(defaultColors[1], 1)));
        ok(data.slice(core.id * stride + 20, (core.id + 1) * stride).every((x) => x === 0));
        const checkPose = () => {
            const pose = new Matrix4();
            ok(cube.view.getPieceMatrix(corner.id, pose));
            const actual = new Matrix4().fromArray([...data.slice(offset + 8, offset + 20), 0, 0, 0, 1]).transpose();
            const identity = actual.multiply(pose);
            ok(identity.elements.every((x, i) => Math.abs(x - Number(i % 5 === 0)) < 1e-6));
            deepEqual(data.slice(offset + 20, offset + stride), label);
        };
        checkPose();
        const before = data.slice(offset, offset + 20);
        const session = cube.beginTwist()!;
        session.preview('R', 0.5);
        cube.update(100);
        checkPose();
        ok(before.some((x, i) => x !== data[offset + i]));
        session.cancel();
        await cube.twist('U', { durationMs: 0 });
        cube.update(200);
        checkPose();
    } finally {
        cube.dispose();
    }
});

test('the grid tracks committed permutations and follows only the active slice during a preview', async () => {
    const cube = new ArcanumCube({ theme: crystalTheme({ layout: { pieceSpacing: 1.2 } }) });
    await cube.init();
    try {
        const volume = inspectModel(cube).root.children.find((o) => o instanceof Mesh);
        ok(volume instanceof Mesh && volume.material instanceof ShaderMaterial);
        const { poses, grid, turnAxis } = volume.material.uniforms;
        const { data, width } = poses.value.image;
        function checkCells() {
            for (const { id, position } of cube.getSnapshot().pieces) {
                const [x, y, z] = position;
                const slot = x + 1 + 3 * (y + 1) + 9 * (z + 1);
                equal(data[slot * width * 4 + 3], id);
            }
        }
        await cube.twist(['R', 'M', 'B', 'U'], { durationMs: 0 });
        checkCells();
        const session = cube.beginTwist()!;
        let time = 0;
        for (const move of ['U', 'F', 'R', 'D', 'B', 'L', 'M', 'E', 'S'] as const) {
            const { radians } = session.preview(move, 0.37);
            cube.update(++time);
            checkCells();
            const axis = turnAxis.value as Vector3;
            const angle = Math.atan2(grid.value.z, grid.value.y);
            ok(Math.abs(angle + radians) < 1e-8);
            const matrix = new Matrix4();
            for (const { id, position } of cube.getSnapshot().pieces) {
                ok(cube.view.getPieceMatrix(id, matrix));
                const center = new Vector3().setFromMatrixPosition(matrix);
                const expected = new Vector3(...position);
                if (expected.dot(axis) === grid.value.w) center.applyAxisAngle(axis, angle);
                ok(center.distanceTo(expected.multiplyScalar(grid.value.x)) < 1e-6);
            }
        }
        session.cancel();
        cube.update(++time);
        equal(turnAxis.value.lengthSq(), 0);
        equal(grid.value.x, 1.2);
    } finally {
        cube.dispose();
    }
});

test('independent piece motion disables grid traversal until the pieces return', async () => {
    let moved = true;
    const cube = new ArcanumCube({
        theme: crystalTheme(),
        plugins: [
            {
                id: 'displace',
                kind: 'animation',
                apiVersion: 1,
                target: 'piece',
                sample: ({ id }) => (moved && id === 0 ? { position: [0, 2, 0] } : undefined),
            },
        ],
    });
    await cube.init();
    try {
        const volume = inspectModel(cube).root.children.find((o) => o instanceof Mesh);
        ok(volume instanceof Mesh && volume.material instanceof ShaderMaterial);
        const grid = volume.material.uniforms.grid.value;
        cube.update(10);
        equal(grid.x, 0);
        moved = false;
        cube.update(20);
        ok(grid.x > 1);
    } finally {
        cube.dispose();
    }
});

test('background capture refreshes every draw, restores render state on errors and frees resources', async () => {
    const cube = new ArcanumCube({ theme: crystalTheme() });
    await cube.init();
    const { root } = inspectModel(cube);
    const volume = root.children.find((o) => o instanceof Mesh) as Mesh;
    ok(volume.material instanceof ShaderMaterial);
    const scene = new Scene();
    scene.add(cube.object, new Mesh());
    const camera = new PerspectiveCamera();
    const original = {};
    let target: unknown = original;
    let captures = 0;
    let disposed = 0;
    const renderer = {
        autoClear: false,
        getRenderTarget: () => target,
        getActiveCubeFace: () => 0,
        getActiveMipmapLevel: () => 0,
        setRenderTarget: (t: unknown) => {
            target = t;
        },
        getDrawingBufferSize: (size: Vector3) => size.set(200, 100, 0),
        render() {
            ok(!root.visible);
            ok(target !== original);
            equal((target as WebGLRenderTarget).texture, uniforms.bg.value);
            equal((target as WebGLRenderTarget).depthTexture, uniforms.zbuf.value);
            if (++captures === 3) throw new Error('background failure');
        },
    };
    const { uniforms } = volume.material;
    for (const resource of [volume.material, volume.geometry, uniforms.poses.value, uniforms.env.value]) {
        resource.addEventListener('dispose', () => disposed++);
    }
    try {
        const draw = () =>
            volume.onBeforeRender(
                renderer as unknown as Parameters<Mesh['onBeforeRender']>[0],
                scene,
                camera,
                volume.geometry,
                volume.material as ShaderMaterial,
                root,
            );
        draw();
        scene.children[1].position.z = -3;
        draw();
        equal(captures, 2);
        throws(draw, /background failure/);
        equal(root.visible, true);
        equal(renderer.autoClear, false);
        equal(target, original);
    } finally {
        cube.dispose();
    }
    equal(disposed, 4);
});

test('wireframe uses the interaction outlines without the tracing volume', async () => {
    const cube = new ArcanumCube({ theme: crystalTheme(), wireframe: true });
    try {
        await cube.init();
        const { root, pickables } = inspectModel(cube);
        ok(root.children.every((o) => !(o instanceof Mesh)));
        ok(pickables.every((m) => m.children[0] instanceof LineSegments));
    } finally {
        cube.dispose();
    }
});
