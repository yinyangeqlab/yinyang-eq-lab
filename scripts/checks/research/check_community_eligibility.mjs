// Community reference evidence eligibility (handoff 2026-12-11, phase 1).
// Real scheduler and analyzer on disposable SQLite with every migration. Synthetic fixtures only.
import * as fitters from "../../../site/lib/fitter-settings.ts";
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import ts from 'typescript';

const sql = new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for (const f of readdirSync('site/drizzle').filter(f => f.endsWith('.sql')).sort()) sql.exec(readFileSync('site/drizzle/' + f, 'utf8'));
class Statement { constructor(query, args = []) { this.query = query; this.args = args; } bind(...args) { return new Statement(this.query, args); } async first() { return sql.prepare(this.query).get(...this.args) || null; } async all() { return { results: sql.prepare(this.query).all(...this.args) }; } async run() { return sql.prepare(this.query).run(...this.args); } }
const db = { prepare: q => new Statement(q), batch: async stmts => { sql.exec('BEGIN'); try { const r = []; for (const s of stmts) r.push(await s.run()); sql.exec('COMMIT'); return r; } catch (e) { sql.exec('ROLLBACK'); throw e; } } };
let now = Date.UTC(2026, 11, 11, 12);
class Clock extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
// Deterministic draws: every draw in a block returns `draw`, so pair = draw % pairs, side = draw % 2, song = draw % songs.
let draw = 0;
const fixedCrypto = { getRandomValues: a => { a[0] = draw; return a; }, randomUUID: () => crypto.randomUUID() };
function load(file, deps = {}, random = crypto) { const exports = {}; vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: n => { if (n === "@/lib/fitter-settings") return fitters; assert.ok(n in deps, n); return deps[n]; }, crypto: random, TextEncoder, TextDecoder, Date: Clock, Response, Request, URL, Headers, Uint32Array, console }); return exports; }

const input = load('site/lib/request-json.ts'), admin = load('site/lib/admin-contributions.ts', { '@/lib/request-json': input }), notice = load('site/lib/community-notice.ts');
const permission = load('site/lib/community-server.ts', { '@/lib/admin-contributions': admin, '@/lib/community-notice': notice });
const curves = load('site/lib/curve-version.ts'), type = load('site/lib/target-type.ts'), listening = load('site/lib/listening.ts'), estimator = load('site/lib/community-estimator.ts');
const targetVersion = load('site/lib/target-context-version.ts', { '@/lib/curve-version': curves, '@/lib/target-type': type });
const method = load('site/lib/community-method.ts'), eligibility = load('site/lib/community-eligibility.ts');
const hash = c => c.repeat(64);
// Three songs: blocks use song 0 or song 1; song 2 is frozen in the catalog but never assigned.
const songs = [{ url: 'song-0', duration: 60, sha256: hash('0') }, { url: 'song-1', duration: 60, sha256: hash('1') }, { url: 'song-2', duration: 60, sha256: hash('2') }];
const pool = { listeningPool: songs };
const deps = { '@/lib/community-method': method, '@/lib/request-json': input, '@/lib/admin-contributions': admin, '@/lib/community-server': permission, '@/lib/community-notice': notice, '@/lib/target-context-version': targetVersion, '@/lib/target-type': type, '@/lib/music-catalog': pool, '@/lib/listening': listening, '@/lib/matched-listening': load('site/lib/matched-listening.ts', { '@/lib/listening': listening }), '@/lib/reference-rig': load('site/lib/reference-rig.ts') };
const reference = load('site/lib/community-reference.ts', deps, fixedCrypto);
const v2 = load('site/lib/community-v2-analyses.ts', { '@/lib/community-estimator': estimator, '@/lib/community-method': method, '@/lib/reference-rig': deps['@/lib/reference-rig'] });
const pilot = load('site/lib/community-pilot.ts', { '@/lib/target-type': type, '@/lib/reference-rig': deps['@/lib/reference-rig'], '@/lib/community-method': method, '@/lib/community-v2-analyses': v2, '@/lib/music-catalog': pool, '@/lib/community-eligibility': eligibility, '@/lib/community-estimator': estimator, '@/lib/community-notice': notice, '@/lib/target-context-version': targetVersion });

