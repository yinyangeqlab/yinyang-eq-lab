import vm from 'node:vm';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { pageSource } from '../page-source.mjs';

// Execute the real handlers with deferred media promises, including failures
// that a local, instantly buffered audio fixture cannot reliably reproduce.
const source = pageSource('site/components/music-panel.tsx');
const ast = ts.createSourceFile('music-panel.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const names = ['playContinuous', 'cancelPassage', 'markPlaybackStopped', 'startPlayback', 'listenToSide', 'toggleMusicPlayback', 'clearMusicSource', 'processFileData', 'fitMetadata', 'playPassageSide', 'playPassage', 'clearQueuedPlay', 'queuePlayback', 'startQueuedPlayback'];
const bodies = new Map();
function visit(node) {
  if (ts.isFunctionDeclaration(node) && names.includes(node.name?.text)) bodies.set(node.name.text, node.getText(ast));
  ts.forEachChild(node, visit);
}
visit(ast);
assert.equal(bodies.size, names.length);
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
};
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const failure = name => Object.assign(new Error(name), { name });
function fixture() {
  const errors = [], calls = [], plays = [], resumes = [];
  const audio = { paused: true, play() { calls.push('play'); this.paused = false; const p = deferred(); plays.push(p); return p.promise; }, pause() { this.paused = true; }, removeAttribute() {}, load() {} };
  const state = {levelMatchPassage:false,fitter:{method:"standard",bands:10},fitInputs:null,
    queuedPlayRef: { current: null }, playQueued: false, setPlayQueued: value => { state.playQueued = value; }, fitStatus: null, levelMatchError: '', matchingEvidence: undefined,
    audioRef: { current: audio }, playbackRequestRef: { current: 0 }, sourceSerialRef: { current: 1 }, folderSerialRef: { current: 0 }, passageRunRef: { current: null },
    beforePlayback: undefined, file: { name: 'synthetic.wav' }, setupEngine() {}, applyFit() {}, preparePlaybackFit() { return true; }, selectSide() {},
    setPassageRun() {}, setSourceError: value => errors.push(value), mediaRecovery: { current: { retry: () => false } },
    engine: { current: { context: { currentTime: 0, resume() { calls.push('resume'); const p = deferred(); resumes.push(p); return p.promise; } }, transitionGain: { gain: { cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} } } } },
    testModeRef: { current: 'open' }, openMusicSourceRef: { current: 'own' }, isPlaying: true, notified: null,
    setIsPlaying: value => { state.isPlaying = value; }, onPlaybackChange: value => { state.notified = value; },
    curatedFetchRef: { current: 0 }, hashSerialRef: { current: 0 }, candidateUrlRef: { current: null }, measuredLufsRef: { current: null }, sourceKindRef: { current: 'uploaded' }, urlRef: { current: null }, resetHeard() {},
  };
  for (const name of ['SampleStatus', 'Meta', 'BitrateDetails', 'ChooserOpen', 'Duration', 'PassageOverride', 'LoopSection', 'Position', 'CandidateUrl', 'MusicVoteMessage', 'File', 'Analysis', 'CuratedPreview', 'Hashing', 'WaveformZoom', 'WaveformFocus', 'LoudnessStatus', 'SongPeaks']) state['set' + name] = value => { state[name] = value; };
  vm.createContext(state);
  vm.runInContext(ts.transpileModule([...bodies.values()].join('\n'), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, state);
  return { state, errors, calls, plays, resumes, audio };
}
let checks = 0;
{
  const f = fixture();
  Object.assign(f.state, {
    pair: ['a', 'b'], measurement: {}, passage: { start: 1, end: 6 },
    comparisonComplete: false, passageReady: false, setPassageDone() {}, setPassageOverride() {},
    comparisonOrder: () => [0, 1],
  });
  f.state.closeInterval = () => {};
  f.state.setPosition = () => {};
  assert.equal(await f.state.playPassage(), false);
  assert.deepEqual(f.calls, [], 'Preparing a passage must not start audio');
  f.state.passageReady = true;
  const pending = f.state.playPassage();
  assert.deepEqual(f.calls, ['resume', 'play'], 'The first ready click starts inside the gesture');
  f.resumes[0].resolve(); f.plays[0].resolve();
  assert.equal(await pending, true);
  checks++;
}

