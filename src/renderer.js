// WebGL2 compositor. Same code path for preview and export.
import { project, valueAt, activeAt, BLENDS, newLayer } from './model.js';
import { backdropImage } from './media.js';
import { EFFECTS } from './effects.js';
import { FILTER_HEADER, FILTER_FOOTER } from './filters.js';

const SAMPLES = 24;
const VS = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;
const FS = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uTex, uBase;
uniform vec2 uRes, uSize, uRgb;
uniform vec4 uXf[${SAMPLES}];
uniform int uN, uMirror, uFlip, uAdjust, uTileMirror, uMask, uMirrorSide;
uniform float uPixel,uSwirl,uSwirlR,uBulge,uBulgeR,uWave,uWaveLen,uWavePhase,uSlices,uSliceSpin,uFeather,uMaskInvert;
uniform vec4 uMaskBox;
uniform float uTurn,uTip,uDepth,uRotX,uRotY;
uniform int uMap, uMapEdges; uniform vec3 uMapA, uMapB; uniform vec2 uMapCentre; uniform float uMapCenter, uMapInvert;
uniform float uProgress,uWipeAngle,uWipeFeather,uCube,uBoxShade,uCurl,uCurlAngle,uCurlR,uShadow,uShadowFade;
uniform vec2 uShadowVec, uFace;
uniform vec3 uBox, uBoxRot;
uniform int uWipe, uCopyBg, uBlend, uShadowDrop;
uniform int uSolo;   // 1: draw the layer alone (for effect passes) instead of onto what is below
uniform float uGradient, uGradAngle, uGradRadial, uLevels, uFrost, uShadowSoft;
uniform vec3 uGradA, uGradB, uShadowColor;
uniform vec4 uCrop;   // share cut off the left, top, right, bottom
uniform float uRatio;
vec3 blend(vec3 b, vec3 s){
  if(uBlend==1) return b*s;
  if(uBlend==2) return 1.0-(1.0-b)*(1.0-s);
  if(uBlend==3) return mix(2.0*b*s, 1.0-2.0*(1.0-b)*(1.0-s), step(0.5,b));
  if(uBlend==4) return min(b+s, 1.0);
  if(uBlend==5) return min(b,s);
  if(uBlend==6) return max(b,s);
  if(uBlend==7) return abs(b-s);
  if(uBlend==8) return (1.0-2.0*s)*b*b+2.0*s*b;
  return s;
}
uniform float uPolarAngle, uPolarInset, uWipeDir, uWipeCount;
uniform vec4 uPlace;   // the layer's centre, scale and turn, for reading what is behind it
uniform vec2 uDisp;
uniform vec2 uStretch, uSkew, uPivot;
float seen=1.0;   // 0 where a tilted plane does not cover the pixel
uniform float uTiles,uLens,uRipple,uRippleLen,uRipplePhase;
uniform float uOpacity,uBlur,uGlow,uGlowR,uThr,uFlash,uBright,uContrast,uSat,uHue,uSharp,uVig,uInvert,uGlitch,uSeed;
float hash(float n){ return fract(sin(n*91.17)*43758.5453); }
// 3D: the point of a plane turned (about its vertical axis) and tipped (horizontal) that lands on screen offset p.
vec2 tilt(vec2 p, float turn, float tip){
  if(turn!=0.0){ float d=uDepth*cos(turn)-p.x*sin(turn); if(d*cos(turn)<=0.0) seen=0.0; else { float X=uDepth*p.x/d; p=vec2(X, p.y*(uDepth+X*sin(turn))/uDepth); } }
  if(tip!=0.0){ float d=uDepth*cos(tip)-p.y*sin(tip); if(d*cos(tip)<=0.0) seen=0.0; else { float Y=uDepth*p.y/d; p=vec2(p.x*(uDepth+Y*sin(tip))/uDepth, Y); } }
  return p;
}
vec2 toUv(vec2 p, vec4 x){
  vec2 d=tilt(p-x.xy-uPivot, uRotY, uRotX); float c=cos(x.w), s=sin(x.w);
  d=vec2(c*d.x+s*d.y, -s*d.x+c*d.y)/(x.z*uStretch);
  d=vec2(d.x-uSkew.x*d.y, d.y-uSkew.y*d.x)/(1.0-uSkew.x*uSkew.y);
  return (d+uPivot)/uSize+0.5;
}
vec4 tex(vec2 uv){
  if(uTiles>0.0){ uv=(uv-0.5)*uTiles+0.5; uv=uTileMirror==1 ? 1.0-abs(mod(uv,2.0)-1.0) : fract(uv); }
  if(uMirror==1) uv=1.0-abs(mod(uv,2.0)-1.0);
  else if(uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0) return vec4(0.0);
  if(uFlip==1) uv.y=1.0-uv.y;
  vec4 c=textureLod(uTex,uv,0.0);
  if(uCopyBg==1){   // the layer keeps its shape but shows the picture behind that spot
    vec2 d=(vec2(uv.x, uFlip==1 ? 1.0-uv.y : uv.y)-0.5)*uSize*uPlace.z; float cs=cos(uPlace.w), sn=sin(uPlace.w);
    vec2 at=vec2(cs*d.x-sn*d.y, sn*d.x+cs*d.y)+uPlace.xy+uRes*0.5;
    c.rgb=texture(uBase, vec2(at.x/uRes.x, 1.0-at.y/uRes.y)).rgb;
  }
  c.rgb*=c.a; return c;  // premultiplied
}
vec4 split(vec2 uv){
  vec4 c=tex(uv);
  if(uRgb!=vec2(0.0)){ vec4 r=tex(uv+uRgb/uSize), b=tex(uv-uRgb/uSize); c=vec4(r.r,c.g,b.b,max(c.a,max(r.a,b.a))); }
  return c;
}
// How far a map pixel pushes: 0..1 from black to white, or -1..1 around mid grey with "from center".
float mapValue(vec3 col, vec3 channel){ float v=dot(col, channel); if(uMapInvert>0.5) v=1.0-v; return uMapCenter>0.5 ? (v-0.5)*2.0 : v; }
void main(){
  vec2 frag=vec2(gl_FragCoord.x, uRes.y-gl_FragCoord.y);   // pixels, y down
  vec2 p=frag-uRes*0.5;
  if(uGlitch>0.0){ float band=floor(frag.y/(uRes.y/24.0)); if(hash(band+uSeed)>0.6) p.x+=(hash(band*3.1+uSeed)-0.5)*2.0*uGlitch; }
  if(uLens!=0.0){ float r=length(p)/(length(uRes)*0.5); p*=(1.0+uLens*r*r)/(1.0+uLens); }
  if(uRipple>0.0){ float d=length(p); if(d>0.5) p+=p/d*sin(d/uRippleLen*6.2832-uRipplePhase)*uRipple; }
  p=tilt(p, uTurn, uTip);
  if(uMirrorSide==1) p.x=-abs(p.x); else if(uMirrorSide==2) p.x=abs(p.x); else if(uMirrorSide==3) p.y=-abs(p.y); else if(uMirrorSide==4) p.y=abs(p.y);
  if(uSlices>1.0){ float w=6.28318/uSlices, a=mod(atan(p.y,p.x)+uSliceSpin,w); a=abs(a-w*0.5); p=vec2(cos(a),sin(a))*length(p); }
  if(uSwirl!=0.0){ float k=max(0.0,1.0-length(p)/uSwirlR), a=uSwirl*k*k; p=vec2(cos(a)*p.x-sin(a)*p.y, sin(a)*p.x+cos(a)*p.y); }
  if(uBulge!=0.0){ float r=length(p)/uBulgeR; if(r<1.0 && r>0.0) p*=pow(r,uBulge); }
  if(uWave>0.0) p+=vec2(sin(p.y/uWaveLen*6.28318+uWavePhase), sin(p.x/uWaveLen*6.28318+uWavePhase))*uWave;
  if(uFrost>0.0){ vec2 cell=floor(p/3.0); p+=(vec2(hash(cell.x+cell.y*57.0), hash(cell.x*31.0+cell.y))-0.5)*2.0*uFrost; }
  if(uPixel>1.0) p=(floor(p/uPixel)+0.5)*uPixel;
  float shade=1.0, back=0.0;
  if(uCube!=0.0){   // a solid box, the layer on every face, its front starting flush with the screen
    float w=uXf[uN/2].w, cw=cos(w), sw=sin(w); vec2 q=p-uXf[uN/2].xy; q=vec2(cw*q.x+sw*q.y, cw*q.y-sw*q.x);
    vec3 E=max(uBox, vec3(1.0)); float wide=max(E.x,max(E.y,E.z)), D=uBoxShade<0.0 ? wide*2.2 : max(uDepth, wide*3.0);
    vec3 cr=cos(uBoxRot), sr=sin(uBoxRot);
    mat3 rx=mat3(1,0,0, 0,cr.x,sr.x, 0,-sr.x,cr.x), ry=mat3(cr.y,0,sr.y, 0,1,0, -sr.y,0,cr.y), rz=mat3(cr.z,sr.z,0, -sr.z,cr.z,0, 0,0,1);
    mat3 R=rz*ry*rx, back3=transpose(R);
    vec3 o3=back3*vec3(0.0,0.0,-D-E.z), d3=back3*vec3(q,D);
    d3=mix(d3, vec3(1e-5), vec3(lessThan(abs(d3), vec3(1e-5))));
    vec3 t1=(-E-o3)/d3, t2=(E-o3)/d3, lo=min(t1,t2), hi=max(t1,t2);
    float near=max(lo.x,max(lo.y,lo.z)), far=min(hi.x,min(hi.y,hi.z));
    if(near>far || far<0.0) seen=0.0; else {
      vec3 h=(o3+d3*near)/E, n=vec3(0.0); vec2 f;
      if(near==lo.z){ n.z=-sign(d3.z); f=vec2(n.z<0.0 ? h.x : -h.x, h.y); }
      else if(near==lo.x){ n.x=-sign(d3.x); f=vec2(n.x>0.0 ? h.z : -h.z, h.y); }
      else { n.y=-sign(d3.y); f=vec2(h.x, n.y<0.0 ? -h.z : h.z); }
      f*=uFace; p=uXf[uN/2].xy+vec2(cw*f.x-sw*f.y, sw*f.x+cw*f.y);
      float facing=max(0.0,-(R*n).z);
      shade=uBoxShade<0.0 ? 1.0+uBoxShade*(1.0-facing) : mix(1.0, 0.4+0.6*facing, uBoxShade);
    }
  }
  if(uCurl>0.0){   // the page rolls over a cylinder of radius R; its back lies on top of what is left
    vec2 d=vec2(cos(uCurlAngle), sin(uCurlAngle)), q=p-uXf[uN/2].xy;
    float L=dot(abs(d), uSize*uXf[uN/2].z*0.5), fold=mix(L, -L-uCurlR*1.6, uCurl), x=dot(q,d)-fold;
    float front=x<=0.0 ? x : (x<=uCurlR ? uCurlR*asin(x/uCurlR) : 1e6);
    float rear=x<=0.0 ? 3.14159*uCurlR-x : (x<=uCurlR ? uCurlR*(3.14159-asin(x/uCurlR)) : 1e6);
    vec2 a=p+d*(rear-x), av=toUv(a,uXf[uN/2]);
    if(rear<1e5 && av.x>0.0 && av.x<1.0 && av.y>0.0 && av.y<1.0){ p=a; back=1.0; shade=x>0.0 ? 1.0-0.35*x/uCurlR : 0.95; }
    else if(front<1e5){ p+=d*(front-x); shade=x>0.0 ? 1.0-0.4*x/uCurlR : 1.0; }
    else seen=0.0;
  }
  vec4 c=vec4(0.0);
  for(int i=0;i<uN;i++) c+=split(toUv(p,uXf[i]));
  c/=float(uN);
  vec2 uv=toUv(p,uXf[uN/2]), px=1.0/(uSize*uXf[uN/2].z*uStretch);
  if(uBlur>0.0){ vec4 b=c; for(int i=1;i<=32;i++){ float r=sqrt(float(i)/32.0)*uBlur, a=float(i)*2.39996; b+=tex(uv+vec2(cos(a),sin(a))*r*px); } c=b/33.0; }
  if(uSharp>0.0){ vec3 n=(tex(uv+vec2(px.x,0)).rgb+tex(uv-vec2(px.x,0)).rgb+tex(uv+vec2(0,px.y)).rgb+tex(uv-vec2(0,px.y)).rgb)*0.25; c.rgb+=(tex(uv).rgb-n)*uSharp*2.0; }
  if(uGlow>0.0){ vec3 g=vec3(0.0); for(int i=1;i<=40;i++){ float r=sqrt(float(i)/40.0)*uGlowR, a=float(i)*2.39996; vec3 s=tex(uv+vec2(cos(a),sin(a))*r*px).rgb; g+=s*smoothstep(uThr,1.0,dot(s,vec3(.2126,.7152,.0722))); } c.rgb+=g/40.0*uGlow*1.4; }
  float a=clamp(c.a,0.0,1.0);
  vec3 col=a>0.0? c.rgb/a : vec3(0.0);
  col*=uBright; col=(col-0.5)*uContrast+0.5;
  float l=dot(col,vec3(.2126,.7152,.0722)); col=mix(vec3(l),col,uSat);
  if(uHue!=0.0){ vec3 k=vec3(0.57735); float cs=cos(uHue); col=col*cs+cross(k,col)*sin(uHue)+k*dot(k,col)*(1.0-cs); }
  col=mix(col,1.0-col,uInvert);
  col*=1.0-uVig*smoothstep(0.35,1.0,length(p/uRes)*1.6);
  col=clamp(col+uFlash,0.0,1.0);
  if(uGradient>0.0){
    vec2 m=(uv-0.5)*uSize, d=vec2(cos(uGradAngle), sin(uGradAngle));
    float k=uGradRadial>0.5 ? length(m)/(length(uSize)*0.5) : dot(m,d)/dot(abs(d),uSize)+0.5;
    col=mix(col, mix(uGradA, uGradB, clamp(k,0.0,1.0)), uGradient);
  }
  if(uLevels>1.0) col=floor(col*(uLevels-0.001))/(uLevels-1.0);
  col=mix(col, vec3(1.0), back*0.55)*shade;
  if(uCrop!=vec4(0.0) && (uv.x<uCrop.x || uv.x>1.0-uCrop.z || uv.y<uCrop.y || uv.y>1.0-uCrop.w)) a=0.0;
  if(uRatio>0.0){   // the largest centred box of that shape
    float have=uSize.x/uSize.y; vec2 keep=have>uRatio ? vec2(uRatio/have, 1.0) : vec2(1.0, have/uRatio);
    if(abs(uv.x-0.5)>keep.x*0.5 || abs(uv.y-0.5)>keep.y*0.5) a=0.0;
  }
  if(uWipe==1){
    vec2 d=vec2(cos(uWipeAngle), sin(uWipeAngle));
    float L=dot(abs(d), uSize), f=uWipeFeather/L, k=dot((uv-0.5)*uSize, d)/L+0.5;
    a*=1.0-smoothstep(-f, 0.001, k-uProgress*(1.0+f));
  } else if(uWipe==2){
    vec2 m=(uv-0.5)*uSize; float k=fract((atan(m.y,m.x)-uWipeAngle)/6.28318*uWipeCount), f=uWipeFeather;
    if(uWipeDir==1.0) k=1.0-k; else if(uWipeDir==2.0) k=1.0-abs(2.0*k-1.0);
    a*=uProgress>=1.0 ? 1.0 : 1.0-smoothstep(-f-0.0005, 0.0005, k-uProgress*(1.0+f));
  }
  if(uMask>0){
    vec2 m=(uv-0.5)*uSize-uMaskBox.xy; float d;   // distance outside the mask edge, in layer pixels
    if(uMask==1) d=length(m)-uMaskBox.z;
    else if(uMask==2){ vec2 q=abs(m)-uMaskBox.zw; d=length(max(q,0.0))+min(max(q.x,q.y),0.0); }
    else d=dot(m,uMaskBox.zw);
    float k=1.0-smoothstep(-uFeather*0.5-0.5, uFeather*0.5+0.5, d);
    a*=uMaskInvert>0.5 ? 1.0-k : k;
  }
  a*=seen;
  vec4 base=texelFetch(uBase, ivec2(gl_FragCoord.xy), 0);
  if(uMap>0){   // this layer is only the map: it shows what is behind it, bent by its own pixels
    vec2 from=frag-uRes*0.5;
    if(uMap==1) from+=vec2(mapValue(col,uMapA), mapValue(col,uMapB))*uDisp;
    else { vec2 q=from-uMapCentre; float r=length(q)+mapValue(col,uMapB)*uPolarInset, ang=atan(q.y,q.x)+mapValue(col,uMapA)*uPolarAngle; from=uMapCentre+r*vec2(cos(ang), sin(ang)); }
    vec2 q=(from+uRes*0.5)/uRes;
    bool gone=uMapEdges==2 && (any(lessThan(q,vec2(0.0))) || any(greaterThan(q,vec2(1.0))));
    q=uMapEdges==1 ? 1.0-abs(mod(q,2.0)-1.0) : uMapEdges==3 ? fract(q) : clamp(q,0.0,1.0);
    vec2 at=clamp(vec2(q.x, 1.0-q.y)*uRes, vec2(0.5), uRes-0.5);
    o=vec4(mix(base.rgb, gone ? vec3(0.0) : texelFetch(uBase, ivec2(at), 0).rgb, a*uOpacity),1.0); return;
  }
  float under=0.0;   // how much of this pixel is the layer's shadow
  if(uShadow>0.0 && a<1.0){
    float cover=0.0;
    if(uShadowDrop==1){
      for(int i=0;i<48;i++){ float r=sqrt((float(i)+0.5)/48.0)*uShadowSoft, g=float(i)*2.39996; cover+=tex(uv-(uShadowVec+vec2(cos(g),sin(g))*r)*px).a; }
      vec2 dir=uShadowVec/max(length(uShadowVec),0.001);
      cover=cover/48.0*(1.0-uShadowFade*clamp(dot((uv-0.5)*uSize, dir)/dot(abs(dir),uSize)+0.5, 0.0, 1.0));
    } else {   // long shadow: the shape swept along the direction, soft-edged and fading with distance
      float steps=clamp(length(uShadowVec), 16.0, 256.0);
      for(float i=1.0;i<=steps;i+=1.0){ float k=i/steps; cover=max(cover, tex(uv-uShadowVec*k*px).a*(1.0-uShadowFade*k)); if(cover>0.995-uShadowFade*k) break; }
    }
    under=cover*uShadow*(1.0-a);
  }
  if(uSolo==1){ float al=a+under; o=vec4(al>0.0 ? (col*a+uShadowColor*under)/al : vec3(0.0), al); return; }   // keep transparency
  base.rgb=mix(base.rgb, uShadowColor, under*uOpacity);
  if(uBlend==9){ o=vec4(base.rgb*mix(1.0, a, uOpacity),1.0); return; }          // keep what is below only where this layer is
  if(uBlend==10){ o=vec4(base.rgb*(1.0-a*uOpacity),1.0); return; }             // cut this layer's shape out of what is below
  if(uBlend>0) col=blend(base.rgb, col);
  o=vec4(mix(base.rgb,col,a*uOpacity),1.0);
}`;

/** The drawn size of a layer's picture before its own transform, on a W x H frame (scale = frame px per project px). */
function baseSize(layer, src, W, H, scale) {
  const rx = W / src.width, ry = H / src.height;
  if (layer.fit === 'stretch' && (layer.type === 'video' || layer.type === 'image')) return [W, H];
  if (layer.type === 'shape' && ['contain', 'cover', 'stretch'].includes(layer.fit)) { // measured to the shape's own edges, not its padded picture
    const fx = W / (layer.w + (layer.outline || 0)), fy = H / (layer.h + (layer.outline || 0));
    if (layer.fit === 'stretch') return [src.width * fx, src.height * fy];
    const f = layer.fit === 'cover' ? Math.max(fx, fy) : Math.min(fx, fy);
    return [src.width * f, src.height * f];
  }
  // natural: one picture pixel per project pixel, shrunk only if it would not fit (never enlarged, never cropped)
  const k = layer.type === 'text' || layer.type === 'shape' ? scale : layer.fit === 'cover' || layer.fit === 'stretch' ? Math.max(rx, ry) : layer.fit === 'contain' ? Math.min(rx, ry) : Math.min(scale, rx, ry);
  return [src.width * k, src.height * k];
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('This browser has no WebGL2.');
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const vertex = sh(gl.VERTEX_SHADER, VS);
  const link = fragment => {
    const p = gl.createProgram();
    gl.attachShader(p, vertex); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fragment)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  };
  const prog = link(FS);
  gl.useProgram(prog);
  const passes = new Map(); // effect type -> compiled pass, made on first use
  function pass(type) {
    let p = passes.get(type);
    if (!p) {
      const program = link(FILTER_HEADER + EFFECTS[type].glsl + FILTER_FOOTER);
      const at = Object.fromEntries(['uTex', 'uRes', 'uCentre', 'uP', 'c1', 'c2', 'uScale', 't'].map(n => [n, gl.getUniformLocation(program, n)]));
      passes.set(type, (p = { program, at }));
    }
    return p;
  }
  const U = new Proxy({}, { get: (c, n) => (c[n] ??= gl.getUniformLocation(prog, n)) });
  const makeTex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const layerTex = makeTex();
  const makeTarget = (w, h) => { const tex = makeTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { tex, fb }; };
  let targets = [], W = 0, H = 0;
  function resize(w, h) {
    if (w === W && h === H) return;
    W = canvas.width = w; H = canvas.height = h;
    for (const t of targets) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    targets = [0, 1, 2, 3].map(() => makeTarget(w, h)); // two for the picture, two for a layer's effect passes
  }

  /** Layer motion and look at project time T. */
  function evaluate(layer, T, look) {
    const t = T - layer.start, pr = layer.props;
    const at = key => valueAt(pr[key], t), rad = key => (at(key) * Math.PI) / 180;
    const s = { x: valueAt(pr.x, t), y: valueAt(pr.y, t), scale: (valueAt(pr.scale, t) / 100) * (1800 / Math.max(200, 1800 - at('z'))),
      wide: at('wide') / 100, tall: at('tall') / 100, rotX: rad('rotationX'), rotY: rad('rotationY'), skewX: Math.tan(rad('skewX')), skewY: Math.tan(rad('skewY')), pivotX: at('pivotX'), pivotY: at('pivotY'), rot: (valueAt(pr.rotation, t) * Math.PI) / 180,
      opacity: valueAt(pr.opacity, t) / 100, shutter: 0, map: 0, mapEdges: 1, mapA: [0, 0, 0], mapB: [0, 0, 0], mapCenter: 0, mapInvert: 0, centerX: 0, centerY: 0, rgbX: 0, rgbY: 0, blur: 0, glow: 0, glowRadius: 0, threshold: 0, flash: 0, bright: 1, contrast: 1, sat: 1, hue: 0, sharpen: 0, vignette: 0, invert: 0, glitch: 0, glitchSeed: 0, tiles: 0, tileMirror: 1, dispX: 0, dispY: 0, polarAngle: 0, polarInset: 0, copyBg: 0, crop: [0, 0, 0, 0], ratio: 0, gradient: 0, gradA: [0, 0, 0], gradB: [1, 1, 1], gradAngle: 0, gradRadial: 0, levels: 0, frost: 0, shadowSoft: 0, shadowDrop: 0, shadowColor: [0, 0, 0], wipe: 0, progress: 1, wipeAngle: 0, wipeFeather: 0, wipeDir: 0, wipeCount: 1, cube: 0, cubeVertical: 0, box: null, curl: 0, curlAngle: 0, curlRadius: 100, shadow: 0, shadowX: 0, shadowY: 0, shadowFade: 0, lens: 0, ripple: 0, rippleLength: 180, ripplePhase: 0, mask: 0, maskX: 0, maskY: 0, maskW: 0, maskH: 0, feather: 0, maskInvert: 0, pixel: 0, swirl: 0, swirlR: 1, bulge: 0, bulgeR: 1, wave: 0, waveLength: 300, wavePhase: 0, slices: 0, sliceSpin: 0, mirrorSide: 0, turn: 0, tip: 0, depth: 1800 };
    s.filters = [];
    for (const fx of layer.effects) {
      if (!fx.on) continue;
      const def = EFFECTS[fx.type], hook = look ? def.look : def.motion;
      if (look && def.glsl) s.filters.push({ type: fx.type, values: def.params.map(d => ({ d, v: d.color ? fx.params[d.key] : valueAt(fx.params[d.key], t) })), t });
      if (!hook) continue;
      const p = {}; for (const d of def.params) p[d.key] = valueAt(fx.params[d.key], t);
      hook(p, layer.dur > 1e5 && (fx.type === 'spinIn' || def.params.some(d => d.anim)) ? t % 1.5 : t, s, { T, raw: fx.params });
    }
    return s;
  }
  /** A layer follows its parent (a null object, a group or any layer): position, turn and size are carried over. */
  function follow(s, layer, T, doc, seen = new Set()) {
    const parent = layer.parent && doc.layers.find(l => l.id === layer.parent);
    if (!parent || seen.has(parent.id)) return s;
    seen.add(layer.id);
    const p = follow(evaluate(parent, T, false), parent, T, doc, seen), cos = Math.cos(p.rot), sin = Math.sin(p.rot), x = s.x * p.scale, y = s.y * p.scale;
    s.x = p.x + cos * x - sin * y; s.y = p.y + sin * x + cos * y; s.rot += p.rot; s.scale *= p.scale; s.opacity *= p.opacity;
    return s;
  }

  /** Sets the main shader up to lay a finished full-frame picture over what is below. */
  function composite(layer, tex, base, opacity) {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, base);
    gl.uniform1i(U.uSolo, 0); gl.uniform1i(U.uN, 1); gl.uniform4f(U['uXf[0]'], 0, 0, 1, 0);
    gl.uniform1i(U.uFlip, 1); gl.uniform2f(U.uSize, W, H); gl.uniform2f(U.uStretch, 1, 1); gl.uniform2f(U.uSkew, 0, 0); gl.uniform2f(U.uPivot, 0, 0);
    gl.uniform1i(U.uMap, 0);
    for (const n of ['uMirror', 'uMask', 'uMirrorSide', 'uShadowDrop', 'uCopyBg', 'uWipe']) gl.uniform1i(U[n], 0);
    for (const n of ['uRotX', 'uRotY', 'uBlur', 'uGlow', 'uFlash', 'uHue', 'uSharp', 'uVig', 'uInvert', 'uTurn', 'uTip', 'uPixel', 'uSwirl', 'uBulge', 'uWave', 'uSlices', 'uTiles', 'uLens', 'uRipple', 'uGlitch', 'uGradient', 'uLevels', 'uFrost', 'uRatio', 'uCube', 'uCurl', 'uShadow', 'uDispBelow', 'uPolarAngle', 'uPolarInset']) gl.uniform1f(U[n], 0);
    for (const n of ['uBright', 'uContrast', 'uSat']) gl.uniform1f(U[n], 1);
    gl.uniform2f(U.uRgb, 0, 0); gl.uniform2f(U.uDisp, 0, 0); gl.uniform4f(U.uCrop, 0, 0, 0, 0);
    gl.uniform1f(U.uOpacity, opacity); gl.uniform1i(U.uBlend, Math.max(0, BLENDS.indexOf(layer.blend)));
  }

  /** source(layer) returns {image, width, height} for video/image/text layers, or null. */
  /** Fills the frame before any layer: the project's colour, or a checkerboard that stands for "nothing there". */
  function clearTo(color) {
    const fill = v => { gl.clearColor(v[0], v[1], v[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); };
    if (color !== 'transparent') return fill([1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255));
    fill([0.16, 0.16, 0.18]);
    const cell = Math.max(4, Math.round(Math.min(W, H) / 24));
    gl.enable(gl.SCISSOR_TEST);
    for (let y = 0; y * cell < H; y++) for (let x = y % 2; x * cell < W; x += 2) { gl.scissor(x * cell, y * cell, cell, cell); fill([0.26, 0.26, 0.29]); }
    gl.disable(gl.SCISSOR_TEST);
  }

  /** backdrop overrides the project's background colour (the transparent export uses it). */
  function render(T, scale, source, doc = project, backdrop = doc.background ?? '#000000') {
    const picture = backdrop === 'image' && backdropImage(doc);
    if (backdrop === 'image') backdrop = '#000000';
    const w = Math.round((doc.width * scale) / 2) * 2, h = Math.round((doc.height * scale) / 2) * 2;
    resize(w, h);
    gl.viewport(0, 0, W, H);
    let front = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].fb); clearTo(backdrop);
    const under = picture ? [newLayer('image', { fit: 'cover', start: 0, dur: 1e9 })] : [];
    for (const layer of [...under, ...doc.layers]) {
      if (!activeAt(layer, T) || layer.type === 'audio' || layer.type === 'null') continue;
      const adjust = layer.type === 'adjust';
      let size = [W, H];
      gl.activeTexture(gl.TEXTURE0);
      let barred = false;
      if (adjust) gl.bindTexture(gl.TEXTURE_2D, targets[front].tex);
      else {
        const src = layer === under[0] ? { image: picture, width: picture.naturalWidth, height: picture.naturalHeight } : source(layer); if (!src) continue;
        gl.bindTexture(gl.TEXTURE_2D, layerTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src.image);
        size = baseSize(layer, src, W, H, scale);
        // a picture that leaves part of the canvas empty stays that way, instead of being mirrored into the gap
        barred = (layer.fit === 'natural' || layer.fit === 'contain') && (size[0] < W - 1 || size[1] < H - 1);
      }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, targets[front].tex);
      const look = evaluate(layer, T, true), now = follow(evaluate(layer, T, false), layer, T, doc);
      // Motion blur: sample the motion across the shutter window (measured in 1/60 s frames so it looks the same at any export fps).
      const at = k => { const when = T + (k - 0.5) * (look.shutter / 60); return follow(evaluate(layer, when, false), layer, when, doc); }, xf = new Float32Array(SAMPLES * 4);
      let n = 1;
      if (look.shutter > 0) { // corner travel across the window, in output pixels
        const path = [0, 0.25, 0.5, 0.75, 1].map(at), R = Math.hypot(W, H) / 2;
        let travel = 0;
        for (let i = 1; i < path.length; i++) { const a = path[i - 1], b = path[i]; travel += Math.hypot(b.x - a.x, b.y - a.y) * scale + (Math.abs(b.rot - a.rot) + Math.abs(b.scale - a.scale)) * R; }
        n = Math.min(SAMPLES, Math.max(1, Math.ceil(travel / 3)));
      }
      for (let i = 0; i < n; i++) {
        const s = n === 1 ? now : at(i / (n - 1));
        xf.set([s.x * scale, s.y * scale, Math.max(0.01, s.scale), s.rot], i * 4);
      }
      gl.uniform4fv(U['uXf[0]'], xf);
      gl.uniform1i(U.uTex, 0); gl.uniform1i(U.uBase, 1); gl.uniform1i(U.uN, n);
      gl.uniform1i(U.uMirror, layer.edge === 'mirror' && !barred && !look.turn && !look.tip && !look.rotX && !look.rotY && !look.cube && !look.spin && !look.box && !look.curl && !look.shadow ? 1 : 0); gl.uniform1i(U.uTileMirror, look.tileMirror); gl.uniform1i(U.uMask, look.mask); gl.uniform1i(U.uMirrorSide, look.mirrorSide);
      const dir = look.mask === 3 ? 1 : scale; // a split mask stores a direction, not a size
      gl.uniform4f(U.uMaskBox, look.maskX * scale, look.maskY * scale, look.maskW * dir, look.maskH * dir); gl.uniform1i(U.uFlip, adjust ? 1 : 0);
      gl.uniform2f(U.uStretch, Math.max(0.01, now.wide), Math.max(0.01, now.tall)); gl.uniform2f(U.uSkew, now.skewX, now.skewY); gl.uniform2f(U.uPivot, now.pivotX * scale, now.pivotY * scale);
      gl.uniform1f(U.uRotX, now.rotX); gl.uniform1f(U.uRotY, now.rotY);
      gl.uniform1i(U.uBlend, Math.max(0, BLENDS.indexOf(layer.blend))); gl.uniform1i(U.uShadowDrop, look.shadowDrop); gl.uniform3fv(U.uShadowColor, look.shadowColor); gl.uniform4fv(U.uCrop, look.crop); gl.uniform1f(U.uRatio, look.ratio); gl.uniform3fv(U.uGradA, look.gradA); gl.uniform3fv(U.uGradB, look.gradB);
      for (const [name, v] of Object.entries({ uGradient: look.gradient, uGradAngle: look.gradAngle, uGradRadial: look.gradRadial, uLevels: look.levels, uFrost: look.frost * scale, uShadowSoft: look.shadowSoft * scale })) gl.uniform1f(U[name], v);
      gl.uniform1i(U.uCopyBg, look.copyBg); gl.uniform4f(U.uPlace, now.x * scale, now.y * scale, Math.max(0.01, now.scale), now.rot);
      gl.uniform1f(U.uWipeDir, look.wipeDir); gl.uniform1f(U.uWipeCount, look.wipeCount); gl.uniform1f(U.uPolarAngle, look.polarAngle); gl.uniform1f(U.uPolarInset, look.polarInset * scale);
      gl.uniform1i(U.uWipe, look.wipe); gl.uniform2f(U.uShadowVec, look.shadowX * scale, look.shadowY * scale);
      for (const [name, v] of Object.entries({ uProgress: look.progress, uWipeAngle: look.wipeAngle, uWipeFeather: look.wipe === 1 ? look.wipeFeather * scale : look.wipeFeather, uCurl: look.curl, uCurlAngle: look.curlAngle, uCurlR: look.curlRadius * scale, uShadow: look.shadow, uShadowFade: look.shadowFade })) gl.uniform1f(U[name], v);
      // the box behind 3D Cube Flip (a quarter turn of a box as deep as the layer is wide) and Cube
      const face = [(size[0] * now.scale * now.wide) / 2, (size[1] * now.scale * now.tall) / 2], box = look.box, turned = look.cube !== 0, spin = look.spin;
      gl.uniform1f(U.uCube, box || turned || spin ? 1 : 0); gl.uniform2f(U.uFace, ...face);
      if (spin) {
        // as deep as the side that comes round: the width for Spin Y, the height when only Spin X turns
        gl.uniform3f(U.uBox, ...face, !spin.y && spin.x ? face[1] : face[0]); gl.uniform3f(U.uBoxRot, spin.x, spin.y, 0); gl.uniform1f(U.uBoxShade, -Math.max(0.001, spin.light));
      } else if (box) { gl.uniform3f(U.uBox, ...box.size.map(k => k * face[1] * box.scale)); gl.uniform3f(U.uBoxRot, ...box.turn); gl.uniform1f(U.uBoxShade, box.shade); }
      else if (turned) { gl.uniform3f(U.uBox, ...face, face[look.cubeVertical ? 1 : 0]); gl.uniform3f(U.uBoxRot, look.cubeVertical ? look.cube : 0, look.cubeVertical ? 0 : look.cube, 0); gl.uniform1f(U.uBoxShade, 1); }
      gl.uniform2f(U.uDisp, look.dispX * scale, look.dispY * scale); gl.uniform1i(U.uMap, look.map); gl.uniform1i(U.uMapEdges, look.mapEdges); gl.uniform3fv(U.uMapA, look.mapA); gl.uniform3fv(U.uMapB, look.mapB);
      gl.uniform2f(U.uMapCentre, look.centerX * scale, look.centerY * scale); gl.uniform1f(U.uMapCenter, look.mapCenter); gl.uniform1f(U.uMapInvert, look.mapInvert);
      gl.uniform2f(U.uRes, W, H); gl.uniform2f(U.uSize, size[0], size[1]); gl.uniform2f(U.uRgb, look.rgbX * scale, look.rgbY * scale);
      for (const [name, v] of Object.entries({ uOpacity: now.opacity, uBlur: look.blur * scale, uGlow: look.glow, uGlowR: look.glowRadius * scale, uThr: look.threshold, uFlash: look.flash, uBright: look.bright, uContrast: look.contrast, uSat: look.sat, uHue: look.hue, uSharp: look.sharpen, uVig: look.vignette, uInvert: look.invert, uTurn: look.turn, uTip: look.tip, uDepth: look.depth * scale, uPixel: look.pixel * scale, uSwirl: look.swirl, uSwirlR: look.swirlR * scale, uBulge: look.bulge, uBulgeR: look.bulgeR * scale, uWave: look.wave * scale, uWaveLen: look.waveLength * scale, uWavePhase: look.wavePhase, uSlices: look.slices, uSliceSpin: look.sliceSpin, uFeather: look.feather * scale, uMaskInvert: look.maskInvert, uTiles: look.tiles, uLens: look.lens, uRipple: look.ripple * scale, uRippleLen: look.rippleLength * scale, uRipplePhase: look.ripplePhase, uGlitch: look.glitch * scale, uSeed: look.glitchSeed })) gl.uniform1f(U[name], v);
      const solo = look.filters.length > 0 && !look.map && !(layer.blend === 'Mask' || layer.blend === 'Exclude');
      gl.uniform1i(U.uSolo, solo ? 1 : 0);
      if (!solo) {
        front ^= 1;
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets[front].fb);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        continue;
      }
      gl.uniform1f(U.uOpacity, 1); // applied when the finished layer goes onto the picture
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets[2].fb);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      let from = 2;
      for (const f of look.filters) {
        const { program, at: u } = pass(f.type), to = from === 2 ? 3 : 2, numbers = [0, 0, 0, 0], colors = [];
        for (const { d, v } of f.values) if (d.color) colors.push([1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16) / 255)); else numbers[f.values.filter(x => !x.d.color).findIndex(x => x.d === d)] = v;
        gl.useProgram(program);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, targets[from].tex);
        gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uCentre, 0.5 + (now.x * scale) / W, 0.5 + (now.y * scale) / H);
        gl.uniform4fv(u.uP, numbers); gl.uniform3fv(u.c1, colors[0] ?? [0, 0, 0]); gl.uniform3fv(u.c2, colors[1] ?? [1, 1, 1]); gl.uniform1f(u.uScale, scale); gl.uniform1f(u.t, f.t);
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets[to].fb);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        from = to;
      }
      gl.useProgram(prog);
      composite(layer, targets[from].tex, targets[front].tex, now.opacity);
      front ^= 1;
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets[front].fb);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets[front].fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  const readPixels = buf => gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  /**
   * How far a layer reaches from its own position, in project pixels, with its current size, stretch, skew,
   * rotation and pivot. Used to snap a dragged layer to "just off screen". src is its picture.
   */
  function extent(layer, T, src) {
    if (!src) return null;
    const doc = project, now = follow(evaluate(layer, T, false), layer, T, doc);
    const size = baseSize(layer, src, doc.width, doc.height, 1), cos = Math.cos(now.rot), sin = Math.sin(now.rot);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
      const qx = (i * size[0]) / 2 - now.pivotX, qy = (j * size[1]) / 2 - now.pivotY;
      const x = (qx + now.skewX * qy) * now.scale * now.wide * Math.cos(now.rotY), y = (qy + now.skewY * qx) * now.scale * now.tall * Math.cos(now.rotX);
      return [now.pivotX + cos * x - sin * y, now.pivotY + sin * x + cos * y];
    });
    const xs = corners.map(c => c[0]), ys = corners.map(c => c[1]);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  }
  return { render, readPixels, extent, canvas };
}
