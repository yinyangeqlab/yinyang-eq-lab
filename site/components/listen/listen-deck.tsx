"use client";
import { JukeboxPicker, RandomSongButton, useMusicChoice } from "@/components/jukebox-button";
// The Listen screen's player: Play, the song, volume, the waveform and the passage on screen; everything else in two
// sheets. PlayerFrame places the controls, so they sit in the same spot in Personal, Blind, Open and Compare EQs.
// It draws the same engine as the old player (useMusicEngine) and takes the same props, so a session hook can
// drive either one through the same handle.
import { forwardRef, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Play, Shuffle, Square, ThumbsDown, ThumbsUp } from "lucide-react";
import LoopToggle from "@/components/loop-toggle";
import TrackWaveform from "@/components/track-waveform";
import { Cover } from "@/components/music-cover";
import PlayButton from "@/components/play-button";
import PassageTimeEditor from "@/components/passage-time-editor";
import ShortcutScopeSelect from "@/components/shortcut-scope-select";
import { musicDisplayTitle } from "@/lib/music-display";
import { fitterLabel } from "@/lib/fitter-settings";
import { listeningPool as curatedMusic, musicCandidates, type MusicCandidate } from "@/lib/music-catalog";
import { useOwnMusic } from "@/lib/use-own-music";
import { MAX_MATCHED_POOL_TRACK_SECONDS, sourceBitrateLabel, useMusicEngine, type MusicPanelHandle, type MusicPanelProps } from "@/components/use-music-engine";
import { Button, Row, Segmented, Select, Sheet, Switch } from "@/components/kit";
import { ChoicesGroup, focusLost, SheetGroup } from "./listen-parts";
import PlayerFrame from "./player-frame";

export type ListenDeckProps = MusicPanelProps & {
  /** Rows the test adds to the More sheet. Settings that change the test belong in ListenFrame's settings instead. */
  options?: ReactNode;
  /** Where Open's Dynamics Slider switch goes: a slot in the page's settings, because this player owns its state. */
  settingsSlot?: HTMLElement | null;
  /** Where the engine finds the A and B canvases and meters. */
  surfaces?: () => Pick<ParentNode, "querySelector"> | null;
  /** Where the music comes from, at the top of the Music sheet. Call close first when a choice replaces the player. */
  musicSource?: (close: () => void) => ReactNode;
  /** Takes a library pick instead of loading it here, for a test that remembers its song. */
  onPickSong?: (url: string) => void;
  /** Says how long a picked song stays. */
  songNote?: string;
  /** The listener's own files, for a page that remounts this player between pairs. */
  ownMusic?: ReturnType<typeof useOwnMusic>;
  /** The vote between A and B, at the foot of the player. */
  ballot?: ReactNode;
};

// A larger folder keeps its menu as well, so opening a list never reads the covers of thousands of files at once.
const FOLDER_COVERS = 200;

