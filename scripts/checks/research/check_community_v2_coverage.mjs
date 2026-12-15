// Codex R2 review (2026-12-11) report-coverage and completion probes, reproduced as permanent regressions (r3).
// Real scheduler tables, eligibility and report on disposable SQLite with every migration. Synthetic only.
// PROBE=1 prints the measured values without asserting; ROOT=<tree>/ runs them against another source tree
// (used once to reproduce the failures on the R2 patch; see the r3 implementation report).
const ROOT = process.env.ROOT ?? '', PROBE = process.env.PROBE === '1';
const fitters = await import(new URL((ROOT ? 'file://' + ROOT : new URL('../../../', import.meta.url).href) + 'site/lib/fitter-settings.ts', ROOT ? undefined : import.meta.url).href);

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import ts from 'typescript';

const migrations = readdirSync(ROOT + 'site/drizzle').filter(f => f.endsWith('.sql')).sort().map(f => readFileSync(ROOT + 'site/drizzle/' + f, 'utf8'));
let sql;
class Statement { constructor(query, args = []) { this.query = query; this.args = args; } bind(...args) { return new Statement(this.query, args); } async first() { return sql.prepare(this.query).get(...this.args) || null; } async all() { return { results: sql.prepare(this.query).all(...this.args) }; } async run() { return sql.prepare(this.query).run(...this.args); } }
const db = { prepare: q => new Statement(q), batch: async stmts => { sql.exec('BEGIN'); try { const r = []; for (const s of stmts) r.push(await s.run()); sql.exec('COMMIT'); return r; } catch (e) { sql.exec('ROLLBACK'); throw e; } } };
/** A fresh database for each scenario. */
function fresh() { sql?.close(); sql = new DatabaseSync(':memory:'); sql.exec('PRAGMA foreign_keys=ON'); for (const m of migrations) sql.exec(m); }
let now = Date.UTC(2026, 11, 11, 12);
class Clock extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
function load(file, deps = {}, random = crypto) { const exports = {}; vm.runInNewContext(ts.transpileModule(readFileSync(ROOT + file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: n => { if (n === "@/lib/fitter-settings") return fitters; assert.ok(n in deps, n); return deps[n]; }, crypto: random, TextEncoder, TextDecoder, Date: Clock, Response, Request, URL, Headers, Uint32Array, console }); return exports; }

const input = load('site/lib/request-json.ts'), admin = load('site/lib/admin-contributions.ts', { '@/lib/request-json': input }), notice = load('site/lib/community-notice.ts');
const permission = load('site/lib/community-server.ts', { '@/lib/admin-contributions': admin, '@/lib/community-notice': notice });
const curves = load('site/lib/curve-version.ts'), type = load('site/lib/target-type.ts'), estimator = load('site/lib/community-estimator.ts');
const targetVersion = load('site/lib/target-context-version.ts', { '@/lib/curve-version': curves, '@/lib/target-type': type });
const method = load('site/lib/community-method.ts'), eligibility = load('site/lib/community-eligibility.ts'), rigs = load('site/lib/reference-rig.ts');
const hash = c => c.repeat(64);
const songs = [{ url: 'song-0', duration: 60, sha256: hash('0') }, { url: 'song-1', duration: 60, sha256: hash('1') }];
const pool = { listeningPool: songs };
const v2 = load('site/lib/community-v2-analyses.ts', { '@/lib/community-estimator': estimator, '@/lib/community-method': method, '@/lib/reference-rig': rigs });
const pilot = load('site/lib/community-pilot.ts', { '@/lib/target-type': type, '@/lib/reference-rig': rigs, '@/lib/community-method': method, '@/lib/community-v2-analyses': v2, '@/lib/music-catalog': pool, '@/lib/community-eligibility': eligibility, '@/lib/community-estimator': estimator, '@/lib/community-notice': notice, '@/lib/target-context-version': targetVersion });
const plain = value => JSON.parse(JSON.stringify(value));
const report = async cutoff => plain(await pilot.communityV2Report(db, cutoff));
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
  sql.prepare('INSERT INTO privacy_sessions VALUES(?,?,?)').run('session-' + subject, subject, now + 86400000);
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

const measured = {};
const check = (name, fn) => { if (!PROBE) fn(); };

// --- Probe 1: withdrawn-only catalogs must not consume the 24-catalog limit ------------------------------
{
  fresh();
  const a = target('Curve A', 'ie'), b = target('Curve B', 'ie');
  const t0 = Date.UTC(2026, 10, 2);
  const kept = await catalog('2026-01', [a, b]);
  await storedBlock(kept, 'browser:kept', t0, answered('a', t0));
  for (let i = 0; i < 24; i++) {
    const c = await catalog(`2026-${String((i % 11) + 2).padStart(2, '0')}-w${i}`, [a, b]);
    await storedBlock(c, `browser:withdrawn-${i}`, t0, answered('b', t0));
    await permission.communityPermissionStatement(db, `browser:withdrawn-${i}`, false).run();
  }
  const r = await report(now);
  measured.withdrawnOnly = { status: r.status ?? 'ok', catalogs: r.catalogs?.length ?? null };
  check('withdrawn-only', () => {
    assert.equal(r.status, undefined, 'Withdrawn-only catalogs do not trip the 24-catalog limit (R2: analysis-limit)');
    assert.equal(r.catalogs.length, 1); assert.equal(r.catalogs[0].primary.completeBlocks, 1);
    assert.equal(r.coverage.complete, true);
  });
}

// --- Probe 2: an omitted catalog's recording problems are unknown, never zero -----------------------------
{
  fresh();
  const a = target('Curve A', 'ie'), b = target('Curve B', 'ie');
  const t0 = Date.UTC(2026, 11, 2);
  const big = await catalog('2026-12', [a, b]);
  await blocksInsideOneTransaction(async () => {
    for (let i = 0; i < 500; i++) await storedBlock(big, `browser:big-${i}`, t0, answered('a', t0 + 1));
    await storedBlock(big, 'browser:big-conflict', t0, answered('a', t0 + 1), hash('9'));
  });
  const r = await report(now);
  measured.omittedConflict = { notScored: r.catalogsNotScored.map(c => c.kind), recordingWithheld: r.recordingWithheld, moderated: r.exclusions.moderatedBlocks };
  check('omitted', () => {
    assert.deepEqual(r.catalogsNotScored.map(c => c.kind), ['operational']);
    assert.equal(r.recordingWithheld.available, false, 'R2 reported conflict 0 for a catalog that was never examined');
    assert.equal(r.recordingWithheld.analysedCatalogsOnly['recording-conflict'], 0, 'The analysed-only figure is kept, labelled as such');
    assert.equal(r.exclusions.moderatedBlocks.available, false);
    assert.equal(r.undatedBlocksWithheld.available, false);
    assert.equal(r.completion.available, false); assert.equal(r.recruitment.available, false);
  });
}

// --- Probe 3: other-method catalogs with no evidence have an unknown first use ---------------------------
{
  fresh();
  const a = target('Curve A', 'ie'), b = target('Curve B', 'ie');
  const d5 = Date.UTC(2026, 11, 5);
  const v2c = await catalog('2026-12', [a, b]);
  await storedBlock(v2c, 'browser:v2', d5, answered('a', d5));
  await catalog('2026-10', [a, b], 'uniform-reference-fixed10-v1');
  const used = await catalog('2026-11', [a, b], 'uniform-reference-fixed10-v1');
  await storedBlock(used, 'browser:v1', d5, answered('a', d5));
  const early = await report(d5 - 1), late = await report(now);
  measured.otherMethod = { early: early.otherMethodCatalogs ?? early.excludedOtherMethodCatalogs, late: late.otherMethodCatalogs ?? late.excludedOtherMethodCatalogs };
  check('other-method', () => {
    assert.deepEqual([early.otherMethodCatalogs.firstUsedByCutoff, early.otherMethodCatalogs.firstUseUnknown, early.excludedOtherMethodCatalogs], [0, 1, 1], 'A block-less catalog is unknown, not placed before the cutoff');
    assert.deepEqual([late.otherMethodCatalogs.firstUsedByCutoff, late.otherMethodCatalogs.firstUseUnknown, late.excludedOtherMethodCatalogs], [1, 1, 2]);
  });
}

// --- Probe 4: one fixture, every path: finished-with-skip, scoreable, unfinished and undated ----------------
{
  fresh();
  const a = target('Curve A', 'ie'), b = target('Curve B', 'ie');
  const d5 = Date.UTC(2026, 11, 10); // after the recorded recruitment changes, so every block is in their 'after' side
  const c = await catalog('2026-12', [a, b]);
  await storedBlock(c, 'browser:scoreable', d5, answered('a', d5));
  const skip = answered('a', d5); skip[4] = ['skip', d5 + 4];
  await storedBlock(c, 'browser:skip', d5, skip);
  await storedBlock(c, 'browser:open', d5, answered('b', d5, 3));
  const undated = answered('a', d5); undated[2] = ['a', null];
  await storedBlock(c, 'browser:undated', d5, undated);
  const pilotView = plain(await pilot.communityPilot(db, c)), r = await report(now);
  const primary = r.catalogs[0].primary, comp = r.completion, after = r.recruitment.changes[0].after;
  const pick = o => o && { assigned: o.assignedBlocks, finished: o.finishedBlocks, scoreable: o.scoreableBlocks ?? o.completeBlocks, withSkip: o.finishedWithSkipBlocks, incomplete: o.incompleteBlocks, complete: o.completeBlocks };
  measured.paths = { owner: { ...pick(pilotView), undated: pilotView.recordingChecks?.undatedAnswerBlocks }, primary: pick(primary), completion: { ...pick(comp), unchanged: comp.unchangedFirstOpenPositionSinceCutoff }, recruitmentAfter: after && { finishedRate: after.finishedRate, scoreableRate: after.scoreableRate, incompleteRate: after.incompleteRate }, undatedWithheld: r.undatedBlocksWithheld };
  check('paths', () => {
    const expected = { assigned: 3, finished: 2, scoreable: 1, withSkip: 1, incomplete: 1, complete: 1 };
    assert.deepEqual(pick(pilotView), expected, 'Default owner report (R2: incompleteBlocks 2, finished-with-skip counted as incomplete)');
    assert.deepEqual(pick(primary), expected, 'Per-catalog primary result');
    assert.deepEqual({ ...pick(comp), complete: comp.scoreableBlocks }, expected, 'Pooled completion');
    assert.deepEqual([after.finishedRate, after.scoreableRate, after.incompleteRate], [2 / 3, 1 / 3, 1 / 3], 'Recruitment uses the same definitions');
    assert.equal(pilotView.excludedFromScoringBlocks, 2); assert.equal(primary.excludedFromScoringBlocks, 2);
    assert.equal(pilotView.recordingChecks.undatedAnswerBlocks, 1); assert.equal(r.undatedBlocksWithheld, 1, 'The undated block is withheld on both paths (R2: owner path scored it)');
    assert.deepEqual(comp.unchangedFirstOpenPositionSinceCutoff, { 3: 1 }, 'Only the genuinely open block is unchanged since the cutoff');
  });
}

if (PROBE) console.log(JSON.stringify(measured, null, 1));
else console.log('PASS Codex R2 probes: withdrawn-only catalogs no longer trip the catalog limit; an omitted catalog gives unknown (not zero) recording, moderation and undated totals; block-less other-method catalogs have unknown first use; one fixture gives identical finished, scoreable, finished-with-skip and incomplete counts on the owner report, per-catalog result, pooled completion and recruitment; undated blocks withheld on every path.');
sql.close();
