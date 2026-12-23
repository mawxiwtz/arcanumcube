import * as THREE from 'three';
import type { Piece } from '@arcanumcube/core';
import type { PieceEffect } from './plugin.js';

import { defaultPieceSpacing } from './appearance-options.js';

export function createPiecePose(pieceSpacing = defaultPieceSpacing) {
    const basis = new THREE.Matrix4();
    const x = new THREE.Vector3();
    const y = new THREE.Vector3();
    const z = new THREE.Vector3();
    return (piece: Piece, position: THREE.Vector3, rotation: THREE.Quaternion) => {
        position.set(...piece.position).multiplyScalar(pieceSpacing);
        if (piece.orientation) {
            const [a, b, c] = piece.orientation;
            rotation.setFromRotationMatrix(basis.makeBasis(x.set(...a), y.set(...b), z.set(...c)));
        } else {
            rotation.setFromUnitVectors(x.set(...piece.home), y.set(...piece.position));
        }
    };
}

export function createPoseEffects() {
    const delta = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const effectRotation = new THREE.Euler();
    const basePosition = new THREE.Vector3();
    const baseRotation = new THREE.Quaternion();
    return function applyEffects(
        items: readonly PieceEffect[],
        position: THREE.Vector3,
        rotation: THREE.Quaternion,
        scale: THREE.Vector3,
    ) {
        basePosition.copy(position);
        baseRotation.copy(rotation);
        for (const effect of items) {
            if (effect.position) {
                if (effect.mode === 'replace') position.copy(basePosition);
                position.add(delta.set(...effect.position).applyQuaternion(baseRotation));
            }
            if (effect.rotation) {
                if (effect.mode === 'replace') rotation.copy(baseRotation);
                rotation.multiply(turn.setFromEuler(effectRotation.set(...effect.rotation)));
            }
            if (effect.scale) {
                if (effect.mode === 'replace') scale.set(1, 1, 1);
                scale.multiply(delta.set(...effect.scale));
            }
        }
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
