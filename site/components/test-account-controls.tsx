"use client";
import {useEffect,useState} from 'react';
type TestState={exists:boolean;enabled:boolean};
async function readTestState(){
  const r=await fetch('/api/owner-research/test-account',{cache:'no-store'}),d=await r.json() as TestState&{error?:string};
  if(!r.ok)throw Error(d.error||'Could not check test access.');
  return {exists:d.exists===true,enabled:d.enabled===true};
}
export default function TestAccountControls(){
 const [state,setState]=useState<{exists:boolean;enabled:boolean}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[confirm,setConfirm]=useState(false),[word,setWord]=useState('');
 async function load(){setState(await readTestState());}
 useEffect(
   ()=>{
     let live=true;
     void readTestState().then(d=>{if(live)setState(d);}).catch(e=>{if(live)setError(e.message);});
     return()=>{live=false;};
   },
   []
 );
 async function act(action:'disable'|'clear'){
   setBusy(true);
   setError('');
   try{
     const r=await fetch('/api/owner-research/test-account',
       {
         method:'POST',
         headers:{'Content-Type':'application/json'},
         body:JSON.stringify({action,...(action==='clear'?{confirmation:word}:{})})
       }
     ),d=await r.json() as {error?:string};
     if(!r.ok)throw Error(d.error||'Test-account action failed.');
     await load();
     setConfirm(false);
     setWord('');
     setMessage(action==='disable'?'Private test access disabled.':'Private test account and its server test data cleared.');
   }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <section className="private-test-controls">
   <h3>Disposable Test Account</h3>
   <p>
     This hidden account cannot contribute to research rankings, community votes or participant Sync. YinYangEQ is your
     separate normal listening account.
   </p>
   <p role="status">
     {state
       ?state.enabled?'Test access enabled':state.exists?'Test access disabled or expired':'No private test account provisioned'
       :'Checking test access…'}
   </p>
   <div className="owner-actions">
     <button type="button" disabled={busy||!state?.exists} onClick={()=>void act('disable')}>Disable test access</button>
     <button type="button" disabled={busy||!state?.exists} onClick={()=>setConfirm(true)}>Clear private test account…</button>
   </div>
   {confirm
     &&<form onSubmit={e=>{e.preventDefault();if(word==='CLEAR PRIVATE TEST DATA')void act('clear');}}>
       <p>
         Permanently remove only the hidden test account and its server test data. Your YinYangEQ account and other
         participants are excluded. Local copies remain until cleared in that browser. A new private test sign-in must
         be provisioned before using this test account again.
       </p>
       <label>Type CLEAR PRIVATE TEST DATA<input value={word} onChange={e=>setWord(e.target.value)} autoComplete="off"/></label>
       <button disabled={busy||word!=='CLEAR PRIVATE TEST DATA'}>Permanently clear test data</button>
       <button type="button" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</button>
     </form>}
   {error&&<p role="alert">{error}</p>}
   {message&&<p role="status">{message}</p>}
 </section>;
}
