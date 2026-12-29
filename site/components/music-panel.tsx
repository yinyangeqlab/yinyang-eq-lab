"use client";
import JukeboxButton from "@/components/jukebox-button";
import "./playback-deck.css";
import PassageTimeEditor from "./passage-time-editor";
import ShortcutScopeSelect from "./shortcut-scope-select";
import { FileMusic, FolderOpen, RotateCcw, Shuffle, Play, Square, MoveVertical, Volume2, VolumeX } from "lucide-react";
import { createPortal } from "react-dom";
import { forwardRef, useEffect, useMemo, useState } from "react";
import LoopToggle from "./loop-toggle";
import TrackWaveform from "@/components/track-waveform";
import PlayButton from "@/components/play-button";
import { Cover } from "@/components/music-cover";
import {musicDisplayTitle} from "@/lib/music-display";
import { estimateWaveformSpread, previewDynamics } from "@/lib/dynamics-preview";
import { fitterLabel } from "@/lib/fitter-settings";
import { musicCandidates } from "@/lib/music-catalog";
import { listeningPool as curatedMusic } from "@/lib/music-catalog";
import { sourceBitrateLabel, useMusicEngine, type MusicPanelHandle, type MusicPanelProps } from "./use-music-engine";

export type { MusicContext, MusicPanelHandle, MusicPanelProps } from "./use-music-engine";

