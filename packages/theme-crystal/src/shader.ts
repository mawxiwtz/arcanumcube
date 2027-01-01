import { traversal } from './traversal.js';
import { half, bevel } from './shape.js';

// The optical path is identical on both backends. Keep the portable subset
// explicitly typed, with matching GLSL/WGSL constructors and built-ins.
function glsl(source: string) {
    return source
        .replace(/fn (\w+)\(([^)]*)\) -> (\w+)/g, '$3 $1($2)')
        .replace(/\b(?:var |let )?(\w+): (\w+(?:<f32>)?)/g, '$2 $1')
        .replaceAll('texture_2d<f32>', 'sampler2D')
        .replaceAll('texture_depth_2d', 'sampler2D')
        .replaceAll('mat4x4f', 'mat4')
        .replace(/vec([234])f/g, 'vec$1')
        .replaceAll('i32', 'int')
        .replaceAll('f32', 'float');
}

export function shader(gpu: boolean, native?: { reversedZ?: boolean }) {
    const { helpers: geometry, read, localRay, load } = traversal(gpu);
    const sample = (name: string, uv: string) =>
        gpu ? `textureSampleLevel(${name},smp,${uv},0.0)` : `textureLod(${name},${uv},0.0)`;
    const helpers =
        geometry +
        `
// Project the outgoing line, including the lateral displacement inside
// the solid. Solve clip.z / clip.w = sampled depth iteratively.
fn backdrop(p: vec3f, v: vec3f, vp: mat4x4f, bg: texture_2d<f32>, zbuf: texture_depth_2d${gpu ? ', smp: sampler' : ''}) -> vec4f {
    let a: vec4f = vp*vec4f(p,1.0);
    let b: vec4f = vp*vec4f(v,0.0);
    var t: f32 = 1.0;
    var uv: vec2f = vec2f(0.0);
    for (var k: i32 = 0; k<6; k++) {
        let c: vec4f = a+b*t;
        if (c.w<=0.0) { return vec4f(0.0); }
        uv = c.xy/c.w*vec2f(0.5,${gpu ? '-' : ''}0.5)+vec2f(0.5);
        if (min(uv.x,uv.y)<0.0 || max(uv.x,uv.y)>=1.0) { return vec4f(0.0); }
        let z: f32 = ${gpu ? 'textureLoad(zbuf,vec2i(uv*vec2f(textureDimensions(zbuf))),0)' : 'textureLod(zbuf,uv,0.0).r*2.0-1.0'};
        if (${native ? 'scene.settings.w>0.0 || ' : ''}${native?.reversedZ ? 'z<=0.000001' : 'z>=0.999999'}) {
            // A screen background has no geometry. Intersect a virtual
            // plane one model unit behind the exit for finite parallax.
            if(k==0) { return ${sample('bg', 'uv')}; }
            return vec4f(0.0);
        }
        if (abs(c.z-z*c.w)<0.00001) { return ${sample('bg', 'uv')}; }
        let denom: f32 = b.z-z*b.w;
        if(abs(denom)<0.000001) { break; }
        t = (z*a.w-a.z)/denom;
        if(t<=0.0) { break; }
    }
    return vec4f(0.0);
}

fn studio(env: texture_2d<f32>, v: vec3f${gpu ? ', smp: sampler' : ''}) -> vec3f {
    let uv: vec2f = vec2f(${gpu ? 'atan2' : 'atan'}(v.z,v.x)*0.159154943+0.5,asin(clamp(v.y,-1.0,1.0))*0.318309886+0.5);
    ${
        native
            ? `if(scene.axis.w>0.0){
      let a=(uv-vec2f(.23,.64))/vec2f(.035,.26);
      let b=(uv-vec2f(.68,.79))/vec2f(.17,.045);
      return vec3f(.93,.97,1.)*(.12+3.*exp(-dot(a,a))+1.5*exp(-dot(b,b)));
    }`
            : ''
    }
    return ${sample('env', 'uv')}.rgb;
}
`;
    const sampler = gpu ? ',smp' : '';
    const signature = `(rayOrigin: vec3f, rayDirection: vec3f, vp: mat4x4f, world: mat4x4f,
    settings: vec4f, clarity: f32, grid: vec4f, turnAxis: vec3f, poses: texture_2d<f32>, env: texture_2d<f32>, bg: texture_2d<f32>, zbuf: texture_depth_2d${gpu ? ', smp: sampler' : ''}) -> mat4x4f`;
    const trace = `
fn crystalTrace${signature} {
    let ratio: f32 = (settings.x-1.0)/(settings.x+1.0);
    let f0: f32 = ratio*ratio;
    var p: vec3f = rayOrigin;
    var v: vec3f = normalize(rayDirection);
    var through: vec3f = vec3f(1.0);
    var light: vec3f = vec3f(0.0);
    var firstDepth: f32 = -1.0;
    var inside: i32 = -1;
    var background: vec4f = vec4f(0.0);

    for (var bounce: i32 = 0; bounce<16; bounce++) {
        let result: vec2f = closest(p,v,inside,grid,turnAxis,poses);
        let best: f32 = result.x;
        let id: i32 = i32(result.y);
        if (id<0) {
            if (firstDepth<0.0) { discard; }
            if (settings.z>0.0) { background=backdrop(p,v,vp,bg,zbuf${sampler}); }
            break;
        }
        ${localRay}
        let faces: vec3f = ${read(5)};
        let localHit: vec3f = o+best*d;
        let g: vec3f = normalAt(localHit,faces);
        var n: vec3f = normalize(a.xyz*g.x+b.xyz*g.y+c.xyz*g.z);
        var eta: f32 = 1.0/settings.x;
        if (inside>=0) {
            n = -n;
            eta=settings.x;
        }
        p += best*v;
        if(firstDepth<0.0) {
            let clip: vec4f = vp*vec4f(p,1.0);
            firstDepth = ${gpu ? 'clip.z/clip.w' : '0.5*clip.z/clip.w+0.5'};
        }
        let cosine: f32 = clamp(-dot(v,n),0.0,1.0);
        let k: f32 = 1.0-eta*eta*(1.0-cosine*cosine);
        let reflected: vec3f = reflect(v,n);
        if(k<=0.0) {
            v=reflected;
            p+=n*0.00035;
            continue;
        }
        // Unpolarized dielectric Fresnel. Trace the full transmitted path
        // and all total internal reflections; close secondary lobes with HDR.
        let ct: f32 = sqrt(k);
        let rs: f32 = (eta*cosine-ct)/(eta*cosine+ct);
        let rp: f32 = (cosine-eta*ct)/(cosine+eta*ct);
        // Remove the normal-incidence floor while preserving the grazing
        // limit. Reflection and transmission use the same adjusted fraction.
        let fresnel: f32 = 0.5*(rs*rs+rp*rp);
        let clear: f32 = clamp((fresnel-f0)/max(1.0-f0,0.000001),0.0,1.0);
        let f: f32 = mix(fresnel,clear,clarity);
        let direction: vec3f = normalize((world*vec4f(reflected,0.0)).xyz);
        var reflectedLight: vec3f = studio(env,direction${sampler});
        if (bounce==0) {
            let panel: f32 = 1.0-smoothstep(0.0,0.12,abs(direction.y-0.54+direction.x*0.3));
            let strip: f32 = 1.0-smoothstep(0.0,0.07,abs(direction.x+0.78));
            reflectedLight+=vec3f(0.94,0.98,1.0)*(panel*2.0+strip*3.5);
        }
        light += through*f*reflectedLight*settings.y;
        through *= 1.0-f;
        // A front-facing thin filter attenuates only the transmitted ray.
        // Its optical path grows with the refracted angle inside the glass.
        if (inside<0) {
            let side: vec3f = localHit*faces;
            var col: i32 = -1;
            var uv: vec2f = localHit.xy;
            if (side.x>${half - bevel}) { col=6; uv=localHit.yz; }
            else if (side.y>${half - bevel}) { col=7; uv=localHit.zx; }
            else if (side.z>${half - bevel}) { col=8; }
            if (col>=0) {
                let optical: vec3f = ${load('id', 'col')}.xyz;
                if (dot(optical,optical)>0.0) {
                    through *= exp(-optical*(stickerMask(uv)/ct));
                }
            }
        }
        v = normalize(eta*v+(eta*cosine-ct)*n);
        p -= n*0.00035;
        if(inside>=0) { inside=-1; } else { inside=id; }
        if(max(max(through.x,through.y),through.z)<0.002) { break; }
    }

    // On an alpha canvas there is no DOM texture to refract. Light the
    // transmitted path with the studio and preserve clear glass coverage.
    let outgoing: vec3f = normalize((world*vec4f(v,0.0)).xyz);
    let fill: vec3f = studio(env,outgoing${sampler})*0.25;
    let alpha: f32 = 1.0-min(min(through.x,through.y),through.z);
    let opacity: f32 = mix(alpha,1.0,background.a);
    let radiance: vec3f = light+through*(background.rgb+fill*alpha*(1.0-background.a));
    return mat4x4f(vec4f(radiance/max(opacity,0.001),opacity),vec4f(firstDepth),vec4f(0.0),vec4f(0.0));
}
`;
    return gpu ? trace + helpers : glsl(helpers + trace);
}
