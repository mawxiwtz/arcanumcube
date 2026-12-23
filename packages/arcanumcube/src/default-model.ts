import * as THREE from 'three';
import { FACES, getFaceNormal } from '@arcanumcube/core';
import type { Color } from '@arcanumcube/core';
import type { MeshData } from './geometry.js';
import type { ModelBuilder, ModelPlugin, Skin } from './plugin.js';
import { loadSurfaceEnvironment } from './three-environment.js';
import type { SurfaceEnvironment } from './three-environment.js';
import { toThreeGeometry } from './three-geometry.js';
import { squareShape } from './square-shape.js';
import { defaultSkin } from './default-skin.js';

import type { ThreeCubeModel, ThreeModelHit } from './three-model.js';

export const defaultModel = {
    kind: 'model',
    id: 'default',
    apiVersion: 1,
    format: 'three',
    async prepare(
        { skin: selectedSkin, geometry, dimensions, signal },
        { showAxis = false } = {},
    ): Promise<ModelBuilder<ThreeCubeModel>> {
        signal.throwIfAborted();
        const skin: Skin = selectedSkin ?? defaultSkin.create();
        const textures = new Map<string, THREE.Texture>();
        const urls = new Set(
            [skin.bodyTexture, ...(skin.stickerTextures ?? [])].filter((url): url is string => Boolean(url)),
        );
        const loader = new THREE.TextureLoader();
        const results = await Promise.allSettled(
            [...urls].map(async (url) => {
                const texture = await loader.loadAsync(url);
                texture.colorSpace = THREE.SRGBColorSpace;
                textures.set(url, texture);
            }),
        );

        const geometries = new Map<MeshData, THREE.BufferGeometry>();
        const materials: THREE.Material[] = [];
        const root = new THREE.Group();
        const groups = new Map<number, THREE.Group>();
        const pickables: THREE.Object3D[] = [];
        const hits = new Map<THREE.Object3D, ThreeModelHit>();
        const appearanceTargets = new Map<THREE.Object3D, ThreeModelHit>();
        let environment: SurfaceEnvironment | undefined;
        let disposed = false;
        let built = false;
        const dispose = () => {
            if (disposed) return;
            disposed = true;
            root.removeFromParent().clear();
            for (const item of geometries.values()) item.dispose();
            for (const material of materials) material.dispose();
            for (const texture of textures.values()) texture.dispose();
            environment?.dispose();
            geometries.clear();
            materials.length = 0;
            textures.clear();
            groups.clear();
            pickables.length = 0;
            hits.clear();
            appearanceTargets.clear();
        };

        const failure = results.find((result) => result.status === 'rejected');
        if (failure || signal.aborted) {
            dispose();
            if (failure) throw failure.reason;
            signal.throwIfAborted();
        }

        if (skin.body?.envMapUrl || skin.sticker?.envMapUrl) {
            try {
                environment = await loadSurfaceEnvironment(signal, skin.body?.envMapUrl, skin.sticker?.envMapUrl);
                signal.throwIfAborted();
            } catch (error) {
                dispose();
                throw error;
            }
        }

        const meshFor = (data: MeshData) => {
            const cached = geometries.get(data);
            if (cached) return cached;
            const meshGeometry = toThreeGeometry(data);
            geometries.set(data, meshGeometry);
            return meshGeometry;
        };
        const material = (
            color: number,
            url: string | undefined,
            surface: Skin['body'],
            envMap?: THREE.Texture | null,
        ) => {
            const opacity = surface?.opacity ?? 1;
            const result = new THREE.MeshStandardMaterial({
                color,
                roughness: surface?.roughness ?? skin.roughness ?? 0.44,
                metalness: surface?.metalness ?? skin.metalness ?? 0,
                opacity,
                transparent: opacity < 1,
                depthWrite: opacity === 1,
                map: (url && textures.get(url)) || null,
                envMap: envMap ?? null,
                envMapIntensity: surface?.envMapIntensity ?? 1,
            });
            materials.push(result);
            return result;
        };

        return {
            build(snapshot) {
                if (disposed || built) throw new Error('Model builder can only build once');
                signal.throwIfAborted();
                built = true;
                const bodyMaterial = material(skin.bodyColor, skin.bodyTexture, skin.body, environment?.body);
                const stickerMaterials = skin.stickerColors.map((color, index) =>
                    material(color, skin.stickerTextures?.[index], skin.sticker, environment?.sticker),
                );
                const stickerGeometry = stickerMaterials.map((_, color) =>
                    meshFor(
                        geometry?.sticker(color as Color, dimensions) ??
                            squareShape.sticker(color as Color, dimensions),
                    ),
                );
                const stickerAxis = new THREE.Vector3(0, 0, 1);
                for (const piece of snapshot.pieces) {
                    const isAxis = piece.kind === 'axis';
                    if (isAxis && !showAxis) continue;
                    const group = new THREE.Group();
                    const body = new THREE.Mesh(
                        meshFor(geometry?.piece(piece, dimensions) ?? squareShape.piece(piece, dimensions)),
                        bodyMaterial,
                    );
                    if (!body.geometry.boundingBox) body.geometry.computeBoundingBox();
                    group.add(body);
                    groups.set(piece.id, group);
                    root.add(group);
                    if (isAxis) {
                        appearanceTargets.set(body, { pieceId: piece.id });
                        continue;
                    }
                    pickables.push(body);
                    hits.set(body, { pieceId: piece.id });
                    for (const { color } of piece.stickers) {
                        const normal = new THREE.Vector3(...getFaceNormal(FACES[color]));
                        const sticker = new THREE.Mesh(stickerGeometry[color], stickerMaterials[color]);
                        const bounds = body.geometry.boundingBox!;
                        if (!sticker.geometry.boundingBox) sticker.geometry.computeBoundingBox();
                        const surface = Math.max(normal.dot(bounds.min), normal.dot(bounds.max));
                        const back = sticker.geometry.boundingBox!.min.z;
                        sticker.position.copy(normal).multiplyScalar(surface - back + 0.0025);
                        sticker.quaternion.setFromUnitVectors(stickerAxis, normal);
                        group.add(sticker);
                        pickables.push(sticker);
                        hits.set(sticker, { pieceId: piece.id, color });
                    }
                }
                return { root, groups, pickables, appearanceTargets, getHit: (object) => hits.get(object) };
            },
            dispose,
        };
    },
} satisfies ModelPlugin<ThreeCubeModel>;
