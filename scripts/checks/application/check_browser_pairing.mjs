import{ACCOUNT_SYNC_NOTICE_VERSION}from'../../../site/lib/account-sync-notice.mjs';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { browserPairing, linkedTester, pairingHash } from '../../../site/lib/browser-pairing.mjs';
import { VOTE_DATA_NOTICE_VERSION } from '../../../site/lib/vote-data-notice.ts';
import { RequestInputError } from '../../../site/lib/request-json.ts';
import {abuseBindings} from '../../../infra/pulumi/abuse-controls.mjs';
import ts from 'typescript';
import vm from 'node:vm';

// Exercise the real handshake against real migrations and transactional SQLite.
// No network calls, production accounts, or real participant data.
const sql = new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for (const file of readdirSync(new URL('../../../site/drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort()) sql.exec(readFileSync(new URL('../../../site/drizzle/'+file,import.meta.url),'utf8'));
class Statement {
  constructor(query,args=[]) {this.query=query;this.args=args;}
  bind(...args) {return new Statement(this.query,args);}
  async first() {return sql.prepare(this.query).get(...this.args)||null;}
  async all() {return {results:sql.prepare(this.query).all(...this.args)};}
  async run() {return {meta:{changes:Number(sql.prepare(this.query).run(...this.args).changes)}};}
}
let beforeBatch;
/** What Sync & Devices does when a browser is disconnected (its own check is participant-device-sync). */
function disconnect(session) {
  sql.prepare('DELETE FROM privacy_sessions WHERE token_hash IN (SELECT data_token_hash FROM private_tester_devices WHERE session_hash=?)').run(session);
  sql.prepare('DELETE FROM browser_pairings WHERE claim_hash=? OR source_hash=?').run(session,session);
  sql.prepare('DELETE FROM private_tester_devices WHERE session_hash=?').run(session);
}
const DB={prepare:q=>new Statement(q),batch:async statements=>{if(beforeBatch){const hook=beforeBatch;beforeBatch=null;hook();}sql.exec('BEGIN');try {const out=[];for(const s of statements)out.push(await s.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
sql.exec('INSERT INTO site_access_settings(id,invites_enabled) VALUES(1,1)');
const env={DB,PRIVATE_ACCESS_PASSWORD:crypto.randomUUID()+crypto.randomUUID(),ABUSE_RATE_SECRET:crypto.randomUUID()+crypto.randomUUID()};
for(const binding of abuseBindings)env[binding.name]={limit:async()=>({success:true})};
const origin='https://fixture.test', now=Math.floor(Date.now()/1000), original='A'.repeat(43);
const tester={id:'fixture-invite',label:'Synthetic tester'};
sql.prepare('INSERT INTO private_tester_invites(id,label,code_hash,created_at,code_expires_at,redeemed_at,session_hash,session_expires_at) VALUES(?,?,?,?,?,?,?,?)').run(tester.id,tester.label,'fixture-code',now,now+500,now,await pairingHash(original),now+3600);
sql.prepare('INSERT INTO privacy_accounts(subject_id) VALUES(?)').run('invite:'+tester.id);sql.prepare("INSERT INTO account_sync_permissions(subject_id,enabled,notice_version,consent_source,updated_at) VALUES(?,1,?,'synthetic',0)").run('invite:'+tester.id,ACCOUNT_SYNC_NOTICE_VERSION);
const request=(path,fields,jar='',extra={})=>new Request(origin+path,{method:fields?'POST':'GET',headers:{Cookie:jar,'CF-Connecting-IP':'192.0.2.50',...(fields?{'Content-Type':'application/x-www-form-urlencoded',Origin:origin}:{}),...extra},...(fields?{body:new URLSearchParams(fields)}:{})});
const source=(path,fields,t=tester)=>browserPairing(request(path,fields,`__Host-yinyangeq_tester=${original}`),env,t);
const cookies=response=>response.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
const state=hash=>sql.prepare('SELECT * FROM browser_pairings WHERE code_hash=?').get(hash);
const allowed={replace:'yes',syncNoticeVersion:ACCOUNT_SYNC_NOTICE_VERSION};
async function create() {
  const response=await source('/devices/create',{});assert.equal(response.status,200);
  const html=await response.text(), code=html.match(/<code>([A-Z2-9]{5})-([A-Z2-9]{5})<\/code>/)?.slice(1).join('');
  assert.ok(code,'Source receives a human-readable code');return {code,hash:await pairingHash(code)};
}
async function claim(pair) {
  const response=await browserPairing(request('/pair',{code:pair.code,...allowed}),env,null);assert.equal(response.status,303);return cookies(response);
}
/** The last step on the new browser, as its button sends it. */
const finish=(jar,...access)=>browserPairing(new Request(origin+'/sync',{method:'POST',headers:{Cookie:jar,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action:'complete'})}),env,null,...access);
assert.equal((await source('/devices',undefined,null)).status,403,'Unauthenticated source denied');
assert.equal((await browserPairing(request('/pair',{code:'BAD'},'',{Origin:'https://attacker.test'}),env,null)).status,403,'CSRF denied');
assert.equal((await source('/devices/create',{})).status,200);
{
  // The page keeps its own copy of the colors: Mono has two, a black and a white ground, and no filter over the page.
  const html=await (await source('/devices/create',{})).text(), script=html.match(/<script nonce="[^"]+">(let t;.*?)<\/script>/)[1];
  assert.ok(!/filter:grayscale/.test(html));
  const names=block=>[...block.matchAll(/--([a-z-]+):/g)].map(match=>match[1]);
  const block=selector=>html.split(selector+'{')[1].split('}')[0];
  const black=names(block('html[data-site-theme=mono]')), white=names(block('html[data-site-theme=mono][data-mono-ground=white]'));
  assert.deepEqual(black,white,'Both Mono grounds set the same colors');
  for(const name of names(block(':root')))assert.ok(black.includes(name),'Mono sets --'+name);
  assert.ok(html.includes('fill="#fff"/><path')&&html.includes('fill="#000"/></svg>'),'The QR code stays black on white');
  for(const [saved,theme,ground] of [[{siteTheme:'mono'},'mono'],[{siteTheme:'mono',monoGround:'black'},'mono'],[{siteTheme:'mono',monoGround:'white'},'mono','white'],[{siteTheme:'mono',monoGround:'red'},'mono'],[{siteTheme:'light',monoGround:'white'},'light'],[{siteTheme:'dark',monoGround:'white'}]]){
    const document={documentElement:{dataset:{}}};
    vm.runInNewContext(script,{document,localStorage:{getItem:()=>JSON.stringify(saved)},matchMedia:()=>({matches:false})});
    assert.deepEqual([document.documentElement.dataset.siteTheme,document.documentElement.dataset.monoGround],[theme,ground]);
  }
}
let pair=await create();
for(const left of ['replace','syncNoticeVersion'])assert.equal((await browserPairing(request('/pair',{code:pair.code,...allowed,[left]:''}),env,null)).status,403,'A code needs the box that allows the connection');
const lasts=state(pair.hash).expires_at-now;assert.ok(lasts>=600&&lasts<=605,'A code works for ten minutes');
sql.prepare('UPDATE browser_pairings SET expires_at=? WHERE code_hash=?').run(now-1,pair.hash);
assert.equal((await browserPairing(request('/pair',{code:pair.code,...allowed}),env,null)).status,409,'An expired code');
sql.exec('DELETE FROM public_write_limits');
pair=await create();let jar=await claim(pair);
{
  const policy=(await browserPairing(request('/pair'),env,null)).headers.get('Content-Security-Policy');
  assert.match(policy,/script-src 'nonce-[^' ]+'(;|$)/,'Only the scripts of the page itself run');
}
assert.equal((await browserPairing(request('/pair',{code:pair.code,...allowed}),env,null)).status,409,'Code cannot be claimed twice');
assert.equal(await linkedTester(request('/shootout',undefined,jar),DB),null,'Claim cookie alone grants no access');
let pending=await browserPairing(request('/pair',undefined,jar),env,null);
assert.equal(pending.status,200);assert.ok((await pending.text()).includes(state(pair.hash).confirmation));
assert.equal((await source('/devices/approve',{pairing:pair.hash,confirmation:'wrong'})).status,409);
assert.equal((await browserPairing(request('/devices/approve',{pairing:pair.hash,confirmation:state(pair.hash).confirmation},'__Host-yinyangeq_tester='+ 'B'.repeat(43)),env,tester)).status,409,'Another source browser cannot approve');
assert.equal((await source('/devices/approve',{pairing:pair.hash,confirmation:state(pair.hash).confirmation})).status,303);
const complete=await finish(jar);assert.equal(complete.status,200);
assert.equal(complete.headers.getSetCookie().length>=2,true);
for(const cookie of complete.headers.getSetCookie())for(const flag of ['Secure','HttpOnly','SameSite=Strict'])assert.ok(cookie.includes('; '+flag),flag);
const linkedJar=cookies(complete), identity=await linkedTester(request('/shootout',undefined,linkedJar),DB);
assert.equal(identity.id,tester.id,'Linked browser retains the exact original account identity');
assert.equal(state(pair.hash).state,'consumed');
const device=sql.prepare('SELECT * FROM private_tester_devices').get();assert.equal(device.expires_at,now+3600,'Pairing never extends the invitation expiry');
assert.equal(sql.prepare('SELECT subject_id FROM privacy_sessions WHERE token_hash=?').get(device.data_token_hash).subject_id,'invite:'+tester.id);
// Exercise actual private-gate routing and authentication. Only the application
// renderer/media implementation is stubbed; no gate auth logic is replaced.
const maintenanceSource=ts.transpileModule(readFileSync('site/lib/maintenance-options.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const maintenanceUrl='data:text/javascript;base64,'+Buffer.from(maintenanceSource).toString('base64');
const gateSource=readFileSync(new URL('../../../infra/pulumi/private-gate.mjs',import.meta.url),'utf8')
  .replace(/import\s*\{readServiceStatus\}\s*from ["']\.\/service-status\.mjs["'];/,'const readServiceStatus=async()=>({active:false});')
  .replace(/from ["']\.\/maintenance-options\.mjs["']/g,'from '+JSON.stringify(maintenanceUrl))
  .replace('import { invitesEnabled, testerSubject } from "./invite-settings.mjs";',`import {invitesEnabled,testerSubject} from ${JSON.stringify(new URL('../../../site/lib/invite-settings.mjs',import.meta.url).href)};`)
  .replace('import { browserPairing, linkedTester } from "./browser-pairing.mjs";',`import {browserPairing,linkedTester} from ${JSON.stringify(new URL('../../../site/lib/browser-pairing.mjs',import.meta.url).href)};`)
  .replace('import { sharePageFor, shareHtml, isUnfurlCrawler, isPublicAudioFactRoute } from "./share-pages.mjs";',`import {sharePageFor,shareHtml,isUnfurlCrawler,isPublicAudioFactRoute} from ${JSON.stringify(new URL('../../../site/lib/share-pages.mjs',import.meta.url).href)};`)
  .replace('import { isPublicAsset } from "./public-assets.mjs";',`import {isPublicAsset} from ${JSON.stringify(new URL('../../../infra/pulumi/public-assets.mjs',import.meta.url).href)};`)
  .replace('import { withMediaLength } from "./media-response.mjs";',`import {withMediaLength} from ${JSON.stringify(new URL('../../../site/lib/worker-media-response.mjs',import.meta.url).href)};`)
  .replace('import { serveWorkerMedia } from "./media-route.mjs";','const serveWorkerMedia=()=>null;')
  .replace('import app from "./index.js";',`const app={fetch:request=>Response.json({subject:request.headers.get('oai-authenticated-user-id'),session:request.headers.get('x-yinyang-data-session')})};`)
  .replace(/from ["'](\.\/[^"']+)["']/g,(_,relative)=>'from '+JSON.stringify(new URL('../../../infra/pulumi/'+relative.slice(2),import.meta.url).href));
const gate=(await import('data:text/javascript;base64,'+Buffer.from(gateSource).toString('base64'))).default;
const gated=(path,jar='',extra={})=>gate.fetch(request(path,undefined,jar,extra),env,{});
const customOrigin='https://recovery.invalid';
const canonicalResponse=await gate.fetch(new Request('https://www.recovery.invalid/shootout',{headers:{'CF-Connecting-IP':'192.0.2.50'}}),{...env,CANONICAL_ORIGIN:customOrigin},{});
assert.equal(canonicalResponse.status,307,'Recovered origin redirects its own alias');
assert.equal(canonicalResponse.headers.get('Location'),customOrigin+'/shootout');
assert.equal((await gate.fetch(new Request('https://www.recovery.invalid/shootout',{headers:{'CF-Connecting-IP':'192.0.2.50'}}),{...env,CANONICAL_ORIGIN:'http://invalid.test'},{})).status,503,'Invalid recovered origin fails closed');
const gatedIdentity=await (await gated('/my-data',linkedJar,{'oai-authenticated-user-id':'spoofed-owner'})).json();
assert.equal(gatedIdentity.subject,'invite:'+tester.id,'Real gate overwrites spoofed identity and uses original tester');
assert.equal(gatedIdentity.session,device.data_token_hash);
const gatedPost=(path,jar)=>gate.fetch(request(path,{probe:'1'},jar),env,{});
assert.equal((await gated('/api/trials',linkedJar)).status,200,'Viewing needs no agreement');
assert.equal((await gatedPost('/api/trials',linkedJar)).status,403,'Linking never bypasses participation consent for writes');
sql.prepare('UPDATE privacy_accounts SET submissions_enabled=1,agreement_version=? WHERE subject_id=?').run(VOTE_DATA_NOTICE_VERSION,'invite:'+tester.id);
assert.equal((await gatedPost('/api/trials',linkedJar)).status,200,'Shared current account agreement grants listening access');
assert.equal((await gated('/api/owner-research',linkedJar)).status,403,'Linked testers cannot gain admin access');
assert.equal((await gated('/api/trials')).status,401,'Anonymous access remains denied');
assert.equal((await gated('/pair')).status,200,'Pairing page reachable before sign-in');
const unsignedRecovery=await gated('/sync-recovery','',{'oai-authenticated-user-id':'owner','x-yinyang-data-session':'spoofed'});
assert.equal(unsignedRecovery.status,200,'Recovery can start without an approved browser');
assert.deepEqual(await unsignedRecovery.json(),{subject:null,session:null},'Unsigned recovery strips caller-supplied identities');
assert.equal(unsignedRecovery.headers.get('cache-control'),'private, no-store');
assert.equal(unsignedRecovery.headers.get('set-cookie'),null,'Opening recovery does not create a participant');
assert.equal((await gated('/companion-link')).status,200,'Unsigned companion can reach the browser approval page');
assert.equal((await gatedPost('/api/sync-recovery','')).status,200,'Unauthenticated POST reaches the credential verifier');
assert.equal((await gated('/api/sync-recovery')).status,405);
const limitedRecovery=await gate.fetch(request('/api/sync-recovery',{probe:'1'}),{...env,SIGNIN_LIMIT:{limit:async()=>({success:false})}},{});
assert.equal(limitedRecovery.status,429,'Recovery uses the existing sign-in limiter');
// Losing only the data-management cookie must not defeat later disconnection.
const replaced=await gated('/my-data',linkedJar.split('; ')[0]);
const replacementSession=(await replaced.json()).session;
assert.notEqual(replacementSession,device.data_token_hash);
assert.equal(sql.prepare('SELECT 1 FROM privacy_sessions WHERE token_hash=?').get(device.data_token_hash),undefined,'Replacing cookie removes its old management credential');
assert.equal(sql.prepare('SELECT data_token_hash FROM private_tester_devices WHERE session_hash=?').get(device.session_hash).data_token_hash,replacementSession);
const retry=await finish(jar);assert.equal(retry.status,200,'Lost response can be retried');
assert.equal(sql.prepare('SELECT count(*) n FROM private_tester_devices').get().n,1,'Retry creates no additional device');
assert.equal((await source('/devices/approve',{pairing:pair.hash,confirmation:state(pair.hash).confirmation})).status,409,'Approval is single-use');
disconnect(device.session_hash);
assert.equal(await linkedTester(request('/shootout',undefined,linkedJar),DB),null,'Disconnect closes access');
assert.equal(sql.prepare('SELECT count(*) n FROM privacy_sessions').get().n,0,'Disconnect closes data-management access');
assert.equal((await gated('/api/trials',linkedJar)).status,401,'Real private gate denies the disconnected browser');
assert.equal((await finish(jar)).status,410,'Old claim cannot resurrect a disconnected browser');

pair=await create();sql.prepare('UPDATE browser_pairings SET expires_at=? WHERE code_hash=?').run(now-1,pair.hash);
assert.equal((await browserPairing(request('/pair',{code:pair.code,...allowed}),env,null)).status,409,'Expired codes denied');
pair=await create();jar=await claim(pair);
await source('/devices/approve',{pairing:pair.hash,confirmation:state(pair.hash).confirmation});
await source('/devices/cancel',{pairing:pair.hash});
assert.equal((await finish(jar)).status,410,'Source may cancel before completion');
// Reset synthetic throttles to independently cover the device cap and invitation revocation.
sql.exec('DELETE FROM public_write_limits');
pair=await create();jar=await claim(pair);
await source('/devices/approve',{pairing:pair.hash,confirmation:state(pair.hash).confirmation});
for(let i=0;i<4;i++)sql.prepare('INSERT INTO private_tester_devices VALUES(?,?,?,?,?)').run('occupied-'+i,tester.id,'data-'+i,now,now+3600);
const full=await finish(jar);assert.equal(full.status,409,'Atomic write enforces maximum devices');assert.match((await full.json()).error,/already has four browsers/);
assert.equal((await source('/devices/create',{})).status,409,'No code is offered while four browsers are linked');assert.equal(state(pair.hash).state,'approved','The refused code leaves the open request alone');
sql.prepare("DELETE FROM private_tester_devices WHERE session_hash='occupied-0'").run();
const capComplete=await finish(jar);
assert.equal(capComplete.status,200,'Retry can finish after a slot is freed');
sql.prepare('UPDATE private_tester_invites SET revoked_at=? WHERE id=?').run(now,tester.id);
assert.equal((await finish(jar)).status,410,'Revoked invitations cannot finish pairing');
sql.prepare('UPDATE private_tester_invites SET revoked_at=NULL WHERE id=?').run(tester.id);
// Simulate Disconnect landing after authentication but before cookie renewal.
const raceJar=cookies(capComplete).split('; ')[0], raceHash=await pairingHash(raceJar.split('=')[1]);
beforeBatch=()=>{
  sql.prepare('DELETE FROM privacy_sessions WHERE token_hash IN (SELECT data_token_hash FROM private_tester_devices WHERE session_hash=?)').run(raceHash);
  sql.prepare('DELETE FROM private_tester_devices WHERE session_hash=?').run(raceHash);
  sql.prepare('DELETE FROM browser_pairings WHERE claim_hash=?').run(raceHash);
};
const race=await gated('/my-data',raceJar);
assert.equal((await race.json()).session,null,'Concurrent Disconnect prevents issuing a replacement credential');
assert.equal(sql.prepare('SELECT count(*) n FROM privacy_sessions').get().n,0,'No data credential survives the revocation race');
sql.exec('DELETE FROM public_write_limits');
for(let i=0;i<10;i++)assert.equal((await browserPairing(request('/pair',{code:'ZZZZZ-ZZZZZ'}),env,null)).status,409);
assert.equal((await browserPairing(request('/pair',{code:'ZZZZZ-ZZZZZ'}),env,null)).status,429,'Invalid attempts are throttled');
assert.equal((await browserPairing(new Request(origin+'/pair',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'x'.repeat(2049)}),env,null)).status,413,'Request stream bounded');
sql.prepare('INSERT INTO browser_pairings(code_hash,invite_id,source_hash,created_at,expires_at) VALUES(?,?,?,?,?)').run('erasure-fixture',tester.id,'source',now,now+600);
const deps={'cloudflare:workers':{env},'@/lib/request-json':{RequestInputError}};
const context=vm.createContext({exports:{},require:name=>{if(!(name in deps))throw Error('Unexpected dependency '+name);return deps[name];},Date,Response,Request,Headers});
vm.runInContext(ts.transpileModule(readFileSync(new URL('../../../site/lib/privacy-erasure.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);
sql.prepare('INSERT OR IGNORE INTO privacy_accounts(subject_id) VALUES(?)').run('invite:'+tester.id);
sql.prepare('INSERT INTO listener_nicknames(subject_id,nickname) VALUES(?,?)').run('invite:'+tester.id,'Erase Owl');
await context.exports.eraseData('invite:'+tester.id);
assert.equal(sql.prepare('SELECT count(*) n FROM listener_nicknames').get().n,0,'Account erasure removes the optional nickname explicitly');
assert.equal(sql.prepare('SELECT count(*) n FROM private_tester_devices').get().n,0,'Account erasure removes every browser link');
assert.equal(sql.prepare('SELECT count(*) n FROM browser_pairings').get().n,0,'Account erasure removes pending handshakes');
assert.equal(sql.prepare('SELECT count(*) n FROM private_tester_invites').get().n,0,'Account erasure removes invitation access');
// Open mode defaults off with no setting row and preserves all consent/owner guards.
sql.exec('DELETE FROM site_access_settings; DELETE FROM public_write_limits');
assert.deepEqual(await (await gated('/api/invite-system')).json(),{enabled:false});
assert.equal((await gated('/__private/admin/invite-system')).status,403);
const ownerLogin=await gate.fetch(request('/admin-login',{password:env.PRIVATE_ACCESS_PASSWORD}),env,{});
assert.equal(ownerLogin.status,303);
const ownerJar=cookies(ownerLogin);
assert.equal((await gatedPost('/api/sync-recovery',ownerJar)).status,403,'Admin sessions cannot use ordinary account recovery');
async function mode(enabled,jar=ownerJar,originHeader=origin){return gate.fetch(new Request(origin+'/__private/admin/invite-system',{method:'PATCH',headers:{Cookie:jar,Origin:originHeader,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.50'},body:JSON.stringify({enabled})}),env,{});}
assert.equal((await mode(true,'')).status,403,'Only admin can toggle');
assert.equal((await mode(true,ownerJar,'https://attacker.test')).status,403,'Toggle rejects CSRF');
assert.equal((await mode('yes')).status,400,'Toggle requires a boolean');
assert.equal((await gated('/access')).headers.get('Location'),'/shootout');
assert.equal((await gated('/__private/admin/invites',ownerJar)).status,404,'Invite functions unavailable while off');
// A browser's own page visit starts the open identity; requests without page
// navigation metadata never do (scripts/checks/access-and-data/check_open_access_identity.mjs).
assert.equal((await gated('/shootout','',{'oai-authenticated-user-id':'owner'})).headers.getSetCookie().length,0,'Clients that do not open a page get no identity');
const open=await gated('/shootout','',{'oai-authenticated-user-id':'owner','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document','Sec-Fetch-Site':'none'});
assert.equal(open.status,200,'No invite needed to open Shootout');
const openIdentity=await open.json(),openJar=cookies(open);
assert.match(openIdentity.subject,/^browser:/,'Open browsers cannot impersonate verified invitation accounts');
assert.ok(openIdentity.session);
assert.equal((await gated('/api/trials',openJar)).status,200,'Viewing needs no agreement');
assert.equal((await gatedPost('/api/trials',openJar)).status,403,'Open access still requires consent for writes');
assert.equal((await gated('/api/owner-research',openJar)).status,403,'Open access never grants admin');
assert.equal((await gated('/api/trials')).status,401,'Unauthenticated API cannot mint accounts');
assert.equal((await gated('/music/shantae/test.flac')).status,401,'Media cannot mint accounts');
sql.prepare('UPDATE privacy_accounts SET submissions_enabled=1,agreement_version=? WHERE subject_id=?').run(VOTE_DATA_NOTICE_VERSION,openIdentity.subject);
assert.equal((await gated('/api/trials',openJar)).status,200,'Consenting open browsers can use tools');
assert.equal((await (await gated('/my-data',openJar)).json()).subject,openIdentity.subject,'Returning browser retains ownership');
const openSync=await gated('/sync',openJar);
assert.equal(openSync.status,200);
assert.doesNotMatch(await openSync.text(),/invitation|href="\/access"/i,'No invite references in open sync');
assert.doesNotMatch(await (await gated('/admin-login')).text(),/href="\/access"/,'Admin login hides listener invitation link');
// The existing two-sided sync works for automatic browser identities too.
const openId='open-'+openIdentity.subject.slice(8);
const openTester={id:openId,label:'Listener'};
sql.prepare("INSERT INTO account_sync_permissions(subject_id,enabled,notice_version,consent_source,updated_at) VALUES(?,1,?,'synthetic',0)").run(openIdentity.subject,ACCOUNT_SYNC_NOTICE_VERSION);
const openPairing=await browserPairing(request('/devices/create',{},openJar),env,openTester,false,false);
const openCode=(await openPairing.text()).match(/<code>([A-Z2-9]{5})-([A-Z2-9]{5})<\/code>/).slice(1).join('');
const openClaim=await browserPairing(request('/pair',{code:openCode,...allowed}),env,null,false,false);
const openClaimJar=cookies(openClaim),openPair=state(await pairingHash(openCode));
assert.equal((await browserPairing(request('/devices/approve',{pairing:openPair.code_hash,confirmation:openPair.confirmation},openJar),env,openTester,false,false)).status,303);
const openLinked=await finish(openClaimJar,false,false);
assert.equal(openLinked.status,200);
const openLinkedJar=cookies(openLinked);
assert.equal((await (await gated('/my-data',openLinkedJar)).json()).subject,openIdentity.subject,'Open sync retains original browser ownership');
assert.equal((await mode(true)).status,200);
assert.equal((await gated('/api/trials',openJar)).status,401,'Re-enabling rejects open credentials');
assert.equal((await gated('/api/trials',openLinkedJar)).status,401,'Re-enabling also rejects linked open credentials');
assert.equal((await gated('/access')).status,200,'Original redemption form restored');
assert.equal((await gated('/__private/admin/invites',ownerJar)).status,200);
assert.equal((await (await gated('/my-data',openJar)).json()).session,openIdentity.session,'Data management remains reachable after re-enabling');
const createInvite=await gate.fetch(new Request(origin+'/__private/admin/invites',{method:'POST',headers:{Cookie:ownerJar,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({label:'Restored invitation process'})}),env,{});
assert.equal(createInvite.status,201);
const restoredInvite=await createInvite.json();
const redemption=await gate.fetch(request('/access',{code:restoredInvite.code}),env,{});
assert.equal(redemption.status,303,'Existing one-time redemption works when enabled');
assert.equal((await gate.fetch(request('/access',{code:restoredInvite.code}),env,{})).status,403,'Codes remain single use');
const beforeToggle=sql.prepare('SELECT * FROM private_tester_invites WHERE id=?').get(restoredInvite.id);
assert.equal((await mode(false)).status,200);
assert.deepEqual(sql.prepare('SELECT * FROM private_tester_invites WHERE id=?').get(restoredInvite.id),beforeToggle,'Toggling preserves original invitation and expiry');
assert.equal((await gated('/api/trials',openJar)).status,200,'Disabling again restores existing open browser');
await context.exports.eraseData(openIdentity.subject);
assert.equal(sql.prepare("SELECT count(*) n FROM private_tester_invites WHERE id LIKE 'open-%'").get().n,0,'Open account erasure removes access');
assert.equal(sql.prepare('SELECT count(*) n FROM privacy_sessions WHERE subject_id=?').get(openIdentity.subject).n,0);
assert.equal(sql.prepare('SELECT count(*) n FROM private_tester_devices WHERE invite_id=?').get(openId).n,0,'Open account erasure removes linked devices');
assert.equal(sql.prepare('SELECT count(*) n FROM browser_pairings WHERE invite_id=?').get(openId).n,0,'Open account erasure removes handshakes');
sql.close();
console.log('Invite modes and browser pairing passed: admin-only persistent toggle, default open access, restored redemption, open-account consent, ownership, sync and erasure; two-sided confirmation, real private gate, account identity, source binding, single use, expiry, safe retry, atomic device cap, cancellation, revocation and renewal race, data-session removal, account erasure, CSRF, request bounds and throttling. Synthetic SQLite only.');
