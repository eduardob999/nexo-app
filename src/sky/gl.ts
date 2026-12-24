import { pace, runner, tilted } from './rest';
/* The sky drawn by one fragment shader: haze, clouds of noise lit by the sun, the sun or the moon, stars and three
   ranges of hills. It answers touch, scroll and tilt. Loaded after the first paint; the CSS gradient stands in until
   then, and stays where WebGL is missing. */

export interface Scene {
  top: string; mid: string; low: string; ground: string;
  ridges: [string, string, string];
  /** Positions as fractions of the canvas width and pixels from its top. */
  sun: { x: number; y: number; low: boolean; a: number } | null;
  moon: { x: number; y: number; phase: number; a: number } | null;
  cover: number; stars: number; lights: boolean; dark: boolean;
}

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `precision mediump float;
uniform vec2 res, tilt, touch;
uniform float t, burst, cover, stars, lights, dark;
uniform vec3 top, mid, low, ground, r1, r2, r3, warm;
uniform vec4 sun, moon;
float h(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fall(float a,float b,float x){return 1.-smoothstep(a,b,x);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+vec2(7.1,3.7);a*=.5;}return v;}
void main(){
 vec2 c=vec2(gl_FragCoord.x, res.y-gl_FragCoord.y);      /* css pixels from the top left */
 float x=c.x/res.x, y=c.y;
 vec3 col=mix(top,mid,smoothstep(0.,110.,y)); col=mix(col,low,smoothstep(90.,210.,y));
 /* the title sits top left: light and cloud are held back there */
 float calm=mix(.35,1.,max(smoothstep(.38,.72,x),smoothstep(62.,120.,y)));
 /* stars */
 if(stars>0.){vec2 g=floor((c+tilt*3.)/13.);float s=h(g);vec2 o=(fract((c+tilt*3.)/13.)-.5-(vec2(h(g+1.7),h(g+4.1))-.5)*.7)*13.;
  float tw=.6+.4*sin(t*1.4+s*40.);col+=vec3(.85,.9,1.)*step(.83,s)*fall(0.,1.5,length(o))*tw*stars*calm*fall(60.,190.,y);}
 /* sun */
 if(sun.w>0.){vec2 d=c-vec2(sun.x*res.x,sun.y)-tilt*4.;float l=length(d);
  float ray=.5+.5*n(vec2(atan(d.y,d.x)*5.,t*.12));
  col=mix(col,warm,(exp(-l/58.)*.55+exp(-l/150.)*.22+ray*exp(-l/90.)*.16)*sun.w*calm);
  col=mix(col,dark>.5?vec3(1.,.97,.88):mix(warm,vec3(1.),.2),fall(13.,17.,l)*min(1.,sun.w*1.3));}
 /* moon, with its phase */
 if(moon.w>0.){vec2 d=(c-vec2(moon.x*res.x,moon.y)-tilt*4.)/13.;float l=length(d);
  col+=vec3(.55,.66,1.)*(exp(-l*.9)*.30)*moon.w*calm;
  if(l<1.1){float k=cos(6.2832*moon.z);float edge=k*sqrt(max(0.,1.-d.y*d.y));
   float lit=moon.z<.5?smoothstep(edge-.12,edge+.12,d.x):fall(-edge-.12,-edge+.12,d.x);
   vec3 face=mix(mix(col,vec3(.55,.6,.78),.35),mix(vec3(.98,.96,.88),vec3(.56,.6,.76),1.-dark),lit)-n(d*3.+4.)*.09*lit;
   col=mix(col,face,fall(.94,1.06,l)*moon.w);}}
 /* clouds: two decks of warped noise; a finger parts them and leaves a swirl */
 if(cover>.05){
  vec2 tp=c-touch; float near=exp(-dot(tp,tp)/4200.)*burst;
  for(int i=0;i<2;i++){float fi=float(i);
   vec2 p=(c+tilt*(8.+fi*14.))*vec2(1./(150.-fi*52.),1./(62.-fi*20.));
   p.x+=t*(.022+fi*.03); p+=vec2(-tp.y,tp.x)*near*.012;
   float q=fbm(p*.8+t*.012);float f=fbm(p+vec2(q*1.7,q*.6));
   float d=smoothstep(.74-cover*.42,.98-cover*.3,f)*fall(110.,205.,y)*(1.-near*.85);
   float lit=clamp((f-fbm(p+vec2(q*1.7,q*.6)-vec2(.0,.16)))*3.2+.55,0.,1.);
   vec3 shade=mix(mid*.86,vec3(.55,.61,.75),.2+.25*cover), bright=mix(vec3(1.),warm,sun.w*(sun.y>100.?.55:.12));
   if(dark>.5){shade=mid*1.18+.02;bright=mid*1.6+.09;}
   col=mix(col,mix(shade,bright,lit),d*calm*(.9-fi*.2));}
 }
 /* three ranges, far to near, each with mist lying at its foot */
 for(int i=0;i<3;i++){float fi=float(i);
  float u=(c.x+tilt.x*(6.+fi*13.))/(190.-fi*34.)+fi*19.3;
  float crest=132.+fi*30.+tilt.y*(2.+fi*3.)-(fbm(vec2(u,fi*3.))-.45)*(86.-fi*18.);
  float m=smoothstep(crest-.8,crest+.8,y);
  vec3 base=i==0?r1:(i==1?r2:r3);
  vec3 k=base*(1.+(n(vec2(c.x*.22+fi*9.,y*.3))-.5)*.07*(1.+fi));
  k=mix(k,low,smoothstep(8.,62.,y-crest)*(.75-fi*.12));
  if(sun.w>0.)k=mix(k,warm,exp(-abs(y-crest)/5.)*exp(-abs(x-sun.x)*3.)*.45*sun.w);
  col=mix(col,k,m);
  if(lights>.5&&i==2){vec2 g=floor(c/7.);float on=step(.965,h(g))*step(crest+6.,y)*step(y,crest+34.);
   col+=vec3(1.,.76,.42)*on*fall(0.,1.8,length(fract(c/7.)*7.-3.5))*(.75+.25*sin(t*.7+h(g+2.)*30.));}
 }
 col=mix(col,ground,smoothstep(res.y-72.,res.y-2.,y));
 col+=(h(c+t)-.5)*.012;                                  /* no banding */
 gl_FragColor=vec4(col,1.);
}`;

