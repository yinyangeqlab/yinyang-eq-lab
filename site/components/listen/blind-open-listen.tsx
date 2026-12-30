"use client";
/* eslint-disable react-hooks/immutability -- The view clears a ref the session hook owns, exactly as the old page does. */
// Blind and Open on the Listen screen. All behaviour comes from useBlindOpenSession, the same hook the old
// /shootout page uses; this file only draws it.
import { LOUDNESS_TARGETS, loudnessTargetHint, loudnessTargetText } from "@/lib/personal-playback";
import { useEffect, useRef, useState } from "react";
import { Headphones, Shuffle } from "lucide-react";
import BeforeYouListen from "@/components/before-you-listen";
import ConsentSheet from "@/components/consent-sheet";
import EqRunExports from "@/components/deferred-eq-run-exports";
import FeedbackPanel from "@/components/feedback-panel";
import HeadphonePicker from "@/components/headphone-picker";
import { navigateFresh } from "@/lib/browser-navigation";
import { TargetCurveDownloads } from "@/components/target-curve-downloads";
import { useBlindOpenSession } from "@/components/use-blind-open-session";
import { useRunningTestReport } from "@/components/use-running-test";
import { listenComparisonScreen } from "@/lib/activity-contract";
import { Button, Chip, Row, Segmented, Select, Sheet, Switch } from "@/components/kit";
import ListenDeck from "./listen-deck";
import { Ballot, CommunityInvite, focusLost, HiddenPairStatus, ListenFrame, SoundTiles, StageNote } from "./listen-parts";
import EarSetupRows from "@/components/ear-setup-rows";

const choices = ["a", "b", "tie"] as const;

