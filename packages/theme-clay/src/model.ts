import { createRoundedBoxMesh, createRoundedPlateMesh, type MeshData } from '@arcanumcube/arcanumcube/geometry';
import {
    DataTexture,
    DynamicDrawUsage,
    LinearFilter,
    LinearMipmapLinearFilter,
    Matrix3,
    Mesh,
    MeshStandardMaterial,
    Quaternion,
    RepeatWrapping,
    Vector3,
} from 'three';
import type { BufferAttribute, BufferGeometry } from 'three';
import type { CubeGeometryOptions, ModelBuilder, ModelContext } from '@arcanumcube/arcanumcube/plugin';
import { defaultModel } from '@arcanumcube/arcanumcube/view';
import type { ThreeCubeModel, ThreeModelFrame, ThreeSurfaceContact } from '@arcanumcube/arcanumcube/view';

interface ClaySettings {
    readonly hardness: number;
    readonly recoveryMs: number;
    readonly grainStrength: number;
}

interface ClayMesh {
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

interface ClayPiece {
    readonly meshes: ClayMesh[];
    readonly dents: Dent[];
}

const maximumDents = 24;
const maxDepth = 0.085;
const visualDentDepthMultiplier = 10;
const visualDentRadiusMultiplier = 3.5;
// Normalize the critically damped release curve to reach zero at recoveryMs.
const releaseEnd = 8 * Math.exp(-7);

function createGrain() {
    const size = 32;
    const data = new Uint8Array(size * size * 4);
    let seed = 12345;
    for (let i = 0; i < data.length; i += 4) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data.fill(seed >>> 24, i, i + 3);
        data[i + 3] = 255;
    }
    const texture = new DataTexture(data, size, size);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(2, 2);
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

function createDeformer(radius: number, bodySize: number) {
    const point = new Vector3();
    const normal = new Vector3();
    const displacement = new Vector3();
    const depthGradient = new Vector3();
    const delta = new Vector3();
    const jacobian = new Matrix3();
    const radiusSquared = (radius * visualDentRadiusMultiplier) ** 2;

    return (
        { geometry, restPositions, restNormals, rotation, inverseRotation, offset }: ClayMesh,
        dents: readonly Dent[],
        depths: readonly number[],
    ) => {
        const { position, normal: normals } = geometry.attributes;
        if (!dents.length) {
            position.array.set(restPositions.array);
            normals.array.set(restNormals.array);
        } else {
            for (let i = 0; i < position.count; i++) {
                point
                    .fromBufferAttribute(restPositions, i)
                    .applyQuaternion(rotation)
                    .add(offset)
                    .divideScalar(bodySize);
                displacement.set(0, 0, 0);
                depthGradient.set(0, 0, 0);
                jacobian.elements.fill(0);
                let totalDepth = 0;
                for (let index = 0; index < dents.length; index++) {
                    const dent = dents[index];
                    delta.subVectors(point, dent.center);
                    const weight = 1 - delta.lengthSq() / radiusSquared;
                    if (weight <= 0) continue;
                    const depth = depths[index] * weight * weight;
                    totalDepth += depth;
                    displacement.addScaledVector(dent.normal, depth);
                    delta.multiplyScalar((-4 * depths[index] * weight) / radiusSquared);
                    depthGradient.add(delta);
                    for (let column = 0; column < 3; column++) {
                        for (let row = 0; row < 3; row++) {
                            jacobian.elements[column * 3 + row] +=
                                dent.normal.getComponent(row) * delta.getComponent(column);
                        }
                    }
                }
                if (totalDepth === 0) {
                    position.setXYZ(i, restPositions.getX(i), restPositions.getY(i), restPositions.getZ(i));
                    normals.setXYZ(i, restNormals.getX(i), restNormals.getY(i), restNormals.getZ(i));
                    continue;
                }
                // Saturate the combined displacement and transform the rest normal
                // by the inverse transpose of the resulting deformation derivative.
                const saturation = 1 / (1 + totalDepth / maxDepth);
                const scale = visualDentDepthMultiplier * saturation;
                point
                    .addScaledVector(displacement, -scale)
                    .multiplyScalar(bodySize)
                    .sub(offset)
                    .applyQuaternion(inverseRotation);
                position.setXYZ(i, point.x, point.y, point.z);
                for (let column = 0; column < 3; column++) {
                    for (let row = 0; row < 3; row++) {
                        const index = column * 3 + row;
                        jacobian.elements[index] =
                            Number(row === column) -
                            scale * jacobian.elements[index] +
                            (scale * saturation * displacement.getComponent(row) * depthGradient.getComponent(column)) /
                                maxDepth;
                    }
                }
                normal
                    .fromBufferAttribute(restNormals, i)
                    .applyQuaternion(rotation)
                    .applyNormalMatrix(jacobian.invert().transpose())
                    .applyQuaternion(inverseRotation);
                normals.setXYZ(i, normal.x, normal.y, normal.z);
            }
        }
        position.needsUpdate = true;
        normals.needsUpdate = true;
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
    };
}

export function createClayMeshes(dimensions?: CubeGeometryOptions): { body: MeshData; sticker: MeshData } {
    const bodySize = dimensions?.body?.size ?? 0.99;
    const stickerSize = dimensions?.sticker?.size ?? 0.75;
    const thickness = dimensions?.sticker?.thickness ?? 0.025;
    const bevel = Math.min(dimensions?.sticker?.bevelRadius ?? 0.008, thickness / 2, stickerSize / 2);
    const cornerRadius = Math.min(dimensions?.sticker?.cornerRadius ?? 0.2, stickerSize / 2);

    const body = createRoundedBoxMesh({
        width: bodySize,
        height: bodySize,
        depth: bodySize,
        radius: Math.min(dimensions?.body?.bevelRadius ?? bodySize * 0.09, bodySize / 2),
        grid: [16, 16, 16],
        uv: true,
    });
    const sticker = createRoundedPlateMesh({
        width: stickerSize,
        height: stickerSize,
        thickness,
        cornerRadius,
        bevelRadius: bevel,
        grid: [12, 12],
        sideSegments: 2,
        uv: true,
    });
    return { body, sticker };
}

export async function prepareClayModel(
    context: ModelContext,
    settings: ClaySettings,
): Promise<ModelBuilder<ThreeCubeModel>> {
    const bodySize = context.dimensions?.body?.size ?? 0.99;
    const { body, sticker } = createClayMeshes(context.dimensions);
    const builder = await defaultModel.prepare(
        {
            ...context,
            geometry: { kind: 'geometry', id: 'clay', apiVersion: 1, piece: () => body, sticker: () => sticker },
        },
        { showAxis: true },
    );
    const meshes: ClayMesh[] = [];
    const grain = settings.grainStrength > 0 ? createGrain() : undefined;

    return {
        build(snapshot) {
            const model = builder.build(snapshot);
            const pieces = new Map<number, ClayPiece>();
            const activePieces = new Set<ClayPiece>();
            for (const object of model.pickables) {
                const mesh = object as Mesh<BufferGeometry, MeshStandardMaterial>;
                const hit = model.getHit(object);
                if (!hit) continue;
                const rest = mesh.geometry;
                mesh.geometry = rest.clone();
                (mesh.geometry.attributes.position as BufferAttribute).setUsage(DynamicDrawUsage);
                (mesh.geometry.attributes.normal as BufferAttribute).setUsage(DynamicDrawUsage);
                if (grain) {
                    mesh.material.bumpMap = grain;
                    mesh.material.bumpScale = settings.grainStrength * 0.025;
                }
                const entry: ClayMesh = {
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
                pieces.set(hit.pieceId, piece);
            }

            // Pointer updates retain their original anchor even when pressure changes.
            const held = new Map<ThreeSurfaceContact['position'], Dent>();
            const radius = 0.36 - settings.hardness * 0.17;
            const pressDepth = 0.073 - settings.hardness * 0.055;
            const deform = createDeformer(radius, bodySize);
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
                            const targetDepth = pressDepth * Math.min(1, Math.max(0, contact.pressure));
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
            grain?.dispose();
            builder.dispose();
        },
    };
}
