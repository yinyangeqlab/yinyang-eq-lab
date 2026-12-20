"use client";
import JukeboxButton from "@/components/jukebox-button";
// The Listen screen's player: Play, the waveform and the passage on screen; everything else in two sheets.
// It draws the same engine as the old player (useMusicEngine) and takes the same props, so a session hook can
// drive either one through the same handle.
import { forwardRef, useState, type ReactNode } from "react";
import { Minus, Play, Plus, Shuffle, SlidersHorizontal, Square, ThumbsDown, ThumbsUp } from "lucide-react";
import TrackWaveform from "@/components/track-waveform";
import { Cover } from "@/components/music-cover";
import PlayButton from "@/components/play-button";
import PassageTimeEditor from "@/components/passage-time-editor";
import ShortcutScopeSelect from "@/components/shortcut-scope-select";
import { musicDisplayTitle } from "@/lib/music-display";
import { fitterLabel } from "@/lib/fitter-settings";
import { listeningPool as curatedMusic, musicCandidates } from "@/lib/music-catalog";
import { sourceBitrateLabel, useMusicEngine, type MusicPanelHandle, type MusicPanelProps } from "@/components/use-music-engine";
import { Button, Row, Select, Sheet, Switch } from "@/components/kit";

export type ListenDeckProps = MusicPanelProps & {
  /** Rows the test adds to the Options sheet: headphones, loudness, listening rule. */
  options?: ReactNode;
  /** Where the engine finds the A and B canvases and meters. */
  surfaces?: () => Pick<ParentNode, "querySelector"> | null;
};

