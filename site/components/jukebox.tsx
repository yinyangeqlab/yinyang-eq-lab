"use client";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, Dices, Info, Minus, Pause, Play, Plus, Shuffle, SkipBack, SkipForward, SlidersHorizontal, Star, ThumbsDown, ThumbsUp, Volume2, X } from "lucide-react";
import { JukeboxIcon, RandomSongButton } from "./jukebox-button";
import { shelfIcons, viewIcons } from "./jukebox-icons";
import { listeningPool, type MusicCandidate } from "@/lib/music-catalog";
import { musicVoteOrder, musicVoteLabel, rankMusic } from "@/lib/music-preferences";
import { byTitle } from "@/lib/search";
import { aiMusicNote, isAiMusic, musicDisplayTitle } from "@/lib/music-display";
import { TUNING_PLAYBACK_EVENT } from "@/lib/tuning-playback-owner";
import { useOwnMusic } from "@/lib/use-own-music";
import { curatedWaveform } from "@/lib/curated-waveforms";
import type { TrackAnalysis } from "@/lib/loudness";
import { canAnalyzePreview, localPreviewWaveform } from "@/lib/local-preview-waveform";
import { START_VOLUME, type SongPeaks } from "@/lib/song-peaks";
import { EQ_COMPARISON_PLAY_EVENT } from "@/lib/blind-eq-audio";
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
const gridSizes = ["Small", "Medium", "Large"] as const;
const gridKey = "yy-jukebox-grid-size";
const favKey="yy-jukebox-stars-v1";
const sortKey="yy-jukebox-sort";
const sorts=["Title","Artist","My votes","Unrated first","Community ranking"] as const;
const audioFiles="audio/*,.mp3,.wav,.flac,.m4a,.aac,.acc,.ogg,.oga,.opus,.webm,.aif,.aiff,.alac,.wma,.caf,.mka,.mp4";
// Some systems give a dropped file no type, so its name counts too.
const isAudioFile=(file:File)=>file.type.startsWith("audio/")
  ||/\.(mp3|wav|flac|m4a|aac|acc|ogg|oga|opus|aif|aiff|alac|wma|caf|mka)$/i.test(file.name);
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
  selectedFile?:File;
  files?:readonly {title:string;artist:string;album?:string;genre?:string;file?:File;art?:Blob;own?:boolean}[];
  filesOnly?:boolean;
  allowFiles?:boolean;
  addFiles?:ReturnType<typeof useOwnMusic>["add"];
  onPick?:(song:Song)=>void;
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
  title:musicDisplayTitle(track.title)+(track.versionLabel?" · "+track.versionLabel:"")
}));
const songTitle = (song: Song) => isAiMusic(song.url) ? "[AI] "+song.title : song.title;
const titleOrder = (a:Song,b:Song) => byTitle(a.title,b.title) || byTitle(a.artist,b.artist);
const firstTitle = [...library].sort(titleOrder)[0];
export const firstJukeboxTrack = firstTitle?.filename;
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

function spokes(data: Wave | undefined) {
  if (!data) return "";
  const peaks = peakBins(data, 48);
  const top = Math.max(.01, ...peaks);
  return peaks.map((peak, i) => {
    const a = i / 48 * Math.PI * 2 - Math.PI / 2;
    const point = (r: number) => [(50 + Math.cos(a) * r).toFixed(1), (50 + Math.sin(a) * r).toFixed(1)].join(" ");
    return `M${point(17)}L${point(21 + Math.round(peak / top * 15) / 15 * 25)}`;
  }).join("");
}

