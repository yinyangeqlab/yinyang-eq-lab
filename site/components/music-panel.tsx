"use client";
import "./playback-deck.css";
import PassageTimeEditor from "./passage-time-editor";
import {scanMp3Source,sourceBitrateAt,type SourceEncoding} from "@/lib/source-encoding";
import sourceCatalog from "@/data/listening-source-details.json";
import {waveformRecordingId} from "@/lib/waveform-peaks";
import { useConsentPrompt } from "@/components/use-consent-prompt";
import { SHORTCUT_REGION, shortcutDecision } from "@/lib/playback-shortcuts";
import ShortcutScopeSelect from "./shortcut-scope-select";
import { adminMusicChoices, saveAdminMusicChoice } from "@/lib/admin-test-store";

import { attachMediaRecovery } from "@/lib/media-recovery";

import { FileMusic, FolderOpen, RotateCcw, Shuffle, Play, Square, MoveVertical, Volume2, VolumeX } from "lucide-react";
import { createPortal } from "react-dom";
import {musicDisplayTitle} from "@/lib/music-display";
import { type ReactNode, forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, useId } from "react";
import type { Point } from "@/lib/curves";
import { intervalStats, selectedPassageIntervals, selectedPassageProgress, type Interval } from "@/lib/listening";
import { fitAutoEqAsync } from "@/lib/autoeq-client";
import { midrangeEqTrim } from "@/lib/autoeq";
import { JOINT_FITTER, fitterLabel, type FitProvenance, type FitterSettings } from "@/lib/fitter-settings";
import { preparePassageLevelMatch } from "@/lib/blind-eq-audio";
import type { EqPreset } from "@/lib/blind-eq";
import { PASSAGE_LEVEL_MATCH_METHOD, type PassageLevelMatch } from "@/lib/listening-protocol";
import type { AutoEqFit } from "@/lib/autoeq-fit";
import { replaceEqStage, safeGain, watchAudioInterruptions, type EqStage } from "@/lib/eq-playback";
import { channelBalance } from "@/lib/channel-balance";
import type { HeadphoneMeasurement } from "@/lib/measurement";
import { analyzeTrack, type TrackAnalysis } from "@/lib/loudness";
import {stablePassageSelection,type StablePassageSelection} from "@/lib/stable-passage";
import TrackWaveform from "@/components/track-waveform";
import { shuffleComparisonPassage, rememberComparisonPassage, comparisonOrder, type PassageShuffleBook, type ComparisonPassage } from "@/lib/comparison-passage";
import { curatedWaveform } from "@/lib/curated-waveforms";
import { estimateWaveformSpread, previewDynamics } from "@/lib/dynamics-preview";
import { matchSongSuggestion, type SongSuggestion } from "@/lib/song-match";
import { musicCandidates } from "@/lib/music-catalog";
import { musicRotation, musicCommunityRank, playbackTarget, type MusicChoice, type MusicCounts } from "@/lib/music-preferences";
import { listeningPool as curatedMusic } from "@/lib/music-catalog";
import { readDisplayPreferences } from "@/lib/display-preferences";

export type MusicContext = { passageLevelMatch?: PassageLevelMatch; eqFits?: FitProvenance[]; songTitle: string; songArtist: string; songAlbum: string; recordingId: string; sha256: string | null; audioFormat: string | null; sampleRate: number | null; bitrate: number | null; duration: number | null; intervals: Interval[]; heardA: number; heardB: number; overlapSeconds: number; normalizationStatus: string; loudnessTarget: string };
export type MusicPanelHandle = { finish: () => (MusicContext & { consent: boolean }) | null; snapshot: () => (MusicContext & { consent: boolean }) | null; heard: () => [number, number]; reset: () => void; stop: () => void; pause: () => void; isPlaying: () => boolean; isHashing: () => boolean; listen: (side: 0 | 1) => Promise<boolean>; randomSong: () => Promise<boolean>; replay: () => Promise<boolean>; playPassage: () => Promise<boolean> };
type MusicVoteSnapshot = { byTrack?: MusicCounts; mine?: Record<string, MusicChoice>; signedIn?: boolean; testOnly?:boolean; error?: string };
type Target = { id: string; points: Point[] };

