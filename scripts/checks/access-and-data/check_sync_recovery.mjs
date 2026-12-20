import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { build } from 'esbuild';

const sql = new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync('site/drizzle').filter(filename => filename.endsWith('.sql')).sort())
  sql.exec(readFileSync('site/drizzle/' + name, 'utf8'));

function statement(query, args) {
  const compiled = sql.prepare(query);
  const run = () => {
    const results = compiled.columns().length ? compiled.all(...args) : (compiled.run(...args), []);
    return { results, meta: { changes: sql.prepare('SELECT changes() AS n').get().n } };
  };
  return { run, all: run, first: () => compiled.get(...args) ?? null };
}
const d1 = {
  prepare(query) { return { bind: (...args) => statement(query, args), ...statement(query, []) }; },
  async batch(statements) {
    sql.exec('BEGIN');
    try {
      const results = statements.map(stmt => stmt.run());
      sql.exec('COMMIT');
      return results;
    } catch (error) { sql.exec('ROLLBACK'); throw error; }
  },
};

const base = 'https://sync-fixture.test';
const now = Math.floor(Date.now() / 1000);
const hash = value => createHash('sha256').update(value).digest('hex');
const notice = 'account-sync-2026-10-19-v1';
const identity = req => {
  const access = req.headers.get('Cookie')?.match(/__Host-yinyangeq_tester=([^;]+)/)?.[1];
  const data = req.headers.get('Cookie')?.match(/__Host-yinyangeq_data=([^;]+)/)?.[1];
  const row = access && data && sql.prepare(`SELECT d.invite_id,p.subject_id,s.id AS deviceId,s.sync_enabled AS deviceSyncEnabled
    FROM private_tester_devices d JOIN privacy_sessions p ON p.token_hash=d.data_token_hash
    JOIN account_device_status s ON s.session_hash=d.session_hash
    WHERE d.session_hash=? AND p.token_hash=? AND d.expires_at>unixepoch()`).get(hash(access), hash(data));
  if (!row) throw new Error('Fixture received an invalid session');
  return { ...row, protectedAccount: false, syncAccess: hash(access), syncSession: hash(data) };
};

const result = await build({
  stdin: {
    contents: `export * as setup from './app/api/my-profile/sync-recovery/route';
      export * as recover from './app/api/sync-recovery/route';
      export * as grants from './app/api/companion/grants/route';
      export * as library from './app/api/companion/library/route';
      export {phoneEqText} from './lib/phone-eq-text';
      export {companionAccess} from './lib/companion-access';`,
    resolveDir: resolve('site'),
  },
  bundle: true, platform: 'node', packages: 'external', format: 'cjs', write: false,
  alias: { '@': resolve('site') }, tsconfig: resolve('site/tsconfig.json'),
  plugins: [{
    name: 'synthetic-identity',
    setup(build) {
      build.onResolve({ filter: /^(cloudflare:workers|@\/lib\/account-sync-identity)$/ }, args => ({ path: args.path, namespace: 'fixture' }));
      build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({
        contents: args.path === 'cloudflare:workers' ? 'export const env={DB:fixtureDb};' : 'export const accountSyncIdentity=fixtureIdentity;',
      }));
    },
  }],
});
const compiled = { exports: {} };
new Function('module', 'exports', 'require', 'fixtureDb', 'fixtureIdentity', result.outputFiles[0].text)(
  compiled, compiled.exports, createRequire(import.meta.url), d1, identity,
);
const { setup, recover, grants, library, phoneEqText, companionAccess } = compiled.exports;

