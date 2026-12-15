// Codex R3 review (2026-12-11) findings 9 and 10, reproduced as permanent regressions (r4), and Codex R4 review
// (2026-12-12) finding 9 and its test notes (r5): each moderation figure names the catalogs it covers, the scheduler
// test checks the returned block, and the old resumability name is gone.
// Real scheduler tables, eligibility, scheduler and report on disposable SQLite with every migration. Synthetic only.
// Study time is the fixed Clock below; test sessions expire in 2100, so the result does not depend on the real date.
// The ownership guard compares session expiry with the real clock; the last block tests that separately.
// PROBE=1 prints the measured values without asserting.
const PROBE = process.env.PROBE === '1';
const fitters = await import(new URL('../../../site/lib/fitter-settings.ts', import.meta.url).href);

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import ts from 'typescript';

const migrations = readdirSync('site/drizzle').filter(f => f.endsWith('.sql')).sort().map(f => readFileSync('site/drizzle/' + f, 'utf8'));
let sql;
class Statement { constructor(query, args = []) { this.query = query; this.args = args; } bind(...args) { return new Statement(this.query, args); } async first() { return sql.prepare(this.query).get(...this.args) || null; } async all() { return { results: sql.prepare(this.query).all(...this.args) }; } async run() { return sql.prepare(this.query).run(...this.args); } }
const db = { prepare: q => new Statement(q), batch: async stmts => { sql.exec('BEGIN'); try { const r = []; for (const s of stmts) r.push(await s.run()); sql.exec('COMMIT'); return r; } catch (e) { sql.exec('ROLLBACK'); throw e; } } };
function fresh() { sql?.close(); sql = new DatabaseSync(':memory:'); sql.exec('PRAGMA foreign_keys=ON'); for (const m of migrations) sql.exec(m); }
const now = Date.UTC(2026, 11, 11, 12);
class Clock extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
function load(file, deps = {}) { const exports = {}; vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: n => { if (n === "@/lib/fitter-settings") return fitters; assert.ok(n in deps, n); return deps[n]; }, crypto, TextEncoder, TextDecoder, Date: Clock, Response, Request, URL, Headers, Uint32Array, console }); return exports; }

const input = load('site/lib/request-json.ts'), admin = load('site/lib/admin-contributions.ts', { '@/lib/request-json': input }), notice = load('site/lib/community-notice.ts');
const permission = load('site/lib/community-server.ts', { '@/lib/admin-contributions': admin, '@/lib/community-notice': notice });
const curves = load('site/lib/curve-version.ts'), type = load('site/lib/target-type.ts'), listening = load('site/lib/listening.ts'), estimator = load('site/lib/community-estimator.ts');
const targetVersion = load('site/lib/target-context-version.ts', { '@/lib/curve-version': curves, '@/lib/target-type': type });
const method = load('site/lib/community-method.ts'), eligibility = load('site/lib/community-eligibility.ts'), rigs = load('site/lib/reference-rig.ts');
const hash = c => c.repeat(64);
const songs = [{ url: 'song-0', duration: 60, sha256: hash('0') }, { url: 'song-1', duration: 60, sha256: hash('1') }];
const pool = { listeningPool: songs };
const deps = { '@/lib/community-method': method, '@/lib/request-json': input, '@/lib/admin-contributions': admin, '@/lib/community-server': permission, '@/lib/community-notice': notice, '@/lib/target-context-version': targetVersion, '@/lib/target-type': type, '@/lib/music-catalog': pool, '@/lib/listening': listening, '@/lib/matched-listening': load('site/lib/matched-listening.ts', { '@/lib/listening': listening }), '@/lib/reference-rig': rigs };
const reference = load('site/lib/community-reference.ts', deps);
const v2 = load('site/lib/community-v2-analyses.ts', { '@/lib/community-estimator': estimator, '@/lib/community-method': method, '@/lib/reference-rig': rigs });
const pilot = load('site/lib/community-pilot.ts', { '@/lib/target-type': type, '@/lib/reference-rig': rigs, '@/lib/community-method': method, '@/lib/community-v2-analyses': v2, '@/lib/music-catalog': pool, '@/lib/community-eligibility': eligibility, '@/lib/community-estimator': estimator, '@/lib/community-notice': notice, '@/lib/target-context-version': targetVersion });
const plain = value => JSON.parse(JSON.stringify(value));
const report = async cutoff => plain(await pilot.communityV2Report(db, cutoff));

