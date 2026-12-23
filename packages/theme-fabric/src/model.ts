import { computeMeshNormals, createRoundedBoxMesh, createRoundedPlateMesh } from '@arcanumcube/arcanumcube/geometry';
import {
    Color,
    BufferGeometry,
    Float32BufferAttribute,
    Path,
    DataTexture,
    DynamicDrawUsage,
    LinearFilter,
    LinearMipmapLinearFilter,
    Mesh,
    MeshStandardMaterial,
    Quaternion,
    Vector3,
} from 'three';
import type { BufferAttribute } from 'three';
import type { CubeGeometryOptions, ModelBuilder, ModelContext } from '@arcanumcube/arcanumcube/plugin';
import { defaultModel } from '@arcanumcube/arcanumcube/view';
import type { ThreeCubeModel, ThreeModelFrame, ThreeSurfaceContact } from '@arcanumcube/arcanumcube/view';

interface FabricSettings {
    readonly softness: number;
    readonly puffiness: number;
    readonly stitching: boolean;
    readonly stitchColor: number;
    readonly wrinkleStrength: number;
    readonly recoveryMs: number;
    readonly weaveStrength: number;
}

interface FabricMesh {
    readonly geometry: BufferGeometry;
    readonly restPositions: BufferAttribute;
    readonly restNormals: BufferAttribute;
    readonly rotation: Quaternion;
    readonly inverseRotation: Quaternion;
    readonly offset: Vector3;
}

interface Dent {
    readonly center: Vector3;
    readonly normal: Vector3;
    depth: number;
    releasedAt?: number;
}

interface FabricPiece {
    readonly meshes: FabricMesh[];
    readonly dents: Dent[];
}