const cookies = (access, data) => `__Host-yinyangeq_tester=${access}; __Host-yinyangeq_data=${data}`;
const issuedCookies = response => response.headers.getSetCookie().slice(0, 2).map(value => value.split(';')[0]).join('; ');
function seed(id, subject, expires = now + 7200) {
  const access = randomBytes(32).toString('base64url'), data = randomBytes(32).toString('base64url');
  sql.prepare('INSERT INTO private_tester_invites(id,label,code_hash,created_at,code_expires_at,redeemed_at,session_hash,session_expires_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(id, 'Synthetic listener', hash(id), now, now, now, hash(access), expires);
  sql.prepare('INSERT INTO privacy_accounts(subject_id) VALUES(?)').run(subject);
  sql.prepare('INSERT INTO privacy_sessions(token_hash,subject_id,expires_at) VALUES(?,?,?)').run(hash(data), subject, expires * 1000);
  sql.prepare('INSERT INTO private_tester_devices VALUES(?,?,?,?,?)').run(hash(access), id, hash(data), now, expires);
  sql.prepare('INSERT INTO account_device_status(id,session_hash) VALUES(?,?)').run(id, hash(access));
  sql.prepare('INSERT INTO account_sync_permissions(subject_id,enabled,notice_version,consent_source,updated_at) VALUES(?,1,?,?,?)')
    .run(subject, notice, 'fixture', now);
  return cookies(access, data);
}

const signedIn = seed('open-fixture', 'browser:fixture');
sql.prepare('INSERT INTO account_browser_sync(subject_id,epoch,initialized,payload,updated_at) VALUES(?,?,1,?,?)')
  .run('browser:fixture', 'preserved-epoch', JSON.stringify({ 'target-lab-library-eqs-v1': '[]' }), now);
const other = seed('other-fixture', 'invite:other-fixture');
const post = (handler, path, body, cookie = '', origin = base) => handler(new Request(base + path, {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie },
  body: JSON.stringify(body),
}));
const settings = (action, cookie = signedIn, fields = {}) => post(setup.POST, '/api/my-profile/sync-recovery', { action, ...fields }, cookie);
const initial = await settings('enable');
assert.equal(initial.status, 200);
const { syncId } = await initial.json();
assert.match(syncId, /^[a-f0-9]{20}$/);
assert.equal((await (await settings('enable')).json()).syncId, syncId);
const otherId = (await (await settings('enable', other)).json()).syncId;
assert.notEqual(syncId, otherId);

const proof = (fields, origin) => post(recover.POST, '/api/sync-recovery', { syncId, accept: true, ...fields }, '', origin);
const recoverWithCode = (code, fields = {}) => proof({ action: 'use-code', code, ...fields });
const { code } = await (await settings('new-code')).json();
assert.match(code, /^[a-f0-9]{32}$/);
assert.notEqual(sql.prepare('SELECT code_hash FROM sync_recovery_codes WHERE sync_id=?').get(syncId).code_hash, code);
assert.equal((await proof({ action: 'use-code', code }, 'https://different.test')).status, 403);
assert.equal((await recoverWithCode(code, { accept: false })).status, 400);
assert.equal((await recoverWithCode(code, { syncId: otherId })).status, 403);

const attempts = await Promise.all([recoverWithCode(code), recoverWithCode(code)]);
assert.deepEqual(attempts.map(response => response.status).sort(), [200, 403]);
const approved = attempts.find(response => response.status === 200);
const recoveredCookie = issuedCookies(approved);
const replacement = (await approved.json()).replacementCode;
assert.match(replacement, /^[a-f0-9]{32}$/);
assert.notEqual(replacement, code);
assert.equal(approved.headers.get('Cache-Control'), 'private, no-store');
assert.equal(identity(new Request(base, { headers: { Cookie: recoveredCookie } })).subject_id, 'browser:fixture');
assert.equal(sql.prepare('SELECT epoch FROM account_browser_sync WHERE subject_id=?').get('browser:fixture').epoch, 'preserved-epoch');

const phoneChallenge = hash('fixture-only-companion-secret');
const approve = syncId => post(grants.POST, '/api/companion/grants', {
  action: 'approve', challenge: phoneChallenge, issued: Date.now(), access: 'edit-library-ranks-v2', syncId,
}, recoveredCookie);
assert.equal((await approve(otherId)).status, 403);
assert.equal((await approve(syncId)).status, 200);
assert.equal((await companionAccess(d1, phoneChallenge)).subject_id, 'browser:fixture');

