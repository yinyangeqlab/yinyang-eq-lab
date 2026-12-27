import { MAIN_FITTER_COHORT } from "@/lib/fitter-settings";
import { rankingEvidence, type EvidenceVote } from "@/lib/ranking-evidence";
import { isRankedPassageProtocol } from "@/lib/listening-protocol";
import { maintenanceResponse } from "@/lib/maintenance";
import { rankPreferences } from "@/lib/preference-ranking";
import { researchViews } from "@/lib/research-view";

export async function GET(request?: Request) {
  const maintenance = maintenanceResponse();
  if (maintenance) return maintenance;
  try {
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
    const { build, view } = researchViews(allTargets.filter(target => target.status === "approved"));
    return Response.json({
      ...view(evidence.votes),
      allFitters: view(evidence.allFitterVotes),
      freeListening: build(evidence.freeListeningVotes),
      mainFitterCohort: MAIN_FITTER_COHORT,
    });
  } catch {
    return Response.json({ error: "Research results could not be loaded." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
