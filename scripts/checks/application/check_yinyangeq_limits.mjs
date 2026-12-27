// Time limits and numbers in the lab's own account tools: moving old records to the YinYangEQ account and signing in its devices.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { routeWorld } from '../../route-fixture.mjs';

const { sql, env, record, own } = await routeWorld([]), db = env.DB;
const { outputFiles } = await build({
  stdin: { contents: "export * as account from './lib/yinyangeq-account'; export * as history from './lib/yinyangeq-history';", resolveDir: resolve('site') },
  bundle: true, platform: 'node', packages: 'external', format: 'cjs', write: false, logLevel: 'error', alias: { '@': resolve('site') },
});
const compiled = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(compiled, compiled.exports, createRequire(import.meta.url));
const { account, history } = compiled.exports;

const MINUTE = 60_000, realNow = Date.now;
async function after(minutes, work) { const start = realNow(); Date.now = () => start + minutes * MINUTE; try { return await work(); } finally { Date.now = realNow; } }

// Moving old records
const profile = await account.createProfileAccount(db), voter = randomUUID(), owner = { subject: 'owner', session: 'a'.repeat(64) };
const agreement = '2026-10-18-v7', [a, b] = [randomUUID(), randomUUID()];
if (!sql.prepare("SELECT 1 FROM privacy_accounts WHERE subject_id='owner'").get()) record('privacy_accounts', { subject_id: 'owner' });
sql.prepare('UPDATE privacy_accounts SET submissions_enabled=1, agreement_version=?').run(agreement);
for (const [subject_id, token_hash] of [['owner', owner.session], [profile.subject_id, 'b'.repeat(64)]]) record('privacy_sessions', { subject_id, token_hash, expires_at: realNow() + 1e9 });
for (const id of [a, b]) record('targets', { id, name: 'Fixture', creator: 'Fixture', points: '[[20,0],[20000,0]]', status: 'approved', created_at: 1000 });
function oldVote(created_at = 1000) {
  const id = randomUUID();
  record('votes', { id, winner_id: a, loser_id: b, voter_id: voter, created_at });
  own('vote', id, owner);
  return id;
}
const values = { 'target-lab-voter': voter, 'target-lab-trials': '[]' }, snapshot = { version: 1, values };
const capture = async code => await history.captureBraveHistory(db, 'owner', owner.session, code, snapshot);
async function captured() { const made = await history.createHistoryCapture(db); await capture(made.code); return made.id; }
async function move(claim, id) {
  const { digest } = await history.historyPreview(db, claim);
  return history.migrateHistoryBatch(db, claim, [{ kind: 'vote', id }], digest, true, 'Made-up reason for this exact record.', 'MOVE VERIFIED HISTORICAL RECORDS');
}
const holder = id => sql.prepare("SELECT subject_id FROM submission_owners WHERE record_kind='vote' AND record_id=?").get(id).subject_id;

const valid = oldVote();
await move(await captured(), valid);
assert.equal(holder(valid), profile.subject_id, 'a valid move works, so the cases below can tell');
const lateCode = await history.createHistoryCapture(db);
await assert.rejects(after(16, () => capture(lateCode.code)), undefined, 'a capture code after 16 minutes');
const slow = oldVote(), approved = await captured();
await assert.rejects(after(61, () => move(approved, slow)), undefined, 'an approval after 61 minutes');
assert.equal(holder(slow), 'owner');
const recent = oldVote(realNow() + 5000), claim = await captured();
await assert.rejects(move(claim, recent), undefined, 'a record newer than the account');
assert.equal(holder(recent), 'owner');

// Signing in devices
const devices = () => sql.prepare('SELECT COUNT(*) AS n FROM private_tester_devices').get().n;
const saved = await account.saveProfileSnapshot(db, profile.subject_id, 'First', snapshot);
async function claimed(label, snapshotId) { const grant = await account.createProfileGrant(db, label, snapshotId); return { id: grant.id, ...await account.claimProfileGrant(db, grant.code) }; }
const late = await claimed('Late', saved.id);
assert.ok((await account.profileGrantPreview(db, late.secret)).snapshot);
sql.prepare('UPDATE owner_profile_grants SET expires_at=1 WHERE id=?').run(late.id);
await assert.rejects(account.profileGrantPreview(db, late.secret), undefined, 'an expired code cannot read the private copy');
const changed = await claimed('Changed', saved.id), seen = await account.profileGrantPreview(db, changed.secret);
sql.prepare('UPDATE owner_profile_snapshots SET payload=? WHERE id=?').run(JSON.stringify({ version: 1, values: { ...values, 'target-lab-voter': randomUUID() } }), saved.id);
await assert.rejects(account.completeProfileGrant(db, changed.secret, true, seen.snapshotDigest), undefined, 'a copy that changed after it was reviewed');
assert.equal(devices(), 0);
while (devices() < 12) await account.completeProfileGrant(db, (await claimed('Device')).secret, false);
await assert.rejects(async () => account.completeProfileGrant(db, (await claimed('Thirteenth')).secret, false), undefined, 'a thirteenth device');
assert.equal(devices(), 12);
for (let n = 1; n < 20; n++) await account.saveProfileSnapshot(db, profile.subject_id, 'Copy ' + n, snapshot);
await assert.rejects(account.saveProfileSnapshot(db, profile.subject_id, 'One too many', snapshot), undefined, 'a twenty-first copy');
console.log('PASS YinYangEQ limits: capture code 15 minutes, approval one hour, only records from before the account, expired and changed sign-ins, 12 devices, 20 private copies.');
process.exit(0);
