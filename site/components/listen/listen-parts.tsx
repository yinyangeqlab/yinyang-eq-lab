"use client";
// The parts the listening modes share: the frame with the mode switch, the two sound tiles and the ballot.
import { useEffect, useState, type ReactNode, type Ref } from "react";
import { Check, Lock } from "lucide-react";
import Curve from "@/components/target-curve";
import { graphColor } from "@/lib/graph-theme";
import type { Point } from "@/lib/curves";
import { ListenerName } from "@/components/listener-name";
import { Button, Surface } from "@/components/kit";
import { listenHref, LISTEN_MODES, rememberComparison, type ListenMode } from "@/lib/site-nav";

/** "private" leaves out the listener's name, so a page that sends nothing asks the server for nothing.
    "settings" are the ones that change the test. They stay on the page in every mode, never behind a button. */
export function ListenFrame({ mode, title = "Compare", summary, panel, settings, children, rootRef, inert, private: unnamed }: { mode: ListenMode; title?: string; summary?: ReactNode; panel?: ReactNode; settings?: ReactNode; children: ReactNode; rootRef?: Ref<HTMLElement>; inert?: boolean; private?: boolean }) {
  useEffect(() => { rememberComparison(mode); }, [mode]);
  return <main className="yy-listen" data-mode={mode} data-player-region ref={rootRef} inert={inert}>
    <h1 className="sr-only">{title}</h1>
    <div className="yy-listen-head">
      {/* Each test keeps its own saved progress, so switching loads the page fresh, as the old menu did. */}
      <nav className="yy-segmented" aria-label="Listening mode">
        {LISTEN_MODES.map(item => <a key={item.id} href={listenHref(item.id)} title={item.hint} aria-current={item.id === mode ? "page" : undefined}>{item.label}</a>)}
      </nav>
      {!unnamed && <ListenerName/>}<div className="yy-listen-summary">{summary}</div>
      <p className="yy-listen-about">{LISTEN_MODES.find(item => item.id === mode)?.about} <a className="yy-link" href="/listen">See all four</a></p>
    </div>
    <div className="yy-listen-body" data-has-panel={!!(panel || settings) || undefined}>
      <div className="yy-stage">{children}</div>
      {(panel || settings) && <Surface className="yy-panel">
        {panel && <div className="yy-panel-part">{panel}</div>}
        {settings && <section className="yy-panel-part yy-settings" id="listen-settings" aria-labelledby="listen-settings-title"><h2 id="listen-settings-title">Settings</h2>{settings}</section>}
      </Surface>}
    </div>
  </main>;
}

/** A titled group inside a sheet. Always open, so nothing has to be found first. */
export function SheetGroup({ id, title, note, children, ...rest }: { id?: string; title: string; note?: ReactNode; children: ReactNode; "data-sharing"?: string }) {
  return <section {...rest} className="yy-group" id={id} aria-label={title} tabIndex={id ? -1 : undefined}><h3>{title}</h3>{note && <p className="yy-note">{note}</p>}{children}</section>;
}

/** What happens to this mode's choices, with the pages that show and change it. They open in a new tab, so a comparison in progress stays open. */
export function ChoicesGroup({ children }: { children: ReactNode }) {
  return <SheetGroup title="Where Your Choices Go">
    {children}
    <nav className="yy-group-links" aria-label="Your data">
      <a className="yy-link" href="/my-data" target="_blank" rel="noopener">My Data</a>
      <a className="yy-link" href="/participation?review=1" target="_blank" rel="noopener">Data Choices</a>
      <a className="yy-link" href="/privacy" target="_blank" rel="noopener">Privacy Notice</a>
      <small>Opens in a new tab</small>
    </nav>
  </SheetGroup>;
}

/** Shown with finished results: points to the ten blind Community checks. */
export function CommunityInvite() {
  return <p className="yy-note"><a className="yy-link" href="/community-preferences">Try ten blind checks on your own headphones</a></p>;
}

/** Whether closing a sheet left the keyboard nowhere: on the page itself, or on a control inside the closed sheet. */
export function focusLost() {
  const at = document.activeElement;
  return !at || at === document.body || !!at.closest("dialog:not([open])");
}