export default function BlindOpenListen() {
  const {
    canTest,
    keepLocal,
    acknowledgeSoundCheck,
    allTargets,
    applyOpenPair,
    browseMeasurements,
    browseRequest,
    busy,
    changePassageRequirement,
    changeSection,
    changeTestMode,
    checkRate,
    choicesState,
    chooseHeadphoneType,
    chooseMeasurement,
    clearMeasurement,
    closeVoteData,
    continueButton,
    deleteMeasurement,
    describeOpen,
    dontShowSoundPrompt,
    exportTargetId,
    feedbackNonce,
    finishBlindTest,
    handleHeard,
    headphoneType,
    importCatalogMeasurement,
    keepCurrentTest,
    lastActivity,
    levelMatchPassage,
    listenSide,
    listenToPassage,
    listenToSide,
    loudnessTarget,
    measurementId,
    measurements,
    message,
    musicPanelRef,
    musicPlaying,
    nextPair,
    onComparisonShortcut,
    onMusicPlayback,
    openFeedbackId,
    openInstead,
    openTargets,
    pair,
    pairProblem,
    pairRequest,
    passageQualified,
    passageRequired,
    pendingSoundAction,
    pickA,
    pickB,
    playbackTargets,
    playedMeasurement,
    previewMode,
    randomizeAndCompare,
    requireMeasurement,
    researchComparisonId,
    researchSharing,
    retryChoices,
    retryPair,
    retryPairButton,
    retryTargets,
    revealed,
    reviewVoteData,
    selectedChoice,
    selectedMeasurement,
    sessionExpired,
    sessionFinished,
    sessionNow,
    sessionSummary,
    sessionTrials,
    setDescribeOpen,
    setDontShowSoundPrompt,
    setExportTargetId,
    setListenSide,
    setLoudnessTarget,
    setMeasurementEditId,
    setMessage,
    setMusicSourceReady,
    setPickA,
    setPickB,
    setReviewVoteData,
    setSoundPrompt,
    sharedAdmin,
    showCurves,
    showSavedMeasurements,
    soundPrompt,
    sourceCurves,
    retrySourceCurves,
    retryCurvesButton,
    sendAgain,
    startNewBlindTest,
    startTestMode,
    storageProblem,
    submissionsEnabled,
    suggestions,
    tab,
    targets,
    targetsState,
    testMode,
    testPool,
    toggleCurves,
    trialId,
    updateMeasurement,
    visibleMode,
    vote,
    voteDataAccepted,
    voteHold,
    voteLocked
  } = useBlindOpenSession();
  const root = useRef<HTMLElement>(null);
  const [headphonesOpen, setHeadphonesOpen] = useState(false);
  const [afterOpen, setAfterOpen] = useState(false);
  /** Asked for by the player or the listener. A test with own music asks before its first pair is there. */
  const [musicWanted, setMusicWanted] = useState(false);
  const [dynamicsSlot, setDynamicsSlot] = useState<HTMLElement | null>(null);
  const open = testMode === "open";
  const allowed = canTest;

  // The session hook also runs the saved-items tabs of the old page. Those still live there.
  useEffect(
    () => { if (tab !== "shootout") navigateFresh(`/shootout?tab=${tab}${tab === "measurements" ? window.location.hash : ""}`); },
    [tab]
  );
  // Asking to find a model opens the picker, wherever the request came from.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Follows a request counter owned by the session hook.
  useEffect(() => { if (browseRequest) setHeadphonesOpen(true); }, [browseRequest]);

  const named = open || revealed;
  const target = (index: 0 | 1) => pair ? playbackTargets.find(row => row.id === pair[index]) : undefined;
  const tile = (index: 0 | 1) => {
    const row = target(index);
    return {
      name: named && row ? row.name : index ? "B" : "A",
      caption: named && row ? row.creator : undefined,
      points: named && showCurves ? row?.points : undefined
    };
  };
  const ready = !!pair && sourceCurves.ready && !!playedMeasurement && testPool.length >= 2;
  // Headphones removed elsewhere after the vote still have their EQs in the open result.
  const resultMeasurement = selectedMeasurement ?? playedMeasurement;
  const starting = previewMode !== null && previewMode !== testMode;
  /** What stands in place of the player because of something the listener did, or did not do for ten minutes. */
  const note = voteDataAccepted === null ? "loading"
    : !allowed ? choicesState === "ready" ? "agreement" : "choices"
    : starting ? "question"
    : !open && sessionExpired ? "paused"
    : !open && sessionFinished ? "results" : "";
  const active = allowed && !starting && !(!open && (sessionExpired || sessionFinished)) && ready;
  useEffect(() => {
    if (active) return;
    // An open sheet of the hidden player would lie over the page unseen and block it.
    for (const sheet of root.current?.querySelectorAll<HTMLDialogElement>("[hidden] dialog[open]") ?? []) {
      sheet.dispatchEvent(new Event("cancel", { cancelable: true }));
      sheet.close();
    }
  }, [active]);
  const lastNote = useRef("loading");
  useEffect(() => {
    const before = lastNote.current;
    lastNote.current = note;
    if (!note || note === before || before === "loading") return;
    // The question has no control for the music, so it waits.
    if (note === "question") musicPanelRef.current?.pause();
    setMusicWanted(false);
    // The control that was used is gone or hidden with the player. The new heading says what happened.
    if (focusLost() || document.activeElement?.closest("[hidden]")) root.current?.querySelector<HTMLElement>(".yy-stage-note h2")?.focus();
  }, [note, musicPanelRef]);
  // Activity monitoring counts a test only while this comparison is ready, in a visible tab, with no sheet over it
  // (setup, data choices, sound check), and never a private test. A sheet or a hidden tab pauses it; see the contract.
  const soundCheckShown = soundPrompt && allowed && !reviewVoteData;
  useRunningTestReport(listenComparisonScreen({ ready, allowed, previewOfOtherMode: starting, open, sessionExpired, sessionFinished, sharedAdmin, setupSheetOpen: headphonesOpen, afterPairSheetOpen: afterOpen && revealed, dataChoicesSheetOpen: !!reviewVoteData, soundCheckShown: !!soundCheckShown }), testMode);
  const exportId = pair?.includes(exportTargetId) ? exportTargetId : pair?.[0];
  const exportTarget = playbackTargets.find(row => row.id === exportId);
  const idleMinutes = !open && pair && !revealed && !sessionExpired && !sessionFinished && sessionNow - lastActivity >= 480000
    ? Math.max(1, Math.ceil((600000 - (sessionNow - lastActivity)) / 60000))
    : 0;

  const pairWait = pairProblem ? Math.ceil((pairProblem.retryAt - sessionNow) / 60000) : 0;
  /** Read out once, also while the player is hidden. What was saved is in the message under the player. */
  const announcement = note === "results" ? "Your results are ready."
    : note === "paused" ? "The test is paused. Ten minutes passed without activity."
    : active && !revealed && passageRequired && !voteLocked ? "Both sounds heard. You can vote now." : "";

  function pick(sideIndex: 0 | 1, id: string) {
    const a = sideIndex === 0 ? id : pickA || pair?.[0] || "", b = sideIndex === 1 ? id : pickB || pair?.[1] || "";
    if (sideIndex === 0) setPickA(id); else setPickB(id);
    if (a === b) { setMessage("Choose two different targets."); return; }
    if (requireMeasurement() && openTargets.some(row => row.id === a) && openTargets.some(row => row.id === b)) applyOpenPair([a, b]);
  }

  /** Closes the listening reminder without starting what it was asked for. */
  function dismissSoundCheck() {
    setSoundPrompt(false);
    pendingSoundAction.current = null;
  }

  const summary = <>
    {sharedAdmin && <Chip>Private test</Chip>}
    <Button weight="quiet" aria-haspopup="dialog" onClick={() => setHeadphonesOpen(true)}>
      <Headphones size={16} aria-hidden="true"/>
      <span>{selectedMeasurement?.name ?? "Choose headphones"}</span>
    </Button>
  </>;

  /** In Blind this ends the session being counted, so ask first once it holds votes. */
  function switchPassageRule(required: boolean) {
    if (!open && sessionTrials.length && !sessionFinished
      && !window.confirm("This starts a new session. Your votes so far stay saved. Continue?")) return;
    changePassageRequirement(required);
  }

  const settings = !allowed || starting ? null : <>
    <Row
      label="Loudness"
      hint={open
        ? loudnessTargetHint(loudnessTarget)
        : levelMatchPassage ? "Fixed. Each side is matched after EQ" : "Fixed. A and B are equally loud on each song"}
    >
      {open
        ? <Select
          aria-label="Track loudness target"
          value={loudnessTarget}
          onChange={event => setLoudnessTarget(event.target.value as typeof loudnessTarget)}
        >
        {LOUDNESS_TARGETS.map(target => <option key={target} value={target}>{loudnessTargetText(target)}</option>)}
      </Select> : <span>{loudnessTargetText("max")}</span>}
    </Row>
    {open && selectedMeasurement && <Row label="Channel Balance" hint="Evens out your headphone’s two sides">
      <Select
        aria-label="Open comparison channel balance"
        value={selectedMeasurement.channelMatchMode === "custom" ? "custom" : "auto"}
        onChange={event => updateMeasurement({ ...selectedMeasurement, channelMatchMode: event.target.value as "auto" | "custom" })}
      >
        <option value="auto">Auto</option><option value="custom" disabled={!selectedMeasurement.channelMatchPreset}>My preset</option>
      </Select>
    </Row>}
    <EarSetupRows/>
    <Row
      label="Same Passage on Both"
      hint={<>
        {passageRequired
          ? "Hear five seconds of each before you choose."
          : open ? "Off: choose any time." : "Off: choose any time. Votes count as Free Listening."}
        {!open && " Changing this starts a new session."}
      </>}
    >
      <Switch label="Require the same passage on both sides" checked={passageRequired} disabled={busy} onChange={switchPassageRule}/>
    </Row>
    {named
      && <Row label="Show Curves" hint="Draws each target on its sound">
        <Switch label="Show target curves" checked={showCurves} onChange={toggleCurves}/>
      </Row>}
    {open && <div className="yy-settings-slot" ref={setDynamicsSlot}/>}
    <Row
      label="Data Choices"
      hint={keepLocal
        ? "Not shared"
        : testMode === "blind"
          ? "What your votes are used for"
          : researchSharing ? "Song details are shared" : "Song details are not shared"}
    >
      <Button onClick={() => setReviewVoteData(true)}>Review</Button>
    </Row>
  </>;

  const options = <Row label="Before You Listen" hint="Check your volume and turn off other EQ">
    <Button
      onClick={() => {
        musicPanelRef.current?.stop();
        pendingSoundAction.current = null;
        setDontShowSoundPrompt(false);
        setSoundPrompt(true);
      }}
    >
      Show
    </Button>
  </Row>;

  const destination = sharedAdmin ? "Private test: choices stay in this browser."
    : keepLocal ? "Your choices stay in this browser. Nothing is shared."
    : open
      ? pair?.some(id => allTargets.find(row => row.id === id)?.status !== "approved")
        ? "Private-target choices stay in this browser; they are not sent for research or public rankings."
        : "Open choices are saved for private owner research and never affect public rankings."
    : !passageRequired
      ? "Eligible choices count toward Free Listening. Research collection follows your data choices."
      : "Eligible blind test choices contribute to exploratory rankings. Research collection follows your data choices.";

  const panel = !allowed || starting ? null : open ? <>
    <h2>Targets</h2>
    {(["A", "B"] as const).map((letter, index) => <label className="yy-field" key={letter}><span>{letter}</span>
      <Select
        aria-label={`Target ${letter}`}
        value={(index ? pickB : pickA) || pair?.[index] || ""}
        onChange={event => pick(index as 0 | 1, event.target.value)}
      >
        {openTargets.map(row => <option key={row.id} value={row.id}>{row.name}{row.status === "approved" ? "" : " · private"}</option>)}
      </Select>
    </label>)}
    <div className="yy-actions">
      <Button disabled={openTargets.length < 3} onClick={randomizeAndCompare}><Shuffle size={16} aria-hidden="true"/>Shuffle both</Button>
      {revealed && <Button onClick={() => setAfterOpen(true)}>EQ, downloads, notes</Button>}
    </div>
  </> : <>
    <h2>This Session</h2>
    <p className="yy-stat"><strong>{sessionTrials.length}</strong> {sessionTrials.length === 1 ? "vote" : "votes"}</p>
    {idleMinutes > 0 && <p className="yy-note" role="status">Pauses in {idleMinutes} min without activity</p>}
    {(sessionTrials.length >= 2 && !sessionFinished || revealed) && <div className="yy-actions">
      {sessionTrials.length >= 2 && !sessionFinished && <Button disabled={busy} onClick={finishBlindTest}>Finish and see results</Button>}
      {revealed && <Button onClick={() => setAfterOpen(true)}>EQ, downloads, notes</Button>}
    </div>}
    <a className="yy-link" href="/shootout?tab=rankings">Community ranking</a>
  </>;

  return <>
    <ListenFrame
      mode={open ? "open" : "blind"}
      summary={summary}
      panel={panel}
      settings={settings}
      rootRef={root}
      inert={reviewVoteData}
    >
      <p className="sr-only" role="status">{announcement}</p>
      {storageProblem && <p className="yy-message" data-tone="danger" role="alert">{storageProblem}</p>}
      {voteDataAccepted === null ? <StageNote title="Loading…"/>
        : note === "choices"
          ? <StageNote
            title="Saved Choices Did Not Load"
            actions={<>
              <Button weight="primary" aria-busy={choicesState === "retrying"} onClick={retryChoices}>{choicesState === "retrying" ? "Loading…" : "Try again"}</Button>
              <Button onClick={() => setReviewVoteData(true)}>Data choices</Button>
            </>}
          >
            <p role="alert">{choicesState === "retrying" ? "Trying again…" : "Your saved sharing choices could not be loaded. Check your connection, then try again."}</p>
          </StageNote>
        : !allowed
          ? <StageNote
            title={open ? "Open Comparison" : "Blind Test"}
            actions={<Button weight="primary" onClick={() => changeTestMode(testMode)}>Review and start</Button>}
          >
            <p>We ask once whether to share your results. You can test either way.</p>
          </StageNote>
        : starting
          ? <StageNote
            title={previewMode === "open"
              ? "Start an Open Comparison?"
              : `Start a new blind test with ${previewMode === "bring" ? "your own music" : "library music"}?`}
            actions={<>
              <Button weight="primary" onClick={() => startTestMode(previewMode, true)}>Start</Button>
              <Button onClick={keepCurrentTest}>Keep current test</Button>
            </>}
          >
            <p>Listening progress on the current test resets. Finished results stay saved.</p>
          </StageNote>
        : !open && sessionExpired
          ? <StageNote title="Test Paused" actions={<Button weight="primary" onClick={startNewBlindTest}>Start a new test</Button>}>
            <p>Ten minutes passed without activity.</p>
          </StageNote>
        : !open && sessionFinished
          ? <StageNote title="Your Results" actions={<Button weight="primary" onClick={startNewBlindTest}>Start a new test</Button>}>
            <p>{sessionTrials.length} votes · {sessionSummary.length} targets{checkRate === null ? "" : ` · same-sound checks ${Math.round(checkRate * 100)}%`}</p>
            <ol className="yy-results">{sessionSummary.map(row => <li key={row.id}><strong>{row.name}</strong><span>{row.wins} of {row.n} preferred{row.ties ? ` · ${row.ties} tied` : ""}</span></li>)}</ol>
            <CommunityInvite/>
          </StageNote>
        : !playedMeasurement
          ? <StageNote
            title="Choose Your Headphones"
            actions={<Button weight="primary" onClick={browseMeasurements}>Find my model</Button>}
          >
            {message && <p role="status">{message}</p>}
            <p>Each sound is fitted to your model.</p>
          </StageNote>
        : !pair && (targetsState === "failed" || targetsState === "retrying")
          ? <StageNote
            title="Targets Did Not Load"
            actions={<Button weight="primary" aria-busy={targetsState === "retrying"} onClick={retryTargets}>{targetsState === "retrying" ? "Loading…" : "Try again"}</Button>}
          >
            <p role="alert">The target list could not be loaded. Check your connection, then try again.</p>
          </StageNote>
        : !pair && targetsState === "loading"
          ? <StageNote title="Loading…"/>
        : testPool.length < 2
          ? <StageNote
            title="Two Targets Are Needed"
            actions={<a className="yy-button" data-weight="primary" href="/shootout?tab=upload">Add a target</a>}
          />
        : !pair && pairProblem
          ? <StageNote
            title={pairProblem.storage ? "Blind Needs Browser Storage" : "The Next Pair Did Not Load"}
            actions={<>
              <Button weight="primary" ref={retryPairButton} aria-disabled={pairWait > 0} onClick={() => { if (pairWait <= 0) retryPair(); }}>{pairWait > 0 ? `Try again in ${pairWait} min` : "Try again"}</Button>
              {pairProblem.storage && <Button onClick={() => { setMusicWanted(false); openInstead(); }}>Start an Open Comparison</Button>}
            </>}
          >
            {/* A new key per request, so the same reason is read out again. */}
            <p role="alert" key={pairRequest}>{pairProblem.text}</p>
          </StageNote>
        : !ready
          && <StageNote title={!sourceCurves.error ? "Getting the Next Pair…" : open ? "Curves Did Not Load" : "The Sounds Did Not Load"}>
            {message && <p role="status">{message}</p>}
            {/* In Open the names are known, so it may say where the curves come from. */}
            <HiddenPairStatus
              ready={sourceCurves.ready}
              error={sourceCurves.error}
              retry={retrySourceCurves}
              retryRef={retryCurvesButton}
              {...open ? {
                loadingText: "Loading the AutoEq curve from its source…",
                errorText: "The AutoEq curve could not be loaded from its source. Check your connection and try again, or choose other targets."
              } : {}}
            />
          </StageNote>}

      <div className="yy-play-area" hidden={!active}>
        {pair
          && <SoundTiles
            active={listenSide}
            playing={musicPlaying}
            disabled={!sourceCurves.ready}
            onListen={side => void listenToSide(side)}
          tiles={[tile(0), tile(1)]}/>}
        <ListenDeck
          ref={musicPanelRef}
          surfaces={() => root.current}
          options={options}
          settingsSlot={dynamicsSlot}
          comparisonNotes={<p>{destination}</p>}
          // Only a player on the page can show its sheet and give it the focus.
          musicChooserOpen={musicWanted && active}
          onMusicChooserOpenChange={setMusicWanted}
          songNote={testMode === "blind" ? "Your pick plays for this pair only." : undefined}
          musicSource={open ? undefined : close => <Row label="Music From" hint="Starts a new test">
            <Segmented
              label="Music for blind tests"
              value={visibleMode === "bring" ? "bring" : "blind"}
              options={[{ value: "blind", label: "Library" }, { value: "bring", label: "My Music" }]}
              onChange={mode => { if (mode === visibleMode) return; close(); changeTestMode(mode); }}
            />
          </Row>}
          levelMatchPassage={levelMatchPassage}
            freeListening={!passageRequired}
            pair={sourceCurves.ready ? pair : null}
            testMode={testMode}
            loudnessTarget={open ? loudnessTarget : "max"}
            targets={playbackTargets}
            suggestions={suggestions}
            measurement={playedMeasurement}
            consent={researchSharing}
          onDataSettings={() => setReviewVoteData(true)}
            onPassagePlay={() => void listenToPassage()}
            comparisonComplete={revealed}
            onSideChange={setListenSide}
            onHeard={handleHeard}
            onPlaybackChange={onMusicPlayback}
            onSourceReadyChange={setMusicSourceReady}
            onListenShortcut={onComparisonShortcut}
          ballot={<Ballot
            locked={voteLocked && !revealed}
            reason={voteHold ?? (passageQualified ? undefined : "Listen to both first")}
            disabled={busy || revealed}
            selected={revealed && selectedChoice !== null ? choices[selectedChoice] : null}
          onVote={choice => void vote(choices.indexOf(choice))}
          after={revealed
            && <Button weight="primary" ref={continueButton} disabled={busy} aria-busy={busy} onClick={nextPair}>
              {busy ? "Saving…" : "Next pair"}
            </Button>}
          />}
          />
        {message && <p className="yy-message" role="status">{message}</p>}
        {/* It stays while the choice is on its way, so the keyboard keeps its place. */}
        {sendAgain && <div className="yy-actions"><Button aria-disabled={busy} onClick={() => { if (!busy) sendAgain(); }}>{busy ? "Sending…" : "Send again"}</Button></div>}
      </div>
    </ListenFrame>

    <Sheet
      open={headphonesOpen}
      onClose={() => setHeadphonesOpen(false)}
      title="Headphones"
      actions={<Button weight="primary" onClick={() => setHeadphonesOpen(false)}>Done</Button>}
    >
      <div className="yy-legacy shell">
        <HeadphonePicker
          browseRequest={browseRequest}
          rows={measurements}
          selectedId={measurementId}
          headphoneType={headphoneType}
          onType={chooseHeadphoneType}
          onSelect={id => { chooseMeasurement(id); setHeadphonesOpen(false); }}
          onClear={clearMeasurement}
          onImport={importCatalogMeasurement}
        onUpload={() => { setMeasurementEditId(null); changeSection("measurements"); }}
          onEdit={id => { setMeasurementEditId(id); changeSection("measurements"); }}
          onDelete={deleteMeasurement}
        />
        </div>
    </Sheet>

    <Sheet
      open={afterOpen && revealed}
      onClose={() => setAfterOpen(false)}
      title="After this pair"
      actions={<Button weight="primary" onClick={() => setAfterOpen(false)}>Done</Button>}
    >
      {/* Filled after the vote only: until then the page must not hold the names, in a closed panel either. */}
      {revealed && <>
        {pair && resultMeasurement && <Row label="Make EQ For">
          <Select aria-label="Make EQ settings for" value={exportId} onChange={event => setExportTargetId(event.target.value)}>
            {pair.map((id, index) => <option key={`${id}-${index}`} value={id}>
              {allTargets.find(row => row.id === id)?.name || "Target"}
            </option>)}
          </Select>
        </Row>}
        <div className="yy-legacy shell">
          {resultMeasurement && exportTarget?.points.length
            ? <EqRunExports onCompare={() => musicPanelRef.current?.stop()} measurement={resultMeasurement} target={exportTarget}/>
            : null}
          {playbackTargets.map(row => <div key={row.id}><strong>{row.name}</strong><TargetCurveDownloads target={row}/></div>)}
          {pair && !keepLocal
            && <>
              <Button weight="quiet" aria-expanded={describeOpen} onClick={() => setDescribeOpen(value => !value)}>
                Describe what you heard
              </Button>
            <FeedbackPanel
              freeListening={!passageRequired}
              researchComparisonId={researchComparisonId}
              adminTestOnly={sharedAdmin}
              submissionsEnabled={sharedAdmin || submissionsEnabled}
              key={`${testMode}:${trialId ?? pair.join(":")}:${feedbackNonce}`}
              open={describeOpen}
              pair={pair}
              trialId={trialId}
              testMode={testMode}
              headphoneType={headphoneType}
              approved={pair.every(id => targets.some(row => row.id === id))}
              music={musicPanelRef}
              getComparisonId={openFeedbackId}
            />
            </>}
        </div>
      </>}
    </Sheet>

    {reviewVoteData ? <ConsentSheet onClose={closeVoteData} onDecline={closeVoteData} onSaved={() => window.location.reload()}/> : null}
    {soundCheckShown && <BeforeYouListen skip={dontShowSoundPrompt} onSkipChange={setDontShowSoundPrompt} onReady={acknowledgeSoundCheck} onCancel={dismissSoundCheck}
      onMeasurementChoice={kind => {
        dismissSoundCheck();
        if (kind === "database") browseMeasurements(); else if (kind === "saved") showSavedMeasurements(); else { setMeasurementEditId(null); changeSection("measurements"); }
      }}
      />}
  </>;
}
