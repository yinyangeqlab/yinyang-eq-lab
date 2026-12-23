/**
 * The wreath around the well, modelled as real shapes: canes, thorns, leaves, buds and roses. It is built once, from a fixed seed, so it is
 * always the same wreath. Every vertex is x y z, its normal, the kind of thing it belongs to and three numbers for its skin.
 */
import { clamp, mix, smooth, type Spot } from "./math";
import { BAND } from "./shaders";
import { EDGE } from "./size";

type V3 = [number, number, number];
type Path = (s: number) => V3;
type Skin = (u: number, v: number) => number[];

const PI = Math.PI, TAU = 2 * PI, UP: V3 = [0, 0, 1], NONE: V3 = [0, 0, 0];
const plus = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const into = (o: V3, X: V3, Y: V3, Z: V3, a: number, b: number, c: number): V3 =>
  [o[0] + X[0] * a + Y[0] * b + Z[0] * c, o[1] + X[1] * a + Y[1] * b + Z[1] * c, o[2] + X[2] * a + Y[2] * b + Z[2] * c];
/** Outward and onward at an angle clockwise from the top. */
const polar = (th: number): [V3, V3] => [[Math.sin(th), Math.cos(th), 0], [Math.cos(th), -Math.sin(th), 0]];
const tilt = (th: number, out: number, along: number) => { const [er, et] = polar(th); return unit(plus(plus(UP, er, out), et, along)); };
/** Forward, sideways and up along a path. */
function frame(path: Path, s: number, d = .002): [V3, V3, V3] {
  const T = unit(plus(path(s + d), path(s - d), -1)), side = unit(cross(T, Math.abs(T[2]) > .95 ? [1, 0, 0] : UP));
  return [T, side, cross(side, T)];
}

