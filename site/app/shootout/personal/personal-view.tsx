"use client";
/* eslint-disable react-hooks/immutability -- The view clears refs that the session hook owns, exactly as the page did when they were its own. */

import ShootoutSongList from "@/components/shootout-song-list";
import "@/components/first-listen/setup.css";
import { ShootoutBallot, ShootoutVote } from "@/components/shootout-ballot";

import { TargetCurveDownloads } from "@/components/target-curve-downloads";

import AutoEqCurveStatus from "@/components/autoeq-curve-status";

import { graphColor } from "@/lib/graph-theme";

import EqRunExports from "@/components/eq-run-exports";
import SoundGuide from "@/components/sound-guide";

import {navigateFresh} from "@/lib/browser-navigation";

import PersonalTargetPicker from "@/components/personal-target-picker";

import "@/components/alpha-audio-workbench.css";

import { MatchedPassageStrip } from "@/components/matched-passage-control";
import SetupAutoHideNote from "@/components/setup-auto-hide-note";
import BeforeYouListen from "@/components/before-you-listen";

import TournamentModeTabs from "@/components/tournament-mode-tabs";

import ModeIllustration from "@/components/mode-illustration";
import TournamentHeader from "@/components/tournament-header";

import PersonalResearchSharing from "@/components/personal-research-sharing";

import { personalContributionStatus } from "@/lib/personal-contribution-status";

import { LOUDNESS_TARGETS, loudnessTargetText, type PersonalPlayback } from "@/lib/personal-playback";

import { LockKeyhole, Upload } from "lucide-react";

import Curve from "@/components/target-curve";
import PersonalPodium, { PersonalPlace, PersonalTuneLink } from "@/components/personal-podium";
import PersonalAppearanceBar from "@/components/personal-appearance";
import MusicPanel from "@/components/music-panel";
import HeadphonePicker from "@/components/headphone-picker";

import { listeningPool } from "@/lib/music-catalog";
import { PERSONAL_KEY, PERSONAL_RETIREMENT_RULE, usesJointFit, type PersonalMusic } from "@/lib/personal-shootout";
import "./personal.css";

import { retainedSongFor } from "@/lib/personal-start-status";
import PersonalThemePicker from "@/components/personal-theme-picker";
import { usePersonalSession, download } from "@/components/use-personal-session";

