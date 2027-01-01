import { inspectModel } from '../../arcanumcube/test/inspect-model.js';
import { deepStrictEqual, equal, ok, rejects } from 'node:assert/strict';
import { test } from 'node:test';
import {
    EquirectangularReflectionMapping,
    LineSegments,
    Matrix4,
    Mesh,
    MeshStandardMaterial,
    Quaternion,
    SRGBColorSpace,
    Texture,
    TextureLoader,
    Vector3,
} from 'three';
import type { BufferGeometry, Object3D } from 'three';
import { ArcanumCube as SceneCube } from '../../arcanumcube/test/scene-cube.js';
import { resetExplosion } from '@arcanumcube/plugin-reset-explosion';
import type { ThreeCubeModel } from '@arcanumcube/arcanumcube/three';
import { ArcanumCubeCore, FACES, getFaceNormal } from '@arcanumcube/core';
import { createRealMeshes } from '../src/geometry.js';
import { defaultModel, toThreeGeometry } from '@arcanumcube/arcanumcube/three';
function createRealGeometries(dimensions?: Parameters<typeof createRealMeshes>[0]) {
    const meshes = createRealMeshes(dimensions);
    return new Map(
        Object.entries(meshes).map(([kind, mesh]) => {
            const geometry = toThreeGeometry(mesh);
            geometry.computeBoundingBox();
            return [kind, geometry] as const;
        }),
    );
}

import { realTheme } from '../src/index.js';
import { realMesh, realSkin } from '../src/model.js';

function checkFrontNormals(geometry: BufferGeometry, minimumTriangles: number, hasStickerWall = false) {
    const { position, normal } = geometry.attributes;
    const front = geometry.boundingBox!.max.z;
    const index = geometry.index!;
    const frontNormal = new Vector3(0, 0, 1);
    const actualNormal = new Vector3();
    let triangles = 0;
    for (let i = 0; i < index.count; i += 3) {
        const vertices = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        if (!vertices.every((vertex) => Math.abs(position.getZ(vertex) - front) < 1e-7)) continue;
        for (const vertex of vertices) {
            ok(actualNormal.fromBufferAttribute(normal, vertex).distanceTo(frontNormal) < 1e-6);
        }
        triangles++;
    }
    ok(triangles >= minimumTriangles);
    if (hasStickerWall) {
        ok(
            Array.from({ length: position.count }, (_, i) => i).some(
                (i) => Math.abs(position.getZ(i) - front) < 1e-7 && Math.abs(normal.getZ(i)) < 1e-6,
            ),
        );
    }
}

test('Real groups preserve the shell face, inward inserts, and three axis extents at different sizes', () => {
    for (const { body, ratio, vertices, triangles } of [
        { body: undefined, ratio: 1, vertices: 104, triangles: 200 },
        { body: { size: 0.792, bevelRadius: 0 }, ratio: 0.8, vertices: 32, triangles: 24 },
    ]) {
        const geometries = createRealGeometries({ body });
        const shellHalf = 0.462428 * ratio;
        const insertEnd = 0.6328 * ratio;
        const front = new Vector3(shellHalf, shellHalf, shellHalf);
        try {
            for (const [kind, x, y] of [
                ['center', shellHalf, shellHalf],
                ['edge', shellHalf, insertEnd],
                ['corner', insertEnd, insertEnd],
            ] as const) {
                const geometry = geometries.get(kind)!;
                equal(geometry.attributes.position.count, vertices, kind);
                equal(geometry.index!.count / 3, triangles, kind);
                ok(geometry.boundingBox!.max.distanceTo(front) < 1e-7, kind);
                ok(geometry.boundingBox!.min.distanceTo(new Vector3(-x, -y, -insertEnd)) < 1e-7, kind);
            }
            const axis = geometries.get('axis')!;
            const extent = 0.77878 * ratio;
            equal(axis.attributes.position.count, 768);
            equal(axis.index!.count / 3, 1524);
            ok(axis.boundingBox!.min.distanceTo(new Vector3(-extent, -extent, -extent)) < 1e-7);
            ok(axis.boundingBox!.max.distanceTo(new Vector3(extent, extent, extent)) < 1e-7);
        } finally {
            for (const geometry of geometries.values()) geometry.dispose();
        }
    }
});

