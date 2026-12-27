// Measures the main pages in a real browser in Dark, Light and both Mono looks, wide and on a phone: words, hints in empty
// fields and focus rings. In Mono it also measures the edges of controls, and wants what is chosen to be inverted and nothing
// to have a color. Parts that open on demand are opened.
// A button that cannot be used yet needs words of 4.5:1 too, because they often say what to do first.
// Not measured: words over a picture or a gradient, other controls that cannot be used, and what is inside pictures.
// frame-browser.mjs says how to start it. Names after the command run only the pages that contain them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { LOOKS, SLOW, choose, pause, run } from '../frame-browser.mjs';

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const press = (page, name) => page.getByRole('button', { name }).first().click(SLOW);
const PAGES = {
  '/': null, '/listen': null, '/listen?mode=open': null, '/preference-tuning/quick': null, '/graph-viewer': null, '/music-library': null, '/shootout?tab=rankings': null, '/you': null, '/my-data': null,
  '/version': page => page.locator('.site-settings-menu > summary').first().click(), '/shortcuts': null, '/glossary': null, '/curve-credits': null, '/android': null, '/privacy': null, '/wallpapers': null, '/there-is-no-such-page': null,
  '/shootout?tab=targets': null, '/shootout?tab=upload': null, '/shootout?tab=eqs': null, '/shootout?tab=measurements': null, '/shootout?tab=profile': null, '/shootout?tab=rankings&view=presets': null, '/listen?mode=personal': null, '/eq-compare': null, '/share-shootout': null,
  '/preference-tuning/guided': null, '/ear-tuning': null, '/community-preferences': null, '/account-sync': null, '/test-history': null, '/glossary/methodology': null, '/glossary/eq-fitting': null, '/glossary/iem-measurement': null,
  '/preference-tuning': async page => { await press(page, 'Choose your headphones'); await press(page, /use my (measurement )?file/i); await page.waitForSelector('.measurement-editor', SLOW); },
  '/shootout?tab=rankings#sharing': async page => { await press(page, /sharing choices/i); await page.waitForSelector('.vote-data-dialog', SLOW); await pause(400); },
  '/shootout?tab=music': async page => { await press(page, /suggest (a )?song/i); await pause(400); },
  '/miscellaneous': async page => { await page.locator('summary, button').filter({ hasText: /wallpapers/i }).first().click(SLOW); await pause(400); },
};

