// The homepage print while a sound plays: the mountain (Sound A) rises and falls with its spectrum, the wave (Sound B) rolls with its
// bass, and the sun beats with the kick. At rest the print is plain CSS (ink-scene.css); this draws the same pictures, in columns, only while they move.

/** What first-listen/audio.js writes: the side that plays, its kick drum, and how excited each band is, bass first. */
export type Levels = { left: number; right: number; kick: number; spectrum: Uint8Array };

/** The peak and the crest, as a part of the way from the sun to the outer edge. The bass moves them, and higher notes lie to both sides. */
const PEAK = .66;
const WATER = 221, HEIGHT = 322, HEADROOM = 40;

/** How tall the print stands at each of `count` places between the sun and the outer edge, for one moment of the music. 1 is at rest. */
export function swell(spectrum: ArrayLike<number>, kick: number, level: number, count: number, out = new Float32Array(count)) {
  const bands = spectrum.length;
  for (let i = 0; i < count; i++) {
    const x = i / (count - 1), away = Math.abs(x - PEAK) / PEAK;
    // Neighboring bands are blended, so the ridge heaves instead of breaking up.
    let energy = 0, total = 0;
    for (let b = Math.max(0, Math.floor(away * bands - 6)); b <= Math.min(bands - 1, away * bands + 6); b++) {
      const weight = Math.exp(-(((b - away * (bands - 1)) / 3) ** 2));
      energy += weight * spectrum[b] / 255; total += weight;
    }
    // Music rarely falls below a third of the scale, so the ridge uses the rest of it: it sinks between the hits and rises on them.
    energy = Math.max(0, energy / total - .32) / .68;
    // The low hills by the sun have little height, so they move by a larger part of it.
    const reach = 1 + 1.3 * Math.max(0, 1 - x / PEAK);
    out[i] = 1 + level * (reach * (.27 * energy ** 1.6 - .1) + .11 * kick * Math.exp(-((away / .5) ** 2)));
  }
  return out;
}

/** The wave. A beat lifts the crest, and that swell then runs down the smaller waves to the sun, while the water rolls on in between. */
export function createWater(count: number) {
  const tall = new Float32Array(count).fill(1), drift = new Float32Array(count), past = new Float32Array(64);
  let at = 0, waited = 0, roll = 0, surge = 0;
  return {
    /** How tall each place stands (1 is at rest), and how far it is carried away from the sun, as a part of the width. */
    tall, drift,
    step(spectrum: ArrayLike<number>, kick: number, level: number, seconds: number) {
      let bass = 0;
      for (let b = 0; b < 10; b++) bass += spectrum[b] / 2550;
      const push = Math.min(1, .7 * (Math.max(0, bass - .32) / .68) ** 1.5 + .5 * kick);
      // Water is heavy: it rises quickly and settles slowly.
      surge += (push - surge) * (1 - Math.exp(-seconds / (push > surge ? .05 : .28)));
      roll += seconds * (1.7 + 1.5 * surge);
      for (waited += seconds; waited >= 1 / 60; waited -= 1 / 60) past[at = (at + 1) % past.length] = surge;
      for (let i = 0; i < count; i++) {
        const x = i / (count - 1), near = Math.max(0, 1 - x / PEAK), late = near * (past.length - 2), whole = Math.floor(late), part = late - whole;
        const then = (steps: number) => past[(at - steps + 2 * past.length) % past.length];
        const swell = (then(whole) * (1 - part) + then(whole + 1) * part) * (1 - .35 * near), turn = roll + 11 * x;
        // The small waves have little height, so they move by a larger part of it. Both ends of the picture stay where they are.
        tall[i] = 1 + level * (1 + 1.6 * near) * (.24 * swell - .06 + .05 * Math.sin(turn));
        drift[i] = level * Math.sin(Math.PI * x) * (.011 * Math.cos(turn) - .02 * swell);
      }
    },
  };
}

type Print = { lit: HTMLCanvasElement; dim: HTMLCanvasElement; left: number; width: number };