const maximumDents = 8;
const releaseEnd = 8 * Math.exp(-7);
export async function prepareFabricModel(
    context: ModelContext,
    settings: FabricSettings,
): Promise<ModelBuilder<ThreeCubeModel>> {
    const bodySize = context.dimensions?.body?.size ?? 0.99;
    const { body, sticker, stitches, offset, patchSize } = createFabricMeshes(context.dimensions, settings);
    const builder = await defaultModel.prepare(
        {
            ...context,
            geometry: { kind: 'geometry', id: 'fabric', apiVersion: 1, piece: () => body, sticker: () => sticker },
        },
        { showAxis: true },
    );
    const meshes: FabricMesh[] = [];
    const cloth = createCloth(settings, 40, context.skin?.bodyColor ?? 0xede8de);
    const patch = createCloth(settings, Math.round((40 * patchSize) / bodySize));
    const thread = new MeshStandardMaterial({ color: settings.stitchColor, roughness: 0.92 });

    return {
        build(snapshot) {
            const model = builder.build(snapshot);
            const pieces = new Map<number, FabricPiece>();
            const activePieces = new Set<FabricPiece>();
            for (const object of model.pickables) {
                const mesh = object as Mesh<BufferGeometry, MeshStandardMaterial>;
                const hit = model.getHit(object);
                if (!hit) continue;
                const rest = mesh.geometry;
                mesh.geometry = rest.clone();
                (mesh.geometry.attributes.position as BufferAttribute).setUsage(DynamicDrawUsage);
                (mesh.geometry.attributes.normal as BufferAttribute).setUsage(DynamicDrawUsage);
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

                const entry: FabricMesh = {
                    geometry: mesh.geometry,
                    restPositions: rest.getAttribute('position') as BufferAttribute,
                    restNormals: rest.getAttribute('normal') as BufferAttribute,
                    rotation: mesh.quaternion.clone(),
                    inverseRotation: mesh.quaternion.clone().invert(),
                    offset: mesh.position.clone(),
                };
                meshes.push(entry);
                const piece = pieces.get(hit.pieceId) ?? { meshes: [], dents: [] };
                piece.meshes.push(entry);
                if (isPatch && stitches) {
                    // Stitches share the patch frame, including its deformation on contact.
                    const seam = new Mesh(stitches.clone(), thread);
                    mesh.add(seam);
                    const stitchEntry = {
                        ...entry,
                        geometry: seam.geometry,
                        restPositions: stitches.getAttribute('position') as BufferAttribute,
                        restNormals: stitches.getAttribute('normal') as BufferAttribute,
                    };
                    meshes.push(stitchEntry);
                    piece.meshes.push(stitchEntry);
                }
                pieces.set(hit.pieceId, piece);
            }

            // Pointer updates retain their original anchor even when pressure changes.
            const held = new Map<ThreeSurfaceContact['position'], Dent>();
            const radius = 0.48 + settings.softness * 0.12;
            const pressDepth = 0.035 + settings.softness * 0.18;
            const deform = createDeformer(radius, bodySize, settings.wrinkleStrength);
            let lastTime: number | undefined;

            return {
                ...model,
                continuous: true,
                update({ contacts, frame }: ThreeModelFrame) {
                    const { timeMs, change, reset } = frame;
                    const elapsed = lastTime === undefined ? 0 : Math.max(0, timeMs - lastTime);
                    lastTime = timeMs;
                    if (contacts.length === 0 && activePieces.size === 0) return;
                    if (change?.kind === 'reset' || change?.kind === 'load' || reset) {
                        held.clear();
                        for (const piece of activePieces) piece.dents.length = 0;
                    } else {
                        const current = new Set(contacts.map((contact) => contact.position));
                        for (const [anchor, dent] of held) {
                            if (current.has(anchor)) continue;
                            dent.releasedAt = timeMs;
                            held.delete(anchor);
                        }
                        for (const contact of contacts) {
                            const piece = pieces.get(contact.pieceId);
                            if (!piece) continue;
                            const targetDepth =
                                pressDepth *
                                Math.min(1, Math.max(0, contact.pointerType === 'mouse' ? 1 : contact.pressure));
                            const existing = held.get(contact.position);
                            if (existing) {
                                existing.depth += (targetDepth - existing.depth) * -Math.expm1(-elapsed / 32);
                                continue;
                            }
                            if (piece.dents.length >= maximumDents) {
                                const oldestReleased = piece.dents.findIndex((dent) => dent.releasedAt !== undefined);
                                if (oldestReleased === -1) continue;
                                piece.dents.splice(oldestReleased, 1);
                            }
                            const dent = {
                                center: new Vector3(...contact.position).divideScalar(bodySize),
                                normal: new Vector3(...contact.normal).normalize(),
                                depth: targetDepth * 0.35,
                            };
                            piece.dents.push(dent);
                            held.set(contact.position, dent);
                            activePieces.add(piece);
                        }
                    }
                    for (const piece of activePieces) {
                        const depths: number[] = [];
                        for (let index = 0; index < piece.dents.length;) {
                            const dent = piece.dents[index];
                            const age = dent.releasedAt === undefined ? 0 : Math.max(0, timeMs - dent.releasedAt);
                            if (dent.releasedAt !== undefined && age >= settings.recoveryMs) {
                                piece.dents.splice(index, 1);
                                continue;
                            }
                            const t = dent.releasedAt === undefined ? 0 : (7 * age) / settings.recoveryMs;
                            depths.push(dent.depth * (((1 + t) * Math.exp(-t) - releaseEnd) / (1 - releaseEnd)));
                            index++;
                        }
                        for (const mesh of piece.meshes) deform(mesh, piece.dents, depths);
                        if (piece.dents.length === 0) activePieces.delete(piece);
                    }
                },
            };
        },
        dispose() {
            for (const mesh of meshes) mesh.geometry.dispose();
            meshes.length = 0;
            cloth.dispose();
            patch.dispose();
            stitches?.dispose();
            thread.dispose();
            builder.dispose();
        },
    };
}

// Bend the patch and its running stitches over the same crown as the cushion.
function createFabricMeshes(dimensions: CubeGeometryOptions | undefined, settings: FabricSettings) {
    const puff = settings.puffiness;
    const cells = 24;
    const size = dimensions?.body?.size ?? 0.99;
    const patchSize = dimensions?.sticker?.size ?? size * 0.8;
    const thickness = dimensions?.sticker?.thickness ?? size * 0.038;
    const radius = Math.min(patchSize / 2, dimensions?.sticker?.cornerRadius ?? patchSize * 0.115);
    const bevel = Math.min(thickness / 2, patchSize / 2, dimensions?.sticker?.bevelRadius ?? 0.012 * size);
    const sticker = createRoundedPlateMesh({
        width: patchSize,
        height: patchSize,
        thickness,
        cornerRadius: radius,
        bevelRadius: bevel,
        grid: [20, 20],
        cornerSegments: 8,
        sideSegments: 2,
        uv: true,
    });
    const offset = size / 2 + thickness / 2 + 0.001;
    const taper = 0.09 * puff;
    function bend(points: Float32Array) {
        for (let i = 0; i < points.length; i += 3) {
            const x = ((2 * points[i]) / size) ** 2,
                y = ((2 * points[i + 1]) / size) ** 2;
            points[i] *= 1 - taper * (1 + y);
            points[i + 1] *= 1 - taper * (1 + x);
            points[i + 2] -= (size / 2) * taper * (x + y);
        }
    }
    bend(sticker.positions);
    sticker.normals.set(computeMeshNormals(sticker));
    const stitches = settings.stitching ? createStitches(patchSize, radius, thickness, bevel, bend) : undefined;
    const body = createRoundedBoxMesh({
        width: size,
        height: size,
        depth: size,
        radius: dimensions?.body?.bevelRadius ?? size * (0.035 + 0.14 * puff),
        grid: [cells, cells, cells],
        uv: true,
    });
    const p = body.positions;
    // Taper towards the edges while keeping face centres within the original bounds.
    for (let i = 0; i < p.length; i += 3) {
        const x = ((2 * p[i]) / size) ** 2,
            y = ((2 * p[i + 1]) / size) ** 2,
            z = ((2 * p[i + 2]) / size) ** 2;
        p[i] *= 1 - taper * (y + z);
        p[i + 1] *= 1 - taper * (x + z);
        p[i + 2] *= 1 - taper * (x + y);
    }
    body.normals.set(computeMeshNormals(body));
    // The unpickable centre uses the shared body geometry.
    return { body: { ...body, uv1: body.uv }, sticker, stitches, offset, patchSize };
}

