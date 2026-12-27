// The access gate with old, revoked and borrowed sign-ins, the admin password, invitations and a site pause. The real gate runs over the real schema; the app behind it only
// says which account and data session it was given.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { abuseBindings } from '../../../infra/pulumi/abuse-controls.mjs';
import { testerSubject } from '../../../site/lib/invite-settings.mjs';
import { ORIGIN, routeWorld } from '../../route-fixture.mjs';

// The deployment places these files beside the gate under other names.
const placed = { 'media-response': 'worker-media-response.mjs', 'maintenance-options': 'maintenance-options.ts' };
const made = {
  './index.js': "export default { fetch: request => Response.json({ subject: request.headers.get('oai-authenticated-user-id'), session: request.headers.get('x-yinyang-data-session') }) };",
  './service-status.mjs': 'export const readServiceStatus = async () => globalThis.fixturePause ?? { active: false };',
  './media-route.mjs': "export const serveWorkerMedia = async () => new Response('media');",
};
const bundled = await build({
  entryPoints: ['infra/pulumi/private-gate.mjs'], bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'error', alias: { '@': resolve('site') },
  plugins: [{ name: 'deployment', setup(setup) {
    setup.onResolve({ filter: /^\.\// }, ({ path, importer }) => {
      if (!importer.endsWith('private-gate.mjs')) return;
      if (made[path]) return { path, namespace: 'made' };
      const name = path.slice(2, -4), beside = resolve('infra/pulumi', path);
      return { path: existsSync(beside) ? beside : resolve('site/lib', placed[name] ?? name + '.mjs') };
    });
    setup.onLoad({ filter: /.*/, namespace: 'made' }, ({ path }) => ({ contents: made[path] }));
  } }],
});
const gate = (await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64'))).default;

const world = await routeWorld([]), { record, sql } = world;
const env = { ...world.env, PRIVATE_ACCESS_PASSWORD: randomBytes(32).toString('hex'), ASSETS: { fetch: async () => new Response('asset') } };
for (const { name } of abuseBindings) env[name] = { limit: async () => ({ success: true }) };

const seconds = Math.floor(Date.now() / 1000), PAST = seconds - 5, FUTURE = seconds + 9999;
const key = () => randomBytes(32).toString('base64url'), hash = text => createHash('sha256').update(text).digest('hex');
const siteCookie = value => '__Host-yinyangeq_tester=' + value, dataCookie = value => '__Host-yinyangeq_data=' + value;
let people = 0;
function person() {
  const id = 'open-fixture-' + ++people, site = key(), data = key(), subject = testerSubject(id);
  record('private_tester_invites', { id, label: 'Fixture', code_hash: hash(key()), created_at: seconds, code_expires_at: seconds, redeemed_at: seconds, session_hash: hash(site), session_expires_at: FUTURE });
  record('privacy_accounts', { subject_id: subject });
  record('privacy_sessions', { token_hash: hash(data), subject_id: subject, expires_at: FUTURE * 1000 });
  return { id, subject, session: hash(data), site: siteCookie(site), data: dataCookie(data) };
}
function linkedBrowser(owner, expires_at) {
  const site = key();
  record('private_tester_devices', { session_hash: hash(site), invite_id: owner.id, data_token_hash: hash(key()), created_at: seconds, expires_at });
  return siteCookie(site);
}
async function visit(path, cookie, { method = 'GET', headers = {} } = {}) {
  const response = await gate.fetch(new Request(ORIGIN + path, {
    method, headers: { 'CF-Connecting-IP': '192.0.2.80', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'same-origin', Origin: ORIGIN, Cookie: cookie, ...headers },
    ...(method === 'GET' ? {} : { body: '{}' }),
  }), env, { waitUntil() {} });
  const seen = response.status === 200 ? await response.json() : {};
  return { status: response.status, location: response.headers.get('Location'), ...seen };
}

const one = person(), two = person();
const valid = await visit('/api/x', one.site + '; ' + one.data);
assert.deepEqual([valid.status, valid.subject, valid.session], [200, one.subject, one.session], 'a valid sign-in reaches its own account');
assert.equal((await visit('/api/x', linkedBrowser(one, FUTURE))).subject, one.subject, 'a linked browser reaches the account');

const mixed = await visit('/api/x', one.site + '; ' + two.data);
assert.equal(mixed.subject, one.subject); assert.notEqual(mixed.session, two.session, 'the data session of another account is not passed on');
const named = await visit('/api/my-data', one.site, { method: 'DELETE', headers: { 'x-yinyang-data-session': two.session } });
assert.notEqual(named.session, two.session, 'a data session named in a header is not passed on');
const admin = await visit('/owner-research', one.site + '; ' + one.data);
assert.equal(admin.status, 303); assert.match(admin.location, /admin-login/, 'the admin page asks a listener to sign in as admin');

sql.prepare('UPDATE privacy_sessions SET expires_at=1 WHERE token_hash=?').run(two.session);
assert.equal((await visit('/api/my-data', two.data)).status, 401, 'an expired data session alone');
const revoked = person(), expired = person(), left = linkedBrowser(revoked, FUTURE);
sql.prepare('UPDATE private_tester_invites SET revoked_at=? WHERE id=?').run(PAST, revoked.id);
sql.prepare('UPDATE private_tester_invites SET session_expires_at=? WHERE id=?').run(PAST, expired.id);
for (const [name, cookie] of [['a revoked sign-in', revoked.site], ['an expired sign-in', expired.site], ['an expired linked browser', linkedBrowser(one, PAST)], ['a linked browser of a revoked sign-in', left]])
  assert.equal((await visit('/api/x', cookie)).status, 401, name);

// The admin password, and ten tries in 15 minutes per address
const agreement = readFileSync('site/lib/vote-data-notice.ts', 'utf8').match(/VOTE_DATA_NOTICE_VERSION\s*=\s*"([^"]+)"/)[1];
const send = (path, body, { cookie = '', from = ORIGIN, ip = '192.0.2.90', type = 'application/x-www-form-urlencoded', method = 'POST' } = {}) => gate.fetch(new Request(ORIGIN + path, {
  method, headers: { 'CF-Connecting-IP': ip, Origin: from, 'Content-Type': type, Cookie: cookie }, body: type.endsWith('json') ? JSON.stringify(body) : new URLSearchParams(body).toString(),
}), env, { waitUntil() {} });
const password = env.PRIVATE_ACCESS_PASSWORD, issued = response => response.headers.getSetCookie()[0]?.split(';')[0];
for (const wrong of ['wrong', '', password.slice(1)]) { const refused = await send('/admin-login', { password: wrong }); assert.deepEqual([refused.status, issued(refused)], [401, undefined], 'a wrong admin password'); }
const signedIn = await send('/admin-login', { password }), adminCookie = issued(signedIn);
assert.equal(signedIn.status, 303, 'the admin password');
for (let tries = 0; tries < 10; tries++) assert.equal((await send('/admin-login', { password: 'wrong' }, { ip: '192.0.2.91' })).status, 401);
assert.equal((await send('/admin-login', { password }, { ip: '192.0.2.91' })).status, 429, 'the eleventh try, also with the right password');

