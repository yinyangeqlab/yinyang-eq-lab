/**
 * The well: clear water in a tiled bowl, inside a wreath of porcelain roses, with a ball of light and fairy dust as the handle.
 * The water is a small wave tank. Every push of the ball travels out, meets the bowl and comes back, and the light follows it.
 * Needs WebGL 2. Loaded only when the well is shown.
 */
import { REACH, ballColor, type Pad } from "./look";
import { clamp, mix, smooth, type Light, type Spot } from "./math";
import { DUSTF, DUSTV, FORM, FULL, LIT, POOL, RAYF, RAYS, RAYV, SHADEF, SHADEV, SPAN, SUN, WREATHF, WREATHV, sky } from "./shaders";
import { EDGE, TALL } from "./size";
import { growWreath } from "./wreath";

const PI = Math.PI;
/** How white the porcelain is. It stays softer than the ball, which should be the first thing seen. */
const PORCELAIN = { dark: .36, light: .56, mono: .3 };
/** The wave tank's width in cells, the specks in the ball and the most that can be adrift at once. */
const G = 192, SWARM = 1150, MANY = 2600;
/** How far the ball's dust reaches. */
const WIDE = .118;

type Speck = { hx: number; hy: number; hz: number; f: number; fly: boolean; x: number; y: number; vx: number; vy: number; near: number; loose: number; leave: number; gone: boolean; size: number; beat: number; span: number; shade: number };
type Grain = { x: number; y: number; vx: number; vy: number; life: number; fade: number; fly: boolean; size: number; beat: number; fast: number; shade: number };

