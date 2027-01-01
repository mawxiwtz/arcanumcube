import * as THREE from 'three';
import { defaultMesh, type MeshModel } from './model.js';
import type { MeshData } from './geometry.js';
import type { ModelBuilder, ModelPlugin, Skin } from './plugin.js';
import { loadSurfaceEnvironment } from './three-environment.js';
import type { SurfaceEnvironment } from './three-environment.js';
import { toThreeGeometry } from './three-geometry.js';

import { defaultSkin } from './default-skin.js';

import type { ThreeCubeModel, ThreeModelHit } from './three-model.js';

export const defaultModel = {
    kind: 'model',
    id: 'default',
    apiVersion: 1,
    format: 'three',
    async prepare(
        context,
        { showAxis = false, model }: { showAxis?: boolean; model?: ModelPlugin } = {},
    ): Promise<ModelBuilder<ThreeCubeModel>> {
        const { signal, skin: selectedSkin } = context;
        signal.throwIfAborted();
        const builder = model ? ((await model.prepare(context)) as ModelBuilder<MeshModel>) : undefined;
        const buildMesh = defaultMesh(context, showAxis);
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
            builder?.dispose();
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
                // Keep transforms for all IDs, including the invisible central axis.
                for (const { id } of snapshot.pieces) {
                    const group = new THREE.Group();
                    groups.set(id, group);
                    root.add(group);
                }
                for (const part of builder?.build(snapshot) ?? buildMesh(snapshot)) {
                    const { pieceId, color } = part;
                    const group = groups.get(pieceId)!;
                    const mesh = new THREE.Mesh(
                        meshFor(part.mesh),
                        color === undefined ? bodyMaterial : stickerMaterials[color],
                    );
                    mesh.matrix.fromArray(part.localMatrix).decompose(mesh.position, mesh.quaternion, mesh.scale);
                    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
                    group.add(mesh);
                    if (part.hiddenFromPicking) appearanceTargets.set(mesh, { pieceId });
                    else {
                        pickables.push(mesh);
                        hits.set(mesh, color === undefined ? { pieceId } : { pieceId, color });
                    }
                }
                return {
                    wireframeEdgeThreshold: model?.format === 'mesh' ? 0.01 : undefined,
                    root,
                    groups,
                    pickables,
                    appearanceTargets,
                    getHit: (object) => hits.get(object),
                };
            },
            dispose,
        };
    },
} satisfies ModelPlugin<ThreeCubeModel>;
