// Mono is black and white by its own values, with no filter over the page. This reads the style sources:
//   1. the value of every site-wide name on the black ground and on the white one, and their contrast;
//   2. rules written for Mono: no color, no shade that fits only one ground, no soft gradient, no gray fill for what is chosen;
//   3. every other rule: a written-out color has its Mono value beside it, as in color: var(--yy-mono-dim, #93a5b5).
// Names after the command limit parts 2 and 3 to style files that contain them. How the pages look is measured in a browser by
// the theme contrast check.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import postcss from 'postcss';

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8');
const files = readdirSync(new URL('../../../site', import.meta.url), { recursive: true }).map(name => 'site/' + name);
// site-light-pages.css is written by scripts/build/generate-light-overrides.py, for Light only.
const styles = files.filter(name => name.endsWith('.css') && !name.endsWith('/site-light-pages.css') && !name.startsWith('site/vendor/'));
const sheet = path => postcss.parse(read(path), { from: path });
/** Splits at commas that are not inside brackets. */
const split = text => { const parts = ['']; let depth = 0; for (const letter of text) { depth += letter === '(' ? 1 : letter === ')' ? -1 : 0; if (letter === ',' && !depth) parts.push(''); else parts[parts.length - 1] += letter; } return parts.map(part => part.trim()).filter(Boolean); };