export function createWell(canvas: HTMLCanvasElement, pad: Pad, page: () => Light) {
  const context = canvas.getContext("webgl2", { alpha: false, antialias: false });
  if (!context) return null;
  const gl = context;

  // ---------- programs and pictures kept on the graphics card
  function build(vertex: string, fragment: string) {
    const program = gl.createProgram()!, seen: Record<string, WebGLUniformLocation | null> = {};
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader); gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    const at = (name: string) => seen[name] ??= gl.getUniformLocation(program, name);
    return {
      program, at, use: () => gl.useProgram(program),
      one: (name: string, a: number) => gl.uniform1f(at(name), a), two: (name: string, a: number, b: number) => gl.uniform2f(at(name), a, b),
      three: (name: string, [a, b, c]: readonly number[]) => gl.uniform3f(at(name), a, b, c), unit: (name: string, unit: number) => gl.uniform1i(at(name), unit),
    };
  }
  type Program = ReturnType<typeof build>;
  const pool = build(FULL, POOL), former = build(FULL, FORM), lighter = build(FULL, LIT), dust = build(DUSTV, DUSTF), ray = build(RAYV, RAYF);
  const shade = build(SHADEV, SHADEF), wreath = build(WREATHV, WREATHF), programs = [pool, former, lighter, dust, ray, shade, wreath];
  // A driver may refuse one. They are only asked once all are linked, so it can build them side by side.
  if (programs.some(({ program }) => !gl.getProgramParameter(program, gl.LINK_STATUS))) return null;
  const texture = () => gl.createTexture()!, frame = () => gl.createFramebuffer()!, array = () => gl.createVertexArray()!;
  const rays = texture(), rayFrame = frame(), none = array(), dustArray = array(), dustBuffer = gl.createBuffer()!, sea = texture(), under = texture(), underFrame = frame();
  const high = texture(), highFrame = frame(), bowl = texture(), form = texture(), bowlFrame = frame(), wreathArray = array(), shadeArray = array(), depth = gl.createRenderbuffer()!;
  const shadows: WebGLTexture[] = [];
  let underWidth = 0, bowlIs = "", ringSize = 0, corners = 0;

  const bind = (unit: number, picture: WebGLTexture | null) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, picture); };
  const smoothing = (small: number, large: number) => {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, large);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  /** An empty picture that a program will draw into. */
  function room(picture: WebGLTexture, width: number, height: number, small: number, large: number) {
    bind(0, picture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); smoothing(small, large);
  }
  const drawInto = (target: WebGLFramebuffer, slot: number, picture: WebGLTexture) => { gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_2D, picture, 0); };
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.bindVertexArray(dustArray); gl.bindBuffer(gl.ARRAY_BUFFER, dustBuffer);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);

  /** Builds the wreath once and records what the sun and 32 parts of the sky can see of it. Neither depends on the size or the theme. */
  function grow() {
    const { vertices, faces } = growWreath(), points = gl.createBuffer(), order = gl.createBuffer();
    corners = faces.length;
    for (const [target, all] of [[wreathArray, true], [shadeArray, false]] as const) {
      gl.bindVertexArray(target); gl.bindBuffer(gl.ARRAY_BUFFER, points); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
      if (all) { gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW); }
      for (const [slot, count, at] of all ? [[0, 3, 0], [1, 3, 12], [2, 4, 24]] : [[0, 3, 0]]) { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, count, gl.FLOAT, false, 40, at); }
    }
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    shade.use();
    for (let map = 0; map < 3; map++) {
      const picture = shadows[map] = texture();
      bind(5 + map, picture); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, 2048, 2048); smoothing(gl.LINEAR, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, picture, 0); gl.clear(gl.DEPTH_BUFFER_BIT);
      // The sun fills the first map. The sky's 32 directions share the other two.
      (map ? sky.slice(map * 16 - 16, map * 16) : [SUN]).forEach((from, i) => {
        gl.viewport(map ? i % 4 * 512 : 0, map ? (i >> 2) * 512 : 0, map ? 512 : 2048, map ? 512 : 2048);
        shade.three("from", from); gl.drawElements(gl.TRIANGLES, corners, gl.UNSIGNED_INT, 0);
      });
    }
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(target); gl.bindVertexArray(none);
  }
  function seeing(program: Program) {
    ["sunMap", "skyA", "skyB"].forEach((name, i) => { bind(5 + i, shadows[i]); program.unit(name, 5 + i); });
    gl.uniform3fv(program.at("skies"), sky.flat());
  }
  /** Sculpts the ring around the water at a size, then lights it. Afterwards it is only a picture, so it costs nothing while the water moves. */
  function sculpt(size: number, look: string) {
    const { theme, paper, color } = pad.look, light = theme === "light" || paper ? 1 : 0, gray = theme === "mono" ? 1 : 0;
    if (!corners) grow();
    gl.viewport(0, 0, size, size);
    if (ringSize !== size) {
      ringSize = size;
      room(high, size, size, gl.NEAREST, gl.NEAREST); bind(0, null); drawInto(highFrame, gl.COLOR_ATTACHMENT0, high);
      former.use(); former.one("size", size); gl.drawArrays(gl.TRIANGLES, 0, 3);
      room(bowl, size, size, gl.LINEAR, gl.LINEAR); room(form, size, size, gl.LINEAR, gl.LINEAR); bind(0, null);
      drawInto(bowlFrame, gl.COLOR_ATTACHMENT0, bowl); drawInto(bowlFrame, gl.COLOR_ATTACHMENT1, form);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    }
    // Neither picture may be in use while it is drawn into.
    bind(1, null); bind(3, null); bind(2, high); gl.bindFramebuffer(gl.FRAMEBUFFER, bowlFrame);
    lighter.use(); seeing(lighter); lighter.unit("high", 2); lighter.one("size", size); lighter.one("light", light); lighter.one("gray", gray); gl.drawArrays(gl.TRIANGLES, 0, 3);
    // The nearest surface is found first, so only what shows is lit.
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(wreathArray);
    wreath.use(); seeing(wreath); wreath.one("light", light); wreath.one("gray", gray); wreath.one("white", color ? 0 : PORCELAIN[paper ? "light" : theme]);
    gl.colorMask(false, false, false, false); gl.depthFunc(gl.LESS); gl.drawElements(gl.TRIANGLES, corners, gl.UNSIGNED_INT, 0);
    gl.colorMask(true, true, true, true); gl.depthFunc(gl.EQUAL); gl.drawElements(gl.TRIANGLES, corners, gl.UNSIGNED_INT, 0);
    gl.depthFunc(gl.LESS); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(none); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    bowlIs = look;
  }

  // ---------- the wave tank
  const height = new Float32Array(G * G), speed = new Float32Array(G * G), bend = new Float32Array(G * G), wet: number[] = [], beside: number[] = [];
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const inside = (a: number, b: number) => Math.hypot((a + .5) / G * 2 - 1, (b + .5) / G * 2 - 1) < .995, me = y * G + x;
    if (!inside(x, y)) continue;
    wet.push(me);
    for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) beside.push(inside(a, b) ? b * G + a : me);
  }
  const cells = Int32Array.from(wet), next = Int32Array.from(beside);
  let level = 0;
  function push(x: number, y: number, force: number, wide: number) {
    const cx = (x / EDGE + 1) / 2 * G, cy = (y / EDGE + 1) / 2 * G, n = Math.ceil(wide * 2.5);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const a = Math.round(cx) + i, b = Math.round(cy) + j;
      if (a < 0 || b < 0 || a >= G || b >= G) continue;
      const dx = a + .5 - cx, dy = b + .5 - cy;
      speed[b * G + a] -= force * Math.exp(-(dx * dx + dy * dy) / (wide * wide));
    }
  }
  function flow() {
    let sum = 0;
    for (let k = 0, m = 0; k < cells.length; k++, m += 4) { const i = cells[k]; bend[i] = height[next[m]] + height[next[m + 1]] + height[next[m + 2]] + height[next[m + 3]] - 4 * height[i]; }
    for (let k = 0; k < cells.length; k++) { const i = cells[k]; speed[i] = (speed[i] + bend[i] * .2) * .985; sum += height[i] = height[i] + speed[i] + bend[i] * .035 - level; }
    level = sum / cells.length;
  }

  // ---------- the ball: glitter with fireflies in it. Specks sit evenly on shells, so the ball looks round and no two pile up.
  const swarm = Array.from({ length: SWARM }, (_, i): Speck => {
    const u = 1 - 2 * (i + .5) / SWARM, s = Math.sqrt(1 - u * u), stray = i % 11 === 6, f = stray ? 1 + .5 * Math.random() ** 2 : .1 + .9 * Math.random() ** .8, t = i * PI * (3 - Math.sqrt(5)), fly = i % 31 === 4;
    return { hx: f * s * Math.cos(t), hy: f * u, hz: f * s * Math.sin(t), f, fly, x: 0, y: 0, vx: 0, vy: 0, near: .5, loose: i % 5 === 0 ? .06 : .35 + .65 * Math.random(),
      leave: f > 1 ? .02 + .4 * Math.random() : f > .55 ? .1 + .85 * Math.random() : 9, gone: false, size: fly ? 1.7 + 1.5 * Math.random() : .3 + .42 * Math.random() ** 3,
      beat: Math.random() * 9, span: 1.6 + 2.6 * Math.random(), shade: i * 7 % 3 };
  });
  // What the ball leaves behind. It drifts with the water, sinks and goes out.
  const grains = Array.from({ length: MANY }, (): Grain => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, fade: 1, fly: false, size: 0, beat: 0, fast: 0, shade: 0 }));
  const sparks = new Float32Array((MANY + SWARM) * 7);
  /** The point the eye follows, and the time. */
  const gaze = { x: 0, y: 0 };
  let clock = 0, shed = 0, slot = 0, turn = 0, stir = 0, breeze = .4, owed = 0, bob = 0, gap = .05, idle = 0, rest = 0, held = 0;
  const drift = (): Spot => pad.still ? [0, 0] : [.0135 * Math.cos(clock * 1.15) + .006 * Math.sin(clock * .47 + 2), .0135 * Math.sin(clock * 1.15) + .006 * Math.sin(clock * .61 + 4)];
  const bobbing = () => pad.still ? 0 : Math.sin(clock * .9 + .5);
  /** A firefly lights up quickly, fades slowly and rests in the dark. Glitter flashes for a moment as it turns. */
  function glowOf(speck: Speck) {
    if (speck.fly) { const p = (clock / speck.span + speck.beat) % 1; return .1 + 1.5 * smooth(0, .1, p) * (1 - smooth(.14, .5, p)); }
    return .3 + 1.5 * (.5 + .5 * Math.sin(turn * 5 + clock * 1.9 + speck.beat * 11)) ** 7;
  }
  /** The water's own swirl at a point: it turns things around without piling them up. */
  function swirl(x: number, y: number): Spot {
    const a = x * 11 + clock * .8, b = y * 10 - clock * .65, c = x * 21 - y * 17 + clock * 1.2;
    return [-Math.sin(a) * Math.sin(b) - .8 * Math.cos(c), -1.1 * Math.cos(a) * Math.cos(b) - Math.cos(c)];
  }
  function sprinkle(x: number, y: number, vx: number, vy: number, slow = false) {
    const g = grains[slot = (slot + 1) % MANY], a = Math.random() * 2 * PI, kind = Math.random(), far = (Math.random() + Math.random() * Math.random()) * (slow ? .085 : .058);
    const s = .01 + .045 * Math.random() ** 2, star = kind < .06;
    Object.assign(g, { x: x + Math.cos(a) * far, y: y + Math.sin(a) * far, vx: Math.cos(a) * s + vx * .12 * Math.random(), vy: Math.sin(a) * s + vy * .12 * Math.random(), life: 1, fade: 1 / (1.3 + 3.6 * Math.random() ** 1.3),
      fly: star, size: star ? 1.6 + 2 * Math.random() : .28 + .45 * Math.random() ** 3, beat: Math.random() * 9, fast: 3 + 7 * Math.random(), shade: slot % 3 });
  }
  /** A speck that lets go of the resting ball: it sinks, winks and goes out. */
  function fall(s: Speck) {
    const g = grains[slot = (slot + 1) % MANY], a = Math.random() * 2 * PI, v = .012 + .03 * Math.random();
    Object.assign(g, { x: s.x, y: s.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - .02, life: 1, fade: 1 / (1 + 1.5 * Math.random()), fly: s.fly, size: s.size, beat: s.beat, fast: 3 + 7 * Math.random(), shade: s.shade });
  }

  /** Moves the water, the ball and its dust on by a moment. Returns whether anything is in full motion, or only the water's own slow swell. */
  function move(dt: number) {
    clock += dt;
    const { ball, still } = pad, [dx, dy] = drift(), x = pad.at[0] * REACH.well + dx, y = pad.at[1] * REACH.well + dy;
    const vx = (x - ball.x) / dt, vy = (y - ball.y) / dt, went = Math.hypot(x - ball.x, y - ball.y), k = 1 - Math.exp(-dt * 11), z = pad.look.zoom - ball.zoom, want = ballColor(pad.look, pad.at);
    const off = Math.max(...want.map((v, i) => Math.abs(v - ball.hue[i])));
    ball.zoom += z * k; ball.hue = ball.hue.map((v, i) => v + (want[i] - v) * k) as Light;
    if (went > .0004) {
      // Pushed along the whole path, so a fast drag leaves one clean wake.
      const parts = Math.min(8, Math.ceil(went / .012));
      for (let i = 1; i <= parts; i++) {
        const px = mix(ball.x, x, i / parts), py = mix(ball.y, y, i / parts);
        bob += went / parts; push(px, py, Math.min(.06, went * 1.3) / parts ** .6, 4.2);
        if (bob > gap) {
          bob = 0; gap = .035 + .09 * Math.random();
          const a = Math.random() * 2 * PI, f = .02 + .05 * Math.random();
          push(px + Math.cos(a) * f, py + Math.sin(a) * f, .025 + .035 * Math.random(), 2.4 + 1.6 * Math.random());
        }
      }
      shed = Math.min(110, shed + Math.max(0, went - .05 * dt) * 1500);
      for (; shed > 1; shed--) { const at = Math.random(); sprinkle(mix(ball.x, x, at), mix(ball.y, y, at), clamp(vx, -2, 2), clamp(vy, -2, 2)); }
    }
    ball.x = x; ball.y = y;
    const follow = 1 - Math.exp(-dt * 3.2);
    gaze.x += (x - gaze.x) * follow; gaze.y += (y - gaze.y) * follow;
    // Left alone, the ball lets its loose dust fall and becomes a small dense bead.
    if (went > .06 * dt) { held = 0; rest = Math.max(0, rest - dt * 6); } else if ((held += dt) > .3) rest = Math.min(1, rest + dt / 1.5);
    for (const s of swarm) { const out = rest > s.leave; if (out && !s.gone && !still) fall(s); s.gone = out; }
    if (!still) for (idle += dt * 120 * (1 - rest); idle > 1; idle--) sprinkle(x, y - .01, 0, -.02, true);
    // A breath of wind now and then keeps the water alive.
    breeze -= dt;
    if (breeze < 0) {
      breeze = .5 + 1.3 * Math.random();
      const a = Math.random() * 2 * PI, f = Math.random() ** .5 * EDGE * .85;
      push(Math.cos(a) * f, Math.sin(a) * f, .008 + .016 * Math.random(), 4 + 4 * Math.random());
    }
    const stirred = Math.max(stir, clamp(went * 40)), slow = Math.exp(-dt * 2.6);
    for (owed = Math.min(owed + dt * 120, 5); owed >= 1; owed--) flow();
    stir = Math.exp(-dt * .9) * stirred; turn += dt * (.2 + stir * 1.1);
    for (const g of grains) {
      if (g.life <= 0) continue;
      g.life -= dt * g.fade;
      const i = clamp(Math.round((g.y / EDGE + 1) / 2 * G), 1, G - 2) * G + clamp(Math.round((g.x / EDGE + 1) / 2 * G), 1, G - 2);
      g.vx = g.vx * slow + (height[i - 1] - height[i + 1]) * dt * 9; g.vy = g.vy * slow + (height[i - G] - height[i + G]) * dt * 9;
      const [sx, sy] = swirl(g.x, g.y), pull = dt * (.05 + .1 * (1 - g.life));
      g.vx += sx * pull; g.vy += sy * pull - dt * (.085 + .09 * rest); g.x += g.vx * dt; g.y += g.vy * dt;
      const far = Math.hypot(g.x, g.y), most = EDGE - .03;
      if (far > most) { g.x *= most / far; g.y *= most / far; }
    }
    const c = Math.cos(turn), s = Math.sin(turn), wide = WIDE * mix(1, .6, smooth(0, 1, rest)) * (1 + .12 * stir + .035 * bobbing());
    for (const g of swarm) {
      const a = g.hx * c + g.hz * s, b = g.hz * c - g.hx * s, roam = g.fly ? .1 : .025, way = Math.atan2(g.hy, a);
      const wobble = 1 + Math.min(1, g.f) * (.085 * Math.sin(2 * way + clock * 1.25) + .06 * Math.sin(3 * way - clock * 1.7));
      const tx = x + (a * wobble + roam * Math.sin(clock * .8 + g.beat * 5)) * wide, ty = y + ((g.hy * .92 - b * .39) * wobble + roam * Math.cos(clock * .66 + g.beat * 7)) * wide;
      const stiff = mix(260, 17, g.loose), damp = 2 * Math.sqrt(stiff) * mix(1, .56, g.loose), [sx, sy] = swirl(g.x, g.y), carry = g.loose * (.05 + 1.15 * stir);
      g.near = .5 + .5 * (g.hy * .39 + b * .92);
      g.vx = (g.vx + ((tx - g.x) * stiff + sx * carry) * dt) / (1 + damp * dt); g.vy = (g.vy + ((ty - g.y) * stiff + sy * carry) * dt) / (1 + damp * dt);
      g.x += g.vx * dt; g.y += g.vy * dt;
      const far = Math.hypot(g.x, g.y), most = EDGE - .02;
      if (far > most) { g.x *= most / far; g.y *= most / far; }
    }
    return went > .0025 || stir > .05 || Math.abs(z) > .001 || off > .004;
  }

  // ---------- one picture of all of it
  function draw() {
    const W = pad.pixels, H = Math.round(W * TALL), { ball, look } = pad, [dx, dy] = drift(), x = pad.at[0] * REACH.well + dx, y = pad.at[1] * REACH.well + dy;
    if (!W || gl.isContextLost()) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    bind(0, sea); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, G, G, 0, gl.RED, gl.FLOAT, height); smoothing(gl.LINEAR, gl.LINEAR);
    // The light on the tiles: a net of rays, bent by the waves and gathered below.
    if (!shadows.length || !underWidth) { bind(4, null); room(rays, 512, 512, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR); drawInto(rayFrame, gl.COLOR_ATTACHMENT0, rays); bind(0, sea); }
    bind(4, null); gl.bindFramebuffer(gl.FRAMEBUFFER, rayFrame); gl.viewport(0, 0, 512, 512); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(none);
    ray.use(); ray.unit("water", 0); ray.one("time", clock); gl.drawArrays(gl.TRIANGLES, 0, RAYS * RAYS * 6);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); bind(4, rays); gl.generateMipmap(gl.TEXTURE_2D); bind(4, null);
    // The dust, in three shades of the ball's color.
    gl.viewport(0, 0, W, H);
    bind(1, null);
    if (underWidth !== W) { underWidth = W; room(under, W, H, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR); drawInto(underFrame, gl.COLOR_ATTACHMENT0, under); }
    const tones = [.68, 1, 1.1].map(v => ball.hue.map(c => Math.min(1, c * v + (v > 1 ? .07 : 0))));
    let n = 0;
    const add = (px: number, py: number, size: number, glow: number, hue: number[]) => { const o = n++ * 7; sparks[o] = px; sparks[o + 1] = py; sparks[o + 2] = size; sparks[o + 3] = glow; sparks[o + 4] = hue[0]; sparks[o + 5] = hue[1]; sparks[o + 6] = hue[2]; };
    for (const g of grains) if (g.life > 0) add(g.x, g.y, (g.fly ? -1 : 1) * g.size * (.55 + .45 * g.life), Math.min(1, g.life * 1.7) * (.4 + 1.2 * (.5 + .5 * Math.sin(g.beat * 7 + clock * g.fast)) ** 4), tones[g.shade]);
    for (const g of swarm) if (!g.gone) add(g.x, g.y, (g.fly ? -1 : 1) * g.size * (.75 + .4 * g.near), .8 * glowOf(g) * (.45 + .55 * g.near), tones[g.shade]);
    bind(0, null); gl.bindFramebuffer(gl.FRAMEBUFFER, underFrame); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindVertexArray(dustArray); gl.bindBuffer(gl.ARRAY_BUFFER, dustBuffer); gl.bufferData(gl.ARRAY_BUFFER, sparks.subarray(0, n * 7), gl.DYNAMIC_DRAW);
    dust.use(); dust.one("zoom", ball.zoom); dust.one("dpr", W / pad.width * clamp(pad.width * ball.zoom / 539, .72, 1.15)); gl.drawArrays(gl.POINTS, 0, n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND); gl.bindVertexArray(none); bind(1, under); gl.generateMipmap(gl.TEXTURE_2D);
    // The ring is sculpted once, and lit again only when the theme or its color changes. While the bowl is still growing or shrinking, the last one is stretched.
    const size = Math.min(2600, 2 * Math.round(SPAN * W * look.zoom)), wants = [look.theme, look.paper, look.color].join(), steady = Math.abs(look.zoom - ball.zoom) < .002;
    if (!ringSize || bowlIs !== wants || steady && ringSize !== size) sculpt(steady || !ringSize ? size : ringSize, wants);
    gl.viewport(0, 0, W, H);
    bind(0, sea); bind(1, under); bind(2, bowl); bind(3, form); bind(4, rays);
    pool.use(); pool.unit("water", 0); pool.unit("dust", 1); pool.unit("bowl", 2); pool.unit("form", 3); pool.unit("rays", 4);
    pool.two("res", W, H); pool.one("zoom", ball.zoom); pool.three("bg", page()); pool.one("light", look.theme === "light" || look.paper ? 1 : 0); pool.one("plain", look.theme === "mono" ? 1 : 0);
    pool.two("at", x, y); pool.one("hung", .05 * bobbing()); pool.two("eye", -.34 * gaze.x + .03 * Math.sin(clock * .31), -.2 - .34 * gaze.y + .022 * Math.sin(clock * .23 + 1)); pool.one("time", clock);
    pool.three("hue", ball.hue); pool.one("orb", clamp(8.5 / (pad.width / 2 * ball.zoom), .042, .06) * mix(1.25, 1, smooth(0, 1, rest))); pool.one("calm", pad.still ? 1 : smooth(0, 1, rest));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** Puts the ball where the setting already is, so coming back to the well does not splash across it. */
  function land() {
    const { ball } = pad, x = pad.at[0] * REACH.well, y = pad.at[1] * REACH.well;
    for (const g of swarm) { g.x += x - ball.x; g.y += y - ball.y; }
    Object.assign(ball, { x, y, zoom: pad.look.zoom, hue: ballColor(pad.look, pad.at) }); gaze.x = x; gaze.y = y;
  }
  /** Calm water and no loose dust, for a single still picture. */
  function hush() { height.fill(0); speed.fill(0); for (const g of grains) g.life = 0; }
  function dispose() {
    for (const { program } of programs) gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return { move, draw, push, land, hush, dispose };
}
export type Well = NonNullable<ReturnType<typeof createWell>>;