// One indexed mesh per patch. Each short tube arches above the cloth and
// dips below it at both ends, with even spacing around the rounded corners.
function createStitches(
    size: number,
    corner: number,
    thickness: number,
    bevel: number,
    bend: (p: Float32Array) => void,
) {
    const inset = Math.min(size * 0.18, bevel + size * 0.034);
    const half = size / 2 - inset;
    const r = Math.min(half, Math.max(size * 0.03, corner - inset));
    const path = new Path();
    path.moveTo(half, -half + r);
    for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2;
        const x = (half - r) * (Math.cos(angle) - Math.sin(angle));
        const y = (half - r) * (Math.sin(angle) + Math.cos(angle));
        path.lineTo(x + r * Math.cos(angle), y + r * Math.sin(angle));
        path.absarc(x, y, r, angle, angle + Math.PI / 2, false);
    }
    const vertices: number[] = [],
        indices: number[] = [];
    const count = 40,
        sides = 6,
        steps = 6;
    for (let i = 0; i < count; i++) {
        for (let j = 0; j <= steps; j++) {
            const t = j / steps;
            const distance = (i + 0.1 + 0.8 * t) / count;
            const center = path.getPointAt(distance);
            const tangent = path.getTangentAt(distance);
            const height = thickness / 2 + size * (0.008 - 0.026 * (2 * t - 1) ** 4);
            const start = vertices.length / 3;
            for (let k = 0; k < sides; k++) {
                const angle = (2 * Math.PI * k) / sides;
                const width = 0.012 * size * Math.cos(angle);
                vertices.push(
                    center.x - width * tangent.y,
                    center.y + width * tangent.x,
                    height + 0.008 * size * Math.sin(angle),
                );
                const a = start + k,
                    b = start + ((k + 1) % sides);
                if (j) indices.push(a - sides, b - sides, a, a, b - sides, b);
            }
        }
    }
    const position = new Float32BufferAttribute(vertices, 3);
    bend(position.array as Float32Array);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', position);
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

function byte(value: number) {
    return Math.round(255 * Math.min(1, Math.max(0, value)));
}