/** A short message with one thing to do, shown in place of the player when a test cannot run yet. Its heading can take the focus. */
export function StageNote({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return <Surface className="yy-stage-note"><h2 tabIndex={-1}>{title}</h2>{children}{actions && <div className="yy-actions">{actions}</div>}</Surface>;
}

/** How far the sounds of a hidden pair have loaded. It does not say where a curve comes from, because that would narrow down the pair. */
export function HiddenPairStatus({ ready, error, retry, retryRef, loadingText = "Loading the sounds of this pair…", errorText = "The sounds of this pair could not be loaded. Check your connection and try again. If that does not help, come back later or use Open." }: {
  ready: boolean; error: boolean; retry: () => void; retryRef?: Ref<HTMLButtonElement>; loadingText?: string; errorText?: string;
}) {
  // The button stays while it loads again, so the keyboard keeps its place.
  const [retried, setRetried] = useState(false);
  if (ready) return null;
  return <div className="yy-pair-status">
    <p role="status">{error ? errorText : loadingText}</p>
    {(error || retried) && <Button ref={retryRef} aria-disabled={!error} onClick={() => { if (error) { setRetried(true); retry(); } }}>Try again</Button>}
  </div>;
}

type TileInfo = { name: string; caption?: string; points?: Point[] };

/** The Sound A and Sound B pads. The player engine paints the live spectrum and the level meter inside each one. */
export function SoundTiles({ tiles, active, playing, disabled, onListen }: { tiles: [TileInfo, TileInfo]; active: 0 | 1; playing: boolean; disabled?: boolean; onListen: (side: 0 | 1) => void }) {
  return <div className="yy-tiles">
    {tiles.map((tile, index) => {
      const letter = index ? "B" : "A";
      return <div className="yy-sound" key={index} data-tone={index ? "b" : "a"} data-live={playing && active === index || undefined}>
        <button type="button" className="yy-tile" data-tone={index ? "b" : "a"} aria-pressed={active === index} aria-label={`Play ${tile.name === letter ? `Sound ${letter}` : `${letter}: ${tile.name}`}`} aria-keyshortcuts={index ? "2 B" : "1 A"} disabled={disabled} onClick={() => onListen(index as 0 | 1)}>
          <canvas className="yy-tile-wave" data-waveform={index} data-full-width="" width={560} height={210} aria-hidden="true"/>
          {tile.points && tile.points.length > 1 && <span className="yy-tile-curve" aria-hidden="true"><Curve points={tile.points} color={index ? graphColor("#d3e3fc", "#0c4a80") : graphColor("#ffd0d4", "#7d1731")}/></span>}
          <span className="yy-tile-letter">{letter}</span>
          {tile.name !== letter && <span className="yy-tile-name">{tile.name}</span>}
          {tile.caption && <small>{tile.caption}</small>}
        </button>
        {/* The level could tell two hidden sounds apart, so without a name only the clipping warning is shown. */}
        {tile.name === letter
          ? <div className="yy-meter" data-meter={index}><span data-clip hidden>CLIP</span></div>
          : <div className="yy-meter" data-meter={index} role="meter" aria-label={`Clipping meter for Sound ${letter}`} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={-60} aria-valuetext="Idle"><i data-level-fill/><span data-clip hidden>CLIP</span></div>}
      </div>;
    })}
  </div>;
}

/** Prefer A, tie, Prefer B. While locked, the reason is shown under the buttons and read with them. */
export function Ballot({ locked, reason, disabled, selected, onVote, after }: { locked: boolean; reason?: string; disabled?: boolean; selected?: "a" | "tie" | "b" | null; onVote: (choice: "a" | "tie" | "b") => void; after?: ReactNode }) {
  const off = locked || disabled;
  const mark = (choice: "a" | "tie" | "b") => selected === choice && <Check size={16} aria-hidden="true"/>;
  return <div className="yy-ballot-area">
    <div className="yy-ballot" data-ballot role="group" aria-label="Which do you prefer?" aria-describedby={locked ? "yy-ballot-reason" : undefined}>
      <Button tone="a" disabled={off} aria-pressed={selected ? selected === "a" : undefined} onClick={() => onVote("a")}>{mark("a")}Prefer A</Button>
      <Button className="yy-ballot-tie" disabled={off} aria-pressed={selected ? selected === "tie" : undefined} onClick={() => onVote("tie")}>{mark("tie")}Tie</Button>
      <Button tone="b" disabled={off} aria-pressed={selected ? selected === "b" : undefined} onClick={() => onVote("b")}>{mark("b")}Prefer B</Button>
    </div>
    {locked ? <p id="yy-ballot-reason" className="yy-ballot-reason"><Lock size={13} aria-hidden="true"/>{reason ?? "Listen to both first"}</p> : after}
  </div>;
}
