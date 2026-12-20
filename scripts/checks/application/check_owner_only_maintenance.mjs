import { isCompanionTrailer, serveCompanionTrailer } from '../../../infra/pulumi/public-assets.mjs';
import { recordShootoutFailure, shootoutFailureHeader, shootoutSubmissionEndpoint } from "../../../infra/pulumi/shootout-failure-logger.mjs";
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { isPublicAudioFactRoute } from '../../../site/lib/share-pages.mjs';
import { ownerOnlyMaintenanceResponse, featureMaintenanceResponse, OWNER_ONLY_MAINTENANCE_MESSAGE } from '../../../site/lib/maintenance-options.ts';
const source = readFileSync('infra/pulumi/private-gate.mjs', 'utf8');
let appReads = 0, databaseCalls = 0;
const context = vm.createContext({
 recordShootoutFailure, shootoutFailureHeader, shootoutSubmissionEndpoint, exports: {}, crypto, Request, Response, Headers, URL, TextEncoder, Uint8Array, btoa, atob, console,
 ownerOnlyMaintenanceResponse, featureMaintenanceResponse, isPublicAudioFactRoute, isCompanionTrailer, serveCompanionTrailer,
 readServiceStatus: async () => ({active:false}),
 preDatabaseGuard: async () => null, listenerGuard: async () => null, boundedBody: async r => r,
 isPublicAsset: path => path.startsWith('/share/') || path.startsWith('/_next/') || path.endsWith('.svg'),
 invitesEnabled: async () => false, testerSubject: id => 'invite:'+id, linkedTester: async () => null,
 browserPairing: async () => new Response('fixture'), sharePageFor: () => ({path:'/'}), shareHtml: () => 'CRAWLER CONTENT', isUnfurlCrawler: ua => /Discordbot/.test(ua || ''),
 serveWorkerMedia: async () => {appReads++; return new Response('media');}, withMediaLength: (_,r) => r,
 app: {fetch:async () => {appReads++;return new Response('APPLICATION CONTENT');}}
});
vm.runInContext(source.replace(/^import .*;\n/gm,'').replace('export default worker;','exports.handler = worker;')+'\nexports.makeOwnerSession=makeOwnerSession; dataSession=async()=>null;', context);
const secret = 'synthetic-maintenance-key-'.repeat(3);
const env = {OWNER_ONLY_MAINTENANCE:'true',PRIVATE_ACCESS_PASSWORD:secret,DB:{prepare(){databaseCalls++;throw Error('Unexpected DB access');}},ASSETS:{fetch:async()=>{appReads++;return new Response('ASSET CONTENT');}}};
const cookie = await context.exports.makeOwnerSession(secret);
// Sign old/future cookies with the real HMAC format; neither can bypass the lock.
const signAt = async issued => {
 const nonce=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
 const payload=`${issued}.${nonce}`;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload)));
 return payload+'.'+btoa(String.fromCharCode(...sig)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
};
const actors=[{}, {'Cookie':'__Host-yinyangeq_tester='+'a'.repeat(43)}, {'Cookie':'__Host-yinyangeq_owner=forged'}, {'oai-authenticated-user-id':'owner','Authorization':'Bearer synthetic'}, {'Cookie':'__Host-yinyangeq_owner='+await signAt(Math.floor(Date.now()/1000)-13*3600)}, {'Cookie':'__Host-yinyangeq_owner='+await signAt(Math.floor(Date.now()/1000)+3600)}];
const paths=['/','/home','/robots.txt','/sitemap.xml','/shootout','/shootout/personal','/eq-compare','/music-library','/privacy','/terms','/glossary/eq-fitting','/glossary/iem-measurement','/glossary/audio-facts','/glossary/audio-facts/harman-target','/glossary/audio-facts/sitemap.xml','/guides/iem-measurement/technical-guide.pdf','/my-data','/owner-research','/admin-login/','/access','/sync','/pair','/profile-access','/share-shootout','/s/abcdefghij','/embed/abcdefghij','/s/abcdefghij/card.png','/api/targets','/api/my-data','/api/my-profile/sync','/api/embed-shootouts','/api/embed-shootouts/abcdefghij/votes','/api/listening-audio/fixture','/music/protected.flac','/share/welcome.jpg','/_next/static/fixture.js','/favicon.svg'];
const enginePaths = ['autoeq-wasm.mjs','autoeq-wasm.wasm','LICENSE','COPYING','RUNTIME-NOTICES.txt','source.tar.gz'].map(name => '/vendor/peqdb-autoeq/' + name);
const wallpaperPaths = ['/wallpapers/files.json', '/wallpapers/yinyang-eq-landscape-4k.mp4', '/wallpapers/yinyang-eq-flying-gear-1080p.jpg'];
const fitterScorePaths = [
 '/eq-fitting/eq-fitter-scores.csv',
 '/eq-fitting/eq-fitter-web-scores.csv',
 '/eq-fitting/catalog-v1/index.json',
 '/eq-fitting/catalog-v1/cases/00.json',
 '/eq-fitting/squig-live-vs-meow-scores.csv',
 '/eq-fitting/catalog-v1/cases/ff.json',
];
paths.push(
 ...enginePaths, ...wallpaperPaths, ...fitterScorePaths,
 '/guides/iem-measurement/yinyang-eq-iem-711-measurement-guide.pdf',
 '/guides/iem-measurement/yinyang-eq-iem-711-measurement-guide-r02.pdf',
 '/guides/iem-measurement/yinyang-eq-iem-711-measurement-guide-r03.pdf',
 '/guides/iem-measurement/yinyang-eq-iem-711-measurement-guide-r04.pdf',
 '/guides/iem-measurement/fosi-im4-windows-exclusive.png',
 '/guides/iem-measurement/akg-ig955-windows-mic-enhancements.png',
);
let cases=0;
for(const actor of actors)for(const path of paths)for(const method of ['GET','HEAD','POST','OPTIONS']){
 const response=await context.exports.handler.fetch(new Request('https://fixture.test'+path,{method,headers:{...actor,'User-Agent':'Discordbot'}}),env,{});
 assert.equal(response.status,503,`${method} ${path}`);assert.match(response.headers.get('Cache-Control'),/no-store/);assert.equal(response.headers.get('Set-Cookie'),null);
 const text=await response.text();assert.doesNotMatch(text,/APPLICATION CONTENT|ASSET CONTENT|CRAWLER CONTENT/);
 assert.equal(response.headers.get('X-Frame-Options'),'DENY');if(method==='HEAD')assert.equal(text,'');cases++;
}
assert.equal(databaseCalls,0);assert.equal(appReads,0,'The lock runs before static, crawler, data and media handlers');
const status=await context.exports.handler.fetch(new Request('https://fixture.test/api/maintenance'),env,{});
assert.equal(status.status,200);const visitorStatus=await status.json();assert.equal(visitorStatus.ownerOnly,true);assert.notEqual(visitorStatus.viewerHasAccess,true,'Visitor status must never claim admission');assert.equal(appReads,0);
for(const path of ['/admin-login','/owner-login']){
 const response=await context.exports.handler.fetch(new Request('https://fixture.test'+path),env,{});
 assert.equal(response.status,200);assert.match(await response.text(),/Admin Sign In/);
}
for(const path of ['/','/shootout','/owner-research','/api/targets','/api/listening-audio/fixture','/_next/static/fixture.js']){
 const response=await context.exports.handler.fetch(new Request('https://fixture.test'+path,{headers:{Cookie:'__Host-yinyangeq_owner='+cookie}}),env,{});
 assert.equal(response.status,200,`Admin retains access to ${path}`);
}
for (const path of [...enginePaths, ...wallpaperPaths]) {
 const response=await context.exports.handler.fetch(new Request('https://fixture.test'+path,{headers:{Cookie:'__Host-yinyangeq_owner='+cookie}}),env,{});
 assert.equal(response.status,200); assert.equal(await response.text(),'ASSET CONTENT', 'Admitted downloads must reach the asset binding');
}
for (const path of ['/vendor/peqdb-autoeq/other.js','/vendor/peqdb-autoeq/COPYING/extra']) {
 const response=await context.exports.handler.fetch(new Request('https://fixture.test'+path,{headers:{Cookie:'__Host-yinyangeq_owner='+cookie}}),env,{});
 assert.equal(await response.text(),'APPLICATION CONTENT', 'Unknown vendor paths must not gain static routing');
}
const normal=await context.exports.handler.fetch(new Request('https://fixture.test/'),{...env,OWNER_ONLY_MAINTENANCE:'false'},{});assert.equal(await normal.text(),'APPLICATION CONTENT');
for(const config of [{...env,PRIVATE_ACCESS_PASSWORD:''},{...env,PRIVATE_ACCESS_PASSWORD:undefined}])assert.equal((await context.exports.handler.fetch(new Request('https://fixture.test/'),config,{})).status,503);
const publicEnv = { ...env, OWNER_ONLY_MAINTENANCE: 'false', PRIVATE_ACCESS_PASSWORD: undefined };
for (const path of fitterScorePaths) {
 for (const method of ['GET', 'HEAD']) {
  const response = await context.exports.handler.fetch(new Request('https://fixture.test' + path, { method }), publicEnv, {});
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'ASSET CONTENT');
 }
 const response = await context.exports.handler.fetch(new Request('https://fixture.test' + path, { method: 'POST' }), publicEnv, {});
 assert.equal(response.status, 503);
}
for (const path of ['/eq-fitting/other.csv', '/eq-fitting/catalog-v1/private.json', '/eq-fitting/catalog-v1/cases/fff.json', '/eq-fitting/catalog-v1/cases/00.json/extra']) {
 assert.equal((await context.exports.handler.fetch(new Request('https://fixture.test'+path), publicEnv, {})).status, 503, path);
}
// The exact Terms page can be read before signing in; writes and adjacent paths stay gated.
for (const method of ['GET', 'HEAD']) {
 const response = await context.exports.handler.fetch(new Request('https://fixture.test/terms', { method }), publicEnv, {});
 assert.equal(response.status, 200);
}
for (const [method, path] of [['POST', '/terms'], ['GET', '/terms/private']]) {
 const response = await context.exports.handler.fetch(new Request('https://fixture.test' + path, { method }), publicEnv, {});
 assert.equal(response.status, 503);
}
const escaped=await ownerOnlyMaintenanceResponse(new Request('https://fixture.test/'),'<script>alert(1)</script> & test').text();assert.doesNotMatch(escaped,/<script>/);assert.match(escaped,/&lt;script&gt;/);assert.match(escaped,/min-height:100svh/);assert.match(escaped,/name="viewport"/);assert.doesNotMatch(escaped,/<a |<form|<input/);
const infra=readFileSync('infra/pulumi/index.ts','utf8');assert.match(infra,/ownerOnlyMaintenance \? \["\/\*"\] : \["\/\*", \.\.\.publicAssetBypassPatterns\]/);assert.match(infra,/config.getBoolean\("ownerOnlyMaintenance"\) \?\? false/);
// Admitted/denied client reload behavior is exercised by check_main_workflows.mjs.
assert.match(readFileSync('site/components/service-warning.tsx','utf8'),/status.viewerHasAccess!==true\)\{window.location.reload\(\)/);
assert.match(OWNER_ONLY_MAINTENANCE_MESSAGE,/Thank you for your patience/);
console.log(`PASS owner-only maintenance: ${cases} route/method/identity denials; real HMAC admin access, expired/future/forged rejection, login availability, no DB/app reads before denial, static-first override, escaped full-screen HTML, operational status, and normal-mode restoration. Synthetic fixtures only.`);
