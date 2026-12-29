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

/** The places of rated songs in ranked order. Songs with equal scores and upvotes share one: only their address puts one first. */
export function musicPlaces<T extends Candidate>(ranked: readonly T[], counts: MusicCounts): number[] {
  const places: number[] = [];
  for (const [index, { url }] of ranked.entries()) {
    const votes = counts[url], before = counts[ranked[index - 1]?.url];
    places.push(before && before.keep === votes.keep && musicRankScore(before) === musicRankScore(votes) ? places[index - 1] : index + 1);
  }
  return places;
}

// Unrated recordings have no community position, matching the Listening Pool page.
export function musicCommunityRank<T extends Candidate>(tracks: readonly T[], counts: MusicCounts, url: string) {
  const ranked = rankMusic(tracks.filter(track => (counts[track.url]?.keep ?? 0) + (counts[track.url]?.pass ?? 0) > 0), counts);
  const index = ranked.findIndex(track => track.url === url);
  return index < 0 ? null : { position: musicPlaces(ranked, counts)[index], total: ranked.length, ...counts[url] };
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

type Votes = Record<string, MusicChoice>;
const OWN_VOTES = "target-lab-music-shortlist-v1";
/** For each song what this browser last saw in the account, or "here" when the listener decided on it in this browser. The
 *  notes tell a vote the account never had from one that was taken back on another device or in My Data, and a vote removed
 *  here from one this browser does not know yet. Never synced: every browser sees the account for itself. */
const ACCOUNT_VOTES = "target-lab-music-account-votes-v1";
type Notes = Record<string, MusicChoice | "here">;
function stored<T extends string>(key: string, ...allowed: T[]): Record<string, T> | null {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? null : Object.fromEntries(Object.entries(JSON.parse(saved)).filter(([, value]) => allowed.includes(value as T))) as Record<string, T>;
  } catch { return null; }
}
const storedVotes = (): Votes | null => stored(OWN_VOTES, "keep", "pass");
const storedNotes = (): Notes => stored(ACCOUNT_VOTES, "keep", "pass", "here") ?? {};
function store(key: string, votes: Notes): boolean {
  // In one fixed order, so that the same votes are not a change to the saved data that browsers sync.
  try { localStorage.setItem(key, JSON.stringify(votes, Object.keys(votes).sort())); return true; } catch { return false; }
}

/** The listener's votes as they are kept in this browser, for use before the server answers. Read only. */
export function rememberedMusicChoices(): Votes { return storedVotes() ?? {}; }
let loaded: Votes | undefined;
/** The votes as the page last loaded them. An account can hold some that this browser does not have. */
export function noteOwnVotes(votes: Votes) { loaded = votes; }
/** The listener's votes, for a player that only needs to know which songs to skip. Read only. */
export const currentMusicChoices = (): Votes => loaded ?? rememberedMusicChoices();

/** Sent when a vote is saved in this browser only, so the other players and pickers on the page show it. */
export const SONG_VOTES_CHANGED = "yinyang-song-votes-changed";
/** The listener's own votes. A shared account's votes come from the server; everyone else's are kept in this browser. */
export function ownSongVotes(account: Votes | undefined, shared: boolean): Votes {
  return shared ? account ?? {} : storedVotes() ?? { ...account };
}
/** Keeps one vote, or its removal, in this browser only. Returns the listener's votes, or null when they could not be saved. */
export function keepSongVote(account: Votes | undefined, url: string, choice: MusicChoice | null): Votes | null {
  const notes: Notes = storedVotes() ? storedNotes() : { ...account }, own = ownSongVotes(account, false);
  if (choice) own[url] = choice; else delete own[url];
  if (!store(OWN_VOTES, own)) return null;
  notes[url] = "here";
  store(ACCOUNT_VOTES, notes);
  return own;
}
/** Votes in this browser that the account does not have: made before the listener shared or while sharing was off, or not
 *  accepted by the server. Nothing sends them unless the listener asks for it. */
export function unsentSongVotes(account: Votes = {}): Votes {
  const notes = storedNotes();
  // Without a note nobody can tell which of two different votes is newer, so an old one is not offered over the account's.
  return Object.fromEntries(Object.entries(rememberedMusicChoices()).filter(([url, choice]) =>
    choice !== account[url] && (notes[url] ? choice !== notes[url] : !account[url])));
}
/** Brings this browser's list up to date after the account's votes were loaded, or after the vote for `sent` was accepted.
 *  Votes the account does not have yet stay, and votes that were taken back elsewhere go. Only an accepted vote adds the
 *  account's other votes: it proves that sharing is on, which a browser can learn later than the votes. A vote that was
 *  removed here is never added again. */
export function rememberAccountVotes(account: Votes | undefined, sent?: string) {
  const own = storedVotes();
  if (!account || !own && !sent) return;
  const seen = own ? storedNotes() : {}, unsent = unsentSongVotes(account), next: Votes = {}, notes: Notes = {};
  for (const url of new Set([...Object.keys(own ?? {}), ...Object.keys(account)])) {
    const mine = own?.[url], shared = account[url];
    if (url !== sent && unsent[url]) { next[url] = unsent[url]; notes[url] = "here"; }
    else if (url !== sent && !mine && seen[url]) notes[url] = "here";
    else if (shared && (sent || mine === shared || mine && seen[url])) next[url] = notes[url] = shared;
    else if (shared && mine) next[url] = mine;
  }
  store(OWN_VOTES, next);
  store(ACCOUNT_VOTES, notes);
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
