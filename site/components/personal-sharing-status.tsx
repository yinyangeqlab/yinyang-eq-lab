"use client";
import {useCallback,useEffect,useRef,useState} from 'react';
import type {PersonalSharingState} from '@/lib/personal-contribution-status';
import {sharingDeclined} from '@/lib/sharing-choice';
import {personalSharingLabel} from '@/lib/personal-sharing-notice';
import {DATA_CHOICES} from '@/lib/data-choices';
const ignore=()=>{};
/** `returnTo`: where the data choices form sends people back to; it must be one of the form's allowed return pages. */
export default function PersonalSharingStatus({onResearchChange=ignore,onCommunityChange=ignore,returnTo='/shootout/personal'}:{
  onResearchChange?:(value:PersonalSharingState)=>void;
  onCommunityChange?:(value:PersonalSharingState)=>void;
  returnTo?:string
}){
 const [status,setStatus]=useState('Checking'),[error,setError]=useState('');const version=useRef(0);
 const load=useCallback(
   async()=>{
     const current=++version.current;
     let reason:string|undefined;
     setStatus('Checking');
     onResearchChange({enabled:false,token:null,state:'checking'});
     onCommunityChange({enabled:false,token:null,state:'checking'});
     try{
       const responses=await Promise.all(['/api/personal-research','/api/community-preferences/personal'].map(endpoint=>fetch(endpoint,{cache:'no-store'})));
       const choices=await Promise.all(responses.map(response=>response.json() as Promise<PersonalSharingState&{error?:string}>));
       if(current!==version.current)return;
       if(!responses.every(response=>response.ok)){reason=choices.find(choice=>choice.error)?.error;throw Error();}
       onResearchChange({...choices[0],state:'ready'});
       onCommunityChange({...choices[1],state:'ready'});
       setStatus(choices.some(choice=>choice.testOnly)?'Test account':personalSharingLabel(choices[0].enabled,choices[1].enabled));
       setError('');
     }catch{if(current!==version.current)return;
  // Someone who chose not to share has nothing to look up, so a failed check never holds up their test.
  if(sharingDeclined()){
    const off:PersonalSharingState={enabled:false,token:null,state:'ready',testOnly:false};
    onResearchChange(off);
    onCommunityChange(off);
    setStatus('Off');
    setError('');
    return;
  }
  onResearchChange({enabled:false,token:null,state:'unavailable'});
    onCommunityChange({enabled:false,token:null,state:'unavailable'});
    setStatus('Unavailable');
    setError(reason||'Could not load saved sharing choices.');
  }
  },
    [onResearchChange,onCommunityChange]
  );
 useEffect(
   ()=>{
     const requests=version;
     // eslint-disable-next-line react-hooks/set-state-in-effect -- Bootstrap external browser/server state and expose loading or reset feedback before asynchronous completion.
     void load();
     const reload=()=>void load();
     // Another tab changed a permission or cleared the storage. PrivacyEvents turns a "kept:" change into yinyang-data-changed.
     const stored=({key,newValue}:StorageEvent)=>{
       if(key===null||key==='yinyang-sharing-event'&&newValue&&!newValue.startsWith('kept:'))reload();
     };
     for(const event of ['yinyang-data-changed','focus'])window.addEventListener(event,reload);
     window.addEventListener('storage',stored);
     return()=>{
       requests.current++;
       for(const event of ['yinyang-data-changed','focus'])window.removeEventListener(event,reload);
       window.removeEventListener('storage',stored);
     };
   },
   [load]
 );
 return <aside className="personal-research-settings">
   <p><strong>{DATA_CHOICES.personalResults.name} · {status}</strong></p>
   <p>
     Individual submissions are private to the admin. Reviewed Community results show group summaries. <a href={`/participation?review=1&return_to=${encodeURIComponent(returnTo)}`}>
       Review all data choices
     </a>
   </p>
   {error&&<p role="status">{error} <button type="button" onClick={()=>void load()}>Retry sharing status</button></p>}
 </aside>;
}
