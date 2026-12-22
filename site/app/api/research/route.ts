import { MAIN_FITTER_COHORT } from "@/lib/fitter-settings";
import { rankingEvidence, type EvidenceVote } from "@/lib/ranking-evidence";
import { isRankedPassageProtocol } from "@/lib/listening-protocol";
import { maintenanceResponse } from "@/lib/maintenance";
import { rankPreferences } from "@/lib/preference-ranking";
import { curatedTracks } from "@/lib/curated-tracks";
import { fileFingerprint } from "@/lib/file-fingerprint";

const norm = (value: string | null | undefined) => (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export async function GET(request?: Request) {
  const maintenance = maintenanceResponse();
  if (maintenance) return maintenance;
  const evidence=await rankingEvidence();
  const allTargets=evidence.targets;
  if (request && new URL(request.url).searchParams.get("view") === "tuning") {
    const approved = allTargets.filter(target => target.status === "approved");
    const current = (votes: EvidenceVote[]) => rankPreferences(approved, votes.filter(vote =>
      isRankedPassageProtocol(vote.protocolVersion))).rows;
    const main = current(evidence.votes);
    const historical = main.length ? [] : current(evidence.allFitterVotes.filter(vote => vote.fitterCohort?.key === "historical"));
    return Response.json({
      rows: (main.length ? main : historical).map(({ id, name }, index) => ({ id, name, rank: index + 1 })),
      earlier: historical.length > 0,
    }, { headers: { "Cache-Control": "no-store" } });
  }
  const qualified: EvidenceVote[]=evidence.votes;
  const approvedTargets = allTargets.filter(target => target.status === "approved");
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
    if (!key) return false;
    return (cohorts.get(key)?.size ?? 0) >= 2;
  });
  const byType = (selected: EvidenceVote[], type: "ie" | "oe") => {
    return rank(selected.filter(v => v.headphoneType === type)).rows;
  };
  const randomVotes=qualified.filter(v=>v.testMode==="blind"),bringVotes=qualified.filter(v=>v.testMode==="bring");
  const reasonCounts=Object.fromEntries(["Sounds harsh","Too bright","Too dark","Too muddy","Too loud","Too quiet"].map(reason=>[reason,qualified.filter(v=>{try{return JSON.parse(v.reasonTags??"[]").includes(reason);}catch{return false;}}).length]));
  return { methodology: "participant-balanced-fractional-bt-v2", fileMatching: "sha256-two-participant-groups-v2", reasonCounts, all: rank(qualified), random: rank(randomVotes), bring: rank(bringVotes), curated: { ...rank(curatedVotes), trackCount: curatedTracks.length }, verified: rank(verifiedVotes),
    categories: { random: { ie: byType(randomVotes, "ie"), oe: byType(randomVotes, "oe") }, bring: { ie: byType(bringVotes, "ie"), oe: byType(bringVotes, "oe") }, all: { ie: byType(qualified, "ie"), oe: byType(qualified, "oe") }, curated: { ie: byType(curatedVotes, "ie"), oe: byType(curatedVotes, "oe") }, verified: { ie: byType(verifiedVotes, "ie"), oe: byType(verifiedVotes, "oe") } } };
  }
  const view = (votes: EvidenceVote[]) => ({...build(votes),protocols:{current:build(votes.filter(v=>isRankedPassageProtocol(v.protocolVersion))),legacy:build(votes.filter(v=>!isRankedPassageProtocol(v.protocolVersion)))}});
  const cohorts = new Map<string, string>([[MAIN_FITTER_COHORT, "Standard · 10 bands · main reference"]]);
  for (const vote of evidence.allFitterVotes) if (vote.fitterCohort) cohorts.set(vote.fitterCohort.key, vote.fitterCohort.key === MAIN_FITTER_COHORT ? "Standard · 10 bands · main reference" : vote.fitterCohort.label);
  const mainView = view(qualified);
  return Response.json({
    ...mainView,
    allFitters: view(evidence.allFitterVotes),
    freeListening: build(evidence.freeListeningVotes),
    mainFitterCohort: MAIN_FITTER_COHORT,
    fitterCohorts: [...cohorts].map(([key, label]) => ({
      key,
      label,
      view: view(evidence.allFitterVotes.filter(vote => vote.fitterCohort?.key === key)),
    })),
  });
}
