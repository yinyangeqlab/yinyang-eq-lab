// Contributed measurement files: the same upload is stored once, a different one is always stored, the daily limit counts
// bytes per account and address, and a failed save says something a listener can use. Real route and schema, made-up curves.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { routeWorld } from '../../route-fixture.mjs';

const world = await routeWorld(['research-measurements', 'my-data']);
const { call, count, sql, stored } = world, LIMIT = 200_000_000;
const notice = readFileSync('site/lib/vote-data-notice.ts', 'utf8').match(/VOTE_DATA_NOTICE_VERSION = "([^"]+)"/)[1];
const curve = (shift = 0) => Array.from({ length: 60 }, (_, index) => `${Math.round(20 * 1000 ** (index / 59))},${Math.sin(index / 9 + shift).toFixed(3)}`).join('\n');

// The fixture sends every body through JSON.stringify. A form is sent as it is.
class Form { constructor(text) { this.text = text; } }
const { stringify } = JSON;
JSON.stringify = (value, ...rest) => value instanceof Form ? value.text : stringify(value, ...rest);

function upload(person, { files = { file: curve() }, address = '192.0.2.1', filename = 'left.csv', ...fields } = {}) {
  const boundary = 'fixture' + randomUUID(), part = (header, value) => `--${boundary}\r\nContent-Disposition: form-data; ${header}\r\n\r\n${value}\r\n`;
  const all = { contributorId: person.contributorId, localId: person.localId, name: 'Fixture', device: 'Made-up headphone', type: 'ie', rig: '711', notes: 'First try', nozzleDiameterMm: '5.6', rights: 'yes', voteDataNoticeVersion: notice, ...fields };
  const text = Object.entries(all).map(([key, value]) => part(`name="${key}"`, value)).join('') + Object.entries(files).map(([key, value]) => part(`name="${key}"; filename="${filename}"`, value)).join('');
  return call('POST', '/api/research-measurements', { as: person, counted: true, body: new Form(`${text}--${boundary}--\r\n`),
    headers: { 'Content-Type': 'multipart/form-data; boundary=' + boundary, 'CF-Connecting-IP': address } });
}
const listener = () => ({ ...world.listener(), contributorId: randomUUID(), localId: randomUUID() });
const saved = async (...args) => {
  const answer = await upload(...args);
  assert.equal(answer.status, 201, answer.text);
  return answer.json.id;
};
const unchanged = async (status, why, ...args) => {
  const before = stored(), answer = await upload(...args);
  assert.equal(answer.status, status, `${why}: ${answer.text}`);
  assert.equal(stored(), before, why + ': nothing stored changes');
  assert.ok(answer.private, why + ': not kept by a cache');
  return answer.json;
};
const mine = person => count('submission_owners', "record_kind='measurement' AND subject_id=?", person.subject);

{
  // The first answer got lost, so the listener attaches the same files again.
  const person = listener(), id = await saved(person);
  assert.equal((await unchanged(200, 'The same upload again', person)).id, id);
  assert.equal((await unchanged(200, 'The same upload under another file name', person, { filename: 'left (1).csv' })).id, id);
  assert.equal((await unchanged(200, 'The same upload from another browser of the account', { ...person, contributorId: randomUUID() }, { address: '192.0.2.2' })).id, id);

  // Anything that differs is new and is stored.
  const different = [
    ['a corrected rig', { rig: '5128' }], ['a corrected note', { notes: '' }], ['another nozzle', { nozzleDiameterMm: '' }], ['another type', { type: 'oe' }],
    ['another file', { files: { file: curve(1) } }], ['the file as Left', { files: { leftFile: curve() } }], ['a second file', { files: { file: curve(), leftFile: curve() } }],
    ['Left and Right', { files: { leftFile: curve(), rightFile: curve(1) } }], ['Left and Right swapped', { files: { leftFile: curve(1), rightFile: curve() } }],
    ['another measurement with the same file', { localId: randomUUID() }],
  ];
  const ids = new Set([id]);
  for (const [, change] of different) ids.add(await saved(person, { ...change, address: '192.0.2.3' }));
  assert.equal(ids.size, different.length + 1, 'Every different upload has its own record');
  assert.equal(mine(person), ids.size);
  for (const [why, change] of different) assert.ok(ids.has((await unchanged(200, 'Again with ' + why, person, { ...change, address: '192.0.2.4' })).id));

  const other = { ...listener(), localId: person.localId, contributorId: person.contributorId };
  assert.ok(!ids.has(await saved(other, { address: '192.0.2.5' })), 'Another account never gets the record of this one');

  // A deleted record does not come back in the answer. Sending the files again is a new contribution.
  const removed = await call('DELETE', '/api/my-data', { as: person, body: { scope: 'one', kind: 'measurement', id, confirmation: 'DELETE' } });
  assert.equal(removed.status, 200, removed.text);
  assert.notEqual(await saved(person, { address: '192.0.2.6' }), id);
}

