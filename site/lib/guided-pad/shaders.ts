/**
 * The well in Guided tuning, drawn on the graphics card: clear water in a tiled bowl, a wreath of porcelain roses around it, and a ball of light in the water.
 * These are only the programs. guided-pad/well.ts runs them, and guided-pad/wreath.ts models the roses.
 */
import { EDGE, RIM, TALL } from "./size";

/** The width of the bowl's carved band and how far the wreath's picture reaches, as shares of half the pad. */
export const BAND = .085, SPAN = .86;
/** How many light rays are followed through the water in each direction. */
export const RAYS = 120;
const WAVES = `const float KS[8] = float[8](9., 12., 15.7, 20.3, 25.1, 31.4, 38.2, 46.), AS[8] = float[8](.026, .024, .022, .02, .018, .016, .0125, .01), WAY[8] = float[8](.3, 2.5, 1.2, 3.6, 5.1, .75, 4.4, 2.05);
vec2 swell(vec2 p) { vec2 g = vec2(0.); for (int i = 0; i < 8; i++) { vec2 d = vec2(cos(WAY[i]), sin(WAY[i]));
    g += d * cos(dot(p + .03 * vec2(sin(p.y * 9.), sin(p.x * 8.)), d) * KS[i] + time * sqrt(KS[i]) * (i == 1 || i == 3 ? -.42 : .5) + float(i) * 1.7) * AS[i];
    } return g; }`;