function addBrowserSlot() {
  sql.prepare('INSERT INTO private_tester_devices VALUES(?,?,?,?,?)')
    .run(randomBytes(32).toString('hex'), 'open-fixture', randomBytes(32).toString('hex'), now, now + 7200);
}
addBrowserSlot(); addBrowserSlot();
assert.equal((await recoverWithCode(replacement)).status, 403);
const replacementBrowser = await recoverWithCode(replacement, { disconnectOthers: true });
assert.equal(replacementBrowser.status, 200, 'a full device list must not consume the code');
assert.equal(await companionAccess(d1, phoneChallenge), null, 'disconnecting browsers revokes their companion grants');
assert.equal(sql.prepare('SELECT count(*) AS total FROM private_tester_devices WHERE invite_id=?').get('open-fixture').total, 1);
assert.equal(sql.prepare('SELECT session_hash FROM private_tester_invites WHERE id=?').get('open-fixture').session_hash, null);
const newBrowser = issuedCookies(replacementBrowser);
const codeAfterReplacement = (await replacementBrowser.json()).replacementCode;

// A PhoneEQ link lasts, and reads saved EQs only.
const phoneSecret = hash('fixture-phone-eq'), editorSecret = hash('fixture-editor');
const readLibrary = (secret, query = '', init = {}) => library[init.method ?? 'GET'](new Request(base + '/api/companion/library' + query, { ...init, headers: { Authorization: 'Bearer ' + secret } }));
const flat = level => Array.from({ length: 20 }, (_, i) => [20 * 1000 ** (i / 19), level + (i > 12 ? level / 40 : 0)]);
const savedEqs = [
  { id: 'main', name: 'Main only', filters: [{ type: 'PK', hz: 1000, gain: 3, q: 1 }], preamp: -4, createdAt: 5 },
  { id: 'paired', name: 'With match', filters: [{ type: 'LSC', hz: 100, gain: -2, q: .7 }], preamp: 0, updatedAt: 9, measurementId: 'private-measurement',
    channelMatch: { leftPoints: flat(80), rightPoints: flat(78) } },
  { id: 'broken', name: 'Broken match', filters: [{ type: 'PK', hz: 500, gain: 1, q: 1 }], preamp: -2, channelMatch: { channelMatchMode: 'custom' } },
];
const storeEqs = (eqs, revision) => sql.prepare("UPDATE account_browser_sync SET payload=?,revision=? WHERE subject_id='browser:fixture'")
  .run(JSON.stringify({ 'target-lab-library-eqs-v1': JSON.stringify(eqs), 'target-lab-measurements': JSON.stringify([{ id: 'private-measurement', name: 'Private', points: [[20, 0]] }]) }), revision);
storeEqs(savedEqs, 7);
for (const [secret, access] of [[phoneSecret, 'read-eqs-v1'], [editorSecret, 'edit-library-ranks-v2']])
  assert.equal((await post(grants.POST, '/api/companion/grants', { action: 'approve', challenge: hash(secret), issued: Date.now(), access }, newBrowser)).status, 200);
