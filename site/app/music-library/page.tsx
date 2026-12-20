"use client";
import Jukebox from "@/components/jukebox";
import { JukeboxIcon } from "@/components/jukebox-button";
import { useConsentPrompt } from "@/components/use-consent-prompt";
import { adminMusicChoices, saveAdminMusicChoice } from "@/lib/admin-test-store";

import {musicDisplayTitle,isAnalysisNote,isAiMusic,aiMusicNote} from "@/lib/music-display";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { musicCandidates as tracks, type MusicCandidate as Track } from "@/lib/music-catalog";
import { rankMusic, musicReview, playbackGain, playbackTarget, type MusicCounts } from "@/lib/music-preferences";
import { replaceEqStage, safeGain, type EqStage } from "@/lib/eq-playback";
import SongSuggestions from "@/components/song-suggestions";
import { useSearchParams } from "next/navigation";

import { MessageSquarePlus, ThumbsDown, ThumbsUp } from "lucide-react";
import LibraryEqPanel from "@/components/library-eq-panel";
import type { LibraryEq } from "@/lib/music-library-eq";

import { PersonalCoverFolder, RecordingCoverDetails } from "./personal-covers";
import "./style.css";

type MusicSnapshot = { testOnly?:boolean; byTrack?: MusicCounts; signedIn: boolean; totals: { keep: number; pass: number }; mine: Record<string, "keep" | "pass">; error?: string };

  const families = new Map<string, Track[]>();
  tracks.forEach(track => { const key = track.songFamily || track.url; const versions = families.get(key) ?? []; versions.push(track); families.set(key, versions); });

function licenseName(url: string) {
  if (url.includes("publicdomain/zero")) return "CC0 1.0";
  if (url.includes("publicdomain/mark")) return "Public Domain Mark 1.0";
  if (url.includes("by-sa/3.0/us")) return "CC BY-SA 3.0 US";
  if (url.includes("by-sa/2.0/fr")) return "CC BY-SA 2.0 France";
  if (url.includes("by-nc-sa/3.0/us")) return "CC BY-NC-SA 3.0 US";
  if (url.includes("by-nc-sa/4.0")) return "CC BY-NC-SA 4.0";
  if (url.includes("by-sa")) return "CC BY-SA 3.0";
  if (url.includes("by/3.0")) return "CC BY 3.0";
  return "CC BY 4.0";
}

function QueryLibraryView({onChange}:{onChange:(value:"jukebox"|"suggestions")=>void}) {
  const params = useSearchParams();
  const view = params.get("view");
  useEffect(()=>onChange(view === "suggestions" ? "suggestions" : "jukebox"),[view,onChange]);
  return null;
}

