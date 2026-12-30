"use client";
/* eslint-disable react-hooks/set-state-in-effect -- This body moved unchanged out of the MusicPanel component, where the rule did not report it. The effects reset playback state when the source, mode or fit changes; reworking them would change playback behaviour. */
import {loadFrameRates,scanMp3Source,sourceBitrateAt,type SourceEncoding} from "@/lib/source-encoding";
import sourceCatalog from "@/data/listening-source-details.json";
import {waveformRecordingId} from "@/lib/waveform-peaks";
import { sharingDeclined } from "@/lib/sharing-choice";
import { useConsentPrompt } from "@/components/use-consent-prompt";
import { SHORTCUT_REGION, shortcutDecision } from "@/lib/playback-shortcuts";
import { adminMusicChoices, saveAdminMusicChoice } from "@/lib/admin-test-store";

import { attachMediaRecovery, cancelMediaRecovery } from "@/lib/media-recovery";
import { closeWithDynamics } from "@/lib/close-dynamics";
import { useSiteTheme } from "@/lib/graph-theme";
import { attachPauseFade } from "@/lib/pause-fade";

import {musicDisplayTitle} from "@/lib/music-display";
import { type ForwardedRef, type ReactNode, useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState, useId } from "react";
import type { Point } from "@/lib/curves";
import { intervalStats, selectedPassageIntervals, selectedPassageProgress, shortenIntervals, type Interval } from "@/lib/listening";
import { fitAutoEqAsync } from "@/lib/autoeq-client";
import { midrangeEqTrim } from "@/lib/autoeq";
import { hasFreeLevel, JOINT_FITTER, type FitProvenance, type FitterSettings } from "@/lib/fitter-settings";
import { preparePassageLevelMatch } from "@/lib/blind-eq-audio";
import type { EqPreset } from "@/lib/blind-eq";
import { PASSAGE_LEVEL_MATCH_METHOD, type PassageLevelMatch } from "@/lib/listening-protocol";
import type { AutoEqFit } from "@/lib/autoeq-fit";
import { replaceEqStage, safeGain, watchAudioInterruptions, type EqStage } from "@/lib/eq-playback";
import { channelBalance } from "@/lib/channel-balance";
import { earSetupCode, readEarSetup } from "@/lib/ear-setup";
import { earStage } from "@/lib/ear-setup-audio";
import { useEarSetup } from "@/lib/use-ear-setup";
import type { HeadphoneMeasurement } from "@/lib/measurement";
import type { TrackAnalysis } from "@/lib/loudness";
import { SONG_TOO_LONG, analyzeTrack, songFitsMemory } from "@/lib/own-song";
import type { LoudnessTarget } from "@/lib/personal-playback";
import { curatedSongPeaks } from "@/lib/curated-song-peaks";
import { knownFilePeaks, measureFilePeaks, stopMeasuring } from "@/lib/file-song-peaks";
import { loudestSharedGainDb, matchedTrimsDb } from "@/lib/play-level";
import { listenHeadroomPlayer } from "@/lib/listen-headroom-player";
import { observeListenStream, prepareListenStream } from "@/lib/listen-headroom-download";
import { listenStreamUrl } from "@/lib/listening-audio";
import { START_VOLUME, type SongPeaks } from "@/lib/song-peaks";
import {stablePassageSelection,type StablePassageSelection} from "@/lib/stable-passage";
import { shuffleComparisonPassage, rememberComparisonPassage, comparisonOrder, type PassageShuffleBook, type ComparisonPassage } from "@/lib/comparison-passage";
import { insideLoop, loopAt } from "@/lib/playback-loop";
import { loadCuratedWaveform } from "@/lib/load-curated-waveform";
import { matchSongSuggestion, type SongSuggestion } from "@/lib/song-match";
import { musicCandidates } from "@/lib/music-catalog";
import { musicRotation, musicCommunityRank, playbackTarget, ownSongVotes, rememberedMusicChoices, keepSongVote, rememberAccountVotes, SONG_VOTES_CHANGED, withoutOwnDownvotes, type MusicChoice, type MusicCounts } from "@/lib/music-preferences";
import { listeningPool as curatedMusic } from "@/lib/music-catalog";
import { readDisplayPreferences } from "@/lib/display-preferences";

/** How long Play waits in Open for the peaks of the listener's own song, after a press and without one. Then the song plays at the level that fits any song. */
const PEAKS_WAIT_MS = 10_000, PEAKS_WAIT_UNPLAYED_MS = 30_000;
/** A choice in a round only counts with A and B equally loud, so a round waits longer and does not start without the peaks. */
const ROUND_PEAKS_WAIT_MS = 45_000;
const STILL_MEASURING = "Still measuring your song. Until that is done, A and B may not be equally loud.";
const UNMEASURED_OPEN = "This song could not be measured, so A and B may not be equally loud.";
const UNMEASURED = "This song could not be measured, so A and B may not be equally loud. Press Play to try again, or choose another song.";
/** How long the bars of the live spectrum fall after the music stops. */
const BARS_SETTLE_MS = 600;
/** How long after a pause the sound engine goes on. Then it rests, so that an open page needs no battery. */
const REST_AFTER_MS = 5000;
/** How many stretches of listening a choice may name. The routes for Personal and Community choices take only 16 KB in all. */
const MAX_INTERVALS = 200, MAX_INTERVALS_SMALL = 100;
/** Media seconds between seeking to a passage start and the first position the browser reports once it plays. */
export const PASSAGE_START_SLACK = .1;
export type MusicContext = {
  passageLevelMatch?: PassageLevelMatch;
  eqFits?: FitProvenance[];
  songTitle: string;
  songArtist: string;
  songAlbum: string;
  recordingId: string; ownDownvoteSkips?: number;
  songChoice?: "picked" | "random"; /** How the headphones were worn and wired; see ear-setup.ts. */ earSetup?: string; sha256: string | null; audioFormat: string | null; sampleRate: number | null; bitrate: number | null; duration: number | null;
  intervals: Interval[];
  heardA: number;
  heardB: number;
  overlapSeconds: number;
  normalizationStatus: string;
  loudnessTarget: string
};
export type MusicPanelHandle = {
  finish: () => (MusicContext & { consent: boolean }) | null;
  snapshot: () => (MusicContext & { consent: boolean }) | null;
  heard: () => [number, number];
  reset: () => void;
  stop: () => void;
  pause: () => void;
  isPlaying: () => boolean;
  isHashing: () => boolean;
  listen: (side: 0 | 1) => Promise<boolean>;
  randomSong: () => Promise<boolean>;
  playPassage: () => Promise<boolean>
};
type MusicVoteSnapshot = {
  byTrack?: MusicCounts;
  mine?: Record<string, MusicChoice>;
  signedIn?: boolean;
  testOnly?:boolean;
  error?: string
};
type Target = { id: string; points: Point[] };

