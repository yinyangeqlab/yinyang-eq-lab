"use client";
import Jukebox, { type JukeboxSound } from "@/components/jukebox";
import { JukeboxIcon } from "@/components/jukebox-button";
import { useSongVotes } from "@/components/use-song-votes";

import {isAnalysisNote,isAiMusic,aiMusicNote} from "@/lib/music-display";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { musicCandidates as tracks, type MusicCandidate as Track } from "@/lib/music-catalog";
import { rankMusic, musicReview, rememberedMusicChoices } from "@/lib/music-preferences";
import { curatedSongPeaks } from "@/lib/curated-song-peaks";
import { eqLoudness } from "@/lib/eq-loudness";
import { ceilingGuard, librarySongGainDb } from "@/lib/play-level";
import type { SongPeaks } from "@/lib/song-peaks";
import { replaceEqStage, safeGain, type EqStage } from "@/lib/eq-playback";

import { useSearchParams } from "next/navigation";

import { MessageSquarePlus, SlidersHorizontal } from "lucide-react";
import LibraryEqPanel from "@/components/library-eq-panel";
import type { LibraryEq } from "@/lib/music-library-eq";

import { clearOldPersonalCovers } from "@/lib/browser-data";
import { licenseName, RecordingCoverDetails, RecordingCredit } from "@/components/recording-credits";
import "./style.css";

const SongSuggestions = lazy(() => import("@/components/song-suggestions"));

const families = new Map<string, Track[]>();
tracks.forEach(track => {
  const key = track.songFamily || track.url;
  const versions = families.get(key) ?? [];
  versions.push(track);
  families.set(key, versions);
});

function QueryLibraryView({onChange}:{onChange:(value:"jukebox"|"suggestions")=>void}) {
  const params = useSearchParams();
  const view = params.get("view");
  useEffect(()=>onChange(view === "suggestions" ? "suggestions" : "jukebox"),[view,onChange]);
  return null;
}

