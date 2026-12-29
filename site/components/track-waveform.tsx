"use client";
import { useSiteTheme, type SiteTheme } from "@/lib/graph-theme";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FocusEvent as ReactFocusEvent, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { adjustComparisonPassage, adjustResizablePassage, defaultResizablePassageBounds, draggedPassage, type ComparisonPassage, type ResizablePassageBounds } from "@/lib/comparison-passage";
import type { TrackAnalysis } from "@/lib/loudness";
import { LOOP_BOUNDS, insideLoop } from "@/lib/playback-loop";
import { previewDynamics } from "@/lib/dynamics-preview";
import "./passage-selection.css";
import "./waveform-levels.css";
import {useWaveformPeaks} from "@/components/use-waveform-peaks";
import {levelColumns,peakColumns} from "@/lib/waveform-peaks";

// Clipping marks are off until the listener turns them on; the choice is shared by every waveform in this browser.
const clippingKey = "yy-waveform-clipping";
const clippingEvent = "yy-waveform-clipping-change";
let clippingInSession = false;
function subscribeClipping(change: () => void) {
  window.addEventListener("storage", change); window.addEventListener(clippingEvent, change);
  return () => { window.removeEventListener("storage", change); window.removeEventListener(clippingEvent, change); };
}
function readClipping() { try { return localStorage.getItem(clippingKey) === "on"; } catch { return clippingInSession; } }
function setClipping(on: boolean) {
  clippingInSession = on;
  try {
    if (on) localStorage.setItem(clippingKey, "on"); else localStorage.removeItem(clippingKey);
  } catch { /* storage blocked: the toggle still works until reload */ }
  window.dispatchEvent(new Event(clippingEvent));
}

function seekClock(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total % 3600 / 60);
  const rest = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

type PassageHandle = "move" | "start" | "end";
type Props = {
  /** Makes `passage` a loop: hold and drag across the waveform to choose it, drag its handles to change it. Called when a drag ends, so the sound restarts once. */
  onLoopChange?: (loop: ComparisonPassage) => void;
  showRuler?:boolean;
    showLevelKey?: boolean;
    maxPixelRatio?: number;
    playing?:boolean;
    getPlaybackPosition?:()=>number;
    deferDetail?:boolean;
    sourceUrl?:string;
    resizablePassage?: boolean;
    passageBounds?: ResizablePassageBounds;
    viewCenter?:number|null;
    maxZoom?:number;
    onPassageChange?: (passage: ComparisonPassage) => void;
    passage?: ComparisonPassage | null;
    passageActive?: boolean;
    analysis: Pick<TrackAnalysis, "waveform"> | null;
    position: number;
    duration: number;
    onSeek: (seconds: number) => void;
    dynamicRange: number;
    onDynamicRangeChange: (amount: number) => void;
    dynamicSliderEnabled?: boolean;
    dynamicRangeDisabled?: boolean;
    compact?: boolean;
    placeholder?: string;
    /** The levels of this song will not come, so nothing waits for them. */
    failed?: boolean;
    zoom?: number;
    onZoom?: (value: number) => void;
    hideZoom?: boolean;
    hideHeading?: boolean;
    displayOnly?: boolean
  };

// Per theme: [unplayed, played]. Unplayed audio is muted so the played part and the playhead lead;
// the RMS band is a lighter tint of the same hue, and clipping is the only warm colour on the
// compress side in the color themes. Mono is always painted for a black ground, and the page styles invert
// it for the white one. Its RMS band is a darker core, and its dynamics preview differs by pattern.
type WaveTheme = { background: string; zero: string; reference: string; clip: string; compress: WaveTraces; expand: WaveTraces };
type WaveTraces = { left: readonly [string, string]; right: readonly [string, string]; rms: readonly [string, string] };
const waveformColors: Record<SiteTheme, WaveTheme> = {
  dark: {
    background: "#071522", zero: "rgba(194, 203, 210, .3)", reference: "rgba(196, 208, 218, .4)", clip: "#ff4d5e",
    compress: { left: ["#2c5878", "#4fb0f5"], right: ["#35587c", "#7cc6ff"], rms: ["rgba(150, 192, 224, .4)", "rgba(226, 243, 255, .66)"] },
    expand: { left: ["#7c4453", "#ff7d8f"], right: ["#704a5d", "#ffa3b3"], rms: ["rgba(224, 168, 180, .4)", "rgba(255, 232, 237, .66)"] },
  },
  light: {
    background: "#ffffff", zero: "rgba(96, 122, 132, .42)", reference: "#8b9eaa", clip: "#c8102e",
    compress: { left: ["#6689a4", "#135d93"], right: ["#7189a6", "#2b588a"], rms: ["rgba(255, 255, 255, .6)", "rgba(196, 224, 246, .62)"] },
    expand: { left: ["#d2a8b2", "#a12e4a"], right: ["#c9adb9", "#873550"], rms: ["rgba(255, 255, 255, .6)", "rgba(246, 206, 216, .62)"] },
  },
  mono: {
    background: "#000", zero: "#4d4d4d", reference: "#8c8c8c", clip: "#fff",
    compress: { left: ["#8c8c8c", "#fff"], right: ["#8c8c8c", "#fff"], rms: ["rgba(0, 0, 0, .45)", "rgba(0, 0, 0, .45)"] },
    expand: { left: ["#8c8c8c", "#fff"], right: ["#8c8c8c", "#fff"], rms: ["rgba(0, 0, 0, .45)", "rgba(0, 0, 0, .45)"] },
  },
};

