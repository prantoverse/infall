import * as THREE from 'three';
import { EffectComposer } from './lib/postprocessing/EffectComposer.js';
import { RenderPass } from './lib/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './lib/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './lib/postprocessing/OutputPass.js';
import { ShaderPass } from './lib/postprocessing/ShaderPass.js';
import { RoundedBoxGeometry } from './lib/geometries/RoundedBoxGeometry.js';

export const SLASH = new THREE.Color(0.26, 0.12, 1.0), TAPC = new THREE.Color(1.0, 0.3, 0.05);
export const HOLE_Z = -75, HOLE_R = 11;
const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+17.; a*=.5; } return s; }`;

export function makeWorld(canvas, reduce) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
  const api = {}, space = [], dream = []; // things that belong to one world only
  const specNow = new Float32Array(32), specTex = new THREE.DataTexture(new Uint8Array(32), 32, 1, THREE.RedFormat); specTex.magFilter = specTex.minFilter = THREE.LinearFilter; specTex.unpackAlignment = 1; specTex.needsUpdate = true;
  const u = { uT: { value: 0 }, uBass: { value: 0 }, uMid: { value: 0 }, uTreble: { value: 0 }, uKick: { value: 0 }, uFlash: { value: new THREE.Color(0, 0, 0) }, uFlow: { value: 0 }, uOpen: { value: 0 }, uRip: { value: 9 }, uC2: { value: new THREE.Vector3(3, 0, 0.2) }, uSpec: { value: specTex }, uDream: { value: 1 }, uTop: { value: new THREE.Color() }, uMidC: { value: new THREE.Color() }, uLow: { value: new THREE.Color() },
    uW: { value: Array.from({ length: 5 }, () => new THREE.Vector4(99, 0, 0, 0)) }, uPix: { value: 1 } };

  // --- black hole, bent starlight, vertical jet
  const hole = new THREE.Group(); scene.add(hole);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(520, 300), new THREE.ShaderMaterial({ uniforms: u, depthWrite: false, toneMapped: false,
    vertexShader: `varying vec2 vP; void main(){ vP=position.xy/${HOLE_R.toFixed(1)}; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vP; uniform float uT,uBass,uMid,uTreble,uKick,uOpen,uRip; uniform vec3 uFlash,uC2,uTop,uMidC,uLow; uniform sampler2D uSpec; ${NOISE}
    float spec(float a){ return texture2D(uSpec,vec2((abs(a)/3.14159*30.+.5)/32.,.5)).r; }
    vec3 stars(vec2 p,float dens){ vec2 g=floor(p), f=fract(p)-.5; float h=hash(g); if(h>dens) return vec3(0.); vec2 o=(vec2(hash(g+3.1),hash(g+7.7))-.5)*.7; float d=length(f-o), s=hash(g+1.7);
      float tw=.55+.45*sin(uT*(1.+s*3.)+s*40.); return mix(vec3(.55,.75,1.),vec3(1.,.7,.45),step(.82,s))*smoothstep(.09*(.4+s),0.,d)*(.25+s*s*1.6)*tw*(1.+uTreble); }
    void main(){ vec2 p=vP; float r=length(p), a=atan(p.y,p.x), sp=spec(atan(p.x,-p.y)), R=max(uOpen*(1.+.07*uBass+.05*uKick+.10*sp),.0001);
      vec2 e=p-uC2.xy; float r2=length(e), R2=max(uC2.z*uOpen,.0001);
      float rr=1.+uRip*8., wv=exp(-uRip*1.7)*exp(-pow((r-rr)*1.1,2.))*uOpen;
      vec2 q=p*(1.-1.05*R*R/max(r*r,.05)-wv*.28)-e*R2*R2*1.05/max(r2*r2,.004);                       // light bends around the mass
      vec3 c=vec3(.0012,.0026,.007);
      c+=stars(q*5.,.2)+stars(q*11.+9.,.12)*.6;
      // painted sky: dusk gradient and slow brushed clouds, meeting the floor at the horizon
      float hy=p.y-.17, y=max(hy,0.); vec3 sk=mix(uLow,uMidC,smoothstep(0.,1.9,y)); sk=mix(sk,uTop,smoothstep(1.,4.6,y)); sk*=smoothstep(-1.6,-.1,hy);
      vec2 cu=q*vec2(.36,.62)+vec2(uT*.012,0.); float wp=vn(cu*1.7+uT*.02); cu+=wp*.7; float cf=fbm(cu), cg=vn(cu*2.+vec2(-.5,.55));
      float cm=smoothstep(.44,.64,cf)*smoothstep(.1,1.2,y); sk=mix(sk,mix(uMidC*.55,uLow*1.25+.03,smoothstep(.25,.8,cf*1.3-cg*.35+.1)),cm*.85);
      c=c*smoothstep(1.6,4.5,y)*(1.-cm)*1.5+sk*(.8+.35*uBass);
      c+=mix(uLow,vec3(.3,.4,.9),.4)*wv*.35;
      // the hole is the pupil of a great eye: lids, ivory, iris
      { float W=4.6, ey=p.y*(1.+.05*p.x*sign(p.y)); float open=uOpen*(1.-.06*uKick); float lid=1.72*open*max(0.,1.-pow(abs(p.x)/W,2.1)); float dl=(abs(ey)-lid); float in_=smoothstep(.03,-.03,dl)*step(abs(p.x),W);
        vec3 iv=mix(vec3(.30,.17,.20),vec3(.50,.39,.36),smoothstep(W,.8,abs(p.x)))*(.55+.45*smoothstep(0.,.8,-dl)); iv*=.93+.14*vn(p*vec2(3.,9.));
        float ir=smoothstep(1.98,1.9,r); float fib=fbm(vec2(a*9.,r*1.6-uT*.05))*.6+.4*vn(vec2(a*34.,r*2.)); vec3 irc=mix(vec3(.02,.20,.34),vec3(.10,.55,.62),fib); irc=mix(irc,vec3(.95,.42,.10),smoothstep(1.55,1.02,r+.35*fib-.1)); irc*=(.55+.9*fib)*(.6+.35*uMid+.5*uKick+.8*sp)*smoothstep(2.,1.75,r);
        vec3 eye=mix(iv*.62,irc,ir); eye*=.35+.65*smoothstep(0.,.55,-dl); c=mix(c,eye,in_*step(.02,uOpen));
        float ln=exp(-abs(dl)*(dl>0.?9.:22.))*step(abs(p.x),W+.2)*smoothstep(W+.25,W-.9,abs(p.x)); c=mix(c,uTop*.35,ln*.9);
        if(ey>0.&&dl>0.){ float k=p.x*3.1+p.x*dl*.9; float la=smoothstep(.34,.0,abs(fract(k)-.5)+dl*.62)*smoothstep(W,W-1.3,abs(p.x)); c=mix(c,uTop*.25,la*.95); } }
      float sw=a+uT*.5+1.6/r; float st=fbm(vec2(r*13.,0.)+vec2(cos(sw),sin(sw))*1.6);
      float d=r-R; float glow=exp(-max(d,0.)*(5.6-1.8*uBass))+.10*exp(-max(d,0.)*1.5);
      vec3 ringC=mix(vec3(.8,.22,.05),vec3(1.,.62,.28),st);
      float side=.65+.55*sin(a-1.2+uT*.25);
      c+=ringC*glow*(.05+1.25*st*st)*side*(.12+.4*uMid+.8*uKick+1.2*sp)*uOpen;
      c+=vec3(1.,.80,.55)*exp(-pow((d-.03)*42.,2.))*(.7+1.5*uKick+.6*uTreble+1.6*sp)*uOpen;     // photon ring
      c+=uFlash*glow*(.35+st)*uOpen;
      float d2=r2-R2; c+=mix(vec3(.45,.12,1.),vec3(1.,.45,.2),.5+.5*sin(atan(e.y,e.x)+uT*1.7))*(exp(-pow(d2/(R2*.09),2.))*1.5+exp(-max(d2,0.)*(5./R2)*.32)*.35)*(.45+1.4*uMid+uKick)*step(.001,uC2.z*uOpen); c*=smoothstep(R2*.97,R2*1.03,r2);
      c*=smoothstep(R-.012,R+.02,r); gl_FragColor=vec4(c,1.); }` }));
  const skyDream = sky.material, skySpace = new THREE.ShaderMaterial({ uniforms: u, depthWrite: false, toneMapped: false,
    vertexShader: `varying vec2 vP; void main(){ vP=position.xy/${HOLE_R.toFixed(1)}; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vP; uniform float uT,uBass,uMid,uTreble,uKick,uOpen,uRip; uniform vec3 uFlash,uC2; uniform sampler2D uSpec; ${NOISE}
    float spec(float a){ return texture2D(uSpec,vec2((abs(a)/3.14159*30.+.5)/32.,.5)).r; }
    vec3 stars(vec2 p,float dens){ vec2 g=floor(p), f=fract(p)-.5; float h=hash(g); if(h>dens) return vec3(0.); vec2 o=(vec2(hash(g+3.1),hash(g+7.7))-.5)*.7; float d=length(f-o), s=hash(g+1.7);
      float tw=.55+.45*sin(uT*(1.+s*3.)+s*40.); return mix(vec3(.55,.75,1.),vec3(1.,.7,.45),step(.82,s))*smoothstep(.09*(.4+s),0.,d)*(.25+s*s*1.6)*tw*(1.+uTreble); }
    void main(){ vec2 p=vP; float r=length(p), a=atan(p.y,p.x), sp=spec(atan(p.x,-p.y)), R=max(uOpen*(1.+.07*uBass+.05*uKick+.10*sp),.0001);
      vec2 e=p-uC2.xy; float r2=length(e), R2=max(uC2.z*uOpen,.0001);
      float rr=1.+uRip*8., wv=exp(-uRip*1.7)*exp(-pow((r-rr)*1.1,2.))*uOpen;
      vec2 q=p*(1.-1.05*R*R/max(r*r,.05)-wv*.28)-e*R2*R2*1.05/max(r2*r2,.004);                       // light bends around the mass
      vec3 c=vec3(.0012,.0026,.007);
      c+=stars(q*5.,.2)+stars(q*11.+9.,.12)*.6;
      float neb=fbm(q*.55+vec2(uT*.01,0.)); c+=vec3(.004,.016,.05)*smoothstep(.45,.85,neb);
      float wob=(fbm(vec2(q.y*.45-uT*.12*sign(p.y),3.))-.5)*.7;
      float jet=exp(-pow((q.x+wob)/(.42+.12*abs(p.y)*.25+.25*uBass),2.));
      float jf=fbm(vec2(q.x*2.6+3.,q.y*.7-uT*.35*sign(p.y))); jet*=.08+2.*jf*jf; c+=vec3(.05,.16,.5)*wv*.16; c+=uOpen*vec3(.008,.085,.25)*jet*(.35+1.*uBass)*smoothstep(7.5,.4,abs(p.y));
      float sw=a+uT*.5+1.6/r; float st=fbm(vec2(r*13.,0.)+vec2(cos(sw),sin(sw))*1.6);
      float d=r-R; float glow=exp(-max(d,0.)*(5.6-1.8*uBass))+.10*exp(-max(d,0.)*1.5);
      vec3 ringC=mix(vec3(.015,.16,.8),vec3(.16,.55,1.),st);
      float side=.65+.55*sin(a-1.2+uT*.25);
      c+=ringC*glow*(.05+1.25*st*st)*side*(.5+.8*uMid+1.3*uKick+1.9*sp)*uOpen;
      c+=vec3(.35,.72,1.)*exp(-pow((d-.03)*42.,2.))*(.7+1.5*uKick+.6*uTreble+1.6*sp)*uOpen;     // photon ring
      c+=uFlash*glow*(.35+st)*uOpen;
      float d2=r2-R2; c+=mix(vec3(.45,.12,1.),vec3(1.,.45,.2),.5+.5*sin(atan(e.y,e.x)+uT*1.7))*(exp(-pow(d2/(R2*.09),2.))*1.5+exp(-max(d2,0.)*(5./R2)*.32)*.35)*(.45+1.4*uMid+uKick)*step(.001,uC2.z*uOpen); c*=smoothstep(R2*.97,R2*1.03,r2);
      c*=smoothstep(R-.012,R+.02,r); gl_FragColor=vec4(c,1.); }` });
  sky.renderOrder = -10; sky.position.z = -0.5; hole.add(sky);
  // AFTERIMAGE's Void accretion disk
  { const N = 5000, pos = new Float32Array(N * 3), seed = new Float32Array(N); for (let i = 0; i < N; i++) { const r = 1.12 + Math.pow(Math.random(), 1.8) * 1.7, a = Math.random() * 6.283; pos.set([Math.cos(a) * r, (Math.random() - 0.5) * 0.05 * r, Math.sin(a) * r], i * 3); seed[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const disk = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: `attribute float aSeed; uniform float uT,uBass,uKick,uPix; varying float vS; void main(){ vec3 p=position; float r=length(p.xz); float a=atan(p.z,p.x)+uT*.55/(.35+r*.65); p.xz=r*(1.+.05*uKick)*vec2(cos(a),sin(a)); p.y+=sin(uT*.6+aSeed*6.2831)*.02; vec4 mv=modelViewMatrix*vec4(p,1.); gl_PointSize=95.*uPix*(.5+aSeed)*(1.+uBass*.9)/max(-mv.z,1.); vS=aSeed; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float uKick,uMid,uOpen,uDream; uniform vec3 uFlash; varying float vS; void main(){ float a=smoothstep(.5,0.,length(gl_PointCoord-.5)); a*=a; gl_FragColor=vec4((mix(mix(vec3(.05,.32,1.),vec3(1.,.55,.25),step(.86,vS)),mix(vec3(.9,.42,.16),vec3(.3,.7,.9),step(.8,vS)),uDream)+uFlash)*a*(.28+.5*uMid+.7*uKick)*uOpen,1.); }` }));
    api.disk = disk; disk.rotation.set(0.2, 0, 0.16); disk.frustumCulled = false; hole.add(disk); }

  // --- open space: dust streaming out of the hole and drifting rocks, both lit by each new cube's colour
  const LIT = `vec3 lit(float z,float w){ vec3 c=vec3(0.); for(int i=0;i<5;i++) c+=mix(vec3(.26,.14,1.),vec3(1.,.3,.05),uW[i].y)*exp(-pow((z-uW[i].x)*w,2.))*uW[i].z; return c; }`;
  { const N = 1100, p = new Float32Array(N * 6), e = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const a = Math.random() * 6.283, r = 3.6 + Math.pow(Math.random(), 0.7) * 26, z = Math.random(); p.set([Math.cos(a) * r, Math.sin(a) * r, z, Math.cos(a) * r, Math.sin(a) * r, z], i * 6); e[i * 2 + 1] = 0.5 + Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aE', new THREE.BufferAttribute(e, 1));
    const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: `attribute float aE; uniform float uFlow,uKick; varying float vZ,vE; void main(){ float k=fract(position.z+uFlow); float z=-72.+k*88.; vec3 p=vec3(position.xy*(.22+.78*smoothstep(-72.,-6.,z)),z-aE*(.35+2.6*uKick)); vZ=z; vE=1.-min(aE,1.); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying float vZ,vE; uniform float uTreble,uOpen; uniform vec4 uW[5]; ${LIT} void main(){ vec3 c=vec3(.55,.34,.30)*(.35+.6*uTreble)+lit(vZ,.12)*2.2; gl_FragColor=vec4(c*smoothstep(-70.,-45.,vZ)*(.25+.75*vE)*(.12+.88*uOpen),1.); }` }));
    m.frustumCulled = false; scene.add(m); dream.push(m); }
  { const N = 1100, p = new Float32Array(N * 6), e = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const a = Math.random() * 6.283, r = 3.6 + Math.pow(Math.random(), 0.7) * 26, z = Math.random(); p.set([Math.cos(a) * r, Math.sin(a) * r, z, Math.cos(a) * r, Math.sin(a) * r, z], i * 6); e[i * 2 + 1] = 0.5 + Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aE', new THREE.BufferAttribute(e, 1));
    const m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: `attribute float aE; uniform float uFlow,uKick; varying float vZ,vE; void main(){ float k=fract(position.z+uFlow); float z=-72.+k*88.; vec3 p=vec3(position.xy*(.22+.78*smoothstep(-72.,-6.,z)),z-aE*(.35+2.6*uKick)); vZ=z; vE=1.-min(aE,1.); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying float vZ,vE; uniform float uTreble,uOpen; uniform vec4 uW[5]; ${LIT} void main(){ vec3 c=vec3(.10,.26,.6)*(.35+.6*uTreble)+lit(vZ,.12)*2.2; gl_FragColor=vec4(c*smoothstep(-70.,-45.,vZ)*(.25+.75*vE)*(.12+.88*uOpen),1.); }` }));
    m.frustumCulled = false; scene.add(m); space.push(m); }
  { const N = 46, b = new THREE.IcosahedronGeometry(1, 1), q = b.attributes.position; // dent the ball into a rock; equal corners move together
    for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), k = 0.78 + 0.34 * Math.abs(Math.sin(x * 5.1 + y * 3.7 + z * 4.3)); q.setXYZ(i, x * k, y * k * 0.8, z * k); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', q); g.instanceCount = N; const o = new Float32Array(N * 4), s = new Float32Array(N);
    for (let i = 0; i < N; i++) { const a = Math.random() * 6.283, r = 8 + Math.random() * 17; o.set([Math.cos(a) * r, Math.sin(a) * r, Math.random(), 0.16 + Math.pow(Math.random(), 3) * 1.5], i * 4); s[i] = Math.random() * 6.283; }
    g.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 1));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, toneMapped: false,
      vertexShader: `attribute vec4 aO; attribute float aS; uniform float uFlow,uT,uOpen; varying vec3 vW; void main(){ float a=uT*.25+aS*3.; vec3 p=position*aO.w*uOpen; p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz; p.xy=mat2(cos(aS),-sin(aS),sin(aS),cos(aS))*p.xy; float z=-72.+fract(aO.z+uFlow*.35)*90.; p+=vec3(aO.xy*(.35+.65*smoothstep(-72.,-10.,z)),z); vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec3 vW; uniform float uKick,uBass; uniform vec4 uW[5]; ${LIT} void main(){ vec3 n=normalize(cross(dFdx(vW),dFdy(vW))); vec3 l=normalize(vec3(0.,0.,-75.)-vW); float d=max(dot(n,l),0.), side=max(dot(n,normalize(vec3(-vW.xy,0.))),0.);
        vec3 c=vec3(.004,.006,.012)+vec3(.05,.22,.6)*(d*1.1+side*.22)*(.5+.6*uBass+.8*uKick)+lit(vW.z,.1)*(.15+side*1.1); gl_FragColor=vec4(c*smoothstep(-72.,-50.,vW.z),1.); }` }));
    m.frustumCulled = false; scene.add(m); space.push(m); }

  // a checkered floor sliding out from under the eye
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(420, 90), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec3 vW; uniform float uFlow,uBass,uKick,uOpen; uniform vec3 uTop,uMidC,uLow; uniform vec4 uW[5]; ${LIT}
      void main(){ vec2 g=vec2(vW.x,vW.z-uFlow*88.)/6.; vec2 w=max(fwidth(g),vec2(1e-4)); vec2 t=abs(fract(g*.5)-.5)*2.; vec2 s=smoothstep(.5-w,.5+w,t); float ck=mix(s.x+s.y-2.*s.x*s.y,.5,smoothstep(.35,1.1,max(w.x,w.y))); float far=smoothstep(-22.,-74.,vW.z);
        vec3 c=mix(uTop*.55,uLow*.62+uMidC*.25,ck); c+=vec3(1.,.55,.22)*exp(-abs(vW.x)*.13)*far*(.10+.22*uBass+.3*uKick)*uOpen; c+=lit(vW.z,.1)*(.08+.3*ck); c=mix(c,uLow*.8,far*far*.75); gl_FragColor=vec4(c,smoothstep(130.,50.,abs(vW.x))*smoothstep(-6.,-24.,vW.z)); }` }));
    m.rotation.x = -Math.PI / 2; m.position.set(0, -13, -31); m.renderOrder = -9; scene.add(m); dream.push(m); }
  // doors, arches, stairs, spheres and a crescent, adrift around the eye
  { const bx = (w, h, d, x = 0, y = 0, z = 0, ry = 0) => new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z).toNonIndexed();
    const join = (gs) => { const n = gs.reduce((a, g) => a + g.attributes.position.array.length, 0), p = new Float32Array(n), c = new Float32Array(n); let k = 0; for (const g of gs) { const a = g.attributes.position.array; p.set(a, k); const [r, G, b] = g.tint || [0.85, 0.74, 0.66]; for (let i = 0; i < a.length; i += 3) c.set([r, G, b], k + i); k += a.length; } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aC', new THREE.BufferAttribute(c, 3)); return g; };
    const dye = (g, t) => { g.tint = t; return g; }, ball = (t) => join([dye(new THREE.IcosahedronGeometry(0.8, 4).toNonIndexed(), t)]);
    const arch = () => { const sh = new THREE.Shape(); sh.moveTo(-0.9, -1.2); sh.lineTo(-0.9, 1.2); sh.lineTo(0.9, 1.2); sh.lineTo(0.9, -1.2); sh.lineTo(0.5, -1.2); sh.lineTo(0.5, 0.3); sh.absarc(0, 0.3, 0.5, 0, Math.PI, false); sh.lineTo(-0.5, -1.2); const e = new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false, curveSegments: 14 }); e.translate(0, 0, -0.25); return join([e.index ? e.toNonIndexed() : e]); };
    const moon = () => { const sh = new THREE.Shape(); sh.absarc(0, 0, 1.1, 0.6, Math.PI * 2 - 0.6, false); sh.absarc(0.62, 0, 0.75, Math.PI * 2 - 0.98, 0.98, true); const e = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false, curveSegments: 28 }); e.translate(0, 0, -0.11); return join([dye(e.index ? e.toNonIndexed() : e, [1, 0.72, 0.3])]); };
    const door = join([bx(0.14, 2.4, 0.2, -0.65), bx(0.14, 2.4, 0.2, 0.65), bx(1.44, 0.14, 0.2, 0, 1.2), dye(new THREE.BoxGeometry(1.1, 2.24, 0.07).translate(0.55, 0, 0).rotateY(-0.9).translate(-0.58, 0, 0).toNonIndexed(), [0.08, 0.42, 0.44])]);
    const stairs = join(Array.from({ length: 6 }, (_, i) => bx(1.1, 0.12, 0.4, 0, i * 0.36 - 0.9, -i * 0.44 + 1.1, i * 0.05)));
    const mat = new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: `attribute vec4 aO; attribute vec2 aS; attribute vec3 aC; uniform float uFlow,uT; varying vec3 vW,vC; void main(){ float a=sin(uT*.22+aS.x*3.)*.9+aS.x; vec3 p=position*aO.w; float b=(aS.y-.5)*.9+.15*sin(uT*.3+aS.x); p.xy=mat2(cos(b),-sin(b),sin(b),cos(b))*p.xy; p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz; float z=-72.+fract(aO.z+uFlow*.35)*90.; p+=vec3(aO.xy*(.45+.55*smoothstep(-72.,-10.,z)),z); vW=p; vC=aC; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec3 vW,vC; uniform float uKick,uBass; uniform vec3 uTop,uMidC,uLow; uniform vec4 uW[5]; ${LIT} void main(){ vec3 n=normalize(cross(dFdx(vW),dFdy(vW))); if(dot(n,cameraPosition-vW)<0.) n=-n; vec3 l=normalize(vec3(0.,0.,-75.)-vW); float k=max(dot(n,normalize(vec3(-.55,.7,.45))),0.), back=max(dot(n,l),0.), side=max(dot(n,normalize(vec3(-vW.xy,0.))),0.);
        vec3 c=vC*(uMidC*.5+uTop*.6+vec3(.62,.46,.36)*k+vec3(1.,.5,.2)*(back*.8+side*.3)*(.4+.5*uBass+.6*uKick))+vC*lit(vW.z,.1)*(.2+side); gl_FragColor=vec4(mix(uMidC*.8,c,smoothstep(-74.,-40.,vW.z)),1.); }` });
    for (const [g, N, a, b] of [[door, 6, 1, 1.9], [arch(), 5, 1, 2], [stairs, 6, 0.9, 1.6], [ball([0.85, 0.25, 0.2]), 6, 0.3, 1], [ball([0.1, 0.48, 0.52]), 6, 0.3, 1.2], [moon(), 4, 0.8, 1.4]]) {
      const o = new Float32Array(N * 4), s = new Float32Array(N * 2); g.instanceCount = N; for (let i = 0; i < N; i++) { const t = Math.random() * 6.283, r = 9 + Math.random() * 13; o.set([Math.cos(t) * r * 1.15, Math.sin(t) * r * 0.8 + 1.5, (i + Math.random()) / N, a + Math.random() * (b - a)], i * 4); s.set([Math.random() * 6.283, Math.random()], i * 2); }
      g.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 2)); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; scene.add(m); dream.push(m); } }

  // every track paints its own sky
  const MOODS = [[[0.05, 0.022, 0.075], [0.21, 0.062, 0.075], [0.44, 0.165, 0.075]], [[0.012, 0.026, 0.10], [0.035, 0.06, 0.20], [0.30, 0.13, 0.25]], [[0.006, 0.07, 0.115], [0.03, 0.18, 0.20], [0.46, 0.31, 0.17]], [[0.02, 0.06, 0.20], [0.09, 0.17, 0.32], [0.46, 0.27, 0.22]]].map((m) => m.map((c) => new THREE.Color(...c)));
  let mood = MOODS[0]; u.uTop.value.copy(mood[0]); u.uMidC.value.copy(mood[1]); u.uLow.value.copy(mood[2]);

  const key = new THREE.DirectionalLight(0xdfeaff, 1.5); key.position.set(-3, 6, 8); scene.add(key);
  const flashLight = new THREE.PointLight(0xffffff, 0, 16, 1.6); scene.add(flashLight);

  // --- cubes: step-cut gems. Two-tone gradient, faceted bevels, and a seam of light that shows the move
  const paint = (draw) => { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); draw(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const grad = (g, [a, m, b]) => { const l = g.createLinearGradient(30, 20, 480, 500); l.addColorStop(0, a); l.addColorStop(0.5, m); l.addColorStop(1, b); return l; };
  const facets = (g, pal) => { // three stepped frames, each side catching a different amount of light
    g.fillStyle = grad(g, pal); g.fillRect(0, 0, 512, 512);
    [[0, 46], [46, 84], [84, 108]].forEach(([o, i], k) => { const O = 512 - o, I = 512 - i, sides = [[[o, o], [O, o], [I, i], [i, i], 255, 0.36], [[o, o], [i, i], [i, I], [o, O], 255, 0.13], [[O, o], [O, O], [I, I], [I, i], 0, 0.2], [[o, O], [i, I], [I, I], [O, O], 0, 0.4]];
      for (const [p, q, r, s, v, al] of sides) { g.fillStyle = `rgba(${v},${v},${v},${k === 1 ? al * 0.45 : al})`; g.beginPath(); [p, q, r, s].forEach((e, n) => (n ? g.lineTo(...e) : g.moveTo(...e))); g.fill(); } });
    for (const [o, lw, al] of [[46, 14, 0.28], [84, 12, 0.32], [108, 26, 0.4]]) { g.save(); g.filter = 'blur(5px)'; g.strokeStyle = `rgba(0,0,12,${al})`; g.lineWidth = lw; g.strokeRect(o, o, 512 - 2 * o, 512 - 2 * o); g.restore(); }
    const r = g.createRadialGradient(256, 256, 20, 256, 256, 210); r.addColorStop(0, 'rgba(0,0,10,.62)'); r.addColorStop(1, 'rgba(0,0,10,.22)'); g.fillStyle = r; g.fillRect(108, 108, 296, 296); };
  const glowMap = (pal, sym) => paint((g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); g.globalAlpha = 0.34; facets(g, pal); g.globalAlpha = 1; g.strokeStyle = grad(g, pal); g.lineWidth = 5; g.strokeRect(108, 108, 296, 296); sym?.(g); });
  const seam = (g, col, f) => { g.lineCap = g.lineJoin = 'round'; for (const [lw, c] of [[74, col + '30'], [50, col + '66'], [26, '#ffffff']]) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); f(g); g.stroke(); } };
  const PAL = [['#2be4ff', '#4a5cff', '#a01cff'], ['#ffe14a', '#ffab1f', '#ff4f5e']];
  const sArrow = (g) => seam(g, '#5fd0ff', (k) => { k.moveTo(150, 256); k.lineTo(352, 256); k.moveTo(272, 172); k.lineTo(358, 256); k.lineTo(272, 340); });
  const sTap = (g) => { seam(g, '#ffb347', (k) => k.arc(256, 256, 88, 0, 7)); g.fillStyle = '#fff'; g.beginPath(); g.arc(256, 256, 30, 0, 7); g.fill(); };
  const gem = (pal, sym, k) => new THREE.MeshPhysicalMaterial({ map: paint((g) => facets(g, pal)), roughness: 0.12, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.25, emissive: 0xffffff, emissiveMap: glowMap(pal, sym), emissiveIntensity: (sym ? 1.5 : 1.15) * k });
  const mats = PAL.map((pal, i) => { const k = i ? 1.5 : 1, s = gem(pal, null, k), f = gem(pal, i ? sTap : sArrow, k); return { all: [s, s, s, s, f, s], side: s }; });
  const BOX = new RoundedBoxGeometry(1, 1, 1, 5, 0.15), HALF = new RoundedBoxGeometry(1, 0.49, 1, 4, 0.11), UNIT = new THREE.PlaneGeometry(1, 1);
  const hot = PAL.map((pal) => new THREE.MeshBasicMaterial({ map: paint((g) => { g.fillStyle = grad(g, pal); g.fillRect(0, 0, 512, 512); const r = g.createRadialGradient(256, 256, 10, 256, 256, 260); r.addColorStop(0, 'rgba(255,255,255,.85)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 512, 512); }), color: new THREE.Color(1.5, 1.5, 1.5) }));
  const cube = (tap) => new THREE.Mesh(BOX, mats[tap ? 1 : 0].all);
  const half = (tap, s) => { const g = new THREE.Group(), a = new THREE.Mesh(HALF, mats[tap ? 1 : 0].side), b = new THREE.Mesh(UNIT, hot[tap ? 1 : 0]); a.position.y = s * 0.25; b.rotation.x = s * Math.PI / 2; b.scale.setScalar(0.8); b.position.y = s * -0.004; g.add(a, b); return g; };
  // timing guides: close in on the cell and meet the cube on the beat
  const gRing = new THREE.RingGeometry(0.6, 0.635, 56), gSq = new THREE.RingGeometry(0.76, 0.8, 4, 1, Math.PI / 4);
  const guide = (tap) => new THREE.Mesh(tap ? gRing : gSq, new THREE.MeshBasicMaterial({ color: (tap ? TAPC : SLASH).clone().multiplyScalar(1.6), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));

  // --- sparks
  const SN = 900, sp = { p: new Float32Array(SN * 3), c: new Float32Array(SN * 3), v: new Float32Array(SN * 3), l: new Float32Array(SN), i: 0 };
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp.p, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sp.c, 3)); sp.p.fill(999);
  const base = new Float32Array(SN * 3), sparks = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.06, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sparks.frustumCulled = false; scene.add(sparks);
  function burst(p, col, n, a = null) {
    for (let k = 0; k < n; k++) { const i = sp.i++ % SN, j = i * 3, th = a === null ? Math.random() * 6.283 : a + (Math.random() - 0.5) * 0.7, s = 3 + Math.random() * 9; sp.p.set([p.x, p.y, p.z + 0.4], j);
      sp.v.set([Math.cos(th) * s, Math.sin(th) * s, (Math.random() - 0.3) * 6], j); sp.l[i] = 1; const w = Math.random() * 0.6; base.set([(col.r + w) * 3, (col.g + w) * 3, (col.b + w) * 3], j); }
  }
  const flares = [];
  function flare(p, tap, a) { // light streak for a slash, shockwave for a tap
    const m = new THREE.Mesh(tap ? new THREE.RingGeometry(0.9, 1, 64) : UNIT, new THREE.MeshBasicMaterial({ color: (tap ? TAPC : SLASH).clone().lerp(new THREE.Color(1, 1, 1), 0.2).multiplyScalar(2.2), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    m.position.copy(p); m.position.z = 0.6; m.rotation.z = a; m.userData = { t: 0, tap }; scene.add(m); flares.push(m); flashLight.color.copy(tap ? TAPC : SLASH); flashLight.position.set(p.x, p.y, 2); flashLight.intensity = 90;
  }
  let wi = 0; const flash = new THREE.Color(0, 0, 0);
  function wave(tap) { u.uW.value[wi++ % 5].set(HOLE_Z + 8, tap ? 1 : 0, 1, 0); flash.copy(tap ? TAPC : SLASH).multiplyScalar(reduce ? 0.25 : 0.7); }

  // --- reflection probe: the real hole and dust plus studio strips, seen from where the cubes are cut
  function probe() {
    const tmp = new THREE.Group(), strip = (c, i, x, y, z, a, b) => { const m = new THREE.Mesh(UNIT, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.scale.set(a, b, 1); m.position.set(x, y, z); m.lookAt(0, 0, 0); tmp.add(m); };
    strip(0xffffff, 7, -3, 8, 5, 8, 1.1); strip(0x4a7bff, 6, -9, 0, 3, 1, 9); strip(0xff5fae, 4, 9, -1, 3, 1, 9); strip(0x7fe6ff, 2.5, 0, -8, 4, 7, 0.8);
    scene.add(tmp); const old = u.uKick.value, oo = u.uOpen.value; u.uOpen.value = 1; api.disk.scale.setScalar(HOLE_R); u.uKick.value = 0.8; u.uBass.value = 0.8; u.uMid.value = 0.8; const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(scene, 0.015, 0.1, 300); scene.environment = rt.texture; pm.dispose(); u.uKick.value = old; u.uOpen.value = oo; scene.remove(tmp); tmp.children.forEach((m) => m.material.dispose());
  }

  // --- post: bloom, ACES tone mapping, then lens finish
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, cam)); const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.3, 0.6); composer.addPass(bloom);
  // light shafts: march each pixel toward the hole and gather the bright ring; cubes in between cast real gaps
  const small = Math.min(innerWidth, innerHeight) < 600, shafts = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uH: { value: new THREE.Vector2(0.5, 0.5) }, uP: { value: 0.5 }, uCol: { value: new THREE.Vector3(1.15, 0.75, 0.5) }, uR: { value: new THREE.Vector2(1, 0.2) }, uT: { value: 0 } }, defines: { N: small ? 22 : 32 }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uH,uR; uniform vec3 uCol; uniform float uP,uT; varying vec2 v; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){ vec4 b=texture2D(tDiffuse,v); vec2 st=(uH-v)*.86/float(N), p=v+st*h(v*813.+uT); vec3 s=vec3(0.); float k=1.; for(int i=0;i<N;i++){ vec3 c=min(texture2D(tDiffuse,p).rgb,vec3(1.)); float d=length((p-uH)*vec2(uR.x,1.))/uR.y; s+=max(c-.2,0.)*k*smoothstep(.8,.95,d)*smoothstep(1.5,1.1,d); k*=.965; p+=st; } gl_FragColor=vec4(b.rgb+s/float(N)*uP*uCol,1.); }` });
  composer.addPass(shafts); composer.addPass(new OutputPass());
  const lens = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uA: { value: 0 }, uS: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uA,uS; varying vec2 v; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){ vec2 d=v-.5; vec2 o=d*dot(d,d)*(.003+uA*.022); vec3 c=vec3(texture2D(tDiffuse,v+o).r,texture2D(tDiffuse,v).g,texture2D(tDiffuse,v-o).b); c*=mix(1.,smoothstep(.95,.25,length(d*vec2(1.,.85))),.6); c+=(h(v*917.+uS)-.5)*.022; gl_FragColor=vec4(c,1.); }` });
  composer.addPass(lens);

  const v = new THREE.Vector3(); let probed = false;
  const center = new THREE.Vector3(); let quality = 1, slow = 0, base0 = new THREE.Vector3(), look = new THREE.Vector3(0, 0, 0);
  function layout(W, H, edH, need) {
    const pr = Math.min(devicePixelRatio || 1, 1.75) * quality; renderer.setPixelRatio(pr); renderer.setSize(W, H, false); composer.setPixelRatio(pr); composer.setSize(W, H); bloom.setSize(W * pr / 2, H * pr / 2); u.uPix.value = pr * H / 720;
    cam.aspect = W / H; base0.set(0, 0.55, need); cam.position.copy(base0); cam.rotation.set(0, 0, 0); cam.lookAt(look); if (edH) cam.setViewOffset(W, H, 0, edH / 2, W, H); else cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const s = (need - HOLE_Z) / need, aim = 0.35; center.set(0, base0.y + (aim - base0.y) * s, HOLE_Z); hole.position.copy(center);
  }
  /** Point on the line from the camera to the hole at depth z: where cubes emerge. */
  const throat = (z) => { const s = (base0.z - z) / (base0.z - HOLE_Z); return base0.y + (center.y - base0.y) * s; };
  const hq = new URLSearchParams(location.search).has('hq'); // ?hq keeps full quality, for recording
  let relayout = () => {};
  let open = 0, lastKick = 0;
  function frame(dt, f, want, spec) {
    { const k = 1 - Math.exp(-dt * 3); u.uTop.value.lerp(mood[0], k); u.uMidC.value.lerp(mood[1], k); u.uLow.value.lerp(mood[2], k); }
    open += (want - open) * (1 - Math.exp(-dt * (want > open ? 2.6 : 4))); if (Math.abs(want - open) < 0.002) open = want; const t = u.uT.value; u.uOpen.value = open; api.disk.scale.setScalar(Math.max(0.001, HOLE_R * open)); api.disk.visible = open > 0.01;
    u.uRip.value += dt; if (!reduce && f.kick > 0.6 && f.kick > lastKick + 0.15 && u.uRip.value > 0.28) u.uRip.value = 0; lastKick = f.kick;
    const wide = cam.aspect > 1, rx = wide ? 3.1 : 1.75, a2 = t * 0.32; u.uC2.value.set(Math.cos(a2) * rx, Math.sin(a2) * (wide ? 0.95 : 2.3) + 0.35, 0.17 + 0.05 * f.mid + 0.04 * f.kick);
    for (let i = 0; i < 32; i++) { const s = spec[i], o = specNow[i]; specNow[i] = o + (s - o) * (1 - Math.exp(-dt * (s > o ? 24 : 7))); specTex.image.data[i] = Math.min(255, specNow[i] * 255); } specTex.needsUpdate = true;
    u.uT.value += dt; u.uFlow.value = (u.uFlow.value + dt * (0.1 + f.bass * 0.09)) % 1000; u.uBass.value = f.bass; u.uMid.value = f.mid; u.uTreble.value = f.treble; u.uKick.value = reduce ? f.kick * 0.25 : f.kick;
    for (const w of u.uW.value) { w.x += dt * 95; w.z *= Math.exp(-dt * 0.9); if (w.x > 20) w.z = 0; }
    flash.multiplyScalar(Math.exp(-dt * 6)); u.uFlash.value.copy(flash); flashLight.intensity *= Math.exp(-dt * 9);
    for (let i = 0; i < SN; i++) { if (sp.l[i] <= 0) continue; const j = i * 3; sp.l[i] -= dt * 1.7; const k = Math.max(0, sp.l[i]); sp.v[j + 1] -= 9 * dt; for (let q = 0; q < 3; q++) { sp.p[j + q] += sp.v[j + q] * dt; sp.c[j + q] = base[j + q] * k * k; } if (k <= 0) sp.p[j] = 999; }
    sg.attributes.position.needsUpdate = sg.attributes.color.needsUpdate = true;
    for (let i = flares.length - 1; i >= 0; i--) { const m = flares[i], d = m.userData; d.t += dt / 0.2; const k = 1 - d.t; if (k <= 0) { scene.remove(m); m.material.dispose(); if (d.tap) m.geometry.dispose(); flares.splice(i, 1); continue; } m.material.opacity = k * k; if (d.tap) m.scale.setScalar(0.5 + (1 - k * k) * 1.5); else m.scale.set(2.2 + (1 - k) * 4, 0.09 * k, 1); }
    if (!reduce) { cam.position.set(Math.sin(u.uT.value * 0.31) * 0.05, base0.y + Math.sin(u.uT.value * 0.43) * 0.04, base0.z - f.kick * 0.07); cam.updateMatrixWorld(); }
    lens.uniforms.uA.value = reduce ? 0 : f.kick; lens.uniforms.uS.value = u.uT.value % 10; v.copy(center).project(cam); shafts.uniforms.uH.value.set(v.x / 2 + 0.5, v.y / 2 + 0.5); shafts.uniforms.uP.value = open * (0.26 + 0.3 * f.bass + (reduce ? 0 : 0.5 * f.kick)); shafts.uniforms.uR.value.set(cam.aspect, HOLE_R / (2 * (base0.z - HOLE_Z) * Math.tan((cam.fov * Math.PI) / 360))); shafts.uniforms.uT.value = u.uT.value % 7; shafts.enabled = quality > 0.6;
    if (!probed) { probed = true; probe(); } composer.render(dt);
    slow = dt > 0.024 ? slow + dt : Math.max(0, slow - dt * 0.5); if (slow > 2 && quality > 0.55 && !hq) { quality -= 0.15; slow = 0; relayout(); } // keep weak phones smooth
  }
  /** Build every material's program ahead of time so the first cube, cut and shockwave do not stutter. */
  function warm() {
    const g = new THREE.Group(); for (const t of [false, true]) g.add(cube(t), half(t, 1), half(t, -1), guide(t)); g.add(new THREE.Mesh(UNIT, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, blending: THREE.AdditiveBlending }))); g.position.set(0, 0, -300); scene.add(g);
    const end = () => scene.remove(g); renderer.compileAsync ? renderer.compileAsync(scene, cam).then(end, end) : (renderer.compile(scene, cam), end());
  }
  /** 'space' is the original black hole; 'dream' is the eye over the chessboard. */
  function setTheme(name) { const d = name !== 'space'; sky.material = d ? skyDream : skySpace; for (const m of dream) m.visible = d; for (const m of space) m.visible = !d; u.uDream.value = d ? 1 : 0; shafts.uniforms.uCol.value.set(...(d ? [1.15, 0.75, 0.5] : [0.45, 0.75, 1.2])); probed = false; }
  return { setTheme, setMood: (i) => { mood = MOODS[i] || MOODS[0]; }, warm, scene, cam, u, cube, half, guide, burst, flare, wave, layout, frame, throat, set onQuality(fn) { relayout = fn; } };
}
