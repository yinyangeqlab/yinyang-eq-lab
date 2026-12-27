"use client";
import {useEffect,useState} from 'react';
import {loadError,saveError} from '@/lib/request-error';
import ProfileEntry from '@/components/profile-entry';
import type {ProfilePayload} from '@/lib/yinyangeq-records';
import {PROFILE_CATEGORIES,type ProfileCategory} from '@/lib/profile-sharing';
import './profile-category-sharing.css';
type Entry={kind:string;sourceId:string;hash:string;payload:ProfilePayload};
type Review={entries:Entry[];hasMore:boolean;next:{kind:string;id:string}|null;unavailable:number;includeFiles:boolean};
async function request(body?:unknown){
  const response=await fetch(body?'/api/my-profile':'/api/my-profile?categories=1',
    body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'}
  );
  const result=await response.json() as Review&{categories:{id:string;total:number}[];updated:number;error?:string};
  if(!response.ok)throw Error(result.error||'Sharing controls unavailable.');
  return result;
}
const key=(entry:Entry)=>JSON.stringify([entry.kind,entry.sourceId]);
export default function ProfileCategorySharing({onChanged}:{onChanged:()=>Promise<void>}){
 const [counts,setCounts]=useState<Record<string,number>|null>(null),[categories,setCategories]=useState<ProfileCategory[]>([]),[files,setFiles]=useState(false),[review,setReview]=useState<Review|null>(null),[selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false),[finished,setFinished]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 useEffect(
   ()=>{
     request().then(result=>setCounts(
       Object.fromEntries(result.categories.map((category:{id:string;total:number})=>[category.id,category.total]))
     ))
       .catch(cause=>setError(loadError(cause,'Sharing controls unavailable.')));
   },
   []
 );
 function reset(){setReview(null);setSelected([]);setFinished(false);setMessage('');setError('');}
 async function preview(next=false){
   setBusy(true);
   setError('');
   setMessage('');
   try{
     const result=await request({action:'preview-categories',categories,includeFiles:files,cursor:next?review?.next:undefined}) as Review;
     setReview(result);
     setSelected(result.entries.map(key));
     setFinished(false);
   }catch(cause){setError(loadError(cause,'The group could not be loaded.'));}finally{setBusy(false);}
 }
 async function share(state:'published'|'hidden'){
   if(!review)return;
   setBusy(true);
   setError('');
   try{
     const entries=review.entries.filter(entry=>selected.includes(key(entry))).map(({kind,sourceId,hash})=>({kind,sourceId,hash}));
     const result=await request({action:'share-selection',state,includeFiles:review.includeFiles,entries});
     setFinished(true);
     setSelected([]);
     setMessage(
       `${result.updated} reviewed entries ${state==='published'?'published on your public profile':'hidden from your public profile'}.`
     );
     await onChanged();
   }catch(cause){setError(saveError(cause,'The entries were not changed.','your public profile'));}finally{setBusy(false);}
 }
 return <section className="profile-category-sharing" aria-labelledby="category-sharing-title">
   <h2 id="category-sharing-title">Share by Category</h2>
   <p>
     Choose groups of existing account contributions, then review and publish or hide them together. Counts cover every
     page. Future entries stay private. Browser-only measurements and results must first be contributed or saved to the
     account journal before they can appear here.
   </p>
   {error&&<p role="alert">{error}</p>}
   {message&&<p role="status">{message}</p>}
 <fieldset disabled={busy||!counts}>
   <legend>Categories to review</legend>
   <div className="profile-category-grid">
     {PROFILE_CATEGORIES.map(category=><label key={category.id}>
       <input
         type="checkbox"
         checked={categories.includes(category.id)}
         disabled={!counts?.[category.id]}
         onChange={event=>{
           reset();
           setCategories(event.target.checked?[...categories,category.id]:categories.filter(id=>id!==category.id));
         }}
       />
       <span>{category.label}<small>{counts?`${counts[category.id]??0} saved`:'Loading…'}</small></span>
     </label>)}
   </div>
   <div className="profile-actions">
     <button type="button" onClick={()=>{reset();setCategories(PROFILE_CATEGORIES.filter(category=>(counts?.[category.id]??0)>0).map(category=>category.id));}}>Select all available categories</button>
     <button type="button" disabled={!categories.length} onClick={()=>{reset();setCategories([]);}}>Clear categories</button>
   </div>
   <label>
     <input
       type="checkbox"
       checked={files}
       onChange={event=>{reset();setFiles(event.target.checked);}}
     /> Include generated curve-only downloads (frequency and level values) where available
   </label>
   <p>
     Files are off by default. This option shares generated frequency/SPL CSVs for contributed measurements, targets and
     EQ exports; it never shares uploaded music or original file comments. Publishing replaces each selected entry’s
     earlier public version with the preview below.
   </p>
 </fieldset>
 <button type="button" disabled={busy||!categories.length} onClick={()=>void preview()}>Review selected categories</button>
 {review
   &&<section className="profile-review" aria-label="Category sharing preview">
     <h3>Review This Group</h3>
     <p>
       Up to 25 existing entries per group. {review.hasMore
         ?'More entries follow this group; use Review next group to continue.'
         :'This is the last group for your selected categories.'} Nothing changes until you choose Publish or Hide. {review.includeFiles
           ?'The listed cleaned files will be downloadable.'
           :'Downloadable files are excluded.'}
     </p>
     {review.unavailable>0&&<p>{review.unavailable} missing or removed entries were excluded.</p>}
 {!finished
   &&<>
     <div className="profile-actions">
       <button type="button" disabled={busy||!review.entries.length} onClick={()=>setSelected(review.entries.map(key))}>Select all in this group</button>
       <button type="button" disabled={busy||!selected.length} onClick={()=>setSelected([])}>Clear group selection</button>
     </div>
     {review.entries.map(entry=><article key={key(entry)} className="profile-category-item">
       <label>
         <input
           type="checkbox"
           disabled={busy}
           checked={selected.includes(key(entry))}
           onChange={event=>setSelected(event.target.checked?[...selected,key(entry)]:selected.filter(id=>id!==key(entry)))}
         />
         <span>{entry.payload.title}</span>
       </label>
       <details><summary>Public fields and files</summary><ProfileEntry entry={entry.payload}/></details>
     </article>)}
     {!review.entries.length&&<p>No available entries in this group.</p>}
     <p>
       {selected.length} selected. Publishing makes these fields visible to anyone. Hiding changes visibility only; it
       keeps your saved data and research submissions.
     </p>
     <div className="profile-actions">
       <button type="button" disabled={busy||!selected.length} onClick={()=>void share('published')}>Publish selected entries ({selected.length})</button>
       <button type="button" disabled={busy||!selected.length} onClick={()=>void share('hidden')}>Hide selected entries ({selected.length})</button>
     </div>
   </>}
 {review.hasMore&&<button type="button" disabled={busy} onClick={()=>void preview(true)}>Review next group</button>}
   <button type="button" disabled={busy} onClick={reset}>Close group preview</button>
 </section>}
 </section>;
}
