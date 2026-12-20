"use client";
import JukeboxButton from "@/components/jukebox-button";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AlignJustify, ArrowUpDown, Check, FolderOpen, LayoutGrid, LayoutList, Library, Music, Search, Upload } from "lucide-react";
import { byTitle as byText } from "@/lib/search";
import { musicDisplayTitle } from "@/lib/music-display";
import { adminMusicChoices } from "@/lib/admin-test-store";
import { musicVoteOrder, musicVoteLabel, rankMusic, type MusicChoice, type MusicCounts } from "@/lib/music-preferences";
import { Select } from "@/components/kit";
import { Cover } from "@/components/music-cover";
import "./music-list.css";

/** "url" identifies a library recording in the community votes. The listener's own files have none. */
export type MusicRow = { file?: File; title: string; artist: string; versionLabel?: string; art?: Blob; own?: boolean; url?: string };
const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
/** How the song list is drawn. The button steps through these in order, and the choice is kept on this device. */
const VIEWS = [
  { id: "small", name: "Small covers", icon: LayoutList },
  { id: "large", name: "Large covers", icon: LayoutGrid },
  { id: "text", name: "Text only", icon: AlignJustify },
] as const;
type View = typeof VIEWS[number]["id"];
const VIEW_KEY = "guided-tuning-music-view-v1";
const SORTS = [["title", "Title A to Z"], ["artist", "Artist A to Z"], ["mine", "My votes"], ["votes", "Community ranking"]] as const;
type Sort = typeof SORTS[number][0];
const SORT_KEY = "guided-tuning-music-sort-v1";
// "#" stands for names that start with a number or a symbol. It comes last, as those names do in an alphabetical list.
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"];
/** The strip letter a name files under. Accents are dropped, and anything that is not a letter goes under #. */
const letterOf = (text: string) => { const first = text.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "")[0]?.toUpperCase() ?? ""; return first >= "A" && first <= "Z" ? first : "#"; };

/**
 * Choosing the music to tune with: one search over the listener's own songs and the library, as a list with covers.
 * The list is always visible, so a song is one click away, and the chosen one is marked.
 */
/**
 * The music list every listening tool shares. "selected" is one song's place in "rows"; "many" turns the list into
 * tick boxes for a playlist. Without "onAdd" the list offers no upload.
 */
