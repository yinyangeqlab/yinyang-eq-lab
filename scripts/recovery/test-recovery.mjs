import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,readdirSync,symlinkSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pack,verify,restore,sanitizeDatabase,sha,dumpDatabase} from './recovery.mjs';
import {assertRule,EXPRESSION,DESCRIPTION} from '../../infra/cost-guard/worker.mjs';
const root=resolve(import.meta.dirname,'../..'),dir=mkdtempSync(resolve(tmpdir(),'eq-recovery-test-'));let passed=0;
function test(name,fn){fn();passed++;console.log('PASS '+name)}
try{
 test('offline plan keeps the website and cost guard CPU limits separate',()=>{
   const profile=resolve(dir,'environment.json'),out=resolve(dir,'plan');
   writeFileSync(profile,JSON.stringify({
     canonicalOrigin:'https://recovery.invalid',scriptName:'test-site',guardName:'test-guard',
     accountId:'a'.repeat(32),zoneId:'b'.repeat(32),rulesetId:'c'.repeat(32),budgetRuleId:'d'.repeat(32),
     databaseId:'00000000-0000-4000-8000-000000000001'
   }));
   execFileSync(process.execPath,[resolve(import.meta.dirname,'prepare-environment.mjs'),'--profile',profile,'--out',out]);
   const app=JSON.parse(readFileSync(resolve(out,'app-profile.json'),'utf8'));
   const guard=JSON.parse(readFileSync(resolve(out,'guard-wrangler.json'),'utf8'));
   assert.equal(app.cpuMs,2500);
   assert.equal(guard.limits.cpu_ms,1000);
 });
 const input=resolve(dir,'input.sqlite'),db=new DatabaseSync(input);
 for(const n of readdirSync(resolve(root,'site/drizzle')).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(resolve(root,'site/drizzle',n),'utf8'));
 db.prepare('INSERT INTO '+ 'private_tester_invites (id,label,code_hash,created_at,code_expires_at) VALUES (?,?,?,?,?)').run('fixture','Fixture', 'old-credential-hash',0,9999999999);
 db.prepare('INSERT INTO '+ 'privacy_sessions(token_hash,subject_id,expires_at) VALUES (?,?,?)').run('old-data-hash','fixture',9999999999999);
 db.prepare("INSERT INTO privacy_accounts(subject_id) VALUES('invite:fixture')").run();
 db.exec(`INSERT INTO sync_recovery_accounts VALUES ('fixture-sync-id','invite:fixture','fixture');
   INSERT INTO sync_recovery_challenges VALUES ('fixture-challenge','recover','fixture-sync-id',NULL,9999999999);
   INSERT INTO sync_recovery_codes VALUES ('fixture-sync-id','fixture-code-hash');
   INSERT INTO sync_recovery_passkeys VALUES ('fixture-credential','fixture-sync-id','fixture-public-key',0,'Fixture',0);`);
 db.prepare("INSERT INTO owner_public_profiles(slug,subject_id,invite_id,policy_at,created_at) VALUES('yinyangeq','invite:fixture','fixture',0,0)").run();
 db.prepare("INSERT INTO owner_profile_devices(id,profile_slug,session_hash,label,created_at) VALUES('fixture-device','yinyangeq','old-session','Fixture',0)").run();
 db.prepare("INSERT INTO owner_profile_grants(id,profile_slug,token_hash,label,created_at,expires_at) VALUES('fixture-grant','yinyangeq','old-grant','Fixture',0,9999999999999)").run();
 db.prepare("INSERT INTO owner_profile_entries(id,profile_slug,record_kind,record_id,state,payload,source_hash,created_at) VALUES('fixture-entry','yinyangeq','vote','fixture-vote','published','{}','old-source',0)").run();
 for(const [id,committed]of [['pending-transfer',null],['committed-transfer',1]]){db.prepare('INSERT INTO account_sync_versions(id,subject_id,device_id,epoch,base_revision,manifest,created_at,committed_at) VALUES(?,?,?,?,?,?,?,?)').run(id,'invite:fixture','old-device','fixture',0,'{}',0,committed);db.prepare('INSERT INTO account_sync_entries(version_id,storage_key,entry_index,part_count,content_hash) VALUES(?,?,?,?,?)').run(id,'target-lab-trials',0,1,'synthetic-hash');db.prepare('INSERT INTO account_sync_parts(version_id,storage_key,entry_index,part_index,payload) VALUES(?,?,?,?,?)').run(id,'target-lab-trials',0,0,'{"id":"synthetic-saved-result"}');}
 const clean=resolve(dir,'clean.sqlite');test('sanitize removes active credentials, retains schema',()=>{sanitizeDatabase(input,clean);const d=new DatabaseSync(clean);assert.equal(d.prepare('SELECT count(*) n FROM privacy_sessions').get().n,0);assert.equal(d.prepare('SELECT count(*) n FROM account_sync_versions WHERE committed_at IS NULL').get().n,0);assert.equal(d.prepare('SELECT count(*) n FROM account_sync_entries WHERE version_id=?').get('pending-transfer').n,0);assert.equal(d.prepare('SELECT count(*) n FROM account_sync_parts WHERE version_id=?').get('pending-transfer').n,0);assert.equal(d.prepare('SELECT count(*) n FROM account_sync_parts WHERE version_id=?').get('committed-transfer').n,1);assert.equal(d.prepare('SELECT count(*) n FROM private_tester_invites WHERE revoked_at IS NULL').get().n,0);assert.equal(d.prepare('SELECT count(*) n FROM owner_profile_grants').get().n,0);assert.equal(d.prepare('SELECT count(*) n FROM owner_profile_devices WHERE session_hash IS NOT NULL OR revoked_at IS NULL').get().n,0);assert.equal(d.prepare("SELECT state FROM owner_profile_entries").get().state,'draft');d.close()});db.close();
 const pub=resolve(dir,'public');mkdirSync(pub);writeFileSync(resolve(pub,'asset.txt'),'synthetic recovery fixture');
 test('restore snapshots keep Sync account identity with recovery credentials invalidated',()=>{
   const d=new DatabaseSync(clean,{readOnly:true});
   try {
     assert.equal(d.prepare('SELECT sync_id FROM sync_recovery_accounts').get().sync_id,'fixture-sync-id');
     for (const table of ['sync_recovery_challenges','sync_recovery_codes','sync_recovery_passkeys'])
       assert.equal(d.prepare('SELECT count(*) n FROM '+table).get().n,0);
   } finally { d.close(); }
 });
 const release=resolve(dir,'release.json');writeFileSync(release,JSON.stringify({update:81,assetFiles:[{path:'public/asset.txt',sha256:sha(resolve(pub,'asset.txt'))}]}));
 const review=resolve(dir,'review.json');writeFileSync(review,JSON.stringify({databaseSha256:sha(clean),reviewedAt:new Date().toISOString(),source:'current-live-export',deletedRecordsExcluded:true}));
 const bundle=resolve(dir,'bundle');
 test('pack and verify exact external input set',()=>{pack({publicRoot:pub,database:clean,out:bundle,release,attestation:review});assert.equal(verify(bundle,{release}).files.length,2);writeFileSync(review,JSON.stringify({databaseSha256:sha(clean),reviewedAt:new Date().toISOString(),source:'current-live-export',deletedRecordsExcluded:true}))});
 test('bundle overwrite rejected',()=>assert.throws(()=>pack({publicRoot:pub,database:clean,out:bundle,release,attestation:review}),/overwrite/));
 test('unreviewed database rejected',()=>assert.throws(()=>pack({publicRoot:pub,database:input,out:resolve(dir,'bad-auth'),release,attestation:review}),/authentication|credentials/));
 const checkout=resolve(dir,'checkout');mkdirSync(checkout);writeFileSync(resolve(checkout,'package.json'),'{}');mkdirSync(resolve(checkout,'scripts/recovery'),{recursive:true});copyFileSync(resolve(root,'scripts/recovery/wrangler.local.json'),resolve(checkout,'scripts/recovery/wrangler.local.json'));
 test('restore preserves data with fresh generated secrets',()=>{const report=restore({bundle,checkout,attestation:review,release});assert(report.freshCredentials);assert.match(readFileSync(resolve(checkout,'.dev.vars'),'utf8'),/ABUSE_RATE_SECRET=[a-f0-9]{64}/);const restored=new DatabaseSync(resolve(checkout,'.recovery-local/database.sqlite'));assert.equal(restored.prepare('SELECT count(*) n FROM privacy_sessions').get().n,0);restored.close()});
 test('existing local state is protected',()=>assert.throws(()=>restore({bundle,checkout,attestation:review,release}),/fresh checkout/));
 const reviewData=JSON.parse(readFileSync(review));writeFileSync(review,JSON.stringify({...reviewData,reviewedAt:'2000-01-01T00:00:00Z'}));test('stale deletion review rejected',()=>assert.throws(()=>restore({bundle,checkout,attestation:review,release}),/Fresh owner/));writeFileSync(review,JSON.stringify(reviewData));
 writeFileSync(resolve(bundle,'public/asset.txt'),'tampered');test('tampered bytes rejected',()=>assert.throws(()=>verify(bundle,{release}),/checksum/));writeFileSync(resolve(bundle,'public/asset.txt'),'synthetic recovery fixture');
 const manifestPath=resolve(bundle,'manifest.json'),m=JSON.parse(readFileSync(manifestPath));
 writeFileSync(review,JSON.stringify({...reviewData,databaseSha256:'wrong'}));test('deletion review bound to exact DB checksum',()=>assert.throws(()=>restore({bundle,checkout,attestation:review,release}),/Fresh owner/));writeFileSync(review,JSON.stringify({...reviewData,reviewedAt:new Date(Date.parse(m.createdAt)-1000).toISOString()}));test('pre-bundle deletion review cannot authorize restore',()=>assert.throws(()=>restore({bundle,checkout,attestation:review,release}),/after bundle/));writeFileSync(review,JSON.stringify(reviewData));
 writeFileSync(manifestPath,JSON.stringify({...m,migrationsSha256:'wrong'}));test('schema mismatch rejected',()=>assert.throws(()=>verify(bundle,{release}),/version mismatch/));writeFileSync(manifestPath,JSON.stringify(m));
 rmSync(resolve(bundle,'public/asset.txt'));test('missing asset rejected',()=>assert.throws(()=>verify(bundle,{release}),/checksum/));copyFileSync(resolve(pub,'asset.txt'),resolve(bundle,'public/asset.txt'));
 const alias=resolve(dir,'bundle-link');symlinkSync(bundle,alias,'dir');test('symlink bundle base rejected',()=>assert.throws(()=>verify(alias,{release}),/Symlink/));rmSync(alias);
writeFileSync(manifestPath,JSON.stringify({...m,files:[...m.files,{path:'../escape',bytes:0,sha256:''}]}));test('path traversal rejected',()=>assert.throws(()=>verify(bundle,{release}),/Unexpected|Unsafe/));writeFileSync(manifestPath,JSON.stringify(m));
 rmSync(resolve(bundle,'public/asset.txt'));symlinkSync(resolve(pub,'asset.txt'),resolve(bundle,'public/asset.txt'));test('symlink substitution rejected',()=>assert.throws(()=>verify(bundle,{release}),/Symlink/));rmSync(resolve(bundle,'public/asset.txt'));copyFileSync(resolve(pub,'asset.txt'),resolve(bundle,'public/asset.txt'));
 const gitParent=resolve(dir,'git');mkdirSync(resolve(gitParent,'.git'),{recursive:true});writeFileSync(resolve(gitParent,'.git/HEAD'),'ref: refs/heads/main');test('private bundle inside Git refused',()=>assert.throws(()=>pack({publicRoot:pub,database:clean,out:resolve(gitParent,'bundle'),release,attestation:review}),/outside every Git/));
 const sql=resolve(dir,'portable.sql');dumpDatabase(clean,sql);const round=new DatabaseSync(resolve(dir,'round.sqlite'));test('portable database SQL roundtrip',()=>{round.exec(readFileSync(sql,'utf8'));assert.equal(round.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.equal(round.prepare('SELECT count(*) n FROM private_tester_invites').get().n,1)});round.close();
 test('D1 batch restores related rows with foreign keys enforced',()=>{
  const sql=resolve(dir,'d1.sql');
  dumpDatabase(clean,sql,{deferForeignKeys:true});
  const local=new DatabaseSync(':memory:');
  try{
   local.exec('PRAGMA foreign_keys=ON; BEGIN;');
   local.exec(readFileSync(sql,'utf8'));
   local.exec('COMMIT;');
   assert.equal(local.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
   assert.deepEqual(local.prepare('PRAGMA foreign_key_check').all(),[]);
   assert.equal(local.prepare("SELECT count(*) n FROM account_sync_parts WHERE version_id='committed-transfer'").get().n,1);
  }finally{local.close()}
 });
 test('guard keeps rule identity checks for new bindings',()=>{const expression='(http.host eq "recovery.invalid")';assertRule({action:'block',expression,description:DESCRIPTION},expression);assert.throws(()=>assertRule({action:'block',expression,description:DESCRIPTION}),/identity/);assertRule({action:'block',expression:EXPRESSION,description:DESCRIPTION})});
 console.log(`${passed} recovery checks passed; synthetic data only.`);
}finally{rmSync(dir,{recursive:true,force:true})}
