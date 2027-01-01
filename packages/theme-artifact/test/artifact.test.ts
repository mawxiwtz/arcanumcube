import { inspectModel } from '../../arcanumcube/test/inspect-model.js';
import { equal, ok } from 'node:assert/strict';
import { test } from 'node:test';
import { DataTexture, Mesh, MeshBasicMaterial, MeshStandardMaterial, Scene, Texture, TextureLoader } from 'three';
import type { BufferGeometry } from 'three';
import { ArcanumCube } from '../../arcanumcube/test/scene-cube.js';
import { reflectionEnvironmentUrl } from '@arcanumcube/arcanumcube/three';
import { createGlowMask } from '../../plugin-effect-glow/src/sources.js';
import { glowEffect } from '../../plugin-effect-glow/src/index.js';
import { artifactTheme } from '../src/index.js';

test('Artifact assigns the same metal atlas patch to the shell and engraved face', async (t) => {
    t.mock.method(TextureLoader.prototype, 'loadAsync', async () => new Texture());
    const cube = new ArcanumCube({
        theme: artifactTheme({
            skin: { body: { envMapUrl: reflectionEnvironmentUrl }, sticker: { envMapUrl: reflectionEnvironmentUrl } },
            bodyMapUrl: 'diffuse.jpg',
            bodyRoughnessMapUrl: 'roughness.jpg',
            bodyBumpMapUrl: 'bump.jpg',
        }),
    });
    try {
        await cube.init();
        const shell = inspectModel(cube).pickables.filter(
            (object): object is Mesh<BufferGeometry, MeshStandardMaterial> =>
                object instanceof Mesh &&
                object.material instanceof MeshStandardMaterial &&
                !!object.material.roughnessMap,
        );
        const center = shell.find(
            ({ parent }) => parent!.position.y > 0 && parent!.position.x === 0 && parent!.position.z === 0,
        )!;
        const corner = shell.find(
            ({ parent }) => parent!.position.y > 0 && parent!.position.x < 0 && parent!.position.z < 0,
        )!;
        const material = center.material;
        ok(material.envMap instanceof DataTexture);
        for (const map of [material.map, material.roughnessMap, material.bumpMap]) equal(map?.channel, 1);

        const verticesPerSide = center.geometry.attributes.uv.count / 6;
        const centerUV = center.geometry.attributes.uv1;
        const near = (actual: number, expected: number) => ok(Math.abs(actual - expected) < 1e-6);
        // U center and back-left U corner in the top-left atlas tile.
        near(centerUV.getX(2 * verticesPerSide), 1 / 9);
        near(centerUV.getY(2 * verticesPerSide), 5 / 6);
        near(corner.geometry.attributes.uv1.getX(2 * verticesPerSide), 0);
        near(corner.geometry.attributes.uv1.getY(2 * verticesPerSide), 1);
        // D on the U center uses the U center patch.
        for (let i = 0; i < verticesPerSide; i++) {
            equal(centerUV.getX(2 * verticesPerSide + i), centerUV.getX(3 * verticesPerSide + i));
            equal(centerUV.getY(2 * verticesPerSide + i), centerUV.getY(3 * verticesPerSide + i));
        }
        const metal = center.parent!.children.find(
            (object): object is Mesh<BufferGeometry> =>
                object instanceof Mesh && object !== center && object.material === material,
        )!;
        const { uv, uv1 } = metal.geometry.attributes;
        for (let i = 0; i < uv.count; i++) {
            near(uv1.getX(i), (1 + uv.getX(i)) / 9);
            near(uv1.getY(i), (4 + uv.getY(i)) / 6);
        }
    } finally {
        cube.dispose();
    }
});

