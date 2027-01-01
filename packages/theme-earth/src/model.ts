import {
    Box3,
    BufferAttribute,
    BufferGeometry,
    DoubleSide,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    Vector3,
    type Object3D,
} from 'three';
import type { ModelPlugin } from '@arcanumcube/arcanumcube/plugin';
import { createModelRegistry, type ThreeCubeModel, type ThreeModelHit } from '@arcanumcube/arcanumcube/three';
import type { Settings } from './settings.js';
import { Surface, type EarthNode } from './scene.js';
import { createWorld } from './world.js';

export function createEarthModel(config: Settings): ModelPlugin<ThreeCubeModel> {
    return {
        kind: 'model',
        apiVersion: 1,
        id: 'earth',
        format: 'three',
        prepare(context) {
            const size = context.dimensions?.body?.size ?? config.size;
            const extent = 2 * (context.pieceSpacing ?? config.spacing) + size;
            const matte = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.89 });
            const hot = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
            const invisible = new MeshBasicMaterial({ visible: false });
            const plane = new PlaneGeometry();
            const resources = new Set<BufferGeometry>([plane]);
            return {
                build(snapshot) {
                    const world = createWorld(config, context, snapshot);
                    const root = new Group();
                    const { groups, pickables, hits, addPiece, register } = createModelRegistry(root);
                    const appearanceTargets = new Map<Object3D, ThreeModelHit>();
                    const objects = new Map<EarthNode, Object3D>();
                    const updates: (() => void)[] = [];
                    function attach(node: EarthNode, pieceId: number) {
                        if (!(node instanceof Surface)) return new Group();
                        if (node.pickOnly) {
                            const proxy = new Mesh(plane, invisible);
                            register(proxy, { pieceId, color: node.color });
                            return proxy;
                        }
                        const geometry = new BufferGeometry();
                        resources.add(geometry);
                        geometry.setAttribute('position', new BufferAttribute(node.mesh.positions, 3));
                        geometry.setAttribute('normal', new BufferAttribute(node.mesh.normals, 3));
                        geometry.setAttribute('color', new BufferAttribute(node.colors, 3));
                        geometry.setIndex(new BufferAttribute(node.mesh.indices, 1));
                        const mesh = new Mesh(geometry, node.hot ? hot : matte);
                        mesh.frustumCulled = false;
                        if (node.color !== undefined || node.hot)
                            appearanceTargets.set(mesh, { pieceId, color: node.color });
                        let revision = node.revision;
                        updates.push(() => {
                            if (revision === node.revision) return;
                            revision = node.revision;
                            geometry.attributes.position.needsUpdate = true;
                            geometry.attributes.color.needsUpdate = true;
                        });
                        return mesh;
                    }
                    function visit(parent: EarthNode, pieceId: number) {
                        for (const child of parent.children) {
                            const object = attach(child, pieceId);
                            objects.set(child, object);
                            object.name = child.name;
                            updates.push(() => {
                                const target = objects.get(child.parent!)!;
                                if (object.parent !== target) target.add(object);
                                object.visible = child.visible;
                                object.position.copy(child.position);
                                object.quaternion.fromArray(child.orientation());
                                object.scale.copy(child.scale);
                            });
                            visit(child, pieceId);
                        }
                    }
                    for (const [id, node] of world.pieces) {
                        objects.set(node, addPiece(id));
                        visit(node, id);
                    }
                    function sync() {
                        hot.color.setScalar(world.heat);
                        for (const update of updates) update();
                    }
                    sync();
                    return {
                        root,
                        groups,
                        pickables,
                        getHit: (o) => hits.get(o),
                        appearanceTargets,
                        continuous: world.continuous,
                        interactionBounds: new Box3().setFromCenterAndSize(
                            new Vector3(),
                            new Vector3().setScalar(extent),
                        ),
                        update({ snapshot: next, frame }) {
                            world.update(next, frame);
                            sync();
                        },
                    };
                },
                dispose() {
                    for (const item of resources) item.dispose();
                    resources.clear();
                    matte.dispose();
                    hot.dispose();
                    invisible.dispose();
                },
            };
        },
    };
}