const firstPage = await (await readLibrary(phoneSecret)).json();
assert.deepEqual(Object.keys(firstPage).sort(), ['app', 'epoch', 'eqs', 'next', 'revision'], 'measurements and write access stay out of a PhoneEQ reply');
assert.equal(firstPage.app, 'phone-eq');
assert.equal(firstPage.next, 2);
const pageTwo = `?offset=2&epoch=${firstPage.epoch}&revision=${firstPage.revision}`;
const lastPage = await (await readLibrary(phoneSecret, pageTwo)).json();
assert.equal(lastPage.next, null);
const [main, paired, broken] = [...firstPage.eqs, ...lastPage.eqs];
assert.deepEqual(main, { id: 'main', name: 'Main only', updatedAt: 5, text: phoneEqText(savedEqs[0]), channelMatch: false });
assert.equal(paired.text, phoneEqText({ ...savedEqs[1], match: savedEqs[1].channelMatch }), 'the app gets the same text as Open in PhoneEQ');
assert.match(paired.text, /Channel: L[^]*Channel: R/);
assert.equal(paired.channelMatch, true);
assert.ok(!JSON.stringify(firstPage).includes('private-measurement'));
assert.equal(broken.matchOmitted, true, 'an unusable match leaves the main EQ playable');
assert.equal(broken.text, phoneEqText({ ...savedEqs[2], match: undefined }));
const known = `?known=${firstPage.epoch}.${firstPage.revision}`;
for (const secret of [phoneSecret, editorSecret]) assert.equal((await (await readLibrary(secret, known)).json()).unchanged, true);
storeEqs(savedEqs.slice(0, 1), 8);
assert.equal((await (await readLibrary(phoneSecret, known)).json()).eqs.length, 1, 'a changed library is sent again');
assert.equal((await readLibrary(phoneSecret, pageTwo)).status, 409, 'a page from an older revision is refused');
for (const query of ['?view=personal-ranks', '?history=0']) assert.equal((await readLibrary(phoneSecret, query)).status, 403);
for (const action of ['eq', 'measurement', 'backup'])
  assert.equal((await readLibrary(phoneSecret, '', { method: 'POST', body: JSON.stringify({ action, name: 'x', epoch: 'preserved-epoch', revision: 8, filters: [], preamp: 0 }) })).status, 403, 'a PhoneEQ link cannot write');
assert.equal(sql.prepare("SELECT revision FROM account_browser_sync WHERE subject_id='browser:fixture'").get().revision, 8);
const editorPage = await (await readLibrary(editorSecret)).json();
assert.equal(editorPage.writable, true);
assert.equal(editorPage.measurements.length, 1, 'YYEQ 5K links keep their access');
assert.equal('phoneEq' in editorPage.eqs[0], false, 'older YYEQ 5K versions get the same reply as before');
assert.deepEqual((await (await readLibrary(editorSecret, '?include=phone-eq')).json()).eqs[0].phoneEq, { text: phoneEqText(savedEqs[0]), channelMatch: false });
const listLinks = async cookie => (await (await grants.GET(new Request(base + '/api/companion/grants', { headers: { Cookie: cookie } }))).json()).linked.map(row => row.app).sort();
assert.deepEqual(await listLinks(newBrowser), ['phone-eq', 'qudelix']);
assert.deepEqual(await listLinks(other), []);
sql.exec("UPDATE account_sync_permissions SET enabled=0 WHERE subject_id='browser:fixture'");
assert.equal((await readLibrary(phoneSecret)).status, 403, 'turning Sync off stops the app');
sql.exec("UPDATE account_sync_permissions SET enabled=1 WHERE subject_id='browser:fixture'");
assert.equal((await readLibrary(phoneSecret, '', { method: 'DELETE' })).status, 200);
assert.equal((await readLibrary(phoneSecret)).status, 403, 'the app can disconnect itself');
assert.deepEqual(await listLinks(newBrowser), ['qudelix'], 'disconnecting PhoneEQ leaves YYEQ 5K linked');

assert.equal((await post(grants.POST, '/api/companion/grants', { action: 'approve', challenge: hash(phoneSecret), issued: Date.now(), access: 'read-eqs-v1' }, newBrowser)).status, 409, 'a link the app disconnected cannot be approved again');

