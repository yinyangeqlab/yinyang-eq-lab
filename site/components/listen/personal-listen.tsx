"use client";
// Personal on the Listen screen. All behaviour comes from usePersonalSession; this file only draws it.
import ShootoutSongList from "@/components/shootout-song-list";
import { Fragment, useEffect, useRef, useState } from "react";
import { Headphones } from "lucide-react";
import AutoEqCurveStatus from "@/components/autoeq-curve-status";
import BeforeYouListen from "@/components/before-you-listen";
import EqRunExports from "@/components/deferred-eq-run-exports";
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
import { useOwnMusic } from "@/lib/use-own-music";
import { personalSharingSummary } from "@/lib/personal-contribution-status";
import { LOUDNESS_TARGETS, loudnessTargetHint, loudnessTargetText, type PersonalPlayback } from "@/lib/personal-playback";
import { PERSONAL_KEY, checkpointFinalists, exportedRun, exportPersonalRuns, usesJointFit, type PersonalMusic, type PersonalRun } from "@/lib/personal-shootout";
import { retainedSongFor } from "@/lib/personal-start-status";
import { Button, Chip, Row, Select, Sheet, Switch } from "@/components/kit";
import ListenDeck from "./listen-deck";
import { Ballot, CommunityInvite, focusLost, HiddenPairStatus, ListenFrame, SheetGroup, SoundTiles, StageNote } from "./listen-parts";
import EarSetupRows from "@/components/ear-setup-rows";

