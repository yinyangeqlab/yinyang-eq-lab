"use client";
import { useEffect, useState } from "react";
import "@/components/kit/kit.css";
import { ADMIN_TEST_KEY, ADMIN_MUSIC_KEY, readAdminTests, type AdminTestRecord } from "@/lib/admin-test-store";
/** What was made while signed in as admin or with the test account carries adminTestOnly in these lists. */
const MARKED_LISTS=[
  ["target-lab-trials","comparison","comparisons"],
  ["target-lab-measurements","headphone measurement","headphone measurements"],
  ["target-lab-private-targets","private target","private targets"],
  ["target-lab-personal-shootouts-v1","Personal run","Personal runs"],
];
export default function AdminTestPanel(){
 const [rows,setRows]=useState<AdminTestRecord[]>([]),[message,setMessage]=useState("");
 useEffect(
   ()=>{
     const load=()=>setRows(readAdminTests());
     load();
     window.addEventListener("yinyang-admin-tests-changed",load);
     window.addEventListener("focus",load);
     return()=>{window.removeEventListener("yinyang-admin-tests-changed",load);window.removeEventListener("focus",load);};
   },
   []
 );
 function clear(){
   const kept=new Map<string,string>(),marked:string[]=[];
   for(const [key,one,many] of MARKED_LISTS){
     try{
       const entries=JSON.parse(localStorage.getItem(key)||"[]");
       if(!Array.isArray(entries))continue;
       const own=entries.filter(row=>row?.adminTestOnly!==true),count=entries.length-own.length;
       if(!count)continue;
       kept.set(key,JSON.stringify(own));
       marked.push(`${count} ${count===1?one:many}`);
     }catch{}
   }
   if(rows.length)marked.unshift(`${rows.length} ${rows.length===1?"record":"records"} of the test history`);
   if(!marked.length){setMessage("There are no labeled tests in this browser.");return;}
   if(!window.confirm(`Delete ${marked.join(", ")}? This exists only in this browser and cannot be undone.`))return;
   localStorage.removeItem(ADMIN_TEST_KEY);
   localStorage.removeItem(ADMIN_MUSIC_KEY);
   for(const [key,entries] of kept)localStorage.setItem(key,entries);
   setRows([]);
   setMessage("Labeled admin tests cleared from this browser.");
   window.dispatchEvent(new Event("yinyang-data-changed"));
 }
 function download(){
   const url=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:"application/json"}));
   const link=document.createElement("a");
   link.href=url;
   link.download="private-local-tests.json";
   link.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section id="admin-local-tests">
   <h2>Local Private Tests</h2>
   <p>
     Activity from admin and private test accounts is test-only. These recent records belong to this browser and never
     enter public rankings, community song ratings or participant Sync. Up to 100 records / 2 MB are retained; older
     test records rotate out. Clearing also deletes headphone measurements, private targets and Personal runs that were
     made with such an account in this browser.
   </p>
   <div className="owner-actions">
     <button type="button" className="yy-button" disabled={!rows.length} onClick={download}>Download test history</button>
     <button type="button" className="yy-button" onClick={clear}>Clear labeled local tests</button>
   </div>
   <p role="status">{message||`${rows.length} local test records`}</p>
   {rows.map(row=><details key={row.id}>
     <summary>{new Date(row.createdAt).toLocaleString()} · {row.kind} · Private test only</summary>
     <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify(row.data,null,2)}</pre>
   </details>)}
 </section>;
}
