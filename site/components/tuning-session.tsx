"use client";
import dynamic, { type DynamicOptionsLoadingProps } from "next/dynamic";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/kit";

const TUNING_ROUTE = "/preference-tuning", QUICK_ROUTE = `${TUNING_ROUTE}/quick`;
const pageOf = (pathname: string | null) => { const path = pathname?.replace(/\/$/, ""); return path === QUICK_ROUTE ? "quick" : path === TUNING_ROUTE ? "advanced" : null; };

/** Stands in for the editor until it is there, and again with the error when the editor or a part it loads later does not arrive. */
function TuningLoading({ error, retry }: DynamicOptionsLoadingProps) {
  // The editor also stays mounted behind other pages, where this would only take their place.
  if (!pageOf(usePathname())) return null;
  const again = () => {
    // A style sheet that failed counts as loaded, so it is asked for again here.
    document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]").forEach(link => { if (!link.sheet) link.replaceWith(link.cloneNode()); });
    retry?.();
  };
  // As tall as the screen, so the footer does not show first and then jump away.
  return <div style={{ boxSizing: "border-box", minHeight: "calc(100svh / var(--display-scale, 1) - var(--site-topbar-height, 56px))", padding: 24 }}>
    {error ? <>
      <p role="alert">Tuning couldn’t load. Check your connection and try again. If that doesn’t help, reload the page.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}><Button weight="primary" onClick={again}>Try again</Button><Button onClick={() => window.location.reload()}>Reload page</Button></div>
    </> : <p role="status">Loading Tuning…</p>}
  </div>;
}

// The editor is only downloaded once Tuning is first opened. After that the one instance (one <audio>, one Web Audio graph) stays mounted.
const TuningEditor = dynamic(() => import("../app/preference-tuning/editor"), { loading: TuningLoading });

/**
 * Keeps the Tuning session alive across client navigation. Render it exactly once, at a position in a shared layout
 * that never remounts, and pass the current pathname (usePathname()).
 *
 * On /preference-tuning it shows the full editor, and on /preference-tuning/quick the short Quick AutoEQ page over the same sound;
 * both routes' own pages must render nothing. On every other route the
 * editor stays mounted but hidden, and its mini-player appears once a song is loaded.
 *
 * A reload, another tab or a full-document navigation unmounts it and ends the session.
 */
export default function TuningSession({ pathname }: { pathname: string | null }) {
  const page = pageOf(pathname), quick = page === "quick", onTuning = page !== null;
  const [opened, setOpened] = useState(onTuning);
  if (onTuning && !opened) setOpened(true);
  if (!opened && !onTuning) return null;
  return <TuningEditor visible={onTuning} quick={quick}/>;
}