{
  const f = fixture(), run = { order: [0, 1], step: 0, range: { start: 2, end: 4 } };
  f.state.closeInterval = () => {}; f.state.setPosition = () => {}; f.state.passageRunRef.current = run;
  const pending = f.state.playPassageSide(run);
  assert.deepEqual(f.calls, ['resume', 'play'], 'Passage resume and play must both start inside the initial tap');
  f.state.cancelPassage(); f.audio.pause(); f.resumes[0].resolve(); f.plays[0].resolve(); await pending;
  assert.equal(f.audio.paused, true, 'Delayed passage resume cannot restart cancelled playback'); checks++;
}
{
  const f = fixture(), job = deferred(); let refits = 0;
  f.state.analyzeTrack = () => job.promise; f.state.sourceDetails = () => ({}); f.state.applyFit = () => { refits++; };
  f.state.processFileData({ name: 'synthetic.wav', size: 300_000_001, slice: () => ({ arrayBuffer: async () => new ArrayBuffer(0) }) }, 1, 0);
  f.state.engine.current.fitKey = 'replacement pair';
  job.resolve({ integratedLufs: -18 }); await settle();
  assert.equal(refits, 0, 'Delayed analysis delegates fitting to the current render effect');
  assert.equal(f.state.engine.current.fitKey, 'replacement pair');
  assert.equal(f.state.measuredLufsRef.current, -18); checks++;
}
{
  const f = fixture(), points = [[20, 0], [20000, 0]], fit = { filters: [{}], rms: .5, preamp: -2, engine: 'peqdb', engineVersion: 'test', sampleRate: 48000 };
  f.state.measurement = { points, type: "oe" }; f.state.pairTargets = [{ points }, { points }];
  Object.assign(f.state.engine.current, { fits: [fit, fit], fitReady: false }); f.state.engine.current.context.sampleRate = 48000;
  assert.equal(f.state.fitMetadata().length, 0, 'Pending setup never reports the previous fits');
  f.state.engine.current.fitReady = true; f.state.engine.current.fitKey = 'old pair';
  assert.equal(f.state.fitMetadata().length, 0, 'A ready but mismatched pair never enters vote metadata');
  f.state.fitInputs = JSON.stringify([points, [points, points], {method:"standard",bands:10}, "oe", false]);
  f.state.engine.current.fitKey = JSON.stringify([f.state.fitInputs, 48000]);
  assert.equal(f.state.fitMetadata().length, 2);
  f.state.fitInputs = JSON.stringify([points, [points, points], {method:"standard",bands:10}, "ie", false]);
  assert.equal(f.state.fitMetadata().length, 0, "A changed headphone type invalidates earlier fit metadata"); checks++;
}
{
  const f = fixture(); let side;
  f.state.preparePlaybackFit = () => false; f.state.selectSide = next => { side = next; };
  assert.equal(await f.state.listenToSide(1, true), false); assert.equal(side, 1, 'A pending fit must still retain the selected side'); assert.deepEqual(f.calls, [], 'Without two targets nothing is queued or unlocked'); assert.equal(f.state.queuedPlayRef.current, null); checks++;
}
// A press held back by preparation is remembered: the element and context are
// unlocked inside the press (Safari), and playback starts once preparation ends.
const readyFit = state => { const current = state.engine.current; current.fitReady = true; current.fitKey = JSON.stringify([state.fitInputs, current.context.sampleRate]); };
const queued = handler => {
  const f = fixture();
  Object.assign(f.state, { preparePlaybackFit: () => false, fitInputs: 'pair' });
  f.state.engine.current.context.sampleRate = 48000; f.state.engine.current.fitReady = false;
  f.state[handler](...(handler === 'listenToSide' ? [0, true] : []));
  return f;
};
for (const handler of ['startPlayback', 'listenToSide', 'toggleMusicPlayback']) {
  const f = queued(handler);
  assert.deepEqual(f.calls, ['resume', 'play'], `${handler}: a held-back press unlocks the context and element inside the gesture`);
  assert.equal(f.audio.paused, true, `${handler}: the unlock does not leave audio playing before preparation ends`);
  assert.equal(f.state.queuedPlayRef.current?.source, 1); assert.equal(f.state.playQueued, true);
  f.state.startQueuedPlayback();
  assert.deepEqual(f.calls, ['resume', 'play'], `${handler}: nothing starts while the fit is still preparing`);
  readyFit(f.state); f.state.startQueuedPlayback();
  assert.deepEqual(f.calls, ['resume', 'play', 'resume', 'play'], `${handler}: the queued press starts playback once the fit is ready`);
  assert.equal(f.state.queuedPlayRef.current, null); assert.equal(f.state.playQueued, false);
  f.resumes[1].resolve(); f.plays[1].resolve(); await settle();
  assert.deepEqual(f.errors, [''], `${handler}: the queued start reports success like a direct press`);
  checks++;
}
{
  const f = queued('toggleMusicPlayback');
  f.state.levelMatchPassage = true; readyFit(f.state); f.state.startQueuedPlayback();
  assert.deepEqual(f.calls, ['resume', 'play'], 'Ranked Blind waits for the passage level match');
  f.state.matchingEvidence = { method: 'synthetic' }; f.state.startQueuedPlayback();
  assert.deepEqual(f.calls.slice(2), ['resume', 'play'], 'The level match completing starts the queued press'); checks++;
}
{
  const f = queued('toggleMusicPlayback');
  f.state.toggleMusicPlayback();
  assert.equal(f.state.queuedPlayRef.current, null, 'A second press cancels the queued start'); assert.equal(f.state.playQueued, false);
  readyFit(f.state); f.state.startQueuedPlayback();
  assert.deepEqual(f.calls, ['resume', 'play'], 'A cancelled queue never starts playback'); checks++;
}
for (const change of ['new-source', 'fit-error', 'level-match-error', 'targets-removed', 'stop']) {
  const f = queued('toggleMusicPlayback');
  if (change === 'new-source') f.state.sourceSerialRef.current++;
  if (change === 'fit-error') f.state.fitStatus = 'error';
  if (change === 'level-match-error') f.state.levelMatchError = 'This passage could not be level-matched.';
  if (change === 'targets-removed') f.state.fitInputs = null;
  if (change === 'stop') f.state.clearQueuedPlay();
  readyFit(f.state); f.state.startQueuedPlayback();
  assert.deepEqual(f.calls, ['resume', 'play'], `${change}: a stale queued press never starts playback`);
  assert.equal(f.state.queuedPlayRef.current, null); assert.equal(f.state.playQueued, false); checks++;
}
{
  const f = fixture();
  Object.assign(f.state, { fitInputs: 'pair' }); f.state.engine.current.context.sampleRate = 48000;
  assert.equal(f.state.queuePlayback(false), true);
  assert.deepEqual(f.calls, [], 'A play already started in the press is queued without a second unlock');
  readyFit(f.state); f.state.startQueuedPlayback();
  assert.deepEqual(f.calls, ['resume', 'play'], 'The held-back started play resumes once preparation ends'); checks++;
}
{
  const f = queued('toggleMusicPlayback');
  f.audio.paused = false; readyFit(f.state); f.state.startQueuedPlayback();
  assert.deepEqual(f.calls, ['resume', 'play'], 'Playback that already started is not restarted by the queue');
  assert.equal(f.state.queuedPlayRef.current, null); checks++;
}
for (const handler of ['startPlayback', 'listenToSide', 'toggleMusicPlayback']) {
  for (const mutation of ['replace', 'pause', 'unmount', 'new-request']) {
    const f = fixture();
    f.state[handler](...(handler === 'listenToSide' ? [0, true] : []));
    assert.deepEqual(f.calls, ['resume', 'play'], `${handler}: resume and play must both start in the user gesture`);
    f.resumes[0].resolve();
    if (mutation === 'replace') f.state.clearMusicSource();
    if (mutation === 'pause') { f.state.cancelPassage(); f.audio.pause(); }
    if (mutation === 'unmount') f.state.audioRef.current = null;
    if (mutation === 'new-request') {
      f.state.playContinuous(() => Promise.resolve(), () => Promise.reject(failure('NotAllowedError')));
      await settle();
      assert.match(f.errors.at(-1), /Playback could not start/);
    }
    const expected = [...f.errors];
    f.plays[0].reject(failure('NotAllowedError'));
    await settle();
    assert.deepEqual(f.errors, expected, `${handler}: ${mutation} must invalidate old errors`);
    checks++;
  }
}
for (const completion of ['success', 'failure', 'abort', 'stale-success']) {
  const f = fixture();
  const pending = f.state.playContinuous(() => f.state.engine.current.context.resume(), () => f.audio.play());
  f.resumes[0].resolve();
  if (completion === 'failure') f.plays[0].reject(failure('NotAllowedError'));
  else if (completion === 'abort') f.plays[0].reject(failure('AbortError'));
  else { if (completion === 'stale-success') { f.state.sourceSerialRef.current++; f.state.setSourceError('New source error'); } f.plays[0].resolve(); }
  const result = await pending;
  assert.equal(result, completion === 'success');
  if (completion === 'success') assert.deepEqual(f.errors, ['']);
  if (completion === 'failure') assert.match(f.errors.at(-1), /Playback could not start/);
  if (completion === 'abort') assert.deepEqual(f.errors, []);
  if (completion === 'stale-success') assert.deepEqual(f.errors, ['New source error']);
  checks++;
}
{
  const f = fixture();
  f.state.clearMusicSource();
  assert.equal(f.audio.paused, true);
  assert.equal(f.state.isPlaying, false, 'source reset updates the transport even if load cancels the queued pause event');
  assert.equal(f.state.notified, false);
  assert.equal(f.state.Meta.recordingId, '');
  assert.equal(f.state.Meta.sha256, null);
  assert.equal(f.state.Meta.songArtist, '');
  assert.equal(f.state.folderSerialRef.current, 1, 'source reset invalidates an in-flight folder scan');
  checks++;
}
{
  const f = fixture();
  let chooser = false;
  f.state.setChooserOpen = value => { chooser = value; };
  f.state.clearMusicSource(false);
  assert.equal(chooser, false, 'restoring a retained upload must preserve a closed chooser');
  f.state.clearMusicSource();
  assert.equal(chooser, true, 'an explicit source reset still opens the chooser');
  checks++;
}
console.log(`PASS ${checks} actual music playback request checks: parallel user gesture, current failures, deliberate aborts, stale failure/success, pause/source/remount/supersession, explicit stopped state, queued presses during preparation.`);