export default function PersonalShootout() {
  const {
    adminTesting,
    advance,
    appearance,
    browseMeasurements,
    browseRequest,
    budget,
    builtInTargets,
    canChoose,
    changePassageRequirement,
    changePool,
    chooseMusic,
    choosePlayback,
    communityChanged,
    completed,
    confirmFinalists,
    consent,
    continueAfterChoice,
    contradictions,
    currentFavorite,
    done,
    editingHeadphones,
    eligible,
    error,
    excludedRecordings,
    exploreMore,
    exportId,
    exportTargetId,
    favoriteId,
    finalistReadiness,
    headphoneType,
    heard,
    importMeasurement,
    includedRecordings,
    listenSide,
    listeningReminder,
    localOnly,
    localTargets,
    measurement,
    measurementId,
    measurements,
    music,
    musicChooserOpen,
    musicFocusKey,
    musicReady,
    musicRemountPending,
    notice,
    now,
    onMusicPlayback,
    ownerProfile,
    pair,
    pairSources,
    pairToken,
    passageHistory,
    passageQualified,
    passageRequired,
    pauseAndReview,
    playback,
    playbackMeasurement,
    playbackReady,
    playbackTargets,
    playedA,
    playedB,
    player,
    pool,
    poolChoice,
    practice,
    ready,
    researchStatus,
    resultSources,
    results,
    resumeListening,
    reviewButton,
    reviewing,
    run,
    runs,
    safely,
    sampleRun,
    save,
    selectMeasurement,
    setBudget,
    setEditingHeadphones,
    setExportTargetId,
    setHeadphoneType,
    setListenSide,
    setMeasurements,
    setMusicChooserOpen,
    setNotice,
    setPractice,
    setShowResultCurves,
    setUploadedSong,
    setupCollapsed,
    sharing,
    sharingChanged,
    shortlist,
    showResultCurves,
    standings,
    start,
    startBlock,
    startedAt,
    starter,
    storageError,
    targets,
    targetsLoading,
    tested,
    toggleSetup,
    toggleTarget,
    undoChoice,
    updateHeard,
    uploadMatchingPreset,
    uploadedSong,
    voteHold
  } = usePersonalSession();
  const musicHelp = <details className="personal-music-help">
    <summary>Music options &amp; finalist checks</summary>
    <p>
      Music choices are saved with this run. Changing the source keeps previous comparisons and requires fresh
      listening. Keep one library song is useful for familiarization; finalist checks need at least two different song
      families. Choose Random library songs or a varied playlist for those checks.
    </p>
  </details>;
  const musicControls = <section
    className="personal-music-settings"
    aria-label="Music choices"
    onFocusCapture={event=>{musicFocusKey.current=(event.target as HTMLElement).dataset.musicControl??null;}}
    onBlurCapture={event=>{
      if(!musicRemountPending.current&&event.relatedTarget instanceof Node
        &&!event.currentTarget.contains(event.relatedTarget))musicFocusKey.current=null;
    }}
  >
    <div className="personal-music-fields">
      <label>
        Music source
        <select
          data-music-control="source"
          value={music.mode}
          onChange={event => {
            const mode=event.target.value as PersonalMusic["mode"];
            chooseMusic({
              mode,
              ids:mode === "pool"
                ? []
                : mode === "upload"
                  ? music.ids
                  : music.ids.length ? mode === "song" ? music.ids.slice(0,1) : music.ids : mode === "song" ? [listeningPool[0].url] : []
            });
          }}
        >
          <option value="pool">Random library songs</option>
          <option value="song">Keep one library song</option>
          <option value="playlist">My Playlist</option>
          <option value="upload">Music from my device</option>
        </select>
      </label>
      {(music.mode === "song" || music.mode === "playlist")
        && <div className="personal-music-list">
          <ShootoutSongList mode={music.mode} ids={music.ids} onChange={ids=>chooseMusic({mode:music.mode,ids})}/>
        </div>}
      {music.mode==="upload"
        &&<p className="personal-upload-help">
          Start your tournament, then choose a stereo audio file in the player’s music chooser. Audio and filenames stay
          on this device. Uploaded files must be selected again after reloading; your comparison progress remains saved.
          Use genuinely different songs for finalist checks—different file fingerprints cannot prove different songs.
        </p>}
    </div>
    {(error||storageError)&&<p className="personal-music-error">{storageError||error}</p>}
    {!starter && musicHelp}
  </section>;

    const headphonePicker = <HeadphonePicker
      browseRequest={browseRequest}
      rows={measurements}
      selectedId={measurementId}
      headphoneType={measurement?.type || headphoneType}
      onType={type => { player.current?.stop(); setHeadphoneType(type); selectMeasurement(""); }}
      onSelect={selectMeasurement}
      onClear={() => selectMeasurement("")}
      onImport={importMeasurement}
      onUpload={() => { navigateFresh("/shootout?tab=measurements"); }}
      onEdit={() => { navigateFresh("/shootout?tab=measurements"); }}
      onDelete={id => safely(() => {
        const next=measurements.filter(row => row.id !== id);
        localStorage.setItem("target-lab-measurements",JSON.stringify(next));
        setMeasurements(next);
        if (id === measurementId) selectMeasurement("");
      })}
    />;
  const loudnessControl = <section
    className="loudness-control adjustable"
    aria-label="Track loudness"
    title="Choose the track loudness target. This setting is saved with your Personal setup."
  >
    <strong>Loudness</strong>
    <div className="loudness-select-wrap">
      <span className="loudness-selected-label">{loudnessTargetText(playback.loudnessTarget)}</span>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
      <select
        value={playback.loudnessTarget}
        aria-label="Track loudness target"
        onChange={event=>choosePlayback({...playback,loudnessTarget:event.target.value as PersonalPlayback["loudnessTarget"]})}
      >
        {LOUDNESS_TARGETS.map(target => <option key={target} value={target}>{loudnessTargetText(target)}</option>)}
      </select>
    </div>
    <span>
      {playback.loudnessTarget==="off"
        ?"Normalization is off."
        :playback.loudnessTarget==="max"
          ?"Every song plays as loud as it can after EQ."
          :"Keep song levels similar before EQ. This does not measure the volume at your ears."}
    </span>
    {playback.loudnessTarget==="off"&&<span className="loudness-warning" role="alert">Track levels may be very different or loud.</span>}
  </section>;
  const channelSettings = <div className="personal-channel-settings">
    <label>
      Channel matching
      <select
        aria-label="Personal channel matching"
        value={playback.channelMode}
        onChange={event=>choosePlayback({...playback,channelMode:event.target.value as PersonalPlayback["channelMode"]})}
      >
        <option value="auto">Auto</option>
        <option value="uploaded">Uploaded</option>
        <option value="off">Off</option>
      </select>
    </label>
    {playback.channelMode==="uploaded"
      &&<label className="personal-preset-upload" title="Upload a two-channel PEQdB or Qudelix TXT preset">
        <Upload size={15} aria-hidden="true"/>
        <span>{measurement?.channelMatchPreset?"Replace channel preset":"Upload channel preset"}</span>
        <input
          aria-label="Upload two-channel PEQdB or Qudelix TXT preset"
          type="file"
          accept=".txt"
          disabled={!measurement}
          onChange={event=>{const file=event.target.files?.[0];if(file)void uploadMatchingPreset(file);event.target.value="";}}
        />
      </label>}
    <span>
      {playback.channelMode==="off"
        ?"Left and Right correction is off; target EQ stays active."
        :playback.channelMode==="uploaded"
          ?measurement?.channelMatchPreset
            ?`Using ${measurement.channelMatchFileName||"saved preset"}`
            :"Choose a PEQdB or Qudelix TXT file containing both Left and Right channel filters."
          :measurement?.leftPoints?.length&&measurement?.rightPoints?.length
            ?"Auto uses your saved Left and Right responses."
            :"Auto needs Left and Right responses for channel correction."}
    </span>
  </div>;
    const supportDetails = <>
      <p className="personal-private">
        {sampleRun
          ? "Viewing simulated results only. Your saved tournament remains unchanged."
          : ownerProfile
            ? "Your personal progress is saved in this browser and the private YinYangEQ account journal. Review My profile before publishing entries."
            : "Find your own favorite with a blind personal tournament. Progress is saved in this browser; Sync and export are available when you choose them."}
      </p>
    {!sampleRun && <PersonalResearchSharing onChange={sharingChanged} onCommunityChange={communityChanged}/>}
      {!sampleRun
        && <><p><a href="/community-preferences">Community Preferences · optional reference checks and research methods</a></p></>}
      {researchStatus && <p role="status">{researchStatus}</p>}
    <p><a href="/glossary/methodology#personal-tournament">Personal Tournament Methodology</a></p>
    <details className="personal-method">
      <summary>How this tournament works &amp; its limits</summary>
      <p>
        New runs introduce unheard targets against established contenders and interleave contender matchups during
        exploration. Later rounds concentrate on promising contenders while retaining coverage. Active tournaments use
        the updated rotation when exploration resumes. Scores adjust for opponent strength. Finalist checks use distinct
        music references, hidden names and randomized sides. Listening Pool references group known versions by song;
        uploaded files are distinguished by content fingerprints, which cannot prove different songs.
      </p>
      <p>
        Use a quiet setting, consistent fit and a comfortable fixed volume. Practice first if the controls are
        unfamiliar. Take a break at least every 15–20 minutes. Five seconds per side is an interaction minimum; replay
        or try another passage when the difference is subtle. Source normalization does not guarantee equal perceived
        loudness after EQ.
      </p>
      <p>
        This is personal preference discovery, not a certified ITU listening test. Close preferences, song dependence
        and preference cycles can leave multiple contenders. The scheduling and benching thresholds are practical
        heuristics, not statistically proven stopping rules.
      </p>
      <ul className="personal-evidence">
        <li>
          <strong>Same passage, concealed identities and randomized presentation:</strong> reduce changes in programme
          content and presentation cues. <a href="https://www.itu.int/dms_pubrec/itu-r/rec/bs/R-REC-BS.1284-2-201901-I!!PDF-E.pdf"
          >
            ITU-R BS.1284-2 §5.2.1
          </a>
          .
        </li>
        <li>
          <strong>Practice, replay and rest:</strong> become familiar with the controls and take regular breaks. <a href="https://www.itu.int/dms_pubrec/itu-r/rec/bs/R-REC-BS.1116-3-201502-I!!PDF-E.pdf"
          >
            ITU-R BS.1116-3 §4.1
          </a> and <a href="https://www.itu.int/rec/R-REC-BS.1284">BS.1284-2 §5.2.1</a>
          .
        </li>
        <li>
          <strong>Adaptive comparisons:</strong> research studies finding good candidates from noisy pairwise choices.
          Our scheduler uses this principle, with different heuristics and no inherited accuracy guarantee. <a href="https://proceedings.mlr.press/v38/jamieson15.html">
            Jamieson et al., Sparse Dueling Bandits (2015)
          </a>
          .
        </li>
        <li>
          <strong>Several settings can be equally good choices.</strong> Your favorite may depend on the song. <a href="https://proceedings.mlr.press/v161/haddenhorst21a.html">
            Haddenhorst et al., Testification of Condorcet Winners (2021)
          </a>
          .
        </li>
        <li>
          <strong>Our practical choices:</strong> continued coverage, rotation cutoffs and two-song-family finalist
          checks are reviewable design rules. The cited research does not establish those exact values.
        </li>
      </ul>
    </details>
    <details className="personal-saved-setups">
      <summary>Saved setups &amp; local data</summary>
      <p>
        Save up to eight 20-band setups with 500 choices each. Earlier setups are kept as history and can be exported.
        Personal progress is saved on this browser, is included in explicit browser Sync, and is removed by Clear saved
        browser data in My Data. Export is a local file; keep it private. Switching setups retains each run. Removing
        local progress does not delete optional research submissions; manage those in My Data.
      </p>
      {runs.map(saved => <div className="personal-contender" key={saved.context}>
        <span>
          {saved.label}
          <small>
            {!usesJointFit(saved) && "Archived · "}
            {saved.choices.filter(c => c.result !== "skip").length} comparisons · {new Date(saved.updatedAt).toLocaleDateString()}
          </small>
        </span>
        <button type="button" onClick={() => download("personal-tournament.json",saved)}>Export</button>
        <button type="button" onClick={() => { if (window.confirm("Delete this personal run from this browser? This cannot be undone.")) safely(() => { save(runs.filter(row => row.context !== saved.context)); player.current?.stop(); }); }}>Delete run</button>
      </div>)}
      <div className="personal-data-actions">
        <button type="button" className="personal-download" onClick={() => safely(() => download("personal-tournament-all.json", localStorage.getItem(PERSONAL_KEY)))}>Export raw saved progress</button>
        <a className="personal-manage-link" href="/my-data">Manage or erase browser data</a>
      </div>
    </details>
  </>;
  const targetPicker = <PersonalTargetPicker
    publicTargets={targets}
    defaultPublicTargets={builtInTargets}
    localTargets={localTargets}
    choice={poolChoice}
    type={measurement?.type}
    onChange={changePool}
  />;
  const contribution = personalContributionStatus(sharing,{testOnly:adminTesting,practice});
  const starterView = <section id="tournament-entry" aria-labelledby="starter-title">
    <header className="entry-intro">
      <h1 id="starter-title">Personal <span>Tournament</span></h1>
      <p>Listen to two settings at a time to build your personal ranking. You’ll see their names when you look at your results.</p>
    </header>
    <section className="entry-line" aria-labelledby="entry-headphones">
      <h2 id="entry-headphones">Headphones</h2>
      <div className="entry-field">
        {measurement && <div className="entry-device">
          <strong>{measurement.name}</strong>
          <button type="button" className="entry-link" aria-expanded={editingHeadphones}
            aria-controls="entry-device-picker" onClick={() => setEditingHeadphones(value => !value)}>
            {editingHeadphones ? "Done" : "Change headphones"}
          </button>
        </div>}
        <div id="entry-device-picker" hidden={!!measurement && !editingHeadphones}>
          <p>Choose your model so each sound setting fits your headphones.</p>
          {headphonePicker}
        </div>
      </div>
    </section>
    <section className="entry-line" aria-labelledby="entry-music">
      <h2 id="entry-music">Music</h2>
      <div className="entry-field">{musicControls}</div>
    </section>
    <details className="entry-options">
      <summary><span>Tournament options</span><small>{pool.length} sound settings · {budget} comparisons per session</small></summary>
      <div className="entry-extra">
        {targetPicker}
        {musicHelp}
        <label className="entry-budget">Comparisons per Session
          <select value={budget} onChange={event => setBudget(Number(event.target.value))}>
            {[10,20,40].map(size => <option key={size} value={size}>{size} comparisons</option>)}
          </select>
        </label>
        {pool.length > 2 * budget
          && <p>A session can cover up to {2 * budget} of these {pool.length} settings. You can continue another day.</p>}
        <details className="entry-playback-settings">
          <summary>Playback settings</summary>
          <div className="entry-playback">{loudnessControl}{channelSettings}
          <p>Progress is saved separately for each headphone measurement, target pool and playback setup.</p>
          <button type="button" className="entry-link" onClick={() => listeningReminder.show()}>Review listening safety tips</button>
        </div></details>
        <details><summary>Results appearance</summary><PersonalThemePicker/></details>
      </div>
    </details>
    <div className="entry-start">
      <button type="button" className="starter-start-button" disabled={!!startBlock}
        aria-describedby={startBlock ? "personal-start-reason" : "entry-consent-note"}
        onClick={() => void consent.ask(start)}>Start personal tournament</button>
      <p id="entry-consent-note">The first time you start, you’ll review your data choices.</p>
    </div>
    {startBlock && <p id="personal-start-reason" className="entry-reason" role="status" data-reason={startBlock.kind}>
      {startBlock.message} {startBlock.kind === "sharing-unavailable" && <button type="button" className="entry-link"
        onClick={() => window.dispatchEvent(new Event("yinyang-data-changed"))}>Check again</button>}
    </p>}
    {!sampleRun && <p className="entry-sharing" role="status" data-sharing={contribution.kind}>{contribution.text}</p>}
  </section>;
  if (!ready || targetsLoading) return <main className="personal-entry-loading" aria-busy="true">
    <h1>Personal Tournament</h1>
    <p role="status">Loading your listening setup…</p>
  </main>;
  return <main className="shell personal-shootout alpha-listening" data-personal-entry={starter || undefined}>
    <div className="site-contents" inert={listeningReminder.open}>
    <div className="content shootout-content">
      <div className="shootout-view" data-mode="personal" data-active-listening={!!run && !results && !!pair}>
    {!starter
      && <header className="personal-page-heading">
        <div className="personal-heading-art" aria-hidden="true"><ModeIllustration kind="personal"/></div>
        <div><span className="personal-eyebrow">YOUR EARS. YOUR FAVORITES.</span><h1>Personal Tournament</h1></div>
      </header>}
    {sampleRun
      && <section className="personal-example-notice" role="status">
        <strong>Sample results · actual tournament page</strong>
        <p>
          These simulated choices show gold, silver, bronze and the full target list using the local sample curves. They
          are read-only and do not replace your saved progress or contribute research data.
        </p>
        <a href="/shootout/personal">Return to my saved tournament</a>
      </section>}
    {starter ? starterView : <fieldset className="personal-example-setup" disabled={!!sampleRun}>
    <section className={`shootout-setup ${setupCollapsed ? "is-collapsed" : ""}`} aria-label="Personal setup">
      <div className="shootout-setup-control">
        <button type="button" className="shootout-setup-toggle" aria-expanded={!setupCollapsed} aria-controls="personal-setup-panel" aria-describedby="setup-auto-hide-note" onClick={toggleSetup}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg><span>{setupCollapsed ? "Show test options" : "Hide test options"}</span></button>
        <button type="button" className="listening-reminder-link" onClick={()=>{player.current?.stop();listeningReminder.show();}}>Before You Listen</button>
        <SetupAutoHideNote/>
      </div>
      {setupCollapsed
        && <div className="alpha-setup-summary" role="group" aria-label="Current personal setup">
          <strong>{measurement?.name || "Choose your headphones"}</strong>
          {measurement && <span>{measurement.type === "ie" ? "In-Ear" : "Over-Ear"}</span>}
          <span>{playback.loudnessTarget === "off" ? "Normalization off" : loudnessTargetText(playback.loudnessTarget)}</span>
        </div>}
      <div id="personal-setup-panel" className="shootout-setup-panel" aria-hidden={setupCollapsed} inert={setupCollapsed}>
        <div className="shootout-setup-content">
          <div className="heading-row shootout-heading-row">
            <div>
              <h2>Your Listening Setup</h2>
              <p className="alpha-setup-intro">Choose your headphones, then discover your favorites by listening.</p>
            </div>
            <div className="shootout-heading-aside">
              <span className="count-pill pool-count">
                <span className="pool-count-main">{targetsLoading ? "Loading targets…" : `${pool.length} TARGETS IN THE POOL`}</span>
                <span className="pool-count-detail">Personal · saved progress</span>
              </span>
              {loudnessControl}
            </div>
          </div>
    <SoundGuide/><TournamentModeTabs active="personal"/>
    {headphonePicker}
      {channelSettings}
      {targetPicker}
      <p className="personal-setup-note">
        Separate progress for each measurement, catalog, loudness and channel-matching setup. Switching back restores
        that setup’s progress. Keep headphone fit and volume consistent.
      </p>
    </div>
    </div>
    </section>
    {(!run || results || !pair || !playbackReady) && musicControls}
    </fieldset>}

    {!sampleRun&&!starter
      &&<p
        className={adminTesting?"admin-test-notice":"personal-sharing-status"}
        role="status"
        data-sharing={personalContributionStatus(sharing,{testOnly:adminTesting,practice}).kind}
      >
        {personalContributionStatus(sharing,{testOnly:adminTesting,practice}).text}
      </p>}
    {(error || storageError)
      && <div className="message" role="alert">
        {storageError || error} <button type="button" onClick={() => window.location.reload()}>Reload</button>
      </div>}
    {notice && <p role="status">{notice}</p>}
    {localOnly && !sampleRun
      && <p className="personal-sharing-status" role="status" data-sharing="local-targets">
        This Personal run stays on this device because of its target selection. Eligible blind tests can count toward public rankings.
      </p>}
    {results && run && measurement && !sampleRun && eligible.length>0
      && <section className="post-shootout-eq">
        <label>
          Make EQ settings for
          <select
            value={eligible.some(t=>t.id===exportTargetId)?exportTargetId:currentFavorite?.id||eligible[0].id}
            onChange={event=>setExportTargetId(event.target.value)}
          >
            {eligible.filter(t=>t.heard>0).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        {(()=>{
          const row=pool.find(t=>t.id===exportId);
          const chosen=row&&resultSources.resolve(row);
          return chosen?.points.length
            ?<EqRunExports scope="personal" onCompare={()=>player.current?.stop()} measurement={measurement} target={chosen}/>
            :null;
        })()}
      </section>}
    {results && <AutoEqCurveStatus {...resultSources}/>}
    {!results && !reviewing && <AutoEqCurveStatus {...pairSources}/>}
    {!ready || targetsLoading
      ? <p role="status">{targetsLoading ? "Loading your target pool…" : "Loading saved progress…"}</p>
      : !run
        ? null
        : <> <section className="personal-session-bar" aria-label="Current session">
          <div>
            <span className="personal-phase-dot" aria-hidden="true"/>
            <strong>{done ? "Finalists checked" : run.phase === "confirm" ? "Checking finalists" : "Exploring your sound"}</strong>
            <span>{completed} saved · {tested.length}/{standings.length} explored</span>
          </div>
          {!results && <button type="button" onClick={pauseAndReview}>Pause &amp; see results</button>}
        </section>
      {!musicReady
        && <p role="status">
          {!playbackReady
            ?"Upload a two-channel matching preset or choose Auto / Off to continue."
            :"Select at least one song in My Playlist to continue."}
        </p>}
      {now-startedAt >= 15*60000 && !results
        && <aside className="personal-break" role="status">
          Time for a listening break. Your progress is saved; pause now and return when rested.
        </aside>}
      {reviewing && <section className="personal-choice-review" aria-labelledby="personal-choice-review-title">
        <h2 id="personal-choice-review-title" role="status">
          {reviewing.result === "tie" ? "Tie Saved" : `Preferred ${reviewing.result.toUpperCase()} · choice saved`}
        </h2>
        <p>
          Each bar shows how close that curve is to leaving your tournament rotation.
          {run.phase === "confirm" && " Finalist checks use the same favorite settings."}
        </p>
        <div className="personal-choice-review-pair">
          {reviewing.pair.map((id, index) => {
            const label = index === 0 ? "Sample A" : "Sample B";
            return <div className="personal-choice-review-side" key={id}>
              <strong>{label}</strong>
              <PersonalAppearanceBar appearance={appearance.get(id)} name={label}/>
            </div>;
          })}
        </div>
        <div className="personal-actions">
          <button type="button" className="primary" ref={reviewButton} onClick={continueAfterChoice}>{run.paused || !pair ? "See results" : "Next comparison"}</button>
        </div>
      </section>}
      {!reviewing && !results && pair && playbackReady
        && <section className="personal-duel" aria-label="Blind personal comparison">
          <h2>
            {practice
              ? "Practice · No Choice Saved"
              : run.phase === "confirm" ? "Listen Again on Different Music" : "Which Sounds Better to You?"}
          </h2>
          {!practice&&run.phase!=="confirm"&&run.checkpoint>0
            &&<div className="personal-duel-progress">
              <progress max={run.checkpoint} value={Math.min(completed,run.checkpoint)} aria-label="Comparisons completed in this session"/>
              <span>
                Comparison {Math.min(completed+1,run.checkpoint)} of {run.checkpoint} · {tested.length} of {standings.length} targets heard
              </span>
            </div>}
          <p>Names stay hidden. Replay freely, then choose A, B or no preference.</p>
          <div className="personal-ab cards">
            {pair.map((id,index)=><div
              className="card listen-card"
              key={`${id}-${index}`}
              role="button"
              tabIndex={0}
              aria-label={`Play Sample ${index?"B":"A"}`}
              onClick={()=>{if(pairSources.ready)void player.current?.listen(index as 0|1);}}
              onKeyDown={event=>{
                if(pairSources.ready&&event.target===event.currentTarget
                  &&(event.key==="Enter"||event.key===" ")){event.preventDefault();void player.current?.listen(index as 0|1);}
              }}
            >
              <div className="chart">
                <div className="curve-frame listen-surface blind-masked">
                  <canvas
                    className="waveform"
                    data-waveform={index}
                    width={560}
                    height={210}
                    role="img"
                    aria-label={`Live listening animation for Sample ${index?"B":"A"}`}
                  />
                  <span className="curve-hover-choice" aria-hidden="true">Play {index?"B":"A"}</span>
                </div>
                <div
                  className="level-meter"
                  data-meter={index}
                  role="meter"
                  aria-label={`Clipping safety meter for Sample ${index?"B":"A"}`}
                  aria-valuemin={-60}
                  aria-valuemax={0}
                  aria-valuenow={-60}
                  aria-valuetext="Idle"
                >
                  <span className="meter-clip" data-clip>CLIP!</span>
                  <div className="level-track"><i data-level-fill/></div>
                </div>
                <div className="chart-labels"><span>20 Hz</span><span>200 Hz</span><span>2 kHz</span><span>20 kHz</span></div>
              </div>
              <div className="card-bottom"><div><strong>Target {index?"B":"A"}</strong><small>Tap to listen · blind</small></div></div>
            </div>)}
          </div>
          <p className="personal-listen-status" role="status">
            <span className="personal-visual-caption">Music activity · not the EQ curve</span>
            <span
              id="personal-vote-availability"
              data-help-status={canChoose
                ? "ready"
                : !pairSources.ready ? "loading" : !musicReady ? "music" : passageRequired ? "matched" : "both"}
              className="personal-vote-availability"
              data-locked={!canChoose}
            >
              {!canChoose
                ?<>
                  <LockKeyhole size={13} aria-hidden="true"/>
                  <strong>Voting locked</strong>
                  <span>{voteHold ?? (passageRequired ? "Listen to both segments" : "Play both A and B")}</span>
                </>
                :!passageRequired?"Ready to choose · free listening":"Ready to choose"}
            </span>
          </p>
          <div className="music-panel-host">
            <MusicPanel
              freeListening={!passageRequired}
              compareControls={passageRequired
                ? <MatchedPassageStrip
                  voteHold={voteHold}
                  heard={heard}
                  required={passageRequired}
                  qualified={passageQualified}
                  onRequiredChange={changePassageRequirement}
                  hostId="personal-passage-actions"
                  switchControl={<button type="button" className="strip-switch" data-next={listenSide===0?"b":"a"} onClick={()=>void player.current?.listen(listenSide===0?1:0)}>Switch {listenSide===0?"B":"A"}</button>}
                />
                : <section className="compare-strip free-listening-strip" aria-label="Free listening">
        <p>Free listening · A {playedA ? "played" : "waiting"} · B {playedB ? "played" : "waiting"}</p>
        <button type="button" className="strip-switch" data-next={listenSide === 0 ? "b" : "a"} onClick={() => void player.current?.listen(listenSide === 0 ? 1 : 0)}>Switch {listenSide === 0 ? "B" : "A"}</button>
        <details className="compare-strip-help">
          <summary>Research listening options</summary>
          <label>
            <input type="checkbox" checked={false} onChange={() => changePassageRequirement(true)}/> Require a matched five-second passage
          </label>
        </details>
      </section>}
        choiceControls={<div className="personal-comparison-actions">
          <ShootoutBallot aria-describedby={!canChoose ? "personal-vote-availability" : undefined}>
          {(["a", "tie", "b"] as const).map(choice =>
            <ShootoutVote key={choice} choice={choice} locked={!canChoose} onClick={() => advance(choice)}/>
          )}
        </ShootoutBallot>
          <div className="personal-actions alpha-session-utilities" role="group" aria-label="Comparison options">
            <button type="button" onClick={() => advance("skip")} title="Skip without recording a preference">Skip comparison</button>
            <button type="button" onClick={() => { player.current?.stop(); player.current?.reset(); setPractice(!practice); setNotice("Practice choices do not count. You can replay A and B before starting."); }}>{practice ? "Leave practice" : "Practice first"}</button>
          </div>
        </div>}
          songActions={music.mode!=="upload"
            &&listeningPool.filter(track=>!excludedRecordings.includes(track.url)
              &&(!includedRecordings||includedRecordings.includes(track.url))).length>1
            &&<button type="button" onClick={() => void player.current?.randomSong()}>Another song</button>}
          sourceControls={musicControls}
          musicChooserOpen={musicChooserOpen}
          onMusicChooserOpenChange={open=>{
            setMusicChooserOpen(open);
            if(!open){musicFocusKey.current=null;musicRemountPending.current=false;}
          }}
          passageHistory={passageHistory}
          passageControlsHostId={passageRequired ? "personal-passage-actions" : undefined}
          onPlaybackChange={onMusicPlayback}
          beforePlayback={listeningReminder.request}
          key={pairToken}
          retainedFile={retainedSongFor(music.mode,run?.phase,uploadedSong)}
          onFileChosen={setUploadedSong}
          ref={player}
          pair={pairSources.ready ? pair : null}
          testMode={music.mode==="upload"?"bring":"blind"}
          personalOnly
          excludedRecordingIds={excludedRecordings}
          includedRecordingIds={includedRecordings}
          loudnessTarget={playback.loudnessTarget}
          targets={playbackTargets}
          suggestions={[]}
          measurement={playbackMeasurement}
          consent={false}
          onSideChange={setListenSide}
          onHeard={updateHeard}
          onPassagePlay={() => void player.current?.playPassage()}
        />
        </div>
        </section>}
      <section className="personal-journey" aria-label="Tournament progress">
        <div className="personal-journey-heading">
          <div>
            <span className="personal-eyebrow">YOUR PROGRESS</span>
            <h2>
              {done
                ? "Your Personal Ranking Is Ready"
                : run.phase === "confirm" ? "Checking Your Favorite Sounds" : "Your Comparisons So Far"}
            </h2>
          </div>
          <span className="personal-saved-tag">{sampleRun ? "Read-only sample" : "Progress saved"}</span>
        </div>
        <p className="personal-progress-explanation">
          This shows what you have tried and what comes next. You can pause and return to your saved progress anytime.
        </p>
          <ol className="personal-journey-stages">
            <li aria-current={run.phase !== "confirm" && !done ? "step" : undefined}>
              <span>01</span>
              <div><strong>Try sound options</strong><p>Listen to pairs and choose what you prefer.</p></div>
            </li>
            <li aria-current={run.phase === "confirm" || done ? "step" : undefined}>
              <span>02</span>
              <div>
                <strong>{done ? "Favorites checked" : "Recheck your favorites"}</strong>
                <p>Hear your favorites with different songs before deciding.</p>
              </div>
            </li>
          </ol>
        <div className="personal-journey-stats">
          <span><strong>{completed}</strong> preferences saved</span>
          <span><strong>{tested.length} / {standings.length}</strong> sound options heard</span>
          <span><strong>{run.excluded.length}</strong> you set aside</span>
        </div>
        <div className="personal-session-progress">
          <span>This session</span>
          <progress
            aria-label="Session comparisons"
            max={run.budget}
            value={Math.min(run.budget,Math.max(0, completed - (run.checkpoint - run.budget)))}
          />
          <span>{Math.min(run.budget,Math.max(0, completed - (run.checkpoint - run.budget)))} / {run.budget}</span>
        </div>
        <p className="personal-progress-note">
          {pool.some(target => target.name.startsWith("Preview synthetic")) && <strong>Sample curves · preview only. </strong>}
          {sampleRun
            ? "Simulated choices are not saved or submitted."
            : "Pause whenever you like. Session sizes are stopping points, not a measure of certainty."}
        </p>
        <div className="personal-actions alpha-session-utilities" role="group" aria-label="Saved run actions">
          {results && !done && pair
            && <button type="button" className="primary personal-resume" onClick={resumeListening}>Resume Listening</button>}
          <button type="button" onClick={() => download("personal-tournament.json",run)}>Export this run</button>
          {!sampleRun
            &&<button type="button" disabled={!run.choices.length} title="Remove the most recent answer from this browser and replay that comparison. Research submissions are managed separately in My Data." onClick={undoChoice}>Undo last choice</button>}
        </div>
          <details className="personal-progress-help">
            <summary>About progress &amp; Undo</summary>
            <p>
              Try sound options introduces curves and builds your personal ranking. Check your leading curves compares
              the finalists on different songs to see whether your preference holds. Finalists checked means those
              repeat comparisons are complete; you can still keep listening.
            </p>
            <p>
              Undo last choice removes only your most recent saved answer in this browser and reopens that comparison.
              It does not delete a research submission; use My Data to manage those. The sample results are read-only,
              so Undo is hidden here.
            </p>
          </details>
        </section>
      {!reviewing && (results || !pair)
        && <section className="personal-results" aria-label="Personal results" tabIndex={-1}>
          <div className="personal-result-toolbar">
            <span id="personal-results-context">{sampleRun ? "Sample results · read-only" : "Results · listening paused"}</span>
            <button type="button" onClick={exploreMore}>{sampleRun ? "Return to my saved tournament" : "Return to listening"}</button>
          </div>
          <p className="personal-finalist-readiness" role="status">{finalistReadiness?.reason}</p>
          <PersonalPodium
            run={run}
            afterWinners={currentFavorite
              &&<aside className="personal-fine-tune-callout">
                <div>
                  <h3>Make It Yours.</h3>
                  <p>
                    <span className="tune-copy-wide">Bass, mids, and treble—adjust the thump, voices, and sparkle.</span>
                    <span className="tune-copy-narrow">Thump, voices, sparkle—your way.</span>
                  </p>
                </div>
                <PersonalTuneLink id={currentFavorite.id} name={currentFavorite.name} label="Fine-tune my favorite" preview/>
              </aside>}
          />
          <details
            className="personal-result-curves"
            open={showResultCurves}
            onToggle={event=>setShowResultCurves(event.currentTarget.open)}
          >
            <summary>View finalist target curves</summary>
            <p>Curves are revealed here after listening. Resume a blind round to compare without visual cues.</p>
            <div className="cards">
              {shortlist.map((row,index)=>{
                const found=pool.find(t=>t.id===row.id);
                const target=found&&resultSources.resolve(found);
                return target?.points.length
                  ?<article className="card" key={row.id}>
                    <div className="chart">
                      <div className="curve-frame">
                        <Curve
                          points={target.points}
                          color={[
                            graphColor("#58d8c9", "#11685c"),
                            graphColor("#e9b466", "#854e17"),
                            graphColor("#b69fee", "#62439b")
                          ][index]}
                        />
                      </div>
                      <div className="chart-labels"><span>20 Hz</span><span>200 Hz</span><span>2 kHz</span><span>20 kHz</span></div>
                    </div>
                    <div className="card-bottom personal-curve-caption">
                      <PersonalPlace place={eligible.findIndex(other=>Math.abs(other.score-row.score)<1e-8)+1} medal={!!favoriteId}/>
                      <strong>{row.name}</strong>
                      <PersonalTuneLink id={row.id} name={row.name}/>
                      <TargetCurveDownloads target={target}/>
                      <PersonalAppearanceBar appearance={appearance.get(row.id)} name={row.name}/>
                    </div>
                  </article>
                  :null;
              })}
            </div>
          </details>
          <h2>{currentFavorite ? "Your Current Favorite & Close Alternatives" : "Your Favorites So Far"}</h2>
          <p>
            {currentFavorite
              ? `Current favorite: ${currentFavorite.name}.`
              : tested.length
                ? "Your leading targets need more direct comparisons, or your choices are tied or mixed."
                : "Complete some comparisons to build your personal ranking."} This applies to your tested targets,
                measurement and music. It is not a universal winner or a confidence estimate.
          </p>
          {tested.length < standings.length
            && <p>
              {standings.length-tested.length} targets have not been heard yet. Continue exploring before treating this
              as a whole-pool result.
            </p>}
          {done
            && <p>
              Finalist checks completed: every finalist pair was compared on at least two distinct recording references.
              Library tracks share song-family references; uploaded files use content fingerprints, which do not prove
              different songs. {contradictions
                ? "Some preferences reversed across checks; keep your current favorites and listen again another day."
                : "You can still revisit this result with more music or another session."}
            </p>}
          <ol className="personal-shortlist">
            {shortlist.map(row => <li key={row.id}>
              <div className="personal-shortlist-heading">
                <PersonalPlace place={eligible.findIndex(other=>Math.abs(other.score-row.score)<1e-8)+1} medal={!!favoriteId}/>
                <strong>{row.name}</strong>
                <PersonalTuneLink id={row.id} name={row.name}/>
              </div>
              <span>{row.wins} preferred · {row.losses} not preferred · {row.ties} ties · {row.opponents.size} opponents</span>
              <PersonalAppearanceBar appearance={appearance.get(row.id)} name={row.name}/>
            </li>)}
          </ol>
          <div className="personal-actions">
            <button type="button" onClick={exploreMore}>{sampleRun ? "Return to my saved tournament" : `Explore & refine for ${run.budget} more`}</button>
            <button type="button" disabled={!!sampleRun || !finalistReadiness?.ready} aria-describedby={sampleRun ? "personal-results-context" : undefined} onClick={confirmFinalists}>Check top {Math.min(3,shortlist.length)} on different music</button>
          </div>
          <p>
            Finalist checks compare your current favorites again. They cannot rule out untested or benched targets, and
            ties may leave several good options. Uploaded music is distinguished by file content; use different songs,
            since file fingerprints cannot detect alternate versions of the same song.
          </p>
          <details>
            <summary>Manage contenders · reversible benching</summary>
            <p>
              {appearance.size
                ? PERSONAL_RETIREMENT_RULE
                : "Repeated losers are benched after at least five choices and losses to at least three opponents. They get occasional second chances."} Use Restore to return a curve to rotation or Set aside to stop seeing it early.
            </p>
            {standings.map(row => <div className="personal-contender" key={row.id}>
              <span>
                {row.name}
                <small>
                  {!appearance.size
                    && (run.excluded.includes(row.id)
                      ? "Set aside by you"
                      : row.benched ? "Benched · occasional second chances" : row.heard ? "Active" : "Not heard yet")}
                </small>
                <PersonalAppearanceBar appearance={appearance.get(row.id)} name={row.name}/>
              </span>
              {run.excluded.includes(row.id)
                || (appearance.size ? ["retired", "rare"].includes(appearance.get(row.id)?.status ?? "") : row.benched)
                ? <button type="button" disabled={!!sampleRun} onClick={() => toggleTarget(row.id,true)}>Restore</button>
                : <button type="button" disabled={!!sampleRun} onClick={() => toggleTarget(row.id,false)}>Set aside</button>}
            </div>)}
          </details>
        </section>}
    </>}
    <div className="personal-support" role="group" aria-label="Research, guidance and saved data">
      {!starter && <TournamentHeader activeTab="shootout"/>}
    {starter
      ? <details className="starter-more">
        <summary>Privacy and saved progress</summary>
        <TournamentHeader activeTab="shootout"/>
        {supportDetails}
      </details>
      : supportDetails}
    </div>
    </div>
    </div>
    </div>
      {listeningReminder.open
        &&<BeforeYouListen
          personal
          onMeasurementChoice={measurement||sampleRun
            ?undefined
            :kind=>{
              listeningReminder.dismiss();
              if(kind==="database")browseMeasurements();else window.location.href=kind==="saved"
                ?"/shootout?tab=measurements#saved-measurements"
                :"/shootout?tab=measurements";
            }}
          skip={listeningReminder.skip}
          onSkipChange={listeningReminder.setSkip}
          onReady={listeningReminder.ready}
        />}
      {consent.dialog}
    </main>;
}