test('Real mounts all five parametric meshes with the requested colors and sticker orientations', async () => {
    const palette = [0xf5f5ee, 0x20ab60, 0xe63842, 0xffd849, 0x387cf5, 0xff882f];
    const builder = await defaultModel.prepare(
        { skin: realSkin, signal: new AbortController().signal },
        { model: realMesh },
    );
    const core = new ArcanumCubeCore();
    core.twist(['R', 'U', 'F', 'M']);
    const snapshot = core.snapshot();
    const model = builder.build(snapshot);

    equal(model.root.children.length, 27);
    equal(model.groups.size, 27);
    equal(model.pickables.length, 80);
    const axisPiece = snapshot.pieces.find(({ kind }) => kind === 'axis')!;
    const axisGroup = model.groups.get(axisPiece.id)!;
    equal(axisGroup.parent, model.root);
    const axis = axisGroup.children[0];
    ok(axis instanceof Mesh);
    ok(axis.scale.distanceTo(new Vector3(1.07, 1.07, 1.07)) < 1e-6);
    equal(axis.position.lengthSq(), 0);
    equal(axis.geometry.getAttribute('position').count, 768);
    equal(axis.geometry.index!.count / 3, 1524);
    ok(Math.abs(axis.geometry.boundingBox!.max.x * axis.scale.x - 0.8333) < 0.0001);
    equal(model.getHit(axis), undefined);
    ok(!model.pickables.includes(axis));

    const materials = new Set<MeshStandardMaterial>();
    const geometries = new Set([axis.geometry]);
    const plate = new Vector3(0, 0, 1);
    for (const piece of snapshot.pieces) {
        if (piece.kind === 'axis') continue;
        const group = model.groups.get(piece.id);
        ok(group);
        const body = group.children[0];
        ok(body instanceof Mesh && body.material instanceof MeshStandardMaterial);
        ok(body.scale.distanceTo(new Vector3(1.07, 1.07, 1.07)) < 1e-6);
        equal(body.position.lengthSq(), 0);
        body.updateMatrix();
        const bodyBounds = body.geometry.boundingBox!.clone().applyMatrix4(body.matrix);
        materials.add(body.material);
        if (!geometries.has(body.geometry)) checkFrontNormals(body.geometry, 2);
        equal(body.geometry.index!.count / 3, 200);
        geometries.add(body.geometry);
        equal(body.material.color.getHex(), 0x20242b);
        ok(Math.abs(body.geometry.boundingBox!.max.z * body.scale.z - 0.4948) < 0.0001);
        deepStrictEqual(model.getHit(body), { pieceId: piece.id });

        const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), plate].slice(-piece.stickers.length);
        const outerFaces = axes.map((normal) => normal.clone().applyQuaternion(body.quaternion));
        const orientation = piece.orientation!;
        const rotation = new Quaternion().setFromRotationMatrix(
            new Matrix4().makeBasis(
                ...(orientation.map((axis) => new Vector3(...axis)) as [Vector3, Vector3, Vector3]),
            ),
        );
        for (const [index, { color, face }] of piece.stickers.entries()) {
            const sticker: Object3D = group.children[index + 1];
            ok(sticker instanceof Mesh && sticker.material instanceof MeshStandardMaterial);
            equal(sticker.material.color.getHex(), palette[color]);
            materials.add(sticker.material);
            if (!geometries.has(sticker.geometry)) checkFrontNormals(sticker.geometry, 22, true);
            equal(sticker.geometry.index!.count / 3, 92);
            geometries.add(sticker.geometry);
            const size = sticker.geometry.boundingBox!.getSize(new Vector3()).multiply(sticker.scale);
            ok(size.distanceTo(new Vector3(0.7963, 0.7963, 0.018)) < 0.0001);
            deepStrictEqual(model.getHit(sticker), { pieceId: piece.id, color });

            const homeNormal = plate.clone().applyQuaternion(sticker.quaternion);
            ok(homeNormal.distanceTo(new Vector3(...getFaceNormal(FACES[color]))) < 1e-6);
            ok(outerFaces.some((normal) => normal.distanceTo(homeNormal) < 1e-6));
            const surface = Math.max(homeNormal.dot(bodyBounds.min), homeNormal.dot(bodyBounds.max));
            const stickerBack = sticker.geometry.boundingBox!.min.z;
            ok(stickerBack < 0 && sticker.geometry.boundingBox!.max.z > 0);
            ok(sticker.scale.distanceTo(new Vector3(0.92, 0.92, 1.2)) < 1e-6);
            const clearance = sticker.position.dot(homeNormal) + stickerBack * sticker.scale.z - surface;
            ok(clearance > 0 && clearance < 0.0001);
            ok(sticker.position.clone().cross(homeNormal).lengthSq() < 1e-12);
            ok(homeNormal.applyQuaternion(rotation).distanceTo(new Vector3(...getFaceNormal(face))) < 1e-6);
        }
    }
    equal(geometries.size, 5);
    equal(materials.size, 7);
    for (const material of materials) equal(material.envMap, null);
    let disposed = 0;
    for (const resource of [...geometries, ...materials]) resource.addEventListener('dispose', () => disposed++);
    builder.dispose();
    builder.dispose();
    equal(disposed, 12);
    equal(model.root.children.length, 0);
});