// Colors
const NAMED = { black: [0, 0, 0, 1], white: [255, 255, 255, 1], gray: [128, 128, 128, 1], grey: [128, 128, 128, 1], silver: [192, 192, 192, 1] }, COLORED = /\b(red|blue|green|yellow|orange|purple|pink|gold|teal|navy|cyan|magenta|brown|crimson|tomato|coral|salmon|khaki|indigo|violet|aqua|lime|maroon|olive|beige|ivory)\b/i;
const hex = digits => { const long = digits.length < 6 ? [...digits].map(digit => digit + digit).join('') : digits; return [0, 2, 4, 6].map(at => long.slice(at, at + 2)).map((pair, i) => i < 3 ? parseInt(pair, 16) : pair ? parseInt(pair, 16) / 255 : 1); };
const part = (text, full) => text.endsWith('%') ? parseFloat(text) / 100 * full : parseFloat(text);
/** The value without the names Mono sets. The old value behind such a name never shows in Mono; behind any other name it can. */
function bare(value, known = () => true) {
  let out = '', from = 0;
  for (let at = value.indexOf('var('); at >= 0; at = value.indexOf('var(', from)) {
    let end = at + 4, depth = 1, comma = 0; for (; depth && end < value.length; end++) { if (value[end] === '(') depth++; else if (value[end] === ')') depth--; else if (value[end] === ',' && depth === 1) comma ||= end; }
    out += value.slice(from, at) + (comma && !known(value.slice(at + 4, comma).trim()) ? bare(value.slice(comma + 1, end - 1), known) : ''); from = end;
  }
  return out + value.slice(from);
}
/** Every color written out in a value, as red, green, blue and strength. An unknown notation counts as a color. */
function literals(value, known) {
  const plain = bare(value, known), found = [];
  for (const [text, digits] of plain.matchAll(/#([0-9a-f]{3,8})\b/gi)) found.push([text, hex(digits)]);
  for (const [text, name, inside] of plain.matchAll(/\b(rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(([^()]*)\)/gi)) {
    const [r, g, b, a = '1'] = inside.split(/[\s,/]+/).filter(Boolean), short = name.toLowerCase(); if (!b) { found.push([text, [255, 0, 0, 1]]); continue; } // made from a name that holds numbers: nobody can tell
    if (short.startsWith('rgb')) found.push([text, [part(r, 255), part(g, 255), part(b, 255), part(a, 1)]]);
    else if (short.startsWith('hsl')) found.push([text, parseFloat(g) ? [255, 0, 0, part(a, 1)] : [part(b, 255), part(b, 255), part(b, 255), part(a, 1)]]);
    else found.push([text, short === 'oklch' && !parseFloat(g) ? [128, 128, 128, part(a, 1)] : [255, 0, 0, part(a, 1)]]);
  }
  const words = plain.replace(/["'][^"']*["']|url\([^)]*\)|--[\w-]+/g, '');
  for (const [name, color] of Object.entries(NAMED)) if (new RegExp(`(^|[\\s,(])${name}($|[\\s,)])`, 'i').test(words)) found.push([name, color]);
  if (COLORED.test(words)) found.push([words.match(COLORED)[0], [255, 0, 0, 1]]);
  return found;
}
const colored = ([r, g, b, a]) => a > 0 && Math.max(r, g, b) - Math.min(r, g, b) > 4;
const light = color => { const [r, g, b] = color.map(value => (value /= 255) <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const ratio = (a, b) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); };

// 1. The values on <html>, worked out as a browser does: by strength of the selector, then by order of loading.
const order = [...read('site/app/layout.tsx').matchAll(/^import "(.+\.css)";/gm)].map(([, name]) => name.replace('@/', 'site/').replace('./', 'site/app/')).filter(name => styles.includes(name));
assert.ok(order.includes('site/components/kit/theme.css') && order.includes('site/app/accent.css'), 'The layout loads the theme.');
const ROOT = /^(html)?((?::root|\[[^\]]+\]|:not\(\[[^\]]+\]\))*)$/;
function rootValues(attributes) {
  const values = new Map(), has = test => { const [, name, wanted] = test.match(/^\[([\w-]+)(?:=["']?([\w-]+)["']?)?\]$/) ?? []; return name in attributes && (wanted === undefined || attributes[name] === wanted); };
  for (const name of order) sheet(name).walkRules(rule => {
    if (rule.parent.type === 'atrule') return; // Print, high contrast and similar have checks of their own.
    let strength = -1;
    for (const selector of split(rule.selector)) { const match = selector.match(ROOT); if (!selector || !match) continue; const tests = match[2].match(/:root|:not\([^)]*\)|\[[^\]]+\]/g) ?? [];
      if (tests.every(test => test === ':root' || (test.startsWith(':not(') ? !has(test.slice(5, -1)) : has(test)))) strength = Math.max(strength, tests.length * 10 + (match[1] ? 1 : 0)); }
    if (strength >= 0) rule.walkDecls(({ prop, value }) => { const old = values.get(prop); if (!old || strength >= old.strength) values.set(prop, { value, strength, from: name }); });
  });
  const solve = value => value.replace(/var\((--[\w-]+)(?:,((?:[^()]|\([^()]*\))*))?\)/g, (_, name, fallback) => values.has(name) ? solve(values.get(name).value) : fallback ? solve(fallback) : '');
  return { names: [...values.keys()], get: name => values.has(name) ? solve(values.get(name).value).trim() : undefined, from: name => values.get(name)?.from };
}
const names = text => text.trim().split(/\s+/), roles = suffix => ['teal', 'blue', 'violet', 'red', 'amber', 'green'].map(role => `--workbench-${role}${suffix}`);
const ROLES = {
  ground: [...names('--yy-bg --yy-glass --yy-menu --yy-accent-ink --yy-main-ink --workbench-page --workbench-surface --workbench-soft'), ...roles('-wash')],
  ink: [...names('--yy-text --yy-accent --yy-main --yy-line-strong --yy-danger --yy-a --yy-a-text --yy-b --yy-b-text --yy-tone-wheel --workbench-ink --workbench-line-bright --workbench-teal-ink --workbench-blue-ink'), ...roles(''), ...roles('-edge')],
  dim: names('--yy-text-dim --workbench-muted'), faint: ['--yy-text-faint'], line: names('--yy-line --workbench-line'), grid: names('--yy-grid --workbench-grid'), wash: names('--yy-glass-strong --workbench-selected'),
};
const problems = [], need = (fine, message) => { if (!fine) problems.push(message); };
const LOOKS = {
  'white on black': [{ 'data-site-theme': 'mono' }, { ground: '#000', ink: '#fff', dim: '#e0e0e0', faint: '#bdbdbd', line: '#8c8c8c', grid: '#4d4d4d', wash: '#262626', scheme: 'dark' }],
  'black on white': [{ 'data-site-theme': 'mono', 'data-mono-ground': 'white' }, { ground: '#fff', ink: '#000', dim: '#262626', faint: '#4a4a4a', line: '#6b6b6b', grid: '#b3b3b3', wash: '#d9d9d9', scheme: 'light' }],
};
const inMono = new Set();
for (const [look, [attributes, wanted]] of Object.entries(LOOKS)) {
  const root = rootValues(attributes); root.names.forEach(name => inMono.add(name)); const color = role => hex(wanted[role].slice(1)).slice(0, 3);
  for (const [role, list] of Object.entries(ROLES)) for (const name of list) { const [found] = literals(root.get(name) ?? ''); need(found && String(found[1]) === String(hex(wanted[role].slice(1))), `${look}: ${name} is ${found?.[0] ?? 'missing'} instead of ${wanted[role]} (${root.from(name)}).`); }
  for (const name of ['--yy-a-soft', '--yy-b-soft']) need(root.get(name) === 'transparent', `${look}: ${name} is ${root.get(name)} instead of transparent.`);
  for (const name of ['--yy-shadow', '--yy-tone-wheel-middle']) need(root.get(name) === 'none', `${look}: ${name} is ${root.get(name)} instead of none.`);
  need(root.get('color-scheme') === wanted.scheme, `${look}: menus and scroll bars of the browser are ${root.get('color-scheme')} instead of ${wanted.scheme}.`);
  need((root.get('--yy-chevron') ?? '').includes(`stroke='%23${wanted.ink.slice(1)}'`), `${look}: the arrow of a select cannot be seen.`);
  need(!root.get('filter') || root.get('filter') === 'none', `${look}: a filter lies over the whole page.`);
  for (const name of root.names) for (const [text, value] of literals(root.get(name))) need(!colored(value), `${look}: ${name} still has the color ${text} (${root.from(name)}).`);
  const least = { ink: 21, dim: 7, faint: 7, line: 3 }; for (const [role, needed] of Object.entries(least)) need(ratio(color(role), color('ground')) >= needed - .01, `${look}: ${role} on the ground is under ${needed} to 1.`);
  need(ratio(color('ink'), color('wash')) >= 7, `${look}: words under the pointer are under 7 to 1.`);
}

// 2. Rules written for Mono
const wanted = process.argv.slice(2), scanned = new Set(); let count = 0;
const CHOSEN = /\[aria-(?:pressed|selected|checked)=["']?true["']?\]|\[aria-current[^\]]*\]|:checked|\.(?:active|selected|is-active)\b/, WASH = /var\(--(?:yy-glass(?:-strong)?|yy-bg|workbench-(?:selected|soft|surface|[a-z]+-wash))\b/;
const outsideNot = selector => { let text = selector, before; do { before = text; text = text.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, ''); } while (text !== before); return text; };
/** True if two neighboring colors of a gradient differ and blend into each other. */
const soft = value => [...value.matchAll(/(repeating-)?(?:linear|radial|conic)-gradient\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g)].some(([, , inside]) => {
  const stops = split(inside).filter(stop => !/^(to |from |at |circle|ellipse|closest|farthest|-?[\d.]+(deg|turn|rad)$)/.test(stop)).map(stop => { const color = stop.match(/^(?:[\w-]+\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|[^\s]+)/)[0]; return { color, places: split(stop.slice(color.length).trim().replace(/\s+(?![^()]*\))/g, ',')) }; });
  return stops.some((stop, at) => at && stop.color !== stops[at - 1].color && !(stop.places.length && stop.places[0] === stops[at - 1].places.at(-1)) && !(stop.places[0] === '0'));
});
for (const name of styles.filter(path => !wanted.length || wanted.some(part => path.includes(part)))) sheet(name).walkRules(rule => {
  const mono = split(rule.selector).map(outsideNot).filter(selector => /\[data-site-theme=["']?mono["']?\]/.test(selector)); if (!mono.length) return;
  count++; scanned.add(name); const oneGround = mono.every(selector => /\[data-mono-ground/.test(selector)), chosen = mono.some(selector => { const last = selector.split(/[\s>+~]+(?![^()]*\))/).at(-1); return CHOSEN.test(last) && !last.includes('::'); });
  rule.each(node => {
    if (node.type !== 'decl' || node.prop.startsWith('--yy-mono-')) return; const { prop, value } = node, say = text => problems.push(`${name}:${node.source.start.line} ${prop}: ${value.slice(0, 70)}: ${text}`);
    for (const [, digits] of value.matchAll(/%23([0-9a-f]{3,8})\b/gi)) if (colored(hex(digits))) say('a picture with a color');
    if (/^mask|^-webkit-mask/.test(prop)) return;
    for (const [text, color] of literals(value.replace(/url\("[^"]*"\)/g, ''))) {
      if (colored(color)) say(`the color ${text}`); else if (color[3] >= .999 && !oneGround) say(`${text} fits only one ground, use a name`); else if (color[3] < .999 && color[0] > 200) say(`see-through white ${text}`);
    }
    if (soft(value)) say('a soft gradient');
    if (chosen && /^background(-color)?$/.test(prop) && WASH.test(value)) say('what is chosen is white with black words, not gray');
  });
});

// 3. All other rules that reach Mono. Parts of pictures keep their colors, because their wrapper gets the gray filter in Mono.
const PICTURES = { // wrapper: the file that holds nothing but this picture, if there is one
  '.podium-stage': 'site/components/personal-podium.css', '.companion-models': '', '.companion-app-icons': '', '.theme-tile-art': '', '.jb-icon': '',
};
const LEFT_OUT = /\.jb-wheel-key(?![\w-])|\.graph-wheel(?![\w-])/; // the key of a colored wheel, which Mono does not show, and a color chooser
const LIGHT_ONLY = /:not\(\[data-site-theme=["']?mono["']?\]\)|\[data-paper\]/; // data-paper: components/track-waveform.tsx, on white paper in Light
const reaches = selector => !LIGHT_ONLY.test(selector) && !/\[data-site-theme=["']?light/.test(outsideNot(selector)), drawn = selector => LEFT_OUT.test(selector) || Object.keys(PICTURES).some(wrapper => new RegExp(`\\${wrapper}(?![\\w-])`).test(selector));
let others = 0; const gray = new Set();
for (const name of styles) sheet(name).walkRules(rule => { if (/\[data-site-theme=["']?mono/.test(outsideNot(rule.selector)) && rule.some(node => node.prop === 'filter' && /grayscale\(1\)/.test(node.value))) for (const wrapper of Object.keys(PICTURES)) if (new RegExp(`\\${wrapper}(?![\\w-])`).test(rule.selector)) gray.add(wrapper); });
for (const name of styles.filter(path => !wanted.length || wanted.some(part => path.includes(part)))) sheet(name).walkDecls(node => {
  const rule = node.parent, { prop, value } = node; if (rule.type !== 'rule' || /^(-webkit-)?mask/.test(prop) || Object.values(PICTURES).includes(name)) return;
  let frame = false; for (let above = rule.parent; above.type !== 'root'; above = above.parent) { if (/font-face|property/.test(above.name) || /\bprint\b|forced-colors:\s*active/.test(above.params)) return; if (/keyframes$/.test(above.name)) frame = true; }
  const parts = split(rule.selector); if (!frame && (!parts.some(reaches) || parts.every(part => /\[data-site-theme=["']?mono/.test(outsideNot(part))) || parts.every(drawn))) return;
  if (prop.startsWith('--') && parts.some(part => ROOT.test(part))) return; // part 1
  if (/^(border(-(top|right|bottom|left|block|inline)(-(start|end))?)?|outline|column-rule)$/.test(prop) && /^var\(--yy-mono-(?!none)[^,]*,/.test(value)) problems.push(`${name}:${node.source.start.line} ${prop}: ${value.slice(0, 60)}: only a color is left in Mono, so the line has no width; write 1px solid var(--yy-mono-..., old color)`);
  others++; const found = literals(value.replace(/url\((?:"[^"]*"|'[^']*'|[^)]*)\)/g, ''), used => inMono.has(used)).find(([, color]) => color[3] > 0 && (colored(color) || !/shadow|^filter$/.test(prop) || color[0] > 128));
  if (found) problems.push(`${name}:${node.source.start.line} ${prop}: ${value.slice(0, 60)}: ${found[0]} reaches Mono, write var(--yy-mono-..., ${found[0]}) or use a name`);
});
if (!wanted.length) for (const wrapper of Object.keys(PICTURES)) need(gray.has(wrapper), `${wrapper}: this picture has no gray filter in Mono.`);

// 4. The dashes of a button that cannot be used are an outline, like the focus ring. They must leave the ring alone, because
// a button marked with aria-disabled keeps the keyboard focus.
sheet('site/components/kit/theme.css').walkRules(rule => {
  if (/aria-disabled/.test(rule.selector) && rule.nodes.some(node => node.prop === 'outline')) need(split(rule.selector).every(part => part.endsWith(':where(:not(:focus-visible))')), `site/components/kit/theme.css:${rule.source.start.line} hides the focus ring of a button that cannot be used; end the selector with :where(:not(:focus-visible))`);
});

for (const name of files.filter(path => /\.(css|ts|tsx|mjs)$/.test(path) && (!wanted.length || wanted.some(part => path.includes(part))))) if (/(?:html|:root)?\[data-site-theme=["']?mono["']?\]\s*\{[^{}]*filter\s*:\s*(?!none)/.test(read(name))) problems.push(`${name}: a filter over the whole page`);
if (problems.length) { console.error([`Mono theme: ${problems.length} problems`, ...problems].join('\n  ')); process.exit(1); }
console.log(`Mono theme passed: ${ROLES.ground.length + ROLES.ink.length + 9} values on two grounds, ${count} rules for Mono in ${scanned.size} files, ${others} other values.`);