export const POOL = `#version 300 es
precision highp float;
uniform vec2 res, at, eye; uniform float orb, calm, hung, zoom, light, plain, time; uniform vec3 bg, hue;
uniform sampler2D water, dust, bowl, form, rays; out vec4 o;
const float R = ${EDGE}, TAU = 6.2831853;
// A slow swell that never quite leaves, so the ball's reflection shimmers even when the water has calmed.
${WAVES}
vec3 D(vec2 p, float lod) { vec3 d = pow(textureLod(dust, p * zoom * vec2(1., 1. / ${TALL}) * .5 + .5, lod).rgb, vec3(2.2)) * 5.8;
  float v = max(d.r, max(d.g, d.b)); return d * (1. - exp(-v * 1.3)) / max(v, .0001) * .62; }
float H(vec2 p) { return texture(water, p / (2. * R) + .5).r; }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
void main() {
  vec2 p = (gl_FragCoord.xy / res * 2. - 1.) * vec2(1., ${TALL}) / zoom; float px = 2. / res.x / zoom, r = length(p), e = length(p - at);
  vec2 out_ = p / max(r, .0001);
  bool gray = plain > .5; vec2 uv = p / ${SPAN} * .5 + .5, side = abs(gl_FragCoord.xy / res * 2. - 1.); vec2 o1 = vec2(px * .5 / ${SPAN} * .36, 0.);
  vec4 ring = (texture(bowl, uv + o1) + texture(bowl, uv - o1) + texture(bowl, uv + o1.yx) + texture(bowl, uv - o1.yx)) * .25, nn = texture(form, uv);
  ring.rgb /= max(ring.a, .001); ring.rgb *= ring.rgb;
  float inPage = 1. - smoothstep(.84, .985, max(side.x, side.y));
  vec3 col = bg * (1. - inPage * (light > .5 ? .26 : .5) * exp(-pow(max(length(p - vec2(.02, -.04)) - R - ${BAND} + .02, 0.) / .06, 1.3))) * (1. - inPage * (light > .5 ? .5 : .6) * (1. - nn.b));
  if (r < R + px) {
    // The water: always deep and dark, so the light and its color read the same in every theme.
    float s = .0085; float hl = H(p - vec2(s, 0.)), hr = H(p + vec2(s, 0.)), hd = H(p - vec2(0., s)), hu = H(p + vec2(0., s)), h0 = H(p);
    float shore = 1. - smoothstep(R - .045, R - .012, r); vec2 g = vec2(hr - hl, hu - hd) * 3.1 * shore; g = g / (1. + 3.4 * length(g)) + swell(p);
    vec3 n = normalize(vec3(-g, 1.)), V = normalize(vec3(0., -.42, 1.));
    float deep = sqrt(max(1. - r * r / (R * R), 0.)), dl = length(p - at + g * (.05 + .16 * deep));
    vec2 warp = p + .02 * vec2(sin(p.y * 13. + time), cos(p.x * 11. - time * .8)), rip = vec2(0.);
    for (float i = 0.; i < 5.; i++) { float a = i * 2.4 + 1.1, k = 34. + 13. * i; vec2 d = vec2(cos(a), sin(a));
      rip += d * cos(dot(warp, d) * k + time * (1.7 + .4 * i) + i) * .015; } vec2 slope = g + rip * (.35 + .65 * shore);
    // Looking in: the line of sight bends at the surface, then runs down to a tiled wall or the floor.
    const float FLOOR = .95, SPAN = .8, HANG_ = .46; float HANG = HANG_ + hung; vec2 go = p - eye - (g + rip * .55) * .66;
    float A = max(dot(go, go), .00001), B = dot(p, go), z = (-B + sqrt(max(B * B - A * (dot(p, p) - R * R), 0.))) / A; bool low = z > FLOOR; z = min(z, FLOOR);
    vec2 q = p + go * z; float dn = z / FLOOR, rr = length(q) / R, bendIn = 1. - smoothstep(0., .45, low ? 1. - rr : (1. - dn) * 1.3);
    vec3 P = vec3(q, -z * SPAN), N_ = normalize(mix(low ? vec3(0., 0., 1.) : vec3(-q / R, 0.), vec3(-q / max(length(q), .001) * .7, .7), bendIn));
    vec3 kinds[6] = vec3[6](vec3(.030, .125, .270), vec3(.012, .062, .185), vec3(.055, .200, .330), vec3(.115, .290, .400), vec3(.018, .090, .235), vec3(.210, .385, .460));
    vec3 tile, deepT = gray ? vec3(.1) : vec3(.018, .088, .215), paleT = gray ? vec3(.36) : vec3(.18, .36, .455);
    // One set of square glazed tiles: laid round the wall in rings, and as a plain grid on the floor inside a border.
    float edge_ = 1. - length(q) / R; vec2 t2, aa, border = vec2(0.);
    if (low) { t2 = q / .117 + .5; aa = vec2(px * (1. + FLOOR) / .117); if (edge_ < .1) { t2 = vec2(atan(q.x, q.y) / TAU * 32., edge_ / .1);
        aa = px * (1. + FLOOR) * vec2(1. / .103, 1. / .0525); border = vec2(1.); } }
    else { t2 = vec2(atan(q.x, q.y) / TAU * 32., z / .1357); aa = px * vec2((1. + z) / .103, (1. + z) * (1. + z) / .08); }
    vec2 f = fract(t2), id = floor(t2) + (low ? vec2(70., 90.) + border * 40. : vec2(0.)), m = min(f, 1. - f);
    float joint = max(1. - smoothstep(.02, .07 + aa.x, m.x), 1. - smoothstep(.02, .07 + aa.y, m.y)), one = hash(id + 40.), two = hash(id.yx + 11.);
    int kind = border.x > .5 ? 1 : int(min(one * 6., low ? 4. : 5.));
    tile = gray ? deepT * mix(.9, 2., one) : kinds[kind] * mix(.85, 1.25, two); if (low) tile = mix(tile, gray ? vec3(.12) : vec3(.035, .13, .26), .45);
    tile *= (1. - .4 * joint) * (1. + .2 * smoothstep(.3, .08, m.y) * step(f.y, .5) * (1. - joint));
    tile *= .88 + .24 * noise(q * 17. + vec2(P.z * 3., 0.));
    // Light from the window above, focused by the waves, and colored light from the ball hanging part of the way down.
    vec2 hang = at + (at - eye) * HANG; vec3 L = vec3(hang, -HANG * SPAN) - P; float dd = dot(L, L), near = max(dot(N_, normalize(L)), 0.);
    float day = (light > .5 ? .41 : .36) * (low ? .95 : .62 + .5 * dot(N_.xy, vec2(-.5, .62))) * mix(1.15, .8, dn) * (1. - .3 * bendIn * bendIn);
    vec2 under_ = q - hang - vec2(.07, -.1); day *= 1. - .5 * exp(-dot(under_, under_) / .012) * dn;
    vec2 rayAt = q * mix(.45, 1., dn) / (2.5 * R) + .5, split = vec2(.0016, -.0012) * dn; float fog = 1.7 - .8 * dn;
    vec3 ca3 = vec3(textureLod(rays, rayAt + split, fog).r, textureLod(rays, rayAt, fog).r, textureLod(rays, rayAt - split, fog).r) * 5. - 1.;
    ca3 = ca3 / (1. + .22 * max(ca3, 0.)); if (gray) ca3 = ca3.ggg; float ca = ca3.g;
    float path = z * SPAN; vec3 sink = exp(-path * (gray ? vec3(.7) : vec3(2.3, .74, .2))), water_ = gray ? vec3(.006) : vec3(.0012, .0155, .046);
    // Tiles show the ball's own color, not a mix with theirs.
    vec3 pure = vec3(dot(tile, vec3(.3, .4, .3)) * 1.25 + .012) * exp(-path * .8);
    vec3 w = tile * sink * day * max(1. + ca3 * mix(.35, .95, dn), .42) * 2.05 + water_ * (1. - exp(-path * 2.4)) * (1. + .22 * ca) + mix(tile * sink, pure, .85) * hue * min(near * .085 / (dd + .015), 1.3) * (.85 + .4 * clamp(ca, -.6, 2.));
    w *= mix(.35, 1., smoothstep(R, R - .13, length(p - vec2(.028, -.034))));
    w *= 1. - .7 * exp(-e * e / (orb * orb * 3.2));
    // Dust below the surface: bent by the ripples, softened by the water above it.
    vec2 lens = g * (.02 + .03 * deep); vec2 bent = p - lens * 1.7 * min(1., .009 / max(length(lens) * 1.7, .00001));
    vec3 fine = D(bent, 0.), soft = D(bent, 2.) + D(bent + vec2(.006, .004), 3.) + D(bent - vec2(.005, .006), 3.);
    vec3 c = w + hue * (.05 * exp(-dl * dl / .006) + .02 * exp(-dl / .1)) ;
    float ember = exp(-dl * dl / .0011), halo = exp(-dl * dl / .0075);
    c += hue * (halo * .1 + ember * .2) + mix(hue, vec3(1.), .2) * exp(-dl * dl / .00022) * .1;
    // The ball: a loose glow inside its dust while it moves, a small dense bead once it rests.
    vec2 o_ = (mix(p, bent, .4) - at) / orb;
    float far_ = length(o_), soft_ = mix(.55, px * 1.3 / orb, calm), solid = (1. - smoothstep(1. - soft_, 1. + px / orb, far_)) * mix(.8, 1., calm);
    c += fine * mix(1.75, .25, solid) + soft * mix(.2, .04, solid);
    // The surface itself. It mirrors the bright rim close to the edge, and the dust's own light on the ripples around it.
    c *= clamp(1. + 1.9 * dot(slope, vec2(.5, -.62)), .65, 1.5); { vec2 tip_ = slope - vec2(.085, -.105);
      c += (gray ? vec3(.9) : vec3(.62, .84, 1.)) * .075 * exp(-dot(tip_, tip_) / .00042) * shore; }
    float close_ = exp(-(R - r) / .02); c = c * (1. - .4 * close_) + (gray ? vec3(.05) : vec3(.035, .05, .07)) * close_ * (.6 + .6 * dot(out_, vec2(.5, -.62)));
    vec2 own = slope - (p - at) * .55; c += mix(hue, vec3(1.), .2) * exp(-dot(own, own) / .00007) * exp(-e / .1) * .45 * smoothstep(orb, orb + .06, e);
    c = 1. - exp(-c * 1.6); c *= 1. - .62 * calm * exp(-pow(max(far_ - 1., 0.) / .95, 2.)); { vec3 bn = vec3(o_, sqrt(max(1. - far_ * far_, 0.)));
      float lit_ = max(dot(bn, normalize(vec3(-.45, .56, .7))), 0.), rimmed = pow(1. - bn.z, 2.5);
      vec3 body = mix(hue, vec3(1.), .42 * smoothstep(.5, .15, dot(hue, vec3(.21, .72, .07)))) * (.58 + .62 * lit_ + .16 * rimmed) + mix(hue, vec3(1.), .75) * pow(lit_, 26.) * .5;
      c = mix(c, min(body * clamp(1. + .5 * dot(slope, vec2(.5, -.62)) + .06 * clamp(ca, -1., 2.), .85, 1.2), vec3(1.)), solid); } c *= mix(.4, 1., nn.b);
    col = mix(c, col, smoothstep(R - px, R + px, r));
  }
  // The dust lights the carving as it passes, and the water throws a little moving light up onto it.
  if (ring.a > .003) { vec3 n = vec3(nn.xy * 2. - 1., 0.); n.z = sqrt(max(1. - dot(n, n), .02)); vec3 to = vec3(at - p, .075);
    float d2 = dot(to, to), lam = max(dot(n, normalize(to)), 0.) * nn.b; vec3 stuff = ring.rgb * .7 + .05 + .3 * nn.a;
    ring.rgb += stuff * hue * lam * .028 / (d2 + .012);
    float lap = max(texture(rays, (p - out_ * .1) / (2.5 * R) + .5).r * 5. - .9, 0.) * smoothstep(.15, .0, r - R) * max(dot(n.xy, -out_) + .35, 0.) * nn.b;
    ring.rgb += stuff * (gray ? vec3(.8) : vec3(.55, .78, 1.)) * min(lap, 1.2) * (light > .5 ? .09 : .13); col = mix(col, ring.rgb, ring.a); }
  col = clamp(col, 0., 1.); o = vec4(mix(col * 12.92, 1.055 * pow(col, vec3(1. / 2.4)) - .055, step(.0031308, col)), 1.);
}`;
export const RAYV = `#version 300 es
precision highp float; const float TAU = 6.2831853, R = ${EDGE}; uniform sampler2D water; uniform float time; out float lit;
${WAVES}
float H(vec2 p) { return textureLod(water, p / (2. * R) + .5, 0.).r; }
vec2 lean(vec2 p) { float s = .013;
  vec2 k = vec2(H(p + vec2(s, 0.)) - H(p - vec2(s, 0.)), H(p + vec2(0., s)) - H(p - vec2(0., s))) * 3.1 * (1. - smoothstep(R - .045, R - .012, length(p)));
  return swell(p) + .05 * k / (1. + 3.4 * length(k)); }
void main() { const int N = ${RAYS}; int cell = gl_VertexID / 6, c = gl_VertexID % 6;
  ivec2 at = ivec2(cell % N, cell / N) + ivec2(c == 1 || c == 2 || c == 4 ? 1 : 0, c == 2 || c == 4 || c == 5 ? 1 : 0);
  vec2 p = (vec2(at) / float(N) * 2. - 1.) * R * 1.3; const float K = .72, e = .009;
  vec2 g = lean(p), gx = (lean(p + vec2(e, 0.)) - g) / e * K, gy = (lean(p + vec2(0., e)) - g) / e * K;
  float area = abs((1. + gx.x) * (1. + gy.y) - gx.y * gy.x); lit = 1. / max(area, .2); gl_Position = vec4((p + g * K) / (R * 1.25), 0., 1.); }`;
