// Deleting data, agreeing and withdrawing through the real /api/my-data. Made-up listeners have a record in every table that
// can hold their data, so a new table that deletion forgets makes this check fail.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ACCOUNT_SYNC_NOTICE_VERSION } from '../../../site/lib/account-sync-notice.mjs';
import { RETROSPECTIVE_NOTICE_VERSION } from '../../../site/lib/legacy-notice.ts';
import { routeWorld } from '../../route-fixture.mjs';

const world = await routeWorld(['my-data']);
const { asHistory, call, count, own, record, sql } = world;
const NOW = Date.now(), SONG = '/shared-song.flac';
const tables = sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(row => row.name);
// Tables that hold nothing about one listener. A table that is neither here nor filled below makes the check fail.
const notPersonal = new Set([
  'public_write_limits', 'public_write_penalties', 'privacy_erasure_scope', // cleared by the site itself, no account in them
  'deletion_daily_totals', 'personal_research_deletion_totals', 'community_personal_deletion_totals', 'guided_tuning_deletion_totals', 'ranking_change_days', // daily totals
  'statistics_archive', 'archive_source_revision', 'archive_releases', 'ranking_revision', // protected statistics and counters
  'site_access_settings', 'community_catalogs', 'community_moderation', // set by the owner
  'embed_shootouts', 'embed_shootout_runs', // anonymous, not linked to an account
]);
const ownerOnly = name => name.startsWith('owner_'); // the lab's own account has its own confirmation, tested below

