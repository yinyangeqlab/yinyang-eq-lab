import {ACCOUNT_SYNC_NOTICE_VERSION} from './account-sync-notice.mjs';
import { testerSubject } from "./invite-settings.mjs";
import { browserSyncScript, SYNC_MAX_BYTES } from "./browser-sync.mjs";
import { QrCode } from './qr-code-nayuki.mjs';
// Browser linking runs at the private gate, before application access is granted.
// All times here are epoch seconds (privacy_sessions uses milliseconds).
const testerCookie = "__Host-yinyangeq_tester", pairingCookie = "__Host-yinyangeq_pairing", dataCookie = "__Host-yinyangeq_data";
const encoder = new TextEncoder();
const nowSeconds = () => Math.floor(Date.now() / 1000);
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const token = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const digest = async value => new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
export const pairingHash = async value => Array.from(await digest(value), byte => byte.toString(16).padStart(2, "0")).join("");
const cookie = (request, name) => request.headers.get("Cookie")?.split(";").map(s => s.trim()).find(s => s.startsWith(name + "="))?.slice(name.length + 1) || "";
const escape = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const form = (action, content, text) => {
  const name = action.startsWith('/devices/') ? action.slice(9) : 'claim';
  return `<form method="post" action="/sync" data-action="${name}"${name==='create'?' data-automatic="true"':''}>${hidden('action',name)}${name==='create'?hidden('payload',''):''}${content}<button type="submit">${text}</button></form>`;
};
const hidden = (name, value) => `<input type="hidden" name="${name}" value="${escape(value)}">`;
const setCookie = (name, value, seconds) => `${name}=${value}; Max-Age=${seconds}; Path=/; Secure; HttpOnly; SameSite=Strict`;
function pairingQr(link) {
  const qr = QrCode.encodeText(link, QrCode.Ecc.MEDIUM);
  const path = [];
  const border = 4;
  const size = qr.size + border * 2;
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) {
      if (qr.getModule(x, y)) path.push(`M${x + border},${y + border}h1v1h-1z`);
    }
  }
  return `<svg class="pairing-qr" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="208" height="208" shape-rendering="crispEdges" role="img" aria-label="QR code for linking a browser"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path.join('')}" fill="#000"/></svg>`;
}
function renderPage(content, status = 200, refresh = false, invites = true) {
  const nonce=token();
  // Keep same-origin form Origin headers usable for CSRF checks. A no-referrer
  // policy made Chromium submit these navigation POSTs with Origin: null.
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">${refresh ? '<meta http-equiv="refresh" content="10">' : ""}<title>Link a browser | YinYang EQ</title><script nonce="${nonce}">let t;try{t=JSON.parse(localStorage.getItem("yinyang-display-preferences")||"{}").siteTheme}catch{}if(t!=="dark"&&t!=="light"&&t!=="mono")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";if(t!=="dark")document.documentElement.dataset.siteTheme=t</script><style>
  /* The theme kit's colours, type and shapes (site/components/kit/theme.css), inlined: this page allows only inline styles. */
  @font-face{font-family:"YinYang UI";src:url("/sample-assets/Barlow-Regular.ttf") format("truetype");font-weight:400;font-display:swap}
  @font-face{font-family:"YinYang UI";src:url("/sample-assets/Barlow-SemiBold.ttf") format("truetype");font-weight:600 800;font-display:swap}
  :root{color-scheme:dark;--bg:#090b10;--surface:rgb(255 255 255/.055);--line:rgb(255 255 255/.11);--line-strong:rgb(255 255 255/.2);--field:#141821;--text:#f1f3f7;--dim:#a8afbd;--accent:#d9dee8;--accent-ink:#12161e;--warn:#e0b45c;--warn-soft:rgb(224 180 92/.1);--danger:#ff8a8a;--danger-soft:rgb(255 138 138/.08)}
  html[data-site-theme=light]{color-scheme:light;--bg:#f3f5f8;--surface:rgb(255 255 255/.86);--line:rgb(16 24 40/.12);--line-strong:rgb(16 24 40/.24);--field:#fff;--text:#131722;--dim:#4a5262;--accent:#3e4859;--accent-ink:#fff;--warn:#8a5a00;--warn-soft:#fff6e0;--danger:#b42318;--danger-soft:#fdecea}
  html[data-site-theme=mono]{filter:grayscale(1)}
  html{background:var(--bg);color:var(--text)}
  body{margin:0;font:16px/1.55 "YinYang UI","Barlow",system-ui,sans-serif}
  main{width:min(calc(100% - 32px),38rem);margin:clamp(1rem,6vh,4rem) auto 4rem}
  nav{display:flex;gap:0 1.25rem;flex-wrap:wrap}
  nav a{min-height:44px;align-content:center;font-size:.875rem;color:var(--dim);text-decoration:none}
  nav a:hover{color:var(--text)}
  h1{font-size:1.75rem;line-height:1.15;font-weight:700;margin:1rem 0 .75rem}
  h2{font-size:1.25rem;line-height:1.25;font-weight:600;margin:1.6rem 0 .35rem}
  p{color:var(--dim);margin:.55rem 0 1rem}
  strong{color:var(--text)}
  a{color:var(--accent);text-underline-offset:3px}
  form{margin:1rem 0;padding:1rem;border:1px solid var(--line);background:var(--surface);border-radius:16px}
  article{border-top:1px solid var(--line);padding-top:.75rem;margin-top:.75rem}
  article form,form[data-action=create]{border:0;background:none;padding:0;margin:.45rem 0}
  label{display:block;margin-bottom:.4rem;overflow-wrap:anywhere}
  input,button{font:inherit;box-sizing:border-box;max-width:100%}
  input:not([type=checkbox]){display:block;width:min(100%,21rem);min-height:44px;margin:.3rem 0 .85rem;padding:9px 12px;background:var(--field);color:var(--text);border:1px solid var(--line-strong);border-radius:10px}
  button{min-height:44px;padding:0 1rem;margin:.45rem 0;background:var(--accent);color:var(--accent-ink);border:1px solid transparent;border-radius:999px;cursor:pointer;font-weight:600}
  button:not(:disabled):hover{filter:brightness(1.08)}
  button:disabled{opacity:.45;cursor:wait}
  form[data-action=cancel] button{color:var(--text);background:transparent;border-color:var(--line-strong)}
  form[data-action=cancel] button:not(:disabled):hover{filter:none;background:var(--surface)}
  :focus-visible{outline:none;box-shadow:0 0 0 2px var(--bg),0 0 0 4px var(--accent)}
  code{display:inline-block;padding:.4rem .65rem;background:var(--surface);border:1px solid var(--line);border-radius:10px;color:var(--text);font-size:1.5rem;letter-spacing:.1em;overflow-wrap:anywhere;user-select:all}
  .pairing-qr{display:block;max-width:100%;height:auto;border-radius:10px}
  #pairing-status{min-height:1.55em}
  details{margin:.85rem 0}summary{min-height:44px;align-content:center;cursor:pointer;color:var(--dim)}
  .sync-warning{margin:1rem 0;padding:.25rem 1rem .5rem;border:1px solid var(--warn);border-radius:16px;background:var(--warn-soft)}
  .sync-warning h2{margin-top:.75rem}
  .sync-consent{display:flex;gap:.65rem;align-items:flex-start}
  input[type=checkbox]{width:20px;height:20px;flex:none;margin:.18rem 0 0;accent-color:var(--accent)}
  #sync-error{padding:14px;border:1px solid var(--danger);border-radius:10px;background:var(--danger-soft);color:var(--text)}
  @media(max-width:360px){h1{font-size:1.65rem}}
  @media(min-width:2400px){html{--display-scale:1.15;zoom:var(--display-scale)}body{min-height:calc(100vh / var(--display-scale))}}
  @media(min-width:3200px){html{--display-scale:1.25}}
  @media(min-width:4800px){html{--display-scale:1.5}}
</style></head><body><main><nav aria-label="Sync navigation"><a href="/account-sync">Sync &amp; Devices</a><a href="/sync-recovery">Recover an account</a>${invites ? '<a href="/access">Invitation sign in</a>' : ""}</nav>${content}<p id="sync-error" role="alert" hidden></p><script nonce="${nonce}">${browserSyncScript()}</script></main></body></html>`, {status, headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"strict-origin","X-Content-Type-Options":"nosniff","Content-Security-Policy":`default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; style-src 'unsafe-inline'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`}});
}
const redirect = () => new Response(null, {status:303,headers:{Location:"/sync","Cache-Control":"no-store"}});
async function limited(db, key, maximum) {
  const now = Date.now(), window = Math.floor(now / 900_000);
  const row = await db.prepare("INSERT INTO public_write_limits(key,window_start,count,expires_at) VALUES(?,?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window_start=excluded.window_start THEN count+1 ELSE 1 END,window_start=excluded.window_start,expires_at=excluded.expires_at RETURNING count").bind(key,window,(window+2)*900_000).first();
  return !row || row.count > maximum;
}
export async function linkedTester(request, db) {
  const value = cookie(request,testerCookie);
  if (!/^[A-Za-z0-9_-]{43}$/.test(value)) return null;
  return db.prepare("SELECT i.id,i.label,d.session_hash AS linkedSessionHash FROM private_tester_devices d JOIN private_tester_invites i ON i.id=d.invite_id WHERE d.session_hash=? AND d.expires_at>? AND i.revoked_at IS NULL AND i.redeemed_at IS NOT NULL AND i.session_expires_at>? LIMIT 1").bind(await pairingHash(value),nowSeconds(),nowSeconds()).first();
}
export async function browserPairing(request, env, tester, isOwner=false, invites=true) {
  const page = (content, status = 200, refresh = false) => renderPage(content.replace("Access still ends with the invitation.", invites ? "Access still ends with the invitation." : "Access uses a secure browser credential."), status, refresh, invites);
  if(isOwner)return page('<h1>Use a participant browser for syncing</h1><p>Admin access cannot be shared through browser sync. Open another browser profile with your listening account.</p>',403);
  if(tester && await env.DB.prepare("SELECT 1 FROM owner_public_profiles WHERE invite_id=?").bind(tester.id).first()){
    const approved=await env.DB.prepare("SELECT 1 FROM private_tester_devices d JOIN owner_profile_devices p ON p.session_hash=d.session_hash WHERE d.invite_id=? AND d.session_hash=? AND d.expires_at>? AND p.revoked_at IS NULL").bind(tester.id,await pairingHash(cookie(request,testerCookie)),nowSeconds()).first();
    if(!approved)return page('<h1>Sign In On An Approved Listening Device</h1><p>Use a browser already signed into YinYangEQ, or a fresh private recovery approval. Admin sessions cannot be linked.</p>',403);
  }
  const url = new URL(request.url), db = env.DB, now = nowSeconds();
  let path=url.pathname, action="";
  const json=(value,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  if (!['GET','POST'].includes(request.method)) return page("<h1>Method Not Allowed</h1>",405);
  let fields;
  if (request.method === 'POST') {
    if (request.headers.get('Origin') !== new URL(request.url).origin) return page("<h1>Invalid Origin</h1>",403);
    const contentType=request.headers.get('Content-Type') || '';
    if (!contentType.startsWith('application/x-www-form-urlencoded') && !contentType.startsWith('application/json')) return page("<h1>Use the browser sync form</h1>",400);
    // Bound the stream as well as Content-Length; never parse an unbounded body.
    const reader = request.body?.getReader(); let body = '', size = 0; const decoder=new TextDecoder(); const maxBody=tester ? SYNC_MAX_BYTES*6 : 2048;
    if (reader) { while (true) {const {done,value} = await reader.read(); if (done) break; size += value.byteLength; if(size > maxBody) {await reader.cancel(); return page('<h1>Request Too Large</h1>',413);} body += decoder.decode(value,{stream:true}); } }
    body+=decoder.decode();
    try { fields = contentType.startsWith('application/json') ? new Map(Object.entries(JSON.parse(body))) : new URLSearchParams(body); }
    catch {return json({error:'Invalid request.'},400);}
    action=fields.get('action') || '';
  }
  if (path==='/sync') {
    if (request.method==='GET' && url.searchParams.get('pairing')==='status') {
      if (!tester) return json({error:'Open an approved browser to check linking.'},403);
      const sourceHash = await pairingHash(cookie(request,testerCookie));
      const pending = await db.prepare(`SELECT code_hash AS id,state FROM browser_pairings
        WHERE invite_id=? AND source_hash=? AND expires_at>? AND state IN ('waiting','claimed','approved')`)
        .bind(tester.id,sourceHash,now).first();
      return json({pending});
    }
    if(request.method==='GET') path=url.searchParams.get('reset')==='1'?'/pair/reset':tester && url.searchParams.get('receive')!=='1'?'/devices':'/pair';
    else if(['create','approve','cancel','revoke'].includes(action)) path='/devices/'+action;
    else if(['claim','download','complete'].includes(action)) path='/pair';
    else return json({error:'Choose a sync action.'},400);
  }
  if (path.startsWith('/devices')) {
    if (!tester) return page('<h1>Sign In On This Browser First</h1><p>Use the original approved browser to create and approve a link. Admin sign-in cannot be shared this way.</p>',403);
    const sourceHash = await pairingHash(cookie(request,testerCookie));
    if (request.method === 'POST') {
      if (await limited(db,`pair-source:${tester.id}`,20)) return page('<h1>Too Many Linking Attempts</h1><p>Try again in 15 minutes.</p>',429);
      if (path === '/devices/create') {
        if (await limited(db,`pair-create:${tester.id}`,5)) return page('<h1>Too Many New Codes</h1><p>Try again in 15 minutes.</p>',429);
        const bytes = crypto.getRandomValues(new Uint8Array(10)), alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        // 32 symbols, ten random characters: 50 bits of code entropy.
        const code = Array.from(bytes, n => alphabet[n & 31]).join('');
        const codeHash = await pairingHash(code);
        const subject=testerSubject(tester.id),permission=await db.prepare('SELECT enabled,notice_version FROM account_sync_permissions WHERE subject_id=?').bind(subject).first();
        if(!permission||permission.enabled!==1||permission.notice_version!==ACCOUNT_SYNC_NOTICE_VERSION)return page('<h1>Review private account sync first</h1><p>Ongoing sync is optional and off until you save that choice in the shared data form.</p><p><a href="/participation?review=1&return_to=/account-sync">Review all data choices</a></p>',403);
        const transferPayload=null,payloadHash=null;
        const expiresAt=now+600;
        await db.batch([
          db.prepare('DELETE FROM browser_pairings WHERE expires_at<=? OR source_hash=?').bind(now,sourceHash),
          db.prepare("INSERT INTO browser_pairings(code_hash,invite_id,source_hash,created_at,expires_at,transfer_payload,payload_hash,sync_mode) VALUES(?,?,?,?,?,?,?,'automatic')").bind(codeHash,tester.id,sourceHash,now,expiresAt,transferPayload,payloadHash),
        ]);
        const link = new URL('/sync?receive=1',url.origin);
        link.hash = 'link=' + code;
        return page(`<h1>Link another browser</h1><section id="pairing-code" data-pairing-id="${codeHash}" data-expires-in="${expiresAt-now}">
          <p>Scan with the camera on the device you want to link.</p>${pairingQr(link.href)}
          <h2>Enter the code manually</h2><p>Open <strong>${escape(url.origin)}/sync</strong> in the browser you want to link, then enter:</p>
          <p><code>${code.slice(0,5)}-${code.slice(5)}</code></p>
          <p>The QR and code expire in 10 minutes. Keep this page open to compare the confirmation numbers.</p></section>
          <p id="pairing-status" role="status">Waiting for the other browser…</p><p><a href="/sync">Check for the other browser</a></p>`);
      }
      if (path === '/devices/approve' || path === '/devices/cancel') {
        const key = fields.get('pairing') || '';
        if (!/^[a-f0-9]{64}$/.test(key)) return page('<h1>Invalid Request</h1>',400);
        const result = await db.prepare("UPDATE browser_pairings SET transfer_payload=CASE WHEN ?='cancelled' THEN NULL ELSE transfer_payload END,state=? WHERE code_hash=? AND invite_id=? AND source_hash=? AND expires_at>? AND state IN ('waiting','claimed','approved') AND (?='cancelled' OR (state='claimed' AND confirmation=?))").bind(path.endsWith('/approve')?'approved':'cancelled',path.endsWith('/approve')?'approved':'cancelled',key,tester.id,sourceHash,now,path.endsWith('/approve')?'approved':'cancelled',fields.get('confirmation') || '').run();
        if (result.meta.changes !== 1) return page('<h1>This Request Is No Longer Available</h1><p><a href="/sync">Return to linked browsers</a></p>',409);
        return redirect();
      }
      if (path === '/devices/revoke') {
        const key = fields.get('device') || '';
        await db.batch([
          db.prepare('DELETE FROM privacy_sessions WHERE token_hash IN (SELECT data_token_hash FROM private_tester_devices WHERE session_hash=? AND invite_id=?)').bind(key,tester.id),
          db.prepare('DELETE FROM browser_pairings WHERE (claim_hash=? OR source_hash=?) AND invite_id=?').bind(key,key,tester.id),
          db.prepare('UPDATE private_tester_invites SET session_hash=lower(hex(randomblob(32))) WHERE id=? AND session_hash=?').bind(tester.id,key),
          db.prepare('UPDATE owner_profile_devices SET revoked_at=?,session_hash=NULL WHERE session_hash=? AND profile_slug IN(SELECT slug FROM owner_public_profiles WHERE invite_id=?)').bind(Date.now(),key,tester.id),
          db.prepare('DELETE FROM private_tester_devices WHERE session_hash=? AND invite_id=?').bind(key,tester.id),
        ]);
        return redirect();
      }
      return page('<h1>Unknown Action</h1>',404);
    }
    if (path !== '/devices') return page('<h1>Unknown Page</h1>',404);
    const pending = await db.prepare("SELECT code_hash,state,confirmation FROM browser_pairings WHERE source_hash=? AND invite_id=? AND expires_at>? AND state IN ('waiting','claimed','approved')").bind(sourceHash,tester.id,now).all();
    return page(`<h1>Link another browser</h1>${url.searchParams.get("linked")==="1"?'<p role="status">Device linked. Open Sync settings to check the automatic merge and consent state.</p>':""}<p>Scan the QR code or enter the linking code on the other browser. Then compare the confirmation numbers on both browsers.</p>${form('/devices/create','','Show QR and linking code')}<h2>Confirm the other browser</h2>${pending.results.map(row => `<article>${row.state==='claimed'?`<p>Compare this number with the number on your other browser:</p><code>${escape(row.confirmation)}</code>${form('/devices/approve',hidden('pairing',row.code_hash)+hidden('confirmation',row.confirmation),'Approve matching number')}`:`<p>${row.state==='approved'?'Approved. Waiting for the other browser to finish.':'Waiting for the other browser to enter the code.'}</p>`}${form('/devices/cancel',hidden('pairing',row.code_hash),'Cancel request')}</article>`).join('') || '<p>No pending requests.</p>'}<p><a href="/sync">Refresh requests</a></p><p><a href="/sync?receive=1">Enter a code on this browser instead</a></p>`);
  }
  if (path === '/pair/reset' && request.method === 'GET') {
    return new Response(null,{status:303,headers:{Location:'/sync','Cache-Control':'no-store','Set-Cookie':setCookie(pairingCookie,'',0)}});
  }
  if (path !== '/pair') return page('<h1>Unknown Page</h1>',404);
  if (tester && !(url.pathname==='/sync' && (url.searchParams.get('receive')==='1' || ['claim','download','complete'].includes(action)))) return page('<h1>This Browser Is Already Signed In</h1><p><a href="/sync">Manage linked browsers</a></p>');
  let claimToken = cookie(request,pairingCookie), claimHash = /^[A-Za-z0-9_-]{43}$/.test(claimToken) ? await pairingHash(claimToken) : '';
  if (request.method === 'POST' && !['download','complete'].includes(action)) {
    // Hash network keys with the server secret; retain only the short-lived limiter key.
    const key = await pairingHash(`${env.PRIVATE_ACCESS_PASSWORD}:pair:${request.headers.get('CF-Connecting-IP') || 'unknown'}`);
    if (await limited(db,`pair-claim:${key}`,10)) return page('<h1>Too Many Code Attempts</h1><p>Try again in 15 minutes.</p>',429);
    const code = String(fields.get('code') || '').toUpperCase().replace(/[ -]/g,'');
    if (!/^[A-Z2-9]{10}$/.test(code)) return page('<h1>Invalid Code</h1><p><a href="/sync">Try again</a></p>',400);
    claimToken = token(); claimHash = await pairingHash(claimToken);
    const confirmation = String(new DataView((await digest(`confirm:${claimToken}`)).buffer).getUint32(0)%1_000_000).padStart(6,'0');
    const planned=await db.prepare('SELECT invite_id,sync_mode FROM browser_pairings WHERE code_hash=?').bind(await pairingHash(code)).first();
    if(planned?.sync_mode==='automatic'){const permission=await db.prepare('SELECT enabled,notice_version FROM account_sync_permissions WHERE subject_id=?').bind(testerSubject(planned.invite_id)).first();if(permission?.enabled!==1||permission.notice_version!==ACCOUNT_SYNC_NOTICE_VERSION||fields.get('replace')!=='yes'||fields.get('syncNoticeVersion')!==ACCOUNT_SYNC_NOTICE_VERSION)return page('<h1>Review Sync Consent And Approve This Connection</h1>',403);}
    const deviceName=String(fields.get('deviceName')||'').trim(),browserName=String(fields.get('browserName')||'').trim();if(deviceName.length>60||browserName.length>60||/[\x00-\x1f\x7f]/.test(deviceName+browserName))return page('<h1>Use Device And Browser Names Up To 60 Characters.</h1>',400);
    const result = await db.prepare("UPDATE browser_pairings SET state='claimed',claim_hash=?,confirmation=?,replacement_accepted=?,device_label=?,browser_name=?,approval_version=? WHERE code_hash=? AND state='waiting' AND (payload_hash IS NULL OR ?=1) AND expires_at>? AND EXISTS(SELECT 1 FROM private_tester_invites i WHERE i.id=browser_pairings.invite_id AND i.revoked_at IS NULL AND i.session_expires_at>?)").bind(claimHash,confirmation,fields.get('replace')==='yes'?1:0,deviceName,browserName,planned?.sync_mode==='automatic'?ACCOUNT_SYNC_NOTICE_VERSION:null,await pairingHash(code),fields.get('replace')==='yes'?1:0,now,now).run();
    if (result.meta.changes !== 1) return page('<h1>Code Unavailable</h1><p>It may be expired or already used. Create a new code on your signed-in browser.</p><p><a href="/sync">Try another code</a></p>',409);
    const response = new Response(null,{status:303,headers:{Location:'/sync?receive=1','Cache-Control':'no-store'}});
    response.headers.append('Set-Cookie',setCookie(pairingCookie,claimToken,600)); return response;
  }
  if (!claimHash && ['download','complete'].includes(action)) return json({error:'Start a connection request on this browser first.'},401);
  if (!claimHash) return page(`<h1>Link this browser</h1><p>Enter the code from a browser already approved for your account.</p><p id="local-data-count"></p>${form('/pair','<label for="code">Code from your approved browser</label><input id="code" name="code" required maxlength="11" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE-23456"><details><summary>Name this browser (optional)</summary><label>Device name<input name="deviceName" maxlength="60" placeholder="My phone"></label><label>Browser name<input name="browserName" maxlength="60" placeholder="Brave"></label></details><label class="sync-consent"><input type="checkbox" name="replace" value="yes" required><span>Allow this browser to access the account’s saved data, shared consent settings and deletion controls. This browser keeps its existing data for merging or conflict review.</span></label>'+hidden('syncNoticeVersion',ACCOUNT_SYNC_NOTICE_VERSION),'Continue to confirmation')}`);

  const row = await db.prepare('SELECT p.*,i.revoked_at,i.session_expires_at FROM browser_pairings p JOIN private_tester_invites i ON i.id=p.invite_id WHERE p.claim_hash=?').bind(claimHash).first();
  if (['download','complete'].includes(action) && (!row || row.expires_at<=now || row.revoked_at!==null || row.session_expires_at<=now || row.state==='cancelled')) return json({error:'This browser connection request expired or was cancelled. Create a new code.'},410);
  if (!row || row.expires_at<=now || row.revoked_at!==null || row.session_expires_at<=now || row.state==='cancelled') return page('<h1>Linking Request Ended</h1><p>Create a new code on the signed-in browser.</p><p><a href="/sync?reset=1">Start again</a></p>',410);
  if (['download','complete'].includes(action) && !['approved','consumed'].includes(row.state)) return json({error:'Wait for approval on the original browser.'},403);
  if (row.state === 'claimed') return page(`<h1>Compare These Numbers</h1><p>On your original browser, stay on the same Sync browsers page and refresh requests. Approve only if both browsers show:</p><p><code>${escape(row.confirmation)}</code></p><p>This page checks for approval every 10 seconds until the request expires. Linking shares account privacy choices and access to submitted data and deletion controls. After approval, this browser joins automatic account sync. Existing local data is retained for merging or review. Music files are not copied.</p><p><a href="/sync?receive=1">Check now</a></p>`,200,true);
  if (row.state !== 'approved' && row.state !== 'consumed') return page('<h1>Request Unavailable</h1>',409);
  if(row.sync_mode==='automatic'){
    const permission=await db.prepare('SELECT enabled,notice_version FROM account_sync_permissions WHERE subject_id=?').bind(testerSubject(row.invite_id)).first();if(permission?.enabled!==1||permission.notice_version!==ACCOUNT_SYNC_NOTICE_VERSION||row.approval_version!==ACCOUNT_SYNC_NOTICE_VERSION)return json({error:'Ongoing account sync is off or its consent needs review. Your local data is unchanged.'},403);
    if(action==='download')return json({error:'Automatic linking keeps local data and does not replace it.'},400);
    if(action!=='complete')return page(`<h1>Ready to sync</h1><p>Your approved browser confirmed this connection. Existing local data stays on this device. Compatible saved data merges with the account; differences requiring a choice pause for review.</p><button id="finish-auto-sync" type="button">Finish setup and open Sync settings</button>`);
  }
  if (row.payload_hash) {
    if (row.replacement_accepted!==1) return json({error:'Accept the replacement warning before syncing.'},403);
    if(action==='download') {
      if(!row.transfer_payload)return json({error:'This transfer was already used. Return to the tab where you started syncing and choose Finish sync.'},409);
      return json({payload:JSON.parse(row.transfer_payload)});
    }
    if(action!=='complete') return page(`<h1>Ready to sync</h1><p>The original browser approved this connection request.</p><article class="sync-warning"><h2>Replace this browser’s saved site data?</h2><p>Your saved results, measurements, private targets, EQ settings and browser identity will be replaced with the original browser’s data. This cannot be merged with your current local data. Close other YinYang EQ tabs here first.</p><p>Both browsers will use the same account identity going forward. This copies saved data once; subsequent local changes are not automatically mirrored.</p></article><input id="sync-payload-hash" type="hidden" value="${row.payload_hash}"><button id="apply-sync" type="button">Replace saved data and finish sync</button>`);
    if(fields.get('payloadHash')!==row.payload_hash || fields.get('replacementApplied')!==true) return json({error:'Copy the approved browser data before finishing the browser connection.'},400);
  } else if(row.sync_mode!=='automatic'&&['download','complete'].includes(action)) return json({error:'Create a new sync code on the original browser.'},409);
  const dataToken = b64(await digest(`pair-data:${claimToken}`)), dataHash = await pairingHash(dataToken);
  // INSERT SELECT enforces the device cap in the same write, including concurrent approvals.
  // Retry after a lost response reuses the same device and credentials; never extends expiry.
  const deviceId=crypto.randomUUID();
  await db.batch([
    db.prepare("INSERT INTO private_tester_devices(session_hash,invite_id,data_token_hash,created_at,expires_at) SELECT claim_hash,invite_id,?,?,MIN(?,(SELECT session_expires_at FROM private_tester_invites WHERE id=invite_id)) FROM browser_pairings WHERE claim_hash=? AND state='approved' AND expires_at>? AND EXISTS(SELECT 1 FROM private_tester_invites i WHERE i.id=invite_id AND i.revoked_at IS NULL AND i.session_expires_at>?) AND (SELECT count(*) FROM private_tester_devices d WHERE d.invite_id=browser_pairings.invite_id AND d.expires_at>?)<4 ON CONFLICT(session_hash) DO NOTHING").bind(dataHash,now,row.session_expires_at,claimHash,now,now,now),
    db.prepare('INSERT INTO privacy_accounts(subject_id) SELECT ? FROM private_tester_devices WHERE session_hash=? ON CONFLICT(subject_id) DO NOTHING').bind(testerSubject(row.invite_id),claimHash),
    db.prepare('INSERT INTO privacy_sessions(token_hash,subject_id,expires_at) SELECT data_token_hash,?,expires_at*1000 FROM private_tester_devices WHERE session_hash=? ON CONFLICT(token_hash) DO NOTHING').bind(testerSubject(row.invite_id),claimHash),
    db.prepare("INSERT INTO owner_profile_devices(id,profile_slug,session_hash,label,created_at) SELECT ?,p.slug,d.session_hash,?,? FROM private_tester_devices d JOIN owner_public_profiles p ON p.invite_id=d.invite_id WHERE d.session_hash=? AND EXISTS(SELECT 1 FROM browser_pairings b WHERE b.claim_hash=d.session_hash AND b.sync_mode='automatic' AND b.state IN ('approved','consumed')) ON CONFLICT(session_hash) DO NOTHING").bind(deviceId,row.device_label||'Unnamed device',Date.now(),claimHash),
    db.prepare("UPDATE browser_pairings SET state='consumed',transfer_payload=NULL WHERE claim_hash=? AND EXISTS(SELECT 1 FROM private_tester_devices d WHERE d.session_hash=claim_hash)").bind(claimHash),
  ]);
  if(row.sync_mode==='automatic')await db.prepare("INSERT OR IGNORE INTO account_device_status(id,session_hash,label,browser_name) SELECT ?,session_hash,?,? FROM private_tester_devices WHERE session_hash=?").bind(deviceId,row.device_label||'Unnamed device',row.browser_name||'',claimHash).run();
  const device = await db.prepare('SELECT expires_at FROM private_tester_devices WHERE session_hash=?').bind(claimHash).first();
  if (!device && action==='complete') return json({error:'No browser slot is available, or this handshake was revoked. Disconnect an existing browser or create a new code.'},409);
  if (!device) return page('<h1>Browser Could Not Be Linked</h1><p>Up to four additional browsers can be linked. Disconnect one on your signed-in browser, or create a new code if this link was revoked.</p>',409);
  const response = action==='complete' ? json({ok:true,redirect:row.sync_mode==='automatic'?'/account-sync?setup=1':'/sync?linked=1'}) : new Response(null,{status:303,headers:{Location:'/sync?linked=1','Cache-Control':'no-store'}});
  response.headers.append('Set-Cookie',setCookie(testerCookie,claimToken,device.expires_at-now));
  response.headers.append('Set-Cookie',setCookie(dataCookie,dataToken,device.expires_at-now));
  response.headers.append('Set-Cookie',setCookie(pairingCookie,'',0)); return response;
}
