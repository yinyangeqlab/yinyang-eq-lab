import { paintNightScene, type SceneLayout, type ScenePaint } from "./night-scene-paint";

// The homepage's animated night scene. The sky, mountains and their lines are painted once per size
// (night-scene-paint.ts). For each frame the scene shader adds the yin-yang, the water and whatever the music is doing.
// The aurora is slow and soft, so it is drawn small, six times a second, and the scene fades from one drawing to the
// next.
//
// This runs behind the first page people see, often on a laptop's battery. Keep it cheap: no loops or layered noise
// for every pixel (both are looked up from small textures), and no wide areas drawn more than once.

/** Levels the homepage A/B preview publishes; spectrum holds 64 bands, 0 to 255, bass first. */
export type NightSceneAudio = { left: number; right: number; kick: number; kickAt: number; spectrum: Uint8Array };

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
uniform float scale, horizon, cx, cy, R, rise, clock, lit, kick, tall, fade;
// day: the light theme's daylight scene. mono: black and white, where the yin-yang is a white half and a black one.
uniform float day, mono;
uniform vec2 share;
// Allow a full crossing even at the shortest interval between bass attacks.
uniform float rings[16];
uniform sampler2D bands, grain, sky, land, lines, aurora, auroraNext;
out vec4 ink;
// Where the ripples start on the water, at the foot of the yin-yang.
const float SOURCE = 30.;
const vec3 RED = vec3(.851, .314, .373), BLUE = vec3(.314, .502, .855);
float sat(float v) {
 return clamp(v, 0., 1.);
}
// Brushwork: three layers of noise, ready-made (see grain below).
float paint(vec2 p) {
 return textureLod(grain, p/24., 0.).r;
}
// How loud the song is at one place in its range, bass (0) to treble (1), and that smoothed over its neighbours.
float loud(float u) {
 return texture(bands, vec2(mix(.5/64., 63.5/64., sat(u)), .5)).r;
}
float energy(float u) {
 return texture(bands, vec2(mix(.5/64., 63.5/64., sat(u)), .5)).g*1.1;
}
// The side that isn't playing: its half of the yin-yang and that half's reflection turn black (a soft, painted one),
// while its land and water fall into dusk, plum on the red side and indigo on the blue.
const vec3 BLACK = vec3(.035, .035, .046);
vec3 dimL() {
 return mix(vec3(1.), mix(vec3(.47, .38, .52), vec3(.84, .80, .86), day), lit*(1.-share.x));
}
vec3 dimR() {
 return mix(vec3(1.), mix(vec3(.42, .40, .56), vec3(.80, .81, .88), day), lit*(1.-share.y));
}
vec3 disc(vec2 m, float aa) {
 float top = length(m+vec2(0, R*.5)), low = length(m-vec2(0, R*.5)), red = smoothstep(aa, -aa, m.x);
 red = mix(red, 1., smoothstep(aa, -aa, top-R*.5)*step(m.y, 0.));
 red = mix(red, 0., smoothstep(aa, -aa, low-R*.5)*step(0., m.y));
 red = mix(red, 0., smoothstep(aa, -aa, top-R*.15));
 red = mix(red, 1., smoothstep(aa, -aa, low-R*.15));
 vec3 b = mix(vec3(.205, .365, .690), mix(vec3(.17), vec3(.10), lit*share.y), mono), a = mix(vec3(.700, .205, .260), vec3(.86), mono);
 // In black and white A stays the lighter half: the resting side only moves towards grey.
 vec3 rest = mix(BLACK, vec3(.36), mono);
 float fully = mix(1., .75, mono);
 vec3 c = mix(mix(b, rest, lit*share.x*fully)*(1.+lit*share.y*kick*.1), mix(a, rest, lit*share.y*fully)*(1.+lit*share.x*kick*.1), red);
 // Flat and painted: a slow wash of light from top to bottom and a trace of brushwork.
 vec2 n = m/R;
 return c*(1.04-.17*(n.y*.8+n.x*.25))*(.955+.09*paint(n*vec2(2.2, 3.4)+4.));
}
vec3 northern(vec2 p) {
 vec2 at = vec2(p.x/size.x, 1.-p.y/horizon);
 vec3 light = mix(texture(aurora, at).rgb, texture(auroraNext, at).rgb, fade);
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
 return vec4(l.rgb/l.a*lift*(left?dimL():dimR()), l.a);
}
vec3 view(vec2 p, vec4 r, float aa) {
 if (r.a>.997) return r.rgb;
 vec2 uv = spot(p);
 float o = smoothstep(aa, -aa, length(p-vec2(cx, cy))-R);
 vec3 c = textureLod(sky, uv, 0.).rgb;
 if (o<.997) {
  // Without colour the aurora is only brightness, so it is turned down behind the headline.
  c += northern(p)*(1.-day)*(1.-.5*mono);
  float away = max(0., length(p-vec2(cx, cy))-R)/R;
  c += mix(RED*(1.-lit*share.y*.7), BLUE*(1.-lit*share.x*.7), smoothstep(-R, R, p.x-cx))*.085*exp(-away*3.2)*(1.-day);
 }
 // Far away: a breath of sky lies over it, thicker towards the horizon.
 if (o>0.)c = mix(c, mix(disc(p-vec2(cx, cy), aa), mix(vec3(.10, .21, .25), vec3(.95, .95, .94), day), .06+.42*smoothstep(horizon-R*.95, horizon, p.y)), o);
 float haze = exp(-(horizon-p.y)/(horizon*.055))*.8;
 c = mix(c+vec3(.05, .12, .13)*haze, mix(c, vec3(.985, .975, .955), haze*.7), day);
 return mix(c, r.rgb, r.a);
}
void main() {
 vec2 p = vec2(gl_FragCoord.x, size.y*scale-gl_FragCoord.y)/scale;
 float small = size.x<700.?.62:1., aa = .7/scale+.35;
 vec3 col;
 vec4 r = rock(p);
 bool left = p.x<cx;
 if (p.y<horizon)col = view(p, r, aa);
 else if (r.a>.997)col = r.rgb;
 else {
  // Painted water: a soft mirror of the scene. "w" is the place on the surface, flat and in perspective, so
  // everything that happens there stretches and shrinks with it.
  float deep = size.y-horizon, q = (p.y-horizon)/deep, far = 1./(q+.10), side = smoothstep(cx-R*.6, cx+R*.6, p.x);
  vec3 dim = mix(dimL(), dimR(), side);
  float dx = abs(p.x-cx)/(size.x*.5), on = mix(share.x, share.y, side), e = energy(left?1.-dx:dx)*on*lit;
  vec2 w = vec2((p.x-cx)*far*.0065/small, far*5.2);
  float waterTime = clock * .46;
  float roll = paint(w*vec2(.55, 1.)+vec2(waterTime*.05, -waterTime*.16)), fine = paint(w*vec2(1.5, 2.3)+vec2(-waterTime*.09, waterTime*.12)+roll*1.6);
  // Sound moves the surface: ripples spread from the yin-yang, and every kick sends a ring of its own.
  vec2 from = w-vec2(0., SOURCE);
  float r0 = length(from)+(roll-.5)*2.2, near = smoothstep(.015, .16, q), swell = .5+.5*sin(r0*.46-waterTime*1.1);
  float tone = r0*2.1-waterTime*3.2, slope = (cos(tone)*.68+cos(tone*2.37+roll*4.)*.32)*(.25+.75*swell*swell)*mix(.42, .12+.60*e, lit);
  for (int i = 0; i<16; i++) {
   float x = r0-rings[i];
   if (rings[i]>0. && abs(x)<3.2)slope += cos(x*1.9)*exp(-x*x*.55)*on*lit*(1.-smoothstep(8., 34., rings[i]));
  }
  slope *= near;
  // The moving surface bends the reflection.
  float push = (roll-.5)*(12.+110.*q)*small+slope*from.x/max(.01, length(from))*(10.+60.*q)*small;
  vec2 m = vec2(p.x+push, horizon-(p.y-horizon)*(.95+.25*q)-abs(fine-.5)*(5.+36.*q)+slope*(5.+34.*q)*small);
  m.y = clamp(m.y, 2., horizon-1.);
  float murk = sat(.12+q*.95-.22*slope);
  vec3 mirror = murk>.93?mix(vec3(.05, .09, .12), vec3(.80, .86, .91), day):view(m, rock(m), aa+2.+14.*q);
  vec3 deepc = mix(mix(vec3(.085, .12, .185), vec3(.035, .052, .088), sat(q*1.5)), mix(vec3(.86, .90, .93), vec3(.74, .81, .88), sat(q*1.5)), day);
  vec3 tint = mix(RED*.55+vec3(.10, .10, .14), BLUE*.6+vec3(.08, .12, .16), side)*dim;
  // By day the light on the water is already in the picture, so what the night adds as glow is only a glint.
  float glint = 1.-.72*day;
  col = mix(mirror*mix(.78, .96, day), deepc*mix(vec3(1.), dim, .5), murk);
  float path = smoothstep(R*1.1, R*.25, abs(p.x-cx+push*.5))*smoothstep(.50, .66, fine)*(1.-q*.45);
  vec3 still = mix(BLACK, vec3(.36), mono);
  col = mix(col, mix(mix(mix(RED, vec3(.80), mono), still, lit*share.y), mix(mix(BLUE, vec3(.12), mono), still, lit*share.x), smoothstep(-R*.25, R*.25, p.x-cx+push)), path*.62);
  // Wave faces turned to the light take its colour; the far side of each wave falls into shade.
  vec3 glow = mix(vec3(1., .25, .27), vec3(.30, .57, 1.), side);
  float face = max(0., slope), chop = (roll-.5)*.9+(fine-.5)*1.1;
  col *= 1.-mix(.45, .16, day)*sat(-slope);
  col += (glow*.40+mirror*.45)*dim*face*(.25+.75*face)*(.45+.55*smoothstep(-.25, .30, chop))*mix(1., 1.35, lit*on)*glint;
  // Glitter: small facets of the same surface that happen to face the light. They ride on the waves and go out behind them.
  float facet = textureLod(grain, (w*vec2(2.5, 3.9)+vec2(waterTime*.11, -waterTime*.35)+roll*.9)/24.*1.7, 0.).r+textureLod(grain, (w*vec2(3.3, 4.7)+vec2(-waterTime*.17, -waterTime*.22)+7.)/24.*1.7, 0.).r;
  float tilt = facet*.5+slope*.095+chop*.05, spark = smoothstep(.605, .675, tilt)*near, flash = smoothstep(.695, .775, tilt)*near;
  col += (mix(glow, mirror*2.2, .30)*dim*spark*mix(.40, .25+.80*e, lit)+mix(glow, vec3(1., .97, .95), .45)*dim*flash*mix(.50, .25+.75*e, lit))*glint;
  // Mist where sea meets land.
  col = mix(col, mix(mix(vec3(.40, .27, .33), vec3(.27, .37, .48), side)*.9, mix(vec3(.97, .93, .93), vec3(.93, .95, .98), side), day)*dim, exp(-q*26.)*.55);
  // The land comes down past the waterline near the viewer.
  col = mix(col, r.rgb, r.a);
 }
 // Lines lie on the land. The music bends them and lights them where its energy is.
 if (p.y<tall-2.) {
  float mine = left?share.x:share.y, X = abs(p.x-cx)/rise, U = abs(p.x-cx)/cx, e = energy(left?U:1.-U)*lit*mine;
  float bend = (sin(X*21.-clock*7.5)*.62+sin(X*47.-clock*14.)*.30*(.4+e)+sin(X*8.+clock*2.6)*.4)*rise*(.0016+.013*e*(.75+.5*kick));
  vec3 w = textureLod(lines, spot(p+vec2(0., bend)), 0.).rgb*mix(.7, 1., r.a);
  float run = pow(.5+.5*sin(X*5.5-clock*4.2), 2.), front = mod(clock, 9.)/5.5, ring = front<1.2?exp(-pow(U-front, 2.)/.014)*(1.-front*.45):0.;
  float power = mix(.46+.42*ring, mine*(.22+.95*e*(.65+.5*run)+.12*kick)+(1.-mine)*.06, lit);
  vec3 hot = left?vec3(1., .25, .29):vec3(.25, .60, 1.), pale = left?vec3(1., .64, .60):vec3(.64, .87, 1.);
  // At night the lines glow. By day they are drawn in the side's own colour, deeper where the music is.
  vec3 inked = left?vec3(.76, .16, .26):vec3(.13, .37, .74);
  col = mix(col+hot*w.g*power*.34, mix(col, inked, sat(w.g*power*.30)), day);
  col = mix(col, mix(mix(hot, pale, sat(.15+.6*e)), mix(inked, hot, sat(.6*e)), day), sat(w.r*power*1.35));
 }
 col += (fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))-.5)/255.;
 ink = vec4(col, 1.);
}`;

const TEXTURES = ["bands", "grain", "sky", "land", "lines", "aurora", "auroraNext"] as const;
const UNIFORMS = ["size", "scale", "horizon", "cx", "cy", "R", "rise", "tall", "clock", "lit", "kick", "share", "fade", "rings", "aurora", "auroraNext", "day", "mono"] as const;
// The moment shown before anything moves, and the steady level its lines rest at when motion is off.
const OPENING = 2.2, STILL_LEVEL = 60;
const MAX_SCALE = 1.25, MAX_PIXELS = 1_600_000;
const AURORA_WIDTH = 560, AURORA_STEP = 1 / 6;
const RING_SPEED = 7;
const GRAIN = 384, GRAIN_CELLS = 24;
// What to drop when the device can't keep up: canvas size, then frames a second at rest and with music.
const EFFORT = [[1, 20, 30], [.75, 20, 30], [.55, 12, 20], [.55, 0, 12]] as const;
// Too slow: this many screen refreshes in a row that average longer than this (milliseconds). A gap of UNSEEN or more
// means a covered window, which browsers refresh about once a second, and says nothing about speed.
const SLICE = 8, SLOW_RUN = 24, SLOW = 42, UNSEEN = 700;
// After this many quick runs in a row, try the next step up again; only this often, so it can't swing back and forth.
const QUICK = 24, QUICK_RUNS = 25, RETRIES = 2;

// Soft brush noise in three sizes, made to repeat without a seam.
function paintGrain() {
  const cells = GRAIN_CELLS * 4, grid = new Float32Array(cells * cells * 3), pixels = new Uint8Array(GRAIN * GRAIN);
  for (let i = 0; i < grid.length; i++) { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; grid[i] = v - Math.floor(v); }
  for (const [layer, weight] of [.55, .29, .16].entries()) {
    const count = GRAIN_CELLS << layer, size = GRAIN / count, from = layer * cells * cells;
    for (let y = 0; y < GRAIN; y++) {
      const row = Math.floor(y / size), fy = y / size - row, v = fy * fy * (3 - 2 * fy), next = (row + 1) % count;
      for (let x = 0; x < GRAIN; x++) {
        const column = Math.floor(x / size), fx = x / size - column, u = fx * fx * (3 - 2 * fx), right = (column + 1) % count;
        const top = grid[from + row * cells + column] * (1 - u) + grid[from + row * cells + right] * u;
        const low = grid[from + next * cells + column] * (1 - u) + grid[from + next * cells + right] * u;
        pixels[y * GRAIN + x] += 255 * weight * (top * (1 - v) + low * v);
      }
    }
  }
  return pixels;
}

export function createNightScene(canvas: HTMLCanvasElement, { audio, getLayout, onReady }: {
  audio: NightSceneAudio;
  /** null while the page has no size yet. ratio is device pixels per CSS pixel. */
  getLayout: () => (SceneLayout & { ratio: number }) | null;
  /** Called with the painting each time a new size is on screen, and with null if drawing stops working. */
  onReady: (scene: { layout: SceneLayout; paint: ScenePaint } | null) => void;
}): NightScene | null {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  // Some browsers still accept a software context with the caveat flag.
  // Decline it before compiling the shaders or painting the full-size textures.
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  if (debug && /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))) {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return null;
  }
  const programs: WebGLProgram[] = [], textures: WebGLTexture[] = [], targets = [gl.createFramebuffer(), gl.createFramebuffer()];
  // A lost context takes its textures and programs with it; the restored one gets a new engine.
  let lost = false;
  canvas.addEventListener("webglcontextlost", () => { lost = true; }, { once: true });
  const release = () => {
    if (lost) return;
    targets.forEach(target => gl.deleteFramebuffer(target));
    textures.forEach(texture => gl.deleteTexture(texture));
    programs.forEach(program => gl.deleteProgram(program));
  };
  // Only starts the work: browsers compile in the background until someone asks for the result (see ready).
  const background = gl.getExtension("KHR_parallel_shader_compile");
  const compile = (vertex: string, fragment: string) => {
    const program = gl.createProgram();
    programs.push(program);
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) continue;
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader); gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    return program;
  };
  const aurora = compile(VERTEX, AURORA), scene = compile(VERTEX, SCENE);
  // Asking for a result too early freezes the page until the graphics driver has finished, so first ask whether it has.
  const ready = () => !background || gl.isContextLost() || programs.every(program => gl.getProgramParameter(program, background.COMPLETION_STATUS_KHR));
  const places = <Name extends string>(program: WebGLProgram, names: readonly Name[]) =>
    Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)])) as Record<Name, WebGLUniformLocation | null>;
  const slot = (name: typeof TEXTURES[number]) => TEXTURES.indexOf(name);
  const select = (name: typeof TEXTURES[number]) => gl.activeTexture(gl.TEXTURE0 + slot(name));
  const smooth = (wrap: number) => {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  };
  const begin = () => {
    if (programs.some(program => !gl.getProgramParameter(program, gl.LINK_STATUS))) throw new Error("Decorative shader unavailable");
    for (const name of TEXTURES) {
      const texture = gl.createTexture(), wrap = name === "grain" ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      textures.push(texture);
      select(name); gl.bindTexture(gl.TEXTURE_2D, texture);
      smooth(wrap);
      gl.useProgram(scene); gl.uniform1i(gl.getUniformLocation(scene, name), slot(name));
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    select("bands"); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 64, 1, 0, gl.RG, gl.UNSIGNED_BYTE, bands);
    select("grain"); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, GRAIN, GRAIN, 0, gl.RED, gl.UNSIGNED_BYTE, paintGrain());
    return { scene: places(scene, UNIFORMS), aurora: places(aurora, ["size", "span", "clock"]) };
  };
  let at: ReturnType<typeof begin> | null = null;

  // Two numbers for each band: how loud it is, and that smoothed over its neighbours and the whole song.
  const bands = new Uint8Array(128), LEVEL = 255;
  const hear = (spectrum: Uint8Array | null) => {
    const loud = (u: number) => Math.min(1, (spectrum ? spectrum[Math.min(63, Math.max(0, Math.round(u * 63)))] : STILL_LEVEL) / LEVEL * 1.05);
    const all = (loud(.06) + loud(.25) + loud(.5) + loud(.75)) / 4;
    for (let i = 0; i < 64; i++) {
      const u = i / 63, near = (loud(u - .05) + loud(u - .02) + loud(u + .02) + loud(u + .05)) / 4;
      bands[i * 2] = loud(u) * LEVEL; bands[i * 2 + 1] = Math.min(1, (near * .74 + all * .34) / 1.1) * LEVEL;
    }
    select("bands"); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 1, gl.RG, gl.UNSIGNED_BYTE, bands);
  };

  let mode: NightSceneMode = "off", disposed = false;
  let layout: SceneLayout | null = null, key = "", auroraSize: [number, number] = [0, 0];
  let frame = 0, nap = 0, painting = 0, last = 0, clock = OPENING, drawn = "";
  // The aurora is drawn for two moments, a step apart: "from" holds the earlier one. NaN: neither is drawn yet.
  let from = 0, moment = Number.NaN;
  const kicks = new Array<number>(16).fill(0);
  const limited = ((navigator as Navigator & {deviceMemory?:number}).deviceMemory ?? 8) <= 4 || navigator.hardwareConcurrency <= 2;
  let fullScale = 1, effort = limited ? 1 : 0, seen = 0, slowFor = 0, refreshes = 0, quickRuns = 0, retries = RETRIES;
  const listening = () => audio.left + audio.right > .002;
  // At the last step there is no movement left at rest.
  const resting = () => mode === "still" || (EFFORT[effort][1] === 0 && !listening());

  const fit = () => {
    if (!layout || !at) return;
    const scale = fullScale * EFFORT[effort][0];
    canvas.width = Math.round(layout.width * scale); canvas.height = Math.round(layout.height * scale);
    gl.useProgram(scene); gl.uniform1f(at.scene.scale, scale);
  };
  const drawAurora = (into: number, time: number) => {
    if (!layout || !at) return;
    const { width, horizon } = layout;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[into]); gl.viewport(0, 0, ...auroraSize); gl.useProgram(aurora);
    gl.uniform2f(at.aurora.size, ...auroraSize);
    gl.uniform1f(at.aurora.span, width / Math.min(2.35 * horizon, width * 1.5));
    gl.uniform1f(at.aurora.clock, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  const draw = () => {
    if (!layout || !at || disposed || gl.isContextLost()) return;
    const moving = mode === "moving";
    const lit = listening() ? Math.min(1, audio.left + audio.right) : 0;
    const blue = lit ? audio.right / (audio.left + audio.right) : 0, kick = moving ? lit * audio.kick : 0;
    if (lit) hear(moving ? audio.spectrum : null);
    if (!(clock >= moment && clock < moment + 2 * AURORA_STEP)) { moment = clock; drawAurora(from, moment); drawAurora(1 - from, moment + AURORA_STEP); }
    else if (clock >= moment + AURORA_STEP) { moment += AURORA_STEP; from = 1 - from; drawAurora(1 - from, moment + AURORA_STEP); }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(scene);
    gl.uniform1i(at.scene.aurora, slot(from ? "auroraNext" : "aurora")); gl.uniform1i(at.scene.auroraNext, slot(from ? "aurora" : "auroraNext"));
    gl.uniform1f(at.scene.fade, (clock - moment) / AURORA_STEP);
    gl.uniform1f(at.scene.clock, clock); gl.uniform1f(at.scene.lit, lit); gl.uniform1f(at.scene.kick, kick); gl.uniform2f(at.scene.share, 1 - blue, blue);
    // Consume each bass attack once. Use the audio frame timestamp so slow draws cannot drag the beat.
    if (!moving || !lit) kicks.fill(0);
    if (moving && lit && audio.kickAt && audio.kickAt !== kicks[0]) {
      kicks.pop();
      kicks.unshift(audio.kickAt);
    }
    const now = performance.now();
    // The foreground sits ~25 units from SOURCE. Keep the original light and falloff
    // through that entire distance, independent of the slower speed.
    gl.uniform1fv(at.scene.rings, kicks.map(start => {
      const radius = (now - start) * .001 * RING_SPEED + .5;
      return start && radius < 34 ? radius : 0;
    }));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    drawn = `${lit.toFixed(3)} ${blue.toFixed(3)}`;
  };

  const schedule = () => {
    cancelAnimationFrame(frame); clearTimeout(nap); frame = 0; nap = 0;
    if (disposed || mode === "off" || !layout) return;
    // With nothing moving there is nothing to draw until a sound starts, so only look for one a few times a second.
    if (resting() && !listening() && drawn.startsWith("0.000")) { seen = 0; nap = window.setTimeout(schedule, 200); }
    else frame = requestAnimationFrame(tick);
  };
  // Step down when the screen keeps refreshing late.
  const watch = (now: number) => {
    const late = seen ? now - seen : 0;
    seen = now;
    if (late >= UNSEEN) { slowFor = 0; refreshes = 0; }
    if (!late || late >= UNSEEN) return;
    slowFor += late; refreshes++;
    if (refreshes < SLOW_RUN) return;
    const average = slowFor / refreshes;
    quickRuns = average < QUICK ? quickRuns + 1 : 0;
    if (average > SLOW && effort < EFFORT.length - 1) { effort++; fit(); drawn = ""; }
    else if (quickRuns >= QUICK_RUNS && effort && retries) { effort--; retries--; quickRuns = 0; fit(); drawn = ""; }
    slowFor = 0; refreshes = 0;
  };
  const tick = (now: number) => {
    watch(now);
    if (now - last >= 1000 / (EFFORT[effort][listening() ? 2 : 1] || 12) - 4) {
      const still = resting();
      if (!still) clock += Math.min(now - last, 100) / 1000;
      last = now;
      const lit = listening() ? Math.min(1, audio.left + audio.right) : 0;
      if (!still || drawn !== `${lit.toFixed(3)} ${(lit ? audio.right / (audio.left + audio.right) : 0).toFixed(3)}`) draw();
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
    textures.splice(TEXTURES.length).forEach(texture => gl.deleteTexture(texture));
    const { ratio, ...size } = next;
    const scale = Math.min(ratio, MAX_SCALE, Math.sqrt((limited ? 900_000 : MAX_PIXELS) / (size.width * size.height)));
    const steps = paintNightScene(size, scale);
    // The paintings go to the graphics chip one at a time, in textures of their own until all three are there.
    const PAINTINGS = ["sky", "land", "lines"] as const, sent: WebGLTexture[] = [];
    const send = (paint: ScenePaint) => {
      at ??= begin();
      const texture = gl.createTexture(), name = PAINTINGS[sent.length];
      sent.push(texture); textures.push(texture);
      gl.activeTexture(gl.TEXTURE0 + TEXTURES.length); gl.bindTexture(gl.TEXTURE_2D, texture);
      smooth(gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paint[name]);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    };
    const show = (paint: ScenePaint) => {
      at ??= begin();
      layout = size; fullScale = scale; moment = Number.NaN;
      auroraSize = [Math.min(AURORA_WIDTH, Math.round(size.width * .62)), 0];
      auroraSize[1] = Math.max(1, Math.round(size.horizon * auroraSize[0] / size.width));
      for (const [i, name] of (["aurora", "auroraNext"] as const).entries()) {
        select(name); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB10_A2, ...auroraSize, 0, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets[i]);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures[slot(name)], 0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (const [i, name] of PAINTINGS.entries()) {
        select(name); gl.bindTexture(gl.TEXTURE_2D, sent[i]);
        gl.deleteTexture(textures[slot(name)]); textures[slot(name)] = sent[i];
      }
      textures.length = TEXTURES.length;
      gl.useProgram(scene);
      gl.uniform2f(at.scene.size, size.width, size.height); gl.uniform1f(at.scene.horizon, size.horizon);
      gl.uniform1f(at.scene.cx, size.cx); gl.uniform1f(at.scene.cy, size.cy); gl.uniform1f(at.scene.R, size.radius);
      gl.uniform1f(at.scene.rise, size.rise); gl.uniform1f(at.scene.tall, paint.tall);
      gl.uniform1f(at.scene.day, size.look === 1 ? 1 : 0); gl.uniform1f(at.scene.mono, size.look === 2 ? 1 : 0);
      fit(); draw(); seen = 0; schedule();
      onReady({ layout: size, paint });
    };
    // Each turn paints for a few milliseconds, sends one picture or waits for the shaders.
    let paint: ScenePaint | null = null;
    const work = () => {
      if (disposed || gl.isContextLost()) return;
      try {
        const start = performance.now();
        while (!paint && performance.now() - start < SLICE) { const step = steps.next(); if (step.done) paint = step.value; }
        if (paint && ready()) {
          if (sent.length === PAINTINGS.length) { show(paint); return; }
          send(paint);
        }
        painting = window.setTimeout(work, paint && !ready() ? 30 : 0);
      } catch { onReady(null); }
    };
    work();
  };

  return {
    setMode: value => { mode = value; last = performance.now(); seen = 0; drawn = ""; if (value !== "off") draw(); schedule(); },
    relayout,
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frame); clearTimeout(nap); clearTimeout(painting);
      release();
    },
  };
}
