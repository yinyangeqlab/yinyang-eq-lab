// Private v2 Community report through SQLite: coverage, retrospective cutoffs and block status
// (Codex review 2026-12-11, findings 1-3). Real scheduler, eligibility and report on disposable SQLite with every
// migration. Synthetic fixtures only; no production data.
import * as fitters from "../../../site/lib/fitter-settings.ts";
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import ts from 'typescript';

const migrations = readdirSync('site/drizzle').filter(f => f.endsWith('.sql')).sort().map(f => readFileSync('site/drizzle/' + f, 'utf8'));
let sql;
class Statement { constructor(query, args = []) { this.query = query; this.args = args; } bind(...args) { return new Statement(this.query, args); } async first() { return sql.prepare(this.query).get(...this.args) || null; } async all() { return { results: sql.prepare(this.query).all(...this.args) }; } async run() { return sql.prepare(this.query).run(...this.args); } }
const db = { prepare: q => new Statement(q), batch: async stmts => { sql.exec('BEGIN'); try { const r = []; for (const s of stmts) r.push(await s.run()); sql.exec('COMMIT'); return r; } catch (e) { sql.exec('ROLLBACK'); throw e; } } };
/** A fresh database for each scenario. */
function fresh() { sql?.close(); sql = new DatabaseSync(':memory:'); sql.exec('PRAGMA foreign_keys=ON'); for (const m of migrations) sql.exec(m); }
let now = Date.UTC(2026, 11, 11, 12);
class Clock extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
let draw = 0;
const fixedCrypto = { getRandomValues: a => { a[0] = draw; return a; }, randomUUID: () => crypto.randomUUID() };
function load(file, deps = {}, random = crypto) { const exports = {}; vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: n => { if (n === "@/lib/fitter-settings") return fitters; assert.ok(n in deps, n); return deps[n]; }, crypto: random, TextEncoder, TextDecoder, Date: Clock, Response, Request, URL, Headers, Uint32Array, console }); return exports; }

const input = load('site/lib/request-json.ts'), admin = load('site/lib/admin-contributions.ts', { '@/lib/request-json': input }), notice = load('site/lib/community-notice.ts');
const permission = load('site/lib/community-server.ts', { '@/lib/admin-contributions': admin, '@/lib/community-notice': notice });
const curves = load('site/lib/curve-version.ts'), type = load('site/lib/target-type.ts'), listening = load('site/lib/listening.ts'), estimator = load('site/lib/community-estimator.ts');
const targetVersion = load('site/lib/target-context-version.ts', { '@/lib/curve-version': curves, '@/lib/target-type': type });
const method = load('site/lib/community-method.ts'), eligibility = load('site/lib/community-eligibility.ts'), rigs = load('site/lib/reference-rig.ts');
const hash = c => c.repeat(64);
const songs = [{ url: 'song-0', duration: 60, sha256: hash('0') }, { url: 'song-1', duration: 60, sha256: hash('1') }];
const pool = { listeningPool: songs };
const deps = { '@/lib/community-method': method, '@/lib/request-json': input, '@/lib/admin-contributions': admin, '@/lib/community-server': permission, '@/lib/community-notice': notice, '@/lib/target-context-version': targetVersion, '@/lib/target-type': type, '@/lib/music-catalog': pool, '@/lib/listening': listening, '@/lib/matched-listening': load('site/lib/matched-listening.ts', { '@/lib/listening': listening }), '@/lib/reference-rig': rigs };
const reference = load('site/lib/community-reference.ts', deps, fixedCrypto);
const v2 = load('site/lib/community-v2-analyses.ts', { '@/lib/community-estimator': estimator, '@/lib/community-method': method, '@/lib/reference-rig': rigs });
const pilot = load('site/lib/community-pilot.ts', { '@/lib/target-type': type, '@/lib/reference-rig': rigs, '@/lib/community-method': method, '@/lib/community-v2-analyses': v2, '@/lib/music-catalog': pool, '@/lib/community-eligibility': eligibility, '@/lib/community-estimator': estimator, '@/lib/community-notice': notice, '@/lib/target-context-version': targetVersion });
const plain = value => JSON.parse(JSON.stringify(value));
const report = async cutoff => plain(await pilot.communityV2Report(db, cutoff));
const ie = r => r.types.find(t => t.listenerType === 'ie');