test('Real wireframe displays sticker polygon boundaries and shares the line geometry', async () => {
    const cube = new SceneCube({ theme: realTheme(), wireframe: true });
    let disposed = 0;
    try {
        await cube.init();
        const stickers = inspectModel(cube).pickables.filter(
            (object) => inspectModel(cube).getHit(object)?.color !== undefined,
        );
        equal(stickers.length, 54);
        const [first] = stickers[0].children;
        ok(first instanceof LineSegments);
        equal(first.geometry.getAttribute('position').count / 2, 72);
        first.geometry.addEventListener('dispose', () => disposed++);
        for (const sticker of stickers) {
            ok(sticker instanceof Mesh && !sticker.material.visible);
            const [lines] = sticker.children;
            ok(lines instanceof LineSegments);
            equal(lines.geometry, first.geometry);
        }
    } finally {
        cube.dispose();
    }
    equal(disposed, 1);
});

test('Real preserves centered sticker thickness and front normals with bevels and flat outlines', async () => {
    const snapshot = new ArcanumCubeCore().snapshot();
    for (const [thickness, bevelRadius, cornerRadius] of [
        [0.04, 0.005, 0.06],
        [0.025, 0.0125, 0.415],
        [0, 0, 0.415],
    ]) {
        const builder = await defaultModel.prepare(
            {
                skin: realSkin,
                dimensions: { sticker: { size: 0.83, cornerRadius, thickness, bevelRadius } },
                signal: new AbortController().signal,
            },
            { model: realMesh },
        );
        try {
            const model = builder.build(snapshot);
            const sticker = model.pickables.find((mesh) => model.getHit(mesh)?.color !== undefined);
            ok(sticker instanceof Mesh);
            const bounds = sticker.geometry.boundingBox!;
            const size = bounds.getSize(new Vector3()).multiply(sticker.scale);
            ok(Math.abs(size.x - 0.7963) < 0.0001);
            ok(Math.abs(size.y - 0.7963) < 0.0001);
            const halfThickness = (thickness / 0.025) * (0.0150043 / 2);
            ok(Math.abs(bounds.min.z + halfThickness) < 1e-7);
            ok(Math.abs(bounds.max.z - halfThickness) < 1e-7);
            checkFrontNormals(sticker.geometry, 2);
            if (cornerRadius === 0.415) {
                const positions = sticker.geometry.getAttribute('position');
                for (let i = 0; i < positions.count; i++) {
                    ok(Math.hypot(positions.getX(i), positions.getY(i)) <= 0.8655 / 2 + 0.00001);
                }
            }
        } finally {
            builder.dispose();
        }
    }
});