type RGB = [number, number, number];

/** Draws the scene on the canvas and returns the way to stop it, or null where WebGL is not there. */
export function paint(canvas: HTMLCanvasElement, scene: Scene, rgb: (css: string) => RGB, still: boolean): (() => void) | null {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: still });
  if (!gl) return null;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram()!;
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(pr, 'p');
  gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = (name: string) => gl.getUniformLocation(pr, name);

  const W = canvas.clientWidth || 390, H = canvas.clientHeight || 260;
  /* Soft shapes: one buffer pixel per CSS pixel is enough. */
  canvas.width = W; canvas.height = H;
  gl.viewport(0, 0, W, H);

  const c3 = (name: string, css: string) => gl.uniform3fv(u(name), rgb(css).map((v) => v / 255));
  gl.uniform2f(u('res'), canvas.width, canvas.height);
  c3('top', scene.top); c3('mid', scene.mid); c3('low', scene.low); c3('ground', scene.ground);
  c3('r1', scene.ridges[0]); c3('r2', scene.ridges[1]); c3('r3', scene.ridges[2]);
  c3('warm', scene.sun?.low ? '#ff9a52' : '#ffd66b');
  const { sun, moon } = scene;
  gl.uniform4f(u('sun'), sun?.x ?? 0, sun?.y ?? 0, 0, sun?.a ?? 0);
  gl.uniform4f(u('moon'), moon?.x ?? 0, moon?.y ?? 0, moon?.phase ?? 0, moon?.a ?? 0);
  gl.uniform1f(u('cover'), scene.cover); gl.uniform1f(u('stars'), scene.stars);
  gl.uniform1f(u('lights'), scene.lights ? 1 : 0); gl.uniform1f(u('dark'), scene.dark ? 1 : 0);

  const uT = u('t'), uTilt = u('tilt'), uTouch = u('touch'), uBurst = u('burst');
  let want: [number, number] = [0, 0], tilt: [number, number] = [0, 0], burst = 0;
  const draw = (sec: number) => {
    gl.uniform1f(uT, sec); gl.uniform2f(uTilt, tilt[0], tilt[1]); gl.uniform1f(uBurst, burst);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  if (still) { gl.uniform2f(uTouch, -999, -999); draw(12); return () => undefined; }

  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const point = (e: PointerEvent | TouchEvent) => {
    const p = 'touches' in e ? e.touches[0] : e;
    if (!p) return;
    const r = canvas.getBoundingClientRect();
    want = [clamp((p.clientX / window.innerWidth) * 2 - 1), want[1]];
    if (p.clientY - r.top < H + 40) { gl.uniform2f(uTouch, p.clientX - r.left, p.clientY - r.top); burst = 1; }
  };
  let rested: [number, number] = want, wake: () => void = () => undefined;
  const lean = (e: DeviceOrientationEvent) => {
    if (e.gamma === null) return;
    want = [clamp(e.gamma / 25), clamp(((e.beta ?? 45) - 45) / 35)];
    if (tilted(want, rested)) { rested = want; wake(); }
  };
  const opts = { passive: true } as const;
  window.addEventListener('pointermove', point, opts); window.addEventListener('pointerdown', point, opts);
  window.addEventListener('touchmove', point, opts); window.addEventListener('deviceorientation', lean, opts);

  let time = 12, last = 0;
  draw(time);
  const run = runner((now, sinceWake) => {
    const speed = pace(sinceWake);
    /* Nothing while he cannot see it. */
    if (window.scrollY > H) { last = 0; return speed > 0; }
    time += Math.min(0.1, last ? (now - last) / 1000 : 0.033) * speed;
    last = now;
    tilt = [tilt[0] + (want[0] - tilt[0]) * 0.07, tilt[1] + (want[1] + window.scrollY / 90 - tilt[1]) * 0.07];
    burst *= 0.965;
    draw(time);
    if (speed > 0) return true;
    last = 0; rested = want;
    return false;
  });
  wake = run.wake;
  return () => {
    run.stop();
    window.removeEventListener('pointermove', point); window.removeEventListener('pointerdown', point);
    window.removeEventListener('touchmove', point); window.removeEventListener('deviceorientation', lean);
  };
}