{
  const counters = "key LIKE 'measurement-files:%'", used = () => sql.prepare(`SELECT count FROM public_write_limits WHERE ${counters} ORDER BY key`).all().map(row => row.count);
  const setAll = value => sql.prepare(`UPDATE public_write_limits SET count=? WHERE ${counters}`).run(value);
  const refused = async (...args) => {
    const all = () => stringify(sql.prepare(`SELECT * FROM public_write_limits WHERE ${counters} ORDER BY key`).all()), before = all();
    const answer = await unchanged(429, ...args);
    assert.equal(all(), before, args[0] + ': counted neither for the account nor for the address');
    return answer;
  };
  const next = (person, options) => upload({ ...person, localId: randomUUID() }, options);
  sql.exec('DELETE FROM public_write_limits');
  const person = listener(), home = '198.51.100.7', size = curve().length;
  await saved(person, { address: home });
  assert.deepEqual(used(), [size, size], 'One counter for the account and one for the address');
  const rows = stringify(sql.prepare('SELECT * FROM public_write_limits').all());
  for (const secret of [person.subject, person.subject.slice(8), home]) assert.ok(!rows.includes(secret), 'Neither the account nor the address is stored as it is');
  await unchanged(200, 'The same upload again', person, { address: home });
  assert.deepEqual(used(), [size, size], 'A repeated upload is not counted');

  // A large collection in one day: 2,000 files of 100 KB, minus this one.
  setAll(LIMIT - size);
  assert.equal((await next(person, { address: home })).status, 201, 'The last file that fits is stored');
  const full = { ...person, localId: randomUUID() };
  assert.equal((await refused('One more file', full, { address: home })).error, 'The daily limit for contributed files is reached. Try again tomorrow.');
  await refused('The same account from another address', full, { address: '198.51.100.8' });
  await refused('Another account from the same address', listener(), { address: home });
  await unchanged(200, 'A repeated upload at the limit', person, { address: home });
  assert.equal((await upload(listener(), { address: '198.51.100.9' })).status, 201, 'Others are not affected');
  await refused('The same account from an address that has a counter', full, { address: '198.51.100.9' });

  setAll(LIMIT - size);
  await refused('A file that is too large for the rest of the day', full, { address: home, files: { file: curve() + '\n' + curve() } });
  assert.equal((await next(person, { address: home })).status, 201, 'A refused file does not use up the rest');
  sql.exec(`UPDATE public_write_limits SET window_start=window_start-1 WHERE ${counters}`);
  assert.equal((await next(person, { address: home })).status, 201, 'The next day starts at zero');
  assert.ok(used().includes(size));
}

{
  const person = listener();
  sql.exec("CREATE TRIGGER fault BEFORE INSERT ON research_measurements BEGIN SELECT RAISE(ABORT, 'made-up fault'); END");
  const answer = await unchanged(503, 'A database fault', person, { address: '203.0.113.5' });
  assert.equal(answer.error, 'Contributions are unavailable right now. Try again later.');
  sql.exec('DROP TRIGGER fault');
  await saved(person, { address: '203.0.113.5' });
}
console.log('PASS measurement uploads: a repeated upload is stored once, a different one is always kept, the daily limit counts bytes per account and address, and a fault gives a usable message.');