function filled(tag) {
  const person = world.listener({ songs: true }), subject_id = person.subject, account = subject_id.slice('browser:'.length), invite_id = 'open-' + account;
  const visitor = randomUUID(), ids = {};
  const submit = (kind, table, row, id = randomUUID()) => { ids[kind] = id; own(kind, id, person); record(table, { id, ...row }); return id; };
  const dated = row => ({ created_at: NOW, ...row });
  const choice = dated({ subject_id, result: 'a', headphone_type: 'ie', target_a_id: 'a', target_b_id: 'b', playback_json: '[]', selection_json: '{}', phase: 'explore', round_number: 1 });
  asHistory(() => {
    // One blind comparison: the pair, the vote, the run and the description
    const target = submit('target', 'targets', dated({ name: tag, creator: tag, points: '[]', status: 'pending' }));
    const trial = submit('trial', 'ranked_trials', { voter_id: visitor, test_mode: 'blind', side_a: target, side_b: 'flat', issued_at: NOW });
    submit('vote', 'votes', dated({ voter_id: visitor, winner_id: target, loser_id: 'flat', test_mode: 'blind' }), trial);
    record('ranked_pair_claims', { voter_id: visitor, test_mode: 'blind', first_id: target, second_id: 'flat', trial_id: trial });
    const run = submit('run', 'listening_runs', dated({ voter_id: visitor, test_mode: 'blind', trial_id: trial, target_a_id: target, target_b_id: 'flat', result: 'a', intervals: '[]' }));
    for (const [record_kind, record_id] of [['trial', trial], ['vote', trial], ['run', run]]) record('comparison_records', { record_kind, record_id, comparison_id: trial });
    submit('feedback', 'feedback_submissions', dated({ participant_id: visitor, comparison_id: trial, other_reason: tag }));
    record('moderation_events', dated({ record_kind: 'vote', record_id: trial, action: 'remove', reason: tag, actor: 'admin' }));
    // Other submissions
    submit('open', 'comparison_choices', dated({ participant_id: visitor, test_mode: 'open', result: 'a' }));
    const measurement = submit('measurement', 'research_measurements', dated({ contributor_id: visitor, name: tag, files: '[]' }));
    record('research_measurement_chunks', { measurement_id: measurement, kind: 'fr', chunk_index: 0, base64: tag });
    submit('export', 'preference_exports', dated({ target_name: tag, export_kind: 'saved-eq', contents: tag }));
    submit('suggestion', 'suggestions', dated({ title: tag, artist: tag }));
    submit('guided', 'guided_tuning_sessions', dated({ start_label: tag, record: '{}', updated_at: NOW }));
    record('music_votes', { user_id: subject_id, track_url: SONG, choice: 'keep', updated_at: NOW });
    own('music', JSON.stringify([subject_id, SONG]), person);
    record('eq_preset_reactions', dated({ id: randomUUID(), subject_id, model_id: 'm' + tag, preset_id: 'p', choice: 'up' }));
    // Personal tournament and Community checks
    record('personal_research_permissions', { subject_id, enabled: 1 });
    submit('personal', 'personal_research_choices', choice);
    record('community_personal_permissions', { subject_id, enabled: 1 });
    submit('community', 'community_personal_choices', choice);
    const catalog = 'catalog-' + tag, target_a_id = 'a', target_b_id = 'b';
    record('community_catalogs', { id: catalog, period: tag, headphone_type: 'ie', catalog_json: '[]', music_json: '[]' });
    const block = submit('community-reference', 'community_reference_blocks', dated({ subject_id, catalog_id: catalog }));
    record('community_reference_assignments', { id: randomUUID(), block_id: block, ordinal: 1, pair_probability: 1, side_probability: 0.5, recording_probability: 1, target_a_id, target_b_id });
    // Account, username, requests and permissions
    record('listener_nicknames', { subject_id, nickname: tag });
    record('ear_practice_profiles', { subject_id, username: tag, public_credit: 1 });
    record('ear_practice_scores', dated({ subject_id, protocol: 'p', attempts: 1 }));
    record('ear_practice_sets', dated({ subject_id, id: randomUUID(), protocol: 'p', stage: 1, bands: '[]' }));
    record('activity_events', dated({ id: randomUUID(), subject_id, session_id: 's', event_type: 'visit', route: '/' }));
    const request = randomUUID();
    record('legacy_review_requests', dated({ id: request, subject_id, record_kind: 'vote', record_id: trial, message: tag, status: 'approved' }));
    record('legacy_record_verifications', { record_kind: 'vote', record_id: trial, subject_id, request_id: request });
    record('legacy_review_requests', dated({ id: randomUUID(), subject_id, record_kind: 'run', record_id: run, message: tag, status: 'pending' }));
    record('legacy_review_requests', dated({ id: randomUUID(), subject_id, record_kind: 'vote', record_id: randomUUID(), message: tag, status: 'rejected' })); // about a record that is not linked
    for (const target_id of [target, randomUUID()]) record('target_removal_requests', dated({ id: randomUUID(), target_id, subject_id, message: tag, status: 'pending' }));
    const study_id = randomUUID();
    record('archive_studies', { id: study_id, target_a: 'a' + study_id, target_b: 'b', mode: 'blind', headphone_type: 'ie', start_at: 1, end_at: 2, seal_after: 3, source_mode: 'retrospective' });
    record('retrospective_permissions', { study_id, subject_id, enabled: 1 });
    // Linked browsers, phones, Sync and recovery
    const device = 'device-' + tag, sync_id = 'sync-' + tag, version_id = randomUUID();
    record('private_tester_devices', { session_hash: device, invite_id, data_token_hash: 'd' + tag });
    record('account_device_status', { id: 'status-' + tag, session_hash: device, label: tag });
    record('browser_pairings', { code_hash: 'pair-' + tag, invite_id });
    record('browser_ownership_codes', { session_hash: person.session, code_hash: 'own-' + tag, expires_at: NOW });
    record('account_sync_permissions', { subject_id, enabled: 1 });
    record('account_browser_sync', { subject_id, epoch: 'e', payload: JSON.stringify({ tag }) });
    record('account_sync_versions', dated({ id: version_id, subject_id, device_id: 'status-' + tag, epoch: 'e', manifest: '{}' }));
    record('account_sync_entries', { version_id, storage_key: 'k', entry_index: 0, part_count: 1, content_hash: tag });
    record('account_sync_parts', { version_id, storage_key: 'k', entry_index: 0, part_index: 0, payload: tag });
    record('companion_library_grants', { device_id: 'status-' + tag, challenge: 'grant-' + tag, subject_id, expires_at: NOW });
    record('companion_preset_history', { id: randomUUID(), subject_id, model: '5K', name: tag, kind: 'main', main_name: tag, saved_at: NOW });
    record('sync_recovery_accounts', { sync_id, subject_id, invite_id });
    record('sync_recovery_passkeys', dated({ credential_id: 'key-' + tag, sync_id, label: tag }));
    record('sync_recovery_codes', { sync_id, code_hash: 'code-' + tag });
    record('sync_recovery_challenges', { challenge: 'question-' + tag, purpose: 'register', sync_id, expires_at: NOW });
  });
  return { person, account, visitor, tag, ids, kept: { catalog: 'catalog-' + tag } };
}
/** Rows that still name the listener, by table. */
function left({ person, account, visitor, tag, ids, kept }) {
  const names = [account, person.session, visitor, tag, ...Object.values(ids)], found = {};
  for (const table of tables) for (const row of sql.prepare(`SELECT * FROM ${table}`).all()) {
    if (table === 'community_catalogs' && row.id === kept.catalog) continue;
    if (names.some(name => JSON.stringify(row).includes(name))) (found[table] ??= []).push(row);
  }
  return found;
}
const erase = (who, body, options = {}) => call('DELETE', '/api/my-data', { as: who.person, body, ...options });
async function refused(status, answer, why) {
  const before = world.stored(), response = await answer();
  assert.equal(response.status, status, `${why}: ${response.text}`);
  assert.equal(world.stored(), before, why + ' changes nothing');
}