export default function MusicLibraryPage() {
  const voting = useSongVotes();
  const { ready, saving, signedIn, mine: decisions, testOnly: adminTestOnly, failed: votesFailed } = voting;
  const byTrack = voting.byTrack ?? {}, votesLoaded = ready && !votesFailed;
  const [libraryView,setLibraryView] = useState<"jukebox"|"suggestions">("jukebox");
  const [suggestionsOpened,setSuggestionsOpened] = useState(false);
  const changeView=useCallback((value:"jukebox"|"suggestions")=>{
    setLibraryView(value);
    if (value === "suggestions") setSuggestionsOpened(true);
  },[]);
  const [eqOpen, setEqOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [filter, setFilter] = useState<"all" | "unrated" | "keep" | "pass" | "review">("all");
  const [reveal,setReveal] = useState<{url:string;turn:number}>();
  const [eq, setEq] = useState<LibraryEq | null>(null);
  const root = useRef<HTMLElement>(null);
  const [matchLoudness, setMatchLoudness] = useState(true);
  const ranked = rankMusic(tracks.filter(t => (byTrack[t.url]?.keep ?? 0) + (byTrack[t.url]?.pass ?? 0) > 0), byTrack);
  const groupRank = (track: Track) => { const index = ranked.findIndex(t => t.url === track.url); return index < 0 ? null : index + 1; };
  const newCount = tracks.filter(track => !decisions[track.url]).length;
  useEffect(clearOldPersonalCovers, []);
  // Ratings kept in this browser before the listener shared, offered once while their account has none.
  const legacy = votesLoaded && signedIn && !submitted && !adminTestOnly && !Object.keys(decisions).length
    ? Object.fromEntries(Object.entries(rememberedMusicChoices()).filter(([url]) => tracks.some(track => track.url === url))) : {};
  async function submitMany(source: Record<string, "keep" | "pass">) { await voting.ask(shared => { if (shared) void runSubmitMany(source); }); }
  async function runSubmitMany(source: Record<string, "keep" | "pass">) {
    setSubmitted(true); voting.setMessage("");
    let count = 0;
    try {
      for (const [url, choice] of Object.entries(source)) { await voting.save(url, choice, true); count++; }
      voting.setMessage(`Added ${count} of your ratings to the community ranking.`);
    } catch (error) {
      voting.setMessage(`${count} ratings added. ${error instanceof Error ? error.message : "The rest could not be saved."}`);
    }
  }
  const showTrack=useCallback((track: Track) => {
    setLibraryView("jukebox");setFilter("all");
    setReveal(old=>({url:track.url,turn:(old?.turn??0)+1}));
  }, []);
  useEffect(() => {
    function openLinkedTrack(){
      const match = /^#candidate-(\d+)$/.exec(window.location.hash);
      const index = match ? Number(match[1]) - 1 : -1;
      if (Number.isInteger(index) && index >= 0 && index < tracks.length) showTrack(tracks[index]);
    }
    openLinkedTrack();
    window.addEventListener("hashchange",openLinkedTrack);
    return ()=>window.removeEventListener("hashchange",openLinkedTrack);
  }, [showTrack]);
  useEffect(() => {
    if(reveal)root.current?.querySelector(".jb-song")?.scrollIntoView({block:"center"});
  }, [reveal]);
  const filterSong=useCallback(
    (track:Track)=>filter==="review"
      ?musicReview(voting.byTrack?.[track.url]).flagged
      :filter==="unrated"?!decisions[track.url]:decisions[track.url]===filter,
    [filter,voting.byTrack,decisions]
  );
  const [sound,setSound]=useState<JukeboxSound>({changed:false});
  const graph=useRef<ReturnType<typeof createOutput>|null>(null);
  useEffect(()=>{
    if(graph.current?.context.state!=="closed")graph.current?.update(eq,matchLoudness,sound);
  },[eq,matchLoudness,sound]);
  function output(context:AudioContext,track?:Track){
    graph.current=createOutput(context,track);
    graph.current.update(eq,matchLoudness,sound);
    return graph.current.input;
  }
  return <main className="library-page" ref={root}><Suspense fallback={null}><QueryLibraryView onChange={changeView}/></Suspense>

    {adminTestOnly
      &&<p className="admin-test-notice" role="status">
        Private Test Mode · song ratings are saved only in this browser and never affect community rankings.
      </p>}
      <section className="library-hero"><h1>Music Library</h1></section>
    <nav className="library-view-tabs" aria-label="Music Library sections">
      <button type="button" aria-pressed={libraryView==="jukebox"} onClick={()=>changeView("jukebox")}><JukeboxIcon/>Jukebox</button>
      <button type="button" aria-pressed={libraryView === "suggestions"} onClick={()=>changeView("suggestions")}><MessageSquarePlus size={16} aria-hidden="true"/>Song Suggestions</button>
    </nav>
    {libraryView==="jukebox" && <>
    <Jukebox key={reveal?.turn} selectedUrl={reveal?.url} songVotes={voting}
      playerPanel={<section id="listening-eq" className="library-listening-eq" aria-label="Listening EQ" hidden={!eqOpen}>
        <LibraryEqPanel onChange={setEq}/>
        <div className="library-loudness">
          <label>
            <input
              type="checkbox"
              checked={matchLoudness}
              onChange={event => setMatchLoudness(event.target.checked)}
            /> Match recording loudness
          </label>
          <small>
            Songs play at about the same level, as far as their peaks allow. Turn it off to play each one as loud as it
            can go. Downloads stay unchanged.
          </small>
        </div>
      </section>}
      playerTools={<button type="button" className="library-eq-button" aria-expanded={eqOpen} aria-controls="listening-eq" onClick={()=>setEqOpen(open=>!open)}><SlidersHorizontal/>Listening EQ <span>{eq?.filters.length ? "On" : eq?.channelMatch ? "Channel match on" : "Off"}</span></button>}
      filterTools={<select
        className="jb-filter"
        aria-label="Filter recordings"
        value={filter}
        onChange={event => { setFilter(event.target.value as typeof filter); }}
      >
        <option value="unrated">Unrated ({newCount})</option>
        <option value="all">All recordings</option>
        <option value="keep">Upvoted only</option>
        <option value="pass">Downvoted only</option>
        <option value="review">Flagged for review</option>
      </select>}
        filterSong={filter==="all"?undefined:filterSong}
        output={output}
        onSound={setSound}
      recordingDetails={track=>{
        const group=families.get(track.songFamily || track.url)??[track];
        return <section className="library-current" key={`details:${track.url}`}>
                <p className="library-music-rank">
                  {groupRank(track) ? `Rank #${groupRank(track)} · ` : ""}
                  {musicReview(byTrack[track.url]).total
                    ? `${byTrack[track.url]?.keep ?? 0} upvotes · ${byTrack[track.url]?.pass ?? 0} downvotes`
                    : "No ratings yet"} · <a href="/shootout?tab=rankings&view=music">Music leaderboard</a>
                </p>
                  {musicReview(byTrack[track.url]).flagged
                    && <p className="library-review-flag">Marked for review · still in random playback</p>}
          {group.length>1
            &&<div className="library-alternates">
              Versions {group.map(version=><button type="button" key={version.url} aria-pressed={version.url===track.url} onClick={()=>showTrack(version)}>{version.versionLabel||version.title}</button>)}
            </div>}
                <div className="library-recording-footer">
                  <details className="library-recording-details">
                    <summary>Details &amp; credits</summary>
                    {isAiMusic(track.url) && <p><strong>AI</strong> · {aiMusicNote}</p>}
                    <div className="library-track-meta">
                      <span>{track.lra === undefined ? "LRA not measured" : `${track.lra.toFixed(1)} LU LRA`}</span>
                      {track.crest_db !== undefined && <span>Peak-to-mean {track.crest_db.toFixed(1)} dB</span>}
                      {track.bitrate_kbps !== undefined
                        && <span>{track.bitrate_kbps} kbps {track.filename?.split(".").pop()?.toUpperCase() || "audio"}</span>}
                      {track.playerId && !track.fileUrl
                        ? <span>Bandcamp stream · EQ unavailable</span>
                        : <span>
                          Stereo
                          {track.localOnly ? ` · ${track.filename?.split(".").pop()?.toUpperCase()}` : ""}
                          {track.playerId
                            ? ` · ${track.filename?.endsWith(".flac") ? "FLAC" : track.filename?.endsWith(".m4a") ? "AAC" : "MP3"} · EQ ready`
                            : ""}
                        </span>}
                    </div>
                    {track.focus && !isAnalysisNote(track.focus)
                      && <p className="library-focus"><strong>Listen for</strong> {track.focus}</p>}
                <p className="beginner-note">
                  LRA describes the variation in loudness across the recording. Peak-to-mean compares peaks with the average level.
                </p>
                <RecordingCredit track={track}/><RecordingCoverDetails track={track}/></details>
                  <div className="library-source-links">
                    <a href={track.sourceUrl || track.url} target="_blank" rel="noreferrer">Source</a>
                    {track.permissionOnly ? <span>Used with permission · All rights reserved</span>
                      : <a href={track.license} target="_blank" rel="noreferrer">{licenseName(track.license)}</a>}
                  </div>
                </div>
        </section>;
      }}/>
    {Object.keys(legacy).length > 0
      && <p role="status">
        This browser has {Object.keys(legacy).length} ratings that are not in the community ranking. <button type="button" disabled={saving !== null} onClick={() => void submitMany(legacy)}>Add them</button>
      </p>}

  </>}
  <div hidden={libraryView !== "suggestions"}>
    {suggestionsOpened
      && <Suspense fallback={<p role="status">Loading suggestions…</p>}>
        <SongSuggestions testOnly={adminTestOnly} ready={ready && votesLoaded} />
      </Suspense>}
  </div>
  {voting.dialog}
  </main>;
}


// Keep a single audio element, waveform, passage and queue. The library alone
// inserts the level and protected EQ stage after Jukebox dynamics.
const ceilingCurve = new Float32Array(65537);
for (let index = 0; index < ceilingCurve.length; index++) {
  const input = index / (ceilingCurve.length - 1) * 2 - 1;
  const magnitude = Math.abs(input);
  ceilingCurve[index] = Math.sign(input) * (magnitude <= .94 ? magnitude : .94 + .04 * Math.tanh((magnitude - .94) / .04));
}

function createOutput(context:AudioContext,track?:Track) {
  const input=context.createGain(), versions=track?families.get(track.songFamily||track.url)??[track]:[];
  const safety=ceilingGuard(context), ceiling=context.createWaveShaper();
  ceiling.curve=ceilingCurve;ceiling.oversample="4x";
  safety.node.connect(ceiling).connect(context.destination);
  let stage:EqStage|undefined;
  let previous:LibraryEq|null|undefined;
  let peaks:SongPeaks|undefined;
  return {context,input,update(eq:LibraryEq|null,match:boolean,sound:JukeboxSound){
    const filters=eq?.filters??[], rate=context.sampleRate;
    // Changed dynamics move the peaks, so then the level that fits any song is used.
    const recording=(row?:Track)=>({lufs:row?.integrated_lufs,peaks:sound.changed?undefined:row?curatedSongPeaks(row.fileUrl):sound.peaks});
    const processing=!!eq&&(eq.filters.length>0||!!eq.channelMatch), song=recording(track);
    const level=10**((librarySongGainDb({
      song,
      versions:versions.map(recording),
      filters,
      rate,
      safeDb:eq?.preamp??0,
      eqChangeDb:eqLoudness([{preampDb:0,filters}],rate),
      match
    })-(processing?safety.addsDb:0))/20);
    // A listener's own file is measured while it plays, so it gets louder gently.
    if(stage)safeGain(input,level,context.currentTime,true,!track&&peaks!==song.peaks?.4:.03);else input.gain.value=level;
    peaks=song.peaks;
    if(previous===eq)return;
    stage=replaceEqStage(context,input,processing?safety.node:context.destination,eq?.filters??[],stage,eq?.channelMatch);
    previous=eq;
  }};
}
