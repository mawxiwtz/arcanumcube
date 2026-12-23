import type { Color, Face, Vector } from '@arcanumcube/core';

export interface SurfaceSticker {
    readonly pieceId: number;
    readonly color: Color;
    readonly face: Face;
    readonly normal: Vector;
}

export interface SurfaceDischarge {
    readonly id: string;
    readonly origin: SurfaceSticker;
    readonly targets: readonly SurfaceSticker[];
    readonly length: number;
    readonly offset: number;
    readonly center?: boolean;
    readonly local?: boolean;
}

export interface LightningProfile {
    readonly coreColor: number;
    readonly innerGlowColor: number;
    readonly outerGlowColor: number;
    readonly coreWidth: number;
    readonly glowWidth: number;
    readonly roughness: number;
    readonly branches: number;
    readonly branchLength: number;
    readonly segments: number;
    readonly noiseTime: number;
}

export interface Lightning {
    readonly route: SurfaceDischarge;
    readonly intensity: number;
    readonly seed: number;
    readonly profile: LightningProfile;
}

export type LightningFrame = readonly Lightning[];