const one = filled('Aaaaaa'), two = filled('Bbbbbb'), three = filled('Cccccc');
const unfilled = tables.filter(table => !left(one)[table] && !notPersonal.has(table) && !ownerOnly(table) && table !== 'archive_studies');
assert.deepEqual(unfilled, [], 'every table is filled here or listed as not personal');
const others = () => JSON.stringify([left(two), left(three)]), untouched = others();

// Refused deletions
const ALL = { scope: 'all', confirmation: 'DELETE ALL MY DATA' }, ONE = { scope: 'one', kind: 'vote', id: one.ids.vote, confirmation: 'DELETE' };
await refused(400, () => erase(one, { scope: 'all', confirmation: 'yes' }), 'everything without the typed words');
await refused(400, () => erase(one, { ...ONE, confirmation: '' }), 'one submission without the typed word');
for (const body of [ALL, ONE]) await refused(403, () => erase(one, body, { origin: 'https://other.invalid' }), 'a deletion sent from another site');
await refused(404, () => erase(one, { ...ONE, id: two.ids.vote }), 'the vote of another listener');

// One submission at a time
const deleteOne = async (kind, id) => { const answer = await erase(one, { scope: 'one', kind, id, confirmation: 'DELETE' }); assert.equal(answer.status, 200, `${kind}: ${answer.text}`); };
await deleteOne('music', SONG);
assert.deepEqual([one, two].map(who => count('music_votes', 'user_id=?', who.person.subject)), [0, 1], 'only the own vote for a song is gone');
await deleteOne('run', one.ids.run);
for (const [table, column, id] of [['votes', 'id', one.ids.vote], ['ranked_trials', 'id', one.ids.vote], ['listening_runs', 'id', one.ids.run],
  ['feedback_submissions', 'id', one.ids.feedback], ['ranked_pair_claims', 'trial_id', one.ids.vote], ['legacy_review_requests', 'record_id', one.ids.vote], ['legacy_review_requests', 'record_id', one.ids.run]])
  assert.equal(count(table, column + '=?', id), 0, `${table}: the whole comparison is gone`);
