"use client";
import {useCallback,useEffect,useRef,useState} from 'react';
import type {PersonalSharingState} from '@/lib/personal-contribution-status';
import {sharingDeclined} from '@/lib/sharing-choice';
import {personalSharingLabel} from '@/lib/personal-sharing-notice';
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
     setStatus('Checking');
     onResearchChange({enabled:false,token:null,state:'checking'});
     onCommunityChange({enabled:false,token:null,state:'checking'});
     try{
       const responses=await Promise.all(['/api/personal-research','/api/community-preferences/personal'].map(endpoint=>fetch(endpoint,{cache:'no-store'})));
       const choices=await Promise.all(responses.map(response=>response.json() as Promise<PersonalSharingState&{error?:string}>));
       if(current!==version.current)return;
       if(!responses.every(response=>response.ok))throw Error(choices.find(choice=>choice.error)?.error
         ||'Could not load saved sharing choices.');
       onResearchChange({...choices[0],state:'ready'});
       onCommunityChange({...choices[1],state:'ready'});
       setStatus(choices.some(choice=>choice.testOnly)?'Test account':personalSharingLabel(choices[0].enabled,choices[1].enabled));
       setError('');
     }catch(cause){if(current!==version.current)return;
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
    setError((cause as Error).message);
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
     for(const event of ['yinyang-data-changed','storage','focus'])window.addEventListener(event,reload);
     return()=>{requests.current++;for(const event of ['yinyang-data-changed','storage','focus'])window.removeEventListener(event,reload);};
   },
   [load]
 );
 return <aside className="personal-research-settings">
   <p><strong>Personal research sharing · {status}</strong></p>
   <p>
     Individual submissions are private to the admin. Reviewed Community results show group summaries. <a href={`/participation?review=1&return_to=${encodeURIComponent(returnTo)}`}>
       Review all data choices
     </a>
   </p>
   {error&&<p role="status">{error} <button type="button" onClick={()=>void load()}>Retry sharing status</button></p>}
 </aside>;
}