// Invitations
sql.prepare('INSERT OR REPLACE INTO site_access_settings(id,invites_enabled) VALUES(1,1)').run();
const invites = '/__private/admin/invites', asAdmin = { cookie: adminCookie, type: 'application/json' };
assert.equal((await send(invites, { label: 'Fixture' }, { ...asAdmin, from: 'https://other.invalid' })).status, 403, 'an invitation asked for by another site');
assert.equal((await send(invites, { label: 'Fixture' }, { ...asAdmin, cookie: one.site })).status, 403, 'an invitation asked for by a listener');
const invite = async () => { const made = await send(invites, { label: 'Fixture' }, asAdmin); assert.equal(made.status, 201); return made.json(); };
const revoke = async ({ id }) => assert.equal((await send(`${invites}/${id}/revoke`, {}, asAdmin)).status, 200);
const redeem = ({ code }) => send('/access', { code }), used = await invite(), entered = await redeem(used), guest = issued(entered);
assert.equal(entered.status, 303); assert.equal((await visit('/api/x', guest)).subject, testerSubject(used.id), 'an invited listener');
assert.equal((await redeem(used)).status, 403, 'a code used twice');
await revoke(used); assert.equal((await visit('/api/x', guest)).status, 401, 'a listener whose invitation was revoked');
const early = await invite(); await revoke(early); assert.equal((await redeem(early)).status, 403, 'the code of a revoked invitation');
const old = await invite(); sql.prepare('UPDATE private_tester_invites SET code_expires_at=? WHERE id=?').run(PAST, old.id);
assert.equal((await redeem(old)).status, 403, 'an expired code');

// A pause holds back saves, not only pages
sql.prepare('UPDATE site_access_settings SET invites_enabled=0').run();
sql.prepare('UPDATE privacy_accounts SET submissions_enabled=1, agreement_version=?, agreed_at=1 WHERE subject_id=?').run(agreement, one.subject);
const save = () => visit('/api/targets', one.site + '; ' + one.data, { method: 'POST' });
assert.equal((await save()).status, 200);
globalThis.fixturePause = { active: true, pauseSubmissions: true, lockedFeatures: ['contributions', 'shootouts'], message: 'Fixture', id: 'x', expiresAt: null };
assert.equal((await save()).status, 503, 'a save during a pause');
assert.equal((await visit('/shootout', one.site + '; ' + one.data)).status, 503, 'a page during a pause');

console.log('PASS sign-ins through the real gate: old, revoked or borrowed sign-ins, admin password and its limit, invitations, saves during a pause.');
process.exit(0);