export const RAYF = `#version 300 es
precision highp float; in float lit; out vec4 o; void main() { o = vec4(vec3(lit * .2), 1.); }`;
const HEAD = `#version 300 es
precision highp float; const float R = ${EDGE}, RIM = ${RIM}, BAND = ${BAND}, MID = BAND + .064, RC = R + MID, E = ${SPAN}, PI = 3.14159265, TAU = 6.2831853;
uniform float size;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
`;
const FAR = .93, SKIES = 32;
/** The sun's direction, and 32 directions spread over the sky. */
export const SUN = [-.52, .62, .68].map((v, _, a) => v / Math.hypot(...a));
export const sky = Array.from({ length: SKIES }, (_, i) => {
  const z = .1 + .88 * (i + .5) / SKIES, a = i * 2.39996, r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z];
});
const AIM = `vec3 aim(vec3 P, vec3 d) { vec3 u = normalize(vec3(d.z, 0., -d.x)), v = cross(d, u); return vec3(dot(P, u), dot(P, v), -dot(P, d)) / ${FAR}; }`;
export const SHADEV = `#version 300 es
precision highp float; layout(location=0) in vec3 a; uniform vec3 from; ${AIM} void main() { gl_Position = vec4(aim(a, from), 1.); }`;
export const SHADEF = `#version 300 es
precision mediump float; void main() {}`;
/** How much of the sun and of the sky a point can see past the leaves, canes and petals. */
const SEEN = `precision highp sampler2DShadow; uniform sampler2DShadow sunMap, skyA, skyB; uniform vec3 skies[${SKIES}];
const vec3 SUN = vec3(${SUN.map(v => v.toFixed(5))}); ${AIM}
float sunAt(vec3 P, float wide, float spin, int many) { vec3 q = aim(P, SUN) * .5 + .5; float s = 0.;
  for (int i = 0; i < many; i++) { float r = sqrt((float(i) + .5) / float(many)) * wide / ${2 * FAR}, a = float(i) * 2.39996 + spin;
    s += texture(sunMap, vec3(q.xy + r * vec2(cos(a), sin(a)), q.z - .0006)); } return s / float(many); }
/** Light from the whole sky: brightest toward the upper left. The last number is plain openness, for contact shadows. */
vec2 skyAt(vec3 P, vec3 n) { float s = 0., t = 0., o = 0., w = 0.; for (int i = 0; i < ${SKIES}; i++) { vec3 d = skies[i]; float c = dot(n, d);
    if (c <= 0.) continue; vec3 q = aim(P, d) * .5 + .5; int k = i % 16; vec2 uv = (q.xy + vec2(k % 4, k / 4)) * .25;
    float v = i < 16 ? texture(skyA, vec3(uv, q.z - .0012)) : texture(skyB, vec3(uv, q.z - .0012)), b = .55 + .75 * max(dot(d, normalize(vec3(-.5, .6, .5))), 0.);
    s += c * v * b; o += c * v; w += c; } return vec2(s * 2. / ${SKIES}., o / max(w, .001)); }
`;
export const WREATHV = `#version 300 es
precision highp float; layout(location=0) in vec3 a; layout(location=1) in vec3 b; layout(location=2) in vec4 c; out vec3 P, N; out vec4 S; void main() { P = a;
  N = b; S = c; gl_Position = vec4(a.xy / ${SPAN}, -a.z * 3., 1.); }`;