test('Real shares the supplied environment map across the body and stickers and disposes it', async (t) => {
    const envMap = new Texture();
    let disposed = 0;
    envMap.addEventListener('dispose', () => disposed++);
    const load = t.mock.method(TextureLoader.prototype, 'loadAsync', async (url: string) => {
        equal(url, '/studio.png');
        return envMap;
    });
    const controller = new AbortController();
    const { models, skin } = await realTheme({
        skin: { body: { envMapUrl: '/studio.png' }, sticker: { envMapUrl: '/studio.png' } },
    }).prepare({ signal: controller.signal });
    const builder = await defaultModel.prepare(
        { skin: { ...realSkin, ...skin }, signal: controller.signal },
        { model: models![0] },
    );
    equal(load.mock.callCount(), 1);
    equal(envMap.mapping, EquirectangularReflectionMapping);
    equal(envMap.colorSpace, SRGBColorSpace);

    const model = builder.build(new ArcanumCubeCore().snapshot()) as ThreeCubeModel;
    for (const mesh of model.pickables) {
        ok(mesh instanceof Mesh && mesh.material instanceof MeshStandardMaterial);
        equal(mesh.material.envMap, envMap);
    }
    builder.dispose();
    builder.dispose();
    equal(disposed, 1);

    const aborted = new Texture();
    let abortedDisposed = false;
    aborted.addEventListener('dispose', () => {
        abortedDisposed = true;
    });
    load.mock.mockImplementation(async () => {
        controller.abort();
        return aborted;
    });
    await rejects(
        async () =>
            defaultModel.prepare({ skin: { ...realSkin, ...skin }, signal: controller.signal }, { model: models![0] }),
        {
            name: 'AbortError',
        },
    );
    equal(abortedDisposed, true);
});

test('Real animates and commits the axis turn, resets it in place, and reinitializes it on scan load', async () => {
    const cube = new SceneCube({ theme: realTheme(), plugins: [resetExplosion({ durationMs: 2200 })] });
    await cube.init();
    try {
        let axis: Mesh | undefined;
        cube.object.traverse((object) => {
            if (object instanceof Mesh && !inspectModel(cube).pickables.includes(object)) axis = object;
        });
        ok(axis);
        const angle = () => axis!.getWorldQuaternion(new Quaternion()).angleTo(new Quaternion());
        const checkAngle = (expected: number) => {
            ok(Math.abs(angle() - expected) < 1e-6);
            equal(axis!.getWorldPosition(new Vector3()).lengthSq(), 0);
        };
        cube.update(0);
        const turning = cube.twist('M', { durationMs: 100 });
        cube.update(50);
        checkAngle(Math.PI / 4);
        cube.update(100);
        await turning;
        checkAngle(Math.PI / 2);

        const reset = cube.reset();
        cube.update(700);
        checkAngle(Math.PI / 2);
        cube.update(1150);
        checkAngle(Math.PI / 4);
        cube.update(1600);
        checkAngle(0);
        cube.update(2300);
        await reset;
        checkAngle(0);

        await cube.twist('S');
        checkAngle(Math.PI / 2);
        const scanned = cube.getStickerColors();
        cube.loadStickerColors(scanned);
        checkAngle(0);
        deepStrictEqual(cube.getStickerColors(), scanned);
    } finally {
        cube.dispose();
    }
});