// --- Stored-row fixture helpers --------------------------------------------------------------------------
function target(name, headphoneType) {
  const id = crypto.randomUUID();
  sql.prepare("INSERT INTO targets(id,name,creator,points,created_at,status,headphone_type,reference_system) VALUES(?,?,?,?,0,'approved',?,'711')").run(id, name, 'Fixture', JSON.stringify([[20, 0], [20000, 0]]), headphoneType);
  return id;
}
async function catalog(month, targetIds, methodVersion = method.COMMUNITY_METHOD) {
  const rows = targetIds.map(id => sql.prepare('SELECT id,name,points,measurement,headphone_type AS headphoneType,reference_system AS referenceSystem,submission_kind AS submissionKind,status FROM targets WHERE id=?').get(id));
  const id = crypto.randomUUID();
  sql.prepare('INSERT INTO community_catalogs VALUES(?,?,?,?,?,?)').run(id, `${month} · 711 · unrestricted-targets-v2`, 'ie', JSON.stringify(await Promise.all(rows.map(async r => ({ id: r.id, version: await targetVersion.targetContextVersion({ ...r }) })))), JSON.stringify(songs.map(s => ({ url: s.url, version: s.sha256 }))), methodVersion);
  return id;
}
async function participant(subject) {
  sql.prepare("INSERT INTO privacy_accounts(subject_id,submissions_enabled,agreement_version) VALUES(?,1,'2026-10-18-v7')").run(subject);
  sql.prepare('INSERT INTO privacy_sessions VALUES(?,?,?)').run('session-' + subject, subject, Date.UTC(2100, 0, 1)); // r4: SQLite checks expiry against the real clock
  await permission.communityPermissionStatement(db, subject, true).run();
}
/** One stored block of ten trials on the first pair of a two-curve catalog. `answers[i]` is [result, answeredAt]. */
async function storedBlock(catalogId, subject, createdAt, answers, recordingVersion = hash('0')) {
  await participant(subject);
  const [a, b] = JSON.parse(sql.prepare('SELECT catalog_json c FROM community_catalogs WHERE id=?').get(catalogId).c).map(t => t.id);
  const token = (await permission.communityPermission(db, subject, true)).token, id = crypto.randomUUID();
  sql.prepare('INSERT INTO community_reference_blocks VALUES(?,?,?,?,?,?,?)').run(id, subject, catalogId, token, notice.COMMUNITY_NOTICE_VERSION, hash('a'), createdAt);
  const insert = sql.prepare("INSERT INTO community_reference_assignments(id,block_id,ordinal,pair_index,pair_probability,side_probability,target_a_id,target_b_id,recording_id,recording_probability,recording_version,result,answered_at) VALUES(?,?,?,0,1,0.5,?,?,'song-0',0.5,?,?,?)");
  for (let o = 0; o < 10; o++) { const [result, at] = answers[o] ?? [null, null]; insert.run(crypto.randomUUID(), id, o, a, b, recordingVersion, result, at); }
  return id;
}
const answered = (result, start, n = 10) => Array.from({ length: n }, (_, i) => [result, start + i]);
const blocksInsideOneTransaction = async fn => { sql.exec('BEGIN'); try { await fn(); sql.exec('COMMIT'); } catch (e) { sql.exec('ROLLBACK'); throw e; } };

