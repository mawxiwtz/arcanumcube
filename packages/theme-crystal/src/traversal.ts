import { field } from './field.js';

export function traversal(gpu: boolean) {
    const load = (row: string, col: string) =>
        gpu ? `textureLoad(poses,vec2i(${col},${row}),0)` : `texelFetch(poses,ivec2(${col},${row}),0)`;
    const row = (i: number) => load('id', String(i));
    const read = (i: number) => row(i) + '.xyz';
    const localRay = `
        let a: vec4f = ${row(2)};
        let b: vec4f = ${row(3)};
        let c: vec4f = ${row(4)};
        let point: vec4f = vec4f(p,1.0);
        let o: vec3f = vec3f(dot(point,a),dot(point,b),dot(point,c));
        let d: vec3f = vec3f(dot(v,a.xyz),dot(v,b.xyz),dot(v,c.xyz));`;

    const helpers =
        field +
        `
fn pieceHit(p: vec3f, v: vec3f, id: i32, exiting: bool, poses: texture_2d<f32>) -> f32 {
    ${localRay}
    let inv: vec3f = safeInverse(d);
    let faces: vec3f = ${read(5)};
    if (dot(faces,faces)==0.0) { return spindleHit(o,d,inv); }
    return roundedHit(o,d,inv,exiting);
}

// Three cells per dimension give at most six internal plane crossings.
// A turn uses two grids. One excludes the moving slice, the other includes
// only that slice after transforming the ray by the inverse turn.
fn gridHit(p: vec3f, v: vec3f, grid: vec4f, axis: vec3f, poses: texture_2d<f32>) -> vec2f {
    let spacing: f32 = grid.x;
    let extent: vec3f = vec3f(1.5*spacing);
    var best: vec2f = vec2f(10000.0,-1.0);
    var origin: vec3f = p;
    var dir: vec3f = v;
    for (var passIndex: i32 = 0; passIndex<2; passIndex++) {
        if (passIndex==1) {
            if (grid.w==2.0) { break; }
            origin=p*grid.y+cross(axis,p)*grid.z+axis*dot(axis,p)*(1.0-grid.y);
            dir=v*grid.y+cross(axis,v)*grid.z+axis*dot(axis,v)*(1.0-grid.y);
        }
        let inv: vec3f = safeInverse(dir);
        let span: vec2f = interval(origin,inv,-extent,extent);
        if (span.x>span.y || span.x>=best.x) { continue; }
        let stepDir: vec3f = sign(inv);
        var cell: vec3f = clamp(floor((origin+dir*span.x)/spacing+vec3f(0.5)),vec3f(-1.0),vec3f(1.0));
        var next: vec3f = ((cell+stepDir*0.5)*spacing-origin)*inv;
        for (var i: i32 = 0; i<7; i++) {
            if ((dot(cell,axis)==grid.w)==(passIndex==1)) {
                let index: i32 = i32(13.0+dot(cell,vec3f(1.0,3.0,9.0)));
                var t: f32 = -1.0;
                if (index==13) {
                    t=pieceHit(p,v,i32(${load('index', '0')}.w),false,poses);
                } else {
                    // A committed quarter turn preserves the rounded box.
                    t=roundedHit(origin-cell*spacing,dir,inv,false);
                }
                if (t>=0.0) {
                    if (t<best.x) { best=vec2f(t,${load('index', '0')}.w); }
                    break;
                }
            }
            let boundary: f32 = min(min(next.x,next.y),next.z);
            if (boundary>=min(span.y,best.x)) { break; }
            let crossed: vec3f = step(next,vec3f(boundary));
            cell+=stepDir*crossed;
            if (dot(cell,cell)>3.0) { break; }
            next+=abs(inv)*spacing*crossed;
        }
    }
    return best;
}

fn closest(p: vec3f, v: vec3f, inside: i32, grid: vec4f, axis: vec3f, poses: texture_2d<f32>) -> vec2f {
    if (inside>=0) {
        let t: f32 = pieceHit(p,v,inside,true,poses);
        if (t<0.0) { return vec2f(10000.0,-1.0); }
        return vec2f(t,f32(inside));
    }
    if (grid.x>0.0) { return gridHit(p,v,grid,axis,poses); }

    // Scattered pieces have arbitrary positions, rotations and scales.
    var best: vec2f = vec2f(10000.0,-1.0);
    let inv: vec3f = safeInverse(v);
    for (var id: i32 = 0; id<27; id++) {
        let span: vec2f = interval(p,inv,${read(0)},${read(1)});
        if (span.y<span.x || span.x>=best.x) { continue; }
        let t: f32 = pieceHit(p,v,id,false,poses);
        if (t>=0.0 && t<best.x) { best=vec2f(t,f32(id)); }
    }
    return best;
}
`;
    return { helpers, read, localRay, load };
}