type SourceRate = SourceEncoding & {scanning?:boolean;channels?:number};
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
      if (id === 0x666d7420 && offset + 24 <= view.byteLength) return {
        channels: view.getUint16(offset + 10, true),
        sampleRate: view.getUint32(offset + 12, true),
        bitrate: view.getUint32(offset + 16, true) * 8,
        basis: "byte-rate",
        format:"WAV",
        lossless:[1,3].includes(view.getUint16(offset+8,true))
      };
      offset += 8 + size + size % 2;
    }
    return {};
  }
  if (ascii(0, "fLaC") && bytes.length >= 26 && (bytes[4] & 127) === 0) return {
    channels: ((bytes[20] >> 1) & 7) + 1,
    sampleRate: (bytes[18] << 12) | (bytes[19] << 4) | (bytes[20] >> 4),
    format:"FLAC",
    lossless:true,
    codec:"flac"
  };
  if (format !== "MP3" && !ascii(0,"ID3") && !(bytes[0]===255&&(bytes[1]&224)===224)) return {};
  const start = tagLength(bytes);
  for (let i = start; i < Math.min(bytes.length - 4, start + 4096); i++) {
    if (bytes[i] !== 255 || (bytes[i + 1] & 224) !== 224) continue;
    const version = (bytes[i + 1] >> 3) & 3, layer = (bytes[i + 1] >> 1) & 3;
    const rateIndex = (bytes[i + 2] >> 2) & 3, bitrateIndex = (bytes[i + 2] >> 4) & 15;
    if (version === 1 || layer !== 1 || rateIndex === 3 || bitrateIndex === 0 || bitrateIndex === 15) continue;
    const base = [44100, 48000, 32000][rateIndex];
    const kbps=(version===3
      ? [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]
      : [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[bitrateIndex];
    const sampleRate = version === 3 ? base : version === 2 ? base / 2 : base / 4;
    const mono = (bytes[i + 3] >> 6) === 3;
    const result: SourceRate = { channels: mono ? 1 : 2, sampleRate, bitrate: kbps * 1000, basis: "frame",format:"MP3" };
    // Xing/Info follows Layer III side information; its frame bitrate is not the song average.
    // LAME's method byte distinguishes ABR from other variable-rate encoding.
    const frameEnd = Math.min(
      bytes.length,
      i + Math.floor((version === 3 ? 144 : 72) * kbps * 1000 / sampleRate) + ((bytes[i + 2] >> 1) & 1)
    );
    const tag = i + 4 + (version === 3 ? (mono ? 17 : 32) : (mono ? 9 : 17));
    if (tag + 8 <= frameEnd && (ascii(tag, "Xing") || ascii(tag, "Info"))) {
      result.mode = ascii(tag, "Info") ? "CBR" : "VBR";
      const flags = view.getUint32(tag + 4, false);
      let cursor = tag + 8, frames = 0, size = 0;
      if (flags & 1) { if (cursor + 4 > frameEnd) return result; frames = view.getUint32(cursor, false); cursor += 4; }
      if (flags & 2) { if (cursor + 4 > frameEnd) return result; size = view.getUint32(cursor, false); cursor += 4; }
      if (frames && size) {
        result.bitrate = Math.round(size * 8 * sampleRate / (frames * (version === 3 ? 1152 : 576)));
        result.basis = "average";
      }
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
      if (size && frames) {
        result.bitrate = Math.round(size * 8 * sampleRate / (frames * (version === 3 ? 1152 : 576)));
        result.basis = "average";
      }
    }
    return result;
  }
  return {};
}

/** Bytes of the ID3 tag at the start of a file, which can hold a large cover picture. */
function tagLength(bytes: Uint8Array) {
  if (bytes.length < 10 || bytes[0] !== 73 || bytes[1] !== 68 || bytes[2] !== 51) return 0;
  return 10 + ((bytes[6] & 127) << 21) + ((bytes[7] & 127) << 14) + ((bytes[8] & 127) << 7) + (bytes[9] & 127);
}
/** How many channels a file says it has, or undefined where only decoding can tell. */
async function headerChannels(file: File) {
  const format = file.name.split(".").pop()!.toUpperCase();
  if (!["MP3", "WAV", "FLAC"].includes(format)) return undefined;
  const read = (at: number) => file.slice(at, at + 65536).arrayBuffer();
  const header = await read(0), tag = tagLength(new Uint8Array(header));
  return sourceDetails(tag ? await read(tag) : header, format).channels;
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

export type MusicPanelProps = {
  fixedReferenceProtocol?: boolean;
  levelMatchPassage?: boolean;
  freeListening?: boolean;
  fitterSettings?: FitterSettings;
  passageHistory?: PassageShuffleBook;
  beforePlayback?:()=>boolean;
  sourceControls?: ReactNode;
  compareControls?: ReactNode;
  choiceControls?: ReactNode;
  comparisonNotes?: ReactNode;
  songActions?: ReactNode;
  musicChooserOpen?:boolean;
  onMusicChooserOpenChange?:(open:boolean)=>void;
  pair: [string, string] | null;
  testMode: "blind" | "bring" | "open";
  loudnessTarget: LoudnessTarget;
  targets: Target[];
  suggestions: SongSuggestion[];
  personalOnly?: boolean;
  excludedRecordingIds?: string[];
  includedRecordingIds?: string[];
  measurement?: HeadphoneMeasurement;
  consent: boolean;
  onDataSettings?: () => void;
  onPassagePlay?: () => void;
  passageControlsHostId?: string;
  comparisonComplete?: boolean;
  onConsentChange?: (enabled: boolean) => void;
  onSideChange: (side: 0 | 1) => void;
  onHeard: (seconds: [number, number]) => void;
  onPlaybackChange?: (playing: boolean) => void;
  onSourceReadyChange?: (ready: boolean) => void;
  onListenShortcut?: (side: 0 | 1) => unknown;
  retainedFile?: File | null;
  onFileChosen?: (file: File | null) => void
};
// Where the engine finds the curve canvases, level meters and live-level readouts it paints. The pages render
// those outside the player, so the default is the whole document; a page that hosts its own passes its container.
export type MusicEngineOptions = { surfaces?: () => Pick<ParentNode, "querySelector"> | null };

// The player engine: audio graph, EQ fit, passage runs, listening evidence, music source and song ratings.
// It renders nothing. A view calls it once and draws the controls from what it returns.
export function useMusicEngine(props: MusicPanelProps, ref: ForwardedRef<MusicPanelHandle>, options?: MusicEngineOptions) {
  const surfacesRef = useRef(options?.surfaces);
  surfacesRef.current = options?.surfaces;
  const surfaceRoot = (): Pick<ParentNode, "querySelector"> => surfacesRef.current?.() ?? document;
  const {
    fixedReferenceProtocol = false,
    levelMatchPassage = false,
    freeListening = false,
    fitterSettings,
    passageHistory,
    beforePlayback,
    musicChooserOpen,
    onMusicChooserOpenChange,
    pair,
    testMode,
    loudnessTarget,
    targets,
    suggestions,
    personalOnly = false,
    excludedRecordingIds = [],
    includedRecordingIds,
    measurement,
    consent,
    passageControlsHostId,
    comparisonComplete = false,
    onSideChange,
    onHeard,
    onPlaybackChange,
    onSourceReadyChange,
    onListenShortcut,
    retainedFile = null,
    onFileChosen
  } = props;
  const [passageHost, setPassageHost] = useState<HTMLElement | null>(null);
  useEffect(
    () => { setPassageHost(passageControlsHostId ? document.getElementById(passageControlsHostId) : null); },
    [passageControlsHostId]
  );
  const fitter: FitterSettings = fixedReferenceProtocol ? REFERENCE_FITTER : fitterSettings ?? JOINT_FITTER;
  const audioRef = useRef<HTMLAudioElement>(null);
  const [localChooserOpen,setLocalChooserOpen]=useState(false);
  const chooserOpen=musicChooserOpen??localChooserOpen;
  function setChooserOpen(next:boolean|((previous:boolean)=>boolean)){
    const value=typeof next==="function"?next(chooserOpen):next;
    setLocalChooserOpen(value);
    onMusicChooserOpenChange?.(value);
  }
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
      onFailure: () => {
        // A song that hangs still counts as playing for the browser. Paused, the next press on Play starts it.
        audio.pause();
        setSourceError("The audio connection was interrupted. Press Play to try again.");
      },
    });
    mediaRecovery.current = recovery;
    const giveWay = () => cancelMediaRecovery(audio);
    window.addEventListener("yy-jukebox-start", giveWay);
    return () => { window.removeEventListener("yy-jukebox-start", giveWay); recovery.dispose(); mediaRecovery.current = null; };
  }, []);

  const engine = useRef<{
    context: AudioContext;
    sourceAnalyser: AnalyserNode;
    dynamicInput: GainNode;
    /** How often the file of the Dynamics slider did not arrive, and whether it is missing now. */
    dynamicsFailures?: number;
    dynamicsMissing?: boolean;
    dynamics: AudioWorkletNode | null;
    stages: EqStage[];
    eqInput: AudioNode;
    fitKey?: string;
    fitPromise?: Promise<AutoEqFit[]>;
    fitAbort?: AbortController;
    fits?: AutoEqFit[];
    fitReady?: boolean;
    fitReadyAt?: number;
    stopInterruptions?: () => void;
    /** The context was suspended here because the song is paused, not by the browser. */
    resting?: boolean;
    balanceConvolvers: ConvolverNode[];
    balanceKey?: HeadphoneMeasurement;
    balanceCustomAllowed?: boolean;
    balanceBoostDb: number;
    balanceImpulses?: [Float32Array, Float32Array];
    /** The impulses by the side of the song that plays through them. The same pair as long as nothing changes. */
    songImpulses?: [Float32Array, Float32Array];
    songSwapped?: boolean;
    headroom: ReturnType<typeof listenHeadroomPlayer>;
    sideTrims: GainNode[];
    decodedSource?: { file: File; decoded: Promise<AudioBuffer> };
    /** The peaks A and B were last matched with, for which song and loudness setting. */
    matched?: { source: number; loudness: LoudnessTarget; peaks: SongPeaks | undefined };
    analysers: AnalyserNode[];
    gates: GainNode[];
    preamp: GainNode;
    transitionGain: GainNode;
    fade?: ReturnType<typeof attachPauseFade>;
    volumeGain: GainNode
  }
    | null>(
    null
  );
  const dynamicRangeRef = useRef(0);
  const waveFrame = useRef<number | null>(null);
  const waveLevels = useRef([new Float32Array(72),new Float32Array(72)]);
  const wavePaintAt = useRef<number | null>(null);
  const waveSettledAt = useRef(0);
  const liveReadAt = useRef(0);
  const urlRef = useRef<string | null>(null);
  const hashSerialRef = useRef(0);
  const sourceSerialRef = useRef(0);
  const playbackRequestRef = useRef(0);
  /** For the sound engine, which outlives the render it was made in: the passage of now, not of then. */
  const startIntervalRef = useRef(() => {});
  const restTimer = useRef<number | undefined>(undefined);
  const curatedFetchRef = useRef(0);
  // The samples of the library song in use. Playback streams the song; only level matching and the analysis need them.
  const librarySong = useRef<{ request: AbortController; load: () => void; failed: boolean } | null>(null);
  const [analysisWanted, setAnalysisWanted] = useState(false);
  const folderSerialRef = useRef(0);
  const curatedIndexRef = useRef(-1);
  const curatedQueueRef = useRef<number[]>([]);
  const [adminTestOnly,setAdminTestOnly]=useState(false);
  const [musicCounts, setMusicCounts] = useState<MusicCounts>({});
  const [musicChoices, setMusicChoices] = useState<Record<string, MusicChoice>>({});
  const [musicVotesReady, setMusicVotesReady] = useState(false);
  const agreement = useConsentPrompt("Your rating works either way. Shared ratings also count in the community ranking.");
  const [musicSignedIn, setMusicSignedIn] = useState(false);
  const [musicSaving, setMusicSaving] = useState(false);
  const [musicVoteMessage, setMusicVoteMessage] = useState("");
  const [candidateUrl, setCandidateUrl] = useState<string | null>(null);
  const selectedPoolTrack = curatedMusic.find(track => track.url === candidateUrl);
  // The community reference songs stay at the level their earlier rounds were heard at.
  const requestedLoudness: LoudnessTarget = testMode === "open" || personalOnly ? loudnessTarget : fixedReferenceProtocol ? "-16" : "max";
  const sharedPlaybackTarget = requestedLoudness === "off" || requestedLoudness === "max"
    ? null
    : playbackTarget(
      selectedPoolTrack
        ? curatedMusic.filter(track => (track.songFamily || track.url) === (selectedPoolTrack.songFamily || selectedPoolTrack.url))
        : [],
      Number(requestedLoudness)
    );
  const includedRecordingIdsRef = useRef(includedRecordingIds);
  includedRecordingIdsRef.current = includedRecordingIds;
  const excludedRecordingIdsRef = useRef(excludedRecordingIds);
  excludedRecordingIdsRef.current = excludedRecordingIds;
  const onFileChosenRef = useRef(onFileChosen);
  onFileChosenRef.current = onFileChosen;
  const candidateUrlRef = useRef(candidateUrl);
  candidateUrlRef.current = candidateUrl;
  // The listener's own song votes, for their own rotation only (see ownDownvotes below).
  // Private test ratings stay out of it: they never change what plays.
  const musicChoicesRef = useRef(musicChoices);
  musicChoicesRef.current = adminTestOnly ? {} : musicChoices;
  const musicVotesReadyRef = useRef(musicVotesReady);
  musicVotesReadyRef.current = musicVotesReady;
  const musicVoteRequest = useRef(0);
  /** Ratings the server has. One that is taken back while sharing is off stays there. */
  const sharedMusicVotes = useRef<Record<string, MusicChoice>>({});
  async function refreshMusicVotes() {
    const request = ++musicVoteRequest.current;
    const response = await fetch("/api/music-votes", { cache: "no-store" });
    const result = await response.json() as MusicVoteSnapshot;
    if (request !== musicVoteRequest.current) return;
    if (!response.ok) throw new Error(result.error || "Could not load music choices.");
    setMusicCounts(result.byTrack ?? {});
    setAdminTestOnly(result.testOnly===true);
    sharedMusicVotes.current = result.mine ?? {};
    if (result.signedIn && !result.testOnly) rememberAccountVotes(result.mine);
    setMusicChoices(result.testOnly?adminMusicChoices():ownSongVotes(result.mine, Boolean(result.signedIn) && !sharingDeclined()));
    setMusicSignedIn(Boolean(result.signedIn));
    setMusicVotesReady(true);
    setMusicVoteMessage("");
  }
  useEffect(() => {
    // Read community standings in every mode. Community tallies never reach the sampler; only the listener's own
    // downvotes take songs out of their own rotation.
    const refresh = () => {
      void refreshMusicVotes().catch(() => { setMusicVotesReady(false); setMusicVoteMessage("Music votes unavailable."); });
    };
    const refreshVisible = () => { if (document.visibilityState === "visible") refresh(); };
    refresh();
    const timer = window.setInterval(refreshVisible, 60_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("yinyang-data-changed", refresh);
    window.addEventListener(SONG_VOTES_CHANGED, refresh);
    const requests = musicVoteRequest;
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("yinyang-data-changed", refresh);
      window.removeEventListener(SONG_VOTES_CHANGED, refresh);
      requests.current++;
    };
  }, [candidateUrl]);
  const poolCommunityRank = useMemo(
    () => candidateUrl ? musicCommunityRank(musicCandidates, musicCounts, candidateUrl) : null,
    [candidateUrl, musicCounts]
  );
  const poolRankText = !musicVotesReady
    ? musicVoteMessage === "Music votes unavailable." ? "Community rank unavailable" : "Loading community rank…"
    : poolCommunityRank
      ? `Community rank #${poolCommunityRank.position} of ${poolCommunityRank.total} rated`
      : "Not ranked yet · no community votes";
  async function voteForMusic(choice: MusicChoice | null, answered?: boolean) {
    if (!candidateUrl || musicSaving) return;
    if (!adminTestOnly) {
      // Either answer to the sharing question saves the rating: for everyone's ranking, or for this listener only.
      if (answered === undefined && musicSignedIn) { await agreement.ask(shared => void voteForMusic(choice, shared)); return; }
      if (!answered) {
        const next = keepSongVote(sharedMusicVotes.current, candidateUrl, choice);
        if (next) {
          setMusicChoices(next);
          setMusicVoteMessage(choice ? "Rated. Saved for you only."
            : sharedMusicVotes.current[candidateUrl] ? "Removed here. Your shared rating stays until you delete it in My Data." : "Rating removed.");
        }
        else setMusicVoteMessage("This browser could not save the rating.");
        return;
      }
    }
    if(adminTestOnly){
      try{
        setMusicChoices(saveAdminMusicChoice(candidateUrl,choice));
        setMusicVoteMessage("Private test rating saved locally · community rank unchanged.");
      }catch(error){setMusicVoteMessage(error instanceof Error?error.message:"Local test could not be saved.");}
      return;
    }
    const votingUrl = candidateUrl;
    musicVoteRequest.current++;
    setMusicSaving(true);
    setMusicVoteMessage("");
    try {
      const response = await fetch("/api/music-votes",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ trackUrl: candidateUrl, choice }),
          cache: "no-store"
        }
      );
      const result = await response.json() as MusicVoteSnapshot;
      if (!response.ok) throw new Error(result.error || "Could not save music choice. Try again.");
      musicVoteRequest.current++;
      setMusicCounts(result.byTrack ?? {});
      setMusicVotesReady(true);
      sharedMusicVotes.current = result.mine ?? {};
      setMusicChoices(result.mine ?? {});
      rememberAccountVotes(result.mine, votingUrl);
      // A vote never changes the song that is playing or anyone else's rotation. The listener's own downvote
      // takes the song out of their own later picks.

      if (candidateUrlRef.current === votingUrl) setMusicVoteMessage(choice ? "Music choice saved." : "Music choice cleared.");
    } catch (error) {
      if (candidateUrlRef.current === votingUrl) setMusicVoteMessage(
        error instanceof Error ? error.message : "Could not save music choice. Try again."
      );
    }
    finally { setMusicSaving(false); }
  }
  const measuredLufsRef = useRef<number | null>(null);
  const [songPeaks, setSongPeaks] = useState<SongPeaks | undefined>();
  // The song whose peaks are measured, or no longer waited for, and the song that was heard last.
  const [peaksSettled, setPeaksSettled] = useState(0);
  const [peaksProblem, setPeaksProblem] = useState<{ source: number; text: string; retry?: "wait" | "measure" } | null>(null);
  // The song that was decoded for its peaks last.
  const decodedSourceRef = useRef(0);
  const heardSourceRef = useRef(0);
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
  const comparisonCompleteRef = useRef(comparisonComplete);
  comparisonCompleteRef.current = comparisonComplete;
  const [file, setFile] = useState<File | null>(null);
  // Another song ends the measurement of the one before. Leaving the page does not: the next Personal pair waits for it.
  const measuredFileRef = useRef<File | null>(null);
  useEffect(() => {
    const before = measuredFileRef.current;
    measuredFileRef.current = file;
    if (before && before !== file) stopMeasuring(before);
  }, [file]);
  const sourceKindRef = useRef<"curated" | "uploaded" | null>(null);
  const [samples, setSamples] = useState<File[]>([]);
  const [sampleChoice, setSampleChoice] = useState("random");
  const [openMusicSource,setOpenMusicSource]=useState<"pool"|"own">("pool");
  useEffect(() => {
    if (testMode === "open" && requestedLoudness === "max" && openMusicSource === "pool" && !levelMatchPassage)
      void prepareListenStream();
  }, [testMode, requestedLoudness, openMusicSource, levelMatchPassage]);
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
  // Undefined while the outline of a library song is on its way.
  const [curatedPreview, setCuratedPreview] = useState<Pick<TrackAnalysis, "waveform"> | null | undefined>(null);
  const [bitrateDetails, setBitrateDetails] = useState<SourceRate>({});
  const [meta, setMeta] = useState<Omit<MusicContext, "intervals"
    | "heardA" | "heardB" | "overlapSeconds" | "normalizationStatus" | "loudnessTarget" | "eqFits">>({
    songTitle: "",
    songArtist: "",
    songAlbum: "",
    recordingId: "",
    sha256: null,
    audioFormat: null,
    sampleRate: null,
    bitrate: null,
    duration: null
  });
  const [hashing, setHashing] = useState(false);
  const [side, setSide] = useState<0 | 1>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const lastPlaybackPosition=useRef(0);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  useEffect(() => { onSourceReadyChange?.(!!file && duration > 0); }, [file, duration, onSourceReadyChange]);
  const [volume, setVolume] = useState(START_VOLUME);
  const [volumeOpen, setVolumeOpen] = useState(false);
  useEffect(
    () => {
      const current = engine.current;
      if (current) current.volumeGain.gain.setTargetAtTime(volume, current.context.currentTime, .01);
      wakeEngine();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Waking reads current refs; only a new volume changes the sound.
    [volume]
  );
  const [waveformFocus,setWaveformFocus]=useState<number|null>(null);
  const [waveformZoom, setWaveformZoom] = useState(1);
  const [dynamicRange, setDynamicRange] = useState(0);
  const [dynamicSliderEnabled, setDynamicSliderEnabled] = useState(false);
  const [dynamicReduction, setDynamicReduction] = useState<number | null>(null);
  const [dynamicOutputGain, setDynamicOutputGain] = useState<number | null>(null);
  const [dynamicRangeUnavailable, setDynamicRangeUnavailable] = useState(false);
  const dynamicsAdjusted = Math.abs(dynamicRange) >= .0001 && !dynamicRangeUnavailable;
  const dynamicsExpanding = dynamicRange > 0;
  const displayedLoudness = levelMatchPassage
    ? "The selected passage is level-matched after EQ."
    : analysis || selectedPoolTrack && sourceKindRef.current === "curated"
      ? `${selectedPoolTrack && sourceKindRef.current === "curated" ? `${selectedPoolTrack.integrated_lufs.toFixed(1)} LUFS measured` : `Estimated ${analysis!.integratedLufs.toFixed(1)} LUFS`} · ${requestedLoudness === "off" ? "normalization off" : requestedLoudness === "max" ? "as loud as the song allows" : `matching to ${sharedPlaybackTarget?.toFixed(1)} LUFS`}`
      : loudnessStatus;
  // Only the library song that plays loads the bitrate of each of its frames. Files with a constant rate have none.
  useEffect(() => {
    const { frameCount, frameRates, mode, sourceSha256 } = bitrateDetails, id = waveformRecordingId(selectedPoolTrack?.fileUrl ?? "");
    if (!isPlaying || !id || !sourceSha256 || !frameCount || frameRates || mode === "CBR") return;
    void loadFrameRates(id, sourceSha256).then(rates => {
      if (rates) setBitrateDetails(old => old.sourceSha256 === sourceSha256 ? { ...old, frameRates: rates } : old);
    }).catch(() => {});
  }, [isPlaying, bitrateDetails, selectedPoolTrack]);
  const clock = (seconds: number) => Number.isFinite(seconds)
    ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`
    : "0:00";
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
  const passageTrackKey=duration&&file
    ?(sourceKindRef.current==="curated"&&candidateUrlRef.current
      ?`pool:${candidateUrlRef.current}`
      :`file:${file.name}:${file.size}:${file.lastModified}`)
    :"";
  const [automaticSelection,setAutomaticSelection]=useState<StablePassageSelection|null>(null);
  // Select once for a new external recording; later analysis preserves the same selection. A passage drawn before the
  // outline is there would stay, and could be a quiet one.
  useEffect(
    ()=>{
      if(curatedPreview===undefined)return;
      setAutomaticSelection(current=>stablePassageSelection(
        current,
        passageTrackKey,
        duration,
        (curatedPreview??analysis)?.waveform,
        passageBook.get(passageTrackKey)??[]
      ));
    },
    [duration,curatedPreview,analysis,passageTrackKey,passageBook]
  );
  const automaticPassage=automaticSelection?.track===passageTrackKey?automaticSelection:null;
  const passage=passageOverride??automaticPassage?.passage??null;
  const passageRef = useRef(passage);
  passageRef.current = passage;
  const [levelMatch, setLevelMatch] = useState<{
    file: File;
    fits: AutoEqFit[];
    measurement?: HeadphoneMeasurement;
    evidence: PassageLevelMatch
  }
    | null>(
    null
  );
  const [levelMatchFailure, setLevelMatchError] = useState("");
  const waitingForPeaks = !!file && !songPeaks && peaksPending();
  const songProblem = waitingForPeaks && testMode !== "open" && peaksProblem?.source === sourceSerialRef.current ? peaksProblem : null;
  /** Open plays without the peaks when they are late or not coming. Until they are there, the page says what that means. */
  const unevenSong = testMode === "open" && !!file && !songPeaks && requestedLoudness === "max" && !levelMatchPassage
    && sourceKindRef.current === "uploaded" && !waitingForPeaks && peaksProblem?.source === sourceSerialRef.current
    ? peaksProblem.retry === "wait" ? STILL_MEASURING : peaksProblem.retry ? UNMEASURED_OPEN : peaksProblem.text : "";
  // No passage fits such a song, so no listening would count.
  const songTooShort = !freeListening && !fixedReferenceProtocol && !!file && duration > 0 && duration < 5
    ? "This song is shorter than five seconds. Choose a longer one, or turn off Same Passage on Both in the settings." : "";
  const levelMatchError = levelMatchFailure || (songProblem?.text ?? "") || (levelMatchPassage ? songTooShort : "");
  const matchingEvidence = levelMatchPassage && levelMatch && levelMatch.file === file && levelMatch.fits === engine.current?.fits &&
    levelMatch.measurement === measurement && levelMatch.evidence.start === passage?.start && levelMatch.evidence.end === passage?.end
    ? levelMatch.evidence : undefined;
  const passageReady = fitStatus === "ready" && audioReady && (!levelMatchPassage || !!matchingEvidence) && !peaksPending();
  const matchedPlayback = useRef({ enabled: levelMatchPassage, match: matchingEvidence, volume });
  matchedPlayback.current = { enabled: levelMatchPassage, match: matchingEvidence, volume };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- The sampler reads current interval/passage refs; callback identity must not restart its lifetime.
  useEffect(() => { onHeardRef.current(heardNow()); }, [passage?.start, passage?.end]);
  const [shuffleStatus,setShuffleStatus]=useState("");
  useEffect(()=>{
    if(!passageTrackKey||!passage)return;
    passageBook.set(
      passageTrackKey,
      passageOverride?rememberComparisonPassage(passageBook.get(passageTrackKey)??[],passage,duration):automaticPassage?.history??[]
    );
  },[passageTrackKey,passage,passageOverride,automaticPassage,passageBook,duration]);
  function shufflePassage(){
    if(!passage||!passageTrackKey)return;
    const history=rememberComparisonPassage(passageBook.get(passageTrackKey)??[],passage,duration);
    const next=shuffleComparisonPassage(
      duration,
      (curatedPreview??analysis)?.waveform,
      history,
      personalOnly?passage.end-passage.start:5,
      Math.random,
      passage
    );
    if(!next)return;
    passageBook.set(passageTrackKey,next.history);setPassageDone(false);setPassageOverride(next.passage);
    setShuffleStatus(
      next.restarted
        ?"All sections selected. Starting a new shuffled cycle."
        :next.partialOverlap
          ?"Covering remaining new audio; short gaps need some overlap to keep the segment length."
          :"New section selected · active audio favored."
    );
    if(personalOnly)setWaveformFocus((next.passage.start+next.passage.end)/2);
  }
  useEffect(()=>{setShuffleStatus("");},[passageTrackKey]);
  const passageRunRef = useRef<{
    order: [0 | 1, 0 | 1];
    step: number;
    range: ComparisonPassage;
    transitioning: boolean;
    pendingStart: boolean
  }
    | null>(
    null
  );
  const [passageRun, setPassageRun] = useState<{ step: number } | null>(null);
  const [passageDone, setPassageDone] = useState(false);
  const passageTickRef = useRef<() => void>(() => {});
  function cancelPassage() { playbackRequestRef.current++; passageRunRef.current = null; setPassageRun(null); }
  /** What a song plays before a resting engine runs again is lost, so the song waits for it. The press has to unlock both. */
  async function wakeBeforePlay(audio: HTMLAudioElement) {
    // This start is not heard. Its event would raise the pause fade too early, and the real start would click.
    const silent = (event: Event) => event.stopImmediatePropagation();
    audio.addEventListener("play", silent, { capture: true, once: true });
    const unlock = audio.play();
    audio.pause();
    // A song that could not be loaded sends no event here, and the real start must not lose its own.
    void unlock?.catch(() => {}).then(() => audio.removeEventListener("play", silent, true));
    await engine.current!.context.resume();
  }
  async function playContinuous(resume: () => Promise<void>, play: () => Promise<void>) {
    const audio = audioRef.current;
    if (!audio) return false;
    engine.current?.fade?.end();
    const request = ++playbackRequestRef.current, source = sourceSerialRef.current;
    const current = () => audioRef.current === audio && sourceSerialRef.current === source && playbackRequestRef.current === request;
    try {
      // Keep both calls in the user gesture; awaiting resume before play loses
      // playback permission in some browsers.
      if (engine.current?.resting && audio.paused) {
        await wakeBeforePlay(audio);
        if (!current()) return false;
      }
      await Promise.all([resume(), play()]);
      if (!current()) return false;
      setSourceError("");
      return true;
    } catch (error) {
      // pause()/load() deliberately interrupt pending play requests.
      // A song that could not be loaded has already said so.
      if (current() && !audio.error
        && !(error && typeof error === "object" && "name" in error && error.name === "AbortError")) setSourceError(
          "Playback could not start. Check the selected track and browser audio permissions."
        );
      return false;
    }
  }
  function markPlaybackStopped() { setIsPlaying(false); onPlaybackChange?.(false); }
  function pauseMusic() {
    if (audioRef.current) cancelMediaRecovery(audioRef.current);
    const fade = engine.current?.fade;
    if (fade) void fade.pause();
    else audioRef.current?.pause();
  }
  async function playPassageSide(run: NonNullable<typeof passageRunRef.current>) {
    const audio = audioRef.current;
    if (!audio || passageRunRef.current !== run) return;
    run.transitioning = true;
    engine.current?.fade?.end();
    closeInterval(); audio.pause(); selectSide(run.order[run.step]);
    run.pendingStart = true; audio.currentTime = run.range.start; setPosition(run.range.start); setPassageRun({ step: run.step });
    try {
      // Both must start in the tap; Safari can require a gesture for media play.
      if (engine.current?.resting) {
        await wakeBeforePlay(audio);
        if (passageRunRef.current !== run) return;
      }
      await Promise.all([engine.current!.context.resume(), audio.play()]);
      if (passageRunRef.current === run) { run.transitioning = false; setSourceError(""); }
    } catch {
      if (passageRunRef.current === run) {
        cancelPassage();
        audio.pause();
        setSourceError("Passage playback stopped. Press Play both to try again.");
      }
    }
  }
  async function completePassageSide() {
    const run = passageRunRef.current;
    if (!run || run.transitioning) return;
    run.transitioning = true; closeInterval(run.range.end);
    heardRef.current = heardNow(); onHeardRef.current(heardRef.current);
    await engine.current?.fade?.pause(); audioRef.current?.pause();
    if (passageRunRef.current !== run) return;
    if (run.step === 0) { run.step = 1; await playPassageSide(run); }
    else { cancelPassage(); setPassageDone(true); }
  }
  function checkPassageEnd() {
    const audio = audioRef.current, run = passageRunRef.current;
    // Media time, not a wall-clock timeout: buffering never earns progress.
    if (!audio || audio.paused || audio.seeking) return;
    if (run && !run.transitioning && audio.currentTime >= run.range.end) void completePassageSide();
    else if (!run && loopAtSectionEnd(audio)) setPosition(audio.currentTime);
    else if (!run && levelMatchPassage && passage && audio.currentTime >= passage.end) {
      closeInterval(passage.end);
      pauseMusic();
    }
  }
  passageTickRef.current = checkPassageEnd;
  useEffect(
    () => {
      const audio = audioRef.current;
      if (!audio) return;
      let timers: number[] = [];
      const stop = () => { timers.forEach(timer => window.clearInterval(timer)); timers = []; };
      const start = () => {
        stop();
        timers = [
          window.setInterval(() => passageTickRef.current(), 40),
          window.setInterval(() => { if (activeRef.current) onHeardRef.current(heardNow()); }, 250)
        ];
      };
      // Loading another song stops the music without a pause event.
      const events = [["play", start], ["pause", stop], ["emptied", stop]] as const;
      for (const [name, listener] of events) audio.addEventListener(name, listener);
      if (!audio.paused) start();
      return () => {
        stop(); passageRunRef.current = null;
        for (const [name, listener] of events) audio.removeEventListener(name, listener);
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- The sampler reads current interval/passage refs; callback identity must not restart its lifetime.
    []
  );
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
    if (amount) engine.current?.headroom.withdrawBoost();
    dynamicRangeRef.current = amount;
    setDynamicRange(amount);
    setDynamicReduction(null);
    setDynamicOutputGain(null);
    engine.current?.dynamics?.port.postMessage({ amount });
    wakeEngine();
  }

  useEffect(() => {
    if (testMode !== "open") { setDynamicSliderEnabled(false); updateDynamicRange(0); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Only another mode resets the slider; the function reads current refs.
  }, [testMode]);

  function closeInterval(endOverride?:number) {
    const current = activeRef.current, end = endOverride ?? audioRef.current?.currentTime;
    if (current && end !== undefined && Number.isFinite(end) && end > current.start + .05) intervalsRef.current.push({ ...current, end });
    activeRef.current = null;
    heardRef.current = heardNow(); onHeardRef.current(heardRef.current);
  }
  const earSetup = useEarSetup();
  /** The setting while these sounds were heard, or "changed". Empty until something was heard. */
  const heardSetup = useRef("");
  function noteSetup() {
    const now = earSetupCode(readEarSetup());
    heardSetup.current = !heardSetup.current || heardSetup.current === now ? now : "changed";
  }
  useEffect(() => { if (activeRef.current) noteSetup(); }, [earSetup]);
  function startInterval() {
    const matched = matchedPlayback.current;
    const run = passageRunRef.current;
    if (matched.enabled && (!matched.match || matched.volume <= 0 || document.visibilityState !== "visible")) {
      if (run) run.pendingStart = false;
      return;
    }
    if (freeListening && (volume <= 0 || document.visibilityState !== "visible")) return;
    const audio = audioRef.current;
    if (!audio || audio.paused || engine.current?.fade?.active || audio.seeking || activeRef.current || !Number.isFinite(audio.currentTime)
      || engine.current?.context.state !== "running"
      || engine.current?.fitReady === false
      || (engine.current?.fitReadyAt ?? 0) > (engine.current?.context.currentTime ?? 0)) return;
    lastPlaybackPosition.current=audio.currentTime;
    // The A and B buttons start a level-matched passage by seeking to its start, and the browser reports the first
    // position a few milliseconds later. Count from the passage start, as Play both does, or a 5-second passage
    // heard in full adds up to 4.99 seconds and never unlocks the choice.
    const fromPassageStart = !run && levelMatchPassage && !!passage && audio.currentTime >= passage.start && audio.currentTime - passage.start <= PASSAGE_START_SLACK;
    const start = run?.pendingStart ? run.range.start : fromPassageStart ? passage.start : audio.currentTime;
    if (run) run.pendingStart = false;
    activeRef.current = { side: sideRef.current, start, rate: audio.playbackRate };
    noteSetup();
  }
  startIntervalRef.current = startInterval;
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
  useEffect(
    () => {
      const resumeVisibleAudio = () => {
        if (document.visibilityState === "visible" && audioRef.current && !audioRef.current.paused) void engine.current?.context.resume();
      };
      document.addEventListener("visibilitychange", resumeVisibleAudio);
      return () => document.removeEventListener("visibilitychange", resumeVisibleAudio);
    },
    []
  );
  const listenShortcut = useRef<(side: 0 | 1) => unknown>(() => false);
  listenShortcut.current = onListenShortcut ?? listenToSide;
  useEffect(() => {
    const toggleWithSpace = (event: KeyboardEvent) => {
      event.preventDefault(); event.stopPropagation();
      audioRef.current?.closest("[data-player]")?.querySelector<HTMLButtonElement>("[data-player-toggle]")?.click();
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
      const panel = audioRef.current?.closest<HTMLElement>("[data-player]");
      if (!panel || panel.closest("[inert], [hidden]")) return;
      const preferences = readDisplayPreferences();
      const target = event.target instanceof Element ? event.target : null;
      const decision = shortcutDecision(
        target,
        { code: event.code, key: event.key, shiftKey: event.shiftKey },
        {
          scope: preferences.shortcutScope,
          singleKey: preferences.singleKeyShortcuts,
          modalOpen: !!document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]'),
          regionActive: regionActive || (!!target && !!target.closest(SHORTCUT_REGION)),
          mouseFocused: pointerInput && !!target && target === pointerFocused
        }
      );
      if (!decision.run) return;
      if (decision.blurTarget && target instanceof HTMLElement) target.blur();
      const key = event.key.toLowerCase();
      const side = key === "a" || key === "1"
        ? 0
        : key === "b" || key === "2" ? 1 : key === "s" && !event.shiftKey ? (sideRef.current === 0 ? 1 : 0) : null;
      const seek = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      if (event.code === "Space" && !event.shiftKey) { toggleWithSpace(event); return; }
      if (side === null && !seek) return;
      event.preventDefault(); event.stopPropagation();
      if (seek) {
        const audio = audioRef.current; if (!audio || !Number.isFinite(audio.duration)) return;
        cancelPassage(); closeInterval();
        const seconds = Math.max(0, Math.min(audio.duration, audio.currentTime + seek * (event.shiftKey ? 1 : .25)));
        engine.current?.headroom.withdrawBoost();
        audio.currentTime = seconds; setPosition(seconds); if (personalOnly) setWaveformFocus(seconds);
      } else if (side !== null) void listenShortcut.current(side);
    };
    document.addEventListener("pointerdown", trackRegion, true);
    document.addEventListener("focusin", trackRegion, true);
    window.addEventListener("keydown", handlePlaybackShortcut, true);
    return () => {
      window.removeEventListener("keydown", handlePlaybackShortcut, true);
      document.removeEventListener("pointerdown", trackRegion, true);
      document.removeEventListener("focusin", trackRegion, true);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- The interval closer reads current refs; shortcut subscriptions follow personalOnly rather than render callback identity.
  }, [personalOnly]);
  function snapshotIntervals(fullTrack = false) {
    const audio=audioRef.current;
    const rows=[...intervalsRef.current], active=activeRef.current, end=audio?.seeking ? lastPlaybackPosition.current : audio?.currentTime;
    if(active && end!==undefined && Number.isFinite(end) && end>active.start) rows.push({...active,end});
    return fullTrack && !levelMatchPassage ? rows : selectedPassageIntervals(rows, passageRef.current);
  }
  /** What a choice says about the listening. The seconds count all of it, also what a long list leaves out. */
  function heardSummary() {
    const rows = snapshotIntervals(freeListening);
    return { intervals: shortenIntervals(rows, personalOnly || fixedReferenceProtocol ? MAX_INTERVALS_SMALL : MAX_INTERVALS), ...intervalStats(rows) };
  }
  function resetHeard() {
    heardSetup.current = "";
    cancelPassage();
    setPassageDone(false);
    closeInterval();
    intervalsRef.current = [];
    heardRef.current = [0, 0];
    onHeardRef.current([0, 0]);
    startInterval();
  }
  async function listenToSide(next: 0 | 1, reminderChecked = false) {
    if(!reminderChecked&&beforePlayback&&!beforePlayback())return false;
    cancelPassage();
    if (!audioRef.current) return false;
    if (!file) {
      if (testModeRef.current === "bring"
        || testModeRef.current === "open" && openMusicSourceRef.current === "own") {
          setChooserOpen(true);
          setSourceError("Choose a stereo song or folder from your device first.");
          return false;
        }
      selectSide(next);
      return chooseRandomSample("random", true);
    }
    selectSide(next);
    try { setupEngine(); if (!preparePlaybackFit()) { queuePlayback(); return false; } } catch { setSourceError("Could not initialize audio playback."); return false; }
    const audio = audioRef.current;
    engine.current?.headroom?.beforePlay(sourceSerialRef.current);
    return playContinuous(() => engine.current!.context.resume(), () => mediaRecovery.current?.retry() ? Promise.resolve() : audio.play());

  }
  function fitMetadata() {
    const current = engine.current;
    if (!current?.fitReady || !pairTargets?.[0] || !pairTargets[1]) return [];
    const key = JSON.stringify([fitInputs, current.context.sampleRate]);
    if (current.fitKey !== key) return [];
    return current.fits?.map(fit => ({
      method: fit.method,
      bands: fit.bands ?? fit.filters.length,
      filterCount: fit.filters.length,
      rms: fit.rms,
      preamp: fit.preamp,
      engine: fit.engine,
      engineVersion: fit.engineVersion,
      sampleRate: fit.sampleRate
    }))
      ?? [];
  }
  useImperativeHandle(
    ref,
    () => ({
      isHashing: () => hashing,
      heard: heardNow,
      reset: resetHeard,
      stop: () => { clearQueuedPlay(); cancelPassage(); pauseMusic(); },
      pause: () => { clearQueuedPlay(); cancelPassage(); pauseMusic(); },
      playPassage,
      isPlaying: () => !!audioRef.current && !audioRef.current.paused,
      randomSong: async () => { setSampleChoice("random"); return chooseRandomSample("random", true); },
      listen: async next => {if(beforePlayback&&!beforePlayback())return false; return listenToSide(next, true);},
      snapshot: () => ({
        ...meta,
        eqFits: fitMetadata(),
        passageLevelMatch: matchingEvidence,
        normalizationStatus:levelMatchPassage ? (matchingEvidence ? "per-side-passage-lufs" : "pending") : loudnessStatus,
        loudnessTarget:requestedLoudness,
        earSetup: heardSetup.current || earSetupCode(earSetup),
        ...heardSummary(),
        consent: sourceKindRef.current === "curated" || consent
      }),
      finish: () => {
    clearQueuedPlay(); cancelPassage();
    closeInterval(); pauseMusic();
    const heard = heardSummary();
    return {
      ...meta,
      eqFits: fitMetadata(),
      passageLevelMatch: matchingEvidence,
      normalizationStatus:levelMatchPassage ? (matchingEvidence ? "per-side-passage-lufs" : "pending") : loudnessStatus,
      loudnessTarget:requestedLoudness,
      earSetup: heardSetup.current || earSetupCode(earSetup),
      ...heard,
      consent: sourceKindRef.current === "curated" || consent
    };
  } }));
  useEffect(() => {
    if (testMode !== "open") audioRef.current?.pause();
    resetHeard();
    if (testMode === "blind" && pair) void chooseRandomSample("random");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Reset and choose music once per pair/mode; restarting for callback identity would discard current listening evidence.
  }, [pair, testMode]);
  function clearMusicSource(openChooser = true){
    if(openChooser)setChooserOpen(true);
    setSampleStatus("");
    folderSerialRef.current++;
    cancelPassage();
    curatedFetchRef.current++;
    sourceSerialRef.current++;
    engine.current?.headroom?.clear();
    hashSerialRef.current++;
    candidateUrlRef.current=null;
    measuredLufsRef.current=null;
    setSongPeaks(undefined);
    setDuration(0);
    setPassageOverride(null);
    setLoopSection(false);
    setPosition(0);
    sourceKindRef.current=null;
    setCandidateUrl(null);
    setMusicVoteMessage("");
    setMeta({
      songTitle:"",
      songArtist:"",
      songAlbum:"",
      recordingId:"",
      sha256:null,
      audioFormat:null,
      sampleRate:null,
      bitrate:null,
      duration:null
    });
    setBitrateDetails({});
    audioRef.current?.pause();
    markPlaybackStopped();
    if (urlRef.current) {URL.revokeObjectURL(urlRef.current);urlRef.current=null;}
    setFile(null);
    setAnalysis(null);
    setCuratedPreview(null);
    if(audioRef.current){audioRef.current.removeAttribute("src");audioRef.current.load();}
    resetHeard();
    setHashing(false);
    setSourceError("");
    setWaveformZoom(1);
    setWaveformFocus(null);
    setLoudnessStatus("Choose a stereo song to measure loudness.");
  }
  useEffect(
    ()=>{
      if(testMode==="bring")clearMusicSource(!retainedFile);else if(testMode==="open")setOpenMusicSource(sourceKindRef.current==="uploaded"?"own":"pool");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Clear audio only when the source mode changes, never on incidental renders.
    [testMode]
  );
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
  const fitControls = useRef({
    measurement,
    customAllowed: testMode === "open" || personalOnly,
    requestedLoudness,
    songPeaks,
    dynamics: dynamicsAdjusted
  });
  fitControls.current = {
    measurement,
    customAllowed: testMode === "open" || personalOnly,
    requestedLoudness,
    songPeaks,
    dynamics: dynamicsAdjusted
  };
  // Keep the initial A/B match for an own song. A personalized peak scan never gates Play.
  function peaksPending() {
    return requestedLoudness === "max" && !levelMatchPassage && sourceKindRef.current === "uploaded"
      && (peaksSettled !== sourceSerialRef.current || testMode !== "open" && !songPeaks); // Open may have played it unmeasured.
  }
  useEffect(() => {
    if (!file || sourceKindRef.current !== "uploaded") return;
    const source = sourceSerialRef.current, known = knownFilePeaks(file);
    if (known) { setSongPeaks(known); return; }
    if (!waitingForPeaks) return;
    const timer = window.setTimeout(
      () => goWithoutPeaks(source, "Measuring this song takes longer than usual. Press Play to keep waiting, or choose another song.", "wait"),
      testMode !== "open" ? ROUND_PEAKS_WAIT_MS : playQueued ? PEAKS_WAIT_MS : PEAKS_WAIT_UNPLAYED_MS
    );
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- The wait belongs to the song and the press; the function reads current refs.
  }, [file, playQueued, waitingForPeaks, testMode]);
  /** Whether a choice counts here only with A and B equally loud on this song. */
  function roundNeedsPeaks() { return testModeRef.current !== "open" && fitControls.current.requestedLoudness === "max"; }
  /** The peaks of an own song are late or not coming. Open plays it at the level that fits any song. A round says what to do. */
  function goWithoutPeaks(source: number, text: string, retry?: "wait" | "measure") {
    if (matchedPlayback.current.enabled) return;
    setPeaksProblem({ source, text, retry });
    if (!roundNeedsPeaks()) { setPeaksSettled(source); return; }
    clearQueuedPlay();
  }
  // A song chosen while passages were level-matched has no peaks yet when that is switched off.
  useEffect(() => {
    if (!levelMatchPassage && file && sourceKindRef.current === "uploaded" && !knownFilePeaks(file) && decodedSourceRef.current !== sourceSerialRef.current)
      processFileData(file, sourceSerialRef.current, hashSerialRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Only the switch asks for it; a chosen song is measured when it is chosen.
  }, [levelMatchPassage]);
  useEffect(() => { if (isPlaying && !audioRef.current?.paused) heardSourceRef.current = sourceSerialRef.current; }, [isPlaying]);
  function preparePlaybackFit() {
    const current = engine.current;
    if (levelMatchPassage && sourceKindRef.current === "curated" && librarySong.current?.failed) {
      setSourceError(""); setLevelMatchError(""); librarySong.current.load();
      queuedPlayRef.current = { source: sourceSerialRef.current }; setPlayQueued(true);
      return false;
    }
    if (songProblem) {
      if (!songProblem.retry || !file) return false;
      setPeaksProblem(null);
      if (songProblem.retry === "measure") { decodedSourceRef.current = 0; processFileData(file, sourceSerialRef.current, hashSerialRef.current); }
      queuedPlayRef.current = { source: sourceSerialRef.current }; setPlayQueued(true);
      return false;
    }
    if (!current || !pairTargets?.[0] || !pairTargets[1]) { setFitNotice("Choose two targets to prepare playback EQ."); return false; }
    const key = JSON.stringify([fitInputs, current.context.sampleRate]);
    if (current.fitReady && current.fitKey === key && !current.fitAbort?.signal.aborted) {
      // An automatic song change can request Play before the new render has set its gain.
      if (testModeRef.current === "open" && !levelMatchPassage && current.matched?.source !== sourceSerialRef.current) return false;
      return (!levelMatchPassage || !!matchingEvidence) && !peaksPending();
    }
    void applyFit();
    return false;
  }
  function clearQueuedPlay() { queuedPlayRef.current = null; setPlayQueued(false); }
  // Runs inside a Play press that preparePlaybackFit held back. Safari lets media
  // with sound start only during the press, so start and pause the element and
  // resume the context now; startQueuedPlayback can then play it later.
  function queuePlayback(unlock = true) {
    const audio = audioRef.current, current = engine.current;
    if (!audio || !current || !fitInputs || fitStatus === "error" || levelMatchError && !queuedPlayRef.current) return false;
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
    if (!audio || !current || !audio.paused && !audio.error || queued.source !== sourceSerialRef.current || !fitInputs || fitStatus === "error"
      || levelMatchError) { clearQueuedPlay(); return; }
    const key = JSON.stringify([fitInputs, current.context.sampleRate]);
    if (!current.fitReady || current.fitKey !== key || current.fitAbort?.signal.aborted || levelMatchPassage && !matchingEvidence) return;
    if (!levelMatchPassage && current.matched && current.matched.source !== queued.source) return;
    clearQueuedPlay();
    const gain = current.transitionGain.gain;
    gain.cancelScheduledValues(current.context.currentTime);
    gain.setValueAtTime(0, current.context.currentTime);
    gain.linearRampToValueAtTime(1, current.context.currentTime + .18);
    current.headroom?.beforePlay(queued.source, sourceKindRef.current === "curated");
    void playContinuous(() => current.context.resume(), () => mediaRecovery.current?.retry() ? Promise.resolve() : audio.play());
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- Start a queued press once preparation settles; helper identity must not restart playback.
  useEffect(() => { if (queuedPlayRef.current?.source !== sourceSerialRef.current || !peaksPending()) startQueuedPlayback(); }, [playQueued, file, fitInputs, fitPreparation, matchingEvidence, levelMatchError, peaksSettled]);
  async function applyFit() {
    const current = engine.current;
    if (!current || !fitInputs || !pairTargets?.[0] || !pairTargets[1]) return false;
    const applyingSource = sourceSerialRef.current;
    const key = JSON.stringify([fitInputs, current.context.sampleRate]);
    if (current.fitKey !== key || current.fitAbort?.signal.aborted) {
      current.headroom.withdrawBoost();
      current.headroom.clear(applyingSource);
      current.fitAbort?.abort(); current.fitAbort = new AbortController();
      closeInterval(); current.fitReady = false;
      intervalsRef.current = []; heardSetup.current = ""; heardRef.current = [0,0]; onHeardRef.current([0,0]);
      if (!current.fits?.length) {
        current.preamp.gain.cancelScheduledValues(current.context.currentTime);
        current.preamp.gain.setValueAtTime(0, current.context.currentTime);
      }
      current.fitKey = key;
      setFitPreparation(null);
      setFitNotice("Preparing headphone EQ…");
      current.fitPromise = fitAutoEqAsync(
        {
          raw,
          targets: pairTargets.map(t => t!.points),
          kind: "shootout",
          ...(fixedReferenceProtocol ? {bands:10 as const} : fitter),
          headphoneType: measurement?.type,
          sampleRate: current.context.sampleRate
        },
        current.fitAbort.signal
      );
    }
    const controller = current.fitAbort;
    try {
      const fits = await current.fitPromise!;
      if (engine.current !== current || current.fitKey !== key || controller?.signal.aborted || sourceSerialRef.current !== applyingSource
        || current.context.state === "closed") return false;
      wakeEngine();
      const newFit = current.fits !== fits;
      if (newFit) {
        if (levelMatchPassage) audioRef.current?.pause();
        // A fresh, silent graph needs the full EQ from its very first frame.
        const instant = levelMatchPassage || (!current.fits && testModeRef.current === "open" && audioRef.current?.paused);
        fits.forEach((fit, side) => {
          const previous = current.stages[side];
          if (instant) previous?.dispose();
          current.stages[side] = replaceEqStage(
            current.context,
            current.eqInput,
            current.analysers[side],
            fit.filters,
            instant ? undefined : previous
          );
        });
        current.fitReadyAt = current.context.currentTime + (instant ? 0 : .04);
      }
      const { measurement, customAllowed, requestedLoudness, songPeaks: measuredPeaks, dynamics } = fitControls.current;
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
        current.balanceImpulses = balance?.impulses;
        current.balanceKey = measurement;
        current.balanceCustomAllowed = customAllowed;
      }
      const swapped = readEarSetup().swap, impulses = current.balanceImpulses;
      if (balanceChanged || current.songSwapped !== swapped) {
        current.songSwapped = swapped;
        current.songImpulses = impulses && swapped ? [impulses[1], impulses[0]] : impulses;
      }
      const currentTrack = curatedMusic.find(track => track.url === candidateUrlRef.current);
      const family = currentTrack
        ? curatedMusic.filter(track => (track.songFamily || track.url) === (currentTrack.songFamily || currentTrack.url))
        : [];
      const target = requestedLoudness === "off" || requestedLoudness === "max" ? null : playbackTarget(family, Number(requestedLoudness));
      const loudnessGainDb = target !== null && measuredLufsRef.current !== null ? target - measuredLufsRef.current : 0;
      const sourceChanged = current.matched?.source !== applyingSource;
      const monitor = testModeRef.current === "open" && !fixedReferenceProtocol && !levelMatchPassage &&
        requestedLoudness === "max" && !dynamics && !!file && fits.length === 2;
      // The stream can be verified before React commits the selected file.
      // Keep that decode only while the same Open source is still selected.
      if (!monitor) current.headroom.clear(testModeRef.current === "open" ? applyingSource : undefined);
      if (levelMatchPassage) {
        current.preamp.gain.cancelScheduledValues(current.context.currentTime);
        current.preamp.gain.setValueAtTime(10 ** (-Math.max(0, current.balanceBoostDb) / 20), current.context.currentTime);
      } else {
        // In a round, what is heard keeps its match until the next song. Open can start before a song is measured, and then
        // gets the level and the match in one glide: A and B would stay unequal until the next pause otherwise.
        const source = sourceSerialRef.current, open = testModeRef.current === "open", matched = current.matched;
        const heard = heardSourceRef.current === source, playing = heard && audioRef.current?.paused === false;
        const songPeaks = !open && matched?.source === source && matched.loudness === requestedLoudness && !newFit && heard
          ? matched.peaks : measuredPeaks;
        current.matched = { source, loudness: requestedLoudness, peaks: songPeaks };
        // "Loudest" makes A and B equally loud on this song. The other settings keep the way they always aligned the two,
        // at 250 to 2500 Hz, because saved comparisons belong to them.
        const trims = requestedLoudness === "max" ? matchedTrimsDb(songPeaks, fits.map(fit => fit.filters), current.context.sampleRate)
          : fits.map(fit => hasFreeLevel(fit) ? midrangeEqTrim(fit.filters, current.context.sampleRate) : 0);
        const headroom = Math.min(0, ...fits.map((fit, index) => fit.preamp - trims[index]));
        // Changed dynamics move the peaks, so then the level that fits any song is used.
        const loudest = loudestSharedGainDb(
          dynamics ? undefined : open || requestedLoudness !== "max" ? measuredPeaks : songPeaks,
          fits.map((fit, index) => ({ filters: fit.filters, trimDb: trims[index] })),
          current.context.sampleRate,
          headroom - 1
        );
        // A set loudness can ask for more than a dynamic song has room for. The library's targets already leave that room.
        const level = requestedLoudness === "max" ? loudest
          : Math.min(headroom - 1 + loudnessGainDb, sourceKindRef.current === "curated" ? Infinity : loudest);
        const estimatedDb = level - current.balanceBoostDb;
        const library = monitor && sourceKindRef.current === "curated" && currentTrack?.sha256 &&
          catalogSource(currentTrack) && songPeaks && songPeaks === curatedSongPeaks(currentTrack.fileUrl)
          ? { sha256: currentTrack.sha256, url: new URL(listenStreamUrl(currentTrack.fileUrl, currentTrack.sha256), document.baseURI).href,
              seconds: currentTrack.duration, frames48: songPeaks.frames48 }
          : undefined;
        const sharedDb = monitor ? current.headroom.configure({
          source, chains: fits.map(fit => fit.filters), impulses: current.songImpulses, trims,
          estimatedDb, fallbackDb: headroom - 1 - current.balanceBoostDb,
          measuredSong: !!songPeaks?.peak, canRecover: (sourceKindRef.current === "uploaded" || !!library) && !loopSection,
          library, settledAt: current.fitReadyAt,
          current: () => engine.current === current && current.fitKey === key && !controller?.signal.aborted &&
            sourceSerialRef.current === source && testModeRef.current === "open" && !matchedPlayback.current.enabled &&
            fitControls.current.requestedLoudness === "max" && !fitControls.current.dynamics && !dynamicRangeRef.current
        }) : estimatedDb;
        safeGain(
          current.preamp,
          10 ** (sharedDb / 20),
          current.context.currentTime,
          balanceChanged || sourceChanged,
          playing && !newFit ? .4 : .03
        );
        // A side that gets quieter does so first, so that no peak passes the ceiling while the level rises.
        current.sideTrims.forEach((node, index) => safeGain(node, 10 ** (trims[index] / 20), current.context.currentTime, !playing, playing && !newFit ? .4 : .03));
      }
      if (newFit || !current.fitReady || sourceChanged && !levelMatchPassage) {
        current.fits = fits;
        current.fitReady = true;
        setFitPreparation({ key: fitInputs, status: "ready" });
        setFitNotice("");
      }
      return true;
    } catch (error) {
      if (engine.current !== current || current.fitKey !== key || controller?.signal.aborted) return false;
      current.fitReady = false;
      setFitPreparation({ key: fitInputs, status: "error" });
      setFitNotice(error instanceof Error && error.message.startsWith("The EQ engine stopped")
        ? error.message : "Headphone EQ could not be prepared. Check the selected measurement.");
      // What still plays is the EQ of the pair before, under the names of this one.
      pauseMusic();
      return false;
    }
  }
  useEffect(() => {
    if (fitInputs) {
      // Play waits until the peaks are used, not only until they are known.
      const source = sourceSerialRef.current;
      try { setupEngine(); void applyFit().then(() => { if (songPeaks) setPeaksSettled(source); }); }
      catch {
        setFitPreparation({ key: fitInputs, status: "error" });
        setFitNotice("Could not initialize audio playback.");
      }
    } else {
      engine.current?.fitAbort?.abort();
      engine.current?.headroom.clear();
      if (engine.current) engine.current.fitReady = false;
      setFitPreparation(null);
      setFitNotice("");
      audioRef.current?.pause();
    }
  },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Apply the live graph for the listed audio/setup inputs; helper identity must not restart playback.
    [
      fitInputs,
      file,
      measurement,
      loudnessTarget,
      testMode,
      loudnessStatus,
      sharedPlaybackTarget,
      levelMatchPassage,
      songPeaks,
      loopSection,
      dynamicsAdjusted,
      earSetup.swap
    ]
  );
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
      preparePassageLevelMatch(
        decoded,
        presets,
        start,
        end,
        channelBalance(measurement, current.context.sampleRate, false),
        controller.signal
      )
    ).then(({ gains, differenceLu }) => {
      if (controller.signal.aborted || engine.current !== current || current.fits !== fits) return;
      current.sideTrims.forEach((node, index) => node.gain.setValueAtTime(gains[index], current.context.currentTime));
      setLevelMatch({ file, fits, measurement, evidence: { method: PASSAGE_LEVEL_MATCH_METHOD, start, end, differenceLu } });
    }).catch(error => {
      if (!controller.signal.aborted) setLevelMatchError(error instanceof Error && error.message === SONG_TOO_LONG
        ? "This song is too long to match A and B on a passage. Choose a shorter one."
        : "This passage could not be level-matched. Choose another passage or track.");
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Matching is tied to the fitted graph, source file and passage bounds.
  }, [levelMatchPassage, fitInputs, fitStatus, file, measurement, passage?.start, passage?.end, earSetup.swap]);
  useEffect(
    () => {
      return () => {
        // eslint-disable-next-line react-hooks/exhaustive-deps -- Own one animation loop per mounted player; drawing and cleanup read the current engine/DOM refs.
        playbackRequestRef.current++;
        librarySong.current?.request.abort();
        if (waveFrame.current !== null) { cancelAnimationFrame(waveFrame.current); waveFrame.current = null; }
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        engine.current?.fitAbort?.abort();
        engine.current?.headroom.dispose();
        engine.current?.stopInterruptions?.();
        engine.current?.fade?.dispose();
        window.clearTimeout(restTimer.current);
        // Only a running processor can end, and without its end the player stays in memory.
        if (engine.current?.resting) void engine.current.context.resume().catch(() => {});
        if (engine.current) closeWithDynamics(engine.current.context, engine.current.sourceAnalyser, engine.current.dynamics);
      };
    },
    []
  );
  // At rest one picture is enough: for new canvases, and in the colors of a new theme.
  useSiteTheme();
  useEffect(() => { if (waveFrame.current === null) drawWaveforms(); });

  /** What a side's signal is multiplied by on its way to the speakers, before the volume. */
  function sideGain(branch: number) {
    return (engine.current?.preamp.gain.value ?? 1) * (engine.current?.sideTrims[branch]?.gain.value ?? 1);
  }

  function updateLevelMeter(branch: number, analyser: AnalyserNode | undefined, active: boolean) {
    const meter = surfaceRoot().querySelector<HTMLElement>(`[data-meter="${branch}"]`);
    if (!meter) return;
    const clipText = meter.querySelector<HTMLElement>("[data-clip]");
    // The level could tell two hidden sounds apart, so a round shows it only after the vote. Clipping is always shown.
    const shown = testModeRef.current === "open" || comparisonCompleteRef.current;
    const readOut = meter.getAttribute("role") === "meter";
    if (!active || !analyser || !shown) {
      meter.style.setProperty("--level", "0%");
      meter.dataset.level="idle";
      if (readOut) { meter.setAttribute("aria-valuenow","-60"); meter.setAttribute("aria-valuetext","Idle"); }
    }
    if (!active || !analyser) { if(clipText)clipText.hidden=true; return; }
    const samples = new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(samples);
    const gain = sideGain(branch);
    let peak = 0;
    for (const sample of samples) peak=Math.max(peak,Math.abs(sample*gain));
    if (shown) {
      const peakDb=peak>0?20*Math.log10(peak):-Infinity;
      meter.style.setProperty("--level", `${Math.max(0,Math.min(100,(peakDb+60)*100/60))}%`);
      meter.dataset.level=peak>=1?"clip":peak>=.89125?"near":"safe";
      if (readOut) meter.setAttribute("aria-valuenow",String(Math.max(-60,Math.min(0,Math.round(peakDb)))));
      if (readOut) meter.setAttribute("aria-valuetext",peak>=1?"Clipping!":`Peak ${Number.isFinite(peakDb)?peakDb.toFixed(1):"below -60"} dBFS`);
    }
    if(peak>=1)meter.dataset.clipUntil=String(performance.now()+1200);
    if(clipText)clipText.hidden=performance.now()>=Number(meter.dataset.clipUntil||0);
  }

  function updateLiveStats() {
    if (testModeRef.current !== "open" || performance.now() - liveReadAt.current < 150) return;
    liveReadAt.current = performance.now();
    for (let branch = 0; branch < 2; branch++) {
      const analyser = engine.current?.analysers[branch];
      const node = surfaceRoot().querySelector<HTMLElement>(`[data-live-branch="${branch}"]`);
      const audio = audioRef.current;
      if (!node) continue;
      const active = !!analyser && !!audio && !audio.paused && !audio.seeking && !audio.ended;
      if (!active || !analyser) { node.querySelectorAll("[data-live]").forEach(item => { item.textContent = "—"; }); continue; }
      const samples = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(samples);
      const gain = sideGain(branch);
      let peak = 0, sum = 0;
      for (const value of samples) { const sample = value * gain; peak = Math.max(peak, Math.abs(sample)); sum += sample * sample; }
      const rms = Math.sqrt(sum / samples.length);
      const values = {
        peak: peak > 0 ? 20 * Math.log10(peak) : -Infinity,
        rms: rms > 0 ? 20 * Math.log10(rms) : -Infinity,
        crest: peak > 0 && rms > 0 ? 20 * Math.log10(peak / rms) : NaN
      };
      for (const [key, value] of Object.entries(values)) {
        const target = node.querySelector(`[data-live="${key}"]`);
        if (target) target.textContent = Number.isFinite(value) ? `${value.toFixed(1)} dB${key === "crest" ? "" : "FS"}` : "—";
      }
    }
  }

  /** Paints the live spectrum and the meters, and goes on while music plays and until the bars have settled. */
  function drawWaveforms() {
    waveFrame.current = null;
    const now=performance.now(),delta=Math.min(.1,Math.max(0,(now-(wavePaintAt.current??now-1000/60))/1000));wavePaintAt.current=now;
    const mono = document.documentElement.dataset.siteTheme === "mono";
    if (audioRef.current && !audioRef.current.paused && !audioRef.current.ended) waveSettledAt.current = now + BARS_SETTLE_MS;
    const moving = now < waveSettledAt.current;
    let painted = false;
    for (let branch = 0; branch < 2; branch++) {
      const analyser = engine.current?.analysers[branch];
      const spectrum = testModeRef.current === "open" ? analyser : engine.current?.sourceAnalyser;
      const canvas = surfaceRoot().querySelector<HTMLCanvasElement>(`[data-waveform="${branch}"]`);
      const pen = canvas?.getContext("2d");
      if (!canvas || !pen) continue;
      painted = true;
      const audio = audioRef.current;
      const transportPlaying = !!audio && !audio.paused && !audio.seeking && !audio.ended;
      const active = !!spectrum && transportPlaying && sideRef.current === branch;
      canvas.closest(".card")?.classList.toggle("is-playing", active);
      const data = active ? new Uint8Array(spectrum.frequencyBinCount) : null;
      if (data) spectrum!.getByteFrequencyData(data);
      updateLevelMeter(branch, analyser, active);
      const count = 72, levels = waveLevels.current[branch];
      const personalPanel = canvas.closest(".personal-ab") !== null;
      const masked = canvas.closest(".curve-frame")?.classList.contains("blind-masked") || canvas.dataset.fullWidth !== undefined;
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
        const response=moving ? 1-Math.exp(-delta/seconds) : 1;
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
      if (mono) {
        pen.lineTo(plotEnd,y(count-1));
        // Painted for the black ground; on the white one the page inverts the canvas. The chosen pad is filled, so its line is dark.
        const ink = Number(/\d+/.exec(getComputedStyle(canvas).color)?.[0] ?? 255) > 127, white = document.documentElement.dataset.monoGround === "white";
        pen.strokeStyle = !active ? "#8c8c8c" : ink === white ? "#000" : "#fff";
        pen.lineWidth = active ? 3 : 1.5; pen.lineJoin = "round"; pen.lineCap = "butt";
        pen.stroke();
        continue;
      }
      pen.lineTo(plotEnd,y(count-1));
      pen.strokeStyle=active?`rgba(${tint},.98)`:light ? "#82999d" : "rgba(190,210,220,.25)";
      pen.lineWidth=active?2.2:1;pen.lineJoin="round";pen.lineCap="round";
      pen.shadowColor=`rgba(${tint},.5)`;pen.shadowBlur=active && !light ? 7 : 0;pen.stroke();
      pen.shadowBlur=0;pen.lineTo(plotEnd,base);pen.lineTo(plotStart,base);pen.closePath();
      const fill=pen.createLinearGradient(0,0,0,base);
        fill.addColorStop(0,`rgba(${tint},${active ? .2 : 0})`);
        fill.addColorStop(1,`rgba(${tint},${active ? .025 : 0})`);
      pen.fillStyle=fill;pen.fill();
    }
    updateLiveStats();
    if (moving && painted) waveFrame.current = requestAnimationFrame(drawWaveforms);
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
    const sourceAnalyser = context.createAnalyser();
      sourceAnalyser.fftSize = 2048;
      sourceAnalyser.smoothingTimeConstant = .12;
      source.connect(sourceAnalyser);
    const dynamicInput = context.createGain(); sourceAnalyser.connect(dynamicInput);
    const stages: EqStage[] = [], balanceConvolvers: ConvolverNode[] = [], analysers: AnalyserNode[] = [], sideTrims: GainNode[] = [], gates: GainNode[] = [];
    const preamp = context.createGain();
      preamp.gain.value = 0;
      const transitionGain = context.createGain();
      preamp.connect(transitionGain);
      const volumeGain = context.createGain();
      volumeGain.gain.value = volume;
      const fade = attachPauseFade(audioRef.current, context);
      transitionGain.connect(fade.node);
      fade.output.connect(volumeGain);
      volumeGain.connect(earStage(context, "polarity", context.destination).input);
    const splitter = context.createChannelSplitter(2), merger = context.createChannelMerger(2);
    dynamicInput.connect(earStage(context, "swap", splitter).input);
    for (let channel = 0; channel < 2; channel++) {
      const convolver = context.createConvolver(); convolver.normalize = false;
      const unity = context.createBuffer(1, 1, context.sampleRate); unity.getChannelData(0)[0] = 1; convolver.buffer = unity;
      splitter.connect(convolver, channel, 0); convolver.connect(merger, 0, channel); balanceConvolvers[channel] = convolver;
    }
    for (let branch = 0; branch < 2; branch++) {
      const analyser = context.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = .12; analysers.push(analyser);
      stages.push(replaceEqStage(context, merger, analyser, []));
      const trim = context.createGain(); analyser.connect(trim); sideTrims.push(trim);
      const gate = context.createGain();
        gate.gain.value = branch === sideRef.current ? 1 : 0;
        trim.connect(gate);
        gate.connect(preamp);
        gates.push(gate);
    }
    context.addEventListener("statechange", () => {
      if (context.state === "running" && engine.current?.context === context) engine.current.resting = false;
    });
    const stopInterruptions = watchAudioInterruptions(context, () => engine.current?.context === context && !engine.current.resting ? audioRef.current : null, () => {
      cancelPassage();
        closeInterval(lastPlaybackPosition.current);
        markPlaybackStopped();
        setSourceError("Audio was interrupted. Press Play to resume.");
    }, () => startIntervalRef.current());
    engine.current = {
      context,
      sourceAnalyser,
      dynamicInput,
      dynamics: null,
      stages,
      eqInput: merger,
      balanceConvolvers,
      balanceBoostDb: 0,
      headroom: listenHeadroomPlayer(context, audioRef.current, analysers, preamp),
      analysers,
      sideTrims,
      gates,
      preamp,
      transitionGain,
      fade,
      stopInterruptions,
      volumeGain
    };
    if (testModeRef.current === "open") engine.current.headroom.prepareMeter();
    audioRef.current.addEventListener("pause", restWhenPaused);
    restWhenPaused();
    loadDynamics();
  }
  /** Puts the Dynamics slider's part into the engine. A file that did not arrive is asked for again when the next song loads. */
  function loadDynamics(again = false) {
    const current = engine.current;
    if (!current || again && !current.dynamicsMissing) return;
    current.dynamicsMissing = false;
    const { context, sourceAnalyser, dynamicInput } = current;
    if (context.audioWorklet) {
      // The browser remembers an address that failed, so each new try has its own.
      void context.audioWorklet.addModule(`/dynamic-range-worklet.js${again ? `?again=${current.dynamicsFailures}` : ""}`).then(() => {
        if (engine.current?.context !== context || engine.current.dynamics) return;
        if (again) setDynamicRangeUnavailable(false);
        const dynamics = new AudioWorkletNode(context, "target-dynamic-range", { outputChannelCount: [2] });
        dynamics.port.postMessage({ amount: dynamicRangeRef.current });
        dynamics.port.onmessage = event => {
          if (engine.current?.dynamics === dynamics && event.data?.type === "dynamics") {
            setDynamicReduction(Math.max(0, Number(event.data.reductionDb) || 0));
            setDynamicOutputGain(Number(event.data.netGainDb) || 0);
          }
        };
        dynamics.onprocessorerror = () => {
          if (engine.current?.dynamics !== dynamics) return;
          dynamics.disconnect(); sourceAnalyser.connect(dynamicInput); engine.current.dynamics = null;
          setDynamicRangeUnavailable(true); setDynamicSliderEnabled(false); updateDynamicRange(0);
        };
        dynamics.connect(dynamicInput);
        sourceAnalyser.connect(dynamics);
        sourceAnalyser.disconnect(dynamicInput);
        engine.current.dynamics = dynamics;
      }).catch(() => { current.dynamicsMissing = true; current.dynamicsFailures = (current.dynamicsFailures ?? 0) + 1; setDynamicRangeUnavailable(true); setDynamicSliderEnabled(false); updateDynamicRange(0); });
    } else { setDynamicRangeUnavailable(true); setDynamicSliderEnabled(false); updateDynamicRange(0); }
  }
  /** Suspends the sound engine once the song has been paused for a while. Every way to play resumes it. */
  function restWhenPaused() {
    window.clearTimeout(restTimer.current);
    restTimer.current = window.setTimeout(() => {
      const current = engine.current;
      if (!current || !audioRef.current?.paused) return;
      // A press that still waits for its song has unlocked the sound. Safari would ask for another press.
      if (queuedPlayRef.current || passageRunRef.current) { restWhenPaused(); return; }
      if (current.context.state !== "running") return;
      current.resting = true;
      void current.context.suspend().then(() => { if (current.context.state === "running") current.resting = false; }).catch(() => {});
    }, REST_AFTER_MS);
  }
  /** The clock of a resting engine stands still. A change made meanwhile would only glide into place at the next start, so it runs again for a moment. */
  function wakeEngine() {
    const current = engine.current;
    if (!current?.resting) return;
    void current.context.resume().catch(() => {});
    restWhenPaused();
  }
  async function stereoFile(next: File) {
    const channels = await headerChannels(next).catch(() => undefined);
    if (channels) return channels === 2;
    // A song too long to decode here is played without being measured.
    if (!await songFitsMemory(next)) return true;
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
      current.headroom?.beforePlay(sourceSerialRef.current, sourceKindRef.current === "curated");
      void playContinuous(() => current.context.resume(), () => mediaRecovery.current?.retry() ? Promise.resolve() : audio.play());
    } catch { setSourceError("Could not initialize audio playback."); }
  }
  function toggleMusicPlayback() {
    // A second press while a queued start waits for preparation cancels it.
    if (queuedPlayRef.current) { clearQueuedPlay(); return; }
    cancelPassage();
    const audio = audioRef.current;
    if (!audio) return;
    // A song that failed to load still counts as playing for the browser.
    if (audio.error) audio.pause();
    if (audio.paused && beforePlayback && !beforePlayback()) return;
    if (!file) {
      if (testModeRef.current === "bring") { setChooserOpen(true); setSourceError("Choose your own stereo song to play."); }
      else void chooseRandomSample("random", true);
      return;
    }
    if (audio.paused) {
      try {
        setupEngine(); if (!preparePlaybackFit()) { queuePlayback(); return false; }
        engine.current?.headroom?.beforePlay(sourceSerialRef.current);
        void playContinuous(() => engine.current!.context.resume(), () => mediaRecovery.current?.retry() ? Promise.resolve() : audio.play());
      } catch { setSourceError("Could not initialize audio playback."); }
    } else pauseMusic();
  }
  function decodeForLevelMatch(current: NonNullable<typeof engine.current>, file: File) {
    if (current.decodedSource?.file !== file) {
      // Library songs used for matching are short.
      const fits = sourceKindRef.current === "curated" ? Promise.resolve(true) : songFitsMemory(file);
      current.decodedSource = { file, decoded: fits.then(ok => {
        if (!ok) throw new Error(SONG_TOO_LONG);
        return file.arrayBuffer();
      }).then(data => current.context.decodeAudioData(data)) };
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
        const complete=await scanMp3Source(
          {size:next.size,read:async(offset,length)=>new Uint8Array(await next.slice(offset,offset+length).arrayBuffer())},
          ()=>sourceSerial!==sourceSerialRef.current
        );
        if(sourceSerial!==sourceSerialRef.current)return;
        setBitrateDetails(complete??{...details,scanning:false});
        if(complete)setMeta(old=>({...old,sampleRate:complete.sampleRate??old.sampleRate,bitrate:complete.bitrate??old.bitrate}));
      }
    }).catch(() => {});
    const current = engine.current, needsPeaks = sourceKindRef.current !== "curated" && !levelMatchPassage;
    void analyzeTrack(
      next,
      levelMatchPassage && current ? decodeForLevelMatch(current, next) : undefined,
      song => {
      if (sourceSerial !== sourceSerialRef.current) throw new Error("Another song was chosen.");
      if (testModeRef.current === "open" && !matchedPlayback.current.enabled && song.numberOfChannels === 2) {
        engine.current?.headroom.decoded(sourceSerial, song);
      }
      if (!needsPeaks || song.numberOfChannels !== 2) return; // Mono is refused below.
      decodedSourceRef.current = sourceSerial;
      void measureFilePeaks(song, next).then(peaks => {
        if (sourceSerial !== sourceSerialRef.current) return;
        if (peaks) setSongPeaks(peaks); else goWithoutPeaks(sourceSerial, UNMEASURED, "measure");
      });
    }).then(result => {
      if (sourceSerial !== sourceSerialRef.current) return;
      setAnalysis(result);
      // Pool files already have native-source R128 measurements. Browser estimates
      // are descriptive and must not replace those values for normalization.
      if (sourceKindRef.current !== "curated") measuredLufsRef.current = result.integratedLufs;
      setLoudnessStatus(`Estimated ${result.integratedLufs.toFixed(1)} LUFS`);
    }).catch(async error => {
      const tooLong = error instanceof Error && error.message === SONG_TOO_LONG;
      // A song too long to decode still says in its header how many channels it has.
      const channels = tooLong ? await headerChannels(next).catch(() => undefined) : undefined;
      if (sourceSerial !== sourceSerialRef.current) return;
      setAnalysis(null);
      if (channels && channels !== 2 || error instanceof Error && error.message === "Stereo audio required.") {
        clearQueuedPlay();
        clearMusicSource(false);
        onFileChosenRef.current?.(null);
        setSourceError("This browser could not read this as a stereo file. Try another supported audio file with left and right channels.");
        return;
      }
      // A song that was decoded is still being measured.
      if (decodedSourceRef.current !== sourceSerial) {
        if (tooLong) goWithoutPeaks(sourceSerial, "This song is too long to measure, so A and B cannot be made equally loud. Choose a shorter one.");
        else goWithoutPeaks(sourceSerial, UNMEASURED, "measure");
      }
      setLoudnessStatus(tooLong
        ? roundNeedsPeaks() ? "Too long to measure." : "Too long to measure. Playing at a safe level."
        : "Audio analysis unavailable for this track; playback is unadjusted.");
    });
    setHashing(true);
    void (async () => {
      try {
        if (next.size > 300_000_000) throw new Error("File exceeds the 300 MB file-size limit for checking your music.");
        const digest = await crypto.subtle.digest("SHA-256", await next.arrayBuffer());
        const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
        if (hashSerial === hashSerialRef.current) {
          if (sourceSerialRef.current === sourceSerial && sourceKindRef.current === "curated")
            engine.current?.headroom.verifiedFile(sourceSerial, hash);
          setMeta(old => ({ ...old, sha256: hash }));
        }
      } catch { if (hashSerial === hashSerialRef.current) setMeta(old => ({ ...old, sha256: null })); }
      finally { if (hashSerial === hashSerialRef.current) setHashing(false); }
    })();
  }
  async function chooseRandomSample(choice = sampleChoice, autoPlay = false, requestedUrl?:string): Promise<boolean> {
    if (testModeRef.current === "open" && openMusicSourceRef.current === "own" && !samplesRef.current.length) {
      setChooserOpen(true);setSourceError("Choose a stereo song or folder from your device first.");
      return false;
    }
    if(autoPlay&&beforePlayback&&!beforePlayback())return false;
    if (testModeRef.current === "blind" || (choice === "random" && !samplesRef.current.length)) {
      const excluded = new Set(excludedRecordingIdsRef.current);
      if (levelMatchPassage) for (const track of curatedMusic) {
        if (track.duration < 5 || track.duration > MAX_MATCHED_POOL_TRACK_SECONDS) excluded.add(track.url);
      }
      const included = includedRecordingIdsRef.current === undefined ? null : new Set(includedRecordingIdsRef.current);
      // What the test itself rules out. A song the listener asks for by name may still be one they downvoted.
      const ruledOut = new Set(excluded);
      // Songs this listener downvoted leave their own rotation, unless nothing else would be left. The fixed
      // reference protocol keeps every song.
      // ownDownvoteSkips goes with the run's technical details, so analysis can tell narrowed song lists apart.
      let ownDownvoteSkips = 0;
      if (!fixedReferenceProtocol) {
        const usable = curatedMusic.filter(track => !excluded.has(track.url) && (!included || included.has(track.url)));
        const kept = new Set(withoutOwnDownvotes(usable, musicVotesReadyRef.current ? musicChoicesRef.current : rememberedMusicChoices()));
        for (const track of usable) if (!kept.has(track)) excluded.add(track.url);
        ownDownvoteSkips = usable.length - kept.size;
      }
      curatedQueueRef.current = curatedQueueRef.current.filter(index => !excluded.has(curatedMusic[index].url)
        && (!included || included.has(curatedMusic[index].url)));
      if (!curatedQueueRef.current.length) {
        // The sampler receives no community ratings and never waits on the voting service.
        const eligible = curatedMusic.filter(track => !excluded.has(track.url) && (!included || included.has(track.url)));
        if (!eligible.length) {
          setChooserOpen(true);
          setSourceError(included && excludedRecordingIdsRef.current.some(url => included.has(url))
            ? "You have already compared this pair with the songs you chose. Choose Random library songs or add another song."
            : "None of these songs can be used here. Choose other songs or another music source.");
          return false;
        }
        const queue = musicRotation(eligible).map(track => curatedMusic.indexOf(track));
        if (queue.length > 1 && queue[queue.length - 1] === curatedIndexRef.current) [queue[0], queue[queue.length - 1]] = [queue[queue.length - 1], queue[0]];
        curatedQueueRef.current = queue;
      }
      if(requestedUrl && !fixedReferenceProtocol){
        const requested=curatedMusic.findIndex(track=>track.url===requestedUrl);
        if(requested<0 || ruledOut.has(requestedUrl) || (included && !included.has(requestedUrl))){
          setSourceError("This recording cannot be used for this comparison. Choose another song.");return false;
        }
        curatedQueueRef.current=curatedQueueRef.current.filter(i=>i!==requested);
        curatedQueueRef.current.push(requested);
      }
      const index = curatedQueueRef.current.pop()!;
      const track = curatedMusic[index];
      // A rejected selection above leaves the playing song and its guard intact.
      const serial = ++curatedFetchRef.current;
      const sourceSerial = ++sourceSerialRef.current;
      const hashSerial = ++hashSerialRef.current;
      if(testModeRef.current==="open")setOpenMusicSource("pool");
      sourceKindRef.current = "curated";
      candidateUrlRef.current = track.url;
      setCandidateUrl(track.url);
      setMusicVoteMessage("");
      const format = track.filename.split(".").pop()!.toUpperCase();
      const streamUrl = testModeRef.current === "open" && !fixedReferenceProtocol && !levelMatchPassage
        ? listenStreamUrl(track.fileUrl, track.sha256) : track.fileUrl;
      const mime = ({
        FLAC: "audio/flac",
        WAV: "audio/wav",
        M4A: "audio/mp4",
        AAC: "audio/aac",
        OGG: "audio/ogg",
        MP3: "audio/mpeg"
      } as Record<string,string>)[format]
        || "application/octet-stream";
      audioRef.current?.pause();
      markPlaybackStopped();
      if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null; }
      updateDynamicRange(0);
      setDynamicSliderEnabled(false);
      resetHeard();
      setSourceError("");
      setAnalysis(null);
      setCuratedPreview(undefined);setAutomaticSelection(null);
      void loadCuratedWaveform(track.fileUrl).catch(()=>null).then(preview=>{
        if(serial!==curatedFetchRef.current)return;
        setCuratedPreview(preview);
        setAutomaticSelection(
          stablePassageSelection(null,`pool:${track.url}`,track.duration,preview?.waveform,passageBook.get(`pool:${track.url}`)??[])
        );
      });
      setPassageOverride(null);setWaveformFocus(null);setLoopSection(false);
      setWaveformZoom(1);
      setPosition(0);
      setDuration(track.duration);
      setHashing(false);
      measuredLufsRef.current = track.integrated_lufs;
      setSongPeaks(curatedSongPeaks(track.fileUrl));
      setLoudnessStatus(`Listening pool · ${track.integrated_lufs.toFixed(1)} LUFS measured`);
      const audited=catalogSource(track);setBitrateDetails(audited??{});
      setMeta({ songTitle: track.title, songArtist: track.artist, songAlbum: track.album, recordingId: track.url, ownDownvoteSkips, songChoice: requestedUrl && !fixedReferenceProtocol ? "picked" : "random",
        sha256: track.sha256 ?? null,
        audioFormat: format,
        sampleRate: audited?.sampleRate??null,
        bitrate: audited?.bitrate??(track.bitrate_kbps ? track.bitrate_kbps * 1000 : null),
        duration: track.duration
      });
      setFile(new File([], track.filename, { type: mime }));
      setAudioReady(false);
      curatedIndexRef.current = index;
      setSampleStatus(`${musicDisplayTitle(track.title, track.url)} · ${track.versionLabel || "original recording"}`);
      librarySong.current?.request.abort();
      const samples: NonNullable<typeof librarySong.current> = { request: new AbortController(), load: () => {}, failed: false };
      librarySong.current = samples;
      const player = engine.current, hash = track.sha256;
      if (player && hash && audited && curatedSongPeaks(track.fileUrl) && !levelMatchPassage &&
          testModeRef.current === "open" && fitControls.current.requestedLoudness === "max") {
        observeListenStream(player.context, streamUrl, track.duration, hash, audited.bitrate ?? 0, samples.request.signal,
          () => sourceSerialRef.current === sourceSerial && engine.current === player &&
            testModeRef.current === "open" && fitControls.current.requestedLoudness === "max" &&
            !dynamicRangeRef.current && player.headroom.needsRecording(sourceSerial),
          scan => player.headroom.bufferedRecording(sourceSerial, scan),
          actual => player.headroom.verifiedFile(sourceSerial, actual),
          buffer => player.headroom.decoded(sourceSerial, buffer),
          packets => player.headroom.bufferedPackets(sourceSerial, packets));
      }
      if (audioRef.current) { audioRef.current.src = streamUrl; audioRef.current.load(); }
      if (autoPlay) startPlayback(true);
      // Long recordings keep streaming from native source measurements and peaks.
      // Decoding a 40-minute file into PCM can exhaust mobile browser memory.
      if (track.duration > 600) {
        samples.load = () => setLoudnessStatus("Audio analysis unavailable for a song this long; playback continues.");
        if(audited)return true;
        // Read only a bounded header; never decode long recordings into PCM.
        void fetch(streamUrl,{headers:{Range:"bytes=0-65535"},signal:samples.request.signal}).then(async response=>{
          if(response.status!==206){await response.body?.cancel();return;}
          const details=sourceDetails(await response.arrayBuffer(),format);
          if(serial===curatedFetchRef.current){
            setBitrateDetails(details);
            setMeta(old=>({...old,sampleRate:details.sampleRate??old.sampleRate,bitrate:old.bitrate??details.bitrate??null}));
          }
        }).catch(()=>{});
        return true;
      }
      const inUse = () => serial === curatedFetchRef.current && !samples.request.signal.aborted;
      let loading = false;
      samples.load = () => {
        if (loading || !inUse()) return;
        loading = true; samples.failed = false;
        void fetch(track.fileUrl, { signal: samples.request.signal }).then(response => {
          if (!response.ok) throw new Error(`Audio source returned ${response.status}`);
          return response.blob();
        }).then(blob => {
          if (!inUse()) return;
          const source = new File([blob], track.filename, { type: mime });
          setFile(source);
          processFileData(source, sourceSerial, hashSerial);
        }).catch(() => {
          if (!inUse()) return;
          loading = false; samples.failed = true;
          if (levelMatchPassage) setLevelMatchError("This song could not be loaded. Press Play to try again.");
          else setLoudnessStatus("Audio analysis unavailable for this track; playback continues.");
        });
      };
      // The catalog already holds what a complete entry's samples would tell. Matching a passage needs the samples themselves.
      if (levelMatchPassage || !track.sha256 || !audited || !curatedSongPeaks(track.fileUrl)) window.setTimeout(samples.load, 800);
      return true;
    }
    const samples = samplesRef.current;
    if (!samples.length) return false;
    let index = choice === "random" ? Math.floor(Math.random() * samples.length) : Number(choice);
    if (!Number.isInteger(index) || index < 0 || index >= samples.length) index = Math.floor(Math.random() * samples.length);
    if (choice === "random" && samples.length > 1 && index === sampleIndexRef.current) index = (index + 1) % samples.length;
    sampleIndexRef.current = index;
    chooseFile(samples[index], true, true, undefined, autoPlay, choice === "random" ? "random" : "picked");
    setSampleStatus(`${choice === "random" ? "Random" : "Selected"} sample ${index + 1}/${samples.length}: ${samples[index].name}`);
    return true;
  }
  const retryDynamics = useEffectEvent(() => loadDynamics(true));
  useEffect(() => { retryDynamics(); }, [file, candidateUrl]);
  // Audio stats and the dynamics estimate read the whole song, so a library song is fetched for them when they are used.
  useEffect(() => {
    if (sourceKindRef.current !== "curated") librarySong.current?.request.abort();
    else if (analysisWanted && testMode === "open") librarySong.current?.load();
  }, [analysisWanted, testMode, file]);
  // The list that finds a library song's outline loads with the first comparison and not with the page.
  const comparing = !!pair;
  useEffect(() => { if (comparing) void loadCuratedWaveform("").catch(() => {}); }, [comparing]);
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
    if (!stereo.length) {
      setSampleStatus("No supported stereo audio files were found in this folder. Files inside subfolders are not included.");
      return;
    }
    setSourceError("");
    setSampleStatus(
      `${stereo.length} stereo songs ready from this folder. ${audioRef.current?.src ? "The current song stays loaded until you choose a folder song." : "Choose a folder song or press Play music to load one."}`
    );
    if (testMode === "blind") await chooseRandomSample("random");
  }
  function chooseFile(next: File | null, knownStereo = false, sample = false, curated?: SongSuggestion, autoPlay = false, songChoice: "picked" | "random" = "picked") {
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
    setMeta({
      songTitle: matched?.title ?? "",
      songArtist: matched?.artist ?? "",
      songAlbum: matched?.album ?? "",
      recordingId: matched?.recordingId ?? "",
      songChoice,
      sha256: null,
      audioFormat: format,
      sampleRate: null,
      bitrate: null,
      duration: null
    });
    measuredLufsRef.current = null;
    setSongPeaks(undefined);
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
    current?.gates.forEach((gate, i) => {
      const now = current.context.currentTime, open = i === next ? 1 : 0;
      if (!current.resting) { gate.gain.setTargetAtTime(open, now, .02); return; }
      // Nothing sounds, so the side is there at once and the other one is not heard at the next start.
      gate.gain.cancelScheduledValues(now); gate.gain.setValueAtTime(open, now);
    });
    startInterval();
  }
  function loopAtSectionEnd(audio: HTMLAudioElement) {
    if (!freeListening || !loopSection || !passage || passageRunRef.current || audio.seeking
      || audio.currentTime < passage.end) return false;
    closeInterval(passage.end);
    audio.currentTime = passage.start;
    return true;
  }
  /** Free listening: the part being repeated, or null while the whole song plays. */
  const loop = freeListening && loopSection ? passage : null;
  /** Repeats a part without stopping the music; null plays on through the song. Only free listening loops, so no matched passage is touched. */
  function changeLoop(next: ComparisonPassage | null) {
    setLoopSection(!!next);
    if (!next) return;
    engine.current?.headroom.withdrawBoost();
    setPassageOverride(next);
    const audio = audioRef.current;
    if (audio && insideLoop(next, audio.currentTime) !== audio.currentTime) { closeInterval(); audio.currentTime = next.start; setPosition(next.start); }
  }
  function toggleLoop() { changeLoop(loop ? null : loopAt(audioRef.current?.currentTime ?? position, duration)); }
  function changeSelectedPassage(next:ComparisonPassage){
    cancelPassage();
    pauseMusic();
    closeInterval();
    setPassageDone(false);
    setPassageOverride(next);
  }
  return {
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
    curatedPreview: curatedPreview ?? null,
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
    measuringSong: waitingForPeaks && !songProblem,
    unevenSong,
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
    songTooShort,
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
  };
}

export { MAX_MATCHED_POOL_TRACK_SECONDS, sourceBitrateLabel };