export default function MusicLibraryPage() {
  const consent = useConsentPrompt("Browsing the library needs no agreement. Rating a song is saved with your account choices, so we ask once, here.");
  const [libraryView,setLibraryView] = useState<"jukebox"|"suggestions">("jukebox");
  const [suggestionsOpened,setSuggestionsOpened] = useState(false);
  const changeView=useCallback((value:"jukebox"|"suggestions")=>{
    setLibraryView(value);
    if (value === "suggestions") setSuggestionsOpened(true);
  },[]);
  const [decisions, setDecisions] = useState<Record<string, "keep" | "pass">>({});
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [byTrack, setByTrack] = useState<MusicCounts>({});
  const [totals, setTotals] = useState({ keep: 0, pass: 0 });
  const [saving, setSaving] = useState<string | null>(null);
  const [voteMessage, setVoteMessage] = useState("");
  const [adminTestOnly,setAdminTestOnly]=useState(false);
  const [votesLoaded, setVotesLoaded] = useState(false);
  const [legacy, setLegacy] = useState<Record<string, "keep" | "pass"> | null>(null);
  const [filter, setFilter] = useState<"all" | "unrated" | "keep" | "pass" | "review">("all");
  const [reveal,setReveal] = useState<{url:string;turn:number}>();
  const [eq, setEq] = useState<LibraryEq | null>(null);
  const root = useRef<HTMLElement>(null);
  const [matchLoudness, setMatchLoudness] = useState(true);
  const ranked = rankMusic(tracks.filter(t => (byTrack[t.url]?.keep ?? 0) + (byTrack[t.url]?.pass ?? 0) > 0), byTrack);
  const groupRank = (track: Track) => { const index = ranked.findIndex(t => t.url === track.url); return index < 0 ? null : index + 1; };
  const newCount = tracks.filter(track => !decisions[track.url]).length;
  useEffect(() => {
    let cancelled = false;
    async function loadVotes() {
      try {
        const response = await fetch("/api/music-votes", { cache: "no-store" });
        const result = await response.json() as MusicSnapshot;
        if (!response.ok) throw new Error(result.error || "Could not load music votes.");
        if (cancelled) return;
        setVotesLoaded(true);
        setSignedIn(result.signedIn === true);
        setTotals(result.totals);
        setByTrack(result.byTrack ?? {});
        setAdminTestOnly(result.testOnly===true);
    setDecisions(result.testOnly?adminMusicChoices():result.mine);
        let saved: unknown = null;
        try { saved = JSON.parse(localStorage.getItem("target-lab-music-shortlist-v1") || "{}"); } catch { /* Account votes remain available when the optional browser cache is blocked. */ }
        if (result.signedIn && saved && typeof saved === "object" && !Array.isArray(saved)) {
          const valid = Object.fromEntries(Object.entries(saved).filter(([id, value]) => tracks.some(track => track.url === id) && (value === "keep" || value === "pass"))) as Record<string, "keep" | "pass">;
          if (Object.keys(valid).length && !Object.keys(result.mine).length) setLegacy(valid);
        }
      } catch (error) {
        if (!cancelled) setVoteMessage(error instanceof Error ? error.message : "Could not load music votes.");
      } finally { if (!cancelled) setReady(true); }
    }
    void loadVotes();
    return () => { cancelled = true; };
  }, []);
  async function saveVote(trackUrl: string, choice: "keep" | "pass" | null) {
    if(adminTestOnly){setDecisions(saveAdminMusicChoice(trackUrl,choice));setVoteMessage("Private test rating saved locally. Community rankings are unchanged.");return;}
    const response = await fetch("/api/music-votes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trackUrl, choice }), cache: "no-store" });
    const result = await response.json() as MusicSnapshot;
    if (!response.ok) throw new Error(result.error || "Could not save music vote.");
    setDecisions(result.mine);
    setTotals(result.totals);
        setByTrack(result.byTrack ?? {});
    try { localStorage.setItem("target-lab-music-shortlist-v1", JSON.stringify(result.mine)); } catch { /* The server already saved the vote; a cache failure must not invite a retry. */ }
  }
  async function decide(track: Track, value: "keep" | "pass") { await consent.ask(() => void runDecide(track, value)); }
  async function runDecide(track: Track, value: "keep" | "pass") {
    if (!signedIn) { setVoteMessage("Sign in to submit a recording rating. Use the site access or browser-linking page; your music is not uploaded."); return; }
    setSaving(track.url); setVoteMessage("");
    try { await saveVote(track.url, decisions[track.url] === value ? null : value); }
    catch (error) { setVoteMessage(error instanceof Error ? error.message : "Could not save music vote."); }
    finally { setSaving(null); }
  }
  async function submitMany(source: Record<string, "keep" | "pass">) { await consent.ask(() => void runSubmitMany(source)); }
  async function runSubmitMany(source: Record<string, "keep" | "pass">) {
    if (!signedIn) { setVoteMessage("Sign in to submit music votes."); return; }
    setSaving("import"); setVoteMessage("");
    let count = 0;
    try {
      for (const [trackUrl, choice] of Object.entries(source)) { await saveVote(trackUrl, choice); count++; }
      setLegacy(null);
      setVoteMessage(adminTestOnly?`${count} private test choices saved locally; community ranks unchanged.`:`Submitted ${count} music choices.`);
    } catch (error) { setVoteMessage(`${count} choices submitted. ${error instanceof Error ? error.message : "The rest could not be saved."}`); }
    finally { setSaving(null); }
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
  const filterSong=useCallback((track:Track)=>filter==="review"?musicReview(byTrack[track.url]).flagged:filter==="unrated"?!decisions[track.url]:decisions[track.url]===filter,[filter,byTrack,decisions]);
  const graph=useRef<ReturnType<typeof createOutput>|null>(null);
  useEffect(()=>{
    if(graph.current?.context.state!=="closed")graph.current?.update(eq,matchLoudness);
  },[eq,matchLoudness]);
  function output(context:AudioContext,track?:Track){
    graph.current=createOutput(context,track);
    graph.current.update(eq,matchLoudness);
    return graph.current.input;
  }
  return <main className="library-page" ref={root}><Suspense fallback={null}><QueryLibraryView onChange={changeView}/></Suspense>

    {adminTestOnly&&<p className="admin-test-notice" role="status">Private Test Mode · song ratings are saved only in this browser and never affect community rankings.</p>}<section className="library-hero"><h1>Music library</h1><details className="library-pool-explainer"><summary>About the listening pool</summary><p>Music used under license or with permission. Open Listening EQ to listen with a saved preset. Explore the music used in Personal Tournament, blind tests and Open Comparison. Every eligible song stays in the pool, regardless of votes or review flags. Alternate masters are grouped by song; vocal and instrumental mixes are labeled separately. Use Your Music plays a file from your device.</p></details><div className="library-counts"><span><strong>{tracks.length}</strong> versions</span><span><strong>{families.size}</strong> songs</span><span><strong>{newCount}</strong> undecided</span></div></section>
    <nav className="library-view-tabs" aria-label="Music library sections"><button type="button" aria-pressed={libraryView==="jukebox"} onClick={()=>changeView("jukebox")}><JukeboxIcon/>Jukebox</button><button type="button" aria-pressed={libraryView === "suggestions"} onClick={()=>changeView("suggestions")}><MessageSquarePlus size={16} aria-hidden="true"/>Song suggestions</button></nav>
    {libraryView==="jukebox"&&<><Jukebox key={reveal?.turn} selectedUrl={reveal?.url} counts={byTrack} decisions={decisions}
      filterTools={<select className="jb-filter" aria-label="Filter recordings" value={filter} onChange={event => { setFilter(event.target.value as typeof filter); }}><option value="unrated">Unrated ({newCount})</option><option value="all">All votes</option><option value="keep">Upvoted only</option><option value="pass">Downvoted only</option><option value="review">Flagged for review</option></select>} filterSong={filter==="all"?undefined:filterSong} output={output}
      recordingDetails={track=>{
        const group=families.get(track.songFamily || track.url)??[track];
        return <section className="library-current" key={track.url}>
                <p className="library-music-rank">{groupRank(track) ? `Rank #${groupRank(track)} · ` : ""}{musicReview(byTrack[track.url]).total ? `${byTrack[track.url]?.keep ?? 0} upvotes · ${byTrack[track.url]?.pass ?? 0} downvotes` : "No ratings yet"}</p>{musicReview(byTrack[track.url]).flagged && <p className="library-review-flag">Marked for review · still in random playback</p>}
          {group.length>1&&<div className="library-alternates">Versions {group.map(version=><button type="button" key={version.url} aria-pressed={version.url===track.url} onClick={()=>showTrack(version)}>{version.versionLabel||version.title}</button>)}</div>}
                <div className="library-recording-footer"><details className="library-recording-details"><summary>Details &amp; credits</summary>{isAiMusic(track.url) && <p><strong>AI</strong> · {aiMusicNote}</p>}<div className="library-track-meta"><span>{track.lra === undefined ? "LRA not measured" : `${track.lra.toFixed(1)} LU LRA`}</span>{track.crest_db !== undefined && <span>Peak-to-mean {track.crest_db.toFixed(1)} dB</span>}{track.bitrate_kbps !== undefined && <span>{track.bitrate_kbps} kbps {track.filename?.split(".").pop()?.toUpperCase() || "audio"}</span>}{track.playerId && !track.fileUrl ? <span>Bandcamp stream · EQ unavailable</span> : <span>Stereo{track.localOnly ? ` · ${track.filename?.split(".").pop()?.toUpperCase()}` : ""}{track.playerId ? ` · ${track.filename?.endsWith(".flac") ? "FLAC" : track.filename?.endsWith(".m4a") ? "AAC" : "MP3"} · EQ ready` : ""}</span>}</div><p className="beginner-note">These measurements and file formats describe the recording; they are not a sound-quality score.</p><p className="library-focus"><strong>Listen for</strong> {isAnalysisNote(track.focus) ? "Compare tone, vocal clarity, bass weight and changes between quiet and loud passages." : track.focus}</p>{isAnalysisNote(track.focus) && <p>Provisional audio analysis: {track.focus} This is separate from the community rating review flag.</p>}<p>{({dense_flattened:"Dense / flattened peaks",preserved_peaks:"Preserved peaks",exceptional_dynamics:"Exceptional dynamics"} as Record<string,string>)[track.dynamicsCategory || ""] || "Peak-contrast classification pending"}</p>      <p className="library-credit">“{musicDisplayTitle(track.title, track.url)}” by {track.artist}{track.album && track.album !== "-" && track.album !== "Single" ? `, from ${track.album}` : ""}. {track.credits && `${track.credits} `}<a href={track.sourceUrl || track.url} target="_blank" rel="noreferrer">{track.playerId ? "Source and track license" : "Source and download"}</a> · {track.permissionOnly ? <span>Used with permission · All rights reserved. This permission does not grant visitors a license to reuse or redistribute the music</span> : <a href={track.license} target="_blank" rel="noreferrer">{licenseName(track.license)}</a>}. {track.previewNote || "Original audio, no edits."}{track.playerId && " Noncommercial sharing is allowed with credit and a license link; indicate changes, and license adaptations under CC BY-NC-SA 4.0."}</p><RecordingCoverDetails track={track}/></details><div className="library-source-links"><a href={track.sourceUrl || track.url} target="_blank" rel="noreferrer">Source ↗</a>{track.permissionOnly ? <span>Used with permission · All rights reserved</span> : <a href={track.license} target="_blank" rel="noreferrer">{licenseName(track.license)}</a>}</div></div>
        </section>;
      }}
      rating={track=><div className="jb-switch" role="group" aria-label="Rate recording"><span className="jb-vote-label">Vote</span>{(["keep","pass"] as const).map(choice=>{
        const Icon=choice==="keep"?ThumbsUp:ThumbsDown;
        return <button type="button" key={choice} aria-label={choice==="keep"?"Upvote":"Downvote"} title={signedIn?"Rate recording":"Sign in to rate recordings"} disabled={!ready||!signedIn||!!saving} aria-pressed={decisions[track.url]===choice} onClick={()=>void decide(track,choice)}><Icon/></button>;
      })}</div>}/>{voteMessage&&<p role="status">{voteMessage}</p>}</>}
    {libraryView==="jukebox" && <>
    <div className="library-option-groups"><details className="library-option"><summary>Listening EQ <span>{eq?.filters.length ? "On" : eq?.channelMatch ? "Channel match on" : "Off · optional"}</span></summary><LibraryEqPanel onChange={setEq} /><div className="library-loudness"><label><input type="checkbox" checked={matchLoudness} onChange={event => setMatchLoudness(event.target.checked)} /> Match recording loudness</label><small>EQ can still change perceived loudness.</small></div></details><details className="library-option"><summary>Community song ratings <span>Top 10 &amp; method</span></summary>    <section className="library-shortlist" aria-label="Listening pool preferences"><div><span className="library-section-label">COMMUNITY SONG RATINGS</span><h2>Top 10 preferred</h2><p>The community’s highest-rated versions so far. Early rankings can change as more people vote. This list never changes which songs play or how often you hear them.</p></div>
    {ranked.length ? <ol className="library-top-ten">{ranked.slice(0,10).map(track => <li key={track.url}><a href={`#candidate-${tracks.indexOf(track)+1}`} onClick={event => { event.preventDefault(); showTrack(track); }}>{musicDisplayTitle(track.title, track.url)} · {track.artist}{track.versionLabel ? ` · ${track.versionLabel}` : ""}</a><small>{byTrack[track.url].keep} up / {byTrack[track.url].pass} down · {musicReview(byTrack[track.url]).total} account rating{musicReview(byTrack[track.url]).total===1?"":"s"}</small></li>)}</ol> : <p>{!ready ? "Loading community preferences…" : !votesLoaded ? "Community preferences could not be loaded." : "No ratings yet. The top 10 will appear as people vote."}</p>}
    <p>All participant accounts · {totals.keep} upvotes · {totals.pass} downvotes. Each signed-in account has one current rating per version. Change or undo your vote anytime.</p>
    <p>Once 50 different participant accounts have rated a version, consistently low ratings can mark it for review. It stays in the pool and plays just as often—nothing is removed or played less because of votes.</p>
    <details className="library-preference-method"><summary>How preferences and random playback work</summary><p>Each signed-in account has one current rating per version. Community ranking uses the lower end of the 95% Wilson interval for the share of upvotes. This gives more weight to consistent support from many listeners. More upvotes break ties. Unrated recordings have no rank.</p><p>Review starts at 50 current ratings from different accounts for that version. A version is marked when the upper end of its 95% Wilson confidence interval is below 40% approval. This is a prompt for human review, not an automatic removal.</p><p>Random playback shuffles all eligible songs once per cycle and chooses one version at random within each song. Songs with alternate masters do not get extra turns. Your ratings, the top 10 and review marks never change these odds. Use Your Music plays your chosen file; to rate a pool version there, match the exact recording first.</p></details>
</section></details><PersonalCoverFolder tracks={tracks}/></div>
    {legacy && <p role="status">This browser has {Object.keys(legacy).length} older choices. <button type="button" disabled={saving !== null} onClick={() => void submitMany(legacy)}>Submit saved browser choices</button></p>}
    <details className="library-method"><summary>Dynamics measurements</summary><p>The three provisional categories are dense / flattened peaks, preserved peaks, and exceptional dynamics. They use loud-passage crest, peak-to-short-term-loudness contrast and repeated high-peak plateaus, rather than integrated loudness or LRA alone. Borderline cases and recordings awaiting this analysis remain unclassified and eligible. A category does not prove how a recording was mastered or establish its sound quality.</p><p>Loudness matching applies constant gain without compression or limiting when EQ is off. A shared song-family target may fall below −16 LUFS to leave 1 dB of true-peak headroom. Optional EQ retains its existing protective processing and changes the signal. Original downloads remain unchanged. Source and license links accompany each version.</p></details>
  </>}
  <div hidden={libraryView !== "suggestions"}>{suggestionsOpened && <SongSuggestions testOnly={adminTestOnly} ready={ready && votesLoaded} />}</div>
  {consent.dialog}
  </main>;
}


// Keep a single audio element, waveform, passage and queue. The library alone
// inserts the matched gain and protected EQ stage after Jukebox dynamics.
const ceilingCurve = new Float32Array(65537);
for (let index = 0; index < ceilingCurve.length; index++) {
  const input = index / (ceilingCurve.length - 1) * 2 - 1;
  const magnitude = Math.abs(input);
  ceilingCurve[index] = Math.sign(input) * (magnitude <= .94 ? magnitude : .94 + .04 * Math.tanh((magnitude - .94) / .04));
}

function createOutput(context:AudioContext,track?:Track) {
  const input=context.createGain(), preamp=context.createGain();
  const target=track?playbackTarget(families.get(track.songFamily||track.url)??[track]):-16;
  const safety=context.createDynamicsCompressor(), ceiling=context.createWaveShaper();
  safety.threshold.value=-1.5;
  safety.knee.value=0;safety.ratio.value=20;safety.attack.value=.003;safety.release.value=.08;
  ceiling.curve=ceilingCurve;ceiling.oversample="4x";
  safety.connect(ceiling).connect(context.destination);
  input.connect(preamp);
  let stage:EqStage|undefined;
  let previous:LibraryEq|null|undefined;
  return {context,input,update(eq:LibraryEq|null,match:boolean){
    const now=context.currentTime;
    const gain=match?playbackGain(track?.integrated_lufs,target):1;
    if(stage)safeGain(input,gain,now);else input.gain.value=gain;
    if(previous===eq)return;
    const processing=!!eq&&(eq.filters.length>0||!!eq.channelMatch);
    const level=eq?10**(eq.preamp/20):1;
    if(stage)safeGain(preamp,level,now);else preamp.gain.value=level;
    stage=replaceEqStage(context,preamp,processing?safety:context.destination,eq?.filters??[],stage,eq?.channelMatch);
    previous=eq;
  }};
}