// --- Pure rule -------------------------------------------------------------------------------------------
const frozen = [{ url: 'song-0', version: hash('0') }, { url: 'song-1', version: hash('1') }];
const P = (id, v) => eligibility.recordingProblem({ recordingId: id, recordingVersion: v }, frozen, songs);
assert.equal(P('song-0', hash('0')), null, 'Frozen, assigned and current agree');
assert.equal(P('song-0', null), 'recording-unverifiable', 'Absent historical fingerprint is never inferred');
assert.equal(P('song-0', hash('9')), 'recording-conflict', 'Assigned fingerprint differs from the frozen catalog');
assert.equal(P('song-2', hash('2')), 'recording-conflict', 'Assigned song absent from the frozen catalog');
assert.equal(eligibility.recordingProblem({ recordingId: 'gone', recordingVersion: hash('g') }, [{ url: 'gone', version: hash('g') }], songs), 'recording-unavailable');
assert.equal(eligibility.recordingProblem({ recordingId: 'song-0', recordingVersion: hash('0') }, frozen, [{ url: 'song-0', sha256: hash('x') }]), 'recording-changed');
assert.equal(eligibility.recordingProblem({ recordingId: 'song-0', recordingVersion: hash('0') }, frozen, [{ url: 'song-0' }]), 'recording-changed', 'A current file without a fingerprint cannot confirm the frozen one');
assert.equal(eligibility.recordingProblem({ recordingId: 'song-0', recordingVersion: hash('0') }, [...frozen, { url: 'song-0', version: hash('0') }], songs), 'recording-conflict', 'Duplicate frozen entries conflict');
assert.equal(eligibility.blockRecordingProblem([{ recordingId: 'song-0', recordingVersion: hash('0') }, { recordingId: 'song-0', recordingVersion: null }], frozen, songs), 'recording-unverifiable', 'One bad assignment withholds the whole block');
console.log('PASS recording rule: agreement, unverifiable, conflict, unavailable, changed, duplicates, whole-block withholding.');

// --- Real scheduler and analyzer ------------------------------------------------------------------------
const ids = ['t0', 't1', 't2'].map(() => crypto.randomUUID());
for (const [i, id] of ids.entries()) sql.prepare("INSERT INTO targets(id,name,creator,points,created_at,status,headphone_type,reference_system) VALUES(?,?,?,?,0,'approved','ie','711')").run(id, 'Fixture ' + i, 'Fixture', JSON.stringify([[20, i], [20000, i]]));
async function participant(subject) { sql.prepare("INSERT INTO privacy_accounts(subject_id,submissions_enabled,agreement_version) VALUES(?,1,'2026-10-18-v7')").run(subject); sql.prepare('INSERT INTO privacy_sessions VALUES(?,?,?)').run('session-' + subject, subject, Date.UTC(2100, 0, 1)); /* r4: SQLite checks expiry against the real clock */ await permission.communityPermissionStatement(db, subject, true).run(); }
const intervals = [{ side: 0, start: 0, end: 5, rate: 1 }, { side: 1, start: 0, end: 5, rate: 1 }];
async function completeBlock(subject, songDraw, results) {
  draw = songDraw;
  let state = await reference.startReference(db, subject, 'session-' + subject, true, 'ie', hash('a'), '711');
  draw = 0;
  const block = state.block;
  for (let i = 0; i < 10; i++) { now += 11000; state = await reference.answerReference(db, subject, true, { id: state.assignment.id, headphoneType: 'ie', rig: '711', setupFingerprint: hash('a'), result: results[i], recordingId: state.assignment.recordingId, intervals }); }
  assert.equal(state.complete, true);
  return block;
}
const s1 = 'browser:eligibility-1', s2 = 'browser:eligibility-2';
await participant(s1); await participant(s2);
const b1 = await completeBlock(s1, 0, Array(10).fill('a'));
const b2 = await completeBlock(s2, 1, Array(10).fill('b'));
assert.deepEqual(sql.prepare('SELECT DISTINCT recording_id r FROM community_reference_assignments WHERE block_id=?').all(b1).map(r => r.r), ['song-0']);
assert.deepEqual(sql.prepare('SELECT DISTINCT recording_id r FROM community_reference_assignments WHERE block_id=?').all(b2).map(r => r.r), ['song-1']);
const catalog = sql.prepare('SELECT id,music_json,method_version FROM community_catalogs').get();
assert.equal(catalog.method_version, method.COMMUNITY_METHOD, 'New catalogs store the shared method constant');
assert.equal(JSON.parse(catalog.music_json).length, 3, 'All three songs frozen');
const analyse = () => pilot.communityPilot(db, catalog.id);
const counts = async () => { const r = await analyse(); return { complete: r.completeBlocks, withheld: r.recordingChecks?.withheld, review: r.recordingChecks?.ownerReview ?? null, status: r.status }; };
const before = await counts();
assert.equal(before.complete, 2, 'Before: both blocks eligible');
assert.equal((await analyse()).method, 'uniform-reference-fixed10-v2', 'Each catalog reports its stored method');

