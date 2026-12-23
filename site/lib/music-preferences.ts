export type MusicChoice = "keep" | "pass";
// One current decision per recording. No numerical personal score is implied.
export const musicVoteOrder = (choice?: MusicChoice) => choice === "keep" ? -1 : choice === "pass" ? 1 : 0;
export const musicVoteLabel = (choice?: MusicChoice) => choice === "keep" ? "Upvoted" : choice === "pass" ? "Downvoted" : "Unrated";
export type MusicCounts = Record<string, { keep: number; pass: number }>;
type Candidate = { url: string; songFamily?: string };

/** Lower endpoint of the 95% Wilson interval for the share of upvotes.
 * A small number of early votes provides less evidence than a larger sample. */
export function musicRankScore({ keep, pass }: MusicCounts[string]) {
  const total = keep + pass;
  if (!keep) return 0;
  const p = keep / total, z = 1.96, z2 = z * z;
  return (p + z2 / (2 * total) - z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total))
    / (1 + z2 / total);
}

export function rankMusic<T extends Candidate>(tracks: readonly T[], counts: MusicCounts): T[] {
  // Score each rated version once. Unrated songs stay available in library order.
  return tracks.map(track => {
    const votes = counts[track.url];
    const score = votes && votes.keep + votes.pass > 0 ? musicRankScore(votes) : -1;
    return { track, score, upvotes: votes?.keep ?? 0 };
  }).sort((a, b) => b.score - a.score || b.upvotes - a.upvotes ||
    (a.score < 0 ? 0 : a.track.url.localeCompare(b.track.url))).map(row => row.track);
}

// Unrated recordings have no community position, matching the Listening Pool page.
export function musicCommunityRank<T extends Candidate>(tracks: readonly T[], counts: MusicCounts, url: string) {
  const ranked = rankMusic(tracks.filter(track => (counts[track.url]?.keep ?? 0) + (counts[track.url]?.pass ?? 0) > 0), counts);
  const index = ranked.findIndex(track => track.url === url);
  return index < 0 ? null : { position: index + 1, total: ranked.length, ...counts[url] };
}

/** The recordings one listener downvoted. */
export function ownDownvotes(choices: Readonly<Record<string, MusicChoice | undefined>>): Set<string> {
  return new Set(Object.keys(choices).filter(url => choices[url] === "pass"));
}

/**
 * The recordings one listener can be given: everything except their own downvotes, unless that would leave
 * nothing. Votes are tallied for everyone, but only the listener's own downvotes change what they hear;
 * community tallies and other listeners' votes never do.
 */
export function withoutOwnDownvotes<T extends Candidate>(tracks: readonly T[], choices: Readonly<Record<string, MusicChoice | undefined>>): T[] {
  const own = ownDownvotes(choices), kept = tracks.filter(track => !own.has(track.url));
  return kept.length ? kept : [...tracks];
}

/** The listener's votes as the Library page last cached them in this browser, for use before the server answers. Read only. */
export function rememberedMusicChoices(): Record<string, MusicChoice> {
  try {
    const saved = JSON.parse(localStorage.getItem("target-lab-music-shortlist-v1") || "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(saved).filter(([, value]) => value === "keep" || value === "pass")) as Record<string, MusicChoice>;
  } catch { return {}; }
}

/** Sent when a vote is saved in this browser only, so the other players and pickers on the page show it. */
export const SONG_VOTES_CHANGED = "yinyang-song-votes-changed";
/** The listener's own votes. A shared account's votes come from the server; everyone else's are kept in this browser. */
export function ownSongVotes(account: Record<string, MusicChoice> | undefined, shared: boolean): Record<string, MusicChoice> {
  if (shared) return account ?? {};
  try { if (localStorage.getItem("target-lab-music-shortlist-v1") === null) return { ...account }; } catch { return { ...account }; }
  return rememberedMusicChoices();
}
export function rememberSongVotes(votes: Record<string, MusicChoice>): boolean {
  try { localStorage.setItem("target-lab-music-shortlist-v1", JSON.stringify(votes)); return true; } catch { return false; }
}

// Each cycle visits every song family once, choosing a version uniformly.
// Community ratings and review flags never change eligibility or selection probability. A listener's own
// downvotes are taken out before this runs (withoutOwnDownvotes), for that listener only.
export function musicRotation<T extends Candidate>(tracks: readonly T[], _counts: MusicCounts = {}, random = Math.random): T[] {
  const families = new Map<string, T[]>();
  for (const track of tracks) {
    const key = track.songFamily || track.url;
    const family = families.get(key) ?? [];
    family.push(track); families.set(key, family);
  }
  const pool = [...families.values()].map(versions => versions[Math.floor(random() * versions.length)]);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

export function musicReview(counts = { keep: 0, pass: 0 }) {
  const total = counts.keep + counts.pass;
  const p = total ? counts.keep / total : 0;
  const z = 1.959963984540054;
  const upper = total ? (p + z*z/(2*total) + z*Math.sqrt(p*(1-p)/total + z*z/(4*total*total))) / (1+z*z/total) : 1;
  return { total, upper, flagged: total >= 50 && upper < .4 };
}

// Fixed gain only. A common lower target preserves peaks for version comparisons.
export function playbackTarget(tracks: readonly { integrated_lufs?: number; true_peak_dbtp?: number }[], target = -16) {
  return Math.min(target, ...tracks.flatMap(t => Number.isFinite(t.integrated_lufs) && Number.isFinite(t.true_peak_dbtp) ? [t.integrated_lufs! - 1 - t.true_peak_dbtp!] : []));
}
export function playbackGain(lufs: number | undefined, target = -16) {
  return Number.isFinite(lufs) ? 10 ** ((target - lufs!) / 20) : 1;
}
