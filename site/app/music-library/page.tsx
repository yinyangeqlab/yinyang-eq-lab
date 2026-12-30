"use client";
import Jukebox, { type JukeboxSound } from "@/components/jukebox";
import { JukeboxIcon } from "@/components/jukebox-button";
import LoadPart from "@/components/load-part";
import { useSongVotes } from "@/components/use-song-votes";

import {isAnalysisNote,isAiMusic,aiMusicNote} from "@/lib/music-display";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { musicCandidates as tracks, type MusicCandidate as Track } from "@/lib/music-catalog";
import { musicCommunityRank, musicReview, unsentSongVotes } from "@/lib/music-preferences";
import { sharingDeclined } from "@/lib/sharing-choice";
import { TUNING_PLAYBACK_EVENT } from "@/lib/tuning-playback-owner";
import { useOwnMusic } from "@/lib/use-own-music";
import { curatedSongPeaks } from "@/lib/curated-song-peaks";
import { eqLoudness } from "@/lib/eq-loudness";
import { ceilingGuard, librarySongGainDb } from "@/lib/play-level";
import { earStage } from "@/lib/ear-setup-audio";
import type { SongPeaks } from "@/lib/song-peaks";
import { replaceEqStage, safeGain, type EqStage } from "@/lib/eq-playback";

import { useSearchParams } from "next/navigation";

import { MessageSquarePlus, SlidersHorizontal } from "lucide-react";
import type { LibraryEq } from "@/lib/music-library-eq";

import { clearOldPersonalCovers } from "@/lib/browser-data";
import { licenseName, RecordingCoverDetails, RecordingCredit } from "@/components/recording-credits";
import "./style.css";

const loadSuggestions = () => import("@/components/song-suggestions");
const loadEqPanel = () => import("@/components/library-eq-panel");

const families = new Map<string, Track[]>();
tracks.forEach(track => {
  const key = track.songFamily || track.url;
  const versions = families.get(key) ?? [];
  versions.push(track);
  families.set(key, versions);
});

function QueryLibraryView({onChange}:{onChange:(value:"jukebox"|"suggestions",arrived:boolean)=>void}) {
  const params = useSearchParams();
  const view = params.get("view"), arrived = useRef(false);
  useEffect(()=>{
    onChange(view === "suggestions" ? "suggestions" : "jukebox",!arrived.current);
    arrived.current=true;
  },[view,onChange]);
  return null;
}