// The reproduction: change only the current fingerprint of song-0, used by block 1.
songs[0].sha256 = hash('c');
const isolated = await counts();
assert.equal(isolated.complete, 1, 'After an isolated change to a song block 1 used: 2 -> 1');
assert.equal(isolated.withheld['recording-changed'], 1);
songs[0].sha256 = hash('0');
// An unrelated change: song-2 is frozen but never assigned.
songs[2].sha256 = hash('d');
assert.equal((await counts()).complete, 2, 'An unrelated song change keeps both blocks');
songs[2].sha256 = hash('2');
console.log('PASS reproduction: eligible blocks', before.complete, '->', isolated.complete, 'on an isolated assigned-song change; 2 on an unrelated change.');

// Unavailable: song-1 leaves the pool.
const removed = songs.splice(1, 1)[0];
const gone = await counts();
assert.equal(gone.complete, 1); assert.equal(gone.withheld['recording-unavailable'], 1);
songs.splice(1, 0, removed);

// Zero remaining evidence: both assigned songs changed.
songs[0].sha256 = hash('c'); songs[1].sha256 = hash('e');
const none = await analyse();
assert.equal(none.completeBlocks, 0); assert.equal(none.recordingChecks.eligibleBlocks, 0); assert.equal(none.recordingChecks.withheld['recording-changed'], 2);
assert.ok(none.rows.every(r => r.score === null && r.state === 'insufficient-evidence'), 'No evidence gives insufficient evidence, never a score');
songs[0].sha256 = hash('0'); songs[1].sha256 = hash('1');

// Historical blocks inserted as stored rows: a missing fingerprint and a frozen/assigned mismatch.
async function storedBlock(subject, recordingId, version) {
  await participant(subject);
  const token = (await permission.communityPermission(db, subject, true)).token, id = crypto.randomUUID();
  sql.prepare('INSERT INTO community_reference_blocks VALUES(?,?,?,?,?,?,?)').run(id, subject, catalog.id, token, notice.COMMUNITY_NOTICE_VERSION, hash('a'), now);
  sql.prepare("INSERT INTO submission_owners(record_kind,record_id,subject_id,session_hash) VALUES('community-reference',?,?,?)").run(id, subject, 'session-' + subject);
  for (let o = 0; o < 10; o++) sql.prepare("INSERT INTO community_reference_assignments(id,block_id,ordinal,pair_index,pair_probability,side_probability,target_a_id,target_b_id,recording_id,recording_probability,recording_version,result) VALUES(?,?,?,0,?,0.5,?,?,?,?,?,'tie')").run(crypto.randomUUID(), id, o, 1 / 3, ids[0], ids[1], recordingId, 1 / 3, version);
  return id;
}
const hNull = await storedBlock('browser:historical-null', 'song-0', null);
const hConflict = await storedBlock('browser:historical-conflict', 'song-1', hash('9'));
const mixed = await counts();
assert.equal(mixed.complete, 2, 'Only the two verified blocks remain eligible');
assert.equal(mixed.withheld['recording-unverifiable'], 1); assert.equal(mixed.withheld['recording-conflict'], 1);
assert.match(mixed.review, /owner reviews/, 'Unverifiable evidence is flagged for owner review');
assert.equal(sql.prepare('SELECT COUNT(*) n FROM community_reference_assignments WHERE block_id=? AND recording_version IS NULL').get(hNull).n, 10, 'Source records are preserved; no hash is written back');
assert.ok(!JSON.stringify(await analyse()).includes(hNull) && !JSON.stringify(await analyse()).includes('browser:'), 'Withheld reasons are aggregate counts, not block or account IDs');

