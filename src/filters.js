// Pixel effects that run as their own pass. To add one, add an entry: its settings and the body of
//   vec4 fx(vec2 uv)      uv is 0..1 across the canvas, y down; return straight-alpha colour
// Settings arrive in order as a, b, c, d (colour settings as c1, c2). Helpers: see FILTER_HEADER.
export const FILTER_HEADER = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uRes, uCentre;   // canvas size in pixels, layer centre in uv
uniform vec4 uP;
uniform vec3 c1, c2;
uniform float uScale, t;      // output pixels per project pixel, seconds into the clip
vec4 T(vec2 q){ return any(lessThan(q,vec2(0.0)))||any(greaterThan(q,vec2(1.0))) ? vec4(0.0) : textureLod(uTex, vec2(q.x,1.0-q.y), 0.0); }
vec4 M(vec2 q){ return T(1.0-abs(mod(q,2.0)-1.0)); }          // mirrored beyond the edges
vec4 pre(vec2 q){ vec4 s=M(q); return vec4(s.rgb*s.a, s.a); }
vec4 un(vec4 s){ return s.a>0.0 ? vec4(s.rgb/s.a, s.a) : vec4(0.0); }
float lum(vec3 v){ return dot(v, vec3(.2126,.7152,.0722)); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p), u=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
vec2 rot(vec2 p, float r){ return vec2(cos(r)*p.x-sin(r)*p.y, sin(r)*p.x+cos(r)*p.y); }
float sobel(vec2 uv, float w){ vec2 e=w/uRes; float gx=0.0, gy=0.0;
  for(int i=-1;i<=1;i++){ float k=i==0?2.0:1.0, f=float(i);
    gx+=k*(lum(M(uv+vec2(e.x,f*e.y)).rgb)-lum(M(uv+vec2(-e.x,f*e.y)).rgb));
    gy+=k*(lum(M(uv+vec2(f*e.x,e.y)).rgb)-lum(M(uv+vec2(f*e.x,-e.y)).rgb)); }
  return length(vec2(gx,gy)); }
