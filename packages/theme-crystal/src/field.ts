import { half, bevel, tintHalf, corner } from './shape.js';

export const field = `
fn stickerMask(p: vec2f) -> f32 {
    let q: vec2f = abs(p) - vec2f(${tintHalf - corner});
    let edge: f32 = length(max(q,vec2f(0.0))) - ${corner};
    return 1.0-smoothstep(-0.005,0.005,edge);
}

fn unite(a: f32, b: f32) -> f32 {
    let k: f32 = max(0.09-abs(a-b),0.0);
    return min(a,b)-k*k/0.36;
}

fn shaft(p: vec3f) -> f32 {
    let q: vec2f = vec2f(length(p.xy)-0.15, abs(p.z)-0.46);
    return min(max(q.x,q.y),0.0)+length(max(q,vec2f(0.0)))-0.04;
}

fn spindle(p: vec3f) -> f32 {
    return unite(unite(shaft(p),shaft(p.yzx)),shaft(p.zxy));
}

fn normalAt(p: vec3f, faces: vec3f) -> vec3f {
    if (dot(faces,faces)>0.0) {
        return p-clamp(p,vec3f(-${half - bevel}),vec3f(${half - bevel}));
    }
    let e: vec2f = vec2f(0.00018,-0.00018);
    return e.xyy*spindle(p+e.xyy)+e.yyx*spindle(p+e.yyx)
          +e.yxy*spindle(p+e.yxy)+e.xxx*spindle(p+e.xxx);
}

fn safeInverse(v: vec3f) -> vec3f {
    return (step(vec3f(0.0),v)*2.0-vec3f(1.0))/max(abs(v),vec3f(0.0000001));
}

fn interval(p: vec3f, inv: vec3f, lo: vec3f, hi: vec3f) -> vec2f {
    let a: vec3f = (lo-p)*inv;
    let b: vec3f = (hi-p)*inv;
    let u: vec3f = min(a,b);
    let v: vec3f = max(a,b);
    return vec2f(max(max(u.x,u.y),max(u.z,0.0)), min(min(v.x,v.y),v.z));
}

// The bevel is the surface at radius r from a smaller box. Between crossings
// of the six inner planes the squared distance is a single quadratic, for
// either an edge cylinder or a corner sphere. Start on the outer slab and
// walk inward, reversing the ray for exits from this convex solid.
fn roundedHit(o: vec3f, d: vec3f, inv: vec3f, exiting: bool) -> f32 {
    let span: vec2f = interval(o,inv,vec3f(-${half}),vec3f(${half}));
    if (span.y<span.x) { return -1.0; }
    var start: f32 = span.x;
    var side: f32 = 1.0;
    if (exiting) { start=span.y; side=-1.0; }
    let p: vec3f = o+d*start;
    let inner: vec3f = vec3f(${half - bevel});
    let r2: f32 = ${bevel * bevel};
    let q: vec3f = max(abs(p)-inner,vec3f(0.0));
    if (dot(q,q)<=r2+0.0000003) { return start; }

    let a: vec3f = (-inner-p)*inv*side;
    let b: vec3f = (inner-p)*inv*side;
    let lo: vec3f = min(a,b);
    let hi: vec3f = max(a,b);
    let v: vec3f = d*side;
    var t: f32 = 0.0;
    for (var i: i32 = 0; i<7; i++) {
        let point: vec3f = p+v*t;
        let delta: vec3f = point-clamp(point,-inner,inner);
        let c: f32 = dot(delta,delta)-r2;
        if (c<=0.0) { return start+side*t; }
        let slope: f32 = dot(delta,v);
        if (slope>=0.0) { break; }
        let entered: vec3f = step(lo,vec3f(t));
        let left: vec3f = step(hi,vec3f(t));
        let activeAxes: vec3f = vec3f(1.0)-entered+left;
        // Parallel axes can have both planes far behind the ray.
        let nextPlane: vec3f = mix(mix(lo,hi,entered),vec3f(span.y-span.x),left);
        let end: f32 = min(min(nextPlane.x,nextPlane.y),min(nextPlane.z,span.y-span.x));
        let det: f32 = slope*slope-dot(v*v,activeAxes)*c;
        if (det>=0.0) {
            let root: f32 = t+c/(sqrt(det)-slope);
            if (root<=end) { return start+side*root; }
        }
        if (end>=span.y-span.x) { break; }
        t=end;
    }
    return -1.0;
}

// Only the smoothly joined central shafts need distance-field tracing.
fn spindleHit(o: vec3f, d: vec3f, inv: vec3f) -> f32 {
    let span: vec2f = interval(o,inv,vec3f(-0.501),vec3f(0.501));
    let scale: f32 = 1.0/length(d);
    var t: f32 = span.x;
    for (var i: i32 = 0; i<48; i++) {
        if (t>span.y) { break; }
        let dist: f32 = abs(spindle(o+t*d));
        if (dist<0.000075) { return t; }
        t+=dist*scale;
    }
    return -1.0;
}
`;