// Changed target: the whole catalog stops, as before.
sql.prepare("UPDATE targets SET reference_system='5128' WHERE id=?").run(ids[2]);
assert.equal((await analyse()).status, 'catalog-changed');
sql.prepare("UPDATE targets SET reference_system='711' WHERE id=?").run(ids[2]);
assert.equal((await counts()).complete, 2);

// Moderation, withdrawal and erasure still apply on top of the recording checks.
sql.prepare("INSERT INTO community_moderation VALUES('community-reference',?,1,'Fixture exclusion')").run(b1);
assert.equal((await counts()).complete, 1, 'Moderated block excluded');
sql.prepare('DELETE FROM community_moderation').run();
await permission.communityPermissionStatement(db, s2, false).run();
assert.equal((await counts()).complete, 1, 'Withdrawn block excluded');
const erasure = load('site/lib/privacy-erasure.ts', { 'cloudflare:workers': { env: { DB: db } }, '@/lib/request-json': input });
await erasure.eraseData(s1, { kind: 'community-reference', id: b1 });
const after = await counts();
assert.equal(after.complete, 0); assert.equal(sql.prepare('SELECT COUNT(*) n FROM community_reference_blocks WHERE id=?').get(b1).n, 0, 'Erasure removes the block');
assert.equal(after.withheld['recording-unverifiable'], 1, 'Erasure of one block leaves other withheld records untouched');
await erasure.eraseData('browser:historical-null', { kind: 'community-reference', id: hNull });
assert.equal((await counts()).withheld['recording-unverifiable'], 0, 'An erased unverifiable block disappears from the counts');
void hConflict;
console.log('PASS absent hashes withheld for owner review, frozen/assigned conflicts, unavailable songs, zero evidence, changed targets, moderation, withdrawal and erasure. Synthetic SQLite only.');

// The scheduler still stops a block whose assigned song changed mid-block.
const s3 = 'browser:eligibility-3'; await participant(s3);
draw = 0; const open = await reference.startReference(db, s3, 'session-' + s3, true, 'ie', hash('a'), '711');
songs[0].sha256 = hash('c');
await assert.rejects(() => reference.nextReference(db, s3, true, 'ie', '711'), /recording changed/);
songs[0].sha256 = hash('0');
void open;
console.log('PASS the scheduler still refuses to continue a block whose assigned recording changed.');

// The private v2 report reuses this eligibility through the database (phase 3).
{
  const report = JSON.parse(JSON.stringify(await pilot.communityV2Report(db, now)));
  assert.equal(report.publicReady, false); assert.equal(report.catalogs.length, 1); assert.equal(report.excludedOtherMethodCatalogs, 0);
  assert.deepEqual(report.recordingWithheld, { 'recording-unverifiable': 0, 'recording-conflict': 1, 'recording-unavailable': 0, 'recording-changed': 0 }, 'Withheld blocks are counted, not analysed');
  assert.deepEqual([report.completion.assignedBlocks, report.completion.incompleteBlocks, report.completion.scoreableBlocks], [1, 1, 0], 'Only the open block remains: erased, withdrawn and withheld blocks are gone');
  assert.deepEqual(report.completion.unchangedFirstOpenPositionSinceCutoff, { 0: 1 });
  assert.equal(report.catalogs[0].listenerRig, '711'); assert.equal(report.catalogs[0].listenerType, 'ie');
  assert.ok(!JSON.stringify(report).includes('browser:'), 'No account IDs in the report');
  sql.prepare("INSERT INTO community_catalogs VALUES(?,?,?,?,?,?)").run(crypto.randomUUID(), '2026-11 · 711 · fixed', 'ie', '[]', '[]', 'uniform-reference-fixed10-v1');
  assert.equal((await pilot.communityV2Report(db, now)).excludedOtherMethodCatalogs, 1, 'A v1 catalog is counted and never pooled');
  console.log('PASS private v2 report through SQLite: eligibility reused, withheld counts, completion at cutoff, no IDs, v1 excluded.');
}
