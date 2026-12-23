import { defined, mergeSkin, validateAppearanceOptions } from './appearance-options.js';
import type { Color } from '@arcanumcube/core';
import type {
    AnimationContext,
    AnimationHook,
    AppearanceLayer,
    Emission,
    ExtensionPlugin,
    FrameAppearance,
    GeometryPlugin,
    ModelPlugin,
    PieceEffect,
    RendererPlugin,
    PreparedEffect,
    Skin,
    ThemeDefinition,
    ThemeFeature,
    CubeGeometryOptions,
    CubeLayoutOptions,
} from './plugin.js';
import { defaultSkin } from './default-skin.js';

export interface PreparedLayer {
    readonly id: string;
    readonly layer: AppearanceLayer;
    readonly outputs?: readonly string[];
    readonly sceneEffect?: PreparedEffect;
    readonly requires: readonly ThemeFeature[];
}

export async function prepareLayer(
    plugin: ExtensionPlugin | ThemeDefinition,
    signal: AbortSignal,
): Promise<PreparedLayer> {
    if (plugin.apiVersion !== 1) throw new Error(`Unsupported plugin API: ${plugin.id}`);
    const { id, outputs } = plugin;
    switch (plugin.kind) {
        case 'theme':
        case 'appearance':
            return { id, outputs, layer: await plugin.prepare({ signal }), requires: plugin.requires ?? [] };
        case 'effect': {
            const sceneEffect = await plugin.prepare({ signal });
            return { id, outputs, requires: [], sceneEffect, layer: { dispose: () => sceneEffect.dispose?.() } };
        }
        case 'model':
            return { id, outputs, layer: { models: [plugin] }, requires: ['model'] };
        case 'geometry':
            return { id, outputs, layer: { geometry: plugin }, requires: ['geometry'] };
        case 'skin':
            return { id, outputs, layer: { skin: plugin.create() }, requires: ['skin'] };
        case 'animation':
            if (plugin.target === 'reset') return { id, outputs, requires: [], layer: {} };
            if (plugin.target !== 'piece' || typeof plugin.sample !== 'function')
                throw new Error('Invalid piece animation');
            return {
                id,
                outputs,
                requires: ['animation'],
                layer: {
                    animations: [
                        {
                            continuous: true,
                            sample({ snapshot, timeMs }) {
                                const pieces = new Map<number, PieceEffect>();
                                for (const piece of snapshot.pieces) {
                                    const effect = plugin.sample(piece, timeMs);
                                    if (effect) pieces.set(piece.id, effect);
                                }
                                return { pieces };
                            },
                        },
                    ],
                },
            };
    }
}

export function resolveAppearance(layers: readonly PreparedLayer[], output: RendererPlugin) {
    let layout: CubeLayoutOptions | undefined;
    let dimensions: CubeGeometryOptions | undefined;
    let skin: Skin = defaultSkin.create();
    const shapes: NonNullable<AppearanceLayer['geometry']>[] = [];
    const models = new Map<string, ModelPlugin>();
    const animations = new Map<string | symbol, AnimationHook>();
    const sceneEffects: PreparedEffect[] = [];
    const supports = (feature: ThemeFeature) => output.capabilities?.includes(feature);
    for (const { id, layer, requires, outputs, sceneEffect } of layers) {
        if (outputs && !outputs.includes(output.id)) throw new Error(`${id} does not support output ${output.id}`);
        for (const feature of requires) {
            if (!supports(feature)) throw new Error(`${output.id} does not support ${feature} plugins`);
        }
        if (sceneEffect) {
            if (!output.effectTarget || !sceneEffect.targets.includes(output.effectTarget)) {
                throw new Error(`${output.id} does not support effect plugin ${id}`);
            }
            if (sceneEffects.some((effect) => effect.id === id)) throw new Error(`Duplicate effect plugin: ${id}`);
            sceneEffects.push(sceneEffect);
        }
        if (layer.layout?.pieceSpacing !== undefined) layout = layer.layout;
        if (layer.dimensions) {
            dimensions = {
                body: { ...dimensions?.body, ...defined(layer.dimensions.body) },
                sticker: { ...dimensions?.sticker, ...defined(layer.dimensions.sticker) },
            };
        }
        if (layer.skin && supports('skin')) skin = mergeSkin(skin, layer.skin);
        if (layer.geometry && supports('geometry')) shapes.unshift(layer.geometry);
        if (supports('animation')) {
            for (const key of layer.disableAnimations ?? []) animations.delete(key);
            for (const hook of layer.animations ?? []) {
                const key = hook.key ?? Symbol();
                animations.delete(key);
                animations.set(key, hook);
            }
        }
        if (supports('model')) for (const model of layer.models ?? []) models.set(model.format, model);
    }
    const model = output.modelFormats?.map((format) => models.get(format)).find(Boolean);
    for (const { id, layer, requires } of layers) {
        if (
            requires.includes('model') &&
            layer.models?.length &&
            !layer.models.some(({ format }) => output.modelFormats?.includes(format))
        ) {
            throw new Error(
                `${output.id} does not support model format ${layer.models.map(({ format }) => format).join(', ')} (${id})`,
            );
        }
    }
    const resolved = validateAppearanceOptions({ layout, dimensions, skin });
    const geometry: GeometryPlugin | undefined = shapes.length
        ? {
              kind: 'geometry',
              id: 'resolved',
              apiVersion: 1,
              piece(piece, dimensions = resolved.dimensions) {
                  for (const shape of shapes) {
                      const mesh = shape.piece?.(piece, dimensions);
                      if (mesh !== undefined) return mesh;
                  }
              },
              sticker(color, dimensions = resolved.dimensions) {
                  for (const shape of shapes) {
                      const mesh = shape.sticker?.(color, dimensions);
                      if (mesh !== undefined) return mesh;
                  }
              },
          }
        : undefined;
    return {
        skin: supports('skin') ? skin : undefined,
        geometry,
        model,
        dimensions: resolved.dimensions,
        pieceSpacing: resolved.pieceSpacing,
        animations: [...animations.values()],
        sceneEffects,
    };
}

function mergeTargets<K, T>(target: Map<number, Map<K, T>>, source?: ReadonlyMap<number, ReadonlyMap<K, T>>) {
    for (const [piece, values] of source ?? []) {
        const existing = target.get(piece) ?? new Map<K, T>();
        for (const [key, value] of values) existing.set(key, value);
        target.set(piece, existing);
    }
}

export function sampleAppearance(
    context: AnimationContext,
    hooks: readonly AnimationHook[],
    capabilities?: readonly ThemeFeature[],
): FrameAppearance {
    const cube: PieceEffect[] = [];
    const pieces = new Map<number, PieceEffect[]>();
    const morphs = new Map<number, Map<string, number>>();
    const emission = new Map<number, Map<'body' | Color, Emission>>();
    const appearance: FrameAppearance = { cube, pieces, morphs, emission };
    for (const hook of hooks) {
        const patch = hook.sample(context, appearance);
        if (!patch) continue;
        if (patch.cube) cube.push(patch.cube);
        for (const [id, effect] of patch.pieces ?? []) {
            const previous = pieces.get(id);
            if (previous) previous.push(effect);
            else pieces.set(id, [effect]);
        }
        if (capabilities?.includes('morph')) mergeTargets(morphs, patch.morphs);
        if (capabilities?.includes('emissive')) mergeTargets(emission, patch.emission);
    }
    return appearance;
}