export function createInkBeat(scene: HTMLElement, canvas: HTMLCanvasElement) {
  const root = document.documentElement, context = canvas.getContext("2d");
  const lands = [...scene.querySelectorAll<HTMLElement>(".ink-land")], pictures = new Map<string, HTMLImageElement>();
  const heights = new Float32Array(96), still = new Float32Array(96), water = createWater(96);
  let prints: Print[] = [], stale = true, unit = 1, scale = 1, before = 0;

  function picture(land: HTMLElement, part: "::before" | "::after") {
    const url = getComputedStyle(land, part).maskImage.match(/url\("?([^")]+)/)?.[1] ?? "";
    let image = pictures.get(url);
    if (!image) { image = new Image(); image.crossOrigin = "anonymous"; image.src = url; image.onload = () => { stale = true; }; pictures.set(url, image); }
    return image.complete && image.naturalWidth ? image : null;
  }

  /** Colors both sides for this theme and size, once with full color and once as the side that rests. */
  function color() {
    const box = scene.getBoundingClientRect(), style = getComputedStyle(scene), value = (name: string) => style.getPropertyValue(name).trim();
    const boxes = lands.map(land => land.getBoundingClientRect());
    unit = boxes[0].width / 860; scale = Math.min(2, devicePixelRatio || 1);
    const found = lands.map(land => [picture(land, "::before"), picture(land, "::after")]);
    if (found.flat().some(image => !image)) return false;
    canvas.width = Math.round(box.width * scale); canvas.height = Math.round((HEIGHT + HEADROOM) * unit * scale);
    const ground = value("--yy-bg"), short = Math.max(0, box.width / 2 - 797 * unit), fade = Math.min(40 * short, 120 * unit) * scale;
    prints = lands.map((_, side) => {
      const width = Math.round(boxes[side].width * scale), height = Math.round(HEIGHT * unit * scale), name = side ? "b" : "a";
      const paint = (strength: number[]) => {
        const sheet = document.createElement("canvas"), layer = document.createElement("canvas");
        sheet.width = layer.width = width; sheet.height = layer.height = height;
        const on = sheet.getContext("2d")!, under = layer.getContext("2d")!;
        for (const [part, color] of [`--${name}-body`, `--${name}`].entries()) {
          under.globalCompositeOperation = "copy"; under.globalAlpha = 1; under.drawImage(found[side][part]!, 0, 0, width, height);
          under.globalCompositeOperation = "source-in"; under.fillStyle = ground; under.fillRect(0, 0, width, height);
          under.globalCompositeOperation = "source-atop"; under.globalAlpha = strength[part]; under.fillStyle = value(color); under.fillRect(0, 0, width, height);
          on.drawImage(layer, 0, 0);
        }
        if (fade > 0) {
          const edge = side ? on.createLinearGradient(width, 0, width - fade, 0) : on.createLinearGradient(0, 0, fade, 0);
          edge.addColorStop(0, "transparent"); edge.addColorStop(1, "#000");
          on.globalCompositeOperation = "destination-in"; on.fillStyle = edge; on.fillRect(0, 0, width, height);
        }
        return sheet;
      };
      return { lit: paint([1, 1]), dim: paint([side ? .24 : .45, parseFloat(value("--rest")) / 100]), left: Math.round((boxes[side].left - box.left) * scale), width };
    });
    stale = false;
    return true;
  }

  const size = new ResizeObserver(() => { stale = true; }), theme = new MutationObserver(() => { stale = true; });
  size.observe(scene); theme.observe(root, { attributes: true });

  return {
    /** Draws one moment. Returns false while the pictures are still loading; the plain print stays up until then. */
    draw(levels: Levels, now: number) {
      if (!context || stale && !color()) return false;
      context.clearRect(0, 0, canvas.width, canvas.height);
      const column = Math.max(2, Math.round(3 * scale)), line = (WATER + HEADROOM) * unit * scale;
      const seconds = Math.min(.05, Math.max(0, now - before) / 1000);
      before = now;
      for (const [side, { lit, dim, left, width }] of prints.entries()) {
        const level = side ? levels.right : levels.left, rest = side ? levels.left : levels.right;
        if (side) water.step(levels.spectrum, levels.kick, level, seconds); else if (level > .002) swell(levels.spectrum, levels.kick, level, heights.length, heights);
        const rows = side ? water.tall : heights, drift = side ? water.drift : still;
        const from = Math.max(0, -left), to = Math.min(width, canvas.width - left);
        for (const [sheet, alpha] of [[dim, 1], [lit, 1 - rest]] as const) {
          if (sheet === dim ? rest < .004 : alpha < .004) continue;
          context.globalAlpha = alpha;
          for (let x = from; x < to; x += column) {
            const wide = level > .002 ? Math.min(column, to - x) : to - x;
            const place = Math.max(0, Math.min(1, side ? (x + wide / 2) / width : 1 - (x + wide / 2) / width)) * (heights.length - 1);
            const low = Math.floor(place), high = Math.min(heights.length - 1, low + 1);
            const at = (list: Float32Array) => list[low] + (list[high] - list[low]) * (place - low), tall = level > .002 ? at(rows) : 1;
            const source = level > .002 ? Math.max(0, Math.min(width - wide, x - at(drift) * width)) : x;
            context.drawImage(sheet, source, 0, wide, sheet.height, left + x, line - WATER / HEIGHT * sheet.height * tall, wide, sheet.height * tall);
            if (level <= .002) break;
          }
        }
      }
      return true;
    },
    destroy() { size.disconnect(); theme.disconnect(); },
  };
}