function Artwork({song, wave, local}: {song: Song; wave: boolean; local?: Wave}) {
  const id = useId();
  const data = song.fileUrl ? curatedWaveform(song.fileUrl)?.waveform : local;
  const path = useMemo(() => spokes(data), [data]);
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
  selectedFile,
  files,
  filesOnly=false,
  allowFiles=true,
  addFiles,
  onPick,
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
  const [localGenres,setLocalGenres]=useState<Map<string,string>>(()=>new Map());
  const input=useRef<HTMLInputElement>(null);
  const [id,setId]=useState(selectedFile?fileId(selectedFile):selectedUrl??(filesOnly?"":firstTitle?.id??""));
  const [cursor,setCursor]=useState(id);
  const [following,setFollowing]=useState(selectedUrl);
  const root=useRef<HTMLElement>(null);
  const queue=useRef<string[]>([]);
  const [expanded,expand]=useState(!compact);
  const [query,search]=useState(""),[tab,setTab]=useState("All"),[sort,setSort]=useState<typeof sorts[number]>("Title");
  const [jump,setJump]=useState<{id:string;letter:string;turn:number}|null>(null),[over,setOver]=useState(false);
  // The song at the top of a cover or text list, and the list it belongs to. The letter strip marks its letter.
  const [top,setTop]=useState({list:"",id:""}),placed=useRef(-1);
  const stage=useRef<HTMLDivElement>(null);
  const [view,setView]=useState<string>("Flow"), [wave,setWave]=useState(false);
  const [gridSize,setGridSize]=useState<typeof gridSizes[number]>("Medium");
  const [stars,setStars]=useState<string[]>([]);
  const [volume,setVolume]=useState(START_VOLUME);
  const [mode,setMode]=useState("Preview"),[order,setOrder]=useState<Order>("sequential");
  const [request,setRequest]=useState<{id:string;mode:string;seq:number}>({id:"",mode:"Off",seq:0});
  // The player may still be choosing its song when this opens. Follow it until the listener browses or plays something.
  if(following!==selectedUrl){
    setFollowing(selectedUrl);
    if(selectedUrl&&!selectedFile&&cursor===id&&!request.id&&!query){setId(selectedUrl);setCursor(selectedUrl);}
  }
  const [details,show]=useState<Song|null>(null),timer=useRef<number>(0),held=useRef(false);
  const drag=useRef<{x:number;at:number}|null>(null);
  const [tips,setTips]=useState(true);
  const loadedVotes=useSongVotes(!songVotes&&!filesOnly);
  const voting=songVotes??loadedVotes,votes=voting.byTrack,ratings=voting.mine,votesFailed=voting.failed;
  const wheelAt=useRef(-Infinity),settle=useRef(0);
  const heard=useRef(new Set<string>()),trail=useRef<string[]>([]);
  const [localWaves,setLocalWaves]=useState<Map<File,Wave>>(()=>new Map());

  useEffect(()=>{
    let active=true;
    void Promise.resolve().then(()=>{
      if(!active)return;
      try{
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
  const ranking=useMemo(()=>{
    const by=votes??{};
    return new Map(rankMusic(listeningPool.filter(t=>by[t.url]?.keep+by[t.url]?.pass>0),by).map((x,i)=>[x.url,i+1]));
  },[votes]);
  const inTab=(song:Song,name:string)=>name==="All"
    ||(name==="Favorites"?stars.includes(song.id):name==="Playlist"?!!picks?.includes(song.id):song.groups.includes(name));
  const matches=useMemo(()=>{
    const terms=clean(query).trim().split(/\s+/).filter(Boolean);
    if(!terms.length&&!filterSong)return rows;
    return rows.filter(song=>{
      if(filterSong&&(song.index<0||!filterSong(listeningPool[song.index])))return false;
      if(!terms.length)return true;
      const text=clean([songTitle(song),song.artist,song.album,song.genre,listeningPool[song.index]?.focus,...song.groups].join(" "));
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
  // Browsing can yield zero matches. Only an explicit pick replaces the queue.
  const current=rows.find(s=>s.id===id)??rows[0];
  const usable=!current||!filterSong||current.index<0||filterSong(listeningPool[current.index]);
  const inUse=!!current&&!picks&&(selectedFile?current.file===selectedFile:current.id===selectedUrl);
  const center=Math.max(0,shown.findIndex(s=>s.id===cursor));
  const front=shown[center];
  function votePrefix(song:Song){
    if(sort==="My votes"&&!song.own)return musicVoteLabel(ratings[song.id])+" · ";
    const tally=votes?.[song.id];
    return sort==="Community ranking"&&tally&&ranking.has(song.id)?`#${ranking.get(song.id)} · ${tally.keep} up, ${tally.pass} down · `:"";
  }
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
  function goTo(value:string){
    const song=(alphabetical?shown:[...shown].sort(titleOrder)).find(row=>filed(row)===value);
    if(!song)return;
    clearTimeout(settle.current);clearTimeout(timer.current);show(null);
    if(!alphabetical)changeSort("Title");
    setCursor(song.id);
    setTop({list:listOf(view,alphabetical?sort:"Title"),id:song.id});
    setJump(old=>({id:song.id,letter:value,turn:(old?.turn??0)+1}));
  }
  const isPlaying=()=>root.current?.querySelector("audio")?.paused===false;
  useEffect(()=>{
    const cancel=()=>{clearTimeout(settle.current);clearTimeout(timer.current);};
    document.addEventListener("visibilitychange",cancel);
    return ()=>{cancel();document.removeEventListener("visibilitychange",cancel);};
  },[shown,view,mode]);
  function load(song:Song,play:string,follow:boolean){
    clearTimeout(settle.current);
    if(follow){clearTimeout(timer.current);show(null);setCursor(song.id);}
    setId(song.id);
    setRequest(old=>({id:song.id,mode:play,seq:old.seq+1}));
  }
  function select(song:Song){
    queue.current=shown.map(s=>s.id);
    heard.current.clear();
    trail.current=[];
    load(song,mode,true);
  }
  function choose(song:Song){select(song);if(picks)onPick?.(song);}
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
  async function importFiles(list:File[]){
    const added=await (addFiles??add)(list);
    if(added.length){
      const key=fileId(added[0].file);
      setCursor(key);setTab(filesOnly?"All":"Your Music");search("");
      if(!isPlaying()){clearTimeout(settle.current);setId(key);queue.current=[];trail.current=[];heard.current.clear();}
    }
  }
  function browse(index:number){
    if(index<0||index>=shown.length||index===center)return;
    const song=shown[index];
    clearTimeout(settle.current);clearTimeout(timer.current);show(null);setCursor(song.id);
    if(mode!=="Off"&&song!==current&&!isPlaying()){
      settle.current=window.setTimeout(()=>{if(!isPlaying()&&!drag.current)select(song);},650);
    }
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
      tabIndex={view==="Flow"&&distance!==0?-1:0} style={style}
      onFocus={e=>{if(e.currentTarget.matches(":focus-visible"))info(song.id,400);}}
      onBlur={()=>{clearTimeout(timer.current);show(null);}}
      onKeyDown={e=>{if(e.key==="Escape"){clearTimeout(timer.current);show(null);e.preventDefault();}}}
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
        <small>{votePrefix(song)}{song.artist}{song.album&&" · "+song.album}</small>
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
    onDragOver={e=>{if(allowFiles&&e.dataTransfer.types.includes("Files")){e.preventDefault();setOver(true);}}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setOver(false);}}
    onDrop={e=>{if(allowFiles){e.preventDefault();setOver(false);void importFiles(Array.from(e.dataTransfer.files).filter(isAudioFile));}}}>
    {heading&&<div className="jb-head"><h2><JukeboxIcon/>{heading}</h2></div>}
    <div className="jb-picker">
      <div className="jb-tabs" role="group" aria-label="Music categories" onKeyDown={stepChoice}>{categories.map(([icon,name,hue])=>{
        const count=name==="All"?matches.length:matches.filter(s=>inTab(s,name)).length;
        return count||rows.some(s=>s.groups.includes(name))||["All","Favorites","Playlist","Your Music"].includes(name)
          ?<button type="button" key={name} aria-pressed={tab===name} onClick={e=>{setTab(name);show(null);e.currentTarget.scrollIntoView({block:"nearest",inline:"nearest"});}}>
          <span className="jb-icon" style={{"--h":hue,"--s":icon==="all"?"8%":undefined} as CSSProperties}>
            <svg width="36" height="36" viewBox="0 0 48 48" aria-hidden="true">{shelfIcons[icon]}</svg>
          </span>{name} <small>{count}</small></button>:null;
      })}</div>
      <div className="jb-panel">
        <div className="jb-tools">
          <div className="jb-find">
          <label>
            <input
              type="search"
              value={query}
              aria-label="Search Jukebox"
              placeholder="Search songs or artists"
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
          </div>
          <div className="jb-view">
          <div className="jb-switch" role="group" aria-label="Jukebox view" onKeyDown={stepChoice}>{views.map(name=>{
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
          {view==="Large covers" ? <div className="jb-switch jb-size" role="group" aria-label="Album cover size" onKeyDown={stepChoice}>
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
        {!alphabetical&&votesFailed&&<small role="status">Votes unavailable. Sorted by title.</small>}
        {sort==="Community ranking"&&!votesFailed&&!ranking.size
          &&<small role="status">No community ratings available. Sorted by title.</small>}
        {sort==="My votes"&&!votesFailed&&!Object.keys(ratings).length
          &&<small role="status">No votes yet. Your upvotes will appear first.</small>}
        {wave && <div className="jb-wheel-key" aria-label="Tuning wheel colors">
          <span>Bass</span><span>Mids</span><span>Presence</span><span>Treble</span>
          <small>Tuning wheel colors · Longer spokes show louder peaks.</small>
        </div>}
        <div className="jb-browser">
        <div
          key={view+tab+query+sort}
          ref={stage}
          className="jb-stage"
          data-view={view}
          data-size={gridSize}
          onScroll={e=>{if(view!=="Flow"&&e.target===e.currentTarget)followScroll(e.currentTarget);}}
        >
          {!shown.length
            ?<p role="status">
              {query
                ?"No matching songs."
                :tab==="Favorites"
                  ?"Star a recording to add it here."
                  :tab==="Playlist"?"Press a cover to add it to your playlist.":"Drop songs here, or press Add your music."}
            </p>
            :view==="Flow"?<>
            <div className="jb-title">
              <strong>{songTitle(front)}</strong>
              <small>{votePrefix(front)}{front.artist}{front.album&&" · "+front.album}</small>
            </div>
            <div className="jb-deck" tabIndex={0} role="group" aria-label="Browse covers with arrow keys"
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
                browse(center+Math.sign(e.deltaX));
              }}
              onDragStart={e=>e.preventDefault()}
              onPointerDown={e=>{if(e.isPrimary){drag.current={x:e.clientX,at:center};held.current=false;}}}
              onPointerMove={e=>{
                const from=drag.current;
                if(!from||!e.isPrimary||!e.buttons)return;
                const dx=from.x-e.clientX;
                if(Math.abs(dx)<12)return;
                e.currentTarget.setPointerCapture(e.pointerId);held.current=true;clearTimeout(timer.current);show(null);
                browse(Math.max(0,Math.min(shown.length-1,from.at+Math.round(dx/72))));
              }}
              onPointerUp={()=>{drag.current=null;clearTimeout(timer.current);}}
                onPointerCancel={()=>{drag.current=null;clearTimeout(timer.current);}}
              >
              {deck}
            </div>
            <div className="jb-browse">
              <button type="button" disabled={center===0} aria-label="Previous cover" onClick={()=>browse(center-1)}><ChevronLeft/></button>
              <small>{center+1} of {shown.length}</small>
              <button type="button" disabled={center===shown.length-1} aria-label="Next cover" onClick={()=>browse(center+1)}><ChevronRight/></button>
            </div>
          </>:shown.map((song,i)=>tile(song,i))}
        </div>
        {(rows.length>0||!filesOnly)
          &&<div
            className="jb-letters"
            role="group"
            aria-label={sort==="Artist"?"Jump to an artist by letter":"Jump to a song by letter"}
            onKeyDown={stepChoice}
          onPointerMove={e=>{
            // Sliding a finger or a held mouse along the strip jumps as it passes each letter.
            if(!e.buttons&&e.pointerType==="mouse")return;
            const next=(document.elementFromPoint(e.clientX,e.clientY) as HTMLElement|null)?.dataset.jump;
            if(next&&next!==letter&&present.has(next))goTo(next);
          }}
            onPointerDown={e=>{
              if((e.target as Element).hasPointerCapture?.(e.pointerId))(e.target as Element).releasePointerCapture(e.pointerId);
            }}
          >
          {letters.filter(name=>name!=="#"||numbered).map(name=><button key={name} type="button" data-jump={name} disabled={!present.has(name)}
            tabIndex={name===(letter&&present.has(letter)?letter:letters.find(row=>present.has(row)))?0:-1}
            aria-label={name==="#"?"Numbers and symbols":name} aria-current={name===letter||undefined} onClick={()=>goTo(name)}><span>{name}</span></button>)}
        </div>}</div>
        {details&&<aside className="jb-info" role="status">
          <strong>{songTitle(details)}</strong>
          <dl>{[
            ["Music",isAiMusic(details.url) ? aiMusicNote : ""],["Artist",details.artist],["Album",details.album],["Genre",details.genre],
            ["Length",details.duration?clock(details.duration):""],["File",details.file?.name??details.filename],
            ["Vote",ratings[details.id]==="keep"?"Upvoted":ratings[details.id]==="pass"?"Downvoted":""],
          ].map(([label,value])=>value&&value!=="-"?<div key={label}><dt>{label}</dt><dd>{value}</dd></div>:null)}</dl>
          <button type="button" aria-label="Close song details" onClick={()=>show(null)}><X/></button>
        </aside>}
      </div>
    </div>
    {current&&<><div className="jb-now"><div className="jb-song"><div>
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
            {(own.find(row=>row.file===current.file)??files?.find(row=>row.file===current.file))?.genre||"Choose genre"}
          </option>
          {genres.map(([,name])=><option value={name} key={name}>{name}</option>)}
        </select>
      </div>:<small>{current.artist} · {current.genre}</small>}</div>
      <button type="button" aria-label="Song details" onClick={()=>show(details?null:current)}><Info/></button>
      <button type="button" aria-label="Favorite" title="Favorite" aria-pressed={stars.includes(current.id)} onClick={()=>star(current)}><Star fill={stars.includes(current.id)?"currentColor":"none"}/></button>
      {current.index>=0
        &&<div className="jb-switch jb-rate" role="group" aria-label="Rate this song">
          <span className="jb-vote-label" aria-hidden="true">Rate</span>
          {([["keep","Upvote",ThumbsUp],["pass","Downvote",ThumbsDown]] as const).map(([choice,label,Icon])=>
        <button type="button" key={choice} aria-label={label} title={choice==="keep"?"I like this song":"Skip this song in my Random"} disabled={!voting.ready||!!voting.saving} aria-pressed={ratings[current.id]===choice} onClick={()=>void voting.rate(current.id,choice)}><Icon/></button>)}
        </div>}
      {onPick
        &&<button type="button" className="jb-use" disabled={!usable||inUse} title={usable?undefined:"This recording cannot be used here"} onClick={()=>onPick(current)}>{picks?picks.includes(current.id)?"Remove from playlist":"Add to playlist":inUse?"In use":action}</button>}
    </div>
    {voting.message&&<p className="jb-rated" role="status">{voting.message}</p>}
    <Transport tools={playerTools} output={output} onSound={onSound} cancelBrowse={()=>{
      clearTimeout(settle.current);
      if(!queue.current.length && shown.includes(current))queue.current=shown.map(song=>song.id);
    }}
      onWave={setLocalWaves}
      volume={volume}
      setVolume={setVolume}
      key={current.id}
      song={current}
      request={request.id===current.id?request:undefined}
      mode={mode}
      setMode={setMode}
      order={order}
      changeOrder={changeOrder}
      next={step}
      expanded={expanded}
      expand={expand}
    />
    </div>
    {playerPanel}
    {current.index>=0 && recordingDetails?.(listeningPool[current.index])}</>}
    {!songVotes&&loadedVotes.dialog}
  </section>
}

function DynamicsStep({up,disabled,step}:{up:boolean;disabled:boolean;step:()=>void}){
  const timer=useRef(0),repeated=useRef(false);
  const stop=()=>clearTimeout(timer.current);
  useEffect(()=>stop,[]);
  return <button type="button" disabled={disabled} aria-label={up?"Expand dynamics":"Compress dynamics"}
    onPointerDown={event=>{
      if(!event.isPrimary||event.button!==0)return;
      const el=event.currentTarget;
      stop();repeated.current=false;
      function advance(){
        if(el.disabled||!el.isConnected)return;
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
  expanded,
  expand,
  volume,
  setVolume
}:{
  tools?:ReactNode;
  cancelBrowse:()=>void;
  output?:JukeboxProps["output"];
  onSound?:JukeboxProps["onSound"];
  onWave: React.Dispatch<React.SetStateAction<Map<File,Wave>>>;
  song:Song; request?:{seq:number;mode:string}; mode:string; setMode:(value:string)=>void;
  order:Order; changeOrder:(value:Order)=>void; next:(dir:number,auto?:boolean)=>void;
  expanded:boolean; expand:(value:boolean)=>void;
  volume:number;setVolume:(n:number)=>void;
}){
  const audio=useRef<HTMLAudioElement>(null),ctx=useRef<AudioContext|null>(null),fx=useRef<AudioWorkletNode|null>(null);
  const [playing,setPlaying]=useState(false),[position,time]=useState(0),[duration,length]=useState(song.duration||0);
  const [loop,repeat]=useState(false),[zoom,magnify]=useState(1),[amount,dynamics]=useState(0);
  /** The part being looped, or the part Preview is playing. Only a loop is drawn on the waveform. */
  const [range,highlight]=useState<LoopRange|null>(null);
  const [analysis,setAnalysis]=useState<Pick<TrackAnalysis,"waveform">|null>(null);
  const [error,report]=useState(""),[ready,setReady]=useState(false),[peaks,setPeaks]=useState<SongPeaks>();
  const measures=!!onSound;
  useEffect(()=>{onSound?.({changed:amount!==0,peaks});},[amount,peaks,onSound]);
  const previewEnd=useRef(0);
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
    const yieldTo=(event:Event)=>{if(event.target!==el)el.pause();};
    const hidden=()=>{if(document.hidden)el.pause();};
    document.addEventListener("play",yieldTo,true);
    window.addEventListener(TUNING_PLAYBACK_EVENT,yieldTo);
    document.addEventListener("visibilitychange",hidden);
    return ()=>{
      window.removeEventListener(TUNING_PLAYBACK_EVENT,yieldTo);
      live=false;
        el.removeEventListener("loadedmetadata",analyze);
        document.removeEventListener("play",yieldTo,true);
        document.removeEventListener("visibilitychange",hidden);
      el.pause();el.removeAttribute("src");el.load();if(blob)URL.revokeObjectURL(blob);
      void ctx.current?.close();ctx.current=null;fx.current=null;
    }
  },[song.file,song.fileUrl,onWave,measures]);
  useEffect(()=>{if(audio.current)audio.current.volume=volume;},[volume]);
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
        const source=context.createMediaElementSource(el);
        const destination=output?.(context,song.index>=0?listeningPool[song.index]:undefined)??context.destination;
        source.connect(destination);
        void context.audioWorklet?.addModule("/dynamic-range-worklet.js").then(()=>{
          if(ctx.current!==context)return;
          const node=new AudioWorkletNode(context,"target-dynamic-range",{outputChannelCount:[2]});
          node.onprocessorerror=()=>{source.disconnect();source.connect(destination);fx.current=null;setReady(false);dynamics(0);};
          source.disconnect();source.connect(node).connect(destination);fx.current=node;setReady(true);
        }).catch(()=>{if(ctx.current===context)report("Dynamics unavailable in this browser.");});
      }
      await Promise.all([ctx.current?.resume(),el.play()]);
    }catch(e){
      if(audio.current===el && !(e instanceof DOMException&&e.name==="AbortError"))report("Couldn’t start audio. Press Play or choose another recording.");
    }
  }
  const startSelection=useEffectEvent((el:HTMLAudioElement)=>{void start(el);});
  const previewWave=song.fileUrl?curatedWaveform(song.fileUrl)?.waveform:analysis?.waveform;
  const previewSource=useRef(previewWave);
  useEffect(()=>{previewSource.current=previewWave;},[previewWave]);
  useEffect(()=>{
    const el=audio.current!;
    if(!request)return;
    el.pause();previewEnd.current=0;
    function apply(){
      if(!request||!Number.isFinite(el.duration))return;
      const sample=request.mode==="Preview", startAt=sample?previewStart(previewSource.current,el.duration):0;
      previewEnd.current=sample?Math.min(el.duration,startAt+15):0;
      el.currentTime=startAt;time(startAt);
      highlight(sample?{start:startAt,end:previewEnd.current}:null);
      repeat(false);
      if(request.mode!=="Off")startSelection(el);
    }
    if(el.readyState)apply();else el.addEventListener("loadedmetadata",apply,{once:true});
    return ()=>el.removeEventListener("loadedmetadata",apply);
  },[request]);
  useEffect(()=>{
    if(!playing)return;
    const el=audio.current!;
    const timer=window.setInterval(()=>{
      if(loop&&range){if(!el.seeking&&(el.currentTime>=range.end||el.currentTime<range.start-.1))el.currentTime=range.start;}
      else if(!loop&&previewEnd.current&&el.currentTime>=previewEnd.current){el.pause();previewEnd.current=0;}
      if(el.readyState>=1 && !el.error && resumeAt.current===null){
        lastPosition.current=el.currentTime;
        time(el.currentTime);
      }
    },50);
    return ()=>clearInterval(timer);
  },[playing,loop,range]);
  function adjust(value:number){
    const n=Math.max(-1,Math.min(1,Math.round(value*10)/10));
    dynamics(n);fx.current?.port.postMessage({amount:n});
  }
  function seek(n:number){
    const el=audio.current;if(!el)return;
    previewEnd.current=0;
    el.currentTime=insideLoop(loop?range:null,n);time(el.currentTime);
  }
  /** Dragging across the waveform or pressing Loop repeats that part; null removes it. */
  function chooseLoop(next:LoopRange|null){
    const el=audio.current;
    previewEnd.current=0;highlight(next);repeat(!!next);
    if(el&&next&&insideLoop(next,el.currentTime)!==el.currentTime){el.currentTime=next.start;time(next.start);}
  }
  const max=song.file&&analysis?256:8;
  return <div className="jb-player" data-expanded={expanded}>
    <audio preload="metadata" ref={audio} onPlay={()=>{setPlaying(true);report("");}} onPause={()=>setPlaying(false)}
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
        <div className="jb-switch" aria-label="When selecting a recording" role="group" onKeyDown={stepChoice}>
          {["Off","Preview","Autoplay"].map(m=><button type="button" key={m} title={m==="Preview"?"Play 15 seconds":m==="Off"?"Load without playing":"Play this song and continue"} aria-pressed={mode===m} onClick={()=>{setMode(m);previewEnd.current=0;}}>{m}</button>)}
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
      playing={playing}
      getPlaybackPosition={()=>audio.current?.currentTime??position}
      sourceUrl={song.fileUrl} analysis={song.fileUrl?curatedWaveform(song.fileUrl):analysis}
      duration={duration} position={position} onSeek={seek} dynamicRange={amount} onDynamicRangeChange={adjust}
      zoom={zoom} onZoom={magnify} maxZoom={max} passage={loop?range:null} onLoopChange={chooseLoop}/>
    <div className="jb-controls" data-expanded={expanded}>
      <div className="jb-main">
        <button type="button" aria-label="Previous song" onClick={()=>next(-1)}><SkipBack/></button>
        <button type="button" className="jb-play" aria-label={playing?"Pause Jukebox":"Play Jukebox"} onClick={()=>{
          cancelBrowse();const el=audio.current!; if(el.paused){previewEnd.current=0;void start(el);}else el.pause();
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
        <button type="button" aria-label="Zoom out" disabled={zoom<=1} onClick={()=>magnify(zoom/2)}><Minus/></button>
        <span>Zoom {zoom}×</span>
        <button type="button" aria-label="Zoom in" disabled={zoom>=max} onClick={()=>magnify(zoom*2)}><Plus/></button>
      </div>
      <div
        className="jb-switch"
        role="group"
        aria-label="Playback dynamics"
        title={ready?"Jukebox playback only":"Play to enable dynamics"}
      >
        <DynamicsStep up={false} disabled={!ready||amount<=-1} step={()=>adjust(amount-.1)}/>
        <button type="button" disabled={!amount} aria-label={`Dynamics ${Math.round(amount*100)}%, reset to zero`} title="Reset playback dynamics" onClick={()=>adjust(0)}>Dynamics {Math.round(amount*100)}%</button>
        <DynamicsStep up disabled={!ready||amount>=1} step={()=>adjust(amount+.1)}/>
      </div>
      {tools}
    </div>
    {order!=="sequential"
      &&<small>{order==="shuffle"?"Shuffle plays the queue without repeats.":"Random picks from the entire library."}</small>}
    {error&&<p role="status">{error}</p>}
  </div>
}
