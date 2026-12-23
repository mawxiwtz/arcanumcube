import { type Box3, Group, type Mesh, type Matrix4, type Object3D } from 'three';
import type { Color, CubeSnapshot } from '@arcanumcube/core';

import type { RenderFrame, SurfaceContact as ThreeSurfaceContact } from './plugin.js';
import type { ThreeCompute } from './three-effect-context.js';

export type { ThreeSurfaceContact };

export interface ThreeModelFrame {
    readonly snapshot: CubeSnapshot;
    readonly frame: RenderFrame;
    readonly pieceSpacing: number;
    readonly contacts: readonly ThreeSurfaceContact[];
    readonly compute?: ThreeCompute;
    /** Includes any temporary turn transform in model coordinates. */
    getPieceMatrix?(pieceId: number, target: Matrix4): boolean;
}

export interface ThreeModelHit {
    readonly pieceId: number;
    readonly color?: Color;
}

export interface ThreeCubeModel {
    readonly root: Group;
    readonly groups: ReadonlyMap<number, Group>;
    /** Optional rest bounds in model coordinates for picking through gaps. */
    readonly interactionBounds?: Box3;
    readonly pickables: readonly Object3D[];
    /** Additional appearance targets that do not participate in picking. */
    readonly appearanceTargets?: ReadonlyMap<Object3D, ThreeModelHit>;
    /** In wireframe mode, show boundaries and edges at or above this angle in degrees. */
    readonly wireframeEdgeThreshold?: number;
    readonly continuous?: boolean;
    update?(input: ThreeModelFrame): void;
    getHit(object: Object3D): ThreeModelHit | undefined;
}

export function createModelRegistry(root: Group) {
    const groups = new Map<number, Group>();
    const pickables: Mesh[] = [];
    const hits = new Map<Object3D, ThreeModelHit>();
    function addPiece(id: number) {
        const group = new Group();
        root.add(group);
        groups.set(id, group);
        return group;
    }
    function register(mesh: Mesh, hit: ThreeModelHit) {
        pickables.push(mesh);
        hits.set(mesh, hit);
    }
    return { groups, pickables, hits, addPiece, register };
}