// --- Finding 1: a partial analysis must never return a pooled decision -----------------------------------
{
  fresh();
  const matching = target('Matching in-ear', 'ie'), other = target('Other over-ear', 'oe');
  const november = await catalog('2026-11', [matching, other]), december = await catalog('2026-12', [matching, other]);
  const t0 = Date.UTC(2026, 10, 15);
  // Every trial is the mixed pair (Matching vs Other). 50 accounts choose Matching; 501 choose Other.
  await blocksInsideOneTransaction(async () => {
    for (let i = 0; i < 50; i++) await storedBlock(november, `browser:nov-${i}`, t0, answered('a', t0 + 1));
    for (let i = 0; i < 501; i++) await storedBlock(december, `browser:dec-${i}`, t0 + 86400000 * 20, answered('b', t0 + 86400000 * 20 + 1));
  });
  const partial = await report(now);
  const type = ie(partial);
  assert.equal(partial.catalogsNotScored.length, 1);
  assert.deepEqual(partial.catalogsNotScored[0], { id: december, listenerType: 'ie', status: 'analysis-limit', kind: 'operational' }, 'The omitted catalog is an operational omission, scoped to its listener type');
  assert.equal(type.typeTrigger.met, null, 'No trigger decision while an in-scope catalog is missing (was met=true, upper 0.1731)');
  assert.equal(type.typeTrigger.decision, 'unavailable');
  assert.equal(type.rigTrigger.met, null);
  assert.equal(type.mixedByType.otherShare, null, 'No pooled share from a partial set of catalogs');
  assert.equal(type.mixedByType.state, 'analysis-limit');
  assert.equal(partial.completion.available, false, 'Pooled completion is withheld when coverage is partial');
  assert.equal(partial.recruitment.available, false, 'Pooled recruitment splits are withheld when coverage is partial');
  assert.equal(partial.coverage.complete, false);
  assert.equal(partial.catalogs.length, 1, 'The scored catalog keeps its own diagnostics');
  assert.equal(partial.catalogs[0].id, november);
  assert.equal(partial.catalogs[0].primary.completeBlocks, 50);
  // Control: at exactly 500 blocks the same catalog is analysed and the decision uses every account.
  const last = sql.prepare("SELECT id FROM community_reference_blocks WHERE subject_id='browser:dec-500'").get().id;
  sql.prepare('DELETE FROM community_reference_blocks WHERE id=?').run(last);
  const full = await report(now), fullType = ie(full);
  assert.equal(full.catalogsNotScored.length, 0); assert.equal(full.coverage.complete, true);
  assert.equal(fullType.mixedByType.accounts, 550);
  assert.ok(Math.abs(fullType.mixedByType.otherShare - 500 / 550) < 1e-12, 'Every account counts: 500/550');
  assert.equal(fullType.typeTrigger.met, false); assert.equal(fullType.typeTrigger.decision, 'not-met');
  assert.equal(full.completion.available, true); assert.equal(full.completion.assignedBlocks, 550);
  // A protocol exclusion (changed targets) is not an operational omission: the decision still uses complete coverage.
  sql.prepare("UPDATE targets SET reference_system='5128' WHERE id=?").run(other);
  const changed = await report(now);
  assert.deepEqual(changed.catalogsNotScored.map(c => c.kind), ['protocol', 'protocol'], 'Changed targets are a registered exclusion, not an omission');
  assert.equal(changed.coverage.complete, true);
  assert.equal(ie(changed).typeTrigger.decision, 'not-met', 'With no scoreable blocks left the trigger is simply not met');
  console.log('PASS finding 1: 50 + 501 accounts gives no decision (was met=true at 0.1731); the 500-block control uses all 550 accounts (share 0.909, not met); changed targets stay protocol exclusions.');
}