export const WREATHF = HEAD + SEEN + `in vec3 P, N; in vec4 S; uniform float light, gray, white; layout(location=0) out vec4 o; layout(location=1) out vec4 n2;
float fine(vec2 p) { return noise(p) * .55 + noise(p * 2.1 + 7.) * .3 + noise(p * 4.3 + 3.) * .15; }
vec3 raise(vec3 n, float h) { vec3 x = dFdx(P), y = dFdy(P), a = cross(y, n), b = cross(n, x); float d = dot(x, a);
  return normalize(abs(d) * n - sign(d) * (dFdx(h) * a + dFdy(h) * b)); }
void main() {
  int kind = int(S.x + .5); vec3 n = normalize(N), stuff, thru = vec3(0.); if (n.z < 0.) n = -n;
  float wax = .05, tight = 12., sheen = 0., spot = noise(P.xy * 38. + 5.);
  if (kind == 1) { // Bark: long cracks, a woody brown that turns to young green toward the tip, moss where it faces up.
    float around_ = S.z * TAU, ends = S.y * 95.; vec2 q = vec2(cos(around_), sin(around_)) * 3.4;
    float grain = noise(vec2(q.x * 1.5 + ends * .05, q.y * 1.5 + 9. + ends * .035)) * .6 + noise(vec2(q.x * 3.1 - ends * .06, q.y * 3.1 + ends * .08)) * .4, crack = smoothstep(.36, .56, grain), young = smoothstep(.72, 1.02, S.w + .2 * (spot - .5));
    n = raise(n, (.0019 * crack + .0005 * noise(P.xy * 260.)) * (1. - .8 * young));
    vec3 wood = mix(vec3(.013, .0055, .0028), mix(vec3(.066, .029, .013), vec3(.115, .055, .026), fine(P.xy * 60.)), crack), moss = mix(vec3(.018, .034, .007), vec3(.045, .07, .014), grain);
    wood = mix(wood, moss, .5 * smoothstep(.56, .8, noise(P.xy * 21.) * .7 + .3 * grain) * smoothstep(.2, .9, n.z));
    stuff = mix(wood, mix(vec3(.02, .055, .01), vec3(.055, .1, .02), grain) + vec3(.03, .0, .0) * smoothstep(.5, .8, spot), young); wax = mix(.05, .12, young);
    tight = mix(7., 26., young); }
  else if (kind == 2) { stuff = mix(vec3(.06, .025, .013), vec3(.15, .045, .022), S.y); stuff = mix(stuff, vec3(.26, .15, .08), smoothstep(.65, 1., S.y));
    wax = .2; tight = 24.; }
  else if (kind == 3) { stuff = mix(vec3(.02, .075, .012), vec3(.06, .06, .018), spot * .8); wax = .12; tight = 20.; }
  else if (kind == 4) { // Leaf: a pale middle rib with side veins that sink into a glossy blade.
    float u = abs(S.y), l = S.z, rib = exp(-pow(u / (.05 + .04 * (1. - l)), 2.)), side = abs(fract(l * 7. - u * 1.5 + .1) - .5) * 2., vein = smoothstep(.72, 1., side) * (1. - u * .7) * smoothstep(.02, .2, u);
    n = raise(n, -.0011 * vein - .0012 * rib + .0005 * noise(P.xy * 420.) + .0007 * (1. - side) * (1. - u));
    stuff = mix(vec3(.004, .036, .004), vec3(.02, .112, .008), .25 + .6 * S.w + .3 * (spot - .5));
    stuff = mix(stuff, vec3(.07, .19, .03), .5 * rib + .24 * vein);
    stuff = mix(stuff, vec3(.1, .04, .012), .25 * smoothstep(.72, 1., u) * smoothstep(.45, .9, S.w)); thru = vec3(.07, .28, .01) * (1. - .5 * rib); wax = .13;
    tight = 30.; }
  else { // Petal: velvet, darkest at its base, with faint veins and a lighter rolled edge.
    float t = fract(S.w), id = floor(S.w), u = S.y, v = S.z, one = hash(vec2(id, 4.)), edge_ = smoothstep(.86, 1., max(v, abs(u) * .96)), veins = noise(vec2(u * 17. + id, v * 3.));
    n = raise(n, .0007 * veins * v);
    stuff = mix(vec3(.045, .0004, .002), mix(vec3(.2, .0016, .007), vec3(.27, .003, .011), one), smoothstep(.05, .9, v)) * (.84 + .22 * veins) * mix(.8, 1., t);
    stuff += vec3(.07, .004, .008) * edge_; thru = vec3(.3, .003, .008); wax = .022; tight = 9.; sheen = .1; }
  if (gray > .5) { float g = kind == 5 ? .2 + .5 * smoothstep(0., 1., S.z) : dot(stuff, vec3(.4, .8, .2)) * 1.7 + .045; stuff = vec3(g);
    thru = vec3(dot(thru, vec3(.3, .5, .2)) * .8); }
  // Porcelain: one white glaze over every piece. Only light, shadow and a soft gloss tell petals, leaves and vines apart.
  if (white > 0.) { vec3 m = normalize(N); if (m.z < 0.) m = -m; n = normalize(mix(m, n, kind == 1 ? .3 : .6));
    float deep = kind == 5 ? mix(.66, 1.06, smoothstep(.05, .95, S.z)) : kind == 4 ? .86 + .1 * S.w : .8; stuff = vec3(.95, .975, 1.) * white * deep;
    if (gray > .5) stuff = vec3(white * deep); thru = stuff * .12; wax = .24; tight = 60.; sheen = 0.; }
  float spin = hash(gl_FragCoord.xy) * TAU, facing = dot(n, SUN), sun_ = sunAt(P + n * .0016, .0042, spin, 14); vec2 up = skyAt(P + n * .0022, n);
  vec3 warm = gray > .5 ? vec3(1.) : vec3(1.12, 1.02, .88), cool = gray > .5 ? vec3(1.) : vec3(.86, .95, 1.1);
  // Light that reaches a fold has bounced off the same color on the way, so folds go deep in color instead of gray.
  vec3 near = white > 0. ? stuff * .7 : min(stuff * 1.5, vec3(.85)), open = up.y / (1. - near * (1. - up.y)); float key_ = max(facing, 0.) * sun_;
  vec3 c = stuff * (warm * key_ * 2.5 + cool * (light > .5 ? .95 : .62) * up.x * mix(vec3(1.), open / max(up.y, .02), .6) + (light > .5 ? .05 : .025) * up.y);
  if (thru.g + thru.r > 0.) c += thru * warm * max(-facing, 0.) * sunAt(P - n * .002, .004, spin, 8) * .75;
  vec3 half_ = normalize(SUN + vec3(0., 0., 1.)); float gleam = pow(max(dot(n, half_), 0.), tight) * sun_ * step(0., facing), glance = pow(1. - n.z, 3.);
  c += warm * wax * (gleam * 1.5 + .55 * up.x * pow(max(dot(reflect(vec3(0., 0., -1.), n), normalize(vec3(-.4, .6, .6))), 0.), 3.)) + mix(stuff, vec3(dot(stuff, vec3(.6))), .3) * sheen * glance * (up.x * 3. + key_ * 2.);
  c = c / (1. + max(c - .72, 0.) * .8); o = vec4(sqrt(clamp(c, 0., 1.)), 1.); n2 = vec4(n.xy * .5 + .5, .25 + .75 * up.y, .1);
}`;
export const FORM = HEAD + `out vec4 o; vec3 best = vec3(-.04, 0., 0.);
void top(float h, float m, float t) { if (h > best.x) best = vec3(h, m, t); }
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; q = abs(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); return max(q.x, q.y); }
/** The Greek key, cut into the bowl's inner rim. */
float key(float a, float v) { vec2 q = vec2(fract(a * 46.) * 5., .15 + v * 3.7); float d = 9.;
  for (int k = 0; k < 2; k++) { d = min(d, seg(q, vec2(0., 0.), vec2(0., 3.4))); d = min(d, seg(q, vec2(0., 3.4), vec2(3.6, 3.4)));
    d = min(d, seg(q, vec2(3.6, 3.4), vec2(3.6, 1.15))); d = min(d, seg(q, vec2(3.6, 1.15), vec2(1.5, 1.15)));
    d = min(d, seg(q, vec2(1.5, 1.15), vec2(1.5, 2.2))); q.x -= 5.; } return smoothstep(.46, .3, min(d, abs(q.y))); }
void main() {
  vec2 p = (gl_FragCoord.xy / size * 2. - 1.) * E; float r = length(p), x = r - R, A = atan(p.x, p.y); if (A < 0.) A += TAU;
  if (x > -.09 && x < RIM + .1) {
    // The bowl's own rim: it slopes down to the water between two beads, with the key cut into the slope.
    if (x > .004 && x < BAND - .003) { float v = (x - .0175) / .0545, cutin = v > -.06 && v < 1.06 ? key(A / TAU, v) : 0.;
      top(mix(-.036, .004, smoothstep(0., 1., x / BAND)) - .0065 * cutin, 1., cutin); }
    float d = abs(x - .0065) / .0078; if (d < 1.) top(-.03 + .0078 * sqrt(1. - d * d), 6., 0.); d = abs(x - BAND + .0075) / .0078;
    if (d < 1.) top(.001 + .0078 * sqrt(1. - d * d), 6., 0.);
  }
  float v = clamp((best.x + .1) / .3, 0., .999) * 255.; o = vec4(floor(v) / 255., fract(v), best.y / 8., best.z);
}`;
export const LIT = HEAD + SEEN + `uniform sampler2D high; uniform float light, gray; layout(location=0) out vec4 o; layout(location=1) out vec4 n2;
vec4 at_(vec2 p) { return texelFetch(high, clamp(ivec2((p / E * .5 + .5) * size), ivec2(0), ivec2(int(size) - 1)), 0); }
float ht(vec2 p) { vec4 t = at_(p); return (t.r * 255. + t.g) / 255. * .3 - .1; }
float least(float a, float b) { return a * b < 0. ? .5 * (a + b) : abs(a) < abs(b) ? a : b; }
vec3 room(vec3 d) { float sky = smoothstep(-.7, .9, dot(d, normalize(vec3(-.5, .62, .35))));
  float box = smoothstep(.86, .93, dot(d, normalize(vec3(-.52, .62, .6)))), strip = smoothstep(.05, .0, abs(dot(d, normalize(vec3(.75, .35, -.1))) - .1)) * smoothstep(-.2, .5, d.y);
  return vec3(.03) + vec3(.62, .64, .68) * sky * sky * sky * 1.15 * (light > .5 ? 1. : .62) + vec3(.97, .99, 1.) * (box * 3.9 + strip * 1.7) + vec3(.07, .09, .13) * smoothstep(.2, -.8, d.y);
  }
void main() {
  vec2 p = (gl_FragCoord.xy / size * 2. - 1.) * E; float px = 2. * E / size, r = length(p), x = r - R; vec4 t = at_(p);
  float h = (t.r * 255. + t.g) / 255. * .3 - .1, m = floor(t.b * 8. + .5); vec3 L = normalize(vec3(-.52, .62, .68)); vec2 from = normalize(L.xy);
  float tall = L.z / length(L.xy);
  if (x < -.16 || r > .855) { o = vec4(0.); n2 = vec4(.5, .5, 1., 0.); return; }
  vec2 g = vec2(0.); for (float k = 1.; k < 3.; k++) { float d = px * k;
    g += vec2(least(ht(p + vec2(d, 0.)) - h, h - ht(p - vec2(d, 0.))), least(ht(p + vec2(0., d)) - h, h - ht(p - vec2(0., d)))) / d * .5; }
  vec3 n = normalize(vec3(-g, 1.)); float spin = m < .5 ? 0. : hash(gl_FragCoord.xy) * TAU, occ = 0., pen = 0.;
  float many = m < .5 ? 90. : 30.; for (float i = 0.; i < many; i++) { float a = spin + i * 2.39996, d = .004 + .05 * pow((i + .5) / many, m < .5 ? .7 : 1.4);
    occ += clamp((ht(p + vec2(cos(a), sin(a)) * d) - h) / d - .12, 0., 1.6); } float ao = exp(-occ / many * 2.3);
  float jit = hash(gl_FragCoord.yx + 7.), flat_ = m < .5 ? 1. : 0.; for (float i = 0.; i < 30.; i++) { float d = (i + .3 + jit) * .0032 * (1. + i * .035);
    if (flat_ < .5) pen = max(pen, (ht(p + from * d) - h - .0015 - d * tall) / (.005 + d * .22));
    else if (i < 15.) for (float w = -3.; w < 4.; w++) { float a = w * .13, far = (i + .6 + .14 * w) * .0125;
      vec2 way = vec2(from.x * cos(a) - from.y * sin(a), from.x * sin(a) + from.y * cos(a));
      pen += .021 * smoothstep(-.03, .03, ht(p + way * far) - h - far * tall); } } float sun = 1. - smoothstep(0., 1., pen);
  { vec3 P = vec3(p, m < .5 ? -.018 : h);
    sun *= m < .5 ? mix(sunAt(P, .017, 0., 48), 1., smoothstep(.79, .85, r)) : sunAt(P, .0065, hash(gl_FragCoord.xy) * TAU, 16);
    ao *= mix(m < .5 ? .35 : .12, 1., mix(skyAt(P + n * .002, m < .5 ? vec3(0., 0., 1.) : n).y, 1., m < .5 ? smoothstep(.79, .85, r) : 0.)); }
  if (m < .5) { o = vec4(0.); n2 = vec4(.5, .5, mix(.3, 1., sun) * mix(.68, 1., ao), 0.); return; }
  vec3 metal = gray > .5 ? vec3(.76) : vec3(.86, .92, 1.), rf = reflect(vec3(0., 0., -1.), n);
  float day = max(dot(n, L), 0.) * sun, satin = .5 + .5 * dot(n, normalize(vec3(-.42, .55, .72)));
  vec3 seen = room(rf) * mix(.32, 1., sun) * ao, c = seen * 1.25 + (light > .5 ? .13 : .085) * satin * satin * ao + day * .34;
  c *= mix(1., .24, m < 1.5 ? t.a : 0.);
  // Shadows on metal keep its color, highlights lose a little of it.
  float lum = dot(c, vec3(.3, .5, .2));
  c = c * metal * mix(metal * .9, vec3(1.), smoothstep(0., .55, lum)) + vec3(1.) * (pow(max(dot(rf, L), 0.), 60.) * sun * .8);
  { float wear = noise(p * 46.) * .6 + noise(p * 110. + 5.) * .4, broad = noise(p * 13. + 3.), grown = m > 1.5 && m < 5.5 ? 1. : 0., edge_ = m > 3.5 && m < 4.5 ? smoothstep(.0, .16, t.a + .25 * (wear - .4)) : m < 2.5 ? 1. - .75 * smoothstep(.93, .995, n.z) * smoothstep(.42, .62, wear) : 1. - .6 * smoothstep(.6, .78, wear) * ao;
    float aged = clamp(grown * edge_ * (.86 + .14 * smoothstep(.3, .5, broad)) + (1. - grown) * max(m < 1.5 ? .8 * t.a * smoothstep(.25, .6, broad) : 0., .55 * smoothstep(.5, .15, ao) * smoothstep(.35, .65, wear)), 0., 1.);
    vec3 green = gray > .5 ? mix(vec3(.24), vec3(.5), wear) : m < 1.5 || m > 5.5 ? mix(vec3(.05, .06, .08), vec3(.17, .19, .23), wear) : mix(mix(vec3(.075, .27, .16), vec3(.2, .5, .33), smoothstep(.25, .6, wear)), vec3(.42, .72, .56), smoothstep(.5, .85, wear * .6 + broad * .4));
    if (gray < .5 && m > 1.5 && m < 5.5) green = mix(green, vec3(.2, .15, .075), .4 * smoothstep(.62, .8, noise(p * 29. + 9.)));
    vec3 dull = green * ((light > .5 ? .46 : .3) * satin * ao + day * .85 + .03) * (.85 + .3 * wear) + vec3(.9, 1., .95) * pow(max(dot(rf, L), 0.), 20.) * sun * .07;
    c = mix(c, dull, aged);
  }
  c = c / (1. + max(c - .72, 0.) * .8); o = vec4(sqrt(clamp(c, 0., 1.)), 1.); n2 = vec4(n.xy * .5 + .5, ao, .3);
}`;
export const DUSTV = `#version 300 es
precision highp float; layout(location=0) in vec4 a; layout(location=1) in vec3 b; uniform float zoom, dpr; out vec3 tint; out float glow, fly;
void main() { gl_Position = vec4(a.x * zoom, a.y * zoom / ${TALL}, 0., 1.); fly = step(a.z, 0.) + step(a.w, 0.); gl_PointSize = max(abs(a.z) * dpr * 8.5, 3.5);
  tint = b; glow = abs(a.w); }`;
export const DUSTF = `#version 300 es
precision highp float; in vec3 tint; in float glow, fly; out vec4 o;
void main() { vec2 q = abs(gl_PointCoord - .5) * 2.;
  float d = dot(q, q), star = fly > .5 ? 1.5 * exp(-d * 90.) + .22 * exp(-d * 12.) + .8 * exp(-q.x * 34.) * exp(-q.y * 4.2) + .8 * exp(-q.y * 34.) * exp(-q.x * 4.2) : 1.25 * exp(-d * 9.);
  star *= 1. - smoothstep(.7, 1., max(q.x, q.y)); o = vec4(pow(mix(tint, vec3(1.), exp(-d * 30.) * .28), vec3(.4545)) * star * glow * .45, 0.); }`;
export const FULL = `#version 300 es\nvoid main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.); }`;