type SourceRate = SourceEncoding & {scanning?:boolean};
function catalogSource(track:{fileUrl?:string;sha256?:string}|undefined):SourceRate|null {
 const id=waveformRecordingId(track?.fileUrl??"");const entry=id?(sourceCatalog.recordings as Record<string,SourceEncoding>)[id]:undefined;
 return entry&&(!track?.sha256||entry.sourceSha256===track.sha256)?entry:null;
}
function sourceDetails(buffer: ArrayBuffer, format: string): SourceRate {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 36) return {};
  const ascii = (start: number, value: string) => [...value].every((char, i) => bytes[start + i] === char.charCodeAt(0));
  if (ascii(0, "RIFF") && ascii(8, "WAVE")) {
    let offset = 12;
    while (offset + 8 <= view.byteLength) {
      const id = view.getUint32(offset, false), size = view.getUint32(offset + 4, true);
      if (id === 0x666d7420 && offset + 24 <= view.byteLength) return { sampleRate: view.getUint32(offset + 12, true), bitrate: view.getUint32(offset + 16, true) * 8, basis: "byte-rate", format:"WAV", lossless:[1,3].includes(view.getUint16(offset+8,true)) };
      offset += 8 + size + size % 2;
    }
    return {};
  }
  if (ascii(0, "fLaC") && bytes.length >= 26 && (bytes[4] & 127) === 0) return { sampleRate: (bytes[18] << 12) | (bytes[19] << 4) | (bytes[20] >> 4),format:"FLAC",lossless:true,codec:"flac" };
  if (format !== "MP3" && !ascii(0,"ID3") && !(bytes[0]===255&&(bytes[1]&224)===224)) return {};
  let start = 0;
  if (ascii(0, "ID3") && bytes.length >= 10) start = 10 + ((bytes[6] & 127) << 21) + ((bytes[7] & 127) << 14) + ((bytes[8] & 127) << 7) + (bytes[9] & 127);
  for (let i = start; i < Math.min(bytes.length - 4, start + 4096); i++) {
    if (bytes[i] !== 255 || (bytes[i + 1] & 224) !== 224) continue;
    const version = (bytes[i + 1] >> 3) & 3, layer = (bytes[i + 1] >> 1) & 3;
    const rateIndex = (bytes[i + 2] >> 2) & 3, bitrateIndex = (bytes[i + 2] >> 4) & 15;
    if (version === 1 || layer !== 1 || rateIndex === 3 || bitrateIndex === 0 || bitrateIndex === 15) continue;
    const base = [44100, 48000, 32000][rateIndex];
    const kbps=(version===3 ? [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320] : [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[bitrateIndex];
    const sampleRate = version === 3 ? base : version === 2 ? base / 2 : base / 4;
    const result: SourceRate = { sampleRate, bitrate: kbps * 1000, basis: "frame",format:"MP3" };
    // Xing/Info follows Layer III side information; its frame bitrate is not the song average.
    // LAME's method byte distinguishes ABR from other variable-rate encoding.
    const frameEnd = Math.min(bytes.length, i + Math.floor((version === 3 ? 144 : 72) * kbps * 1000 / sampleRate) + ((bytes[i + 2] >> 1) & 1));
    const mono = (bytes[i + 3] >> 6) === 3;
    const tag = i + 4 + (version === 3 ? (mono ? 17 : 32) : (mono ? 9 : 17));
    if (tag + 8 <= frameEnd && (ascii(tag, "Xing") || ascii(tag, "Info"))) {
      result.mode = ascii(tag, "Info") ? "CBR" : "VBR";
      const flags = view.getUint32(tag + 4, false);
      let cursor = tag + 8, frames = 0, size = 0;
      if (flags & 1) { if (cursor + 4 > frameEnd) return result; frames = view.getUint32(cursor, false); cursor += 4; }
      if (flags & 2) { if (cursor + 4 > frameEnd) return result; size = view.getUint32(cursor, false); cursor += 4; }
      if (frames && size) { result.bitrate = Math.round(size * 8 * sampleRate / (frames * (version === 3 ? 1152 : 576))); result.basis = "average"; }
      if (flags & 4) cursor += 100;
      if (flags & 8) cursor += 4;
      if (cursor + 10 <= frameEnd && ascii(cursor, "LAME")) {
        const method = bytes[cursor + 9] & 15;
        if (method === 1) result.mode = "CBR";
        else if (method === 2) result.mode = "ABR";
        else if ([3, 4, 5, 6].includes(method)) result.mode = "VBR";
      }
    } else if (i + 54 <= frameEnd && ascii(i + 36, "VBRI")) {
      result.mode = "VBR";
      const size = view.getUint32(i + 46, false), frames = view.getUint32(i + 50, false);
      if (size && frames) { result.bitrate = Math.round(size * 8 * sampleRate / (frames * (version === 3 ? 1152 : 576))); result.basis = "average"; }
    }
    return result;
  }
  return {};
}

function sourceBitrateLabel(details: SourceRate, fallback: number | null, file: File | null, duration: number, curated: boolean, position=0): string {
  if(details.scanning)return "Reading MP3 details…";
  const format=(details.format||file?.name?.split(".").pop()||"").toUpperCase();
  const fileAverage=file&&file.size>0&&duration>0?file.size*8/duration:null;
  const average=details.basis==="average"?details.bitrate:fileAverage;
  const rate=details.basis==="byte-rate"?details.bitrate:average??(details.basis!=="frame"?details.bitrate??fallback:null);
  if(!rate)return details.scanning?"Reading MP3 details…":format?`${format} audio`:"Audio details";
  const number=`${Math.round(rate/1000)} kb/s`;
  const mode=details.mode?`${details.mode} (${details.mode==="CBR"?"constant":details.mode==="ABR"?"average-rate encoding":"variable"})`:"";
  const current=sourceBitrateAt(details,position);
  if(current)return `${Math.round(current/1000)} kb/s now · ${number} average · ${mode}`;
  if(details.basis==="byte-rate")return `${number} · ${details.lossless===false?"WAV audio":"Uncompressed audio"}`;
  if(details.lossless)return `${number} average · Lossless`;
  if(mode)return `${number}${average?" average":""} · ${mode}`;
  if(average)return `${number} average${format==="AAC"?" · AAC audio":""}`;
  return `${number}${curated?" · Library audio":""}`;
}

// Ranked pool selections use bounded local PCM decoding. Other pool playback can stream longer tracks.
const MAX_MATCHED_POOL_TRACK_SECONDS = 180;
const REFERENCE_FITTER = { method: "peqdb", bands: 10 } as const;

const MusicPanel = forwardRef<MusicPanelHandle, { fixedReferenceProtocol?: boolean; levelMatchPassage?: boolean; freeListening?: boolean; fitterSettings?: FitterSettings; passageHistory?: PassageShuffleBook; beforePlayback?:()=>boolean; sourceControls?: ReactNode; compareControls?: ReactNode; choiceControls?: ReactNode; comparisonNotes?: ReactNode; songActions?: ReactNode; musicChooserOpen?:boolean; onMusicChooserOpenChange?:(open:boolean)=>void; pair: [string, string] | null; testMode: "blind" | "bring" | "open"; loudnessTarget: "-14" | "-16" | "-18" | "off"; targets: Target[]; suggestions: SongSuggestion[]; personalOnly?: boolean; excludedRecordingIds?: string[]; includedRecordingIds?: string[]; measurement?: HeadphoneMeasurement; consent: boolean; onDataSettings?: () => void; onPassagePlay?: () => void; passageControlsHostId?: string; comparisonComplete?: boolean; onConsentChange?: (enabled: boolean) => void; onSideChange: (side: 0 | 1) => void; onHeard: (seconds: [number, number]) => void; onPlaybackChange?: (playing: boolean) => void; onSourceReadyChange?: (ready: boolean) => void; onListenShortcut?: (side: 0 | 1) => unknown; retainedFile?: File | null; onFileChosen?: (file: File | null) => void }>(function MusicPanel({ fixedReferenceProtocol = false, levelMatchPassage = false, freeListening = false, fitterSettings, passageHistory, beforePlayback, sourceControls, compareControls, choiceControls, comparisonNotes, songActions, musicChooserOpen, onMusicChooserOpenChange, pair, testMode, loudnessTarget, targets, suggestions, personalOnly = false, excludedRecordingIds = [], includedRecordingIds, measurement, consent, onDataSettings, onPassagePlay, passageControlsHostId, comparisonComplete = false, onSideChange, onHeard, onPlaybackChange, onSourceReadyChange, onListenShortcut, retainedFile = null, onFileChosen }, ref) {
  const [passageHost, setPassageHost] = useState<HTMLElement | null>(null);
  useEffect(() => { setPassageHost(passageControlsHostId ? document.getElementById(passageControlsHostId) : null); }, [passageControlsHostId]);
  const fitter: FitterSettings = fixedReferenceProtocol ? REFERENCE_FITTER : fitterSettings ?? JOINT_FITTER;
  const audioRef = useRef<HTMLAudioElement>(null);
  const [localChooserOpen,setLocalChooserOpen]=useState(false);
  const chooserOpen=musicChooserOpen??localChooserOpen;
  function setChooserOpen(next:boolean|((previous:boolean)=>boolean)){const value=typeof next==="function"?next(chooserOpen):next;setLocalChooserOpen(value);onMusicChooserOpenChange?.(value);}
  const chooserButton=useRef<HTMLButtonElement>(null);
  const volumeButton=useRef<HTMLButtonElement>(null);
  const chooserId=useId();
  function closeChooser(){setChooserOpen(false);chooserButton.current?.focus();}
  const mediaRecovery = useRef<ReturnType<typeof attachMediaRecovery> | null>(null);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const recovery = attachMediaRecovery(audio, {
      onRecovering: () => { setSourceError(""); },
      onRecovered: () => { setSourceError(""); },
      onFailure: () => { setSourceError("The audio connection was interrupted. Press Play to try again."); },
    });
    mediaRecovery.current = recovery;
    return () => { recovery.dispose(); mediaRecovery.current = null; };
  }, []);

  const engine = useRef<{ context: AudioContext; sourceAnalyser: AnalyserNode; dynamics: AudioWorkletNode | null; stages: EqStage[]; eqInput: AudioNode; fitKey?: string; fitPromise?: Promise<AutoEqFit[]>; fitAbort?: AbortController; fits?: AutoEqFit[]; fitReady?: boolean; fitReadyAt?: number; stopInterruptions?: () => void; balanceConvolvers: ConvolverNode[]; balanceKey?: HeadphoneMeasurement; balanceCustomAllowed?: boolean; balanceBoostDb: number; sideTrims: GainNode[]; decodedSource?: { file: File; decoded: Promise<AudioBuffer> }; analysers: AnalyserNode[]; gates: GainNode[]; preamp: GainNode; transitionGain: GainNode; volumeGain: GainNode } | null>(null);
  const dynamicRangeRef = useRef(0);
  const waveFrame = useRef<number | null>(null);
  const waveLevels = useRef([new Float32Array(72),new Float32Array(72)]);
  const wavePaintAt = useRef<number | null>(null);
  const liveReadAt = useRef(0);
  const urlRef = useRef<string | null>(null);
  const hashSerialRef = useRef(0);
  const sourceSerialRef = useRef(0);
  const playbackRequestRef = useRef(0);
  const curatedFetchRef = useRef(0);
  const folderSerialRef = useRef(0);
  const curatedIndexRef = useRef(-1);
  const curatedQueueRef = useRef<number[]>([]);
  const [adminTestOnly,setAdminTestOnly]=useState(false);
  const [musicCounts, setMusicCounts] = useState<MusicCounts>({});
  const [musicChoices, setMusicChoices] = useState<Record<string, MusicChoice>>({});
  const [musicVotesReady, setMusicVotesReady] = useState(false);
  const agreement = useConsentPrompt("Listening needs no agreement. Rating a song is saved with your account choices, so we ask once, here.");
  const [musicSignedIn, setMusicSignedIn] = useState(false);
  const [musicSaving, setMusicSaving] = useState(false);
  const [musicVoteMessage, setMusicVoteMessage] = useState("");
  const [candidateUrl, setCandidateUrl] = useState<string | null>(null);
  const selectedPoolTrack = curatedMusic.find(track => track.url === candidateUrl);
  const requestedLoudness = testMode === "open" || personalOnly ? loudnessTarget : "-16";
  const sharedPlaybackTarget = requestedLoudness === "off" ? null : playbackTarget(selectedPoolTrack ? curatedMusic.filter(track => (track.songFamily || track.url) === (selectedPoolTrack.songFamily || selectedPoolTrack.url)) : [], Number(requestedLoudness));
  const includedRecordingIdsRef = useRef(includedRecordingIds);
  includedRecordingIdsRef.current = includedRecordingIds;
  const excludedRecordingIdsRef = useRef(excludedRecordingIds);
  excludedRecordingIdsRef.current = excludedRecordingIds;
  const onFileChosenRef = useRef(onFileChosen);
  onFileChosenRef.current = onFileChosen;
  const candidateUrlRef = useRef(candidateUrl);
  candidateUrlRef.current = candidateUrl;
  const musicVoteRequest = useRef(0);
  async function refreshMusicVotes() {
    const request = ++musicVoteRequest.current;
    const response = await fetch("/api/music-votes", { cache: "no-store" });
    const result = await response.json() as MusicVoteSnapshot;
    if (request !== musicVoteRequest.current) return;
    if (!response.ok) throw new Error(result.error || "Could not load music choices.");
    setMusicCounts(result.byTrack ?? {});
    setAdminTestOnly(result.testOnly===true);
    setMusicChoices(result.testOnly?adminMusicChoices():result.mine ?? {});
    setMusicSignedIn(Boolean(result.signedIn));
    setMusicVotesReady(true);
    setMusicVoteMessage("");
  }
  useEffect(() => {
    // Read community standings in every mode; never feed ratings into the sampler.
    const refresh = () => { void refreshMusicVotes().catch(() => { setMusicVotesReady(false); setMusicVoteMessage("Music votes unavailable."); }); };
    const refreshVisible = () => { if (document.visibilityState === "visible") refresh(); };
    refresh();
    const timer = window.setInterval(refreshVisible, 60_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("yinyang-data-changed", refresh);
    const requests = musicVoteRequest;
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("yinyang-data-changed", refresh); requests.current++; };
  }, [candidateUrl]);
  const poolCommunityRank = useMemo(() => candidateUrl ? musicCommunityRank(musicCandidates, musicCounts, candidateUrl) : null, [candidateUrl, musicCounts]);
  const poolRankText = !musicVotesReady ? musicVoteMessage === "Music votes unavailable." ? "Community rank unavailable" : "Loading community rank…" : poolCommunityRank ? `Community rank #${poolCommunityRank.position} of ${poolCommunityRank.total} rated` : "Not ranked yet · no community votes";
  async function voteForMusic(choice: MusicChoice | null) {
    if (!candidateUrl || musicSaving) return;
    if (!adminTestOnly) {
      // Already agreed: proceed now. Otherwise the box opens and the rating is retried once the person agrees.
      let proceed = false, immediate = true;
      await agreement.ask(() => { if (immediate) proceed = true; else void voteForMusic(choice); });
      immediate = false;
      if (!proceed) return;
    }
    if(adminTestOnly){try{setMusicChoices(saveAdminMusicChoice(candidateUrl,choice));setMusicVoteMessage("Private test rating saved locally · community rank unchanged.");}catch(error){setMusicVoteMessage(error instanceof Error?error.message:"Local test could not be saved.");}return;}
    const votingUrl = candidateUrl;
    musicVoteRequest.current++;
    setMusicSaving(true);
    setMusicVoteMessage("");
    try {
      const response = await fetch("/api/music-votes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trackUrl: candidateUrl, choice }), cache: "no-store" });
      const result = await response.json() as MusicVoteSnapshot;
      if (!response.ok) throw new Error(result.error || "Could not save music choice. Try again.");
      musicVoteRequest.current++;
      setMusicCounts(result.byTrack ?? {});
      setMusicVotesReady(true);
      setMusicChoices(result.mine ?? {});
      // Ratings never alter the current random cycle or future selection odds.

      if (candidateUrlRef.current === votingUrl) setMusicVoteMessage(choice ? "Music choice saved." : "Music choice cleared.");
    } catch (error) { if (candidateUrlRef.current === votingUrl) setMusicVoteMessage(error instanceof Error ? error.message : "Could not save music choice. Try again."); }
    finally { setMusicSaving(false); }
  }
  const measuredLufsRef = useRef<number | null>(null);
  const samplesRef = useRef<File[]>([]);
  const sampleIndexRef = useRef(-1);
  const intervalsRef = useRef<Interval[]>([]);
  const activeRef = useRef<{ side: 0 | 1; start: number; rate: number } | null>(null);
  const sideRef = useRef<0 | 1>(0);
  const heardRef = useRef<[number, number]>([0, 0]);
  const onHeardRef = useRef(onHeard);
  onHeardRef.current = onHeard;
  const testModeRef = useRef(testMode);
  testModeRef.current = testMode;
  const [file, setFile] = useState<File | null>(null);
  const sourceKindRef = useRef<"curated" | "uploaded" | null>(null);
  const [samples, setSamples] = useState<File[]>([]);
  const [sampleChoice, setSampleChoice] = useState("random");
  const [openMusicSource,setOpenMusicSource]=useState<"pool"|"own">("pool");
  const openMusicSourceRef=useRef(openMusicSource);
  openMusicSourceRef.current=openMusicSource;
  const [sampleStatus, setSampleStatus] = useState(`${curatedMusic.length} recordings · random Listening Pool`);
  const [sourceError, setSourceError] = useState("");
  const [fitNotice, setFitNotice] = useState("");
  // A Play press made while the headphone EQ or the passage level match is still
  // preparing. Playback starts by itself when preparation finishes.
  const queuedPlayRef = useRef<{ source: number } | null>(null);
  const [playQueued, setPlayQueued] = useState(false);
  const [fitPreparation, setFitPreparation] = useState<{ key: string; status: "ready" | "error" } | null>(null);
  const [audioReady, setAudioReady] = useState(false);
  const [loudnessStatus, setLoudnessStatus] = useState("Choose a track to measure loudness.");
  const [analysis, setAnalysis] = useState<TrackAnalysis | null>(null);
  const [curatedPreview, setCuratedPreview] = useState<Pick<TrackAnalysis, "waveform"> | null>(null);
  const [bitrateDetails, setBitrateDetails] = useState<SourceRate>({});
  const [meta, setMeta] = useState<Omit<MusicContext, "intervals" | "heardA" | "heardB" | "overlapSeconds" | "normalizationStatus" | "loudnessTarget" | "eqFits">>({ songTitle: "", songArtist: "", songAlbum: "", recordingId: "", sha256: null, audioFormat: null, sampleRate: null, bitrate: null, duration: null });
  const [hashing, setHashing] = useState(false);
  const [side, setSide] = useState<0 | 1>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const lastPlaybackPosition=useRef(0);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  useEffect(() => { onSourceReadyChange?.(!!file && duration > 0); }, [file, duration, onSourceReadyChange]);
  const [volume, setVolume] = useState(1);
  const [volumeOpen, setVolumeOpen] = useState(false);
  useEffect(() => { const current = engine.current; if (current) current.volumeGain.gain.setTargetAtTime(volume, current.context.currentTime, .01); }, [volume]);
  const [waveformFocus,setWaveformFocus]=useState<number|null>(null);
  const [waveformZoom, setWaveformZoom] = useState(1);
  const [dynamicRange, setDynamicRange] = useState(0);
  const [dynamicSliderEnabled, setDynamicSliderEnabled] = useState(false);
  const [dynamicReduction, setDynamicReduction] = useState<number | null>(null);
  const [dynamicOutputGain, setDynamicOutputGain] = useState<number | null>(null);
  const [dynamicRangeUnavailable, setDynamicRangeUnavailable] = useState(false);
  const dynamicsAdjusted = Math.abs(dynamicRange) >= .0001 && !dynamicRangeUnavailable;
  const dynamicsExpanding = dynamicRange > 0;
  const spreadChange = useMemo(() => {
    if (!dynamicsAdjusted || !analysis || !duration) return 0;
    return estimateWaveformSpread(previewDynamics(analysis.waveform, dynamicRange, duration)) - estimateWaveformSpread(analysis.waveform);
  }, [analysis, duration, dynamicRange, dynamicsAdjusted]);
  const displayedLoudness = levelMatchPassage ? "The selected passage is level-matched after EQ." : analysis ? `${selectedPoolTrack && sourceKindRef.current === "curated" ? `${selectedPoolTrack.integrated_lufs.toFixed(1)} LUFS measured` : `Estimated ${analysis.integratedLufs.toFixed(1)} LUFS`} · ${requestedLoudness === "off" ? "normalization off" : `matching to ${sharedPlaybackTarget?.toFixed(1)} LUFS`}` : loudnessStatus;
  const clock = (seconds: number) => Number.isFinite(seconds) ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}` : "0:00";
  const pairTargets = useMemo(() => pair?.map(id => targets.find(t => t.id === id)), [pair, targets]);
  const raw = useMemo<Point[]>(() => measurement?.points ?? [[20, 0], [20000, 0]], [measurement?.points]);
  const fitInputs = useMemo(() => pairTargets?.[0] && pairTargets[1]
    ? JSON.stringify([raw, pairTargets.map(target => target!.points), fitter, measurement?.type, fixedReferenceProtocol])
    : null, [raw, pairTargets, fitter, measurement?.type, fixedReferenceProtocol]);
  const fitStatus = fitPreparation?.key === fitInputs ? fitPreparation.status : null;
  const [loopSection, setLoopSection] = useState(false);
  const [passageOverride, setPassageOverride] = useState<ComparisonPassage | null>(null);
  const ownPassageHistory=useRef<PassageShuffleBook>(new Map());
  const passageBook=passageHistory??ownPassageHistory.current;
  // Local visit only: no file identity or passage history is transmitted or persisted.
  const passageTrackKey=duration&&file?(sourceKindRef.current==="curated"&&candidateUrlRef.current?`pool:${candidateUrlRef.current}`:`file:${file.name}:${file.size}:${file.lastModified}`):"";
  const [automaticSelection,setAutomaticSelection]=useState<StablePassageSelection|null>(null);
  // Select once for a new external recording; later analysis preserves the same selection.
  useEffect(()=>{setAutomaticSelection(current=>stablePassageSelection(current,passageTrackKey,duration,(curatedPreview??analysis)?.waveform,passageBook.get(passageTrackKey)??[]));},[duration,curatedPreview,analysis,passageTrackKey,passageBook]);
  const automaticPassage=automaticSelection?.track===passageTrackKey?automaticSelection:null;
  const passage=passageOverride??automaticPassage?.passage??null;
  const passageRef = useRef(passage);
  passageRef.current = passage;
  const [levelMatch, setLevelMatch] = useState<{ file: File; fits: AutoEqFit[]; measurement?: HeadphoneMeasurement; evidence: PassageLevelMatch } | null>(null);
  const [levelMatchError, setLevelMatchError] = useState("");
  const matchingEvidence = levelMatchPassage && levelMatch && levelMatch.file === file && levelMatch.fits === engine.current?.fits &&
    levelMatch.measurement === measurement && levelMatch.evidence.start === passage?.start && levelMatch.evidence.end === passage?.end
    ? levelMatch.evidence : undefined;
  const passageReady = fitStatus === "ready" && audioReady && (!levelMatchPassage || !!matchingEvidence);
  const matchedPlayback = useRef({ enabled: levelMatchPassage, match: matchingEvidence, volume });
  matchedPlayback.current = { enabled: levelMatchPassage, match: matchingEvidence, volume };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- The sampler reads current interval/passage refs; callback identity must not restart its lifetime.
  useEffect(() => { onHeardRef.current(heardNow()); }, [passage?.start, passage?.end]);
  const [shuffleStatus,setShuffleStatus]=useState("");
  useEffect(()=>{
    if(!passageTrackKey||!passage)return;
    passageBook.set(passageTrackKey,passageOverride?rememberComparisonPassage(passageBook.get(passageTrackKey)??[],passage,duration):automaticPassage?.history??[]);
  },[passageTrackKey,passage,passageOverride,automaticPassage,passageBook,duration]);
  function shufflePassage(){
    if(!passage||!passageTrackKey)return;
    const history=rememberComparisonPassage(passageBook.get(passageTrackKey)??[],passage,duration);
    const next=shuffleComparisonPassage(duration,(curatedPreview??analysis)?.waveform,history,personalOnly?passage.end-passage.start:5,Math.random,passage);
    if(!next)return;
    passageBook.set(passageTrackKey,next.history);setPassageDone(false);setPassageOverride(next.passage);
    setShuffleStatus(next.restarted?"All sections selected. Starting a new shuffled cycle.":next.partialOverlap?"Covering remaining new audio; short gaps need some overlap to keep the segment length.":"New section selected · active audio favored.");
    if(personalOnly)setWaveformFocus((next.passage.start+next.passage.end)/2);
  }
  useEffect(()=>{setShuffleStatus("");},[passageTrackKey]);
  const passageRunRef = useRef<{ order: [0 | 1, 0 | 1]; step: number; range: ComparisonPassage; transitioning: boolean; pendingStart: boolean } | null>(null);
  const [passageRun, setPassageRun] = useState<{ step: number } | null>(null);
  const [passageDone, setPassageDone] = useState(false);
  const passageTickRef = useRef<() => void>(() => {});
  function cancelPassage() { playbackRequestRef.current++; passageRunRef.current = null; setPassageRun(null); }
  async function playContinuous(resume: () => Promise<void>, play: () => Promise<void>) {
    const audio = audioRef.current;
    if (!audio) return false;
    const request = ++playbackRequestRef.current, source = sourceSerialRef.current;
    const current = () => audioRef.current === audio && sourceSerialRef.current === source && playbackRequestRef.current === request;
    try {
      // Keep both calls in the user gesture; awaiting resume before play loses
      // playback permission in some browsers.
      await Promise.all([resume(), play()]);
      if (!current()) return false;
      setSourceError("");
      return true;
    } catch (error) {
      // pause()/load() deliberately interrupt pending play requests.
      if (current() && !(error && typeof error === "object" && "name" in error && error.name === "AbortError")) setSourceError("Playback could not start. Check the selected track and browser audio permissions.");
      return false;
    }
  }
  function markPlaybackStopped() { setIsPlaying(false); onPlaybackChange?.(false); }
  async function playPassageSide(run: NonNullable<typeof passageRunRef.current>) {
    const audio = audioRef.current;
    if (!audio || passageRunRef.current !== run) return;
    run.transitioning = true;
    closeInterval(); audio.pause(); selectSide(run.order[run.step]);
    run.pendingStart = true; audio.currentTime = run.range.start; setPosition(run.range.start); setPassageRun({ step: run.step });
    try {
      // Both must start in the tap; Safari can require a gesture for media play.
      await Promise.all([engine.current!.context.resume(), audio.play()]);
      if (passageRunRef.current === run) { run.transitioning = false; setSourceError(""); }
    } catch { if (passageRunRef.current === run) { cancelPassage(); audio.pause(); setSourceError("Passage playback stopped. Press Play both segments to try again."); } }
  }
  async function completePassageSide() {
    const run = passageRunRef.current;
    if (!run || run.transitioning) return;
    run.transitioning = true; closeInterval(run.range.end); audioRef.current?.pause();
    heardRef.current = heardNow(); onHeardRef.current(heardRef.current);
    if (run.step === 0) { run.step = 1; await playPassageSide(run); }
    else { cancelPassage(); setPassageDone(true); }
  }
  function checkPassageEnd() {
    const audio = audioRef.current, run = passageRunRef.current;
    // Media time, not a wall-clock timeout: buffering never earns progress.
    if (!audio || audio.paused || audio.seeking) return;
    if (run && !run.transitioning && audio.currentTime >= run.range.end) void completePassageSide();
    else if (!run && levelMatchPassage && passage && audio.currentTime >= passage.end) {
      closeInterval(passage.end);
      audio.pause();
    }
  }
  passageTickRef.current = checkPassageEnd;
  useEffect(() => { const timer = window.setInterval(() => passageTickRef.current(), 40); return () => { window.clearInterval(timer); passageRunRef.current = null; }; }, []);
  async function playPassage() {
    if(beforePlayback&&!beforePlayback())return false;
    if (!audioRef.current || !file || !passage || !pair || !measurement || comparisonComplete || !passageReady) return false;
    cancelPassage(); setPassageDone(false); setPassageOverride(passage);
    try { setupEngine(); if (!preparePlaybackFit()) return false; } catch { setSourceError("Could not initialize audio playback."); return false; }
    const run = { order: comparisonOrder(), step: 0, range: passage, transitioning: true, pendingStart: true };
    passageRunRef.current = run; await playPassageSide(run);
    return passageRunRef.current === run;
  }


  function updateDynamicRange(value: number) {
    const amount = Math.max(-1, Math.min(1, value));
    dynamicRangeRef.current = amount;
    setDynamicRange(amount);
    setDynamicReduction(null);
    setDynamicOutputGain(null);
    engine.current?.dynamics?.port.postMessage({ amount });
  }

  useEffect(() => {
    if (testMode !== "open") { setDynamicSliderEnabled(false); updateDynamicRange(0); }
  }, [testMode]);

  function closeInterval(endOverride?:number) {
    const current = activeRef.current, end = endOverride ?? audioRef.current?.currentTime;
    if (current && end !== undefined && Number.isFinite(end) && end > current.start + .05) intervalsRef.current.push({ ...current, end });
    activeRef.current = null;
    heardRef.current = heardNow(); onHeardRef.current(heardRef.current);
  }
  function startInterval() {
    const matched = matchedPlayback.current;
    const run = passageRunRef.current;
    if (matched.enabled && (!matched.match || matched.volume <= 0 || document.visibilityState !== "visible")) {
      if (run) run.pendingStart = false;
      return;
    }
    if (freeListening && (volume <= 0 || document.visibilityState !== "visible")) return;
    const audio = audioRef.current;
    if (!audio || audio.paused || audio.seeking || activeRef.current || !Number.isFinite(audio.currentTime) || engine.current?.context.state !== "running" || engine.current?.fitReady === false || (engine.current?.fitReadyAt ?? 0) > (engine.current?.context.currentTime ?? 0)) return;
    lastPlaybackPosition.current=audio.currentTime;
    const start = run?.pendingStart ? run.range.start : audio.currentTime;
    if (run) run.pendingStart = false;
    activeRef.current = { side: sideRef.current, start, rate: audio.playbackRate };
  }
  useEffect(() => {
    if (!freeListening && !levelMatchPassage) return;
    function syncAudiblePlayback() {
      if (volume <= 0 || document.visibilityState !== "visible") closeInterval();
      else startInterval();
    }
    syncAudiblePlayback();
    document.addEventListener("visibilitychange", syncAudiblePlayback);
    return () => document.removeEventListener("visibilitychange", syncAudiblePlayback);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Interval functions read the current playback refs.
  }, [freeListening, levelMatchPassage, volume]);
  function heardNow(): [number, number] {
    return selectedPassageProgress(snapshotIntervals());
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- The sampler reads current interval/passage refs; callback identity must not restart its lifetime.
  useEffect(() => { const timer = window.setInterval(() => { if (activeRef.current) onHeardRef.current(heardNow()); }, 250); return () => clearInterval(timer); }, []);
  useEffect(() => { const resumeVisibleAudio = () => { if (document.visibilityState === "visible" && audioRef.current && !audioRef.current.paused) void engine.current?.context.resume(); }; document.addEventListener("visibilitychange", resumeVisibleAudio); return () => document.removeEventListener("visibilitychange", resumeVisibleAudio); }, []);
  const listenShortcut = useRef<(side: 0 | 1) => unknown>(() => false);
  listenShortcut.current = onListenShortcut ?? listenToSide;
  useEffect(() => {
    const toggleWithSpace = (event: KeyboardEvent) => {
      event.preventDefault(); event.stopPropagation();
      audioRef.current?.closest(".music-panel")?.querySelector<HTMLButtonElement>(".deck-play")?.click();
    };
    // "Player area only" listens for the last place the person pointed at or focused.
    let regionActive = false, pointerInput = false, pointerFocused: EventTarget | null = null;
    const trackRegion = (event: Event) => {
      regionActive = event.target instanceof Element && !!event.target.closest(SHORTCUT_REGION);
      if (event.type === "pointerdown") { pointerInput = true; pointerFocused = null; }
      else if (event.type === "focusin") pointerFocused = pointerInput ? event.target : null;
    };
    const handlePlaybackShortcut = (event: KeyboardEvent) => {
      if (event.key === "Tab") { pointerInput = false; pointerFocused = null; return; }
      if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      const panel = audioRef.current?.closest<HTMLElement>(".music-panel");
      if (!panel || panel.closest("[inert], [hidden]")) return;
      const preferences = readDisplayPreferences();
      const target = event.target instanceof Element ? event.target : null;
      const decision = shortcutDecision(target, { code: event.code, key: event.key, shiftKey: event.shiftKey }, { scope: preferences.shortcutScope, singleKey: preferences.singleKeyShortcuts, modalOpen: !!document.querySelector('[role="dialog"][aria-modal="true"]'), regionActive: regionActive || (!!target && !!target.closest(SHORTCUT_REGION)), mouseFocused: pointerInput && !!target && target === pointerFocused });
      if (!decision.run) return;
      if (decision.blurTarget && target instanceof HTMLElement) target.blur();
      const key = event.key.toLowerCase();
      const side = key === "a" || key === "1" ? 0 : key === "b" || key === "2" ? 1 : key === "s" && !event.shiftKey ? (sideRef.current === 0 ? 1 : 0) : null;
      const seek = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (event.code === "Space" && !event.shiftKey) { toggleWithSpace(event); return; }
      if (side === null && !seek) return;
      event.preventDefault(); event.stopPropagation();
      if (seek) {
        const audio = audioRef.current; if (!audio || !Number.isFinite(audio.duration)) return;
        cancelPassage(); closeInterval();
        const seconds = Math.max(0, Math.min(audio.duration, audio.currentTime + seek * (event.shiftKey ? 1 : .25)));
        audio.currentTime = seconds; setPosition(seconds); if (personalOnly) setWaveformFocus(seconds);
      } else if (side !== null) void listenShortcut.current(side);
    };
    document.addEventListener("pointerdown", trackRegion, true);
    document.addEventListener("focusin", trackRegion, true);
    window.addEventListener("keydown", handlePlaybackShortcut, true);
    return () => { window.removeEventListener("keydown", handlePlaybackShortcut, true); document.removeEventListener("pointerdown", trackRegion, true); document.removeEventListener("focusin", trackRegion, true); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- The interval closer reads current refs; shortcut subscriptions follow personalOnly rather than render callback identity.
  }, [personalOnly]);
  function snapshotIntervals(fullTrack = false) {
    const audio=audioRef.current;
    const rows=[...intervalsRef.current], active=activeRef.current, end=audio?.seeking ? lastPlaybackPosition.current : audio?.currentTime;
    if(active && end!==undefined && Number.isFinite(end) && end>active.start) rows.push({...active,end});
    return fullTrack && !levelMatchPassage ? rows : selectedPassageIntervals(rows, passageRef.current);
  }
  async function replayPassage() {
    if(beforePlayback&&!beforePlayback())return false;
    cancelPassage();
    const audio=audioRef.current;if(!audio||!file)return false;
    const other=intervalsRef.current.find(row=>row.side!==sideRef.current);
    const start=levelMatchPassage && passage ? passage.start : other?.start ?? intervalsRef.current[0]?.start ?? activeRef.current?.start ?? 0;
    closeInterval();audio.currentTime=start;
    try{setupEngine(); if (!preparePlaybackFit()) { queuePlayback(); return false; } await audio.play();return true;}catch{return false;}
  }
  function resetHeard() { cancelPassage(); setPassageDone(false); closeInterval(); intervalsRef.current = []; heardRef.current = [0, 0]; onHeardRef.current([0, 0]); startInterval(); }
  async function listenToSide(next: 0 | 1, reminderChecked = false) {
    if(!reminderChecked&&beforePlayback&&!beforePlayback())return false;
    cancelPassage();
    if (!audioRef.current) return false;
    if (!file) {
      if (testModeRef.current === "bring" || testModeRef.current === "open" && openMusicSourceRef.current === "own") { setChooserOpen(true);setSourceError("Choose a stereo song or folder from your device first."); return false; }
      selectSide(next);
      return chooseRandomSample("random", true);
    }
    selectSide(next);
    try { setupEngine(); if (!preparePlaybackFit()) { queuePlayback(); return false; } } catch { setSourceError("Could not initialize audio playback."); return false; }
    const audio = audioRef.current;
    return playContinuous(() => engine.current!.context.resume(), () => audio.play());

  }
  function fitMetadata() {
    const current = engine.current;
    if (!current?.fitReady || !pairTargets?.[0] || !pairTargets[1]) return [];
    const key = JSON.stringify([fitInputs, current.context.sampleRate]);
    if (current.fitKey !== key) return [];
    return current.fits?.map(fit => ({ method: fit.method, bands: fit.bands ?? fit.filters.length, filterCount: fit.filters.length, rms: fit.rms, preamp: fit.preamp, engine: fit.engine, engineVersion: fit.engineVersion, sampleRate: fit.sampleRate })) ?? [];
  }
  useImperativeHandle(ref, () => ({ replay: replayPassage, isHashing: () => hashing, heard: heardNow, reset: resetHeard, stop: () => { clearQueuedPlay(); cancelPassage(); audioRef.current?.pause(); }, pause: () => { clearQueuedPlay(); cancelPassage(); audioRef.current?.pause(); }, playPassage, isPlaying: () => !!audioRef.current && !audioRef.current.paused, randomSong: async () => { setSampleChoice("random"); return chooseRandomSample("random", true); }, listen: async next => {if(beforePlayback&&!beforePlayback())return false; return listenToSide(next, true);}, snapshot: () => ({ ...meta, eqFits: fitMetadata(), passageLevelMatch: matchingEvidence, normalizationStatus:levelMatchPassage ? (matchingEvidence ? "per-side-passage-lufs" : "pending") : loudnessStatus,loudnessTarget:requestedLoudness,intervals: snapshotIntervals(freeListening), ...intervalStats(snapshotIntervals(freeListening)), consent: sourceKindRef.current === "curated" || consent }), finish: () => {
    clearQueuedPlay(); cancelPassage();
    closeInterval(); audioRef.current?.pause();
    const intervals = snapshotIntervals(freeListening);
    const stats = intervalStats(intervals);
    return { ...meta, eqFits: fitMetadata(), passageLevelMatch: matchingEvidence, normalizationStatus:levelMatchPassage ? (matchingEvidence ? "per-side-passage-lufs" : "pending") : loudnessStatus,loudnessTarget:requestedLoudness, intervals, ...stats, consent: sourceKindRef.current === "curated" || consent };
  } }));
  useEffect(() => {
    if (testMode !== "open") audioRef.current?.pause();
    resetHeard();
    if (testMode === "blind" && pair) void chooseRandomSample("random");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Reset and choose music once per pair/mode; restarting for callback identity would discard current listening evidence.
  }, [pair, testMode]);
  function clearMusicSource(openChooser = true){if(openChooser)setChooserOpen(true);setSampleStatus("");folderSerialRef.current++;cancelPassage();curatedFetchRef.current++;sourceSerialRef.current++;hashSerialRef.current++;candidateUrlRef.current=null;measuredLufsRef.current=null;setDuration(0);setPassageOverride(null);setLoopSection(false);setPosition(0); sourceKindRef.current=null;setCandidateUrl(null);setMusicVoteMessage("");setMeta({songTitle:"",songArtist:"",songAlbum:"",recordingId:"",sha256:null,audioFormat:null,sampleRate:null,bitrate:null,duration:null});setBitrateDetails({}); audioRef.current?.pause();markPlaybackStopped(); if (urlRef.current) {URL.revokeObjectURL(urlRef.current);urlRef.current=null;} setFile(null);setAnalysis(null);setCuratedPreview(null);if(audioRef.current){audioRef.current.removeAttribute("src");audioRef.current.load();}resetHeard();setHashing(false);setSourceError("");setWaveformZoom(1);setWaveformFocus(null);setLoudnessStatus("Choose a stereo song to measure loudness.");}
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Clear audio only when the source mode changes, never on incidental renders.
  useEffect(()=>{if(testMode==="bring")clearMusicSource(!retainedFile);else if(testMode==="open")setOpenMusicSource(sourceKindRef.current==="uploaded"?"own":"pool");},[testMode]);
  // The page remounts this player each round. Reload the song the listener already chose (held in memory only, never stored).
  // Declared after the effect above because that one clears the source on mount in Upload mode.
  useEffect(() => { if (personalOnly && retainedFile) chooseFile(retainedFile); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function changeOpenMusicSource(source:"pool"|"own"){
    if(source===openMusicSource)return;
    clearMusicSource();openMusicSourceRef.current=source;setOpenMusicSource(source);setSampleChoice("random");
    if(source==="pool"){samplesRef.current=[];setSamples([]);void chooseRandomSample("random");}
    else setSampleStatus("Choose a stereo song or a music folder from your device. Audio stays local.");
  }
  const fitControls = useRef({ measurement, customAllowed: testMode === "open" || personalOnly, requestedLoudness });
  fitControls.current = { measurement, customAllowed: testMode === "open" || personalOnly, requestedLoudness };
  function preparePlaybackFit() {
    const current = engine.current;
    if (!current || !pairTargets?.[0] || !pairTargets[1]) { setFitNotice("Choose two targets to prepare playback EQ."); return false; }
    const key = JSON.stringify([fitInputs, current.context.sampleRate]);
    if (current.fitReady && current.fitKey === key && !current.fitAbort?.signal.aborted) return !levelMatchPassage || !!matchingEvidence;
    void applyFit();
    return false;
  }
  function clearQueuedPlay() { queuedPlayRef.current = null; setPlayQueued(false); }
  // Runs inside a Play press that preparePlaybackFit held back. Safari lets media
  // with sound start only during the press, so start and pause the element and
  // resume the context now; startQueuedPlayback can then play it later.
  function queuePlayback(unlock = true) {
    const audio = audioRef.current, current = engine.current;
    if (!audio || !current || !fitInputs || fitStatus === "error" || levelMatchError) return false;
    queuedPlayRef.current = { source: sourceSerialRef.current };
    setPlayQueued(true);
    if (!unlock) return true;
    void current.context.resume().catch(() => {});
    if (audio.paused) { const unlock = audio.play(); audio.pause(); void unlock?.catch(() => {}); }
    return true;
  }
  function startQueuedPlayback() {
    const queued = queuedPlayRef.current, audio = audioRef.current, current = engine.current;
    if (!queued) return;
    if (!audio || !current || !audio.paused || queued.source !== sourceSerialRef.current || !fitInputs || fitStatus === "error" || levelMatchError) { clearQueuedPlay(); return; }
    const key = JSON.stringify([fitInputs, current.context.sampleRate]);
    if (!current.fitReady || current.fitKey !== key || current.fitAbort?.signal.aborted || levelMatchPassage && !matchingEvidence) return;
    clearQueuedPlay();
    const gain = current.transitionGain.gain;
    gain.cancelScheduledValues(current.context.currentTime);
    gain.setValueAtTime(0, current.context.currentTime);
    gain.linearRampToValueAtTime(1, current.context.currentTime + .18);
    void playContinuous(() => current.context.resume(), () => audio.play());
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Start a queued press once preparation settles; helper identity must not restart playback.
  useEffect(() => { startQueuedPlayback(); }, [playQueued, file, fitInputs, fitPreparation, matchingEvidence, levelMatchError]);
  async function applyFit() {
    const current = engine.current;
    if (!current || !fitInputs || !pairTargets?.[0] || !pairTargets[1]) return false;
    const key = JSON.stringify([fitInputs, current.context.sampleRate]);
    if (current.fitKey !== key || current.fitAbort?.signal.aborted) {
      current.fitAbort?.abort(); current.fitAbort = new AbortController();
      closeInterval(); current.fitReady = false;
      intervalsRef.current = []; heardRef.current = [0,0]; onHeardRef.current([0,0]);
      if (!current.fits?.length) { current.preamp.gain.cancelScheduledValues(current.context.currentTime); current.preamp.gain.setValueAtTime(0, current.context.currentTime); }
      current.fitKey = key;
      setFitPreparation(null);
      setFitNotice("Preparing headphone EQ…");
      current.fitPromise = fitAutoEqAsync({ raw, targets: pairTargets.map(t => t!.points), kind: "shootout", ...(fixedReferenceProtocol ? {bands:10 as const} : fitter), headphoneType: measurement?.type, sampleRate: current.context.sampleRate }, current.fitAbort.signal);
    }
    const controller = current.fitAbort;
    try {
      const fits = await current.fitPromise!;
      if (engine.current !== current || current.fitKey !== key || controller?.signal.aborted || current.context.state === "closed") return false;
      const newFit = current.fits !== fits;
      if (newFit) {
        if (levelMatchPassage) audioRef.current?.pause();
        fits.forEach((fit, side) => {
          const previous = current.stages[side];
          if (levelMatchPassage) previous?.dispose();
          current.stages[side] = replaceEqStage(current.context, current.eqInput, current.analysers[side], fit.filters, levelMatchPassage ? undefined : previous);
        });
        current.fitReadyAt = current.context.currentTime + (levelMatchPassage ? 0 : .04);
      }
      const { measurement, customAllowed, requestedLoudness } = fitControls.current;
      const balanceChanged = current.balanceKey !== measurement || current.balanceCustomAllowed !== customAllowed;
      if (balanceChanged) {
        const balance = channelBalance(measurement, current.context.sampleRate, customAllowed);
        current.balanceConvolvers.forEach((node, channel) => {
          const impulse = balance?.impulses[channel] ?? new Float32Array([1]);
          const buffer = current.context.createBuffer(1, impulse.length, current.context.sampleRate);
          buffer.getChannelData(0).set(impulse);
          node.buffer = buffer;
        });
        current.balanceBoostDb = balance?.maxBoostDb ?? 0;
        current.balanceKey = measurement;
        current.balanceCustomAllowed = customAllowed;
      }
      const currentTrack = curatedMusic.find(track => track.url === candidateUrlRef.current);
      const family = currentTrack ? curatedMusic.filter(track => (track.songFamily || track.url) === (currentTrack.songFamily || currentTrack.url)) : [];
      const target = requestedLoudness === "off" ? null : playbackTarget(family, Number(requestedLoudness));
      const loudnessGainDb = target !== null && measuredLufsRef.current !== null ? target - measuredLufsRef.current : 0;
      if (levelMatchPassage) {
        current.preamp.gain.cancelScheduledValues(current.context.currentTime);
        current.preamp.gain.setValueAtTime(10 ** (-Math.max(0, current.balanceBoostDb) / 20), current.context.currentTime);
      } else {
        const trims = fits.map(fit => fit.engine === "joint" ? midrangeEqTrim(fit.filters, current.context.sampleRate) : 0);
        const headroom = Math.min(0, ...fits.map((fit, index) => fit.preamp - trims[index]));
        safeGain(current.preamp, 10 ** ((headroom - current.balanceBoostDb - 1 + loudnessGainDb) / 20), current.context.currentTime, balanceChanged);
        current.sideTrims.forEach((node, index) => safeGain(node, 10 ** (trims[index] / 20), current.context.currentTime));
      }
      if (newFit || !current.fitReady) {
        current.fits = fits;
        current.fitReady = true;
        setFitPreparation({ key: fitInputs, status: "ready" });
        setFitNotice("");
      }
      return true;
    } catch {
      if (engine.current !== current || current.fitKey !== key || controller?.signal.aborted) return false;
      current.fitReady = false;
      setFitPreparation({ key: fitInputs, status: "error" });
      setFitNotice("Headphone EQ could not be prepared. Check the selected measurement.");
      return false;
    }
  }
  useEffect(() => {
    if (fitInputs) {
      try { setupEngine(); void applyFit(); }
      catch {
        setFitPreparation({ key: fitInputs, status: "error" });
        setFitNotice("Could not initialize audio playback.");
      }
    } else {
      engine.current?.fitAbort?.abort();
      if (engine.current) engine.current.fitReady = false;
      setFitPreparation(null);
      setFitNotice("");
      audioRef.current?.pause();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Apply the live graph for the listed audio/setup inputs; helper identity must not restart playback.
  }, [fitInputs, file, measurement, loudnessTarget, testMode, loudnessStatus, sharedPlaybackTarget, levelMatchPassage]);
  useEffect(() => {
    const current = engine.current;
    if (!levelMatchPassage) {
      if (current) current.decodedSource = undefined;
      return;
    }
    const start = passage?.start, end = passage?.end;
    audioRef.current?.pause();
    resetHeard();
    setLevelMatch(null);
    setLevelMatchError("");
    if (!file?.size || !current || fitStatus !== "ready" || !current.fits || start === undefined || end === undefined) return;
    const fits = current.fits;
    const controller = new AbortController();
    const decodedSource = decodeForLevelMatch(current, file);
    const presets = ([0, 1] as const).map(index => {
      const channel = { preampDb: 0, filters: fits[index].filters.map(filter => ({ ...filter, type: filter.type ?? "PK" as const })) };
      return { name: index === 0 ? "A" : "B", channels: [channel, channel] } satisfies EqPreset;
    }) as [EqPreset, EqPreset];
    void decodedSource.then(decoded =>
      preparePassageLevelMatch(decoded, presets, start, end, channelBalance(measurement, current.context.sampleRate, false), controller.signal)
    ).then(({ gains, differenceLu }) => {
      if (controller.signal.aborted || engine.current !== current || current.fits !== fits) return;
      current.sideTrims.forEach((node, index) => node.gain.setValueAtTime(gains[index], current.context.currentTime));
      setLevelMatch({ file, fits, measurement, evidence: { method: PASSAGE_LEVEL_MATCH_METHOD, start, end, differenceLu } });
    }).catch(() => {
      if (!controller.signal.aborted) setLevelMatchError("This passage could not be level-matched. Choose another passage or track.");
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Matching is tied to the fitted graph, source file and passage bounds.
  }, [levelMatchPassage, fitInputs, fitStatus, file, measurement, passage?.start, passage?.end]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Own one animation loop per mounted player; drawing and cleanup read the current engine/DOM refs.
  useEffect(() => { drawWaveforms(); return () => { playbackRequestRef.current++; if (waveFrame.current !== null) cancelAnimationFrame(waveFrame.current); if (urlRef.current) URL.revokeObjectURL(urlRef.current); engine.current?.fitAbort?.abort(); engine.current?.stopInterruptions?.(); if (engine.current && engine.current.context.state !== "closed") void engine.current.context.close(); }; }, []);

  function updateLevelMeter(branch: number, analyser: AnalyserNode | undefined, active: boolean) {
    const meter = document.querySelector<HTMLElement>(`[data-meter="${branch}"]`);
    if (!meter) return;
    const clipText = meter.querySelector<HTMLElement>("[data-clip]");
    if (!active || !analyser) { meter.style.setProperty("--level", "0%"); meter.dataset.level="idle";meter.setAttribute("aria-valuenow","-60");meter.setAttribute("aria-valuetext","Idle");if(clipText)clipText.hidden=true;return; }
    const samples = new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(samples);
    const gain = (engine.current?.preamp.gain.value ?? 1) * (engine.current?.sideTrims[branch]?.gain.value ?? 1);
    let peak = 0;
    for (const sample of samples) peak=Math.max(peak,Math.abs(sample*gain));
    const peakDb=peak>0?20*Math.log10(peak):-Infinity;
    meter.style.setProperty("--level", `${Math.max(0,Math.min(100,(peakDb+60)*100/60))}%`);
    meter.dataset.level=peak>=1?"clip":peak>=.89125?"near":"safe";
    meter.setAttribute("aria-valuenow",String(Math.max(-60,Math.min(0,Math.round(peakDb)))));
    meter.setAttribute("aria-valuetext",peak>=1?"Clipping!":`Peak ${Number.isFinite(peakDb)?peakDb.toFixed(1):"below -60"} dBFS`);
    if(peak>=1)meter.dataset.clipUntil=String(performance.now()+1200);
    if(clipText)clipText.hidden=performance.now()>=Number(meter.dataset.clipUntil||0);
  }

  function updateLiveStats() {
    if (testModeRef.current !== "open" || performance.now() - liveReadAt.current < 150) return;
    liveReadAt.current = performance.now();
    const gain = engine.current?.preamp.gain.value ?? 1;
    for (let branch = 0; branch < 2; branch++) {
      const analyser = engine.current?.analysers[branch];
      const node = document.querySelector<HTMLElement>(`[data-live-branch="${branch}"]`);
      const audio = audioRef.current;
      if (!node) continue;
      const active = !!analyser && !!audio && !audio.paused && !audio.seeking && !audio.ended;
      if (!active || !analyser) { node.querySelectorAll("[data-live]").forEach(item => { item.textContent = "—"; }); continue; }
      const samples = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(samples);
      let peak = 0, sum = 0;
      for (const value of samples) { const sample = value * gain; peak = Math.max(peak, Math.abs(sample)); sum += sample * sample; }
      const rms = Math.sqrt(sum / samples.length);
      const values = { peak: peak > 0 ? 20 * Math.log10(peak) : -Infinity, rms: rms > 0 ? 20 * Math.log10(rms) : -Infinity, crest: peak > 0 && rms > 0 ? 20 * Math.log10(peak / rms) : NaN };
      for (const [key, value] of Object.entries(values)) { const target = node.querySelector(`[data-live="${key}"]`); if (target) target.textContent = Number.isFinite(value) ? `${value.toFixed(1)} dB${key === "crest" ? "" : "FS"}` : "—"; }
    }
  }

  function drawWaveforms() {
    const now=performance.now(),delta=Math.min(.1,Math.max(0,(now-(wavePaintAt.current??now-1000/60))/1000));wavePaintAt.current=now;
    for (let branch = 0; branch < 2; branch++) {
      const analyser = engine.current?.analysers[branch];
      const spectrum = testModeRef.current === "open" ? analyser : engine.current?.sourceAnalyser;
      const canvas = document.querySelector<HTMLCanvasElement>(`[data-waveform="${branch}"]`);
      const pen = canvas?.getContext("2d");
      if (!canvas || !pen) continue;
      const audio = audioRef.current;
      const transportPlaying = !!audio && !audio.paused && !audio.seeking && !audio.ended;
      const active = !!spectrum && transportPlaying && sideRef.current === branch;
      canvas.closest(".card")?.classList.toggle("is-playing", active);
      const data = active ? new Uint8Array(spectrum.frequencyBinCount) : null;
      if (data) spectrum!.getByteFrequencyData(data);
      updateLevelMeter(branch, analyser, active);
      const count = 72, levels = waveLevels.current[branch];
      const personalPanel = canvas.closest(".personal-ab") !== null;
      const masked = canvas.closest(".curve-frame")?.classList.contains("blind-masked");
      const plotStart = personalPanel ? canvas.width * .04 : masked ? 0 : canvas.width * 64 / 560;
      const plotEnd = personalPanel ? canvas.width * .96 : masked ? canvas.width : canvas.width * 546 / 560;
      const waveX = (index: number) => plotStart + index * (plotEnd - plotStart) / (count - 1);
      pen.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < count; i++) {
        const hz = 20 * 1000 ** (i / (count - 1));
        const bin = data ? Math.min(data.length - 1, Math.round(hz * spectrum!.fftSize / engine.current!.context.sampleRate)) : 0;
        const energy = data ? (data[bin] + data[Math.max(0, bin - 1)] + data[Math.min(data.length - 1, bin + 1)]) / (3 * 255) : 0;
        // Fast attack follows transients; a short release softens the return.
        // Time-based smoothing behaves consistently at different refresh rates.
        const target=active?energy:.018;
        const seconds=target>levels[i] ? .035 : active ? .17 : .08;
        const response=1-Math.exp(-delta/seconds);
        levels[i]+=(target-levels[i])*response;
      }
      const base=canvas.height*.75,amplitude=canvas.height*.52;
      const light = document.documentElement.dataset.siteTheme === "light";
      const tint = branch === 0 ? (light ? "164,47,76" : "255,82,111") : (light ? "20,95,157" : "72,184,255");
      const y=(i:number)=>base-levels[i]*amplitude;
      pen.beginPath();pen.moveTo(plotStart,y(0));
      for(let i=1;i<count;i++){
        const lastX=waveX(i-1),x=waveX(i);
        pen.quadraticCurveTo(lastX,y(i-1),(lastX+x)/2,(y(i-1)+y(i))/2);
      }
      pen.lineTo(plotEnd,y(count-1));
      pen.strokeStyle=active?`rgba(${tint},.98)`:light ? "#82999d" : "rgba(190,210,220,.25)";
      pen.lineWidth=active?2.2:1;pen.lineJoin="round";pen.lineCap="round";
      pen.shadowColor=`rgba(${tint},.5)`;pen.shadowBlur=active && !light ? 7 : 0;pen.stroke();
      pen.shadowBlur=0;pen.lineTo(plotEnd,base);pen.lineTo(plotStart,base);pen.closePath();
      const fill=pen.createLinearGradient(0,0,0,base);fill.addColorStop(0,`rgba(${tint},${active ? .2 : 0})`);fill.addColorStop(1,`rgba(${tint},${active ? .025 : 0})`);
      pen.fillStyle=fill;pen.fill();
    }
    updateLiveStats();
    waveFrame.current = requestAnimationFrame(drawWaveforms);
  }

  function setupEngine() {
    if (audioRef.current) audioRef.current.volume = 1;
    if (engine.current || !audioRef.current) return;
    let context = new AudioContext();
    if (context.sampleRate < 44100 || context.sampleRate > 192000) {
      void context.close();
      context = new AudioContext({ sampleRate: 48000 });
    }
    const source = context.createMediaElementSource(audioRef.current);
    const sourceAnalyser = context.createAnalyser(); sourceAnalyser.fftSize = 2048; sourceAnalyser.smoothingTimeConstant = .12; source.connect(sourceAnalyser);
    const dynamicInput = context.createGain(); sourceAnalyser.connect(dynamicInput);
    const stages: EqStage[] = [], balanceConvolvers: ConvolverNode[] = [], analysers: AnalyserNode[] = [], sideTrims: GainNode[] = [], gates: GainNode[] = [];
    const preamp = context.createGain(); preamp.gain.value = 0; const transitionGain = context.createGain(); preamp.connect(transitionGain); const volumeGain = context.createGain(); volumeGain.gain.value = volume; transitionGain.connect(volumeGain); volumeGain.connect(context.destination);
    const splitter = context.createChannelSplitter(2), merger = context.createChannelMerger(2);
    dynamicInput.connect(splitter);
    for (let channel = 0; channel < 2; channel++) {
      const convolver = context.createConvolver(); convolver.normalize = false;
      const unity = context.createBuffer(1, 1, context.sampleRate); unity.getChannelData(0)[0] = 1; convolver.buffer = unity;
      splitter.connect(convolver, channel, 0); convolver.connect(merger, 0, channel); balanceConvolvers[channel] = convolver;
    }
    for (let branch = 0; branch < 2; branch++) {
      const analyser = context.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = .12; analysers.push(analyser);
      stages.push(replaceEqStage(context, merger, analyser, []));
      const trim = context.createGain(); analyser.connect(trim); sideTrims.push(trim);
      const gate = context.createGain(); gate.gain.value = branch === sideRef.current ? 1 : 0; trim.connect(gate); gate.connect(preamp); gates.push(gate);
    }
    const stopInterruptions = watchAudioInterruptions(context, () => engine.current?.context === context ? audioRef.current : null, () => {
      cancelPassage(); closeInterval(lastPlaybackPosition.current); markPlaybackStopped(); setSourceError("Audio was interrupted. Press Play to resume.");
    }, startInterval);
    engine.current = { context, sourceAnalyser, dynamics: null, stages, eqInput: merger, balanceConvolvers, balanceBoostDb: 0, analysers, sideTrims, gates, preamp, transitionGain, stopInterruptions, volumeGain };
    if (context.audioWorklet) {
      void context.audioWorklet.addModule("/dynamic-range-worklet.js").then(() => {
        if (engine.current?.context !== context) return;
        const dynamics = new AudioWorkletNode(context, "target-dynamic-range", { outputChannelCount: [2] });
        dynamics.port.postMessage({ amount: dynamicRangeRef.current });
        dynamics.port.onmessage = event => { if (engine.current?.dynamics === dynamics && event.data?.type === "dynamics") { setDynamicReduction(Math.max(0, Number(event.data.reductionDb) || 0)); setDynamicOutputGain(Number(event.data.netGainDb) || 0); } };
        dynamics.onprocessorerror = () => {
          if (engine.current?.dynamics !== dynamics) return;
          dynamics.disconnect(); sourceAnalyser.connect(dynamicInput); engine.current.dynamics = null;
          setDynamicRangeUnavailable(true); setDynamicSliderEnabled(false); updateDynamicRange(0);
        };
        dynamics.connect(dynamicInput);
        sourceAnalyser.connect(dynamics);
        sourceAnalyser.disconnect(dynamicInput);
        engine.current.dynamics = dynamics;
      }).catch(() => { setDynamicRangeUnavailable(true); setDynamicSliderEnabled(false); updateDynamicRange(0); });
    } else { setDynamicRangeUnavailable(true); setDynamicSliderEnabled(false); updateDynamicRange(0); }
  }
  async function stereoFile(next: File) {
    const context = new AudioContext();
    try { const buffer = await context.decodeAudioData(await next.arrayBuffer()); return buffer.numberOfChannels === 2; }
    catch { return false; }
    finally { await context.close(); }
  }
  function startPlayback(fadeIn = false) {
    if(beforePlayback&&!beforePlayback())return;
    const audio = audioRef.current;
    if (!audio) return;
    try {
      setupEngine();
      if (!preparePlaybackFit()) { queuePlayback(); return false; }
      const current = engine.current!;
      const gain = current.transitionGain.gain;
      gain.cancelScheduledValues(current.context.currentTime);
      gain.setValueAtTime(fadeIn ? 0 : 1, current.context.currentTime);
      if (fadeIn) gain.linearRampToValueAtTime(1, current.context.currentTime + .18);
      void playContinuous(() => current.context.resume(), () => mediaRecovery.current?.retry() ? Promise.resolve() : audio.play());
    } catch { setSourceError("Could not initialize audio playback."); }
  }
  function toggleMusicPlayback() {
    // A second press while a queued start waits for preparation cancels it.
    if (queuedPlayRef.current) { clearQueuedPlay(); return; }
    cancelPassage();
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused && beforePlayback && !beforePlayback()) return;
    if (!file) {
      if (testModeRef.current === "bring") { setChooserOpen(true); setSourceError("Choose your own stereo song to play."); }
      else void chooseRandomSample("random", true);
      return;
    }
    if (audio.paused) {
      try {
        setupEngine(); if (!preparePlaybackFit()) { queuePlayback(); return false; }
        void playContinuous(() => engine.current!.context.resume(), () => audio.play());
      } catch { setSourceError("Could not initialize audio playback."); }
    } else audio.pause();
  }
  function decodeForLevelMatch(current: NonNullable<typeof engine.current>, file: File) {
    if (current.decodedSource?.file !== file) {
      current.decodedSource = { file, decoded: file.arrayBuffer().then(data => current.context.decodeAudioData(data)) };
    }
    return current.decodedSource.decoded;
  }
  function processFileData(next: File, sourceSerial: number, hashSerial: number) {
    void next.slice(0, 65536).arrayBuffer().then(async header => {
      if (sourceSerial !== sourceSerialRef.current) return;
      const format = (next.name.split(".").pop() || next.type || "unknown").toUpperCase();
      const known=sourceKindRef.current==="curated"?catalogSource(curatedMusic.find(track=>track.url===candidateUrlRef.current)):null;
      const inspected=sourceDetails(header,format);
      const details:SourceRate=known??{format,...inspected,scanning:inspected.format==="MP3"||format==="MP3"};
      setBitrateDetails(details);
      setMeta(old => ({ ...old, sampleRate: details.sampleRate ?? old.sampleRate, bitrate: details.bitrate ?? old.bitrate }));
      if((details.format==="MP3"||format==="MP3")&&!known){
        const complete=await scanMp3Source({size:next.size,read:async(offset,length)=>new Uint8Array(await next.slice(offset,offset+length).arrayBuffer())},()=>sourceSerial!==sourceSerialRef.current);
        if(sourceSerial!==sourceSerialRef.current)return;
        setBitrateDetails(complete??{...details,scanning:false});
        if(complete)setMeta(old=>({...old,sampleRate:complete.sampleRate??old.sampleRate,bitrate:complete.bitrate??old.bitrate}));
      }
    }).catch(() => {});
    const current = engine.current;
    void analyzeTrack(next, levelMatchPassage && current ? decodeForLevelMatch(current, next) : undefined).then(result => {
      if (sourceSerial !== sourceSerialRef.current) return;
      setAnalysis(result);
      // Pool files already have native-source R128 measurements. Browser estimates
      // are descriptive and must not replace those values for normalization.
      if (sourceKindRef.current !== "curated") measuredLufsRef.current = result.integratedLufs;
      setLoudnessStatus(`Estimated ${result.integratedLufs.toFixed(1)} LUFS`);
    }).catch(error => {
      if (sourceSerial !== sourceSerialRef.current) return;
      setAnalysis(null);
      if (error instanceof Error && error.message === "Stereo audio required.") {
        cancelPassage();
        audioRef.current?.pause();
        setSourceError("This browser could not read this as a stereo file. Try another supported audio file with left and right channels.");
      } else setLoudnessStatus("Audio analysis unavailable for this track; playback is unadjusted.");
    });
    setHashing(true);
    void (async () => {
      try {
        if (next.size > 300_000_000) throw new Error("File exceeds the 300 MB file-size limit for checking your music.");
        const digest = await crypto.subtle.digest("SHA-256", await next.arrayBuffer());
        const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
        if (hashSerial === hashSerialRef.current) setMeta(old => ({ ...old, sha256: hash }));
      } catch { if (hashSerial === hashSerialRef.current) setMeta(old => ({ ...old, sha256: null })); }
      finally { if (hashSerial === hashSerialRef.current) setHashing(false); }
    })();
  }
  async function chooseRandomSample(choice = sampleChoice, autoPlay = false): Promise<boolean> {
    if (testModeRef.current === "open" && openMusicSourceRef.current === "own" && !samplesRef.current.length) {
      setChooserOpen(true);setSourceError("Choose a stereo song or folder from your device first.");
      return false;
    }
    if(autoPlay&&beforePlayback&&!beforePlayback())return false;
    if (testModeRef.current === "blind" || (choice === "random" && !samplesRef.current.length)) {
      const mode = testModeRef.current;
      const serial = ++curatedFetchRef.current;
      const sourceSerial = ++sourceSerialRef.current;
      const hashSerial = ++hashSerialRef.current;
      const excluded = new Set(excludedRecordingIdsRef.current);
      if (levelMatchPassage) for (const track of curatedMusic) {
        if (track.duration < 5 || track.duration > MAX_MATCHED_POOL_TRACK_SECONDS) excluded.add(track.url);
      }
      const included = includedRecordingIdsRef.current === undefined ? null : new Set(includedRecordingIdsRef.current);
      curatedQueueRef.current = curatedQueueRef.current.filter(index => !excluded.has(curatedMusic[index].url) && (!included || included.has(curatedMusic[index].url)));
      if (!curatedQueueRef.current.length) {
        // The sampler receives no ratings and never waits on the voting service.
        const eligible = curatedMusic.filter(track => !excluded.has(track.url) && (!included || included.has(track.url)));
        if (!eligible.length) { setChooserOpen(true); setSourceError("None of the selected recordings can be used for this step. Choose different music or change the music source. Select another song or a playlist with eligible recordings."); return false; }
        const queue = musicRotation(eligible).map(track => curatedMusic.indexOf(track));
        if (queue.length > 1 && queue[queue.length - 1] === curatedIndexRef.current) [queue[0], queue[queue.length - 1]] = [queue[queue.length - 1], queue[0]];
        curatedQueueRef.current = queue;
      }
      const index = curatedQueueRef.current.pop()!;
      const track = curatedMusic[index];
      if(testModeRef.current==="open")setOpenMusicSource("pool");
      sourceKindRef.current = "curated";
      candidateUrlRef.current = track.url;
      setCandidateUrl(track.url);
      setMusicVoteMessage("");
      const format = track.filename.split(".").pop()!.toUpperCase();
      const streamUrl = track.fileUrl;
      const mime = ({ FLAC: "audio/flac", WAV: "audio/wav", M4A: "audio/mp4", AAC: "audio/aac", OGG: "audio/ogg", MP3: "audio/mpeg" } as Record<string,string>)[format] || "application/octet-stream";
      audioRef.current?.pause();
      markPlaybackStopped();
      if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; }
      updateDynamicRange(0);
      setDynamicSliderEnabled(false);
      resetHeard();
      setSourceError("");
      setAnalysis(null);
      const preview=curatedWaveform(track.fileUrl);setCuratedPreview(preview);
      setAutomaticSelection(stablePassageSelection(null,`pool:${track.url}`,track.duration,preview?.waveform,passageBook.get(`pool:${track.url}`)??[]));
      setPassageOverride(null);setWaveformFocus(null);setLoopSection(false);
      setWaveformZoom(1);
      setPosition(0);
      setDuration(track.duration);
      setHashing(false);
      measuredLufsRef.current = track.integrated_lufs;
      setLoudnessStatus(`Listening pool · ${track.integrated_lufs.toFixed(1)} LUFS measured`);
      const audited=catalogSource(track);setBitrateDetails(audited??{});
      setMeta({ songTitle: track.title, songArtist: track.artist, songAlbum: track.album, recordingId: track.url, sha256: track.sha256 ?? null, audioFormat: format, sampleRate: audited?.sampleRate??null, bitrate: audited?.bitrate??(track.bitrate_kbps ? track.bitrate_kbps * 1000 : null), duration: track.duration });
      setFile(new File([], track.filename, { type: mime }));
      setAudioReady(false);
      if (audioRef.current) { audioRef.current.src = streamUrl; audioRef.current.load(); }
      curatedIndexRef.current = index;
      setSampleStatus(`${musicDisplayTitle(track.title)} · ${track.versionLabel || "original recording"}`);
      if (autoPlay) startPlayback(true);
      // Long recordings keep streaming from native source measurements and peaks.
      // Decoding a 40-minute file into PCM can exhaust mobile browser memory.
      if (track.duration > 600) {
        if(audited)return true;
        // Read only a bounded header; never decode long recordings into PCM.
        void fetch(streamUrl,{headers:{Range:"bytes=0-65535"}}).then(async response=>{
          if(response.status!==206){await response.body?.cancel();return;}
          const details=sourceDetails(await response.arrayBuffer(),format);
          if(serial===curatedFetchRef.current){setBitrateDetails(details);setMeta(old=>({...old,sampleRate:details.sampleRate??old.sampleRate,bitrate:old.bitrate??details.bitrate??null}));}
        }).catch(()=>{});
        return true;
      }
      // Playback uses the streaming URL. Analysis and fingerprinting can finish later.
      window.setTimeout(() => {
        if (serial !== curatedFetchRef.current || testModeRef.current !== mode) return;
        void fetch(track.fileUrl).then(response => {
          if (!response.ok) throw new Error(`Audio source returned ${response.status}`);
          return response.blob();
        }).then(blob => {
          if (serial !== curatedFetchRef.current || testModeRef.current !== mode) return;
          const source = new File([blob], track.filename, { type: mime });
          setFile(source);
          processFileData(source, sourceSerial, hashSerial);
        }).catch(() => {
          if (serial === curatedFetchRef.current) {
            if (levelMatchPassage) setLevelMatchError("Could not load the track for level matching. Choose another track.");
            else setLoudnessStatus("Audio analysis unavailable for this track; playback continues.");
          }
        });
      }, 800);
      return true;
    }
    const samples = samplesRef.current;
    if (!samples.length) return false;
    let index = choice === "random" ? Math.floor(Math.random() * samples.length) : Number(choice);
    if (!Number.isInteger(index) || index < 0 || index >= samples.length) index = Math.floor(Math.random() * samples.length);
    if (choice === "random" && samples.length > 1 && index === sampleIndexRef.current) index = (index + 1) % samples.length;
    sampleIndexRef.current = index;
    chooseFile(samples[index], true, true, undefined, autoPlay);
    setSampleStatus(`${choice === "random" ? "Random" : "Selected"} sample ${index + 1}/${samples.length}: ${samples[index].name}`);
    return true;
  }
  async function chooseFolder(files: FileList | null) {
    if (!files || testModeRef.current === "open" && openMusicSourceRef.current !== "own") return;
    const serial=++folderSerialRef.current,audio=audioRef.current,mode=testModeRef.current;
    const current=()=>folderSerialRef.current===serial&&audioRef.current===audio&&testModeRef.current===mode;
    const extensions = /\.(mp3|wav|flac|m4a|aac|acc|ogg|oga|opus|webm|aif|aiff|alac|wma|caf|mka|mp4)$/i;
    const candidates = Array.from(files).filter(item => extensions.test(item.name) && item.webkitRelativePath.split("/").length === 2);
    setSampleStatus(`Checking ${candidates.length} root-level audio files for stereo…`);
    const stereo: File[] = [];
    for (const [index, item] of candidates.entries()) {
      setSampleStatus(`Checking stereo audio ${index + 1}/${candidates.length}…`);
      const valid=await stereoFile(item);
      if(!current())return;
      if (valid) stereo.push(item);
    }
    if(!current())return;
    samplesRef.current = stereo;
    setSamples(stereo);
    sampleIndexRef.current = -1;
    setSampleChoice("random");
    if (!stereo.length) { setSampleStatus("No supported stereo audio files were found in this folder. Files inside subfolders are not included."); return; }
    setSourceError("");
    setSampleStatus(`${stereo.length} stereo songs ready from this folder. ${audioRef.current?.src ? "The current song stays loaded until you choose a folder song." : "Choose a folder song or press Play music to load one."}`);
    if (testMode === "blind") await chooseRandomSample("random");
  }
  function chooseFile(next: File | null, knownStereo = false, sample = false, curated?: SongSuggestion, autoPlay = false) {
    if (!next || !audioRef.current) return;
    curatedFetchRef.current++; // Cancel pending pool downloads before accepting a local file.
    if(testModeRef.current==="open")setOpenMusicSource("own");
    sourceKindRef.current = "uploaded";
    candidateUrlRef.current = null;
    setCandidateUrl(null);
    setMusicVoteMessage("");
    const sourceSerial = ++sourceSerialRef.current;
    const hashSerial = ++hashSerialRef.current;
    void knownStereo; void sample;
    audioRef.current.pause();
    markPlaybackStopped();
    updateDynamicRange(0);
    setDynamicSliderEnabled(false);
    resetHeard();
    setSourceError("");
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    const format = (next.name.split(".").pop() || next.type || "unknown").toUpperCase();
    const matched = curated ?? matchSongSuggestion(next.name, suggestions);
    setBitrateDetails({});
    setMeta({ songTitle: matched?.title ?? "", songArtist: matched?.artist ?? "", songAlbum: matched?.album ?? "", recordingId: matched?.recordingId ?? "", sha256: null, audioFormat: format, sampleRate: null, bitrate: null, duration: null });
    measuredLufsRef.current = null;
    setLoudnessStatus("Analyzing track…");
    setAnalysis(null);
    setCuratedPreview(null);
    setWaveformZoom(1);
    setPosition(0);
    setDuration(0);setPassageOverride(null);setWaveformFocus(null);setLoopSection(false);
    setFile(next);
    onFileChosenRef.current?.(next);
    urlRef.current = URL.createObjectURL(next);
    setAudioReady(false);
    audioRef.current.src = urlRef.current;
    audioRef.current.load();
    if (autoPlay) startPlayback(true);
    processFileData(next, sourceSerial, hashSerial);
  }
  function selectSide(next: 0 | 1) {
    closeInterval(); sideRef.current = next;
    setSide(next); onSideChange(next);
    const current = engine.current;
    current?.gates.forEach((gate, i) => gate.gain.setTargetAtTime(i === next ? 1 : 0, current.context.currentTime, .02));
    startInterval();
  }
  const songDetails = <details className="music-details"><summary>Song details</summary>{meta.songTitle ? <dl className="song-metadata"><div><dt>Title</dt><dd>{meta.songTitle}</dd></div><div><dt>Artist</dt><dd>{meta.songArtist || "—"}</dd></div><div><dt>Album</dt><dd>{meta.songAlbum || "—"}</dd></div><div><dt>Recording ID / ISRC</dt><dd>{meta.recordingId || "—"}</dd></div></dl> : <p className="metadata-match">{file ? "No matching song in the website database." : "Choose a track to look for saved song metadata."}</p>}</details>;
  function loopAtSectionEnd(audio: HTMLAudioElement) {
    if (!freeListening || !loopSection || !passage || passageRunRef.current || audio.seeking || audio.currentTime < passage.end) return false;
    closeInterval(passage.end);
    audio.currentTime = passage.start;
    return true;
  }
  const strip = !!passageControlsHostId; // portaled into the compare strip, which brings its own styles
  function changeSelectedPassage(next:ComparisonPassage){cancelPassage();audioRef.current?.pause();closeInterval();setPassageDone(false);setPassageOverride(next);}
  const preparingPassage = !!file && !passageReady && fitStatus !== "error" && !sourceError && !levelMatchError;
  const passagePlayLabel = passageRun ? "Stop comparison" : preparingPassage ? (levelMatchPassage && fitStatus === "ready" ? "Matching levels…" : "Preparing audio…") : "Play both segments";
  const passageControls = freeListening ? passage && <div className="passage-controls">
    <button type="button" className="passage-play" aria-pressed={loopSection} onClick={() => {
      setLoopSection(!loopSection);
      const audio = audioRef.current;
      if (!loopSection && audio && (audio.currentTime < passage.start || audio.currentTime >= passage.end)) {
        closeInterval();
        audio.currentTime = passage.start;
      }
    }}>Loop this section</button>
    <button type="button" className="passage-new" onClick={() => {
      const audio = audioRef.current;
      if (!audio) return;
      closeInterval();
      audio.currentTime = passage.start;
    }}>Replay this section</button>
  </div> : pair && onPassagePlay && <div className={`${strip ? "strip-passage" : "passage-controls"} ${passageRun ? "running" : ""}`}>

      {personalOnly&&passage?<PassageTimeEditor key={`${passageTrackKey}:${passage.start}:${passage.end}`} passage={passage} duration={duration} disabled={comparisonComplete||!!passageRun} onChange={changeSelectedPassage}/>:<span className={`${strip ? "strip-times" : "passage-times"}${passage?"":" is-empty"}`}>{passage?`${clock(passage.start)} – ${clock(passage.end)}`:"No segment selected"}</span>}
      <span className={`${strip ? "strip-copy" : "passage-copy"} ${passageRun ? `side-${side ? "b" : "a"}` : ""}`} role="status">{comparisonComplete ? "Saved" : passageRun ? `${side ? "B" : "A"} · ${passageRun.step + 1}/2` : passageDone ? "Ready to vote" : passage ? personalOnly?"":"Drag the five-second window" : "Choose a track"}</span>
      <button type="button" className={strip ? "strip-btn strip-shuffle" : "passage-new"} aria-label="Shuffle passage" title={`Explore new sections before repeating; favor active audio. History lasts for this page visit. ${shuffleStatus}`} disabled={!passage || duration <= 5.1 || !!passageRun || comparisonComplete} onClick={shufflePassage}><Shuffle size={14} aria-hidden="true"/><span>Shuffle passage</span></button>
    <span className={strip ? "strip-note" : "passage-shuffle-status"} role="status">{shuffleStatus}</span>
    <button type="button" className={strip ? "strip-btn strip-play" : "passage-play"} title="Plays the selected passage once on each target, in random order, then stops." disabled={comparisonComplete || !passageRun && (!passage || !measurement || !passageReady)} aria-busy={preparingPassage} onClick={() => { if (passageRun) { cancelPassage(); audioRef.current?.pause(); } else onPassagePlay(); }}>{passageRun ? <Square size={15} fill="currentColor" aria-hidden="true"/> : <Play size={15} fill="currentColor" aria-hidden="true"/>}{passagePlayLabel}</button></div>;
  const queuedPlayLabel = `Preparing: ${levelMatchPassage && fitStatus === "ready" ? file?.size ? "matching levels" : "loading the song" : "headphone EQ"}. Music starts when ready.`;
  const volumeSlider = <label className="playback-volume-row" hidden={!volumeOpen} onKeyDown={event=>{if(event.key==="Escape"&&volumeOpen){event.preventDefault();event.stopPropagation();setVolumeOpen(false);volumeButton.current?.focus();}}}><span>Volume</span><input className="deck-volume" type="range" min={0} max={1} step={0.01} value={volume} aria-label="Volume" onChange={e => {const value=Number(e.target.value);setVolume(value);}} /><output aria-hidden="true">{Math.round(volume * 100)}%</output></label>;
  const transport = <div className={`playback-transport ${isPlaying ? "is-playing" : ""}`} role="group" aria-label="Music playback controls">{testMode === "open" && <div className="playback-dynamics"><button type="button" className="deck-dynamics-toggle" aria-label="Toggle Dynamic Range Compression/Expansion slider" aria-pressed={dynamicSliderEnabled} title="Toggle Dynamic Range Compression/Expansion slider. Hover over center line of playback waveform." disabled={!duration || dynamicRangeUnavailable} onClick={() => setDynamicSliderEnabled(value => !value)}><MoveVertical size={19} strokeWidth={2.4} aria-hidden="true" /><span className="deck-dynamics-label">Dynamics</span></button><button type="button" className="deck-dynamics-reset" aria-label="Reset track dynamics" title="Reset track dynamics" disabled={dynamicRangeUnavailable || Math.abs(dynamicRange) < .0001} onClick={() => updateDynamicRange(0)}><RotateCcw size={19} strokeWidth={2.4} aria-hidden="true" /></button></div>}<button type="button" className="deck-play" aria-keyshortcuts="Space" aria-label={isPlaying ? "Pause music" : playQueued ? queuedPlayLabel : "Play music"} aria-busy={playQueued && !isPlaying} title={playQueued && !isPlaying ? `${queuedPlayLabel} Press again to cancel.` : undefined} onClick={toggleMusicPlayback}><span className="deck-play-label">{isPlaying ? "Pause music" : playQueued ? "Preparing…" : "Play music"}</span></button><div className="playback-end"><div className="playback-secondary"><div className="waveform-zoom" role="group" aria-label="Waveform zoom"><button type="button" aria-label="Zoom waveform out" disabled={waveformZoom === 1 || !(curatedPreview ?? analysis)} onClick={() => setWaveformZoom(value => Math.max(1, value / 2))}>−</button><span>{waveformZoom}×</span><button type="button" aria-label="Zoom waveform in" disabled={waveformZoom === (personalOnly?256:8) || !(curatedPreview ?? analysis)} onClick={() => setWaveformZoom(value => Math.min(personalOnly?256:8, value * 2))}>+</button></div><>{personalOnly&&passage&&<button type="button" className="passage-focus" title="Zoom around the selected passage without moving playback" aria-label="Focus Passage" onClick={()=>{setWaveformFocus((passage.start+passage.end)/2);setWaveformZoom(Math.min(256,Math.max(1,2**Math.ceil(Math.log2(duration/Math.max(10,(passage.end-passage.start)*3))))));}}>Focus</button>}</><div className={`volume-control ${volumeOpen ? "open" : ""}`} onKeyDown={event=>{if(event.key==="Escape"&&volumeOpen){event.preventDefault();event.stopPropagation();setVolumeOpen(false);volumeButton.current?.focus();}}}><button type="button" className="deck-volume-toggle" ref={volumeButton} aria-label={volume === 0 ? "Volume, muted" : "Volume"} aria-expanded={volumeOpen} onClick={() => setVolumeOpen(value => !value)}>{volume === 0 ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}</button>{volumeSlider}</div></div></div></div>;
  const recordingVote = <div className="shootout-music-vote" role="group" aria-label="Music selection preference">
      {personalOnly&&candidateUrl&&<span className="pool-community-rank">Listening Pool · {poolRankText}</span>}{adminTestOnly&&<span className="admin-test-inline">Private test ratings · local only</span>}<span className="music-vote-question" title={candidateUrl ? `${meta.songTitle} · Rate the music selection for future tournaments, separately from target preference.` : "Listening pool votes apply to known candidate recordings."}>Rate this recording (optional)</span>
      {file && sourceKindRef.current === "uploaded" && <select aria-label="Match uploaded recording to a Listening pool candidate" title="Only select an entry if your file is the same recording. This connects its Upvote/Downvote vote to the library." value={candidateUrl ?? ""} onChange={event => { setCandidateUrl(event.target.value || null); setMusicVoteMessage(""); }}><option value="">Match library recording…</option>{musicCandidates.map(track => <option key={track.url} value={track.url}>{track.artist} · {track.title}{track.versionLabel ? ` · ${track.versionLabel}` : ""}</option>)}</select>}
      <button type="button" disabled={!candidateUrl || !musicVotesReady || !musicSignedIn || musicSaving} aria-pressed={!!candidateUrl && musicChoices[candidateUrl] === "keep"} onClick={() => void voteForMusic("keep")}>Upvote</button><button type="button" disabled={!candidateUrl || !musicVotesReady || !musicSignedIn || musicSaving} aria-pressed={!!candidateUrl && musicChoices[candidateUrl] === "pass"} onClick={() => void voteForMusic("pass")}>Downvote</button>{candidateUrl && musicChoices[candidateUrl] && <button type="button" className="music-vote-undo" disabled={musicSaving} onClick={() => void voteForMusic(null)}>Undo</button>}<a href="/music-library">Explore Listening Pool</a><span className="music-vote-state" role="status">{!candidateUrl ? file ? "Match this file to a pool recording to vote." : "Choose a pool recording to vote." : musicVoteMessage || (musicSaving ? "Saving…" : !musicVotesReady ? "Music votes unavailable" : !musicSignedIn ? "Sign in to vote" : musicChoices[candidateUrl] ? `Saved: ${musicChoices[candidateUrl] === "keep" ? "Upvote" : "Downvote"}` : personalOnly ? "" : "Optional recording rating")}</span><span className="music-vote-explanation">{adminTestOnly?"Private test ratings stay in this browser and never affect community rankings or random music selection.":personalOnly?"Song ratings update the Listening Pool ranking, not target rankings or random selection.":"Music votes update the shared Listening Pool ranking across tournaments. They do not affect target-curve rankings or random music selection."}</span>
    </div>;
  const playbackError = sourceError && <p className="music-meta playback-source-error" role="alert">{sourceError} {(testMode!=="blind"||personalOnly)&&<button type="button" onClick={()=>{setChooserOpen(true);chooserButton.current?.focus();}}>{file?"Choose another song":"Choose music"}</button>}</p>;
  return <section className="music-panel alpha-audio-deck" data-mode={testMode} data-passage-external={!!passageControlsHostId} aria-keyshortcuts="Space 1 2 S A B ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight">
    {(compareControls || choiceControls) && <div className="listening-band compare-group">
      {compareControls}
      {choiceControls && <div className="comparison-choice-area">{choiceControls}</div>}
    </div>}
    {playbackError}
    {passageControlsHostId ? (passageHost ? createPortal(passageControls, passageHost) : null) : !comparisonComplete && passageControls}
    {transport}

<div className="playback-audio-surface"><div className={`player-row ${isPlaying ? "is-playing" : ""}`}><TrackWaveform playing={isPlaying} getPlaybackPosition={()=>audioRef.current?.currentTime??position} resizablePassage={personalOnly} viewCenter={personalOnly?waveformFocus:null} maxZoom={personalOnly?256:8} compact hideZoom zoom={waveformZoom} onZoom={setWaveformZoom} analysis={analysis ?? curatedPreview} sourceUrl={curatedMusic.find(track=>track.url===candidateUrl)?.fileUrl} placeholder={file ? (loudnessStatus.startsWith("Audio analysis unavailable") ? "Waveform unavailable" : "Analyzing source waveform…") : "Choose a stereo track to view its waveform"} position={position} duration={duration} passage={pair ? passage : null} passageActive={!!passageRun} onPassageChange={comparisonComplete ? undefined : changeSelectedPassage} onSeek={seconds => { if (levelMatchPassage && passage) seconds = Math.max(passage.start, Math.min(passage.end, seconds)); cancelPassage(); if (loopSection && passage && (seconds < passage.start || seconds >= passage.end)) setLoopSection(false); closeInterval(); if (audioRef.current) audioRef.current.currentTime = seconds; setPosition(seconds);if(personalOnly)setWaveformFocus(seconds); }} dynamicRange={dynamicRange} onDynamicRangeChange={updateDynamicRange} dynamicSliderEnabled={testMode === "open" && dynamicSliderEnabled} dynamicRangeDisabled={dynamicRangeUnavailable} /><audio ref={audioRef} crossOrigin="anonymous" preload="auto" onCanPlay={() => setAudioReady(true)} onEmptied={() => setAudioReady(false)} onPlay={() => {setupEngine();if (!preparePlaybackFit()) { const held = audioRef.current; if (held && !held.paused && !queuedPlayRef.current) queuePlayback(false); held?.pause(); return; } const audio = audioRef.current; if (levelMatchPassage && passage && audio && (audio.currentTime < passage.start || audio.currentTime >= passage.end)) audio.currentTime = passage.start; void engine.current?.context.resume();onPlaybackChange?.(true);}} onPlaying={() => {startInterval();setIsPlaying(true);onPlaybackChange?.(true);}} onPause={() => {if(passageRunRef.current && !passageRunRef.current.transitioning && audioRef.current?.paused) cancelPassage(); closeInterval();setIsPlaying(false);onPlaybackChange?.(false);}} onWaiting={() => {closeInterval();setIsPlaying(false);onPlaybackChange?.(false);}} onTimeUpdate={() => {
      const audio = audioRef.current;
      if (!audio) return;
      if (!audio.paused && !loopAtSectionEnd(audio) && (freeListening || levelMatchPassage) && isPlaying) startInterval();
      if (!audio.seeking) lastPlaybackPosition.current = audio.currentTime;
      setPosition(audio.currentTime);
    }} onSeeking={() => {closeInterval(lastPlaybackPosition.current);setIsPlaying(false);onPlaybackChange?.(false);}} onSeeked={() => {startInterval();const playing=!!audioRef.current && !audioRef.current.paused;setIsPlaying(playing);onPlaybackChange?.(playing);}} onEnded={() => {const audio = audioRef.current; if (audio && loopAtSectionEnd(audio)) { void audio.play().catch(() => {}); return; } closeInterval();setIsPlaying(false);onPlaybackChange?.(false);if(passageRunRef.current) void completePassageSide();}} onError={() => { setAudioReady(false); cancelPassage(); if (!mediaRecovery.current?.handleError()) setSourceError(audioRef.current?.error?.code === 2 ? "The audio connection was interrupted. Press Play to try again." : "This browser could not play the selected audio format."); }} onLoadedMetadata={() => { const seconds = audioRef.current?.duration; const valid = seconds && Number.isFinite(seconds) ? seconds : null; setDuration(valid ?? 0);setPosition(0);setMeta(old => ({ ...old, duration: valid, bitrate: old.bitrate ?? (valid && file ? Math.round(file.size * 8 / valid) : null) })); }} /></div>

    <div className="waveform-time-row" aria-label="Playback time"><span>{clock(position)}</span><span aria-hidden="true"> / </span><span>{clock(duration)}</span></div>
    <div className="playback-topbar song-panel">
      <div className="song-copy"><span className="mini-label">{sourceError ? file ? "COULDN’T PLAY" : "CHOOSE MUSIC" : isPlaying ? "NOW PLAYING" : file && !duration ? "LOADING…" : file ? "SELECTED SONG" : "NO SONG SELECTED"}</span>
        <h2>{file ? musicDisplayTitle(meta.songTitle || selectedPoolTrack?.title || file.name) : "No song selected"}</h2>
        <p>{meta.songArtist || selectedPoolTrack?.artist || (file ? "Artist unavailable" : sourceError ? !personalOnly&&testMode==="blind" ? "Review the music source." : "Review the music source or choose another song." : testMode === "open" && openMusicSource === "pool" || testMode === "blind" ? "Press Play music for a pool song." : "Choose a stereo song from your device.")}</p>
      </div>
      <div className="song-actions">{testMode==="open"&&openMusicSource==="pool"&&<button type="button" title="Load and play another song" onClick={()=>void chooseRandomSample("random",true)}>Another song</button>}{songActions}<button type="button" ref={chooserButton} aria-expanded={chooserOpen} aria-controls={chooserId} onClick={()=>setChooserOpen(value=>!value)}>{!personalOnly&&testMode==="blind"?"Music source":"Change music"}</button></div>
      <div className="alpha-source-strip song-meta" role="group" aria-label="Selected audio source specifications"><span>{file ? meta.audioFormat || "Audio" : "No track loaded"}</span><span>{meta.sampleRate ? `Source ${Math.round(meta.sampleRate / 100) / 10} kHz` : "Source rate unavailable"}</span><span>{file ? sourceBitrateLabel(bitrateDetails, meta.bitrate, file, duration, sourceKindRef.current === "curated",position) : "Files stay on your device"}</span>{file&&<span>{displayedLoudness}</span>}<span className="waveform-source-caption">Left / Right channels · waveform shows the original audio without EQ</span></div>
      {dynamicsAdjusted && analysis && <p className="music-meta">Dynamics preview · {dynamicsExpanding ? "expansion" : "compression"} · peak spread {spreadChange.toFixed(1)} dB · {dynamicReduction===null||dynamicOutputGain===null?"Waiting for audio processor…":`reduction ${dynamicReduction.toFixed(1)} dB · net gain ${dynamicOutputGain.toFixed(1)} dB`}</p>}
      <section id={chooserId} className="music-chooser" aria-label="Choose music" hidden={!chooserOpen} onKeyDown={event=>{if(event.key==="Escape"&&!event.defaultPrevented&&!(event.target as HTMLElement).closest("select,[role=listbox],[role=combobox]")){event.preventDefault();event.stopPropagation();closeChooser();}}}>
        <h3>Choose music</h3><p className="music-meta">{!personalOnly&&testMode==="blind"?"Blind tests pick a random Listening Pool song for each comparison. Changing the research source starts a fresh test.":!personalOnly&&testMode==="bring"?"Changing between the Listening Pool and Bring Your Own asks you to start a fresh test. Choosing an audio file applies immediately and resets listening time.":"Changes apply immediately. Changing music stops playback and resets listening time for this comparison."} Done closes these controls; it does not undo your changes.</p>
    {personalOnly&&sourceControls&&<div className="personal-playback-source">{sourceControls}</div>}
    {(!personalOnly || testMode === "bring") && <div className="source-controls">{!personalOnly&&sourceControls}<div className="sample-row" hidden={testMode === "bring" || personalOnly}><p className="music-meta">{sourceKindRef.current === "curated" && candidateUrl && <><span className="pool-community-rank" title="Current community Upvote/Downvote standings, using the same ranking as the Listening Pool page. Unrated recordings have no position.">Listening Pool · {poolRankText}</span><span className="pool-song-separator"> — </span></>}{sampleStatus}</p>{testMode === "open" && <label className="sample-choice playback-source-choice"><span>Music Source</span><select aria-label="Playback music source" value={openMusicSource} onChange={event=>changeOpenMusicSource(event.target.value as "pool"|"own")}><option value="pool">Listening Pool</option><option value="own">Use Your Music</option></select></label>}{testMode==="open"&&openMusicSource==="own"&&samples.length>0&&<label className="sample-choice"><span>Folder song</span><select aria-label="Choose song from your folder" value={sampleChoice} onChange={event=>{setSampleChoice(event.target.value);void chooseRandomSample(event.target.value);}}><option value="random">Random song from folder</option>{samples.map((sample,index)=><option key={`${sample.name}-${index}`} value={String(index)}>{sample.name}</option>)}</select></label>}</div>
    {(testMode === "bring" || testMode === "open" && openMusicSource==="own") && <div className="music-source-row">{testMode === "open" && openMusicSource==="own" && <label className="sample-folder" title="Choose Music folder"><input type="file" multiple ref={node => { if (node) node.setAttribute("webkitdirectory", ""); }} onChange={e => void chooseFolder(e.target.files)} /><FolderOpen size={20} aria-hidden="true" /><span className="picker-label">Choose folder</span></label>}<label className="music-upload" title={file?.name ? `Audio file: ${file.name}` : "Choose audio file"}><input type="file" accept="audio/*,.mp3,.wav,.flac,.m4a,.aac,.acc,.ogg,.oga,.opus,.webm,.aif,.aiff,.alac,.wma,.caf,.mka,.mp4" onChange={e => void chooseFile(e.target.files?.[0] ?? null)} /><FileMusic size={20} aria-hidden="true" /><span className="file-label-text">{file?.name ?? (testMode==="open"?"Choose song":"Choose a stereo audio file")}</span></label></div>}</div>}
        {testMode==="open"&&<p className="music-meta">Switching back to the Listening Pool clears the local folder selection. Choose your song or folder again when you return to Use Your Music.</p>}
        <button type="button" className="music-chooser-done" onClick={closeChooser}>Done</button>
      </section>
    </div>{recordingVote}</div>
    {levelMatchPassage ? <p className="music-meta">{fitterLabel(fitter)}. A and B are level-matched on the selected passage.</p> : fixedReferenceProtocol ? <p className="music-meta">Reference protocol · fixed 10-band EQ.</p> : <p className="music-meta">{fitterLabel(fitter)}</p>}{fitNotice && <p className="music-meta" role="status">{fitNotice}</p>}{levelMatchError && <p className="music-meta" role="alert">{levelMatchError}</p>}
    <div className="playback-hotkey-row"><ShortcutScopeSelect/><details className="playback-key-guide"><summary>Show keys</summary><div className="alpha-playback-shortcuts">
      <span className="playback-shortcut-hints">
        <span className="playback-shortcut-hint"><kbd>Space</kbd> play / pause</span>
        <span className="playback-shortcut-hint"><kbd>1</kbd> A / <kbd>2</kbd> B</span>
        <span className="playback-shortcut-hint"><kbd>S</kbd> switch</span>
        <span className="playback-shortcut-hint"><kbd>←</kbd> / <kbd>→</kbd> seek 0.25s</span>
        <span className="playback-shortcut-hint"><kbd>Shift</kbd> + arrow seek 1s</span>
      </span>
    </div></details></div>
    {comparisonNotes}
    <details className="playback-privacy music-details"><summary><span>{personalOnly ? "Personal results save locally. Sharing and Sync follow your choices." : "Your audio stays in this browser. Song detail sharing is optional."}</span><span className="playback-privacy-label">Playback privacy</span></summary><p>{personalOnly ? "Personal tournament playback. Your target choices and recording references are saved locally, outside public rankings. Future choices are shared only through the private-research or Community Preferences options you explicitly enable. Neither changes Research Rankings. Explicit browser Sync transfers saved progress only when you choose it." : "Audio from your device stays in this browser. Blind votes support public rankings, and approved-target comparisons or descriptions can enter private owner research. Listening segments are saved for every completed comparison. Song tags and file details from music you choose on your device are shared only if you opt in below; audio bytes are never uploaded."}</p></details>

    {personalOnly ? <div className="personal-track-details">{songDetails}<details className="music-details"><summary>File fingerprint &amp; processing</summary><p className="music-meta">A file fingerprint identifies exact file bytes. It is not an audio download or an account credential.</p><p className="music-meta">{file ? `${displayedLoudness} · ${hashing ? "hashing locally…" : meta.sha256 ? `File fingerprint (SHA-256) ${meta.sha256.slice(0, 12)}…` : "hash unavailable"} · ${meta.audioFormat} · ${meta.sampleRate ? `${Math.round(meta.sampleRate / 100) / 10} kHz source rate` : "source sample rate not read"} · ${sourceBitrateLabel(bitrateDetails, meta.bitrate, file, duration, sourceKindRef.current === "curated",position)}` : "Choose a stereo sample, then click A or B."}</p></details></div> : songDetails}
    {testMode === "open" && <details className="audio-stats"><summary>Audio stats · original file</summary>{analysis ? <><div className="audio-stats-grid">
      <span>Integrated loudness <strong>{analysis.integratedLufs.toFixed(1)} LUFS <small>estimated</small></strong></span>
      <span>3-second level spread <strong>{analysis.loudnessSpreadDb === null ? "—" : `${analysis.loudnessSpreadDb.toFixed(1)} dB`}</strong></span>
      <span>Sample peak <strong>{Number.isFinite(analysis.samplePeakDbfs) ? `${analysis.samplePeakDbfs.toFixed(1)} dBFS` : "—"}</strong></span>
      <span>Crest factor <strong>{Number.isFinite(analysis.crestDb) ? `${analysis.crestDb.toFixed(1)} dB` : "—"}</strong></span>
      <span>Stereo correlation <strong>{analysis.stereoCorrelation.toFixed(2)}</strong></span>
      <span>Side / mid level <strong>{Number.isFinite(analysis.sideMidDb) ? `${analysis.sideMidDb.toFixed(1)} dB` : "—"}</strong></span>
      <span>L / R balance <strong>{Number.isFinite(analysis.channelBalanceDb) ? `${analysis.channelBalanceDb.toFixed(1)} dB` : "—"}</strong></span>
      <span>Near-full-scale samples <strong>{analysis.clippedSamples.toLocaleString()}</strong></span>
    </div><p>Measured before EQ or volume matching. The 3-second spread is a descriptive estimate, not certified EBU loudness range. Near-full-scale samples do not by themselves prove audible clipping.</p></> : <p>Choose a stereo track to analyze it locally.</p>}</details>}
    {testMode === "open" && <details className="live-audio-stats audio-diagnostics" aria-label="After-EQ level diagnostics"><summary>After-EQ levels <span>Optional · computed A/B signals</span></summary><p>Both EQ paths are calculated at the current playhead before sample selection. Only the sample marked Playing is audible. These internal mixed-channel estimates include EQ and volume-matching gain; they do not measure your headphones or loudness at your ears.</p><div className="live-stats-grid">{[0, 1].map(branch => <div key={branch} data-live-branch={branch} data-live-audible={isPlaying && side === branch}><strong>Sample {branch ? "B" : "A"}<small className="live-branch-state">{!file ? "No track" : !isPlaying ? "Paused" : side === branch ? "Playing" : "Muted"}</small></strong><span>Peak <b data-live="peak">—</b></span><span>RMS <b data-live="rms">—</b></span><span>Crest <b data-live="crest">—</b></span></div>)}</div></details>}
    {!personalOnly && testMode !== "blind" && <button type="button" className="music-data-settings" onClick={onDataSettings}>Song detail sharing {consent ? "on" : "off"} · Data settings</button>}
    {!personalOnly && <details className="music-details file-identity"><summary>File fingerprint &amp; processing</summary><p className="music-meta">{file ? `${displayedLoudness} · ${hashing ? "hashing locally…" : meta.sha256 ? `File fingerprint (SHA-256) ${meta.sha256.slice(0, 12)}…` : "hash unavailable"} · ${meta.audioFormat} · ${meta.sampleRate ? `${Math.round(meta.sampleRate / 100) / 10} kHz source rate` : "source sample rate not read"} · ${sourceBitrateLabel(bitrateDetails, meta.bitrate, file, duration, sourceKindRef.current === "curated",position)}` : "Choose a stereo sample, then click A or B."}</p></details>}
  {agreement.dialog}
  </section>;
});

export default MusicPanel;