for (const kind of ['export', 'suggestion', 'target', 'open', 'measurement', 'personal', 'community', 'community-reference', 'guided']) await deleteOne(kind, one.ids[kind]);
for (const [kind, id] of Object.entries(one.ids)) assert.deepEqual(tables.filter(table => sql.prepare(`SELECT * FROM ${table}`).all().some(row => Object.values(row).includes(id))), [], kind + ' leaves nothing');
assert.equal(others(), untouched, 'other listeners keep everything');

// Everything
const gone = await erase(two, ALL);
assert.equal(gone.status, 200, gone.text);
assert.equal(gone.headers.getSetCookie().filter(cookie => /Max-Age=0/.test(cookie)).length, 3, 'this browser is signed out');
const rest = left(two);
delete rest.sync_recovery_challenges; // a one-time question without an account in it, which ends by itself after minutes
assert.deepEqual(Object.keys(rest), [], 'nothing is left of the listener');
assert.ok(Object.keys(left(three)).length > 40);

// The lab's own account needs a second confirmation
asHistory(() => record('owner_public_profiles', { slug: 'yinyangeq', subject_id: three.person.subject, invite_id: 'open-' + three.account }));
for (const extra of [{}, { includeOwnerAccount: true }, { ownerAccountConfirmation: 'INCLUDE YINYANGEQ ACCOUNT' }])
  for (const body of [ALL, { ...ONE, id: three.ids.vote }]) await refused(403, () => erase(three, { ...body, ...extra }), 'the protected account');

// Nothing starts without a yes
const agreement = sql.prepare('SELECT agreement_version AS version FROM privacy_accounts WHERE subject_id=?').get(three.person.subject).version;
const me = world.listener({ agreed: false }), off = { submissionsEnabled: false, shareMusic: false }, join = { submissionsEnabled: true, shareMusic: false, acknowledged: true, noticeVersion: agreement };
const change = body => call('PATCH', '/api/my-data', { as: me, body });
for (const acknowledged of [undefined, false, 'true', 1]) await refused(400, () => change({ ...join, acknowledged }), 'taking part without a yes');
await refused(400, () => change({ ...join, noticeVersion: 'older' }), 'taking part under an older agreement');
await refused(400, () => change({ ...off, syncEnabled: true, syncNoticeVersion: ACCOUNT_SYNC_NOTICE_VERSION }), 'Sync without its own yes');
assert.equal((await change(join)).status, 200);
const shown = async () => { const { submissionsEnabled, activityMonitoringEnabled } = (await call('GET', '/api/my-data?view=choices', { as: me })).json; return [submissionsEnabled, activityMonitoringEnabled]; };
assert.equal((await shown())[0], true);
sql.prepare("UPDATE privacy_accounts SET agreement_version='older', activity_monitoring_enabled=1, activity_monitoring_version='older' WHERE subject_id=?").run(me.subject);
assert.deepEqual(await shown(), [false, false], 'a yes to an older text no longer counts');

// Withdrawal also ends the permission for older studies
const study_id = randomUUID();
asHistory(() => {
  record('archive_studies', { id: study_id, target_a: 'x', target_b: 'y', mode: 'blind', headphone_type: 'ie', start_at: 1, end_at: 2, source_mode: 'retrospective' });
  record('retrospective_permissions', { study_id, subject_id: me.subject, enabled: 1 });
});
const permission = () => ({ ...sql.prepare('SELECT enabled, withdrawn_at IS NOT NULL AS dated FROM retrospective_permissions WHERE subject_id=?').get(me.subject) });
assert.equal((await change(off)).status, 200);
assert.deepEqual(permission(), { enabled: 0, dated: 1 });
assert.equal((await change({ ...off, retrospectiveChoices: [{ studyId: study_id, enabled: true }], retrospectiveAcknowledged: true, retrospectiveNoticeVersion: RETROSPECTIVE_NOTICE_VERSION })).status, 200);
assert.equal(permission().enabled, 0, 'no permission for older studies without taking part');

console.log(`PASS deleting my data: ${Object.keys(left(three)).length} tables filled, refused requests, single deletions, everything, the protected account, agreement and withdrawal.`);
process.exit(0);
