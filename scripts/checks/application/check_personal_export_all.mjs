// Personal → Setup → Saved runs → Export all writes the saved array once, so the saved-run reader accepts the file in
// one pass. Generated runs only. Covers zero, one, several and older (legacy) runs, a single-run download, damaged
// storage offered unchanged as recovery data, and a storage read failure that must not look like an empty export.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPersonalRun, exportPersonalRuns, parsePersonalRuns, MAX_PERSONAL_SETUPS } from '../../../site/lib/personal-shootout.ts';

const candidates = n => Array.from({ length: n }, (_, i) => ({ id: `synthetic-${i}`, name: `Synthetic ${i}`, family: `family-${i % 2}` }));
function current(index) {
  const run = createPersonalRun(`context-${index}`, `Synthetic run ${index}`, candidates(4), 20, 'personal-v3');
  run.fitter = { method: 'joint', bands: 20 }; run.music = { mode: 'pool', ids: [] }; run.playback = { loudnessTarget: '-16', channelMode: 'auto' };
  run.measurement = { id: `m-${index}`, name: 'Synthetic headphone', device: 'Synthetic device', rig: 'Synthetic rig' };
  run.pending = ['synthetic-0', 'synthetic-1'];
  run.choices = [{ pair: ['synthetic-2', 'synthetic-3'], result: 'a', phase: 'explore', recording: 'synthetic-song', start: 0, end: 12.5, at: 1_700_000_000_000 + index, heardSeconds: [6, 7], matchedPassageRequired: false, matchedPassage: true }];
  run.updatedAt = 1_700_000_000_000 + index;
  return run;
}
// An older run: personal-v2 scheduler, a 10-band standard fit (archived in the Listen list), no music or playback
// fields, and an extra field from that era that must survive the round trip.
const legacy = { ...createPersonalRun('context-legacy', 'Archived synthetic run', candidates(3), 10), fitter: { method: 'standard', bands: 10 }, legacyNote: 'kept as saved', updatedAt: 1_600_000_000_000 };
legacy.choices = [{ pair: ['synthetic-0', 'synthetic-1'], result: 'tie', phase: 'explore', recording: '', start: 0, end: 0, at: 1_600_000_000_000 }];

const store = value => () => value;
function roundTrip(runs, label) {
  // The file names every target, so the pair that is open for a hidden vote is the one thing left out.
  const saved = JSON.stringify(runs), exported = runs.map(run => ({ ...run, pending: null }));
  const file = exportPersonalRuns(store(saved));
  assert.equal(file.kind, 'runs', label);
  assert.equal(typeof JSON.parse(file.text), 'object', `${label}: the file decodes to the array, not to a string`);
  assert.deepEqual(parsePersonalRuns(file.text), exported, `${label}: parsePersonalRuns(fileText) reproduces the saved runs without their open pair`);
  assert.deepEqual(JSON.parse(file.text), JSON.parse(JSON.stringify(exported)), `${label}: every other saved field is kept`);
  assert.deepEqual(file.runs, runs, `${label}: the saved runs themselves are unchanged`);
  return file;
}
const results = {};
results.zero = roundTrip([], 'zero runs').runs.length;
results.one = roundTrip([current(1)], 'one run').runs.length;
results.several = roundTrip([current(1), current(2), current(3), legacy], 'several runs').runs.length;
results.legacy = roundTrip([legacy], 'legacy run');
assert.equal(results.legacy.runs[0].legacyNote, 'kept as saved'); assert.equal(results.legacy.runs[0].schedulerVersion, 'personal-v2');
results.full = roundTrip(Array.from({ length: 2 * MAX_PERSONAL_SETUPS }, (_, i) => current(i)), 'the most runs storage allows').runs.length;

// A genuinely missing storage entry downloads as [].
const missing = exportPersonalRuns(store(null));
assert.equal(missing.kind, 'runs'); assert.equal(missing.text, '[]'); assert.deepEqual(parsePersonalRuns(missing.text), []);

// The old path (the stored JSON string serialized again) is what this replaces: the reader rejects it.
assert.throws(() => parsePersonalRuns(JSON.stringify(JSON.stringify([current(1)]), null, 2)), 'control: double-encoded export is unreadable');

// A single-run download is still one object, as before.
const one = current(7), singleFile = JSON.stringify(one, null, 2);
assert.deepEqual(JSON.parse(singleFile), JSON.parse(JSON.stringify(one))); assert.ok(!Array.isArray(JSON.parse(singleFile)));
assert.deepEqual(parsePersonalRuns(`[${singleFile}]`), [JSON.parse(JSON.stringify(one))], 'a single-run file is a valid saved run');

// Damaged content: offered unchanged, with a readable reason, never as an empty or re-encoded export.
for (const [label, raw, reason] of [
  ['not JSON', '[{"version":1,"context":', /not valid JSON/],
  ['not an array', '{"version":1}', /personal progress could not be read/],
  ['an invalid run', JSON.stringify([{ ...current(1), budget: 7 }]), /invalid saved personal run/],
]) {
  const file = exportPersonalRuns(store(raw));
  assert.equal(file.kind, 'damaged', label); assert.equal(file.text, raw, `${label}: original bytes kept for recovery`); assert.match(file.message, reason, label);
  assert.match(file.message, /recovery data/);
}

// Storage that cannot be read is an error, not a successful empty export.
const blocked = exportPersonalRuns(() => { throw new DOMException('The operation is insecure.', 'SecurityError'); });
assert.equal(blocked.kind, 'unreadable'); assert.ok(!('text' in blocked)); assert.match(blocked.message, /nothing was exported/);

// The Listen screen uses this builder and the plain-text writer; the old double serialization is gone.
const listen = fs.readFileSync('site/components/listen/personal-listen.tsx', 'utf8'), hook = fs.readFileSync('site/components/use-personal-session.tsx', 'utf8');
assert.ok(!listen.includes('download("personal-tournament-all.json", localStorage.getItem(PERSONAL_KEY))'));
assert.ok(listen.includes('exportPersonalRuns(() => localStorage.getItem(PERSONAL_KEY))') && listen.includes('downloadText("personal-tournament-all.json", file.text)'));
assert.ok(listen.includes('download("personal-tournament.json", exportedRun(saved))') && listen.includes('download("personal-tournament.json", exportedRun(run))'), 'a single run leaves out its open pair, too');
assert.ok(listen.includes('{damagedRuns !== null && <Button weight="quiet" onClick={() => downloadText(recoveryFile, damagedRuns, "text/plain")}>Download recovery data</Button>}'), 'the error state offers the recovery download');
assert.ok(listen.includes('"personal-tournament-RECOVERY-damaged-data.txt"'), 'recovery file is clearly labeled');
assert.ok(hook.includes('exportPersonalRuns(() => localStorage.getItem(PERSONAL_KEY)); setDamagedRuns('));
console.log(`PASS Export all round trip: ${results.zero}, ${results.one}, ${results.several} (with legacy) and ${results.full} runs read back by parsePersonalRuns in one pass; missing entry exports []; single run stays one object; damaged storage offered unchanged as labeled recovery data; unreadable storage reports an error.`);
