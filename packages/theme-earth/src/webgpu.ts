import type { MeshPart } from '@arcanumcube/arcanumcube/model';
import type { ModelPlugin, ThemeDefinition } from '@arcanumcube/arcanumcube/plugin';
import type { WebGPUModelBuilder } from '@arcanumcube/arcanumcube/webgpu';
import { compose, multiply, identity } from '@arcanumcube/arcanumcube/pose';
import { Surface, type EarthNode } from './scene.js';
import { createWorld } from './world.js';
import { settings, palette, type Settings, type EarthThemeOptions } from './settings.js';
export type { EarthThemeOptions };
type Part = { -readonly [K in keyof MeshPart]: MeshPart[K] };

export function earthMesh(config: Settings): ModelPlugin {
    return {
        kind: 'model',
        apiVersion: 1,
        format: 'webgpu',
        id: 'earth',
        prepare(context): WebGPUModelBuilder {
            let world: ReturnType<typeof createWorld>;
            const parts = new Map<Surface, Part>();
            function visit(parent: EarthNode, pieceId: number, matrix: Float32Array, visible: boolean) {
                for (const node of parent.children) {
                    // Most geometry is already in tile coordinates.
                    const { position, rotation, scale } = node;
                    const transformed =
                        node.basis !== identity ||
                        position.x ||
                        position.y ||
                        position.z ||
                        rotation.x ||
                        rotation.y ||
                        rotation.z ||
                        scale.x !== 1 ||
                        scale.y !== 1 ||
                        scale.z !== 1;
                    const localMatrix = transformed
                        ? multiply(matrix, compose(position.array(), node.orientation(), scale.array()))
                        : matrix;
                    const shown = visible && node.visible;
                    if (node instanceof Surface) {
                        let part = parts.get(node);
                        if (!part) {
                            part = {
                                pieceId,
                                mesh: node.mesh,
                                localMatrix,
                                color: node.color,
                                vertexColors: node.pickOnly ? undefined : node.colors,
                                hiddenFromPicking: !node.pickOnly,
                                pickOnly: node.pickOnly,
                                material: node.hot ? { unlit: world.heat } : undefined,
                            };
                            parts.set(node, part);
                        }
                        part.localMatrix = localMatrix;
                        part.pieceId = pieceId;
                        part.visible = shown;
                        part.revision = node.revision;
                        if (part.material) part.material.unlit = world.heat;
                    }
                    visit(node, pieceId, localMatrix, shown);
                }
            }
            function sync() {
                const root = compose();
                for (const [id, piece] of world.pieces) visit(piece, id, root, true);
            }
            return {
                continuous: config.motion.enabled && config.motion.speed > 0,
                doubleSided: true,
                build(snapshot) {
                    parts.clear();
                    world = createWorld(config, context, snapshot);
                    sync();
                    return [...parts.values()];
                },
                update(next, frame) {
                    world.update(next, frame);
                    sync();
                },
                dispose() {
                    parts.clear();
                },
            };
        },
    };
}
export function earthTheme(options: EarthThemeOptions = {}): ThemeDefinition & { id: 'earth' } {
    const config = settings(options);
    return {
        kind: 'theme',
        id: 'earth',
        apiVersion: 1,
        requires: ['skin', 'model'],
        prepare: () => ({
            layout: { pieceSpacing: config.spacing },
            dimensions: options.geometry,
            skin: { roughness: 0.89, bodyColor: 0x82442e, stickerColors: palette, ...options.skin },
            models: [earthMesh(config)],
        }),
    };
}
