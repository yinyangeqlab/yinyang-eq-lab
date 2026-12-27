// Read routes through the real schema: a database fault is a 503 with a short message, song votes are counted in the database,
// and the Studio headphone list is sent again only when it can have changed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { routeWorld } from '../../route-fixture.mjs';

const admin = ['ranking-changes', 'target-removals', 'community-pilot'].map(name => 'owner-research/' + name);
const world = await routeWorld(['suggestions', 'targets', 'research', 'music-votes', 'headphone-catalog', ...admin]);
const { call, env, listener, record } = world, prepare = env.DB.prepare;

const reads = ['suggestions', 'targets', 'targets?view=list', 'research', 'research?view=tuning', ...admin].map(name => '/api/' + name);
const as = path => path.includes('owner-research') ? world.admin : {};
for (const path of reads) {
  const answer = await call('GET', path, { as: as(path) });
  assert.equal(answer.status, 200, path);
  if (/targets|suggestions/.test(path)) assert.match(answer.headers.get('Cache-Control'), /^private, no-store$/, path);
}
const first = listener(), second = listener();
env.DB.prepare = query => { if (!/privacy_|private_tester|public_write/.test(query)) throw Error('no such table: secret_name'); return prepare(query); };
const faults = [...reads.map(path => ['GET', path, { as: as(path) }]), ['POST', '/api/suggestions', { as: first, body: { title: 'Made-up title', artist: 'Fixture' } }]];
for (const [method, path, options] of faults) {
  const answer = await call(method, path, options);
  assert.equal(answer.status, 503, `${method} ${path}`);
  assert.ok(answer.json.error && !/secret_name|SELECT/i.test(answer.text), path);
  if (method === 'GET') assert.match(answer.headers.get('Cache-Control'), /^private, no-store$/, path);
}
env.DB.prepare = prepare;

// Song votes: everyone's totals, only the caller's own choices, and neither test accounts nor songs that are gone.
const [song, other] = JSON.parse(readFileSync('site/data/listening-pool-local.json', 'utf8')).map(track => track.url);
const vote = (user_id, track_url, choice) => record('music_votes', { user_id, track_url, choice });
for (const [person, url, choice] of [[first.subject, song, 'keep'], [second.subject, song, 'keep'], [second.subject, other, 'pass'], ['owner', song, 'pass'], ['invite:layout-test-only', song, 'pass'], [first.subject, 'https://fixture.invalid/gone', 'keep']]) vote(person, url, choice);
const queries = [];
env.DB.prepare = query => { queries.push(query); return prepare(query); };
// The gate names the signed-in listener to this route.
const signedIn = person => person && { as: person, headers: { 'oai-authenticated-user-id': person.subject, 'oai-authenticated-user-email': 'listener@fixture.invalid' } };
const votes = async person => (await call('GET', '/api/music-votes', signedIn(person))).json;
const totals = { keep: 2, pass: 1 }, byTrack = { [song]: { keep: 2, pass: 0 }, [other]: { keep: 0, pass: 1 } };
assert.deepEqual(await votes(), { totals, byTrack, mine: {}, signedIn: false, testOnly: false });
assert.deepEqual(await votes({ subject: 'owner' }), { totals, byTrack, mine: {}, signedIn: true, testOnly: true });
assert.deepEqual(await votes(first), { totals, byTrack, mine: { [song]: 'keep' }, signedIn: true, testOnly: false });
assert.ok(queries.filter(query => /"music_votes"/.test(query)).every(query => /group by|"user_id" = \?/i.test(query)), 'No query returns the votes of other listeners');
env.DB.prepare = prepare;
const changed = await call('POST', '/api/music-votes', { ...signedIn(first), body: { trackUrl: song, choice: 'pass' } });
assert.deepEqual([changed.json.byTrack[song], changed.json.mine], [{ keep: 1, pass: 1 }, { [song]: 'pass' }]);
const removed = await call('POST', '/api/music-votes', { ...signedIn(first), body: { trackUrl: song, choice: null } });
assert.deepEqual([removed.json.byTrack[song], removed.json.mine], [{ keep: 1, pass: 0 }, {}]);

// The Studio list: the same tag is answered without the list, and the tag changes when direct loading comes or goes.
const list = '/api/headphone-catalog?catalog=peqdb-studio';
const studio = tag => call('GET', list, { headers: tag ? { 'If-None-Match': tag } : {} });
const without = await studio(), tag = without.headers.get('ETag');
assert.match(tag, /^W\/"[\w.-]+"$/);
assert.equal(without.headers.get('Cache-Control'), 'private, no-cache');
for (const sent of [tag, tag.slice(2), `"older", ${tag}`]) {
  const same = await studio(sent);
  assert.deepEqual([same.status, same.text, same.headers.get('ETag'), same.headers.get('Cache-Control')], [304, '', tag, 'private, no-cache'], sent);
}
assert.equal((await studio('W/"older"')).text, without.text);
env.MEDIA_LISTENER_LIMIT = { limit: async () => ({ success: true }) };
env.STUDIO_GRAPHS = { head: async () => ({ size: without.json.entries.length * 1568 }) };
const direct = await studio(tag);
assert.deepEqual([direct.status, direct.json.direct], [200, true]);
assert.equal((await studio(direct.headers.get('ETag'))).status, 304);
env.STUDIO_GRAPHS = { head: async () => { throw Error('Storage is down'); } };
const outage = await studio(direct.headers.get('ETag'));
assert.deepEqual([outage.status, outage.json.direct, outage.headers.get('ETag')], [200, undefined, tag], 'A storage outage is still noticed');
console.log(`PASS read routes: ${faults.length} database faults answer 503, song votes are counted in the database, and an unchanged Studio list of ${Math.round(without.text.length / 1000)} KB is not sent again.`);
