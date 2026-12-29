"use client";
import { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Shuffle } from "lucide-react";
import { Button, Sheet } from "@/components/kit";
import LoadPart from "@/components/load-part";
import { Cover } from "@/components/music-cover";
import { musicDisplayTitle } from "@/lib/music-display";
import type { JukeboxProps } from "./jukebox";
import "./jukebox.css";

const loadJukebox = () => import("./jukebox");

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
  return <LoadPart name="The Jukebox" load={loadJukebox} loading={<p className="jb-opening" role="status">Opening Jukebox…</p>} props={props}/>;
}

/** Random beside the Jukebox's search. The Jukebox shows its own; a page that chooses the song its own way passes one as filterTools. */
export function RandomSongButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className="jb-word" title="Choose a random song" aria-label="Random song" onClick={onClick}><Shuffle aria-hidden="true"/>Random</button>;
}

type Choice = Parameters<NonNullable<JukeboxProps["onPick"]>>[0];

/** Closing an untouched picker is silent. A new preview is never applied or discarded by accident. */
export function useMusicChoice(onClose: () => void, pick?: JukeboxProps["onPick"]) {
  const pending = useRef<{ song: Choice; pause: () => void } | null>(null);
  const remember = useCallback<NonNullable<JukeboxProps["pendingChoice"]>>(preview => { pending.current = preview; }, []);
  const [question, ask] = useState<Choice | null>(null);
  const dismiss = () => {
    if (!pending.current || !pick) return onClose();
    pending.current.pause();
    ask(pending.current.song);
  };
  const confirm = question && <Sheet open title="Use this song?" onClose={() => ask(null)} actions={<>
    <Button onClick={() => { ask(null); onClose(); }}>Discard preview</Button>
    <Button weight="primary" onClick={() => { ask(null); pick?.(question); }}>Use song</Button>
  </>}>
    <p className="jb-confirm">{musicDisplayTitle(question.title, question.url)} · {question.artist}</p>
    <Button weight="quiet" onClick={() => ask(null)}>Keep browsing</Button>
  </Sheet>;
  return { pending: remember, dismiss, confirm };
}

/** The site's one Music sheet: the Jukebox under the same title and close button wherever a page opens it. */
export function MusicSheet({ open, onClose, note, ...props }: JukeboxProps & { open: boolean; onClose: () => void; note?: string }) {
  if (!open) return null;
  return <OpenMusicSheet {...props} note={note} onClose={onClose}/>;
}

function OpenMusicSheet({ onClose, note, ...props }: JukeboxProps & { onClose: () => void; note?: string }) {
  const pick = props.onPick && ((row: Choice) => { onClose(); props.onPick?.(row); });
  const choice = useMusicChoice(onClose, pick);
  // Rendered at the end of the page, so no page's own styles reach it. Drops and keys stay with the sheet.
  return createPortal(<div className="jb-sheet" onDrop={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
    <Sheet wide open onClose={choice.dismiss} title="Music">
      {note && <p className="jb-sheet-note">{note}</p>}
      <JukeboxPicker compact heading="" {...props} onPick={pick} pendingChoice={choice.pending}/>
    </Sheet>
    {choice.confirm}
  </div>, document.body);
}

type LaunchSong = { title: string; artist: string; url?: string; file?: File };

/** Opens the Music sheet. With "song" the button shows the chosen song and its cover. */
export default function JukeboxButton({ disabled, compact, song, ...props }: JukeboxProps & { disabled?: boolean; compact?: boolean; song?: LaunchSong | null }) {
  const [open, setOpen] = useState(false);
  const title = song && musicDisplayTitle(song.title, song.url);
  return <>
    <button type="button" className="jb-launch" data-compact={compact || undefined} data-song={song !== undefined || undefined} disabled={disabled} aria-haspopup="dialog"
      title={song === undefined ? "Open Jukebox" : "Choose music"} aria-label={song === undefined ? "Open Jukebox" : title ? `Change music. Now: ${title}` : "Choose music"} onClick={() => setOpen(true)}>
      {song === undefined ? <><JukeboxIcon/><span>Jukebox</span></>
        : <>{song ? <Cover row={{ ...song, own: !!song.file }} size={40}/> : <JukeboxIcon/>}<span className="jb-launch-copy"><strong>{title ?? "Choose music"}</strong>{song?.artist && <small>{song.artist}</small>}</span><ChevronDown aria-hidden="true"/></>}
    </button>
    <MusicSheet {...props} open={open} onClose={() => setOpen(false)}/>
  </>;
}
