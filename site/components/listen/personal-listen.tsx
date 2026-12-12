"use client";
// Personal on the Listen screen. All behaviour comes from usePersonalSession, the same hook the old
// /shootout/personal page uses; this file only draws it.
import { useEffect, useRef, useState } from "react";
import { Headphones } from "lucide-react";
import AutoEqCurveStatus from "@/components/autoeq-curve-status";
import BeforeYouListen from "@/components/before-you-listen";
import EqRunExports from "@/components/eq-run-exports";
import HeadphonePicker from "@/components/headphone-picker";
import PersonalAppearanceBar from "@/components/personal-appearance";
import PersonalPodium, { PersonalTuneLink } from "@/components/personal-podium";
import PersonalResearchSharing from "@/components/personal-research-sharing";
import PersonalTargetPicker from "@/components/personal-target-picker";
import PersonalThemePicker from "@/components/personal-theme-picker";
import { download, downloadText, usePersonalSession } from "@/components/use-personal-session";
import { navigateFresh } from "@/lib/browser-navigation";
import { listeningPool } from "@/lib/music-catalog";
import { musicDisplayTitle } from "@/lib/music-display";
import { personalSharingSummary } from "@/lib/personal-contribution-status";
import { type PersonalPlayback } from "@/lib/personal-playback";
import { PERSONAL_KEY, exportPersonalRuns, usesJointFit, type PersonalMusic } from "@/lib/personal-shootout";
import { retainedSongFor } from "@/lib/personal-start-status";
import { Button, Chip, Row, Select, Sheet, Switch } from "@/components/kit";
import ListenDeck from "./listen-deck";
import { Ballot, CommunityInvite, ListenFrame, SoundTiles, StageNote } from "./listen-parts";

const songs = [...listeningPool].sort((a, b) => a.title.localeCompare(b.title));

