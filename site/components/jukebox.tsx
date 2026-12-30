"use client";
import { useCallback, useEffect, useEffectEvent, useId, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import EarSetup from "./ear-setup";
import { earStage } from "@/lib/ear-setup-audio";
import { Check, ChevronLeft, ChevronRight, Dices, Info, Minus, Pause, Play, Plus, Shuffle, SkipBack, SkipForward, SlidersHorizontal, Star, ThumbsDown, ThumbsUp, Volume2, X } from "lucide-react";
import { JukeboxIcon, RandomSongButton } from "./jukebox-button";
import { shelfIcons, viewIcons } from "./jukebox-icons";
import { listeningPool, type MusicCandidate } from "@/lib/music-catalog";
import { musicPlaces, musicVoteOrder, musicVoteLabel, rankMusic } from "@/lib/music-preferences";
import { byTitle } from "@/lib/search";
import { aiMusicNote, isAiMusic, musicDisplayTitle } from "@/lib/music-display";
import { EQ_COMPARISON_PLAY_EVENT, TUNING_PLAYBACK_EVENT } from "@/lib/tuning-playback-owner";
import { useOwnMusic } from "@/lib/use-own-music";
import { loadCuratedWaveform } from "@/lib/load-curated-waveform";
import songStrokes from "@/data/song-strokes.json";
import { waveformRecordingId } from "@/lib/waveform-peaks";
import type { TrackAnalysis } from "@/lib/loudness";
import { canAnalyzePreview, localPreviewWaveform } from "@/lib/local-preview-waveform";
import { START_VOLUME, type SongPeaks } from "@/lib/song-peaks";
import { closeWithDynamics } from "@/lib/close-dynamics";
import { attachPauseFade } from "@/lib/pause-fade";
import { insideLoop, loopAt, type LoopRange } from "@/lib/playback-loop";
import LoopToggle from "./loop-toggle";
import { AiMark, Cover } from "./music-cover";
import { useSongVotes, type SongVoting } from "./use-song-votes";
import TrackWaveform from "./track-waveform";
import "./jukebox.css";

const genres = [
  ["vocals", "Vocals", 334, /\b(vocals?|soprano|voice|singer-songwriter|choir)\b/],
  ["game", "Game & Chiptune", 280, /game|chiptune|8-bit/],
  ["classical", "Classical & Orchestral", 38, /classical|orchestr|composed|piano|mozart/],
  ["jazz", "Jazz & Blues", 22, /jazz|blues|bossa|lounge|swing/],
  ["electronic", "Electronic", 190, /electronic|edm|techno|trance|bass|synth|dance/],
  ["funk", "Funk, Soul & Hip-Hop", 325, /funk|soul|hip-hop|trip-hop|disco|lo-fi/],
  ["ambient", "Ambient & Cinematic", 215, /ambient|cinematic|new_age|soundtrack|chill|atmospheric/],
  ["folk", "Folk & Country", 95, /folk|country|americana|celtic|acoustic|singer|bluegrass/],
  ["world", "World", 150, /world|international|latin|mariachi/],
  ["experimental", "Industrial & Experimental", 0, /industrial|experimental|drone|improv/],
  ["rock", "Rock & Pop", 350, /rock|pop|metal/],
] as const;
const views = ["Jukebox", "Large covers", "Small covers", "Text only"] as const;
const clock=(s:number)=>Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0");
const clean=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** For the search: "that's", "that’s" and "thats" are the same word, and so are "999,999" and "999999". */
const searchable=(s:string)=>clean(s).replace(/['’‘ʼ`´,]/g,"");
const gridSizes = ["Small", "Medium", "Large"] as const;
const gridKey = "yy-jukebox-grid-size";
const favKey="yy-jukebox-stars-v1";
const sortKey="yy-jukebox-sort";
const sorts=["Title","Artist","My votes","Unrated first","Community ranking"] as const;
const audioFiles="audio/*,.mp3,.wav,.flac,.m4a,.aac,.acc,.ogg,.oga,.opus,.webm,.aif,.aiff,.alac,.wma,.caf,.mka,.mp4";
// Some systems give a dropped file no type, and MP4 and WebM files count as video, so the name counts too.
const isAudioFile=(file:File)=>file.type.startsWith("audio/")
  ||/\.(mp3|wav|flac|m4a|aac|acc|ogg|oga|opus|webm|aif|aiff|alac|wma|caf|mka|mp4)$/i.test(file.name);
// "#" holds names that start with a number or a symbol. It comes last, as those names do in the list.
const letters=[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ","#"];
const letterOf=(text:string)=>{const first=clean(text.trim()).charAt(0).toUpperCase();return first>="A"&&first<="Z"?first:"#";};
type Song = {
  title:string;
  artist:string;
  id:string;
  genre:string;
  groups:string[];
  album?:string;
  filename?:string;
  duration?:number;
  fileUrl?:string;
  url?:string;
  file?:File;
  own?:boolean;
  art?:Blob;
  index:number
};
/** What a page needs to know to set the level of the song that plays. */
export type JukeboxSound={changed:boolean;peaks?:SongPeaks};
export type JukeboxProps={
  selectedUrl?:string;
  /** Raised each time the page asks for selectedUrl, also for the same song. */
  selectedTurn?:number;
  selectedFile?:File;
  files?:readonly {title:string;artist:string;album?:string;genre?:string;file?:File;art?:Blob;own?:boolean}[];
  filesOnly?:boolean;
  allowFiles?:boolean;
  addFiles?:ReturnType<typeof useOwnMusic>["add"];
  genreChoice?: [Map<string,string>, React.Dispatch<React.SetStateAction<Map<string,string>>>];
  onPick?:(song:Song)=>void;
  pendingChoice?: (preview: {song:Song;pause:()=>void} | null) => void;
  action?:string;
  /** Empty leaves the heading out, for a sheet whose title already says it. */
  heading?:string;
  /** Song ids already in a playlist. Pressing a cover then adds or removes it through onPick. */
  picks?:readonly string[];
  /** For pages with their own player: the preview shows only Play, time and volume until Player options is opened. */
  compact?:boolean;
  /** Replaces the picker's own Random button, for a page that chooses the song its own way. */
  filterTools?:ReactNode;
  filterSong?:(track:MusicCandidate)=>boolean;
  output?:(context:AudioContext, song?:MusicCandidate)=>AudioNode;
  /** For a page that sets the level: hears whether Dynamics changes the song, and the peaks of a listener's own file. */
  onSound?:(sound:JukeboxSound)=>void;
  recordingDetails?:(track:MusicCandidate)=>ReactNode;
  /** An extra control for the player row, such as the Library's Listening EQ. */
  playerTools?:ReactNode;
  /** What a playerTools control opens, directly under the player row. It stays mounted across songs. */
  playerPanel?:ReactNode;
  /** For a page that already loads the song votes. Every other picker loads its own. */
  songVotes?:SongVoting;
};
function stepChoice(event:KeyboardEvent<HTMLDivElement>){
  const direction=["ArrowLeft","ArrowUp"].includes(event.key)?-1:["ArrowRight","ArrowDown"].includes(event.key)?1:0;
  if(!direction||event.altKey||event.ctrlKey||event.metaKey)return;
  const choices=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
  const at=choices.indexOf(event.target as HTMLButtonElement);
  if(at<0)return;
  event.preventDefault();
  const next=choices[(at+direction+choices.length)%choices.length];
  next.focus({preventScroll:true});
  next.click();
  next.scrollIntoView({block:"nearest",inline:"nearest"});
}
const never=()=>()=>{};
/** What a control of the player is called, so that the next song's player can find it again. Play has two names. */
const controlName=(node:Element)=>node.matches(".jb-play")?"Play":node.getAttribute("aria-label")??node.textContent;
// A soundtrack can be both orchestral and cinematic. Keep one recording
// in All and in the playback queue, and index every matching genre tab.
function genresFor(genre:string, track?: MusicCandidate) {
  const text=genre.toLowerCase();
  const groups:string[] = genres.filter(([,name,,pattern])=>text===name.toLowerCase()||pattern.test(text)).map(([,name])=>name);
  // Use the recording's own evidence. A different mix of the same song can be instrumental.
  if (/instrumental/i.test(genre+" "+(track?.versionLabel??""))) return groups.filter(group=>group!=="Vocals");
  if (track && !groups.includes("Vocals")) {
    const vocalMix = /\b(vocals?|soprano|choir|singing)\b/i.test(track.focus+" "+(track.versionLabel??""));
    const slipVocal = track.artist==="Nine Inch Nails" && ["Letting You","Echoplex","Head Down","Lights in the Sky"].includes(track.title);
    if(vocalMix || slipVocal)groups.push("Vocals");
  }
  return groups;
}
const library:Song[]=listeningPool.map((track,index)=>({
  ...track,
  index,
  id:track.url,
  groups:genresFor(track.genre??"",track),
  album:track.album==="-"?undefined:track.album,
  title:musicDisplayTitle(track.title)+(track.versionLabel?" · "+track.versionLabel:"")
}));
const songTitle = (song: Song) => isAiMusic(song.url) ? "[AI] "+song.title : song.title;
const titleOrder = (a:Song,b:Song) => byTitle(a.title,b.title) || byTitle(a.artist,b.artist);
const firstTitle = [...library].sort(titleOrder)[0];

// Reduce both stereo lanes to 48 peak pairs, normalised per song for the record sleeve only.
type Wave = TrackAnalysis["waveform"];
function peakBins(data: Wave, count: number) {
  return Array.from({length: count}, (_, i) => {
    const bins = data.maxL.length;
    let peak = 0;
    for (let k = Math.floor(i * bins / count); k < Math.floor((i + 1) * bins / count); k++) {
      peak = Math.max(peak, data.maxL[k], -data.minL[k], data.maxR[k], -data.minR[k]);
    }
    return peak;
  });
}

// The waveforms of the library arrive after the Jukebox is shown. They stay here, so a cover that comes back is complete at once.
const drawn=new Map<string,Awaited<ReturnType<typeof loadCuratedWaveform>>>();
/** The waveform of a library song: undefined until it arrives, null if it does not. */
function useCuratedWaveform(url:string|undefined){
  const [failed,setFailed]=useState<string>(),[,arrived]=useState<string>();
  useEffect(()=>{
    if(!url||drawn.has(url))return;
    let live=true;
    loadCuratedWaveform(url).then(wave=>{drawn.set(url,wave);if(live)arrived(url);},()=>{if(live)setFailed(url);});
    return ()=>{live=false;};
  },[url]);
  return url&&drawn.has(url)?drawn.get(url):failed===url?null:undefined;
}

// Choose the strongest 15 seconds on the same 96-bin envelope as the original picker.
function previewStart(data: Wave | undefined, duration: number) {
  if (!data || duration <= 15) return 0;
  const peaks = peakBins(data, 96);
  const width = Math.max(1, Math.round(15 / duration * peaks.length));
  let total = 0, best = -1, index = 0;
  peaks.forEach((peak, i) => {
    total += peak - (peaks[i - width] ?? 0);
    if (i >= width - 1 && total > best) { index = i - width + 1; best = total; }
  });
  return Math.min(index / peaks.length * duration, duration - 15);
}

/** The 48 strokes of a wheel, 0 to 15 against the song's own peak: stored for the library, measured for the listener's own files. */
function strokesOf(url: string | undefined, local: Wave | undefined): number[] {
  if (url) return Array.from((songStrokes as Record<string, string>)[waveformRecordingId(url) ?? ""] ?? "", digit => parseInt(digit, 16));
  const peaks = local ? peakBins(local, 48) : [], top = Math.max(.01, ...peaks);
  return peaks.map(peak => Math.round(peak / top * 15));
}

function spokes(strokes: number[]) {
  return strokes.map((stroke, i) => {
    const a = i / 48 * Math.PI * 2 - Math.PI / 2;
    const point = (r: number) => [(50 + Math.cos(a) * r).toFixed(1), (50 + Math.sin(a) * r).toFixed(1)].join(" ");
    return `M${point(17)}L${point(21 + stroke / 15 * 25)}`;
  }).join("");
}

function Artwork({song, wave, local}: {song: Song; wave: boolean; local?: Wave}) {
  const id = useId();
  const path = useMemo(() => spokes(strokesOf(song.fileUrl, local)), [song.fileUrl, local]);
  const hue = song.own && song.genre === "Your Music"
    ? 168
    : genres.find(g => g[1] === (song.own ? genresFor(song.genre)[0] : song.groups[0]))?.[2] ?? 168;
  let hash = 2166136261;
  const key = song.title + song.artist;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619) >>> 0;
  const base = hue + hash % 25 - 12;
  return <span className="jb-art" data-wheel={!!path}>
    {isAiMusic(song.url) && <AiMark/>}
    {!wave && <Cover row={song} size={180} fluid/>}
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <defs><linearGradient id={id} gradientTransform={`rotate(${hash % 360} .5 .5)`}>
        <stop stopColor={`hsl(${base} 42% 16%)`}/><stop offset="1" stopColor={`hsl(${base + 38} 38% 6%)`}/>
      </linearGradient>
      {path && <mask id={id+"-wave"}>
        <rect width="100" height="100" fill="white"/>
        <path d={path} stroke="black" strokeWidth="2" strokeLinecap="round"/>
      </mask>}</defs>
      <rect width="100" height="100" fill={`url(#${id})`} mask={path ? `url(#${id}-wave)` : undefined}/>
      {!path && <circle cx="50" cy="50" r="35" stroke="white" strokeOpacity=".3" fill="none"/>}
      <circle cx="50" cy="50" r="10" fill={`hsl(${base} 75% 80%)`}/><circle cx="50" cy="50" r="2.2" fill="#000"/>
    </svg>
  </span>;
}
const fileId=(file:File)=>`own:${file.name}:${file.size}:${file.lastModified}`;
type Order="sequential"|"shuffle"|"random";
function randomSong(songs:Song[]){return songs[Math.floor(Math.random()*songs.length)];}
export default function Jukebox({
  selectedUrl,
  selectedTurn,
  selectedFile,
  files,
  filesOnly=false,
  allowFiles=true,
  addFiles,
  genreChoice,
  onPick,
  pendingChoice,
  action="Use song",
  heading="Choose Music",
  picks,
  compact=false,
  songVotes,
  filterSong,
  filterTools,
  output,
  onSound,
  recordingDetails,
  playerTools,
  playerPanel
}:JukeboxProps){
  const {own,add}=useOwnMusic();
  // A local genre choice lasts for this visit and never modifies the source file.
  const genresHere = useState(() => new Map<string,string>());
  const [localGenres,setLocalGenres] = genreChoice ?? genresHere;
  const input=useRef<HTMLInputElement>(null);
  const [id,setId]=useState(selectedFile?fileId(selectedFile):selectedUrl??(filesOnly?"":firstTitle?.id??""));
  const [cursor,setCursor]=useState(id);
  const [following,setFollowing]=useState({url:selectedUrl,turn:selectedTurn});
  const root=useRef<HTMLElement>(null);
  const queue=useRef<string[]>([]);
  const [expanded,expand]=useState(!compact);
  const [query,search]=useState(""),[tab,setTab]=useState("All"),[sort,setSort]=useState<typeof sorts[number]>("Title");
  const [jump,setJump]=useState<{id:string;letter:string;turn:number}|null>(null),[over,setOver]=useState(false),[refused,setRefused]=useState(false);
  // The song the listener browsed to, for a screen reader. Dragging and scrolling pass many songs and leave it empty.
  const [reached,setReached]=useState("");
  // A song taken out of the playlist, and the one that takes its place.
  const taken=useRef<{id:string;next?:string}|null>(null);
  // The song at the top of a cover or text list, and the list it belongs to. The letter strip marks its letter.
  const [top,setTop]=useState({list:"",id:""}),placed=useRef(-1);
  const stage=useRef<HTMLDivElement>(null);
  const [view,setView]=useState<string>("Flow"), [wave,setWave]=useState(false);
  const [gridSize,setGridSize]=useState<typeof gridSizes[number]>("Medium");
  const [stars,setStars]=useState<string[]>([]);
  const [volume,setVolume]=useState(START_VOLUME);
  const [zoom,setZoom]=useState(1),[dynamics,setDynamics]=useState(0);
  const [mode,setMode]=useState("Preview"),[order,setOrder]=useState<Order>("sequential");
  const [request,setRequest]=useState<{id:string;mode:string;seq:number}>({id:"",mode:"Off",seq:0});
  // The player may still be choosing its song when this opens. Follow it until the listener browses or plays something.
  // A page that asks for a song by its turn always gets it, in the whole list: a search or category could leave it out.
  if(following.url!==selectedUrl||following.turn!==selectedTurn){
    setFollowing({url:selectedUrl,turn:selectedTurn});
    if(following.turn!==selectedTurn){search("");setTab("All");}
    if(selectedUrl&&!selectedFile&&(following.turn!==selectedTurn||cursor===id&&!request.id&&!query)){setId(selectedUrl);setCursor(selectedUrl);}
  }
  const [details,show]=useState<Song|null>(null),timer=useRef<number>(0),held=useRef(false);
  const detailsId=useId(),detailsOpener=useRef<HTMLElement|null>(null);
  const drag=useRef<{x:number;at:number}|null>(null);
  const [tips,setTips]=useState(true);
  const loadedVotes=useSongVotes(!songVotes&&!filesOnly);
  const voting=songVotes??loadedVotes,votes=voting.byTrack,ratings=voting.mine,votesFailed=voting.failed;
  const wheelAt=useRef(-Infinity),settle=useRef(0);
  const heard=useRef(new Set<string>()),trail=useRef<string[]>([]);
  useEffect(()=>{queue.current=[];trail.current=[];heard.current.clear();},[selectedTurn]);
  const [localWaves,setLocalWaves]=useState<Map<File,Wave>>(()=>new Map());

  useEffect(()=>{
    let active=true;
    void Promise.resolve().then(()=>{
      if(!active)return;
      try{
        const behavior=localStorage.getItem("yy-jukebox-behavior");
        if(behavior==="Off"||behavior==="Preview"||behavior==="Autoplay")setMode(behavior);
        setTips(localStorage.getItem("yy-jukebox-details")!=="off");
        const size=gridSizes.find(size=>size===localStorage.getItem(gridKey));
        if(size)setGridSize(size);
        const layout=localStorage.getItem("yy-jukebox-view");
        if(views.some(v=>v===layout))setView(layout==="Jukebox"?"Flow":layout!);
        const order=sorts.find(name=>name===localStorage.getItem(sortKey));
        if(order&&!(filesOnly&&sorts.indexOf(order)>1))setSort(order);
        const saved=JSON.parse(localStorage.getItem(favKey)??"[]");
        if(Array.isArray(saved))setStars(saved.filter(x=>typeof x==="string"));
      }catch{/* session only */}
    });
    return ()=>{active=false;clearTimeout(timer.current);};
  },[filesOnly]);
  const rows=useMemo(()=>{
    const map=new Map<string,Song>();
    if(selectedFile&&allowFiles){
      const id=fileId(selectedFile);
      map.set(
        id,
        {
          id,
          file:selectedFile,
          title:selectedFile.name.replace(/\.[^.]+$/,""),
          artist:"Your music",
          own:true,
          genre:localGenres.get(id)||"Your Music",
          groups:["Your Music", ...genresFor(localGenres.get(id) ?? "")],
          index:-1
        }
      );
    }
    for(const row of [...(allowFiles ? own : []),...(files??[])]){
      if(!row.file)continue;
      const id=fileId(row.file);
      map.set(
        id,
        {
          ...row,
          id,
          own:true,
          genre:localGenres.get(id)||row.genre||"Your Music",
          groups:["Your Music", ...genresFor(localGenres.get(id) ?? row.genre ?? "")],
          index:-1
        }
      );
    }
    return [...(filesOnly?[]:library),...map.values()];
  },[own,files,filesOnly,allowFiles,selectedFile,localGenres]);
  const categories=[
    ["all","All",200],
    ...(allowFiles&&!filesOnly?[["own","Your Music",168] as const]:[]),
    ...(picks?[["fav","Playlist",168] as const]:[]),
    ["fav","Favorites",345],
    ...genres
  ] as const;
  const folders=categories.filter(([,name])=>
    ["All","Favorites","Playlist","Your Music"].includes(name)||rows.some(song=>song.groups.includes(name)));
  const ranking=useMemo(()=>{
    const by=votes??{};
    const list=rankMusic(listeningPool.filter(t=>by[t.url]?.keep+by[t.url]?.pass>0),by),places=musicPlaces(list,by);
    return new Map(list.map((song,i)=>[song.url,places[i]]));
  },[votes]);
  const inTab=(song:Song,name:string)=>name==="All"
    ||(name==="Favorites"?stars.includes(song.id):name==="Playlist"?!!picks?.includes(song.id):song.groups.includes(name));
  const matches=useMemo(()=>{
    const terms=searchable(query).trim().split(/\s+/).filter(Boolean);
    if(!terms.length&&!filterSong)return rows;
    return rows.filter(song=>{
      if(filterSong&&(song.index<0||!filterSong(listeningPool[song.index])))return false;
      if(!terms.length)return true;
      const text=searchable([songTitle(song),song.artist,song.album,song.genre,listeningPool[song.index]?.focus,...song.groups].join(" "));
      return terms.every(term=>text.includes(term));
    });
  },[rows,query,filterSong]);
  const shown=useMemo(()=>{
    const found=matches.filter(s=>tab==="All"
      ||(tab==="Favorites"?stars.includes(s.id):tab==="Playlist"?!!picks?.includes(s.id):s.groups.includes(tab)));
    if(sort==="Community ranking")found.sort((a,b)=>(ranking.get(a.id)??Infinity)-(ranking.get(b.id)??Infinity)||titleOrder(a,b));
    if(sort==="My votes")found.sort((a,b)=>musicVoteOrder(ratings[a.id])-musicVoteOrder(ratings[b.id])||titleOrder(a,b));
    if(sort==="Unrated first")found.sort((a,b)=>Number(!!ratings[a.id]||!!a.own)-Number(!!ratings[b.id]||!!b.own)||titleOrder(a,b));
    if(sort==="Title")found.sort(titleOrder);
    if(sort==="Artist")found.sort((a,b)=>byTitle(a.artist,b.artist)||byTitle(a.title,b.title));
    return found;
  },[matches,tab,stars,sort,ranking,ratings,picks]);
  const empty=query
    ?"No matching songs."
    :tab==="Favorites"
      ?"Star a recording to add it here."
      :tab==="Playlist"?"Press a cover to add it to your playlist.":"Drop songs here, or press Add your music.";
  // Said once the listener stops typing or changes the folder or filter. It is empty in between, so the same count is said again.
  const list=[tab,query,shown.length].join("|"),[result,setResult]=useState({list,text:""});
  useEffect(()=>{
    if(result.list===list)return;
    const wait=window.setTimeout(()=>setResult({list,text:shown.length?shown.length+(shown.length===1?" song":" songs"):empty}),500);
    return ()=>clearTimeout(wait);
  },[result,list,shown.length,empty]);
  // Browsing can yield zero matches. Only an explicit pick replaces the queue.
  const current=rows.find(s=>s.id===id)??rows[0];
  // Every song gets a new player. The control that had the focus gets it back, or Play where that one cannot be used yet.
  const playerControl=useRef("");
  useEffect(()=>{
    const name=playerControl.current;
    playerControl.current="";
    if(!name||document.activeElement!==document.body)return;
    const controls=[...root.current!.querySelectorAll<HTMLElement>(".jb-player :is(button,input,select,[tabindex]):not(:disabled)")];
    (controls.find(node=>controlName(node)===name)??controls.find(node=>node.matches(".jb-play")))?.focus({preventScroll:true});
  },[request]);
  // The list is shorter now: the next song gets the focus that the removed one had.
  useEffect(()=>{
    const left=taken.current;
    if(!left||shown.some(song=>song.id===left.id))return;
    taken.current=null;
    if(document.activeElement!==document.body)return;
    const next=left.next&&stage.current?.querySelector<HTMLElement>(`[data-jb-song="${CSS.escape(left.next)}"]`)
      ||root.current?.querySelector<HTMLElement>(".jb-tabs [aria-pressed=true]");
    next?.focus({preventScroll:true});next?.scrollIntoView({block:"nearest",inline:"nearest"});
  },[shown]);
  const usable=!current||!filterSong||current.index<0||filterSong(listeningPool[current.index]);
  const inUse=!!current&&!picks&&(selectedFile?current.file===selectedFile:current.id===selectedUrl);
  // The initial cover and a search result are suggestions. Track actual selections and manual playback only.
  const [auditioned, setAuditioned] = useState("");
  const center=Math.max(0,shown.findIndex(s=>s.id===cursor));
  const front=shown[center];
  // Read out: the song in front, or the one that plays if the list in view does not show it.
  const told=reached?[front,current].find(song=>song?.id===reached):undefined;
  function votePrefix(song:Song){
    if(sort==="My votes"&&!song.own)return musicVoteLabel(ratings[song.id])+" · ";
    const tally=votes?.[song.id];
    return sort==="Community ranking"&&tally&&ranking.has(song.id)?`#${ranking.get(song.id)} · ${tally.keep} up, ${tally.pass} down · `:"";
  }
  const byline=(song:Song)=>votePrefix(song)+song.artist+(song.album?" · "+song.album:"");
  // The strip files songs the way the list is ordered: by artist in Artist order, by title in every other.
  const filed=(song:Song)=>letterOf(sort==="Artist"?song.artist:song.title);
  const alphabetical=sort==="Title"||sort==="Artist";
  const present=new Set(shown.map(filed));
  const numbered=useMemo(()=>rows.some(song=>letterOf(sort==="Artist"?song.artist:song.title)==="#"),[rows,sort]);
  const listOf=(layout:string,order:string=sort)=>[layout,tab,query,order].join("|");
  const marked=view==="Flow"?front:(top.list===listOf(view)?shown.find(song=>song.id===top.id):undefined)??shown[0];
  const letter=alphabetical&&marked?filed(marked):undefined;
  useEffect(()=>{
    const box=stage.current;
    if(!jump||!box||box.dataset.view==="Flow")return;
    const row=box.querySelector<HTMLElement>(`[data-jb-song="${CSS.escape(jump.id)}"]`);
    if(row)box.scrollTop+=row.getBoundingClientRect().top-box.getBoundingClientRect().top-6;
    placed.current=box.scrollTop;
  },[jump,sort]);
  /** Scrolling the list by hand moves the marked letter with it. A jump marks the letter it went to, even where the list ends first. */
  function followScroll(box:HTMLElement){
    if(Math.abs(box.scrollTop-placed.current)<2)return;
    placed.current=-1;
    const edge=box.getBoundingClientRect().top+8;
    const id=[...box.querySelectorAll<HTMLElement>("[data-jb-song]")].find(row=>row.getBoundingClientRect().bottom>edge)?.dataset.jbSong;
    if(id&&(id!==top.id||top.list!==listOf(view)))setTop({list:listOf(view),id});
  }
  /** Where the listener is: the song they last picked or jumped to while it is in sight, otherwise the first one in sight. */
  function place(){
    const box=stage.current;
    if(view==="Flow"||!box||top.list!==listOf(view))return front;
    const row=box.querySelector<HTMLElement>(`[data-jb-song="${CSS.escape(front?.id??"")}"]`)?.getBoundingClientRect(),edges=box.getBoundingClientRect();
    return row&&row.bottom>edges.top+8&&row.top<edges.bottom?front:marked;
  }
  /** Another view or cover size opens at the same song. */
  function keepPlace(layout:string){
    const song=place();
    if(!song)return;
    if(song.id!==cursor)setCursor(song.id);
    setTop({list:listOf(layout),id:song.id});
    setJump(old=>({id:song.id,letter:filed(song),turn:(old?.turn??0)+1}));
  }
  function changeSort(value:typeof sorts[number]){
    setSort(value);
    try{localStorage.setItem(sortKey,value);}catch{/* session only */}
  }
  /** Letters work on an alphabetical list, so a letter pressed in a vote order switches to Title first. */
  function goTo(value:string,slide=false){
    const song=(alphabetical?shown:[...shown].sort(titleOrder)).find(row=>filed(row)===value);
    if(!song)return;
    clearTimeout(settle.current);clearTimeout(timer.current);show(null);
    if(!alphabetical)changeSort("Title");
    setCursor(song.id);setReached(slide?"":song.id);
    setTop({list:listOf(view,alphabetical?sort:"Title"),id:song.id});
    setJump(old=>({id:song.id,letter:value,turn:(old?.turn??0)+1}));
  }
  const isPlaying=()=>root.current?.querySelector("audio")?.paused===false;
  useEffect(()=>{
    const cancel=()=>{clearTimeout(settle.current);clearTimeout(timer.current);};
    // A cover that is about to play also gives way to a player that starts first.
    const yieldTo=()=>clearTimeout(settle.current);
    document.addEventListener("visibilitychange",cancel);
    document.addEventListener("play",yieldTo,true);
    window.addEventListener(TUNING_PLAYBACK_EVENT,yieldTo);
    return ()=>{
      cancel();
      document.removeEventListener("visibilitychange",cancel);
      document.removeEventListener("play",yieldTo,true);
      window.removeEventListener(TUNING_PLAYBACK_EVENT,yieldTo);
    };
  },[shown,view,mode]);
  function load(song:Song,play:string,follow:boolean){
    clearTimeout(settle.current);
    setReached("");setRefused(false);
    const control=document.activeElement;
    playerControl.current=control?.closest(".jb-player")?controlName(control):"";
    if(follow){clearTimeout(timer.current);show(null);setCursor(song.id);}
    setId(song.id);setAuditioned(song.id);
    setRequest(old=>({id:song.id,mode:play,seq:old.seq+1}));
  }
  function select(song:Song){
    queue.current=shown.map(s=>s.id);
    heard.current.clear();
    trail.current=[];
    load(song,mode,true);
  }
  function choose(song:Song){
    select(song);
    if(!picks)return;
    if(tab==="Playlist"){
      const at=shown.indexOf(song),next=shown[at+1]??shown[at-1];
      taken.current={id:song.id,next:next?.id};
      if(next){setCursor(next.id);setReached(view==="Flow"?next.id:"");}
    }
    onPick?.(song);
  }
  function changeOrder(value:Order){
    heard.current.clear();
    trail.current=[];
    setOrder(order===value?"sequential":value);
  }
  function step(dir:number,auto=false){
    const byId=new Map(rows.map(song=>[song.id,song]));
    const songs=queue.current.length?queue.current.flatMap(key=>byId.get(key)??[]):shown.includes(current)?shown:rows;
    if(!queue.current.length)queue.current=songs.map(song=>song.id);
    const at=songs.indexOf(current);
    let song:Song|undefined;
    if(dir<0) song=byId.get(trail.current.pop()??"");
    if(!song && dir>0 && order!=="sequential"){
      const candidates=(order==="random"?rows:songs).filter(s=>s!==current);
      const allowed=candidates.filter(s=>ratings[s.id]!=="pass");
      const pool=allowed.length?allowed:candidates;
      heard.current.add(current.id);
      const fresh=pool.filter(s=>!heard.current.has(s.id));
      if(!fresh.length){heard.current.clear();heard.current.add(current.id);}
      const list=order==="random"||!fresh.length?pool:fresh;
      song=randomSong(list);
    }else if(!song && songs.length){
      if(auto&&at===songs.length-1)return;
      const index=at<0?(dir>0?0:-1):at+dir;
      song=songs[(index+songs.length)%songs.length];
    }
    if(!song)return;
    if(dir>0){
      trail.current.push(current.id);
      if(trail.current.length>rows.length)trail.current.shift();
    }
    // Keep the browser where the listener left it when a song ends.
    const continuePlaying=auto||(isPlaying()&&mode==="Off");
    load(song,continuePlaying?"Autoplay":mode,shown.includes(song)&&(!auto||front===current));
    // Next, Previous, Shuffle and Random name the new song, also one that the list in view does not show.
    if(!auto)setReached(song.id);
  }
  function star(song:Song){
    const next=stars.includes(song.id)?stars.filter(k=>k!==song.id):[...stars,song.id];
    setStars(next);
    try{localStorage.setItem(favKey,JSON.stringify(next.filter(k=>!k.startsWith("own:"))));}catch{/* session only */}
  }
  function info(id:string,delay:number,long=false){
    clearTimeout(timer.current);
    if(!tips)return;
    timer.current=window.setTimeout(()=>{held.current=long;show(rows.find(row=>row.id===id)??null);},delay);
  }
  function closeDetails(){
    if(document.activeElement?.closest(".jb-info"))detailsOpener.current?.focus({preventScroll:true});
    clearTimeout(timer.current); // A cover opens them when it gets the focus.
    show(null);
  }
  async function importFiles(list:File[]){
    setRefused(!list.length);
    const added=await (addFiles??add)(list,current?.file);
    if(added.length){
      const key=fileId(added[0].file);
      setCursor(key);setTab(filesOnly?"All":"Your Music");search("");
      if(!isPlaying()){clearTimeout(settle.current);setId(key);setAuditioned(key);queue.current=[];trail.current=[];heard.current.clear();}
    }
  }
  function browse(index:number,passing=false){
    if(index<0||index>=shown.length||index===center)return;
    const song=shown[index];
    clearTimeout(settle.current);clearTimeout(timer.current);show(null);setCursor(song.id);setReached(passing?"":song.id);
    if(mode!=="Off"&&song!==current&&!isPlaying()){
      settle.current=window.setTimeout(()=>{if(!isPlaying()&&!drag.current)select(song);},650);
    }
  }
  /** The arrow keys go from song to song in the cover and text lists, so Tab takes one step past all of them. */
  function walk(e:KeyboardEvent<HTMLDivElement>){
    if(view==="Flow"||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    const songs=[...e.currentTarget.querySelectorAll<HTMLElement>("[data-jb-song]")],last=songs.length-1;
    const at=songs.indexOf(e.target as HTMLElement),columns=songs.filter(song=>song.offsetTop===songs[0].offsetTop).length;
    // Down from the row above a short last row goes to its last song.
    const down=Math.floor(at/columns)<Math.floor(last/columns)?Math.min(at+columns,last):at;
    const to=({ArrowLeft:at-1,ArrowRight:at+1,ArrowUp:at-columns,ArrowDown:down,Home:0,End:last} as Record<string,number|undefined>)[e.key];
    if(at<0||to===undefined)return;
    e.preventDefault();
    const next=songs[to];
    if(!next)return;
    setCursor(next.dataset.jbSong!);setReached("");
    next.focus({preventScroll:true});
    next.scrollIntoView({block:"nearest"});
  }
  function tile(song:Song,i:number){
    const offset=i-center, distance=Math.abs(offset);
    const style=view==="Flow"?{
      zIndex:10-distance,opacity:distance>5?.35:1,
      transform:distance===0?"translateZ(60px)":
        `translateX(${Math.sign(offset)*(80+(distance-1)*27)}%) translateZ(calc(-.45 * var(--cf))) rotateY(${-Math.sign(offset)*62}deg)`
    }:undefined;
    const art = <Artwork song={song} wave={wave} local={song.file?localWaves.get(song.file):undefined}/>;
    const on=picks?picks.includes(song.id):song===current;
    return <button
      type="button"
      key={song.id}
      data-jb-song={song.id}
      data-letter={filed(song)}
      data-loaded={song===current||undefined}
      data-center={distance===0}
      aria-pressed={on}
      tabIndex={distance?-1:0} style={style}
      onFocus={e=>{if(e.currentTarget.matches(":focus-visible"))info(song.id,400);}}
      onBlur={e=>{
        clearTimeout(timer.current);
        // The details stay open for their own button, which gives the focus back to this cover.
        if(e.relatedTarget?.closest(".jb-info"))detailsOpener.current=e.currentTarget;else show(null);
      }}
      onMouseEnter={()=>info(song.id,500)} onMouseLeave={()=>{clearTimeout(timer.current);if(!held.current)show(null);}}
      onPointerDown={e=>{held.current=false;if(e.pointerType!=="mouse")info(song.id,520,true);}}
      onPointerCancel={()=>clearTimeout(timer.current)} onPointerUp={()=>clearTimeout(timer.current)}
      onContextMenu={e=>e.preventDefault()}
        onClick={()=>{if(held.current){held.current=false;return;}if(view==="Flow"&&distance)browse(i);else choose(song);}}
      >
      {view!=="Text only"&&art}
      {view==="Flow"&&<span className="jb-mirror" aria-hidden="true">{art}</span>}
      <span className="jb-caption">
        <strong>{songTitle(song)}</strong>
        <small>{byline(song)}</small>
      </span>
      {view!=="Flow"&&view!=="Large covers"
        &&<small className="jb-genre"><span>{song.genre}</span><span>{song.file?.name ?? song.filename}</span></small>}
      {view!=="Flow"&&view!=="Large covers"&&song.duration?<small>{clock(song.duration)}</small>:null}
      {stars.includes(song.id)&&<Star size={15} fill="currentColor" aria-label="Favorite"/>}
      {picks&&<span className="jb-tick" data-on={on||undefined} aria-hidden="true">{on&&<Check/>}</span>}
    </button>
  }
  const addMusic=allowFiles
    &&<>
      <input
        type="file"
        hidden
        multiple
        ref={input}
        accept={audioFiles}
        onChange={e=>{void importFiles(Array.from(e.target.files??[]));e.target.value=""}}
      />
    <button type="button" className="jb-word" title="Your files stay on this device" onClick={()=>input.current?.click()}><Plus/>Add your music</button>
    </>;
  // Random loads a library song into the page that opened the picker. A playlist and the listener's own files have none.
  const canRandom=!!onPick&&!picks&&!filesOnly;
  function pickRandom(){
    const others=rows.filter(song=>song.index>=0&&song.id!==selectedUrl&&(!filterSong||filterSong(listeningPool[song.index])));
    if(others.length)onPick?.(randomSong(others));
  }
  const first=Math.max(0,center-7);
  const deck=view==="Flow"?shown.slice(first,center+8).map((song,i)=>tile(song,first+i)):null;
  return <section ref={root} className="jb" data-over={over||undefined} data-compact={compact||undefined} aria-label="Jukebox music picker"
    onKeyDown={e=>{
      if(e.key!=="Escape")return;
      clearTimeout(timer.current);
      // Only the details close. A sheet around the Jukebox closes with the next press.
      if(details){e.preventDefault();e.stopPropagation();closeDetails();}
    }}
    onDragOver={e=>{if(allowFiles&&e.dataTransfer.types.includes("Files")){e.preventDefault();setOver(true);setRefused(false);}}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setOver(false);}}
    onDrop={e=>{if(allowFiles&&e.dataTransfer.types.includes("Files")){e.preventDefault();setOver(false);void importFiles(Array.from(e.dataTransfer.files).filter(isAudioFile));}}}>
    {heading&&<div className="jb-head"><h2><JukeboxIcon/>{heading}</h2></div>}
    <div className="jb-picker">
      <div className="jb-tabs" role="group" aria-label="Music categories" data-arrow-keys onKeyDown={stepChoice}>{folders.map(([icon,name,hue])=>
        <button type="button" key={name} aria-pressed={tab===name} tabIndex={name===(folders.some(folder=>folder[1]===tab)?tab:"All")?0:-1}
          onClick={e=>{setTab(name);show(null);e.currentTarget.scrollIntoView({block:"nearest",inline:"nearest"});}}>
          <span className="jb-icon" style={{"--h":hue,"--s":icon==="all"?"8%":undefined} as CSSProperties}>
            <svg width="36" height="36" viewBox="0 0 48 48" aria-hidden="true">{shelfIcons[icon]}</svg>
          </span>{name} <small>{name==="All"?matches.length:matches.filter(s=>inTab(s,name)).length}</small></button>
      )}</div>
      <div className="jb-panel">
        <div className="jb-tools">
          <div className="jb-find">
          <label>
            <input
              type="search"
              value={query}
              aria-label="Search Jukebox"
              placeholder="Song or artist"
              onChange={e=>{search(e.target.value);show(null);}}
            />
          </label>
          <label className="jb-sort" title={sort} data-active={sort!=="Title"}>
            <svg viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M7 12h10M10 17h4"/>
            </svg>
              Sort
            <select
              aria-label="Sort Jukebox"
              value={sort}
              onChange={e=>{changeSort(e.target.value as typeof sorts[number]);setCursor("");setJump(null);show(null);}}
            >
              {sorts.filter((_,i)=>!filesOnly||i<2).map(x=><option key={x}>{x}</option>)}
            </select>
          </label>
          {filterTools??(canRandom&&<RandomSongButton onClick={pickRandom}/>)}
          {addMusic}
          <p className="sr-only" role="status">{result.list===list?result.text:""}</p>
          <p className="sr-only" role="status">{told?songTitle(told)+" · "+byline(told):""}</p>
          </div>
          <div className="jb-view">
          <div className="jb-switch" role="group" aria-label="Jukebox view" data-arrow-keys onKeyDown={stepChoice}>{views.map(name=>{
            const key=name==="Jukebox"?"Flow":name;
            return <button key={name} type="button" aria-label={name} title={name} aria-pressed={view===key} onClick={()=>{
              if(key!==view)keepPlace(key);
              setView(key);show(null);
              try{localStorage.setItem("yy-jukebox-view",name);}catch{/* session only */}
            }}>{name==="Jukebox"?<JukeboxIcon/>:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{viewIcons[name]}</svg>}</button>
          })}</div>
          <button type="button" aria-label="Song details on hover or press and hold" title="Song details on hover or press and hold" aria-pressed={tips} onClick={()=>{clearTimeout(timer.current);show(null);setTips(!tips);
            try{localStorage.setItem("yy-jukebox-details",tips?"off":"on");}catch{/* session only */}}}><Info/></button>
          <button type="button" aria-label="Waveform covers" title="Show waveforms on all covers. Missing artwork always uses a waveform." aria-pressed={wave} onClick={()=>setWave(!wave)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="2.5"/><path d="M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21M5.6 5.6l2.5 2.5M15.9 15.9l2.5 2.5M5.6 18.4l2.5-2.5M15.9 8.1l2.5-2.5"/></svg>
          </button>
          {view==="Large covers" ? <div className="jb-switch jb-size" role="group" aria-label="Album cover size" data-arrow-keys onKeyDown={stepChoice}>
            {gridSizes.map(size=><button key={size} type="button" aria-label={size} title={size+" covers"} aria-pressed={gridSize===size}
              onClick={()=>{
                keepPlace(view);
                setGridSize(size);
                try{localStorage.setItem(gridKey,size);}catch{/* session only */}
              }}><span>{size.charAt(0)}<span>{size.slice(1)}</span></span></button>)}
          </div> : null}
          </div>
        </div>
        {allowFiles&&(filesOnly||tab==="Your Music")
          &&<div className="jb-options">
            <small className="jb-note">Your files stay on this device.{shown.length>0&&" You can also drop them here."}</small>
          </div>}
        {refused&&<small role="status">No song file found. You can drop MP3, WAV, FLAC, M4A, MP4, OGG and other audio files.</small>}
        {!alphabetical&&votesFailed&&<small role="status">Votes unavailable. Sorted by title.</small>}
        {sort==="Community ranking"&&!votesFailed&&!ranking.size
          &&<small role="status">No community ratings available. Sorted by title.</small>}
        {sort==="My votes"&&!votesFailed&&!Object.keys(ratings).length
          &&<small role="status">No votes yet. Your upvotes will appear first.</small>}
        {wave && <div className="jb-wheel-key" aria-label="Tuning wheel colors">
          <span>Bass</span><span>Mids</span><span>Presence</span><span>Treble</span>
          <small><span>Tuning wheel colors · </span>Longer spokes show louder peaks.</small>
        </div>}
        <div className="jb-browser">
        <div
          key={view+tab+query+sort}
          ref={stage}
          className="jb-stage"
          data-view={view}
          data-size={gridSize}
          role={view==="Flow"?undefined:"group"}
          aria-label={view==="Flow"?undefined:"Browse songs with arrow keys"}
          data-arrow-keys={view==="Flow"?undefined:true}
          onKeyDown={walk}
          onScroll={e=>{if(view!=="Flow"&&e.target===e.currentTarget)followScroll(e.currentTarget);}}
        >
          {!shown.length
            ?<p>{empty}</p>
            :view==="Flow"?<>
            <div className="jb-title">
              <strong>{songTitle(front)}</strong>
              <small>{byline(front)}</small>
            </div>
            <div className="jb-deck" tabIndex={0} role="group" aria-label="Browse covers with arrow keys" data-arrow-keys data-space-key
              onKeyDown={e=>{
                if((e.key==="Enter"||e.key===" ")&&e.target===e.currentTarget){e.preventDefault();choose(front);}
                else if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){
                  e.preventDefault();e.currentTarget.focus({preventScroll:true});
                  browse(e.key==="Home"?0:e.key==="End"?shown.length-1:center+(e.key==="ArrowRight"?1:-1));
                }
              }}
              onWheel={e=>{
                if(Math.abs(e.deltaX)<=Math.abs(e.deltaY)||e.timeStamp-wheelAt.current<90)return;
                wheelAt.current=e.timeStamp;
                browse(center+Math.sign(e.deltaX),true);
              }}
              onDragStart={e=>e.preventDefault()}
              onPointerDown={e=>{if(e.isPrimary){drag.current={x:e.clientX,at:center};held.current=false;}}}
              onPointerMove={e=>{
                const from=drag.current;
                if(!from||!e.isPrimary||!e.buttons)return;
                const dx=from.x-e.clientX;
                if(Math.abs(dx)<12)return;
                e.currentTarget.setPointerCapture(e.pointerId);held.current=true;clearTimeout(timer.current);show(null);
                browse(Math.max(0,Math.min(shown.length-1,from.at+Math.round(dx/72))),true);
              }}
              onPointerUp={()=>{drag.current=null;clearTimeout(timer.current);}}
                onPointerCancel={()=>{drag.current=null;clearTimeout(timer.current);}}
              >
              {deck}
            </div>
            <div className="jb-browse">
              <button type="button" aria-disabled={center===0} aria-label="Previous cover" onClick={()=>browse(center-1)}><ChevronLeft/></button>
              <small>{center+1} of {shown.length}</small>
              <button type="button" aria-disabled={center===shown.length-1} aria-label="Next cover" onClick={()=>browse(center+1)}><ChevronRight/></button>
            </div>
          </>:shown.map((song,i)=>tile(song,i))}
        </div>
        {(rows.length>0||!filesOnly)
          &&<div
            className="jb-letters"
            role="group"
            aria-label={sort==="Artist"?"Jump to an artist by letter":"Jump to a song by letter"}
            data-arrow-keys
            onKeyDown={stepChoice}
          onPointerMove={e=>{
            // Sliding a finger or a held mouse along the strip jumps as it passes each letter.
            if(!e.buttons&&e.pointerType==="mouse")return;
            const next=(document.elementFromPoint(e.clientX,e.clientY) as HTMLElement|null)?.dataset.jump;
            if(next&&next!==letter&&present.has(next))goTo(next,true);
          }}
            onPointerDown={e=>{
              if((e.target as Element).hasPointerCapture?.(e.pointerId))(e.target as Element).releasePointerCapture(e.pointerId);
            }}
          >
          {letters.filter(name=>name!=="#"||numbered).map(name=><button key={name} type="button" data-jump={name} disabled={!present.has(name)}
            tabIndex={name===(letter&&present.has(letter)?letter:letters.find(row=>present.has(row)))?0:-1}
            aria-label={name==="#"?"Numbers and symbols":name} aria-current={name===letter||undefined} onClick={()=>goTo(name)}><span>{name}</span></button>)}
        </div>}</div>
        {details&&<div id={detailsId} className="jb-info" role="group" aria-label="Song details">
          <strong>{songTitle(details)}</strong>
          <dl>{[
            ["Music",isAiMusic(details.url) ? aiMusicNote : ""],["Artist",details.artist],["Album",details.album],["Genre",details.genre],
            ["Length",details.duration?clock(details.duration):""],["File",details.file?.name??details.filename],
            ["Vote",ratings[details.id]==="keep"?"Upvoted":ratings[details.id]==="pass"?"Downvoted":""],
          ].map(([label,value])=>value&&value!=="-"?<div key={label}><dt>{label}</dt><dd>{value}</dd></div>:null)}</dl>
          <button type="button" aria-label="Close song details" onClick={closeDetails}><X/></button>
        </div>}
      </div>
    </div>
    {current&&<><div className="jb-now">
    {onPick && !picks && !inUse && <small className="jb-preview-note">Preview only · Choose “{action}” to switch.</small>}
    <div className="jb-song"><div>
      <button className="jb-locate" type="button" aria-label="Show loaded song in browser" title="Show loaded song" onClick={()=>{
        clearTimeout(settle.current);
        setTab(current.own&&!filesOnly?"Your Music":"All");search("");setCursor(current.id);show(null);
        requestAnimationFrame(()=>{
          const item=root.current?.querySelector<HTMLButtonElement>("[data-jb-song][data-loaded]");
          item?.focus({preventScroll:true});item?.scrollIntoView({block:"nearest",inline:"nearest"});
        });
      }}><Artwork song={current} wave={wave} local={current.file?localWaves.get(current.file):undefined}/></button>
      <strong>{songTitle(current)}</strong>
      {current.own?<div className="jb-own-meta"><small>{current.artist}</small>
        <select aria-label="Genre for this song" title="Genre for this song, for this visit" value={localGenres.get(current.id)??""}
          onChange={event=>{
            const value=event.currentTarget.value;
            setLocalGenres(previous=>{
              const updated=new Map(previous);
              if(value)updated.set(current.id,value);else updated.delete(current.id);
              return updated;
            });
          }}>
          <option value="">
            {(own.find(row=>row.file===current.file)??files?.find(row=>row.file===current.file))?.genre||"Genre"}
          </option>
          {genres.map(([,name])=><option value={name} key={name}>{name}</option>)}
        </select>
      </div>:<small>{current.artist} · {current.genre}</small>}</div>
      <button type="button" aria-label="Song details" aria-expanded={!!details} aria-controls={details?detailsId:undefined} onClick={e=>{detailsOpener.current=e.currentTarget;show(details?null:current);}}><Info/></button>
      <button type="button" aria-label="Favorite" title="Favorite" aria-pressed={stars.includes(current.id)} onClick={()=>star(current)}><Star fill={stars.includes(current.id)?"currentColor":"none"}/></button>
      {current.index>=0
        &&<div className="jb-switch jb-rate" role="group" aria-label="Rate this song">
          <span className="jb-vote-label" aria-hidden="true">Rate</span>
          {([["keep","Upvote",ThumbsUp],["pass","Downvote",ThumbsDown]] as const).map(([choice,label,Icon])=>
        <button type="button" key={choice} aria-label={label} title={choice==="keep"?"I like this song":"Skip this song in my Random"} disabled={!voting.ready} aria-disabled={!!voting.saving} aria-pressed={ratings[current.id]===choice} onClick={()=>{if(!voting.saving)void voting.rate(current.id,choice);}}><Icon/></button>)}
        </div>}
      {onPick
        &&<button type="button" className="jb-use" disabled={!usable} aria-disabled={inUse} title={usable?undefined:"This recording cannot be used here"} onClick={()=>{if(!inUse)onPick(current);}}>{picks?picks.includes(current.id)?"Remove from playlist":"Add to playlist":inUse?"In use":action}</button>}
    </div>
    {voting.message&&<p className="jb-rated" role="status">{voting.message}</p>}
    <Transport pendingChoice={!inUse && usable && !picks && current.id === auditioned ? pendingChoice : undefined} tools={playerTools} output={output} onSound={onSound} cancelBrowse={()=>{
      clearTimeout(settle.current);
      setAuditioned(current.id);
      if(!queue.current.length && shown.includes(current))queue.current=shown.map(song=>song.id);
    }}
      onWave={setLocalWaves}
      volume={volume}
      setVolume={setVolume}
      zoom={zoom}
      setZoom={setZoom}
      amount={dynamics}
      setAmount={setDynamics}
      key={current.id}
      song={current}
      request={request.id===current.id?request:undefined}
      mode={mode}
      setMode={value=>{
        setMode(value);
        try { localStorage.setItem("yy-jukebox-behavior",value); } catch { /* This visit only. */ }
      }}
      order={order}
      changeOrder={changeOrder}
      next={step}
      compact={compact}
      expanded={expanded}
      expand={expand}
    />
    </div>
    {playerPanel}
    {current.index>=0 && recordingDetails?.(listeningPool[current.index])}</>}
    {!songVotes&&loadedVotes.dialog}
  </section>
}

/** At its end a button keeps the focus, so it is aria-disabled instead of disabled. */
function DynamicsStep({up,disabled,end,step}:{up:boolean;disabled:boolean;end:boolean;step:()=>void}){
  const timer=useRef(0),repeated=useRef(false);
  const stop=()=>clearTimeout(timer.current);
  useEffect(()=>stop,[]);
  return <button type="button" disabled={disabled} aria-disabled={end} aria-label={up?"Expand dynamics":"Compress dynamics"}
    onPointerDown={event=>{
      if(!event.isPrimary||event.button!==0)return;
      const el=event.currentTarget;
      stop();repeated.current=false;
      function advance(){
        if(el.matches(":disabled,[aria-disabled=true]")||!el.isConnected)return;
        repeated.current=true;
        el.click();
        timer.current=window.setTimeout(advance,110);
      }
      timer.current=window.setTimeout(advance,420);
    }}
    onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onBlur={stop}
    onClick={e=>{if(!e.detail||!repeated.current)step();}}>
    {up?<Plus/>:<Minus/>}
  </button>;
}

function Transport({
  pendingChoice,
  tools,
  output,
  onSound,
  cancelBrowse,
  onWave,
  song,
  request,
  mode,
  setMode,
  order,
  changeOrder,
  next,
  compact,
  expanded,
  expand,
  volume,
  setVolume,
  zoom:wanted,
  setZoom,
  amount,
  setAmount
}:{
  tools?:ReactNode;
  pendingChoice?:JukeboxProps["pendingChoice"];
  cancelBrowse:()=>void;
  output?:JukeboxProps["output"];
  onSound?:JukeboxProps["onSound"];
  onWave: React.Dispatch<React.SetStateAction<Map<File,Wave>>>;
  song:Song; request?:{seq:number;mode:string}; mode:string; setMode:(value:string)=>void;
  order:Order; changeOrder:(value:Order)=>void; next:(dir:number,auto?:boolean)=>void;
  /** With `compact` the waveform shows only while `expanded`. */
  compact:boolean; expanded:boolean; expand:(value:boolean)=>void;
  volume:number;setVolume:(n:number)=>void;
  zoom:number;setZoom:(n:number)=>void;
  amount:number;setAmount:(n:number)=>void;
}){
  const audio=useRef<HTMLAudioElement>(null),ctx=useRef<AudioContext|null>(null);
  const level=useRef<GainNode|null>(null),fx=useRef<{input:AudioNode;node:AudioWorkletNode}|null>(null);
  const fade=useRef<ReturnType<typeof attachPauseFade>|null>(null);
  const pause=useCallback(()=>{if(fade.current)void fade.current.pause();else audio.current?.pause();},[]);
  const [playing,setPlaying]=useState(false),[position,time]=useState(0),[duration,length]=useState(song.duration||0);
  const [loop,repeat]=useState(false);
  /** The part being looped, or the part Preview is playing. Only a loop is drawn on the waveform. */
  const [range,highlight]=useState<LoopRange|null>(null);
  const [analysis,setAnalysis]=useState<Pick<TrackAnalysis,"waveform">|null>(null);
  const [error,report]=useState(""),[noDynamics,setNoDynamics]=useState(false),[ready,setReady]=useState(false),[peaks,setPeaks]=useState<SongPeaks>();
  const measures=!!onSound;
  useEffect(()=>{onSound?.({changed:amount!==0,peaks});},[amount,peaks,onSound]);
  const previewEnd=useRef(0), answered=useRef<typeof request>(undefined);
  /** Another player or leaving the page also ends a start that still waits for its song. */
  const giveWay=useEffectEvent(()=>{answered.current=request;});
  // Freeze this exact preview while the listener decides, including a start still waiting for metadata.
  useEffect(() => {
    if (!pendingChoice) return;
    pendingChoice({ song, pause: () => { cancelBrowse(); answered.current = request; pause(); } });
    return () => pendingChoice(null);
  }, [pendingChoice, song, cancelBrowse, request, pause]);
  const lastPosition=useRef(0);
  const resumeAt=useRef<number|null>(null);
  useEffect(()=>{
    const el=audio.current!;
    let live=true;
    const blob=song.file?URL.createObjectURL(song.file):undefined;
    lastPosition.current=0;
    resumeAt.current=null;
    el.src=blob||song.fileUrl||"";
    const analyze=()=>{
      const file=song.file;
      if(!file||!canAnalyzePreview(file,el.duration))return;
      void localPreviewWaveform(file,()=>live,measures?setPeaks:undefined).then(result=>{
        if(!live||!result)return;
        setAnalysis(result);
        onWave(previous=>{
          if(previous.get(file)===result.waveform)return previous;
          const next=new Map(previous);
          next.set(file,result.waveform);
          while(next.size>16)next.delete(next.keys().next().value!);
          return next;
        });
      }).catch(()=>{if(live)report("Waveform unavailable. You can still try Play.");});
    };
    if(song.file)el.addEventListener("loadedmetadata",analyze,{once:true});
    const yieldTo=(event:Event)=>{if(event.target!==el){giveWay();pause();}};
    const hidden=()=>{if(document.hidden){giveWay();pause();}};
    document.addEventListener("play",yieldTo,true);
    window.addEventListener(TUNING_PLAYBACK_EVENT,yieldTo);
    document.addEventListener("visibilitychange",hidden);
    return ()=>{
      window.removeEventListener(TUNING_PLAYBACK_EVENT,yieldTo);
      live=false;
        el.removeEventListener("loadedmetadata",analyze);
        document.removeEventListener("play",yieldTo,true);
        document.removeEventListener("visibilitychange",hidden);
      fade.current?.dispose();fade.current=null;
      el.pause();el.removeAttribute("src");el.load();if(blob)URL.revokeObjectURL(blob);
      if(ctx.current)closeWithDynamics(ctx.current,fx.current?.input,fx.current?.node);
      ctx.current=null;fx.current=null;level.current=null;
    }
  },[song.file,song.fileUrl,onWave,measures,pause]);
  // An iPhone ignores the volume of an audio element, so a gain node carries it as soon as there is one.
  useEffect(()=>{
    if(level.current)level.current.gain.setTargetAtTime(volume,level.current.context.currentTime,.015);
    else if(audio.current)audio.current.volume=volume;
  },[volume]);
  useEffect(()=>{fx.current?.node.port.postMessage({amount});},[amount,ready]);
  async function start(el:HTMLAudioElement){
    // Media elements hide the HTTP status. Retry only on an explicit play
    // action after failure, preserving the position without a polling loop.
    if(el.error && song.fileUrl){
      resumeAt.current=el.currentTime||lastPosition.current||position;
      el.load();
    }
    document.querySelectorAll("audio,video").forEach(node=>{if(node!==el)(node as HTMLMediaElement).pause();});
    window.dispatchEvent(new Event("yy-jukebox-start"));
    window.dispatchEvent(new Event(EQ_COMPARISON_PLAY_EVENT));
    try{
      if(!ctx.current&&window.AudioContext){
        const context=new AudioContext();
        ctx.current=context;
        const source=context.createMediaElementSource(el), gain=context.createGain();
        gain.gain.value=volume;el.volume=1;level.current=gain;
        fade.current=attachPauseFade(el,context);
        gain.connect(fade.current.node);
        fade.current.output.connect(output?.(context,song.index>=0?listeningPool[song.index]:undefined)??earStage(context,"both",context.destination).input);
        source.connect(gain);
        if(!context.audioWorklet)setNoDynamics(true);
        void context.audioWorklet?.addModule("/dynamic-range-worklet.js").then(()=>{
          if(ctx.current!==context)return;
          const node=new AudioWorkletNode(context,"target-dynamic-range",{outputChannelCount:[2]});
          node.onprocessorerror=()=>{source.disconnect();source.connect(gain);fx.current=null;setReady(false);setNoDynamics(true);setAmount(0);};
          node.port.start(); // The worklet reports its meter all the time. Nothing here reads it, so it must not pile up.
          source.disconnect();source.connect(node).connect(gain);fx.current={input:source,node};setReady(true);
        }).catch(()=>{if(ctx.current===context){setAmount(0);setNoDynamics(true);}});
      }
      fade.current?.end();
      await Promise.all([ctx.current?.resume(),el.play()]);
    }catch(e){
      if(audio.current===el && !(e instanceof DOMException&&e.name==="AbortError"))report("Couldn’t start audio. Press Play or choose another recording.");
    }
  }
  const startSelection=useEffectEvent((el:HTMLAudioElement)=>{void start(el);});
  // The server sends this button with the page, so it can be pressed before the player runs. public/theme-init.js notes that press.
  const early=useSyncExternalStore(never,()=>false,()=>true), startedEarly=useRef(-Infinity);
  const playEarly=useEffectEvent(()=>{
    startedEarly.current=performance.now();
    cancelBrowse();
    void start(audio.current!);
    // Some browsers only allow sound while they handle a press. There this one comes too late, so ask for another.
    window.setTimeout(()=>{
      if(ctx.current?.state!=="suspended"||!audio.current||audio.current.paused)return;
      audio.current.pause();
      report("Press Play to hear the song.");
    },1000);
  });
  useEffect(()=>{
    const note=document.documentElement.dataset;
    if(early&&"earlyPlay" in note||note.earlyPlay==="next")note.earlyPlay="jukebox";
    if(note.earlyPlay!=="jukebox")return;
    const wait=window.setTimeout(()=>{
      if(!("earlyPlay" in note))return;
      delete note.earlyPlay;
      if(!document.hidden)playEarly();
    });
    return ()=>{
      clearTimeout(wait);
      if(note.earlyPlay!=="jukebox")return;
      // The page may replace this player at once with the song its link names, and that one takes the note. A player opened later must not.
      note.earlyPlay="next";
      window.setTimeout(()=>{if(note.earlyPlay==="next")delete note.earlyPlay;});
    };
  },[early]);
  const curated=useCuratedWaveform(song.fileUrl);
  const wave=song.fileUrl?curated:analysis, previewWave=wave?.waveform;
  const previewSource=useRef(previewWave);
  useEffect(()=>{previewSource.current=previewWave;},[previewWave]);
  useEffect(()=>{
    if(request){audio.current!.pause();previewEnd.current=0;}
  },[request]);
  // Preview starts at the strongest part, so it needs the waveform first. Play pressed in the meantime comes before it.
  const waiting=request?.mode==="Preview"&&!!song.fileUrl&&curated===undefined;
  useEffect(()=>{
    const el=audio.current!;
    if(!request||waiting||answered.current===request)return;
    function apply(){
      if(!request||answered.current===request||!Number.isFinite(el.duration))return;
      answered.current=request;
      const sample=request.mode==="Preview", startAt=sample?previewStart(previewSource.current,el.duration):0;
      previewEnd.current=sample?Math.min(el.duration,startAt+15):0;
      el.currentTime=startAt;time(startAt);
      highlight(sample?{start:startAt,end:previewEnd.current}:null);
      repeat(false);
      if(request.mode!=="Off")startSelection(el);
    }
    if(el.readyState)apply();else el.addEventListener("loadedmetadata",apply,{once:true});
    return ()=>el.removeEventListener("loadedmetadata",apply);
  },[request,waiting]);
  useEffect(()=>{
    if(!playing)return;
    const el=audio.current!;
    const timer=window.setInterval(()=>{
      if(loop&&range){if(!el.seeking&&(el.currentTime>=range.end||el.currentTime<range.start-.1))el.currentTime=range.start;}
      else if(!loop&&previewEnd.current&&el.currentTime>=previewEnd.current){pause();previewEnd.current=0;}
      if(el.readyState>=1 && !el.error && resumeAt.current===null){
        // The clock shows whole seconds, and the waveform asks the song itself.
        const now=el.currentTime, turned=Math.floor(now)!==Math.floor(lastPosition.current);
        lastPosition.current=now;
        if(turned)time(now);
      }
    },50);
    return ()=>clearInterval(timer);
  },[playing,loop,range,pause]);
  /** A place, a loop or a mode chosen while the song still waits comes before it. The song keeps its promise to play, unless Off was chosen. */
  function answer(play:boolean){
    if(!request||answered.current===request)return;
    answered.current=request;
    if(play&&request.mode!=="Off")void start(audio.current!);
  }
  const adjust=(value:number)=>setAmount(Math.max(-1,Math.min(1,Math.round(value*10)/10)));
  function seek(n:number){
    const el=audio.current;if(!el)return;
    previewEnd.current=0;
    el.currentTime=insideLoop(loop?range:null,n);time(el.currentTime);
    answer(true);
  }
  /** Dragging across the waveform or pressing Loop repeats that part; null removes it. */
  function chooseLoop(next:LoopRange|null){
    const el=audio.current;
    previewEnd.current=0;highlight(next);repeat(!!next);
    if(el&&next&&insideLoop(next,el.currentTime)!==el.currentTime){el.currentTime=next.start;time(next.start);}
    answer(true);
  }
  const max=song.file&&analysis?256:8, zoom=Math.min(wanted,max);
  return <div className="jb-player" data-expanded={expanded}>
    <audio preload="metadata" ref={audio} onPlay={()=>{setPlaying(true);report("");}} onPause={e=>{setPlaying(false);if(resumeAt.current===null)time(e.currentTarget.currentTime);}}
      onLoadedMetadata={e=>{
        const el=e.currentTarget;
        if(resumeAt.current!==null && Number.isFinite(el.duration)){
          el.currentTime=Math.min(resumeAt.current,el.duration);
          time(el.currentTime);
          resumeAt.current=null;
        }
      }}
      onDurationChange={e=>{if(Number.isFinite(e.currentTarget.duration))length(e.currentTarget.duration);}}
      onError={()=>{
        setPlaying(false);
        report(
          song.fileUrl
            ?"Playback interrupted. Wait a minute, then press Play to resume."
            :"This recording could not load. Choose another track."
        );
      }}
      onEnded={e=>{
        if(loop){e.currentTarget.currentTime=range?.start??0;void start(e.currentTarget);}else if(mode==="Autoplay")next(1,true);
      }}
      />
    <div className="jb-before-wave">
      <div className="jb-behavior">
        <span>On selection</span>
        <div className="jb-switch" aria-label="When selecting a recording" role="group" data-arrow-keys onKeyDown={stepChoice}>
          {["Off","Preview","Autoplay"].map(m=><button type="button" key={m} title={m==="Preview"?"Play 15 seconds":m==="Off"?"Load without playing":"Play this song and continue"} aria-pressed={mode===m} onClick={()=>{
            if(m===mode)return;
            setMode(m);
            if(m==="Off"){answer(false);previewEnd.current=0;pause();}
            if(m==="Autoplay"){previewEnd.current=0;answer(true);}
            if(m==="Preview" && !loop){
              const el=audio.current!;
              if(!el.paused || (request && request.mode!=="Off" && answered.current!==request)){
                previewEnd.current=el.currentTime+15;
                answer(true);
              }
            }
          }}>{m==="Preview"?"Preview 15s":m}</button>)}
        </div>
      </div>
      <LoopToggle
        className="jb-passage"
        loop={loop?range:null}
        disabled={duration<=0}
        onToggle={()=>chooseLoop(loop?null:range??loopAt(audio.current?.currentTime??position,duration))}
      />
    </div>
    <TrackWaveform
      deferDetail
      showLevelKey
      compact
      hideHeading
      hideZoom
      playing={playing&&(expanded||!compact)}
      getPlaybackPosition={()=>audio.current?.currentTime??position}
      sourceUrl={song.fileUrl} analysis={wave??null}
      placeholder={!song.fileUrl?undefined:curated===undefined?"Loading waveform…":"Waveform unavailable"}
      duration={duration} position={position} onSeek={seek} dynamicRange={amount} onDynamicRangeChange={adjust}
      zoom={zoom} onZoom={setZoom} maxZoom={max} passage={loop?range:null} onLoopChange={chooseLoop}/>
    <div className="jb-controls" data-expanded={expanded}>
      <div className="jb-main">
        <button type="button" aria-label="Previous song" onClick={()=>next(-1)}><SkipBack/></button>
        <button type="button" className="jb-play" data-early={early||undefined} aria-label={playing?"Pause Jukebox":"Play Jukebox"} onClick={()=>{
          delete document.documentElement.dataset.earlyPlay;
          cancelBrowse();answered.current=request;const el=audio.current!; if(el.paused){previewEnd.current=0;void start(el);}
          // The second half of a double click must not stop what the first one started.
          else if(performance.now()-startedEarly.current>600)pause();
        }}>{playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</button>
        <button type="button" aria-label="Next song" onClick={()=>next(1)}><SkipForward/></button>
        <span className="jb-time">{clock(position)} / {clock(duration)}</span>
        <label>
          <Volume2/>
          <input
            aria-label="Jukebox volume"
            type="range"
            min={0}
            max={1}
            step={.01}
            value={volume}
            aria-valuetext={`${Math.round(volume*100)}%`}
            onChange={e=>setVolume(+e.target.value)}
          />
        </label>
        <button type="button" className="jb-options" aria-label="Player options" aria-expanded={expanded} onClick={()=>expand(!expanded)}><SlidersHorizontal/></button>
      </div>
      <div className="jb-switch jb-order">
        <button type="button" title="Shuffle the selected queue" aria-label="Shuffle" aria-pressed={order==="shuffle"} onClick={()=>changeOrder("shuffle")}><Shuffle/>Shuffle</button>
        <button type="button" title="Random from library" aria-pressed={order==="random"} onClick={()=>changeOrder("random")}><Dices/>Random</button>
      </div>
      <div className="jb-switch jb-zoom" role="group" aria-label="Waveform zoom">
        <button type="button" aria-label="Zoom out" aria-disabled={zoom<=1} onClick={()=>{if(zoom>1)setZoom(zoom/2);}}><Minus/></button>
        <span>Zoom {zoom}×</span>
        <button type="button" aria-label="Zoom in" aria-disabled={zoom>=max} onClick={()=>{if(zoom<max)setZoom(zoom*2);}}><Plus/></button>
      </div>
      <div
        className="jb-switch"
        role="group"
        aria-label="Playback dynamics"
        title={ready?"Jukebox playback only":"Play to enable dynamics"}
      >
        <DynamicsStep up={false} disabled={!ready} end={amount<=-1} step={()=>adjust(amount-.1)}/>
        <button type="button" aria-disabled={!amount} aria-label={`Dynamics ${Math.round(amount*100)}%, reset to zero`} title="Reset playback dynamics" onClick={()=>adjust(0)}>Dynamics {Math.round(amount*100)}%</button>
        <DynamicsStep up disabled={!ready} end={amount>=1} step={()=>adjust(amount+.1)}/>
      </div>
      {tools}
      <EarSetup/>
    </div>
    {order!=="sequential"
      &&<small>{order==="shuffle"?"Shuffle plays the queue without repeats.":"Random picks from the entire library."}</small>}
    {error&&<p role="status">{error}</p>}
    {noDynamics&&<p role="status">Dynamics couldn’t load. The music plays without it.</p>}
  </div>
}