const ListenDeck = forwardRef<MusicPanelHandle, ListenDeckProps>(
  function ListenDeck({ options, settingsSlot, surfaces, musicSource, onPickSong, songNote, ownMusic, ballot, ...props }, ref) {
  const {
    levelMatchPassage = false,
    freeListening = false,
    fixedReferenceProtocol = false,
    comparisonNotes,
    excludedRecordingIds,
    includedRecordingIds,
    pair,
    testMode,
    personalOnly = false,
    measurement,
    onPassagePlay,
    comparisonComplete = false,
    onPlaybackChange
  } = props;
  const {
    adminTestOnly,
    agreement,
    analysis,
    audioRef,
    bitrateDetails,
    cancelPassage,
    candidateUrl,
    changeLoop,
    changeOpenMusicSource,
    changeSelectedPassage,
    chooseFile,
    chooseFolder,
    chooseRandomSample,
    chooserButton,
    chooserOpen,
    clock,
    closeChooser,
    closeInterval,
    completePassageSide,
    curatedPreview,
    displayedLoudness,
    duration,
    dynamicRange,
    dynamicRangeUnavailable,
    dynamicSliderEnabled,
    engine,
    file,
    fitNotice,
    fitStatus,
    fitter,
    hashing,
    isPlaying,
    lastPlaybackPosition,
    levelMatchError,
    loop,
    loopAtSectionEnd,
    loudnessStatus,
    measuringSong,
    unevenSong,
    mediaRecovery,
    meta,
    musicChoices,
    musicSaving,
    musicVoteMessage,
    musicVotesReady,
    openMusicSource,
    passage,
    passageDone,
    passageReady,
    passageRun,
    passageRunRef,
    passageTrackKey,
    pauseMusic,
    playQueued,
    poolRankText,
    position,
    preparePlaybackFit,
    queuePlayback,
    queuedPlayRef,
    sampleChoice,
    sampleStatus,
    samples,
    selectedPoolTrack,
    setAnalysisWanted,
    setAudioReady,
    setCandidateUrl,
    setChooserOpen,
    setDuration,
    setDynamicSliderEnabled,
    setIsPlaying,
    setMeta,
    setMusicVoteMessage,
    setPosition,
    setSampleChoice,
    setSourceError,
    setVolume,
    setWaveformFocus,
    setWaveformZoom,
    setupEngine,
    shufflePassage,
    shuffleStatus,
    side,
    songTooShort,
    sourceError,
    sourceKindRef,
    startInterval,
    toggleLoop,
    toggleMusicPlayback,
    updateDynamicRange,
    volume,
    voteForMusic,
    waveformFocus,
    waveformZoom
  } = useMusicEngine(props, ref, { surfaces });
  const [optionsOpen, setOptionsOpen] = useState(false);
  useEffect(() => { setAnalysisWanted(optionsOpen); }, [optionsOpen, setAnalysisWanted]);
  const tooLong = loudnessStatus.startsWith("Too long to measure"), noAnalysis = tooLong || loudnessStatus.startsWith("Audio analysis unavailable");
  const pageMusic = useOwnMusic(), own = ownMusic ?? pageMusic;

  const maxZoom = personalOnly ? 256 : 8;
  const zoomReady = !!(curatedPreview ?? analysis);
  const preparingPassage = !!file && !passageReady && fitStatus !== "error" && !sourceError && !levelMatchError;
  const preparing = playQueued && !isPlaying;
  const songTitle = file
    ? musicDisplayTitle(meta.songTitle || selectedPoolTrack?.title || file.name, candidateUrl)
    : testMode === "bring" || testMode === "open" && openMusicSource === "own" ? "Choose a song" : "Library song";
  const songArtist = meta.songArtist || selectedPoolTrack?.artist || "";
  const canRate = !!candidateUrl && musicVotesReady && !musicSaving;
  const myVote = candidateUrl ? musicChoices[candidateUrl] : undefined;
  // Pressing the pressed thumb again takes the vote back, as on the Library page.
  const rate = (choice: "keep" | "pass") => void voteForMusic(myVote === choice ? null : choice);
  const rateHint = !candidateUrl
    ? "Song votes are for library songs"
    : musicSaving ? "Saving…" : !musicVotesReady ? "Song votes are unavailable" : undefined;
  const fileFacts = file
    ? `${displayedLoudness} · ${hashing ? "hashing locally…" : meta.sha256 ? `SHA-256 ${meta.sha256.slice(0, 12)}…` : "hash unavailable"} · ${meta.audioFormat} · ${meta.sampleRate ? `${Math.round(meta.sampleRate / 100) / 10} kHz` : "rate not read"} · ${sourceBitrateLabel(bitrateDetails, meta.bitrate, file, duration, sourceKindRef.current === "curated", position)}`
    : "No song loaded.";

  // Songs this comparison can play. Matching levels needs a whole-track measurement, so it leaves out long recordings.
  const canPlay = useCallback(
    (track: MusicCandidate) => !excludedRecordingIds?.includes(track.url)
      && (!levelMatchPassage || track.duration >= 5 && track.duration <= MAX_MATCHED_POOL_TRACK_SECONDS),
    [excludedRecordingIds, levelMatchPassage]
  );
  const inSelection = useCallback(
    (track: MusicCandidate) => canPlay(track) && (!includedRecordingIds || includedRecordingIds.includes(track.url)),
    [canPlay, includedRecordingIds]
  );
  const fromLibrary = testMode === "blind" || testMode === "open" && openMusicSource === "pool";
  // An empty playlist has nothing to browse or play yet; musicSource offers the way to fill it.
  const nothingChosen = fromLibrary && includedRecordingIds?.length === 0;
  const ownFiles = useMemo(
    () => [
      ...own.own,
      ...samples.slice(0, FOLDER_COVERS).map(sample => ({
        file: sample,
        title: sample.name.replace(/\.[^.]+$/, ""),
        artist: "From your folder"
      }))
    ],
    [own.own, samples]
  );
  const canShuffleSong = !fixedReferenceProtocol
    && (fromLibrary ? chooserOpen && curatedMusic.filter(inSelection).length > 1 : testMode === "open" && samples.length > 1);
  const randomSong = canShuffleSong
    && <RandomSongButton onClick={() => { closeChooser(); setSampleChoice("random"); void chooseRandomSample("random", true); }}/>;
  // When a sheet opened by itself closes, the browser has no button to return to. The song button takes the focus then.
  const wasChoosing = useRef(chooserOpen);
  useEffect(() => {
    if (wasChoosing.current && !chooserOpen && focusLost()) chooserButton.current?.focus();
    wasChoosing.current = chooserOpen;
  }, [chooserOpen, chooserButton]);
  function pickSong(row: { id: string; file?: File }) {
    closeChooser();
    if (row.file) {
      const sample = String(samples.indexOf(row.file));
      if (sample === "-1") return void chooseFile(row.file);
      setSampleChoice(sample);
      return void chooseRandomSample(sample);
    }
    if (onPickSong) onPickSong(row.id);
    else void chooseRandomSample("random", false, row.id);
  }

  const musicChoice = useMusicChoice(closeChooser, pickSong);

  /** One file added to an empty player is the song to hear, so it loads without a second press. */
  async function addOwn(files: readonly File[], loaded?: File) {
    const added = await own.add(files, loaded);
    if (added.length === 1 && !file) pickSong({ id: "", file: added[0].file });
    return added;
  }

  const tools = freeListening
    ? <LoopToggle loop={loop} disabled={!duration} onToggle={toggleLoop}/>
    : pair && onPassagePlay && !comparisonComplete && <>
        {personalOnly && passage
          ? <PassageTimeEditor
            key={passageTrackKey}
            passage={passage}
            duration={duration}
            disabled={!!passageRun}
            onChange={changeSelectedPassage}
          />
          : <span className="yy-deck-fact">{passage ? `${clock(passage.start)} – ${clock(passage.end)}` : "No passage yet"}</span>}
        <Button
          aria-label="Shuffle passage"
          title={shuffleStatus}
          disabled={!passage || duration <= 5.1 || !!passageRun}
          onClick={shufflePassage}
        >
          <Shuffle size={16} aria-hidden="true"/>
        </Button>
        <Button disabled={!passageRun && (!passage || !measurement || !passageReady)} aria-busy={preparingPassage}
          onClick={() => { if (passageRun) { cancelPassage(); pauseMusic(); } else onPassagePlay(); }}>
          {passageRun
            ? <Square size={14} fill="currentColor" aria-hidden="true"/>
            : <Play size={14} fill="currentColor" aria-hidden="true"/>}
          {passageRun
            ? `Stop · ${side ? "B" : "A"} ${passageRun.step + 1}/2`
            : preparingPassage
              ? (levelMatchPassage && fitStatus === "ready" ? "Matching levels…" : "Preparing…")
              : passageDone ? "Play both again" : "Play both"}
        </Button>
      </>;

  const statusLine = sourceError || levelMatchError || songTooShort || fitNotice
    || (measuringSong && "Measuring your song, so that A and B play equally loud…")
    || unevenSong
    || (musicSaving ? "Saving your vote…" : musicVotesReady && musicVoteMessage)
    || (!file && !fromLibrary
      ? "Choose a song to begin."
      : levelMatchPassage
        ? "A and B are level-matched on this passage."
        : tooLong ? loudnessStatus : fixedReferenceProtocol ? "Reference protocol · fixed 10-band EQ." : fitterLabel(fitter));

  return <section
    className="yy-deck"
    data-player
    data-mode={testMode}
    aria-label="Player"
    aria-keyshortcuts="Space 1 2 S A B ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight"
  >
    <PlayerFrame volume={volume}
      onVolume={setVolume}
      time={`${clock(position)} / ${clock(duration)}`}
      onOptions={() => setOptionsOpen(true)}
      zoom={waveformZoom}
        maxZoom={maxZoom}
        zoomDisabled={!zoomReady}
        onZoom={setWaveformZoom}
        tools={tools}
        status={statusLine}
        alert={!!(sourceError || levelMatchError || songTooShort)}
        ballot={ballot}
      lead={<>
        <PlayButton size="lg" className="yy-play" data-player-toggle playing={isPlaying} aria-keyshortcuts="Space"
          playLabel={preparing ? "Preparing. Music starts when ready. Press again to cancel." : "Play"}
            aria-busy={preparing}
            onClick={toggleMusicPlayback}
          />
        <button type="button" className="yy-song" ref={chooserButton} aria-haspopup="dialog" aria-expanded={chooserOpen} title="Choose a song" onClick={() => setChooserOpen(true)}>
          {file && <Cover row={sourceKindRef.current === "curated" && selectedPoolTrack ? selectedPoolTrack : {
            title: songTitle, artist: songArtist, own: true, file: sourceKindRef.current === "uploaded" ? file : undefined,
          }} size={40} eager/>}
          <span className="yy-song-copy"><strong>{songTitle}</strong><span>{songArtist || (file ? "Your music" : fromLibrary ? "Choose a song" : "From this device")}</span></span>
          <ChevronDown size={16} aria-hidden="true"/>
        </button>
      </>}
      votes={candidateUrl && <span className="yy-song-vote" role="group" aria-label="Vote on this song">
        <Button
          weight="quiet"
          aria-label="Upvote this song" title={rateHint ?? "Upvote this song"} aria-pressed={myVote === "keep"} disabled={!canRate} onClick={() => rate("keep")}><ThumbsUp size={16} aria-hidden="true"/>
        </Button>
        <Button
          weight="quiet"
          aria-label="Downvote this song" title={rateHint ?? "Downvote: you won't get this song again"} aria-pressed={myVote === "pass"} disabled={!canRate} onClick={() => rate("pass")}><ThumbsDown size={16} aria-hidden="true"/>
        </Button>
      </span>}>
        <TrackWaveform
          showRuler
          playing={isPlaying}
          getPlaybackPosition={() => audioRef.current?.currentTime ?? position}
          resizablePassage={personalOnly}
          viewCenter={personalOnly ? waveformFocus : null}
          maxZoom={maxZoom}
          compact
          hideZoom
          hideHeading
          zoom={waveformZoom}
          onZoom={setWaveformZoom}
          analysis={analysis ?? curatedPreview}
          sourceUrl={curatedMusic.find(track => track.url === candidateUrl)?.fileUrl}
          placeholder={file
            ? (noAnalysis ? "Waveform unavailable" : "Reading the song…")
            : "Press Play"}
          failed={!!file && noAnalysis}
          position={position} duration={duration} passage={freeListening ? loop : pair ? passage : null} passageActive={!!passageRun}
          onPassageChange={freeListening || comparisonComplete ? undefined : changeSelectedPassage}
            onLoopChange={freeListening ? changeLoop : undefined}
          onSeek={seconds => {
            if (levelMatchPassage && passage) seconds = Math.max(passage.start, Math.min(passage.end, seconds));
            cancelPassage();
            closeInterval();
            engine.current?.headroom.withdrawBoost();
            if (audioRef.current) audioRef.current.currentTime = seconds;
            setPosition(seconds);
            if (personalOnly) setWaveformFocus(seconds);
          }}
          dynamicRange={dynamicRange}
            onDynamicRangeChange={updateDynamicRange}
            dynamicSliderEnabled={testMode === "open" && dynamicSliderEnabled}
            dynamicRangeDisabled={dynamicRangeUnavailable}
          />
        {/* The audio element and its handlers are the same as the old player's (music-panel.tsx). Keep the two in step until that view is removed. */}
        <audio
          ref={audioRef}
          crossOrigin="anonymous"
          preload="auto"
          onCanPlay={() => setAudioReady(true)}
          onEmptied={() => setAudioReady(false)}
          onPlay={() => {
            setupEngine();
            if (!preparePlaybackFit()) {
              const held = audioRef.current;
              if (held && !held.paused && !queuedPlayRef.current) queuePlayback(false);
              held?.pause();
              return;
            }
            const audio = audioRef.current;
            if (levelMatchPassage && passage && audio
              && (audio.currentTime < passage.start || audio.currentTime >= passage.end)) audio.currentTime = passage.start;
            void engine.current?.context.resume();
            onPlaybackChange?.(true);
          }}
          onPlaying={() => { startInterval(); setIsPlaying(true); onPlaybackChange?.(true); }}
          onPause={() => {
            if (passageRunRef.current && !passageRunRef.current.transitioning && audioRef.current?.paused) cancelPassage();
            closeInterval();
            setIsPlaying(false);
            onPlaybackChange?.(false);
          }}
          onWaiting={() => { closeInterval(); setIsPlaying(false); onPlaybackChange?.(false); }}
          onTimeUpdate={() => {
            const audio = audioRef.current;
            if (!audio) return;
            if (!audio.paused && !loopAtSectionEnd(audio) && (freeListening || levelMatchPassage) && isPlaying) startInterval();
            if (!audio.seeking) lastPlaybackPosition.current = audio.currentTime;
            setPosition(audio.currentTime);
          }}
          onSeeking={() => { closeInterval(lastPlaybackPosition.current); setIsPlaying(false); onPlaybackChange?.(false); }}
          onSeeked={() => {
            startInterval();
            const playing = !!audioRef.current && !audioRef.current.paused;
            setIsPlaying(playing);
            onPlaybackChange?.(playing);
          }}
          onEnded={() => {
            const audio = audioRef.current;
            if (audio && loopAtSectionEnd(audio)) { void audio.play().catch(() => {}); return; }
            closeInterval();
            setIsPlaying(false);
            onPlaybackChange?.(false);
            if (passageRunRef.current) void completePassageSide();
          }}
          onError={() => {
            setAudioReady(false);
            cancelPassage();
            if (!mediaRecovery.current?.handleError()) setSourceError(
              audioRef.current?.error?.code === 2
                ? "The audio connection was interrupted. Press Play to try again."
                : sourceKindRef.current === "curated"
                  ? "This song could not be loaded. Press Play to try again."
                  : "This browser could not play the selected audio format."
            );
          }}
          onLoadedMetadata={() => {
            const seconds = audioRef.current?.duration;
            const valid = seconds && Number.isFinite(seconds) ? seconds : null;
            setDuration(valid ?? 0);
            setPosition(0);
            setMeta(old => ({
              ...old,
              duration: valid,
              bitrate: old.bitrate ?? (valid && file ? Math.round(file.size * 8 / valid) : null)
            }));
          }}
          />
    </PlayerFrame>

    {/* No Done button here: "Use song" closes the sheet, and the chosen song stays docked at its bottom edge. */}
    <Sheet wide open={chooserOpen} onClose={musicChoice.dismiss} title="Music">
      {musicSource?.(closeChooser)}
      {testMode === "open" && !fixedReferenceProtocol && <Row label="Music From">
        <Segmented
          label="Music for open comparisons"
          value={openMusicSource}
          options={[{ value: "pool", label: "Library" }, { value: "own", label: "My Music" }]}
          onChange={changeOpenMusicSource}
        />
      </Row>}
      {!nothingChosen && songNote && <p className="yy-note yy-song-note">{songNote}</p>}
      {sourceError && !nothingChosen && <p className="yy-message" data-tone="danger" role="alert">{sourceError}</p>}
      {chooserOpen && !fixedReferenceProtocol && !nothingChosen && (fromLibrary
        ? <JukeboxPicker
          key="library"
          compact
          filterTools={randomSong}
          allowFiles={false}
          heading=""
          filterSong={onPickSong ? canPlay : inSelection}
          selectedUrl={candidateUrl ?? undefined}
          pendingChoice={musicChoice.pending}
          onPick={pickSong}
        />
        : <JukeboxPicker
          key="own"
          compact
          filterTools={randomSong}
          filesOnly
          heading=""
          files={ownFiles}
          addFiles={addOwn}
          selectedFile={sourceKindRef.current === "uploaded" ? file ?? undefined : undefined}
          pendingChoice={musicChoice.pending}
          onPick={pickSong}
        />)}
      {testMode === "open" && openMusicSource === "own" && samples.length > FOLDER_COVERS && <Row label="Folder Song">
        <Select
          aria-label="Choose song from your folder"
          value={sampleChoice}
          onChange={event => { setSampleChoice(event.target.value); void chooseRandomSample(event.target.value); }}
        >
          <option value="random">Random from folder</option>
          {samples.map((sample, index) => <option key={`${sample.name}-${index}`} value={String(index)}>{sample.name}</option>)}
        </Select>
      </Row>}
      {testMode === "open" && openMusicSource === "own" && <Row label="A Folder of Songs" hint={sampleStatus || "Stays on this device"}>
        <label className="yy-button yy-file">
          Choose folder
          <input
            type="file"
            multiple
            ref={node => { if (node) node.setAttribute("webkitdirectory", ""); }}
            onChange={event => void chooseFolder(event.target.files)}
          />
        </label>
      </Row>}
      {file && sourceKindRef.current === "uploaded" && <Row label="Same as a Library Recording?">
        <Select
          aria-label="Match uploaded recording to a library recording"
          value={candidateUrl ?? ""}
          onChange={event => { setCandidateUrl(event.target.value || null); setMusicVoteMessage(""); }}
        >
          <option value="">Not matched</option>
          {musicCandidates.map(track => <option key={track.url} value={track.url}>
            {track.artist} · {musicDisplayTitle(track.title, track.url)}
            {track.versionLabel ? ` · ${track.versionLabel}` : ""}
          </option>)}
        </Select>
      </Row>}
      <details className="yy-more"><summary>Song and file details</summary>
        {meta.songTitle
          && <p>
            {musicDisplayTitle(meta.songTitle, candidateUrl)} · {meta.songArtist || "—"} · {meta.songAlbum || "—"} · {meta.recordingId || "no recording ID"}
          </p>}
        <p>{fileFacts}</p>
        {candidateUrl && personalOnly && <p>{poolRankText}{adminTestOnly && musicChoices[candidateUrl] ? " · private test vote" : ""}</p>}
        {levelMatchPassage && fromLibrary && <p>Songs over 3 minutes are left out here, because A and B are level-matched first.</p>}
        <p>A file fingerprint identifies exact file bytes. Audio is never uploaded.</p>
      </details>
    </Sheet>
    {chooserOpen && musicChoice.confirm}

    <Sheet
      open={optionsOpen}
      onClose={() => setOptionsOpen(false)}
      title="More"
      actions={<Button weight="primary" onClick={() => setOptionsOpen(false)}>Done</Button>}
    >
      {options}
      <Row label="Hotkeys" hint="Space play · 1 A · 2 B · S switch · ← → seek"><ShortcutScopeSelect row/></Row>
      {testMode === "open" && <SheetGroup title="Audio Stats">
        {analysis
          ? <p>
            Loudness {analysis.integratedLufs.toFixed(1)} LUFS · peak {Number.isFinite(analysis.samplePeakDbfs)
              ? `${analysis.samplePeakDbfs.toFixed(1)} dBFS`
              : "—"} · crest {Number.isFinite(analysis.crestDb) ? `${analysis.crestDb.toFixed(1)} dB` : "—"} · stereo
              correlation {analysis.stereoCorrelation.toFixed(2)} · L/R balance {Number.isFinite(analysis.channelBalanceDb)
                ? `${analysis.channelBalanceDb.toFixed(1)} dB`
                : "—"}
            . Measured on the original file, before EQ.
          </p>
          : <p>{!file ? "Choose a song to see its stats." : noAnalysis ? loudnessStatus : "Reading the song…"}</p>}
        <div className="yy-live">
          {[0, 1].map(branch => <p key={branch} data-live-branch={branch}>
            <strong>{branch ? "B" : "A"} after EQ</strong> · peak <b data-live="peak">—</b> · RMS <b data-live="rms">—</b> · crest <b data-live="crest">—</b>
          </p>)}
        </div>
      </SheetGroup>}
      <ChoicesGroup>
        {comparisonNotes}
        <p>
          {personalOnly
            ? "Personal results save on this device. Sharing and Sync follow your choices."
            : "Audio from your device stays in this browser. Song details are shared only if you turn that on."}
        </p>
      </ChoicesGroup>
    </Sheet>
    {testMode === "open" && settingsSlot
      && createPortal(<Row label="Dynamics Slider" hint={dynamicRangeUnavailable ? "Dynamics couldn’t load. The music plays without it." : duration ? "Compress or expand the song on its waveform" : "Load a song first"}>
      {Math.abs(dynamicRange) >= .0001 && <Button weight="quiet" onClick={() => updateDynamicRange(0)}>Reset</Button>}
      <Switch
        label="Dynamics Slider"
        checked={dynamicSliderEnabled}
        disabled={!duration || dynamicRangeUnavailable}
        onChange={setDynamicSliderEnabled}
      />
    </Row>, settingsSlot)}
    {agreement.dialog}
  </section>;
});

export default ListenDeck;
