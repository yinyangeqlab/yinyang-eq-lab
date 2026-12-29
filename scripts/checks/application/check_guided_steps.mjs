// Guided Personal EQ, the steps: going back from the blind run after a reload returns to the first run's own settings, and a setting
// counts only once the listener has heard it, not the starting sound.
import assert from 'node:assert/strict';
import { all, mount, text } from './workflow-harness.mjs';

const names = new Proxy({}, { get: (_, name) => String(name) });
const bands = (...gains) => [105, 2200, 7000, 320].map((hz, i) => ({ hz, gain: gains[i] }));
function props(draft, more = {}) {
  return { draft: { baseline: {}, sound: { kind: 'file', digest: 'a' }, stage: 'tune', ...draft }, engine: null, playing: true, busy: false, volume: .5, heading: { current: null }, music: null, status: null,
    onPlay() {}, onStep() {}, onFinish() {}, onSetup() {}, ...more };
}
/** One step on screen. `wait` lets the time pass that a sound must be heard. */
function open(draft) {
  const timers = new Map(), given = props(draft, { onStep: next => { Object.assign(given.draft, { first: undefined }, next); } });
  let last = 0;
  const h = mount('site/app/preference-tuning/guided/guided-tune.tsx', {
    imports: { './guided-pad': { default: 'guided-pad', PadLooks: 'pad-looks', soundWords: () => '' }, './guided-graph': { default: 'guided-graph' }, '@/components/kit': names, '@/lib/graph-theme': { useSiteTheme: () => 'dark' }, '@/lib/graphics-check': { canDrawGraphics: async () => true } },
    props: given, globals: { setTimeout: fn => { timers.set(++last, fn); return last; }, clearTimeout: at => timers.delete(at) },
  });
  const again = () => { h.render(); h.render(); }, main = () => all(h.tree, n => n.type === 'Button' && n.props.weight === 'primary')[0];
  return {
    h, given, main,
    back() { all(h.tree, n => n.type === 'Button' && text(n) === 'Back')[0].props.onClick(); again(); },
    move() { all(h.tree, n => n.type === 'guided-pad')[0].props.onMove([0, .3]); again(); },
    hear(what) { all(h.tree, n => n.type === 'Segmented' && n.props.label === 'Sound to hear')[0].props.onChange(what); again(); },
    /** Whether the main button waits. Then a press on it must not take the step. */
    waits() { const { step } = given.draft, off = main().props['aria-disabled'] === true; if (off) { main().props.onClick(); again(); assert.equal(given.draft.step, step, 'a waiting button takes no step'); } return off; },
    wait() { for (const [at, fn] of [...timers]) { timers.delete(at); fn(); } again(); },
  };
}

// Reopened in the blind run, there is no exact history. Steps in the blind run keep the present sound. The step before it goes back to the first run.
{
  const { HIDDEN_FROM } = open({ step: 0, bands: bands(0, 0, 0, 0) }).h.load('site/lib/guided-tuning.ts');
  const first = bands(1, 1, 1, 1), now = bands(5, 1, -5, 1), page = open({ step: HIDDEN_FROM + 1, first, bands: now });
  page.back(); assert.deepEqual([page.given.draft.step, page.given.draft.bands, page.given.draft.first], [HIDDEN_FROM, now, first]);
  page.back(); assert.deepEqual([page.given.draft.step, page.given.draft.bands, page.given.draft.first], [HIDDEN_FROM - 1, first, undefined], 'the hidden answers are not shown and do not replace the first run');
  page.back(); assert.deepEqual([page.given.draft.step, page.given.draft.bands], [HIDDEN_FROM - 2, first]); page.h.unmount();
}
// The starting sound alone does not unlock a step. The listener's own setting does, and it stays unlocked while they compare.
{
  const page = open({ step: 1, bands: bands(3, 0, 0, 0) }); await Promise.resolve(); page.h.render();
  page.move(); page.hear('start'); page.wait(); assert.equal(page.waits(), true); assert.equal(text(page.main()), 'Listen to Your Tuning');
  page.hear('tuned'); assert.equal(page.waits(), true); page.wait(); assert.equal(page.waits(), false); assert.equal(text(page.main()), 'This sounds best');
  page.hear('start'); assert.equal(page.waits(), false); page.h.unmount();
}
// Where the Well cannot be drawn, Guided and Advanced both show the Wheel and say why. The Well stays on offer, and picking it tries again.
for (const page of ['guided/guided-tune.tsx', 'personal-tone-map.tsx']) {
  const kept = new Map(), advanced = page === 'personal-tone-map.tsx', key = advanced ? 'preference-tuning-pad' : 'guided-tuning-pad';
  const h = mount(`site/app/preference-tuning/${page}`, {
    imports: { './guided-pad': { default: 'guided-pad', PadLooks: 'pad-looks', soundWords: () => '' }, './guided/guided-pad': { default: 'guided-pad', PadLooks: 'pad-looks' }, './guided-graph': { default: 'guided-graph' }, '@/components/kit': names, '@/lib/graphics-check': { canDrawGraphics: async () => false } },
    props: advanced ? { bass: 0, ear: 0, treble: 0, pins: [], startName: 'Start', disabled: false, onChange() {}, onBegin() {}, onEnd() {} } : props({ step: 1, bands: bands(0, 0, 0, 0) }),
    globals: { localStorage: { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) } },
  });
  const again = () => { h.render(); h.render(); }, looks = () => all(h.tree, n => n.type === 'pad-looks')[0].props.choice, pad = () => all(h.tree, n => n.type === 'guided-pad')[0];
  const flat = () => advanced ? all(h.tree, n => n.props?.className === 'pt-wheel-disc').length === 1 : pad()?.props.kind === 'wheel';
  for (let i = 0; i < 4; i++) { await Promise.resolve(); again(); }
  assert.ok(flat(), `${page}: the Wheel stands in`); assert.equal(looks().missing, true); assert.deepEqual([...looks().options].map(option => option.value), advanced ? ['well', 'wheel'] : ['well', 'wheel', 'square']);
  looks().choose('well'); again(); assert.equal(pad().props.kind, 'well', `${page}: picking the Well tries again`); assert.equal(looks().missing, false);
  pad().props.onLost(); again(); assert.ok(flat()); assert.equal(looks().missing, true);
  looks().choose('wheel'); again(); assert.ok(flat()); assert.equal(looks().missing, false, `${page}: a chosen Wheel needs no explanation`); assert.equal(kept.get(key), 'wheel');
  assert.equal(kept.get(advanced ? 'guided-tuning-pad' : 'preference-tuning-pad'), 'wheel', 'Shared controls follow you between tuning modes');
  if (!advanced) {
    looks().choose('square'); again();
    assert.equal(kept.get('preference-tuning-pad'), 'wheel', 'Square stays in Guided');
  }
  h.unmount();
}
console.log('PASS Guided steps: Back from the blind run after a reload restores the first run, and only the listener’s own setting unlocks a step. Without the Well, both pages offer the Wheel and another try.');
