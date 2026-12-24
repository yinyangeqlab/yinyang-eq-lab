export default function RankingChangeExplanation() {
  return <details className="ranking-change-explanation">
    <summary>Why rankings and comparison counts can change</summary>
    <p>
      Rankings use the comparisons currently eligible for this view. New submissions, deleted records, moderation,
      target revisions, participation changes, filters and method updates can change scores and positions.
    </p>
    <p>
      When comparison records are removed, rankings are recalculated. Removing evidence for one target can move other
      targets too, even if their own comparison counts stay the same. A move does not necessarily mean listeners changed
      their minds.
    </p>
    <p>
      We keep a coarse, site-wide admin change history. It does not retain deleted choices, participant identities,
      affected-target lists or deletion-linked score differences. Individual deleted records cannot be reconstructed
      from it.
    </p>
  </details>;
}
