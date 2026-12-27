"use client";
import { useEffect, useRef, useState } from "react";
import { saveAdminTestRecord } from "@/lib/admin-test-store";
import "./song-suggestions.css";
type Suggestion = { id: string; title: string; artist: string; album: string; recordingId: string; note: string };
export default function SongSuggestions({testOnly, ready = true, accountFailed = false, heading: Heading = "h2"}: {
  testOnly: boolean; ready?: boolean; accountFailed?: boolean; heading?: "h1" | "h2";
}) {
  const [retry,setRetry]=useState(0),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState("");
  const [suggestions,setSuggestions] = useState<Suggestion[]>([]);
  const [songTitle,setSongTitle] = useState("");
  const [songArtist,setSongArtist] = useState("");
  const [songAlbum,setSongAlbum] = useState("");
  const [songRecordingId,setSongRecordingId] = useState("");
  const [songNote,setSongNote] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  /** The list was read again after a suggestion, so a first answer that is still on its way is older. */
  const refreshed = useRef(false);
  async function refresh() {
    const response = await fetch("/api/suggestions",{cache:"no-store"});
    if (!response.ok) throw new Error("Could not load song suggestions. Please try again.");
    setSuggestions(await response.json());
    refreshed.current = true; setLoadError(""); setLoading(false);
  }
  useEffect(
    ()=>{
      let active=true;
      fetch("/api/suggestions",{cache:"no-store"}).then(async response=>{
        if(!response.ok)throw new Error("Could not load song suggestions. Please try again.");
        const rows=await response.json() as Suggestion[];
        if(active&&!refreshed.current){setSuggestions(rows);setLoading(false);}
      })
        .catch(error=>{
          if(active&&!refreshed.current){setLoadError(error instanceof Error?error.message:"Could not load song suggestions.");setLoading(false);}
        });
      return()=>{active=false;};
    },
    [retry]
  );
  async function suggest(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMessage("");
    try {
      if(testOnly){
        saveAdminTestRecord("suggestion",{title:songTitle,artist:songArtist,album:songAlbum,recordingId:songRecordingId,note:songNote});
        setMessage("Private test suggestion saved only in this browser; the community queue is unchanged.");
        return;
      }
      const r = await fetch("/api/suggestions",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: songTitle, artist: songArtist, album: songAlbum, recordingId: songRecordingId, note: songNote })
        }
      );
      const result = await r.json().catch(() => ({})) as { error?: string }; if (!r.ok) throw new Error(result.error ?? "Could not add suggestion.");
      setSongTitle("");
        setSongArtist("");
        setSongAlbum("");
        setSongRecordingId("");
        setSongNote("");
        const listed = await refresh().then(() => true, () => false);
        setMessage(listed ? "Song suggestion added." : "Song suggestion added. The list could not be updated.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not add suggestion."); }
    finally { setBusy(false); }
  }
  return <section className="song-suggestions" aria-label="Song Suggestions">
  <div className="heading-row">
    <div>
      <Heading className="song-suggestions-title">Song Suggestions</Heading>
      <p>
        Suggest music for comparing sound settings. Suggestions appear below for the owner to review. They do not
        automatically enter the listening pool or target rankings. No audio is uploaded.
      </p>
    </div>
  </div>
  <div className="upload-layout">
    <form className="upload-form" onSubmit={e => void suggest(e)}>
      <label>
        Song title
        <input required maxLength={120} value={songTitle} onChange={e => setSongTitle(e.target.value)} placeholder="Song title" />
      </label>
      <label>
        Artist
        <input required maxLength={120} value={songArtist} onChange={e => setSongArtist(e.target.value)} placeholder="Artist" />
      </label>
      <label>
        Album <span>optional</span>
        <input maxLength={120} value={songAlbum} onChange={e => setSongAlbum(e.target.value)} placeholder="Album" />
      </label>
      <label>
        Recording ID / ISRC <span>optional</span>
        <input maxLength={80} value={songRecordingId} onChange={e => setSongRecordingId(e.target.value)} placeholder="ID or ISRC" />
      </label>
      <label>
        What should listeners notice? <span>optional</span>
        <textarea
          maxLength={240}
          value={songNote}
          onChange={e => setSongNote(e.target.value)}
          placeholder="Bass texture, vocals, cymbals…"
        />
      </label>
      <button className="primary" disabled={busy || !ready}>{busy ? "Sending suggestion…" : "Suggest song"}</button>
      {accountFailed && <p role="status">Your account could not be checked. Reload the page to suggest a song.</p>}
      {message && <p className="song-suggestion-message" role="status">{message}</p>}
    </form>
    <div className="format-card">
      <span className="mini-label">LISTENING IDEAS</span>
      <h2>Try a Familiar Track.</h2>
      <p>
        Use music you know well and listen at a comfortable, consistent volume. To try audio from your device, press
        Add your music in the Jukebox. This suggestion form sends song information, not an audio file.
      </p>
    </div>
  </div>
  <div className="suggestions-list">
    {loading
      ? <p role="status">Loading suggestions…</p>
      : loadError
        ? <p role="alert">
          {loadError} <button type="button" onClick={()=>{setLoading(true);setLoadError("");setRetry(value=>value+1);}}>Try again</button>
        </p>
        : suggestions.length
          ? suggestions.map(item => <article className="suggestion" key={item.id}>
            <strong>{item.title}</strong>
            <span>{item.artist}</span>
            {item.note && <p>{item.note}</p>}
          </article>)
          : <p className="footnote">No suggestions yet. Add the first one.</p>}
  </div>
</section>;
}
