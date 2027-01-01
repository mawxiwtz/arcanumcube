import defaultBump from './textures/rusty_metal_bump.jpg?url&no-inline';
import defaultRoughness from './textures/rusty_metal_roughness.jpg?url&no-inline';
import defaultAlbedo from './textures/rusty_metal_diffuse.jpg?url&no-inline';
import { FACES, getFaceNormal, type Color } from '@arcanumcube/core';
import { axes, between, compose, scale } from '@arcanumcube/arcanumcube/pose';
import { createPlaneMesh, createSphereMesh, type MeshData } from '@arcanumcube/arcanumcube/geometry';
import type { MeshPart, MeshTexture } from '@arcanumcube/arcanumcube/model';
import type { WebGPUModelBuilder } from '@arcanumcube/arcanumcube/webgpu';
import { definition, type ArtifactMaps, type ArtifactThemeOptions } from './definition.js';
import { engravingData } from './engraving.js';
import { createShell, metalAtlasUV, createRelief, maskGeometry, type Pixels } from './relief.js';
export type { ArtifactMaps, ArtifactThemeOptions } from './definition.js';

async function read(url: string, size: number, signal: AbortSignal, flip = false): Promise<Pixels> {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Cannot load Artifact texture ' + url);
    const bitmap = await createImageBitmap(await response.blob());
    try {
        signal.throwIfAborted();
        const canvas = new OffscreenCanvas(size, size),
            context = canvas.getContext('2d');
        if (!context) throw new Error('Cannot read Artifact texture');
        if (flip) {
            context.translate(0, size);
            context.scale(1, -1);
        }
        context.drawImage(bitmap, 0, 0, size, size);
        return { size, pixels: context.getImageData(0, 0, size, size).data };
    } finally {
        bitmap.close();
    }
}
async function plate(options: ArtifactMaps | undefined, depth: number, signal: AbortSignal, index?: number) {
    const size = index === undefined ? 256 : 512;
    const fallback = options?.bumpUrl && options.maskUrl ? undefined : engravingData(index);
    const bump = options?.bumpUrl ? await read(options.bumpUrl, size, signal, true) : fallback!.bump;
    const mask = options?.maskUrl ? await read(options.maskUrl, size, signal, true) : fallback!.mask;
    const pixels = new Uint8Array(4 * size * size);
    for (let i = 0; i < pixels.length; i += 4) {
        const dest = (size - 1 - Math.floor(i / (4 * size))) * size * 4 + (i % (4 * size));
        const light = 255 - (255 - bump.pixels[i]) * Math.min(0.55, depth * 12);
        pixels.set([light, light, light, mask.pixels[i + 1]], dest);
    }
    return { mask, map: bump, depth, albedo: { linear: true, width: size, height: size, pixels } };
}
async function metalSurface(
    bumpUrl: string,
    roughnessUrl: string,
    signal: AbortSignal,
): Promise<MeshTexture | undefined> {
    if (!bumpUrl && !roughnessUrl) return;
    const size = 1024;
    const [height, roughness] = await Promise.all([
        bumpUrl ? read(bumpUrl, size, signal) : undefined,
        roughnessUrl ? read(roughnessUrl, size, signal) : undefined,
    ]);
    const pixels = new Uint8Array(4 * size * size);
    for (let i = 0; i < pixels.length; i += 4) {
        pixels[i] = height?.pixels[i] ?? 0;
        pixels[i + 1] = roughness?.pixels[i + 1] ?? 255;
    }
    return { width: size, height: size, pixels };
}
export function artifactTheme(options: ArtifactThemeOptions = {}) {
    return definition(
        (settings) => ({
            kind: 'model',
            id: 'artifact',
            apiVersion: 1,
            format: 'webgpu',
            async prepare({ dimensions, signal, wireframe }): Promise<WebGPUModelBuilder> {
                const { bodyBumpMapUrl = defaultBump, bodyRoughnessMapUrl = defaultRoughness } = settings;
                const size = dimensions?.body?.size ?? 0.99;
                const shell = createShell(
                    size,
                    Math.min(size / 2, dimensions?.body?.bevelRadius ?? size * 0.005),
                    true,
                );
                const width = Math.min(dimensions?.sticker?.size ?? size * 0.93, shell.opening / 0.895 || size);
                const sphere = createSphereMesh({ radius: (size * settings.axisScale) / 2, segments: 16, rings: 8 });
                const surface = wireframe ? undefined : await metalSurface(bodyBumpMapUrl, bodyRoughnessMapUrl, signal);
                const metal = { body: true, surface, bumpScale: settings.bodyBumpScale * 0.02 };
                const gold = await plate(settings.patternMap, settings.patternBumpScale, signal);
                const plates = await Promise.all(
                    FACES.map(async (face, i) => {
                        const color = i as Color;
                        const rune = await plate(settings.runeMaps?.[color], settings.runeBumpScale, signal, color);
                        const normal = getFaceNormal(face),
                            rotation = between(axes[2], normal);
                        const relief = shell.opening
                            ? createRelief(shell.opening, width, size, rotation, [gold, rune])
                            : undefined;
                        const base = relief?.plated ?? createPlaneMesh({ width, height: width });
                        const layer = (mask: Pixels): MeshData => maskGeometry(base, mask);
                        const local = (offset: number) => compose(scale(normal, size / 2 + offset), rotation);
                        return { relief, rune, local, inscription: layer(rune.mask), border: layer(gold.mask), base };
                    }),
                );
                signal.throwIfAborted();
                return {
                    build(snapshot) {
                        const parts: MeshPart[] = [];
                        for (const piece of snapshot.pieces) {
                            const pieceId = piece.id;
                            const body = piece.kind === 'axis' ? sphere : shell.piece(piece);
                            parts.push({
                                pieceId,
                                mesh: { ...body, uv: body.uv1 ?? body.uv },
                                material: metal,
                                localMatrix: compose(),
                                hiddenFromPicking: piece.kind === 'axis',
                            });
                            for (const { color } of piece.stickers) {
                                const { relief, rune, local, inscription, border, base } = plates[color];
                                const substrate = relief?.metal ?? base;
                                parts.push({
                                    pieceId,
                                    color,
                                    mesh: { ...substrate, uv: metalAtlasUV(substrate.uv!, piece.home, FACES[color]) },
                                    material: metal,
                                    localMatrix: local(0),
                                });
                                if (inscription.indices.length)
                                    parts.push({
                                        pieceId,
                                        color,
                                        mesh: inscription,
                                        material: { albedo: rune.albedo, alphaTest: 0.45 },
                                        localMatrix: local(0.0008),
                                        hiddenFromPicking: true,
                                    });
                                if (border.indices.length)
                                    parts.push({
                                        pieceId,
                                        color,
                                        mesh: border,
                                        material: { albedo: gold.albedo, alphaTest: 0.45, tint: settings.patternColor },
                                        localMatrix: local(0.0004),
                                        hiddenFromPicking: true,
                                    });
                            }
                        }
                        return parts;
                    },
                    dispose() {},
                };
            },
        }),
        {
            ...options,
            skin: {
                bodyColor: 0xffffff,
                ...options.skin,
                bodyTexture: options.bodyMapUrl ?? options.skin?.bodyTexture ?? defaultAlbedo,
            },
        },
    );
}