/** Runs in the page. */
function survey({ mono }) {
  const paint = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const rgba = text => {
    const parts = text.match(/^(rgba?|color\(srgb) ?\(?([^)]*)\)/);
    if (parts) { const [r, g, b, a = '1'] = parts[2].split(/[\s,/]+/).filter(Boolean), size = parts[1].startsWith('rgb') ? 1 : 255; return [r * size, g * size, b * size, +a]; }
    paint.clearRect(0, 0, 1, 1); paint.fillStyle = text; paint.fillRect(0, 0, 1, 1); const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255];
  };
  const over = (top, under) => under.map((value, i) => top[i] * top[3] + value * (1 - top[3]));
  const light = color => { const [r, g, b] = color.map(value => (value /= 255) <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const ratio = (a, b) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); };
  /** What is drawn behind an element's content, or null over a picture. */
  const ground = node => {
    const layers = []; let base = null;
    for (let item = node; item; item = item.parentElement) { const style = getComputedStyle(item); if (style.backgroundImage !== 'none') return null; const color = rgba(style.backgroundColor); if (color[3] >= .999) { base = color.slice(0, 3); break; } if (color[3]) layers.push(color); }
    return layers.reduceRight((under, color) => over(color, under), base ?? rgba(getComputedStyle(document.documentElement).colorScheme === 'dark' ? 'rgb(18,18,18)' : 'rgb(255,255,255)').slice(0, 3));
  };
  const seen = node => { // a flat line in a graph has no height
    const { width, height } = node.getBoundingClientRect(), drawn = node instanceof SVGElement ? Math.max(width, height) : Math.min(width, height);
    return drawn > 2 && node.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const name = node => node.tagName.toLowerCase() + [...node.classList].slice(0, 2).map(item => '.' + item).join('') + ' "' + (node.getAttribute('aria-label') ?? node.innerText ?? node.placeholder ?? '').trim().replace(/\s+/g, ' ').slice(0, 30) + '"';
  const problems = [], all = [...document.body.querySelectorAll('*')];
  for (const field of document.querySelectorAll('input[placeholder], textarea[placeholder]')) if (seen(field) && !field.disabled && !field.value) {
    const behind = ground(field), hint = getComputedStyle(field, '::placeholder'), color = rgba(hint.color); if (!behind) continue;
    color[3] *= hint.opacity; const value = ratio(over(color, behind), behind); if (value < 4.5) problems.push(`hint ${value.toFixed(2)} ${name(field)}`);
  }
  for (const box of document.querySelectorAll('input[type=checkbox], input[type=radio]')) if (box.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && getComputedStyle(box).clipPath === 'none' && getComputedStyle(box).clip === 'auto') {
    const { width, height } = box.getBoundingClientRect(); if (Math.min(width, height) > 1 && Math.min(width, height) < 10) problems.push(`box of ${width.toFixed(0)} px ${name(box.closest('label') ?? box)}`);
  }
  for (const button of document.querySelectorAll('button:disabled')) if (seen(button) && button.innerText.trim().length > 1) {
    const behind = ground(button), outside = ground(button.parentElement); if (!behind || !outside) continue;
    let faded = 1; for (let item = button; item; item = item.parentElement) faded *= getComputedStyle(item).opacity;
    const words = over(rgba(getComputedStyle(button).color), behind), value = ratio(over([...words, faded], outside), over([...behind, faded], outside));
    if (value < 4.5) problems.push(`unavailable ${value.toFixed(2)} ${name(button)}`);
  }
  if (mono) {
    if (getComputedStyle(document.documentElement).filter !== 'none') problems.push('a filter lies over the whole page');
    for (const control of document.querySelectorAll('input:not([type=range],[type=hidden],[type=checkbox],[type=radio]), select, textarea, button')) if (seen(control) && !control.disabled && control.ariaDisabled !== 'true') {
      const style = getComputedStyle(control), outside = ground(control.parentElement), edge = parseFloat(style.borderTopWidth) && style.borderTopStyle !== 'none' ? rgba(style.borderTopColor) : null, fill = rgba(style.backgroundColor);
      if (!outside || style.backgroundImage !== 'none' || !(edge?.[3] || fill[3])) continue; // only words: they are measured as text
      const line = rgba(style.boxShadow.match(/^(\S.*?\)) 0px 0px 0px [1-9]/)?.[1] ?? 'transparent'); // an edge can be drawn as a shadow without blur
      const best = Math.max(line[3] ? ratio(over(line, outside), outside) : 0, edge ? ratio(over(edge, outside), outside) : 0, ratio(over(fill, outside), outside)); if (best < 3 && best > 1.01) problems.push(`edge ${best.toFixed(2)} ${name(control)}`);
    }
    for (const node of document.querySelectorAll('[aria-pressed=true], [aria-selected=true], [aria-current=page]:not(.yy-brand), [role=radio][aria-checked=true], label:has(> input[type=radio]:checked)')) if (seen(node) && node.innerText?.trim()) { // an icon alone shows its state by its shape
      const dot = node.querySelector(':scope > input[type=radio]'); if (dot && seen(dot) && +getComputedStyle(dot).opacity || node.querySelector('img, canvas, .jb-art')) continue; // the browser's own filled circle, or a picture with a frame
      const outside = ground(node.parentElement), inside = ground(node); if (!outside || !inside) continue;
      const value = ratio(inside, outside); if (value < 3) problems.push(`chosen, but not inverted: ${value.toFixed(2)} ${name(node)}`);
    }
    const plain = new Map(), gray = node => { for (let item = node; item && item !== document.documentElement; item = item.parentElement) { if (!plain.has(item)) plain.set(item, getComputedStyle(item).filter.includes('grayscale(1)')); if (plain.get(item)) return true; } return false; };
    for (const node of all) {
      if (!seen(node) || gray(node)) continue; const style = getComputedStyle(node), words = [...node.childNodes].some(child => child.nodeType === 3 && child.data.trim()), used = [...(words ? [['words', style.color]] : []), ['background', style.backgroundColor], ...(style.backgroundImage.match(/(?:rgba?|oklch|oklab|color|hsla?)\([^()]*\)/g) ?? []).map(color => ['background picture', color]), ...(style.boxShadow.match(/(?:rgba?|oklch|oklab|color)\([^()]*\)/g) ?? []).map(color => ['shadow', color])];
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(style[`border${side}Width`]) && style[`border${side}Style`] !== 'none') used.push(['border', style[`border${side}Color`]]);
      if (node instanceof SVGElement && !(node instanceof SVGSVGElement)) for (const part of ['fill', 'stroke']) if (/^(rgb|ok|color|hsl)/.test(style[part])) used.push([part, style[part]]);
      for (const [part, color] of used) { const [r, g, b, a] = rgba(color); if (a > .02 && Math.max(r, g, b) - Math.min(r, g, b) > 4) problems.push(`color ${part} ${color} ${name(node)}`); }
    }
  }
  return [...new Set(problems)];
}

