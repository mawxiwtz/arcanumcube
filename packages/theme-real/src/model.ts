import { createModelRegistry } from '@arcanumcube/arcanumcube/view';
import { Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { Texture } from 'three';
import { FACES, getFaceNormal } from '@arcanumcube/core';
import type { Face, Piece } from '@arcanumcube/core';
import type { ModelPlugin, Skin } from '@arcanumcube/arcanumcube/plugin';
import { loadSurfaceEnvironment, toThreeGeometry } from '@arcanumcube/arcanumcube/view';
import type { SurfaceEnvironment, ThreeCubeModel, ThreeModelHit } from '@arcanumcube/arcanumcube/view';
import { createRealMeshes } from './geometry.js';

export function createRealGeometries(dimensions?: Parameters<typeof createRealMeshes>[0]) {
    const meshes = createRealMeshes(dimensions);
    return new Map(
        Object.entries(meshes).map(([kind, mesh]) => {
            const geometry = toThreeGeometry(mesh);
            geometry.computeBoundingBox();
            return [kind, geometry] as const;
        }),
    );
}

const bodyScale = 1.07;

function faceRotation(face: Face): Quaternion {
    const xAxis = new Vector3(1, 0, 0);
    const yAxis = new Vector3(0, 1, 0);
    const rotation = new Quaternion();
    switch (face) {
        case 'F':
            return rotation;
        case 'B':
            return rotation.setFromAxisAngle(yAxis, Math.PI);
        case 'R':
            return rotation.setFromAxisAngle(yAxis, Math.PI / 2);
        case 'L':
            return rotation.setFromAxisAngle(yAxis, -Math.PI / 2);
        case 'U':
            return rotation.setFromAxisAngle(xAxis, -Math.PI / 2);
        case 'D':
            return rotation.setFromAxisAngle(xAxis, Math.PI / 2);
    }
}

function bodyRotation(piece: Piece): Quaternion {
    const faces = piece.stickers.map(({ color }) => FACES[color]);
    if (piece.kind === 'center') return faceRotation(faces[0]);

    // The source mesh presents its +Y and +Z sides, plus +X for corners.
    const normals = faces.map((face) => new Vector3(...getFaceNormal(face)));
    const y = normals[0];
    let z = normals[1];
    const x = new Vector3().crossVectors(y, z);
    if (piece.kind === 'corner' && x.dot(normals[2]) < 0) {
        z = normals[2];
        x.crossVectors(y, z);
    }
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}

export const realSkin: Skin = {
    bodyColor: 0x20242b,
    stickerColors: [0xf5f5ee, 0x20ab60, 0xe63842, 0xffd849, 0x387cf5, 0xff882f],
    roughness: 0.1,
    metalness: 0.8,
};

export const realModel = {
    kind: 'model',
    id: 'real',
    apiVersion: 1,
    format: 'three',
    prepare({ skin = realSkin, dimensions, signal }, environment?: SurfaceEnvironment) {
        signal.throwIfAborted();
        const root = new Group();
        const { groups, pickables, hits, register, addPiece } = createModelRegistry(root);
        const appearanceTargets = new Map<Mesh, ThreeModelHit>();
        const geometries = createRealGeometries(dimensions);
        const materials: MeshStandardMaterial[] = [];
        let built = false;
        let disposed = false;

        function materialFor(color: number, surface: Skin['body'], envMap?: Texture | null) {
            const opacity = surface?.opacity ?? 1;
            const material = new MeshStandardMaterial({
                color,
                envMap: envMap ?? null,
                envMapIntensity: surface?.envMapIntensity ?? 1,
                roughness: surface?.roughness ?? skin.roughness ?? 0.44,
                metalness: surface?.metalness ?? skin.metalness ?? 0,
                opacity,
                transparent: opacity < 1,
                depthWrite: opacity === 1,
            });
            materials.push(material);
            return material;
        }

        return {
            build(snapshot): ThreeCubeModel {
                if (built || disposed) throw new Error('Real model builder can only build once');
                signal.throwIfAborted();
                built = true;
                const bodyMaterial = materialFor(skin.bodyColor, skin.body, environment?.body);
                const stickerMaterials = skin.stickerColors.map((color) =>
                    materialFor(color, skin.sticker, environment?.sticker),
                );
                for (const piece of snapshot.pieces) {
                    const group = addPiece(piece.id);
                    const body = new Mesh(geometries.get(piece.kind)!, bodyMaterial);
                    body.scale.setScalar(bodyScale);
                    group.add(body);
                    if (piece.kind === 'axis') {
                        appearanceTargets.set(body, { pieceId: piece.id });
                        continue;
                    }
                    body.quaternion.copy(bodyRotation(piece));
                    body.updateMatrix();
                    const bodyBounds = body.geometry.boundingBox!.clone().applyMatrix4(body.matrix);
                    register(body, { pieceId: piece.id });

                    for (const { color } of piece.stickers) {
                        const sticker = new Mesh(geometries.get('sticker')!, stickerMaterials[color]);
                        const face = FACES[color];
                        const normal = new Vector3(...getFaceNormal(face));
                        const surface = Math.max(normal.dot(bodyBounds.min), normal.dot(bodyBounds.max));
                        sticker.scale.set(0.92, 0.92, 1.2);
                        const stickerBack = sticker.geometry.boundingBox!.min.z * sticker.scale.z;
                        // Leave a small gap between the two surfaces to avoid z-fighting.
                        sticker.position.copy(normal).multiplyScalar(surface - stickerBack + 0.00001);
                        sticker.quaternion.copy(faceRotation(face));
                        group.add(sticker);
                        register(sticker, { pieceId: piece.id, color });
                    }
                }
                return {
                    root,
                    groups,
                    pickables,
                    appearanceTargets,
                    wireframeEdgeThreshold: 0.01,
                    getHit: (object) => hits.get(object),
                };
            },
            dispose() {
                if (disposed) return;
                disposed = true;
                root.removeFromParent().clear();
                for (const geometry of geometries.values()) geometry.dispose();
                for (const material of materials) material.dispose();
                environment?.dispose();
                geometries.clear();
                materials.length = 0;
                groups.clear();
                pickables.length = 0;
                hits.clear();
                appearanceTargets.clear();
            },
        };
    },
} satisfies ModelPlugin<ThreeCubeModel>;

export function createRealModel(): ModelPlugin<ThreeCubeModel> {
    return {
        ...realModel,
        prepare(context) {
            const { skin, signal } = context;
            const bodyUrl = skin?.body?.envMapUrl;
            const stickerUrl = skin?.sticker?.envMapUrl;
            if (!bodyUrl && !stickerUrl) return realModel.prepare(context);
            return loadSurfaceEnvironment(signal, bodyUrl, stickerUrl).then((environment) => {
                try {
                    return realModel.prepare(context, environment);
                } catch (error) {
                    environment.dispose();
                    throw error;
                }
            });
        },
    };
}