export function growWreath() {
  const vertices: number[] = [], faces: number[] = [], RC = EDGE + BAND + .064;
  let seed = 20261;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, among = (a: number, b: number) => a + (b - a) * rnd();

  /** A curved sheet over a grid of points. Its normals come from its neighbours. A round sheet closes on itself. */
  function sheet(nu: number, nv: number, at: (u: number, v: number) => V3, skin: Skin, round = false) {
    const from = vertices.length / 10, points: V3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) points.push(at(i / nu, j / nv));
    const g = (i: number, j: number) => points[clamp(j, 0, nv) * (nu + 1) + (round ? (i + nu) % nu : clamp(i, 0, nu))];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const n = unit(cross(plus(g(i + 1, j), g(i - 1, j), -1), plus(g(i, j + 1), g(i, j - 1), -1)));
      vertices.push(...points[j * (nu + 1) + i], ...n, ...skin(i / nu, j / nv));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = from + j * (nu + 1) + i, b = a + nu + 1;
      faces.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  function tube(path: Path, wide: (s: number, u: number) => number, sides: number, parts: number, skin: Skin) {
    const frames = Array.from({ length: parts + 1 }, (_, j) => [path(j / parts), ...frame(path, j / parts)] as const);
    sheet(sides, parts, (u, v) => {
      const [o, , X, Y] = frames[Math.round(v * parts)], a = -u * TAU, r = wide(v, u);
      return into(o, X, Y, X, Math.cos(a) * r, Math.sin(a) * r, 0);
    }, skin, true);
  }

  type Bloom = { th: number; big?: boolean; o: V3; axis: V3; size: number };
  const blooms: Bloom[] = [
    ...Array.from({ length: 6 }, (_, i): Bloom => {
      const th = i / 6 * TAU + among(-.02, .02);
      return { th, big: true, o: plus([0, 0, .044], polar(th)[0], RC + among(-.004, .004)), axis: tilt(th, among(-.1, .42), among(-.38, .38)), size: among(.08, .087) };
    }),
    ...Array.from({ length: 12 }, (_, i): Bloom => {
      const up = i % 2 ? -1 : 1, th = (i + .5 + up * .1 + among(-.08, .08)) / 12 * TAU;
      return { th, o: plus([0, 0, .052], polar(th)[0], RC + up * .028), axis: tilt(th, up * among(.2, .5), among(-.4, .4)), size: among(.05, .059) };
    }),
  ];
  /** The height that keeps something under every rose above it: its petals make a shallow tilted dish. */
  function roof(x: number, y: number, room: number) {
    let z = 9;
    for (const { o, axis, size } of blooms) {
      const dx = x - o[0], dy = y - o[1], d = Math.hypot(dx, dy) / size;
      if (d < 1.25) z = Math.min(z, o[2] - (axis[0] * dx + axis[1] * dy) / axis[2] + size * (.1 * Math.min(d, .8) + 1.6 * Math.max(0, d - .88)) - room);
    }
    return z;
  }
  function tuck(p: V3): V3 {
    const far = Math.hypot(p[0], p[1]);
    if (far > .735) { const k = (.735 + (far - .735) * .45) / far; p = [p[0] * k, p[1] * k, p[2]]; }
    const top = roof(p[0], p[1], .002);
    return p[2] > top ? [p[0], p[1], top] : p;
  }

  // Six rose canes. Each grows halfway round and thins to a green tip under a rose, where the next one begins, so three always wind around
  // each other without touching.
  const swing = (A: number, k: number) => 7 * A + .5 * Math.sin(2 * A + 1) + .35 * Math.sin(5 * A) + k * TAU / 3;
  function spine(A: number, k: number): V3 {
    const f = swing(A, k), out = RC + .035 * Math.sin(f) + .005 * Math.sin(4 * A + .5) + .003 * Math.sin(13 * A + 2 * k), x = Math.sin(A) * out, y = Math.cos(A) * out;
    return [x, y, Math.min(.03 + .022 * Math.cos(f) + .003 * Math.sin(9 * A + 2 * k), roof(x, y, .012))];
  }
  const thick = (s: number) => (.0158 - .0098 * s ** 1.15) * (1 - .5 * smooth(.93, 1, s));
  for (let c = 0; c < 6; c++) {
    const k = c % 3, from = c * TAU / 6 - .02, path: Path = s => spine(from + s * PI, k), bumps = Array.from({ length: 17 }, (_, i) => (i + among(.2, .8)) / 17);
    tube(path, (s, u) => {
      const near = Math.min(...bumps.map(b => Math.abs(b - s))), a = u * TAU;
      return thick(s) * (1 + .2 * Math.exp(-((near / .007) ** 2)) + (1 - s) * (.085 * Math.sin(3 * a + 13 * s + c) + .05 * Math.sin(5 * a - 17 * s + 2 * c) + .035 * Math.sin(43 * s + a)));
    }, 14, 300, (u, s) => [1, s * 2.1 + c * 3, u, s]);
    // Thorns.
    for (let i = 0; i < 15; i++) {
      const s = (i + among(.1, .9)) / 15.5, [T, X, Y] = frame(path, s), a = among(-.5, .75) + (rnd() < .5 ? PI : 0);
      const way = plus(plus(NONE, X, Math.cos(a)), Y, Math.abs(Math.sin(a)) * .9 + .1), o = plus(path(s), way, thick(s) * .8), len = among(.011, .017), wide = unit(cross(T, way));
      sheet(7, 5, (u, v) => {
        const r = .0046 * (1 - v) ** 1.25 + .0001, b = u * TAU;
        return into(plus(o, T, -len * .55 * v * v), T, wide, way, Math.cos(b) * r * 1.7, Math.sin(b) * r * .8, len * v);
      }, (u, v) => [2, v, u, s], true);
    }
  }

  /** One leaf: folded along its middle, arched along its length, with a toothed, slightly wavy edge. */
  function leaf(o: V3, ax: V3, up: V3, len: number, wide: number, id: number) {
    const side = unit(cross(up, ax)), over = cross(ax, side);
    const arch = among(.08, .2), droop = among(.12, .42), fold = among(.25, .62), wave = among(0, 6), lean = among(-.12, .12);
    sheet(6, 18, (i, l) => {
      const u = i * 2 - 1, e = Math.abs(u), tooth = e > .9 ? (Math.round(l * 18) % 2 ? 1.05 : .9) : 1;
      const w = len * wide * Math.sin(PI * Math.min(1, l * .985 + .012) ** .72) ** .82 * tooth;
      return tuck(into(o, ax, side, over, l * len, u * w + lean * len * l * l,
        len * (arch * Math.sin(PI * l * .9) - droop * l * l) + w * (fold * e ** 1.15 - .3 * e ** 4) + w * .16 * e * Math.sin(l * 9 + wave + (u > 0 ? 2 : 0))));
    }, (i, l) => [4, i * 2 - 1, l, id]);
  }
  /** A rose leaf is a small spray: a stalk with a leaf at its end and one or two pairs along it. */
  function spray(o: V3, way: V3, size: number, pairs: number) {
    const across = unit(cross(UP, way)), sag = among(.05, .3), bend = among(-.35, .35);
    const path: Path = s => tuck(plus(plus(plus(o, way, s * size), UP, size * (.32 * Math.sin(PI * s * .8) - sag * s * s)), across, bend * size * s * s));
    tube(path, s => .0021 - .0009 * s, 6, 8, (u, s) => [3, s, u, 0]);
    const tip = (s: number, a: number, len: number) => {
      const [T, X] = frame(path, Math.min(s, .98)), ax = unit(plus(plus(NONE, T, Math.cos(a)), X, Math.sin(a)));
      leaf(path(s), unit(plus(ax, UP, among(-.12, .22))), unit([among(-.4, .4), among(-.4, .4), 1]), len, among(.32, .4), rnd());
    };
    tip(1, 0, size * among(.72, .84));
    for (let i = 0; i < pairs; i++) for (const d of [-1, 1]) tip(.86 - i * .4, d * among(.85, 1.2), size * among(.52, .66) * (1 - .12 * i));
  }
  /** Turns a leaf's direction until the whole spray stays between the bowl and the words. */
  function steer(o: V3, th: number, a: number, far: number) {
    const [er, et] = polar(th);
    let way = NONE;
    for (let i = 0; i < 24; i++) {
      way = plus(plus(NONE, et, Math.cos(a)), er, Math.sin(a));
      const r = Math.hypot(o[0] + way[0] * far, o[1] + way[1] * far);
      if (r < .752 && r > .59) break;
      a += Math.cos(a) > 0 === Math.sin(a) > 0 ? -.13 : .13;
    }
    return way;
  }
  for (let i = 0; i < 66; i++) {
    const th = (i + among(.15, .85)) / 66 * TAU, k = i % 3, o = spine(th, k), size = among(.058, .078), out = Math.hypot(o[0], o[1]) > RC;
    const along = rnd() < .5 ? 0 : PI;
    rnd();
    const a = along + (out ? 1 : -1) * among(.2, 1.1);
    spray(plus(o, UP, .004), unit(plus(steer(o, th, a, size * 1.75), UP, among(.05, .3))), size, rnd() < .45 ? 2 : 1);
  }

  /** A rose: petals set around a spiral, each a third of a turn or so from the last. The inner ones stand and wrap, the outer ones open, cup and roll back. */
  function rose(o: V3, axis: V3, size: number, many: number, open: number, id: number) {
    const Z = unit(axis), X = unit(cross([.3, 1, .1], Z)), Y = cross(Z, X), spin = among(0, TAU);
    sheet(10, 6, (u, v) => {
      const r = (.115 * Math.cos(v * PI / 2) ** .6 + .002) * (1 + .12 * Math.sin(u * TAU * 3 + v * 5)), a = -u * TAU;
      return into(o, X, Y, Z, Math.cos(a) * r * size, Math.sin(a) * r * size, (.05 + .42 * v) * size);
    }, (u, v) => [5, 0, .25 + .3 * v, id], true);
    for (let i = 0; i < many; i++) {
      const t = i / (many - 1) * open, way = spin + i * 2.39996 + among(-.16, .16), len = mix(.4, .92, t ** .75) * among(.94, 1.06);
      const t0 = mix(88, 42, t ** 1.1) * PI / 180, t1 = mix(128, -34, t ** 1.2) * PI / 180 + among(-.16, .16) * t, first = .035 + .15 * t;
      const half = mix(.24, .56, t ** .65) * among(.92, 1.08), flat = .78 * smooth(.2, 1, t), s1 = among(0, 6), s2 = among(0, 6), lift = .13 * (1 - t);
      const ca = Math.cos(way), sa = Math.sin(way), profile: Spot[] = [[first, 0]];
      for (let j = 1; j <= 40; j++) {
        const a = mix(t0, t1, (j / 40) ** 1.9), p = profile[j - 1];
        profile.push([Math.max(.012, p[0] + Math.cos(a) * len / 40), p[1] + Math.sin(a) * len / 40]);
      }
      sheet(8, 10, (iu, v0) => {
        const u = iu * 2 - 1, e = Math.abs(u), v = v0 * (1 - .24 * e ** 2.6 + .05 * t * Math.exp(-((u / .2) ** 2))) / 1.05, f = v * 40, j = Math.min(39, Math.floor(f));
        const r = mix(profile[j][0], profile[j + 1][0], f - j) + .022 * t * Math.sin(u * 5 + s2) * v ** 4, h = mix(profile[j][1], profile[j + 1][1], f - j);
        const w = half * (.3 + .7 * Math.sin(PI / 2 * Math.min(1, v * 1.35))), a = clamp(u * w / r, -2.7, 2.7);
        const x = mix(r * Math.cos(a), r - .05 * e * e * w, flat), y = mix(r * Math.sin(a), u * w, flat);
        const z = h + lift + t * (.17 * w * u * u * (1 - .75 * e * e) * v + .034 * Math.sin(u * 4.2 + s1) * v ** 3);
        return into(o, X, Y, Z, (x * ca - y * sa) * size, (x * sa + y * ca) * size, z * size);
      }, (iu, v) => [5, iu * 2 - 1, v, id + clamp(t, 0, .98)]);
    }
  }
  let id = 0;
  for (const { th, o, axis, size, big } of blooms) {
    if (big) for (const a of [.5, PI - .4, -.75, PI + .8]) {
      const long = among(.072, .084);
      spray(plus(o, [0, 0, -.012]), unit(plus(steer(o, th, a + among(-.2, .2), long * 1.95), UP, .02)), long * 1.12, 1);
    }
    rose(o, axis, size, big ? 34 : 25, big ? 1 : among(.82, 1), id++);
  }
  // Buds on their own stalks, each still held by its green sepals.
  for (let i = 0; i < 9; i++) {
    const th = (i + .27 + among(-.08, .08)) / 9 * TAU, k = (i * 2) % 3, o = spine(th, k);
    const way = steer(o, th, (rnd() < .5 ? .5 : PI - .5) * (Math.hypot(o[0], o[1]) > RC ? 1 : -1), .095);
    const path: Path = s => plus(plus(o, way, s * .058), UP, .012 + .03 * Math.sin(s * 1.7)), size = among(.042, .05);
    tube(path, s => .0027 + .0022 * smooth(.8, 1, s), 7, 9, (u, s) => [3, s, u, 0]);
    const [T] = frame(path, .97), axis = unit(plus(T, UP, .55)), tip = path(1);
    rose(tip, axis, size, 9, .34, id++);
    const X = unit(cross(axis, [.2, .3, 1])), Y = cross(axis, X);
    for (let j = 0; j < 5; j++) {
      const a = j / 5 * TAU + .4, out = plus(plus(NONE, X, Math.cos(a)), Y, Math.sin(a));
      leaf(plus(tip, out, .002), unit(plus(axis, out, .75)), unit(plus(out, axis, -.5)), size * .62, .2, .2);
    }
  }
  return { vertices: new Float32Array(vertices), faces: new Uint32Array(faces) };
}