/** Tabs through the page and measures each focus ring against what lies around it. */
async function rings(page, steps) {
  const weak = new Set(); await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  for (let step = 0; step < steps; step++) {
    await page.keyboard.press('Tab');
    const found = await page.evaluate(() => {
      const node = document.activeElement; if (!node || node === document.body) return 'end';
      const numbers = text => { const parts = text.match(/^(rgba?|color\(srgb) ?\(?([^)]*)\)/); if (!parts) return null; const [r, g, b, a = '1'] = parts[2].split(/[\s,/]+/).filter(Boolean), size = parts[1].startsWith('rgb') ? 1 : 255; return [r * size, g * size, b * size, +a]; };
      const light = color => { const [r, g, b] = color.map(value => (value /= 255) <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }, ratio = (a, b) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); };
      const near = [node, node.closest('label'), node.parentElement, node.nextElementSibling, node.closest('fieldset, li, summary')].filter(Boolean);
      const drawn = item => { const style = getComputedStyle(item), found = []; if (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 1) found.push(style.outlineColor); for (const [, color] of style.boxShadow.matchAll(/((?:rgba?|color|ok\w+)\([^()]*\)) 0px 0px 0px [1-9]/g)) found.push(color); return found.map(numbers).filter(color => color?.[3] > .1); };
      const holder = near.find(item => drawn(item).length), called = `"${(node.getAttribute('aria-label') ?? node.innerText ?? '').trim().replace(/\s+/g, ' ').slice(0, 30)}"`; if (!holder) return node.matches('video, audio, iframe') ? null : `no focus ring ${node.tagName.toLowerCase()} ${called}`;
      const style = getComputedStyle(holder), inside = style.outlineStyle !== 'none' && parseFloat(style.outlineOffset) < 0; let around = null;
      for (let item = inside ? holder : holder.parentElement; item; item = item.parentElement) { const own = getComputedStyle(item); if (own.backgroundImage !== 'none') return null; const color = numbers(own.backgroundColor); if (!color) return null; if (color[3] > .9) { around = color; break; } }
      if (!around) return null; const value = Math.max(...drawn(holder).map(ring => ratio(ring.slice(0, 3), around.slice(0, 3))));
      return value < 3 ? `focus ring ${value.toFixed(2)} ${holder.tagName.toLowerCase()} ${called}` : null;
    });
    if (found === 'end') break; if (found) weak.add(found);
  }
  return [...weak];
}

await run(Object.fromEntries(Object.entries(PAGES).map(([path, prepare]) => [path, async open => {
  const page = await open(path, { width: 1440, height: 900, look: 'dark' }), problems = []; await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
  if (prepare) await prepare(page); await page.addStyleTag({ content: '*, ::before, ::after { transition: none !important; animation-duration: 1ms !important; }' }).catch(() => {}); await page.evaluate(axe);
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 }); await pause(150);
    for (const look of Object.keys(LOOKS)) {
      await choose(page, look); if (look === 'mono-white' && !await page.evaluate(() => document.documentElement.dataset.monoGround)) continue;
      const text = await page.evaluate(async () => { const { violations } = await window.axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] }, resultTypes: ['violations'] }); return violations.flatMap(item => item.nodes).map(node => { const { contrastRatio, fgColor, bgColor } = node.any[0].data; return `words ${contrastRatio} ${fgColor} on ${bgColor} ${node.target.join(' ').slice(-70)} "${node.html.replace(/<[^>]*>/g, '').trim().slice(0, 30)}"`; }); });
      const found = [...text, ...await page.evaluate(survey, { mono: look.startsWith('mono') }), ...(width === 1440 && look !== 'mono-white' ? await rings(page, 30) : [])];
      problems.push(...found.map(line => `${look} ${width}: ${line}`));
    }
  }
  const looks = Object.keys(LOOKS).map(look => problems.filter(line => line.startsWith(look + ' '))); // every look gets its share of the list
  if (problems.length) assert.fail([looks.map((lines, i) => `${lines.length} in ${Object.keys(LOOKS)[i]}`).join(', '), ...looks.flatMap(lines => lines.slice(0, 14))].join('\n'));
}])), { atOnce: 3 });