export default function PersonalListen() {
  const {
    damagedRuns,
    adminTesting,
    advance,
    communitySharing,
    submissionStatus,
    appearance,
    browseMeasurements,
    browseRequest,
    budget,
    builtInTargets,
    canChoose,
    changePassageRequirement,
    changePool,
    checkProgress,
    checksFinished,
    checksMusicNote,
    chooseMusic,
    choosePlayback,
    communityChanged,
    completed,
    confirmFinalists,
    consent,
    continueAfterChoice,
    continueRun,
    currentFavorite,
    deleteMeasurement,
    done,
    error,
    excludedRecordings,
    exploreMore,
    exportable,
    exportId,
    finalistReadiness,
    finalistsNeedSongs,
    headphoneType,
    importMeasurement,
    includedRecordings,
    interrupted,
    leftOut,
    listenSide,
    listeningReminder,
    localOnly,
    localTargets,
    measurement,
    measurementId,
    measurements,
    music,
    musicChooserOpen,
    musicReady,
    notice,
    now,
    pair,
    pairSources,
    retryPairSources,
    pairToken,
    passageHistory,
    passageRequired,
    pauseAndReview,
    playback,
    playbackMeasurement,
    playbackReady,
    playbackTargets,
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
    setExportTargetId,
    setHeadphoneType,
    setListenSide,
    setMusicChooserOpen,
    setNotice,
    setPractice,
    setUploadedSong,
    sharing,
    sharingChanged,
    shortlist,
    standings,
    start,
    startBlock,
    startedAt,
    starter,
    storageError,
    targets,
    targetsLoading,
    tested,
    toggleTarget,
    undoChoice,
    updateHeard,
    uploadMatchingPreset,
    uploadedSong,
    voteHold,
    waitingRun
  } = usePersonalSession();
  const root = useRef<HTMLElement>(null);
  /** Setup opens at the part asked for. "card" leaves out what the start screen already shows. */
  const [setup, setSetup] = useState<{ open: boolean; at?: "headphones" | "sounds" | "runs"; card?: boolean }>({ open: false });
  const setupOpen = setup.open;
  const [songsOpen, setSongsOpen] = useState(false);
  const ownMusic = useOwnMusic();
  const [playing, setPlaying] = useState(false);
  const [exportMessage, setExportMessage] = useState<{ text: string; ok?: boolean; recovery?: string } | null>(null);
  /** Why one saved run could not go on, and what that was checked with. The reason holds for that run until any of it changes. */
  const [stuck, setStuck] = useState<{ context: string; reason: string; checked: readonly unknown[] } | null>(null);
  const checkedWith = [measurements, targets, localTargets, adminTesting];
  const whyStuck = (saved: PersonalRun) => stuck?.context === saved.context
    && stuck.checked.every((value, index) => value === checkedWith[index]) ? stuck.reason : "";
  async function goOn(saved: PersonalRun) {
    const reason = await continueRun(saved);
    setStuck(reason ? { context: saved.context, reason, checked: checkedWith } : null);
    if (!reason) setSetup(old => ({ ...old, open: false }));
  }
  const recoveryFile = "personal-tournament-RECOVERY-damaged-data.txt";
  function exportAll() {
    const file = exportPersonalRuns(() => localStorage.getItem(PERSONAL_KEY));
    if (file.kind === "runs") {
      downloadText("personal-tournament-all.json", file.text);
      setExportMessage({ ok: true, text: `Exported ${file.runs.length} saved ${file.runs.length === 1 ? "run" : "runs"}.` });
    }
    else setExportMessage(file.kind === "damaged" ? { text: file.message, recovery: file.text } : { text: file.message });
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Follows a request counter owned by the session hook.
  useEffect(() => { if (browseRequest) setSetup({ open: true, card: true }); }, [browseRequest]);
  // A sheet starts at its close button. Go on to the part asked for, for the eye and the keyboard alike.
  useEffect(() => {
    if (!setup.open || !setup.at) return;
    const part = document.getElementById(`setup-${setup.at}`);
    part?.scrollIntoView({ block: "start" });
    part?.focus({ preventScroll: true });
  }, [setup]);

  const comparisons = (saved: PersonalRun) => {
    const count = saved.choices.filter(choice => choice.result !== "skip").length;
    return `${count} ${count === 1 ? "comparison" : "comparisons"}`;
  };
  const named = (saved: PersonalRun) => `${saved.label}, ${comparisons(saved)}`;
  const contribution = personalSharingSummary(sharing, communitySharing, { testOnly: adminTesting, practice, localOnly });
  const sharingLabels = <span className="yy-sharing-labels">{contribution.parts.map(part => <span key={part}>{part}</span>)}</span>;
  const duel = !!run && !reviewing && !results && !!pair && playbackReady;
  const savedChoice = !reviewing ? "" : reviewing.result === "tie" ? "Tie Saved" : `Preferred ${reviewing.result.toUpperCase()} · saved`;
  /** Read out once when voting opens and once when the choice is saved. Names stay out of it. */
  const announcement = savedChoice || (duel && canChoose ? "Both sounds heard. You can vote now." : "");
  const checksNeedSongs = !sampleRun && !!finalistReadiness?.ready && !checksFinished && finalistsNeedSongs;
  // A target near the top that lost too often comes up less, and will not be among the finalists. Once the checks run, the finalists stay.
  const leftOutOfChecks = finalistReadiness?.ready && run?.phase !== "confirm"
    ? shortlist.filter(row => !finalistReadiness.ids.includes(row.id) && appearance.get(row.id)?.status === "rare").map(row => row.name) : [];
  const showResults = !!run && !reviewing && (results || !pair);
  const sessionDone = run ? Math.min(run.budget, Math.max(0, completed - (run.checkpoint - run.budget))) : 0;
  /** Sets a target aside or restores it. Without a finalist the finished checks no longer hold, so ask first. */
  function setAside(id: string, name: string, restore: boolean) {
    if (!restore && run?.phase === "confirm" && run.finalists.includes(id) && !window.confirm(
      `Set aside ${name}? It is one of your finalists, so the finalist checks end and their result goes away.${checkpointFinalists(run).includes(id) ? " Restore it before you continue listening to bring them back." : ""}`
    )) return;
    toggleTarget(id, restore);
  }
  const exportRow = pool.find(row => row.id === exportId);
  const exportTarget = exportRow && resultSources.resolve(exportRow);

  /** The Jukebox in its own sheet, which stays put while every added song restarts the player and its Music sheet. */
  const openSongs = () => { setMusicChooserOpen(false); setSongsOpen(true); };
  // Every music change rebuilds the player and its Music sheet, which drops the keyboard's place. Put it back on the
  // source menu while the sheet stays open, or on the song button once it closes.
  const sheetOpen = musicChooserOpen || songsOpen, hadSheet = useRef(false), changedSource = useRef(false);
  useEffect(() => {
    if (changedSource.current && musicChooserOpen) document.querySelector<HTMLElement>(
      'dialog[open] select[aria-label="Music source"]'
    )?.focus();
    else if (hadSheet.current && !sheetOpen && focusLost()) root.current?.querySelector<HTMLElement>(".yy-song")?.focus();
    changedSource.current = false;
    hadSheet.current = sheetOpen;
  }, [sheetOpen, musicChooserOpen, pairToken]);
  const sourceRow = <Row
      label="Music From"
      hint={checksMusicNote || undefined}
    >
      <Select
        aria-label="Music source"
        value={music.mode}
        onChange={event => {
          const mode = event.target.value as PersonalMusic["mode"];
          changedSource.current = musicChooserOpen;
          if (mode === "playlist" && !music.ids.length) openSongs();
          chooseMusic({
            mode,
            ids: mode === "pool"
              ? []
              : mode === "upload"
                ? music.ids
                : music.ids.length ? mode === "song" ? music.ids.slice(0, 1) : music.ids : mode === "song" ? [listeningPool[0].url] : []
          });
        }}
      >
        <option value="pool">Random library songs</option>
          <option value="song">One library song</option>
          <option value="playlist">My playlist</option>
          <option value="upload">My music</option>
      </Select>
    </Row>;
  const songCount = `${music.ids.length} ${music.ids.length === 1 ? "song" : "songs"}`;
  const keptSong = music.mode === "song" ? listeningPool.find(track => track.url === music.ids[0]) : undefined;
  const songsRow = music.mode === "song"
    ? <Row label="Song" hint={keptSong && `${musicDisplayTitle(keptSong.title, keptSong.url)} · ${keptSong.artist}`}>
      <Button onClick={openSongs}>Change song</Button>
    </Row>
    : music.mode === "playlist"
      ? <Row label="My Playlist" hint={music.ids.length ? songCount : "None yet"}>
        <Button onClick={openSongs}>{music.ids.length ? "Edit playlist" : "Choose songs"}</Button>
      </Row>
      : null;
  const musicRows = <>
    {sourceRow}
    {songsRow}
    {music.mode === "upload" && <p className="yy-note">Start, then choose the file from the song beside Play. It stays on this device.</p>}
  </>;

  const soundRows = <>
    <Row label="Loudness" hint={loudnessTargetHint(playback.loudnessTarget)}>
      <Select
        aria-label="Track loudness target"
        value={playback.loudnessTarget}
        onChange={event => choosePlayback({ ...playback, loudnessTarget: event.target.value as PersonalPlayback["loudnessTarget"] })}
      >
        {LOUDNESS_TARGETS.map(target => <option key={target} value={target}>{loudnessTargetText(target)}</option>)}
      </Select>
    </Row>
    <Row
      label="Left/Right Matching"
      hint={playback.channelMode === "uploaded"
        ? measurement?.channelMatchPreset ? measurement.channelMatchFileName || "Saved preset" : "Needs a two-channel TXT preset"
        : playback.channelMode === "off" ? "Both sides play uncorrected" : "Evens out your headphone’s two sides"}
    >
      {playback.channelMode === "uploaded"
        && <label className="yy-button yy-file">
          Preset
          <input
            aria-label="Upload two-channel PEQdB or Qudelix TXT preset"
            type="file"
            accept=".txt"
            disabled={!measurement}
            onChange={event => {
              const file = event.target.files?.[0];
              if (file) void uploadMatchingPreset(file);
              event.target.value = "";
            }}
          />
        </label>}
      <Select
        aria-label="Personal channel matching"
        value={playback.channelMode}
        onChange={event => choosePlayback({ ...playback, channelMode: event.target.value as PersonalPlayback["channelMode"] })}
      >
        <option value="auto">Auto</option><option value="uploaded">Uploaded</option><option value="off">Off</option>
      </Select>
    </Row>
    <EarSetupRows/>
  </>;
  const poolName = poolChoice.mode === "custom"
    ? `${poolChoice.starter ? "Quick starter" : "Your own"} · ${pool.length}`
    : `All ${pool.length}`;

  const setupParts = <div className="yy-setup">
    {run && !setup.card
      && <p className="yy-note">
        Headphones, loudness, left/right matching and sounds each keep their own run. Change one and you start or resume
        a different run; change it back to pick up this one.
      </p>}
    <SheetGroup id="setup-headphones" title="Headphones">
      <div className="yy-legacy shell">
        {leftOut && <p role="status">{leftOut}</p>}
        <HeadphonePicker
          browseRequest={browseRequest}
          rows={measurements}
          selectedId={measurementId}
          headphoneType={measurement?.type || headphoneType}
      onType={type => { player.current?.stop(); setHeadphoneType(type); selectMeasurement(""); }}
        onSelect={selectMeasurement}
        onClear={() => selectMeasurement("")}
        onImport={importMeasurement}
      onUpload={() => navigateFresh("/shootout?tab=measurements")} onEdit={() => navigateFresh("/shootout?tab=measurements")}
      onDelete={deleteMeasurement}
      />
      </div>
      </SheetGroup>
    {!setup.card && <SheetGroup title="Music">{musicRows}</SheetGroup>}
    {!setup.card && <SheetGroup title="Playback">{soundRows}</SheetGroup>}
    <SheetGroup id="setup-sounds" title="Sounds to Compare">
      <div className="yy-legacy shell">
        <PersonalTargetPicker
          publicTargets={targets}
          defaultPublicTargets={builtInTargets}
          localTargets={localTargets}
          choice={poolChoice}
          type={measurement?.type}
          onChange={changePool}
        />
      </div>
    </SheetGroup>
    {/* Kept mounted: it reports the sharing choice the run needs before it can start. */}
    {!sampleRun
      && <SheetGroup title="Sharing" data-sharing={contribution.kind}>
        <p>{contribution.text}</p>
        {submissionStatus && <p role="status" data-submission>{submissionStatus}</p>}
        <div className="yy-legacy shell"><PersonalResearchSharing onChange={sharingChanged} onCommunityChange={communityChanged}/></div>
        {researchStatus && <p role="status">{researchStatus}</p>}
      </SheetGroup>}
    <SheetGroup id="setup-runs" title={`Saved runs · ${runs.length}`}>
      {runs.map(saved => <Fragment key={saved.context}><Row
        label={saved.label}
        hint={`${saved === run ? "Open now · " : !usesJointFit(saved) ? "Archived · " : ""}${comparisons(saved)} · ${saved.candidates.length} sounds`}
      >
        {saved !== run && !sampleRun && usesJointFit(saved) && <Button aria-label={`Continue ${named(saved)}`} onClick={() => void goOn(saved)}>Continue</Button>}
        <Button aria-label={`Export ${named(saved)}`} onClick={() => download("personal-tournament.json", exportedRun(saved))}>Export</Button>
        <Button
          weight="quiet"
          aria-label={`Delete ${named(saved)}`}
          onClick={() => {
            if (window.confirm(
              `Delete this personal run from this browser? This cannot be undone.\n\n${named(saved)}`
            )) safely(() => { save(runs.filter(row => row.context !== saved.context)); player.current?.stop(); });
          }}
        >
          Delete
        </Button>
      </Row>
      {whyStuck(saved) && <p className="yy-message" data-tone="danger" role="status">{whyStuck(saved)}</p>}
      </Fragment>)}
      <Row label="Everything Saved Here"><Button onClick={exportAll}>Export all</Button></Row>
      {exportMessage
        && <p className="yy-message" data-tone={exportMessage.ok ? undefined : "danger"} role="status">
          {exportMessage.text} {exportMessage.recovery !== undefined
            && <Button weight="quiet" onClick={() => downloadText(recoveryFile, exportMessage.recovery!, "text/plain")}>
              Download recovery data
            </Button>}
        </p>}
      <a className="yy-link" href="/my-data">Manage or erase browser data</a>
    </SheetGroup>
    <SheetGroup title="Results Look"><div className="yy-legacy shell"><PersonalThemePicker/></div></SheetGroup>
    <a className="yy-link" href="/glossary/methodology#personal-tournament">How the tournament works</a>
  </div>;

  const settings = !run || sampleRun ? null : <>
    {duel
      && <>
        <Row
          label="Same Passage on Both"
          hint={passageRequired ? "Hear five seconds of each before you choose" : "Off: play both, then choose"}
        >
          <Switch label="Require the same passage on both sides" checked={passageRequired} onChange={changePassageRequirement}/>
        </Row>
    <Row label="Practice" hint={practice ? "On: your next choice is not saved" : "Try a choice without saving it"}>
      <Switch
        label="Practice"
        checked={practice}
        onChange={value => {
          player.current?.stop();
          player.current?.reset();
          setPractice(value);
          setNotice(value ? "Practice: this choice does not count." : "");
        }}
      />
    </Row>
    <EarSetupRows/>
    </>}
    <dl className="yy-facts">
      <div><dt>Loudness</dt><dd>{loudnessTargetText(playback.loudnessTarget)}</dd></div>
      <div>
        <dt>Left/right matching</dt>
        <dd>{playback.channelMode === "auto" ? "Auto" : playback.channelMode === "uploaded" ? "Uploaded" : "Off"}</dd>
      </div>
      <div><dt>Sounds to Compare</dt><dd>{poolName}</dd></div>
      <div><dt>Sharing</dt><dd>{sharingLabels}</dd></div>
    </dl>
    <div className="yy-actions">
      <Button data-setup="change" aria-haspopup="dialog" onClick={() => setSetup({ open: true })}>Change setup</Button>
    </div>
  </>;

  const options = <Row label="Before You Listen" hint="Check your volume and turn off other EQ">
    <Button onClick={() => { player.current?.stop(); listeningReminder.show(); }}>Show</Button>
  </Row>;

  const summary = <>
    {adminTesting && <Chip>Private test</Chip>}
    {practice && <Chip>Practice</Chip>}
    <Button
      weight="quiet"
      data-setup="headphones"
      aria-haspopup="dialog"
      onClick={() => setSetup({ open: true, at: "headphones", card: starter })}
    >
      <Headphones size={16} aria-hidden="true"/>
      <span>{measurement?.name ?? "Choose headphones"}</span>
    </Button>
  </>;

  const panel = !run ? null : <>
    <h2>{done ? "Finalists Checked" : run.phase === "confirm" ? "Checking Finalists" : "Exploring"}</h2>
    <p className="yy-stat"><strong>{completed}</strong> saved · {tested.length} of {standings.length} heard</p>
    {checkProgress?.needed
      ? <>
        <progress className="yy-progress" aria-label="Finalist checks" max={checkProgress.needed} value={checkProgress.done}/>
        <p className="yy-note">{checkProgress.done} of {checkProgress.needed} finalist checks</p>
      </>
      : <>
        <progress className="yy-progress" aria-label="Comparisons this session" max={run.budget} value={sessionDone}/>
        <p className="yy-note">{sessionDone} of {run.budget} this session</p>
      </>}
    {now - startedAt >= 15 * 60000 && !results && <p className="yy-note" role="status">Time for a break. Progress is saved.</p>}
    {(duel || !sampleRun) && <div className="yy-actions">
      {duel && <Button onClick={() => advance("skip")}>Skip this pair</Button>}
      {!sampleRun
        && <Button
          disabled={!run.choices.length}
          title="Removes your last answer from this browser and replays that pair."
          onClick={undoChoice}
        >
          Undo last choice
        </Button>}
      {duel && <Button data-help="results" onClick={pauseAndReview}>Pause and see results</Button>}
    </div>}
    {localOnly && !sampleRun && <p className="yy-note">This run stays on this device because of its targets.</p>}
    {!sampleRun && submissionStatus && <p className="yy-note" role="status" data-submission>{submissionStatus}</p>}
  </>;

  if (!ready || targetsLoading) return <ListenFrame mode="personal"><StageNote title="Loading…"/></ListenFrame>;
  return <>
    <p className="sr-only" role="status">{announcement}</p>
    <ListenFrame mode="personal" summary={summary} panel={panel} settings={settings} rootRef={root} inert={listeningReminder.open}>
      {(error || storageError)
        && <p className="yy-message" data-tone="danger" role="alert">
          {storageError || error} {damagedRuns !== null && <Button weight="quiet" onClick={() => downloadText(recoveryFile, damagedRuns, "text/plain")}>Download recovery data</Button>} <Button weight="quiet" onClick={() => window.location.reload()}>Reload</Button>
        </p>}
      {interrupted && <p className="yy-message" role="status">{interrupted}</p>}
      {starter && leftOut && <p className="yy-message" role="status">{leftOut}</p>}
      {starter
        ? <StageNote
          title="Find the Sound You Like"
          actions={<Button
            weight="primary"
            data-setup="start"
            disabled={!!startBlock}
            aria-describedby={startBlock ? "yy-start-reason" : undefined}
            onClick={() => void consent.ask(start)}
          >
            Start
          </Button>}
        >
          <p>Two sounds at a time, names hidden. Your ranking builds as you choose.</p>
          {waitingRun
            && <Row
              label="Unfinished Run"
              hint={`${comparisons(waitingRun)} saved. It goes on with its own ${waitingRun.candidates.length} sounds; sounds added since are not in it.`}
            >
              <Button onClick={() => void goOn(waitingRun)}>Continue</Button>
            </Row>}
          {waitingRun && whyStuck(waitingRun) && <p className="yy-note" role="status">{whyStuck(waitingRun)}</p>}
          <div className="yy-start">
            <div>
              <Row label="Headphones" hint="The pair you are wearing">
                <Button aria-haspopup="dialog" onClick={() => setSetup({ open: true, at: "headphones", card: true })}>
                  {measurement?.name ?? "Choose"}
                </Button>
              </Row>
          {musicRows}
          <Row label="Sounds to Compare" hint="Each one is fitted to your headphones">
            <Button data-setup="sounds" aria-haspopup="dialog" onClick={() => setSetup({ open: true, at: "sounds", card: true })}>
              {poolName}
            </Button>
          </Row>
          </div>
          <div>
            <Row label="Comparisons per Session" hint="Then you see your ranking so far">
              <Select aria-label="Comparisons per Session" value={budget} onChange={event => setBudget(Number(event.target.value))}>
                {[10, 20, 40].map(size => <option key={size} value={size}>{size}</option>)}
              </Select>
            </Row>
          {soundRows}</div></div>
          <Row className="yy-sharing-row" label="Sharing" hint={contribution.text}>{sharingLabels}</Row>
          {runs.length > 0
            && <Row label="Saved Runs" hint={`${runs.length} on this device`}>
              <Button data-setup="runs" aria-haspopup="dialog" onClick={() => setSetup({ open: true, at: "runs", card: true })}>
                View
              </Button>
            </Row>}
          {startBlock
            && <p id="yy-start-reason" data-reason={startBlock.kind} className="yy-note" role="status">
              {startBlock.kind === "storage" ? "Progress cannot be saved in this browser." : startBlock.message} {startBlock.kind === "sharing-unavailable"
                && <Button weight="quiet" onClick={() => window.dispatchEvent(new Event("yinyang-data-changed"))}>Check again</Button>}
            </p>}
        </StageNote>
        : reviewing && run
          ? <StageNote
            title={savedChoice}
            actions={<Button weight="primary" ref={reviewButton} onClick={continueAfterChoice}>
              {run.paused || !pair ? "See results" : "Next pair"}
            </Button>}
          >
          <div className="yy-review">
            {reviewing.pair.map((id, index) => <div key={id}>
              <strong>Sound {index ? "B" : "A"}</strong>
              <PersonalAppearanceBar appearance={appearance.get(id)} name={`Sound ${index ? "B" : "A"}`}/>
            </div>)}
          </div>
        </StageNote>
        : showResults && run ? <div className="yy-results-stage personal-results" tabIndex={-1}>
          {sampleRun && <p className="yy-note" role="status">Sample results. Nothing here is saved.</p>}
          <div className="yy-legacy"><PersonalPodium run={run}/></div>
          <p className="yy-note" role="status">
            {currentFavorite
              ? `Current favorite: ${currentFavorite.name}.`
              : tested.length ? "No clear favorite yet." : "Compare a few pairs to build your ranking."} {checksFinished || (done && !finalistReadiness?.ready)
                ? "Your finalist checks are finished."
                : finalistReadiness?.reason}
          </p>
          <ol className="yy-results">
            {shortlist.map(row => <li key={row.id}>
              <strong>{row.name}</strong>
              <span>{row.wins} preferred · {row.losses} not · {row.ties} tied</span>
              <PersonalTuneLink id={row.id} name={row.name}/>
            </li>)}
          </ol>
          <div className="yy-actions">
            {results && !done && pair && <Button weight="primary" onClick={resumeListening}>Resume listening</Button>}
            <Button onClick={exploreMore}>{sampleRun ? "Back to my tournament" : `Explore ${run.budget} more`}</Button>
            <Button
              disabled={!!sampleRun || !finalistReadiness?.ready || checksFinished}
              aria-describedby={[checksNeedSongs && "yy-finalist-songs", leftOutOfChecks.length && "yy-finalist-left"].filter(Boolean).join(" ") || undefined}
              onClick={confirmFinalists}
            >
              Check {finalistReadiness && finalistReadiness.ids.length > 1 ? `top ${finalistReadiness.ids.length}` : "finalists"} on {checksNeedSongs ? "random library songs" : "other music"}
            </Button>
          </div>
          {checksNeedSongs && <p id="yy-finalist-songs" className="yy-note">
            Finalist checks play each pair on two different songs, so one chosen song is not enough. They use random library
            songs unless you choose more songs under Change setup.
          </p>}
          {leftOutOfChecks.length > 0 && <p id="yy-finalist-left" className="yy-note">
            {leftOutOfChecks.join(" and ")} {leftOutOfChecks.length === 1 ? "is" : "are"} left out of the checks after losing too often.
          </p>}
          {!sampleRun && tested.length > 0 && <CommunityInvite/>}
          {measurement && !sampleRun && exportable.length > 0 && <details className="yy-more"><summary>Make EQ settings</summary>
            <Row label="For">
              <Select aria-label="Make EQ settings for" value={exportId} onChange={event => setExportTargetId(event.target.value)}>
                {exportable.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </Select>
            </Row>
            <div className="yy-legacy shell">
              <AutoEqCurveStatus {...resultSources}/>
              {exportTarget?.points.length
                ? <EqRunExports scope="personal" onCompare={() => player.current?.stop()} measurement={measurement} target={exportTarget}/>
                : null}
            </div>
          </details>}
          <details className="yy-more"><summary>All sound settings · {standings.length}</summary>
            {standings.map(row => {
              const out = run.excluded.includes(row.id)
                || (appearance.size ? ["retired", "rare"].includes(appearance.get(row.id)?.status ?? "") : row.benched);
              return <Row key={row.id} label={row.name} hint={<PersonalAppearanceBar appearance={appearance.get(row.id)} name={row.name}/>}>
              <Button
                disabled={!!sampleRun}
                aria-label={`${out ? "Restore" : "Set aside"} ${row.name}`}
                onClick={() => setAside(row.id, row.name, out)}
              >
                {out ? "Restore" : "Set aside"}
              </Button>
            </Row>; })}
          </details>
          <Button weight="quiet" onClick={() => download("personal-tournament.json", exportedRun(run))}>Export this run</Button>
        </div>
        : run && !playbackReady
          ? <StageNote
            title="Add Your Channel Preset"
            actions={<Button weight="primary" onClick={() => setSetup({ open: true })}>Open setup</Button>}
          >
            <p>Uploaded matching needs a two-channel preset, or choose Auto or Off.</p>
          </StageNote>
        : null}

      {duel && pair && <div className="yy-play-area personal-duel">
        {!pairSources.ready && <HiddenPairStatus ready={pairSources.ready} error={pairSources.error} retry={retryPairSources}/>}
        <SoundTiles
          active={listenSide}
          playing={playing}
          disabled={!pairSources.ready}
          onListen={side => void player.current?.listen(side)}
          tiles={[{ name: "A" }, { name: "B" }]}
        />
        <ListenDeck key={pairToken} ref={player} surfaces={() => root.current} options={options} freeListening={!passageRequired}
          musicSource={() => <>{sourceRow}{music.mode === "playlist" && songsRow}</>}
          onPickSong={music.mode === "song" ? url => chooseMusic({ mode: "song", ids: [url] }) : undefined} ownMusic={ownMusic}
          songNote={music.mode === "pool"
            ? "Your pick plays for this pair only."
            : music.mode === "song"
              ? "This song plays for every pair until you change it."
              : music.mode === "playlist" ? "Each pair gets a random song from your playlist." : undefined}
          musicChooserOpen={musicChooserOpen}
            onMusicChooserOpenChange={open => setMusicChooserOpen(open && !setupOpen && !songsOpen)}
            passageHistory={passageHistory}
          onPlaybackChange={setPlaying}
            beforePlayback={listeningReminder.request}
            retainedFile={retainedSongFor(music.mode, run?.phase, uploadedSong)}
            onFileChosen={setUploadedSong}
          pair={pairSources.ready ? pair : null}
            testMode={music.mode === "upload" ? "bring" : "blind"}
            personalOnly
            excludedRecordingIds={excludedRecordings}
            includedRecordingIds={includedRecordings}
            loudnessTarget={playback.loudnessTarget}
            targets={playbackTargets}
            suggestions={[]}
            measurement={playbackMeasurement}
            consent={false}
          onSideChange={setListenSide} onHeard={updateHeard} onPassagePlay={() => void player.current?.playPassage()}
          ballot={<Ballot
            locked={!canChoose}
            reason={voteHold ?? (passageRequired ? "Listen to both first" : "Play both A and B first")}
            onVote={advance}
          />}
          />
        {checksMusicNote && <p className="yy-message" role="status">{checksMusicNote}</p>}
        {(notice || !musicReady) && <p className="yy-message" role="status">{!musicReady ? "Choose music to continue." : notice}</p>}
      </div>}
    </ListenFrame>

    <Sheet
      wide
      open={setupOpen}
      onClose={() => setSetup(old => ({ ...old, open: false }))}
      title="Setup"
      actions={<Button weight="primary" onClick={() => setSetup(old => ({ ...old, open: false }))}>Done</Button>}
    >
      {setupParts}
    </Sheet>
    <Sheet
      wide
      open={songsOpen && (music.mode === "song" || music.mode === "playlist")}
      onClose={() => setSongsOpen(false)}
      title={music.mode === "song" ? "Song to keep" : `My playlist · ${songCount}`}
      actions={music.mode === "playlist" ? <Button weight="primary" onClick={() => setSongsOpen(false)}>Done</Button> : undefined}>
      {songsOpen && (music.mode === "song" || music.mode === "playlist")
        && <ShootoutSongList
          mode={music.mode}
          ids={music.ids}
          heading=""
          onChange={ids => { if (music.mode === "song") setSongsOpen(false); chooseMusic({ mode: music.mode, ids }); }}
        />}
    </Sheet>
    {listeningReminder.open
      && <BeforeYouListen personal skip={listeningReminder.skip} onSkipChange={listeningReminder.setSkip} onReady={listeningReminder.ready} onCancel={listeningReminder.dismiss}
      onMeasurementChoice={measurement || sampleRun
        ? undefined
        : kind => {
          listeningReminder.dismiss();
          if (kind === "database") browseMeasurements(); else window.location.href = kind === "saved"
            ? "/shootout?tab=measurements#saved-measurements"
            : "/shootout?tab=measurements";
        }}
      />}
    {consent.dialog}
  </>;
}
