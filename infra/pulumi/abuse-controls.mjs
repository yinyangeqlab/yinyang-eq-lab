// Counters use Cloudflare's in-memory rate-limit binding, never D1.
// No cookie, IP address, submitted content or counter key is logged here.
export const abuseBindings = [
  {name:'ADMISSION_LIMIT',type:'ratelimit',namespaceId:'80101',simple:{limit:720,period:60}},
  {name:'SIGNIN_LIMIT',type:'ratelimit',namespaceId:'80102',simple:{limit:10,period:60}},
  {name:'WRITE_IP_LIMIT',type:'ratelimit',namespaceId:'80103',simple:{limit:60,period:60}},
  {name:'WRITE_LISTENER_LIMIT',type:'ratelimit',namespaceId:'80104',simple:{limit:30,period:60}},
  {name:'MEDIA_LISTENER_LIMIT',type:'ratelimit',namespaceId:'80105',simple:{limit:300,period:60}},
  {name:'READ_LISTENER_LIMIT',type:'ratelimit',namespaceId:'80106',simple:{limit:180,period:60}},
];
const safe = method => method==='GET'||method==='HEAD'||method==='OPTIONS';
const signIn = path => ['/admin-login','/owner-login','/api/profile-access','/api/sync-recovery','/access'].includes(path);
export function bodyLimit(path) {
  // A 512 KB authenticated sync snapshot may expand when form URL-encoded.
  // The sync handler independently caps unsigned requests at 2 KB.
  if(path==='/sync'||path.startsWith('/devices/'))return 3_145_728;
  if(path==='/api/sync-recovery'||path==='/api/my-profile/sync-recovery')return 16_384;
  if(signIn(path)||path.startsWith('/__private/admin/'))return 2048;
  // Preserve the existing three-file measurement upload envelope and target exports.
  return path==='/api/research-measurements'?12_100_000:1_048_576;
}
function rejection(message,status=429) {
  return Response.json({error:message},{status,headers:{'Cache-Control':'private, no-store','Retry-After':'60','X-YinYang-Abuse-Guard':'1'}});
}
async function key(env,value) {
  if(typeof env.ABUSE_RATE_SECRET!=='string'||env.ABUSE_RATE_SECRET.length<32)throw Error('Abuse protection unavailable');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env.ABUSE_RATE_SECRET+'\0'+value));
  return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function allow(env,name,value) {
  if(!env[name]?.limit)throw Error('Abuse protection unavailable');
  const result=await env[name].limit({key:await key(env,value)});
  if(typeof result?.success!=='boolean')throw Error('Abuse protection unavailable');
  return result.success;
}
const audioPath = path => path.startsWith('/api/listening-audio/') || path.startsWith('/music/');
function allowListenerRequest(env,method,path,subject) {
  if(!safe(method))return allow(env,'WRITE_LISTENER_LIMIT',subject);
  // Same 300/minute policy, distinct counters for waveform detail and playback.
  // Keep the prefix independent of recording and resolution at both gate stages.
  if(path.startsWith('/api/listening-waveform/'))return allow(env,'MEDIA_LISTENER_LIMIT','waveform:'+subject);
  return allow(env,audioPath(path)?'MEDIA_LISTENER_LIMIT':'READ_LISTENER_LIMIT',subject);
}
export async function preDatabaseGuard(request,env,owner) {
  const path=new URL(request.url).pathname;
  if(!['GET','HEAD','OPTIONS','POST','PATCH','PUT','DELETE'].includes(request.method))return rejection('Method not allowed.',405);
  if(!safe(request.method)) {
    const length=request.headers.get('Content-Length');
    if(length!==null&&(!/^\d+$/.test(length)||Number(length)>bodyLimit(path)))return rejection('Request is too large.',413);
  }
  // A signed owner session bypasses listener limits, but not sign-in/body checks.
  if(owner&&!(signIn(path)&&request.method==='POST'))return null;
  const ip=request.headers.get('CF-Connecting-IP');
  if(!ip)return rejection('The trusted deployment edge is required.',503);
  if(!await allow(env,'ADMISSION_LIMIT','ip:'+ip))return rejection('Too many requests. Please wait a minute.');
  if(signIn(path)&&request.method==='POST') {
    if(!await allow(env,'SIGNIN_LIMIT','ip:'+ip))return rejection('Too many sign-in attempts. Please wait a minute.');
  }else if(!safe(request.method)) {
    if(!await allow(env,'WRITE_IP_LIMIT','ip:'+ip))return rejection('Too many submissions. Please wait a minute.');
  }
  // A replayed listener cookie gets the same counter across IPs. Check it
  // BEFORE the session lookup; a forged token still cannot gain access.
  const token=request.headers.get('Cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith('__Host-yinyangeq_tester='))?.slice('__Host-yinyangeq_tester='.length);
  if(/^[A-Za-z0-9_-]{43}$/.test(token||'') && !['/my-data','/api/my-data','/api/my-data/legacy','/api/my-data/retrospective'].includes(path)) {
    if(!await allowListenerRequest(env,request.method,path,'credential:'+token))return rejection('Too many requests. Please wait a minute.');
  }
  return null;
}
// New open-access browser identities share the existing per-IP write limiter
// (60 a minute) under their own key, so a room of new visitors on one network
// gets in together, a submission budget is never used up, and headers a script
// can forge cannot mint identities at the general admission rate. No new binding.
export async function allowNewBrowser(request,env) {
  const ip=request.headers.get('CF-Connecting-IP');
  if(!ip)throw Error('The trusted deployment edge is required.');
  return allow(env,'WRITE_IP_LIMIT','new-browser:'+ip);
}
export async function listenerGuard(request,env,subject) {
  const path=new URL(request.url).pathname;
  // Privacy controls and erasure remain reachable during listener throttling.
  if(['/my-data','/api/my-data','/api/my-data/legacy','/api/my-data/retrospective'].includes(path))return null;
  return await allowListenerRequest(env,request.method,path,subject)?null:rejection(safe(request.method)&&audioPath(path)?'Too many audio requests. Please wait a minute before trying playback again.':'Too many requests. Please wait a minute.');
}
export async function boundedBody(request) {
  if(safe(request.method)||!request.body)return request;
  const max=bodyLimit(new URL(request.url).pathname),reader=request.body.getReader(),chunks=[];
  let size=0;
  for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;
    if(size>max){await reader.cancel();return rejection('Request is too large.',413);}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}
  return new Request(request,{body:bytes});
}