const ListenDeck = forwardRef<MusicPanelHandle, ListenDeckProps>(function ListenDeck({ options, surfaces, ...props }, ref) {
  const { levelMatchPassage = false, freeListening = false, fixedReferenceProtocol = false, sourceControls, comparisonNotes, songActions, pair, testMode, personalOnly = false, measurement, consent, onDataSettings, onPassagePlay, comparisonComplete = false, onPlaybackChange } = props;
  const { adminTestOnly, agreement, analysis, audioRef, bitrateDetails, cancelPassage, candidateUrl, changeOpenMusicSource, changeSelectedPassage, chooseFile, chooseFolder, chooseRandomSample, chooserButton, chooserOpen, clock, closeChooser, closeInterval, completePassageSide, curatedPreview, displayedLoudness, duration, dynamicRange, dynamicRangeUnavailable, dynamicSliderEnabled, engine, file, fitNotice, fitStatus, fitter, hashing, isPlaying, lastPlaybackPosition, levelMatchError, loopAtSectionEnd, loopSection, loudnessStatus, mediaRecovery, meta, musicChoices, musicSaving, musicSignedIn, musicVoteMessage, musicVotesReady, openMusicSource, passage, passageDone, passageReady, passageRun, passageRunRef, passageTrackKey, playQueued, poolRankText, position, preparePlaybackFit, queuePlayback, queuedPlayRef, sampleChoice, sampleStatus, samples, selectedPoolTrack, setAudioReady, setCandidateUrl, setChooserOpen, setDuration, setDynamicSliderEnabled, setIsPlaying, setLoopSection, setMeta, setMusicVoteMessage, setPosition, setSampleChoice, setSourceError, setVolume, setWaveformFocus, setWaveformZoom, setupEngine, shufflePassage, shuffleStatus, side, sourceError, sourceKindRef, startInterval, toggleMusicPlayback, updateDynamicRange, volume, voteForMusic, waveformFocus, waveformZoom } = useMusicEngine(props, ref, { surfaces });
  const [optionsOpen, setOptionsOpen] = useState(false);

  const maxZoom = personalOnly ? 256 : 8;
  const zoomReady = !!(curatedPreview ?? analysis);
  const preparingPassage = !!file && !passageReady && fitStatus !== "error" && !sourceError && !levelMatchError;
  const preparing = playQueued && !isPlaying;
  const songTitle = file ? musicDisplayTitle(meta.songTitle || selectedPoolTrack?.title || file.name, candidateUrl) : testMode === "bring" || testMode === "open" && openMusicSource === "own" ? "Choose a song" : "Library song";
  const songArtist = meta.songArtist || selectedPoolTrack?.artist || "";
  const canRate = !!candidateUrl && musicVotesReady && musicSignedIn && !musicSaving;
  const myVote = candidateUrl ? musicChoices[candidateUrl] : undefined;
  // Pressing the pressed thumb again takes the vote back, as on the Library page.
  const rate = (choice: "keep" | "pass") => void voteForMusic(myVote === choice ? null : choice);
  const rateHint = !candidateUrl ? "Song votes are for library songs" : musicSaving ? "Saving…" : !musicVotesReady ? "Song votes are unavailable" : !musicSignedIn ? "Sign in to vote on songs" : undefined;
  const fileFacts = file ? `${displayedLoudness} · ${hashing ? "hashing locally…" : meta.sha256 ? `SHA-256 ${meta.sha256.slice(0, 12)}…` : "hash unavailable"} · ${meta.audioFormat} · ${meta.sampleRate ? `${Math.round(meta.sampleRate / 100) / 10} kHz` : "rate not read"} · ${sourceBitrateLabel(bitrateDetails, meta.bitrate, file, duration, sourceKindRef.current === "curated", position)}` : "No song loaded.";

  const passageLine = freeListening
    ? passage && <>
        <Button weight="quiet" aria-pressed={loopSection} onClick={() => {
          setLoopSection(!loopSection);
          const audio = audioRef.current;
          if (!loopSection && audio && (audio.currentTime < passage.start || audio.currentTime >= passage.end)) { closeInterval(); audio.currentTime = passage.start; }
        }}>Loop section</Button>
      </>
    : pair && onPassagePlay && !comparisonComplete && <>
        {personalOnly && passage
          ? <PassageTimeEditor key={`${passageTrackKey}:${passage.start}:${passage.end}`} passage={passage} duration={duration} disabled={!!passageRun} onChange={changeSelectedPassage}/>
          : <span className="yy-deck-fact">{passage ? `${clock(passage.start)} – ${clock(passage.end)}` : "No passage yet"}</span>}
        <Button weight="quiet" aria-label="Shuffle passage" title={shuffleStatus} disabled={!passage || duration <= 5.1 || !!passageRun} onClick={shufflePassage}><Shuffle size={16} aria-hidden="true"/></Button>
        <Button disabled={!passageRun && (!passage || !measurement || !passageReady)} aria-busy={preparingPassage}
          onClick={() => { if (passageRun) { cancelPassage(); audioRef.current?.pause(); } else onPassagePlay(); }}>
          {passageRun ? <Square size={14} fill="currentColor" aria-hidden="true"/> : <Play size={14} fill="currentColor" aria-hidden="true"/>}
          {passageRun ? `Stop · ${side ? "B" : "A"} ${passageRun.step + 1}/2` : preparingPassage ? (levelMatchPassage && fitStatus === "ready" ? "Matching levels…" : "Preparing…") : passageDone ? "Play both again" : "Play both"}
        </Button>
      </>;

  const statusLine = sourceError || levelMatchError || fitNotice
    || (levelMatchPassage ? "A and B are level-matched on this passage." : fixedReferenceProtocol ? "Reference protocol · fixed 10-band EQ." : fitterLabel(fitter));

  return <section className="yy-deck" data-player data-mode={testMode} aria-label="Player" aria-keyshortcuts="Space 1 2 S A B ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight">
    {/* Personal tests set the passage by hand, so zoom sits above the middle of the waveform, as in the older player.
        Blind and Open keep it in Options. */}
    {personalOnly && <div className="yy-wave-zoom" role="group" aria-label="Waveform zoom">
      <button type="button" aria-label="Zoom waveform out" disabled={waveformZoom === 1 || !zoomReady} onClick={() => setWaveformZoom(value => Math.max(1, value / 2))}><Minus size={14} aria-hidden="true"/></button>
      <output aria-live="polite" aria-label="Zoom level">{waveformZoom}×</output>
      <button type="button" aria-label="Zoom waveform in" disabled={waveformZoom === maxZoom || !zoomReady} onClick={() => setWaveformZoom(value => Math.min(maxZoom, value * 2))}><Plus size={14} aria-hidden="true"/></button>
    </div>}
    <div className="yy-deck-main">
      <PlayButton size="lg" className="yy-play" data-player-toggle playing={isPlaying} aria-keyshortcuts="Space"
        playLabel={preparing ? "Preparing. Music starts when ready. Press again to cancel." : "Play"} aria-busy={preparing} onClick={toggleMusicPlayback}/>
      <div className="yy-wave">
        <TrackWaveform showRuler playing={isPlaying} getPlaybackPosition={() => audioRef.current?.currentTime ?? position} resizablePassage={personalOnly} viewCenter={personalOnly ? waveformFocus : null} maxZoom={maxZoom} compact hideZoom hideHeading zoom={waveformZoom} onZoom={setWaveformZoom} analysis={analysis ?? curatedPreview} sourceUrl={curatedMusic.find(track => track.url === candidateUrl)?.fileUrl}
          placeholder={file ? (loudnessStatus.startsWith("Audio analysis unavailable") ? "Waveform unavailable" : "Reading the song…") : "Press Play"}
          position={position} duration={duration} passage={pair ? passage : null} passageActive={!!passageRun} onPassageChange={comparisonComplete ? undefined : changeSelectedPassage}
          onSeek={seconds => { if (levelMatchPassage && passage) seconds = Math.max(passage.start, Math.min(passage.end, seconds)); cancelPassage(); if (loopSection && passage && (seconds < passage.start || seconds >= passage.end)) setLoopSection(false); closeInterval(); if (audioRef.current) audioRef.current.currentTime = seconds; setPosition(seconds); if (personalOnly) setWaveformFocus(seconds); }}
          dynamicRange={dynamicRange} onDynamicRangeChange={updateDynamicRange} dynamicSliderEnabled={testMode === "open" && dynamicSliderEnabled} dynamicRangeDisabled={dynamicRangeUnavailable}/>
        {/* The audio element and its handlers are the same as the old player's (music-panel.tsx). Keep the two in step until that view is removed. */}
        <audio ref={audioRef} crossOrigin="anonymous" preload="auto" onCanPlay={() => setAudioReady(true)} onEmptied={() => setAudioReady(false)}
          onPlay={() => { setupEngine(); if (!preparePlaybackFit()) { const held = audioRef.current; if (held && !held.paused && !queuedPlayRef.current) queuePlayback(false); held?.pause(); return; } const audio = audioRef.current; if (levelMatchPassage && passage && audio && (audio.currentTime < passage.start || audio.currentTime >= passage.end)) audio.currentTime = passage.start; void engine.current?.context.resume(); onPlaybackChange?.(true); }}
          onPlaying={() => { startInterval(); setIsPlaying(true); onPlaybackChange?.(true); }}
          onPause={() => { if (passageRunRef.current && !passageRunRef.current.transitioning && audioRef.current?.paused) cancelPassage(); closeInterval(); setIsPlaying(false); onPlaybackChange?.(false); }}
          onWaiting={() => { closeInterval(); setIsPlaying(false); onPlaybackChange?.(false); }}
          onTimeUpdate={() => {
            const audio = audioRef.current;
            if (!audio) return;
            if (!audio.paused && !loopAtSectionEnd(audio) && (freeListening || levelMatchPassage) && isPlaying) startInterval();
            if (!audio.seeking) lastPlaybackPosition.current = audio.currentTime;
            setPosition(audio.currentTime);
          }}
          onSeeking={() => { closeInterval(lastPlaybackPosition.current); setIsPlaying(false); onPlaybackChange?.(false); }}
          onSeeked={() => { startInterval(); const playing = !!audioRef.current && !audioRef.current.paused; setIsPlaying(playing); onPlaybackChange?.(playing); }}
          onEnded={() => { const audio = audioRef.current; if (audio && loopAtSectionEnd(audio)) { void audio.play().catch(() => {}); return; } closeInterval(); setIsPlaying(false); onPlaybackChange?.(false); if (passageRunRef.current) void completePassageSide(); }}
          onError={() => { setAudioReady(false); cancelPassage(); if (!mediaRecovery.current?.handleError()) setSourceError(audioRef.current?.error?.code === 2 ? "The audio connection was interrupted. Press Play to try again." : "This browser could not play the selected audio format."); }}
          onLoadedMetadata={() => { const seconds = audioRef.current?.duration; const valid = seconds && Number.isFinite(seconds) ? seconds : null; setDuration(valid ?? 0); setPosition(0); setMeta(old => ({ ...old, duration: valid, bitrate: old.bitrate ?? (valid && file ? Math.round(file.size * 8 / valid) : null) })); }}/>
      </div>
    </div>

    <div className="yy-deck-line">
      <button type="button" className="yy-song" ref={chooserButton} aria-haspopup="dialog" aria-expanded={chooserOpen} onClick={() => setChooserOpen(true)}>
        {file && <Cover row={sourceKindRef.current === "curated" && selectedPoolTrack ? selectedPoolTrack : {
          title: songTitle, artist: songArtist, own: true, file: sourceKindRef.current === "uploaded" ? file : undefined,
        }} size={32} eager/>}
        <span className="yy-song-copy"><strong>{songTitle}</strong>{songArtist && <span>{songArtist}</span>}</span>
      </button>
      {candidateUrl && <span className="yy-song-vote" role="group" aria-label="Vote on this song">
        <span className="yy-deck-fact">Vote</span>
        <Button weight="quiet" aria-label="Upvote this song" title={rateHint ?? "Upvote this song"} aria-pressed={myVote === "keep"} disabled={!canRate} onClick={() => rate("keep")}><ThumbsUp size={16} aria-hidden="true"/></Button>
        <Button weight="quiet" aria-label="Downvote this song" title={rateHint ?? "Downvote: you won't get this song again"} aria-pressed={myVote === "pass"} disabled={!canRate} onClick={() => rate("pass")}><ThumbsDown size={16} aria-hidden="true"/></Button>
      </span>}
      <span className="yy-deck-fact yy-deck-time">{clock(position)} / {clock(duration)}</span>
      <label className="yy-volume"><span className="sr-only">Volume</span><input type="range" min={0} max={1} step={0.01} value={volume} onChange={event => setVolume(Number(event.target.value))}/></label>
      <Button weight="quiet" aria-haspopup="dialog" onClick={() => setOptionsOpen(true)}><SlidersHorizontal size={16} aria-hidden="true"/>Options</Button>
      {passageLine && <span className="yy-deck-passage">{passageLine}</span>}
    </div>
    <p className="yy-deck-status" role={sourceError || levelMatchError ? "alert" : "status"} data-tone={sourceError || levelMatchError ? "danger" : undefined}>{statusLine}</p>

    <Sheet open={chooserOpen} onClose={closeChooser} title="Music" actions={<Button weight="primary" onClick={closeChooser}>Done</Button>}>
      {testMode==="open" && openMusicSource==="pool" && !fixedReferenceProtocol && <JukeboxButton allowFiles={false} selectedUrl={candidateUrl??undefined} onPick={row=>void chooseRandomSample("random",false,row.id)}/>}
      {(testMode==="bring" || testMode==="open" && openMusicSource==="own") && <JukeboxButton filesOnly selectedFile={file??undefined} action="Use local file" onPick={row=>{if(row.file)void chooseFile(row.file);}}/>}
      <Row label={songTitle} hint={songArtist || (file ? meta.audioFormat : undefined)}>
        {testMode === "open" && openMusicSource === "pool" && <Button onClick={() => void chooseRandomSample("random", true)}>Another song</Button>}
        {songActions}
      </Row>
      {personalOnly && sourceControls && <div className="yy-legacy personal-playback-source">{sourceControls}</div>}
      {!personalOnly && sourceControls}
      {testMode === "open" && <Row label="Music from">
        <Select aria-label="Playback music source" value={openMusicSource} onChange={event => changeOpenMusicSource(event.target.value as "pool" | "own")}>
          <option value="pool">The library</option><option value="own">My device</option>
        </Select>
      </Row>}
      {testMode === "open" && openMusicSource === "own" && samples.length > 0 && <Row label="Folder song">
        <Select aria-label="Choose song from your folder" value={sampleChoice} onChange={event => { setSampleChoice(event.target.value); void chooseRandomSample(event.target.value); }}>
          <option value="random">Random from folder</option>
          {samples.map((sample, index) => <option key={`${sample.name}-${index}`} value={String(index)}>{sample.name}</option>)}
        </Select>
      </Row>}
      {(testMode === "bring" || testMode === "open" && openMusicSource === "own") && <Row label="Song file" hint="Stays on this device">
        {testMode === "open" && <label className="yy-button yy-file">Folder<input type="file" multiple ref={node => { if (node) node.setAttribute("webkitdirectory", ""); }} onChange={event => void chooseFolder(event.target.files)}/></label>}
        <label className="yy-button yy-file">{file && sourceKindRef.current === "uploaded" ? "Change file" : "Choose file"}<input type="file" accept="audio/*,.mp3,.wav,.flac,.m4a,.aac,.acc,.ogg,.oga,.opus,.webm,.aif,.aiff,.alac,.wma,.caf,.mka,.mp4" onChange={event => void chooseFile(event.target.files?.[0] ?? null)}/></label>
      </Row>}
      {!personalOnly && testMode !== "bring" && sampleStatus && <p className="yy-note" role="status">{sampleStatus}</p>}
      <Row label="Rate this recording" hint={!candidateUrl ? (file ? "Match it to a library recording first" : "Library recordings only") : musicVoteMessage || (musicSaving ? "Saving…" : !musicVotesReady ? "Ratings unavailable" : !musicSignedIn ? "Sign in to rate" : musicChoices[candidateUrl] ? `Saved${adminTestOnly ? " · private test" : ""}` : candidateUrl && personalOnly ? poolRankText : "Optional")}>
        <Button aria-label="Upvote" aria-pressed={myVote === "keep"} disabled={!canRate} onClick={() => void voteForMusic("keep")}><ThumbsUp size={16} aria-hidden="true"/></Button>
        <Button aria-label="Downvote" aria-pressed={myVote === "pass"} disabled={!canRate} onClick={() => void voteForMusic("pass")}><ThumbsDown size={16} aria-hidden="true"/></Button>
        {candidateUrl && musicChoices[candidateUrl] && <Button weight="quiet" disabled={musicSaving} onClick={() => void voteForMusic(null)}>Undo</Button>}
      </Row>
      {file && sourceKindRef.current === "uploaded" && <Row label="Same as a library recording?">
        <Select aria-label="Match uploaded recording to a library recording" value={candidateUrl ?? ""} onChange={event => { setCandidateUrl(event.target.value || null); setMusicVoteMessage(""); }}>
          <option value="">Not matched</option>
          {musicCandidates.map(track => <option key={track.url} value={track.url}>{track.artist} · {musicDisplayTitle(track.title, track.url)}{track.versionLabel ? ` · ${track.versionLabel}` : ""}</option>)}
        </Select>
      </Row>}
      <details className="yy-more"><summary>Song and file details</summary>
        {meta.songTitle && <p>{musicDisplayTitle(meta.songTitle, candidateUrl)} · {meta.songArtist || "—"} · {meta.songAlbum || "—"} · {meta.recordingId || "no recording ID"}</p>}
        <p>{fileFacts}</p>
        <p>A file fingerprint identifies exact file bytes. Audio is never uploaded.</p>
      </details>
    </Sheet>

    <Sheet open={optionsOpen} onClose={() => setOptionsOpen(false)} title="Options" actions={<Button weight="primary" onClick={() => setOptionsOpen(false)}>Done</Button>}>
      {options}
      {!personalOnly && <Row label="Waveform zoom">
        <Button aria-label="Zoom out" disabled={waveformZoom === 1 || !zoomReady} onClick={() => setWaveformZoom(value => Math.max(1, value / 2))}>−</Button>
        <span>{waveformZoom}×</span>
        <Button aria-label="Zoom in" disabled={waveformZoom === maxZoom || !zoomReady} onClick={() => setWaveformZoom(value => Math.min(maxZoom, value * 2))}>+</Button>
      </Row>}
      {testMode === "open" && <Row label="Dynamics slider" hint="Compress or expand on the waveform">
        {Math.abs(dynamicRange) >= .0001 && <Button weight="quiet" onClick={() => updateDynamicRange(0)}>Reset</Button>}
        <Switch label="Dynamics slider" checked={dynamicSliderEnabled} disabled={!duration || dynamicRangeUnavailable} onChange={setDynamicSliderEnabled}/>
      </Row>}
      <Row label="Keys" hint="Space play · 1 A · 2 B · S switch · ← → seek"><ShortcutScopeSelect/></Row>
      {!personalOnly && testMode !== "blind" && <Row label="Share song details" hint={consent ? "On" : "Off"}><Button onClick={onDataSettings}>Data settings</Button></Row>}
      {testMode === "open" && <details className="yy-more"><summary>Audio stats</summary>
        {analysis ? <p>Loudness {analysis.integratedLufs.toFixed(1)} LUFS · peak {Number.isFinite(analysis.samplePeakDbfs) ? `${analysis.samplePeakDbfs.toFixed(1)} dBFS` : "—"} · crest {Number.isFinite(analysis.crestDb) ? `${analysis.crestDb.toFixed(1)} dB` : "—"} · stereo correlation {analysis.stereoCorrelation.toFixed(2)} · L/R balance {Number.isFinite(analysis.channelBalanceDb) ? `${analysis.channelBalanceDb.toFixed(1)} dB` : "—"}. Measured on the original file, before EQ.</p> : <p>Play a song to analyse it on this device.</p>}
        <div className="yy-live">{[0, 1].map(branch => <p key={branch} data-live-branch={branch}><strong>{branch ? "B" : "A"} after EQ</strong> · peak <b data-live="peak">—</b> · RMS <b data-live="rms">—</b> · crest <b data-live="crest">—</b></p>)}</div>
      </details>}
      <details className="yy-more"><summary>Where this goes</summary>
        {comparisonNotes}
        <p>{personalOnly ? "Personal results save on this device. Sharing and Sync follow your choices." : "Audio from your device stays in this browser. Song details are shared only if you turn that on."}</p>
      </details>
    </Sheet>
    {agreement.dialog}
  </section>;
});

export default ListenDeck;