// Each phone is listed and disconnected on its own, from any of the account's browsers.
const phoneList = async cookie => (await grants.GET(new Request(base + '/api/companion/grants', { headers: { Cookie: cookie } }))).json();
const link = (secret, cookie, fields) => post(grants.POST, '/api/companion/grants', { action: 'approve', challenge: hash(secret), issued: Date.now(), ...fields }, cookie);
const drop = (id, cookie) => post(grants.POST, '/api/companion/grants', { action: 'disconnect-phone', id }, cookie);
const secondAccess = randomBytes(32).toString('base64url'), secondData = randomBytes(32).toString('base64url');
sql.prepare('INSERT INTO privacy_sessions(token_hash,subject_id,expires_at) VALUES(?,?,?)').run(hash(secondData), 'browser:fixture', (now + 7200) * 1000);
sql.prepare('INSERT INTO private_tester_devices VALUES(?,?,?,?,?)').run(hash(secondAccess), 'open-fixture', hash(secondData), now, now + 7200);
sql.prepare('INSERT INTO account_device_status(id,session_hash,label) VALUES(?,?,?)').run('second-browser', hash(secondAccess), 'Laptop');
const secondBrowser = cookies(secondAccess, secondData);
const [galaxy, pixel, tablet, stranger, dated] = ['galaxy', 'pixel', 'tablet', 'stranger', 'dated'].map(name => hash('fixture-' + name));
assert.equal((await link(galaxy, newBrowser, { access: 'read-eqs-v1', name: ' Galaxy ' })).status, 200);
assert.equal((await link(pixel, newBrowser, { access: 'read-eqs-v1', name: 'Pixel' })).status, 200);
assert.equal((await link(tablet, secondBrowser, { access: 'edit-library-v1', name: 'Tablet' })).status, 200);
assert.equal((await link(stranger, other, { access: 'read-eqs-v1', name: 'Stranger' })).status, 200);
for (const name of ['x'.repeat(41), 'a\nb', 'a\u202Eb', 7]) assert.equal((await link(hash('refused'), newBrowser, { access: 'read-eqs-v1', name })).status, 400);
// Links from before names and dates: a lasting one and an older 30-day, read-only one.
sql.prepare("UPDATE companion_library_grants SET name='',linked_at=0 WHERE challenge=?").run(hash(editorSecret));
assert.equal((await link(dated, newBrowser, {})).status, 200);
sql.prepare("UPDATE companion_library_grants SET name='',linked_at=0 WHERE challenge=?").run(hash(dated));
const datedPage = await (await readLibrary(dated)).json();
assert.equal(datedPage.writable, false, 'an older dated link keeps its read-only library');
assert.equal(datedPage.measurements.length, 1);
const listed = await phoneList(newBrowser);
assert.deepEqual(listed.linked.map(phone => phone.name).sort(), ['', '', 'Galaxy', 'Pixel', 'Tablet']);
assert.deepEqual([listed.more, listed.syncing], [false, true]);
const named = name => listed.linked.find(phone => phone.name === name);
assert.deepEqual(Object.keys(named('Galaxy')).sort(), ['active', 'app', 'browser', 'id', 'linkedAt', 'name']);
assert.ok(Math.abs(named('Galaxy').linkedAt - Date.now()) < 60000);
assert.deepEqual([named('Tablet').app, named('Tablet').browser], ['qudelix', 'Laptop']);
assert.ok(listed.linked.filter(phone => !phone.name).every(phone => phone.linkedAt === null && phone.app === 'qudelix'));
for (const secret of [galaxy, pixel, tablet, dated]) for (const hidden of [secret, hash(secret)]) assert.ok(!JSON.stringify(listed).includes(hidden), 'the list holds no credential');
const strangerId = (await phoneList(other)).linked[0].id;
assert.equal((await drop(strangerId, newBrowser)).status, 404, 'another account’s phone cannot be removed');
assert.equal((await drop(named('Galaxy').id, other)).status, 404);
assert.equal((await readLibrary(stranger)).status, 200);
for (const id of [undefined, '', hash(galaxy)]) assert.equal((await drop(id, newBrowser)).status, 404);
assert.equal((await post(grants.POST, '/api/companion/grants', { action: 'disconnect-phone', id: named('Galaxy').id }, newBrowser, 'https://different.test')).status, 403);
assert.equal((await drop(named('Galaxy').id, secondBrowser)).status, 200, 'any browser on the account can remove a phone');
assert.equal((await readLibrary(galaxy)).status, 403);
assert.equal((await readLibrary(pixel)).status, 200, 'the other phone from the same browser still reads');
assert.equal((await drop(named('Galaxy').id, secondBrowser)).status, 404, 'a repeated disconnect changes nothing');
assert.equal((await link(galaxy, newBrowser, { access: 'read-eqs-v1', issued: Date.now() - 700000 })).status, 400, 'an old approval link cannot bring it back');
sql.exec("UPDATE account_device_status SET sync_enabled=0 WHERE id='second-browser'");
assert.equal((await phoneList(newBrowser)).linked.find(phone => phone.name === 'Tablet').active, false, 'a paused phone stays in the list');
assert.equal((await drop(named('Tablet').id, newBrowser)).status, 200, 'and can still be removed');
assert.equal((await drop(listed.linked.find(phone => !phone.name).id, newBrowser)).status, 200, 'older links can be removed');
assert.equal((await phoneList(newBrowser)).linked.length, 2);