// Keep major labels on round times in the visible window at every zoom level.
function rulerTicks(start:number,span:number,width:number,chipX:number){
  if(!(span>0 && Number.isFinite(span)))return [];
  const target=span/Math.max(2,width/68);
  const step=[.01,.02,.05,.1,.2,.5,1,2,5,10,15,30,60,120,300,600,900,1800,3600].find(n=>n>=target)??Math.ceil(target/3600)*3600;
  const minor=step/5;
  const ticks=[];
  for(let i=Math.ceil(start/minor);i*minor<=start+span;i++){
    const at=i*minor, ratio=(at-start)/span;
    const major=i%5===0;
    const seconds=Math.round(at*100);
    const label=Math.floor(seconds/6000)+":"+((seconds%6000)/100).toFixed(step>=1?0:step>=.1?1:2).padStart(step>=1?2:step>=.1?4:5,"0");
    ticks.push(<span key={i} style={{left:ratio*100+"%"}} data-major={major}>
      {major && Math.abs(ratio*width-chipX)>112 && (ratio*width>25||at===0) && (1-ratio)*width>25 && <b data-origin={at===0}>{label}</b>}
    </span>);
  }
  return ticks;
}

export default function TrackWaveform({
  showLevelKey=true,
  showRuler=true,
  maxPixelRatio=2,
  playing=false,
  getPlaybackPosition,
  analysis:sourceAnalysis,
  sourceUrl,
  deferDetail=false,
  position,
  duration,
  onSeek,
  dynamicRange,
  onDynamicRangeChange,
  dynamicSliderEnabled = false,
  dynamicRangeDisabled = false,
  compact = false,
  placeholder = "Waveform appears after a stereo track is analyzed.",
  failed = false,
  zoom: controlledZoom,
  onZoom,
  hideZoom = false,
  hideHeading = false,
  displayOnly = false,
  passage: chosenPassage = null,
  passageActive: activePassage = false,
  onPassageChange,
  onLoopChange,
  resizablePassage: resizable = false,
  passageBounds: requestedBounds,
  viewCenter=null,
  maxZoom=8
}: Props) {
  // A loop is always resizable and always the part being played. A comparison passage keeps the rules its player gives it.
  const looping = !!onLoopChange;
  const resizablePassage = looping || resizable, passageActive = looping || activePassage;
  const passageBounds = requestedBounds ?? (looping ? LOOP_BOUNDS : defaultResizablePassageBounds);
  const canEditPassage = !displayOnly && (looping || !!onPassageChange);
  // Any passage that can be resized can also be chosen by dragging across the waveform.
  const canSelectPassage = canEditPassage && resizablePassage;
  /** The range under the pointer while a drag is still going. */
  const [draft, setDraft] = useState<ComparisonPassage | null>(null);
  /** The handle being dragged, and where the view started. A view that moves with a handle has to stay still then, or the handle stays put under a moving pointer. */
  const [dragged, setDragged] = useState<{ handle: PassageHandle; viewStart: number } | null>(null);
  // The real length of a song can arrive during a drag, which ends the drag.
  const [draftDuration, setDraftDuration] = useState(duration);
  if (!Object.is(draftDuration, duration)) { setDraftDuration(duration); setDraft(null); setDragged(null); }
  const passage = draft ?? chosenPassage;
  /** The handle in use by keyboard. A zoomed view moves with it, because a handle outside the view loses the focus. */
  const [heldHandle, setHeldHandle] = useState<PassageHandle | null>(null);
  if (heldHandle && !passage) setHeldHandle(null);
  const passageName = looping ? "loop" : "comparison passage", edgeName = looping ? "Loop" : "Passage";
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playedCanvasRef = useRef<HTMLCanvasElement>(null);
  const playedLayerRef = useRef<HTMLSpanElement>(null);
  const playheadRef = useRef<HTMLSpanElement>(null);
  const paintPlayheadRef = useRef<(() => void) | null>(null);
  const playbackPositionRef = useRef(position);
  const playbackClockRef = useRef(getPlaybackPosition);
  useEffect(
    () => { playbackPositionRef.current=position; playbackClockRef.current=getPlaybackPosition; paintPlayheadRef.current?.(); },
    [position,getPlaybackPosition]
  );
  const [zoomAnchor,setZoomAnchor]=useState(position);
  const [plotWidth,setPlotWidth]=useState(1024);
  const [layoutWidth,setLayoutWidth]=useState(1024);
  const [visible,setVisible]=useState(false);
  const seekGuideRef = useRef<HTMLSpanElement>(null);
  const seekTimeRef = useRef<HTMLSpanElement>(null);
  /** Where the waveform was when a drag of the dynamics handle began. The heading above it can take another line meanwhile and move it. */
  const dragging = useRef<DOMRect | null>(null);
  // Where a finger went down on the dynamics handle, until it has moved up or down. The handle covers most of the waveform there.
  const rangeTap = useRef<number | null>(null);
  const moveHandleRef = useRef<HTMLButtonElement>(null);
  const passageDrag = useRef<{
    pointerId: number;
    x: number;
    y: number;
    secondsPerPixel: number;
    range: ComparisonPassage;
    mode: PassageHandle;
    dragged: boolean;
    threshold: number;
    latest: ComparisonPassage | null
  }
    | null>(
    null
  );
  const selectDrag = useRef<{
    pointerId: number;
    x: number;
    from: number;
    at: (clientX: number) => number;
    range: ComparisonPassage | null;
    threshold: number
  }
    | null>(
    null
  );
  const clickAfterDrag = useRef(false);
  const keyboardSeekPosition = useRef(position);
  const keyboardRepeat = useRef<{ key: string; timer: ReturnType<typeof setTimeout> | null } | null>(null);
  const stopKeyboardSeek = () => {
    if (keyboardRepeat.current?.timer) clearTimeout(keyboardRepeat.current.timer);
    keyboardRepeat.current = null;
  };
  useEffect(() => {
    window.addEventListener("blur", stopKeyboardSeek);
    document.addEventListener("visibilitychange", stopKeyboardSeek);
    return () => {
      stopKeyboardSeek();
      window.removeEventListener("blur", stopKeyboardSeek);
      document.removeEventListener("visibilitychange", stopKeyboardSeek);
    };
  }, []);
  useEffect(() => { keyboardSeekPosition.current = position; }, [position]);
  const seekTo = (seconds: number) => {
    const next = insideLoop(looping ? passage : null, Math.max(0, Math.min(duration, seconds)));
    keyboardSeekPosition.current = next;
    setZoomAnchor(next);
    onSeek(next);
  };
  const currentSeek = useRef(seekTo);
  useEffect(() => { currentSeek.current = seekTo; });
  const seekAtPointer = (clientX: number, focusCanvas = true) => {
    const canvas = canvasRef.current, rect = canvas?.getBoundingClientRect();
    if (!canvas || !rect?.width || !duration || displayOnly) return;
    seekTo(start + (clientX - rect.left) / rect.width * span);
    if (focusCanvas) canvas.focus({ preventScroll: true });
  };
  const [internalZoom, setInternalZoom] = useState(1);
  const zoom = controlledZoom ?? internalZoom;
  const setZoom = onZoom ?? setInternalZoom;
  useEffect(() => { setZoomAnchor(playbackClockRef.current?.()??playbackPositionRef.current); }, [zoom,duration]);
  const span = duration / zoom;
  const origin = zoom === 1 ? 0 : Math.max(0, Math.min(duration - span, (viewCenter??zoomAnchor) - span / 2));
  // `position` may arrive only once a second, so a zoomed view turns its pages by the clock that moves the playhead.
  const paged=showRuler && viewCenter==null && zoom>1 && span>0;
  const page=paged ? Math.floor(((getPlaybackPosition?.()??position)-origin)/span) : 0;
  let start=page ? Math.max(0,Math.min(duration-span,origin+page*span)) : origin;
  if(heldHandle && chosenPassage){
    const edge=chosenPassage[heldHandle==="end"?"end":"start"], other=chosenPassage.end-span;
    const [least,most]=heldHandle==="move" ? [Math.min(edge,other),Math.max(edge,other)] : [edge-span*.9,edge-span*.1];
    start=Math.max(0,Math.min(duration-span,dragged?.viewStart??Math.min(most,Math.max(least,start))));
  }
  const [,turnPage]=useState(0);
  useEffect(()=>{
    if(!playing||!paged||heldHandle)return;
    const timer=setInterval(()=>{
      const seconds=playbackClockRef.current?.()??playbackPositionRef.current;
      if(seconds<start||seconds>start+span)turnPage(count=>count+1);
    },50);
    return()=>clearInterval(timer);
  },[playing,paged,heldHandle,start,span]);
  const {waveform:detailed,status:detailStatus}=useWaveformPeaks(!deferDetail||visible?sourceUrl:undefined,plotWidth*zoom);
  const analysis=detailed??sourceAnalysis;
  useEffect(
    ()=>{
      const canvas=canvasRef.current;
      if(!canvas)return;
      const observer=new IntersectionObserver(entries=>setVisible(entries[0].isIntersecting),{rootMargin:"100px"});
      observer.observe(canvas);
      return()=>observer.disconnect();
    },
    []
  );
  useEffect(
    ()=>{
      const canvas=canvasRef.current;
      if(!canvas)return;
      const observer=new ResizeObserver(entries=>{
        if(seekTimeRef.current){seekTimeRef.current.style.visibility="hidden";seekTimeRef.current.style.left="0px";}
        if(seekGuideRef.current){seekGuideRef.current.style.visibility="hidden";seekGuideRef.current.style.left="0px";}
        setLayoutWidth(entries[0].contentRect.width);
        setPlotWidth(Math.max(1,Math.ceil(entries[0].contentRect.width*(window.devicePixelRatio||1))));
      });
      observer.observe(canvas);
      return()=>observer.disconnect();
    },
    []
  );
  const rangeText = dynamicRange >= .005
    ? `Expand +${Math.round(dynamicRange * 100)}%`
    : dynamicRange <= -.005 ? `Compress ${Math.round(-dynamicRange * 100)}%` : "Dynamics 0%";
  const adjusted = Math.abs(dynamicRange) >= .0001 && !dynamicRangeDisabled;
  const expanding = adjusted && dynamicRange > 0;
  const preview = useMemo(
    () => analysis && duration && adjusted ? previewDynamics(analysis.waveform, dynamicRange, duration) : analysis?.waveform,
    [analysis, duration, dynamicRange, adjusted]
  );
  function beginPassageDrag(event: ReactPointerEvent<HTMLButtonElement>, mode: PassageHandle, handle: HTMLElement | null = event.currentTarget) {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!passage || !canEditPassage || !rect?.width) return;
    handle?.focus({ preventScroll: true });
    event.preventDefault(); event.stopPropagation();
    passageDrag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      secondsPerPixel: span / rect.width,
      range: passage,
      mode,
      dragged: false,
      threshold: event.pointerType === "touch" ? 8 : 4,
      latest: null
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function dragPassage(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = passageDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    const pixels = event.clientX - drag.x;
    if (!drag.dragged && Math.abs(pixels) < drag.threshold) return;
    drag.dragged = true;
    const next = (resizablePassage?adjustResizablePassage:adjustComparisonPassage)(
      drag.range,
      drag.mode,
      pixels * drag.secondsPerPixel,
      duration,
      passageBounds
    );
    if (looping) { drag.latest = next; setDraft(next); }
    else onPassageChange?.(next);
  }
  function endPassageDrag(event: ReactPointerEvent<HTMLButtonElement>, seekOnTap=true) {
    const drag = passageDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    passageDrag.current = null;
    if (looping) {
      setDraft(null);
      if (event.type === "pointerup" && drag.latest) onLoopChange?.(drag.latest);
    }
    // The browser took the touch over to scroll the page.
    else if (event.type === "pointercancel" && drag.dragged) onPassageChange?.(drag.range);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    // A tap on even overlapping handles seeks; only deliberate horizontal drags edit. A swipe up or down does neither.
    const swiped = Math.abs(event.clientY - drag.y) >= drag.threshold;
    if (event.type === "pointerup" && !drag.dragged && !swiped && seekOnTap) seekAtPointer(event.clientX, false);
  }
  function passageKey(event: ReactKeyboardEvent<HTMLButtonElement>, mode: PassageHandle) {
    if (!passage || !canEditPassage || event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!direction) return;
    event.preventDefault(); event.stopPropagation();
    (onLoopChange ?? onPassageChange)?.((resizablePassage?adjustResizablePassage:adjustComparisonPassage)(
      passage,
      mode,
      direction * (event.shiftKey ? 2 : .5),
      duration,
      passageBounds
    ));
  }
  const handleKeys = (mode: PassageHandle) => ({
    onFocus: (event: ReactFocusEvent<HTMLElement>) => {
      // A press can also show the focus ring, but the view must not move under it.
      if (event.currentTarget.matches(":focus-visible") && !event.currentTarget.closest(".track-waveform:active")) setHeldHandle(mode);
    },
    onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") setHeldHandle(mode);
      passageKey(event, mode);
    }
  });
  function leaveHandles(event: ReactFocusEvent<HTMLElement>) {
    // Without a next element the window may have lost the focus, and the handle keeps it.
    if (event.currentTarget.contains((event.relatedTarget ?? document.activeElement) as Node | null)) return;
    // A press on the waveform means the place it was aimed at, so the view stays until its release.
    if (!event.currentTarget.closest(".track-waveform")?.querySelector(":is(canvas, .waveform-ruler):active")) setHeldHandle(null);
  }
  useEffect(() => {
    if (!heldHandle) return;
    // A press that is released somewhere else sends no click. Its click, if there is one, comes before the timer.
    const release = () => setTimeout(() => {
      if (!moveHandleRef.current?.parentElement?.contains(document.activeElement)) setHeldHandle(null);
    });
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [heldHandle]);
  /** Hold and drag anywhere on the waveform or its time scale to highlight a part. A press that does not move stays an ordinary click and seeks. */
  function beginSelect(event: ReactPointerEvent<HTMLElement>) {
    clickAfterDrag.current = false;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!canSelectPassage || !event.isPrimary || event.button !== 0 || !rect?.width || !duration) return;
    const at = (clientX: number) => start + (clientX - rect.left) / rect.width * span;
    selectDrag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      from: at(event.clientX),
      at,
      range: null,
      threshold: event.pointerType === "touch" ? 8 : 4
    };
  }
  function dragSelect(event: ReactPointerEvent<HTMLElement>) {
    const drag = selectDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.range) {
      if (Math.abs(event.clientX - drag.x) < drag.threshold) return;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    drag.range = draggedPassage(drag.from, drag.at(event.clientX), duration, passageBounds);
    setDraft(drag.range);
  }
  function endSelect(event: ReactPointerEvent<HTMLElement>) {
    const drag = selectDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    selectDrag.current = null;
    setDraft(null);
    if (event.type !== "pointerup" || !drag.range) return;
    // The browser may still send a click for this press; it must not move the playhead.
    clickAfterDrag.current = true;
    (onLoopChange ?? onPassageChange)?.(drag.range);
  }
  function clickSeek(clientX: number) {
    if (clickAfterDrag.current) { clickAfterDrag.current = false; return; }
    seekAtPointer(clientX);
  }
  const selectHandlers = canSelectPassage
    ? { onPointerDown: beginSelect, onPointerMove: dragSelect, onPointerUp: endSelect, onPointerCancel: endSelect }
    : undefined;
  useEffect(() => {
    if (selectDrag.current?.range) clickAfterDrag.current = true;
    passageDrag.current = null; selectDrag.current = null;
  }, [duration]);
  const moveRange = (clientY: number) => {
    const rect = dragging.current;
    if (rect) onDynamicRangeChange(Math.max(-1, Math.min(1, (rect.top + rect.height / 2 - clientY) / (rect.height * .3))));
  };
  const theme = useSiteTheme(), mono = theme === "mono";
  const showClipping = useSyncExternalStore(subscribeClipping, readClipping, () => false);
  const hasClipping = useMemo(() => Boolean(analysis?.waveform.clip?.some(flag => flag > 0)), [analysis]);
  const measured = Boolean(analysis?.waveform.rmsL && analysis.waveform.rmsR);
  const canShowClipping = !displayOnly && !adjusted && (showLevelKey ? measured && !!analysis?.waveform.clip : hasClipping);
  // The key sits on the page, not on the canvas, so in Mono it follows the page's ground.
  const [peakColor, rmsColor] = mono
    ? ["var(--yy-text)", "color-mix(in srgb, var(--yy-bg) 45%, transparent)"]
    : [waveformColors[theme].compress.left[1], waveformColors[theme].compress.rms[1]];
  const previewKey = mono
    ? `Solid: estimated output, outline: source${expanding ? "" : " · Hatched: louder than the source"}`
    : `${expanding ? "Red" : "Blue"}: estimated output · gray: source`;
  const clippingToggle = canShowClipping && <button type="button" className="waveform-clip-toggle"
    aria-pressed={showClipping} aria-label="Clipping"
    title={!hasClipping ? "No clipping detected in this recording" : showClipping ? "Hide clipping marks" : "Show where the source clips"}
    onPointerMove={event => event.stopPropagation()} onClick={() => setClipping(!showClipping)}>
    <i aria-hidden="true"/>Clipping
  </button>;
  useEffect(() => {
    const canvas=canvasRef.current,playedCanvas=playedCanvasRef.current;
    if(!canvas||!playedCanvas)return;
    const colors = waveformColors[theme], traces = colors[expanding ? "expand" : "compress"];
    const drawLayer = (target:HTMLCanvasElement,played:boolean) => {
      const rect = canvas.getBoundingClientRect();
      const scale = Math.min(maxPixelRatio, window.devicePixelRatio || 1);
      const width = Math.max(1, Math.round(rect.width * scale)), height = Math.max(1, Math.round(rect.height * scale));
      if (target.width !== width || target.height !== height) { target.width = width; target.height = height; }
      const pen = target.getContext("2d");
      if (!pen) return;
      pen.clearRect(0, 0, width, height);
      pen.fillStyle = colors.background; pen.fillRect(0, 0, width, height);
      if (!analysis || !duration) return;
      // Zero line under the wave, so silence still reads as a flat line.
      pen.strokeStyle = colors.zero;
      pen.lineWidth = scale;
      for (const center of [.25, .75]) {
        const y = Math.round(height * center) + .5;
        pen.beginPath(); pen.moveTo(0, y); pen.lineTo(width, y); pen.stroke();
      }
      pen.lineWidth=1;
      const waves = preview || analysis.waveform;
      const columns=peakColumns(waves,start/duration,(start+span)/duration,width);
      const source=adjusted?peakColumns(analysis.waveform,start/duration,(start+span)/duration,width):null;
      if (source && !mono) {
        pen.strokeStyle = colors.reference;
        for (let x = 0; x < width; x++) for (const [center, channel] of [[.25, 0], [.75, 2]] as const) {
          pen.beginPath();
          pen.moveTo(x + .5, height * (center - source[x*4+channel+1] * .21));
          pen.lineTo(x + .5, height * (center - source[x*4+channel] * .21));
          pen.stroke();
        }
      }
      for (let x = 0; x < width; x++) {
        const [lowL,highL,lowR,highR]=columns.subarray(x*4,x*4+4);
        // Use the same amplitude scale for original and processed previews.
        // Downward expansion lowers quiet material; it does not grow peaks.
        pen.strokeStyle = traces.left[played ? 1 : 0];
        pen.beginPath(); pen.moveTo(x + .5, height * (.25 - highL * .21)); pen.lineTo(x + .5, height * (.25 - lowL * .21)); pen.stroke();
        pen.strokeStyle = traces.right[played ? 1 : 0];
        pen.beginPath(); pen.moveTo(x + .5, height * (.75 - highR * .21)); pen.lineTo(x + .5, height * (.75 - lowR * .21)); pen.stroke();
      }
      // Without colors, output beyond the source is cut into diagonal lines, and the source's edges are marked
      // in the shade the wave itself does not have there.
      const line = Math.max(1, Math.round(scale));
      if (source && mono) {
        pen.strokeStyle = colors.background;
        pen.fillStyle = played ? colors.reference : traces.left[1];
        pen.setLineDash([3 * line, line]);
        for (let x = 0; x < width; x++) for (const [center, channel] of [[.25, 0], [.75, 2]] as const) {
          const edge = (wave: Float32Array, side: 0 | 1) => height * (center - wave[x*4+channel+side] * .21);
          const top = edge(source, 1), bottom = edge(source, 0);
          for (const [from, to] of [[edge(columns, 1), top], [bottom, edge(columns, 0)]]) if (from < to) {
            pen.lineDashOffset = x + from;
            pen.beginPath(); pen.moveTo(x + .5, from); pen.lineTo(x + .5, to); pen.stroke();
          }
          if (bottom - top < line) continue; // silence stays a flat line
          pen.fillRect(x, Math.round(top) - line, 1, line);
          pen.fillRect(x, Math.round(bottom), 1, line);
        }
        pen.setLineDash([]);
      }
      // RMS (average level) as a band inside the peaks, and clipping as caps at the channel edges: red, or in
      // Mono with a line across the channel where clipping begins, not at every beat of a song that clips
      // throughout. Both describe the source, so they are hidden while a dynamics preview is shown.
      const levels = adjusted ? null : levelColumns(analysis.waveform,start/duration,(start+span)/duration,width);
      if (levels) {
        pen.strokeStyle = traces.rms[played ? 1 : 0];
        pen.beginPath();
        for (let x = 0; x < width; x++) for (const [center, level] of [[.25, levels.rms[x*2]], [.75, levels.rms[x*2+1]]] as const) {
          const reach = Math.max(.5, height * Math.min(1.08, level) * .21);
          pen.moveTo(x + .5, height * center - reach); pen.lineTo(x + .5, height * center + reach);
        }
        pen.stroke();
        if (canShowClipping && showClipping) {
          pen.fillStyle = colors.clip;
          const cap = Math.max(2, Math.round(3 * scale)), side = mono ? line : 0, last = { 1: -Infinity, 2: -Infinity };
          for (let x = 0; x < width; x++) for (const [center, flag] of [[.25, 1], [.75, 2]] as const) if (levels.clip[x] & flag) {
            const top = Math.round(height * (center - .21)), bottom = Math.round(height * (center + .21));
            pen.fillRect(x - side, top - cap, 1 + 2 * side, cap);
            pen.fillRect(x - side, bottom, 1 + 2 * side, cap);
            if (mono && x - last[flag] > 12 * scale) pen.fillRect(x, top, line, bottom - top);
            last[flag] = x;
          }
        }
      }
    };
    const draw=()=>{drawLayer(canvas,false);drawLayer(playedCanvas,true);paintPlayheadRef.current?.();};
    const observer=new ResizeObserver(draw);observer.observe(canvas);draw();
    return()=>observer.disconnect();
  }, [analysis,preview,adjusted,expanding,dynamicRange,duration,span,start,theme,mono,canShowClipping,showClipping,maxPixelRatio]);
  useEffect(() => {
    const line=playheadRef.current,layer=playedLayerRef.current,canvas=canvasRef.current;
    if(!line||!layer||!canvas)return;
    let frame=0;
    const paint=()=>{
      const seconds=playbackClockRef.current?.()??playbackPositionRef.current;
      const progress=duration>0&&span>0?(seconds-start)/span:NaN;
      const bounded=Number.isFinite(progress)?Math.max(0,Math.min(1,progress)):0;
      layer.style.clipPath=`inset(0 ${(1-bounded)*100}% 0 0)`;
      line.style.visibility=Number.isFinite(progress)&&progress>=0&&progress<=1?"visible":"hidden";
      line.style.transform=`translate3d(${Math.max(0,Math.min(canvas.clientWidth-2,bounded*canvas.clientWidth))}px,0,0)`;
    };
    paintPlayheadRef.current=paint;paint();
    if(playing){
      let last=0;
      const tick=(now:number)=>{
        if(!document.hidden && now-last>=1000/60-1){paint();last=now;}
        frame=requestAnimationFrame(tick);
      };
      frame=requestAnimationFrame(tick);
    }
    return()=>{cancelAnimationFrame(frame);if(paintPlayheadRef.current===paint)paintPlayheadRef.current=null;};
  }, [playing,duration,start,span]);
  const exactClock=(seconds:number)=>{
    const cs=Math.round(seconds*100);
    return `${Math.floor(cs/6000)}:${((cs%6000)/100).toFixed(2).padStart(5,"0")}`;
  };
  const passageMinimum = passageBounds.minimum;
  const passageLimit = duration >= passageMinimum + passageBounds.endPadding ? duration - passageBounds.endPadding : duration;
  const passageFacts=passage
    ?`Start ${exactClock(passage.start)} · End ${exactClock(passage.end)} · ${(passage.end-passage.start).toFixed(2)} seconds`
    :"";
  // A selection dragged out of the view waits at its edge: a handle that left the page could not take the end of the drag.
  const visibleRange=passage && duration>0 && (dragged || passage.end>start && passage.start<start+span) ? passage : null;
  const across=(seconds:number)=>Math.max(0,Math.min(100,(seconds-start)/span*100));
  const left=visibleRange?across(visibleRange.start):0;
  const right=visibleRange?across(visibleRange.end):0;
  const midpoint=(left+right)*layoutWidth/200;
  const limit=Math.min(89,layoutWidth/2);
  const chipX=visibleRange?Math.min(layoutWidth-limit,Math.max(limit,midpoint)):-Infinity;
  const ticks=useMemo(()=>showRuler?rulerTicks(start,span,layoutWidth,chipX):null,[showRuler,start,span,layoutWidth,chipX]);
  // Only for the pointer: with the keyboard and a screen reader the Move handle does and says the same.
  const chip=visibleRange && <button type="button" className="wf-chip" tabIndex={-1} aria-hidden="true" style={{left:chipX}}
    title={canEditPassage?`Drag to move the ${looping?"loop":"passage"}`:passageFacts} disabled={!canEditPassage}
    onPointerDown={event=>beginPassageDrag(event,"move",moveHandleRef.current)} onPointerMove={dragPassage} onPointerUp={event=>endPassageDrag(event,false)}
    onPointerCancel={endPassageDrag}>
    {exactClock(visibleRange.start)} – {exactClock(visibleRange.end)}<em>{Number((visibleRange.end-visibleRange.start).toFixed(2))} s</em>
  </button>;
  return <div
    data-waveform-detail={detailStatus}
    data-paper={theme === "light" ? "" : undefined}
    title={adjusted ? previewKey : detailStatus==="loading"
      ?"Loading finer waveform detail"
      :detailStatus==="unavailable"
        ?"Detailed waveform unavailable; showing the available overview"
        :!adjusted && analysis?.waveform.rmsL
          ?`Source waveform. Outer shape: peaks. Inner band: RMS (average level).${canShowClipping && showClipping?" Edge marks show clipping.":""}`
          :"Peak-preserving source waveform"}
    data-levels={showLevelKey||undefined}
    data-selectable={canSelectPassage||undefined}
    className={`track-waveform ${resizablePassage?"resizable-passage":""} ${compact ? "compact" : ""} ${displayOnly ? "display-only" : ""}`}
    onGotPointerCapture={() => { if (passageDrag.current) setDragged({ handle: passageDrag.current.mode, viewStart: start }); }}
    onLostPointerCapture={() => setDragged(null)}
    onPointerMove={displayOnly ? undefined : event => {
    if (passageDrag.current?.dragged || selectDrag.current?.range) {
      if (seekGuideRef.current) seekGuideRef.current.style.visibility = "hidden";
      if (seekTimeRef.current) seekTimeRef.current.style.visibility = "hidden";
      return;
    }
    const rect = canvasRef.current?.getBoundingClientRect(), guide = seekGuideRef.current, time = seekTimeRef.current;
    if (!rect || !guide || !time || !duration || !rect.width || event.clientX < rect.left || event.clientX > rect.right
      || event.clientY < rect.top
      || event.clientY > rect.bottom) {
      if (guide) guide.style.visibility = "hidden";
      if (time) time.style.visibility = "hidden";
      return;
    }
    const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
    guide.style.left = `${x}px`;
    guide.style.visibility = "visible";
    time.textContent = exactClock(Math.max(0, Math.min(duration, start + x / rect.width * span)));
    time.style.left = `${Math.max(time.offsetWidth / 2 + 4, Math.min(rect.width - time.offsetWidth / 2 - 4, x))}px`;
    time.style.top = `${Math.min(rect.height, Math.max(27, event.clientY - rect.top - 8))}px`;
    time.style.visibility = "visible";
  }} onPointerLeave={displayOnly ? undefined : () => {
    if (seekGuideRef.current) seekGuideRef.current.style.visibility = "hidden";
    if (seekTimeRef.current) seekTimeRef.current.style.visibility = "hidden";
  }}>
    {!displayOnly && !hideHeading
      && <div className="waveform-head">
        <span>
          {adjusted ? "DYNAMICS PREVIEW" : "SOURCE WAVEFORM"} <small>
            {adjusted ? previewKey : "L / R · pre-EQ · click to seek · ←/→ fine seek"}
          </small>
        </span>
        {!hideZoom
          && <div className="waveform-zoom">
            <button type="button" disabled={zoom === 1 || !analysis} onClick={() => setZoom(Math.max(1, zoom / 2))} aria-label="Zoom waveform out">−</button>
            <span>{zoom}×</span>
            <button type="button" disabled={zoom === maxZoom || !analysis} onClick={() => setZoom(Math.min(maxZoom, zoom * 2))} aria-label="Zoom waveform in">+</button>
          </div>}
      </div>}
    {showLevelKey && (!adjusted || hideHeading) && <div className="waveform-level-key" role="group" aria-label="Waveform levels">
      {adjusted ? <span title="Set Dynamics to 0% to see measured source levels">Dynamics preview</span> :
        !analysis ? !failed && <span>Waiting for audio</span> : <>
          <span title="Outer shape of each channel"><i style={{background:peakColor}}/>
            {measured ? "Peak" : detailStatus==="loading" ? "Loading levels…" : "Peak only"}
          </span>
          {measured && <span title="Average level inside the peaks"><i style={{background:`linear-gradient(transparent 30%,${rmsColor} 30% 70%,transparent 70%),${peakColor}`}}/>RMS</span>}
          {clippingToggle}
        </>}
    </div>}
    <div className="waveform-canvas-area">
      <canvas
        ref={canvasRef}
        aria-label={displayOnly
          ? "Stereo waveform showing left and right channels and playback position"
          : hideHeading ? "Seek in stereo waveform" : "Stereo source waveform, click to seek"}
        role={displayOnly ? "img" : "slider"}
        aria-valuemin={displayOnly ? undefined : 0}
        aria-valuemax={displayOnly ? undefined : duration}
        aria-valuenow={displayOnly ? undefined : position}
        aria-valuetext={displayOnly ? undefined : `${exactClock(position)} of ${exactClock(duration)}`}
        aria-description={displayOnly
          ? undefined
          : `${looping ? "Click to seek. Hold and drag to choose a part to loop." : canSelectPassage ? "Click to seek. Hold and drag to choose a passage." : "Click anywhere, including the highlighted passage, to seek."} Left and right arrows seek 0.25 seconds; hold to repeat. Shift plus arrow seeks 1 second. Drag a segment handle to edit the selection.`}
        {...selectHandlers}
        title={displayOnly
          ? undefined
          : (looping
            ? "Click to seek · hold and drag to loop a part"
            : canSelectPassage ? "Click to seek · hold and drag to choose a passage" : "Click to seek")
            + " · ←/→ 0.25 seconds · Shift + ←/→ 1 second · hold to repeat"}
        tabIndex={displayOnly ? undefined : duration ? 0 : -1}
        onFocus={event => { if (event.currentTarget.matches(":focus-visible")) setHeldHandle(null); }}
        onClick={displayOnly ? undefined : event => { clickSeek(event.clientX); setHeldHandle(null); }}
        onKeyDown={displayOnly ? undefined : event => {
      if (!duration || event.altKey || event.ctrlKey || event.metaKey) return;
      const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (!direction && event.key !== "Home" && event.key !== "End") return;
      event.preventDefault(); event.stopPropagation();
      if (event.repeat || keyboardRepeat.current?.key === event.key) return;
      stopKeyboardSeek();
      if (!direction) { seekTo(event.key === "Home" ? 0 : duration); return; }
      const step = direction * (event.shiftKey ? 1 : .25);
      seekTo((playbackClockRef.current?.() ?? keyboardSeekPosition.current) + step);
      const held = { key: event.key, timer: null as ReturnType<typeof setTimeout> | null };
      keyboardRepeat.current = held;
      const repeat = () => {
        if (keyboardRepeat.current !== held) return;
        currentSeek.current(keyboardSeekPosition.current + step);
        held.timer = setTimeout(repeat, 100);
      };
      held.timer = setTimeout(repeat, 300);
    }} onKeyUp={event => { if (event.key === keyboardRepeat.current?.key) stopKeyboardSeek(); }} onBlur={stopKeyboardSeek} />
    <span className="waveform-played-layer" ref={playedLayerRef} aria-hidden="true"><canvas ref={playedCanvasRef}/></span>
    <span className="waveform-playhead" ref={playheadRef} aria-hidden="true"/>
    {visibleRange && passage && <>
      <span className="wf-shade" aria-hidden="true" style={{width:left+"%"}}/>
      <span className="wf-shade" aria-hidden="true" style={{left:right+"%",right:0}}/>
      <span
        className={`wf-passage wf-selection ${resizablePassage?"is-resizable":"is-fixed"} ${passageActive ? "is-active" : ""} ${canEditPassage ? "is-editable" : ""}`}
        data-narrow={(right-left)*layoutWidth/100<40}
        style={{left:left+"%",width:(right-left)+"%"}}
        role="group"
        aria-label={`${looping ? "Loop" : "Comparison passage"} from ${seekClock(passage.start)} to ${seekClock(passage.end)}`}
        title={resizablePassage?passageFacts:undefined}
        onBlur={leaveHandles}
      >
      <button
        ref={moveHandleRef}
        type="button"
        className="wf-move"
        role="slider"
        aria-label={`Move ${passageName}`}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, (resizablePassage ? passageLimit : duration - .1) - (passage.end - passage.start))}
        aria-valuenow={passage.start}
        aria-valuetext={resizablePassage?passageFacts:`${seekClock(passage.start)} to ${seekClock(passage.end)}`}
        disabled={!canEditPassage}
        title={`Click to seek; drag to move the ${looping?"loop":"passage"}. When this handle is focused, arrow keys move it by half a second; Shift + arrow moves it by two seconds.`}
        onPointerDown={event => beginPassageDrag(event, "move")}
        onPointerMove={dragPassage}
        onPointerUp={endPassageDrag}
        onPointerCancel={endPassageDrag}
        {...handleKeys("move")}
      />
      <button
        type="button"
        className="wf-edge wf-edge-start"
        data-at-boundary={passage.start<=start+span*.025}
        style={{ visibility:passage.start < start && dragged?.handle!=="start" ? "hidden" : undefined }}
        role="slider"
        aria-label={`${edgeName} start`}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.max(0,resizablePassage ? passage.end - passageMinimum : duration - 5)}
        aria-valuenow={passage.start}
        aria-valuetext={seekClock(passage.start)}
        disabled={!canEditPassage}
        title={resizablePassage
          ?`${passageFacts}. Click to seek; drag this edge to resize, minimum ${passageMinimum} seconds.`
          :"Click to seek; drag to move the fixed five-second passage."}
        onPointerDown={event => beginPassageDrag(event, "start")}
        onPointerMove={dragPassage}
        onPointerUp={endPassageDrag}
        onPointerCancel={endPassageDrag}
        {...handleKeys("start")}
      >
        <span className="wf-edge-knob" aria-hidden="true"/>
      </button>
      <button
        type="button"
        className="wf-edge wf-edge-end"
        data-at-boundary={passage.end>=start+span*.975}
        style={{ visibility:passage.end > start + span && dragged?.handle!=="end" ? "hidden" : undefined }}
        role="slider"
        aria-label={`${edgeName} end`}
        aria-orientation="horizontal"
        aria-valuemin={Math.min(resizablePassage ? passage.start + passageMinimum : 5,duration)}
        aria-valuemax={Math.max(0, resizablePassage ? passageLimit : duration - .1)}
        aria-valuenow={passage.end}
        aria-valuetext={seekClock(passage.end)}
        disabled={!canEditPassage}
        title={resizablePassage
          ?`${passageFacts}. Click to seek; drag this edge to resize, minimum ${passageMinimum} seconds.`
          :"Click to seek; drag to move the fixed five-second passage."}
        onPointerDown={event => beginPassageDrag(event, "end")}
        onPointerMove={dragPassage}
        onPointerUp={endPassageDrag}
        onPointerCancel={endPassageDrag}
        {...handleKeys("end")}
      >
        <span className="wf-edge-knob" aria-hidden="true"/>
      </button>
      </span>
      {!showRuler && chip}
    </>}
    {!showLevelKey && clippingToggle}
    <span className="waveform-channel-label waveform-channel-left" aria-hidden="true">L</span>
      <span className="waveform-channel-label waveform-channel-right" aria-hidden="true">R</span>
    {!displayOnly && duration > 0 && <span ref={seekGuideRef} className="waveform-seek-guide" aria-hidden="true" />}
    {!displayOnly && duration > 0 && <span ref={seekTimeRef} className="waveform-seek-time" aria-hidden="true" />}
    {duration > 0 && dynamicSliderEnabled && !dynamicRangeDisabled && <span className="waveform-center-guide" aria-hidden="true" />}
    {duration > 0 && dynamicSliderEnabled && !dynamicRangeDisabled
      && <div
        className={`dynamic-range-control ${dynamicRange !== 0 ? "adjusted" : ""}`}
        style={{ top: `${50 - dynamicRange * 30}%` }}
        role="slider"
        tabIndex={0}
        title={expanding
          ? `Drag down to compress peaks. ${previewKey}`
          : `Drag up to expand quiet parts; drag down to compress peaks. ${mono ? previewKey : "Blue estimates compressed output; gray is the original."}`}
        aria-label="Track dynamic range"
        aria-orientation="vertical"
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={Math.round(dynamicRange * 100)}
        aria-valuetext={rangeText}
        onPointerDown={event => {
          event.preventDefault();
          // A second finger neither moves the level nor ends the drag of the first.
          if (!event.isPrimary) return;
          dragging.current = event.currentTarget.parentElement?.getBoundingClientRect() ?? null;
          event.currentTarget.setPointerCapture(event.pointerId);
          rangeTap.current = event.pointerType === "touch" ? event.clientY : null;
          if (rangeTap.current === null) moveRange(event.clientY);
        }}
        onPointerMove={event => {
          if (!event.isPrimary) return;
          if (rangeTap.current !== null && Math.abs(event.clientY - rangeTap.current) < 8) return;
          rangeTap.current = null;
          moveRange(event.clientY);
        }}
        onPointerUp={event => {
          if (!event.isPrimary) return;
          if (dragging.current && rangeTap.current !== null) seekAtPointer(event.clientX, false);
          rangeTap.current = null;
          dragging.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onLostPointerCapture={() => { dragging.current = null; rangeTap.current = null; }}
        onPointerCancel={event => { if (event.isPrimary) { dragging.current = null; rangeTap.current = null; } }}
        onDoubleClick={() => onDynamicRangeChange(0)}
        onKeyDown={event => {
          const delta = event.key === "ArrowUp" ? .05 : event.key === "ArrowDown" ? -.05 : 0;
          if (delta || event.key === "Home") {
            event.preventDefault(); event.stopPropagation();
            onDynamicRangeChange(event.key === "Home" ? 0 : Math.round(Math.max(-1, Math.min(1, dynamicRange + delta)) * 100) / 100);
          }
        }}
      >
        <span className="dynamic-range-line" />
        <span className="dynamic-range-brackets" aria-hidden="true">↕</span>
        <span className="dynamic-range-readout" aria-hidden="true">{rangeText}</span>
      </div>}
    {!analysis && <span className="waveform-placeholder">{placeholder}</span>}</div>
    {showRuler && <div className="waveform-ruler" data-readonly={displayOnly||!duration} onClick={event=>{
      if(!(event.target as HTMLElement).closest("button")){clickSeek(event.clientX);setHeldHandle(null);}
    }} {...selectHandlers}>
      <div aria-hidden="true">{ticks}</div>
      {chip}
    </div>}
  </div>;
}
