import { Line, MathUtils, Mesh, Vector3 } from 'three';
import type { Object3D, PerspectiveCamera } from 'three';

interface EdgePoint {
    x: number;
    z: number;
}

// A point closer to the center and farther from the camera than another
// point on the same side cannot define the silhouette at any distance.
function include(edge: EdgePoint[], x: number, z: number) {
    for (const p of edge) if (p.x >= x && p.z >= z) return;
    for (let i = edge.length - 1; i >= 0; i--) {
        if (edge[i].x <= x && edge[i].z <= z) edge.splice(i, 1);
    }
    edge.push({ x, z });
}

function extent(edge: EdgePoint[], distance: number) {
    let width = 0;
    for (const p of edge) width = Math.max(width, p.x / (distance - p.z));
    return width;
}

// Measure once, after the initial rotation. Keep only the candidates for
// the left and right edges so resizes never depend on later turns or zoom.
export function initialCameraFit(root: Object3D, base: number) {
    const left: EdgePoint[] = [];
    const right: EdgePoint[] = [];
    const point = new Vector3();
    let radius = 0;
    root.updateWorldMatrix(true, true);
    root.traverseVisible((object) => {
        if (!(object instanceof Mesh || object instanceof Line)) return;
        if (!Array.isArray(object.material) && !object.material.visible) return;
        const positions = object.geometry.getAttribute('position');
        if (!positions) return;
        for (let i = 0; i < positions.count; i++) {
            point.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld);
            radius = Math.max(radius, point.lengthSq());
            include(point.x < 0 ? left : right, Math.abs(point.x), point.z);
        }
    });
    radius = Math.sqrt(radius);
    return {
        radius,
        distance(camera: PerspectiveCamera) {
            const limit = 0.75 * 2 * camera.aspect * Math.tan(MathUtils.degToRad(camera.fov / 2));
            const width = (z: number) => extent(left, z) + extent(right, z);
            if (width(base) <= limit) return base;
            // Perspective projection depends on the depth of each edge.
            let near = base;
            let far = radius + (2 * radius) / limit;
            for (let i = 0; i < 24; i++) {
                const mid = (near + far) / 2;
                if (width(mid) > limit) near = mid;
                else far = mid;
            }
            return far;
        },
    };
}