// A disconnected link stays used up until its approval window has passed, however it was removed and whichever browser approved it.
const row = secret => sql.prepare('SELECT * FROM companion_library_grants WHERE challenge=?').get(hash(secret));
const age = (secret, fields) => sql.prepare(`UPDATE companion_library_grants SET ${fields} WHERE challenge=?`).run(hash(secret));
const linkedId = async name => (await phoneList(newBrowser)).linked.find(phone => phone.name === name).id;
sql.exec("UPDATE account_device_status SET sync_enabled=1 WHERE id='second-browser'");
const removals = {
  app: async secret => readLibrary(secret, '', { method: 'DELETE' }),
  phone: async (secret, name) => drop(await linkedId(name), newBrowser),
  browser: async () => post(grants.POST, '/api/companion/grants', { action: 'disconnect' }, secondBrowser),
};
for (const [how, remove] of Object.entries(removals)) for (const access of ['read-eqs-v1', 'edit-library-v1', 'edit-library-ranks-v2', 'dated']) {
  const secret = hash(`fixture-again-${how}-${access}`), name = `${how} ${access}`, before = (await phoneList(newBrowser)).linked.length;
  const issued = Date.now() + 59000, again = cookie => link(secret, cookie, { access, name, issued });
  assert.equal((await again(secondBrowser)).status, 200);
  assert.equal((await readLibrary(secret)).status, 200);
  assert.equal((await remove(secret, name)).status, 200);
  assert.equal((await phoneList(newBrowser)).linked.length, before, 'the marker is not listed');
  for (const cookie of [secondBrowser, newBrowser, other]) assert.equal((await again(cookie)).status, 409, `${name} cannot be approved again`);
  assert.equal((await readLibrary(secret)).status, 403, 'a disconnected link is refused, not reported as cancelled');
  assert.equal((await readLibrary(secret, '', { method: 'DELETE' })).status, 200, 'disconnecting twice is harmless');
  const marker = row(secret);
  assert.deepEqual([marker.session_hash, marker.name, marker.linked_at, marker.personal_ranks], ['', '', 0, 0]);
  assert.ok(marker.expires_at > issued + 600000, 'the marker outlasts the approval window');
  age(secret, 'expires_at=1');
}
// Expired markers go at the next link or disconnect on any account. A link past its window leaves none, and an undated one does.
const [settled, undated, refused] = ['settled', 'undated', 'refused-link'].map(name => hash('fixture-' + name));
for (const secret of [settled, undated]) assert.equal((await link(secret, newBrowser, { access: 'edit-library-v1' })).status, 200);
assert.equal(sql.prepare("SELECT count(*) AS n FROM companion_library_grants WHERE expires_at=1").get().n, 0);
age(settled, `linked_at=${Date.now() - 13 * 60000}`); age(undated, 'linked_at=0');
for (const secret of [settled, undated]) assert.equal((await readLibrary(secret, '', { method: 'DELETE' })).status, 200);
assert.equal(row(settled), undefined, 'an older link is deleted outright');
assert.equal((await link(undated, newBrowser, { access: 'edit-library-v1' })).status, 409);
assert.equal((await post(grants.POST, '/api/companion/grants', { action: 'cancel', challenge: hash(refused), issued: Date.now() }, newBrowser)).status, 200);
assert.equal((await readLibrary(refused)).status, 410, 'a cancelled request still says so');
assert.equal((await readLibrary(refused, '', { method: 'DELETE' })).status, 200);
assert.equal((await readLibrary(refused)).status, 410);
sql.prepare('DELETE FROM private_tester_devices WHERE session_hash=?').run(hash(secondAccess));
sql.prepare('DELETE FROM privacy_sessions WHERE token_hash=?').run(hash(secondData));