export default function MusicList({ rows, selected = -1, many, disabled = false, heading = "Music to listen to", addLabel = "Add your own music", note, controlKey, onSelect, onAdd }: {
  rows: readonly MusicRow[]; selected?: number; many?: readonly number[]; disabled?: boolean; heading?: string; addLabel?: string; note?: string;
  /** A steady name for each row's button, for pages that put the keyboard focus back after redrawing the list. */
  controlKey?: (index: number) => string;
  onSelect: (index: number) => void; onAdd?: (files: File[]) => void;
}) {
  const picked = (index: number) => many ? many.includes(index) : index === selected;
  const id = useId(), picker = useRef<HTMLInputElement>(null), scroller = useRef<HTMLDivElement>(null);
  /** A letter chosen on the strip, waiting for the list to be drawn in alphabetical order. */
  const [jump, setJump] = useState<{ letter: string; turn: number } | null>(null);
  const [query, setQuery] = useState(""), [over, setOver] = useState(false), [view, setView] = useState<View>("small");
  const [ratings, setRatings] = useState<Record<string, MusicChoice>>({});
  const [sort, setSort] = useState<Sort>("title"), [votes, setVotes] = useState<MusicCounts | null>(null), [votesFailed, setVotesFailed] = useState(false);
  useEffect(() => {
    try {
      const kept = localStorage.getItem(VIEW_KEY), order = localStorage.getItem(SORT_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Read browser-only storage after hydration.
      if (VIEWS.some(item => item.id === kept)) setView(kept as View);
      if (SORTS.some(item => item[0] === order)) setSort(order as Sort);
    } catch { /* The defaults are used. */ }
  }, []);
  // The community votes are read once, the first time they are needed.
  useEffect(() => {
    if ((sort !== "votes" && sort !== "mine") || votes || votesFailed) return;
    let stopped = false;
    fetch("/api/music-votes", { cache: "no-store" }).then(async response => {
      const result = await response.json() as { byTrack?: MusicCounts; mine?: Record<string, MusicChoice>; testOnly?: boolean };
      if (!response.ok || !result.byTrack) throw Error("No votes");
      if (!stopped) { setVotes(result.byTrack); setRatings(result.testOnly ? adminMusicChoices() : result.mine ?? {}); }
    }).catch(() => { if (!stopped) setVotesFailed(true); });
    return () => { stopped = true; };
  }, [sort, votes, votesFailed]);
  function changeSort(value: Sort) { setSort(value); try { localStorage.setItem(SORT_KEY, value); } catch { /* The order still changes for this visit. */ } }
  const at = VIEWS.findIndex(item => item.id === view), next = VIEWS[(at + 1) % VIEWS.length], ViewIcon = VIEWS[at].icon;
  function stepView() { setView(next.id); try { localStorage.setItem(VIEW_KEY, next.id); } catch { /* The view still changes for this visit. */ } }
  const shown = useMemo(() => {
    const words = plain(query).trim().split(/\s+/).filter(Boolean);
    return rows.map((row, index) => ({ row, index })).filter(({ row }) => {
      if (!words.length) return true;
      const label = plain(`${musicDisplayTitle(row.title)} ${row.artist} ${row.versionLabel ?? ""}`);
      return words.every(word => label.includes(word));
    });
  }, [rows, query]);
  type Item = typeof shown[number];
  const title = (item: Item) => musicDisplayTitle(item.row.title);
  const rated = (item: Item) => { const count = item.row.url ? votes?.[item.row.url] : undefined; return count && count.keep + count.pass > 0 ? count : null; };
  // Keep search and vote sorting out of playback-time renders on every listening screen.
  const ranking = useMemo(() => {
    const places = new Map<string, number>();
    if (votes) rankMusic(rows.filter((row): row is MusicRow & { url: string } => !!row.url && (votes[row.url]?.keep ?? 0) + (votes[row.url]?.pass ?? 0) > 0), votes)
      .forEach((row, index) => { if (!places.has(row.url)) places.set(row.url, index); });
    return places;
  }, [rows, votes]);
  const place = (item: Item) => item.row.url ? ranking.get(item.row.url) ?? Infinity : Infinity;
  const { mine, library, present, numbered } = useMemo(() => {
    const place = (item: Item) => item.row.url ? ranking.get(item.row.url) ?? Infinity : Infinity;
    const title = (item: Item) => musicDisplayTitle(item.row.title);
    const byName = (a: Item, b: Item) => byText(title(a), title(b)) || byText(a.row.artist, b.row.artist);
    const score = (item: Item) => musicVoteOrder(ratings[item.row.url ?? ""]);
    const ordered = (items: Item[]) => items.sort((a, b) => {
      if (sort === "artist") return byText(a.row.artist,b.row.artist) || byName(a,b);
      if (sort === "votes") return place(a) - place(b) || byName(a,b);
      if (sort === "mine") return score(a) - score(b) || byName(a,b);
      return byName(a,b);
    });
    const mine = ordered(shown.filter(item => item.row.own)), library = ordered(shown.filter(item => !item.row.own));
    const letter = (row: MusicRow) => letterOf(sort === "artist" ? row.artist : musicDisplayTitle(row.title));
    return { mine, library, present: new Set([...mine, ...library].map(item => letter(item.row))), numbered: rows.some(row => letter(row) === "#") };
  }, [rows, shown, sort, ranking, ratings]);
  const chosen = rows[selected];
  const filed = (item: Item) => letterOf(sort === "artist" ? item.row.artist : title(item));
  useEffect(() => {
    const box = scroller.current, row = jump && box?.querySelector<HTMLElement>(`li[data-letter="${jump.letter}"]`);
    if (!box || !row) return;
    const heading = box.querySelector<HTMLElement>("h3")?.offsetHeight ?? 0;
    box.scrollTop += row.getBoundingClientRect().top - box.getBoundingClientRect().top - heading - 4;
  }, [jump, sort]);
  /** The strip works on an alphabetical list, so a letter picked in another order switches to Title A to Z first. */
  function goTo(letter: string) {
    if (sort !== "title" && sort !== "artist") changeSort("title");
    setJump(old => ({ letter, turn: (old?.turn ?? 0) + 1 }));
  }
  const list = (items: typeof shown) => items.map(({ row, index }) => <li key={index} data-letter={filed({ row, index })}>
    <button type="button" aria-pressed={picked(index)} data-music-control={controlKey?.(index)} disabled={disabled} onClick={() => onSelect(index)}>
      {view !== "text" && <Cover row={row} size={view === "large" ? 96 : 40} fluid={view === "large"}/>}
      <span className="yy-music-text"><strong>{musicDisplayTitle(row.title, row.url)}{row.versionLabel ? ` · ${row.versionLabel}` : ""}</strong><small>{sort === "mine" && row.url && !row.own ? musicVoteLabel(ratings[row.url])+" · " : ""}{row.artist}{sort === "votes" && rated({ row, index }) ? ` · #${place({ row, index }) + 1} · ${rated({ row, index })!.keep} up, ${rated({ row, index })!.pass} down` : ""}</small></span>
      {many ? <span className="yy-music-box" aria-hidden="true">{picked(index) && <Check size={16}/>}</span> : picked(index) && <Check size={18} aria-hidden="true"/>}
    </button></li>);
  return <section className="yy-music" aria-labelledby={id} data-over={over || undefined}
    onDragOver={event => { if (onAdd && !disabled && event.dataTransfer.types.includes("Files")) { event.preventDefault(); setOver(true); } }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }}
    onDrop={event => { if (disabled || !onAdd) return; event.preventDefault(); setOver(false); onAdd(Array.from(event.dataTransfer.files).filter(file => file.type.startsWith("audio/") || /\.(wav|mp3|flac|m4a|aac|ogg|opus)$/i.test(file.name))); }}>
    <h2 id={id} className="yy-music-label"><Music size={20} aria-hidden="true"/>{heading}<JukeboxButton disabled={disabled} files={rows} allowFiles={!!onAdd} selectedUrl={chosen?.url} selectedFile={chosen?.file} action={many?"Toggle song":"Use song"} onPick={song=>{
      const index=rows.findIndex(row=>song.file?("file" in row && row.file===song.file):row.url===song.url);
      if(index>=0)onSelect(index);
      else if(song.file)onAdd?.([song.file]);
    }}/></h2>
    {!many && <div className="yy-music-now">{chosen ? <><Cover row={chosen} eager size={88}/>
      <p><small>{chosen.own ? "Your music" : "From the library"}</small><strong>{musicDisplayTitle(chosen.title, chosen.url)}</strong><span>{chosen.artist}</span></p></>
      : <p><strong>No song chosen yet</strong><span>{onAdd ? "Pick one below, or add your own." : "Pick one below."}</span></p>}</div>}
    <div className="yy-music-tools">
      <label className="yy-music-search"><Search size={16} aria-hidden="true"/><input type="search" aria-label="Search songs or artists" placeholder="Search songs or artists" autoComplete="off" value={query} onChange={event => setQuery(event.target.value)}/></label>
      <label className="yy-music-sort"><ArrowUpDown size={16} aria-hidden="true"/><span className="sr-only">Sort songs</span>
        <Select value={sort} onChange={event => changeSort(event.target.value as Sort)}>{SORTS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</Select></label>
      <button type="button" className="yy-music-view" title={`${VIEWS[at].name}. Switch to ${next.name.toLowerCase()}`} aria-label={`Song list view: ${VIEWS[at].name.toLowerCase()}. Switch to ${next.name.toLowerCase()}`} onClick={stepView}><ViewIcon size={20} aria-hidden="true"/></button>
      {onAdd && <><button type="button" className="yy-music-add" disabled={disabled} onClick={() => picker.current?.click()}><Upload size={18} aria-hidden="true"/>{addLabel}</button>
      <input ref={picker} type="file" hidden multiple accept="audio/*,.wav,.mp3,.flac,.m4a,.aac,.ogg,.opus" onChange={event => { onAdd(Array.from(event.target.files ?? [])); event.target.value = ""; }}/></>}
    </div>
    <div className="yy-music-body">
    <div className="yy-music-list" role="group" aria-label="Songs" data-view={view} ref={scroller}>
      {mine.length > 0 && <><h3 className="yy-music-label"><FolderOpen size={16} aria-hidden="true"/>Your music</h3><ul>{list(mine)}</ul></>}
      {library.length > 0 && <><h3 className="yy-music-label"><Library size={16} aria-hidden="true"/>Library</h3><ul>{list(library)}</ul></>}
      {!shown.length && <p role="status">No songs match. Try another title or artist.</p>}
      {(sort === "votes" || sort === "mine") && votesFailed && <p role="status">Votes unavailable. Sorted by title.</p>}
      {sort === "mine" && votes && !Object.keys(ratings).length && <p role="status">No votes yet. Your upvotes will appear first.</p>}
    </div>
    <div className="yy-music-letters" role="group" aria-label={sort === "artist" ? "Jump to an artist by letter" : "Jump to a song by letter"}
      onPointerMove={event => {
        // Sliding a finger or a held mouse along the strip jumps as it passes each letter.
        if (!event.buttons && event.pointerType === "mouse") return;
        const letter = (document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null)?.dataset.jump;
        if (letter && letter !== jump?.letter && (sort === "title" || sort === "artist") && present.has(letter)) goTo(letter);
      }}>
      {LETTERS.filter(letter => letter !== "#" || numbered).map(letter => { const there = sort !== "title" && sort !== "artist" || present.has(letter);
        return <button key={letter} type="button" data-jump={letter} disabled={!there} aria-label={letter === "#" ? "Numbers and symbols" : letter} aria-current={jump?.letter === letter && (sort === "title" || sort === "artist") || undefined} onClick={() => goTo(letter)}>{letter}</button>; })}
    </div></div>
    {(note ?? (onAdd ? "You can also drop audio files here. Your own files stay on this device, and a cover shows when the file has one." : "")) && <p className="yy-music-note">{note ?? "You can also drop audio files here. Your own files stay on this device, and a cover shows when the file has one."}</p>}
  </section>;
}
