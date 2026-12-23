import * as THREE from 'three';
import type { MeshStandardNodeMaterial } from 'three/webgpu';
import type { Emission, FrameAppearance } from './plugin.js';
import type { ThreeCubeModel, ThreeModelHit } from './three-model.js';

type EmissiveMaterial = THREE.MeshStandardMaterial | MeshStandardNodeMaterial;

function isEmissiveMaterial(material: THREE.Material | THREE.Material[]): material is EmissiveMaterial {
    return (
        !Array.isArray(material) && ('isMeshStandardMaterial' in material || 'isMeshStandardNodeMaterial' in material)
    );
}

export function createMaterialEffects() {
    const animatedMaterials = new Map<
        THREE.Mesh,
        {
            original: EmissiveMaterial;
            material: EmissiveMaterial;
        }
    >();
    const morphs = new Map<THREE.Mesh, number[]>();

    function resetEmission(mesh: THREE.Mesh, emission?: Emission) {
        let entry = animatedMaterials.get(mesh);
        if (emission && !entry && isEmissiveMaterial(mesh.material)) {
            const original = mesh.material;
            const material = original.clone();
            if ('isMeshStandardNodeMaterial' in original) {
                // The node material clone keeps the shader nodes but omits standard surface properties.
                THREE.MeshStandardMaterial.prototype.copy.call(material, original);
            }
            entry = { original, material };
            animatedMaterials.set(mesh, entry);
            mesh.material = material;
        }
        if (!entry) return;
        const { material, original } = entry;
        material.emissive.copy(original.emissive);
        material.emissiveIntensity = original.emissiveIntensity;
        if (emission) {
            material.emissive.setHex(emission.color);
            material.emissive.lerp(original.color, emission.baseColorMix ?? 0);
            material.emissiveIntensity = emission.intensity;
        }
        if (emission?.bloom && emission.intensity > 0) material.userData.arcanumcubeBloom = true;
        else delete material.userData.arcanumcubeBloom;
    }

    function applyTarget(object: THREE.Object3D, hit: ThreeModelHit, appearance?: FrameAppearance) {
        if (!(object instanceof THREE.Mesh)) return;
        const { pieceId, color } = hit;
        resetEmission(object, appearance?.emission.get(pieceId)?.get(color ?? 'body'));
        const weights = appearance?.morphs.get(pieceId);
        const { morphTargetInfluences, morphTargetDictionary } = object;
        if (weights && morphTargetInfluences && morphTargetDictionary) {
            if (!morphs.has(object)) morphs.set(object, [...morphTargetInfluences]);
            for (const [name, weight] of weights) {
                if (Object.hasOwn(morphTargetDictionary, name))
                    morphTargetInfluences[morphTargetDictionary[name]] = weight;
            }
        }
    }

    return {
        apply(model: ThreeCubeModel, appearance?: FrameAppearance) {
            if (appearance?.emission.size || appearance?.morphs.size || animatedMaterials.size || morphs.size) {
                for (const object of model.pickables) {
                    const hit = model.getHit(object);
                    if (hit) applyTarget(object, hit, appearance);
                }
                for (const [object, hit] of model.appearanceTargets ?? []) applyTarget(object, hit, appearance);
            }
        },
        reset() {
            for (const [mesh, base] of morphs) mesh.morphTargetInfluences?.splice(0, base.length, ...base);
        },
        dispose() {
            for (const [mesh, { original, material }] of animatedMaterials) {
                mesh.material = original;
                material.dispose();
            }
            animatedMaterials.clear();
            morphs.clear();
        },
    };
}
