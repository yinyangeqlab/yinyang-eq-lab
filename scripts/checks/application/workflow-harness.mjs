// Runs a real page or component for a check, without a browser: hooks run in order against synthetic storage, timers and
// audio, and every rendered element stays inspectable. Workers and network calls stay with the check that needs them.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const project = new URL('../../../', import.meta.url);
const SOUND_SETUP = '@/components/sound-setup';
const compiled = new Map();

/** A source file as plain JavaScript. Every page of a check shares the result, so each file is compiled once. */
function compile(file) {
  const source = fs.readFileSync(file, 'utf8'), known = compiled.get(file);
  if (known?.source === source) return known.code;
  const { outputText: code } = ts.transpileModule(
    // Vite finds the optional local artwork at build time. Here there is none.
    (file === 'site/lib/music-artwork.ts' ? source.replaceAll('import.meta.glob', '(() => ({}))') : source)
      // A file that starts a worker names it by its own address. Without a `Worker` from the check, starting one fails.
      .replaceAll('import.meta.url', '"file:///site/"'),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
  );
  compiled.set(file, { source, code });
  return code;
}

/** The text inside a rendered element. */
export const text = node => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  return Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
};

/** Every rendered element that matches, in order. The sound setup receives its parts as props, so those are searched too. */
export const all = (node, matches) => {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(child => all(child, matches));
  const parts = node.type === SOUND_SETUP ? [node.props?.headphones, node.props?.target, node.props?.savedExtra] : [];
  return [...(matches(node) ? [node] : []), ...all(node.props?.children, matches), ...parts.flatMap(part => all(part, matches))];
};

/**
 * Loads the component at `path` and renders it once. `name` picks an export other than the default one.
 * `globals` replaces browser globals, `imports` replaces modules by their import name, `audio` is what an audio element's
 * ref receives, `host` adds to what the ref of any other element receives, and `queueFunctional` holds functional state updates
 * back until the next render, as React does.
 * `open` names the page's own parts that render in place, each with its own state, and `real` lists the shared components
 * (by import name) that load from their source instead of a stand-in.
 */
