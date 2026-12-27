import type { EvidenceVote } from "@/lib/ranking-evidence";
import { isRankedPassageProtocol } from "@/lib/listening-protocol";
import { rankPreferences, type RankingTarget } from "@/lib/preference-ranking";
import { curatedTracks } from "@/lib/curated-tracks";
import { fileFingerprint } from "@/lib/file-fingerprint";

const norm = (value: string | null | undefined) => (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const reasons = ["Sounds harsh", "Too bright", "Too dark", "Too muddy", "Too loud", "Too quiet"];

/** Every ranking of the research page for a set of votes. Call it once per request: it keeps the fits it has made. */
export function researchViews(approvedTargets: RankingTarget[]) {
  // Overlapping cohort, protocol and headphone filters often select exactly
  // the same votes. Reuse fits only within this request, preserving order
  // and object identity even when different sources share a vote ID.
  type Fit = { votes: EvidenceVote[]; result: ReturnType<typeof rankPreferences> };
  const fits = new Map<number, Fit[]>();
  function rank(selected: EvidenceVote[]) {
    const candidates = fits.get(selected.length) ?? [];
    const match = candidates.find(fit => selected.every((vote, i) => vote === fit.votes[i]));
    if (match) return match.result;
    const result = rankPreferences(approvedTargets, selected);
    candidates.push({ votes: selected, result });
    fits.set(selected.length, candidates);
    return result;
  }
  function build(qualified: EvidenceVote[]) {
    const cohorts = new Map<string, Set<string>>();
    for (const vote of qualified) {
      const key = fileFingerprint(vote.sha256);
      if (!key) continue;
      if (!cohorts.has(key)) cohorts.set(key, new Set());
      cohorts.get(key)!.add(vote.voterId);
    }
    const curatedVotes = qualified.filter(v => curatedTracks.some(track =>
      norm(track.title) === norm(v.songTitle) && norm(track.artist) === norm(v.songArtist) && norm(track.album) === norm(v.songAlbum) &&
      (!track.recordingId || norm(track.recordingId) === norm(v.recordingId))));
    const verifiedVotes = qualified.filter(v => {
      const key = fileFingerprint(v.sha256);
      return !!key && (cohorts.get(key)?.size ?? 0) >= 2;
    });
    const randomVotes = qualified.filter(v => v.testMode === "blind"), bringVotes = qualified.filter(v => v.testMode === "bring");
    const reasonCounts = Object.fromEntries(reasons.map(reason => [reason, qualified.filter(v => {
      try { return JSON.parse(v.reasonTags ?? "[]").includes(reason); } catch { return false; }
    }).length]));
    const byType = (selected: EvidenceVote[]) => ({
      ie: rank(selected.filter(v => v.headphoneType === "ie")).rows,
      oe: rank(selected.filter(v => v.headphoneType === "oe")).rows,
    });
    return {
      methodology: "participant-balanced-fractional-bt-v2", fileMatching: "sha256-two-participant-groups-v2", reasonCounts,
      all: rank(qualified), random: rank(randomVotes), bring: rank(bringVotes),
      curated: { ...rank(curatedVotes), trackCount: curatedTracks.length }, verified: rank(verifiedVotes),
      categories: { random: byType(randomVotes), bring: byType(bringVotes), all: byType(qualified), curated: byType(curatedVotes), verified: byType(verifiedVotes) },
    };
  }
  const view = (votes: EvidenceVote[]) => ({
    ...build(votes),
    protocols: {
      current: build(votes.filter(v => isRankedPassageProtocol(v.protocolVersion))),
      legacy: build(votes.filter(v => !isRankedPassageProtocol(v.protocolVersion))),
    },
  });
  return { build, view };
}