// --- Finding 2: the cutoff applies before limits, catalog inclusion, recording checks and counts ----------
{
  fresh();
  const a = target('Curve A', 'ie'), b = target('Curve B', 'ie');
  const december = await catalog('2026-12', [a, b]);
  const d5 = Date.UTC(2026, 11, 5), d7 = Date.UTC(2026, 11, 7), d10 = Date.UTC(2026, 11, 10);
  const first = await storedBlock(december, 'browser:first', d5, answered('a', d5));
  await storedBlock(december, 'browser:conflict', d10, answered('b', d10), hash('9'));
  // Before any assignment: no catalog, no counts, nothing withheld.
  const before = await report(Date.UTC(2026, 10, 1));
  assert.deepEqual([before.catalogs.length, before.completion.assignedBlocks, before.recordingWithheld['recording-conflict']], [0, 0, 0], 'A November cutoff sees no December catalog, block or withheld record');
  // A block withheld later is not counted at an earlier cutoff.
  const mid = await report(d7);
  assert.equal(mid.catalogs.length, 1); assert.equal(mid.recordingWithheld['recording-conflict'], 0, 'The later conflicting block did not exist at the cutoff');
  assert.equal(mid.catalogs[0].primary.completeBlocks, 1);
  assert.equal((await report(now)).recordingWithheld['recording-conflict'], 1);
  // Exactly at an answer: the cutoff is inclusive. One step before the last answer, the block is unfinished.
  assert.equal((await report(d5 + 9)).completion.scoreableBlocks, 1, 'An answer recorded exactly at the cutoff counts');
  const early = await report(d5 + 8);
  assert.deepEqual([early.completion.scoreableBlocks, early.completion.incompleteBlocks], [0, 1]);
  // r3: open at the cutoff is not the same as unchanged since (Codex R2): the tenth answer was recorded since.
  assert.deepEqual([early.completion.openAtCutoffFirstPosition, early.completion.unchangedFirstOpenPositionSinceCutoff, early.completion.unfinishedAtCutoffAnsweredSince], [{ 9: 1 }, {}, 1]);
  assert.equal((await report(d5 - 1)).completion.assignedBlocks, 0, 'A block created after the cutoff is not assigned yet');
  // An undated answer is quarantined, never counted as answered.
  sql.prepare("DELETE FROM community_reference_blocks WHERE id=?").run(first);
  const undated = answered('a', d5); undated[3] = ['a', null];
  await storedBlock(december, 'browser:undated', d5, undated);
  const quarantine = await report(now);
  assert.equal(quarantine.undatedBlocksWithheld, 1, 'The block with an undated answer is withheld and counted (r3: a block, not an answer)');
  assert.equal(quarantine.catalogs[0].primary.completeBlocks, 0, 'A block with an undated answer is not scored (was scored as complete)');
  // r3: its state at the cutoff is unknown, so it is neither unfinished nor unchanged (Codex R2: was reported at index 2).
  assert.deepEqual([quarantine.completion.assignedBlocks, quarantine.completion.incompleteBlocks, quarantine.completion.unchangedFirstOpenPositionSinceCutoff], [0, 0, {}]);
  assert.equal((await pilot.communityPilot(db, december)).completeBlocks, 0, 'The default per-catalog analysis applies the same rule (r3: was scored)');
  // Later growth past both query limits does not break an earlier report.
  await blocksInsideOneTransaction(async () => { for (let i = 0; i < 501; i++) await storedBlock(december, `browser:later-${i}`, d10 + 1000, answered('a', d10 + 1001)); });
  const earlier = await report(d7);
  assert.equal(earlier.catalogsNotScored.length, 0, 'Blocks after the cutoff never trip the 500-block or 5000-answer limits (was analysis-limit)');
  assert.deepEqual([earlier.catalogs[0].primary.assignedBlocks, earlier.undatedBlocksWithheld], [0, 1], 'r3: the only block at d7 has an undated answer, so it is withheld, not assigned');
  const today = await report(now);
  assert.equal(today.catalogsNotScored[0].status, 'analysis-limit'); assert.equal(ie(today).typeTrigger.decision, 'unavailable');
  // Other-method catalogs are counted at the cutoff too.
  const oldCatalog = await catalog('2026-11', [a, b], 'uniform-reference-fixed10-v1');
  await storedBlock(oldCatalog, 'browser:v1', d10, answered('a', d10));
  assert.equal((await report(d7)).excludedOtherMethodCatalogs, 0, 'A v1 catalog first used after the cutoff is not counted');
  assert.equal((await report(now)).excludedOtherMethodCatalogs, 1);
  // Consent protections still apply today: a withdrawn block disappears from every cutoff.
  await permission.communityPermissionStatement(db, 'browser:undated', false).run();
  assert.equal((await report(d7)).catalogs.length, 0, 'Withdrawal removes evidence from earlier cutoffs as well; a catalog with no eligible evidence is not in scope (r3)');
  assert.match((await report(d7)).cutoffScope, /still eligible today/);
  console.log('PASS finding 2: cutoff before first assignment, inclusive at an answer, later withheld blocks, undated answers withheld, later growth past both limits, other-method count, withdrawal still applied; r3: undated blocks withheld on every path, open-at-cutoff kept apart from unchanged since the cutoff.');
}