test('Artifact engraves the six shared palette colors and Glow preserves the rune mask', async (t) => {
    t.mock.method(TextureLoader.prototype, 'loadAsync', async (url: string) => {
        ok(url.startsWith('data:image/jpeg;base64,'));
        return new Texture();
    });
    const theme = artifactTheme();
    const layer = await theme.prepare({ signal: new AbortController().signal });
    equal(layer.skin?.bodyColor, 0);
    equal(layer.skin?.stickerColors, undefined);
    const palette = [0xa1abaa, 0x15a952, 0xd43020, 0xcbc310, 0x2080ca, 0xcc8210] as const;
    const cube = new ArcanumCube({
        theme: artifactTheme({
            geometry: { body: { size: 0.8 } },
            skin: { bodyColor: 0x20262c, stickerColors: palette },
        }),
        plugins: [glowEffect()],
    });
    const mask = createGlowMask(() => new MeshBasicMaterial());
    try {
        await cube.init();
        const targets = new Set(inspectModel(cube).pickables);
        const decoration: Mesh[] = [];
        cube.object.traverse((object) => {
            if (object instanceof Mesh && !targets.has(object)) decoration.push(object);
        });
        equal(decoration.length, 109);
        const axis = decoration.find((mesh) => mesh.parent!.position.lengthSq() === 0)!;
        ok(axis.material instanceof MeshStandardMaterial);
        equal(axis.material.color.getHex(), 0x20262c);
        ok(axis.material.map && axis.material.roughnessMap && axis.material.bumpMap);
        equal(axis.material.bumpScale, 0.35);
        equal(axis.material.normalMap, null);
        equal(axis.material.envMap, null);
        axis.geometry.computeBoundingSphere();
        ok(Math.abs(axis.geometry.boundingSphere!.radius - 0.36) < 1e-6);
        const gold = decoration.find(
            (mesh) => mesh.material instanceof MeshStandardMaterial && mesh.material.color.getHex() === 0xd4af37,
        )!;
        ok(gold.material instanceof MeshStandardMaterial);
        equal(gold.material.color.getHex(), 0xd4af37);
        equal(gold.material.emissive.getHex(), 0);
        ok(gold.material.alphaMap && gold.material.bumpMap);
        ok(gold.material.bumpMap instanceof DataTexture);
        equal(gold.material.bumpMap.image.width, 256);
        const walls = decoration.filter((mesh) => mesh !== axis && mesh.material === axis.material);
        equal(walls.length, 54);
        ok(
            walls.every(
                (wall) =>
                    wall.material instanceof MeshStandardMaterial && wall.material.bumpMap && !wall.material.envMap,
            ),
        );

        const runes = [...targets].filter(
            (mesh): mesh is Mesh<BufferGeometry, MeshStandardMaterial> =>
                mesh instanceof Mesh && mesh.material instanceof MeshStandardMaterial && !!mesh.material.alphaMap,
        );
        equal(runes.length, 54);
        equal(new Set(runes.map((rune) => rune.material.alphaMap)).size, 6);
        for (const rune of runes) {
            const source = rune.material as MeshStandardMaterial;
            ok(palette.some((color) => color === source.color.getHex()));
            equal(source.emissive.getHex(), source.color.getHex());
            ok(source.emissiveIntensity > 0);
        }
        const rune = runes[0];
        const { position, normal } = rune.geometry.attributes;
        ok(rune.material.bumpMap instanceof DataTexture && rune.material.alphaMap instanceof DataTexture);
        equal(rune.material.bumpMap.image.width, 512);
        equal(rune.material.alphaMap.image.width, 512);
        ok(position.count > 81 ** 2);
        ok(position.array.some((value, index) => index % 3 === 2 && value < -0.035));
        ok(normal.array.some((value, index) => index % 3 === 2 && value < 0.8));
        const metalFace = walls.find((wall) => wall.parent === rune.parent && wall.position.equals(rune.position));
        ok(metalFace);
        equal(metalFace.geometry.attributes.position.count, position.count);
        ok(metalFace.geometry.attributes.position.array.every((value, index) => value === position.array[index]));
        const source = rune.material as MeshStandardMaterial;
        const scene = new Scene().add(cube.object);
        mask.draw(scene, 1, () => {
            const material = (rune as Mesh).material as MeshBasicMaterial;
            equal(material.alphaMap, source.alphaMap);
            equal(material.alphaTest, source.alphaTest);
            ok(material.color.r + material.color.g + material.color.b > 0);
            equal((gold.material as MeshBasicMaterial).color.getHex(), 0);
        });
    } finally {
        mask.dispose();
        cube.dispose();
    }
});
