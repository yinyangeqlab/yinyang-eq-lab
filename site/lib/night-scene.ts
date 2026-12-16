import { paintNightScene, type SceneLayout, type ScenePaint } from "./night-scene-paint";

// The homepage's animated night scene. The sky, mountains and their lines are painted once per size
// (night-scene-paint.ts). Two shaders then draw each frame: the aurora, small and soft in a pass of its own,
// and the scene, which adds the yin-yang, the water and whatever the music is doing.

/** Levels the homepage A/B preview publishes; spectrum holds 64 bands, 0 to 255, bass first. */
export type NightSceneAudio = { left: number; right: number; kick: number; spectrum: Uint8Array };

/** moving: everything animates. still: nothing moves, but the side playing still lights up. off: no work at all. */
export type NightSceneMode = "moving" | "still" | "off";

export type NightScene = {
  setMode: (mode: NightSceneMode) => void;
  /** Measure the page again and, if anything moved, repaint for the new size. */
  relayout: () => void;
  dispose: () => void;
};

const VERTEX = `#version 300 es
void main() {
 gl_Position = vec4(gl_VertexID==1 ? 3. : -1., gl_VertexID==2 ? 3. : -1., 0., 1.);
}`;

// The site's original aurora: upright, meandering curtains seen from the ground, winding away into the distance.
// The first four sheets are the ones in welcome-landscape.ts; two more fill the sky between and behind them.
const AURORA = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float span, clock;
out vec4 ink;
float hash(vec2 p) {
 p = fract(p*vec2(123.34, 456.21));
 p += dot(p, p+45.32);
 return fract(p.x*p.y);
}
float val(vec2 p) {
 vec2 i = floor(p), f = fract(p);
 f = f*f*(3.-2.*f);
 return mix(mix(hash(i), hash(i+vec2(1, 0)), f.x), mix(hash(i+vec2(0, 1)), hash(i+vec2(1, 1)), f.x), f.y);
}
const int AURORA_HEIGHT_STEPS = 12;
const float AURORA_BASE_HEIGHT = .90;
const float AURORA_HEIGHT_STEP = .155;
float auroraMeander(float x, vec4 wave, float phase) {
 // wave is amplitude, spatial frequency, cycles per loop and phase offset.
 return wave.x*(sin(wave.y*x-wave.z*phase+wave.w)+.45*sin(1.83*wave.y*x+wave.z*phase+2.3*wave.w));
}
vec3 auroraBand(vec2 ground, vec4 sheet, vec4 wave, vec4 patches, vec2 span, float tint, float gain, float phase) {
 // sheet is ground offset, slope, thickness and emission scale height.
 // patches is spatial frequency, cycles per loop, phase offset and light floor.
 float groundLength = length(ground), intensity = 0., weightedHeight = 0.;
 float lower = (ground.y*AURORA_BASE_HEIGHT-sheet.x-sheet.y*ground.x*AURORA_BASE_HEIGHT -auroraMeander(ground.x*AURORA_BASE_HEIGHT, wave, phase))/sheet.z;
 for (int index = 0; index<AURORA_HEIGHT_STEPS; index++) {
  float lowHeight = AURORA_BASE_HEIGHT+AURORA_HEIGHT_STEP*float(index);
  float highHeight = lowHeight+AURORA_HEIGHT_STEP;
  float upper = (ground.y*highHeight-sheet.x-sheet.y*ground.x*highHeight -auroraMeander(ground.x*highHeight, wave, phase))/sheet.z;
  float distanceChange = upper-lower, middle = .5*(lower+upper);
  float softness = inversesqrt(1.+middle*middle);
  float lowerFalloff = inversesqrt(1.+lower*lower);
  float upperFalloff = inversesqrt(1.+upper*upper);
  // Integrate the soft cross-section so a folded edge stays continuous.
  float density = (abs(upper*upperFalloff-lower*lowerFalloff) +.15*softness*softness*softness)/(abs(distanceChange)+.15);
  // The density centroid stays continuous even when the ray grazes a sheet.
  float fraction = upperFalloff/(lowerFalloff+upperFalloff);
  float height = lowHeight+AURORA_HEIGHT_STEP*fraction;
  float x = ground.x*height;
  float profile = smoothstep(.90, 1.15, height)*exp(-(height-1.)/sheet.w);
  float glow = mix(patches.w, 1., .5+.5*sin(patches.x*x-patches.y*phase+patches.z)) *smoothstep(span.x, span.x+1.2, x)*(1.-smoothstep(span.y-1.2, span.y, x)) *exp(-groundLength*height/16.);
  float light = profile*glow*density*groundLength*AURORA_HEIGHT_STEP/sheet.z;
  intensity += light;
  weightedHeight += light*height;
  lower = upper;
 }
 float meanHeight = weightedHeight/max(intensity, .0001);
 // Color drifts along each sheet, with warmer accents high in the folds.
 float hue = .5+.5*sin(.76*ground.x*meanHeight-phase+.7*patches.z);
 vec3 green = mix(vec3(.23, 1., .44), vec3(.12, .96, .70), .69*hue);
 vec3 blue = mix(vec3(.10, .71, .97), vec3(.27, .52, .98), hue);
 vec3 violet = mix(vec3(.36, .35, 1.), vec3(.92, .35, .64), smoothstep(.36, .93, hue));
 vec3 color = mix(green, blue, smoothstep(1.01, 1.75, meanHeight+.37*tint));
 color = mix(color, violet, .84*smoothstep(1.17, 1.93, meanHeight+.44*tint));
 return color*(1.-exp(-gain*intensity));
}
vec3 sky(vec2 uv, float phase) {
 vec2 camera = vec2((uv.x-.5)*2.22, (.104-uv.y)*1.2);
 vec3 ray = vec3(camera.x, camera.y*.9063+.4226, .9063-camera.y*.4226);
 float elevation = ray.y*inversesqrt(dot(ray, ray));
 if (elevation<.004) return vec3(0.);
 vec2 ground = ray.xz/ray.y;
 vec3 light =
   auroraBand(ground, vec4(2., .80, .26, .70), vec4(.33, 1.78, 1., .6), vec4(.55, 1., 1., .50), vec2(-2.5, 7.), .19, .85, phase)
  +auroraBand(ground, vec4(4.6, .65, .34, .60), vec4(.92, 1.43, 1., 2.1), vec4(.70, 1., 3.2, .48), vec2(-9., 9.), .04, 1.05, -2.*phase+2.4)
  +auroraBand(ground, vec4(9.5, .45, .62, .42), vec4(1.55, 1.04, -1., 4.), vec4(.45, -1., .4, .45), vec2(-14., 16.), -.10, 1.45, 2.*phase+1.7)
  +auroraBand(ground, vec4(3.2, .70, .30, .80), vec4(.28, 1.88, 1., 5.2), vec4(.90, 1., 2., .20), vec2(-5., .2), .59, .40, -phase+.8)
  // Fuller: one more winding sheet on the right, and one far away that closes the sky near the horizon.
  +auroraBand(ground, vec4(3.9, -.50, .26, .62), vec4(.62, 1.52, -1., 3.3), vec4(.62, 1., 4.4, .35), vec2(-.6, 9.), .16, .62, phase+4.1)
  +auroraBand(ground, vec4(15., .10, .80, .40), vec4(2.4, .66, 1., 5.1), vec4(.34, 1., 2.9, .45), vec2(-24., 24.), -.05, 1.5, phase+.4);
 return 1.-exp(-1.25*light*smoothstep(0., .08, elevation));
}
void main() {
 vec2 p = vec2(gl_FragCoord.x/size.x, gl_FragCoord.y/size.y);
 vec2 uv = vec2(.5+(p.x-.5)*span, .485-p.y*.60);
 vec3 c = sky(uv, clock*6.2831853/12.);
 float m = max(c.r, max(c.g, c.b));
 // Keep some dark between the folds so they stay clear, without thinning them out.
 c *= mix(.20, 1., smoothstep(.15, .72, m));
 c = mix(vec3(dot(c, vec3(.2, .6, .2))), c, 1.14);
 float fan = (uv.x-.5)/(1.15-uv.y)*46.;
 c *= .80+.38*(val(vec2(fan+clock*.16, uv.y*2.6))*.6+val(vec2(fan*2.7-clock*.21, uv.y*3.4+7.))*.4);
 ink = vec4(c+(fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))-.5)/900., 1.);
}`;

// Distances are CSS pixels from the top left. "lit" is how far the artwork has turned towards the music, and
// "share" how much of it belongs to the red (x) and blue (y) side.
const SCENE = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float scale, horizon, cx, cy, R, rise, clock, lit, kick, tall;
uniform vec2 share;
uniform sampler2D bands, sky, land, lines, aurora;
out vec4 ink;
const vec3 RED = vec3(.851, .314, .373), BLUE = vec3(.314, .502, .855);
float sat(float v) {
 return clamp(v, 0., 1.);
}
float hash(vec2 p) {
 p = fract(p*vec2(123.34, 456.21));
 p += dot(p, p+45.32);
 return fract(p.x*p.y);
}
float val(vec2 p) {
 vec2 i = floor(p), f = fract(p);
 f = f*f*(3.-2.*f);
 return mix(mix(hash(i), hash(i+vec2(1, 0)), f.x), mix(hash(i+vec2(0, 1)), hash(i+vec2(1, 1)), f.x), f.y);
}
float paint(vec2 p) {
 return val(p)*.55+val(p*2.07+11.)*.29+val(p*4.1+5.)*.16;
}
// How loud the song is at one place in its range, bass (0) to treble (1), and that smoothed over its neighbours.
float loud(float u) {
 return sat(texture(bands, vec2(mix(.5/64., 63.5/64., sat(u)), .5)).r*1.05);
}
float energy(float u) {
 float near = (loud(u-.05)+loud(u-.02)+loud(u+.02)+loud(u+.05))*.25, all = (loud(.06)+loud(.25)+loud(.5)+loud(.75))*.25;
 return near*.74+all*.34;
}
float dimL() {
 return 1.-lit*(1.-share.x)*.62;
}
float dimR() {
 return 1.-lit*(1.-share.y)*.62;
}
vec3 disc(vec2 m, float aa) {
 float top = length(m+vec2(0, R*.5)), low = length(m-vec2(0, R*.5)), red = smoothstep(aa, -aa, m.x);
 red = mix(red, 1., smoothstep(aa, -aa, top-R*.5)*step(m.y, 0.));
 red = mix(red, 0., smoothstep(aa, -aa, low-R*.5)*step(0., m.y));
 red = mix(red, 0., smoothstep(aa, -aa, top-R*.15));
 red = mix(red, 1., smoothstep(aa, -aa, low-R*.15));
 vec3 c = mix(vec3(.205, .365, .690)*(1.-lit*share.x*.62+lit*share.y*kick*.1), vec3(.700, .205, .260)*(1.-lit*share.y*.62+lit*share.x*kick*.1), red);
 // Flat and painted: a slow wash of light from top to bottom and a trace of brushwork.
 vec2 n = m/R;
 return c*(1.04-.17*(n.y*.8+n.x*.25))*(.955+.09*paint(n*vec2(2.2, 3.4)+4.));
}
vec3 northern(vec2 p) {
 vec3 light = texture(aurora, vec2(p.x/size.x, 1.-p.y/horizon)).rgb;
 float all = lit*energy(p.x/size.x);
 vec2 t = (p-vec2(cx, horizon*.20))/vec2(min(size.x*.52, 330.), horizon*.24);
 return light*(.76+.20*all+.06*kick)*(1.-.62*smoothstep(1.35, .5, length(t)));
}
// The painted coast.
vec2 spot(vec2 p) {
 return vec2(p.x/size.x, p.y/tall);
}
vec4 rock(vec2 p) {
 if (p.y>tall-1.) return vec4(0.);
 vec4 l = textureLod(land, spot(p), 0.);
 if (l.a<.004) return vec4(0.);
 bool left = p.x<cx;
 float mine = left?share.x:share.y, u = abs(p.x-cx)/cx;
 float lift = 1.+lit*mine*(.10*energy(left?u:1.-u)+.10*kick);
 return vec4(l.rgb/l.a*lift*(1.-lit*(1.-mine)*.60), l.a);
}
vec3 view(vec2 p, float aa) {
 vec4 r = rock(p);
 if (r.a>.997) return r.rgb;
 vec2 uv = spot(p);
 float o = smoothstep(aa, -aa, length(p-vec2(cx, cy))-R);
 vec3 c = textureLod(sky, uv, 0.).rgb;
 if (o<.997) {
  c += northern(p);
  float away = max(0., length(p-vec2(cx, cy))-R)/R;
  c += mix(RED*(1.-lit*share.y*.7), BLUE*(1.-lit*share.x*.7), smoothstep(-R, R, p.x-cx))*.085*exp(-away*3.2);
 }
 // Far away: a breath of sky lies over it, thicker towards the horizon.
 if (o>0.)c = mix(c, mix(disc(p-vec2(cx, cy), aa), vec3(.10, .21, .25), .06+.42*smoothstep(horizon-R*.95, horizon, p.y)), o);
 c += vec3(.05, .12, .13)*exp(-(horizon-p.y)/(horizon*.055))*.8;
 return mix(c, r.rgb, r.a);
}
void main() {
 vec2 p = vec2(gl_FragCoord.x, size.y*scale-gl_FragCoord.y)/scale;
 float small = size.x<700.?.62:1., aa = .7/scale+.35;
 vec3 col;
 bool left = p.x<cx;
 if (p.y<horizon)col = view(p, aa);
 else {
  // Painted water: a soft mirror of the scene, broken into curling brush marks.
  float deep = size.y-horizon, q = (p.y-horizon)/deep, far = 1./(q+.10), side = smoothstep(cx-R*.6, cx+R*.6, p.x), dim = mix(dimL(), dimR(), side), beat = loud(p.x/size.x)*lit;
  vec2 w = vec2((p.x-cx)*far*.0065/small, far*5.2);
  float roll = paint(w*vec2(.55, 1.)+vec2(clock*.05, -clock*.16)), fine = paint(w*vec2(1.5, 2.3)+vec2(-clock*.09, clock*.12)+roll*1.6);
  float push = (roll-.5)*(12.+110.*q)*small*(1.+.7*beat);
  vec2 m = vec2(p.x+push, horizon-(p.y-horizon)*(.95+.25*q)-abs(fine-.5)*(5.+36.*q));
  m.y = clamp(m.y, 2., horizon-1.);
  float murk = sat(.12+q*.95);
  vec3 mirror = murk>.93?vec3(.05, .09, .12):view(m, aa+2.+14.*q), deepc = mix(vec3(.085, .12, .185), vec3(.035, .052, .088), sat(q*1.5));
  vec3 tint = mix(RED*.55+vec3(.10, .10, .14), BLUE*.6+vec3(.08, .12, .16), side)*dim;
  col = mix(mirror*.78, deepc*mix(1., dim, .5), murk);
  // Long curling highlights, as if drawn with the side of a brush.
  float curl = abs(fract(roll*3.4+fine*.55)-.5), mark = smoothstep(.085, .02, curl)*smoothstep(.40, .62, fine)*smoothstep(0., .05, q);
  col = mix(col, tint*1.25+.05*dim, mark*(.30+.35*beat)*mix(.75, 1., q));
  col = mix(col, deepc*.62, smoothstep(.10, .02, abs(curl-.22))*smoothstep(.5, .7, 1.-fine)*.40);
  float path = smoothstep(R*1.1, R*.25, abs(p.x-cx+push*.5))*smoothstep(.50, .66, fine)*(1.-q*.45);
  col = mix(col, mix(RED*(1.-lit*share.y*.62), BLUE*(1.-lit*share.x*.62), smoothstep(-R*.25, R*.25, p.x-cx+push)), path*.62);
  // Streams of sound: bundles of waves that leave the yin-yang and flow through the sea, swelling with the music.
  {
   float dx = abs(p.x-cx)/(size.x*.5), blend = smoothstep(cx-R*.9, cx+R*.9, p.x), on = mix(share.x, share.y, blend), e = mix(energy(1.-dx)*share.x, energy(dx)*share.y, blend)*lit;
   vec3 hot = mix(vec3(1., .36, .41), vec3(.36, .64, 1.), side), pale = mix(vec3(1., .86, .83), vec3(.86, .95, 1.), side);
   float y = p.y-horizon;
   for (int i = 0; i<5; i++) {
    float n = float(i), q0 = pow((n+.75)/5.2, 1.65), size_ = (3.+46.*q0)*small, k = (.030/(.22+q0*1.25))/small;
    float bow = deep*(q0+.05*sin(p.x*.0045/small+n*1.9+clock*.22)*(.3+q0));
    if (abs(y-bow)>size_*1.75+26.*small)continue;
    for (int j = 0; j<3; j++) {
     float m = float(j), ph = n*2.3+m*1.15, x = abs(p.x-cx);
     float flow = abs(x)*k-clock*(1.5+.25*n)*mix(.45, 1., lit);
     float wave = sin(flow+ph)*.62+sin(flow*1.93-ph*1.7+clock*.7)*.26+sin(flow*3.7+ph*2.+m)*.16*(.4+e);
     float pack = .35+.65*pow(.5+.5*sin(abs(x)*k*.23-clock*.9+n*1.7), 1.5);
     float h = size_*(.16+1.05*e+.25*e*kick)*pack*(1.-.22*m), v = y-bow-wave*h;
     float slope = h*k*(.62*cos(flow+ph)+.50*cos(flow*1.93-ph*1.7+clock*.7)), dist = abs(v)/sqrt(1.+slope*slope);
     float thick = (.55+1.2*q0)*small, g = .62*mix(.15+.10*pack, on*(.07+1.0*e)*(.35+.65*pack)+(1.-on)*.02, lit)*(1.-.24*m)*smoothstep(1.5, 7., y);
     col += hot*(exp(-dist/(2.6*thick+1.))*.30+exp(-dist/(11.*thick+2.))*.13)*g;
     col = mix(col, mix(hot, pale, sat(.05+.35*e)), smoothstep(thick+.6, thick*.3, dist)*sat(g*1.05));
    }
   }
  }
  // Mist where sea meets land.
  col = mix(col, mix(vec3(.40, .27, .33), vec3(.27, .37, .48), side)*dim*.9, exp(-q*26.)*.55);
 }
 // The land comes down past the waterline near the viewer, with a soft wash of foam where they meet.
 if (p.y>=horizon) {
  vec4 r = rock(p);
  col = mix(col, r.rgb, r.a);
 }
 // Lines lie on the land. The music bends them and lights them where its energy is.
 if (p.y<tall-2.) {
  float mine = left?share.x:share.y, X = abs(p.x-cx)/rise, U = abs(p.x-cx)/cx, e = energy(left?U:1.-U)*lit*mine;
  float bend = (sin(X*21.-clock*7.5)*.62+sin(X*47.-clock*14.)*.30*(.4+e)+sin(X*8.+clock*2.6)*.4)*rise*(.0016+.013*e*(.75+.5*kick)), sway = sin((horizon-p.y)/rise*24.+clock*6.)*rise*(.0010+.008*e);
  vec3 w = textureLod(lines, spot(p+vec2(sway, bend)), 0.).rgb*mix(.7, 1., rock(p).a);
  float run = pow(.5+.5*sin(X*5.5-clock*4.2), 2.), front = mod(clock, 9.)/5.5, ring = front<1.2?exp(-pow(U-front, 2.)/.014)*(1.-front*.45):0.;
  float power = mix(.46+.42*ring, mine*(.22+.95*e*(.65+.5*run)+.12*kick)+(1.-mine)*.06, lit);
  vec3 hot = left?vec3(1., .25, .29):vec3(.25, .60, 1.), pale = left?vec3(1., .64, .60):vec3(.64, .87, 1.);
  col += hot*w.g*power*.34;
  col = mix(col, mix(hot, pale, sat(.15+.6*e)), sat(w.r*power*1.35));
 }
 col += (fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))-.5)/255.;
 ink = vec4(col, 1.);
}`;