// --- Finding 3: finished, scoreable and unfinished blocks, with explicit denominators ---------------------
{
  fresh();
  ['t0', 't1', 't2'].forEach((n, i) => target('Scheduler ' + i, 'ie'));
  const intervals = [{ side: 0, start: 0, end: 5, rate: 1 }, { side: 1, start: 0, end: 5, rate: 1 }];
  const answerAll = async (subject, results, state) => {
    for (const result of results) { now += 11000; state = await reference.answerReference(db, subject, true, { id: state.assignment.id, headphoneType: 'ie', rig: '711', setupFingerprint: hash('a'), result, recordingId: state.assignment.recordingId, intervals }); }
    return state;
  };
  const start = async subject => { await participant(subject); draw = 0; return reference.startReference(db, subject, 'session-' + subject, true, 'ie', hash('a'), '711'); };
  // A finished block with one skip: the scheduler calls it complete.
  const finished = await answerAll('browser:skip-finished', ['a', 'a', 'a', 'a', 'skip', 'a', 'a', 'a', 'a', 'a'], await start('browser:skip-finished'));
  assert.equal(finished.complete, true, 'The scheduler finishes a block whose answers include a skip');
  // An unfinished block with an early skip.
  await answerAll('browser:skip-unfinished', ['skip', 'b', 'b'], await start('browser:skip-unfinished'));
  // A resumed block: four answers, a pause, then the rest.
  let resumed = await answerAll('browser:resumed', ['tie', 'tie', 'tie', 'tie'], await start('browser:resumed'));
  const pause = now; now += 3600000;
  resumed = await answerAll('browser:resumed', Array(6).fill('a'), await reference.nextReference(db, 'browser:resumed', true, 'ie', '711'));
  assert.equal(resumed.complete, true);
  const at = await report(now), c = at.completion;
  assert.deepEqual([c.assignedBlocks, c.finishedBlocks, c.scoreableBlocks, c.finishedWithSkipBlocks, c.incompleteBlocks], [3, 2, 1, 1, 1]);
  assert.ok(Math.abs(c.rates.finished - 2 / 3) < 1e-12 && Math.abs(c.rates.scoreable - 1 / 3) < 1e-12 && Math.abs(c.rates.incomplete - 1 / 3) < 1e-12, 'Rates use assigned eligible blocks as the denominator');
  assert.deepEqual(c.skips, { answers: 2, ofAnswers: 23, blocksWithSkip: 2, ofAssignedBlocks: 3, inFinishedBlocks: 1, inIncompleteBlocks: 1 }, 'Skips have explicit denominators');
  assert.equal(c.reconciles, true);
  assert.deepEqual(c.unchangedFirstOpenPositionSinceCutoff, { 3: 1 });
  assert.equal(c.stopRate.available, false, 'Stop rates stay unavailable');
  const after = at.recruitment.changes[0].after;
  assert.equal(after.finishedRate, 2 / 3, 'Recruitment completion counts finished blocks (was 0% when the only finished block had a skip)');
  assert.equal(after.scoreableRate, 1 / 3); assert.equal(after.incompleteRate, 1 / 3);
  assert.equal(after.skipRate, 2 / 23); assert.equal(after.blockSkipRate, 2 / 3);
  assert.equal(after.stopRate, null);
  // At the pause, the resumed block was unfinished with its fifth row open.
  const paused = (await report(pause)).completion;
  assert.deepEqual([paused.finishedBlocks, paused.incompleteBlocks], [1, 2]);
  // r3: at the pause both were open; since then only the never-resumed block is unchanged.
  assert.deepEqual([paused.openAtCutoffFirstPosition, paused.unchangedFirstOpenPositionSinceCutoff, paused.unfinishedAtCutoffAnsweredSince], [{ 3: 1, 4: 1 }, { 3: 1 }, 1]);
  // Exclusions are reported separately from the reconciliation.
  const moderated = sql.prepare("SELECT id FROM community_reference_blocks WHERE subject_id='browser:skip-unfinished'").get().id;
  sql.prepare("INSERT INTO community_moderation VALUES('community-reference',?,1,'Fixture exclusion')").run(moderated);
  const ex = (await report(now));
  assert.equal(ex.completion.assignedBlocks, 2);
  assert.equal(ex.exclusions.moderatedBlocks, 1, 'Moderated blocks are counted as an exclusion');
  assert.equal(ex.exclusions.consentWithdrawn.available, false, 'Withdrawn records are not read, even to count them');
  assert.equal(ex.exclusions.erased.available, false, 'Erased records are gone and are never reconstructed');
  assert.ok(!JSON.stringify(ex).includes('browser:'), 'No account IDs in the report');
  console.log('PASS finding 3: a finished block with one skip, an unfinished block with an early skip and a resumed block are reported as finished, scoreable and unfinished with explicit denominators; stop rates unavailable; exclusions separate.');
}
sql.close();
