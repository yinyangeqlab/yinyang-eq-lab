"use client";
import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import { notifySharingChoicesChanged } from "@/lib/browser-data";
import { saveError } from "@/lib/request-error";

export function ListenerName() {
  const [name,setName] = useState("");
  useEffect(() => {
    let live = true, turn = 0;
    async function refresh() {
      const current = ++turn;
      try {
        const response = await fetch("/api/my-data?view=name",{cache:"no-store"});
        const data = response.ok ? await response.json() as {publicUsername?:string; nickname?:string} : {};
        if (live && current===turn) setName(data.publicUsername ? "@"+data.publicUsername : data.nickname || "");
      } catch { if (live && current===turn) setName(""); }
    }
    void refresh();
    window.addEventListener("yinyang-data-changed",refresh);
    window.addEventListener("focus",refresh);
    return () => {
      live=false;
      window.removeEventListener("focus",refresh);
      window.removeEventListener("yinyang-data-changed",refresh);
    };
  },[]);
  return name ? <a className="yy-listener-name" href="/my-data#data-choices" title="Edit name in My Data"><UserRound size={16}/><span>{name}</span></a> : null;
}

export function PublicNameEditor({initial}:{initial:string}) {
  const [name,setName]=useState(initial), [saved,setSaved]=useState(initial);
  const [busy,setBusy]=useState(false), [message,setMessage]=useState("");
  const [loaded,setLoaded]=useState(initial);
  // Another tab or browser changed the name. Text that is not saved yet stays in the field.
  if (initial!==loaded) {
    setLoaded(initial);
    if (initial!==saved) { setSaved(initial); setMessage(""); if (name===saved) setName(initial); }
  }
  async function save(){
    if (busy || name.trim()===saved) return;
    setBusy(true);setMessage("");
    try {
      const response=await fetch("/api/my-data",{method:"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"public-username",publicUsername:name.trim(),publicNameAcknowledged:true})});
      if(!response.ok)throw Error((await response.json() as {error?:string}).error||"Could not save username.");
      setSaved(name.trim());setName(name.trim());setMessage(name.trim()?"Username saved.":"Public name removed.");
      notifySharingChoicesChanged(true);
    }catch(e){setMessage(saveError(e,"Could not save username.","your username"));}
    finally{setBusy(false);}
  }
  return <form className="yy-public-name" onSubmit={event=>{event.preventDefault();void save();}}>
    <label htmlFor="listener-public-name">Public username</label>
    <div><input id="listener-public-name" value={name} onChange={e=>setName(e.target.value)} maxLength={24} autoComplete="off" disabled={busy} placeholder="Optional" aria-describedby="listener-public-help"/>
    <button disabled={busy||name.trim()===saved}>{busy?"Saving…":!name.trim()&&saved?"Remove name":"Save name"}</button></div>
    <p id="listener-public-help">Use 3–24 letters, numbers, hyphens or underscores. Changes apply to your public targets and ranked challenges across linked devices. Clear the field to remove target credits and anonymize scores.</p>
    {message&&<p role="status">{message}</p>}
  </form>;
}
