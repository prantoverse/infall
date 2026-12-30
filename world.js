import * as THREE from 'three';
import { EffectComposer } from './lib/postprocessing/EffectComposer.js';
import { RenderPass } from './lib/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './lib/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './lib/postprocessing/OutputPass.js';
import { ShaderPass } from './lib/postprocessing/ShaderPass.js';
import { RoundedBoxGeometry } from './lib/geometries/RoundedBoxGeometry.js';

export const SLASH = new THREE.Color(0.02, 0.24, 1.0), TAPC = new THREE.Color(1.0, 0.36, 0.06);
export const HOLE_Z = -75, HOLE_R = 11;
const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+17.; a*=.5; } return s; }`;

export function makeWorld(canvas, reduce) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
  const u = { uT: { value: 0 }, uBass: { value: 0 }, uMid: { value: 0 }, uTreble: { value: 0 }, uKick: { value: 0 }, uFlash: { value: new THREE.Color(0, 0, 0) }, uBeat: { value: 0 }, uStep: { value: 1 },
    uC: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, 99, 0)) }, uW: { value: Array.from({ length: 5 }, () => new THREE.Vector4(99, 0, 0, 0)) }, uPix: { value: 1 } };

  // --- black hole, bent starlight, vertical jet
  const hole = new THREE.Group(); scene.add(hole);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(520, 300), new THREE.ShaderMaterial({ uniforms: u, depthWrite: false, toneMapped: false,
    vertexShader: `varying vec2 vP; void main(){ vP=position.xy/${HOLE_R.toFixed(1)}; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec2 vP; uniform float uT,uBass,uMid,uTreble,uKick; uniform vec3 uFlash; ${NOISE}
    vec3 stars(vec2 p,float dens){ vec2 g=floor(p), f=fract(p)-.5; float h=hash(g); if(h>dens) return vec3(0.); vec2 o=(vec2(hash(g+3.1),hash(g+7.7))-.5)*.7; float d=length(f-o), s=hash(g+1.7);
      float tw=.55+.45*sin(uT*(1.+s*3.)+s*40.); return mix(vec3(.55,.75,1.),vec3(1.,.7,.45),step(.82,s))*smoothstep(.09*(.4+s),0.,d)*(.25+s*s*1.6)*tw*(1.+uTreble); }
    void main(){ vec2 p=vP; float r=length(p), R=1.+.045*uBass+.03*uKick, a=atan(p.y,p.x);
      vec2 q=p*(1.-1.05*R*R/max(r*r,.05));                       // light bends around the mass
      vec3 c=vec3(.0012,.0026,.007);
      c+=stars(q*5.,.2)+stars(q*11.+9.,.12)*.6;
      float neb=fbm(q*.55+vec2(uT*.01,0.)); c+=vec3(.004,.016,.05)*smoothstep(.45,.85,neb);
      float wob=(fbm(vec2(q.y*.45-uT*.12*sign(p.y),3.))-.5)*.7;
      float jet=exp(-pow((q.x+wob)/(.42+.12*abs(p.y)*.25+.25*uBass),2.));
      float jf=fbm(vec2(q.x*2.6+3.,q.y*.7-uT*.35*sign(p.y))); jet*=.08+2.*jf*jf; c+=vec3(.008,.085,.25)*jet*(.35+1.*uBass)*smoothstep(7.5,.4,abs(p.y));
      float sw=a+uT*.5+1.6/r; float st=fbm(vec2(r*13.,0.)+vec2(cos(sw),sin(sw))*1.6);
      float d=r-R; float glow=exp(-max(d,0.)*(5.6-1.8*uBass))+.10*exp(-max(d,0.)*1.5);
      vec3 ringC=mix(vec3(.015,.16,.8),vec3(.16,.55,1.),st);
      float side=.65+.55*sin(a-1.2+uT*.25);
      c+=ringC*glow*(.05+1.25*st*st)*side*(.55+.9*uMid+1.3*uKick);
      c+=vec3(.35,.72,1.)*exp(-pow((d-.03)*42.,2.))*(.75+1.5*uKick+.6*uTreble);     // photon ring
      c+=uFlash*glow*(.35+st);
      c*=smoothstep(R-.012,R+.02,r); gl_FragColor=vec4(c,1.); }` }));
  sky.renderOrder = -10; sky.position.z = -0.5; hole.add(sky);
  // AFTERIMAGE's Void accretion disk
  { const N = 5000, pos = new Float32Array(N * 3), seed = new Float32Array(N); for (let i = 0; i < N; i++) { const r = 1.12 + Math.pow(Math.random(), 1.8) * 1.7, a = Math.random() * 6.283; pos.set([Math.cos(a) * r, (Math.random() - 0.5) * 0.05 * r, Math.sin(a) * r], i * 3); seed[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const disk = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: `attribute float aSeed; uniform float uT,uBass,uKick,uPix; varying float vS; void main(){ vec3 p=position; float r=length(p.xz); float a=atan(p.z,p.x)+uT*.55/(.35+r*.65); p.xz=r*(1.+.05*uKick)*vec2(cos(a),sin(a)); p.y+=sin(uT*.6+aSeed*6.2831)*.02; vec4 mv=modelViewMatrix*vec4(p,1.); gl_PointSize=95.*uPix*(.5+aSeed)*(1.+uBass*.9)/max(-mv.z,1.); vS=aSeed; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform float uKick,uMid; uniform vec3 uFlash; varying float vS; void main(){ float a=smoothstep(.5,0.,length(gl_PointCoord-.5)); a*=a; gl_FragColor=vec4((mix(vec3(.05,.32,1.),vec3(1.,.55,.25),step(.86,vS))+uFlash)*a*(.28+.5*uMid+.7*uKick),1.); }` }));
    disk.scale.setScalar(HOLE_R); disk.rotation.set(0.2, 0, 0.16); disk.frustumCulled = false; hole.add(disk); }

  // --- floor: a light map computed live from the cubes above it
  const FLOOR_Y = -2.75;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 96), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vW; uniform float uT,uBass,uKick,uBeat,uStep; uniform vec4 uC[10], uW[5]; ${NOISE}
    void main(){ float x=vW.x, z=vW.z, far=clamp(-z/66.,0.,1.); vec3 c=vec3(.0015,.003,.007);
      float rough=.7+.6*vn(vec2(x*6.,z*1.3)); c+=vec3(.01,.07,.2)*exp(-x*x*.5)*far*(.7+1.6*uBass)*rough;   // the hole reflected
      float lane=abs(fract(x/1.3+.5)-.5)*1.3; float on=step(abs(x),2.7); c+=vec3(.03,.2,.55)*smoothstep(.035,.0,lane)*on*.28;
      float e=abs(abs(x)-3.1); c+=vec3(.12,.5,1.)*(smoothstep(.05,.0,e)*1.3+exp(-e*5.)*.12)*(.5+1.4*uKick);
      float b=abs(fract(-z/uStep+uBeat+.5)-.5)*uStep; c+=vec3(.1,.45,1.)*smoothstep(.07,0.,b)*on*(.18+.5*uKick);
      for(int i=0;i<10;i++){ vec2 d=vec2(x-uC[i].x,(z-uC[i].z)*.55); float k=exp(-dot(d,d)*.55)/(1.+.55*(uC[i].y+2.75)); c+=mix(vec3(.02,.2,1.),vec3(1.,.27,.03),uC[i].w)*k*.6*rough; }
      for(int i=0;i<5;i++){ float k=exp(-pow((z-uW[i].x)*.22,2.))*uW[i].z; c+=mix(vec3(.02,.2,1.),vec3(1.,.27,.03),uW[i].y)*k*.35*rough; }
      float edge=smoothstep(4.5,3.3,abs(x))*(1.-smoothstep(.72,1.,far)); gl_FragColor=vec4(c*edge,edge*.92); }` }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, FLOOR_Y, -18); scene.add(floor);

  // --- light blades beside the track: a wave runs down them whenever a cube leaves the hole
  { const N = 22, g = new THREE.InstancedBufferGeometry(); const b = new THREE.BoxGeometry(0.07, 7.5, 0.07); g.index = b.index; g.setAttribute('position', b.attributes.position); g.instanceCount = N * 2;
    const k = new Float32Array(N * 4); for (let i = 0; i < N * 2; i++) k.set([Math.floor(i / 2), i % 2 ? 1 : -1], i * 2); g.setAttribute('aK', new THREE.InstancedBufferAttribute(k.subarray(0, N * 4), 2));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: `attribute vec2 aK; uniform float uBeat,uStep; varying float vZ,vY; void main(){ vec3 p=position; float z=-(aK.x-fract(uBeat*2.))*uStep*.5+4.; vY=p.y/7.5+.5; float t=.42*aK.y; p.xy=mat2(cos(t),-sin(t),sin(t),cos(t))*p.xy; p+=vec3(aK.y*6.6,1.,z); vZ=z; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying float vZ,vY; uniform float uKick,uBass; uniform vec4 uW[5]; void main(){ vec3 c=vec3(.04,.22,.7)*(.1+.35*uKick)*smoothstep(1.,.2,vY);
        for(int i=0;i<5;i++) c+=mix(vec3(.02,.24,1.),vec3(1.,.28,.03),uW[i].y)*exp(-pow((vZ-uW[i].x)*.16,2.))*uW[i].z*2.4; c*=smoothstep(0.,.15,vY)*smoothstep(1.,.7,vY)*smoothstep(-72.,-35.,vZ); gl_FragColor=vec4(c,1.); }` }));
    m.frustumCulled = false; scene.add(m); }

  // --- reflections for the glassy cubes
  { const s = new THREE.Scene(); s.background = new THREE.Color(0x01030a); const strip = (c, i, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    strip(0x3fa0ff, 9, 0, 7, 3, 9, 1.2); strip(0x2060ff, 5, -7, 1, 3, 1, 8); strip(0xff7a30, 4, 7, 1, 3, 1, 8); strip(0x9fd0ff, 2, 0, 0, 9, 5, 2);
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(s, 0.03).texture; pm.dispose(); }
  const flashLight = new THREE.PointLight(0xffffff, 0, 16, 1.6); scene.add(flashLight);

  // --- cubes: black glass with painted glow maps
  const tex = (draw) => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); draw(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const border = (g) => { for (const [w, a] of [[34, 0.1], [20, 0.18], [8, 1]]) { g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = w; g.beginPath(); g.roundRect(13, 13, 230, 230, 26); g.stroke(); } };
  const soft = (g, f) => { g.lineCap = g.lineJoin = 'round'; for (const [w, a] of [[58, 0.09], [42, 0.16], [24, 1]]) { g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = w; g.beginPath(); f(g); g.stroke(); } };
  const tEdge = tex(border);
  const tArrow = tex((g) => { border(g); soft(g, (k) => { k.moveTo(62, 128); k.lineTo(190, 128); k.moveTo(142, 78); k.lineTo(192, 128); k.lineTo(142, 178); }); });
  const tTap = tex((g) => { border(g); soft(g, (k) => k.arc(128, 128, 54, 0, 7)); g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 128, 17, 0, 7); g.fill(); });
  const glass = (c, map, i) => new THREE.MeshStandardMaterial({ color: 0x05070d, roughness: 0.16, metalness: 0.75, emissive: c, emissiveMap: map, emissiveIntensity: i, envMapIntensity: 1.1 });
  const mats = [[SLASH, tArrow], [TAPC, tTap]].map(([c, t]) => { const s = glass(c, tEdge, 1.7), f = glass(c, t, 2.8); return { all: [s, s, s, s, f, s], side: s, front: f }; });
  const BOX = new RoundedBoxGeometry(1, 1, 1, 3, 0.09), HALF = new RoundedBoxGeometry(1, 0.49, 1, 3, 0.07), UNIT = new THREE.PlaneGeometry(1, 1);
  const hot = [SLASH, TAPC].map((c) => new THREE.MeshBasicMaterial({ color: c.clone().lerp(new THREE.Color(1, 1, 1), 0.16).multiplyScalar(1.7) }));
  const cube = (tap) => new THREE.Mesh(BOX, mats[tap ? 1 : 0].all);
  const half = (tap, s) => { const g = new THREE.Group(), a = new THREE.Mesh(HALF, mats[tap ? 1 : 0].side), b = new THREE.Mesh(UNIT, hot[tap ? 1 : 0]); a.position.y = s * 0.25; b.rotation.x = s * Math.PI / 2; b.scale.setScalar(0.86); b.position.y = s * -0.004; g.add(a, b); return g; };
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

  // --- post: bloom, ACES tone mapping, then lens finish
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, cam)); const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.3, 0.6); composer.addPass(bloom); composer.addPass(new OutputPass());
  const lens = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uA: { value: 0 }, uS: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uA,uS; varying vec2 v; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){ vec2 d=v-.5; vec2 o=d*dot(d,d)*(.003+uA*.022); vec3 c=vec3(texture2D(tDiffuse,v+o).r,texture2D(tDiffuse,v).g,texture2D(tDiffuse,v-o).b); c*=mix(1.,smoothstep(.95,.25,length(d*vec2(1.,.85))),.6); c+=(h(v*917.+uS)-.5)*.022; gl_FragColor=vec4(c,1.); }` });
  composer.addPass(lens);

  const center = new THREE.Vector3(); let quality = 1, slow = 0, base0 = new THREE.Vector3(), look = new THREE.Vector3(0, 0, 0);
  function layout(W, H, edH, need) {
    const pr = Math.min(devicePixelRatio || 1, 1.75) * quality; renderer.setPixelRatio(pr); renderer.setSize(W, H, false); composer.setPixelRatio(pr); composer.setSize(W, H); bloom.setSize(W * pr / 2, H * pr / 2); u.uPix.value = pr * H / 720;
    cam.aspect = W / H; base0.set(0, 0.55, need); cam.position.copy(base0); cam.rotation.set(0, 0, 0); cam.lookAt(look); if (edH) cam.setViewOffset(W, H, 0, edH / 2, W, H); else cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const s = (need - HOLE_Z) / need, aim = 0.35; center.set(0, base0.y + (aim - base0.y) * s, HOLE_Z); hole.position.copy(center);
  }
  /** Point on the line from the camera to the hole at depth z: where cubes emerge. */
  const throat = (z) => { const s = (base0.z - z) / (base0.z - HOLE_Z); return base0.y + (center.y - base0.y) * s; };
  let relayout = () => {};
  function frame(dt, f, beat, lit) {
    u.uT.value += dt; u.uBeat.value = beat; u.uBass.value = f.bass; u.uMid.value = f.mid; u.uTreble.value = f.treble; u.uKick.value = reduce ? f.kick * 0.25 : f.kick;
    for (let i = 0; i < 10; i++) { const m = lit[i]; if (m) u.uC.value[i].set(m.position.x, m.position.y, m.position.z, m.userData.tap ? 1 : 0); else u.uC.value[i].set(0, 0, 99, 0); }
    for (const w of u.uW.value) { w.x += dt * 95; w.z *= Math.exp(-dt * 0.9); if (w.x > 20) w.z = 0; }
    flash.multiplyScalar(Math.exp(-dt * 6)); u.uFlash.value.copy(flash); flashLight.intensity *= Math.exp(-dt * 9);
    for (let i = 0; i < SN; i++) { if (sp.l[i] <= 0) continue; const j = i * 3; sp.l[i] -= dt * 1.7; const k = Math.max(0, sp.l[i]); sp.v[j + 1] -= 9 * dt; for (let q = 0; q < 3; q++) { sp.p[j + q] += sp.v[j + q] * dt; sp.c[j + q] = base[j + q] * k * k; } if (k <= 0) sp.p[j] = 999; }
    sg.attributes.position.needsUpdate = sg.attributes.color.needsUpdate = true;
    for (let i = flares.length - 1; i >= 0; i--) { const m = flares[i], d = m.userData; d.t += dt / 0.28; const k = 1 - d.t; if (k <= 0) { scene.remove(m); m.material.dispose(); if (d.tap) m.geometry.dispose(); flares.splice(i, 1); continue; } m.material.opacity = k * k; if (d.tap) m.scale.setScalar(0.5 + (1 - k * k) * 1.5); else m.scale.set(2.2 + (1 - k) * 4, 0.09 * k, 1); }
    if (!reduce) { cam.position.set(Math.sin(u.uT.value * 0.31) * 0.05, base0.y + Math.sin(u.uT.value * 0.43) * 0.04, base0.z - f.kick * 0.07); cam.updateMatrixWorld(); }
    lens.uniforms.uA.value = reduce ? 0 : f.kick; lens.uniforms.uS.value = u.uT.value % 10; composer.render(dt);
    slow = dt > 0.024 ? slow + dt : Math.max(0, slow - dt * 0.5); if (slow > 2 && quality > 0.55) { quality -= 0.15; slow = 0; relayout(); } // keep weak phones smooth
  }
  return { scene, cam, u, cube, half, guide, burst, flare, wave, layout, frame, throat, set onQuality(fn) { relayout = fn; } };
}