export function mount(path, { globals = {}, imports = {}, audio, host = {}, props = {}, queueFunctional = false, open = [], real = [], name = 'default' } = {}) {
  const parts = new Map([['', []]]), effects = [], events = new Map(), timers = [], updates = [];
  let hooks = parts.get(''), index = 0, shown = new Map(), tree, live = true, late = 0;
  const changed = (deps, before) => deps.some((value, i) => !Object.is(value, before[i]));

  const React = {
    lazy: require('react').lazy,
    memo: component => component,
    useState(initial) {
      const i = index++, own = hooks;
      if (!own[i]) own[i] = { value: typeof initial === 'function' ? initial() : initial };
      return [own[i].value, next => {
        if (!live) late++;
        if (queueFunctional && typeof next === 'function') updates.push(() => { own[i].value = next(own[i].value); });
        else own[i].value = typeof next === 'function' ? next(own[i].value) : next;
      }];
    },
    useId() {
      const i = index++;
      if (!hooks[i]) hooks[i] = { value: 'fixture-' + i };
      return hooks[i].value;
    },
    useRef(initial) {
      const i = index++;
      if (!hooks[i]) hooks[i] = { current: initial };
      return hooks[i];
    },
    useMemo(fn, deps) {
      const i = index++;
      if (!hooks[i] || changed(deps, hooks[i].deps)) hooks[i] = { value: fn(), deps };
      return hooks[i].value;
    },
    useEffectEvent: fn => fn,
    useCallback(fn, deps) {
      const i = index++;
      if (!hooks[i] || changed(deps, hooks[i].deps)) hooks[i] = { value: fn, deps };
      return hooks[i].value;
    },
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    useEffect(fn, deps) {
      const i = index++, own = hooks;
      if (own[i] && deps && !changed(deps, own[i].deps)) return;
      const cleanup = own[i]?.cleanup;
      own[i] = { deps };
      effects.push(() => { cleanup?.(); own[i].cleanup = fn(); });
    },
  };
  React.useLayoutEffect = React.useEffect;
  /** Renders one of the page's own parts where it stands. Its state stays with its name and key, as in React. */
  function renderPart(type, partProps, key) {
    const place = shown.get(type.name) ?? 0, id = `${type.name}/${key ?? place}`, outer = [hooks, index];
    shown.set(type.name, place + 1); shown.set(id, true);
    if (!parts.has(id)) parts.set(id, []);
    hooks = parts.get(id); index = 0;
    try { return type(partProps); } finally { [hooks, index] = outer; }
  }
  const element = { focus() {}, select() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ width: 800, height: 230 }), ...host };
  const jsx = (type, elementProps, key) => {
    if (typeof type === 'function' && open.includes(type.name)) return { type, props: { ...elementProps, children: renderPart(type, elementProps, key) } };
    if (elementProps?.ref && typeof type === 'string') elementProps.ref.current = type === 'audio' ? audio : { ...element };
    return { type, props: elementProps };
  };

  const storage = new Map();
  const window = {
    location: { search: '', reload() { globals.onReload?.(); } },
    addEventListener(name, fn) { if (!events.has(name)) events.set(name, new Set()); events.get(name).add(fn); },
    removeEventListener(name, fn) { events.get(name)?.delete(fn); },
    dispatchEvent(event) { for (const fn of events.get(event.type) || []) fn(event); },
    setInterval(fn, delay) { timers.push({ fn, delay }); return timers.length; },
    clearInterval() {},
    setTimeout() { return 0; },
    clearTimeout() {},
  };
  const TestEvent = class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
  const env = {
    performance: { timeOrigin: 0, now: () => (globals.Date || Date).now() },
    Event: TestEvent, CustomEvent: TestEvent,
    document: {
      querySelector: () => null,
      addEventListener: (name, fn) => window.addEventListener(name, fn),
      removeEventListener: (name, fn) => window.removeEventListener(name, fn),
    },
    console, Error, URL, Blob, AbortController, TextEncoder, TextDecoder, Date, JSON, URLSearchParams, queueMicrotask,
    setTimeout() {}, clearTimeout() {}, clearInterval() {},
    window,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    ...globals,
  };
  if (env.window === window) window.localStorage = env.localStorage;

  const cache = new Map();
  /** One module as the page would get it: replaced by the check, a named stand-in, or the real source file. */
  function importFrom(file, id) {
    if (id === 'react') return React;
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'fragment' };
    if (id in imports) return imports[id];
    if (id.endsWith('.css')) return {};
    if (id === '@base-ui/react/combobox' || id === '@base-ui/react/menu')
      return { [id.endsWith('/menu') ? 'Menu' : 'Combobox']: new Proxy({}, { get: (_, part) => `${id}/${part}` }) };
    // The fitter and the peak meter run in workers and have their own suites with the real engines.
    if (id === '@/lib/autoeq-client' || id === './autoeq-client') return { fitAutoEqAsync: async () => [] };
    if (id === '@/lib/file-song-peaks' || id === './file-song-peaks') return { measureFilePeaks: async () => undefined };
    if (id === '@/components/embed-common') return load('site/components/embed-common.ts');
    if (id === '@/components/playback-transport') return load('site/components/playback-transport.tsx');
    if (id === '@/components/admin-table') return load('site/components/admin-table.tsx');
    if (id === '@/components/use-activity-history') return load('site/components/use-activity-history.ts');
    if (id === '@/components/use-song-votes') return load('site/components/use-song-votes.tsx');
    if (id === '@/components/site-help-actions') return { useSiteHelpActions: () => null };
    if (real.includes(id)) return load('site/' + id.slice(2) + '.tsx');
    // Any other component renders as its import name, so a check can read the props it was given.
    if (id.startsWith('@/components/') || id === 'next/link')
      return { default: id, useInvitesEnabled: () => false, useConsentPrompt: () => ({ ask: async fn => fn(true), prompt: null }) };
    if (id === 'lucide-react') return new Proxy({}, { get: (_, name) => String(name) });
    if (id.startsWith('@/data/music-artwork/') && id.endsWith('.webp?url&no-inline')) return '/fixture/' + id.split('/').at(-1).split('?')[0];
    if (id.startsWith('@/data/') && id.endsWith('.json')) return { default: require('../../../site/' + id.slice(2)) };
    if (id.startsWith('@/lib/')) {
      const name = 'site/' + id.slice(2);
      return fs.existsSync(name + '.ts') ? load(name + '.ts') : require('../../../' + name);
    }
    if (id.startsWith('@/app/')) {
      const base = 'site/' + id.slice(2), extension = ['.ts', '.tsx'].find(ext => fs.existsSync(base + ext));
      return load(base + extension);
    }
    if (id.startsWith('.')) {
      const base = fileURLToPath(new URL(id, new URL(file, project)));
      const extension = ['.ts', '.tsx'].find(ext => fs.existsSync(base + ext));
      return extension ? load((base + extension).replace(fileURLToPath(project), '')) : require(base);
    }
    return require(id);
  }
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const loaded = { exports: {} };
    cache.set(file, loaded.exports);
    vm.runInNewContext(compile(file), { ...env, require: id => importFrom(file, id), module: loaded, exports: loaded.exports });
    cache.set(file, loaded.exports);
    return loaded.exports;
  }

  const Component = load(path)[name];
  const page = {
    render() {
      while (updates.length) updates.shift()();
      index = 0; shown = new Map();
      tree = Component(props);
      for (const [id, own] of parts) if (id && !shown.has(id)) { for (const hook of own) hook?.cleanup?.(); parts.delete(id); }
      while (effects.length) effects.shift()();
      return tree;
    },
    find(matches) {
      const nodes = all(tree, matches);
      assert.equal(nodes.length, 1, 'One rendered element expected');
      return nodes[0];
    },
    button(label) {
      return this.find(node => node.type === 'button' && text(node).trim() === label
        || node.type === '@/components/play-button' && (node.props.playing ? node.props.pauseLabel : node.props.playLabel) === label);
    },
    get tree() { return tree; },
    events, timers, storage,
    get late() { return late; },
    unmount() { live = false; for (const own of parts.values()) for (const hook of own) hook?.cleanup?.(); },
    load,
  };
  page.render();
  return page;
}