// The player view: every control and label. All behaviour lives in useMusicEngine.
const MusicPanel = forwardRef<MusicPanelHandle, MusicPanelProps>(function MusicPanel(props, ref) {
  const {
    fixedReferenceProtocol = false,
    levelMatchPassage = false,
    freeListening = false,
    sourceControls,
    compareControls,
    choiceControls,
    comparisonNotes,
    songActions,
    pair,
    testMode,
    personalOnly = false,
    measurement,
    consent,
    onDataSettings,
    onPassagePlay,
    passageControlsHostId,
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
    chooserId,
    chooserOpen,
    clock,
    closeChooser,
    closeInterval,
    completePassageSide,
    curatedPreview,
    displayedLoudness,
    duration,
    dynamicOutputGain,
    dynamicRange,
    dynamicRangeUnavailable,
    dynamicReduction,
    dynamicSliderEnabled,
    dynamicsAdjusted,
    dynamicsExpanding,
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
    mediaRecovery,
    meta,
    musicChoices,
    musicSaving,
    musicSignedIn,
    musicVoteMessage,
    musicVotesReady,
    openMusicSource,
    passage,
    passageDone,
    passageHost,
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
    setVolumeOpen,
    setWaveformFocus,
    setWaveformZoom,
    setupEngine,
    shufflePassage,
    shuffleStatus,
    side,
    sourceError,
    sourceKindRef,
    startInterval,
    toggleLoop,
    toggleMusicPlayback,
    updateDynamicRange,
    volume,
    volumeButton,
    volumeOpen,
    voteForMusic,
    waveformFocus,
    waveformZoom
  } = useMusicEngine(props, ref);
  const songDetails = <details className="music-details">
    <summary>Song details</summary>
    {meta.songTitle
      ? <dl className="song-metadata">
        <div><dt>Title</dt><dd>{musicDisplayTitle(meta.songTitle, candidateUrl)}</dd></div>
        <div><dt>Artist</dt><dd>{meta.songArtist || "—"}</dd></div>
        <div><dt>Album</dt><dd>{meta.songAlbum || "—"}</dd></div>
        <div><dt>Recording ID / ISRC</dt><dd>{meta.recordingId || "—"}</dd></div>
      </dl>
      : <p className="metadata-match">
        {file ? "No matching song in the website database." : "Choose a track to look for saved song metadata."}
      </p>}
  </details>;
  const strip = !!passageControlsHostId; // portaled into the compare strip, which brings its own styles
  const [statsOpen, setStatsOpen] = useState(false);
  useEffect(() => { setAnalysisWanted(statsOpen || dynamicsAdjusted); }, [statsOpen, dynamicsAdjusted, setAnalysisWanted]);
  const spreadChange = useMemo(() => {
    if (!dynamicsAdjusted || !analysis || !duration) return 0;
    return estimateWaveformSpread(previewDynamics(analysis.waveform, dynamicRange, duration)) - estimateWaveformSpread(analysis.waveform);
  }, [analysis, duration, dynamicRange, dynamicsAdjusted]);
  const noAnalysis = /^(Too long to measure|Audio analysis unavailable)/.test(loudnessStatus);
  const preparingPassage = !!file && !passageReady && fitStatus !== "error" && !sourceError && !levelMatchError;
  const passagePlayLabel = passageRun
    ? "Stop comparison"
    : preparingPassage ? (levelMatchPassage && fitStatus === "ready" ? "Matching levels…" : "Preparing audio…") : "Play both segments";
  const passageControls = freeListening ? <div className="passage-controls">
    <LoopToggle className="passage-play" loop={loop} disabled={!duration} onToggle={toggleLoop}/>
  </div> : pair && onPassagePlay && <div className={`${strip ? "strip-passage" : "passage-controls"} ${passageRun ? "running" : ""}`}>

      {personalOnly&&passage
        ?<PassageTimeEditor
          key={`${passageTrackKey}:${passage.start}:${passage.end}`}
          passage={passage}
          duration={duration}
          disabled={comparisonComplete||!!passageRun}
          onChange={changeSelectedPassage}
        />
        :<span className={`${strip ? "strip-times" : "passage-times"}${passage?"":" is-empty"}`}>
          {passage?`${clock(passage.start)} – ${clock(passage.end)}`:"No segment selected"}
        </span>}
      <span className={`${strip ? "strip-copy" : "passage-copy"} ${passageRun ? `side-${side ? "b" : "a"}` : ""}`} role="status">
        {comparisonComplete
          ? "Saved"
          : passageRun
            ? `${side ? "B" : "A"} · ${passageRun.step + 1}/2`
            : passageDone ? "Ready to vote" : passage ? personalOnly?"":"Drag the five-second window" : "Choose a track"}
      </span>
      <button type="button" className={strip ? "strip-btn strip-shuffle" : "passage-new"} aria-label="Shuffle passage" title={`Explore new sections before repeating; favor active audio. History lasts for this page visit. ${shuffleStatus}`} disabled={!passage || duration <= 5.1 || !!passageRun || comparisonComplete} onClick={shufflePassage}><Shuffle size={14} aria-hidden="true"/><span>Shuffle passage</span></button>
    <span className={strip ? "strip-note" : "passage-shuffle-status"} role="status">{shuffleStatus}</span>
    <button type="button" className={strip ? "strip-btn strip-play" : "passage-play"} title="Plays the selected passage once on each target, in random order, then stops." disabled={comparisonComplete || !passageRun && (!passage || !measurement || !passageReady)} aria-busy={preparingPassage} onClick={() => { if (passageRun) { cancelPassage(); pauseMusic(); } else onPassagePlay(); }}>{passageRun ? <Square size={15} fill="currentColor" aria-hidden="true"/> : <Play size={15} fill="currentColor" aria-hidden="true"/>}{passagePlayLabel}</button>
    </div>;
  const queuedPlayLabel = `Preparing: ${levelMatchPassage && fitStatus === "ready" ? file?.size ? "matching levels" : "loading the song" : "headphone EQ"}. Music starts when ready.`;
  const volumeSlider = <label
    className="playback-volume-row"
    hidden={!volumeOpen}
    onKeyDown={event=>{
      if(event.key==="Escape"&&volumeOpen){
        event.preventDefault();
        event.stopPropagation();
        setVolumeOpen(false);
        volumeButton.current?.focus();
      }
    }}
  >
    <span>Volume</span>
    <input
      className="deck-volume"
      type="range"
      min={0}
      max={1}
      step={0.01}
      value={volume}
      aria-label="Volume"
      onChange={e => {const value=Number(e.target.value);setVolume(value);}}
    />
    <output aria-hidden="true">{Math.round(volume * 100)}%</output>
  </label>;
  const transport = <div
    className={`playback-transport ${isPlaying ? "is-playing" : ""}`}
    role="group"
    aria-label="Music playback controls"
  >
    {testMode === "open"
      && <div className="playback-dynamics">
        <button type="button" className="deck-dynamics-toggle" aria-label="Toggle Dynamic Range Compression/Expansion slider" aria-pressed={dynamicSliderEnabled} title="Toggle Dynamic Range Compression/Expansion slider. Hover over center line of playback waveform." disabled={!duration || dynamicRangeUnavailable} onClick={() => setDynamicSliderEnabled(value => !value)}><MoveVertical size={19} strokeWidth={2.4} aria-hidden="true" /><span className="deck-dynamics-label">Dynamics</span></button>
        <button type="button" className="deck-dynamics-reset" aria-label="Reset track dynamics" title="Reset track dynamics" disabled={dynamicRangeUnavailable || Math.abs(dynamicRange) < .0001} onClick={() => updateDynamicRange(0)}><RotateCcw size={19} strokeWidth={2.4} aria-hidden="true" /></button>
      </div>}
    <PlayButton className="deck-play-circle" data-player-toggle playing={isPlaying} aria-keyshortcuts="Space" playLabel={playQueued ? queuedPlayLabel : "Play music"} pauseLabel="Pause music"
      aria-busy={playQueued && !isPlaying}
      title={playQueued && !isPlaying ? `${queuedPlayLabel} Press again to cancel.` : undefined}
      onClick={toggleMusicPlayback}
    />
    <div className="playback-end">
      <div className="playback-secondary">
        <div className="waveform-zoom" role="group" aria-label="Waveform zoom">
          <button type="button" aria-label="Zoom waveform out" disabled={waveformZoom === 1 || !(curatedPreview ?? analysis)} onClick={() => setWaveformZoom(value => Math.max(1, value / 2))}>−</button>
          <span>{waveformZoom}×</span>
          <button type="button" aria-label="Zoom waveform in" disabled={waveformZoom === (personalOnly?256:8) || !(curatedPreview ?? analysis)} onClick={() => setWaveformZoom(value => Math.min(personalOnly?256:8, value * 2))}>+</button>
        </div>
        <>
          {personalOnly&&passage
            &&<button type="button" className="passage-focus" title="Zoom around the selected passage without moving playback" aria-label="Focus Passage" onClick={()=>{setWaveformFocus((passage.start+passage.end)/2);setWaveformZoom(Math.min(256,Math.max(1,2**Math.ceil(Math.log2(duration/Math.max(10,(passage.end-passage.start)*3))))));}}>Focus</button>}
        </>
        <div
          className={`volume-control ${volumeOpen ? "open" : ""}`}
          onKeyDown={event=>{
            if(event.key==="Escape"&&volumeOpen){
              event.preventDefault();
              event.stopPropagation();
              setVolumeOpen(false);
              volumeButton.current?.focus();
            }
          }}
        >
          <button type="button" className="deck-volume-toggle" ref={volumeButton} aria-label={volume === 0 ? "Volume, muted" : "Volume"} aria-expanded={volumeOpen} onClick={() => setVolumeOpen(value => !value)}>{volume === 0 ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}</button>
          {volumeSlider}
        </div>
      </div>
    </div>
  </div>;
  const recordingVote = <div className="shootout-music-vote" role="group" aria-label="Music selection preference">
      {personalOnly&&candidateUrl&&<span className="pool-community-rank">Listening Pool · {poolRankText}</span>}
        {adminTestOnly&&<span className="admin-test-inline">Private test ratings · local only</span>}
        <span
          className="music-vote-question"
          title={candidateUrl
            ? `${musicDisplayTitle(meta.songTitle, candidateUrl)} · Rate the music selection for future tournaments, separately from target preference.`
            : "Listening pool votes apply to known candidate recordings."}
        >
          Rate this recording (optional)
        </span>
      {file && sourceKindRef.current === "uploaded"
        && <select
          aria-label="Match uploaded recording to a Listening pool candidate"
          title="Only select an entry if your file is the same recording. This connects its Upvote/Downvote vote to the library."
          value={candidateUrl ?? ""}
          onChange={event => { setCandidateUrl(event.target.value || null); setMusicVoteMessage(""); }}
        >
          <option value="">Match library recording…</option>
          {musicCandidates.map(track => <option key={track.url} value={track.url}>
            {track.artist} · {musicDisplayTitle(track.title, track.url)}
            {track.versionLabel ? ` · ${track.versionLabel}` : ""}
          </option>)}
        </select>}
      <button type="button" disabled={!candidateUrl || !musicVotesReady || musicSaving} aria-pressed={!!candidateUrl && musicChoices[candidateUrl] === "keep"} onClick={() => void voteForMusic("keep")}>Upvote</button>
        <button type="button" disabled={!candidateUrl || !musicVotesReady || musicSaving} aria-pressed={!!candidateUrl && musicChoices[candidateUrl] === "pass"} onClick={() => void voteForMusic("pass")}>Downvote</button>
        {candidateUrl && musicChoices[candidateUrl]
          && <button type="button" className="music-vote-undo" disabled={musicSaving} onClick={() => void voteForMusic(null)}>Undo</button>}
        <a href="/music-library">Explore Listening Pool</a>
        <span className="music-vote-state" role="status">
          {!candidateUrl
            ? file ? "Match this file to a pool recording to vote." : "Choose a pool recording to vote."
            : musicVoteMessage
              || (musicSaving
                ? "Saving…"
                : !musicVotesReady
                  ? "Music votes unavailable"
                  : !musicSignedIn
                    ? "Sign in to vote"
                    : musicChoices[candidateUrl]
                      ? `Saved: ${musicChoices[candidateUrl] === "keep" ? "Upvote" : "Downvote"}`
                      : personalOnly ? "" : "Optional recording rating")}
        </span>
        <span className="music-vote-explanation">
          {adminTestOnly
            ?"Private test ratings stay in this browser and never affect community rankings or random music selection."
            :personalOnly
              ?"Song ratings update the Listening Pool ranking, not target rankings. A song you downvote stops coming up for you."
              :"Music votes update the shared Listening Pool ranking across tournaments. They do not affect target-curve rankings. A song you downvote stops coming up for you; everyone else still gets it."}
        </span>
    </div>;
  const playbackError = sourceError
    && <p className="music-meta playback-source-error" role="alert">
      {sourceError} {(testMode!=="blind"||personalOnly)
        &&<button type="button" onClick={()=>{setChooserOpen(true);chooserButton.current?.focus();}}>{file?"Choose another song":"Choose music"}</button>}
    </p>;
  return <section
    className="music-panel alpha-audio-deck"
    data-player
    data-mode={testMode}
    data-passage-external={!!passageControlsHostId}
    aria-keyshortcuts="Space 1 2 S A B ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight"
  >
    {(compareControls || choiceControls) && <div className="listening-band compare-group">
      {compareControls}
      {choiceControls && <div className="comparison-choice-area">{choiceControls}</div>}
    </div>}
    {playbackError}
    {passageControlsHostId ? (passageHost ? createPortal(passageControls, passageHost) : null) : !comparisonComplete && passageControls}
    {transport}

<div className="playback-audio-surface">
  <div className={`player-row ${isPlaying ? "is-playing" : ""}`}>
    <TrackWaveform
      playing={isPlaying}
      getPlaybackPosition={()=>audioRef.current?.currentTime??position}
      resizablePassage={personalOnly}
      viewCenter={personalOnly?waveformFocus:null}
      maxZoom={personalOnly?256:8}
      compact
      hideZoom
      zoom={waveformZoom}
      onZoom={setWaveformZoom}
      analysis={analysis ?? curatedPreview}
      sourceUrl={curatedMusic.find(track=>track.url===candidateUrl)?.fileUrl}
      placeholder={file
        ? (noAnalysis ? "Waveform unavailable" : "Analyzing source waveform…")
        : "Choose a stereo track to view its waveform"}
      position={position}
      duration={duration}
      passage={freeListening ? loop : pair ? passage : null}
      passageActive={!!passageRun}
      onPassageChange={freeListening || comparisonComplete ? undefined : changeSelectedPassage}
      onLoopChange={freeListening ? changeLoop : undefined}
      onSeek={seconds => {
        if (levelMatchPassage && passage) seconds = Math.max(passage.start, Math.min(passage.end, seconds));
        cancelPassage();
        closeInterval();
        engine.current?.headroom.withdrawBoost();
        if (audioRef.current) audioRef.current.currentTime = seconds;
        setPosition(seconds);
        if(personalOnly)setWaveformFocus(seconds);
      }}
      dynamicRange={dynamicRange}
      onDynamicRangeChange={updateDynamicRange}
      dynamicSliderEnabled={testMode === "open" && dynamicSliderEnabled}
      dynamicRangeDisabled={dynamicRangeUnavailable}
    />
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
      onPlaying={() => {startInterval();setIsPlaying(true);onPlaybackChange?.(true);}}
      onPause={() => {
        if(passageRunRef.current && !passageRunRef.current.transitioning && audioRef.current?.paused) cancelPassage();
        closeInterval();
        setIsPlaying(false);
        onPlaybackChange?.(false);
      }}
      onWaiting={() => {closeInterval();setIsPlaying(false);onPlaybackChange?.(false);}}
      onTimeUpdate={() => {
      const audio = audioRef.current;
      if (!audio) return;
      if (!audio.paused && !loopAtSectionEnd(audio) && (freeListening || levelMatchPassage) && isPlaying) startInterval();
      if (!audio.seeking) lastPlaybackPosition.current = audio.currentTime;
      setPosition(audio.currentTime);
    }}
      onSeeking={() => {closeInterval(lastPlaybackPosition.current);setIsPlaying(false);onPlaybackChange?.(false);}}
      onSeeked={() => {
        startInterval();
        const playing=!!audioRef.current && !audioRef.current.paused;
        setIsPlaying(playing);
        onPlaybackChange?.(playing);
      }}
      onEnded={() => {
        const audio = audioRef.current;
        if (audio && loopAtSectionEnd(audio)) { void audio.play().catch(() => {}); return; }
        closeInterval();
        setIsPlaying(false);
        onPlaybackChange?.(false);
        if(passageRunRef.current) void completePassageSide();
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
        setMeta(old => ({ ...old, duration: valid, bitrate: old.bitrate ?? (valid && file ? Math.round(file.size * 8 / valid) : null) }));
      }}
    />
    </div>

    <div className="waveform-time-row" aria-label="Playback time">
      <span>{clock(position)}</span>
      <span aria-hidden="true"> / </span>
      <span>{clock(duration)}</span>
    </div>
    <div className="playback-topbar song-panel">
      <div className="song-cover-and-copy">
        {file && <Cover row={sourceKindRef.current === "curated" && selectedPoolTrack ? selectedPoolTrack : {
          title: meta.songTitle || file.name, artist: meta.songArtist || "",
          own: true, file: sourceKindRef.current === "uploaded" ? file : undefined,
        }} size={44} eager/>}
        <div className="song-copy">
          <span className="mini-label">
            {sourceError
              ? file ? "COULDN’T PLAY" : "CHOOSE MUSIC"
              : isPlaying ? "NOW PLAYING" : file && !duration ? "LOADING…" : file ? "SELECTED SONG" : "NO SONG SELECTED"}
          </span>
          <h2>{file ? musicDisplayTitle(meta.songTitle || selectedPoolTrack?.title || file.name, candidateUrl) : "No Song Selected"}</h2>
          <p>
            {meta.songArtist || selectedPoolTrack?.artist
              || (file
                ? "Artist unavailable"
                : sourceError
                  ? !personalOnly&&testMode==="blind" ? "Review the music source." : "Review the music source or choose another song."
                  : testMode === "open" && openMusicSource === "pool" || testMode === "blind"
                    ? "Press Play music for a pool song."
                    : "Choose a stereo song from your device.")}
          </p>
        </div>
      </div>
      <div className="song-actions">
        {testMode==="open"&&openMusicSource==="pool"
          &&<button type="button" title="Load and play another song" onClick={()=>void chooseRandomSample("random",true)}>Another song</button>}
        {songActions}
        <button type="button" ref={chooserButton} aria-expanded={chooserOpen} aria-controls={chooserId} onClick={()=>setChooserOpen(value=>!value)}>{!personalOnly&&testMode==="blind"?"Music source":"Change music"}</button>
      </div>
      <div className="alpha-source-strip song-meta" role="group" aria-label="Selected audio source specifications"
        style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", fontSize: 13, lineHeight: 1.5, color: "var(--yy-text-dim)" }}>
        <span>{file ? meta.audioFormat || "Audio" : "No track loaded"}</span>
        <span>{meta.sampleRate ? `Source ${Math.round(meta.sampleRate / 100) / 10} kHz` : "Source rate unavailable"}</span>
        <span>
          {file
            ? sourceBitrateLabel(bitrateDetails, meta.bitrate, file, duration, sourceKindRef.current === "curated",position)
            : "Files stay on your device"}
        </span>
        {file&&<span>{displayedLoudness}</span>}
        <span className="waveform-source-caption" style={{ font: "inherit", color: "inherit" }}>Left / Right channels · waveform shows the original audio without EQ</span>
      </div>
      {dynamicsAdjusted && analysis
        && <p className="music-meta">
          Dynamics preview · {dynamicsExpanding ? "expansion" : "compression"} · peak spread {spreadChange.toFixed(1)} dB · {dynamicReduction===null||dynamicOutputGain===null
            ?"Waiting for audio processor…"
            :`reduction ${dynamicReduction.toFixed(1)} dB · net gain ${dynamicOutputGain.toFixed(1)} dB`}
        </p>}
      <section
        id={chooserId}
        className="music-chooser"
        aria-label="Choose music"
        hidden={!chooserOpen}
        onKeyDown={event=>{
          if(event.key==="Escape"&&!event.defaultPrevented
            &&!(event.target as HTMLElement).closest("select,[role=listbox],[role=combobox]")){event.preventDefault();event.stopPropagation();closeChooser();}
        }}
      >
      {testMode==="open" && openMusicSource==="pool" && !fixedReferenceProtocol
        && <JukeboxButton
          allowFiles={false}
          selectedUrl={candidateUrl??undefined}
          onPick={row=>void chooseRandomSample("random",false,row.id)}
        />}
      {(testMode==="bring" || testMode==="open" && openMusicSource==="own")
        && <JukeboxButton
          filesOnly
          selectedFile={file??undefined}
          action="Use local file"
          onPick={row=>{if(row.file)void chooseFile(row.file);}}
        />}
        <h3>Choose Music</h3>
          <p className="music-meta">
            {!personalOnly&&testMode==="blind"
              ?"Blind tests pick a random Listening Pool song for each comparison. Changing the research source starts a fresh test."
              :!personalOnly&&testMode==="bring"
                ?"Changing between the Listening Pool and Bring Your Own asks you to start a fresh test. Choosing an audio file applies immediately and resets listening time."
                :"Changes apply immediately. Changing music stops playback and resets listening time for this comparison."} Done closes these controls; it does not undo your changes.
          </p>
    {personalOnly&&sourceControls&&<div className="personal-playback-source">{sourceControls}</div>}
    {(!personalOnly || testMode === "bring")
      && <div className="source-controls">
        {!personalOnly&&sourceControls}
        <div className="sample-row" hidden={testMode === "bring" || personalOnly}>
          <p className="music-meta">
            {sourceKindRef.current === "curated" && candidateUrl
              && <>
                <span
                  className="pool-community-rank"
                  title="Current community Upvote/Downvote standings, using the same ranking as the Listening Pool page. Unrated recordings have no position."
                >
                  Listening Pool · {poolRankText}
                </span>
                <span className="pool-song-separator"> — </span>
              </>}
            {sampleStatus}
          </p>
          {testMode === "open"
            && <label className="sample-choice playback-source-choice">
              <span>Music Source</span>
              <select
                aria-label="Playback music source"
                value={openMusicSource}
                onChange={event=>changeOpenMusicSource(event.target.value as "pool"|"own")}
              >
                <option value="pool">Listening Pool</option>
                <option value="own">Use Your Music</option>
              </select>
            </label>}
          {testMode==="open"&&openMusicSource==="own"&&samples.length>0
            &&<label className="sample-choice">
              <span>Folder song</span>
              <select
                aria-label="Choose song from your folder"
                value={sampleChoice}
                onChange={event=>{setSampleChoice(event.target.value);void chooseRandomSample(event.target.value);}}
              >
                <option value="random">Random song from folder</option>
                {samples.map((sample,index)=><option key={`${sample.name}-${index}`} value={String(index)}>{sample.name}</option>)}
              </select>
            </label>}
        </div>
    {(testMode === "bring" || testMode === "open" && openMusicSource==="own")
      && <div className="music-source-row">
        {testMode === "open" && openMusicSource==="own"
          && <label className="sample-folder" title="Choose Music folder">
            <input
              type="file"
              multiple
              ref={node => { if (node) node.setAttribute("webkitdirectory", ""); }}
              onChange={e => void chooseFolder(e.target.files)}
            />
            <FolderOpen size={20} aria-hidden="true" />
            <span className="picker-label">Choose folder</span>
          </label>}
        <label className="music-upload" title={file?.name ? `Audio file: ${file.name}` : "Choose audio file"}>
          <input
            type="file"
            accept="audio/*,.mp3,.wav,.flac,.m4a,.aac,.acc,.ogg,.oga,.opus,.webm,.aif,.aiff,.alac,.wma,.caf,.mka,.mp4"
            onChange={e => void chooseFile(e.target.files?.[0] ?? null)}
          />
          <FileMusic size={20} aria-hidden="true" />
          <span className="file-label-text">{file?.name ?? (testMode==="open"?"Choose song":"Choose a stereo audio file")}</span>
        </label>
      </div>}
    </div>}
        {testMode==="open"
          &&<p className="music-meta">
            Switching back to the Listening Pool clears the local folder selection. Choose your song or folder again
            when you return to Use Your Music.
          </p>}
        <button type="button" className="music-chooser-done" onClick={closeChooser}>Done</button>
      </section>
    </div>{recordingVote}</div>
    {levelMatchPassage
      ? <p className="music-meta">{fitterLabel(fitter)}. A and B are level-matched on the selected passage.</p>
      : fixedReferenceProtocol
        ? <p className="music-meta">Reference protocol · fixed 10-band EQ.</p>
        : <p className="music-meta">{fitterLabel(fitter)}</p>}
      {fitNotice && <p className="music-meta" role="status">{fitNotice}</p>}
      {levelMatchError && <p className="music-meta" role="alert">{levelMatchError}</p>}
    <div className="playback-hotkey-row">
      <ShortcutScopeSelect/>
      <details className="playback-key-guide"><summary>Show keys</summary><div className="alpha-playback-shortcuts">
      <span className="playback-shortcut-hints">
        <span className="playback-shortcut-hint"><kbd>Space</kbd> play / pause</span>
        <span className="playback-shortcut-hint"><kbd>1</kbd> A / <kbd>2</kbd> B</span>
        <span className="playback-shortcut-hint"><kbd>S</kbd> switch</span>
        <span className="playback-shortcut-hint"><kbd>←</kbd> / <kbd>→</kbd> seek 0.25s</span>
        <span className="playback-shortcut-hint"><kbd>Shift</kbd> + arrow seek 1s</span>
      </span>
    </div></details></div>
    {comparisonNotes}
    <details className="playback-privacy music-details">
      <summary>
        <span>
          {personalOnly
            ? "Personal results save locally. Sharing and Sync follow your choices."
            : "Your audio stays in this browser. Song detail sharing is optional."}
        </span>
        <span className="playback-privacy-label">Playback privacy</span>
      </summary>
      <p>
        {personalOnly
          ? "Personal tournament playback. Your target choices and recording references are saved locally, outside public rankings. Future choices are shared only through the private-research or Community Preferences options you explicitly enable. Neither changes Research Rankings. Explicit browser Sync transfers saved progress only when you choose it."
          : "Audio from your device stays in this browser. Blind votes support public rankings, and approved-target comparisons or descriptions can enter private owner research. Listening segments are saved for every completed comparison. Song tags and file details from music you choose on your device are shared only if you opt in below; audio bytes are never uploaded."}
      </p>
    </details>

    {personalOnly
      ? <div className="personal-track-details">
        {songDetails}
        <details className="music-details">
          <summary>File fingerprint &amp; processing</summary>
          <p className="music-meta">
            A file fingerprint identifies exact file bytes. It is not an audio download or an account credential.
          </p>
          <p className="music-meta">
            {file
              ? `${displayedLoudness} · ${hashing ? "hashing locally…" : meta.sha256 ? `File fingerprint (SHA-256) ${meta.sha256.slice(0, 12)}…` : "hash unavailable"} · ${meta.audioFormat} · ${meta.sampleRate ? `${Math.round(meta.sampleRate / 100) / 10} kHz source rate` : "source sample rate not read"} · ${sourceBitrateLabel(bitrateDetails, meta.bitrate, file, duration, sourceKindRef.current === "curated",position)}`
              : "Choose a stereo sample, then click A or B."}
          </p>
        </details>
      </div>
      : songDetails}
    {testMode === "open"
      && <details className="audio-stats" onToggle={event => setStatsOpen(event.currentTarget.open)}><summary>Audio stats · original file</summary>{analysis ? <><div className="audio-stats-grid">
      <span>Integrated loudness <strong>{analysis.integratedLufs.toFixed(1)} LUFS <small>estimated</small></strong></span>
      <span>
        3-second level spread <strong>{analysis.loudnessSpreadDb === null ? "—" : `${analysis.loudnessSpreadDb.toFixed(1)} dB`}</strong>
      </span>
      <span>
        Sample peak <strong>{Number.isFinite(analysis.samplePeakDbfs) ? `${analysis.samplePeakDbfs.toFixed(1)} dBFS` : "—"}</strong>
      </span>
      <span>Crest factor <strong>{Number.isFinite(analysis.crestDb) ? `${analysis.crestDb.toFixed(1)} dB` : "—"}</strong></span>
      <span>Stereo correlation <strong>{analysis.stereoCorrelation.toFixed(2)}</strong></span>
      <span>Side / mid level <strong>{Number.isFinite(analysis.sideMidDb) ? `${analysis.sideMidDb.toFixed(1)} dB` : "—"}</strong></span>
      <span>
        L / R balance <strong>{Number.isFinite(analysis.channelBalanceDb) ? `${analysis.channelBalanceDb.toFixed(1)} dB` : "—"}</strong>
      </span>
      <span>Near-full-scale samples <strong>{analysis.clippedSamples.toLocaleString()}</strong></span>
    </div>
      <p>
        Measured before EQ or volume matching. The 3-second spread is a descriptive estimate, not certified EBU loudness
        range. Near-full-scale samples do not by themselves prove audible clipping.
      </p>
    </>
      : <p>{!file ? "Choose a stereo track to analyze it locally." : noAnalysis ? loudnessStatus : "Reading the song…"}</p>}
    </details>}
    {testMode === "open"
      && <details className="live-audio-stats audio-diagnostics" aria-label="After-EQ level diagnostics">
        <summary>After-EQ levels <span>Optional · computed A/B signals</span></summary>
        <p>
          Both EQ paths are calculated at the current playhead before sample selection. Only the sample marked Playing
          is audible. These internal mixed-channel estimates include EQ and volume-matching gain; they do not measure
          your headphones or loudness at your ears.
        </p>
        <div className="live-stats-grid">
          {[0, 1].map(branch => <div key={branch} data-live-branch={branch} data-live-audible={isPlaying && side === branch}>
            <strong>
              Sample {branch ? "B" : "A"}
              <small className="live-branch-state">
                {!file ? "No track" : !isPlaying ? "Paused" : side === branch ? "Playing" : "Muted"}
              </small>
            </strong>
            <span>Peak <b data-live="peak">—</b></span>
            <span>RMS <b data-live="rms">—</b></span>
            <span>Crest <b data-live="crest">—</b></span>
          </div>)}
        </div>
      </details>}
    {!personalOnly && testMode !== "blind"
      && <button type="button" className="music-data-settings" onClick={onDataSettings}>Song detail sharing {consent ? "on" : "off"} · Data settings</button>}
    {!personalOnly
      && <details className="music-details file-identity">
        <summary>File fingerprint &amp; processing</summary>
        <p className="music-meta">
          {file
            ? `${displayedLoudness} · ${hashing ? "hashing locally…" : meta.sha256 ? `File fingerprint (SHA-256) ${meta.sha256.slice(0, 12)}…` : "hash unavailable"} · ${meta.audioFormat} · ${meta.sampleRate ? `${Math.round(meta.sampleRate / 100) / 10} kHz source rate` : "source sample rate not read"} · ${sourceBitrateLabel(bitrateDetails, meta.bitrate, file, duration, sourceKindRef.current === "curated",position)}`
            : "Choose a stereo sample, then click A or B."}
        </p>
      </details>}
  {agreement.dialog}
  </section>;
});

export default MusicPanel;
