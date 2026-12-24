"use client";
import { useEffect,useState } from "react";
import ProfileEntry from "@/components/profile-entry";
import AccountPageHeading from "@/components/account-page-heading";
import type { ProfilePayload } from "@/lib/yinyangeq-records";
type Entry=ProfilePayload&{id:string;files:(ProfilePayload["files"][number]&{url:string})[]};
export default function Page(){
  const [retry,setRetry]=useState(0);
  const [page,setPage]=useState(1),[data,setData]=useState<{entries:Entry[];hasMore:boolean}|null>(null),[error,setError]=useState("");
  useEffect(
    ()=>{
      let active=true;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Bootstrap external browser/server state and expose loading or reset feedback before asynchronous completion.
      setData(null);
      setError("");
      fetch(`/api/public-profiles/yinyangeq?page=${page}`,{cache:"no-store"}).then(async response=>{
        const result=await response.json() as {entries:Entry[];hasMore:boolean;error?:string};
        if(!response.ok)throw Error(result.error);
        if(active)setData(result);
      })
        .catch(cause=>{if(active)setError(cause.message);});
      return()=>{active=false;};
    },
    [page,retry]
  );
  return <main className="profile-page alpha-account">
    <AccountPageHeading eyebrow="Public listening journal" title="YinYangEQ" backHref="/" backLabel="Welcome">
      <p>
        Tests, listening notes and gear the account owner chose to publish. Personal results describe one listener’s
        preferences; publishing an entry does not add another ranking vote.
      </p>
    </AccountPageHeading>
    {error&&<div role="alert"><p>{error}</p><button type="button" onClick={()=>setRetry(value=>value+1)}>Try again</button></div>}
    {data
      ?data.entries.length?data.entries.map(entry=><ProfileEntry key={entry.id} entry={entry}/>):<p>No published activity on this page.</p>
      :!error&&<p role="status">Loading published activity…</p>}
    <div className="profile-actions">
      <button disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button>
      {data?.hasMore&&<button onClick={()=>setPage(page+1)}>Next</button>}
    </div>
  </main>;
}
