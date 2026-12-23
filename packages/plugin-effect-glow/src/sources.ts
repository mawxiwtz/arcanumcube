import { Mesh } from 'three';
import type { Material, MeshBasicMaterial, MeshStandardMaterial, Scene } from 'three';
import type { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';

type GlowMaterial = MeshStandardMaterial | MeshStandardNodeMaterial;
type MaskMaterial = MeshBasicMaterial | MeshBasicNodeMaterial;

/** Draw emission against the same surfaces that occlude it in the base scene. */
export function createGlowMask<T extends MaskMaterial>(
    createMaterial: () => T,
    configure?: (mask: T, source: Material) => void,
) {
    const masks = new Map<Material, T>();

    function maskFor(source: Material): T {
        let mask = masks.get(source);
        if (!mask) {
            mask = createMaterial();
            // The mask uses the source's coverage and depth, with no reflected light.
            mask.side = source.side;
            mask.transparent = source.transparent;
            mask.depthTest = source.depthTest;
            mask.depthWrite = source.depthWrite;
            mask.depthFunc = source.depthFunc;
            mask.colorWrite = source.colorWrite;
            mask.alphaTest = source.alphaTest;
            mask.alphaHash = source.alphaHash;
            mask.polygonOffset = source.polygonOffset;
            mask.polygonOffsetFactor = source.polygonOffsetFactor;
            mask.polygonOffsetUnits = source.polygonOffsetUnits;
            if ('alphaMap' in source) mask.alphaMap = source.alphaMap as MaskMaterial['alphaMap'];
            configure?.(mask, source);
            masks.set(source, mask);
        }
        mask.opacity = source.opacity;
        mask.color.setHex(0);
        if (source.userData.arcanumcubeBloom && 'emissive' in source) {
            const { emissive, emissiveIntensity } = source as GlowMaterial;
            mask.color.copy(emissive).multiplyScalar(emissiveIntensity);
        }
        return mask;
    }

    return {
        draw(scene: Scene, visibleMask: number, render: () => void) {
            const changed: [Mesh, Mesh['material']][] = [];
            const background = scene.background;
            try {
                scene.traverseVisible((object) => {
                    if (!(object instanceof Mesh) || !(object.layers.mask & visibleMask)) return;
                    const original = object.material;
                    const material = Array.isArray(original) ? original.map(maskFor) : maskFor(original);
                    changed.push([object, original]);
                    object.material = material;
                });
                scene.background = null;
                render();
            } finally {
                scene.background = background;
                for (const [object, material] of changed) object.material = material;
            }
        },
        dispose() {
            for (const material of masks.values()) material.dispose();
            masks.clear();
        },
    };
}
