// Storage layout matches the packed instances in webgpu-draw.ts.
export function cubeShader(lattice?: { resolution: number; halfSize: number }) {
    return /* wgsl */ `
struct Scene {
    vp:mat4x4f, world:mat4x4f, eye:vec4f,
    pieces:array<mat4x4f,27>,
}
struct Instance {
    local:mat4x4f,
    color:vec4f,
    surface:vec4f, // roughness, metallic, environment intensity, piece ID
    emission:vec4f,
    finish:vec4f, thread:vec4f, // grain, alpha cutoff, wrinkles, stitches | thread RGB and bump scale
    contact:vec4f, direction:vec4f, // contact XYZ and depth | direction XYZ and unlit intensity
}
@group(0) @binding(0) var<uniform> scene:Scene;
@group(0) @binding(1) var<storage,read> instances:array<Instance>;
@group(0) @binding(2) var linearSampler:sampler;
@group(0) @binding(3) var albedo:texture_2d<f32>;
@group(0) @binding(4) var environment:texture_2d<f32>;
@group(0) @binding(5) var surfaceMap:texture_2d<f32>;
${
    lattice
        ? `
@group(0) @binding(6) var<storage,read> nodes:array<vec4f>;
fn deform(pos:vec3f, id:u32)->vec3f{
    const n=${lattice.resolution}u;
    let grid=(pos/(2.*${lattice.halfSize})+.5)*f32(n-1u);
    let cell=vec3u(clamp(floor(grid),vec3f(0.),vec3f(f32(n-2u))));
    let t=grid-vec3f(cell);
    let base=id*n*n*n+cell.x+n*(cell.y+n*cell.z);
    let z=base+n*n;
    let a=mix(nodes[base],nodes[base+1u],t.x);
    let b=mix(nodes[base+n],nodes[base+n+1u],t.x);
    let c=mix(nodes[z],nodes[z+1u],t.x);
    let d=mix(nodes[z+n],nodes[z+n+1u],t.x);
    return mix(mix(a,b,t.y),mix(c,d,t.y),t.z).xyz;
}
`
        : ''
}
struct Varying {
    @builtin(position) clip:vec4f,
    @location(0) normal:vec3f,
    @location(1) world:vec3f,
    @location(2) uv:vec2f,
    @location(4) tint:vec3f,
    @location(5) colorUV:vec2f,
    @location(3) @interpolate(flat) index:u32,
}
@vertex fn vertex(@location(0) position:vec3f,@location(1) normal:vec3f,@location(2) uv:vec2f,@location(3) tint:vec3f,@location(4) colorUV:vec2f,@builtin(instance_index) i:u32)->Varying{
    let part=instances[i];
    if(part.local[3].w==0.){
        return Varying(vec4f(2.,2.,2.,1.),vec3f(0.),vec3f(0.),uv,tint,colorUV,i);
    }
    let piece=scene.world*scene.pieces[u32(part.surface.w)];

    let rest=part.local*vec4f(position,1);
    ${
        lattice
            ? `
    let id=u32(part.surface.w);
    let q=deform(rest.xyz,id);
    let p=scene.world*vec4f(q,1.);
    let m=scene.world*mat4x4f(
        vec4f(deform(rest.xyz+.001*part.local[0].xyz,id)-q,0.),
        vec4f(deform(rest.xyz+.001*part.local[1].xyz,id)-q,0.),
        vec4f(deform(rest.xyz+.001*part.local[2].xyz,id)-q,0.),vec4f(0,0,0,1));
    let correction=vec3f(0.);
    `
            : `
    let m=piece*part.local;
    let delta=rest.xyz-part.contact.xyz;
    let falloff=max(0.,1.-dot(delta,delta)*10.);
    let depth=part.contact.w*falloff*falloff;
    let p=piece*(rest-vec4f(part.direction.xyz*depth,0));
    let correction=(piece*vec4f(delta,0)).xyz*40.*part.contact.w*falloff;
    `
    }
    let normals=mat3x3f(cross(m[1].xyz,m[2].xyz),cross(m[2].xyz,m[0].xyz),cross(m[0].xyz,m[1].xyz));
    return Varying(scene.vp*p,normalize(normals*normal-correction),p.xyz,uv,tint,colorUV,i);
}
override encodeSRGB:bool=true;
override wire:bool=false;
override cameraLighting:bool=false;
fn outputColor(c:vec3f,alpha:f32)->vec4f{
    let rgb=clamp(c, vec3f(0),vec3f(1));
    let encoded=select(rgb*12.92,1.055*pow(rgb,vec3f(1./2.4))-.055,rgb>vec3f(.0031308));
    return vec4f(select(rgb,encoded,encodeSRGB),alpha);
}
const pi=3.14159265;
fn visibility(x:f32,k:f32)->f32{return x/(x*(1.-k)+k);}
fn softbox(offset:vec2f, size:vec2f, spread:vec2f)->f32{
    let width=sqrt(size*size+spread*spread);
    let q=offset/width;
    return exp(-dot(q,q))*size.x*size.y/(width.x*width.y);
}
@fragment fn fragment(f:Varying,@builtin(front_facing) front:bool)->@location(0) vec4f {
    let part=instances[f.index];
    if(wire){return outputColor(part.color.rgb,1);}
    let surface=textureSample(surfaceMap,linearSampler,f.uv);
    let dx=dpdx(f.world);
    let dy=dpdy(f.world);
    let nx=cross(dy,f.normal);
    let ny=cross(f.normal,dx);
    let det=dot(dx,nx);
    let slope=(dpdx(surface.r)*nx+dpdy(surface.r)*ny)*sign(det)/max(abs(det),1e-10);
    // The demo orbits its camera. Three rotates the object under a fixed studio.
    var studioFrame=mat3x3f(vec3f(1,0,0),vec3f(0,1,0),vec3f(0,0,1));
    if(cameraLighting){
        let rows=transpose(scene.vp);
        let right=normalize(rows[0].xyz);
        let up=normalize(rows[1].xyz);
        studioFrame=transpose(mat3x3f(right,up,cross(right,up)));
    }
    let n=studioFrame*normalize(f.normal-slope*part.thread.w)*select(-1.,1.,front);
    let v=studioFrame*normalize(scene.eye.xyz-f.world);
    let l=normalize(vec3f(5,8,7));
    let h=normalize(v+l);
    let tex=textureSample(albedo,linearSampler,f.colorUV)*part.color;
    let grain=fract(sin(dot(floor(f.uv*320.),vec2f(12.9898,78.233)))*43758.545);
    let wrinkles=sin(35.*f.uv.x+sin(22.*f.uv.y))*sin(30.*f.uv.y);
    var base=tex.rgb*f.tint*(1.+(grain-.5)*part.finish.x+.11*wrinkles*part.finish.z);
    let edge=abs(f.uv-.5);
    let stitch=abs(max(edge.x,edge.y)-.43)<.011 && fract((f.uv.x+f.uv.y)*11.)<.68;
    if(part.finish.w>0. && stitch){base=part.thread.rgb;}
    let rough=max(part.surface.x*surface.g,.08);
    let metal=part.surface.y;
    let nl=max(dot(n,l),0.);
    let nv=max(dot(n,v),.001);
    let nh=max(dot(n,h),0.);
    let f0=mix(vec3f(.04),base,metal);
    let fresnel=f0+(1.-f0)*pow(1.-saturate(dot(h,v)),5.);
    let a2=pow(rough,4.);
    let d=nh*nh*(a2-1.)+1.;
    let distribution=a2/(pi*d*d);
    let k=(rough+1.)*(rough+1.)/8.;
    let spec=distribution*visibility(nl,k)*visibility(nv,k)*fresnel/max(4.*nv*nl,.001);
    let direct=((1.-fresnel)*base*(1.-metal)/pi+spec)*nl*2.5;
    // Linear sRGB values of the Three hemisphere light (ground 4a5361, sky e7edff).
    let sky=mix(vec3f(.06848,.0865,.11954),vec3f(.7991,.84687,1),n.y*.5+.5);
    let r=reflect(-v,n);
    let uv=vec2f(.5+atan2(r.z,r.x)/(2.*pi),.5-asin(clamp(r.y,-1.,1.))/pi);
    let reflected=textureSample(environment,linearSampler,uv).rgb;
    // Broaden the two studio lights with the angular spread of a rough reflection.
    let spread=rough*rough*vec2f(.22,.44);
    let studio=.12+3.*softbox(uv-vec2f(.23,.36),vec2f(.035,.26),spread)
        +1.5*softbox(uv-vec2f(.68,.21),vec2f(.17,.045),spread);
    let env=select(reflected,vec3f(.93,.97,1)*studio,part.emission.w>0.);
    let ambient=base*sky*(2./pi)*(1.-metal);
    let irradiance=vec3f(.32,.335,.35);
    let reflectedLight=mix(env,irradiance,rough*rough)*(f0+(1.-f0)*pow(1.-nv,5.));
    let indirect=(reflectedLight+irradiance*base*(1.-metal))*part.surface.z;
    if(tex.a<part.finish.y){discard;}
    let lit=select(direct+ambient+indirect,base*part.direction.w,part.direction.w>0.);
    return outputColor(lit+part.emission.rgb,tex.a);
}
`;
}