// A generated, disposable ES256 credential exercises the actual WebAuthn verifier.
const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const jwk = pair.publicKey.export({ format: 'jwk' });
const rawId = randomBytes(32);
const id = rawId.toString('base64url');
const cose = isoCBOR.encode(new Map([
  [1, 2], [3, -7], [-1, 1], [-2, new Uint8Array(Buffer.from(jwk.x, 'base64url'))], [-3, new Uint8Array(Buffer.from(jwk.y, 'base64url'))],
]));
const rpHash = Buffer.from(hash('sync-fixture.test'), 'hex');
const clientData = (type, challenge, origin = base) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
const authenticator = (flags, counter) => {
  const fields = Buffer.alloc(5);
  fields[0] = flags;
  fields.writeUInt32BE(counter, 1);
  return Buffer.concat([rpHash, fields]);
};
const registerStart = await settings('start-passkey', newBrowser);
assert.equal(registerStart.status, 200);
const { options: creation } = await registerStart.json();
const attestation = isoCBOR.encode(new Map([
  ['fmt', 'none'], ['attStmt', new Map()],
  ['authData', new Uint8Array(Buffer.concat([authenticator(0x45, 0), Buffer.alloc(16), Buffer.from([0, rawId.length]), rawId, cose]))],
]));
const credential = {
  id, rawId: id, type: 'public-key', clientExtensionResults: {},
  response: {
    attestationObject: Buffer.from(attestation).toString('base64url'),
    clientDataJSON: clientData('webauthn.create', creation.challenge).toString('base64url'),
  },
};
const registerFields = { challenge: creation.challenge, credential, label: 'Fixture key' };
assert.equal((await settings('finish-passkey', other, registerFields)).status, 409);
const registered = await settings('finish-passkey', newBrowser, registerFields);
assert.equal(registered.status, 200);
assert.equal((await registered.json()).passkeys[0].label, 'Fixture key');
assert.equal((await settings('finish-passkey', newBrowser, registerFields)).status, 409);

const { options: request } = await (await proof({ action: 'start-passkey' })).json();
assert.ok(!request.allowCredentials?.length);
assert.equal(request.userVerification, 'required');
function assertion(flags, origin, handle, options = request, counter = 1) {
  const data = clientData('webauthn.get', options.challenge, origin);
  const auth = authenticator(flags, counter);
  const signature = sign('sha256', Buffer.concat([auth, Buffer.from(hash(data), 'hex')]), pair.privateKey);
  return {
    id, rawId: id, type: 'public-key', clientExtensionResults: {},
    response: {
      authenticatorData: auth.toString('base64url'), clientDataJSON: data.toString('base64url'),
      signature: signature.toString('base64url'), userHandle: handle ?? creation.user.id,
    },
  };
}
const recoverWithPasskey = credential => proof({ action: 'finish-passkey', challenge: request.challenge, credential });
assert.equal((await recoverWithPasskey(assertion(0x01))).status, 403, 'user verification is required');
assert.equal((await recoverWithPasskey(assertion(0x05, 'https://different.test'))).status, 403);
assert.equal((await recoverWithPasskey(assertion(0x05, base, Buffer.from(otherId).toString('base64url')))).status, 403);
const signed = assertion(0x05);
assert.equal((await recoverWithPasskey(signed)).status, 200);
assert.equal((await recoverWithPasskey(signed)).status, 403);
assert.equal(sql.prepare('SELECT counter FROM sync_recovery_passkeys WHERE credential_id=?').get(id).counter, 1);