// Separate key spaces reuse the existing 60, 30 and 300 per-minute policies.
// Never include paths, subjects, addresses or other visitor data in these events.
const nextNotice=new Map();
function notice(event) {
  const now=Date.now();
  if(now<(nextNotice.get(event)??0))return;
  nextNotice.set(event,now+60000);
  console.warn(JSON.stringify({event}));
}

export async function audioTransferGuard(env,subject,bytes) {
  // Charge the validated response length before any asset read. These are
  // conservative request tiers, not metering of bytes actually played.
  if(bytes<=4*1024*1024)return null;
  try {
    const xl=bytes>16*1024*1024;
    if((xl && !await allow(env,'WRITE_LISTENER_LIMIT','media-xl:'+subject)) ||
       !await allow(env,'WRITE_IP_LIMIT','media-large:'+subject) ||
       (xl && !await allow(env,'MEDIA_LISTENER_LIMIT','media-xl:location'))){
      notice('audio_transfer_limited');
      return rejection('Large audio requests are temporarily limited. Please wait a minute.');
    }
    return null;
  } catch {
    notice('audio_guard_unavailable');
    return rejection('Audio temporarily unavailable.',503);
  }
}

export async function waveformOverviewOnly(env,subject) {
  try {
    if(await allow(env,'WRITE_LISTENER_LIMIT','wave-detail:'+subject) &&
       await allow(env,'MEDIA_LISTENER_LIMIT','wave-detail:location'))return false;
  } catch {
    // Failure of the optional detail budget must not suppress the overview.
  }
  notice('waveform_detail_reduced');
  return true;
}
