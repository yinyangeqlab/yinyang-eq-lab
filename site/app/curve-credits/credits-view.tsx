"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import AutoEqTargetLibrary from "@/components/autoeq-target-library";
import curveCredits from "@/data/curve-credits.json";
import { replacedTargetId } from "@/lib/target-labels";
import MusicCredits from "@/components/music-credits";
import ResearchHeader from "@/components/research-header";

const credits = { ...curveCredits, targets: curveCredits.targets.filter(target => target.id !== replacedTargetId) };

export default function CreditsView({ view }: { view: "targets" | "music" }) {
  const [query, setQuery] = useState("");
  const [scope,setScope] = useState("all");
  const shown = useMemo(() => credits.targets.filter(target =>
    (scope === "all" || (scope === "source" ? !!target.sourceUrl : target.status === "licensed")) &&
    `${target.name} ${target.credit} ${target.license} ${target.sourceNote} ${target.basis}`.toLowerCase().includes(
      query.trim().toLowerCase()
    )),
      [query,scope]
    );
  const credited = credits.targets.length;
  const licensed = credits.targets.filter(target => target.status === "licensed").length;
  const sourced = credits.targets.filter(target => target.sourceUrl).length;

  return <main className="curve-credits">
    <ResearchHeader section="targets"/>
    <nav className="yy-segmented credits-views" aria-label="Credits">
      <Link href="/curve-credits" scroll={false} aria-current={view === "targets" ? "page" : undefined}>Targets</Link>
      <Link href="/curve-credits?view=music" scroll={false} aria-current={view === "music" ? "page" : undefined}>Music</Link>
    </nav>
    {view === "music" ? <MusicCredits/> : <>
    <nav className="collection-tools"><a href="#credits-pool-title">Curve index</a><a href="#autoeq-library">AutoEq library</a></nav>
    <details className="collection-import"><summary>Sources, licensing and selection</summary>
    <section className="credits-intro">

      <p className="beginner-note">
        Creators and sources behind the built-in targets. <a className="credits-link" href="/glossary#target">What is a target?</a> Credit alone
        does not grant reuse rights. <a className="credits-link" href="#autoeq-library">Browse the AutoEq source library.</a>
      </p>
      <p>
        Target curves reflect the work of researchers, reviewers and the audio community. This page credits curve
        creators and explains how curves were imported or reproduced. Every built-in curve is included, whether or not a
        reuse license has been identified. Each entry separates attribution, source, changes and our basis for use.
      </p>
      <div className="credits-stats" role="group" aria-label="Curve attribution summary">
        <div><strong>{credited}</strong><span>credited curves</span></div>
          <div><strong>{sourced}</strong><span>source references</span></div>
          <div><strong>{licensed}</strong><span>stated licenses</span></div>
      </div>
    </section>
    <aside className="credits-note">
      <div>
        <strong>Sources first. Licenses where documented.</strong>
        <p>
          Attribution remains useful even when reuse terms are unknown. We show a license only where documented, retain
          required notices, and identify gaps in upstream authorship or construction. A source link or public download
          is not itself a permission grant.
        </p>
      </div>
    </aside>
    <section className="credits-rationale" aria-labelledby="credits-rationale-title">
      <h2 id="credits-rationale-title">Why We Use These Curves</h2>
      <p>
        We use numerical frequency-response targets for comparative listening, technical evaluation and commentary. For
        curves without documented reuse terms, our rationale considers their functional acoustic information and the
        additional comparison purpose. We retain creator credit and source links so readers can find the original work.
      </p>
      <p>
        Most curves were imported and normalized, not independently recreated. Where we reconstructed a published graph,
        the entry describes that process and its limits. Normalizing, tracing or resampling a curve does not by itself
        establish permission or fair use.
      </p>
      <p>
        Where applicable, our fair-use rationale must weigh purpose and character, the nature of the source, the amount
        used and the effect on its market. A usable response can require the whole curve; that extent of copying and
        potential substitution remain relevant. Research or commentary does not automatically establish fair use, and
        our rationale is not a legal determination or a license for visitors to redistribute the material. <a className="credits-link" href="https://www.copyright.gov/fair-use/" target="_blank" rel="noreferrer">
          Fair-use factors
        </a>
      </p>
    </section>
    </details>
    <section className="credits-rationale" id="why-diamond" aria-labelledby="why-diamond-title">
      <h2 id="why-diamond-title">Why Guided Starts With PEQdB Diamond</h2>
      <p>
        A starting point works best when many listeners already like it. In PEQdB’s live blind shootout, PEQdB Diamond was
        first of four targets for over-ear and third for in-ear headphones on December 29, 2026. The scores were too close to
        name a clear winner, so it is a good place to begin and not a proven best. You can choose any other target, or turn the
        target off, and tune from there.
      </p>
      <p>
        Its maker, Saurav Chala (Sharur), studied music, science and technology at Stanford’s CCRMA and is the founder and CEO of
        PEQdB. His 2026 capstone paper tested the closely related Diamond β, not Diamond itself. In loudness-matched blind
        comparisons, listeners preferred Diamond β over Harman IE 2019 82.3% of the time with in-ear and 84.4% of the time with
        over-ear headphones. PEQdB ran that test on its own target, and the paper is a student project, not a journal article.
      </p>
      <p className="credits-source-links">
        <a className="credits-link" href="https://doi.org/10.25740/bp189zs9642" target="_blank" rel="noreferrer">Read the paper</a>
        <a className="credits-link" href="https://peqdb.com/#shootout" target="_blank" rel="noreferrer">PEQdB’s live shootout</a>
      </p>
    </section>
    <section className="credits-inventory" aria-labelledby="credits-pool-title">
      <div className="credits-section-head">
        <div><h2 id="credits-pool-title">Curve Credits</h2></div>
        <span>Reviewed {credits.updated}</span>
      </div>
      <label className="credits-search">
        <span>Find a curve or creator</span>
        <input
          type="search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Search Harman, PEQdB, AutoEq, Sodium…"
        />
      </label>

      <label>
        Show <select value={scope} onChange={e=>setScope(e.target.value)}>
          <option value="all">All curves</option>
          <option value="source">With sources</option>
          <option value="licensed">Licensed</option>
        </select>
      </label>
      <p className="credits-result-count" role="status">{shown.length} {shown.length === 1 ? "curve" : "curves"} shown</p>
      <div className="credits-list">{shown.map(target => <details key={target.id} className="credits-row">
        <summary>
          <span className="credits-row-title"><strong>{target.name}</strong><small>{target.credit}</small></span>
          <span className={`credits-badge ${target.status === "licensed" ? "badge-licensed" : "badge-credited"}`}>
            {target.license || "Source credited"}
          </span>
          <span className="credits-expand" aria-hidden="true">+</span>
        </summary>
        <div className="credits-row-detail">
          <dl>
            <div><dt>Attribution</dt><dd>{target.credit}</dd></div>
            {target.license && <div><dt>Documented terms</dt><dd>{target.license}</dd></div>}
            {target.sourceNote && <div><dt>Provenance</dt><dd>{target.sourceNote}</dd></div>}
            <div><dt>Use basis</dt><dd>{target.basis}</dd></div>
            <div><dt>Import / recreation</dt><dd>{target.changes}</dd></div>
          </dl>
          <div className="credits-source-links">
            {target.sourceUrl
              ? <a className="credits-link" href={target.sourceUrl} target="_blank" rel="noreferrer">{target.sourceLabel}</a>
              : <span>Created by YinYang EQ Lab.</span>}
            {"licenseUrl" in target && target.licenseUrl && <a className="credits-link" href={target.licenseUrl} target="_blank" rel="noreferrer">License terms</a>}
          </div>
          {target.notice
            && <div className="credits-license-notice">
              <strong>{target.status === "licensed" ? "License notice" : "Attribution note"}</strong>
              <pre>{target.notice}</pre>
            </div>}
          {target.name.startsWith("MrChillStorm")
            && <p className="credits-experiment">
              Experimental 85-phon design. Playback is not calibrated to that level; no independently validated superiority is claimed.
            </p>}
        </div>
      </details>)}</div>
      {!shown.length && <p className="credits-empty">No curves match this search. Try another curve, creator or source.</p>}
    </section>

    <AutoEqTargetLibrary/>
    </>}
    <footer className="credits-footer">
      <div>
        <strong>Did you make something listed here?</strong>
        <p>
          For a correction, a preferred credit, a source clarification, a reuse concern or a removal request, contact <a className="credits-link" href={`mailto:${credits.contact}`}>{credits.contact}</a>
          .
        </p>
      </div>
      <p>Creator names and links identify sources. They do not imply endorsement of YinYang EQ.</p>
    </footer>
  </main>;
}