// --- Stored-row fixture helpers --------------------------------------------------------------------------
function target(name) {
  const id = crypto.randomUUID();
  sql.prepare("INSERT INTO targets(id,name,creator,points,created_at,status,headphone_type,reference_system) VALUES(?,?,?,?,0,'approved','ie','711')").run(id, name, 'Fixture', JSON.stringify([[20, 0], [20000, 0]]));
  return id;
}
/** A v2 catalog for one month, under the period name the scheduler looks up for rig 711. */
async function catalog(month, targetIds) {
  const rows = targetIds.map(id => sql.prepare('SELECT id,name,points,measurement,headphone_type AS headphoneType,reference_system AS referenceSystem,submission_kind AS submissionKind,status FROM targets WHERE id=?').get(id));
  const id = crypto.randomUUID();
  sql.prepare('INSERT INTO community_catalogs VALUES(?,?,?,?,?,?)').run(id, `${month} · 711 · unrestricted-targets-v2`, 'ie', JSON.stringify(await Promise.all(rows.map(async r => ({ id: r.id, version: await targetVersion.targetContextVersion({ ...r }) })))), JSON.stringify(songs.map(s => ({ url: s.url, version: s.sha256 }))), method.COMMUNITY_METHOD);
  return id;
}
const joined = new Set();
async function participant(subject) {
  if (joined.has(subject)) return;
  joined.add(subject);
  sql.prepare("INSERT INTO privacy_accounts(subject_id,submissions_enabled,agreement_version) VALUES(?,1,'2026-10-18-v7')").run(subject);
  sql.prepare('INSERT INTO privacy_sessions VALUES(?,?,?)').run('session-' + subject, subject, Date.UTC(2100, 0, 1)); // SQLite compares expiry with the real clock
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
const undatedAnswers = n => Array.from({ length: n }, () => ['a', null]);
const moderate = id => sql.prepare("INSERT INTO community_moderation VALUES('community-reference',?,1,'Fixture exclusion')").run(id);
const reject = id => sql.prepare("UPDATE targets SET status='rejected' WHERE id=?").run(id);
const inOneTransaction = async fn => { sql.exec('BEGIN'); try { await fn(); sql.exec('COMMIT'); } catch (e) { sql.exec('ROLLBACK'); throw e; } };

const measured = {};
const check = fn => { if (!PROBE) fn(); };
const t0 = Date.UTC(2026, 11, 2);

// --- Finding 9: moderation is counted in changed catalogs; every figure names the catalogs it covers ---------
const reasonFor = total => total.reason;
{
  // Codex R3 case: one catalog, one moderated block, then a target changes. No operational omission: complete totals.
  fresh(); joined.clear();
  const a = target('Curve A'), b = target('Curve B');
  const c = await catalog('2026-12', [a, b]);
  await storedBlock(c, 'browser:kept', t0, answered('a', t0));
  moderate(await storedBlock(c, 'browser:moderated', t0, answered('b', t0)));
  const before = await report(now);
  reject(b);
  const after = await report(now);
  measured.changedCatalog = { before: before.exclusions.moderatedBlocks, after: after.exclusions.moderatedBlocks, byKind: after.exclusions.moderatedByCatalogKind, notScored: after.catalogsNotScored.map(x => x.kind), coverage: after.coverage, recordingWithheld: after.recordingWithheld, undated: after.undatedBlocksWithheld };
  check(() => {
    assert.equal(before.exclusions.moderatedBlocks, 1);
    assert.deepEqual(before.exclusions.moderatedByCatalogKind, { analysedCatalogs: 1, protocolExcludedCatalogs: 0 });
    assert.deepEqual(after.catalogsNotScored.map(x => x.kind), ['protocol']);
    assert.equal(after.coverage.complete, true, 'A protocol exclusion is not an operational omission');
    assert.equal(after.exclusions.moderatedBlocks, 1, 'R3: the changed catalog was skipped and moderation read 0');
    assert.deepEqual(after.exclusions.moderatedByCatalogKind, { analysedCatalogs: 0, protocolExcludedCatalogs: 1 });
    assert.equal(after.recordingWithheld.available, false, 'Block totals do not cover the skipped catalog');
    assert.deepEqual(after.recordingWithheld.scope, { analysedCatalogs: 0, protocolExclusions: 1, operationalOmissions: 0 });
    assert.equal(after.undatedBlocksWithheld.available, false);
    assert.equal(after.undatedBlocksWithheld.analysedCatalogsOnly, 0);
  });
}
{
  // Mixed: one analysed catalog with a moderated block, one changed catalog with a moderated block. Decisions stay.
  fresh(); joined.clear();
  const a = target('Curve A'), b = target('Curve B'), c = target('Curve C'), d = target('Curve D');
  const kept = await catalog('2026-11', [a, b]), changed = await catalog('2026-12', [c, d]);
  await storedBlock(kept, 'browser:k1', t0, answered('a', t0));
  moderate(await storedBlock(kept, 'browser:k2', t0, answered('a', t0)));
  await storedBlock(kept, 'browser:k3', t0, answered('b', t0), hash('9'));
  moderate(await storedBlock(changed, 'browser:c1', t0, answered('a', t0)));
  reject(d);
  const r = await report(now), ie = r.types.find(t => t.listenerType === 'ie');
  measured.mixed = { moderated: r.exclusions.moderatedBlocks, byKind: r.exclusions.moderatedByCatalogKind, recordingWithheld: r.recordingWithheld, decision: ie.typeTrigger.decision, complete: ie.completeBlocks };
  check(() => {
    assert.equal(r.exclusions.moderatedBlocks, 2, 'With no operational omission the moderation count is a complete total');
    assert.deepEqual(r.exclusions.moderatedByCatalogKind, { analysedCatalogs: 1, protocolExcludedCatalogs: 1 });
    assert.equal(r.recordingWithheld.available, false);
    assert.equal(r.recordingWithheld.analysedCatalogsOnly['recording-conflict'], 1, 'The analysed catalog keeps its own count, labelled as such');
    assert.deepEqual(r.recordingWithheld.scope, { analysedCatalogs: 1, protocolExclusions: 1, operationalOmissions: 0 });
    assert.notEqual(ie.typeTrigger.decision, 'unavailable', 'A protocol exclusion keeps the decision for the remaining evidence');
    assert.equal(ie.completeBlocks, 1);
    assert.match(r.completion.reconcileScope, /analysed catalogs only.*undated-answer.*catalogsNotScored/, 'Completion names its population');
    assert.match(r.recruitment.scope, /^Analysed catalogs only/, 'Recruitment names its population');
  });
}
{
  // R4 case A: no analysed catalog, one changed catalog with one moderated block, one catalog over the online limit.
  fresh(); joined.clear();
  const a = target('Curve A'), b = target('Curve B'), c = target('Curve C'), d = target('Curve D');
  const big = await catalog('2026-11', [a, b]), changed = await catalog('2026-12', [c, d]);
  await inOneTransaction(async () => { for (let i = 0; i < 501; i++) await storedBlock(big, `browser:big-${i}`, t0, answered('a', t0)); });
  moderate(await storedBlock(changed, 'browser:c1', t0, answered('a', t0)));
  reject(d);
  const r = await report(now), m = r.exclusions.moderatedBlocks;
  measured.caseA = { notScored: r.catalogsNotScored.map(x => x.kind).sort(), coverage: r.coverage, moderated: m, byKind: r.exclusions.moderatedByCatalogKind, recordingWithheld: r.recordingWithheld };
  check(() => {
    assert.deepEqual(r.catalogsNotScored.map(x => x.kind).sort(), ['operational', 'protocol']);
    assert.deepEqual([r.coverage.complete, r.coverage.operationalOmissions, r.coverage.protocolExclusions], [false, 1, 1]);
    for (const total of [r.recordingWithheld, r.undatedBlocksWithheld, m]) {
      assert.equal(total.available, false, 'Nothing is a total when a catalog was never examined');
      assert.deepEqual(total.scope, { analysedCatalogs: 0, protocolExclusions: 1, operationalOmissions: 1 });
    }
    // R4: analysedCatalogsOnly was 1, counting the changed catalog's moderated block under the analysed label.
    assert.deepEqual([m.analysedCatalogsOnly, m.protocolExcludedCatalogsOnly, m.knownSubtotal], [0, 1, 1]);
    assert.deepEqual(r.exclusions.moderatedByCatalogKind, { analysedCatalogs: 0, protocolExcludedCatalogs: 1 });
    assert.match(reasonFor(m), /1 catalog\(s\) not examined \(operational limit\), so their moderated blocks are unknown/);
    assert.match(reasonFor(m), /protocolExcludedCatalogsOnly covers the 1 protocol-excluded catalog\(s\), whose moderated blocks were counted/);
    assert.doesNotMatch(reasonFor(m), /not read/, 'The moderation query does read changed catalogs');
    assert.match(r.recordingWithheld.reason, /1 catalog\(s\) not examined.*1 catalog\(s\) excluded by protocol \(targets changed\), whose blocks were not read for this figure\. This figure covers only the 0 analysed catalog\(s\)\./);
    assert.deepEqual([r.recordingWithheld.analysedCatalogsOnly['recording-conflict'], r.undatedBlocksWithheld.analysedCatalogsOnly], [0, 0]);
    assert.equal(r.completion.available, false);
  });
}
{
  // R4 case B: one analysed catalog with one moderated block, one changed catalog with two, and one over-limit
  // catalog with one moderated block beside 501 unmoderated blocks.
  fresh(); joined.clear();
  const a = target('Curve A'), b = target('Curve B'), c = target('Curve C'), d = target('Curve D'), e = target('Curve E'), f = target('Curve F');
  const kept = await catalog('2026-10', [a, b]), big = await catalog('2026-11', [c, d]), changed = await catalog('2026-12', [e, f]);
  await storedBlock(kept, 'browser:k1', t0, answered('a', t0));
  moderate(await storedBlock(kept, 'browser:k2', t0, answered('a', t0)));
  await inOneTransaction(async () => { for (let i = 0; i < 501; i++) await storedBlock(big, `browser:big-${i}`, t0, answered('a', t0)); });
  moderate(await storedBlock(big, 'browser:big-moderated', t0, answered('a', t0)));
  moderate(await storedBlock(changed, 'browser:c1', t0, answered('a', t0)));
  moderate(await storedBlock(changed, 'browser:c2', t0, answered('b', t0)));
  reject(f);
  const r = await report(now), m = r.exclusions.moderatedBlocks, ie = r.types.find(t => t.listenerType === 'ie');
  measured.caseB = { moderated: m, byKind: r.exclusions.moderatedByCatalogKind, recordingWithheld: r.recordingWithheld, undated: r.undatedBlocksWithheld, decision: ie.typeTrigger.decision, completion: r.completion.available };
  check(() => {
    assert.deepEqual(r.catalogsNotScored.map(x => x.kind).sort(), ['operational', 'protocol']);
    assert.equal(m.available, false, 'The over-limit catalog was not examined, so the complete moderation total is unknown');
    // R4: analysedCatalogsOnly was 3. The over-limit catalog's moderated block is in no figure.
    assert.deepEqual([m.analysedCatalogsOnly, m.protocolExcludedCatalogsOnly, m.knownSubtotal], [1, 2, 3]);
    assert.deepEqual(m.scope, { analysedCatalogs: 1, protocolExclusions: 1, operationalOmissions: 1 });
    assert.match(reasonFor(m), /analysedCatalogsOnly covers the 1 analysed catalog\(s\); protocolExcludedCatalogsOnly covers the 1 protocol-excluded catalog\(s\)/);
    assert.deepEqual(r.exclusions.moderatedByCatalogKind, { analysedCatalogs: 1, protocolExcludedCatalogs: 2 });
    for (const total of [r.recordingWithheld, r.undatedBlocksWithheld]) {
      assert.equal(total.available, false);
      assert.deepEqual(total.scope, { analysedCatalogs: 1, protocolExclusions: 1, operationalOmissions: 1 });
      assert.match(total.reason, /This figure covers only the 1 analysed catalog\(s\)\./);
    }
    assert.equal(r.undatedBlocksWithheld.analysedCatalogsOnly, 0);
    assert.equal(ie.typeTrigger.decision, 'unavailable', 'An operational omission withholds the affected decision');
    assert.equal(r.completion.available, false);
  });
}

// --- Finding 10: the report describes what was unchanged since the cutoff; it does not predict the scheduler -
{
  // Today is December 11 and the scheduler reads only the December catalog. First a November-only block.
  fresh(); joined.clear();
  const a = target('Curve A'), b = target('Curve B');
  const nov = await catalog('2026-11', [a, b]);
  const n0 = Date.UTC(2026, 10, 20);
  const novBlock = await storedBlock(nov, 'browser:p', n0, answered('a', n0, 3));
  const onlyNov = await report(now), novNext = await reference.nextReference(db, 'browser:p', true, 'ie', '711');
  // Then a December block, and a December block with an undated answer from another listener.
  const dec = await catalog('2026-12', [a, b]);
  const decBlock = await storedBlock(dec, 'browser:p', t0, answered('a', t0, 3));
  await storedBlock(dec, 'browser:undated', t0, [...answered('a', t0, 2), ['b', null]]);
  const r = await report(now), next = await reference.nextReference(db, 'browser:p', true, 'ie', '711');
  measured.months = { novOnly: { unchanged: onlyNov.completion.unchangedFirstOpenPositionSinceCutoff, next: novNext }, unchanged: r.completion.unchangedFirstOpenPositionSinceCutoff, open: r.completion.openAtCutoffFirstPosition, since: r.completion.unfinishedAtCutoffAnsweredSince, undated: r.undatedBlocksWithheld, nextBlockIsDecember: next.block === decBlock, nextOrdinal: next.assignment?.ordinal ?? null, text: r.completion.resumability };
  check(() => {
    assert.deepEqual(onlyNov.completion.unchangedFirstOpenPositionSinceCutoff, { 3: 1 }, 'The November block is described');
    assert.deepEqual(plain(novNext), { block: null }, 'The December scheduler does not return a November-only block');
    assert.deepEqual(r.completion.openAtCutoffFirstPosition, { 3: 2 });
    assert.equal(r.completion.unfinishedAtCutoffAnsweredSince, 0);
    assert.deepEqual(r.completion.unchangedFirstOpenPositionSinceCutoff, { 3: 2 }, 'Both blocks were open at 3 and nothing was answered since');
    assert.equal(next.block, decBlock, 'The scheduler returns the December block');
    assert.notEqual(next.block, novBlock);
    assert.equal(next.assignment.ordinal, 3, 'Ordinal checked separately from the block');
    assert.equal(r.undatedBlocksWithheld, 1, 'The undated block is withheld as a complete total and is in neither map');
    assert.doesNotMatch(r.completion.resumability, /still unanswered today, where the scheduler would resume/, 'R3 text claimed scheduler resumption');
    assert.match(r.completion.resumability, /does not say whether the scheduler/);
    assert.doesNotMatch(r.completion.resumability, /resumableAtFirstOpenPosition/);
    assert.doesNotMatch(r.cutoffScope, /reported as resumable/);
    assert.equal('resumableAtFirstOpenPosition' in r.completion, false, 'R4: the deprecated name was removed');
  });
}
{
  // A December cutoff after answer two; answer three was recorded since. The scheduler can resume at 3 today,
  // and the report says only that the block changed since the cutoff.
  fresh(); joined.clear();
  const a = target('Curve A'), b = target('Curve B');
  const dec = await catalog('2026-12', [a, b]);
  const block = await storedBlock(dec, 'browser:p', t0, answered('a', t0, 3));
  await storedBlock(dec, 'browser:undated', t0, undatedAnswers(1));
  const r = await report(t0 + 1), next = await reference.nextReference(db, 'browser:p', true, 'ie', '711');
  measured.answeredSince = { open: r.completion.openAtCutoffFirstPosition, since: r.completion.unfinishedAtCutoffAnsweredSince, unchanged: r.completion.unchangedFirstOpenPositionSinceCutoff, undated: r.undatedBlocksWithheld, nextOrdinal: next.assignment?.ordinal ?? null };
  check(() => {
    assert.deepEqual([r.completion.openAtCutoffFirstPosition, r.completion.unfinishedAtCutoffAnsweredSince, r.completion.unchangedFirstOpenPositionSinceCutoff], [{ 2: 1 }, 1, {}]);
    assert.equal(r.undatedBlocksWithheld, 1);
    assert.equal(next.block, block);
    assert.equal(next.assignment.ordinal, 3);
    assert.equal('resumableAtFirstOpenPosition' in r.completion, false);
  });
}

// --- Session lifetime is separate from study time: the ownership guard uses the real clock ------------------
{
  fresh(); joined.clear();
  target('Curve A'); target('Curve B');
  await participant('browser:s');
  sql.prepare('INSERT INTO privacy_sessions VALUES(?,?,?)').run('expired-session', 'browser:s', 1);
  let expired = null;
  try { await reference.startReference(db, 'browser:s', 'expired-session', true, 'ie', 'a'.repeat(64), '711'); } catch (e) { expired = String(e.message); }
  const started = await reference.startReference(db, 'browser:s', 'session-browser:s', true, 'ie', 'a'.repeat(64), '711');
  measured.sessionExpiry = { expired, startedOrdinal: started.assignment?.ordinal ?? null };
  check(() => {
    assert.match(expired ?? '', /Active participation or independently verified legacy ownership required/, 'An expired session cannot start a block');
    assert.equal(started.assignment.ordinal, 0, 'A live session can');
  });
}

if (PROBE) console.log(JSON.stringify(measured, null, 1));
else console.log('PASS Codex R3 findings 9 and 10 and R4 finding 9: moderation is counted in changed catalogs and split by catalog kind, and with an operational omission each subtotal names the catalogs it covers; recording and undated totals stay scoped to analysed catalogs; decisions stay for remaining evidence and are withheld for operational omissions; the report describes first open positions unchanged since the cutoff, the scheduler returns only the current month\'s block, the deprecated name is gone, and an expired session cannot start a block.');
sql.close();
