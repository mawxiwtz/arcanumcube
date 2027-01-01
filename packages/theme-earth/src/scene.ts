import type { Vector, Color } from '@arcanumcube/core';
import type { MeshData } from '@arcanumcube/arcanumcube/geometry';
import { axes, axisAngle, identity, product, type Quaternion } from '@arcanumcube/arcanumcube/pose';

class Coordinates {
    x = 0;
    y = 0;
    z = 0;
    set(x: number, y: number, z: number) {
        this.x = x;
        this.y = y;
        this.z = z;
        return this;
    }
    setScalar(value: number) {
        return this.set(value, value, value);
    }
    array(): Vector {
        return [this.x, this.y, this.z];
    }
}

// A tile owns its scenery. A crossing moves the whole articulated resident to a new tile.
export class EarthNode {
    readonly position = new Coordinates();
    readonly rotation = new Coordinates();
    readonly scale = new Coordinates().setScalar(1);
    readonly children = new Set<EarthNode>();
    parent?: EarthNode;
    visible = true;
    basis: Quaternion = identity;
    constructor(public name = '') {}
    add(child: EarthNode) {
        child.parent?.children.delete(child);
        child.parent = this;
        this.children.add(child);
    }
    orientation() {
        let q = this.basis;
        const { x, y, z } = this.rotation;
        if (x) q = product(q, axisAngle(axes[0], x));
        if (y) q = product(q, axisAngle(axes[1], y));
        if (z) q = product(q, axisAngle(axes[2], z));
        return q;
    }
}
export class Surface extends EarthNode {
    pickOnly = false;
    revision = 0;
    color?: Color;
    constructor(
        name: string,
        readonly mesh: MeshData,
        readonly colors: Float32Array,
        readonly hot = false,
    ) {
        super(name);
    }
}