export default function PersonalListen() {
  const { damagedRuns, adminTesting, advance, communitySharing, submissionStatus, appearance, browseMeasurements, browseRequest, budget, builtInTargets, canChoose, changePassageRequirement, changePool, chooseMusic, choosePlayback, communityChanged, completed, confirmFinalists, consent, continueAfterChoice, currentFavorite, done, eligible, error, excludedRecordings, exploreMore, exportId, finalistReadiness, headphoneType, importMeasurement, includedRecordings, listenSide, listeningReminder, localOnly, localTargets, measurement, measurementId, measurements, music, musicChooserOpen, musicReady, notice, now, onMusicPlayback, pair, pairSources, pairToken, passageHistory, passageRequired, pauseAndReview, playback, playbackMeasurement, playbackReady, playbackTargets, player, pool, poolChoice, practice, ready, researchStatus, resultSources, results, resumeListening, reviewButton, reviewing, run, runs, safely, sampleRun, save, selectMeasurement, setBudget, setExportTargetId, setHeadphoneType, setListenSide, setMeasurements, setMusicChooserOpen, setNotice, setPractice, setUploadedSong, sharing, sharingChanged, shortlist, standings, start, startBlock, startedAt, starter, storageError, targets, targetsLoading, tested, toggleTarget, undoChoice, updateHeard, uploadMatchingPreset, uploadedSong, voteHold } = usePersonalSession();
  const root = useRef<HTMLElement>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [exportMessage, setExportMessage] = useState<{ text: string; ok?: boolean; recovery?: string } | null>(null);
  const recoveryFile = "personal-tournament-RECOVERY-damaged-data.txt";
  function exportAll() {
    const file = exportPersonalRuns(() => localStorage.getItem(PERSONAL_KEY));
    if (file.kind === "runs") { downloadText("personal-tournament-all.json", file.text); setExportMessage({ ok: true, text: `Exported ${file.runs.length} saved ${file.runs.length === 1 ? "run" : "runs"}.` }); }
    else setExportMessage(file.kind === "damaged" ? { text: file.message, recovery: file.text } : { text: file.message });
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Follows a request counter owned by the session hook.
  useEffect(() => { if (browseRequest) setSetupOpen(true); }, [browseRequest]);

  const contribution = personalSharingSummary(sharing, communitySharing, { testOnly: adminTesting, practice });
  const sharingLabels = <span className="yy-sharing-labels">{contribution.parts.map(part => <span key={part}>{part}</span>)}</span>;
  const duel = !!run && !reviewing && !results && !!pair && playbackReady;
  const showResults = !!run && !reviewing && (results || !pair);
  const sessionDone = run ? Math.min(run.budget, Math.max(0, completed - (run.checkpoint - run.budget))) : 0;
  const exportRow = pool.find(row => row.id === exportId);
  const exportTarget = exportRow && resultSources.resolve(exportRow);

  const musicRows = <>
    <Row label="Music">
      <Select aria-label="Music source" value={music.mode} onChange={event => { const mode = event.target.value as PersonalMusic["mode"]; chooseMusic({ mode, ids: mode === "pool" ? [] : mode === "upload" ? music.ids : music.ids.length ? mode === "song" ? music.ids.slice(0, 1) : music.ids : mode === "song" ? [listeningPool[0].url] : [] }); }}>
        <option value="pool">Random library songs</option><option value="song">One library song</option><option value="playlist">My playlist</option><option value="upload">From my device</option>
      </Select>
    </Row>
    {music.mode === "song" && <Row label="Song">
      <Select aria-label="Song to keep" value={music.ids[0] || ""} onChange={event => chooseMusic({ mode: "song", ids: [event.target.value] })}>
        {songs.map(track => <option key={track.url} value={track.url}>{musicDisplayTitle(track.title)} · {track.artist}</option>)}
      </Select>
    </Row>}
    {music.mode === "playlist" && <div className="yy-picklist" role="group" aria-label={`Playlist songs, ${music.ids.length} chosen`}>
      {songs.map(track => { const on = music.ids.includes(track.url); return <button type="button" key={track.url} aria-pressed={on} onClick={() => chooseMusic({ mode: "playlist", ids: on ? music.ids.filter(id => id !== track.url) : [...music.ids, track.url] })}>{musicDisplayTitle(track.title)}<small>{track.artist}</small></button>; })}
    </div>}
    {music.mode === "upload" && <p className="yy-note">Start, then pick the file from the song name under the waveform. It stays on this device.</p>}
  </>;

  const setup = <>
    <div className="yy-legacy shell"><HeadphonePicker browseRequest={browseRequest} rows={measurements} selectedId={measurementId} headphoneType={measurement?.type || headphoneType}
      onType={type => { player.current?.stop(); setHeadphoneType(type); selectMeasurement(""); }} onSelect={selectMeasurement} onClear={() => selectMeasurement("")} onImport={importMeasurement}
      onUpload={() => navigateFresh("/shootout?tab=measurements")} onEdit={() => navigateFresh("/shootout?tab=measurements")}
      onDelete={id => safely(() => { const next = measurements.filter(row => row.id !== id); localStorage.setItem("target-lab-measurements", JSON.stringify(next)); setMeasurements(next); if (id === measurementId) selectMeasurement(""); })}/></div>
    {musicRows}
    <Row label="Loudness" hint={playback.loudnessTarget === "off" ? "Songs may differ a lot in level" : undefined}>
      <Select aria-label="Track loudness target" value={playback.loudnessTarget} onChange={event => choosePlayback({ ...playback, loudnessTarget: event.target.value as PersonalPlayback["loudnessTarget"] })}>
        <option value="-14">−14 LUFS</option><option value="-16">−16 LUFS</option><option value="-18">−18 LUFS</option><option value="off">Off</option>
      </Select>
    </Row>
    <Row label="Left/right matching" hint={playback.channelMode === "uploaded" ? measurement?.channelMatchPreset ? measurement.channelMatchFileName || "Saved preset" : "Needs a two-channel TXT preset" : undefined}>
      {playback.channelMode === "uploaded" && <label className="yy-button yy-file">Preset<input aria-label="Upload two-channel PEQdB or Qudelix TXT preset" type="file" accept=".txt" disabled={!measurement} onChange={event => { const file = event.target.files?.[0]; if (file) void uploadMatchingPreset(file); event.target.value = ""; }}/></label>}
      <Select aria-label="Personal channel matching" value={playback.channelMode} onChange={event => choosePlayback({ ...playback, channelMode: event.target.value as PersonalPlayback["channelMode"] })}>
        <option value="auto">Auto</option><option value="uploaded">Uploaded</option><option value="off">Off</option>
      </Select>
    </Row>
    <Row label="Per session">
      <Select aria-label="Comparisons per session" value={budget} onChange={event => setBudget(Number(event.target.value))}>{[10, 20, 40].map(size => <option key={size} value={size}>{size} comparisons</option>)}</Select>
    </Row>
    <details className="yy-more"><summary>Sound settings to compare · {pool.length}</summary><div className="yy-legacy shell"><PersonalTargetPicker publicTargets={targets} defaultPublicTargets={builtInTargets} localTargets={localTargets} choice={poolChoice} type={measurement?.type} onChange={changePool}/></div></details>
    <details className="yy-more"><summary>Results look</summary><div className="yy-legacy shell"><PersonalThemePicker/></div></details>
    {/* Kept mounted: it reports the sharing choice the run needs before it can start. */}
    {!sampleRun && <details className="yy-more" data-sharing={contribution.kind}><summary>Sharing · {sharingLabels}</summary><p>{contribution.text}</p>{submissionStatus && <p role="status" data-submission>{submissionStatus}</p>}<div className="yy-legacy shell"><PersonalResearchSharing onChange={sharingChanged} onCommunityChange={communityChanged}/></div>{researchStatus && <p role="status">{researchStatus}</p>}</details>}
    <details className="yy-more"><summary>Saved runs · {runs.length}</summary>
      {runs.map(saved => <Row key={saved.context} label={saved.label} hint={`${!usesJointFit(saved) ? "Archived · " : ""}${saved.choices.filter(choice => choice.result !== "skip").length} comparisons`}>
        <Button onClick={() => download("personal-tournament.json", saved)}>Export</Button>
        <Button weight="quiet" onClick={() => { if (window.confirm("Delete this personal run from this browser? This cannot be undone.")) safely(() => { save(runs.filter(row => row.context !== saved.context)); player.current?.stop(); }); }}>Delete</Button>
      </Row>)}
      <Row label="Everything saved here"><Button onClick={exportAll}>Export all</Button></Row>
      {exportMessage && <p className="yy-message" data-tone={exportMessage.ok ? undefined : "danger"} role="status">{exportMessage.text} {exportMessage.recovery !== undefined && <Button weight="quiet" onClick={() => downloadText(recoveryFile, exportMessage.recovery!, "text/plain")}>Download recovery data</Button>}</p>}
      <a className="yy-link" href="/my-data">Manage or erase browser data</a>
    </details>
    <a className="yy-link" href="/glossary/methodology#personal-tournament">How the tournament works</a>
  </>;

  const options = <>
    <Row label="Setup" hint={measurement?.name}><Button onClick={() => setSetupOpen(true)}>Open</Button></Row>
    <Row label="Same passage on both" hint={passageRequired ? "Five seconds each before you choose" : "Off: play both, then choose"}><Switch label="Require the same passage on both sides" checked={passageRequired} onChange={changePassageRequirement}/></Row>
    <Row label="Practice" hint="The next choice is not saved"><Switch label="Practice" checked={practice} onChange={value => { player.current?.stop(); player.current?.reset(); setPractice(value); setNotice(value ? "Practice: this choice does not count." : ""); }}/></Row>
    <Row label="Before you listen" hint="Volume and other EQ"><Button onClick={() => { player.current?.stop(); listeningReminder.show(); }}>Open</Button></Row>
  </>;

  const summary = <>
    {adminTesting && <Chip>Private test</Chip>}
    {practice && <Chip>Practice</Chip>}
    <Button weight="quiet" aria-haspopup="dialog" onClick={() => setSetupOpen(true)}><Headphones size={16} aria-hidden="true"/><span>{measurement?.name ?? "Choose headphones"}</span></Button>
  </>;

  const panel = !run ? null : <>
    <h2>{done ? "Finalists checked" : run.phase === "confirm" ? "Checking finalists" : "Exploring"}</h2>
    <p className="yy-stat"><strong>{completed}</strong> saved · {tested.length} of {standings.length} heard</p>
    <progress className="yy-progress" aria-label="Comparisons this session" max={run.budget} value={sessionDone}/>
    <p className="yy-note">{sessionDone} of {run.budget} this session</p>
    {now - startedAt >= 15 * 60000 && !results && <p className="yy-note" role="status">Time for a break. Progress is saved.</p>}
    {duel && <Button wide onClick={pauseAndReview}>Pause and see results</Button>}
    {duel && <Button wide weight="quiet" onClick={() => advance("skip")}>Skip this pair</Button>}
    {!sampleRun && <Button wide weight="quiet" disabled={!run.choices.length} title="Removes your last answer from this browser and replays that pair." onClick={undoChoice}>Undo last choice</Button>}
    {localOnly && !sampleRun && <p className="yy-note">This run stays on this device because of its targets.</p>}
    {!sampleRun && submissionStatus && <p className="yy-note" role="status" data-submission>{submissionStatus}</p>}
  </>;

  if (!ready || targetsLoading) return <ListenFrame mode="personal"><StageNote title="Loading…"/></ListenFrame>;
  return <>
    <ListenFrame mode="personal" summary={summary} panel={panel} rootRef={root} inert={listeningReminder.open}>
      {(error || storageError) && <p className="yy-message" data-tone="danger" role="alert">{storageError || error} {damagedRuns !== null && <Button weight="quiet" onClick={() => downloadText(recoveryFile, damagedRuns, "text/plain")}>Download recovery data</Button>} <Button weight="quiet" onClick={() => window.location.reload()}>Reload</Button></p>}
      {starter ? <StageNote title="Find the sound you like" actions={<Button weight="primary" disabled={!!startBlock} aria-describedby={startBlock ? "yy-start-reason" : undefined} onClick={() => void consent.ask(start)}>Start</Button>}>
          <p>Two sounds at a time, names hidden. Your ranking builds as you choose.</p>
          <Row label="Headphones"><Button onClick={() => setSetupOpen(true)}>{measurement?.name ?? "Choose"}</Button></Row>
          {musicRows}
          <Row className="yy-sharing-row" label="Sharing" hint={contribution.text}>{sharingLabels}</Row>
          <Row label="More setup" hint={`${pool.length} sound settings · ${budget} per session`}><Button onClick={() => setSetupOpen(true)}>Open</Button></Row>
          {startBlock && <p id="yy-start-reason" className="yy-note" role="status">{startBlock.message} {startBlock.kind === "sharing-unavailable" && <Button weight="quiet" onClick={() => window.dispatchEvent(new Event("yinyang-data-changed"))}>Check again</Button>}</p>}
        </StageNote>
        : reviewing && run ? <StageNote title={reviewing.result === "tie" ? "Tie saved" : `Preferred ${reviewing.result.toUpperCase()} · saved`} actions={<Button weight="primary" ref={reviewButton} onClick={continueAfterChoice}>{run.paused || !pair ? "See results" : "Next pair"}</Button>}>
          <div className="yy-review">{reviewing.pair.map((id, index) => <div key={id}><strong>Sound {index ? "B" : "A"}</strong><PersonalAppearanceBar appearance={appearance.get(id)} name={`Sound ${index ? "B" : "A"}`}/></div>)}</div>
        </StageNote>
        : showResults && run ? <div className="yy-results-stage personal-results" tabIndex={-1}>
          {sampleRun && <p className="yy-note" role="status">Sample results. Nothing here is saved.</p>}
          <div className="yy-legacy"><PersonalPodium run={run}/></div>
          <p className="yy-note" role="status">{currentFavorite ? `Current favourite: ${currentFavorite.name}.` : tested.length ? "No clear favourite yet." : "Compare a few pairs to build your ranking."} {finalistReadiness?.reason}</p>
          <ol className="yy-results">{shortlist.map(row => <li key={row.id}><strong>{row.name}</strong><span>{row.wins} preferred · {row.losses} not · {row.ties} tied</span><PersonalTuneLink id={row.id} name={row.name}/></li>)}</ol>
          <div className="yy-actions">
            {results && !done && pair && <Button weight="primary" onClick={resumeListening}>Resume listening</Button>}
            <Button onClick={exploreMore}>{sampleRun ? "Back to my tournament" : `Explore ${run.budget} more`}</Button>
            <Button disabled={!!sampleRun || !finalistReadiness?.ready} onClick={confirmFinalists}>Check top {Math.min(3, shortlist.length)} on other music</Button>
          </div>
          {!sampleRun && tested.length > 0 && <CommunityInvite/>}
          {measurement && !sampleRun && eligible.length > 0 && <details className="yy-more"><summary>Make EQ settings</summary>
            <Row label="For"><Select aria-label="Make EQ settings for" value={exportId} onChange={event => setExportTargetId(event.target.value)}>{eligible.filter(row => row.heard > 0).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</Select></Row>
            <div className="yy-legacy shell"><AutoEqCurveStatus {...resultSources}/>{exportTarget?.points.length ? <EqRunExports scope="personal" onCompare={() => player.current?.stop()} measurement={measurement} target={exportTarget}/> : null}</div>
          </details>}
          <details className="yy-more"><summary>All sound settings · {standings.length}</summary>
            {standings.map(row => { const out = run.excluded.includes(row.id) || (appearance.size ? ["retired", "rare"].includes(appearance.get(row.id)?.status ?? "") : row.benched); return <Row key={row.id} label={row.name} hint={<PersonalAppearanceBar appearance={appearance.get(row.id)} name={row.name}/>}>
              <Button disabled={!!sampleRun} onClick={() => toggleTarget(row.id, out)}>{out ? "Restore" : "Set aside"}</Button>
            </Row>; })}
          </details>
          <Button weight="quiet" onClick={() => download("personal-tournament.json", run)}>Export this run</Button>
        </div>
        : run && !playbackReady ? <StageNote title="Add your channel preset" actions={<Button weight="primary" onClick={() => setSetupOpen(true)}>Open setup</Button>}><p>Uploaded matching needs a two-channel preset, or choose Auto or Off.</p></StageNote>
        : null}

      {duel && pair && <div className="yy-play-area personal-duel">
        {!pairSources.ready && <div className="yy-legacy"><AutoEqCurveStatus {...pairSources}/></div>}
        <SoundTiles active={listenSide} playing={playing} disabled={!pairSources.ready} onListen={side => void player.current?.listen(side)} tiles={[{ name: "A" }, { name: "B" }]}/>
        <ListenDeck key={pairToken} ref={player} surfaces={() => root.current} options={options} freeListening={!passageRequired}
          songActions={music.mode !== "upload" && listeningPool.filter(track => !excludedRecordings.includes(track.url) && (!includedRecordings || includedRecordings.includes(track.url))).length > 1 && <Button onClick={() => void player.current?.randomSong()}>Another song</Button>}
          musicChooserOpen={musicChooserOpen} onMusicChooserOpenChange={setMusicChooserOpen} passageHistory={passageHistory}
          onPlaybackChange={value => { setPlaying(value); onMusicPlayback(value); }} beforePlayback={listeningReminder.request} retainedFile={retainedSongFor(music.mode, run?.phase, uploadedSong)} onFileChosen={setUploadedSong}
          pair={pairSources.ready ? pair : null} testMode={music.mode === "upload" ? "bring" : "blind"} personalOnly excludedRecordingIds={excludedRecordings} includedRecordingIds={includedRecordings} loudnessTarget={playback.loudnessTarget} targets={playbackTargets} suggestions={[]} measurement={playbackMeasurement} consent={false}
          onSideChange={setListenSide} onHeard={updateHeard} onPassagePlay={() => void player.current?.playPassage()}/>
        <Ballot locked={!canChoose} reason={voteHold ?? (passageRequired ? "Listen to both first" : "Play both A and B first")} onVote={advance}/>
        {(notice || !musicReady) && <p className="yy-message" role="status">{!musicReady ? "Choose music in Setup to continue." : notice}</p>}
      </div>}
    </ListenFrame>

    <Sheet open={setupOpen} onClose={() => setSetupOpen(false)} title="Setup" actions={<Button weight="primary" onClick={() => setSetupOpen(false)}>Done</Button>}>{setup}</Sheet>
    {listeningReminder.open && <BeforeYouListen personal skip={listeningReminder.skip} onSkipChange={listeningReminder.setSkip} onReady={listeningReminder.ready}
      onMeasurementChoice={measurement || sampleRun ? undefined : kind => { listeningReminder.dismiss(); if (kind === "database") browseMeasurements(); else window.location.href = kind === "saved" ? "/shootout?tab=measurements#saved-measurements" : "/shootout?tab=measurements"; }}/>}
    {consent.dialog}
  </>;
}
