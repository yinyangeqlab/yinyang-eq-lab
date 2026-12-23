"""Generate light-theme counterparts for hard-coded dark-theme colours in a stylesheet.

Each colour keeps its hue; OKLCH lightness is flipped (L' = 1.17 - L), so dark panels become light
tints and light text becomes dark ink. Only colour-bearing declarations are emitted, under
[data-site-theme="light"], inside the same @media/@supports blocks.

  python3 scripts/build/generate-light-overrides.py --build   rebuild site/app/site-light-pages.css
  python3 scripts/build/generate-light-overrides.py --check   fail if that file and the generator disagree
  python3 scripts/build/generate-light-overrides.py FILE [SELECTOR_REGEX]   print rules for one stylesheet"""
import math, re, sys

PROPS = re.compile(r'^(color|background|background-color|background-image|border(-(top|right|bottom|left|block|inline)(-start|-end)?)?(-color)?|outline(-color)?|fill|stroke|accent-color|caret-color|text-decoration-color|column-rule-color|scrollbar-color|--[\w-]+)$')
HEX = re.compile(r'#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b')
RGB = re.compile(r'rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)\s*(?:[,/]\s*([\d.]+%?))?\s*\)')

def lin(c): return c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4
def delin(c): return 12.92*c if c <= .0031308 else 1.055*c**(1/2.4)-.055
def to_oklch(r, g, b):
    r, g, b = lin(r), lin(g), lin(b)
    l = .4122214708*r+.5363325363*g+.0514459929*b; m = .2119034982*r+.6806995451*g+.1073969566*b; s = .0883024619*r+.2817188376*g+.6299787005*b
    l, m, s = (x**(1/3) if x > 0 else 0 for x in (l, m, s))
    L = .2104542553*l+.7936177850*m-.0040720468*s; A = 1.9779984951*l-2.4285922050*m+.4505937099*s; B = .0259040371*l+.7827717662*m-.8086757660*s
    return L, math.hypot(A, B), math.atan2(B, A)
def from_oklch(L, C, H):
    A, B = C*math.cos(H), C*math.sin(H)
    l = (L+.3963377774*A+.2158037573*B)**3; m = (L-.1055613458*A-.0638541728*B)**3; s = (L-.0894841775*A-1.2914855480*B)**3
    r = 4.0767416621*l-3.3077115913*m+.2309699292*s; g = -1.2684380046*l+2.6097574011*m-.3413193965*s; b = -.0041960863*l-.7034186147*m+1.7076147010*s
    return tuple(min(1, max(0, delin(min(1, max(0, x))))) for x in (r, g, b))
def flip(r, g, b):
    L, C, H = to_oklch(r/255, g/255, b/255)
    L2 = min(.985, max(.14, 1.17 - L))
    C2 = C*(.55 if L2 > .85 else .9)
    for _ in range(20):  # keep inside sRGB by reducing chroma
        rr, gg, bb = from_oklch(L2, C2, H)
        if all(0 <= v <= 1 for v in (rr, gg, bb)): break
        C2 *= .9
    return tuple(round(v*255) for v in from_oklch(L2, C2, H))
def hexflip(m):
    h = m.group(1)
    if len(h) in (3, 4): h = ''.join(c*2 for c in h)
    r, g, b = (int(h[i:i+2], 16) for i in (0, 2, 4))
    alpha = h[6:8] if len(h) == 8 else ''
    r, g, b = flip(r, g, b)
    return '#%02x%02x%02x%s' % (r, g, b, alpha)