`;
export const FILTER_FOOTER = `\nvoid main(){ o=fx(vec2(gl_FragCoord.x/uRes.x, 1.0-gl_FragCoord.y/uRes.y)); }`;

const P = (key, name, min, max, def, step = 1) => ({ key, name, min, max, step, def });
const C = (key, name, def) => ({ key, name, def, color: true });
/** Transition progress: starts at 0 and is keyframed to 100 over `secs`. */
const PROGRESS = (secs = 0.5) => ({ key: 'progress', name: 'Progress %', min: 0, max: 100, step: 1, def: 100, anim: [0, 100, secs] });
const AMOUNT = (def = 100) => P('amount', 'Amount %', 0, 100, def);
const list = {};
const add = (group, key, name, params, glsl) => (list[key] = { name, group, params, glsl: `vec4 fx(vec2 uv){ float a=uP.x, b=uP.y, c=uP.z, d=uP.w; { ${glsl} } return vec4(0.0); }` });
// colour effects: `col` is the pixel's colour, the alpha is kept
const tone = (key, name, params, body, group = 'Color & Light') => add(group, key, name, params, `vec4 s=T(uv); vec3 col=s.rgb; ${body} return vec4(clamp(col,0.0,1.0), s.a);`);

tone('exposure', 'Exposure', [P('stops', 'Stops', -4, 4, 0.8, 0.1)], 'col*=exp2(a);');
tone('gammaFix', 'Gamma', [P('gamma', 'Gamma', 0.2, 4, 1.6, 0.05)], 'col=pow(col, vec3(1.0/a));');
tone('levels', 'Levels', [P('black', 'Black point', 0, 100, 12), P('white', 'White point', 0, 100, 88), P('gamma', 'Midtones', 0.2, 4, 1, 0.05)], 'col=pow(clamp((col-a/100.0)/max(0.01,(b-a)/100.0),0.0,1.0), vec3(1.0/c));');
tone('temperature', 'Temperature', [P('warmth', 'Warmth', -100, 100, 45), P('tint', 'Magenta tint', -100, 100, 0)], 'col+=vec3(0.25,0.03,-0.25)*a/100.0 + vec3(0.08,-0.12,0.08)*b/100.0;');
tone('balance', 'Color Balance', [P('red', 'Red', -100, 100, 25), P('green', 'Green', -100, 100, 0), P('blue', 'Blue', -100, 100, -15)], 'col+=vec3(a,b,c)/200.0;');
tone('tint', 'Tint', [C('color', 'Color', '#7c4dff'), AMOUNT(60)], 'col=mix(col, lum(col)*c1*1.6, a/100.0);');
tone('duotone', 'Duotone', [C('dark', 'Dark color', '#1b0a5c'), C('light', 'Light color', '#ff6ac1'), AMOUNT()], 'col=mix(col, mix(c1,c2,lum(col)), a/100.0);');
tone('mono', 'Black & White', [AMOUNT()], 'col=mix(col, vec3(lum(col)), a/100.0);');
tone('sepia', 'Sepia', [AMOUNT()], 'col=mix(col, lum(col)*vec3(1.2,1.0,0.75), a/100.0);');
tone('vibrance', 'Vibrance', [P('amount', 'Amount %', -100, 200, 80)], 'float sat=max(col.r,max(col.g,col.b))-min(col.r,min(col.g,col.b)); col=mix(vec3(lum(col)), col, 1.0+a/100.0*(1.0-sat));');
tone('threshold', 'Threshold', [P('level', 'Level', 0, 100, 50), P('soft', 'Softness', 0, 50, 2)], 'col=vec3(smoothstep(a/100.0-b/100.0-0.001, a/100.0+b/100.0+0.001, lum(col)));');
tone('solarize', 'Solarize', [P('level', 'Level', 0, 100, 50)], 'col=mix(col, 1.0-col, step(vec3(a/100.0), col));');
tone('lift', 'Faded Film', [AMOUNT(60)], 'col=mix(col, col*0.75+0.14, a/100.0); col=mix(col, vec3(lum(col)), a/300.0);');
tone('bleach', 'Bleach Bypass', [AMOUNT()], 'float l=lum(col); vec3 m=mix(2.0*col*l, 1.0-2.0*(1.0-col)*(1.0-l), step(0.5,l)); col=mix(col, m, a/100.0);');
tone('tealOrange', 'Teal & Orange', [AMOUNT(75)], 'float l=lum(col); vec3 g=col+mix(vec3(-0.12,0.04,0.14), vec3(0.14,0.03,-0.14), smoothstep(0.2,0.8,l)); col=mix(col, (g-0.5)*1.1+0.5, a/100.0);');
tone('swap', 'Channel Swap', [P('mode', 'Mode (1-5)', 1, 5, 1)], 'int m=int(a+0.5); col= m==1?col.brg : m==2?col.gbr : m==3?col.bgr : m==4?col.rbg : col.grb;');
tone('thermal', 'Thermal', [AMOUNT()], 'float l=lum(col); vec3 h=clamp(vec3(l*3.0-1.0, 1.0-abs(l*3.0-1.5), 1.0-l*3.0)+vec3(0.0,0.0,0.15),0.0,1.0); if(l>0.8) h=mix(h,vec3(1.0),(l-0.8)*4.0); col=mix(col,h,a/100.0);');
tone('nightVision', 'Night Vision', [AMOUNT()], 'float n=hash(uv*uRes+fract(t)*91.0); vec3 g=vec3(0.1,1.0,0.25)*(lum(col)*1.5+n*0.15)*(1.0-0.6*length(uv-0.5)); col=mix(col,g,a/100.0);');
tone('grain', 'Film Grain', [AMOUNT(35), P('size', 'Grain size', 1, 12, 2)], 'col+=(hash(floor(uv*uRes/max(1.0,b*uScale))+fract(t*7.3))-0.5)*a/100.0;');
tone('scanlines', 'Scanlines', [AMOUNT(50), P('size', 'Line spacing', 4, 60, 12)], 'col*=1.0-a/100.0*step(0.5, fract(uv.y*uRes.y/(b*uScale)+t*2.0));');
tone('oldFilm', 'Old Film', [AMOUNT()], 'vec3 s2=lum(col)*vec3(1.15,1.0,0.8); float f=hash(vec2(floor(t*18.0),1.0)); s2*=0.88+0.2*f; float x=hash(vec2(floor(t*12.0),2.0)); s2+=0.35*(1.0-smoothstep(0.0,0.003,abs(uv.x-x))); s2+=(hash(uv*uRes+f)-0.5)*0.18; s2*=1.0-0.8*pow(length(uv-0.5),2.0); col=mix(col,s2,a/100.0);');
tone('lightLeak', 'Light Leak', [C('color', 'Color', '#ff8a2a'), AMOUNT(70), P('speed', 'Speed', 0, 5, 1, 0.1)], 'vec2 q=vec2(0.5+0.6*sin(t*b*1.7), 0.3+0.4*cos(t*b)); float k=exp(-3.0*length((uv-q)*vec2(1.0,0.6))); col=1.0-(1.0-col)*(1.0-c1*k*a/100.0);');
add('Color & Light', 'lightRays', 'Light Rays', [P('length', 'Length', 0, 100, 45), P('strength', 'Strength', 0, 300, 120), P('level', 'Threshold', 0, 100, 60)],
  'vec4 s=T(uv); vec3 g=vec3(0.0); for(int i=0;i<40;i++){ vec4 q=T(mix(uv,uCentre,float(i)/40.0*a/100.0)); g+=q.rgb*q.a*smoothstep(c/100.0,1.0,lum(q.rgb))*(1.0-float(i)/40.0); } return vec4(min(s.rgb+g/20.0*b/100.0, 1.0), max(s.a, min(1.0,lum(g)/8.0)));');

const edge = 'Drawing & Edge';
tone('findEdges', 'Find Edges', [P('width', 'Width', 1, 10, 2), AMOUNT()], 'col=mix(col, vec3(sobel(uv, max(1.0,a*uScale))), b/100.0);', edge);
tone('sketch', 'Pencil Sketch', [P('width', 'Width', 1, 10, 2), P('strength', 'Strength', 0, 300, 120)], 'col=vec3(1.0-sobel(uv, max(1.0,a*uScale))*b/100.0);', edge);
tone('cartoon', 'Cartoon', [P('levels', 'Color levels', 2, 12, 5), P('lines', 'Line strength', 0, 300, 100)], 'col=floor(col*a+0.5)/a; col*=1.0-smoothstep(0.25,0.9,sobel(uv, max(1.0,2.0*uScale))*b/100.0);', edge);
tone('neonEdges', 'Neon Edges', [C('color', 'Color', '#21e6ff'), P('width', 'Width', 1, 10, 3), P('keep', 'Keep picture %', 0, 100, 20)], 'col=col*b/100.0+c1*sobel(uv, max(1.0,a*uScale))*1.4;', edge);
tone('emboss', 'Emboss', [P('depth', 'Depth', 1, 20, 4), P('angle', 'Angle', 0, 360, 135)], 'vec2 e=rot(vec2(a*uScale,0.0), radians(b))/uRes; col=vec3(0.5+(lum(M(uv+e).rgb)-lum(M(uv-e).rgb))*1.5);', edge);
tone('halftone', 'Halftone', [P('size', 'Dot spacing', 6, 60, 16), AMOUNT()], 'float g=a*uScale; vec2 p=rot(uv*uRes, 0.785), cell=(floor(p/g)+0.5)*g; vec3 s2=M(rot(cell,-0.785)/uRes).rgb; float r=sqrt(1.0-lum(s2))*g*0.7; col=mix(col, vec3(smoothstep(r-1.0,r+1.0,length(p-cell))), b/100.0);', edge);
tone('hatch', 'Crosshatch', [P('size', 'Line spacing', 4, 40, 10), AMOUNT()], 'float g=max(3.0,a*uScale), l=lum(col); vec2 p=uv*uRes; float v=1.0; if(l<0.75) v*=step(1.5,mod(p.x+p.y,g)); if(l<0.5) v*=step(1.5,mod(p.x-p.y,g)); if(l<0.25) v*=step(1.5,mod(p.y,g*0.6)); col=mix(col, vec3(v), b/100.0);', edge);
add(edge, 'outline', 'Outline Stroke', [C('color', 'Color', '#ffffff'), P('width', 'Width', 1, 60, 10)],
  'vec4 s=T(uv); float m=0.0; for(int i=0;i<32;i++){ float r=float(i)*0.19635; for(float k=0.5;k<=1.0;k+=0.5) m=max(m, T(uv+vec2(cos(r),sin(r))*a*k*uScale/uRes).a); } float al=max(s.a,m); return vec4(mix(c1, s.rgb, s.a/max(al,0.001)), al);');

const warp = 'Distortion';
add(warp, 'polarCoords', 'Polar Coordinates', [AMOUNT()], 'vec2 p=(uv-uCentre)*uRes; vec2 q=vec2(fract(atan(p.x,-p.y)/6.28318+0.5), length(p)/(0.5*uRes.y)); return M(mix(uv,q,a/100.0));');
add(warp, 'turbulence', 'Turbulent Displace', [P('amount', 'Amount', 0, 300, 50), P('size', 'Size', 20, 800, 160), P('speed', 'Speed', 0, 10, 1.5, 0.1)], 'vec2 p=uv*uRes/(b*uScale); vec2 n=vec2(noise(p+t*c), noise(p+17.0-t*c))-0.5; return M(uv+n*a*uScale*2.0/uRes);');
add(warp, 'heatHaze', 'Heat Haze', [P('amount', 'Amount', 0, 60, 10), P('speed', 'Speed', 0, 10, 3, 0.1)], 'vec2 p=uv*uRes/(40.0*uScale); return M(uv+vec2(noise(p+vec2(0.0,t*b*3.0))-0.5, 0.0)*a*uScale*2.0/uRes);');
add(warp, 'hexPixel', 'Hexagon Pixelate', [P('size', 'Cell size', 4, 200, 30)], 'vec2 p=uv*uRes/(a*uScale), r=vec2(1.0,1.732), h=r*0.5; vec2 g=mod(p,r)-h, k=mod(p-h,r)-h; vec2 cell=dot(g,g)<dot(k,k)?p-g:p-k; return M(cell*a*uScale/uRes);');
add(warp, 'crystallize', 'Crystallize', [P('size', 'Cell size', 6, 200, 40)], 'vec2 p=uv*uRes/(a*uScale), i=floor(p); float best=9.0; vec2 at=p; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 q=i+vec2(x,y); q+=vec2(hash(q),hash(q+7.0)); float k=distance(p,q); if(k<best){best=k; at=q;} } return M(at*a*uScale/uRes);');
add(warp, 'offset', 'Offset', [P('x', 'Shift X %', -100, 100, 25), P('y', 'Shift Y %', -100, 100, 0)], 'return T(fract(uv-vec2(a,b)/100.0));');
add(warp, 'quadMirror', 'Quad Mirror', [], 'vec2 q=uCentre-abs(uv-uCentre); return M(q);');
add(warp, 'squeeze', 'Squeeze', [P('amount', 'Amount %', -90, 200, 50)], 'vec2 p=uv-uCentre; float k=1.0+a/100.0; p.x*=mix(k,1.0,smoothstep(0.0,0.5,abs(p.y))); return M(uCentre+p);');
add(warp, 'blockGlitch', 'Block Glitch', [P('amount', 'Amount', 0, 500, 90), P('size', 'Block size', 10, 400, 80), P('rate', 'Changes per second', 1, 30, 12)], 'float f=floor(t*c); vec2 cell=floor(uv*uRes/(vec2(b*2.0,b*0.5)*uScale)); float h=hash(cell+f); vec2 q=uv; if(h>0.75) q.x+=(hash(cell+f+3.0)-0.5)*a*uScale*2.0/uRes.x; vec4 s=M(q); if(h>0.9) s.rgb=s.gbr; return s;');
add(warp, 'vhs', 'VHS', [AMOUNT(70)], 'float k=a/100.0, line=floor(uv.y*uRes.y/(3.0*uScale)); float wob=(noise(vec2(line*0.07, t*9.0))-0.5)*0.012*k + step(0.985, hash(vec2(line, floor(t*20.0))))*0.04*k; vec2 q=uv+vec2(wob,0.0), e=vec2(0.006*k,0.0); vec4 s=M(q); vec3 col=vec3(M(q+e).r, s.g, M(q-e).b); col+=(hash(uv*uRes+fract(t))-0.5)*0.15*k; col*=1.0-0.12*k*mod(line,2.0); return vec4(clamp(col,0.0,1.0), s.a);');
add(warp, 'sliceShift', 'Slice Shift', [P('slices', 'Slices', 2, 60, 10), P('amount', 'Amount', -600, 600, 120)], 'float i=floor(uv.y*a); return M(uv+vec2((hash(vec2(i,4.0))-0.5)*2.0*b*uScale/uRes.x, 0.0));');

const blurs = 'Blur';
add(blurs, 'directionalBlur', 'Directional Blur', [P('length', 'Length', 0, 500, 80), P('angle', 'Angle', 0, 360, 0)], 'vec2 e=rot(vec2(a*uScale,0.0), radians(b))/uRes; vec4 s=vec4(0.0); for(int i=0;i<48;i++) s+=pre(uv+e*(float(i)/47.0-0.5)); return un(s/48.0);');
add(blurs, 'zoomBlur', 'Zoom Blur', [P('strength', 'Strength', 0, 100, 25)], 'vec4 s=vec4(0.0); for(int i=0;i<40;i++) s+=pre(mix(uv,uCentre,float(i)/39.0*a/100.0*0.6)); return un(s/40.0);');
add(blurs, 'spinBlur', 'Spin Blur', [P('angle', 'Angle', 0, 90, 12)], 'vec2 p=(uv-uCentre)*uRes; vec4 s=vec4(0.0); for(int i=0;i<40;i++) s+=pre(uCentre+rot(p, radians(a)*(float(i)/39.0-0.5))/uRes); return un(s/40.0);');
add(blurs, 'tiltShift', 'Tilt Shift', [P('blur', 'Blur', 0, 60, 20), P('band', 'Sharp band %', 0, 100, 25)], 'float r=a*uScale*smoothstep(b/200.0, b/200.0+0.25, abs(uv.y-uCentre.y)); vec4 s=vec4(0.0); for(int i=0;i<32;i++){ float k=sqrt((float(i)+0.5)/32.0)*r, g=float(i)*2.39996; s+=pre(uv+vec2(cos(g),sin(g))*k/uRes); } return un(s/32.0);');

// ---- transitions: progress runs 0 -> 100 ----
const T_ = 'Transitions';
/** `keep` is how visible the pixel is, 0..1, with p the progress 0..1. */
const reveal = (key, name, keep, params = [], secs) => add(T_, key, name, [PROGRESS(secs), ...params], `float p=a/100.0; vec4 s=T(uv); float k=1.0; if(p<1.0){ ${keep} } return vec4(s.rgb, s.a*clamp(k,0.0,1.0));`);
reveal('dissolve', 'Dissolve', 'k=step(hash(floor(uv*uRes/(2.0*uScale))), p);');
reveal('noiseDissolve', 'Burn Dissolve', 'float n=noise(uv*uRes/(90.0*uScale))*0.75+noise(uv*uRes/(25.0*uScale))*0.25; k=step(n, p); if(k>0.0 && p-n<0.08) s.rgb=mix(vec3(1.0,0.5,0.1), s.rgb, (p-n)/0.08);');
reveal('pixelDissolve', 'Block Dissolve', 'k=step(hash(floor(uv*uRes/(b*uScale))), p);', [P('size', 'Block size', 10, 300, 80)]);
reveal('blinds', 'Blinds', 'float v=c>0.5?uv.x:uv.y; k=step(fract(v*b), p);', [P('count', 'Blinds', 2, 40, 8), P('vertical', 'Vertical (0/1)', 0, 1, 0)]);
reveal('checker', 'Checker Wipe', 'vec2 g=uv*uRes/(uRes.x/b); float odd=mod(floor(g.x)+floor(g.y),2.0); k=step(fract(g.x), p*2.0-odd);', [P('count', 'Squares across', 2, 30, 6)]);
reveal('iris', 'Iris Circle', 'vec2 q=(uv-uCentre)*uRes; k=1.0-smoothstep(-1.5,1.5, length(q)-p*length(uRes)*0.75);');
reveal('irisDiamond', 'Iris Diamond', 'vec2 q=abs(uv-uCentre)*uRes; k=1.0-smoothstep(-1.5,1.5, q.x+q.y-p*(uRes.x+uRes.y)*0.75);');
reveal('doors', 'Split Doors', 'float v=b>0.5?abs(uv.y-0.5):abs(uv.x-0.5); k=step(v, p*0.5);', [P('vertical', 'Vertical (0/1)', 0, 1, 0)]);
reveal('stripes', 'Diagonal Stripes', 'k=step(fract((uv.x*uRes.x+uv.y*uRes.y)/(b*uScale)), p);', [P('width', 'Stripe width', 20, 500, 140)]);
reveal('bars', 'Random Bars', 'float i=floor(uv.x*b); k=step(uv.y, p*(1.0+hash(vec2(i,2.0)))) ;', [P('count', 'Bars', 2, 60, 14)]);
reveal('fadeIn', 'Fade In', 'k=p;');
add(T_, 'fadeColor', 'Fade From Color', [PROGRESS(), C('color', 'Color', '#000000')], 'vec4 s=T(uv); return vec4(mix(c1, s.rgb, a/100.0), s.a);');
add(T_, 'flashIn', 'Flash In', [PROGRESS(0.35)], 'vec4 s=T(uv); float k=1.0-a/100.0; return vec4(min(s.rgb+k*k*1.5,1.0), s.a);');
add(T_, 'slideIn', 'Slide In', [PROGRESS(), P('angle', 'From angle', 0, 360, 180)], 'float k=1.0-a/100.0; vec2 e=vec2(cos(radians(b)), sin(radians(b))); return T(uv-e*k*vec2(1.0));');
add(T_, 'whipPan', 'Whip Pan', [PROGRESS(0.4), P('angle', 'Angle', 0, 360, 0)], 'float k=1.0-a/100.0; vec2 e=vec2(cos(radians(b)), sin(radians(b))); vec4 s=vec4(0.0); for(int i=0;i<32;i++) s+=pre(uv+e*(k*1.0+(float(i)/31.0-0.5)*k*0.6)); return un(s/32.0);');
add(T_, 'zoomIn', 'Zoom Punch In', [PROGRESS(0.4), P('from', 'Start zoom %', 10, 500, 220)], 'float k=1.0-a/100.0, z=mix(1.0, b/100.0, k); vec4 s=vec4(0.0); for(int i=0;i<32;i++) s+=pre(uCentre+(uv-uCentre)/(z*(1.0+float(i)/31.0*k*0.35))); return un(s/32.0);');
add(T_, 'spinZoom', 'Spin Zoom', [PROGRESS(), P('turns', 'Turns', -3, 3, 1, 0.25)], 'float k=1.0-a/100.0; vec2 p=(uv-uCentre)*uRes; vec4 s=vec4(0.0); for(int i=0;i<24;i++){ float j=k+float(i)/23.0*k*0.12; s+=pre(uCentre+rot(p, j*b*6.28318)*(1.0+j*2.0)/uRes); } return un(s/24.0);');
add(T_, 'glitchIn', 'Glitch In', [PROGRESS(0.4)], 'float k=1.0-a/100.0, f=floor(t*30.0); float row=floor(uv.y*14.0); vec2 q=uv+vec2((hash(vec2(row,f))-0.5)*k*0.5, 0.0), e=vec2(k*0.04,0.0); vec4 s=M(q); vec4 col=vec4(M(q+e).r, s.g, M(q-e).b, s.a*step(k*0.6, hash(vec2(row,f+9.0)))); return col;');
add(T_, 'rippleIn', 'Ripple In', [PROGRESS(0.6), P('strength', 'Strength', 0, 200, 60)], 'float k=1.0-a/100.0; vec2 p=(uv-uCentre)*uRes; float r=length(p); if(r>0.5) p+=p/r*sin(r/(60.0*uScale)-t*18.0)*b*uScale*k; vec4 s=M(uCentre+p/uRes); return vec4(s.rgb, s.a*min(1.0,a/60.0));');
add(T_, 'stretchIn', 'Stretch In', [PROGRESS(0.4)], 'float k=1.0-a/100.0; vec2 p=uv-uCentre; p.x/=1.0+k*3.0; p.y*=1.0+k*1.5; return M(uCentre+p);');
add(T_, 'blurIn', 'Blur In', [PROGRESS()], 'float r=(1.0-a/100.0)*90.0*uScale; vec4 s=vec4(0.0); for(int i=0;i<48;i++){ float k=sqrt((float(i)+0.5)/48.0)*r, g=float(i)*2.39996; s+=pre(uv+vec2(cos(g),sin(g))*k/uRes); } return un(s/48.0);');

// ---- more colour ----
tone('hueCycle', 'Hue Cycle', [P('speed', 'Turns per second', 0, 4, 0.5, 0.1), P('start', 'Start hue', 0, 360, 60)], 'float h=radians(b+a*360.0*t); vec3 k=vec3(0.57735); col=col*cos(h)+cross(k,col)*sin(h)+k*dot(k,col)*(1.0-cos(h));');
tone('shadowsHighlights', 'Shadows & Highlights', [P('shadows', 'Shadows', -100, 100, 45), P('highlights', 'Highlights', -100, 100, -30)], 'float l=lum(col); col+=a/200.0*(1.0-smoothstep(0.0,0.6,l))+b/200.0*smoothstep(0.4,1.0,l);');
tone('isolate', 'Keep One Color', [C('color', 'Color to keep', '#e02020'), P('range', 'Range', 1, 100, 45)], 'vec3 n1=col-lum(col), n2=c1-lum(c1); float like=dot(normalize(n1+1e-4), normalize(n2+1e-4)); float keep=smoothstep(1.0-a/100.0, 1.0-a/200.0, like)*smoothstep(0.04,0.15,length(n1)); col=mix(vec3(lum(col)), col, keep);');
tone('crossProcess', 'Cross Process', [AMOUNT(80)], 'vec3 x=vec3(smoothstep(0.0,1.0,col.r), smoothstep(-0.1,1.1,col.g), col.b*0.7+0.15); col=mix(col,x,a/100.0);');
tone('colorStrobe', 'Color Strobe', [P('rate', 'Flashes per second', 1, 30, 8), AMOUNT()], 'if(fract(t*a)<0.5) col=mix(col, 1.0-col, b/100.0);');
add('Color & Light', 'dreamGlow', 'Dream Glow', [P('radius', 'Radius', 2, 80, 26), AMOUNT(70)],
  'vec4 s=T(uv); vec3 g=vec3(0.0); for(int i=0;i<48;i++){ float r=sqrt((float(i)+0.5)/48.0)*a*uScale, h=float(i)*2.39996; g+=M(uv+vec2(cos(h),sin(h))*r/uRes).rgb; } g/=48.0; vec3 col=1.0-(1.0-s.rgb)*(1.0-g*b/100.0); return vec4(col, s.a);');
add('Color & Light', 'letterbox', 'Cinema Bars', [P('size', 'Bar height %', 0, 45, 12), C('color', 'Color', '#000000')], 'if(min(uv.y,1.0-uv.y)<a/100.0) return vec4(c1, 1.0); return T(uv);');

// ---- keying ----
const matte = 'Matte & Mask';
add(matte, 'chromaKey', 'Chroma Key', [C('color', 'Key color', '#00ff00'), P('range', 'Range', 0, 100, 40), P('soft', 'Softness', 0, 100, 12), P('spill', 'Spill removal %', 0, 100, 60)],
  'vec4 s=T(uv); mat3 y=mat3(0.299,-0.169,0.5, 0.587,-0.331,-0.419, 0.114,0.5,-0.081); float d0=distance((y*s.rgb).yz, (y*c1).yz); float k=smoothstep(b/200.0, b/200.0+c/200.0+0.001, d0); vec3 col=mix(mix(s.rgb, vec3(lum(s.rgb)), (1.0-smoothstep(b/200.0, b/200.0+0.35, d0))*d/100.0), s.rgb, 0.0); return vec4(col, s.a*k);');
add(matte, 'lumaKey', 'Luma Key', [P('level', 'Level', 0, 100, 30), P('soft', 'Softness', 0, 50, 8), P('bright', 'Remove bright (0/1)', 0, 1, 0)],
  'vec4 s=T(uv); float k=smoothstep(a/100.0-b/100.0, a/100.0+b/100.0+0.001, lum(s.rgb)); if(c>0.5) k=1.0-k; return vec4(s.rgb, s.a*k);');

// ---- more distortion ----
add(warp, 'waterRipple', 'Water Ripple', [P('amount', 'Height', 0, 80, 18), P('length', 'Wave length', 20, 500, 110), P('speed', 'Speed', 0, 8, 2, 0.1)],
  'vec2 q=(uv-uCentre)*uRes; float r=length(q); vec2 dir=q/max(r,1.0); return T(uv+dir*sin(r/(b*uScale)*6.2832-t*c*6.2832)*a*uScale/uRes);');
add(warp, 'flagWave', 'Flag Wave', [P('amount', 'Amount', 0, 200, 45), P('speed', 'Speed', 0, 6, 1.5, 0.1), P('waves', 'Waves', 0.5, 6, 1.5, 0.1)],
  'float ph=uv.x*c*6.2832-t*b*6.2832; float k=uv.x; vec4 s=T(uv+vec2(0.0, sin(ph)*k*a*uScale/uRes.y)); return vec4(s.rgb*(1.0+cos(ph)*k*a/500.0), s.a);');
add(warp, 'jelly', 'Jelly', [P('amount', 'Amount %', 0, 60, 14), P('speed', 'Speed', 0, 8, 2.5, 0.1)],
  'vec2 q=uv-uCentre; float w=sin(t*b*6.2832)*a/100.0; q*=vec2(1.0/(1.0+w), 1.0/(1.0-w)); return T(uCentre+q);');
add(warp, 'tunnel', 'Tunnel', [P('speed', 'Speed', -3, 3, 0.5, 0.1), P('depth', 'Depth', 0.05, 1, 0.3, 0.01)],
  'vec2 q=(uv-uCentre)*uRes/min(uRes.x,uRes.y); float r=max(length(q),0.001), h=atan(q.y,q.x); return M(vec2(h/3.14159, b/r+t*a));');
add(warp, 'foldMirror', 'Fold Mirror', [P('angle', 'Fold angle', 0, 360, 45)],
  'vec2 n=vec2(cos(radians(a)), sin(radians(a))), q=(uv-uCentre)*uRes; float d0=dot(q,n); if(d0>0.0) q-=2.0*d0*n; return M(uCentre+q/uRes);');
add(warp, 'shatter', 'Shatter', [P('amount', 'Scatter', 0, 400, 60), P('size', 'Piece size', 20, 300, 90)],
  'vec2 g=uv*uRes/(b*uScale), id=floor(g); vec2 j=(vec2(hash(id), hash(id+17.0))-0.5)*2.0*a*uScale/uRes; return T(uv+j);');

// ---- more blur and drawing ----
add(blurs, 'bokehBlur', 'Lens Blur', [P('radius', 'Radius', 0, 100, 24), P('boost', 'Highlight boost', 0, 100, 40)],
  'vec4 g=vec4(0.0); float w=0.0; for(int i=0;i<72;i++){ float r=sqrt((float(i)+0.5)/72.0)*a*uScale, h=float(i)*2.39996; vec4 s=pre(uv+vec2(cos(h),sin(h))*r/uRes); float k=1.0+b/10.0*pow(lum(s.rgb),6.0); g+=s*k; w+=k; } return un(g/w);');
add(blurs, 'motionTrail', 'Echo Trail', [P('length', 'Length', 0, 600, 140), P('angle', 'Angle', 0, 360, 180), P('copies', 'Copies', 2, 12, 5)],
  'vec4 top=T(uv); vec2 dir=vec2(cos(radians(b)), sin(radians(b)))*a*uScale/uRes; for(float i=1.0;i<=c;i+=1.0){ vec4 s=T(uv-dir*i/c); float k=s.a*(1.0-i/(c+1.0)); top=vec4(mix(s.rgb, top.rgb, top.a/max(top.a+k*(1.0-top.a),0.001)), top.a+k*(1.0-top.a)); } return top;');
tone('pixelArt', 'Pixel Art', [P('size', 'Pixel size', 4, 80, 16), P('levels', 'Color levels', 2, 12, 5)], 'float g=a*uScale; vec3 q=M((floor(uv*uRes/g)+0.5)*g/uRes).rgb; col=floor(q*(b-1.0)+0.5)/(b-1.0);', edge);
tone('comicDots', 'Comic Dots', [P('size', 'Dot spacing', 6, 60, 14), P('levels', 'Color levels', 2, 8, 4)], 'float g=a*uScale; vec2 p=rot(uv*uRes,0.3); float dt=length(fract(p/g)-0.5); col=floor(col*b+0.5)/b; col*=1.0-0.35*step(dt, (1.0-lum(col))*0.55); col*=1.0-smoothstep(0.35,1.0,sobel(uv, max(1.0,2.0*uScale)));', edge);
tone('ledScreen', 'LED Screen', [P('size', 'Cell size', 6, 60, 14)], 'float g=a*uScale; vec3 q=M((floor(uv*uRes/g)+0.5)*g/uRes).rgb; float dt=length(fract(uv*uRes/g)-0.5); col=q*1.35*(1.0-smoothstep(0.35,0.5,dt));', edge);
reveal('irisStar', 'Iris Star', 'vec2 q=(uv-uCentre)*uRes; float h=atan(q.y,q.x)+1.5708; float m=0.62+0.38*cos(5.0*h); k=step(length(q)/m, p*length(uRes)*1.3);');
reveal('irisHeart', 'Iris Heart', 'vec2 q=(uv-uCentre)*uRes/(p*p*length(uRes)*1.9+0.001); q.y=-q.y+0.15; float x2=q.x*q.x, y2=q.y*q.y, v=x2+y2-0.25; k=step(v*v*v-x2*y2*q.y*0.5, 0.0);');
reveal('waveWipe', 'Wave Wipe', 'float e=uv.x+sin(uv.y*b*6.2832)*0.06; k=step(e, p*1.14-0.07);', [P('waves', 'Waves', 1, 12, 3)]);
reveal('spiralWipe', 'Spiral Wipe', 'vec2 q=(uv-uCentre)*uRes; float r=length(q)/(length(uRes)*0.5), h=fract(atan(q.y,q.x)/6.2832+0.5); k=step((floor(r*b*1.4-h)+h+1.0)/(b*1.4+1.0), p);', [P('turns', 'Turns', 1, 10, 4)]);
reveal('zigzagWipe', 'Zigzag Wipe', 'float z=abs(fract(uv.x*b)-0.5)*2.0; k=step(uv.y+z*0.12, p*1.13);', [P('teeth', 'Teeth', 2, 30, 8)]);
reveal('gridGrow', 'Squares Grow', 'vec2 g=uv*uRes/(uRes.x/b), q=abs(fract(g)-0.5)*2.0; float delay=(uv.x+uv.y)*0.5; k=step(max(q.x,q.y), clamp(p*2.0-delay, 0.0, 1.0));', [P('count', 'Squares across', 2, 30, 6)]);
reveal('dotsGrow', 'Dots Grow', 'vec2 g=uv*uRes/(uRes.x/b); k=step(length(fract(g)-0.5), p*0.71);', [P('count', 'Dots across', 2, 40, 10)]);
reveal('curtain', 'Curtain Drop', 'float i=floor(uv.x*b); float lag=hash(vec2(i,3.0))*0.4; k=step(uv.y, clamp((p-lag)/0.6, 0.0, 1.0));', [P('strips', 'Strips', 2, 60, 12)]);

export const FILTERS = list;