export default function MusicLibraryPage() {
  const voting = useSongVotes();
  const { ready, saving, signedIn, mine: decisions, testOnly: adminTestOnly, failed: votesFailed } = voting;
  const byTrack = voting.byTrack ?? {}, votesLoaded = ready && !votesFailed;
  const [libraryView,setLibraryView] = useState<"jukebox"|"suggestions">("jukebox");
  const [suggestionsOpened,setSuggestionsOpened] = useState(false);
  /** The Jukebox stays while Song Suggestions are shown, with the listener's own songs, volume and place, but only once it has been used. */
  const [jukeboxKept,setJukeboxKept] = useState(false);
  const changeView=useCallback((value:"jukebox"|"suggestions",arrived=false)=>{
    setLibraryView(value);
    if (value !== "suggestions") return;
    setSuggestionsOpened(true);
    setJukeboxKept(!arrived);
    // A hidden player neither goes on nor starts later.
    window.dispatchEvent(new Event(TUNING_PLAYBACK_EVENT));
  },[]);
  const { own, add } = useOwnMusic(), [ownNotice,setOwnNotice] = useState("");
  const addOwn = useCallback(async (...songs:Parameters<typeof add>) => {
    const added = await add(...songs);
    setOwnNotice(added.notice ?? "");
    return added;
  },[add]);
  const [eqOpen, setEqOpen] = useState(false), [eqOpened, setEqOpened] = useState(false);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<"all" | "unrated" | "keep" | "pass" | "review">("all");
  const [reveal,setReveal] = useState<{url:string;turn:number;version?:boolean}>();
  const [eq, setEq] = useState<LibraryEq | null>(null);
  const root = useRef<HTMLElement>(null);
  const [matchLoudness, setMatchLoudness] = useState(true);
  const newCount = tracks.filter(track => !decisions[track.url]).length;
  useEffect(clearOldPersonalCovers, []);
  // Ratings in this browser that the account does not have. They are offered until it has them, and never sent without the press.
  const unsent = votesLoaded && signedIn && !adding && !adminTestOnly && !sharingDeclined()
    ? Object.fromEntries(Object.entries(unsentSongVotes(voting.account)).filter(([url]) => tracks.some(track => track.url === url))) : {};
  const unsentCount = Object.keys(unsent).length;
  async function submitMany(source: Record<string, "keep" | "pass">) { await voting.ask(shared => { if (shared) void runSubmitMany(source); }); }
  async function runSubmitMany(source: Record<string, "keep" | "pass">) {
    setAdding(true); voting.setMessage("");
    let count = 0;
    try {
      for (const [url, choice] of Object.entries(source)) { await voting.save(url, choice, true); count++; }
      voting.setMessage(`Added ${count} of your ratings to the community ranking.`);
    } catch (error) {
      voting.setMessage(`${count} ${count === 1 ? "rating" : "ratings"} added. ${error instanceof Error ? error.message : "The rest could not be saved."}`);
    } finally { setAdding(false); }
  }
  const showTrack=useCallback((track: Track, version = false) => {
    setLibraryView("jukebox");setFilter("all");
    setReveal(old=>({url:track.url,turn:(old?.turn??0)+1,version}));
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
    if(!reveal)return;
    root.current?.querySelector(".jb-song")?.scrollIntoView({block:"center"});
    // The pressed button left with the old song. The same version is in the new song's details.
    if(reveal.version)root.current?.querySelector<HTMLElement>('.library-alternates [aria-pressed="true"]')?.focus({preventScroll:true});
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
    {(libraryView==="jukebox" || jukeboxKept) && <div className="library-jukebox" hidden={libraryView!=="jukebox"}>
    <Jukebox selectedTurn={reveal?.turn} selectedUrl={reveal?.url} songVotes={voting} files={own} addFiles={addOwn}
      playerPanel={<section id="listening-eq" className="library-listening-eq" aria-label="Listening EQ" hidden={!eqOpen}>
        {/* It loads the first time it is opened, then stays, because its EQ keeps playing while it is closed. */}
        {eqOpened && <LoadPart name="Listening EQ" load={loadEqPanel} loading={<p role="status">Loading Listening EQ…</p>} props={{ onChange: setEq }}/>}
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
      playerTools={<button type="button" className="library-eq-button" aria-expanded={eqOpen} aria-controls="listening-eq" onClick={()=>{ setEqOpened(true); setEqOpen(open=>!open); }}><SlidersHorizontal/>Listening EQ <span>{eq?.filters.length ? "On" : eq?.channelMatch ? "Channel match on" : "Off"}</span></button>}
      filterTools={<><select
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
      </select>{ownNotice && <p className="library-own-notice" role="status">{ownNotice}</p>}</>}
        filterSong={filter==="all"?undefined:filterSong}
        output={output}
        onSound={setSound}
      recordingDetails={track=>{
        const group=families.get(track.songFamily || track.url)??[track], place=musicCommunityRank(tracks,byTrack,track.url)?.position;
        return <section className="library-current" key={`details:${track.url}`}>
                <p className="library-music-rank">
                  {place ? `Rank #${place} · ` : ""}
                  {musicReview(byTrack[track.url]).total
                    ? `${byTrack[track.url]?.keep ?? 0} upvotes · ${byTrack[track.url]?.pass ?? 0} downvotes`
                    : "No ratings yet"} · <a className="library-rank-link" href="/shootout?tab=rankings&view=music">Music leaderboard</a>
                </p>
                  {musicReview(byTrack[track.url]).flagged
                    && <p className="library-review-flag">Marked for review · still in random playback</p>}
          {group.length>1
            &&<div className="library-alternates">
              Versions {group.map(version=><button type="button" key={version.url} aria-pressed={version.url===track.url} onClick={()=>showTrack(version,true)}>{version.versionLabel||version.title}</button>)}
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
    {unsentCount > 0
      && <p role="status">
        This browser has {unsentCount} {unsentCount === 1 ? "rating that is" : "ratings that are"} not in the community ranking. <button type="button" disabled={saving !== null} onClick={() => void submitMany(unsent)}>{unsentCount === 1 ? "Add it" : "Add them"}</button>
      </p>}

  </div>}
  <div hidden={libraryView !== "suggestions"}>
    {suggestionsOpened
      && <LoadPart name="Song Suggestions" load={loadSuggestions} loading={<p role="status">Loading suggestions…</p>}
        props={{ testOnly: adminTestOnly, ready: ready && votesLoaded, accountFailed: ready && votesFailed }}/>}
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
  const song=context.createGain(), input=earStage(context,"swap",song).input, output=earStage(context,"polarity",context.destination).input, versions=track?families.get(track.songFamily||track.url)??[track]:[];
  const safety=ceilingGuard(context), ceiling=context.createWaveShaper();
  ceiling.curve=ceilingCurve;ceiling.oversample="4x";
  safety.node.connect(ceiling).connect(output);
  let stage:EqStage|undefined;
  let previous:LibraryEq|null|undefined;
  let peaks:SongPeaks|undefined;
  return {context,input,update(eq:LibraryEq|null,match:boolean,sound:JukeboxSound){
    const filters=eq?.filters??[], rate=context.sampleRate;
    // Changed dynamics move the peaks, so then the level that fits any song is used.
    const recording=(row?:Track)=>({lufs:row?.integrated_lufs,peaks:sound.changed?undefined:row?curatedSongPeaks(row.fileUrl):sound.peaks});
    const processing=!!eq&&(eq.filters.length>0||!!eq.channelMatch), recorded=recording(track);
    const level=10**((librarySongGainDb({
      song:recorded,
      versions:versions.map(recording),
      filters,
      rate,
      safeDb:eq?.preamp??0,
      eqChangeDb:eqLoudness([{preampDb:0,filters}],rate),
      match
    })-(processing?safety.addsDb:0))/20);
    // A listener's own file is measured while it plays, so it gets louder gently.
    if(stage)safeGain(song,level,context.currentTime,true,!track&&peaks!==recorded.peaks?.4:.03);else song.gain.value=level;
    peaks=recorded.peaks;
    if(previous===eq)return;
    stage=replaceEqStage(context,song,processing?safety.node:output,eq?.filters??[],stage,eq?.channelMatch);
    previous=eq;
  }};
}
