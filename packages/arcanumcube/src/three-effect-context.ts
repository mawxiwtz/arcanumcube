import type { Color } from '@arcanumcube/core';
import type { Box3, Group, Matrix4, Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

export type ThreeCompute = WebGPURenderer['compute'];

export interface ThreeEffectContext {
    readonly signal: AbortSignal;
    /** This group is owned by the host and attached in model coordinates. */
    readonly root: Group;
    readonly compute?: ThreeCompute;
    /** Copy the current piece-to-model matrix into target. Returns false for an absent piece. */
    getPieceMatrix(pieceId: number, target: Matrix4): boolean;
    /** Copy the base sticker bounds in piece coordinates. Returns false for an absent sticker. */
    getStickerBounds(pieceId: number, color: Color, target: Box3): boolean;
    /** Copy the current camera position in model coordinates. */
    getCameraPosition(target: Vector3): void;
}

declare module './plugin.js' {
    interface EffectTargets {
        three: ThreeEffectContext;
    }
}