const TEXTURES = ["bands", "sky", "land", "lines", "aurora"] as const;
const UNIFORMS = ["size", "scale", "horizon", "cx", "cy", "R", "rise", "tall", "clock", "lit", "kick", "share"] as const;
// The moment shown before anything moves, and the steady level its lines rest at when motion is off.
const OPENING = 2.2, STILL_LEVEL = 60;
const MAX_SCALE = 1.5, MAX_PIXELS = 2_600_000;

export function createNightScene(canvas: HTMLCanvasElement, { audio, getLayout, onReady }: {
  audio: NightSceneAudio;
  /** null while the page has no size yet. ratio is device pixels per CSS pixel. */
  getLayout: () => (SceneLayout & { ratio: number }) | null;
  /** Called with the painting each time a new size is on screen, and with null if drawing stops working. */
  onReady: (scene: { layout: SceneLayout; paint: ScenePaint } | null) => void;
}): NightScene | null {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) return null;
  const programs: WebGLProgram[] = [], textures: WebGLTexture[] = [];
  const auroraTarget = gl.createFramebuffer();
  // A lost context takes its textures and programs with it; the restored one gets a new engine.
  let lost = false;
  canvas.addEventListener("webglcontextlost", () => { lost = true; }, { once: true });
  const release = () => {
    if (lost) return;
    gl.deleteFramebuffer(auroraTarget);
    textures.forEach(texture => gl.deleteTexture(texture));
    programs.forEach(program => gl.deleteProgram(program));
  };
  const compile = (fragment: string) => {
    const program = gl.createProgram();
    programs.push(program);
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) throw new Error("Decorative shader unavailable");
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader); gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Decorative shader unavailable");
    return program;
  };

  let scene: WebGLProgram, aurora: WebGLProgram;
  try { aurora = compile(AURORA); scene = compile(SCENE); } catch { release(); return null; }
  const at = Object.fromEntries(UNIFORMS.map(name => [name, gl.getUniformLocation(scene, name)])) as Record<typeof UNIFORMS[number], WebGLUniformLocation | null>;
  const auroraAt = { size: gl.getUniformLocation(aurora, "size"), span: gl.getUniformLocation(aurora, "span"), clock: gl.getUniformLocation(aurora, "clock") };
  const unit = (name: typeof TEXTURES[number]) => gl.TEXTURE0 + TEXTURES.indexOf(name);
  gl.useProgram(scene);
  for (const name of TEXTURES) {
    const texture = gl.createTexture();
    textures.push(texture);
    gl.activeTexture(unit(name)); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(scene, name), TEXTURES.indexOf(name));
  }
  const auroraTexture = textures[TEXTURES.indexOf("aurora")];
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.activeTexture(unit("bands"));
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 64, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(64));

  const stillBands = new Uint8Array(64).fill(STILL_LEVEL);
  let mode: NightSceneMode = "off", disposed = false;
  let layout: SceneLayout | null = null, key = "", auroraSize: [number, number] = [0, 0];
  let frame = 0, nap = 0, painting = 0, last = 0, clock = OPENING, drawn = "";
  const listening = () => audio.left + audio.right > .002;

  const draw = () => {
    if (!layout || disposed || gl.isContextLost()) return;
    const { width, height, horizon } = layout, moving = mode === "moving";
    const lit = listening() ? Math.min(1, audio.left + audio.right) : 0;
    const blue = lit ? audio.right / (audio.left + audio.right) : 0;
    if (lit) {
      gl.activeTexture(unit("bands"));
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 1, gl.RED, gl.UNSIGNED_BYTE, moving ? audio.spectrum.subarray(0, 64) : stillBands);
    }
    // The aurora texture can't stay bound while it is being drawn into.
    gl.activeTexture(unit("aurora")); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, auroraTarget); gl.viewport(0, 0, ...auroraSize); gl.useProgram(aurora);
    gl.uniform2f(auroraAt.size, ...auroraSize);
    gl.uniform1f(auroraAt.span, width / Math.min(2.35 * horizon, width * 1.5));
    gl.uniform1f(auroraAt.clock, clock);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, auroraTexture);
    gl.viewport(0, 0, canvas.width, canvas.height); gl.useProgram(scene);
    gl.uniform2f(at.size, width, height);
    gl.uniform1f(at.clock, clock); gl.uniform1f(at.lit, lit); gl.uniform1f(at.kick, moving ? lit * audio.kick : 0);
    gl.uniform2f(at.share, 1 - blue, blue);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    drawn = `${lit.toFixed(3)} ${blue.toFixed(3)}`;
  };

  const schedule = () => {
    cancelAnimationFrame(frame); clearTimeout(nap); frame = 0; nap = 0;
    if (disposed || mode === "off" || !layout) return;
    // With motion off there is nothing to draw until a sound starts, so only look for one a few times a second.
    if (mode === "still" && !listening() && drawn.startsWith("0.000")) nap = window.setTimeout(schedule, 200);
    else frame = requestAnimationFrame(tick);
  };
  const tick = (now: number) => {
    // 30 frames a second at rest; the display rate (up to 60) while it follows the music.
    if (now - last >= (listening() ? 1000 / 60 : 1000 / 30) - 2) {
      if (mode === "moving") clock += Math.min(now - last, 100) / 1000;
      last = now;
      const lit = listening() ? Math.min(1, audio.left + audio.right) : 0;
      if (mode === "moving" || drawn !== `${lit.toFixed(3)} ${(lit ? audio.right / (audio.left + audio.right) : 0).toFixed(3)}`) draw();
    }
    schedule();
  };

  // Paint for a new size in short steps, then swap everything at once, so the page stays responsive and the old
  // picture stays up (stretched) until the new one is whole.
  const relayout = () => {
    const next = getLayout();
    if (disposed || !next || gl.isContextLost()) return;
    const nextKey = Object.values(next).map(v => v.toFixed(1)).join();
    if (nextKey === key) return;
    key = nextKey;
    clearTimeout(painting);
    const { ratio, ...size } = next;
    const scale = Math.min(ratio, MAX_SCALE, Math.sqrt(MAX_PIXELS / (size.width * size.height)));
    const steps = paintNightScene(size, scale);
    const work = () => {
      if (disposed) return;
      let step;
      try { step = steps.next(); } catch { onReady(null); return; }
      if (!step.done) { painting = window.setTimeout(work, 0); return; }
      const paint = step.value;
      canvas.width = Math.round(size.width * scale); canvas.height = Math.round(size.height * scale);
      auroraSize = [Math.min(1100, Math.round(size.width * .62)), 0];
      auroraSize[1] = Math.max(1, Math.round(size.horizon * auroraSize[0] / size.width));
      gl.activeTexture(unit("aurora"));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB10_A2, ...auroraSize, 0, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, auroraTarget);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, auroraTexture, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      for (const name of ["sky", "land", "lines"] as const) {
        gl.activeTexture(unit(name)); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paint[name]);
      }
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.useProgram(scene);
      gl.uniform1f(at.scale, scale); gl.uniform1f(at.horizon, size.horizon); gl.uniform1f(at.cx, size.cx); gl.uniform1f(at.cy, size.cy);
      gl.uniform1f(at.R, size.radius); gl.uniform1f(at.rise, size.rise); gl.uniform1f(at.tall, paint.tall);
      layout = size;
      draw(); schedule();
      onReady({ layout: size, paint });
    };
    work();
  };

  return {
    setMode: value => { mode = value; last = performance.now(); drawn = ""; if (value !== "off") draw(); schedule(); },
    relayout,
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frame); clearTimeout(nap); clearTimeout(painting);
      release();
    },
  };
}
