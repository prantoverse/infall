import * as THREE from 'three';
import { EffectComposer } from './lib/postprocessing/EffectComposer.js';
import { RenderPass } from './lib/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './lib/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './lib/postprocessing/OutputPass.js';
import { ShaderPass } from './lib/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from './lib/postprocessing/Pass.js';
import { RoundedBoxGeometry } from './lib/geometries/RoundedBoxGeometry.js';
import { makeTales } from './tales.js';

export const SLASH = new THREE.Color(0.26, 0.12, 1.0), TAPC = new THREE.Color(1.0, 0.3, 0.05);
/** Graphics levels. scale and cap set how many pixels are drawn, aa smooths edges, crowd is the share of scenery kept. */
export const TIERS = { ultra: { scale: 1, cap: 2, aa: 4, crowd: 1 }, high: { scale: 0.85, cap: 1.5, aa: 4, crowd: 1 }, medium: { scale: 0.7, cap: 1.1, aa: 2, crowd: 0.75 }, low: { scale: 0.55, cap: 0.8, aa: 0, crowd: 0.55 } };
export const HOLE_Z = -75, HOLE_R = 11;
const NOISE = `
uniform sampler2D uNz;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return texture2D(uNz,(i+f+.5)/256.).r; }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+17.; a*=.5; } return s; }`;

