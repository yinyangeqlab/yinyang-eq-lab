"use client";
import { useEffect, useState } from "react";
import { ADMIN_TEST_KEY, ADMIN_MUSIC_KEY, readAdminTests, type AdminTestRecord } from "@/lib/admin-test-store";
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
   localStorage.removeItem(ADMIN_TEST_KEY);
   localStorage.removeItem(ADMIN_MUSIC_KEY);
   try{
     const trials=JSON.parse(localStorage.getItem("target-lab-trials")||"[]");
     if(Array.isArray(trials))localStorage.setItem("target-lab-trials",JSON.stringify(trials.filter(row=>row.adminTestOnly!==true)));
   }catch{}
   for(const key of [
     "target-lab-personal-shootouts-v1",
     "target-lab-private-targets",
     "target-lab-measurements"
   ]){
     try{
       const entries=JSON.parse(localStorage.getItem(key)||"[]");
       if(Array.isArray(entries))localStorage.setItem(key,JSON.stringify(entries.filter(row=>row.adminTestOnly!==true)));
     }catch{}
   }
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
     test records rotate out.
   </p>
   <div className="owner-actions">
     <button type="button" disabled={!rows.length} onClick={download}>Download test history</button>
     <button type="button" onClick={clear}>Clear labeled local tests</button>
   </div>
   <p role="status">{message||`${rows.length} local test records`}</p>
   {rows.map(row=><details key={row.id}>
     <summary>{new Date(row.createdAt).toLocaleString()} · {row.kind} · Private test only</summary>
     <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify(row.data,null,2)}</pre>
   </details>)}
 </section>;
}
