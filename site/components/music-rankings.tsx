"use client";
import { Cover } from "@/components/music-cover";
import { useSongVotes } from "@/components/use-song-votes";
import { musicCandidates } from "@/lib/music-catalog";
import { musicDisplayTitle } from "@/lib/music-display";
import { musicPlaces, musicReview, rankMusic } from "@/lib/music-preferences";
import "./music-rankings.css";

/** The community song ranking. Anyone can read it; votes come from the thumbs in the Library and every music picker. */
export default function MusicRankings() {
  const { byTrack, failed, ready } = useSongVotes();
  const counts = byTrack ?? {};
  const ranked = rankMusic(musicCandidates.filter(track => musicReview(counts[track.url]).total > 0), counts), places = musicPlaces(ranked, counts);
  const total = (choice: "keep" | "pass") => ranked.reduce((sum, track) => sum + counts[track.url][choice], 0);
  return <section className="target-rankings-panel music-rankings" aria-labelledby="music-rankings-title">
    <div className="ranking-heading">
      <h2 id="music-rankings-title" className="research-section-title">Music Leaderboard</h2>
      <p className="ranking-lead">The songs listeners like best for testing headphones and EQs. Rate a song with the thumbs in the Library or any music picker.</p>
    </div>
    {!ready ? <p role="status">Loading ratings…</p> : failed ? <p role="status">Ratings could not be loaded. Reload the page to try again.</p>
      : !ranked.length ? <p>No ratings yet. Songs appear here as people rate them.</p> : <>
        <p className="music-ranking-total">{total("keep")} upvotes · {total("pass")} downvotes</p>
        <ol className="music-ranking-list">{ranked.map((track, index) => {
          const { keep, pass } = counts[track.url], place = places[index], shared = places.indexOf(place) !== places.lastIndexOf(place);
          return <li key={track.url}>
            <span className="music-ranking-place" aria-label={shared ? `Shared place ${place}` : `Place ${place}`}>{shared ? "=" : ""}{place}</span>
            <Cover row={track} size={44}/>
            <span className="music-ranking-song"><a href={`/music-library#candidate-${musicCandidates.indexOf(track) + 1}`}>{musicDisplayTitle(track.title, track.url)}{track.versionLabel ? ` · ${track.versionLabel}` : ""}</a><small>{track.artist}</small></span>
            <span className="music-ranking-votes">{keep} up · {pass} down</span>
          </li>;
        })}</ol></>}
    <details className="ranking-about"><summary>How ratings work</summary>
      <p>Each account has one vote per recording and can change or undo it anytime. Ratings a listener chooses not to share are kept for that listener only and are not counted here.</p>
      <p>The order uses the lower end of the 95% Wilson interval for the share of upvotes. This gives more weight to consistent support from many listeners. More upvotes break ties. Songs that are still equal share a place. Unrated recordings have no rank.</p>
      <p>Review starts at 50 current ratings from different accounts for that version. A version is marked when the upper end of its 95% Wilson confidence interval is below 40% approval. This is a prompt for human review, not an automatic removal.</p>
      <p>Shuffle and Random skip your own downvotes when another choice is available. Community scores and review flags do not remove recordings.</p>
    </details>
  </section>;
}
