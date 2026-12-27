export default function CommunityMethod() {
  return <details className="ranking-change-explanation">
    <summary>How Community Preferences works · research and limits</summary>
    <p>
      <strong>Research Rankings</strong> summarizes eligible blind test comparisons. <strong>Community Preferences</strong> is a separate prospective pilot: adaptive Personal choices provide supporting evidence, and optional reference checks use ten randomized assignments fixed before answers.
    </p>
    <p>
      Listeners are grouped by headphone type and by the rig named in their measurement; those without a rig form their
      own group. Every approved target is included, whatever rig it was made for. Results for matching and other targets
      are also analyzed separately; matching a label does not independently verify calibration. Each group’s monthly
      catalog is frozen before assignments. Each target variant is a separate opponent; families with more variants have
      more weight in this uniform-target reference. New targets wait for the next catalog period. Pair and side probabilities are recorded by the server. Each linked
      account has one reference block per catalog. Complete ten-answer blocks get equal account weight; ties count as
      half a preference and are also reported separately. Missing comparisons are missing, not losses. Skips, unfinished
      blocks, coverage, preference cycles and wide uncertainty must remain visible to validation.
    </p>
    <p>
      Random assignment does not remove voluntary participation, dropout, account duplication, track, fit or setup
      effects. The prototype is not independently validated with listeners. Public numeric results stay withheld until
      that work and a disclosure review are complete. Admin-only diagnostics are not an official community leaderboard.
    </p>
    <p>
      <a href="https://www.itu.int/rec/R-REC-BS.1284-2-201901-I/en" target="_blank" rel="noreferrer">
        ITU controlled-listening guidance
      </a> supports matched materials, not our exact five-second threshold. <a href="https://proceedings.neurips.cc/paper/2019/hash/65b1e92c585fd4c2159d5f33b5030ff2-Abstract.html"
        target="_blank"
        rel="noreferrer"
      >
        Shin, Ramdas &amp; Rinaldo
      </a> explains distinct adaptive-sampling and stopping biases. <a href="https://proceedings.mlr.press/v161/haddenhorst21a.html"
        target="_blank"
        rel="noreferrer"
      >
        Haddenhorst et al.
      </a> motivates allowing unresolved or cyclic preferences under stated models. These sources inform the design;
      they do not validate this implementation.
    </p>
  </details>;
}
