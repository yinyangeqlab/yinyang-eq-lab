"use client";
import { lazy, Suspense, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { JukeboxProps } from "./jukebox";
import "./jukebox.css";

const Player = lazy(() => import("./jukebox"));

export function JukeboxIcon() {
  return <svg className="jb-machine" viewBox="0 0 32 32" width="22" height="22" fill="none" aria-hidden="true">
    <path d="M4 28V13a12 12 0 0 1 24 0v15Z" fill="#152137" stroke="currentColor" strokeWidth="1.45"/>
    <path d="M6.5 14v-1a9.5 9.5 0 0 1 19 0v1" stroke="#ffb547" strokeWidth="3.5"/>
    <path d="M6.5 13a9.5 9.5 0 0 1 19 0" stroke="#fff1ab" strokeWidth="1.1"/>
    <path d="M9.8 13a6.2 6.2 0 0 1 12.4 0Z" fill="#67d5f2"/>
    <path d="M12.5 13a3.5 3.5 0 1 1 7 0" fill="#14213c"/>
    <circle cx="16" cy="12" r="1.35" fill="#f95347"/>
    <rect x="3.5" y="14.4" width="25" height="3.8" rx="1.3" fill="#ee5544"/>
    <path d="M10 16.3h12" stroke="#fff5d8" strokeWidth="1.9" strokeDasharray="2 1.25"/>
    <path d="M6.6 19v8m18.8-8v8" stroke="#ffcf69" strokeWidth="3.4"/>
    <path d="M10.5 27v-3.5a5.5 5.5 0 0 1 11 0V27Z" fill="#254d62"/>
    <path d="m11.5 21 6 6m-3-8 6 6m0-4-6 6m3-8-6 6" stroke="#bcedfa" strokeWidth="1.3"/>
    <rect x="2.5" y="27" width="27" height="3.3" rx="1.5" fill="#ee5544" stroke="currentColor" strokeWidth="1"/>
  </svg>;
}

/** The Jukebox in the page or a sheet, without a button to open it. Its code loads only when it is shown. */
export function JukeboxPicker(props: JukeboxProps) {
  return <Suspense fallback={<p className="jb-opening" role="status">Opening Jukebox…</p>}><Player {...props}/></Suspense>;
}

export default function JukeboxButton({disabled, compact, ...props}: JukeboxProps & {disabled?: boolean; compact?: boolean}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open,setOpen] = useState(false);
  function close(){ dialog.current?.close(); setOpen(false); }
  return <>
    <button type="button" className="jb-launch" data-compact={compact || undefined} disabled={disabled} aria-haspopup="dialog" title="Open Jukebox" aria-label="Open Jukebox"
      onClick={()=>setOpen(true)}><JukeboxIcon/><span>Jukebox</span></button>
    {open && createPortal(<dialog className="jb-dialog" aria-label="Jukebox" ref={node=>{
      dialog.current=node;
      if(node && !node.open)node.showModal();
    }} onCancel={close} onClose={()=>setOpen(false)} onDrop={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
      <div className="jb-dialog-bar"><button className="jb-close" type="button" onClick={close} aria-label="Close Jukebox"><X size={20}/></button>
      <p className="jb-preview-note">Preview without EQ{props.onPick ? " · " + (props.action ?? "Use song") + " applies your selection" : ""}</p></div>
      <Suspense fallback={<p role="status">Opening Jukebox…</p>}>
        <Player {...props} onPick={props.onPick && (row=>{close();props.onPick?.(row);})}/>
      </Suspense>
    </dialog>,document.body)}
  </>;
}