export const FALL = 0.85, LAND = 0.75; // seconds to be swallowed, and to land
export function makeWorld(canvas, reduce) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
  const api = {}, space = [], dream = [], after = []; // things that belong to one world only
  const specNow = new Float32Array(32), specTex = new THREE.DataTexture(new Uint8Array(32), 32, 1, THREE.RedFormat); specTex.magFilter = specTex.minFilter = THREE.LinearFilter; specTex.unpackAlignment = 1; specTex.needsUpdate = true;
  // smooth noise comes from a small texture: one lookup instead of four random numbers, many times per pixel
  const noise = new THREE.DataTexture(Uint8Array.from({ length: 65536 }, () => Math.random() * 256), 256, 256, THREE.RedFormat); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = noise.minFilter = THREE.LinearFilter; noise.unpackAlignment = 1; noise.needsUpdate = true;
  const u = { uNz: { value: noise }, uT: { value: 0 }, uBass: { value: 0 }, uMid: { value: 0 }, uTreble: { value: 0 }, uKick: { value: 0 }, uFlash: { value: new THREE.Color(0, 0, 0) }, uFlow: { value: 0 }, uOpen: { value: 0 }, uRip: { value: 9 }, uC2: { value: new THREE.Vector3(3, 0, 0.2) }, uSpec: { value: specTex }, uDream: { value: 1 }, uAft: { value: 0 }, uTrip: { value: 1 }, uBlink: { value: 0 }, uGlow: { value: 0 }, uAcc: { value: new THREE.Color(1, 1, 1) }, uTop: { value: new THREE.Color() }, uMidC: { value: new THREE.Color() }, uLow: { value: new THREE.Color() },
    uW: { value: Array.from({ length: 5 }, () => new THREE.Vector4(99, 0, 0, 0)) }, uPix: { value: 1 } };

  // --- black hole, bent starlight, vertical jet
  const hole = new THREE.Group(); scene.add(hole);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(520, 300), new THREE.ShaderMaterial({ uniforms: u, depthWrite: false, toneMapped: false,
    vertexShader: `varying vec2 vP; void main(){ vP=position.xy/${HOLE_R.toFixed(1)}; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vP; uniform float uT,uBass,uMid,uTreble,uKick,uOpen,uRip; uniform vec3 uFlash,uC2,uTop,uMidC,uLow; uniform float uTrip,uBlink,uGlow; uniform sampler2D uSpec; ${NOISE}
    float spec(float a){ return texture2D(uSpec,vec2((abs(a)/3.14159*30.+.5)/32.,.5)).r; }
    vec3 stars(vec2 p,float dens){ vec2 g=floor(p), f=fract(p)-.5; float h=hash(g); if(h>dens) return vec3(0.); vec2 o=(vec2(hash(g+3.1),hash(g+7.7))-.5)*.7; float d=length(f-o), s=hash(g+1.7);
      float tw=.55+.45*sin(uT*(1.+s*3.)+s*40.); return mix(vec3(.55,.75,1.),vec3(1.,.7,.45),step(.82,s))*smoothstep(.09*(.4+s),0.,d)*(.25+s*s*1.6)*tw*(1.+uTreble); }
    void main(){ vec2 p=vP; float r=length(p), a=atan(p.y,p.x), sp=spec(atan(p.x,-p.y)), R=max(uOpen*(1.+.07*uBass+.05*uKick+.10*sp),.0001);
      vec2 e=p-uC2.xy; float r2=length(e), R2=max(uC2.z*uOpen,.0001);
      float rr=1.+uRip*8., wv=exp(-uRip*1.7)*exp(-pow((r-rr)*1.1,2.))*uOpen;
      vec2 q=p*(1.-1.05*R*R/max(r*r,.05)-wv*.28)-e*R2*R2*1.05/max(r2*r2,.004);                       // light bends around the mass
      vec3 c=vec3(.0012,.0026,.007);
      c+=stars(q*5.,.2)+stars(q*11.+9.,.12)*.6;
      // painted sky: dusk gradient and slow brushed clouds, meeting the floor at the horizon. uTrip melts it into liquid colour
      float hy=p.y-.17, y=max(hy,0.); vec2 mq=q*.34+vec2(uT*.03,-uT*.02); float m1=vn(mq*1.6+uT*.05), m2=vn(mq*2.3+m1*2.6-uT*.04);
      float ys=y+uTrip*(m2-.5)*1.7*smoothstep(0.,1.5,y); vec3 sk=mix(uLow,uMidC,smoothstep(0.,1.9,ys)); sk=mix(sk,uTop,smoothstep(1.,4.6,ys));
      float bands=m1*2.2+m2*3.4+r*.16-uT*.11; vec3 ac=.5+.5*cos(6.2832*(bands*.55+vec3(0.,.33,.62)+uT*.02)); float vein=smoothstep(.72,1.,abs(sin(bands*6.2832)));
      sk=mix(sk,ac*ac*vec3(.62,.30,.56)*(.35+.4*uBass),uTrip*.72*smoothstep(.05,1.1,y))+uTrip*vein*ac*.13*smoothstep(.2,1.4,y)*(1.+uKick); sk*=smoothstep(-1.6,-.1,hy);
      vec2 cu=q*vec2(.36,.62)+vec2(uT*.012,0.); cu+=vn(cu*1.7+uT*.02)*(.7+uTrip*.6); float cf=fbm(cu), cg=vn(cu*2.+vec2(-.5,.55));
      float cm=smoothstep(.44,.64,cf)*smoothstep(.1,1.2,y)*(1.-.45*uTrip); sk=mix(sk,mix(uMidC*.55,uLow*1.25+.03,smoothstep(.25,.8,cf*1.3-cg*.35+.1)),cm*.85);
      sk+=vec3(.30,.17,.05)*uGlow*smoothstep(3.6,0.,y);
      c=c*smoothstep(1.6,4.5,y)*(1.-cm)*1.5+sk*(.62+.3*uBass);
      c+=mix(uLow,vec3(.3,.4,.9),.4)*wv*.35;
      // small eyes that open in the clouds and look around
      if(uTrip>.01&&y>.6) for(int i=0;i<6;i++){ float f=float(i); vec2 e0=vec2((mod(f*2.37,6.)-3.)*2.1+.3*sin(uT*.2+f), 2.7+1.5*fract(f*.618)+.25*sin(uT*.31+f*2.)); float s=.55+.3*fract(f*.37); vec2 z=(p-e0)/s; float ca=cos(sin(f*4.)*.5), sa=sin(sin(f*4.)*.5); z=mat2(ca,-sa,sa,ca)*z;
        float op=smoothstep(-.35,.35,sin(uT*.45+f*1.9))*uTrip*uOpen; float ld=.62*op*max(0.,1.-z.x*z.x)-abs(z.y); if(op>.02&&abs(z.x)<1.&&ld>-.1){ vec2 g=vec2(sin(uT*.5+f),cos(uT*.37+f))*.14; float ri=length(z-g); vec3 ey=mix(vec3(.55,.45,.46),.5+.5*cos(6.2832*(f*.21+uT*.05+vec3(0.,.33,.67))),smoothstep(.4,.36,ri)); ey*=smoothstep(.14,.18,ri)*(.55+.45*smoothstep(0.,.25,ld)); c=mix(c,ey*.62,smoothstep(0.,.05,ld)); c*=1.-.85*exp(-pow(ld*26.,2.))*smoothstep(.02,.3,op)*smoothstep(1.,.8,abs(z.x)); } }
      // the hole is the pupil of a great eye: lids, plum ivory, iris. It sleeps until you play, and blinks when you miss
      { float W=4.6, ey=p.y*(1.+.05*p.x*sign(p.y)); float open=uOpen*(1.-.06*uKick)*(1.-uBlink*.92); float lid=1.72*open*max(0.,1.-pow(abs(p.x)/W,2.1)); float sag=-.42*(1.-open)*max(0.,1.-pow(abs(p.x)/W,2.)); ey-=sag; float dl=(abs(ey)-lid); float in_=smoothstep(.03,-.03,dl)*step(abs(p.x),W);
        vec3 iv=mix(vec3(.15,.05,.13),vec3(.27,.14,.20),smoothstep(W,.8,abs(p.x)))*(.5+.5*smoothstep(0.,.8,-dl)); iv*=.9+.2*vn(p*vec2(3.,9.)); iv+=uTrip*ac*.05;
        float ir=smoothstep(1.98,1.9,r); float ka=abs(mod(a+uT*.06*uTrip,.5236)-.2618)*uTrip+a*(1.-uTrip); float fib=fbm(vec2(ka*9.,r*1.6-uT*(.05+.12*uTrip)))*.6+.4*vn(vec2(ka*34.,r*2.)); vec3 irc=mix(vec3(.01,.14,.26),vec3(.06,.42,.50),fib); irc=mix(irc,(.5+.5*cos(6.2832*(r*.9-uT*.12+fib*.5+vec3(.55,.2,0.))))*vec3(.62,.42,.6),uTrip*.75); irc=mix(irc,vec3(.95,.42,.10),smoothstep(1.55,1.02,r+.35*fib-.1)); irc*=(.45+.8*fib)*(.5+.35*uMid+.5*uKick+.7*sp)*smoothstep(2.,1.75,r);
        vec3 eye=mix(iv*.8,irc,ir); eye*=.35+.65*smoothstep(0.,.55,-dl); c=mix(c,eye,in_*smoothstep(.02,.1,open));
        float ln=exp(-abs(dl)*(dl>0.?9.:22.))*step(abs(p.x),W+.2)*smoothstep(W+.25,W-.9,abs(p.x)); c=mix(c,uTop*.35,ln*.9);
        float up=mix(-1.,1.,smoothstep(.1,.45,open)); if(ey*up>0.&&dl>0.){ float k=p.x*3.1+p.x*dl*.9; float la=smoothstep(.34,.0,abs(fract(k)-.5)+dl*.62)*smoothstep(W,W-1.3,abs(p.x)); c=mix(c,uTop*.25,la*.95*abs(up)); } }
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
  sky.renderOrder = 10; /* last of the solid things, so hidden sky is never painted */ sky.position.z = -0.5; hole.add(sky);
  // AFTERIMAGE's Void accretion disk
  { const N = 5000, pos = new Float32Array(N * 3), seed = new Float32Array(N); for (let i = 0; i < N; i++) { const r = 1.12 + Math.pow(Math.random(), 1.8) * 1.7, a = Math.random() * 6.283; pos.set([Math.cos(a) * r, (Math.random() - 0.5) * 0.05 * r, Math.sin(a) * r], i * 3); seed[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const disk = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: `attribute float aSeed; uniform float uT,uBass,uKick,uPix; varying float vS; void main(){ vec3 p=position; float r=length(p.xz); float a=atan(p.z,p.x)+uT*.55/(.35+r*.65); p.xz=r*(1.+.05*uKick)*vec2(cos(a),sin(a)); p.y+=sin(uT*.6+aSeed*6.2831)*.02; vec4 mv=modelViewMatrix*vec4(p,1.); gl_PointSize=95.*uPix*(.5+aSeed)*(1.+uBass*.9)/max(-mv.z,1.); vS=aSeed; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float uKick,uMid,uOpen,uDream,uAft; uniform vec3 uFlash,uMidC,uAcc; varying float vS; void main(){ float a=smoothstep(.5,0.,length(gl_PointCoord-.5)); a*=a; gl_FragColor=vec4((mix(mix(mix(vec3(.05,.32,1.),vec3(1.,.55,.25),step(.86,vS)),mix(vec3(.9,.42,.16),vec3(.3,.7,.9),step(.8,vS)),uDream),mix(uMidC,uAcc,step(.7,vS)),uAft)+uFlash)*a*(.28+.5*uMid+.7*uKick)*uOpen,1.); }` }));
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
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(420, 90, 120, 60), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: `varying vec3 vW; uniform float uT,uTrip,uBass; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; float k=uTrip*smoothstep(4.,30.,abs(w.x)+max(0.,-w.z-20.)*.4); w.y+=k*(1.1+1.6*uBass)*(sin(w.x*.13+uT*.8)+sin(w.z*.17-uT*1.1+w.x*.05)); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vW; uniform float uFlow,uBass,uKick,uOpen,uT,uTrip,uGlow; uniform vec3 uTop,uMidC,uLow; uniform vec4 uW[5]; ${LIT}
      void main(){ vec2 g=vec2(vW.x,vW.z-uFlow*88.)/6.; g+=uTrip*.42*vec2(sin(g.y*.55+uT*.5)+.5*sin(vW.x*.11-uT*.4),sin(g.x*.5-uT*.45)); vec2 w=max(fwidth(g),vec2(1e-4)); vec2 t=abs(fract(g*.5)-.5)*2.; vec2 s=smoothstep(.5-w,.5+w,t); float ck=mix(s.x+s.y-2.*s.x*s.y,.5,smoothstep(.35,1.1,max(w.x,w.y))); float far=smoothstep(-22.,-74.,vW.z);
        vec3 hue=.5+.5*cos(6.2832*(vW.x*.012+vW.z*.018+uT*.05+vec3(.02,.36,.6))); vec3 c=mix(uTop*.45,mix(uLow*.42+uMidC*.2,hue*vec3(.42,.2,.38),uTrip*.7),ck); c*=.55+.45*smoothstep(3.,26.,abs(vW.x)); c+=vec3(.2,.1,.03)*uGlow*ck; c+=vec3(1.,.55,.22)*exp(-abs(vW.x)*.13)*far*(.10+.22*uBass+.3*uKick)*uOpen; c+=lit(vW.z,.1)*(.08+.3*ck); c=mix(c,uLow*.8,far*far*.75); gl_FragColor=vec4(c,smoothstep(130.,50.,abs(vW.x))*smoothstep(-6.,-24.,vW.z)); }` }));
    m.rotation.x = -Math.PI / 2; m.position.set(0, -13, -31); m.renderOrder = -9; scene.add(m); dream.push(m); }
  // doors, arches, stairs, spheres and a crescent, adrift around the eye
  { const bx = (w, h, d, x = 0, y = 0, z = 0, ry = 0) => new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z).toNonIndexed();
    const join = (gs) => { const n = gs.reduce((a, g) => a + g.attributes.position.array.length, 0), p = new Float32Array(n), c = new Float32Array(n); let k = 0; for (const g of gs) { const a = g.attributes.position.array; p.set(a, k); const [r, G, b] = g.tint || [0.85, 0.74, 0.66]; for (let i = 0; i < a.length; i += 3) c.set([r, G, b], k + i); k += a.length; } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aC', new THREE.BufferAttribute(c, 3)); return g; };
    const dye = (g, t) => { g.tint = t; return g; }, ball = (t) => join([dye(new THREE.IcosahedronGeometry(0.8, 4), t)]);
    const arch = () => { const sh = new THREE.Shape(); sh.moveTo(-0.9, -1.2); sh.lineTo(-0.9, 1.2); sh.lineTo(0.9, 1.2); sh.lineTo(0.9, -1.2); sh.lineTo(0.5, -1.2); sh.lineTo(0.5, 0.3); sh.absarc(0, 0.3, 0.5, 0, Math.PI, false); sh.lineTo(-0.5, -1.2); const e = new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false, curveSegments: 14 }); e.translate(0, 0, -0.25); return join([e.index ? e.toNonIndexed() : e]); };
    const moon = () => { const sh = new THREE.Shape(); sh.absarc(0, 0, 1.1, 0.6, Math.PI * 2 - 0.6, false); sh.absarc(0.62, 0, 0.75, Math.PI * 2 - 0.98, 0.98, true); const e = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false, curveSegments: 28 }); e.translate(0, 0, -0.11); return join([dye(e.index ? e.toNonIndexed() : e, [1, 0.72, 0.3])]); };
    const door = join([bx(0.14, 2.4, 0.2, -0.65), bx(0.14, 2.4, 0.2, 0.65), bx(1.44, 0.14, 0.2, 0, 1.2), dye(new THREE.BoxGeometry(1.1, 2.24, 0.07).translate(0.55, 0, 0).rotateY(-0.9).translate(-0.58, 0, 0).toNonIndexed(), [0.08, 0.42, 0.44])]);
    const stairs = join(Array.from({ length: 6 }, (_, i) => bx(1.1, 0.12, 0.4, 0, i * 0.36 - 0.9, -i * 0.44 + 1.1, i * 0.05)));
    const mat = new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: `attribute vec4 aO; attribute vec2 aS; attribute vec3 aC; uniform float uFlow,uT,uTrip; varying vec3 vW,vC; void main(){ float a=sin(uT*.22+aS.x*3.)*.9+aS.x; vec3 p=position*aO.w; float b=(aS.y-.5)*.9+.15*sin(uT*.3+aS.x); p.xy=mat2(cos(b),-sin(b),sin(b),cos(b))*p.xy; p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz; float z=-72.+fract(aO.z+uFlow*.35)*90.; p.x+=uTrip*.22*sin(p.y*2.6+uT*1.3+aS.x); p.y-=uTrip*.28*abs(sin(p.x*1.9+aS.x))*(.5+.5*sin(uT*.7+aS.x)); p+=vec3(aO.xy*(.92+.55*smoothstep(-60.,-6.,z)),z); vW=p; vC=aC; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec3 vW,vC; uniform float uKick,uBass,uT,uTrip; uniform vec3 uTop,uMidC,uLow; uniform vec4 uW[5]; ${LIT} void main(){ vec3 n=normalize(cross(dFdx(vW),dFdy(vW))); if(dot(n,cameraPosition-vW)<0.) n=-n; vec3 l=normalize(vec3(0.,0.,-75.)-vW); float k=max(dot(n,normalize(vec3(-.55,.7,.45))),0.), back=max(dot(n,l),0.), side=max(dot(n,normalize(vec3(-vW.xy,0.))),0.);
        vec3 c=vC*(uMidC*.5+uTop*.6+vec3(.62,.46,.36)*k+vec3(1.,.5,.2)*(back*.8+side*.3)*(.4+.5*uBass+.6*uKick))+vC*lit(vW.z,.1)*(.2+side); c=mix(c,c*(.55+.9*(.5+.5*cos(6.2832*(vW.y*.05+uT*.07+vec3(0.,.33,.67))))),uTrip*.8); gl_FragColor=vec4(mix(uMidC*.8,c*.8,smoothstep(-74.,-40.,vW.z)),1.); }` });
    for (const [g, N, a, b] of [[door, 6, 1, 1.9], [arch(), 5, 1, 2], [stairs, 6, 0.9, 1.6], [ball([0.85, 0.25, 0.2]), 6, 0.3, 1], [ball([0.1, 0.48, 0.52]), 6, 0.3, 1.2], [moon(), 4, 0.8, 1.4]]) {
      const o = new Float32Array(N * 4), s = new Float32Array(N * 2); g.instanceCount = N; for (let i = 0; i < N; i++) { const t = Math.random() * 6.283, r = 12.5 + Math.random() * 12; o.set([Math.cos(t) * r * 1.2, Math.sin(t) * r * 0.85 + 1.5, (i + Math.random()) / N, a + Math.random() * (b - a)], i * 4); s.set([Math.random() * 6.283, Math.random()], i * 2); }
      g.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 2)); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; scene.add(m); dream.push(m); after.push(m); } }

  // ---- afterimage: a triangular black hole between two cities, one below and one hanging from the sky. Every building is a
  // frequency of the song. The molten orb, the grid and the skyline come from AFTERIMAGE (github.com/prantoverse/AFTERIMAGE).
  const skyAfter = new THREE.ShaderMaterial({ uniforms: u, depthWrite: false, toneMapped: false,
    vertexShader: `varying vec2 vP; void main(){ vP=position.xy/${HOLE_R.toFixed(1)}; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vP; uniform float uT,uBass,uMid,uTreble,uKick,uOpen,uRip,uBlink,uGlow; uniform vec3 uFlash,uTop,uMidC,uLow,uAcc; uniform sampler2D uSpec; ${NOISE}
    float spec(float a){ return texture2D(uSpec,vec2((abs(a)/3.14159*30.+.5)/32.,.5)).r; }
    float tri(vec2 p,float s){ const float k=1.7320508; p.x=abs(p.x)-s; p.y+=s/k; if(p.x+k*p.y>0.) p=vec2(p.x-k*p.y,-k*p.x-p.y)*.5; p.x-=clamp(p.x,-2.*s,0.); return -length(p)*sign(p.y); }
    void main(){ vec2 p=vP; float r=length(p), a=atan(p.y,p.x), sp=spec(atan(p.x,-p.y)), o=max(uOpen,.001); float hy=abs(p.y-.17);
      vec3 c=mix(uLow*.46,uMidC*.13,smoothstep(0.,.8,hy)); c=mix(c,uTop*.7,smoothstep(.5,2.2,hy)); float fl=vn(vec2(p.x*.5+uT*.05,p.y*1.6))*vn(vec2(p.x*1.1-uT*.03,p.y*.7+uT*.06)); c+=uMidC*fl*(.12+.35*uMid)*smoothstep(0.,1.,hy);
      vec2 g=floor(p*9.); float h=hash(g); c+=uAcc*step(.93,h)*smoothstep(.12,0.,length(fract(p*9.)-.5-(vec2(hash(g+3.),hash(g+7.))-.5)*.6))*(.3+uTreble)*(.5+.5*sin(uT*(1.+h*3.)+h*40.));
      // a triangular black hole: pure dark inside, a burning edge, and its own shape thrown outward again and again
      float S=1.12*o*(1.+.05*uBass+.05*uKick)*(1.-.22*uBlink), d=tri(p,S)-.05*o-.10*sp*o; float sw=a+uT*.5+1.6/max(r,.2), st=fbm(vec2(d*9.,0.)+vec2(cos(sw),sin(sw))*1.7);
      for(int k=0;k<7;k++){ float f=float(k)+fract(uT*.22); vec2 q=p; float tw=.045*f*sin(uT*.17); q=mat2(cos(tw),-sin(tw),sin(tw),cos(tw))*q; float e=tri(q,S*(1.+f*.36))-.05*o-(vn(vec2(cos(a),sin(a))*2.+uT*.3-f*.2)-.5)*.10*f*o; float x=abs(e); c+=mix(uAcc,uMidC*2.,min(1.,f/6.))*(exp(-x*x*1400.)*.55+exp(-x*13.)*.06)*pow(.76,f)*smoothstep(0.,.8,f)*(.3+1.3*spec(a+f*.2)+.8*uKick)*uOpen; }
      float glow=exp(-max(d,0.)*(5.4-1.8*uBass))+.12*exp(-max(d,0.)*1.6); c+=mix(uMidC*1.5,uAcc,st)*glow*(.06+1.2*st*st)*(.35+.6*uMid+.9*uKick+1.3*sp)*uOpen; c+=uAcc*exp(-pow((d-.03)*40.,2.))*(.8+1.4*uKick+.6*uTreble+1.4*sp)*uOpen;
      float rr=1.+uRip*8.; c+=uAcc*exp(-uRip*1.7)*exp(-pow((r-rr)*1.4,2.))*.25*uOpen; c+=uFlash*glow*(.35+st)*uOpen; c+=uAcc*uGlow*exp(-hy*1.7)*.12; c=mix(c,vec3(dot(c,vec3(.33)))*.4,uBlink*.6); c*=smoothstep(-.012,.02,d);
      gl_FragColor=vec4(c,1.); }` });
  const N3 = `float h3(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); } float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
  const orb = new THREE.Mesh(new THREE.SphereGeometry(1, 144, 96), new THREE.ShaderMaterial({ uniforms: u, toneMapped: false,
    vertexShader: `uniform float uT,uBass,uMid,uKick,uTreble; varying vec3 vN,vV,vO; varying float vD; ${N3} float ds(vec3 p){ float t=uT*.35; float a=n3(p*1.5+vec3(0.,t,t*.6)), b=1.-abs(2.*n3(p*2.7-vec3(t*.8,0.,t)+a)-1.); return (a-.5)*(.34+.30*uBass)+(b*b-.35)*(.13+.24*uMid)+(n3(p*6.+t*3.)-.5)*.045*uTreble+.05*uKick; }
      void main(){ vec3 n=normalize(position), t1=normalize(cross(n,vec3(.31,.9,.2))), t2=cross(n,t1); float e=.03, d=ds(n); vec3 p0=n*(1.+d), n1=normalize(n+t1*e), n2=normalize(n+t2*e), p1=n1*(1.+ds(n1)), p2=n2*(1.+ds(n2)); vec3 nn=normalize(cross(p1-p0,p2-p0)); if(dot(nn,n)<0.) nn=-nn; vec4 mv=modelViewMatrix*vec4(p0,1.); vN=normalize(normalMatrix*nn); vV=normalize(-mv.xyz); vO=p0; vD=d; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform float uT,uBass,uMid,uKick,uOpen,uBlink,uGlow; uniform vec3 uTop,uMidC,uLow,uAcc,uFlash; varying vec3 vN,vV,vO; varying float vD; ${N3}
      void main(){ vec3 n=normalize(vN), v=normalize(vV), rf=reflect(-v,n); float f=pow(1.-max(dot(n,v),0.),2.6); float env=smoothstep(.45,.95,n3(rf*2.2+vec3(uT*.08,0.,0.)))*.9+pow(max(dot(rf,normalize(vec3(-.4,.7,.6))),0.),18.)*1.8;
        vec3 film=.5+.5*cos(6.2832*(vec3(0.,.33,.67)+f*.9+vD*1.6+uT*.03)); vec3 c=uMidC*(.16+.35*max(vD+.15,0.))+uMidC*env*(.8+.7*uMid)+mix(uAcc,film*uAcc*1.5,.45)*f*(.9+1.1*uKick)+uFlash*.12;
        c+=uAcc*uGlow*f*.5; gl_FragColor=vec4(c,1.); }` }));
  hole.add(orb); after.push(orb); 
  { const g = new THREE.InstancedBufferGeometry(), bx = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); g.index = bx.index; g.setAttribute('position', bx.attributes.position); g.setAttribute('normal', bx.attributes.normal); const P = [], S = [];
    for (const up of [0, 1]) for (const sd of [-1, 1]) for (let row = 0; row < 20; row++) for (let c = 0; c < 7; c++) { if (Math.random() < 0.14) continue; P.push(sd * (12 + c * 6.6 + Math.random() * 2.4), (row + 0.25 + Math.random() * 0.5) / 20, 2.4 + Math.random() * 2.2, 2 + Math.random() * 1.7); S.push(Math.min(31, c * 4 + Math.random() * 4) / 32 + 0.015, Math.random(), up); }
    g.instanceCount = P.length / 4; g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(S), 3));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, toneMapped: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aP; attribute vec3 aS; uniform float uFlow,uT,uOpen; uniform sampler2D uSpec; varying vec3 vW,vL,vNn; varying float vS,vR,vH; void main(){ float s=texture2D(uSpec,vec2(aS.x,.5)).r; float z=-82.+fract(aP.y+uFlow*.35)*96.; float H=(1.4+aS.y*aS.y*5.5+s*(4.+7.5*aS.y))*(.55+.45*uOpen)*mix(1.,.8,aS.z); vec3 p=vec3(aP.x+position.x*aP.z,position.y*H,z+position.z*aP.w); float up=aS.z; p.y=mix(-13.+p.y,23.-p.y,up); p.x+=.35*sin(p.y*.25+uT*.6+aS.y*6.)*up;
        vW=p; vL=vec3(position.x*aP.z,position.y*H,position.z*aP.w); vNn=normal; vS=s; vR=aS.y; vH=H; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying vec3 vW,vL,vNn; varying float vS,vR,vH; uniform float uT,uKick,uBass,uTreble; uniform vec3 uTop,uMidC,uLow,uAcc; uniform vec4 uW[5]; ${NOISE} ${LIT}
        void main(){ vec3 n=vNn; vec3 c; float roof=step(.5,abs(n.y)); vec2 q=vec2(abs(n.x)>.5?vL.z:vL.x,vL.y)*vec2(1.9,1.35); vec2 id=floor(q), f=fract(q); vec2 aw=fwidth(q); float win=smoothstep(.16,.16+aw.x+.02,f.x)*smoothstep(.9,.88-aw.x,f.x)*smoothstep(.22,.22+aw.y+.02,f.y)*smoothstep(.82,.8-aw.y,f.y); win=mix(win,.38,smoothstep(.45,1.2,max(aw.x,aw.y)));
          float h=hash(id+vR*91.), on=step(1.-(.22+.75*vS),h+.12*sin(uT*2.+h*40.)*uTreble); vec3 l=normalize(vec3(0.,0.,-75.)-vW); float face=max(dot(n,l),0.);
          c=uMidC*.012+uMidC*face*(.035+.10*uBass+.16*uKick); c+=mix(uMidC*1.5,uAcc,step(.6,hash(id+7.3)))*win*on*(.13+.85*vS*vS+.12*vS); c=mix(c,uMidC*(.05+.35*vS)+uAcc*vS*vS*.45,roof); c+=uAcc*smoothstep(vH-.22,vH,vL.y)*(1.-roof)*(.05+.75*vS*vS); c+=lit(vW.z,.1)*(.1+.5*face+.3*win*on);
          float fog=smoothstep(-42.,-81.,vW.z); c=mix(c,uLow*.17+uMidC*.035,fog*.9); gl_FragColor=vec4(c,1.); }` }));
    m.frustumCulled = false; scene.add(m); after.push(m); }
  for (const [y, k] of [[-13, 1], [23, 0.45]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(420, 96), new THREE.ShaderMaterial({ uniforms: { ...u, uA: { value: k } }, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec3 vW; uniform float uA,uFlow,uT,uBass,uKick,uOpen; uniform vec3 uTop,uMidC,uLow,uAcc; uniform vec4 uW[5]; uniform sampler2D uSpec; ${LIT} void main(){ vec2 g=vec2(vW.x,vW.z-uFlow*33.6)/4.8; vec2 aw=fwidth(g), d=abs(fract(g)-.5); vec2 ln=smoothstep(.5-aw*1.6,vec2(.5),d); float fade=smoothstep(.9,.15,max(aw.x,aw.y)); float far=smoothstep(-24.,-78.,vW.z), s=texture2D(uSpec,vec2(min(abs(vW.x)/54.,.95),.5)).r;
        vec3 c=uTop*.18+uMidC*max(ln.x,ln.y)*fade*(.16+.9*s+.5*uKick); c+=uAcc*exp(-abs(vW.x)*.16)*far*(.05+.22*uBass+.3*uKick)*uOpen; c+=lit(vW.z,.1)*.16; c=mix(c,uLow*.17+uMidC*.035,far*far*.8); gl_FragColor=vec4(c,uA*smoothstep(150.,60.,abs(vW.x))); }` })); m.rotation.x = -Math.PI / 2; m.position.set(0, y, -34); m.renderOrder = -9; scene.add(m); after.push(m); }
  const tales = makeTales({ scene, hole, u, NOISE, LIT, HOLE_R }); let loud = 0.6;
  /** A song's own colours: h is a hue from 0 to 1. The glow on the horizon sits a third of the wheel away, so it always stands out. */
  const tint = [0, 1, 2].map(() => new THREE.Color()), acc = new THREE.Color(1, 1, 1); let hue = 0.72, drift = 0;
  function setTint(h) { hue = ((h % 1) + 1) % 1; const x = (d) => (hue + d + 1) % 1; tint[0].setHSL(x(0.02), 0.75, 0.075); tint[1].setHSL(hue, 0.78, 0.5); tint[2].setHSL(x(0.31), 0.82, 0.36); acc.setHSL(x(0.09), 1, 0.84); }

  // every track paints its own sky
  const MOODS = [[[0.045, 0.012, 0.10], [0.24, 0.035, 0.13], [0.48, 0.15, 0.07]], [[0.012, 0.026, 0.10], [0.035, 0.06, 0.20], [0.30, 0.13, 0.25]], [[0.006, 0.07, 0.115], [0.03, 0.18, 0.20], [0.46, 0.31, 0.17]], [[0.02, 0.06, 0.20], [0.09, 0.17, 0.32], [0.46, 0.27, 0.22]]].map((m) => m.map((c) => new THREE.Color(...c)));
  const TRIP = [1, 0, 0.35, 0.25]; let trip = 1, mood = MOODS[0]; u.uTop.value.copy(mood[0]); u.uMidC.value.copy(mood[1]); u.uLow.value.copy(mood[2]);

  // everything that is scenery leaves alpha at 0 and the cubes leave it at 1, so the lens can treat the two differently
  const behind = (m) => { if (m.userData.behind) return m; m.userData.behind = true; const b = m.blending; if (b !== THREE.CustomBlending) { m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = b === THREE.AdditiveBlending || m.transparent ? THREE.SrcAlphaFactor : THREE.OneFactor; m.blendDst = b === THREE.AdditiveBlending ? THREE.OneFactor : m.transparent ? THREE.OneMinusSrcAlphaFactor : THREE.ZeroFactor; } m.blendEquationAlpha = THREE.AddEquation; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = m.transparent ? THREE.OneFactor : THREE.ZeroFactor; return m; };
  const scenery = () => { for (const m of [skyDream, skySpace, skyAfter, tales.sky, api.disk.material]) behind(m); for (const m of [...dream, ...space, ...after]) behind(m.material); tales.each((m) => behind(m.material)); }; scenery();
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
  const edge = [[0.62, 0.86, 1.6], [1.7, 1.15, 0.5]].map((c) => new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.BackSide, toneMapped: false })), shade = new THREE.MeshBasicMaterial({ color: 0x04020c, side: THREE.BackSide });
  const cube = (tap) => { const m = new THREE.Mesh(BOX, mats[tap ? 1 : 0].all), e = new THREE.Mesh(BOX, edge[tap ? 1 : 0]), d = new THREE.Mesh(BOX, shade); e.scale.setScalar(1.075); d.scale.setScalar(1.19); m.add(e, d); return m; };
  { const veil = (z, s, al) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s * 0.8), new THREE.ShaderMaterial({ uniforms: { ...u, uA: { value: al } }, transparent: true, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 v; uniform float uA,uOpen,uKick; uniform vec3 uTop; void main(){ float r=length(v*vec2(1.,1.15)); gl_FragColor=vec4(uTop*.22,uA*uOpen*smoothstep(1.,.18,r)*(1.-.25*uKick)); }' })); m.position.set(0, -0.3, z); m.renderOrder = 2; scene.add(m); dream.push(m); after.push(m); }; veil(-30, 44, 0.5); veil(-15, 25, 0.42); }
  const half = (tap, s) => { const g = new THREE.Group(), a = new THREE.Mesh(HALF, mats[tap ? 1 : 0].side), b = new THREE.Mesh(UNIT, hot[tap ? 1 : 0]); a.position.y = s * 0.25; b.rotation.x = s * Math.PI / 2; b.scale.setScalar(0.8); b.position.y = s * -0.004; g.add(a, b); return g; };
  // timing guides: close in on the cell and meet the cube on the beat
  const gRing = new THREE.RingGeometry(0.6, 0.635, 56), gSq = new THREE.RingGeometry(0.76, 0.8, 4, 1, Math.PI / 4);
  const guide = (tap) => new THREE.Mesh(tap ? gRing : gSq, new THREE.MeshBasicMaterial({ color: (tap ? TAPC : SLASH).clone().lerp(new THREE.Color(1, 1, 1), 0.22).multiplyScalar(1.8), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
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
  composer.addPass(new RenderPass(scene, cam)); const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.3, 0.6); composer.addPass(bloom); Object.assign(bloom.blendMaterial || {}, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  // light shafts: march each pixel toward the hole and gather the bright ring; cubes in between cast real gaps
  const small = Math.min(innerWidth, innerHeight) < 600, shafts = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, uH: { value: new THREE.Vector2(0.5, 0.5) }, uP: { value: 0.5 }, uCol: { value: new THREE.Vector3(1.15, 0.75, 0.5) }, uR: { value: new THREE.Vector2(1, 0.2) }, uT: { value: 0 }, uPx: { value: new THREE.Vector2(1, 1) } }, defines: { N: small ? 14 : 20 }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uH,uR,uPx; uniform vec3 uCol; uniform float uP,uT; varying vec2 v; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){ vec2 st=(uH-v)*.86/float(N), p=v+st*h(v*813.+uT); vec3 s=vec3(0.); float k=1.; for(int i=0;i<N;i++){ vec3 c=min(texture2D(tDiffuse,p).rgb,vec3(1.)); float d=length((p-uH)*vec2(uR.x,1.))/uR.y; s+=max(c-.2,0.)*k*smoothstep(.8,.95,d)*smoothstep(1.5,1.1,d); k*=.965; p+=st; }
      float a=0.; for(int i=0;i<10;i++){ float w=float(i)*2.4+h(v*531.)*6.28, r=(5.+float(i)*2.6)/720.; a+=clamp(texture2D(tDiffuse,v+vec2(cos(w)/uR.x,sin(w))*r).a,0.,1.); } gl_FragColor=vec4(s/float(N)*uP*uCol,a*.1); }` });
  /** Light shafts and the halo behind cubes are soft, so they are worked out at half size and laid over the picture. */
  const soft = new (class extends Pass { constructor() { super(); this.needsSwap = false; this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }); this.draw = new FullScreenQuad(shafts); this.lay = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: this.rt.texture } }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 v; void main(){ gl_FragColor=texture2D(t,v); }' })); }
    setSize(w, h) { this.rt.setSize(Math.max(2, Math.ceil(w / 2)), Math.max(2, Math.ceil(h / 2))); }
    render(r, write, read) { shafts.uniforms.tDiffuse.value = read.texture; r.setRenderTarget(this.rt); this.draw.render(r); r.setRenderTarget(read); const ac = r.autoClear; r.autoClear = false; this.lay.render(r); r.autoClear = ac; } })();
  composer.addPass(soft); composer.addPass(new OutputPass());
  const lens = new ShaderPass({ uniforms: { tDiffuse: { value: null }, tSoft: { value: null }, uA: { value: 0 }, uS: { value: 0 }, uDim: { value: 1 }, uW: { value: 0 }, uT: { value: 0 }, uPx: { value: new THREE.Vector2(1 / 1280, 1 / 720) }, uCube: { value: 1 }, uGate: { value: new THREE.Vector2(0.5, 0.5) }, uAs: { value: 1.7 }, uIn: { value: 0 }, uOut: { value: 9 }, uZ: { value: 1 }, uRim: { value: new THREE.Color(1, 1, 1) } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse,tSoft; uniform float uA,uS,uDim,uW,uT,uCube,uAs,uIn,uOut,uZ; uniform vec3 uRim; uniform vec2 uPx,uGate; varying vec2 v; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    float lu(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
    // smooths stair-steps along edges (after Timothy Lottes' FXAA)
    vec4 aa(vec2 q){ vec4 M=texture2D(tDiffuse,q); vec3 a=texture2D(tDiffuse,q+vec2(-1.,-1.)*uPx).rgb, b=texture2D(tDiffuse,q+vec2(1.,-1.)*uPx).rgb, c=texture2D(tDiffuse,q+vec2(-1.,1.)*uPx).rgb, e=texture2D(tDiffuse,q+vec2(1.,1.)*uPx).rgb; float A=lu(a),B=lu(b),C=lu(c),E=lu(e),m=lu(M.rgb),lo=min(m,min(min(A,B),min(C,E))),hi=max(m,max(max(A,B),max(C,E)));
      if(hi-lo<max(.04,hi*.10)) return M; vec2 d=vec2(-((A+B)-(C+E)),(A+C)-(B+E)); d=clamp(d/(min(abs(d.x),abs(d.y))+max((A+B+C+E)*.03125,.0078)),-8.,8.)*uPx; vec3 x=.5*(texture2D(tDiffuse,q-d/6.).rgb+texture2D(tDiffuse,q+d/6.).rgb), y=.5*x+.25*(texture2D(tDiffuse,q-d*.5).rgb+texture2D(tDiffuse,q+d*.5).rgb); float Y=lu(y); return vec4(Y<lo||Y>hi?x:y,M.a); }
    void main(){ vec2 d=v-.5; float e0=length(d*vec2(1.,.9)), ed=smoothstep(.26,.6,e0)*uW; float cube=clamp(texture2D(tDiffuse,v).a,0.,1.)*uCube; vec2 q=v+ed*.016*vec2(sin(v.y*13.+uT*1.1),cos(v.x*11.-uT*.9))*(1.-cube); q=mix(uGate+(q-uGate)*uZ,q,cube);
      // colour fringes only toward the edges of the picture, and never on a cube
      vec2 o=d*(smoothstep(.16,.62,e0)*(.0045+uA*.004)+ed*.010)*(1.-cube); vec4 M=aa(q); vec3 c=M.rgb; vec4 cr=texture2D(tDiffuse,q+o), cb=texture2D(tDiffuse,q-o); float k=step(1e-5,dot(o,o)); c.r=mix(c.r,cr.r,k*(1.-cr.a*uCube)); c.b=mix(c.b,cb.b,k*(1.-cb.a*uCube));
      // a soft dark halo behind each cube lifts it off whatever is there
      float h1=smoothstep(0.,.8,texture2D(tSoft,v).a)*uCube;
      float g=lu(c); vec3 w=mix(vec3(g),c,1.04); w=mix(w,w*w*(3.-2.*w),.55); w*=mix(.93,1.,smoothstep(.0,.45,e0)); w*=mix(1.,smoothstep(.80,.24,length(d*vec2(1.,.92))),.92); w*=1.-.50*h1; // the world: contrast, vignette, halo
      vec3 f=mix(c,c*c*(3.-2.*c),.35); f=mix(vec3(lu(f)),f,1.14)*1.07; 
      // falling between worlds: uIn is the dark growing out of the gate, uOut the next world opening inside it. Cubes stay on top.
      if(uIn>0.||uOut<9.){ float e=length((v-uGate)*vec2(uAs,1.)), a=uIn>0.?1.-smoothstep(uIn-.012,uIn,e):smoothstep(uOut-.012,uOut,e), R=uIn>0.?uIn:uOut; float ring=pow(.5+.5*sin(log(e+.02)*9.-uT*16.),6.)*smoothstep(0.,.5,e)*.32; w=mix(w,uRim*ring,a); w+=uRim*(exp(-abs(e-R)*26.)*.55+exp(-abs(e-R)*120.)*.9)*min(1.,R*4.); }
      c=mix(w,f,cube); c*=uDim; c+=(h(v*917.+uS)-.5)*.018*(1.-cube); gl_FragColor=vec4(c,1.); }` });
  lens.uniforms.tSoft.value = soft.rt.texture; composer.addPass(lens);

  const v = new THREE.Vector3(); let probed = false;
  const center = new THREE.Vector3(); let tier = TIERS.high, quality = 1, cam2 = 1, slow = 0, onSlow = () => false, base0 = new THREE.Vector3(), look = new THREE.Vector3(0, 0, 0);
  function layout(W, H, edH, need) {
    const pr = Math.min((devicePixelRatio || 1) * tier.scale, tier.cap) * quality * cam2; renderer.setPixelRatio(pr); renderer.setSize(W, H, false); composer.setPixelRatio(pr); composer.setSize(W, H); lens.uniforms.uPx.value.set(1 / (W * pr), 1 / (H * pr)); bloom.setSize(W * pr / 2, H * pr / 2); u.uPix.value = pr * H / 720;
    cam.aspect = W / H; base0.set(0, 0.55, need); cam.position.copy(base0); cam.rotation.set(0, 0, 0); cam.lookAt(look); if (edH) cam.setViewOffset(W, H, 0, edH / 2, W, H); else cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const s = (need - HOLE_Z) / need, aim = 0.35; center.set(0, base0.y + (aim - base0.y) * s, HOLE_Z); hole.position.copy(center);
  }
  /** Point on the line from the camera to the hole at depth z: where cubes emerge. */
  const throat = (z) => { const s = (base0.z - z) / (base0.z - HOLE_Z); return base0.y + (center.y - base0.y) * s; };
  const hq = new URLSearchParams(location.search).has('hq'); // ?hq keeps full quality, for recording
  let relayout = () => {};
  let open = 0, lastKick = 0, blink = 0, glory = 0, intro = 0, dim = 1, px = 0, py = 0; addEventListener('pointermove', (e) => { px = e.clientX / innerWidth - 0.5; py = e.clientY / innerHeight - 0.5; });
  function frame(dt, f, want, spec, calm) {
    if (drift) setTint(hue + dt * drift * (0.35 + f.mid * 1.3)); u.uAcc.value.lerp(acc, 1 - Math.exp(-dt * 3)); { const a = u.uT.value * 0.26, wide = cam.aspect > 1; orb.scale.setScalar(HOLE_R * 0.27); orb.position.set(Math.cos(a) * HOLE_R * (wide ? 2.7 : 1.4), (Math.sin(a) * 0.22 + 1.85) * HOLE_R, 3); orb.rotation.set(a * 0.7, a, 0); }
    tales.frame(dt, loud, calm); tales.breakClock(endT, base0.z * 0.205, reduce);
    blink *= Math.exp(-dt * 7); u.uBlink.value = Math.min(1, blink * 1.2); u.uGlow.value += (glory - u.uGlow.value) * (1 - Math.exp(-dt * 1.5)); u.uTrip.value += ((calm ? trip * 0.35 : reduce ? trip * 0.4 : trip) - u.uTrip.value) * (1 - Math.exp(-dt * 1.4)); intro = Math.max(0, intro - dt / 2.2); dim += (1 - dim) * (1 - Math.exp(-dt * (intro > 0.55 ? 0.8 : 4)));
    { const k = 1 - Math.exp(-dt * 3); u.uTop.value.lerp(mood[0], k); u.uMidC.value.lerp(mood[1], k); u.uLow.value.lerp(mood[2], k); }
    open += (want - open) * (1 - Math.exp(-dt * (want > open ? 2.6 : 4))); if (Math.abs(want - open) < 0.002) open = want; const t = u.uT.value; u.uOpen.value = open; api.disk.scale.setScalar(Math.max(0.001, HOLE_R * open)); api.disk.visible = open > 0.01 ;
    u.uRip.value += dt; if (!reduce && f.kick > 0.6 && f.kick > lastKick + 0.15 && u.uRip.value > 0.28) u.uRip.value = 0; lastKick = f.kick;
    const wide = cam.aspect > 1, rx = wide ? 3.1 : 1.75, a2 = t * 0.32; u.uC2.value.set(Math.cos(a2) * rx, Math.sin(a2) * (wide ? 0.95 : 2.3) + 0.35, 0.17 + 0.05 * f.mid + 0.04 * f.kick);
    for (let i = 0; i < 32; i++) { const s = spec[i], o = specNow[i]; specNow[i] = o + (s - o) * (1 - Math.exp(-dt * (s > o ? 24 : 7))); specTex.image.data[i] = Math.min(255, specNow[i] * 255); } specTex.needsUpdate = true;
    u.uT.value += dt; u.uFlow.value = (u.uFlow.value + dt * (calm ? 0.012 : 0.1 + f.bass * 0.09)) % 1000; u.uBass.value = f.bass; u.uMid.value = f.mid; u.uTreble.value = f.treble; u.uKick.value = reduce ? f.kick * 0.25 : f.kick;
    for (const w of u.uW.value) { w.x += dt * 95; w.z *= Math.exp(-dt * 0.9); if (w.x > 20) w.z = 0; }
    flash.multiplyScalar(Math.exp(-dt * 6)); u.uFlash.value.copy(flash); flashLight.intensity *= Math.exp(-dt * 9);
    for (let i = 0; i < SN; i++) { if (sp.l[i] <= 0) continue; const j = i * 3; sp.l[i] -= dt * 1.7; const k = Math.max(0, sp.l[i]); sp.v[j + 1] -= 9 * dt; for (let q = 0; q < 3; q++) { sp.p[j + q] += sp.v[j + q] * dt; sp.c[j + q] = base[j + q] * k * k; } if (k <= 0) sp.p[j] = 999; }
    { const live = sp.l.some((x) => x > 0); if (live || sp.on) sg.attributes.position.needsUpdate = sg.attributes.color.needsUpdate = true; sparks.visible = live || sp.on; sp.on = live; }
    for (let i = flares.length - 1; i >= 0; i--) { const m = flares[i], d = m.userData; d.t += dt / 0.2; const k = 1 - d.t; if (k <= 0) { scene.remove(m); m.material.dispose(); if (d.tap) m.geometry.dispose(); flares.splice(i, 1); continue; } m.material.opacity = k * k; if (d.tap) m.scale.setScalar(0.5 + (1 - k * k) * 1.5); else m.scale.set(2.2 + (1 - k) * 4, 0.09 * k, 1); }
    if (!reduce) { const k = calm ? 1 : 0, e = intro * intro * (3 - 2 * intro); cam.position.set(Math.sin(u.uT.value * 0.31) * 0.05 + k * px * 0.9, base0.y + Math.sin(u.uT.value * 0.43) * 0.04 - k * py * 0.4, base0.z - f.kick * 0.07 * (1 - k) + e * 9); cam.updateMatrixWorld(); }
    lens.uniforms.uA.value = reduce ? 0 : f.kick; lens.uniforms.uS.value = u.uT.value % 10; lens.uniforms.uDim.value = dim; lens.uniforms.uT.value = u.uT.value; lens.uniforms.uW.value = reduce || calm ? 0 : u.uTrip.value * u.uDream.value; v.copy(center).project(cam); shafts.uniforms.uH.value.set(v.x / 2 + 0.5, v.y / 2 + 0.5); shafts.uniforms.uP.value = (name === 'tale' ? 0.12 : 1) * open * (0.26 + 0.3 * f.bass + (reduce ? 0 : 0.5 * f.kick)); shafts.uniforms.uR.value.set(cam.aspect, HOLE_R / (2 * (base0.z - HOLE_Z) * Math.tan((cam.fov * Math.PI) / 360))); shafts.uniforms.uT.value = u.uT.value % 7;
    sink(); if (!probed) { probed = true; probe(); } composer.render(dt);
    slow = dt > (calm ? 0.05 : 0.024) ? slow + dt : Math.max(0, slow - dt * 0.5); if (slow > 2 && !hq) { slow = 0; if (!onSlow() && quality > 0.7) { quality -= 0.15; relayout(); } } // keep weak phones smooth
  }
  let fallT = null, endT = null;
  /** Falling from one world into the next. fallT is seconds from the landing: before it the gate swallows the picture, after it the new world opens. */
  function sink() {
    const L = lens.uniforms, t = fallT; L.uIn.value = 0; L.uOut.value = 9; L.uZ.value = 1; if (t === null || t < -FALL || t > LAND) return;
    if (reduce) { L.uDim.value *= Math.min(1, Math.abs(t) / (t < 0 ? FALL : LAND)); return; }
    L.uGate.value.copy(shafts.uniforms.uH.value); L.uAs.value = cam.aspect; const r0 = shafts.uniforms.uR.value.y, far = 0.62 * Math.hypot(cam.aspect, 1) + 0.15; L.uRim.value.copy(acc).multiplyScalar(0.9);
    if (t < 0) { const k = 1 + t / FALL, e = k * k * k; L.uZ.value = 1 - 0.6 * k * k; L.uIn.value = 0.001 + r0 * Math.min(1, k * 3) + (far - r0) * e; }
    else { const k = t / LAND, e = k * k * (3 - 2 * k), r = 0.02 + far * e; L.uOut.value = r; L.uZ.value = Math.min(2.4, Math.max(1, 0.5 / r)); }
  }
  /** Build every material's program ahead of time so the first cube, cut and shockwave do not stutter. */
  function warm() {
    const g = new THREE.Group(); for (const t of [false, true]) g.add(cube(t), half(t, 1), half(t, -1), guide(t)); g.add(new THREE.Mesh(UNIT, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, blending: THREE.AdditiveBlending }))); g.position.set(0, 0, -300); scene.add(g);
    tales.all(); scenery(); for (const m of [skyDream, skySpace, skyAfter, tales.sky]) g.add(new THREE.Mesh(UNIT, m));
    const end = () => { scene.remove(g); }; if (renderer.compileAsync) return Promise.race([renderer.compileAsync(scene, cam), new Promise((r) => setTimeout(r, 5000))]).then(end, end); renderer.compile(scene, cam); end(); return Promise.resolve();
  }
  /** 'space' is the original black hole; 'dream' is the eye over the chessboard; 'after' is the triangle between two cities. */
  let name = 'dream';
  function setTheme(n) {
    name = n; slow = 0; bloom.strength = n === 'tale' ? 0.26 : 0.42; sky.material = n === 'tale' ? tales.sky : n === 'space' ? skySpace : n === 'after' ? skyAfter : skyDream; for (const m of [...dream, ...space, ...after]) m.visible = (n === 'tale' ? space.slice(0, 1) : n === 'space' ? space : n === 'after' ? after : dream).includes(m); if (n !== 'tale') tales.show(''); u.uAft.value = n === 'after' ? 1 : 0;
    u.uDream.value = n === 'dream' ? 1 : n === 'after' || n === 'tale' ? 0.6 : 0; shafts.uniforms.uCol.value.set(...(n === 'dream' ? [1.15, 0.75, 0.5] : n === 'after' ? [0.6, 0.5, 0.9] : [0.45, 0.75, 1.2])); probed = false;
  }
  /** Colours for the afterimage world. drift keeps them slowly moving, for a tab that may play anything. */
  function setHue(h, d = 0) { drift = d; setTint(h); mood = tint; trip = 0.45; u.uTop.value.copy(tint[0]); u.uMidC.value.copy(tint[1]); u.uLow.value.copy(tint[2]); u.uAcc.value.copy(acc); if (name === 'after') { shafts.uniforms.uCol.value.set(0.35 + acc.r * 0.5, 0.35 + acc.g * 0.5, 0.35 + acc.b * 0.5); probed = false; } }
  function setTier(n) { const t = TIERS[n] || TIERS.high; quality = 1; slow = 0; tales.density(t.crowd); if (t !== tier) { const aa = t.aa === 4 && (devicePixelRatio || 1) >= 2 && t !== TIERS.ultra ? 2 : t.aa; for (const r of [composer.renderTarget1, composer.renderTarget2]) if (r.samples !== aa) { r.samples = aa; r.dispose(); } } tier = t; relayout(); }
  /** A world made from a song's cover. The colours come with it. */
  function setTale(id) { drift = 0; trip = 0; u.uTrip.value = 0; const t = tales.show(id); if (!t) return; scenery(); mood = [t.top, t.mid, t.low]; u.uTop.value.copy(t.top); u.uMidC.value.copy(t.mid); u.uLow.value.copy(t.low); acc.copy(t.sun); u.uAcc.value.copy(acc); shafts.uniforms.uCol.value.set(...t.shaft); probed = false; }
  return { setTale, fall: (t) => { fallT = t; }, finale: (t) => { if (t !== null && endT === null) { tales.hero; scenery(); } endT = t; }, run: tales.run, loud: (v) => { loud = v; }, lighten: (v) => { cam2 = v ? 0.75 : 1; relayout(); }, setTier, set onSlow(fn) { onSlow = fn; }, setReduce: (v) => { reduce = v; }, setTheme, setHue, miss: () => { blink = 1; }, glory: (v) => { glory = v; }, awaken: () => { intro = 1; dim = 0; u.uRip.value = 9; }, dip: () => { dim = 0; }, setMood: (i, now) => { drift = 0; mood = MOODS[i] || MOODS[0]; trip = TRIP[i] ?? 0; if (now) { u.uTop.value.copy(mood[0]); u.uMidC.value.copy(mood[1]); u.uLow.value.copy(mood[2]); } }, warm, scene, cam, u, cube, half, guide, burst, flare, wave, layout, frame, throat, set onQuality(fn) { relayout = fn; } };
}
