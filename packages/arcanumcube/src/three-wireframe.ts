import { EdgesGeometry, LineBasicMaterial, LineSegments, MeshBasicMaterial } from 'three';
import type { BufferGeometry, Material, Mesh, Object3D } from 'three';
import type { NodeMaterial } from 'three/webgpu';

export async function createWireframe(color: string | undefined, useNodeMaterials: boolean) {
    if (color === undefined) return;
    const MeshBasicNodeMaterial = useNodeMaterials ? (await import('three/webgpu')).MeshBasicNodeMaterial : undefined;
    const options = { color, wireframe: true, toneMapped: false };
    const basic = new MeshBasicMaterial(options);
    const hidden = new MeshBasicMaterial({ visible: false });
    const edgeMaterial = new LineBasicMaterial({ color, toneMapped: false });
    const edgeGeometries = new Map<BufferGeometry, EdgesGeometry>();
    const edgeLines: LineSegments[] = [];
    const nodeMaterials = new Map<NodeMaterial, Material>();
    const originals = new Map<Mesh, Material | Material[]>();

    function replace(original: Material): Material {
        if (!original.visible) return original;
        if (!MeshBasicNodeMaterial || !('isNodeMaterial' in original)) return basic;
        const source = original as NodeMaterial;
        const cached = nodeMaterials.get(source);
        if (cached) return cached;
        const wireframe = new MeshBasicNodeMaterial(options);
        wireframe.positionNode = source.positionNode;
        wireframe.vertexNode = source.vertexNode;
        nodeMaterials.set(source, wireframe);
        return wireframe;
    }

    return {
        apply(root: Object3D, edgeThreshold?: number) {
            root.traverse((object) => {
                const mesh = object as Mesh;
                if (!mesh.isMesh) return;
                const original = mesh.material;
                originals.set(mesh, original);
                if (edgeThreshold !== undefined && !Array.isArray(original) && original.visible) {
                    let edges = edgeGeometries.get(mesh.geometry);
                    if (!edges) {
                        edges = new EdgesGeometry(mesh.geometry, edgeThreshold);
                        edgeGeometries.set(mesh.geometry, edges);
                    }
                    const lines = new LineSegments(edges, edgeMaterial);
                    mesh.add(lines);
                    edgeLines.push(lines);
                    mesh.material = hidden;
                    return;
                }
                mesh.material = Array.isArray(original) ? original.map(replace) : replace(original);
            });
        },
        dispose() {
            for (const [mesh, original] of originals) mesh.material = original;
            originals.clear();
            for (const lines of edgeLines) lines.removeFromParent();
            edgeLines.length = 0;
            for (const edges of edgeGeometries.values()) edges.dispose();
            edgeGeometries.clear();
            hidden.dispose();
            edgeMaterial.dispose();
            basic.dispose();
            for (const material of nodeMaterials.values()) material.dispose();
            nodeMaterials.clear();
        },
    };
}
