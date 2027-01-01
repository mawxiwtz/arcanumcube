import type * as THREE from 'three';
import { piecePose, applyPoseEffects } from './pose.js';
import type { Piece } from '@arcanumcube/core';
import type { PieceEffect } from './plugin.js';

import { defaultPieceSpacing } from './appearance-options.js';

export function createPiecePose(pieceSpacing = defaultPieceSpacing) {
    return (piece: Piece, position: THREE.Vector3, rotation: THREE.Quaternion) => {
        const pose = piecePose(piece, pieceSpacing);
        position.set(...pose.position);
        rotation.set(...pose.quaternion);
    };
}

export function createPoseEffects() {
    return (
        items: readonly PieceEffect[],
        position: THREE.Vector3,
        rotation: THREE.Quaternion,
        scale: THREE.Vector3,
    ) => {
        const next = applyPoseEffects({ position: position.toArray(), quaternion: rotation.toArray() }, items);
        position.set(...next.position);
        rotation.set(...next.quaternion);
        scale.set(...next.size);
    };
}
export function createGroupPose(spacing: number, applyEffects: ReturnType<typeof createPoseEffects>) {
    const setPose = createPiecePose(spacing);
    return (piece: Piece, group: THREE.Group, frame?: import('./plugin.js').RenderFrame) => {
        const pose = frame?.reset?.poses.get(piece.id);
        if (pose) {
            group.position.set(...pose.position);
            group.quaternion.set(...pose.quaternion);
        } else setPose(piece, group.position, group.quaternion);
        group.scale.setScalar(1);
        const effects = frame?.effects.get(piece.id);
        if (effects) applyEffects(effects, group.position, group.quaternion, group.scale);
    };
}
