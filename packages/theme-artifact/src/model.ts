import defaultBodyBumpMapUrl from './textures/rusty_metal_bump.jpg?url&no-inline';
import defaultBodyRoughnessMapUrl from './textures/rusty_metal_roughness.jpg?url&no-inline';
import defaultBodyMapUrl from './textures/rusty_metal_diffuse.jpg?url&no-inline';
import { Mesh, MeshStandardMaterial, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import type { BufferGeometry, Texture } from 'three';
import { FACES } from '@arcanumcube/core';
import type { Color } from '@arcanumcube/core';
import type { ModelBuilder, ModelContext } from '@arcanumcube/arcanumcube/plugin';
import { createPlaneMesh, createSphereMesh, type MeshData } from '@arcanumcube/arcanumcube/geometry';
import { toThreeGeometry, defaultModel } from '@arcanumcube/arcanumcube/view';
import type { ThreeCubeModel } from '@arcanumcube/arcanumcube/view';
import type { ArtifactMaps, ArtifactThemeOptions } from './index.js';
import { engraving, platingShading } from './textures.js';
import { createRelief, createShell, maskGeometry, metalAtlasUV } from './relief.js';

const defaultBodyBevelRatio = 0.005;

type Settings = Required<
    Pick<ArtifactThemeOptions, 'bodyBumpScale' | 'patternColor' | 'patternBumpScale' | 'runeBumpScale' | 'axisScale'>
> &
    Pick<ArtifactThemeOptions, 'patternMap' | 'runeMaps' | 'bodyMapUrl' | 'bodyRoughnessMapUrl' | 'bodyBumpMapUrl'>;

export async function prepareArtifactModel(
    context: ModelContext,
    settings: Settings,
): Promise<ModelBuilder<ThreeCubeModel>> {
    const { dimensions, signal } = context;
    signal.throwIfAborted();
    const bodySize = dimensions?.body?.size ?? 0.99;
    const bevel = Math.min(bodySize / 2, dimensions?.body?.bevelRadius ?? bodySize * defaultBodyBevelRatio);
    const {
        bodyMapUrl = defaultBodyMapUrl,
        bodyRoughnessMapUrl = defaultBodyRoughnessMapUrl,
        bodyBumpMapUrl = defaultBodyBumpMapUrl,
    } = settings;
    const useAtlas = Boolean(bodyMapUrl || bodyRoughnessMapUrl || bodyBumpMapUrl);
    const shell = createShell(bodySize, bevel, useAtlas);
    const faceSize = Math.min(dimensions?.sticker?.size ?? bodySize * 0.93, shell.opening / 0.895 || bodySize);
    const face = createPlaneMesh({ width: faceSize, height: faceSize });
    const sphere = createSphereMesh({ radius: (bodySize * settings.axisScale) / 2, segments: 16, rings: 8 });
    const axis = useAtlas ? { ...sphere, uv1: sphere.uv } : sphere;
    const builder = await defaultModel.prepare(
        {
            ...context,
            geometry: {
                kind: 'geometry',
                id: 'artifact',
                apiVersion: 1,
                piece: (piece) => (piece.kind === 'axis' ? axis : shell.piece(piece)),
                sticker: () => face,
            },
        },
        { showAxis: true },
    );

    const textures = new Set<Texture>();
    const loader = new TextureLoader();
    const pendingTextures = new Map<string, Promise<Texture>>();
    const load = (url: string) => {
        let pending = pendingTextures.get(url);
        if (!pending) {
            pending = loader.loadAsync(url).then((texture) => {
                textures.add(texture);
                return texture;
            });
            pendingTextures.set(url, pending);
        }
        return pending;
    };
    const loadMetalMap = async (url: string, color = false) => {
        const map = (await load(url)).clone();
        map.channel = 1;
        if (color) map.colorSpace = SRGBColorSpace;
        textures.add(map);
        return map;
    };
    const prepareMaps = async (options: ArtifactMaps | undefined, index?: number) => {
        const fallback = options?.bumpUrl && options.maskUrl ? undefined : engraving(index);
        if (fallback) {
            textures.add(fallback.bump);
            textures.add(fallback.mask);
        }
        const bump = options?.bumpUrl ? await load(options.bumpUrl) : fallback!.bump;
        const mask = options?.maskUrl ? await load(options.maskUrl) : fallback!.mask;
        return { bump, mask };
    };
    const colors = [0, 1, 2, 3, 4, 5] as const satisfies readonly Color[];
    const [bodyMap, bodyRoughness, bodyBump, pattern, ...runes] = await Promise.allSettled([
        bodyMapUrl ? loadMetalMap(bodyMapUrl, true) : undefined,
        bodyRoughnessMapUrl ? loadMetalMap(bodyRoughnessMapUrl) : undefined,
        bodyBumpMapUrl ? loadMetalMap(bodyBumpMapUrl) : undefined,
        prepareMaps(settings.patternMap),
        ...colors.map((color) => prepareMaps(settings.runeMaps?.[color], color)),
    ]);
    const gold = new MeshStandardMaterial({ color: settings.patternColor });
    const reliefs = new Map<Color, { rune: BufferGeometry; gold: BufferGeometry; metal: MeshData }>();
    const metalGeometries = new Set<BufferGeometry>();
    const dispose = () => {
        for (const texture of textures) texture.dispose();
        textures.clear();
        for (const relief of reliefs.values()) {
            relief.rune.dispose();
            relief.gold.dispose();
        }
        reliefs.clear();
        for (const geometry of metalGeometries) geometry.dispose();
        metalGeometries.clear();
        gold.dispose();
        builder.dispose();
    };
    try {
        signal.throwIfAborted();
        for (const result of [bodyMap, bodyRoughness, bodyBump, pattern, ...runes]) {
            if (result.status === 'rejected') throw result.reason;
        }
    } catch (error) {
        dispose();
        throw error;
    }

    const plated = (material: MeshStandardMaterial, maps: Awaited<ReturnType<typeof prepareMaps>>, bump: number) => {
        const shading = platingShading(maps.bump, bump);
        textures.add(shading);
        material.map = shading;
        material.bumpMap = maps.bump;
        material.bumpScale = shell.opening ? bump * 0.15 : bump;
        material.polygonOffset = shell.opening > 0;
        material.polygonOffsetFactor = -1;
        material.polygonOffsetUnits = -1;
        material.alphaMap = maps.mask;
        material.alphaTest = 0.45;
        material.needsUpdate = true;
    };

    return {
        build(snapshot) {
            const model = builder.build(snapshot);
            const normal = new Vector3();
            const materials = new Set<MeshStandardMaterial>();
            const pieces = new Map(snapshot.pieces.map((piece) => [piece.id, piece]));
            const firstBody = model.pickables[0] as Mesh<BufferGeometry, MeshStandardMaterial>;
            const bodyMaterial = firstBody.material;
            const map = bodyMap.status === 'fulfilled' ? bodyMap.value : undefined;
            const roughnessMap = bodyRoughness.status === 'fulfilled' ? bodyRoughness.value : undefined;
            const bumpMap = bodyBump.status === 'fulfilled' ? bodyBump.value : undefined;
            if (map) bodyMaterial.map = map;
            if (roughnessMap) bodyMaterial.roughnessMap = roughnessMap;
            bodyMaterial.bumpScale = settings.bodyBumpScale;
            if (bumpMap) {
                bodyMaterial.bumpMap = bumpMap;
                bodyMaterial.normalMap = null;
            }
            bodyMaterial.needsUpdate = true;
            for (const object of model.pickables) {
                const hit = model.getHit(object);
                if (!hit) continue;
                const mesh = object as Mesh<BufferGeometry, MeshStandardMaterial>;
                const { home } = pieces.get(hit.pieceId)!;
                if (hit.color === undefined) continue;
                const { material } = mesh;
                const rune = runes[hit.color];
                if (rune.status !== 'fulfilled' || pattern.status !== 'fulfilled') continue;
                if (!materials.has(material)) {
                    plated(material, rune.value, settings.runeBumpScale);
                    materials.add(material);
                }
                if (!gold.alphaMap) {
                    gold.metalness = material.metalness;
                    gold.roughness = material.roughness;
                    gold.envMap = material.envMap;
                    gold.envMapIntensity = material.envMapIntensity;
                    plated(gold, pattern.value, settings.patternBumpScale);
                }
                normal.set(0, 0, 1).applyQuaternion(mesh.quaternion);
                const ornament = new Mesh(mesh.geometry, gold);
                ornament.quaternion.copy(mesh.quaternion);
                if (shell.opening) {
                    let relief = reliefs.get(hit.color);
                    if (!relief) {
                        const { plated, metal } = createRelief(shell.opening, faceSize, bodySize, mesh.quaternion, [
                            { map: pattern.value.bump, depth: settings.patternBumpScale },
                            { map: rune.value.bump, depth: settings.runeBumpScale },
                        ]);
                        relief = {
                            rune: toThreeGeometry(plated),
                            gold: toThreeGeometry(maskGeometry(plated, pattern.value.mask)),
                            metal,
                        };
                        reliefs.set(hit.color, relief);
                    }
                    mesh.position.copy(normal).multiplyScalar(bodySize / 2);
                    mesh.geometry = relief.rune;
                    ornament.geometry = relief.gold;
                    ornament.position.copy(mesh.position);
                    const data = relief.metal;
                    const metalGeometry = toThreeGeometry(
                        useAtlas ? { ...data, uv1: metalAtlasUV(data.uv!, home, FACES[hit.color]) } : data,
                    );
                    metalGeometries.add(metalGeometry);
                    const metal = new Mesh(metalGeometry, bodyMaterial);
                    metal.position.copy(mesh.position);
                    metal.quaternion.copy(mesh.quaternion);
                    mesh.parent!.add(metal);
                } else {
                    ornament.position.copy(mesh.position).addScaledVector(normal, -0.0005);
                }
                mesh.parent!.add(ornament);
            }
            return model;
        },
        dispose,
    };
}
