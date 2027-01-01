import type { MeshData } from '@arcanumcube/arcanumcube/geometry';
import { clothCoordinates, clothPixels } from './cloth.js';
import { fabricDynamics } from './deformation.js';
import { createFabricMeshes, createStitches } from './geometry.js';

import {
    BufferGeometry,
    Float32BufferAttribute,
    DataTexture,
    DynamicDrawUsage,
    LinearFilter,
    LinearMipmapLinearFilter,
    Mesh,
    MeshStandardMaterial,
} from 'three';
import type { BufferAttribute } from 'three';
import type { ModelBuilder, ModelContext } from '@arcanumcube/arcanumcube/plugin';
import { defaultModel, toThreeGeometry } from '@arcanumcube/arcanumcube/three';
import type { ThreeCubeModel, ThreeModelFrame } from '@arcanumcube/arcanumcube/three';

interface FabricSettings {
    readonly softness: number;
    readonly puffiness: number;
    readonly stitching: boolean;
    readonly stitchColor: number;
    readonly wrinkleStrength: number;
    readonly recoveryMs: number;
    readonly weaveStrength: number;
}

export async function prepareFabricModel(
    context: ModelContext,
    settings: FabricSettings,
): Promise<ModelBuilder<ThreeCubeModel>> {
    const bodySize = context.dimensions?.body?.size ?? 0.99;
    const { body, sticker, bend, thickness, radius, bevel, offset, patchSize } = createFabricMeshes(
        context.dimensions,
        settings.puffiness,
    );
    const stitches = settings.stitching ? createStitches(patchSize, radius, thickness, bevel, bend) : undefined;
    const builder = await defaultModel.prepare(
        {
            ...context,
            geometry: { kind: 'geometry', id: 'fabric', apiVersion: 1, piece: () => body, sticker: () => sticker },
        },
        { showAxis: true },
    );
    const meshes: BufferGeometry[] = [];
    const cloth = createCloth(settings, 40, context.skin?.bodyColor ?? 0xede8de);
    const patch = createCloth(settings, Math.round((40 * patchSize) / bodySize));
    const thread = new MeshStandardMaterial({ color: settings.stitchColor, roughness: 0.92 });

    return {
        build(snapshot) {
            const model = builder.build(snapshot);
            const dynamics = fabricDynamics(bodySize, settings);
            for (const object of model.pickables) {
                const mesh = object as Mesh<BufferGeometry, MeshStandardMaterial>;
                const hit = model.getHit(object);
                if (!hit) continue;
                const rest = mesh.geometry;
                mesh.geometry = rest.clone();

                const isPatch = hit.color !== undefined;
                // Keep user-supplied texture coordinates on channel 0.
                const key = hit.pieceId * 12 + (hit.color === undefined ? 0 : 6 + hit.color);
                setClothCoordinates(mesh.geometry, key, isPatch ? 1 : 6);
                if (isPatch) mesh.position.set(0, 0, offset).applyQuaternion(mesh.quaternion);
                const texture = isPatch ? patch : cloth;
                if (!mesh.material.map) {
                    mesh.material.map = texture;
                    // The cloth already contains the base dye and contrasting undyed fibres.
                    if (!isPatch) mesh.material.color.setHex(0xffffff);
                }
                mesh.material.bumpMap = texture;
                mesh.material.bumpScale = 0.009;

                mesh.updateMatrix();
                const bind = (geometry: BufferGeometry, source: MeshData) => {
                    meshes.push(geometry);
                    const position = geometry.attributes.position as BufferAttribute;
                    const normal = geometry.attributes.normal as BufferAttribute;
                    position.setUsage(DynamicDrawUsage);
                    normal.setUsage(DynamicDrawUsage);
                    dynamics.bind(
                        hit.pieceId,
                        mesh.matrix.elements,
                        source,
                        position.array as MeshData['positions'],
                        normal.array as MeshData['normals'],
                        () => {
                            position.needsUpdate = normal.needsUpdate = true;
                            geometry.computeBoundingBox();
                            geometry.computeBoundingSphere();
                        },
                    );
                };
                bind(mesh.geometry, isPatch ? sticker : body);
                if (isPatch && stitches) {
                    const seam = new Mesh(toThreeGeometry(stitches), thread);
                    mesh.add(seam);
                    bind(seam.geometry, stitches);
                }
            }
            return {
                ...model,
                continuous: true,
                update({ contacts, frame }: ThreeModelFrame) {
                    dynamics.update(frame, contacts);
                },
            };
        },
        dispose() {
            for (const mesh of meshes) mesh.dispose();
            meshes.length = 0;
            cloth.dispose();
            patch.dispose();
            thread.dispose();
            builder.dispose();
        },
    };
}

function setClothCoordinates(geometry: BufferGeometry, key: number, faces: number) {
    const coords = clothCoordinates(geometry.getAttribute('uv').array, key, faces);
    geometry.setAttribute('uv1', new Float32BufferAttribute(coords, 2));
}
function createCloth(settings: FabricSettings, density: number, dye?: number) {
    const { pixels, width: size } = clothPixels(settings.weaveStrength, density, dye);
    const texture = new DataTexture(pixels, size, size);
    texture.channel = 1;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}