// Stable integer hash. The same piece keeps its fibres through twists and resets.
function randomUnit(key: number) {
    let n = Math.imul(key ^ (key >>> 16), 0x7feb352d);
    n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

const swatchScale = 0.4;
function setClothCoordinates(geometry: BufferGeometry, key: number, faces: number) {
    const uv = geometry.getAttribute('uv');
    const coords = uv.clone();
    // Rounded boxes have six independent, equally sized grids. A patch
    // uses one continuous cut, including its bevel.
    const count = uv.count / faces;
    for (let face = 0; face < faces; face++) {
        const seed = 3 * (key + face + 1);
        const angle = (randomUnit(seed) - 0.5) * 0.22;
        const cos = swatchScale * Math.cos(angle),
            sin = swatchScale * Math.sin(angle);
        const margin = (cos + Math.abs(sin)) / 2;
        const x = margin + (1 - 2 * margin) * randomUnit(seed + 1);
        const y = margin + (1 - 2 * margin) * randomUnit(seed + 2);
        for (let i = face * count; i < (face + 1) * count; i++) {
            const u = uv.getX(i) - 0.5,
                v = uv.getY(i) - 0.5;
            coords.setXY(i, x + cos * u - sin * v, y + sin * u + cos * v);
        }
    }
    geometry.setAttribute('uv1', coords);
}

function createCloth(settings: FabricSettings, density: number, dye?: number) {
    const base = new Color(dye ?? 0xffffff);
    const size = 1024;
    const threads = density / swatchScale;
    const pixels = new Uint8Array(size * size * 4);
    const salt = dye === undefined ? 3971 : 8537;
    let seed = salt;
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            const u = (x + 0.5) / size - 0.5,
                v = (y + 0.5) / size - 0.5;
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            const noise = seed / 4294967296 - 0.5;
            // Alternating over/under crossings. Slight lateral drift breaks up straight grid lines.
            const tx = threads * u + 0.09 * Math.sin(18 * v + 11 * u) + 0.035 * Math.sin(47 * v);
            const ty = threads * v + 0.08 * Math.cos(16 * u - 13 * v) + 0.035 * Math.sin(39 * u);
            const ix = Math.round(tx),
                iy = Math.round(ty);
            const vertical = ((ix + iy) & 1) === 0;
            const across = vertical ? tx - ix : ty - iy;
            const along = vertical ? ty - iy : tx - ix;
            const thread = vertical ? ix : iy + 31;
            const fibre = Math.sin(across * 53 + thread + along * 1.8);
            // Vary dye uptake per crossing and along short runs of yarn.
            const crossing = randomUnit(Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ salt);
            const run = Math.floor((vertical ? iy : ix) / 4);
            const slub = randomUnit(Math.imul(thread, 83492791) ^ run ^ salt);
            const tint = 2 * (crossing - 0.5) + 1.2 * (slub - 0.5);
            const ridge = Math.sqrt(Math.max(0, 1 - 4 * across * across)) * (1 - 1.65 * along * along);
            const strength = settings.weaveStrength * (dye === undefined ? 0.8 : 1);
            const shade = 1 + strength * (1.02 * ridge - 1.02 + 0.14 * tint + 0.085 * fibre + 0.21 * noise);
            const index = 4 * (y * size + x);
            // Pale cotton slubs and brown flax fragments follow the yarn.
            const speck = tint + 0.48 * fibre + 0.55 * noise;
            const light = dye === undefined ? 0 : strength * Math.max(0, speck - 1.02);
            const flax = dye === undefined ? 0 : strength * Math.max(0, -speck - 0.95);
            const mix = 1 - light - flax;
            pixels[index] = byte(base.r * shade * mix + light + 0.39 * flax);
            pixels[index + 1] = byte(base.g * shade * mix + light + 0.18 * flax);
            pixels[index + 2] = byte(base.b * shade * mix + light + 0.072 * flax);
            pixels[index + 3] = 255;
        }
    const texture = new DataTexture(pixels, size, size);
    texture.channel = 1;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

function createDeformer(radius: number, size: number, wrinkles: number) {
    const point = new Vector3(),
        delta = new Vector3(),
        move = new Vector3();
    return (mesh: FabricMesh, dents: readonly Dent[], depths: readonly number[]) => {
        const { geometry, restPositions, restNormals, rotation, inverseRotation, offset } = mesh;
        const { position, normal } = geometry.attributes;
        position.array.set(restPositions.array);
        if (!dents.length) {
            normal.array.set(restNormals.array);
            normal.needsUpdate = true;
        } else {
            for (let i = 0; i < position.count; i++) {
                point.fromBufferAttribute(restPositions, i).applyQuaternion(rotation).add(offset).divideScalar(size);
                move.set(0, 0, 0);
                for (let j = 0; j < dents.length; j++) {
                    const dent = dents[j];
                    delta.subVectors(point, dent.center);
                    const r = delta.length() / radius;
                    if (r >= 1) continue;
                    // Compressed filling pushes up a shallow ring around the fingertip.
                    const ring = Math.exp(-((r - 0.69) ** 2) / 0.023);
                    const folds = Math.sin(44 * (delta.x + delta.y - delta.z)) * Math.sin(33 * (delta.y + delta.z));
                    const profile = (1 - r * r) ** 4 - (0.18 + wrinkles * 0.07 * folds) * ring * (1 - r ** 8);
                    move.addScaledVector(dent.normal, -depths[j] * profile);
                }
                if (move.lengthSq() === 0) continue;
                move.clampLength(0, 0.24).multiplyScalar(size).applyQuaternion(inverseRotation);
                position.setXYZ(i, position.getX(i) + move.x, position.getY(i) + move.y, position.getZ(i) + move.z);
            }
            geometry.computeVertexNormals();
        }
        position.needsUpdate = true;
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
    };
}