const discoverable = fields => post(recover.POST, '/api/sync-recovery', { accept: true, ...fields });
const { options: withoutId } = await (await discoverable({ action: 'start-passkey' })).json();
assert.ok(!withoutId.allowCredentials?.length);
assert.equal(withoutId.userVerification, 'required');
const finishWithoutId = { action: 'finish-passkey', challenge: withoutId.challenge };
const discoverableAssertion = assertion(0x05, base, undefined, withoutId, 2);
assert.equal((await discoverable({ ...finishWithoutId, syncId, credential: discoverableAssertion })).status, 403, 'challenge scope must match');
assert.equal((await discoverable({ ...finishWithoutId, credential: assertion(0x05, base, Buffer.from(otherId).toString('base64url'), withoutId, 2) })).status, 403);
assert.equal((await discoverable({ ...finishWithoutId, credential: signed })).status, 403, 'assertion must be signed for this challenge');
assert.equal((await discoverable({ ...finishWithoutId, accept: false, credential: discoverableAssertion })).status, 400);
assert.equal((await discoverable({ ...finishWithoutId, credential: assertion(0x01, base, undefined, withoutId, 2) })).status, 403, 'discovery still requires user verification');
assert.equal((await discoverable({ ...finishWithoutId, credential: assertion(0x05, 'https://different.test', undefined, withoutId, 2) })).status, 403, 'discovery checks the browser origin');
const missingHandle = assertion(0x05, base, undefined, withoutId, 2);
delete missingHandle.response.userHandle;
assert.equal((await discoverable({ ...finishWithoutId, credential: missingHandle })).status, 403, 'a discoverable assertion needs its account handle');
assert.equal((await discoverable({ action: 'start-passkey', syncId: '' })).status, 400, 'an invalid explicit ID is never a discovery request');
const recoveredWithoutId = await discoverable({ ...finishWithoutId, credential: discoverableAssertion });
assert.equal(recoveredWithoutId.status, 200);
assert.equal((await recoveredWithoutId.json()).syncId, syncId, 'the registered credential resolves the account');
assert.equal(identity(new Request(base, { headers: { Cookie: issuedCookies(recoveredWithoutId) } })).subject_id, 'browser:fixture');
assert.equal((await discoverable({ ...finishWithoutId, credential: discoverableAssertion })).status, 403, 'successful challenges are used once');
assert.equal((await discoverable({ action: 'use-code', code: codeAfterReplacement })).status, 400, 'saved codes still require a Sync ID');

sql.exec("UPDATE account_sync_permissions SET enabled=0 WHERE subject_id='browser:fixture'");
assert.equal((await recoverWithCode(codeAfterReplacement)).status, 403);
sql.exec("UPDATE account_sync_permissions SET enabled=1 WHERE subject_id='browser:fixture'");
sql.exec("UPDATE private_tester_invites SET session_expires_at=unixepoch()-1 WHERE id='open-fixture'");
sql.exec("INSERT INTO site_access_settings(id,invites_enabled) VALUES(1,1) ON CONFLICT(id) DO UPDATE SET invites_enabled=1");
assert.equal((await recoverWithCode(codeAfterReplacement)).status,403,'Recovery does not bypass invitation-only mode');
sql.exec("UPDATE site_access_settings SET invites_enabled=0 WHERE id=1");
assert.equal((await recoverWithCode(codeAfterReplacement)).status, 200, 'an eligible open account can recover after all browser credentials expire');
assert.throws(()=>identity(new Request(base,{headers:{Cookie:newBrowser}})),/invalid session/);

const { code: invitedCode } = await (await settings('new-code', other)).json();
sql.exec("UPDATE private_tester_invites SET session_expires_at=unixepoch()-1 WHERE id='other-fixture'");
assert.equal((await recoverWithCode(invitedCode, { syncId: otherId })).status, 403);
sql.exec("DELETE FROM privacy_accounts WHERE subject_id='browser:fixture'");
assert.equal(sql.prepare('SELECT 1 FROM sync_recovery_accounts WHERE sync_id=?').get(syncId), undefined);
assert.equal(sql.prepare('SELECT 1 FROM sync_recovery_passkeys WHERE credential_id=?').get(id), undefined);

console.log('PASS migrated Sync ID, atomic one-use recovery and credentials, signed WebAuthn, loader isolation, account-bound companion approval, read-only PhoneEQ links, per-phone disconnect, revocation, expiry, consent, and erasure.');