def rgbflip(m):
    r, g, b = flip(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    return f'rgb({r} {g} {b} / {m.group(4)})' if m.group(4) else f'rgb({r} {g} {b})'
def convert(value):
    if 'light-dark(' in value or 'var(' in value and not HEX.search(value) and not RGB.search(value): return None
    out = RGB.sub(rgbflip, HEX.sub(hexflip, value))
    return out if out != value else None

def blocks(css):
    """Yield (preludes, selector, declarations) for style rules, tracking @media/@supports nesting."""
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    i, stack, buf = 0, [], ''
    while i < len(css):
        ch = css[i]
        if ch == '{':
            head = buf.strip(); buf = ''
            if head.startswith('@') and not head.startswith(('@font-face', '@keyframes', '@property')):
                stack.append(head); i += 1; continue
            depth, j = 1, i+1
            while depth and j < len(css):
                depth += {'{': 1, '}': -1}.get(css[j], 0); j += 1
            body = css[i+1:j-1]
            if not head.startswith('@'): yield list(stack), head, body
            i = j; continue
        if ch == '}':
            if stack: stack.pop()
            buf = ''; i += 1; continue
        buf += ch; i += 1

def prefix(selector):
    parts = []
    for s in selector.split(','):
        s = s.strip()
        if not s: continue
        if s.startswith((':root', 'html')): parts.append(re.sub(r'^(:root|html)', r'\1[data-site-theme="light"]', s, count=1))
        else: parts.append('[data-site-theme="light"] ' + s)
    return ', '.join(parts)

def generate(path, only=None):
    out = []
    for preludes, selector, body in blocks(open(path).read()):
        if only and not re.search(only, selector): continue
        decls = []
        for d in body.split(';'):
            if ':' not in d: continue
            prop, val = d.split(':', 1); prop = prop.strip(); val = val.strip()
            if PROPS.match(prop) and (new := convert(val)): decls.append(f'{prop}:{new}')
            elif prop == 'color-scheme' and 'dark' in val: decls.append('color-scheme:light')
        if decls:
            rule = f'{prefix(selector)}{{{";".join(decls)}}}'
            for p in reversed(preludes): rule = f'{p}{{{rule}}}'
            out.append(rule)
    return out

# The stylesheets site/app/site-light-pages.css is built from, in order, with an optional selector filter.
# My Data, Sync & Devices and the device list were removed on 2026-12-12: their styles now use the kit theme
# variables, which already change with the theme, so generated counterparts would override them with the old
# teal palette. Do not add them back.
OUTPUT = 'site/app/site-light-pages.css'
SOURCES = [
    ('site/app/curve-credits/style.css', None),
    ('site/app/android/style.css', None),
    # The Headphones and Targets upload forms, including their file drops and saved attachments.
    ('site/app/globals.css', r'upload-form|drop-zone|measurement-drop|saved-measurement-file|channel-match-settings'),
]
HEADER = """/* Light-theme counterparts for pages that still use only dark colours: Targets & Credits, Android and the upload forms.
   Generated by scripts/build/generate-light-overrides.py --build (hue kept, OKLCH lightness flipped),
   then checked with a contrast audit. Rebuild after changing colours in the listed stylesheets, and do
   not edit by hand: --check fails when this file and the generator disagree. */
"""
FOOTER = """/* My Data, Sync & Devices and the device list no longer need counterparts here: since 2026-12-12 their own
   styles use the kit theme variables, which change with the theme (components/account-presentation.css). */
"""

def build():
    parts = [HEADER]
    for path, only in SOURCES:
        rules = generate(path, only)
        if rules: parts.append(f'/* {path} ({len(rules)} rules) */\n' + '\n'.join(rules) + '\n')
    parts.append(FOOTER)
    return '\n'.join(parts)

if __name__ == '__main__':
    if sys.argv[1:2] == ['--build']:
        open(OUTPUT, 'w', encoding='utf-8').write(build())
    elif sys.argv[1:2] == ['--check']:
        if open(OUTPUT, encoding='utf-8').read() != build():
            sys.exit(f'{OUTPUT} differs from the generator. Run: python3 scripts/build/generate-light-overrides.py --build')
        print(f'{OUTPUT} matches the generator.')
    else:
        only = sys.argv[2] if len(sys.argv) > 2 else None
        print('\n'.join(generate(sys.argv[1], only)))
